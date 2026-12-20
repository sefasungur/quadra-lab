"""Ücretsiz/Pro sınırları, Excel ile toplu ekleme, RevenueCat web kancası ve OTA kataloğu."""
import io

import pytest
from fastapi.testclient import TestClient
from openpyxl import Workbook, load_workbook

from app import main, services
from app.db import SessionLocal, init_db
from app.models import Membership, Organization, Team, User
from app.services import hash_password


@pytest.fixture(scope="module")
def env():
    init_db()
    db = SessionLocal()
    services.seed_reference_data(db)
    ids = {}
    for key, plan in (("free", "free"), ("pro", "pro")):
        org = Organization(name=f"Plan Kulübü {key}", plan=plan)
        db.add(org); db.flush()
        u = User(name=f"Yönetici {key}", email=f"plan-{key}@t", password_hash=hash_password("pw"))
        db.add(u); db.flush()
        db.add(Membership(user_id=u.id, organization_id=org.id, role="admin", team_ids=[]))
        ids[key] = {"org": org.id}
    db.commit(); db.close()
    with TestClient(main.app) as client:
        for key in ids:
            tok = client.post("/v1/auth/login", json={"email": f"plan-{key}@t", "password": "pw"}).json()["token"]
            ids[key]["h"] = {"Authorization": f"Bearer {tok}"}
        yield client, ids


def xlsx(rows):
    wb = Workbook(); ws = wb.active; ws.title = "Sporcular"
    for r in rows:
        ws.append(r)
    b = io.BytesIO(); wb.save(b); return b.getvalue()


def test_free_limits(env):
    client, ids = env
    h = ids["free"]["h"]
    plan = client.get("/v1/plan", headers=h).json()
    assert plan["plan"] == "free" and plan["limits"] == {"teams": 1, "athletes": 25} and plan["features"]["ads"]
    t = client.post("/v1/teams", headers=h, json={"name": "U12"}).json()
    r = client.post("/v1/teams", headers=h, json={"name": "U13"})
    assert r.status_code == 402 and r.json()["detail"]["code"] == "plan_limit"
    for i in range(25):
        assert client.post("/v1/athletes", headers=h, json={"first_name": f"S{i}", "last_name": "X", "team_id": t["id"]}).status_code == 201
    r = client.post("/v1/athletes", headers=h, json={"first_name": "Fazla", "last_name": "X", "team_id": t["id"]})
    assert r.status_code == 402
    # Pro özellikleri kapalı
    a = client.get("/v1/athletes", headers=h).json()[0]
    assert client.post(f"/v1/athletes/{a['id']}/reports", headers=h).json()["detail"]["code"] == "pro_required"
    r = client.post("/v1/athletes/import", headers=h, files={"file": ("a.xlsx", xlsx([["Ad", "Soyad"]]))})
    assert r.status_code == 402
    assert client.put("/v1/integrations/futbolokulu/source", headers=h, json={"api_key": "x" * 20}).status_code == 402
    # CMJ ücretsizde açık
    assert client.post("/v1/sessions", headers=h, json={"team_id": t["id"], "test_code": "cmj"}).status_code == 201
    cat = client.get("/v1/catalog", headers=h).json()
    cmj = next(x for x in cat["tests"] if x["code"] == "cmj")
    assert len(cat["tests"]) == 12 and cmj["active"] and not cmj["locked"]
    assert not next(x for x in cat["tests"] if x["code"] == "sprint")["active"]


def test_excel_import_preview_commit_and_dedupe(env):
    client, ids = env
    h = ids["pro"]["h"]
    t1 = client.post("/v1/teams", headers=h, json={"name": "U14 A"}).json()
    client.post("/v1/teams", headers=h, json={"name": "U15"})
    tpl = client.get("/v1/athletes/import/template", headers=h)
    assert tpl.status_code == 200
    wb = load_workbook(io.BytesIO(tpl.content))
    assert [c.value for c in wb["Sporcular"][1]] == ["Ad", "Soyad", "Doğum yılı", "Forma no", "Takım"]
    assert [r[0].value for r in wb["Takımlar"].iter_rows(min_row=2)] == ["U14 A", "U15"]

    data = xlsx([["Ad", "Soyad", "Doğum yılı", "Forma no", "Takım"],
                 ["Ali", "Yılmaz", 2012, 7, "u14 a"],
                 ["İrem", "Işık", 2011, "", "U15"],
                 ["Ali", "YILMAZ", 2012, 9, "U14 A"],      # dosyada tekrar
                 ["", "Boş", 2012, 1, "U14 A"],           # ad yok
                 ["Can", "Ak", "iki bin", 3, "U14 A"],    # yıl hatalı
                 ["Deniz", "Kara", 2013, 4, "Yok Takım"],  # takım yok
                 [None, None, None, None, None]])         # boş satır atlanır
    r = client.post("/v1/athletes/import", headers=h, files={"file": ("liste.xlsx", data)})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["dry_run"] and body["summary"] == {"new": 2, "duplicate": 1, "error": 3, "total": 6, "created": 0}
    assert body["rows"][0]["team_id"] == t1["id"]
    assert client.get("/v1/athletes", headers=h).json() == []

    r = client.post("/v1/athletes/import?dry_run=false", headers=h, files={"file": ("liste.xlsx", data)}).json()
    assert r["summary"]["created"] == 2
    names = sorted(a["name"] for a in client.get("/v1/athletes", headers=h).json())
    assert names == ["Ali Yılmaz", "İrem Işık"]
    # aynı dosya tekrar: çift kayıt yok
    r = client.post("/v1/athletes/import?dry_run=false", headers=h, files={"file": ("liste.xlsx", data)}).json()
    assert r["summary"]["created"] == 0 and r["summary"]["duplicate"] == 3

    # Türkçe Excel CSV'si (noktalı virgül, cp1254)
    csv = "Ad;Soyad;Doğum yılı;Takım\nŞule;Öz;2012;U15\n".encode("cp1254")
    r = client.post("/v1/athletes/import?dry_run=false", headers=h, files={"file": ("l.csv", csv)}).json()
    assert r["summary"]["created"] == 1 and r["rows"][0]["first_name"] == "Şule"

    bad = client.post("/v1/athletes/import", headers=h, files={"file": ("x.xlsx", xlsx([["İsim yok"]]))})
    assert bad.status_code == 400


def test_revenuecat_webhook(env, monkeypatch):
    client, ids = env
    org = ids["free"]["org"]
    ev = {"event": {"type": "INITIAL_PURCHASE", "app_user_id": org, "expiration_at_ms": 4102444800000}}
    assert client.post("/v1/billing/revenuecat", json=ev).status_code == 401  # sır tanımlı değil
    monkeypatch.setenv("QL_RC_WEBHOOK_SECRET", "rc-secret")
    assert client.post("/v1/billing/revenuecat", json=ev, headers={"Authorization": "yanlis"}).status_code == 401
    r = client.post("/v1/billing/revenuecat", json=ev, headers={"Authorization": "rc-secret"}).json()
    assert r["plan"] == "pro"
    h = ids["free"]["h"]
    assert client.get("/v1/plan", headers=h).json()["features"]["ai_report"]
    assert client.post("/v1/teams", headers=h, json={"name": "U13"}).status_code == 201
    client.post("/v1/billing/revenuecat", headers={"Authorization": "rc-secret"},
                json={"event": {"type": "EXPIRATION", "app_user_id": org}})
    assert client.get("/v1/plan", headers=h).json()["plan"] == "free"
    # süresi geçmiş Pro otomatik ücretsiz sayılır
    client.post("/v1/billing/revenuecat", headers={"Authorization": "rc-secret"},
                json={"event": {"type": "RENEWAL", "app_user_id": org, "expiration_at_ms": 1000}})
    assert client.get("/v1/plan", headers=h).json()["plan"] == "free"
