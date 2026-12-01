import { Platform, Share, StyleSheet, View } from 'react-native';

import type { AppData } from '@/core';
import { Chip, IconButton, Text, spacing, useTheme } from '@/ui';

import { isoDay, prettyTime, shiftTime } from './format';

export const BRIEF_TIMES = ['06:30', '07:00', '07:30', '08:00', '08:30', '09:00'] as const;

/** Preset chips plus a ±15 min stepper for the morning brief time. */
export function BriefTimePicker({ value, onChange }: { value: string; onChange: (time: string) => void }) {
  const { colors } = useTheme();
  return (
    <View style={styles.wrap}>
      <View style={styles.chips} role="radiogroup" accessibilityLabel="Brief time">
        {BRIEF_TIMES.map((t) => (
          <Chip
            key={t}
            role="radio"
            label={prettyTime(t)}
            selected={value === t}
            onPress={() => onChange(t)}
            testID={`brief-time-${t.replace(':', '')}`}
          />
        ))}
      </View>
      <View style={[styles.stepper, { borderColor: colors.hairline }]}>
        <IconButton
          icon="minus"
          accessibilityLabel="15 minutes earlier"
          onPress={() => onChange(shiftTime(value, -15))}
          variant="outline"
          testID="brief-time-earlier"
        />
        <Text
          variant="number"
          style={styles.time}
          accessibilityLabel={`Brief at ${prettyTime(value)}`}
          accessibilityLiveRegion="polite"
          testID="brief-time-value"
        >
          {prettyTime(value)}
        </Text>
        <IconButton
          icon="plus"
          accessibilityLabel="15 minutes later"
          onPress={() => onChange(shiftTime(value, 15))}
          variant="outline"
          testID="brief-time-later"
        />
      </View>
    </View>
  );
}

/** Export: web downloads a JSON file; native opens the share sheet. */
export async function exportJson(data: AppData): Promise<void> {
  const json = JSON.stringify(data, null, 2);
  const name = `leafnote-export-${isoDay(new Date())}.json`;
  if (Platform.OS === 'web' && typeof document !== 'undefined') {
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return;
  }
  await Share.share({ title: name, message: json });
}

/** Web only: lets the user choose a JSON file and resolves to its parsed contents (null on cancel). */
export function pickJsonFile(): Promise<unknown | null> {
  return new Promise((resolve, reject) => {
    if (typeof document === 'undefined') {
      resolve(null);
      return;
    }
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/json,.json';
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) {
        resolve(null);
        return;
      }
      file
        .text()
        .then((text) => resolve(JSON.parse(text)))
        .catch(() => reject(new Error('That file isn’t valid JSON.')));
    };
    input.click();
  });
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.lg },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.lg,
    alignSelf: 'flex-start',
  },
  time: { minWidth: 96, textAlign: 'center' },
});
