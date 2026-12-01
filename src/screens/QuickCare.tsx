/**
 * One-tap care actions shared by Today and the plant page:
 * Watered → receipt with Undo → "How was the soil?" sheet → schedule confirmation.
 * Check soil → still wet: "Leave it" / otherwise "Give it a drink".
 * Snooze → receipt with Undo.
 */
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { computeDashboard, latestProfiles, localDate, relativeDay, type Id, type SoilReading } from '@/core';
import { plantNames } from '@/data/actions';
import { useAppStore, type OperationResult } from '@/state';
import { Button, Icon, Sheet, SoilReadingPicker, Text, haptics, spacing, useReceipts, useTheme } from '@/ui';

type SheetState =
  | {
      kind: 'afterWater';
      plantId: Id;
      eventId: Id;
      logId: Id;
      reading: SoilReading | null;
      confirmation: string | null;
    }
  | { kind: 'check'; plantId: Id; reading: SoilReading | null; confirmation: string | null };

/** "next drink Thursday" for a plant, from the store's current data and weather. */
export function nextDrinkPhrase(plantId: Id): string | null {
  const { data, weather } = useAppStore.getState();
  if (!data) return null;
  const now = new Date();
  const d = computeDashboard(data, weather?.snapshot ?? null, now);
  const s = d.schedules[plantId];
  if (!s) return null;
  const tz = data.settings.location?.timezone ?? 'UTC';
  const when = relativeDay(localDate(new Date(s.nextWaterAt), tz), d.today);
  return s.reminderType === 'check' ? `next soil check ${when}` : `next drink ${when}`;
}

export interface QuickCare {
  watered: (plantId: Id) => Promise<void>;
  checkSoil: (plantId: Id) => void;
  snooze: (plantId: Id) => Promise<void>;
  /** Render once in the screen. */
  sheet: React.ReactNode;
}

export function useQuickCare(): QuickCare {
  const receipts = useReceipts();
  const [sheet, setSheet] = useState<SheetState | null>(null);

  const pushReceipt = (res: OperationResult, icon: 'drop' | 'soil' | 'snooze' | 'check' = 'check') => {
    receipts.push({
      label: res.log.label,
      before: res.log.before,
      after: res.log.after,
      icon,
      onUndo: () => {
        void useAppStore.getState().undo(res.log.id);
      },
    });
  };

  const watered = async (plantId: Id) => {
    const res = await useAppStore.getState().water([plantId]);
    pushReceipt(res, 'drop');
    const eventId = res.eventIds[0];
    if (eventId) {
      setSheet({
        kind: 'afterWater',
        plantId,
        eventId,
        logId: res.log.id,
        reading: null,
        confirmation: null,
      });
    }
  };

  const checkSoil = (plantId: Id) => {
    setSheet({ kind: 'check', plantId, reading: null, confirmation: null });
  };

  const snooze = async (plantId: Id) => {
    const res = await useAppStore.getState().snooze([plantId], 1);
    pushReceipt(res, 'snooze');
  };

  const close = () => setSheet(null);

  const node = <QuickCareSheet state={sheet} setState={setSheet} onClose={close} pushReceipt={pushReceipt} />;

  return { watered, checkSoil, snooze, sheet: node };
}

function QuickCareSheet({
  state,
  setState,
  onClose,
  pushReceipt,
}: {
  state: SheetState | null;
  setState: (s: SheetState | null) => void;
  onClose: () => void;
  pushReceipt: (res: OperationResult, icon?: 'drop' | 'soil' | 'snooze' | 'check') => void;
}) {
  const { colors } = useTheme();
  const data = useAppStore((s) => s.data);
  const [busy, setBusy] = useState(false);
  const plantId = state?.plantId;
  const name = data && plantId ? plantNames(data, [plantId]) : '';
  const profile = data && plantId ? latestProfiles(data.profiles)[plantId] : undefined;

  const onAfterWater = async (reading: SoilReading) => {
    if (state?.kind !== 'afterWater') return;
    setState({ ...state, reading });
    await useAppStore.getState().setSoilReading(state.eventId, reading);
    haptics.success();
    const next = nextDrinkPhrase(state.plantId);
    setState({ ...state, reading, confirmation: next ? `Got it — ${next}.` : 'Got it.' });
  };

  const onCheck = async (reading: SoilReading) => {
    if (state?.kind !== 'check') return;
    if (reading === 'still_wet') {
      setBusy(true);
      try {
        const res = await useAppStore.getState().checkSoil(state.plantId, 'still_wet');
        pushReceipt(res, 'soil');
        setState({ ...state, reading, confirmation: 'Leave it. We’ll check again in 2 days.' });
      } finally {
        setBusy(false);
      }
      return;
    }
    setState({ ...state, reading, confirmation: null });
  };

  const waterAfterCheck = async () => {
    if (state?.kind !== 'check' || !state.reading) return;
    setBusy(true);
    try {
      haptics.success();
      const res = await useAppStore.getState().water([state.plantId], { soilReading: state.reading });
      pushReceipt(res, 'drop');
      const next = nextDrinkPhrase(state.plantId);
      setState({ ...state, confirmation: next ? `Watered — ${next}.` : 'Watered.' });
    } finally {
      setBusy(false);
    }
  };

  const undoWatering = async () => {
    if (state?.kind !== 'afterWater') return;
    await useAppStore.getState().undo(state.logId);
    onClose();
  };

  const title = state?.kind === 'afterWater' ? `Watered ${name}` : `Check ${name}’s soil`;
  const subtitle =
    state?.kind === 'afterWater'
      ? 'A quick note on the soil helps tune the next one.'
      : (profile?.checkMethod ?? 'Push a finger into the soil up to the second knuckle.');

  const showDrinkPrompt = state?.kind === 'check' && state.reading && state.reading !== 'still_wet';

  return (
    <Sheet
      visible={state != null}
      onClose={onClose}
      title={title}
      subtitle={subtitle}
      testID="quick-care-sheet"
    >
      {state ? (
        <View style={styles.body}>
          {state.confirmation ? (
            <View style={styles.confirm} accessibilityLiveRegion="polite" aria-live="polite">
              <View style={[styles.confirmIcon, { backgroundColor: colors.mossSoft }]}>
                <Icon name="check" size={18} color={colors.mossInk} />
              </View>
              <Text variant="heading" style={styles.flex} testID="quick-care-confirmation">
                {state.confirmation}
              </Text>
            </View>
          ) : showDrinkPrompt ? (
            <View style={styles.prompt}>
              <Text variant="title">Give it a drink.</Text>
              <Text variant="body" tone="muted">
                {profile?.waterAmountHint ?? 'Water slowly until it runs from the drainage hole.'}
              </Text>
            </View>
          ) : (
            <SoilReadingPicker
              value={state.reading}
              question="How was the soil?"
              onSelect={(r) => void (state.kind === 'afterWater' ? onAfterWater(r) : onCheck(r))}
            />
          )}
          <View style={styles.actions}>
            {state.confirmation ? (
              <Button label="Done" onPress={onClose} testID="quick-care-done" />
            ) : showDrinkPrompt ? (
              <>
                <Button
                  label="Watered"
                  icon="drop"
                  haptic="none"
                  loading={busy}
                  onPress={() => void waterAfterCheck()}
                  accessibilityLabel={`Watered ${name}`}
                  testID="quick-care-watered"
                />
                <Button label="Not now" variant="ghost" onPress={onClose} />
              </>
            ) : state.kind === 'afterWater' ? (
              <>
                <Button label="Skip" variant="ghost" onPress={onClose} />
                <Button
                  label="Didn’t water after all"
                  variant="ghost"
                  icon="undo"
                  onPress={() => void undoWatering()}
                  accessibilityLabel={`Undo watering ${name}`}
                />
              </>
            ) : (
              <Button label="Not now" variant="ghost" onPress={onClose} />
            )}
          </View>
        </View>
      ) : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  body: { gap: spacing.xl, paddingBottom: spacing.sm },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  prompt: { gap: spacing.sm },
  confirm: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.md },
  confirmIcon: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  flex: { flex: 1 },
});
