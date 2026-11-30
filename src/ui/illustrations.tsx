import type { ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Svg, { Circle, Ellipse, G, Path, Rect } from 'react-native-svg';

import type { LightNeed, SoilReading } from '@/core/types';

import { useTheme } from './theme';

/**
 * Custom line illustrations: ~1.5px strokes in ink/moss with soft tint fills.
 * Decorative by default (hidden from screen readers) unless `accessibilityLabel` is given.
 */

export interface IllustrationProps {
  /** Rendered width in px; height follows the illustration's aspect ratio. */
  width?: number;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}

interface FrameProps extends IllustrationProps {
  vbW: number;
  vbH: number;
  defaultWidth: number;
  testID: string;
  children: ReactNode;
}

function Frame({ vbW, vbH, width, defaultWidth, style, accessibilityLabel, testID, children }: FrameProps) {
  const w = width ?? defaultWidth;
  return (
    <Svg
      width={w}
      height={(w * vbH) / vbW}
      viewBox={`0 0 ${vbW} ${vbH}`}
      fill="none"
      style={style}
      accessible={!!accessibilityLabel}
      accessibilityLabel={accessibilityLabel}
      role={accessibilityLabel ? 'img' : undefined}
      accessibilityElementsHidden={!accessibilityLabel}
      importantForAccessibility={accessibilityLabel ? 'yes' : 'no-hide-descendants'}
      testID={testID}
    >
      {children}
    </Svg>
  );
}

/** Stroke presets scaled to the viewBox so lines render ≈1.5px at the default size. */
function useInk(strokeScale = 1) {
  const { colors } = useTheme();
  const base = { strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  return {
    colors,
    ink: { ...base, stroke: colors.ink, strokeWidth: 1.5 * strokeScale },
    soft: { ...base, stroke: colors.inkSubtle, strokeWidth: 1.25 * strokeScale },
    moss: { ...base, stroke: colors.moss, strokeWidth: 1.5 * strokeScale },
    clay: { ...base, stroke: colors.clay, strokeWidth: 1.5 * strokeScale },
    water: { ...base, stroke: colors.water, strokeWidth: 1.5 * strokeScale },
  };
}

/* -------------------------------------------------------------------------- */
/* Empty states                                                               */
/* -------------------------------------------------------------------------- */

/** An empty terracotta pot with a single brave sprout. */
export function EmptyPlants(props: IllustrationProps) {
  const { colors, ink, soft, moss } = useInk();
  return (
    <Frame vbW={160} vbH={120} defaultWidth={176} testID="illustration-empty-plants" {...props}>
      <Path d="M18 106h124" {...soft} />
      <Path d="M30 112h10 M118 112h16" {...soft} />
      <Circle cx={128} cy={28} r={8} {...soft} />
      <Path d="M128 14v-3 M128 45v-3 M142 28h3 M111 28h3" {...soft} />
      <Path d="M80 68c0-9 0-17 1.5-26" {...moss} />
      <Path d="M80.5 56c-10 0-17-6-18-15 10 0 17 5 18 15Z" fill={colors.mossSoft} {...moss} />
      <Path d="M81.5 47c2-10 10-16 19-16-1 10-9 16-19 16Z" fill={colors.mossSoft} {...moss} />
      <Path d="M62.5 41c6 3 11 8 17.5 14.5 M100 31c-6 4-11 9-18 15.5" {...moss} strokeWidth={1} />
      <Rect x={52} y={66} width={56} height={10} rx={2} fill={colors.claySoft} {...ink} />
      <Path d="M56 76l6 30h36l6-30" fill={colors.claySoft} {...ink} />
      <Path d="M64 86h12" {...soft} />
    </Frame>
  );
}

/** A watering can resting on the ground, job done. */
export function AllDone(props: IllustrationProps) {
  const { colors, ink, soft, moss, water } = useInk();
  return (
    <Frame vbW={160} vbH={120} defaultWidth={176} testID="illustration-all-done" {...props}>
      <Path d="M16 100h128" {...soft} />
      <Path d="M24 106h14 M110 106h22" {...soft} />
      <Path d="M57 62c0-17 30-17 30 0" {...ink} />
      <Path
        d="M50 62h44v34a4 4 0 0 1-4 4H54a4 4 0 0 1-4-4Z"
        fill={colors.waterSoft}
        stroke={colors.ink}
        strokeWidth={1.5}
        strokeLinejoin="round"
      />
      <Path d="M94 72l25-20" {...ink} />
      <Path d="M115.5 46.5l9 9" {...ink} strokeWidth={2.5} />
      <Path d="M50 74h44" {...water} />
      <Circle cx={129} cy={62} r={1.2} fill={colors.water} />
      <Circle cx={124} cy={68} r={1.2} fill={colors.water} />
      <Path d="M28 84h16l-2 16H30Z" fill={colors.claySoft} {...ink} />
      <Path d="M36 84v-8" {...moss} />
      <Path
        d="M36 78c0-5-3-8-8-8 0 5 3 8 8 8Z M36 76c0-5 3-8 8-8 0 5-3 8-8 8Z"
        fill={colors.mossSoft}
        {...moss}
      />
    </Frame>
  );
}

/** A calm sky: low sun on the horizon, long thin clouds, two birds. */
export function NoAlerts(props: IllustrationProps) {
  const { colors, ink, soft, moss } = useInk();
  return (
    <Frame vbW={160} vbH={120} defaultWidth={176} testID="illustration-no-alerts" {...props}>
      <Path d="M58 84a22 22 0 0 1 44 0" fill={colors.claySoft} {...ink} />
      <Path d="M80 52v-6 M57 61l-4-4 M103 61l4-4" {...soft} />
      <Path d="M14 84h132" {...ink} />
      <Path d="M8 100c26-10 46-6 70 0s48 8 74-2" {...moss} />
      <Path d="M28 38h28a7 7 0 0 1 14 0h18" {...soft} />
      <Path d="M100 54h30 M112 60h22" {...soft} />
      <Path d="M108 26q4-4 8 0q4-4 8 0 M126 34q3-3 6 0q3-3 6 0" {...ink} strokeWidth={1.25} />
      <Path d="M30 108h18 M96 110h26" {...soft} />
    </Frame>
  );
}

/** Two leaves leaning in, mid-conversation. */
export function ChatEmpty(props: IllustrationProps) {
  const { colors, ink, soft, moss } = useInk();
  return (
    <Frame vbW={160} vbH={120} defaultWidth={176} testID="illustration-chat-empty" {...props}>
      <Path d="M20 104h120" {...soft} />
      <Path d="M30 102c4-28 24-44 48-42-4 22-22 40-48 42Z" fill={colors.mossSoft} {...moss} />
      <Path d="M30 102c14-12 28-26 44-38" {...moss} strokeWidth={1} />
      <Path d="M132 102c-4-24-20-38-40-36 3 20 18 34 40 36Z" fill={colors.claySoft} {...ink} />
      <Path d="M132 102c-12-10-24-22-37-33" {...ink} strokeWidth={1} />
      <Path
        d="M68 18h34a8 8 0 0 1 8 8v8a8 8 0 0 1-8 8H84l-8 7v-7h-8a8 8 0 0 1-8-8v-8a8 8 0 0 1 8-8Z"
        {...ink}
      />
      <Circle cx={76} cy={30} r={1.6} fill={colors.ink} />
      <Circle cx={85} cy={30} r={1.6} fill={colors.ink} />
      <Circle cx={94} cy={30} r={1.6} fill={colors.ink} />
    </Frame>
  );
}

/** Window with a plant on the sill and the sun outside. */
export function Onboarding(props: IllustrationProps) {
  const { colors, ink, soft, moss, clay } = useInk();
  return (
    <Frame vbW={160} vbH={120} defaultWidth={280} testID="illustration-onboarding" {...props}>
      <Rect x={38} y={12} width={84} height={78} rx={3} fill={colors.paperRaised} {...ink} />
      <Path d="M80 12v78 M38 50h84" {...soft} />
      <Circle cx={102} cy={31} r={8} fill={colors.claySoft} {...clay} />
      <Path d="M102 17v3 M102 42v3 M88 31h3 M113 31h3 M92 21l2 2 M110 39l2 2 M112 21l-2 2" {...clay} />
      <Path d="M96 44l-8 14 M104 46l-6 14" {...clay} strokeDasharray="2 4" />
      <Path d="M24 90h112" {...ink} strokeWidth={2.5} />
      <Path d="M30 96h100" {...soft} />
      <Path d="M80 72c-1-8-2-14-6-20 M80 72c2-6 6-10 12-12" {...moss} />
      <Path d="M74 52c-10-4-14-14-10-24 10 3 14 13 10 24Z" fill={colors.mossSoft} {...moss} />
      <Path d="M92 60c4-9 13-12 21-9-4 9-12 12-21 9Z" fill={colors.mossSoft} {...moss} />
      <Path d="M67 34l4 6 M68 42l5 2 M100 55l4-3 M104 58l3 0" {...moss} strokeWidth={1} />
      <Path d="M66 72h28l-3 18H69Z" fill={colors.claySoft} {...ink} />
      <Path d="M64 70h32" {...ink} />
    </Frame>
  );
}

/* -------------------------------------------------------------------------- */
/* Light levels                                                               */
/* -------------------------------------------------------------------------- */

export interface LightLevelProps extends IllustrationProps {
  level: LightNeed;
}

const lightLabels: Record<LightNeed, string> = {
  low: 'Low light',
  medium: 'Medium light',
  bright_indirect: 'Bright, indirect light',
  full_sun: 'Full sun',
};

/** Small 48×48 vignettes: a potted plant and how much sun reaches it. */
export function LightLevel({ level, ...props }: LightLevelProps) {
  const { colors, ink, soft, moss, clay } = useInk(0.75);
  const plant = (
    <G>
      <Path d="M10 34h12l-1.5 10h-9Z" fill={colors.claySoft} {...ink} />
      <Path d="M16 34v-6" {...moss} />
      <Path d="M16 29c0-4-2.5-6.5-6.5-6.5 0 4 2.5 6.5 6.5 6.5Z" fill={colors.mossSoft} {...moss} />
      <Path d="M16 30c0-4 2.5-7 6.5-7 0 4-2.5 7-6.5 7Z" fill={colors.mossSoft} {...moss} />
    </G>
  );
  let sky: ReactNode;
  switch (level) {
    case 'low':
      sky = (
        <G>
          <Path d="M40 6a7 7 0 1 0 4 12.5A6 6 0 0 1 40 6Z" {...soft} />
          <Path d="M30 4v40" {...soft} strokeDasharray="1.5 3" />
        </G>
      );
      break;
    case 'medium':
      sky = (
        <G>
          <Circle cx={36} cy={12} r={5} {...clay} />
          <Path d="M36 3.5v2 M36 18.5v2 M27.5 12h2 M42.5 12h2" {...clay} />
          <Path d="M28 22h16" {...soft} />
        </G>
      );
      break;
    case 'bright_indirect':
      sky = (
        <G>
          <Circle cx={37} cy={11} r={5} fill={colors.claySoft} {...clay} />
          <Path
            d="M37 2.5v2 M37 17.5v2 M28.5 11h2 M43.5 11h2 M31 5l1.4 1.4 M41.6 15.6L43 17 M31 17l1.4-1.4 M41.6 6.4L43 5"
            {...clay}
          />
          <Rect x={27} y={22} width={18} height={22} rx={1} {...ink} />
          <Path d="M36 22v22" {...soft} />
        </G>
      );
      break;
    case 'full_sun':
      sky = (
        <G>
          <Circle cx={36} cy={12} r={7} fill={colors.claySoft} {...clay} />
          <Path
            d="M36 1v2.5 M36 20.5V23 M25 12h2.5 M44.5 12H47 M28.2 4.2 30 6 M42 18l1.8 1.8 M28.2 19.8 30 18 M42 6l1.8-1.8"
            {...clay}
          />
          <Path d="M30 20l-6 8 M35 22l-5 9" {...clay} strokeDasharray="1.5 2.5" />
        </G>
      );
      break;
  }
  return (
    <Frame vbW={48} vbH={48} defaultWidth={48} testID={`light-${level}`} {...props}>
      <Path d="M4 44h40" {...soft} />
      {sky}
      {plant}
    </Frame>
  );
}
/** Human labels for each light level (for chips and a11y). */
export const lightLevelLabels = lightLabels;

/* -------------------------------------------------------------------------- */
/* Soil                                                                       */
/* -------------------------------------------------------------------------- */

export interface SoilIllustrationProps extends IllustrationProps {
  reading: SoilReading;
}

/** Cross-section of a pot showing how wet the soil is. */
export function SoilIllustration({ reading, ...props }: SoilIllustrationProps) {
  const { colors, ink, soft, clay, water } = useInk(0.75);
  const wetness = { bone_dry: 0, dry: 1, slightly_damp: 2, still_wet: 3 }[reading];
  const soilFill = wetness >= 2 ? colors.waterSoft : colors.claySoft;
  return (
    <Frame vbW={48} vbH={48} defaultWidth={48} testID={`soil-${reading}`} {...props}>
      <Path d="M8 18h32l-3.5 26h-25Z" fill={soilFill} />
      <Path d="M6 12h36v6H6Z" {...ink} />
      <Path d="M8 18l3.5 26h25L40 18" {...ink} />
      {wetness === 0 ? <Path d="M16 22l2 5-2 4 M30 22l-1 6 2 3 M23 32l1 4" {...clay} /> : null}
      {wetness === 1 ? (
        <G>
          <Circle cx={16} cy={26} r={0.9} fill={colors.inkSubtle} />
          <Circle cx={26} cy={30} r={0.9} fill={colors.inkSubtle} />
          <Circle cx={32} cy={24} r={0.9} fill={colors.inkSubtle} />
          <Circle cx={20} cy={36} r={0.9} fill={colors.inkSubtle} />
          <Path d="M24 22l1 3" {...soft} />
        </G>
      ) : null}
      {wetness >= 2 ? (
        <Path d="M24 25c-2 2.6-3.5 4.4-3.5 6a3.5 3.5 0 0 0 7 0c0-1.6-1.5-3.4-3.5-6Z" {...water} />
      ) : null}
      {wetness === 3 ? (
        <G>
          <Path d="M15 32c-1.2 1.6-2 2.7-2 3.7a2 2 0 0 0 4 0c0-1-.8-2.1-2-3.7Z" {...water} />
          <Path d="M33 32c-1.2 1.6-2 2.7-2 3.7a2 2 0 0 0 4 0c0-1-.8-2.1-2-3.7Z" {...water} />
          <Path d="M10 21c3-1.5 5-1.5 8 0s5 1.5 8 0 5-1.5 8 0 3 1 4 .5" {...water} />
        </G>
      ) : null}
      <Ellipse cx={24} cy={46} rx={14} ry={1} fill={colors.hairline} />
    </Frame>
  );
}
