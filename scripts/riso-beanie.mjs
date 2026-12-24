// The wool beanie the snowy cat wears, for render-riso-scenes.mjs. It's drawn in the
// head's own points, over the ears, and puts them back poking out at the sides.
import { cream, group, ink, pen, pink } from './riso-pen.mjs';

// The pompom lags behind as the cat leans in with the snowball, then bobs a little.
const leans = [2, 4, 5, 6, 4, 2, 0, -4, -6, -5];
export function beanie(tick) {
  const flop = leans[tick] ?? 1.5 * Math.sin((tick * Math.PI) / 5);
  return group(
    'translate(0 2)',
    pen('M140 26Q136 -14 168 -15Q201 -14 199 24Z', pink) +
      pen('M155 -8Q149 6 150 18M168 -12V16M182 -8Q188 6 187 18', 'none', 2) +
      pen(
        'M127 27Q123 8 128 -4Q131 -7 145 14L148 24ZM191 22L193 12Q205 -8 209 -5Q213 6 208 25Z',
        ink,
      ) +
      pen(
        'M124 31Q121 20 131 18Q168 9 206 15Q215 17 212 26Q210 31 203 29Q168 22 133 34Q126 35 124 31Z',
        cream,
      ) +
      pen('M140 20v8M152 17v8M165 15v8M178 15v8M191 16v8', 'none', 1.8) +
      group(
        `translate(${flop} ${Math.abs(flop) * 0.3})`,
        pen('M158 -15C156 -27 178 -28 177 -15C177 -6 159 -5 158 -15Z', cream),
      ),
  );
}
