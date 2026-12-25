/** The days the cat dresses up for. Its costumes are drawn in scripts/riso-costumes.mjs. */
export type Holiday = 'newyear' | 'valentine' | 'bike' | 'cat' | 'halloween' | 'christmas';

// By month and day. The cat keeps its everyday jersey on the rest.
const HOLIDAYS: Readonly<Partial<Record<string, Holiday>>> = {
  '1-1': 'newyear',
  '2-14': 'valentine',
  // World Bicycle Day and International Cat Day.
  '6-3': 'bike',
  '8-8': 'cat',
  '10-31': 'halloween',
  '12-24': 'christmas',
  '12-25': 'christmas',
};

/** The holiday on a date, by the phone's own clock. */
export function holidayOn(date: Date): Holiday | null {
  return HOLIDAYS[`${date.getMonth() + 1}-${date.getDate()}`] ?? null;
}

/** Whether a `holiday` link parameter names one, to try a costume on any day. */
export function isHoliday(value: unknown): value is Holiday {
  return Object.values(HOLIDAYS).includes(value as Holiday);
}
