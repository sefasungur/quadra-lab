import type {
  AppNotification, AthleteProfile, AthleteReport, AthleteRow, Athlete, Attempt, FoStatus, ImportResult, Me, PickedFile, PlanInfo, Result,
  SessionListItem, Team, TeamSummary, TestSession,
} from './types';
import type { CatalogTest } from './catalog';
import { createMockApi } from './mock';

export interface Api {
  login(email: string, password: string): Promise<{ token: string }>;
  me(): Promise<Me>;
  teams(): Promise<Team[]>;
  createTeam(name: string, ageGroup?: string): Promise<Team>;
  teamAthletes(teamId: string): Promise<Athlete[]>;
  athletes(teamId?: string): Promise<AthleteRow[]>;
  createAthlete(a: { first_name: string; last_name: string; birth_year?: number; jersey_number?: number; team_id: string }): Promise<Athlete>;
  sessions(teamId?: string): Promise<SessionListItem[]>;
  createSession(teamId: string, athleteIds?: string[]): Promise<TestSession>;
  session(id: string): Promise<TestSession>;
  participantAction(sessionId: string, athleteId: string, action: 'skip' | 'unskip' | 'move', position?: number): Promise<TestSession>;
  closeSession(id: string): Promise<any>;
  sessionSummary(id: string): Promise<{ completed: any[]; missing: any[]; review_required: any[] }>;
  createAttempt(a: { id: string; session_id: string; athlete_id: string; captured_at: string; device?: any }): Promise<Attempt>;
  uploadVideo(attemptId: string, uri: string): Promise<Attempt>;
  attempt(id: string): Promise<Attempt>;
  reassign(attemptId: string, athleteId: string): Promise<Attempt>;
  review(attemptId: string, decision: 'accept_manual' | 'invalidate' | 'reanalyze', flightTimeMs?: number): Promise<Attempt>;
  athleteResults(athleteId: string): Promise<{ athlete: Athlete; results: Result[] }>;
  teamSummary(teamId: string): Promise<TeamSummary>;
  updateMe(p: { name?: string; title?: string; phone?: string }): Promise<Me>;
  updateOrg(p: { name?: string; city?: string }): Promise<Me>;
  uploadLogo(uri: string, mime?: string): Promise<Me>;
  deleteLogo(): Promise<Me>;
  uploadAvatar(uri: string, mime?: string): Promise<Me>;
  deleteAvatar(): Promise<Me>;
  changePassword(current: string, next: string): Promise<{ ok: boolean; other_sessions_closed: number }>;
  notifications(): Promise<{ items: AppNotification[] }>;
  athleteProfile(athleteId: string): Promise<AthleteProfile>;
  reports(athleteId: string): Promise<AthleteReport[]>;
  createReport(athleteId: string): Promise<AthleteReport>;
  plan(): Promise<PlanInfo>;
  catalog(): Promise<{ version: number; tests: (CatalogTest & { locked?: boolean })[] }>;
  /** Excel şablonunun adresi ve yetki başlığı (indirme için). */
  importTemplate(): { url: string; headers: Record<string, string> };
  importAthletes(file: PickedFile, dryRun: boolean, teamId?: string): Promise<ImportResult>;
  foStatus(): Promise<FoStatus>;
  foSetKey(apiKey: string): Promise<{ connected: boolean; club?: string }>;
  foSync(): Promise<Record<string, any>>;
  /** Yalnız demo: mağaza satın alımını taklit eder. */
  demoSetPlan?(plan: 'free' | 'pro'): Promise<void>;
}

export class ApiError extends Error {
  constructor(public status: number, message: string, public code?: string) {
    super(message);
  }
}

/** Ücretsiz sürüm sınırı veya Pro özelliği: ekran Pro sayfasını önerir. */
export const isProError = (e: unknown) => e instanceof ApiError && e.status === 402;

export function createHttpApi(baseUrl: string, getToken: () => string | null): Api {
  const base = baseUrl.replace(/\/+$/, '');
  async function req<T>(method: string, path: string, body?: any, isForm = false): Promise<T> {
    const headers: Record<string, string> = {};
    const tok = getToken();
    if (tok) headers.Authorization = `Bearer ${tok}`;
    if (body && !isForm) headers['Content-Type'] = 'application/json';
    const res = await fetch(base + path, {
      method,
      headers,
      body: body ? (isForm ? body : JSON.stringify(body)) : undefined,
    });
    if (!res.ok) {
      let msg = `${res.status}`;
      let code: string | undefined;
      try {
        const j = await res.json();
        const d = j.detail;
        if (typeof d === 'string') msg = d;
        else if (d && typeof d.message === 'string') { msg = d.message; code = d.code; }
        else msg = JSON.stringify(d ?? j);
      } catch {}
      throw new ApiError(res.status, msg, code);
    }
    return res.json();
  }
  return {
    login: (email, password) => req('POST', '/v1/auth/login', { email, password }),
    me: () => req('GET', '/v1/me'),
    teams: () => req('GET', '/v1/teams'),
    createTeam: (name, age_group) => req('POST', '/v1/teams', { name, age_group }),
    teamAthletes: (id) => req('GET', `/v1/teams/${id}/athletes`),
    athletes: (teamId) => req('GET', `/v1/athletes${teamId ? `?team_id=${teamId}` : ''}`),
    createAthlete: (a) => req('POST', '/v1/athletes', a),
    sessions: (teamId) => req('GET', `/v1/sessions${teamId ? `?team_id=${teamId}` : ''}`),
    createSession: (team_id, athlete_ids) => req('POST', '/v1/sessions', { team_id, test_code: 'cmj', athlete_ids }),
    session: (id) => req('GET', `/v1/sessions/${id}`),
    participantAction: (sid, aid, action, position) =>
      req('POST', `/v1/sessions/${sid}/participants/${aid}`, { action, position }),
    closeSession: (id) => req('POST', `/v1/sessions/${id}/close`),
    sessionSummary: (id) => req('GET', `/v1/sessions/${id}/summary`),
    createAttempt: (a) => req('POST', '/v1/attempts', a),
    uploadVideo: (id, uri) => {
      const fd = new FormData();
      const name = uri.split('/').pop() || 'clip.mp4';
      // React Native FormData dosya nesnesi
      fd.append('file', { uri: uri.startsWith('file://') ? uri : `file://${uri}`, name, type: 'video/mp4' } as any);
      return req('PUT', `/v1/attempts/${id}/video`, fd, true);
    },
    attempt: (id) => req('GET', `/v1/attempts/${id}`),
    reassign: (id, athlete_id) => req('POST', `/v1/attempts/${id}/reassign`, { athlete_id }),
    review: (id, decision, flight_time_ms) => req('POST', `/v1/attempts/${id}/review`, { decision, flight_time_ms }),
    athleteResults: (id) => req('GET', `/v1/athletes/${id}/results?test_code=cmj`),
    teamSummary: (id) => req('GET', `/v1/teams/${id}/summary?test_code=cmj`),
    updateMe: (p) => req('PATCH', '/v1/me', p),
    updateOrg: (p) => req('PATCH', '/v1/organization', p),
    uploadLogo: async (uri, mime = 'image/png') => {
      const fd = new FormData();
      if (uri.startsWith('data:') || uri.startsWith('blob:')) {
        // web: seçilen dosya blob olarak gelir
        const blob = await (await fetch(uri)).blob();
        fd.append('file', blob as any, 'logo');
      } else {
        fd.append('file', { uri, name: 'logo', type: mime } as any);
      }
      return req('PUT', '/v1/organization/logo', fd, true);
    },
    deleteLogo: () => req('DELETE', '/v1/organization/logo'),
    uploadAvatar: async (uri, mime = 'image/jpeg') => {
      const fd = new FormData();
      if (uri.startsWith('data:') || uri.startsWith('blob:')) {
        const blob = await (await fetch(uri)).blob();
        fd.append('file', blob as any, 'avatar');
      } else {
        fd.append('file', { uri, name: 'avatar', type: mime } as any);
      }
      return req('PUT', '/v1/me/avatar', fd, true);
    },
    deleteAvatar: () => req('DELETE', '/v1/me/avatar'),
    changePassword: (current, next) => req('POST', '/v1/me/password', { current_password: current, new_password: next }),
    notifications: () => req('GET', '/v1/notifications'),
    athleteProfile: (id) => req('GET', `/v1/athletes/${id}/profile`),
    reports: (id) => req('GET', `/v1/athletes/${id}/reports`),
    createReport: (id) => req('POST', `/v1/athletes/${id}/reports`),
    plan: () => req('GET', '/v1/plan'),
    catalog: () => req('GET', '/v1/catalog'),
    importTemplate: () => {
      const tok = getToken();
      const headers: Record<string, string> = tok ? { Authorization: `Bearer ${tok}` } : {};
      return { url: base + '/v1/athletes/import/template', headers };
    },
    importAthletes: (f, dryRun, teamId) => {
      const fd = new FormData();
      if (f.file) fd.append('file', f.file as any, f.name);
      else fd.append('file', { uri: f.uri, name: f.name, type: f.mime || 'application/octet-stream' } as any);
      const q = `?dry_run=${dryRun}` + (teamId ? `&team_id=${encodeURIComponent(teamId)}` : '');
      return req('POST', `/v1/athletes/import${q}`, fd, true);
    },
    foStatus: () => req('GET', '/v1/integrations/futbolokulu/status'),
    foSetKey: (api_key) => req('PUT', '/v1/integrations/futbolokulu/source', { api_key }),
    foSync: () => req('POST', '/v1/integrations/futbolokulu/sync'),
  };
}

export const DEMO = process.env.EXPO_PUBLIC_DEMO === '1';
export const DEFAULT_API_URL = process.env.EXPO_PUBLIC_API_URL || 'https://lab.quadrafutbol.com';

let mockSingleton: Api | null = null;
export function getMockApi(): Api {
  if (!mockSingleton) mockSingleton = createMockApi();
  return mockSingleton;
}
