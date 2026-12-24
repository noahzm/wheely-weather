// The sun, clouds, rain and snow in render-riso-scenes.mjs.
import { blue, cream, group, ink, pen, yellow } from './riso-pen.mjs';

// Drops fall 20 steps, `speed` of them a drawing. In pairs, ten steps apart, each
// takes the other's place, so the weather loops in half the drawings: ten for
// snow, five for the rain around the umbrella.
export function fallStep(n, tick, paired, speed) {
  if (!paired) return { i: n, step: (tick * speed + n * 7) % 20 };
  const i = Math.floor(n / 2);
  return { i, step: (tick * speed + i * 7 + (n % 2) * 10) % 20 };
}
// Snow falls a step a drawing, so it takes four flakes to a path to loop in five.
export function driftStep(n, tick) {
  const i = Math.floor(n / 4);
  return { i, step: (tick + i * 7 + (n % 4) * 5) % 20 };
}
export function snowflake(x, y, i, step) {
  if (i % 3 !== 0) return pen(`M${x + step * 0.5} ${y}v1`, 'none', i % 2 === 0 ? 4 : 3, cream);
  return group(
    `translate(${x + 6 * Math.sin(step * 0.4 + i)} ${y}) rotate(${step * 6})`,
    pen('M-5 0H5M-2 -4L2 4M2 -4L-2 4', 'none', 2, cream),
  );
}
export function raindrop({ x, y, i, step, mist, slant = mist ? 1 : 2.5 }) {
  if (step >= 18)
    return group(
      `translate(${x} 182) scale(${step === 18 ? 0.75 : 1})`,
      pen('M-6 0l-6 -4M1 -3l3 -6M7 0l6 -2', 'none', 2, cream),
    );
  const px = x + (18 - step) * slant;
  const weight = i % 2 === 0 ? 2 : 3;
  return group(
    `translate(${px} ${y}) scale(${mist ? 0.58 : 1})`,
    i % 3 === 0
      ? pen('M2 -7Q2 8 -3 7Q-10 6 2 -7Z', blue, 1.6)
      : pen('M3 -5L-3 6', 'none', weight, cream),
  );
}

export const cloudShape =
  'M-55 15C-76 13 -68 -9 -52 -8Q-53 -30 -30 -25C-23 -49 14 -46 18 -26C36 -38 54 -22 50 -9C73 -16 77 16 56 16Q38 24 19 17Q8 26 -12 18Q-25 24 -38 16Z';
export function cloud({ kind, tick }) {
  const angry = kind === 'storm';
  const eyes = angry
    ? 'M-18 -17L-5 -10M14 -18L4 -10M-9 3Q-1 -4 8 3'
    : 'M-14 -13q4 6 9 0M4 -13q4 6 9 0M-7 1Q-2 -5 6 1';
  const shadow = pen(
    'M-65 4Q-54 11 -43 2Q-33 16 -15 9Q2 17 17 7Q29 15 41 7Q60 12 67 0Q69 16 55 16Q38 24 19 17Q8 26 -12 18Q-25 24 -38 16Q-61 21 -65 4Z',
    blue,
    0,
  );
  const creases = pen(
    'M-46 -11Q-46 -19 -35 -20M24 -21Q38 -26 43 -14M-34 10l5 -6M-28 11l4 -5M33 10l4 -5',
    'none',
    1.7,
  );
  const bolt = pen(
    tick < 4
      ? 'M-8 16L17 16L-4 48L14 43L-27 100L-12 59L-29 63Z'
      : 'M-10 16L10 16L-3 31L7 29L-18 51L-9 36L-20 38Z',
    yellow,
  );
  return (
    pen(cloudShape, cream) +
    shadow +
    pen(cloudShape, 'none', 2.5) +
    creases +
    pen(eyes, 'none', 3) +
    (angry ? bolt : '')
  );
}
export function sun({ kind, tick, spin }) {
  const rays = group(
    `rotate(${tick * spin})`,
    pen(
      'M0 -43L8 -28L21 -37L21 -21L37 -21L28 -8L43 0L28 8L37 21L21 21L21 37L8 28L0 43L-8 28L-21 37L-21 21L-37 21L-28 8L-43 0L-28 -8L-37 -21L-21 -21L-21 -37L-8 -28Z',
      yellow,
    ),
  );
  const glasses =
    pen('M-25 -8Q-15 -12 -2 -8H2Q15 -12 25 -8L22 3Q11 12 3 3L0 -4L-4 4Q-20 12 -23 0Z', ink) +
    pen('M-17 -5l-3 5M11 -5L7 1M16 -5L13 -1', 'none', 2, cream);
  return (
    rays +
    (kind === 'heat' ? glasses : pen('M-10 -7v5M9 -7v5', 'none', 4)) +
    pen('M-10 9Q-3 19 11 8', 'none', 2.6)
  );
}

// What lies on the ground: puddles, drifts of snow or cracks in the heat.
export function horizon({ cold, kind, tick }) {
  const ripple = group(
    `translate(${(tick % 5) * 2} 0)`,
    pen(
      'M20 177Q37 173 55 177Q37 182 20 177M252 188q10 -4 24 0q-13 4 -24 0M73 186q10 -3 27 0q-11 4 -27 0',
      'none',
      1.8,
      blue,
    ),
  );
  if (kind === 'heat') return pen('M15 189h39M121 190h16M273 189h16', 'none', 3);
  if (kind === 'rain' || kind === 'storm' || kind === 'drizzle') return ripple;
  if (cold)
    return pen(
      'M4 194Q19 175 44 187Q56 178 74 192M244 194Q268 174 297 187Q314 168 337 186Q366 175 380 194',
      cream,
    );
  return '';
}
