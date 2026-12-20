import * as DocumentPicker from 'expo-document-picker';
import { Stack, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';

import { Aura, Glass } from '../components/kit';
import { Icon } from '../components/Icon';
import { Button } from '../components/ui';
import { isProError } from '../lib/api';
import { useApp } from '../lib/app-state';
import { downloadAndShare } from '../lib/download';
import { usePlan } from '../lib/plan';
import { C, alpha } from '../lib/theme';
import type { ImportResult, ImportRow, PickedFile } from '../lib/types';

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

const STATUS: Record<ImportRow['status'], { label: string; color: () => string }> = {
  new: { label: 'Eklenecek', color: () => C.lime },
  created: { label: 'Eklendi', color: () => C.lime },
  duplicate: { label: 'Zaten var', color: () => C.warn },
  error: { label: 'Hatalı', color: () => C.danger },
};

/** Excel ile toplu sporcu ekleme: şablon → dosya seç → önizleme → onay. */
export default function ImportAthletes() {
  const { api } = useApp();
  const { plan } = usePlan();
  const router = useRouter();
  const [file, setFile] = useState<PickedFile | null>(null);
  const [res, setRes] = useState<ImportResult | null>(null);
  const [busy, setBusy] = useState<'tpl' | 'pick' | 'save' | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | 'problems'>('all');

  if (plan && !plan.features.excel_import) {
    return (
      <View style={{ flex: 1, backgroundColor: C.bg, padding: 20, justifyContent: 'center', gap: 12 }}>
        <Stack.Screen options={{ title: 'Excel ile ekle' }} />
        <Icon name="upload" size={34} color={C.purpleSoft} />
        <Text style={{ color: C.text, fontSize: 20, fontWeight: '900' }}>Excel ile toplu ekleme Pro'da</Text>
        <Text style={{ color: C.muted }}>Ücretsiz sürümde sporcuları tek tek ekleyebilirsiniz (en fazla 25).</Text>
        <Button title="Pro'yu incele" onPress={() => router.replace('/pro')} />
      </View>
    );
  }

  const fail = (e: any) => {
    if (isProError(e)) router.push('/pro');
    setErr(e?.message ?? 'İşlem tamamlanamadı');
  };

  async function template() {
    setBusy('tpl'); setErr(null);
    try {
      const t = api.importTemplate();
      await downloadAndShare(t.url, t.headers, 'quadra-lab-sporcu-sablonu.xlsx', XLSX);
    } catch (e) { fail(e); } finally { setBusy(null); }
  }

  async function pick() {
    setErr(null);
    const r = await DocumentPicker.getDocumentAsync({ type: [XLSX, 'text/csv', 'text/comma-separated-values', 'application/vnd.ms-excel'], copyToCacheDirectory: true });
    if (r.canceled || !r.assets?.[0]) return;
    const a = r.assets[0];
    const f: PickedFile = { uri: a.uri, name: a.name || 'liste.xlsx', mime: a.mimeType, file: (a as any).file ?? null };
    setFile(f); setRes(null); setBusy('pick');
    try { setRes(await api.importAthletes(f, true)); } catch (e) { fail(e); } finally { setBusy(null); }
  }

  async function commit() {
    if (!file) return;
    setBusy('save'); setErr(null);
    try { setRes(await api.importAthletes(file, false)); } catch (e) { fail(e); } finally { setBusy(null); }
  }

  const done = res && !res.dry_run;
  const rows = (res?.rows ?? []).filter((r) => filter === 'all' || r.status === 'error' || r.status === 'duplicate');

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Stack.Screen options={{ title: 'Excel ile ekle' }} />
      <Aura />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 40 }}>
        <Glass style={{ gap: 10 }}>
          {[
            ['1', 'Şablonu indirin', 'Ad, Soyad, Doğum yılı, Forma no, Takım sütunları. Takım adları şablonda listelidir.'],
            ['2', 'Doldurup dosyayı seçin', '.xlsx veya .csv, en fazla 1000 satır.'],
            ['3', 'Önizlemeyi onaylayın', 'Hatalı ve zaten kayıtlı satırlar atlanır, aynı sporcu iki kez eklenmez.'],
          ].map(([n, t, d]) => (
            <View key={n} style={{ flexDirection: 'row', gap: 10 }}>
              <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: C.limeSoft, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ color: C.lime, fontWeight: '900', fontSize: 12 }}>{n}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ color: C.text, fontWeight: '800' }}>{t}</Text>
                <Text style={{ color: C.muted, fontSize: 12.5 }}>{d}</Text>
              </View>
            </View>
          ))}
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
            <Button style={{ flex: 1 }} kind="secondary" title="Şablon" onPress={template} loading={busy === 'tpl'} icon={<Icon name="download" size={16} color={C.text} />} />
            <Button style={{ flex: 1.4 }} title={file ? 'Başka dosya' : 'Dosya seç'} kind={file ? 'secondary' : 'primary'} onPress={pick} loading={busy === 'pick'}
              icon={<Icon name="upload" size={16} color={file ? C.text : C.limeInk} />} />
          </View>
        </Glass>

        {err && <Text style={{ color: C.danger, fontWeight: '600' }}>{err}</Text>}

        {res && (
          <>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {([
                [done ? 'Eklendi' : 'Eklenecek', done ? res.summary.created : res.summary.new, C.lime],
                ['Zaten var', res.summary.duplicate, C.warn],
                ['Hatalı', res.summary.error, C.danger],
              ] as [string, number, string][]).map(([l, v, c]) => (
                <View key={l} style={{ flex: 1, padding: 10, borderRadius: 14, backgroundColor: alpha(c, 0.1), borderWidth: 1, borderColor: alpha(c, 0.3) }}>
                  <Text style={{ color: c, fontSize: 22, fontWeight: '900', fontVariant: ['tabular-nums'] }}>{v}</Text>
                  <Text style={{ color: C.muted, fontSize: 12, fontWeight: '700' }}>{l}</Text>
                </View>
              ))}
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Text style={{ color: C.text, fontWeight: '800', flex: 1 }} numberOfLines={1}>{file?.name}</Text>
              {(['all', 'problems'] as const).map((k) => (
                <Text key={k} onPress={() => setFilter(k)} style={{ color: filter === k ? C.lime : C.muted, fontWeight: '700', fontSize: 13 }}>
                  {k === 'all' ? `Tümü (${res.summary.total})` : 'Sorunlu'}
                </Text>
              ))}
            </View>
            <Glass style={{ paddingVertical: 2, paddingHorizontal: 12 }}>
              {rows.map((r, i) => {
                const st = STATUS[r.status];
                return (
                  <View key={r.row} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9, borderTopWidth: i ? 1 : 0, borderColor: C.lineSoft }}>
                    <Text style={{ color: C.faint, width: 26, fontSize: 12, fontVariant: ['tabular-nums'] }}>{r.row}</Text>
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: C.text, fontWeight: '700' }} numberOfLines={1}>{`${r.first_name} ${r.last_name}`.trim() || '—'}</Text>
                      <Text style={{ color: r.errors.length ? C.danger : C.muted, fontSize: 12 }} numberOfLines={2}>
                        {r.errors.length ? r.errors.join(' · ') : [r.team_name, r.birth_year, r.jersey_number != null ? `#${r.jersey_number}` : null].filter(Boolean).join(' · ')}
                      </Text>
                    </View>
                    <Text style={{ color: st.color(), fontSize: 11.5, fontWeight: '800' }}>{st.label}</Text>
                  </View>
                );
              })}
              {!rows.length && <Text style={{ color: C.muted, paddingVertical: 12 }}>Sorunlu satır yok.</Text>}
            </Glass>
            {done ? (
              <Button title="Sporculara dön" onPress={() => router.back()} />
            ) : (
              <Button title={res.summary.new ? `${res.summary.new} sporcuyu ekle` : 'Eklenecek satır yok'} disabled={!res.summary.new}
                onPress={commit} loading={busy === 'save'} icon={<Icon name="check" size={18} color={C.limeInk} />} />
            )}
          </>
        )}
      </ScrollView>
    </View>
  );
}
