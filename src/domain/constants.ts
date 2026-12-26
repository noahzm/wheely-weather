import type { Condition } from '@/types/weather';

// Thresholds reproduce the cycling-weather reference's zone tables, mapped
// zone->condition: ideal->good, good->fair, caution->marginal, hard->poor,
// avoid->bad. The verdict rates raw air temperature (dew point carries humidity
// separately) rather than feels-like, which would double-count humidity.
export const THRESHOLDS = {
  // Air temperature, °F. Asymmetric by design. The hot side runs the full ladder
  // — 75->82 fair, 82->90 caution (marginal), 90->95 hard (poor), 95+ avoid —
  // because sustained effort in heat degrades a ride well before it becomes
  // dangerous. The cold side keeps the reference table's gap: it has no "hard"
  // (poor) zone, 32->40 caution jumping straight to <32 avoid, which is why
  // POOR_MIN==BAD_MIN==32 collapse and the comfort-band rater skips that zone.
  TEMPERATURE: {
    BAD_MIN: 32,
    BAD_MAX: 95,
    POOR_MIN: 32,
    POOR_MAX: 90,
    MARGINAL_MIN: 40,
    MARGINAL_MAX: 82,
    FAIR_MIN: 50,
    // Most riders call the low 70s ideal, not merely fair; the reference's 68
    // docked stars from ordinary shirt-sleeve days.
    FAIR_MAX: 75,
  },
  // Sustained wind. Each hour is rated on the worse of WIND_SPEED and WIND_GUST.
  WIND_SPEED: {
    BAD: 30,
    POOR: 25,
    MARGINAL: 15,
    FAIR: 10,
  },
  // Gusts are what actually destabilize a rider, so they carry their own (higher)
  // thresholds and a calm-but-gusty hour is still flagged. The reference has no
  // gust table (it folds gusts into "30+ or gusting"); this scale is an app
  // safety enhancement consistent with the sustained-wind bands above.
  WIND_GUST: {
    BAD: 40,
    POOR: 35,
    MARGINAL: 28,
    FAIR: 22,
  },
  // Probability of precipitation (%). The reference rates precipitation
  // intensity/surface (handled via weather codes), not probability, so these
  // bands are app-specific rather than adopted from the reference.
  RAIN_CHANCE: {
    BAD: 75,
    POOR: 65,
    MARGINAL: 40,
    FAIR: 20,
  },
  // US EPA AQI, 0–500.
  AQI: {
    BAD: 200,
    POOR: 150,
    MARGINAL: 100,
    FAIR: 50,
  },
  // Dew point, °F. The honest read on stickiness; rated independently of temp.
  // POOR/BAD sit above the merely-oppressive zone (72–75): poor and bad both
  // gate the verdict to "no", and a fixed BAD of 75 clamped the acclimatization
  // ceiling so low that humid-climate riders got rest-day verdicts all summer
  // from dewpoint alone. 78+ is a genuine heat-index hazard at any warm temp.
  DEWPOINT: {
    BAD: 78,
    POOR: 74,
    MARGINAL: 66,
    FAIR: 58,
  },
  // UV index, 0–11+.
  UV_INDEX: {
    BAD: 10,
    POOR: 7,
    MARGINAL: 5,
    FAIR: 2,
  },
  // The rating for cold rain between COLD_RAIN_HAZARD.SEVERE_TEMP and MAX_TEMP.
  // Cold-acclimatized riders get `marginal` (see applyAcclimatization): 40–45°F
  // drizzle is an ordinary winter commute in the Pacific Northwest. At or below
  // SEVERE_TEMP it stays `bad` for everyone.
  COLD_RAIN: {
    MILD: 'poor' as Condition,
  },
};

export type Thresholds = typeof THRESHOLDS;

// Expected precipitation per hour (mm), from the forecast model. Chance alone
// can't tell a passing sprinkle from a soaking: a high chance of a trace amount
// is capped so it can't make a rest day on its own. Below TRACE the most it
// can rate is "fair" ("marginal" once the chance reaches RAIN_CHANCE.BAD, so
// near-certain drizzle isn't a clear go); below LIGHT (light rain is under
// 2.5 mm/h) "marginal".
// Unknown amounts fall back to chance alone.
export const RAIN_AMOUNT_MM = {
  TRACE: 0.2,
  LIGHT: 1,
};

// Thresholds for combined cold + rain hazard (hypothermia risk on a bike).
export const COLD_RAIN_HAZARD = {
  MAX_TEMP: 45,
  SEVERE_TEMP: 40,
  // 30% turned most cool, showery days into rest days; 40% keeps the hazard
  // rule for rain that is more likely than not to be a factor.
  MIN_RAIN_CHANCE: 40,
};

// Heat index (°F), from air temperature and dew point (heat-index.ts). The
// heat and dew point ratings each judge one side; this catches the two
// together, which the worse of the two misses once a humid-climate rider's
// bands shift up (94°F with a 74°F dew point rated "maybe" at a 105°F heat
// index). Fixed for every rider, like the other hazards.
export const HEAT_INDEX_HAZARD = {
  // NWS "danger": heat exhaustion likely, heat stroke possible with activity.
  POOR: 103,
  // The heat alert's warning, inside NWS "extreme caution" (90–103): heat
  // exhaustion possible on a hard ride. Only the alert uses it.
  WARNING: 96,
};

// Providers' precipitation chances count rain and snow alike. Below this, a
// chance without a rain code is taken as snow (isSnowy): it's called snow, and
// left to the weather codes to rate rather than the cold-rain hazard.
export const SNOW_BELOW_TEMP = 32;

// UV levels where the kit adds sun protection (WHO: protect from UV 3).
export const UV_GEAR = {
  SUNSCREEN: 3,
  SUNGLASSES: 8,
};

// Thresholds for post-rain wet road spray detection.
export const WET_ROADS_THRESHOLD = {
  RECENT_RAIN_CHANCE: 30,
  // Only rain this many hours before the ride counts: roads dry, and without a
  // limit last night's shower put a splash jacket in the kit for tomorrow afternoon.
  RECENT_HOURS: 6,
};

export const ROAD_ICE = {
  // How long a wet road can wait for the freeze. Longer than the spray lookback
  // above, since roads dry slowly in the cold.
  FREEZES_WITHIN_HOURS: 12,
  // Once frozen, ice stays until it thaws, or this long after the rain, by when
  // most roads have been treated or worn clear.
  LASTS_HOURS: 48,
};

// Labels map 1:1 to the rating's real meaning. "Fair" remains distinct from
// "Good" in metric details even though both are comfortably rideable overall.
export const CONDITION_DISPLAY: Record<Condition, string> = {
  good: 'Good',
  fair: 'Fair',
  marginal: 'Iffy',
  poor: 'Poor',
  bad: 'Bad',
};
