import { LinearGradient } from 'expo-linear-gradient';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, ScrollView, Text, View } from 'react-native';

import { ClubLogo } from '../../components/ClubLogo';
import { Icon, IconName } from '../../components/Icon';
import { Aura, Glass } from '../../components/kit';
import { Button, ErrorText, Loading } from '../../components/ui';
import { isProError } from '../../lib/api';
import { useApp } from '../../lib/app-state';
import { shareReportPdf } from '../../lib/reportPdf';
import { C, fmtDate, glow, alpha } from '../../lib/theme';
import type { AthleteProfile, AthleteReport } from '../../lib/types';

const levels = (): Record<string, { color: string; label: string }> => ({
  'düşük': { color: C.lime, label: 'Düşük' },
  izlenmeli: { color: C.warn, label: 'İzlenmeli' },
  'yüksek': { color: C.danger, label: 'Yüksek' },
  belirsiz: { color: C.muted, label: 'Veri yetersiz' },
});

function generatorLabel(r: AthleteReport) {
  if (r.ai) return 'Yapay zeka';
  if (r.generator === 'demo') return 'Örnek rapor';
  return 'Kural tabanlı';
}

/** Yapay zeka destekli sporcu gelişim raporu. */
export default function ReportScreen() {
  const { athleteId } = useLocalSearchParams<{ athleteId: string }>();
  const router = useRouter();
  const { api, me, logoSource } = useApp();
  const [pdfBusy, setPdfBusy] = useState(false);
  const [profile, setProfile] = useState<AthleteProfile | null>(null);
  const [list, setList] = useState<AthleteReport[] | null>(null);
  const [sel, setSel] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    api.athleteProfile(athleteId).then(setProfile);
    api.reports(athleteId).then(setList).catch(() => setList([]));
  }, [api, athleteId]);

  async function generate() {
    setErr(null);
    setBusy(true);
    try {
      const r = await api.createReport(athleteId);
      setList((l) => [r, ...(l ?? [])]);
      setSel(0);
    } catch (e: any) {
      if (isProError(e)) router.push('/pro');
      setErr(e.message ?? 'Rapor oluşturulamadı');
    } finally {
      setBusy(false);
    }
  }

  if (!profile || !list) return <Loading />;
  const rep = list[sel];

  async function pdf() {
    if (!rep || !profile) return;
    setPdfBusy(true);
    try {
      await shareReportPdf(profile, rep, me?.organization.name ?? '', logoSource);
    } catch (e: any) {
      setErr(e.message ?? 'PDF oluşturulamadı');
    } finally {
      setPdfBusy(false);
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Stack.Screen options={{ title: '', headerTransparent: true, headerStyle: { backgroundColor: alpha(C.bg, 0.7) } }} />
      <Aura />
      <ScrollView contentContainerStyle={{ padding: 16, paddingTop: 96, gap: 12, paddingBottom: 40 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <ClubLogo size={36} />
          <View style={{ flex: 1 }}>
            <Text style={{ color: C.text, fontSize: 19, fontWeight: '900', letterSpacing: -0.3 }} numberOfLines={1}>{profile.athlete.name}</Text>
            <Text style={{ color: C.muted, fontSize: 12.5 }} numberOfLines={1}>Gelişim raporu · {[profile.team?.name, me?.organization.name].filter(Boolean).join(' · ')}</Text>
          </View>
          {rep && !busy && (
            <Pressable onPress={pdf} disabled={pdfBusy} accessibilityLabel="PDF olarak paylaş"
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, height: 36, borderRadius: 18,
                backgroundColor: C.lime, opacity: pdfBusy ? 0.5 : pressed ? 0.85 : 1 })}>
              <Icon name="share" size={16} color={C.limeInk} />
              <Text style={{ color: C.limeInk, fontWeight: '800', fontSize: 13 }}>{pdfBusy ? 'Hazırlanıyor' : 'PDF'}</Text>
            </Pressable>
          )}
        </View>

        {busy ? <Generating /> : !rep ? (
          <Glass style={{ alignItems: 'center', gap: 12, paddingVertical: 26 }}>
            <View style={[{ width: 64, height: 64, borderRadius: 22, backgroundColor: alpha(C.lime, 0.12), alignItems: 'center', justifyContent: 'center' }, glow(C.lime, 20, 0.35)]}>
              <Icon name="sparkle" size={32} color={C.lime} />
            </View>
            <Text style={{ color: C.text, fontWeight: '900', fontSize: 18, textAlign: 'center' }}>İlk raporu oluştur</Text>
            <Text style={{ color: C.muted, textAlign: 'center', lineHeight: 20 }}>
              {profile.measured_count} testteki tüm sonuçlar, takım ve yaş grubu karşılaştırmalarıyla birlikte değerlendirilir.
              Uygulama değerleri hesaplar, yapay zeka bunları anlaşılır bir rapora çevirir.
            </Text>
            <Button title="Raporu oluştur" onPress={generate} icon={<Icon name="sparkle" size={18} color={C.limeInk} />} />
          </Glass>
        ) : (
          <ReportBodyView rep={rep} />
        )}
        <ErrorText error={err} />

        {rep && !busy && (
          <Button title="Yeni rapor oluştur" kind="secondary" onPress={generate} icon={<Icon name="sparkle" size={18} color={C.text} />} />
        )}

        {list.length > 1 && (
          <Glass style={{ gap: 0, paddingVertical: 4 }}>
            <Text style={{ color: C.muted, fontSize: 12, fontWeight: '700', letterSpacing: 0.6, paddingVertical: 10 }}>ÖNCEKİ RAPORLAR</Text>
            {list.map((r, i) => (
              <Pressable key={r.id} onPress={() => setSel(i)} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 12, borderTopWidth: 1, borderColor: C.lineSoft, gap: 10 }}>
                <Icon name="doc" size={18} color={i === sel ? C.lime : C.muted} />
                <Text style={{ color: i === sel ? C.text : C.muted, flex: 1, fontWeight: i === sel ? '700' : '500' }} numberOfLines={1}>{r.report.headline}</Text>
                <Text style={{ color: C.faint, fontSize: 12 }}>{fmtDate(r.created_at)}</Text>
              </Pressable>
            ))}
          </Glass>
        )}
      </ScrollView>
    </View>
  );
}

function ReportBodyView({ rep }: { rep: AthleteReport }) {
  const b = rep.report;
  const L = levels();
  const lvl = L[b.injury_risk.level] ?? L.belirsiz;
  return (
    <Glass style={{ padding: 0, gap: 0 }}>
      <View style={{ padding: 14, gap: 8, backgroundColor: alpha(C.purple, C.scheme === 'dark' ? 0.16 : 0.06) }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Icon name="sparkle" size={13} color={C.lime} />
          <Text style={{ color: C.lime, fontWeight: '800', fontSize: 11.5 }}>{generatorLabel(rep).toLocaleUpperCase('tr')}</Text>
          <Text style={{ color: C.muted, fontSize: 11.5 }}>· {fmtDate(rep.created_at)}</Text>
        </View>
        <Text style={{ color: C.text, fontSize: 17, fontWeight: '900', lineHeight: 22 }}>{b.headline}</Text>
        <Text style={{ color: C.muted2, fontSize: 14, lineHeight: 20 }}>{b.summary}</Text>
      </View>

      {b.strengths.length > 0 && <Section icon="trend" color={C.lime} title="Güçlü yönler"><Bullets items={b.strengths} color={C.lime} /></Section>}
      {b.focus_areas.length > 0 && <Section icon="target" color={C.warn} title="Gelişim alanları"><Bullets items={b.focus_areas} color={C.warn} /></Section>}

      {b.recommendations.length > 0 && (
        <Section icon="bolt" color={C.cyan} title="Çalışma önerileri">
          {b.recommendations.map((r, i) => (
            <View key={i} style={{ flexDirection: 'row', gap: 10 }}>
              <Text style={{ color: C.cyan, fontWeight: '900', width: 14 }}>{i + 1}</Text>
              <View style={{ flex: 1 }}>
                <Text style={{ color: C.text, fontWeight: '800', fontSize: 14 }}>{r.title} <Text style={{ color: C.muted, fontWeight: '600', fontSize: 12 }}>· {r.frequency}</Text></Text>
                <Text style={{ color: C.muted, fontSize: 13.5, lineHeight: 19 }}>{r.detail}</Text>
              </View>
            </View>
          ))}
        </Section>
      )}

      <Section icon="shield" color={lvl.color} title="Sakatlık riski" right={
        <View style={{ paddingHorizontal: 8, height: 22, borderRadius: 11, justifyContent: 'center', backgroundColor: alpha(lvl.color, 0.15) }}>
          <Text style={{ color: lvl.color, fontWeight: '800', fontSize: 11.5 }}>{lvl.label}</Text>
        </View>}>
        <Bullets items={b.injury_risk.notes} color={lvl.color} />
        {b.injury_risk.data_gaps.length > 0 && (
          <Text style={{ color: C.muted, fontSize: 12.5, lineHeight: 18 }}>
            Eksik testler: <Text style={{ color: C.text, fontWeight: '700' }}>{b.injury_risk.data_gaps.join(', ')}</Text>
          </Text>
        )}
        <Text style={{ color: C.faint, fontSize: 11.5, lineHeight: 16 }}>Tıbbi değerlendirme değildir. Ağrı veya şikâyette sağlık profesyoneline danışın.</Text>
      </Section>

      {b.next_tests.length > 0 && (
        <Section icon="tests" color={C.purpleSoft} title="Sonraki ölçüm">
          <Text style={{ color: C.text, fontSize: 13.5 }}>{b.next_tests.join(' · ')}</Text>
        </Section>
      )}

      {rep.sources.length > 0 && (
        <Text style={{ color: C.faint, fontSize: 11, lineHeight: 15, padding: 14, paddingTop: 10, borderTopWidth: 1, borderColor: C.lineSoft }}>
          Kaynak: {rep.sources.map((s) => `${s.test} (v${s.protocol_version}, ${s.result_ids.length} sonuç)`).join(', ')}.
          {rep.ai ? ' Değerleri uygulama hesapladı, metni yapay zeka yazdı.' : rep.generator === 'demo' ? ' Demo verisi; gerçek sunucuda metni yapay zeka yazar.' : ''}
        </Text>
      )}
    </Glass>
  );
}

function Section({ icon, color, title, right, children }: { icon: IconName; color: string; title: string; right?: React.ReactNode; children: React.ReactNode }) {
  return (
    <View style={{ padding: 14, gap: 8, borderTopWidth: 1, borderColor: C.lineSoft }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
        <Icon name={icon} size={16} color={color} />
        <Text style={{ color: C.text, fontWeight: '800', fontSize: 14, flex: 1 }}>{title}</Text>
        {right}
      </View>
      {children}
    </View>
  );
}

function Bullets({ items, color }: { items: string[]; color: string }) {
  return (
    <View style={{ gap: 5 }}>
      {items.map((t, i) => (
        <View key={i} style={{ flexDirection: 'row', gap: 8 }}>
          <View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: color, marginTop: 7 }} />
          <Text style={{ color: C.text, flex: 1, fontSize: 13.5, lineHeight: 19 }}>{t}</Text>
        </View>
      ))}
    </View>
  );
}

/** Rapor hazırlanırken dönen ışıltı ve adım metni. */
function Generating() {
  const spin = useRef(new Animated.Value(0)).current;
  const [step, setStep] = useState(0);
  const steps = ['Sonuçlar toplanıyor', 'Takım ve yaş grubu karşılaştırılıyor', 'Rapor yazılıyor'];
  useEffect(() => {
    const a = Animated.loop(Animated.timing(spin, { toValue: 1, duration: 1600, easing: Easing.linear, useNativeDriver: true }));
    a.start();
    const t = setInterval(() => setStep((s) => Math.min(s + 1, steps.length - 1)), 800);
    return () => { a.stop(); clearInterval(t); };
  }, [spin]);
  const rotate = spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  return (
    <Glass style={{ alignItems: 'center', gap: 16, paddingVertical: 30 }}>
      <View style={{ width: 76, height: 76, alignItems: 'center', justifyContent: 'center' }}>
        <Animated.View style={{ position: 'absolute', width: 76, height: 76, transform: [{ rotate }] }}>
          <LinearGradient colors={[C.lime, C.cyan, alpha(C.purple, 0)]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ flex: 1, borderRadius: 38 }} />
        </Animated.View>
        <View style={{ width: 66, height: 66, borderRadius: 33, backgroundColor: C.surface, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="sparkle" size={30} color={C.lime} />
        </View>
      </View>
      <View style={{ gap: 8, alignSelf: 'stretch', paddingHorizontal: 10 }}>
        {steps.map((s, i) => (
          <View key={s} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, opacity: i <= step ? 1 : 0.35 }}>
            <Icon name={i < step ? 'check' : 'sparkle'} size={16} color={i < step ? C.lime : C.muted} />
            <Text style={{ color: i <= step ? C.text : C.muted }}>{s}{i === step ? '…' : ''}</Text>
          </View>
        ))}
      </View>
    </Glass>
  );
}
