/* Yeni görsel dil: cam kartlar, ışıltılı vurgu, arama ve filtre çipleri, üst başlık. */
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import React from 'react';
import { Pressable, ScrollView, StyleProp, Text, TextInput, View, ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useApp } from '../lib/app-state';
import { C, glow, alpha } from '../lib/theme';
import { QuadraMark } from './QuadraMark';
import { Icon } from './Icon';
import { UserAvatar } from './UserAvatar';
import { useUnreadCount } from '../lib/notifications';

export function TopBar({ title, subtitle }: { title: string; subtitle?: string }) {
  const { me } = useApp();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const unread = useUnreadCount();
  return (
    <View style={{ paddingTop: insets.top + 10, paddingHorizontal: 16, paddingBottom: 12, flexDirection: 'row', alignItems: 'center', gap: 12,
      backgroundColor: C.bg, borderBottomWidth: 1, borderColor: C.lineSoft }}>
      <QuadraMark size={34} />
      <View style={{ flex: 1 }}>
        <Text style={{ color: C.muted, fontSize: 12, fontWeight: '600' }} numberOfLines={1}>{subtitle ?? me?.organization.name}</Text>
        <Text style={{ color: C.text, fontSize: 20, fontWeight: '800', letterSpacing: -0.4 }} numberOfLines={1}>{title}</Text>
      </View>
      <Pressable onPress={() => router.push('/notifications')} accessibilityLabel={unread ? `Bildirimler, ${unread} yeni` : 'Bildirimler'}
        style={{ width: 36, height: 36, borderRadius: 10, borderWidth: 1, borderColor: C.line, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name="bell" size={17} color={C.muted2} />
        {unread > 0 && (
          <View style={{ position: 'absolute', top: -4, right: -4, minWidth: 17, height: 17, borderRadius: 9, paddingHorizontal: 4,
            backgroundColor: C.purple, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: C.bg }}>
            <Text style={{ color: '#fff', fontSize: 9.5, fontWeight: '900' }}>{unread > 9 ? '9+' : unread}</Text>
          </View>
        )}
      </Pressable>
      <Pressable onPress={() => router.push('/profile')} accessibilityLabel="Profil">
        <UserAvatar size={36} />
      </Pressable>
    </View>
  );
}

export function Glass({ children, style, onPress, active }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void; active?: boolean }) {
  const base: StyleProp<ViewStyle> = [{
    backgroundColor: C.surface, borderRadius: 14, borderWidth: 1, borderColor: active ? alpha(C.lime, 0.6) : C.line,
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
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 7, paddingVertical: 2, borderRadius: 8, backgroundColor: up ? alpha(C.ok, 0.13) : alpha(C.danger, 0.12) }}>
      <Text style={{ color: up ? C.ok : C.danger, fontSize: 12, fontWeight: '800' }}>{up ? '▲' : '▼'} {Math.abs(value).toFixed(1).replace('.', ',')} {unit}</Text>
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
  // Sade tasarım: arka plan hâlesi yok.
  return null;
}
