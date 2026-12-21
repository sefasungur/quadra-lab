"""Sunucuda ilk kulübü ve yöneticisini oluşturur (demo verisi olmadan).

Kullanım (sunucuda):
  docker compose exec api python -m app.admin_cli create-club --club "Kulüp adı" --name "Ad Soyad" --email yonetici@kulup.com [--plan pro]
Şifre ekranda sorulur, komut satırına yazılmaz.

FutbolOkulu platform anahtarı (tüm onaylı kulüplerde geçerli tek anahtar):
  python -m app.admin_cli platform-key create --label "FutbolOkulu canlı" --out /root/futbolokulu-platform-key.txt
  python -m app.admin_cli platform-key list
  python -m app.admin_cli platform-key revoke --id pk_...
Anahtar yalnız bir kez üretilir; --out verilirse ekrana basılmaz, yalnız root'un okuyabildiği dosyaya yazılır.
"""
import argparse
import getpass
import os
import secrets
import sys
from datetime import datetime, timezone

from sqlalchemy import select

from .db import SessionLocal, init_db
from .models import Membership, Organization, PlatformKey, User
from .services import hash_password, seed_reference_data, token_hash


def main(argv=None):
    p = argparse.ArgumentParser(prog="admin_cli")
    sub = p.add_subparsers(dest="cmd", required=True)
    c = sub.add_parser("create-club")
    c.add_argument("--club", required=True)
    c.add_argument("--name", required=True)
    c.add_argument("--email", required=True)
    c.add_argument("--plan", choices=["free", "pro"], default="free")
    k = sub.add_parser("platform-key")
    k.add_argument("action", choices=["create", "list", "revoke", "enable-managed", "disable-managed"])
    k.add_argument("--label", default="FutbolOkulu")
    k.add_argument("--out", help="anahtarı bu dosyaya yaz (izin 600), ekrana basma")
    k.add_argument("--id", help="revoke için anahtar kimliği (pk_...)")
    a = p.parse_args(argv)

    init_db()
    if a.cmd == "platform-key":
        return platform_key(a)
    db = SessionLocal()
    seed_reference_data(db)
    email = a.email.strip().lower()
    if db.scalar(select(User).where(User.email == email)):
        sys.exit("Bu e-postayla bir kullanıcı zaten var.")
    pw = getpass.getpass("Şifre (en az 10 karakter): ")
    if len(pw) < 10 or pw != getpass.getpass("Şifre tekrar: "):
        sys.exit("Şifre kısa veya eşleşmiyor.")
    org = Organization(name=a.club, plan=a.plan)
    db.add(org)
    db.flush()
    u = User(name=a.name, email=email, password_hash=hash_password(pw))
    db.add(u)
    db.flush()
    db.add(Membership(user_id=u.id, organization_id=org.id, role="admin", team_ids=[]))
    db.commit()
    print(f"Kulüp oluşturuldu: {org.name} ({org.id}), yönetici {email}, plan {a.plan}")


def platform_key(a):
    db = SessionLocal()
    if a.action == "list":
        for k in db.scalars(select(PlatformKey).order_by(PlatformKey.created_at)):
            print(f"{k.id}  {k.status:8}  {k.created_at:%Y-%m-%d %H:%M}  {k.label or ''}")
        return
    if a.action in ("enable-managed", "disable-managed"):
        key = db.get(PlatformKey, a.id or "")
        if not key or key.provider != "futbolokulu" or key.status != "active":
            sys.exit("Aktif FutbolOkulu platform anahtarı bulunamadı.")
        key.can_manage_clubs = a.action == "enable-managed"
        db.commit()
        print("Otomatik kulüp hazırlama yetkisi güncellendi: " + key.id)
        return
    if a.action == "revoke":
        k = db.get(PlatformKey, a.id or "")
        if not k:
            sys.exit("Anahtar bulunamadı.")
        k.status, k.revoked_at = "revoked", datetime.now(timezone.utc)
        db.commit()
        print(f"İptal edildi: {k.id}")
        return
    tok = "qlp_" + secrets.token_urlsafe(32)
    if a.out:
        fd = os.open(a.out, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)  # var olan dosyanın üzerine yazmaz
        with os.fdopen(fd, "w") as f:
            f.write(tok + "\n")
    k = PlatformKey(provider="futbolokulu", label=a.label, token_hash=token_hash(tok))
    db.add(k)
    db.commit()
    if a.out:
        print(f"Platform anahtarı oluşturuldu: {k.id}; anahtar {a.out} dosyasında.")
    else:
        print(f"Platform anahtarı oluşturuldu: {k.id}\n{tok}\nBu anahtar bir daha gösterilmez.")


if __name__ == "__main__":
    main()
