import { LinearGradient } from 'expo-linear-gradient';
import React, { useState } from 'react';
import { Text, View } from 'react-native';

import { C, glow } from '../lib/theme';
import type { AgeGroupStat } from '../lib/types';

/** Yaş grubu dağılımı: orta %50 bandı, medyan çizgisi ve sporcunun noktası. */
export function AgeBar({ stat, value }: { stat: AgeGroupStat; value: number }) {
  const [w, setW] = useState(0);
  const lo = Math.min(value, stat.p25 ?? stat.median) - 3;
  const hi = Math.max(value, stat.p75 ?? stat.median) + 3;
  const x = (v: number) => ((v - lo) / (hi - lo)) * w;
  const fmt = (v: number) => String(v).replace('.', ',');
  return (
    <View style={{ gap: 10 }}>
      <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ height: 44, justifyContent: 'center' }}>
        <View style={{ height: 8, borderRadius: 4, backgroundColor: C.surface2 }} />
        {w > 0 && (
          <>
            {stat.p25 != null && stat.p75 != null && (
              <LinearGradient colors={['rgba(92,225,230,0.25)', 'rgba(92,225,230,0.45)']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}
                style={{ position: 'absolute', left: x(stat.p25), width: Math.max(4, x(stat.p75) - x(stat.p25)), height: 8, borderRadius: 4, top: 18 }} />
            )}
            <View style={{ position: 'absolute', left: x(stat.median) - 1, top: 12, width: 2, height: 20, backgroundColor: C.cyan, borderRadius: 1 }} />
            <View style={[{ position: 'absolute', left: x(value) - 9, top: 13, width: 18, height: 18, borderRadius: 9, backgroundColor: C.lime, borderWidth: 3, borderColor: C.bg }, glow(C.lime, 10, 0.6)]} />
          </>
        )}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Legend color={C.lime} label={`Sporcu ${fmt(value)} cm`} />
        <Legend color={C.cyan} label={`Medyan ${fmt(stat.median)} cm`} />
        {stat.p25 != null && stat.p75 != null && <Legend color="rgba(92,225,230,0.45)" label={`Orta %50 ${fmt(stat.p25)}–${fmt(stat.p75)}`} />}
      </View>
    </View>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color }} />
      <Text style={{ color: C.muted, fontSize: 11.5 }}>{label}</Text>
    </View>
  );
}
