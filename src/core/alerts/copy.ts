import { onDay, relativeDay } from '../dates';
import { isOutdoorish } from '../placement';
import type { AlertHit, AlertType, Id, ISODate, Plant, TemperatureUnit, Zone } from '../types';
import { formatTemp } from '../units';
import { capitalize, joinNames } from '../util';

export interface AlertCopy {
  title: string;
  message: string;
  advice: string[];
  perPlantAdvice: Record<Id, string>;
}

export interface AlertCopyContext {
  plantsById: Record<Id, Plant>;
  zonesById: Record<Id, Zone>;
  today: ISODate;
  /** Display unit for temperatures in the copy. Defaults to °C. */
  units?: TemperatureUnit;
}

export const ALERT_LABEL: Record<AlertType, string> = {
  heatwave: 'Heatwave',
  heavy_rain: 'Heavy rain',
  strong_wind: 'Strong wind',
  cold_snap: 'Cold snap',
  dry_air: 'Dry air',
  high_uv: 'High UV',
};

const ON_SURFACE = /balcon|terrace|patio|deck|roof|porch|sill|ledge|step/i;

/** "on the balcony", "in the garden", "in Mia's room". */
export function zonePhrase(zone: Zone | undefined, fallback: string): string {
  if (!zone || !zone.name.trim()) return fallback;
  const name = zone.name.trim();
  const plain = !/^the\s/i.test(name) && !name.includes("'") && name.slice(1) === name.slice(1).toLowerCase();
  const prep = ON_SURFACE.test(name) ? 'on' : 'in';
  return plain ? `${prep} the ${name.toLowerCase()}` : `${prep} ${name}`;
}

/** Short theme advice per alert type (imperative, no emoji). */
export function alertAdvice(type: AlertType, indoorGlass = false): string[] {
  switch (type) {
    case 'heatwave':
      return ['Water early in the morning', 'Give them afternoon shade', 'Hold off on fertilising'];
    case 'heavy_rain':
      return ['Skip watering', 'Empty saucers after the rain', 'Check pots drain freely'];
    case 'strong_wind':
      return ['Move light pots somewhere sheltered', 'Stake tall plants'];
    case 'cold_snap':
      return indoorGlass
        ? ['Move plants away from the glass tonight', 'Close curtains behind them, not in front']
        : ['Bring tropicals inside', 'Move pots away from cold glass', 'Cover outdoor plants overnight'];
    case 'dry_air':
      return ['Mist the leaves in the morning', 'Group plants together to share humidity'];
    case 'high_uv':
      return ['Shade the leaves around midday', 'Water at the roots, not over the leaves'];
  }
}

function perPlantLine(type: AlertType, plant: Plant): string {
  const n = plant.nickname;
  const { setting, pot } = plant.placement;
  switch (type) {
    case 'heatwave':
      return `Water ${n} early and give it some afternoon shade.`;
    case 'heavy_rain':
      return pot ? `Skip watering ${n} and empty its saucer.` : `Skip watering ${n}.`;
    case 'strong_wind':
      return pot ? `Move ${n} somewhere sheltered.` : `Stake ${n} if it's tall.`;
    case 'cold_snap':
      if (!isOutdoorish(setting)) return `Move ${n} away from the glass tonight.`;
      return pot ? `Bring ${n} inside overnight.` : `Cover ${n} overnight.`;
    case 'dry_air':
      return `Mist ${n} or group it with other plants.`;
    case 'high_uv':
      return `Give ${n} some shade at midday.`;
  }
}

/** Deterministic, human alert copy (no AI). */
export function templateAlertCopy(hit: AlertHit, ctx: AlertCopyContext): AlertCopy {
  const plants = hit.plantIds.map((id) => ctx.plantsById[id]).filter((p): p is Plant => !!p);
  const allIndoor = plants.length > 0 && plants.every((p) => !isOutdoorish(p.placement.setting));
  const place = zonePhrase(ctx.zonesById[hit.zoneId], allIndoor ? 'indoors' : 'outside');
  const rel = relativeDay(hit.validFor, ctx.today);
  const when = onDay(hit.validFor, ctx.today);
  const title =
    rel === 'today' ? `${ALERT_LABEL[hit.type]} ${place}` : `${ALERT_LABEL[hit.type]} ${rel} ${place}`;

  const v = hit.metric.value;
  const temp = formatTemp(v, ctx.units);
  let lead: string;
  switch (hit.type) {
    case 'heatwave':
      lead = `${temp} ${when}.`;
      break;
    case 'heavy_rain':
      lead = `${Math.round(v)} mm of rain expected ${when}.`;
      break;
    case 'strong_wind':
      lead = `Gusts up to ${Math.round(v)} km/h ${when}.`;
      break;
    case 'cold_snap':
      lead = allIndoor
        ? `Down to ${temp} outside ${when}, colder still near the glass.`
        : `Down to ${temp} ${when}.`;
      break;
    case 'dry_air':
      lead = `Humidity drops to ${Math.round(v)}% ${when}.`;
      break;
    case 'high_uv':
      lead = `UV index ${Math.round(v)} ${when}.`;
      break;
  }

  const names = joinNames(plants.map((p) => p.nickname));
  const many = plants.length > 1;
  const tail: Record<AlertType, string> = {
    heatwave: `${names} will feel it most.`,
    heavy_rain: `${names} could get waterlogged.`,
    strong_wind: `${names} ${many ? 'are' : 'is'} most exposed.`,
    cold_snap: `${names} won't like it.`,
    dry_air: `${names} will miss the humidity.`,
    high_uv: `${names} could scorch in the midday sun.`,
  };
  const message = plants.length > 0 ? `${lead} ${tail[hit.type]}` : lead;

  const perPlantAdvice: Record<Id, string> = {};
  for (const p of plants) perPlantAdvice[p.id] = perPlantLine(hit.type, p);

  return { title: capitalize(title), message, advice: alertAdvice(hit.type, allIndoor), perPlantAdvice };
}
