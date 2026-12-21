import { describe, expect, it } from 'vitest';

import { THRESHOLDS } from '../domain/constants';
import { getRideVerdict } from '../domain/verdict';

import { forecastFromHour } from './weatherParsing';
import { buildWeatherFromData, type OpenMeteoData } from './weatherService';

// This covers the Open-Meteo parsing layer inside buildWeatherFromData —
// current-hour alignment, the daylight-window aggregation used to rate daily
// conditions, and the defensive null-filtering that drops malformed rows
// instead of fabricating 0°/0% values. Exercised through the exported
// buildWeatherFromData surface rather than the internal parse* helpers, which
// aren't exported (matches the rest of this codebase's test style).

function hourTime(dateISO: string, hour: number): string {
  return `${dateISO}T${String(hour).padStart(2, '0')}:00`;
}

// DailyWeather.date is typed as Date | string (other producers, e.g. cache
// decoding, may hand back a string); parseDaily always builds a real Date,
// but normalize defensively so the test isn't tied to that internal.
function toISODate(value: Date | string): string {
  return (typeof value === 'string' ? new Date(value) : value).toISOString().slice(0, 10);
}

const DEFAULT_HOURLY_TIME = Array.from({ length: 6 }, (_, i) => hourTime('2024-01-15', i));
const DEFAULT_DAILY_TIME = ['2024-01-15'];

interface Fixture {
  utcOffsetSeconds?: number;
  current?: Partial<NonNullable<OpenMeteoData['current']>>;
  hourly?: Partial<OpenMeteoData['hourly']>;
  daily?: Partial<OpenMeteoData['daily']>;
}

/**
 * Builds a minimal, fully-populated Open-Meteo payload. Tests only need to
 * override the specific fields they're exercising; array lengths follow
 * whatever `hourly.time`/`daily.time` override is passed in.
 */
function makeOpenMeteoData(fixture: Fixture = {}): OpenMeteoData {
  const hourlyTime = fixture.hourly?.time ?? DEFAULT_HOURLY_TIME;
  const n = hourlyTime.length;
  const dailyTime = fixture.daily?.time ?? DEFAULT_DAILY_TIME;
  const dn = dailyTime.length;

  return {
    utc_offset_seconds: fixture.utcOffsetSeconds ?? 0,
    current: {
      time: hourTime('2024-01-15', 2),
      temperature_2m: 60,
      apparent_temperature: 62,
      wind_speed_10m: 5,
      wind_gusts_10m: 10,
      dewpoint_2m: 45,
      weather_code: 1,
      wind_direction_10m: 180,
      ...fixture.current,
    },
    hourly: {
      time: hourlyTime,
      temperature_2m: Array.from({ length: n }, () => 60),
      apparent_temperature: Array.from({ length: n }, () => 62),
      wind_speed_10m: Array.from({ length: n }, () => 5),
      wind_gusts_10m: Array.from({ length: n }, () => 8),
      precipitation_probability: Array.from({ length: n }, () => 0),
      weather_code: Array.from({ length: n }, () => 1),
      dewpoint_2m: Array.from({ length: n }, () => 45),
      uv_index: Array.from({ length: n }, () => 2),
      ...fixture.hourly,
    },
    daily: {
      time: dailyTime,
      sunrise: Array.from({ length: dn }, () => hourTime('2024-01-15', 7)),
      sunset: Array.from({ length: dn }, () => hourTime('2024-01-15', 18)),
      apparent_temperature_max: Array.from({ length: dn }, () => 70),
      temperature_2m_max: Array.from({ length: dn }, () => 68),
      temperature_2m_min: Array.from({ length: dn }, () => 48),
      wind_speed_10m_max: Array.from({ length: dn }, () => 8),
      wind_gusts_10m_max: Array.from({ length: dn }, () => 18),
      precipitation_probability_max: Array.from({ length: dn }, () => 10),
      weather_code: Array.from({ length: dn }, () => 1),
      uv_index_max: Array.from({ length: dn }, () => 5),
      ...fixture.daily,
    },
  };
}

describe('buildWeatherFromData — current-hour alignment', () => {
  it('starts the hourly window at the current hour and stops at the end of available data', () => {
    const hourlyTime = Array.from({ length: 15 }, (_, i) => hourTime('2024-01-15', i));
    const data = makeOpenMeteoData({
      current: { time: hourTime('2024-01-15', 3) },
      hourly: { time: hourlyTime },
    });

    const weather = buildWeatherFromData(data, THRESHOLDS);

    // The fixture only has 15 hours total, so the window is clipped to
    // indices 3..14 (12 hours) rather than padded to a full 36.
    expect(weather.hourly).toHaveLength(12);
    expect(weather.hourly[0]?.hour).toBe(3);
    expect(weather.hourly.at(-1)?.hour).toBe(14);
  });

  it('exposes up to 36 future hours and carries hourly wind direction', () => {
    const twoDays = [
      ...Array.from({ length: 24 }, (_, i) => hourTime('2024-01-15', i)),
      ...Array.from({ length: 24 }, (_, i) => hourTime('2024-01-16', i)),
    ];
    const data = makeOpenMeteoData({
      current: { time: hourTime('2024-01-15', 10), wind_direction_10m: 225 },
      hourly: {
        time: twoDays,
        wind_direction_10m: twoDays.map((_, i) => (i * 15) % 360),
      },
    });

    const weather = buildWeatherFromData(data, THRESHOLDS);

    expect(weather.hourly).toHaveLength(36);
    // Current observation wins for the Now hour; future hours keep forecast bearing.
    expect(weather.hourly[0]?.windDirection).toBe(225);
    expect(weather.hourly[1]?.windDirection).toBe((11 * 15) % 360);
    expect(weather.hourly.at(-1)?.hour).toBe(21);
  });

  it('falls back to the start of the array and zeroes rain/UV when the current hour is missing', () => {
    const hourlyTime = Array.from({ length: 5 }, (_, i) => hourTime('2024-01-15', i + 8));
    const data = makeOpenMeteoData({
      current: { time: hourTime('2024-01-15', 2) }, // not present in hourly.time
      hourly: { time: hourlyTime },
    });

    const weather = buildWeatherFromData(data, THRESHOLDS);

    expect(weather.hourly[0]?.hour).toBe(8);
    expect(weather.hourly).toHaveLength(5);
    expect(weather.rainChance).toBe(0);
    expect(weather.uvIndex).toBeNull();
  });

  it('reconciles the Now hour with the current observation so all now surfaces agree', () => {
    const hourlyTime = Array.from({ length: 6 }, (_, i) => hourTime('2024-01-15', i));
    const data = makeOpenMeteoData({
      current: {
        time: hourTime('2024-01-15', 2),
        temperature_2m: 71,
        apparent_temperature: 73,
        wind_speed_10m: 14,
        wind_gusts_10m: 22,
        dewpoint_2m: 58,
        weather_code: 3,
      },
      hourly: {
        time: hourlyTime,
        precipitation_probability: [0, 0, 34, 0, 0, 0],
        uv_index: [0, 0, 6, 0, 0, 0],
      },
    });

    const weather = buildWeatherFromData(data, THRESHOLDS);

    // Observed values win for the current hour; rain/UV stay with the hourly
    // forecast row because the observation carries neither.
    expect(weather.hourly[0]).toMatchObject({
      hour: 2,
      temperature: 71,
      feelsLike: 73,
      windSpeed: 14,
      windGust: 22,
      dewpoint: 58,
      weatherCode: 3,
      rainChance: 34,
      uv: 6,
    });
    // Later hours keep pure forecast values.
    expect(weather.hourly[1]?.temperature).toBe(60);
  });

  it('keeps the hourly gust on the Now hour when the observation reports none', () => {
    const data = makeOpenMeteoData({
      current: { wind_gusts_10m: null },
    });

    const weather = buildWeatherFromData(data, THRESHOLDS);

    expect(weather.hourly[0]?.windGust).toBe(8);
  });

  it('re-rates the Now hour from the observation so its condition matches the verdict inputs', () => {
    // The forecast row is calm (5 mph), but the observation reports a 35 mph
    // sustained wind with 45 mph gusts ('bad' tier) — the Now dot must not
    // read 'good'.
    const data = makeOpenMeteoData({
      current: { wind_speed_10m: 35, wind_gusts_10m: 45 },
    });

    const weather = buildWeatherFromData(data, THRESHOLDS);

    expect(weather.hourly[0]?.condition).toBe('bad');
    expect(weather.hourly[1]?.condition).toBe('good');
  });

  it('leaves forecast values in place when the current hour is not in the hourly array', () => {
    const hourlyTime = Array.from({ length: 3 }, (_, i) => hourTime('2024-01-15', i + 8));
    const data = makeOpenMeteoData({
      current: { time: hourTime('2024-01-15', 2), temperature_2m: 71 },
      hourly: { time: hourlyTime },
    });

    const weather = buildWeatherFromData(data, THRESHOLDS);

    expect(weather.hourly[0]?.temperature).toBe(60);
  });

  it('normalizes floating-point rain chance values to rounded whole percents', () => {
    const hourlyTime = Array.from({ length: 3 }, (_, i) => hourTime('2024-01-15', i));
    const data = makeOpenMeteoData({
      current: { time: hourTime('2024-01-15', 1) },
      hourly: {
        time: hourlyTime,
        precipitation_probability: [10.2, 56 + 1e-14, 77.8],
      },
      daily: {
        time: ['2024-01-15'],
        precipitation_probability_max: [44.6],
      },
    });

    const weather = buildWeatherFromData(data, THRESHOLDS);

    expect(weather.rainChance).toBe(56);
    expect(weather.hourly[0]?.rainChance).toBe(56);
    expect(weather.daily[0]?.rainChance).toBe(45);
  });
});

describe('buildWeatherFromData — rain amount', () => {
  it('carries the hourly amount through and lets a trace amount soften the rating', () => {
    const data = makeOpenMeteoData({
      hourly: {
        precipitation_probability: Array.from({ length: 24 }, () => 80),
        precipitation: Array.from({ length: 24 }, () => 0.1),
      },
    });
    const weather = buildWeatherFromData(data, THRESHOLDS);
    expect(weather.precipitation).toBeCloseTo(0.1);
    expect(weather.hourly[0]?.precipitation).toBeCloseTo(0.1);
    expect(weather.hourly[1]?.condition).toBe('marginal');
  });

  it('rates on chance alone when the provider sends no amount', () => {
    const data = makeOpenMeteoData({
      hourly: { precipitation_probability: Array.from({ length: 24 }, () => 80) },
    });
    const weather = buildWeatherFromData(data, THRESHOLDS);
    expect(weather.precipitation).toBeNull();
    expect(weather.hourly[1]?.condition).toBe('bad');
  });
});

describe('buildWeatherFromData — observed hazards in ride windows', () => {
  const morning = Array.from({ length: 5 }, (_, i) => hourTime('2024-01-15', i + 9));
  const daily = {
    sunrise: [hourTime('2024-01-15', 7)],
    sunset: [hourTime('2024-01-15', 14)],
  };

  it('waits for a later window when an observed storm contradicts a clear hourly forecast', () => {
    const data = makeOpenMeteoData({
      current: { time: morning[0], weather_code: 95 },
      hourly: { time: morning },
      daily,
    });

    const weather = buildWeatherFromData(data, THRESHOLDS);
    const verdict = getRideVerdict(weather, THRESHOLDS);

    expect(weather.hourly[0]?.condition).toBe('bad');
    expect(weather.daily[0]?.daylight?.find((h) => h.hour === 9)?.condition).toBe('bad');
    expect(weather.daily[0]?.rideWindow).toMatchObject({ startHour: 10, endHour: 13 });
    expect(verdict).toMatchObject({ when: 'wait', status: 'yes', weatherCode: 95 });
    expect(verdict.message.now).toBe('Thunderstorms');
    // Keep the provider's forecast intact for the widget's future-hour projections.
    expect(data.hourly.weather_code[0]).toBe(1);
  });

  it.each([
    { weather_code: 95 },
    { wind_speed_10m: 35 },
    { wind_gusts_10m: 45 },
    { temperature_2m: 100 },
    { dewpoint_2m: 80 },
  ])(
    'keeps a no-go verdict when every remaining window includes an observed hazard: %j',
    (current) => {
      const weather = buildWeatherFromData(
        makeOpenMeteoData({
          current: { time: morning[0], ...current },
          hourly: { time: morning.slice(0, 3) },
          daily,
        }),
        THRESHOLDS,
      );

      expect(weather.daily[0]?.condition).toBe('bad');
      expect(getRideVerdict(weather, THRESHOLDS)).toMatchObject({
        when: 'now',
        status: 'no',
        condition: 'bad',
      });
    },
  );
});

describe('half- and quarter-hour time zones', () => {
  // WeatherKit's hours are whole in UTC, so these zones get rows off the clock hour.
  const rows = (minutes: string) =>
    Array.from({ length: 24 }, (_, i) => `2024-01-15T${String(i).padStart(2, '0')}:${minutes}`);

  it.each([
    // [zone, row minutes, observation, expected Now hour, its row]
    ['India', '30', '2024-01-15T10:40', 10, 10],
    ['India, early in the hour', '30', '2024-01-15T10:10', 10, 10],
    ['Nepal rounds 9:45 up', '45', '2024-01-15T10:05', 10, 9],
  ])('%s: Now is the current hour', (_zone, minutes, time, hour, row) => {
    const data = makeOpenMeteoData({
      current: { time },
      hourly: {
        time: rows(minutes),
        precipitation_probability: Array.from({ length: 24 }, (_, i) => i),
      },
    });
    const weather = buildWeatherFromData(data, THRESHOLDS);
    expect(weather.hourly[0]?.hour).toBe(hour);
    expect(weather.rainChance).toBe(row);
    expect(weather.pastHourly.at(-1)?.hour).toBe(hour - 1);
    expect(weather.daily[0]?.daylight).toHaveLength(11);
    expect(forecastFromHour(data, 1)?.current?.time).toBe(hourTime('2024-01-15', hour + 1));
  });

  it('carries a row rounded up past midnight onto the next date', () => {
    const data = makeOpenMeteoData({
      current: { time: '2024-01-15T22:05' },
      hourly: { time: rows('45') },
    });
    expect(forecastFromHour(data, 2)?.current?.time).toBe(hourTime('2024-01-16', 0));
  });
});

describe('buildWeatherFromData — past hourly window', () => {
  it('clips past hours at the start of the array when fewer than the requested count are available', () => {
    const hourlyTime = Array.from({ length: 6 }, (_, i) => hourTime('2024-01-15', i));
    const data = makeOpenMeteoData({
      current: { time: hourTime('2024-01-15', 3) },
      hourly: { time: hourlyTime },
    });

    const weather = buildWeatherFromData(data, THRESHOLDS);

    expect(weather.pastHourly.map((h) => h.hour)).toEqual([0, 1, 2]);
  });

  it('returns no past hours when the current hour is first in the array or not found', () => {
    const hourlyTime = Array.from({ length: 4 }, (_, i) => hourTime('2024-01-15', i));
    const atStart = buildWeatherFromData(
      makeOpenMeteoData({
        current: { time: hourTime('2024-01-15', 0) },
        hourly: { time: hourlyTime },
      }),
      THRESHOLDS,
    );
    expect(atStart.pastHourly).toEqual([]);

    const notFound = buildWeatherFromData(
      makeOpenMeteoData({
        current: { time: hourTime('2024-01-16', 0) },
        hourly: { time: hourlyTime },
      }),
      THRESHOLDS,
    );
    expect(notFound.pastHourly).toEqual([]);
  });
});

describe('buildWeatherFromData — malformed hourly rows', () => {
  it('drops hours past the end of a short parallel array instead of fabricating 0°', () => {
    const hourlyTime = Array.from({ length: 6 }, (_, i) => hourTime('2024-01-15', i));
    // Real API responses keep parallel arrays in lockstep, but parsing should
    // stay defensive: a truncated temperature_2m array should drop those
    // hours, not read them as undefined -> 0.
    const shortTemps = [58, 59, 60, 61]; // only 4 of 6 hours have a temperature

    const data = makeOpenMeteoData({
      current: { time: hourTime('2024-01-15', 0) },
      hourly: { time: hourlyTime, temperature_2m: shortTemps },
    });

    const weather = buildWeatherFromData(data, THRESHOLDS);

    expect(weather.hourly.map((h) => h.hour)).toEqual([0, 1, 2, 3]);
  });

  it('drops an hour with an explicit null wind reading rather than treating it as calm', () => {
    const hourlyTime = Array.from({ length: 4 }, (_, i) => hourTime('2024-01-15', i));
    const wind = [5, 6, null, 8] as unknown as number[];

    const data = makeOpenMeteoData({
      current: { time: hourTime('2024-01-15', 0) },
      hourly: { time: hourlyTime, wind_speed_10m: wind },
    });

    const weather = buildWeatherFromData(data, THRESHOLDS);

    expect(weather.hourly.map((h) => h.hour)).toEqual([0, 1, 3]);
  });
});

describe('buildWeatherFromData — daily parsing', () => {
  it('drops a daily row missing a required field instead of fabricating 0°/0%', () => {
    const dailyTime = ['2024-01-15', '2024-01-16'];
    const data = makeOpenMeteoData({
      daily: {
        time: dailyTime,
        wind_speed_10m_max: [10, null] as unknown as number[],
      },
    });

    const weather = buildWeatherFromData(data, THRESHOLDS);

    expect(weather.daily.map((d) => toISODate(d.date))).toEqual(['2024-01-15']);
  });

  it('buckets peak dewpoint per date rather than sharing it across days', () => {
    const day0 = Array.from({ length: 4 }, (_, h) => hourTime('2024-01-15', h));
    const day1 = Array.from({ length: 4 }, (_, h) => hourTime('2024-01-16', h));
    const data = makeOpenMeteoData({
      current: { time: day0[0] },
      hourly: {
        time: [...day0, ...day1],
        dewpoint_2m: [40, 55, 50, 45, 60, 58, 62, 59],
      },
      daily: {
        time: ['2024-01-15', '2024-01-16'],
        sunrise: [undefined, undefined] as unknown as string[],
        sunset: [undefined, undefined] as unknown as string[],
      },
    });

    const weather = buildWeatherFromData(data, THRESHOLDS);

    expect(weather.daily[0]?.dewpoint).toBe(55);
    expect(weather.daily[1]?.dewpoint).toBe(62);
  });

  it('does not let one rough sunrise hour condemn an otherwise good ride day', () => {
    const hours = Array.from({ length: 24 }, (_, h) => hourTime('2024-01-20', h));
    // Sunrise is bitterly cold, but a later three-hour window is comfortable.
    const temps = hours.map((_, h) => (h === 7 ? 20 : 60));
    const data = makeOpenMeteoData({
      current: { time: hourTime('2024-01-20', 0) },
      hourly: { time: hours, temperature_2m: temps },
      daily: {
        time: ['2024-01-20'],
        sunrise: [hourTime('2024-01-20', 7)],
        sunset: [hourTime('2024-01-20', 18)],
      },
    });

    const weather = buildWeatherFromData(data, THRESHOLDS);

    expect(weather.daily[0]?.condition).toBe('good');
    expect(weather.daily[0]?.rideWindow?.startHour).toBe(8);
  });

  it('excludes the sunset hour from the daytime window used to rate conditions', () => {
    const hours = Array.from({ length: 24 }, (_, h) => hourTime('2024-01-20', h));
    // Sunset hour (18) reads a "bad" cold snap; every daylight hour before it
    // is comfortable. If the window correctly excludes hour 18, that cold
    // snap should NOT affect the daily condition.
    const temps = hours.map((_, h) => (h === 18 ? 20 : 60));
    const data = makeOpenMeteoData({
      current: { time: hourTime('2024-01-20', 0) },
      hourly: { time: hours, temperature_2m: temps },
      daily: {
        time: ['2024-01-20'],
        sunrise: [hourTime('2024-01-20', 7)],
        sunset: [hourTime('2024-01-20', 18)],
      },
    });

    const weather = buildWeatherFromData(data, THRESHOLDS);

    expect(weather.daily[0]?.condition).toBe('good');
  });

  it('falls back to the day high/low when daylight data is missing', () => {
    const data = makeOpenMeteoData({
      daily: {
        time: ['2024-01-15'],
        sunrise: [undefined] as unknown as string[],
        sunset: [undefined] as unknown as string[],
        temperature_2m_min: [20], // deep-cold overnight low, in range for 'bad'
        temperature_2m_max: [70],
      },
    });

    const weather = buildWeatherFromData(data, THRESHOLDS);

    expect(weather.daily[0]?.condition).toBe('bad');
  });

  it('stores metrics from the best contiguous three-hour daylight window', () => {
    const hours = Array.from({ length: 7 }, (_, i) => hourTime('2024-01-20', i + 7));
    const data = makeOpenMeteoData({
      current: { time: hours[0] },
      hourly: {
        time: hours,
        wind_speed_10m: [25, 25, 25, 5, 5, 5, 25],
        wind_gusts_10m: [35, 35, 35, 10, 10, 10, 35],
        precipitation_probability: [70, 70, 70, 5, 5, 5, 70],
      },
      daily: {
        time: ['2024-01-20'],
        sunrise: [hourTime('2024-01-20', 7)],
        sunset: [hourTime('2024-01-20', 14)],
      },
    });

    const weather = buildWeatherFromData(data, THRESHOLDS);
    const day = weather.daily[0];

    expect(day?.condition).toBe('good');
    expect(day?.rideWindow).toMatchObject({ startHour: 10, endHour: 13 });
    expect(day?.windSpeed).toBe(5);
    expect(day?.windGust).toBe(10);
    expect(day?.rainChance).toBe(5);
  });

  it('does not select a best window that has already passed today', () => {
    const hours = Array.from({ length: 9 }, (_, i) => hourTime('2024-01-20', i + 7));
    const data = makeOpenMeteoData({
      current: { time: hourTime('2024-01-20', 10), wind_speed_10m: 18, wind_gusts_10m: 8 },
      hourly: {
        time: hours,
        wind_speed_10m: [5, 5, 5, 18, 18, 18, 18, 18, 18],
      },
      daily: {
        time: ['2024-01-20'],
        sunrise: [hourTime('2024-01-20', 7)],
        sunset: [hourTime('2024-01-20', 16)],
      },
    });

    const weather = buildWeatherFromData(data, THRESHOLDS);

    expect(weather.daily[0]?.rideWindow?.startHour).toBe(10);
    expect(weather.daily[0]?.condition).toBe('marginal');
  });

  it('shortens today’s window to the daylight left, down to two hours', () => {
    const hours = Array.from({ length: 9 }, (_, i) => hourTime('2024-01-20', i + 7));
    const daily = {
      time: ['2024-01-20'],
      sunrise: [hourTime('2024-01-20', 7)],
      sunset: [hourTime('2024-01-20', 16)],
    };

    const twoLeft = buildWeatherFromData(
      makeOpenMeteoData({
        current: { time: hourTime('2024-01-20', 14) },
        hourly: { time: hours },
        daily,
      }),
      THRESHOLDS,
    );
    expect(twoLeft.daily[0]?.rideWindow).toMatchObject({ startHour: 14, endHour: 16 });

    const oneLeft = buildWeatherFromData(
      makeOpenMeteoData({
        current: { time: hourTime('2024-01-20', 15) },
        hourly: { time: hours },
        daily,
      }),
      THRESHOLDS,
    );
    expect(oneLeft.daily[0]?.rideWindow).toBeUndefined();
    expect(oneLeft.daily[0]?.rideWindowUnavailable).toBe(true);
  });
});

describe('buildWeatherFromData — sparse optional fields', () => {
  it('tolerates missing optional arrays and null per-hour readings', () => {
    const hours = Array.from({ length: 24 }, (_, h) => hourTime('2024-01-20', h));
    // Descending daytime temps also exercise the running min/max range tracking.
    const temps = hours.map((_, h) => 75 - h);
    const data = makeOpenMeteoData({
      current: { time: hours[0] },
      hourly: {
        time: hours,
        temperature_2m: temps,
        weather_code: hours.map(() => null) as unknown as number[],
        dewpoint_2m: hours.map(() => null) as unknown as number[],
        // Null rain only pre-dawn: daylight hours must keep readings so a ride
        // window can still be selected.
        precipitation_probability: hours.map((_, h) => (h === 0 ? null : 5)) as unknown as number[],
      },
      daily: {
        time: ['2024-01-20'],
        sunrise: [hourTime('2024-01-20', 7)],
        sunset: [hourTime('2024-01-20', 18)],
      },
    });
    delete data.hourly.wind_gusts_10m;
    delete data.hourly.uv_index;

    const weather = buildWeatherFromData(data, THRESHOLDS);

    expect(weather.hourly).toHaveLength(24);
    expect(weather.hourly[0]).toMatchObject({
      // The Now hour adopts the current observation's readings...
      windGust: 10,
      dewpoint: 45,
      weatherCode: 1,
      // ...while rain/UV stay with the (here null/absent) hourly forecast row.
      rainChance: 0,
      uv: 0,
    });
    expect(weather.daily[0]?.rideWindow).toBeDefined();
  });

  it('derives the current hour from the payload UTC offset when current.time is absent', () => {
    const data = makeOpenMeteoData({
      current: { time: undefined as unknown as string },
    });
    delete data.utc_offset_seconds;

    const weather = buildWeatherFromData(data, THRESHOLDS);

    expect(weather.temperature).toBe(60);
    expect(Array.isArray(weather.hourly)).toBe(true);
  });
});

describe('buildWeatherFromData — daylight (sunrise/sunset) extraction', () => {
  it('reads sunrise/sunset hours from day 0', () => {
    const data = makeOpenMeteoData({
      daily: {
        time: ['2024-01-15'],
        sunrise: [hourTime('2024-01-15', 6)],
        sunset: [hourTime('2024-01-15', 19)],
      },
    });

    const weather = buildWeatherFromData(data, THRESHOLDS);

    expect(weather.daylight).toEqual({ sunriseHour: 6, sunsetHour: 19 });
  });

  it('rounds sunrise and sunset to the nearest hour at :30 so late-hour sunsets keep their daylight hour', () => {
    const data = makeOpenMeteoData({
      daily: {
        time: ['2024-01-15'],
        sunrise: ['2024-01-15T06:45'],
        sunset: ['2024-01-15T17:55'],
      },
    });

    const weather = buildWeatherFromData(data, THRESHOLDS);

    expect(weather.daylight).toEqual({ sunriseHour: 7, sunsetHour: 18 });
  });

  it('returns null when sunrise/sunset are missing', () => {
    const data = makeOpenMeteoData({
      daily: {
        time: ['2024-01-15'],
        sunrise: [undefined] as unknown as string[],
        sunset: [undefined] as unknown as string[],
      },
    });

    const weather = buildWeatherFromData(data, THRESHOLDS);

    expect(weather.daylight).toBeNull();
  });
});

describe('forecastFromHour', () => {
  const dayHours = Array.from({ length: 24 }, (_, i) => hourTime('2024-01-15', i));
  const data = makeOpenMeteoData({
    hourly: {
      time: dayHours,
      // Mild mornings, chilly afternoons: the morning is the day's best ride.
      temperature_2m: dayHours.map((_, i) => (i < 12 ? 66 + (i % 3) : 45)),
      dewpoint_2m: dayHours.map((_, i) => (i === 9 ? null : 30 + i)),
    },
  });

  it("puts that hour's forecast in place of the observation", () => {
    const shifted = forecastFromHour(data, 3);
    expect(shifted?.current).toMatchObject({
      time: hourTime('2024-01-15', 5),
      temperature_2m: 68,
      dewpoint_2m: 35,
      wind_gusts_10m: 8,
      wind_direction_10m: null,
    });
    // The rest of the payload is untouched.
    expect(shifted?.hourly).toBe(data.hourly);

    const withDir = makeOpenMeteoData({
      hourly: {
        time: dayHours,
        wind_direction_10m: dayHours.map((_, i) => i * 10),
      },
    });
    expect(forecastFromHour(withDir, 3)?.current?.wind_direction_10m).toBe(50);
  });

  it("keeps the observation's dewpoint where the hour has none", () => {
    expect(forecastFromHour(data, 7)?.current?.dewpoint_2m).toBe(45);
  });

  it('rates that hour as now, with the ride window from the hours left then', () => {
    expect(buildWeatherFromData(data, THRESHOLDS).daily[0]?.rideWindow?.startHour).toBeLessThan(14);
    const shifted = forecastFromHour(data, 12);
    if (!shifted) throw new Error('expected a shifted payload');
    const weather = buildWeatherFromData(shifted, THRESHOLDS);
    expect(weather.hourly[0]?.hour).toBe(14);
    expect(weather.temperature).toBe(45);
    expect(weather.daily[0]?.rideWindow?.startHour).toBeGreaterThanOrEqual(14);
  });

  it('drops the days already over once the hour passes midnight', () => {
    const twoDays = makeOpenMeteoData({
      hourly: {
        time: [...dayHours, ...Array.from({ length: 24 }, (_, i) => hourTime('2024-01-16', i))],
      },
      daily: { time: ['2024-01-15', '2024-01-16'], temperature_2m_max: [68, 50] },
    });
    const shifted = forecastFromHour(twoDays, 23);
    expect(shifted?.current?.time).toBe(hourTime('2024-01-16', 1));
    expect(shifted?.daily.time).toEqual(['2024-01-16']);
    expect(shifted?.daily.temperature_2m_max).toEqual([50]);
    // The same day stays whole.
    expect(forecastFromHour(twoDays, 3)?.daily).toBe(twoDays.daily);
    // Optional maxDays caps the daily series when callers only need near-term days.
    expect(forecastFromHour(twoDays, 3, 1)?.daily.time).toEqual(['2024-01-15']);
  });

  it('snaps to index 0 when current.time lags across the hour boundary by one hour', () => {
    const hours = Array.from({ length: 6 }, (_, i) => hourTime('2024-01-15', 10 + i));
    const lagging = makeOpenMeteoData({
      current: { time: '2024-01-15T09:55', temperature_2m: 58, weather_code: 63 },
      hourly: {
        time: hours,
        precipitation_probability: hours.map(() => 80),
        precipitation: hours.map(() => 2.5),
        uv_index: hours.map(() => 4),
      },
    });

    const weather = buildWeatherFromData(lagging, THRESHOLDS);
    expect(weather.rainChance).toBe(80);
    expect(weather.precipitation).toBe(2.5);
    expect(weather.uvIndex).toBe(4);
    expect(weather.hourly[0]?.temperature).toBe(58);
    expect(forecastFromHour(lagging, 1)?.current?.time).toBe(hourTime('2024-01-15', 11));
  });

  it('is null past the hourly data, or without a current hour to count from', () => {
    expect(forecastFromHour(data, 22)).toBeNull();
    expect(forecastFromHour({ ...data, current: undefined }, 1)).toBeNull();
    const unknownNow = makeOpenMeteoData({ current: { time: '2030-01-01T00:00' } });
    expect(forecastFromHour(unknownNow, 1)).toBeNull();
  });
});

describe('buildWeatherFromData — daylight strip', () => {
  // Sunrise 7, sunset 12: five daylight hours, 7–11 AM.
  const daily = {
    time: ['2024-01-15'],
    sunrise: [hourTime('2024-01-15', 7)],
    sunset: [hourTime('2024-01-15', 12)],
  };
  const morning = Array.from({ length: 6 }, (_, i) => hourTime('2024-01-15', i + 6));

  it('rates each daylight hour like the chart, flagging the hours already gone', () => {
    const rain = [0, 0, 0, 0, 90, 0];
    const weather = buildWeatherFromData(
      makeOpenMeteoData({
        current: { time: hourTime('2024-01-15', 9) },
        hourly: { time: morning, precipitation_probability: rain },
        daily,
      }),
      THRESHOLDS,
    );
    const strip = weather.daily[0]?.daylight;
    expect(strip?.map((h) => h.hour)).toEqual([7, 8, 9, 10, 11]);
    expect(strip?.map((h) => h.isPast ?? false)).toEqual([true, true, false, false, false]);
    // The 10 AM hour rains, and rates the way the chart's 10 AM does.
    const chartTen = weather.hourly.find((h) => h.hour === 10);
    expect(strip?.[3]?.condition).toBe(chartTen?.condition);
    expect(strip?.[3]?.condition).not.toBe('good');
    expect(strip?.[4]?.condition).toBe('good');
  });

  it('keeps today’s hours from before the forecast starts as unrated past hours', () => {
    const fromNine = Array.from({ length: 3 }, (_, i) => hourTime('2024-01-15', i + 9));
    const weather = buildWeatherFromData(
      makeOpenMeteoData({
        current: { time: hourTime('2024-01-15', 9) },
        hourly: { time: fromNine },
        daily,
      }),
      THRESHOLDS,
    );
    const strip = weather.daily[0]?.daylight;
    expect(strip?.slice(0, 2)).toEqual([
      { hour: 7, condition: null, isPast: true },
      { hour: 8, condition: null, isPast: true },
    ]);
    expect(strip?.slice(2).every((h) => h.condition === 'good')).toBe(true);
  });

  it('leaves out a day whose forecast ends before sunset', () => {
    const weather = buildWeatherFromData(
      makeOpenMeteoData({
        current: { time: hourTime('2024-01-15', 6) },
        hourly: { time: morning.slice(0, 4) },
        daily,
      }),
      THRESHOLDS,
    );
    expect(weather.daily[0]?.daylight).toBeUndefined();
  });

  it('leaves out today once its daylight is over', () => {
    const weather = buildWeatherFromData(
      makeOpenMeteoData({
        current: { time: hourTime('2024-01-15', 11) },
        hourly: { time: [...morning, hourTime('2024-01-15', 12)] },
        daily: { ...daily, sunset: [hourTime('2024-01-15', 11)] },
      }),
      THRESHOLDS,
    );
    expect(weather.daily[0]?.daylight).toBeUndefined();
  });

  it('picks after-dark ride windows and builds a 24-hour strip when nightRiding is enabled', () => {
    const fullDay = Array.from({ length: 24 }, (_, h) => hourTime('2024-01-15', h));
    // Daytime (7 AM–6 PM) is stormy; evening (8 PM–11 PM) is clear and mild.
    const rain = fullDay.map((_, h) => (h >= 7 && h < 18 ? 90 : 0));
    const codes = fullDay.map((_, h) => (h >= 7 && h < 18 ? 95 : 1));
    const data = makeOpenMeteoData({
      current: { time: hourTime('2024-01-15', 19), weather_code: 1 },
      hourly: { time: fullDay, precipitation_probability: rain, weather_code: codes },
      daily: {
        time: ['2024-01-15'],
        sunrise: [hourTime('2024-01-15', 7)],
        sunset: [hourTime('2024-01-15', 18)],
      },
    });

    const daylightOnly = buildWeatherFromData(data, THRESHOLDS, 3, false);
    expect(daylightOnly.daily[0]?.rideWindow).toBeUndefined();
    expect(daylightOnly.daily[0]?.daylight).toBeUndefined();

    const withNight = buildWeatherFromData(data, THRESHOLDS, 3, true);
    expect(withNight.daily[0]?.condition).toBe('good');
    expect(withNight.daily[0]?.rideWindow).toMatchObject({
      startHour: 19,
      endHour: 22,
    });
    expect(withNight.daily[0]?.daylight).toHaveLength(24);
    expect(withNight.daily[0]?.daylight?.[0]?.hour).toBe(0);
    expect(withNight.daily[0]?.daylight?.[23]?.hour).toBe(23);
  });
});
