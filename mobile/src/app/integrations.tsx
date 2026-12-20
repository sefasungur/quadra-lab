import { Stack, useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { ScrollView, Text, TextInput, View } from 'react-native';

import { Aura, Glass } from '../components/kit';
import { Icon } from '../components/Icon';
import { Button } from '../components/ui';
import { isProError } from '../lib/api';
import { useApp } from '../lib/app-state';
import { usePlan } from '../lib/plan';
import { C, alpha, fmtDate } from '../lib/theme';
import type { FoStatus } from '../lib/types';

const LABELS: Record<string, string> = {
  teams_created: 'Yeni takım', teams_updated: 'Güncellenen takım', athletes_created: 'Yeni sporcu',
  athletes_updated: 'Güncellenen sporcu', memberships_ended: 'Kadrodan çıkan', skipped_no_consent: 'Veli onayı yok',
  coaches_linked: 'Yetkisi güncellenen antrenör',
};

/** FutbolOkulu.org bağlantısı: kulüp anahtarı, kadro ve antrenör yetkilerini çekme. */
export default function Integrations() {
  const { api, me } = useApp();
  const { plan } = usePlan();
  const router = useRouter();
  const [st, setSt] = useState<FoStatus | null>(null);
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState<'key' | 'sync' | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const admin = me?.role === 'admin';
  const locked = plan && !plan.features.futbolokulu;

  useFocusEffect(useCallback(() => { api.foStatus().then(setSt).catch(() => {}); }, [api]));

  const fail = (e: any) => {
    if (isProError(e)) return router.push('/pro');
    setMsg({ ok: false, text: e?.message ?? 'İşlem tamamlanamadı' });
  };

  async function saveKey() {
    setBusy('key'); setMsg(null);
    try {
      const r = await api.foSetKey(key.trim());
      setKey('');
      setMsg({ ok: true, text: `Bağlandı: ${r.club ?? 'FutbolOkulu.org'}` });
      setSt(await api.foStatus());
    } catch (e) { fail(e); } finally { setBusy(null); }
  }

  async function sync() {
    setBusy('sync'); setMsg(null);
    try {
      await api.foSync();
      setSt(await api.foStatus());
      setMsg({ ok: true, text: 'Takımlar, sporcular ve antrenör yetkileri güncellendi.' });
    } catch (e) { fail(e); } finally { setBusy(null); }
  }

  const s = st?.last_sync;
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Stack.Screen options={{ title: 'Entegrasyonlar' }} />
      <Aura />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        <Glass style={{ gap: 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ width: 42, height: 42, borderRadius: 12, backgroundColor: alpha(C.cyan, 0.14), alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="shield" size={22} color={C.cyan} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ color: C.text, fontWeight: '900', fontSize: 16 }}>FutbolOkulu.org</Text>
              <Text style={{ color: st?.connected ? C.lime : C.muted, fontSize: 12.5, fontWeight: '700' }}>
                {st?.connected ? 'Bağlı' : 'Bağlı değil'}{st?.last_sync_at ? ` · son çekim ${fmtDate(st.last_sync_at)}` : ''}
              </Text>
            </View>
            {locked && <Text style={{ color: C.purpleSoft, fontWeight: '900', fontSize: 11 }}>PRO</Text>}
          </View>
          <Text style={{ color: C.muted, fontSize: 13, lineHeight: 18 }}>
            Takımlar ve kadrolar FutbolOkulu'ndan gelir. Antrenörler yalnız FutbolOkulu'nda sorumlu oldukları takımların sporcularını görür. Veli onayı olmayan sporcular aktarılmaz.
          </Text>
        </Glass>

        {locked ? (
          <Button title="Pro ile bağlan" onPress={() => router.push('/pro')} icon={<Icon name="crown" size={18} color={C.limeInk} />} />
        ) : !admin ? (
          <Text style={{ color: C.muted, textAlign: 'center' }}>Bağlantıyı kulüp yöneticisi kurar.</Text>
        ) : (
          <>
            <Glass style={{ gap: 8 }}>
              <Text style={{ color: C.muted, fontSize: 12, fontWeight: '800', letterSpacing: 0.6 }}>{st?.connected ? 'ANAHTARI DEĞİŞTİR' : 'KULÜP ANAHTARI'}</Text>
              <TextInput value={key} onChangeText={setKey} placeholder="FutbolOkulu panelinden alınan anahtar" placeholderTextColor={C.faint}
                autoCapitalize="none" autoCorrect={false} secureTextEntry
                style={{ height: 44, borderRadius: 12, paddingHorizontal: 12, backgroundColor: C.surface2, color: C.text, borderWidth: 1, borderColor: C.lineSoft }} />
              <Button title="Bağla" kind={st?.connected ? 'secondary' : 'primary'} disabled={key.trim().length < 8} loading={busy === 'key'} onPress={saveKey} />
            </Glass>
            {st?.connected && (
              <Button title="Şimdi çek" onPress={sync} loading={busy === 'sync'} icon={<Icon name="download" size={18} color={C.limeInk} />} />
            )}
          </>
        )}

        {msg && <Text style={{ color: msg.ok ? C.lime : C.danger, fontWeight: '700' }}>{msg.text}</Text>}

        {s && (
          <Glass style={{ paddingVertical: 4, paddingHorizontal: 12 }}>
            {Object.entries(LABELS).filter(([k]) => typeof s[k] === 'number').map(([k, l], i) => (
              <View key={k} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 9, borderTopWidth: i ? 1 : 0, borderColor: C.lineSoft }}>
                <Text style={{ color: C.muted }}>{l}</Text>
                <Text style={{ color: C.text, fontWeight: '800', fontVariant: ['tabular-nums'] }}>{s[k]}</Text>
              </View>
            ))}
            {Array.isArray(s.coaches_pending) && s.coaches_pending.length > 0 && (
              <View style={{ paddingVertical: 9, borderTopWidth: 1, borderColor: C.lineSoft, gap: 2 }}>
                <Text style={{ color: C.warn, fontWeight: '700' }}>Hesabı olmayan antrenör ({s.coaches_pending.length})</Text>
                <Text style={{ color: C.muted, fontSize: 12.5 }}>{s.coaches_pending.map((c: any) => c?.name || c?.email || c).join(', ')}</Text>
              </View>
            )}
          </Glass>
        )}
      </ScrollView>
    </View>
  );
}
