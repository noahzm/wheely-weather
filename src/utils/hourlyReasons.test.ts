import { describe, expect, it } from 'vitest';
import { resolveThresholds } from '../domain/acclimatization';
import { THRESHOLDS } from '../domain/constants';
import { makeHour } from '@/test-utils/weather';
import type { HourlyWeather } from '@/types/weather';
import { getHourConditionReasons } from './hourlyReasons';

const hour = (overrides: Partial<HourlyWeather> = {}) =>
  makeHour({
    hour: 10,
    condition: 'fair',
    temperature: 65,
    feelsLike: 65,
    windSpeed: 6,
    windGust: null,
    rainChance: 5,
    weatherCode: 1,
    dewpoint: 50,
    ...overrides,
  });

describe('getHourConditionReasons', () => {
  it('returns an empty list for good hours without hazardous weather codes', () => {
    expect(getHourConditionReasons(hour({ condition: 'good' }))).toEqual([]);
  });

  it('names the heat index for a muggy hour an acclimatized rider’s bands rate maybe', () => {
    const gulfRider = resolveThresholds(
      { warmTemp: 95, warmDewpoint: 76, coolTemp: 60 },
      THRESHOLDS,
      'high',
    );
    const muggy = hour({ condition: 'poor', temperature: 94, dewpoint: 74 });
    expect(getHourConditionReasons(muggy, 'fahrenheit', gulfRider, { limit: 1 })).toEqual([
      'Dangerous heat index (105°F)',
    ]);
  });

  it('leads with ice on the road for freezing fog or rain', () => {
    const icy = hour({ condition: 'bad', temperature: 30, weatherCode: 48 });
    expect(getHourConditionReasons(icy, 'fahrenheit', THRESHOLDS, { limit: 1 })).toEqual([
      'Icy roads',
    ]);
  });

  it('calls a precipitation chance below freezing snow', () => {
    const reasons = getHourConditionReasons(
      hour({ condition: 'bad', temperature: 25, rainChance: 50 }),
    );
    expect(reasons).toContain('Chance of snow (50%)');
  });

  it('rates a snow reason at the tier its code rates', () => {
    // Light snow is only marginal, so the poor-rated wind is what leads.
    expect(
      getHourConditionReasons(hour({ condition: 'poor', weatherCode: 71, windSpeed: 27 })),
    ).toEqual(['Very windy (27 mph)', 'Wintry roads']);
  });

  it('excludes good metrics (like 6 mph wind or 50° dew) and returns tier reasons for fair metrics', () => {
    expect(getHourConditionReasons(hour({ condition: 'fair', windSpeed: 12 }))).toEqual([
      'Breezy (12 mph)',
    ]);
    expect(getHourConditionReasons(hour({ condition: 'fair', rainChance: 25 }))).toEqual([
      'Rain possible (25%)',
    ]);
    expect(getHourConditionReasons(hour({ condition: 'fair', temperature: 78 }))).toEqual([
      'Warm (78°F)',
    ]);
  });

  // Regression: the reason borrowed the gust's severity but printed the
  // sustained speed, yielding "Very windy (8 mph)" for a calm-but-gusty hour.
  it('names gusts, with the gust speed, when gusts set the rating', () => {
    expect(getHourConditionReasons(hour({ windSpeed: 8, windGust: 42 }))).toEqual([
      'Dangerous gusts (42 mph)',
    ]);
  });

  it('still names sustained wind when gusts are not the limiter', () => {
    expect(getHourConditionReasons(hour({ windSpeed: 24, windGust: 26 }))).toEqual([
      'Windy (24 mph)',
    ]);
  });

  // Temperature reasons rate and label air temperature only: feels-like is a
  // provider-specific derived value whose signal is already carried by the wind
  // and dewpoint metrics.
  it('labels a temperature reason with the air temperature', () => {
    expect(getHourConditionReasons(hour({ temperature: 48, feelsLike: 30 }))).toEqual([
      'Cool (48°F)',
    ]);
    expect(getHourConditionReasons(hour({ temperature: 78, feelsLike: 95 }))).toEqual([
      'Warm (78°F)',
    ]);
  });

  it('rates the temperate middle on air temperature, ignoring feels-like', () => {
    expect(getHourConditionReasons(hour({ temperature: 65, feelsLike: 95 }))).toEqual([]);
  });

  // Regression: an hour rated poor purely by the cold+rain hypothermia hazard
  // reported only "Cool" and "Rain possible", never naming the actual hazard.
  // The temperature is embedded in the hazard phrase ("Cold rain risk (44°F, 35%)"),
  // so a standalone temperature reason is omitted to prevent redundant clauses.
  it('names the cold-rain hazard in place of the plain rain reason and omits redundant temperature', () => {
    expect(
      getHourConditionReasons(hour({ temperature: 44, feelsLike: 44, rainChance: 45 })),
    ).toEqual(['Cold rain risk (44°F, 45%)']);
  });

  it('names light rain when a small amount, not the chance, set the rating', () => {
    expect(getHourConditionReasons(hour({ rainChance: 70, precipitation: 0.1 }))).toEqual([
      'Sprinkles possible (70%)',
    ]);
    expect(getHourConditionReasons(hour({ rainChance: 70, precipitation: 0.6 }))).toEqual([
      'Light rain likely (70%)',
    ]);
    expect(getHourConditionReasons(hour({ rainChance: 70, precipitation: 3 }))).toEqual([
      'Rain very likely (70%)',
    ]);
    // The same amounts falling as snow: flurries and light snow.
    const snowHour = { weatherCode: 71, condition: 'marginal' as const };
    expect(
      getHourConditionReasons(hour({ ...snowHour, rainChance: 70, precipitation: 0.1 })),
    ).toEqual(['Wintry roads', 'Flurries possible (70%)']);
    expect(
      getHourConditionReasons(hour({ ...snowHour, rainChance: 70, precipitation: 0.6 })),
    ).toEqual(['Wintry roads', 'Light snow likely (70%)']);
  });

  it('names air quality when it set the hour rating', () => {
    expect(getHourConditionReasons(hour({ condition: 'poor', aqi: 160 }))).toEqual([
      'Unhealthy air (AQI 160)',
    ]);
  });

  it('falls back to a tier phrase when no metric explains a non-good rating', () => {
    // AQI and other non-hourly metrics can set the rating with every hourly
    // metric reading fine; the drawer must not render empty.
    expect(getHourConditionReasons(hour({ condition: 'poor' }))).toEqual(['Tough riding']);
    expect(getHourConditionReasons(hour({ condition: 'good' }))).toEqual([]);
  });

  it('returns all matching metric reasons sorted worst-first, or top N with limit', () => {
    // Dangerous heat is bad (worst), while dewpoint is also bad, rain is poor and wind is marginal.
    // By default, all matching reasons are returned in severity order.
    expect(
      getHourConditionReasons(
        hour({ condition: 'bad', windSpeed: 24, rainChance: 65, temperature: 97, dewpoint: 79 }),
      ),
    ).toEqual([
      'Dangerous heat (97°F)',
      'Oppressive humidity (dew 79°F)',
      'Windy (24 mph)',
      'Rain likely (65%)',
    ]);

    // With limit: 1, primary limiter is returned.
    expect(
      getHourConditionReasons(
        hour({ condition: 'bad', windSpeed: 24, rainChance: 65, temperature: 97, dewpoint: 79 }),
        'fahrenheit',
        THRESHOLDS,
        { limit: 1 },
      ),
    ).toEqual(['Dangerous heat (97°F)']);

    // With limit: 2, top 2 are returned.
    expect(
      getHourConditionReasons(
        hour({ condition: 'bad', windSpeed: 24, rainChance: 65, temperature: 97, dewpoint: 79 }),
        'fahrenheit',
        THRESHOLDS,
        { limit: 2 },
      ),
    ).toEqual(['Dangerous heat (97°F)', 'Oppressive humidity (dew 79°F)']);
  });

  it('includes heat and humidity reasons together', () => {
    expect(
      getHourConditionReasons(hour({ condition: 'poor', temperature: 94, dewpoint: 69 })),
    ).toEqual(['Very hot (94°F)', 'Muggy (dew 69°F)']);
  });

  it('includes hazardous weather code reasons plus limiting metric reasons', () => {
    expect(
      getHourConditionReasons(
        hour({ condition: 'marginal', weatherCode: 95, windSpeed: 16, rainChance: 35 }),
      ),
    ).toEqual(['Storm risk', 'Windy (16 mph)', 'Rain possible (35%)']);

    expect(
      getHourConditionReasons(
        hour({ condition: 'marginal', weatherCode: 95, windSpeed: 16, rainChance: 35 }),
        'fahrenheit',
        THRESHOLDS,
        { limit: 1 },
      ),
    ).toEqual(['Storm risk']);

    expect(
      getHourConditionReasons(
        hour({ condition: 'marginal', weatherCode: 95, windSpeed: 16, rainChance: 35 }),
        'fahrenheit',
        THRESHOLDS,
        { limit: 2 },
      ),
    ).toEqual(['Storm risk', 'Windy (16 mph)']);
  });

  it('still names lower-tier metrics in an hour dragged bad by a single metric, sorted by severity', () => {
    // Dew 79 makes the hour bad; 94° heat is only poor-tier. Both are returned with bad-tier first.
    expect(
      getHourConditionReasons(hour({ condition: 'bad', temperature: 94, dewpoint: 79 })),
    ).toEqual(['Oppressive humidity (dew 79°F)', 'Very hot (94°F)']);

    // With limit: 1, only the bad-tier primary limiter is returned.
    expect(
      getHourConditionReasons(
        hour({ condition: 'bad', temperature: 94, dewpoint: 79 }),
        'fahrenheit',
        THRESHOLDS,
        { limit: 1 },
      ),
    ).toEqual(['Oppressive humidity (dew 79°F)']);
  });

  it('does not add fallback reasons when hazardous weather is the only specific reason', () => {
    expect(getHourConditionReasons(hour({ condition: 'bad', weatherCode: 65 }))).toEqual([
      'Heavy rain risk',
    ]);
  });

  it('deduplicates generic heavy rain risk when specific cold rain or severe rain is already present', () => {
    // When freezing rain hazard is present, generic heavy rain code is suppressed
    expect(
      getHourConditionReasons(
        hour({ condition: 'bad', temperature: 35, rainChance: 80, weatherCode: 65 }),
      ),
    ).toEqual(['Near-freezing rain (35°F, 80%)']);

    // When rain expected (80%) is present, generic heavy rain code is suppressed
    expect(
      getHourConditionReasons(
        hour({ condition: 'bad', temperature: 72, rainChance: 80, weatherCode: 65 }),
      ),
    ).toEqual(['Rain expected (80%)']);

    // When rain chance is marginal (45%), the heavy rain code (poor) outranks and replaces it
    expect(
      getHourConditionReasons(
        hour({ condition: 'poor', temperature: 72, rainChance: 45, weatherCode: 65 }),
      ),
    ).toEqual(['Heavy rain risk']);
  });
});
