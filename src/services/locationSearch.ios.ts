// iOS: Use Apple MapKit (MKLocalSearchCompleter) via the local native module.
// The module returns null until a native rebuild links it — search is unavailable
// in that state (no Nominatim fallback).
import AppleLocationSearchModule from '../../modules/apple-location-search/src/AppleLocationSearchModule';
import type { ResolvedCoordinates } from '../../modules/apple-location-search/src/AppleLocationSearch.types';
import type { RowItem } from '@/utils/locationRows';
import { withTimeout } from './http';
import { lookUpAppleLocationLabel } from './locationLabelRepair.ios';

const SEARCH_TIMEOUT_MS = 8000;

/**
 * Completer suggestions have no coordinates, so rows come back with placeholder
 * zeros plus a `_completionId`; `resolveSuggestion` fills in the real position
 * once the user commits to one.
 */
export async function searchLocations(
  query: string,
  { signal }: { signal?: AbortSignal } = {},
): Promise<RowItem[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  if (!AppleLocationSearchModule) {
    throw new Error('MapKit search not available — rebuild the native app.');
  }
  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }

  let onAbort: (() => void) | undefined;
  const abortPromise = signal
    ? new Promise<never>((_, reject) => {
        onAbort = () => {
          reject(new DOMException('Aborted', 'AbortError'));
        };
        signal.addEventListener('abort', onAbort, { once: true });
      })
    : null;

  let results;
  try {
    const searchPromise = withTimeout(AppleLocationSearchModule.search(trimmed), SEARCH_TIMEOUT_MS);
    results = await (abortPromise ? Promise.race([searchPromise, abortPromise]) : searchPromise);
  } finally {
    if (signal && onAbort) {
      signal.removeEventListener('abort', onAbort);
    }
  }

  return results.map((r) => ({
    lat: 0,
    lon: 0,
    label: r.label,
    displayName: r.displayName,
    _completionId: r.id,
  }));
}

export async function resolveSuggestion(
  id: string,
): Promise<(ResolvedCoordinates & { label?: string }) | null> {
  if (!AppleLocationSearchModule) {
    throw new Error('MapKit search not available — rebuild the native app.');
  }
  const place = await withTimeout(AppleLocationSearchModule.resolve(id), SEARCH_TIMEOUT_MS);
  if (!place) return null;
  return { ...place, label: await lookUpAppleLocationLabel(place) };
}
