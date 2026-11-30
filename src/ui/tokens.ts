/**
 * Leafnote design tokens.
 *
 * A calm, botanical, editorial palette: warm paper, deep ink, moss as the one
 * primary, clay for "needs you" moments and a soft water blue for watering.
 *
 * Colour roles
 * - `moss`, `clay`, `water` are *accent* colours for fills, strokes and icons.
 * - `mossInk`, `clayInk`, `waterInk` are their text-safe variants (WCAG AA 4.5:1
 *   on `paper`, `paperRaised` and their own `*Soft` tint). Use them for text.
 * - `on*` colours are for text/icons placed on a solid accent fill.
 */

export type ColorScheme = 'light' | 'dark';

export interface ColorTokens {
  /** App background. */
  paper: string;
  /** Cards, sheets, raised surfaces. */
  paperRaised: string;
  /** Inputs, skeletons, wells. */
  paperSunken: string;
  ink: string;
  inkMuted: string;
  inkSubtle: string;
  moss: string;
  mossInk: string;
  mossSoft: string;
  onMoss: string;
  clay: string;
  clayInk: string;
  claySoft: string;
  onClay: string;
  water: string;
  waterInk: string;
  waterSoft: string;
  danger: string;
  dangerSoft: string;
  onDanger: string;
  /** 1px dividers and card borders. */
  hairline: string;
  /** Stronger border for inputs/controls (≥ 3:1 against paper). */
  border: string;
  /** Keyboard focus ring. */
  focus: string;
  /** Modal backdrop. */
  scrim: string;
  /** Shadow colour for the rare raised surface. */
  shadow: string;
}

const light: ColorTokens = {
  paper: '#F5F3EC',
  paperRaised: '#FBFAF6',
  paperSunken: '#ECE9DF',
  ink: '#1E2620',
  inkMuted: '#4A544C',
  inkSubtle: '#5E675F',
  moss: '#5B7553',
  mossInk: '#4A6343',
  mossSoft: '#E3E9DC',
  onMoss: '#F8F6EF',
  clay: '#C7744A',
  clayInk: '#94492A',
  claySoft: '#F4E4D8',
  onClay: '#141A16',
  water: '#7FA7C9',
  waterInk: '#365F82',
  waterSoft: '#E2EBF2',
  danger: '#A8402B',
  dangerSoft: '#F5E0D9',
  onDanger: '#FBFAF6',
  hairline: 'rgba(30, 38, 32, 0.14)',
  border: '#7E867E',
  focus: '#365F82',
  scrim: 'rgba(20, 26, 22, 0.42)',
  shadow: '#1E2620',
};

const dark: ColorTokens = {
  paper: '#121A15',
  paperRaised: '#1A231E',
  paperSunken: '#0D1410',
  ink: '#ECE6D9',
  inkMuted: '#B8B3A6',
  inkSubtle: '#9A978B',
  moss: '#97B58B',
  mossInk: '#A3C097',
  mossSoft: '#223026',
  onMoss: '#13201A',
  clay: '#E39A72',
  clayInk: '#E8A580',
  claySoft: '#3A2A21',
  onClay: '#1B130E',
  water: '#9EC3E0',
  waterInk: '#A9CBE6',
  waterSoft: '#1F2E38',
  danger: '#F0907A',
  dangerSoft: '#3D231D',
  onDanger: '#1B110E',
  hairline: 'rgba(236, 230, 217, 0.14)',
  border: '#6F7A70',
  focus: '#A9CBE6',
  scrim: 'rgba(4, 8, 6, 0.62)',
  shadow: '#000000',
};

export const palettes: Record<ColorScheme, ColorTokens> = { light, dark };

/** 4-pt based spacing scale. */
export const spacing = {
  none: 0,
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  /** Default horizontal page gutter. */
  gutter: 20,
  xl: 24,
  xxl: 32,
  xxxl: 48,
  huge: 64,
} as const;

export const radii = {
  xs: 6,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  pill: 999,
} as const;

/** Minimum interactive size (iOS HIG 44pt / Material 48dp, we use 44 + hitSlop). */
export const touchTarget = 44;

/** Max readable content width on web / tablets. */
export const contentMaxWidth = 720;

export const fontFamilies = {
  serif: 'Fraunces_400Regular',
  serifItalic: 'Fraunces_400Regular_Italic',
  serifSemibold: 'Fraunces_600SemiBold',
  sans: 'Inter_400Regular',
  sansMedium: 'Inter_500Medium',
  sansSemibold: 'Inter_600SemiBold',
} as const;

export type FontFamilyKey = keyof typeof fontFamilies;

export type TypeVariant =
  | 'display'
  | 'title'
  | 'heading'
  | 'subheading'
  | 'body'
  | 'bodySmall'
  | 'label'
  | 'caption'
  | 'overline'
  | 'number';

export interface TypeStyle {
  fontFamily: string;
  fontSize: number;
  lineHeight: number;
  letterSpacing: number;
  textTransform?: 'uppercase' | 'none';
  fontVariant?: ('tabular-nums' | 'lining-nums')[];
}

/**
 * Type scale. Generous contrast between the serif display sizes and the
 * compact Inter UI sizes. Weights are encoded in the family (Android ignores
 * `fontWeight` for custom families), so never set `fontWeight` alongside.
 */
export const typeScale: Record<TypeVariant, TypeStyle> = {
  display: { fontFamily: fontFamilies.serif, fontSize: 40, lineHeight: 46, letterSpacing: -0.8 },
  title: { fontFamily: fontFamilies.serif, fontSize: 30, lineHeight: 36, letterSpacing: -0.4 },
  heading: { fontFamily: fontFamilies.serifSemibold, fontSize: 21, lineHeight: 27, letterSpacing: -0.2 },
  subheading: { fontFamily: fontFamilies.serifItalic, fontSize: 17, lineHeight: 24, letterSpacing: 0 },
  body: { fontFamily: fontFamilies.sans, fontSize: 16, lineHeight: 24, letterSpacing: 0 },
  bodySmall: { fontFamily: fontFamilies.sans, fontSize: 14, lineHeight: 20, letterSpacing: 0 },
  label: { fontFamily: fontFamilies.sansMedium, fontSize: 14, lineHeight: 18, letterSpacing: 0.1 },
  caption: { fontFamily: fontFamilies.sans, fontSize: 12, lineHeight: 16, letterSpacing: 0.2 },
  overline: {
    fontFamily: fontFamilies.serifSemibold,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 1.4,
    textTransform: 'uppercase',
  },
  number: {
    fontFamily: fontFamilies.serif,
    fontSize: 34,
    lineHeight: 38,
    letterSpacing: -0.6,
    fontVariant: ['tabular-nums', 'lining-nums'],
  },
};

/** Dynamic-type ceilings: body text scales freely, dense UI is capped. */
export const fontScaleCaps = {
  /** Chips, tags, badges, segmented controls. */
  dense: 1.4,
  /** Display / title — already large. */
  display: 1.6,
} as const;

export const motion = {
  duration: {
    instant: 90,
    fast: 160,
    base: 240,
    slow: 380,
    ripple: 900,
    receipt: 6000,
  },
  spring: {
    /** Sheets and panels: settles quickly, tiny overshoot. */
    sheet: { damping: 22, stiffness: 220, mass: 1 },
    /** Mood droop / recover: soft and a little heavy, like a stem. */
    droop: { damping: 14, stiffness: 90, mass: 1.2 },
    /** Small UI feedback (press, toggles). */
    snappy: { damping: 20, stiffness: 320, mass: 0.8 },
  },
} as const;

export const zIndex = {
  base: 0,
  raised: 1,
  sticky: 10,
  overlay: 100,
  sheet: 200,
  toast: 300,
} as const;

export const tokens = {
  palettes,
  spacing,
  radii,
  touchTarget,
  contentMaxWidth,
  fontFamilies,
  typeScale,
  fontScaleCaps,
  motion,
  zIndex,
} as const;

export type Tokens = typeof tokens;
