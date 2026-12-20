"""Yapay zeka destekli gelişim raporu.

ANTHROPIC_API_KEY (veya `ant auth login` profili) varsa Claude ile, yoksa kural tabanlı üretilir.
İki yol da aynı rapor şemasını döndürür. Sakatlık bölümü tıbbi tanı değildir; yalnız ölçülen
performans göstergelerinden ve eksik verilerden söz eder.
"""
from __future__ import annotations

import json
import logging
import os
from typing import Literal

from pydantic import BaseModel, Field

log = logging.getLogger("quadra.reports")

AI_MODEL = os.environ.get("QL_AI_MODEL", "claude-opus-5-5")
RULES_VERSION = "rules:0.1"


class Recommendation(BaseModel):
    title: str = Field(description="Kısa başlık, en fazla 6 kelime")
    detail: str = Field(description="Ne yapılacağı, 1-2 cümle")
    frequency: str = Field(description="Örn. 'Haftada 2 gün, 15 dk'")


class InjuryRisk(BaseModel):
    level: Literal["düşük", "izlenmeli", "yüksek", "belirsiz"]
    notes: list[str] = Field(description="Ölçülen veriye dayanan dikkat noktaları")
    data_gaps: list[str] = Field(description="Riski değerlendirmek için eksik testler")


class Report(BaseModel):
    headline: str = Field(description="Tek cümlelik öne çıkan bulgu")
    summary: str = Field(description="2-4 cümlelik özet, sayılar ve tarihlerle")
    strengths: list[str]
    focus_areas: list[str]
    recommendations: list[Recommendation]
    injury_risk: InjuryRisk
    next_tests: list[str] = Field(description="Sonraki ölçüm için önerilen testler")


SYSTEM = """Sen bir futbol kulübünde gençlerle çalışan, atletik performans konusunda deneyimli bir antrenörsün.
Antrenöre ve aileye yönelik, sade Türkçe bir sporcu gelişim raporu yazıyorsun.

Kurallar:
- Yalnız verilen bulguları kullan. Sayı, tarih veya karşılaştırma uydurma; hesaplanmış değerleri olduğu gibi aktar.
- Karşılaştırmada ölçüm dönemini ve örneklem büyüklüğünü (n) belirt. Yüzdelik yoksa yüzdelikten söz etme.
- Tek ölçüm varsa gelişim hakkında kesin konuşma.
- Çalışma önerileri sporcunun yaşına uygun, güvenli ve futbol antrenmanına eklenebilir olsun.
- Sakatlık bölümü tıbbi tanı değildir. "Risk taşıyor" gibi kesin hükümler kurma; gözlenen göstergeleri ve
  hangi testlerin eksik olduğunu yaz. Ağrı veya şikâyet varsa sağlık profesyoneline yönlendir.
  Veri yetersizse seviye "belirsiz" olsun.
- Ölçülmemiş testleri next_tests ve data_gaps içinde kullan."""


def _ai_report(facts: dict) -> Report | None:
    try:
        import anthropic
    except ImportError:
        return None
    if os.environ.get("QL_AI", "auto") == "off":
        return None
    try:
        client = anthropic.Anthropic()
        resp = client.beta.messages.parse(
            model=AI_MODEL,
            max_tokens=16000,
            betas=["server-side-fallback-2026-07-01"],
            fallbacks="default",
            system=SYSTEM,
            messages=[{"role": "user", "content":
                       "Sporcunun hesaplanmış bulguları (JSON):\n" + json.dumps(facts, ensure_ascii=False, indent=1)}],
            output_format=Report,
        )
    except anthropic.AuthenticationError:
        log.info("Claude kimlik bilgisi yok, kural tabanlı rapor kullanılıyor")
        return None
    except anthropic.APIConnectionError as e:
        log.warning("Claude'a bağlanılamadı: %s", e)
        return None
    except anthropic.APIStatusError as e:
        log.warning("Claude hatası %s: %s", e.status_code, e.message)
        return None
    except anthropic.AnthropicError as e:
        log.info("Claude kullanılamıyor: %s", e)
        return None
    except TypeError as e:  # SDK hiç kimlik bilgisi bulamadığında
        if "authentication" not in str(e):
            raise
        log.info("Claude kimlik bilgisi yok, kural tabanlı rapor kullanılıyor")
        return None
    if resp.stop_reason == "refusal" or resp.parsed_output is None:
        log.warning("Claude raporu üretmedi (stop_reason=%s)", resp.stop_reason)
        return None
    return resp.parsed_output


def _fmt(v: float) -> str:
    return f"{v:g}".replace(".", ",")


def _rules_report(facts: dict) -> Report:
    name = facts["athlete"]["first_name"]
    tests = facts["tests"]
    strengths, focus, notes = [], [], []
    headline = f"{name} için henüz ölçüm yok."
    summary = "Rapor için en az bir geçerli test sonucu gerekiyor."
    for t in tests:
        unit, vals = t["unit"], t["values"]
        parts = [f"{t['test']} testinde {len(vals)} ölçüm var; son değer {_fmt(t['latest'])} {unit} ({vals[-1]['date']})."]
        ch = t["change_from_first"]
        if ch is not None:
            parts.append(f"İlk ölçüme göre {_fmt(abs(ch))} {unit} {'artış' if ch >= 0 else 'düşüş'} var.")
            (strengths if ch > 0 else focus).append(
                f"{t['metric']} ilk ölçümden bu yana {_fmt(abs(ch))} {unit} {'arttı' if ch > 0 else 'azaldı'}.")
        tm = t["team_median"]
        if tm:
            d = round(t["latest"] - tm["median"], 1)
            parts.append(f"Takım medyanı {_fmt(tm['median'])} {unit} (n={tm['n']}).")
            if d >= 1:
                strengths.append(f"Takım medyanının {_fmt(d)} {unit} üzerinde.")
            elif d <= -1:
                focus.append(f"Takım medyanının {_fmt(-d)} {unit} altında.")
        ag = t["age_group"]
        if ag and ag.get("percentile") is not None:
            parts.append(f"{ag['age']} yaş grubunda %{ag['percentile']}. dilimde (kulüp içi, n={ag['n']}).")
        summary = " ".join(parts)
        headline = f"{name}, {t['test'].lower()} testinde son ölçümde {_fmt(t['latest'])} {unit}."
    for f in facts["flags"]:
        if f["code"] == "performance_drop":
            notes.append(f"{f['detail']}. Yorgunluk veya yük artışı olabilir; antrenman yükünü kontrol edin.")
        elif f["code"] == "low_for_age":
            focus.append(f"{f['test']}: {f['detail']}.")
    if not strengths and tests:
        strengths.append("Düzenli ölçüme katılıyor, takip için temel veri oluşmaya başladı.")
    recs = []
    if any(t["code"] == "cmj" for t in tests):
        recs += [
            Recommendation(title="Sıçrama tekniği ve iniş", detail="Çift ayak sıçrama-iniş, dizler ayak ucu yönünde ve yumuşak iniş.",
                           frequency="Haftada 2 gün, 10 dk"),
            Recommendation(title="Temel kuvvet", detail="Vücut ağırlığıyla squat, lunge ve kalça köprüsü; doğru form öncelikli.",
                           frequency="Haftada 2 gün, 15 dk"),
            Recommendation(title="Kısa pliometri", detail="Düşük yükseklikte kutu ve ip atlama; seri arasında tam dinlenme.",
                           frequency="Haftada 1-2 gün, 3x6 tekrar"),
        ]
    level = "izlenmeli" if notes else "belirsiz"
    if not notes:
        notes.append("Ölçülen sıçrama verisinde dikkat gerektiren bir düşüş görülmedi.")
    gaps = [n for n in facts["not_measured"] if n in ("Ayak bileği hareket açıklığı", "Tek ayak denge",
                                                       "Tek ayak yatay sıçrama", "505 yön değiştirme")]
    return Report(
        headline=headline, summary=summary, strengths=strengths, focus_areas=focus or ["Bir sonraki ölçümle eğilimi doğrulayın."],
        recommendations=recs,
        injury_risk=InjuryRisk(level=level, notes=notes + ["Bu bölüm tıbbi değerlendirme değildir; ağrı veya şikâyette sağlık profesyoneline danışın."],
                               data_gaps=gaps),
        next_tests=gaps[:3] or facts["not_measured"][:3],
    )


def generate_report(facts: dict) -> tuple[Report, str]:
    rep = _ai_report(facts)
    if rep is not None:
        return rep, f"ai:{AI_MODEL}"
    return _rules_report(facts), RULES_VERSION
