export type Palette = typeof DARK;

// Logo moru üzerine kurulu sakin palet. Anahtar adları (lime, cyan…) eski kodla uyum için korunur:
// "lime" artık vurgu rengi (logo moru), "cyan" ikincil, sakin çelik mavisi.
export const DARK = {
  scheme: 'dark' as 'dark' | 'light',
  bg: '#0F1115',
  surface: '#171A20',
  surface2: '#1F232B',
  glass: '#1B1F26',
  line: '#2A2F39',
  lineSoft: '#252A33',
  text: '#ECEEF2',
  muted: '#8C94A3',
  muted2: '#B7BDC8',
  faint: '#5A6170',
  lime: '#B98AC6',
  limeInk: '#1A1020',
  limeSoft: 'rgba(185,138,198,0.14)',
  purple: '#7A2B87',
  purpleSoft: '#C9A3D3',
  cyan: '#86A6BF',
  danger: '#E07A7A',
  dangerBg: '#2E1E22',
  dangerText: '#F2C4C4',
  warn: '#D6A85A',
  ok: '#74B993',
  heroA: '#1F232B',
  heroB: '#171A20',
  heroText: '#B7BDC8',
  figMain: '#E3E6EC',
  figBack: '#7D8596',
  figDimMain: '#59606E',
  figDimBack: '#3D434F',
  figDimAcc: '#575E6B',
  auraA: 0,
  auraB: 0,
};

export const LIGHT: Palette = {
  scheme: 'light',
  bg: '#F5F5F7',
  surface: '#FFFFFF',
  surface2: '#F0F0F3',
  glass: '#F7F7F9',
  line: '#E2E2E8',
  lineSoft: '#EAEAEF',
  text: '#16141A',
  muted: '#646270',
  muted2: '#47454F',
  faint: '#A3A1AC',
  lime: '#7A2B87',
  limeInk: '#FFFFFF',
  limeSoft: 'rgba(122,43,135,0.08)',
  purple: '#7A2B87',
  purpleSoft: '#7A2B87',
  cyan: '#46708F',
  danger: '#C24141',
  dangerBg: '#FBEDED',
  dangerText: '#8E2020',
  warn: '#A8730F',
  ok: '#2F8A5B',
  heroA: '#F0F0F3',
  heroB: '#FFFFFF',
  heroText: '#47454F',
  figMain: '#24212B',
  figBack: '#8A8796',
  figDimMain: '#ABA9B4',
  figDimBack: '#CBCAD2',
  figDimAcc: '#B9B7C1',
  auraA: 0,
  auraB: 0,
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

/** Eskiden neon ışıma veriyordu; sade tasarımda ışıma yok. Çağrılar yerinde kalabilir. */
export const glow = (_color?: string, _radius?: number, _opacity?: number) => ({});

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
    capturing: C.muted, uploading: C.muted, analyzing: C.warn, valid: C.ok,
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

/** Kamera ekranı her temada siyah zemin üzerindedir: yazılar temadan bağımsız açık renk. */
export const CAM = {
  text: '#FFFFFF',
  muted: 'rgba(255,255,255,0.72)',
  accent: '#D4B0DE', // logo morunun siyah üzerinde okunan açık tonu
  accentInk: '#1A1020',
  danger: '#FF8A8A',
  warn: '#F2C36B',
  panel: 'rgba(255,255,255,0.08)',
  line: 'rgba(255,255,255,0.28)',
} as const;
