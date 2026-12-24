// Run after rendering the rider and panorama. Use one ink pass at native
// drawing resolution, leaving the left side clear for the temperature.
// Every scene is drawn by day and as night-*, and each of those again as a
// `-close` one for the small widget, without the sun or cloud: its temperature
// sits there, and the cat gets the room instead.
import { mkdir, writeFile } from 'node:fs/promises';
import sharp from 'sharp';
import { drawFrame } from './render-riso-scenes.mjs';

const fullWidth = 1280;
const closeWidth = 640;
const height = 202;
const riderWidth = 336;
const riderTop = 12;
const transparent = { r: 0, g: 0, b: 0, alpha: 0 };

async function crop(name, { top, height: h, width, right }) {
  const input = await sharp(`assets/images/riso/${name}.web.png`)
    .extract({ left: 0, top: 0, width, height: h })
    .png()
    .toBuffer();
  return { input, left: right - width, top };
}

// How far the small widget pushes a scene off its right edge. A parked cat stands
// left of its bike, right where the temperature goes, so the bike gives way.
const closeShift = (scene) => {
  if (scene === 'heat') return 56;
  const rides = ['clear', 'partly', 'overcast', 'fog'].includes(scene);
  return rides ? 20 : 72;
};

async function closeRider(scene, night) {
  const { input, raw } = await drawFrame(scene.replace('parked-', ''), 0, {
    night,
    bare: true,
    sitOut: scene.startsWith('parked-'),
  });
  const shift = closeShift(scene);
  const cropped = await sharp(input, { raw })
    .extract({ left: 0, top: 0, width: raw.width - shift, height: raw.height })
    .png()
    .toBuffer();
  return { input: cropped, left: closeWidth - raw.width + shift, top: riderTop };
}

async function landscape(terrain, night, width) {
  const land = (name, top, h) =>
    crop(`land-${night}${name}`, { top, height: h, width, right: width });
  const layers = [];
  if (terrain === 'day' || terrain === 'wet-field') {
    layers.push(
      await land(terrain === 'day' ? 'day-ridge' : 'wet-ridge', 28, 144),
      await land(terrain, 28, 144),
      await land('gravel', 160, 42),
    );
  } else {
    layers.push(await land(terrain, 28, 174));
  }
  const whole = await sharp({
    create: { width, height, channels: 4, background: transparent },
  })
    .composite(layers)
    .png()
    .toBuffer();
  // Keep the treetops below the place name on the short medium header.
  const hills = await sharp(whole)
    .extract({ left: 0, top: 0, width, height: 166 })
    .resize(width, 94, { fit: 'fill', kernel: 'nearest' })
    .png()
    .toBuffer();
  const trail = await sharp(whole)
    .extract({ left: 0, top: 166, width, height: 36 })
    .png()
    .toBuffer();
  return [
    { input: hills, left: 0, top: 72 },
    { input: trail, left: 0, top: 166 },
  ];
}

async function writeImageset(name, layers, width) {
  const dir = `targets/widget/Assets.xcassets/${name}.imageset`;
  await mkdir(dir, { recursive: true });
  await sharp({ create: { width, height, channels: 4, background: transparent } })
    .composite(layers)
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

for (const [terrain, skies] of Object.entries({
  day: ['clear', 'partly'],
  'wet-field': ['overcast', 'fog'],
  wet: ['drizzle', 'rain', 'storm'],
  winter: ['snow', 'sleet'],
  heat: ['heat'],
})) {
  // The dry skies have a second drawing, for a verdict that says not to ride.
  const parked =
    terrain === 'day' || terrain === 'wet-field' ? skies.map((s) => 'parked-' + s) : [];
  for (const night of ['', 'night-']) {
    for (const width of [fullWidth, closeWidth]) {
      const land = await landscape(terrain, night, width);
      const close = width === closeWidth;
      for (const scene of [...skies, ...parked]) {
        const rider = close
          ? await closeRider(scene, night !== '')
          : await crop(night + scene, {
              top: riderTop,
              height: 168,
              width: riderWidth,
              right: width,
            });
        const name = scene.startsWith('parked-') ? scene : 'ride-' + scene;
        await writeImageset(night + name + (close ? '-close' : ''), [...land, rider], width);
      }
    }
  }
}
