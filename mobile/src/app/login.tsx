import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { QuadraMark } from '../components/QuadraMark';
import { Button, ErrorText } from '../components/ui';
import { DEFAULT_API_URL } from '../lib/api';
import { useApp } from '../lib/app-state';
import { C, alpha } from '../lib/theme';

function Field({ label, value, onText, secure, right, ...rest }: {
  label: string; value: string; onText: (v: string) => void; secure?: boolean; right?: React.ReactNode;
} & React.ComponentProps<typeof TextInput>) {
  const [focus, setFocus] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      <Text style={{ color: C.muted, fontSize: 12, fontWeight: '700', letterSpacing: 0.5 }}>{label.toLocaleUpperCase('tr')}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', height: 52, borderRadius: 14, backgroundColor: C.surface2,
        borderWidth: 1, borderColor: focus ? alpha(C.lime, 0.6) : C.lineSoft }}>
        <TextInput value={value} onChangeText={onText} secureTextEntry={secure} placeholderTextColor={C.faint}
          onFocus={() => setFocus(true)} onBlur={() => setFocus(false)} autoCapitalize="none" autoCorrect={false}
          style={{ flex: 1, color: C.text, fontSize: 16, paddingHorizontal: 14, height: '100%' }} {...rest} />
        {right}
      </View>
    </View>
  );
}

export default function Login() {
  const { signIn, signInDemo, apiUrl } = useApp();
  const insets = useSafeAreaInsets();
  const [url, setUrl] = useState(apiUrl || DEFAULT_API_URL);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [server, setServer] = useState(false);
  const [forgot, setForgot] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function submit() {
    setErr(null);
    if (!email.trim() || !password) { setErr('E-posta ve şifrenizi girin.'); return; }
    setBusy(true);
    try {
      await signIn(url, email, password);
    } catch (e: any) {
      const m = e?.message ?? String(e);
      setErr(/Network|fetch/i.test(m) ? 'Sunucuya ulaşılamadı. İnternet bağlantınızı kontrol edin.'
        : /hatalı|401/.test(m) ? 'E-posta veya şifre hatalı.' : m);
    } finally {
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: C.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: 22, paddingTop: insets.top + 40, paddingBottom: insets.bottom + 24, gap: 16 }}
        keyboardShouldPersistTaps="handled">
        <View style={{ alignItems: 'center', gap: 10, marginBottom: 10 }}>
          <QuadraMark size={72} />
          <Text style={{ color: C.text, fontSize: 28, fontWeight: '900', letterSpacing: -0.5 }}>Quadra Lab</Text>
          <Text style={{ color: C.muted, textAlign: 'center' }}>Telefonla sporcu testleri</Text>
        </View>

        <Field label="E-posta" value={email} onText={setEmail} keyboardType="email-address" textContentType="username"
          autoComplete="email" placeholder="ornek@kulup.com" returnKeyType="next" />
        <Field label="Şifre" value={password} onText={setPassword} secure={!show} textContentType="password"
          autoComplete="password" returnKeyType="go" onSubmitEditing={submit}
          right={<Text onPress={() => setShow((x) => !x)} style={{ color: C.muted, fontWeight: '700', paddingHorizontal: 14 }}>{show ? 'Gizle' : 'Göster'}</Text>} />

        <Text onPress={() => setForgot((x) => !x)} style={{ color: C.lime, fontWeight: '700', alignSelf: 'flex-end' }}>Şifremi unuttum</Text>
        {forgot && (
          <View style={{ padding: 12, borderRadius: 12, backgroundColor: C.surface, borderWidth: 1, borderColor: C.lineSoft }}>
            <Text style={{ color: C.muted, fontSize: 13.5 }}>Kulüp yöneticinizden şifrenizi sıfırlamasını isteyin. Giriş yaptıktan sonra Profil → Şifre değiştir ile kendi şifrenizi belirleyebilirsiniz.</Text>
          </View>
        )}

        <ErrorText error={err} />
        <Button title="Giriş yap" onPress={submit} loading={busy} />
        <Button title="Demo verisiyle dene" kind="ghost" onPress={signInDemo} />

        <Pressable onPress={() => setServer((x) => !x)} style={{ alignSelf: 'center', paddingVertical: 6 }}>
          <Text style={{ color: C.faint, fontSize: 12.5 }}>Sunucu: {url.replace(/^https?:\/\//, '')} · {server ? 'gizle' : 'değiştir'}</Text>
        </Pressable>
        {server && (
          <Field label="Sunucu adresi" value={url} onText={setUrl} keyboardType="url" />
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
