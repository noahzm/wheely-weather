import { useCallback, useState, useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import { useRouter } from 'expo-router';

import {
  buildSections,
  isSavablePlace,
  resolveSuggestedPlace,
  type RowItem,
} from '@/utils/locationRows';
import { useForecast } from '@/hooks/forecast-context';
import {
  useExposureLevel,
  useHomeLocation,
  useNightRiding,
  useResolvedTempUnit,
  useRideDuration,
} from '@/hooks/settings-context';
import {
  isRateLimitedError,
  MIN_SEARCH_QUERY_LENGTH,
  useLocationSearch,
} from '@/hooks/use-location-search';
import { getMemoryCacheVersion, subscribeMemoryCache } from '@/services/forecastCache';
import { REQUEST_TIMEOUT_ERROR } from '@/services/http';
import { resolveSuggestion } from '@/services/locationSearch';
import type { RecentLocation } from '@/services/locationStorage';
import { captureError } from '@/services/telemetry';
import { getCachedPlaceVerdict } from '@/services/placeVerdict';

function selectionErrorMessage(error: unknown): { message: string; report: boolean } {
  if (isRateLimitedError(error)) {
    return { message: 'Too many searches. Try again shortly.', report: false };
  }
  const code = (error as { code?: unknown } | null)?.code;
  const text = error instanceof Error ? error.message : '';
  if (code === 'UNKNOWN_SUGGESTION' || text.includes('no longer available')) {
    return { message: 'That result is no longer available. Search again.', report: false };
  }
  if (code === 'SEARCH_UNAVAILABLE' || text === REQUEST_TIMEOUT_ERROR) {
    return { message: 'Couldn’t load that place. Try again.', report: false };
  }
  return { message: 'Couldn’t load that place. Try again.', report: true };
}

/**
 * @param onPlaceChosen - Called once a picked place (or the device fix) has
 *   loaded, so the screen can close its native search bar. The query is reset
 *   here; without both, returning to Search reopened the last search.
 */
export function useLocationSearchScreen(onPlaceChosen?: () => void) {
  const router = useRouter();
  const forecast = useForecast();

  const [homeLocation, setHomeLocation] = useHomeLocation();
  const [exposureLevel] = useExposureLevel();
  const [rideDuration] = useRideDuration();
  const [nightRiding] = useNightRiding();
  const tempUnit = useResolvedTempUnit();
  // Re-render when background pin prefetches populate the memory cache.
  useSyncExternalStore(subscribeMemoryCache, getMemoryCacheVersion, getMemoryCacheVersion);
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  // Shown under "Use Current Location" when a fix fails; cleared on the next try.
  const [deviceMessage, setDeviceMessage] = useState('');
  const [selectionError, setSelectionError] = useState<{ query: string; message: string }>({
    query: '',
    message: '',
  });
  const selectionMessage = selectionError.query === query ? selectionError.message : '';
  const { results, message, isLoading, submitSearch } = useLocationSearch(query);

  const goToHome = useCallback(() => {
    setQuery('');
    setSelectionError({ query: '', message: '' });
    onPlaceChosen?.();
    // Web renders one screen at a time (Slot layouts), so a plain navigate
    // switches pages like a link; native tabs switch.
    router.navigate(Platform.OS === 'web' ? '/' : '/(tabs)/(home)');
  }, [router, onPlaceChosen]);

  const choosePlace = useCallback(
    async (place: RowItem) => {
      setBusy(true);
      setSelectionError({ query, message: '' });
      try {
        // resolveSuggestion can reject (MapKit errors) — without a catch the
        // rejection is unhandled and the screen stays busy-locked forever.
        const target = await resolveSuggestedPlace(place, resolveSuggestion);
        if (!target) {
          setSelectionError({
            query,
            message: 'Couldn’t find coordinates for that place. Try another result.',
          });
          return;
        }
        const ok = await forecast.setManualLocation(target);
        if (ok) goToHome();
      } catch (error) {
        const { message: nextMessage, report } = selectionErrorMessage(error);
        setSelectionError({ query, message: nextMessage });
        if (report) captureError(error, { where: 'choosePlace' });
      } finally {
        setBusy(false);
      }
    },
    [forecast, goToHome, query],
  );

  const handleUseDevice = useCallback(async () => {
    setBusy(true);
    setDeviceMessage('');
    const outcome = await forecast.useDeviceLocation();
    setBusy(false);
    if (outcome.ok) goToHome();
    else setDeviceMessage(outcome.message);
  }, [forecast, goToHome]);

  const handleTogglePin = useCallback(
    (item: RowItem) => {
      if (!isSavablePlace(item)) return;
      void forecast.togglePin(item);
    },
    [forecast],
  );

  const handleSelect = useCallback(
    (item: RowItem) => {
      if (item._kind === 'device') void handleUseDevice();
      else void choosePlace(item);
    },
    [handleUseDevice, choosePlace],
  );

  // Home is stored as a SavedLocation but listed as a RecentLocation row, so it
  // needs a label; fall back to coordinates when the saved entry has no name.
  const homeRow: RecentLocation | null = homeLocation
    ? {
        lat: homeLocation.lat,
        lon: homeLocation.lon,
        label:
          homeLocation.name ?? `${homeLocation.lat.toFixed(1)}, ${homeLocation.lon.toFixed(1)}`,
      }
    : null;

  const handleToggleHome = useCallback(
    (item: RowItem) => {
      if (!isSavablePlace(item)) return;
      const alreadyHome = homeLocation?.lat === item.lat && homeLocation.lon === item.lon;
      setHomeLocation(
        alreadyHome ? null : { lat: item.lat, lon: item.lon, name: item.label, source: 'manual' },
      );
    },
    [homeLocation, setHomeLocation],
  );

  const isSearching = query.trim().length >= MIN_SEARCH_QUERY_LENGTH;
  const cacheSettings = { homeLocation, exposureLevel, rideDuration, nightRiding };
  // Real places only: the current-location row and unresolved search results
  // have no coordinates to look up.
  const verdictFor = (item: RowItem) =>
    isSavablePlace(item) ? getCachedPlaceVerdict(item, tempUnit, cacheSettings) : null;
  const sections = buildSections(
    isSearching,
    results,
    forecast.pinnedLocations,
    forecast.recentLocations,
    homeRow,
  );

  return {
    query,
    setQuery,
    submitSearch,
    busy,
    message: selectionMessage || message,
    deviceMessage,
    isLoading,
    isSearching,
    resultsCount: results.length,
    sections,
    pinnedLocations: forecast.pinnedLocations,
    homeLocation: homeRow,
    activeLocation: forecast.savedLocation,
    verdictFor,
    handleSelect,
    handleTogglePin,
    handleToggleHome,
  };
}
