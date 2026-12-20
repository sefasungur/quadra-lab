import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import Svg, { Circle, Line, Path, Rect, Text as SvgText } from 'react-native-svg';

import { Button, Card, H2, Loading, P, Row, Screen } from '../../../components/ui';
import { useApp } from '../../../lib/app-state';
import { C } from '../../../lib/theme';
import type { TestSession } from '../../../lib/types';

/** Adım 2: testin çekim kurulumu. */
export default function Setup() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { api } = useApp();
  const router = useRouter();
  const [s, setS] = useState<TestSession | null>(null);
  useEffect(() => { api.session(id).then(setS); }, [api, id]);
  if (!s) return <Loading />;
  const p = s.protocol;

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Çekim kurulumu' }} />
      <Card style={{ alignItems: 'center' }}>
        <SetupDiagram />
      </Card>
      <Row style={{ gap: 10 }}>
        <Fact label="Mesafe" value={`${p.setup.distance_m} m`} />
        <Fact label="Kare hızı" value={`${p.setup.fps_preferred[0]} fps`} />
        <Fact label="Geçerli deneme" value={`${p.rules.required_valid_attempts}`} />
      </Row>
      <Card>
        <H2>Kurulum</H2>
        <P>{p.setup.camera}</P>
        <P muted>{p.setup.framing}</P>
      </Card>
      <Card>
        <H2>Protokol (v{p.version})</H2>
        {p.setup.steps.map((t, i) => (
          <Row key={i} style={{ alignItems: 'flex-start' }}>
            <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: C.surface2, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ color: C.lime, fontWeight: '800', fontSize: 12 }}>{i + 1}</Text>
            </View>
            <P style={{ flex: 1 }}>{t}</P>
          </Row>
        ))}
      </Card>
      <Button title="Hazır, sporcu sırasına geç" onPress={() => router.replace(`/session/${id}`)} />
    </Screen>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flex: 1, backgroundColor: C.surface, borderRadius: 12, padding: 12, borderWidth: 1, borderColor: C.line }}>
      <Text style={{ color: C.muted, fontSize: 12 }}>{label}</Text>
      <Text style={{ color: C.text, fontSize: 18, fontWeight: '800', marginTop: 2 }}>{value}</Text>
    </View>
  );
}

function SetupDiagram() {
  return (
    <Svg width={300} height={150} viewBox="0 0 300 150">
      <Line x1={10} y1={120} x2={290} y2={120} stroke={C.line} strokeWidth={2} />
      {/* sporcu */}
      <Circle cx={210} cy={40} r={9} fill={C.muted} />
      <Path d="M210 50 L210 88 M210 88 L203 118 M210 88 L217 118 M210 60 L222 74" stroke={C.muted} strokeWidth={5} strokeLinecap="round" fill="none" />
      <Path d="M196 30 Q210 6 224 30" stroke={C.lime} strokeWidth={2} fill="none" strokeDasharray="4 4" />
      {/* telefon */}
      <Rect x={52} y={92} width={14} height={26} rx={3} fill={C.lime} />
      <Line x1={59} y1={118} x2={59} y2={120} stroke={C.lime} strokeWidth={2} />
      <Path d="M68 104 L195 70 M68 106 L195 122" stroke={C.lime} strokeOpacity={0.5} strokeWidth={1.5} strokeDasharray="3 4" />
      <Line x1={66} y1={136} x2={204} y2={136} stroke={C.purpleSoft} strokeWidth={1.5} />
      <SvgText x={135} y={148} fill={C.purpleSoft} fontSize={11} textAnchor="middle">2–3 m · yandan · ayak hizası</SvgText>
    </Svg>
  );
}
