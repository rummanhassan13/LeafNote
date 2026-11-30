import { memo } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { useTheme } from './theme';

/**
 * Leafnote line icons. Drawn on a 24×24 grid with round caps/joins and a
 * ~1.5px optical stroke at every size. No icon font, no emoji.
 */

type Shape = { d: string } | { c: [number, number, number]; fill?: boolean };

const CLOUD = 'M7.5 18.5h9.25a3.75 3.75 0 0 0 .4-7.48 5.25 5.25 0 0 0-10.13 1.06A3.25 3.25 0 0 0 7.5 18.5Z';
const CLOUD_HIGH = 'M7.5 15h9.25a3.25 3.25 0 0 0 .4-6.48 4.75 4.75 0 0 0-9.2.96A2.85 2.85 0 0 0 7.5 15Z';
const DROP = 'M12 3.5c-3 3.9-5.5 7.1-5.5 10.2a5.5 5.5 0 0 0 11 0C17.5 10.6 15 7.4 12 3.5Z';
const SUN_RAYS =
  'M12 2.75v2 M12 19.25v2 M2.75 12h2 M19.25 12h2 M5.46 5.46l1.41 1.41 M17.13 17.13l1.41 1.41 M5.46 18.54l1.41-1.41 M17.13 6.87l1.41-1.41';

const ICONS = {
  drop: [{ d: DROP }, { d: 'M9.4 14.2a2.7 2.7 0 0 0 2.1 2.4' }],
  soil: [
    { d: 'M10.5 3.5v8a1.75 1.75 0 0 0 3.5 0v-8' },
    { d: 'M3.5 14h5.5 M15.5 14h5' },
    { d: 'M5 21h14' },
    { c: [7, 17.5, 0.75], fill: true },
    { c: [12, 18, 0.75], fill: true },
    { c: [16.5, 17.25, 0.75], fill: true },
  ],
  snooze: [{ d: 'M19.5 14.5A7.5 7.5 0 0 1 9.5 4.5a7.5 7.5 0 1 0 10 10Z' }],
  sun: [{ c: [12, 12, 4] }, { d: SUN_RAYS }],
  partly: [
    { d: 'M7 11.1A3 3 0 1 1 11.45 7.98' },
    { d: 'M8.5 3v1.5 M3 8.5h1.5 M4.6 4.6l1.06 1.06 M12.4 4.6l-1.06 1.06' },
    { d: 'M9.5 19.5h8a3.5 3.5 0 0 0 .35-6.98 4.75 4.75 0 0 0-9.1 1.03A3 3 0 0 0 9.5 19.5Z' },
  ],
  cloud: [{ d: CLOUD }],
  fog: [{ d: 'M5 8.5h11 M3.5 12h17 M6 15.5h12 M8.5 19h7' }],
  drizzle: [{ d: CLOUD_HIGH }, { d: 'M9 18.25v.5 M12.5 19.75v.5 M16 18.25v.5' }],
  rain: [{ d: CLOUD_HIGH }, { d: 'M9.5 17.5l-1 3 M13 17.5l-1 3 M16.5 17.5l-1 3' }],
  storm: [{ d: CLOUD_HIGH }, { d: 'M12.75 16.5l-2 3h3l-2 3' }],
  snow: [
    { d: CLOUD_HIGH },
    { d: 'M9 17.6v2.8 M7.8 18.3l2.4 1.4 M7.8 19.7l2.4-1.4' },
    { d: 'M15 17.6v2.8 M13.8 18.3l2.4 1.4 M13.8 19.7l2.4-1.4' },
  ],
  wind: [{ d: 'M3.5 9h10a2.5 2.5 0 1 0-2.5-2.5 M3.5 13h14a2.5 2.5 0 1 1-2.5 2.5 M3.5 17h7' }],
  thermometer: [{ d: 'M10 14.5V5a2 2 0 0 1 4 0v9.5a3.5 3.5 0 1 1-4 0Z' }, { d: 'M12 16.5v-6' }],
  humidity: [
    { d: 'M12 3.5c-2.8 3.6-5 6.6-5 9.5a5 5 0 0 0 10 0c0-2.9-2.2-5.9-5-9.5Z' },
    { d: 'M3 21c1.5-1 3-1 4.5 0s3 1 4.5 0 3-1 4.5 0 3 1 4.5 0' },
  ],
  uv: [
    { d: 'M3.5 17.5h17 M7.5 17.5a4.5 4.5 0 0 1 9 0' },
    { d: 'M12 8.5v2 M5.6 11.1l1.4 1.4 M18.4 11.1L17 12.5 M8 20.5h8' },
  ],
  leaf: [
    { d: 'M19.5 4.5C10 4.5 5 9.5 5 16.5c0 1 .1 2 .3 3 7 .2 14.2-4 14.2-15Z' },
    { d: 'M5.3 19.5C8 15 11 12 15 9' },
  ],
  wilt: [
    { d: 'M8 20.5h8 M12 20.5V11c0-3 2-5 4.5-5 1.5 0 2.5 1 2.5 2.5' },
    { d: 'M19 8.5c0 2.5-1.5 4.5-3.5 5-.5-2.5 1-4.5 3.5-5Z' },
  ],
  drops: [
    { d: 'M8 4c-2 2.6-3.5 4.7-3.5 6.8a3.5 3.5 0 0 0 7 0C11.5 8.7 10 6.6 8 4Z' },
    { d: 'M16 10c-2 2.6-3.5 4.7-3.5 6.8a3.5 3.5 0 0 0 7 0c0-2.1-1.5-4.2-3.5-6.8Z' },
  ],
  plus: [{ d: 'M12 5v14 M5 12h14' }],
  minus: [{ d: 'M5 12h14' }],
  chat: [
    {
      d: 'M5 5.5h14a1.5 1.5 0 0 1 1.5 1.5v8.5a1.5 1.5 0 0 1-1.5 1.5h-9l-4 3.5V17H5a1.5 1.5 0 0 1-1.5-1.5V7A1.5 1.5 0 0 1 5 5.5Z',
    },
  ],
  settings: [{ d: 'M4 7h9 M17 7h3 M4 17h3 M11 17h9' }, { c: [15, 7, 2] }, { c: [9, 17, 2] }],
  'chevron-right': [{ d: 'M9.5 6l6 6-6 6' }],
  'chevron-left': [{ d: 'M14.5 6l-6 6 6 6' }],
  'chevron-down': [{ d: 'M6 9.5l6 6 6-6' }],
  'arrow-right': [{ d: 'M5 12h14 M13 6l6 6-6 6' }],
  check: [{ d: 'M5 12.5l4.5 4.5L19 7.5' }],
  close: [{ d: 'M6.5 6.5l11 11 M17.5 6.5l-11 11' }],
  camera: [
    { d: 'M4.5 8h3L9 5.5h6L16.5 8h3a1 1 0 0 1 1 1v9.5a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1Z' },
    { c: [12, 13.5, 3.5] },
  ],
  image: [
    { d: 'M4.5 5.5a1 1 0 0 1 1-1h13a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-13a1 1 0 0 1-1-1Z' },
    { d: 'M4.5 16l4.5-4.5 4 4 2.5-2.5 4 4' },
    { c: [15.5, 8.5, 1.5] },
  ],
  undo: [{ d: 'M9 7.5l-4 4 4 4 M5 11.5h9.5a4.5 4.5 0 0 1 0 9H12' }],
  today: [
    { d: 'M4.5 6.5a1 1 0 0 1 1-1h13a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1h-13a1 1 0 0 1-1-1Z' },
    { d: 'M4.5 10h15 M8.5 3.5v4 M15.5 3.5v4' },
    { c: [12, 14.75, 1.5], fill: true },
  ],
  grid: [{ d: 'M4.5 4.5h6v6h-6Z M13.5 4.5h6v6h-6Z M4.5 13.5h6v6h-6Z M13.5 13.5h6v6h-6Z' }],
  bell: [{ d: 'M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15Z M10 20.5a2 2 0 0 0 4 0' }],
  assistant: [
    { d: 'M12 20.5V11 M8 20.5h8' },
    { d: 'M12 13.5c0-3.6-2.5-6-6.5-6 0 3.6 2.5 6 6.5 6Z' },
    { d: 'M12 11c0-3.8 2.6-6.5 6.5-6.5 0 3.8-2.6 6.5-6.5 6.5Z' },
  ],
  location: [{ d: 'M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11Z' }, { c: [12, 10, 2.25] }],
  trash: [{ d: 'M4.5 7h15 M9.5 7V4.5h5V7 M6.5 7l1 13h9l1-13 M10.5 11v5.5 M13.5 11v5.5' }],
  edit: [{ d: 'M14.5 5.5l4 4L9 19H5v-4Z M12.5 7.5l4 4' }],
  refresh: [{ d: 'M19.5 12a7.5 7.5 0 1 1-2.2-5.3 M19.5 4.5v4h-4' }],
  info: [{ c: [12, 12, 8.5] }, { d: 'M12 11v5.5' }, { c: [12, 8, 0.9], fill: true }],
  alert: [{ d: 'M12 4l8.5 15h-17Z' }, { d: 'M12 10v4' }, { c: [12, 16.6, 0.9], fill: true }],
  heat: [
    { d: 'M8 14.5V5a2 2 0 0 1 4 0v9.5a3.5 3.5 0 1 1-4 0Z' },
    { d: 'M10 16.5v-6' },
    { d: 'M15.5 5.5c1 1 1 2 0 3s-1 2 0 3 M18.5 5.5c1 1 1 2 0 3s-1 2 0 3' },
  ],
  cold: [
    { d: 'M12 3.5v17 M4.64 7.75l14.72 8.5 M4.64 16.25l14.72-8.5' },
    { d: 'M9.75 5l2.25 2 2.25-2 M9.75 19l2.25-2 2.25 2' },
  ],
  more: [
    { c: [6, 12, 1.1], fill: true },
    { c: [12, 12, 1.1], fill: true },
    { c: [18, 12, 1.1], fill: true },
  ],
  pot: [
    { d: 'M5.5 12.5h13l-1.5 8h-10Z M4.5 12.5h15' },
    { d: 'M12 12.5V7 M12 9c0-2.5 1.8-4.5 4.5-4.5 0 2.5-1.8 4.5-4.5 4.5Z' },
  ],
} satisfies Record<string, Shape[]>;

export type IconName = keyof typeof ICONS;

export const iconNames = Object.keys(ICONS) as IconName[];

/** Weather icon keys used by the weather layer → icon. */
export type WeatherIconName = 'sun' | 'partly' | 'cloud' | 'fog' | 'drizzle' | 'rain' | 'storm' | 'snow';

export interface IconProps {
  name: IconName;
  /** Pixel size (square). Default 24. */
  size?: number;
  /** Stroke colour. Defaults to theme ink. */
  color?: string;
  /** Visual stroke width in px at the rendered size. Default 1.5. */
  strokeWidth?: number;
  /** When set the icon is announced as an image; otherwise it is decorative and hidden. */
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}

function IconImpl({ name, size = 24, color, strokeWidth = 1.5, accessibilityLabel, style }: IconProps) {
  const { colors } = useTheme();
  const stroke = color ?? colors.ink;
  const sw = (strokeWidth * 24) / size;
  const shapes: readonly Shape[] = ICONS[name];
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      style={style}
      accessible={!!accessibilityLabel}
      accessibilityLabel={accessibilityLabel}
      role={accessibilityLabel ? 'img' : undefined}
      importantForAccessibility={accessibilityLabel ? 'yes' : 'no-hide-descendants'}
      accessibilityElementsHidden={!accessibilityLabel}
      testID={`icon-${name}`}
    >
      {shapes.map((s, i) =>
        'd' in s ? (
          <Path
            key={i}
            d={s.d}
            stroke={stroke}
            strokeWidth={sw}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
        ) : (
          <Circle
            key={i}
            cx={s.c[0]}
            cy={s.c[1]}
            r={s.c[2]}
            stroke={s.fill ? 'none' : stroke}
            strokeWidth={sw}
            fill={s.fill ? stroke : 'none'}
          />
        ),
      )}
    </Svg>
  );
}

export const Icon = memo(IconImpl);
