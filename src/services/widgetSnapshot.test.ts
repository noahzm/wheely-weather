/// <reference types="node" />
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

import { describe, expect, it, vi } from 'vitest';

import { THRESHOLDS, formatIssuesAsSentence, getMessage, getOverallStatus } from '@/domain';
import type { ForecastSnapshot } from '@/services/forecastSnapshot';
import { buildMockWeather } from '@/services/mockWeather';
import { DEFAULT_EXPOSURE_LEVEL } from '@/types/settings';

import { buildWeatherFromData, type OpenMeteoData } from '@/services/weatherParsing';

import {
  buildWidgetSnapshot,
  upcomingForecasts,
  WIDGET_HOURS_AHEAD,
  widgetPlaceId,
} from './widgetSnapshot';

const FETCHED_AT = new Date('2026-09-23T14:00:00Z');

function buildSnapshot(
  scenario: string,
  overrides: Partial<ForecastSnapshot> = {},
): ForecastSnapshot {
  const weather = buildMockWeather(scenario);
  if (!weather) throw new Error(`mock weather fixture missing: ${scenario}`);
  return {
    weather,
    location: 'Raleigh',
    lastUpdated: FETCHED_AT,
    isManualLocation: true,
    isDeviceLocation: false,
    mockScenario: null,
    source: 'manual',
    acclimatization: {
      homeBaseline: null,
      thresholds: THRESHOLDS,
      exposureLevel: DEFAULT_EXPOSURE_LEVEL,
    },
    ...overrides,
  };
}

describe('buildWidgetSnapshot', () => {
  it('never publishes mock previews to the widget', () => {
    const mock = buildSnapshot('ride', { mockScenario: 'ride' });
    expect(buildWidgetSnapshot(mock, 'fahrenheit')).toBeNull();
  });

  it('shows the sky as the detail on a ride day', () => {
    const snapshot = buildSnapshot('ride');
    const widget = buildWidgetSnapshot(snapshot, 'fahrenheit');
    expect(widget).toMatchObject({
      status: 'yes',
      condition: 'good',
      detail: snapshot.weather.condition,
      location: 'Raleigh',
      isCurrentLocation: false,
      updatedAt: FETCHED_AT.toISOString(),
    });
    expect(widget?.headline.length).toBeGreaterThan(0);
  });

  it('prefers improvement timing, then issues, when it is not a ride day', () => {
    const snapshot = buildSnapshot('rest');
    const { weather } = snapshot;
    const status = getOverallStatus(weather, THRESHOLDS);
    const message = getMessage(weather, status, THRESHOLDS, 'fahrenheit');
    const widget = buildWidgetSnapshot(snapshot, 'fahrenheit');
    expect(widget?.status).toBe(status);
    expect(status).not.toBe('yes');
    expect(widget?.detail).toBe(
      message.timing ?? (formatIssuesAsSentence(message.issues) || message.lead),
    );
  });

  it('says to wait, and why, when it is bad now but good later', () => {
    const widget = buildWidgetSnapshot(buildSnapshot('wait'), 'fahrenheit');
    expect(widget).toMatchObject({
      status: 'yes',
      waiting: true,
      detail: 'Now: rain expected (95%)',
      symbol: 'cloud.rain.fill',
    });
    expect(widget?.headline).toMatch(/(AM|PM)$/);
  });

  it('is not waiting on a plain ride day', () => {
    const widget = buildWidgetSnapshot(buildSnapshot('ride'), 'fahrenheit');
    expect(widget?.waiting).toBe(false);
  });

  it("paints the home screen's sky for the verdict's weather", () => {
    const snapshot = buildSnapshot('ride', {
      weather: { ...buildSnapshot('ride').weather, weatherCode: 95 },
    });
    expect(buildWidgetSnapshot(snapshot, 'fahrenheit')?.sky).toBe('storm');
  });

  it('shares the dry heat scene with the app', () => {
    const snapshot = buildSnapshot('heat');
    expect(buildWidgetSnapshot(snapshot, 'fahrenheit')?.sky).toBe('heat');
  });

  it('shows the sky outside while waiting', () => {
    expect(buildWidgetSnapshot(buildSnapshot('wait'), 'fahrenheit')?.sky).toBe('rain');
  });

  it('falls back to a no-go sky while waiting without a weather code', () => {
    const { weather } = buildSnapshot('wait');
    const windy = { weatherCode: null, rainChance: 0, precipitation: 0, windSpeed: 45 };
    const snapshot = buildSnapshot('wait', { weather: { ...weather, ...windy } });
    expect(buildWidgetSnapshot(snapshot, 'fahrenheit')).toMatchObject({
      status: 'yes',
      waiting: true,
      sky: 'rain',
    });
  });

  it('is night when the hour in the scene is dark', () => {
    // The mock's hours count from now, so an evening run would start after dark.
    vi.useFakeTimers({ now: new Date(2026, 8, 23, 12) });
    const day = buildSnapshot('ride');
    vi.useRealTimers();
    expect(buildWidgetSnapshot(day, 'fahrenheit')?.night).toBe(false);
    const { weather } = day;
    const [now, ...later] = weather.hourly;
    const [today] = weather.daily;
    if (!now || !today) throw new Error('The mock has no hours');
    const dark = buildSnapshot('ride', {
      weather: {
        ...weather,
        hourly: [{ ...now, hour: 23 }, ...later],
        daily: [{ ...today, rideWindow: undefined }],
      },
    });
    expect(buildWidgetSnapshot(dark, 'fahrenheit')?.night).toBe(true);
  });

  it('has no upcoming verdicts without a raw forecast to re-rate', () => {
    // Mocks, and snapshots restored from the disk cache, carry no payload.
    expect(buildWidgetSnapshot(buildSnapshot('ride'), 'fahrenheit')?.upcoming).toEqual([]);
  });

  it('flags a forecast that follows the device location', () => {
    const snapshot = buildSnapshot('ride', { isDeviceLocation: true, source: 'device' });
    expect(buildWidgetSnapshot(snapshot, 'fahrenheit')?.isCurrentLocation).toBe(true);
  });

  it('shortens neighborhood labels for narrow widgets while keeping city-state labels', () => {
    const neighborhood = buildSnapshot('ride', { location: 'Upper West Side, New York, NY' });
    expect(buildWidgetSnapshot(neighborhood, 'fahrenheit')?.location).toBe('Upper West Side');

    const cityState = buildSnapshot('ride', { location: 'Raleigh, NC' });
    expect(buildWidgetSnapshot(cityState, 'fahrenheit')?.location).toBe('Raleigh, NC');
  });

  it('formats the temperature in the requested unit', () => {
    const snapshot = buildSnapshot('ride', {
      weather: { ...buildSnapshot('ride').weather, temperature: 68 },
    });
    expect(buildWidgetSnapshot(snapshot, 'fahrenheit')?.temperature).toBe('68°');
    expect(buildWidgetSnapshot(snapshot, 'celsius')?.temperature).toBe('20°');
  });

  it('maps the weather code to an SF Symbol', () => {
    const snapshot = buildSnapshot('ride', {
      weather: { ...buildSnapshot('ride').weather, weatherCode: 95 },
    });
    expect(buildWidgetSnapshot(snapshot, 'fahrenheit')?.symbol).toBe('cloud.bolt.fill');
  });

  it('builds a concise shortDetail for small widgets without multi-issue chains', () => {
    const mixed = buildWidgetSnapshot(buildSnapshot('maybe'), 'fahrenheit');
    expect(mixed?.shortDetail.length).toBeGreaterThan(0);
    expect(mixed?.shortDetail.length).toBeLessThanOrEqual(mixed?.detail.length ?? 0);

    const waiting = buildWidgetSnapshot(buildSnapshot('wait'), 'fahrenheit');
    expect(waiting?.shortDetail).toBe('Rain expected (95%)');

    const ride = buildWidgetSnapshot(buildSnapshot('ride'), 'fahrenheit');
    // The same words, except that a span may say AM or PM once ("12–3 PM").
    expect(ride?.shortDetail).toBe(ride?.detail.replace(/ ([AP]M)–(\d+ \1)/, '–$2'));
  });

  it('names the drawn icon for clothing and leaves weather glyphs to SF Symbols', () => {
    const kit = ['ride', 'maybe', 'rest', 'heat', 'wait'].flatMap(
      (scenario) => buildWidgetSnapshot(buildSnapshot(scenario), 'fahrenheit')?.kit ?? [],
    );
    const worn = kit.filter((item) => item.kind === 'wear');
    expect(worn.length).toBeGreaterThan(0);
    for (const item of worn) expect(item.icon, item.label).toBeTruthy();
    for (const item of kit) expect(['Umbrella', 'CloudRain', 'Wind']).not.toContain(item.icon);
  });

  it('includes a 0–5 star rating matching the ride score', () => {
    const ride = buildWidgetSnapshot(buildSnapshot('ride'), 'fahrenheit');
    const rest = buildWidgetSnapshot(buildSnapshot('rest'), 'fahrenheit');
    expect(ride?.stars).toBe(5);
    expect(rest?.stars).toBe(0.5);
  });

  it('includes compact kit items for the large widget and respects gearMode', () => {
    vi.useFakeTimers();
    try {
      // Pin midday local time so mock scenarios always evaluate a daylight window.
      vi.setSystemTime(new Date(2026, 6, 15, 11, 0, 0));
      const restCasual = buildWidgetSnapshot(buildSnapshot('rest'), 'fahrenheit', 'casual');
      const restPro = buildWidgetSnapshot(buildSnapshot('rest'), 'fahrenheit', 'pro');
      expect(restCasual?.kit.length).toBeGreaterThan(0);
      expect(restCasual?.kit.length).toBeLessThanOrEqual(5);
      expect(restCasual?.kit.some((item) => item.kind === 'pack')).toBe(true);
      expect(restPro?.kit.map((item) => item.label)).not.toEqual(
        restCasual?.kit.map((item) => item.label),
      );

      const heat = buildWidgetSnapshot(buildSnapshot('heat'), 'fahrenheit');
      expect(heat?.kit.some((item) => item.kind === 'prep')).toBe(true);
      expect(heat?.kit.some((item) => item.symbol === 'sunglasses.fill')).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('formats stable coordinate-based place IDs for pinned widgets', () => {
    expect(widgetPlaceId({ lat: 37.774_929, lon: -122.419_416 })).toBe('37.7749,-122.4194');
  });
});

/**
 * A two-day forecast fetched at 2 PM (UTC, to keep times readable): raining
 * through 3 PM, then dry. Sunset is 7 PM, so today's best window is 4–7 PM.
 */
function makeForecastData(hourCount = 36): OpenMeteoData {
  const time = Array.from({ length: hourCount }, (_, i) => {
    const date = new Date(Date.UTC(2026, 8, 23, 14 + i));
    return date.toISOString().slice(0, 16);
  });
  const raining = (i: number) => i < 2;
  return {
    utc_offset_seconds: 0,
    current: {
      time: '2026-09-23T14:00',
      temperature_2m: 66,
      apparent_temperature: 66,
      wind_speed_10m: 5,
      wind_gusts_10m: 8,
      dewpoint_2m: 50,
      weather_code: 63,
      wind_direction_10m: 180,
    },
    hourly: {
      time,
      temperature_2m: time.map(() => 68),
      apparent_temperature: time.map(() => 68),
      wind_speed_10m: time.map(() => 5),
      wind_gusts_10m: time.map(() => 8),
      precipitation_probability: time.map((_, i) => (raining(i) ? 95 : 0)),
      precipitation: time.map((_, i) => (raining(i) ? 3 : 0)),
      weather_code: time.map((_, i) => (raining(i) ? 63 : 1)),
      dewpoint_2m: time.map(() => 50),
      uv_index: time.map(() => 3),
    },
    daily: {
      time: ['2026-09-23', '2026-09-24'],
      sunrise: ['2026-09-23T07:00', '2026-09-24T07:00'],
      sunset: ['2026-09-23T19:00', '2026-09-24T19:00'],
      apparent_temperature_max: [70, 70],
      temperature_2m_max: [70, 70],
      temperature_2m_min: [55, 55],
      wind_speed_10m_max: [8, 8],
      wind_gusts_10m_max: [12, 12],
      precipitation_probability_max: [95, 0],
      weather_code: [63, 1],
      uv_index_max: [5, 5],
    },
  };
}

function snapshotFromForecast(data: OpenMeteoData, aqi: number | null = null): ForecastSnapshot {
  const weather = { ...buildWeatherFromData(data, THRESHOLDS), aqi };
  return { ...buildSnapshot('ride'), weather, forecastData: data };
}

describe('upcoming verdicts', () => {
  it.runIf(process.platform === 'darwin')(
    'decodes the app payload with the widget’s Swift decoder',
    () => {
      const widget = buildWidgetSnapshot(snapshotFromForecast(makeForecastData()), 'fahrenheit');
      if (!widget) throw new Error('Missing widget fixture');
      const first = widget.upcoming[0];
      if (!first) throw new Error('Missing projected hour');
      const input = ['targets/widget/WidgetPayload.swift', 'scripts/verify-widget.swift']
        .map((file) => readFileSync(file, 'utf8'))
        .join('\n');
      const result = execFileSync('/usr/bin/xcrun', ['swift', '-', JSON.stringify(widget)], {
        input,
        encoding: 'utf8',
        timeout: 30_000,
      });
      expect(JSON.parse(result)).toEqual({
        location: widget.location,
        device: widget.isCurrentLocation,
        offset: widget.utcOffsetSeconds,
        headline: widget.headline,
        stars: widget.stars,
        waiting: widget.waiting,
        kit: widget.kit.map(({ icon }) => icon).filter(Boolean),
        hours: WIDGET_HOURS_AHEAD,
        nextAt: Date.parse(first.at) / 1000,
        nextSky: first.sky,
        nextCondition: first.hourCondition,
        nextNight: first.night,
      });
    },
    35_000,
  );

  it('rates each of the next hours, starting at the top of each hour', () => {
    const widget = buildWidgetSnapshot(snapshotFromForecast(makeForecastData()), 'fahrenheit');
    expect(widget?.upcoming).toHaveLength(WIDGET_HOURS_AHEAD);
    expect(widget?.upcoming[0]?.at).toBe('2026-09-23T15:00:00.000Z');
    expect(widget?.upcoming.at(-1)?.at).toBe('2026-09-24T08:00:00.000Z');
  });

  it('switches from waiting to go once the dry window opens', () => {
    const widget = buildWidgetSnapshot(snapshotFromForecast(makeForecastData()), 'fahrenheit');
    expect(widget).toMatchObject({ status: 'yes', waiting: true });
    expect(widget?.headline).toMatch(/4 PM$/);
    // Still raining at 3 PM; the window opens at 4.
    expect(widget?.upcoming[0]).toMatchObject({ waiting: true });
    expect(widget?.upcoming[1]).toMatchObject({
      at: '2026-09-23T16:00:00.000Z',
      status: 'yes',
      waiting: false,
      symbol: 'sun.max.fill',
    });
    expect(widget?.upcoming[1]?.headline).not.toMatch(/(AM|PM)$/);
  });

  it('rates each upcoming hour on its own for the hour strip', () => {
    const widget = buildWidgetSnapshot(snapshotFromForecast(makeForecastData()), 'fahrenheit');
    // 3 PM is still raining; the verdict then is waiting for the 4 PM window.
    expect(widget?.upcoming[0]).toMatchObject({ hourCondition: 'bad', sky: 'rain' });
    expect(widget?.upcoming[1]).toMatchObject({ hourCondition: 'good', sky: 'clear' });
  });

  it("moves on to tomorrow's window after sunset", () => {
    const widget = buildWidgetSnapshot(snapshotFromForecast(makeForecastData()), 'fahrenheit');
    // 8 PM: no daylight left today.
    expect(widget?.upcoming[5]?.detail).toMatch(/^Tomorrow/);
  });

  it('counts the new date as today after midnight', () => {
    const widget = buildWidgetSnapshot(snapshotFromForecast(makeForecastData()), 'fahrenheit');
    // 1 AM: the 7–10 AM window is today's now, not tomorrow's.
    expect(widget?.upcoming[10]?.at).toBe('2026-09-24T01:00:00.000Z');
    expect(widget?.upcoming[10]?.detail).toBe('Best 7 AM–10 AM');
  });

  it("carries today's AQI into remaining hours today, but drops it after midnight", () => {
    const upcoming = upcomingForecasts(snapshotFromForecast(makeForecastData(), 160));
    expect(upcoming[0]?.weather.aqi).toBe(160);
    // 10 hours past 2 PM is midnight (the next local day): yesterday's AQI must not carry over.
    expect(upcoming[9]?.at.toISOString()).toBe('2026-09-24T00:00:00.000Z');
    expect(upcoming[9]?.weather.aqi).toBeNull();
    expect(upcoming[9]?.weather.daily[0]?.condition).toBe('good');
  });

  it('aligns upcoming timestamps on exact local hours for half-hour UTC offsets', () => {
    // St. John's (UTC-3:30 = -12600s): 2:00 PM local is 17:30 UTC; 3:00 PM local is 18:30 UTC.
    const halfHourData = { ...makeForecastData(), utc_offset_seconds: -12_600 };
    const upcoming = upcomingForecasts(snapshotFromForecast(halfHourData));
    expect(upcoming[0]?.at.toISOString()).toBe('2026-09-23T18:30:00.000Z');
  });

  it("hands over the place's UTC offset, for the hour strip's times", () => {
    const tokyo = { ...makeForecastData(), utc_offset_seconds: 32_400 };
    const widget = buildWidgetSnapshot(snapshotFromForecast(tokyo), 'fahrenheit');
    expect(widget?.utcOffsetSeconds).toBe(32_400);
    expect(buildWidgetSnapshot(buildSnapshot('ride'), 'fahrenheit')?.utcOffsetSeconds).toBeNull();
  });

  it('stops where the hourly data ends', () => {
    const upcoming = upcomingForecasts(snapshotFromForecast(makeForecastData(5)));
    expect(upcoming).toHaveLength(4);
  });

  it('trims projected daily forecasts to today and tomorrow', () => {
    const base = makeForecastData();
    const eightDays = {
      ...base,
      daily: {
        time: Array.from({ length: 8 }, (_, i) => `2026-09-${String(23 + i).padStart(2, '0')}`),
        sunrise: Array.from(
          { length: 8 },
          (_, i) => `2026-09-${String(23 + i).padStart(2, '0')}T07:00`,
        ),
        sunset: Array.from(
          { length: 8 },
          (_, i) => `2026-09-${String(23 + i).padStart(2, '0')}T19:00`,
        ),
        apparent_temperature_max: Array.from({ length: 8 }, () => 70),
        temperature_2m_max: Array.from({ length: 8 }, () => 70),
        temperature_2m_min: Array.from({ length: 8 }, () => 55),
        wind_speed_10m_max: Array.from({ length: 8 }, () => 8),
        wind_gusts_10m_max: Array.from({ length: 8 }, () => 12),
        precipitation_probability_max: Array.from({ length: 8 }, () => 0),
        weather_code: Array.from({ length: 8 }, () => 1),
        uv_index_max: Array.from({ length: 8 }, () => 5),
      },
    };
    const upcoming = upcomingForecasts(snapshotFromForecast(eightDays));
    expect(upcoming[0]?.weather.daily).toHaveLength(2);
    expect(upcoming.at(-1)?.weather.daily).toHaveLength(2);
  });

  it('honors snapshot.rideDuration when rating future windows', () => {
    const snapshot = {
      ...snapshotFromForecast(makeForecastData()),
      rideDuration: '1h' as const,
    };
    const widget = buildWidgetSnapshot(snapshot, 'fahrenheit');
    // At 1 AM tomorrow, a 1-hour window spans 7 AM–8 AM instead of 7 AM–10 AM.
    expect(widget?.upcoming[10]?.detail).toBe('Best 7 AM–8 AM');
  });

  it('keeps rating tonight after sunset when snapshot.nightRiding is true', () => {
    const snapshot = {
      ...snapshotFromForecast(makeForecastData()),
      nightRiding: true,
    };
    const widget = buildWidgetSnapshot(snapshot, 'fahrenheit');
    // 8 PM (upcoming[5]): instead of moving on to Tomorrow, tonight is still open.
    expect(widget?.upcoming[5]?.detail).not.toMatch(/^Tomorrow/);
  });

  it('emits ISO window bounds and span so the hour strip can outline the ride window', () => {
    const widget = buildWidgetSnapshot(snapshotFromForecast(makeForecastData()), 'fahrenheit');
    // Today's window is 4 PM–7 PM UTC.
    expect(widget?.windowSpan).toBe('4 PM–7 PM');
    expect(widget?.windowStart).toBe('2026-09-23T16:00:00.000Z');
    expect(widget?.windowEnd).toBe('2026-09-23T19:00:00.000Z');
    // After sunset (upcoming[5] = 8 PM), window moves to tomorrow 7 AM–10 AM.
    expect(widget?.upcoming[5]?.windowSpan).toBe('Tomorrow 7 AM–10 AM');
    expect(widget?.upcoming[5]?.windowStart).toBe('2026-09-24T07:00:00.000Z');
    expect(widget?.upcoming[5]?.windowEnd).toBe('2026-09-24T10:00:00.000Z');
  });

  it('omits window bounds on no-go forecasts', () => {
    const data = makeForecastData();
    const stormy: OpenMeteoData = {
      ...data,
      hourly: {
        ...data.hourly,
        precipitation_probability: data.hourly.time.map(() => 95),
        precipitation: data.hourly.time.map(() => 5),
        weather_code: data.hourly.time.map(() => 95),
      },
    };
    const widget = buildWidgetSnapshot(snapshotFromForecast(stormy), 'fahrenheit');
    expect(widget?.status).toBe('no');
    expect(widget?.windowStart).toBeNull();
    expect(widget?.windowEnd).toBeNull();
  });
});
