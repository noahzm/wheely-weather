import { describe, expect, it } from 'vitest';

import {
  allowsNeighborhoodForCity,
  cityFromLocation,
  formatPlaceLabel,
  formatWidgetLocation,
  isGenericNeighborhood,
  needsLocationLabelRepair,
  homeTitle,
  resolveHomeCity,
  resolveLocationChipName,
} from './locationTitle';

describe('resolveHomeCity', () => {
  it('prefers the saved location name in live mode and the mock label in mock mode', () => {
    expect(resolveHomeCity('Durham, NC', 'Mock: Wait For It', false)).toBe('Durham');
    expect(resolveHomeCity('Durham, NC', 'Mock: Wait For It', true)).toBe('Mock: Wait For It');
    expect(resolveHomeCity(null, 'Raleigh, NC')).toBe('Raleigh');
    expect(resolveHomeCity(null, 'SoHo, New York, NY')).toBe('SoHo');
  });
});

describe('homeTitle', () => {
  it('leads with the temperature when there is one', () => {
    expect(homeTitle('Seattle', '64°')).toBe('64° Seattle');
    expect(homeTitle('Seattle', null)).toBe('Seattle');
    expect(homeTitle('', '64°')).toBe('');
  });
});

describe('cityFromLocation', () => {
  it('takes the first component of a comma-separated label', () => {
    expect(cityFromLocation('Toronto, Ontario, Canada')).toBe('Toronto');
  });

  it('trims surrounding whitespace', () => {
    expect(cityFromLocation('  Hamilton , Ontario')).toBe('Hamilton');
  });

  it('passes through a label with no separator', () => {
    expect(cityFromLocation('Reykjavík')).toBe('Reykjavík');
  });

  it('returns an empty string for missing or blank labels', () => {
    const missing: string | undefined = undefined;
    expect(cityFromLocation(null)).toBe('');
    expect(cityFromLocation(missing)).toBe('');
    expect(cityFromLocation('   ')).toBe('');
  });
});

describe('resolveLocationChipName', () => {
  it('prefers city from label when available (e.g. MapKit format)', () => {
    expect(
      resolveLocationChipName({
        label: 'Raleigh, NC',
        displayName: 'United States',
      }),
    ).toBe('Raleigh');
  });

  it('falls back to displayName when label is absent (e.g. Nominatim format)', () => {
    expect(
      resolveLocationChipName({
        label: '',
        displayName: 'Boulder, CO, United States',
      }),
    ).toBe('Boulder');
  });

  it('handles raw city names without separators', () => {
    expect(
      resolveLocationChipName({
        label: 'Girona',
        displayName: 'Spain',
      }),
    ).toBe('Girona');
  });

  it('falls back to Location when both are empty', () => {
    expect(resolveLocationChipName({})).toBe('Location');
  });
});

describe('formatPlaceLabel', () => {
  it('abbreviates US states, whatever case the country code is in', () => {
    expect(formatPlaceLabel({ city: 'Raleigh', region: 'North Carolina', countryCode: 'us' })).toBe(
      'Raleigh, NC',
    );
    expect(formatPlaceLabel({ city: 'Cary', region: 'North Carolina', countryCode: 'US' })).toBe(
      'Cary, NC',
    );
  });

  it('keeps a region that is already abbreviated', () => {
    expect(formatPlaceLabel({ city: 'Durham', region: 'NC', countryCode: 'US' })).toBe(
      'Durham, NC',
    );
  });

  it('leaves regions outside the US alone', () => {
    expect(formatPlaceLabel({ city: 'Toronto', region: 'Ontario', countryCode: 'CA' })).toBe(
      'Toronto, Ontario',
    );
    expect(formatPlaceLabel({ city: 'Georgia', region: 'Georgia', countryCode: null })).toBe(
      'Georgia, Georgia',
    );
  });

  it('falls back to the city alone, then to "Your Location"', () => {
    expect(formatPlaceLabel({ city: 'Monaco', region: null })).toBe('Monaco');
    expect(formatPlaceLabel({ city: null, region: 'Nunavut', countryCode: 'CA' })).toBe(
      'Your Location',
    );
    expect(formatPlaceLabel({})).toBe('Your Location');
  });

  it('leads with a distinct neighborhood while preserving city and region', () => {
    expect(
      formatPlaceLabel({
        neighborhood: 'SoHo',
        city: 'New York',
        region: 'New York',
        countryCode: 'us',
      }),
    ).toBe('SoHo, New York, NY');
    expect(
      formatPlaceLabel({
        neighborhood: 'Williamsburg',
        city: 'New York',
        region: 'NY',
        countryCode: 'US',
      }),
    ).toBe('Williamsburg, New York, NY');
    expect(
      formatPlaceLabel({
        neighborhood: 'Shoreditch',
        city: 'London',
        region: 'England',
        countryCode: 'GB',
      }),
    ).toBe('Shoreditch, London, England');
  });

  it('deduplicates when neighborhood matches city and ignores blank parts', () => {
    expect(
      formatPlaceLabel({
        neighborhood: 'Brooklyn',
        city: 'brooklyn',
        region: 'NY',
        countryCode: 'US',
      }),
    ).toBe('Brooklyn, NY');
    expect(
      formatPlaceLabel({
        neighborhood: '   ',
        city: 'Raleigh',
        region: 'North Carolina',
        countryCode: 'US',
      }),
    ).toBe('Raleigh, NC');
    expect(
      formatPlaceLabel({
        neighborhood: 'SoHo',
        city: null,
        region: 'New York',
        countryCode: 'US',
      }),
    ).toBe('SoHo, NY');
  });
});

describe('formatWidgetLocation', () => {
  it('keeps one- and two-part place labels intact', () => {
    expect(formatWidgetLocation('Raleigh')).toBe('Raleigh');
    expect(formatWidgetLocation('Raleigh, NC')).toBe('Raleigh, NC');
    expect(formatWidgetLocation('Toronto, Ontario')).toBe('Toronto, Ontario');
  });

  it('collapses three-part neighborhood labels to the neighborhood alone', () => {
    expect(formatWidgetLocation('SoHo, New York, NY')).toBe('SoHo');
    expect(formatWidgetLocation('Upper West Side, New York, NY')).toBe('Upper West Side');
    expect(formatWidgetLocation('Shoreditch, London, England')).toBe('Shoreditch');
  });

  it('falls back to City, ST when a cached three-part label has a generic neighborhood', () => {
    expect(formatWidgetLocation('Downtown, Raleigh, NC')).toBe('Raleigh, NC');
    expect(formatWidgetLocation('Central Business District, New Orleans, LA')).toBe(
      'New Orleans, LA',
    );
    expect(formatWidgetLocation('District 3, Zurich, Switzerland')).toBe('Zurich, Switzerland');
  });
});

describe('generic neighborhood filtering', () => {
  it('detects generic urban-core, directional, and numbered division names', () => {
    expect(isGenericNeighborhood('Downtown')).toBe(true);
    expect(isGenericNeighborhood('  city   center ')).toBe(true);
    expect(isGenericNeighborhood('Northside')).toBe(true);
    expect(isGenericNeighborhood('District 2')).toBe(true);
    expect(isGenericNeighborhood('Ward 5')).toBe(true);
    expect(isGenericNeighborhood('SoHo')).toBe(false);
    expect(isGenericNeighborhood('Upper West Side')).toBe(false);
    expect(isGenericNeighborhood('Downtown Raleigh')).toBe(false);
    expect(isGenericNeighborhood(null)).toBe(false);
  });

  it('drops generic neighborhoods in formatPlaceLabel when a city is present', () => {
    expect(
      formatPlaceLabel({
        neighborhood: 'Downtown',
        city: 'Raleigh',
        region: 'North Carolina',
        countryCode: 'US',
      }),
    ).toBe('Raleigh, NC');
    expect(
      formatPlaceLabel({
        neighborhood: 'City Center',
        city: 'Durham',
        region: 'NC',
        countryCode: 'US',
      }),
    ).toBe('Durham, NC');
    // Still keeps the neighborhood if no parent city exists.
    expect(
      formatPlaceLabel({
        neighborhood: 'Downtown',
        city: null,
        region: 'NC',
        countryCode: 'US',
      }),
    ).toBe('Downtown, NC');
  });

  it('skips generic and non-metro neighborhoods in cityFromLocation, formatWidgetLocation, and formatPlaceLabel', () => {
    expect(allowsNeighborhoodForCity('New York')).toBe(true);
    expect(allowsNeighborhoodForCity('Queens')).toBe(true);
    expect(allowsNeighborhoodForCity('London')).toBe(true);
    expect(allowsNeighborhoodForCity('Raleigh')).toBe(false);
    expect(allowsNeighborhoodForCity(null)).toBe(false);

    // Keeps neighborhoods in NYC/boroughs (like Astoria in Queens or SoHo in New York)
    expect(
      formatPlaceLabel({
        neighborhood: 'Astoria',
        city: 'Queens',
        region: 'New York',
        countryCode: 'US',
      }),
    ).toBe('Astoria, Queens, NY');
    expect(formatWidgetLocation('Astoria, Queens, NY')).toBe('Astoria');
    expect(cityFromLocation('Astoria, Queens, NY')).toBe('Astoria');

    // Drops obscure subdivisions like "Georgetown" in Raleigh — both live and cached
    expect(
      formatPlaceLabel({
        neighborhood: 'Georgetown',
        city: 'Raleigh',
        region: 'North Carolina',
        countryCode: 'US',
      }),
    ).toBe('Raleigh, NC');
    expect(formatWidgetLocation('Georgetown, Raleigh, NC')).toBe('Raleigh, NC');
    expect(cityFromLocation('Georgetown, Raleigh, NC')).toBe('Raleigh');
    expect(resolveHomeCity('Georgetown, Raleigh, NC', null)).toBe('Raleigh');

    expect(cityFromLocation('Downtown, Raleigh, NC')).toBe('Raleigh');
    expect(resolveHomeCity('Downtown, Raleigh, NC', null)).toBe('Raleigh');
    expect(resolveHomeCity(null, 'Central, Austin, TX')).toBe('Austin');
  });
});

describe('needsLocationLabelRepair', () => {
  it.each([
    ['Georgetown, Raleigh, USA', true],
    ['Georgetown, Raleigh, North Carolina', true],
    ['Downtown, Brooklyn, NY', true],
    ['Astoria, Queens, NY', false],
    ['Raleigh, NC', false],
    ['Toronto, Ontario, Canada', false],
    ['Raleigh, NC, ', false],
  ] as const)('checks %s', (label, expected) => {
    expect(needsLocationLabelRepair(label)).toBe(expected);
  });
});
