"""Quadra Lab API (pilot)."""
from __future__ import annotations

import base64
from contextlib import asynccontextmanager
import hashlib
import os
import secrets
import shutil
import statistics
import tempfile
import threading
import time
import logging
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Optional

from fastapi import Depends, FastAPI, File, Header, HTTPException, Query, UploadFile
from fastapi.responses import FileResponse, Response
from pydantic import BaseModel, Field
from sqlalchemy import select, func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .db import get_db, init_db, VIDEO_DIR, SessionLocal
from .models import (Organization, User, Membership, ApiToken, Team, Athlete, TeamMembership,
                     TestDefinition, ProtocolVersion, TestSession, SessionParticipant, Attempt,
                     TestResult, ResultRevision, ResultChange, IntegrationConnection, TeamMapping,
                     AthleteMapping, AthleteReport, PlatformKey)
from .insights import age_norms, athlete_profile, report_facts
from .reports import generate_report
from . import plans as P
from .athlete_import import ImportError_, parse as parse_import, summary as import_summary, template_xlsx, tr_fold
from .services import (check_password, hash_password, issue_token, token_hash, recompute_result,
                       seed_reference_data, utcnow)
from . import worker

log = logging.getLogger("quadra.api")
MAX_UPLOAD_BYTES = int(os.environ.get("QL_MAX_UPLOAD_MB", "200")) * 1024 * 1024


@asynccontextmanager
async def lifespan(_app):
    init_db()
    db = SessionLocal()
    try:
        seed_reference_data(db)
        from . import fo_sandbox
        fo_sandbox.backfill_club_id(db)
    finally:
        db.close()
    if os.environ.get("QL_INLINE_WORKER", "1") == "1":
        worker.start_inline_worker()
    if FO_SYNC_MINUTES > 0 and os.environ.get("QL_INLINE_WORKER", "1") == "1":
        threading.Thread(target=_fo_sync_loop, name="fo-sync", daemon=True).start()
    yield


FO_SYNC_MINUTES = int(os.environ.get("QL_FO_SYNC_MINUTES", "60"))


def fo_sync_all() -> int:
    """FutbolOkulu anahtarı girilmiş her Pro kulübün kadrosunu ve antrenör yetkilerini çeker.
    Bir kulüpteki hata diğerlerini durdurmaz; hata olursa o kulüpte hiçbir şey değişmez."""
    from .futbolokulu_sync import FoClient, sync
    done = 0
    db = SessionLocal()
    try:
        conns = db.scalars(select(IntegrationConnection).where(
            IntegrationConnection.provider == "futbolokulu", IntegrationConnection.status == "active",
            IntegrationConnection.remote_token.is_not(None))).all()
        for conn in conns:
            org = db.get(Organization, conn.organization_id)
            if org is None or org.sandbox or not P.rules(org)["features"].get("futbolokulu"):
                continue
            try:
                sync(db, conn, FoClient(conn.remote_base_url or FO_BASE_URL, conn.remote_token, transport=_fo_transport))
                done += 1
            except Exception as e:  # noqa: BLE001
                db.rollback()
                log.warning("FutbolOkulu otomatik çekim hatası (%s): %s", conn.organization_id, e)
    finally:
        db.close()
    return done


def _fo_sync_loop():
    time.sleep(60)
    while True:
        try:
            fo_sync_all()
        except Exception as e:  # noqa: BLE001
            log.warning("FutbolOkulu otomatik çekim döngüsü: %s", e)
        time.sleep(FO_SYNC_MINUTES * 60)


app = FastAPI(title="Quadra Lab API", version="0.1.0", lifespan=lifespan)

_FO_PUBLIC = ("/v1/integrations/futbolokulu/results", "/v1/integrations/futbolokulu/dictionary",
              "/v1/integrations/futbolokulu/mappings", "/v1/integrations/futbolokulu/sandbox",
              "/v1/integrations/futbolokulu/capture", "/v1/integrations/futbolokulu/protocols",
              "/v1/integrations/futbolokulu/clubs", "/v1/integrations/futbolokulu/managed-clubs")


@app.exception_handler(HTTPException)
async def _http_error(request, exc: HTTPException):
    """FutbolOkulu'nun çağırdığı uç noktalarda hata gövdesi { "error", "message" } biçimindedir."""
    from fastapi.exception_handlers import http_exception_handler
    from fastapi.responses import JSONResponse
    if request.url.path.startswith(_FO_PUBLIC):
        d = exc.detail
        body = d if isinstance(d, dict) and "error" in d else {"error": f"http_{exc.status_code}", "message": str(d)}
        return JSONResponse(body, status_code=exc.status_code, headers=getattr(exc, "headers", None))
    return await http_exception_handler(request, exc)


# ================================================================ kimlik ve yetki

@dataclass
class Ctx:
    user: User
    org_id: str
    role: str
    team_ids: list
    token_hash: str = ""

    def can_team(self, team_id: str) -> bool:
        # Antrenör yalnız sorumlu olduğu takımlarda işlem yapar; boş liste hiçbir takım demektir.
        return self.role == "admin" or team_id in self.team_ids


def ctx(authorization: str = Header(default=""), x_org_id: Optional[str] = Header(default=None),
        db: Session = Depends(get_db)) -> Ctx:
    if not authorization.startswith("Bearer "):
        raise HTTPException(401, "token gerekli")
    tok = db.get(ApiToken, token_hash(authorization[7:]))
    if not tok:
        raise HTTPException(401, "geçersiz token")
    user = db.get(User, tok.user_id)
    ms = user.memberships
    if x_org_id:
        ms = [m for m in ms if m.organization_id == x_org_id]
    if not ms:
        raise HTTPException(403, "kulüp üyeliği yok")
    m = ms[0]
    return Ctx(user=user, org_id=m.organization_id, role=m.role, team_ids=m.team_ids or [], token_hash=tok.token_hash)


def require_admin(c: Ctx):
    if c.role != "admin":
        raise HTTPException(403, "kulüp yöneticisi yetkisi gerekli")


def _get_org_obj(db: Session, model, obj_id, c: Ctx):
    obj = db.get(model, obj_id)
    # Başka kulübün kaydı "yok" gibi davranır (varlığı sızdırılmaz)
    if obj is None or getattr(obj, "organization_id", None) != c.org_id:
        raise HTTPException(404, "bulunamadı")
    return obj


def _team(db, team_id, c: Ctx) -> Team:
    t = _get_org_obj(db, Team, team_id, c)
    if not c.can_team(t.id):
        raise HTTPException(403, "bu takım için yetki yok")
    return t


def _athlete(db, athlete_id, c: Ctx) -> Athlete:
    """Sporcu, kulüpte ve (antrenör için) sorumlu olduğu bir takımın güncel kadrosunda olmalı.
    Aksi durumda varlığı sızdırılmaz: 404."""
    a = _get_org_obj(db, Athlete, athlete_id, c)
    if c.role != "admin":
        today = date.today()
        tm = db.scalar(select(TeamMembership).where(
            TeamMembership.athlete_id == a.id, TeamMembership.team_id.in_(c.team_ids or ["-"]),
            TeamMembership.start_date <= today,
            (TeamMembership.end_date.is_(None)) | (TeamMembership.end_date >= today)))
        if tm is None:
            raise HTTPException(404, "bulunamadı")
    return a


def _session(db, session_id, c: Ctx) -> TestSession:
    s = _get_org_obj(db, TestSession, session_id, c)
    if not c.can_team(s.team_id):
        raise HTTPException(403, "bu takım için yetki yok")
    return s


class LoginIn(BaseModel):
    email: str
    password: str


@app.post("/v1/auth/login")
def login(body: LoginIn, db: Session = Depends(get_db)):
    user = db.scalar(select(User).where(User.email == body.email.lower().strip()))
    if not user or not check_password(body.password, user.password_hash):
        raise HTTPException(401, "e-posta veya şifre hatalı")
    tok = issue_token(db, user)
    db.commit()
    return {"token": tok, "user": {"id": user.id, "name": user.name}}


def _me_out(c: Ctx, org: Organization) -> dict:
    return {"id": c.user.id, "name": c.user.name, "email": c.user.email, "title": c.user.title,
            "phone": c.user.phone, "role": c.role,
            "avatar_url": f"/v1/me/avatar?v={c.user.avatar_sha256[:12]}" if c.user.avatar_sha256 else None,
            "organization": {"id": org.id, "name": org.name, "city": org.city,
                             "logo_url": f"/v1/organization/logo?v={org.logo_sha256[:12]}" if org.logo_sha256 else None,
                             "plan": P.plan_of(org)}}


@app.get("/v1/me")
def me(c: Ctx = Depends(ctx), db: Session = Depends(get_db)):
    return _me_out(c, db.get(Organization, c.org_id))


class MeIn(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=200)
    title: Optional[str] = Field(default=None, max_length=100)
    phone: Optional[str] = Field(default=None, max_length=40)


@app.patch("/v1/me")
def update_me(body: MeIn, c: Ctx = Depends(ctx), db: Session = Depends(get_db)):
    u = db.get(User, c.user.id)
    for k, v in body.model_dump(exclude_unset=True).items():
        setattr(u, k, v.strip() if isinstance(v, str) else v)
    db.commit()
    c.user = u
    return _me_out(c, db.get(Organization, c.org_id))


class OrgIn(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=200)
    city: Optional[str] = Field(default=None, max_length=100)


@app.patch("/v1/organization")
def update_org(body: OrgIn, c: Ctx = Depends(ctx), db: Session = Depends(get_db)):
    require_admin(c)
    org = db.get(Organization, c.org_id)
    for k, v in body.model_dump(exclude_unset=True).items():
        setattr(org, k, v.strip() if isinstance(v, str) else v)
    db.commit()
    return _me_out(c, org)


LOGO_TYPES = {"image/png": "png", "image/jpeg": "jpg", "image/webp": "webp"}
LOGO_MAGIC = {b"\x89PNG": "image/png", b"\xff\xd8\xff": "image/jpeg", b"RIFF": "image/webp"}
MAX_LOGO_BYTES = 2 * 1024 * 1024


@app.put("/v1/organization/logo")
def upload_logo(file: UploadFile = File(...), c: Ctx = Depends(ctx), db: Session = Depends(get_db)):
    """Kulüp logosu: PNG, JPEG veya WEBP, en fazla 2 MB. Türü dosya imzasından anlaşılır."""
    require_admin(c)
    data = file.file.read(MAX_LOGO_BYTES + 1)
    if len(data) > MAX_LOGO_BYTES:
        raise HTTPException(413, "logo en fazla 2 MB olabilir")
    ctype = next((t for sig, t in LOGO_MAGIC.items() if data.startswith(sig)), None)
    if ctype == "image/webp" and data[8:12] != b"WEBP":
        ctype = None
    if not ctype:
        raise HTTPException(415, "logo PNG, JPEG veya WEBP olmalı")
    org = db.get(Organization, c.org_id)
    sha = hashlib.sha256(data).hexdigest()
    path = VIDEO_DIR.parent / "logos" / f"{org.id}.{LOGO_TYPES[ctype]}"
    path.parent.mkdir(parents=True, exist_ok=True)
    if org.logo_path and Path(org.logo_path) != path:
        Path(org.logo_path).unlink(missing_ok=True)
    path.write_bytes(data)
    org.logo_path, org.logo_sha256, org.logo_type = str(path), sha, ctype
    db.commit()
    return _me_out(c, org)


@app.delete("/v1/organization/logo")
def delete_logo(c: Ctx = Depends(ctx), db: Session = Depends(get_db)):
    require_admin(c)
    org = db.get(Organization, c.org_id)
    if org.logo_path:
        Path(org.logo_path).unlink(missing_ok=True)
    org.logo_path = org.logo_sha256 = org.logo_type = None
    db.commit()
    return _me_out(c, org)


@app.get("/v1/organization/logo")
def get_logo(c: Ctx = Depends(ctx), db: Session = Depends(get_db)):
    org = db.get(Organization, c.org_id)
    if not org.logo_path or not Path(org.logo_path).exists():
        raise HTTPException(404, "logo yok")
    return Response(Path(org.logo_path).read_bytes(), media_type=org.logo_type,
                    headers={"Cache-Control": "private, max-age=86400"})


def _read_image(file: UploadFile, what: str) -> tuple[bytes, str]:
    data = file.file.read(MAX_LOGO_BYTES + 1)
    if len(data) > MAX_LOGO_BYTES:
        raise HTTPException(413, f"{what} en fazla 2 MB olabilir")
    ctype = next((t for sig, t in LOGO_MAGIC.items() if data.startswith(sig)), None)
    if ctype == "image/webp" and data[8:12] != b"WEBP":
        ctype = None
    if not ctype:
        raise HTTPException(415, f"{what} PNG, JPEG veya WEBP olmalı")
    return data, ctype


@app.put("/v1/me/avatar")
def upload_avatar(file: UploadFile = File(...), c: Ctx = Depends(ctx), db: Session = Depends(get_db)):
    """Kullanıcının profil görseli: PNG, JPEG veya WEBP, en fazla 2 MB."""
    data, ctype = _read_image(file, "profil görseli")
    u = db.get(User, c.user.id)
    path = VIDEO_DIR.parent / "avatars" / f"{u.id}.{LOGO_TYPES[ctype]}"
    path.parent.mkdir(parents=True, exist_ok=True)
    if u.avatar_path and Path(u.avatar_path) != path:
        Path(u.avatar_path).unlink(missing_ok=True)
    path.write_bytes(data)
    u.avatar_path, u.avatar_sha256, u.avatar_type = str(path), hashlib.sha256(data).hexdigest(), ctype
    db.commit()
    c.user = u
    return _me_out(c, db.get(Organization, c.org_id))


@app.delete("/v1/me/avatar")
def delete_avatar(c: Ctx = Depends(ctx), db: Session = Depends(get_db)):
    u = db.get(User, c.user.id)
    if u.avatar_path:
        Path(u.avatar_path).unlink(missing_ok=True)
    u.avatar_path = u.avatar_sha256 = u.avatar_type = None
    db.commit()
    c.user = u
    return _me_out(c, db.get(Organization, c.org_id))


@app.get("/v1/me/avatar")
def get_avatar(c: Ctx = Depends(ctx)):
    u = c.user
    if not u.avatar_path or not Path(u.avatar_path).exists():
        raise HTTPException(404, "profil görseli yok")
    return Response(Path(u.avatar_path).read_bytes(), media_type=u.avatar_type,
                    headers={"Cache-Control": "private, max-age=86400"})


class PasswordIn(BaseModel):
    current_password: str = Field(min_length=1, max_length=200)
    new_password: str = Field(max_length=200)


@app.post("/v1/me/password")
def change_password(body: PasswordIn, c: Ctx = Depends(ctx), db: Session = Depends(get_db)):
    """Şifre değiştirme. Mevcut şifre doğrulanır; diğer cihazlardaki oturumlar kapanır, bu oturum açık kalır."""
    u = db.get(User, c.user.id)
    if not check_password(body.current_password, u.password_hash):
        raise HTTPException(400, "mevcut şifre hatalı")
    new = body.new_password
    if len(new) < 8:
        raise HTTPException(400, "yeni şifre en az 8 karakter olmalı")
    if new == body.current_password:
        raise HTTPException(400, "yeni şifre eskisiyle aynı olamaz")
    u.password_hash = hash_password(new)
    closed = 0
    for t in db.scalars(select(ApiToken).where(ApiToken.user_id == u.id, ApiToken.token_hash != c.token_hash)):
        db.delete(t)
        closed += 1
    db.commit()
    return {"ok": True, "other_sessions_closed": closed}


@app.get("/v1/notifications")
def notifications(c: Ctx = Depends(ctx), db: Session = Depends(get_db)):
    """Bildirimler: inceleme bekleyen denemeler, yeni sonuçlar, raporlar; yöneticiye FutbolOkulu uyarıları.
    Antrenör yalnız sorumlu olduğu takımların sporcularını görür."""
    since = datetime.now(timezone.utc) - timedelta(days=14)
    items: list[dict] = []
    if c.role == "admin":
        visible = None
    else:
        today = date.today()
        visible = set(db.scalars(select(TeamMembership.athlete_id).where(
            TeamMembership.team_id.in_(c.team_ids or ["-"]), TeamMembership.start_date <= today,
            (TeamMembership.end_date.is_(None)) | (TeamMembership.end_date >= today))))
    names = {a.id: f"{a.first_name} {a.last_name}" for a in db.scalars(
        select(Athlete).where(Athlete.organization_id == c.org_id))}

    def ok(aid):
        return visible is None or aid in visible

    for a in db.scalars(select(Attempt).where(Attempt.organization_id == c.org_id, Attempt.status == "review_required",
                                              Attempt.captured_at >= since).order_by(Attempt.captured_at.desc()).limit(30)):
        if ok(a.athlete_id):
            items.append({"id": f"att:{a.id}", "kind": "review", "title": "İnceleme bekleyen deneme",
                          "body": f"{names.get(a.athlete_id, 'Sporcu')}: otomatik ölçüm emin olamadı, kontrol edin.",
                          "at": _iso(a.captured_at), "link": f"/session/{a.session_id}"})
    for r in db.scalars(select(TestResult).where(TestResult.organization_id == c.org_id, TestResult.status == "published",
                                                 TestResult.updated_at >= since).order_by(TestResult.updated_at.desc()).limit(30)):
        if ok(r.athlete_id):
            m = next((x for x in r.metrics or [] if x.get("primary") or x.get("code") == "jump_height"), None)
            val = f"{m['value']:g} {m['unit']}" if m else ""
            items.append({"id": f"res:{r.id}:{r.revision}", "kind": "result",
                          "title": "Sonuç düzeltildi" if r.revision > 1 else "Yeni sonuç",
                          "body": f"{names.get(r.athlete_id, 'Sporcu')} · CMJ {val}".strip(),
                          "at": _iso(r.updated_at), "link": f"/athlete/{r.athlete_id}"})
    for rep in db.scalars(select(AthleteReport).where(AthleteReport.organization_id == c.org_id,
                                                      AthleteReport.created_at >= since).order_by(AthleteReport.created_at.desc()).limit(10)):
        if ok(rep.athlete_id):
            items.append({"id": f"rep:{rep.id}", "kind": "report", "title": "Gelişim raporu hazır",
                          "body": names.get(rep.athlete_id, "Sporcu"), "at": _iso(rep.created_at),
                          "link": f"/report/{rep.athlete_id}"})
    if c.role == "admin":
        conn = db.scalar(select(IntegrationConnection).where(IntegrationConnection.organization_id == c.org_id,
                                                             IntegrationConnection.provider == "futbolokulu"))
        summ = (conn.last_sync_summary or {}) if conn else {}
        at = _iso(conn.last_sync_at) if conn and conn.last_sync_at else None
        if summ.get("pending_matches"):
            items.append({"id": f"fo:pm:{at}", "kind": "integration", "title": "Eşleşme bekleyen sporcular",
                          "body": f"{len(summ['pending_matches'])} FutbolOkulu sporcusu için profil seçin.", "at": at,
                          "link": "/integrations"})
        if summ.get("coaches_pending"):
            items.append({"id": f"fo:cp:{at}", "kind": "integration", "title": "Davet bekleyen antrenörler",
                          "body": f"{len(summ['coaches_pending'])} antrenörün Quadra Lab hesabı yok.", "at": at,
                          "link": "/integrations"})
    items.sort(key=lambda x: x["at"] or "", reverse=True)
    return {"items": items[:50]}


# ================================================================ takım ve sporcu

def _athlete_out(a: Athlete) -> dict:
    return {"id": a.id, "first_name": a.first_name, "last_name": a.last_name,
            "name": f"{a.first_name} {a.last_name}", "birth_year": a.birth_year,
            "jersey_number": a.jersey_number, "consent_withdrawn": a.consent_withdrawn_at is not None}


def _roster(db, team_id) -> list[Athlete]:
    today = date.today()
    return list(db.scalars(
        select(Athlete).join(TeamMembership, TeamMembership.athlete_id == Athlete.id)
        .where(TeamMembership.team_id == team_id, TeamMembership.start_date <= today,
               (TeamMembership.end_date.is_(None)) | (TeamMembership.end_date >= today))
        .order_by(Athlete.jersey_number, Athlete.last_name)))


class TeamIn(BaseModel):
    name: str
    age_group: Optional[str] = None


@app.get("/v1/teams")
def list_teams(c: Ctx = Depends(ctx), db: Session = Depends(get_db)):
    teams = db.scalars(select(Team).where(Team.organization_id == c.org_id).order_by(Team.name))
    return [{"id": t.id, "name": t.name, "age_group": t.age_group,
             "athlete_count": len(_roster(db, t.id))} for t in teams if c.can_team(t.id)]


@app.post("/v1/teams", status_code=201)
def create_team(body: TeamIn, c: Ctx = Depends(ctx), db: Session = Depends(get_db)):
    require_admin(c)
    org = db.get(Organization, c.org_id)
    P.require_room(org, "teams", db.scalar(select(func.count()).select_from(Team).where(Team.organization_id == c.org_id)))
    t = Team(organization_id=c.org_id, name=body.name, age_group=body.age_group)
    db.add(t)
    db.commit()
    return {"id": t.id, "name": t.name, "age_group": t.age_group}


@app.get("/v1/teams/{team_id}/athletes")
def team_athletes(team_id: str, c: Ctx = Depends(ctx), db: Session = Depends(get_db)):
    _team(db, team_id, c)
    return [_athlete_out(a) for a in _roster(db, team_id)]


class AthleteIn(BaseModel):
    first_name: str
    last_name: str
    birth_year: Optional[int] = None
    jersey_number: Optional[int] = None
    team_id: Optional[str] = None


def _athlete_count(db, org_id) -> int:
    return db.scalar(select(func.count()).select_from(Athlete).where(Athlete.organization_id == org_id)) or 0


@app.post("/v1/athletes", status_code=201)
def create_athlete(body: AthleteIn, c: Ctx = Depends(ctx), db: Session = Depends(get_db)):
    if body.team_id:
        _team(db, body.team_id, c)
    elif c.role != "admin":
        raise HTTPException(400, "team_id gerekli")
    P.require_room(db.get(Organization, c.org_id), "athletes", _athlete_count(db, c.org_id))
    a = Athlete(organization_id=c.org_id, first_name=body.first_name, last_name=body.last_name,
                birth_year=body.birth_year, jersey_number=body.jersey_number)
    db.add(a)
    db.flush()
    if body.team_id:
        db.add(TeamMembership(team_id=body.team_id, athlete_id=a.id, start_date=date.today()))
    db.commit()
    return _athlete_out(a)


@app.get("/v1/athletes")
def list_athletes(team_id: Optional[str] = None, q: Optional[str] = None, c: Ctx = Depends(ctx),
                  db: Session = Depends(get_db)):
    """Sporcu listesi: güncel takım, son iki CMJ sonucu (değişim için)."""
    today = date.today()
    teams = {t.id: t for t in db.scalars(select(Team).where(Team.organization_id == c.org_id)) if c.can_team(t.id)}
    tms = db.scalars(select(TeamMembership).where(TeamMembership.team_id.in_(list(teams)),
                                                  TeamMembership.start_date <= today,
                                                  (TeamMembership.end_date.is_(None)) | (TeamMembership.end_date >= today)))
    team_of = {tm.athlete_id: tm.team_id for tm in tms}
    if team_id:
        team_of = {a: t for a, t in team_of.items() if t == team_id}
    athletes = list(db.scalars(select(Athlete).where(Athlete.id.in_(list(team_of)))))
    if q:
        ql = q.lower()
        athletes = [a for a in athletes if ql in f"{a.first_name} {a.last_name}".lower()]
    res = {}
    for r in db.scalars(select(TestResult).join(ProtocolVersion)
                        .where(TestResult.athlete_id.in_([a.id for a in athletes]), TestResult.status == "published",
                               ProtocolVersion.test_code == "cmj").order_by(TestResult.measured_at)):
        res.setdefault(r.athlete_id, []).append(r)
    out = []
    for a in athletes:
        rs = res.get(a.id, [])
        val = lambda r: next(m["value"] for m in r.metrics if m["code"] == "jump_height")
        out.append({**_athlete_out(a), "team_id": team_of[a.id], "team_name": teams[team_of[a.id]].name,
                    "last_cmj": ({"value": val(rs[-1]), "measured_at": rs[-1].measured_at.isoformat()} if rs else None),
                    "prev_cmj": ({"value": val(rs[-2]), "measured_at": rs[-2].measured_at.isoformat()} if len(rs) > 1 else None),
                    "cmj_count": len(rs)})
    out.sort(key=lambda x: x["name"])
    return out


# ================================================================ Excel ile toplu ekleme

IMPORT_MAX_BYTES = 2 * 1024 * 1024


def _import_teams(db, c: Ctx) -> list[Team]:
    return [t for t in db.scalars(select(Team).where(Team.organization_id == c.org_id).order_by(Team.name))
            if c.can_team(t.id)]


@app.get("/v1/athletes/import/template")
def import_template(c: Ctx = Depends(ctx), db: Session = Depends(get_db)):
    data = template_xlsx([t.name for t in _import_teams(db, c)])
    return Response(data, media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                    headers={"Content-Disposition": 'attachment; filename="quadra-lab-sporcu-sablonu.xlsx"'})


@app.post("/v1/athletes/import")
async def import_athletes(file: UploadFile = File(...), dry_run: bool = Query(True),
                          team_id: Optional[str] = Query(None),
                          c: Ctx = Depends(ctx), db: Session = Depends(get_db)):
    """Önizleme (dry_run=true) satır satır durumu döner; dry_run=false yalnız 'new' satırları ekler.
    Aynı dosya iki kez yüklenirse ikinci seferde satırlar 'duplicate' olur, çift kayıt oluşmaz."""
    org = db.get(Organization, c.org_id)
    P.require_feature(org, "excel_import")
    content = await file.read(IMPORT_MAX_BYTES + 1)
    if len(content) > IMPORT_MAX_BYTES:
        raise HTTPException(413, "dosya en fazla 2 MB olabilir")
    teams = _import_teams(db, c)
    if team_id is not None and team_id not in {t.id for t in teams}:
        raise HTTPException(404, "bulunamadı")
    existing = {(tr_fold(a.first_name), tr_fold(a.last_name), a.birth_year)
                for a in db.scalars(select(Athlete).where(Athlete.organization_id == c.org_id))}
    try:
        rows = parse_import(content, file.filename or "", {tr_fold(t.name): t.id for t in teams}, existing,
                            default_team_id=team_id)
    except ImportError_ as e:
        raise HTTPException(400, str(e))
    created = 0
    if not dry_run:
        new = [r for r in rows if r.status == "new"]
        P.require_room(org, "athletes", _athlete_count(db, c.org_id), len(new))
        today = date.today()
        for r in new:
            a = Athlete(organization_id=c.org_id, first_name=r.first_name, last_name=r.last_name,
                        birth_year=r.birth_year, jersey_number=r.jersey_number)
            db.add(a)
            db.flush()
            db.add(TeamMembership(team_id=r.team_id, athlete_id=a.id, start_date=today))
            r.status = "created"
            created += 1
        db.commit()
    return {"dry_run": dry_run, "summary": {**import_summary(rows), "created": created},
            "rows": [r.out() for r in rows]}


# ================================================================ plan ve abonelik

@app.get("/v1/plan")
def get_plan(c: Ctx = Depends(ctx), db: Session = Depends(get_db)):
    org = db.get(Organization, c.org_id)
    code = P.plan_of(org)
    r = P.PLANS[code]
    return {"plan": code, "name": r["name"], "limits": r["limits"], "tests": r["tests"], "features": r["features"],
            "expires_at": org.plan_expires_at.isoformat() if org.plan_expires_at and code == "pro" else None,
            "usage": {"teams": db.scalar(select(func.count()).select_from(Team).where(Team.organization_id == c.org_id)),
                      "athletes": _athlete_count(db, c.org_id)},
            # RevenueCat'te uygulama kullanıcı kimliği kulüp kimliğidir: abonelik kulübe bağlanır.
            "billing_user_id": org.id}


RC_PRO_EVENTS = {"INITIAL_PURCHASE", "RENEWAL", "UNCANCELLATION", "PRODUCT_CHANGE", "NON_RENEWING_PURCHASE",
                 "SUBSCRIPTION_EXTENDED", "TEMPORARY_ENTITLEMENT_GRANT"}


@app.post("/v1/billing/revenuecat")
def revenuecat_webhook(payload: dict, authorization: str = Header(default=""), db: Session = Depends(get_db)):
    """RevenueCat web kancası. Panelde yetkilendirme başlığı olarak QL_RC_WEBHOOK_SECRET girilir.
    İptal (CANCELLATION) süre bitene kadar Pro'yu korur; EXPIRATION ücretsize döndürür."""
    secret = os.environ.get("QL_RC_WEBHOOK_SECRET")
    if not secret or not secrets.compare_digest(authorization.removeprefix("Bearer ").strip(), secret):
        raise HTTPException(401, "yetkisiz")
    ev = payload.get("event") or {}
    org = db.get(Organization, str(ev.get("app_user_id") or ""))
    if org is None:
        return {"ok": True, "ignored": "bilinmeyen kulüp"}
    kind = ev.get("type")
    exp_ms = ev.get("expiration_at_ms")
    exp = datetime.fromtimestamp(exp_ms / 1000, tz=timezone.utc) if exp_ms else None
    if kind in RC_PRO_EVENTS:
        org.plan, org.plan_expires_at = "pro", exp
    elif kind == "EXPIRATION":
        org.plan, org.plan_expires_at = "free", None
    elif kind == "CANCELLATION" and exp is not None:
        org.plan_expires_at = exp
    db.commit()
    return {"ok": True, "plan": P.plan_of(org)}


# ================================================================ OTA test kataloğu

CATALOG_PATH = Path(os.environ.get("QL_CATALOG_PATH") or Path(__file__).with_name("catalog_default.json"))


@app.get("/v1/catalog")
def get_catalog(c: Ctx = Depends(ctx), db: Session = Depends(get_db)):
    """Uygulama test listesini, açıklamalarını ve hangi testlerin açık olduğunu buradan alır.
    Yeni test veya kural eklemek için uygulama güncellemesi gerekmez: katalog dosyası ve
    ProtocolVersion kaydı güncellenir. Çekim kuralları (süre, deneme sayısı, eşikler) oturumla
    birlikte ProtocolVersion.config içinde gelir."""
    import json
    cat = json.loads(CATALOG_PATH.read_text(encoding="utf-8"))
    org = db.get(Organization, c.org_id)
    allowed = P.rules(org)["tests"]
    have = set(db.scalars(select(ProtocolVersion.test_code)))
    tests = []
    for t in cat["tests"]:
        active = bool(t.get("active")) and t["code"] in have
        tests.append({**t, "active": active, "locked": active and allowed is not None and t["code"] not in allowed})
    return {"version": cat.get("version", 1), "updated": cat.get("updated"), "tests": tests}


class MoveIn(BaseModel):
    team_id: str


@app.post("/v1/athletes/{athlete_id}/move-team")
def move_athlete(athlete_id: str, body: MoveIn, c: Ctx = Depends(ctx), db: Session = Depends(get_db)):
    require_admin(c)
    a = _athlete(db, athlete_id, c)
    _team(db, body.team_id, c)
    today = date.today()
    for tm in db.scalars(select(TeamMembership).where(TeamMembership.athlete_id == a.id,
                                                      TeamMembership.end_date.is_(None))):
        tm.end_date = today - timedelta(days=1)  # bitiş dahil; yeni takım bugün başlar
    db.add(TeamMembership(team_id=body.team_id, athlete_id=a.id, start_date=today))
    db.commit()
    return {"ok": True}


# ================================================================ test kataloğu

@app.get("/v1/tests")
def list_tests(c: Ctx = Depends(ctx), db: Session = Depends(get_db)):
    out = []
    for td in db.scalars(select(TestDefinition)):
        pv = db.scalar(select(ProtocolVersion).where(ProtocolVersion.test_code == td.code)
                       .order_by(ProtocolVersion.version.desc()))
        out.append({"code": td.code, "name": td.name, "metrics": td.metrics,
                    "interpretation": td.interpretation,
                    "protocol": {"id": pv.id, "version": pv.version, **pv.config}})
    return out


# ================================================================ oturumlar

class SessionIn(BaseModel):
    team_id: str
    test_code: str = "cmj"
    athlete_ids: Optional[list[str]] = None
    session_date: Optional[date] = None


def _attempt_out(a: Attempt) -> dict:
    return {"id": a.id, "session_id": a.session_id, "athlete_id": a.athlete_id, "status": a.status,
            "metrics": a.metrics, "quality": a.quality, "reason_code": a.reason_code,
            "source": a.source, "algorithm_version": a.algorithm_version,
            "captured_at": a.captured_at.isoformat() if a.captured_at else None,
            "has_video": bool(a.video_path)}


def _result_out(r: TestResult) -> dict:
    return {"id": r.id, "athlete_id": r.athlete_id, "team_id": r.team_id, "session_id": r.session_id,
            "test_code": r.protocol.test_code, "protocol_version": r.protocol.version,
            "measured_at": r.measured_at.isoformat(), "valid_attempts": r.valid_attempts,
            "metrics": r.metrics, "status": r.status, "revision": r.revision}


def _session_out(db, s: TestSession) -> dict:
    attempts = list(db.scalars(select(Attempt).where(Attempt.session_id == s.id)
                               .order_by(Attempt.captured_at)))
    results = {r.athlete_id: r for r in db.scalars(select(TestResult).where(TestResult.session_id == s.id))}
    required = s.protocol.config["rules"]["required_valid_attempts"]
    parts = []
    for p in s.participants:
        pa = [a for a in attempts if a.athlete_id == p.athlete_id]
        r = results.get(p.athlete_id)
        parts.append({
            "athlete": _athlete_out(p.athlete), "position": p.position, "status": p.status,
            "valid_attempts": sum(a.status == "valid" for a in pa),
            "required_valid_attempts": required,
            "attempts": [_attempt_out(a) for a in pa],
            "result": _result_out(r) if r else None,
        })
    return {"id": s.id, "team_id": s.team_id, "session_date": s.session_date.isoformat(),
            "status": s.status, "test_code": s.protocol.test_code,
            "protocol": {"id": s.protocol.id, "version": s.protocol.version, **s.protocol.config},
            "participants": parts}


@app.post("/v1/sessions", status_code=201)
def create_session(body: SessionIn, c: Ctx = Depends(ctx), db: Session = Depends(get_db)):
    team = _team(db, body.team_id, c)
    pv = db.scalar(select(ProtocolVersion).where(ProtocolVersion.test_code == body.test_code)
                   .order_by(ProtocolVersion.version.desc()))
    if not pv:
        raise HTTPException(400, "bilinmeyen test")
    P.require_test(db.get(Organization, c.org_id), body.test_code)
    roster = _roster(db, team.id)
    if body.athlete_ids is not None:
        by_id = {a.id: a for a in roster}
        missing = [i for i in body.athlete_ids if i not in by_id]
        if missing:
            raise HTTPException(400, f"takımda olmayan sporcu: {missing}")
        athletes = [by_id[i] for i in body.athlete_ids]
    else:
        athletes = roster
    s = TestSession(organization_id=c.org_id, team_id=team.id, coach_id=c.user.id, protocol_id=pv.id,
                    session_date=body.session_date or date.today())
    for i, a in enumerate(athletes):
        s.participants.append(SessionParticipant(athlete_id=a.id, position=i))
    db.add(s)
    db.commit()
    return _session_out(db, s)


@app.get("/v1/sessions")
def list_sessions(team_id: Optional[str] = None, c: Ctx = Depends(ctx), db: Session = Depends(get_db)):
    q = select(TestSession).where(TestSession.organization_id == c.org_id)
    if team_id:
        q = q.where(TestSession.team_id == team_id)
    out = []
    for s in db.scalars(q.order_by(TestSession.created_at.desc()).limit(50)):
        if c.can_team(s.team_id):
            out.append({"id": s.id, "team_id": s.team_id, "session_date": s.session_date.isoformat(),
                        "status": s.status, "test_code": s.protocol.test_code,
                        "participants": len(s.participants)})
    return out


@app.get("/v1/sessions/{session_id}")
def get_session(session_id: str, c: Ctx = Depends(ctx), db: Session = Depends(get_db)):
    return _session_out(db, _session(db, session_id, c))


class ParticipantAction(BaseModel):
    action: str  # skip | unskip | move
    position: Optional[int] = None


@app.post("/v1/sessions/{session_id}/participants/{athlete_id}")
def participant_action(session_id: str, athlete_id: str, body: ParticipantAction,
                       c: Ctx = Depends(ctx), db: Session = Depends(get_db)):
    s = _session(db, session_id, c)
    parts = list(s.participants)
    p = next((x for x in parts if x.athlete_id == athlete_id), None)
    if not p:
        raise HTTPException(404, "katılımcı yok")
    if body.action == "skip":
        p.status = "skipped"
    elif body.action == "unskip":
        p.status = "pending"
        recompute_result(db, s.id, athlete_id, c.user.id, "unskip")
    elif body.action == "move" and body.position is not None:
        parts.remove(p)
        parts.insert(max(0, min(body.position, len(parts))), p)
        for i, x in enumerate(parts):
            x.position = i
    else:
        raise HTTPException(400, "geçersiz işlem")
    db.commit()
    return _session_out(db, s)


@app.post("/v1/sessions/{session_id}/participants")
def add_participant(session_id: str, athlete_id: str = Query(...),
                    c: Ctx = Depends(ctx), db: Session = Depends(get_db)):
    s = _session(db, session_id, c)
    _athlete(db, athlete_id, c)
    if not any(p.athlete_id == athlete_id for p in s.participants):
        s.participants.append(SessionParticipant(athlete_id=athlete_id, position=len(s.participants)))
        db.commit()
    return _session_out(db, s)


@app.get("/v1/sessions/{session_id}/summary")
def session_summary(session_id: str, c: Ctx = Depends(ctx), db: Session = Depends(get_db)):
    s = _session(db, session_id, c)
    full = _session_out(db, s)
    completed, missing, review = [], [], []
    for p in full["participants"]:
        row = {"athlete": p["athlete"], "status": p["status"], "valid_attempts": p["valid_attempts"],
               "result": p["result"]}
        if any(a["status"] == "review_required" for a in p["attempts"]):
            review.append(row)
        if p["result"] and p["result"]["status"] == "published":
            completed.append(row)
        else:
            missing.append(row)
    return {"session_id": s.id, "completed": completed, "missing": missing, "review_required": review}


@app.post("/v1/sessions/{session_id}/close")
def close_session(session_id: str, c: Ctx = Depends(ctx), db: Session = Depends(get_db)):
    s = _session(db, session_id, c)
    s.status = "closed"
    db.commit()
    return session_summary(session_id, c, db)


# ================================================================ denemeler

class AttemptIn(BaseModel):
    id: str = Field(min_length=8, max_length=64)
    session_id: str
    athlete_id: str
    captured_at: Optional[datetime] = None
    side: Optional[str] = None
    device: Optional[dict] = None


@app.post("/v1/attempts")
def create_attempt(body: AttemptIn, c: Ctx = Depends(ctx), db: Session = Depends(get_db)):
    """İdempotent: aynı kimlikle tekrar çağrı mevcut denemeyi döndürür."""
    s = _session(db, body.session_id, c)
    existing = db.get(Attempt, body.id)
    if existing:
        if existing.organization_id != c.org_id:
            raise HTTPException(409, "deneme kimliği kullanımda")
        if existing.session_id != s.id:
            raise HTTPException(409, "deneme başka oturuma ait")
        return _attempt_out(existing)
    if not any(p.athlete_id == body.athlete_id for p in s.participants):
        raise HTTPException(400, "sporcu bu oturumda değil")
    if s.status != "open":
        raise HTTPException(409, "oturum kapalı")
    ath = db.get(Athlete, body.athlete_id)
    if ath and ath.consent_withdrawn_at:
        raise HTTPException(409, {"error": "consent_withdrawn", "message": "Sporcunun ölçüm onayı geri çekilmiş"})
    a = Attempt(id=body.id, organization_id=c.org_id, session_id=s.id, athlete_id=body.athlete_id,
                protocol_id=s.protocol_id, side=body.side, device=body.device,
                captured_at=body.captured_at or utcnow(), status="uploading")
    db.add(a)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        a = db.get(Attempt, body.id)
    return _attempt_out(a)


def _store_attempt_video(db: Session, a: Attempt, file: UploadFile, fo: bool = False, simulate=None) -> Attempt:
    """Denemenin videosunu kaydeder ve analizi başlatır. Aynı klip yeniden yüklenirse yeni iş açmaz."""
    def err(code, status, key, msg):
        raise HTTPException(status, {"error": key, "message": msg} if fo or key in ("attempt_cancelled",) else msg)
    if a.status == "cancelled":
        err("cancelled", 409, "attempt_cancelled", "Deneme iptal edildi (ör. ölçüm onayı geri çekildi)")
    org_dir = VIDEO_DIR / a.organization_id
    org_dir.mkdir(parents=True, exist_ok=True)
    h = hashlib.sha256()
    size = 0
    head = b""
    fd, tmp = tempfile.mkstemp(dir=org_dir, suffix=".part")
    with os.fdopen(fd, "wb") as out:
        while chunk := file.file.read(1024 * 1024):
            if len(head) < 12:
                head += chunk[:12]
            size += len(chunk)
            if size > MAX_UPLOAD_BYTES:
                out.close()
                os.unlink(tmp)
                err("size", 413, "video_too_large", f"video en fazla {MAX_UPLOAD_BYTES // (1024 * 1024)} MB olabilir")
            h.update(chunk)
            out.write(chunk)
    if fo and head[4:8] != b"ftyp":
        os.unlink(tmp)
        err("type", 415, "unsupported_video", "Video MP4 veya MOV (ISO BMFF) olmalı")
    sha = h.hexdigest()
    if a.video_sha256 == sha and a.status != "uploading":
        # Aynı klip yeniden yüklendi (bağlantı koptu vb.): yeni iş açma
        os.unlink(tmp)
        return a
    if a.video_sha256 and a.status in ("valid", "retake_required", "review_required"):
        os.unlink(tmp)
        err("done", 409, "already_analyzed",
            "bu denemenin videosu zaten analiz edildi; yeni çekim için yeni deneme kimliği kullanın")
    ext = Path(file.filename or "clip.mp4").suffix.lower() or ".mp4"
    if ext not in (".mp4", ".mov", ".m4v", ".3gp"):
        ext = ".mp4"
    final = org_dir / f"{a.id}{ext}"
    shutil.move(tmp, final)
    a.video_path = str(final)
    a.video_sha256 = sha
    a.status = "analyzing"
    db.commit()
    if simulate is not None:
        # Yalnız deneme kulübü: gerçek analiz yerine istenen sonuç uygulanır
        from .services import apply_analysis
        apply_analysis(db, a, simulate)
        db.commit()
        return a
    worker.enqueue(a.id)
    db.refresh(a)
    return a


@app.put("/v1/attempts/{attempt_id}/video")
def upload_video(attempt_id: str, file: UploadFile = File(...), c: Ctx = Depends(ctx),
                 db: Session = Depends(get_db)):
    a = _get_org_obj(db, Attempt, attempt_id, c)
    _session(db, a.session_id, c)
    return _attempt_out(_store_attempt_video(db, a, file))


@app.get("/v1/attempts/{attempt_id}")
def get_attempt(attempt_id: str, c: Ctx = Depends(ctx), db: Session = Depends(get_db)):
    a = _get_org_obj(db, Attempt, attempt_id, c)
    _session(db, a.session_id, c)
    return _attempt_out(a)


@app.get("/v1/attempts/{attempt_id}/video")
def get_attempt_video(attempt_id: str, c: Ctx = Depends(ctx), db: Session = Depends(get_db)):
    a = _get_org_obj(db, Attempt, attempt_id, c)
    _session(db, a.session_id, c)
    if not a.video_path or not Path(a.video_path).exists():
        raise HTTPException(404, "video yok")
    return FileResponse(a.video_path)


class ReassignIn(BaseModel):
    athlete_id: str


@app.post("/v1/attempts/{attempt_id}/reassign")
def reassign_attempt(attempt_id: str, body: ReassignIn, c: Ctx = Depends(ctx), db: Session = Depends(get_db)):
    """Yanlış sporcuya bağlanan denemeyi düzelt. Eski sporcunun sonucu yeterli deneme kalmazsa
    geri çekilir (revoked), yeni sporcunun sonucu oluşturulur/güncellenir."""
    a = _get_org_obj(db, Attempt, attempt_id, c)
    s = _session(db, a.session_id, c)
    _athlete(db, body.athlete_id, c)
    if a.athlete_id == body.athlete_id:
        return _attempt_out(a)
    if not any(p.athlete_id == body.athlete_id for p in s.participants):
        s.participants.append(SessionParticipant(athlete_id=body.athlete_id, position=len(s.participants)))
        db.flush()
    old = a.athlete_id
    a.athlete_id = body.athlete_id
    db.flush()
    recompute_result(db, s.id, old, c.user.id, f"attempt {a.id} moved to another athlete")
    recompute_result(db, s.id, body.athlete_id, c.user.id, f"attempt {a.id} moved from another athlete")
    db.commit()
    return _attempt_out(a)


class ReviewIn(BaseModel):
    decision: str  # accept_manual | invalidate | reanalyze
    flight_time_ms: Optional[float] = None
    note: Optional[str] = None


@app.post("/v1/attempts/{attempt_id}/review")
def review_attempt(attempt_id: str, body: ReviewIn, c: Ctx = Depends(ctx), db: Session = Depends(get_db)):
    from .analysis.cmj import jump_height_cm
    a = _get_org_obj(db, Attempt, attempt_id, c)
    s = _session(db, a.session_id, c)
    if body.decision == "accept_manual":
        if not body.flight_time_ms or not (100 <= body.flight_time_ms <= 1000):
            raise HTTPException(400, "flight_time_ms 100–1000 arasında olmalı")
        a.status = "valid"
        a.source = "manual"
        a.metrics = {"flight_time_ms": round(body.flight_time_ms, 1),
                     "jump_height_cm": round(jump_height_cm(body.flight_time_ms), 1)}
        a.reason_code = None
    elif body.decision == "invalidate":
        a.status = "retake_required"
        a.reason_code = "coach_invalidated"
    elif body.decision == "reanalyze":
        if not a.video_path:
            raise HTTPException(400, "video yok")
        a.status = "analyzing"
        db.commit()
        worker.enqueue(a.id)
        return _attempt_out(a)
    else:
        raise HTTPException(400, "geçersiz karar")
    recompute_result(db, s.id, a.athlete_id, c.user.id, f"review:{body.decision}" + (f" {body.note}" if body.note else ""))
    db.commit()
    return _attempt_out(a)


# ================================================================ sonuçlar ve karşılaştırma

@app.get("/v1/athletes/{athlete_id}/results")
def athlete_results(athlete_id: str, test_code: str = "cmj", c: Ctx = Depends(ctx), db: Session = Depends(get_db)):
    a = _athlete(db, athlete_id, c)
    rows = db.scalars(select(TestResult).join(ProtocolVersion)
                      .where(TestResult.athlete_id == a.id, TestResult.status == "published",
                             ProtocolVersion.test_code == test_code)
                      .order_by(TestResult.measured_at))
    return {"athlete": _athlete_out(a), "test_code": test_code, "results": [_result_out(r) for r in rows]}


@app.get("/v1/athletes/{athlete_id}/profile")
def get_athlete_profile(athlete_id: str, c: Ctx = Depends(ctx), db: Session = Depends(get_db)):
    """Tüm testler tek profilde: son değer, değişim, takım medyanı, yaş grubu karşılaştırması."""
    a = _athlete(db, athlete_id, c)
    return athlete_profile(db, a)


@app.get("/v1/norms")
def get_norms(test_code: str = "cmj", c: Ctx = Depends(ctx), db: Session = Depends(get_db)):
    """Kulüp içi yaş grubu dağılımı (son 12 ay, sporcu başına son sonuç)."""
    if test_code != "cmj":
        raise HTTPException(404, "bu test için henüz veri yok")
    groups = [{k: v for k, v in g.items() if k != "_values"} for g in age_norms(db, c.org_id, test_code)]
    return {"test_code": test_code, "window_days": 365, "groups": groups}


def _report_out(r: AthleteReport) -> dict:
    return {"id": r.id, "athlete_id": r.athlete_id, "created_at": r.created_at.isoformat(),
            "generator": r.generator, "ai": r.generator.startswith("ai:"), "report": r.report,
            "sources": [{"test": t["test"], "protocol_version": t["protocol_version"],
                         "result_ids": [v["result_id"] for v in t["values"]]} for t in r.facts.get("tests", [])]}


@app.post("/v1/athletes/{athlete_id}/reports", status_code=201)
def create_report(athlete_id: str, c: Ctx = Depends(ctx), db: Session = Depends(get_db)):
    a = _athlete(db, athlete_id, c)
    P.require_feature(db.get(Organization, c.org_id), "ai_report")
    facts = report_facts(athlete_profile(db, a))
    rep, generator = generate_report(facts)
    r = AthleteReport(organization_id=c.org_id, athlete_id=a.id, created_by=c.user.id,
                      generator=generator, facts=facts, report=rep.model_dump())
    db.add(r)
    db.commit()
    return _report_out(r)


@app.get("/v1/athletes/{athlete_id}/reports")
def list_reports(athlete_id: str, c: Ctx = Depends(ctx), db: Session = Depends(get_db)):
    a = _athlete(db, athlete_id, c)
    rows = db.scalars(select(AthleteReport).where(AthleteReport.athlete_id == a.id)
                      .order_by(AthleteReport.created_at.desc()))
    return [_report_out(r) for r in rows]


@app.get("/v1/results/{result_id}/history")
def result_history(result_id: str, c: Ctx = Depends(ctx), db: Session = Depends(get_db)):
    r = _get_org_obj(db, TestResult, result_id, c)
    if not c.can_team(r.team_id):
        _athlete(db, r.athlete_id, c)
    revs = db.scalars(select(ResultRevision).where(ResultRevision.result_id == r.id).order_by(ResultRevision.revision))
    return [{"revision": v.revision, "changed_by": v.changed_by, "changed_at": v.changed_at.isoformat(),
             "reason": v.reason, "old": v.old_value, "new": v.new_value} for v in revs]


@app.get("/v1/teams/{team_id}/summary")
def team_summary(team_id: str, test_code: str = "cmj", since: Optional[date] = None, until: Optional[date] = None,
                 c: Ctx = Depends(ctx), db: Session = Depends(get_db)):
    """Takım medyanı: her sporcunun dönemdeki son sonucu. Ölçüm dönemi ve örneklem gösterilir."""
    _team(db, team_id, c)
    q = (select(TestResult).join(ProtocolVersion)
         .where(TestResult.team_id == team_id, TestResult.status == "published",
                ProtocolVersion.test_code == test_code))
    if since:
        q = q.where(TestResult.measured_at >= datetime.combine(since, datetime.min.time(), timezone.utc))
    if until:
        q = q.where(TestResult.measured_at <= datetime.combine(until, datetime.max.time(), timezone.utc))
    latest: dict[str, TestResult] = {}
    for r in db.scalars(q.order_by(TestResult.measured_at)):
        latest[(r.athlete_id, r.protocol_id)] = r
    by_protocol: dict[int, list[TestResult]] = {}
    for (_, pid), r in latest.items():
        by_protocol.setdefault(pid, []).append(r)
    out = []
    for pid, rs in by_protocol.items():
        vals = [next(m["value"] for m in r.metrics if m["code"] == "jump_height") for r in rs]
        dates = [r.measured_at for r in rs]
        out.append({
            "protocol_version": rs[0].protocol.version, "metric": "jump_height", "unit": "cm",
            "median": round(statistics.median(vals), 1), "n": len(vals),
            "period": {"from": min(dates).date().isoformat(), "to": max(dates).date().isoformat()},
            # isimli liste yalnız antrenör/yönetici için (bu uç nokta zaten yetkili)
            "athletes": [{"athlete_id": r.athlete_id, "value": v, "measured_at": r.measured_at.isoformat()}
                         for r, v in zip(rs, vals)],
        })
    return {"team_id": team_id, "test_code": test_code, "groups": out}


# ================================================================ FutbolOkulu entegrasyonu

def _platform_key(db, raw: str) -> Optional[PlatformKey]:
    return db.scalar(select(PlatformKey).where(PlatformKey.token_hash == token_hash(raw),
                                               PlatformKey.provider == "futbolokulu", PlatformKey.status == "active"))


def _approved_conns(db):
    """Bağlantıyı onaylamış kulüpler: etkin FutbolOkulu bağlantısı olanlar."""
    return db.scalars(select(IntegrationConnection).where(
        IntegrationConnection.provider == "futbolokulu", IntegrationConnection.status == "active")
        .order_by(IntegrationConnection.created_at)).all()


def integration_conn(authorization: str = Header(default=""), x_quadra_club: str = Header(default=""),
                     db: Session = Depends(get_db)) -> IntegrationConnection:
    """Kulüp anahtarı (qli_) kulübü kendisi belirler. Platform anahtarı (qlp_) tüm onaylı kulüplerde
    geçerlidir; kulüp X-Quadra-Club başlığıyla (FutbolOkulu kulüp kimliği veya Quadra Lab kulüp kimliği) seçilir."""
    if not authorization.startswith("Bearer "):
        raise HTTPException(401, {"error": "missing_key", "message": "Authorization: Bearer <anahtar> gerekli"})
    raw = authorization[7:]
    if raw.startswith("qlp_"):
        pk = _platform_key(db, raw)
        if not pk:
            raise HTTPException(401, {"error": "invalid_key", "message": "Anahtar geçersiz, iptal edilmiş veya yenilenmiş"})
        _rate_limit("pk:" + pk.id, PLATFORM_RPM)
        club = (x_quadra_club or "").strip()
        if not club:
            raise HTTPException(400, {"error": "club_required",
                                      "message": "Platform anahtarıyla her istekte X-Quadra-Club başlığı gerekli"})
        conn = db.scalar(select(IntegrationConnection).where(
            IntegrationConnection.provider == "futbolokulu", IntegrationConnection.status == "active",
            (IntegrationConnection.remote_club_id == club) | (IntegrationConnection.organization_id == club)))
        if not conn:
            # Var olmayan ile onay vermemiş kulüp aynı yanıtı alır
            raise HTTPException(403, {"error": "club_not_connected",
                                      "message": "Bu kulüp FutbolOkulu bağlantısını onaylamamış veya onayı geri çekmiş"})
    else:
        conn = db.scalar(select(IntegrationConnection).where(
            IntegrationConnection.token_hash == token_hash(raw),
            IntegrationConnection.provider == "futbolokulu", IntegrationConnection.status == "active"))
        if not conn:
            raise HTTPException(401, {"error": "invalid_key", "message": "Anahtar geçersiz, iptal edilmiş veya yenilenmiş"})
    from .fo_managed import check_access
    check_access(db, conn, pk if raw.startswith("qlp_") else None)
    _rate_limit(conn.id)
    return conn


# Entegrasyon anahtarı başına dakikada en fazla INTEGRATION_RPM istek (süreç içi, kayan pencere)
INTEGRATION_RPM = int(os.environ.get("QL_INTEGRATION_RPM", "120"))
# Platform anahtarının tüm kulüplerdeki toplamı (kulüp başı sınır ayrıca geçerli)
PLATFORM_RPM = int(os.environ.get("QL_PLATFORM_RPM", "1200"))
_rate_hits: dict[str, list[float]] = {}


def _rate_limit(key: str, limit: Optional[int] = None):
    import time
    limit = limit or INTEGRATION_RPM
    now_s = time.monotonic()
    hits = [t for t in _rate_hits.get(key, []) if now_s - t < 60]
    if len(hits) >= limit:
        retry = max(1, int(60 - (now_s - hits[0])) + 1)
        _rate_hits[key] = hits
        raise HTTPException(429, {"error": "rate_limited", "message": f"Dakikada en fazla {limit} istek"},
                            headers={"Retry-After": str(retry)})
    hits.append(now_s)
    _rate_hits[key] = hits


@app.get("/v1/integrations/futbolokulu/clubs")
def fo_platform_clubs(authorization: str = Header(default=""), db: Session = Depends(get_db)):
    """Yalnız platform anahtarıyla: bağlantıyı onaylamış kulüpler. Diğer uç noktalarda kulüp
    X-Quadra-Club başlığıyla seçilir (clubId, yoksa quadraClubId)."""
    raw = authorization[7:] if authorization.startswith("Bearer ") else ""
    if not raw:
        raise HTTPException(401, {"error": "missing_key", "message": "Authorization: Bearer <anahtar> gerekli"})
    pk = _platform_key(db, raw) if raw.startswith("qlp_") else None
    if not pk:
        raise HTTPException(401 if not raw.startswith("qli_") else 403,
                            {"error": "invalid_key" if not raw.startswith("qli_") else "platform_key_required",
                             "message": "Bu uç nokta yalnız platform anahtarıyla çalışır"})
    _rate_limit("pk:" + pk.id, PLATFORM_RPM)
    out = []
    for conn in _approved_conns(db):
        from .fo_managed import visible_to
        if not visible_to(db, conn, pk):
            continue
        org = db.get(Organization, conn.organization_id)
        if not org:
            continue
        out.append({"clubId": conn.remote_club_id, "quadraClubId": org.id, "name": org.name,
                    "sandbox": bool(org.sandbox), "plan": P.plan_of(org),
                    "connectedAt": conn.created_at.isoformat() if conn.created_at else None})
    return {"clubs": out}


@app.post("/v1/integrations/futbolokulu/connect", status_code=201)
def connect_futbolokulu(c: Ctx = Depends(ctx), db: Session = Depends(get_db)):
    """Kulüp yöneticisi bağlantıyı yetkilendirir; tek seferlik gösterilen anahtar döner."""
    require_admin(c)
    tok = "qli_" + secrets.token_urlsafe(32)
    # Kulüpte tek bağlantı: eşleşmeler ve kadro çekimi aynı bağlantıda kalır; yeni anahtar eskisini geçersiz kılar.
    # Geri çekilmiş bağlantı yeniden onaylanınca eşleşmeleriyle birlikte geri gelir.
    conn = _fo_conn(db, c, any_status=True)
    if conn is None:
        conn = IntegrationConnection(organization_id=c.org_id, provider="futbolokulu",
                                     token_hash=token_hash(tok), authorized_by=c.user.id)
        db.add(conn)
    else:
        conn.token_hash, conn.authorized_by, conn.status = token_hash(tok), c.user.id, "active"
    db.commit()
    return {"connection_id": conn.id, "token": tok}


@app.delete("/v1/integrations/futbolokulu/connect")
def disconnect_futbolokulu(c: Ctx = Depends(ctx), db: Session = Depends(get_db)):
    """Kulüp yöneticisi FutbolOkulu onayını geri çeker: kulüp anahtarı ve platform anahtarı bu kulüpte
    hemen çalışmaz olur, otomatik çekim durur. Eşleşmeler saklanır; yeniden onaylanınca geri gelir."""
    require_admin(c)
    conn = _fo_conn(db, c)
    if conn is None:
        return {"connected": False}
    conn.status = "revoked"
    db.commit()
    return {"connected": False}


FO_BASE_URL = os.environ.get("QL_FO_BASE_URL", "https://futbolokulu.org/api/quadra/v1")
_fo_transport = None  # testlerde sahte FutbolOkulu sunucusu


class FoSourceIn(BaseModel):
    api_key: str = Field(min_length=10, max_length=500)


def _fo_conn(db, c: Ctx, any_status: bool = False) -> Optional[IntegrationConnection]:
    q = select(IntegrationConnection).where(
        IntegrationConnection.organization_id == c.org_id, IntegrationConnection.provider == "futbolokulu")
    if not any_status:
        q = q.where(IntegrationConnection.status == "active")
    return db.scalar(q.order_by(IntegrationConnection.created_at.desc()))


@app.put("/v1/integrations/futbolokulu/source")
def set_fo_source(body: FoSourceIn, c: Ctx = Depends(ctx), db: Session = Depends(get_db)):
    """Kulüp yöneticisi FutbolOkulu panelinden aldığı kulüp anahtarını girer. Adres sunucu
    ayarındadır (QL_FO_BASE_URL); kullanıcı başka bir adres veremez."""
    require_admin(c)
    P.require_feature(db.get(Organization, c.org_id), "futbolokulu")
    from .futbolokulu_sync import FoClient, FoError
    try:
        club = FoClient(FO_BASE_URL, body.api_key, transport=_fo_transport).club()
    except FoError as e:
        raise HTTPException(400, str(e))
    remote_club = str(club.get("id") or "").strip() or None
    conn = _fo_conn(db, c, any_status=True)
    if remote_club:
        other = db.scalar(select(IntegrationConnection).where(
            IntegrationConnection.provider == "futbolokulu", IntegrationConnection.status == "active",
            IntegrationConnection.remote_club_id == remote_club,
            IntegrationConnection.organization_id != c.org_id))
        if other:
            raise HTTPException(409, "Bu FutbolOkulu kulübü başka bir Quadra Lab kulübüne bağlı")
    if conn is None:
        conn = IntegrationConnection(organization_id=c.org_id, provider="futbolokulu",
                                     token_hash=token_hash("qli_" + secrets.token_urlsafe(32)), authorized_by=c.user.id)
        db.add(conn)
    conn.remote_base_url, conn.remote_token, conn.status = FO_BASE_URL, body.api_key, "active"
    conn.remote_club_id, conn.authorized_by = remote_club, c.user.id
    db.commit()
    return {"connected": True, "club": club.get("name")}


@app.post("/v1/integrations/futbolokulu/sync")
def run_fo_sync(c: Ctx = Depends(ctx), db: Session = Depends(get_db)):
    """Takımları, sporcuları ve antrenör sorumluluklarını FutbolOkulu'ndan çeker."""
    require_admin(c)
    P.require_feature(db.get(Organization, c.org_id), "futbolokulu")
    from .futbolokulu_sync import FoClient, FoError, sync
    conn = _fo_conn(db, c)
    if conn is None or not conn.remote_token:
        raise HTTPException(409, "önce FutbolOkulu anahtarını girin")
    try:
        return sync(db, conn, FoClient(conn.remote_base_url or FO_BASE_URL, conn.remote_token, transport=_fo_transport))
    except FoError as e:
        db.rollback()
        raise HTTPException(502, str(e))
    except KeyError as e:
        db.rollback()
        raise HTTPException(502, f"FutbolOkulu yanıtında beklenen alan yok: {e}")


@app.get("/v1/integrations/futbolokulu/status")
def fo_status(c: Ctx = Depends(ctx), db: Session = Depends(get_db)):
    conn = _fo_conn(db, c)
    return {"connected": bool(conn and conn.remote_token),
            "last_sync_at": conn.last_sync_at.isoformat() if conn and conn.last_sync_at else None,
            "last_sync": conn.last_sync_summary if conn else None}


class MappingItem(BaseModel):
    type: str  # team | athlete
    quadraId: str
    externalId: str


class MappingsIn(BaseModel):
    mappings: list[MappingItem]


@app.put("/v1/integrations/futbolokulu/mappings")
def put_mappings(body: MappingsIn, conn: IntegrationConnection = Depends(integration_conn),
                 db: Session = Depends(get_db)):
    errors = []
    newly_mapped_athletes = []
    for i, m in enumerate(body.mappings):
        model, mmodel, fk = ((Team, TeamMapping, "team_id") if m.type == "team"
                             else (Athlete, AthleteMapping, "athlete_id") if m.type == "athlete" else (None, None, None))
        if model is None:
            errors.append({"index": i, "error": "invalid_type"}); continue
        obj = db.get(model, m.quadraId)
        if obj is None or obj.organization_id != conn.organization_id:
            errors.append({"index": i, "error": "not_found_in_club"}); continue
        by_ext = db.scalar(select(mmodel).where(mmodel.connection_id == conn.id, mmodel.external_id == m.externalId))
        by_int = db.scalar(select(mmodel).where(mmodel.connection_id == conn.id, getattr(mmodel, fk) == m.quadraId))
        if by_ext and getattr(by_ext, fk) != m.quadraId:
            errors.append({"index": i, "error": "external_id_already_mapped"}); continue
        if by_int and by_int.external_id != m.externalId:
            errors.append({"index": i, "error": "quadra_id_already_mapped"}); continue
        if not by_ext:
            db.add(mmodel(connection_id=conn.id, external_id=m.externalId, **{fk: m.quadraId}))
            if m.type == "athlete":
                newly_mapped_athletes.append(m.quadraId)
    if errors:
        db.rollback()
        raise HTTPException(422, {"error": "mapping_rejected", "message": "Eşleştirmelerin bir kısmı reddedildi; hiçbiri kaydedilmedi",
                                  "errors": errors})
    db.flush()
    # Geçmişte ölçülüp sonradan eşlenen sonuçlar yeni aktarım kaydı olarak görünür
    for aid in newly_mapped_athletes:
        for r in db.scalars(select(TestResult).where(TestResult.athlete_id == aid)):
            db.add(ResultChange(organization_id=conn.organization_id, result_id=r.id, connection_id=conn.id))
    db.commit()
    return {"ok": True, "count": len(body.mappings)}


def _enc_cursor(seq: int) -> str:
    return base64.urlsafe_b64encode(f"v1:{seq}".encode()).decode().rstrip("=")


def _dec_cursor(cur: Optional[str]) -> int:
    if not cur:
        return 0
    try:
        raw = base64.urlsafe_b64decode(cur + "=" * (-len(cur) % 4)).decode()
        v, seq = raw.split(":")
        assert v == "v1"
        return int(seq)
    except Exception:
        raise HTTPException(400, {"error": "invalid_cursor", "message": "İmleç geçersiz; son geçerli nextCursor ile devam edin"})


def _iso(dt: datetime) -> str:
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")


def _result_item(db: Session, r: TestResult, athlete_ext: str, team_ext: Optional[str]) -> dict:
    """Sonuç sözleşmesi, schemaVersion 2. Kodların anlamı: GET /v1/integrations/futbolokulu/dictionary."""
    attempts = list(db.scalars(select(Attempt).where(Attempt.session_id == r.session_id,
                                                     Attempt.athlete_id == r.athlete_id)))
    used = [a for a in attempts if a.id in (r.attempt_ids or [])]
    total = sum(a.status in ("valid", "retake_required", "review_required") for a in attempts)
    sources = {a.source for a in used}
    qualifier = ("manual" if sources == {"manual"} else "mixed" if "manual" in sources else "estimated")
    params = dict((r.protocol.config or {}).get("params", {}))
    metrics = []
    for m in r.metrics or []:
        item = {"code": m["code"], "value": m["value"], "unit": m["unit"], "method": m.get("method")}
        if m.get("side"):
            item["side"] = m["side"]
        if m.get("params"):
            item["params"] = m["params"]
        item["qualifier"] = m.get("qualifier", qualifier)
        metrics.append(item)
    out = {
        "schemaVersion": 2, "externalResultId": r.id, "revision": r.revision, "status": r.status,
        "athleteExternalId": athlete_ext, "teamExternalId": team_ext,
        "testCode": r.protocol.test_code, "protocolVersion": r.protocol.version,
        "protocolParams": params,
        "measuredAt": _iso(r.measured_at),
        "validAttempts": r.valid_attempts, "totalAttempts": total,
        "measurement": {"qualifier": qualifier,
                        "algorithmVersion": next((a.algorithm_version for a in used if a.algorithm_version), None)},
        "metrics": metrics,
        "updatedAt": _iso(r.updated_at),
    }
    if r.status == "revoked":
        out["revokeReason"] = r.revoke_reason or "insufficient_valid_attempts"
    return out


@app.get("/v1/integrations/futbolokulu/results")
def integration_results(cursor: Optional[str] = None, limit: int = Query(100, ge=1, le=500),
                        conn: IntegrationConnection = Depends(integration_conn), db: Session = Depends(get_db)):
    """Aktarım sırasına göre (ölçüm tarihine göre değil) değişen sonuçlar. Yeni, düzeltilen, geri çekilen ve
    sonradan eşlenen sonuçlar bir sonraki çekimde görünür. Aynı sayfada bir sonuç bir kez, en güncel haliyle gelir."""
    after = _dec_cursor(cursor)
    amap = {m.athlete_id: m.external_id for m in db.scalars(select(AthleteMapping).where(AthleteMapping.connection_id == conn.id))}
    tmap = {m.team_id: m.external_id for m in db.scalars(select(TeamMapping).where(TeamMapping.connection_id == conn.id))}
    q = (select(ResultChange).where(ResultChange.organization_id == conn.organization_id, ResultChange.seq > after,
                                    (ResultChange.connection_id.is_(None)) | (ResultChange.connection_id == conn.id))
         .order_by(ResultChange.seq).limit(limit + 1))
    changes = list(db.scalars(q))
    has_more = len(changes) > limit
    changes = changes[:limit]
    items, seen = [], set()
    for ch in changes:
        r = db.get(TestResult, ch.result_id)
        if r is None or r.athlete_id not in amap or r.id in seen:
            continue  # eşlenmemiş sporcu: eşlendiğinde yeni kayıt olarak gelir
        seen.add(r.id)
        items.append(_result_item(db, r, amap[r.athlete_id], tmap.get(r.team_id)))
    next_seq = changes[-1].seq if changes else after
    return {"items": items, "nextCursor": _enc_cursor(next_seq), "hasMore": has_more}


_DICTIONARY_PATH = Path(__file__).with_name("metric_dictionary.json")


@app.get("/v1/integrations/futbolokulu/dictionary")
def integration_dictionary(conn: IntegrationConnection = Depends(integration_conn)):
    """Sürümlü test ve metrik sözlüğü: kodların ekrandaki anlamı, özet kuralı, karşılaştırma yönü ve koşulları."""
    import json
    return json.loads(_DICTIONARY_PATH.read_text(encoding="utf-8"))


def _sandbox_org(db: Session, conn: IntegrationConnection) -> Organization:
    org = db.get(Organization, conn.organization_id)
    if not org.sandbox:
        raise HTTPException(403, {"error": "not_sandbox", "message": "Senaryolar yalnız deneme kulübünün anahtarıyla çalışır"})
    return org


@app.get("/v1/integrations/futbolokulu/sandbox")
def sandbox_info(conn: IntegrationConnection = Depends(integration_conn), db: Session = Depends(get_db)):
    from . import fo_sandbox
    return fo_sandbox.info(db, _sandbox_org(db, conn))


@app.post("/v1/integrations/futbolokulu/sandbox/{scenario}")
def sandbox_scenario(scenario: str, athleteExternalId: Optional[str] = None, toAthleteExternalId: Optional[str] = None,
                     conn: IntegrationConnection = Depends(integration_conn), db: Session = Depends(get_db)):
    from . import fo_sandbox
    org = _sandbox_org(db, conn)
    try:
        return fo_sandbox.run_scenario(db, org, scenario, athleteExternalId, toAthleteExternalId)
    except LookupError as e:
        db.rollback()
        raise HTTPException(404, {"error": "not_found", "message": str(e)})


class AthleteLinkIn(BaseModel):
    athlete_id: str
    external_id: str = Field(min_length=1, max_length=100)


@app.post("/v1/integrations/futbolokulu/athlete-links")
def link_fo_athlete(body: AthleteLinkIn, c: Ctx = Depends(ctx), db: Session = Depends(get_db)):
    """Yönetici, önceden açılmış Quadra Lab profilini FutbolOkulu sporcusuna bağlar. Sporcunun geçmiş
    sonuçları bir sonraki sonuç çekiminde aktarılır. Çekimin bu dış kimlik için otomatik açtığı ve henüz
    ölçümü olmayan profil varsa, üyelikleri bu profile taşınır ve o profil silinir."""
    require_admin(c)
    P.require_feature(db.get(Organization, c.org_id), "futbolokulu")
    conn = _fo_conn(db, c)
    if conn is None:
        raise HTTPException(409, "önce FutbolOkulu bağlantısı kurun")
    target = _athlete(db, body.athlete_id, c)
    ext = body.external_id.strip()
    by_int = db.scalar(select(AthleteMapping).where(AthleteMapping.connection_id == conn.id,
                                                    AthleteMapping.athlete_id == target.id))
    if by_int and by_int.external_id != ext:
        raise HTTPException(409, {"error": "quadra_id_already_mapped", "message": "Bu profil başka bir FutbolOkulu sporcusuna bağlı"})
    by_ext = db.scalar(select(AthleteMapping).where(AthleteMapping.connection_id == conn.id,
                                                    AthleteMapping.external_id == ext))
    merged = None
    if by_ext and by_ext.athlete_id != target.id:
        other = db.get(Athlete, by_ext.athlete_id)
        has_data = db.scalar(select(func.count()).select_from(Attempt).where(Attempt.athlete_id == other.id)) or \
            db.scalar(select(func.count()).select_from(TestResult).where(TestResult.athlete_id == other.id))
        if has_data:
            raise HTTPException(409, {"error": "external_id_already_mapped",
                                      "message": "Bu FutbolOkulu sporcusu ölçümü olan başka bir profile bağlı"})
        target_teams = {tm.team_id for tm in db.scalars(select(TeamMembership).where(
            TeamMembership.athlete_id == target.id, TeamMembership.end_date.is_(None)))}
        for tm in db.scalars(select(TeamMembership).where(TeamMembership.athlete_id == other.id)):
            if tm.end_date is None and tm.team_id not in target_teams:
                for old in db.scalars(select(TeamMembership).where(TeamMembership.athlete_id == target.id,
                                                                   TeamMembership.end_date.is_(None))):
                    old.end_date = date.today() - timedelta(days=1)
                tm.athlete_id = target.id
            else:
                db.delete(tm)
        for sp in db.scalars(select(SessionParticipant).where(SessionParticipant.athlete_id == other.id)):
            db.delete(sp)
        db.delete(by_ext)
        db.flush()
        if other.consent_withdrawn_at and not target.consent_withdrawn_at:
            target.consent_withdrawn_at = other.consent_withdrawn_at
        db.delete(other)
        merged = other.id
        by_ext = None
    queued = 0
    if not by_ext:
        db.add(AthleteMapping(connection_id=conn.id, athlete_id=target.id, external_id=ext))
        db.flush()
        for r in db.scalars(select(TestResult).where(TestResult.athlete_id == target.id)):
            db.add(ResultChange(organization_id=c.org_id, result_id=r.id, connection_id=conn.id))
            queued += 1
    summ = dict(conn.last_sync_summary or {})
    if summ.get("pending_matches"):
        summ["pending_matches"] = [p for p in summ["pending_matches"] if p.get("external_id") != ext]
        conn.last_sync_summary = summ
    db.commit()
    return {"ok": True, "athlete_id": target.id, "external_id": ext, "results_queued": queued,
            "merged_placeholder": merged}


@app.get("/healthz")
def healthz():
    return {"ok": True}


# ================================================================ FutbolOkulu: çekimi FutbolOkulu uygulamasından başlatma
#
# Akış: FutbolOkulu SUNUCUSU entegrasyon anahtarıyla oturum açar ve deneme oluşturur; yanıtta denemeye özel, kısa
# ömürlü bir yükleme yetkisi (qlup_…) gelir. FutbolOkulu MOBİL uygulaması videoyu yalnız bu yetkiyle yükler ve
# durumu yine bu yetkiyle sorgulayabilir. Entegrasyon anahtarı mobil uygulamaya hiç verilmez.

_FO_CAP = "/v1/integrations/futbolokulu/capture"
_PROTOCOL_MEDIA = Path(__file__).with_name("protocol_media")
UPLOAD_TOKEN_MINUTES = int(os.environ.get("QL_UPLOAD_TOKEN_MINUTES", "60"))


def _fo_err(status: int, code: str, msg: str, **extra):
    return HTTPException(status, {"error": code, "message": msg, **extra})


def _reason_messages(test_code: str, version: int) -> dict:
    p = _PROTOCOL_MEDIA / test_code / f"v{version}" / "instructions.json"
    if not p.exists():
        return {}
    import json as _json
    return {r["code"]: r for r in _json.loads(p.read_text(encoding="utf-8"))["reasonCodes"]}


def _cap_conn(conn: IntegrationConnection, db: Session) -> Organization:
    org = db.get(Organization, conn.organization_id)
    from .fo_managed import entitled
    if not P.rules(org)["features"].get("futbolokulu") and not entitled(db, conn):
        raise _fo_err(402, "pro_required", "FutbolOkulu bağlantısı Pro sürümde")
    return org


def _ext_athlete(db, conn, athlete_id: str) -> Optional[str]:
    return db.scalar(select(AthleteMapping.external_id).where(AthleteMapping.connection_id == conn.id,
                                                              AthleteMapping.athlete_id == athlete_id))


def _fo_attempt_out(db, conn_id: Optional[str], a: Attempt, reasons: Optional[dict] = None) -> dict:
    s = db.get(TestSession, a.session_id)
    reasons = reasons if reasons is not None else _reason_messages(s.protocol.test_code, s.protocol.version)
    r = reasons.get(a.reason_code or "", {})
    m = a.metrics or {}
    measurement = None
    if a.status == "valid" and m:
        measurement = {"metrics": [
            {"code": "jump_height", "value": m.get("jump_height_cm"), "unit": "cm", "method": "flight_time"},
            {"code": "flight_time", "value": m.get("flight_time_ms"), "unit": "ms", "method": "video"},
        ], "qualifier": "manual" if a.source == "manual" else "estimated", "algorithmVersion": a.algorithm_version}
    ext = db.scalar(select(AthleteMapping.external_id).where(AthleteMapping.athlete_id == a.athlete_id,
                                                             AthleteMapping.connection_id == conn_id)) if conn_id else None
    return {"attemptId": a.id, "sessionId": a.session_id, "athleteExternalId": ext, "status": a.status,
            "capturedAt": _iso(a.captured_at) if a.captured_at else None, "measurement": measurement,
            "reasonCode": a.reason_code, "action": r.get("action") if a.reason_code else None,
            "coachMessage": r.get("coachMessage") if a.reason_code else None}


def _fo_session_out(db, conn: IntegrationConnection, s: TestSession) -> dict:
    rules = s.protocol.config["rules"]
    attempts = list(db.scalars(select(Attempt).where(Attempt.session_id == s.id).order_by(Attempt.captured_at)))
    results = {r.athlete_id: r for r in db.scalars(select(TestResult).where(TestResult.session_id == s.id))}
    reasons = _reason_messages(s.protocol.test_code, s.protocol.version)
    athletes = []
    for p in s.participants:
        pa = [a for a in attempts if a.athlete_id == p.athlete_id]
        used = [a for a in pa if a.status != "cancelled"]
        valid = sum(a.status == "valid" for a in pa)
        r = results.get(p.athlete_id)
        athletes.append({
            "athleteExternalId": _ext_athlete(db, conn, p.athlete_id),
            "requiredValidAttempts": rules["required_valid_attempts"], "validAttempts": valid,
            "attemptsUsed": len(used), "maxAttempts": rules["max_attempts"],
            "remainingAttempts": max(0, rules["max_attempts"] - len(used)),
            "complete": valid >= rules["required_valid_attempts"],
            "attempts": [_fo_attempt_out(db, conn.id, a, reasons) for a in pa],
            "result": _result_item(db, r, _ext_athlete(db, conn, r.athlete_id), db.scalar(
                select(TeamMapping.external_id).where(TeamMapping.connection_id == conn.id,
                                                      TeamMapping.team_id == r.team_id))) if r else None,
        })
    team_ext = db.scalar(select(TeamMapping.external_id).where(TeamMapping.connection_id == conn.id,
                                                               TeamMapping.team_id == s.team_id))
    return {"sessionId": s.id, "clientSessionId": s.external_ref, "teamExternalId": team_ext,
            "testCode": s.protocol.test_code, "protocolVersion": s.protocol.version,
            "sessionDate": s.session_date.isoformat(), "status": s.status, "athletes": athletes}


def _fo_session(db, conn, session_id: str) -> TestSession:
    s = db.get(TestSession, session_id)
    if not s or s.organization_id != conn.organization_id:
        raise _fo_err(404, "not_found", "Oturum bulunamadı")
    return s


@app.get("/v1/integrations/futbolokulu/protocols/{test_code}")
def fo_protocol(test_code: str, version: Optional[int] = None, conn: IntegrationConnection = Depends(integration_conn),
                db: Session = Depends(get_db)):
    """Testin sürümlü çekim talimatları; medya adresleri mutlak değil, bu uç noktaya görelidir."""
    import json as _json
    q = select(ProtocolVersion).where(ProtocolVersion.test_code == test_code)
    if version:
        q = q.where(ProtocolVersion.version == version)
    pv = db.scalar(q.order_by(ProtocolVersion.version.desc()))
    p = _PROTOCOL_MEDIA / test_code / f"v{pv.version}" / "instructions.json" if pv else None
    if not p or not p.exists():
        raise _fo_err(404, "not_found", "Bu test için çekim talimatı yok")
    d = _json.loads(p.read_text(encoding="utf-8"))
    for m in d.get("media", []):
        m["url"] = f"/v1/integrations/futbolokulu/protocols/{test_code}/v{pv.version}/media/{m['path']}"
    return d


@app.get("/v1/integrations/futbolokulu/protocols/{test_code}/v{version}/media/{name}")
def fo_protocol_media(test_code: str, version: int, name: str):
    """Talimat görselleri herkese açıktır (gizli bilgi yok); uygulamalar resim bileşenine doğrudan adres verebilir."""
    base = (_PROTOCOL_MEDIA / test_code / f"v{version}").resolve()
    f = (base / name).resolve()
    if f.parent != base or not f.is_file() or f.suffix not in (".svg", ".png", ".mp4", ".webm", ".json"):
        raise _fo_err(404, "not_found", "Medya bulunamadı")
    types = {".svg": "image/svg+xml", ".png": "image/png", ".mp4": "video/mp4", ".webm": "video/webm", ".json": "application/json"}
    return FileResponse(f, media_type=types[f.suffix], headers={"Cache-Control": "public, max-age=86400"})


class FoSessionIn(BaseModel):
    clientSessionId: str = Field(min_length=4, max_length=120)
    teamExternalId: str
    athleteExternalIds: list[str] = Field(min_length=1, max_length=60)
    testCode: str = "cmj"
    sessionDate: Optional[date] = None
    coachEmail: Optional[str] = None


@app.post(_FO_CAP + "/sessions")
def fo_open_session(body: FoSessionIn, conn: IntegrationConnection = Depends(integration_conn),
                    db: Session = Depends(get_db)):
    """İdempotent: aynı clientSessionId ile tekrar çağrı aynı oturumu döndürür (yeni oturum açmaz)."""
    from fastapi.responses import JSONResponse
    org = _cap_conn(conn, db)
    existing = db.scalar(select(TestSession).where(TestSession.organization_id == org.id,
                                                   TestSession.external_ref == body.clientSessionId))
    if existing:
        return JSONResponse(_fo_session_out(db, conn, existing), status_code=200)
    allowed = P.rules(org)["tests"]
    if allowed is not None and body.testCode not in allowed:
        raise _fo_err(402, "test_not_in_plan", "Bu test kulübün sürümünde yok")
    pv = db.scalar(select(ProtocolVersion).where(ProtocolVersion.test_code == body.testCode)
                   .order_by(ProtocolVersion.version.desc()))
    if not pv:
        raise _fo_err(400, "unknown_test", "Bilinmeyen test kodu")
    tm = db.scalar(select(TeamMapping).where(TeamMapping.connection_id == conn.id, TeamMapping.external_id == body.teamExternalId))
    if not tm:
        raise _fo_err(422, "team_not_mapped", "Takım Quadra Lab'de eşlenmemiş; önce kadro çekimi yapılmalı")
    roster = {a.id for a in _roster(db, tm.team_id)}
    maps = {m.external_id: m.athlete_id for m in db.scalars(select(AthleteMapping).where(
        AthleteMapping.connection_id == conn.id, AthleteMapping.external_id.in_(body.athleteExternalIds)))}
    errors = []
    athletes = []
    for i, ext in enumerate(dict.fromkeys(body.athleteExternalIds)):
        aid = maps.get(ext)
        if not aid:
            errors.append({"athleteExternalId": ext, "error": "athlete_not_mapped"}); continue
        if aid not in roster:
            errors.append({"athleteExternalId": ext, "error": "athlete_not_in_team"}); continue
        a = db.get(Athlete, aid)
        if a.consent_withdrawn_at:
            errors.append({"athleteExternalId": ext, "error": "consent_withdrawn"}); continue
        athletes.append(a)
    if errors:
        raise _fo_err(422, "athletes_rejected", "Bazı sporcularla oturum açılamaz; oturum açılmadı", errors=errors)
    coach = None
    if body.coachEmail:
        u = db.scalar(select(User).where(User.email == body.coachEmail.strip().lower()))
        m = db.scalar(select(Membership).where(Membership.user_id == u.id, Membership.organization_id == org.id)) if u else None
        if m and (m.role == "admin" or tm.team_id in (m.team_ids or [])):
            coach = u
    if coach is None:
        coach = db.get(User, conn.authorized_by) if conn.authorized_by else None
    if coach is None:
        m = db.scalar(select(Membership).where(Membership.organization_id == org.id, Membership.role == "admin"))
        coach = db.get(User, m.user_id) if m else None
    if coach is None:
        raise _fo_err(409, "no_coach", "Kulüpte oturumu üstlenecek Quadra Lab kullanıcısı yok")
    s = TestSession(organization_id=org.id, team_id=tm.team_id, coach_id=coach.id, protocol_id=pv.id,
                    session_date=body.sessionDate or date.today(), external_ref=body.clientSessionId,
                    connection_id=conn.id)
    for i, a in enumerate(athletes):
        s.participants.append(SessionParticipant(athlete_id=a.id, position=i))
    db.add(s)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
    s = db.scalar(select(TestSession).where(TestSession.organization_id == org.id,
                                            TestSession.external_ref == body.clientSessionId)) or s
    return JSONResponse(_fo_session_out(db, conn, s), status_code=201)


@app.get(_FO_CAP + "/sessions/{session_id}")
def fo_get_session(session_id: str, conn: IntegrationConnection = Depends(integration_conn), db: Session = Depends(get_db)):
    return _fo_session_out(db, conn, _fo_session(db, conn, session_id))


@app.post(_FO_CAP + "/sessions/{session_id}/close")
def fo_close_session(session_id: str, conn: IntegrationConnection = Depends(integration_conn), db: Session = Depends(get_db)):
    s = _fo_session(db, conn, session_id)
    s.status = "closed"
    db.commit()
    return _fo_session_out(db, conn, s)


class FoAttemptIn(BaseModel):
    attemptId: str = Field(min_length=8, max_length=64, pattern=r"^[A-Za-z0-9_-]+$")
    athleteExternalId: str
    capturedAt: Optional[datetime] = None
    device: Optional[dict] = None


def _issue_upload_token(a: Attempt) -> dict:
    tok = "qlup_" + secrets.token_urlsafe(24)
    a.upload_token_hash = token_hash(tok)
    exp = datetime.now(timezone.utc) + timedelta(minutes=UPLOAD_TOKEN_MINUTES)
    a.upload_token_expires_at = exp
    return {"method": "PUT", "url": f"{_FO_CAP}/uploads/{a.id}", "field": "file", "token": tok,
            "expiresAt": _iso(exp), "maxBytes": MAX_UPLOAD_BYTES, "containers": ["mp4", "mov"]}


@app.post(_FO_CAP + "/sessions/{session_id}/attempts")
def fo_create_attempt(session_id: str, body: FoAttemptIn, conn: IntegrationConnection = Depends(integration_conn),
                      db: Session = Depends(get_db)):
    """İdempotent: aynı attemptId ile tekrar çağrı aynı denemeyi döndürür. Video henüz yüklenmediyse yeni
    bir yükleme yetkisi verilir (öncekiler geçersiz olur)."""
    from fastapi.responses import JSONResponse
    _cap_conn(conn, db)
    s = _fo_session(db, conn, session_id)
    aid = db.scalar(select(AthleteMapping.athlete_id).where(AthleteMapping.connection_id == conn.id,
                                                            AthleteMapping.external_id == body.athleteExternalId))
    existing = db.get(Attempt, body.attemptId)
    if existing:
        if existing.session_id != s.id or existing.athlete_id != aid:
            raise _fo_err(409, "attempt_id_conflict", "Bu attemptId başka bir oturum veya sporcu için kullanılmış")
        out = _fo_attempt_out(db, conn.id, existing)
        if existing.status == "uploading":
            out["upload"] = _issue_upload_token(existing)
            db.commit()
        return JSONResponse(out, status_code=200)
    if not aid or not any(p.athlete_id == aid for p in s.participants):
        raise _fo_err(422, "athlete_not_in_session", "Sporcu bu oturumda değil")
    if s.status != "open":
        raise _fo_err(409, "session_closed", "Oturum kapalı")
    ath = db.get(Athlete, aid)
    if ath.consent_withdrawn_at:
        raise _fo_err(409, "consent_withdrawn", "Sporcunun ölçüm onayı geri çekilmiş")
    rules = s.protocol.config["rules"]
    used = db.scalar(select(func.count()).select_from(Attempt).where(
        Attempt.session_id == s.id, Attempt.athlete_id == aid, Attempt.status != "cancelled")) or 0
    if used >= rules["max_attempts"]:
        raise _fo_err(409, "attempt_limit_reached", f"Bu sporcu için oturumda en fazla {rules['max_attempts']} deneme")
    a = Attempt(id=body.attemptId, organization_id=s.organization_id, session_id=s.id, athlete_id=aid,
                protocol_id=s.protocol_id, device=body.device, captured_at=body.capturedAt or utcnow(), status="uploading")
    db.add(a)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise _fo_err(409, "attempt_id_conflict", "Bu attemptId kullanımda")
    out = _fo_attempt_out(db, conn.id, a)
    out["upload"] = _issue_upload_token(a)
    db.commit()
    return JSONResponse(out, status_code=201)


def _attempt_access(db, attempt_id: str, authorization: str, club: str = "") -> tuple[Attempt, Optional[str]]:
    """Entegrasyon anahtarı (FutbolOkulu sunucusu) veya denemeye özel yükleme yetkisi (mobil uygulama)."""
    if not authorization.startswith("Bearer "):
        raise _fo_err(401, "missing_key", "Authorization: Bearer <anahtar> gerekli")
    raw = authorization[7:]
    a = db.get(Attempt, attempt_id)
    if raw.startswith("qlup_"):
        if not a or a.upload_token_hash != token_hash(raw):
            raise _fo_err(401, "invalid_upload_token", "Yükleme yetkisi geçersiz veya yenilenmiş")
        exp = a.upload_token_expires_at
        if exp is not None and (exp if exp.tzinfo else exp.replace(tzinfo=timezone.utc)) < datetime.now(timezone.utc):
            raise _fo_err(401, "upload_token_expired", "Yükleme yetkisinin süresi doldu; denemeyi aynı attemptId ile yeniden oluşturun")
        s = db.get(TestSession, a.session_id)
        from .fo_managed import check_upload_access
        check_upload_access(db, s.connection_id)
        _rate_limit("up:" + a.id)
        return a, s.connection_id
    conn = integration_conn(authorization, club, db)
    if not a or a.organization_id != conn.organization_id:
        raise _fo_err(404, "not_found", "Deneme bulunamadı")
    return a, conn.id


@app.put(_FO_CAP + "/uploads/{attempt_id}")
def fo_upload(attempt_id: str, file: UploadFile = File(...), authorization: str = Header(default=""),
              x_quadra_simulate: Optional[str] = Header(default=None), x_quadra_club: str = Header(default=""),
              db: Session = Depends(get_db)):
    """Videoyu yükler ve analizi başlatır. Aynı dosya tekrar gönderilirse yeni analiz açılmaz."""
    a, conn_id = _attempt_access(db, attempt_id, authorization, x_quadra_club)
    sim = None
    if x_quadra_simulate:
        if not db.get(Organization, a.organization_id).sandbox:
            raise _fo_err(403, "not_sandbox", "Benzetim yalnız deneme kulübünde çalışır")
        sim = _simulated_result(x_quadra_simulate)
    return _fo_attempt_out(db, conn_id, _store_attempt_video(db, a, file, fo=True, simulate=sim))


def _simulated_result(spec: str):
    """Deneme kulübü için: 'valid:31.5' (cm) veya bir neden kodu, ör. 'feet_out_of_frame'."""
    from .analysis.cmj import CmjResult
    import math
    spec = spec.strip()
    if spec.startswith("valid:"):
        try:
            cm = float(spec[6:])
        except ValueError:
            raise _fo_err(400, "invalid_simulation", "valid:<cm> biçiminde olmalı")
        ft = math.sqrt(8 * cm / 100 / 9.81) * 1000
        return CmjResult(True, None, flight_time_ms=round(ft, 1), jump_height_cm=round(cm, 1),
                         takeoff_ms=1000, landing_ms=1000 + ft, quality={"fps": 120, "simulated": True})
    allowed = set(_reason_messages("cmj", 1)) - {"analysis_error", "coach_invalidated", "consent_withdrawn"}
    if spec not in allowed:
        raise _fo_err(400, "invalid_simulation", f"Desteklenen değerler: valid:<cm>, {', '.join(sorted(allowed))}")
    return CmjResult(False, spec, quality={"fps": 120, "simulated": True})


@app.get(_FO_CAP + "/attempts/{attempt_id}")
def fo_attempt(attempt_id: str, authorization: str = Header(default=""), x_quadra_club: str = Header(default=""),
               db: Session = Depends(get_db)):
    a, conn_id = _attempt_access(db, attempt_id, authorization, x_quadra_club)
    return _fo_attempt_out(db, conn_id, a)


from .fo_managed import install as install_fo_managed
install_fo_managed(app)
