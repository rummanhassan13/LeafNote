/**
 * Display helpers: WMO code labels/icons, one-line summaries, forecast strip.
 * Date math is done on ISO date strings relative to `snapshot.today`, never in
 * the device timezone.
 */
import type { ISODate, TemperatureUnit, WeatherDay, WeatherSnapshot } from '@/core/types';

import { diffDays, weekdayShort } from './dates';

export type WeatherIcon = 'sun' | 'partly' | 'cloud' | 'fog' | 'drizzle' | 'rain' | 'storm' | 'snow';

export interface WeatherCodeInfo {
  label: string;
  icon: WeatherIcon;
}

const WMO: Record<number, WeatherCodeInfo> = {
  0: { label: 'Clear sky', icon: 'sun' },
  1: { label: 'Mainly clear', icon: 'sun' },
  2: { label: 'Partly cloudy', icon: 'partly' },
  3: { label: 'Overcast', icon: 'cloud' },
  45: { label: 'Fog', icon: 'fog' },
  48: { label: 'Rime fog', icon: 'fog' },
  51: { label: 'Light drizzle', icon: 'drizzle' },
  53: { label: 'Drizzle', icon: 'drizzle' },
  55: { label: 'Dense drizzle', icon: 'drizzle' },
  56: { label: 'Light freezing drizzle', icon: 'drizzle' },
  57: { label: 'Freezing drizzle', icon: 'drizzle' },
  61: { label: 'Light rain', icon: 'rain' },
  63: { label: 'Rain', icon: 'rain' },
  65: { label: 'Heavy rain', icon: 'rain' },
  66: { label: 'Light freezing rain', icon: 'rain' },
  67: { label: 'Freezing rain', icon: 'rain' },
  71: { label: 'Light snow', icon: 'snow' },
  73: { label: 'Snow', icon: 'snow' },
  75: { label: 'Heavy snow', icon: 'snow' },
  77: { label: 'Snow grains', icon: 'snow' },
  80: { label: 'Light showers', icon: 'rain' },
  81: { label: 'Showers', icon: 'rain' },
  82: { label: 'Violent showers', icon: 'rain' },
  85: { label: 'Snow showers', icon: 'snow' },
  86: { label: 'Heavy snow showers', icon: 'snow' },
  95: { label: 'Thunderstorm', icon: 'storm' },
  96: { label: 'Thunderstorm with hail', icon: 'storm' },
  99: { label: 'Thunderstorm with heavy hail', icon: 'storm' },
};

export function weatherCodeInfo(code: number | null | undefined): WeatherCodeInfo {
  if (code === null || code === undefined) return { label: 'Unknown', icon: 'cloud' };
  return WMO[code] ?? { label: 'Unknown', icon: 'cloud' };
}

/** Icon for a day: from its WMO code, else inferred from precipitation. */
export function dayIcon(day: WeatherDay): WeatherIcon {
  if (day.weatherCode !== undefined && WMO[day.weatherCode]) return WMO[day.weatherCode].icon;
  if (day.precipMm >= 1) return 'rain';
  if (day.precipMm > 0) return 'drizzle';
  return day.humidityMeanPct >= 80 ? 'cloud' : 'partly';
}

export function toUnit(celsius: number, units: TemperatureUnit): number {
  return units === 'F' ? (celsius * 9) / 5 + 32 : celsius;
}

/** "31°" — rounded, in the requested unit (no unit letter, as in the brief). */
export function formatTemp(celsius: number, units: TemperatureUnit): string {
  const v = Math.round(toUnit(celsius, units));
  return `${Object.is(v, -0) ? 0 : v}°`;
}

const fmtMm = (mm: number): string => `${mm >= 10 ? Math.round(mm) : Math.round(mm * 10) / 10} mm`;

/** "Today" / "Tomorrow" / "Yesterday" / "Tue", relative to `today` (ISO date strings). */
export function dayLabel(date: ISODate, today: ISODate, opts: { tomorrow?: boolean } = {}): string {
  const delta = diffDays(today, date);
  if (delta === 0) return 'Today';
  if (opts.tomorrow && delta === 1) return 'Tomorrow';
  if (opts.tomorrow && delta === -1) return 'Yesterday';
  return weekdayShort(date);
}

/** Short condition phrase for a day, e.g. "dry", "heavy rain 26 mm", "humid". */
export function describeConditions(day: WeatherDay): string {
  const icon = dayIcon(day);
  if (icon === 'snow' && day.precipMm > 0) return `snow ${fmtMm(day.precipMm)}`;
  if (day.precipMm >= 10) return `heavy rain ${fmtMm(day.precipMm)}`;
  if (day.precipMm >= 1) return `rain ${fmtMm(day.precipMm)}`;
  if (day.precipProbPct >= 50) return `${Math.round(day.precipProbPct)}% chance of rain`;
  if (day.humidityMeanPct < 45) return 'dry';
  if (day.humidityMeanPct >= 80) return 'humid';
  return weatherCodeInfo(day.weatherCode).label === 'Unknown'
    ? 'fair'
    : weatherCodeInfo(day.weatherCode).label.toLowerCase();
}

/** Today's row, or `undefined` if the snapshot does not cover today. */
export function todayOf(snapshot: WeatherSnapshot): WeatherDay | undefined {
  return snapshot.daily.find((d) => d.date === snapshot.today);
}

/**
 * One-line summary for today, e.g. "31°/22°, dry, UV 9" or
 * "17°/12°, heavy rain 26 mm, gusts 76 km/h".
 */
export function summarizeWeather(snapshot: WeatherSnapshot, units: TemperatureUnit): string {
  const day = todayOf(snapshot);
  if (!day) {
    return snapshot.current ? `${formatTemp(snapshot.current.tempC, units)} now` : 'Forecast unavailable';
  }
  const parts = [`${formatTemp(day.tempMaxC, units)}/${formatTemp(day.tempMinC, units)}`];
  parts.push(describeConditions(day));
  if (day.windGustMaxKmh >= 50) parts.push(`gusts ${Math.round(day.windGustMaxKmh)} km/h`);
  if (day.uvIndexMax >= 3) parts.push(`UV ${Math.round(day.uvIndexMax)}`);
  return parts.join(', ');
}

/** "Tue · 24°/15° · Partly cloudy · 40% rain" */
export function describeDay(day: WeatherDay, today: ISODate, units: TemperatureUnit): string {
  const parts = [
    dayLabel(day.date, today, { tomorrow: true }),
    `${formatTemp(day.tempMaxC, units)}/${formatTemp(day.tempMinC, units)}`,
    weatherCodeInfo(day.weatherCode).label === 'Unknown'
      ? describeConditions(day)
      : weatherCodeInfo(day.weatherCode).label,
  ];
  if (day.precipProbPct >= 20 || day.precipMm >= 1) {
    parts.push(day.precipMm >= 1 ? `${fmtMm(day.precipMm)} rain` : `${Math.round(day.precipProbPct)}% rain`);
  }
  return parts.join(' · ');
}

export interface ForecastStripDay {
  date: ISODate;
  /** "Today", then short weekday names ("Tue"). */
  label: string;
  maxC: number;
  minC: number;
  precipProbPct: number;
  precipMm: number;
  icon: WeatherIcon;
}

/** Next `days` days starting today (fewer if the snapshot ends sooner). */
export function forecastStrip(snapshot: WeatherSnapshot, days = 3): ForecastStripDay[] {
  return snapshot.daily
    .filter((d) => d.date >= snapshot.today)
    .slice(0, Math.max(0, days))
    .map((d) => ({
      date: d.date,
      label: dayLabel(d.date, snapshot.today),
      maxC: d.tempMaxC,
      minC: d.tempMinC,
      precipProbPct: d.precipProbPct,
      precipMm: d.precipMm,
      icon: dayIcon(d),
    }));
}
