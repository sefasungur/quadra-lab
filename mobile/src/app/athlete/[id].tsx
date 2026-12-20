import { Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Text, View } from 'react-native';

import { ProgressChart } from '../../components/ProgressChart';
import { Avatar, Card, H2, Loading, P, Row, Screen } from '../../components/ui';
import { useApp } from '../../lib/app-state';
import { C, fmtDate, heightOf } from '../../lib/theme';
import type { Athlete, Result, TeamSummary } from '../../lib/types';

/** Sporcu profili: tarihli sonuçlar, gelişim grafiği, takım medyanı (dönem + örneklem ile). */
export default function AthleteScreen() {
  const { id, teamId } = useLocalSearchParams<{ id: string; teamId?: string }>();
  const { api } = useApp();
  const [data, setData] = useState<{ athlete: Athlete; results: Result[] } | null>(null);
  const [team, setTeam] = useState<TeamSummary | null>(null);

  useFocusEffect(useCallback(() => {
    api.athleteResults(id).then(setData);
    if (teamId) api.teamSummary(teamId).then(setTeam).catch(() => {});
  }, [api, id, teamId]));
  if (!data) return <Loading />;

  const rs = data.results;
  const last = rs[rs.length - 1];
  const prev = rs[rs.length - 2];
  const lastH = heightOf(last?.metrics);
  const prevH = heightOf(prev?.metrics);
  const g = team?.groups[0];
  const delta = lastH != null && prevH != null ? Math.round((lastH - prevH) * 10) / 10 : null;
  const vsMedian = lastH != null && g ? Math.round((lastH - g.median) * 10) / 10 : null;

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Sporcu' }} />
      <Row>
        <Avatar name={data.athlete.name} number={data.athlete.jersey_number} size={56} />
        <View>
          <Text style={{ color: C.text, fontSize: 22, fontWeight: '800' }}>{data.athlete.name}</Text>
          <P muted>{data.athlete.birth_year ?? ''}</P>
        </View>
      </Row>

      <Card>
        <P muted>Son CMJ {last ? `· ${fmtDate(last.measured_at)}` : ''}</P>
        <Row style={{ alignItems: 'flex-end', gap: 14 }}>
          <Text style={{ color: C.lime, fontSize: 40, fontWeight: '900' }}>{lastH ?? '–'}<Text style={{ fontSize: 18 }}> cm</Text></Text>
          {delta != null && (
            <Text style={{ color: delta >= 0 ? C.lime : C.danger, fontWeight: '800', marginBottom: 8 }}>
              {delta >= 0 ? '▲' : '▼'} {Math.abs(delta)} cm önceki ölçüme göre
            </Text>
          )}
        </Row>
        {vsMedian != null && g && (
          <P muted>Takım medyanının {Math.abs(vsMedian)} cm {vsMedian >= 0 ? 'üzerinde' : 'altında'} (n = {g.n}, {fmtDate(g.period.from)} – {fmtDate(g.period.to)})</P>
        )}
      </Card>

      <Card>
        <H2>Gelişim</H2>
        <ProgressChart points={rs.map((r) => ({ date: r.measured_at, value: heightOf(r.metrics) ?? 0 }))} median={g?.median} />
      </Card>

      <H2>Ölçümler</H2>
      {rs.slice().reverse().map((r) => (
        <Card key={r.id} style={{ paddingVertical: 10 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <View>
              <Text style={{ color: C.text, fontWeight: '600' }}>{fmtDate(r.measured_at)}</Text>
              <P muted style={{ fontSize: 13 }}>CMJ protokol v{r.protocol_version} · {r.valid_attempts} geçerli deneme{r.revision > 1 ? ` · düzeltildi (r${r.revision})` : ''}</P>
            </View>
            <Text style={{ color: C.text, fontSize: 18, fontWeight: '800' }}>{heightOf(r.metrics)} cm</Text>
          </Row>
        </Card>
      ))}
    </Screen>
  );
}
