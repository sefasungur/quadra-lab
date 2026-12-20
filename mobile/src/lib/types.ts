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
  role: 'admin' | 'coach';
  organization: { id: string; name: string };
}

export interface AthleteRow extends Athlete {
  team_id: string;
  team_name: string;
  last_cmj: { value: number; measured_at: string } | null;
  prev_cmj: { value: number; measured_at: string } | null;
  cmj_count: number;
}
