// The scenery repeats horizontally behind the title and the rider. Draw the
// two ends at the same height and slope so the hills join on wide screens.
import sharp from 'sharp';
import { passes, printFrame, writeSheet } from './riso-print.mjs';

const ink = '#191716';
const paper = '#ffedc8';
const line = (d, fill = 'none', stroke = ink, weight = 2.6) =>
  `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${weight}"/>`;
const place = (x, y, scale, art) =>
  `<g transform="translate(${x} ${y}) scale(${scale})">${art}</g>`;

const cloud =
  'M-110 20C-124 16 -113 -8 -91 -4Q-94 -28 -63 -23C-58 -50 -39 -49 -23 -47C-4 -88 50 -66 47 -32Q74 -43 83 -14C116 -20 123 19 95 20Q85 28 62 22Q44 32 21 24Q-4 32 -26 23Q-47 30 -68 23Q-95 29 -110 20Z';
const puff =
  line(cloud, paper) +
  line(
    'M-78 -7Q-74 -15 -65 -13M-53 -23Q-48 -38 -34 -35M14 -54Q31 -53 35 -39M74 12l6 -5M83 12l5 -4',
    'none',
    ink,
    2.2,
  );
const edges =
  place(-204, 180, 0.55, puff) +
  place(57, 216, 0.82, puff) +
  place(576, 219, 0.72, puff) +
  place(763, 177, 0.45, puff) +
  place(858, 232, 0.66, puff);
const sprigs = line(
  'M112 319q-2 -9 -10 -11M114 317l5 -13M120 318l10 -7M519 312l-7 -9M523 312l3 -11M162 333l-4 -6M168 332l4 -7M480 332l-5 -6M486 331l4 -6',
  'none',
  ink,
  2.4,
);
const tree = (color) =>
  line('M-7 -17C-30 -19 -19 -45 -14 -58Q-6 -90 5 -73C15 -56 33 -23 7 -17Z', color) +
  line('M0 1Q2 -24 -2 -52M0 -28L-9 -39M0 -36L8 -46');
function landscape(far, near, dry = false) {
  const ridge = line(
    'M-323 264C-208 264 -215 330 -97 274S34 230 140 279C217 316 210 348 320 349C460 350 452 279 535 265S647 327 746 272S855 264 963 264V384H-323Z',
    far,
  );
  // Keep the deepest valley above the tire contact line (y=340), even
  // when the nearer hill and the distant ridge reach their lows together.
  const meadow = line(
    'M-323 307H-311C-241 307 -231 275 -165 289S-84 329 48 309Q82 297 126 301C194 306 218 320 315 320C422 320 470 290 533 291C610 290 624 325 734 295S895 307 951 307H963V384H-323Z',
    near,
  );
  const trees =
    place(-171, 291, 0.86, tree(near)) +
    place(-143, 298, 1.18, tree(near)) +
    place(136, 305, 0.96, tree(near)) +
    place(164, 315, 0.61, tree(near)) +
    place(501, 296, 0.71, tree(near)) +
    place(533, 296, 1.1, tree(near)) +
    place(694, 307, 0.96, tree(near));
  const field = (dry ? '' : trees) + meadow + sprigs;
  return { ridge, field, still: ridge + field };
}

// A level track crosses the hills. Leave the tire line (y=340) clear
// and scatter the gravel in small, irregular groups along the shoulders.
function greenway(surface, fleck, glint = paper) {
  const edge = line(
    'M-324 327H-295Q-237 324 -168 327T-34 326Q12 328 63 326T147 328Q205 324 283 327T417 326Q506 329 584 326T747 327Q812 325 928 327H964V385H-324Z',
    surface,
    ink,
    2,
  );
  const stones = [
    [-274, 333],
    [-189, 345],
    [-53, 332],
    [48, 344],
    [126, 333],
    [213, 345],
    [335, 332],
    [446, 344],
    [505, 334],
    [667, 345],
    [782, 332],
    [872, 345],
  ]
    .map(([x, y], i) =>
      place(x, y, [0.85, 1, 0.7][i % 3], line('M0 0l4 -2 3 2ZM13 1h2', 'none', fleck, 1.9)),
    )
    .join('');
  const glints = line(
    'M-249 344h12M-112 334h6M-32 345h15M74 334h8M161 344h12M262 333h14M384 345h10M468 331h9M536 346h12M625 334h8M728 344h14M839 334h6M916 344h9',
    'none',
    glint,
    2.3,
  );
  return edge + stones + glints;
}

const gravel = greenway('#edc38a', '#84522e');
const damp = greenway('#b39e8b', '#50463f');
const day = landscape('#00838a', '#67b346');
const wet = landscape('#4399ac', '#00838a');
const layers = {
  day: day.field,
  'day-ridge': day.ridge,
  'wet-field': wet.field,
  'wet-ridge': wet.ridge,
  gravel,
  wet: wet.still + damp,
  winter: landscape('#a1ccee', paper).still,
  heat: landscape('#ffc401', '#ffae28', true).still + gravel,
  clouds: edges,
  // The low cloud sits behind the passing trees and below the sun's rays.
  'fair-clouds': edges + place(182, 264, 0.23, line(cloud, paper, ink, 8)),
};

// The same drawings after dark: the day's inks pulled toward a deep blue, with
// the clouds matching render-riso-scenes.mjs and stars in the gaps between them.
const cloudInk = '#a9b4e0';
const nightGravel = greenway('#6d6391', '#2c2a4a', '#9c94c4');
const nightDamp = greenway('#51557c', '#24263f', '#8790c0');
const nightDay = landscape('#1f5277', '#2b7061');
const nightWet = landscape('#2f5a80', '#1b5266');
const moonlit = (art) => art.replaceAll(paper, cloudInk);
// Keep them off the moon and the rider's ears, which hold the middle of the strip.
const stars = [
  [-296, 226, 6],
  [-248, 160, 7],
  [-120, 172, 5],
  [-62, 214, 7],
  [-10, 158, 6],
  [138, 168, 6],
  [244, 172, 6],
  [352, 170, 7],
  [500, 172, 6],
  [548, 154, 5],
  [660, 184, 7],
  [704, 226, 5],
  [832, 160, 6],
  [930, 188, 7],
]
  .map(([x, y, r]) =>
    place(
      x,
      y,
      r,
      line('M0 -1L.28 -.28L1 0L.28 .28L0 1L-.28 .28L-1 0L-.28 -.28Z', '#ffe9a6', ink, 0),
    ),
  )
  .join('');
Object.assign(layers, {
  'night-day': nightDay.field,
  'night-day-ridge': nightDay.ridge,
  'night-wet-field': nightWet.field,
  'night-wet-ridge': nightWet.ridge,
  'night-gravel': nightGravel,
  'night-wet': nightWet.still + nightDamp,
  'night-winter': landscape('#5a74b4', cloudInk).still,
  'night-heat': landscape('#8a4a5c', '#b0603f', true).still + nightGravel,
  'night-clouds': moonlit(layers.clouds),
  'night-fair-clouds': stars + moonlit(layers['fair-clouds']),
});

// Only stack the strip occupied by each drawing.
const width = 1280;
// The moving field and ridge stop just under the track. Parked poses
// have the ground baked in, so they can draw the whole scene in one pass.
const crops = {
  day: [188, 144],
  'day-ridge': [188, 144],
  'wet-field': [188, 144],
  'wet-ridge': [188, 144],
  clouds: [140, 144],
  'fair-clouds': [140, 144],
  gravel: [320, 60],
};
for (const [kind, art] of Object.entries(layers)) {
  const [top, height] = crops[kind.replace('night-', '')] ?? [188, 192];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width * 3}" height="${height * 3}" viewBox="-320 ${top} ${width} ${height}" shape-rendering="crispEdges" stroke-linecap="round" stroke-linejoin="round">${art}</svg>`;
  const data = await sharp(Buffer.from(svg)).ensureAlpha().raw().toBuffer();
  const pixels = Buffer.concat(passes.map((pass) => printFrame(data, pass, width, height, true)));
  const sheetHeight = height * passes.length;
  await writeSheet(
    `land-${kind}`,
    sharp(pixels, { raw: { width, height: sheetHeight, channels: 4 } }),
    width,
    sheetHeight,
    { palette: true, dither: 0 },
  );
}
