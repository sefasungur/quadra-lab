import { LinearGradient } from 'expo-linear-gradient';
import { Tabs, useRouter } from 'expo-router';
import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon, IconName } from '../../components/Icon';
import { C, glow, alpha } from '../../lib/theme';

const TABS: Record<string, { label: string; icon: IconName }> = {
  index: { label: 'Testler', icon: 'tests' },
  groups: { label: 'Gruplar', icon: 'groups' },
  athletes: { label: 'Sporcular', icon: 'athletes' },
  sessions: { label: 'Oturumlar', icon: 'sessions' },
};

function TabBar({ state, navigateToTab }: { state: { index: number; routes: { key: string; name: string }[] }; navigateToTab: (k: string) => void }) {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const routes = state.routes.filter((r) => TABS[r.name]);
  const item = (r: { key: string; name: string }) => {
    const on = state.routes[state.index]?.key === r.key;
    const t = TABS[r.name];
    return (
      <Pressable key={r.key} onPress={() => navigateToTab(r.key)} style={{ flex: 1, alignItems: 'center', gap: 3, paddingVertical: 4 }}
        accessibilityRole="tab" accessibilityState={{ selected: on }}>
        <Icon name={t.icon} size={20} color={on ? C.lime : C.muted} strokeWidth={on ? 2.1 : 1.7} />
        <Text style={{ color: on ? C.text : C.muted, fontSize: 11, fontWeight: on ? '800' : '600' }}>{t.label}</Text>
        <View style={{ height: 3, width: 16, borderRadius: 2, backgroundColor: on ? C.lime : 'transparent' }} />
      </Pressable>
    );
  };
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingBottom: Math.max(insets.bottom, 10), paddingHorizontal: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: alpha(C.surface, 0.96), borderRadius: 22, borderWidth: 1, borderColor: C.lineSoft, paddingHorizontal: 4, height: 62, ...glow('#000', 24, C.scheme === 'dark' ? 0.6 : 0.12) }}>
        {routes.slice(0, 2).map(item)}
        <View style={{ width: 72, alignItems: 'center' }}>
          <Pressable onPress={() => router.push('/test/cmj')} accessibilityLabel="Hızlı CMJ testi"
            style={({ pressed }) => [{ marginTop: -30, borderRadius: 28, ...glow(C.lime, 14, C.scheme === 'dark' ? 0.5 : 0.25) }, pressed && { transform: [{ scale: 0.95 }] }]}>
            <LinearGradient colors={[C.lime, C.lime]} style={{ width: 54, height: 54, borderRadius: 27, alignItems: 'center', justifyContent: 'center', borderWidth: 4, borderColor: C.bg }}>
              <Icon name="bolt" size={26} color={C.limeInk} strokeWidth={2.2} />
            </LinearGradient>
          </Pressable>
          <Text style={{ color: C.muted, fontSize: 11, fontWeight: '600', marginTop: 3 }}>Hızlı test</Text>
        </View>
        {routes.slice(2).map(item)}
      </View>
    </View>
  );
}

export default function TabsLayout() {
  return (
    <Tabs screenOptions={{ headerShown: false }} tabBar={(p: any) => <TabBar state={p.state} navigateToTab={p.navigateToTab ?? ((k: string) => p.navigation?.navigate(p.state.routes.find((r: any) => r.key === k)?.name))} />}>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="groups" />
      <Tabs.Screen name="athletes" />
      <Tabs.Screen name="sessions" />
    </Tabs>
  );
}
