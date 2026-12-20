"""Sporcu profili, yaşa göre karşılaştırma ve rapor girdisi (spesifikasyon bölüm 7).

Karşılaştırmaları uygulama hesaplar; yapay zeka yalnız bu hesaplanmış bulguları metne çevirir.
"""
from __future__ import annotations

import statistics
from datetime import datetime, timedelta, timezone
from typing import Optional

from sqlalchemy import select
from sqlalchemy.orm import Session

from .models import Athlete, ProtocolVersion, Team, TeamMembership, TestResult

# Mobil uygulamadaki katalogla aynı sıra ve kodlar. Yalnız CMJ ölçülebiliyor.
CATALOG = [
    ("sprint", "10/20 m hızlanma"), ("505", "505 yön değiştirme"), ("cmj", "Dikey sıçrama (CMJ)"),
    ("slhj", "Tek ayak yatay sıçrama"), ("ankle", "Ayak bileği hareket açıklığı"),
    ("balance", "Tek ayak denge"), ("reaction", "Yön seçmeli reaksiyon"), ("shot_speed", "Sağ–sol şut hızı"),
    ("shot_target", "Hedefe şut"), ("course", "Toplu–topsuz parkur"),
    ("first_touch", "İlk dokunuş ve pas"), ("pass_cmd", "Komuta göre pas"),
]

# Metrik tanımı: hangi değer, birim, hangi yön daha iyi
METRICS = {"cmj": {"code": "jump_height", "label": "Sıçrama yüksekliği", "unit": "cm", "better": "higher"}}

MIN_NORM_N = 5          # yüzdelik için gereken en küçük örneklem
NORM_WINDOW_DAYS = 365  # yaş grubu karşılaştırmasında kullanılan ölçüm dönemi


def _value(r: TestResult, code: str) -> Optional[float]:
    return next((m["value"] for m in r.metrics if m["code"] == code), None)


def age_at(a: Athlete, when: datetime) -> Optional[int]:
    return when.year - a.birth_year if a.birth_year else None


def _aware(d: datetime) -> datetime:
    return d if d.tzinfo else d.replace(tzinfo=timezone.utc)


def current_team(db: Session, athlete_id: str) -> Optional[Team]:
    today = datetime.now(timezone.utc).date()
    tm = db.scalar(select(TeamMembership).where(
        TeamMembership.athlete_id == athlete_id, TeamMembership.start_date <= today,
        (TeamMembership.end_date.is_(None)) | (TeamMembership.end_date >= today)))
    return db.get(Team, tm.team_id) if tm else None


def age_norms(db: Session, org_id: str, test_code: str = "cmj", ref: Optional[datetime] = None) -> list[dict]:
    """Kulüp içi yaş grubu dağılımı: dönemdeki her sporcunun son sonucu, ölçüm anındaki yaşına göre.
    Aynı protokol sürümü ayrı tutulur."""
    m = METRICS[test_code]
    ref = ref or datetime.now(timezone.utc)
    since = ref - timedelta(days=NORM_WINDOW_DAYS)
    rows = db.execute(select(TestResult, Athlete, ProtocolVersion)
                      .join(Athlete, Athlete.id == TestResult.athlete_id)
                      .join(ProtocolVersion, ProtocolVersion.id == TestResult.protocol_id)
                      .where(TestResult.organization_id == org_id, TestResult.status == "published",
                             ProtocolVersion.test_code == test_code)
                      .order_by(TestResult.measured_at)).all()
    latest: dict[str, tuple] = {}
    for r, a, pv in rows:
        if since <= _aware(r.measured_at) <= ref:
            latest[(a.id, pv.version)] = (r, a, pv)
    groups: dict[tuple, list] = {}
    for r, a, pv in latest.values():
        age = age_at(a, _aware(r.measured_at))
        v = _value(r, m["code"])
        if age is not None and v is not None:
            groups.setdefault((pv.version, age), []).append((v, _aware(r.measured_at)))
    out = []
    for (ver, age), items in sorted(groups.items()):
        vals = sorted(v for v, _ in items)
        q = statistics.quantiles(vals, n=4) if len(vals) >= 4 else None
        out.append({"protocol_version": ver, "age": age, "n": len(vals), "metric": m["code"], "unit": m["unit"],
                    "median": round(statistics.median(vals), 1),
                    "p25": round(q[0], 1) if q else None, "p75": round(q[2], 1) if q else None,
                    "period": {"from": min(d for _, d in items).date().isoformat(),
                               "to": max(d for _, d in items).date().isoformat()},
                    "_values": vals})
    return out


def percentile(vals: list[float], v: float) -> int:
    below = sum(1 for x in vals if x < v)
    equal = sum(1 for x in vals if x == v)
    return round(100 * (below + 0.5 * equal) / len(vals))


def team_median(db: Session, team_id: str, test_code: str, version: int) -> Optional[dict]:
    m = METRICS[test_code]
    latest = {}
    for r in db.scalars(select(TestResult).join(ProtocolVersion)
                        .where(TestResult.team_id == team_id, TestResult.status == "published",
                               ProtocolVersion.test_code == test_code, ProtocolVersion.version == version)
                        .order_by(TestResult.measured_at)):
        latest[r.athlete_id] = r
    vals = [v for v in (_value(r, m["code"]) for r in latest.values()) if v is not None]
    if not vals:
        return None
    dates = [_aware(r.measured_at) for r in latest.values()]
    return {"median": round(statistics.median(vals), 1), "n": len(vals),
            "period": {"from": min(dates).date().isoformat(), "to": max(dates).date().isoformat()}}


def athlete_profile(db: Session, a: Athlete) -> dict:
    """Tüm testler tek profilde. Ölçülmemiş testler boş döner, istemci pasif gösterir."""
    team = current_team(db, a.id)
    rows = db.execute(select(TestResult, ProtocolVersion).join(ProtocolVersion)
                      .where(TestResult.athlete_id == a.id, TestResult.status == "published")
                      .order_by(TestResult.measured_at)).all()
    by_test: dict[str, list] = {}
    for r, pv in rows:
        by_test.setdefault(pv.test_code, []).append((r, pv))
    now = datetime.now(timezone.utc)
    tests = []
    for code, name in CATALOG:
        items = by_test.get(code, [])
        entry = {"code": code, "name": name, "measured": bool(items), "metric": METRICS.get(code)}
        if items and code in METRICS:
            m = METRICS[code]
            pts = [{"result_id": r.id, "measured_at": _aware(r.measured_at).isoformat(), "value": _value(r, m["code"]),
                    "protocol_version": pv.version, "team_id": r.team_id, "valid_attempts": r.valid_attempts,
                    "revision": r.revision} for r, pv in items]
            last, ver = pts[-1], items[-1][1].version
            same = [p for p in pts if p["protocol_version"] == ver]
            best = max(p["value"] for p in same) if m["better"] == "higher" else min(p["value"] for p in same)
            entry.update({
                "results": pts, "latest": last,
                "previous": same[-2] if len(same) > 1 else None,
                "first": same[0], "personal_best": best,
                "team": team_median(db, items[-1][0].team_id, code, ver),
            })
            age = age_at(a, datetime.fromisoformat(last["measured_at"]))
            norm = next((g for g in age_norms(db, a.organization_id, code, now)
                         if g["age"] == age and g["protocol_version"] == ver), None)
            if norm:
                pub = {k: v for k, v in norm.items() if k != "_values"}
                pub["percentile"] = percentile(norm["_values"], last["value"]) if norm["n"] >= MIN_NORM_N else None
                entry["age_group"] = pub
            else:
                entry["age_group"] = None
        tests.append(entry)
    return {
        "athlete": {"id": a.id, "name": f"{a.first_name} {a.last_name}", "first_name": a.first_name,
                    "last_name": a.last_name, "birth_year": a.birth_year, "jersey_number": a.jersey_number,
                    "age": age_at(a, now)},
        "team": {"id": team.id, "name": team.name, "age_group": team.age_group} if team else None,
        "tests": tests,
        "measured_count": sum(1 for t in tests if t["measured"]),
    }


def report_facts(profile: dict) -> dict:
    """Rapor için hesaplanmış bulgular: tarihli değerler, kaynak sonuç kimlikleri, protokol sürümleri,
    değişimler, karşılaştırmalar ve işaretler. Yapay zekaya yalnız bu gider."""
    a = profile["athlete"]
    facts: dict = {"athlete": {"first_name": a["first_name"], "age": a["age"], "birth_year": a["birth_year"]},
                   "team": profile["team"]["name"] if profile["team"] else None,
                   "tests": [], "not_measured": [], "flags": []}
    for t in profile["tests"]:
        if not t["measured"] or not t.get("metric"):
            facts["not_measured"].append(t["name"])
            continue
        m, pts = t["metric"], t["results"]
        last, prev, first = t["latest"], t["previous"], t["first"]
        f = {"test": t["name"], "code": t["code"], "metric": m["label"], "unit": m["unit"], "better": m["better"],
             "protocol_version": last["protocol_version"],
             "values": [{"date": p["measured_at"][:10], "value": p["value"], "result_id": p["result_id"]} for p in pts],
             "latest": last["value"], "personal_best": t["personal_best"],
             "change_from_previous": round(last["value"] - prev["value"], 1) if prev else None,
             "change_from_first": round(last["value"] - first["value"], 1) if first is not last else None,
             "team_median": t["team"], "age_group": t["age_group"]}
        facts["tests"].append(f)
        # İşaretler: gözlenen performansa dayalı, tanı değildir
        if prev and m["better"] == "higher" and t["personal_best"]:
            drop = (t["personal_best"] - last["value"]) / t["personal_best"]
            if drop >= 0.10 and len(pts) >= 3:
                facts["flags"].append({"code": "performance_drop", "test": t["name"],
                                       "detail": f"Son değer kişisel en iyinin %{round(drop * 100)} altında"})
        ag = t["age_group"]
        if ag and ag.get("percentile") is not None and ag["percentile"] <= 20:
            facts["flags"].append({"code": "low_for_age", "test": t["name"],
                                   "detail": f"Yaş grubunda %{ag['percentile']}. dilimde (n={ag['n']})"})
        if len(pts) == 1:
            facts["flags"].append({"code": "single_measurement", "test": t["name"],
                                   "detail": "Tek ölçüm var, gelişim yorumu sınırlı"})
    return facts
