import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ fetchOpenMeteoData: vi.fn(), fetchWeatherExtras: vi.fn() }));
vi.mock('@/services/weatherService', () => mocks);

const { clearForecastSources, getForecastSource } = await import('./forecastSource');

const MINUTE = 60_000;
const REUSE = 15 * MINUTE;

beforeEach(() => {
  vi.useFakeTimers();
  vi.resetAllMocks();
  clearForecastSources();
  mocks.fetchOpenMeteoData.mockImplementation(() => Promise.resolve({}));
  mocks.fetchWeatherExtras.mockResolvedValue({ aqi: 28, nwsAlerts: [] });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('getForecastSource', () => {
  it('shares one download between loads, in flight and after it lands', async () => {
    const first = getForecastSource(1, 2, REUSE);
    expect(getForecastSource(1, 2, REUSE)).toBe(first);
    await first.extras;
    vi.advanceTimersByTime(14 * MINUTE);
    expect(getForecastSource(1, 2, REUSE)).toBe(first);
    expect(mocks.fetchOpenMeteoData).toHaveBeenCalledTimes(1);
    expect(mocks.fetchWeatherExtras).toHaveBeenCalledTimes(1);
  });

  it('downloads again once too old, for another place, or by default', () => {
    getForecastSource(1, 2, REUSE);
    getForecastSource(1, 3, REUSE);
    expect(mocks.fetchOpenMeteoData).toHaveBeenCalledTimes(2);
    getForecastSource(1, 2);
    expect(mocks.fetchOpenMeteoData).toHaveBeenCalledTimes(3);
    vi.advanceTimersByTime(REUSE);
    getForecastSource(1, 2, REUSE);
    expect(mocks.fetchOpenMeteoData).toHaveBeenCalledTimes(4);
  });

  it('retries after a failed forecast', async () => {
    mocks.fetchOpenMeteoData.mockRejectedValueOnce(new Error('offline'));
    await expect(getForecastSource(1, 2, REUSE).data).rejects.toThrow('offline');
    await expect(getForecastSource(1, 2, REUSE).data).resolves.toEqual({});
  });

  it('retries when the extras failed, so missing alerts are not kept', async () => {
    mocks.fetchWeatherExtras.mockRejectedValueOnce(new Error('offline'));
    const first = getForecastSource(1, 2, REUSE);
    await expect(first.extras).resolves.toEqual({ aqi: null, nwsAlerts: [] });
    expect(getForecastSource(1, 2, REUSE)).not.toBe(first);
  });

  it('drops the oldest download beyond its limit', () => {
    for (let lon = 0; lon < 13; lon += 1) getForecastSource(1, lon, REUSE);
    getForecastSource(1, 12, REUSE);
    expect(mocks.fetchOpenMeteoData).toHaveBeenCalledTimes(13);
    getForecastSource(1, 0, REUSE);
    expect(mocks.fetchOpenMeteoData).toHaveBeenCalledTimes(14);
  });
});
