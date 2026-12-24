// The rainy cat's umbrella, for render-riso-scenes.mjs.
import { cream, pen, pink } from './riso-pen.mjs';

// Four panels, pink and cream by turns, with every seam meeting at the crown.
export const openCanopy =
  pen('M209 9C164 9 130 24 128 55Q151 44 167 55Q171 24 209 9Z', pink) +
  pen('M209 9Q171 24 167 55Q185 42 208 54Q205 30 209 9Z', cream) +
  pen('M209 9Q205 30 208 54Q229 43 249 54Q246 24 209 9Z', pink) +
  pen('M209 9Q246 24 249 54Q265 44 289 54C287 24 254 9 209 9Z', cream) +
  pen('M209 9V3', 'none', 4);
// Blown inside out, the same panels hang from the crown and the ribs poke past the rim.
export const insideOut =
  pen('M209 60C172 59 146 46 140 25Q158 34 174 24Q182 46 209 60Z', pink) +
  pen('M209 60Q182 46 174 24Q192 34 209 25Q206 42 209 60Z', cream) +
  pen('M209 60Q206 42 209 25Q226 34 244 24Q236 46 209 60Z', pink) +
  pen('M209 60Q236 46 244 24Q260 34 278 25C272 46 246 59 209 60Z', cream) +
  pen('M140 25L135 18M174 24L172 16M209 25V17M244 24L246 16M278 25L283 18', 'none', 3);
