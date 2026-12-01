/**
 * Zod 4 schemas for every AI endpoint (request + response) and the chat event
 * stream. Shared by the server handlers, the client and the mock provider.
 *
 * Requests use Zod's default "strip" mode for objects, so unknown keys (e.g. a
 * stray `lat`/`lon`) are dropped during parsing and can never reach a prompt.
 */
import { z } from 'zod';

import type {
  AlertHit,
  BriefInput,
  CommonProblem,
  Placement,
  PlantProfile,
  ProposedAction,
} from '@/core/types';

/* -------------------------------------------------------------------------- */
/* Primitives mirroring src/core/types.ts                                      */
/* -------------------------------------------------------------------------- */

export const SourceSchema = z.enum(['ai', 'mock']);
export type AISource = z.infer<typeof SourceSchema>;

export const ISODateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD');
export const IdSchema = z.string().min(1).max(128);

export const SettingSchema = z.enum(['indoor', 'indoor_window', 'balcony', 'outdoor_ground', 'outdoor_pot']);
export const WindowDirectionSchema = z.enum(['N', 'E', 'S', 'W', 'unsure']);
export const WindowDistanceSchema = z.enum(['sill', 'within_1m', 'across_room']);
export const SunHoursSchema = z.enum(['none', '1_3', '3_6', '6_plus']);
export const NearbySourceSchema = z.enum(['ac', 'heater', 'none']);
export const PotSizeSchema = z.enum(['S', 'M', 'L']);
export const PotMaterialSchema = z.enum(['plastic', 'terracotta', 'ceramic', 'grow_bag']);
export const SeasonSchema = z.enum(['spring', 'summer', 'autumn', 'winter']);
export const HemisphereSchema = z.enum(['north', 'south']);
export const LightNeedSchema = z.enum(['low', 'medium', 'bright_indirect', 'full_sun']);
export const LevelSchema = z.enum(['low', 'medium', 'high']);
export const SoilReadingSchema = z.enum(['bone_dry', 'dry', 'slightly_damp', 'still_wet']);
export const CareEventTypeSchema = z.enum([
  'watered',
  'checked',
  'fertilized',
  'rotated',
  'repotted',
  'moved',
  'photo',
  'rain_credit',
  'snoozed',
]);
export const LoggableEventTypeSchema = z.enum([
  'watered',
  'checked',
  'fertilized',
  'rotated',
  'repotted',
  'photo',
]);
export const ReminderTypeSchema = z.enum(['water', 'check']);
export const AlertTypeSchema = z.enum([
  'heatwave',
  'heavy_rain',
  'strong_wind',
  'cold_snap',
  'dry_air',
  'high_uv',
]);
export const AlertSeveritySchema = z.enum(['info', 'warning', 'severe']);

export const PotInfoSchema = z.object({
  size: PotSizeSchema,
  material: PotMaterialSchema,
  drainage: z.boolean(),
});

export const PlacementSchema = z.object({
  setting: SettingSchema,
  window: z.object({ direction: WindowDirectionSchema, distance: WindowDistanceSchema }).nullable(),
  sunHours: SunHoursSchema,
  nearby: NearbySourceSchema,
  pot: PotInfoSchema.nullable(),
});

export const PartialPlacementSchema = PlacementSchema.partial();

/* -------------------------------------------------------------------------- */
/* Proposed actions                                                            */
/* -------------------------------------------------------------------------- */

export const LogCareActionSchema = z.object({
  kind: z.literal('logCare'),
  plantIds: z.array(IdSchema).min(1),
  eventType: LoggableEventTypeSchema,
  soilReading: SoilReadingSchema.optional(),
  note: z.string().max(500).optional(),
});

export const MovePlantActionSchema = z.object({
  kind: z.literal('movePlant'),
  plantId: IdSchema,
  toZoneId: IdSchema.optional(),
  toZoneName: z.string().min(1).max(60).optional(),
  placement: PartialPlacementSchema.optional(),
});

export const UpdatePlacementActionSchema = z.object({
  kind: z.literal('updatePlacement'),
  plantId: IdSchema,
  placement: PartialPlacementSchema,
});

export const SnoozeActionSchema = z.object({
  kind: z.literal('snooze'),
  plantIds: z.array(IdSchema).min(1),
  days: z.number().int().min(1).max(30),
});

export const RegenerateProfileActionSchema = z.object({
  kind: z.literal('regenerateProfile'),
  plantId: IdSchema,
});

export const ProposedActionSchema = z.discriminatedUnion('kind', [
  LogCareActionSchema,
  MovePlantActionSchema,
  UpdatePlacementActionSchema,
  SnoozeActionSchema,
  RegenerateProfileActionSchema,
]);

/* -------------------------------------------------------------------------- */
/* Profile                                                                     */
/* -------------------------------------------------------------------------- */

export const CommonProblemSchema = z.object({
  symptom: z.string().min(1).max(200),
  likelyCause: z.string().min(1).max(300),
  fix: z.string().min(1).max(400),
});

const intervalDays = z.number().int().min(1).max(60);

/** PlantProfile minus the fields the app owns (id, plantId, version, generatedAt, model). */
export const ProfileAIOutputSchema = z.object({
  commonName: z.string().min(1).max(80),
  scientificName: z.string().min(1).max(120),
  confidence: z.number().min(0).max(1),
  summary: z.string().min(1).max(400),
  lightNeed: LightNeedSchema,
  idealTempC: z.object({ min: z.number().min(-30).max(45), max: z.number().min(-20).max(50) }),
  humidityNeed: LevelSchema,
  droughtTolerance: LevelSchema,
  rotRisk: LevelSchema,
  baseWaterIntervalDays: z.object({
    spring: intervalDays,
    summer: intervalDays,
    autumn: intervalDays,
    winter: intervalDays,
  }),
  checkMethod: z.string().min(1).max(200),
  waterAmountHint: z.string().min(1).max(200),
  fertilizeEveryDays: z.number().int().min(7).max(365),
  growingSeasonMonths: z.array(z.number().int().min(1).max(12)).max(12),
  repotEveryMonths: z.number().int().min(3).max(120),
  rotateEveryDays: z.number().int().min(0).max(120),
  toxicToPets: z.boolean(),
  placementTips: z.array(z.string().min(1).max(300)).min(3).max(5),
  commonProblems: z.array(CommonProblemSchema).min(1).max(8),
});

/* -------------------------------------------------------------------------- */
/* Identify                                                                    */
/* -------------------------------------------------------------------------- */

/** ~4 MB of binary image data encoded as base64. */
export const MAX_IMAGE_BASE64_CHARS = Math.ceil((4 * 1024 * 1024 * 4) / 3) + 4;

export const IdentifyRequestSchema = z.object({
  imageBase64: z.string().min(16).max(MAX_IMAGE_BASE64_CHARS),
  mimeType: z
    .string()
    .regex(/^image\/[a-z0-9.+-]+$/i)
    .optional(),
  /** Seed key or filename; only used by the mock provider. */
  hint: z.string().max(200).optional(),
});

export const SpeciesCandidateSchema = z.object({
  commonName: z.string().min(1).max(80),
  scientificName: z.string().min(1).max(120),
  confidence: z.number().min(0).max(1),
});

export const IdentifyResponseSchema = z.object({
  candidates: z
    .array(SpeciesCandidateSchema)
    .length(3)
    .refine((c) => c.every((x, i) => i === 0 || c[i - 1].confidence >= x.confidence), {
      message: 'Candidates must be sorted by confidence (desc)',
    }),
  source: SourceSchema,
});

/** What the model is asked to return (normalized to exactly 3 afterwards). */
export const IdentifyLLMOutputSchema = z.object({
  candidates: z.array(SpeciesCandidateSchema).min(1).max(5),
});

/* -------------------------------------------------------------------------- */
/* Climate summary (city + weather summary, never coordinates)                */
/* -------------------------------------------------------------------------- */

export const ClimateDaySchema = z.object({
  date: ISODateSchema,
  tempMaxC: z.number(),
  tempMinC: z.number(),
  precipMm: z.number(),
  precipProbPct: z.number(),
  humidityMeanPct: z.number(),
  uvIndexMax: z.number(),
});

export const ClimateSummarySchema = z.object({
  city: z.string().max(120),
  hemisphere: HemisphereSchema,
  season: SeasonSchema,
  today: ClimateDaySchema.nullable(),
  next3Days: z.array(ClimateDaySchema).max(3),
  text: z.string().max(400),
});

/* -------------------------------------------------------------------------- */
/* Profile endpoint                                                            */
/* -------------------------------------------------------------------------- */

export const SpeciesNameSchema = z.object({
  commonName: z.string().min(1).max(80),
  scientificName: z.string().max(120),
});

export const ProfileRequestSchema = z.object({
  species: SpeciesNameSchema,
  placement: PlacementSchema,
  zoneName: z.string().min(1).max(60),
  climate: ClimateSummarySchema,
});

export const ProfileResponseSchema = z.object({
  profile: ProfileAIOutputSchema,
  model: z.string().min(1),
  source: SourceSchema,
});

/* -------------------------------------------------------------------------- */
/* Brief                                                                       */
/* -------------------------------------------------------------------------- */

export const BriefItemSchema = z.object({
  plantId: IdSchema,
  kind: z.enum(['water', 'check', 'skip', 'recheck']),
  reason: z.string().max(300),
});

export const BriefInputSchema = z.object({
  date: ISODateSchema,
  locationLabel: z.string().max(120),
  weatherSummary: z.string().max(200),
  items: z.array(BriefItemSchema).max(200),
  alerts: z
    .array(
      z.object({
        type: AlertTypeSchema,
        severity: AlertSeveritySchema,
        zoneIds: z.array(IdSchema),
        plantIds: z.array(IdSchema),
        title: z.string().max(120),
      }),
    )
    .max(50),
  plants: z.record(
    z.string(),
    z.object({ nickname: z.string().max(60), commonName: z.string().max(80), zoneName: z.string().max(60) }),
  ),
});

export const BriefRequestSchema = z.object({ input: BriefInputSchema });

export const BriefCopySchema = z.object({
  headline: z.string().min(1).max(80),
  sentences: z.array(z.string().min(1).max(240)).min(2).max(4),
});

export const BriefResponseSchema = BriefCopySchema.extend({ source: SourceSchema });

/* -------------------------------------------------------------------------- */
/* Alert copy                                                                  */
/* -------------------------------------------------------------------------- */

export const AlertHitSchema = z.object({
  type: AlertTypeSchema,
  severity: AlertSeveritySchema,
  zoneId: IdSchema,
  plantIds: z.array(IdSchema),
  validFor: ISODateSchema,
  metric: z.object({ label: z.string().max(40), value: z.number(), unit: z.string().max(10) }),
});

export const AlertPlantRefSchema = z.object({
  id: IdSchema,
  nickname: z.string().max(60),
  commonName: z.string().max(80),
  zoneName: z.string().max(60),
  placement: PlacementSchema,
});

export const AlertCopyRequestSchema = z.object({
  hits: z.array(AlertHitSchema).min(1).max(30),
  plants: z.array(AlertPlantRefSchema).max(200),
  zones: z.array(z.object({ id: IdSchema, name: z.string().max(60) })).max(50),
  /** Display units for temperatures in the copy (metrics are always sent in °C). */
  units: z.enum(['C', 'F']).optional(),
});

export const AlertCopyItemSchema = z.object({
  /** `${type}:${zoneId}:${validFor}` — matches `Alert.id`. */
  key: z.string().min(1),
  title: z.string().min(1).max(80),
  message: z.string().min(1).max(300),
  advice: z.array(z.string().min(1).max(160)).min(1).max(4),
  perPlantAdvice: z.record(z.string(), z.string().max(240)),
});

export const AlertCopyResponseSchema = z.object({
  alerts: z.array(AlertCopyItemSchema),
  source: SourceSchema,
});

/** Model-facing variant: arrays instead of records (friendlier to strict JSON-schema modes). */
export const AlertCopyLLMOutputSchema = z.object({
  alerts: z.array(
    z.object({
      key: z.string(),
      title: z.string().min(1).max(80),
      message: z.string().min(1).max(300),
      advice: z.array(z.string().min(1).max(160)).min(1).max(4),
      perPlantAdvice: z.array(z.object({ plantId: z.string(), advice: z.string().max(240) })),
    }),
  ),
});

/* -------------------------------------------------------------------------- */
/* Chat                                                                        */
/* -------------------------------------------------------------------------- */

export const ChatMessageSchema = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().max(4000),
});

export const ChatProfileSummarySchema = z.object({
  lightNeed: LightNeedSchema,
  droughtTolerance: LevelSchema,
  rotRisk: LevelSchema,
  humidityNeed: LevelSchema,
  idealTempC: z.object({ min: z.number(), max: z.number() }),
  checkMethod: z.string().max(200),
  commonProblems: z.array(CommonProblemSchema).max(8),
});

export const ChatPlantSchema = z.object({
  id: IdSchema,
  nickname: z.string().max(60),
  commonName: z.string().max(80),
  scientificName: z.string().max(120),
  zoneId: IdSchema,
  zoneName: z.string().max(60),
  placement: PlacementSchema,
  nextDueInDays: z.number().nullable(),
  reminderType: ReminderTypeSchema.nullable(),
  lastWateredAt: z.string().nullable(),
  recentEvents: z
    .array(z.object({ type: CareEventTypeSchema, soilReading: SoilReadingSchema.nullable(), at: z.string() }))
    .max(10),
  profile: ChatProfileSummarySchema.nullable(),
});

export const ChatWeatherDaySchema = z.object({
  date: ISODateSchema,
  tempMaxC: z.number(),
  tempMinC: z.number(),
  precipMm: z.number(),
  precipProbPct: z.number(),
  windGustMaxKmh: z.number(),
  uvIndexMax: z.number(),
  humidityMeanPct: z.number(),
});

export const ChatContextSchema = z.object({
  today: ISODateSchema,
  city: z.string().max(120),
  units: z.enum(['C', 'F']),
  zones: z.array(z.object({ id: IdSchema, name: z.string().max(60) })).max(50),
  plants: z.array(ChatPlantSchema).max(200),
  weather: z
    .object({
      summary: z.string().max(400),
      days: z.array(ChatWeatherDaySchema).max(14),
    })
    .nullable(),
});

export const ChatRequestSchema = z.object({
  messages: z.array(ChatMessageSchema).min(1).max(40),
  context: ChatContextSchema,
});

export const ChatEventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('text'), delta: z.string() }),
  z.object({
    type: z.literal('action'),
    id: z.string().min(1),
    action: ProposedActionSchema,
    summary: z.string().min(1).max(200),
  }),
  z.object({ type: z.literal('tool'), name: z.string() }),
  z.object({ type: z.literal('error'), message: z.string() }),
  z.object({ type: z.literal('done'), source: SourceSchema }),
]);

/* -------------------------------------------------------------------------- */
/* Health                                                                      */
/* -------------------------------------------------------------------------- */

export const ProviderSchema = z.enum(['mock', 'google', 'anthropic', 'openai', 'openrouter']);

export const HealthResponseSchema = z.object({
  provider: ProviderSchema,
  model: z.string(),
  mock: z.boolean(),
  reason: z.string().optional(),
});

export const ErrorResponseSchema = z.object({ error: z.string() });

/* -------------------------------------------------------------------------- */
/* Inferred types                                                              */
/* -------------------------------------------------------------------------- */

export type ProposedActionParsed = z.infer<typeof ProposedActionSchema>;
export type ProfileAIOutput = z.infer<typeof ProfileAIOutputSchema>;
export type SpeciesCandidate = z.infer<typeof SpeciesCandidateSchema>;
export type IdentifyRequest = z.infer<typeof IdentifyRequestSchema>;
export type IdentifyResponse = z.infer<typeof IdentifyResponseSchema>;
export type IdentifyLLMOutput = z.infer<typeof IdentifyLLMOutputSchema>;
export type ClimateDay = z.infer<typeof ClimateDaySchema>;
export type ClimateSummary = z.infer<typeof ClimateSummarySchema>;
export type ProfileRequest = z.infer<typeof ProfileRequestSchema>;
export type ProfileResponse = z.infer<typeof ProfileResponseSchema>;
export type BriefRequest = z.infer<typeof BriefRequestSchema>;
export type BriefCopy = z.infer<typeof BriefCopySchema>;
export type BriefResponse = z.infer<typeof BriefResponseSchema>;
export type AlertCopyRequest = z.infer<typeof AlertCopyRequestSchema>;
export type AlertCopyItem = z.infer<typeof AlertCopyItemSchema>;
export type AlertCopyResponse = z.infer<typeof AlertCopyResponseSchema>;
export type AlertCopyLLMOutput = z.infer<typeof AlertCopyLLMOutputSchema>;
export type AlertPlantRef = z.infer<typeof AlertPlantRefSchema>;
export type ChatMessage = z.infer<typeof ChatMessageSchema>;
export type ChatPlant = z.infer<typeof ChatPlantSchema>;
export type ChatWeatherDay = z.infer<typeof ChatWeatherDaySchema>;
export type ChatContext = z.infer<typeof ChatContextSchema>;
export type ChatRequest = z.infer<typeof ChatRequestSchema>;
export type ChatEvent = z.infer<typeof ChatEventSchema>;
export type AIProvider = z.infer<typeof ProviderSchema>;
export type HealthResponse = z.infer<typeof HealthResponseSchema>;

/* -------------------------------------------------------------------------- */
/* Compile-time contract checks against @/core/types                          */
/* -------------------------------------------------------------------------- */

type Exact<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
type Assert<T extends true> = T;

/** Exported only so the checks are not flagged as unused; has no runtime value. */
export type SchemaContractChecks = [
  Assert<Exact<z.infer<typeof PlacementSchema>, Placement>>,
  Assert<Exact<z.infer<typeof PartialPlacementSchema>, Partial<Placement>>>,
  Assert<Exact<ProposedActionParsed, ProposedAction>>,
  Assert<Exact<ProfileAIOutput, Omit<PlantProfile, 'id' | 'plantId' | 'version' | 'generatedAt' | 'model'>>>,
  Assert<Exact<z.infer<typeof CommonProblemSchema>, CommonProblem>>,
  Assert<Exact<z.infer<typeof AlertHitSchema>, AlertHit>>,
  Assert<Exact<z.infer<typeof BriefInputSchema>, BriefInput>>,
];
