// Fender's holiday costumes. Each is a function of the drawing's motion, so capes and
// flags can follow the scarf: { tick, wave, curl, pose, night }.
// Riding parts use the rider's own points (jersey 53-150, 48-115); standing and snow
// parts use the scene's; hats use the head's (ears peak at 150,3 and 190,4).
import { blue, cream, green, group, ink, pen, pink, red, yellow } from './riso-pen.mjs';
const orange = '#ff6c2f',
  violet = '#9d7ad2',
  glow = '#ffe9a6';
const at = (x, y, art, k = 1, a = 0) => group(`translate(${x} ${y}) rotate(${a}) scale(${k})`, art);
const butt = (art) => `<g stroke-linecap="butt">${art}</g>`;
const fur = (d, w = 9) => pen(d, 'none', w + 5) + pen(d, 'none', w, cream);

/** A sleeve from shoulder [a] round the elbow [b] to the paw [c], or on across the chest to [e]. */
export function sleeve([a, b, c, e], fill, cuff) {
  const across = e ? `L${e}` : '';
  const d = `M${a}Q${b} ${c}${across}`;
  const p = (t) =>
    [0, 1].map((i) =>
      e
        ? c[i] + (e[i] - c[i]) * (t * 1.6 - 0.62)
        : (1 - t) ** 2 * a[i] + 2 * t * (1 - t) * b[i] + t * t * c[i],
    );
  return {
    under: pen(d, 'none', 13),
    over:
      pen(d, 'none', 8, fill) +
      (cuff
        ? butt(
            pen(`M${p(0.68)}L${p(0.9)}`, 'none', 15) +
              pen(`M${p(0.72)}L${p(0.9)}`, 'none', 11, cuff),
          )
        : ''),
  };
}
// A shape with a pattern cut to it.
let cuts = 0;
export const cut = (d, fill, art) => {
  cuts += 1;
  const id = `h${cuts}`;
  return `<clipPath id="${id}"><path d="${d}"/></clipPath>${pen(d, fill)}<g clip-path="url(#${id})">${art}</g>${pen(d)}`;
};
const ears = pen('M138 29Q139 8 144 0Q147 -3 158 20ZM183 18Q191 -3 195 0Q201 9 200 28Z', ink);

const party = group(
  'translate(169 22) rotate(-4) scale(.77) translate(-169 -22)',
  cut(
    'M152 22L166 -11H174L187 21Q170 29 152 22Z',
    yellow,
    pen('M150 14L190 1M150 32L192 17M158 -4L180 -11', 'none', 6, pink),
  ) + pen('M161 -12C160 -22 180 -22 179 -12C179 -4 161 -4 161 -12Z', cream, 2.8),
);
const bow =
  pen('M0 0L-13 -8Q-16 0 -13 9ZM0 0L13 -8Q16 0 13 9Z', pink, 2.2) +
  pen('M-4 -4H4V5H-4Z', pink, 2.2);
export const newyear = ({ wave = 0, curl = 0, pose }) => ({
  scarf: cream,
  tail: lowTail(curl),
  standTail: standTail(curl),
  // A powder-blue tuxedo with a ruffled shirt.
  coat: blue,
  sleeve: blue,
  cuff: cream,
  hat: party,
  rideOver:
    pen(
      `M72 62Q46 ${58 + wave / 3} 16 ${62 + wave}L34 ${74 + wave * 0.7}L12 ${87 + wave}Q40 ${95 + wave / 3} 62 92`,
      blue,
    ) +
    pen(`M34 ${74 + wave * 0.7}Q48 ${74 + wave / 3} 62 75`, 'none', 2.2) +
    pen('M109 47Q110 68 124 88L128 60Z', ink),
  rideNeck: pen('M118 60Q118 80 134 92L150 80V66Z', cream) + at(136, 78, bow, 0.95, 14),
  back:
    { rain: pen('M134 140L108 166L128 168L132 178L158 152Z', blue), heat: '' }[pose] ??
    pen('M144 146L130 178L148 172L160 152ZM194 146L208 178L190 172L180 152Z', blue),
  front:
    pen('M157 98Q160 130 171 152Q184 130 192 100Z', cream, 6) +
    pen('M166 128q5 5 10 0M166 136q5 5 10 0M168 144q3 3 6 0', 'none', 2),
  neck: at(174, 119, bow, 1),
  snow:
    pen('M176 96Q170 134 152 166H120V96Z', cream, 6) +
    pen('M153 128h.1M151 138h.1M149 148h.1', 'none', 3.4),
  snowBack: pen('M184 140L218 172L200 173L193 181L172 150Z', blue),
  snowNeck: at(168, 119, bow, 1, -6),
});

const rose =
  pen('M168 71Q186 68 206 71', 'none', 6) +
  pen('M168 71Q186 68 206 71', 'none', 2.6, green) +
  pen('M184 70Q184 83 197 82Q197 72 184 70Z', green, 2.2) +
  at(
    214,
    69,
    pen('M-10 -8Q-5 -13 0 -9Q5 -13 10 -8Q13 6 0 11Q-13 6 -10 -8Z', red, 2.6) +
      pen('M-10 -7Q-6 3 1 2Q8 2 10 -7M-4 -8Q0 -3 4 -8', 'none', 2.2),
    1.05,
    72,
  );
const heart = (x, y, k = 1, fill = cream) =>
  at(x, y, pen('M0 9C-16 -1 -9 -12 0 -5C9 -12 16 -1 0 9Z', fill, 2), k);
const kerchief = pen('M121 46Q108 58 118 66Q138 82 158 80L166 67Z', red);
export const valentine = ({ curl = 0, pose }) => ({
  standTail: standTail(curl),
  scarf: red,
  scarfArt: heart(163, 122, 0.8) + heart(188, 121, 0.8),
  coat: pink,
  hat: pose === 'sleet' ? '' : rose,
  keepBeanie: true,
  ride: heart(70, 92) + heart(82, 67, 0.9) + heart(96, 90, 0.9),
  rideNeck: kerchief,
  front: pose === 'rain' ? heart(150, 142, 1.25) : heart(170, 136, 1.25),
  neck: pen('M140 104Q148 122 172 125Q190 124 196 112L184 100Z', red),
  snow: heart(187, 141, 1.25),
  snowNeck: pen('M146 104Q180 124 203 105L201 117Q162 130 145 117Z', red),
});

const cap =
  ears +
  cut(
    'M148 25Q143 -8 169 -9Q192 -9 191 20Q170 13 148 25Z',
    yellow,
    pen('M160 -14Q152 4 156 26', 'none', 9, cream) + pen('M160 -14Q152 4 156 26', 'none', 4, pink),
  ) +
  pen('M164 23Q161 5 177 2Q196 0 200 19Q184 16 164 23Z', pink);
const beads = (x, turn) =>
  group(
    `translate(${x} 148) rotate(${turn})`,
    [
      [17, 0, pink],
      [-17, 0, yellow],
      [0, 17, cream],
      [0, -17, blue],
    ]
      .map(([a, b, c]) => pen(`M${a} ${b}h.1`, 'none', 10) + pen(`M${a} ${b}h.1`, 'none', 5.6, c))
      .join(''),
  );
const pennant = (x, y, dir, wave) =>
  pen(
    `M${x} ${y + 2}Q${x + dir * 16} ${y + 1 + wave / 2} ${x + dir * 34} ${y + 12 + wave / 2}Q${x + dir * 16} ${y + 14 + wave / 3} ${x} ${y + 21}Z`,
    orange,
  ) +
  pen(`M50 146L${x} ${y}`, 'none', 6.5) +
  pen(`M50 146L${x} ${y}`, 'none', 2.6, cream);
export const bike = ({ tick = 0, wave = 0, curl = 0, pose, parked = pose !== 'riding' }) => ({
  standTail: standTail(curl),
  coat: green,
  hat: cap,
  scarf: yellow,
  ride: pen('M84 40L97 122L112 120L98 40Z', cream) + pen('M91 40L105 122', 'none', 5, pink),
  rideNeck: pen('M121 46Q108 58 118 66Q138 82 158 80L166 67Z', yellow),
  front: pen('M128 124H204V139H128Z', cream) + pen('M128 131.500H204', 'none', 5, pink),
  neck: pen('M140 104Q148 120 172 123Q190 122 196 111L184 100Z', yellow),
  snowNeck: pen('M146 104Q180 124 203 105L201 117Q162 130 145 117Z', yellow),
  snow:
    pen('M128 130L214 126V141L128 145Z', cream) + pen('M128 137.500L214 133.500', 'none', 5, pink),
  bike:
    (parked ? pennant(46, 56, 1, 0) : pennant(32, 34, -1, wave)) +
    beads(50, parked ? 0 : tick * 27) +
    beads(195, parked ? 0 : tick * 27),
});

const crown =
  pen('M151 24L147 -2L160 9L169 -9L179 9L191 -3L188 23Q169 17 151 24Z', yellow) +
  pen('M169 5v4', 'none', 5.5, red) +
  pen('M157 11h.1M181 10h.1', 'none', 4.4, pink);
const flecks = (pts) => pen(pts.map(([x, y]) => `M${x} ${y}l1 4`).join(''), 'none', 3.2);
// Tails. Black on black runs together, so a tail always has sky between it and an arm,
// and leaves from his rump rather than from behind a prop.
// Standing, for every costume: low behind the legs, then up in a hook clear of the elbow.
const standTail = (curl) =>
  pen(
    `M152 150C130 ${178 + curl * 0.2} 97 ${180 - curl * 0.2} 94 ${161 - curl * 0.4}Q${92 - curl * 0.2} ${147 - curl * 0.5} ${105 + curl * 0.3} ${146 - curl * 0.4}`,
    'none',
    10,
  );
// Riding under something that flies out behind: the same hook, below it.
const lowTail = (curl) =>
  pen(
    `M60 99C40 118 -4 ${120 + curl * 0.3} -7 ${98 + curl * 0.6}Q-7 ${84 + curl * 0.7} 4 ${84 + curl * 0.6}`,
    'none',
    10,
  );
const cape = (w, hem) =>
  `M128 44C98 32 66 ${42 + w / 3} ${hem}C46 ${88 + w * 0.7} 62 ${98 + w / 3} 84 86Q108 78 124 62Z`;
export const cat = ({ wave: w = 0, curl = 0, pose }) => ({
  scarf: cream,
  scarfArt: flecks([
    [152, 114],
    [166, 120],
    [182, 118],
    [197, 114],
  ]),
  standTail: standTail(curl),
  coat: yellow,
  sleeve: yellow,
  hat: crown,
  tail: lowTail(curl),
  rideOver:
    pen(cape(w, `24 ${40 + w}Q14 ${64 + w} 20 ${94 + w}`), red) +
    pen(
      `M24 ${40 + w}L36 ${42 + w * 0.8}Q27 ${66 + w} 33 ${91 + w * 0.8}L20 ${94 + w}Q14 ${64 + w} 24 ${40 + w}Z`,
      cream,
    ) +
    flecks([
      [26, 48 + w],
      [22, 63 + w],
      [24, 80 + w],
    ]) +
    pen(
      `M50 ${54 + w * 0.5}Q66 ${54 + w / 3} 84 48M48 ${78 + w * 0.5}Q62 ${80 + w / 3} 78 73`,
      'none',
      2.2,
    ),
  rideNeck:
    pen('M118 42Q98 52 106 68Q128 88 158 81L168 66Z', cream) +
    flecks([
      [110, 58],
      [118, 69],
      [134, 77],
    ]),
  back:
    pose === 'rain'
      ? pen('M146 104Q126 130 112 168Q144 180 178 172V104Z', red) +
        pen('M114 160Q144 171 178 163V174Q142 182 110 171Z', cream) +
        flecks([
          [124, 166],
          [142, 171],
          [160, 170],
        ])
      : pen('M146 104Q126 130 118 172Q168 180 221 172Q212 128 190 106Z', red) +
        pen('M120 162Q168 171 219 162L222 174Q168 182 116 174Z', cream) +
        flecks([
          [129, 166],
          [168, 170],
          [208, 166],
        ]),
  front: pen('M170 143h.1M170 152h.1', 'none', 4),
  neck:
    pen('M141 101Q132 112 134 123Q152 122 170 130Q190 122 206 124Q204 110 186 100Z', cream) +
    flecks([
      [142, 112],
      [156, 117],
      [182, 117],
      [196, 114],
    ]) +
    pen('M164 128Q170 120 176 128Q170 139 164 128Z', pink, 2.4),
  snow: pen('M152 130h.1M154 140h.1M156 150h.1', 'none', 4),
  snowBack:
    pen('M172 104Q214 104 226 166Q200 180 172 168Z', red) +
    pen('M172 160Q200 170 224 156L228 168Q200 182 172 172Z', cream) +
    flecks([
      [186, 169],
      [204, 168],
      [218, 163],
    ]),
  snowNeck:
    pen('M146 104Q180 122 206 101L212 114Q168 136 144 120Z', cream) +
    flecks([
      [156, 114],
      [172, 119],
      [188, 115],
      [201, 108],
    ]),
});

const witch = group(
  'translate(169 20) rotate(-6) scale(.88) translate(-169 -20)',
  pen('M153 20Q161 4 163 -9Q172 -16 185 -8Q178 -8 176 -3Q178 8 187 19Z', ink) +
    pen('M153 20Q157 14 159 8Q169 12 181 8L187 19Q169 25 153 20Z', orange, 2) +
    pen('M167 12h9v9h-9Z', yellow, 2) +
    pen('M139 22Q169 14 201 21Q203 26 197 28Q169 31 143 29Q136 26 139 22Z', ink, 2.2, cream),
);
const pumpkin = (lit) =>
  pen('M0 -12Q0 -19 -6 -20', 'none', 7) +
  pen('M0 -12Q0 -19 -6 -20', 'none', 3, green) +
  pen('M-17 0C-18 -18 18 -18 17 0C17 17 -17 17 -17 0Z', orange) +
  pen('M-7 -13Q-13 0 -7 12M7 -13Q13 0 7 12', 'none', 1.5) +
  pen(
    'M-10 -3L-6 -9L-2 -3ZM3 -3L7 -9L11 -3ZM-11 2L-6 4L-3 2L1 5L5 2L11 2Q6 11 -1 10Q-9 9 -11 2Z',
    lit ? glow : ink,
    lit ? 1.4 : 0.6,
  );
export const halloween = ({ wave: w = 0, curl = 0, pose, parked = pose !== 'riding', night }) => ({
  standTail: standTail(curl),
  coat: orange,
  sleeve: orange,
  scarf: violet,
  hat: witch,
  lamps: false,
  tail: pen(
    `M60 97C34 106 -7 ${108 + curl * 0.3} -10 ${88 + curl * 0.6}C-11 ${76 + curl * 0.7} -5 ${71 + curl * 0.6} 4 ${73 + curl * 0.6}`,
    'none',
    10,
  ),
  rideOver:
    pen(
      cape(
        w,
        `26 ${34 + w}L34 ${46 + w}L20 ${52 + w}L32 ${61 + w}L19 ${71 + w}L33 ${76 + w}L28 ${88 + w}`,
      ),
      violet,
    ) +
    pen(
      `M50 ${51 + w * 0.5}Q66 ${52 + w / 3} 84 48M50 ${72 + w * 0.5}Q62 ${76 + w / 3} 78 71`,
      'none',
      2.2,
    ),
  rideNeck: pen('M112 30Q100 54 112 72Q136 88 160 80L168 66L130 60Z', violet),
  back:
    pose === 'rain'
      ? pen('M146 104Q126 130 110 166L123 160L131 174L144 163L155 176L166 164L178 172V104Z', violet)
      : pen(
          'M146 104Q126 130 116 168L128 162L136 175L149 164L160 177L171 164L183 177L193 164L205 175L221 167Q211 128 190 106Z',
          violet,
        ),
  snowBack: pen('M172 104Q214 104 226 160L213 158L207 172L195 163L186 174L172 164Z', violet),
  snowNeck: pen(
    'M146 104Q180 122 206 101L216 118L202 117L194 128L182 122L170 132L160 123L148 127L144 118Z',
    violet,
  ),
  neck:
    pen(
      'M137 100Q124 116 126 134L142 126L156 135L171 126L185 135L198 126L213 133Q212 114 188 98Z',
      violet,
    ) + pen('M146 113l-3 7M194 112l3 7', 'none', 2.2),
  bike:
    pen('M52 116L160 110', 'none', 8) +
    pen('M52 116L160 110', 'none', 3.8, cream) +
    group(
      'rotate(-9 60 116)',
      pen('M58 107L36 101L4 97L11 107L0 114L10 121L3 132L38 129L59 124Z', yellow) +
        pen('M44 104L46 128M34 109L14 109M34 119L14 121', 'none', 2.2),
    ) +
    (parked ? '' : pen('M62 109h7v13h-7Z', red, 2)) +
    pen('M190 98L208 92', 'none', 3) +
    (night ? pen('M237 93L245 90M239 101H247M236 109L244 112', 'none', 3.4, glow) : '') +
    at(216, 101, pumpkin(night), 0.95),
});

const santa = group(
  'translate(170 24) scale(.88) translate(-170 -24)',
  pen('M153 21Q150 -6 168 -12Q187 -8 188 19Z', red) +
    pen('M174 -11Q152 -18 139 -2Q134 5 136 12L147 11Q150 1 164 -1', red) +
    pen('M130 14C129 4 147 4 146 14C146 23 130 23 130 14Z', cream) +
    pen(
      'M150 26Q147 17 154 15Q170 10 186 13Q194 14 193 22Q192 28 185 26Q170 22 157 29Q151 30 150 26Z',
      cream,
    ),
);
const present =
  pen('M-11 -9H11V10H-11Z', pink, 2.4) +
  pen('M0 -9V10', 'none', 3.4, yellow) +
  pen('M0 -9Q-10 -19 -9 -10ZM0 -9Q10 -19 9 -10Z', yellow, 2);
const cane =
  pen('M0 12V-10Q0 -19 -7 -18T-12 -10', 'none', 8.5) +
  pen('M0 12V-10Q0 -19 -7 -18T-12 -10', 'none', 4, cream) +
  pen('M-2 0h4M-2 -8h4M-6 -18v.1', 'none', 3, red);
const sack =
  at(-13, -34, present, 0.95, -10) +
  at(12, -36, cane, 1, 10) +
  pen('M-17 -25Q-40 -8 -34 14Q-26 31 0 30Q30 31 34 12Q36 -10 17 -25Q0 -19 -17 -25Z', green) +
  fur('M-17 -25Q0 -19 17 -25', 5) +
  pen('M-22 -4Q-25 8 -17 18M20 -8Q25 2 22 12', 'none', 2.2);
const buckle = pen('M-8 -8H8V8H-8Z', yellow, 2.4) + pen('M-3 -3H3V3H-3Z', ink, 1);
const bulbs = [
  [60, 134, pink],
  [70, 121, yellow],
  [87, 125, blue],
  [97, 137, pink],
  [94, 114, yellow],
  [110, 115, pink],
  [126, 115, blue],
  [142, 115, yellow],
  [158, 115, pink],
  [127, 142, yellow],
  [142, 133, blue],
  [157, 125, pink],
  [180, 114, yellow],
  [187, 130, blue],
];
export const christmas = ({ tick = 0, curl = 0, pose, parked = pose !== 'riding' }) => ({
  standTail: standTail(curl),
  scarf: green,
  coat: red,
  sleeve: red,
  cuff: cream,
  hat: santa,
  // Up between the coat and the sack, and over in a hook.
  tail: pen(
    `M62 101C36 100 47 78 49 64C${52 + curl * 0.3} ${42 - curl * 0.2} ${30 + curl * 0.4} ${36 - curl * 0.3} ${27 + curl * 0.5} ${52 - curl * 0.3}`,
    'none',
    9.5,
  ),
  // Round the waist, square to his leaning back, and down in front of the thigh, so the belt and leg don't join up.
  ride: pen('M46 58Q86 63 117 118', 'none', 8.5) + at(95, 86, buckle, 0.85, -36),
  rideNeck:
    pen('M116 48Q108 66 130 76L156 80L150 46Z', ink) +
    fur('M116 48Q108 66 130 76Q144 82 156 80', 10),
  ground: ['riding', 'heat', 'snow'].includes(pose) ? '' : at(56, 164, sack, 0.78, 0),
  front: pen('M130 140H206', 'none', 9) + at(170, 140, buckle, 1),
  neck: pen('M145 109Q168 127 194 112L186 96H150Z', ink) + fur('M145 109Q168 127 194 112', 9),
  snow: pen('M130 141L214 137', 'none', 9) + at(178, 139, buckle, 1, -3),
  snowNeck: fur('M150 111Q176 124 199 110', 9),
  bike:
    (parked ? '' : pen('M76 117L8 117L50 148', 'none', 4) + at(17, 96, sack, 0.66)) +
    bulbs
      .map(
        ([x, y, c], i) =>
          pen(`M${x} ${y}h.1`, 'none', 10.5) +
          pen(`M${x} ${y}h.1`, 'none', 6.2, (i + Math.floor(tick / 5)) % 4 ? c : cream),
      )
      .join(''),
});
