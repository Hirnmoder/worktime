import { addDays, countWeekdaysInYear, daysInYear, utcDate, weekday } from "./calendar";
import { holidaysFor, type Holiday } from "./holidays";
import {
  SLICE_GROUPS,
  type AppState,
  type Frequency,
  type SliceGroup,
  type Timeframe,
} from "./model";
import { averageDayHours, hoursOn, weeklyHours, workdaysOf } from "./workweek";

export { SLICE_GROUPS, type SliceGroup };

/* ------------------------------------------------------------------ time */

export interface Linkable {
  /** Value calculated from the other inputs. */
  computed: number;
  /** Effective value: the manual override if unlinked, else `computed`. */
  value: number;
  linked: boolean;
}

export interface TimeFigures {
  daysInYear: number;
  /** Hours per weekday (0 = Sunday … 6 = Saturday), null = day off. */
  weekHours: readonly (number | null)[];
  /** Average hours of a work day. */
  hoursPerDay: number;
  daysPerWeek: number;
  hoursPerWeek: number;
  vacationDays: number;
  weekendDays: Linkable;
  publicHolidays: Linkable;
  /** All holidays of the region (empty for OTHER), flagged if they fall on a work day. */
  holidays: (Holiday & { onWorkday: boolean })[];
  workDaysPerYear: Linkable;
  workHoursPerYear: number;
}

function linkable(computed: number, override: number | null): Linkable {
  return { computed, value: override ?? computed, linked: override === null };
}

export function computeTime(state: AppState): TimeFigures {
  const { year } = state.settings;
  const t = state.time;
  const total = daysInYear(year);
  const workdays = workdaysOf(t.weekHours);
  const hoursPerDay = averageDayHours(t.weekHours);

  const weekendDays = linkable(
    total - countWeekdaysInYear(year, workdays),
    t.overrides.weekendDays,
  );

  const holidays =
    t.region === "OTHER"
      ? []
      : holidaysFor(t.region, year).map((h) => ({
          ...h,
          onWorkday: workdays.has(weekday(h.date)),
        }));
  const publicHolidays =
    t.region === "OTHER"
      ? linkable(t.manualHolidays, null)
      : linkable(holidays.filter((h) => h.onWorkday).length, t.overrides.publicHolidays);

  const workDaysPerYear = linkable(
    Math.max(0, total - weekendDays.value - publicHolidays.value - t.vacationDays),
    t.overrides.workDaysPerYear,
  );

  // Exact hours: every calendar day contributes its weekday's hours, minus holidays,
  // minus vacation (at the average day length). Unlinked overrides make the day counts
  // manual, so the yearly hours then follow "work days × average day".
  const anyOverride =
    !weekendDays.linked ||
    !publicHolidays.linked ||
    !workDaysPerYear.linked ||
    t.region === "OTHER";
  let workHoursPerYear = workDaysPerYear.value * hoursPerDay;
  if (!anyOverride) {
    let calendarHours = 0;
    const jan1 = utcDate(year, 1, 1);
    for (let i = 0; i < total; i++)
      calendarHours += hoursOn(t.weekHours, weekday(addDays(jan1, i)));
    const holidayHours = holidays
      .filter((h) => h.onWorkday)
      .reduce((sum, h) => sum + hoursOn(t.weekHours, weekday(h.date)), 0);
    workHoursPerYear = Math.max(0, calendarHours - holidayHours - t.vacationDays * hoursPerDay);
  }

  return {
    daysInYear: total,
    weekHours: t.weekHours,
    hoursPerDay,
    daysPerWeek: workdays.size,
    hoursPerWeek: weeklyHours(t.weekHours),
    vacationDays: t.vacationDays,
    weekendDays,
    publicHolidays,
    holidays,
    workDaysPerYear,
    workHoursPerYear,
  };
}

/* ----------------------------------------------------------------- money */

export const PAY_PERIODS = ["year", "month", "week", "day", "hour", "minute", "second"] as const;
export type PayPeriod = (typeof PAY_PERIODS)[number];

/** How many of `period` fit into one year (calendar periods for year/month/week, work time otherwise). */
export function periodsPerYear(period: PayPeriod | Timeframe, time: TimeFigures): number {
  switch (period) {
    case "year":
      return 1;
    case "month":
      return 12;
    case "week":
      return time.daysInYear / 7;
    case "day":
      return time.workDaysPerYear.value;
    case "hour":
      return time.workHoursPerYear;
    case "minute":
      return time.workHoursPerYear * 60;
    case "second":
      return time.workHoursPerYear * 3600;
  }
}

/** Yearly gross including the bonus if the bonus toggle is on. */
export function yearlyGrossTotal(state: AppState): number {
  const m = state.money;
  return m.yearlyGross + (m.withBonus ? m.bonus : 0);
}

/** Yearly amount as currently displayed (gross or net, with or without bonus). */
export function yearlyDisplayed(state: AppState): number {
  const factor = state.money.showNet ? 1 - state.money.taxRate / 100 : 1;
  return yearlyGrossTotal(state) * factor;
}

/** Pay per period; NaN ("not available") when there is no work time to divide by. */
export function payPer(period: PayPeriod, state: AppState, time: TimeFigures): number {
  const n = periodsPerYear(period, time);
  return n > 0 ? yearlyDisplayed(state) / n : Number.NaN;
}

/**
 * Inverse of payPer: the base yearly gross salary that makes `payPer(period)`
 * equal `value` under the current toggles. Returns undefined if not solvable.
 */
export function yearlyGrossFor(
  period: PayPeriod,
  value: number,
  state: AppState,
  time: TimeFigures,
): number | undefined {
  const n = periodsPerYear(period, time);
  const netFactor = state.money.showNet ? 1 - state.money.taxRate / 100 : 1;
  if (n <= 0 || netFactor <= 0) return undefined;
  const total = (value * n) / netFactor;
  return Math.max(0, total - (state.money.withBonus ? state.money.bonus : 0));
}

/* -------------------------------------------------------------- expenses */

export function yearlyFromFrequency(amount: number, frequency: Frequency, year: number): number {
  switch (frequency) {
    case "weekly":
      return (amount * daysInYear(year)) / 7;
    case "monthly":
      return amount * 12;
    case "quarterly":
      return amount * 4;
    case "yearly":
      return amount;
  }
}

export function yearlyOneOff(item: { amount: number; spread: boolean; years: number }): number {
  return item.spread ? item.amount / Math.max(1, item.years) : item.amount;
}

/* ------------------------------------------------------------- breakdown */

export interface Slice {
  id: string;
  group: SliceGroup;
  /** Item name; undefined for taxes/free (translated by the UI). */
  name?: string;
  /** Yearly amount. */
  yearly: number;
  /** Share of the basis (yearly gross incl. bonus if toggled). */
  share: number;
  /** Cumulative share at the end of this slice, in display order. */
  cumulativeEnd: number;
}

export interface GroupTotal {
  group: SliceGroup;
  yearly: number;
  share: number;
  cumulativeEnd: number;
  /** Expense rows of the group in display order (empty for taxes and free). */
  children: Slice[];
}

export interface Breakdown {
  /** Yearly gross incl. bonus if toggled: the 100 % of the chart. */
  basis: number;
  net: number;
  /** Groups in display order (custom order or sorted by share). */
  groups: GroupTotal[];
  /** Amount by which taxes + expenses exceed the gross salary (0 if none). */
  deficit: number;
}

/** The stored custom order, repaired: unknown/duplicate entries dropped, missing groups appended. */
export function normalizeGroupOrder(order: readonly string[]): SliceGroup[] {
  const known = order.filter(
    (g, i): g is SliceGroup =>
      (SLICE_GROUPS as readonly string[]).includes(g) && order.indexOf(g) === i,
  );
  return [...known, ...SLICE_GROUPS.filter((g) => !known.includes(g))];
}

export function computeBreakdown(state: AppState): Breakdown {
  const { year } = state.settings;
  const { sort } = state.view;
  const basis = yearlyGrossTotal(state);
  const taxes = (basis * state.money.taxRate) / 100;
  const net = basis - taxes;

  const rows: Record<SliceGroup, Omit<Slice, "share" | "cumulativeEnd">[]> = {
    taxes: [],
    recurring: state.expenses.recurring.map((e) => ({
      id: e.id,
      group: "recurring",
      name: e.name,
      yearly: yearlyFromFrequency(e.amount, e.frequency, year),
    })),
    oneOff: state.expenses.oneOff.map((e) => ({
      id: e.id,
      group: "oneOff",
      name: e.name,
      yearly: yearlyOneOff(e),
    })),
    savings: state.expenses.savings.map((e) => ({
      id: e.id,
      group: "savings",
      name: e.name,
      yearly: yearlyFromFrequency(e.amount, e.frequency, year),
    })),
    free: [],
  };
  const sum = (list: { yearly: number }[]) => list.reduce((acc, r) => acc + r.yearly, 0);
  const spent = taxes + sum(rows.recurring) + sum(rows.oneOff) + sum(rows.savings);
  const totals: Record<SliceGroup, number> = {
    taxes,
    recurring: sum(rows.recurring),
    oneOff: sum(rows.oneOff),
    savings: sum(rows.savings),
    free: Math.max(0, basis - spent),
  };

  const share = (yearly: number) => (basis > 0 ? yearly / basis : 0);
  const bySort = <T extends { yearly: number }>(list: T[]): T[] =>
    sort === "custom"
      ? list
      : list.toSorted((a, b) => (sort === "shareDesc" ? b.yearly - a.yearly : a.yearly - b.yearly));

  const ordered = bySort(
    normalizeGroupOrder(state.view.groupOrder).map((group) => ({ group, yearly: totals[group] })),
  );

  let cumulative = 0;
  const groups = ordered.map(({ group, yearly }) => {
    const start = cumulative;
    let childCumulative = start;
    const children = bySort(rows[group]).map((r) => {
      childCumulative += share(r.yearly);
      return { ...r, share: share(r.yearly), cumulativeEnd: childCumulative };
    });
    cumulative = start + share(yearly);
    return { group, yearly, share: share(yearly), cumulativeEnd: cumulative, children };
  });

  return { basis, net, groups, deficit: Math.max(0, spent - basis) };
}
