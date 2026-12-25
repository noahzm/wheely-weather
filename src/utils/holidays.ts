/** The days the cat dresses up for. Its costumes are drawn in scripts/riso-costumes.mjs. */
export type Holiday = 'newyear';

// By month and day. The cat keeps its everyday jersey on the rest.
const HOLIDAYS: Readonly<Partial<Record<string, Holiday>>> = { '1-1': 'newyear' };

/** The holiday on a date, by the phone's own clock. */
export function holidayOn(date: Date): Holiday | null {
  return HOLIDAYS[`${date.getMonth() + 1}-${date.getDate()}`] ?? null;
}

/** Whether a `holiday` link parameter names one, to try a costume on any day. */
export function isHoliday(value: unknown): value is Holiday {
  return Object.values(HOLIDAYS).includes(value as Holiday);
}
