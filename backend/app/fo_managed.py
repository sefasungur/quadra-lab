"""Explicitly enabled platform provisioning, scoped by stable FutbolOkulu club IDs.
Only club eligibility is synchronized in the background. Athlete data is sent for a
selected test. The trusted platform identifies the existing registration permission basis.
"""
from datetime import date, datetime, timedelta, timezone
import re
import secrets
from typing import Literal, Optional
from fastapi import Depends, Header, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from .db import get_db
from .models import (FoManagedClub, IntegrationConnection, Organization, PlatformKey,
                     User, Team, TeamMapping, Athlete, AthleteMapping, TeamMembership)
from .services import token_hash


def _utc(value):
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value.astimezone(timezone.utc)


def _error(status, code, message):
    raise HTTPException(status, {"error": code, "message": message})


def _live(db, row):
    key = db.get(PlatformKey, row.platform_key_id)
    return bool(row.active and _utc(row.expires_at) > datetime.now(timezone.utc)
                and key and key.status == "active" and key.can_manage_clubs)


def entitled(db, conn):
    row = db.scalar(select(FoManagedClub).where(FoManagedClub.connection_id == conn.id))
    return bool(row and _live(db, row))


def check_access(db, conn, key):
    row = db.scalar(select(FoManagedClub).where(FoManagedClub.connection_id == conn.id))
    if row and (not key or key.id != row.platform_key_id or not _live(db, row)):
        _error(403, "club_inactive", "Kulübün FutbolOkulu ölçüm erişimi aktif değil")


def check_upload_access(db, connection_id):
    row = db.scalar(select(FoManagedClub).where(FoManagedClub.connection_id == connection_id))
    if row and not _live(db, row):
        _error(403, "club_inactive", "Kulübün FutbolOkulu ölçüm erişimi aktif değil")


def visible_to(db, conn, key):
    row = db.scalar(select(FoManagedClub).where(FoManagedClub.connection_id == conn.id))
    return not row or (row.platform_key_id == key.id and _live(db, row))


def manager_key(authorization: str = Header(default=""), db=Depends(get_db)):
    from .main import _platform_key, _rate_limit, PLATFORM_RPM
    raw = authorization[7:] if authorization.startswith("Bearer ") else ""
    key = _platform_key(db, raw) if raw.startswith("qlp_") else None
    if not key:
        _error(401, "invalid_key", "Geçerli platform anahtarı gerekli")
    if not key.can_manage_clubs:
        _error(403, "managed_clubs_not_enabled", "Bu platform anahtarında kulüp hazırlama yetkisi açık değil")
    _rate_limit("pk:" + key.id, PLATFORM_RPM)
    return key


class ClubInput(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    active: bool
    expiresAt: datetime


class AthleteInput(BaseModel):
    id: str
    firstName: str = Field(min_length=1, max_length=100)
    lastName: str = Field(default="", max_length=100)
    birthYear: Optional[int] = Field(default=None, ge=1900, le=2100)
    jerseyNumber: Optional[int] = Field(default=None, ge=0, le=999)


class RosterInput(BaseModel):
    teamId: str
    teamName: str = Field(min_length=1, max_length=200)
    ageGroup: Optional[str] = Field(default=None, max_length=40)
    athletes: list[AthleteInput] = Field(min_length=1, max_length=60)
    measurementConsentConfirmed: Literal[True]
    consentSource: Literal["coach_confirmation", "club_registration"] = "coach_confirmation"
    confirmedBy: str = Field(pattern=r"^fo-user-[1-9][0-9]*$")


def _row(db, club_id, key, require_active=True):
    row = db.scalar(select(FoManagedClub).where(FoManagedClub.external_id == club_id))
    if not row or row.platform_key_id != key.id:
        _error(404, "managed_club_not_found", "Kulüp bulunamadı")
    if require_active and not _live(db, row):
        _error(403, "club_inactive", "Kulüp aktif değil")
    return row


def install(app):
    path = "/v1/integrations/futbolokulu/managed-clubs/{club_id}"

    @app.put(path)
    def provision(club_id: str, body: ClubInput, key=Depends(manager_key), db=Depends(get_db)):
        if not re.fullmatch(r"fo-club-[1-9][0-9]*", club_id):
            _error(422, "invalid_club_id", "Kalıcı FutbolOkulu kulüp kimliği gerekli")
        now = datetime.now(timezone.utc)
        expiry = _utc(body.expiresAt)
        if body.active and not now < expiry <= now + timedelta(minutes=35):
            _error(422, "invalid_lease", "Aktif kulüp doğrulaması en fazla 35 dakika geçerli olabilir")
        row = db.scalar(select(FoManagedClub).where(FoManagedClub.external_id == club_id))
        if row and row.platform_key_id != key.id:
            _error(409, "club_owned_by_other_platform", "Kulüp başka platform bağlantısına ait")
        if row is None and not body.active:
            return {"clubId": club_id, "active": False, "created": False}
        if row is None:
            # Never take over a manually connected/revoked club or conflate clubs by name.
            if db.scalar(select(IntegrationConnection).where(IntegrationConnection.remote_club_id == club_id)):
                _error(409, "manual_connection_exists", "Mevcut kulüp bağlantısı yönetici tarafından eşleştirilmeli")
            org = Organization(name=body.name.strip(), plan="free", sandbox=False)
            db.add(org); db.flush()
            actor = User(name="FutbolOkulu ölçüm hizmeti", email=org.id + "@futbolokulu-service.invalid", password_hash="disabled")
            db.add(actor); db.flush()
            conn = IntegrationConnection(organization_id=org.id, provider="futbolokulu",
                token_hash=token_hash(secrets.token_urlsafe(48)), remote_club_id=club_id, authorized_by=actor.id)
            db.add(conn); db.flush()
            row = FoManagedClub(platform_key_id=key.id, external_id=club_id, organization_id=org.id,
                                connection_id=conn.id, expires_at=expiry)
            db.add(row)
        org = db.get(Organization, row.organization_id)
        conn = db.get(IntegrationConnection, row.connection_id)
        org.name = body.name.strip()
        row.active, row.expires_at, row.updated_at = body.active, expiry, now
        conn.status = "active" if body.active else "revoked"
        try:
            db.commit()
        except IntegrityError:
            db.rollback()
            row = _row(db, club_id, key, require_active=False)
            return {"clubId": row.external_id, "active": _live(db, row), "quadraClubId": row.organization_id}
        return {"clubId": row.external_id, "active": _live(db, row), "quadraClubId": row.organization_id}

    @app.put(path + "/roster")
    def roster(club_id: str, body: RosterInput, key=Depends(manager_key), db=Depends(get_db)):
        row = _row(db, club_id, key)
        if not re.fullmatch(r"fo-team-[1-9][0-9]*", body.teamId):
            _error(422, "invalid_team_id", "Takım kimliği geçersiz")
        ids = [a.id for a in body.athletes]
        if len(set(ids)) != len(ids) or any(not re.fullmatch(r"fo-athlete-[1-9][0-9]*", x) for x in ids):
            _error(422, "invalid_athlete_ids", "Sporcu kimlikleri geçersiz veya mükerrer")
        mapping = db.scalar(select(TeamMapping).where(TeamMapping.connection_id == row.connection_id,
                                                     TeamMapping.external_id == body.teamId))
        team = db.get(Team, mapping.team_id) if mapping else None
        if team is None:
            team = Team(organization_id=row.organization_id, name=body.teamName.strip(), age_group=body.ageGroup)
            db.add(team); db.flush()
            db.add(TeamMapping(connection_id=row.connection_id, team_id=team.id, external_id=body.teamId))
        if team.organization_id != row.organization_id:
            _error(409, "mapping_conflict", "Takım eşleşmesi bu kulübe ait değil")
        team.name, team.age_group = body.teamName.strip(), body.ageGroup
        for item in body.athletes:
            mapping = db.scalar(select(AthleteMapping).where(AthleteMapping.connection_id == row.connection_id,
                                                            AthleteMapping.external_id == item.id))
            athlete = db.get(Athlete, mapping.athlete_id) if mapping else None
            if athlete is None:
                athlete = Athlete(organization_id=row.organization_id, first_name=item.firstName.strip(), last_name=item.lastName.strip())
                db.add(athlete); db.flush()
                db.add(AthleteMapping(connection_id=row.connection_id, athlete_id=athlete.id, external_id=item.id))
            if athlete.organization_id != row.organization_id:
                _error(409, "mapping_conflict", "Sporcu eşleşmesi bu kulübe ait değil")
            if athlete.consent_withdrawn_at is not None:
                _error(409, "consent_withdrawn", "Sporcunun geri çekilmiş ölçüm onayı otomatik açılamaz")
            athlete.first_name, athlete.last_name = item.firstName.strip(), item.lastName.strip()
            athlete.birth_year, athlete.jersey_number = item.birthYear, item.jerseyNumber
            membership = db.scalar(select(TeamMembership).where(TeamMembership.team_id == team.id,
                TeamMembership.athlete_id == athlete.id, TeamMembership.end_date.is_(None)))
            if not membership:
                db.add(TeamMembership(team_id=team.id, athlete_id=athlete.id, start_date=date.today()))
        row.last_roster_at = datetime.now(timezone.utc)
        row.consent_record = {"source": body.consentSource, "confirmedBy": body.confirmedBy, "confirmedAt": row.last_roster_at.isoformat(), "athletes": ids, "team": body.teamId}
        db.commit()
        return {"clubId": club_id, "teamExternalId": body.teamId, "preparedAthletes": len(ids)}
