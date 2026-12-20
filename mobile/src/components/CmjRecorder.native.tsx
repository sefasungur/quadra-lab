import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  Camera, CommonResolutions, type Recorder, useCameraPermission, useVideoOutput,
} from 'react-native-vision-camera';

import { C } from '../lib/theme';
import type { CmjRecorderProps } from './CmjRecorder.types';
import { AutoStopBar } from './AutoStop';
import { FramingGuide } from './FramingGuide';
import { Button } from './ui';

/** CMJ çekimi: arka kamera, sesiz, mümkün olan en yüksek kare hızı (240 → 120 → 60). */
export function CmjRecorder({ athleteName, attemptNo, maxSeconds, autoStopSeconds, preferredFps, onRecorded, onCancel }: CmjRecorderProps) {
  const { hasPermission, requestPermission } = useCameraPermission();
  const video = useVideoOutput({ targetResolution: CommonResolutions.HD_16_9, enableAudio: false, fileType: 'mp4' });
  const [fps, setFps] = useState<number | null>(null);
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const recorder = useRef<Recorder | null>(null);
  const startedAt = useRef(0);

  useEffect(() => {
    if (!hasPermission) requestPermission();
  }, [hasPermission, requestPermission]);

  useEffect(() => {
    if (!recording) return;
    const t = setInterval(() => setElapsed(Date.now() - startedAt.current), 100);
    // Otomatik bitiş: antrenör yalnız başlatır, kayıt süre dolunca kendisi durur
    const auto = setTimeout(() => { recorder.current?.stopRecording().catch(() => {}); }, autoStopSeconds * 1000);
    return () => { clearInterval(t); clearTimeout(auto); };
  }, [recording, autoStopSeconds]);

  async function start() {
    setError(null);
    try {
      const r = await video.createRecorder({ maxDuration: Math.max(maxSeconds, autoStopSeconds + 1) });
      recorder.current = r;
      startedAt.current = Date.now();
      setElapsed(0);
      await r.startRecording(
        (filePath) => {
          setRecording(false);
          onRecorded({ uri: filePath, fps, durationMs: Date.now() - startedAt.current });
        },
        (e) => {
          setRecording(false);
          setError(`Kayıt hatası: ${e.message}`);
        },
      );
      setRecording(true);
    } catch (e: any) {
      setError(`Kayıt başlatılamadı: ${e?.message ?? e}`);
    }
  }

  async function stop() {
    try {
      await recorder.current?.stopRecording();
    } catch (e: any) {
      setError(String(e?.message ?? e));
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
        outputs={[video]}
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
      <AutoStopBar elapsedMs={elapsed} seconds={autoStopSeconds} recording={recording} />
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
  err: { position: 'absolute', top: 110, left: 20, right: 20, color: C.danger, textAlign: 'center' },
  bottom: { position: 'absolute', bottom: 36, left: 24, right: 24, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  shutterOuter: { width: 82, height: 82, borderRadius: 41, borderWidth: 4, borderColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  shutter: { width: 64, height: 64, borderRadius: 32, backgroundColor: C.danger },
  shutterRec: { width: 34, height: 34, borderRadius: 6 },
});
