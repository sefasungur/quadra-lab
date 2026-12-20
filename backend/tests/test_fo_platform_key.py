"""FutbolOkulu platform anahtarı: tek anahtar, kulüp X-Quadra-Club ile seçilir, yalnız onaylı kulüpler."""
import os
import tempfile
import uuid

os.environ.setdefault("QL_DATA_DIR", tempfile.mkdtemp(prefix="qltest-"))
os.environ["QL_INLINE_WORKER"] = "0"

import pytest
from fastapi.testclient import TestClient

from app import admin_cli, fo_sandbox, main, services
from app.db import SessionLocal, init_db
from app.models import Membership, Organization, User

DICT = "/v1/integrations/futbolokulu/dictionary"
CLUBS = "/v1/integrations/futbolokulu/clubs"


def _new_key(tmp_path) -> str:
    out = tmp_path / f"pk-{uuid.uuid4().hex[:6]}.txt"
    admin_cli.main(["platform-key", "create", "--label", "test", "--out", str(out)])
    assert oct(out.stat().st_mode & 0o777) == "0o600"
    return out.read_text().strip()


@pytest.fixture(scope="module")
def env():
    init_db()
    db = SessionLocal()
    services.seed_reference_data(db)
    org, club_key = fo_sandbox.ensure(db)
    # Onay vermemiş ikinci kulüp ve yöneticisi
    other = Organization(name="Onaysız Kulüp " + uuid.uuid4().hex[:4], plan="pro")
    db.add(other); db.flush()
    u = User(name="Yönetici", email=f"adm-{uuid.uuid4().hex[:6]}@ornek.com", password_hash="x")
    db.add(u); db.flush()
    db.add(Membership(user_id=u.id, organization_id=other.id, role="admin", team_ids=[]))
    admin_tok = services.issue_token(db, u)
    db.commit()
    ids = (org.id, other.id)
    db.close()
    with TestClient(main.app) as c:
        yield c, ids, club_key, {"Authorization": "Bearer " + admin_tok}


def test_platform_key_selects_approved_clubs(env, tmp_path):
    c, (sandbox_id, other_id), club_key, _ = env
    pk = {"Authorization": "Bearer " + _new_key(tmp_path)}
    clubs = c.get(CLUBS, headers=pk).json()["clubs"]
    sb = next(x for x in clubs if x["quadraClubId"] == sandbox_id)
    assert sb["clubId"] == "fo-club-sandbox" and sb["sandbox"] is True
    assert all(x["quadraClubId"] != other_id for x in clubs)

    r = c.get(DICT, headers=pk)
    assert r.status_code == 400 and r.json()["error"] == "club_required"
    assert c.get(DICT, headers={**pk, "X-Quadra-Club": "fo-club-sandbox"}).status_code == 200
    assert c.get(DICT, headers={**pk, "X-Quadra-Club": sandbox_id}).status_code == 200
    for club in (other_id, "fo-club-yok"):
        r = c.get(DICT, headers={**pk, "X-Quadra-Club": club})
        assert r.status_code == 403 and r.json()["error"] == "club_not_connected"
    info = c.get("/v1/integrations/futbolokulu/sandbox", headers={**pk, "X-Quadra-Club": "fo-club-sandbox"}).json()
    assert info["clubId"] == "fo-club-sandbox"
    # Çekim uçları da başlıkla çalışır (yükleme/deneme okuma dahil)
    cap = {**pk, "X-Quadra-Club": "fo-club-sandbox"}
    r = c.post("/v1/integrations/futbolokulu/capture/sessions", headers=cap, json={
        "clientSessionId": "pk-" + uuid.uuid4().hex[:8], "teamExternalId": "fo-team-83",
        "athleteExternalIds": ["fo-athlete-951"]})
    assert r.status_code == 201, r.text
    sid = r.json()["sessionId"]
    att = c.post(f"/v1/integrations/futbolokulu/capture/sessions/{sid}/attempts", headers=cap,
                 json={"attemptId": "pk-att-" + uuid.uuid4().hex[:8], "athleteExternalId": "fo-athlete-951"}).json()
    assert c.get(f"/v1/integrations/futbolokulu/capture/attempts/{att['attemptId']}", headers=cap).status_code == 200
    r = c.get(f"/v1/integrations/futbolokulu/capture/attempts/{att['attemptId']}", headers=pk)
    assert r.json()["error"] == "club_required"

    # Kulüp anahtarı aynen çalışır, başlık gerekmez; kulüp listesini göremez
    assert c.get(DICT, headers={"Authorization": "Bearer " + club_key}).status_code == 200
    r = c.get(CLUBS, headers={"Authorization": "Bearer " + club_key})
    assert r.status_code == 403 and r.json()["error"] == "platform_key_required"


def test_club_approval_and_withdrawal(env, tmp_path):
    c, (_, other_id), _, admin = env
    pk = {"Authorization": "Bearer " + _new_key(tmp_path), "X-Quadra-Club": other_id}
    assert c.get(DICT, headers=pk).status_code == 403
    assert c.post("/v1/integrations/futbolokulu/connect", headers=admin).status_code == 201
    assert c.get(DICT, headers=pk).status_code == 200
    assert c.delete("/v1/integrations/futbolokulu/connect", headers=admin).json() == {"connected": False}
    assert c.get(DICT, headers=pk).json()["error"] == "club_not_connected"
    # Yeniden onay aynı bağlantıyı geri getirir
    conn1 = c.post("/v1/integrations/futbolokulu/connect", headers=admin).json()["connection_id"]
    assert c.get(DICT, headers=pk).status_code == 200
    c.delete("/v1/integrations/futbolokulu/connect", headers=admin)
    assert c.post("/v1/integrations/futbolokulu/connect", headers=admin).json()["connection_id"] == conn1


def test_platform_key_revoke(env, tmp_path):
    c, _, _, _ = env
    key = _new_key(tmp_path)
    h = {"Authorization": "Bearer " + key, "X-Quadra-Club": "fo-club-sandbox"}
    assert c.get(DICT, headers=h).status_code == 200
    db = SessionLocal()
    from sqlalchemy import select
    from app.models import PlatformKey
    kid = db.scalar(select(PlatformKey.id).where(PlatformKey.token_hash == services.token_hash(key)))
    db.close()
    admin_cli.main(["platform-key", "revoke", "--id", kid])
    r = c.get(DICT, headers=h)
    assert r.status_code == 401 and r.json()["error"] == "invalid_key"
