import { Stack, useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { Glass } from '../components/kit';
import { Icon, IconName } from '../components/Icon';
import { ErrorText, Loading } from '../components/ui';
import { useApp } from '../lib/app-state';
import { markNotificationsSeen } from '../lib/notifications';
import { C, alpha } from '../lib/theme';
import type { AppNotification } from '../lib/types';

const KIND: Record<AppNotification['kind'], { icon: IconName; color: () => string }> = {
  review: { icon: 'alert', color: () => C.warn ?? C.lime },
  result: { icon: 'trend', color: () => C.ok },
  report: { icon: 'doc', color: () => C.lime },
  integration: { icon: 'shield', color: () => C.muted2 },
};

function ago(iso: string | null) {
  if (!iso) return '';
  const d = new Date(iso);
  const mins = Math.round((Date.now() - d.getTime()) / 60000);
  if (mins < 1) return 'şimdi';
  if (mins < 60) return `${mins} dk önce`;
  const h = Math.round(mins / 60);
  if (h < 24) return `${h} saat önce`;
  const days = Math.round(h / 24);
  if (days < 7) return `${days} gün önce`;
  return d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' });
}

export default function Notifications() {
  const { api } = useApp();
  const router = useRouter();
  const [items, setItems] = useState<AppNotification[] | null>(null);
  const [seen, setSeen] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setErr(null);
    try {
      const [r, s] = await Promise.all([api.notifications(), AsyncStorage.getItem('ql.notifications.seen')]);
      setItems(r.items);
      setSeen(s);
      await markNotificationsSeen();
    } catch (e: any) {
      setErr(e?.message ?? 'Bildirimler alınamadı');
      setItems((x) => x ?? []);
    }
  }, [api]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  if (!items) return <Loading />;
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Stack.Screen options={{ title: 'Bildirimler' }} />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: 40 }}
        refreshControl={<RefreshControl refreshing={refreshing} tintColor={C.muted}
          onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}>
        <ErrorText error={err} />
        {items.length === 0 && !err ? (
          <View style={{ alignItems: 'center', paddingTop: 80, gap: 10 }}>
            <View style={{ width: 56, height: 56, borderRadius: 18, backgroundColor: C.surface, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="bell" size={24} color={C.muted} />
            </View>
            <Text style={{ color: C.text, fontWeight: '800', fontSize: 16 }}>Bildirim yok</Text>
            <Text style={{ color: C.muted, textAlign: 'center', maxWidth: 260 }}>Yeni sonuçlar, inceleme bekleyen denemeler ve raporlar burada görünür.</Text>
          </View>
        ) : items.map((n) => {
          const k = KIND[n.kind] ?? KIND.result;
          const isNew = !!n.at && (!seen || n.at > seen);
          return (
            <Glass key={n.id} onPress={() => router.push(n.link as any)} style={{ flexDirection: 'row', gap: 12, alignItems: 'center', paddingVertical: 12 }}>
              <View style={{ width: 38, height: 38, borderRadius: 12, backgroundColor: alpha(k.color(), 0.14), alignItems: 'center', justifyContent: 'center' }}>
                <Icon name={k.icon} size={18} color={k.color()} />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Text style={{ color: C.text, fontWeight: '800', fontSize: 14.5, flexShrink: 1 }} numberOfLines={1}>{n.title}</Text>
                  {isNew && <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: C.purple }} />}
                </View>
                <Text style={{ color: C.muted, fontSize: 13 }} numberOfLines={2}>{n.body}</Text>
              </View>
              <Text style={{ color: C.faint, fontSize: 11.5 }}>{ago(n.at)}</Text>
            </Glass>
          );
        })}
      </ScrollView>
    </View>
  );
}
