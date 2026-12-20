"""Bölüm 8 teknik kabul kriterleri için uçtan uca API testleri (video analizi taklit edilir)."""
import os
import tempfile
import uuid

os.environ["QL_DATA_DIR"] = tempfile.mkdtemp(prefix="qltest-")
os.environ["QL_INLINE_WORKER"] = "0"

import pytest
from fastapi.testclient import TestClient

from app import main, services, worker
from app.analysis import video as video_mod
from app.analysis.cmj import CmjResult, jump_height_cm
from app.db import SessionLocal, init_db
from app.models import Organization, User, Membership, Team, Athlete, TeamMembership
from app.services import hash_password


def fake_analyze(path, cfg=None):
    """Video içeriği 'flight:<ms>' ise geçerli, 'nolanding' ise yeniden çekim."""
    data = open(path, "rb").read().decode(errors="ignore")
    if data.startswith("flight:"):
        ft = float(data.split(":")[1].split("|")[0])
        return CmjResult(True, None, flight_time_ms=ft, jump_height_cm=round(jump_height_cm(ft), 1),
                         takeoff_ms=1000, landing_ms=1000 + ft, quality={"fps": 120})
    return CmjResult(False, "landing_not_in_frame", quality={"fps": 120})


@pytest.fixture(scope="module")
def env():
    video_mod.analyze_cmj_video = fake_analyze
    worker.enqueue = services.run_analysis  # eşzamanlı işle
    main.worker.enqueue = services.run_analysis
    init_db()
    from datetime import date
    db = SessionLocal()
    services.seed_reference_data(db)
    ids = {}
    for key in ("a", "b"):
        org = Organization(name=f"Kulüp {key}", plan="pro")
        db.add(org); db.flush()
        u = User(name=f"Yönetici {key}", email=f"admin-{key}@t", password_hash=hash_password("pw"))
        db.add(u); db.flush()
        db.add(Membership(user_id=u.id, organization_id=org.id, role="admin", team_ids=[]))
        ids[key] = {"org": org.id}
    db.commit()
    db.close()
    with TestClient(main.app) as client:
        for key in ("a", "b"):
            tok = client.post("/v1/auth/login", json={"email": f"admin-{key}@t", "password": "pw"}).json()["token"]
            ids[key]["h"] = {"Authorization": f"Bearer {tok}"}
        yield client, ids


def upload(client, h, session_id, athlete_id, content: bytes, attempt_id=None):
    aid = attempt_id or str(uuid.uuid4())
    r = client.post("/v1/attempts", json={"id": aid, "session_id": session_id, "athlete_id": athlete_id}, headers=h)
    assert r.status_code == 200, r.text
    r = client.put(f"/v1/attempts/{aid}/video", files={"file": ("clip.mp4", content, "video/mp4")}, headers=h)
    assert r.status_code == 200, r.text
    return client.get(f"/v1/attempts/{aid}", headers=h).json()


def test_full_flow(env):
    client, ids = env
    h = ids["a"]["h"]
    # 1) FutbolOkulu olmadan takım, sporcu, oturum
    team = client.post("/v1/teams", json={"name": "U14", "age_group": "U14"}, headers=h).json()
    ath = [client.post("/v1/athletes", json={"first_name": n, "last_name": "Test", "team_id": team["id"]}, headers=h).json()
           for n in ("Ali", "Veli")]
    s = client.post("/v1/sessions", json={"team_id": team["id"], "test_code": "cmj"}, headers=h).json()
    assert [p["athlete"]["id"] for p in s["participants"]] == [a["id"] for a in ath]
    sid = s["id"]

    # 2) Geçerli klip → geçerli ölçüm; iki geçerli denemede sonuç yazılır
    a1 = upload(client, h, sid, ath[0]["id"], b"flight:480")
    assert a1["status"] == "valid" and a1["metrics"]["jump_height_cm"] == pytest.approx(28.2, abs=0.1)
    # 3) İniş kadrajda yok → yeniden çekim
    bad = upload(client, h, sid, ath[0]["id"], b"nolanding")
    assert bad["status"] == "retake_required" and bad["reason_code"] == "landing_not_in_frame"
    a2_id = str(uuid.uuid4())
    a2 = upload(client, h, sid, ath[0]["id"], b"flight:500", attempt_id=a2_id)
    assert a2["status"] == "valid"

    # 4) Aynı klip aynı deneme kimliğiyle tekrar yüklenir → tek deneme, tek sonuç
    again = upload(client, h, sid, ath[0]["id"], b"flight:500", attempt_id=a2_id)
    assert again["id"] == a2_id
    sess = client.get(f"/v1/sessions/{sid}", headers=h).json()
    p0 = sess["participants"][0]
    assert len(p0["attempts"]) == 3 and p0["valid_attempts"] == 2 and p0["status"] == "completed"
    res = p0["result"]
    assert res["status"] == "published" and res["revision"] == 1
    assert res["metrics"][0]["value"] == pytest.approx(jump_height_cm(500), abs=0.1)

    # 7) Sonuç sporcu geçmişinde tarih ve protokol bilgisiyle
    hist = client.get(f"/v1/athletes/{ath[0]['id']}/results", headers=h).json()["results"]
    assert len(hist) == 1 and hist[0]["protocol_version"] == 1 and hist[0]["measured_at"]

    # FutbolOkulu bağlantısı + eşleme
    conn = client.post("/v1/integrations/futbolokulu/connect", headers=h).json()
    ih = {"Authorization": f"Bearer {conn['token']}"}
    r = client.put("/v1/integrations/futbolokulu/mappings", json={"mappings": [
        {"type": "team", "quadraId": team["id"], "externalId": "fo-team-83"},
        {"type": "athlete", "quadraId": ath[0]["id"], "externalId": "fo-athlete-951"},
        {"type": "athlete", "quadraId": ath[1]["id"], "externalId": "fo-athlete-952"},
    ]}, headers=ih)
    assert r.status_code == 200, r.text
    # aynı dış kimliği ikinci sporcuya atamak reddedilir
    r = client.put("/v1/integrations/futbolokulu/mappings", json={"mappings": [
        {"type": "athlete", "quadraId": ath[1]["id"], "externalId": "fo-athlete-951"}]}, headers=ih)
    assert r.status_code == 422

    page = client.get("/v1/integrations/futbolokulu/results", headers=ih).json()
    assert [i["externalResultId"] for i in page["items"]] == [res["id"]]
    item = page["items"][0]
    assert item["athleteExternalId"] == "fo-athlete-951" and item["teamExternalId"] == "fo-team-83"
    assert item["testCode"] == "cmj" and item["metrics"][0]["code"] == "jump_height"
    cur = page["nextCursor"]
    # 5) tekrar okuma: imleçten sonra yeni değişiklik yok
    assert client.get(f"/v1/integrations/futbolokulu/results?cursor={cur}", headers=ih).json()["items"] == []

    # Yanlış sporcu düzeltmesi: a2 Veli'ye taşınır → Ali'nin sonucu geri çekilir (aynı kayıt, rev 2)
    r = client.post(f"/v1/attempts/{a2_id}/reassign", json={"athlete_id": ath[1]["id"]}, headers=h)
    assert r.status_code == 200
    page2 = client.get(f"/v1/integrations/futbolokulu/results?cursor={cur}", headers=ih).json()
    assert len(page2["items"]) == 1
    rev = page2["items"][0]
    assert rev["externalResultId"] == res["id"] and rev["status"] == "revoked" and rev["revision"] == 2
    cur = page2["nextCursor"]

    # Ali yeniden geçerli deneme yapar → aynı sonuç kimliği, daha yüksek revizyon, published
    upload(client, h, sid, ath[0]["id"], b"flight:520")
    page3 = client.get(f"/v1/integrations/futbolokulu/results?cursor={cur}", headers=ih).json()
    assert page3["items"][0]["externalResultId"] == res["id"]
    assert page3["items"][0]["status"] == "published" and page3["items"][0]["revision"] == 3
    histrev = client.get(f"/v1/results/{res['id']}/history", headers=h).json()
    assert [x["revision"] for x in histrev] == [1, 2, 3] and histrev[1]["changed_by"]

    # Sporcu listesi: takım ve son CMJ
    lst = {x["id"]: x for x in client.get(f"/v1/athletes?team_id={team['id']}", headers=h).json()}
    assert lst[ath[0]["id"]]["last_cmj"]["value"] > 0 and lst[ath[0]["id"]]["team_name"] == "U14"
    assert client.get("/v1/athletes?q=vel", headers=h).json()[0]["first_name"] == "Veli"

    # Oturum özeti
    summ = client.get(f"/v1/sessions/{sid}/summary", headers=h).json()
    assert len(summ["completed"]) == 1 and len(summ["missing"]) == 1

    # Takım özeti: medyan ve örneklem
    ts = client.get(f"/v1/teams/{team['id']}/summary", headers=h).json()
    assert ts["groups"][0]["n"] == 1

    # 6) Yetkisiz erişim: B kulübü A kulübünün kayıtlarına ulaşamaz
    hb = ids["b"]["h"]
    assert client.get(f"/v1/sessions/{sid}", headers=hb).status_code == 404
    assert client.get(f"/v1/attempts/{a2_id}/video", headers=hb).status_code == 404
    assert client.get(f"/v1/athletes/{ath[0]['id']}/results", headers=hb).status_code == 404
    assert client.get(f"/v1/teams/{team['id']}/athletes", headers=hb).status_code == 404
    conn_b = client.post("/v1/integrations/futbolokulu/connect", headers=hb).json()
    ihb = {"Authorization": f"Bearer {conn_b['token']}"}
    assert client.get("/v1/integrations/futbolokulu/results", headers=ihb).json()["items"] == []
    r = client.put("/v1/integrations/futbolokulu/mappings", json={"mappings": [
        {"type": "athlete", "quadraId": ath[0]["id"], "externalId": "x"}]}, headers=ihb)
    assert r.status_code == 422
    assert client.get("/v1/integrations/futbolokulu/results",
                      headers={"Authorization": "Bearer yanlis"}).status_code == 401


def test_mapping_later_exports_past_results(env):
    client, ids = env
    h = ids["a"]["h"]
    team = client.post("/v1/teams", json={"name": "U15"}, headers=h).json()
    ath = client.post("/v1/athletes", json={"first_name": "Geç", "last_name": "Eşlenen", "team_id": team["id"]}, headers=h).json()
    s = client.post("/v1/sessions", json={"team_id": team["id"]}, headers=h).json()
    upload(client, h, s["id"], ath["id"], b"flight:450")
    upload(client, h, s["id"], ath["id"], b"flight:460")
    conn = client.post("/v1/integrations/futbolokulu/connect", headers=h).json()
    ih = {"Authorization": f"Bearer {conn['token']}"}
    first = client.get("/v1/integrations/futbolokulu/results", headers=ih).json()
    ids_before = {i["externalResultId"] for i in first["items"]}
    client.put("/v1/integrations/futbolokulu/mappings", json={"mappings": [
        {"type": "athlete", "quadraId": ath["id"], "externalId": "fo-late"}]}, headers=ih)
    nxt = client.get(f"/v1/integrations/futbolokulu/results?cursor={first['nextCursor']}", headers=ih).json()
    assert [i["athleteExternalId"] for i in nxt["items"]] == ["fo-late"]
    assert nxt["items"][0]["externalResultId"] not in ids_before


def test_manual_review_and_conflicting_reupload(env):
    client, ids = env
    h = ids["a"]["h"]
    team = client.post("/v1/teams", json={"name": "U16"}, headers=h).json()
    ath = client.post("/v1/athletes", json={"first_name": "Manuel", "last_name": "K", "team_id": team["id"]}, headers=h).json()
    s = client.post("/v1/sessions", json={"team_id": team["id"]}, headers=h).json()
    a = upload(client, h, s["id"], ath["id"], b"nolanding")
    # analiz edilmiş denemeye farklı video yüklenemez
    r = client.put(f"/v1/attempts/{a['id']}/video", files={"file": ("c.mp4", b"flight:400", "video/mp4")}, headers=h)
    assert r.status_code == 409
    r = client.post(f"/v1/attempts/{a['id']}/review", json={"decision": "accept_manual", "flight_time_ms": 410}, headers=h)
    assert r.json()["status"] == "valid" and r.json()["source"] == "manual"
