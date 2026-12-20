/* Yeni görsel dil: cam kartlar, ışıltılı vurgu, arama ve filtre çipleri, üst başlık. */
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import React from 'react';
import { Pressable, ScrollView, StyleProp, Text, TextInput, View, ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useApp } from '../lib/app-state';
import { C, glow, alpha } from '../lib/theme';
import { ClubLogo } from './ClubLogo';
import { Icon } from './Icon';

export function TopBar({ title, subtitle }: { title: string; subtitle?: string }) {
  const { me } = useApp();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const initials = (me?.name ?? '?').split(' ').map((x) => x[0]).slice(0, 2).join('');
  return (
    <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 16, paddingBottom: 8, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <Pressable onPress={() => router.push('/profile')} style={{ borderRadius: 22 }}>
        <LinearGradient colors={[C.lime, C.cyan]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ width: 38, height: 38, borderRadius: 19, padding: 2 }}>
          <View style={{ flex: 1, borderRadius: 17, backgroundColor: C.surface2, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ color: C.text, fontWeight: '800', fontSize: 13 }}>{initials}</Text>
          </View>
        </LinearGradient>
      </Pressable>
      <View style={{ flex: 1 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <ClubLogo size={16} radius={4} />
          <Text style={{ color: C.muted, fontSize: 12.5, flexShrink: 1 }} numberOfLines={1}>{subtitle ?? me?.organization.name}</Text>
        </View>
        <Text style={{ color: C.text, fontSize: 19, fontWeight: '800', letterSpacing: -0.3 }} numberOfLines={1}>{title}</Text>
      </View>
      <Pressable onPress={() => router.push('/profile')} style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: C.glass, borderWidth: 1, borderColor: C.lineSoft, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name="bell" size={18} color={C.text} />
        <View style={{ position: 'absolute', top: 9, right: 10, width: 7, height: 7, borderRadius: 4, backgroundColor: C.lime }} />
      </Pressable>
    </View>
  );
}

export function Glass({ children, style, onPress, active }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void; active?: boolean }) {
  const base: StyleProp<ViewStyle> = [{
    backgroundColor: C.surface, borderRadius: 18, borderWidth: 1, borderColor: active ? alpha(C.lime, 0.55) : C.lineSoft,
    padding: 14, overflow: 'hidden',
  }, active ? glow(C.lime, 16, 0.25) : null, style];
  if (!onPress) return <View style={base}>{children}</View>;
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [base, pressed && { transform: [{ scale: 0.985 }], opacity: 0.92 }]}>
      {children}
    </Pressable>
  );
}

export function SearchBar({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: C.surface, borderRadius: 16, borderWidth: 1, borderColor: C.lineSoft, paddingHorizontal: 12, height: 42 }}>
      <Icon name="search" size={17} color={C.muted} />
      <TextInput value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor={C.faint}
        style={{ flex: 1, color: C.text, fontSize: 15, height: 40 }} autoCorrect={false} />
      {value ? <Text onPress={() => onChange('')} style={{ color: C.muted, fontSize: 18, paddingHorizontal: 4 }}>×</Text> : null}
    </View>
  );
}

export function Chips<T extends string>({ items, value, onChange, counts }: { items: T[]; value: T; onChange: (v: T) => void; counts?: Partial<Record<T, number>> }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingRight: 18 }} style={{ marginHorizontal: -16, paddingLeft: 16, flexGrow: 0 }}>
      {items.map((it) => {
        const on = it === value;
        return (
          <Pressable key={it} onPress={() => onChange(it)}
            style={{ paddingHorizontal: 12, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6,
              backgroundColor: on ? C.lime : C.glass, borderWidth: 1, borderColor: on ? C.lime : C.lineSoft }}>
            <Text style={{ color: on ? C.limeInk : C.text, fontWeight: '700', fontSize: 13 }}>{it}</Text>
            {counts?.[it] != null && <Text style={{ color: on ? C.limeInk : C.muted, fontSize: 12, fontWeight: '700', opacity: 0.8 }}>{counts[it]}</Text>}
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

export function SectionTitle({ children, action, onAction }: { children: React.ReactNode; action?: string; onAction?: () => void }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 6 }}>
      <Text style={{ color: C.text, fontSize: 16, fontWeight: '800' }}>{children}</Text>
      {action ? <Text onPress={onAction} style={{ color: C.lime, fontWeight: '700', fontSize: 13.5 }}>{action}</Text> : null}
    </View>
  );
}

export function Metric({ value, unit, label, color = C.text, size = 26 }: { value: string | number; unit?: string; label: string; color?: string; size?: number }) {
  return (
    <View style={{ gap: 2 }}>
      <Text style={{ color, fontSize: size, fontWeight: '800', fontVariant: ['tabular-nums'], letterSpacing: -0.5 }}>
        {value}{unit ? <Text style={{ fontSize: size * 0.5, color: C.muted, fontWeight: '700' }}> {unit}</Text> : null}
      </Text>
      <Text style={{ color: C.muted, fontSize: 12 }}>{label}</Text>
    </View>
  );
}

export function Delta({ value, unit = 'cm' }: { value: number | null | undefined; unit?: string }) {
  if (value == null) return <Text style={{ color: C.faint, fontSize: 12.5 }}>–</Text>;
  const up = value >= 0;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 7, paddingVertical: 2, borderRadius: 8, backgroundColor: up ? C.limeSoft : alpha(C.danger, 0.12) }}>
      <Text style={{ color: up ? C.lime : C.danger, fontSize: 12, fontWeight: '800' }}>{up ? '▲' : '▼'} {Math.abs(value).toFixed(1).replace('.', ',')} {unit}</Text>
    </View>
  );
}

export function TabScroll({ children }: { children: React.ReactNode }) {
  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 120, gap: 12 }} keyboardShouldPersistTaps="handled">
      {children}
    </ScrollView>
  );
}

/** Arka plan ışığı: üstte çok hafif bir renk geçişi; içeriğin önüne geçmez. */
export function Aura() {
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 320 }}>
      <LinearGradient colors={[alpha(C.cyan, C.auraB), alpha(C.cyan, 0)]} start={{ x: 0.1, y: 0 }} end={{ x: 0.1, y: 1 }}
        style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 320 }} />
      <LinearGradient colors={[alpha(C.lime, C.auraB), alpha(C.lime, 0)]} start={{ x: 0.9, y: 0 }} end={{ x: 0.9, y: 1 }}
        style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 200 }} />
    </View>
  );
}
