"""Gün 1 aracı: bir veya daha çok CMJ klibini analiz et, isteğe bağlı elle işaretlemeyle karşılaştır.

Örnekler
  # otomatik analiz + olay çevresindeki kareleri numaralı olarak dışa aktar
  python -m tools.cmj_check klip.mp4 --frames out/

  # elle işaretlenen karelerle karşılaştır (kare numaraları dışa aktarılan dosya adlarındaki gibi)
  python -m tools.cmj_check klip.mp4 --manual-takeoff 182 --manual-landing 241

  # klasördeki tüm klipler + manual.csv (dosya,kalkis_kare,inis_kare) → özet tablo
  python -m tools.cmj_check klasor/ --manual-csv manual.csv

Elle işaretleme kuralı: kalkış = iki ayak ucunun da yerden ayrıldığı İLK kare;
iniş = bir ayak ucunun yere değdiği İLK kare.
"""
from __future__ import annotations

import argparse
import csv
import json
import statistics
import sys
from pathlib import Path

import av
import cv2

from app.analysis.cmj import detect_cmj, jump_height_cm
from app.analysis.video import extract_landmarks, _orient


def frame_times(path: str) -> list[float]:
    with av.open(path) as c:
        s = c.streams.video[0]
        tb = float(s.time_base)
        ts = [f.pts * tb * 1000.0 for f in c.decode(s) if f.pts is not None]
    return [t - ts[0] for t in ts] if ts else []


def dump_frames(path: str, out: Path, around: list[int], span: int = 12):
    out.mkdir(parents=True, exist_ok=True)
    want = {i for c in around for i in range(c - span, c + span + 1)}
    with av.open(path) as c:
        s = c.streams.video[0]
        tb = float(s.time_base)
        t0 = None
        for i, f in enumerate(c.decode(s)):
            if t0 is None:
                t0 = f.pts * tb * 1000
            if i in want:
                img = cv2.cvtColor(_orient(f.to_ndarray(format="rgb24"), (-int(getattr(f, "rotation", 0) or 0)) % 360), cv2.COLOR_RGB2BGR)
                cv2.putText(img, f"#{i}  {f.pts * tb * 1000 - t0:.1f} ms", (20, 50), cv2.FONT_HERSHEY_SIMPLEX, 1.4, (61, 255, 198), 3)
                cv2.imwrite(str(out / f"{Path(path).stem}_{i:05d}.jpg"), img)


def check(path: str, manual: tuple[int, int] | None, frames_dir: Path | None) -> dict:
    lms, shift, h = extract_landmarks(path)
    r = detect_cmj(lms, camera_shift_px=shift, frame_height=h)
    row = {"file": Path(path).name, "valid": r.valid, "reason": r.reason_code,
           "fps": r.quality.get("fps"), "auto_flight_ms": r.flight_time_ms, "auto_height_cm": r.jump_height_cm,
           "auto_takeoff_frame": r.takeoff_frame, "auto_landing_frame": r.landing_frame}
    if manual:
        t = frame_times(path)
        a, b = manual
        # elle: ilk hava karesi ve ilk yer karesi → olay, önceki kare ile ortası
        m_take = (t[a - 1] + t[a]) / 2
        m_land = (t[b - 1] + t[b]) / 2
        mf = m_land - m_take
        row.update({"manual_flight_ms": round(mf, 1), "manual_height_cm": round(jump_height_cm(mf), 1)})
        if r.flight_time_ms is not None and r.takeoff_ms is not None:
            row.update({
                "diff_flight_ms": round(r.flight_time_ms - mf, 1),
                "diff_takeoff_ms": round(r.takeoff_ms - m_take, 1),
                "diff_landing_ms": round(r.landing_ms - m_land, 1),
                "diff_height_cm": round(r.jump_height_cm - jump_height_cm(mf), 1),
            })
    if frames_dir:
        around = [x for x in (r.takeoff_frame, r.landing_frame) if x is not None]
        if manual:
            around += list(manual)
        if not around:
            around = [len(lms) // 2]
        dump_frames(path, frames_dir, around)
    return row


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("path")
    ap.add_argument("--manual-takeoff", type=int)
    ap.add_argument("--manual-landing", type=int)
    ap.add_argument("--manual-csv")
    ap.add_argument("--frames", type=Path)
    ap.add_argument("--out-csv")
    args = ap.parse_args()

    p = Path(args.path)
    files = sorted(x for x in p.iterdir() if x.suffix.lower() in (".mp4", ".mov", ".m4v")) if p.is_dir() else [p]
    manual = {}
    if args.manual_csv:
        with open(args.manual_csv) as f:
            for row in csv.reader(f):
                if row and not row[0].startswith("#") and row[1].strip().isdigit():
                    manual[row[0].strip()] = (int(row[1]), int(row[2]))
    elif args.manual_takeoff is not None and args.manual_landing is not None:
        manual[files[0].name] = (args.manual_takeoff, args.manual_landing)

    rows = [check(str(f), manual.get(f.name), args.frames) for f in files]
    for r in rows:
        print(json.dumps(r, ensure_ascii=False))
    diffs = [r["diff_flight_ms"] for r in rows if "diff_flight_ms" in r]
    ok = sum(r["valid"] for r in rows)
    print(f"\nklip: {len(rows)}  otomatik geçerli: {ok} ({ok / max(1, len(rows)):.0%})", file=sys.stderr)
    if diffs:
        print(f"uçuş süresi farkı (otomatik − elle): ortalama {statistics.mean(diffs):+.1f} ms, "
              f"mutlak ortalama {statistics.mean(abs(d) for d in diffs):.1f} ms, en büyük {max(diffs, key=abs):+.1f} ms",
              file=sys.stderr)
    if args.out_csv and rows:
        keys = sorted({k for r in rows for k in r})
        with open(args.out_csv, "w", newline="") as f:
            w = csv.DictWriter(f, keys)
            w.writeheader()
            w.writerows(rows)


if __name__ == "__main__":
    main()
