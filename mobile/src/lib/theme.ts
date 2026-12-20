export type Palette = typeof DARK;

export const DARK = {
  scheme: 'dark' as 'dark' | 'light',
  bg: '#070B14',
  surface: '#0F1624',
  surface2: '#161F31',
  glass: 'rgba(255,255,255,0.045)',
  line: '#1E2940',
  lineSoft: 'rgba(255,255,255,0.075)',
  text: '#F2F5FA',
  muted: '#8590A6',
  muted2: '#B9C2D3',
  faint: '#4C5873',
  lime: '#C6FF3D',
  limeInk: '#0B1220',
  limeSoft: 'rgba(198,255,61,0.12)',
  purple: '#7A2B87',
  purpleSoft: '#C07ACD',
  cyan: '#5CE1E6',
  danger: '#FF6B6B',
  dangerBg: '#3A1C25',
  dangerText: '#FFC9C9',
  warn: '#FFC24B',
  ok: '#C6FF3D',
  heroA: '#3B1350',
  heroB: '#1A0F2E',
  heroText: '#D7CCE0',
  figMain: '#EAF0FA',
  figBack: '#7D8AA6',
  figDimMain: '#5B6782',
  figDimBack: '#3A4560',
  figDimAcc: '#56606F',
  auraA: 0.2,
  auraB: 0.07,
};

export const LIGHT: Palette = {
  scheme: 'light',
  bg: '#F4F6FA',
  surface: '#FFFFFF',
  surface2: '#EEF1F6',
  glass: 'rgba(11,18,32,0.04)',
  line: '#DCE1EA',
  lineSoft: 'rgba(11,18,32,0.08)',
  text: '#0E1525',
  muted: '#5E6A80',
  muted2: '#465269',
  faint: '#9AA4B5',
  lime: '#5A9C00',
  limeInk: '#FFFFFF',
  limeSoft: 'rgba(90,156,0,0.12)',
  purple: '#7A2B87',
  purpleSoft: '#8E3E9C',
  cyan: '#0E9AA2',
  danger: '#D93A3A',
  dangerBg: '#FCE7E7',
  dangerText: '#9B1C1C',
  warn: '#B7790A',
  ok: '#5A9C00',
  heroA: '#F3E4F7',
  heroB: '#F8F1FB',
  heroText: '#4A3556',
  figMain: '#1B2436',
  figBack: '#7F8BA2',
  figDimMain: '#A7B0C0',
  figDimBack: '#C7CEDA',
  figDimAcc: '#B5BDCA',
  auraA: 0.1,
  auraB: 0.06,
};

/** Etkin renkler. Tema değişince yerinde güncellenir ve uygulama ağacı yeniden çizilir. */
export const C: Palette = { ...DARK };

export function applyPalette(p: Palette) {
  Object.assign(C, p);
}

/** #RRGGBB rengine saydamlık ekler. */
export function alpha(hex: string, a: number) {
  if (hex.startsWith('rgba')) return hex;
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

export const glow = (color: string, radius = 18, opacity = 0.45) => ({
  shadowColor: color, shadowOpacity: opacity, shadowRadius: radius, shadowOffset: { width: 0, height: 0 }, elevation: 8,
});

export const R = { sm: 8, md: 14, lg: 20 };

export const reasonText: Record<string, string> = {
  person_not_detected: 'Sporcu görüntüde bulunamadı',
  feet_out_of_frame: 'Ayaklar kadraj dışında kaldı',
  takeoff_not_detected: 'Kalkış görülmedi',
  landing_not_in_frame: 'İniş kadrajda değil',
  multiple_jumps: 'Klipte birden fazla sıçrama var',
  flight_time_out_of_range: 'Uçuş süresi beklenen aralıkta değil',
  low_frame_rate: 'Kare hızı çok düşük',
  camera_moved: 'Telefon hareket etti',
  clip_too_short: 'Klip çok kısa',
  analysis_error: 'Video çözümlenemedi, inceleme gerekli',
  coach_invalidated: 'Antrenör geçersiz saydı',
};

export const statusText: Record<string, string> = {
  capturing: 'Çekiliyor',
  uploading: 'Yükleniyor',
  analyzing: 'Analizde',
  valid: 'Geçerli',
  retake_required: 'Yeniden çekim',
  review_required: 'İnceleme gerekli',
};

/** Durum renkleri; etkin temadan okunur. */
export const statusColor: Record<string, string> = new Proxy({} as Record<string, string>, {
  get: (_t, k: string) => ({
    capturing: C.muted, uploading: C.muted, analyzing: C.warn, valid: C.lime,
    retake_required: C.danger, review_required: C.purpleSoft,
  } as Record<string, string>)[k],
});

export function fmtDate(iso: string) {
  const d = new Date(iso);
  return d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function heightOf(metrics?: { code: string; value: number }[] | null) {
  return metrics?.find((m) => m.code === 'jump_height')?.value;
}
