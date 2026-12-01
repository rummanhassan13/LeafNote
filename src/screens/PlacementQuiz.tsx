/**
 * The placement quiz: one tappable question per step, with progress.
 * Used when adding a plant and when editing a plant's spot.
 *
 * testIDs: `quiz-<question>-<value>` on every option, `quiz-zone-<zoneId>` for
 * existing zones, `quiz-zone-name` for a new zone, `quiz-next`, `quiz-back`, `quiz-submit`.
 */
import { useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import type {
  Id,
  LightNeed,
  NearbySource,
  Placement,
  PotMaterial,
  PotSize,
  Setting,
  SunHours,
  WindowDirection,
  WindowDistance,
  Zone,
} from '@/core';
import { Button, Chip, LightLevel, Text, TextField, spacing, useTheme, type IconName } from '@/ui';

export interface PlacementQuizResult {
  placement: Placement;
  /** An existing zone, or… */
  zoneId?: Id;
  /** …a new zone to create. */
  newZoneName?: string;
}

export interface PlacementQuizProps {
  zones: readonly Zone[];
  initial?: Placement | null;
  initialZoneId?: Id | null;
  /** Ask which zone (room) the plant lives in (default true). */
  askZone?: boolean;
  submitLabel: string;
  busy?: boolean;
  onSubmit: (result: PlacementQuizResult) => void;
  /** Called by Back on the first step. */
  onCancel?: () => void;
  /** Plant name used in questions ("Where does Basil live?"). */
  plantName?: string;
}

type StepKey =
  'setting' | 'direction' | 'distance' | 'sun' | 'nearby' | 'potSize' | 'material' | 'drainage' | 'zone';

interface Answers {
  setting?: Setting;
  direction?: WindowDirection;
  distance?: WindowDistance;
  sun?: SunHours;
  nearby?: NearbySource;
  potSize?: PotSize;
  material?: PotMaterial;
  drainage?: 'yes' | 'no';
}

interface Option<T extends string> {
  value: T;
  label: string;
  description?: string;
  icon?: IconName;
  illustration?: ReactNode;
}

const SETTING_OPTIONS: Option<Setting>[] = [
  { value: 'indoor', label: 'Indoors', description: 'Away from windows', icon: 'pot' },
  { value: 'indoor_window', label: 'By a window', description: 'Indoors, near the glass', icon: 'sun' },
  { value: 'balcony', label: 'Balcony or patio', description: 'Outside, sheltered', icon: 'partly' },
  { value: 'outdoor_ground', label: 'In the ground', description: 'Garden bed', icon: 'soil' },
  { value: 'outdoor_pot', label: 'Outdoors in a pot', description: 'Open sky', icon: 'leaf' },
];

const DIRECTION_OPTIONS: Option<WindowDirection>[] = [
  { value: 'N', label: 'North' },
  { value: 'E', label: 'East' },
  { value: 'S', label: 'South' },
  { value: 'W', label: 'West' },
  { value: 'unsure', label: 'Not sure' },
];

const DISTANCE_OPTIONS: Option<WindowDistance>[] = [
  { value: 'sill', label: 'On the sill' },
  { value: 'within_1m', label: 'Within a metre' },
  { value: 'across_room', label: 'Across the room' },
];

const SUN_LEVEL: Record<SunHours, LightNeed> = {
  none: 'low',
  '1_3': 'medium',
  '3_6': 'bright_indirect',
  '6_plus': 'full_sun',
};

const SUN_OPTIONS: Option<SunHours>[] = [
  { value: 'none', label: 'None', description: 'Bright or shady, no sunbeams' },
  { value: '1_3', label: '1–3 hours', description: 'A little morning or evening sun' },
  { value: '3_6', label: '3–6 hours', description: 'Sun for part of the day' },
  { value: '6_plus', label: '6+ hours', description: 'Sun most of the day' },
];

const NEARBY_OPTIONS: Option<NearbySource>[] = [
  { value: 'none', label: 'Neither' },
  { value: 'ac', label: 'Air conditioning' },
  { value: 'heater', label: 'A heater or radiator' },
];

const POT_SIZE_OPTIONS: Option<PotSize>[] = [
  { value: 'S', label: 'Small · under 15 cm' },
  { value: 'M', label: 'Medium · 15–25 cm' },
  { value: 'L', label: 'Large · over 25 cm' },
];

const MATERIAL_OPTIONS: Option<PotMaterial>[] = [
  { value: 'plastic', label: 'Plastic' },
  { value: 'terracotta', label: 'Terracotta' },
  { value: 'ceramic', label: 'Glazed ceramic' },
  { value: 'grow_bag', label: 'Grow bag' },
];

const DRAINAGE_OPTIONS: Option<'yes' | 'no'>[] = [
  { value: 'yes', label: 'Yes, it drains' },
  { value: 'no', label: 'No hole' },
];

const ZONE_SUGGESTIONS = ['Living room', 'Bedroom', 'Kitchen', 'Balcony', 'Garden', 'Office'];

const DEFAULT_ZONE_NAME: Record<Setting, string> = {
  indoor: 'Living room',
  indoor_window: 'Living room',
  balcony: 'Balcony',
  outdoor_ground: 'Garden',
  outdoor_pot: 'Patio',
};

function stepsFor(a: Answers, askZone: boolean): StepKey[] {
  const steps: StepKey[] = ['setting'];
  if (a.setting === 'indoor_window') steps.push('direction', 'distance');
  steps.push('sun');
  if (a.setting !== 'outdoor_ground' && a.setting !== 'outdoor_pot') steps.push('nearby');
  if (a.setting !== 'outdoor_ground') steps.push('potSize', 'material', 'drainage');
  if (askZone) steps.push('zone');
  return steps;
}

function answersFrom(p: Placement | null | undefined): Answers {
  if (!p) return {};
  return {
    setting: p.setting,
    direction: p.window?.direction,
    distance: p.window?.distance,
    sun: p.sunHours,
    nearby: p.nearby,
    potSize: p.pot?.size,
    material: p.pot?.material,
    drainage: p.pot ? (p.pot.drainage ? 'yes' : 'no') : undefined,
  };
}

/** Builds a valid Placement from quiz answers (missing answers get sensible defaults). */
export function placementFromAnswers(a: Answers): Placement {
  const setting = a.setting ?? 'indoor';
  return {
    setting,
    window:
      setting === 'indoor_window'
        ? { direction: a.direction ?? 'unsure', distance: a.distance ?? 'within_1m' }
        : null,
    sunHours: a.sun ?? 'none',
    nearby: setting === 'outdoor_ground' || setting === 'outdoor_pot' ? 'none' : (a.nearby ?? 'none'),
    pot:
      setting === 'outdoor_ground'
        ? null
        : {
            size: a.potSize ?? 'M',
            material: a.material ?? 'plastic',
            drainage: (a.drainage ?? 'yes') === 'yes',
          },
  };
}

export function PlacementQuiz({
  zones,
  initial,
  initialZoneId,
  askZone = true,
  submitLabel,
  busy = false,
  onSubmit,
  onCancel,
  plantName,
}: PlacementQuizProps) {
  const { colors } = useTheme();
  const [answers, setAnswers] = useState<Answers>(() => answersFrom(initial));
  const [index, setIndex] = useState(0);
  const [zoneId, setZoneId] = useState<Id | null>(initialZoneId ?? null);
  const [newZone, setNewZone] = useState('');

  const steps = stepsFor(answers, askZone);
  const step = steps[Math.min(index, steps.length - 1)];
  const isLast = index >= steps.length - 1;
  const name = plantName?.trim() || 'it';

  const answered = (k: StepKey): boolean => {
    if (k === 'zone') return zoneId != null || newZone.trim().length > 0;
    return answers[k] != null;
  };

  const submit = () => {
    const placement = placementFromAnswers(answers);
    const typed = newZone.trim();
    if (!askZone) onSubmit({ placement });
    else if (zoneId) onSubmit({ placement, zoneId });
    else onSubmit({ placement, newZoneName: typed || DEFAULT_ZONE_NAME[placement.setting] });
  };

  const choose = <K extends keyof Answers>(key: K, value: NonNullable<Answers[K]>) => {
    const next = { ...answers, [key]: value };
    setAnswers(next);
    const nextSteps = stepsFor(next, askZone);
    const at = nextSteps.indexOf(key as StepKey);
    if (at >= nextSteps.length - 1) {
      // Last question answered by tapping: nothing to advance to — wait for the submit button.
      setIndex(at);
      return;
    }
    if (key === 'setting' && askZone && zoneId == null && !newZone) {
      const match = zones.find((z) => z.defaultSetting === value);
      if (match) setZoneId(match.id);
      else if (!zones.length) setNewZone(DEFAULT_ZONE_NAME[value as Setting]);
    }
    setIndex(at + 1);
  };

  const back = () => {
    if (index === 0) onCancel?.();
    else setIndex(index - 1);
  };

  const renderOptions = <K extends Exclude<keyof Answers, never>>(
    key: K,
    options: Option<NonNullable<Answers[K]> & string>[],
    groupLabel: string,
    tiles = false,
  ) => (
    <View role="radiogroup" accessibilityLabel={groupLabel} style={tiles ? styles.tiles : styles.chips}>
      {options.map((o) => (
        <Chip
          key={o.value}
          role="radio"
          label={o.label}
          description={tiles ? o.description : undefined}
          icon={o.icon}
          illustration={o.illustration}
          accessibilityLabel={o.description ? `${o.label}, ${o.description}` : o.label}
          selected={answers[key] === o.value}
          onPress={() => choose(key, o.value as NonNullable<Answers[K]>)}
          style={tiles ? styles.tile : styles.chip}
          testID={`quiz-${key}-${o.value}`}
        />
      ))}
    </View>
  );

  let question = '';
  let helper: string | null = null;
  let body: ReactNode = null;
  switch (step) {
    case 'setting':
      question = plantName ? `Where does ${name} live?` : 'Where does it live?';
      helper = 'Pick the closest match. You can change it any time.';
      body = renderOptions('setting', SETTING_OPTIONS, 'Setting');
      break;
    case 'direction':
      question = 'Which way does the window face?';
      helper = 'If you’re not sure, think about when the sun comes in.';
      body = renderOptions('direction', DIRECTION_OPTIONS, 'Window direction');
      break;
    case 'distance':
      question = 'How close to the glass?';
      body = renderOptions('distance', DISTANCE_OPTIONS, 'Distance from window');
      break;
    case 'sun':
      question = 'How much direct sun reaches it?';
      helper = 'Direct sun means sunbeams actually landing on the leaves.';
      body = renderOptions(
        'sun',
        SUN_OPTIONS.map((o) => ({
          ...o,
          illustration: <LightLevel level={SUN_LEVEL[o.value]} width={44} />,
        })),
        'Hours of direct sun',
        true,
      );
      break;
    case 'nearby':
      question = 'Anything blowing on it?';
      helper = 'Air conditioning and heaters dry soil and leaves faster.';
      body = renderOptions('nearby', NEARBY_OPTIONS, 'Nearby air conditioning or heater');
      break;
    case 'potSize':
      question = 'How big is the pot?';
      body = renderOptions('potSize', POT_SIZE_OPTIONS, 'Pot size');
      break;
    case 'material':
      question = 'What’s the pot made of?';
      helper = 'Terracotta breathes and dries out faster than plastic.';
      body = renderOptions('material', MATERIAL_OPTIONS, 'Pot material');
      break;
    case 'drainage':
      question = 'Does it have a drainage hole?';
      body = renderOptions('drainage', DRAINAGE_OPTIONS, 'Drainage hole');
      break;
    case 'zone': {
      question = 'Which spot is it in?';
      helper = 'Spots group plants that share light and weather.';
      const existing = new Set(zones.map((z) => z.name.toLowerCase()));
      const suggestions = ZONE_SUGGESTIONS.filter((s) => !existing.has(s.toLowerCase()));
      body = (
        <View style={styles.zone}>
          {zones.length ? (
            <View role="radiogroup" accessibilityLabel="Your spots" style={styles.chips}>
              {zones.map((z) => (
                <Chip
                  key={z.id}
                  role="radio"
                  label={z.name}
                  icon="location"
                  selected={zoneId === z.id}
                  onPress={() => {
                    setZoneId(z.id);
                    setNewZone('');
                  }}
                  testID={`quiz-zone-${z.id}`}
                />
              ))}
            </View>
          ) : null}
          <View style={styles.newZone}>
            <TextField
              label={zones.length ? 'Or somewhere new' : 'Name this spot'}
              placeholder="e.g. Kitchen window"
              value={newZone}
              onChangeText={(t) => {
                setNewZone(t);
                if (t.trim()) setZoneId(null);
              }}
              autoCapitalize="sentences"
              returnKeyType="done"
              maxLength={40}
              testID="quiz-zone-name"
            />
            <View style={styles.chips}>
              {suggestions.slice(0, 5).map((s) => (
                <Chip
                  key={s}
                  label={s}
                  icon="plus"
                  selected={newZone.trim().toLowerCase() === s.toLowerCase()}
                  onPress={() => {
                    setNewZone(s);
                    setZoneId(null);
                  }}
                  accessibilityLabel={`New spot: ${s}`}
                  testID={`quiz-zone-suggest-${s.toLowerCase().replace(/\s+/g, '-')}`}
                />
              ))}
            </View>
          </View>
        </View>
      );
      break;
    }
  }

  const progress = (index + 1) / steps.length;

  return (
    <View style={styles.wrap} testID="placement-quiz">
      <View
        style={styles.progressRow}
        accessible
        accessibilityLabel={`Question ${index + 1} of ${steps.length}`}
      >
        <Text variant="overline" tone="moss">
          {`${index + 1} / ${steps.length}`}
        </Text>
        <View style={[styles.track, { backgroundColor: colors.hairline }]}>
          <View style={[styles.bar, { backgroundColor: colors.moss, width: `${progress * 100}%` }]} />
        </View>
      </View>
      <View style={styles.head}>
        <Text variant="title" testID={`quiz-question-${step}`}>
          {question}
        </Text>
        {helper ? (
          <Text variant="body" tone="muted">
            {helper}
          </Text>
        ) : null}
      </View>
      {body}
      <View style={styles.nav}>
        {index > 0 || onCancel ? (
          <Button label="Back" variant="ghost" icon="chevron-left" onPress={back} testID="quiz-back" />
        ) : (
          <View />
        )}
        {isLast ? (
          <Button
            label={submitLabel}
            icon="arrow-right"
            iconPosition="end"
            disabled={step !== 'zone' && !answered(step)}
            loading={busy}
            onPress={() => submit()}
            testID="quiz-submit"
          />
        ) : (
          <Button
            label="Next"
            variant="secondary"
            icon="arrow-right"
            iconPosition="end"
            disabled={!answered(step)}
            onPress={() => setIndex(index + 1)}
            testID="quiz-next"
          />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.xl },
  progressRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  track: { flex: 1, height: 2, borderRadius: 1, overflow: 'hidden' },
  bar: { height: 2 },
  head: { gap: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: { minHeight: 44 },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm + 2 },
  tile: { flexBasis: '45%' },
  zone: { gap: spacing.xl },
  newZone: { gap: spacing.md },
  nav: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: spacing.sm },
});
