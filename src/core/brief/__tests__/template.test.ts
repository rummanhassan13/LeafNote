import { briefHeadline, templateBrief } from '../template';
import { NOW, TODAY } from '../../__tests__/fixtures';
import type { BriefInput, BriefItem } from '../../types';

const NAMES: Record<string, string> = { a: 'Basil', b: 'Rose', c: 'Fern', d: 'Cactus', e: 'Mint', f: 'Ivy' };

function input(items: BriefItem[], alerts: BriefInput['alerts'] = []): BriefInput {
  const plants: BriefInput['plants'] = {};
  for (const [id, nickname] of Object.entries(NAMES)) plants[id] = { nickname, commonName: '', zoneName: '' };
  return {
    date: TODAY,
    locationLabel: 'Lisbon',
    weatherSummary: '31°/22°, dry, UV 9',
    items,
    alerts,
    plants,
  };
}
const water = (plantId: string, reason = "it's been hot on the balcony"): BriefItem => ({
  plantId,
  kind: 'water',
  reason,
});
const check = (plantId: string, reason = 'it was last watered 9 days ago'): BriefItem => ({
  plantId,
  kind: 'check',
  reason,
});
const recheck = (plantId: string, reason = 'it was still wet on Monday'): BriefItem => ({
  plantId,
  kind: 'recheck',
  reason,
});
const skip = (plantId: string, reason = "rain's coming tonight"): BriefItem => ({
  plantId,
  kind: 'skip',
  reason,
});
const heat: BriefInput['alerts'][number] = {
  type: 'heatwave',
  severity: 'warning',
  zoneIds: ['z'],
  plantIds: ['a'],
  title: 'Heatwave Thursday on the balcony',
};

describe('briefHeadline', () => {
  it('counts what needs doing', () => {
    expect(briefHeadline([])).toBe('Nothing needs you today.');
    expect(briefHeadline([water('a'), water('e'), skip('b')])).toBe('Two to water, one to skip.');
    expect(briefHeadline([water('a'), check('d'), recheck('c')])).toBe('One to water, two to check.');
    expect(briefHeadline([skip('b')])).toBe('Nothing to water, one to skip.');
  });
});

describe('templateBrief', () => {
  it('writes the spec example', () => {
    const brief = templateBrief(input([water('a'), water('e', 'it dries out fast'), skip('b')], [heat]), NOW);
    expect(brief.headline).toBe('Two to water, one to skip.');
    expect(brief.sentences).toEqual([
      'Time to water Basil and Mint.',
      "Skip Rose today: rain's coming tonight.",
      'Heatwave Thursday on the balcony: water early and give them afternoon shade.',
    ]);
    expect(brief).toMatchObject({ date: TODAY, generatedBy: 'template', generatedAt: NOW.toISOString() });
    expect(brief.items).toHaveLength(3);
  });

  it('one thirsty plant gets its reason', () => {
    const brief = templateBrief(input([water('a'), skip('b')]), NOW);
    expect(brief.sentences).toEqual([
      "Basil's thirsty. It's been hot on the balcony.",
      "Skip Rose today: rain's coming tonight.",
    ]);
  });

  it('shares a common reason across several plants', () => {
    const brief = templateBrief(input([water('a'), water('e')]), NOW);
    expect(brief.sentences[0]).toBe("Time to water Basil and Mint: it's been hot on the balcony.");
  });

  it('handles names ending in s', () => {
    expect(templateBrief(input([water('d')]), NOW).sentences[0]).toBe(
      "Cactus is thirsty. It's been hot on the balcony.",
    );
    expect(templateBrief(input([check('d')]), NOW).sentences[0]).toBe(
      "Check Cactus' soil before watering: it was last watered 9 days ago.",
    );
  });

  it('check, re-check and grouped skips', () => {
    const brief = templateBrief(
      input([check('a'), check('d'), recheck('c'), recheck('f'), skip('b'), skip('e', 'rain did the job')]),
      NOW,
    );
    expect(brief.sentences).toEqual([
      'Check the soil of Basil and Cactus before watering.',
      'Re-check Fern and Ivy: still wet last time.',
      "Skip Rose today: rain's coming tonight.",
      'Skip Mint today: rain did the job.',
    ]);
  });

  it('single re-check uses its reason', () => {
    expect(templateBrief(input([recheck('c')]), NOW).sentences).toEqual([
      'Re-check Fern: it was still wet on Monday.',
      'Everything else can wait.',
    ]);
  });

  it('groups skips that share a reason', () => {
    expect(templateBrief(input([skip('b'), skip('e')]), NOW).sentences[0]).toBe(
      "Skip Rose and Mint today: rain's coming tonight.",
    );
  });

  it('nothing due → calm', () => {
    const brief = templateBrief(input([]), NOW);
    expect(brief.headline).toBe('Nothing needs you today.');
    expect(brief.sentences).toEqual(['Every plant is on schedule.', 'Enjoy the quiet day.']);
  });

  it('nothing due but an alert', () => {
    const brief = templateBrief(input([], [heat]), NOW);
    expect(brief.headline).toBe('Nothing needs you today.');
    expect(brief.sentences).toHaveLength(2);
    expect(brief.sentences[0]).toContain('Heatwave');
  });

  it('falls back to "Your plant" for unknown ids', () => {
    expect(templateBrief(input([water('zzz')]), NOW).sentences[0]).toMatch(/^Your plant's thirsty/);
  });

  it('always has 2–4 sentences, no exclamation marks, and is deterministic', () => {
    const scenarios: BriefInput[] = [
      input([]),
      input([water('a')]),
      input([skip('b')]),
      input([water('a'), check('d'), recheck('c'), skip('b'), skip('e', 'rain did the job')], [heat]),
      input([water('a'), water('e'), check('d'), check('f'), recheck('c'), skip('b')], [heat]),
    ];
    for (const s of scenarios) {
      const brief = templateBrief(s, NOW);
      expect(brief.sentences.length).toBeGreaterThanOrEqual(2);
      expect(brief.sentences.length).toBeLessThanOrEqual(4);
      expect([brief.headline, ...brief.sentences].join(' ')).not.toContain('!');
      expect(templateBrief(s, NOW)).toEqual(brief);
    }
  });
});
