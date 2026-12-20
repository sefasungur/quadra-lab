import { useFocusEffect, useRouter, Stack } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Card, H2, P, Row, Screen } from '../components/ui';
import { useApp } from '../lib/app-state';
import { C, fmtDate } from '../lib/theme';
import type { SessionListItem, Team } from '../lib/types';

export default function Home() {
  const { api, me, signOut, demo } = useApp();
  const router = useRouter();
  const [teams, setTeams] = useState<Team[]>([]);
  const [sessions, setSessions] = useState<SessionListItem[]>([]);

  useFocusEffect(
    useCallback(() => {
      api.teams().then(setTeams).catch(() => {});
      api.sessions().then(setSessions).catch(() => {});
    }, [api]),
  );

  const teamName = (id: string) => teams.find((t) => t.id === id)?.name ?? '';
  const open = sessions.filter((s) => s.status === 'open');

  return (
    <Screen>
      <Stack.Screen options={{
        headerRight: () => (
          <Pressable onPress={signOut} style={{ paddingHorizontal: 12 }}><Text style={{ color: C.muted }}>Çıkış</Text></Pressable>
        ),
      }} />
      <View>
        <P muted>{me?.organization.name}{demo ? ' · demo' : ''}</P>
        <Text style={{ color: C.text, fontSize: 24, fontWeight: '800' }}>Merhaba, {me?.name.split(' ')[0]}</Text>
      </View>

      <Card style={{ backgroundColor: C.purple, borderColor: C.purple }}>
        <Text style={{ color: '#fff', fontSize: 13, fontWeight: '700', letterSpacing: 1 }}>TEST · 03</Text>
        <Text style={{ color: '#fff', fontSize: 22, fontWeight: '800' }}>Dikey sıçrama (CMJ)</Text>
        <P style={{ color: '#EBD7EF' }}>Uçuş süresinden yükseklik. Yan çekim, telefon sabit.</P>
      </Card>

      {open.length > 0 && (
        <>
          <H2>Devam eden oturumlar</H2>
          {open.map((s) => (
            <Card key={s.id} onPress={() => router.push(`/session/${s.id}`)} style={{ borderColor: C.lime }}>
              <Row style={{ justifyContent: 'space-between' }}>
                <View>
                  <Text style={{ color: C.text, fontSize: 16, fontWeight: '700' }}>{teamName(s.team_id)} · CMJ</Text>
                  <P muted>{fmtDate(s.session_date)} · {s.participants} sporcu</P>
                </View>
                <Text style={{ color: C.lime, fontWeight: '800' }}>Devam →</Text>
              </Row>
            </Card>
          ))}
        </>
      )}

      <H2>Takımlar</H2>
      {teams.map((t) => (
        <Card key={t.id} onPress={() => router.push(`/team/${t.id}`)}>
          <Row style={{ justifyContent: 'space-between' }}>
            <View>
              <Text style={{ color: C.text, fontSize: 17, fontWeight: '700' }}>{t.name}</Text>
              <P muted>{t.age_group ?? ''} · {t.athlete_count ?? 0} sporcu</P>
            </View>
            <Text style={{ color: C.muted, fontSize: 22 }}>›</Text>
          </Row>
        </Card>
      ))}

      {sessions.filter((s) => s.status !== 'open').length > 0 && (
        <>
          <H2>Geçmiş oturumlar</H2>
          {sessions.filter((s) => s.status !== 'open').slice(0, 5).map((s) => (
            <Card key={s.id} onPress={() => router.push(`/session/${s.id}/summary`)}>
              <Text style={{ color: C.text, fontWeight: '600' }}>{teamName(s.team_id)} · {fmtDate(s.session_date)}</Text>
            </Card>
          ))}
        </>
      )}
    </Screen>
  );
}
