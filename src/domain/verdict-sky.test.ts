import { describe, expect, it } from 'vitest';

import { THRESHOLDS } from './constants';
import { getVerdictSky } from './verdict-sky';
import { getSky } from './weather-codes';

describe('getVerdictSky', () => {
  it('paints the weather the verdict rates', () => {
    expect(getVerdictSky('yes', false, 2)).toBe('partly');
    expect(getVerdictSky('no', false, 95)).toBe('storm');
  });

  it('falls back to the verdict without a known code', () => {
    expect(getVerdictSky('yes', false, null)).toBe('clear');
    expect(getVerdictSky('maybe', false, 10)).toBe('partly');
    expect(getVerdictSky('no', false, null)).toBe('rain');
  });

  it('shows heat for a dry hot ride, including heat index and missing codes', () => {
    const dry = { temperature: 93, dewpoint: 45 };
    expect(getVerdictSky('no', false, 0, dry)).toBe('heat');
    expect(getVerdictSky('maybe', false, 2, dry)).toBe('heat');
    expect(getVerdictSky('no', false, null, dry)).toBe('heat');
    expect(getVerdictSky('no', false, 0, { temperature: 80, dewpoint: 78, heatIndex: 103 })).toBe(
      'heat',
    );
    expect(
      getVerdictSky(
        'no',
        false,
        0,
        { temperature: 90, dewpoint: 85 },
        {
          ...THRESHOLDS,
          TEMPERATURE: { ...THRESHOLDS.TEMPERATURE, MARGINAL_MAX: 94 },
        },
      ),
    ).toBe('heat');
  });

  it('keeps wet and wintry skies, and never mistakes cold for heat', () => {
    for (const code of [3, 45, 63, 95, 71, 66]) {
      expect(getVerdictSky('no', false, code, { temperature: 100, dewpoint: 60 })).toBe(
        getSky(code),
      );
    }
    expect(getVerdictSky('no', false, 0, { temperature: 20, dewpoint: 10 })).toBe('clear');
    expect(getVerdictSky('yes', false, 0, { temperature: 68, dewpoint: 40 })).toBe('clear');
  });

  it('uses the rating’s acclimatized hot band and leaves waiting scenes blank', () => {
    const thresholds = {
      ...THRESHOLDS,
      TEMPERATURE: { ...THRESHOLDS.TEMPERATURE, MARGINAL_MAX: 94 },
    };
    const weather = { temperature: 86, dewpoint: 40 };
    expect(getVerdictSky('maybe', false, 0, weather, thresholds)).toBe('clear');
    expect(getVerdictSky('maybe', false, 0, weather)).toBe('heat');
    expect(getVerdictSky('yes', true, 0, weather)).toBeNull();
  });

  it('keeps the plain page while waiting for a later window', () => {
    expect(getVerdictSky('yes', true, 1)).toBeNull();
  });

  it('paints the rain an hour is rated for when its code still says dry', () => {
    const likely = { temperature: 66, dewpoint: 59, rainChance: 63 };
    expect(getVerdictSky('maybe', false, 3, { ...likely, precipitation: 0.5 })).toBe('drizzle');
    expect(getVerdictSky('maybe', false, 3, { ...likely, precipitation: 2 })).toBe('rain');
    expect(getVerdictSky('maybe', false, null, { ...likely, precipitation: null })).toBe('rain');
    expect(
      getVerdictSky('maybe', false, 2, { ...likely, temperature: 25, precipitation: 0.5 }),
    ).toBe('snow');
  });

  it('keeps the dry sky when rain is unlikely or only a trace, and other weather as it is', () => {
    const mild = { temperature: 66, dewpoint: 59 };
    expect(getVerdictSky('yes', false, 3, { ...mild, rainChance: 30, precipitation: 2 })).toBe(
      'overcast',
    );
    expect(getVerdictSky('yes', false, 3, { ...mild, rainChance: 63, precipitation: 0.1 })).toBe(
      'overcast',
    );
    for (const code of [45, 51, 66, 95]) {
      expect(getVerdictSky('no', false, code, { ...mild, rainChance: 90, precipitation: 5 })).toBe(
        getSky(code),
      );
    }
  });
});
