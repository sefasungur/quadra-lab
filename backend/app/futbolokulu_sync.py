"""FutbolOkulu.org'dan takım, sporcu ve antrenör sorumluluklarını çeker.

İstenen FutbolOkulu uç noktaları (ayrıntı: docs/futbolokulu-api.md):
  GET {base}/club                          kulüp kimliği ve adı
  GET {base}/teams                         takımlar ve sorumlu antrenör kimlikleri
  GET {base}/teams/{id}/athletes           takımın güncel kadrosu (yalnız veli onayı olanlar)
  GET {base}/coaches                       antrenörler, e-posta ve sorumlu takımlar

Kurallar:
- Anahtar tek kulübe bağlıdır; dönen her kayıt o kulübe aittir. Başka kulübe ait kayıt gelirse reddedilir.
- Sporcu yalnız eşleme tablosuyla birleştirilir. Ad benzerliğiyle otomatik birleştirme yapılmaz; yanlış
  sporcuya yazılan sonuç riskini önlemek için emin olunmayan kayıt yeni sporcu olarak açılır.
- Kadrodan çıkan sporcunun takım üyeliği bugünle kapatılır; geçmiş sonuçları korunur.
- Antrenör, Quadra Lab'deki aynı e-postalı kullanıcıyla eşleşir ve yalnız FutbolOkulu'nda sorumlu olduğu
  takımlara yetkilendirilir. Hesabı olmayan antrenörler özet içinde "davet bekleyen" olarak döner.
"""
from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
from typing import Optional

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session

from .models import (Athlete, AthleteMapping, IntegrationConnection, Membership, Team, TeamMapping,
                     TeamMembership, User)


class FoError(Exception):
    pass


class FoClient:
    def __init__(self, base_url: str, token: str, transport: Optional[httpx.BaseTransport] = None):
        self.http = httpx.Client(base_url=base_url.rstrip("/"), timeout=30, transport=transport,
                                 headers={"Authorization": f"Bearer {token}", "Accept": "application/json"})

    def _get(self, path: str):
        try:
            r = self.http.get(path)
        except httpx.HTTPError as e:
            raise FoError(f"FutbolOkulu'na bağlanılamadı: {e}") from e
        if r.status_code in (401, 403):
            raise FoError("FutbolOkulu anahtarı geçersiz veya yetkisi yok")
        if r.status_code >= 400:
            raise FoError(f"FutbolOkulu hatası {r.status_code}")
        return r.json()

    def club(self) -> dict:
        return self._get("/club")

    def teams(self) -> list[dict]:
        return self._get("/teams")["teams"]

    def athletes(self, team_id: str) -> list[dict]:
        return self._get(f"/teams/{team_id}/athletes")["athletes"]

    def coaches(self) -> list[dict]:
        return self._get("/coaches")["coaches"]


def sync(db: Session, conn: IntegrationConnection, client: FoClient) -> dict:
    org_id = conn.organization_id
    today = datetime.now(timezone.utc).date()
    # Üyelik bitişi dahil sayılır: biten üyelik dünle kapanır, yenisi bugün başlar
    closed = today - timedelta(days=1)
    club = client.club()
    summary = {"club": club.get("name"), "teams_created": 0, "teams_updated": 0, "athletes_created": 0,
               "athletes_updated": 0, "memberships_ended": 0, "coaches_linked": 0, "coaches_pending": [],
               "skipped_no_consent": 0}
    team_map = {m.external_id: m.team_id for m in db.scalars(select(TeamMapping).where(TeamMapping.connection_id == conn.id))}
    ath_map = {m.external_id: m.athlete_id for m in db.scalars(select(AthleteMapping).where(AthleteMapping.connection_id == conn.id))}
    fo_teams = [t for t in client.teams() if t.get("active", True)]
    ext_to_team: dict[str, Team] = {}

    for ft in fo_teams:
        ext = str(ft["id"])
        tid = team_map.get(ext)
        team = db.get(Team, tid) if tid else None
        if team is None or team.organization_id != org_id:
            team = Team(organization_id=org_id, name=ft["name"], age_group=ft.get("age_group"))
            db.add(team); db.flush()
            db.add(TeamMapping(connection_id=conn.id, team_id=team.id, external_id=ext))
            summary["teams_created"] += 1
        elif (team.name, team.age_group) != (ft["name"], ft.get("age_group")):
            team.name, team.age_group = ft["name"], ft.get("age_group")
            summary["teams_updated"] += 1
        ext_to_team[ext] = team

        roster_now = set()
        for fa in client.athletes(ext):
            if not fa.get("quadra_consent", False):
                summary["skipped_no_consent"] += 1
                continue
            aext = str(fa["id"])
            aid = ath_map.get(aext)
            ath = db.get(Athlete, aid) if aid else None
            fields = {"first_name": fa["first_name"], "last_name": fa["last_name"],
                      "birth_year": fa.get("birth_year"), "jersey_number": fa.get("jersey_number")}
            if ath is None or ath.organization_id != org_id:
                ath = Athlete(organization_id=org_id, **fields)
                db.add(ath); db.flush()
                db.add(AthleteMapping(connection_id=conn.id, athlete_id=ath.id, external_id=aext))
                ath_map[aext] = ath.id
                summary["athletes_created"] += 1
            elif any(getattr(ath, k) != v for k, v in fields.items()):
                for k, v in fields.items():
                    setattr(ath, k, v)
                summary["athletes_updated"] += 1
            roster_now.add(ath.id)
            active = db.scalars(select(TeamMembership).where(
                TeamMembership.athlete_id == ath.id, TeamMembership.end_date.is_(None))).all()
            if not any(tm.team_id == team.id for tm in active):
                # Takım değiştiren sporcunun eski üyeliği kapanır, eşlemesi korunur
                for tm in active:
                    tm.end_date = closed
                db.add(TeamMembership(team_id=team.id, athlete_id=ath.id, start_date=today))
        # Kadrodan çıkanlar
        for tm in db.scalars(select(TeamMembership).where(TeamMembership.team_id == team.id,
                                                          TeamMembership.end_date.is_(None))):
            if tm.athlete_id not in roster_now and tm.athlete_id in ath_map.values():
                tm.end_date = closed
                summary["memberships_ended"] += 1

    # Antrenör sorumlulukları
    members = {m.user_id: m for m in db.scalars(select(Membership).where(Membership.organization_id == org_id))}
    for co in client.coaches():
        email = (co.get("email") or "").strip().lower()
        user = db.scalar(select(User).where(User.email == email)) if email else None
        m = members.get(user.id) if user else None
        if m is None:
            summary["coaches_pending"].append({"name": co.get("name"), "email": email or None})
            continue
        if m.role == "coach":
            m.team_ids = sorted({ext_to_team[str(t)].id for t in co.get("team_ids", []) if str(t) in ext_to_team})
            summary["coaches_linked"] += 1

    conn.last_sync_at = datetime.now(timezone.utc)
    conn.last_sync_summary = summary
    db.commit()
    return summary
