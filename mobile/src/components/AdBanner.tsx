/* Web önizlemesi: reklamın yerini gösteren yer tutucu (yalnız ücretsiz sürümde). */
import { useRouter } from 'expo-router';
import React from 'react';
import { Pressable, Text, View } from 'react-native';

import { C } from '../lib/theme';
import { usePlan } from '../lib/plan';

export function AdBanner() {
  const { showAds } = usePlan();
  const router = useRouter();
  if (!showAds) return null;
  return (
    <View style={{ gap: 4 }}>
      <View style={{ height: 56, borderRadius: 12, borderWidth: 1, borderStyle: 'dashed', borderColor: C.line, backgroundColor: C.surface2,
        alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ color: C.faint, fontSize: 12, fontWeight: '700' }}>REKLAM ALANI · 320×50</Text>
      </View>
      <Pressable onPress={() => router.push('/pro')}>
        <Text style={{ color: C.muted, fontSize: 11.5, textAlign: 'right' }}>Reklamları kaldır · <Text style={{ color: C.purpleSoft, fontWeight: '800' }}>Pro</Text></Text>
      </Pressable>
    </View>
  );
}
