import type { AlertHit, AlertType } from '@/core/types';

import type { AlertCopyItem, AlertCopyRequest, AlertPlantRef } from '../schemas';

export function alertKey(hit: Pick<AlertHit, 'type' | 'zoneId' | 'validFor'>): string {
  return `${hit.type}:${hit.zoneId}:${hit.validFor}`;
}

interface Template {
  title: (zone: string) => string;
  message: (zone: string, metric: string) => string;
  advice: string[];
  perPlant: (p: AlertPlantRef) => string;
}

const exposed = (p: AlertPlantRef) =>
  p.placement.setting === 'balcony' ||
  p.placement.setting === 'outdoor_pot' ||
  p.placement.setting === 'outdoor_ground';
const smallOrFastPot = (p: AlertPlantRef) =>
  p.placement.pot != null &&
  (p.placement.pot.size === 'S' ||
    p.placement.pot.material === 'terracotta' ||
    p.placement.pot.material === 'grow_bag');
const name = (p: AlertPlantRef) => p.nickname || p.commonName;

/** "on the balcony" / "in the bedroom" — common names lowercased mid-sentence, proper names kept. */
export function at(zone: string): string {
  const name = zone.trim();
  const prep = /\b(balcony|terrace|patio|roof|rooftop|deck|porch|veranda|windowsill|sill)\b/i.test(name)
    ? 'on'
    : 'in';
  if (/^the\s/i.test(name)) return `${prep} ${name.charAt(0).toLowerCase()}${name.slice(1)}`;
  return `${prep} the ${spotName(name)}`;
}

/** Lowercase a zone name for use mid-sentence unless it looks like a proper name ("Grandma's room", "Kitchen B"). */
export function spotName(zone: string): string {
  const name = zone.trim();
  const plain = !name.includes("'") && !name.includes('’') && name.slice(1) === name.slice(1).toLowerCase();
  return plain ? name.toLowerCase() : name;
}

const TEMPLATES: Record<AlertType, Template> = {
  heatwave: {
    title: (z) => `Heatwave ${at(z)}`,
    message: (z, m) => `${m} expected. Pots ${at(z)} will dry out much faster than usual.`,
    advice: [
      'Water early in the morning',
      'Move small pots into afternoon shade',
      'Check the soil again this evening',
    ],
    perPlant: (p) =>
      smallOrFastPot(p)
        ? `${name(p)} is in a small or porous pot; check it morning and evening.`
        : p.placement.sunHours === '6_plus'
          ? `${name(p)} gets full sun; give it afternoon shade if you can.`
          : `Check ${name(p)} first thing; water if the top few cm are dry.`,
  },
  heavy_rain: {
    title: (z) => `Heavy rain ${at(z)}`,
    message: (z, m) => `${m} forecast. Outdoor pots will get a soaking, so hold off on watering.`,
    advice: [
      'Skip watering outdoor pots today',
      'Empty saucers after the rain',
      'Tilt pots without drainage holes',
    ],
    perPlant: (p) =>
      p.placement.pot && !p.placement.pot.drainage
        ? `${name(p)} has no drainage hole; shelter it or tip out the water after the rain.`
        : `${name(p)} will get a natural drink; skip watering it today.`,
  },
  strong_wind: {
    title: (z) => `Strong wind ${at(z)}`,
    message: (z, m) => `${m} expected. Tall or top-heavy pots can tip over and leaves can tear.`,
    advice: [
      'Move light pots against a wall',
      'Stake or tie tall plants',
      'Check the soil afterwards; wind dries pots fast',
    ],
    perPlant: (p) =>
      p.placement.pot?.size === 'S'
        ? `${name(p)} is in a small pot; tuck it somewhere sheltered.`
        : `Secure ${name(p)} or move it out of the gusts.`,
  },
  cold_snap: {
    title: (z) => `Cold snap ${at(z)}`,
    message: (z, m) => `${m} expected. Tender plants can be damaged by the cold tonight.`,
    advice: [
      'Bring tender plants indoors overnight',
      'Hold off on watering cold soil',
      'Cover outdoor plants with fleece',
    ],
    perPlant: (p) =>
      exposed(p)
        ? `Bring ${name(p)} inside or cover it before evening.`
        : `Keep ${name(p)} away from cold windows tonight.`,
  },
  dry_air: {
    title: (z) => `Dry air ${at(z)}`,
    message: (z, m) => `${m}. Leaf edges can crisp and pots dry out faster.`,
    advice: [
      'Group plants together',
      'Use a pebble tray for humidity lovers',
      'Keep plants away from heaters',
    ],
    perPlant: (p) =>
      p.placement.nearby === 'heater'
        ? `${name(p)} sits near a heater; move it at least a metre away.`
        : `Check ${name(p)}'s soil a day earlier than usual.`,
  },
  high_uv: {
    title: (z) => `Strong sun ${at(z)}`,
    message: (z, m) => `${m}. Leaves in direct midday sun can scorch.`,
    advice: ['Give shade from late morning to mid-afternoon', 'Water in the morning, not at midday'],
    perPlant: (p) =>
      p.placement.sunHours === '6_plus' || p.placement.window?.distance === 'sill'
        ? `${name(p)} sits in direct sun; pull it back or add shade at midday.`
        : `${name(p)} should be fine where it is; keep an eye on the leaves.`,
  },
};

function metricText(hit: AlertHit): string {
  const v = Number.isInteger(hit.metric.value) ? hit.metric.value : Math.round(hit.metric.value * 10) / 10;
  return `${hit.metric.label} ${v}${hit.metric.unit}`;
}

/** Template copywriter for weather alerts. One item per hit, keyed `type:zoneId:validFor`. */
export function mockAlertCopy(req: AlertCopyRequest): AlertCopyItem[] {
  const zones = new Map(req.zones.map((z) => [z.id, z.name]));
  const plants = new Map(req.plants.map((p) => [p.id, p]));
  return req.hits.map((hit) => {
    const t = TEMPLATES[hit.type];
    const zone = zones.get(hit.zoneId) ?? 'garden';
    const perPlantAdvice: Record<string, string> = {};
    for (const id of hit.plantIds) {
      const p = plants.get(id);
      if (p) perPlantAdvice[id] = t.perPlant(p);
    }
    const advice = hit.severity === 'severe' ? t.advice.slice(0, 4) : t.advice.slice(0, 3);
    return {
      key: alertKey(hit),
      title: t.title(zone).slice(0, 80),
      message: t.message(zone, metricText(hit)).slice(0, 300),
      advice,
      perPlantAdvice,
    };
  });
}
