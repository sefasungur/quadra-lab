import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  Camera, CommonResolutions, type Recorder, useCameraPermission, useFrameOutput, useVideoOutput,
} from 'react-native-vision-camera';
import { scheduleOnRN } from 'react-native-worklets';

import { DetectorPhase, LandingDetector } from '../lib/landingDetector';
import { C } from '../lib/theme';
import { DetectorStatus } from './AutoStop';
import type { CmjRecorderProps } from './CmjRecorder.types';
import { FramingGuide } from './FramingGuide';
import { Button } from './ui';

/** CMJ çekimi: arka kamera, sesiz, en yüksek kare hızı (240 → 120 → 60).
 *  Antrenör kaydı başlatır; telefon inişi algılayıp ~0,7 sn sonra kaydı kendisi bitirir.
 *  Algılama olmazsa güvenlik süresi (maxSeconds) dolunca biter. */
export function CmjRecorder({ athleteName, attemptNo, maxSeconds, preferredFps, onRecorded, onCancel }: CmjRecorderProps) {
  const { hasPermission, requestPermission } = useCameraPermission();
  const video = useVideoOutput({ targetResolution: CommonResolutions.HD_16_9, enableAudio: false, fileType: 'mp4' });
  const [fps, setFps] = useState<number | null>(null);
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [phase, setPhase] = useState<DetectorPhase>('calibrating');
  const [error, setError] = useState<string | null>(null);
  const recorder = useRef<Recorder | null>(null);
  const startedAt = useRef(0);
  const detector = useRef<LandingDetector | null>(null);
  const stopping = useRef(false);

  const stop = useCallback(async () => {
    if (stopping.current) return;
    stopping.current = true;
    try {
      await recorder.current?.stopRecording();
    } catch (e: any) {
      setError(String(e?.message ?? e));
    }
  }, []);

  // Kare işleyiciden (worklet) gelen hareket oranı
  const onMotion = useCallback((ratio: number) => {
    const d = detector.current;
    if (!d) return;
    const done = d.push(ratio, Date.now());
    setPhase(d.phase);
    if (done) stop();
  }, [stop]);

  const frames = useFrameOutput({
    targetResolution: { width: 480, height: 640 },
    pixelFormat: 'yuv',
    dropFramesWhileBusy: true,
    onFrame(frame) {
      'worklet';
      try {
        const g = globalThis as any;
        const plane = frame.getPlanes()[0];
        const y = new Uint8Array(plane.getPixelBuffer());
        const w = plane.width, h = plane.height, stride = plane.bytesPerRow;
        const step = 8;
        const n = Math.ceil(w / step) * Math.ceil(h / step);
        let prev: Uint8Array | undefined = g.__qlPrev;
        const fresh = !prev || prev.length !== n;
        if (fresh) { prev = new Uint8Array(n); g.__qlPrev = prev; }
        let changed = 0, k = 0;
        for (let r = 0; r < h; r += step) {
          const row = r * stride;
          for (let c = 0; c < w; c += step) {
            const v = y[row + c];
            if (!fresh && Math.abs(v - prev![k]) > 18) changed++;
            prev![k++] = v;
          }
        }
        if (!fresh) scheduleOnRN(onMotion, changed / k);
      } finally {
        frame.dispose();
      }
    },
  });

  useEffect(() => {
    if (!hasPermission) requestPermission();
  }, [hasPermission, requestPermission]);

  useEffect(() => {
    if (!recording) return;
    const t = setInterval(() => setElapsed(Date.now() - startedAt.current), 100);
    const safety = setTimeout(stop, maxSeconds * 1000); // algılama olmazsa
    return () => { clearInterval(t); clearTimeout(safety); };
  }, [recording, maxSeconds, stop]);

  async function start() {
    setError(null);
    try {
      const r = await video.createRecorder({ maxDuration: maxSeconds + 1 });
      recorder.current = r;
      stopping.current = false;
      startedAt.current = Date.now();
      setElapsed(0);
      await r.startRecording(
        (filePath) => {
          setRecording(false);
          detector.current = null;
          onRecorded({ uri: filePath, fps, durationMs: Date.now() - startedAt.current });
        },
        (e) => {
          setRecording(false);
          detector.current = null;
          setError(`Kayıt hatası: ${e.message}`);
        },
      );
      detector.current = new LandingDetector();
      setPhase('calibrating');
      setRecording(true);
    } catch (e: any) {
      setError(`Kayıt başlatılamadı: ${e?.message ?? e}`);
    }
  }

  if (!hasPermission) {
    return (
      <View style={[st.full, { alignItems: 'center', justifyContent: 'center', padding: 24, gap: 16 }]}>
        <Text style={{ color: C.text, fontSize: 16, textAlign: 'center' }}>Sıçramayı kaydetmek için kamera izni gerekli.</Text>
        <Button title="İzin ver" onPress={requestPermission} />
        <Button title="Vazgeç" kind="ghost" onPress={onCancel} />
      </View>
    );
  }

  return (
    <View style={st.full}>
      <Camera
        style={StyleSheet.absoluteFill}
        device="back"
        isActive
        outputs={[video, frames]}
        constraints={preferredFps.length ? [{ fps: preferredFps[0] }] : []}
        onSessionConfigSelected={(cfg) => setFps(cfg.selectedFPS ?? null)}
        onError={(e) => setError(e.message)}
        resizeMode="contain"
      />
      <FramingGuide />
      <View style={st.top}>
        <Text style={st.name}>{athleteName}</Text>
        <Text style={st.sub}>Deneme {attemptNo} · {fps ? `${fps} fps` : 'fps…'}</Text>
      </View>
      <DetectorStatus phase={phase} recording={recording} elapsedMs={elapsed} safetySeconds={maxSeconds} />
      {error ? <Text style={st.err}>{error}</Text> : null}
      <View style={st.bottom}>
        <Pressable onPress={onCancel} disabled={recording} style={{ width: 80, opacity: recording ? 0.3 : 1 }}>
          <Text style={{ color: C.text, fontSize: 16 }}>Vazgeç</Text>
        </Pressable>
        <Pressable onPress={recording ? stop : start} style={st.shutterOuter} testID="shutter">
          <View style={[st.shutter, recording && st.shutterRec]} />
        </Pressable>
        <Text style={{ width: 80, textAlign: 'right', color: recording ? C.danger : C.muted, fontVariant: ['tabular-nums'], fontSize: 16 }}>
          {(elapsed / 1000).toFixed(1)} sn
        </Text>
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  full: { flex: 1, backgroundColor: '#000' },
  top: { position: 'absolute', top: 48, left: 0, right: 0, alignItems: 'center' },
  name: { color: '#fff', fontSize: 20, fontWeight: '800', textShadowColor: '#000', textShadowRadius: 6 },
  sub: { color: C.lime, fontSize: 14, fontWeight: '700', marginTop: 2 },
  err: { position: 'absolute', top: 150, left: 20, right: 20, color: C.danger, textAlign: 'center' },
  bottom: { position: 'absolute', bottom: 36, left: 24, right: 24, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  shutterOuter: { width: 82, height: 82, borderRadius: 41, borderWidth: 4, borderColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  shutter: { width: 64, height: 64, borderRadius: 32, backgroundColor: C.danger },
  shutterRec: { width: 34, height: 34, borderRadius: 6 },
});
