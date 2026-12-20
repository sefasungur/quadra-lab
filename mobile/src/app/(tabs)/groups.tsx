import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useMemo, useState } from 'react';
import { Text, View } from 'react-native';

import { AdBanner } from '../../components/AdBanner';
import { Icon } from '../../components/Icon';
import { Aura, Chips, Glass, SearchBar, TabScroll, TopBar } from '../../components/kit';
import { useApp } from '../../lib/app-state';
import { C, fmtDate } from '../../lib/theme';
import type { AthleteRow, SessionListItem, Team } from '../../lib/types';

/** Gruplar: arama, yaş grubu filtresi, sıralama. */
export default function Groups() {
  const { api } = useApp();
  const router = useRouter();
  const [teams, setTeams] = useState<Team[]>([]);
  const [athletes, setAthletes] = useState<AthleteRow[]>([]);
  const [sessions, setSessions] = useState<SessionListItem[]>([]);
  const [q, setQ] = useState('');
  const [age, setAge] = useState('Tümü');
  const [sort, setSort] = useState<'Ad' | 'Kadro' | 'Medyan'>('Ad');

  useFocusEffect(useCallback(() => {
    api.teams().then(setTeams);
    api.athletes().then(setAthletes).catch(() => {});
    api.sessions().then(setSessions).catch(() => {});
  }, [api]));

  const ages = useMemo(() => ['Tümü', ...Array.from(new Set(teams.map((t) => t.age_group).filter(Boolean) as string[]))], [teams]);
  const stats = useMemo(() => {
    const m: Record<string, { median: number | null; n: number; last?: string }> = {};
    for (const t of teams) {
      const vals = athletes.filter((a) => a.team_id === t.id && a.last_cmj).map((a) => a.last_cmj!.value).sort((a, b) => a - b);
      const med = vals.length ? (vals.length % 2 ? vals[(vals.length - 1) / 2] : (vals[vals.length / 2 - 1] + vals[vals.length / 2]) / 2) : null;
      const last = sessions.filter((s) => s.team_id === t.id).map((s) => s.session_date).sort().pop();
      m[t.id] = { median: med != null ? Math.round(med * 10) / 10 : null, n: vals.length, last };
    }
    return m;
  }, [teams, athletes, sessions]);
  const maxMed = Math.max(1, ...Object.values(stats).map((s) => s.median ?? 0));

  const list = teams
    .filter((t) => (age === 'Tümü' || t.age_group === age) && (!q || t.name.toLocaleLowerCase('tr').includes(q.toLocaleLowerCase('tr'))))
    .sort((a, b) => sort === 'Ad' ? a.name.localeCompare(b.name, 'tr')
      : sort === 'Kadro' ? (b.athlete_count ?? 0) - (a.athlete_count ?? 0)
      : (stats[b.id]?.median ?? 0) - (stats[a.id]?.median ?? 0));

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Aura />
      <TopBar title="Gruplar" />
      <TabScroll>
        <AdBanner />
        <SearchBar value={q} onChange={setQ} placeholder="Grup ara" />
        <Chips items={ages} value={age} onChange={setAge} />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Icon name="sort" size={16} color={C.muted} />
          <Text style={{ color: C.muted, fontSize: 13 }}>Sırala</Text>
          {(['Ad', 'Kadro', 'Medyan'] as const).map((s) => (
            <Text key={s} onPress={() => setSort(s)} style={{ color: sort === s ? C.lime : C.muted, fontWeight: sort === s ? '800' : '600', fontSize: 13, paddingHorizontal: 6 }}>{s}</Text>
          ))}
        </View>
        {list.map((t) => {
          const st = stats[t.id];
          return (
            <Glass key={t.id} onPress={() => router.push(`/team/${t.id}`)} style={{ gap: 12 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <View style={{ width: 48, height: 48, borderRadius: 14, backgroundColor: C.surface2, borderWidth: 1, borderColor: C.lineSoft, alignItems: 'center', justifyContent: 'center' }}>
                  <Text style={{ color: C.lime, fontWeight: '900' }}>{t.age_group ?? '—'}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: C.text, fontSize: 17, fontWeight: '800' }}>{t.name}</Text>
                  <Text style={{ color: C.muted, fontSize: 12.5 }}>{t.athlete_count ?? 0} sporcu{st?.last ? ` · son test ${fmtDate(st.last)}` : ''}</Text>
                </View>
                <Icon name="chevron" size={18} color={C.muted} />
              </View>
              <View style={{ gap: 6 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <Text style={{ color: C.muted, fontSize: 12 }}>CMJ medyanı{st?.n ? ` · n=${st.n}` : ''}</Text>
                  <Text style={{ color: st?.median ? C.text : C.faint, fontSize: 13, fontWeight: '800', fontVariant: ['tabular-nums'] }}>{st?.median ? `${st.median} cm` : 'veri yok'}</Text>
                </View>
                <View style={{ height: 6, borderRadius: 3, backgroundColor: C.surface2, overflow: 'hidden' }}>
                  <View style={{ height: 6, width: `${((st?.median ?? 0) / maxMed) * 100}%`, backgroundColor: C.lime, borderRadius: 3 }} />
                </View>
              </View>
            </Glass>
          );
        })}
        {!list.length && <Text style={{ color: C.muted }}>Grup bulunamadı.</Text>}
      </TabScroll>
    </View>
  );
}
