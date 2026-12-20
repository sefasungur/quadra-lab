"""FutbolOkulu ekibinin istekleri: sonuç sözleşmesi v2, onay geri çekme, yarıda kalan çekim,
önceden açılmış profilin elle bağlanması, sözlük, hata biçimi ve hız sınırı."""
import os
import tempfile
import uuid

os.environ.setdefault("QL_DATA_DIR", tempfile.mkdtemp(prefix="qltest-"))
os.environ["QL_INLINE_WORKER"] = "0"

import httpx
import pytest
from fastapi.testclient import TestClient

from app import main, services, worker
from app.analysis import video as video_mod
from app.analysis.cmj import CmjResult, jump_height_cm
from app.db import SessionLocal, init_db
from app.models import Membership, Organization, User
from app.services import hash_password

KEY = "fo-contract-key-123456"
FO = {
    "club": {"id": "fo-club-9", "name": "Sözleşme SK"},
    "teams": [{"id": "ft1", "name": "U14 A", "age_group": "U14", "active": True, "coach_ids": []}],
    "athletes": {"ft1": [
        {"id": "fa1", "first_name": "Deniz", "last_name": "Kara", "birth_year": 2012, "quadra_consent": True},
        {"id": "fa2", "first_name": "Eski", "last_name": "Profil", "birth_year": 2012, "quadra_consent": True},
    ]},
    "coaches": [],
}
FAIL = {"on": None}


def fo_handler(req: httpx.Request):
    if req.headers.get("authorization") != f"Bearer {KEY}":
        return httpx.Response(401)
    path = req.url.path.split("/api/quadra/v1")[-1]
    if FAIL["on"] and path == FAIL["on"]:
        return httpx.Response(500)
    if path == "/club":
        return httpx.Response(200, json=FO["club"])
    if path == "/teams":
        return httpx.Response(200, json={"teams": FO["teams"]})
    if path == "/coaches":
        return httpx.Response(200, json={"coaches": FO["coaches"]})
    if path.startswith("/teams/") and path.endswith("/athletes"):
        return httpx.Response(200, json={"athletes": FO["athletes"][path.split("/")[2]]})
    return httpx.Response(404)


def fake_analyze(path, cfg=None):
    data = open(path, "rb").read().decode(errors="ignore")
    if data.startswith("flight:"):
        ft = float(data.split(":")[1].split("|")[0])
        return CmjResult(True, None, flight_time_ms=ft, jump_height_cm=round(jump_height_cm(ft), 1),
                         takeoff_ms=1000, landing_ms=1000 + ft, quality={"fps": 120})
    return CmjResult(False, "landing_not_in_frame", quality={"fps": 120})


@pytest.fixture(scope="module")
def env():
    main._fo_transport = httpx.MockTransport(fo_handler)
    video_mod.analyze_cmj_video = fake_analyze
    worker.enqueue = services.run_analysis
    main.worker.enqueue = services.run_analysis
    init_db()
    db = SessionLocal()
    services.seed_reference_data(db)
    org = Organization(name="Sözleşme SK (QL)", plan="pro")
    db.add(org); db.flush()
    admin = User(name="Y", email="contract-admin@t", password_hash=hash_password("pw"))
    db.add(admin); db.flush()
    db.add(Membership(user_id=admin.id, organization_id=org.id, role="admin", team_ids=[]))
    db.commit(); db.close()
    with TestClient(main.app) as client:
        h = {"Authorization": "Bearer " + client.post("/v1/auth/login", json={"email": "contract-admin@t", "password": "pw"}).json()["token"]}
        yield client, h
    main._fo_transport = None


def upload(client, h, session_id, athlete_id, content: bytes):
    aid = str(uuid.uuid4())
    r = client.post("/v1/attempts", json={"id": aid, "session_id": session_id, "athlete_id": athlete_id}, headers=h)
    assert r.status_code == 200, r.text
    r = client.put(f"/v1/attempts/{aid}/video", files={"file": ("clip.mp4", content, "video/mp4")}, headers=h)
    assert r.status_code == 200, r.text
    return client.get(f"/v1/attempts/{aid}", headers=h).json()


def pull(client, ih, cursor=""):
    r = client.get(f"/v1/integrations/futbolokulu/results?cursor={cursor}", headers=ih)
    assert r.status_code == 200, r.text
    return r.json()


def test_contract(env):
    client, h = env
    # Önceden açılmış profil, bağlantıdan önce ölçülmüş
    team = client.post("/v1/teams", json={"name": "Eski takım"}, headers=h).json()
    old = client.post("/v1/athletes", json={"first_name": "Eski", "last_name": "Profil", "birth_year": 2012,
                                            "team_id": team["id"]}, headers=h).json()
    s0 = client.post("/v1/sessions", json={"team_id": team["id"]}, headers=h).json()
    upload(client, h, s0["id"], old["id"], b"flight:430")
    upload(client, h, s0["id"], old["id"], b"flight:440")

    assert client.put("/v1/integrations/futbolokulu/source", json={"api_key": KEY}, headers=h).status_code == 200
    ih = {"Authorization": "Bearer " + client.post("/v1/integrations/futbolokulu/connect", headers=h).json()["token"]}

    # Aynı ad + doğum yılı: yeni profil açılmaz, yöneticiye eşleşme önerilir
    s = client.post("/v1/integrations/futbolokulu/sync", headers=h).json()
    assert s["athletes_created"] == 1
    assert [p["external_id"] for p in s["pending_matches"]] == ["fa2"]
    assert s["pending_matches"][0]["candidates"] == [old["id"]]

    # Yarıda kalan çekim hiçbir şeyi değiştirmez
    roster_before = client.get(f"/v1/teams", headers=h).json()
    FAIL["on"] = "/coaches"
    assert client.post("/v1/integrations/futbolokulu/sync", headers=h).status_code == 502
    FAIL["on"] = None
    assert client.get(f"/v1/teams", headers=h).json() == roster_before

    # Yönetici eski profili bağlar; geçmiş sonucu bir sonraki çekimde gelir
    first = pull(client, ih)
    assert first["items"] == []
    link = client.post("/v1/integrations/futbolokulu/athlete-links",
                       json={"athlete_id": old["id"], "external_id": "fa2"}, headers=h).json()
    assert link["results_queued"] == 1
    assert client.get("/v1/integrations/futbolokulu/status", headers=h).json()["last_sync"]["pending_matches"] == []
    s2 = client.post("/v1/integrations/futbolokulu/sync", headers=h).json()
    assert s2["athletes_created"] == 0 and s2["pending_matches"] == []
    page = pull(client, ih, first["nextCursor"])
    item = page["items"][0]
    assert item["schemaVersion"] == 2 and item["athleteExternalId"] == "fa2"
    assert item["teamExternalId"] is None  # ölçüm anındaki takım (FutbolOkulu'nda eşi yok)
    assert item["validAttempts"] == 2 and item["totalAttempts"] == 2
    assert item["measurement"]["qualifier"] == "estimated"
    assert {m["code"] for m in item["metrics"]} == {"jump_height", "flight_time"}
    assert all(m["qualifier"] == "estimated" for m in item["metrics"])

    # Eşlenmiş sporcu: yeni ölçüm, FO takımıyla
    deniz = next(a for a in client.get("/v1/athletes", headers=h).json() if a["first_name"] == "Deniz")
    fo_team = next(t for t in client.get("/v1/teams", headers=h).json() if t["name"] == "U14 A")
    s1 = client.post("/v1/sessions", json={"team_id": fo_team["id"]}, headers=h).json()
    upload(client, h, s1["id"], deniz["id"], b"flight:500")
    upload(client, h, s1["id"], deniz["id"], b"nolanding")
    upload(client, h, s1["id"], deniz["id"], b"flight:480")
    page2 = pull(client, ih, page["nextCursor"])
    r = page2["items"][0]
    assert r["athleteExternalId"] == "fa1" and r["teamExternalId"] == "ft1"
    assert r["validAttempts"] == 2 and r["totalAttempts"] == 3 and r["revision"] == 1

    # Onay geri çekilir: sonuç revoked (consent_withdrawn), yeni deneme açılamaz, üyelik kalır
    FO["athletes"]["ft1"][0]["quadra_consent"] = False
    sw = client.post("/v1/integrations/futbolokulu/sync", headers=h).json()
    assert sw["consent_withdrawn"] == 1 and sw["memberships_ended"] == 0
    page3 = pull(client, ih, page2["nextCursor"])
    rv = page3["items"][0]
    assert rv["status"] == "revoked" and rv["revokeReason"] == "consent_withdrawn" and rv["revision"] == 2
    s2b = client.post("/v1/sessions", json={"team_id": fo_team["id"]}, headers=h).json()
    p = next(x for x in s2b["participants"] if x["athlete"]["id"] == deniz["id"])
    assert p["athlete"]["consent_withdrawn"] is True
    rr = client.post("/v1/attempts", json={"id": str(uuid.uuid4()), "session_id": s2b["id"], "athlete_id": deniz["id"]}, headers=h)
    assert rr.status_code == 409 and rr.json()["detail"]["error"] == "consent_withdrawn"

    # Onay yeniden verilir: aynı sonuç daha yüksek revizyonla yeniden yayımlanır
    FO["athletes"]["ft1"][0]["quadra_consent"] = True
    assert client.post("/v1/integrations/futbolokulu/sync", headers=h).json()["consent_restored"] == 1
    page4 = pull(client, ih, page3["nextCursor"])
    back = page4["items"][0]
    assert back["externalResultId"] == r["externalResultId"] and back["status"] == "published" and back["revision"] == 3
    assert "revokeReason" not in back

    # Aynı imleçle tekrar çekim aynı kayıtları verir (FutbolOkulu tek kayıt tutar)
    assert pull(client, ih, page3["nextCursor"])["items"] == page4["items"]


def test_dictionary_errors_and_rate_limit(env):
    client, h = env
    ih = {"Authorization": "Bearer " + client.post("/v1/integrations/futbolokulu/connect", headers=h).json()["token"]}
    d = client.get("/v1/integrations/futbolokulu/dictionary", headers=ih).json()
    cmj = next(t for t in d["tests"] if t["code"] == "cmj")
    assert d["dictionaryVersion"] == 1 and cmj["status"] == "active"
    assert next(m for m in cmj["metrics"] if m["code"] == "jump_height")["direction"] == "higher_better"
    assert len(d["tests"]) == 12

    bad = client.get("/v1/integrations/futbolokulu/results?cursor=bozuk!!", headers=ih)
    assert bad.status_code == 400 and bad.json()["error"] == "invalid_cursor"
    nokey = client.get("/v1/integrations/futbolokulu/results", headers={"Authorization": "Bearer yok"})
    assert nokey.status_code == 401 and nokey.json()["error"] == "invalid_key"

    old = main.INTEGRATION_RPM
    main.INTEGRATION_RPM = 3
    try:
        codes = [client.get("/v1/integrations/futbolokulu/results", headers=ih).status_code for _ in range(5)]
        assert codes[-1] == 429
        last = client.get("/v1/integrations/futbolokulu/results", headers=ih)
        assert last.json()["error"] == "rate_limited" and int(last.headers["Retry-After"]) >= 1
    finally:
        main.INTEGRATION_RPM = old
        main._rate_hits.clear()


def test_sandbox_scenarios(env):
    client, h = env
    from app import fo_sandbox
    db = SessionLocal()
    org, tok = fo_sandbox.ensure(db)
    db.close()
    ih = {"Authorization": f"Bearer {tok}"}
    page = pull(client, ih)
    items = page["items"]
    ali = [i for i in items if i["athleteExternalId"] == "fo-athlete-951"]
    assert sorted(m["value"] for i in ali for m in i["metrics"] if m["code"] == "jump_height") == [25.0, 27.0, 28.0]
    assert len(items) == 7  # Ali x3 + 4 takım arkadaşı; eşlenmemiş profil gelmez
    assert all(i["teamExternalId"] in ("fo-team-83", "fo-team-84") for i in items)
    info = client.get("/v1/integrations/futbolokulu/sandbox", headers=ih).json()
    late = next(a for a in info["athletes"] if a["externalId"] is None)

    c = client.post("/v1/integrations/futbolokulu/sandbox/correct", headers=ih).json()
    assert c["revision"] == 2 and c["status"] == "published"
    r = client.post("/v1/integrations/futbolokulu/sandbox/revoke", headers=ih).json()
    assert r["status"] == "revoked"
    w = client.post("/v1/integrations/futbolokulu/sandbox/withdraw_consent", headers=ih).json()
    assert w["status"] == "revoked"
    n = client.post("/v1/integrations/futbolokulu/sandbox/new_result", headers=ih).json()
    assert n["revision"] == 1
    assert client.put("/v1/integrations/futbolokulu/mappings", json={"mappings": [
        {"type": "athlete", "quadraId": late["quadraId"], "externalId": "fo-athlete-960"}]}, headers=ih).status_code == 200
    nxt = pull(client, ih, page["nextCursor"])
    by = {i["externalResultId"]: i for i in nxt["items"]}
    assert by[c["externalResultId"]]["revision"] == 2
    assert by[r["externalResultId"]]["revokeReason"] == "insufficient_valid_attempts"
    assert by[w["externalResultId"]]["revokeReason"] == "consent_withdrawn"
    assert any(i["athleteExternalId"] == "fo-athlete-960" for i in nxt["items"])
    # Normal kulübün anahtarı senaryo çalıştıramaz
    ih2 = {"Authorization": "Bearer " + client.post("/v1/integrations/futbolokulu/connect", headers=h).json()["token"]}
    bad = client.post("/v1/integrations/futbolokulu/sandbox/correct", headers=ih2)
    assert bad.status_code == 403 and bad.json()["error"] == "not_sandbox"


def test_coach_removed_from_fo_loses_fo_teams_only():
    from app import futbolokulu_sync
    from app.models import IntegrationConnection, Team
    db = SessionLocal()
    org = Organization(name="Antrenör SK", plan="pro"); db.add(org); db.flush()
    conn = IntegrationConnection(organization_id=org.id, provider="futbolokulu", token_hash=uuid.uuid4().hex)
    db.add(conn); db.flush()
    own = Team(organization_id=org.id, name="Kendi takımı"); db.add(own); db.flush()
    coach = User(name="Hoca", email=f"hoca-{uuid.uuid4().hex[:6]}@t", password_hash="!"); db.add(coach); db.flush()
    m = Membership(user_id=coach.id, organization_id=org.id, role="coach", team_ids=[own.id]); db.add(m); db.flush()
    data = {"coaches": [{"id": "k1", "email": coach.email, "team_ids": ["t1"]}]}

    class Stub:
        def club(self): return {"id": "c", "name": "C"}
        def teams(self): return [{"id": "t1", "name": "U14", "active": True}]
        def athletes(self, tid): return []
        def coaches(self): return data["coaches"]
    futbolokulu_sync.sync(db, conn, Stub())
    db.refresh(m)
    assert len(m.team_ids) == 2 and own.id in m.team_ids
    data["coaches"] = []
    s = futbolokulu_sync.sync(db, conn, Stub())
    db.refresh(m)
    assert m.team_ids == [own.id] and s["coach_access_removed"] == 1
    db.close()


def test_sandbox_reassign(env):
    from app import fo_sandbox
    from app.models import Organization as O
    db = SessionLocal()
    from sqlalchemy import select
    org = db.scalar(select(O).where(O.sandbox.is_(True)))
    if org is None:
        org, _ = fo_sandbox.setup(db)
    out = fo_sandbox.run_scenario(db, org, "reassign", "fo-athlete-954", "fo-athlete-955")
    assert out["from"]["status"] == "revoked" and out["to"]["status"] == "published"
    assert out["from"]["externalResultId"] != out["to"]["externalResultId"]
    db.close()


def test_fo_sync_all_runs_connected_pro_clubs(env):
    # env'deki bağlantı sahte FutbolOkulu sunucusuna bağlı; sandbox kulübü atlanır
    assert main.fo_sync_all() >= 1


def test_notifications_list_results(env):
    client, h = env
    items = client.get("/v1/notifications", headers=h).json()["items"]
    assert any(i["kind"] == "result" and i["link"].startswith("/athlete/") for i in items)
