import { HEAT_INDEX_HAZARD, RAIN_AMOUNT_MM, THRESHOLDS, type Thresholds } from './constants';
import { heatIndex } from './heat-index';
import { evaluateRain, RANK } from './scoring';
import { getSky, isSnowy, type Sky } from './weather-codes';

import type { RideStatus, Weather } from '@/types/weather';

/** The conditions a sky is painted from, besides the weather code. */
export type SkyWeather = Pick<Weather, 'temperature' | 'dewpoint' | 'heatIndex'> &
  Partial<Pick<Weather, 'rainChance' | 'precipitation'>>;

/** A verdict's sky when its weather code names none. */
const SKY_BY_STATUS: Readonly<Record<RideStatus, Sky>> = {
  yes: 'clear',
  maybe: 'partly',
  no: 'rain',
};

/** The wet sky for an hour the app rates marginal or worse for rain; null when it doesn't. */
function likelyRainSky(
  code: number | null | undefined,
  { temperature, rainChance, precipitation }: SkyWeather,
  thresholds: Thresholds,
): Sky | null {
  if (rainChance == null) return null;
  const rating = evaluateRain(rainChance, precipitation, thresholds);
  if (RANK[rating] > RANK.marginal) return null;
  if (isSnowy(temperature, code)) return 'snow';
  return precipitation != null && precipitation < RAIN_AMOUNT_MM.LIGHT ? 'drizzle' : 'rain';
}

/**
 * The sky painted behind a verdict, on the home screen and the widget: the
 * weather it rates (the code its subtitle describes), falling back to the
 * verdict itself without one. Waiting ("Ride later") keeps the plain page.
 */
export function getVerdictSky(
  status: RideStatus,
  waiting: boolean,
  weatherCode: number | null | undefined,
  weather?: SkyWeather,
  thresholds: Thresholds = THRESHOLDS,
): Sky | null {
  if (waiting) return null;
  const sky = getSky(weatherCode);
  // Heat changes the dry sky's atmosphere; it must never erase rain, fog or storms.
  const hot =
    weather != null &&
    (weather.temperature >= thresholds.TEMPERATURE.MARGINAL_MAX ||
      (weather.heatIndex ?? heatIndex(weather.temperature, weather.dewpoint) ?? 0) >=
        HEAT_INDEX_HAZARD.WARNING);
  if (hot && (sky == null || sky === 'clear' || sky === 'partly')) return 'heat';
  // The live code can say cloudy in an hour rated marginal for rain. The scene sides
  // with the rating, or that hour would look drier than a better one later on.
  const dry = sky == null || sky === 'clear' || sky === 'partly' || sky === 'overcast';
  const wet = dry && weather ? likelyRainSky(weatherCode, weather, thresholds) : null;
  return wet ?? sky ?? SKY_BY_STATUS[status];
}
