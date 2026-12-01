import type { Placement } from '@/core/types';

import { balcony, climate, placement, profileReq } from '../__fixtures__';
import { mockAlertCopy, mockBrief, mockIdentify, mockProfile, SPECIES } from '../mock';
import { getSpeciesByKey } from '../mock/species';
import {
  AlertCopyItemSchema,
  BriefCopySchema,
  IdentifyResponseSchema,
  ProfileAIOutputSchema,
  type AlertCopyRequest,
} from '../schemas';

const PLACEMENTS: Placement[] = [
  placement(),
  placement({ window: { direction: 'S', distance: 'sill' }, sunHours: '6_plus' }),
  placement({ window: { direction: 'N', distance: 'across_room' }, sunHours: 'none' }),
  placement({ window: { direction: 'unsure', distance: 'within_1m' }, nearby: 'heater' }),
  placement({ setting: 'indoor', window: null, sunHours: 'none', nearby: 'ac' }),
  placement({ pot: { size: 'S', material: 'terracotta', drainage: true } }),
  placement({ pot: { size: 'L', material: 'ceramic', drainage: false } }),
  balcony(),
  balcony({ pot: { size: 'M', material: 'grow_bag', drainage: true }, sunHours: '3_6' }),
  placement({ setting: 'outdoor_ground', window: null, pot: null, sunHours: '6_plus' }),
  placement({ setting: 'outdoor_pot', window: null, sunHours: '1_3' }),
];

describe('species fixtures', () => {
  it('has at least 17 species with full data', () => {
    expect(SPECIES.length).toBeGreaterThanOrEqual(17);
    const keys = new Set(SPECIES.map((s) => s.key));
    expect(keys.size).toBe(SPECIES.length);
    for (const s of SPECIES) {
      expect(s.commonProblems.length).toBeGreaterThanOrEqual(3);
      expect(s.growingSeasonMonths.every((m) => m >= 1 && m <= 12)).toBe(true);
    }
  });

  it('marks pet toxicity correctly', () => {
    const toxic = [
      'monstera',
      'golden-pothos',
      'snake-plant',
      'aloe-vera',
      'fiddle-leaf-fig',
      'peace-lily',
      'zz-plant',
      'tomato',
      'jade-plant',
      'lavender',
    ];
    const safe = ['basil', 'rose', 'spider-plant', 'rosemary', 'calathea', 'moth-orchid', 'boston-fern'];
    for (const k of toxic) expect(getSpeciesByKey(k)?.toxicToPets).toBe(true);
    for (const k of safe) expect(getSpeciesByKey(k)?.toxicToPets).toBe(false);
  });
});

describe('mockProfile', () => {
  it('is schema-valid for every species × placement × season', () => {
    for (const s of SPECIES) {
      for (const p of PLACEMENTS) {
        for (const season of ['spring', 'summer', 'autumn', 'winter'] as const) {
          const out = mockProfile(
            profileReq({
              species: { commonName: s.commonName, scientificName: s.scientificName },
              placement: p,
              climate: climate({ season }),
            }),
          );
          expect(ProfileAIOutputSchema.safeParse(out).success).toBe(true);
          expect(out.placementTips.length).toBeGreaterThanOrEqual(3);
          expect(out.placementTips.length).toBeLessThanOrEqual(5);
        }
      }
    }
  });

  it('handles unknown species with a generic, low-confidence profile', () => {
    const out = mockProfile(profileReq({ species: { commonName: 'Mystery Vine', scientificName: '' } }));
    expect(out.commonName).toBe('Mystery Vine');
    expect(out.confidence).toBeLessThan(0.7);
    expect(ProfileAIOutputSchema.safeParse(out).success).toBe(true);
  });

  it('terracotta waters sooner than plastic; low light later', () => {
    const plastic = mockProfile(
      profileReq({ species: { commonName: 'Monstera', scientificName: 'Monstera deliciosa' } }),
    );
    const terra = mockProfile(
      profileReq({
        species: { commonName: 'Monstera', scientificName: 'Monstera deliciosa' },
        placement: placement({ pot: { size: 'M', material: 'terracotta', drainage: true } }),
      }),
    );
    const dark = mockProfile(
      profileReq({
        species: { commonName: 'Monstera', scientificName: 'Monstera deliciosa' },
        placement: placement({ window: { direction: 'N', distance: 'across_room' }, sunHours: 'none' }),
      }),
    );
    expect(terra.baseWaterIntervalDays.spring).toBeLessThan(plastic.baseWaterIntervalDays.spring);
    expect(dark.baseWaterIntervalDays.spring).toBeGreaterThan(plastic.baseWaterIntervalDays.spring);
  });

  it('no drainage raises rot risk and adds a tip', () => {
    const out = mockProfile(
      profileReq({
        species: { commonName: 'Golden Pothos', scientificName: 'Epipremnum aureum' },
        placement: placement({ pot: { size: 'M', material: 'ceramic', drainage: false } }),
      }),
    );
    expect(out.rotRisk).toBe('high');
    expect(out.placementTips.join(' ')).toMatch(/drainage/i);
  });

  it('balcony summer is shorter, hot climate shorter still, and tips name the spot', () => {
    const indoor = mockProfile(profileReq());
    const out = mockProfile(profileReq({ placement: balcony(), zoneName: 'Balcony' }));
    const hot = mockProfile(
      profileReq({
        placement: balcony(),
        zoneName: 'Balcony',
        climate: climate({ today: { ...climate().today!, tempMaxC: 36 } }),
      }),
    );
    expect(out.baseWaterIntervalDays.summer).toBeLessThanOrEqual(indoor.baseWaterIntervalDays.summer);
    expect(hot.baseWaterIntervalDays.summer).toBeLessThanOrEqual(out.baseWaterIntervalDays.summer);
    expect(out.placementTips.join(' ')).toMatch(/Balcony/);
  });

  it('mentions window direction and heater', () => {
    const out = mockProfile(
      profileReq({
        species: { commonName: 'Boston Fern', scientificName: 'Nephrolepis exaltata' },
        placement: placement({ window: { direction: 'S', distance: 'within_1m' }, nearby: 'heater' }),
      }),
    );
    const tips = out.placementTips.join(' ');
    expect(tips).toMatch(/south-facing/);
    expect(tips).toMatch(/heater/i);
  });

  it('shifts growing season by 6 months in the south', () => {
    const north = mockProfile(profileReq());
    const south = mockProfile(profileReq({ climate: climate({ hemisphere: 'south' }) }));
    expect(north.growingSeasonMonths).toEqual([5, 6, 7, 8, 9]);
    expect(south.growingSeasonMonths).toEqual([1, 2, 3, 11, 12]);
  });
});

describe('mock copy grammar', () => {
  it('uses "an" before east-facing windows and "a" before the others', () => {
    const east = mockProfile(profileReq({ placement: placement() }));
    expect(east.summary).toContain('within a metre of an east-facing window');
    expect(east.summary).not.toMatch(/\ba east/);
    const south = mockProfile(
      profileReq({ placement: placement({ window: { direction: 'S', distance: 'sill' } }) }),
    );
    expect(south.summary).toContain('on the sill of a south-facing window');
  });
});

describe('mockIdentify', () => {
  it('always returns 3 distinct, sorted, schema-valid candidates', () => {
    for (let i = 0; i < 300; i++) {
      const res = mockIdentify({ imageBase64: `img-${i}-${'x'.repeat(i % 37)}` });
      expect(IdentifyResponseSchema.safeParse(res).success).toBe(true);
      const names = res.candidates.map((c) => c.scientificName);
      expect(new Set(names).size).toBe(3);
    }
  });

  it('is deterministic', () => {
    expect(mockIdentify({ imageBase64: 'abc123abc123' })).toEqual(
      mockIdentify({ imageBase64: 'abc123abc123' }),
    );
  });

  it.each([
    ['seed:basil', 'Basil'],
    ['my-basil.jpg', 'Basil'],
    ['seed:rosemary', 'Rosemary'],
    ['seed:rose', 'Rose'],
    ['seed:fiddle-leaf-fig', 'Fiddle-leaf Fig'],
    ['IMG_zz-plant.png', 'ZZ Plant'],
    ['seed:golden-pothos', 'Golden Pothos'],
  ])('ranks hint %s first', (hint, name) => {
    const res = mockIdentify({ imageBase64: 'whatever-image-data', hint });
    expect(res.candidates[0].commonName).toBe(name);
    expect(res.candidates[0].confidence).toBeGreaterThanOrEqual(0.85);
    expect(new Set(res.candidates.map((c) => c.commonName)).size).toBe(3);
  });
});

describe('mockBrief', () => {
  const input = {
    date: '2026-07-10',
    locationLabel: 'Lisbon, Portugal',
    weatherSummary: '34°/22°, dry, UV 9',
    items: [
      { plantId: 'a', kind: 'water' as const, reason: 'Hot, dry week on the balcony' },
      { plantId: 'b', kind: 'water' as const, reason: 'Due today' },
      { plantId: 'c', kind: 'skip' as const, reason: 'Soil was still wet yesterday' },
    ],
    alerts: [],
    plants: {
      a: { nickname: 'Basil', commonName: 'Basil', zoneName: 'Balcony' },
      b: { nickname: 'Rosie', commonName: 'Rose', zoneName: 'Balcony' },
      c: { nickname: '', commonName: 'Monstera', zoneName: 'Living room' },
    },
  };

  it('writes 2–4 specific sentences', () => {
    const out = mockBrief(input);
    expect(BriefCopySchema.safeParse(out).success).toBe(true);
    expect(out.headline).toBe('2 plants want water today.');
    expect(out.sentences.join(' ')).toMatch(/Basil and Rosie/);
    expect(out.sentences.join(' ')).toMatch(/Lisbon/);
  });

  it('leads with an alert headline', () => {
    const out = mockBrief({
      ...input,
      alerts: [
        {
          type: 'heatwave',
          severity: 'warning',
          zoneIds: ['z'],
          plantIds: ['a'],
          title: 'Heatwave on the Balcony',
        },
      ],
    });
    expect(out.headline).toBe('A hot one on the Balcony.');
  });

  it('handles a quiet day', () => {
    const out = mockBrief({ ...input, items: [], weatherSummary: '' });
    expect(BriefCopySchema.safeParse(out).success).toBe(true);
    expect(out.headline).toMatch(/quiet/);
  });
});

describe('mockAlertCopy', () => {
  it('produces one keyed, valid item per hit with per-plant advice', () => {
    const req: AlertCopyRequest = {
      hits: [
        {
          type: 'heatwave',
          severity: 'severe',
          zoneId: 'z-balcony',
          plantIds: ['p1', 'p2'],
          validFor: '2026-07-10',
          metric: { label: 'Max', value: 37, unit: '°C' },
        },
        {
          type: 'dry_air',
          severity: 'info',
          zoneId: 'z-living',
          plantIds: ['p3'],
          validFor: '2026-07-10',
          metric: { label: 'Humidity', value: 28, unit: '%' },
        },
      ],
      plants: [
        {
          id: 'p1',
          nickname: 'Basil',
          commonName: 'Basil',
          zoneName: 'Balcony',
          placement: balcony({ pot: { size: 'S', material: 'terracotta', drainage: true } }),
        },
        { id: 'p2', nickname: '', commonName: 'Rose', zoneName: 'Balcony', placement: balcony() },
        {
          id: 'p3',
          nickname: '',
          commonName: 'Calathea',
          zoneName: 'Living room',
          placement: placement({ nearby: 'heater' }),
        },
      ],
      zones: [
        { id: 'z-balcony', name: 'Balcony' },
        { id: 'z-living', name: 'Living room' },
      ],
    };
    const out = mockAlertCopy(req);
    expect(out).toHaveLength(2);
    for (const a of out) expect(AlertCopyItemSchema.safeParse(a).success).toBe(true);
    expect(out[0].key).toBe('heatwave:z-balcony:2026-07-10');
    expect(out[0].title).toBe('Heatwave on the Balcony');
    expect(out[0].message).toMatch(/37°C/);
    expect(Object.keys(out[0].perPlantAdvice).sort()).toEqual(['p1', 'p2']);
    expect(out[0].perPlantAdvice.p1).toMatch(/small or porous/);
    expect(out[1].title).toBe('Dry air in the Living room');
    expect(out[1].perPlantAdvice.p3).toMatch(/heater/);
  });
});
