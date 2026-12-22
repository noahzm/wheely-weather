/** Header title helpers for the weather screen. */

import { abbreviateUSState, isUSState } from './us-states';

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

// Cities where Apple's CLPlacemark.subLocality represents a well-known borough
// or major district (e.g. "Astoria", "Brooklyn", "SoHo", "Shoreditch") rather
// than an obscure subdivision. Everywhere else (like "Georgetown" or "Downtown"
// in Raleigh), the city name itself is clearer and less surprising.
const NEIGHBORHOOD_CITIES: ReadonlySet<string> = new Set([
  'new york',
  'new york city',
  'manhattan',
  'brooklyn',
  'queens',
  'bronx',
  'the bronx',
  'staten island',
  'london',
]);

/**
 * True when a parent city's sub-localities should be promoted ahead of the
 * city name (e.g. NYC boroughs & neighborhoods like Astoria/SoHo, or London).
 */
export function allowsNeighborhoodForCity(city: string | null | undefined): boolean {
  const cleaned = cleanPart(city);
  if (!cleaned) return false;
  return NEIGHBORHOOD_CITIES.has(cleaned.toLowerCase().replaceAll(/\s+/g, ' '));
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

// A legacy MapKit title may be a neighborhood triplet or include a US
// country suffix. Only a structured placemark can disambiguate the two.
export function needsLocationLabelRepair(label: string): boolean {
  const parts = label.split(',').map((part) => part.trim());
  const [neighborhood, city, region] = parts;
  if (parts.length !== 3 || !region) return false;
  return (
    /^(?:US|USA|United States(?: of America)?)$/i.test(region) ||
    (isUSState(region) && (!allowsNeighborhoodForCity(city) || isGenericNeighborhood(neighborhood)))
  );
}

function shouldUseNeighborhood(neighborhood: string | null, city: string | null): boolean {
  if (!neighborhood) return false;
  if (!city) return true;
  return allowsNeighborhoodForCity(city) && !isGenericNeighborhood(neighborhood);
}

/** True when a 3-part label looks like a US "Neighborhood, City, ST" string. */
function isUSNeighborhoodTriplet(parts: string[]): boolean {
  return parts.length === 3 && /^[A-Z]{2}$/.test(parts[2] ?? '');
}

/**
 * True when a 3-part string's first component is a neighborhood that should be
 * dropped in favor of its parent city (e.g. "Georgetown, Raleigh, NC" or
 * "District 3, Zurich, Switzerland"), while leaving "City, Region, Country"
 * labels like "Toronto, Ontario, Canada" untouched.
 */
function shouldDropLeadingNeighborhood(parts: string[]): boolean {
  if (parts.length < 3) return false;
  const first = parts[0] ?? null;
  const second = parts[1] ?? null;
  if (isGenericNeighborhood(first)) return true;
  return isUSNeighborhoodTriplet(parts) && !shouldUseNeighborhood(first, second);
}

function formatRegion(region: string | null, countryCode?: string | null): string | null {
  if (!region) return null;
  return countryCode?.toLowerCase() === 'us' ? abbreviateUSState(region) : region;
}

/**
 * A reverse-geocoded place as "Neighborhood, City, ST" in major borough/metro
 * cities where sub-localities are recognizable on their own (e.g. "Astoria,
 * New York, NY", "SoHo, New York, NY", "Shoreditch, London, England"), and
 * "City, ST" everywhere else so obscure subdivisions like "Georgetown" or
 * "Downtown" in Raleigh never replace the city name.
 */
export function formatPlaceLabel(place: {
  neighborhood?: string | null;
  city?: string | null;
  region?: string | null;
  countryCode?: string | null;
}): string {
  const rawNeighborhood = cleanPart(place.neighborhood);
  const city = cleanPart(place.city);
  const neighborhood = shouldUseNeighborhood(rawNeighborhood, city) ? rawNeighborhood : null;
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
 * neighborhood alone for cities that promote neighborhoods (e.g. NYC/London),
 * and drops unrecognized or generic neighborhoods ("Georgetown, Raleigh, NC"
 * → "Raleigh, NC") even on cached labels.
 */
export function formatWidgetLocation(location: string): string {
  const parts = location
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length >= 3) {
    if (shouldDropLeadingNeighborhood(parts)) return parts.slice(1).join(', ');
    return parts[0] ?? location;
  }
  return location;
}

/**
 * First meaningful component of a "City, Region, Country" or
 * "Neighborhood, City, ST" label (skipping neighborhoods for US cities outside
 * `NEIGHBORHOOD_CITIES` and generic neighborhoods like "Downtown").
 */
export function cityFromLocation(location: string | null | undefined): string {
  if (!location) return '';
  const parts = location
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
  const first = parts[0] ?? '';
  if (shouldDropLeadingNeighborhood(parts)) {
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

/** The home title: the temperature now, then the place, as the widget says it ("64° Seattle"). */
export function homeTitle(city: string, temperature: string | null): string {
  return city && temperature ? `${temperature} ${city}` : city;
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
