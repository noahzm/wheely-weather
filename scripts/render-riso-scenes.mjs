// Regenerate the home header with node scripts/render-riso-scenes.mjs, or only one
// holiday's costume by naming it: node scripts/render-riso-scenes.mjs newyear.
// Draw on a 384 × 192 grid and sample at one ink pixel per phone point.
// Every sheet is drawn twice: by day, and again as night-* with the moon out,
// the sky's own art in moonlit inks and the bike's lights on.
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { bicycle, parkedBike } from './riso-bike.mjs';
import { armed, dressed, face, head, outfit, paw, shoe } from './riso-cat.mjs';
import { bike, cat, christmas, halloween, newyear, sleeve, valentine } from './riso-costumes.mjs';
import { lamps, moon, moonlit, rimDefs, rimmed, stars } from './riso-night.mjs';
import { blue, cream, group, pen, pink, yellow } from './riso-pen.mjs';
import { passes, printFrame, writeSheet } from './riso-print.mjs';
import { gust } from './riso-umbrella.mjs';
import {
  cloud,
  cloudShape,
  driftStep,
  fallStep,
  horizon,
  raindrop,
  snowflake,
  sun,
} from './riso-weather.mjs';
import {
  drizzled,
  exhausted,
  fedUp,
  sculpting,
  thunder,
  windblown,
} from './riso-weather-poses.mjs';

const columns = 4;
const rows = 5;

// Five passes over the same pose. The ear tips, cheeks, belly and hem
// keep moving even when the rider holds still between pedal strokes.
const jerseys = [
  'M53 87C54 68 83 48 111 50L150 77L118 112Q96 106 89 113C76 119 45 112 53 87Z',
  'M51 87C59 63 82 52 110 49L152 78L119 110Q98 108 88 114C73 117 48 114 51 87Z',
  'M53 89C54 67 87 47 112 52L149 78L118 113Q97 105 87 112C75 118 43 111 53 89Z',
  'M52 85C56 68 83 51 110 49L150 75L120 111Q98 106 90 112C78 121 45 111 52 85Z',
  'M54 87C55 65 85 47 109 50L151 78L117 111Q97 105 90 114C70 118 47 109 54 87Z',
];

// Intersect the thigh and shin at the forward knee. The feet stay on
// opposite ends of one crank, even through the long downstroke.
function leg(angle, bob) {
  const x = 112 + 15 * Math.cos(angle),
    y = 151 + 15 * Math.sin(angle),
    dx = x - 88,
    dy = y - 9 - 106 - bob,
    h = Math.sqrt((34 * 34) / (dx * dx + dy * dy) - 0.25);
  return (
    pen(`M112 151L${x} ${y}h-6h13`, 'none', 4) +
    pen(
      `M88 ${106 + bob}L${88 + dx / 2 + dy * h} ${106 + bob + dy / 2 - dx * h}L${x} ${y - 8}`,
      'none',
      11,
    ) +
    group(
      `translate(${x} ${y}) rotate(${12 * Math.cos(angle)})`,
      pen('M-11 -12Q-10 -18 -3 -16C6 -15 22 -18 20 -6Q19 1 11 0L-8 0Q-16 0 -11 -12Z', cream),
    )
  );
}

function riding(scene) {
  const { tick, pass, kind } = scene;
  const angle = (tick * Math.PI) / 5;
  const bob = [-2, -2, 1, 2, 1][tick % 5];
  const wave = [-6, 0, 8, 8, 2, -4, -7, -7, 2, 5][tick % 10];
  const curl = [0, 0, 6, 8, 8, 3, 3, -5, -5, -3][Math.floor(tick / 2)];
  const w = outfit(scene, { wave: wave * 0.7, curl });
  const [near, far] = (
    w.sleeve
      ? [
          [
            [122, 88],
            [144, 98],
            [160, 103.5 - bob],
          ],
          [
            [139, 79],
            [164, 87],
            [188, 94.5 - bob],
          ],
        ]
      : []
  ).map((arm) => sleeve(arm, w.sleeve, w.cuff));
  const coat = w.coat ?? (kind === 'partly' ? pink : yellow);
  const tail = w.tail ?? pen(`M60 97C3 ${120 + curl} 8 ${60 + curl} 35 ${77 + curl}`, 'none', 10);
  const arms =
    pen(`M129 92L162 ${104 - bob}M139 79L190 ${95 - bob}`, 'none', 8) +
    (far ? far.under + far.over + near.under : '') +
    pen('M123 76Q126 85 142 90L133 101Q116 96 109 84', coat) +
    (near ? near.over : '') +
    group(
      `translate(0 ${-bob})`,
      pen(
        'M155 105C155 95 172 91 172 103C171 114 154 111 155 105ZM183 95C183 85 200 86 199 96C199 105 182 104 183 95Z',
        cream,
      ),
    );
  const scarf = pen(
    `M123 46C64 ${28 + wave} 77 ${54 - wave} 19 ${38 + wave}Q-7 ${36 + wave} 18 ${47 + wave}Q-8 ${62 + wave} 22 ${57 + wave}C70 ${68 - wave} 94 ${42 + wave} 119 63Q138 79 155 79L166 67Z`,
    kind === 'partly' ? yellow : pink,
  );
  const head = group(`translate(0 4) rotate(${bob} 155 67)`, face(scene) + (w.hat ?? ''));
  const marks = group(
    `translate(${wave / 2} 0)`,
    pen('M7 158L16 156M10 166L18 164', 'none', 2.8, cream),
  );
  return (
    marks +
    leg(angle + Math.PI, bob) +
    bicycle(tick * 27, tick * 36) +
    (scene.night && w.lamps !== false ? lamps(tick) : '') +
    (w.bike ?? '') +
    tail +
    group(
      `translate(0 ${bob})`,
      dressed(jerseys[pass], coat, w.ride) +
        (w.rideOver ?? '') +
        arms +
        (w.rideNeck ?? scarf) +
        head,
    ) +
    leg(angle, bob)
  );
}

// When each parked cat blinks or looks away, clear of the drawings it rests on.
// The heat has its own drowsy lids, and the storm keeps it glancing about.
const eyes = {
  sitOut: { blinks: [5, 6], glances: [], skyward: [1, 2, 3, 4] },
  rain: { blinks: [3, 4, 5, 6, 7, 9], glances: [], skyward: [0] },
  drizzle: { blinks: [16] },
  sleet: { blinks: [18] },
  storm: { blinks: [7] },
  snow: { blinks: [18] },
};
// Dry but not worth riding (bitter wind, deep cold, foul air): paws on hips
// beside the parked bike, scarf out in the wind. Ten drawings look up at the sky,
// sag with a sigh and shake its head; five wind up and kick the tire; and the last
// five are the rest, so everything that moves in them loops in five.
const kicks = [-14, -20, 13, 13, 6];
const jolts = [0, 0, 5, 2, 3];
const tilts = [0, 6, 12, 13, 12, 3, 0];
const sighs = [0, -2, -3, -3, -3, 3, 5, 5, 4, 2];
function sittingOut(scene) {
  const { tick, kind } = scene;
  const up = tilts[tick] ?? 0;
  const sag = sighs[tick] ?? 0;
  const shake = [0, 0, 0, 0, 0, 0, -5, 0, 5, 0][tick] ?? 0;
  const kick = kicks[tick - 10] ?? 0;
  const lean = kick < 0 ? 5 : -kick * 0.4;
  const lift = kick === 0 ? 0 : 10;
  const curl = [0, 7, 10, 5, -2][tick % 5];
  const w = outfit(scene, { curl });
  const wave = [-5, 5, 8, 0, -7][tick % 5];
  const coat = w.coat ?? (kind === 'partly' ? pink : yellow);
  const scarf = kind === 'partly' ? yellow : pink;
  return (
    // Out low behind the legs, then up in a hook. Keep sky between it and the arm: both
    // are black, so if they touch they read as one ring.
    pen(
      `M152 150C130 ${178 + curl * 0.2} 97 ${180 - curl * 0.2} 94 ${161 - curl * 0.4}Q${92 - curl * 0.2} ${147 - curl * 0.5} ${105 + curl * 0.3} ${146 - curl * 0.4}`,
      'none',
      10,
    ) +
    (w.back ?? '') +
    pen(`M157 145L155 182M179 145L${185 + kick} ${184 - lift}`, 'none', 13) +
    shoe(155, 189) +
    shoe(185 + kick, 189 - lift, -kick * 1.2) +
    group(
      `rotate(${lean} 160 158)`,
      // The shoulders rise and sink; the hem stays put.
      dressed(`M140 158Q142 ${87 + sag} 184 ${106 + sag}L196 158Z`, coat, w.front) +
        (w.neck
          ? ''
          : group(
              `translate(0 ${sag})`,
              pen(
                `M178 101C202 ${92 + wave} 218 ${118 - wave} 250 ${98 + wave}L243 ${106 + wave}L254 ${113 + wave}C222 ${131 - wave} 206 ${112 + wave} 180 118Z`,
                scarf,
              ) + pen('M141 105Q176 134 192 112L182 101Z', scarf),
            )) +
        armed(
          w,
          pen(
            `M153 ${116 + sag}Q${121 - sag} ${128 + sag} 146 145M186 ${118 + sag}Q${216 + sag} ${130 + sag} 192 146`,
            'none',
            10,
          ),
          [
            [153, 116 + sag],
            [121 - sag, 128 + sag],
            [146, 145],
          ],
          [
            [186, 118 + sag],
            [216 + sag, 130 + sag],
            [192, 146],
          ],
        ) +
        paw(149, 146) +
        paw(189, 147) +
        group(`translate(0 ${sag})`, w.neck ?? '') +
        head(scene, 172 + shake * 0.8 - up * 0.3, 80 + sag, 4 + shake - up, 0.94),
    )
  );
}

function parked(scene) {
  const jolt = scene.sitOut ? (jolts[scene.tick - 10] ?? 0) : 0;
  const { bike, ground = '' } = outfit(scene);
  let pose;
  switch (scene.kind) {
    case 'storm': {
      pose = thunder(scene);
      break;
    }
    case 'heat': {
      pose = exhausted(scene);
      break;
    }
    case 'sleet': {
      pose = fedUp(scene);
      break;
    }
    case 'snow': {
      pose = sculpting(scene);
      break;
    }
    case 'rain': {
      pose = windblown(scene);
      break;
    }
    case 'drizzle': {
      pose = drizzled(scene);
      break;
    }
    default: {
      pose = sittingOut(scene);
    }
  }
  return ground + parkedBike(scene.cold, jolt, bike) + pose;
}
function orb(scene) {
  if (scene.bare) return '';
  return scene.night ? moon(scene) : sun(scene);
}

function sky(scene) {
  const { kind, moving, swing } = scene;
  const drift = Math.round(4 * swing);
  if (kind === 'heat')
    return (
      group('translate(84 53) scale(1.1)', orb(scene)) +
      group(
        `translate(0 ${drift})`,
        pen(
          'M28 129q-8 -7 0 -15t0 -15M45 141q-8 -7 0 -15t0 -15M153 67q-9 -8 0 -15t0 -15M306 84q-8 -7 0 -15t0 -15M322 94q-8 -7 0 -15t0 -15',
          'none',
          3,
          cream,
        ),
      )
    );
  if (kind === 'clear' || kind === 'partly') {
    const disk = group('translate(79 52)', orb(scene));
    if (scene.bare) return '';
    // Up out of the way of a hat.
    const y = scene.wear && scene.pose === 'standing' ? 17 : 24;
    return disk + group(`translate(160 ${y}) scale(.42)`, pen(cloudShape, cream, 4));
  }
  const primary = scene.bare ? '' : group('translate(70 44) scale(.86)', cloud(scene));
  const breeze = group(
    `translate(${drift * 2} 0)`,
    pen('M34 100H101C126 100 119 78 109 85M12 108H69Q87 109 79 120M53 132H110', 'none', 2.7, cream),
  );
  if (moving)
    return (
      primary +
      breeze +
      (kind === 'fog' ? pen(`M${94 + drift} 143h64M66 151h58M122 159h30`, 'none', 4, cream) : '')
    );
  return primary;
}

function precipitation({ kind, tick, cold, wet, bare }) {
  if (!wet && !cold && kind !== 'storm') return '';
  const mist = kind === 'drizzle';
  const count = { drizzle: 11, snow: 40 }[kind] ?? 32;
  const slant = kind === 'rain' ? 2.5 + Math.max(0, gust(tick).tip) / 10 : undefined;
  let art = '';
  for (let n = 0; n < count; n++) {
    const { i, step } =
      kind === 'snow' ? driftStep(n, tick) : fallStep(n, tick, cold || kind === 'rain', 2);
    // Flakes that share a path wander on the way down, so they don't line up.
    const wander = kind === 'snow' ? 13 * Math.sin(step * 0.55 + i * 2) : 0;
    const x = 15 + ((i * 73) % 353) + wander;
    const y = 9 + step * 9;
    // Nothing falls on the small widget's place name and temperature.
    if (bare && (y < 42 || (x < 235 && y < 86))) continue;
    const flake = cold && (kind === 'snow' || i % 2 === 0);
    art += flake ? snowflake(x, y, i, step) : raindrop({ x, y, i, step, mist, slant });
  }
  return art;
}
// The cloud bank continues beyond the right edge. Its near edge recedes
// behind the rider and the rain runs all the way down to the hills.
function upperSky(scene) {
  const { kind, tick } = scene;
  const drift = Math.round(4 * Math.sin((tick * Math.PI) / 10));
  if (kind === 'clear' || kind === 'partly') {
    const fair =
      pen(
        'M242 59Q224 67 202 61Q184 69 164 61Q144 67 121 62Q100 66 79 62C56 65 51 53 69 49Q76 42 94 44Q97 31 117 34C124 17 145 20 152 29C165 9 192 5 205 29Q230 25 242 41Z',
        cream,
      ) + pen('M105 43q4-5 12-4M164 28q8-11 20-8M192 56l5-4M201 56l4-4', 'none', 1.9);
    const breeze = pen('M33 71h42M82 71h8M105 78h62q17 0 12-8', 'none', 2, cream);
    return group(
      `translate(${drift} 0)`,
      kind === 'partly' ? fair + breeze : group('translate(39 7) scale(.9)', fair),
    );
  }
  const bank =
    'M247 15Q218 3 198 24C180 3 144 12 139 34Q109 22 91 44C77 38 58 45 57 58Q31 54 25 68C12 69 12 84 35 83Q50 88 69 81Q83 87 99 82Q124 90 143 80Q164 87 178 81Q200 86 218 77L246 80Z';
  const under =
    'M17 75Q36 80 49 69Q59 76 73 70Q91 80 108 69C132 80 148 61 151 55Q172 69 191 52Q215 58 236 41V75L218 77Q200 86 178 81Q164 87 143 80Q124 90 99 82Q83 87 69 81Q50 88 35 83Q16 83 17 75Z';
  const detail = pen(
    'M65 58q3-10 16-9M100 45q9-12 24-8M150 34q6-14 24-13M118 77l6-5M128 76l5-4M46 79l4-4',
    'none',
    2,
  );
  const cloudBank = group(
    'scale(1 .86)',
    pen(bank, cream) + pen(under, blue, 0) + pen(bank) + detail,
  );
  if (kind === 'fog')
    return group(
      `translate(${drift} 0)`,
      cloudBank + pen('M27 97h81M120 97h28M62 110h109M142 120h70', 'none', 3, cream),
    );
  if (kind === 'overcast') return group(`translate(${drift} 0)`, cloudBank);
  return bankPrecipitation(scene) + cloudBank;
}

// Clear and part-cloudy nights leave room for stars around the fair clouds.
function upperStars({ kind, tick }) {
  if (kind !== 'clear' && kind !== 'partly') return '';
  return stars(tick, [
    [22, 22, 7],
    [48, 86, 5.5],
    [92, 12, 5],
    [188, 9, 6],
    [205, 80, 6],
    [150, 88, 4.5],
  ]);
}

function bankPrecipitation({ kind, tick, cold }) {
  const mist = kind === 'drizzle';
  const count = { drizzle: 6, storm: 19 }[kind] ?? 12;
  let art = '';
  for (let n = 0; n < count; n++) {
    const { i, step } = fallStep(n, tick, cold, kind === 'snow' ? 1 : 2);
    const x = 4 + ((i * 109) % 199);
    const y = 68 + step * 5;
    if (cold && (kind === 'snow' || i % 2 === 0)) {
      art += snowflake(x + 22, y, i, step);
    } else {
      // Follow the same wind and ink as the drops around the bicycle.
      const fall = 7 + (step * 5) / 9;
      art += raindrop({ x: x + 18, y, i, step: fall, mist });
    }
  }
  return art;
}

function riderScene(scene) {
  const rides = scene.moving && !scene.sitOut;
  const pose = rides ? group('translate(134 11)', riding(scene)) : parked(scene);
  if (!scene.night) return precipitation(scene) + sky(scene) + pose + horizon(scene);
  return (
    rimDefs + moonlit(precipitation(scene) + sky(scene)) + rimmed(pose) + moonlit(horizon(scene))
  );
}

// Everything a drawing needs to know about one tick of a scene.
function sceneAt(tick, { kind, moving, sitOut, night, upper, bare, wear }) {
  const rides = moving && !sitOut;
  let pose = sitOut ? 'standing' : kind;
  if (rides) pose = 'riding';
  const still = sitOut ? 5 : 10;
  const period = rides || upper ? 20 : still;
  return {
    tick,
    pass: passes[tick % passes.length],
    kind,
    pose,
    moving,
    sitOut,
    night,
    bare,
    wear,
    wet: kind === 'rain' || kind === 'drizzle',
    cold: kind === 'snow' || kind === 'sleet',
    startled: (kind === 'storm' && tick < 4) || (kind === 'rain' && (tick === 2 || tick === 8)),
    swing: Math.sin((tick * 2 * Math.PI) / period),
    spin: 30 / still,
    ...(!rides && eyes[sitOut ? 'sitOut' : kind]),
  };
}

const drySkies = new Set(['clear', 'partly', 'overcast', 'fog']);

/**
 * One drawing of a scene, as raw pixels. `bare` leaves out the sun, moon or cloud,
 * for the small widget (render-widget-scenes.mjs). `wear` is a costume from
 * riso-costumes.mjs.
 */
export async function drawFrame(kind, tick, options = {}) {
  const { upper = false, sitOut = false, night = false, bare = false, wear } = options;
  const width = upper ? 216 : 336;
  const height = 168;
  const box = upper ? '0 0 216 168' : '0 0 384 192';
  const scene = sceneAt(tick, {
    kind,
    moving: drySkies.has(kind),
    sitOut,
    night,
    upper,
    bare,
    wear,
  });
  let art = upper ? upperSky(scene) : riderScene(scene);
  if (upper && night) art = upperStars(scene) + moonlit(art);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}" width="${width * 3}" height="${height * 3}" shape-rendering="crispEdges" stroke-linejoin="round" stroke-linecap="round">${art}</svg>`;
  const data = await sharp(Buffer.from(svg)).ensureAlpha().raw().toBuffer();
  return {
    input: printFrame(data, scene.pass, width, height),
    raw: { width, height, channels: 4 },
  };
}

async function render(kind, { upper = false, sitOut = false, night = false, holiday } = {}) {
  const width = upper ? 216 : 336;
  const height = 168;
  const frames = [];
  for (let tick = 0; tick < rows * columns; tick++) {
    frames.push({
      ...(await drawFrame(kind, tick, { upper, sitOut, night, wear: costumes[holiday] })),
      left: (tick % columns) * width,
      top: Math.floor(tick / columns) * height,
    });
  }
  const sheet = await sharp({
    create: {
      width: width * columns,
      height: height * rows,
      channels: 4,
      background: 'transparent',
    },
  })
    .composite(frames)
    .raw()
    .toBuffer();
  const sheetWidth = width * columns;
  const sheetHeight = height * rows;
  let name = kind;
  if (upper) name = `sky-${kind}`;
  else if (sitOut) name = `parked-${kind}`;
  if (night) name = `night-${name}`;
  if (holiday) name = `${holiday}/${name}`;
  await writeSheet(
    name,
    sharp(sheet, { raw: { width: sheetWidth, height: sheetHeight, channels: 4 } }),
    sheetWidth,
    sheetHeight,
    // The moon, the lights and the rim need a few more inks than the day does, and so
    // does Halloween.
    { palette: true, colors: night || holiday === 'halloween' ? 16 : 6, dither: 0 },
  );
}

const kinds = [
  'clear',
  'partly',
  'rain',
  'heat',
  'storm',
  'snow',
  'overcast',
  'fog',
  'drizzle',
  'sleet',
];
// One for each holiday in src/utils/holidays.ts.
const costumes = { newyear, valentine, bike, cat, halloween, christmas };
async function renderAll(only) {
  const outfits = only ? [only] : [undefined, ...Object.keys(costumes)];
  for (const kind of kinds) {
    for (const night of [false, true]) {
      if (kind !== 'heat' && !only) await render(kind, { upper: true, night });
      for (const holiday of outfits) {
        await render(kind, { night, holiday });
        // The dry skies ride; a no-go day under one needs its own parked drawing.
        if (drySkies.has(kind)) await render(kind, { sitOut: true, night, holiday });
      }
    }
  }
}

// Only when run, not when the widget's script borrows a drawing.
if (process.argv[1] === fileURLToPath(import.meta.url)) await renderAll(process.argv[2]);
