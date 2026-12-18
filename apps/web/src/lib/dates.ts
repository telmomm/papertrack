/**
 * Date helpers. Two kinds of values exist in the data model:
 * - calendar dates (`2026-01-31`), which have no time zone and must never shift;
 * - UTC instants (`2026-01-31T09:30:00.000Z`), shown in the user's local time.
 */

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;

export function isDateOnly(value: string): boolean {
  return DATE_ONLY.test(value);
}

const dateFormatter = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
const utcDateFormatter = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeZone: 'UTC',
});
const dateTimeFormatter = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
});

/** Format a calendar date or an instant as a date, without time-zone shifts for calendar dates. */
export function formatDate(value: string): string {
  return isDateOnly(value)
    ? utcDateFormatter.format(new Date(`${value}T00:00:00Z`))
    : dateFormatter.format(new Date(value));
}

/** Calendar dates are shown as dates; instants include the local time. */
export function formatDateOrInstant(value: string): string {
  return isDateOnly(value) ? formatDate(value) : dateTimeFormatter.format(new Date(value));
}

/** Today's local calendar date as `YYYY-MM-DD` (for `<input type="date">`). */
export function todayIsoDate(now: Date = new Date()): string {
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

/** Day number of a value in the user's calendar (calendar dates are taken as-is). */
function dayNumber(value: string | Date): number {
  if (typeof value === 'string' && isDateOnly(value)) {
    const [year, month, day] = value.split('-').map(Number) as [number, number, number];
    return Date.UTC(year, month - 1, day) / DAY_MS;
  }
  const date = typeof value === 'string' ? new Date(value) : value;
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY_MS;
}

/** Whole calendar days from `value` until `now` (never negative). */
export function daysSince(value: string, now: Date = new Date()): number {
  return Math.max(0, Math.round(dayNumber(now) - dayNumber(value)));
}

export function formatDays(days: number): string {
  if (days === 0) return 'today';
  if (days === 1) return '1 day';
  return `${days} days`;
}
