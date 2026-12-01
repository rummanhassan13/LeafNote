import type { Placement, PotMaterial, SunHours, WindowDirection, WindowDistance } from '@/core/types';

/** FNV-1a 32-bit hash; stable across platforms. Samples long strings for speed. */
export function stableHash(input: string): number {
  let h = 0x811c9dc5;
  const step = input.length > 4096 ? Math.floor(input.length / 4096) : 1;
  for (let i = 0; i < input.length; i += step) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  h ^= input.length;
  return Math.imul(h, 0x01000193) >>> 0;
}

/** Split text into ~n chunks on word boundaries (each chunk keeps its trailing space). */
export function chunkText(text: string, n = 3): string[] {
  if (!text) return [];
  const words = text.split(/(?<=\s)/);
  if (words.length <= n) return [text];
  const size = Math.ceil(words.length / n);
  const out: string[] = [];
  for (let i = 0; i < words.length; i += size) out.push(words.slice(i, i + size).join(''));
  return out;
}

export function joinList(items: string[], conj = 'and'): string {
  if (items.length <= 1) return items.join('');
  if (items.length === 2) return `${items[0]} ${conj} ${items[1]}`;
  return `${items.slice(0, -1).join(', ')} ${conj} ${items[items.length - 1]}`;
}

export function capitalize(s: string): string {
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}

export function titleCase(s: string): string {
  return s
    .trim()
    .split(/\s+/)
    .map((w) => capitalize(w.toLowerCase()))
    .join(' ');
}

const DIRECTION: Record<WindowDirection, string> = {
  N: 'north-facing',
  E: 'east-facing',
  S: 'south-facing',
  W: 'west-facing',
  unsure: '',
};

export const DISTANCE_LABEL: Record<WindowDistance, string> = {
  sill: 'on the sill',
  within_1m: 'within a metre of the window',
  across_room: 'across the room from the window',
};

export const SUN_LABEL: Record<SunHours, string> = {
  none: 'no direct sun',
  '1_3': '1–3 hours of direct sun',
  '3_6': '3–6 hours of direct sun',
  '6_plus': '6+ hours of direct sun',
};

export const MATERIAL_LABEL: Record<PotMaterial, string> = {
  plastic: 'plastic',
  terracotta: 'terracotta',
  ceramic: 'glazed ceramic',
  grow_bag: 'fabric grow bag',
};

export function directionLabel(d: WindowDirection): string {
  return DIRECTION[d];
}

/** "a" or "an" for the word that follows ("an east-facing window"). */
export function article(word: string): 'a' | 'an' {
  return /^[aeiou]/i.test(word.trim()) ? 'an' : 'a';
}

/** Short human description of a spot, e.g. "on the sill of a south-facing window". */
export function describeSpot(p: Placement, zoneName: string): string {
  if (p.window) {
    const dir = DIRECTION[p.window.direction];
    const win = dir ? `${article(dir)} ${dir} window` : 'a window';
    const where =
      p.window.distance === 'sill'
        ? `on the sill of ${win}`
        : p.window.distance === 'within_1m'
          ? `within a metre of ${win}`
          : `across the room from ${win}`;
    return `${where} in the ${spotName(zoneName)}`;
  }
  switch (p.setting) {
    case 'balcony':
      return `on the ${spotName(zoneName)}`;
    case 'outdoor_ground':
      return `in the ground (${zoneName})`;
    case 'outdoor_pot':
      return `in a pot outdoors (${zoneName})`;
    default:
      return `in the ${spotName(zoneName)}`;
  }
}

export function daysBetween(fromISO: string, toISODate: string): number {
  const a = Date.parse(fromISO.length <= 10 ? `${fromISO}T12:00:00Z` : fromISO);
  const b = Date.parse(`${toISODate}T12:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b)) return 0;
  return Math.round((b - a) / 86_400_000);
}

export function agoText(days: number): string {
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  return `${days} days ago`;
}

export function formatTemp(c: number, units: 'C' | 'F'): string {
  return units === 'F' ? `${Math.round((c * 9) / 5 + 32)}°F` : `${Math.round(c)}°C`;
}

/** Lowercase a zone name for use mid-sentence unless it looks like a proper name ("Grandma's room", "Kitchen B"). */
export function spotName(zone: string): string {
  const name = zone.trim();
  const plain = !name.includes("'") && !name.includes('’') && name.slice(1) === name.slice(1).toLowerCase();
  return plain ? name.toLowerCase() : name;
}
