import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Avatar, Button, ErrorText, P, Row, Screen } from '../../components/ui';
import { useApp } from '../../lib/app-state';
import { C } from '../../lib/theme';
import type { Athlete } from '../../lib/types';

/** Adım 1: katılımcıları seç. Kayıtlı kadrodan sıra oluşturulur. */
export default function NewSession() {
  const { teamId } = useLocalSearchParams<{ teamId: string }>();
  const { api } = useApp();
  const router = useRouter();
  const [athletes, setAthletes] = useState<Athlete[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    api.teamAthletes(teamId).then((as) => {
      setAthletes(as);
      setSelected(new Set(as.map((a) => a.id)));
    });
  }, [api, teamId]);

  const toggle = (id: string) => {
    const n = new Set(selected);
    n.has(id) ? n.delete(id) : n.add(id);
    setSelected(n);
  };

  async function start() {
    setBusy(true);
    try {
      const s = await api.createSession(teamId, athletes.filter((a) => selected.has(a.id)).map((a) => a.id));
      router.replace(`/session/${s.id}/setup`);
    } catch (e: any) {
      setErr(e.message);
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Yeni CMJ oturumu' }} />
      <P muted>Katılacak sporcuları seç. Sıra forma numarasına göre; oturum sırasında değiştirebilirsin.</P>
      <Row style={{ justifyContent: 'space-between' }}>
        <Text style={{ color: C.text, fontWeight: '700' }}>{selected.size} / {athletes.length} seçili</Text>
        <Text style={{ color: C.lime, fontWeight: '700' }} onPress={() => setSelected(selected.size === athletes.length ? new Set() : new Set(athletes.map((a) => a.id)))}>
          {selected.size === athletes.length ? 'Hiçbiri' : 'Tümü'}
        </Text>
      </Row>
      {athletes.map((a, i) => {
        const on = selected.has(a.id);
        return (
          <Pressable key={a.id} onPress={() => toggle(a.id)}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 12, backgroundColor: on ? C.surface2 : C.surface, borderWidth: 1, borderColor: on ? C.lime : C.line }}>
            <Avatar name={a.name} number={a.jersey_number} size={36} />
            <Text style={{ color: C.text, fontSize: 16, flex: 1 }}>{a.name}</Text>
            <View style={{ width: 24, height: 24, borderRadius: 6, borderWidth: 2, borderColor: on ? C.lime : C.muted, backgroundColor: on ? C.lime : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
              {on ? <Text style={{ color: C.limeInk, fontWeight: '900' }}>✓</Text> : null}
            </View>
          </Pressable>
        );
      })}
      <ErrorText error={err} />
      <Button title="Devam: çekim kurulumu" onPress={start} disabled={!selected.size} loading={busy} />
    </Screen>
  );
}
