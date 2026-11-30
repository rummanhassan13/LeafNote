import { rateLimitedBody, rawForecasts } from '../__fixtures__';
import {
  buildForecastUrl,
  fetchForecast,
  parseForecastResponse,
  WeatherFetchError,
  type FetchLike,
} from '../openMeteo';

const jsonResponse = (body: unknown, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
});

describe('buildForecastUrl', () => {
  it('uses the production endpoint and parameters', () => {
    const url = new URL(buildForecastUrl(38.7, -9.1));
    expect(url.origin + url.pathname).toBe('https://api.open-meteo.com/v1/forecast');
    const p = url.searchParams;
    expect(p.get('daily')).toBe(
      'weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,' +
        'wind_gusts_10m_max,uv_index_max,et0_fao_evapotranspiration,relative_humidity_2m_mean',
    );
    expect(p.get('hourly')).toBe('precipitation,precipitation_probability');
    expect(p.get('current')).toBe('temperature_2m,relative_humidity_2m,weather_code');
    expect(p.get('timezone')).toBe('auto');
    expect(p.get('past_days')).toBe('3');
    expect(p.get('forecast_days')).toBe('7');
    expect(p.get('wind_speed_unit')).toBe('kmh');
  });

  it('rounds coordinates to 1 decimal', () => {
    const p = new URL(buildForecastUrl(38.72509, -9.1498)).searchParams;
    expect(p.get('latitude')).toBe('38.7');
    expect(p.get('longitude')).toBe('-9.1');
    const q = new URL(buildForecastUrl(-33.86785, 151.20732)).searchParams;
    expect(q.get('latitude')).toBe('-33.9');
    expect(q.get('longitude')).toBe('151.2');
    expect(new URL(buildForecastUrl(-0.04, 52)).searchParams.get('latitude')).toBe('0.0');
  });
});

describe('parseForecastResponse', () => {
  it('accepts a real recorded response unchanged', () => {
    const parsed = parseForecastResponse(rawForecasts.recordedBerlin);
    expect(parsed.daily.time).toHaveLength(10);
    expect(parsed.hourly.time).toHaveLength(240);
    expect(parsed.daily.temperature_2m_max).toEqual(rawForecasts.recordedBerlin.daily.temperature_2m_max);
    expect(parsed.timezone).toBe('Europe/Berlin');
    expect(parsed.utc_offset_seconds).toBe(3600);
  });

  it('pads short series, keeps nulls and drops non-numbers', () => {
    const parsed = parseForecastResponse({
      utc_offset_seconds: 0,
      daily: {
        time: ['2026-01-01', '2026-01-02', '2026-01-03'],
        temperature_2m_max: [5, null, 'x'],
        precipitation_sum: [1.2],
      },
    });
    expect(parsed.daily.temperature_2m_max).toEqual([5, null, null]);
    expect(parsed.daily.precipitation_sum).toEqual([1.2, null, null]);
    expect(parsed.daily.uv_index_max).toEqual([null, null, null]);
    expect(parsed.hourly.time).toEqual([]);
    expect(parsed.current).toBeUndefined();
  });

  it('rejects API error bodies and payloads without daily data', () => {
    expect(() => parseForecastResponse(rateLimitedBody)).toThrow(/Daily API request limit exceeded/);
    expect(() => parseForecastResponse({ latitude: 1 })).toThrow(WeatherFetchError);
    expect(() => parseForecastResponse(null)).toThrow(WeatherFetchError);
  });
});

describe('fetchForecast', () => {
  it('requests the rounded URL and returns a typed response', async () => {
    const fetchImpl = jest.fn<ReturnType<FetchLike>, Parameters<FetchLike>>(async () =>
      jsonResponse(rawForecasts.recordedLisbon),
    );
    const res = await fetchForecast(38.7123, -9.1456, fetchImpl);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(fetchImpl.mock.calls[0][0]).toBe(buildForecastUrl(38.7, -9.1));
    expect(fetchImpl.mock.calls[0][1]?.signal).toBeDefined();
    expect(res.timezone).toBe('Europe/Lisbon');
  });

  it('treats a rate-limit body with HTTP 200 as a failure', async () => {
    const err = await fetchForecast(1, 2, async () => jsonResponse(rateLimitedBody, 200)).catch((e) => e);
    expect(err).toBeInstanceOf(WeatherFetchError);
    expect(err.kind).toBe('invalid');
    expect(err.message).toMatch(/Daily API request limit exceeded/);
  });

  it.each([429, 400])('reports HTTP %i with the API reason', async (status) => {
    const err = await fetchForecast(1, 2, async () => jsonResponse(rateLimitedBody, status)).catch((e) => e);
    expect(err).toBeInstanceOf(WeatherFetchError);
    expect(err.kind).toBe('http');
    expect(err.status).toBe(status);
    expect(err.message).toMatch(new RegExp(`HTTP ${status}: Daily API request limit`));
  });

  it('wraps network errors', async () => {
    const err = await fetchForecast(1, 2, async () => {
      throw new TypeError('fetch failed');
    }).catch((e) => e);
    expect(err).toBeInstanceOf(WeatherFetchError);
    expect(err.kind).toBe('network');
  });

  it('times out even if fetch ignores the abort signal', async () => {
    const never: FetchLike = () => new Promise(() => {});
    const err = await fetchForecast(1, 2, never, undefined, 20).catch((e) => e);
    expect(err).toBeInstanceOf(WeatherFetchError);
    expect(err.kind).toBe('timeout');
  });

  it('aborts the underlying request on timeout', async () => {
    let seen: AbortSignal | undefined;
    const hang: FetchLike = (_url, init) => {
      seen = init?.signal;
      return new Promise(() => {});
    };
    await fetchForecast(1, 2, hang, undefined, 10).catch(() => undefined);
    expect(seen?.aborted).toBe(true);
  });

  it('honours an external abort signal', async () => {
    const controller = new AbortController();
    const p = fetchForecast(1, 2, () => new Promise(() => {}), controller.signal, 5_000);
    controller.abort();
    await expect(p).rejects.toMatchObject({ kind: 'aborted' });
    const pre = new AbortController();
    pre.abort();
    await expect(fetchForecast(1, 2, async () => jsonResponse({}), pre.signal)).rejects.toMatchObject({
      kind: 'aborted',
    });
  });

  it('reports invalid JSON', async () => {
    const bad = async () => ({
      ok: true,
      status: 200,
      json: async () => {
        throw new SyntaxError('Unexpected token <');
      },
    });
    await expect(fetchForecast(1, 2, bad)).rejects.toMatchObject({ kind: 'invalid' });
  });
});
