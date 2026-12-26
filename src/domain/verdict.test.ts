import { describe, expect, it } from 'vitest';

import { resolveThresholds } from './acclimatization';
import { THRESHOLDS } from './constants';
import { getDailyCondition, getOverallStatus } from './scoring';
import { STATUS_MESSAGES } from './copy';
import {
  getCustomKitTitle,
  getHourScene,
  getNextGoodRide,
  getRideKitTitle,
  getRideVerdict,
  getRideVerdictLabel,
  getVerdictDetail,
  type RideVerdict,
} from './verdict';

import type { Condition, DailyWeather, HourlyWeather, Weather } from '@/types/weather';

function hour(h: number, condition: Condition = 'good'): HourlyWeather {
  return {
    hour: h,
    temperature: 65,
    feelsLike: 65,
    windSpeed: 5,
    windGust: null,
    rainChance: 0,
    dewpoint: 50,
    weatherCode: 1,
    condition,
  };
}

type Window = NonNullable<DailyWeather['rideWindow']>;

function day(overrides: Partial<DailyWeather> = {}, window: Window | null = null): DailyWeather {
  return {
    date: '2026-09-23',
    high: 70,
    low: 55,
    windSpeed: 5,
    windGust: null,
    rainChance: 0,
    dewpoint: 50,
    weatherCode: 1,
    condition: 'good',
    ...(window ? { rideWindow: window } : { rideWindowUnavailable: true }),
    ...overrides,
  };
}

const window = (startHour: number, endHour: number, tempLow = 64, tempHigh = 68): Window => ({
  startHour,
  endHour,
  tempLow,
  tempHigh,
});

describe('heat index in the rated window', () => {
  const gulfRider = resolveThresholds(
    { warmTemp: 95, warmDewpoint: 76, coolTemp: 60 },
    THRESHOLDS,
    'high',
  );
  // A 9 AM–noon window: muggy at 9 (88°F, dew 76°F), hot by noon (94°F),
  // never both at once, so its hourly heat index peaks at 99°F.
  const muggyMorning = (heatIndexMax?: number): Weather => ({
    temperature: 88,
    feelsLike: 88,
    windSpeed: 5,
    windGust: null,
    rainChance: 0,
    weatherCode: 1,
    hasThunderstorms: false,
    condition: 'Clear skies',
    dewpoint: 70,
    aqi: null,
    hourly: [hour(9)],
    pastHourly: [],
    daily: [day({ dewpoint: 76, heatIndexMax }, window(9, 12, 88, 94))],
  });

  it('rates the window’s hourly peak, not its hottest hour with its muggiest', () => {
    expect(getRideVerdict(muggyMorning(99), gulfRider).status).toBe('maybe');
  });

  it('pairs them when an older cache lacks the peak', () => {
    expect(getRideVerdict(muggyMorning(), gulfRider).status).toBe('no');
  });
});

/** Right now: 8 AM, pouring rain. */
function rainyMorning(daily: DailyWeather[]): Weather {
  return {
    temperature: 58,
    feelsLike: 58,
    windSpeed: 5,
    windGust: null,
    rainChance: 95,
    weatherCode: 63,
    hasThunderstorms: false,
    condition: 'Rain',
    dewpoint: 52,
    aqi: 30,
    hourly: [hour(8, 'bad'), hour(9, 'bad'), hour(10, 'fair')],
    pastHourly: [],
    daily,
  };
}

describe('getRideVerdict', () => {
  it('rates a dry afternoon, not the wet morning, and says when', () => {
    const weather = rainyMorning([day({}, window(14, 17)), day({}, window(9, 12))]);
    expect(getOverallStatus(weather, THRESHOLDS)).toBe('no');

    const verdict = getRideVerdict(weather, THRESHOLDS);
    expect(verdict.status).toBe('yes');
    expect(verdict.when).toBe('wait');
    expect(verdict.message.timing).toBe('Until 5 PM');
    // The icon shows the rain outside, not the dry window.
    expect(verdict.weatherCode).toBe(63);
    expect(verdict.rated.weatherCode).toBe(1);
  });

  it('says to wait, and why, when it’s a no-go now but good later', () => {
    const weather = rainyMorning([day({}, window(14, 17)), day({}, window(9, 12))]);
    const verdict = getRideVerdict(weather, THRESHOLDS);
    expect(verdict.message.now).toBe('Rain expected (95%)');
    expect(getVerdictDetail(verdict)).toEqual({
      now: 'Right now: rain expected (95%).',
      time: '2 PM–5 PM',
      text: '68°F, mostly clear, and the wind is behaving.',
    });
    expect(getRideVerdictLabel(verdict, 'Raleigh')).toMatch(/2 PM$/);
  });

  it('keeps the ride-day headline when it’s rideable now and better later', () => {
    const dryNow = {
      ...rainyMorning([day({}, window(14, 17))]),
      rainChance: 0,
      weatherCode: 1,
      condition: 'Mostly clear',
    };
    const verdict = getRideVerdict(dryNow, THRESHOLDS);
    expect(verdict.when).toBe('later');
    expect(verdict.message.now).toBeNull();
    expect(verdict.message.timing).toBe('Best 2 PM–5 PM');
    expect(getRideVerdictLabel(verdict, 'Raleigh')).not.toMatch(/PM$/);
  });

  it('carries the five-level rating behind the status', () => {
    const breezy = rainyMorning([day({ windSpeed: 14 }, window(8, 11))]);
    const verdict = getRideVerdict(breezy, THRESHOLDS);
    expect(verdict.status).toBe('yes');
    expect(verdict.condition).toBe('fair');
    const stormy = { ...rainyMorning([day(), day()]), hasThunderstorms: true };
    expect(getRideVerdict(stormy, THRESHOLDS)).toMatchObject({ status: 'no', condition: 'bad' });
  });

  it('names thunderstorms as the reason to wait', () => {
    const stormy = {
      ...rainyMorning([day({}, window(14, 17))]),
      weatherCode: 95,
      hasThunderstorms: true,
    };
    expect(getRideVerdict(stormy, THRESHOLDS).message.now).toBe('Thunderstorms');
  });

  it('shows no timing when the best window is underway', () => {
    const weather = rainyMorning([day({}, window(8, 11)), day({}, window(9, 12))]);
    const verdict = getRideVerdict(weather, THRESHOLDS);
    expect(verdict.when).toBe('now');
    expect(verdict.message.timing).toBeNull();
  });

  it('rates tomorrow once no daylight is left today, without today’s air reading', () => {
    const weather = {
      ...rainyMorning([day(), day({ rainChance: 10 }, window(9, 12))]),
      aqi: 180,
      hourly: [hour(21), hour(22)],
    };
    const verdict = getRideVerdict(weather, THRESHOLDS);
    expect(verdict.when).toBe('tomorrow');
    expect(verdict.status).toBe('yes');
    expect(verdict.rated.aqi).toBeNull();
    expect(verdict.message.timing).toBe('Tomorrow 9 AM–12 PM');
  });

  it('carries today’s air quality into a window later today', () => {
    const weather = { ...rainyMorning([day({}, window(14, 17))]), aqi: 180 };
    expect(getRideVerdict(weather, THRESHOLDS).status).toBe('no');
  });

  it('names the least bad window on a day that is poor even at its best', () => {
    const weather = rainyMorning([day({ rainChance: 70 }, window(14, 17))]);
    const verdict = getRideVerdict(weather, THRESHOLDS);
    expect(verdict).toMatchObject({ status: 'no', condition: 'poor' });
    expect(verdict.message.timing).toBe('Least bad 2 PM–5 PM');
  });

  it('names no window when even the best one rates bad', () => {
    const weather = rainyMorning([day({ rainChance: 90 }, window(14, 17))]);
    const verdict = getRideVerdict(weather, THRESHOLDS);
    expect(verdict).toMatchObject({ status: 'no', condition: 'bad', when: 'later' });
    expect(verdict.message.timing).toBeNull();
  });

  it('points to tomorrow when today’s best window rates bad and tomorrow’s is better', () => {
    const weather = rainyMorning([
      day({ rainChance: 90 }, window(14, 17)),
      day({ rainChance: 10 }, window(10, 13)),
    ]);
    const verdict = getRideVerdict(weather, THRESHOLDS);
    expect(verdict).toMatchObject({ status: 'no', when: 'later' });
    expect(verdict.message.timing).toBe('Better tomorrow 10 AM–1 PM');
  });

  it('names no window when tomorrow is just as bad', () => {
    const weather = rainyMorning([
      day({ rainChance: 90 }, window(14, 17)),
      day({ rainChance: 95 }, window(10, 13)),
    ]);
    expect(getRideVerdict(weather, THRESHOLDS).message.timing).toBeNull();
  });

  it('rates the window on whichever end of its temperature range is worse', () => {
    const cold = rainyMorning([day({}, window(14, 17, 38, 60))]);
    expect(getRideVerdict(cold, THRESHOLDS).rated.temperature).toBe(38);
    const mild = rainyMorning([day({}, window(14, 17, 62, 70))]);
    expect(getRideVerdict(mild, THRESHOLDS).rated.temperature).toBe(70);
  });

  it('says maybe, and names the rain, when it’s lightly raining with no window to rate', () => {
    const drizzly = {
      ...rainyMorning([day(), day()]),
      rainChance: 20,
      weatherCode: 61,
      condition: 'Light rain',
    };
    const verdict = getRideVerdict(drizzly, THRESHOLDS);
    expect(verdict.when).toBe('current');
    expect(verdict).toMatchObject({ status: 'maybe', condition: 'marginal' });
    expect(verdict.message.issues).toContain('light rain');
    // The stars follow the capped verdict (the maybe band), not the uncapped rating.
    expect(verdict.score).toBeLessThanOrEqual(6);
  });

  it('falls back to the current conditions when no window exists', () => {
    const weather = rainyMorning([day(), day()]);
    const verdict = getRideVerdict(weather, THRESHOLDS);
    expect(verdict.when).toBe('current');
    expect(verdict.window).toBeNull();
    expect(verdict.status).toBe(getOverallStatus(weather, THRESHOLDS));
  });
});

describe('cold rain in the rated window', () => {
  it.each([
    { tempLow: 40, condition: 'bad' },
    { tempLow: 43, condition: 'poor' },
  ] as const)(
    'preserves a $condition cold-rain rating as the window warms',
    ({ tempLow, condition }) => {
      const wetDay = day(
        { rainChance: 20, precipitation: 0.3, weatherCode: 51, dewpoint: 35 },
        window(9, 12, tempLow, 49),
      );
      wetDay.condition = getDailyCondition(
        {
          tempLow,
          tempHigh: 49,
          wind: 5,
          rain: 20,
          precip: 0.3,
          code: 51,
          dewpoint: 35,
        },
        THRESHOLDS,
      );
      // Tomorrow's window isolates this from any disagreement with current weather.
      const weather = { ...rainyMorning([day(), wetDay]), hourly: [hour(20)] };

      const verdict = getRideVerdict(weather, THRESHOLDS);

      expect(wetDay.condition).toBe(condition);
      expect(verdict).toMatchObject({ when: 'tomorrow', status: 'no', condition });
      expect(verdict.rated.temperature).toBe(tempLow);
      expect(verdict.score).toBeLessThanOrEqual(condition === 'bad' ? 1 : 3);
      expect(verdict.message.issues.join(' ')).toMatch(/(cold|freezing).*rain/i);
    },
  );

  it('keeps the warmer temperature on a dry comfort-band tie', () => {
    const weather = rainyMorning([day({}, window(14, 17, 40, 49))]);
    expect(getRideVerdict(weather, THRESHOLDS).rated.temperature).toBe(49);
  });

  it.each([
    { tempLow: 40, condition: 'bad', status: 'no' },
    { tempLow: 43, condition: 'marginal', status: 'maybe' },
  ])('uses the rider’s cold-rain thresholds at $tempLow°F', ({ tempLow, condition, status }) => {
    const thresholds = resolveThresholds(
      { warmTemp: 40, warmDewpoint: 30, coolTemp: 25 },
      THRESHOLDS,
      'high',
    );
    const weather = rainyMorning([
      day(),
      day(
        { rainChance: 20, precipitation: 0.3, weatherCode: 51, dewpoint: 35 },
        window(9, 12, tempLow, 49),
      ),
    ]);
    const verdict = getRideVerdict(weather, thresholds);

    expect(verdict).toMatchObject({ when: 'tomorrow', condition, status });
    expect(verdict.rated.temperature).toBe(tempLow);
  });
});

describe('getRideKitTitle', () => {
  const windy: Weather = {
    temperature: 65,
    feelsLike: 65,
    windSpeed: 27,
    windGust: null,
    rainChance: 0,
    dewpoint: 48,
    weatherCode: 1,
    condition: 'Mostly clear',
    hasThunderstorms: false,
    aqi: null,
    pastHourly: [],
    hourly: [],
    daily: [],
  };

  it('says whose kit it is', () => {
    const rated = { ...windy, windSpeed: 5 };
    expect(getRideKitTitle({ status: 'yes', when: 'wait', condition: 'good', rated })).toBe(
      'Today’s kit',
    );
    expect(getRideKitTitle({ status: 'maybe', when: 'tomorrow', condition: 'fair', rated })).toBe(
      'Tomorrow’s kit',
    );
  });

  it('jokes on an unpleasant no-go day', () => {
    for (const rated of [windy, { ...windy, windSpeed: 5, rainChance: 70 }]) {
      expect(getRideKitTitle({ status: 'no', when: 'now', condition: 'poor', rated })).toBe(
        'For the sickos',
      );
    }
  });

  it.each<[string, Partial<Weather>]>([
    ['storms', { hasThunderstorms: true, weatherCode: 95 }],
    ['ice', { weatherCode: 66 }],
    ['snow', { weatherCode: 73 }],
    ['cold rain', { temperature: 43, rainChance: 60 }],
    ['heat', { temperature: 92 }],
    ['a high heat index', { temperature: 89, dewpoint: 77 }],
    ['bad air', { aqi: 160 }],
    ['an active alert', { nwsAlerts: [{ type: 'nws', severity: 'warning' }] }],
  ])('stays plain for %s', (_, fields) => {
    const rated = { ...windy, ...fields };
    expect(getRideKitTitle({ status: 'no', when: 'now', condition: 'poor', rated })).toBe(
      'If you go anyway',
    );
  });

  it('stays plain when anything rates bad', () => {
    const rated = { ...windy, windSpeed: 32 };
    expect(getRideKitTitle({ status: 'no', when: 'now', condition: 'bad', rated })).toBe(
      'If you go anyway',
    );
  });
});

describe('getRideVerdictLabel on a no-go day', () => {
  const rated = getRideVerdict(rainyMorning([day({}, window(14, 17))]), THRESHOLDS).rated;
  const labels = (fields: Partial<Weather>) => {
    const verdict: RideVerdict = {
      ...getRideVerdict(rainyMorning([day({}, window(14, 17))]), THRESHOLDS),
      status: 'no',
      when: 'now',
      condition: 'poor',
      rated: { ...rated, ...fields },
    };
    return new Set(
      Array.from({ length: 200 }, (_, i) => getRideVerdictLabel(verdict, `Place ${i}`)),
    );
  };

  it.each<[string, Partial<Weather>]>([
    ['ice', { weatherCode: 66 }],
    ['storms', { hasThunderstorms: true, weatherCode: 95 }],
    ['heat', { temperature: 92 }],
  ])('drops the jokes for %s', (_, fields) => {
    expect(labels(fields)).toEqual(new Set(['Not today', 'Keep it parked', 'Hard pass']));
  });

  it('keeps them when the day is only unpleasant', () => {
    expect(labels({ windSpeed: 27 })).toContain('Couch miles');
  });
});

describe('getVerdictDetail', () => {
  const verdict = (overrides: Partial<RideVerdict>): RideVerdict => ({
    ...getRideVerdict(rainyMorning([day({}, window(14, 17))]), THRESHOLDS),
    message: { lead: '68°F, clear.', issues: [], timing: null },
    when: 'later',
    nowCondition: 'good',
    ...overrides,
  });

  it('leads with the hours the conditions belong to', () => {
    expect(getVerdictDetail(verdict({ when: 'now' })).time).toBe('Now till 5 PM');
    expect(getVerdictDetail(verdict({ when: 'tomorrow' })).time).toBe('2 PM–5 PM');
  });

  it('says how it is now when the best hours are later', () => {
    expect(getVerdictDetail(verdict({})).time).toBe('Good now, best 2 PM–5 PM');
    expect(getVerdictDetail(verdict({ nowCondition: null })).time).toBe('2 PM–5 PM');
  });

  it('names a poor window as the least bad, and never a bad one', () => {
    const message = { lead: 'Not great.', issues: ['Very windy'], timing: null };
    const poor = verdict({ status: 'no', condition: 'poor', message });
    expect(getVerdictDetail(poor)).toEqual({
      now: null,
      time: 'Least bad 2 PM–5 PM',
      text: 'very windy.',
    });
    expect(getVerdictDetail({ ...poor, condition: 'bad' })).toEqual({
      now: null,
      time: null,
      text: 'Very windy.',
    });
  });

  it('falls back to the lead when there is no single issue to name', () => {
    const message = { lead: STATUS_MESSAGES.THUNDERSTORM, issues: [], timing: null };
    expect(getVerdictDetail(verdict({ status: 'no', window: null, message })).text).toBe(
      STATUS_MESSAGES.THUNDERSTORM,
    );
  });
});

describe('getNextGoodRide', () => {
  // Wednesday to Saturday, on the device's own clock as the forecast parser builds them.
  const date = (n: number) => new Date(2026, 8, n, 12);
  const wet = (n: number) => day({ date: date(n), condition: 'bad' }, window(9, 12));
  const daily = [wet(23), wet(24), wet(25), day({ date: date(26) }, window(8, 11))];

  it('names the first good day after the rated one', () => {
    expect(getNextGoodRide(daily, { status: 'no', when: 'later' })).toBe(
      'Next good ride: Saturday, 8 AM–11 AM',
    );
  });

  it('skips the day already rated', () => {
    const tomorrowGood = [wet(23), day({ date: date(24) }, window(8, 11)), wet(25)];
    expect(getNextGoodRide(tomorrowGood, { status: 'no', when: 'later' })).toBe(
      'Next good ride: tomorrow, 8 AM–11 AM',
    );
    expect(getNextGoodRide(tomorrowGood, { status: 'no', when: 'tomorrow' })).toBeNull();
  });

  it('stays quiet on a rideable day or with nothing good ahead', () => {
    expect(getNextGoodRide(daily, { status: 'yes', when: 'later' })).toBeNull();
    expect(getNextGoodRide(daily.slice(0, 3), { status: 'no', when: 'later' })).toBeNull();
  });
});

describe('getCustomKitTitle', () => {
  it('names the selected start hour, or its day past today, and warns on no-go slices', () => {
    const weather: Weather = {
      temperature: 65,
      feelsLike: 65,
      windSpeed: 5,
      windGust: null,
      rainChance: 0,
      dewpoint: 48,
      weatherCode: 1,
      condition: 'good',
      hasThunderstorms: false,
      aqi: null,
      pastHourly: [],
      hourly: [
        hour(11, 'bad'),
        hour(12, 'bad'),
        hour(13, 'good'),
        hour(14, 'good'),
        hour(15, 'good'),
        hour(16, 'fair'),
        hour(0, 'good'),
        hour(1, 'good'),
        hour(2, 'good'),
      ],
      daily: [day({ high: 70, low: 55 })],
    };
    expect(getCustomKitTitle(weather, { startHour: 11, endHour: 14, startIndex: 0 }, 3)).toBe(
      'If you go at 11 AM',
    );
    expect(getCustomKitTitle(weather, { startHour: 13, endHour: 16, startIndex: 2 }, 3)).toBe(
      'Kit for 1 PM',
    );
    expect(
      getCustomKitTitle(weather, { startHour: 0, endHour: 3, tomorrow: true, startIndex: 6 }, 3),
    ).toBe('Tomorrow’s kit');
    const wetTomorrow = { ...weather, hourly: weather.hourly.with(-3, hour(0, 'bad')) };
    expect(
      getCustomKitTitle(
        wetTomorrow,
        { startHour: 0, endHour: 3, tomorrow: true, startIndex: 6 },
        3,
      ),
    ).toBe('If you go tomorrow');
  });
});

describe('getHourScene', () => {
  it("paints the hour's own sky and parks the cat on a no-go hour", () => {
    const mild = { temperature: 65, dewpoint: 50 };
    expect(getHourScene('good', { ...mild, weatherCode: 1 })).toEqual({
      sky: 'clear',
      parked: false,
    });
    expect(getHourScene('marginal', { ...mild, weatherCode: 63 })).toEqual({
      sky: 'rain',
      parked: false,
    });
    expect(getHourScene('bad', { ...mild, weatherCode: 3 })).toEqual({
      sky: 'overcast',
      parked: true,
    });
  });

  it("matches the hour's rain rating, not just a live code that still says cloudy", () => {
    const now = { temperature: 66, dewpoint: 59, rainChance: 63, precipitation: 0.5 };
    expect(getHourScene('marginal', { ...now, weatherCode: 3 }).sky).toBe('drizzle');
  });
});
