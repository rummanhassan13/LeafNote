import { alertAdvice, templateAlertCopy, zonePhrase, type AlertCopyContext } from '../copy';
import { makePlant, makeZone, placement, TODAY } from '../../__tests__/fixtures';
import type { AlertHit, AlertType, Plant } from '../../types';

const basil = makePlant({ id: 'basil', nickname: 'Basil' });
const rose = makePlant({ id: 'rose', nickname: 'Rose', zoneId: 'z-garden', setting: 'outdoor_ground' });
const fern = makePlant({ id: 'fern', nickname: 'Fern', zoneId: 'z-living', setting: 'indoor_window' });
const plants: Plant[] = [basil, rose, fern];

const ctx: AlertCopyContext = {
  plantsById: Object.fromEntries(plants.map((p) => [p.id, p])),
  zonesById: {
    'z-balcony': makeZone(),
    'z-garden': makeZone({ id: 'z-garden', name: 'Garden' }),
    'z-living': makeZone({ id: 'z-living', name: 'Living room' }),
  },
  today: TODAY,
};

const hit = (o: Partial<AlertHit>): AlertHit => ({
  type: 'heatwave',
  severity: 'warning',
  zoneId: 'z-balcony',
  plantIds: ['basil'],
  validFor: TODAY,
  metric: { label: 'High', value: 37, unit: '°C' },
  ...o,
});

describe('zonePhrase', () => {
  it('reads naturally for common zone names', () => {
    expect(zonePhrase(makeZone({ name: 'Balcony' }), 'outside')).toBe('on the balcony');
    expect(zonePhrase(makeZone({ name: 'Garden' }), 'outside')).toBe('in the garden');
    expect(zonePhrase(makeZone({ name: 'Kitchen windowsill' }), 'x')).toBe('on the kitchen windowsill');
    expect(zonePhrase(makeZone({ name: "Mia's room" }), 'x')).toBe("in Mia's room");
    expect(zonePhrase(makeZone({ name: 'The Patio' }), 'x')).toBe('on The Patio');
    expect(zonePhrase(makeZone({ name: 'Back NW Corner' }), 'x')).toBe('in Back NW Corner');
    expect(zonePhrase(makeZone({ name: '  ' }), 'outside')).toBe('outside');
    expect(zonePhrase(undefined, 'indoors')).toBe('indoors');
  });
});

describe('templateAlertCopy', () => {
  it('heatwave today on the balcony', () => {
    const copy = templateAlertCopy(hit({}), ctx);
    expect(copy.title).toBe('Heatwave on the balcony');
    expect(copy.message).toBe('37° today. Basil will feel it most.');
    expect(copy.advice).toEqual([
      'Water early in the morning',
      'Give them afternoon shade',
      'Hold off on fertilising',
    ]);
    expect(copy.perPlantAdvice).toEqual({ basil: 'Water Basil early and give it some afternoon shade.' });
  });

  it('names the day for later alerts and converts to °F when asked', () => {
    const copy = templateAlertCopy(hit({ validFor: '2026-07-17', plantIds: ['basil', 'rose'] }), {
      ...ctx,
      units: 'F',
    });
    expect(copy.title).toBe('Heatwave Friday on the balcony');
    expect(copy.message).toBe('99° on Friday. Basil and Rose will feel it most.');
  });

  it('cold snap tomorrow in the garden', () => {
    const copy = templateAlertCopy(
      hit({
        type: 'cold_snap',
        zoneId: 'z-garden',
        plantIds: ['rose'],
        validFor: '2026-07-16',
        metric: { label: 'Low', value: 2, unit: '°C' },
      }),
      ctx,
    );
    expect(copy.title).toBe('Cold snap tomorrow in the garden');
    expect(copy.message).toBe("Down to 2° tomorrow. Rose won't like it.");
    expect(copy.advice).toContain('Cover outdoor plants overnight');
    expect(copy.perPlantAdvice.rose).toBe('Cover Rose overnight.');
  });

  it('cold near the glass for window plants', () => {
    const copy = templateAlertCopy(
      hit({
        type: 'cold_snap',
        zoneId: 'z-living',
        plantIds: ['fern'],
        metric: { label: 'Low', value: 1, unit: '°C' },
      }),
      ctx,
    );
    expect(copy.title).toBe('Cold snap in the living room');
    expect(copy.message).toBe("Down to 1° outside today, colder still near the glass. Fern won't like it.");
    expect(copy.advice[0]).toBe('Move plants away from the glass tonight');
    expect(copy.perPlantAdvice.fern).toBe('Move Fern away from the glass tonight.');
  });

  it('cold snap per-plant advice for pots', () => {
    const copy = templateAlertCopy(
      hit({ type: 'cold_snap', metric: { label: 'Low', value: 4, unit: '°C' } }),
      ctx,
    );
    expect(copy.perPlantAdvice.basil).toBe('Bring Basil inside overnight.');
  });

  const cases: [AlertType, AlertHit['metric'], string, string, string][] = [
    [
      'heavy_rain',
      { label: 'Rain', value: 22.4, unit: 'mm' },
      'Heavy rain on the balcony',
      '22 mm of rain expected today. Basil could get waterlogged.',
      'Skip watering',
    ],
    [
      'strong_wind',
      { label: 'Gusts', value: 61.6, unit: 'km/h' },
      'Strong wind on the balcony',
      'Gusts up to 62 km/h today. Basil is most exposed.',
      'Stake tall plants',
    ],
    [
      'dry_air',
      { label: 'Humidity', value: 24, unit: '%' },
      'Dry air on the balcony',
      'Humidity drops to 24% today. Basil will miss the humidity.',
      'Mist the leaves in the morning',
    ],
    [
      'high_uv',
      { label: 'UV', value: 9.2, unit: '' },
      'High UV on the balcony',
      'UV index 9 today. Basil could scorch in the midday sun.',
      'Shade the leaves around midday',
    ],
  ];
  it.each(cases)('%s copy', (type, metric, title, message, advice) => {
    const copy = templateAlertCopy(hit({ type, metric }), ctx);
    expect(copy.title).toBe(title);
    expect(copy.message).toBe(message);
    expect(copy.advice).toContain(advice);
    expect(copy.perPlantAdvice.basil).toMatch(/Basil/);
  });

  it('per-plant advice differs for plants in the ground', () => {
    const rain = templateAlertCopy(hit({ type: 'heavy_rain', zoneId: 'z-garden', plantIds: ['rose'] }), ctx);
    expect(rain.perPlantAdvice.rose).toBe('Skip watering Rose.');
    expect(templateAlertCopy(hit({ type: 'heavy_rain' }), ctx).perPlantAdvice.basil).toBe(
      'Skip watering Basil and empty its saucer.',
    );
    const wind = templateAlertCopy(hit({ type: 'strong_wind', zoneId: 'z-garden', plantIds: ['rose'] }), ctx);
    expect(wind.perPlantAdvice.rose).toBe("Stake Rose if it's tall.");
    expect(templateAlertCopy(hit({ type: 'strong_wind' }), ctx).perPlantAdvice.basil).toBe(
      'Move Basil somewhere sheltered.',
    );
  });

  it('uses plural verbs for several plants', () => {
    const copy = templateAlertCopy(hit({ type: 'strong_wind', plantIds: ['basil', 'rose'] }), ctx);
    expect(copy.message).toContain('Basil and Rose are most exposed.');
  });

  it('copes with unknown plants and zones', () => {
    const copy = templateAlertCopy(hit({ zoneId: 'nope', plantIds: ['ghost'] }), ctx);
    expect(copy.title).toBe('Heatwave outside');
    expect(copy.message).toBe('37° today.');
    expect(copy.perPlantAdvice).toEqual({});
    const indoors = templateAlertCopy(
      hit({
        type: 'dry_air',
        zoneId: 'nope',
        plantIds: ['fern'],
        metric: { label: 'Humidity', value: 25, unit: '%' },
      }),
      ctx,
    );
    expect(indoors.title).toBe('Dry air indoors');
  });

  it('never uses emoji or exclamation marks', () => {
    for (const type of [
      'heatwave',
      'heavy_rain',
      'strong_wind',
      'cold_snap',
      'dry_air',
      'high_uv',
    ] as AlertType[]) {
      const copy = templateAlertCopy(hit({ type, plantIds: ['basil', 'rose', 'fern'] }), ctx);
      const text = [copy.title, copy.message, ...copy.advice, ...Object.values(copy.perPlantAdvice)].join(
        ' ',
      );
      expect(text).not.toMatch(/[!\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u);
    }
  });
});

describe('alertAdvice', () => {
  it('has an indoor variant for cold snaps only', () => {
    expect(alertAdvice('cold_snap', true)).not.toEqual(alertAdvice('cold_snap'));
    expect(alertAdvice('heatwave', true)).toEqual(alertAdvice('heatwave'));
    expect(placement('indoor').pot).not.toBeNull();
  });
});
