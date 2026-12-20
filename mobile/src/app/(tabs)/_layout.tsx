import { LinearGradient } from 'expo-linear-gradient';
import { Tabs, useRouter } from 'expo-router';
import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon, IconName } from '../../components/Icon';
import { C, glow } from '../../lib/theme';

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
      <Pressable key={r.key} onPress={() => navigateToTab(r.key)} style={{ flex: 1, alignItems: 'center', gap: 4, paddingVertical: 6 }}
        accessibilityRole="tab" accessibilityState={{ selected: on }}>
        <Icon name={t.icon} size={22} color={on ? C.lime : C.muted} strokeWidth={on ? 2.1 : 1.7} />
        <Text style={{ color: on ? C.text : C.muted, fontSize: 11, fontWeight: on ? '800' : '600' }}>{t.label}</Text>
        <View style={{ height: 3, width: 16, borderRadius: 2, backgroundColor: on ? C.lime : 'transparent' }} />
      </Pressable>
    );
  };
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingBottom: Math.max(insets.bottom, 10), paddingHorizontal: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(13,20,34,0.96)', borderRadius: 26, borderWidth: 1, borderColor: C.lineSoft, paddingHorizontal: 6, height: 70, ...glow('#000', 24, 0.6) }}>
        {routes.slice(0, 2).map(item)}
        <View style={{ width: 72, alignItems: 'center' }}>
          <Pressable onPress={() => router.push('/test/cmj')} accessibilityLabel="Hızlı CMJ testi"
            style={({ pressed }) => [{ marginTop: -34, borderRadius: 32, ...glow(C.lime, 18, 0.55) }, pressed && { transform: [{ scale: 0.95 }] }]}>
            <LinearGradient colors={[C.lime, '#9BE81F']} style={{ width: 62, height: 62, borderRadius: 31, alignItems: 'center', justifyContent: 'center', borderWidth: 4, borderColor: C.bg }}>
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
