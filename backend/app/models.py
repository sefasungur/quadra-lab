"""Quadra Lab veri modeli (spesifikasyon bölüm 5)."""
from __future__ import annotations

import uuid
from datetime import datetime, date, timezone
from typing import Optional

from sqlalchemy import (Boolean, String, Integer, Float, ForeignKey, DateTime, Date, JSON, Text,
                        UniqueConstraint, Index)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .db import Base


def now() -> datetime:
    return datetime.now(timezone.utc)


def new_id(prefix: str) -> str:
    return f"{prefix}_{uuid.uuid4().hex[:20]}"


class Organization(Base):
    __tablename__ = "organizations"
    id: Mapped[str] = mapped_column(String(40), primary_key=True, default=lambda: new_id("org"))
    name: Mapped[str] = mapped_column(String(200))
    city: Mapped[Optional[str]] = mapped_column(String(100))
    logo_path: Mapped[Optional[str]] = mapped_column(String(500))
    logo_sha256: Mapped[Optional[str]] = mapped_column(String(64))
    logo_type: Mapped[Optional[str]] = mapped_column(String(40))
    plan: Mapped[str] = mapped_column(String(20), default="free")
    plan_expires_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    # FutbolOkulu entegrasyon testi için deneme kulübü: senaryo uç noktaları yalnız burada çalışır
    sandbox: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class User(Base):
    __tablename__ = "users"
    id: Mapped[str] = mapped_column(String(40), primary_key=True, default=lambda: new_id("usr"))
    name: Mapped[str] = mapped_column(String(200))
    email: Mapped[str] = mapped_column(String(200), unique=True)
    password_hash: Mapped[str] = mapped_column(String(300))
    title: Mapped[Optional[str]] = mapped_column(String(100))
    phone: Mapped[Optional[str]] = mapped_column(String(40))
    avatar_path: Mapped[Optional[str]] = mapped_column(String(500))
    avatar_sha256: Mapped[Optional[str]] = mapped_column(String(64))
    avatar_type: Mapped[Optional[str]] = mapped_column(String(40))
    memberships: Mapped[list["Membership"]] = relationship(back_populates="user")


class Membership(Base):
    """Kulüpteki rol: admin (kulüp yöneticisi) veya coach (antrenör)."""
    __tablename__ = "memberships"
    __table_args__ = (UniqueConstraint("user_id", "organization_id"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id"))
    organization_id: Mapped[str] = mapped_column(ForeignKey("organizations.id"))
    role: Mapped[str] = mapped_column(String(20))
    # antrenörün yetkili olduğu takımlar; boş = hepsi (admin)
    team_ids: Mapped[list] = mapped_column(JSON, default=list)
    user: Mapped[User] = relationship(back_populates="memberships")


class ApiToken(Base):
    __tablename__ = "api_tokens"
    token_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class Team(Base):
    __tablename__ = "teams"
    id: Mapped[str] = mapped_column(String(40), primary_key=True, default=lambda: new_id("team"))
    organization_id: Mapped[str] = mapped_column(ForeignKey("organizations.id"), index=True)
    name: Mapped[str] = mapped_column(String(200))
    age_group: Mapped[Optional[str]] = mapped_column(String(40))


class Athlete(Base):
    __tablename__ = "athletes"
    id: Mapped[str] = mapped_column(String(40), primary_key=True, default=lambda: new_id("ath"))
    organization_id: Mapped[str] = mapped_column(ForeignKey("organizations.id"), index=True)
    first_name: Mapped[str] = mapped_column(String(100))
    last_name: Mapped[str] = mapped_column(String(100))
    birth_year: Mapped[Optional[int]] = mapped_column(Integer)
    jersey_number: Mapped[Optional[int]] = mapped_column(Integer)
    # Ölçüm onayı geri çekildiğinde dolar (FutbolOkulu quadra_consent=false). Doluyken yeni deneme açılmaz,
    # yayımlanmış sonuçlar consent_withdrawn nedeniyle geri çekilir.
    consent_withdrawn_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))


class TeamMembership(Base):
    __tablename__ = "team_memberships"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    team_id: Mapped[str] = mapped_column(ForeignKey("teams.id"), index=True)
    athlete_id: Mapped[str] = mapped_column(ForeignKey("athletes.id"), index=True)
    start_date: Mapped[date] = mapped_column(Date)
    end_date: Mapped[Optional[date]] = mapped_column(Date)


class TestDefinition(Base):
    __tablename__ = "test_definitions"
    code: Mapped[str] = mapped_column(String(40), primary_key=True)
    name: Mapped[str] = mapped_column(String(200))
    metrics: Mapped[list] = mapped_column(JSON)          # [{code, unit, better: higher|lower, label}]
    interpretation: Mapped[str] = mapped_column(Text, default="")


class ProtocolVersion(Base):
    __tablename__ = "protocol_versions"
    __table_args__ = (UniqueConstraint("test_code", "version"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    test_code: Mapped[str] = mapped_column(ForeignKey("test_definitions.code"))
    version: Mapped[int] = mapped_column(Integer)
    # çekim kurulumu, deneme kuralları, özet fonksiyonu
    config: Mapped[dict] = mapped_column(JSON)


class TestSession(Base):
    __tablename__ = "test_sessions"
    id: Mapped[str] = mapped_column(String(40), primary_key=True, default=lambda: new_id("ses"))
    organization_id: Mapped[str] = mapped_column(ForeignKey("organizations.id"), index=True)
    team_id: Mapped[str] = mapped_column(ForeignKey("teams.id"))
    coach_id: Mapped[str] = mapped_column(ForeignKey("users.id"))
    protocol_id: Mapped[int] = mapped_column(ForeignKey("protocol_versions.id"))
    session_date: Mapped[date] = mapped_column(Date)
    status: Mapped[str] = mapped_column(String(20), default="open")  # open | closed
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    # FutbolOkulu'nun açtığı oturum: istemci oturum kimliği (idempotent açılış) ve bağlantı
    external_ref: Mapped[Optional[str]] = mapped_column(String(120))
    connection_id: Mapped[Optional[str]] = mapped_column(String(40))
    participants: Mapped[list["SessionParticipant"]] = relationship(
        order_by="SessionParticipant.position", cascade="all, delete-orphan")
    protocol: Mapped[ProtocolVersion] = relationship()


class SessionParticipant(Base):
    __tablename__ = "session_participants"
    __table_args__ = (UniqueConstraint("session_id", "athlete_id"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    session_id: Mapped[str] = mapped_column(ForeignKey("test_sessions.id"), index=True)
    athlete_id: Mapped[str] = mapped_column(ForeignKey("athletes.id"))
    position: Mapped[int] = mapped_column(Integer)
    status: Mapped[str] = mapped_column(String(20), default="pending")  # pending|completed|skipped
    athlete: Mapped[Athlete] = relationship()


class Attempt(Base):
    """Deneme. Kimliği mobil istemci çekim başında üretir (UUID); yeniden yükleme aynı kimlikle."""
    __tablename__ = "attempts"
    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    organization_id: Mapped[str] = mapped_column(ForeignKey("organizations.id"), index=True)
    session_id: Mapped[str] = mapped_column(ForeignKey("test_sessions.id"), index=True)
    athlete_id: Mapped[str] = mapped_column(ForeignKey("athletes.id"), index=True)
    protocol_id: Mapped[int] = mapped_column(ForeignKey("protocol_versions.id"))
    side: Mapped[Optional[str]] = mapped_column(String(10))
    device: Mapped[Optional[dict]] = mapped_column(JSON)
    captured_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    # capturing | uploading | analyzing | valid | retake_required | review_required
    status: Mapped[str] = mapped_column(String(20), default="uploading")
    video_path: Mapped[Optional[str]] = mapped_column(String(500))
    video_sha256: Mapped[Optional[str]] = mapped_column(String(64))
    metrics: Mapped[Optional[dict]] = mapped_column(JSON)
    quality: Mapped[Optional[dict]] = mapped_column(JSON)
    reason_code: Mapped[Optional[str]] = mapped_column(String(60))
    # FutbolOkulu mobil uygulamasının yalnız bu denemenin videosunu yüklemesi için kısa ömürlü yetki
    upload_token_hash: Mapped[Optional[str]] = mapped_column(String(64))
    upload_token_expires_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    source: Mapped[str] = mapped_column(String(20), default="auto")  # auto | manual
    algorithm_version: Mapped[Optional[str]] = mapped_column(String(40))
    analysis_runs: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now, onupdate=now)


class TestResult(Base):
    """Oturum içinde sporcu başına tek sonuç. Kimlik sabit, düzeltmede revizyon artar."""
    __tablename__ = "test_results"
    __table_args__ = (UniqueConstraint("session_id", "athlete_id"),)
    id: Mapped[str] = mapped_column(String(40), primary_key=True, default=lambda: new_id("qlr"))
    organization_id: Mapped[str] = mapped_column(ForeignKey("organizations.id"), index=True)
    athlete_id: Mapped[str] = mapped_column(ForeignKey("athletes.id"), index=True)
    team_id: Mapped[str] = mapped_column(ForeignKey("teams.id"))  # ölçüm anındaki takım
    session_id: Mapped[str] = mapped_column(ForeignKey("test_sessions.id"))
    protocol_id: Mapped[int] = mapped_column(ForeignKey("protocol_versions.id"))
    measured_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    valid_attempts: Mapped[int] = mapped_column(Integer)
    attempt_ids: Mapped[list] = mapped_column(JSON)
    metrics: Mapped[list] = mapped_column(JSON)
    status: Mapped[str] = mapped_column(String(20), default="published")  # published | revoked
    # revoked nedeni: insufficient_valid_attempts | consent_withdrawn
    revoke_reason: Mapped[Optional[str]] = mapped_column(String(40))
    revision: Mapped[int] = mapped_column(Integer, default=1)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now, onupdate=now)
    protocol: Mapped[ProtocolVersion] = relationship()


class ResultRevision(Base):
    """Düzeltme geçmişi: kim, ne zaman, hangi değeri değiştirdi."""
    __tablename__ = "result_revisions"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    result_id: Mapped[str] = mapped_column(ForeignKey("test_results.id"), index=True)
    revision: Mapped[int] = mapped_column(Integer)
    changed_by: Mapped[Optional[str]] = mapped_column(ForeignKey("users.id"))
    changed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    reason: Mapped[str] = mapped_column(String(200))
    old_value: Mapped[Optional[dict]] = mapped_column(JSON)
    new_value: Mapped[Optional[dict]] = mapped_column(JSON)


class ResultChange(Base):
    """Eşitleme imleci için değişiklik günlüğü. connection_id doluysa yalnız o bağlantıya görünür
    (ör. sonradan eşleme yapıldığında eski sonuçların yeniden aktarımı)."""
    __tablename__ = "result_changes"
    seq: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    organization_id: Mapped[str] = mapped_column(ForeignKey("organizations.id"), index=True)
    result_id: Mapped[str] = mapped_column(ForeignKey("test_results.id"))
    connection_id: Mapped[Optional[str]] = mapped_column(ForeignKey("integration_connections.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class IntegrationConnection(Base):
    __tablename__ = "integration_connections"
    id: Mapped[str] = mapped_column(String(40), primary_key=True, default=lambda: new_id("conn"))
    organization_id: Mapped[str] = mapped_column(ForeignKey("organizations.id"), index=True)
    provider: Mapped[str] = mapped_column(String(40))  # futbolokulu
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    status: Mapped[str] = mapped_column(String(20), default="active")
    authorized_by: Mapped[Optional[str]] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    # FutbolOkulu'ndan veri çekmek için (kulüp yöneticisinin FutbolOkulu panelinden aldığı anahtar)
    remote_base_url: Mapped[Optional[str]] = mapped_column(String(300))
    remote_token: Mapped[Optional[str]] = mapped_column(String(500))
    last_sync_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    last_sync_summary: Mapped[Optional[dict]] = mapped_column(JSON)
    # FutbolOkulu'ndaki kulüp kimliği (GET /club "id"); platform anahtarı kulübü bununla seçer
    remote_club_id: Mapped[Optional[str]] = mapped_column(String(120), index=True)


class PlatformKey(Base):
    """Sağlayıcının (FutbolOkulu) tüm kulüplerde kullandığı tek anahtar. Yalnız bağlantıyı onaylamış
    (etkin IntegrationConnection'ı olan) kulüplere erişir; kulüp her istekte X-Quadra-Club ile seçilir."""
    __tablename__ = "platform_keys"
    id: Mapped[str] = mapped_column(String(40), primary_key=True, default=lambda: new_id("pk"))
    provider: Mapped[str] = mapped_column(String(40))  # futbolokulu
    label: Mapped[Optional[str]] = mapped_column(String(120))
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    status: Mapped[str] = mapped_column(String(20), default="active")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    revoked_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    can_manage_clubs: Mapped[bool] = mapped_column(Boolean, default=False)



class TeamMapping(Base):
    __tablename__ = "team_mappings"
    __table_args__ = (UniqueConstraint("connection_id", "external_id"),
                      UniqueConstraint("connection_id", "team_id"))
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    connection_id: Mapped[str] = mapped_column(ForeignKey("integration_connections.id"))
    team_id: Mapped[str] = mapped_column(ForeignKey("teams.id"))
    external_id: Mapped[str] = mapped_column(String(100))


class AthleteMapping(Base):
    __tablename__ = "athlete_mappings"
    __table_args__ = (UniqueConstraint("connection_id", "external_id"),
                      UniqueConstraint("connection_id", "athlete_id"))
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    connection_id: Mapped[str] = mapped_column(ForeignKey("integration_connections.id"))
    athlete_id: Mapped[str] = mapped_column(ForeignKey("athletes.id"))
    external_id: Mapped[str] = mapped_column(String(100))


Index("ix_attempt_session_athlete", Attempt.session_id, Attempt.athlete_id)


class AthleteReport(Base):
    """Sporcu gelişim raporu. Girdi (hesaplanmış bulgular) ve çıktı birlikte saklanır;
    rapor hangi sonuç kimliklerine dayandığını bilir."""
    __tablename__ = "athlete_reports"
    id: Mapped[str] = mapped_column(String(40), primary_key=True, default=lambda: new_id("rep"))
    organization_id: Mapped[str] = mapped_column(ForeignKey("organizations.id"), index=True)
    athlete_id: Mapped[str] = mapped_column(ForeignKey("athletes.id"), index=True)
    created_by: Mapped[Optional[str]] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    generator: Mapped[str] = mapped_column(String(60))      # ai:<model> | rules:<sürüm>
    facts: Mapped[dict] = mapped_column(JSON)
    report: Mapped[dict] = mapped_column(JSON)


class FoManagedClub(Base):
    """FutbolOkulu subscription entitlement; does not grant a Quadra Pro plan or an interactive login."""
    __tablename__ = "fo_managed_clubs"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    platform_key_id: Mapped[str] = mapped_column(ForeignKey("platform_keys.id"), index=True)
    external_id: Mapped[str] = mapped_column(String(120), unique=True)
    organization_id: Mapped[str] = mapped_column(ForeignKey("organizations.id"), unique=True)
    connection_id: Mapped[str] = mapped_column(ForeignKey("integration_connections.id"), unique=True)
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    last_roster_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    consent_record: Mapped[Optional[dict]] = mapped_column(JSON)
