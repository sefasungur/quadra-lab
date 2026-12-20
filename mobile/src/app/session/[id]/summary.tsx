import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Text } from 'react-native';

import { Avatar, Button, Card, H2, Loading, P, Row, Screen } from '../../../components/ui';
import { useApp } from '../../../lib/app-state';
import { C, heightOf } from '../../../lib/theme';
import type { TestSession } from '../../../lib/types';

/** Adım 6: tamamlanan, eksik ve inceleme bekleyen sonuçlar. */
export default function Summary() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { api } = useApp();
  const router = useRouter();
  const [s, setS] = useState<TestSession | null>(null);
  const [sum, setSum] = useState<{ completed: any[]; missing: any[]; review_required: any[] } | null>(null);
  const [closing, setClosing] = useState(false);

  useFocusEffect(useCallback(() => {
    api.session(id).then(setS);
    api.sessionSummary(id).then(setSum);
  }, [api, id]));
  if (!s || !sum) return <Loading />;

  const sorted = [...sum.completed].sort((a, b) => (heightOf(b.result?.metrics) ?? 0) - (heightOf(a.result?.metrics) ?? 0));

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Oturum özeti' }} />
      <Row style={{ gap: 10 }}>
        <Stat n={sum.completed.length} label="Tamamlanan" color={C.lime} />
        <Stat n={sum.missing.length} label="Eksik" color={C.warn} />
        <Stat n={sum.review_required.length} label="İnceleme" color={C.purpleSoft} />
      </Row>

      <H2>Sonuçlar</H2>
      {sorted.map((r, i) => (
        <Card key={r.athlete.id} onPress={() => router.push(`/athlete/${r.athlete.id}?teamId=${s.team_id}`)} style={{ paddingVertical: 10 }}>
          <Row>
            <Text style={{ color: C.muted, width: 20, fontWeight: '700' }}>{i + 1}</Text>
            <Avatar name={r.athlete.name} number={r.athlete.jersey_number} size={34} />
            <Text style={{ color: C.text, fontSize: 15, flex: 1 }}>{r.athlete.name}</Text>
            <Text style={{ color: C.lime, fontSize: 18, fontWeight: '800' }}>{heightOf(r.result?.metrics)} cm</Text>
          </Row>
        </Card>
      ))}

      {sum.missing.length > 0 && (
        <>
          <H2>Eksik</H2>
          {sum.missing.map((r) => (
            <Card key={r.athlete.id} style={{ paddingVertical: 10 }}>
              <Row>
                <Avatar name={r.athlete.name} number={r.athlete.jersey_number} size={34} />
                <Text style={{ color: C.text, flex: 1 }}>{r.athlete.name}</Text>
                <P muted>{r.status === 'skipped' ? 'Atlandı' : `${r.valid_attempts} geçerli`}</P>
              </Row>
            </Card>
          ))}
        </>
      )}

      {s.status === 'open' ? (
        <>
          <Button title="Sıraya dön" kind="secondary" onPress={() => router.replace(`/session/${id}`)} />
          <Button title="Oturumu kapat ve kaydet" loading={closing} onPress={async () => {
            setClosing(true);
            await api.closeSession(id);
            router.replace('/');
          }} />
        </>
      ) : (
        <P muted style={{ textAlign: 'center' }}>Oturum kapatıldı. Sonuçlar sporcu profillerinde.</P>
      )}
    </Screen>
  );
}

function Stat({ n, label, color }: { n: number; label: string; color: string }) {
  return (
    <Card style={{ flex: 1, alignItems: 'center', gap: 2 }}>
      <Text style={{ color, fontSize: 28, fontWeight: '900' }}>{n}</Text>
      <P muted style={{ fontSize: 13 }}>{label}</P>
    </Card>
  );
}
