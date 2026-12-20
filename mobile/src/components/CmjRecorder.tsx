/* Web önizlemesi: gerçek kamera yerine canlandırılmış bir vizör gösterir. Android'de
   CmjRecorder.native.tsx kullanılır. */
import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { C } from '../lib/theme';
import type { CmjRecorderProps } from './CmjRecorder.types';
import type { DetectorPhase } from '../lib/landingDetector';
import { DetectorStatus } from './AutoStop';
import { FramingGuide } from './FramingGuide';
import { MotionFigure } from './MotionFigure';

export function CmjRecorder({ athleteName, attemptNo, maxSeconds, onRecorded, onCancel }: CmjRecorderProps) {
  const [recording, setRecording] = useState(false);
  const [phase, setPhase] = useState<DetectorPhase>('calibrating');
  const [elapsed, setElapsed] = useState(0);
  const startedAt = useRef(0);

  useEffect(() => {
    if (!recording) return;
    const t = setInterval(() => setElapsed(Date.now() - startedAt.current), 100);

    // Önizleme: telefondaki iniş algılamanın aşamalarını animasyonla eşzamanlı canlandır
    setPhase('calibrating');
    const timers = [
      setTimeout(() => setPhase('ready'), 500),
      setTimeout(() => setPhase('moving'), 950),
      setTimeout(() => setPhase('settling'), 1780),
      setTimeout(() => {
        setPhase('done');
        setRecording(false);
        onRecorded({ uri: `demo://clip-${Date.now()}.mp4`, fps: 240, durationMs: Date.now() - startedAt.current });
      }, 2480),
    ];
    return () => { clearInterval(t); timers.forEach(clearTimeout); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recording]);


  return (
    <View style={st.full}>
      <View style={st.scene}>
        <View style={st.floor} />
        <View style={st.athlete}>
          <MotionFigure motion="cmj" size={300} playing={recording} showGround={false} accent={C.lime} />
        </View>
      </View>
      <FramingGuide />
      <DetectorStatus phase={phase} recording={recording} elapsedMs={elapsed} safetySeconds={maxSeconds} />
      <View style={st.top}>
        <Text style={st.name}>{athleteName}</Text>
        <Text style={st.sub}>Deneme {attemptNo} · 240 fps (önizleme)</Text>
      </View>
      <View style={st.bottom}>
        <Pressable onPress={onCancel} disabled={recording} style={{ width: 80, opacity: recording ? 0.3 : 1 }}>
          <Text style={{ color: C.text, fontSize: 16 }}>Vazgeç</Text>
        </Pressable>
        <Pressable
          onPress={() => {
            if (!recording) {
              startedAt.current = Date.now();
              setElapsed(0);
              setRecording(true);
            } else {
              setRecording(false);
              onRecorded({ uri: `demo://clip-${Date.now()}.mp4`, fps: 240, durationMs: Date.now() - startedAt.current });
            }
          }}
          style={st.shutterOuter}
          testID="shutter"
        >
          <View style={[st.shutter, recording && st.shutterRec]} />
        </Pressable>
        <Text style={{ width: 80, textAlign: 'right', color: recording ? C.danger : C.muted, fontSize: 16 }}>
          {(elapsed / 1000).toFixed(1)} sn
        </Text>
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  full: { flex: 1, backgroundColor: '#05080F', minHeight: 560 },
  scene: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  floor: { position: 'absolute', left: 0, right: 0, bottom: 0, height: '24%', backgroundColor: '#0F1A10' },
  athlete: { position: 'absolute', left: 0, right: 0, bottom: '24%', marginBottom: -26, alignItems: 'center' },
  head: { width: 30, height: 30, borderRadius: 15, backgroundColor: '#5D6B85' },
  body: { width: 26, height: 80, borderRadius: 10, backgroundColor: '#4A5670', marginTop: 4 },
  leg: { width: 10, height: 86, borderRadius: 5, backgroundColor: '#4A5670', marginTop: 2 },
  top: { position: 'absolute', top: 28, left: 0, right: 0, alignItems: 'center' },
  name: { color: '#fff', fontSize: 20, fontWeight: '800' },
  sub: { color: C.lime, fontSize: 14, fontWeight: '700', marginTop: 2 },
  bottom: { position: 'absolute', bottom: 28, left: 24, right: 24, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  shutterOuter: { width: 82, height: 82, borderRadius: 41, borderWidth: 4, borderColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  shutter: { width: 64, height: 64, borderRadius: 32, backgroundColor: C.danger },
  shutterRec: { width: 34, height: 34, borderRadius: 6 },
});
