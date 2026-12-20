"""İş kuralları: kimlik doğrulama, sonuç hesaplama ve revizyon, analiz işi."""
from __future__ import annotations

import hashlib
import hmac
import os
import secrets
import statistics
from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from .models import (User, ApiToken, Athlete, Attempt, TestResult, ResultRevision, ResultChange,
                     SessionParticipant, TestSession, ProtocolVersion, TestDefinition,
                     TeamMembership)

# ---------------------------------------------------------------- kimlik doğrulama

def hash_password(pw: str) -> str:
    salt = os.urandom(16)
    dk = hashlib.pbkdf2_hmac("sha256", pw.encode(), salt, 200_000)
    return f"pbkdf2${salt.hex()}${dk.hex()}"


def check_password(pw: str, stored: str) -> bool:
    try:
        _, salt, dk = stored.split("$")
    except ValueError:
        return False
    test = hashlib.pbkdf2_hmac("sha256", pw.encode(), bytes.fromhex(salt), 200_000)
    return hmac.compare_digest(test.hex(), dk)


def token_hash(tok: str) -> str:
    return hashlib.sha256(tok.encode()).hexdigest()


def issue_token(db: Session, user: User) -> str:
    tok = "qlu_" + secrets.token_urlsafe(32)
    db.add(ApiToken(token_hash=token_hash(tok), user_id=user.id))
    return tok


# ---------------------------------------------------------------- protokoller

CMJ_PROTOCOL_V1 = {
    "setup": {
        "camera": "Yandan, sabit (tripod veya sabit zemin). Telefon yere yakın, ayak hizasında.",
        "distance_m": "2–3",
        "framing": "İki ayak ve kalçalar her zaman kadrajda. Kalkış ve iniş aynı yerde.",
        "fps_preferred": [240, 120, 60],
        "min_fps": 50,
        "steps": [
            "Telefonu yan tarafa, sporcudan 2–3 m uzağa ve ayak hizasına yerleştir.",
            "Sporcu ellerini beline koyar, dik durur.",
            "Kayda bas, sporcu 1 sn bekler, hızla çöküp dikey sıçrar. Telefon inişi algılayıp kaydı kendisi bitirir.",
            "İnişte dizler sıçrama anındaki gibi gergin; ayak uçlarıyla iner.",
            "İnişten sonra 1 sn sabit durur, kaydı bitir.",
        ],
    },
    "rules": {
        "hands": "kalçada",
        "landing": "Kalkış ve iniş duruşu benzer (dizler gergin, ayak bileği uzatılmış)",
        "required_valid_attempts": 2,
        "max_attempts": 5,
        "max_clip_seconds": 8,
        "clip_seconds": 4,  # kayıt bu süre sonunda otomatik biter
    },
    "summary": {"metric": "jump_height", "function": "max"},
    "metric_method": "flight_time",
}


def seed_reference_data(db: Session):
    if not db.get(TestDefinition, "cmj"):
        db.add(TestDefinition(
            code="cmj", name="Dikey sıçrama (CMJ)",
            metrics=[
                {"code": "jump_height", "unit": "cm", "better": "higher", "label": "Tahmini yükseklik"},
                {"code": "flight_time", "unit": "ms", "better": "higher", "label": "Uçuş süresi"},
            ],
            interpretation="CMJ yüksekliği dikey sıçrama performansını gösterir. Yüksek değer daha iyidir. "
                           "Yükseklik uçuş süresinden h = g·t²/8 ile tahmin edilir.",
        ))
        db.flush()
    if not db.scalar(select(ProtocolVersion).where(ProtocolVersion.test_code == "cmj", ProtocolVersion.version == 1)):
        db.add(ProtocolVersion(test_code="cmj", version=1, config=CMJ_PROTOCOL_V1))
    db.commit()


# ---------------------------------------------------------------- sonuç hesaplama

def _team_of(db: Session, athlete_id: str, session: TestSession) -> str:
    """Ölçüm anındaki takım: oturumun takımı (sporcu o takımda olmasa da oturum takımı esas)."""
    return session.team_id


def _summary(protocol: ProtocolVersion, attempts: list[Attempt]) -> list[dict]:
    cfg = protocol.config["summary"]
    heights = [a.metrics["jump_height_cm"] for a in attempts]
    flights = [a.metrics["flight_time_ms"] for a in attempts]
    if cfg["function"] == "max":
        i = max(range(len(heights)), key=lambda k: heights[k])
        h, ft = heights[i], flights[i]
    else:
        h, ft = statistics.mean(heights), statistics.mean(flights)
    return [
        {"code": "jump_height", "value": round(h, 1), "unit": "cm", "method": "flight_time"},
        {"code": "flight_time", "value": round(ft, 1), "unit": "ms", "method": "video"},
    ]


def recompute_result(db: Session, session_id: str, athlete_id: str, actor_id: str | None, reason: str):
    """Oturum + sporcu için sonucu geçerli denemelerden yeniden hesapla.
    Aynı girdiyle tekrar çağrılması yeni revizyon üretmez (idempotent)."""
    session = db.get(TestSession, session_id)
    protocol = session.protocol
    required = protocol.config["rules"]["required_valid_attempts"]
    valid = list(db.scalars(
        select(Attempt).where(Attempt.session_id == session_id, Attempt.athlete_id == athlete_id,
                              Attempt.status == "valid").order_by(Attempt.captured_at)))
    result = db.scalar(select(TestResult).where(TestResult.session_id == session_id,
                                                TestResult.athlete_id == athlete_id))
    part = db.scalar(select(SessionParticipant).where(SessionParticipant.session_id == session_id,
                                                      SessionParticipant.athlete_id == athlete_id))

    athlete = db.get(Athlete, athlete_id)
    withdrawn = bool(athlete and athlete.consent_withdrawn_at)
    if len(valid) >= required and not withdrawn:
        metrics = _summary(protocol, valid)
        state = {"status": "published", "metrics": metrics, "valid_attempts": len(valid),
                 "attempt_ids": [a.id for a in valid]}
        measured_at = max(a.captured_at for a in valid)
        if result is None:
            result = TestResult(
                organization_id=session.organization_id, athlete_id=athlete_id,
                team_id=_team_of(db, athlete_id, session), session_id=session_id,
                protocol_id=protocol.id, measured_at=measured_at, valid_attempts=len(valid),
                attempt_ids=state["attempt_ids"], metrics=metrics, status="published", revision=1)
            db.add(result)
            db.flush()
            db.add(ResultRevision(result_id=result.id, revision=1, changed_by=actor_id,
                                  reason=reason, old_value=None, new_value=state))
            db.add(ResultChange(organization_id=result.organization_id, result_id=result.id))
        else:
            old = {"status": result.status, "metrics": result.metrics,
                   "valid_attempts": result.valid_attempts, "attempt_ids": result.attempt_ids}
            if old != state:
                result.revision += 1
                result.status = "published"
                result.revoke_reason = None
                result.metrics = metrics
                result.valid_attempts = len(valid)
                result.attempt_ids = state["attempt_ids"]
                result.measured_at = measured_at
                db.add(ResultRevision(result_id=result.id, revision=result.revision, changed_by=actor_id,
                                      reason=reason, old_value=old, new_value=state))
                db.add(ResultChange(organization_id=result.organization_id, result_id=result.id))
        if part and part.status != "skipped":
            part.status = "completed"
    else:
        if result is not None and result.status == "published":
            old = {"status": result.status, "metrics": result.metrics,
                   "valid_attempts": result.valid_attempts, "attempt_ids": result.attempt_ids}
            result.revision += 1
            result.status = "revoked"
            result.revoke_reason = "consent_withdrawn" if withdrawn else "insufficient_valid_attempts"
            result.valid_attempts = len(valid)
            result.attempt_ids = [a.id for a in valid]
            db.add(ResultRevision(result_id=result.id, revision=result.revision, changed_by=actor_id,
                                  reason=reason, old_value=old,
                                  new_value={"status": "revoked", "valid_attempts": len(valid),
                                             "revoke_reason": result.revoke_reason}))
            db.add(ResultChange(organization_id=result.organization_id, result_id=result.id))
        if part and part.status == "completed":
            part.status = "pending"
    return result


def set_consent(db: Session, athlete: Athlete, given: bool, actor_id: str | None = None) -> str | None:
    """Ölçüm onayı değişti. Geri çekilince: yeni deneme açılmaz, açık oturumlardaki sırası atlanır,
    analiz bekleyen denemeleri iptal edilir, yayımlanmış sonuçları consent_withdrawn nedeniyle geri çekilir.
    Onay yeniden verilince bu nedenle geri çekilen sonuçlar daha yüksek revizyonla yeniden yayımlanır.
    Dönüş: "withdrawn" | "restored" | None (değişiklik yok)."""
    if given == (athlete.consent_withdrawn_at is None):
        return None
    athlete.consent_withdrawn_at = None if given else datetime.now(timezone.utc)
    db.flush()
    if not given:
        for p in db.scalars(select(SessionParticipant).join(TestSession).where(
                SessionParticipant.athlete_id == athlete.id, TestSession.status == "open",
                SessionParticipant.status == "pending")):
            p.status = "skipped"
        for a in db.scalars(select(Attempt).where(Attempt.athlete_id == athlete.id,
                                                  Attempt.status.in_(("capturing", "uploading", "analyzing")))):
            a.status = "cancelled"
            a.reason_code = "consent_withdrawn"
    sessions = {r.session_id for r in db.scalars(select(TestResult).where(TestResult.athlete_id == athlete.id))}
    for sid in sessions:
        r = db.scalar(select(TestResult).where(TestResult.session_id == sid, TestResult.athlete_id == athlete.id))
        if given and not (r.status == "revoked" and r.revoke_reason == "consent_withdrawn"):
            continue
        recompute_result(db, sid, athlete.id, actor_id, "consent_restored" if given else "consent_withdrawn")
    return "restored" if given else "withdrawn"


# ---------------------------------------------------------------- analiz

def apply_analysis(db: Session, attempt: Attempt, res) -> None:
    if attempt.status == "cancelled":
        return  # ör. ölçüm onayı analiz sürerken geri çekildi
    attempt.analysis_runs += 1
    attempt.algorithm_version = res.algorithm_version
    attempt.quality = res.quality | {
        "takeoff_ms": res.takeoff_ms, "landing_ms": res.landing_ms,
        "takeoff_frame": res.takeoff_frame, "landing_frame": res.landing_frame,
    }
    attempt.reason_code = res.reason_code
    attempt.source = "auto"
    if res.valid:
        attempt.status = "valid"
        attempt.metrics = {"flight_time_ms": res.flight_time_ms, "jump_height_cm": res.jump_height_cm}
    else:
        attempt.status = "retake_required"
        attempt.metrics = {"flight_time_ms": res.flight_time_ms} if res.flight_time_ms else None
    recompute_result(db, attempt.session_id, attempt.athlete_id, None, "analysis")


def run_analysis(attempt_id: str):
    """Analiz işi. Aynı deneme için güvenle yeniden çalıştırılabilir."""
    from .db import SessionLocal
    from .analysis.video import analyze_cmj_video

    db = SessionLocal()
    try:
        attempt = db.get(Attempt, attempt_id)
        if attempt is None or attempt.status != "analyzing" or not attempt.video_path:
            return
        path = attempt.video_path
        sha = attempt.video_sha256
        try:
            res = analyze_cmj_video(path)
        except Exception as e:  # bozuk video vb. → antrenör incelesin
            attempt = db.get(Attempt, attempt_id)
            attempt.status = "review_required"
            attempt.reason_code = "analysis_error"
            attempt.quality = {"error": str(e)[:300]}
            db.commit()
            return
        db.refresh(attempt)
        # analiz sırasında yeni video yüklendiyse bu sonucu yazma
        if attempt.video_sha256 != sha or attempt.status != "analyzing":
            return
        apply_analysis(db, attempt, res)
        db.commit()
    finally:
        db.close()


def utcnow():
    return datetime.now(timezone.utc)
