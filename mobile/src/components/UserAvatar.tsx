import React from 'react';
import { Image, Text, View } from 'react-native';

import { useApp } from '../lib/app-state';
import { C } from '../lib/theme';

/** Kullanıcının profil görseli; yoksa adının baş harfleri. */
export function UserAvatar({ size = 36 }: { size?: number }) {
  const { me, avatarSource } = useApp();
  if (avatarSource) {
    return (
      <View style={{ width: size, height: size, borderRadius: size / 2, overflow: 'hidden', backgroundColor: C.surface2 }}>
        <Image source={avatarSource} style={{ width: size, height: size }} resizeMode="cover" />
      </View>
    );
  }
  const initials = (me?.name ?? '?').split(/\s+/).filter(Boolean).map((x) => x[0]).slice(0, 2).join('').toLocaleUpperCase('tr');
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: C.purple, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: size * 0.36 }}>{initials}</Text>
    </View>
  );
}
