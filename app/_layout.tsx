import { useEffect } from 'react';
import { AppState, StyleSheet, View, useWindowDimensions } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Stack, router, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';

import type { Id, SoilReading } from '@/core';
import { createDemoSeed } from '@/data/seed';
import {
  configureNotifications,
  useNotificationResponses,
  useNotificationSync,
  type OpenTarget,
} from '@/notifications';
import { registerSeed, useAppStore, useAuthStore, useEngineSync } from '@/state';
import { MergePrompt } from '@/screens/AccountParts';
import { RAIL_BREAKPOINT, RAIL_WIDTH, TAB_BAR_HEIGHT } from '@/screens/TabBar';
import { Button, ReceiptHost, Text, ThemeProvider, spacing, useAppFonts, useTheme } from '@/ui';

registerSeed(createDemoSeed);
void SplashScreen.preventAutoHideAsync().catch(() => undefined);

const MINUTE = 60_000;

export default function RootLayout() {
  const fontsReady = useAppFonts();
  const status = useAppStore((s) => s.status);
  const scheme = useAppStore((s) => s.data?.settings.theme ?? 'system');
  const segments = useSegments();
  const { width } = useWindowDimensions();
  const inTabs = segments[0] === '(tabs)';
  const rail = width >= RAIL_BREAKPOINT;

  useEffect(() => {
    void useAppStore.getState().init();
    // Accounts: restores the session (and, on web, picks up email-link sessions); no-op without Supabase.
    void useAuthStore.getState().init();
  }, []);

  const ready = fontsReady && (status === 'ready' || status === 'error');

  useEffect(() => {
    if (ready) void SplashScreen.hideAsync().catch(() => undefined);
  }, [ready]);

  return (
    <GestureHandlerRootView style={styles.flex}>
      <SafeAreaProvider>
        <ThemeProvider scheme={scheme}>
          <ReceiptHost
            bottomOffset={inTabs && !rail ? TAB_BAR_HEIGHT : 0}
            leftOffset={inTabs && rail ? RAIL_WIDTH : 0}
          >
            {!ready ? null : status === 'error' ? <LoadError /> : <AppShell />}
          </ReceiptHost>
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

function water(plantIds: Id[], reading: SoilReading) {
  const store = useAppStore.getState();
  if (reading === 'still_wet') {
    for (const id of plantIds) void store.checkSoil(id, 'still_wet');
  } else {
    void store.water(plantIds, { soilReading: reading });
  }
}

function openTarget(target: OpenTarget) {
  if (target.kind === 'reminder' && target.plantIds.length === 1) {
    router.push({ pathname: '/plant/[id]', params: { id: target.plantIds[0] } });
  } else {
    router.navigate('/');
  }
}

function AppShell() {
  const { colors, scheme } = useTheme();
  const onboarded = useAppStore((s) => s.data?.settings.onboarded ?? false);
  const authStatus = useAuthStore((s) => s.status);
  const allowGuest = useAuthStore((s) => s.allowGuest);
  // With EXPO_PUBLIC_ALLOW_GUEST=0, a signed-out device goes back to the welcome screen.
  const inApp = onboarded && (allowGuest || authStatus !== 'signedOut');
  const accountsOn = authStatus !== 'disabled';

  useEngineSync();
  useNotificationSync();
  useNotificationResponses({
    onSoilReading: water,
    onSnooze: (ids) => void useAppStore.getState().snooze(ids, 1),
    onOpen: openTarget,
  });

  useEffect(() => {
    void configureNotifications().catch(() => undefined);
    const tick = setInterval(() => useAppStore.getState().tick(), MINUTE);
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      const store = useAppStore.getState();
      store.tick();
      void store.refreshWeather();
      useAuthStore.getState().foreground();
    });
    return () => {
      clearInterval(tick);
      sub.remove();
    };
  }, []);

  return (
    <>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.paper } }}>
        {/* Explicit fallbacks: by default a guard falls back to the first accessible route in file order,
            and `admin` / `auth` sort before `onboarding`. */}
        <Stack.Protected guard={inApp} redirectTo="/onboarding">
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="plant/[id]" />
          <Stack.Screen name="add" options={{ presentation: 'modal' }} />
        </Stack.Protected>
        <Stack.Protected guard={!inApp} redirectTo="/">
          <Stack.Screen name="onboarding" options={{ animation: 'fade' }} />
        </Stack.Protected>
        <Stack.Protected guard={accountsOn}>
          <Stack.Screen name="auth" />
        </Stack.Protected>
        <Stack.Screen name="+not-found" />
      </Stack>
      <MergePrompt />
    </>
  );
}

function LoadError() {
  const { colors } = useTheme();
  const error = useAppStore((s) => s.error);
  return (
    <View style={[styles.error, { backgroundColor: colors.paper }]}>
      <Text variant="title">Something got tangled.</Text>
      <Text variant="body" tone="muted">
        Leafnote couldn’t open your notes{error ? ` (${error})` : ''}. Your data is still on this device.
      </Text>
      <Button
        label="Try again"
        icon="refresh"
        onPress={() => {
          useAppStore.setState({ status: 'idle' });
          void useAppStore.getState().init();
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  error: { flex: 1, justifyContent: 'center', padding: spacing.xl, gap: spacing.md },
});
