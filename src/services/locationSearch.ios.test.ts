import { beforeEach, describe, expect, it, vi } from 'vitest';

import { resolveSuggestedPlace } from '@/utils/locationRows';

import { repairLegacyLocationLabel } from './locationLabelRepair.ios';
import { resolveSuggestion } from './locationSearch.ios';

const { place, resolve } = vi.hoisted(() => ({ place: vi.fn(), resolve: vi.fn() }));

vi.mock('../../modules/apple-location-search/src/AppleLocationSearchModule', () => ({
  default: { resolve },
}));
vi.mock('../../modules/apple-weatherkit/src/AppleWeatherKitModule', () => ({
  default: { place },
}));

const raleigh = { lat: 35.8, lon: -78.63 };
const astoria = { lat: 40.77, lon: -73.93 };

beforeEach(() => {
  vi.resetAllMocks();
});

describe('resolved iOS locations', () => {
  it.each([
    [raleigh, 'Georgetown', 'Raleigh', 'North Carolina', 'Raleigh, NC'],
    [astoria, 'Astoria', 'Queens', 'New York', 'Astoria, Queens, NY'],
  ])('uses the placemark rules for %j', async (coords, subLocality, locality, state, label) => {
    resolve.mockResolvedValueOnce(coords);
    place.mockResolvedValue({
      subLocality,
      locality,
      administrativeArea: state,
      isoCountryCode: 'US',
    });
    const oldLabel = `${subLocality}, ${locality}, USA`;

    await expect(
      resolveSuggestedPlace(
        { lat: 0, lon: 0, label: oldLabel, _completionId: '1' },
        resolveSuggestion,
      ),
    ).resolves.toMatchObject({ ...coords, label });
    await expect(repairLegacyLocationLabel(coords, oldLabel)).resolves.toBe(label);
    expect(place).toHaveBeenCalledWith(coords.lat, coords.lon);
  });

  it('keeps the original label when Apple has no placemark', async () => {
    resolve.mockResolvedValueOnce(raleigh);
    place.mockResolvedValue(null);
    const label = 'Georgetown, Raleigh, USA';

    await expect(
      resolveSuggestedPlace({ lat: 0, lon: 0, label, _completionId: '1' }, resolveSuggestion),
    ).resolves.toMatchObject({ ...raleigh, label });
    await expect(repairLegacyLocationLabel(raleigh, label)).resolves.toBe(label);
  });

  it('skips reverse geocoding for already formatted labels', async () => {
    await expect(repairLegacyLocationLabel(raleigh, 'Raleigh, NC')).resolves.toBe('Raleigh, NC');
    await expect(repairLegacyLocationLabel(astoria, 'Astoria, Queens, NY')).resolves.toBe(
      'Astoria, Queens, NY',
    );
    expect(place).not.toHaveBeenCalled();
  });
});
