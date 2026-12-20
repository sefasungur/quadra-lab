import React, { useState } from 'react';
import { Text, View } from 'react-native';
import Svg, { Circle, Line, Path, Text as SvgText } from 'react-native-svg';

import { C } from '../lib/theme';

export interface Point {
  date: string;
  value: number;
}

/** Sporcu gelişim grafiği: tarihli ham değerler + isteğe bağlı takım medyanı çizgisi. */
export function ProgressChart({ points, median, unit = 'cm' }: { points: Point[]; median?: number | null; unit?: string }) {
  const [w, setW] = useState(320);
  const h = 190;
  const pad = { l: 34, r: 16, t: 18, b: 28 };
  if (!points.length) {
    return <Text style={{ color: C.muted }}>Henüz sonuç yok.</Text>;
  }
  const vals = points.map((p) => p.value).concat(median != null ? [median] : []);
  let lo = Math.floor(Math.min(...vals) - 2);
  let hi = Math.ceil(Math.max(...vals) + 2);
  if (hi - lo < 6) { lo -= 2; hi += 2; }
  const x = (i: number) => pad.l + (points.length === 1 ? (w - pad.l - pad.r) / 2 : (i * (w - pad.l - pad.r)) / (points.length - 1));
  const y = (v: number) => pad.t + ((hi - v) * (h - pad.t - pad.b)) / (hi - lo);
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ');
  const ticks = [lo, Math.round((lo + hi) / 2), hi];
  const fmt = (iso: string) => new Date(iso).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' });

  return (
    <View onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      <Svg width={w} height={h}>
        {ticks.map((t) => (
          <React.Fragment key={t}>
            <Line x1={pad.l} x2={w - pad.r} y1={y(t)} y2={y(t)} stroke={C.line} strokeWidth={1} />
            <SvgText x={pad.l - 6} y={y(t) + 4} fill={C.muted} fontSize={11} textAnchor="end">{t}</SvgText>
          </React.Fragment>
        ))}
        {median != null && (
          <>
            <Line x1={pad.l} x2={w - pad.r} y1={y(median)} y2={y(median)} stroke={C.purpleSoft} strokeWidth={1.5} strokeDasharray="5 5" />
            <SvgText x={w - pad.r} y={y(median) - 6} fill={C.purpleSoft} fontSize={11} textAnchor="end">Takım medyanı {median}</SvgText>
          </>
        )}
        <Path d={d} stroke={C.lime} strokeWidth={2.5} fill="none" />
        {points.map((p, i) => (
          <React.Fragment key={i}>
            <Circle cx={x(i)} cy={y(p.value)} r={i === points.length - 1 ? 6 : 4} fill={i === points.length - 1 ? C.lime : C.bg} stroke={C.lime} strokeWidth={2} />
            <SvgText x={x(i)} y={y(p.value) - 11} fill={C.text} fontSize={12} fontWeight="700" textAnchor="middle">{p.value}</SvgText>
            <SvgText x={x(i)} y={h - 8} fill={C.muted} fontSize={11} textAnchor="middle">{fmt(p.date)}</SvgText>
          </React.Fragment>
        ))}
      </Svg>
      <Text style={{ color: C.muted, fontSize: 12 }}>Değerler: tahmini sıçrama yüksekliği ({unit}), aynı CMJ protokolü.</Text>
    </View>
  );
}
