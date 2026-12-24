// Regenerate the home header with node scripts/render-riso-scenes.mjs.
// Draw on a 384 × 192 grid and sample at one ink pixel per phone point.
// Every sheet is drawn twice: by day, and again as night-* with the moon out,
// the sky's own art in moonlit inks and the bike's lights on.
import sharp from 'sharp';
import { lamps, moon, moonlit, rimDefs, rimmed, stars } from './riso-night.mjs';
import { blue, cream, green, group, ink, pen, pink, yellow } from './riso-pen.mjs';
import { passes, printFrame, writeSheet } from './riso-print.mjs';
import { fallStep, raindrop, snowflake } from './riso-weather.mjs';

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
}) {
  const glance = glances.includes(tick) ? -4 : 0;
  const lift = startled || skyward.includes(tick) ? -8 : 0;
  const pupil = startled ? 7 : 5.6;
  let eyes = blinks.includes(tick)
    ? pen('M170 42L184 42M189 41L201 39', 'none', 2.5, cream)
    : pen(
        'M167 43C162 21 179 12 185 42C190 65 170 62 167 43M186 38C182 15 198 20 201 41Q202 58 195 56Q188 55 186 38',
        cream,
        0,
      ) + group(`translate(${glance} ${lift})`, pen('M181 43L181 45M197 41L197 43', 'none', pupil));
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

// Both poses share the rear axle (50,148) and crank (112,151).
// Keep daylight between the chain and the narrower green chainstay.
function drivetrain(crankAngle) {
  const stay = 'M50 148L112 151';
  const chain = 'M50 143L111 139A12 12 0 1 1 110 163L49 153A5 5 0 0 1 50 143Z';
  const ring = group(
    `translate(112 151) rotate(${crankAngle})`,
    pen('M-11 0C-11 -15 11 -15 11 0C11 15 -11 15 -11 0Z', cream, 2.8) +
      pen('M-10 0H10M0 -10V10', 'none', 2.5) +
      pen('M0 0h.1', 'none', 6),
  );
  return (
    pen(stay, 'none', 6) +
    pen(stay, 'none', 2.6, green) +
    pen(chain, 'none', 2.3) +
    pen('M50 148h.1', 'none', 8) +
    pen('M50 148h.1', 'none', 2.8, cream) +
    ring
  );
}

function bicycle(angle, crankAngle) {
  const wheel = (x) =>
    group(
      `translate(${x} 148)`,
      group(`rotate(${angle})`, pen('M-28 0L28 0M0 -28L0 28', 'none', 2.4)) +
        pen('M0 -29C39 -29 38 29 0 29C-39 29 -39 -29 0 -29Z', 'none', 4.5),
    );
  const tube = 'M50 148L78 114L112 151L174 116L78 114M164 103L189 98M174 101L195 148';
  // These short ink shadows stay tangent to the tires as the hills roll past.
  const contact = pen(
    'M26 178Q50 174 72 178Q51 181 26 178ZM174 178Q196 174 220 178Q197 181 174 178Z',
    ink,
    1,
  );
  return (
    contact +
    wheel(50) +
    wheel(195) +
    pen(tube, 'none', 8) +
    pen(tube, 'none', 4, green) +
    drivetrain(crankAngle)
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
// loop on their own: hold the pose, no blink, and weather that repeats every ten.
// They also share a ground line at y=190. Anchor the head at
// the base of the ears so a tilt does not pull the face off the collar.
function head(scene, x, y, tilt, scale = 1) {
  return group(
    `translate(${x} ${y}) rotate(${tilt}) scale(${scale}) translate(-166 -39)`,
    face(scene),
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
  rain: { blinks: [3, 4, 5], glances: [] },
  drizzle: { blinks: [9], glances: [] },
  storm: { blinks: [7] },
  snow: { blinks: [0], glances: [] },
};
function parkedBike(cold) {
  const cap = cold ? pen('M62 99Q77 90 95 99M165 98Q176 88 190 93', 'none', 7, cream) : '';
  return group(
    'translate(187 47) scale(.8)',
    bicycle(0, 45) + pen('M64 103H92M78 104V115M112 151L124 163H130', 'none', 5) + cap,
  );
}

// Four panels, pink and cream by turns, with every seam meeting at the crown.
const openCanopy =
  pen('M209 9C164 9 130 24 128 55Q151 44 167 55Q171 24 209 9Z', pink) +
  pen('M209 9Q171 24 167 55Q185 42 208 54Q205 30 209 9Z', cream) +
  pen('M209 9Q205 30 208 54Q229 43 249 54Q246 24 209 9Z', pink) +
  pen('M209 9Q246 24 249 54Q265 44 289 54C287 24 254 9 209 9Z', cream) +
  pen('M209 9V3', 'none', 4);
// Blown inside out, the same panels hang from the crown and the ribs poke past the rim.
const insideOut =
  pen('M209 60C172 59 146 46 140 25Q158 34 174 24Q182 46 209 60Z', pink) +
  pen('M209 60Q182 46 174 24Q192 34 209 25Q206 42 209 60Z', cream) +
  pen('M209 60Q206 42 209 25Q226 34 244 24Q236 46 209 60Z', pink) +
  pen('M209 60Q236 46 244 24Q260 34 278 25C272 46 246 59 209 60Z', cream) +
  pen('M140 25L135 18M174 24L172 16M209 25V17M244 24L246 16M278 25L283 18', 'none', 3);
// How far the umbrella tips, drawing by drawing, as a gust hits.
const gusts = [0, 5, 12, 16, 15, 12, 6, 1];

function raincoat(scene) {
  const { tick, kind } = scene;
  // The umbrella catches the gust, drags the cat after it, and the tail and
  // scarf whip round last.
  const blow = (beat) => (kind === 'rain' ? (gusts[beat] ?? 0) : 0);
  const pull = blow(tick);
  const gust = blow(tick - 1);
  const whip = blow(tick - 2);
  const canopy = kind === 'rain' && tick >= 3 && tick < 6 ? insideOut : openCanopy;
  const umbrella = group(
    `rotate(${-10 - pull} 209 126)`,
    pen('M209 11V137Q209 151 223 140', 'none', 4) + canopy,
  );
  const tail = pen(
    `M154 148C115 ${174 - whip} 90 ${135 - whip * 2} 115 ${129 - whip * 2}`,
    'none',
    10,
  );
  const boots =
    pen(`M157 149L134 182M184 147L203 ${182 - gust}`, 'none', 12) +
    shoe(133, 189) +
    shoe(204, 189 - gust, -gust * 2);
  const cape = pen(`M163 109Q142 106 116 ${153 - gust}Q150 168 191 155L190 114Z`, yellow);
  const sleeves =
    pen('M175 123L201 144L212 132M155 123Q165 152 201 122', 'none', 13) +
    paw(209, 135) +
    paw(202, 120);
  const scarf = pen(
    `M181 109Q160 131 139 112Q113 ${104 - whip} 90 ${115 - whip}L99 ${105 - whip}L96 ${97 - whip}Q130 92 181 109Z`,
    pink,
  );
  const cat = head(scene, 154 - gust * 0.42, 90 + gust * 0.56, 5 - gust, 0.84);
  if (kind === 'rain') return tail + boots + cape + scarf + cat + umbrella + sleeves;
  // Testing the drizzle with one paw, then shaking off the drop.
  const shake = tick > 4 && tick < 9 ? (-1) ** tick * 7 : 0;
  let drop = '';
  if (tick < 5)
    drop = group(`translate(239 ${46 + tick * 12})`, pen('M0 -9Q10 6 0 6Q-10 6 0 -9Z', blue, 1.7));
  else if (tick < 10) drop = pen('M243 99Q246 92 251 92M249 105L257 104', 'none', 2, cream);
  return (
    pen('M154 149Q116 166 115 140Q117 126 124 133', 'none', 10) +
    pen('M155 145L154 182M179 145L185 184', 'none', 13) +
    shoe(154, 189) +
    shoe(185, 189) +
    pen('M140 158Q142 87 184 106L196 158Z', yellow) +
    pen('M141 105Q176 134 192 112L182 101Z', pink) +
    pen('M155 115Q129 140 146 152', 'none', 10) +
    paw(146, 151) +
    group(`rotate(${shake} 184 126)`, pen('M182 125Q210 145 237 115', 'none', 10) + paw(239, 115)) +
    head(scene, 176, 80, 13 + shake, 0.94) +
    drop
  );
}

// Dry but not worth riding (bitter wind, deep cold, foul air): paws on hips
// beside the parked bike, scarf out in the wind and feet planted. It looks up at
// the sky, sags with a sigh, and shakes its head.
const tilts = [0, 6, 12, 13, 12, 3, 0];
const sighs = [0, -2, -3, -3, -3, 3, 5, 5, 4, 2];
function sittingOut(scene) {
  const { tick, kind } = scene;
  const up = tilts[tick] ?? 0;
  const sag = sighs[tick] ?? 0;
  const shake = [0, 0, 0, 0, 0, 0, -5, 0, 5, 0][tick] ?? 0;
  const curl = [0, 2, 6, 9, 10, 8, 4, 0, -3, -2][tick % 10];
  const wave = [-5, 1, 7, 8, 3, -3, -7, -6, -1, -4][tick % 10];
  const coat = kind === 'partly' ? pink : yellow;
  const scarf = kind === 'partly' ? yellow : pink;
  return (
    pen(`M154 149Q116 ${166 + curl} 115 140Q117 ${126 - curl} ${124 + curl} 133`, 'none', 10) +
    pen('M157 145L155 182M179 145L185 184', 'none', 13) +
    shoe(155, 189) +
    shoe(185, 189) +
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
    head(scene, 172 + shake * 0.8 - up * 0.3, 80 + sag, 4 + shake - up, 0.94)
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

function winter(scene) {
  const { tick, kind } = scene;
  const shiver = [-2, 1, -1, 2, 0][tick % 5];
  if (kind === 'sleet') {
    return (
      pen('M134 171Q88 188 93 162Q98 150 106 163', 'none', 9) +
      pen('M129 175Q117 126 165 116Q213 103 211 178Z', yellow) +
      shoe(161, 189) +
      shoe(192, 189) +
      group(
        `translate(${shiver} 0)`,
        head(scene, 172, 122, 9, 0.92) +
          pen('M132 133Q149 165 211 147Q211 175 144 163Z', pink) +
          pen('M138 139Q106 102 152 89M210 144Q240 114 210 91', 'none', 11) +
          paw(153, 88) +
          paw(210, 92) +
          pen('M117 91L106 82M119 82L116 73M219 76L223 62M229 83L241 74', 'none', 3, cream),
      )
    );
  }
  // Turn left to set the last snowball on the little cat.
  const reach = [0, 4, 9, 15, 19, 21, 21, 18, 13, 6][tick] ?? 0;
  const snowcat =
    pen('M42 189C24 169 51 135 75 143Q122 148 108 189Z', cream) +
    pen('M43 137L49 113L61 123L83 122L95 110L103 139Q96 158 74 155Q49 156 43 137Z', cream) +
    pen('M57 136v2M76 135v2', 'none', 4) +
    pen('M66 142L55 146L67 147Z', pink, 1.5) +
    pen('M77 167v1M78 178v1', 'none', 4);
  return (
    snowcat +
    pen(`M195 154Q233 161 224 ${127 - reach}Q221 ${114 - reach} 211 ${123 - reach}`, 'none', 10) +
    pen('M175 148L139 174M185 146L194 181', 'none', 14) +
    shoe(137, 189) +
    shoe(192, 189) +
    group(
      `rotate(${-reach} 181 151)`,
      pen('M146 158Q123 98 173 105Q199 111 207 154Z', yellow) +
        pen('M143 106Q186 127 217 103L208 119L216 124Q158 132 143 119Z', pink) +
        group('translate(330 0) scale(-1 1)', head(scene, 169, 79, 8, 0.9)),
    ) +
    pen(`M163 132Q152 151 ${125 - reach} 130L${117 - reach} ${115 - reach * 0.5}`, 'none', 11) +
    paw(117 - reach, 115 - reach * 0.5) +
    group(
      `translate(${109 - reach} ${115 - reach * 0.5})`,
      pen('M-10 0C-10 -14 11 -14 11 0C11 13 -10 13 -10 0', cream),
    )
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
    case 'snow':
    case 'sleet': {
      pose = winter(scene);
      break;
    }
    case 'rain':
    case 'drizzle': {
      pose = raincoat(scene);
      break;
    }
    default: {
      pose = sittingOut(scene);
    }
  }
  return parkedBike(scene.cold) + pose;
}
const cloudShape =
  'M-55 15C-76 13 -68 -9 -52 -8Q-53 -30 -30 -25C-23 -49 14 -46 18 -26C36 -38 54 -22 50 -9C73 -16 77 16 56 16Q38 24 19 17Q8 26 -12 18Q-25 24 -38 16Z';
function cloud({ kind, tick }) {
  const angry = kind === 'storm';
  const eyes = angry
    ? 'M-18 -17L-5 -10M14 -18L4 -10M-9 3Q-1 -4 8 3'
    : 'M-14 -13q4 6 9 0M4 -13q4 6 9 0M-7 1Q-2 -5 6 1';
  const shadow = pen(
    'M-65 4Q-54 11 -43 2Q-33 16 -15 9Q2 17 17 7Q29 15 41 7Q60 12 67 0Q69 16 55 16Q38 24 19 17Q8 26 -12 18Q-25 24 -38 16Q-61 21 -65 4Z',
    blue,
    0,
  );
  const creases = pen(
    'M-46 -11Q-46 -19 -35 -20M24 -21Q38 -26 43 -14M-34 10l5 -6M-28 11l4 -5M33 10l4 -5',
    'none',
    1.7,
  );
  const bolt = pen(
    tick < 4
      ? 'M-8 16L17 16L-4 48L14 43L-27 100L-12 59L-29 63Z'
      : 'M-10 16L10 16L-3 31L7 29L-18 51L-9 36L-20 38Z',
    yellow,
  );
  return (
    pen(cloudShape, cream) +
    shadow +
    pen(cloudShape, 'none', 2.5) +
    creases +
    pen(eyes, 'none', 3) +
    (angry ? bolt : '')
  );
}
function sun({ kind, tick }) {
  const rays = group(
    `rotate(${tick * 3})`,
    pen(
      'M0 -43L8 -28L21 -37L21 -21L37 -21L28 -8L43 0L28 8L37 21L21 21L21 37L8 28L0 43L-8 28L-21 37L-21 21L-37 21L-28 8L-43 0L-28 -8L-37 -21L-21 -21L-21 -37L-8 -28Z',
      yellow,
    ),
  );
  const glasses =
    pen('M-25 -8Q-15 -12 -2 -8H2Q15 -12 25 -8L22 3Q11 12 3 3L0 -4L-4 4Q-20 12 -23 0Z', ink) +
    pen('M-17 -5l-3 5M11 -5L7 1M16 -5L13 -1', 'none', 2, cream);
  return (
    rays +
    (kind === 'heat' ? glasses : pen('M-10 -7v5M9 -7v5', 'none', 4)) +
    pen('M-10 9Q-3 19 11 8', 'none', 2.6)
  );
}
const orb = (scene) => (scene.night ? moon(scene) : sun(scene));

function horizon({ cold, kind, tick }) {
  const ripple = group(
    `translate(${(tick % 5) * 2} 0)`,
    pen(
      'M20 177Q37 173 55 177Q37 182 20 177M252 188q10 -4 24 0q-13 4 -24 0M73 186q10 -3 27 0q-11 4 -27 0',
      'none',
      1.8,
      blue,
    ),
  );
  if (kind === 'heat') return pen('M15 189h39M121 190h16M273 189h16', 'none', 3);
  if (kind === 'rain' || kind === 'storm' || kind === 'drizzle') return ripple;
  if (cold)
    return pen(
      'M4 194Q19 175 44 187Q56 178 74 192M244 194Q268 174 297 187Q314 168 337 186Q366 175 380 194',
      cream,
    );
  return '';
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
    return disk + group('translate(160 24) scale(.42)', pen(cloudShape, cream, 4));
  }
  const primary = group('translate(70 44) scale(.86)', cloud(scene));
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

function precipitation({ kind, tick, cold, wet }) {
  if (!wet && !cold && kind !== 'storm') return '';
  const mist = kind === 'drizzle';
  const count = mist ? 11 : 32;
  const slant = kind === 'rain' ? 2.5 + (gusts[tick] ?? 0) / 12 : undefined;
  let art = '';
  for (let n = 0; n < count; n++) {
    const { i, step } = fallStep(n, tick, cold);
    const x = 15 + ((i * 73) % 353);
    const y = 9 + step * 9;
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
    const { i, step } = fallStep(n, tick, cold);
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

async function render(kind, { upper = false, sitOut = false, night = false } = {}) {
  const width = upper ? 216 : 336;
  const height = 168;
  const box = upper ? '0 0 216 168' : '0 0 384 192';
  const frames = [];
  const moving = ['clear', 'partly', 'overcast', 'fog'].includes(kind);
  for (let tick = 0; tick < rows * columns; tick++) {
    const pass = passes[tick % passes.length];
    const rides = moving && !sitOut;
    const scene = {
      tick,
      pass,
      kind,
      moving,
      sitOut,
      night,
      wet: kind === 'rain' || kind === 'drizzle',
      cold: kind === 'snow' || kind === 'sleet',
      startled: kind === 'storm' && tick < 4,
      swing: Math.sin((tick * Math.PI) / (rides || upper ? 10 : 5)),
      ...(!rides && eyes[sitOut ? 'sitOut' : kind]),
    };
    let art = upper ? upperSky(scene) : riderScene(scene);
    if (upper && night) art = upperStars(scene) + moonlit(art);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}" width="${width * 3}" height="${height * 3}" shape-rendering="crispEdges" stroke-linejoin="round" stroke-linecap="round">${art}</svg>`;
    const data = await sharp(Buffer.from(svg)).ensureAlpha().raw().toBuffer();
    frames.push({
      input: printFrame(data, pass, width, height),
      raw: { width, height, channels: 4 },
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
    if (['clear', 'partly', 'overcast', 'fog'].includes(kind))
      await render(kind, { sitOut: true, night });
  }
}
