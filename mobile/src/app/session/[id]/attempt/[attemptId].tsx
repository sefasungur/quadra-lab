import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';

import { Avatar, Button, Card, ErrorText, H2, Loading, P, Row, Screen, StatusPill, s as st } from '../../../../components/ui';
import { useApp } from '../../../../lib/app-state';
import { C, reasonText } from '../../../../lib/theme';
import type { Attempt, TestSession } from '../../../../lib/types';

/** Deneme ayrıntısı: kalite bilgisi, yanlış sporcu düzeltmesi, elle inceleme. */
export default function AttemptScreen() {
  const { id, attemptId } = useLocalSearchParams<{ id: string; attemptId: string }>();
  const { api } = useApp();
  const router = useRouter();
  const [a, setA] = useState<Attempt | null>(null);
  const [s, setS] = useState<TestSession | null>(null);
  const [mode, setMode] = useState<'none' | 'reassign' | 'manual'>('none');
  const [ft, setFt] = useState('');
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    api.attempt(attemptId).then(setA);
    api.session(id).then(setS);
  }, [api, attemptId, id]);
  if (!a || !s) return <Loading />;

  const owner = s.participants.find((p) => p.athlete.id === a.athlete_id)?.athlete;
  const q = a.quality ?? {};

  async function run(fn: () => Promise<Attempt>) {
    setErr(null);
    try {
      setA(await fn());
      router.back();
    } catch (e: any) {
      setErr(e.message);
    }
  }

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Deneme' }} />
      <Card>
        <Row style={{ justifyContent: 'space-between' }}>
          <Text style={{ color: C.text, fontSize: 17, fontWeight: '700' }}>{owner?.name}</Text>
          <StatusPill status={a.status} />
        </Row>
        {a.status === 'valid' ? (
          <>
            <Text style={{ color: C.lime, fontSize: 40, fontWeight: '900' }}>{a.metrics?.jump_height_cm} cm</Text>
            <P muted>Uçuş süresi {a.metrics?.flight_time_ms} ms · h = g·t²/8{a.source === 'manual' ? ' · elle girildi' : ''}</P>
          </>
        ) : a.reason_code ? (
          <P style={{ color: C.danger }}>{reasonText[a.reason_code] ?? a.reason_code}</P>
        ) : null}
      </Card>

      {Object.keys(q).length > 0 && (
        <Card>
          <H2>Kalite</H2>
          <QualityRow k="Kare hızı" v={q.fps ? `${q.fps} fps` : '–'} />
          <QualityRow k="Geçerli kare" v={q.valid_frames ?? '–'} />
          <QualityRow k="Kesintisiz takip" v={q.continuous_tracking_ms ? `${(q.continuous_tracking_ms / 1000).toFixed(1)} sn` : '–'} />
          <QualityRow k="Zamanlama belirsizliği" v={q.timing_uncertainty_ms ? `±${q.timing_uncertainty_ms} ms` : '–'} />
          <QualityRow k="Kalibrasyon" v={q.calibration_status === 'not_required' ? 'Gerekmiyor' : q.calibration_status ?? '–'} />
        </Card>
      )}

      <ErrorText error={err} />
      {mode === 'none' && (
        <>
          <Button title="Yanlış sporcu: başka sporcuya taşı" kind="secondary" onPress={() => setMode('reassign')} />
          <Button title="Elle uçuş süresi gir" kind="secondary" onPress={() => setMode('manual')} />
          {a.status === 'valid' && (
            <Button title="Geçersiz say" kind="danger" onPress={() => run(() => api.review(a.id, 'invalidate'))} />
          )}
        </>
      )}

      {mode === 'reassign' && (
        <Card>
          <H2>Bu deneme kime ait?</H2>
          <P muted>Eski sporcunun sonucu yeterli geçerli deneme kalmazsa geri çekilir; düzeltme geçmişe yazılır.</P>
          {s.participants.filter((p) => p.athlete.id !== a.athlete_id).map((p) => (
            <Pressable key={p.athlete.id} onPress={() => run(() => api.reassign(a.id, p.athlete.id))}>
              <Row style={{ paddingVertical: 8 }}>
                <Avatar name={p.athlete.name} number={p.athlete.jersey_number} size={32} />
                <Text style={{ color: C.text, fontSize: 15 }}>{p.athlete.name}</Text>
              </Row>
            </Pressable>
          ))}
          <Button title="Vazgeç" kind="ghost" onPress={() => setMode('none')} />
        </Card>
      )}

      {mode === 'manual' && (
        <Card>
          <H2>Elle inceleme</H2>
          <P muted>Videodan kalkış ve iniş karelerini sayarak uçuş süresini gir (ms).</P>
          <TextInput style={st.input} keyboardType="number-pad" value={ft} onChangeText={setFt} placeholder="ör. 480" placeholderTextColor={C.muted} />
          <Button title="Kaydet" disabled={!ft} onPress={() => run(() => api.review(a.id, 'accept_manual', Number(ft)))} />
          <Button title="Vazgeç" kind="ghost" onPress={() => setMode('none')} />
        </Card>
      )}
    </Screen>
  );
}

function QualityRow({ k, v }: { k: string; v: any }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
      <P muted>{k}</P>
      <P>{String(v)}</P>
    </View>
  );
}
