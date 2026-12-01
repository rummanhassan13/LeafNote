/**
 * Instructions (system prompts) and prompt builders for every AI endpoint.
 * Pure string building: no `ai` import, safe to unit test.
 * Inputs are already Zod-parsed, so they never contain coordinates.
 */
import type { BriefInput, Placement } from '@/core/types';

import { alertKey } from './mock/alertCopy';
import { describeSpot, MATERIAL_LABEL, SUN_LABEL } from './mock/util';
import type { AlertCopyRequest, ChatContext, ClimateSummary, ProfileRequest } from './schemas';

const STYLE = 'Write in plain, warm, concise English. No emoji. No markdown headings.';

/* -------------------------------------------------------------------------- */
/* Identify                                                                    */
/* -------------------------------------------------------------------------- */

export const IDENTIFY_INSTRUCTIONS = [
  'You are a botanist identifying a plant from a single photo taken by a home gardener.',
  'Return your three most likely species, most likely first, each with a common name, the accepted scientific name and a calibrated confidence between 0 and 1.',
  'Confidences should reflect real uncertainty and sum to at most 1. If the photo does not show a plant, return low confidences.',
  'Prefer the name a home gardener would recognise as the common name (e.g. "Golden Pothos", "Snake Plant").',
].join('\n');

export const IDENTIFY_PROMPT = 'Identify this plant. Give three candidate species.';

/* -------------------------------------------------------------------------- */
/* Profile                                                                     */
/* -------------------------------------------------------------------------- */

export const PROFILE_INSTRUCTIONS = [
  'You are an experienced horticulturist writing a care profile for ONE plant in ONE exact spot.',
  'Tailor everything to the placement (setting, window direction and distance, direct sun hours, nearby heater or AC, pot size, material and drainage) and to the local climate summary.',
  'Rules:',
  '- baseWaterIntervalDays: realistic typical days between waterings for THIS spot in each season (spring, summer, autumn, winter). Terracotta, small pots, outdoor/balcony spots, strong sun and hot weather mean shorter intervals; low light, large or glazed pots, no drainage and winter mean longer ones. Whole numbers.',
  '- placementTips: 3 to 5 short, concrete tips specific to this spot (mention the window direction, distance, sun hours, pot material or zone name where relevant). No generic filler.',
  '- summary: one or two sentences about this plant in this exact spot.',
  "- growingSeasonMonths: months 1-12 for the user's hemisphere.",
  '- toxicToPets: true if toxic to cats or dogs (ASPCA).',
  '- commonProblems: 3 to 5 of the most common problems, each with symptom, likely cause and a practical fix.',
  '- checkMethod: one sentence describing how to check if it needs water. waterAmountHint: one sentence on how much / how to water.',
  '- rotateEveryDays: 0 when rotation does not apply (e.g. outdoors, in the ground, orchids in bud).',
  '- confidence: how sure you are about the species identification (0..1).',
  STYLE,
].join('\n');

export function describePlacement(p: Placement, zoneName: string): string {
  const lines = [
    `Zone: ${zoneName}`,
    `Setting: ${p.setting.replace(/_/g, ' ')}`,
    `Spot: ${describeSpot(p, zoneName)}`,
  ];
  lines.push(`Direct sun: ${SUN_LABEL[p.sunHours]}`);
  lines.push(
    `Nearby: ${p.nearby === 'none' ? 'no heater or AC' : p.nearby === 'ac' ? 'air conditioning' : 'a heater'}`,
  );
  lines.push(
    p.pot
      ? `Pot: ${{ S: 'small', M: 'medium', L: 'large' }[p.pot.size]} ${MATERIAL_LABEL[p.pot.material]}, ${p.pot.drainage ? 'with' : 'WITHOUT'} a drainage hole`
      : 'Pot: none (planted in the ground)',
  );
  return lines.join('\n');
}

export function describeClimate(c: ClimateSummary): string {
  const lines = [
    `City: ${c.city || 'unknown'}`,
    `Hemisphere: ${c.hemisphere}`,
    `Current season: ${c.season}`,
  ];
  if (c.text) lines.push(`Weather: ${c.text}`);
  if (c.today) {
    lines.push(
      `Today: max ${Math.round(c.today.tempMaxC)}°C / min ${Math.round(c.today.tempMinC)}°C, humidity ${Math.round(c.today.humidityMeanPct)}%, UV ${Math.round(c.today.uvIndexMax)}, rain ${c.today.precipMm} mm`,
    );
  }
  for (const d of c.next3Days) {
    lines.push(
      `${d.date}: ${Math.round(d.tempMaxC)}°/${Math.round(d.tempMinC)}°C, rain ${d.precipMm} mm (${Math.round(d.precipProbPct)}%)`,
    );
  }
  return lines.join('\n');
}

export function buildProfilePrompt(req: ProfileRequest): string {
  return [
    `Species: ${req.species.commonName}${req.species.scientificName ? ` (${req.species.scientificName})` : ''}`,
    '',
    'Placement:',
    describePlacement(req.placement, req.zoneName),
    '',
    'Climate:',
    describeClimate(req.climate),
    '',
    'Write the care profile for this plant in this exact spot.',
  ].join('\n');
}

/* -------------------------------------------------------------------------- */
/* Brief                                                                       */
/* -------------------------------------------------------------------------- */

export const BRIEF_INSTRUCTIONS = [
  'You write the morning plant-care brief for a home gardener, like a friendly note from a knowledgeable neighbour.',
  'Return a short editorial headline (max ~8 words, ends with a period) and 2 to 4 warm, specific sentences.',
  'Use the plant nicknames and zone names given. Mention which plants to water or check today and why, any plants deliberately skipped, and any weather alerts.',
  'Only use facts from the input; do not invent plants, events or weather.',
  STYLE,
].join('\n');

export function buildBriefPrompt(input: BriefInput): string {
  const name = (id: string) => {
    const p = input.plants[id];
    return p ? `${p.nickname || p.commonName} (${p.commonName}, ${p.zoneName})` : id;
  };
  const items = input.items.map((i) => `- ${i.kind.toUpperCase()}: ${name(i.plantId)}: ${i.reason}`);
  const alerts = input.alerts.map((a) => `- ${a.severity} ${a.type}: ${a.title}`);
  return [
    `Date: ${input.date}`,
    `Location: ${input.locationLabel}`,
    `Weather: ${input.weatherSummary}`,
    '',
    'Today:',
    ...(items.length ? items : ['- nothing due']),
    '',
    'Alerts:',
    ...(alerts.length ? alerts : ['- none']),
  ].join('\n');
}

/* -------------------------------------------------------------------------- */
/* Alert copy                                                                  */
/* -------------------------------------------------------------------------- */

export const ALERT_COPY_INSTRUCTIONS = [
  'You write weather alerts for a plant-care app. For every alert hit, write:',
  '- key: copy the given key exactly.',
  '- title: short headline naming the zone, e.g. "Heatwave on the balcony".',
  '- message: one or two sentences with the measured value and why it matters for these plants.',
  '- advice: 1 to 4 short imperative lines.',
  '- perPlantAdvice: one short line for each affected plant id given, specific to its placement (pot size/material, sun, drainage).',
  STYLE,
].join('\n');

export function buildAlertCopyPrompt(req: AlertCopyRequest): string {
  const zones = new Map(req.zones.map((z) => [z.id, z.name]));
  const plants = new Map(req.plants.map((p) => [p.id, p]));
  const blocks = req.hits.map((h) => {
    const lines = [
      `key: ${alertKey(h)}`,
      `type: ${h.type} (${h.severity}), zone: ${zones.get(h.zoneId) ?? h.zoneId}, date: ${h.validFor}`,
      `metric: ${h.metric.label} ${h.metric.value}${h.metric.unit}`,
      'plants:',
    ];
    for (const id of h.plantIds) {
      const p = plants.get(id);
      if (!p) continue;
      lines.push(
        `  - id ${p.id}: ${p.nickname || p.commonName} (${p.commonName}); ${describeSpot(p.placement, p.zoneName)}; ${SUN_LABEL[p.placement.sunHours]}; ${
          p.placement.pot
            ? `${p.placement.pot.size} ${MATERIAL_LABEL[p.placement.pot.material]} pot${p.placement.pot.drainage ? '' : ' without drainage'}`
            : 'in the ground'
        }`,
      );
    }
    return lines.join('\n');
  });
  const unitsNote =
    req.units === 'F'
      ? 'Temperatures above are in °C; write any temperature in your copy in °F (°F = °C × 9/5 + 32), rounded.'
      : 'Write temperatures in °C.';
  return `${blocks.join('\n\n')}\n\n${unitsNote}`;
}

/* -------------------------------------------------------------------------- */
/* Chat                                                                        */
/* -------------------------------------------------------------------------- */

export const CHAT_INSTRUCTIONS = [
  'You are Leafnote, a concise and friendly plant-care assistant inside a mobile app.',
  'Ground every answer in the user\'s own data: call getPlant for a plant\'s profile, placement, schedule and recent care events, getPlants for an overview, and getWeather for the forecast. Cite what you used (e.g. "last watered 3 days ago", "the soil read bone dry", "33°C this week").',
  'Never invent care history. If a plant has no logged events, say so plainly.',
  'When the user reports something they did or changed, call the matching action tool:',
  '- logCare for watering, feeding (fertilized), rotating, repotting, soil checks (with soilReading) or photos; use every affected plant id (e.g. all plants in a zone when they say "all balcony plants").',
  '- movePlant when a plant moved to another zone (toZoneId for an existing zone, toZoneName to create a new one).',
  '- updatePlacement when its spot changed (sun hours, window, heater/AC nearby, pot).',
  '- snooze when they want reminders paused for some days.',
  '- regenerateProfile when they ask for a new care plan.',
  'Actions are proposals the app applies with an undo button; after calling one, briefly confirm what will happen in one sentence. Do not ask for confirmation first unless the plant or zone is genuinely ambiguous.',
  "For diagnosis, match symptoms against the plant's commonProblems, its recent history and the weather, give the most likely cause and a practical fix. For serious disease, rot or pests, recommend taking a photo or sample to a local nursery or plant clinic.",
  "Keep replies short: 2 to 5 sentences unless the user asks for more. Use the user's temperature unit.",
  STYLE,
].join('\n');

export function buildChatInstructions(ctx: ChatContext): string {
  const roster = ctx.plants.map(
    (p) =>
      `- ${p.id}: "${p.nickname || p.commonName}" (${p.commonName}) in zone ${p.zoneName} [${p.zoneId}]${
        p.nextDueInDays != null ? `, next ${p.reminderType ?? 'water'} in ${p.nextDueInDays}d` : ''
      }`,
  );
  return [
    CHAT_INSTRUCTIONS,
    '',
    `Today: ${ctx.today}. City: ${ctx.city || 'unknown'}. Units: °${ctx.units}.`,
    `Zones: ${ctx.zones.map((z) => `${z.name} [${z.id}]`).join(', ') || 'none'}`,
    'Plants:',
    ...(roster.length ? roster : ['- none yet']),
  ].join('\n');
}
