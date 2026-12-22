import {
  addDays,
  countWeekdaysInYear,
  daysInYear,
  utcDate,
  weekday,
  yearPosition,
} from "./calendar";
import { holidaysFor, type Holiday } from "./holidays";
import {
  TAX_COMPONENTS,
  computeGermanTax,
  type GermanTaxResult,
  type TaxComponent,
} from "./germanTax";
import {
  SLICE_GROUPS,
  initialGermanTax,
  type AppState,
  type Frequency,
  type OneOffItem,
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

/** Everything earned in the year, always including the bonus: the basis of taxes and chart. */
export function yearlyEarnings(state: AppState): number {
  return state.money.yearlyGross + state.money.bonus;
}

/** German taxes & social security for a yearly gross (defaults if not configured yet). */
export function germanTaxFor(state: AppState, time: TimeFigures, gross: number): GermanTaxResult {
  const { year } = state.settings;
  return computeGermanTax({
    gross,
    year,
    workDays: time.workDaysPerYear.value,
    settings: state.money.germanTax ?? initialGermanTax(state),
    deductions: state.expenses.deductible.map((d) => ({
      category: d.category,
      yearly: yearlyFromFrequency(d.amount, d.frequency, year),
    })),
  });
}

/** Tax-deductible expenses per year. */
export function yearlyDeductible(state: AppState): number {
  const { year } = state.settings;
  return state.expenses.deductible.reduce(
    (acc, d) => acc + yearlyFromFrequency(d.amount, d.frequency, year),
    0,
  );
}

/**
 * What a manual tax rate applies to: gross minus tax-deductible expenses. A
 * rough stand-in for a tax system (the rate usually includes social security,
 * which deductions do not actually reduce).
 */
export function manualTaxBase(state: AppState, basis = yearlyEarnings(state)): number {
  return Math.max(0, basis - yearlyDeductible(state));
}

/** The manual rate in % that results in `taxes` for `basis` (inverse of the % mode). */
export function rateForTaxes(state: AppState, taxes: number, basis = yearlyEarnings(state)) {
  const base = manualTaxBase(state, basis);
  return base > 0 ? Math.min(100, (taxes / base) * 100) : 0;
}

/** Yearly taxes & social security for a gross basis, according to the tax mode. */
export function yearlyTaxes(
  state: AppState,
  time: TimeFigures,
  basis = yearlyEarnings(state),
): number {
  const m = state.money;
  if (m.taxAuto) return germanTaxFor(state, time, basis).total;
  // A fixed amount stays fixed; a rate applies to the gross minus deductions.
  return m.taxUnit === "percent" ? (manualTaxBase(state, basis) * m.taxRate) / 100 : m.taxAmount;
}

/** Yearly amount as currently displayed (gross or net, with or without bonus). */
export function yearlyDisplayed(state: AppState, time: TimeFigures): number {
  const m = state.money;
  const basis = m.yearlyGross + (m.withBonus ? m.bonus : 0);
  return m.showNet ? basis - yearlyTaxes(state, time, basis) : basis;
}

/** Pay per period; NaN ("not available") when there is no work time to divide by. */
export function payPer(period: PayPeriod, state: AppState, time: TimeFigures): number {
  const n = periodsPerYear(period, time);
  return n > 0 ? yearlyDisplayed(state, time) / n : Number.NaN;
}

/** Gross basis whose net (basis − taxes) equals `net`, by bisection; net grows with gross. */
function grossForNet(net: number, state: AppState, time: TimeFigures): number | undefined {
  const netOf = (b: number) => b - yearlyTaxes(state, time, b);
  if (netOf(0) >= net) return 0;
  let hi = Math.max(1, net * 2);
  for (let i = 0; i < 60 && netOf(hi) < net; i++) hi *= 2;
  if (netOf(hi) < net) return undefined;
  let lo = 0;
  for (let i = 0; i < 80 && hi - lo > 1e-4; i++) {
    const mid = (lo + hi) / 2;
    if (netOf(mid) < net) lo = mid;
    else hi = mid;
  }
  return hi;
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
  if (n <= 0) return undefined;
  const m = state.money;
  const displayed = value * n;
  let total: number | undefined;
  if (!m.showNet) total = displayed;
  else if (m.taxAuto) total = grossForNet(displayed, state, time);
  else if (m.taxUnit === "percent") {
    // net = total − r·(total − D)  ⇒  total = (net − r·D) / (1 − r); no tax below D.
    const r = m.taxRate / 100;
    const deductible = yearlyDeductible(state);
    if (r >= 1) total = undefined;
    else {
      total = (displayed - r * deductible) / (1 - r);
      if (total < deductible) total = displayed;
    }
  } else total = displayed + m.taxAmount;
  if (total === undefined) return undefined;
  return Math.max(0, total - (m.withBonus ? m.bonus : 0));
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

/**
 * What a one-off expense counts in `year`. Undated, it counts the same in every
 * year. With a purchase date only the part of its usage period that lies in
 * `year` counts: bought on July 2 for 3 years, that is half a yearly share in the
 * first and in the fourth year. All years together add up to the full amount.
 */
export function yearlyOneOff(
  item: Pick<OneOffItem, "amount" | "spread" | "years" | "purchased">,
  year: number,
): number {
  const years = Math.max(1, item.years);
  const perYear = item.spread ? item.amount / years : item.amount;
  if (item.purchased === null) return perYear;
  const start = yearPosition(item.purchased);
  if (!item.spread) return Math.floor(start) === year ? item.amount : 0;
  const overlap = Math.min(start + years, year + 1) - Math.max(start, year);
  return perYear * Math.max(0, overlap);
}

/* ------------------------------------------------------------- breakdown */

export interface Slice {
  id: string;
  group: SliceGroup;
  /** Item name; undefined for tax components (translated by the UI via `component`). */
  name?: string;
  /** Tax component of a taxes child (German calculation only). */
  component?: TaxComponent;
  /** Yearly amount. */
  yearly: number;
  /** Share of the breakdown's basis. */
  share: number;
  /** Cumulative share at the end of this slice, in display order. */
  cumulativeEnd: number;
}

export interface GroupTotal {
  group: SliceGroup;
  yearly: number;
  share: number;
  cumulativeEnd: number;
  /** Expense rows / tax components of the group in display order (empty for free). */
  children: Slice[];
}

export interface Breakdown {
  /**
   * The 100 % of the chart: all earnings of the year (incl. bonus), or the net pay
   * (gross − taxes) when the chart basis is "net".
   */
  basis: number;
  net: number;
  /** Groups in display order (custom order or sorted by share). */
  groups: GroupTotal[];
  /** Amount by which taxes + expenses exceed the gross salary (0 if none). */
  deficit: number;
}

/**
 * The stored custom order, repaired: unknown/duplicate entries dropped, missing
 * groups (e.g. added in a newer version) inserted after their default predecessor.
 */
export function normalizeGroupOrder(order: readonly string[]): SliceGroup[] {
  const result = order.filter(
    (g, i): g is SliceGroup =>
      (SLICE_GROUPS as readonly string[]).includes(g) && order.indexOf(g) === i,
  );
  SLICE_GROUPS.forEach((g, i) => {
    if (result.includes(g)) return;
    const after = i > 0 ? result.indexOf(SLICE_GROUPS[i - 1]) : -1;
    result.splice(after + 1, 0, g);
  });
  return result;
}

export function computeBreakdown(state: AppState, time: TimeFigures): Breakdown {
  const { year } = state.settings;
  const { sort } = state.view;
  const gross = yearlyEarnings(state);
  const german = state.money.taxAuto ? germanTaxFor(state, time, gross) : null;
  const taxes = german ? german.total : yearlyTaxes(state, time, gross);
  const net = gross - taxes;
  // Net view: taxes leave the chart and the net pay becomes the full circle.
  const netView = state.view.chartBasis === "net";
  const basis = netView ? Math.max(0, net) : gross;

  const rows: Record<SliceGroup, Omit<Slice, "share" | "cumulativeEnd">[]> = {
    taxes: german
      ? TAX_COMPONENTS.filter((c) => german.amounts[c] > 0).map((component) => ({
          id: `tax:${component}`,
          group: "taxes",
          component,
          yearly: german.amounts[component],
        }))
      : [],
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
      yearly: yearlyOneOff(e, year),
    })),
    deductible: state.expenses.deductible.map((e) => ({
      id: e.id,
      group: "deductible",
      name: e.name,
      yearly: yearlyFromFrequency(e.amount, e.frequency, year),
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
  const spent =
    (netView ? 0 : taxes) +
    sum(rows.recurring) +
    sum(rows.oneOff) +
    sum(rows.deductible) +
    sum(rows.savings);
  const totals: Record<SliceGroup, number> = {
    taxes,
    recurring: sum(rows.recurring),
    oneOff: sum(rows.oneOff),
    deductible: sum(rows.deductible),
    savings: sum(rows.savings),
    free: Math.max(0, basis - spent),
  };

  const share = (yearly: number) => (basis > 0 ? yearly / basis : 0);
  const bySort = <T extends { yearly: number }>(list: T[]): T[] =>
    sort === "custom"
      ? list
      : list.toSorted((a, b) => (sort === "shareDesc" ? b.yearly - a.yearly : a.yearly - b.yearly));

  const ordered = bySort(
    normalizeGroupOrder(state.view.groupOrder)
      .filter((group) => !(netView && group === "taxes"))
      .map((group) => ({ group, yearly: totals[group] })),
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
