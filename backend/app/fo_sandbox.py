"""FutbolOkulu entegrasyon testi için deneme kulübü ve senaryolar.

Sunucuda kurulum (anahtar yalnız bir kez gösterilir; FutbolOkulu ekibine güvenli kanaldan iletin):
  cd /opt/quadra-lab/backend && sudo -u quadra env QL_DATA_DIR=/var/lib/quadra-lab \\
    /opt/quadra-lab/.venv/bin/python -m app.fo_sandbox setup
Anahtarı yenilemek: ... -m app.fo_sandbox new-key

FutbolOkulu, deneme kulübünün anahtarıyla senaryoları kendisi tetikler:
  GET  /v1/integrations/futbolokulu/sandbox                 kulüp, sporcular, eşlenmemiş profil
  POST /v1/integrations/futbolokulu/sandbox/{senaryo}       new_result | correct | revoke |
                                                            withdraw_consent | restore_consent
Sonradan eşleme senaryosu PUT /v1/integrations/futbolokulu/mappings ile yapılır.
"""
from __future__ import annotations

import argparse
import secrets
import sys
import uuid
from datetime import date, datetime, time, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from .analysis.cmj import jump_height_cm
from .models import (Athlete, AthleteMapping, Attempt, IntegrationConnection, Membership, Organization,
                     ProtocolVersion, SessionParticipant, Team, TeamMapping, TeamMembership, TestResult,
                     TestSession, User)
from .services import recompute_result, set_consent, token_hash

CLUB = "FutbolOkulu Test Kulübü"
SYSTEM_EMAIL = "sandbox-system@quadra.lab"
TEAMS = [("fo-team-83", "U14 A", "U14"), ("fo-team-84", "U15", "U15")]
# (FO kimliği, ad, soyad, doğum yılı, forma, takım)
ATHLETES = [
    ("fo-athlete-951", "Ali", "Yılmaz", 2012, 7, "fo-team-83"),
    ("fo-athlete-952", "Berk", "Demir", 2012, 9, "fo-team-83"),
    ("fo-athlete-953", "Can", "Öztürk", 2012, 4, "fo-team-83"),
    ("fo-athlete-954", "Deniz", "Kaya", 2012, 11, "fo-team-83"),
    ("fo-athlete-955", "Efe", "Şahin", 2011, 10, "fo-team-84"),
]
LATE = ("Geç", "Eşlenen", 2012, 15, "fo-team-83")  # Quadra Lab'de var, FutbolOkulu eşlemesi yok
# Ali Yılmaz'ın üç tarihli CMJ sonucu (25, 27, 28 cm) ve takım arkadaşları (son tarih)
DATES = [date(2026, 10, 15), date(2026, 11, 15), date(2026, 12, 15)]
ALI_CM = [25.0, 27.0, 28.0]
MATES_CM = {"fo-athlete-952": 31.0, "fo-athlete-953": 24.0, "fo-athlete-954": 27.5, "fo-athlete-955": 30.0}
LATE_CM = 26.0


def flight_ms_for(cm: float) -> float:
    # h = g t² / 8  →  t = sqrt(8h/g)
    return round((8 * (cm / 100) / 9.81) ** 0.5 * 1000, 1)


def _protocol(db: Session) -> ProtocolVersion:
    return db.scalar(select(ProtocolVersion).where(ProtocolVersion.test_code == "cmj", ProtocolVersion.version == 1))


def _attempt(db, org_id, sess, athlete_id, cm, at: datetime, valid=True) -> Attempt:
    ft = flight_ms_for(cm)
    a = Attempt(id=str(uuid.uuid4()), organization_id=org_id, session_id=sess.id, athlete_id=athlete_id,
                protocol_id=sess.protocol_id, captured_at=at, status="valid" if valid else "retake_required",
                metrics={"flight_time_ms": ft, "jump_height_cm": round(jump_height_cm(ft), 1)} if valid else None,
                reason_code=None if valid else "landing_not_in_frame", source="auto",
                algorithm_version="cmj-flight-0.1.0", quality={"sandbox": True})
    db.add(a)
    return a


def _measure(db, org: Organization, team: Team, coach: User, athlete_id: str, day: date, best_cm: float):
    """Bir oturumda sporcuya iki geçerli deneme (en iyi = best_cm) yazar ve sonucu hesaplar."""
    sess = db.scalar(select(TestSession).where(TestSession.organization_id == org.id, TestSession.team_id == team.id,
                                               TestSession.session_date == day))
    if sess is None:
        sess = TestSession(organization_id=org.id, team_id=team.id, coach_id=coach.id,
                           protocol_id=_protocol(db).id, session_date=day, status="closed")
        db.add(sess); db.flush()
    if not db.scalar(select(SessionParticipant).where(SessionParticipant.session_id == sess.id,
                                                      SessionParticipant.athlete_id == athlete_id)):
        n = len(sess.participants)
        db.add(SessionParticipant(session_id=sess.id, athlete_id=athlete_id, position=n, status="completed"))
    base = datetime.combine(day, time(14, 0), tzinfo=timezone.utc)
    _attempt(db, org.id, sess, athlete_id, best_cm - 1.0, base)
    _attempt(db, org.id, sess, athlete_id, best_cm, base + timedelta(minutes=2))
    db.flush()
    return recompute_result(db, sess.id, athlete_id, coach.id, "sandbox")


SANDBOX_CLUB_ID = "fo-club-sandbox"  # platform anahtarıyla X-Quadra-Club değeri


def _sandbox(db: Session) -> Organization | None:
    return db.scalar(select(Organization).where(Organization.sandbox.is_(True)))


def _new_key(db: Session, org: Organization, system: User) -> str:
    tok = "qli_" + secrets.token_urlsafe(32)
    conn = db.scalar(select(IntegrationConnection).where(IntegrationConnection.organization_id == org.id,
                                                         IntegrationConnection.provider == "futbolokulu"))
    if conn is None:
        conn = IntegrationConnection(organization_id=org.id, provider="futbolokulu", token_hash=token_hash(tok),
                                     authorized_by=system.id)
        db.add(conn); db.flush()
    else:
        conn.token_hash, conn.status = token_hash(tok), "active"
    conn.remote_club_id = SANDBOX_CLUB_ID
    return tok


def setup(db: Session) -> tuple[Organization, str]:
    if _sandbox(db):
        raise SystemExit("Deneme kulübü zaten var. Anahtar için: python -m app.fo_sandbox new-key")
    org = Organization(name=CLUB, plan="pro", sandbox=True)
    db.add(org); db.flush()
    system = db.scalar(select(User).where(User.email == SYSTEM_EMAIL))
    if system is None:
        system = User(name="Deneme sistemi", email=SYSTEM_EMAIL, password_hash="!")  # giriş yapılamaz
        db.add(system); db.flush()
    db.add(Membership(user_id=system.id, organization_id=org.id, role="admin", team_ids=[]))
    tok = _new_key(db, org, system)
    conn = db.scalar(select(IntegrationConnection).where(IntegrationConnection.organization_id == org.id))
    teams = {}
    for ext, name, ag in TEAMS:
        t = Team(organization_id=org.id, name=name, age_group=ag)
        db.add(t); db.flush()
        db.add(TeamMapping(connection_id=conn.id, team_id=t.id, external_id=ext))
        teams[ext] = t
    aths = {}
    for ext, fn, ln, by, jn, tex in ATHLETES:
        a = Athlete(organization_id=org.id, first_name=fn, last_name=ln, birth_year=by, jersey_number=jn)
        db.add(a); db.flush()
        db.add(AthleteMapping(connection_id=conn.id, athlete_id=a.id, external_id=ext))
        db.add(TeamMembership(team_id=teams[tex].id, athlete_id=a.id, start_date=date(2026, 9, 1)))
        aths[ext] = a
    fn, ln, by, jn, tex = LATE
    late = Athlete(organization_id=org.id, first_name=fn, last_name=ln, birth_year=by, jersey_number=jn)
    db.add(late); db.flush()
    db.add(TeamMembership(team_id=teams[tex].id, athlete_id=late.id, start_date=date(2026, 9, 1)))
    for d, cm in zip(DATES, ALI_CM):
        _measure(db, org, teams["fo-team-83"], system, aths["fo-athlete-951"].id, d, cm)
    for ext, cm in MATES_CM.items():
        tex = next(x[5] for x in ATHLETES if x[0] == ext)
        _measure(db, org, teams[tex], system, aths[ext].id, DATES[-1], cm)
    _measure(db, org, teams[LATE[4]], system, late.id, DATES[-1], LATE_CM)
    db.commit()
    return org, tok


def ensure(db: Session) -> tuple[Organization, str]:
    """Testler için: deneme kulübü yoksa kurar, varsa yeni anahtar üretir."""
    org = _sandbox(db)
    if org is None:
        return setup(db)
    tok = _new_key(db, org, db.scalar(select(User).where(User.email == SYSTEM_EMAIL)))
    db.commit()
    return org, tok


def backfill_club_id(db: Session) -> None:
    """Eski kurulumda deneme kulübü bağlantısına platform anahtarı için kulüp kimliği verir."""
    org = _sandbox(db)
    if not org:
        return
    conn = db.scalar(select(IntegrationConnection).where(IntegrationConnection.organization_id == org.id))
    if conn and not conn.remote_club_id:
        conn.remote_club_id = SANDBOX_CLUB_ID
        db.commit()


def info(db: Session, org: Organization) -> dict:
    conn = db.scalar(select(IntegrationConnection).where(IntegrationConnection.organization_id == org.id))
    mapped = {m.athlete_id: m.external_id for m in db.scalars(select(AthleteMapping).where(AthleteMapping.connection_id == conn.id))}
    rows = []
    for a in db.scalars(select(Athlete).where(Athlete.organization_id == org.id).order_by(Athlete.first_name)):
        rows.append({"quadraId": a.id, "externalId": mapped.get(a.id), "name": f"{a.first_name} {a.last_name}",
                     "birthYear": a.birth_year, "consentWithdrawn": a.consent_withdrawn_at is not None})
    return {"club": org.name, "clubId": conn.remote_club_id, "sandbox": True, "athletes": rows,
            "scenarios": ["new_result", "correct", "revoke", "reassign", "withdraw_consent", "restore_consent"],
            "lateMapping": "Eşlemesi olmayan profili PUT /v1/integrations/futbolokulu/mappings ile bağlayın; "
                           "geçmiş sonucu bir sonraki çekimde gelir."}


def _athlete_by_ext(db, org, ext) -> Athlete:
    conn = db.scalar(select(IntegrationConnection).where(IntegrationConnection.organization_id == org.id))
    m = db.scalar(select(AthleteMapping).where(AthleteMapping.connection_id == conn.id, AthleteMapping.external_id == ext))
    if not m:
        raise LookupError(f"{ext} eşlenmemiş")
    return db.get(Athlete, m.athlete_id)


def _latest_result(db, athlete: Athlete) -> TestResult:
    r = db.scalar(select(TestResult).where(TestResult.athlete_id == athlete.id)
                  .order_by(TestResult.measured_at.desc()))
    if not r:
        raise LookupError("sonuç yok")
    return r


def run_scenario(db: Session, org: Organization, name: str, athlete_ext: str | None,
                 to_ext: str | None = None) -> dict:
    system = db.scalar(select(User).where(User.email == SYSTEM_EMAIL))
    if name == "new_result":
        a = _athlete_by_ext(db, org, athlete_ext or "fo-athlete-951")
        tm = db.scalar(select(TeamMembership).where(TeamMembership.athlete_id == a.id, TeamMembership.end_date.is_(None)))
        prev = _latest_result(db, a)
        best = next(m["value"] for m in prev.metrics if m["code"] == "jump_height") + 1.0
        day = max(date.today(), prev.measured_at.date() + timedelta(days=1))
        r = _measure(db, org, db.get(Team, tm.team_id), system, a.id, day, best)
    elif name == "correct":
        # Son sonuca daha iyi bir geçerli deneme eklenir: aynı sonuç kimliği, daha yüksek revizyon
        a = _athlete_by_ext(db, org, athlete_ext or "fo-athlete-951")
        r = _latest_result(db, a)
        sess = db.get(TestSession, r.session_id)
        best = next(m["value"] for m in r.metrics if m["code"] == "jump_height") + 0.5
        _attempt(db, org.id, sess, a.id, best, r.measured_at if r.measured_at.tzinfo else r.measured_at.replace(tzinfo=timezone.utc))
        db.flush()
        r = recompute_result(db, sess.id, a.id, system.id, "sandbox: correct")
    elif name == "revoke":
        # Denemeler geçersiz sayılır (yanlış sporcuya bağlanmış gibi): sonuç revoked olur
        a = _athlete_by_ext(db, org, athlete_ext or "fo-athlete-953")
        r = _latest_result(db, a)
        for at in db.scalars(select(Attempt).where(Attempt.session_id == r.session_id, Attempt.athlete_id == a.id)):
            at.status, at.reason_code = "retake_required", "coach_invalidated"
        db.flush()
        r = recompute_result(db, r.session_id, a.id, system.id, "sandbox: revoke")
    elif name in ("withdraw_consent", "restore_consent"):
        a = _athlete_by_ext(db, org, athlete_ext or "fo-athlete-952")
        set_consent(db, a, name == "restore_consent", system.id)
        r = _latest_result(db, a)
    elif name == "reassign":
        # Son sonucun denemeleri başka sporcuya taşınır (yanlış sporcuya kaydedilmiş ölçüm):
        # eski sonuç revoked olur, yeni sporcuda yeni kimlikli sonuç oluşur
        a = _athlete_by_ext(db, org, athlete_ext or "fo-athlete-952")
        b = _athlete_by_ext(db, org, to_ext or "fo-athlete-953")
        if a.id == b.id:
            raise LookupError("kaynak ve hedef sporcu aynı")
        old = _latest_result(db, a)
        sess = db.get(TestSession, old.session_id)
        if not any(p.athlete_id == b.id for p in sess.participants):
            sess.participants.append(SessionParticipant(athlete_id=b.id, position=len(sess.participants)))
        for at in db.scalars(select(Attempt).where(Attempt.session_id == sess.id, Attempt.athlete_id == a.id)):
            at.athlete_id = b.id
        db.flush()
        old = recompute_result(db, sess.id, a.id, system.id, "sandbox: reassign (kaynak)")
        new = recompute_result(db, sess.id, b.id, system.id, "sandbox: reassign (hedef)")
        db.commit()
        return {"scenario": name,
                "from": {"externalResultId": old.id, "revision": old.revision, "status": old.status},
                "to": {"externalResultId": new.id, "revision": new.revision, "status": new.status}}
    else:
        raise LookupError(f"bilinmeyen senaryo: {name}")
    db.commit()
    return {"scenario": name, "externalResultId": r.id, "revision": r.revision, "status": r.status}


def main(argv=None):
    from .db import SessionLocal, init_db
    from .services import seed_reference_data
    p = argparse.ArgumentParser(prog="fo_sandbox")
    p.add_argument("cmd", choices=["setup", "new-key"])
    a = p.parse_args(argv)
    init_db()
    db = SessionLocal()
    seed_reference_data(db)
    if a.cmd == "setup":
        org, tok = setup(db)
    else:
        org = _sandbox(db)
        if not org:
            sys.exit("Deneme kulübü yok; önce setup çalıştırın.")
        system = db.scalar(select(User).where(User.email == SYSTEM_EMAIL))
        tok = _new_key(db, org, system)
        db.commit()
    print(f"Deneme kulübü: {org.name} ({org.id})")
    print("FutbolOkulu deneme anahtarı (yalnız şimdi gösterilir, güvenli kanaldan iletin):")
    print(tok)


if __name__ == "__main__":
    main()
