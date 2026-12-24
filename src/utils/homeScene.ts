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

type Drawings = readonly number[];
const drawings = (from: number, to: number): Drawings =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i);
const repeat = (part: Drawings, times: number): Drawings =>
  Array.from({ length: times }, () => part).flat();

// These poses string acts and pauses together from pieces of their sheet. Every
// piece is a multiple of five drawings, to keep the line boil and the rain in step.

// Paws on hips sighs or kicks the tire, then rests for a while.
const SIGH = drawings(0, 9);
const KICK = drawings(10, 14);
const PAUSE = drawings(15, 19);
const PAWS_ON_HIPS: Drawings = [
  ...SIGH,
  ...repeat(PAUSE, 3),
  ...KICK,
  ...repeat(PAUSE, 5),
  ...SIGH,
  ...repeat(PAUSE, 7),
  ...SIGH,
  ...repeat(PAUSE, 4),
  ...KICK,
  ...repeat(PAUSE, 2),
  ...KICK,
  ...repeat(PAUSE, 6),
];

// The umbrella sways, gets a tug that comes to nothing, or blows inside out and
// takes a shorter or longer struggle to win back.
const SWAY = drawings(10, 19);
const CATCH = drawings(0, 2);
const STRUGGLE = drawings(3, 7);
const RECOVER = drawings(8, 9);
const TUG: Drawings = [...CATCH, ...RECOVER];
const blownOut = (rounds: number): Drawings => [...CATCH, ...repeat(STRUGGLE, rounds), ...RECOVER];
const UMBRELLA: Drawings = [
  ...SWAY,
  ...TUG,
  ...SWAY,
  ...blownOut(2),
  ...repeat(SWAY, 3),
  ...TUG,
  ...repeat(SWAY, 2),
  ...blownOut(1),
  ...SWAY,
  ...TUG,
  ...TUG,
  ...repeat(SWAY, 2),
  ...blownOut(3),
  ...repeat(SWAY, 3),
];

// In the sleet the cat stands with its arms folded. A shiver takes it, for a moment
// or a good while, and now and then it rolls its eyes at the cloud and sighs.
const STAND = repeat(drawings(10, 14), 2);
const SHIVER = drawings(0, 4);
const FED_UP: Drawings = [...drawings(5, 9), ...drawings(15, 19)];
const SLEET: Drawings = [
  ...STAND,
  ...repeat(SHIVER, 3),
  ...STAND,
  ...FED_UP,
  ...repeat(STAND, 2),
  ...repeat(SHIVER, 2),
  ...STAND,
  ...repeat(SHIVER, 4),
  ...FED_UP,
  ...repeat(STAND, 3),
  ...SHIVER,
  ...STAND,
  ...FED_UP,
  ...repeat(STAND, 2),
];

// In the drizzle it holds out a paw, and a drop lands now and then. The drizzle
// itself repeats every ten drawings, so these pieces are all ten long.
const WAIT = drawings(10, 19);
const DROP = drawings(0, 9);
const DRIZZLE: Drawings = [
  ...WAIT,
  ...DROP,
  ...repeat(WAIT, 3),
  ...DROP,
  ...WAIT,
  ...DROP,
  ...DROP,
  ...repeat(WAIT, 4),
  ...DROP,
  ...repeat(WAIT, 2),
];

// In the snow it packs a snowball for a while, presses it on the snow cat, pats it
// down as often as it takes, then stands back and scoops up more.
const PACK = drawings(0, 4);
const PRESS = drawings(5, 9);
const PAT = drawings(10, 14);
const ADMIRE = drawings(15, 19);
const snowballOn = (pats: number): Drawings => [...PRESS, ...repeat(PAT, pats), ...ADMIRE];
const SNOW: Drawings = [
  ...repeat(PACK, 3),
  ...snowballOn(2),
  ...repeat(PACK, 5),
  ...snowballOn(1),
  ...repeat(PACK, 2),
  ...snowballOn(3),
  ...repeat(PACK, 4),
  ...snowballOn(0),
  ...repeat(PACK, 2),
];

const drawingAt = (sequence: Drawings, tick: number) => sequence[tick % sequence.length] ?? 0;
/** Ticks until each of them repeats. */
export const PAWS_CYCLE = PAWS_ON_HIPS.length;
export const UMBRELLA_CYCLE = UMBRELLA.length;
export const SLEET_CYCLE = SLEET.length;
export const DRIZZLE_CYCLE = DRIZZLE.length;
export const SNOW_CYCLE = SNOW.length;
/** The drawing paws on hips is on. */
export const pawsOnHipsFrame = (tick: number): number => drawingAt(PAWS_ON_HIPS, tick);
/** The drawing the cat under the umbrella is on. */
export const umbrellaFrame = (tick: number): number => drawingAt(UMBRELLA, tick);
/** The drawing the cat in the sleet is on. */
export const sleetFrame = (tick: number): number => drawingAt(SLEET, tick);
/** The drawing the cat building the snow cat is on. */
export const snowFrame = (tick: number): number => drawingAt(SNOW, tick);
/** The drawing the cat in the drizzle is on. */
export const drizzleFrame = (tick: number): number => drawingAt(DRIZZLE, tick);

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
