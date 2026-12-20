"""FutbolOkulu uygulamasından çekim: talimat, oturum açma, deneme + yükleme yetkisi, durum ve sonuç."""
import os
import tempfile
import uuid

os.environ.setdefault("QL_DATA_DIR", tempfile.mkdtemp(prefix="qltest-"))
os.environ["QL_INLINE_WORKER"] = "0"

import pytest
from fastapi.testclient import TestClient

from app import fo_sandbox, main, services, worker
from app.analysis import video as video_mod
from app.analysis.cmj import CmjResult, jump_height_cm
from app.db import SessionLocal, init_db


def fake_analyze(path, cfg=None):
    data = open(path, "rb").read().decode(errors="ignore")
    if "flight:" in data:
        ft = float(data.split("flight:")[1].split("|")[0])
        return CmjResult(True, None, flight_time_ms=ft, jump_height_cm=round(jump_height_cm(ft), 1),
                         takeoff_ms=1000, landing_ms=1000 + ft, quality={"fps": 120})
    return CmjResult(False, "feet_out_of_frame", quality={"fps": 120})


def mp4(payload: str) -> bytes:
    return b"\x00\x00\x00\x18ftypisom\x00\x00\x02\x00" + payload.encode()


@pytest.fixture(scope="module")
def fo():
    video_mod.analyze_cmj_video = fake_analyze
    worker.enqueue = services.run_analysis
    main.worker.enqueue = services.run_analysis
    init_db()
    db = SessionLocal()
    services.seed_reference_data(db)
    org, key = fo_sandbox.ensure(db)
    db.close()
    with TestClient(main.app) as c:
        yield c, {"Authorization": "Bearer " + key}


def test_protocol_and_media(fo):
    c, h = fo
    d = c.get("/v1/integrations/futbolokulu/protocols/cmj", headers=h).json()
    assert d["protocolVersion"] == 1 and d["attempts"]["requiredValid"] == 2
    assert any(r["code"] == "feet_out_of_frame" for r in d["reasonCodes"])
    for m in d["media"]:
        r = c.get(m["url"], headers=h)
        assert r.status_code == 200 and r.headers["content-type"].startswith("image/svg")
    assert c.get("/v1/integrations/futbolokulu/protocols/cmj/v1/media/..%2F..%2Fmain.py", headers=h).status_code == 404
    assert c.get("/v1/integrations/futbolokulu/protocols/cmj").status_code == 401


def test_capture_flow(fo):
    c, h = fo
    cs = "fo-ses-" + uuid.uuid4().hex[:8]
    body = {"clientSessionId": cs, "teamExternalId": "fo-team-83", "athleteExternalIds": ["fo-athlete-954", "fo-athlete-953"]}
    r = c.post("/v1/integrations/futbolokulu/capture/sessions", headers=h, json=body)
    assert r.status_code == 201, r.text
    s = r.json()
    assert s["protocolVersion"] == 1 and len(s["athletes"]) == 2
    # aynı istek tekrar: aynı oturum
    r2 = c.post("/v1/integrations/futbolokulu/capture/sessions", headers=h, json=body)
    assert r2.status_code == 200 and r2.json()["sessionId"] == s["sessionId"]
    sid = s["sessionId"]

    # hatalı kadraj: tekrar çekim uyarısı
    aid = "att-" + uuid.uuid4().hex[:12]
    r = c.post(f"/v1/integrations/futbolokulu/capture/sessions/{sid}/attempts", headers=h,
               json={"attemptId": aid, "athleteExternalId": "fo-athlete-954"})
    assert r.status_code == 201
    up = r.json()["upload"]
    uh = {"Authorization": "Bearer " + up["token"]}
    r = c.put(up["url"], headers=uh, files={"file": ("a.mp4", mp4("bad"), "video/mp4")})
    assert r.status_code == 200 and r.json()["status"] == "retake_required"
    assert r.json()["reasonCode"] == "feet_out_of_frame" and "Ayaklar" in r.json()["coachMessage"]

    # geçerli iki deneme; biri bağlantı kopmuş gibi tekrar gönderilir
    for ft in (480, 500):
        aid = "att-" + uuid.uuid4().hex[:12]
        req = {"attemptId": aid, "athleteExternalId": "fo-athlete-954"}
        r = c.post(f"/v1/integrations/futbolokulu/capture/sessions/{sid}/attempts", headers=h, json=req)
        r_again = c.post(f"/v1/integrations/futbolokulu/capture/sessions/{sid}/attempts", headers=h, json=req)
        assert r_again.status_code == 200 and r_again.json()["attemptId"] == aid
        up = r_again.json()["upload"]  # en son verilen yetki geçerli
        assert c.put(up["url"], headers={"Authorization": "Bearer " + r.json()["upload"]["token"]},
                     files={"file": ("a.mp4", mp4(f"flight:{ft}"), "video/mp4")}).json()["error"] == "invalid_upload_token"
        uh = {"Authorization": "Bearer " + up["token"]}
        first = c.put(up["url"], headers=uh, files={"file": ("a.mp4", mp4(f"flight:{ft}"), "video/mp4")}).json()
        second = c.put(up["url"], headers=uh, files={"file": ("a.mp4", mp4(f"flight:{ft}"), "video/mp4")}).json()
        assert first["status"] == "valid" and second["status"] == "valid"
        assert first["measurement"]["metrics"][0]["code"] == "jump_height"
        assert c.get(f"/v1/integrations/futbolokulu/capture/attempts/{aid}", headers=uh).json()["status"] == "valid"

    st = c.get(f"/v1/integrations/futbolokulu/capture/sessions/{sid}", headers=h).json()
    ali = next(a for a in st["athletes"] if a["athleteExternalId"] == "fo-athlete-954")
    assert ali["validAttempts"] == 2 and ali["complete"] and ali["attemptsUsed"] == 3 and ali["remainingAttempts"] == 2
    res = ali["result"]
    assert res["status"] == "published" and res["externalResultId"].startswith("qlr_")
    assert res["metrics"][0]["value"] == max(m["metrics"][0]["value"] for m in [
        a["measurement"] for a in ali["attempts"] if a["measurement"]])

    # sonuç akışında aynı externalResultId
    cur, ids = "", set()
    while True:
        page = c.get(f"/v1/integrations/futbolokulu/results?limit=500&cursor={cur}", headers=h).json()
        ids |= {i["externalResultId"] for i in page["items"]}
        cur = page["nextCursor"]
        if not page["hasMore"]:
            break
    assert res["externalResultId"] in ids

    # hatalar
    assert c.put(up["url"], headers={"Authorization": "Bearer qlup_x"}, files={"file": ("a.mp4", b"x", "video/mp4")}).json()["error"] == "invalid_upload_token"
    aid = "att-" + uuid.uuid4().hex[:12]
    r = c.post(f"/v1/integrations/futbolokulu/capture/sessions/{sid}/attempts", headers=h,
               json={"attemptId": aid, "athleteExternalId": "fo-athlete-953"})
    up = r.json()["upload"]
    assert c.put(up["url"], headers={"Authorization": "Bearer " + up["token"]},
                 files={"file": ("a.txt", b"not a video at all", "text/plain")}).json()["error"] == "unsupported_video"
    assert c.post(f"/v1/integrations/futbolokulu/capture/sessions/{sid}/attempts", headers=h,
                  json={"attemptId": aid, "athleteExternalId": "fo-athlete-954"}).json()["error"] == "attempt_id_conflict"
    assert c.post(f"/v1/integrations/futbolokulu/capture/sessions/{sid}/attempts", headers=h,
                  json={"attemptId": "att-" + uuid.uuid4().hex[:12], "athleteExternalId": "fo-athlete-955"}).json()["error"] == "athlete_not_in_session"
    bad = c.post("/v1/integrations/futbolokulu/capture/sessions", headers=h,
                 json={**body, "clientSessionId": cs + "x", "athleteExternalIds": ["fo-athlete-999"]})
    assert bad.status_code == 422 and bad.json()["errors"][0]["error"] == "athlete_not_mapped"
    closed = c.post(f"/v1/integrations/futbolokulu/capture/sessions/{sid}/close", headers=h).json()
    assert closed["status"] == "closed"
    assert c.post(f"/v1/integrations/futbolokulu/capture/sessions/{sid}/attempts", headers=h,
                  json={"attemptId": "att-" + uuid.uuid4().hex[:12], "athleteExternalId": "fo-athlete-954"}).json()["error"] == "session_closed"


def test_sandbox_simulation(fo):
    c, h = fo
    s = c.post("/v1/integrations/futbolokulu/capture/sessions", headers=h, json={
        "clientSessionId": "sim-" + uuid.uuid4().hex[:8], "teamExternalId": "fo-team-84", "athleteExternalIds": ["fo-athlete-955"]}).json()
    out = []
    for spec in ("landing_not_in_frame", "valid:33.4"):
        a = c.post(f"/v1/integrations/futbolokulu/capture/sessions/{s['sessionId']}/attempts", headers=h,
                   json={"attemptId": "sim-" + uuid.uuid4().hex[:12], "athleteExternalId": "fo-athlete-955"}).json()
        out.append(c.put(a["upload"]["url"], headers={"Authorization": "Bearer " + a["upload"]["token"], "X-Quadra-Simulate": spec},
                         files={"file": ("a.mp4", mp4("anything"), "video/mp4")}).json())
    assert out[0]["status"] == "retake_required" and out[0]["reasonCode"] == "landing_not_in_frame"
    assert out[1]["status"] == "valid" and out[1]["measurement"]["metrics"][0]["value"] == 33.4
