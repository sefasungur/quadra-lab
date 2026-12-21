import React from 'react';
import { Text, View } from 'react-native';

import type { DetectorPhase } from '../lib/landingDetector';
import { CAM } from '../lib/theme';

const STEPS: { key: DetectorPhase[]; label: string }[] = [
  { key: ['calibrating', 'ready'], label: 'Bekliyor' },
  { key: ['moving'], label: 'Sıçrama' },
  { key: ['settling', 'done'], label: 'İniş' },
];

/** Kayıt sırasında iniş algılama durumu. İnişten sonra sporcu sabitlenince kayıt kendisi biter. */
export function DetectorStatus({ phase, recording, elapsedMs, safetySeconds }: {
  phase: DetectorPhase; recording: boolean; elapsedMs: number; safetySeconds: number;
}) {
  const idx = STEPS.findIndex((s) => s.key.includes(phase));
  const msg = !recording
    ? 'Kayda bas. Telefon inişi algılayıp kaydı kendisi bitirir.'
    : phase === 'calibrating' ? 'Sahne ölçülüyor, sporcu sabit dursun…'
    : phase === 'ready' ? 'Hazır, sporcu sıçrayabilir'
    : phase === 'moving' ? 'Hareket algılandı'
    : phase === 'settling' ? 'İniş algılandı, bitiriliyor…'
    : 'Tamam';
  return (
    <View style={{ position: 'absolute', left: 32, right: 32, top: 104, gap: 8, alignItems: 'center' }}>
      <View style={{ flexDirection: 'row', gap: 6, alignSelf: 'stretch' }}>
        {STEPS.map((s, i) => {
          const on = recording && i <= idx;
          return (
            <View key={s.label} style={{ flex: 1, gap: 4 }}>
              <View style={{ height: 5, borderRadius: 3, backgroundColor: on ? CAM.accent : 'rgba(255,255,255,0.18)' }} />
              <Text style={{ color: on ? CAM.accent : 'rgba(255,255,255,0.6)', fontSize: 11, fontWeight: '800', textAlign: 'center' }}>{s.label}</Text>
            </View>
          );
        })}
      </View>
      <Text style={{ color: '#fff', fontWeight: '700', fontSize: 13, textAlign: 'center', textShadowColor: '#000', textShadowRadius: 4 }}>{msg}</Text>
      {recording && elapsedMs > (safetySeconds - 3) * 1000 && (
        <Text style={{ color: CAM.warn, fontSize: 12 }}>İniş görülmezse {Math.max(0, safetySeconds - elapsedMs / 1000).toFixed(0)} sn içinde durur</Text>
      )}
    </View>
  );
}
