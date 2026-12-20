"""FutbolOkulu'ndan takım, sporcu ve antrenör sorumluluklarının çekilmesi (sahte FutbolOkulu sunucusuyla)."""
import os
import tempfile

os.environ.setdefault("QL_DATA_DIR", tempfile.mkdtemp(prefix="qltest-"))
os.environ["QL_INLINE_WORKER"] = "0"

import httpx
import pytest
from fastapi.testclient import TestClient

from app import main, services
from app.db import SessionLocal, init_db
from app.models import Membership, Organization, User
from app.services import hash_password

KEY = "fo-club-key-123456"
FO = {
    "club": {"id": "fo-club-1", "name": "FO Spor"},
    "teams": [{"id": "t1", "name": "U13 Mavi", "age_group": "U13", "active": True, "coach_ids": ["c1"]},
              {"id": "t2", "name": "U15", "age_group": "U15", "active": True, "coach_ids": ["c2"]}],
    "athletes": {
        "t1": [{"id": "a1", "first_name": "Ece", "last_name": "Ak", "birth_year": 2013, "jersey_number": 9, "quadra_consent": True},
               {"id": "a2", "first_name": "Ada", "last_name": "Su", "birth_year": 2013, "quadra_consent": True},
               {"id": "a3", "first_name": "Onaysız", "last_name": "Sporcu", "birth_year": 2013, "quadra_consent": False}],
        "t2": [{"id": "a4", "first_name": "Can", "last_name": "Er", "birth_year": 2011, "quadra_consent": True}],
    },
    "coaches": [{"id": "c1", "name": "Mavi Hoca", "email": "mavi@fo.test", "team_ids": ["t1"]},
                {"id": "c2", "name": "Yeni Hoca", "email": "yeni@fo.test", "team_ids": ["t2"]}],
}


def fo_handler(req: httpx.Request):
    if req.headers.get("authorization") != f"Bearer {KEY}":
        return httpx.Response(401)
    path = req.url.path.split("/api/quadra/v1")[-1]
    if path == "/club":
        return httpx.Response(200, json=FO["club"])
    if path == "/teams":
        return httpx.Response(200, json={"teams": FO["teams"]})
    if path == "/coaches":
        return httpx.Response(200, json={"coaches": FO["coaches"]})
    if path.startswith("/teams/") and path.endswith("/athletes"):
        return httpx.Response(200, json={"athletes": FO["athletes"][path.split("/")[2]]})
    return httpx.Response(404)


@pytest.fixture(scope="module")
def env():
    main._fo_transport = httpx.MockTransport(fo_handler)
    init_db()
    db = SessionLocal()
    services.seed_reference_data(db)
    org = Organization(name="FO Spor (QL)", plan="pro")
    db.add(org); db.flush()
    admin = User(name="Y", email="fo-admin@t", password_hash=hash_password("pw"))
    coach = User(name="Mavi Hoca", email="mavi@fo.test", password_hash=hash_password("pw"))
    db.add_all([admin, coach]); db.flush()
    db.add(Membership(user_id=admin.id, organization_id=org.id, role="admin", team_ids=[]))
    db.add(Membership(user_id=coach.id, organization_id=org.id, role="coach", team_ids=[]))
    db.commit(); db.close()
    with TestClient(main.app) as client:
        h = {}
        for e in ("fo-admin@t", "mavi@fo.test"):
            h[e] = {"Authorization": "Bearer " + client.post("/v1/auth/login", json={"email": e, "password": "pw"}).json()["token"]}
        yield client, h
    main._fo_transport = None


def test_sync_teams_athletes_and_coach_scope(env):
    client, h = env
    admin, coach = h["fo-admin@t"], h["mavi@fo.test"]
    assert client.post("/v1/integrations/futbolokulu/sync", headers=admin).status_code == 409
    assert client.put("/v1/integrations/futbolokulu/source", json={"api_key": "wrong-key-xxxx"}, headers=admin).status_code == 400
    assert client.put("/v1/integrations/futbolokulu/source", json={"api_key": KEY}, headers=coach).status_code == 403
    r = client.put("/v1/integrations/futbolokulu/source", json={"api_key": KEY}, headers=admin)
    assert r.json() == {"connected": True, "club": "FO Spor"}

    s = client.post("/v1/integrations/futbolokulu/sync", headers=admin).json()
    assert s["teams_created"] == 2 and s["athletes_created"] == 3 and s["skipped_no_consent"] == 1
    assert s["coaches_linked"] == 1 and s["coaches_pending"] == [{"name": "Yeni Hoca", "email": "yeni@fo.test"}]
    # antrenör yalnız FutbolOkulu'nda sorumlu olduğu takımı ve sporcularını görür
    assert [t["name"] for t in client.get("/v1/teams", headers=coach).json()] == ["U13 Mavi"]
    assert sorted(a["first_name"] for a in client.get("/v1/athletes", headers=coach).json()) == ["Ada", "Ece"]
    assert len(client.get("/v1/athletes", headers=admin).json()) == 3

    # ikinci çekim: aynı kayıtlar çoğalmaz; değişiklikler işlenir
    FO["athletes"]["t1"][0]["jersey_number"] = 10           # güncelleme
    moved = FO["athletes"]["t1"].pop(1)                      # Ada U15'e geçti
    FO["athletes"]["t2"].append(moved)
    s2 = client.post("/v1/integrations/futbolokulu/sync", headers=admin).json()
    assert s2["teams_created"] == 0 and s2["athletes_created"] == 0 and s2["athletes_updated"] == 1
    assert sorted(a["first_name"] for a in client.get("/v1/athletes", headers=coach).json()) == ["Ece"]
    rows = {a["first_name"]: a for a in client.get("/v1/athletes", headers=admin).json()}
    assert len(rows) == 3 and rows["Ada"]["team_name"] == "U15" and rows["Ece"]["jersey_number"] == 10
    st = client.get("/v1/integrations/futbolokulu/status", headers=admin).json()
    assert st["connected"] and st["last_sync"]["athletes_updated"] == 1


def test_results_key_uses_same_connection_as_roster_sync(env):
    """Sonuç anahtarı kadro çekimiyle aynı bağlantıda: çekimde oluşan eşleşmeler sonuç aktarımında kullanılır."""
    client, h = env
    admin = h["fo-admin@t"]
    tok = client.post("/v1/integrations/futbolokulu/connect", headers=admin).json()["token"]
    fo = {"Authorization": f"Bearer {tok}"}
    r = client.get("/v1/integrations/futbolokulu/results", headers=fo)
    assert r.status_code == 200 and set(r.json()) == {"items", "nextCursor", "hasMore"}
    # anahtar üretmek kadro çekimini bozmaz
    assert client.post("/v1/integrations/futbolokulu/sync", headers=admin).status_code == 200
    # yeni anahtar eskisini geçersiz kılar
    tok2 = client.post("/v1/integrations/futbolokulu/connect", headers=admin).json()["token"]
    assert client.get("/v1/integrations/futbolokulu/results", headers=fo).status_code == 401
    assert client.get("/v1/integrations/futbolokulu/results", headers={"Authorization": f"Bearer {tok2}"}).status_code == 200
