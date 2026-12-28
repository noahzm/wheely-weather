import {
  getWeatherDescription,
  isThunderstorm,
  getHourlyCondition,
  getDailyCondition,
  isLightRainCode,
  isRefrozen,
} from '../domain/weather';
import { heatIndex } from '../domain/heat-index';
import {
  applyRideWindow,
  hoursFromDaylight,
  selectBestRideWindows,
  type DailyRideWindow,
  type RideWindowHour,
} from '../domain/ride-window';
import { ROAD_ICE, type Thresholds } from '../domain/constants';
import { normalizePercent } from '../utils/percent';

import type { DailyWeather, DaylightHour, HourlyWeather, Weather } from '@/types/weather';

import {
  alignHourlyTimes,
  forecastHourKey,
  resolveCurrentHourIndex,
  type OpenMeteoData,
} from './forecastData';

export { forecastFromHour, type OpenMeteoData } from './forecastData';

interface DaylightHours {
  sunriseHour: number;
  sunsetHour: number;
}

interface TempRange {
  min: number;
  max: number;
}

interface DailyParseContext {
  data: OpenMeteoData;
  currentDate: string;
  daytimeTempByDate: Record<string, TempRange>;
  dewpointByDate: Record<string, number>;
  bestRideWindows: Record<string, DailyRideWindow>;
  daylightRatings: Record<string, DaylightHour[]>;
  thresholds: Thresholds;
}

const normalizeRainChance = (value: number | null | undefined): number =>
  normalizePercent(value ?? 0);

/** Whether earlier rain has frozen on the road by the hour at `idx`. */
function isIcyHour({ hourly }: OpenMeteoData, idx: number): boolean {
  const temp = hourly.temperature_2m[idx];
  if (temp == null) return false;
  const from = Math.max(0, idx - ROAD_ICE.LASTS_HOURS);
  const before = Array.from({ length: idx - from }, (_, i) => ({
    temp: hourly.temperature_2m[from + i],
    rainChance: normalizeRainChance(hourly.precipitation_probability[from + i]),
    precip: hourly.precipitation?.[from + i] ?? null,
    code: hourly.weather_code[from + i] ?? null,
  }));
  return isRefrozen(temp, before);
}

/** Builds a normalized hour record from one row of Open-Meteo hourly arrays. */
function buildHourRecord(
  data: OpenMeteoData,
  idx: number,
  thresholds: Thresholds,
): HourlyWeather | null {
  const t = data.hourly.time[idx];
  const temperature = data.hourly.temperature_2m[idx];
  const feelsLike = data.hourly.apparent_temperature[idx];
  const wind = data.hourly.wind_speed_10m[idx];
  if (t == null || temperature == null || feelsLike == null || wind == null) return null;
  const gust = data.hourly.wind_gusts_10m?.[idx] ?? null;
  const windDirection = data.hourly.wind_direction_10m?.[idx] ?? null;
  const rain = normalizeRainChance(data.hourly.precipitation_probability[idx]);
  const precip = data.hourly.precipitation?.[idx] ?? null;
  const code = data.hourly.weather_code[idx] ?? null;
  const dewpoint = data.hourly.dewpoint_2m[idx] ?? null;
  const uv = data.hourly.uv_index?.[idx] ?? 0;
  const icy = isIcyHour(data, idx);
  return {
    hour: Number.parseInt(t.slice(11, 13), 10),
    temperature,
    feelsLike,
    windSpeed: wind,
    windGust: gust,
    windDirection,
    rainChance: rain,
    precipitation: precip,
    dewpoint,
    weatherCode: code,
    uv,
    ...(icy && { icy }),
    condition: getHourlyCondition(
      { temperature, wind, gust, rain, precip, code, dewpoint, icy },
      thresholds,
    ),
  };
}

/**
 * Future hours exposed on `weather.hourly`: 36 covers tomorrow's afternoon
 * ride window even after an early winter sunset, so the chart band and kit
 * timeline never clip a tomorrow verdict.
 */
const HOURLY_FORECAST_HOURS = 36;

/** Extracts the next 36 hours of forecast data starting from the current hour. */
function parseHourly(
  data: OpenMeteoData,
  currentHourStr: string,
  thresholds: Thresholds,
): HourlyWeather[] {
  const startIdx = resolveCurrentHourIndex(data.hourly.time, currentHourStr);
  const offset = Math.max(startIdx, 0);
  return Array.from({ length: HOURLY_FORECAST_HOURS }, (_, i) =>
    buildHourRecord(data, offset + i, thresholds),
  ).filter((hour): hour is HourlyWeather => hour !== null);
}

/** Extracts up to `count` hours preceding the current hour. */
function parsePastHourly(
  data: OpenMeteoData,
  currentHourStr: string,
  count: number,
  thresholds: Thresholds,
): HourlyWeather[] {
  const currentIdx = resolveCurrentHourIndex(data.hourly.time, currentHourStr);
  if (currentIdx <= 0) return [];
  const startIdx = Math.max(0, currentIdx - count);
  return Array.from({ length: currentIdx - startIdx }, (_, i) =>
    buildHourRecord(data, startIdx + i, thresholds),
  ).filter((hour): hour is HourlyWeather => hour !== null);
}

/**
 * Converts a naive ISO datetime ("YYYY-MM-DDTHH:MM") to its nearest whole clock
 * hour, rounding up at :30 so a 5:55 PM sunset includes the 5–6 PM hour.
 */
function roundClockHour(iso: string): number {
  const hour = Number.parseInt(iso.slice(11, 13), 10);
  const minute = Number.parseInt(iso.slice(14, 16), 10);
  return Number.isNaN(minute) || minute < 30 ? hour : hour + 1;
}

/**
 * A day's sun times as clock hours. In a far-north summer the sun sets after
 * midnight (Reykjavik in June: up 2:55 AM, down 12:03 AM), so that day is light
 * to its end; read as hour 0, the sunset left it no daylight at all. Equal times
 * are a provider's stand-in for no sunrise or sunset, and stay equal.
 */
function toDaylightHours(sunrise: string, sunset: string): DaylightHours {
  const sunriseHour = roundClockHour(sunrise);
  const setsAfterMidnight =
    sunset.slice(0, 10) > sunrise.slice(0, 10) || sunset.slice(11, 16) < sunrise.slice(11, 16);
  return { sunriseHour, sunsetHour: setsAfterMidnight ? 24 : roundClockHour(sunset) };
}

/**
 * Per-date daylight window (sunrise/sunset hours) so temperature can be rated on
 * ridable hours only, ignoring overnight lows nobody would ride in.
 */
function buildDaylightByDate(data: OpenMeteoData): Record<string, DaylightHours> {
  const daylightByDate: Record<string, DaylightHours> = {};
  for (const [i, dateStr] of data.daily.time.entries()) {
    const sr = data.daily.sunrise?.[i];
    const ss = data.daily.sunset?.[i];
    if (sr && ss) daylightByDate[dateStr] = toDaylightHours(sr, ss);
  }
  return daylightByDate;
}

/** Tracks the running max for a date key, ignoring null values. */
function bumpMax(map: Record<string, number>, key: string, value: number | null | undefined): void {
  if (value != null && (map[key] == null || value > map[key])) map[key] = value;
}

/** Tracks the running min/max range for a date key, ignoring null values. */
function bumpRange(
  map: Record<string, TempRange>,
  key: string,
  value: number | null | undefined,
): void {
  if (value == null) return;
  const cur = map[key];
  if (!cur) {
    map[key] = { min: value, max: value };
    return;
  }
  if (value < cur.min) cur.min = value;
  if (value > cur.max) cur.max = value;
}

/**
 * Aggregates hourly data into per-date peak dewpoint, peak UV, and the rideable
 * air-temperature range (daylight hours by default, or all hours with night riding).
 */
function buildDaytimeAggregates(
  data: OpenMeteoData,
  daylightByDate: Record<string, DaylightHours>,
  nightRiding = false,
): { dewpointByDate: Record<string, number>; daytimeTempByDate: Record<string, TempRange> } {
  const dewpointByDate: Record<string, number> = {};
  const daytimeTempByDate: Record<string, TempRange> = {};
  for (const [i, t] of data.hourly.time.entries()) {
    const date = t.slice(0, 10);
    bumpMax(dewpointByDate, date, data.hourly.dewpoint_2m[i]);

    if (!nightRiding) {
      const dl = daylightByDate[date];
      const hour = Number.parseInt(t.slice(11, 13), 10);
      if (!dl || hour < dl.sunriseHour || hour >= dl.sunsetHour) continue;
    }

    bumpRange(daytimeTempByDate, date, data.hourly.temperature_2m[i]);
  }
  return { dewpointByDate, daytimeTempByDate };
}

/**
 * Each date's rideable hours, rated like the hourly chart's hours (same record
 * builder, same thresholds), for the week list's strip: sunrise–sunset by
 * default, or 0–24 when night riding is on. A date whose forecast stops early
 * gets none; today's hours from before the forecast's first hour stay in as
 * unrated past hours, so today's strip still spans the whole day. A date that
 * is all past gets none either.
 */
function buildDaylightRatings(
  data: OpenMeteoData,
  daylightByDate: Record<string, DaylightHours>,
  currentHourKey: string,
  thresholds: Thresholds,
  nightRiding = false,
): Record<string, DaylightHour[]> {
  const indexByTime = new Map(data.hourly.time.map((time, i) => [time, i]));
  const ratings: Record<string, DaylightHour[]> = {};
  const spans: [string, DaylightHours][] = nightRiding
    ? data.daily.time.map((date) => [date, { sunriseHour: 0, sunsetHour: 24 }])
    : Object.entries(daylightByDate);
  for (const [date, { sunriseHour, sunsetHour }] of spans) {
    const hours: DaylightHour[] = [];
    for (let hour = sunriseHour; hour < sunsetHour; hour++) {
      const time = `${date}T${String(hour).padStart(2, '0')}:00`;
      const isPast = time < currentHourKey;
      const idx = indexByTime.get(time);
      const record = idx == null ? null : buildHourRecord(data, idx, thresholds);
      if (record == null && !isPast) break;
      hours.push({ hour, condition: record?.condition ?? null, ...(isPast && { isPast }) });
    }
    const complete = hours.length === sunsetHour - sunriseHour;
    if (complete && hours.some((h) => !h.isPast)) ratings[date] = hours;
  }
  return ratings;
}

/** Groups the remaining rideable hours by date and picks each date's best ride window. */
function buildBestRideWindows(
  data: OpenMeteoData,
  daylightByDate: Record<string, DaylightHours>,
  thresholds: Thresholds,
  rideWindowHours?: number,
  nightRiding = false,
): Record<string, DailyRideWindow> {
  const hoursByDate: Record<string, RideWindowHour[]> = {};
  const currentHourKey = forecastHourKey(data);
  // Light rain falling now lasts until the first hour without it.
  const nowIdx = resolveCurrentHourIndex(data.hourly.time, currentHourKey);
  let rainEnds = Math.max(nowIdx, 0);
  while (nowIdx !== -1 && isLightRainCode(data.hourly.weather_code[rainEnds])) rainEnds++;

  for (const [i, time] of data.hourly.time.entries()) {
    if (time < currentHourKey) continue;
    const date = time.slice(0, 10);
    const hour = Number.parseInt(time.slice(11, 13), 10);
    const daylight = daylightByDate[date];
    const darkness = daylight ? hoursFromDaylight(hour, daylight) : null;
    // Daylight only, unless night riding is on: then dark hours stay in, marked
    // so the window search prefers dusk and dawn to the middle of the night.
    if (!nightRiding && darkness !== 0) continue;

    const temperature = data.hourly.temperature_2m[i];
    const windSpeed = data.hourly.wind_speed_10m[i];
    const rainChanceRaw = data.hourly.precipitation_probability[i];
    if (temperature == null || windSpeed == null || rainChanceRaw == null) continue;

    const dateHours = hoursByDate[date] ?? [];
    dateHours.push({
      hour,
      temperature,
      windSpeed,
      windGust: data.hourly.wind_gusts_10m?.[i] ?? null,
      rainChance: normalizeRainChance(rainChanceRaw),
      precipitation: data.hourly.precipitation?.[i] ?? null,
      dewpoint: data.hourly.dewpoint_2m[i] ?? null,
      weatherCode: data.hourly.weather_code[i] ?? null,
      uv: data.hourly.uv_index?.[i] ?? null,
      ...(darkness ? { darkness } : {}),
      icy: isIcyHour(data, i),
      inRain: i < rainEnds,
    });
    hoursByDate[date] = dateHours;
  }

  return selectBestRideWindows(
    hoursByDate,
    currentHourKey.slice(0, 10),
    thresholds,
    rideWindowHours,
    nightRiding,
  );
}

function buildFallbackDailyWeather(
  context: DailyParseContext,
  dateStr: string,
  index: number,
): DailyWeather | null {
  const { data, daytimeTempByDate, dewpointByDate, thresholds } = context;
  const high = data.daily.temperature_2m_max[index];
  const low = data.daily.temperature_2m_min[index];
  const windSpeed = data.daily.wind_speed_10m_max[index];
  const rainChanceRaw = data.daily.precipitation_probability_max[index];
  if (high == null || low == null || windSpeed == null || rainChanceRaw == null) return null;
  const daytime = daytimeTempByDate[dateStr];
  const tempLow = daytime?.min ?? low;
  const tempHigh = daytime?.max ?? high;
  const gust = data.daily.wind_gusts_10m_max?.[index] ?? null;
  const code = data.daily.weather_code[index] ?? null;
  const dewpoint = dewpointByDate[dateStr] ?? null;
  const fallbackRainChance = normalizeRainChance(rainChanceRaw);
  // Without hourly windows, the day's warmest daylight hour with its muggiest:
  // an upper bound.
  const heatIndexMax = heatIndex(tempHigh, dewpoint);
  const fallbackCondition = getDailyCondition(
    {
      tempLow,
      tempHigh,
      wind: windSpeed,
      gust,
      rain: fallbackRainChance,
      code,
      dewpoint,
      heatIndex: heatIndexMax,
    },
    thresholds,
  );

  return {
    date: new Date(dateStr + 'T12:00:00'),
    high: Math.round(high),
    low: Math.round(low),
    feelsLike: data.daily.apparent_temperature_max[index] ?? null,
    dewpoint,
    heatIndexMax,
    windSpeed,
    windGust: gust,
    rainChance: fallbackRainChance,
    weatherCode: code,
    condition: fallbackCondition,
  };
}

function buildDailyWeather(
  context: DailyParseContext,
  dateStr: string,
  index: number,
): DailyWeather | null {
  const fallback = buildFallbackDailyWeather(context, dateStr, index);
  if (!fallback) return null;
  const daylight = context.daylightRatings[dateStr];
  const day = daylight ? { ...fallback, daylight } : fallback;
  const rideWindow = context.bestRideWindows[dateStr];
  if (rideWindow) return applyRideWindow(day, rideWindow);
  return dateStr === context.currentDate ? { ...day, rideWindowUnavailable: true } : day;
}

/** Parses the 8-day daily forecast into a simplified array with cycling conditions. */
function parseDaily(
  data: OpenMeteoData,
  thresholds: Thresholds,
  rideWindowHours?: number,
  nightRiding = false,
): DailyWeather[] {
  const currentHourKey = forecastHourKey(data);
  const currentDate = currentHourKey.slice(0, 10);
  const daylightByDate = buildDaylightByDate(data);
  const { dewpointByDate, daytimeTempByDate } = buildDaytimeAggregates(
    data,
    daylightByDate,
    nightRiding,
  );
  const bestRideWindows = buildBestRideWindows(
    data,
    daylightByDate,
    thresholds,
    rideWindowHours,
    nightRiding,
  );
  const context: DailyParseContext = {
    data,
    currentDate,
    daytimeTempByDate,
    dewpointByDate,
    bestRideWindows,
    daylightRatings: buildDaylightRatings(
      data,
      daylightByDate,
      currentHourKey,
      thresholds,
      nightRiding,
    ),
    thresholds,
  };

  return data.daily.time
    .map((dateStr, index) => buildDailyWeather(context, dateStr, index))
    .filter((day): day is DailyWeather => day !== null);
}

/** Formats a naive datetime string from Open-Meteo (in the location's TZ) as "H:MM AM/PM". */
function formatLocationTime(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const [h, m] = raw.slice(11, 16).split(':').map(Number);
  if (h == null || m == null) return null;
  const suffix = h < 12 ? 'AM' : 'PM';
  const hour = h % 12 || 12;
  return `${hour}:${String(m).padStart(2, '0')} ${suffix}`;
}

/** Extracts today's sunset time and formats it for display (e.g. "6:15 PM"). */
function parseSunset(data: OpenMeteoData): string | null {
  return formatLocationTime(data.daily.sunset?.[0]);
}

/** Extracts today's sunrise time and formats it for display. */
function parseSunrise(data: OpenMeteoData): string | null {
  return formatLocationTime(data.daily.sunrise?.[0]);
}

/** Returns sunrise/sunset as hour numbers for daylight comparison. */
function parseDaylightHours(data: OpenMeteoData): DaylightHours | null {
  const sunrise = data.daily.sunrise?.[0];
  const sunset = data.daily.sunset?.[0];
  if (!sunrise || !sunset) return null;
  // Open-Meteo (timezone=auto) returns these as naive strings in the forecast
  // location's timezone. Parse the hour from the string directly so the value
  // matches hourly.time hours rather than shifting by the browser's TZ offset.
  return toDaylightHours(sunrise, sunset);
}

/**
 * Reconciles the current hourly row with the observation before any ratings
 * or windows are built. Otherwise a storm outside can still be selected as
 * the start of a clear ride window. Rain chance, amount and UV stay with the
 * forecast. Copy the arrays so the widget can still project future hours
 * from the provider's original forecast.
 */
function mergeNowObservation(
  data: OpenMeteoData,
  current: NonNullable<OpenMeteoData['current']>,
  hourIdx: number,
): OpenMeteoData {
  if (hourIdx === -1) return data;
  const { hourly } = data;
  const observed = <T>(values: T[], value: T): T[] =>
    values.map((forecast, index) => (index === hourIdx ? value : forecast));
  return {
    ...data,
    hourly: {
      ...hourly,
      temperature_2m: observed(hourly.temperature_2m, current.temperature_2m),
      apparent_temperature: observed(hourly.apparent_temperature, current.apparent_temperature),
      wind_speed_10m: observed(hourly.wind_speed_10m, current.wind_speed_10m),
      wind_gusts_10m:
        current.wind_gusts_10m == null
          ? hourly.wind_gusts_10m
          : observed(hourly.wind_gusts_10m ?? hourly.time.map(() => null), current.wind_gusts_10m),
      wind_direction_10m:
        current.wind_direction_10m == null
          ? hourly.wind_direction_10m
          : observed(
              hourly.wind_direction_10m ?? hourly.time.map(() => null),
              current.wind_direction_10m,
            ),
      dewpoint_2m: observed(hourly.dewpoint_2m, current.dewpoint_2m),
      weather_code: observed(hourly.weather_code, current.weather_code),
    },
  };
}

/**
 * Assembles the unified weather object used by the UI from a raw Open-Meteo
 * (or WeatherKit, reshaped by weatherService.ios.ts) payload, rating conditions
 * against the given thresholds. Secondary enrichments (AQI, alerts) arrive later.
 */
export function buildWeatherFromData(
  rawData: OpenMeteoData,
  thresholds: Thresholds,
  rideWindowHours?: number,
  nightRiding = false,
): Weather {
  const data = alignHourlyTimes(rawData);
  if (!data.current) throw new Error('Weather API missing current data');

  // Align with the forecast location's timezone rather than the browser's local timezone.
  const currentHourStr = forecastHourKey(data);
  const hourIdx = resolveCurrentHourIndex(data.hourly.time, currentHourStr);
  const currentRainChance =
    hourIdx === -1 ? 0 : normalizeRainChance(data.hourly.precipitation_probability[hourIdx]);

  const observedData = mergeNowObservation(data, data.current, hourIdx);
  const asOf = Date.parse(`${currentHourStr}:00Z`) - (data.utc_offset_seconds ?? 0) * 1000;

  return {
    temperature: data.current.temperature_2m,
    feelsLike: data.current.apparent_temperature,
    windSpeed: data.current.wind_speed_10m,
    windGust: data.current.wind_gusts_10m ?? null,
    windDirection: data.current.wind_direction_10m,
    rainChance: currentRainChance,
    precipitation: hourIdx === -1 ? null : (data.hourly.precipitation?.[hourIdx] ?? null),
    weatherCode: data.current.weather_code,
    hasThunderstorms: isThunderstorm(data.current.weather_code),
    icy: hourIdx !== -1 && isIcyHour(observedData, hourIdx),
    ...(data.utc_offset_seconds != null && Number.isFinite(asOf) && { asOf }),
    condition: getWeatherDescription(data.current.weather_code),
    dewpoint: data.current.dewpoint_2m,
    aqi: null,
    uvIndex: hourIdx === -1 ? null : (data.hourly.uv_index?.[hourIdx] ?? null),
    uvIndexDailyMax: data.daily.uv_index_max?.[0] ?? null,
    hourly: parseHourly(observedData, currentHourStr, thresholds),
    pastHourly: parsePastHourly(observedData, currentHourStr, 12, thresholds),
    daily: parseDaily(observedData, thresholds, rideWindowHours, nightRiding),
    sunrise: parseSunrise(data),
    sunset: parseSunset(data),
    daylight: parseDaylightHours(data),
    nwsAlerts: [],
  };
}
