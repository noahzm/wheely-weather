import { useState, useSyncExternalStore } from 'react';
import { Alert, Platform } from 'react-native';
import { useRouter } from 'expo-router';

import {
  buildSections,
  isPinned,
  isSavablePlace,
  pinsFullSection,
  placeKey,
  resolveSuggestedPlace,
  type RowItem,
} from '@/utils/locationRows';
import { PIN_MESSAGES } from '@/domain';
import { useForecast } from '@/hooks/forecast-context';
import {
  useExposureLevel,
  useHomeLocation,
  useHomeLocationLabel,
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
import { PINS_MAX, type RecentLocation } from '@/services/locationStorage';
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

/** Pins and unpins, refusing a new pin while every one is taken. */
function usePinToggle({
  pinnedLocations,
  togglePin,
}: Pick<ReturnType<typeof useForecast>, 'pinnedLocations' | 'togglePin'>) {
  // The place last refused, so the web list can say why beside it.
  const [refusedPin, setRefusedPin] = useState<{ key: string; attempt: number } | null>(null);
  const clearRefusedPin = () => {
    setRefusedPin(null);
  };
  const handleTogglePin = (item: RowItem) => {
    if (!isSavablePlace(item)) return;
    if (pinnedLocations.length >= PINS_MAX && !isPinned(item, pinnedLocations)) {
      // Native lists scroll under the tab and search bars, which hid a note below
      // the section, so an alert says it instead. Web has no Alert.
      if (Platform.OS === 'web') {
        setRefusedPin((last) => ({ key: placeKey(item), attempt: (last?.attempt ?? 0) + 1 }));
      } else {
        Alert.alert(PIN_MESSAGES.FULL_TITLE(PINS_MAX), PIN_MESSAGES.FULL_HINT);
      }
      return;
    }
    clearRefusedPin();
    void togglePin(item);
  };
  return { handleTogglePin, refusedPin, clearRefusedPin };
}

function useRecentRemoval(removeRecent: ReturnType<typeof useForecast>['removeRecent']) {
  const [recentMessage, setRecentMessage] = useState('');
  const handleRemoveRecent =
    removeRecent &&
    (async (item: RowItem) => {
      setRecentMessage('');
      if (!(await removeRecent(item))) {
        setRecentMessage('Couldn’t remove that recent place. Try again.');
      }
    });
  return { handleRemoveRecent, recentMessage };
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
  const { handleTogglePin, refusedPin, clearRefusedPin } = usePinToggle(forecast);
  const { handleRemoveRecent, recentMessage } = useRecentRemoval(forecast.removeRecent);

  const [query, setQueryText] = useState('');
  // Otherwise restoring Recent also remounts the old warning and scrolls Search away.
  const setQuery = (text: string) => {
    clearRefusedPin();
    setQueryText(text);
  };
  const [busy, setBusy] = useState(false);
  // Shown under "Use Current Location" when a fix fails; cleared on the next try.
  const [deviceMessage, setDeviceMessage] = useState('');
  const [selectionError, setSelectionError] = useState({ query: '', message: '' });
  const selectionMessage = selectionError.query === query ? selectionError.message : '';
  const { results, message, isLoading, submitSearch } = useLocationSearch(query);

  const goToHome = () => {
    setQuery('');
    setSelectionError({ query: '', message: '' });
    onPlaceChosen?.();
    // Web renders one screen at a time (Slot layouts), so a plain navigate
    // switches pages like a link; native tabs switch.
    router.navigate(Platform.OS === 'web' ? '/' : '/(tabs)/(home)');
  };

  const choosePlace = async (place: RowItem) => {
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
  };

  const handleUseDevice = async () => {
    setBusy(true);
    setDeviceMessage('');
    const outcome = await forecast.useDeviceLocation();
    setBusy(false);
    if (outcome.ok) goToHome();
    else setDeviceMessage(outcome.message);
  };

  const handleSelect = (item: RowItem) => {
    if (item._kind === 'device') void handleUseDevice();
    else void choosePlace(item);
  };

  const homeLabel = useHomeLocationLabel(homeLocation);
  const homeRow: RecentLocation | null =
    homeLocation && homeLabel
      ? { lat: homeLocation.lat, lon: homeLocation.lon, label: homeLabel }
      : null;

  const handleToggleHome = (item: RowItem) => {
    if (!isSavablePlace(item)) return;
    const alreadyHome = homeLocation?.lat === item.lat && homeLocation.lon === item.lon;
    setHomeLocation(
      alreadyHome ? null : { lat: item.lat, lon: item.lon, name: item.label, source: 'manual' },
    );
  };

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
    submitSearch: () => {
      clearRefusedPin();
      submitSearch();
    },
    busy,
    message: selectionMessage || message,
    deviceMessage,
    recentMessage,
    pinsFullIn: pinsFullSection(sections, refusedPin?.key ?? null),
    pinsFullAttempt: refusedPin?.attempt ?? 0,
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
    handleRemoveRecent,
  };
}
