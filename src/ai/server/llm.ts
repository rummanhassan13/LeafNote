/**
 * The ONLY module that imports `ai` / `@ai-sdk/*` (ESM-only). Server-side only;
 * never imported by client code or Jest tests.
 */
import { createAnthropic } from '@ai-sdk/anthropic';
import { createGoogle } from '@ai-sdk/google';
import { createOpenAI } from '@ai-sdk/openai';
import { createOpenRouter } from '@openrouter/ai-sdk-provider';
import {
  generateText,
  isStepCount,
  Output,
  streamText,
  tool,
  type LanguageModel,
  type ModelMessage,
} from 'ai';
import { z } from 'zod';

import type { ProposedAction } from '@/core/types';

import { summarizeAction } from '../actions';
import {
  ALERT_COPY_INSTRUCTIONS,
  buildAlertCopyPrompt,
  buildBriefPrompt,
  buildChatInstructions,
  buildProfilePrompt,
  BRIEF_INSTRUCTIONS,
  IDENTIFY_INSTRUCTIONS,
  IDENTIFY_PROMPT,
  PROFILE_INSTRUCTIONS,
} from '../prompts';
import {
  AlertCopyLLMOutputSchema,
  BriefCopySchema,
  IdentifyLLMOutputSchema,
  LoggableEventTypeSchema,
  PartialPlacementSchema,
  ProfileAIOutputSchema,
  ProposedActionSchema,
  SoilReadingSchema,
  type ChatContext,
  type ChatEvent,
  type ChatRequest,
} from '../schemas';
import type { AIConfig } from './config';
import type { LLM } from './handlers';
import { usageFromError, type TokenUsage, type UsageMeter } from './usage';

export function getModel(config: AIConfig): LanguageModel {
  const apiKey = config.apiKey;
  switch (config.provider) {
    case 'google':
      return createGoogle({ apiKey })(config.model);
    case 'anthropic':
      return createAnthropic({ apiKey })(config.model);
    case 'openai':
      return createOpenAI({ apiKey })(config.model);
    case 'openrouter':
      return createOpenRouter({ apiKey, appName: 'Leafnote' }).chat(config.model);
    default:
      throw new Error('The mock provider has no language model.');
  }
}

const TIMEOUT_MS = 45_000;

function withTimeout(signal?: AbortSignal): AbortSignal {
  const t = AbortSignal.timeout(TIMEOUT_MS);
  return signal ? AbortSignal.any([signal, t]) : t;
}

/** Structured output: `generateText` + `Output.object`, validated again with Zod. */
export async function generateStructured<S extends z.ZodType>(
  model: LanguageModel,
  schema: S,
  opts: {
    instructions: string;
    prompt?: string;
    messages?: ModelMessage[];
    signal?: AbortSignal;
    meter?: UsageMeter;
  },
): Promise<z.infer<S>> {
  const base = {
    model,
    instructions: opts.instructions,
    output: Output.object({ schema }),
    abortSignal: withTimeout(opts.signal),
    maxRetries: 1,
  };
  let result;
  try {
    result = opts.messages
      ? await generateText({ ...base, messages: opts.messages })
      : await generateText({ ...base, prompt: opts.prompt ?? '' });
  } catch (e) {
    // e.g. NoObjectGeneratedError carries the usage of the call that produced unusable output.
    opts.meter?.add(usageFromError(e));
    throw e;
  }
  // v7: `usage` is aggregated over all steps (`totalUsage` is deprecated).
  opts.meter?.add(result.usage);
  return schema.parse(result.output);
}

/* -------------------------------------------------------------------------- */
/* Chat tools                                                                  */
/* -------------------------------------------------------------------------- */

type ActionToolResult =
  { proposed: true; action: ProposedAction; summary: string } | { proposed: false; error: string };

const READ_TOOLS = new Set(['getPlants', 'getPlant', 'getWeather']);
const ACTION_TOOLS = new Set(['logCare', 'movePlant', 'updatePlacement', 'snooze', 'regenerateProfile']);

function propose(action: unknown, ctx: ChatContext): ActionToolResult {
  const parsed = ProposedActionSchema.safeParse(action);
  if (!parsed.success) return { proposed: false, error: 'Invalid action arguments.' };
  const a = parsed.data;
  const ids = new Set(ctx.plants.map((p) => p.id));
  const plantIds = 'plantIds' in a ? a.plantIds : [a.plantId];
  const unknown = plantIds.filter((id) => !ids.has(id));
  if (unknown.length)
    return { proposed: false, error: `Unknown plant id(s): ${unknown.join(', ')}. Use ids from getPlants.` };
  if (a.kind === 'movePlant' && a.toZoneId && !ctx.zones.some((z) => z.id === a.toZoneId)) {
    return {
      proposed: false,
      error: 'Unknown zone id. Use an existing zone id or toZoneName to create one.',
    };
  }
  if (a.kind === 'movePlant' && !a.toZoneId && !a.toZoneName) {
    return { proposed: false, error: 'Give toZoneId or toZoneName.' };
  }
  return { proposed: true, action: a, summary: summarizeAction(a, ctx) };
}

export function buildChatTools(ctx: ChatContext) {
  const findPlant = (plantId: string) => ctx.plants.find((p) => p.id === plantId) ?? null;
  return {
    getPlants: tool({
      description: 'List all plants with zone, next due day and reminder type.',
      inputSchema: z.object({}),
      execute: async () =>
        ctx.plants.map((p) => ({
          id: p.id,
          nickname: p.nickname,
          commonName: p.commonName,
          zoneId: p.zoneId,
          zoneName: p.zoneName,
          nextDueInDays: p.nextDueInDays,
          reminderType: p.reminderType,
          lastWateredAt: p.lastWateredAt,
        })),
    }),
    getPlant: tool({
      description:
        'Full details for one plant: placement, profile, schedule and up to 10 recent care events.',
      inputSchema: z.object({ plantId: z.string() }),
      execute: async ({ plantId }) => findPlant(plantId) ?? { error: 'No plant with that id.' },
    }),
    getWeather: tool({
      description: 'Weather summary and daily forecast for the user city (°C, mm, km/h).',
      inputSchema: z.object({}),
      execute: async () => ctx.weather ?? { error: 'No weather available.' },
    }),
    logCare: tool({
      description:
        'Propose logging a care event the user reports having done (watered, fertilized, rotated, repotted, checked, photo).',
      inputSchema: z.object({
        plantIds: z.array(z.string()).min(1),
        eventType: LoggableEventTypeSchema,
        soilReading: SoilReadingSchema.optional().describe(
          'Only for watered/checked when the user described the soil.',
        ),
        note: z.string().max(200).optional(),
      }),
      execute: async (input): Promise<ActionToolResult> => propose({ kind: 'logCare', ...input }, ctx),
    }),
    movePlant: tool({
      description:
        'Propose moving a plant to another zone. Use toZoneId for an existing zone or toZoneName to create one.',
      inputSchema: z.object({
        plantId: z.string(),
        toZoneId: z.string().optional(),
        toZoneName: z.string().max(60).optional(),
        placement: PartialPlacementSchema.optional(),
      }),
      execute: async (input): Promise<ActionToolResult> => propose({ kind: 'movePlant', ...input }, ctx),
    }),
    updatePlacement: tool({
      description:
        "Propose updating a plant's spot (sun hours, window, heater/AC nearby, pot) within the same zone.",
      inputSchema: z.object({ plantId: z.string(), placement: PartialPlacementSchema }),
      execute: async (input): Promise<ActionToolResult> =>
        propose({ kind: 'updatePlacement', ...input }, ctx),
    }),
    snooze: tool({
      description: 'Propose snoozing watering reminders for some plants for a number of days.',
      inputSchema: z.object({ plantIds: z.array(z.string()).min(1), days: z.number().int().min(1).max(30) }),
      execute: async (input): Promise<ActionToolResult> => propose({ kind: 'snooze', ...input }, ctx),
    }),
    regenerateProfile: tool({
      description: "Propose regenerating a plant's AI care plan for its current spot.",
      inputSchema: z.object({ plantId: z.string() }),
      execute: async (input): Promise<ActionToolResult> =>
        propose({ kind: 'regenerateProfile', ...input }, ctx),
    }),
  };
}

/** Stream chat as app events. Throws on provider errors so the handler can fall back. */
export async function* streamChat(
  model: LanguageModel,
  req: ChatRequest,
  signal?: AbortSignal,
  meter?: UsageMeter,
): AsyncGenerator<ChatEvent> {
  const result = streamText({
    model,
    instructions: buildChatInstructions(req.context),
    messages: req.messages.map((m) => ({ role: m.role, content: m.content })),
    tools: buildChatTools(req.context),
    stopWhen: isStepCount(5),
    // Errors surface as `error` stream parts, which we rethrow; the handler logs them.
    onError: () => undefined,
    abortSignal: withTimeout(signal),
    maxRetries: 1,
  });
  let lastChar = '';
  for await (const part of result.stream) {
    switch (part.type) {
      case 'text-start':
        if (lastChar && !/\s/.test(lastChar)) {
          lastChar = ' ';
          yield { type: 'text', delta: ' ' };
        }
        break;
      case 'text-delta':
        if (part.text) {
          lastChar = part.text.slice(-1);
          yield { type: 'text', delta: part.text };
        }
        break;
      case 'tool-call':
        if (READ_TOOLS.has(part.toolName)) yield { type: 'tool', name: part.toolName };
        break;
      case 'tool-result': {
        if (!ACTION_TOOLS.has(part.toolName)) break;
        const out = part.output as ActionToolResult | undefined;
        if (out?.proposed)
          yield { type: 'action', id: part.toolCallId, action: out.action, summary: out.summary };
        break;
      }
      case 'finish-step':
        // Per-step usage, so aborted or failed streams still count the steps that completed.
        meter?.add(part.usage);
        break;
      case 'error':
        throw part.error instanceof Error ? part.error : new Error(String(part.error));
      default:
        break;
    }
  }
}

/* -------------------------------------------------------------------------- */
/* LLM adapter                                                                 */
/* -------------------------------------------------------------------------- */

export function createLLM(config: AIConfig): LLM {
  const model = getModel(config);
  return {
    model: config.model,
    identify: (req, signal, meter) =>
      generateStructured(model, IdentifyLLMOutputSchema, {
        instructions: IDENTIFY_INSTRUCTIONS,
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: IDENTIFY_PROMPT },
              { type: 'file', mediaType: req.mimeType, data: req.imageBase64 },
            ],
          },
        ],
        signal,
        meter,
      }),
    profile: (req, signal, meter) =>
      generateStructured(model, ProfileAIOutputSchema, {
        instructions: PROFILE_INSTRUCTIONS,
        prompt: buildProfilePrompt(req),
        signal,
        meter,
      }),
    brief: (input, signal, meter) =>
      generateStructured(model, BriefCopySchema, {
        instructions: BRIEF_INSTRUCTIONS,
        prompt: buildBriefPrompt(input),
        signal,
        meter,
      }),
    alertCopy: (req, signal, meter) =>
      generateStructured(model, AlertCopyLLMOutputSchema, {
        instructions: ALERT_COPY_INSTRUCTIONS,
        prompt: buildAlertCopyPrompt(req),
        signal,
        meter,
      }),
    chat: (req, signal, meter) => streamChat(model, req, signal, meter),
  };
}

/* -------------------------------------------------------------------------- */
/* Connection test (admin dashboard)                                           */
/* -------------------------------------------------------------------------- */

/** One tiny call ("Reply with the single word OK") for the dashboard's Test connection. No retries. */
export async function pingModel(
  config: AIConfig,
  prompt: string,
  signal: AbortSignal,
): Promise<{ text: string; usage?: TokenUsage }> {
  const result = await generateText({
    model: getModel(config),
    prompt,
    abortSignal: signal,
    maxRetries: 0,
  });
  return { text: result.text, usage: result.usage };
}
