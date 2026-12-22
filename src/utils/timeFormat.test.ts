import { describe, it, expect } from 'vitest';
import {
  formatAlertExpiry,
  formatCompactHourSpan,
  formatHourSpan,
  formatUpdatedAgo,
  fullDayName,
  fullHourLabel,
} from './timeFormat';

describe('fullHourLabel', () => {
  it('formats midnight as 12 AM', () => {
    expect(fullHourLabel(0)).toBe('12 AM');
    expect(fullHourLabel(24)).toBe('12 AM');
  });
  it('formats noon as 12 PM', () => {
    expect(fullHourLabel(12)).toBe('12 PM');
  });
  it('formats AM hours with space', () => {
    expect(fullHourLabel(7)).toBe('7 AM');
  });
  it('formats PM hours with space', () => {
    expect(fullHourLabel(15)).toBe('3 PM');
    expect(fullHourLabel(23)).toBe('11 PM');
  });
});

describe('formatHourSpan', () => {
  it('joins normal start and end hours with an en dash', () => {
    expect(formatHourSpan(9, 12)).toBe('9 AM–12 PM');
    expect(formatHourSpan(21, 24)).toBe('9 PM–12 AM');
  });

  it('names a full 0–24 span as 12 AM–midnight rather than 12 AM–12 AM', () => {
    expect(formatHourSpan(0, 24)).toBe('12 AM–midnight');
  });
});

describe('formatUpdatedAgo', () => {
  const NOW = new Date('2024-06-01T15:04:30');
  const ago = (ms: number) => new Date(NOW.getTime() - ms);

  it('reads "just now" under a minute, including slight clock skew', () => {
    expect(formatUpdatedAgo(ago(20_000), NOW)).toBe('Updated just now');
    // A future lastUpdated (device clock ahead) clamps instead of going negative.
    expect(formatUpdatedAgo(ago(-30_000), NOW)).toBe('Updated just now');
  });

  it('uses singular for exactly one minute', () => {
    expect(formatUpdatedAgo(ago(60_000), NOW)).toBe('Updated 1 min ago');
  });

  it('reads minutes up to the hour boundary', () => {
    expect(formatUpdatedAgo(ago(25 * 60_000), NOW)).toBe('Updated 25 min ago');
    expect(formatUpdatedAgo(ago(59 * 60_000), NOW)).toBe('Updated 59 min ago');
  });

  it('falls back to the absolute fetch time past an hour', () => {
    expect(formatUpdatedAgo(ago(61 * 60_000), NOW)).toBe('Updated 2:03 PM');
    expect(formatUpdatedAgo(ago(12 * 3_600_000), NOW)).toBe('Updated 3:04 AM');
    const noon = new Date('2024-06-01T12:15:00');
    const midnight = new Date('2024-06-01T00:15:00');
    expect(formatUpdatedAgo(noon, NOW)).toBe('Updated 12:15 PM');
    expect(formatUpdatedAgo(midnight, NOW)).toBe('Updated 12:15 AM');
  });
});

describe('formatCompactHourSpan', () => {
  it('says AM or PM once when both ends share it', () => {
    expect(formatCompactHourSpan(12, 15)).toBe('12–3 PM');
    expect(formatCompactHourSpan(7, 10)).toBe('7–10 AM');
    expect(formatCompactHourSpan(9, 12)).toBe('9 AM–12 PM');
    expect(formatCompactHourSpan(0, 24)).toBe('12 AM–midnight');
  });
});

describe('formatAlertExpiry', () => {
  // 1 PM on Monday, Dec 21 in New York.
  const now = new Date('2026-12-21T18:00:00Z');
  const newYork = -5 * 3600;

  it('names the day on the place’s own clock', () => {
    expect(formatAlertExpiry('2026-12-21T23:09:00Z', newYork, now)).toBe('today, 6:09 PM');
    expect(formatAlertExpiry('2026-12-22T14:00:00Z', newYork, now)).toBe('tomorrow, 9 AM');
    expect(formatAlertExpiry('2026-12-23T23:00:00Z', newYork, now)).toBe('Wed, 6 PM');
    expect(formatAlertExpiry('2026-12-30T23:00:00Z', newYork, now)).toBe('Dec 30, 6 PM');
    // Already tomorrow in Sydney.
    expect(formatAlertExpiry('2026-12-22T01:00:00Z', 11 * 3600, now)).toBe('today, 12 PM');
  });

  it('falls back to the time’s own offset, and drops unreadable times', () => {
    expect(formatAlertExpiry('2026-12-21T18:09:00-05:00', undefined, now)).toBe('today, 6:09 PM');
    expect(formatAlertExpiry('2026-12-22T09:30:00+05:30', undefined, now)).toBe(
      'tomorrow, 9:30 AM',
    );
    expect(formatAlertExpiry('2026-12-21T23:09:00Z', undefined, now)).toMatch(/, \d+:09 [AP]M$/);
    expect(formatAlertExpiry('soon', newYork, now)).toBeNull();
  });
});

describe('fullDayName', () => {
  it('names near days by distance and the rest by weekday', () => {
    const wednesday = (offset: number) => new Date(2026, 8, 23 + offset, 12);
    expect(fullDayName(wednesday(0), 0)).toBe('Today');
    expect(fullDayName(wednesday(1), 1)).toBe('Tomorrow');
    expect(fullDayName(wednesday(3), 3)).toBe('Saturday');
    expect(fullDayName(wednesday(7), 7)).toBe('Next Wednesday');
  });
});
