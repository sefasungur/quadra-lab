import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Avatar, Button, Card, H2, Loading, P, Row, Screen, StatusPill } from '../../../components/ui';
import { useApp } from '../../../lib/app-state';
import type { PendingUpload } from '../../../lib/uploads';
import { C, reasonText } from '../../../lib/theme';
import type { Participant, TestSession } from '../../../lib/types';

/** Adım 3–5: sıradaki sporcu, çekim, sonuç / yeniden çekim, sıra yönetimi. */
export default function RunSession() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { api, uploads } = useApp();
  const router = useRouter();
  const [s, setS] = useState<TestSession | null>(null);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [pending, setPending] = useState<PendingUpload[]>([]);

  const load = useCallback(() => api.session(id).then(setS).catch(() => {}), [api, id]);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  useEffect(() => uploads.subscribe((items) => setPending(items.filter((i) => i.sessionId === id))), [uploads, id]);

  const busy = !!s?.participants.some((p) => p.attempts.some((a) => a.status === 'analyzing' || a.status === 'uploading')) || pending.length > 0;
  useEffect(() => {
    if (!busy) return;
    const t = setInterval(load, 1500);
    return () => clearInterval(t);
  }, [busy, load]);

  const current: Participant | undefined = useMemo(() => {
    if (!s) return undefined;
    const chosen = s.participants.find((p) => p.athlete.id === currentId);
    if (chosen && chosen.status === 'pending') return chosen;
    return s.participants.find((p) => p.status === 'pending');
  }, [s, currentId]);

  if (!s) return <Loading />;
  const done = s.participants.filter((p) => p.status === 'completed').length;
  const queue = s.participants.filter((p) => p !== current);

  async function act(athleteId: string, action: 'skip' | 'unskip' | 'move', position?: number) {
    setS(await api.participantAction(id, athleteId, action, position));
    if (action === 'skip' && athleteId === current?.athlete.id) setCurrentId(null);
  }

  return (
    <Screen>
      <Stack.Screen options={{ title: 'CMJ oturumu' }} />
      <Row style={{ justifyContent: 'space-between' }}>
        <P muted>{done} / {s.participants.length} tamamlandı</P>
        <Text style={{ color: C.lime, fontWeight: '700' }} onPress={() => router.push(`/session/${id}/setup`)}>Kurulum</Text>
      </Row>
      <View style={{ height: 6, backgroundColor: C.surface2, borderRadius: 3, overflow: 'hidden' }}>
        <View style={{ width: `${(done / Math.max(1, s.participants.length)) * 100}%`, height: 6, backgroundColor: C.lime }} />
      </View>

      {current ? (
        <CurrentCard
          p={current}
          pending={pending.filter((x) => x.athleteId === current.athlete.id)}
          maxAttempts={s.protocol.rules.max_attempts}
          onRecord={() => router.push(`/session/${id}/capture?athleteId=${current.athlete.id}`)}
          onSkip={() => act(current.athlete.id, 'skip')}
          onLater={() => act(current.athlete.id, 'move', s.participants.length)}
          onAttempt={(aid) => router.push(`/session/${id}/attempt/${aid}`)}
        />
      ) : (
        <Card style={{ borderColor: C.lime }}>
          <H2>Sıradaki sporcu kalmadı</H2>
          <P muted>Tüm sporcular tamamlandı veya atlandı.</P>
          <Button title="Oturum özetini gör" onPress={() => router.push(`/session/${id}/summary`)} />
        </Card>
      )}

      <H2>Sıra</H2>
      {queue.map((p) => (
        <QueueRow key={p.athlete.id} p={p}
          onPress={() => (p.status === 'pending' ? setCurrentId(p.athlete.id) : p.status === 'skipped' ? act(p.athlete.id, 'unskip') : router.push(`/athlete/${p.athlete.id}?teamId=${s.team_id}`))} />
      ))}
      <Button title="Oturumu bitir" kind="ghost" onPress={() => router.push(`/session/${id}/summary`)} />
    </Screen>
  );
}

function CurrentCard({ p, pending, maxAttempts, onRecord, onSkip, onLater, onAttempt }: {
  p: Participant; pending: PendingUpload[]; maxAttempts: number;
  onRecord: () => void; onSkip: () => void; onLater: () => void; onAttempt: (id: string) => void;
}) {
  const last = p.attempts[p.attempts.length - 1];
  const totalAttempts = p.attempts.length + pending.filter((x) => !p.attempts.some((a) => a.id === x.attemptId)).length;
  return (
    <Card style={{ borderColor: C.lime, gap: 14, padding: 18 }}>
      <Text style={{ color: C.lime, fontSize: 12, fontWeight: '800', letterSpacing: 1.2 }}>SIRADAKİ SPORCU</Text>
      <Row>
        <Avatar name={p.athlete.name} number={p.athlete.jersey_number} size={54} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: C.text, fontSize: 22, fontWeight: '800' }}>{p.athlete.name}</Text>
          <P muted>Geçerli deneme {p.valid_attempts} / {p.required_valid_attempts}</P>
        </View>
      </Row>
      <Row style={{ gap: 6 }}>
        {Array.from({ length: p.required_valid_attempts }).map((_, i) => (
          <View key={i} style={{ flex: 1, height: 8, borderRadius: 4, backgroundColor: i < p.valid_attempts ? C.lime : C.surface2 }} />
        ))}
      </Row>

      {last && last.status === 'retake_required' && (
        <View style={{ backgroundColor: C.dangerBg, borderRadius: 10, padding: 12 }}>
          <Text style={{ color: C.danger, fontWeight: '800' }}>Yeniden çekim gerekli</Text>
          <P style={{ color: C.dangerText }}>{reasonText[last.reason_code ?? ''] ?? last.reason_code}</P>
        </View>
      )}
      {last && last.status === 'valid' && (
        <View style={{ backgroundColor: C.surface2, borderRadius: 10, padding: 12 }}>
          <P muted>Son deneme</P>
          <Text style={{ color: C.lime, fontSize: 34, fontWeight: '900' }}>{last.metrics?.jump_height_cm} cm</Text>
          <P muted>Uçuş süresi {last.metrics?.flight_time_ms} ms{last.source === 'manual' ? ' · elle girildi' : ''}</P>
        </View>
      )}

      {pending.filter((x) => !p.attempts.some((a) => a.id === x.attemptId)).map((x) => (
        <Row key={x.attemptId} style={{ justifyContent: 'space-between' }}>
          <P muted>Klip telefonda bekliyor{x.tries ? ` · ${x.tries}. deneme` : ''}</P>
          <StatusPill status="uploading" />
        </Row>
      ))}
      {p.attempts.map((a, i) => (
        <Pressable key={a.id} onPress={() => onAttempt(a.id)}>
          <Row style={{ justifyContent: 'space-between', paddingVertical: 4 }}>
            <Text style={{ color: C.text }}>Deneme {i + 1}{a.metrics?.jump_height_cm != null && a.status === 'valid' ? ` · ${a.metrics.jump_height_cm} cm` : ''}</Text>
            <StatusPill status={a.status} />
          </Row>
        </Pressable>
      ))}

      <Button title={p.attempts.length ? 'Tekrar çek' : 'Çekime başla'} onPress={onRecord} disabled={totalAttempts >= maxAttempts} />
      <Row>
        <Button title="Sona al" kind="secondary" style={{ flex: 1 }} onPress={onLater} />
        <Button title="Atla" kind="secondary" style={{ flex: 1 }} onPress={onSkip} />
      </Row>
    </Card>
  );
}

function QueueRow({ p, onPress }: { p: Participant; onPress: () => void }) {
  const h = p.result?.status === 'published' ? p.result.metrics.find((m) => m.code === 'jump_height')?.value : null;
  return (
    <Card onPress={onPress} style={{ paddingVertical: 10, opacity: p.status === 'skipped' ? 0.55 : 1 }}>
      <Row>
        <Avatar name={p.athlete.name} number={p.athlete.jersey_number} size={34} />
        <Text style={{ color: C.text, fontSize: 15, flex: 1 }}>{p.athlete.name}</Text>
        {p.status === 'completed' && <Text style={{ color: C.lime, fontWeight: '800' }}>{h} cm ✓</Text>}
        {p.status === 'skipped' && <Text style={{ color: C.muted }}>Atlandı · geri al</Text>}
        {p.status === 'pending' && <Text style={{ color: C.muted }}>{p.valid_attempts}/{p.required_valid_attempts}</Text>}
      </Row>
    </Card>
  );
}
