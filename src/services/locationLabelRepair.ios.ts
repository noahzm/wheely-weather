import { needsLocationLabelRepair } from '@/utils/locationTitle';

import { withTimeout } from './http';
import { fetchLocationName } from './locationGeocoding.ios';

const LABEL_LOOKUP_TIMEOUT_MS = 1800;

/** Best-effort lookup for a name based on Apple's structured placemark. */
export async function lookUpAppleLocationLabel({
  lat,
  lon,
}: {
  lat: number;
  lon: number;
}): Promise<string | undefined> {
  try {
    const label = await withTimeout(fetchLocationName(lat, lon), LABEL_LOOKUP_TIMEOUT_MS);
    return label && label !== 'Your Location' ? label : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Older MapKit titles and reverse-geocoded names can contain a neighborhood,
 * city and a US state or country. Resolve these from coordinates, since a
 * three-part title can also contain a legitimate city, state and country.
 */
export async function repairLegacyLocationLabel(
  place: { lat: number; lon: number },
  label: string,
): Promise<string> {
  if (!needsLocationLabelRepair(label)) return label;
  return (await lookUpAppleLocationLabel(place)) ?? label;
}
