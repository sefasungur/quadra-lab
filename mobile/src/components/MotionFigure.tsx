/* Test hareketlerini anlatan animasyonlu figür (yandan görünüm).
   Her hareket anahtar pozlardan oluşur; pozlar arası yumuşak geçişle canlandırılır.
   Açılar derece: gövde ve uyluk dikeyden öne (+), diz bükülmesi (+), ayak bileği plantar fleksiyon (+). */
import React, { useEffect, useRef, useState } from 'react';
import Svg, { Circle, Defs, G, Line, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

import { C } from '../lib/theme';
import { GROUND, L, MOTIONS, poseAt, skeleton, timeline } from '../lib/motionModel';

function useClock(playing: boolean) {
  const [ms, setMs] = useState(0);
  const start = useRef<number | null>(null);
  const last = useRef(0);
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    const tick = (now: number) => {
      if (start.current == null) start.current = now;
      if (now - last.current > 30) {
        last.current = now;
        setMs(now - start.current);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      start.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing]);
  return ms;
}


export function MotionFigure({
  motion, size = 120, playing = true, dim = false, accent = C.lime, showGround = true, atMs,
}: { motion: string; size?: number; playing?: boolean; dim?: boolean; accent?: string; showGround?: boolean; atMs?: number }) {
  const clock = useClock(playing && atMs == null);
  const ms = atMs ?? clock;
  const tl = timeline(motion);
  const m = MOTIONS[motion] ?? MOTIONS.cmj;
  const p = poseAt(tl, atMs != null || playing ? ms : tl.poses[Math.min(1, tl.poses.length - 1)].at);
  const s = skeleton(p);
  const main = dim ? C.figDimMain : C.figMain;
  const back = dim ? C.figDimBack : C.figBack;
  const acc = dim ? C.figDimAcc : accent;
  const w = 7.5;
  const seg = (a: number[], b: number[], c: string, width = w) => (
    <Line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke={c} strokeWidth={width} strokeLinecap="round" />
  );
  const off = m.scroll ? (ms * m.scroll) % 20 : 0;
  const flipT = p.flip > 0.5 ? `translate(${2 * s.hip[0]} 0) scale(-1 1)` : undefined;

  return (
    <Svg width={size} height={(size * 116) / 120} viewBox="0 -16 120 116">
      <Defs>
        <LinearGradient id="gl" x1="0" y1="0" x2="1" y2="0">
          <Stop offset="0" stopColor={acc} stopOpacity="0" />
          <Stop offset="0.5" stopColor={acc} stopOpacity={dim ? 0.35 : 0.9} />
          <Stop offset="1" stopColor={acc} stopOpacity="0" />
        </LinearGradient>
      </Defs>
      {showGround && <Rect x={4} y={GROUND} width={112} height={1.6} fill="url(#gl)" />}
      {m.scroll ? [0, 1, 2, 3, 4, 5, 6].map((i) => (
        <Line key={i} x1={i * 20 - off} y1={GROUND + 5} x2={i * 20 - off + 8} y2={GROUND + 5} stroke={back} strokeWidth={1.2} strokeLinecap="round" />
      )) : null}
      {m.extra === 'wall' && <Rect x={96} y={30} width={3} height={60} rx={1} fill={back} />}
      {m.extra === 'goal' && (
        <G>
          <Path d="M100 90 L100 48 L118 48 L118 90" stroke={back} strokeWidth={2} fill="none" />
          <Rect x={101} y={50} width={8} height={9} fill={acc} opacity={0.25} />
        </G>
      )}
      {m.extra === 'cones' && [18, 102].map((x) => <Path key={x} d={`M${x - 3} ${GROUND} L${x} ${GROUND - 8} L${x + 3} ${GROUND} Z`} fill={acc} opacity={0.6} />)}
      {p.cue > 0.5 && <Path d="M95 18 L105 24 L95 30" stroke={acc} strokeWidth={4} fill="none" strokeLinecap="round" strokeLinejoin="round" />}
      {p.air > 6 && <Line x1={s.hip[0] - 10} y1={GROUND - 1} x2={s.hip[0] + 10} y2={GROUND - 1} stroke={acc} strokeWidth={2} strokeOpacity={0.5} />}
      <G transform={flipT}>
        {/* arka uzuvlar */}
        {seg(s.sh, s.ba.el, back, 6)}{seg(s.ba.el, s.ba.hd, back, 5.5)}
        {seg(s.hip, s.b.knee, back)}{seg(s.b.knee, s.b.ankle, back, 6.5)}{seg(s.b.heel, s.b.toe, back, 4.5)}
        {/* gövde */}
        {seg(s.hip, s.sh, main, 10)}
        <Circle cx={s.head[0]} cy={s.head[1]} r={L.head} fill={main} />
        {/* ön uzuvlar */}
        {seg(s.hip, s.f.knee, main)}{seg(s.f.knee, s.f.ankle, main, 6.5)}{seg(s.f.heel, s.f.toe, acc, 4.5)}
        {seg(s.sh, s.fa.el, main, 6)}{seg(s.fa.el, s.fa.hd, main, 5.5)}
        <Circle cx={s.hip[0]} cy={s.hip[1]} r={2.2} fill={acc} />
      </G>
      {p.ball > 0.5 && <Circle cx={p.bx} cy={p.by} r={3.6} fill="#fff" stroke={acc} strokeWidth={1.2} />}
    </Svg>
  );
}

export const MOTION_NAMES = Object.keys(MOTIONS);
export function motionLength(m: string) { return timeline(m).total; }
