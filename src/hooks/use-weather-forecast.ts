import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from 'react';
import { AppState, Platform } from 'react-native';

import { type RecentLocation, type SavedLocation } from '@/services/locationStorage';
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
import { useStaleRefresh } from './forecast/use-stale-refresh';

function useTogglePin(
  pinnedLocations: RecentLocation[],
  setState: Dispatch<SetStateAction<ForecastState>>,
) {
  return useCallback(
    async (place: RecentLocation) => {
      try {
        const pins = await togglePinnedLocation(place, pinnedLocations);
        setState((current) => ({ ...current, pinnedLocations: pins }));
      } catch {
        // Best-effort persistence (matches other pin/location storage calls);
        // on failure the UI just keeps its previous pin state.
      }
    },
    [pinnedLocations, setState],
  );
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

  const loadForecast = useCallback(
    async (locationOverride?: SavedLocation | null, refreshOnly = false) => {
      const gen = ++loadGenRef.current;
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
        const result = await loadForecastData(locationOverride, mockScenario, settings);
        if (gen !== loadGenRef.current) return;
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
  const cacheSettings = {
    homeLocation,
    exposureLevel,
    rideDuration,
    nightRiding,
  } satisfies ForecastCacheSettings;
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

  // Pull-to-refresh re-locates first, so a rider following their device gets the
  // forecast for where they are now, not where they were when they last opened.
  //
  // `refreshing` goes true at once, before the GPS wait: RefreshControl is
  // controlled, so leaving it false snapped the spinner shut on release, then
  // `loadForecast` reopened it after the fix arrived (the pull stuttered). A
  // failed fix still reloads the current place, so the flag always settles.
  const refresh = useCallback(() => {
    if (needsLocationRef.current || relocatingRef.current) return;
    relocatingRef.current = true;
    setState((current) => ({ ...current, refreshing: true }));
    void relocation
      .relocate(true, 0)
      .catch(() => null)
      .then((moved) => loadForecast(moved ?? undefined, true))
      .finally(() => {
        relocatingRef.current = false;
      });
  }, [loadForecast, relocation]);

  const { setManualLocation, useDeviceLocation } = useLocationActions({
    setState,
    loadForecast,
    needsLocationRef,
    cacheSettings,
    mockScenario,
  });
  const togglePin = useTogglePin(state.pinnedLocations, setState);

  return {
    ...state,
    cacheHydrated,
    refresh,
    setManualLocation,
    useDeviceLocation,
    togglePin,
  };
}
