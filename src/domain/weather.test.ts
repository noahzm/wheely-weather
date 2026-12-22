import { describe, expect, it } from 'vitest';
import { getBestDayInfo, getDayConditionReason } from '../utils/forecastHelpers';
import {
  getBestRideWindow,
  getDailyCondition,
  getMessage,
  getRainTiming,
  isThunderstorm,
} from './weather';
import { resolveThresholds } from './acclimatization';
import { THRESHOLDS } from './constants';
import { makeDay, makeHour, makeWeather } from '@/test-utils/weather';

describe('Thunderstorms', () => {
  it('identifies thunderstorms correctly', () => {
    expect(isThunderstorm(95)).toBe(true);
    expect(isThunderstorm(96)).toBe(true);
    expect(isThunderstorm(99)).toBe(true);
    expect(isThunderstorm(3)).toBe(false);
  });
});

describe('Rain Timing Logic', () => {
  it('returns "Clearing up by..." when rain is happening now but stops later', () => {
    const hourly = [makeHour({ hour: 10, rainChance: 50 }), makeHour({ hour: 11, rainChance: 10 })];
    expect(getRainTiming(hourly)).toBe('Clears by 11 AM');
  });

  it('handles midnight wraparound in rain timing', () => {
    const hourly = [makeHour({ hour: 23, rainChance: 50 }), makeHour({ hour: 0, rainChance: 10 })];
    expect(getRainTiming(hourly)).toBe('Clears by 12 AM');
  });

  it('says tomorrow when rain clears after midnight', () => {
    const hourly = [
      makeHour({ hour: 15, rainChance: 90 }),
      makeHour({ hour: 23, rainChance: 90 }),
      makeHour({ hour: 0, rainChance: 90 }),
      makeHour({ hour: 9, rainChance: 90 }),
      makeHour({ hour: 10, rainChance: 10 }),
    ];
    expect(getRainTiming(hourly)).toBe('Clears tomorrow 10 AM');
  });

  it('says tomorrow when rain starts or falls entirely after midnight', () => {
    const later = [
      makeHour({ hour: 20, rainChance: 0 }),
      makeHour({ hour: 6, rainChance: 0 }),
      makeHour({ hour: 7, rainChance: 60 }),
    ];
    expect(getRainTiming(later)).toBe('Rain after 7 AM tomorrow');
    const window = [...later, makeHour({ hour: 8, rainChance: 10 })];
    expect(getRainTiming(window)).toBe('Rain tomorrow 7 AM–8 AM');
  });

  it('handles rain spanning midnight', () => {
    const hourly = [
      makeHour({ hour: 23, rainChance: 10 }),
      makeHour({ hour: 0, rainChance: 50 }),
      makeHour({ hour: 1, rainChance: 10 }),
    ];
    expect(getRainTiming(hourly)).toBe('Rain 12 AM–1 AM');
  });

  it('returns "Rain after..." when rain starts later', () => {
    const hourly = [makeHour({ hour: 10, rainChance: 0 }), makeHour({ hour: 11, rainChance: 50 })];
    expect(getRainTiming(hourly)).toBe('Rain after 11 AM');
  });

  it('returns "Rain throughout" when it rains the entire window', () => {
    const hourly = [makeHour({ hour: 10, rainChance: 50 }), makeHour({ hour: 11, rainChance: 60 })];
    expect(getRainTiming(hourly)).toBe('Rain throughout');
  });

  it('calls it snow when every hour of it falls as snow', () => {
    const dry = makeHour({ hour: 10, temperature: 26, rainChance: 0 });
    const wet = makeHour({ hour: 11, temperature: 27, rainChance: 60 });
    expect(getRainTiming([dry, wet])).toBe('Snow after 11 AM');
    expect(getRainTiming([{ ...dry, rainChance: 70 }, wet])).toBe('Snow throughout');
    // A rain code at the same temperature is freezing rain, not snow.
    expect(getRainTiming([dry, { ...wet, weatherCode: 66 }])).toBe('Rain after 11 AM');
  });

  it('uses the first contiguous shower block instead of merging separated rain periods', () => {
    const hourly = [
      makeHour({ hour: 10, rainChance: 10 }),
      makeHour({ hour: 11, rainChance: 50 }),
      makeHour({ hour: 12, rainChance: 0 }),
      makeHour({ hour: 13, rainChance: 60 }),
      makeHour({ hour: 14, rainChance: 0 }),
    ];

    expect(getRainTiming(hourly)).toBe('Rain 11 AM–12 PM');
  });

  it('does not call rain throughout when the current shower ends before a later second round', () => {
    const hourly = [
      makeHour({ hour: 10, rainChance: 50 }),
      makeHour({ hour: 11, rainChance: 0 }),
      makeHour({ hour: 12, rainChance: 60 }),
    ];

    expect(getRainTiming(hourly)).toBe('Clears by 11 AM');
  });

  it('ignores trace-capped drizzle and rain beyond the 24-hour near-term window', () => {
    // 50% chance of 0.1 mm trace drizzle rates fair, so it must not trigger the rain sticker.
    const trace = [
      makeHour({ hour: 10, rainChance: 0, precipitation: 0 }),
      makeHour({ hour: 11, rainChance: 50, precipitation: 0.1 }),
      makeHour({ hour: 12, rainChance: 0, precipitation: 0 }),
    ];
    expect(getRainTiming(trace)).toBeNull();

    // Near-certain trace (>= 75%) or measurable light rain (>= 0.2 mm) still flags rain.
    const soakingDrizzle = [
      makeHour({ hour: 10, rainChance: 0, precipitation: 0 }),
      makeHour({ hour: 11, rainChance: 80, precipitation: 0.1 }),
      makeHour({ hour: 12, rainChance: 0, precipitation: 0 }),
    ];
    expect(getRainTiming(soakingDrizzle)).toBe('Rain 11 AM–12 PM');

    const lightRain = [
      makeHour({ hour: 10, rainChance: 0, precipitation: 0 }),
      makeHour({ hour: 11, rainChance: 50, precipitation: 0.5 }),
      makeHour({ hour: 12, rainChance: 0, precipitation: 0 }),
    ];
    expect(getRainTiming(lightRain)).toBe('Rain 11 AM–12 PM');

    // A shower 28 hours out (beyond the 24h sticker horizon) is ignored.
    const farRain = Array.from({ length: 36 }, (_, i) =>
      makeHour({ hour: (10 + i) % 24, rainChance: i === 28 ? 80 : 0 }),
    );
    expect(getRainTiming(farRain)).toBeNull();
  });
});

describe('Daily Forecast Logic', () => {
  it('marks thunderstorm days as bad even if other daily metrics look okay', () => {
    expect(getDailyCondition({ tempHigh: 65, wind: 8, rain: 20, code: 95 })).toBe('bad');
  });

  it('treats heavy rain codes as poor riding conditions even when rain percentage looks low', () => {
    expect(getDailyCondition({ tempHigh: 65, wind: 8, rain: 10, code: 65 })).toBe('poor');
  });

  it('downgrades snowy days so they are not presented as ideal ride days', () => {
    expect(getDailyCondition({ tempHigh: 34, wind: 8, rain: 20, code: 73 })).not.toBe('good');
  });

  it('downgrades a daily verdict when max dewpoint is oppressive', () => {
    expect(
      getDailyCondition({
        tempHigh: 65,
        wind: 8,
        rain: 10,
        code: 1,
        dewpoint: 79,
      }),
    ).toBe('bad');
  });

  it('does not change daily verdict when dewpoint is omitted', () => {
    expect(getDailyCondition({ tempHigh: 65, wind: 8, rain: 10, code: 1 })).toBe('good');
  });

  it('rates temperature on the worst air temperature across daylight hours', () => {
    // Mild afternoon high but a genuinely cold daytime low should pull it down.
    expect(
      getDailyCondition({
        tempLow: 34,
        tempHigh: 65,
        wind: 8,
        rain: 10,
        code: 1,
      }),
    ).toBe('marginal');
  });

  it('downgrades a daily verdict when gusts are strong even if sustained wind is calm', () => {
    expect(
      getDailyCondition({
        tempHigh: 65,
        wind: 8,
        gust: 36,
        rain: 10,
        code: 1,
      }),
    ).toBe('poor');
  });

  it('treats freezing fog as bad because of road ice', () => {
    expect(getDailyCondition({ tempHigh: 40, wind: 5, rain: 0, code: 48 })).toBe('bad');
  });
});

describe('Weekly Forecast Logic', () => {
  it('prefers the calmer and drier good day over the hotter one', () => {
    const daily = [
      makeDay({
        date: new Date('2026-04-19T12:00:00'),
        condition: 'good',
        high: 82,
        low: 63,
        windSpeed: 14,
        rainChance: 20,
      }),
      makeDay({
        date: new Date('2026-04-20T12:00:00'),
        condition: 'good',
        high: 72,
        low: 56,
        windSpeed: 6,
        rainChance: 5,
      }),
    ];

    expect(getBestDayInfo(daily).index).toBe(1);
  });

  it('explains when a day looks nice but rates badly because of wind', () => {
    expect(
      getDayConditionReason(
        makeDay({
          condition: 'bad',
          weatherCode: 1,
          high: 72,
          low: 58,
          windSpeed: 32,
          rainChance: 5,
        }),
      ),
    ).toBe('Dangerous wind (32 mph)');
  });

  it('explains bad daily ratings caused by dangerous heat', () => {
    expect(
      getDayConditionReason(
        makeDay({
          condition: 'bad',
          weatherCode: 1,
          high: 97,
          low: 78,
          windSpeed: 5,
          rainChance: 5,
          dewpoint: 62,
        }),
      ),
    ).toBe('Dangerous heat (97°)');
  });

  it('explains bad daily ratings caused by oppressive humidity', () => {
    expect(
      getDayConditionReason(
        makeDay({
          condition: 'bad',
          weatherCode: 1,
          high: 82,
          low: 72,
          windSpeed: 5,
          rainChance: 5,
          dewpoint: 79,
        }),
      ),
    ).toBe('Oppressive humidity (dew 79°)');
  });

  it('surfaces a positive daily reason for strong ride days', () => {
    expect(
      getDayConditionReason(
        makeDay({
          condition: 'good',
          weatherCode: 1,
          high: 72,
          low: 56,
          windSpeed: 6,
          rainChance: 5,
        }),
      ),
    ).toBe('Low wind and dry');
  });
});

describe('Hourly Message Logic', () => {
  // Flattens the structured verdict for substring assertions.
  const spoken = (message: ReturnType<typeof getMessage>) =>
    [message.lead, ...message.issues, message.timing ?? ''].join(' ');

  it('uses a natural weather phrase in the good-ride summary', () => {
    const weather = makeWeather({
      hasThunderstorms: false,
      temperature: 68,
      feelsLike: 68,
      windSpeed: 6,
      rainChance: 0,
      dewpoint: 50,
      aqi: 20,
      condition: 'Clear skies',
      hourly: [makeHour({ hour: 10, condition: 'good' })],
      daily: [],
    });

    const message = getMessage(weather, 'yes');
    expect(message.lead).toBe('68°F, clear skies, and the wind can’t be bothered.');
    expect(message.issues).toEqual([]);
    expect(message.timing).toBeNull();

    // The wind clause follows the wind rating instead of always claiming calm.
    expect(getMessage({ ...weather, windSpeed: 12 }, 'yes').lead).toBe(
      '68°F, clear skies, and breezy.',
    );
    expect(getMessage({ ...weather, windSpeed: 18 }, 'yes').lead).toBe(
      '68°F, clear skies, and windy.',
    );
    expect(getMessage({ ...weather, windSpeed: 6, windGust: 24 }, 'yes').lead).toBe(
      '68°F, clear skies, and breezy.',
    );
  });

  it('mentions when conditions become fair later even if they never reach fully good', () => {
    const weather = makeWeather({
      hasThunderstorms: false,
      temperature: 33,
      windSpeed: 6,
      rainChance: 10,
      dewpoint: 50,
      aqi: 20,
      hourly: [
        makeHour({ hour: 10, condition: 'bad' }),
        makeHour({ hour: 11, condition: 'fair' }),
        makeHour({ hour: 12, condition: 'fair' }),
      ],
      daily: [],
    });

    expect(getMessage(weather, 'no').timing).toBe('Clears by 11 AM');
  });

  it('does not call mild weather too hot when the real issue is wind', () => {
    const weather = makeWeather({
      hasThunderstorms: false,
      temperature: 70,
      windSpeed: 26, // poor sustained
      rainChance: 10,
      dewpoint: 50,
      aqi: 20,
      hourly: [makeHour({ hour: 10, condition: 'bad' })],
      daily: [],
    });

    const message = getMessage(weather, 'no');

    expect(spoken(message)).toContain('Very windy (26 mph)');
    expect(spoken(message)).not.toContain('Hot (70°F)');
  });

  it('lists each issue as its own chip label with an issues lead', () => {
    const weather = makeWeather({
      hasThunderstorms: false,
      temperature: 48,
      windSpeed: 13,
      rainChance: 35,
      dewpoint: 50,
      aqi: 20,
      hourly: [makeHour({ hour: 10, condition: 'fair' })],
      daily: [],
    });

    const message = getMessage(weather, 'maybe');
    expect(message.lead).toBe('Rideable, but:');
    // 48°F rates `fair` (the 40-50 band), so it is phrased "Cool". The hero used
    // to collapse fair->marginal and overstate it as "Chilly" while the hourly
    // drawer said "Cool" for the same rating; both now share `issuePhraseTier`.
    expect(message.issues).toEqual(['Rain possible (35%)', 'Cool (48°F)', 'Breezy (13 mph)']);
  });

  it('names only the three worst issues when a day stacks up many of them', () => {
    const weather = makeWeather({
      hasThunderstorms: false,
      temperature: 48,
      windSpeed: 13,
      rainChance: 35,
      dewpoint: 62,
      aqi: 80,
      hourly: [makeHour({ hour: 10, condition: 'fair' })],
      daily: [],
    });

    // Cool, breezy, rain possible, humid, moderate AQI: five issues, three named.
    // The rest stay in the Right now card and the hourly chart.
    expect(getMessage(weather, 'maybe').issues).toHaveLength(3);
  });

  it('names the issue that set the rating first', () => {
    // Warm, breezy and a possible shower are fair; the dew point is marginal.
    const weather = makeWeather({
      hasThunderstorms: false,
      temperature: 80,
      windSpeed: 12,
      rainChance: 31,
      dewpoint: 70,
      aqi: 54,
      hourly: [makeHour({ hour: 10, condition: 'marginal' })],
      daily: [],
    });
    const { issues } = getMessage(weather, 'maybe');
    // Rain leads the equally rated issues.
    expect(issues).toEqual(['Muggy (dew 70°F)', 'Rain possible (31%)', 'Warm (80°F)']);
  });

  it('phrases a single rain issue naturally', () => {
    const weather = makeWeather({
      hasThunderstorms: false,
      temperature: 60,
      windSpeed: 5,
      rainChance: 32,
      dewpoint: 50,
      aqi: 20,
      hourly: [makeHour({ hour: 10, condition: 'fair' })],
      daily: [],
    });

    expect(getMessage(weather, 'maybe').issues).toEqual(['Rain possible (32%)']);
  });

  it('rounds rain chance in rider-facing copy', () => {
    const weather = makeWeather({
      hasThunderstorms: false,
      temperature: 60,
      windSpeed: 5,
      rainChance: 32 + 1e-14,
      dewpoint: 50,
      aqi: 20,
      hourly: [makeHour({ hour: 10, condition: 'fair' })],
      daily: [],
    });

    expect(getMessage(weather, 'maybe').issues).toEqual(['Rain possible (32%)']);
  });

  it('names heavy rain codes when rain percentage alone looks low', () => {
    const weather = makeWeather({
      hasThunderstorms: false,
      temperature: 60,
      windSpeed: 5,
      rainChance: 10,
      dewpoint: 50,
      aqi: 20,
      weatherCode: 65,
      hourly: [makeHour({ hour: 10, condition: 'poor' })],
      daily: [],
    });

    expect(spoken(getMessage(weather, 'no'))).toContain('heavy rain');
  });

  it('names snow codes when raw metrics do not explain the downgrade', () => {
    const weather = makeWeather({
      hasThunderstorms: false,
      temperature: 60,
      windSpeed: 5,
      rainChance: 10,
      dewpoint: 50,
      aqi: 20,
      weatherCode: 71,
      hourly: [makeHour({ hour: 10, condition: 'marginal' })],
      daily: [],
    });

    expect(spoken(getMessage(weather, 'maybe'))).toContain('snow');
  });

  it('calls precipitation snow when it falls as snow, and names it once', () => {
    const snowy = makeWeather({
      temperature: 28,
      windSpeed: 5,
      rainChance: 70,
      dewpoint: 24,
      weatherCode: 71,
      hourly: [makeHour({ hour: 10, condition: 'poor' })],
      daily: [],
    });
    const issues = getMessage(snowy, 'no').issues;
    expect(issues).toContain('Snow very likely (70%)');
    expect(issues.join(' ')).not.toMatch(/\brain\b|light snow/i);
  });

  it('names the heat index when it, not heat or humidity alone, makes it a no-go', () => {
    const gulfRider = resolveThresholds(
      { warmTemp: 95, warmDewpoint: 76, coolTemp: 60 },
      THRESHOLDS,
      'high',
    );
    const muggy = makeWeather({ temperature: 94, dewpoint: 74, daily: [] });
    expect(getMessage(muggy, 'no', gulfRider).issues).toEqual(['Dangerous heat index (105°F)']);
    // A standard rider's bands already call it out, so the heat index isn't repeated.
    const standard = getMessage(makeWeather({ temperature: 92, dewpoint: 76, daily: [] }), 'no');
    expect(standard.issues).toEqual(['Very hot (92°F)', 'Very humid (dew 76°F)']);
  });

  it('names snow falling above freezing as wet snow', () => {
    const slushy = makeWeather({
      temperature: 35,
      windSpeed: 5,
      rainChance: 70,
      dewpoint: 33,
      weatherCode: 73,
      hourly: [makeHour({ hour: 10, condition: 'bad' })],
      daily: [],
    });
    expect(getMessage(slushy, 'no').issues[0]).toBe('Wet snow (35°F, 70%)');
  });

  it('names fog codes when raw metrics do not explain the downgrade', () => {
    const weather = makeWeather({
      hasThunderstorms: false,
      temperature: 60,
      windSpeed: 5,
      rainChance: 10,
      dewpoint: 50,
      aqi: 20,
      weatherCode: 45,
      hourly: [makeHour({ hour: 10, condition: 'fair' })],
      daily: [],
    });

    expect(spoken(getMessage(weather, 'maybe'))).toContain('fog');
  });

  it('describes gusts when they are the worse wind factor', () => {
    const weather = makeWeather({
      hasThunderstorms: false,
      temperature: 60,
      windSpeed: 8, // good sustained
      windGust: 36, // poor gusts
      rainChance: 0,
      dewpoint: 50,
      aqi: 20,
      hourly: [makeHour({ hour: 10, condition: 'poor' })],
      daily: [],
    });

    expect(spoken(getMessage(weather, 'no'))).toContain('Strong gusts (36 mph)');
  });
});

describe('Best Ride Window', () => {
  it("returns 'Best now' when the current hour is good", () => {
    const hourly = [makeHour({ hour: 10, condition: 'good' })];
    expect(getBestRideWindow(hourly)).toBe('Best now');
  });

  it("returns 'Improves around X' when a later fair-or-better window exists", () => {
    const hourly = [
      makeHour({ hour: 10, condition: 'bad' }),
      makeHour({ hour: 11, condition: 'bad' }),
      makeHour({ hour: 12, condition: 'fair' }),
    ];
    expect(getBestRideWindow(hourly)).toBe('Improves around 12 PM');
  });

  it("returns 'No clear window' when conditions never improve", () => {
    const hourly = [
      makeHour({ hour: 10, condition: 'bad' }),
      makeHour({ hour: 11, condition: 'poor' }),
      makeHour({ hour: 12, condition: 'bad' }),
    ];
    expect(getBestRideWindow(hourly)).toBe('No clear window in the next 24 hours');
  });

  it('handles empty hourly', () => {
    expect(getBestRideWindow([])).toBeNull();
  });

  it('prefers good over fair when current is fair', () => {
    const hourly = [
      makeHour({ hour: 10, condition: 'fair' }),
      makeHour({ hour: 11, condition: 'fair' }),
      makeHour({ hour: 12, condition: 'good' }),
    ];
    expect(getBestRideWindow(hourly)).toBe('Improves around 12 PM');
  });
});
