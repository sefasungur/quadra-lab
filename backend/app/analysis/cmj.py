"""CMJ (dikey sıçrama) olay algılama.

Girdi: her kare için zaman damgası (ms) ve ayak noktaları (görüntü koordinatı, piksel).
Çıktı: kalkış/iniş zamanları, uçuş süresi, tahmini yükseklik ve kalite bilgisi.

Yöntem
- Yer seviyesi: ayak ucu (foot_index) dikey konumunun klip boyunca medyanı. Sporcu
  klibin büyük kısmında yerdedir, bu yüzden medyan yer seviyesini verir.
- Eşik: bacak uzunluğuna (kalça–ayak bileği) göre ölçeklenir; kameraya uzaklıktan bağımsızdır.
- Kalkış: iki ayak ucunun da eşiğin üstüne çıktığı ilk kare. İniş: uçuştan sonra herhangi bir
  ayak ucunun eşiğin altına döndüğü ilk kare. Ayak ucu hem kalkışta en son yerden ayrılan, hem
  inişte ilk yere değen noktadır (kalkış ve iniş duruşu benzer).
- Olay zamanı, son yer karesi ile ilk hava karesinin orta noktasıdır (±yarım kare belirsizlik).
- h = g * t^2 / 8
"""
from __future__ import annotations

from dataclasses import dataclass, field, asdict
from typing import Optional, Sequence

import numpy as np

ALGORITHM_VERSION = "cmj-flight-0.1.0"
G = 9.80665

# Neden kodları (mobil uygulama Türkçe metne çevirir)
R_NO_PERSON = "person_not_detected"
R_FEET_OUT = "feet_out_of_frame"
R_NO_TAKEOFF = "takeoff_not_detected"
R_NO_LANDING = "landing_not_in_frame"
R_MULTI = "multiple_jumps"
R_FLIGHT_RANGE = "flight_time_out_of_range"
R_LOW_FPS = "low_frame_rate"
R_CAMERA_MOVED = "camera_moved"
R_SHORT_CLIP = "clip_too_short"


@dataclass
class FrameLandmarks:
    t_ms: float
    # (x, y, visibility) piksel cinsinden; None = kişi bulunamadı
    left_toe: Optional[tuple] = None
    right_toe: Optional[tuple] = None
    left_heel: Optional[tuple] = None
    right_heel: Optional[tuple] = None
    left_ankle: Optional[tuple] = None
    right_ankle: Optional[tuple] = None
    left_hip: Optional[tuple] = None
    right_hip: Optional[tuple] = None


@dataclass
class CmjConfig:
    min_visibility: float = 0.5
    threshold_leg_ratio: float = 0.04   # bacak uzunluğunun %4'ü kadar yükselme = havada
    min_air_frames: int = 2
    min_flight_ms: float = 150.0        # ~2.8 cm
    max_flight_ms: float = 1000.0       # ~123 cm
    min_fps: float = 50.0
    min_ground_before_ms: float = 300.0
    min_ground_after_ms: float = 150.0
    max_missing_ratio_near_events: float = 0.2
    event_margin_ms: float = 250.0


@dataclass
class CmjResult:
    valid: bool
    reason_code: Optional[str]
    flight_time_ms: Optional[float] = None
    jump_height_cm: Optional[float] = None
    takeoff_ms: Optional[float] = None
    landing_ms: Optional[float] = None
    takeoff_frame: Optional[int] = None   # ilk hava karesi
    landing_frame: Optional[int] = None   # ilk yer karesi (iniş)
    quality: dict = field(default_factory=dict)
    algorithm_version: str = ALGORITHM_VERSION

    def to_dict(self) -> dict:
        return asdict(self)


def jump_height_cm(flight_ms: float) -> float:
    t = flight_ms / 1000.0
    return G * t * t / 8.0 * 100.0


def _vis(p, cfg) -> bool:
    return p is not None and p[2] >= cfg.min_visibility


def _longest_run(mask: np.ndarray, t: np.ndarray) -> float:
    best, start = 0.0, None
    for i, m in enumerate(mask):
        if m and start is None:
            start = i
        if (not m or i == len(mask) - 1) and start is not None:
            end = i if m else i - 1
            best = max(best, t[end] - t[start])
            start = None
    return float(best)


def _extrapolate_zero(t, h, i, j, lo, hi):
    """i: olaya en yakın hava karesi, j: onun komşusu (uçuşun içinde)."""
    mid = (lo + hi) / 2.0
    if j < 0 or j >= len(t) or np.isnan(h[i]) or np.isnan(h[j]) or t[j] == t[i]:
        return mid
    v = (h[j] - h[i]) / (t[j] - t[i])  # px/ms
    if (j > i and v <= 0) or (j < i and v >= 0):
        return mid
    tz = t[i] - h[i] / v
    return float(min(max(tz, lo), hi))


def detect_cmj(frames: Sequence[FrameLandmarks], cfg: CmjConfig | None = None,
               camera_shift_px: float | None = None, frame_height: float | None = None) -> CmjResult:
    cfg = cfg or CmjConfig()
    n = len(frames)
    t = np.array([f.t_ms for f in frames], dtype=float)
    q: dict = {"frame_count": n, "calibration_status": "not_required"}

    if n < 10:
        return CmjResult(False, R_SHORT_CLIP, quality=q)

    dts = np.diff(t)
    fps = 1000.0 / float(np.median(dts)) if len(dts) else 0.0
    q["fps"] = round(fps, 1)
    q["frame_interval_ms"] = round(float(np.median(dts)), 2)

    person = np.array([f.left_hip is not None or f.left_toe is not None for f in frames])
    if person.mean() < 0.5:
        return CmjResult(False, R_NO_PERSON, quality=q)

    toes_ok = np.array([_vis(f.left_toe, cfg) and _vis(f.right_toe, cfg) for f in frames])
    q["valid_frames"] = int(toes_ok.sum())
    q["continuous_tracking_ms"] = round(_longest_run(toes_ok, t), 1)

    if fps < cfg.min_fps:
        return CmjResult(False, R_LOW_FPS, quality=q)
    if toes_ok.mean() < 0.6:
        return CmjResult(False, R_FEET_OUT, quality=q)

    # Bacak uzunluğu (piksel): kalça–ayak bileği dikey mesafesinin medyanı
    legs = []
    for f in frames:
        for hip, ank in ((f.left_hip, f.left_ankle), (f.right_hip, f.right_ankle)):
            if _vis(hip, cfg) and _vis(ank, cfg):
                legs.append(abs(ank[1] - hip[1]))
    if legs:
        leg_px = float(np.median(legs))
    else:
        leg_px = (frame_height or 1000.0) * 0.3
    q["leg_length_px"] = round(leg_px, 1)

    # Ayak ucu y (görüntüde aşağı = büyük y). Eksik kareler NaN.
    ly = np.array([f.left_toe[1] if _vis(f.left_toe, cfg) else np.nan for f in frames])
    ry = np.array([f.right_toe[1] if _vis(f.right_toe, cfg) else np.nan for f in frames])
    ground_l = float(np.nanmedian(ly))
    ground_r = float(np.nanmedian(ry))
    thr = cfg.threshold_leg_ratio * leg_px
    q["ground_threshold_px"] = round(thr, 2)

    # Yerden yükseklik (pozitif = yukarı)
    hl = ground_l - ly
    hr = ground_r - ry
    air = (hl > thr) & (hr > thr)            # iki ayak da havada
    ground = (hl <= thr) | (hr <= thr)        # en az bir ayak yerde
    known = ~np.isnan(hl) & ~np.isnan(hr)

    # Hava bölümlerini bul (yalnız izlenen karelerde)
    segments = []
    i = 0
    while i < n:
        if known[i] and air[i]:
            j = i
            while j + 1 < n and (air[j + 1] or not known[j + 1]):
                j += 1
            # sondaki bilinmeyen kareleri at
            k = j
            while k > i and not known[k]:
                k -= 1
            if (k - i + 1) >= cfg.min_air_frames:
                segments.append((i, k))
            i = j + 1
        else:
            i += 1

    q["air_segments"] = len(segments)
    if not segments:
        return CmjResult(False, R_NO_TAKEOFF, quality=q)

    # Uçuş aralığındaki bölümleri say; kısa sıçramalar (ör. adım) dışarıda
    flights = [s for s in segments if (t[s[1]] - t[s[0]]) >= cfg.min_flight_ms * 0.6]
    if len(flights) > 1:
        return CmjResult(False, R_MULTI, quality=q)
    if not flights:
        return CmjResult(False, R_FLIGHT_RANGE, quality=q)
    a, b = flights[0]

    # İnce ayar: kaba eşik uçuşu kısaltır (ayak eşiğe çıkana kadar geçen süre). Olayları,
    # yerdeki gürültü düzeyine göre belirlenen düşük eşiğe kadar geriye/ileriye genişlet.
    gmask = known & ~air
    noise = np.concatenate([hl[gmask], hr[gmask]])
    mad = float(np.median(np.abs(noise - np.median(noise)))) if noise.size else 0.0
    low_thr = min(thr, max(3.0 * 1.4826 * mad, 0.01 * leg_px, 1.0))
    q["refine_threshold_px"] = round(low_thr, 2)
    low_air = known & (hl > low_thr) & (hr > low_thr)
    while a - 1 > 0 and low_air[a - 1]:
        a -= 1
    while b + 1 < n - 1 and low_air[b + 1]:
        b += 1

    # Kalkış: a-1 son yer karesi olmalı ve izlenmiş olmalı
    if a == 0 or not (known[a - 1] and ground[a - 1]):
        return CmjResult(False, R_NO_TAKEOFF if a == 0 else R_FEET_OUT, quality=q)
    if b + 1 >= n:
        return CmjResult(False, R_NO_LANDING, quality=q)
    if not (known[b + 1] and ground[b + 1]):
        # bir sonraki kare izlenemiyorsa iniş görülmedi
        return CmjResult(False, R_NO_LANDING if not known[b + 1] else R_FEET_OUT, quality=q)

    # Alt-kare zamanlama: ilk/son iki hava karesindeki alçak ayağın yüksekliğinden doğrusal
    # olarak sıfır yüksekliğe geri/ileri uzat; sonucu komşu yer karesi aralığında sınırla.
    hmin = np.fmin(hl, hr)
    # Düşük eşiğin altında kalan son karede ayak zaten havada olabilir: bir kare pay bırak.
    dt = float(np.median(dts))
    takeoff_ms = _extrapolate_zero(t, hmin, a, a + 1, lo=t[a - 1] - dt, hi=t[a])
    landing_ms = _extrapolate_zero(t, hmin, b, b - 1, lo=t[b], hi=t[b + 1] + dt)
    flight = landing_ms - takeoff_ms
    q["event_window_ms"] = [round(float(t[a - 1]), 1), round(float(t[b + 1]), 1)]
    q["timing_uncertainty_ms"] = round(float((t[a] - t[a - 1]) / 2 + (t[b + 1] - t[b]) / 2), 1)

    # Olay çevresinde yeterli yer verisi
    if t[a - 1] - t[0] < cfg.min_ground_before_ms:
        return CmjResult(False, R_FEET_OUT, quality=q)
    if t[-1] - t[b + 1] < cfg.min_ground_after_ms:
        return CmjResult(False, R_NO_LANDING, quality=q)

    near = (t >= t[a] - cfg.event_margin_ms) & (t <= t[b] + cfg.event_margin_ms)
    missing = 1.0 - known[near].mean()
    q["missing_ratio_near_events"] = round(float(missing), 3)
    if missing > cfg.max_missing_ratio_near_events:
        return CmjResult(False, R_FEET_OUT, quality=q)

    if camera_shift_px is not None:
        q["camera_shift_px"] = round(camera_shift_px, 1)
        if camera_shift_px > max(0.05 * leg_px, 8.0):
            return CmjResult(False, R_CAMERA_MOVED, quality=q)

    if not (cfg.min_flight_ms <= flight <= cfg.max_flight_ms):
        return CmjResult(False, R_FLIGHT_RANGE, flight_time_ms=round(flight, 1), quality=q)

    return CmjResult(
        valid=True,
        reason_code=None,
        flight_time_ms=round(float(flight), 1),
        jump_height_cm=round(jump_height_cm(flight), 1),
        takeoff_ms=round(float(takeoff_ms), 1),
        landing_ms=round(float(landing_ms), 1),
        takeoff_frame=int(a),
        landing_frame=int(b + 1),
        quality=q,
    )
