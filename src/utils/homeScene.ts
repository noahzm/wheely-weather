import type { Sky } from '@/domain/weather-codes';

/** The compact navigation bar's height under the status bar (iOS). */
export const NAV_BAR_HEIGHT = 44;

/**
 * Whether the home scene's sky is still what sits under the status bar at a
 * scroll offset. The large-title screen rests at a negative offset (its
 * content inset); once content scrolls up under the compact navigation bar,
 * the bar blurs the page instead, so the sky is gone from behind the status
 * bar. Pulling down past the rest position keeps the sky there.
 */
export function isSkyUnderStatusBar(scrollY: number, topInset: number): boolean {
  return scrollY < -(topInset + NAV_BAR_HEIGHT);
}

/** Every sky the home scene paints, by day and after dark. */
export type SceneKind = Sky | `night-${Sky}`;

/** The scene for a sky, in its night colors when the hour it shows is dark. */
export function sceneKind(sky: Sky, dark: boolean): SceneKind {
  return dark ? `night-${sky}` : sky;
}

/** A painted scene: its sky, and whether the cat is off the bike. */
export interface HomeScene {
  scene: SceneKind;
  parked: boolean;
}

export const sceneKey = ({ scene, parked }: HomeScene): string => `${scene}-${parked}`;

/**
 * The scenes to keep mounted: the ones already up, then `next` last. Past
 * `limit` the oldest go, since every scene holds tens of megabytes of pixels.
 */
export function keepScenes(kept: readonly HomeScene[], next: HomeScene, limit = 2): HomeScene[] {
  const others = kept.filter((scene) => sceneKey(scene) !== sceneKey(next));
  return [...others, next].slice(-limit);
}

/** How many extra beats the cat rests between one performance and the next. */
const RESTS = [1, 3, 0, 2, 4, 1, 2];
const LOOP = 20;
const REST = 10;
/** Ticks until the rests repeat. */
export const PARKED_CYCLE = RESTS.reduce((sum, rest) => sum + LOOP + rest * REST, 0);

/**
 * The drawing a parked cat is on. It plays through its 20, looping the ten
 * from `restFrom` a different number of times each round, so its act never
 * comes back on the beat. Those ten hold still, and the weather repeats in them.
 */
export function parkedFrame(tick: number, restFrom: number): number {
  let t = tick % PARKED_CYCLE;
  for (const rest of RESTS) {
    const length = LOOP + rest * REST;
    if (t < length) {
      if (t < restFrom) return t;
      const rested = t - restFrom;
      return rested < (rest + 1) * REST ? restFrom + (rested % REST) : t - rest * REST;
    }
    t -= length;
  }
  return 0;
}

// Paws on hips has two acts on its sheet, then a five-drawing rest.
const SIGH = { start: 0, length: 10 };
const KICK = { start: 10, length: 5 };
const PAUSE = { start: 15, length: 5 };
/** What it does, and how many pauses follow: neither comes round on the beat. */
const PAWS_ON_HIPS = [
  { act: SIGH, pauses: 3 },
  { act: KICK, pauses: 5 },
  { act: SIGH, pauses: 7 },
  { act: SIGH, pauses: 4 },
  { act: KICK, pauses: 2 },
  { act: KICK, pauses: 6 },
];
const PAWS_FRAMES = PAWS_ON_HIPS.flatMap(({ act, pauses }) =>
  [act, ...Array.from({ length: pauses }, () => PAUSE)].flatMap(({ start, length }) =>
    Array.from({ length }, (_, i) => start + i),
  ),
);
/** Ticks until paws on hips repeats. */
export const PAWS_CYCLE = PAWS_FRAMES.length;

/** The drawing paws on hips is on: sighs and tire kicks, mixed up between the pauses. */
export function pawsOnHipsFrame(tick: number): number {
  return PAWS_FRAMES[tick % PAWS_CYCLE] ?? 0;
}

/** A scene on screen: the last is on top, and wipes in over the ones under it. */
export interface SceneLayer {
  scene: HomeScene;
  /** Wiping back out, uncovering the scene under it. */
  leaving: boolean;
}

/** The scene the layers are headed for: the top one that isn't on its way out. */
export const targetScene = (layers: readonly SceneLayer[]): HomeScene | undefined =>
  layers.findLast((layer) => !layer.leaving)?.scene;

/**
 * Brings `next` on. A new scene goes on top; one still showing under a wipe is
 * uncovered again instead, so changing your mind mid-wipe runs it backwards.
 */
export function showScene(layers: readonly SceneLayer[], next: HomeScene): SceneLayer[] {
  const key = sceneKey(next);
  const index = layers.findIndex((layer) => sceneKey(layer.scene) === key);
  if (index === -1) return [...layers, { scene: next, leaving: false }];
  return layers.map((layer, i) => ({ ...layer, leaving: i > index }));
}

/** Drops what a finished wipe leaves unseen: the layer that left, or all those it now covers. */
export function settleScene(layers: readonly SceneLayer[], key: string): SceneLayer[] {
  const index = layers.findIndex((layer) => sceneKey(layer.scene) === key);
  if (layers[index]?.leaving) return layers.filter((_, i) => i !== index);
  return layers.slice(Math.max(0, index));
}
