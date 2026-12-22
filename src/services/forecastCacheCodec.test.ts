import { describe, it, expect } from 'vitest';

import { resolveThresholds } from '../domain/acclimatization';
import { THRESHOLDS } from '../domain/constants';

import {
  FORECAST_CACHE_TTL_MS,
  decodeForecastCache,
  encodeForecastCache,
} from './forecastCacheCodec';
import type { ForecastSnapshot } from './forecastSnapshot';
import type { SavedLocation } from './locationStorage';
import { buildMockWeather } from './mockWeather';

const NOW = 1_750_000_000_000;
const LOCATION: SavedLocation = { lat: 45.5, lon: -122.6, name: 'Portland', source: 'manual' };
const GULF_BASELINE = { warmTemp: 95, warmDewpoint: 78 };

function buildSnapshot(overrides: Partial<ForecastSnapshot> = {}): ForecastSnapshot {
  const weather = buildMockWeather('ride');
  if (!weather) throw new Error('mock weather fixture missing');
  return {
    weather,
    location: 'Portland',
    lastUpdated: new Date(NOW),
    isManualLocation: true,
    isDeviceLocation: false,
    mockScenario: null,
    source: 'manual',
    acclimatization: { homeBaseline: null, thresholds: THRESHOLDS, exposureLevel: 'moderate' },
    ...overrides,
  };
}

describe('encodeForecastCache', () => {
  it('refuses to cache mock snapshots', () => {
    expect(encodeForecastCache(buildSnapshot({ mockScenario: 'ride' }), LOCATION)).toBeNull();
    expect(encodeForecastCache(buildSnapshot({ source: 'mock' }), LOCATION)).toBeNull();
  });

  it('produces valid JSON for live snapshots', () => {
    const encoded = encodeForecastCache(buildSnapshot(), LOCATION);
    expect(encoded).toBeTypeOf('string');
    const parsed: unknown = JSON.parse(encoded ?? 'null');
    expect(parsed).toBeTruthy();
  });
});

describe('decodeForecastCache', () => {
  it('rejects windows cached before observed hazards were included in window selection', () => {
    const encoded = encodeForecastCache(buildSnapshot(), LOCATION);
    const previous: unknown = JSON.parse(encoded ?? '{}');
    const oldCache = JSON.stringify({ ...(previous as Record<string, unknown>), version: 3 });

    expect(decodeForecastCache(oldCache, LOCATION, NOW + 1000)).toBeNull();
  });

  it('round-trips a live snapshot', () => {
    const snapshot = buildSnapshot();
    const encoded = encodeForecastCache(snapshot, LOCATION);
    const decoded = decodeForecastCache(encoded, LOCATION, NOW + 1000);

    expect(decoded).not.toBeNull();
    expect(decoded?.savedLocation).toEqual(LOCATION);
    expect(decoded?.snapshot.location).toBe('Portland');
    expect(decoded?.snapshot.source).toBe('manual');
    expect(decoded?.snapshot.isManualLocation).toBe(true);
    expect(decoded?.snapshot.isDeviceLocation).toBe(false);
    expect(decoded?.snapshot.mockScenario).toBeNull();
    expect(decoded?.snapshot.weather.temperature).toBe(snapshot.weather.temperature);
    expect(decoded?.snapshot.weather.hourly).toHaveLength(snapshot.weather.hourly.length);
    expect(decoded?.snapshot.weather.daily).toHaveLength(snapshot.weather.daily.length);
  });

  it('keeps the place’s UTC offset, and reads caches without one', () => {
    const roundTrip = (utcOffsetSeconds?: number) =>
      decodeForecastCache(
        encodeForecastCache(buildSnapshot({ utcOffsetSeconds }), LOCATION),
        LOCATION,
        NOW + 1000,
      );
    expect(roundTrip(-18_000)?.snapshot.utcOffsetSeconds).toBe(-18_000);
    expect(roundTrip()).not.toBeNull();
    expect(roundTrip()?.snapshot.utcOffsetSeconds).toBeUndefined();
  });

  it('uses a corrected saved label with the existing forecast', () => {
    const old = {
      lat: 35.8,
      lon: -78.63,
      name: 'Georgetown, Raleigh, USA',
      source: 'manual',
    } as const;
    const corrected = { ...old, name: 'Raleigh, NC' };
    const encoded = encodeForecastCache(buildSnapshot({ location: old.name }), old);
    expect(decodeForecastCache(encoded, corrected, NOW + 1000)).toMatchObject({
      savedLocation: corrected,
      snapshot: { location: corrected.name },
    });
  });

  it('revives lastUpdated as a Date preserving the fetch time', () => {
    const encoded = encodeForecastCache(buildSnapshot(), LOCATION);
    const decoded = decodeForecastCache(encoded, LOCATION, NOW + 1000);
    expect(decoded?.snapshot.lastUpdated).toBeInstanceOf(Date);
    expect(decoded?.snapshot.lastUpdated.getTime()).toBe(NOW);
  });

  it('rebuilds thresholds from the cached baseline instead of deserializing them', () => {
    const withBaseline = buildSnapshot({
      acclimatization: {
        homeBaseline: GULF_BASELINE,
        thresholds: resolveThresholds(GULF_BASELINE),
        exposureLevel: 'moderate',
      },
    });
    const decoded = decodeForecastCache(
      encodeForecastCache(withBaseline, LOCATION),
      LOCATION,
      NOW + 1000,
    );
    expect(decoded?.snapshot.acclimatization.homeBaseline).toEqual(GULF_BASELINE);
    expect(decoded?.snapshot.acclimatization.thresholds).toEqual(resolveThresholds(GULF_BASELINE));

    const withoutBaseline = decodeForecastCache(
      encodeForecastCache(buildSnapshot(), LOCATION),
      LOCATION,
      NOW + 1000,
    );
    expect(withoutBaseline?.snapshot.acclimatization.thresholds).toEqual(THRESHOLDS);
  });

  // Regression: decode used to drop the exposure level and rebuild thresholds on
  // the 'moderate' default, pairing correctly-rated weather with dials up to 7°F
  // off for anyone who had picked 'indoor' or 'high'.
  it.each(['indoor', 'high'] as const)(
    'rebuilds thresholds with the cached %s exposure level, not the default',
    (exposureLevel) => {
      const snapshot = buildSnapshot({
        acclimatization: {
          homeBaseline: GULF_BASELINE,
          thresholds: resolveThresholds(GULF_BASELINE, undefined, exposureLevel),
          exposureLevel,
        },
      });
      const decoded = decodeForecastCache(
        encodeForecastCache(snapshot, LOCATION),
        LOCATION,
        NOW + 1000,
      );
      expect(decoded?.snapshot.acclimatization.exposureLevel).toBe(exposureLevel);
      expect(decoded?.snapshot.acclimatization.thresholds).toEqual(
        resolveThresholds(GULF_BASELINE, undefined, exposureLevel),
      );
      expect(decoded?.snapshot.acclimatization.thresholds).not.toEqual(
        resolveThresholds(GULF_BASELINE),
      );
    },
  );

  it('rejects a payload with a missing or unknown exposure level', () => {
    const encoded = encodeForecastCache(buildSnapshot(), LOCATION) ?? '';
    const parsed = JSON.parse(encoded) as Record<string, unknown>;
    const missing: Record<string, unknown> = { ...parsed };
    delete missing.exposureLevel;
    expect(decodeForecastCache(JSON.stringify(missing), LOCATION, NOW + 1000)).toBeNull();
    expect(
      decodeForecastCache(
        JSON.stringify({ ...parsed, exposureLevel: 'sweltering' }),
        LOCATION,
        NOW + 1000,
      ),
    ).toBeNull();
  });

  it('rejects entries older than the TTL or from the future', () => {
    const encoded = encodeForecastCache(buildSnapshot(), LOCATION);
    expect(decodeForecastCache(encoded, LOCATION, NOW + FORECAST_CACHE_TTL_MS)).not.toBeNull();
    expect(decodeForecastCache(encoded, LOCATION, NOW + FORECAST_CACHE_TTL_MS + 1)).toBeNull();
    expect(decodeForecastCache(encoded, LOCATION, NOW - 1)).toBeNull();
  });

  it('rejects a cache written for a different location', () => {
    const encoded = encodeForecastCache(buildSnapshot(), LOCATION);
    const elsewhere: SavedLocation = { ...LOCATION, lat: 40.7 };
    const otherSource: SavedLocation = { ...LOCATION, source: 'device' };
    expect(decodeForecastCache(encoded, elsewhere, NOW + 1000)).toBeNull();
    expect(decodeForecastCache(encoded, otherSource, NOW + 1000)).toBeNull();
    expect(decodeForecastCache(encoded, null, NOW + 1000)).toBeNull();
  });

  it('rejects missing, corrupt, or wrong-version payloads', () => {
    expect(decodeForecastCache(null, LOCATION, NOW)).toBeNull();
    expect(decodeForecastCache('not json{', LOCATION, NOW)).toBeNull();
    expect(decodeForecastCache('{"half": true}', LOCATION, NOW)).toBeNull();

    const encoded = encodeForecastCache(buildSnapshot(), LOCATION) ?? '';
    const tampered = JSON.stringify({
      ...(JSON.parse(encoded) as Record<string, unknown>),
      version: 99,
    });
    expect(decodeForecastCache(tampered, LOCATION, NOW + 1000)).toBeNull();
  });

  it('round-trips rideDuration, nightRiding, and homeLocation and defaults omitted flags', () => {
    const withSettings = buildSnapshot({
      rideDuration: 'allDay',
      nightRiding: true,
      acclimatization: {
        homeBaseline: GULF_BASELINE,
        thresholds: resolveThresholds(GULF_BASELINE),
        exposureLevel: 'moderate',
        homeLocation: { lat: 29.95, lon: -90.07 },
      },
    });
    const decoded = decodeForecastCache(
      encodeForecastCache(withSettings, LOCATION),
      LOCATION,
      NOW + 1000,
    );
    expect(decoded?.snapshot.rideDuration).toBe('allDay');
    expect(decoded?.snapshot.nightRiding).toBe(true);
    expect(decoded?.snapshot.acclimatization.homeLocation).toEqual({ lat: 29.95, lon: -90.07 });

    const legacyRaw = encodeForecastCache(buildSnapshot(), LOCATION) ?? '';
    const legacyParsed = JSON.parse(legacyRaw) as Record<string, unknown>;
    delete legacyParsed.nightRiding;
    const defaulted = decodeForecastCache(JSON.stringify(legacyParsed), LOCATION, NOW + 1000);
    expect(defaulted?.snapshot.rideDuration).toBe('3h');
    expect(defaulted?.snapshot.nightRiding).toBe(false);
    expect(defaulted?.snapshot.acclimatization.homeLocation).toBeNull();
  });

  it('rejects a payload with an invalid rideDuration, nightRiding, or homeLocation', () => {
    const encoded = encodeForecastCache(buildSnapshot(), LOCATION) ?? '';
    const parsed = JSON.parse(encoded) as Record<string, unknown>;
    expect(
      decodeForecastCache(JSON.stringify({ ...parsed, rideDuration: '12h' }), LOCATION, NOW + 1000),
    ).toBeNull();
    expect(
      decodeForecastCache(JSON.stringify({ ...parsed, nightRiding: 'yes' }), LOCATION, NOW + 1000),
    ).toBeNull();
    expect(
      decodeForecastCache(
        JSON.stringify({ ...parsed, homeLocation: { lat: 'bad', lon: 0 } }),
        LOCATION,
        NOW + 1000,
      ),
    ).toBeNull();
    expect(
      decodeForecastCache(
        JSON.stringify({ ...parsed, homeLocation: 'portland' }),
        LOCATION,
        NOW + 1000,
      ),
    ).toBeNull();
  });

  it('rejects a payload whose weather is truncated', () => {
    const encoded = encodeForecastCache(buildSnapshot(), LOCATION) ?? '';
    const parsed = JSON.parse(encoded) as Record<string, unknown>;
    const gutted = JSON.stringify({ ...parsed, weather: { temperature: 70 } });
    expect(decodeForecastCache(gutted, LOCATION, NOW + 1000)).toBeNull();
  });
});
