// The December 2026 verdict and kit audit: whole forecasts, parsed as the app
// parses them, that used to come back with the wrong call.
import { describe, expect, it } from 'vitest';

import { resolveThresholds } from '@/domain/acclimatization';
import { THRESHOLDS } from '@/domain/constants';
import { formatKitReason } from '@/domain/kit-copy';
import { getKitPlan } from '@/domain/kit-plan';
import { getRideVerdict, getVerdictDetail } from '@/domain/verdict';
import type { HomeBaseline } from '@/types/weather';
import { getDayConditionReason } from '@/utils/forecastHelpers';
import { buildWeatherFromData, type OpenMeteoData } from './weatherParsing';

interface HourSpec {
  t: number;
  wind?: number;
  gust?: number;
  chance?: number;
  mm?: number;
  code?: number;
  uv?: number;
}

const DAYS = ['2026-03-09', '2026-03-10', '2026-03-11'];
const WINTER_HOME: HomeBaseline = { warmTemp: 30, coolTemp: 20, warmDewpoint: 20 };

/** A forecast read at `now` o'clock on March 10, from a spec for each hour. */
function forecast(
  spec: (hour: number, yesterday: boolean) => HourSpec,
  {
    now = 8,
    hours = 3,
    home = null as HomeBaseline | null,
    sun = (day: string) => [`${day}T07:00`, `${day}T18:00`] as [string, string],
  } = {},
) {
  const rows = DAYS.flatMap((day, d) =>
    Array.from({ length: 24 }, (_, h) => ({
      time: `${day}T${String(h).padStart(2, '0')}:00`,
      wind: 4,
      chance: 0,
      mm: 0,
      code: 0,
      uv: 0,
      ...spec(h, d === 0),
    })),
  );
  const current = rows[24 + now];
  if (!current) throw new Error('expected a current hour');
  const each = <T>(value: T) => DAYS.slice(1).map(() => value);
  const data: OpenMeteoData = {
    utc_offset_seconds: 0,
    current: {
      time: current.time,
      temperature_2m: current.t,
      apparent_temperature: current.t,
      wind_speed_10m: current.wind,
      wind_gusts_10m: current.gust,
      dewpoint_2m: 30,
      weather_code: current.code,
    },
    hourly: {
      time: rows.map((r) => r.time),
      temperature_2m: rows.map((r) => r.t),
      apparent_temperature: rows.map((r) => r.t),
      wind_speed_10m: rows.map((r) => r.wind),
      wind_gusts_10m: rows.map((r) => r.gust ?? null),
      precipitation_probability: rows.map((r) => r.chance),
      precipitation: rows.map((r) => r.mm),
      weather_code: rows.map((r) => r.code),
      dewpoint_2m: rows.map(() => 30),
      uv_index: rows.map((r) => r.uv),
    },
    daily: {
      time: DAYS.slice(1),
      sunrise: DAYS.slice(1).map((day) => sun(day)[0]),
      sunset: DAYS.slice(1).map((day) => sun(day)[1]),
      apparent_temperature_max: each(60),
      temperature_2m_max: each(60),
      temperature_2m_min: each(30),
      wind_speed_10m_max: each(5),
      precipitation_probability_max: each(0),
      weather_code: each(0),
    },
  };
  const thresholds = resolveThresholds(home, THRESHOLDS);
  const weather = buildWeatherFromData(data, thresholds, hours);
  const verdict = getRideVerdict(weather, thresholds);
  const today = weather.daily[0];
  if (!today) throw new Error('expected today');
  const kit = (mode: 'casual' | 'pro') => {
    const plan = getKitPlan(verdict.rated, mode, verdict.window, thresholds, hours);
    const items = [...plan.zones.flatMap((zone) => zone.items), ...plan.pack, ...plan.prep];
    return { items, labels: items.map((item) => item.label) };
  };
  return {
    verdict,
    today,
    kit,
    text: getVerdictDetail(verdict).text,
    reason: getDayConditionReason(today, 'fahrenheit', thresholds),
  };
}

describe('verdict audit', () => {
  it('calls refrozen rain icy, even for a winter rider', () => {
    const { verdict, text, reason, kit } = forecast(
      (h, yesterday) => (yesterday || h < 4 ? { t: 36, chance: 90, mm: 2, code: 63 } : { t: 29 }),
      { home: WINTER_HOME },
    );
    expect(verdict.condition).toBe('bad');
    expect(text).toBe('Icy roads.');
    expect(reason).toBe('Icy roads');
    expect(kit('casual').labels).not.toContain('Splash jacket');
  });

  it('keeps the ice until it thaws, not just for the morning', () => {
    // Rain until 4 AM, below freezing all day: 5 PM is as icy as 8 AM.
    const frozenDay = (thaw: number) =>
      forecast(
        (h, yesterday) =>
          yesterday || h < 4 ? { t: 36, chance: 90, mm: 2, code: 63 } : { t: h < thaw ? 30 : 38 },
        { home: WINTER_HOME },
      ).verdict;
    expect(frozenDay(24)).toMatchObject({ status: 'no', condition: 'bad' });
    expect(frozenDay(13)).toMatchObject({ status: 'yes', when: 'wait' });
    expect(frozenDay(13).window?.startHour).toBeGreaterThanOrEqual(13);
  });

  it('leaves a dry freeze rideable for a winter rider', () => {
    expect(forecast(() => ({ t: 29 }), { home: WINTER_HOME }).verdict.status).toBe('maybe');
  });

  it('doesn’t make cold rain of a cold dry start and a mild wet finish', () => {
    const { verdict, today } = forecast(
      (h) => (h < 11 ? { t: 44 } : { t: 56, chance: 50, mm: 0.5, code: 3 }),
      { now: 7, hours: 24 },
    );
    expect(verdict.condition).toBe('marginal');
    expect(today.condition).toBe('marginal');
  });

  it('finds the cold rain hours a fog code used to hide', () => {
    const { verdict, today, text } = forecast(
      (h) => (h < 14 ? { t: 33, code: 45 } : { t: 35, code: 51 }),
      { now: 8, hours: 24, home: WINTER_HOME },
    );
    expect(today.condition).toBe('bad');
    expect(verdict.condition).toBe('bad');
    expect(text).toBe('Near-freezing rain (35°F, 0%).');
  });

  it('isn’t a clear go while light rain is falling', () => {
    const { verdict, today, reason } = forecast(() => ({ t: 62, chance: 35, mm: 0.5, code: 61 }));
    expect(verdict).toMatchObject({ status: 'maybe', when: 'now' });
    expect(today.condition).toBe('marginal');
    expect(reason).toBe('Light rain');
  });

  it('prefers the dry hours after light rain lets up', () => {
    const { verdict } = forecast((h) => ({ t: 62, ...(h < 11 && { chance: 20, code: 61 }) }));
    expect(verdict).toMatchObject({ status: 'yes', when: 'later' });
    expect(verdict.window?.startHour).toBe(11);
  });

  it('weighs a milder hour over a few mph of wind, cold or hot', () => {
    const winter = forecast((h) => (h < 12 ? { t: 41, wind: 4 } : { t: 49, wind: 7 }), { now: 7 });
    expect(winter.verdict.window?.startHour).toBe(12);
    const heatwave = forecast((h) => (h < 11 ? { t: 96, wind: 7 } : { t: 108, wind: 4 }), {
      now: 7,
    });
    expect(heatwave.verdict.window?.startHour).toBe(7);
  });

  it('keeps ride windows when the sun sets after midnight', () => {
    const next = { [DAYS[1] ?? '']: DAYS[2], [DAYS[2] ?? '']: '2026-03-12' };
    const { verdict, today } = forecast(() => ({ t: 58 }), {
      sun: (day) => [`${day}T02:55`, `${next[day]}T00:03`],
    });
    expect(today.rideWindowUnavailable).toBeUndefined();
    expect(verdict).toMatchObject({ status: 'yes', when: 'now' });
    expect(today.daylight?.at(-1)?.hour).toBe(23);
  });
});

describe('kit audit', () => {
  // 60°F at 7 AM, 85°F by noon.
  const warmUp = (h: number) => ({ t: Math.min(85, 60 + Math.max(0, h - 7) * 5) });

  it('packs one jersey and one pair of arm warmers for a day that warms up', () => {
    const { labels } = forecast(warmUp, { now: 7, hours: 6 }).kit('pro');
    expect(labels.filter((label) => /jersey/i.test(label))).toEqual(['Lightweight jersey']);
    expect(labels.filter((label) => /arm warmers/i.test(label))).toEqual(['Arm warmers']);
    expect(labels).toContain('Gilet');
  });

  it('adds no extra layer to a day that starts warm and gets hot', () => {
    const { kit } = forecast((h) => ({ t: 76 + Math.max(0, h - 7) * 2 }), { now: 7, hours: 24 });
    expect(kit('casual').labels).not.toContain('Removable layer');
    expect(kit('pro').labels).not.toContain('Gilet');
  });

  it('adds a wind layer for gusts over a light wind', () => {
    const { items } = forecast(() => ({ t: 55, wind: 14, gust: 34 })).kit('casual');
    const layer = items.find((item) => item.label === 'Windbreaker');
    expect(layer?.reason && formatKitReason(layer.reason, 'fahrenheit')).toBe('34 mph gusts');
  });

  it('calls snow snow', () => {
    const { items } = forecast(() => ({ t: 28, chance: 80, mm: 1, code: 73 })).kit('casual');
    const jacket = items.find((item) => item.label === 'Rain jacket');
    expect(jacket?.reason && formatKitReason(jacket.reason, 'fahrenheit')).toBe(
      '80% chance of snow',
    );
  });

  it('wears sunglasses from the start', () => {
    const { items } = forecast((h) => ({ t: 72, uv: h < 10 ? 7 : 9 }), { now: 9 }).kit('casual');
    expect(items.find((item) => item.label === 'Sunglasses')).toMatchObject({ timing: null });
  });
});

describe('week reason audit', () => {
  it('names heavy rain in the cold', () => {
    const { today, reason } = forecast(() => ({ t: 44, chance: 85, mm: 3, code: 63 }));
    expect(today.condition).toBe('bad');
    expect(reason).toBe('Cold rain risk (44°, 85%)');
  });

  it('names a wind just over the line', () => {
    expect(forecast(() => ({ t: 65, wind: 15.3 })).reason).toBe('Windy (15 mph)');
  });
});
