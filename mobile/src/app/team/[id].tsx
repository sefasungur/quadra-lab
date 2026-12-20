import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Text, TextInput, View } from 'react-native';

import { Avatar, Button, Card, ErrorText, H2, P, Row, Screen, s } from '../../components/ui';
import { useApp } from '../../lib/app-state';
import { C, fmtDate } from '../../lib/theme';
import type { Athlete, Team, TeamSummary } from '../../lib/types';

export default function TeamScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { api } = useApp();
  const router = useRouter();
  const [team, setTeam] = useState<Team | null>(null);
  const [athletes, setAthletes] = useState<Athlete[]>([]);
  const [summary, setSummary] = useState<TeamSummary | null>(null);
  const [adding, setAdding] = useState(false);
  const [first, setFirst] = useState('');
  const [last, setLast] = useState('');
  const [num, setNum] = useState('');
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(() => {
    api.teams().then((ts) => setTeam(ts.find((t) => t.id === id) ?? null));
    api.teamAthletes(id).then(setAthletes);
    api.teamSummary(id).then(setSummary).catch(() => {});
  }, [api, id]);
  useFocusEffect(load);

  async function addAthlete() {
    setErr(null);
    try {
      await api.createAthlete({ first_name: first.trim(), last_name: last.trim(), jersey_number: num ? Number(num) : undefined, team_id: id });
      setFirst(''); setLast(''); setNum(''); setAdding(false);
      load();
    } catch (e: any) {
      setErr(e.message);
    }
  }

  const g = summary?.groups[0];
  return (
    <Screen>
      <Stack.Screen options={{ title: team?.name ?? 'Takım' }} />
      <Button title="CMJ oturumu başlat" onPress={() => router.push(`/session/new?teamId=${id}`)} />
      {g && (
        <Card>
          <P muted>Takım medyanı · CMJ</P>
          <Text style={{ color: C.lime, fontSize: 32, fontWeight: '800' }}>{g.median} cm</Text>
          <P muted>n = {g.n} sporcu · {fmtDate(g.period.from)} – {fmtDate(g.period.to)} · protokol v{g.protocol_version}</P>
        </Card>
      )}
      <Row style={{ justifyContent: 'space-between' }}>
        <H2>Kadro ({athletes.length})</H2>
        <Text style={{ color: C.lime, fontWeight: '700' }} onPress={() => setAdding(!adding)}>{adding ? 'Kapat' : '+ Sporcu ekle'}</Text>
      </Row>
      {adding && (
        <Card>
          <TextInput style={s.input} placeholder="Ad" placeholderTextColor={C.muted} value={first} onChangeText={setFirst} />
          <TextInput style={s.input} placeholder="Soyad" placeholderTextColor={C.muted} value={last} onChangeText={setLast} />
          <TextInput style={s.input} placeholder="Forma no (isteğe bağlı)" placeholderTextColor={C.muted} keyboardType="number-pad" value={num} onChangeText={setNum} />
          <ErrorText error={err} />
          <Button title="Kaydet" onPress={addAthlete} disabled={!first.trim() || !last.trim()} />
        </Card>
      )}
      {athletes.map((a) => (
        <Card key={a.id} onPress={() => router.push(`/athlete/${a.id}?teamId=${id}`)} style={{ paddingVertical: 12 }}>
          <Row>
            <Avatar name={a.name} number={a.jersey_number} />
            <View style={{ flex: 1 }}>
              <Text style={{ color: C.text, fontSize: 16, fontWeight: '600' }}>{a.name}</Text>
              {a.birth_year ? <P muted>{a.birth_year}</P> : null}
            </View>
            <Text style={{ color: C.muted, fontSize: 22 }}>›</Text>
          </Row>
        </Card>
      ))}
    </Screen>
  );
}
