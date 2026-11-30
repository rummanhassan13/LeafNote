import type { AlertType, BriefInput } from '@/core/types';

import type { BriefCopy } from '../schemas';
import { at } from './alertCopy';
import { joinList } from './util';

const ALERT_HEADLINE: Record<AlertType, (zone: string) => string> = {
  heatwave: (z) => `A hot one${z ? ` ${at(z)}` : ''}.`,
  heavy_rain: () => 'Heavy rain on the way.',
  strong_wind: () => 'A windy day ahead.',
  cold_snap: () => 'A cold snap is coming.',
  dry_air: () => 'Dry air indoors today.',
  high_uv: () => 'Strong sun today.',
};

const SEVERITY_RANK = { severe: 3, warning: 2, info: 1 } as const;

/** Template copywriter for the morning brief (warm, short, specific, no emoji). */
export function mockBrief(input: BriefInput): BriefCopy {
  const name = (id: string) => input.plants[id]?.nickname || input.plants[id]?.commonName || 'a plant';
  const water = input.items.filter((i) => i.kind === 'water');
  const check = input.items.filter((i) => i.kind === 'check' || i.kind === 'recheck');
  const skip = input.items.filter((i) => i.kind === 'skip');
  const topAlert = [...input.alerts].sort((a, b) => SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity])[0];
  const city = input.locationLabel.split(',')[0]?.trim() || 'your area';

  let headline: string;
  if (topAlert) {
    const zone = topAlert.plantIds.length ? (input.plants[topAlert.plantIds[0]]?.zoneName ?? '') : '';
    headline = ALERT_HEADLINE[topAlert.type](zone);
  } else if (water.length === 0 && check.length === 0) {
    headline = 'A quiet day for your plants.';
  } else if (water.length === 1) {
    headline = `${name(water[0].plantId)} is thirsty today.`;
  } else if (water.length > 1) {
    headline = `${water.length} plants want water today.`;
  } else {
    headline = 'A quick soil check today.';
  }

  const sentences: string[] = [];
  sentences.push(
    input.weatherSummary
      ? `In ${city} it's ${input.weatherSummary} today.`
      : `Here's your plant plan for ${city}.`,
  );

  if (water.length) {
    const names = water.slice(0, 4).map((i) => name(i.plantId));
    const more = water.length > 4 ? ` and ${water.length - 4} more` : '';
    const reason = water.length === 1 && water[0].reason ? `: ${lowerFirst(water[0].reason)}` : '';
    sentences.push(`Water ${joinList(names)}${more}${reason}.`.replace(/\.\.$/, '.'));
  }
  if (check.length) {
    const names = check.slice(0, 4).map((i) => name(i.plantId));
    sentences.push(`Give ${joinList(names)} a quick finger test before reaching for the can.`);
  }
  if (skip.length && sentences.length < 4) {
    const s = skip[0];
    sentences.push(
      `${name(s.plantId)} can wait${s.reason ? `: ${lowerFirst(s.reason)}` : ''}.`.replace(/\.\.$/, '.'),
    );
  }
  if (topAlert && sentences.length < 4) {
    sentences.push(`${topAlert.title.replace(/\.$/, '')}; the alert has tips for the plants most exposed.`);
  }
  if (sentences.length < 2) sentences.push('Nothing needs water today, so enjoy the break.');
  return { headline: headline.slice(0, 80), sentences: sentences.slice(0, 4).map((x) => x.slice(0, 240)) };
}

function lowerFirst(s: string): string {
  return s ? s[0].toLowerCase() + s.slice(1) : s;
}
