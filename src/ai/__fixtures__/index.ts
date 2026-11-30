/** Shared test fixtures for src/ai tests (not a test file itself). */
import type { Placement } from '@/core/types';

import type { ChatContext, ChatPlant, ChatRequest, ClimateSummary, ProfileRequest } from '../schemas';

export const placement = (p: Partial<Placement> = {}): Placement => ({
  setting: 'indoor_window',
  window: { direction: 'E', distance: 'within_1m' },
  sunHours: '1_3',
  nearby: 'none',
  pot: { size: 'M', material: 'plastic', drainage: true },
  ...p,
});

export const balcony = (p: Partial<Placement> = {}): Placement =>
  placement({ setting: 'balcony', window: null, sunHours: '6_plus', ...p });

export const climate = (c: Partial<ClimateSummary> = {}): ClimateSummary => ({
  city: 'Lisbon, Portugal',
  hemisphere: 'north',
  season: 'summer',
  today: {
    date: '2026-07-10',
    tempMaxC: 27,
    tempMinC: 18,
    precipMm: 0,
    precipProbPct: 5,
    humidityMeanPct: 55,
    uvIndexMax: 8,
  },
  next3Days: [],
  text: 'Today 27°/18°C, dry.',
  ...c,
});

export const profileReq = (r: Partial<ProfileRequest> = {}): ProfileRequest => ({
  species: { commonName: 'Basil', scientificName: 'Ocimum basilicum' },
  placement: placement(),
  zoneName: 'Kitchen',
  climate: climate(),
  ...r,
});

const problems = [
  {
    symptom: 'Curling or cupped leaves',
    likelyCause: 'Heat stress, dry soil or aphids',
    fix: 'Water consistently and check for aphids.',
  },
  { symptom: 'Yellow lower leaves', likelyCause: 'Overwatering', fix: 'Let the top dry out.' },
  { symptom: 'Black spots on leaves', likelyCause: 'Downy mildew', fix: 'Remove spotted leaves.' },
];

const plant = (
  p: Partial<ChatPlant> & Pick<ChatPlant, 'id' | 'commonName' | 'zoneId' | 'zoneName'>,
): ChatPlant => ({
  nickname: '',
  scientificName: '',
  placement: placement(),
  nextDueInDays: 3,
  reminderType: 'water',
  lastWateredAt: null,
  recentEvents: [],
  profile: null,
  ...p,
});

export const chatContext = (over: Partial<ChatContext> = {}): ChatContext => ({
  today: '2026-07-10',
  city: 'Lisbon, Portugal',
  units: 'C',
  zones: [
    { id: 'z-living', name: 'Living room' },
    { id: 'z-balcony', name: 'Balcony' },
    { id: 'z-kitchen', name: 'Kitchen' },
    { id: 'z-bath', name: 'Bathroom' },
  ],
  plants: [
    plant({
      id: 'p-monstera',
      nickname: 'Monty',
      commonName: 'Monstera',
      scientificName: 'Monstera deliciosa',
      zoneId: 'z-living',
      zoneName: 'Living room',
      nextDueInDays: 2,
    }),
    plant({
      id: 'p-pothos',
      commonName: 'Golden Pothos',
      scientificName: 'Epipremnum aureum',
      zoneId: 'z-living',
      zoneName: 'Living room',
      nextDueInDays: 0,
    }),
    plant({
      id: 'p-basil',
      commonName: 'Basil',
      scientificName: 'Ocimum basilicum',
      zoneId: 'z-balcony',
      zoneName: 'Balcony',
      placement: balcony({ pot: { size: 'S', material: 'terracotta', drainage: true } }),
      nextDueInDays: -1,
      lastWateredAt: '2026-07-07T08:00:00.000Z',
      recentEvents: [
        { type: 'checked', soilReading: 'bone_dry', at: '2026-07-09T08:00:00.000Z' },
        { type: 'watered', soilReading: null, at: '2026-07-07T08:00:00.000Z' },
      ],
      profile: {
        lightNeed: 'full_sun',
        droughtTolerance: 'low',
        rotRisk: 'medium',
        humidityNeed: 'medium',
        idealTempC: { min: 16, max: 32 },
        checkMethod: 'Finger test: water when the top 1–2 cm feel dry.',
        commonProblems: problems,
      },
    }),
    plant({
      id: 'p-rosemary',
      commonName: 'Rosemary',
      scientificName: 'Salvia rosmarinus',
      zoneId: 'z-balcony',
      zoneName: 'Balcony',
      placement: balcony(),
      nextDueInDays: 1,
    }),
    plant({
      id: 'p-rose',
      commonName: 'Rose',
      scientificName: 'Rosa spp.',
      zoneId: 'z-balcony',
      zoneName: 'Balcony',
      placement: balcony(),
      nextDueInDays: 4,
    }),
    plant({
      id: 'p-aloe',
      commonName: 'Aloe Vera',
      scientificName: 'Aloe vera',
      zoneId: 'z-kitchen',
      zoneName: 'Kitchen',
      placement: placement({ sunHours: '1_3' }),
      nextDueInDays: 9,
    }),
    plant({
      id: 'p-fern',
      commonName: 'Boston Fern',
      scientificName: 'Nephrolepis exaltata',
      zoneId: 'z-bath',
      zoneName: 'Bathroom',
      placement: placement({ nearby: 'heater' }),
      nextDueInDays: 0,
      reminderType: 'check',
    }),
  ],
  weather: {
    summary: 'Hot and dry.',
    days: [
      {
        date: '2026-07-10',
        tempMaxC: 34,
        tempMinC: 22,
        precipMm: 0,
        precipProbPct: 5,
        windGustMaxKmh: 20,
        uvIndexMax: 9,
        humidityMeanPct: 32,
      },
    ],
  },
  ...over,
});

export const chatReq = (
  text: string,
  ctx: ChatContext = chatContext(),
  history: ChatRequest['messages'] = [],
): ChatRequest => ({
  messages: [...history, { role: 'user', content: text }],
  context: ctx,
});
