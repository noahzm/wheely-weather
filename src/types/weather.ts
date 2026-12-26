export type Condition = 'good' | 'fair' | 'marginal' | 'poor' | 'bad';
export type RideStatus = 'yes' | 'maybe' | 'no';
export type MetricType =
  'temperature' | 'windSpeed' | 'windGust' | 'rainChance' | 'aqi' | 'dewpoint' | 'uv';

export interface HourlyWeather {
  hour: number;
  temperature: number;
  feelsLike: number;
  windSpeed: number;
  windGust: number | null;
  /** Forecast wind bearing in degrees (0–360), when the provider supplies it. */
  windDirection?: number | null;
  rainChance: number;
  /** Expected precipitation for the hour (mm), when the provider supplies it. */
  precipitation?: number | null;
  dewpoint: number | null;
  weatherCode: number | null;
  uv?: number | null;
  /** Today's current AQI, folded into this hour's rating (see applyAirQualityToToday). */
  aqi?: number | null;
  /** Rain from the hours before has frozen on the road (see isRefrozen). */
  icy?: boolean;
  /** The extreme alert in force this hour, folded into its rating (see applyExtremeAlerts). */
  alert?: string;
  condition: Condition;
}

/** The worst cold rain hour of a ride window, rated on that hour's own numbers. */
export interface ColdRainHour {
  condition: Condition;
  temperature: number;
  rainChance: number;
  snowy: boolean;
}

export interface DailyWeather {
  date: Date | string;
  high: number;
  low: number;
  rideWindow?: {
    startHour: number;
    endHour: number;
    tempLow: number;
    tempHigh: number;
  };
  rideWindowUnavailable?: boolean;
  feelsLike?: number | null;
  dewpoint?: number | null;
  windSpeed: number;
  windGust: number | null;
  rainChance: number;
  /** Heaviest expected hourly precipitation (mm) in the ride window, when known. */
  precipitation?: number | null;
  /** Highest UV index in the ride window, for the kit's sunscreen; absent in older caches. */
  uvMax?: number | null;
  /** Highest hourly heat index in the ride window (°F); absent in older caches. */
  heatIndexMax?: number | null;
  /** Worst cold rain hour in the ride window, null when none; absent in older caches. */
  coldRain?: ColdRainHour | null;
  /** Some hour of the ride window has ice on the road from earlier rain. */
  icy?: boolean;
  /** It's raining now, and still will be when the ride window starts. */
  startsInRain?: boolean;
  /** Today's current AQI, folded into today's rating (see applyAirQualityToToday). */
  aqi?: number | null;
  /** The extreme alert covering the ride window, folded into its rating (see applyExtremeAlerts). */
  alert?: string;
  weatherCode: number | null;
  condition: Condition;
  /**
   * Each daylight hour (sunrise to sunset), rated like the hourly chart's
   * hours, for the week list's daylight strip. Absent when the forecast ends
   * before the day's sunset, and in caches written before it existed.
   */
  daylight?: DaylightHour[];
}

export interface DaylightHour {
  hour: number;
  /** Null for an hour of today that ended before the forecast's first hour. */
  condition: Condition | null;
  /** Already over (today only). */
  isPast?: boolean;
}

export interface DaylightWindow {
  sunriseHour: number;
  sunsetHour: number;
}

export interface WeatherAlert {
  type: string;
  severity: 'warning' | 'extreme';
  /**
   * The issuer's own top severity. `severity` paints its "severe" tier (flood
   * watches, winter storms) as extreme too; only this one forces a no-go.
   */
  topSeverity?: boolean;
  event?: string;
  headline?: string;
  description?: string;
  instruction?: string;
  expires?: string;
  detailsUrl?: string;
  message?: string;
  icon?: string;
}

export interface Weather {
  temperature: number;
  feelsLike: number;
  windSpeed: number;
  windGust: number | null;
  windDirection?: number | null;
  rainChance: number;
  /** Expected precipitation this hour (mm), when known; caps the rain rating. */
  precipitation?: number | null;
  weatherCode: number | null;
  hasThunderstorms: boolean;
  condition: string;
  dewpoint: number;
  /**
   * The heat index to rate, when it isn't simply worked out from temperature
   * and dew point: a ride window's hourly peak, which its hottest and muggiest
   * hours (rated apart) can overstate when they don't coincide.
   */
  heatIndex?: number | null;
  /**
   * The cold rain to rate, when it isn't simply worked out from temperature
   * and rain: a ride window's worst hour, or null when none has any. A cold dry
   * start and a mild wet finish aren't cold rain.
   */
  coldRain?: ColdRainHour | null;
  /** Rain from the hours before has frozen on the road. */
  icy?: boolean;
  /** When `hourly` starts (epoch ms), to place alerts' end times. */
  asOf?: number;
  aqi: number | null;
  uvIndex?: number | null;
  uvIndexDailyMax?: number | null;
  hourly: HourlyWeather[];
  pastHourly: HourlyWeather[];
  daily: DailyWeather[];
  sunrise?: string | null;
  sunset?: string | null;
  daylight?: DaylightWindow | null;
  nwsAlerts?: WeatherAlert[];
}

/** Structured verdict copy: a short lead line plus issue labels rendered as chips. */
export interface VerdictMessage {
  lead: string;
  issues: string[];
  /** Improvement timing (e.g. "Clears by 3 PM"), shown as a chip when present. */
  timing: string | null;
  /** What's wrong right now, when the verdict says to wait for a later window. */
  now?: string | null;
}

export interface RideFactor {
  type: MetricType | 'weatherCode';
  label: string;
  value: string;
  condition: Condition;
}

export interface GearTipItem {
  slot?: string;
  /**
   * A wind-blocking outer layer (jacket, gilet, windbreaker). A kit needs only
   * one: an add-on's is dropped when the kit already has one.
   */
  outer?: boolean;
  icon: string;
  label: string;
}

export interface GearTip {
  items: GearTipItem[];
}

export interface GearSuggestion {
  items: GearTipItem[];
  /** Core outfit: slotted items plus base temperature-tip accessories. */
  wear: GearTipItem[];
  /** Conditional add-ons to pack (rain shell, sunscreen, removable layer). */
  bring: GearTipItem[];
}

export interface ForecastExtras {
  aqi: number | null;
  nwsAlerts: WeatherAlert[];
}

export interface LocationSearchResult {
  lat: number;
  lon: number;
  label: string;
  displayName?: string;
}

export type MockScenario = 'ride' | 'maybe' | 'rest' | 'alert' | 'wait' | 'heat';

/**
 * A rider's home-climate baseline: representative *warm* exposure at home, used
 * to estimate heat/humidity acclimatization. Derived from recent weather because
 * the body acclimatizes to recent exposure (~weeks), not annual normals.
 */
export interface HomeBaseline {
  warmTemp: number;
  warmDewpoint: number;
  /**
   * Representative *cool* daytime temperature at home (°F). Optional: baselines
   * cached before cold acclimatization existed lack it and get no cold shift.
   */
  coolTemp?: number;
}
