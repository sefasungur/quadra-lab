import { LinearGradient } from 'expo-linear-gradient';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '../../components/Icon';
import { Glass, SectionTitle } from '../../components/kit';
import { MotionFigure } from '../../components/MotionFigure';
import { Button } from '../../components/ui';
import { useApp } from '../../lib/app-state';
import { useCatalog } from '../../lib/catalogStore';
import { C, glow, alpha } from '../../lib/theme';
import type { Team } from '../../lib/types';

const CMJ_STEPS = [
  'Telefonu yana, 2–3 m uzağa ve ayak hizasına sabitle.',
  'Sporcu ellerini beline koyar, dik durur.',
  'Kayda bas; sporcu 1 sn bekler, hızla çöküp sıçrar. Telefon inişi algılayıp kaydı kendisi bitirir.',
  'Ayak uçlarıyla, dizler gergin iner; 1 sn sabit kalır.',
];

/** Test detayı: büyük hareket animasyonu, ölçüm çıktısı, protokol, grup seçip oturum başlatma. */
export default function TestDetail() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const CATALOG = useCatalog();
  const t = CATALOG.find((x) => x.code === code) ?? CATALOG.find((x) => x.code === 'cmj') ?? CATALOG[0];
  const { api } = useApp();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [teams, setTeams] = useState<Team[]>([]);
  const [team, setTeam] = useState<string | null>(null);
  const [playing, setPlaying] = useState(true);

  useEffect(() => {
    api.teams().then((ts) => {
      setTeams(ts);
      setTeam(ts.find((x) => (x.athlete_count ?? 0) > 0)?.id ?? ts[0]?.id ?? null);
    });
  }, [api]);

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Stack.Screen options={{ headerShown: false }} />
      <ScrollView contentContainerStyle={{ paddingBottom: 140 }}>
        <LinearGradient colors={t.active ? [alpha(C.purple, 0.55), alpha(C.bg, 1)] : [alpha(C.muted, 0.25), alpha(C.bg, 1)]}
          style={{ paddingTop: insets.top + 8, paddingHorizontal: 18, paddingBottom: 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Pressable onPress={() => router.back()} style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: C.glass, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: C.lineSoft }}>
              <View style={{ transform: [{ rotate: '180deg' }] }}><Icon name="chevron" size={20} color={C.text} /></View>
            </Pressable>
            <Text style={{ color: C.muted, fontWeight: '800', letterSpacing: 1, fontSize: 12 }}>TEST {t.no}</Text>
            <Pressable onPress={() => setPlaying(!playing)} style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: C.glass, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: C.lineSoft }}>
              {playing ? <Text style={{ color: C.text, fontWeight: '900', fontSize: 14 }}>❚❚</Text> : <Icon name="play" size={18} color={C.text} />}
            </Pressable>
          </View>
          <View style={{ alignItems: 'center', marginTop: 6 }}>
            <MotionFigure motion={t.motion} size={300} playing={playing} accent={t.active ? C.lime : C.purpleSoft} />
          </View>
          <Text style={{ color: t.active ? C.lime : C.purpleSoft, fontWeight: '800', fontSize: 12.5 }}>{t.category.toLocaleUpperCase('tr')}{t.active ? ' · AKTİF' : ' · YAKINDA'}</Text>
          <Text style={{ color: C.text, fontSize: 30, fontWeight: '900', letterSpacing: -0.6, marginTop: 2 }}>{t.name}</Text>
          <Text style={{ color: C.muted2, fontSize: 15, lineHeight: 21, marginTop: 6 }}>{t.desc}</Text>
        </LinearGradient>

        <View style={{ paddingHorizontal: 18, gap: 14 }}>
          <Glass style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: C.limeSoft, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="trend" size={20} color={C.lime} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ color: C.muted, fontSize: 12 }}>Ölçüm çıktısı</Text>
              <Text style={{ color: C.text, fontSize: 15, fontWeight: '700' }}>{t.output}</Text>
            </View>
          </Glass>

          {t.active ? (
            <>
              <SectionTitle>Nasıl yapılır</SectionTitle>
              <Glass style={{ gap: 12 }}>
                {CMJ_STEPS.map((s, i) => (
                  <View key={i} style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start' }}>
                    <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: i === 2 ? C.lime : C.surface2, alignItems: 'center', justifyContent: 'center' }}>
                      <Text style={{ color: i === 2 ? C.limeInk : C.lime, fontWeight: '900', fontSize: 12 }}>{i + 1}</Text>
                    </View>
                    <Text style={{ color: C.text, fontSize: 15, flex: 1, lineHeight: 21 }}>{s}</Text>
                  </View>
                ))}
              </Glass>
              <SectionTitle>Grup seç</SectionTitle>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
                {teams.map((x) => {
                  const on = x.id === team;
                  return (
                    <Pressable key={x.id} onPress={() => setTeam(x.id)} style={[{ paddingHorizontal: 16, paddingVertical: 12, borderRadius: 16, borderWidth: 1,
                      borderColor: on ? C.lime : C.lineSoft, backgroundColor: on ? C.limeSoft : C.surface }, on && glow(C.lime, 10, 0.25)]}>
                      <Text style={{ color: C.text, fontWeight: '800' }}>{x.name}</Text>
                      <Text style={{ color: C.muted, fontSize: 12 }}>{x.athlete_count ?? 0} sporcu</Text>
                    </Pressable>
                  );
                })}
              </View>
            </>
          ) : (
            <Glass style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
              <Icon name="lock" size={22} color={C.purpleSoft} />
              <Text style={{ color: C.muted, flex: 1, lineHeight: 20 }}>Bu test sonraki teslimlerde açılacak. Pilot yalnız dikey sıçrama ile yapılıyor.</Text>
            </Glass>
          )}
        </View>
      </ScrollView>
      <View style={{ position: 'absolute', left: 18, right: 18, bottom: Math.max(insets.bottom, 14) + 4 }}>
        {t.active
          ? <Button title="Oturumu başlat" disabled={!team} onPress={() => router.push(`/session/new?teamId=${team}`)} style={glow(C.lime, 16, 0.45)} />
          : <Button title="Yakında" kind="secondary" disabled />}
      </View>
    </View>
  );
}
