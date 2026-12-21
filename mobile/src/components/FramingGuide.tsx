import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { CAM } from '../lib/theme';

/** Kadraj kılavuzu: ayaklar alt bantta, sporcu dikdörtgenin içinde kalmalı. */
export function FramingGuide() {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <View style={g.box} />
      <View style={g.ground} />
      <Text style={g.label}>Yan çekim, telefon sabit · ayaklar bu çizgide</Text>
    </View>
  );
}

const g = StyleSheet.create({
  box: {
    position: 'absolute', left: '22%', right: '22%', top: '25%', bottom: '18%',
    borderWidth: 2, borderColor: 'rgba(212,176,222,0.6)', borderRadius: 16, borderStyle: 'dashed',
  },
  ground: { position: 'absolute', left: '10%', right: '10%', bottom: '24%', height: 3, backgroundColor: CAM.accent, borderRadius: 2 },
  label: { position: 'absolute', bottom: '20%', left: 0, right: 0, textAlign: 'center', color: CAM.accent, fontSize: 13, fontWeight: '700', textShadowColor: '#000', textShadowRadius: 4 },
  side: { position: 'absolute', top: '17%', left: 0, right: 0, textAlign: 'center', color: 'rgba(255,255,255,0.75)', fontSize: 11, letterSpacing: 1.5, fontWeight: '700' },
});
