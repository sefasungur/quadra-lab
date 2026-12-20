import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { useColorScheme } from 'react-native';

import { rebuildStyles } from '../components/ui';
import { applyPalette, DARK, LIGHT } from './theme';

export type ThemeMode = 'system' | 'light' | 'dark';
const K = 'ql.themeMode';

interface ThemeState { mode: ThemeMode; scheme: 'light' | 'dark'; setMode(m: ThemeMode): void }
const Ctx = createContext<ThemeState | null>(null);

/** Aydınlık, karanlık veya telefonu izleyen otomatik tema. Değişince ağaç yeniden çizilir. */
export function ThemeProvider({ children }: { children: (scheme: 'light' | 'dark') => React.ReactNode }) {
  const system = useColorScheme();
  const [mode, setModeState] = useState<ThemeMode>('system');
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    AsyncStorage.getItem(K).then((v) => {
      if (v === 'light' || v === 'dark' || v === 'system') setModeState(v);
      setLoaded(true);
    });
  }, []);
  const scheme: 'light' | 'dark' = mode === 'system' ? (system === 'light' ? 'light' : 'dark') : mode;
  // Palet, çocuklar çizilmeden önce uygulanmalı
  useMemo(() => { applyPalette(scheme === 'light' ? LIGHT : DARK); rebuildStyles(); }, [scheme]);
  const value = useMemo(() => ({
    mode, scheme,
    setMode: (m: ThemeMode) => { setModeState(m); AsyncStorage.setItem(K, m); },
  }), [mode, scheme]);
  if (!loaded) return null;
  return <Ctx.Provider value={value}>{children(scheme)}</Ctx.Provider>;
}

export function useThemeMode() {
  const v = useContext(Ctx);
  if (!v) throw new Error('ThemeProvider eksik');
  return v;
}
