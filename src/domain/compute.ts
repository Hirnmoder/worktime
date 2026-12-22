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
  minijobContributions,
  type GermanTaxResult,
  type TaxComponent,
  taxYearFor,
} from "./germanTax";
import {
  SLICE_GROUPS,
  initialGermanTax,
  type AppState,
  type Earning,
  type EarningType,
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

/**
 * How many of `period` fit into one year: calendar periods for year/month/week,
 * work time otherwise, or the whole calendar for `passive` income.
 */
export function periodsPerYear(
  period: PayPeriod | Timeframe,
  time: TimeFigures,
  passive = false,
): number {
  const days = passive ? time.daysInYear : time.workDaysPerYear.value;
  const hours = passive ? time.daysInYear * 24 : time.workHoursPerYear;
  switch (period) {
    case "year":
      return 1;
    case "month":
      return 12;
    case "week":
      return time.daysInYear / 7;
    case "day":
      return days;
    case "hour":
      return hours;
    case "minute":
      return hours * 60;
    case "second":
      return hours * 3600;
  }
}

/* -------------------------------------------------------------- earnings */

/** Only jobs have a bonus; other types keep a stored one without counting it. */
export const hasBonus = (e: Earning): boolean => e.type === "job";

/** No taxes at all, whatever the settings. */
export const isTaxFree = (e: Earning): boolean => e.type === "taxFree" || e.type === "childBenefit";

/** Earned by the calendar (365 days, 24 hours), not by the work week. */
export const isPassive = (e: Earning): boolean =>
  e.type === "capital" || e.type === "other" || isTaxFree(e);

/** Taxed at the personal rate, so tax-deductible expenses lower its taxes. */
const isDeductionBasis = (e: Earning): boolean =>
  e.type === "job" || e.type === "selfEmployed" || e.type === "other";

/**
 * Whether a mini-job is charged like a normal job: next to a job, only the first
 * mini-job stays exempt, the others are added to the job (§8 Abs. 2 SGB IV).
 */
export function isChargedMinijob(state: AppState, e: Earning): boolean {
  return (
    e.type === "minijob" &&
    state.earnings.some((x) => x.type === "job") &&
    state.earnings.find((x) => x.type === "minijob")?.id !== e.id
  );
}

/**
 * Monthly pay that the mini-job limit applies to: next to a job that of the one
 * exempt mini-job, otherwise that of all mini-jobs together.
 */
export function minijobMonthlyPay(state: AppState): number {
  return (
    state.earnings
      .filter((e) => e.type === "minijob" && !isChargedMinijob(state, e))
      .reduce((acc, e) => acc + earningGross(e), 0) / 12
  );
}

/** Part of the German income tax assessment (exempt mini-jobs are taxed by the employer). */
const isAssessed = (state: AppState, e: Earning): boolean =>
  isDeductionBasis(e) || e.type === "capital" || isChargedMinijob(state, e);

/** Whether the German calculation with its personal data is in use. */
export function usesGermanAssessment(state: AppState): boolean {
  return state.taxAuto && state.earnings.some((e) => isAssessed(state, e));
}

/** Yearly gross of one source, always including the bonus: the basis of taxes and chart. */
export function earningGross(e: Earning): number {
  return e.yearlyGross + (hasBonus(e) ? e.bonus : 0);
}

/** Everything earned in the year, from all sources. */
export function yearlyEarnings(state: AppState): number {
  return state.earnings.reduce((acc, e) => acc + earningGross(e), 0);
}

/* --------------------------------------------------------- child benefit */

/** German child benefit (Kindergeld): children under 25 times the monthly rate of the year. */
export function childBenefit(state: AppState): {
  children: number;
  /** Per child and month. */
  rate: number;
  monthly: number;
} {
  const g = state.germanTax;
  const children = g?.hasChildren ? g.children : 0;
  const rate = taxYearFor(state.settings.year).params.childBenefit;
  return { children, rate, monthly: children * rate };
}

/** Child benefit is paid once per family, so it can only be one source. */
export const hasChildBenefit = (state: AppState): boolean =>
  state.earnings.some((e) => e.type === "childBenefit");

/**
 * Brings the calculated child benefit up to date with the children and the year. It is
 * stored like any other amount, so nothing else has to know that it is calculated.
 */
export function withChildBenefit(state: AppState): AppState {
  const yearly = childBenefit(state).monthly * 12;
  const outdated = (e: Earning) =>
    e.type === "childBenefit" && e.calculated && e.yearlyGross !== yearly;
  if (!state.earnings.some(outdated)) return state;
  return {
    ...state,
    earnings: state.earnings.map((e) => (outdated(e) ? { ...e, yearlyGross: yearly } : e)),
  };
}

/* ------------------------------------------------- taxes: German system */

interface GermanSource {
  earning: Earning;
  gross: number;
}

/** Jobs come first, then mini-jobs, other income at the personal rate and investment income. */
const ASSESSMENT_RANK: Partial<Record<EarningType, number>> = { job: 0, minijob: 1, capital: 3 };
const assessmentRank = (e: Earning) => ASSESSMENT_RANK[e.type] ?? 2;

/** The jointly assessed sources in the order in which they are taxed. */
function assessedSources(state: AppState): GermanSource[] {
  return state.earnings
    .filter((e) => isAssessed(state, e))
    .toSorted((a, b) => assessmentRank(a) - assessmentRank(b))
    .map((earning) => ({ earning, gross: earningGross(earning) }));
}

function assess(
  state: AppState,
  time: TimeFigures,
  sources: readonly GermanSource[],
): GermanTaxResult {
  const { year } = state.settings;
  const of = (...types: EarningType[]) => sources.filter((s) => types.includes(s.earning.type));
  const sum = (list: GermanSource[]) => list.reduce((acc, s) => acc + s.gross, 0);
  const jobs = of("job");
  // Only charged mini-jobs are among the sources.
  const minijobs = of("minijob");
  return computeGermanTax({
    gross: sum(jobs) + sum(minijobs),
    minijobGross: sum(minijobs),
    employed: jobs.length > 0,
    commuteKms: [...jobs, ...minijobs].map((j) => j.earning.commuteKm),
    otherIncome: sum(of("selfEmployed", "other")),
    capital: of("capital").map((c) => ({ yearly: c.gross, equityFund: c.earning.equityFund })),
    year,
    workDays: time.workDaysPerYear.value,
    settings: state.germanTax ?? initialGermanTax(state),
    deductions: state.expenses.deductible.map((d) => ({
      category: d.category,
      yearly: yearlyFromFrequency(d.amount, d.frequency, year),
    })),
  });
}

/** The joint German assessment of all sources, whether or not it is switched on. */
export function germanAssessment(state: AppState, time: TimeFigures): GermanTaxResult {
  return assess(state, time, assessedSources(state));
}

/** How many sources that assessment covers. */
export function assessedCount(state: AppState): number {
  return assessedSources(state).length;
}

/**
 * German taxes & social security of one source with a yearly `gross`. The first
 * job is taxed as if it were alone; every further source bears what it adds on
 * top. So another income never changes the main job's figures, and all shares
 * together are exactly the joint assessment.
 */
export function germanTaxesOf(
  state: AppState,
  time: TimeFigures,
  e: Earning,
  gross = earningGross(e),
): number {
  if (isTaxFree(e)) return 0;
  if (e.type === "minijob" && !isChargedMinijob(state, e))
    return minijobContributions(gross, state.settings.year, e.pensionExempt).pension;
  const sources = assessedSources(state);
  const before = sources.slice(
    0,
    sources.findIndex((s) => s.earning.id === e.id),
  );
  const base = before.length > 0 ? assess(state, time, before).total : 0;
  return assess(state, time, [...before, { earning: e, gross }]).total - base;
}

/* -------------------------------------------------- taxes: manual figure */

/** Tax-deductible expenses per year. */
export function yearlyDeductible(state: AppState): number {
  const { year } = state.settings;
  return state.expenses.deductible.reduce(
    (acc, d) => acc + yearlyFromFrequency(d.amount, d.frequency, year),
    0,
  );
}

/**
 * How tax-deductible expenses lower the taxes: in the German calculation, off the
 * basis of a manual rate, or not at all (fixed amount / no such earnings: null).
 */
export function deductionMode(state: AppState): "auto" | "percent" | "amount" | null {
  const list = state.earnings.filter(isDeductionBasis);
  if (list.length > 0 && state.taxAuto) return "auto";
  if (list.some((e) => e.taxUnit === "percent")) return "percent";
  return list.length > 0 ? "amount" : null;
}

/**
 * Tax-deductible expenses left for the manual rate of `e`: each counts once, for
 * the first source at the personal rate, and what exceeds it goes to the next.
 */
export function manualDeduction(state: AppState, e: Earning): number {
  if (!isDeductionBasis(e) || deductionMode(state) !== "percent") return 0;
  let left = yearlyDeductible(state);
  for (const x of state.earnings) {
    if (x.id === e.id) break;
    if (isDeductionBasis(x) && x.taxUnit === "percent") left -= earningGross(x);
  }
  return Math.max(0, left);
}

/**
 * What a manual tax rate applies to: gross minus tax-deductible expenses. A
 * rough stand-in for a tax system (the rate usually includes social security,
 * which deductions do not actually reduce).
 */
function manualTaxBase(state: AppState, e: Earning, basis: number): number {
  return Math.max(0, basis - manualDeduction(state, e));
}

/** The manual rate in % that results in `taxes` (inverse of the % mode). */
export function rateForTaxes(state: AppState, e: Earning, taxes: number): number {
  const base = manualTaxBase(state, e, earningGross(e));
  return base > 0 ? Math.min(100, Math.max(0, (taxes / base) * 100)) : 0;
}

/** Yearly taxes & social security of one source for a gross basis, by its tax mode. */
export function earningTaxes(
  state: AppState,
  time: TimeFigures,
  e: Earning,
  basis = earningGross(e),
): number {
  if (isTaxFree(e)) return 0;
  if (state.taxAuto) return germanTaxesOf(state, time, e, basis);
  // A fixed amount stays fixed; a rate applies to the gross minus deductions.
  return e.taxUnit === "percent" ? (manualTaxBase(state, e, basis) * e.taxRate) / 100 : e.taxAmount;
}

/**
 * Switches the German calculation on or off for all earnings together. Switching it
 * off keeps the calculated figures as the manual ones, so nothing jumps.
 */
export function setTaxAuto(state: AppState, on: boolean): void {
  if (on === state.taxAuto) return;
  if (on) {
    state.germanTax ??= initialGermanTax(state);
    state.taxAuto = true;
    return;
  }
  const time = computeTime(state);
  const taxes = state.earnings.map((e) => earningTaxes(state, time, e));
  state.taxAuto = false;
  state.earnings.forEach((e, i) => {
    if (earningGross(e) <= 0) return; // no figure to keep
    e.taxAmount = Math.max(0, taxes[i]);
    e.taxRate = rateForTaxes(state, e, taxes[i]);
  });
}

/** Yearly taxes & social security of all sources. */
export function yearlyTaxes(state: AppState, time: TimeFigures): number {
  return state.earnings.reduce((acc, e) => acc + earningTaxes(state, time, e), 0);
}

/* ------------------------------------------------------------ pay figures */

const displayedBonus = (e: Earning) => (hasBonus(e) && e.withBonus ? e.bonus : 0);

/** Yearly amount as currently displayed (gross or net, with or without bonus). */
export function yearlyDisplayed(state: AppState, time: TimeFigures, e: Earning): number {
  const basis = e.yearlyGross + displayedBonus(e);
  return e.showNet ? basis - earningTaxes(state, time, e, basis) : basis;
}

/** Pay per period; NaN ("not available") when there is no work time to divide by. */
export function payPer(period: PayPeriod, state: AppState, time: TimeFigures, e: Earning): number {
  const n = periodsPerYear(period, time, isPassive(e));
  return n > 0 ? yearlyDisplayed(state, time, e) / n : Number.NaN;
}

/** Gross basis whose net (basis − taxes) equals `net`, by bisection; net grows with gross. */
function grossForNet(
  net: number,
  state: AppState,
  time: TimeFigures,
  e: Earning,
): number | undefined {
  const netOf = (b: number) => b - earningTaxes(state, time, e, b);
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
 * Inverse of payPer: the yearly gross (without bonus) that makes `payPer(period)`
 * equal `value` under the current toggles. Returns undefined if not solvable.
 */
export function yearlyGrossFor(
  period: PayPeriod,
  value: number,
  state: AppState,
  time: TimeFigures,
  e: Earning,
): number | undefined {
  const n = periodsPerYear(period, time, isPassive(e));
  if (n <= 0) return undefined;
  const displayed = value * n;
  let total: number | undefined;
  if (!e.showNet || isTaxFree(e)) total = displayed;
  else if (state.taxAuto) total = grossForNet(displayed, state, time, e);
  else if (e.taxUnit === "percent") {
    // net = total − r·(total − D)  ⇒  total = (net − r·D) / (1 − r); no tax below D.
    const r = e.taxRate / 100;
    const deductible = manualDeduction(state, e);
    if (r >= 1) total = undefined;
    else {
      total = (displayed - r * deductible) / (1 - r);
      if (total < deductible) total = displayed;
    }
  } else total = displayed + e.taxAmount;
  if (total === undefined) return undefined;
  return Math.max(0, total - displayedBonus(e));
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
  /** Id of the earnings a taxes child belongs to (manual tax figures). */
  earning?: string;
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

/** One source of income: gross, or net of its own taxes when the chart basis is "net". */
export interface IncomeSlice {
  /** Id of the earnings. */
  id: string;
  yearly: number;
  share: number;
  cumulativeEnd: number;
}

export interface Breakdown {
  /**
   * The 100 % of the chart: all earnings of the year (incl. bonus), or the net pay
   * (gross − taxes) when the chart basis is "net".
   */
  basis: number;
  net: number;
  /** The sources of income that make up the basis, in display order. */
  income: IncomeSlice[];
  /** Groups in display order (custom order or sorted by share). */
  groups: GroupTotal[];
  /** Amount by which taxes + expenses exceed the earnings (0 if none). */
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

/**
 * The parts of the taxes: the components of the German calculation, plus one row
 * per source with a manual figure. A single manual figure has no parts.
 */
function taxRows(
  state: AppState,
  time: TimeFigures,
  taxesOf: ReadonlyMap<string, number>,
): Omit<Slice, "share" | "cumulativeEnd">[] {
  const amounts = usesGermanAssessment(state)
    ? { ...germanAssessment(state, time).amounts }
    : undefined;
  const minijobs = state.earnings.filter((e) => state.taxAuto && e.type === "minijob");
  const pension = minijobs.reduce((acc, e) => acc + (taxesOf.get(e.id) ?? 0), 0);
  const components = TAX_COMPONENTS.map((component) => ({
    id: `tax:${component}`,
    group: "taxes" as const,
    component,
    yearly: (amounts?.[component] ?? 0) + (component === "pension" ? pension : 0),
  })).filter((r) => r.yearly > 0);
  const manual = state.earnings
    .filter((e) => !state.taxAuto && (taxesOf.get(e.id) ?? 0) > 0)
    .map((e) => ({
      id: `tax:${e.id}`,
      group: "taxes" as const,
      earning: e.id,
      yearly: taxesOf.get(e.id) ?? 0,
    }));
  return components.length === 0 && state.earnings.length === 1 ? [] : [...components, ...manual];
}

export function computeBreakdown(state: AppState, time: TimeFigures): Breakdown {
  const { year } = state.settings;
  const { sort } = state.view;
  const gross = yearlyEarnings(state);
  const taxesOf = new Map(state.earnings.map((e) => [e.id, earningTaxes(state, time, e)]));
  const taxes = yearlyTaxes(state, time);
  const net = gross - taxes;
  // Net view: taxes leave the chart and the net pay becomes the full circle.
  const netView = state.view.chartBasis === "net";
  const basis = netView ? Math.max(0, net) : gross;

  const rows: Record<SliceGroup, Omit<Slice, "share" | "cumulativeEnd">[]> = {
    taxes: taxRows(state, time, taxesOf),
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

  const sources = bySort(
    state.earnings.map((e) => ({
      id: e.id,
      yearly: netView ? Math.max(0, earningGross(e) - (taxesOf.get(e.id) ?? 0)) : earningGross(e),
    })),
  );
  const incomeTotal = sum(sources);
  let incomeEnd = 0;
  const income = sources.map((s) => {
    const part = incomeTotal > 0 ? s.yearly / incomeTotal : 0;
    incomeEnd += part;
    return { ...s, share: part, cumulativeEnd: incomeEnd };
  });

  return { basis, net, income, groups, deficit: Math.max(0, spent - basis) };
}
