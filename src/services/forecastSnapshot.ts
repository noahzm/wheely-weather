import {
  REQUEST_TIMEOUT_ERROR,
  buildWeatherFromData,
  type OpenMeteoData,
} from '@/services/weatherService';
import { getForecastSource } from '@/services/forecastSource';
import { fetchLocationName } from '@/services/locationGeocoding';
import { buildMockWeather, getMockLocationLabel } from '@/services/mockWeather';
import { getHomeBaseline, type HomeBaseline } from '@/services/homeClimate';
import type { SavedLocation } from '@/services/locationStorage';
import { THRESHOLDS, resolveThresholds } from '@/domain';
import {
  DEFAULT_EXPOSURE_LEVEL,
  DEFAULT_NIGHT_RIDING,
  DEFAULT_RIDE_DURATION,
  RIDE_DURATION_HOURS,
  type ExposureLevel,
  type RideDuration,
} from '@/types/settings';
import type { ForecastExtras, Weather } from '@/types/weather';

export interface AcclimatizationContext {
  homeBaseline: HomeBaseline | null;
  thresholds: typeof THRESHOLDS;
  /**
   * The exposure level `thresholds` were resolved with. Kept on the snapshot so
   * anything that rebuilds thresholds from `homeBaseline` — notably the forecast
   * cache decoder — reproduces the same dials instead of silently falling back
   * to the 'moderate' default.
   */
  exposureLevel: ExposureLevel;
  /**
   * Coordinates of the home location `homeBaseline` came from (null when no
   * home was set), so cache lookups can tell when the rider changed home.
   */
  homeLocation?: { lat: number; lon: number } | null;
}

export interface ForecastSnapshot {
  weather: Weather;
  location: string;
  lastUpdated: Date;
  isManualLocation: boolean;
  isDeviceLocation: boolean;
  mockScenario: string | null;
  source: 'manual' | 'device' | 'mock';
  acclimatization: AcclimatizationContext;
  /**
   * The ride duration `weather` was built with, so `upcomingForecasts` can
   * re-rate the hours ahead with the same window length.
   */
  rideDuration?: RideDuration;
  /** Whether `weather` was built with night riding enabled. */
  nightRiding?: boolean;
  /** The place's UTC offset, for alert times. Absent for mocks. */
  utcOffsetSeconds?: number;
  /**
   * The payload `weather` was parsed from, so the widget can rate the hours
   * ahead (`forecastFromHour`). Memory only: the disk cache doesn't store it,
   * and mocks have none.
   */
  forecastData?: OpenMeteoData;
}

interface ForecastSnapshotResult {
  snapshot: ForecastSnapshot;
  /**
   * Slower, non-critical enrichments (AQI, NWS alerts) that must not hold up
   * first paint. Resolves null when there is nothing to merge (mock data).
   * Never rejects.
   */
  extras: Promise<ForecastExtras | null>;
}

async function fetchSafeLocationName(location: SavedLocation) {
  if (location.name) return location.name;
  return fetchLocationName(location.lat, location.lon)
    .then((name) => name ?? 'Your Location')
    .catch(() => 'Your Location');
}

/**
 * Loads a complete forecast snapshot for a location, querying weather data,
 * home-climate baseline, and location reverse geocoding in parallel.
 *
 * Slower enrichments (AQI and NWS/WeatherKit alerts) are returned as an un-awaited
 * promise inside `extras` so they can resolve and merge after initial render.
 *
 * `maxAgeMs` lets a load that only re-rates or revisits a place reuse a forecast
 * downloaded that recently; by default every call downloads a new one.
 */
export async function getForecastSnapshot({
  savedLocation,
  homeLocation = null,
  exposureLevel = DEFAULT_EXPOSURE_LEVEL,
  rideDuration = DEFAULT_RIDE_DURATION,
  nightRiding = DEFAULT_NIGHT_RIDING,
  mockScenario = null,
  maxAgeMs = 0,
}: {
  savedLocation: SavedLocation | null;
  homeLocation?: SavedLocation | null;
  exposureLevel?: ExposureLevel;
  rideDuration?: RideDuration;
  nightRiding?: boolean;
  mockScenario?: string | null;
  maxAgeMs?: number;
}): Promise<ForecastSnapshotResult> {
  if (mockScenario) {
    const weather = buildMockWeather(mockScenario, RIDE_DURATION_HOURS[rideDuration], nightRiding);
    if (!weather) throw new Error(`Unknown mock scenario: ${mockScenario}`);
    return {
      snapshot: {
        weather,
        location: getMockLocationLabel(mockScenario) ?? 'Mock location',
        lastUpdated: new Date(),
        isManualLocation: false,
        isDeviceLocation: false,
        mockScenario,
        source: 'mock',
        rideDuration,
        nightRiding,
        // Mocks bypass acclimatization so fixtures rate against the base thresholds.
        acclimatization: {
          homeBaseline: null,
          thresholds: THRESHOLDS,
          exposureLevel: DEFAULT_EXPOSURE_LEVEL,
          homeLocation: null,
        },
      },
      // Mock fixtures carry their own alerts inside `weather`; nothing to merge.
      extras: Promise.resolve(null),
    };
  }

  if (!savedLocation) {
    throw new Error('Location required');
  }

  // Everything network-bound starts at once: the raw forecast (the long pole),
  // the home-climate baseline (usually an AsyncStorage cache hit) that the
  // condition ratings need, the reverse-geocoded name, and the non-critical
  // extras — which are intentionally NOT awaited so they can land after first
  // paint via the returned promise.
  const source = getForecastSource(savedLocation.lat, savedLocation.lon, maxAgeMs);
  const [data, homeBaseline, locationName] = await Promise.all([
    source.data,
    getHomeBaseline(homeLocation),
    fetchSafeLocationName(savedLocation),
  ]);
  const thresholds = resolveThresholds(homeBaseline, THRESHOLDS, exposureLevel);
  const weather = buildWeatherFromData(
    data,
    thresholds,
    RIDE_DURATION_HOURS[rideDuration],
    nightRiding,
  );

  return {
    snapshot: {
      weather,
      location: locationName,
      // When it was downloaded, so a reused forecast still goes stale on time.
      lastUpdated: new Date(source.fetchedAt),
      isManualLocation: savedLocation.source === 'manual',
      isDeviceLocation: savedLocation.source === 'device',
      mockScenario,
      source: savedLocation.source,
      acclimatization: {
        homeBaseline,
        thresholds,
        exposureLevel,
        homeLocation: homeLocation ? { lat: homeLocation.lat, lon: homeLocation.lon } : null,
      },
      rideDuration,
      nightRiding,
      utcOffsetSeconds: data.utc_offset_seconds,
      forecastData: data,
    },
    extras: source.extras,
  };
}

// WeatherKit's `networkError` (WDSClientErrors code 0, e.g. "A server with the
// specified hostname could not be found"), as the native module words it: the
// device is offline, like a fetch TypeError (WHEELY-WEATHER-H).
const WEATHERKIT_NETWORK_ERROR = '(WeatherDaemon.WDSClientErrors 0)';

/**
 * Classifies an error into a user-facing error kind ('network' or 'default')
 * so the error state card can present appropriate recovery actions.
 */
export function getForecastErrorKind(err: unknown) {
  const maybeError = err as { message?: unknown } | undefined;
  const message = typeof maybeError?.message === 'string' ? maybeError.message : '';
  const isNetworkError =
    err instanceof TypeError ||
    message === REQUEST_TIMEOUT_ERROR ||
    message.includes(WEATHERKIT_NETWORK_ERROR);
  return isNetworkError ? 'network' : 'default';
}
