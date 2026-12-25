// The cat out in the weather, one pose for each kind, for render-riso-scenes.mjs.
import { armed, dressed, head, outfit, paw, shoe } from './riso-cat.mjs';
import { breath, drip, shiver } from './riso-chill.mjs';
import { blue, cream, group, pen, pink, yellow } from './riso-pen.mjs';
import { beanie, build, snowball, snowcat } from './riso-snowcat.mjs';
import { gust, umbrella } from './riso-umbrella.mjs';

// Wrestling an umbrella in the wind. Each part follows the one before it (see
// `gust` in riso-umbrella.mjs), and the feet stay planted throughout.
export function windblown(scene) {
  const { tip, squash, flipped, hand, body, face: nod, whip, bob } = gust(scene.tick);
  const [hx, hy] = hand;
  const w = outfit(scene);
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
  const cape = dressed(
    `M163 ${109 + bob}Q142 ${106 + bob} 116 ${153 - body}Q150 168 191 155L190 ${114 + bob}Z`,
    w.coat ?? yellow,
    w.front &&
      group(`translate(178 ${108 + bob}) rotate(${22 + body * 0.5}) translate(-168 -104)`, w.front),
  );
  const sleeves =
    armed(
      w,
      pen(
        `M175 ${123 + bob}L${201 + hx * 0.6} ${144 + hy * 0.6}L${212 + hx} ${132 + hy}M155 ${123 + bob}Q165 152 ${201 + hx} ${122 + hy}`,
        'none',
        13,
      ),
      [
        [175, 123 + bob],
        [204 + hx * 0.6, 152 + hy * 0.6],
        [210 + hx, 134 + hy],
      ],
      [
        [155, 123 + bob],
        [165, 152],
        [201 + hx, 122 + hy],
      ],
    ) +
    paw(209 + hx, 135 + hy) +
    paw(202 + hx, 120 + hy);
  const scarf = w.neck
    ? group(
        `translate(${168 - nod * 0.2} ${108 + bob + nod * 0.2}) rotate(${10 - nod * 0.4}) translate(-172 -108)`,
        w.neck,
      )
    : pen(
        `M181 109Q160 131 139 112Q113 ${104 - whip} 90 ${115 - whip * 1.3}L99 ${105 - whip * 1.3}L96 ${97 - whip * 1.3}Q130 92 181 109Z`,
        w.scarf ?? pink,
      );
  return (
    tail +
    boots +
    group(
      `translate(178 ${108 + bob}) rotate(${22 + body * 0.5}) translate(-168 -104)`,
      w.back ?? '',
    ) +
    cape +
    scarf +
    head(scene, 154 - nod * 0.42, 90 + bob + nod * 0.4, 5 - nod, 0.84) +
    group(`translate(${hx} ${hy})`, umbrella({ tip, squash, flipped })) +
    sleeves
  );
}

// Testing the drizzle with one paw, eyes on the drop until it lands (see `drip`
// in riso-chill.mjs). The feet stay put while the rest of the cat jumps.
export function drizzled(scene) {
  const { drop, splash, look, nod, paw: jerk, hop, tail, startled, squeezed } = drip(scene.tick);
  const w = outfit(scene);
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
    (w.back ?? '') +
    pen('M155 145L154 182M179 145L185 184', 'none', 13) +
    shoe(154, 189) +
    shoe(185, 189) +
    dressed(`M140 158Q142 ${87 + hop} 184 ${106 + hop}L196 158Z`, w.coat ?? yellow, w.front) +
    armed(w, pen(`M155 ${115 + hop}Q129 140 146 152`, 'none', 10), [
      [155, 115 + hop],
      [129, 140],
      [146, 151],
    ]) +
    paw(146, 151) +
    group(
      `translate(0 ${hop}) rotate(${jerk} 184 126)`,
      armed(w, pen('M182 125Q210 145 237 115', 'none', 10), [
        [182, 123],
        [210, 143],
        [236, 116],
      ]) + paw(239, 115),
    ) +
    group(
      `translate(0 ${hop})`,
      w.neck ?? pen('M141 105Q176 134 192 112L182 101Z', w.scarf ?? pink),
    ) +
    head({ ...scene, look, startled, squeezed }, 176 + nod * 0.4, 80 + hop, 13 + nod, 0.94) +
    water
  );
}

export function thunder(scene) {
  const { tick } = scene;
  // Crouch, spring, hang for two drawings, then land heels first.
  const spring = [26, 34, 34, 24, 10, -5, -6, -2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, -4, -8][tick];
  const up = spring > 0;
  const w = outfit(scene);
  // A little lower in a hat, to keep it in the picture.
  const jump = up && w.hat ? spring * 0.8 : spring;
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
    ? armed(
        w,
        pen('M148 112L118 79M184 115L222 82', 'none', 10),
        [
          [148, 112],
          [133, 96],
          [118, 79],
        ],
        [
          [184, 115],
          [203, 99],
          [222, 82],
        ],
      ) +
      paw(117, 77) +
      paw(222, 80)
    : armed(
        w,
        pen('M152 114L132 134L172 118M189 118L206 137L181 129', 'none', 10),
        [
          [189, 118],
          [213, 138],
          [181, 129],
        ],
        [
          [152, 114],
          [120, 140],
          [172, 118],
        ],
      ) +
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
        group('translate(1 -7)', w.back ?? '') +
        feet +
        dressed(
          'M139 149Q136 92 173 98Q197 100 201 148Q176 158 139 149Z',
          w.coat ?? yellow,
          w.front && group('translate(1 -7)', w.front),
        ) +
        (w.neck
          ? group('translate(0 -8)', w.neck)
          : pen('M140 99Q147 119 192 107L193 96Z', w.scarf ?? pink)) +
        arms +
        head(scene, 168, 79, up ? -18 : -7),
    )
  );
}

export function exhausted(scene) {
  const { tick } = scene;
  const droop = [0, 1, 2, 4, 4, 5, 4, 3, 2, 0][tick % 10];
  const w = outfit(scene);
  const reclined = (art = '') => group('translate(214 134) rotate(46) translate(-168 -108)', art);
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
    reclined(w.back) +
    dressed(
      'M145 183Q164 132 216 128Q241 150 216 184Z',
      w.coat ?? pink,
      w.front && reclined(w.front),
    ) +
    armed(w, pen('M209 157Q191 190 154 178', 'none', 10), [
      [209, 157],
      [191, 190],
      [156, 178],
    ]) +
    paw(151, 177) +
    fan +
    armed(w, pen('M203 146L174 146', 'none', 10), [
      [205, 147],
      [190, 149],
      [174, 147],
    ]) +
    paw(173, 147) +
    reclined(w.neck) +
    head(scene, 229, 104 + droop, -19 + droop, 1.04) +
    sweat
  );
}

// Arms folded against the sleet, with snow settling on its head (see `shiver` in
// riso-chill.mjs).
export function fedUp(scene) {
  const { x, tilt, sag, rub, tail, look = [0, 0], breath: puff, shut } = shiver(scene.tick);
  const w = outfit(scene);
  const lids = shut ? [scene.tick] : scene.blinks;
  const haze = (puff == null ? [] : breath(puff))
    .map(({ x: cx, y: cy, r }) => pen(`M${cx} ${cy}h.1`, 'none', r * 2, cream))
    .join('');
  return (
    haze +
    pen(`M154 150Q118 176 112 ${152 - tail}Q110 ${138 - tail} 121 ${140 - tail}`, 'none', 10) +
    (w.back ?? '') +
    pen(`M${156 + x * 0.4} 145L157 182M${178 + x * 0.4} 145L183 184`, 'none', 13) +
    shoe(156, 189) +
    shoe(183, 189) +
    group(
      `translate(${x} 0)`,
      dressed(`M139 160Q139 ${90 + sag} 182 ${106 + sag}L197 160Z`, w.coat ?? yellow, w.front) +
        group(
          `translate(0 ${sag})`,
          armed(w, pen(`M150 116Q124 136 148 143L${183 + rub * 0.5} ${134 + rub}`, 'none', 10), [
            [150, 116],
            [124, 136],
            [148, 143],
            [183 + rub * 0.5, 134 + rub],
          ]) +
            armed(w, pen(`M187 116Q214 134 190 146L${157 - rub * 0.5} 141`, 'none', 10), [
              [187, 116],
              [214, 134],
              [190, 146],
              [157 - rub * 0.5, 141],
            ]) +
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
              w.hat && !w.keepBeanie
                ? ''
                : pen('M155 23Q157 11 166 13Q173 6 180 14Q187 15 185 25Q170 20 155 23Z', cream),
            ) +
            pen('M138 101Q172 122 211 107L207 124Q176 142 139 121Z', w.scarf ?? pink) +
            (w.scarfArt ?? '') +
            pen(
              `M143 116L${116 - x} ${121 + x}L${121 - x} 128L${115 - x} ${135 + x}L146 127`,
              w.scarf ?? pink,
            ),
        ),
    ) +
    (scene.tick < 5 ? pen('M121 96q-5 4 0 8t0 8M224 110q5 4 0 8t0 8', 'none', 2.4, cream) : '')
  );
}

// Turned left to build the snow cat (see `build` in riso-snowcat.mjs). The feet stay
// put; the arms hang from the shoulders, so they stretch as the cat leans.
export function sculpting(scene) {
  const { tick } = scene;
  const { lean, hand, other, ball, squash, tail, look, happy } = build(tick);
  const w = outfit(scene);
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
    const elbow = [(sx + x) / 2 + 4, (sy + y) / 2 + drop];
    return armed(w, pen(`M${sx} ${sy}Q${elbow.join(' ')} ${x} ${y}`, 'none', 11), [
      [sx, sy],
      elbow,
      [x, y],
    ]);
  };
  // A holiday hat takes the beanie's place, unless it isn't one (a rose in the teeth).
  const knit = beanie(-lean * 0.12 + tail * 0.25);
  const hat = w.keepBeanie ? w.hat + knit : (w.hat ?? knit);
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
    group(
      `rotate(${-lean} 181 151)`,
      (w.snowBack ?? '') +
        dressed('M146 158Q123 98 173 105Q199 111 207 154Z', w.coat ?? yellow, w.snow),
    ) +
    arm([166, 126], hand) +
    group(
      `rotate(${-lean} 181 151)`,
      (w.snowNeck ??
        pen('M143 106Q186 127 217 103L208 119L216 124Q158 132 143 119Z', w.scarf ?? pink)) +
        group(
          'translate(330 0) scale(-1 1)',
          head({ ...scene, look, happy, hat }, 169, 79, 8 + tail * 0.4, 0.9),
        ),
    ) +
    paw(...hand)
  );
}
