import type { Setting } from './types';

/** Open-air settings exposed to sun, rain and wind. */
export function isOutdoorish(setting: Setting): boolean {
  return setting === 'outdoor_ground' || setting === 'outdoor_pot' || setting === 'balcony';
}

/** Plants that actually get rained on. */
export function isRainExposed(setting: Setting): boolean {
  return setting === 'outdoor_ground' || setting === 'outdoor_pot';
}

/** How strongly outdoor evaporation (ET0) reaches the plant. */
export const EXPOSURE: Record<Setting, number> = {
  outdoor_ground: 1.0,
  outdoor_pot: 1.0,
  balcony: 0.6,
  indoor_window: 0.2,
  indoor: 0.1,
};

/** "on the balcony", "in the garden", ... used in explanations. */
export function settingPhrase(setting: Setting): string {
  switch (setting) {
    case 'balcony':
      return 'on the balcony';
    case 'outdoor_ground':
      return 'in the garden';
    case 'outdoor_pot':
      return 'outside';
    case 'indoor_window':
      return 'by the window';
    case 'indoor':
      return 'indoors';
  }
}
