// Generated with assets/images/riso/kit.png by scripts/render-riso-kit.mjs.
export const KIT_COLUMNS = 6;
export const KIT_ROWS = 4;
export const KIT_CELLS = {
  Shirt: 0,
  LongSleeveShirt: 1,
  Jacket: 2,
  Gilet: 3,
  BaseLayer: 4,
  CasualShorts: 5,
  Pants: 6,
  BibShorts: 7,
  BibTights: 8,
  Jersey: 9,
  LongSleeveJersey: 10,
  CyclingJacket: 11,
  ArmWarmers: 12,
  KneeWarmers: 13,
  ShoeCovers: 14,
  WoolCap: 15,
  Balaclava: 16,
  Hand: 17,
  CyclingGloves: 18,
  Sunscreen: 19,
  Glasses: 20,
  CyclingGlasses: 21,
  Thermometer: 22,
} as const;

export type KitIconName = keyof typeof KIT_CELLS;
