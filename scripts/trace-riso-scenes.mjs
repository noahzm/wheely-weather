// Multi-frame Squigglevision Risograph vector tracer: splits each 3-frame DIY
// zine sprite sheet into aligned individual frames, flood-fills exterior white
// to transparent, separates flat Riso ink drums, traces smooth Bezier paths
// with potrace, and writes src/components/wheely/riso-traced-paths.ts.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';

const SRC_DIR =
  process.argv[2] ?? '/Users/noah/.gemini/antigravity/brain/e0de248f-cb05-40bd-993f-4ad64ef5c181';
const OUT_TS = path.resolve('src/components/wheely/riso-traced-paths.ts');
const PREVIEW_DIR = path.join(SRC_DIR, 'scratch/zine-previews');
fs.mkdirSync(PREVIEW_DIR, { recursive: true });

// Standardized per-frame output canvas (width x height in SVG viewBox units).
const FRAME_W = 360;
const FRAME_H = 300;
const PAD_X = 18;
const PAD_TOP = 14;
const BASELINE_Y = 288;

const SHEETS = [
  {
    name: 'ride',
    src: 'zine_ride_v2_1797776224588.jpg',
    skyToken: 'sky',
    skyHex: '#3255A4',
    frames: [0, 1, 2],
    skySeeds: [],
    tokens: {
      cream: { token: 'ink', hex: '#FFFDF8' },
      yellow: { token: 'sun', hex: '#FFB511' },
      pink: { token: 'ridgePink', hex: '#FF48B0' },
      green: { token: 'hillsTop', hex: '#00A95C' },
    },
  },
  {
    name: 'partly',
    src: 'zine_partly_1797776362431.jpg',
    skyToken: 'partlySky',
    skyHex: '#9D7AD2',
    frames: [0, 1, 2],
    skySeeds: [],
    tokens: {
      cream: { token: 'ink', hex: '#FFFDF8' },
      yellow: { token: 'sun', hex: '#FFB511' },
      pink: { token: 'ridgePink', hex: '#FF48B0' },
      green: { token: 'hillsTop', hex: '#00A95C' },
    },
  },
  {
    name: 'overcast',
    src: 'zine_overcast_1797776373887.jpg',
    skyToken: 'rainSky',
    skyHex: '#3D5588',
    // Frames 0 and 1 keep the cloud on the left and breeze curls on the right without jumping.
    frames: [0, 1],
    skySeeds: [],
    tokens: {
      cream: { token: 'ink', hex: '#FFFDF8' },
      yellow: { token: 'sun', hex: '#FFB511' },
      pink: { token: 'ridgePink', hex: '#FF48B0' },
      green: { token: 'hillsTop', hex: '#00A95C' },
    },
  },
  {
    name: 'rain',
    src: 'zine_rain_v3_1797776287795.jpg',
    skyToken: 'rainSky',
    skyHex: '#3D5588',
    frames: [0, 1, 2],
    // Clear the trapped sky pocket between hood and umbrella shaft, plus bike frame triangle.
    skySeeds: [
      [0.485, 0.45],
      [0.62, 0.72],
    ],
    tokens: {
      cream: { token: 'ink', hex: '#FFFDF8' },
      yellow: { token: 'sun', hex: '#FFB511' },
      pink: { token: 'ridgePink', hex: '#FF48B0' },
      green: { token: 'hillsTop', hex: '#00A95C' },
    },
  },
  {
    name: 'storm',
    src: 'zine_storm_1797776388771.jpg',
    skyToken: 'stormSky',
    skyHex: '#F15060',
    frames: [0, 1, 2],
    skySeeds: [[0.62, 0.73]],
    tokens: {
      cream: { token: 'ink', hex: '#FFFDF8' },
      yellow: { token: 'sunCore', hex: '#FFE800' },
      // Cornflower raincoat pops cleanly against the Bright Red storm sky.
      pink: { token: 'cornflower', hex: '#62A8E5' },
      green: { token: 'hillsTop', hex: '#00A95C' },
    },
  },
  {
    name: 'heat',
    src: 'zine_heat_1797776398132.jpg',
    skyToken: 'heatSky',
    skyHex: '#FF6C2F',
    frames: [0, 1, 2],
    // Clear ground-line trapped pocket between seated rider and front wheel.
    skySeeds: [[0.61, 0.86]],
    tokens: {
      cream: { token: 'ink', hex: '#FFFDF8' },
      yellow: { token: 'sunCore', hex: '#FFE800' },
      pink: { token: 'ridgePink', hex: '#FF48B0' },
      green: { token: 'hillsTop', hex: '#00A95C' },
    },
  },
  {
    name: 'snow',
    src: 'zine_snow_1797776447360.jpg',
    skyToken: 'snowSky',
    skyHex: '#3D5588',
    frames: [0, 1, 2],
    skySeeds: [[0.62, 0.73]],
    tokens: {
      cream: { token: 'ink', hex: '#FFFDF8' },
      yellow: { token: 'sun', hex: '#FFB511' },
      pink: { token: 'ridgePink', hex: '#FF48B0' },
      green: { token: 'hillsTop', hex: '#00A95C' },
    },
  },
];

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'riso-zine-'));

function isWhiteBg(r, g, b) {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  return min > 218 && max - min < 28;
}

function classifyPixel(r, g, b) {
  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  if (lum < 86 || (lum < 115 && max - min < 42)) return 'ink';
  if (isWhiteBg(r, g, b)) return 'white';
  if (max - min < 38) return lum < 165 ? 'ink' : 'white';
  if (g >= r && g >= b) return 'green';
  if (r > g && b > g + 22) return 'pink';
  if (r >= g && r - b > 45) return g > 105 ? 'yellow' : 'pink';
  return 'white';
}

function dilateMask(mask, width, height) {
  const out = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      if (
        mask[idx] ||
        (x > 0 && mask[idx - 1]) ||
        (x < width - 1 && mask[idx + 1]) ||
        (y > 0 && mask[idx - width]) ||
        (y < height - 1 && mask[idx + width])
      ) {
        out[idx] = 1;
      }
    }
  }
  return out;
}

/** BFS flood-fill from image border (plus optional interior sky seeds) through white pixels. */
function findExteriorWhite(labels, width, height, skySeeds = []) {
  const visited = new Uint8Array(width * height);
  const queue = new Int32Array(width * height);
  let head = 0;
  let tail = 0;

  const tryPush = (idx) => {
    if (!visited[idx] && labels[idx] === 0) {
      visited[idx] = 1;
      queue[tail++] = idx;
    }
  };

  for (let x = 0; x < width; x++) {
    tryPush(x);
    tryPush((height - 1) * width + x);
  }
  for (let y = 0; y < height; y++) {
    tryPush(y * width);
    tryPush(y * width + (width - 1));
  }
  for (const [nx, ny] of skySeeds) {
    const sx = Math.round(nx * (width - 1));
    const sy = Math.round(ny * (height - 1));
    tryPush(sy * width + sx);
  }

  while (head < tail) {
    const idx = queue[head++];
    const x = idx % width;
    const y = (idx - x) / width;
    if (x > 0) tryPush(idx - 1);
    if (x < width - 1) tryPush(idx + 1);
    if (y > 0) tryPush(idx - width);
    if (y < height - 1) tryPush(idx + width);
  }
  return visited;
}

function traceMask(mask, width, height, turdsize = 4) {
  const rowBytes = Math.ceil(width / 8);
  const header = Buffer.from(`P4\n${width} ${height}\n`);
  const body = Buffer.alloc(rowBytes * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (mask[y * width + x]) {
        body[y * rowBytes + (x >> 3)] |= 128 >> (x & 7);
      }
    }
  }
  const pbmPath = path.join(tmpDir, 'mask.pbm');
  const svgPath = path.join(tmpDir, 'mask.svg');
  fs.writeFileSync(pbmPath, Buffer.concat([header, body]));
  execFileSync('/opt/homebrew/bin/potrace', [
    pbmPath,
    '-s',
    '--flat',
    '-t',
    String(turdsize),
    '-O',
    '0.45',
    '-o',
    svgPath,
  ]);
  const svg = fs.readFileSync(svgPath, 'utf8');
  const match = svg.match(/<path d="([^"]+)"/);
  return match ? match[1] : '';
}

function computeLowerAnchorX(data, width, box) {
  const midY = box.minY + Math.floor((box.maxY - box.minY) * 0.55);
  let sumX = 0;
  let count = 0;
  for (let y = midY; y <= box.maxY; y++) {
    for (let x = box.minX; x <= box.maxX; x++) {
      const o = (y * width + x) * 3;
      if (!isWhiteBg(data[o], data[o + 1], data[o + 2])) {
        sumX += x;
        count++;
      }
    }
  }
  return count > 0 ? sumX / count : (box.minX + box.maxX) / 2;
}

function measureContentBounds(data, width, height) {
  let minX = width;
  let maxX = 0;
  let minY = height;
  let maxY = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 3;
      if (isWhiteBg(data[o], data[o + 1], data[o + 2])) continue;
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
    }
  }
  const box = { minX, maxX, minY, maxY };
  return { ...box, anchorX: computeLowerAnchorX(data, width, box) };
}

function buildAlignedFrame(srcData, srcW, srcH, bounds, scale) {
  const out = Buffer.alloc(FRAME_W * FRAME_H * 3, 255);
  const dstAnchorX = FRAME_W / 2;
  for (let y = 0; y < FRAME_H; y++) {
    const sy = Math.round(bounds.maxY - (BASELINE_Y - y) / scale);
    if (sy < 0 || sy >= srcH) continue;
    for (let x = 0; x < FRAME_W; x++) {
      const sx = Math.round(bounds.anchorX + (x - dstAnchorX) / scale);
      if (sx < 0 || sx >= srcW) continue;
      const so = (sy * srcW + sx) * 3;
      const doff = (y * FRAME_W + x) * 3;
      out[doff] = srcData[so];
      out[doff + 1] = srcData[so + 1];
      out[doff + 2] = srcData[so + 2];
    }
  }
  return out;
}

function separateDrums(frameBuf, skySeeds) {
  const n = FRAME_W * FRAME_H;
  // 0 = white, 1 = ink, 2 = yellow, 3 = pink, 4 = green
  const labels = new Uint8Array(n);
  const ink = new Uint8Array(n);
  const yellow = new Uint8Array(n);
  const pink = new Uint8Array(n);
  const green = new Uint8Array(n);

  for (let i = 0; i < n; i++) {
    const o = i * 3;
    const cls = classifyPixel(frameBuf[o], frameBuf[o + 1], frameBuf[o + 2]);
    switch (cls) {
      case 'ink': {
        labels[i] = 1;
        ink[i] = 1;
        break;
      }
      case 'yellow': {
        labels[i] = 2;
        yellow[i] = 1;
        break;
      }
      case 'pink': {
        labels[i] = 3;
        pink[i] = 1;
        break;
      }
      case 'green': {
        labels[i] = 4;
        green[i] = 1;
        break;
      }
      default: {
        break;
      }
    }
  }

  const exterior = findExteriorWhite(labels, FRAME_W, FRAME_H, skySeeds);
  const cream = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    if (labels[i] === 0 && !exterior[i]) cream[i] = 1;
  }
  return { cream, yellow, pink, green, ink };
}

async function traceSheet(sheet) {
  const input = path.join(SRC_DIR, sheet.src);
  const meta = await sharp(input).metadata();
  const sheetW = meta.width;
  const sheetH = meta.height;
  const thirdW = Math.floor(sheetW / 3);

  const rawFrames = [];
  for (const idx of sheet.frames) {
    const { data } = await sharp(input)
      .extract({ left: idx * thirdW, top: 0, width: thirdW, height: sheetH })
      .raw()
      .toBuffer({ resolveWithObject: true });
    const bounds = measureContentBounds(data, thirdW, sheetH);
    rawFrames.push({ data, bounds });
  }

  // Uniform scale across all frames of this sheet so the character never changes size.
  let maxHalfW = 1;
  let maxSpanH = 1;
  for (const f of rawFrames) {
    maxHalfW = Math.max(
      maxHalfW,
      f.bounds.anchorX - f.bounds.minX,
      f.bounds.maxX - f.bounds.anchorX,
    );
    maxSpanH = Math.max(maxSpanH, f.bounds.maxY - f.bounds.minY);
  }
  const scale = Math.min((FRAME_W / 2 - PAD_X) / maxHalfW, (BASELINE_Y - PAD_TOP) / maxSpanH);

  const tracedFrames = [];
  const previewGroups = [];
  let sheetKb = 0;

  for (const [fIdx, raw] of rawFrames.entries()) {
    const aligned = buildAlignedFrame(raw.data, thirdW, sheetH, raw.bounds, scale);
    const drums = separateDrums(aligned, sheet.skySeeds);
    const layers = [];
    const order = ['cream', 'yellow', 'pink', 'green'];
    for (const key of order) {
      const d = traceMask(dilateMask(drums[key], FRAME_W, FRAME_H), FRAME_W, FRAME_H, 5);
      if (d) {
        layers.push({
          token: sheet.tokens[key].token,
          hex: sheet.tokens[key].hex,
          d,
        });
      }
    }
    const inkD = traceMask(drums.ink, FRAME_W, FRAME_H, 4);
    if (inkD) layers.push({ token: 'outline', hex: '#1A1A1A', d: inkD });

    tracedFrames.push(layers.map(({ token, d }) => ({ token, d })));
    const ox = fIdx * FRAME_W;
    previewGroups.push(
      `<g transform="translate(${ox},${FRAME_H}) scale(0.1,-0.1)">${layers
        .map((l) => `<path d="${l.d}" fill="${l.hex}"/>`)
        .join('')}</g>`,
    );
    sheetKb += layers.reduce((acc, l) => acc + l.d.length, 0) / 1024;
  }

  const totalW = FRAME_W * rawFrames.length;
  const previewSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalW} ${FRAME_H}">
    <rect width="${totalW}" height="${FRAME_H}" fill="${sheet.skyHex}"/>
    ${previewGroups.join('\n    ')}
  </svg>`;
  await sharp(Buffer.from(previewSvg))
    .png()
    .toFile(path.join(PREVIEW_DIR, `${sheet.name}.png`));

  console.log(
    `${sheet.name.padEnd(9)} -> ${Math.round(sheetKb)} KB (${tracedFrames.length} frames)`,
  );
  return {
    kb: Math.round(sheetKb),
    scene: {
      skyToken: sheet.skyToken,
      frames: tracedFrames,
    },
  };
}

const results = {};
let totalKb = 0;

for (const sheet of SHEETS) {
  const traced = await traceSheet(sheet);
  results[sheet.name] = traced.scene;
  totalKb += traced.kb;
}

const tsLines = [
  '// Auto-generated by scripts/trace-riso-scenes.mjs using Sharp + potrace.',
  '// Each scene holds 2-3 aligned hand-inked frames for 2 fps Squigglevision looping.',
  "import type { SceneColors } from '@/constants/theme';",
  '',
  'export type SceneColorKey = keyof typeof SceneColors;',
  '',
  'export interface TracedRisoLayer {',
  '  readonly token: SceneColorKey;',
  '  readonly d: string;',
  '}',
  '',
  'export interface TracedRisoScene {',
  '  readonly skyToken: SceneColorKey;',
  '  readonly frames: readonly (readonly TracedRisoLayer[])[];',
  '}',
  '',
  `export const TRACED_VIEW_W = ${FRAME_W};`,
  `export const TRACED_VIEW_H = ${FRAME_H};`,
  '',
  `export const TRACED_SCENES = ${JSON.stringify(results)} as const satisfies Record<string, TracedRisoScene>;`,
  '',
  'export type TracedSceneKey = keyof typeof TRACED_SCENES;',
  '',
];

fs.writeFileSync(OUT_TS, tsLines.join('\n'));
fs.rmSync(tmpDir, { recursive: true, force: true });
console.log(`Wrote ${OUT_TS} (total path payload ~${totalKb} KB)`);
