import { CONDITION_DISPLAY, HEAT_INDEX_HAZARD, THRESHOLDS, type Thresholds } from './constants';
import {
  formatIssuesAsSentence,
  getVerdictLabel,
  lowerFirst,
  STATUS_MESSAGES as MSG,
} from './copy';
import { selectRideHours, type RideHours } from './gear';
import { describeNow, getMessage } from './ride-factors';
import { isDarkHour } from './ride-window';
import {
  calculateRideScore,
  conditionToStatus,
  evaluateColdRainHazard,
  evaluateCondition,
  getCurrentCondition,
  getOverallCondition,
  getWeatherColdRain,
  getWeatherHeatIndex,
  RANK,
  worseCondition,
} from './scoring';
import {
  getWeatherCodeCondition,
  getWeatherDescription,
  isSnowy,
  isThunderstorm,
  type Sky,
} from './weather-codes';
import { getVerdictSky, type SkyWeather } from './verdict-sky';

import { formatHourSpan, fullDayName, fullHourLabel } from '../utils/timeFormat';
import type { TempUnit } from '../utils/temperature';

import type { Condition, DailyWeather, RideStatus, VerdictMessage, Weather } from '@/types/weather';

/**
 * Which stretch of time the verdict rates:
 * - `now`: today's best window starts this hour
 * - `wait`: today's best window is later, and right now is a no-go
 * - `later`: today's best window is later, and right now is rideable too
 * - `tomorrow`: no daylight left today, so tomorrow's best window
 * - `current`: no window at all (missing data), so the current conditions
 */
type VerdictWhen = 'now' | 'wait' | 'later' | 'tomorrow' | 'current';

export interface RideVerdict {
  status: RideStatus;
  /** The five-level rating behind `status`, for colors that match the week list and chart. */
  condition: Condition;
  /** 0–10 ride score for the rated stretch. */
  score: number;
  message: VerdictMessage;
  when: VerdictWhen;
  /** The rated window's hours ([start, end), local), or null for `current`. */
  window: { startHour: number; endHour: number } | null;
  /** The conditions the verdict was worked out from, for callers that describe them. */
  rated: Weather;
  /**
   * The weather code to illustrate the verdict with: the window's, except while
   * waiting, when it's the current sky so the icon matches the view outside.
   */
  weatherCode: number | null;
  /** The current hour's rating, or null after dark, when "good now" would mislead. */
  nowCondition: Condition | null;
}

type DayWithWindow = DailyWeather & { rideWindow: NonNullable<DailyWeather['rideWindow']> };

const hasWindow = (day: DailyWeather | undefined): day is DayWithWindow => day?.rideWindow != null;

/**
 * The window's worst-case conditions as a `Weather`, so the existing rating,
 * scoring and copy apply unchanged. Temperature takes whichever end of the
 * window rates worse (the warm end on a tie, which reads naturally in "68°F,
 * sunny"). Cold rain and ice come from the window's own hours; an older cache
 * without them counts cold rain at the low end, so a warmer finish cannot
 * erase its hazard. Today's AQI carries over; tomorrow has no reading.
 */
function windowWeather(
  weather: Weather,
  day: DayWithWindow,
  isToday: boolean,
  thresholds: Thresholds,
): Weather {
  const { tempLow, tempHigh } = day.rideWindow;
  const coldRain =
    day.coldRain === undefined
      ? evaluateColdRainHazard(
          {
            temp: tempLow,
            rainChance: day.rainChance,
            precip: day.precipitation,
            code: day.weatherCode,
          },
          thresholds,
        )
      : null;
  const lowRank = Math.min(
    RANK[evaluateCondition(tempLow, 'temperature', thresholds)],
    coldRain ? RANK[coldRain] : RANK.good,
  );
  const highRank = RANK[evaluateCondition(tempHigh, 'temperature', thresholds)];
  const temperature = lowRank < highRank ? tempLow : tempHigh;
  return {
    ...weather,
    temperature,
    feelsLike: temperature,
    windSpeed: day.windSpeed,
    windGust: day.windGust,
    rainChance: day.rainChance,
    precipitation: day.precipitation ?? null,
    dewpoint: day.dewpoint ?? weather.dewpoint,
    // The window's hourly peak, not its temperature and dew point paired.
    heatIndex: day.heatIndexMax,
    coldRain: day.coldRain,
    icy: day.icy,
    weatherCode: day.weatherCode,
    hasThunderstorms: isThunderstorm(day.weatherCode),
    condition: day.weatherCode == null ? weather.condition : getWeatherDescription(day.weatherCode),
    aqi: isToday ? weather.aqi : null,
  };
}

const windowRange = ({ startHour, endHour }: { startHour: number; endHour: number }): string =>
  formatHourSpan(startHour, endHour);

/** Timing chip for the rated window; none when the best window is already underway. */
function windowTiming(
  when: VerdictWhen,
  condition: Condition,
  window: { startHour: number; endHour: number },
  betterTomorrow: { startHour: number; endHour: number } | null,
): string | null {
  const status = conditionToStatus(condition);
  if (when === 'tomorrow') return MSG.TOMORROW_WINDOW(windowRange(window));
  // Waiting, the headline already names the start ("Ride at 2 PM").
  if (when === 'wait') return MSG.UNTIL(fullHourLabel(window.endHour));
  // On a "no" day the later window isn't a recommendation, but riders who have
  // to go (and riders in climates with long no-go seasons) still need to know
  // when it's least rough, so it's named without calling it good.
  // A window rated bad still holds the day's worst hours (late in the day every
  // remaining window can overlap them), so it isn't named; tomorrow's is, if better.
  if (when === 'later') {
    const range = windowRange(window);
    if (status !== 'no') return MSG.BEST_WINDOW(range);
    if (condition !== 'bad') return MSG.LEAST_BAD_WINDOW(range);
    return betterTomorrow ? MSG.BETTER_TOMORROW(windowRange(betterTomorrow)) : null;
  }
  return null;
}

/** Tomorrow's window, when it rates better than `condition`. */
function getBetterTomorrowWindow(
  weather: Weather,
  tomorrow: DailyWeather | undefined,
  condition: Condition,
  thresholds: Thresholds,
): { startHour: number; endHour: number } | null {
  if (!hasWindow(tomorrow) || tomorrow.alert) return null;
  const tomorrowCondition = getOverallCondition(
    windowWeather(weather, tomorrow, false, thresholds),
    thresholds,
  );
  if (RANK[tomorrowCondition] <= RANK[condition]) return null;
  return { startHour: tomorrow.rideWindow.startHour, endHour: tomorrow.rideWindow.endHour };
}

// The same single star as a thunderstorm.
const ALERT_SCORE = 1;

/** The window's rating: its conditions, then what they can't show. */
function rateWindow(rated: Weather, day: DailyWeather, thresholds: Thresholds): Condition {
  if (day.alert) return 'bad';
  const condition = getOverallCondition(rated, thresholds);
  // Setting out into rain that's already falling is never a clear go.
  return day.startsInRain ? worseCondition(condition, 'marginal') : condition;
}

/** An extreme alert's verdict names the alert alone, on the home card and the widget. */
const alertMessage = (event: string): VerdictMessage => ({
  lead: MSG.EXTREME_ALERT(event),
  issues: [],
  timing: null,
  now: null,
});

/** Why to wait: an extreme alert that ends before the window, else the conditions outside. */
const describeWait = (weather: Weather, thresholds: Thresholds, tempUnit: TempUnit): string =>
  weather.hourly[0]?.alert ? MSG.EXTREME_ALERT_NOW : describeNow(weather, thresholds, tempUnit);

/** The home scene for one hour of the chart: its sky, and whether the cat sits it out. */
export function getHourScene(
  condition: Condition,
  weather: SkyWeather & Pick<Weather, 'weatherCode'>,
  thresholds: Thresholds = THRESHOLDS,
): { sky: Sky | null; parked: boolean } {
  const status = conditionToStatus(condition);
  return {
    sky: getVerdictSky(status, false, weather.weatherCode, weather, thresholds),
    parked: status === 'no',
  };
}

/**
 * The home screen and widget verdict. Rates the day's best ride window rather
 * than the current hour: a wet 7 AM no longer brands a dry afternoon a
 * "Wrench day", and a calm 10 PM no longer says "Send it" in the dark. With
 * no daylight left today it rates tomorrow's best window instead.
 */
export function getRideVerdict(
  weather: Weather,
  thresholds: Thresholds = THRESHOLDS,
  tempUnit: TempUnit = 'fahrenheit',
): RideVerdict {
  const [today, tomorrow] = weather.daily;
  let target: DayWithWindow | null = null;
  if (hasWindow(today)) target = today;
  else if (hasWindow(tomorrow)) target = tomorrow;

  const alertNow = weather.hourly[0]?.alert;
  const nowRating = alertNow ? 'bad' : getCurrentCondition(weather, thresholds);
  const nowCondition = isDarkHour(weather.hourly[0]?.hour, weather.daylight) ? null : nowRating;

  if (!target) {
    const condition = nowRating;
    const status = conditionToStatus(condition);
    return {
      status,
      condition,
      score: alertNow ? ALERT_SCORE : calculateRideScore(weather, thresholds, status),
      message: alertNow
        ? alertMessage(alertNow)
        : getMessage(weather, status, thresholds, tempUnit),
      when: 'current',
      window: null,
      rated: weather,
      weatherCode: weather.weatherCode,
      nowCondition,
    };
  }

  const isToday = target === today;
  const window = {
    startHour: target.rideWindow.startHour,
    endHour: target.rideWindow.endHour,
  };
  let when: VerdictWhen = 'tomorrow';
  if (isToday) when = window.startHour === weather.hourly[0]?.hour ? 'now' : 'later';

  const rated = windowWeather(weather, target, isToday, thresholds);
  const condition = rateWindow(rated, target, thresholds);
  const status = conditionToStatus(condition);
  // A good later window while it's pouring now reads as "go ride" to anyone
  // looking out the window, so the verdict says to wait and names why.
  if (when === 'later' && status !== 'no' && conditionToStatus(nowRating) === 'no') when = 'wait';
  const { alert } = target;
  // The window replaces "improves around…" timing, which described the
  // current hour's trajectory rather than the stretch being rated.
  const windowMessage = (): VerdictMessage => ({
    ...getMessage(rated, status, thresholds, tempUnit),
    timing: windowTiming(
      when,
      condition,
      window,
      when === 'later' && condition === 'bad'
        ? getBetterTomorrowWindow(weather, tomorrow, condition, thresholds)
        : null,
    ),
    now: when === 'wait' ? describeWait(weather, thresholds, tempUnit) : null,
  });
  return {
    status,
    condition,
    score: alert ? ALERT_SCORE : calculateRideScore(rated, thresholds, status),
    message: alert ? alertMessage(alert) : windowMessage(),
    when,
    window,
    rated,
    weatherCode: when === 'wait' ? weather.weatherCode : rated.weatherCode,
    nowCondition,
  };
}

/**
 * Whether a verdict's scene is after dark: it shows the rated window's sky, or the
 * one outside now while waiting.
 */
export function isVerdictDark(
  { when, window }: RideVerdict,
  weather: Pick<Weather, 'hourly' | 'daylight'>,
): boolean {
  const hour = when === 'wait' || !window ? weather.hourly[0]?.hour : window.startHour;
  return isDarkHour(hour, weather.daylight);
}

/** The home card's sentence, in the pieces it's lettered in. */
export interface VerdictDetail {
  /** What's wrong outside, while waiting: "Right now: rain expected (95%)." */
  now: string | null;
  /** The hours `text` describes: "2 PM–5 PM", "Good now, best 2 PM–5 PM". */
  time: string | null;
  /** The conditions on a ride day, else what's wrong. */
  text: string;
}

/** Which hours the verdict's conditions belong to; null when it recommends none. */
function verdictTime({ when, window, status, condition, nowCondition }: RideVerdict) {
  if (!window) return null;
  const range = windowRange(window);
  if (status === 'no') {
    // Same rule as `windowTiming`: a window rated bad isn't named.
    return condition === 'bad' || when === 'now' ? null : MSG.LEAST_BAD_WINDOW(range);
  }
  if (when === 'now') return MSG.NOW_TILL(fullHourLabel(window.endHour));
  if (when === 'later' && nowCondition) {
    return MSG.NOW_BUT_BEST(CONDITION_DISPLAY[nowCondition], range);
  }
  return range;
}

/**
 * The home card's detail line. It leads with the hours it describes: under
 * "52° Portland", a bare "66°F, mostly clear" read as the weather outside.
 */
export function getVerdictDetail(verdict: RideVerdict): VerdictDetail {
  const { status, message } = verdict;
  // With no single issue to name (a thunderstorm, say), the lead is a full
  // sentence ("Thunderstorms expected. Stay off the road.") and says why.
  const text =
    status === 'yes' ? message.lead : formatIssuesAsSentence(message.issues) || message.lead;
  const time = verdictTime(verdict);
  return {
    now: message.now ? MSG.RIGHT_NOW(lowerFirst(message.now)) : null,
    time,
    text: time ? lowerFirst(text) : text,
  };
}

/** The first day after the rated one that's worth a ride: "Next good ride: Saturday, 8 AM–11 AM". */
export function getNextGoodRide(
  daily: readonly DailyWeather[],
  { status, when }: Pick<RideVerdict, 'status' | 'when'>,
): string | null {
  if (status !== 'no') return null;
  const ratedIdx = when === 'tomorrow' ? 1 : 0;
  for (const [index, day] of daily.entries()) {
    if (index <= ratedIdx || !hasWindow(day) || conditionToStatus(day.condition) !== 'yes')
      continue;
    return MSG.NEXT_GOOD_RIDE(fullDayName(day.date, index), windowRange(day.rideWindow));
  }
  return null;
}

/** The verdict's headline; in the wait state it names when to head out ("Coffee till 2 PM"). */
export function getRideVerdictLabel(
  verdict: RideVerdict,
  location = '',
  thresholds: Thresholds = THRESHOLDS,
): string {
  const waitFrom =
    verdict.when === 'wait' && verdict.window ? fullHourLabel(verdict.window.startHour) : null;
  const daysAhead = verdict.when === 'tomorrow' ? 1 : 0;
  const hazardous = verdict.status === 'no' && isHazardous(verdict, thresholds);
  return getVerdictLabel(verdict.status, location, { waitFrom, daysAhead, hazardous });
}

/**
 * Whether a no-go day is dangerous rather than just unpleasant: a storm, ice,
 * snow, cold rain, heat, bad air, an active alert, or anything rated bad.
 */
function isHazardous(
  { condition, rated }: Pick<RideVerdict, 'condition' | 'rated'>,
  thresholds: Thresholds,
): boolean {
  const { temperature, weatherCode, aqi } = rated;
  return (
    condition === 'bad' ||
    rated.hasThunderstorms ||
    (rated.nwsAlerts?.length ?? 0) > 0 ||
    getWeatherCodeCondition(weatherCode) === 'bad' ||
    isSnowy(temperature, weatherCode) ||
    getWeatherColdRain(rated, thresholds) != null ||
    RANK[evaluateCondition(temperature, 'temperature', thresholds)] <= RANK.poor ||
    (getWeatherHeatIndex(rated) ?? 0) >= HEAT_INDEX_HAZARD.WARNING ||
    (aqi != null && RANK[evaluateCondition(aqi, 'aqi', thresholds)] <= RANK.poor)
  );
}

/**
 * The kit section's heading. The kit dresses for the rated window, so it says
 * when that is; on a no-go day it's advice for riding anyway, not a nudge to
 * go, and it only jokes about that when the day isn't dangerous.
 */
export function getRideKitTitle(
  verdict: Pick<RideVerdict, 'status' | 'when' | 'condition' | 'rated'>,
  thresholds: Thresholds = THRESHOLDS,
): string {
  if (verdict.status === 'no') {
    return isHazardous(verdict, thresholds) ? MSG.KIT_ANYWAY : MSG.KIT_SICKOS;
  }
  if (verdict.when === 'tomorrow') return MSG.KIT_TOMORROW;
  return MSG.KIT_TODAY;
}

/** How many midnights lie between now and a picked window's start. */
function daysFromNow({ hourly }: Weather, { startIndex = 0 }: RideHours): number {
  const upTo = hourly.slice(0, startIndex + 1);
  return upTo.filter((hour, i) => i > 0 && hour.hour < (upTo[i - 1]?.hour ?? 0)).length;
}

/**
 * Heading for a rider-selected window in the hourly chart: names the chosen
 * start hour, or its day past today ("Tomorrow’s kit"), so scrubbing the chart
 * visibly updates the kit heading.
 */
export function getCustomKitTitle(
  weather: Weather,
  rideHours: RideHours,
  defaultWindowHours?: number,
): string {
  const hours = selectRideHours(weather, rideHours, defaultWindowHours);
  const noGo = hours.some((h) => conditionToStatus(h.condition) === 'no');
  const daysOut = daysFromNow(weather, rideHours);
  if (daysOut > 0) {
    const day = fullDayName(weather.daily[daysOut]?.date ?? '', daysOut);
    return noGo ? MSG.KIT_ANYWAY_ON(day) : MSG.KIT_FOR_DAY(day);
  }
  const startLabel = fullHourLabel(rideHours.startHour);
  return noGo ? MSG.KIT_ANYWAY_AT(startLabel) : MSG.KIT_FOR_HOUR(startLabel);
}
