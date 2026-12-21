import { needsLocationLabelRepair } from '@/utils/locationTitle';
import { resolveThresholds } from '../domain/acclimatization';

import {
  DEFAULT_NIGHT_RIDING,
  DEFAULT_RIDE_DURATION,
  RIDE_DURATION_VALUES,
  type ExposureLevel,
  type RideDuration,
} from '@/types/settings';
import type { HomeBaseline, Weather } from '@/types/weather';

import type { ForecastSnapshot } from './forecastSnapshot';
import type { LocationSource, SavedLocation } from './locationStorage';

// v4 discards windows picked before current observations were merged into
// the hourly forecast. Those derived ratings cannot be repaired from the
// disk payload, which does not retain the raw forecast.
const FORECAST_CACHE_VERSION = 4;
// Cached content is only a bridge until the background refresh lands; when
// offline, 6h-old data still beats a spinner, but older than that the "Now"
// marker and hourly window drift too far to trust.
export const FORECAST_CACHE_TTL_MS = 6 * 60 * 60 * 1000;

export interface CachedForecast {
  snapshot: ForecastSnapshot;
  savedLocation: SavedLocation;
}

interface ForecastCachePayload {
  version: number;
  fetchedAt: number;
  location: SavedLocation;
  locationName: string;
  source: Exclude<ForecastSnapshot['source'], 'mock'>;
  homeBaseline: HomeBaseline | null;
  homeLocation: { lat: number; lon: number } | null;
  exposureLevel: ExposureLevel;
  rideDuration: RideDuration;
  nightRiding?: boolean;
  utcOffsetSeconds?: number;
  weather: Weather;
}

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

const isLocationSource = (value: unknown): value is LocationSource =>
  value === 'manual' || value === 'device';

const isExposureLevel = (value: unknown): value is ExposureLevel =>
  value === 'indoor' || value === 'moderate' || value === 'high';

const isRideDuration = (value: unknown): value is RideDuration =>
  typeof value === 'string' && (RIDE_DURATION_VALUES as readonly string[]).includes(value);

function isCoordinatesOrNull(value: unknown): value is { lat: number; lon: number } | null {
  if (value === null) return true;
  if (!value || typeof value !== 'object') return false;
  const record = value as Record<string, unknown>;
  return isFiniteNumber(record.lat) && isFiniteNumber(record.lon);
}

function isSavedLocation(value: unknown): value is SavedLocation {
  if (!value || typeof value !== 'object') return false;
  const record = value as Record<string, unknown>;
  return (
    isFiniteNumber(record.lat) &&
    isFiniteNumber(record.lon) &&
    isLocationSource(record.source) &&
    (record.name === null || typeof record.name === 'string')
  );
}

function isHomeBaseline(value: unknown): value is HomeBaseline | null {
  if (value === null) return true;
  if (!value || typeof value !== 'object') return false;
  const record = value as Record<string, unknown>;
  return (
    isFiniteNumber(record.warmTemp) &&
    isFiniteNumber(record.warmDewpoint) &&
    (record.coolTemp === undefined || isFiniteNumber(record.coolTemp))
  );
}

// Spot-checks the fields the UI reads unconditionally; the version key guards
// against schema drift, so this only needs to reject truncated/corrupt payloads.
function isWeatherShape(value: unknown): value is Weather {
  if (!value || typeof value !== 'object') return false;
  const record = value as Record<string, unknown>;
  return (
    isFiniteNumber(record.temperature) &&
    isFiniteNumber(record.feelsLike) &&
    isFiniteNumber(record.windSpeed) &&
    typeof record.condition === 'string' &&
    Array.isArray(record.hourly) &&
    Array.isArray(record.pastHourly) &&
    Array.isArray(record.daily)
  );
}

function isForecastCachePayload(value: unknown): value is ForecastCachePayload {
  if (!value || typeof value !== 'object') return false;
  const record = value as Record<string, unknown>;
  return (
    record.version === FORECAST_CACHE_VERSION &&
    isFiniteNumber(record.fetchedAt) &&
    isSavedLocation(record.location) &&
    typeof record.locationName === 'string' &&
    isLocationSource(record.source) &&
    isHomeBaseline(record.homeBaseline) &&
    isCoordinatesOrNull(record.homeLocation) &&
    isExposureLevel(record.exposureLevel) &&
    isRideDuration(record.rideDuration) &&
    (record.nightRiding === undefined || typeof record.nightRiding === 'boolean') &&
    (record.utcOffsetSeconds === undefined || isFiniteNumber(record.utcOffsetSeconds)) &&
    isWeatherShape(record.weather)
  );
}

const sameLocation = (a: SavedLocation, b: SavedLocation) =>
  a.lat === b.lat && a.lon === b.lon && a.source === b.source;

/**
 * Serializes a snapshot for caching. Returns null for mock snapshots (never
 * cached). Thresholds are intentionally NOT serialized: they contain Infinity
 * (JSON.stringify turns it into null) and are cheap to rebuild from the
 * baseline on decode.
 */
export function encodeForecastCache(
  snapshot: ForecastSnapshot,
  savedLocation: SavedLocation,
): string | null {
  if (snapshot.mockScenario !== null || snapshot.source === 'mock') return null;
  const homeLocation = snapshot.acclimatization.homeLocation
    ? {
        lat: snapshot.acclimatization.homeLocation.lat,
        lon: snapshot.acclimatization.homeLocation.lon,
      }
    : null;
  const payload: ForecastCachePayload = {
    version: FORECAST_CACHE_VERSION,
    fetchedAt: snapshot.lastUpdated.getTime(),
    location: savedLocation,
    locationName: snapshot.location,
    source: snapshot.source,
    homeBaseline: snapshot.acclimatization.homeBaseline,
    homeLocation,
    exposureLevel: snapshot.acclimatization.exposureLevel,
    rideDuration: snapshot.rideDuration ?? DEFAULT_RIDE_DURATION,
    nightRiding: snapshot.nightRiding ?? DEFAULT_NIGHT_RIDING,
    utcOffsetSeconds: snapshot.utcOffsetSeconds,
    weather: snapshot.weather,
  };
  return JSON.stringify(payload);
}

/**
 * Parses a cached payload back into a snapshot, returning null for anything
 * not worth showing: corrupt JSON, wrong version, expired or future-dated
 * entries, or a cache written for a different location than the current one.
 */
export function decodeForecastCache(
  raw: string | null,
  currentLocation: SavedLocation | null,
  now: number = Date.now(),
): CachedForecast | null {
  if (!raw || !currentLocation) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isForecastCachePayload(parsed)) return null;

  const age = now - parsed.fetchedAt;
  if (age < 0 || age > FORECAST_CACHE_TTL_MS) return null;
  if (!sameLocation(parsed.location, currentLocation)) return null;

  const { homeBaseline, homeLocation, exposureLevel, rideDuration, nightRiding } = parsed;
  // A successful Apple lookup can be newer than the original name still
  // on disk. Keep that correction offline; accept explicit new labels.
  const currentName = currentLocation.name;
  const useCurrent =
    currentName && currentName !== parsed.location.name && !needsLocationLabelRepair(currentName);
  return {
    savedLocation: useCurrent ? currentLocation : parsed.location,
    snapshot: {
      weather: parsed.weather,
      location: useCurrent ? currentName : parsed.locationName,
      lastUpdated: new Date(parsed.fetchedAt),
      isManualLocation: parsed.source === 'manual',
      isDeviceLocation: parsed.source === 'device',
      mockScenario: null,
      source: parsed.source,
      rideDuration,
      nightRiding: nightRiding ?? DEFAULT_NIGHT_RIDING,
      utcOffsetSeconds: parsed.utcOffsetSeconds,
      acclimatization: {
        homeBaseline,
        homeLocation,
        // Must use the cached exposure level: the payload's per-hour conditions
        // were rated with it, so rebuilding on the default would pair correctly
        // rated weather with thresholds up to 7°F off.
        thresholds: resolveThresholds(homeBaseline, undefined, exposureLevel),
        exposureLevel,
      },
    },
  };
}
