import { describe, expect, it } from 'vitest';

import { isSkyUnderStatusBar, keepScenes, sceneKey, sceneKind } from './homeScene';

describe('isSkyUnderStatusBar', () => {
  const topInset = 62;

  it('is true at rest and while pulled down', () => {
    expect(isSkyUnderStatusBar(-160, topInset)).toBe(true);
    expect(isSkyUnderStatusBar(-260, topInset)).toBe(true);
  });

  it('turns false once content reaches the compact bar', () => {
    expect(isSkyUnderStatusBar(-106, topInset)).toBe(false);
    expect(isSkyUnderStatusBar(400, topInset)).toBe(false);
  });
});

describe('sceneKind', () => {
  it('names the night version of a sky only after dark', () => {
    expect(sceneKind('rain', false)).toBe('rain');
    expect(sceneKind('rain', true)).toBe('night-rain');
  });
});

describe('keepScenes', () => {
  const day = { scene: 'clear', parked: false } as const;
  const wet = { scene: 'rain', parked: true } as const;
  const night = { scene: 'night-clear', parked: false } as const;
  const names = (scenes: { scene: string; parked: boolean }[]) => scenes.map((s) => s.scene);

  it('tells a parked scene from a ridden one', () => {
    expect(sceneKey(day)).not.toBe(sceneKey({ ...day, parked: true }));
  });

  it('moves a returning scene to the end instead of doubling it', () => {
    expect(names(keepScenes([day, wet], day))).toEqual(['rain', 'clear']);
  });

  it('drops the oldest past the limit', () => {
    expect(names(keepScenes([day, wet], night, 2))).toEqual(['rain', 'night-clear']);
  });
});
