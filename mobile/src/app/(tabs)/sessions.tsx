import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Text, View } from 'react-native';

import { AdBanner } from '../../components/AdBanner';
import { Icon } from '../../components/Icon';
import { Aura, Chips, Glass, TabScroll, TopBar } from '../../components/kit';
import { useApp } from '../../lib/app-state';
import { C, fmtDate, glow } from '../../lib/theme';
import type { SessionListItem, Team } from '../../lib/types';

/** Oturumlar: devam eden / tamamlanan, grup filtresi. */
export default function Sessions() {
  const { api } = useApp();
  const router = useRouter();
  const [rows, setRows] = useState<SessionListItem[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [state, setState] = useState<'Tümü' | 'Devam eden' | 'Tamamlanan'>('Tümü');
  const [team, setTeam] = useState('Tüm gruplar');

  useFocusEffect(useCallback(() => {
    api.sessions().then(setRows).catch(() => {});
    api.teams().then(setTeams).catch(() => {});
  }, [api]));

  const tname = (id: string) => teams.find((t) => t.id === id)?.name ?? '';
  const list = rows.filter((s) =>
    (state === 'Tümü' || (state === 'Devam eden' ? s.status === 'open' : s.status !== 'open')) &&
    (team === 'Tüm gruplar' || tname(s.team_id) === team));

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Aura />
      <TopBar title="Oturumlar" />
      <TabScroll>
        <AdBanner />
        <Chips items={['Tümü', 'Devam eden', 'Tamamlanan'] as const as any} value={state as any} onChange={setState as any}
          counts={{ Tümü: rows.length, 'Devam eden': rows.filter((s) => s.status === 'open').length, Tamamlanan: rows.filter((s) => s.status !== 'open').length } as any} />
        <Chips items={['Tüm gruplar', ...teams.map((t) => t.name)]} value={team} onChange={setTeam} />
        {list.map((s) => {
          const live = s.status === 'open';
          return (
            <Glass key={s.id} active={live} onPress={() => router.push(live ? `/session/${s.id}` : `/session/${s.id}/summary`)}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
              <View style={{ alignItems: 'center', width: 46 }}>
                <Text style={{ color: live ? C.lime : C.text, fontSize: 22, fontWeight: '900', fontVariant: ['tabular-nums'] }}>{new Date(s.session_date).getDate()}</Text>
                <Text style={{ color: C.muted, fontSize: 11, fontWeight: '700' }}>{new Date(s.session_date).toLocaleDateString('tr-TR', { month: 'short' }).toLocaleUpperCase('tr')}</Text>
              </View>
              <View style={{ width: 1, alignSelf: 'stretch', backgroundColor: C.lineSoft }} />
              <View style={{ flex: 1, gap: 2 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  {live && <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: C.lime, ...glow(C.lime, 6, 0.9) }} />}
                  <Text style={{ color: live ? C.lime : C.muted, fontSize: 11.5, fontWeight: '800' }}>{live ? 'DEVAM EDİYOR' : 'TAMAMLANDI'}</Text>
                </View>
                <Text style={{ color: C.text, fontSize: 16, fontWeight: '800' }}>{tname(s.team_id)} · Dikey sıçrama</Text>
                <Text style={{ color: C.muted, fontSize: 12.5 }}>{s.participants} sporcu · {fmtDate(s.session_date)}</Text>
              </View>
              <Icon name="chevron" size={18} color={live ? C.lime : C.muted} />
            </Glass>
          );
        })}
        {!list.length && <Text style={{ color: C.muted }}>Bu filtreyle oturum yok.</Text>}
      </TabScroll>
    </View>
  );
}
