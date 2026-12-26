import type { Thresholds } from './constants';
import { applyRideWindow, hoursFromDaylight, selectBestRideWindow } from './ride-window';

import type { DailyWeather, HourlyWeather, Weather, WeatherAlert } from '@/types/weather';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const FALLBACK_NAME = 'Extreme weather alert';

/** An extreme alert's name and end (epoch ms). */
interface ActiveAlert {
  event: string;
  until: number;
}

function toActiveAlert({ event, expires }: WeatherAlert, endOfToday: number): ActiveAlert {
  const until = expires ? Date.parse(expires) : Number.NaN;
  // Without an end time, it says nothing about tomorrow.
  return { event: event ?? FALLBACK_NAME, until: Number.isNaN(until) ? endOfToday : until };
}

/** The day on its best window of the same length within `hours`, or null when none fits. */
function moveWindow(
  day: DailyWeather,
  hours: HourlyWeather[],
  { daylight }: Weather,
  thresholds: Thresholds,
): DailyWeather | null {
  if (!day.rideWindow) return null;
  const length = day.rideWindow.endHour - day.rideWindow.startHour;
  const window = selectBestRideWindow(
    hours.map((hour) => ({
      ...hour,
      precipitation: hour.precipitation ?? null,
      darkness: daylight ? hoursFromDaylight(hour.hour, daylight) : 0,
    })),
    thresholds,
    length,
    length,
  );
  return window && applyRideWindow(day, window);
}

/**
 * Rates every hour and ride window an extreme alert covers `bad`, so the
 * verdict, chart, week list and widget all say no together, each keeping the
 * alert's name to give as the reason. Only the issuer's top severity counts
 * (`topSeverity`): a tornado warning, not a flood watch. A window that starts
 * after the alert ends keeps its rating, and a day whose window the alert covers
 * moves to the best one after it, if the day has room (tornado warnings last
 * under an hour). Returns the weather unchanged when there is none.
 */
export function applyExtremeAlerts(weather: Weather, thresholds: Thresholds): Weather {
  const top = (weather.nwsAlerts ?? []).filter((alert) => alert.topSeverity);
  if (top.length === 0) return weather;

  const start = weather.asOf ?? Math.floor(Date.now() / HOUR_MS) * HOUR_MS;
  const midnight = start - (weather.hourly[0]?.hour ?? 0) * HOUR_MS;
  const alerts = top.map((alert) => toActiveAlert(alert, midnight + DAY_MS));
  const alertAt = (time: number): string | undefined =>
    alerts.find(({ until }) => time < until)?.event;

  const hourly = weather.hourly.map((hour, index) => {
    const alert = alertAt(start + index * HOUR_MS);
    return alert ? { ...hour, alert, condition: 'bad' as const } : hour;
  });
  const daily = weather.daily.map((day, index) => {
    const dayStart = midnight + index * DAY_MS;
    const windowStart = dayStart + (day.rideWindow?.startHour ?? 12) * HOUR_MS;
    const alert = alertAt(Math.max(start, windowStart));
    const clearHours = hourly.filter(
      (hour, i) =>
        !hour.alert &&
        Math.floor((start + i * HOUR_MS - midnight) / DAY_MS) === index &&
        day.daylight?.some((h) => h.hour === hour.hour),
    );
    const moved = alert ? moveWindow(day, clearHours, weather, thresholds) : null;
    return {
      ...(moved ?? day),
      ...(alert && !moved && { alert, condition: 'bad' as const }),
      ...(day.daylight && {
        daylight: day.daylight.map((h) =>
          h.isPast || h.condition == null || !alertAt(dayStart + h.hour * HOUR_MS)
            ? h
            : { ...h, condition: 'bad' as const },
        ),
      }),
    };
  });
  return { ...weather, hourly, daily };
}
