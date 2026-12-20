"""Demo verisi: bağımsız kulüp, yönetici + antrenör, takım ve sporcular.
Kullanım: python -m app.seed
"""
from datetime import date

from sqlalchemy import select

from .db import SessionLocal, init_db
from .models import Organization, User, Membership, Team, Athlete, TeamMembership
from .services import hash_password, seed_reference_data

ATHLETES = [
    ("Ali", "Yılmaz", 2012, 7), ("Burak", "Kaya", 2012, 9), ("Can", "Demir", 2012, 10),
    ("Deniz", "Şahin", 2012, 4), ("Emre", "Çelik", 2012, 1), ("Furkan", "Öztürk", 2012, 11),
    ("Mert", "Arslan", 2012, 5), ("Kerem", "Doğan", 2012, 8),
]


def main():
    init_db()
    db = SessionLocal()
    seed_reference_data(db)
    if db.scalar(select(User).where(User.email == "antrenor@quadra.lab")):
        print("Demo verisi zaten var.")
        return
    org = Organization(name="Demo Spor Kulübü", plan="pro")  # pilot kulübü tüm özelliklerle
    db.add(org)
    db.flush()
    admin = User(name="Kulüp Yöneticisi", email="yonetici@quadra.lab", password_hash=hash_password("quadra123"))
    coach = User(name="Demo Antrenör", email="antrenor@quadra.lab", password_hash=hash_password("quadra123"))
    db.add_all([admin, coach])
    db.flush()
    team = Team(organization_id=org.id, name="U14 A", age_group="U14")
    team2 = Team(organization_id=org.id, name="U14 B", age_group="U14")
    db.add_all([team, team2])
    db.flush()
    db.add(Membership(user_id=admin.id, organization_id=org.id, role="admin", team_ids=[]))
    db.add(Membership(user_id=coach.id, organization_id=org.id, role="coach", team_ids=[team.id, team2.id]))
    for fn, ln, by, no in ATHLETES:
        a = Athlete(organization_id=org.id, first_name=fn, last_name=ln, birth_year=by, jersey_number=no)
        db.add(a)
        db.flush()
        db.add(TeamMembership(team_id=team.id, athlete_id=a.id, start_date=date(2026, 1, 1)))
    db.commit()
    print("Demo hazır. Giriş: antrenor@quadra.lab / quadra123 (yönetici: yonetici@quadra.lab)")


if __name__ == "__main__":
    main()
