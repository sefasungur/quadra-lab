export const C = {
  bg: '#0B1220',
  surface: '#131C2E',
  surface2: '#1B2740',
  line: '#26334F',
  text: '#F2F5FA',
  muted: '#8B97AD',
  lime: '#C6FF3D',
  limeInk: '#0B1220',
  purple: '#7A2B87',
  purpleSoft: '#B36BC0',
  danger: '#FF6B6B',
  warn: '#FFC24B',
  ok: '#C6FF3D',
};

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
