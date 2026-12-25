// The cat's face, paws and clothes, shared by every pose in render-riso-scenes.mjs.
import { cream, group, ink, pen, pink } from './riso-pen.mjs';
import { cut, sleeve } from './riso-costumes.mjs';

// What the cat has on for the day (riso-costumes.mjs): nothing special gives {}, and
// every pose falls back to its everyday jersey and scarf.
export const outfit = (scene, motion) =>
  scene.wear?.({
    tick: scene.tick,
    night: scene.night,
    pose: scene.pose,
    curl: 0,
    wave: 0,
    ...motion,
  }) ?? {};
// A garment with its pattern cut to its own shape.
export const dressed = (d, fill, pattern) => (pattern ? cut(d, fill, pattern) : pen(d, fill));
// Sleeves for a pair of arms, or the bare arms as they are.
export const armed = (worn, bare, ...arms) => {
  if (!worn.sleeve) return bare;
  const pair = arms.map((arm) => sleeve(arm, worn.sleeve, worn.cuff));
  return pair.map(({ under }) => under).join('') + pair.map(({ over }) => over).join('');
};

// Five passes over the same pose, so the ear tips and cheeks keep moving.
const heads = [
  'M121 49Q128 35 139 28L149 5Q151 0 161 20L178 20Q187 1 190 4L196 25C208 40 227 56 209 65C188 83 120 66 121 49Z',
  'M123 48Q123 41 141 26L147 7Q149 0 162 21L177 19Q189 0 191 6L195 28C211 42 225 55 207 67C182 81 119 66 123 48Z',
  'M120 50Q127 38 138 28L151 6Q153 3 160 19L180 21Q188 3 189 4L197 26C214 45 223 54 210 64C186 84 122 65 120 50Z',
  'M122 47Q132 34 141 27L148 4Q150 0 163 21L177 20Q188 2 191 5L195 24C208 41 228 58 208 66C186 80 118 69 122 47Z',
  'M121 51Q125 40 139 26L150 6Q151 2 160 21L178 19Q186 1 189 6L198 28C215 45 225 54 209 65C190 82 120 67 121 51Z',
];

export function face({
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

// The parked poses act once through their 20 drawings, but the app rests on ten of
// them for a while in between (`restFrom` in riso-scene-art.tsx), so those have to
// loop on their own (five, for paws on hips): hold the pose, no blink, and weather that repeats every ten.
// They also share a ground line at y=190. Anchor the head at
// the base of the ears so a tilt does not pull the face off the collar.
export function head(scene, x, y, tilt, scale = 1) {
  return group(
    `translate(${x} ${y}) rotate(${tilt}) scale(${scale}) translate(-166 -39)`,
    face(scene) + (scene.hat ?? outfit(scene).hat ?? ''),
  );
}
export function paw(x, y) {
  return group(`translate(${x} ${y})`, pen('M-9 0C-9 -12 9 -12 9 0C10 10 -9 11 -9 0Z', cream));
}
export function shoe(x, y, tilt = 0) {
  return group(
    `translate(${x} ${y}) rotate(${tilt})`,
    pen('M-8 -14Q-14 -12 -11 0Q-4 2 17 0C24 -1 20 -15 6 -14Z', cream),
  );
}
