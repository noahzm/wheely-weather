// Building the snow cat, for render-riso-scenes.mjs: the snow cat itself, the beanie,
// and what everyone does drawing by drawing. 0-4 pack a snowball, 5-9 lean in and press
// it on the snow cat's head, 10-14 pat it down, as often as it takes, and 15-19 stand
// back, look pleased and scoop up more. The app strings them together (`snowFrame`).
import { cream, group, ink, pen, pink } from './riso-pen.mjs';

// `hand` is the near paw, `other` the far one. `squash` presses the snow cat down.
const building = [
  { lean: -4, hand: [129, 125], other: [113, 104], ball: [120, 115, 14.5], squash: 0, tail: 5 },
  { lean: 5, hand: [115, 105], other: [97, 84], ball: [104, 96, 14.5], squash: 0, tail: 8 },
  { lean: 14, hand: [98, 98], other: [77, 80], ball: [86, 92, 14.5], squash: 0, tail: 2 },
  { lean: 21, hand: [88, 103], other: [68, 92], ball: [75, 107, 13], squash: 0.06, tail: -5 },
  { lean: 24, hand: [84, 112], other: [92, 116], ball: [74, 121, 11.5], squash: 0.17, tail: -8 },
  { lean: 21, hand: [78, 92], other: [96, 117], ball: [74, 117, 10], squash: 0.02, tail: -4 },
  { lean: 19, hand: [82, 82], other: [96, 116], ball: [74, 115, 10], squash: -0.05, tail: 1 },
  { lean: 22, hand: [78, 95], other: [96, 117], ball: [74, 116, 10], squash: 0, tail: 5 },
  { lean: 25, hand: [75, 109], other: [95, 119], ball: [74, 122, 9], squash: 0.15, tail: 2 },
  { lean: 24, hand: [76, 108], other: [95, 118], ball: [74, 121, 9], squash: 0.1, tail: -4 },
  { lean: 12, hand: [96, 106], other: [106, 120], ball: [74, 118, 8], squash: -0.09, tail: 2 },
  { lean: -2, hand: [124, 124], other: [132, 134], ball: [74, 123, 6], squash: 0.05, tail: 9 },
  { lean: -5, hand: [128, 128], other: [136, 136], squash: -0.02, tail: 12 },
  { lean: 9, hand: [126, 170], other: [110, 160], ball: [118, 171, 11], squash: 0, tail: 4 },
  { lean: 5, hand: [130, 155], other: [111, 137], ball: [119, 147, 13], squash: 0, tail: -2 },
];
const looks = { 0: [2, 2], 1: [3, 1], 2: [3, 2], 8: [2, 0], 13: [1, 6], 14: [1, 5] };
export function build(tick) {
  if (tick > 4) {
    const i = tick - 5;
    // Pleased with it while standing back.
    return { ...building[i], look: looks[i] ?? [3, 4], happy: i === 11 || i === 12 };
  }
  const beat = Math.sin((tick * 2 * Math.PI) / 5);
  const lag = Math.sin(((tick - 1) * 2 * Math.PI) / 5);
  const x = 121;
  const y = 131 + 1.5 * beat;
  // One paw cups the ball from below while the far one pats it round.
  const turn = 0.5 * beat;
  return {
    lean: 2 + 1.5 * lag,
    hand: [x + 13 * Math.cos(0.7 - turn), y + 13 * Math.sin(0.7 - turn)],
    other: [x - 9 * Math.cos(0.9 + turn), y - 14 * Math.sin(0.9 + turn)],
    ball: [x, y, 14.5],
    squash: 0,
    tail: 6 * lag,
    look: [1, 4],
  };
}

/** The snow cat shuts its eyes when it's patted, and winks once its maker looks pleased. */
export function snowcat(tick, squash) {
  const shut = squash > 0.08;
  const wink = tick === 17 || tick === 18;
  const rightEye = wink ? 'M71 137q5 -5 9 0' : 'M76 135v2';
  const face = shut ? 'M52 137l8 -1M72 137l8 -1' : `M57 136v2${rightEye}`;
  return group(
    `translate(75 189) scale(${1 + squash * 0.6} ${1 - squash}) translate(-75 -189)`,
    pen('M42 189C24 169 51 135 75 143Q122 148 108 189Z', cream) +
      pen('M43 137L49 113L61 123L83 122L95 110L103 139Q96 158 74 155Q49 156 43 137Z', cream) +
      pen(face, 'none', shut || wink ? 2.6 : 4) +
      pen('M66 142L55 146L67 147Z', pink, 1.5) +
      pen('M77 167v1M78 178v1', 'none', 4),
  );
}

export function snowball([x, y, r]) {
  return (
    pen(`M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`, cream) +
    // A dent or two, so it doesn't pass for a paw.
    (r > 10 ? pen(`M${x - r * 0.45} ${y}q1 4 5 5M${x - 1} ${y - r * 0.45}h.1`, 'none', 2) : '')
  );
}

/** A little wool beanie perched between the ears, in the head's own points. */
export function beanie(flop) {
  return group(
    'rotate(3 170 20)',
    // The ears again, parted by the hat.
    pen('M138 29Q139 8 144 0Q147 -3 158 20ZM183 18Q191 -3 195 0Q201 9 200 28Z', ink) +
      pen('M155 20Q153 -6 170 -7Q187 -6 185 19Z', pink) +
      pen('M165 -3Q162 5 163 13M175 -3Q178 5 177 13', 'none', 2) +
      pen(
        'M151 24Q149 16 156 15Q170 11 184 14Q191 15 190 22Q189 27 183 25Q170 21 157 27Q152 28 151 24Z',
        cream,
      ) +
      pen('M163 17v5M171 16v5M179 16v5', 'none', 1.8, ink) +
      group(
        `translate(${flop} ${Math.abs(flop) * 0.3})`,
        pen('M164 -9C163 -18 177 -18 176 -9C176 -2 164 -2 164 -9Z', cream),
      ),
  );
}
