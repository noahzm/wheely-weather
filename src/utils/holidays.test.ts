import { describe, expect, it } from 'vitest';

import { holidayOn, isHoliday } from './holidays';

describe('holidayOn', () => {
  it("dresses the cat for New Year's Day from midnight to midnight, every year", () => {
    expect(holidayOn(new Date(2027, 0, 1, 0, 0))).toBe('newyear');
    expect(holidayOn(new Date(2027, 0, 1, 23, 59))).toBe('newyear');
    expect(holidayOn(new Date(2031, 0, 1, 12))).toBe('newyear');
  });

  it.each([
    [2, 14, 'valentine'],
    [6, 3, 'bike'],
    [8, 8, 'cat'],
    [10, 31, 'halloween'],
    [12, 24, 'christmas'],
    [12, 25, 'christmas'],
    [12, 23, null],
    [12, 26, null],
    [11, 1, null],
  ])('on %i/%i it is %s', (month, day, holiday) => {
    expect(holidayOn(new Date(2027, month - 1, day, 12))).toBe(holiday);
  });

  it('leaves the days around it alone', () => {
    expect(holidayOn(new Date(2026, 11, 31, 23, 59))).toBeNull();
    expect(holidayOn(new Date(2027, 0, 2))).toBeNull();
    // Same digits run together: November 1, not January 11 or 1.
    expect(holidayOn(new Date(2027, 10, 1))).toBeNull();
    expect(holidayOn(new Date(2027, 0, 11))).toBeNull();
  });
});

describe('isHoliday', () => {
  it('accepts only a holiday with a costume', () => {
    expect(isHoliday('newyear')).toBe(true);
    expect(isHoliday('1-1')).toBe(false);
    expect(isHoliday('')).toBe(false);
  });
});
