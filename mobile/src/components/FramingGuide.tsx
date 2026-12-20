import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { C } from '../lib/theme';

/** Kadraj kılavuzu: ayaklar alt bantta, sporcu dikdörtgenin içinde kalmalı. */
export function FramingGuide() {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <View style={g.box} />
      <View style={g.ground} />
      <Text style={g.label}>Ayaklar bu çizgide · iniş de burada</Text>
      <Text style={g.side}>YAN ÇEKİM · TELEFON SABİT</Text>
    </View>
  );
}

const g = StyleSheet.create({
  box: {
    position: 'absolute', left: '22%', right: '22%', top: '16%', bottom: '18%',
    borderWidth: 2, borderColor: 'rgba(198,255,61,0.55)', borderRadius: 16, borderStyle: 'dashed',
  },
  ground: { position: 'absolute', left: '10%', right: '10%', bottom: '24%', height: 3, backgroundColor: C.lime, borderRadius: 2 },
  label: { position: 'absolute', bottom: '20%', left: 0, right: 0, textAlign: 'center', color: C.lime, fontSize: 13, fontWeight: '700' },
  side: { position: 'absolute', top: '12%', left: 0, right: 0, textAlign: 'center', color: 'rgba(255,255,255,0.75)', fontSize: 11, letterSpacing: 1.5, fontWeight: '700' },
});
