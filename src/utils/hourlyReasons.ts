import { THRESHOLDS, type Thresholds } from '../domain/constants';
import { ISSUE_PHRASES, issuePhraseTier } from '../domain/copy';
import { rainPhrase } from '../domain/ride-factors';
import { heatIndex } from '../domain/heat-index';
import {
  evaluateCondition,
  evaluateRain,
  getColdRainHour,
  isColdTemp,
  getLimitingHeatIndex,
  RANK,
} from '../domain/scoring';
import { isSnowy } from '../domain/weather-codes';
import { formatPercent } from './percent';
import { formatTemperature, type TempUnit } from './temperature';
import type { HourlyWeather } from '@/types/weather';
import {
  airQualityReason,
  heatIndexReason,
  ICY_REASON,
  weatherCodeReason,
  windReason,
  worseTier,
  type ConditionReason,
} from './conditionReasons';

function hourRainReason(
  hour: HourlyWeather,
  thresholds: Thresholds,
  snowy: boolean,
): ConditionReason | null {
  const { rainChance: rain, precipitation: precip } = hour;
  const tier = issuePhraseTier(evaluateRain(rain, precip, thresholds));
  if (!tier) return null;
  return { text: rainPhrase(rain, precip, tier, thresholds, snowy), tier };
}

function hourTempReason(
  temp: number,
  tempUnit: TempUnit,
  thresholds: Thresholds = THRESHOLDS,
): ConditionReason | null {
  const tier = issuePhraseTier(evaluateCondition(temp, 'temperature', thresholds));
  if (!tier) return null;
  const label = formatTemperature(temp, tempUnit, {
    withUnitLabel: true,
  });
  const text = isColdTemp(temp) ? ISSUE_PHRASES.COLD(label, tier) : ISSUE_PHRASES.HEAT(label, tier);
  return { text, tier };
}

function hourDewReason(
  dewpoint: number | null,
  tempUnit: TempUnit,
  thresholds: Thresholds = THRESHOLDS,
): ConditionReason | null {
  if (dewpoint == null) return null;
  const tier = issuePhraseTier(evaluateCondition(dewpoint, 'dewpoint', thresholds));
  if (!tier) return null;
  const text = ISSUE_PHRASES.HUMIDITY(
    formatTemperature(dewpoint, tempUnit, { withUnitLabel: true }),
    tier,
  );
  return { text, tier };
}

// Last-resort phrasing for an hour whose rating comes from something no
// per-metric reason covers, so the drawer is never blank on a non-good hour.
const HOUR_REASON_FALLBACK: Record<string, string> = {
  bad: 'Rough hour to ride',
  poor: 'Tough riding',
  marginal: 'Nice out, kinda',
};

function resolveHourRainReasons(
  hour: HourlyWeather,
  tempUnit: TempUnit,
  thresholds: Thresholds,
  codeReason: ConditionReason | null,
): {
  codeReason: ConditionReason | null;
  rainReason: ConditionReason | null;
  tempReason: ConditionReason | null;
} {
  const coldRain = getColdRainHour(
    {
      temp: hour.temperature,
      rainChance: hour.rainChance,
      precip: hour.precipitation,
      code: hour.weatherCode,
    },
    thresholds,
  );
  const coldRainTier = coldRain ? issuePhraseTier(coldRain.condition) : null;
  const rainTier = issuePhraseTier(evaluateRain(hour.rainChance, hour.precipitation, thresholds));
  const snowy = isSnowy(hour.temperature, hour.weatherCode);
  const rainReason = coldRainTier
    ? {
        text: ISSUE_PHRASES.COLD_RAIN(
          formatTemperature(hour.temperature, tempUnit, { withUnitLabel: true }),
          formatPercent(hour.rainChance),
          coldRainTier,
          snowy,
        ),
        tier: worseTier(coldRainTier, rainTier),
      }
    : hourRainReason(hour, thresholds, snowy);

  const tempReason = coldRainTier ? null : hourTempReason(hour.temperature, tempUnit, thresholds);

  let effectiveCodeReason = codeReason;
  let effectiveRainReason = rainReason;
  if (codeReason?.text === 'Heavy rain risk') {
    if (coldRainTier != null || rainReason?.tier === 'bad' || rainReason?.tier === 'poor') {
      effectiveCodeReason = null;
    } else if (rainReason != null) {
      effectiveRainReason = null;
    }
  }

  return {
    codeReason: effectiveCodeReason,
    rainReason: effectiveRainReason,
    tempReason,
  };
}

export interface HourReasonOptions {
  limit?: number;
}

/**
 * Returns prioritized, human-readable reason strings for an hour's condition rating,
 * ordered from most severe issue to least severe (e.g. ['Very windy (24 mph)', 'Rain likely (60%)']).
 * Drops fair-tier metrics when the hour is already poor or bad to keep focus on the true limiter.
 */
export function getHourConditionReasons(
  hour: HourlyWeather,
  tempUnit: TempUnit = 'fahrenheit',
  thresholds: Thresholds = THRESHOLDS,
  options?: HourReasonOptions,
): string[] {
  const codeReason = weatherCodeReason(hour);
  const {
    codeReason: effectiveCodeReason,
    rainReason: effectiveRainReason,
    tempReason,
  } = resolveHourRainReasons(hour, tempUnit, thresholds, codeReason);

  // Mirrors the verdict hero's inclusion rule (`ride-factors.ts`): a marginal
  // hour still lists its fair-rated metrics (they are part of why it is only
  // marginal), but a poor/bad hour drops them so the real limiter is not
  // trailed by "Warm" and "Humid".
  const dropFairTier = hour.condition === 'poor' || hour.condition === 'bad';

  const metricReasons = [
    hour.alert ? { text: hour.alert, tier: 'bad' as const } : null,
    hour.icy ? ICY_REASON : null,
    hour.icy && effectiveCodeReason?.text === ICY_REASON.text ? null : effectiveCodeReason,
    windReason(hour.windSpeed, hour.windGust, tempUnit, thresholds),
    effectiveRainReason,
    heatIndexReason(
      getLimitingHeatIndex(
        {
          index: heatIndex(hour.temperature, hour.dewpoint),
          temp: hour.temperature,
          dewpoint: hour.dewpoint,
        },
        thresholds,
      ),
      (index) => formatTemperature(index, tempUnit, { withUnitLabel: true }),
    ),
    tempReason,
    hourDewReason(hour.dewpoint ?? null, tempUnit, thresholds),
    airQualityReason(hour.aqi ?? null, thresholds),
  ].filter((reason): reason is ConditionReason => reason != null);

  const filtered = metricReasons.filter((r) => !(dropFairTier && r.tier === 'fair'));

  // Worst first: order by severity so the true limiter is always named first.
  // Stable sort preserves metric priority for ties within a tier.
  const sorted = [...filtered].sort((a, b) => RANK[a.tier] - RANK[b.tier]);

  // When a limit is specified, cap to the top reasons (e.g. limit: 1 for
  // the compact hourly drawer); 0 or unset returns all reasons in severity order.
  const limit = options?.limit ?? 0;
  const limited = limit > 0 ? sorted.slice(0, limit) : sorted;
  const reasons = limited.map((r) => r.text);

  if (reasons.length === 0 && hour.condition !== 'good' && hour.condition !== 'fair') {
    reasons.push(HOUR_REASON_FALLBACK[hour.condition] ?? 'Nice out, kinda');
  }

  return reasons;
}
