import { LinearGradient } from 'expo-linear-gradient';
import React from 'react';
import { Image, Text, View } from 'react-native';

import { useApp } from '../lib/app-state';
import { C, alpha } from '../lib/theme';

/** Kulüp logosu; yoksa kulüp adının baş harfleriyle şık bir rozet. */
export function ClubLogo({ size = 40, radius }: { size?: number; radius?: number }) {
  const { me, logoSource } = useApp();
  const r = radius ?? size * 0.28;
  if (logoSource) {
    return (
      <View style={{ width: size, height: size, borderRadius: r, backgroundColor: '#fff', overflow: 'hidden', borderWidth: 1, borderColor: C.lineSoft }}>
        <Image source={logoSource} style={{ width: size, height: size }} resizeMode="contain" />
      </View>
    );
  }
  const name = me?.organization.name ?? '';
  const ini = name.split(/\s+/).filter((w) => w.length > 2 || /^[A-ZÇĞİÖŞÜ]/.test(w)).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
  return (
    <LinearGradient colors={[C.purple, '#3B1350']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
      style={{ width: size, height: size, borderRadius: r, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: alpha(C.purpleSoft, 0.4) }}>
      <Text style={{ color: '#fff', fontWeight: '900', fontSize: size * 0.36, letterSpacing: 0.5 }}>{ini || 'Q'}</Text>
    </LinearGradient>
  );
}
