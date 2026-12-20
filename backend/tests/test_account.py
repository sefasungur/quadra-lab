"""Hesap: şifre değiştirme, profil görseli, bildirimler."""
import os
import tempfile
import uuid

os.environ.setdefault("QL_DATA_DIR", tempfile.mkdtemp(prefix="qltest-"))
os.environ["QL_INLINE_WORKER"] = "0"

from fastapi.testclient import TestClient

from app import main
from app.db import SessionLocal, init_db
from app.models import Membership, Organization, User
from app.services import hash_password, seed_reference_data

PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64


def _user():
    init_db()
    db = SessionLocal()
    seed_reference_data(db)
    org = Organization(name="Hesap SK", plan="pro"); db.add(org); db.flush()
    email = f"u-{uuid.uuid4().hex[:6]}@t"
    u = User(name="Ayşe Yılmaz", email=email, password_hash=hash_password("eski-sifre-1")); db.add(u); db.flush()
    db.add(Membership(user_id=u.id, organization_id=org.id, role="admin", team_ids=[]))
    db.commit(); db.close()
    return email


def test_password_change_and_avatar_and_notifications():
    email = _user()
    with TestClient(main.app) as c:
        t1 = c.post("/v1/auth/login", json={"email": email, "password": "eski-sifre-1"}).json()["token"]
        t2 = c.post("/v1/auth/login", json={"email": email, "password": "eski-sifre-1"}).json()["token"]
        h1, h2 = {"Authorization": "Bearer " + t1}, {"Authorization": "Bearer " + t2}
        assert c.post("/v1/me/password", headers=h1, json={"current_password": "yanlis", "new_password": "yeni-sifre-2"}).status_code == 400
        assert c.post("/v1/me/password", headers=h1, json={"current_password": "eski-sifre-1", "new_password": "kisa"}).status_code == 400
        r = c.post("/v1/me/password", headers=h1, json={"current_password": "eski-sifre-1", "new_password": "yeni-sifre-2"})
        assert r.status_code == 200 and r.json()["other_sessions_closed"] == 1
        assert c.get("/v1/me", headers=h1).status_code == 200
        assert c.get("/v1/me", headers=h2).status_code == 401
        assert c.post("/v1/auth/login", json={"email": email, "password": "yeni-sifre-2"}).status_code == 200

        assert c.get("/v1/me", headers=h1).json()["avatar_url"] is None
        r = c.put("/v1/me/avatar", headers=h1, files={"file": ("a.png", PNG, "image/png")})
        assert r.status_code == 200 and r.json()["avatar_url"].startswith("/v1/me/avatar")
        assert c.get("/v1/me/avatar", headers=h1).content == PNG
        assert c.put("/v1/me/avatar", headers=h1, files={"file": ("a.txt", b"hello", "text/plain")}).status_code == 415
        assert c.delete("/v1/me/avatar", headers=h1).json()["avatar_url"] is None

        assert c.get("/v1/notifications", headers=h1).json() == {"items": []}
