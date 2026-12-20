import React from 'react';
import { Text, View } from 'react-native';

import { C } from '../lib/theme';

/** Kayıt sırasında kalan süre çubuğu; dolunca kayıt kendiliğinden biter. */
export function AutoStopBar({ elapsedMs, seconds, recording }: { elapsedMs: number; seconds: number; recording: boolean }) {
  const left = Math.max(0, seconds - elapsedMs / 1000);
  const frac = Math.min(1, elapsedMs / (seconds * 1000));
  return (
    <View style={{ position: 'absolute', left: 40, right: 40, top: 104, gap: 6 }}>
      <Text style={{ color: recording ? C.lime : 'rgba(255,255,255,0.8)', textAlign: 'center', fontWeight: '800', fontSize: 13 }}>
        {recording ? `Otomatik bitiyor · ${left.toFixed(1)} sn` : `Kayda bas, ${seconds} sn sonra kendisi biter`}
      </Text>
      <View style={{ height: 5, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.15)', overflow: 'hidden' }}>
        <View style={{ height: 5, width: `${(recording ? frac : 0) * 100}%`, backgroundColor: C.lime }} />
      </View>
    </View>
  );
}
