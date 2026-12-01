import { chatContext, chatReq } from '../__fixtures__';
import { mockChatEvents, mockChatStream, runMockChat } from '../mock/chat';
import { ChatEventSchema, type ChatContext } from '../schemas';

const run = (text: string, ctx?: ChatContext, history?: Parameters<typeof chatReq>[2]) =>
  runMockChat(chatReq(text, ctx, history));

describe('mock chat: action intents', () => {
  it('moves a plant to a new zone by common name', () => {
    const r = run('I moved the monstera to the bedroom');
    expect(r.actions).toEqual([
      expect.objectContaining({
        action: { kind: 'movePlant', plantId: 'p-monstera', toZoneName: 'Bedroom' },
        summary: 'Moved Monty to Bedroom',
      }),
    ]);
    expect(r.text).toMatch(/Bedroom/);
  });

  it('moves a plant to an existing zone by nickname', () => {
    const r = run('I moved Monty to the kitchen');
    expect(r.actions[0].action).toEqual({ kind: 'movePlant', plantId: 'p-monstera', toZoneId: 'z-kitchen' });
  });

  it('moves into an existing zone with a placement hint', () => {
    const r = run('I put the rosemary on the windowsill in the kitchen');
    expect(r.actions[0].action).toMatchObject({
      kind: 'movePlant',
      plantId: 'p-rosemary',
      toZoneId: 'z-kitchen',
      placement: { setting: 'indoor_window', window: { distance: 'sill' } },
    });
  });

  it('logs watering for every plant in a zone', () => {
    const r = run('Watered all balcony plants');
    expect(r.actions).toHaveLength(1);
    expect(r.actions[0].action).toEqual({
      kind: 'logCare',
      plantIds: ['p-basil', 'p-rosemary', 'p-rose'],
      eventType: 'watered',
    });
    expect(r.actions[0].summary).toBe('Logged watering for 3 Balcony plants');
  });

  it.each([
    ['watered the basil', ['p-basil'], 'watered'],
    ['fed the rose', ['p-rose'], 'fertilized'],
    ['I fertilized the roses today', ['p-rose'], 'fertilized'],
    ['rotated the pothos', ['p-pothos'], 'rotated'],
    ['repotted the monstera', ['p-monstera'], 'repotted'],
    [
      'watered everything',
      ['p-monstera', 'p-pothos', 'p-basil', 'p-rosemary', 'p-rose', 'p-aloe', 'p-fern'],
      'watered',
    ],
  ])('"%s" → logCare', (text, plantIds, eventType) => {
    const r = run(text);
    expect(r.actions[0].action).toMatchObject({ kind: 'logCare', plantIds, eventType });
  });

  it('does not confuse rose with rosemary', () => {
    expect(run('watered the rosemary').actions[0].action).toMatchObject({ plantIds: ['p-rosemary'] });
    expect(run('watered the rose').actions[0].action).toMatchObject({ plantIds: ['p-rose'] });
  });

  it('records soil readings on checks', () => {
    const r = run('checked the fern, soil still wet');
    expect(r.actions[0].action).toEqual({
      kind: 'logCare',
      plantIds: ['p-fern'],
      eventType: 'checked',
      soilReading: 'still_wet',
    });
  });

  it('repot into terracotta also updates the pot', () => {
    const r = run('repotted the aloe into a terracotta pot');
    expect(r.actions.map((a) => a.action.kind)).toEqual(['logCare', 'updatePlacement']);
    expect(r.actions[1].action).toMatchObject({ placement: { pot: { material: 'terracotta' } } });
  });

  it('snoozes with a day count', () => {
    expect(run('snooze the pothos for 2 days').actions[0].action).toEqual({
      kind: 'snooze',
      plantIds: ['p-pothos'],
      days: 2,
    });
    expect(run('Can you snooze the fern for a week?').actions[0].action).toMatchObject({ days: 7 });
  });

  it('updates placement for sun hours and heater', () => {
    expect(run('the aloe now gets 6+ hours of sun').actions[0].action).toEqual({
      kind: 'updatePlacement',
      plantId: 'p-aloe',
      placement: { sunHours: '6_plus' },
    });
    expect(run('moved the fern away from the heater').actions[0].action).toEqual({
      kind: 'updatePlacement',
      plantId: 'p-fern',
      placement: { nearby: 'none' },
    });
  });

  it('regenerates a profile', () => {
    const r = run("regenerate the rose's plan");
    expect(r.actions[0].action).toEqual({ kind: 'regenerateProfile', plantId: 'p-rose' });
    expect(r.actions[0].summary).toBe("Regenerating Rose's care plan");
  });

  it('resolves "it" from earlier messages', () => {
    const r = run('watered it', undefined, [
      { role: 'user', content: 'why is my rosemary drooping?' },
      { role: 'assistant', content: 'Check the soil.' },
    ]);
    expect(r.actions[0].action).toMatchObject({ kind: 'logCare', plantIds: ['p-rosemary'] });
  });

  it('asks which plant when ambiguous instead of guessing', () => {
    const ctx = chatContext();
    ctx.plants.push({ ...ctx.plants[2], id: 'p-basil2', zoneId: 'z-kitchen', zoneName: 'Kitchen' });
    const r = run('watered the basil', ctx);
    expect(r.actions).toHaveLength(0);
    expect(r.text).toMatch(/Which one/);
    const scoped = run('watered the basil on the balcony', ctx);
    expect(scoped.actions[0].action).toMatchObject({ plantIds: ['p-basil'] });
  });

  it('asks which plant when none is named', () => {
    const r = run('I watered');
    expect(r.actions).toHaveLength(0);
    expect(r.text).toMatch(/Which plant/);
  });

  it('never proposes actions for questions', () => {
    expect(run('Should I move the monstera to the bedroom?').actions).toHaveLength(0);
    expect(run('What needs water today?').actions).toHaveLength(0);
  });
});

describe('mock chat: answers', () => {
  it('diagnoses from profile problems, history and weather, with a nursery suggestion', () => {
    const r = run('Why are my basil leaves curling?');
    expect(r.actions).toHaveLength(0);
    expect(r.text).toMatch(/heat stress/i);
    expect(r.text).toMatch(/last watered 3 days ago/);
    expect(r.text).toMatch(/bone dry/);
    expect(r.text).toMatch(/34°C/);
    expect(r.text).toMatch(/nursery or plant clinic/);
    expect(r.tools).toEqual(expect.arrayContaining(['getPlant', 'getWeather']));
  });

  it('never invents history when there are no events', () => {
    const r = run('Why are the monstera leaves turning yellow?');
    expect(r.text).toMatch(/don't see any care logged for Monty/);
    expect(r.text).not.toMatch(/last watered/);
    expect(r.text).toMatch(/overwatering/i);
  });

  it('flags serious issues for a nursery visit', () => {
    const r = run('my rose has black spots and some bugs');
    expect(r.text).toMatch(/black spot/i);
    expect(r.text).toMatch(/nursery or plant clinic to confirm/);
  });

  it('uses °F when the user prefers it', () => {
    const r = run('Why are my basil leaves curling?', chatContext({ units: 'F' }));
    expect(r.text).toMatch(/93°F/);
  });

  it('summarises what needs water today', () => {
    const r = run('what needs water today?');
    expect(r.text).toMatch(/water Basil on the balcony and Golden Pothos in the living room/);
    expect(r.text).toMatch(/Boston Fern in the bathroom a soil check/);
    expect(r.text).toMatch(/overdue/);
    expect(r.text).toMatch(/Tomorrow: Rosemary/);
  });

  it('says when nothing is due', () => {
    const ctx = chatContext();
    ctx.plants = ctx.plants.map((p) => ({ ...p, nextDueInDays: 5 }));
    expect(run('what needs water today?', ctx).text).toMatch(/Nothing needs water today/);
  });

  it('falls back helpfully', () => {
    const r = run('hello');
    expect(r.text).toMatch(/^Hi!/);
    expect(r.text).toMatch(/What needs water today/);
  });
});

describe('mock chat: events', () => {
  it('emits valid events: tools, text chunks, actions, done', () => {
    const events = mockChatEvents(chatReq('Watered all balcony plants'));
    for (const e of events) expect(ChatEventSchema.safeParse(e).success).toBe(true);
    expect(events.filter((e) => e.type === 'text').length).toBeGreaterThan(1);
    expect(events.filter((e) => e.type === 'action')).toHaveLength(1);
    expect(events[events.length - 1]).toEqual({ type: 'done', source: 'mock' });
    const text = events.map((e) => (e.type === 'text' ? e.delta : '')).join('');
    expect(text).toBe(runMockChat(chatReq('Watered all balcony plants')).text);
  });

  it('streams asynchronously', async () => {
    const out = [];
    for await (const e of mockChatStream(chatReq('hi'))) out.push(e);
    expect(out[out.length - 1]).toEqual({ type: 'done', source: 'mock' });
  });
});
