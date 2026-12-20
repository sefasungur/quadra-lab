/* Telefonda canlı iniş algılama: kayıt sırasında karedeki hareket oranından
   "durgun → sıçrama hareketi → iniş → tekrar durgun" dizisini bulur.
   Telefon sabit olmalı (protokol zaten bunu ister). Girdi: değişen piksel oranı (0–1). */

export type DetectorPhase = 'calibrating' | 'ready' | 'moving' | 'settling' | 'done';

export interface DetectorConfig {
  calibrateMs: number;   // kayıt başında gürültü düzeyini ölçme süresi
  minActiveMs: number;   // sıçrama + iniş en az bu kadar hareket üretir
  settleMs: number;      // inişten sonra bu kadar durgunluk → bitir
  minRatio: number;      // hareket eşiğinin alt sınırı
  noiseFactor: number;   // eşik = max(minRatio, gürültü × noiseFactor)
}

export const DEFAULT_DETECTOR: DetectorConfig = {
  calibrateMs: 500, minActiveMs: 450, settleMs: 700, minRatio: 0.012, noiseFactor: 4,
};

export class LandingDetector {
  phase: DetectorPhase = 'calibrating';
  threshold = 0;
  landingAtMs: number | null = null;
  private t0: number | null = null;
  private noise: number[] = [];
  private activeStart: number | null = null;
  private lastActive: number | null = null;
  private run = 0;

  constructor(private cfg: DetectorConfig = DEFAULT_DETECTOR) {}

  /** Her analiz edilen karede çağrılır. true dönerse kayıt durdurulmalı. */
  push(ratio: number, tMs: number): boolean {
    if (this.t0 == null) this.t0 = tMs;
    const t = tMs - this.t0;
    const c = this.cfg;
    if (this.phase === 'done') return true;

    if (this.phase === 'calibrating') {
      this.noise.push(ratio);
      if (t >= c.calibrateMs) {
        const s = [...this.noise].sort((a, b) => a - b);
        const med = s[Math.floor(s.length / 2)] ?? 0;
        this.threshold = Math.max(c.minRatio, med * c.noiseFactor);
        this.phase = 'ready';
      }
      return false;
    }

    const active = ratio > this.threshold;
    if (this.phase === 'ready') {
      // art arda 3 hareketli kare: sıçrama başladı (tek karelik titreşimi yok say)
      this.run = active ? this.run + 1 : 0;
      if (this.run >= 3) {
        this.phase = 'moving';
        this.activeStart = t;
        this.lastActive = t;
      }
      return false;
    }

    if (active && ratio > this.threshold * 0.7) {
      this.lastActive = t;
      if (this.phase === 'settling') this.phase = 'moving';
      return false;
    }
    if (this.phase === 'moving' && t - (this.activeStart ?? t) >= c.minActiveMs) {
      this.phase = 'settling';
    }
    if (this.phase === 'settling' && this.lastActive != null && t - this.lastActive >= c.settleMs) {
      this.phase = 'done';
      this.landingAtMs = this.lastActive;
      return true;
    }
    return false;
  }
}
