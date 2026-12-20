"""Sunucuda ilk kulübü ve yöneticisini oluşturur (demo verisi olmadan).

Kullanım (sunucuda):
  docker compose exec api python -m app.admin_cli create-club --club "Kulüp adı" --name "Ad Soyad" --email yonetici@kulup.com [--plan pro]
Şifre ekranda sorulur, komut satırına yazılmaz.
"""
import argparse
import getpass
import sys

from sqlalchemy import select

from .db import SessionLocal, init_db
from .models import Membership, Organization, User
from .services import hash_password, seed_reference_data


def main(argv=None):
    p = argparse.ArgumentParser(prog="admin_cli")
    sub = p.add_subparsers(dest="cmd", required=True)
    c = sub.add_parser("create-club")
    c.add_argument("--club", required=True)
    c.add_argument("--name", required=True)
    c.add_argument("--email", required=True)
    c.add_argument("--plan", choices=["free", "pro"], default="free")
    a = p.parse_args(argv)

    init_db()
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


if __name__ == "__main__":
    main()
