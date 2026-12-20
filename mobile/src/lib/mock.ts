/* Önizleme/demo modu için bellek içi API. Sunucu kurallarının sade bir kopyası. */
import { ApiError, type Api } from './api';
import { CATALOG } from './catalog';
import type { AppNotification, Athlete, AthleteReport, Attempt, ImportResult, Me, Participant, PlanInfo, Result, Team, TestSession } from './types';
import { buildProfile, demoReport } from './mockInsights';

const PROTOCOL = {
  id: 1,
  version: 1,
  setup: {
    camera: 'Yandan, sabit (tripod veya sabit zemin). Telefon yere yakın, ayak hizasında.',
    distance_m: '2–3',
    framing: 'İki ayak ve kalçalar her zaman kadrajda. Kalkış ve iniş aynı yerde.',
    fps_preferred: [240, 120, 60],
    min_fps: 50,
    steps: [
      'Telefonu yan tarafa, sporcudan 2–3 m uzağa ve ayak hizasına yerleştir.',
      'Sporcu ellerini beline koyar, dik durur.',
      'Kayda bas, sporcu 1 sn bekler, hızla çöküp dikey sıçrar. Telefon inişi algılayıp kaydı kendisi bitirir.',
      'İnişte dizler sıçrama anındaki gibi gergin; ayak uçlarıyla iner.',
      'İnişten sonra 1 sn sabit durur, kaydı bitir.',
    ],
  },
  rules: { required_valid_attempts: 2, max_attempts: 5, max_clip_seconds: 8, clip_seconds: 4 },
};

const G = 9.80665;
const h = (ms: number) => Math.round(((G * (ms / 1000) ** 2) / 8) * 1000) / 10;
let seq = 1;
const id = (p: string) => `${p}_${(seq++).toString(36)}${Math.random().toString(36).slice(2, 7)}`;
const wait = (ms = 250) => new Promise((r) => setTimeout(r, ms));

export function createMockApi(): Api {
  const teams: Team[] = [
    { id: 'team_u14a', name: 'U14 A', age_group: 'U14' },
    { id: 'team_u14b', name: 'U14 B', age_group: 'U14' },
    { id: 'team_u12', name: 'U12', age_group: 'U12' },
  ];
  const names = [
    ['Ali', 'Yılmaz', 7], ['Burak', 'Kaya', 9], ['Can', 'Demir', 10], ['Deniz', 'Şahin', 4],
    ['Emre', 'Çelik', 1], ['Furkan', 'Öztürk', 11], ['Mert', 'Arslan', 5], ['Kerem', 'Doğan', 8],
    ['Ozan', 'Kurt', 3], ['Yusuf', 'Aydın', 6], ['Arda', 'Koç', 14], ['Efe', 'Polat', 17],
    ['Baran', 'Er', 2], ['Kaan', 'Taş', 12], ['Umut', 'Yıldız', 15],
  ] as const;
  const athletes: (Athlete & { team_id: string })[] = names.map(([f, l, n], i) => ({
    id: `ath_${i}`, first_name: f, last_name: l, name: `${f} ${l}`, birth_year: i < 12 ? 2012 : 2014, jersey_number: n,
    team_id: i < 8 ? 'team_u14a' : i < 12 ? 'team_u14b' : 'team_u12',
  }));
  const sessions: TestSession[] = [];
  const attempts: Attempt[] = [];
  const results: Result[] = [];

  // Geçmiş üç oturum (grafik için)
  const past = ['2026-10-18', '2026-11-15', '2026-12-06'];
  past.forEach((d, k) => {
    const sid = `ses_past${k}`;
    athletes.forEach((a, i) => {
      if (i >= 8 && k === 0) return;
      const base = 22 + (i * 7) % 11;
      const v = Math.round((base + k * 1.2 + ((i + k) % 3) * 0.4) * 10) / 10;
      results.push({
        id: id('qlr'), athlete_id: a.id, team_id: a.team_id, session_id: sid, test_code: 'cmj',
        protocol_version: 1, measured_at: `${d}T15:00:00Z`, valid_attempts: 2,
        metrics: [{ code: 'jump_height', value: v, unit: 'cm', method: 'flight_time' },
                  { code: 'flight_time', value: Math.round(Math.sqrt((v / 100) * 8 / G) * 1000), unit: 'ms' }],
        status: 'published', revision: 1,
      });
    });
    sessions.push({
      id: sid, team_id: 'team_u14a', session_date: d, status: 'closed', test_code: 'cmj',
      protocol: PROTOCOL as any,
      participants: athletes.filter((a) => a.team_id === 'team_u14a').map((a, i): Participant => ({
        athlete: a, position: i, status: 'completed', valid_attempts: 2, required_valid_attempts: 2,
        attempts: [], result: null,
      })),
    });
  });

  function recompute(s: TestSession, athleteId: string) {
    const p = s.participants.find((x) => x.athlete.id === athleteId);
    const valid = attempts.filter((a) => a.session_id === s.id && a.athlete_id === athleteId && a.status === 'valid');
    let r = results.find((x) => x.session_id === s.id && x.athlete_id === athleteId);
    if (valid.length >= PROTOCOL.rules.required_valid_attempts) {
      const best = valid.reduce((m, a) => ((a.metrics!.jump_height_cm! > m.metrics!.jump_height_cm!) ? a : m));
      const metrics = [
        { code: 'jump_height', value: best.metrics!.jump_height_cm!, unit: 'cm', method: 'flight_time' },
        { code: 'flight_time', value: best.metrics!.flight_time_ms!, unit: 'ms' },
      ];
      if (!r) {
        r = { id: id('qlr'), athlete_id: athleteId, team_id: s.team_id, session_id: s.id, test_code: 'cmj',
              protocol_version: 1, measured_at: new Date().toISOString(), valid_attempts: valid.length,
              metrics, status: 'published', revision: 1 };
        results.push(r);
      } else {
        r.revision += 1; r.status = 'published'; r.metrics = metrics; r.valid_attempts = valid.length;
      }
      if (p && p.status !== 'skipped') p.status = 'completed';
    } else {
      if (r && r.status === 'published') { r.status = 'revoked'; r.revision += 1; }
      if (p && p.status === 'completed') p.status = 'pending';
    }
  }

  function view(s: TestSession): TestSession {
    return {
      ...s,
      participants: s.participants.map((p) => {
        const pa = attempts.filter((a) => a.session_id === s.id && a.athlete_id === p.athlete.id);
        return {
          ...p,
          attempts: pa.map((a) => ({ ...a })),
          valid_attempts: pa.filter((a) => a.status === 'valid').length,
          result: results.find((r) => r.session_id === s.id && r.athlete_id === p.athlete.id) ?? null,
        };
      }),
    };
  }

  const getS = (sid: string) => {
    const s = sessions.find((x) => x.id === sid);
    if (!s) throw new Error('Oturum bulunamadı');
    return s;
  };

  let clip = 0;
  const me: Me = {
    id: 'usr_demo', name: 'Demo Antrenör', email: 'antrenor@quadra.lab', title: 'Atletik performans antrenörü',
    phone: null, role: 'admin', organization: { id: 'org_demo', name: 'Demo Spor Kulübü', city: 'İstanbul', logo_url: null },
  };
  const clone = (m: Me): Me => ({ ...m, organization: { ...m.organization } });
  const reports: AthleteReport[] = [];
  // Demo kulübü Pro başlar; Profil → Plan ekranından ücretsiz sürüm önizlenebilir.
  let plan: 'free' | 'pro' = 'pro';
  me.organization.plan = plan;
  let fo: { connected: boolean; last_sync_at: string | null; last_sync: any } = { connected: false, last_sync_at: null, last_sync: null };
  const pro = (what: string) => {
    if (plan !== 'pro') throw new ApiError(402, `${what} Pro sürümde.`, 'pro_required');
  };
  const demoImport = (commit: boolean): ImportResult => {
    const t = teams[0];
    const rows = [
      ['Arda', 'Koç', 2012, 21, 'new'], ['Ela', 'Yıldız', 2012, 22, 'new'], ['Kerem', 'Aydın', 2013, 23, 'new'],
      ['Mert', 'Kaya', 2012, 5, 'duplicate'], ['', 'Tan', 2012, 9, 'error'],
    ].map(([f, l, by, no, st], i) => ({
      row: i + 2, first_name: f as string, last_name: l as string, birth_year: by as number, jersey_number: no as number,
      team_name: t.name, team_id: t.id, status: (commit && st === 'new' ? 'created' : st) as any,
      errors: st === 'error' ? ['Ad boş'] : [],
    }));
    const n = (k: string) => rows.filter((r) => r.status === k).length;
    return { dry_run: !commit, rows,
      summary: { new: commit ? 0 : n('new'), duplicate: n('duplicate'), error: n('error'), total: rows.length, created: n('created') } };
  };
  return {
    async plan(): Promise<PlanInfo> {
      const free = plan === 'free';
      return { plan, name: free ? 'Ücretsiz' : 'Pro', limits: free ? { teams: 1, athletes: 25 } : { teams: null, athletes: null },
        tests: free ? ['cmj'] : null, expires_at: null, billing_user_id: me.organization.id,
        features: { ai_report: !free, excel_import: !free, futbolokulu: !free, ads: free },
        usage: { teams: teams.length, athletes: athletes.length } };
    },
    async demoSetPlan(p) { await wait(500); plan = p; me.organization.plan = p; },
    async catalog() { return { version: 1, tests: CATALOG.map((t) => ({ ...t, locked: plan === 'free' && t.active && t.code !== 'cmj' })) }; },
    importTemplate() {
      const csv = '\ufeffAd;Soyad;Doğum yılı;Forma no;Takım\nAli;Yılmaz;2012;7;U14 A\n';
      return { url: 'data:text/csv;charset=utf-8,' + encodeURIComponent(csv), headers: {} };
    },
    async importAthletes(_f, dryRun) {
      pro('Excel ile toplu ekleme');
      await wait(700);
      const r = demoImport(!dryRun);
      if (!dryRun) r.rows.filter((x) => x.status === 'created').forEach((x) =>
        athletes.push({ id: id('ath'), first_name: x.first_name, last_name: x.last_name, name: `${x.first_name} ${x.last_name}`,
          birth_year: x.birth_year, jersey_number: x.jersey_number, team_id: x.team_id } as any));
      return r;
    },
    async foStatus() { return { ...fo }; },
    async foSetKey(k) {
      pro('FutbolOkulu.org bağlantısı');
      await wait(600);
      if (k.trim().length < 12) throw new ApiError(400, 'FutbolOkulu anahtarı geçersiz');
      fo.connected = true; return { connected: true, club: 'Demo Spor Kulübü (FutbolOkulu)' };
    },
    async foSync() {
      pro('FutbolOkulu.org bağlantısı');
      await wait(1200);
      const summary = { teams_created: 0, teams_updated: teams.length, athletes_created: 0, athletes_updated: athletes.length,
        memberships_ended: 0, skipped_no_consent: 2, coaches_linked: 1, coaches_pending: [{ name: 'Yardımcı Antrenör', email: null }] };
      fo = { connected: true, last_sync_at: new Date().toISOString(), last_sync: summary };
      return summary;
    },
    async login() { await wait(); return { token: 'demo' }; },
    async me() { return clone(me); },
    async updateMe(p) { await wait(200); Object.assign(me, p); return clone(me); },
    async updateOrg(p) { await wait(200); Object.assign(me.organization, p); return clone(me); },
    async uploadLogo(uri) { await wait(300); me.organization.logo_url = uri; return clone(me); },
    async deleteLogo() { await wait(150); me.organization.logo_url = null; return clone(me); },
    async uploadAvatar(uri) { await wait(300); me.avatar_url = uri; return clone(me); },
    async deleteAvatar() { await wait(150); me.avatar_url = null; return clone(me); },
    async changePassword(current, next) {
      await wait(400);
      if (!current) throw new Error('Mevcut şifre hatalı');
      if (next.length < 8) throw new Error('Yeni şifre en az 8 karakter olmalı');
      return { ok: true, other_sessions_closed: 1 };
    },
    async notifications() {
      await wait(150);
      const name = (aid: string) => athletes.find((a) => a.id === aid)?.name ?? 'Sporcu';
      const recent = results.filter((r) => r.status === 'published').sort((a, b) => b.measured_at.localeCompare(a.measured_at)).slice(0, 4);
      const items: AppNotification[] = [
        { id: 'n_review', kind: 'review', title: 'İnceleme bekleyen deneme', body: `${name('ath_3')}: otomatik ölçüm emin olamadı, kontrol edin.`,
          at: '2026-12-06T15:20:00Z', link: '/(tabs)/sessions' },
        ...recent.map((r) => ({ id: `n_${r.id}`, kind: 'result' as const, title: 'Yeni sonuç',
          body: `${name(r.athlete_id)} · CMJ ${r.metrics[0].value} cm`, at: r.measured_at, link: `/athlete/${r.athlete_id}` })),
        { id: 'n_fo', kind: 'integration', title: 'Davet bekleyen antrenörler', body: '1 antrenörün Quadra Lab hesabı yok.',
          at: '2026-12-05T09:00:00Z', link: '/integrations' },
      ];
      return { items };
    },
    async athleteProfile(aid) {
      await wait(120);
      const a = athletes.find((x) => x.id === aid);
      if (!a) throw new Error('Sporcu bulunamadı');
      return buildProfile(a, teams, athletes, results);
    },
    async reports(aid) { await wait(80); return reports.filter((r) => r.athlete_id === aid); },
    async createReport(aid) {
      pro('Yapay zeka gelişim raporu');
      await wait(2200); // gerçek sunucuda yapay zeka birkaç saniye sürer
      const r = demoReport(await this.athleteProfile(aid));
      reports.unshift(r);
      return r;
    },
    async teams() {
      await wait(100);
      return teams.map((t) => ({ ...t, athlete_count: athletes.filter((a) => a.team_id === t.id).length }));
    },
    async createTeam(name, age_group) {
      if (plan === 'free' && teams.length >= 1) throw new ApiError(402, 'Ücretsiz sürümde en fazla 1 takım. Pro\'ya geçerek sınırı kaldırın.', 'plan_limit');
      const t = { id: id('team'), name, age_group }; teams.push(t); return t; },
    async teamAthletes(tid) { await wait(100); return athletes.filter((a) => a.team_id === tid); },
    async athletes(tid) {
      await wait(80);
      return athletes.filter((a) => !tid || a.team_id === tid).map((a) => {
        const rs = results.filter((r) => r.athlete_id === a.id && r.status === 'published')
          .sort((x, y) => x.measured_at.localeCompare(y.measured_at));
        const pick = (r?: Result) => (r ? { value: r.metrics[0].value, measured_at: r.measured_at } : null);
        return { ...a, team_name: teams.find((t) => t.id === a.team_id)?.name ?? '', last_cmj: pick(rs[rs.length - 1]),
          prev_cmj: pick(rs[rs.length - 2]), cmj_count: rs.length };
      }).sort((x, y) => x.name.localeCompare(y.name, 'tr'));
    },
    async createAthlete(a) {
      const x = { id: id('ath'), name: `${a.first_name} ${a.last_name}`, ...a } as any;
      athletes.push(x); return x;
    },
    async sessions(tid) {
      return sessions.filter((s) => !tid || s.team_id === tid).slice().reverse().map((s) => ({
        id: s.id, team_id: s.team_id, session_date: s.session_date, status: s.status, test_code: 'cmj',
        participants: s.participants.length || athletes.filter((a) => a.team_id === s.team_id).length,
      }));
    },
    async createSession(tid, ids) {
      await wait();
      const roster = athletes.filter((a) => a.team_id === tid);
      const list = ids ? ids.map((i) => roster.find((a) => a.id === i)!).filter(Boolean) : roster;
      const s: TestSession = {
        id: id('ses'), team_id: tid, session_date: new Date().toISOString().slice(0, 10), status: 'open',
        test_code: 'cmj', protocol: PROTOCOL as any,
        participants: list.map((a, i): Participant => ({
          athlete: a, position: i, status: 'pending', valid_attempts: 0,
          required_valid_attempts: PROTOCOL.rules.required_valid_attempts, attempts: [], result: null,
        })),
      };
      sessions.push(s);
      return view(s);
    },
    async session(sid) { await wait(80); return view(getS(sid)); },
    async participantAction(sid, aid, action, position) {
      const s = getS(sid);
      const p = s.participants.find((x) => x.athlete.id === aid)!;
      if (action === 'skip') p.status = 'skipped';
      if (action === 'unskip') { p.status = 'pending'; recompute(s, aid); }
      if (action === 'move' && position != null) {
        s.participants = s.participants.filter((x) => x !== p);
        s.participants.splice(Math.min(position, s.participants.length), 0, p);
        s.participants.forEach((x, i) => (x.position = i));
      }
      return view(s);
    },
    async closeSession(sid) { getS(sid).status = 'closed'; return this.sessionSummary(sid); },
    async sessionSummary(sid) {
      const v = view(getS(sid));
      const row = (p: Participant) => ({ athlete: p.athlete, status: p.status, valid_attempts: p.valid_attempts, result: p.result });
      return {
        completed: v.participants.filter((p) => p.result?.status === 'published').map(row),
        missing: v.participants.filter((p) => p.result?.status !== 'published').map(row),
        review_required: v.participants.filter((p) => p.attempts.some((a) => a.status === 'review_required')).map(row),
      };
    },
    async createAttempt(a) {
      const ex = attempts.find((x) => x.id === a.id);
      if (ex) return ex;
      const at: Attempt = { id: a.id, session_id: a.session_id, athlete_id: a.athlete_id, status: 'uploading',
        metrics: null, quality: null, reason_code: null, source: 'auto', captured_at: a.captured_at, has_video: false };
      attempts.push(at);
      return { ...at };
    },
    async uploadVideo(aid) {
      await wait(700);
      const a = attempts.find((x) => x.id === aid)!;
      if (a.status !== 'uploading') return { ...a };
      a.status = 'analyzing'; a.has_video = true;
      const n = clip++;
      setTimeout(() => {
        // Demo: her dördüncü çekimde iniş kadraj dışında
        if (n % 4 === 2) {
          a.status = 'retake_required'; a.reason_code = 'landing_not_in_frame';
          a.quality = { fps: 240, valid_frames: 512 };
        } else {
          const ft = 430 + Math.round(Math.random() * 110);
          a.status = 'valid';
          a.metrics = { flight_time_ms: ft, jump_height_cm: h(ft) };
          a.quality = { fps: 240, valid_frames: 640, timing_uncertainty_ms: 4.2 };
        }
        recompute(getS(a.session_id), a.athlete_id);
      }, 1800);
      return { ...a };
    },
    async attempt(aid) { return { ...attempts.find((x) => x.id === aid)! }; },
    async reassign(aid, athleteId) {
      const a = attempts.find((x) => x.id === aid)!;
      const s = getS(a.session_id);
      const old = a.athlete_id;
      a.athlete_id = athleteId;
      if (!s.participants.some((p) => p.athlete.id === athleteId)) {
        const ath = athletes.find((x) => x.id === athleteId)!;
        s.participants.push({ athlete: ath, position: s.participants.length, status: 'pending', valid_attempts: 0,
          required_valid_attempts: 2, attempts: [], result: null });
      }
      recompute(s, old); recompute(s, athleteId);
      return { ...a };
    },
    async review(aid, decision, ft) {
      const a = attempts.find((x) => x.id === aid)!;
      if (decision === 'accept_manual' && ft) {
        a.status = 'valid'; a.source = 'manual'; a.reason_code = null;
        a.metrics = { flight_time_ms: ft, jump_height_cm: h(ft) };
      } else if (decision === 'invalidate') {
        a.status = 'retake_required'; a.reason_code = 'coach_invalidated';
      }
      recompute(getS(a.session_id), a.athlete_id);
      return { ...a };
    },
    async athleteResults(aid) {
      await wait(100);
      return {
        athlete: athletes.find((a) => a.id === aid)!,
        results: results.filter((r) => r.athlete_id === aid && r.status === 'published')
          .sort((a, b) => a.measured_at.localeCompare(b.measured_at)),
      };
    },
    async teamSummary(tid) {
      const latest = new Map<string, Result>();
      results.filter((r) => r.team_id === tid && r.status === 'published')
        .sort((a, b) => a.measured_at.localeCompare(b.measured_at))
        .forEach((r) => latest.set(r.athlete_id, r));
      const rs = [...latest.values()];
      const vals = rs.map((r) => r.metrics[0].value).sort((a, b) => a - b);
      const med = vals.length ? (vals.length % 2 ? vals[(vals.length - 1) / 2] : (vals[vals.length / 2 - 1] + vals[vals.length / 2]) / 2) : 0;
      const ds = rs.map((r) => r.measured_at.slice(0, 10)).sort();
      return { team_id: tid, test_code: 'cmj', groups: rs.length ? [{ protocol_version: 1, metric: 'jump_height', unit: 'cm',
        median: Math.round(med * 10) / 10, n: rs.length, period: { from: ds[0], to: ds[ds.length - 1] } }] : [] };
    },
  };
}
