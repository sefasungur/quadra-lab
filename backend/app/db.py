import os
from pathlib import Path

from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker, DeclarativeBase

DATA_DIR = Path(os.environ.get("QL_DATA_DIR", Path(__file__).resolve().parents[1] / "data"))
DATA_DIR.mkdir(parents=True, exist_ok=True)
VIDEO_DIR = DATA_DIR / "videos"
VIDEO_DIR.mkdir(parents=True, exist_ok=True)

DATABASE_URL = os.environ.get("QL_DATABASE_URL", f"sqlite:///{DATA_DIR / 'quadra.db'}")

_is_sqlite = DATABASE_URL.startswith("sqlite")
engine = create_engine(
    DATABASE_URL,
    connect_args={"check_same_thread": False, "timeout": 30} if _is_sqlite else {},
)

if _is_sqlite:
    @event.listens_for(engine, "connect")
    def _sqlite_pragmas(conn, _):
        cur = conn.cursor()
        cur.execute("PRAGMA foreign_keys=ON")
        cur.execute("PRAGMA journal_mode=WAL")
        cur.close()

SessionLocal = sessionmaker(bind=engine, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def init_db():
    from . import models  # noqa: F401
    Base.metadata.create_all(engine)
    _add_missing_columns()
    from sqlalchemy import text
    with engine.begin() as cx:
        # FutbolOkulu'nun açtığı oturum aynı istemci kimliğiyle ikinci kez oluşmasın
        cx.execute(text("CREATE UNIQUE INDEX IF NOT EXISTS ux_sessions_external_ref "
                        "ON test_sessions (organization_id, external_ref)"))


# Pilot için basit şema güncellemesi: sonradan eklenen boş bırakılabilir sütunlar
_LATE_COLUMNS = {
    "platform_keys": {"can_manage_clubs": "BOOLEAN DEFAULT 0"},
    "organizations": {"city": "VARCHAR(100)", "logo_path": "VARCHAR(500)", "logo_sha256": "VARCHAR(64)",
                      "logo_type": "VARCHAR(40)", "plan": "VARCHAR(20) DEFAULT 'free'",
                      "plan_expires_at": "DATETIME", "sandbox": "BOOLEAN DEFAULT 0"},
    "users": {"title": "VARCHAR(100)", "phone": "VARCHAR(40)", "avatar_path": "VARCHAR(500)",
              "avatar_sha256": "VARCHAR(64)", "avatar_type": "VARCHAR(40)"},
    "athletes": {"consent_withdrawn_at": "DATETIME"},
    "test_results": {"revoke_reason": "VARCHAR(40)"},
    "test_sessions": {"external_ref": "VARCHAR(120)", "connection_id": "VARCHAR(40)"},
    "attempts": {"upload_token_hash": "VARCHAR(64)", "upload_token_expires_at": "DATETIME"},
    "integration_connections": {"remote_base_url": "VARCHAR(300)", "remote_token": "VARCHAR(500)",
                                "last_sync_at": "DATETIME", "last_sync_summary": "JSON",
                                "remote_club_id": "VARCHAR(120)"},
}


def _add_missing_columns():
    from sqlalchemy import inspect, text
    insp = inspect(engine)
    with engine.begin() as conn:
        for table, cols in _LATE_COLUMNS.items():
            have = {c["name"] for c in insp.get_columns(table)}
            for name, typ in cols.items():
                if name not in have:
                    conn.execute(text(f"ALTER TABLE {table} ADD COLUMN {name} {typ}"))
