import { LinearGradient } from 'expo-linear-gradient';
import { Stack, useRouter } from 'expo-router';
import React from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { Aura, Glass } from '../components/kit';
import { ClubLogo } from '../components/ClubLogo';
import { Icon } from '../components/Icon';
import { Button } from '../components/ui';
import { useApp } from '../lib/app-state';
import { C, glow, alpha } from '../lib/theme';
import { ThemeMode, useThemeMode } from '../lib/themeMode';

export default function Profile() {
  const { me, demo, apiUrl, signOut } = useApp();
  const { mode, setMode } = useThemeMode();
  const router = useRouter();
  const initials = (me?.name ?? '?').split(' ').map((x) => x[0]).slice(0, 2).join('');
  const admin = me?.role === 'admin';
  const rows: [string, string][] = [
    ['E-posta', me?.email ?? '–'],
    ['Telefon', me?.phone || '–'],
    ['Rol', admin ? 'Kulüp yöneticisi' : 'Antrenör'],
    ['Sunucu', demo ? 'Demo verisi' : apiUrl],
    ['FutbolOkulu.org', 'Bağlı değil'],
    ['Sürüm', '0.2 · CMJ pilotu'],
  ];
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Stack.Screen options={{ title: 'Profil', headerTransparent: true, headerTitle: '', headerStyle: { backgroundColor: alpha(C.bg, 0.7) } }} />
      <Aura />
      <ScrollView contentContainerStyle={{ padding: 18, paddingTop: 96, gap: 14, paddingBottom: 40 }}>
        <View style={{ alignItems: 'center', gap: 8 }}>
          <View style={[{ borderRadius: 52 }, glow(C.lime, 24, 0.35)]}>
            <LinearGradient colors={[C.lime, C.cyan]} style={{ width: 104, height: 104, borderRadius: 52, padding: 3 }}>
              <View style={{ flex: 1, borderRadius: 49, backgroundColor: C.surface2, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ color: C.text, fontSize: 34, fontWeight: '900' }}>{initials}</Text>
              </View>
            </LinearGradient>
          </View>
          <Text style={{ color: C.text, fontSize: 24, fontWeight: '900', letterSpacing: -0.4, marginTop: 6 }}>{me?.name}</Text>
          {me?.title ? <Text style={{ color: C.lime, fontWeight: '700' }}>{me.title}</Text> : null}
          <Pressable onPress={() => router.push('/profile-edit')}
            style={{ marginTop: 6, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 16, height: 38, borderRadius: 19, backgroundColor: C.glass, borderWidth: 1, borderColor: C.lineSoft }}>
            <Icon name="edit" size={16} color={C.text} />
            <Text style={{ color: C.text, fontWeight: '700' }}>Profili düzenle</Text>
          </Pressable>
        </View>

        <Glass onPress={admin ? () => router.push('/profile-edit') : undefined} style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <ClubLogo size={60} />
          <View style={{ flex: 1 }}>
            <Text style={{ color: C.muted, fontSize: 12, fontWeight: '700', letterSpacing: 0.6 }}>KULÜP</Text>
            <Text style={{ color: C.text, fontSize: 18, fontWeight: '800' }} numberOfLines={1}>{me?.organization.name}</Text>
            <Text style={{ color: C.muted, fontSize: 13 }}>{me?.organization.city || 'Şehir eklenmedi'}</Text>
          </View>
          {admin && !me?.organization.logo_url ? (
            <View style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: 10, backgroundColor: C.limeSoft }}>
              <Text style={{ color: C.lime, fontWeight: '800', fontSize: 12 }}>Logo ekle</Text>
            </View>
          ) : admin ? <Icon name="chevron" size={18} color={C.muted} /> : null}
        </Glass>

        <Glass style={{ gap: 10 }}>
          <Text style={{ color: C.muted, fontSize: 12, fontWeight: '700', letterSpacing: 0.6 }}>GÖRÜNÜM</Text>
          <View style={{ flexDirection: 'row', backgroundColor: C.surface2, borderRadius: 12, padding: 3 }}>
            {([['system', 'Otomatik'], ['light', 'Aydınlık'], ['dark', 'Karanlık']] as [ThemeMode, string][]).map(([m, label]) => {
              const on = mode === m;
              return (
                <Pressable key={m} onPress={() => setMode(m)} accessibilityRole="button" accessibilityState={{ selected: on }}
                  style={{ flex: 1, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? C.surface : 'transparent',
                    borderWidth: on ? 1 : 0, borderColor: C.lineSoft }}>
                  <Text style={{ color: on ? C.text : C.muted, fontWeight: on ? '800' : '600', fontSize: 13.5 }}>{label}</Text>
                </Pressable>
              );
            })}
          </View>
          <Text style={{ color: C.faint, fontSize: 12 }}>Otomatik, telefonun aydınlık veya karanlık ayarını izler.</Text>
        </Glass>

        <Glass style={{ gap: 0, paddingVertical: 4 }}>
          {rows.map(([k, v], i) => (
            <View key={k} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 13, borderTopWidth: i ? 1 : 0, borderColor: C.lineSoft }}>
              <Text style={{ color: C.muted }}>{k}</Text>
              <Text style={{ color: C.text, fontWeight: '600', maxWidth: '62%' }} numberOfLines={1}>{v}</Text>
            </View>
          ))}
        </Glass>
        <Button title="Çıkış yap" kind="danger" onPress={signOut} />
      </ScrollView>
    </View>
  );
}
