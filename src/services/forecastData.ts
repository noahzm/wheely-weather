interface OpenMeteoHourly {
  time: string[];
  temperature_2m: number[];
  apparent_temperature: number[];
  wind_speed_10m: number[];
  wind_gusts_10m?: (number | null)[];
  /** Forecast wind bearing in degrees (0–360), optional for older cached payloads. */
  wind_direction_10m?: (number | null)[];
  precipitation_probability: number[];
  /** Expected amount per hour, mm. Optional: older cached payloads lack it. */
  precipitation?: (number | null)[];
  weather_code: number[];
  /** Null where a source omits it (WeatherKit REST marks it optional). */
  dewpoint_2m: (number | null)[];
  uv_index?: (number | null)[];
}

interface OpenMeteoDaily {
  time: string[];
  sunrise?: string[];
  sunset?: string[];
  apparent_temperature_max: number[];
  temperature_2m_max: number[];
  temperature_2m_min: number[];
  wind_speed_10m_max: number[];
  wind_gusts_10m_max?: (number | null)[];
  precipitation_probability_max: number[];
  weather_code: number[];
  uv_index_max?: (number | null)[];
}

export interface OpenMeteoData {
  utc_offset_seconds?: number;
  current?: {
    time?: string;
    temperature_2m: number;
    apparent_temperature: number;
    wind_speed_10m: number;
    wind_gusts_10m?: number | null;
    dewpoint_2m: number;
    weather_code: number;
    wind_direction_10m?: number | null;
  };
  hourly: OpenMeteoHourly;
  daily: OpenMeteoDaily;
}

const HOUR_MS = 3_600_000;

/** Normalizes a forecast timestamp down to the hourly format used by hourly.time. */
function toHourlyTimeKey(timeStr: string | null | undefined): string | null {
  if (!timeStr) return null;
  return `${timeStr.slice(0, 13)}:00`;
}

/** An hourly row's timestamp moved to the nearest whole clock hour (:30 rounds down). */
function toWholeHour(time: string): string {
  const minute = Number.parseInt(time.slice(14, 16), 10);
  if (Number.isNaN(minute) || minute === 0) return time;
  const floored = toHourlyTimeKey(time) ?? time;
  if (minute <= 30) return floored;
  return new Date(Date.parse(`${floored}:00Z`) + HOUR_MS).toISOString().slice(0, 16);
}

/**
 * WeatherKit's hours are whole in UTC, so in zones offset by a half or quarter
 * hour (India, Newfoundland, Nepal) the rows read "10:30". The app rates and
 * labels whole clock hours, and matching them against those rows found no
 * current hour at all, so "now" fell back to the first row, hours in the past.
 */
export function alignHourlyTimes(data: OpenMeteoData): OpenMeteoData {
  const { hourly } = data;
  if (hourly.time.every((time) => toWholeHour(time) === time)) return data;
  return { ...data, hourly: { ...hourly, time: hourly.time.map((time) => toWholeHour(time)) } };
}

const pad2 = (n: number): string => String(n).padStart(2, '0');

/** Computes the current hour as a naive ISO string in the forecast location's timezone. */
export function forecastHourKey(data: OpenMeteoData): string {
  const observed = toHourlyTimeKey(data.current?.time);
  if (observed) return observed;
  const offsetSeconds = data.utc_offset_seconds ?? 0;
  const localMs = Date.now() + offsetSeconds * 1000;
  const d = new Date(localMs);
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}T${pad2(d.getUTCHours())}:00`;
}

/**
 * Finds `currentHourStr` in `hourly.time`. When an observation timestamp lags
 * into the previous clock hour right after the top of the hour (e.g. 9:55 AM
 * while hourly data starts at 10:00 AM), snaps to index 0 instead of dropping
 * current rain/UV and the widget's upcoming timeline.
 */
export function resolveCurrentHourIndex(times: string[], currentHourStr: string): number {
  const exact = times.indexOf(currentHourStr);
  if (exact !== -1) return exact;
  const first = times[0];
  if (!first) return -1;
  const firstMs = Date.parse(`${first}:00Z`);
  const currentMs = Date.parse(`${currentHourStr}:00Z`);
  if (Number.isFinite(firstMs) && Number.isFinite(currentMs) && firstMs - currentMs === HOUR_MS) {
    return 0;
  }
  return -1;
}

/** The daily series from `start` on (optionally capped to `maxDays`), every array cut alike. */
function dailyFrom(daily: OpenMeteoDaily, start: number, maxDays?: number): OpenMeteoDaily {
  const from = Math.max(0, start);
  const end = maxDays == null ? undefined : from + maxDays;
  if (from === 0 && (end == null || daily.time.length <= end)) return daily;
  return Object.fromEntries(
    Object.entries(daily).map(([key, values]) => {
      const list = values as unknown[];
      return [key, end == null ? list.slice(from) : list.slice(from, end)];
    }),
  ) as unknown as OpenMeteoDaily;
}

/**
 * The payload as it reads `hoursAhead` hours after it was fetched: that hour's
 * forecast stands in for the observation, so `buildWeatherFromData` rates it
 * as "now", with today's ride window chosen from the hours still left then.
 * Past midnight, the days already over are dropped, so the new date reads as
 * today rather than tomorrow. Pass `maxDays` when callers only need today and
 * tomorrow (e.g. widget projections) to skip parsing later days.
 * The home screen widget steps through these, since it can't fetch or rate a
 * forecast itself. Null when the hourly data doesn't reach that far.
 */
export function forecastFromHour(
  rawData: OpenMeteoData,
  hoursAhead: number,
  maxDays?: number,
): OpenMeteoData | null {
  const data = alignHourlyTimes(rawData);
  const { current, hourly } = data;
  if (!current) return null;
  const nowIdx = resolveCurrentHourIndex(hourly.time, forecastHourKey(data));
  if (nowIdx === -1) return null;
  const i = nowIdx + hoursAhead;
  const time = hourly.time[i];
  const temperature = hourly.temperature_2m[i];
  const feelsLike = hourly.apparent_temperature[i];
  const wind = hourly.wind_speed_10m[i];
  const code = hourly.weather_code[i];
  if (time == null || temperature == null || feelsLike == null || wind == null || code == null) {
    return null;
  }
  const today = time.slice(0, 10);
  const firstDay = data.daily.time.findIndex((date) => date >= today);
  return {
    ...data,
    daily: dailyFrom(data.daily, firstDay === -1 ? data.daily.time.length : firstDay, maxDays),
    current: {
      time,
      temperature_2m: temperature,
      apparent_temperature: feelsLike,
      wind_speed_10m: wind,
      wind_gusts_10m: hourly.wind_gusts_10m?.[i] ?? null,
      // A source may omit an hour's dewpoint; the observation's is the nearest reading.
      dewpoint_2m: hourly.dewpoint_2m[i] ?? current.dewpoint_2m,
      weather_code: code,
      wind_direction_10m: hourly.wind_direction_10m?.[i] ?? null,
    },
  };
}
