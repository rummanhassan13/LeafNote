import { alertId, buildAlerts, sortAlerts } from '../build';
import type { AlertCopy } from '../copy';
import { makeAlert, TODAY } from '../../__tests__/fixtures';
import type { AlertHit } from '../../types';

const hit = (o: Partial<AlertHit> = {}): AlertHit => ({
  type: 'heatwave',
  severity: 'warning',
  zoneId: 'z-balcony',
  plantIds: ['p1'],
  validFor: TODAY,
  metric: { label: 'High', value: 37, unit: '°C' },
  ...o,
});
const copy: AlertCopy = { title: 'T', message: 'M', advice: ['A'], perPlantAdvice: { p1: 'X' } };
const copyFn = jest.fn(() => copy);

describe('buildAlerts', () => {
  it('builds deterministic alerts with template copy', () => {
    const [alert] = buildAlerts([hit()], copyFn, []);
    expect(alert).toEqual({
      id: 'heatwave:z-balcony:2026-07-15',
      type: 'heatwave',
      severity: 'warning',
      zoneIds: ['z-balcony'],
      plantIds: ['p1'],
      validFor: TODAY,
      title: 'T',
      message: 'M',
      advice: ['A'],
      perPlantAdvice: { p1: 'X' },
      metric: { label: 'High', value: 37, unit: '°C' },
      copySource: 'template',
      dismissedAt: null,
    });
    expect(alertId(hit())).toBe(alert.id);
  });

  it('preserves dismissedAt from an existing alert with the same id', () => {
    const existing = [
      makeAlert({ dismissedAt: '2026-07-15T07:00:00Z' }),
      makeAlert({ id: 'other', dismissedAt: 'x' }),
    ];
    const [a, b] = buildAlerts([hit(), hit({ validFor: '2026-07-16' })], copyFn, existing);
    expect(a.dismissedAt).toBe('2026-07-15T07:00:00Z');
    expect(b.dismissedAt).toBeNull();
  });

  it('keeps AI copy while the affected plants are unchanged', () => {
    const ai = makeAlert({ copySource: 'ai', title: 'AI title', plantIds: ['p1'] });
    const [kept] = buildAlerts([hit({ severity: 'severe' })], copyFn, [ai]);
    expect(kept).toMatchObject({ copySource: 'ai', title: 'AI title', severity: 'severe' });
    const [replaced] = buildAlerts([hit({ plantIds: ['p1', 'p2'] })], copyFn, [ai]);
    expect(replaced).toMatchObject({ copySource: 'template', title: 'T' });
  });
});

describe('sortAlerts', () => {
  it('orders by severity desc, then date', () => {
    const alerts = [
      makeAlert({ id: 'a', severity: 'info', validFor: '2026-07-15' }),
      makeAlert({ id: 'b', severity: 'severe', validFor: '2026-07-17' }),
      makeAlert({ id: 'c', severity: 'severe', validFor: '2026-07-16' }),
      makeAlert({ id: 'd', severity: 'warning', validFor: '2026-07-15' }),
    ];
    expect(sortAlerts(alerts).map((a) => a.id)).toEqual(['c', 'b', 'd', 'a']);
  });
});
