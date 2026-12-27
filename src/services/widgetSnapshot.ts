import {
  formatIssuesAsSentence,
  formatKitReason,
  formatKitTiming,
  getKitPlan,
  getRideVerdict,
  getRideVerdictLabel,
  isVerdictDark,
  type KitPlanItem,
  type RideHours,
  type RideVerdict,
} from '@/domain';
import { resolveKitIcon } from '@/components/wheely/kit-icon-keys';
import { applyAirQualityToToday } from '@/domain/air-quality';
import { applyExtremeAlerts } from '@/domain/extreme-alerts';
import type { Thresholds } from '@/domain/constants';
import { getVerdictSky } from '@/domain/verdict-sky';
import type { Sky } from '@/domain/weather-codes';
import type { ForecastSnapshot } from '@/services/forecastSnapshot';
import { buildWeatherFromData, forecastFromHour } from '@/services/weatherParsing';
import {
  DEFAULT_NIGHT_RIDING,
  DEFAULT_RIDE_DURATION,
  RIDE_DURATION_HOURS,
  type GearMode,
} from '@/types/settings';
import type { Condition, RideStatus, Weather } from '@/types/weather';

import { formatWidgetLocation } from '@/utils/locationTitle';
import { scoreToStars } from '@/utils/starRating';
import { formatTemperature, type TempUnit } from '@/utils/temperature';
import { formatCompactHourSpan, formatHourSpan } from '@/utils/timeFormat';
import { weatherSfSymbol } from '@/utils/weatherSymbols';

export type WidgetKitKind = 'wear' | 'pack' | 'prep';

/** One clothing or gear item shown in the large home screen widget. */
export interface WidgetKitItem {
  label: string;
  /** SF Symbol for tinted home screens, and where `icon` has no drawing. */
  symbol: string;
  /** The app's drawn kit icon (`kit-<name>` in the widget's assets), when it has one. */
  icon?: string;
  kind: WidgetKitKind;
  note?: string;
}

/** A pinned place offered in the widget's Edit Widget picker. */
export interface WidgetPinnedPlace {
  id: string;
  name: string;
}

/** Stable identifier shared between pinned-place widgets and stored snapshots. */
export function widgetPlaceId(coords: { lat: number; lon: number }): string {
  return `${coords.lat.toFixed(4)},${coords.lon.toFixed(4)}`;
}

/** One verdict as the widget shows it. */
interface WidgetVerdict {
  status: RideStatus;
  /** The rating behind `status`, so the widget's color matches the card. */
  condition: Condition;
  headline: string;
  detail: string;
  /** Shorter 1-line detail for the small widget, avoiding mid-word truncation. */
  shortDetail: string;
  /** 0–5 star rating matching the home screen's verdict sticker. */
  stars: number;
  temperature: string;
  symbol: string;
  /** Bad now but good later today, so the widget uses the wait color. */
  waiting: boolean;
  /** The home screen's sky for this verdict: the rated window's, or the one outside while waiting. */
  sky: Sky | null;
  /** The hour the sky belongs to is after dark, as at home. */
  night: boolean;
  /** Human-readable span of the rated ride window ("2 PM–5 PM"), for the large widget's kit header. */
  windowSpan: string | null;
  /** Recommended ride window bounds (ISO 8601) for highlighting the medium/large hour strip. */
  windowStart: string | null;
  windowEnd: string | null;
  /** Compact kit summary for the large widget. */
  kit: WidgetKitItem[];
}

/** A verdict the widget switches to at `at` (ISO 8601). */
export interface UpcomingVerdict extends WidgetVerdict {
  at: string;
  /**
   * That hour rated on its own, for the medium widget's hour strip. The
   * verdict fields rate the day's best window as of that hour, so they can't
   * say how the hour itself is.
   */
  hourCondition: Condition | null;
}

/**
 * What the iOS home screen widget shows. The widget can't run the TypeScript
 * scoring, so the app rates the forecast and hands over display-ready strings.
 * Field names are decoded by `targets/widget/WheelyWidget.swift` — keep in sync.
 */
export interface WidgetSnapshot extends WidgetVerdict {
  location: string;
  /** Following the device's location, so the widget shows the location arrow. */
  isCurrentLocation: boolean;
  /** When the forecast was fetched (ISO 8601), so the widget can flag stale data. */
  updatedAt: string;
  /** The place's offset from UTC, so the hour strip reads in its time, not the phone's. */
  utcOffsetSeconds: number | null;
  /**
   * The verdict for each of the next hours, rated from this same forecast as
   * the app would rate it then. The widget only updates when the app runs, so
   * without these a morning check left it gray from mid-morning on. Empty for a
   * snapshot restored from disk, which has no raw forecast to re-rate.
   */
  upcoming: UpcomingVerdict[];
}

/**
 * How many hours ahead the widget's timeline reaches: 18 keeps the medium
 * widget's 6-hour strip full for 12 hours without a refresh and rides out an
 * overnight gap between background wakes.
 */
export const WIDGET_HOURS_AHEAD = 18;
// Each projected verdict only inspects today and tomorrow (`getRideVerdict`).
const WIDGET_PROJECTION_DAYS = 2;
const HOUR_MS = 60 * 60 * 1000;
const MAX_WIDGET_KIT_ITEMS = 5;

const KIT_SF_SYMBOLS: Readonly<Record<string, string>> = {
  WoolCap: 'thermometer.snowflake',
  Balaclava: 'thermometer.snowflake',
  Glasses: 'sunglasses.fill',
  CyclingGlasses: 'sunglasses.fill',
  Gilet: 'wind',
  Windbreaker: 'wind',
  Jacket: 'wind',
  Layers: 'wind',
  Hand: 'hand.raised.fill',
  CyclingGloves: 'hand.raised.fill',
  Pants: 'figure.outdoor.cycle',
  Shorts: 'figure.outdoor.cycle',
  CasualShorts: 'figure.outdoor.cycle',
  BibShorts: 'figure.outdoor.cycle',
  BibTights: 'figure.outdoor.cycle',
  KneeWarmers: 'figure.outdoor.cycle',
  ShoeCovers: 'shoe.fill',
  Footprints: 'shoe.fill',
  Sunscreen: 'sun.max.fill',
  RainJacket: 'umbrella.fill',
  Umbrella: 'umbrella.fill',
  CloudRain: 'umbrella.fill',
  Wind: 'wind',
  Sun: 'sun.max.fill',
  Thermometer: 'thermometer.medium',
  Snowflake: 'snowflake',
};

function kitSfSymbol(icon: string, kind: WidgetKitKind): string {
  const mapped = KIT_SF_SYMBOLS[icon];
  if (mapped) return mapped;
  if (kind === 'pack') return 'umbrella.fill';
  if (kind === 'prep') return 'sun.max.fill';
  return 'tshirt.fill';
}

function toWidgetKitItem(
  item: KitPlanItem,
  kind: WidgetKitKind,
  tempUnit: TempUnit,
): WidgetKitItem {
  const drawn = resolveKitIcon(item.icon);
  let note: string | undefined;
  if (item.timing) note = formatKitTiming(item.timing);
  else if (item.reason) note = formatKitReason(item.reason, tempUnit);
  return {
    label: item.label,
    symbol: kitSfSymbol(item.icon, kind),
    ...(drawn.kind === 'kit' ? { icon: drawn.name } : {}),
    kind,
    ...(note ? { note } : {}),
  };
}

function buildWidgetKit(
  weather: Weather,
  verdict: RideVerdict,
  options: {
    thresholds: Thresholds;
    tempUnit: TempUnit;
    gearMode: GearMode;
    windowHours?: number;
  },
): WidgetKitItem[] {
  const rideHours: RideHours | null = verdict.window
    ? { ...verdict.window, tomorrow: verdict.when === 'tomorrow' }
    : null;
  const plan = getKitPlan(
    weather,
    options.gearMode,
    rideHours,
    options.thresholds,
    options.windowHours,
  );
  const pack = plan.pack.map((item) => toWidgetKitItem(item, 'pack', options.tempUnit));
  const prep = plan.prep.map((item) => toWidgetKitItem(item, 'prep', options.tempUnit));
  const worn = plan.zones.flatMap((zone) =>
    zone.items.map((item) => toWidgetKitItem(item, 'wear', options.tempUnit)),
  );
  // Reserve room for pack/prep essentials so rain gear and sunscreen aren't
  // crowded out by multi-layer cold kits.
  const extras = [...pack.slice(0, 1), ...prep.slice(0, 1)];
  const wornBudget = Math.max(0, MAX_WIDGET_KIT_ITEMS - extras.length);
  return [...worn.slice(0, wornBudget), ...extras].slice(0, MAX_WIDGET_KIT_ITEMS);
}

/** The one line of reasoning a widget has room for. */
function widgetDetail(verdict: RideVerdict): string {
  const { status, message, rated } = verdict;
  // Waiting, the headline already says when ("Coffee till 2 PM"), so the line
  // says why ("Now: rain expected (90%)"). Otherwise: when to go if the best
  // window isn't now ("Best 2 PM–5 PM", "Tomorrow 9 AM–12 PM"), else the sky on
  // a ride day, else what's wrong.
  if (message.now) return `Now: ${message.now.charAt(0).toLowerCase()}${message.now.slice(1)}`;
  if (message.timing) return message.timing;
  return status === 'yes'
    ? rated.condition
    : formatIssuesAsSentence(message.issues) || message.lead;
}

/**
 * The timing with its span said the short way ("Tomorrow 12–3 PM"), which fits
 * the small widget on one line where "12 PM–3 PM" broke in the middle.
 */
function compactTiming({ window }: RideVerdict, timing: string): string {
  if (!window) return timing;
  const { startHour, endHour } = window;
  return timing.replace(
    formatHourSpan(startHour, endHour),
    formatCompactHourSpan(startHour, endHour),
  );
}

/** Shorter detail for the small widget so 2-line headlines don't truncate numbers. */
function widgetShortDetail(verdict: RideVerdict): string {
  const { status, message, rated } = verdict;
  if (message.now) return message.now;
  if (message.timing) return compactTiming(verdict, message.timing);
  if (status === 'yes') return rated.condition;
  const primary = message.issues[0];
  return primary ?? message.lead;
}

function localDateKey(date: Date | string | undefined): string | null {
  if (!date) return null;
  if (typeof date === 'string') return date.slice(0, 10);
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function windowBoundsIso(
  weather: Weather,
  verdict: RideVerdict,
  utcOffsetSeconds: number | undefined,
): { windowStart: string | null; windowEnd: string | null } {
  if (verdict.status === 'no' || !verdict.window || utcOffsetSeconds == null) {
    return { windowStart: null, windowEnd: null };
  }
  const day = verdict.when === 'tomorrow' ? weather.daily[1] : weather.daily[0];
  const dateStr = localDateKey(day?.date);
  if (!dateStr) return { windowStart: null, windowEnd: null };
  const midnightMs = Date.parse(`${dateStr}T00:00:00Z`);
  if (!Number.isFinite(midnightMs)) return { windowStart: null, windowEnd: null };
  const { startHour, endHour } = verdict.window;
  const adjustedEnd = endHour <= startHour ? endHour + 24 : endHour;
  const offsetMs = utcOffsetSeconds * 1000;
  return {
    windowStart: new Date(midnightMs + startHour * HOUR_MS - offsetMs).toISOString(),
    windowEnd: new Date(midnightMs + adjustedEnd * HOUR_MS - offsetMs).toISOString(),
  };
}

function formatWindowSpan(verdict: RideVerdict): string | null {
  if (!verdict.window) return null;
  const span = formatHourSpan(verdict.window.startHour, verdict.window.endHour);
  return verdict.when === 'tomorrow' ? `Tomorrow ${span}` : span;
}

interface BuildVerdictOptions {
  location: string;
  thresholds: Thresholds;
  tempUnit: TempUnit;
  gearMode: GearMode;
  windowHours?: number;
  utcOffsetSeconds?: number;
}

function buildVerdict(weather: Weather, options: BuildVerdictOptions): WidgetVerdict {
  const verdict = getRideVerdict(weather, options.thresholds, options.tempUnit);
  const { windowStart, windowEnd } = windowBoundsIso(weather, verdict, options.utcOffsetSeconds);
  const waiting = verdict.when === 'wait';
  return {
    status: verdict.status,
    condition: verdict.condition,
    headline: getRideVerdictLabel(verdict, options.location, options.thresholds),
    detail: widgetDetail(verdict),
    shortDetail: widgetShortDetail(verdict),
    stars: scoreToStars(verdict.score),
    temperature: formatTemperature(weather.temperature, options.tempUnit),
    symbol: weatherSfSymbol(verdict.weatherCode),
    waiting,
    sky: getVerdictSky(
      // It's a no-go outside while waiting, whatever the later window rates.
      waiting ? 'no' : verdict.status,
      false,
      verdict.weatherCode,
      waiting ? weather : verdict.rated,
      options.thresholds,
    ),
    night: isVerdictDark(verdict, weather),
    windowSpan: formatWindowSpan(verdict),
    windowStart,
    windowEnd,
    // Dressed from the rated window's conditions, like the home card's kit.
    kit: buildWidgetKit(verdict.rated, verdict, options),
  };
}

function instantForLocalHour(
  time: string | undefined,
  utcOffsetSeconds: number | undefined,
  fallback: Date,
): Date {
  if (!time) return fallback;
  const ms = Date.parse(`${time.slice(0, 16)}:00Z`);
  return Number.isFinite(ms) ? new Date(ms - (utcOffsetSeconds ?? 0) * 1000) : fallback;
}

/**
 * The snapshot's forecast as it will read at each of the next `hours` hours
 * (`forecastFromHour`), with today's AQI carried over only for hours on the
 * same local day (midnight drops stale AQI rather than stamping yesterday's
 * air onto tomorrow). Each entry's `at` is computed in the forecast location's
 * timezone offset so half-hour/45-minute zones align on the exact hour.
 */
export function upcomingForecasts(
  snapshot: ForecastSnapshot,
  hours: number = WIDGET_HOURS_AHEAD,
): { at: Date; weather: Weather }[] {
  const data = snapshot.forecastData;
  if (!data) return [];
  const { thresholds } = snapshot.acclimatization;
  const windowHours = RIDE_DURATION_HOURS[snapshot.rideDuration ?? DEFAULT_RIDE_DURATION];
  const nightRiding = snapshot.nightRiding ?? DEFAULT_NIGHT_RIDING;
  const { aqi, nwsAlerts } = snapshot.weather;
  const fetchedDate = data.current?.time?.slice(0, 10);
  const topOfHour = new Date(snapshot.lastUpdated);
  topOfHour.setMinutes(0, 0, 0);
  const upcoming: { at: Date; weather: Weather }[] = [];
  for (let k = 1; k <= hours; k++) {
    const later = forecastFromHour(data, k, WIDGET_PROJECTION_DAYS);
    if (!later) break;
    const sameDay = fetchedDate != null && later.current?.time?.slice(0, 10) === fetchedDate;
    const weather = applyAirQualityToToday(
      applyExtremeAlerts(
        {
          ...buildWeatherFromData(later, thresholds, windowHours, nightRiding),
          aqi: sameDay ? aqi : null,
          nwsAlerts,
        },
        thresholds,
      ),
      thresholds,
    );
    const fallbackAt = new Date(topOfHour.getTime() + k * HOUR_MS);
    upcoming.push({
      at: instantForLocalHour(later.current?.time, data.utc_offset_seconds, fallbackAt),
      weather,
    });
  }
  return upcoming;
}

/** Builds the widget payload, mirroring the home screen's verdict card. Mock previews return null. */
export function buildWidgetSnapshot(
  snapshot: ForecastSnapshot,
  tempUnit: TempUnit,
  gearMode: GearMode = 'casual',
): WidgetSnapshot | null {
  if (snapshot.mockScenario) return null;
  const { weather, location } = snapshot;
  const { thresholds } = snapshot.acclimatization;
  const windowHours = RIDE_DURATION_HOURS[snapshot.rideDuration ?? DEFAULT_RIDE_DURATION];
  const options: BuildVerdictOptions = {
    location,
    thresholds,
    tempUnit,
    gearMode,
    windowHours,
    utcOffsetSeconds: snapshot.forecastData?.utc_offset_seconds,
  };
  return {
    ...buildVerdict(weather, options),
    location: formatWidgetLocation(location),
    isCurrentLocation: snapshot.isDeviceLocation,
    updatedAt: snapshot.lastUpdated.toISOString(),
    utcOffsetSeconds: options.utcOffsetSeconds ?? null,
    upcoming: upcomingForecasts(snapshot).map(({ at, weather: later }) => ({
      at: at.toISOString(),
      ...buildVerdict(later, options),
      // The forecast's first hour is the one starting at `at`.
      hourCondition: later.hourly[0]?.condition ?? null,
    })),
  };
}
