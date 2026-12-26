import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from 'react';
import { AppState, Platform } from 'react-native';

import {
  removeRecentLocation,
  type RecentLocation,
  type SavedLocation,
} from '@/services/locationStorage';
import { getForecastErrorKind } from '@/services/forecastSnapshot';
import { getMemoryCachedForecast, type ForecastCacheSettings } from '@/services/forecastCache';
import {
  useExposureLevel,
  useHomeLocation,
  useNightRiding,
  useRideDuration,
  useSettingsHydrated,
} from '@/hooks/settings-context';
import { isSuspendedTimeout } from '@/services/http';
import { captureError } from '@/services/telemetry';
import {
  applyPlaceEdits,
  noPlaceEdits,
  placeKey,
  sameCoords,
  type PlaceEdits,
} from '@/utils/locationRows';

import {
  applyForecastSuccess,
  applyNeedsLocation,
  INITIAL_FORECAST_STATE,
  loadForecastData,
  togglePinnedLocation,
  type ForecastState,
} from './forecast/load-forecast-data';
import { refreshFollowedLocation } from './forecast/device-location';
import { useAutoHomeLocation } from './forecast/use-auto-home-location';
import { useFollowDeviceLocation } from './forecast/use-follow-device-location';
import { useLocationActions } from './forecast/use-location-actions';
import { usePrefetchPins } from './forecast/use-prefetch-pins';
import { useSnapshotCacheHydration } from './forecast/use-snapshot-cache';
import { STALE_REFRESH_MS } from './forecast/stale-refresh';
import { useStaleRefresh } from './forecast/use-stale-refresh';

function useTogglePin(
  pinnedLocations: RecentLocation[],
  setState: Dispatch<SetStateAction<ForecastState>>,
  editsRef: { current: PlaceEdits },
) {
  return useCallback(
    async (place: RecentLocation) => {
      try {
        const pins = await togglePinnedLocation(place, pinnedLocations);
        editsRef.current.pins = pins;
        setState((current) => ({ ...current, pinnedLocations: pins }));
      } catch (error) {
        // Best-effort persistence: on failure the UI keeps its previous pin state.
        captureError(error, { where: 'togglePin' });
      }
    },
    [pinnedLocations, setState, editsRef],
  );
}

function useRemoveRecent(
  setState: Dispatch<SetStateAction<ForecastState>>,
  editsRef: { current: PlaceEdits },
) {
  return async (place: RecentLocation) => {
    try {
      await removeRecentLocation(place);
      editsRef.current.removedRecents.add(placeKey(place));
      setState((current) => ({
        ...current,
        recentLocations: current.recentLocations.filter((entry) => !sameCoords(entry, place)),
      }));
      return true;
    } catch (error) {
      captureError(error, { where: 'removeRecentLocation' });
      return false;
    }
  };
}

function peekOverrideCache(
  locationOverride: SavedLocation | null | undefined,
  refreshOnly: boolean,
  settings: ForecastCacheSettings,
) {
  if (!locationOverride || refreshOnly) return null;
  return getMemoryCachedForecast(locationOverride, undefined, settings);
}

function useForecastRelocation(
  mockScenario: string | null,
  savedLocationRef: { current: SavedLocation | null },
) {
  // Mock previews must not run GPS or mutate the persisted device fix.
  const canRelocate = !mockScenario;
  const relocate = useCallback(
    (allowGps: boolean, thresholdM?: number) =>
      canRelocate
        ? refreshFollowedLocation(savedLocationRef.current, { allowGps, thresholdM })
        : Promise.resolve(null),
    [canRelocate, savedLocationRef],
  );
  // Native's foreground watch brings a fresh fix on resume; only web waits on GPS.
  const relocateOnResume = useCallback(() => relocate(Platform.OS === 'web'), [relocate]);
  return { canRelocate, relocate, relocateOnResume };
}

function usePullToRefresh({
  needsLocationRef,
  relocatingRef,
  setState,
  relocate,
  loadForecast,
}: {
  needsLocationRef: { current: boolean };
  relocatingRef: { current: boolean };
  setState: Dispatch<SetStateAction<ForecastState>>;
  relocate: ReturnType<typeof useForecastRelocation>['relocate'];
  loadForecast: (locationOverride?: SavedLocation | null, refreshOnly?: boolean) => Promise<void>;
}) {
  // Start the controlled refresh spinner before waiting for GPS. loadForecast
  // settles the spinner even when there is no fresh fix or the load fails.
  return useCallback(() => {
    if (needsLocationRef.current || relocatingRef.current) return;
    relocatingRef.current = true;
    setState((current) => ({ ...current, refreshing: true }));
    void relocate(true, 0)
      .catch(() => null)
      .then((moved) => loadForecast(moved ?? undefined, true))
      .finally(() => {
        relocatingRef.current = false;
      });
  }, [loadForecast, needsLocationRef, relocate, relocatingRef, setState]);
}

/**
 * Primary forecast hook driving loading, periodic/stale refresh, GPS following,
 * snapshot caching, and manual/device location actions.
 *
 * @param mockScenario - Optional mock scenario key ('ride' | 'maybe' | 'rest' | 'alert' | 'wait')
 *                       used for testing or previews.
 * @returns Combined forecast state and mutator callbacks (`refresh`, `setManualLocation`,
 *          `useDeviceLocation`, `togglePin`).
 */
export function useWeatherForecast(mockScenario: string | null) {
  const [state, setState] = useState<ForecastState>(INITIAL_FORECAST_STATE);
  const [homeLocation] = useHomeLocation();
  const [exposureLevel] = useExposureLevel();
  const [rideDuration] = useRideDuration();
  const [nightRiding] = useNightRiding();
  const autoSetHome = useAutoHomeLocation(mockScenario);
  const settingsHydrated = useSettingsHydrated();
  const lastLoadedAt = useRef(0);
  const needsLocationRef = useRef(false);
  // Mirrors state.savedLocation so the AppState/position listeners can read the
  // active coordinates without re-subscribing on every load.
  const savedLocationRef = useRef<SavedLocation | null>(null);
  // One mutex across every path that can adopt a new device fix (foreground
  // re-check, position watch, pull-to-refresh) so a single move costs one fetch.
  const relocatingRef = useRef(false);
  // Last-initiated-wins sequencing: a slower in-flight load must not overwrite a newer one.
  const loadGenRef = useRef(0);
  const loadingRef = useRef(false);
  const editsRef = useRef<PlaceEdits>(noPlaceEdits());
  const removeRecent = useRemoveRecent(setState, editsRef);

  const loadForecast = useCallback(
    async (locationOverride?: SavedLocation | null, refreshOnly = false) => {
      const gen = ++loadGenRef.current;
      editsRef.current = noPlaceEdits();
      loadingRef.current = true;
      const settings = { homeLocation, exposureLevel, rideDuration, nightRiding };
      const cached = peekOverrideCache(locationOverride, refreshOnly, settings);
      setState((current) => ({
        ...current,
        snapshot: cached ? cached.snapshot : current.snapshot,
        loading: !current.snapshot && !cached && !refreshOnly && !current.needsLocation,
        refreshing: !cached && (!!current.snapshot || refreshOnly),
        errorKind: null,
      }));

      try {
        const loaded = await loadForecastData(locationOverride, mockScenario, {
          ...settings,
          // Pull to refresh and timed refreshes want a new forecast. A changed
          // setting or place can use one that isn't due for a refresh yet.
          maxAgeMs: refreshOnly ? 0 : STALE_REFRESH_MS,
        });
        if (gen !== loadGenRef.current) return;
        const result = applyPlaceEdits(loaded, editsRef.current);
        if (result.kind === 'needsLocation') {
          applyNeedsLocation(result, setState, needsLocationRef);
          return;
        }
        applyForecastSuccess(
          result,
          setState,
          needsLocationRef,
          lastLoadedAt,
          () => gen === loadGenRef.current,
        );
        autoSetHome(result.savedLocation, result.snapshot.location);
      } catch (error) {
        if (gen !== loadGenRef.current) return;
        if (!isSuspendedTimeout(error, AppState.currentState)) {
          captureError(error, { where: 'loadForecast' });
        }
        setState((current) => ({
          ...current,
          loading: false,
          refreshing: false,
          errorKind: getForecastErrorKind(error),
          statusMessage: '', // the error UI speaks for the failure now
        }));
      } finally {
        if (gen === loadGenRef.current) loadingRef.current = false;
      }
    },
    [mockScenario, homeLocation, exposureLevel, rideDuration, nightRiding, autoSetHome],
  );

  // Wait for settings so the first fetch reads the real home location; without
  // the gate, its async hydration changed `loadForecast`'s identity and kicked
  // off a duplicate full fetch right after the first one.
  useEffect(() => {
    if (settingsHydrated) void loadForecast();
  }, [settingsHydrated, loadForecast]);

  // Kept in an effect rather than written inside `loadForecast` so the cache
  // hydration path (which also sets `savedLocation`) stays in sync too. Declared
  // above the listeners so they see the new value in the same commit.
  useEffect(() => {
    savedLocationRef.current = state.savedLocation;
  }, [state.savedLocation]);

  const cacheHydrated = useSnapshotCacheHydration(setState, mockScenario);
  const cacheSettings = { homeLocation, exposureLevel, rideDuration, nightRiding };
  usePrefetchPins(state.pinnedLocations, cacheSettings, mockScenario);
  const relocation = useForecastRelocation(mockScenario, savedLocationRef);
  useStaleRefresh({
    loadForecast,
    lastLoadedAt,
    needsLocationRef,
    relocate: relocation.relocateOnResume,
    relocatingRef,
    loadingRef,
  });
  useFollowDeviceLocation(
    savedLocationRef,
    relocatingRef,
    state.savedLocation?.source === 'device' && relocation.canRelocate,
    loadForecast,
  );

  const refresh = usePullToRefresh({
    needsLocationRef,
    relocatingRef,
    setState,
    relocate: relocation.relocate,
    loadForecast,
  });

  const { setManualLocation, useDeviceLocation } = useLocationActions({
    setState,
    loadForecast,
    needsLocationRef,
    cacheSettings,
    mockScenario,
  });
  const togglePin = useTogglePin(state.pinnedLocations, setState, editsRef);

  return {
    ...state,
    cacheHydrated,
    refresh,
    setManualLocation,
    useDeviceLocation,
    togglePin,
    removeRecent: mockScenario ? undefined : removeRecent,
  };
}
