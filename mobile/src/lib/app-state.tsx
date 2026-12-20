import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Platform } from 'react-native';

import { Api, createHttpApi, DEFAULT_API_URL, DEMO, getMockApi } from './api';
import type { Me } from './types';
import { UploadQueue } from './uploads';

const K_URL = 'ql.apiUrl';
const K_TOKEN = 'ql.token';

async function getSecret(k: string) {
  if (Platform.OS === 'web') return AsyncStorage.getItem(k);
  return SecureStore.getItemAsync(k);
}
async function setSecret(k: string, v: string | null) {
  if (Platform.OS === 'web') return v == null ? AsyncStorage.removeItem(k) : AsyncStorage.setItem(k, v);
  return v == null ? SecureStore.deleteItemAsync(k) : SecureStore.setItemAsync(k, v);
}

interface AppState {
  ready: boolean;
  demo: boolean;
  api: Api;
  me: Me | null;
  apiUrl: string;
  uploads: UploadQueue;
  signIn(url: string, email: string, password: string): Promise<void>;
  signInDemo(): Promise<void>;
  signOut(): Promise<void>;
  setMe(m: Me): void;
  /** Kulüp logosu için resim kaynağı (sunucuda yetki başlığıyla). */
  logoSource: { uri: string; headers?: Record<string, string> } | null;
  /** Kullanıcının profil görseli. */
  avatarSource: { uri: string; headers?: Record<string, string> } | null;
}

const Ctx = createContext<AppState | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [demo, setDemo] = useState(DEMO);
  const [apiUrl, setApiUrl] = useState(DEFAULT_API_URL);
  const [me, setMe] = useState<Me | null>(null);
  const tokenRef = useRef<string | null>(null);

  const api = useMemo<Api>(
    () => (demo ? getMockApi() : createHttpApi(apiUrl, () => tokenRef.current)),
    [demo, apiUrl],
  );
  const uploads = useMemo(() => new UploadQueue(api), [api]);

  useEffect(() => {
    (async () => {
      if (DEMO) {
        setMe(await getMockApi().me());
        setReady(true);
        return;
      }
      const url = (await AsyncStorage.getItem(K_URL)) || DEFAULT_API_URL;
      const tok = await getSecret(K_TOKEN);
      setApiUrl(url);
      tokenRef.current = tok;
      if (tok && url) {
        try {
          setMe(await createHttpApi(url, () => tok).me());
        } catch {
          // token geçersiz veya sunucuya ulaşılamıyor: girişe dön
        }
      }
      setReady(true);
    })();
  }, []);

  useEffect(() => {
    if (!me) return;
    uploads.start();
    return () => uploads.stop();
  }, [uploads, me]);

  const signIn = useCallback(async (url: string, email: string, password: string) => {
    const clean = url.trim().replace(/\/+$/, '');
    const anon = createHttpApi(clean, () => null);
    const { token } = await anon.login(email.trim(), password);
    tokenRef.current = token;
    await AsyncStorage.setItem(K_URL, clean);
    await setSecret(K_TOKEN, token);
    setDemo(false);
    setApiUrl(clean);
    setMe(await createHttpApi(clean, () => token).me());
  }, []);

  const signInDemo = useCallback(async () => {
    setDemo(true);
    setMe(await getMockApi().me());
  }, []);

  const signOut = useCallback(async () => {
    tokenRef.current = null;
    await setSecret(K_TOKEN, null);
    setMe(null);
    setDemo(DEMO);
  }, []);

  const logoUrl = me?.organization.logo_url;
  const logoSource = useMemo(() => {
    if (!logoUrl) return null;
    if (demo || /^(data:|blob:|file:|https?:)/.test(logoUrl)) return { uri: logoUrl };
    return { uri: apiUrl + logoUrl, headers: tokenRef.current ? { Authorization: `Bearer ${tokenRef.current}` } : undefined };
  }, [logoUrl, demo, apiUrl]);

  const avatarUrl = me?.avatar_url;
  const avatarSource = useMemo(() => {
    if (!avatarUrl) return null;
    if (demo || /^(data:|blob:|file:|https?:)/.test(avatarUrl)) return { uri: avatarUrl };
    return { uri: apiUrl + avatarUrl, headers: tokenRef.current ? { Authorization: `Bearer ${tokenRef.current}` } : undefined };
  }, [avatarUrl, demo, apiUrl]);

  const value = { ready, demo, api, me, apiUrl, uploads, signIn, signInDemo, signOut, setMe, logoSource, avatarSource };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp() {
  const v = useContext(Ctx);
  if (!v) throw new Error('AppProvider eksik');
  return v;
}
