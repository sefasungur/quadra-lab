import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Linking, PermissionsAndroid, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import {
  Camera, CommonResolutions, type Recorder, useFrameOutput, useVideoOutput, VisionCamera,
} from 'react-native-vision-camera';
import { scheduleOnRN } from 'react-native-worklets';

import { DetectorPhase, LandingDetector } from '../lib/landingDetector';
import { CAM } from '../lib/theme';
import { DetectorStatus } from './AutoStop';
import type { CmjRecorderProps } from './CmjRecorder.types';
import { FramingGuide } from './FramingGuide';

type CamPermission = 'checking' | 'granted' | 'ask' | 'blocked';

/** Kamera izni. Android'de sistemin kendi izin API'si kullanılır: izin verildikten hemen sonra
 *  okunan durum bazı cihazlarda eski kalıyordu ve ekran izin sayfasında takılıyordu. Kullanıcı
 *  "bir daha sorma" dediyse Ayarlar'a yönlendirilir; Ayarlar'dan dönünce durum yeniden okunur. */
function useCamPermission() {
  const [state, setState] = useState<CamPermission>('checking');
  const asking = useRef(false);

  const check = useCallback(async (): Promise<CamPermission> => {
    if (Platform.OS === 'android') {
      return (await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.CAMERA)) ? 'granted' : 'ask';
    }
    const st = VisionCamera.cameraPermissionStatus;
    return st === 'authorized' ? 'granted' : st === 'not-determined' ? 'ask' : 'blocked';
  }, []);

  const request = useCallback(async () => {
    if (asking.current) return;
    asking.current = true;
    try {
      if (Platform.OS === 'android') {
        const r = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.CAMERA);
        setState(r === PermissionsAndroid.RESULTS.GRANTED ? 'granted'
          : r === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN ? 'blocked' : 'ask');
      } else {
        const ok = await VisionCamera.requestCameraPermission();
        setState(ok ? 'granted' : await check());
      }
    } catch {
      setState(await check());
    } finally {
      asking.current = false;
    }
  }, [check]);

  useEffect(() => {
    let alive = true;
    check().then((st) => {
      if (!alive) return;
      setState(st);
      if (st === 'ask') request(); // ilk açılışta izni doğrudan sor
    });
    const sub = AppState.addEventListener('change', (a) => {
      if (a !== 'active' || asking.current) return;
      // Android "ask" ile "kalıcı reddedildi"yi ayırt edemez: Ayarlar'dan izinsiz dönülürse "blocked" kalır
      check().then((st) => alive && setState((cur) => (cur === 'blocked' && st === 'ask' ? cur : st)));
    });
    return () => { alive = false; sub.remove(); };
  }, [check, request]);

  return { state, request };
}

/** CMJ çekimi: arka kamera, sesiz, en yüksek kare hızı (240 → 120 → 60).
 *  Antrenör kaydı başlatır; telefon inişi algılayıp ~0,7 sn sonra kaydı kendisi bitirir.
 *  Algılama olmazsa güvenlik süresi (maxSeconds) dolunca biter. */
export function CmjRecorder({ athleteName, attemptNo, maxSeconds, preferredFps, onRecorded, onCancel }: CmjRecorderProps) {
  const perm = useCamPermission();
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

  if (perm.state !== 'granted') {
    const blocked = perm.state === 'blocked';
    return (
      <View style={[st.full, st.permWrap]}>
        <View style={st.permCard}>
          <Text style={st.permTitle}>Kamera izni gerekli</Text>
          <Text style={st.permBody}>
            {perm.state === 'checking'
              ? 'Kamera izni kontrol ediliyor…'
              : blocked
                ? 'Kamera izni kapalı. Ayarlar > İzinler > Kamera bölümünden izin verip uygulamaya geri dön.'
                : 'Sıçramayı kaydetmek için kameraya izin ver. Ses kaydedilmez, video yalnız analiz için kulübünün sunucusuna gider.'}
          </Text>
          {perm.state !== 'checking' && (
            <Pressable
              onPress={blocked ? () => Linking.openSettings() : perm.request}
              style={({ pressed }) => [st.permBtn, pressed && { opacity: 0.85 }]}
              accessibilityRole="button"
            >
              <Text style={st.permBtnText}>{blocked ? 'Ayarları aç' : 'İzin ver'}</Text>
            </Pressable>
          )}
          <Pressable onPress={onCancel} style={({ pressed }) => [st.permGhost, pressed && { opacity: 0.7 }]} accessibilityRole="button">
            <Text style={st.permGhostText}>Vazgeç</Text>
          </Pressable>
        </View>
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
          <Text style={{ color: CAM.text, fontSize: 16, fontWeight: '600' }}>Vazgeç</Text>
        </Pressable>
        <Pressable onPress={recording ? stop : start} style={st.shutterOuter} testID="shutter">
          <View style={[st.shutter, recording && st.shutterRec]} />
        </Pressable>
        <Text style={{ width: 80, textAlign: 'right', color: recording ? CAM.danger : CAM.muted, fontVariant: ['tabular-nums'], fontSize: 16 }}>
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
  sub: { color: CAM.accent, fontSize: 14, fontWeight: '700', marginTop: 2, textShadowColor: '#000', textShadowRadius: 4 },
  err: { position: 'absolute', top: 150, left: 20, right: 20, color: CAM.danger, textAlign: 'center', fontWeight: '600' },
  bottom: { position: 'absolute', bottom: 36, left: 24, right: 24, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  shutterOuter: { width: 82, height: 82, borderRadius: 41, borderWidth: 4, borderColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  shutter: { width: 64, height: 64, borderRadius: 32, backgroundColor: '#E5484D' },
  shutterRec: { width: 34, height: 34, borderRadius: 6 },
  permWrap: { alignItems: 'center', justifyContent: 'center', padding: 24 },
  permCard: { alignSelf: 'stretch', backgroundColor: CAM.panel, borderColor: CAM.line, borderWidth: 1, borderRadius: 20, padding: 24, gap: 14 },
  permTitle: { color: CAM.text, fontSize: 20, fontWeight: '800', textAlign: 'center' },
  permBody: { color: CAM.muted, fontSize: 15, lineHeight: 22, textAlign: 'center' },
  permBtn: { backgroundColor: CAM.accent, borderRadius: 14, paddingVertical: 15, alignItems: 'center', marginTop: 6 },
  permBtnText: { color: CAM.accentInk, fontSize: 16, fontWeight: '800' },
  permGhost: { borderRadius: 14, paddingVertical: 13, alignItems: 'center', borderWidth: 1, borderColor: CAM.line },
  permGhostText: { color: CAM.text, fontSize: 16, fontWeight: '600' },
});
