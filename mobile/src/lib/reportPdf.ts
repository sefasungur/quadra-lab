/* Gelişim raporunu A4 PDF olarak üretir ve paylaşım menüsünü açar (iOS ve Android). Web'de yazdırma penceresi açılır. */
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

import type { AthleteProfile, AthleteReport } from './types';

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const fmt = (v: number) => String(Math.round(v * 10) / 10).replace('.', ',');
const d = (iso: string) => new Date(iso).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });

const LEVEL: Record<string, [string, string]> = {
  'düşük': ['Düşük', '#3D7A00'], izlenmeli: ['İzlenmeli', '#B7790A'], 'yüksek': ['Yüksek', '#C62828'], belirsiz: ['Veri yetersiz', '#5E6A80'],
};

/** Logo, kimlik doğrulamalı bir adresteyse PDF'e gömmek için data URI'ye çevrilir. */
async function logoDataUri(src: { uri: string; headers?: Record<string, string> } | null) {
  if (!src) return null;
  if (src.uri.startsWith('data:')) return src.uri;
  try {
    const res = await fetch(src.uri, { headers: src.headers });
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise<string>((ok, bad) => {
      const r = new FileReader();
      r.onload = () => ok(String(r.result));
      r.onerror = bad;
      r.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

export function reportHtml(p: AthleteProfile, rep: AthleteReport, club: string, logo: string | null) {
  const b = rep.report;
  const cmj = p.tests.find((t) => t.code === 'cmj' && t.measured);
  const [lvl, lvlColor] = LEVEL[b.injury_risk.level] ?? LEVEL.belirsiz;
  const list = (xs: string[]) => (xs.length ? `<ul>${xs.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '<p class="muted">—</p>');
  const rows = cmj?.results?.slice().reverse().map((r) =>
    `<tr><td>${esc(d(r.measured_at))}</td><td>CMJ v${r.protocol_version}</td><td class="num">${fmt(r.value)} cm</td></tr>`).join('') ?? '';
  const ag = cmj?.age_group;
  return `<!DOCTYPE html><html lang="tr"><head><meta charset="utf-8"><style>
  @page { size: A4; margin: 16mm 14mm; }
  * { box-sizing: border-box; }
  body { font-family: -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #0E1525; font-size: 10.5pt; line-height: 1.45; margin: 0; }
  header { display: flex; align-items: center; gap: 12px; border-bottom: 2px solid #5A9C00; padding-bottom: 10px; margin-bottom: 12px; }
  header img { width: 44px; height: 44px; object-fit: contain; border-radius: 8px; }
  .kicker { font-size: 8pt; letter-spacing: .08em; color: #5E6A80; font-weight: 700; text-transform: uppercase; }
  h1 { font-size: 18pt; margin: 0; letter-spacing: -.01em; }
  .sub { color: #5E6A80; font-size: 9.5pt; }
  .right { margin-left: auto; text-align: right; }
  .stats { display: flex; gap: 8px; margin: 10px 0 12px; }
  .stat { flex: 1; border: 1px solid #DCE1EA; border-radius: 8px; padding: 7px 10px; }
  .stat b { display: block; font-size: 15pt; }
  .stat span { color: #5E6A80; font-size: 8.5pt; }
  .headline { font-size: 13pt; font-weight: 800; margin: 4px 0 6px; }
  h2 { font-size: 11pt; margin: 14px 0 4px; padding-bottom: 3px; border-bottom: 1px solid #E6E9EF; }
  ul { margin: 4px 0 0 16px; padding: 0; } li { margin: 2px 0; }
  .rec { display: flex; gap: 8px; margin: 5px 0; } .rec .n { font-weight: 800; color: #0E9AA2; width: 14px; }
  .freq { display: inline-block; background: #EEF1F6; border-radius: 6px; padding: 1px 6px; font-size: 8.5pt; font-weight: 700; margin-left: 4px; }
  .pill { display: inline-block; border-radius: 10px; padding: 1px 8px; font-size: 8.5pt; font-weight: 800; color: #fff; }
  table { width: 100%; border-collapse: collapse; margin-top: 4px; } td { padding: 4px 0; border-bottom: 1px solid #EEF1F6; } .num { text-align: right; font-weight: 700; }
  .muted { color: #5E6A80; } .note { font-size: 8.5pt; color: #5E6A80; margin-top: 14px; }
  .two { display: flex; gap: 16px; } .two > div { flex: 1; }
  </style></head><body>
  <header>
    ${logo ? `<img src="${logo}" />` : ''}
    <div><div class="kicker">Gelişim raporu</div><h1>${esc(p.athlete.name)}</h1>
      <div class="sub">${esc([p.team?.name, p.athlete.age != null ? `${p.athlete.age} yaş` : null, club].filter(Boolean).join(' · '))}</div></div>
    <div class="right sub">${esc(d(rep.created_at))}<br/>Quadra Lab</div>
  </header>
  ${cmj?.latest ? `<div class="stats">
    <div class="stat"><b>${fmt(cmj.latest.value)} cm</b><span>Son CMJ · ${esc(d(cmj.latest.measured_at))}</span></div>
    <div class="stat"><b>${fmt(cmj.personal_best ?? cmj.latest.value)} cm</b><span>Kişisel en iyi</span></div>
    ${cmj.team ? `<div class="stat"><b>${fmt(cmj.team.median)} cm</b><span>Takım medyanı (n=${cmj.team.n})</span></div>` : ''}
    ${ag?.percentile != null ? `<div class="stat"><b>%${ag.percentile}</b><span>${ag.age} yaş dilimi (n=${ag.n})</span></div>` : ''}
  </div>` : ''}
  <div class="headline">${esc(b.headline)}</div>
  <p>${esc(b.summary)}</p>
  <div class="two"><div><h2>Güçlü yönler</h2>${list(b.strengths)}</div><div><h2>Gelişim alanları</h2>${list(b.focus_areas)}</div></div>
  <h2>Çalışma önerileri</h2>
  ${b.recommendations.map((r, i) => `<div class="rec"><span class="n">${i + 1}</span><div><b>${esc(r.title)}</b><span class="freq">${esc(r.frequency)}</span><br/><span class="muted">${esc(r.detail)}</span></div></div>`).join('')}
  <h2>Sakatlık riski · dikkat noktaları <span class="pill" style="background:${lvlColor}">${esc(lvl)}</span></h2>
  ${list(b.injury_risk.notes)}
  ${b.injury_risk.data_gaps.length ? `<p class="muted">Eksik testler: ${esc(b.injury_risk.data_gaps.join(', '))}</p>` : ''}
  ${rows ? `<h2>Ölçümler</h2><table>${rows}</table>` : ''}
  <p class="note">Bu rapor ölçülen performans değerlerine dayanır ve tıbbi değerlendirme değildir. Ağrı veya şikâyet varsa sağlık profesyoneline danışın.
  Kaynak: ${esc(rep.sources.map((s) => `${s.test} (protokol v${s.protocol_version}, ${s.result_ids.length} sonuç)`).join(', ') || '—')}.</p>
  </body></html>`;
}

export async function shareReportPdf(p: AthleteProfile, rep: AthleteReport, club: string,
  logo: { uri: string; headers?: Record<string, string> } | null) {
  const html = reportHtml(p, rep, club, await logoDataUri(logo));
  if (Platform.OS === 'web') {
    await Print.printAsync({ html });
    return;
  }
  const { uri } = await Print.printToFileAsync({ html, width: 595, height: 842 });
  const name = `${p.athlete.name} gelişim raporu`;
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: name });
  } else {
    await Print.printAsync({ uri });
  }
}
