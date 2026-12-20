import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useMemo, useState } from 'react';
import { Pressable, Text, View, useWindowDimensions } from 'react-native';

import { Icon } from '../../components/Icon';
import { Aura, Chips, Glass, Metric, SearchBar, SectionTitle, TabScroll, TopBar } from '../../components/kit';
import { MotionFigure } from '../../components/MotionFigure';
import { useApp } from '../../lib/app-state';
import { CATALOG, CATEGORIES, CatalogTest } from '../../lib/catalog';
import { C, fmtDate, glow } from '../../lib/theme';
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

  useFocusEffect(useCallback(() => {
    api.sessions().then(setSessions).catch(() => {});
    api.teams().then(setTeams).catch(() => {});
    api.athletes().then((as) => setCount(as.reduce((n, a) => n + a.cmj_count, 0))).catch(() => {});
  }, [api]));

  const list = useMemo(() => [...CATALOG].sort((a, b) => Number(b.active) - Number(a.active)).filter((t) =>
    (cat === 'Tümü' || t.category === cat) &&
    (!q || `${t.name} ${t.short} ${t.category}`.toLocaleLowerCase('tr').includes(q.toLocaleLowerCase('tr')))), [cat, q]);
  const counts = useMemo(() => {
    const c: Record<string, number> = { Tümü: CATALOG.length };
    CATALOG.forEach((t) => (c[t.category] = (c[t.category] ?? 0) + 1));
    return c;
  }, []);
  const open = sessions.find((s) => s.status === 'open');
  const [gridW, setGridW] = useState(Math.min(width, 440) - 36);
  const tileW = Math.max(120, (gridW - 12) / 2);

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
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Glass style={{ flex: 1, padding: 14 }}><Metric value={1} unit={`/ ${CATALOG.length}`} label="Aktif test" color={C.lime} size={24} /></Glass>
            <Glass style={{ flex: 1, padding: 14 }}><Metric value={teams.length} label="Grup" size={24} /></Glass>
            <Glass style={{ flex: 1, padding: 14 }}><Metric value={count ?? '–'} label="Ölçüm" size={24} /></Glass>
          </View>
        )}

        <SearchBar value={q} onChange={setQ} placeholder="Test ara" />
        <Chips items={CATEGORIES as any} value={cat as any} onChange={setCat as any} counts={counts as any} />

        <SectionTitle>Test kataloğu</SectionTitle>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }} onLayout={(e) => e.nativeEvent.layout.width > 200 && setGridW(e.nativeEvent.layout.width)}>
          {list.map((t) => <TestTile key={t.code} t={t} width={tileW} onPress={() => router.push(`/test/${t.code}`)} />)}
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

function TestTile({ t, width, onPress }: { t: CatalogTest; width: number; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [{ width, borderRadius: 22, overflow: 'hidden', borderWidth: 1,
      borderColor: t.active ? 'rgba(198,255,61,0.5)' : C.lineSoft, backgroundColor: C.surface,
      opacity: t.active ? 1 : 0.62 }, t.active && glow(C.lime, 14, 0.22), pressed && { transform: [{ scale: 0.97 }] }]}>
      <LinearGradient colors={t.active ? ['rgba(198,255,61,0.16)', 'rgba(13,20,34,0)'] : ['rgba(255,255,255,0.04)', 'rgba(13,20,34,0)']}
        style={{ alignItems: 'center', paddingTop: 8 }}>
        <MotionFigure motion={t.motion} size={width * 0.78} playing={t.active} dim={!t.active} />
      </LinearGradient>
      <View style={{ padding: 12, paddingTop: 4, gap: 3 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text style={{ color: t.active ? C.lime : C.faint, fontSize: 11.5, fontWeight: '800', fontVariant: ['tabular-nums'] }}>{t.no} · {t.category.toLocaleUpperCase('tr')}</Text>
          {t.active
            ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}><View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: C.lime }} /><Text style={{ color: C.lime, fontSize: 11, fontWeight: '800' }}>Aktif</Text></View>
            : <Icon name="lock" size={14} color={C.faint} />}
        </View>
        <Text style={{ color: t.active ? C.text : C.muted, fontSize: 15, fontWeight: '800' }} numberOfLines={2}>{t.name}</Text>
        <Text style={{ color: C.muted, fontSize: 11.5 }} numberOfLines={1}>{t.active ? t.output : 'Yakında'}</Text>
      </View>
    </Pressable>
  );
}
