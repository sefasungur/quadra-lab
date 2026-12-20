/* Bildirimlerin okunma durumu cihazda tutulur: son açılış zamanından yeni olanlar okunmamış sayılır. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';

import { useApp } from './app-state';
import type { AppNotification } from './types';

const KEY = 'ql.notifications.seen';

export async function markNotificationsSeen(at = new Date().toISOString()) {
  await AsyncStorage.setItem(KEY, at);
}

export function useUnreadCount() {
  const { api, me } = useApp();
  const [count, setCount] = useState(0);
  const load = useCallback(() => {
    if (!me) return;
    Promise.all([api.notifications(), AsyncStorage.getItem(KEY)])
      .then(([r, seen]) => setCount(r.items.filter((i: AppNotification) => i.at && (!seen || i.at > seen)).length))
      .catch(() => {});
  }, [api, me]);
  useFocusEffect(load);
  return count;
}
