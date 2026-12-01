/**
 * Sections of the plant page: why-this-schedule, care plan, tips, problems,
 * history timeline.
 */
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  seasonLabel,
  type CareEvent,
  type CommonProblem,
  type Level,
  type PlantProfile,
  type PlantSchedule,
  type ScheduleReason,
  type TemperatureUnit,
} from '@/core';
import {
  Divider,
  Icon,
  LightLevel,
  Stat,
  Text,
  Touchable,
  formatTemp,
  lightLevelLabels,
  radii,
  spacing,
  useTheme,
  type IconName,
} from '@/ui';

import { agoLabel, capitalise, eventSource, eventTitle } from './format';

const EFFECT_META: Record<ScheduleReason['effect'], { icon: IconName; label: string }> = {
  sooner: { icon: 'drop', label: 'Sooner' },
  later: { icon: 'snooze', label: 'Later' },
  neutral: { icon: 'info', label: 'Note' },
};

function factor(n: number): string {
  return `×${(Math.round(n * 100) / 100).toFixed(2)}`;
}

export function WhySchedule({ schedule }: { schedule: PlantSchedule }) {
  const { colors } = useTheme();
  return (
    <View style={styles.block} testID="why-schedule">
      <View role="list" style={styles.reasons}>
        {schedule.explanation.map((r, i) => {
          const m = EFFECT_META[r.effect];
          const tone = r.effect === 'sooner' ? 'clay' : r.effect === 'later' ? 'water' : 'subtle';
          return (
            <View key={`${r.code}-${i}`} role="listitem" style={styles.reason}>
              <View
                style={[
                  styles.marker,
                  {
                    backgroundColor:
                      r.effect === 'sooner'
                        ? colors.claySoft
                        : r.effect === 'later'
                          ? colors.waterSoft
                          : colors.paperSunken,
                  },
                ]}
              >
                <Icon name={m.icon} size={14} color={colors.ink} />
              </View>
              <View style={styles.flex}>
                <Text variant="caption" tone={tone} style={styles.effect}>
                  {m.label}
                </Text>
                <Text variant="body">{capitalise(r.text)}</Text>
              </View>
            </View>
          );
        })}
      </View>
      <View style={[styles.stats, { borderColor: colors.hairline }]}>
        <Stat value={schedule.baseIntervalDays} unit="d" label={`${seasonLabel(schedule.season)} base`} />
        <Stat value={factor(schedule.learnedFactor)} label="Learned from you" />
        <Stat value={factor(schedule.weatherFactor)} label="Weather" />
        <Stat value={schedule.intervalDays} unit="d" label="Every" tone="moss" />
      </View>
    </View>
  );
}

const LEVEL: Record<Level, string> = { low: 'Low', medium: 'Medium', high: 'High' };
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function monthRange(months: number[]): string {
  if (!months.length) return 'all year';
  const sorted = [...months].sort((a, b) => a - b);
  return `${MONTHS[sorted[0] - 1]}–${MONTHS[sorted[sorted.length - 1] - 1]}`;
}

function PlanRow({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <View
      style={styles.planRow}
      accessible
      accessibilityLabel={`${label}: ${value}${detail ? `. ${detail}` : ''}`}
    >
      <Text variant="caption" tone="muted" style={styles.planLabel}>
        {label}
      </Text>
      <View style={styles.flex}>
        <Text variant="label">{value}</Text>
        {detail ? (
          <Text variant="bodySmall" tone="muted">
            {detail}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

export function CarePlan({ profile, units }: { profile: PlantProfile; units: TemperatureUnit }) {
  const { colors } = useTheme();
  return (
    <View style={styles.block} testID="care-plan">
      <View style={[styles.light, { backgroundColor: colors.paperSunken }]}>
        <LightLevel level={profile.lightNeed} width={64} />
        <View style={styles.flex}>
          <Text variant="caption" tone="muted">
            Light
          </Text>
          <Text variant="heading">{lightLevelLabels[profile.lightNeed]}</Text>
        </View>
      </View>
      <PlanRow
        label="Temp"
        value={`${formatTemp(profile.idealTempC.min, units)} – ${formatTemp(profile.idealTempC.max, units)}`}
      />
      <Divider />
      <PlanRow label="Humidity" value={LEVEL[profile.humidityNeed]} />
      <Divider />
      <PlanRow label="Drought" value={`${LEVEL[profile.droughtTolerance]} tolerance`} />
      <Divider />
      <PlanRow label="Root rot" value={`${LEVEL[profile.rotRisk]} risk`} />
      <Divider />
      <PlanRow label="Check" value="Before watering" detail={profile.checkMethod} />
      <Divider />
      <PlanRow label="Water" value="How much" detail={profile.waterAmountHint} />
      <Divider />
      <PlanRow
        label="Feed"
        value={`Every ${profile.fertilizeEveryDays} days`}
        detail={`In the growing season (${monthRange(profile.growingSeasonMonths)})`}
      />
      <Divider />
      <PlanRow
        label="Rotate"
        value={`Every ${profile.rotateEveryDays} days`}
        detail="A quarter turn keeps growth even."
      />
      <Divider />
      <PlanRow label="Repot" value={`Every ${profile.repotEveryMonths} months`} />
      <Divider />
      <PlanRow
        label="Pets"
        value={profile.toxicToPets ? 'Toxic to cats and dogs' : 'Pet-safe'}
        detail={profile.toxicToPets ? 'Keep it out of reach of curious nibblers.' : undefined}
      />
    </View>
  );
}

export function Tips({ tips }: { tips: string[] }) {
  const { colors } = useTheme();
  return (
    <View role="list" style={styles.tips}>
      {tips.map((t, i) => (
        <View key={t} role="listitem" style={styles.tip}>
          <Text variant="subheading" tone="moss" style={styles.tipNum}>
            {String(i + 1).padStart(2, '0')}
          </Text>
          <Text variant="body" style={[styles.flex, { color: colors.ink }]}>
            {t}
          </Text>
        </View>
      ))}
    </View>
  );
}

export function Problems({ problems }: { problems: CommonProblem[] }) {
  const { colors } = useTheme();
  const [open, setOpen] = useState<number | null>(null);
  return (
    <View style={[styles.problems, { borderColor: colors.hairline }]}>
      {problems.map((p, i) => {
        const expanded = open === i;
        return (
          <View key={p.symptom}>
            {i > 0 ? <Divider /> : null}
            <Touchable
              role="button"
              accessibilityState={{ expanded }}
              aria-expanded={expanded}
              accessibilityLabel={p.symptom}
              accessibilityHint={expanded ? 'Hides the cause and fix' : 'Shows the likely cause and fix'}
              onPress={() => setOpen(expanded ? null : i)}
              style={({ pressed }) => [
                styles.problemHead,
                pressed && { backgroundColor: colors.paperSunken },
              ]}
              testID={`problem-${i}`}
            >
              <Text variant="label" style={styles.flex}>
                {capitalise(p.symptom)}
              </Text>
              <Icon
                name="chevron-down"
                size={18}
                color={colors.inkMuted}
                style={expanded ? styles.flipped : undefined}
              />
            </Touchable>
            {expanded ? (
              <View style={styles.problemBody}>
                <Text variant="caption" tone="muted">
                  Likely cause
                </Text>
                <Text variant="body">{p.likelyCause}</Text>
                <Text variant="caption" tone="muted" style={styles.fixLabel}>
                  Fix
                </Text>
                <Text variant="body">{p.fix}</Text>
              </View>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

const EVENT_ICON: Record<CareEvent['type'], IconName> = {
  watered: 'drop',
  checked: 'soil',
  fertilized: 'leaf',
  rotated: 'refresh',
  repotted: 'pot',
  moved: 'location',
  photo: 'camera',
  rain_credit: 'rain',
  snoozed: 'snooze',
};

export function History({
  events,
  today,
  timezone,
  limit = 12,
}: {
  events: CareEvent[];
  today: string;
  timezone: string;
  limit?: number;
}) {
  const { colors } = useTheme();
  const [all, setAll] = useState(false);
  const shown = all ? events : events.slice(0, limit);
  if (!events.length) {
    return (
      <Text variant="body" tone="muted">
        Nothing logged yet. Tap Watered when you water and the history starts here.
      </Text>
    );
  }
  return (
    <View role="list" testID="history">
      {shown.map((e, i) => {
        const source = eventSource(e);
        return (
          <View key={e.id} role="listitem" style={styles.event}>
            <View style={styles.rail}>
              <View
                style={[styles.node, { borderColor: colors.border, backgroundColor: colors.paperRaised }]}
              >
                <Icon
                  name={EVENT_ICON[e.type]}
                  size={14}
                  color={e.type === 'rain_credit' ? colors.waterInk : colors.inkMuted}
                />
              </View>
              {i < shown.length - 1 ? (
                <View style={[styles.line, { backgroundColor: colors.hairline }]} />
              ) : null}
            </View>
            <View style={styles.eventText}>
              <Text variant="label">{eventTitle(e)}</Text>
              <Text variant="caption" tone="muted">
                {[agoLabel(e.at, today, timezone), source].filter(Boolean).join(' · ')}
              </Text>
            </View>
          </View>
        );
      })}
      {events.length > limit ? (
        <Touchable
          role="button"
          accessibilityLabel={all ? 'Show less history' : `Show all ${events.length} entries`}
          onPress={() => setAll(!all)}
          style={styles.more}
        >
          <Text variant="label" tone="moss">
            {all ? 'Show less' : `Show all ${events.length}`}
          </Text>
        </Touchable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: spacing.lg },
  reasons: { gap: spacing.md },
  reason: { flexDirection: 'row', gap: spacing.md, alignItems: 'flex-start' },
  marker: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  effect: { textTransform: 'uppercase', letterSpacing: 0.8 },
  stats: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: spacing.lg,
    columnGap: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: spacing.lg,
  },
  light: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.lg,
    padding: spacing.md,
    borderRadius: radii.md,
  },
  planRow: { flexDirection: 'row', gap: spacing.lg, paddingVertical: spacing.xs },
  planLabel: { width: 100, paddingTop: 2, textTransform: 'uppercase', letterSpacing: 0.8 },
  tips: { gap: spacing.lg },
  tip: { flexDirection: 'row', gap: spacing.md, alignItems: 'baseline' },
  tipNum: { width: 28 },
  problems: { borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth },
  problemHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 52,
    paddingVertical: spacing.sm,
    borderRadius: radii.sm,
  },
  problemBody: { gap: spacing.xs, paddingBottom: spacing.lg, paddingRight: spacing.xl },
  fixLabel: { marginTop: spacing.sm },
  flipped: { transform: [{ rotate: '180deg' }] },
  event: { flexDirection: 'row', gap: spacing.md },
  rail: { alignItems: 'center', width: 28 },
  node: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  line: { width: StyleSheet.hairlineWidth * 2, flex: 1, minHeight: 12 },
  eventText: { flex: 1, paddingBottom: spacing.lg, gap: 2, paddingTop: 4 },
  more: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  flex: { flex: 1 },
});
