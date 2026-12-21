// Keep the line boil in lockstep across independently moving layers.
export const passes = [0, 3, 1, 4, 2];

// Pick a single sample from a supersampled drawing. No fractional alpha or
// blended edge colors. Each pass has its own small, continuous deviations
// along the lines. Taper the rider at the bottom to keep the tires planted.
export function printFrame(data, pass, width, height, tiled = false) {
  const pixels = Buffer.alloc(width * height * 4);
  const phase = (pass * 2 * Math.PI) / 5;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      // Hold the edges of repeating strips still so they always join.
      const amount = tiled
        ? Math.min(0.78, x / 10, (width - 1 - x) / 10, (height - 1 - y) / 8)
        : Math.min(0.78, (height - y) / 75);
      const u =
        x +
        amount *
          (0.82 * Math.sin(y * 0.27 + phase + x * 0.13) + 0.46 * Math.sin(x * 0.73 - phase * 2));
      const v =
        y +
        amount *
          (0.85 * Math.cos(x * 0.24 - phase + y * 0.11) + 0.48 * Math.cos(y * 0.67 + phase * 2));
      const sourceX = Math.round(3 * u + 1);
      const sourceY = Math.round(3 * v + 1);
      if (sourceX < 0 || sourceX >= width * 3 || sourceY < 0 || sourceY >= height * 3) continue;
      const offset = 4 * (sourceY * width * 3 + sourceX);
      data.copy(pixels, (y * width + x) * 4, offset, offset + 4);
    }
  }
  return pixels;
}

// Web uses pixelated CSS sampling. Native Image interpolates small textures,
// so only native needs the nearest-neighbor enlargement baked into the file.
export async function writeSheet(name, sheet, width, height, palette) {
  const path = `assets/images/riso/${name}`;
  await sheet.clone().png(palette).toFile(`${path}.web.png`);
  await sheet
    .resize(width * 3, height * 3, { kernel: 'nearest' })
    .png(palette)
    .toFile(`${path}.png`);
}
