/**
 * Hour label for chart axis ticks, accessible descriptions, and tooltips:
 * "12 AM", "3 PM".
 */
export function fullHourLabel(h: number): string {
  const hour = h % 24;
  if (hour === 0) return '12 AM';
  if (hour === 12) return '12 PM';
  if (hour < 12) return `${hour} AM`;
  return `${hour - 12} PM`;
}

/**
 * Formats a `[startHour, endHour)` span: "9 AM–12 PM", or "12 AM–midnight"
 * when a 24-hour night-riding day runs from 0 to 24.
 */
export function formatHourSpan(startHour: number, endHour: number): string {
  if (startHour === 0 && endHour === 24) return '12 AM–midnight';
  return `${fullHourLabel(startHour)}–${fullHourLabel(endHour)}`;
}

/**
 * The same span with AM or PM said once when both ends share it: "12–3 PM",
 * for the small widget, where the full form breaks across lines.
 */
export function formatCompactHourSpan(startHour: number, endHour: number): string {
  const span = formatHourSpan(startHour, endHour);
  const [start, end] = span.split('–');
  const suffix = start?.slice(-3);
  if (!start || !end || !suffix || !end.endsWith(suffix)) return span;
  return `${start.slice(0, -3)}–${end}`;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const FULL_WEEKDAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAY_MS = 86_400_000;

/**
 * A forecast day in full: "Today", "Tomorrow", "Saturday", and "Next Tuesday"
 * for the day a week out, which shares today's name.
 */
export function fullDayName(date: Date | string, daysFromToday: number): string {
  if (daysFromToday === 0) return 'Today';
  if (daysFromToday === 1) return 'Tomorrow';
  const weekday = FULL_WEEKDAYS[new Date(date).getDay()] ?? '';
  return daysFromToday >= 7 ? `Next ${weekday}` : weekday;
}

/** The UTC offset written into an ISO time ("…-05:00"), or null for "Z" or none. */
function isoOffsetSeconds(iso: string): number | null {
  const match = /([+-])(\d{2}):?(\d{2})$/.exec(iso);
  if (!match) return null;
  const seconds = Number(match[2]) * 3600 + Number(match[3]) * 60;
  return match[1] === '-' ? -seconds : seconds;
}

/**
 * When an alert ends, on the forecast place's own clock: "today, 6:09 PM",
 * "tomorrow, 9 AM", "Wed, 6 PM", or "Dec 30, 6 PM" a week or more out. Without
 * the place's offset it reads the alert's own, then the device's.
 */
export function formatAlertExpiry(
  iso: string,
  utcOffsetSeconds: number | undefined,
  now: Date = new Date(),
): string | null {
  const expires = new Date(iso);
  if (Number.isNaN(expires.getTime())) return null;
  const offsetMs =
    (utcOffsetSeconds ?? isoOffsetSeconds(iso) ?? -expires.getTimezoneOffset() * 60) * 1000;
  // Shifted so the UTC getters read the place's wall clock.
  const local = new Date(expires.getTime() + offsetMs);
  const days =
    Math.floor(local.getTime() / DAY_MS) - Math.floor((now.getTime() + offsetMs) / DAY_MS);
  let day = `${MONTHS[local.getUTCMonth()]} ${local.getUTCDate()}`;
  if (days === 0) day = 'today';
  else if (days === 1) day = 'tomorrow';
  else if (days > 1 && days < 7) day = WEEKDAYS[local.getUTCDay()] ?? day;
  const minutes = local.getUTCMinutes();
  const [hour, suffix] = fullHourLabel(local.getUTCHours()).split(' ');
  const time = minutes === 0 ? hour : `${hour}:${String(minutes).padStart(2, '0')}`;
  return `${day}, ${time} ${suffix}`;
}

/**
 * Age label for the forecast snapshot's fetch time: "Updated just now",
 * "Updated 5 min ago", then an absolute "Updated 3:42 PM" past the hour so a
 * very stale snapshot never reads fresher than it is. Computed at render time
 * (no ticking timer), so the absolute fallback keeps a long-open screen honest.
 */
export function formatUpdatedAgo(lastUpdated: Date, now: Date = new Date()): string {
  const mins = Math.max(0, Math.round((now.getTime() - lastUpdated.getTime()) / 60_000));
  if (mins < 1) return 'Updated just now';
  if (mins === 1) return 'Updated 1 min ago';
  if (mins < 60) return `Updated ${mins} min ago`;
  const h = lastUpdated.getHours() % 12 || 12;
  const suffix = lastUpdated.getHours() < 12 ? 'AM' : 'PM';
  const m = String(lastUpdated.getMinutes()).padStart(2, '0');
  return `Updated ${h}:${m} ${suffix}`;
}
