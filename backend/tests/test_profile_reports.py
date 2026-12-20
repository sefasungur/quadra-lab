"""Profil düzenleme, kulüp logosu, yaş grubu karşılaştırması ve gelişim raporu."""
import os
import tempfile
from datetime import date, datetime, timedelta, timezone

os.environ.setdefault("QL_DATA_DIR", tempfile.mkdtemp(prefix="qltest-"))
os.environ["QL_INLINE_WORKER"] = "0"
os.environ["QL_AI"] = "off"  # testlerde ağ yok: kural tabanlı rapor

import pytest
from fastapi.testclient import TestClient

from app import main, reports, services
from app.db import SessionLocal, init_db
from app.models import (Athlete, Membership, Organization, ProtocolVersion, Team, TeamMembership,
                        TestResult, TestSession, User)
from app.services import hash_password

PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64


def _result(db, org, team, ath, coach, pv, when, cm):
    s = TestSession(organization_id=org.id, team_id=team.id, coach_id=coach.id, protocol_id=pv.id,
                    session_date=when.date(), status="closed")
    db.add(s); db.flush()
    db.add(TestResult(organization_id=org.id, athlete_id=ath.id, team_id=team.id, session_id=s.id,
                      protocol_id=pv.id, measured_at=when, valid_attempts=2, attempt_ids=[],
                      metrics=[{"code": "jump_height", "value": cm, "unit": "cm", "method": "flight_time"}]))


@pytest.fixture(scope="module")
def env():
    init_db()
    db = SessionLocal()
    services.seed_reference_data(db)
    pv = db.query(ProtocolVersion).filter_by(test_code="cmj").first()
    orgs = {}
    for key in ("p", "q"):
        org = Organization(name=f"Profil Kulübü {key}")
        db.add(org); db.flush()
        admin = User(name="Yönetici", email=f"padmin-{key}@t", password_hash=hash_password("pw"))
        coach = User(name="Antrenör", email=f"pcoach-{key}@t", password_hash=hash_password("pw"))
        db.add_all([admin, coach]); db.flush()
        db.add(Membership(user_id=admin.id, organization_id=org.id, role="admin", team_ids=[]))
        db.add(Membership(user_id=coach.id, organization_id=org.id, role="coach", team_ids=[]))
        orgs[key] = (org, admin)
    org, admin = orgs["p"]
    team = Team(organization_id=org.id, name="U14", age_group="U14")
    db.add(team); db.flush()
    now = datetime.now(timezone.utc)
    by = now.year - 13  # hepsi ölçüm anında 13 yaşında
    athletes = []
    for i, cm in enumerate([22, 24, 25, 26, 27, 29]):
        a = Athlete(organization_id=org.id, first_name=f"S{i}", last_name="Test", birth_year=by)
        db.add(a); db.flush()
        db.add(TeamMembership(team_id=team.id, athlete_id=a.id, start_date=date(2020, 1, 1)))
        _result(db, org, team, a, admin, pv, now - timedelta(days=5), cm)
        athletes.append(a)
    star = athletes[-1]
    _result(db, org, team, star, admin, pv, now - timedelta(days=60), 25)
    _result(db, org, team, star, admin, pv, now - timedelta(days=30), 27)
    db.commit()
    ids = {"star": star.id, "first": athletes[0].id}
    db.close()
    with TestClient(main.app) as client:
        h = {}
        for name in ("padmin-p", "pcoach-p", "padmin-q"):
            tok = client.post("/v1/auth/login", json={"email": f"{name}@t", "password": "pw"}).json()["token"]
            h[name] = {"Authorization": f"Bearer {tok}"}
        yield client, h, ids


def test_profile_edit_and_logo(env):
    client, h, _ = env
    r = client.patch("/v1/me", json={"name": "Sefa Hoca", "title": "Atletik performans", "phone": "555"},
                     headers=h["pcoach-p"])
    assert r.status_code == 200 and r.json()["name"] == "Sefa Hoca" and r.json()["title"] == "Atletik performans"
    # antrenör kulüp bilgisini ve logoyu değiştiremez
    assert client.patch("/v1/organization", json={"name": "Başka ad"}, headers=h["pcoach-p"]).status_code == 403
    assert client.put("/v1/organization/logo", files={"file": ("l.png", PNG, "image/png")},
                      headers=h["pcoach-p"]).status_code == 403
    r = client.patch("/v1/organization", json={"name": "Quadra SK", "city": "İstanbul"}, headers=h["padmin-p"])
    assert r.json()["organization"]["name"] == "Quadra SK"
    # resim olmayan dosya reddedilir
    bad = client.put("/v1/organization/logo", files={"file": ("l.png", b"<svg/>", "image/png")}, headers=h["padmin-p"])
    assert bad.status_code == 415
    r = client.put("/v1/organization/logo", files={"file": ("l.png", PNG, "image/png")}, headers=h["padmin-p"])
    url = r.json()["organization"]["logo_url"]
    assert url.startswith("/v1/organization/logo?v=")
    got = client.get(url, headers=h["pcoach-p"])
    assert got.status_code == 200 and got.content == PNG and got.headers["content-type"] == "image/png"
    # başka kulüp kendi logosunu görür (yok)
    assert client.get("/v1/organization/logo", headers=h["padmin-q"]).status_code == 404
    assert client.delete("/v1/organization/logo", headers=h["padmin-p"]).json()["organization"]["logo_url"] is None


def test_athlete_profile_and_age_norms(env):
    client, h, ids = env
    norms = client.get("/v1/norms", headers=h["pcoach-p"]).json()["groups"]
    g = next(x for x in norms if x["age"] == 13)
    assert g["n"] == 6 and g["median"] == 25.5 and "_values" not in g
    p = client.get(f"/v1/athletes/{ids['star']}/profile", headers=h["pcoach-p"]).json()
    assert len(p["tests"]) == 12 and p["measured_count"] == 1
    cmj = next(t for t in p["tests"] if t["code"] == "cmj")
    assert [r["value"] for r in cmj["results"]] == [25, 27, 29]
    assert cmj["previous"]["value"] == 27 and cmj["personal_best"] == 29
    assert cmj["age_group"]["age"] == 13 and cmj["age_group"]["percentile"] == 92
    assert cmj["team"]["n"] == 6
    assert all(not t["measured"] for t in p["tests"] if t["code"] != "cmj")
    # başka kulüp bu sporcuyu göremez
    assert client.get(f"/v1/athletes/{ids['star']}/profile", headers=h["padmin-q"]).status_code == 404


def test_report_rules_fallback(env):
    client, h, ids = env
    r = client.post(f"/v1/athletes/{ids['star']}/reports", headers=h["pcoach-p"])
    assert r.status_code == 201, r.text
    rep = r.json()
    assert rep["generator"] == reports.RULES_VERSION and rep["ai"] is False
    body = rep["report"]
    assert "29" in body["summary"] and body["recommendations"]
    assert body["injury_risk"]["level"] in ("düşük", "izlenmeli", "yüksek", "belirsiz")
    assert "Ayak bileği hareket açıklığı" in body["injury_risk"]["data_gaps"]
    assert rep["sources"][0]["protocol_version"] == 1 and len(rep["sources"][0]["result_ids"]) == 3
    lst = client.get(f"/v1/athletes/{ids['star']}/reports", headers=h["pcoach-p"]).json()
    assert lst[0]["id"] == rep["id"]


def test_report_uses_ai_when_available(env, monkeypatch):
    client, h, ids = env
    fake = reports.Report(headline="AI", summary="Özet", strengths=[], focus_areas=[], recommendations=[],
                          injury_risk=reports.InjuryRisk(level="belirsiz", notes=[], data_gaps=[]), next_tests=[])
    seen = {}

    def fake_ai(facts):
        seen["facts"] = facts
        return fake
    monkeypatch.setattr(reports, "_ai_report", fake_ai)
    rep = client.post(f"/v1/athletes/{ids['star']}/reports", headers=h["pcoach-p"]).json()
    assert rep["ai"] is True and rep["report"]["headline"] == "AI"
    # yapay zekaya video veya kimlik gitmez; isim yalnız ad olarak gider
    f = seen["facts"]
    assert f["athlete"] == {"first_name": "S5", "age": f["athlete"]["age"], "birth_year": f["athlete"]["birth_year"]}
    assert f["tests"][0]["values"][-1]["value"] == 29
