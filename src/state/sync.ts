/**
 * Keeps persisted, derived state in step with the engine:
 * - persists rain credits the engine detected,
 * - stores the current alerts (so dismissals stick) and asks the AI to word new ones,
 * - asks the AI for today's brief whenever the engine's brief input changes.
 * Mounted once at the app root.
 */
import { useEffect, useMemo, useRef } from 'react';

import type { Alert, AlertHit, Brief, Dashboard } from '@/core';
import { addDaysToDate } from '@/core';

import { useDashboard } from './hooks';
import { getServices } from './services';
import { useAppStore } from './store';

const ALERT_WINDOW_DAYS = 3;

function alertSignature(alerts: Alert[]): string {
  return alerts
    .map((a) => `${a.id}|${a.plantIds.join(',')}|${a.copySource}|${a.title}|${a.dismissedAt ?? ''}`)
    .sort()
    .join(';');
}

/**
 * What the brief is written from. Includes the place and the weather summary:
 * without them a brief generated before the forecast arrived (or before a
 * scenario/location switch that raises no new alert) stayed weatherless all day.
 */
export function briefKey(d: Dashboard): string {
  return JSON.stringify([
    d.today,
    d.briefInput.locationLabel,
    d.briefInput.weatherSummary,
    d.briefInput.items.map((i) => [i.plantId, i.kind]),
    d.briefInput.alerts.map((a) => [a.type, a.zoneIds, a.plantIds]),
  ]);
}

// Module-level memory so remounts don't re-request the same copy.
const requestedAlertCopy = new Set<string>();
const briefRequests = new Map<string, Promise<void>>();
let lastBriefKey: string | null = null;

export function useEngineSync(): void {
  const dashboard = useDashboard();
  const data = useAppStore((s) => s.data);
  const persistRainCredits = useAppStore((s) => s.persistRainCredits);
  const savingAlerts = useRef<string | null>(null);

  // 1. Rain credits.
  const creditKey = dashboard?.rainCredits.map((e) => e.id).join(',') ?? '';
  useEffect(() => {
    if (dashboard?.rainCredits.length) void persistRainCredits(dashboard.rainCredits);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [creditKey]);

  // 2. Alerts: persist and request AI copy.
  const alertSig = dashboard ? alertSignature(dashboard.alerts) : '';
  const storedSig = data
    ? alertSignature(data.alerts.filter((a) => dashboard?.alerts.some((x) => x.id === a.id)))
    : '';
  useEffect(() => {
    if (!dashboard || !data) return;
    if (alertSig === storedSig && data.alerts.length >= dashboard.alerts.length) return;
    if (savingAlerts.current === alertSig) return;
    savingAlerts.current = alertSig;
    const days = Array.from({ length: ALERT_WINDOW_DAYS }, (_, i) => addDaysToDate(dashboard.today, i));
    void getServices()
      .repo.saveAlerts(dashboard.alerts, days)
      .then(() =>
        useAppStore.setState({
          data: { ...useAppStore.getState().data!, alerts: mergeAlerts(data.alerts, dashboard.alerts, days) },
        }),
      )
      .then(() => requestAlertCopy(dashboard));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [alertSig]);

  // 3. Brief.
  const key = dashboard ? briefKey(dashboard) : null;
  useEffect(() => {
    if (!dashboard || !data || !key || key === lastBriefKey) return;
    lastBriefKey = key;
    if (!briefRequests.has(key)) briefRequests.set(key, requestBrief(dashboard, key));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
}

function mergeAlerts(existing: Alert[], next: Alert[], days: string[]): Alert[] {
  const daySet = new Set(days);
  const prev = new Map(existing.map((a) => [a.id, a] as const));
  const merged = next.map((a) => ({
    ...a,
    dismissedAt: a.dismissedAt ?? prev.get(a.id)?.dismissedAt ?? null,
  }));
  const kept = existing.filter((a) => !daySet.has(a.validFor) && !merged.some((m) => m.id === a.id));
  return [...kept, ...merged];
}

async function requestAlertCopy(dashboard: Dashboard): Promise<void> {
  const data = useAppStore.getState().data;
  if (!data) return;
  const pending = dashboard.alerts.filter(
    (a) => a.copySource === 'template' && !a.dismissedAt && !requestedAlertCopy.has(copyKey(a)),
  );
  if (!pending.length) return;
  pending.forEach((a) => requestedAlertCopy.add(copyKey(a)));
  const hits: AlertHit[] = pending.map((a) => ({
    type: a.type,
    severity: a.severity,
    zoneId: a.zoneIds[0],
    plantIds: a.plantIds,
    validFor: a.validFor,
    metric: a.metric,
  }));
  const zonesById = new Map(data.zones.map((z) => [z.id, z] as const));
  const ids = new Set(pending.flatMap((a) => a.plantIds));
  try {
    const res = await getServices()
      .ai(data.settings.deviceId)
      .alertCopy({
        hits,
        plants: data.plants
          .filter((p) => ids.has(p.id))
          .map((p) => ({
            id: p.id,
            nickname: p.nickname,
            commonName: p.species.commonName,
            zoneName: zonesById.get(p.zoneId)?.name ?? '',
            placement: p.placement,
          })),
        zones: data.zones.map((z) => ({ id: z.id, name: z.name })),
        units: data.settings.units,
      });
    if (res.source !== 'ai') return; // Template copy is already good; keep it.
    const byKey = new Map(res.alerts.map((c) => [c.key, c] as const));
    const current = useAppStore.getState().data!;
    const updated = current.alerts
      .filter((a) => byKey.has(a.id))
      .map((a) => {
        const c = byKey.get(a.id)!;
        return {
          ...a,
          title: c.title,
          message: c.message,
          advice: c.advice,
          perPlantAdvice: c.perPlantAdvice,
          copySource: 'ai' as const,
        };
      });
    if (!updated.length) return;
    await getServices().repo.saveAlerts(updated, []);
    useAppStore.setState({ data: await getServices().repo.snapshot() });
  } catch {
    // Template copy stays.
  }
}

function copyKey(a: Alert): string {
  return `${a.id}|${a.plantIds.join(',')}`;
}

async function requestBrief(dashboard: Dashboard, key: string): Promise<void> {
  const data = useAppStore.getState().data;
  if (!data) return;
  let brief: Brief = dashboard.templateBrief;
  try {
    const res = await getServices().ai(data.settings.deviceId).brief({ input: dashboard.briefInput });
    brief = {
      ...dashboard.templateBrief,
      headline: res.headline,
      sentences: res.sentences,
      generatedBy: res.source === 'ai' ? 'ai' : 'template',
      generatedAt: new Date().toISOString(),
    };
  } catch {
    // Keep the template.
  }
  if (lastBriefKey !== key) return; // Superseded.
  await getServices().repo.saveBrief(brief);
  useAppStore.setState({ data: await getServices().repo.snapshot() });
  briefKeyByBrief.set(brief.generatedAt, key);
}

const briefKeyByBrief = new Map<string, string>();

/** Today's brief: the stored (AI) one when it matches the engine's current input, else the template. */
export function useBrief(): (Brief & { pending: boolean }) | null {
  const dashboard = useDashboard();
  const stored = useAppStore((s) => s.data?.brief ?? null);
  return useMemo(() => {
    if (!dashboard) return null;
    const key = briefKey(dashboard);
    const storedKey = stored ? briefKeyByBrief.get(stored.generatedAt) : undefined;
    const sameItems =
      stored &&
      stored.date === dashboard.today &&
      (storedKey === key ||
        (storedKey === undefined &&
          JSON.stringify(stored.items) === JSON.stringify(dashboard.briefInput.items)));
    if (sameItems && stored) return { ...stored, items: dashboard.briefInput.items, pending: false };
    return { ...dashboard.templateBrief, pending: true };
  }, [dashboard, stored]);
}
