import type { Thresholds } from '../domain/constants';
import { ISSUE_PHRASES, issuePhraseTier, type IssueTier } from '../domain/copy';
import { evaluateCondition, evaluateWind, isGustDriven, worseCondition } from '../domain/scoring';
import { getWeatherCodeCondition } from '../domain/weather-codes';
import { formatWindSpeed, type TempUnit } from './temperature';

const STORM_CODES = new Set([95, 96, 99]);
// Freezing fog and freezing drizzle or rain: ice on the road, rated bad.
const ICE_CODES = new Set([48, 56, 57, 66, 67]);
const HEAVY_RAIN_CODES = new Set([65, 82]);
const SNOW_CODES = new Set([71, 73, 75, 77, 85, 86]);

export interface ConditionReason {
  text: string;
  tier: IssueTier;
}

export const ICY_REASON: ConditionReason = { text: ISSUE_PHRASES.ICY_ROADS, tier: 'bad' };

/** The heat index as a reason, for a limiting index (`getLimitingHeatIndex`); it rates poor. */
export function heatIndexReason(
  limitingIndex: number | null,
  label: (index: number) => string,
): ConditionReason | null {
  return limitingIndex == null
    ? null
    : { text: ISSUE_PHRASES.HEAT_INDEX(label(limitingIndex)), tier: 'poor' };
}

/** Names the sky when it limits the ride, at the tier the code itself rates. */
export function weatherCodeReason(entry: { weatherCode: number | null }): ConditionReason | null {
  const code = entry.weatherCode;
  if (code == null) return null;
  let text: string | null = null;
  if (STORM_CODES.has(code)) text = 'Storm risk';
  else if (ICE_CODES.has(code)) text = ISSUE_PHRASES.ICY_ROADS;
  else if (SNOW_CODES.has(code)) text = 'Wintry roads';
  else if (HEAVY_RAIN_CODES.has(code)) text = 'Heavy rain risk';
  const tier = issuePhraseTier(getWeatherCodeCondition(code));
  return text && tier ? { text, tier } : null;
}

export const worseTier = (tier: IssueTier, other: IssueTier | null): IssueTier =>
  issuePhraseTier(worseCondition(tier, other ?? 'good')) ?? tier;

export function windReason(
  windSpeed: number,
  windGust: number | null | undefined,
  tempUnit: TempUnit,
  thresholds: Thresholds,
): ConditionReason | null {
  const tier = issuePhraseTier(evaluateWind(windSpeed, windGust, thresholds));
  if (!tier) return null;
  // Name the metric that actually set the rating, matching the verdict hero
  // (`ride-factors.ts`) — otherwise a calm-but-gusty hour reads "Very windy
  // (8 mph)" because it borrows the gust's severity but the sustained number.
  const text = isGustDriven(windSpeed, windGust)
    ? ISSUE_PHRASES.GUSTS(formatWindSpeed(windGust ?? windSpeed, tempUnit), tier)
    : ISSUE_PHRASES.WIND(formatWindSpeed(windSpeed, tempUnit), tier);
  return { text, tier };
}

export function airQualityReason(
  aqi: number | null,
  thresholds: Thresholds,
): ConditionReason | null {
  if (aqi == null) return null;
  const tier = issuePhraseTier(evaluateCondition(aqi, 'aqi', thresholds));
  return tier ? { text: ISSUE_PHRASES.AQI(Math.round(aqi), tier), tier } : null;
}
