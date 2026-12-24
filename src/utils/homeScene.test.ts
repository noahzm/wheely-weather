import { describe, expect, it } from 'vitest';

import {
  DRIZZLE_CYCLE,
  drizzleFrame,
  PARKED_CYCLE,
  PAWS_CYCLE,
  pawsOnHipsFrame,
  SLEET_CYCLE,
  sleetFrame,
  SNOW_CYCLE,
  snowFrame,
  umbrellaFrame,
  UMBRELLA_CYCLE,
  parkedFrame,
  isSkyUnderStatusBar,
  keepScenes,
  sceneKey,
  sceneKind,
  settleScene,
  showScene,
  targetScene,
} from './homeScene';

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

describe('scene layers', () => {
  const rain = { scene: 'rain', parked: true } as const;
  const clear = { scene: 'clear', parked: false } as const;
  const night = { scene: 'night-clear', parked: false } as const;
  const start = [{ scene: rain, leaving: false }];
  const names = (layers: ReturnType<typeof showScene>) =>
    layers.map(({ scene, leaving }) => (leaving ? `-${scene.scene}` : scene.scene));

  it('wipes a new scene in on top, then drops the one it covered', () => {
    const wiping = showScene(start, clear);
    expect(names(wiping)).toEqual(['rain', 'clear']);
    expect(targetScene(wiping)).toBe(clear);
    expect(names(settleScene(wiping, sceneKey(clear)))).toEqual(['clear']);
  });

  it('runs a wipe backwards when the rider returns mid-wipe', () => {
    const back = showScene(showScene(start, clear), rain);
    expect(names(back)).toEqual(['rain', '-clear']);
    expect(targetScene(back)).toBe(rain);
    expect(names(settleScene(back, sceneKey(clear)))).toEqual(['rain']);
    expect(names(showScene(back, clear))).toEqual(['rain', 'clear']);
  });

  it('stacks a third scene over a wipe in progress', () => {
    const three = showScene(showScene(start, clear), night);
    expect(names(settleScene(three, sceneKey(clear)))).toEqual(['clear', 'night-clear']);
    expect(names(settleScene(three, sceneKey(night)))).toEqual(['night-clear']);
  });

  it('ignores a wipe that settles after its scene is gone', () => {
    expect(settleScene(start, sceneKey(clear))).toEqual(start);
  });
});

describe('parkedFrame', () => {
  const played = (restFrom: number) =>
    Array.from({ length: PARKED_CYCLE + 1 }, (_, tick) => parkedFrame(tick, restFrom));

  it.each([0, 8, 10])('moves one drawing at a time, resting from %i', (restFrom) => {
    const frames = played(restFrom);
    for (const [tick, frame] of frames.entries()) {
      // The line boil runs off the tick, and the drawings carry it too.
      expect(frame % 10).toBe(tick % 10);
      const next = frames[tick + 1];
      const wraps = frame === restFrom + 9 && next === restFrom;
      if (next !== undefined && !wraps) expect(next).toBe((frame + 1) % 20);
    }
  });

  it('leaves uneven gaps between performances', () => {
    const starts = played(10).flatMap((frame, tick) => (frame === 0 ? [tick] : []));
    const gaps = new Set(starts.slice(1).map((tick, i) => tick - (starts[i] ?? 0)));
    expect(gaps.size).toBeGreaterThan(3);
  });
});

describe('pawsOnHipsFrame', () => {
  const frames = Array.from({ length: PAWS_CYCLE }, (_, tick) => pawsOnHipsFrame(tick));

  it('keeps the line boil in step and never starts one act straight after another', () => {
    for (const [tick, frame] of frames.entries()) {
      expect(frame % 5).toBe(tick % 5);
      if (tick > 0 && (frame === 0 || frame === 10)) expect(frames[tick - 1]).toBe(19);
    }
    expect(frames.at(-1)).toBe(19);
  });

  it('mixes sighs and kicks', () => {
    expect(frames.filter((frame) => frame === 0)).toHaveLength(3);
    expect(frames.filter((frame) => frame === 10)).toHaveLength(3);
  });
});

describe('umbrellaFrame', () => {
  const frames = Array.from({ length: UMBRELLA_CYCLE }, (_, tick) => umbrellaFrame(tick));

  it('keeps the line boil and the rain in step', () => {
    for (const [tick, frame] of frames.entries()) expect(frame % 5).toBe(tick % 5);
  });

  it('always wins the umbrella back before swaying again', () => {
    for (const [tick, frame] of frames.entries()) {
      const before = frames.at(tick - 1);
      if (frame === 10) expect([9, 19]).toContain(before);
      if (frame === 8) expect([2, 7]).toContain(before);
    }
  });

  it('mixes tugs with struggles of different lengths', () => {
    const rounds = frames
      .join(',')
      .split(',8,9')
      .map((gust) => gust.split('3,4,5,6,7').length - 1);
    expect(new Set(rounds)).toEqual(new Set([0, 1, 2, 3]));
  });
});

describe('sleetFrame', () => {
  const frames = Array.from({ length: SLEET_CYCLE }, (_, tick) => sleetFrame(tick));

  it('keeps the line boil and the sleet in step', () => {
    for (const [tick, frame] of frames.entries()) expect(frame % 5).toBe(tick % 5);
  });

  it('lets every breath drift away before anything else', () => {
    for (const [tick, frame] of frames.entries()) {
      if (frame === 9) expect(frames[tick + 1]).toBe(15);
      if (frame === 15) expect(frames[tick - 1]).toBe(9);
    }
  });

  it('shivers for a varying while', () => {
    const bursts = frames.join(',').match(/(?:\b0,1,2,3,4,?)+/g) ?? [];
    expect(new Set(bursts.map((burst) => burst.split('0,1,2,3,4').length - 1)).size).toBe(4);
  });
});

describe('snowFrame', () => {
  const frames = Array.from({ length: SNOW_CYCLE }, (_, tick) => snowFrame(tick));

  it('keeps the line boil and the snow in step', () => {
    for (const [tick, frame] of frames.entries()) expect(frame % 5).toBe(tick % 5);
  });

  it('presses each snowball on before patting it, and pats a varying number of times', () => {
    const pats = frames
      .join(',')
      .split('5,6,7,8,9,')
      .slice(1)
      .map((act) => act.split('10,11,12,13,14').length - 1);
    expect(pats).toEqual([2, 1, 3, 0]);
  });
});

describe('drizzleFrame', () => {
  const frames = Array.from({ length: DRIZZLE_CYCLE }, (_, tick) => drizzleFrame(tick));

  it('keeps the drizzle in step, which repeats every ten drawings', () => {
    for (const [tick, frame] of frames.entries()) expect(frame % 10).toBe(tick % 10);
  });

  it('starts and ends waiting for a drop', () => {
    expect(frames[0]).toBe(10);
    expect(frames.at(-1)).toBe(19);
  });
});
