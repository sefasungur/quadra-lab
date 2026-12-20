import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Icon } from '../../components/Icon';
import { Aura, Chips, Delta, Glass, SearchBar, TabScroll, TopBar } from '../../components/kit';
import { Avatar } from '../../components/ui';
import { useApp } from '../../lib/app-state';
import { C } from '../../lib/theme';
import type { AthleteRow, Team } from '../../lib/types';

type Sort = 'Ad' | 'Son CMJ' | 'Gelişim';

/** Sporcular: arama, grup filtresi, sıralama; son CMJ ve değişim. */
export default function Athletes() {
  const { api } = useApp();
  const router = useRouter();
  const [rows, setRows] = useState<AthleteRow[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [q, setQ] = useState('');
  const [team, setTeam] = useState('Tümü');
  const [sort, setSort] = useState<Sort>('Son CMJ');

  useFocusEffect(useCallback(() => {
    api.athletes().then(setRows).catch(() => {});
    api.teams().then(setTeams).catch(() => {});
  }, [api]));

  const delta = (a: AthleteRow) => (a.last_cmj && a.prev_cmj ? a.last_cmj.value - a.prev_cmj.value : null);
  const teamNames = ['Tümü', ...teams.map((t) => t.name)];
  const counts = useMemo(() => {
    const c: Record<string, number> = { Tümü: rows.length };
    rows.forEach((r) => (c[r.team_name] = (c[r.team_name] ?? 0) + 1));
    return c;
  }, [rows]);
  const list = rows
    .filter((a) => (team === 'Tümü' || a.team_name === team) && (!q || a.name.toLocaleLowerCase('tr').includes(q.toLocaleLowerCase('tr'))))
    .sort((a, b) => sort === 'Ad' ? a.name.localeCompare(b.name, 'tr')
      : sort === 'Son CMJ' ? (b.last_cmj?.value ?? -1) - (a.last_cmj?.value ?? -1)
      : (delta(b) ?? -99) - (delta(a) ?? -99));
  const best = Math.max(1, ...rows.map((r) => r.last_cmj?.value ?? 0));

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Aura />
      <TopBar title="Sporcular" />
      <TabScroll>
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <View style={{ flex: 1 }}><SearchBar value={q} onChange={setQ} placeholder="Sporcu ara" /></View>
          <Pressable onPress={() => router.push('/import')} accessibilityLabel="Excel ile sporcu ekle"
            style={{ height: 42, paddingHorizontal: 12, borderRadius: 14, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: C.surface, borderWidth: 1, borderColor: C.lineSoft }}>
            <Icon name="upload" size={16} color={C.lime} />
            <Text style={{ color: C.text, fontWeight: '800', fontSize: 13 }}>Excel</Text>
          </Pressable>
        </View>
        <Chips items={teamNames} value={team} onChange={setTeam} counts={counts} />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Icon name="sort" size={16} color={C.muted} />
          <Text style={{ color: C.muted, fontSize: 13 }}>Sırala</Text>
          {(['Son CMJ', 'Gelişim', 'Ad'] as Sort[]).map((s) => (
            <Text key={s} onPress={() => setSort(s)} style={{ color: sort === s ? C.lime : C.muted, fontWeight: sort === s ? '800' : '600', fontSize: 13, paddingHorizontal: 6 }}>{s}</Text>
          ))}
          <Text style={{ marginLeft: 'auto', color: C.faint, fontSize: 12 }}>{list.length} sporcu</Text>
        </View>
        {list.map((a, i) => (
          <Glass key={a.id} onPress={() => router.push(`/athlete/${a.id}?teamId=${a.team_id}`)} style={{ paddingVertical: 12, gap: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              {sort !== 'Ad' && <Text style={{ color: i < 3 ? C.lime : C.faint, width: 18, fontWeight: '900', fontVariant: ['tabular-nums'] }}>{i + 1}</Text>}
              <Avatar name={a.name} number={a.jersey_number} size={38} />
              <View style={{ flex: 1 }}>
                <Text style={{ color: C.text, fontSize: 15.5, fontWeight: '700' }}>{a.name}</Text>
                <Text style={{ color: C.muted, fontSize: 12 }}>{a.team_name} · {a.cmj_count} ölçüm</Text>
              </View>
              <View style={{ alignItems: 'flex-end', gap: 4 }}>
                <Text style={{ color: a.last_cmj ? C.text : C.faint, fontSize: 17, fontWeight: '800', fontVariant: ['tabular-nums'] }}>{a.last_cmj ? `${a.last_cmj.value}` : '–'}<Text style={{ color: C.muted, fontSize: 11 }}> cm</Text></Text>
                <Delta value={delta(a)} />
              </View>
            </View>
            {a.last_cmj && (
              <View style={{ height: 3, borderRadius: 2, backgroundColor: C.surface2 }}>
                <View style={{ height: 3, borderRadius: 2, width: `${(a.last_cmj.value / best) * 100}%`, backgroundColor: i < 3 && sort === 'Son CMJ' ? C.lime : C.faint }} />
              </View>
            )}
          </Glass>
        ))}
        {!list.length && <Text style={{ color: C.muted }}>Sporcu bulunamadı.</Text>}
      </TabScroll>
    </View>
  );
}
