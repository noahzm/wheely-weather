// Run after rendering the rider and panorama. Use one ink pass at native
// drawing resolution, leaving the left side clear for the temperature.
import { mkdir, writeFile } from 'node:fs/promises';
import sharp from 'sharp';

const width = 1280;
const height = 202;
async function crop(name, top, h, w = width) {
  const input = await sharp(`assets/images/riso/${name}.web.png`)
    .extract({ left: 0, top: 0, width: w, height: h })
    .png()
    .toBuffer();
  return { input, left: width - w, top };
}

for (const [terrain, skies] of Object.entries({
  day: ['clear', 'partly'],
  'wet-field': ['overcast', 'fog'],
  wet: ['drizzle', 'rain', 'storm'],
  winter: ['snow', 'sleet'],
  heat: ['heat'],
})) {
  const layers = [];
  if (terrain === 'day' || terrain === 'wet-field') {
    const ridge = terrain === 'day' ? 'day-ridge' : 'wet-ridge';
    layers.push(
      await crop('land-' + ridge, 28, 144),
      await crop('land-' + terrain, 28, 144),
      await crop('land-gravel', 160, 42),
    );
  } else {
    layers.push(await crop('land-' + terrain, 28, 174));
  }
  // Keep the treetops below the place name on the short medium header.
  const landscape = await sharp({
    create: { width, height, channels: 4, background: 'transparent' },
  })
    .composite(layers)
    .png()
    .toBuffer();
  const hills = await sharp(landscape)
    .extract({ left: 0, top: 0, width, height: 166 })
    .resize(width, 94, { fit: 'fill', kernel: 'nearest' })
    .png()
    .toBuffer();
  const trail = await sharp(landscape)
    .extract({ left: 0, top: 166, width, height: 36 })
    .png()
    .toBuffer();
  // The dry skies have a second drawing, for a verdict that says not to ride.
  const parked =
    terrain === 'day' || terrain === 'wet-field' ? skies.map((s) => 'parked-' + s) : [];
  for (const scene of [...skies, ...parked]) {
    const name = scene.startsWith('parked-') ? scene : 'ride-' + scene;
    const dir = `targets/widget/Assets.xcassets/${name}.imageset`;
    await mkdir(dir, { recursive: true });
    await sharp({ create: { width, height, channels: 4, background: 'transparent' } })
      .composite([
        { input: hills, left: 0, top: 72 },
        { input: trail, left: 0, top: 166 },
        await crop(scene, 12, 168, 336),
      ])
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
}
