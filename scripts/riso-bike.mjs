// The bicycle in render-riso-scenes.mjs, ridden or parked.
import { cream, green, group, ink, pen } from './riso-pen.mjs';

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

export function bicycle(angle, crankAngle) {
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

export function parkedBike(cold, jolt = 0, extras = '') {
  const cap = cold ? pen('M62 99Q77 90 95 99M165 98Q176 88 190 93', 'none', 7, cream) : '';
  return group(
    `rotate(${jolt} 303 189) translate(187 47) scale(.8)`,
    bicycle(0, 45) + pen('M64 103H92M78 104V115M112 151L124 163H130', 'none', 5) + extras + cap,
  );
}
