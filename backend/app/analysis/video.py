"""Videodan kare zaman damgası + vücut noktası çıkarımı (MediaPipe Pose Landmarker).

Telefon videoları çoğu zaman değişken kare hızlıdır (VFR); bu yüzden kare zamanı için
kapsayıcıdaki PTS değerleri (PyAV) kullanılır, sabit fps varsayılmaz.
"""
from __future__ import annotations

import os
from pathlib import Path

import av
import cv2
import numpy as np

from .cmj import FrameLandmarks, CmjConfig, CmjResult, detect_cmj

MODEL_PATH = os.environ.get(
    "QL_POSE_MODEL",
    str(Path(__file__).resolve().parents[2] / "models" / "pose_landmarker_full.task"),
)

# MediaPipe Pose 33 nokta indeksleri
L_HIP, R_HIP = 23, 24
L_ANKLE, R_ANKLE = 27, 28
L_HEEL, R_HEEL = 29, 30
L_TOE, R_TOE = 31, 32


def _make_landmarker():
    import mediapipe as mp
    from mediapipe.tasks.python import BaseOptions, vision

    opts = vision.PoseLandmarkerOptions(
        base_options=BaseOptions(model_asset_path=MODEL_PATH),
        running_mode=vision.RunningMode.VIDEO,
        num_poses=1,
        min_pose_detection_confidence=0.5,
        min_tracking_confidence=0.5,
    )
    return mp, vision.PoseLandmarker.create_from_options(opts)


def _orient(img: np.ndarray, rotation: int) -> np.ndarray:
    r = rotation % 360
    if r == 90:
        return cv2.rotate(img, cv2.ROTATE_90_CLOCKWISE)
    if r == 180:
        return cv2.rotate(img, cv2.ROTATE_180)
    if r == 270:
        return cv2.rotate(img, cv2.ROTATE_90_COUNTERCLOCKWISE)
    return img


def extract_landmarks(path: str, max_width: int = 720):
    """Döndürür: (kareler, kamera_kayması_px, kare_yüksekliği)."""
    mp, landmarker = _make_landmarker()
    frames: list[FrameLandmarks] = []
    first_gray = last_gray = None
    h_out = None
    last_ts = -1
    with av.open(path) as container:
        stream = container.streams.video[0]
        stream.thread_type = "AUTO"
        tb = float(stream.time_base)
        t0 = None
        for frame in container.decode(stream):
            if frame.pts is None:
                continue
            t_ms = frame.pts * tb * 1000.0
            if t0 is None:
                t0 = t_ms
            t_ms -= t0
            rot = getattr(frame, "rotation", 0) or 0
            img = frame.to_ndarray(format="rgb24")
            img = _orient(img, (-int(rot)) % 360)  # rotation: saat yönü tersine derece
            h, w = img.shape[:2]
            if w > max_width:
                s = max_width / w
                img = cv2.resize(img, (max_width, int(h * s)), interpolation=cv2.INTER_AREA)
                h, w = img.shape[:2]
            h_out = h
            gray = cv2.cvtColor(cv2.resize(img, (w // 4, h // 4)), cv2.COLOR_RGB2GRAY)
            if first_gray is None:
                first_gray = gray
            last_gray = gray

            ts = int(round(t_ms))
            if ts <= last_ts:
                ts = last_ts + 1
            last_ts = ts
            res = landmarker.detect_for_video(mp.Image(image_format=mp.ImageFormat.SRGB, data=np.ascontiguousarray(img)), ts)
            fl = FrameLandmarks(t_ms=t_ms)
            if res.pose_landmarks:
                lm = res.pose_landmarks[0]

                def p(i):
                    v = lm[i]
                    vis = min(getattr(v, "visibility", 1.0) or 0.0, getattr(v, "presence", 1.0) or 1.0)
                    # kadraj dışındaki tahminleri görünmez say
                    if not (0.0 <= v.x <= 1.0 and 0.0 <= v.y <= 1.0):
                        vis = 0.0
                    return (v.x * w, v.y * h, vis)

                fl.left_toe, fl.right_toe = p(L_TOE), p(R_TOE)
                fl.left_heel, fl.right_heel = p(L_HEEL), p(R_HEEL)
                fl.left_ankle, fl.right_ankle = p(L_ANKLE), p(R_ANKLE)
                fl.left_hip, fl.right_hip = p(L_HIP), p(R_HIP)
            frames.append(fl)
    landmarker.close()

    shift = None
    if first_gray is not None and last_gray is not None:
        a = np.float32(first_gray)
        b = np.float32(last_gray)
        (dx, dy), _ = cv2.phaseCorrelate(a, b)
        shift = float(np.hypot(dx, dy) * 4)  # çeyrek boyuttan tam boyuta
    return frames, shift, h_out


def analyze_cmj_video(path: str, cfg: CmjConfig | None = None) -> CmjResult:
    frames, shift, h = extract_landmarks(path)
    return detect_cmj(frames, cfg, camera_shift_px=shift, frame_height=h)
