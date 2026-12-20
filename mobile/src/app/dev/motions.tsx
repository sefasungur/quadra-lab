import React from 'react';
import { ScrollView, Text, View } from 'react-native';

import { MOTION_NAMES, MotionFigure, motionLength } from '../../components/MotionFigure';
import { C } from '../../lib/theme';

/** Geliştirici ekranı: her hareketin anahtar anları. */
export default function Motions() {
  return (
    <ScrollView style={{ backgroundColor: C.bg }} contentContainerStyle={{ padding: 8, gap: 6 }}>
      {MOTION_NAMES.map((m) => (
        <View key={m}>
          <Text style={{ color: C.text, fontSize: 11 }}>{m}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
            {Array.from({ length: 8 }).map((_, i) => (
              <MotionFigure key={i} motion={m} size={44} atMs={(motionLength(m) * i) / 8} />
            ))}
          </View>
        </View>
      ))}
    </ScrollView>
  );
}
