/**
 * Rule-based offline assistant. Reads the ChatContext the client sends and
 * emits the same NDJSON event stream as the real model (text → action → done).
 * Pure TS, no `ai` import: runs on the server and the client.
 */
import type { CommonProblem, Placement, ProposedAction, SoilReading } from '@/core/types';

import type { ChatContext, ChatEvent, ChatPlant, ChatRequest } from '../schemas';
import { at } from './alertCopy';
import { containsPhrase, findSpecies, normalizeText } from './species';
import {
  agoText,
  chunkText,
  daysBetween,
  article,
  directionLabel,
  formatTemp,
  joinList,
  MATERIAL_LABEL,
  stableHash,
  SUN_LABEL,
  titleCase,
} from './util';

export interface ProposedReceipt {
  action: ProposedAction;
  summary: string;
}

export interface MockChatResult {
  text: string;
  actions: ProposedReceipt[];
  /** Read tools the engine "used" (mirrors the real model's tool events). */
  tools: string[];
}

type Zone = ChatContext['zones'][number];
type LogType = Extract<ProposedAction, { kind: 'logCare' }>['eventType'];

/* -------------------------------------------------------------------------- */
/* Text helpers                                                                */
/* -------------------------------------------------------------------------- */

const GENERIC_WORDS = new Set(['plant', 'plants', 'tree', 'the', 'my', 'a', 'unknown', 'houseplant']);

/** Normalized text plus a singularized variant so "basils"/"roses" match too. */
function variants(text: string): string[] {
  const n = normalizeText(text);
  const singular = n
    .split(' ')
    .map((w) => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w))
    .join(' ');
  return singular === n ? [n] : [n, singular];
}

function mentions(text: string, phrase: string): boolean {
  if (!phrase || GENERIC_WORDS.has(normalizeText(phrase))) return false;
  return variants(text).some((v) => containsPhrase(v, phrase));
}

export function displayName(p: Pick<ChatPlant, 'nickname' | 'commonName'>): string {
  return p.nickname?.trim() || p.commonName;
}

function plantNames(p: ChatPlant): { phrase: string; strong: boolean }[] {
  const names: { phrase: string; strong: boolean }[] = [];
  if (p.nickname) names.push({ phrase: p.nickname, strong: true });
  names.push({ phrase: p.commonName, strong: false });
  const genus = p.scientificName.split(/\s+/)[0];
  if (genus && genus.length > 3) names.push({ phrase: genus, strong: false });
  const last = p.commonName.split(/[\s-]+/).pop();
  if (last && last.length > 2) names.push({ phrase: last, strong: false });
  const sp = findSpecies(p.scientificName) ?? findSpecies(p.commonName);
  if (sp) for (const a of sp.aliases) names.push({ phrase: a, strong: false });
  return names;
}

interface PlantMatch {
  plant: ChatPlant;
  strong: boolean;
}

function matchPlants(text: string, plants: ChatPlant[]): PlantMatch[] {
  const out: PlantMatch[] = [];
  for (const plant of plants) {
    const hits = plantNames(plant).filter((n) => mentions(text, n.phrase));
    if (hits.length) out.push({ plant, strong: hits.some((h) => h.strong) });
  }
  // A nickname hit beats species-name hits for the same species ("Monty" vs. the other monstera).
  if (out.some((m) => m.strong)) {
    const strongSpecies = new Set(out.filter((m) => m.strong).map((m) => normalizeText(m.plant.commonName)));
    return out.filter((m) => m.strong || !strongSpecies.has(normalizeText(m.plant.commonName)));
  }
  return out;
}

function matchZone(text: string, zones: Zone[]): Zone | null {
  const hits = zones.filter((z) => mentions(text, z.name)).sort((a, b) => b.name.length - a.name.length);
  return hits[0] ?? null;
}

const ALL_WORDS = /\b(all|every|everything|everyone|each)\b/;
const PLURAL_HINT = /\b(all|both|every|each|them|they|those|these)\b/;

function isQuestion(raw: string): boolean {
  const t = raw.trim().toLowerCase();
  return (
    t.endsWith('?') ||
    /^(why|what|whats|what's|how|which|when|where|should|could|can|is|are|do|does|did|will|would)\b/.test(t)
  );
}

const NUMBER_WORDS: Record<string, number> = {
  a: 1,
  an: 1,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  couple: 2,
  few: 3,
};

function parseDays(n: string): number {
  const digits = n.match(/\b(\d{1,2})\s*(day|days|d)\b/);
  if (digits) return Math.max(1, Math.min(30, Number(digits[1])));
  if (/\b(a|one) week\b|\bweek\b/.test(n)) return 7;
  const words = n.match(/\b(a|an|one|two|three|four|five|six|seven|couple|few)\s+(?:of\s+)?(day|days)\b/);
  if (words) return NUMBER_WORDS[words[1]];
  if (/\btomorrow\b/.test(n)) return 1;
  return 1;
}

/* -------------------------------------------------------------------------- */
/* Target resolution                                                           */
/* -------------------------------------------------------------------------- */

interface Targets {
  plants: ChatPlant[];
  scope: 'named' | 'zone' | 'all' | 'none' | 'ambiguous';
  zone: Zone | null;
  ambiguous?: ChatPlant[];
}

/** Plants mentioned in an earlier message, for "it"/"them" follow-ups. */
function fromHistory(req: ChatRequest): ChatPlant[] {
  for (let i = req.messages.length - 2; i >= 0; i--) {
    const m = matchPlants(req.messages[i].content, req.context.plants);
    if (m.length) return m.map((x) => x.plant);
  }
  return [];
}

function resolveTargets(text: string, req: ChatRequest): Targets {
  const ctx = req.context;
  const n = normalizeText(text);
  const zone = matchZone(text, ctx.zones);
  let named = matchPlants(text, ctx.plants);
  if (zone && named.length > 1) {
    const inZone = named.filter((m) => m.plant.zoneId === zone.id);
    if (inZone.length) named = inZone;
  }
  if (named.length) {
    const plants = named.map((m) => m.plant);
    // Same species matched by name only, and the user did not say "all"/"both" → ask.
    const bySpecies = new Map<string, ChatPlant[]>();
    for (const m of named) {
      if (m.strong) continue;
      const k = normalizeText(m.plant.commonName);
      bySpecies.set(k, [...(bySpecies.get(k) ?? []), m.plant]);
    }
    const dupes = [...bySpecies.values()].find((g) => g.length > 1);
    const pluralName = dupes && containsPhrase(n, `${normalizeText(dupes[0].commonName)}s`);
    if (dupes && !PLURAL_HINT.test(n) && !pluralName) {
      return { plants: [], scope: 'ambiguous', zone, ambiguous: dupes };
    }
    return { plants, scope: 'named', zone };
  }
  if (zone) {
    return { plants: ctx.plants.filter((p) => p.zoneId === zone.id), scope: 'zone', zone };
  }
  if (ALL_WORDS.test(n)) return { plants: [...ctx.plants], scope: 'all', zone: null };
  if (/\b(it|them|her|him|they|those|these)\b/.test(n)) {
    const prev = fromHistory(req);
    if (prev.length) return { plants: prev, scope: 'named', zone: null };
  }
  if (ctx.plants.length === 1) return { plants: [...ctx.plants], scope: 'named', zone: null };
  return { plants: [], scope: 'none', zone };
}

function groupLabel(t: Targets): string {
  if (t.scope === 'zone' && t.zone) {
    return t.plants.length === 1 ? displayName(t.plants[0]) : `${t.plants.length} ${t.zone.name} plants`;
  }
  if (t.scope === 'all')
    return t.plants.length === 1 ? displayName(t.plants[0]) : `all ${t.plants.length} plants`;
  return joinList(t.plants.map(displayName));
}

function whichPlant(t: Targets, ctx: ChatContext, verb: string): string {
  if (t.scope === 'ambiguous' && t.ambiguous) {
    const opts = t.ambiguous.map((p) => `${displayName(p)} ${at(p.zoneName)}`);
    return `You have more than one ${t.ambiguous[0].commonName}. Which one did you ${verb}: ${joinList(opts, 'or')}?`;
  }
  if (ctx.plants.length === 0)
    return "You haven't added any plants yet. Add one from the Plants tab and I can help.";
  const sample = ctx.plants.slice(0, 4).map(displayName);
  return `Which plant did you ${verb}? For example: ${joinList(sample, 'or')}.`;
}

/* -------------------------------------------------------------------------- */
/* Placement extraction                                                        */
/* -------------------------------------------------------------------------- */

interface PlacementPatch {
  patch: Partial<Placement>;
  labels: string[];
}

function extractPlacement(n: string, plant: ChatPlant | null): PlacementPatch {
  const patch: Partial<Placement> = {};
  const labels: string[] = [];

  if (
    /\baway from (the |my )?(heater|radiator|heating|fireplace|stove|ac|air ?con\w*|vent|air conditioner)\b/.test(
      n,
    )
  ) {
    patch.nearby = 'none';
    labels.push(
      /heater|radiator|heating|fireplace|stove/.test(n) ? 'away from the heater' : 'away from the AC',
    );
  } else if (
    /\b(next to|near|by|beside|close to|above|over) (the |a |my )?(heater|radiator|heating|fireplace)\b/.test(
      n,
    )
  ) {
    patch.nearby = 'heater';
    labels.push('near a heater');
  } else if (
    /\b(next to|near|by|beside|close to|under) (the |a |my )?(ac|air ?con\w*|vent|air conditioner)\b/.test(n)
  ) {
    patch.nearby = 'ac';
    labels.push('near the AC');
  }

  const hours = n.match(
    /\b(\d{1,2})\s*(?:or more |plus )?(?:hours?|hrs?|h)\s*(?:a day\s*)?(?:of\s*)?(?:direct\s*)?(?:sun|sunlight|sunshine)\b/,
  );
  if (hours) {
    const h = Number(hours[1]);
    patch.sunHours = h >= 6 ? '6_plus' : h >= 3 ? '3_6' : h >= 1 ? '1_3' : 'none';
  } else if (/\b(full sun|all day sun|sun all day)\b/.test(n)) {
    patch.sunHours = '6_plus';
  } else if (/\b(no (direct )?sun|full shade|in the shade|shady|no light|dark corner)\b/.test(n)) {
    patch.sunHours = 'none';
  } else if (/\b(morning sun|a bit of sun|some sun|little sun)\b/.test(n)) {
    patch.sunHours = '1_3';
  }
  if (patch.sunHours) labels.push(SUN_LABEL[patch.sunHours]);

  const dir = n.match(/\b(north|south|east|west)\s*facing\b|\bfacing (north|south|east|west)\b/);
  const sill = /\b(windowsill|window sill|on the sill)\b/.test(n);
  if (dir || sill) {
    const d = (dir?.[1] ?? dir?.[2] ?? '').charAt(0).toUpperCase() as 'N' | 'E' | 'S' | 'W' | '';
    const prev = plant?.placement.window ?? null;
    patch.window = {
      direction: d || prev?.direction || 'unsure',
      distance: sill ? 'sill' : (prev?.distance ?? 'within_1m'),
    };
    patch.setting = 'indoor_window';
    labels.push(
      `${patch.window.distance === 'sill' ? 'on the sill of ' : 'near '}${
        patch.window.direction !== 'unsure'
          ? `${article(directionLabel(patch.window.direction))} ${directionLabel(patch.window.direction)}`
          : 'a'
      } window`,
    );
  }

  const mat = n.match(/\b(terracotta|clay|plastic|ceramic|glazed|grow bag|fabric)\b(?:\s+pot)?/);
  if (mat && /\bpot|potted|repotted|bag\b/.test(n)) {
    const material =
      mat[1] === 'clay' || mat[1] === 'terracotta'
        ? 'terracotta'
        : mat[1] === 'plastic'
          ? 'plastic'
          : mat[1] === 'grow bag' || mat[1] === 'fabric'
            ? 'grow_bag'
            : 'ceramic';
    const base = plant?.placement.pot ?? { size: 'M' as const, material, drainage: true };
    let size = base.size;
    if (/\b(bigger|larger|large)\b/.test(n)) size = 'L';
    else if (/\b(smaller|small)\b/.test(n)) size = 'S';
    patch.pot = { ...base, material, size };
    labels.push(`${MATERIAL_LABEL[material]} pot`);
  }
  return { patch, labels };
}

/* -------------------------------------------------------------------------- */
/* Intents                                                                     */
/* -------------------------------------------------------------------------- */

const LOG_VERBS: { type: LogType; re: RegExp; noun: string }[] = [
  {
    type: 'watered',
    re: /\b(watered|gave (?:it|them|\w+) (?:a )?(?:drink|water)|soaked|bottom watered)\b/,
    noun: 'watering',
  },
  {
    type: 'fertilized',
    re: /\b(fed|fertili[sz]ed|feed it|gave (?:it|them|\w+) (?:some )?(?:food|fertili[sz]er|plant food))\b/,
    noun: 'feeding',
  },
  {
    type: 'rotated',
    re: /\b(rotated|turned (?:it|them|\w+) (?:around|round)|gave (?:it|them|\w+) a (?:quarter )?turn)\b/,
    noun: 'rotation',
  },
  {
    type: 'repotted',
    re: /\b(repotted|re potted|re-potted|moved (?:it|\w+) (?:in)?to a (?:new|bigger|larger) pot)\b/,
    noun: 'repotting',
  },
  { type: 'checked', re: /\b(checked|tested|poked|felt the soil)\b/, noun: 'soil check' },
  { type: 'photo', re: /\b(took a (?:photo|picture)|photographed)\b/, noun: 'photo' },
];

function soilReading(n: string): SoilReading | undefined {
  if (/\bbone dry|completely dry|totally dry|very dry\b/.test(n)) return 'bone_dry';
  if (/\b(still wet|soggy|waterlogged|wet)\b/.test(n)) return 'still_wet';
  if (/\b(damp|moist|slightly wet)\b/.test(n)) return 'slightly_damp';
  if (/\bdry\b/.test(n)) return 'dry';
  return undefined;
}

const READING_LABEL: Record<SoilReading, string> = {
  bone_dry: 'bone dry',
  dry: 'dry',
  slightly_damp: 'slightly damp',
  still_wet: 'still wet',
};

interface Engine {
  req: ChatRequest;
  raw: string;
  n: string;
  actions: ProposedReceipt[];
  tools: Set<string>;
}

function intentRegenerate(e: Engine): string | null {
  if (
    !/\b(regenerate|redo|refresh|rebuild|recalculate|remake)\b.*\b(plan|profile|schedule|care)\b|\bregenerate\b|\bnew (care )?plan\b/.test(
      e.n,
    )
  ) {
    return null;
  }
  const t = resolveTargets(e.raw, e.req);
  if (!t.plants.length) return whichPlant(t, e.req.context, 'mean');
  for (const p of t.plants) {
    e.actions.push({
      action: { kind: 'regenerateProfile', plantId: p.id },
      summary: `Regenerating ${displayName(p)}'s care plan`,
    });
  }
  return `Sure, I'll regenerate the care plan for ${groupLabel(t)} using ${t.plants.length > 1 ? 'their' : 'its'} current spot and this week's weather.`;
}

function intentSnooze(e: Engine): string | null {
  if (!/\b(snooze|postpone|remind me later|remind me in|delay|hold off|skip)\b/.test(e.n)) return null;
  const days = parseDays(e.n);
  const t = resolveTargets(e.raw, e.req);
  if (!t.plants.length) return whichPlant(t, e.req.context, 'want to snooze');
  const label = groupLabel(t);
  const dayText = `${days} day${days === 1 ? '' : 's'}`;
  e.actions.push({
    action: { kind: 'snooze', plantIds: t.plants.map((p) => p.id), days },
    summary: `Snoozed ${label} for ${dayText}`,
  });
  return `Okay, I'll snooze reminders for ${label} for ${dayText}. ${
    days >= 4 ? 'Give the soil a quick check in the meantime if it gets hot.' : ''
  }`.trim();
}

const MOVE_VERB = /\b(moved|move|put|relocated|took|brought|carried|shifted)\b/;
const TIME_SUFFIX =
  /\s+(today|now|yesterday|this morning|this afternoon|this evening|tonight|earlier|last night|just now)$/;

/** Last "to/into/onto <place>" in the clause → { subject text before it, destination }. */
function splitDestination(clause: string): { subject: string; dest: string } | null {
  const re = /\b(?:to|into|onto)\s+(?:the\s+|my\s+|our\s+)?/g;
  let last: RegExpExecArray | null = null;
  for (let m = re.exec(clause); m; m = re.exec(clause)) last = m;
  if (!last) return null;
  let dest = clause.slice(last.index + last[0].length).trim();
  while (TIME_SUFFIX.test(dest)) dest = dest.replace(TIME_SUFFIX, '');
  if (!dest) return null;
  return { subject: clause.slice(0, last.index), dest };
}

function inferSetting(dest: string, plant: ChatPlant): Placement['setting'] | null {
  if (/\b(balcony|terrace|patio|deck|porch|veranda|roof)\b/.test(dest)) return 'balcony';
  if (/\b(garden|yard|backyard|outside|outdoors)\b/.test(dest))
    return plant.placement.pot ? 'outdoor_pot' : 'outdoor_ground';
  if (/\b(window|sill|windowsill)\b/.test(dest)) return 'indoor_window';
  if (
    /\b(bedroom|kitchen|living|lounge|bathroom|office|hall|hallway|study|dining|room|inside|indoors)\b/.test(
      dest,
    )
  ) {
    return plant.placement.setting === 'indoor_window' ? null : 'indoor';
  }
  return null;
}

function intentMove(e: Engine): string | null {
  if (!MOVE_VERB.test(e.n) || /\baway from\b/.test(e.n)) return null;
  // Strip trailing clauses that are not part of the destination.
  const clause = e.n.split(/\b(?:where|because|so that|and it|it now|now it|since)\b/)[0].trim();
  let split = splitDestination(clause);
  if (!split) {
    // "put the rosemary on the windowsill in the kitchen": accept "in/on the <existing zone>".
    const m = clause.match(/^(.*)\b(?:in|on)\s+(?:the\s+|my\s+)?([a-z0-9 ]+)$/);
    const z = m ? matchZone(m[2], e.req.context.zones) : null;
    if (!m || !z) return null;
    split = { subject: m[1], dest: m[2] };
  }
  const dest = split.dest;
  if (/^(a |an )?(new |bigger |larger |smaller |different )?(pot|planter|container)\b/.test(dest))
    return null; // = repot
  const t = resolveTargets(split.subject, e.req);
  if (!t.plants.length) {
    // The destination may be the only thing mentioned ("moved it to the bedroom").
    return whichPlant(t, e.req.context, 'move');
  }
  const zone = matchZone(dest, e.req.context.zones);
  const zoneWords = dest
    .replace(/\b(window|windowsill|sill|corner|shelf|table|desk|area|room spot)\b/g, ' ')
    .trim();
  const toZoneName = zone ? null : titleCase(zoneWords || dest);
  const lines: string[] = [];
  for (const p of t.plants) {
    if (zone && zone.id === p.zoneId && !/\bwindow|sill\b/.test(dest)) {
      lines.push(`${displayName(p)} is already ${at(zone.name)}.`);
      continue;
    }
    const extra = extractPlacement(e.n, p);
    const setting = inferSetting(dest, p);
    const placement: Partial<Placement> = { ...extra.patch };
    if (setting && setting !== p.placement.setting && !placement.setting) placement.setting = setting;
    if (setting === 'indoor_window' && !placement.window) {
      placement.window = p.placement.window ?? { direction: 'unsure', distance: 'within_1m' };
    }
    const zoneName = zone?.name ?? toZoneName ?? dest;
    e.actions.push({
      action: {
        kind: 'movePlant',
        plantId: p.id,
        ...(zone ? { toZoneId: zone.id } : { toZoneName: toZoneName ?? titleCase(dest) }),
        ...(Object.keys(placement).length ? { placement } : {}),
      },
      summary: `Moved ${displayName(p)} to ${zoneName}`,
    });
  }
  const moved = e.actions.filter((a) => a.action.kind === 'movePlant');
  if (!moved.length) return lines.join(' ');
  const names = joinList(
    t.plants
      .filter((p) => moved.some((a) => 'plantId' in a.action && a.action.plantId === p.id))
      .map(displayName),
  );
  const targetName = zone?.name ?? toZoneName ?? dest;
  const where = zone ? `the ${targetName}` : `a new "${targetName}" zone`;
  lines.push(
    `Got it: I'll move ${names} to ${where}. The watering plan will adjust to the new spot, so it's worth regenerating the care plan if the light is very different.`,
  );
  return lines.join(' ');
}

function intentPlacement(e: Engine): string | null {
  const first = matchPlants(e.raw, e.req.context.plants)[0]?.plant ?? null;
  const { patch, labels } = extractPlacement(e.n, first);
  if (!labels.length) return null;
  // Only statements about the plant's spot, not e.g. "I repotted it into terracotta" alone (handled with logCare).
  const t = resolveTargets(e.raw, e.req);
  if (!t.plants.length) return whichPlant(t, e.req.context, 'mean');
  for (const p of t.plants) {
    const own = extractPlacement(e.n, p);
    e.actions.push({
      action: { kind: 'updatePlacement', plantId: p.id, placement: own.patch },
      summary: `Updated ${displayName(p)}: ${own.labels.join(', ')}`,
    });
  }
  const name = groupLabel(t);
  const sunNote =
    patch.sunHours === '6_plus'
      ? ' More sun means it will dry out faster, so expect reminders a little sooner.'
      : patch.sunHours === 'none'
        ? ' With less light it will drink less, so reminders will stretch out a bit.'
        : '';
  const heatNote =
    patch.nearby === 'none'
      ? ' Good call: away from the heater the soil and leaves dry out more slowly.'
      : '';
  return `Noted. I'll update ${name}'s spot: ${joinList(labels)}.${sunNote}${heatNote}`;
}

function intentLogCare(e: Engine): string | null {
  const verbs = LOG_VERBS.filter((v) => v.re.test(e.n));
  if (!verbs.length) return null;
  const t = resolveTargets(e.raw, e.req);
  if (!t.plants.length)
    return whichPlant(
      t,
      e.req.context,
      verbs[0].type === 'checked' ? 'check' : verbs[0].type.replace(/ed$/, ''),
    );
  const reading = soilReading(e.n);
  const label = groupLabel(t);
  const parts: string[] = [];
  for (const v of verbs) {
    const withReading = reading && (v.type === 'watered' || v.type === 'checked') ? reading : undefined;
    // "checked … and watered" → keep the reading on the check only.
    const r = verbs.some((x) => x.type === 'checked') && v.type === 'watered' ? undefined : withReading;
    e.actions.push({
      action: {
        kind: 'logCare',
        plantIds: t.plants.map((p) => p.id),
        eventType: v.type,
        ...(r ? { soilReading: r } : {}),
      },
      summary: `Logged ${v.noun} for ${label}${r ? ` (${READING_LABEL[r]})` : ''}`,
    });
    parts.push(v.noun);
  }
  const placementExtra = verbs.some((v) => v.type === 'repotted') ? extractPlacement(e.n, t.plants[0]) : null;
  if (placementExtra?.patch.pot) {
    for (const p of t.plants) {
      const own = extractPlacement(e.n, p);
      if (own.patch.pot) {
        e.actions.push({
          action: { kind: 'updatePlacement', plantId: p.id, placement: { pot: own.patch.pot } },
          summary: `Updated ${displayName(p)}: ${MATERIAL_LABEL[own.patch.pot.material]} pot`,
        });
      }
    }
  }
  const readingText = reading ? ` with the soil reading "${READING_LABEL[reading]}"` : '';
  const follow = verbs.some((v) => v.type === 'watered')
    ? reading === 'still_wet'
      ? ' Since the soil was still wet, I would hold off on the next watering a little longer.'
      : ` ${t.plants.length > 1 ? 'Their' : 'Its'} next reminder will count from today.`
    : verbs.some((v) => v.type === 'checked') && reading === 'still_wet'
      ? ' Still wet, so no water needed yet; I will nudge the schedule later.'
      : '';
  return `Nice. I'll log ${joinList(parts)} for ${label}${readingText}.${follow}`;
}

/* ---------------------------- Question intents ---------------------------- */

const CONCEPTS: Record<string, string[]> = {
  curl: ['curl', 'curling', 'curled', 'curls', 'cupped', 'cupping', 'cup'],
  yellow: ['yellow', 'yellowing', 'pale', 'washed'],
  brown: ['brown', 'browning', 'crispy', 'crisp', 'tips', 'edges', 'scorched', 'burnt', 'burned'],
  droop: [
    'droop',
    'drooping',
    'droopy',
    'wilt',
    'wilting',
    'wilted',
    'limp',
    'floppy',
    'flopping',
    'sad',
    'flop',
  ],
  spot: ['spot', 'spots', 'spotted', 'spotty', 'patches', 'patch', 'rings', 'halos'],
  black: ['black', 'blackened', 'dark'],
  mushy: ['mushy', 'soft', 'rot', 'rotting', 'rotten', 'translucent'],
  pest: [
    'bug',
    'bugs',
    'pest',
    'pests',
    'insects',
    'insect',
    'aphid',
    'aphids',
    'mite',
    'mites',
    'webbing',
    'webs',
    'mealybug',
    'mealybugs',
    'gnats',
    'flies',
    'cottony',
  ],
  drop: ['dropping', 'falling', 'drop', 'drops', 'shedding', 'fell', 'losing'],
  leggy: ['leggy', 'stretch', 'stretched', 'stretching', 'stretchy', 'leaning', 'lean'],
  white: ['white', 'powdery', 'powder', 'mildew', 'mold', 'mould', 'fuzzy'],
  wrinkle: ['wrinkled', 'shrivelled', 'shriveled', 'wrinkly', 'wrinkling', 'thin', 'deflated'],
  noflower: ['flowers', 'flower', 'blooms', 'bloom', 'flowering', 'buds'],
};
const SYMPTOM_WORD = new Map<string, string>();
for (const [concept, words] of Object.entries(CONCEPTS)) for (const w of words) SYMPTOM_WORD.set(w, concept);
const SERIOUS = new Set(['pest', 'mushy', 'white', 'black', 'spot']);

function concepts(text: string): Set<string> {
  const out = new Set<string>();
  for (const w of normalizeText(text).split(' ')) {
    const c = SYMPTOM_WORD.get(w);
    if (c) out.add(c);
  }
  return out;
}

function bestProblems(problems: CommonProblem[], asked: Set<string>): CommonProblem[] {
  const scored = problems
    .map((p) => {
      const s = concepts(p.symptom);
      const c = concepts(p.likelyCause);
      let score = 0;
      for (const k of asked) {
        if (s.has(k)) score += 2;
        else if (c.has(k)) score += 1;
      }
      return { p, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score);
  return scored.slice(0, 2).map((x) => x.p);
}

function historySentence(p: ChatPlant, today: string, asked: Set<string>): string {
  const name = displayName(p);
  const events = [...p.recentEvents].sort((a, b) => b.at.localeCompare(a.at));
  const lastWater =
    p.lastWateredAt ?? events.find((ev) => ev.type === 'watered' || ev.type === 'rain_credit')?.at ?? null;
  const lastReading = events.find((ev) => ev.soilReading != null);
  if (!events.length && !lastWater) {
    return `I don't see any care logged for ${name} yet, so I can't use its history here; logging waterings and soil checks will make my answers sharper.`;
  }
  const bits: string[] = [];
  if (lastWater) bits.push(`${name} was last watered ${agoText(daysBetween(lastWater, today))}`);
  else bits.push(`There's no watering logged for ${name} yet`);
  if (lastReading?.soilReading) {
    bits.push(
      `the last soil check (${agoText(daysBetween(lastReading.at, today))}) read "${READING_LABEL[lastReading.soilReading]}"`,
    );
  }
  let s = `${bits.join(', and ')}.`;
  const thirstSigns = asked.has('curl') || asked.has('droop') || asked.has('brown') || asked.has('wrinkle');
  const wetSigns = asked.has('yellow') || asked.has('mushy') || asked.has('droop');
  const r = lastReading?.soilReading;
  if ((r === 'bone_dry' || r === 'dry') && thirstSigns)
    s += ' That points to thirst more than anything else.';
  else if (r === 'still_wet' && wetSigns)
    s += ' Wet soil plus these symptoms points to too much water rather than too little.';
  else if (lastWater && daysBetween(lastWater, today) >= 10 && thirstSigns)
    s += ' That is a while ago, so check the soil now.';
  return s;
}

function cityName(ctx: ChatContext): string {
  return ctx.city.split(',')[0]?.trim() || 'your area';
}

function weatherSentence(ctx: ChatContext, p: ChatPlant, asked: Set<string>): string | null {
  const w = ctx.weather;
  if (!w || !w.days.length) return null;
  const outdoor = ['balcony', 'outdoor_pot', 'outdoor_ground'].includes(p.placement.setting);
  const hottest = Math.max(...w.days.map((d) => d.tempMaxC));
  const driest = Math.min(...w.days.map((d) => d.humidityMeanPct));
  const out: string[] = [];
  if (hottest >= 30) {
    out.push(
      `It's hot in ${cityName(ctx)} this week (up to ${formatTemp(hottest, ctx.units)}), which dries ${outdoor ? 'outdoor pots' : 'soil'} fast${
        asked.has('curl') || asked.has('droop') ? ' and makes leaves curl or droop to save water' : ''
      }.`,
    );
  }
  const dryAirSigns = asked.has('curl') || asked.has('brown') || asked.has('pest') || asked.size === 0;
  if (driest < 40 && dryAirSigns) {
    out.push(
      `The air is dry too (around ${Math.round(driest)}% humidity), which crisps edges and curls leaves.`,
    );
  } else if (p.placement.nearby === 'heater') {
    out.push('It sits near a heater, which dries the air around it.');
  }
  return out.length ? out.join(' ') : null;
}

function intentDiagnose(e: Engine): string | null {
  const asked = concepts(e.raw);
  const why =
    /\b(why|whats wrong|what is wrong|wrong with|help|sick|dying|dead|disease|fungus|problem|issue)\b/.test(
      e.n,
    );
  if (!asked.size && !why) return null;
  const t = resolveTargets(e.raw, e.req);
  const p = t.plants[0];
  if (!p) return whichPlant(t, e.req.context, 'mean');
  e.tools.add('getPlant');
  if (e.req.context.weather) e.tools.add('getWeather');
  const name = displayName(p);
  const problems = p.profile?.commonProblems?.length
    ? p.profile.commonProblems
    : ((findSpecies(p.scientificName) ?? findSpecies(p.commonName))?.commonProblems ?? []);
  const matches = bestProblems(problems, asked);
  const parts: string[] = [];
  if (matches.length) {
    const [a, b] = matches;
    parts.push(
      `For ${name}, ${a.symptom.toLowerCase()} usually means ${a.likelyCause.toLowerCase().replace(/\.$/, '')}. ${a.fix}`,
    );
    if (b)
      parts.push(
        `It could also be ${b.likelyCause.toLowerCase().replace(/\.$/, '')}: ${b.fix.charAt(0).toLowerCase()}${b.fix.slice(1)}`,
      );
  } else if (problems.length) {
    parts.push(
      `That doesn't match the usual ${p.commonName} problems I know of exactly. The common ones are ${joinList(problems.slice(0, 3).map((x) => x.symptom.toLowerCase()))}.`,
    );
  } else {
    parts.push(
      `I don't have a care profile for ${name} yet; regenerating its plan will give me more to go on.`,
    );
  }
  parts.push(historySentence(p, e.req.context.today, asked));
  const weather = weatherSentence(e.req.context, p, asked);
  if (weather) parts.push(weather);
  if (p.profile?.checkMethod) parts.push(`Quick check: ${p.profile.checkMethod.replace(/\.$/, '')}.`);
  const serious =
    [...asked].some((c) => SERIOUS.has(c)) || /\b(dying|dead|disease|fungus|spreading)\b/.test(e.n);
  parts.push(
    serious
      ? 'If it spreads or you spot pests, take a photo or a leaf to a local nursery or plant clinic to confirm before treating.'
      : 'If it keeps getting worse over the next week, a local nursery or plant clinic can take a closer look.',
  );
  return parts.join(' ');
}

function intentDue(e: Engine): string | null {
  if (
    !/\b(needs?|due|thirsty|to water|water today|watering today|anything to water|what should i water|schedule|today)\b/.test(
      e.n,
    )
  ) {
    return null;
  }
  if (!isQuestion(e.raw) && !/\b(today|due)\b/.test(e.n)) return null;
  e.tools.add('getPlants');
  const ctx = e.req.context;
  if (!ctx.plants.length)
    return "You haven't added any plants yet. Add one and I'll keep track of when it needs water.";
  const known = ctx.plants.filter((p) => p.nextDueInDays != null);
  const verb = (p: ChatPlant) => (p.reminderType === 'check' ? 'check' : 'water');
  const fmt = (p: ChatPlant) => `${displayName(p)} ${at(p.zoneName)}`;
  const overdue = known.filter((p) => (p.nextDueInDays as number) < 0);
  const today = known.filter((p) => p.nextDueInDays === 0);
  const tomorrow = known.filter((p) => p.nextDueInDays === 1);
  const parts: string[] = [];
  const due = [...overdue, ...today];
  if (due.length) {
    const water = due.filter((p) => verb(p) === 'water');
    const check = due.filter((p) => verb(p) === 'check');
    if (water.length) parts.push(`Today, water ${joinList(water.map(fmt))}.`);
    if (check.length)
      parts.push(
        `Give ${joinList(check.map(fmt))} a soil check first; ${check.length > 1 ? 'they' : 'it'} may not need water.`,
      );
    if (overdue.length) {
      parts.push(
        overdue.length === 1
          ? `${displayName(overdue[0])} is ${-(overdue[0].nextDueInDays as number)} day${overdue[0].nextDueInDays === -1 ? '' : 's'} overdue, so start there.`
          : `${joinList(overdue.map(displayName))} are overdue, so start with those.`,
      );
    }
    const todayW = ctx.weather?.days.find((d) => d.date === ctx.today);
    const outdoorDue = due.filter((p) =>
      ['balcony', 'outdoor_pot', 'outdoor_ground'].includes(p.placement.setting),
    );
    if (todayW && todayW.precipProbPct >= 60 && outdoorDue.length) {
      parts.push(
        `Rain is likely today (${Math.round(todayW.precipProbPct)}%), so the outdoor ones may get a drink anyway.`,
      );
    }
  } else {
    parts.push('Nothing needs water today.');
    const next = [...known].sort((a, b) => (a.nextDueInDays as number) - (b.nextDueInDays as number))[0];
    if (next && !tomorrow.length) {
      parts.push(
        `Next up is ${fmt(next)} in ${next.nextDueInDays} day${next.nextDueInDays === 1 ? '' : 's'}.`,
      );
    }
  }
  if (tomorrow.length) parts.push(`Tomorrow: ${joinList(tomorrow.map(displayName))}.`);
  const unknown = ctx.plants.length - known.length;
  if (unknown > 0)
    parts.push(`${unknown} plant${unknown === 1 ? " doesn't" : "s don't"} have a schedule yet.`);
  return parts.join(' ');
}

function intentPlantInfo(e: Engine): string | null {
  if (!isQuestion(e.raw)) return null;
  const matched = matchPlants(e.raw, e.req.context.plants);
  if (!matched.length) return null;
  const p = matched[0].plant;
  e.tools.add('getPlant');
  const name = displayName(p);
  const parts: string[] = [];
  if (p.nextDueInDays != null) {
    const d = p.nextDueInDays;
    parts.push(
      d < 0
        ? `${name} is ${-d} day${d === -1 ? '' : 's'} overdue for ${p.reminderType === 'check' ? 'a check' : 'water'}.`
        : d === 0
          ? `${name} is due ${p.reminderType === 'check' ? 'for a soil check' : 'for water'} today.`
          : `${name} is next due in ${d} day${d === 1 ? '' : 's'}.`,
    );
  }
  parts.push(historySentence(p, e.req.context.today, new Set()));
  const fixture = findSpecies(p.scientificName) ?? findSpecies(p.commonName);
  if (!p.profile && fixture && /\b(how often|how much|when)\b/.test(e.n)) {
    const d = fixture.baseWaterIntervalDays;
    parts.push(
      `As a general guide (not from its own history), ${fixture.commonName} usually needs water every ${Math.min(d.summer, d.spring)}–${Math.max(d.winter, d.autumn)} days depending on the season. ${fixture.checkMethod}`,
    );
  }
  if (p.profile) {
    parts.push(
      `It likes ${p.profile.lightNeed.replace('_', ' ')} light and ${formatTemp(p.profile.idealTempC.min, e.req.context.units)}–${formatTemp(p.profile.idealTempC.max, e.req.context.units)}. ${p.profile.checkMethod}`,
    );
  }
  return parts.join(' ');
}

function fallback(e: Engine): string {
  const ctx = e.req.context;
  const greet = /^(hi|hello|hey|hiya|good (morning|afternoon|evening)|yo)\b/.test(e.n) ? 'Hi! ' : '';
  const example = ctx.plants[0] ? displayName(ctx.plants[0]) : 'the basil';
  const zone = ctx.zones[0]?.name ?? 'balcony';
  return `${greet}I can help with your plants${ctx.city ? ` in ${cityName(ctx)}` : ''}. Try things like: "What needs water today?", "Watered all ${zone.toLowerCase()} plants", "I moved ${example} to the bedroom", "Snooze ${example} for 2 days", or "Why are ${example}'s leaves curling?"`;
}

/* -------------------------------------------------------------------------- */
/* Public API                                                                  */
/* -------------------------------------------------------------------------- */

export function runMockChat(req: ChatRequest): MockChatResult {
  const lastUser = [...req.messages].reverse().find((m) => m.role === 'user');
  const raw = lastUser?.content ?? '';
  const e: Engine = { req, raw, n: normalizeText(raw), actions: [], tools: new Set() };
  const question = isQuestion(raw);

  let text: string | null = null;
  if (!question) {
    text = intentRegenerate(e) ?? intentSnooze(e) ?? intentMove(e) ?? intentLogCare(e) ?? intentPlacement(e);
  } else if (/\b(can you|could you|please)\b/.test(e.n)) {
    // Polite requests phrased as questions still act ("Can you snooze the pothos for 2 days?").
    text = intentRegenerate(e) ?? intentSnooze(e);
  }
  const symptomFirst = /\bwhy\b/.test(e.n) || concepts(raw).size > 0;
  text ??= symptomFirst
    ? (intentDiagnose(e) ?? intentDue(e) ?? intentPlantInfo(e) ?? fallback(e))
    : (intentDue(e) ?? intentDiagnose(e) ?? intentPlantInfo(e) ?? fallback(e));
  return { text: text.replace(/\s+/g, ' ').trim(), actions: e.actions, tools: [...e.tools] };
}

/** Full event list for a request: tool → text chunks → actions → done. */
export function mockChatEvents(req: ChatRequest): ChatEvent[] {
  const result = runMockChat(req);
  const seed = stableHash(`${req.messages.length}:${result.text}`).toString(36);
  const events: ChatEvent[] = [];
  for (const name of result.tools) events.push({ type: 'tool', name });
  for (const delta of chunkText(result.text, 3)) events.push({ type: 'text', delta });
  result.actions.forEach((a, i) =>
    events.push({
      type: 'action',
      id: `mock-${seed}-${i}`,
      action: a.action,
      summary: a.summary.slice(0, 200),
    }),
  );
  events.push({ type: 'done', source: 'mock' });
  return events;
}

/** Async stream of mock events, with an optional small delay between chunks. */
export async function* mockChatStream(
  req: ChatRequest,
  opts: { delayMs?: number; signal?: AbortSignal } = {},
): AsyncGenerator<ChatEvent> {
  for (const ev of mockChatEvents(req)) {
    if (opts.signal?.aborted) return;
    if (opts.delayMs && ev.type === 'text') await new Promise((r) => setTimeout(r, opts.delayMs));
    yield ev;
  }
}
