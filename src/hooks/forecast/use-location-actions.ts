import { useCallback, useRef, type Dispatch, type RefObject, type SetStateAction } from 'react';

import {
  saveLocation,
  saveRecentLocation,
  type RecentLocation,
  type SavedLocation,
} from '@/services/locationStorage';
import { getMemoryCachedForecast, type ForecastCacheSettings } from '@/services/forecastCache';
import { captureError } from '@/services/telemetry';
import { sameCoords } from '@/utils/locationRows';

import {
  deviceLocationErrorMessage,
  getLastKnownDeviceLocation,
  isWebInsecureContext,
  LOCATION_INSECURE_MESSAGE,
  requestDeviceLocation,
  setLastKnownDeviceLocation,
  type DeviceLocationResult,
} from './device-location';
import type { ForecastState } from './load-forecast-data';

type LoadForecast = (override?: SavedLocation | null, refreshOnly?: boolean) => Promise<void>;

/** Outcome of "Use Current Location"; a failure carries the message to show the rider. */
export type DeviceLocationOutcome = { ok: true } | { ok: false; message: string };

export interface LocationActionsOptions {
  setState: Dispatch<SetStateAction<ForecastState>>;
  loadForecast: LoadForecast;
  needsLocationRef: RefObject<boolean>;
  cacheSettings?: ForecastCacheSettings;
  mockScenario?: string | null;
}

const MOCK_LOCATION_DISABLED_MESSAGE = 'Location changes are disabled in preview mode.';

/**
 * User-initiated location changes: picking a place manually or using the
 * device fix. Both actions never reject, so every call site can treat them as
 * plain promises without their own try/catch. A denied or failed device fix is
 * surfaced via `statusMessage` and returned, so the screen that asked can show it; persisting the choice is best-effort and
 * non-blocking (the forecast still loads), so storage failures only go to Sentry.
 */
export function useLocationActions({
  setState,
  loadForecast,
  needsLocationRef,
  cacheSettings,
  mockScenario = null,
}: LocationActionsOptions) {
  // The rider's latest request, with its place unless it's for GPS. A GPS fix can
  // take ten seconds, and a tap on another place in the meantime must win over it.
  const pickedRef = useRef<{ place: SavedLocation | null }>({ place: null });

  const setManualLocation = useCallback(
    async (place: RecentLocation): Promise<boolean> => {
      // Mock previews must never mutate persisted location or recent places.
      if (mockScenario) return false;
      const next: SavedLocation = {
        lat: place.lat,
        lon: place.lon,
        name: place.label,
        source: 'manual',
      };
      pickedRef.current = { place: next };
      const cached = getMemoryCachedForecast(next, undefined, cacheSettings);
      needsLocationRef.current = false;
      // Without a cached forecast, show the loading state rather than keeping
      // the previous place's snapshot under the new location.
      setState((current) => ({
        ...current,
        needsLocation: false,
        savedLocation: next,
        snapshot: cached ? cached.snapshot : null,
        loading: !cached,
        refreshing: false,
        errorKind: null,
        statusMessage: '',
      }));

      // Async best-effort persistence
      void saveLocation(next).catch((error: unknown) => {
        captureError(error, { where: 'setManualLocation:save' });
      });
      // Awaited (a quick local write): the load below reads the recents list,
      // and racing it left the place just picked out of Recent until the next load.
      await saveRecentLocation(place).catch((error: unknown) => {
        captureError(error, { where: 'saveRecentLocation' });
      });

      // Not awaited: callers (search) leave for the forecast screen at once and
      // it loads there, instead of search hanging until the fetch finishes.
      // `loadForecast` settles `loading` itself, on success or failure.
      void loadForecast(next);
      return true;
    },
    [cacheSettings, loadForecast, mockScenario, needsLocationRef, setState],
  );

  const applyPendingDeviceTarget = useCallback(
    (target: SavedLocation) => {
      const cached = getMemoryCachedForecast(target, undefined, cacheSettings);
      needsLocationRef.current = false;
      setState((current) => {
        if (cached) {
          return {
            ...current,
            needsLocation: false,
            savedLocation: target,
            snapshot: cached.snapshot,
            loading: false,
            refreshing: false,
            errorKind: null,
            statusMessage: '',
          };
        }
        // Keep the current snapshot only when refreshing the same coordinates;
        // switching from another city clears it so the new place never pairs
        // with the previous city's forecast.
        const keepingSamePlace =
          current.snapshot !== null && sameCoords(target, current.savedLocation);
        return {
          ...current,
          needsLocation: false,
          savedLocation: target,
          snapshot: keepingSamePlace ? current.snapshot : null,
          loading: !keepingSamePlace,
          refreshing: keepingSamePlace,
          errorKind: null,
          statusMessage: '',
        };
      });
    },
    [cacheSettings, needsLocationRef, setState],
  );

  const useDeviceLocation = useCallback(async (): Promise<DeviceLocationOutcome> => {
    // Mock previews never run GPS or overwrite the persisted device fix.
    if (mockScenario) {
      return { ok: false, message: MOCK_LOCATION_DISABLED_MESSAGE };
    }
    if (isWebInsecureContext()) {
      setState((current) => ({ ...current, statusMessage: LOCATION_INSECURE_MESSAGE }));
      return { ok: false, message: LOCATION_INSECURE_MESSAGE };
    }
    pickedRef.current = { place: null };
    const fastFix = getLastKnownDeviceLocation();
    if (fastFix) {
      applyPendingDeviceTarget(fastFix);
    }

    let result: DeviceLocationResult;
    try {
      result = await requestDeviceLocation();
    } catch {
      result = { kind: 'unavailable' };
    }
    const picked = pickedRef.current.place;
    if (picked) {
      // The lookup saved its fix as the active place; put the rider's pick back.
      void saveLocation(picked).catch((error: unknown) => {
        captureError(error, { where: 'useDeviceLocation:superseded' });
      });
      return { ok: true };
    }
    if (result.kind !== 'located') {
      if (!fastFix) {
        const message = deviceLocationErrorMessage(result.kind);
        setState((current) => ({ ...current, statusMessage: message }));
        return { ok: false, message };
      }
      // No fresh fix, so commit to the fast one: persist it (otherwise the next
      // launch reverts to the previous place) and load it, which also settles
      // the `loading`/`refreshing` flags set above.
      void saveLocation(fastFix).catch((error: unknown) => {
        captureError(error, { where: 'useDeviceLocation:save' });
      });
      await loadForecast(fastFix, false);
      return { ok: true };
    }

    const next = result.location;
    setLastKnownDeviceLocation(next);
    applyPendingDeviceTarget(next);
    await loadForecast(next, false);
    return { ok: true };
  }, [applyPendingDeviceTarget, loadForecast, mockScenario, setState]);

  return { setManualLocation, useDeviceLocation };
}
