import { LinearGradient } from 'expo-linear-gradient';
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { AgeBar } from '../../components/AgeBar';
import { Icon } from '../../components/Icon';
import { Aura, Delta, Glass, SectionTitle } from '../../components/kit';
import { MotionFigure } from '../../components/MotionFigure';
import { ProgressChart } from '../../components/ProgressChart';
import { Loading } from '../../components/ui';
import { useApp } from '../../lib/app-state';
import { useCatalog } from '../../lib/catalogStore';
import { C, fmtDate, glow, alpha } from '../../lib/theme';
import type { AthleteProfile, AthleteReport } from '../../lib/types';

const fmt = (v: number) => String(Math.round(v * 10) / 10).replace('.', ',');

/** Sporcu profili: tüm testler tek yerde, yaş grubu karşılaştırması ve yapay zeka raporu. */
export default function AthleteScreen() {
  const CATALOG = useCatalog();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { api } = useApp();
  const router = useRouter();
  const [p, setP] = useState<AthleteProfile | null>(null);
  const [reports, setReports] = useState<AthleteReport[]>([]);

  useFocusEffect(useCallback(() => {
    api.athleteProfile(id).then(setP);
    api.reports(id).then(setReports).catch(() => {});
  }, [api, id]));
  if (!p) return <Loading />;

  const cmj = p.tests.find((t) => t.code === 'cmj');
  const last = cmj?.latest;
  const delta = last && cmj?.previous ? last.value - cmj.previous.value : null;
  const ag = cmj?.age_group;
  const ini = `${p.athlete.first_name[0] ?? ''}${p.athlete.last_name[0] ?? ''}`;

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Stack.Screen options={{ title: '', headerTransparent: true, headerStyle: { backgroundColor: alpha(C.bg, 0.7) } }} />
      <Aura />
      <ScrollView contentContainerStyle={{ padding: 16, paddingTop: 92, gap: 12, paddingBottom: 40 }}>
        {/* Kimlik */}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <View style={[{ borderRadius: 18 }, glow(C.lime, 14, C.scheme === 'dark' ? 0.3 : 0.15)]}>
            <LinearGradient colors={[C.lime, C.cyan]} style={{ width: 56, height: 56, borderRadius: 18, padding: 2 }}>
              <View style={{ flex: 1, borderRadius: 16, backgroundColor: C.surface2, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ color: C.text, fontSize: 19, fontWeight: '900' }}>{ini}</Text>
              </View>
            </LinearGradient>
            {p.athlete.jersey_number != null && (
              <View style={{ position: 'absolute', right: -6, bottom: -6, minWidth: 24, height: 24, borderRadius: 12, paddingHorizontal: 5, backgroundColor: C.lime, alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: C.bg }}>
                <Text style={{ color: C.limeInk, fontWeight: '900', fontSize: 12 }}>{p.athlete.jersey_number}</Text>
              </View>
            )}
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ color: C.text, fontSize: 21, fontWeight: '900', letterSpacing: -0.4 }} numberOfLines={1}>{p.athlete.name}</Text>
            <Text style={{ color: C.muted, marginTop: 1, fontSize: 13 }}>
              {[p.team?.name, p.athlete.age != null ? `${p.athlete.age} yaş` : null, p.athlete.birth_year ? `${p.athlete.birth_year} doğumlu` : null].filter(Boolean).join(' · ')}
            </Text>
          </View>
        </View>

        {/* Öne çıkan metrikler */}
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Stat label="Son CMJ" value={last ? fmt(last.value) : '–'} unit="cm" accent>
            <Delta value={delta} />
          </Stat>
          <Stat label="Kişisel en iyi" value={cmj?.personal_best != null ? fmt(cmj.personal_best) : '–'} unit="cm" />
          <Stat label={ag ? `${ag.age} yaş dilimi` : 'Yaş dilimi'} value={ag?.percentile != null ? `%${ag.percentile}` : '–'} />
        </View>

        {/* Yapay zeka raporu */}
        <Glass onPress={() => router.push(`/report/${p.athlete.id}`)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12,
          backgroundColor: alpha(C.purple, C.scheme === 'dark' ? 0.16 : 0.06), borderColor: alpha(C.purpleSoft, 0.35) }}>
          <View style={{ width: 38, height: 38, borderRadius: 12, backgroundColor: alpha(C.lime, 0.14), alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="sparkle" size={20} color={C.lime} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ color: C.text, fontWeight: '800', fontSize: 15 }}>Yapay zeka gelişim raporu</Text>
            <Text style={{ color: C.muted, fontSize: 12.5 }} numberOfLines={1}>
              {reports[0] ? `${fmtDate(reports[0].created_at)} · ${reports[0].report.headline}` : 'Öneriler, sakatlık riski, PDF olarak paylaş'}
            </Text>
          </View>
          <Icon name="chevron" size={18} color={C.muted} />
        </Glass>

        {/* CMJ ayrıntısı */}
        {cmj?.results && (
          <Glass style={{ gap: 12 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <Text style={{ color: C.text, fontWeight: '800', fontSize: 16 }}>Dikey sıçrama gelişimi</Text>
              <Text style={{ color: C.muted, fontSize: 12 }}>{cmj.results.length} ölçüm</Text>
            </View>
            <ProgressChart points={cmj.results.map((r) => ({ date: r.measured_at, value: r.value }))} median={cmj.team?.median} />
            {cmj.team && (
              <Text style={{ color: C.muted, fontSize: 12.5 }}>
                Kesikli çizgi takım medyanı: {fmt(cmj.team.median)} cm · n = {cmj.team.n} · {fmtDate(cmj.team.period.from)} – {fmtDate(cmj.team.period.to)}
              </Text>
            )}
          </Glass>
        )}

        {/* Yaş grubu karşılaştırması */}
        {cmj?.results && last && (
          <Glass style={{ gap: 12 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Icon name="target" size={18} color={C.cyan} />
              <Text style={{ color: C.text, fontWeight: '800', fontSize: 16, flex: 1 }}>Yaş grubuna göre</Text>
              {ag && <Text style={{ color: C.muted, fontSize: 12 }}>{ag.age} yaş · n = {ag.n}</Text>}
            </View>
            {ag ? (
              <>
                <AgeBar stat={ag} value={last.value} />
                <Text style={{ color: C.muted, fontSize: 12.5, lineHeight: 18 }}>
                  {ag.percentile != null
                    ? `Kulüpteki ${ag.age} yaşındaki ${ag.n} sporcunun %${ag.percentile}'inden daha yüksek sıçradı.`
                    : `Yüzdelik için en az 5 sporcu gerekiyor; şimdilik yalnız medyan gösteriliyor.`}
                  {` Son 12 ay, aynı protokol (v${ag.protocol_version}), ${fmtDate(ag.period.from)} – ${fmtDate(ag.period.to)}.`}
                </Text>
              </>
            ) : (
              <Text style={{ color: C.muted }}>Doğum yılı girilmediği için yaş grubu karşılaştırması yapılamıyor.</Text>
            )}
          </Glass>
        )}

        {/* Tüm testler */}
        <SectionTitle>Test profili · {p.measured_count}/{p.tests.length}</SectionTitle>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {p.tests.map((t) => {
            const cat = CATALOG.find((c) => c.code === t.code);
            return (
              <View key={t.code} style={{ width: '23.3%', borderRadius: 14, padding: 7, gap: 2, backgroundColor: t.measured ? C.surface : alpha(C.surface, 0.55),
                borderWidth: 1, borderColor: t.measured ? alpha(C.lime, 0.35) : C.lineSoft }}>
                <View style={{ alignItems: 'center', opacity: t.measured ? 1 : 0.35 }}>
                  <MotionFigure motion={cat?.motion ?? 'cmj'} size={40} playing={false} dim={!t.measured} showGround={false} />
                </View>
                <Text style={{ color: t.measured ? C.text : C.faint, fontWeight: '800', fontSize: 11 }} numberOfLines={1}>{cat?.short ?? t.name}</Text>
                <Text style={{ color: t.measured ? C.lime : C.faint, fontSize: 11, fontWeight: '700' }} numberOfLines={1}>
                  {t.measured && t.latest ? `${fmt(t.latest.value)} ${t.metric?.unit ?? ''}` : '—'}
                </Text>
              </View>
            );
          })}
        </View>

        {/* Ölçümler */}
        {cmj?.results && (
          <>
            <SectionTitle>Ölçümler</SectionTitle>
            <Glass style={{ paddingVertical: 2 }}>
              {cmj.results.slice().reverse().map((r, i) => (
                <View key={r.result_id} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderColor: C.lineSoft }}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: C.text, fontWeight: '700', fontSize: 14 }}>{fmtDate(r.measured_at)}</Text>
                    <Text style={{ color: C.muted, fontSize: 12 }}>CMJ v{r.protocol_version} · {r.valid_attempts} geçerli deneme{r.revision > 1 ? ` · düzeltildi (r${r.revision})` : ''}</Text>
                  </View>
                  <Text style={{ color: C.text, fontSize: 17, fontWeight: '900' }}>{fmt(r.value)}<Text style={{ color: C.muted, fontSize: 12 }}> cm</Text></Text>
                </View>
              ))}
            </Glass>
          </>
        )}
      </ScrollView>
    </View>
  );
}

function Stat({ label, value, unit, accent, children }: { label: string; value: string; unit?: string; accent?: boolean; children?: React.ReactNode }) {
  return (
    <Glass active={accent} style={{ flex: 1, padding: 10, gap: 2 }}>
      <Text style={{ color: C.muted, fontSize: 11.5, fontWeight: '700' }} numberOfLines={1}>{label}</Text>
      <Text style={{ color: accent ? C.lime : C.text, fontSize: 20, fontWeight: '900', letterSpacing: -0.5 }}>
        {value}{unit && value !== '–' ? <Text style={{ fontSize: 13, color: C.muted }}> {unit}</Text> : null}
      </Text>
      {children}
    </Glass>
  );
}
