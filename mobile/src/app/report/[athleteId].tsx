import { LinearGradient } from 'expo-linear-gradient';
import { Stack, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, ScrollView, Text, View } from 'react-native';

import { ClubLogo } from '../../components/ClubLogo';
import { Icon, IconName } from '../../components/Icon';
import { Aura, Glass } from '../../components/kit';
import { Button, ErrorText, Loading } from '../../components/ui';
import { useApp } from '../../lib/app-state';
import { C, fmtDate, glow } from '../../lib/theme';
import type { AthleteProfile, AthleteReport } from '../../lib/types';

const LEVEL: Record<string, { color: string; label: string }> = {
  'düşük': { color: C.lime, label: 'Düşük' },
  izlenmeli: { color: C.warn, label: 'İzlenmeli' },
  'yüksek': { color: C.danger, label: 'Yüksek' },
  belirsiz: { color: C.muted, label: 'Veri yetersiz' },
};

function generatorLabel(r: AthleteReport) {
  if (r.ai) return 'Yapay zeka';
  if (r.generator === 'demo') return 'Örnek rapor';
  return 'Kural tabanlı';
}

/** Yapay zeka destekli sporcu gelişim raporu. */
export default function ReportScreen() {
  const { athleteId } = useLocalSearchParams<{ athleteId: string }>();
  const { api, me } = useApp();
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
      setErr(e.message ?? 'Rapor oluşturulamadı');
    } finally {
      setBusy(false);
    }
  }

  if (!profile || !list) return <Loading />;
  const rep = list[sel];

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Stack.Screen options={{ title: '', headerTransparent: true, headerStyle: { backgroundColor: 'rgba(6,10,19,0.7)' } }} />
      <Aura />
      <ScrollView contentContainerStyle={{ padding: 18, paddingTop: 96, gap: 14, paddingBottom: 48 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <ClubLogo size={44} />
          <View style={{ flex: 1 }}>
            <Text style={{ color: C.muted, fontSize: 12, fontWeight: '700', letterSpacing: 0.6 }}>GELİŞİM RAPORU</Text>
            <Text style={{ color: C.text, fontSize: 24, fontWeight: '900', letterSpacing: -0.4 }} numberOfLines={1}>{profile.athlete.name}</Text>
            <Text style={{ color: C.muted, fontSize: 13 }}>{[profile.team?.name, me?.organization.name].filter(Boolean).join(' · ')}</Text>
          </View>
        </View>

        {busy ? <Generating /> : !rep ? (
          <Glass style={{ alignItems: 'center', gap: 12, paddingVertical: 26 }}>
            <View style={[{ width: 64, height: 64, borderRadius: 22, backgroundColor: 'rgba(198,255,61,0.12)', alignItems: 'center', justifyContent: 'center' }, glow(C.lime, 20, 0.35)]}>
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
  const lvl = LEVEL[b.injury_risk.level] ?? LEVEL.belirsiz;
  return (
    <>
      <LinearGradient colors={['#3B1350', '#1A0F2E', '#0D1422']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
        style={{ borderRadius: 22, padding: 18, gap: 12, borderWidth: 1, borderColor: 'rgba(192,122,205,0.35)' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 9, height: 26, borderRadius: 13, backgroundColor: 'rgba(198,255,61,0.14)' }}>
            <Icon name="sparkle" size={13} color={C.lime} />
            <Text style={{ color: C.lime, fontWeight: '800', fontSize: 12 }}>{generatorLabel(rep)}</Text>
          </View>
          <Text style={{ color: C.purpleSoft, fontSize: 12 }}>{fmtDate(rep.created_at)}</Text>
        </View>
        <Text style={{ color: C.text, fontSize: 20, fontWeight: '900', lineHeight: 26, letterSpacing: -0.3 }}>{b.headline}</Text>
        <Text style={{ color: '#D7CCE0', fontSize: 15, lineHeight: 22 }}>{b.summary}</Text>
      </LinearGradient>

      {b.strengths.length > 0 && <ListCard icon="trend" color={C.lime} title="Güçlü yönler" items={b.strengths} />}
      {b.focus_areas.length > 0 && <ListCard icon="target" color={C.warn} title="Gelişim alanları" items={b.focus_areas} />}

      {b.recommendations.length > 0 && (
        <Glass style={{ gap: 12 }}>
          <Header icon="bolt" color={C.cyan} title="Çalışma önerileri" />
          {b.recommendations.map((r, i) => (
            <View key={i} style={{ flexDirection: 'row', gap: 12, paddingTop: i ? 12 : 0, borderTopWidth: i ? 1 : 0, borderColor: C.lineSoft }}>
              <View style={{ width: 28, height: 28, borderRadius: 9, backgroundColor: 'rgba(92,225,230,0.12)', alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ color: C.cyan, fontWeight: '900' }}>{i + 1}</Text>
              </View>
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={{ color: C.text, fontWeight: '800', fontSize: 15 }}>{r.title}</Text>
                <Text style={{ color: C.muted, lineHeight: 20 }}>{r.detail}</Text>
                <View style={{ alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, backgroundColor: C.surface2 }}>
                  <Text style={{ color: C.text, fontSize: 12, fontWeight: '700' }}>{r.frequency}</Text>
                </View>
              </View>
            </View>
          ))}
        </Glass>
      )}

      <Glass style={{ gap: 12, borderColor: `${lvl.color}55` }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Icon name="shield" size={19} color={lvl.color} />
          <Text style={{ color: C.text, fontWeight: '800', fontSize: 16, flex: 1 }}>Sakatlık riski · dikkat noktaları</Text>
          <View style={{ paddingHorizontal: 9, height: 26, borderRadius: 13, justifyContent: 'center', backgroundColor: `${lvl.color}22` }}>
            <Text style={{ color: lvl.color, fontWeight: '800', fontSize: 12 }}>{lvl.label}</Text>
          </View>
        </View>
        {b.injury_risk.notes.map((n, i) => (
          <View key={i} style={{ flexDirection: 'row', gap: 8 }}>
            <Text style={{ color: lvl.color }}>•</Text>
            <Text style={{ color: C.text, flex: 1, lineHeight: 20 }}>{n}</Text>
          </View>
        ))}
        {b.injury_risk.data_gaps.length > 0 && (
          <View style={{ gap: 8 }}>
            <Text style={{ color: C.muted, fontSize: 12.5 }}>Daha net değerlendirme için eksik testler:</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {b.injury_risk.data_gaps.map((g) => (
                <View key={g} style={{ paddingHorizontal: 10, height: 28, borderRadius: 14, justifyContent: 'center', borderWidth: 1, borderColor: C.lineSoft, backgroundColor: C.glass }}>
                  <Text style={{ color: C.text, fontSize: 12.5 }}>{g}</Text>
                </View>
              ))}
            </View>
          </View>
        )}
        <Text style={{ color: C.faint, fontSize: 11.5, lineHeight: 16 }}>
          Bu bölüm tıbbi değerlendirme değildir. Ağrı veya şikâyet varsa sağlık profesyoneline danışın.
        </Text>
      </Glass>

      {b.next_tests.length > 0 && <ListCard icon="tests" color={C.purpleSoft} title="Sonraki ölçüm için" items={b.next_tests} />}

      {rep.sources.length > 0 && (
        <Text style={{ color: C.faint, fontSize: 11.5, lineHeight: 16, paddingHorizontal: 4 }}>
          Kaynak: {rep.sources.map((s) => `${s.test} (protokol v${s.protocol_version}, ${s.result_ids.length} sonuç)`).join(', ')}.
          {rep.ai ? ' Değerleri uygulama hesapladı, metni yapay zeka yazdı.' : rep.generator === 'demo' ? ' Demo verisi; gerçek sunucuda metni yapay zeka yazar.' : ''}
        </Text>
      )}
    </>
  );
}

function Header({ icon, color, title }: { icon: IconName; color: string; title: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <Icon name={icon} size={19} color={color} />
      <Text style={{ color: C.text, fontWeight: '800', fontSize: 16 }}>{title}</Text>
    </View>
  );
}

function ListCard({ icon, color, title, items }: { icon: IconName; color: string; title: string; items: string[] }) {
  return (
    <Glass style={{ gap: 10 }}>
      <Header icon={icon} color={color} title={title} />
      {items.map((t, i) => (
        <View key={i} style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: color, marginTop: 8 }} />
          <Text style={{ color: C.text, flex: 1, lineHeight: 21 }}>{t}</Text>
        </View>
      ))}
    </Glass>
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
          <LinearGradient colors={[C.lime, C.cyan, 'rgba(122,43,135,0)']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ flex: 1, borderRadius: 38 }} />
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
