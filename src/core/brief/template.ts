import type { AlertType, Brief, BriefInput, BriefItem } from '../types';
import { capitalize, joinNames, numberWord } from '../util';

/** One-line advice used when an alert is mentioned in the brief. */
export const ALERT_BRIEF_HINT: Record<AlertType, string> = {
  heatwave: 'water early and give them afternoon shade',
  heavy_rain: 'skip watering and empty the saucers',
  strong_wind: 'move light pots somewhere sheltered',
  cold_snap: 'bring tender plants in',
  dry_air: 'mist or group your plants',
  high_uv: 'shade the leaves at midday',
};

const possessive = (name: string) => (name.endsWith('s') ? `${name}'` : `${name}'s`);
const thirsty = (name: string) => (name.endsWith('s') ? `${name} is thirsty.` : `${name}'s thirsty.`);

/** "Two to water, one to skip." */
export function briefHeadline(items: BriefItem[]): string {
  const count = (kinds: BriefItem['kind'][]) => items.filter((i) => kinds.includes(i.kind)).length;
  const water = count(['water']);
  const check = count(['check', 'recheck']);
  const skip = count(['skip']);
  if (water + check + skip === 0) return 'Nothing needs you today.';
  const parts: string[] = [];
  if (water > 0) parts.push(`${numberWord(water)} to water`);
  if (check > 0) parts.push(`${numberWord(check)} to check`);
  if (water + check === 0) parts.push('nothing to water');
  if (skip > 0) parts.push(`${numberWord(skip)} to skip`);
  return `${capitalize(parts.join(', '))}.`;
}

/** Deterministic copy for the morning brief: headline + 2–4 lines. */
export function templateBrief(input: BriefInput, now: Date): Brief {
  const name = (id: string) => input.plants[id]?.nickname ?? 'Your plant';
  const of = (kind: BriefItem['kind']) => input.items.filter((i) => i.kind === kind);
  const lines: string[] = [];

  const water = of('water');
  if (water.length === 1) {
    lines.push(`${thirsty(name(water[0].plantId))} ${capitalize(water[0].reason)}.`);
  } else if (water.length > 1) {
    const shared = water.every((i) => i.reason === water[0].reason) ? `: ${water[0].reason}` : '';
    lines.push(`Time to water ${joinNames(water.map((i) => name(i.plantId)))}${shared}.`);
  }

  const check = of('check');
  if (check.length === 1) {
    lines.push(`Check ${possessive(name(check[0].plantId))} soil before watering: ${check[0].reason}.`);
  } else if (check.length > 1) {
    lines.push(`Check the soil of ${joinNames(check.map((i) => name(i.plantId)))} before watering.`);
  }

  const recheck = of('recheck');
  if (recheck.length === 1) {
    lines.push(`Re-check ${name(recheck[0].plantId)}: ${recheck[0].reason}.`);
  } else if (recheck.length > 1) {
    lines.push(`Re-check ${joinNames(recheck.map((i) => name(i.plantId)))}: still wet last time.`);
  }

  const skipReasons = [...new Set(of('skip').map((i) => i.reason))];
  for (const reason of skipReasons) {
    const names = of('skip')
      .filter((i) => i.reason === reason)
      .map((i) => name(i.plantId));
    lines.push(`Skip ${joinNames(names)} today: ${reason}.`);
  }

  const alert = input.alerts[0];
  if (alert) lines.push(`${alert.title}: ${ALERT_BRIEF_HINT[alert.type]}.`);

  if (lines.length === 0) lines.push('Every plant is on schedule.', 'Enjoy the quiet day.');
  else if (lines.length === 1) lines.push('Everything else can wait.');

  return {
    date: input.date,
    headline: briefHeadline(input.items),
    sentences: lines.slice(0, 4),
    items: input.items,
    generatedBy: 'template',
    generatedAt: now.toISOString(),
  };
}
