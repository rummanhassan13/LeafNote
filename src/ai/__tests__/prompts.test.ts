import { buildAlertCopyPrompt } from '../prompts';
import { AlertCopyRequestSchema } from '../schemas';

const base = {
  hits: [
    {
      type: 'heatwave' as const,
      severity: 'warning' as const,
      zoneId: 'z1',
      plantIds: ['p1'],
      validFor: '2026-07-15',
      metric: { label: 'High', value: 38, unit: '°C' },
    },
  ],
  plants: [],
  zones: [{ id: 'z1', name: 'Balcony' }],
};

describe('alert copy prompt units', () => {
  it('accepts optional units and asks for °F when the user prefers it', () => {
    expect(AlertCopyRequestSchema.parse({ ...base, units: 'F' }).units).toBe('F');
    expect(buildAlertCopyPrompt({ ...base, units: 'F' })).toMatch(/in °F/);
    expect(buildAlertCopyPrompt(base)).toMatch(/Write temperatures in °C/);
  });
});

describe('zone names mid-sentence', () => {
  it('lowercases common names and keeps proper names', () => {
    const { at, spotName } = jest.requireActual('../mock/alertCopy') as typeof import('../mock/alertCopy');
    expect(at('Balcony')).toBe('on the balcony');
    expect(at('Living room')).toBe('in the living room');
    expect(at("Grandma's room")).toBe("in the Grandma's room");
    expect(at('The Den')).toBe('in the Den');
    expect(spotName('Kitchen B')).toBe('Kitchen B');
  });
});
