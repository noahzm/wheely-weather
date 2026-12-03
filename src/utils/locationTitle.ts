/** Header title helpers for the weather screen. */

import { abbreviateUSState } from './us-states';

function cleanPart(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  if (!trimmed) return null;
  return trimmed;
}

// Sub-locality names that Apple CLGeocoder and OSM return in many cities but
// don't identify a place on their own ("Downtown", "Central", "Northside").
// When a parent city is known, we fall back to the city instead.
const GENERIC_NEIGHBORHOODS: ReadonlySet<string> = new Set([
  'downtown',
  'downtown core',
  'midtown',
  'uptown',
  'old town',
  'old city',
  'new town',
  'city center',
  'city centre',
  'city core',
  'town center',
  'town centre',
  'central',
  'central city',
  'central business district',
  'cbd',
  'inner city',
  'historic district',
  'business district',
  'commercial district',
  'financial district',
  'arts district',
  'warehouse district',
  'entertainment district',
  'shopping district',
  'medical district',
  'university district',
  'industrial district',
  'industrial park',
  'waterfront',
  'north',
  'south',
  'east',
  'west',
  'northeast',
  'northwest',
  'southeast',
  'southwest',
  'northside',
  'southside',
  'eastside',
  'westside',
  'north side',
  'south side',
  'east side',
  'west side',
  'north end',
  'south end',
  'east end',
  'west end',
]);

const DIVISION_NOUNS: ReadonlySet<string> = new Set([
  'district',
  'ward',
  'zone',
  'sector',
  'area',
  'precinct',
  'division',
]);

const COMPASS_PREFIXES: ReadonlySet<string> = new Set([
  'north',
  'south',
  'east',
  'west',
  'central',
]);

function isGenericDivision(normalized: string): boolean {
  const words = normalized.split(' ');
  if (words.length !== 2) return false;
  const [first, second] = words;
  if (!first || !second) return false;
  if (DIVISION_NOUNS.has(first) && /^\d+$/.test(second)) return true;
  return COMPASS_PREFIXES.has(first) && DIVISION_NOUNS.has(second);
}

/**
 * True for generic sub-locality names ("Downtown", "Central", "District 2")
 * that are ambiguous without their parent city.
 */
export function isGenericNeighborhood(name: string | null | undefined): boolean {
  const cleaned = cleanPart(name);
  if (!cleaned) return false;
  const normalized = cleaned.toLowerCase().replaceAll(/\s+/g, ' ');
  return GENERIC_NEIGHBORHOODS.has(normalized) || isGenericDivision(normalized);
}

function formatRegion(region: string | null, countryCode?: string | null): string | null {
  if (!region) return null;
  return countryCode?.toLowerCase() === 'us' ? abbreviateUSState(region) : region;
}

/**
 * A reverse-geocoded place as "Neighborhood, City, ST" when a distinct,
 * recognizable neighborhood is available (so home headers show "SoHo" like
 * Apple Weather while Settings keeps the full context), "City, ST" when the
 * neighborhood is missing or generic (like "Downtown" in Raleigh), the place
 * alone without a region, or "Your Location" without a place name.
 */
export function formatPlaceLabel(place: {
  neighborhood?: string | null;
  city?: string | null;
  region?: string | null;
  countryCode?: string | null;
}): string {
  const rawNeighborhood = cleanPart(place.neighborhood);
  const city = cleanPart(place.city);
  const neighborhood = city && isGenericNeighborhood(rawNeighborhood) ? null : rawNeighborhood;
  const region = formatRegion(cleanPart(place.region), place.countryCode);
  const primary = neighborhood ?? city;
  if (!primary) return 'Your Location';
  const distinctCity =
    neighborhood && city && neighborhood.toLowerCase() !== city.toLowerCase() ? city : null;
  return [primary, distinctCity, region].filter(Boolean).join(', ');
}

/**
 * Concise place label for the iOS widgets (Home Screen and Lock Screen).
 * Keeps "City, ST" labels intact, collapses "Neighborhood, City, ST" to the
 * neighborhood alone — unless that neighborhood is generic ("Downtown, Raleigh,
 * NC"), in which case it drops the neighborhood and keeps "Raleigh, NC".
 */
export function formatWidgetLocation(location: string): string {
  const parts = location
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length >= 3) {
    const first = parts[0] ?? location;
    if (isGenericNeighborhood(first)) return parts.slice(1).join(', ');
    return first;
  }
  return location;
}

/**
 * First meaningful component of a "City, Region, Country" or
 * "Neighborhood, City, ST" label (skipping generic neighborhoods like
 * "Downtown" when a parent city follows).
 */
export function cityFromLocation(location: string | null | undefined): string {
  if (!location) return '';
  const parts = location
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
  const first = parts[0] ?? '';
  if (parts.length >= 3 && isGenericNeighborhood(first)) {
    return parts[1] ?? first;
  }
  return first;
}

/**
 * Heading city for the home screen: in mock mode the scenario's own label wins
 * over any saved location on disk.
 */
export function resolveHomeCity(
  savedName: string | null | undefined,
  snapshotLocation: string | null | undefined,
  isMock = false,
): string {
  if (isMock) return cityFromLocation(snapshotLocation);
  return cityFromLocation(savedName) || cityFromLocation(snapshotLocation);
}

/** Resolves a concise display name for a location chip or pill. */
export function resolveLocationChipName(place: {
  label?: string | null;
  displayName?: string | null;
}): string {
  const fromLabel = cityFromLocation(place.label);
  if (fromLabel) return fromLabel;
  const fromDisplay = cityFromLocation(place.displayName);
  if (fromDisplay) return fromDisplay;
  if (place.label) return place.label;
  if (place.displayName) return place.displayName;
  return 'Location';
}
