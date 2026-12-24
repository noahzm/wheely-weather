// How the cat takes the cold and the drizzle, drawing by drawing, for
// render-riso-scenes.mjs. The app strings the pieces together (`sleetFrame` and
// `drizzleFrame` in homeScene.ts), so each one has to run on from any other.

const sway = (tick, lag) => Math.sin(((tick - lag) * Math.PI) / 5);

// Sleet: arms folded, scarf up to the nose and not amused. 0-4 are a shiver that
// repeats for as long as it lasts, and 10-14 stand there and take it, rubbing an arm
// to keep warm. 5-9 then 15-19 are one long sigh: the eyes roll up at the cloud, and a
// cold breath drifts off and thins out.
const shivers = [-3, 2.5, -2.5, 3, 0];
const sigh = [
  { tilt: -4, sag: -3, tail: 1, look: [-1, -3] },
  { tilt: -6, sag: -4, tail: 2, look: [-3, -4] },
  { tilt: -4, sag: 1, tail: 1, look: [-3, -4] },
  { tilt: 1, sag: 4, tail: -2, shut: true },
  { tilt: 3, sag: 5, tail: -3, shut: true },
  { tilt: 3, sag: 5, tail: -3, look: [1, 1] },
  { tilt: 3, sag: 4, tail: -2, look: [1, 1] },
  { tilt: 2, sag: 3, tail: -1 },
  { tilt: 1, sag: 2, tail: 0 },
  { tilt: 0, sag: 1, tail: 0 },
];
export function shiver(tick) {
  if (tick < 5)
    return { x: shivers[tick], tilt: -shivers[tick] * 0.5, sag: 3, rub: 0, tail: shivers[tick] };
  if (tick < 10 || tick > 14) {
    const i = tick < 10 ? tick - 5 : tick - 10;
    return { x: 0, rub: 0, ...sigh[i], breath: (i - 1) / 9 };
  }
  const rub = Math.sin(((tick - 10) * 2 * Math.PI) / 5);
  return { x: 0, tilt: 0.5 * rub, sag: 1 + 0.6 * rub, rub: 3 * rub, tail: -1.5 * rub };
}

// The breath: a stream of little puffs blown out one behind the other, that run
// together into a plume. Each slows, swells and rises, then thins to nothing, so the
// plume lets go of the scarf and trails away from the back.
const PUFFS = 12;
const LIFE = 0.72;
export function breath(t) {
  return Array.from({ length: PUFFS }, (_, i) => {
    const blown = (i / (PUFFS - 1)) * (1 - LIFE);
    const age = (t - blown) / LIFE;
    if (age <= 0 || age >= 1) return { r: 0 };
    const out = 1 - (1 - age) ** 2.2;
    // The first out carry furthest and swell the most.
    const force = 1 - (0.35 * i) / (PUFFS - 1);
    const swell = Math.min(1, 0.35 + age * 1.6) * Math.min(1, (1 - age) * 2.2);
    return {
      x: 208 + 52 * out * force,
      y: 109 - 13 * age ** 1.6 + 2.5 * Math.sin(i * 1.3 + age * 3) * age,
      r: 7 * swell * force,
    };
  }).filter(({ r }) => r > 0.7);
}

// Drizzle: the eyes follow a drop down for 0-4, it lands on 5 and makes the cat
// jump, 7-8 shake it off the paw, and 10-19 hold the paw out for another.
const looks = [
  [2, -10],
  [3, -8],
  [3, -5],
  [3, 0],
  [3, 4],
  [3, 4],
  [1, 0],
  [3, 3],
  [3, 3],
  [2, 2],
];
const nods = [-8, -6, -2, 3, 6, -9, -13, -4, 0, 2];
const paws = [0, 0, 0, 1, 2, 9, -16, -9, 5, 1];
const hops = [0, 0, 0, 0, 1, 3, -5, -2, 1, 0];
const tails = [0, -2, -3, -2, 0, 5, 14, 10, 4, 1];
export function drip(tick) {
  if (tick < 10)
    return {
      drop: tick < 5 ? 42 + tick * 13 : undefined,
      splash: tick - 5,
      look: looks[tick],
      nod: nods[tick],
      paw: paws[tick],
      hop: hops[tick],
      tail: tails[tick],
      startled: tick === 5 || tick === 6,
      squeezed: tick === 7,
    };
  return {
    look: tick < 13 ? [2, 2] : [1, 0],
    nod: -1.5 + 1.5 * sway(tick, 1),
    paw: 2 * sway(tick, 0),
    hop: 0.8 * sway(tick, 2),
    tail: 3 * sway(tick, 3),
  };
}
