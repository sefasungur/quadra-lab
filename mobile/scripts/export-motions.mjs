// FutbolOkulu ve diğer istemciler için hareket animasyonlarını bağımsız, animasyonlu SVG dosyası olarak üretir.
// Çalıştırma: node --experimental-strip-types scripts/export-motions.mjs <çıktı klasörü> [hareket...]
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { GROUND, L, MOTIONS, poseAt, skeleton, timeline } from '../src/lib/motionModel.ts';

const out = process.argv[2] ?? 'dist-motions';
const which = process.argv.slice(3).length ? process.argv.slice(3) : ['cmj'];
const COL = { main: '#E9E6F0', back: '#8B8698', acc: '#B57BC0', ground: '#B57BC0', bg: '#14121A' };
const FPS = 30;
const r = (n) => Math.round(n * 10) / 10;

function svgFor(motion) {
  const tl = timeline(motion);
  const dur = tl.total / 1000;
  const n = Math.max(2, Math.round(dur * FPS));
  const frames = Array.from({ length: n + 1 }, (_, i) => skeleton(poseAt(tl, (i / n) * tl.total * 0.99999)));
  const anim = (get, attr) => {
    const vals = frames.map((f) => r(get(f))).join(';');
    return `<animate attributeName="${attr}" dur="${dur}s" repeatCount="indefinite" calcMode="linear" values="${vals}"/>`;
  };
  const seg = (pa, pb, color, w) => `<line stroke="${color}" stroke-width="${w}" stroke-linecap="round" x1="${r(pa(frames[0])[0])}" y1="${r(pa(frames[0])[1])}" x2="${r(pb(frames[0])[0])}" y2="${r(pb(frames[0])[1])}">` +
    anim((f) => pa(f)[0], 'x1') + anim((f) => pa(f)[1], 'y1') + anim((f) => pb(f)[0], 'x2') + anim((f) => pb(f)[1], 'y2') + '</line>';
  const dot = (pc, rad, color) => `<circle r="${rad}" fill="${color}" cx="${r(pc(frames[0])[0])}" cy="${r(pc(frames[0])[1])}">` +
    anim((f) => pc(f)[0], 'cx') + anim((f) => pc(f)[1], 'cy') + '</circle>';
  const g = (k) => (f) => k.split('.').reduce((o, x) => o[x], f);
  const parts = [
    seg(g('sh'), g('ba.el'), COL.back, 6), seg(g('ba.el'), g('ba.hd'), COL.back, 5.5),
    seg(g('hip'), g('b.knee'), COL.back, 7.5), seg(g('b.knee'), g('b.ankle'), COL.back, 6.5), seg(g('b.heel'), g('b.toe'), COL.back, 4.5),
    seg(g('hip'), g('sh'), COL.main, 10), dot(g('head'), L.head, COL.main),
    seg(g('hip'), g('f.knee'), COL.main, 7.5), seg(g('f.knee'), g('f.ankle'), COL.main, 6.5), seg(g('f.heel'), g('f.toe'), COL.acc, 4.5),
    seg(g('sh'), g('fa.el'), COL.main, 6), seg(g('fa.el'), g('fa.hd'), COL.main, 5.5), dot(g('hip'), 2.2, COL.acc),
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 -16 120 116" width="480" height="464">
<title>Quadra Lab · ${motion} hareketi (yandan görünüm, ${dur.toFixed(2)} sn döngü)</title>
<rect x="0" y="-16" width="120" height="116" fill="${COL.bg}"/>
<rect x="4" y="${GROUND}" width="112" height="1.6" fill="${COL.ground}" opacity="0.6"/>
${parts.join('\n')}
</svg>
`;
}

mkdirSync(out, { recursive: true });
for (const m of which) {
  if (!MOTIONS[m]) throw new Error(`bilinmeyen hareket: ${m}`);
  writeFileSync(join(out, `${m}-hareket.svg`), svgFor(m));
  console.log(join(out, `${m}-hareket.svg`));
}
