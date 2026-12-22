// The scene's inks and the two helpers every drawing is built from.
export const ink = '#191716';
export const cream = '#ffedc8';
export const pink = '#ff4081';
export const yellow = '#ffc401';
export const green = '#67b346';
export const blue = '#76b6ef';
export const red = '#f15060';

export const pen = (d, fill = 'none', weight = 2.6, stroke = ink) =>
  `<path d="${d}" fill="${fill}" stroke-width="${weight}" stroke="${stroke}"/>`;
export const group = (transform, art) => `<g transform="${transform}">${art}</g>`;
