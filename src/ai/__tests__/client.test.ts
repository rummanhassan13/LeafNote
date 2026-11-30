import type { AppData, PlantSchedule, WeatherSnapshot } from '@/core/types';

import { chatReq, profileReq } from '../__fixtures__';
import { buildChatContext, buildClimateSummary, createAIClient, type FetchLike } from '../client';
import { ChatContextSchema, ClimateSummarySchema, type ChatEvent } from '../schemas';

type Res = Awaited<ReturnType<FetchLike>>;

const jsonRes = (body: unknown, status = 200): Res => ({
  ok: status >= 200 && status < 300,
  status,
  text: async () => JSON.stringify(body),
  body: null,
});

function streamRes(lines: string, chunkSize: number): Res {
  const bytes = new TextEncoder().encode(lines);
  return {
    ok: true,
    status: 200,
    text: async () => lines,
    body: new ReadableStream<Uint8Array>({
      start(c) {
        for (let i = 0; i < bytes.length; i += chunkSize) c.enqueue(bytes.slice(i, i + chunkSize));
        c.close();
      },
    }),
  };
}

async function collect(it: AsyncIterable<ChatEvent>): Promise<ChatEvent[]> {
  const out: ChatEvent[] = [];
  for await (const e of it) out.push(e);
  return out;
}

const failing: FetchLike = async () => {
  throw new TypeError('Network request failed');
};

describe('createAIClient fallbacks', () => {
  it('falls back to the mock on network errors', async () => {
    const fallbacks: string[] = [];
    const client = createAIClient({
      deviceId: 'dev-1',
      fetchImpl: failing,
      onFallback: (e) => fallbacks.push(e),
    });
    const id = await client.identify({ imageBase64: 'x'.repeat(40), hint: 'seed:basil' });
    expect(id.source).toBe('mock');
    expect(id.candidates[0].commonName).toBe('Basil');
    expect((await client.profile(profileReq())).source).toBe('mock');
    expect((await client.health()).mock).toBe(true);
    const events = await collect(client.chat(chatReq('watered the basil')));
    expect(events[events.length - 1]).toEqual({ type: 'done', source: 'mock' });
    expect(events.some((e) => e.type === 'action')).toBe(true);
    expect(fallbacks).toEqual(['identify', 'profile', 'health', 'chat']);
  });

  it('falls back on non-2xx and schema-invalid responses', async () => {
    const c1 = createAIClient({ deviceId: 'd', fetchImpl: async () => jsonRes({ error: 'x' }, 500) });
    expect(
      (
        await c1.brief({
          input: {
            date: '2026-07-10',
            locationLabel: 'L',
            weatherSummary: '',
            items: [],
            alerts: [],
            plants: {},
          },
        })
      ).source,
    ).toBe('mock');
    const c2 = createAIClient({ deviceId: 'd', fetchImpl: async () => jsonRes({ candidates: [] }) });
    expect((await c2.identify({ imageBase64: 'y'.repeat(40) })).source).toBe('mock');
  });

  it('uses server responses and sends the device id', async () => {
    const calls: { url: string; headers: Record<string, string> }[] = [];
    const client = createAIClient({
      baseUrl: 'http://10.0.0.2:8081/',
      deviceId: 'dev-42',
      fetchImpl: async (url, init) => {
        calls.push({ url, headers: init.headers });
        return jsonRes({ provider: 'google', model: 'gemini-3.5-flash', mock: false });
      },
    });
    expect(await client.health()).toEqual({ provider: 'google', model: 'gemini-3.5-flash', mock: false });
    expect(calls[0].url).toBe('http://10.0.0.2:8081/api/health');
    expect(calls[0].headers['x-device-id']).toBe('dev-42');
  });

  it('rethrows aborts instead of falling back', async () => {
    const ctrl = new AbortController();
    ctrl.abort();
    const client = createAIClient({ deviceId: 'd', fetchImpl: failing });
    await expect(client.identify({ imageBase64: 'z'.repeat(40) }, { signal: ctrl.signal })).rejects.toThrow(
      'Aborted',
    );
  });
});

describe('createAIClient chat streaming', () => {
  const serverEvents: ChatEvent[] = [
    { type: 'tool', name: 'getPlant' },
    { type: 'text', delta: 'Logging ' },
    { type: 'text', delta: 'that — done ✓.' },
    {
      type: 'action',
      id: 'call_1',
      action: { kind: 'logCare', plantIds: ['p-basil'], eventType: 'watered' },
      summary: 'Logged watering for Basil',
    },
    { type: 'done', source: 'ai' },
  ];
  const body = serverEvents.map((e) => JSON.stringify(e)).join('\n') + '\n';

  it.each([1, 3, 17, 4096])('parses NDJSON incrementally (chunk size %i)', async (size) => {
    const client = createAIClient({ deviceId: 'd', fetchImpl: async () => streamRes(body, size) });
    expect(await collect(client.chat(chatReq('watered the basil')))).toEqual(serverEvents);
  });

  it('falls back to text() when the body is not streamable', async () => {
    const client = createAIClient({
      deviceId: 'd',
      fetchImpl: async () => ({ ...streamRes(body, 10), body: null }),
    });
    expect(await collect(client.chat(chatReq('watered the basil')))).toEqual(serverEvents);
  });

  it('skips invalid lines and appends done if missing', async () => {
    const partial = '{"type":"text","delta":"Hi"}\n{"type":"bogus"}\nnot json\n';
    const client = createAIClient({ deviceId: 'd', fetchImpl: async () => streamRes(partial, 5) });
    expect(await collect(client.chat(chatReq('hi')))).toEqual([
      { type: 'text', delta: 'Hi' },
      { type: 'done', source: 'ai' },
    ]);
  });

  it('uses the mock when the stream is empty or errors before any event', async () => {
    const empty = createAIClient({ deviceId: 'd', fetchImpl: async () => streamRes('', 5) });
    const events = await collect(empty.chat(chatReq('hi')));
    expect(events[events.length - 1]).toEqual({ type: 'done', source: 'mock' });

    const http = createAIClient({ deviceId: 'd', fetchImpl: async () => jsonRes({ error: 'busy' }, 429) });
    const ev2 = await collect(http.chat(chatReq('hi')));
    expect(ev2[ev2.length - 1]).toEqual({ type: 'done', source: 'mock' });
  });
});

describe('context builders', () => {
  const weather: WeatherSnapshot = {
    locationKey: '38.7,-9.1',
    fetchedAt: '2026-07-10T06:00:00.000Z',
    source: 'fixture',
    scenario: 'normal',
    timezone: 'Europe/Lisbon',
    today: '2026-07-10',
    daily: [
      '2026-07-08',
      '2026-07-09',
      '2026-07-10',
      '2026-07-11',
      '2026-07-12',
      '2026-07-13',
      '2026-07-14',
    ].map((date, i) => ({
      date,
      tempMaxC: 28 + i,
      tempMinC: 18,
      precipMm: i === 4 ? 6 : 0,
      precipProbPct: i === 4 ? 80 : 5,
      windGustMaxKmh: 20,
      uvIndexMax: 8,
      et0Mm: 5,
      humidityMeanPct: 50,
    })),
    rainLast24hMm: 0,
    rainNext12h: { mm: 0, probabilityPct: 5 },
    current: { tempC: 25, humidityPct: 50 },
  };

  const data: AppData = {
    schemaVersion: 1,
    settings: {
      onboarded: true,
      location: {
        id: 'l',
        label: 'Lisbon, Portugal',
        lat: 38.7,
        lon: -9.1,
        timezone: 'Europe/Lisbon',
        hemisphere: 'north',
      },
      briefTime: '08:00',
      units: 'C',
      notificationsEnabled: true,
      weatherScenario: 'live',
      deviceId: 'dev',
      theme: 'system',
    },
    zones: [{ id: 'z1', name: 'Balcony', defaultSetting: 'balcony', createdAt: '2026-01-01T00:00:00.000Z' }],
    plants: [
      {
        id: 'p1',
        nickname: 'Basil',
        species: { commonName: 'Basil', scientificName: 'Ocimum basilicum', source: 'ai' },
        zoneId: 'z1',
        placement: profileReq().placement,
        photoUris: [],
        createdAt: '2026-01-01T00:00:00.000Z',
        status: 'active',
      },
      {
        id: 'p2',
        nickname: 'Old',
        species: { commonName: 'Fern', scientificName: '', source: 'user' },
        zoneId: 'z1',
        placement: profileReq().placement,
        photoUris: [],
        createdAt: '2026-01-01T00:00:00.000Z',
        status: 'archived',
      },
    ],
    profiles: [],
    events: Array.from({ length: 14 }, (_, i) => ({
      id: `e${i}`,
      plantId: 'p1',
      type: i % 2 ? ('watered' as const) : ('checked' as const),
      soilReading: i % 2 ? null : ('dry' as const),
      note: 'private note',
      at: `2026-07-0${(i % 9) + 1}T08:00:00.000Z`,
      source: 'user' as const,
    })),
    alerts: [],
    actionLog: [],
    inbox: [],
    brief: null,
  };
  const schedules: Record<string, PlantSchedule> = {
    p1: {
      plantId: 'p1',
      nextWaterAt: '2026-07-11T08:00:00.000Z',
      reminderType: 'water',
      status: 'ok',
      dueInDays: 1,
      season: 'summer',
      baseIntervalDays: 2,
      learnedFactor: 1,
      weatherFactor: 1,
      intervalDays: 2,
      lastWateredAt: '2026-07-08T08:00:00.000Z',
      explanation: [],
    },
  };

  it('buildChatContext is schema-valid, active-only, capped, coordinate-free', () => {
    const ctx = buildChatContext(data, schedules, weather);
    expect(ChatContextSchema.safeParse(ctx).success).toBe(true);
    expect(ctx.plants.map((p) => p.id)).toEqual(['p1']);
    expect(ctx.plants[0]).toMatchObject({
      zoneName: 'Balcony',
      nextDueInDays: 1,
      lastWateredAt: '2026-07-08T08:00:00.000Z',
    });
    expect(ctx.plants[0].recentEvents).toHaveLength(10);
    expect(ctx.today).toBe('2026-07-10');
    expect(ctx.weather?.days[0].date).toBe('2026-07-08');
    const json = JSON.stringify(ctx);
    expect(json).not.toMatch(/38\.7|-9\.1|"lat"|"lon"|private note/);
  });

  it('buildChatContext works without weather or schedules', () => {
    const ctx = buildChatContext(data, {}, null, new Date('2026-07-10T23:30:00Z'));
    expect(ctx.weather).toBeNull();
    expect(ctx.today).toBe('2026-07-11'); // Lisbon is UTC+1 in summer
    expect(ctx.plants[0].nextDueInDays).toBeNull();
  });

  it('buildClimateSummary has city + summary, no coordinates', () => {
    const c = buildClimateSummary(data.settings.location!, weather, 'summer');
    expect(ClimateSummarySchema.safeParse(c).success).toBe(true);
    expect(c.today?.date).toBe('2026-07-10');
    expect(c.next3Days.map((d) => d.date)).toEqual(['2026-07-11', '2026-07-12', '2026-07-13']);
    expect(c.text).toMatch(/Today 30°\/18°C/);
    expect(JSON.stringify(c)).not.toMatch(/38\.7|-9\.1|"lat"|"lon"/);
    expect(buildClimateSummary(data.settings.location!, null, 'winter')).toMatchObject({
      today: null,
      next3Days: [],
      text: '',
    });
  });
});
