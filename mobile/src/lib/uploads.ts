/* Yükleme kuyruğu: klip telefonda bekletilir, bağlantı gelince aynı deneme kimliğiyle yüklenir.
   Sunucu tarafı aynı kimlik + aynı video için tek deneme tutar (idempotent). */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState, AppStateStatus } from 'react-native';

import type { Api } from './api';
import { ApiError } from './api';

export interface PendingUpload {
  attemptId: string;
  sessionId: string;
  athleteId: string;
  uri: string;
  capturedAt: string;
  device?: Record<string, any>;
  tries: number;
  lastError?: string;
}

const KEY = 'ql.pendingUploads';

export class UploadQueue {
  private items: PendingUpload[] = [];
  private loaded = false;
  private running = false;
  private timer: ReturnType<typeof setInterval> | null = null;
  private sub: { remove(): void } | null = null;
  private listeners = new Set<(items: PendingUpload[]) => void>();

  constructor(private api: Api) {}

  subscribe(fn: (items: PendingUpload[]) => void) {
    this.listeners.add(fn);
    fn(this.items);
    return () => {
      this.listeners.delete(fn);
    };
  }

  private emit() {
    const snap = [...this.items];
    this.listeners.forEach((l) => l(snap));
  }

  private async load() {
    if (this.loaded) return;
    try {
      const raw = await AsyncStorage.getItem(KEY);
      this.items = raw ? JSON.parse(raw) : [];
    } catch {
      this.items = [];
    }
    this.loaded = true;
    this.emit();
  }

  private async save() {
    await AsyncStorage.setItem(KEY, JSON.stringify(this.items));
    this.emit();
  }

  async add(item: Omit<PendingUpload, 'tries'>) {
    await this.load();
    if (!this.items.some((i) => i.attemptId === item.attemptId)) {
      this.items.push({ ...item, tries: 0 });
      await this.save();
    }
    return this.flush();
  }

  start() {
    this.load().then(() => this.flush());
    this.timer = setInterval(() => this.flush(), 15000);
    this.sub = AppState.addEventListener('change', (s: AppStateStatus) => {
      if (s === 'active') this.flush();
    });
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.sub?.remove();
    this.timer = null;
  }

  async flush() {
    await this.load();
    if (this.running) return;
    this.running = true;
    try {
      for (const it of [...this.items]) {
        try {
          await this.api.createAttempt({
            id: it.attemptId, session_id: it.sessionId, athlete_id: it.athleteId,
            captured_at: it.capturedAt, device: it.device,
          });
          await this.api.uploadVideo(it.attemptId, it.uri);
          this.items = this.items.filter((x) => x.attemptId !== it.attemptId);
          await this.save();
        } catch (e: any) {
          // 4xx (409 hariç) kalıcı hatadır; kuyruktan çıkar. Ağ hatası: sonra tekrar dene.
          const permanent = e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 408 && e.status !== 429;
          if (permanent) {
            this.items = this.items.filter((x) => x.attemptId !== it.attemptId);
          } else {
            it.tries += 1;
            it.lastError = String(e?.message ?? e);
          }
          await this.save();
        }
      }
    } finally {
      this.running = false;
    }
  }
}
