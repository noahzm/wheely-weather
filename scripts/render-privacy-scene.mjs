// Renders the still scene at the top of public/privacy.html: one drawing of the
// cat riding, and the hills and track behind it, by day and by night.
//
//   node scripts/render-privacy-scene.mjs
//
// The page is plain HTML outside the app bundle, so it can't use the hashed
// files in dist/assets. Re-run this after changing the riding cat, its scenery
// or the grain (render-riso-scenes.mjs, render-riso-panorama.mjs).
import { copyFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const root = path.resolve(import.meta.dirname, '..');
const out = path.join(root, 'public/images');
const sheet = (name) => path.join(root, `assets/images/riso/${name}.web.png`);

// Frame size and strip crops match riso-scene-art.tsx. Tops are relative to the clouds'.
const RIDER = { left: 0, top: 0, width: 336, height: 168 };
const LAND = { width: 1280, height: 240 };
const strips = (night) => [
  { name: `land-${night}fair-clouds`, top: 0, height: 144 },
  { name: `land-${night}day-ridge`, top: 48, height: 144 },
  { name: `land-${night}day`, top: 48, height: 144 },
  { name: `land-${night}gravel`, top: 180, height: 60 },
];
const save = (image, name) =>
  image.png({ palette: true, colours: 32, dither: 0 }).toFile(path.join(out, name));

mkdirSync(out, { recursive: true });
for (const [night, suffix] of [
  ['', ''],
  ['night-', '-night'],
]) {
  const layers = await Promise.all(
    strips(night).map(async ({ name, top, height }) => ({
      input: await sharp(sheet(name))
        .extract({ left: 0, top: 0, width: LAND.width, height })
        .png()
        .toBuffer(),
      left: 0,
      top,
    })),
  );
  const land = sharp({ create: { ...LAND, channels: 4, background: '#0000' } }).composite(layers);
  await save(land, `privacy-land${suffix}.png`);
  await save(sharp(sheet(`${night}clear`)).extract(RIDER), `privacy-cat${suffix}.png`);
}
copyFileSync(path.join(root, 'assets/images/scene-grain.png'), path.join(out, 'scene-grain.png'));
