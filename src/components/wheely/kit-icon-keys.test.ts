import { describe, expect, it } from 'vitest';

import { GEAR_TIPS } from '@/domain/kit-copy';

import { resolveKitIcon } from './kit-icon-keys';

const allTipIcons = Object.values(GEAR_TIPS).flatMap((mode) =>
  Object.values(mode).flatMap((tip) => tip.items.map((item) => item.icon)),
);

describe('resolveKitIcon', () => {
  it('has a kit illustration for every gear tip', () => {
    const unresolved = allTipIcons.filter((icon) => resolveKitIcon(icon).kind !== 'kit');
    expect(unresolved).toEqual([]);
  });

  it('resolves kit glyphs, shared drawings and weather tips', () => {
    expect(resolveKitIcon('BibShorts')).toEqual({ kind: 'kit', name: 'BibShorts' });
    expect(resolveKitIcon('Layers')).toEqual({ kind: 'kit', name: 'Gilet' });
    expect(resolveKitIcon('Thermometer')).toEqual({ kind: 'kit', name: 'Thermometer' });
    expect(resolveKitIcon('CloudRain')).toEqual({ kind: 'weather', key: 'CloudRain' });
    expect(resolveKitIcon('Unicycle')).toEqual({ kind: 'unknown' });
  });
});
