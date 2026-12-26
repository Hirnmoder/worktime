import type { Weekday } from "./calendar";

/**
 * A work week: hours per weekday, indexed like Date.getDay() (0 = Sunday …
 * 6 = Saturday). `null` is a day off; 0 is a work day with zero hours (valid,
 * e.g. while dragging the hours down), so the weekday pattern is never lost.
 */
export type WeekHours = readonly (number | null)[];

/** Weekday order for display and for adding/removing days: Monday first. */
export const WEEK_ORDER: readonly Weekday[] = [1, 2, 3, 4, 5, 6, 0];

export const MAX_DAY_HOURS = 24;
const DEFAULT_DAY_HOURS = 8;

/** The first `days` weekdays (from Monday) with `hours` each. */
export function standardWeek(days: number, hours: number): (number | null)[] {
  const n = Math.max(0, Math.min(7, Math.round(days)));
  const week: (number | null)[] = [null, null, null, null, null, null, null];
  for (const wd of WEEK_ORDER.slice(0, n)) week[wd] = hours;
  return week;
}

export function hoursOn(week: WeekHours, wd: Weekday): number {
  return week[wd] ?? 0;
}

export function workdaysOf(week: WeekHours): Set<Weekday> {
  return new Set(WEEK_ORDER.filter((wd) => week[wd] !== null));
}

export function weeklyHours(week: WeekHours): number {
  return week.reduce<number>((sum, h) => sum + (h ?? 0), 0);
}

/** Average hours of a work day (0 if there are no work days). */
export function averageDayHours(week: WeekHours): number {
  const days = workdaysOf(week).size;
  return days > 0 ? weeklyHours(week) / days : 0;
}

const round = (h: number) => Math.round(h * 1e4) / 1e4;
const clampDay = (h: number) => round(Math.min(MAX_DAY_HOURS, Math.max(0, h)));

/**
 * Changes the week so it totals `total` hours: work days are scaled
 * proportionally, or set evenly if they currently have no hours at all.
 */
export function withWeeklyHours(week: WeekHours, total: number): (number | null)[] {
  const current = weeklyHours(week);
  const days = workdaysOf(week).size;
  if (days === 0) return [...week];
  if (current <= 0) return week.map((h) => (h === null ? null : clampDay(total / days)));
  // Hours that do not fit into a long day go to the others.
  let next = [...week];
  for (let i = 0; i < days; i++) {
    const missing = total - weeklyHours(next);
    if (Math.abs(missing) < 1e-3 * days && i > 0) break;
    const open = missing > 0 ? next.filter((h) => h !== null && h < MAX_DAY_HOURS) : next;
    const sum = weeklyHours(open);
    if (sum <= 0) break;
    next = next.map((h) =>
      h === null || !open.includes(h) ? h : clampDay(h + (h * missing) / sum),
    );
  }
  return next;
}

/**
 * Changes the number of work days: adds the next free weekday (Monday → Sunday)
 * with the current average hours, or removes the last work day in that order.
 * For a standard Monday-based week this is exactly "first N weekdays".
 */
export function setDayCount(week: WeekHours, count: number): (number | null)[] {
  const next = [...week];
  const target = Math.max(1, Math.min(7, Math.round(count)));
  const hours = workdaysOf(week).size > 0 ? averageDayHours(week) : DEFAULT_DAY_HOURS;
  while (workdaysOf(next).size < target) {
    const free = WEEK_ORDER.find((wd) => next[wd] === null);
    if (free === undefined) break;
    next[free] = round(hours);
  }
  while (workdaysOf(next).size > target) {
    const last = WEEK_ORDER.toReversed().find((wd) => next[wd] !== null);
    if (last === undefined) break;
    next[last] = null;
  }
  return next;
}

/** True for "first N weekdays from Monday, all with the same hours". */
export function isStandardWeek(week: WeekHours): boolean {
  const days = WEEK_ORDER.filter((wd) => week[wd] !== null);
  return (
    days.length > 0 &&
    days.every((wd, i) => wd === WEEK_ORDER[i]) &&
    days.every((wd) => Math.abs(hoursOn(week, wd) - hoursOn(week, days[0])) < 1e-9)
  );
}
