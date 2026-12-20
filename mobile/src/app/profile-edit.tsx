import * as ImagePicker from 'expo-image-picker';
import { Stack, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';

import { ClubLogo } from '../components/ClubLogo';
import { UserAvatar } from '../components/UserAvatar';
import { Glass } from '../components/kit';
import { Icon } from '../components/Icon';
import { Button, ErrorText } from '../components/ui';
import { useApp } from '../lib/app-state';
import { C, alpha } from '../lib/theme';

function Field({ label, value, onChange, placeholder, keyboardType }: {
  label: string; value: string; onChange: (v: string) => void; placeholder?: string; keyboardType?: 'phone-pad' | 'default';
}) {
  const [focus, setFocus] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      <Text style={{ color: C.muted, fontSize: 12, fontWeight: '700', letterSpacing: 0.5 }}>{label.toUpperCase()}</Text>
      <TextInput value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor={C.faint}
        keyboardType={keyboardType} onFocus={() => setFocus(true)} onBlur={() => setFocus(false)}
        style={{ color: C.text, fontSize: 16, height: 50, paddingHorizontal: 14, borderRadius: 14, backgroundColor: C.surface2,
          borderWidth: 1, borderColor: focus ? alpha(C.lime, 0.6) : C.lineSoft }} />
    </View>
  );
}

export default function ProfileEdit() {
  const { api, me, setMe } = useApp();
  const router = useRouter();
  const admin = me?.role === 'admin';
  const [name, setName] = useState(me?.name ?? '');
  const [title, setTitle] = useState(me?.title ?? '');
  const [phone, setPhone] = useState(me?.phone ?? '');
  const [club, setClub] = useState(me?.organization.name ?? '');
  const [city, setCity] = useState(me?.organization.city ?? '');
  const [busy, setBusy] = useState(false);
  const [logoBusy, setLogoBusy] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function pickLogo() {
    setErr(null);
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.9,
    });
    if (res.canceled || !res.assets?.[0]) return;
    const a = res.assets[0];
    if (a.fileSize && a.fileSize > 2 * 1024 * 1024) { setErr('Logo en fazla 2 MB olabilir.'); return; }
    setLogoBusy(true);
    try {
      setMe(await api.uploadLogo(a.uri, a.mimeType ?? 'image/png'));
    } catch (e: any) {
      setErr(e.message ?? 'Logo yüklenemedi');
    } finally {
      setLogoBusy(false);
    }
  }

  async function removeLogo() {
    setLogoBusy(true);
    try { setMe(await api.deleteLogo()); } finally { setLogoBusy(false); }
  }

  async function pickAvatar() {
    setErr(null);
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.85 });
    if (res.canceled || !res.assets?.[0]) return;
    const a = res.assets[0];
    if (a.fileSize && a.fileSize > 2 * 1024 * 1024) { setErr('Profil görseli en fazla 2 MB olabilir.'); return; }
    setAvatarBusy(true);
    try { setMe(await api.uploadAvatar(a.uri, a.mimeType ?? 'image/jpeg')); }
    catch (e: any) { setErr(e.message ?? 'Görsel yüklenemedi'); }
    finally { setAvatarBusy(false); }
  }

  async function removeAvatar() {
    setAvatarBusy(true);
    try { setMe(await api.deleteAvatar()); } finally { setAvatarBusy(false); }
  }

  async function save() {
    setErr(null);
    if (name.trim().length < 2) { setErr('Ad soyad en az 2 karakter olmalı.'); return; }
    setBusy(true);
    try {
      let m = await api.updateMe({ name: name.trim(), title: title.trim(), phone: phone.trim() });
      if (admin && (club.trim() !== me?.organization.name || city.trim() !== (me?.organization.city ?? ''))) {
        m = await api.updateOrg({ name: club.trim(), city: city.trim() });
      }
      setMe(m);
      router.back();
    } catch (e: any) {
      setErr(e.message ?? 'Kaydedilemedi');
    } finally {
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: C.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Stack.Screen options={{ title: 'Profili düzenle' }} />
      <ScrollView contentContainerStyle={{ padding: 18, gap: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        {admin && (
          <Glass style={{ alignItems: 'center', gap: 12, paddingVertical: 20 }}>
            <Pressable onPress={pickLogo} disabled={logoBusy} style={{ opacity: logoBusy ? 0.5 : 1 }}>
              <ClubLogo size={96} />
              <View style={{ position: 'absolute', right: -6, bottom: -6, width: 34, height: 34, borderRadius: 17, backgroundColor: C.lime, alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: C.surface }}>
                <Icon name="camera" size={16} color={C.limeInk} />
              </View>
            </Pressable>
            <Text style={{ color: C.text, fontWeight: '800', fontSize: 16 }}>{logoBusy ? 'Yükleniyor…' : 'Kulüp logosu'}</Text>
            <Text style={{ color: C.muted, fontSize: 13, textAlign: 'center' }}>Kare, PNG veya JPEG, en fazla 2 MB. Uygulamanın üst kısmında ve raporlarda görünür.</Text>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Button title={me?.organization.logo_url ? 'Değiştir' : 'Logo seç'} onPress={pickLogo} disabled={logoBusy} />
              {me?.organization.logo_url ? <Button title="Kaldır" kind="ghost" onPress={removeLogo} disabled={logoBusy} /> : null}
            </View>
          </Glass>
        )}

        <Glass style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <Pressable onPress={pickAvatar} disabled={avatarBusy} style={{ opacity: avatarBusy ? 0.5 : 1 }} accessibilityLabel="Profil görselini değiştir">
            <UserAvatar size={72} />
            <View style={{ position: 'absolute', right: -4, bottom: -4, width: 28, height: 28, borderRadius: 14, backgroundColor: C.lime, alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: C.surface }}>
              <Icon name="camera" size={13} color={C.limeInk} />
            </View>
          </Pressable>
          <View style={{ flex: 1, gap: 8 }}>
            <Text style={{ color: C.text, fontWeight: '800', fontSize: 16 }}>{avatarBusy ? 'Yükleniyor…' : 'Profil görseli'}</Text>
            <View style={{ flexDirection: 'row', gap: 14 }}>
              <Text onPress={avatarBusy ? undefined : pickAvatar} style={{ color: C.lime, fontWeight: '800' }}>{me?.avatar_url ? 'Değiştir' : 'Görsel seç'}</Text>
              {me?.avatar_url ? <Text onPress={avatarBusy ? undefined : removeAvatar} style={{ color: C.muted, fontWeight: '700' }}>Kaldır</Text> : null}
            </View>
          </View>
        </Glass>

        <Glass style={{ gap: 14 }}>
          <Text style={{ color: C.text, fontWeight: '800', fontSize: 16 }}>Kişisel bilgiler</Text>
          <Field label="Ad soyad" value={name} onChange={setName} />
          <Field label="Ünvan" value={title} onChange={setTitle} placeholder="Örn. U14 antrenörü" />
          <Field label="Telefon" value={phone} onChange={setPhone} placeholder="05xx xxx xx xx" keyboardType="phone-pad" />
        </Glass>

        {admin && (
          <Glass style={{ gap: 14 }}>
            <Text style={{ color: C.text, fontWeight: '800', fontSize: 16 }}>Kulüp</Text>
            <Field label="Kulüp adı" value={club} onChange={setClub} />
            <Field label="Şehir" value={city} onChange={setCity} placeholder="Örn. İstanbul" />
          </Glass>
        )}

        <ErrorText error={err} />
        <Button title={busy ? 'Kaydediliyor…' : 'Kaydet'} onPress={save} disabled={busy} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
