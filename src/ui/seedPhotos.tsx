import { Image } from 'expo-image';
import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Circle, Ellipse, G, Path, Rect } from 'react-native-svg';

/**
 * Illustrated placeholder "photos" for the demo seed (`seed:<key>` uris).
 * Flat botanical vignettes on tinted paper, drawn in a 300×300 box and
 * rendered with `slice` so they fill any aspect ratio like `contentFit="cover"`.
 * These behave like photographs, so they keep their colours in dark mode.
 */

export const seedPhotoKeys = ['monstera', 'pothos', 'snake_plant', 'basil', 'aloe', 'rose'] as const;
export type SeedPhotoKey = (typeof seedPhotoKeys)[number] | 'generic';

export function isSeedUri(uri: string | null | undefined): boolean {
  return !uri || uri.startsWith('seed:');
}

export function seedKeyFromUri(uri: string | null | undefined): SeedPhotoKey {
  const key = uri?.startsWith('seed:') ? uri.slice(5) : '';
  return (seedPhotoKeys as readonly string[]).includes(key) ? (key as SeedPhotoKey) : 'generic';
}

const LINE = '#2C3A2E';
const LEAF_DARK = '#3F5A3A';
const LEAF = '#5B7553';
const LEAF_LIGHT = '#86A276';
const TERRACOTTA = '#C7744A';
const TERRACOTTA_DARK = '#A95E39';

interface Scene {
  wall: string;
  table: string;
  plant: ReactNode;
  /** Pot colour override (e.g. ceramic). */
  pot?: { body: string; rim: string };
}

const stroke = {
  stroke: LINE,
  strokeWidth: 2,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
};

function Pot({ body, rim }: { body: string; rim: string }) {
  return (
    <G>
      <Ellipse cx={150} cy={262} rx={66} ry={7} fill="#000" opacity={0.08} />
      <Path d="M100 196h100l-12 66h-76Z" fill={body} {...stroke} />
      <Rect x={94} y={184} width={112} height={18} rx={3} fill={rim} {...stroke} />
      <Path d="M114 214l6 40" stroke="#FFFFFF" strokeOpacity={0.18} strokeWidth={6} strokeLinecap="round" />
    </G>
  );
}

const MONSTERA_LEAF = 'M0 0C-40-10-62-48-44-84C-30-108-6-104 0-92C6-104 30-108 44-84C62-48 40-10 0 0Z';
const MONSTERA_SLITS = 'M-6-38L-42-50 M-5-60L-40-78 M6-38L44-46 M5-62L38-80';

function MonsteraLeaf({ x, y, r, s, fill }: { x: number; y: number; r: number; s: number; fill: string }) {
  return (
    <G transform={`translate(${x} ${y}) rotate(${r}) scale(${s})`}>
      <Path d={MONSTERA_LEAF} fill={fill} {...stroke} strokeWidth={2 / s} />
      <Path d={MONSTERA_SLITS} stroke="#DCE3D3" strokeWidth={5 / s} strokeLinecap="round" />
      <Path d="M0 0L0-90" stroke={LINE} strokeWidth={1.5 / s} strokeLinecap="round" opacity={0.6} />
    </G>
  );
}

const HEART = 'M0 0C-14-6-18-22-8-28C-3-31 0-27 0-24C0-27 3-31 8-28C18-22 14-6 0 0Z';
function Heart({
  x,
  y,
  r,
  s = 1,
  fill = LEAF,
}: {
  x: number;
  y: number;
  r: number;
  s?: number;
  fill?: string;
}) {
  return (
    <G transform={`translate(${x} ${y}) rotate(${r}) scale(${s})`}>
      <Path d={HEART} fill={fill} {...stroke} strokeWidth={1.75 / s} />
      <Path
        d="M0-2C-4-10-4-16-2-22"
        stroke="#E9E3C6"
        strokeWidth={2.5 / s}
        strokeLinecap="round"
        opacity={0.7}
      />
    </G>
  );
}

const SWORD = 'M-11 0C-15-60-9-120 0-165C9-120 15-60 11 0Z';
function Sword({ x, r, s }: { x: number; r: number; s: number }) {
  return (
    <G transform={`translate(${x} 188) rotate(${r}) scale(1 ${s})`}>
      <Path d={SWORD} fill={LEAF_DARK} stroke="#C9C27A" strokeWidth={2.5} strokeLinejoin="round" />
      <Path
        d="M-9-30h18 M-10-55h20 M-9-80h18 M-7-105h14 M-5-128h10"
        stroke="#86A276"
        strokeWidth={3}
        strokeLinecap="round"
        opacity={0.55}
      />
    </G>
  );
}

const OVAL = 'M0 0C-11-6-13-21 0-31C13-21 11-6 0 0Z';
function BasilLeaf({ x, y, r, s = 1 }: { x: number; y: number; r: number; s?: number }) {
  return (
    <G transform={`translate(${x} ${y}) rotate(${r}) scale(${s})`}>
      <Path d={OVAL} fill={LEAF_LIGHT} {...stroke} strokeWidth={1.75 / s} />
      <Path d="M0-2L0-27" stroke={LINE} strokeWidth={1.2 / s} strokeLinecap="round" opacity={0.5} />
    </G>
  );
}

const ALOE = 'M-10 0C-12-40-5-72 0-96C5-72 12-40 10 0Z';
function AloeLeaf({ r, s }: { r: number; s: number }) {
  return (
    <G transform={`translate(150 190) rotate(${r}) scale(${s})`}>
      <Path d={ALOE} fill="#7E9A78" {...stroke} strokeWidth={2 / s} />
      <Circle cx={-3} cy={-30} r={1.6} fill="#E5EBDD" />
      <Circle cx={3} cy={-48} r={1.6} fill="#E5EBDD" />
      <Circle cx={-2} cy={-64} r={1.4} fill="#E5EBDD" />
      <Path d="M-10.5-20l-3-1 M-9.5-40l-3-1 M10.5-26l3-1 M9-48l3-1" stroke={LINE} strokeWidth={1.5} />
    </G>
  );
}

const scenes: Record<SeedPhotoKey, Scene> = {
  monstera: {
    wall: '#DCE3D3',
    table: '#C9D1BD',
    plant: (
      <G>
        <Path
          d="M150 190C146 150 120 120 96 104 M150 190C152 140 160 110 170 80 M150 190C160 160 190 140 214 132"
          {...stroke}
        />
        <MonsteraLeaf x={98} y={108} r={-40} s={0.95} fill={LEAF} />
        <MonsteraLeaf x={170} y={86} r={6} s={1.05} fill={LEAF_DARK} />
        <MonsteraLeaf x={212} y={136} r={52} s={0.85} fill={LEAF} />
      </G>
    ),
  },
  pothos: {
    wall: '#EFE6D2',
    table: '#DDCFB2',
    pot: { body: '#E8E2D4', rim: '#D8D0BE' },
    plant: (
      <G>
        <Path
          d="M120 190C96 200 84 230 86 270 M180 190C206 198 214 226 210 262 M150 186C146 160 130 140 112 128"
          {...stroke}
        />
        <Heart x={120} y={186} r={-30} s={1.2} />
        <Heart x={150} y={186} r={0} s={1.3} fill={LEAF_DARK} />
        <Heart x={178} y={186} r={28} s={1.2} />
        <Heart x={112} y={130} r={-50} s={1.1} fill={LEAF_DARK} />
        <Heart x={92} y={214} r={-150} s={1} />
        <Heart x={86} y={246} r={-170} s={1} fill={LEAF_DARK} />
        <Heart x={208} y={220} r={160} s={1} fill={LEAF_DARK} />
        <Heart x={212} y={252} r={175} s={0.9} />
        <Heart x={136} y={150} r={-20} s={1} />
      </G>
    ),
  },
  snake_plant: {
    wall: '#EAD9CB',
    table: '#D8C2B0',
    pot: { body: '#F0EBE1', rim: '#E1DACC' },
    plant: (
      <G>
        <Sword x={124} r={-10} s={0.8} />
        <Sword x={176} r={9} s={0.85} />
        <Sword x={150} r={0} s={1} />
        <Sword x={138} r={-4} s={0.65} />
        <Sword x={164} r={5} s={0.6} />
      </G>
    ),
  },
  basil: {
    wall: '#E1E8D5',
    table: '#CBD6BB',
    plant: (
      <G>
        <Path
          d="M150 188V96 M150 150L118 122 M150 138L184 108 M150 168L190 150 M150 166L110 152"
          {...stroke}
        />
        <BasilLeaf x={150} y={98} r={0} s={1.1} />
        <BasilLeaf x={150} y={110} r={-38} />
        <BasilLeaf x={150} y={110} r={38} />
        <BasilLeaf x={118} y={124} r={-60} s={1.05} />
        <BasilLeaf x={118} y={124} r={-15} s={0.9} />
        <BasilLeaf x={184} y={110} r={55} s={1.05} />
        <BasilLeaf x={184} y={110} r={12} s={0.9} />
        <BasilLeaf x={190} y={152} r={80} />
        <BasilLeaf x={190} y={152} r={40} s={0.85} />
        <BasilLeaf x={110} y={154} r={-80} />
        <BasilLeaf x={110} y={154} r={-40} s={0.85} />
        <BasilLeaf x={150} y={140} r={-70} s={0.8} />
        <BasilLeaf x={150} y={140} r={70} s={0.8} />
      </G>
    ),
  },
  aloe: {
    wall: '#ECE3D0',
    table: '#D9CBAE',
    plant: (
      <G>
        <AloeLeaf r={-58} s={0.75} />
        <AloeLeaf r={58} s={0.75} />
        <AloeLeaf r={-32} s={0.95} />
        <AloeLeaf r={32} s={0.95} />
        <AloeLeaf r={-12} s={1.1} />
        <AloeLeaf r={14} s={1.05} />
        <AloeLeaf r={0} s={0.7} />
      </G>
    ),
  },
  rose: {
    wall: '#F0DED6',
    table: '#DDC3B6',
    plant: (
      <G>
        <Path d="M150 190V92 M150 150L120 132 M150 128L180 110 M150 166L182 152" {...stroke} />
        <BasilLeaf x={120} y={132} r={-62} s={0.9} />
        <BasilLeaf x={180} y={110} r={60} s={0.9} />
        <BasilLeaf x={182} y={152} r={74} s={0.8} />
        <BasilLeaf x={150} y={170} r={-70} s={0.8} />
        <G transform="translate(150 78)">
          <Path d="M-12 14C-20 18-18 30-6 28 M12 14C20 18 18 30 6 28" fill={LEAF} {...stroke} />
          <Ellipse cx={0} cy={0} rx={24} ry={21} fill="#D98C7A" {...stroke} />
          <Path
            d="M-4-2C-4-8 6-8 6-1C6 6-8 7-10-1C-12-10 2-16 12-10C20-4 16 10 4 14C-8 18-20 10-20-2"
            stroke="#8F3F2E"
            strokeWidth={2}
            strokeLinecap="round"
            fill="none"
          />
        </G>
        <G transform="translate(118 104) scale(0.55)">
          <Ellipse cx={0} cy={0} rx={22} ry={19} fill="#E7A895" {...stroke} strokeWidth={3.5} />
          <Path
            d="M-6 0C-6-8 8-8 8 0C8 8-10 8-12 0"
            stroke="#8F3F2E"
            strokeWidth={3.5}
            strokeLinecap="round"
          />
        </G>
        <Path d="M118 114L130 140" {...stroke} />
      </G>
    ),
  },
  generic: {
    wall: '#E9E6DB',
    table: '#D6D1C1',
    plant: (
      <G>
        <Path
          d="M150 188V112 M150 160C140 146 124 140 108 140 M150 144C162 128 178 122 194 124"
          {...stroke}
        />
        <Path d="M150 112C130 100 124 78 136 58C152 72 156 94 150 112Z" fill={LEAF} {...stroke} />
        <Path d="M108 140C112 122 126 112 144 116C140 134 126 144 108 140Z" fill={LEAF_LIGHT} {...stroke} />
        <Path d="M194 124C186 108 170 102 156 108C164 124 178 130 194 124Z" fill={LEAF_DARK} {...stroke} />
      </G>
    ),
  },
};

export interface SeedIllustrationProps {
  seedKey: SeedPhotoKey;
  style?: StyleProp<ViewStyle>;
}

/** The illustrated "photo" itself, filling its container. */
export function SeedIllustration({ seedKey, style }: SeedIllustrationProps) {
  const scene = scenes[seedKey];
  const pot = scene.pot ?? { body: TERRACOTTA, rim: TERRACOTTA_DARK };
  return (
    <View style={[styles.fill, { backgroundColor: scene.wall }, style]} testID={`seed-photo-${seedKey}`}>
      <Svg width="100%" height="100%" viewBox="0 0 300 300" preserveAspectRatio="xMidYMid slice">
        <Rect x={-200} y={-200} width={700} height={700} fill={scene.wall} />
        <Rect x={-200} y={244} width={700} height={300} fill={scene.table} />
        <Path d="M-200 244H500" stroke="#000" strokeOpacity={0.08} strokeWidth={1.5} />
        {scene.plant}
        <Pot body={pot.body} rim={pot.rim} />
      </Svg>
    </View>
  );
}

export interface PlantPhotoProps {
  /** `seed:<key>`, `file://…`, `data:…`, `http(s)://…`, or empty for a generic illustration. */
  uri?: string | null;
  style?: StyleProp<ViewStyle>;
  /** Describe the photo, e.g. "Photo of Basil". Omit when the photo is decorative. */
  accessibilityLabel?: string;
}

/**
 * The plant's photo — the hero of every card. Real photos go through
 * expo-image (`contentFit="cover"`); seed/missing photos get an illustration.
 */
export function PlantPhoto({ uri, style, accessibilityLabel }: PlantPhotoProps) {
  const a11y = accessibilityLabel
    ? { accessible: true, accessibilityLabel, role: 'img' as const }
    : {
        accessible: false,
        accessibilityElementsHidden: true,
        importantForAccessibility: 'no-hide-descendants' as const,
      };
  if (isSeedUri(uri)) {
    return (
      <View style={[styles.frame, style]} {...a11y}>
        <SeedIllustration seedKey={seedKeyFromUri(uri)} />
      </View>
    );
  }
  return (
    <View style={[styles.frame, style]} {...a11y}>
      <Image
        source={{ uri: uri ?? undefined }}
        style={styles.fill}
        contentFit="cover"
        transition={180}
        recyclingKey={uri ?? undefined}
        accessible={false}
        testID="plant-photo-image"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { overflow: 'hidden' },
  fill: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
});
