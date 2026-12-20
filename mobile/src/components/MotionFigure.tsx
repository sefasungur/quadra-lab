/* Test hareketlerini anlatan animasyonlu figür (yandan görünüm).
   Her hareket anahtar pozlardan oluşur; pozlar arası yumuşak geçişle canlandırılır.
   Açılar derece: gövde ve uyluk dikeyden öne (+), diz bükülmesi (+), ayak bileği plantar fleksiyon (+). */
import React, { useEffect, useRef, useState } from 'react';
import Svg, { Circle, Defs, G, Line, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

import { C } from '../lib/theme';

interface Pose {
  t: number; fT: number; fK: number; fP: number; bT: number; bK: number; bP: number;
  fA: number; fE: number; bA: number; bE: number; air: number; x: number;
  bx: number; by: number; ball: number; cue: number; flip: number;
}
type Key = { d: number; p: Partial<Pose>; ease?: 'io' | 'out' | 'in' | 'lin' };

const STAND: Partial<Pose> = { t: 2, fT: 4, fK: 2, fP: 0, bT: -4, bK: 2, bP: 0, fA: -6, fE: 18, bA: 8, bE: 18, air: 0, x: 0, cue: 0, flip: 0 };
const RUN_A: Partial<Pose> = { t: 16, fT: 55, fK: 70, fP: 10, bT: -28, bK: 95, bP: 35, fA: -45, fE: 85, bA: 55, bE: 80, air: 2 };
const RUN_B: Partial<Pose> = { t: 16, fT: -28, fK: 95, fP: 35, bT: 55, bK: 70, bP: 10, fA: 55, fE: 80, bA: -45, bE: 85, air: 2 };
const READY: Partial<Pose> = { t: 22, fT: 28, fK: 45, fP: 0, bT: 18, bK: 40, bP: 0, fA: 25, fE: 75, bA: 10, bE: 75, air: 0 };

const MOTIONS: Record<string, { keys: Key[]; scroll?: number; extra?: 'wall' | 'goal' | 'cones' }> = {
  cmj: {
    keys: [
      { d: 0, p: STAND }, { d: 650, p: STAND },
      { d: 560, p: { t: 42, fT: 78, fK: 108, bT: 74, bK: 104, fA: -60, fE: 8, bA: -52, bE: 8 } },
      { d: 190, p: { t: 4, fT: -4, fK: 0, bT: -8, bK: 0, fP: 58, bP: 58, fA: 165, fE: 0, bA: 155, bE: 0 }, ease: 'out' },
      { d: 270, p: { air: 22, fT: 2, bT: -6 }, ease: 'out' },
      { d: 70, p: { air: 22 } },
      { d: 270, p: { air: 0, fP: 32, bP: 32, fA: 70, bA: 55, fE: 10, bE: 10 }, ease: 'in' },
      { d: 210, p: { t: 26, fT: 46, fK: 66, bT: 42, bK: 62, fP: 0, bP: 0, fA: 20, bA: 12 } },
      { d: 480, p: STAND }, { d: 500, p: STAND },
    ],
  },
  sprint: {
    scroll: 0.11,
    extra: 'cones',
    keys: [{ d: 0, p: RUN_A }, { d: 280, p: RUN_B }, { d: 280, p: RUN_A }],
  },
  cod: {
    scroll: 0.09,
    keys: [
      { d: 0, p: { ...RUN_A, flip: 0 } }, { d: 260, p: RUN_B }, { d: 260, p: RUN_A },
      { d: 240, p: { t: -12, fT: -10, fK: 30, bT: 35, bK: 45, fA: 40, bA: -20, air: 0 } },
      { d: 160, p: { flip: 1, t: 20 } },
      { d: 220, p: { ...RUN_B } }, { d: 260, p: RUN_A }, { d: 260, p: RUN_B },
      { d: 220, p: { t: -12, fT: -10, fK: 30, bT: 35, bK: 45, fA: 40, bA: -20, air: 0 } },
      { d: 160, p: { flip: 0, t: 20 } }, { d: 220, p: RUN_A },
    ],
  },
  hop: {
    keys: [
      { d: 0, p: { ...STAND, x: -28, bT: 50, bK: 85 } }, { d: 500, p: { x: -28 } },
      { d: 450, p: { t: 45, fT: 72, fK: 100, bT: 20, bK: 95, fA: -60, bA: -55, fE: 5, bE: 5 } },
      { d: 170, p: { t: 30, fT: -18, fK: 0, fP: 50, bT: 55, bK: 70, fA: 120, bA: 110, x: -22, air: 4 }, ease: 'out' },
      { d: 330, p: { air: 18, x: 2, fT: 30, fK: 40 } },
      { d: 300, p: { air: 0, x: 26, t: 38, fT: 60, fK: 85, fP: 0, bT: 40, bK: 90, fA: 60, bA: 50 }, ease: 'in' },
      { d: 700, p: { t: 20, fT: 30, fK: 40 } },
      { d: 0, p: { ...STAND, x: -28, bT: 50, bK: 85 } },
    ],
  },
  knee_wall: {
    extra: 'wall',
    keys: [
      { d: 0, p: { t: 8, fT: 40, fK: 70, fP: 0, bT: -40, bK: 75, bP: 40, fA: 70, fE: 40, bA: 60, bE: 40, x: 6 } },
      { d: 900, p: { fT: 52, fK: 112, t: 14 } },
      { d: 500, p: { fT: 52, fK: 112 } },
      { d: 900, p: { t: 8, fT: 40, fK: 70 } },
      { d: 300, p: {} },
    ],
  },
  balance: {
    keys: [
      { d: 0, p: { ...STAND, fT: 62, fK: 92, fA: 82, fE: 0, bA: 78, bE: 0, bT: 0 } },
      { d: 900, p: { t: 6, fA: 88, bA: 70 } },
      { d: 900, p: { t: -2, fA: 76, bA: 84 } },
      { d: 900, p: { t: 2 } },
    ],
  },
  reaction: {
    keys: [
      { d: 0, p: { ...READY, x: -10, cue: 0 } }, { d: 900, p: { cue: 0 } },
      { d: 60, p: { cue: 1 }, ease: 'lin' },
      { d: 230, p: { t: 30, fT: 60, fK: 60, bT: -20, bK: 40, bP: 40, fA: -40, bA: 60, x: 2 } },
      { d: 280, p: { ...RUN_B, x: 18 } },
      { d: 400, p: { x: 30 } },
      { d: 0, p: { ...READY, x: -10, cue: 0 } },
    ],
  },
  kick: {
    keys: [
      { d: 0, p: { ...STAND, x: -14, bx: 72, by: 86, ball: 1 } },
      { d: 300, p: { ...RUN_A, x: -10 } },
      { d: 250, p: { t: -6, fT: -45, fK: 105, fP: 30, bT: 12, bK: 15, bP: 0, fA: 60, bA: -50, x: -6, air: 0 } },
      { d: 160, p: { t: -16, fT: 62, fK: 8, fP: 45, fA: -30, bA: 70 }, ease: 'out' },
      { d: 380, p: { bx: 135, by: 52 }, ease: 'out' },
      { d: 400, p: { fT: 20, fK: 20, t: 0 } },
      { d: 0, p: { ...STAND, x: -14, bx: 72, by: 86, ball: 1 } },
    ],
  },
  kick_target: {
    extra: 'goal',
    keys: [
      { d: 0, p: { ...STAND, x: -24, bx: 60, by: 86, ball: 1 } },
      { d: 300, p: { ...RUN_A, x: -20 } },
      { d: 250, p: { t: -6, fT: -45, fK: 105, fP: 30, bT: 12, bK: 15, bP: 0, fA: 60, bA: -50, x: -18, air: 0 } },
      { d: 160, p: { t: -16, fT: 62, fK: 8, fP: 45, fA: -30, bA: 70 }, ease: 'out' },
      { d: 380, p: { bx: 104, by: 62 }, ease: 'out' },
      { d: 500, p: { fT: 20, fK: 20, t: 0 } },
      { d: 0, p: { ...STAND, x: -24, bx: 60, by: 86, ball: 1 } },
    ],
  },
  dribble: {
    scroll: 0.07,
    extra: 'cones',
    keys: [
      { d: 0, p: { ...RUN_A, bx: 74, by: 86, ball: 1 } },
      { d: 300, p: { ...RUN_B, bx: 80, by: 86 } },
      { d: 300, p: { ...RUN_A, bx: 74, by: 86 } },
    ],
  },
  first_touch: {
    keys: [
      { d: 0, p: { ...READY, bx: 130, by: 86, ball: 1 } },
      { d: 650, p: { bx: 74, by: 86 }, ease: 'lin' },
      { d: 160, p: { fT: 30, fK: 20, fP: 20, bx: 70, t: 10 } },
      { d: 300, p: { ...READY, bx: 68 } },
      { d: 200, p: { t: -4, fT: -35, fK: 70, bT: 10, bK: 15 } },
      { d: 160, p: { fT: 45, fK: 10, fP: 30 }, ease: 'out' },
      { d: 420, p: { bx: 132, by: 80 }, ease: 'out' },
      { d: 300, p: READY },
    ],
  },
  pass_cmd: {
    keys: [
      { d: 0, p: { ...READY, bx: 70, by: 86, ball: 1, cue: 0 } }, { d: 800, p: { cue: 0 } },
      { d: 60, p: { cue: 1 }, ease: 'lin' },
      { d: 260, p: { t: -4, fT: -35, fK: 70, bT: 10, bK: 15 } },
      { d: 160, p: { fT: 45, fK: 10, fP: 30 }, ease: 'out' },
      { d: 420, p: { bx: 132, by: 74 }, ease: 'out' },
      { d: 400, p: { ...READY, cue: 0 } },
    ],
  },
};

const BASE: Pose = { ...(STAND as Pose), bx: 0, by: 0, ball: 0 };

function buildTimeline(keys: Key[]) {
  const poses: { at: number; pose: Pose; ease: Key['ease'] }[] = [];
  let cur = { ...BASE };
  let at = 0;
  for (const k of keys) {
    at += k.d;
    cur = { ...cur, ...k.p };
    poses.push({ at, pose: cur, ease: k.ease ?? 'io' });
  }
  return { poses, total: Math.max(at, 1) };
}

function ease(u: number, e: Key['ease']) {
  if (e === 'lin') return u;
  if (e === 'out') return 1 - (1 - u) * (1 - u);
  if (e === 'in') return u * u;
  return u * u * (3 - 2 * u);
}

function poseAt(tl: ReturnType<typeof buildTimeline>, ms: number): Pose {
  const t = ms % tl.total;
  const ps = tl.poses;
  for (let i = 1; i < ps.length; i++) {
    if (t <= ps[i].at) {
      const a = ps[i - 1], b = ps[i];
      const span = b.at - a.at;
      const u = span <= 0 ? 1 : ease((t - a.at) / span, b.ease);
      const out = {} as Pose;
      for (const k of Object.keys(b.pose) as (keyof Pose)[]) {
        out[k] = k === 'flip' || k === 'cue' || k === 'ball' ? (u < 0.5 ? a.pose[k] : b.pose[k]) : a.pose[k] + (b.pose[k] - a.pose[k]) * u;
      }
      return out;
    }
  }
  return ps[ps.length - 1].pose;
}

const rad = (d: number) => (d * Math.PI) / 180;
const L = { torso: 24, thigh: 18, shin: 18, foot: 6, ua: 13, fa: 12, head: 5.5 };
const GROUND = 90;

function skeleton(p: Pose) {
  const leg = (T: number, K: number, P: number) => {
    const knee = [Math.sin(rad(T)) * L.thigh, Math.cos(rad(T)) * L.thigh];
    const s = T - K;
    const ankle = [knee[0] + Math.sin(rad(s)) * L.shin, knee[1] + Math.cos(rad(s)) * L.shin];
    const fa = rad(-s + P);
    const toe = [ankle[0] + Math.cos(fa) * L.foot, ankle[1] + Math.sin(fa) * L.foot];
    const heel = [ankle[0] - Math.cos(fa) * 1.5, ankle[1] - Math.sin(fa) * 1.5];
    return { knee, ankle, toe, heel };
  };
  const f = leg(p.fT, p.fK, p.fP);
  const b = leg(p.bT, p.bK, p.bP);
  const low = Math.max(f.ankle[1] + 1.5, f.toe[1], b.ankle[1] + 1.5, b.toe[1]);
  const hx = 60 + p.x;
  const hy = GROUND - low - p.air;
  const sh = [Math.sin(rad(p.t)) * L.torso, -Math.cos(rad(p.t)) * L.torso];
  const head = [sh[0] + Math.sin(rad(p.t)) * 8, sh[1] - Math.cos(rad(p.t)) * 8];
  const arm = (A: number, E: number) => {
    const el = [sh[0] + Math.sin(rad(A)) * L.ua, sh[1] + Math.cos(rad(A)) * L.ua];
    const hd = [el[0] + Math.sin(rad(A + E)) * L.fa, el[1] + Math.cos(rad(A + E)) * L.fa];
    return { el, hd };
  };
  const tr = (q: number[]) => [hx + q[0], hy + q[1]];
  return {
    hip: [hx, hy], sh: tr(sh), head: tr(head),
    f: { knee: tr(f.knee), ankle: tr(f.ankle), toe: tr(f.toe), heel: tr(f.heel) },
    b: { knee: tr(b.knee), ankle: tr(b.ankle), toe: tr(b.toe), heel: tr(b.heel) },
    fa: { el: tr(arm(p.fA, p.fE).el), hd: tr(arm(p.fA, p.fE).hd) },
    ba: { el: tr(arm(p.bA, p.bE).el), hd: tr(arm(p.bA, p.bE).hd) },
  };
}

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

const timelines: Record<string, ReturnType<typeof buildTimeline>> = {};
function timeline(motion: string) {
  if (!timelines[motion]) timelines[motion] = buildTimeline((MOTIONS[motion] ?? MOTIONS.cmj).keys);
  return timelines[motion];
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
