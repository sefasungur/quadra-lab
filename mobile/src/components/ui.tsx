import React from 'react';
import {
  ActivityIndicator, Pressable, ScrollView, StyleProp, StyleSheet, Text, TextStyle, View, ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { C, R, statusColor, statusText } from '../lib/theme';

export function Screen({ children, scroll = true, style }: { children: React.ReactNode; scroll?: boolean; style?: StyleProp<ViewStyle> }) {
  return (
    <SafeAreaView style={s.safe} edges={['left', 'right', 'bottom']}>
      {scroll ? (
        <ScrollView contentContainerStyle={[s.pad, style]} keyboardShouldPersistTaps="handled">{children}</ScrollView>
      ) : (
        <View style={[s.pad, { flex: 1 }, style]}>{children}</View>
      )}
    </SafeAreaView>
  );
}

export function H1({ children, style }: { children: React.ReactNode; style?: StyleProp<TextStyle> }) {
  return <Text style={[s.h1, style]}>{children}</Text>;
}
export function H2({ children, style }: { children: React.ReactNode; style?: StyleProp<TextStyle> }) {
  return <Text style={[s.h2, style]}>{children}</Text>;
}
export function P({ children, muted, style }: { children: React.ReactNode; muted?: boolean; style?: StyleProp<TextStyle> }) {
  return <Text style={[s.p, muted && { color: C.muted }, style]}>{children}</Text>;
}

export function Card({ children, style, onPress }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void }) {
  if (onPress) {
    return (
      <Pressable onPress={onPress} style={({ pressed }) => [s.card, pressed && { opacity: 0.85 }, style]}>
        {children}
      </Pressable>
    );
  }
  return <View style={[s.card, style]}>{children}</View>;
}

export function Button({
  title, onPress, kind = 'primary', disabled, loading, style, icon,
}: {
  title: string; onPress?: () => void; kind?: 'primary' | 'secondary' | 'ghost' | 'danger';
  disabled?: boolean; loading?: boolean; style?: StyleProp<ViewStyle>; icon?: React.ReactNode;
}) {
  const bg = kind === 'primary' ? C.lime : kind === 'secondary' ? C.surface2 : kind === 'danger' ? C.dangerBg : 'transparent';
  const fg = kind === 'primary' ? C.limeInk : kind === 'danger' ? C.danger : C.text;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        s.btn, { backgroundColor: bg, opacity: disabled ? 0.45 : pressed ? 0.85 : 1 },
        kind === 'ghost' && { borderWidth: 1, borderColor: C.line }, style,
      ]}
    >
      {loading ? <ActivityIndicator color={fg} /> : (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          {icon}
          <Text style={[s.btnText, { color: fg }]}>{title}</Text>
        </View>
      )}
    </Pressable>
  );
}

export function StatusPill({ status }: { status: string }) {
  const c = statusColor[status] ?? C.muted;
  return (
    <View style={[s.pill, { borderColor: c }]}>
      {status === 'analyzing' || status === 'uploading' ? <ActivityIndicator size="small" color={c} style={{ transform: [{ scale: 0.6 }], marginLeft: -4, marginRight: -2 }} /> : null}
      <Text style={[s.pillText, { color: c }]}>{statusText[status] ?? status}</Text>
    </View>
  );
}

export function Row({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap: 10 }, style]}>{children}</View>;
}

export function Loading() {
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: C.bg, padding: 40 }}>
      <ActivityIndicator color={C.lime} />
    </View>
  );
}

export function Avatar({ name, number, size = 40 }: { name: string; number?: number | null; size?: number }) {
  const initials = name.split(' ').map((x) => x[0]).slice(0, 2).join('');
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: C.surface2, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: C.line }}>
      <Text style={{ color: C.text, fontWeight: '700', fontSize: size * 0.36 }}>{number ?? initials}</Text>
    </View>
  );
}

export function ErrorText({ error }: { error: string | null }) {
  if (!error) return null;
  return <Text style={{ color: C.danger, marginVertical: 8 }}>{error}</Text>;
}

/** Ortak stiller; tema değişince yeniden oluşturulur (canlı dışa aktarım). */
export let s = makeStyles();
export function rebuildStyles() { s = makeStyles(); }

function makeStyles() { return StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg },
  pad: { padding: 18, gap: 14 },
  h1: { color: C.text, fontSize: 26, fontWeight: '800', letterSpacing: -0.3 },
  h2: { color: C.text, fontSize: 17, fontWeight: '700' },
  p: { color: C.text, fontSize: 15, lineHeight: 21 },
  card: { backgroundColor: C.surface, borderRadius: 20, padding: 16, borderWidth: 1, borderColor: C.lineSoft, gap: 8 },
  btn: { height: 54, borderRadius: 18, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18 },
  btnText: { fontSize: 16, fontWeight: '700' },
  pill: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 99, paddingHorizontal: 10, paddingVertical: 3 },
  pillText: { fontSize: 12, fontWeight: '700' },
  input: {
    backgroundColor: C.surface, borderColor: C.lineSoft, borderWidth: 1, borderRadius: 14, color: C.text,
    paddingHorizontal: 14, height: 50, fontSize: 16,
  },
  label: { color: C.muted, fontSize: 13, marginBottom: 6, fontWeight: '600' },
}); }
