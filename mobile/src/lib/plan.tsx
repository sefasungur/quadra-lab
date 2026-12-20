/* Kulübün planı (Ücretsiz / Pro). Sunucu esastır; satın alma sonrası RevenueCat web kancası
   planı günceller, uygulama burada yeniden okur. */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import { useApp } from './app-state';
import type { PlanInfo } from './types';

interface PlanState {
  plan: PlanInfo | null;
  isPro: boolean;
  showAds: boolean;
  refresh(): Promise<PlanInfo | null>;
}

const Ctx = createContext<PlanState>({ plan: null, isPro: false, showAds: false, refresh: async () => null });

export function PlanProvider({ children }: { children: React.ReactNode }) {
  const { api, me } = useApp();
  const [plan, setPlan] = useState<PlanInfo | null>(null);
  const refresh = useCallback(async () => {
    try {
      const p = await api.plan();
      setPlan(p);
      return p;
    } catch {
      return null; // eski sunucu: plan uç noktası yok, kısıt yokmuş gibi davran
    }
  }, [api]);
  useEffect(() => {
    if (me) refresh();
    else setPlan(null);
  }, [me, refresh]);
  const value = useMemo<PlanState>(() => ({
    plan,
    isPro: plan ? plan.plan === 'pro' : true,
    showAds: !!plan?.features.ads,
    refresh,
  }), [plan, refresh]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const usePlan = () => useContext(Ctx);
