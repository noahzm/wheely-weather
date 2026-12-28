import { describe, expect, it } from 'vitest';
import {
  dayLabel,
  hourDayLabel,
  getBestDayInfo,
  getDayConditionReason,
  formatDayRowNote,
  formatDayWindow,
  getDayRowNote,
  isGenericDayReason,
} from './forecastHelpers';
import { resolveThresholds } from '../domain/acclimatization';
import { THRESHOLDS } from '../domain/constants';
import { makeDay } from '@/test-utils/weather';
import type { DailyWeather } from '@/types/weather';

// Local-constructed dates keep getDay()/getDate() stable regardless of the runner's TZ.
const JUN_22 = new Date(2026, 5, 22); // Monday
const JUN_24 = new Date(2026, 5, 24); // Wednesday

const day = (overrides: Partial<DailyWeather> = {}) =>
  makeDay({
    date: JUN_22,
    condition: 'fair',
    high: 72,
    low: 55,
    windSpeed: 6,
    rainChance: 5,
    weatherCode: 1,
    dewpoint: 50,
    feelsLike: 72,
    ...overrides,
  });

describe('hourDayLabel', () => {
  it('names the day a charted hour falls on', () => {
    const daily = [{ date: '2026-06-22T12:00' }, { date: '2026-06-23T12:00' }];
    daily.push({ date: '2026-06-24T12:00' });
    expect(hourDayLabel(-1, daily)).toBe('Yesterday');
    expect(hourDayLabel(0, daily)).toBe('Today');
    expect(hourDayLabel(1, daily)).toBe('Tomorrow');
    expect(hourDayLabel(2, daily)).toBe('Wed 24');
  });
});

describe('dayLabel', () => {
  it('returns Today for index 0', () => {
    expect(dayLabel(JUN_24, 0)).toBe('Today');
  });

  it('returns Tomorrow for index 1', () => {
    expect(dayLabel(JUN_22, 1)).toBe('Tomorrow');
  });

  it('returns a short weekday + date for later days', () => {
    expect(dayLabel(JUN_24, 3)).toBe('Wed 24');
    expect(dayLabel(JUN_22, 2)).toBe('Mon 22');
  });
});

describe('getBestDayInfo', () => {
  it('returns index -1 for empty or missing input', () => {
    expect(getBestDayInfo([])).toEqual({ index: -1, rationale: '' });
    expect(getBestDayInfo(null)).toEqual({ index: -1, rationale: '' });
  });

  it('prefers a good day over a fair one regardless of order', () => {
    const daily = [day({ condition: 'fair' }), day({ condition: 'good' })];
    expect(getBestDayInfo(daily).index).toBe(1);
  });

  it('reports -1 when even the best day is not good or fair', () => {
    const daily = [day({ condition: 'poor' }), day({ condition: 'bad' })];
    expect(getBestDayInfo(daily)).toEqual({ index: -1, rationale: '' });
  });

  it('skips today when no full upcoming ride window remains', () => {
    const daily = [
      day({ condition: 'good', rideWindowUnavailable: true }),
      day({ condition: 'fair' }),
    ];
    expect(getBestDayInfo(daily).index).toBe(1);
  });

  it('favors the next 5 rideable days over an equally rated later day', () => {
    const fair = day({ condition: 'fair', windSpeed: 12, rainChance: 15 });
    const calm = day({ condition: 'fair', windSpeed: 0, rainChance: 0 });
    // Day 6 (index 5) scores higher, but its calm is too far out to trust.
    expect(getBestDayInfo([fair, fair, fair, fair, fair, calm]).index).toBe(0);

    // When Today is done, the 5 days run from Tomorrow through index 5.
    const todayDone = day({ condition: 'good', rideWindowUnavailable: true });
    expect(getBestDayInfo([todayDone, fair, fair, fair, fair, calm, calm]).index).toBe(5);
  });

  it('gives the pick to the soonest later day with a better rating', () => {
    const fair = day({ condition: 'fair', windSpeed: 3, rainChance: 0 });
    const good = day({ condition: 'good', windSpeed: 12, rainChance: 15 });
    const calmGood = day({ condition: 'good', windSpeed: 0, rainChance: 0 });
    expect(getBestDayInfo([fair, fair, fair, fair, fair, fair, good, calmGood]).index).toBe(6);

    // The highest rating wins, even after a smaller step up.
    const iffy = day({ condition: 'marginal' });
    expect(getBestDayInfo([iffy, iffy, iffy, iffy, iffy, fair, good]).index).toBe(6);
  });

  it('keeps the near pick when it already has the top rating', () => {
    const fair = day({ condition: 'fair' });
    const good = day({ condition: 'good', windSpeed: 12, rainChance: 15 });
    const calmGood = day({ condition: 'good', windSpeed: 0, rainChance: 0 });
    expect(getBestDayInfo([fair, fair, good, fair, fair, fair, calmGood]).index).toBe(2);
  });

  it('skips any day whose ride window is unavailable', () => {
    const fair = day({ condition: 'fair' });
    const unavailableGood = day({ condition: 'good', rideWindowUnavailable: true });
    expect(getBestDayInfo([fair, unavailableGood, fair]).index).toBe(0);
    expect(getBestDayInfo([fair, fair, fair, fair, fair, unavailableGood]).index).toBe(0);
    expect(getBestDayInfo([unavailableGood, unavailableGood])).toEqual({
      index: -1,
      rationale: '',
    });
  });

  // Each row isolates one rationale branch for the single (best) day.
  it.each([
    ['Dry roads, zero excuses', { rainChance: 5, windSpeed: 6 }],
    ['Cool and clear', { rainChance: 15, windSpeed: 9, high: 45 }],
    ['Calm enough to hear your freehub', { rainChance: 15, windSpeed: 9, high: 70 }],
    ['Comfortable and dry', { rainChance: 15, windSpeed: 11, high: 70 }],
    ['Solid riding weather', { rainChance: 25, windSpeed: 12, high: 70 }],
  ])('rationale %s', (rationale, fields) => {
    const daily = [day({ condition: 'good', ...fields })];
    expect(getBestDayInfo(daily)).toEqual({ index: 0, rationale });
  });
});

describe('getDayConditionReason', () => {
  it('names the heat index for a muggy day with acclimatized thresholds', () => {
    const gulfRider = resolveThresholds(
      { warmTemp: 95, warmDewpoint: 76, coolTemp: 60 },
      THRESHOLDS,
      'high',
    );
    const muggyDay = day({
      condition: 'poor',
      dewpoint: 74,
      heatIndexMax: 104.6,
      rideWindow: { startHour: 13, endHour: 16, tempLow: 92, tempHigh: 94 },
    });
    expect(getDayConditionReason(muggyDay, 'fahrenheit', gulfRider)).toBe(
      'Dangerous heat index (105°)',
    );
  });

  it('explains the rating with the thresholds the day was rated with', () => {
    // A heat-acclimatized table where 86° is poor rather than marginal.
    const acclimatized = {
      ...THRESHOLDS,
      TEMPERATURE: { ...THRESHOLDS.TEMPERATURE, MARGINAL_MAX: 78, POOR_MAX: 85 },
    };
    const hotDay = day({ condition: 'poor', high: 86 });
    expect(getDayConditionReason(hotDay, 'fahrenheit', acclimatized)).toBe('Very hot (86°)');
    // The base table would call 86° only marginal, too mild to explain a poor day.
    expect(getDayConditionReason(hotDay)).toBe('Tough riding');
  });

  it('prioritizes hazardous weather codes over condition', () => {
    expect(getDayConditionReason(day({ weatherCode: 95 }))).toBe('Storm risk');
    expect(getDayConditionReason(day({ weatherCode: 73 }))).toBe('Wintry roads');
    expect(getDayConditionReason(day({ weatherCode: 65 }))).toBe('Heavy rain risk');
    for (const code of [48, 56, 57, 66, 67]) {
      expect(getDayConditionReason(day({ weatherCode: code }))).toBe('Icy roads');
    }
  });

  // Exhaustive branch coverage: defaults are calm/dry/mild, each row trips one branch.
  it.each<[string, Partial<DailyWeather>]>([
    // bad, in priority order. Values are chosen to actually land in the tier the
    // row claims — the day reason now rates metrics against the same THRESHOLDS
    // table that rated the day, so an impossible pairing (a 'bad' day whose only
    // metric is marginal) correctly falls through to the generic phrasing.
    ['Dangerous wind (32 mph)', { condition: 'bad', windSpeed: 32 }],
    ['Rain expected (80%)', { condition: 'bad', rainChance: 80 }],
    ['Dangerous heat (97°)', { condition: 'bad', high: 97 }],
    ['Oppressive humidity (dew 79°)', { condition: 'bad', dewpoint: 79 }],
    ['Freezing temps', { condition: 'bad', low: 30 }],
    ['The bike says no', { condition: 'bad' }],
    // poor
    ['Very windy (27 mph)', { condition: 'poor', windSpeed: 27 }],
    ['Rain very likely (70%)', { condition: 'poor', rainChance: 70 }],
    ['Very hot (92°)', { condition: 'poor', high: 92 }],
    ['Very humid (dew 75°)', { condition: 'poor', dewpoint: 75 }],
    // A 35° low rates marginal on the shared table, so it cannot explain a
    // poor-rated day — the day falls through to generic poor-tier phrasing.
    ['Tough riding', { condition: 'poor', low: 35 }],
    ['Tough riding', { condition: 'poor' }],
    // marginal
    ['Windy (16 mph)', { condition: 'marginal', windSpeed: 16 }],
    ['Chance of rain (45%)', { condition: 'marginal', rainChance: 45 }],
    ['Rain likely (60%)', { condition: 'marginal', rainChance: 60 }],
    ['Hot (86°)', { condition: 'marginal', high: 86 }],
    ['Muggy (dew 69°)', { condition: 'marginal', dewpoint: 69 }],
    // 32–39°F is the table's marginal cold band; 40+ is only fair.
    ['Chilly (35°)', { condition: 'marginal', low: 35 }],
    ['Chilly (38°)', { condition: 'marginal', low: 35, high: 38 }],
    ['Nice out, kinda', { condition: 'marginal', low: 40 }],
    ['Nice out, kinda', { condition: 'marginal' }],
    // fair — aligned with THRESHOLDS
    ['Breezy', { condition: 'fair', windSpeed: 12 }],
    ['Gusty', { condition: 'fair', windSpeed: 8, windGust: 24 }],
    ['Chance of rain', { condition: 'fair', rainChance: 25 }],
    ['Chance of snow', { condition: 'fair', high: 28, low: 24, rainChance: 25 }],
    ['Foggy', { condition: 'fair', weatherCode: 45 }],
    ['Drizzle', { condition: 'fair', weatherCode: 51 }],
    ['Light rain', { condition: 'fair', weatherCode: 61 }],
    ['On the cool side', { condition: 'fair', high: 45 }],
    ['On the cool side', { condition: 'fair', low: 45, high: 65 }],
    ['Tan line weather', { condition: 'fair', high: 80, weatherCode: 0, uvMax: 6 }],
    // Overcast, or too late in the day to tan.
    ['Warm', { condition: 'fair', high: 80, weatherCode: 3, uvMax: 6 }],
    ['Warm', { condition: 'fair', high: 80, weatherCode: 0, uvMax: 1 }],
    ['Humid', { condition: 'fair', dewpoint: 62 }],
    ['Moderate air quality', { condition: 'fair', aqi: 70 }],
    ['Fair window', { condition: 'fair' }],
    // good (fallthrough)
    ['Low wind and dry', { condition: 'good' }],
    ['Cool and clear', { condition: 'good', windSpeed: 10, high: 45 }],
    ['Warm and dry', { condition: 'good', windSpeed: 10, high: 85 }],
    ['Calm and steady', { condition: 'good', windSpeed: 10 }],
    ['Comfortable and dry', { condition: 'good', windSpeed: 11 }],
    ['Prime riding weather', { condition: 'good', windSpeed: 12, rainChance: 25 }],
  ])('returns %s', (expected, fields) => {
    expect(getDayConditionReason(day(fields))).toBe(expected);
  });

  it('uses acclimatized thresholds for getBestDayInfo and fairDayReason', () => {
    const coldAcclimatized = {
      ...THRESHOLDS,
      TEMPERATURE: { ...THRESHOLDS.TEMPERATURE, FAIR_MIN: 42 },
    };
    const chillyFairDay = day({ condition: 'fair', high: 45, low: 43 });
    expect(getDayConditionReason(chillyFairDay, 'fahrenheit', coldAcclimatized)).toBe(
      'Fair window',
    );
    expect(getBestDayInfo([chillyFairDay], 'fahrenheit', coldAcclimatized).rationale).toBe(
      'Fair window',
    );
  });

  it('explains cold-rain hazards and today’s AQI, and lets worse ratings outrank mild weather codes', () => {
    expect(
      getDayConditionReason(
        day({ condition: 'bad', low: 39, high: 44, rainChance: 45, precipitation: 1.5 }),
      ),
    ).toBe('Near-freezing rain (39°, 45%)');
    expect(
      getDayConditionReason(
        day({ condition: 'poor', low: 42, high: 46, rainChance: 45, precipitation: 1.5 }),
      ),
    ).toBe('Cold rain risk (42°, 45%)');
    expect(
      getDayConditionReason(
        day({ condition: 'bad', weatherCode: 65, low: 38, high: 42, rainChance: 80 }),
      ),
    ).toBe('Near-freezing rain (38°, 80%)');
    expect(getDayConditionReason(day({ condition: 'poor', weatherCode: 65, rainChance: 45 }))).toBe(
      'Heavy rain risk',
    );
    expect(getDayConditionReason(day({ condition: 'bad', weatherCode: 71, windSpeed: 35 }))).toBe(
      'Dangerous wind (35 mph)',
    );
    expect(getDayConditionReason(day({ condition: 'poor', aqi: 160 }))).toBe(
      'Unhealthy air (AQI 160)',
    );
  });

  it('formats wind reasons in km/h when tempUnit is celsius', () => {
    expect(getDayConditionReason(day({ condition: 'poor', windSpeed: 27 }), 'celsius')).toBe(
      'Very windy (43 km/h)',
    );
  });
});

describe('getDayRowNote', () => {
  const window = { startHour: 10, endHour: 13, tempLow: 68, tempHigh: 72 };
  const range = { startHour: 10, endHour: 13 };

  it('gives a good day only its window', () => {
    expect(getDayRowNote(day({ condition: 'good', rideWindow: window }))).toEqual({
      reason: null,
      window: range,
    });
  });

  it('names what holds a rideable day back, minus the figures, beside its window', () => {
    const windy = day({ condition: 'marginal', windSpeed: 21, rideWindow: window });
    expect(getDayConditionReason(windy)).toBe('Windy (21 mph)');
    expect(getDayRowNote(windy)).toEqual({ reason: 'Windy', window: range });
    expect(getDayRowNote(day({ condition: 'fair', windSpeed: 13, rideWindow: window }))).toEqual({
      reason: 'Breezy',
      window: range,
    });
  });

  it('gives poor and bad days a reason but no recommended window', () => {
    expect(getDayRowNote(day({ condition: 'poor', windSpeed: 27, rideWindow: window }))).toEqual({
      reason: 'Very windy',
      window: null,
    });
    expect(getDayRowNote(day({ condition: 'bad', weatherCode: 95, rideWindow: window }))).toEqual({
      reason: 'Storm risk',
      window: null,
    });
  });

  it('drops generic fallbacks that name no cause', () => {
    expect(getDayRowNote(day({ condition: 'fair', rideWindow: window })).reason).toBeNull();
    expect(getDayRowNote(day({ condition: 'bad' }))).toEqual({ reason: null, window: null });
  });

  it('uses the thresholds the day was rated with', () => {
    const acclimatized = {
      ...THRESHOLDS,
      TEMPERATURE: { ...THRESHOLDS.TEMPERATURE, MARGINAL_MAX: 78, POOR_MAX: 85 },
    };
    const hotDay = day({ condition: 'poor', high: 86 });
    expect(getDayRowNote(hotDay, 'fahrenheit', acclimatized).reason).toBe('Very hot');
  });

  it('has nothing to say once the day’s daylight is gone', () => {
    expect(getDayRowNote(day({ rideWindowUnavailable: true, rideWindow: window }))).toEqual({
      reason: null,
      window: null,
    });
  });
});

describe('formatDayRowNote', () => {
  const window = { startHour: 10, endHour: 13 };

  it('gives the reason alone on days other than the best', () => {
    expect(formatDayRowNote({ reason: 'Breezy', window }, false)).toBe('Breezy');
    expect(formatDayRowNote({ reason: null, window }, false)).toBeNull();
    expect(formatDayRowNote({ reason: 'Storm risk', window: null }, false)).toBe('Storm risk');
  });

  it('adds the window on the best day', () => {
    expect(formatDayRowNote({ reason: 'Breezy', window }, true)).toBe('Breezy · 10 AM–1 PM');
  });

  it('is null with nothing to say', () => {
    expect(formatDayRowNote({ reason: null, window: null }, true)).toBeNull();
  });
});

describe('formatDayWindow', () => {
  it('names the window, when there is one', () => {
    const window = { startHour: 10, endHour: 13 };
    expect(formatDayWindow({ reason: 'Breezy', window })).toBe('Best 10 AM–1 PM');
    expect(formatDayWindow({ reason: 'Breezy', window: null })).toBeNull();
  });
});

describe('isGenericDayReason', () => {
  it('flags the fallbacks that name no cause', () => {
    expect(isGenericDayReason(getDayConditionReason(day({ condition: 'fair' })))).toBe(true);
    expect(isGenericDayReason(getDayConditionReason(day({ condition: 'bad' })))).toBe(true);
  });

  it('passes reasons that say what is wrong', () => {
    expect(
      isGenericDayReason(getDayConditionReason(day({ condition: 'poor', windSpeed: 27 }))),
    ).toBe(false);
  });
});
