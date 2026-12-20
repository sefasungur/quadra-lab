"""Analiz kuyruğu.

Pilotta kuyruk, veritabanındaki `analyzing` durumundaki denemelerdir. API süreci içinde tek
bir işçi iş parçacığı çalışır (QL_INLINE_WORKER=1, varsayılan). Ayrı süreç için:
    QL_INLINE_WORKER=0 uvicorn app.main:app ...   +   python -m app.worker
Her iki yol da aynı `run_analysis` işini çağırır; iş yeniden çalıştırılabilir.
"""
from __future__ import annotations

import queue
import threading
import time

from sqlalchemy import select

from .db import SessionLocal, init_db
from .models import Attempt
from .services import run_analysis

_q: "queue.Queue[str]" = queue.Queue()
_started = False


def enqueue(attempt_id: str):
    _q.put(attempt_id)


def _pending_ids() -> list[str]:
    db = SessionLocal()
    try:
        return list(db.scalars(select(Attempt.id).where(Attempt.status == "analyzing")))
    finally:
        db.close()


def _loop():
    for aid in _pending_ids():  # yeniden başlatmada yarım kalan işler
        _q.put(aid)
    while True:
        aid = _q.get()
        try:
            run_analysis(aid)
        except Exception as e:  # noqa: BLE001
            print("analysis failed", aid, e)


def start_inline_worker():
    global _started
    if _started:
        return
    _started = True
    threading.Thread(target=_loop, daemon=True, name="ql-analysis").start()


def main():
    init_db()
    print("Quadra Lab analiz işçisi çalışıyor")
    while True:
        ids = _pending_ids()
        for aid in ids:
            run_analysis(aid)
        if not ids:
            time.sleep(1.0)


if __name__ == "__main__":
    main()
