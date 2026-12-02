/** Header title helpers for the weather screen. */

import { abbreviateUSState } from './us-states';

function cleanPart(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  if (!trimmed) return null;
  return trimmed;
}

function formatRegion(region: string | null, countryCode?: string | null): string | null {
  if (!region) return null;
  return countryCode?.toLowerCase() === 'us' ? abbreviateUSState(region) : region;
}

/**
 * A reverse-geocoded place as "Neighborhood, City, ST" when a distinct
 * neighborhood is available (so home headers show "SoHo" like Apple Weather
 * while Settings keeps the full context), "City, ST" otherwise (US states
 * abbreviated to match MapKit search labels), the place alone without a
 * region, or "Your Location" without a place name.
 */
export function formatPlaceLabel(place: {
  neighborhood?: string | null;
  city?: string | null;
  region?: string | null;
  countryCode?: string | null;
}): string {
  const neighborhood = cleanPart(place.neighborhood);
  const city = cleanPart(place.city);
  const region = formatRegion(cleanPart(place.region), place.countryCode);
  const primary = neighborhood ?? city;
  if (!primary) return 'Your Location';
  const distinctCity =
    neighborhood && city && neighborhood.toLowerCase() !== city.toLowerCase() ? city : null;
  return [primary, distinctCity, region].filter(Boolean).join(', ');
}

/**
 * Concise place label for the iOS widgets (Home Screen and Lock Screen).
 * Keeps "City, ST" labels intact, while collapsing "Neighborhood, City, ST"
 * to the neighborhood alone so narrow widgets don't truncate mid-city.
 */
export function formatWidgetLocation(location: string): string {
  const parts = location
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
  return parts.length >= 3 ? (parts[0] ?? location) : location;
}

/** First component of a "City, Region, Country" label. */
export function cityFromLocation(location: string | null | undefined): string {
  return location?.split(',')[0]?.trim() ?? '';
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
