import { describe, expect, it } from 'vitest';

import { THRESHOLDS } from '../domain/constants';
import { ICY_REASON, weatherCodeReason, windReason, worseTier } from './conditionReasons';

describe('shared condition explanations', () => {
  it('rates freezing precipitation as ice and leaves clear skies unmentioned', () => {
    expect(weatherCodeReason({ weatherCode: 66 })).toEqual(ICY_REASON);
    expect(weatherCodeReason({ weatherCode: 0 })).toBeNull();
  });

  it('uses the limiting gust and converts only its display value', () => {
    expect(windReason(8, 42, 'celsius', THRESHOLDS)).toEqual({
      text: 'Dangerous gusts (68 km/h)',
      tier: 'bad',
    });
    expect(windReason(8, undefined, 'fahrenheit', THRESHOLDS)).toBeNull();
  });

  it('never downgrades an issue when a second reading is absent or milder', () => {
    expect(worseTier('poor', null)).toBe('poor');
    expect(worseTier('poor', 'fair')).toBe('poor');
    expect(worseTier('poor', 'bad')).toBe('bad');
  });
});
