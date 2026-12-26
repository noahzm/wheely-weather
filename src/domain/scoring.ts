import {
  THRESHOLDS,
  COLD_RAIN_HAZARD,
  HEAT_INDEX_HAZARD,
  RAIN_AMOUNT_MM,
  ROAD_ICE,
  SNOW_BELOW_TEMP,
  type Thresholds,
} from './constants';
import { heatIndex } from './heat-index';
import { getWeatherCodeCondition, isRainCode, isSnowy } from './weather-codes';

import { fullHourLabel } from '../utils/timeFormat';

import type {
  ColdRainHour,
  Condition,
  HourlyWeather,
  MetricType,
  RideStatus,
  Weather,
} from '@/types/weather';

interface UpperBoundThresholds {
  BAD: number;
  POOR: number;
  MARGINAL: number;
  FAIR: number;
}

interface ComfortBandThresholds {
  BAD_MIN: number;
  BAD_MAX: number;
  POOR_MIN: number;
  POOR_MAX: number;
  MARGINAL_MIN: number;
  MARGINAL_MAX: number;
  FAIR_MIN: number;
  FAIR_MAX: number;
}

export const RANK: Record<Condition, number> = {
  bad: 0,
  poor: 1,
  marginal: 2,
  fair: 3,
  good: 4,
};

/** Rates a "higher is worse" metric against ascending bad→fair thresholds. */
const rateUpperBound = (value: number, t: UpperBoundThresholds): Condition => {
  if (value > t.BAD) return 'bad';
  if (value > t.POOR) return 'poor';
  if (value > t.MARGINAL) return 'marginal';
  if (value > t.FAIR) return 'fair';
  return 'good';
};

/**
 * Rates a two-sided "comfortable band" metric (e.g. feels-like temperature)
 * where both too-low and too-high degrade the rating.
 */
const rateComfortBand = (value: number, t: ComfortBandThresholds): Condition => {
  if (value < t.BAD_MIN || value >= t.BAD_MAX) return 'bad';
  if (value < t.POOR_MIN || value > t.POOR_MAX) return 'poor';
  if (value < t.MARGINAL_MIN || value > t.MARGINAL_MAX) return 'marginal';
  if (value < t.FAIR_MIN || value > t.FAIR_MAX) return 'fair';
  return 'good';
};

/** True when a temperature issue should be phrased as cold rather than heat. */
export const isColdTemp = (temp: number): boolean => temp < 50;

/**
 * Evaluates a single weather metric against cycling-friendly thresholds.
 * Returns "good", "fair", "marginal", "poor", or "bad" to indicate ride-ability.
 * `thresholds` defaults to the base set; pass an acclimatization-adjusted set to
 * shift the comfort dials for a rider's home climate.
 * Temperature is rated on air temperature only: wind and humidity already carry
 * their own metrics, and apparent-temperature formulas differ across weather
 * providers, so rating on feels-like would double-count them and drift per
 * platform. Feels-like stays a display-only reference in the stats.
 */
export const evaluateCondition = (
  value: number | null | undefined,
  type: MetricType,
  thresholds: Thresholds = THRESHOLDS,
): Condition => {
  if (value == null) return 'good';
  const T = thresholds;
  switch (type) {
    case 'temperature': {
      return rateComfortBand(value, T.TEMPERATURE);
    }
    case 'windSpeed': {
      return rateUpperBound(value, T.WIND_SPEED);
    }
    case 'windGust': {
      return rateUpperBound(value, T.WIND_GUST);
    }
    case 'rainChance': {
      return rateUpperBound(value, T.RAIN_CHANCE);
    }
    case 'aqi': {
      return rateUpperBound(value, T.AQI);
    }
    case 'dewpoint': {
      return rateUpperBound(value, T.DEWPOINT);
    }
    case 'uv': {
      return rateUpperBound(value, T.UV_INDEX);
    }
    default: {
      return 'good';
    }
  }
};

/** Returns the worse of two ratings (lower RANK = worse). */
export const worseCondition = (a: Condition, b: Condition): Condition =>
  RANK[a] <= RANK[b] ? a : b;

/**
 * Rates wind on the worse of sustained speed and gusts. Gusts are what actually
 * destabilize a rider, so a calm-but-gusty hour is still flagged. Falls back to
 * sustained-only when gust data is unavailable (e.g. non-US/secondary sources).
 */
export const evaluateWind = (
  windSpeed: number,
  windGust: number | null | undefined,
  thresholds: Thresholds = THRESHOLDS,
): Condition => {
  const sustained = evaluateCondition(windSpeed, 'windSpeed', thresholds);
  if (windGust == null) return sustained;
  return worseCondition(sustained, evaluateCondition(windGust, 'windGust', thresholds));
};

const betterCondition = (a: Condition, b: Condition): Condition => (RANK[a] >= RANK[b] ? a : b);

/**
 * Rates rain on its chance, capped by the expected amount: a likely trace
 * shower is at worst "fair" (or "marginal" once it's near-certain, since hours
 * of drizzle still soak the road), likely light rain at worst "marginal".
 * Heavier or unknown amounts keep the chance-based rating.
 */
export const evaluateRain = (
  chance: number,
  amountMm: number | null | undefined,
  thresholds: Thresholds = THRESHOLDS,
): Condition => {
  const byChance = evaluateCondition(chance, 'rainChance', thresholds);
  if (amountMm == null) return byChance;
  if (amountMm < RAIN_AMOUNT_MM.TRACE) {
    const traceCap = chance >= thresholds.RAIN_CHANCE.BAD ? 'marginal' : 'fair';
    return betterCondition(byChance, traceCap);
  }
  if (amountMm < RAIN_AMOUNT_MM.LIGHT) return betterCondition(byChance, 'marginal');
  return byChance;
};

/** True when the expected amount, rather than the chance, set the rain rating. */
export const isRainAmountCapped = (
  chance: number,
  amountMm: number | null | undefined,
  thresholds: Thresholds = THRESHOLDS,
): boolean =>
  RANK[evaluateRain(chance, amountMm, thresholds)] >
  RANK[evaluateCondition(chance, 'rainChance', thresholds)];

/** True when gusts are a strictly worse limiter than sustained wind. */
export const isGustDriven = (windSpeed: number, windGust: number | null | undefined): boolean =>
  windGust != null &&
  RANK[evaluateCondition(windGust, 'windGust')] < RANK[evaluateCondition(windSpeed, 'windSpeed')];

export interface ColdRainInput {
  temp: number | null | undefined;
  rainChance: number | null | undefined;
  /** Expected precipitation (mm/h), when known. */
  precip?: number | null;
  code?: number | null;
}

/**
 * Evaluates the combined cold + rain hypothermia hazard: under 45°F, wet kit
 * at riding speed sheds heat fast. A rain code always counts. The chance alone
 * counts only when more than a trace is expected (a likely trace soaks no
 * one, as `evaluateRain` treats it) and only from freezing up: below it the
 * precipitation is dry snow, which its weather code rates. Counting it made
 * snow showers a rest day for winter riders whose thresholds otherwise rated
 * them rideable.
 */
export const evaluateColdRainHazard = (
  { temp, rainChance, precip = null, code = null }: ColdRainInput,
  thresholds: Thresholds = THRESHOLDS,
): Condition | null => {
  if (temp == null || temp > COLD_RAIN_HAZARD.MAX_TEMP) return null;
  const isTrace = precip != null && precip < RAIN_AMOUNT_MM.TRACE;
  // From freezing up, snow is wet snow and soaks like rain, so only the
  // temperature (not a snow code) rules the chance out.
  const isRainLikely =
    isRainCode(code) ||
    ((rainChance ?? 0) >= COLD_RAIN_HAZARD.MIN_RAIN_CHANCE && temp >= SNOW_BELOW_TEMP && !isTrace);
  if (!isRainLikely) return null;
  return temp <= COLD_RAIN_HAZARD.SEVERE_TEMP ? 'bad' : thresholds.COLD_RAIN.MILD;
};

/** One hour's cold rain with the numbers behind it, or null when it has none. */
export const getColdRainHour = (
  input: ColdRainInput,
  thresholds: Thresholds = THRESHOLDS,
): ColdRainHour | null => {
  const condition = evaluateColdRainHazard(input, thresholds);
  if (!condition || input.temp == null) return null;
  return {
    condition,
    temperature: input.temp,
    rainChance: input.rainChance ?? 0,
    snowy: isSnowy(input.temp, input.code),
  };
};

/** The cold rain a `Weather` is rated on: its window's worst hour, else its own conditions. */
export const getWeatherColdRain = (
  weather: Weather,
  thresholds: Thresholds = THRESHOLDS,
): ColdRainHour | null =>
  weather.coldRain === undefined
    ? getColdRainHour(
        {
          temp: weather.temperature,
          rainChance: weather.rainChance,
          precip: weather.precipitation,
          code: weather.weatherCode,
        },
        thresholds,
      )
    : weather.coldRain;

interface RoadHour {
  temp: number | null | undefined;
  rainChance: number | null | undefined;
  precip?: number | null;
  code?: number | null;
}

/** Whether an hour's rain (not snow) was enough to leave the road wet. */
const wetsRoad = ({ temp, rainChance, precip, code }: RoadHour): boolean => {
  if (temp == null || temp < SNOW_BELOW_TEMP || isSnowy(temp, code)) return false;
  if (precip != null) return precip >= RAIN_AMOUNT_MM.TRACE;
  return (rainChance ?? 0) >= COLD_RAIN_HAZARD.MIN_RAIN_CHANCE;
};

/**
 * Whether rain that fell in the hours `before` (oldest first) is ice on the road
 * at `temp`: it froze before the road could dry, and hasn't thawed since. Fixed
 * for every rider: winter riders' temperature bands reach well below freezing,
 * but nobody acclimatizes to black ice.
 */
export const isRefrozen = (temp: number, before: readonly RoadHour[]): boolean => {
  if (temp > SNOW_BELOW_TEMP) return false;
  // Back through the freeze, then the hours the road had to dry before it.
  let inFreeze = true;
  let dryingHours = 0;
  const oldest = Math.max(0, before.length - ROAD_ICE.LASTS_HOURS);
  for (let i = before.length - 1; i >= oldest; i--) {
    const hour = before[i];
    if (!hour) continue;
    inFreeze = inFreeze && hour.temp != null && hour.temp <= SNOW_BELOW_TEMP;
    if (!inFreeze) dryingHours++;
    if (dryingHours > ROAD_ICE.FREEZES_WITHIN_HOURS) return false;
    if (wetsRoad(hour)) return true;
  }
  return false;
};

/**
 * The heat-and-humidity hazard: `poor` from a 103°F heat index, else null.
 * Fixed for every rider: acclimatization moves the heat and dew point bands,
 * not this.
 */
export const evaluateHeatIndexHazard = (index: number | null | undefined): Condition | null =>
  index != null && index >= HEAT_INDEX_HAZARD.POOR ? 'poor' : null;

interface HeatIndexInput {
  index: number | null | undefined;
  temp: number | null | undefined;
  dewpoint: number | null | undefined;
}

/**
 * The heat index when it's what limits the ride, for naming it: the hazard
 * fires while heat and humidity each rate better than poor. Null otherwise,
 * including when either already makes it a no-go and names it ("Very hot",
 * "Very humid"), where a heat index reason would only repeat them.
 */
export const getLimitingHeatIndex = (
  { index, temp, dewpoint }: HeatIndexInput,
  thresholds: Thresholds = THRESHOLDS,
): number | null => {
  if (index == null || !evaluateHeatIndexHazard(index)) return null;
  const named = [
    evaluateCondition(temp, 'temperature', thresholds),
    evaluateCondition(dewpoint, 'dewpoint', thresholds),
  ].some((rating) => RANK[rating] <= RANK.poor);
  return named ? null : index;
};

/** The heat index a `Weather` is rated on: its own, else from its temperature and dew point. */
export const getWeatherHeatIndex = (weather: Weather): number | null =>
  weather.heatIndex ?? heatIndex(weather.temperature, weather.dewpoint);

const getCyclingCondition = (conditions: Condition[]): Condition => {
  if (conditions.includes('bad')) return 'bad';
  if (conditions.includes('poor')) return 'poor';
  if (conditions.includes('marginal')) return 'marginal';
  if (conditions.includes('fair')) return 'fair';
  return 'good';
};

/**
 * The five-level rating behind the verdict: its worst metric, the same scale
 * the hourly chart and week list use. Thunderstorms are always `bad`.
 */
export const getOverallCondition = (
  weather: Weather,
  thresholds: Thresholds = THRESHOLDS,
): Condition => {
  if (weather.hasThunderstorms) return 'bad';
  if (weather.icy) return 'bad';
  const coldRainCondition = getWeatherColdRain(weather, thresholds)?.condition;
  const heatCondition = evaluateHeatIndexHazard(getWeatherHeatIndex(weather));
  const conditions = [
    evaluateCondition(weather.temperature, 'temperature', thresholds),
    evaluateWind(weather.windSpeed, weather.windGust, thresholds),
    evaluateRain(weather.rainChance, weather.precipitation, thresholds),
    evaluateCondition(weather.dewpoint, 'dewpoint', thresholds),
    getWeatherCodeCondition(weather.weatherCode),
    ...(weather.aqi == null ? [] : [evaluateCondition(weather.aqi, 'aqi', thresholds)]),
    ...(coldRainCondition ? [coldRainCondition] : []),
    ...(heatCondition ? [heatCondition] : []),
  ];
  return getCyclingCondition(conditions);
};

/**
 * Light precipitation codes that rate `fair` (drizzle, light rain, light
 * showers). In a forecast they mean a shower sometime in the hour; in an
 * observation, it's falling on you now.
 */
const LIGHT_PRECIP_CODES = new Set([51, 53, 61, 80]);

export const isLightRainCode = (code: number | null | undefined): boolean =>
  code != null && LIGHT_PRECIP_CODES.has(code);

/** Caps a rating at `marginal` while light precipitation is falling. */
export const capForFallingRain = (
  condition: Condition,
  code: number | null | undefined,
): Condition => (isLightRainCode(code) ? worseCondition(condition, 'marginal') : condition);

/**
 * Rates the current observation rather than a forecast: the same metrics, but
 * precipitation that's falling right now caps it at `marginal`, so "light rain"
 * outside never comes back as a clear go.
 */
export const getCurrentCondition = (
  weather: Weather,
  thresholds: Thresholds = THRESHOLDS,
): Condition => capForFallingRain(getOverallCondition(weather, thresholds), weather.weatherCode);

/** Collapses a rating to the verdict's go / maybe / no. */
export const conditionToStatus = (condition: Condition): RideStatus => {
  if (condition === 'bad' || condition === 'poor') return 'no';
  if (condition === 'marginal') return 'maybe';
  return 'yes';
};

/** Determines the overall cycling verdict. */
export const getOverallStatus = (
  weather: Weather,
  thresholds: Thresholds = THRESHOLDS,
): RideStatus => conditionToStatus(getOverallCondition(weather, thresholds));

interface HourlyConditionInput {
  temperature: number;
  wind: number;
  gust?: number | null;
  rain: number;
  /** Expected precipitation (mm/h); caps a high chance of a trace amount. */
  precip?: number | null;
  code?: number | null;
  dewpoint: number | null;
  /** Earlier rain has frozen on the road (`isRefrozen`). */
  icy?: boolean;
}

/** UV is intentionally excluded — it drives sunscreen/kit advice, not ride-ability. */
export const getHourlyCondition = (
  { temperature, wind, gust, rain, precip, code, dewpoint, icy }: HourlyConditionInput,
  thresholds: Thresholds = THRESHOLDS,
): Condition => {
  if (icy) return 'bad';
  const coldRainCondition = evaluateColdRainHazard(
    { temp: temperature, rainChance: rain, precip, code },
    thresholds,
  );
  const heatCondition = evaluateHeatIndexHazard(heatIndex(temperature, dewpoint));
  return getCyclingCondition([
    evaluateCondition(temperature, 'temperature', thresholds),
    evaluateWind(wind, gust, thresholds),
    evaluateRain(rain, precip, thresholds),
    evaluateCondition(dewpoint, 'dewpoint', thresholds),
    getWeatherCodeCondition(code),
    ...(coldRainCondition ? [coldRainCondition] : []),
    ...(heatCondition ? [heatCondition] : []),
  ]);
};

interface DailyConditionInput {
  tempLow?: number | null;
  tempHigh?: number | null;
  wind: number;
  gust?: number | null;
  rain: number;
  /** Heaviest expected hourly precipitation (mm) in the window, when known. */
  precip?: number | null;
  code?: number | null;
  dewpoint?: number | null;
  /**
   * The window's peak hourly heat index; when omitted it's worked out from
   * `tempHigh` and `dewpoint`, which can overstate it.
   */
  heatIndex?: number | null;
  /**
   * The window's worst cold rain hour; when omitted it's worked out from
   * `tempLow` and the window's rain, which needn't be the same hour.
   */
  coldRain?: ColdRainHour | null;
  icy?: boolean;
}

// `tempLow`/`tempHigh` are the coldest and warmest air temperature during the
// day's daylight (ridable) hours; temperature is rated on whichever is worse.
// This keeps the daily verdict consistent with wind/rain/dew (worst-case during
// ridable hours) instead of rating temp on the warmest moment alone. Either bound
// may be omitted.
/** UV is intentionally excluded — it drives sunscreen/kit advice, not ride-ability. */
export const getDailyCondition = (
  {
    tempLow = null,
    tempHigh,
    wind,
    gust = null,
    rain,
    precip = null,
    code,
    dewpoint = null,
    heatIndex: peakHeatIndex,
    coldRain,
    icy,
  }: DailyConditionInput,
  thresholds: Thresholds = THRESHOLDS,
): Condition => {
  if (icy) return 'bad';
  const effectiveColdTemp = tempLow ?? tempHigh;
  const coldRainCondition =
    coldRain === undefined
      ? evaluateColdRainHazard(
          { temp: effectiveColdTemp, rainChance: rain, precip, code },
          thresholds,
        )
      : coldRain?.condition;
  const fromHigh = tempHigh == null ? null : heatIndex(tempHigh, dewpoint);
  const heatCondition = evaluateHeatIndexHazard(
    peakHeatIndex === undefined ? fromHigh : peakHeatIndex,
  );
  return getCyclingCondition([
    ...(tempLow == null ? [] : [evaluateCondition(tempLow, 'temperature', thresholds)]),
    ...(tempHigh == null ? [] : [evaluateCondition(tempHigh, 'temperature', thresholds)]),
    evaluateWind(wind, gust, thresholds),
    evaluateRain(rain, precip, thresholds),
    getWeatherCodeCondition(code),
    ...(dewpoint == null ? [] : [evaluateCondition(dewpoint, 'dewpoint', thresholds)]),
    ...(coldRainCondition ? [coldRainCondition] : []),
    ...(heatCondition ? [heatCondition] : []),
  ]);
};

/** Finds the next clearly better ride window, even if it improves to fair rather than perfect. */
export function getLaterGoodHour(hourly: HourlyWeather[] | undefined): string | null {
  if (!hourly || hourly.length < 2) return null;

  const first = hourly[0];
  if (!first) return null;
  const currentRank = RANK[first.condition];

  for (let i = 1; i < hourly.length; i++) {
    const next = hourly[i];
    if (!next) continue;
    const nextRank = RANK[next.condition];
    if (nextRank >= RANK.fair && nextRank > currentRank) {
      return fullHourLabel(next.hour);
    }
  }

  return null;
}

const CONDITION_SCORES: Record<Condition, number> = {
  good: 100,
  fair: 82,
  marginal: 60,
  poor: 35,
  bad: 10,
};

/**
 * Calculates a quantitative Ride Quality Index (0–100) based on weather metrics.
 * Bounded by overall status so the score never contradicts the plain-language verdict.
 */
/**
 * The 0–10 score behind the stars, clamped to its verdict's band so the stars
 * never contradict it. Pass `status` when the verdict rated differently from
 * `getOverallStatus` (the current-conditions rain cap).
 */
export function calculateRideScore(
  weather: Weather,
  thresholds: Thresholds = THRESHOLDS,
  status: RideStatus = getOverallStatus(weather, thresholds),
): number {
  if (weather.hasThunderstorms || weather.icy) return 1;

  const tempCond = evaluateCondition(weather.temperature, 'temperature', thresholds);
  const windCond = evaluateWind(weather.windSpeed, weather.windGust, thresholds);
  const rainCond = evaluateRain(weather.rainChance, weather.precipitation, thresholds);
  const dewCond = evaluateCondition(weather.dewpoint, 'dewpoint', thresholds);
  const codeCond = getWeatherCodeCondition(weather.weatherCode);
  const aqiCond = weather.aqi == null ? 'good' : evaluateCondition(weather.aqi, 'aqi', thresholds);

  const coldRainCond = getWeatherColdRain(weather, thresholds)?.condition;

  const heatCond = evaluateHeatIndexHazard(getWeatherHeatIndex(weather));

  const allConditions = [
    tempCond,
    windCond,
    rainCond,
    dewCond,
    codeCond,
    aqiCond,
    ...(coldRainCond ? [coldRainCond] : []),
    ...(heatCond ? [heatCond] : []),
  ];

  const overallStatus = status;

  const weighted =
    CONDITION_SCORES[tempCond] * 0.25 +
    CONDITION_SCORES[windCond] * 0.25 +
    CONDITION_SCORES[rainCond] * 0.3 +
    ((CONDITION_SCORES[dewCond] + CONDITION_SCORES[aqiCond]) / 2) * 0.1 +
    CONDITION_SCORES[codeCond] * 0.1;

  const minConditionScore = Math.min(...allConditions.map((c) => CONDITION_SCORES[c]));
  let score100 = Math.round(weighted * 0.6 + minConditionScore * 0.4);

  // Strict caps aligned with overall status so score NEVER contradicts the verdict
  if (overallStatus === 'no') {
    const noCap = allConditions.includes('bad') || coldRainCond === 'bad' ? 19 : 39;
    score100 = Math.min(score100, noCap);
  } else if (overallStatus === 'maybe') {
    score100 = Math.max(40, Math.min(69, score100));
  } else {
    score100 = Math.max(70, Math.min(100, score100));
  }

  // Scale 0–100 down to a clean 0–10 integer score
  return Math.max(0, Math.min(10, Math.floor(score100 / 10)));
}
