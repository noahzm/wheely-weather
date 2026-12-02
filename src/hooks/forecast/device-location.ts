import { Platform } from 'react-native';
import * as Location from 'expo-location';

import { withTimeout } from '@/services/http';
import { saveLocation, type SavedLocation } from '@/services/locationStorage';
import { hasMovedSignificantly, type Coords } from '@/utils/geo';

// Says where to turn access back on, not just that it's off.
export const LOCATION_DENIED_MESSAGE =
  Platform.OS === 'web'
    ? 'Location is blocked for this site. Allow it in your browser settings, or search for a city.'
    : 'Location is off for Wheely Weather. Turn it on in Settings, or search for a city.';
export const LOCATION_UNAVAILABLE_MESSAGE =
  'Couldn’t find your location. Check that Location Services is on, or search for a city.';
export const LOCATION_INSECURE_MESSAGE =
  'Location requires a secure connection (HTTPS). Search for a city instead.';

export function isWebInsecureContext(): boolean {
  return Platform.OS === 'web' && !globalThis.isSecureContext;
}

let lastKnownDeviceFix: SavedLocation | null = null;

export function getLastKnownDeviceLocation(): SavedLocation | null {
  return lastKnownDeviceFix;
}

export function setLastKnownDeviceLocation(fix: SavedLocation | null): void {
  if (fix?.source === 'device') {
    lastKnownDeviceFix = fix;
  }
}

/** Why a device fix could not be produced, so callers can say what to do next. */
export type DeviceLocationResult =
  { kind: 'located'; location: SavedLocation } | { kind: 'denied' } | { kind: 'unavailable' };

/** Message for a failed device fix; the insecure-context case is handled before any lookup. */
export function deviceLocationErrorMessage(kind: 'denied' | 'unavailable'): string {
  return kind === 'denied' ? LOCATION_DENIED_MESSAGE : LOCATION_UNAVAILABLE_MESSAGE;
}

// A fresh fix normally lands in a few seconds. Without a ceiling, a device (or
// simulator) with no position leaves the caller waiting forever with no message.
const DEVICE_FIX_TIMEOUT_MS = 10_000;

// A position iOS already has (from any app, or our own watch) is as good as a
// new fix when accurate enough to place the rider in the right neighborhood,
// and it's instant — no GPS spin-up.
const RECENT_FIX_MAX_AGE_MS = 5 * 60 * 1000;
const RECENT_FIX_MIN_ACCURACY_M = 300;

async function readRecentPosition(): Promise<Coords | null> {
  const position = await Location.getLastKnownPositionAsync({
    maxAge: RECENT_FIX_MAX_AGE_MS,
    requiredAccuracy: RECENT_FIX_MIN_ACCURACY_M,
  }).catch(() => null);
  return position ? { lat: position.coords.latitude, lon: position.coords.longitude } : null;
}

async function locateDevice(requestIfUndetermined: boolean): Promise<DeviceLocationResult> {
  try {
    let permission = await Location.getForegroundPermissionsAsync();
    if (permission.status === Location.PermissionStatus.UNDETERMINED && requestIfUndetermined) {
      permission = await Location.requestForegroundPermissionsAsync();
    }
    if (permission.status !== Location.PermissionStatus.GRANTED) {
      return { kind: 'denied' };
    }
    // Only a recent, reasonably accurate system position stands in for a fresh
    // fix. An unbounded last-known position can be hours old or from another
    // town (a cold launch after travel), which put the forecast in the wrong
    // place until the watch noticed and fetched again.
    let coords = await readRecentPosition();
    if (!coords) {
      const position = await withTimeout(
        Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
        DEVICE_FIX_TIMEOUT_MS,
      );
      coords = { lat: position.coords.latitude, lon: position.coords.longitude };
    }
    const saved = await saveLocation({
      lat: coords.lat,
      lon: coords.lon,
      name: null,
      source: 'device',
    });
    lastKnownDeviceFix = saved;
    return { kind: 'located', location: saved };
  } catch {
    // Location services off, no fix before the timeout, or a storage failure.
    return { kind: 'unavailable' };
  }
}

export async function resolveDeviceLocation(
  requestIfUndetermined: boolean,
): Promise<SavedLocation | null> {
  const result = await locateDevice(requestIfUndetermined);
  return result.kind === 'located' ? result.location : null;
}

export async function requestDeviceLocation(): Promise<DeviceLocationResult> {
  const permission = await Location.requestForegroundPermissionsAsync();
  if (permission.status !== Location.PermissionStatus.GRANTED) {
    return { kind: 'denied' };
  }
  return locateDevice(false);
}

/** True while the active location is the device fix, i.e. we should follow it. */
export function isFollowingDevice(current: SavedLocation | null | undefined): boolean {
  return current?.source === 'device' && !isWebInsecureContext();
}

/**
 * Persists a device fix as the active location, dropping any previously resolved
 * city name so reverse geocoding re-labels the new spot (`persistResolvedDeviceName`
 * writes the fresh one back once the forecast lands).
 */
export function adoptDeviceFix(coords: Coords): Promise<SavedLocation> {
  const promise = saveLocation({ lat: coords.lat, lon: coords.lon, name: null, source: 'device' });
  void promise.then((saved) => {
    lastKnownDeviceFix = saved;
  });
  return promise;
}

/**
 * Silently re-reads the device position and adopts it only when the rider has
 * moved past the threshold. Never prompts (a background check must not raise a
 * system dialog) and never rejects — returns null when we are not following, the
 * permission is gone, the fix fails, or nothing meaningful changed.
 *
 * Uses a recent system position when one exists. Without one, `allowGps` decides
 * whether to wait on a fresh fix: pull-to-refresh does (the rider asked for now),
 * while launch and resume don't — the foreground watch, armed at the same moment,
 * delivers that fix and re-points the forecast itself.
 */
export async function refreshFollowedLocation(
  current: SavedLocation | null,
  { allowGps, thresholdM }: { allowGps: boolean; thresholdM?: number },
): Promise<SavedLocation | null> {
  if (!isFollowingDevice(current)) return null;
  try {
    const permission = await Location.getForegroundPermissionsAsync();
    if (permission.status !== Location.PermissionStatus.GRANTED) return null;
    let next = await readRecentPosition();
    if (!next && allowGps) {
      const position = await withTimeout(
        Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
        DEVICE_FIX_TIMEOUT_MS,
      );
      next = { lat: position.coords.latitude, lon: position.coords.longitude };
    }
    if (!next || !hasMovedSignificantly(current, next, thresholdM)) return null;
    return await adoptDeviceFix(next);
  } catch {
    // GPS off, permission revoked mid-flight, storage failure: keep the last
    // known location rather than surfacing an error for an automatic check.
    return null;
  }
}
