import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useMemo, useState } from 'react';
import { Pressable, Text, View, useWindowDimensions } from 'react-native';

import { Icon } from '../../components/Icon';
import { Aura, Chips, Glass, Metric, SearchBar, SectionTitle, TabScroll, TopBar } from '../../components/kit';
import { MotionFigure } from '../../components/MotionFigure';
import { useApp } from '../../lib/app-state';
import { AdBanner } from '../../components/AdBanner';
import { CATEGORIES } from '../../lib/catalog';
import { LiveTest, useCatalog } from '../../lib/catalogStore';
import { C, fmtDate, glow, alpha } from '../../lib/theme';
import type { SessionListItem, Team } from '../../lib/types';

/** Ana ekran: testler kutu kutu. Aktif olmayan testler pasif görünür. */
export default function TestsHome() {
  const { api, me } = useApp();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const [cat, setCat] = useState<(typeof CATEGORIES)[number]>('Tümü');
  const [q, setQ] = useState('');
  const [sessions, setSessions] = useState<SessionListItem[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [count, setCount] = useState<number | null>(null);
  const CATALOG = useCatalog();

  useFocusEffect(useCallback(() => {
    api.sessions().then(setSessions).catch(() => {});
    api.teams().then(setTeams).catch(() => {});
    api.athletes().then((as) => setCount(as.reduce((n, a) => n + a.cmj_count, 0))).catch(() => {});
  }, [api]));

  const list = useMemo(() => [...CATALOG].sort((a, b) => Number(b.active) - Number(a.active)).filter((t) =>
    (cat === 'Tümü' || t.category === cat) &&
    (!q || `${t.name} ${t.short} ${t.category}`.toLocaleLowerCase('tr').includes(q.toLocaleLowerCase('tr')))), [CATALOG, cat, q]);
  const counts = useMemo(() => {
    const c: Record<string, number> = { Tümü: CATALOG.length };
    CATALOG.forEach((t) => (c[t.category] = (c[t.category] ?? 0) + 1));
    return c;
  }, [CATALOG]);
  const open = sessions.find((s) => s.status === 'open');
  const [gridW, setGridW] = useState(Math.min(width, 440) - 32);
  const tileW = Math.max(100, (gridW - 20) / 3);

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Aura />
      <TopBar title={`Merhaba, ${me?.name.split(' ')[0] ?? ''}`} />
      <TabScroll>
        {open ? (
          <Glass active onPress={() => router.push(`/session/${open.id}`)} style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
            <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: C.lime, ...glow(C.lime, 8, 0.9) }} />
            <View style={{ flex: 1 }}>
              <Text style={{ color: C.lime, fontSize: 12, fontWeight: '800' }}>CANLI OTURUM</Text>
              <Text style={{ color: C.text, fontSize: 16, fontWeight: '700' }}>{teams.find((t) => t.id === open.team_id)?.name} · CMJ · {open.participants} sporcu</Text>
            </View>
            <Icon name="chevron" color={C.lime} />
          </Glass>
        ) : (
          <Glass style={{ flexDirection: 'row', paddingVertical: 10, paddingHorizontal: 4 }}>
            {[
              { v: CATALOG.filter((t) => t.active).length, u: `/ ${CATALOG.length}`, l: 'Aktif test', c: C.lime },
              { v: teams.length, l: 'Grup' },
              { v: count ?? '–', l: 'Ölçüm' },
            ].map((m, i) => (
              <View key={m.l} style={{ flex: 1, alignItems: 'center', borderLeftWidth: i ? 1 : 0, borderColor: C.lineSoft }}>
                <Metric value={m.v} unit={m.u} label={m.l} color={m.c} size={20} />
              </View>
            ))}
          </Glass>
        )}

        <SearchBar value={q} onChange={setQ} placeholder="Test ara" />
        <Chips items={CATEGORIES as any} value={cat as any} onChange={setCat as any} counts={counts as any} />

        <AdBanner />

        <SectionTitle>Test kataloğu</SectionTitle>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }} onLayout={(e) => e.nativeEvent.layout.width > 200 && setGridW(e.nativeEvent.layout.width)}>
          {list.map((t) => <TestTile key={t.code} t={t} width={tileW} onPress={() => router.push(t.locked ? '/pro' : `/test/${t.code}`)} />)}
          {!list.length && <Text style={{ color: C.muted }}>Bu filtreyle test yok.</Text>}
        </View>

        {sessions.filter((s) => s.status !== 'open').length > 0 && (
          <>
            <SectionTitle action="Tümü" onAction={() => router.push('/sessions')}>Son oturumlar</SectionTitle>
            {sessions.filter((s) => s.status !== 'open').slice(0, 3).map((s) => (
              <Glass key={s.id} onPress={() => router.push(`/session/${s.id}/summary`)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 }}>
                <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: C.limeSoft, alignItems: 'center', justifyContent: 'center' }}>
                  <Text style={{ color: C.lime, fontWeight: '900', fontSize: 12 }}>CMJ</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: C.text, fontWeight: '700' }}>{teams.find((x) => x.id === s.team_id)?.name}</Text>
                  <Text style={{ color: C.muted, fontSize: 12.5 }}>{fmtDate(s.session_date)} · {s.participants} sporcu</Text>
                </View>
                <Icon name="chevron" size={18} color={C.muted} />
              </Glass>
            ))}
          </>
        )}
      </TabScroll>
    </View>
  );
}

function TestTile({ t, width, onPress }: { t: LiveTest; width: number; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [{ width, borderRadius: 16, overflow: 'hidden', borderWidth: 1,
      borderColor: t.active ? alpha(C.lime, 0.5) : C.lineSoft, backgroundColor: C.surface,
      opacity: t.active ? 1 : 0.62 }, t.active && glow(C.lime, 14, 0.22), pressed && { transform: [{ scale: 0.97 }] }]}>
      <LinearGradient colors={t.active ? [alpha(C.lime, 0.16), alpha(C.surface, 0)] : [C.glass, alpha(C.surface, 0)]}
        style={{ alignItems: 'center', paddingTop: 4 }}>
        <MotionFigure motion={t.motion} size={width * 0.72} playing={t.active} dim={!t.active} />
      </LinearGradient>
      <View style={{ padding: 9, paddingTop: 2, gap: 2 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text style={{ color: t.active ? C.lime : C.faint, fontSize: 10.5, fontWeight: '800', letterSpacing: 0.3 }} numberOfLines={1}>{t.category.toLocaleUpperCase('tr')}</Text>
          {t.locked
            ? <View style={{ paddingHorizontal: 5, paddingVertical: 1, borderRadius: 5, backgroundColor: alpha(C.purple, 0.22) }}>
                <Text style={{ color: C.purpleSoft, fontSize: 9, fontWeight: '900' }}>PRO</Text>
              </View>
            : t.active
            ? <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: C.lime, ...glow(C.lime, 6, 0.8) }} />
            : <Icon name="lock" size={12} color={C.faint} />}
        </View>
        <Text style={{ color: t.active ? C.text : C.muted, fontSize: 13, fontWeight: '800', lineHeight: 16 }} numberOfLines={2}>{t.active ? t.name : t.short}</Text>
      </View>
    </Pressable>
  );
}
