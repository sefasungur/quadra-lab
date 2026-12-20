export type AttemptStatus =
  | 'capturing'
  | 'uploading'
  | 'analyzing'
  | 'valid'
  | 'retake_required'
  | 'review_required';

export interface Athlete {
  id: string;
  first_name: string;
  last_name: string;
  name: string;
  birth_year?: number | null;
  jersey_number?: number | null;
}

export interface Team {
  id: string;
  name: string;
  age_group?: string | null;
  athlete_count?: number;
}

export interface Metric {
  code: string;
  value: number;
  unit: string;
  method?: string;
}

export interface Attempt {
  id: string;
  session_id: string;
  athlete_id: string;
  status: AttemptStatus;
  metrics: { flight_time_ms?: number; jump_height_cm?: number } | null;
  quality: Record<string, any> | null;
  reason_code: string | null;
  source: 'auto' | 'manual';
  captured_at: string | null;
  has_video: boolean;
}

export interface Result {
  id: string;
  athlete_id: string;
  team_id: string;
  session_id: string;
  test_code: string;
  protocol_version: number;
  measured_at: string;
  valid_attempts: number;
  metrics: Metric[];
  status: 'published' | 'revoked';
  revision: number;
}

export interface Protocol {
  id: number;
  version: number;
  setup: { camera: string; distance_m: string; framing: string; fps_preferred: number[]; min_fps: number; steps: string[] };
  rules: { required_valid_attempts: number; max_attempts: number; max_clip_seconds: number; clip_seconds?: number };
}

export interface Participant {
  athlete: Athlete;
  position: number;
  status: 'pending' | 'completed' | 'skipped';
  valid_attempts: number;
  required_valid_attempts: number;
  attempts: Attempt[];
  result: Result | null;
}

export interface TestSession {
  id: string;
  team_id: string;
  session_date: string;
  status: 'open' | 'closed';
  test_code: string;
  protocol: Protocol;
  participants: Participant[];
}

export interface SessionListItem {
  id: string;
  team_id: string;
  session_date: string;
  status: string;
  test_code: string;
  participants: number;
}

export interface TeamSummary {
  team_id: string;
  test_code: string;
  groups: {
    protocol_version: number;
    metric: string;
    unit: string;
    median: number;
    n: number;
    period: { from: string; to: string };
  }[];
}

export interface Me {
  id: string;
  name: string;
  email?: string;
  title?: string | null;
  phone?: string | null;
  role: 'admin' | 'coach';
  avatar_url?: string | null;
  organization: { id: string; name: string; city?: string | null; logo_url?: string | null; plan?: 'free' | 'pro' };
}

export interface PlanInfo {
  plan: 'free' | 'pro';
  name: string;
  limits: { teams: number | null; athletes: number | null };
  tests: string[] | null;
  features: { ai_report: boolean; excel_import: boolean; futbolokulu: boolean; ads: boolean };
  expires_at: string | null;
  usage: { teams: number; athletes: number };
  billing_user_id: string;
}

export interface ImportRow {
  row: number; first_name: string; last_name: string; birth_year: number | null; jersey_number: number | null;
  team_name: string; team_id: string | null; status: 'new' | 'duplicate' | 'error' | 'created'; errors: string[];
}
export interface ImportResult {
  dry_run: boolean;
  summary: { new: number; duplicate: number; error: number; total: number; created: number };
  rows: ImportRow[];
}
export interface PickedFile { uri: string; name: string; mime?: string | null; file?: Blob | null }

export interface FoStatus {
  connected: boolean;
  last_sync_at: string | null;
  last_sync: Record<string, any> | null;
}


export interface AgeGroupStat {
  protocol_version: number;
  age: number;
  n: number;
  unit: string;
  median: number;
  p25: number | null;
  p75: number | null;
  percentile?: number | null;
  period: { from: string; to: string };
}

export interface ProfilePoint {
  result_id: string;
  measured_at: string;
  value: number;
  protocol_version: number;
  valid_attempts: number;
  revision: number;
}

export interface ProfileTest {
  code: string;
  name: string;
  measured: boolean;
  metric: { code: string; label: string; unit: string; better: 'higher' | 'lower' } | null;
  results?: ProfilePoint[];
  latest?: ProfilePoint;
  previous?: ProfilePoint | null;
  first?: ProfilePoint;
  personal_best?: number;
  team?: { median: number; n: number; period: { from: string; to: string } } | null;
  age_group?: AgeGroupStat | null;
}

export interface AthleteProfile {
  athlete: Athlete & { age: number | null };
  team: { id: string; name: string; age_group?: string | null } | null;
  tests: ProfileTest[];
  measured_count: number;
}

export interface ReportBody {
  headline: string;
  summary: string;
  strengths: string[];
  focus_areas: string[];
  recommendations: { title: string; detail: string; frequency: string }[];
  injury_risk: { level: 'düşük' | 'izlenmeli' | 'yüksek' | 'belirsiz'; notes: string[]; data_gaps: string[] };
  next_tests: string[];
}

export interface AthleteReport {
  id: string;
  athlete_id: string;
  created_at: string;
  generator: string;
  ai: boolean;
  report: ReportBody;
  sources: { test: string; protocol_version: number; result_ids: string[] }[];
}

export interface AthleteRow extends Athlete {
  team_id: string;
  team_name: string;
  last_cmj: { value: number; measured_at: string } | null;
  prev_cmj: { value: number; measured_at: string } | null;
  cmj_count: number;
}

export interface AppNotification {
  id: string;
  kind: 'review' | 'result' | 'report' | 'integration';
  title: string;
  body: string;
  at: string | null;
  link: string;
}
