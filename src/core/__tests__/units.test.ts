import { cToF, formatKmh, formatMm, formatPct, formatTemp, formatTempRange, kmhToMph } from '../units';

describe('units', () => {
  it('converts °C to °F', () => {
    expect(cToF(0)).toBe(32);
    expect(cToF(100)).toBe(212);
    expect(cToF(-40)).toBe(-40);
  });

  it('formats temperatures in the display unit', () => {
    expect(formatTemp(31)).toBe('31°');
    expect(formatTemp(30.6, 'C')).toBe('31°');
    expect(formatTemp(31, 'F')).toBe('88°');
    expect(formatTemp(-0.4)).toBe('0°');
    expect(formatTempRange(31, 22)).toBe('31°/22°');
    expect(formatTempRange(31, 22, 'F')).toBe('88°/72°');
  });

  it('formats rain, wind and percentages', () => {
    expect(formatMm(8)).toBe('8 mm');
    expect(formatMm(2.46)).toBe('2.5 mm');
    expect(formatMm(12.4)).toBe('12 mm');
    expect(formatKmh(50.4)).toBe('50 km/h');
    expect(formatKmh(80, 'F')).toBe('50 mph');
    expect(kmhToMph(1.609344)).toBeCloseTo(1);
    expect(formatPct(45.6)).toBe('46%');
  });
});
