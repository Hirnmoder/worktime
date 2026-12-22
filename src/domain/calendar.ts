/**
 * Calendar helpers on plain dates. All Date objects here are UTC midnight,
 * so results never depend on the user's time zone or DST.
 */

export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6; // 0 = Sunday … 6 = Saturday (JS convention)

export const MS_PER_DAY = 86_400_000;

export function utcDate(year: number, month: number, day: number): Date {
  return new Date(Date.UTC(year, month - 1, day));
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * MS_PER_DAY);
}

export function weekday(date: Date): Weekday {
  return date.getUTCDay() as Weekday;
}

export function isoDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function daysInYear(year: number): number {
  return isLeapYear(year) ? 366 : 365;
}

/** Easter Sunday (Gregorian), anonymous computus (Meeus/Jones/Butcher). */
export function easterSunday(year: number): Date {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return utcDate(year, month, day);
}

/** The n-th (1-based) given weekday of a month; n = -1 for the last one. */
export function nthWeekdayOfMonth(year: number, month: number, wd: Weekday, n: number): Date {
  if (n > 0) {
    const first = utcDate(year, month, 1);
    const offset = (wd - weekday(first) + 7) % 7;
    return addDays(first, offset + (n - 1) * 7);
  }
  const last = utcDate(year, month + 1, 0);
  const offset = (weekday(last) - wd + 7) % 7;
  return addDays(last, -offset);
}

/**
 * Work weekdays for a given number of work days per week, starting Monday:
 * 5 → Mon–Fri, 4 → Mon–Thu, 6 → Mon–Sat, 7 → every day.
 */
export function workWeekdays(daysPerWeek: number): Set<Weekday> {
  const n = Math.min(7, Math.max(0, Math.round(daysPerWeek)));
  const days = new Set<Weekday>();
  for (let i = 0; i < n; i++) days.add(((i + 1) % 7) as Weekday);
  return days;
}

/** Number of days in `year` that fall on one of the given weekdays. */
export function countWeekdaysInYear(year: number, weekdays: Set<Weekday>): number {
  let count = 0;
  const total = daysInYear(year);
  const start = utcDate(year, 1, 1);
  for (let i = 0; i < total; i++) {
    if (weekdays.has(weekday(addDays(start, i)))) count++;
  }
  return count;
}

/** A date (YYYY-MM-DD) as a position on the year axis: 2026-07-02 → ≈ 2026.5. */
export function yearPosition(isoDate: string): number {
  const date = new Date(`${isoDate}T00:00:00Z`);
  const year = date.getUTCFullYear();
  const jan1 = Date.parse(`${isoDate.slice(0, 4)}-01-01T00:00:00Z`);
  return year + (date.getTime() - jan1) / MS_PER_DAY / daysInYear(year);
}

/** Calendar date reached after `fraction` (0…1) of the year, counted from Jan 1. */
export function dateAtYearFraction(year: number, fraction: number): Date {
  const clamped = Math.min(1, Math.max(0, fraction));
  const dayIndex = Math.min(daysInYear(year) - 1, Math.floor(clamped * daysInYear(year)));
  return addDays(utcDate(year, 1, 1), dayIndex);
}
