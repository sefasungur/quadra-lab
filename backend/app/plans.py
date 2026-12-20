"""Ücretsiz ve Pro sürüm kuralları.

Ücretsiz: 1 takım, 25 sporcu, yalnız dikey sıçrama (CMJ), reklamlı.
Pro: sınırsız; yapay zeka raporu, Excel ile toplu ekleme, FutbolOkulu bağlantısı, reklamsız.
Abonelik mağazada (Google Play / App Store) RevenueCat ile satılır; RevenueCat web kancası
kulübün planını günceller (POST /v1/billing/revenuecat).
"""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Optional

from fastapi import HTTPException

PLANS = {
    "free": {
        "name": "Ücretsiz",
        "limits": {"teams": 1, "athletes": 25},
        "tests": ["cmj"],
        "features": {"ai_report": False, "excel_import": False, "futbolokulu": False, "ads": True},
    },
    "pro": {
        "name": "Pro",
        "limits": {"teams": None, "athletes": None},
        "tests": None,  # hepsi
        "features": {"ai_report": True, "excel_import": True, "futbolokulu": True, "ads": False},
    },
}

FEATURE_NAMES = {
    "ai_report": "Yapay zeka gelişim raporu",
    "excel_import": "Excel ile toplu sporcu ekleme",
    "futbolokulu": "FutbolOkulu.org bağlantısı",
}


def plan_of(org) -> str:
    plan = getattr(org, "plan", None) or "free"
    exp: Optional[datetime] = getattr(org, "plan_expires_at", None)
    if plan == "pro" and exp is not None:
        if exp.tzinfo is None:
            exp = exp.replace(tzinfo=timezone.utc)
        if exp < datetime.now(timezone.utc):
            return "free"
    return plan if plan in PLANS else "free"


def rules(org) -> dict:
    return PLANS[plan_of(org)]


def require_feature(org, feature: str):
    if not rules(org)["features"].get(feature):
        raise HTTPException(402, {"code": "pro_required", "feature": feature,
                                  "message": f"{FEATURE_NAMES.get(feature, feature)} Pro sürümde."})


def require_room(org, kind: str, current: int, adding: int = 1):
    limit = rules(org)["limits"][kind]
    if limit is not None and current + adding > limit:
        label = {"teams": "takım", "athletes": "sporcu"}[kind]
        raise HTTPException(402, {"code": "plan_limit", "limit": kind, "max": limit,
                                  "message": f"Ücretsiz sürümde en fazla {limit} {label}. Pro'ya geçerek sınırı kaldırın."})


def require_test(org, test_code: str):
    allowed = rules(org)["tests"]
    if allowed is not None and test_code not in allowed:
        raise HTTPException(402, {"code": "pro_required", "feature": "tests",
                                  "message": "Bu test Pro sürümde. Ücretsiz sürümde dikey sıçrama (CMJ) açık."})
