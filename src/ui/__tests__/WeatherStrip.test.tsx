import { render, screen } from '@testing-library/react-native';

import { WeatherStrip, formatTemp, type WeatherStripDay } from '../WeatherStrip';

const days: WeatherStripDay[] = [
  { date: '2026-06-03', label: 'Today', maxC: 31, minC: 21, precipProbPct: 10, icon: 'sun' },
  { date: '2026-06-04', label: 'Thu', maxC: 28, minC: 20, precipProbPct: 60, icon: 'rain' },
  { date: '2026-06-05', label: 'Fri', maxC: 25, minC: 18, precipProbPct: 30, icon: 'partly' },
  { date: '2026-06-06', label: 'Sat', maxC: 24, minC: 17, precipProbPct: 0, icon: 'cloud' },
];

describe('WeatherStrip', () => {
  it('converts to °F at display time', async () => {
    await render(<WeatherStrip days={days} units="F" />);
    expect(screen.getByText('88')).toBeOnTheScreen(); // 31 °C
    expect(screen.getAllByText('°F')).toHaveLength(3);
    expect(screen.getByText('70°')).toBeOnTheScreen(); // 21 °C
    expect(screen.getByLabelText('Today: Sunny, high 88°F, low 70°F, 10% chance of rain')).toBeOnTheScreen();
  });

  it('shows °C and only three days by default', async () => {
    await render(<WeatherStrip days={days} units="C" />);
    expect(screen.getByText('31')).toBeOnTheScreen();
    expect(screen.getAllByText('°C')).toHaveLength(3);
    expect(screen.queryByText('Sat')).toBeNull();
  });

  it('formatTemp rounds', () => {
    expect(formatTemp(0, 'F')).toBe('32°F');
    expect(formatTemp(21.6, 'C')).toBe('22°C');
  });
});
