/* Test kataloğu sunucudan gelir (OTA): yeni test, açıklama ve açık/kapalı durumu uygulama
   güncellemesi olmadan değişir. Sunucuya ulaşılamazsa son indirilen kopya, o da yoksa
   uygulamayla gelen katalog kullanılır. Çekim kuralları oturumla birlikte protokolden gelir. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';

import { useApp } from './app-state';
import { CATALOG, CatalogTest } from './catalog';

export type LiveTest = CatalogTest & { locked?: boolean };
const KEY = 'ql.catalog.v1';
let memo: LiveTest[] | null = null;
const listeners = new Set<(t: LiveTest[]) => void>();

function publish(t: LiveTest[]) {
  memo = t;
  listeners.forEach((l) => l(t));
}

const valid = (t: any): t is LiveTest =>
  t && typeof t.code === 'string' && typeof t.name === 'string' && typeof t.category === 'string';

export function useCatalog(): LiveTest[] {
  const { api, me } = useApp();
  const [tests, setTests] = useState<LiveTest[]>(memo ?? CATALOG);
  useEffect(() => {
    listeners.add(setTests);
    return () => { listeners.delete(setTests); };
  }, []);
  useEffect(() => {
    if (!me) return;
    let off = false;
    (async () => {
      if (!memo) {
        const cached = await AsyncStorage.getItem(KEY).catch(() => null);
        if (cached && !off) {
          try { publish(JSON.parse(cached)); } catch {}
        }
      }
      try {
        const c = await api.catalog();
        const list = (c.tests || []).filter(valid).map((t) => ({ ...t, short: t.short || t.name, motion: t.motion || 'cmj' }));
        if (list.length && !off) {
          publish(list);
          AsyncStorage.setItem(KEY, JSON.stringify(list)).catch(() => {});
        }
      } catch {}
    })();
    return () => { off = true; };
  }, [api, me, me?.organization.plan]);
  return tests;
}
