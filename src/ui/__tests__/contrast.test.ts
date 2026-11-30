import { contrastRatio } from '../contrast';
import { palettes, type ColorScheme, type ColorTokens } from '../tokens';

type Pair = [fg: keyof ColorTokens, bg: keyof ColorTokens];

/** Text pairs actually used by components — WCAG AA body text 4.5:1. */
const textPairs: Pair[] = [
  ['ink', 'paper'],
  ['ink', 'paperRaised'],
  ['ink', 'paperSunken'],
  ['ink', 'mossSoft'],
  ['ink', 'claySoft'],
  ['ink', 'waterSoft'],
  ['inkMuted', 'paper'],
  ['inkMuted', 'paperRaised'],
  ['inkMuted', 'paperSunken'],
  ['inkMuted', 'mossSoft'],
  ['inkSubtle', 'paper'],
  ['inkSubtle', 'paperRaised'],
  ['inkSubtle', 'paperSunken'],
  ['inkSubtle', 'mossSoft'],
  ['mossInk', 'paper'],
  ['mossInk', 'paperRaised'],
  ['mossInk', 'mossSoft'],
  ['clayInk', 'paper'],
  ['clayInk', 'paperRaised'],
  ['clayInk', 'claySoft'],
  ['waterInk', 'paper'],
  ['waterInk', 'paperRaised'],
  ['waterInk', 'waterSoft'],
  ['danger', 'paper'],
  ['danger', 'paperRaised'],
  ['danger', 'dangerSoft'],
  ['onMoss', 'moss'],
  ['onMoss', 'mossInk'],
  ['onClay', 'clay'],
  ['onDanger', 'danger'],
];

/** Non-text UI (icons, control borders, focus ring, accent rules) — WCAG 1.4.11 3:1. */
const uiPairs: Pair[] = [
  ['moss', 'paper'],
  ['moss', 'paperRaised'],
  ['clay', 'paper'],
  ['clay', 'paperRaised'],
  ['border', 'paper'],
  ['border', 'paperRaised'],
  ['border', 'paperSunken'],
  ['focus', 'paper'],
  ['focus', 'paperRaised'],
  ['danger', 'paperRaised'],
];

describe.each(['light', 'dark'] as ColorScheme[])('%s theme contrast', (scheme) => {
  const c = palettes[scheme];

  it.each(textPairs)('text %s on %s ≥ 4.5:1', (fg, bg) => {
    expect(contrastRatio(c[fg], c[bg])).toBeGreaterThanOrEqual(4.5);
  });

  it.each(uiPairs)('ui %s on %s ≥ 3:1', (fg, bg) => {
    expect(contrastRatio(c[fg], c[bg])).toBeGreaterThanOrEqual(3);
  });
});

describe('contrastRatio', () => {
  it('matches known WCAG values', () => {
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
    expect(contrastRatio('#777777', '#FFFFFF')).toBeCloseTo(4.48, 2);
    expect(contrastRatio('#FFF', '#FFF')).toBe(1);
  });
});
