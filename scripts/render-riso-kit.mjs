// Regenerate the kit sheet with node scripts/render-riso-kit.mjs.
// Draw at 60 units, then snap to a small ink grid like the weather scenes.
import { mkdir, writeFile } from 'node:fs/promises';
import sharp from 'sharp';

const ink = '#191716';
const paper = '#ffedc8';
const pink = '#ff4081';
const gold = '#ffc401';
const leaf = '#67b346';
const blue = '#579edd';

const pen = (d, fill = 'none', weight = 3.2, stroke = ink) =>
  `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${weight}"/>`;
const mark = (d, fill = ink) => pen(d, fill, 0);
const tilt = (angle, art) => `<g transform="rotate(${angle} 30 30)">${art}</g>`;
const cat =
  mark('M21 34L22 23L27 27Q30 26 33 27L38 22L39 33C39 42 21 42 21 34Z') +
  pen('M28 31v2M34 31v2', 'none', 2.3, paper);
const tee = 'M22 8Q30 12 38 8L47 12L56 24L46 31L42 26L44 50Q31 55 15 51L17 26L13 31L4 23L14 12Z';
const sleeves =
  'M22 8L37 8Q48 10 50 17L56 42L47 45L41 25L43 51Q29 54 16 51L18 25L12 45L4 42Q8 16 13 13Z';
const cuffs = pen('M6 36L14 39M46 39L54 36', 'none', 2.6);
const neck = pen('M22 8C23 18 36 19 38 8Q29 11 22 8Z', paper);
const collar = pen('M22 9L22 5Q30 7 38 5L38 10L30 15Z', paper, 2.7);
const zip = pen('M30 14Q28 32 30 51', 'none', 2.4);
const stripes = mark('M18 22Q29 25 41 22V28Q31 31 18 28ZM18 35Q30 38 41 35L42 41Q31 44 17 41Z');
const sash = mark('M18 31L41 16L41 27L17 43Z', paper);
const bib = pen('M15 23L14 6Q17 4 21 6C22 28 38 28 38 6L45 5L44 24Z', paper);
const fly = pen('M15 16Q30 19 45 16M31 18L30 25M21 18Q19 25 13 26M39 18Q41 24 47 25', 'none', 2.4);
const glove =
  'M16 43C13 37 2 28 6 24Q9 20 16 27L13 12C12 6 19 5 21 11L24 23L24 8C24 2 32 3 32 8L33 22L36 10C38 4 44 7 43 13L41 25L46 17C49 12 55 15 53 21L47 39L42 46L42 54L17 54Z';
const cuff = pen('M16 43Q28 47 42 44L42 54L17 54Z', paper, 2.7);
const glint = pen('M12 30L16 25M37 30L41 25', 'none', 3.2, paper);
const art = {
  Shirt: tilt(-8, pen(tee, gold) + neck + cat),
  LongSleeveShirt: tilt(7, pen(sleeves, paper) + neck + stripes + cuffs),
  Jacket: tilt(
    -5,
    pen(sleeves, gold) +
      pen('M18 10C14 1 44 1 42 10L30 19Z', gold) +
      pen('M22 10L30 17L38 10', ink) +
      zip +
      cuffs +
      pen('M24 35L18 41M35 36L41 41'),
  ),
  Gilet: tilt(
    7,
    pen('M22 8L15 11Q18 25 11 28L12 52Q31 56 48 51L49 27Q42 25 45 10L37 8Z', leaf) +
      sash +
      collar +
      zip,
  ),
  BaseLayer: tilt(
    -6,
    pen(
      'M13 8L21 6C20 24 40 25 39 6L46 8C45 18 45 23 50 27L47 52Q29 55 13 52L11 28Q17 22 13 8Z',
      paper,
    ) +
      pen('M17 32Q31 35 44 31', 'none', 5, blue) +
      pen('M16 44L20 40M22 45L25 42', 'none', 2.3),
  ),
  CasualShorts: tilt(
    8,
    pen('M15 10Q31 13 45 10L54 45L34 50L29 34L24 50L6 45Z', leaf) +
      fly +
      pen('M9 39L25 43M33 44L51 39', 'none', 2.5),
  ),
  Pants: tilt(
    -7,
    pen('M15 6Q30 9 45 6L52 53L35 55L30 26L23 55L8 52Z', blue) +
      pen('M15 12Q31 15 45 12M21 14Q20 20 14 21M38 14L46 21M10 46L23 49M35 49L50 47', 'none', 2.4),
  ),
  BibShorts: tilt(
    -6,
    bib +
      pen('M14 21Q30 25 45 21L50 49L34 53L29 37L25 53L9 50Z', ink) +
      mark('M12 43L25 45L24 50L11 48ZM34 46L48 43L49 48L35 51Z', pink),
  ),
  BibTights: tilt(
    6,
    bib +
      pen('M15 21Q30 25 44 21L49 54L35 55L30 33L24 55L10 54Z', ink) +
      pen('M17 26L15 43M42 26L45 43', 'none', 3, gold),
  ),
  Jersey: tilt(
    7,
    pen(tee, pink) + sash + collar + zip + pen('M9 18L16 26M44 25L52 19', 'none', 2.6),
  ),
  LongSleeveJersey: tilt(-6, pen(sleeves, blue) + sash + collar + zip + cuffs),
  CyclingJacket: tilt(
    5,
    pen(sleeves, leaf) +
      mark('M13 14L29 24L48 14L50 21L30 32L10 21Z', ink) +
      collar +
      zip +
      cuffs +
      pen('M34 39L40 37'),
  ),
  ArmWarmers: tilt(
    10,
    pen('M10 9L25 7L26 49L15 51Z M34 8L50 11L44 52L33 50Z', ink) +
      pen('M13 15L23 14M36 15L47 17', 'none', 5, pink) +
      pen('M17 45L24 44M36 45L42 46', 'none', 2.4, paper),
  ),
  KneeWarmers: tilt(
    -8,
    pen(
      'M6 12Q18 9 26 12L24 31L27 46L12 49L7 33Z M33 12Q43 10 54 13L52 31L45 50L31 46L35 30Z',
      blue,
    ) +
      pen('M9 17H24M35 17L51 18', 'none', 5) +
      pen('M10 32L17 30M50 33L44 30', 'none', 2.6),
  ),
  ShoeCovers: tilt(
    -10,
    pen('M8 14L29 12Q29 30 46 32Q57 34 55 44C44 49 17 50 6 45Q4 35 8 27Z', gold) +
      pen('M7 39Q24 44 55 39L55 45Q26 52 6 45Z', paper) +
      pen('M9 21L28 19M34 27L27 33M40 31L35 36'),
  ),
  WoolCap: tilt(
    -10,
    pen('M11 37Q11 12 28 12Q47 11 49 36Z', pink) +
      pen('M24 14C15 10 24 1 29 6C35 2 40 13 33 15Z', gold) +
      pen('M24 20Q20 26 21 34M34 20L37 34', 'none', 2.4) +
      pen('M8 35Q31 30 52 35L53 47Q31 52 7 47Z', pink) +
      pen('M31 35L43 36L42 44L31 43Z', paper, 2.3),
  ),
  Balaclava: tilt(
    8,
    pen('M13 35C6 2 45 -7 49 23L47 37L41 41L45 51Q30 57 9 51L15 41Z', blue) +
      pen('M22 23Q32 19 48 21L48 30L27 32Q21 31 22 23Z', ink) +
      pen('M30 25L42 24', 'none', 3, paper) +
      pen('M23 44L29 40M31 44L36 41', 'none', 2.4),
  ),
  Hand: tilt(-10, pen(glove, gold) + cuff + pen('M15 27Q24 29 23 36', 'none', 2.5)),
  CyclingGloves: tilt(
    8,
    pen(glove, pink) +
      cuff +
      mark('M18 27Q28 23 41 29L36 40L23 38Z') +
      pen('M26 30L33 35', 'none', 3, paper),
  ),
  Sunscreen: tilt(
    12,
    pen('M10 6Q31 9 50 6L40 45L20 46Z', paper) +
      pen('M20 45L40 45L40 54L20 54Z', blue) +
      pen('M13 12H47M30 15V38M19 26L41 26M22 18L38 34M22 34L38 18', 'none', 2.3) +
      pen('M23 26C23 16 37 16 37 26C37 36 23 36 23 26Z', gold, 2.5),
  ),
  Glasses: tilt(
    -9,
    pen('M6 28L14 15Q17 11 21 16M53 26L45 14Q42 11 40 15') +
      pen(
        'M5 21Q17 17 30 22Q41 17 55 21L53 31Q51 45 39 41Q33 40 31 29H28Q24 47 12 40Q6 37 5 21Z',
        pink,
      ) +
      mark('M9 24Q17 21 25 25Q24 39 16 38Q9 37 9 24M34 25Q43 21 51 24Q50 39 42 38Q36 38 34 25') +
      glint,
  ),
  CyclingGlasses: tilt(
    7,
    pen('M6 24L18 14L23 15M54 24L44 13L39 15') +
      pen('M4 23Q32 18 56 22L50 38L37 43L30 34L24 43L10 39Z', blue) +
      pen('M4 22Q30 17 56 21L54 26Q30 23 6 28Z', gold, 2.5) +
      pen('M16 36L21 30M39 35L43 30', 'none', 3, paper),
  ),
  Thermometer: tilt(
    14,
    pen('M17 33L17 13C17 2 33 2 33 13L33 33C47 49 26 61 16 51Q8 42 17 33Z', paper) +
      pen('M25 43L25 20', 'none', 6, pink) +
      mark('M18 43C18 33 32 33 32 43C32 52 18 52 18 43', pink) +
      pen('M40 11H48M40 19H44M40 27H48'),
  ),
};

const columns = 6;
const rows = Math.ceil(Object.keys(art).length / columns);
const cell = 48;
const width = columns * cell;
const height = rows * cell;
const cells = Object.entries(art).map(([name, drawing], index) => {
  const x = (index % columns) * 60;
  const y = Math.floor(index / columns) * 60;
  return { name, svg: `<g transform="translate(${x} ${y})">${drawing}</g>` };
});
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${columns * 60} ${rows * 60}" shape-rendering="crispEdges" stroke-linecap="round" stroke-linejoin="round">${cells.map((c) => c.svg).join('')}</svg>`;
const pixels = await sharp(Buffer.from(svg)).ensureAlpha().raw().toBuffer();
// A paper edge keeps the black ink visible against night-mode cards.
const print = Buffer.from(pixels);
for (let i = 0; i < pixels.length; i += 4) {
  if (!pixels[i + 3] && [-width, width, -1, 1].some((offset) => pixels[i + offset * 4 + 3])) {
    print.writeUInt32BE(0xff_ed_c8_ff, i);
  }
}
await sharp(print, { raw: { width, height, channels: 4 } })
  .resize(width * 3, height * 3, { kernel: 'nearest' })
  .png({ palette: true, dither: 0 })
  .toFile('assets/images/riso/kit.png');

// Keep the lookup in the same order as the printed sheet.
await writeFile(
  'src/components/wheely/kit-icon-cells.ts',
  `// Generated with assets/images/riso/kit.png by scripts/render-riso-kit.mjs.
export const KIT_COLUMNS = ${columns};
export const KIT_ROWS = ${rows};
export const KIT_CELLS = {
${cells.map(({ name }, index) => `  ${name}: ${index},`).join('\n')}
} as const;

export type KitIconName = keyof typeof KIT_CELLS;
`,
);

// The large widget draws the same icons, one asset each.
for (const [index, { name }] of cells.entries()) {
  const dir = `targets/widget/Assets.xcassets/kit-${name}.imageset`;
  await mkdir(dir, { recursive: true });
  await sharp(print, { raw: { width, height, channels: 4 } })
    .extract({
      left: (index % columns) * cell,
      top: Math.floor(index / columns) * cell,
      width: cell,
      height: cell,
    })
    .png({ palette: true, dither: 0 })
    .toFile(dir + '/1x.png');
  await writeFile(
    dir + '/Contents.json',
    JSON.stringify(
      {
        images: [{ idiom: 'universal', scale: '1x', filename: '1x.png' }],
        info: { version: 1, author: 'expo' },
      },
      null,
      2,
    ) + '\n',
  );
}
