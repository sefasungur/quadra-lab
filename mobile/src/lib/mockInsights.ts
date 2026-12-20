/* Demo modu: sunucudaki sporcu profili, yaş grubu karşılaştırması ve rapor mantığının sade kopyası. */
import { CATALOG } from './catalog';
import type { AgeGroupStat, Athlete, AthleteProfile, AthleteReport, ProfileTest, ReportBody, Result, Team } from './types';

const MIN_NORM_N = 5;
const val = (r: Result) => r.metrics.find((m) => m.code === 'jump_height')!.value;
const median = (xs: number[]) => {
  const v = [...xs].sort((a, b) => a - b);
  return v.length % 2 ? v[(v.length - 1) / 2] : (v[v.length / 2 - 1] + v[v.length / 2]) / 2;
};
const q = (xs: number[], p: number) => {
  const v = [...xs].sort((a, b) => a - b);
  const i = (v.length + 1) * p - 1;
  const lo = Math.max(0, Math.floor(i)), hi = Math.min(v.length - 1, lo + 1);
  return v[lo] + (v[hi] - v[lo]) * (i - lo);
};
const r1 = (x: number) => Math.round(x * 10) / 10;

type A = Athlete & { team_id: string };

function latestBy(results: Result[], key: (r: Result) => string) {
  const m = new Map<string, Result>();
  results.filter((r) => r.status === 'published').sort((a, b) => a.measured_at.localeCompare(b.measured_at))
    .forEach((r) => m.set(key(r), r));
  return [...m.values()];
}

export function ageNorm(athletes: A[], results: Result[], age: number, value?: number): AgeGroupStat | null {
  const byId = new Map(athletes.map((a) => [a.id, a]));
  const rs = latestBy(results, (r) => r.athlete_id).filter((r) => {
    const a = byId.get(r.athlete_id);
    return a?.birth_year && new Date(r.measured_at).getFullYear() - a.birth_year === age;
  });
  if (!rs.length) return null;
  const vals = rs.map(val);
  const ds = rs.map((r) => r.measured_at.slice(0, 10)).sort();
  const pct = value != null && vals.length >= MIN_NORM_N
    ? Math.round((100 * (vals.filter((x) => x < value).length + 0.5 * vals.filter((x) => x === value).length)) / vals.length)
    : null;
  return {
    protocol_version: 1, age, n: vals.length, unit: 'cm', median: r1(median(vals)),
    p25: vals.length >= 4 ? r1(q(vals, 0.25)) : null, p75: vals.length >= 4 ? r1(q(vals, 0.75)) : null,
    percentile: pct, period: { from: ds[0], to: ds[ds.length - 1] },
  };
}

export function buildProfile(a: A, teams: Team[], athletes: A[], results: Result[]): AthleteProfile {
  const mine = results.filter((r) => r.athlete_id === a.id && r.status === 'published')
    .sort((x, y) => x.measured_at.localeCompare(y.measured_at));
  const now = new Date();
  const tests: ProfileTest[] = CATALOG.map((t) => {
    if (t.code !== 'cmj' || !mine.length) return { code: t.code, name: t.name, measured: false, metric: null };
    const pts = mine.map((r) => ({ result_id: r.id, measured_at: r.measured_at, value: val(r), protocol_version: 1,
      valid_attempts: r.valid_attempts, revision: r.revision }));
    const last = pts[pts.length - 1];
    const teamRs = latestBy(results.filter((r) => r.team_id === mine[mine.length - 1].team_id), (r) => r.athlete_id);
    const tds = teamRs.map((r) => r.measured_at.slice(0, 10)).sort();
    const age = a.birth_year ? new Date(last.measured_at).getFullYear() - a.birth_year : null;
    return {
      code: t.code, name: t.name, measured: true,
      metric: { code: 'jump_height', label: 'Sıçrama yüksekliği', unit: 'cm', better: 'higher' },
      results: pts, latest: last, previous: pts.length > 1 ? pts[pts.length - 2] : null, first: pts[0],
      personal_best: Math.max(...pts.map((p) => p.value)),
      team: teamRs.length ? { median: r1(median(teamRs.map(val))), n: teamRs.length, period: { from: tds[0], to: tds[tds.length - 1] } } : null,
      age_group: age != null ? ageNorm(athletes, results, age, last.value) : null,
    };
  });
  const team = teams.find((t) => t.id === a.team_id) ?? null;
  return {
    athlete: { ...a, age: a.birth_year ? now.getFullYear() - a.birth_year : null },
    team: team && { id: team.id, name: team.name, age_group: team.age_group },
    tests, measured_count: tests.filter((t) => t.measured).length,
  };
}

const fmt = (v: number) => String(r1(v)).replace('.', ',');
const day = (iso: string) => new Date(iso).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' });

/** Demo raporu: gerçek sunucuda bu metni yapay zeka, aynı hesaplanmış bulgulardan yazar. */
export function demoReport(p: AthleteProfile): AthleteReport {
  const cmj = p.tests.find((t) => t.code === 'cmj' && t.measured);
  const name = p.athlete.first_name;
  const gaps = ['Ayak bileği hareket açıklığı', 'Tek ayak denge', 'Tek ayak yatay sıçrama'];
  let body: ReportBody;
  if (!cmj || !cmj.results) {
    body = {
      headline: `${name} için henüz ölçüm yok.`,
      summary: 'Rapor için en az bir geçerli test sonucu gerekiyor. İlk CMJ ölçümünden sonra gelişim raporu oluşturulabilir.',
      strengths: [], focus_areas: [], recommendations: [],
      injury_risk: { level: 'belirsiz', notes: ['Değerlendirme için veri yok.'], data_gaps: gaps },
      next_tests: ['Dikey sıçrama (CMJ)', ...gaps.slice(0, 2)],
    };
  } else {
    const pts = cmj.results, last = cmj.latest!, first = cmj.first!;
    const ch = r1(last.value - first.value);
    const tm = cmj.team, ag = cmj.age_group;
    const vsTeam = tm ? r1(last.value - tm.median) : null;
    const strengths: string[] = [], focus: string[] = [], notes: string[] = [];
    if (ch > 0) strengths.push(`Sıçrama yüksekliği ${day(first.measured_at)} ile ${day(last.measured_at)} arasında ${fmt(ch)} cm arttı.`);
    if (ch < 0) focus.push(`Sıçrama yüksekliği ilk ölçüme göre ${fmt(-ch)} cm düştü; bir sonraki ölçümle eğilimi doğrulayın.`);
    if (vsTeam != null && vsTeam >= 1) strengths.push(`Son ölçüm takım medyanının ${fmt(vsTeam)} cm üzerinde (n=${tm!.n}).`);
    if (vsTeam != null && vsTeam <= -1) focus.push(`Son ölçüm takım medyanının ${fmt(-vsTeam)} cm altında (n=${tm!.n}).`);
    if (ag?.percentile != null && ag.percentile >= 60) strengths.push(`${ag.age} yaş grubunda kulüp içinde %${ag.percentile}. dilimde.`);
    if (ag?.percentile != null && ag.percentile <= 35) focus.push(`${ag.age} yaş grubunda kulüp içinde %${ag.percentile}. dilimde; patlayıcı kuvvet önceliklendirilebilir.`);
    focus.push('Tek ayak testleri yapılmadığı için sağ–sol dengesi henüz bilinmiyor.');
    const drop = cmj.personal_best ? (cmj.personal_best - last.value) / cmj.personal_best : 0;
    if (drop >= 0.1 && pts.length >= 3) notes.push(`Son değer kişisel en iyinin %${Math.round(drop * 100)} altında. Yorgunluk veya ani yük artışı olabilir; antrenman yükünü kontrol edin.`);
    else notes.push('Sıçrama performansında dikkat gerektiren bir düşüş görülmedi.');
    notes.push('Yalnız iki ayaklı sıçrama ölçüldü. Bilek esnekliği, denge ve sağ–sol farkı bilinmeden sakatlık yatkınlığı hakkında yorum yapılamaz.');
    body = {
      headline: ch > 0
        ? `${name}, ${pts.length} ölçümde sıçrama yüksekliğini ${fmt(ch)} cm artırdı.`
        : `${name}, son ölçümde ${fmt(last.value)} cm sıçradı.`,
      summary: [
        `Aynı CMJ protokolüyle ${pts.length} oturumda ${pts.map((x) => fmt(x.value)).join(', ')} cm ölçüldü.`,
        tm ? `Son ölçüm takım medyanının (${fmt(tm.median)} cm, n=${tm.n}) ${vsTeam! >= 0 ? `${fmt(vsTeam!)} cm üzerinde` : `${fmt(-vsTeam!)} cm altında`}.` : '',
        ag?.percentile != null ? `${ag.age} yaş grubundaki ${ag.n} sporcu arasında %${ag.percentile}. dilimde.` : '',
      ].filter(Boolean).join(' '),
      strengths, focus_areas: focus,
      recommendations: [
        { title: 'İniş mekaniği', detail: 'Çift ayak sıçrayıp yumuşak iniş; dizler ayak ucu yönünde, kalça geride.', frequency: 'Haftada 2 gün · 10 dk' },
        { title: 'Temel bacak kuvveti', detail: 'Vücut ağırlığıyla squat, geri lunge ve kalça köprüsü. Form bozulmadan 3 set.', frequency: 'Haftada 2 gün · 15 dk' },
        { title: 'Kısa pliometri', detail: 'Alçak kutuya sıçrama ve ip atlama. Seriler arasında tam dinlenme.', frequency: 'Haftada 1–2 gün · 3×6' },
        { title: 'Ayak bileği hareketliliği', detail: 'Diz-duvar esnetmesi ve tek ayak denge çalışması; sonraki testlere hazırlık.', frequency: 'Her antrenman · 5 dk' },
      ],
      injury_risk: { level: drop >= 0.1 && pts.length >= 3 ? 'izlenmeli' : 'belirsiz', notes, data_gaps: gaps },
      next_tests: gaps,
    };
  }
  return {
    id: `rep_${Math.random().toString(36).slice(2, 9)}`, athlete_id: p.athlete.id, created_at: new Date().toISOString(),
    generator: 'demo', ai: false, report: body,
    sources: cmj?.results ? [{ test: cmj.name, protocol_version: 1, result_ids: cmj.results.map((r) => r.result_id) }] : [],
  };
}
