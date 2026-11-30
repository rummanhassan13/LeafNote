import type { Alert, AlertHit } from '../types';
import type { AlertCopy } from './copy';
import { severityRank } from './rules';

export function alertId(hit: Pick<AlertHit, 'type' | 'zoneId' | 'validFor'>): string {
  return `${hit.type}:${hit.zoneId}:${hit.validFor}`;
}

const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));

/**
 * Turns rule hits into persisted alerts with deterministic ids. Preserves
 * `dismissedAt` from existing alerts with the same id, and keeps existing AI
 * copy while the affected plants are unchanged.
 */
export function buildAlerts(
  hits: AlertHit[],
  copyFn: (hit: AlertHit) => AlertCopy,
  existing: Alert[],
): Alert[] {
  const previous = new Map(existing.map((a) => [a.id, a]));
  return hits.map((hit) => {
    const id = alertId(hit);
    const prev = previous.get(id);
    const keepAi = prev?.copySource === 'ai' && sameSet(prev.plantIds, hit.plantIds);
    const copy: AlertCopy = keepAi ? prev : copyFn(hit);
    return {
      id,
      type: hit.type,
      severity: hit.severity,
      zoneIds: [hit.zoneId],
      plantIds: hit.plantIds,
      validFor: hit.validFor,
      title: copy.title,
      message: copy.message,
      advice: copy.advice,
      perPlantAdvice: copy.perPlantAdvice,
      metric: hit.metric,
      copySource: keepAi ? 'ai' : 'template',
      dismissedAt: prev?.dismissedAt ?? null,
    };
  });
}

/** Severity desc, then date asc. */
export function sortAlerts(alerts: Alert[]): Alert[] {
  return [...alerts].sort(
    (a, b) => severityRank(b.severity) - severityRank(a.severity) || a.validFor.localeCompare(b.validFor),
  );
}
