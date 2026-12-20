import math

import pytest

from app.analysis.cmj import (FrameLandmarks, detect_cmj, jump_height_cm, R_NO_LANDING,
                              R_FEET_OUT, R_NO_TAKEOFF, R_MULTI, R_LOW_FPS)

G = 9.80665


def synth(fps=120.0, flight_ms=500.0, takeoff_ms=1500.0, total_ms=3000.0, leg_px=300.0,
          ground_y=900.0, px_per_m=None, cut_after_ms=None, hide=None, second_jump_ms=None, jitter=0.0):
    """Gerçekçi CMJ ayak ucu yörüngesi: duruş, çöküş, itiş (topuk kalkar), uçuş, iniş."""
    px_per_m = px_per_m or leg_px / 0.85
    frames = []
    n = int(total_ms / (1000.0 / fps))
    v0 = G * (flight_ms / 1000.0) / 2
    import random
    rnd = random.Random(1)
    for i in range(n):
        t = i * 1000.0 / fps
        if cut_after_ms is not None and t > cut_after_ms:
            break
        toe_h = 0.0
        heel_h = 0.0
        jumps = [takeoff_ms] + ([second_jump_ms] if second_jump_ms else [])
        for tk in jumps:
            if tk - 150 <= t < tk:          # itiş: topuk kalkar, ayak ucu yerde
                heel_h = (t - (tk - 150)) / 150 * 0.06 * px_per_m
            if tk <= t <= tk + flight_ms:  # uçuş: balistik
                s = (t - tk) / 1000.0
                toe_h = (v0 * s - 0.5 * G * s * s) * px_per_m
                heel_h = toe_h + 0.06 * px_per_m
        hip_y = ground_y - leg_px - toe_h
        j = (rnd.random() - 0.5) * 2 * jitter
        vis = 0.95
        if hide and hide[0] <= t <= hide[1]:
            vis = 0.1
        f = FrameLandmarks(
            t_ms=t,
            left_toe=(500, ground_y - toe_h + j, vis), right_toe=(520, ground_y - toe_h - j, vis),
            left_heel=(470, ground_y - heel_h, vis), right_heel=(490, ground_y - heel_h, vis),
            left_ankle=(480, ground_y - 20 - heel_h, vis), right_ankle=(500, ground_y - 20 - heel_h, vis),
            left_hip=(480, hip_y, 0.99), right_hip=(500, hip_y, 0.99),
        )
        frames.append(f)
    return frames


@pytest.mark.parametrize("fps", [60.0, 120.0, 240.0])
@pytest.mark.parametrize("flight", [350.0, 500.0, 620.0])
def test_flight_time_within_one_frame(fps, flight):
    r = detect_cmj(synth(fps=fps, flight_ms=flight))
    assert r.valid, r
    # eşik nedeniyle algılanan uçuş biraz kısalır; bir kare süresi içinde kalmalı
    assert abs(r.flight_time_ms - flight) <= max(1000.0 / fps / 2, 4.0), (r.flight_time_ms, flight)
    assert r.jump_height_cm == pytest.approx(jump_height_cm(r.flight_time_ms), abs=0.06)


def test_height_formula():
    # 0.5 s uçuş -> 30.6 cm
    assert jump_height_cm(500) == pytest.approx(30.65, abs=0.05)


def test_noise_tolerated():
    r = detect_cmj(synth(fps=120, flight_ms=500, jitter=3.0))
    assert r.valid and abs(r.flight_time_ms - 500) < 17


def test_landing_out_of_clip_requires_retake():
    r = detect_cmj(synth(flight_ms=500, takeoff_ms=1500, cut_after_ms=1800))
    assert not r.valid and r.reason_code == R_NO_LANDING


def test_feet_hidden_during_landing():
    r = detect_cmj(synth(flight_ms=500, takeoff_ms=1500, hide=(1900, 2200)))
    assert not r.valid and r.reason_code in (R_NO_LANDING, R_FEET_OUT)


def test_no_jump():
    r = detect_cmj(synth(flight_ms=0.0))
    assert not r.valid and r.reason_code == R_NO_TAKEOFF


def test_double_jump_rejected():
    r = detect_cmj(synth(flight_ms=450, takeoff_ms=900, second_jump_ms=2100, total_ms=3200))
    assert not r.valid and r.reason_code == R_MULTI


def test_low_fps_rejected():
    r = detect_cmj(synth(fps=30))
    assert not r.valid and r.reason_code == R_LOW_FPS


def test_takeoff_at_clip_start_rejected():
    r = detect_cmj(synth(takeoff_ms=100, flight_ms=500))
    assert not r.valid
