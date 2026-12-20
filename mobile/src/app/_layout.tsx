import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { Loading } from '../components/ui';
import { AppProvider, useApp } from '../lib/app-state';
import { PlanProvider } from '../lib/plan';
import { C } from '../lib/theme';
import { ThemeProvider } from '../lib/themeMode';

function Gate() {
  const { ready, me } = useApp();
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    if (!ready) return;
    const onLogin = segments[0] === 'login';
    if (!me && !onLogin) router.replace('/login');
    if (me && onLogin) router.replace('/');
  }, [ready, me, segments, router]);

  if (!ready) return <Loading />;
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: C.bg },
        headerTintColor: C.text,
        headerTitleStyle: { fontWeight: '800' },
        headerShadowVisible: false,
        contentStyle: { backgroundColor: C.bg },
        animation: 'slide_from_right',
      }}
    >
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="login" options={{ headerShown: false }} />
      <Stack.Screen name="test/[code]" options={{ headerShown: false }} />
      <Stack.Screen name="session/[id]/capture" options={{ headerShown: false, presentation: 'fullScreenModal' }} />
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        {(scheme) => (
          <AppProvider>
            <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
            {/* tema değişince tüm ekranlar yeni renklerle yeniden kurulur */}
            <PlanProvider>
              <Gate key={scheme} />
            </PlanProvider>
          </AppProvider>
        )}
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
