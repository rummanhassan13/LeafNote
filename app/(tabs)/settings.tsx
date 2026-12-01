import { useEffect, useState } from 'react';
import { Platform, ScrollView, StyleSheet, View } from 'react-native';
import Constants from 'expo-constants';

import type { HealthResponse } from '@/ai';
import type { Settings, WeatherScenario } from '@/core';
import { DEMO_LOCATION } from '@/data/seed';
import { requestNotificationPermission } from '@/notifications';
import { CitySearch } from '@/screens/CitySearch';
import { prettyTime } from '@/screens/format';
import { AccountSection } from '@/screens/AccountParts';
import { BriefTimePicker, exportJson, pickJsonFile } from '@/screens/SettingsParts';
import { useTabLayout } from '@/screens/TabBar';
import { WeatherCredit } from '@/screens/TodayParts';
import { getServices, useAppStore, useAuthStore, useData } from '@/state';
import {
  Button,
  Chip,
  Divider,
  Icon,
  ListRow,
  Screen,
  SectionHeader,
  SegmentedControl,
  Sheet,
  Text,
  TextField,
  spacing,
  useReceipts,
  useTheme,
} from '@/ui';

const SCENARIOS: { value: WeatherScenario; label: string }[] = [
  { value: 'live', label: 'Live' },
  { value: 'normal', label: 'Normal' },
  { value: 'heatwave', label: 'Heatwave' },
  { value: 'storm', label: 'Storm' },
  { value: 'cold_snap', label: 'Cold snap' },
  { value: 'dry_air', label: 'Dry air' },
];

const PROVIDER_NAMES: Record<HealthResponse['provider'], string> = {
  mock: 'Mock',
  google: 'Google',
  anthropic: 'Anthropic',
  openrouter: 'OpenRouter',
  openai: 'OpenAI',
};

type Confirm = 'demo' | 'reset' | null;
type SheetKind = 'location' | 'time' | 'import' | null;

function update(patch: Partial<Settings>) {
  return useAppStore.getState().updateSettings(patch);
}

export default function SettingsScreen() {
  const data = useData();
  const { colors } = useTheme();
  const layout = useTabLayout();
  const receipts = useReceipts();
  const [sheet, setSheet] = useState<SheetKind>(null);
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [notifNote, setNotifNote] = useState<string | null>(null);
  const [importText, setImportText] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const deviceId = data?.settings.deviceId;
  const signedIn = useAuthStore((st) => st.status === 'signedIn');

  useEffect(() => {
    if (!deviceId) return;
    const controller = new AbortController();
    getServices()
      .ai(deviceId)
      .health({ signal: controller.signal })
      .then(setHealth)
      .catch(() => undefined);
    return () => controller.abort();
  }, [deviceId]);

  if (!data) return <Screen edges={['top']} testID="settings-screen" />;
  const s = data.settings;

  const toggleNotifications = async (on: boolean) => {
    setNotifNote(null);
    if (!on) {
      await update({ notificationsEnabled: false });
      return;
    }
    const granted = await requestNotificationPermission();
    if (granted) await update({ notificationsEnabled: true });
    else
      setNotifNote(
        Platform.OS === 'web'
          ? 'Your browser blocked notifications. Reminders will still appear in the inbox on Today.'
          : 'Notifications are off for Leafnote in your phone’s Settings.',
      );
  };

  const doImport = async (raw: unknown) => {
    setImportError(null);
    try {
      await useAppStore.getState().importData(raw);
      setSheet(null);
      setImportText('');
      receipts.push({ label: 'Imported your Leafnote data', icon: 'check' });
    } catch (e) {
      const message = e instanceof Error ? e.message : 'That didn’t look like a Leafnote export.';
      setImportError(message);
      // Web imports via a file picker, not the paste sheet, so the sheet's error isn't on screen.
      if (Platform.OS === 'web') receipts.push({ label: message, icon: 'alert' });
    }
  };

  const startImport = async () => {
    if (Platform.OS !== 'web') {
      setSheet('import');
      return;
    }
    try {
      const raw = await pickJsonFile();
      if (raw != null) await doImport(raw);
    } catch (e) {
      receipts.push({ label: e instanceof Error ? e.message : 'Import failed', icon: 'alert' });
    }
  };

  const runConfirm = async () => {
    setBusy(true);
    try {
      if (confirm === 'demo') {
        await useAppStore.getState().loadDemo(DEMO_LOCATION);
        receipts.push({ label: 'Demo plants planted', icon: 'leaf' });
      } else if (confirm === 'reset') {
        await useAppStore.getState().resetAll();
      }
    } finally {
      setBusy(false);
      setConfirm(null);
    }
  };

  const healthLabel = health
    ? health.mock
      ? 'Mock (no key)'
      : `${PROVIDER_NAMES[health.provider]} · ${health.model}`
    : 'Checking…';

  return (
    <Screen
      edges={['top']}
      eyebrow="Leafnote"
      title="Settings"
      align={layout.align}
      gutter={layout.gutter}
      testID="settings-screen"
    >
      <AccountSection />

      <View style={styles.section}>
        <SectionHeader title="Place & time" />
        <ListRow
          icon="location"
          label="Location"
          value={s.location?.label ?? 'Not set'}
          onPress={() => setSheet('location')}
          accessibilityHint="Change the city used for weather"
          testID="settings-location"
        />
        <Divider inset={36} />
        <ListRow
          icon="today"
          label="Morning brief"
          value={prettyTime(s.briefTime)}
          onPress={() => setSheet('time')}
          testID="settings-brief-time"
        />
        <Divider inset={36} />
        <View style={styles.control}>
          <Icon name="thermometer" size={22} color={colors.inkMuted} style={styles.controlIcon} />
          <Text variant="body" style={styles.controlLabel}>
            Temperature
          </Text>
          <SegmentedControl
            options={[
              { value: 'C', label: '°C', accessibilityLabel: 'Celsius' },
              { value: 'F', label: '°F', accessibilityLabel: 'Fahrenheit' },
            ]}
            value={s.units}
            onChange={(units) => void update({ units })}
            accessibilityLabel="Temperature units"
            style={styles.segment}
            testID="settings-units"
          />
        </View>
        <Divider inset={36} />
        <View style={styles.control}>
          <Icon name="sun" size={22} color={colors.inkMuted} style={styles.controlIcon} />
          <Text variant="body" style={styles.controlLabel}>
            Appearance
          </Text>
          <SegmentedControl
            options={[
              { value: 'system', label: 'Auto', accessibilityLabel: 'Match system' },
              { value: 'light', label: 'Light' },
              { value: 'dark', label: 'Dark' },
            ]}
            value={s.theme}
            onChange={(theme) => void update({ theme })}
            accessibilityLabel="Appearance"
            style={styles.segmentWide}
            testID="settings-theme"
          />
        </View>
      </View>

      <View style={styles.section}>
        <SectionHeader title="Notifications" />
        <ListRow
          icon="bell"
          label="Reminders & brief"
          description={
            Platform.OS === 'web'
              ? 'Shown while Leafnote is open, and in the inbox on Today.'
              : 'A morning brief, watering reminders and weather alerts.'
          }
          switchValue={s.notificationsEnabled}
          onSwitchChange={(v) => void toggleNotifications(v)}
          testID="settings-notifications"
        />
        {notifNote ? (
          <Text variant="caption" tone="clay">
            {notifNote}
          </Text>
        ) : null}
      </View>

      <View style={styles.section}>
        <SectionHeader title="AI" />
        <ListRow
          icon="assistant"
          label="Provider"
          value={healthLabel}
          description={
            health?.mock ? (health.reason ?? 'Works offline with built-in plant knowledge.') : undefined
          }
          testID="settings-ai"
        />
      </View>

      <View style={styles.section}>
        <SectionHeader title="Your data" />
        <Text variant="bodySmall" tone="muted" style={styles.note}>
          {signedIn
            ? 'Your plants sync to your account. Export a copy any time.'
            : 'Everything stays on this device. Export a copy any time.'}
        </Text>
        <ListRow
          icon="arrow-right"
          label="Export as JSON"
          onPress={() => void exportJson(data)}
          testID="export-data"
        />
        <Divider inset={36} />
        <ListRow
          icon="undo"
          label="Import from JSON"
          onPress={() => void startImport()}
          testID="import-data"
        />
        <Divider inset={36} />
        <ListRow
          icon="leaf"
          label="Load demo plants"
          description="Replaces your plants with six examples"
          onPress={() => setConfirm('demo')}
          testID="load-demo"
        />
        <Divider inset={36} />
        <ListRow
          icon="trash"
          label="Reset everything"
          destructive
          onPress={() => setConfirm('reset')}
          testID="reset-all"
        />
      </View>

      <View style={styles.section}>
        <SectionHeader title="Developer" meta="Weather scenario" />
        <Text variant="bodySmall" tone="muted" style={styles.note}>
          Swap live weather for a canned forecast to see alerts and the brief react.
        </Text>
        <View style={styles.chips} role="radiogroup" accessibilityLabel="Weather scenario">
          {SCENARIOS.map((sc) => (
            <Chip
              key={sc.value}
              role="radio"
              label={sc.label}
              selected={s.weatherScenario === sc.value}
              onPress={() => void update({ weatherScenario: sc.value })}
              testID={`scenario-${sc.value}`}
            />
          ))}
        </View>
      </View>

      <Text variant="caption" tone="subtle" style={styles.about} testID="about">
        {`Leafnote ${Constants.expoConfig?.version ?? '1.0.0'} · The right care for each plant, in its spot, in today’s weather.`}
      </Text>
      <WeatherCredit style={styles.credit} />

      <Sheet
        visible={sheet === 'location'}
        onClose={() => setSheet(null)}
        title="Location"
        subtitle="Used for local weather only."
      >
        <ScrollView style={styles.sheetScroll} keyboardShouldPersistTaps="handled">
          <CitySearch
            selected={s.location}
            onSelect={(location) => {
              void useAppStore.getState().setLocation(location);
              setSheet(null);
              receipts.push({ label: `Weather for ${location.label}`, icon: 'location' });
            }}
          />
        </ScrollView>
      </Sheet>

      <Sheet
        visible={sheet === 'time'}
        onClose={() => setSheet(null)}
        title="Morning brief"
        subtitle="When should we tell you who needs what?"
      >
        <View style={styles.sheetBody}>
          <BriefTimePicker value={s.briefTime} onChange={(briefTime) => void update({ briefTime })} />
          <Button label="Done" onPress={() => setSheet(null)} />
        </View>
      </Sheet>

      <Sheet
        visible={sheet === 'import'}
        onClose={() => setSheet(null)}
        title="Import"
        subtitle="Paste the JSON from a Leafnote export."
      >
        <View style={styles.sheetBody}>
          <TextField
            label="Export JSON"
            hideLabel
            multiline
            value={importText}
            onChangeText={setImportText}
            placeholder='{"schemaVersion":1,…}'
            autoCapitalize="none"
            autoCorrect={false}
            error={importError}
            inputStyle={styles.importInput}
          />
          <Button
            label="Import"
            disabled={!importText.trim()}
            onPress={() => {
              try {
                void doImport(JSON.parse(importText));
              } catch {
                setImportError('That isn’t valid JSON.');
              }
            }}
          />
        </View>
      </Sheet>

      <Sheet
        visible={confirm != null}
        onClose={() => setConfirm(null)}
        title={confirm === 'reset' ? 'Reset everything?' : 'Load demo plants?'}
        subtitle={
          confirm === 'reset'
            ? signedIn
              ? 'This deletes your plants and their history from this device and from your account. It can’t be undone.'
              : 'This deletes your plants, history and settings from this device. It can’t be undone.'
            : signedIn
              ? 'Your current plants and their history will be replaced by six demo plants, here and in your account.'
              : 'Your current plants and their history will be replaced by six demo plants.'
        }
      >
        <View style={styles.confirm}>
          <Button
            label={confirm === 'reset' ? 'Delete everything' : 'Load demo'}
            variant={confirm === 'reset' ? 'danger' : 'primary'}
            loading={busy}
            onPress={() => void runConfirm()}
            testID="confirm-action"
          />
          <Button label="Cancel" variant="ghost" onPress={() => setConfirm(null)} />
        </View>
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.xs, marginBottom: spacing.xxl },
  control: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 60,
    paddingHorizontal: spacing.xs,
  },
  controlLabel: { flex: 1 },
  controlIcon: { flexShrink: 0 },
  segment: { width: 140 },
  segmentWide: { width: 204 },
  note: { marginBottom: spacing.xs, maxWidth: 480 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.xs },
  about: { marginTop: spacing.md },
  credit: { marginTop: spacing.xs },
  sheetScroll: { flexGrow: 0 },
  sheetBody: { gap: spacing.xl, paddingBottom: spacing.md },
  importInput: { minHeight: 180, fontSize: 13 },
  confirm: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, paddingBottom: spacing.md },
});
