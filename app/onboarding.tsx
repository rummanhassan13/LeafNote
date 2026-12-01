import { useState } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { router, useLocalSearchParams } from 'expo-router';

import type { Location, TemperatureUnit } from '@/core';
import { DEMO_LOCATION } from '@/data/seed';
import { requestNotificationPermission } from '@/notifications';
import { CitySearch } from '@/screens/CitySearch';
import { BriefTimePicker } from '@/screens/SettingsParts';
import { useAppStore, useAuthStore } from '@/state';
import {
  Button,
  Icon,
  IconButton,
  Onboarding,
  Screen,
  SegmentedControl,
  Text,
  spacing,
  useMotionEnabled,
  useTheme,
} from '@/ui';

type Step = 0 | 1 | 2 | 3;
const STEP_NAMES = ['Welcome', 'Location', 'Morning brief', 'Notifications'];

function guessUnits(): TemperatureUnit {
  try {
    const locale = Intl.DateTimeFormat().resolvedOptions().locale;
    return /-(US|LR|MM)$/i.test(locale) ? 'F' : 'C';
  } catch {
    return 'C';
  }
}

export default function OnboardingScreen() {
  const { colors } = useTheme();
  const motion = useMotionEnabled();
  // `?step=1` continues setup right after creating an account / signing in.
  const params = useLocalSearchParams<{ step?: string }>();
  const [step, setStep] = useState<Step>(params.step === '1' ? 1 : 0);
  const authStatus = useAuthStore((s) => s.status);
  const authEmail = useAuthStore((s) => s.user?.email ?? null);
  const allowGuest = useAuthStore((s) => s.allowGuest);
  const syncPhase = useAuthStore((s) => s.sync.phase);
  // Accounts configured and nobody signed in: offer an account first.
  const offerAccount = authStatus === 'signedOut' || authStatus === 'loading';
  const [location, setLocation] = useState<Location | null>(null);
  const [briefTime, setBriefTime] = useState('08:00');
  const [units, setUnits] = useState<TemperatureUnit>(guessUnits);
  const [busy, setBusy] = useState<'demo' | 'finish' | 'notify' | null>(null);
  const { width } = useWindowDimensions();
  // Wide welcome: words left, the window illustration right, centred in the viewport.
  const wideWelcome = step === 0 && width >= 960;

  const finish = async (notificationsEnabled: boolean) => {
    setBusy('finish');
    await useAppStore.getState().updateSettings({
      onboarded: true,
      ...(location ? { location } : null),
      briefTime,
      units,
      notificationsEnabled,
    });
  };

  const turnOn = async () => {
    setBusy('notify');
    let granted = false;
    try {
      granted = await requestNotificationPermission();
    } catch {
      granted = false;
    }
    await finish(granted);
  };

  const explore = async () => {
    setBusy('demo');
    try {
      await useAppStore.getState().loadDemo(DEMO_LOCATION);
    } finally {
      setBusy(null);
    }
  };

  const back =
    step > 0 ? (
      <View style={styles.topRow}>
        <IconButton
          icon="chevron-left"
          accessibilityLabel="Back"
          onPress={() => setStep((step - 1) as Step)}
          testID="onboarding-back"
        />
        <View style={styles.dots} accessible accessibilityLabel={`Step ${step} of 3: ${STEP_NAMES[step]}`}>
          {[1, 2, 3].map((i) => (
            <View
              key={i}
              style={[
                styles.dot,
                { backgroundColor: i <= step ? colors.moss : colors.hairline, width: i === step ? 20 : 6 },
              ]}
            />
          ))}
        </View>
        <View style={styles.spacer} />
      </View>
    ) : undefined;

  const entering = motion ? FadeIn.duration(320) : undefined;

  return (
    <Screen
      top={back}
      contentContainerStyle={wideWelcome ? styles.wideScreen : undefined}
      testID="onboarding-screen"
    >
      <Animated.View key={step} entering={entering} style={[styles.flex, wideWelcome && styles.wideCenter]}>
        {step === 0 ? (
          <View style={[styles.welcome, wideWelcome && styles.welcomeWide]}>
            <View style={[styles.art, wideWelcome && styles.artWide]}>
              <Onboarding width={wideWelcome ? 400 : 300} />
            </View>
            <View style={[styles.welcomeText, wideWelcome && styles.welcomeTextWide]}>
              <Text variant="overline" tone="moss">
                Leafnote
              </Text>
              <Text variant="display" style={[styles.promise, wideWelcome && styles.promiseWide]}>
                The right care for each plant, in its spot, in today’s weather.
              </Text>
              <Text variant="body" tone="muted" style={styles.lede}>
                Snap a plant, tell us where it lives, and get a short morning note on who needs water — and
                who doesn’t, because it rained.
              </Text>
              {offerAccount ? (
                <View style={styles.actions}>
                  <Button
                    label="Create account"
                    size="lg"
                    icon="arrow-right"
                    iconPosition="end"
                    disabled={authStatus === 'loading'}
                    onPress={() => router.push('/auth/sign-up')}
                    testID="onboarding-sign-up"
                  />
                  <Button
                    label="Sign in"
                    variant="secondary"
                    disabled={authStatus === 'loading'}
                    onPress={() => router.push('/auth/sign-in')}
                    testID="onboarding-sign-in"
                  />
                  {allowGuest ? (
                    <View style={styles.guest}>
                      <Button
                        label="Explore with demo plants"
                        variant="ghost"
                        loading={busy === 'demo'}
                        onPress={() => void explore()}
                        testID="onboarding-demo"
                      />
                      <Button
                        label="Continue without an account"
                        variant="ghost"
                        onPress={() => setStep(1)}
                        testID="onboarding-guest"
                      />
                    </View>
                  ) : null}
                </View>
              ) : (
                <>
                  {authStatus === 'signedIn' ? (
                    <Text variant="bodySmall" tone="muted" testID="onboarding-signed-in">
                      {syncPhase === 'pulling'
                        ? 'Fetching your garden…'
                        : `Signed in${authEmail ? ` as ${authEmail}` : ''}.`}
                    </Text>
                  ) : null}
                  <View style={styles.actions}>
                    <Button
                      label="Set up"
                      size="lg"
                      icon="arrow-right"
                      iconPosition="end"
                      onPress={() => setStep(1)}
                      testID="onboarding-start"
                    />
                    <Button
                      label="Explore with demo plants"
                      variant="ghost"
                      loading={busy === 'demo'}
                      onPress={() => void explore()}
                      testID="onboarding-demo"
                    />
                  </View>
                </>
              )}
            </View>
          </View>
        ) : step === 1 ? (
          <View style={styles.step}>
            <Text variant="title">Where are your plants?</Text>
            <Text variant="body" tone="muted" style={styles.lede}>
              We use your city’s forecast to skip watering when it rains and warn you before a heatwave.
            </Text>
            <CitySearch selected={location} onSelect={setLocation} />
            {location ? (
              <View
                style={[styles.chosen, { backgroundColor: colors.mossSoft }]}
                accessibilityLiveRegion="polite"
              >
                <Icon name="check" size={18} color={colors.mossInk} />
                <Text variant="label" tone="moss" style={styles.flex}>
                  {location.label}
                </Text>
              </View>
            ) : null}
            <View style={styles.actions}>
              <Button
                label="Continue"
                icon="arrow-right"
                iconPosition="end"
                disabled={!location}
                onPress={() => setStep(2)}
                testID="onboarding-location-next"
              />
              {!location ? (
                <Button
                  label="Skip for now"
                  variant="ghost"
                  onPress={() => setStep(2)}
                  testID="onboarding-location-skip"
                />
              ) : null}
            </View>
          </View>
        ) : step === 2 ? (
          <View style={styles.step}>
            <Text variant="title">When do you want your brief?</Text>
            <Text variant="body" tone="muted" style={styles.lede}>
              One short note each morning: who to water, who to check, who to leave alone.
            </Text>
            <BriefTimePicker value={briefTime} onChange={setBriefTime} />
            <View style={styles.units}>
              <Text variant="label" tone="muted">
                Temperatures in
              </Text>
              <SegmentedControl
                options={[
                  { value: 'C', label: '°C', accessibilityLabel: 'Celsius' },
                  { value: 'F', label: '°F', accessibilityLabel: 'Fahrenheit' },
                ]}
                value={units}
                onChange={setUnits}
                accessibilityLabel="Temperature units"
                style={styles.segment}
              />
            </View>
            <View style={styles.actions}>
              <Button
                label="Continue"
                icon="arrow-right"
                iconPosition="end"
                onPress={() => setStep(3)}
                testID="onboarding-time-next"
              />
            </View>
          </View>
        ) : (
          <View style={styles.step}>
            <Text variant="title">A nudge when it matters.</Text>
            <Text variant="body" tone="muted" style={styles.lede}>
              {`Your brief at ${briefTime.replace(/^0/, '')}, a reminder when someone’s thirsty, and a heads-up before harsh weather. You can answer “How was the soil?” right from the notification.`}
            </Text>
            <View style={styles.list}>
              {[
                'Never more than a few a day',
                'Quiet when there’s nothing to do',
                'Turn off any time in Settings',
              ].map((line) => (
                <View key={line} style={styles.listRow}>
                  <Icon name="check" size={16} color={colors.moss} />
                  <Text variant="bodySmall">{line}</Text>
                </View>
              ))}
            </View>
            <View style={styles.actions}>
              <Button
                label="Turn on notifications"
                icon="bell"
                loading={busy === 'notify'}
                onPress={() => void turnOn()}
                testID="onboarding-notify"
              />
              <Button
                label="Not now"
                variant="ghost"
                loading={busy === 'finish'}
                onPress={() => void finish(false)}
                testID="onboarding-finish"
              />
            </View>
          </View>
        )}
      </Animated.View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: -spacing.sm,
  },
  dots: { flexDirection: 'row', gap: 6, alignItems: 'center' },
  dot: { height: 6, borderRadius: 3 },
  spacer: { width: 44 },
  welcome: { gap: spacing.md, paddingTop: spacing.lg },
  welcomeWide: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.huge, paddingTop: 0 },
  welcomeText: { gap: spacing.md },
  welcomeTextWide: { flex: 1 },
  art: { marginLeft: -spacing.md, marginBottom: spacing.lg },
  artWide: { marginLeft: 0, marginBottom: 0 },
  wideScreen: { maxWidth: 1080, flexGrow: 1 },
  promiseWide: { fontSize: 54, lineHeight: 60, letterSpacing: -1.2 },
  wideCenter: { justifyContent: 'center', paddingBottom: spacing.huge },
  promise: { maxWidth: 560 },
  lede: { maxWidth: 480 },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    alignItems: 'center',
    marginTop: spacing.lg,
  },
  guest: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, alignItems: 'center', width: '100%' },
  step: { gap: spacing.lg, paddingTop: spacing.sm },
  chosen: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: 12,
  },
  units: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
  segment: { width: 140 },
  list: { gap: spacing.sm },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
});
