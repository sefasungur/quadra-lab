import { LinearGradient } from 'expo-linear-gradient';
import { Stack } from 'expo-router';
import React from 'react';
import { Text, View } from 'react-native';

import { Glass } from '../components/kit';
import { Button, Screen } from '../components/ui';
import { useApp } from '../lib/app-state';
import { C } from '../lib/theme';

export default function Profile() {
  const { me, demo, apiUrl, signOut } = useApp();
  const initials = (me?.name ?? '?').split(' ').map((x) => x[0]).slice(0, 2).join('');
  const rows: [string, string][] = [
    ['Kulüp', me?.organization.name ?? ''],
    ['Rol', me?.role === 'admin' ? 'Kulüp yöneticisi' : 'Antrenör'],
    ['Sunucu', demo ? 'Demo verisi' : apiUrl],
    ['FutbolOkulu.org', 'Bağlı değil'],
    ['Sürüm', '0.1 · CMJ pilotu'],
  ];
  return (
    <Screen>
      <Stack.Screen options={{ title: 'Profil' }} />
      <View style={{ alignItems: 'center', gap: 10, marginVertical: 10 }}>
        <LinearGradient colors={[C.lime, C.cyan]} style={{ width: 92, height: 92, borderRadius: 46, padding: 3 }}>
          <View style={{ flex: 1, borderRadius: 43, backgroundColor: C.surface2, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ color: C.text, fontSize: 30, fontWeight: '900' }}>{initials}</Text>
          </View>
        </LinearGradient>
        <Text style={{ color: C.text, fontSize: 22, fontWeight: '800' }}>{me?.name}</Text>
      </View>
      <Glass style={{ gap: 0, paddingVertical: 4 }}>
        {rows.map(([k, v], i) => (
          <View key={k} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 13, borderTopWidth: i ? 1 : 0, borderColor: C.lineSoft }}>
            <Text style={{ color: C.muted }}>{k}</Text>
            <Text style={{ color: C.text, fontWeight: '600', maxWidth: '60%' }} numberOfLines={1}>{v}</Text>
          </View>
        ))}
      </Glass>
      <Button title="Çıkış yap" kind="danger" onPress={signOut} />
    </Screen>
  );
}
