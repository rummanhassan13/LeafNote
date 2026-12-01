import { addDaysToDate } from '../dates';
import { isOutdoorish, isRainExposed } from '../placement';
import { type EngineProfile, fallbackProfileValues, latestProfiles } from '../profile';
import type {
  AlertHit,
  AlertSeverity,
  AlertType,
  Id,
  Plant,
  PlantProfile,
  WeatherDay,
  WeatherSnapshot,
  Zone,
} from '../types';

export const HEAT_MIN_C = 35;
export const HEAT_OVER_IDEAL_C = 5;
export const HEAVY_RAIN_MM = 10;
export const STRONG_WIND_KMH = 50;
export const COLD_GLASS_C = 3;
/** A night this cold always counts as a cold snap for open-air plants below their ideal minimum. */
export const COLD_ABSOLUTE_C = 5;
/** Otherwise the low must drop this far below the previous nights' average to be a "snap". */
export const COLD_DROP_C = 3;
export const DRY_AIR_PCT = 30;
export const DRY_AIR_NEAR_SOURCE_PCT = 40;
export const HIGH_UV = 8;

export const ALERT_TYPES: AlertType[] = [
  'heatwave',
  'cold_snap',
  'strong_wind',
  'heavy_rain',
  'dry_air',
  'high_uv',
];

const SEVERITY_RANK: Record<AlertSeverity, number> = { info: 0, warning: 1, severe: 2 };

export function severityRank(severity: AlertSeverity): number {
  return SEVERITY_RANK[severity];
}

interface PlantHit {
  severity: AlertSeverity;
  metric: AlertHit['metric'];
}

/** Evaluates one rule for one plant on one day. Null when it doesn't trigger. */
export function evaluateRule(
  type: AlertType,
  plant: Plant,
  profile: EngineProfile,
  day: WeatherDay,
  /** Mean low of the 3 nights before `day`, when known. */
  baselineMinC: number | null = null,
): PlantHit | null {
  const { setting, window, nearby } = plant.placement;
  const open = isOutdoorish(setting);

  switch (type) {
    case 'heatwave': {
      const threshold = Math.max(HEAT_MIN_C, profile.idealTempC.max + HEAT_OVER_IDEAL_C);
      if (!open || day.tempMaxC < threshold) return null;
      return {
        severity: day.tempMaxC >= threshold + 4 ? 'severe' : 'warning',
        metric: { label: 'High', value: day.tempMaxC, unit: '°C' },
      };
    }
    case 'heavy_rain':
      // Only plants the rain actually reaches; covered balconies get wind/heat/cold instead.
      if (!isRainExposed(setting) || day.precipMm < HEAVY_RAIN_MM) return null;
      return {
        severity: day.precipMm >= 25 ? 'severe' : 'warning',
        metric: { label: 'Rain', value: day.precipMm, unit: 'mm' },
      };
    case 'strong_wind':
      if (!open || day.windGustMaxKmh < STRONG_WIND_KMH) return null;
      return {
        severity: day.windGustMaxKmh >= 75 ? 'severe' : 'warning',
        metric: { label: 'Gusts', value: day.windGustMaxKmh, unit: 'km/h' },
      };
    case 'cold_snap': {
      const metric = { label: 'Low', value: day.tempMinC, unit: '°C' };
      if (open) {
        if (day.tempMinC > profile.idealTempC.min) return null;
        // Chronic coolness isn't a snap: need a genuinely cold night or a sharp drop.
        const isDrop = baselineMinC !== null && day.tempMinC <= baselineMinC - COLD_DROP_C;
        if (day.tempMinC > COLD_ABSOLUTE_C && !isDrop) return null;
        return { severity: day.tempMinC <= 0 ? 'severe' : 'warning', metric };
      }
      const nearGlass =
        setting === 'indoor_window' &&
        !!window &&
        (window.distance === 'sill' || window.distance === 'within_1m');
      if (!nearGlass || day.tempMinC > COLD_GLASS_C) return null;
      return { severity: 'warning', metric };
    }
    case 'dry_air': {
      const threshold = nearby === 'heater' || nearby === 'ac' ? DRY_AIR_NEAR_SOURCE_PCT : DRY_AIR_PCT;
      if (profile.humidityNeed !== 'high' || day.humidityMeanPct >= threshold) return null;
      return {
        severity: day.humidityMeanPct < 20 ? 'warning' : 'info',
        metric: { label: 'Humidity', value: day.humidityMeanPct, unit: '%' },
      };
    }
    case 'high_uv':
      if (!open || profile.lightNeed === 'full_sun' || day.uvIndexMax < HIGH_UV) return null;
      return {
        severity: day.uvIndexMax >= 11 ? 'warning' : 'info',
        metric: { label: 'UV', value: day.uvIndexMax, unit: '' },
      };
  }
}

export interface EvaluateAlertsInput {
  plants: Plant[];
  profiles: PlantProfile[];
  /** Kept for callers; hits are grouped by each plant's `zoneId`. */
  zones: Zone[];
  weather: WeatherSnapshot | null;
  windowDays?: number;
}

/**
 * Runs every rule over today..today+windowDays-1 for active plants.
 * At most one hit per type per zone: the first day that triggers, with the
 * union of plants affected that day.
 */
export function evaluateAlerts(input: EvaluateAlertsInput): AlertHit[] {
  const { weather, windowDays = 3 } = input;
  if (!weather) return [];

  const last = addDaysToDate(weather.today, windowDays - 1);
  const days = weather.daily.filter((d) => d.date >= weather.today && d.date <= last);
  const profiles = latestProfiles(input.profiles);
  const fallback = fallbackProfileValues();

  const byZone = new Map<Id, Plant[]>();
  for (const plant of input.plants) {
    if (plant.status !== 'active') continue;
    const list = byZone.get(plant.zoneId) ?? [];
    list.push(plant);
    byZone.set(plant.zoneId, list);
  }

  const hits: AlertHit[] = [];
  for (const [zoneId, plants] of byZone) {
    for (const type of ALERT_TYPES) {
      for (const day of days) {
        const baseline = baselineMin(weather.daily, day.date);
        const affected = plants
          .map((plant) => ({
            plant,
            hit: evaluateRule(type, plant, profiles[plant.id] ?? fallback, day, baseline),
          }))
          .filter((x): x is { plant: Plant; hit: PlantHit } => x.hit !== null);
        if (affected.length === 0) continue;
        const severity = affected
          .map((x) => x.hit.severity)
          .reduce((a, b) => (severityRank(b) > severityRank(a) ? b : a));
        hits.push({
          type,
          severity,
          zoneId,
          plantIds: affected.map((x) => x.plant.id),
          validFor: day.date,
          metric: affected[0].hit.metric,
        });
        break;
      }
    }
  }

  return hits.sort(
    (a, b) =>
      a.validFor.localeCompare(b.validFor) || ALERT_TYPES.indexOf(a.type) - ALERT_TYPES.indexOf(b.type),
  );
}

/** Mean low of the 3 days before `date` (null when fewer than 2 are known). */
export function baselineMin(daily: WeatherDay[], date: string): number | null {
  const prior = daily.filter((d) => d.date < date).slice(-3);
  if (prior.length < 2) return null;
  return prior.reduce((sum, d) => sum + d.tempMinC, 0) / prior.length;
}
