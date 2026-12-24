// The rainy cat's umbrella, for render-riso-scenes.mjs.
import { cream, group, pen, pink } from './riso-pen.mjs';

// Four panels, pink and cream by turns, with every seam meeting at the crown.
const openCanopy =
  pen('M209 9C164 9 130 24 128 55Q151 44 167 55Q171 24 209 9Z', pink) +
  pen('M209 9Q171 24 167 55Q185 42 208 54Q205 30 209 9Z', cream) +
  pen('M209 9Q205 30 208 54Q229 43 249 54Q246 24 209 9Z', pink) +
  pen('M209 9Q246 24 249 54Q265 44 289 54C287 24 254 9 209 9Z', cream) +
  pen('M209 9V3', 'none', 4);
// Blown inside out, the same panels hang from the crown and the ribs poke past the rim.
const insideOut =
  pen('M209 60C172 59 146 46 140 25Q158 34 174 24Q182 46 209 60Z', pink) +
  pen('M209 60Q182 46 174 24Q192 34 209 25Q206 42 209 60Z', cream) +
  pen('M209 60Q206 42 209 25Q226 34 244 24Q236 46 209 60Z', pink) +
  pen('M209 60Q236 46 244 24Q260 34 278 25C272 46 246 59 209 60Z', cream) +
  pen('M140 25L135 18M174 24L172 16M209 25V17M244 24L246 16M278 25L283 18', 'none', 3);

export function umbrella({ tip, squash, flipped }) {
  const [sx, sy] = squash;
  return group(
    `rotate(${-10 - tip} 209 126)`,
    pen('M209 11V137Q209 151 223 140', 'none', 4) +
      group(
        `translate(209 56) scale(${sx} ${sy}) translate(-209 -56)`,
        flipped ? insideOut : openCanopy,
      ),
  );
}

// The gust, drawing by drawing. 0 looks up at a lull, 1-2 catch the wind, 3-7 are the
// struggle with it inside out, 8 snaps it back and 9 settles. The app strings these
// together (`rainFrame`): 0-2 then 8-9 is a tug that comes to nothing, and 3-7
// repeat for a longer fight. The umbrella leads, then the paws, body, face and tail.
const tips = [-6, 8, 17, 14, 19, 15, 21, 17, -9, 3];
const squashes = [
  [1, 0.96],
  [1, 1.06],
  [0.9, 1.2],
  [1, 1],
  [1.05, 0.88],
  [0.96, 1.1],
  [1.06, 0.86],
  [0.97, 1.06],
  [1.08, 0.8],
  [0.98, 1.04],
];
const hands = [
  [2, 2],
  [-1, -1],
  [-5, -5],
  [-9, -5],
  [-11, -3],
  [-8, -6],
  [-12, -4],
  [-9, -6],
  [3, 4],
  [1, 1],
];
const bodies = [-3, 0, 7, 14, 17, 15, 18, 15, 5, -2];
const nods = [-4, -1, 3, 12, 17, 13, 18, 14, 8, -3];
const whips = [-1, -3, 2, 9, 17, 11, 19, 12, 15, 5];
const bobs = [-1, -1, 0, 3, 5, 3, 5, 4, -2, 2];

export function gust(tick) {
  if (tick < 10)
    return {
      tip: tips[tick],
      squash: squashes[tick],
      flipped: tick > 2 && tick < 8,
      hand: hands[tick],
      body: bodies[tick],
      face: nods[tick],
      whip: whips[tick],
      bob: bobs[tick],
    };
  // Between gusts nothing quite holds still: a sway that runs down from the
  // umbrella to the tail, and a breath.
  const sway = (lag) => Math.sin(((tick - lag) * Math.PI) / 5);
  return {
    tip: 3 * sway(0),
    squash: [1, 1 + 0.03 * sway(1)],
    flipped: false,
    hand: [-1.5 * sway(1), sway(1)],
    body: 1.5 * sway(1.5),
    face: 2 * sway(2),
    whip: 4 * sway(3),
    bob: 1.5 * sway(2.5),
  };
}
