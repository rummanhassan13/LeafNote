/** AI usage rows (ai_usage). Recording never throws: a failed insert is logged and the request carries on. */
import type { BackendStore, UsageRecord } from './types';

const int = (n: number) => (Number.isFinite(n) && n > 0 ? Math.min(Math.round(n), 2_147_483_647) : 0);

export function normalizeUsage(usage: UsageRecord): UsageRecord {
  const inputTokens = int(usage.inputTokens);
  const outputTokens = int(usage.outputTokens);
  const totalTokens = int(usage.totalTokens) || inputTokens + outputTokens;
  return {
    ...usage,
    provider: usage.provider || 'unknown',
    model: usage.model || 'unknown',
    inputTokens,
    outputTokens,
    totalTokens,
  };
}

export async function recordUsage(
  usage: UsageRecord,
  deps: { store: Pick<BackendStore, 'insertUsage'>; log?: (message: string, error?: unknown) => void },
): Promise<void> {
  try {
    await deps.store.insertUsage(normalizeUsage(usage));
  } catch (e) {
    (deps.log ?? console.warn)('[backend] recording AI usage failed', e instanceof Error ? e.message : e);
  }
}
