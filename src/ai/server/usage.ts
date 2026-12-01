/**
 * Token metering for one API request. The LLM adapter adds the AI SDK's usage (`result.usage` for
 * generateText, each `finish-step` part's `usage` for streamText) and the handler records the sum.
 */

/** The subset of the AI SDK's `LanguageModelUsage` we store. */
export interface TokenUsage {
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
}

export interface UsageMeter {
  add(usage: TokenUsage | null | undefined): void;
  readonly totals: { inputTokens: number; outputTokens: number; totalTokens: number };
}

const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);

export function createUsageMeter(): UsageMeter {
  const totals = { inputTokens: 0, outputTokens: 0, totalTokens: 0 };
  return {
    totals,
    add(usage) {
      if (!usage) return;
      const input = n(usage.inputTokens);
      const output = n(usage.outputTokens);
      totals.inputTokens += input;
      totals.outputTokens += output;
      totals.totalTokens += n(usage.totalTokens) || input + output;
    },
  };
}

/** Usage carried by an AI SDK error (e.g. `NoObjectGeneratedError.usage`), if any. */
export function usageFromError(e: unknown): TokenUsage | null {
  if (e && typeof e === 'object' && 'usage' in e) {
    const u = (e as { usage?: unknown }).usage;
    if (u && typeof u === 'object') return u as TokenUsage;
  }
  return null;
}
