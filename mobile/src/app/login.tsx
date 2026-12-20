import React, { useState } from 'react';
import { Image, KeyboardAvoidingView, Platform, Text, TextInput, View } from 'react-native';

import { Button, ErrorText, P, Screen, s } from '../components/ui';
import { DEFAULT_API_URL } from '../lib/api';
import { useApp } from '../lib/app-state';
import { C } from '../lib/theme';

export default function Login() {
  const { signIn, signInDemo, apiUrl } = useApp();
  const [url, setUrl] = useState(apiUrl || DEFAULT_API_URL || 'http://192.168.1.20:8000');
  const [email, setEmail] = useState('antrenor@quadra.lab');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setErr(null);
    try {
      await signIn(url, email, password);
    } catch (e: any) {
      setErr(e?.message?.includes('Network') ? 'Sunucuya ulaşılamadı. Adresi ve Wi-Fi bağlantısını kontrol edin.' : e?.message ?? String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: C.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen style={{ paddingTop: 72 }}>
        <View style={{ alignItems: 'center', gap: 12, marginBottom: 18 }}>
          <Image source={require('../../assets/icon.png')} style={{ width: 92, height: 92, borderRadius: 22 }} />
          <Text style={{ color: C.text, fontSize: 30, fontWeight: '800', letterSpacing: 0.5 }}>QUADRA LAB</Text>
          <P muted style={{ textAlign: 'center' }}>Telefonla saha testi · CMJ pilotu</P>
        </View>
        <View>
          <Text style={s.label}>Sunucu adresi</Text>
          <TextInput style={s.input} value={url} onChangeText={setUrl} autoCapitalize="none" autoCorrect={false} keyboardType="url" placeholderTextColor={C.muted} />
        </View>
        <View>
          <Text style={s.label}>E-posta</Text>
          <TextInput style={s.input} value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" placeholderTextColor={C.muted} />
        </View>
        <View>
          <Text style={s.label}>Şifre</Text>
          <TextInput style={s.input} value={password} onChangeText={setPassword} secureTextEntry placeholderTextColor={C.muted} onSubmitEditing={submit} />
        </View>
        <ErrorText error={err} />
        <Button title="Giriş yap" onPress={submit} loading={busy} />
        <Button title="Demo verisiyle dene" kind="ghost" onPress={signInDemo} />
      </Screen>
    </KeyboardAvoidingView>
  );
}
