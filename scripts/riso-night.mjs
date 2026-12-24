// What render-riso-scenes.mjs adds after dark.
import { blue, cream, group, ink, pen, red } from './riso-pen.mjs';

// The night sky's inks. The rider keeps its own, so it stays the brightest
// thing in the scene.
const moonInk = '#ffe9a6';
const moonlight = { [cream]: '#a9b4e0', [blue]: '#5f78bd' };
export function moonlit(art) {
  let lit = art;
  for (const [day, night] of Object.entries(moonlight)) lit = lit.replaceAll(day, night);
  return lit;
}
// A black cat on a dark sky needs an edge: a thin moonlit rim around the pose.
export const rimDefs =
  '<filter id="rim" x="-10%" y="-10%" width="120%" height="120%"><feMorphology in="SourceAlpha" operator="dilate" radius="1.5"/><feComponentTransfer result="edge"><feFuncA type="discrete" tableValues="0 1"/></feComponentTransfer><feFlood flood-color="#7f8fd0"/><feComposite in2="edge" operator="in" result="glow"/><feMerge><feMergeNode in="glow"/><feMergeNode in="SourceGraphic"/></feMerge></filter>';
export const rimmed = (art) => `<g filter="url(#rim)">${art}</g>`;

// Lights on after dark: a lamp on the bars and a red blinker under the saddle.
export function lamps(tick) {
  const blink = tick % 10 < 5;
  return (
    pen('M196 95L206 93Q212 100 206 107L196 105Z', moonInk, 2.2) +
    pen('M217 93L230 88M219 101L238 103M216 109L230 117', 'none', 3.2, moonInk) +
    pen('M64 118L73 118L73 126L64 126Z', blink ? red : ink, 2) +
    (blink ? pen('M57 115L51 112M56 122H49M57 129L51 132', 'none', 2, red) : '')
  );
}

function star(x, y, size, twinkle) {
  const r = twinkle ? size * 0.55 : size;
  const n = r * 0.28;
  return group(
    `translate(${x} ${y})`,
    pen(`M0 ${-r}L${n} ${-n}L${r} 0L${n} ${n}L0 ${r}L${-n} ${n}L${-r} 0L${-n} ${-n}Z`, moonInk, 0),
  );
}
// Each star dims on its own beat, a few drawings at a time.
export const stars = (tick, spots) =>
  spots.map(([x, y, size], i) => star(x, y, size, (tick + i * 7) % 20 < 4)).join('');

// The sun's night shift: the same spot, size and face, dozing on a crescent.
export function moon({ kind, swing, sitOut }) {
  // Barely a nod over the paws-on-hips pose, whose sky loops too fast for more.
  const nod = (sitOut ? 0.8 : 3) * swing;
  const crescent = pen(
    'M12 -37C-18 -44 -40 -22 -38 4C-36 31 -8 46 20 34C2 27 -8 14 -8 -2C-8 -17 0 -30 12 -37Z',
    moonInk,
  );
  const glasses =
    pen('M-39 -9L-9 -9Q-8 4 -17 4Q-24 4 -25 -5Q-27 4 -33 3Q-39 2 -39 -9Z', ink, 1.5) +
    pen('M-19 -6l-2 5M-35 -6l-2 4', 'none', 1.6, cream);
  const lids = pen('M-32 -4q4 4 8 0M-19 -4q4 4 8 0', 'none', 2.8);
  return group(
    `rotate(${nod})`,
    crescent + (kind === 'heat' ? glasses : lids) + pen('M-26 11Q-19 17 -12 10', 'none', 2.4),
  );
}
