import type { RecentLocation, SavedLocation } from '@/services/locationStorage';

/** A location row, plus the synthetic "use current location" entry. */
export type RowItem = RecentLocation & {
  _kind?: 'device';
  /**
   * Set on iOS search suggestions, which arrive from MKLocalSearchCompleter
   * with placeholder coordinates. The row is not a real place until this id is
   * resolved, so it must not be pinned or saved as-is.
   */
  _completionId?: string;
};

export interface LocationSection {
  id: 'home' | 'pinned' | 'recent' | 'results' | 'options';
  title?: string;
  data: RowItem[];
}

/** True if the given coordinates match any pinned location. */
export function isPinned(place: { lat: number; lon: number }, pins: RecentLocation[]): boolean {
  return pins.some((p) => p.lat === place.lat && p.lon === place.lon);
}

/** Coordinate identity — the only thing that makes two location rows the same place. */
export function sameCoords(
  place: { lat: number; lon: number },
  other: { lat: number; lon: number } | null | undefined,
): boolean {
  return other?.lat === place.lat && other.lon === place.lon;
}

/** The Current pill's scroll id in the pinned places bar. */
export const CURRENT_PILL_ID = 'current';

/** A pinned place's scroll id in the pinned places bar. */
export function pinPillId(place: { lat: number; lon: number }): string {
  return `${place.lat}-${place.lon}`;
}

/** The pill for the place on screen, or null when it isn't one of the pins. */
export function selectedPillId({
  pinnedLocations,
  savedLocation,
  followingDevice,
}: {
  pinnedLocations: RecentLocation[];
  savedLocation: SavedLocation | null;
  followingDevice: boolean;
}): string | null {
  if (followingDevice) return CURRENT_PILL_ID;
  const pin = pinnedLocations.find((place) => sameCoords(place, savedLocation));
  return pin ? pinPillId(pin) : null;
}

/** True if the given coordinates match the saved home location. */
export function isHome(
  place: { lat: number; lon: number },
  home: { lat: number; lon: number } | null,
): boolean {
  return sameCoords(place, home);
}

/** True for the location the forecast is currently showing. */
export function isActive(
  place: { lat: number; lon: number },
  active: { lat: number; lon: number } | null,
): boolean {
  return sameCoords(place, active);
}

/**
 * True for rows that name a real place and so may be pinned or set as home.
 * The device row is an action, and a suggestion has placeholder coordinates
 * until it is resolved — saving either would store a location that is nowhere.
 */
export function isSavablePlace(item: RowItem): boolean {
  return !item._kind && !item._completionId;
}

/**
 * Turns a picked row into a place with real coordinates. Suggestions from
 * MKLocalSearchCompleter carry only an id, so the resolver is injected rather
 * than imported: that keeps this platform-agnostic and directly testable.
 * Returns null when the suggestion cannot be placed, so callers leave the
 * current location alone instead of saving 0,0.
 */
export async function resolveSuggestedPlace(
  place: RowItem,
  resolve: (id: string) => Promise<{ lat: number; lon: number; label?: string } | null>,
): Promise<RecentLocation | null> {
  if (!place._completionId) return place;
  const coords = await resolve(place._completionId);
  if (!coords) return null;
  return {
    lat: coords.lat,
    lon: coords.lon,
    label: coords.label ?? place.label,
    displayName: place.displayName,
  };
}

/** Accessibility label for the home location toggle button. */
export function homeAccessibilityLabel(home: boolean): string {
  return home ? 'Clear home location' : 'Set as home location';
}

/** Stable unique key for a location row item in FlashList / FlatList. */
export function placeKey(item: RowItem): string {
  // Suggestions all share placeholder coordinates, so the completion id is the
  // only thing that keeps their rows distinct.
  return item._kind ?? item._completionId ?? `${item.lat}-${item.lon}`;
}

/** The section to show the "pins are full" note under: the one with the place just refused. */
export function pinsFullSection(
  sections: readonly LocationSection[],
  refusedKey: string | null,
): LocationSection['id'] | null {
  if (refusedKey === null) return null;
  return (
    sections.find(({ data }) => data.some((item) => placeKey(item) === refusedKey))?.id ?? null
  );
}

/** What the rider changed in the saved lists since a forecast load began. */
export interface PlaceEdits {
  /** The pins after the last toggle, or null when none were toggled. */
  pins: RecentLocation[] | null;
  /** `placeKey`s removed from Recent. */
  removedRecents: Set<string>;
}

export function noPlaceEdits(): PlaceEdits {
  return { pins: null, removedRecents: new Set() };
}

/** Keeps the rider's edits over lists a load may have read before they were made. */
export function applyPlaceEdits<
  T extends { pinnedLocations: RecentLocation[]; recentLocations: RecentLocation[] },
>(loaded: T, edits: PlaceEdits): T {
  return {
    ...loaded,
    pinnedLocations: edits.pins ?? loaded.pinnedLocations,
    recentLocations: loaded.recentLocations.filter(
      (place) => !edits.removedRecents.has(placeKey(place)),
    ),
  };
}

/** Accessibility label for the pin/unpin location button. */
export function pinAccessibilityLabel(pinned: boolean): string {
  return pinned ? 'Unpin location' : 'Pin location';
}

/**
 * Organizes raw location lists into section data for the search/locations screen,
 * with the current-location action first, then Home, Pinned, and Recent.
 */
export function buildSections(
  isSearching: boolean,
  results: RecentLocation[],
  pinnedLocations: RecentLocation[],
  recentLocations: RecentLocation[],
  homeLocation: RecentLocation | null = null,
): LocationSection[] {
  const sections: LocationSection[] = [];
  // "Use Current Location" leads, untitled: it's the main action here, and
  // below a long Recent list it scrolled out of reach.
  if (!isSearching) {
    sections.push({
      id: 'options',
      title: '',
      data: [{ lat: 0, lon: 0, label: 'Use Current Location', _kind: 'device' }],
    });
  }
  if (isSearching) {
    if (results.length > 0) {
      sections.push({ id: 'results', title: 'Results', data: results });
    }
  } else {
    // Home sits above Pinned: it is the single place whose climate calibrates
    // every verdict, so it outranks the merely-frequent locations below it.
    if (homeLocation) {
      sections.push({ id: 'home', title: 'Home', data: [homeLocation] });
    }
    // A home that is also pinned or recent stays listed once, in Home.
    const withoutHome = (list: RecentLocation[]) => list.filter((r) => !isHome(r, homeLocation));
    const pinnedRest = withoutHome(pinnedLocations);
    const unpinnedRecent = withoutHome(recentLocations).filter(
      (r) => !isPinned(r, pinnedLocations),
    );
    if (pinnedRest.length > 0) {
      sections.push({ id: 'pinned', title: 'Pinned', data: pinnedRest });
    }
    if (unpinnedRecent.length > 0) {
      sections.push({ id: 'recent', title: 'Recent', data: unpinnedRecent });
    }
  }
  return sections;
}

/** The section whose footer explains the house button: Home, else the first list with one. */
export function houseNoteSection(
  sections: readonly LocationSection[],
): LocationSection['id'] | null {
  return sections.find(({ id }) => id === 'home' || id === 'pinned' || id === 'recent')?.id ?? null;
}
