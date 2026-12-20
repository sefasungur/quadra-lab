export const C = {
  bg: '#060A13',
  surface: '#0D1422',
  surface2: '#141D30',
  glass: 'rgba(255,255,255,0.045)',
  line: '#1D2840',
  lineSoft: 'rgba(255,255,255,0.07)',
  text: '#F2F5FA',
  muted: '#7F8BA3',
  faint: '#4A5670',
  lime: '#C6FF3D',
  limeInk: '#0B1220',
  limeSoft: 'rgba(198,255,61,0.12)',
  purple: '#7A2B87',
  purpleSoft: '#C07ACD',
  cyan: '#5CE1E6',
  danger: '#FF6B6B',
  warn: '#FFC24B',
  ok: '#C6FF3D',
};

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

export const statusColor: Record<string, string> = {
  capturing: C.muted,
  uploading: C.muted,
  analyzing: C.warn,
  valid: C.lime,
  retake_required: C.danger,
  review_required: C.purpleSoft,
};

export function fmtDate(iso: string) {
  const d = new Date(iso);
  return d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function heightOf(metrics?: { code: string; value: number }[] | null) {
  return metrics?.find((m) => m.code === 'jump_height')?.value;
}
