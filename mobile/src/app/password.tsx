import { Stack, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';

import { Glass } from '../components/kit';
import { Button, ErrorText } from '../components/ui';
import { useApp } from '../lib/app-state';
import { C, alpha } from '../lib/theme';

function PwField({ label, value, onChange, show, onSubmit }: { label: string; value: string; onChange: (v: string) => void; show: boolean; onSubmit?: () => void }) {
  const [focus, setFocus] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      <Text style={{ color: C.muted, fontSize: 12, fontWeight: '700', letterSpacing: 0.5 }}>{label.toLocaleUpperCase('tr')}</Text>
      <TextInput value={value} onChangeText={onChange} secureTextEntry={!show} autoCapitalize="none" autoCorrect={false}
        textContentType="password" onFocus={() => setFocus(true)} onBlur={() => setFocus(false)} onSubmitEditing={onSubmit}
        style={{ color: C.text, fontSize: 16, height: 50, paddingHorizontal: 14, borderRadius: 14, backgroundColor: C.surface2,
          borderWidth: 1, borderColor: focus ? alpha(C.lime, 0.6) : C.lineSoft }} />
    </View>
  );
}

export default function Password() {
  const { api } = useApp();
  const router = useRouter();
  const [cur, setCur] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  async function submit() {
    setErr(null);
    if (!cur) { setErr('Mevcut şifrenizi girin.'); return; }
    if (next.length < 8) { setErr('Yeni şifre en az 8 karakter olmalı.'); return; }
    if (next !== again) { setErr('Yeni şifreler birbiriyle aynı değil.'); return; }
    if (next === cur) { setErr('Yeni şifre eskisiyle aynı olamaz.'); return; }
    setBusy(true);
    try {
      const r = await api.changePassword(cur, next);
      setDone(r.other_sessions_closed > 0
        ? `Şifreniz değişti. Diğer ${r.other_sessions_closed} cihazdaki oturum kapatıldı.`
        : 'Şifreniz değişti.');
      setCur(''); setNext(''); setAgain('');
    } catch (e: any) {
      setErr(e?.message ?? 'Şifre değiştirilemedi');
    } finally {
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: C.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Stack.Screen options={{ title: 'Şifre değiştir' }} />
      <ScrollView contentContainerStyle={{ padding: 18, gap: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        <Glass style={{ gap: 14 }}>
          <PwField label="Mevcut şifre" value={cur} onChange={setCur} show={show} />
          <PwField label="Yeni şifre" value={next} onChange={setNext} show={show} />
          <PwField label="Yeni şifre (tekrar)" value={again} onChange={setAgain} show={show} onSubmit={submit} />
          <Pressable onPress={() => setShow((x) => !x)} accessibilityRole="checkbox" accessibilityState={{ checked: show }}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <View style={{ width: 20, height: 20, borderRadius: 6, borderWidth: 1.5, borderColor: show ? C.lime : C.line,
              backgroundColor: show ? C.lime : 'transparent' }} />
            <Text style={{ color: C.muted }}>Şifreleri göster</Text>
          </Pressable>
          <Text style={{ color: C.faint, fontSize: 12.5 }}>En az 8 karakter. Değişiklikten sonra diğer cihazlardaki oturumlar kapanır, bu cihazda açık kalırsınız.</Text>
        </Glass>
        <ErrorText error={err} />
        {done ? <Text style={{ color: C.ok, fontWeight: '700' }}>{done}</Text> : null}
        <Button title={busy ? 'Kaydediliyor…' : 'Şifreyi değiştir'} onPress={submit} disabled={busy} />
        {done ? <Button title="Profile dön" kind="ghost" onPress={() => router.back()} /> : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
