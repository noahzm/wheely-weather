import { THRESHOLDS, type Thresholds } from './constants';
import {
  STATUS_MESSAGES as MSG,
  ISSUE_PHRASES,
  RAIN_MESSAGES,
  DAYLIGHT_MESSAGES,
  issuePhraseTier,
  type IssueTier,
  type PrecipKind,
} from './copy';
import {
  evaluateCondition,
  evaluateWind,
  evaluateRain,
  getLaterGoodHour,
  getLimitingHeatIndex,
  getWeatherColdRain,
  getWeatherHeatIndex,
  isRainAmountCapped,
  isColdTemp,
  isGustDriven,
  worseCondition,
  RANK,
} from './scoring';
import {
  getWeatherCodeCondition,
  getWeatherCodeIssue,
  getWeatherDescription,
  isSnowy,
} from './weather-codes';

import { fullHourLabel } from '../utils/timeFormat';
import { formatTemperature, formatWindSpeed, type TempUnit } from '../utils/temperature';
import { formatPercent } from '../utils/percent';

import type {
  Condition,
  DaylightWindow,
  HourlyWeather,
  MetricType,
  RideFactor,
  RideStatus,
  VerdictMessage,
  Weather,
} from '@/types/weather';

/**
 * Collects the limiting-factor labels to mention in the verdict, in insertion
 * order (temp → wind → rain → weather → dewpoint → AQI). Phrasing comes from
 * the shared ISSUE_PHRASES table so the hero chips and the hourly chart drawer
 * describe the same metric with the same words.
 */
// The verdict names at most this many issues: the worst ones, which decide it.
// The rest stay in the hourly card.
const MAX_MESSAGE_ISSUES = 3;

const collectMessageIssues = (
  weather: Weather,
  status: RideStatus,
  thresholds: Thresholds,
  tempUnit: TempUnit = 'fahrenheit',
): string[] => {
  const issues: { text: string; rating: Condition }[] = [];
  const pushIssue = (text: string, rating: Condition) => {
    issues.push({ text, rating });
  };
  const addIssue = (
    val: number | null | undefined,
    type: MetricType,
    label: (tier: IssueTier) => string,
    ratingOverride?: Condition,
  ) => {
    const rating = ratingOverride ?? evaluateCondition(val, type, thresholds);
    const include =
      status === 'maybe'
        ? rating === 'marginal' || rating === 'fair'
        : rating === 'bad' || rating === 'poor';
    const tier = issuePhraseTier(rating);
    if (include && tier) pushIssue(label(tier), rating);
  };

  if (weather.icy) pushIssue(ISSUE_PHRASES.ICY_ROADS, 'bad');
  const temp = formatTemperature(weather.temperature, tempUnit, { withUnitLabel: true });
  // Rain leads among equally rated issues: it's what riders plan around, and
  // the card's icon often shows it.
  const coldRain = getWeatherColdRain(weather, thresholds);
  const coldRainTier = coldRain ? issuePhraseTier(coldRain.condition) : null;
  const snowy = isSnowy(weather.temperature, weather.weatherCode);
  if (coldRain && coldRainTier) {
    pushIssue(
      ISSUE_PHRASES.COLD_RAIN(
        formatTemperature(coldRain.temperature, tempUnit, { withUnitLabel: true }),
        formatPercent(coldRain.rainChance),
        coldRainTier,
        coldRain.snowy,
      ),
      // Heavy rain can rate worse than the cold it falls in.
      worseCondition(
        coldRain.condition,
        evaluateRain(weather.rainChance, weather.precipitation, thresholds),
      ),
    );
  } else {
    addIssue(
      weather.rainChance,
      'rainChance',
      (tier) => rainPhrase(weather.rainChance, weather.precipitation, tier, thresholds, snowy),
      evaluateRain(weather.rainChance, weather.precipitation, thresholds),
    );
  }
  const heat = getLimitingHeatIndex(
    {
      index: getWeatherHeatIndex(weather),
      temp: weather.temperature,
      dewpoint: weather.dewpoint,
    },
    thresholds,
  );
  if (heat != null && status !== 'maybe') {
    pushIssue(
      ISSUE_PHRASES.HEAT_INDEX(formatTemperature(heat, tempUnit, { withUnitLabel: true })),
      'poor',
    );
  }
  addIssue(weather.temperature, 'temperature', (tier) =>
    isColdTemp(weather.temperature)
      ? ISSUE_PHRASES.COLD(temp, tier)
      : ISSUE_PHRASES.HEAT(temp, tier),
  );
  const gustDriven = isGustDriven(weather.windSpeed, weather.windGust);
  addIssue(
    weather.windSpeed,
    'windSpeed',
    (tier) =>
      gustDriven
        ? ISSUE_PHRASES.GUSTS(
            formatWindSpeed(weather.windGust ?? weather.windSpeed, tempUnit),
            tier,
          )
        : ISSUE_PHRASES.WIND(formatWindSpeed(weather.windSpeed, tempUnit), tier),
    evaluateWind(weather.windSpeed, weather.windGust, thresholds),
  );
  const weatherCodeIssue = getWeatherCodeIssue(weather.weatherCode, status);
  const precipitationAlreadyExplainsWeather =
    weatherCodeIssue &&
    /(rain|drizzle|shower|snow)/i.test(weatherCodeIssue) &&
    issues.some(({ text }) => /\b(rain|snow)\b/i.test(text));
  if (weatherCodeIssue && !precipitationAlreadyExplainsWeather) {
    pushIssue(weatherCodeIssue, getWeatherCodeCondition(weather.weatherCode));
  }
  addIssue(weather.dewpoint, 'dewpoint', (tier) =>
    ISSUE_PHRASES.HUMIDITY(
      formatTemperature(weather.dewpoint, tempUnit, { withUnitLabel: true }),
      tier,
    ),
  );
  if (weather.aqi != null) {
    addIssue(weather.aqi, 'aqi', (tier) => ISSUE_PHRASES.AQI(weather.aqi ?? 0, tier));
  }
  // Worst first, so the issue that set the rating leads: a "maybe" set by a
  // muggy dew point read "Warm…, breezy…, rain possible…, muggy…, and moderate
  // air quality…". The sort is stable, so equal ratings keep the order above:
  // rain, heat index, temperature, wind, sky, dew point, air.
  return [...issues]
    .sort((a, b) => RANK[a.rating] - RANK[b.rating])
    .slice(0, MAX_MESSAGE_ISSUES)
    .map(({ text }) => text);
};

/**
 * Phrases a rain issue, naming light rain when the amount capped the rating,
 * and snow when it falls as snow (`isSnowy`).
 */
export const rainPhrase = (
  chance: number,
  amountMm: number | null | undefined,
  tier: IssueTier,
  thresholds: Thresholds = THRESHOLDS,
  snowy = false,
): string => {
  if (isRainAmountCapped(chance, amountMm, thresholds)) {
    return snowy ? ISSUE_PHRASES.LIGHT_SNOW(chance, tier) : ISSUE_PHRASES.LIGHT_RAIN(chance, tier);
  }
  return snowy ? ISSUE_PHRASES.SNOW(chance, tier) : ISSUE_PHRASES.RAIN(chance, tier);
};

export const getMessage = (
  weather: Weather,
  status: RideStatus,
  thresholds: Thresholds = THRESHOLDS,
  tempUnit: TempUnit = 'fahrenheit',
): VerdictMessage => {
  if (weather.hasThunderstorms) return { lead: MSG.THUNDERSTORM, issues: [], timing: null };
  if (status === 'yes') {
    return {
      lead: MSG.GOOD(
        formatTemperature(weather.temperature, tempUnit, { withUnitLabel: true }),
        weather.condition,
        evaluateWind(weather.windSpeed, weather.windGust, thresholds),
      ),
      issues: [],
      timing: null,
    };
  }

  const laterGood = getLaterGoodHour(weather.hourly);
  const issues = collectMessageIssues(weather, status, thresholds, tempUnit);

  let lead: string;
  if (status === 'maybe') lead = issues.length > 0 ? MSG.MAYBE_LEAD : MSG.MAYBE_IDEAL;
  else lead = issues.length > 0 ? MSG.NO_LEAD : MSG.NO_IDEAL;

  let timing: string | null = null;
  if (laterGood) {
    timing = status === 'maybe' ? MSG.LATER_GOOD(laterGood) : MSG.CLEAR_UP(laterGood);
  }

  return { lead, issues, timing };
};

/**
 * The main thing wrong with the current conditions, for the verdict's wait
 * state ("Right now: rain expected (90%)"). Falls back to the sky description.
 */
export const describeNow = (
  weather: Weather,
  thresholds: Thresholds = THRESHOLDS,
  tempUnit: TempUnit = 'fahrenheit',
): string => {
  if (weather.hasThunderstorms) return 'Thunderstorms';
  const [worst] = collectMessageIssues(weather, 'no', thresholds, tempUnit);
  return worst ?? weather.condition;
};

/** Returns up to 3 limiting ride factors with label, value, and condition rating. */
export const getRideFactors = (
  weather: Weather | null | undefined,
  status: RideStatus | null | undefined,
  thresholds: Thresholds = THRESHOLDS,
  tempUnit: TempUnit = 'fahrenheit',
): RideFactor[] => {
  if (!weather || !status || status === 'yes') return [];

  const isLimiting = (rating: Condition): boolean => {
    if (status === 'no') return rating === 'bad' || rating === 'poor';
    return rating === 'marginal' || rating === 'fair';
  };

  const factors: RideFactor[] = [];

  const tempRating = evaluateCondition(weather.temperature, 'temperature', thresholds);
  if (isLimiting(tempRating)) {
    factors.push({
      type: 'temperature',
      label: 'Temperature',
      value: formatTemperature(weather.temperature, tempUnit, { withUnitLabel: true }),
      condition: tempRating,
    });
  }

  const windRating = evaluateWind(weather.windSpeed, weather.windGust, thresholds);
  if (isLimiting(windRating)) {
    factors.push({
      type: 'windSpeed',
      label: 'Wind',
      value: isGustDriven(weather.windSpeed, weather.windGust)
        ? `${formatWindSpeed(weather.windGust ?? weather.windSpeed, tempUnit)} gusts`
        : formatWindSpeed(weather.windSpeed, tempUnit),
      condition: windRating,
    });
  }

  const rainRating = evaluateRain(weather.rainChance, weather.precipitation, thresholds);
  if (isLimiting(rainRating)) {
    factors.push({
      type: 'rainChance',
      label: 'Rain',
      value: `${formatPercent(weather.rainChance)} chance`,
      condition: rainRating,
    });
  }

  const dewRating = evaluateCondition(weather.dewpoint, 'dewpoint', thresholds);
  if (isLimiting(dewRating)) {
    factors.push({
      type: 'dewpoint',
      label: 'Humidity',
      value: `Dew ${formatTemperature(weather.dewpoint, tempUnit, { withUnitLabel: true })}`,
      condition: dewRating,
    });
  }

  if (weather.aqi != null) {
    const aqiRating = evaluateCondition(weather.aqi, 'aqi', thresholds);
    if (isLimiting(aqiRating)) {
      factors.push({
        type: 'aqi',
        label: 'Air quality',
        value: `AQI ${weather.aqi}`,
        condition: aqiRating,
      });
    }
  }

  const codeRating = getWeatherCodeCondition(weather.weatherCode);
  if (isLimiting(codeRating)) {
    factors.push({
      type: 'weatherCode',
      label: 'Conditions',
      value: getWeatherDescription(weather.weatherCode),
      condition: codeRating,
    });
  }

  factors.sort((a, b) => RANK[a.condition] - RANK[b.condition]);
  return factors.slice(0, 3);
};

/** Returns a concise best-window message for the hourly forecast. */
export const getBestRideWindow = (hourly: HourlyWeather[] | undefined): string | null => {
  if (!hourly || hourly.length === 0) return null;
  if (hourly[0]?.condition === 'good') return 'Best now';
  const later = getLaterGoodHour(hourly);
  if (later) return `Improves around ${later}`;
  return 'No clear window in the next 24 hours';
};

// The rain-timing sticker summarizes near-term showers (next 24h), keeping
// "tomorrow" accurate even when `weather.hourly` extends to 36 hours.
const RAIN_TIMING_HOURS = 24;

/** Aligns rain timing with `evaluateRain` so trace-capped drizzle isn't flagged as rain. */
const isRainHour = (hour: HourlyWeather): boolean =>
  RANK[evaluateRain(hour.rainChance, hour.precipitation)] <= RANK.marginal;

export const getRainTiming = (hourly: HourlyWeather[] | undefined): string | null => {
  if (!hourly || hourly.length === 0) return null;
  const window = hourly.slice(0, RAIN_TIMING_HOURS);
  const firstRainIdx = window.findIndex((h) => isRainHour(h));
  if (firstRainIdx === -1) return null;

  let lastRainIdx = firstRainIdx;
  while (lastRainIdx + 1 < window.length) {
    const next = window[lastRainIdx + 1];
    if (!next || !isRainHour(next)) break;
    lastRainIdx += 1;
  }

  const firstRain = window[firstRainIdx];
  const lastRain = window[lastRainIdx];
  if (!firstRain || !lastRain) return null;
  const kind: PrecipKind = window
    .slice(firstRainIdx, lastRainIdx + 1)
    .every((h) => isSnowy(h.temperature, h.weatherCode))
    ? 'Snow'
    : 'Rain';
  const isRainingNow = firstRainIdx === 0;
  const clearsUp = lastRainIdx < window.length - 1;
  // The sticker scans 24 hours ahead, so a bare "10 AM" seen at 3 PM reads as
  // already past. Times on the next day say so; midnight still reads as tonight.
  const clearsTomorrow = isNextDay(window, lastRainIdx);
  const startsTomorrow = firstRain.hour !== 0 && isNextDay(window, firstRainIdx);
  const start = fullHourLabel(firstRain.hour);
  const end = fullHourLabel(lastRain.hour + 1);

  if (isRainingNow && clearsUp) {
    return clearsTomorrow ? RAIN_MESSAGES.CLEARING_TOMORROW(end) : RAIN_MESSAGES.CLEARING(end);
  }
  // THROUGHOUT means rain persists through the entire visible window, not necessarily the whole day.
  if (isRainingNow) return RAIN_MESSAGES.THROUGHOUT(kind);
  if (clearsUp) {
    return startsTomorrow
      ? RAIN_MESSAGES.WINDOW_TOMORROW(start, end, kind)
      : RAIN_MESSAGES.WINDOW(start, end, kind);
  }
  return startsTomorrow
    ? RAIN_MESSAGES.LATER_TOMORROW(start, kind)
    : RAIN_MESSAGES.LATER(start, kind);
};

/** Whether the hour at `index` falls after midnight, counting from the first hour. */
function isNextDay(hourly: HourlyWeather[], index: number): boolean {
  for (let i = 1; i <= index; i++) {
    const previous = hourly[i - 1];
    const current = hourly[i];
    if (previous && current && current.hour < previous.hour) return true;
  }
  return false;
}

export const getDaylightWarning = (
  hourly: HourlyWeather[] | undefined,
  daylight: DaylightWindow | null | undefined,
  rideWindow: { startHour: number; endHour: number } | null = null,
): string | null => {
  if (!hourly || !daylight) return null;
  const { sunriseHour, sunsetHour } = daylight;
  // A picked window settles it: loose good hours after dark don't matter when
  // the suggested ride is in daylight.
  if (rideWindow) {
    const { startHour, endHour } = rideWindow;
    const pastMidnight = endHour < startHour;
    if (pastMidnight || endHour > sunsetHour) return DAYLIGHT_MESSAGES.DARK_WARNING;
    return startHour < sunriseHour ? DAYLIGHT_MESSAGES.BEFORE_SUNRISE : null;
  }
  const goodHours = hourly.filter((h) => h.condition === 'good' || h.condition === 'fair');
  if (goodHours.length === 0) return null;
  if (goodHours.every((h) => h.hour < sunriseHour)) return DAYLIGHT_MESSAGES.BEFORE_SUNRISE;
  if (goodHours.every((h) => h.hour < sunriseHour || h.hour >= sunsetHour))
    return DAYLIGHT_MESSAGES.DARK_WARNING;
  return null;
};
