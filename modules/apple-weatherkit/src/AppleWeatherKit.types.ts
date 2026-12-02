// Mirrors src/services/weatherService.ts's `OpenMeteoData` wire shape, except
// `weather_code: number` (a WMO int) is replaced by `condition: string`
// (WeatherKit's raw `WeatherCondition.rawValue`) — the WMO translation happens
// in src/domain/weatherkit-codes.ts, applied by weatherService.ios.ts.
interface WeatherKitCurrent {
  time: string;
  temperature_2m: number;
  apparent_temperature: number;
  wind_speed_10m: number;
  wind_gusts_10m: number | null;
  dewpoint_2m: number;
  condition: string;
  wind_direction_10m: number;
}

interface WeatherKitHourly {
  time: string[];
  temperature_2m: number[];
  apparent_temperature: number[];
  wind_speed_10m: number[];
  wind_gusts_10m: (number | null)[];
  /** Forecast wind bearing in degrees. Absent before the native rebuild. */
  wind_direction_10m?: (number | null)[];
  precipitation_probability: number[];
  /** Expected liquid-equivalent amount per hour, mm. Absent before build 18. */
  precipitation?: number[];
  condition: string[];
  dewpoint_2m: number[];
  uv_index: number[];
}

interface WeatherKitDaily {
  time: string[];
  sunrise: string[];
  sunset: string[];
  apparent_temperature_max: number[];
  temperature_2m_max: number[];
  temperature_2m_min: number[];
  wind_speed_10m_max: number[];
  wind_gusts_10m_max: (number | null)[];
  precipitation_probability_max: number[];
  condition: string[];
  uv_index_max: number[];
}

export interface WeatherKitForecastResult {
  utc_offset_seconds: number;
  current: WeatherKitCurrent;
  hourly: WeatherKitHourly;
  daily: WeatherKitDaily;
}

export interface WeatherKitAlert {
  summary: string;
  severity: string;
  source: string;
  region: string | null;
  detailsURL: string;
  expirationDate: string;
}

export interface WeatherKitAttribution {
  logoLightURL: string;
  logoDarkURL: string;
  legalPageURL: string;
}

/** The reverse-geocoded placemark fields the app names places with. */
export interface WeatherKitPlace {
  /** Neighborhood or borough when Apple Maps has one. Absent before the native rebuild. */
  subLocality?: string | null;
  locality: string | null;
  subAdministrativeArea: string | null;
  administrativeArea: string | null;
  isoCountryCode: string | null;
}
