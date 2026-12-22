/** Existing non-iOS names are already formatted by the search and geocoding services. */
export function repairLegacyLocationLabel(
  _place: { lat: number; lon: number },
  label: string,
): Promise<string> {
  return Promise.resolve(label);
}
