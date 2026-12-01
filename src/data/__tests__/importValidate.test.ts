import type { AppData, Settings } from '@/core/types';

import { defaultSettings, emptyAppData } from '../defaults';
import { ImportError, parseImport } from '../importValidate';
import { createDemoSeed, DEMO_LOCATION } from '../seed';

const NOW = new Date('2026-12-01T09:30:00Z');
const mine: Settings = { ...defaultSettings('dev_mine'), onboarded: true };
const theirs: Settings = {
  ...defaultSettings('dev_theirs'),
  onboarded: true,
  location: DEMO_LOCATION,
  units: 'F',
  weatherScenario: 'storm',
  briefTime: '07:45',
};

/** What "Export as JSON" writes: the whole AppData snapshot. */
function exported(): AppData {
  const data: AppData = { ...emptyAppData(theirs), ...createDemoSeed(NOW, theirs) };
  return JSON.parse(JSON.stringify(data));
}

describe('parseImport', () => {
  it('round-trips a real export, keeping this device id', () => {
    const file = exported();
    const out = parseImport(file, mine);
    expect(out.plants).toEqual(file.plants);
    expect(out.zones).toEqual(file.zones);
    expect(out.profiles).toEqual(file.profiles);
    expect(out.events).toEqual(file.events);
    expect(out.settings).toEqual({ ...theirs, deviceId: 'dev_mine' });
  });

  it.each([
    ['not an object', 'nope'],
    ['an array', []],
    ['no plants list', { hello: 'world' }],
    ['an unknown schema version', { ...exported(), schemaVersion: 7 }],
  ])('refuses %s', (_label, raw) => {
    expect(() => parseImport(raw, mine)).toThrow(ImportError);
    expect(() => parseImport(raw, mine)).toThrow(/doesn’t look like a Leafnote export/);
  });

  it('refuses a plant without a placement (used to brick the app on every launch)', () => {
    expect(() => parseImport({ plants: [{ id: 'x', nickname: 'X' }] }, mine)).toThrow(
      'That file doesn’t look like a Leafnote export (plant 1 is incomplete).',
    );
  });

  it('refuses a plant whose spot is missing, bad events and bad profiles', () => {
    const file = exported();
    expect(() => parseImport({ ...file, zones: file.zones.slice(1) }, mine)).toThrow(/has no spot/);
    const events = [...file.events];
    events[3] = { ...events[3], type: 'danced' as never };
    expect(() => parseImport({ ...file, events }, mine)).toThrow(/care event 4 is incomplete/);
    const profiles = [{ ...file.profiles[0], baseWaterIntervalDays: null as never }];
    expect(() => parseImport({ ...file, profiles }, mine)).toThrow(/care plan 1 is incomplete/);
    expect(() => parseImport({ ...file, plants: [file.plants[0], file.plants[0]] }, mine)).toThrow(
      /duplicate/,
    );
  });

  it('drops invalid derived records and history of unknown plants instead of refusing', () => {
    const file = exported();
    const out = parseImport(
      {
        ...file,
        alerts: [{ id: 'junk' }],
        actionLog: [{ id: 'junk', undo: { upsertPlants: [{}] } }],
        inbox: [42],
        brief: { headline: 1 },
        events: [...file.events, { ...file.events[0], id: 'ghost', plantId: 'gone' }],
      },
      mine,
    );
    expect(out.alerts).toEqual([]);
    expect(out.actionLog).toEqual([]);
    expect(out.inbox).toEqual([]);
    expect(out.brief).toBeNull();
    expect(out.events.some((e) => e.id === 'ghost')).toBe(false);
  });

  it('takes each valid setting from the file and keeps ours for invalid ones', () => {
    const file = exported();
    const out = parseImport(
      { ...file, settings: { ...file.settings, units: 'K', briefTime: '25:00', location: { id: 1 } } },
      mine,
    );
    expect(out.settings.units).toBe(mine.units);
    expect(out.settings.briefTime).toBe(mine.briefTime);
    expect(out.settings.location).toBe(mine.location);
    expect(out.settings.weatherScenario).toBe('storm');
    expect(out.settings.deviceId).toBe('dev_mine');
  });

  it('accepts an empty but well-formed export', () => {
    const out = parseImport({ plants: [] }, mine);
    expect(out.plants).toEqual([]);
    expect(out.settings).toEqual(mine);
  });
});
