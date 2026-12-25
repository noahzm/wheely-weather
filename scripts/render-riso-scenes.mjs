// Regenerate the home header with node scripts/render-riso-scenes.mjs.
// Draw on a 384 × 192 grid and sample at one ink pixel per phone point.
// Every sheet is drawn twice: by day, and again as night-* with the moon out,
// the sky's own art in moonlit inks and the bike's lights on.
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { bicycle, parkedBike } from './riso-bike.mjs';
import { breath, drip, shiver } from './riso-chill.mjs';
import { lamps, moon, moonlit, rimDefs, rimmed, stars } from './riso-night.mjs';
import { blue, cream, group, ink, pen, pink, yellow } from './riso-pen.mjs';
import { passes, printFrame, writeSheet } from './riso-print.mjs';
import { beanie, build, snowball, snowcat } from './riso-snowcat.mjs';
import { gust, umbrella } from './riso-umbrella.mjs';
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

const columns = 4;
const rows = 5;

// Five passes over the same pose. The ear tips, cheeks, belly and hem
// keep moving even when the rider holds still between pedal strokes.
const heads = [
  'M121 49Q128 35 139 28L149 5Q151 0 161 20L178 20Q187 1 190 4L196 25C208 40 227 56 209 65C188 83 120 66 121 49Z',
  'M123 48Q123 41 141 26L147 7Q149 0 162 21L177 19Q189 0 191 6L195 28C211 42 225 55 207 67C182 81 119 66 123 48Z',
  'M120 50Q127 38 138 28L151 6Q153 3 160 19L180 21Q188 3 189 4L197 26C214 45 223 54 210 64C186 84 122 65 120 50Z',
  'M122 47Q132 34 141 27L148 4Q150 0 163 21L177 20Q188 2 191 5L195 24C208 41 228 58 208 66C186 80 118 69 122 47Z',
  'M121 51Q125 40 139 26L150 6Q151 2 160 21L178 19Q186 1 189 6L198 28C215 45 225 54 209 65C190 82 120 67 121 51Z',
];
const jerseys = [
  'M53 87C54 68 83 48 111 50L150 77L118 112Q96 106 89 113C76 119 45 112 53 87Z',
  'M51 87C59 63 82 52 110 49L152 78L119 110Q98 108 88 114C73 117 48 114 51 87Z',
  'M53 89C54 67 87 47 112 52L149 78L118 113Q97 105 87 112C75 118 43 111 53 89Z',
  'M52 85C56 68 83 51 110 49L150 75L120 111Q98 106 90 112C78 121 45 111 52 85Z',
  'M54 87C55 65 85 47 109 50L151 78L117 111Q97 105 90 114C70 118 47 109 54 87Z',
];

function face({
  pass,
  tick,
  kind,
  startled,
  sitOut,
  blinks = [14],
  glances = [11, 12, 13],
  skyward = [],
  look = [glances.includes(tick) ? -4 : 0, startled || skyward.includes(tick) ? -8 : 0],
  squeezed,
  fedUp,
  happy,
}) {
  const pupil = startled ? 7 : 5.6;
  let eyes = blinks.includes(tick)
    ? pen('M170 42L184 42M189 41L201 39', 'none', 2.5, cream)
    : pen(
        'M167 43C162 21 179 12 185 42C190 65 170 62 167 43M186 38C182 15 198 20 201 41Q202 58 195 56Q188 55 186 38',
        cream,
        0,
      ) + group(`translate(${look.join(' ')})`, pen('M181 43L181 45M197 41L197 43', 'none', pupil));
  // Lids at half mast.
  if (fedUp && !blinks.includes(tick))
    eyes =
      pen(
        'M166 42L186 44Q187 59 177 57Q167 56 166 42M188 43L203 42Q205 56 197 56Q190 56 188 43',
        cream,
        0,
      ) + group(`translate(${look.join(' ')})`, pen('M179 49v2M196 48v2', 'none', 5));
  if (happy) eyes = pen('M168 46Q176 32 184 45M189 44Q195 32 201 43', 'none', 3, cream);
  if (squeezed) eyes = pen('M170 35L184 42L170 49M201 34L189 41L201 48', 'none', 3, cream);
  if (kind === 'heat') {
    eyes =
      tick >= 12 && tick < 16
        ? pen('M168 45q8 6 16 0M188 44q6 5 12 0', 'none', 3, cream)
        : pen(
            'M166 40L185 42Q187 57 177 55Q168 54 166 40M188 42L202 41Q204 54 197 54Q191 54 188 42',
            cream,
            0,
          ) + pen('M178 43v3M196 43v3', 'none', 5);
  }
  let mouth = pen('M182 66Q186 71 192 66', 'none', 2);
  if (startled) mouth = pen('M183 67C183 62 191 62 191 67C191 73 183 73 183 67', ink, 1);
  else if (sitOut || !['clear', 'partly', 'snow'].includes(kind))
    mouth = pen('M182 69Q186 64 192 68', 'none', 2);
  return (
    pen(heads[pass], ink) +
    eyes +
    pen('M171 67C169 56 197 52 201 62C203 76 172 74 171 67', cream, 0) +
    pen('M185 58C184 53 196 52 196 58Q195 65 185 58Z', pink, 2) +
    mouth
  );
}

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
  const coat = kind === 'partly' ? pink : yellow;
  const tail = pen(`M60 97C3 ${120 + curl} 8 ${60 + curl} 35 ${77 + curl}`, 'none', 10);
  const arms =
    pen(`M129 92L162 ${104 - bob}M139 79L190 ${95 - bob}`, 'none', 8) +
    pen('M123 76Q126 85 142 90L133 101Q116 96 109 84', coat) +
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
  const head = group(`translate(0 4) rotate(${bob} 155 67)`, face(scene));
  const marks = group(
    `translate(${wave / 2} 0)`,
    pen('M7 158L16 156M10 166L18 164', 'none', 2.8, cream),
  );
  return (
    marks +
    leg(angle + Math.PI, bob) +
    bicycle(tick * 27, tick * 36) +
    (scene.night ? lamps(tick) : '') +
    tail +
    group(`translate(0 ${bob})`, pen(jerseys[pass], coat) + arms + scarf + head) +
    leg(angle, bob)
  );
}

// The parked poses act once through their 20 drawings, but the app rests on ten of
// them for a while in between (`restFrom` in riso-scene-art.tsx), so those have to
// loop on their own (five, for paws on hips): hold the pose, no blink, and weather that repeats every ten.
// They also share a ground line at y=190. Anchor the head at
// the base of the ears so a tilt does not pull the face off the collar.
function head(scene, x, y, tilt, scale = 1) {
  return group(
    `translate(${x} ${y}) rotate(${tilt}) scale(${scale}) translate(-166 -39)`,
    face(scene) + (scene.hat ?? ''),
  );
}
function paw(x, y) {
  return group(`translate(${x} ${y})`, pen('M-9 0C-9 -12 9 -12 9 0C10 10 -9 11 -9 0Z', cream));
}
function shoe(x, y, tilt = 0) {
  return group(
    `translate(${x} ${y}) rotate(${tilt})`,
    pen('M-8 -14Q-14 -12 -11 0Q-4 2 17 0C24 -1 20 -15 6 -14Z', cream),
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
// Wrestling an umbrella in the wind. Each part follows the one before it (see
// `gust` in riso-umbrella.mjs), and the feet stay planted throughout.
function windblown(scene) {
  const { tip, squash, flipped, hand, body, face: nod, whip, bob } = gust(scene.tick);
  const [hx, hy] = hand;
  const tail = pen(
    `M154 148C115 ${174 - whip} 90 ${135 - whip * 2} 115 ${129 - whip * 2}`,
    'none',
    10,
  );
  const boots =
    pen(
      `M${157 - body * 0.5} ${149 + body * 0.3}Q${142 - body * 0.7} 166 134 182M${184 - body * 0.5} ${147 + body * 0.3}Q${193 + body * 0.3} ${165 - body * 0.4} 203 182`,
      'none',
      12,
    ) +
    shoe(133, 189) +
    shoe(204, 189) +
    (body > 12 ? pen('M223 186l7 -4M224 190h8M113 186l-7 -4', 'none', 2, cream) : '');
  const cape = pen(
    `M163 ${109 + bob}Q142 ${106 + bob} 116 ${153 - body}Q150 168 191 155L190 ${114 + bob}Z`,
    yellow,
  );
  const sleeves =
    pen(
      `M175 ${123 + bob}L${201 + hx * 0.6} ${144 + hy * 0.6}L${212 + hx} ${132 + hy}M155 ${123 + bob}Q165 152 ${201 + hx} ${122 + hy}`,
      'none',
      13,
    ) +
    paw(209 + hx, 135 + hy) +
    paw(202 + hx, 120 + hy);
  const scarf = pen(
    `M181 109Q160 131 139 112Q113 ${104 - whip} 90 ${115 - whip * 1.3}L99 ${105 - whip * 1.3}L96 ${97 - whip * 1.3}Q130 92 181 109Z`,
    pink,
  );
  return (
    tail +
    boots +
    cape +
    scarf +
    head(scene, 154 - nod * 0.42, 90 + bob + nod * 0.4, 5 - nod, 0.84) +
    group(`translate(${hx} ${hy})`, umbrella({ tip, squash, flipped })) +
    sleeves
  );
}

// Testing the drizzle with one paw, eyes on the drop until it lands (see `drip`
// in riso-chill.mjs). The feet stay put while the rest of the cat jumps.
function drizzled(scene) {
  const { drop, splash, look, nod, paw: jerk, hop, tail, startled, squeezed } = drip(scene.tick);
  let water = '';
  let splat = '';
  if (drop != null)
    water = group(`translate(241 ${drop})`, pen('M0 -9Q10 6 0 6Q-10 6 0 -9Z', blue, 1.7));
  else if (splash >= 0 && splash < 3)
    splat = group(
      `translate(241 107) scale(${1 + splash * 0.35})`,
      pen('M-8 -6L-13 -12M0 -9V-17M8 -6L14 -12', 'none', 2.6, cream),
    );
  return (
    splat +
    pen(
      `M154 149Q116 ${166 - tail * 0.5} 115 ${140 - tail}Q117 ${126 - tail} ${124 - tail * 0.4} ${133 - tail * 1.4}`,
      'none',
      10,
    ) +
    pen('M155 145L154 182M179 145L185 184', 'none', 13) +
    shoe(154, 189) +
    shoe(185, 189) +
    pen(`M140 158Q142 ${87 + hop} 184 ${106 + hop}L196 158Z`, yellow) +
    pen(`M155 ${115 + hop}Q129 140 146 152`, 'none', 10) +
    paw(146, 151) +
    group(
      `translate(0 ${hop}) rotate(${jerk} 184 126)`,
      pen('M182 125Q210 145 237 115', 'none', 10) + paw(239, 115),
    ) +
    group(`translate(0 ${hop})`, pen('M141 105Q176 134 192 112L182 101Z', pink)) +
    head({ ...scene, look, startled, squeezed }, 176 + nod * 0.4, 80 + hop, 13 + nod, 0.94) +
    water
  );
}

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
  const wave = [-5, 5, 8, 0, -7][tick % 5];
  const coat = kind === 'partly' ? pink : yellow;
  const scarf = kind === 'partly' ? yellow : pink;
  return (
    // Out low behind the legs, then up in a hook. Keep sky between it and the arm: both
    // are black, so if they touch they read as one ring.
    pen(
      `M152 150C130 ${178 + curl * 0.2} 97 ${180 - curl * 0.2} 94 ${161 - curl * 0.4}Q${92 - curl * 0.2} ${147 - curl * 0.5} ${105 + curl * 0.3} ${146 - curl * 0.4}`,
      'none',
      10,
    ) +
    pen(`M157 145L155 182M179 145L${185 + kick} ${184 - lift}`, 'none', 13) +
    shoe(155, 189) +
    shoe(185 + kick, 189 - lift, -kick * 1.2) +
    group(
      `rotate(${lean} 160 158)`,
      // The shoulders rise and sink; the hem stays put.
      pen(`M140 158Q142 ${87 + sag} 184 ${106 + sag}L196 158Z`, coat) +
        group(
          `translate(0 ${sag})`,
          pen(
            `M178 101C202 ${92 + wave} 218 ${118 - wave} 250 ${98 + wave}L243 ${106 + wave}L254 ${113 + wave}C222 ${131 - wave} 206 ${112 + wave} 180 118Z`,
            scarf,
          ) + pen('M141 105Q176 134 192 112L182 101Z', scarf),
        ) +
        pen(
          `M153 ${116 + sag}Q${121 - sag} ${128 + sag} 146 145M186 ${118 + sag}Q${216 + sag} ${130 + sag} 192 146`,
          'none',
          10,
        ) +
        paw(149, 146) +
        paw(189, 147) +
        head(scene, 172 + shake * 0.8 - up * 0.3, 80 + sag, 4 + shake - up, 0.94),
    )
  );
}

function thunder(scene) {
  const { tick } = scene;
  // Crouch, spring, hang for two drawings, then land heels first.
  const jump = [26, 34, 34, 24, 10, -5, -6, -2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, -4, -8][tick];
  const up = jump > 0;
  const tail = pen(
    up ? 'M147 142L123 124L118 142L96 110' : 'M153 144Q115 171 105 136Q102 124 112 121',
    'none',
    10,
  );
  const feet = up
    ? pen('M156 140L128 157L117 149M185 140L204 163L220 153', 'none', 12) +
      shoe(115, 155, -68) +
      shoe(221, 159, -39)
    : pen(
        `M157 143L142 ${164 + jump}L153 ${181 + jump}M183 143L199 ${163 + jump}L193 ${181 + jump}`,
        'none',
        12,
      ) +
      shoe(153, 189 + jump) +
      shoe(195, 189 + jump);
  const arms = up
    ? pen('M148 112L118 79M184 115L222 82', 'none', 10) + paw(117, 77) + paw(222, 80)
    : pen('M152 114L132 134L172 118M189 118L206 137L181 129', 'none', 10) +
      paw(174, 117) +
      paw(181, 128);
  const marks = up
    ? pen('M111 187L103 180M120 186L118 176M194 184L202 174M204 186L214 182', 'none', 3, cream)
    : '';
  return (
    marks +
    group(
      `translate(${up ? 14 : 0} ${-jump})`,
      tail +
        feet +
        pen('M139 149Q136 92 173 98Q197 100 201 148Q176 158 139 149Z', yellow) +
        pen('M140 99Q147 119 192 107L193 96Z', pink) +
        arms +
        head(scene, 168, 79, up ? -18 : -7),
    )
  );
}

function exhausted(scene) {
  const { tick } = scene;
  const droop = [0, 1, 2, 4, 4, 5, 4, 3, 2, 0][tick % 10];
  const fanAngle = [-44, -44, -32, -15, 0, 4, 4, -11, -29, -40][tick % 10];
  const fan = group(
    `rotate(${fanAngle} 173 147)`,
    pen('M173 148V119', 'none', 5) +
      pen('M173 130L147 105Q169 82 198 104Z', yellow) +
      pen('M173 129L164 101M173 129L181 100', 'none', 2),
  );
  const sweat = group(
    `translate(0 ${(tick % 5) * 3})`,
    pen('M266 83Q278 97 267 98Q260 98 266 83Z', cream, 1.6) +
      pen('M277 79L285 72M276 87L288 86', 'none', 2, cream),
  );
  return (
    pen('M160 181Q61 202 44 162Q37 137 59 149', 'none', 9) +
    pen('M171 169L131 142L99 179M164 177L130 183L81 182', 'none', 11) +
    shoe(105, 183, 17) +
    shoe(80, 180, -105) +
    pen('M145 183Q164 132 216 128Q241 150 216 184Z', pink) +
    pen('M209 157Q191 190 154 178', 'none', 10) +
    paw(151, 177) +
    fan +
    pen('M203 146L174 146', 'none', 10) +
    paw(173, 147) +
    head(scene, 229, 104 + droop, -19 + droop, 1.04) +
    sweat
  );
}

// Arms folded against the sleet, with snow settling on its head (see `shiver` in
// riso-chill.mjs).
function fedUp(scene) {
  const { x, tilt, sag, rub, tail, look = [0, 0], breath: puff, shut } = shiver(scene.tick);
  const lids = shut ? [scene.tick] : scene.blinks;
  const haze = (puff == null ? [] : breath(puff))
    .map(({ x: cx, y: cy, r }) => pen(`M${cx} ${cy}h.1`, 'none', r * 2, cream))
    .join('');
  return (
    haze +
    pen(`M154 150Q118 176 112 ${152 - tail}Q110 ${138 - tail} 121 ${140 - tail}`, 'none', 10) +
    pen(`M${156 + x * 0.4} 145L157 182M${178 + x * 0.4} 145L183 184`, 'none', 13) +
    shoe(156, 189) +
    shoe(183, 189) +
    group(
      `translate(${x} 0)`,
      pen(`M139 160Q139 ${90 + sag} 182 ${106 + sag}L197 160Z`, yellow) +
        group(
          `translate(0 ${sag})`,
          pen(`M150 116Q124 136 148 143L${183 + rub * 0.5} ${134 + rub}`, 'none', 10) +
            pen(`M187 116Q214 134 190 146L${157 - rub * 0.5} 141`, 'none', 10) +
            paw(186 + rub * 0.5, 132 + rub) +
            paw(153 - rub * 0.5, 141 - rub * 0.4) +
            head(
              { ...scene, look, fedUp: true, blinks: lids },
              172 + tilt * 0.3,
              88,
              9 + tilt,
              0.94,
            ) +
            group(
              `translate(${172 + tilt * 0.3} 88) rotate(${9 + tilt}) scale(.94) translate(-166 -39)`,
              pen('M155 23Q157 11 166 13Q173 6 180 14Q187 15 185 25Q170 20 155 23Z', cream),
            ) +
            pen('M138 101Q172 122 211 107L207 124Q176 142 139 121Z', pink) +
            pen(
              `M143 116L${116 - x} ${121 + x}L${121 - x} 128L${115 - x} ${135 + x}L146 127`,
              pink,
            ),
        ),
    ) +
    (scene.tick < 5 ? pen('M121 96q-5 4 0 8t0 8M224 110q5 4 0 8t0 8', 'none', 2.4, cream) : '')
  );
}

// Turned left to build the snow cat (see `build` in riso-snowcat.mjs). The feet stay
// put; the arms hang from the shoulders, so they stretch as the cat leans.
function sculpting(scene) {
  const { tick } = scene;
  const { lean, hand, other, ball, squash, tail, look, happy } = build(tick);
  const angle = (lean * Math.PI) / 180;
  // Where a point on the upright body ends up once it leans.
  const leant = (x, y) => [
    181 + (x - 181) * Math.cos(angle) + (y - 151) * Math.sin(angle),
    151 - (x - 181) * Math.sin(angle) + (y - 151) * Math.cos(angle),
  ];
  const arm = (shoulder, [x, y]) => {
    const [sx, sy] = leant(...shoulder);
    // A bent elbow that straightens as the paw reaches away.
    const drop = Math.max(2, 26 - Math.hypot(sx - x, sy - y) * 0.35);
    return pen(`M${sx} ${sy}Q${(sx + x) / 2 + 4} ${(sy + y) / 2 + drop} ${x} ${y}`, 'none', 11);
  };
  const hat = beanie(-lean * 0.12 + tail * 0.25);
  return (
    snowcat(tick, squash) +
    pen(
      `M195 154Q${233 + tail * 0.5} 161 ${224 + tail} ${127 - lean * 0.6}Q${221 + tail * 1.4} ${114 - lean * 0.6} ${211 + tail * 1.6} ${123 - lean * 0.6}`,
      'none',
      10,
    ) +
    pen('M175 148L139 174M185 146L194 181', 'none', 14) +
    shoe(137, 189) +
    shoe(192, 189) +
    arm([158, 124], other) +
    paw(...other) +
    (ball ? snowball(ball) : '') +
    group(`rotate(${-lean} 181 151)`, pen('M146 158Q123 98 173 105Q199 111 207 154Z', yellow)) +
    arm([166, 126], hand) +
    group(
      `rotate(${-lean} 181 151)`,
      pen('M143 106Q186 127 217 103L208 119L216 124Q158 132 143 119Z', pink) +
        group(
          'translate(330 0) scale(-1 1)',
          head({ ...scene, look, happy, hat }, 169, 79, 8 + tail * 0.4, 0.9),
        ),
    ) +
    paw(...hand)
  );
}
function parked(scene) {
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
  return parkedBike(scene.cold, scene.sitOut ? jolts[scene.tick - 10] : 0) + pose;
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
    return disk + group('translate(160 24) scale(.42)', pen(cloudShape, cream, 4));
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
function sceneAt(tick, { kind, moving, sitOut, night, upper, bare }) {
  const rides = moving && !sitOut;
  const still = sitOut ? 5 : 10;
  const period = rides || upper ? 20 : still;
  return {
    tick,
    pass: passes[tick % passes.length],
    kind,
    moving,
    sitOut,
    night,
    bare,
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
 * for the small widget (render-widget-scenes.mjs).
 */
export async function drawFrame(kind, tick, options = {}) {
  const { upper = false, sitOut = false, night = false, bare = false } = options;
  const width = upper ? 216 : 336;
  const height = 168;
  const box = upper ? '0 0 216 168' : '0 0 384 192';
  const scene = sceneAt(tick, { kind, moving: drySkies.has(kind), sitOut, night, upper, bare });
  let art = upper ? upperSky(scene) : riderScene(scene);
  if (upper && night) art = upperStars(scene) + moonlit(art);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}" width="${width * 3}" height="${height * 3}" shape-rendering="crispEdges" stroke-linejoin="round" stroke-linecap="round">${art}</svg>`;
  const data = await sharp(Buffer.from(svg)).ensureAlpha().raw().toBuffer();
  return {
    input: printFrame(data, scene.pass, width, height),
    raw: { width, height, channels: 4 },
  };
}

async function render(kind, { upper = false, sitOut = false, night = false } = {}) {
  const width = upper ? 216 : 336;
  const height = 168;
  const frames = [];
  for (let tick = 0; tick < rows * columns; tick++) {
    frames.push({
      ...(await drawFrame(kind, tick, { upper, sitOut, night })),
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
  await writeSheet(
    name,
    sharp(sheet, { raw: { width: sheetWidth, height: sheetHeight, channels: 4 } }),
    sheetWidth,
    sheetHeight,
    // The moon, the lights and the rim need a few more inks than the day does.
    { palette: true, colors: night ? 16 : 6, dither: 0 },
  );
}
async function renderAll() {
  for (const kind of [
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
  ]) {
    for (const night of [false, true]) {
      await render(kind, { night });
      if (kind !== 'heat') await render(kind, { upper: true, night });
      // The dry skies ride; a no-go day under one needs its own parked drawing.
      if (drySkies.has(kind)) await render(kind, { sitOut: true, night });
    }
  }
}

// Only when run, not when the widget's script borrows a drawing.
if (process.argv[1] === fileURLToPath(import.meta.url)) await renderAll();
