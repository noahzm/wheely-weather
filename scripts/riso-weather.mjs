// The rain and snow both render-riso-scenes.mjs layers are drawn with.
import { blue, cream, group, pen } from './riso-pen.mjs';

// Rain falls its 20 steps in ten drawings. Snow falls half as fast, so its flakes
// come in pairs ten steps apart, and each takes the other's place to loop in ten.
export function fallStep(n, tick, cold) {
  if (!cold) return { i: n, step: (tick * 2 + n * 7) % 20 };
  const i = Math.floor(n / 2);
  return { i, step: (tick + i * 7 + (n % 2) * 10) % 20 };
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
