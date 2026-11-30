export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** "1 day" / "3 days" */
export function pluralDays(n: number): string {
  return `${n} day${n === 1 ? '' : 's'}`;
}

/** Capitalises the first character. */
export function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** "Basil", "Basil and Mint", "Basil, Mint and Fern", "Basil, Mint and 2 others". */
export function joinNames(names: string[], max = 3): string {
  if (names.length === 0) return '';
  if (names.length === 1) return names[0];
  if (names.length > max) {
    const shown = names.slice(0, max - 1);
    const rest = names.length - shown.length;
    return `${shown.join(', ')} and ${rest} others`;
  }
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

const NUMBER_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];

/** "one".."ten", digits beyond. */
export function numberWord(n: number): string {
  return NUMBER_WORDS[n] ?? String(n);
}

/** Sorts a copy by ISO timestamp `at` ascending (stable). */
export function sortByAt<T extends { at: string }>(items: T[]): T[] {
  return [...items].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}
