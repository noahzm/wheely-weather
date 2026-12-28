import { getHourConditionReasons } from '@/utils/hourlyReasons';
import { describe, expect, it } from 'vitest';

import { THRESHOLDS } from './constants';
import { applyExtremeAlerts } from './extreme-alerts';
import { getRideVerdict, getVerdictDetail } from './verdict';
import { makeDay, makeHour, makeWeather } from '@/test-utils/weather';
import { getDayConditionReason } from '@/utils/forecastHelpers';

import type { WeatherAlert } from '@/types/weather';

const NOW = Date.parse('2026-06-10T08:00:00Z');
const tornado = (expires?: string): WeatherAlert => ({
  type: 'nws',
  severity: 'extreme',
  topSeverity: true,
  event: 'Tornado Warning',
  expires,
});

/** 8 AM on a perfect day: daylight 6 AM–8 PM, best window now. */
const perfectDay = (alert: WeatherAlert) =>
  makeWeather({
    asOf: NOW,
    hourly: Array.from({ length: 36 }, (_, i) =>
      makeHour({ hour: (8 + i) % 24, precipitation: 0, dewpoint: 50, weatherCode: 0 }),
    ),
    daily: [0, 1].map(() =>
      makeDay({
        rideWindow: { startHour: 8, endHour: 11, tempLow: 65, tempHigh: 65 },
        daylight: Array.from({ length: 14 }, (_, i) => ({ hour: 6 + i, condition: 'good' })),
      }),
    ),
    daylight: { sunriseHour: 6, sunsetHour: 20 },
    nwsAlerts: [alert],
  });

const rate = (alert: WeatherAlert) => applyExtremeAlerts(perfectDay(alert), THRESHOLDS);

describe('applyExtremeAlerts', () => {
  it('forces a no all day under an alert that lasts it', () => {
    const weather = rate(tornado('2026-06-11T02:00:00Z'));
    const verdict = getRideVerdict(weather);
    expect(verdict).toMatchObject({ status: 'no', condition: 'bad', score: 1 });
    expect(getVerdictDetail(verdict).text).toBe('Tornado Warning in effect. Stay off the road.');

    // The chart and the week list agree, and say why.
    const [today, tomorrow] = weather.daily;
    if (!today || !tomorrow || !weather.hourly[0]) throw new Error('expected a forecast');
    expect(getDayConditionReason(today)).toBe('Tornado Warning');
    expect(getHourConditionReasons(weather.hourly[0])[0]).toBe('Tornado Warning');
    expect(today.daylight?.every((h) => h.hour < 8 || h.condition === 'bad')).toBe(true);
    expect(tomorrow.condition).toBe('good');
  });

  it('says to wait for a window after an alert that ends', () => {
    const verdict = getRideVerdict(rate(tornado('2026-06-10T08:45:00Z')));
    expect(verdict).toMatchObject({ status: 'yes', when: 'wait' });
    expect(verdict.window?.startHour).toBeGreaterThanOrEqual(9);
    expect(getVerdictDetail(verdict).now).toBe('Right now: extreme weather alert.');
  });

  it('takes an alert without an end time as the rest of today', () => {
    const weather = rate(tornado());
    expect(weather.daily.map((day) => day.condition)).toEqual(['bad', 'good']);
  });

  it('leaves the verdict alone below the issuer’s top severity', () => {
    const watch: WeatherAlert = { type: 'nws', severity: 'extreme', event: 'Flood Watch' };
    const weather = perfectDay(watch);
    expect(applyExtremeAlerts(weather, THRESHOLDS)).toBe(weather);
    expect(getRideVerdict(weather).status).toBe('yes');
  });

  it('says no with no window to rate', () => {
    const weather = { ...perfectDay(tornado('2026-06-10T23:00:00Z')), daily: [] };
    const verdict = getRideVerdict(applyExtremeAlerts(weather, THRESHOLDS));
    expect(verdict).toMatchObject({ status: 'no', when: 'current', score: 1 });
  });
});
