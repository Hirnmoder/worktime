import { describe, expect, it } from "vitest";
import {
  countWeekdaysInYear,
  dateAtYearFraction,
  easterSunday,
  isoDay,
  nthWeekdayOfMonth,
  workWeekdays,
} from "./calendar";
import {
  PAY_PERIODS,
  computeBreakdown,
  computeTime,
  earningTaxes,
  germanShares,
  germanAssessment,
  isChargedMinijob,
  minijobMonthlyPay,
  normalizeGroupOrder,
  payPer,
  setTaxAuto,
  setTaxFigure,
  setTaxUnit,
  smallJobsAddUp,
  withChildBenefit,
  yearlyFromFrequency,
  yearlyGrossFor,
  yearlyOneOff,
  yearlyTaxes,
} from "./compute";
import { holidaysFor, holidaysOnWorkdays, type RegionId } from "./holidays";
import {
  DATA_VERSION,
  createDefaultState,
  defaultGermanTax,
  germanStateOfRegion,
  initialGermanTax,
  languageOf,
  migrateAppState,
  newEarning,
  parseAppState,
  parseStoredState,
  preferredLocale,
  setEarningType,
  toStoredState,
  type AppState,
  type Earning,
} from "./model";
import { typicalYearlySalary } from "./currency";
import {
  averageDayHours,
  isStandardWeek,
  setDayCount,
  standardWeek,
  withWeeklyHours,
} from "./workweek";

const days = (region: RegionId, year: number) =>
  holidaysFor(region, year).map((h) => isoDay(h.date));

function state(patch: (s: AppState) => void = () => {}): AppState {
  const s = createDefaultState("de-DE", new Date("2026-06-01"));
  s.time.region = "DE-NW";
  s.earnings[0].withBonus = true;
  patch(s);
  return s;
}

describe("calendar", () => {
  it.each([
    [2000, "2000-04-23"],
    [2024, "2024-03-31"],
    [2025, "2025-04-20"],
    [2026, "2026-04-05"],
    [2027, "2027-03-28"],
    [2038, "2038-04-25"],
  ])("computes Easter %i", (year, expected) => {
    expect(isoDay(easterSunday(year))).toBe(expected);
  });

  it("finds nth and last weekdays of a month", () => {
    expect(isoDay(nthWeekdayOfMonth(2026, 1, 1, 3))).toBe("2026-01-19");
    expect(isoDay(nthWeekdayOfMonth(2026, 5, 1, -1))).toBe("2026-05-25");
    expect(isoDay(nthWeekdayOfMonth(2026, 11, 4, 4))).toBe("2026-11-26");
  });

  it("counts work weekdays", () => {
    expect([...workWeekdays(5)].toSorted((a, b) => a - b)).toEqual([1, 2, 3, 4, 5]);
    expect([...workWeekdays(4)].toSorted((a, b) => a - b)).toEqual([1, 2, 3, 4]);
    expect(countWeekdaysInYear(2026, workWeekdays(5))).toBe(261);
    expect(countWeekdaysInYear(2024, workWeekdays(5))).toBe(262);
    expect(countWeekdaysInYear(2026, workWeekdays(7))).toBe(365);
  });

  it("maps year fractions to dates", () => {
    expect(isoDay(dateAtYearFraction(2026, 0))).toBe("2026-01-01");
    expect(isoDay(dateAtYearFraction(2026, 0.5))).toBe("2026-07-02");
    expect(isoDay(dateAtYearFraction(2026, 1))).toBe("2026-12-31");
  });
});

describe("holidays", () => {
  it("lists North Rhine-Westphalia 2026", () => {
    expect(days("DE-NW", 2026)).toEqual([
      "2026-01-01",
      "2026-04-03",
      "2026-04-06",
      "2026-05-01",
      "2026-05-14",
      "2026-05-25",
      "2026-06-04",
      "2026-10-03",
      "2026-11-01",
      "2026-12-25",
      "2026-12-26",
    ]);
    expect(holidaysOnWorkdays("DE-NW", 2026, workWeekdays(5))).toHaveLength(8);
  });

  it("handles state and year specific German holidays", () => {
    expect(days("DE-SN", 2025)).toContain("2025-11-19"); // Repentance Day
    expect(days("DE-SN", 2026)).toContain("2026-11-18");
    expect(days("DE-BE", 2025)).toContain("2025-05-08");
    expect(days("DE-BE", 2026)).not.toContain("2026-05-08");
    expect(days("DE-BE", 2018)).not.toContain("2018-03-08");
    expect(days("DE-BE", 2019)).toContain("2019-03-08");
    expect(days("DE-HH", 2017)).toContain("2017-10-31");
    expect(days("DE-HH", 2017).filter((d) => d === "2017-10-31")).toHaveLength(1);
    expect(days("DE-BY", 2016)).not.toContain("2016-10-31");
    expect(days("DE-BY", 2026)).toContain("2026-08-15");
  });

  it("includes Berlin's one-off holidays", () => {
    expect(days("DE-BE", 2025)).toContain("2025-05-08");
    expect(days("DE-BE", 2028)).toContain("2028-06-17");
    expect(days("DE-BE", 2027)).not.toContain("2027-06-17");
  });

  it("lists Austria and Switzerland", () => {
    expect(days("AT", 2026)).toHaveLength(13);
    expect(days("AT", 2026)).not.toContain("2026-04-03"); // no Good Friday since 2019
    expect(days("CH", 2026)).toEqual([
      "2026-01-01",
      "2026-04-03",
      "2026-04-06",
      "2026-05-14",
      "2026-05-25",
      "2026-08-01",
      "2026-12-25",
      "2026-12-26",
    ]);
  });

  it("applies US observed-day rules", () => {
    expect(days("US", 2026)).toEqual([
      "2026-01-01",
      "2026-01-19",
      "2026-02-16",
      "2026-05-25",
      "2026-06-19",
      "2026-07-03", // July 4 is a Saturday
      "2026-09-07",
      "2026-10-12",
      "2026-11-11",
      "2026-11-26",
      "2026-12-25",
    ]);
    // Jan 1 2022 was a Saturday: observed Dec 31 2021, so 2022 has no New Year holiday.
    expect(days("US", 2021)).toContain("2021-12-31");
    expect(days("US", 2022)).not.toContain("2022-01-01");
    expect(days("US", 2022)).toContain("2022-06-20"); // Juneteenth on Sunday
    expect(days("US", 2020)).not.toContain("2020-06-19"); // before 2021
  });

  it("returns no holidays for OTHER", () => {
    expect(holidaysFor("OTHER", 2026)).toEqual([]);
  });
});

describe("time figures", () => {
  it("derives work days from the calendar", () => {
    const t = computeTime(state());
    expect(t.weekendDays.value).toBe(104);
    expect(t.publicHolidays.value).toBe(8);
    expect(t.workDaysPerYear.value).toBe(365 - 104 - 8 - 30);
    expect(t.hoursPerWeek).toBe(40);
    expect(t.workHoursPerYear).toBe(223 * 8);
  });

  it("uses overrides when unlinked", () => {
    const t = computeTime(
      state((s) => {
        s.time.overrides.publicHolidays = 12;
        s.time.overrides.workDaysPerYear = 200;
      }),
    );
    expect(t.publicHolidays).toEqual({ computed: 8, value: 12, linked: false });
    expect(t.workDaysPerYear.computed).toBe(365 - 104 - 12 - 30);
    expect(t.workDaysPerYear.value).toBe(200);
    expect(t.workHoursPerYear).toBe(1600);
  });

  it("lists all holidays and flags those on work days", () => {
    const t = computeTime(state());
    expect(t.holidays).toHaveLength(11);
    expect(t.holidays.filter((h) => h.onWorkday)).toHaveLength(8);
    expect(t.holidays.find((h) => isoDay(h.date) === "2026-10-03")?.onWorkday).toBe(false);
  });

  it("keeps the exact hours when figures are merely unlinked", () => {
    for (const region of ["DE-NW", "DE-BY"] as const) {
      const s = state((x) => {
        x.time.region = region;
        x.time.weekHours = [null, 8.5, 8.5, 8.5, 8.5, 6, null];
      });
      const linked = computeTime(s);
      s.time.overrides = {
        publicHolidays: linked.publicHolidays.value,
        weekendDays: linked.weekendDays.value,
        workDaysPerYear: linked.workDaysPerYear.value,
      };
      expect(computeTime(s).workHoursPerYear).toBeCloseTo(linked.workHoursPerYear, 9);
      // Further days are of average length, however much vacation there is.
      s.time.overrides.workDaysPerYear = linked.workDaysPerYear.value - 10;
      const fewer = linked.workHoursPerYear - 10 * linked.hoursPerDay;
      expect(computeTime(s).workHoursPerYear).toBeCloseTo(fewer, 9);
      s.time.vacationDays = 250;
      expect(computeTime(s).workHoursPerYear).toBeCloseTo(fewer, 9);
      s.time.overrides.workDaysPerYear = 0;
      expect(computeTime(s).workHoursPerYear).toBe(0);
    }
  });

  it("uses the manual holiday count for OTHER", () => {
    const t = computeTime(
      state((s) => {
        s.time.region = "OTHER";
        s.time.manualHolidays = 5;
      }),
    );
    expect(t.publicHolidays).toEqual({ computed: 5, value: 5, linked: true });
  });
});

describe("money", () => {
  it("derives pay per period, with bonus", () => {
    const s = state();
    const t = computeTime(s);
    expect(payPer("year", s, t, s.earnings[0])).toBe(64_000);
    expect(payPer("month", s, t, s.earnings[0])).toBeCloseTo(5333.33, 2);
    expect(payPer("hour", s, t, s.earnings[0])).toBeCloseTo(64_000 / 1784, 6);
    expect(payPer("second", s, t, s.earnings[0])).toBeCloseTo(64_000 / 1784 / 3600, 9);
  });

  it("applies the tax rate for net values", () => {
    const s = state((x) => {
      x.earnings[0].showNet = true;
      x.earnings[0].withBonus = false;
    });
    expect(payPer("year", s, computeTime(s), s.earnings[0])).toBeCloseTo(60_000 * 0.62, 6);
  });

  it.each(PAY_PERIODS)("inverts pay per %s back to the base salary", (period) => {
    for (const toggles of [
      { showNet: false, withBonus: false },
      { showNet: true, withBonus: true },
    ]) {
      const s = state((x) => Object.assign(x.earnings[0], toggles));
      const t = computeTime(s);
      expect(
        yearlyGrossFor(period, payPer(period, s, t, s.earnings[0]), s, t, s.earnings[0]),
      ).toBeCloseTo(60_000, 6);
    }
  });

  it("reports no hourly pay when there is no work time", () => {
    const s = state((x) => {
      x.time.weekHours = standardWeek(5, 0);
    });
    const t = computeTime(s);
    expect(payPer("hour", s, t, s.earnings[0])).toBeNaN();
    expect(payPer("month", s, t, s.earnings[0])).toBeCloseTo(5333.33, 2);
    expect(yearlyGrossFor("hour", 50, s, t, s.earnings[0])).toBeUndefined();
  });

  it("normalises expense frequencies", () => {
    expect(yearlyFromFrequency(100, "monthly", 2026)).toBe(1200);
    expect(yearlyFromFrequency(100, "quarterly", 2026)).toBe(400);
    expect(yearlyFromFrequency(70, "weekly", 2026)).toBe(3650);
    expect(yearlyOneOff({ amount: 900, spread: true, years: 3, purchased: null }, 2026)).toBe(300);
    expect(yearlyOneOff({ amount: 900, spread: false, years: 3, purchased: null }, 2026)).toBe(900);
  });

  it("counts dated one-off expenses only in the years they are used", () => {
    // July 2 is the middle of a 365-day year: half a year in 2025, two full ones, half in 2028.
    const phone = { amount: 900, spread: true, years: 3, purchased: "2025-07-02" };
    const perYear = [2024, 2025, 2026, 2027, 2028, 2029].map((y) => yearlyOneOff(phone, y));
    expect(perYear[0]).toBe(0);
    expect(perYear[1]).toBeCloseTo((300 * 183) / 365, 6);
    expect(perYear[2]).toBe(300);
    expect(perYear[3]).toBe(300);
    expect(perYear[5]).toBe(0);
    expect(perYear.reduce((a, b) => a + b)).toBeCloseTo(900, 6);

    const atOnce = { ...phone, spread: false };
    expect([2024, 2025, 2026].map((y) => yearlyOneOff(atOnce, y))).toEqual([0, 900, 0]);
    const newYear = { ...phone, purchased: "2026-01-01" };
    expect([2025, 2026, 2028, 2029].map((y) => yearlyOneOff(newYear, y))).toEqual([0, 300, 300, 0]);
  });
});

/** Breakdown with the time figures derived from the same state. */
function breakdownOf(s: AppState) {
  return computeBreakdown(s, computeTime(s));
}

describe("breakdown", () => {
  it("splits gross into taxes, expenses, savings and free money", () => {
    const b = breakdownOf(state());
    expect(b.basis).toBe(64_000);
    expect(b.groups.map((g) => g.group)).toEqual([
      "taxes",
      "deductible",
      "recurring",
      "oneOff",
      "savings",
      "free",
    ]);
    expect(b.groups[0].yearly).toBeCloseTo(64_000 * 0.38, 6);
    expect(b.groups.at(-1)?.cumulativeEnd).toBeCloseTo(1, 9);
    expect(b.deficit).toBe(0);
  });

  it("rescales to net pay and hides taxes in the net view", () => {
    const gross = breakdownOf(state());
    const net = breakdownOf(
      state((s) => {
        s.view.chartBasis = "net";
      }),
    );
    expect(net.basis).toBeCloseTo(64_000 * 0.62, 6);
    expect(net.groups.map((g) => g.group)).not.toContain("taxes");
    expect(net.groups.at(-1)?.cumulativeEnd).toBeCloseTo(1, 9);
    const recurring = (b: typeof gross) => b.groups.find((g) => g.group === "recurring");
    expect(recurring(net)?.yearly).toBeCloseTo(recurring(gross)?.yearly ?? 0, 6);
    expect(recurring(net)?.share).toBeCloseTo((recurring(gross)?.yearly ?? 0) / net.basis, 9);
  });

  it.each([
    { taxAuto: false, chartBasis: "gross" },
    { taxAuto: true, chartBasis: "gross" },
    { taxAuto: false, chartBasis: "net" },
    { taxAuto: true, chartBasis: "net" },
  ] as const)("covers all earnings whatever the bonus switch says: %o", (options) => {
    const s = state((x) => {
      x.view.chartBasis = options.chartBasis;
      x.taxAuto = options.taxAuto;
    });
    const withBonus = breakdownOf(s);
    s.earnings[0].withBonus = false;
    const without = breakdownOf(s);
    expect(without).toEqual(withBonus);
    expect(without.net + yearlyTaxes(s, computeTime(s))).toBeCloseTo(64_000, 6);
  });

  it("nests children inside their group's cumulative range", () => {
    const b = breakdownOf(state());
    const index = b.groups.findIndex((g) => g.group === "recurring");
    const recurring = b.groups[index];
    expect(recurring.children).toHaveLength(4);
    expect(recurring.children.at(-1)?.cumulativeEnd).toBeCloseTo(recurring.cumulativeEnd, 9);
    expect(recurring.children[0].cumulativeEnd - recurring.children[0].share).toBeCloseTo(
      b.groups[index - 1].cumulativeEnd,
      9,
    );
  });

  it("follows the custom group order, slotting in groups missing from older data", () => {
    const b = breakdownOf(
      state((s) => {
        s.view.groupOrder = ["recurring", "taxes", "savings", "oneOff", "free"];
      }),
    );
    expect(b.groups.map((g) => g.group)).toEqual([
      "recurring",
      "taxes",
      "deductible",
      "savings",
      "oneOff",
      "free",
    ]);
  });

  it("takes the German state from the holiday region once, then keeps it", () => {
    expect(germanStateOfRegion("DE-BY")).toBe("BY");
    expect(germanStateOfRegion("US")).toBeUndefined();
    const bavaria = state((s) => {
      s.time.region = "DE-BY";
      s.taxAuto = true;
    });
    expect(initialGermanTax(bavaria).state).toBe("BY");
    expect(initialGermanTax(state((s) => void (s.time.region = "US"))).state).toBe("NW");

    // Church tax follows the tax settings' state, not the holiday region.
    const church = (taxState: "BY" | "NW", region: "DE-BY" | "DE-NW") =>
      state((s) => {
        s.time.region = region;
        s.taxAuto = true;
        s.germanTax = { ...defaultGermanTax(2026, taxState), churchTax: true };
      });
    const rateOf = (s: AppState) => germanAssessment(s, computeTime(s)).rates.churchTax;
    expect(rateOf(church("BY", "DE-NW"))).toBe(8);
    expect(rateOf(church("NW", "DE-BY"))).toBe(9);
  });

  it("applies a manual tax rate to the gross minus tax-deductible expenses", () => {
    const withRow = (patch: (s: AppState) => void = () => {}) =>
      state((s) => {
        s.expenses.deductible = [
          { id: "d", name: "Rürup", amount: 250, frequency: "monthly", category: "basePension" },
        ];
        patch(s);
      });
    const rate = withRow();
    expect(yearlyTaxes(rate, computeTime(rate))).toBeCloseTo(0.38 * (64_000 - 3_000), 6);

    // A fixed amount stays fixed.
    const fixed = withRow((s) => {
      s.earnings[0].taxUnit = "amount";
      s.earnings[0].taxAmount = 20_000;
    });
    expect(yearlyTaxes(fixed, computeTime(fixed))).toBe(20_000);

    // Net pay solves back to the same gross with the deduction in place.
    const net = withRow((s) => {
      s.earnings[0].showNet = true;
    });
    const t = computeTime(net);
    expect(
      yearlyGrossFor("month", payPer("month", net, t, net.earnings[0]), net, t, net.earnings[0]),
    ).toBeCloseTo(60_000, 6);
  });

  it("counts tax-deductible expenses as spending and against German taxes", () => {
    const withRow = (auto: boolean) =>
      state((s) => {
        s.taxAuto = auto;
        s.expenses.deductible = [
          { id: "d", name: "Rürup", amount: 250, frequency: "monthly", category: "basePension" },
        ];
      });
    const manual = breakdownOf(withRow(false));
    const group = manual.groups.find((g) => g.group === "deductible");
    expect(group?.yearly).toBe(3_000);
    expect(group?.children.map((c) => c.name)).toEqual(["Rürup"]);

    const auto = withRow(true);
    const none = state((s) => {
      s.taxAuto = true;
    });
    expect(yearlyTaxes(auto, computeTime(auto))).toBeLessThan(yearlyTaxes(none, computeTime(none)));
  });

  it("sorts groups and children by share", () => {
    const b = breakdownOf(
      state((s) => {
        s.view.sort = "shareDesc";
      }),
    );
    const yearly = b.groups.map((g) => g.yearly);
    expect(yearly).toEqual(yearly.toSorted((x, y) => y - x));
    const rent = b.groups.find((g) => g.group === "recurring")?.children.map((c) => c.yearly);
    expect(rent).toEqual(rent?.toSorted((x, y) => y - x));
  });

  it("repairs a broken stored order", () => {
    expect(normalizeGroupOrder(["free", "free", "bogus", "taxes"])).toEqual([
      "free",
      "taxes",
      "deductible",
      "recurring",
      "oneOff",
      "savings",
    ]);
  });

  it("reports a deficit when expenses exceed the salary", () => {
    const b = breakdownOf(
      state((s) => {
        s.earnings[0].yearlyGross = 10_000;
        s.earnings[0].bonus = 0;
      }),
    );
    expect(b.deficit).toBeGreaterThan(0);
    expect(b.groups.find((g) => g.group === "free")?.yearly).toBe(0);
  });
});

describe("several earnings", () => {
  /** The default job (64,000 with bonus) plus further earnings. */
  const withMore = (...more: Partial<Earning>[]) => {
    const s = state();
    for (const patch of more) s.earnings.push({ ...newEarning(patch.type ?? "job"), ...patch });
    return s;
  };
  const taxesOf = (s: AppState) => s.earnings.map((e) => earningTaxes(s, computeTime(s), e));
  const auto = (s: AppState) => {
    s.taxAuto = true;
    return s;
  };

  it("adds up all earnings in the chart and splits them by source", () => {
    const s = withMore({ type: "capital", yearlyGross: 16_000 });
    const b = breakdownOf(s);
    expect(b.basis).toBe(80_000);
    expect(b.income.map((i) => i.yearly)).toEqual([64_000, 16_000]);
    expect(b.income.map((i) => i.share)).toEqual([0.8, 0.2]);
    const taxes = b.groups.find((g) => g.group === "taxes");
    expect(taxes?.yearly).toBeCloseTo(64_000 * 0.38 + 16_000 * 0.26375, 6);
    expect(taxes?.children.map((c) => c.earning)).toEqual(s.earnings.map((e) => e.id));

    s.view.chartBasis = "net";
    const net = breakdownOf(s);
    expect(net.income.map((i) => i.yearly)).toEqual([39_680, 11_780]);
    expect(net.income.at(-1)?.cumulativeEnd).toBeCloseTo(1, 9);
    expect(net.basis).toBeCloseTo(64_000 * 0.62 + 16_000 * (1 - 0.26375), 6);
  });

  it("does not change the main job when other earnings are added", () => {
    const [alone] = taxesOf(auto(state()));
    const s = auto(
      withMore(
        { type: "capital", yearlyGross: 5_000 },
        { type: "job", yearlyGross: 12_000 },
        { type: "minijob", yearlyGross: 6_000 },
        { type: "other", yearlyGross: 9_000 },
        { type: "taxFree", yearlyGross: 3_000 },
      ),
    );
    const taxes = taxesOf(s);
    expect(taxes[0]).toBe(alone);
    // Further income is taxed at the top rate of the first one, not from zero.
    expect(taxes[2] / 12_000).toBeGreaterThan(0.38);
    expect(taxes[3]).toBeCloseTo(6_000 * 0.036, 6);
    expect(taxes[4] / 9_000).toBeGreaterThan(0.3);
    expect(taxes[5]).toBe(0);
    // All shares together are the joint assessment (which leaves out the mini-job).
    const joint = germanAssessment(s, computeTime(s)).total;
    expect(taxes.reduce((a, b) => a + b)).toBeCloseTo(joint + 216, 6);
    const parts = breakdownOf(s).groups.find((g) => g.group === "taxes");
    expect(parts?.children.reduce((a, c) => a + c.yearly, 0)).toBeCloseTo(joint + 216, 6);
  });

  it("charges social security on two jobs only up to the ceilings", () => {
    const s = auto(withMore({ type: "job", yearlyGross: 50_000 }));
    const one = state((x) => {
      x.earnings[0].yearlyGross = 110_000;
      x.taxAuto = true;
    });
    expect(yearlyTaxes(s, computeTime(s))).toBeCloseTo(yearlyTaxes(one, computeTime(one)), 6);
  });

  it("pays passive earnings by the calendar and jobs by the work week", () => {
    const s = withMore({ type: "capital", yearlyGross: 3_650 });
    const t = computeTime(s);
    expect(payPer("day", s, t, s.earnings[1])).toBe(10);
    expect(payPer("hour", s, t, s.earnings[1])).toBeCloseTo(10 / 24, 9);
    expect(payPer("day", s, t, s.earnings[0])).toBeCloseTo(64_000 / 223, 9);
  });

  it.each([
    "job",
    "minijob",
    "selfEmployed",
    "capital",
    "other",
    "taxFree",
    "childBenefit",
  ] as const)("inverts the net pay of a second %s", (type) => {
    for (const taxAuto of [true, false]) {
      const s = auto(withMore({ type, yearlyGross: 7_000, showNet: true }));
      s.taxAuto = taxAuto;
      const t = computeTime(s);
      const pay = payPer("month", s, t, s.earnings[1]);
      // Within a cent: income tax is in whole euros, so several gross amounts can match.
      const back = yearlyGrossFor("month", pay, s, t, s.earnings[1]) ?? Number.NaN;
      s.earnings[1].yearlyGross = back;
      expect(payPer("month", s, t, s.earnings[1])).toBeCloseTo(pay, 0);
      expect(Math.abs(back - 7_000)).toBeLessThan(5);
    }
  });

  it("deducts tax-deductible expenses once, carrying over what exceeds the first earnings", () => {
    const s = withMore({ type: "other", yearlyGross: 10_000 });
    s.expenses.deductible = [
      { id: "d", name: "", amount: 66_000, frequency: "yearly", category: "special" },
    ];
    expect(taxesOf(s)[0]).toBe(0);
    expect(taxesOf(s)[1]).toBeCloseTo((10_000 - 2_000) * 0.3, 6);
  });

  it("keeps every calculated figure when switching the calculation off for all", () => {
    const s = auto(
      withMore(
        { type: "capital", yearlyGross: 9_000 },
        { type: "minijob", yearlyGross: 6_000 },
        { type: "other", yearlyGross: 8_000, taxUnit: "amount" },
      ),
    );
    const before = taxesOf(s);
    // The investment income is taxed on top of the job, so at the flat tax.
    expect(before[1]).toBeCloseTo(8_000 * 0.26375, 6);
    setTaxAuto(s, false);
    expect(s.taxAuto).toBe(false);
    taxesOf(s).forEach((tax, i) => expect(tax).toBeCloseTo(before[i], 6));
  });

  it("calculates child benefit from the children and the year, unless set by hand", () => {
    const s = auto(withMore({ type: "childBenefit" }));
    const amount = (x: AppState) => withChildBenefit(x).earnings[1].yearlyGross;
    expect(amount(s)).toBe(0); // no personal data yet
    expect(withChildBenefit(s)).toBe(s);
    s.germanTax = { ...defaultGermanTax(2026), hasChildren: true, children: 2 };
    expect(amount(s)).toBe(2 * 259 * 12);
    s.settings.year = 2024;
    expect(amount(s)).toBe(2 * 250 * 12);
    s.settings.year = 2026;

    // Tax-free money by the calendar; the job's own taxes do not change.
    const next = withChildBenefit(s);
    const [job, benefit] = next.earnings;
    const time = computeTime(next);
    expect(earningTaxes(next, time, benefit)).toBe(0);
    expect(earningTaxes(next, time, job)).toBe(earningTaxes(s, time, s.earnings[0]));
    expect(payPer("day", next, time, benefit)).toBeCloseTo((2 * 259 * 12) / 365, 9);
    expect(breakdownOf(next).basis).toBe(64_000 + 2 * 259 * 12);

    Object.assign(s.earnings[1], { calculated: false, yearlyGross: 3_108 });
    expect(amount(s)).toBe(3_108);
    s.earnings[1].calculated = true;
    s.germanTax.hasChildren = false;
    expect(amount(s)).toBe(0);
  });

  it("keeps only the first mini-job exempt next to a job", () => {
    const minis = [
      { type: "minijob", yearlyGross: 4_800 },
      { type: "minijob", yearlyGross: 6_000 },
    ] as const;
    const s = auto(withMore(...minis));
    const [, first, second] = s.earnings;
    const [job, exempt, charged] = taxesOf(s);
    expect(job).toBe(taxesOf(auto(state()))[0]);
    expect(exempt).toBeCloseTo(4_800 * 0.036, 6);
    expect(charged / 6_000).toBeGreaterThan(0.4);
    expect(isChargedMinijob(s, first)).toBe(false);
    expect(isChargedMinijob(s, second)).toBe(true);
    // Only the exempt one counts towards the monthly limit.
    expect(minijobMonthlyPay(s)).toBe(400);
    // Added to the job, but without unemployment insurance.
    const time = computeTime(s);
    const alone = germanAssessment(auto(state()), time).amounts;
    const together = germanAssessment(s, time).amounts;
    expect(together.unemployment).toBeCloseTo(alone.unemployment, 6);
    expect(together.pension).toBeCloseTo(alone.pension + 6_000 * 0.093, 6);

    // Its place in the list does not make it the main job.
    s.earnings.reverse();
    expect(taxesOf(s)[2]).toBe(job);

    // Without a job all mini-jobs stay exempt, up to the limit for all together.
    s.earnings = s.earnings.filter((e) => e.type === "minijob");
    expect(s.earnings.some((e) => isChargedMinijob(s, e))).toBe(false);
    expect(minijobMonthlyPay(s)).toBe(900);
  });

  it("splits the taxes into parts that add up with several mini-jobs next to a job", () => {
    const s = auto(
      withMore({ type: "minijob", yearlyGross: 6_000 }, { type: "minijob", yearlyGross: 4_800 }),
    );
    const taxes = breakdownOf(s).groups.find((g) => g.group === "taxes");
    const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
    expect(sum(taxes!.children.map((c) => c.yearly))).toBeCloseTo(taxes!.yearly, 6);
    expect(sum(taxesOf(s))).toBeCloseTo(taxes!.yearly, 6);
    // Pension: the job and the charged mini-job at 9.3 %, the exempt one at 3.6 %.
    const pension = taxes!.children.find((c) => c.id === "tax:pension");
    expect(pension?.yearly).toBeCloseTo((64_000 + 4_800) * 0.093 + 6_000 * 0.036, 6);
  });

  it("never shows negative taxes, but passes the saving to the source before", () => {
    const s = auto(withMore({ type: "job", yearlyGross: 0, commuteKm: 50 }));
    const time = computeTime(s);
    const [alone] = taxesOf(auto(state()));
    const shares = germanShares(s, time);
    const [first, second] = s.earnings.map((e) => shares.get(e.id)!);
    expect(second.tax).toBe(0);
    expect(second.passedOn).toBeGreaterThan(500);
    expect(first.received).toBe(second.passedOn);
    expect(first.tax).toBeCloseTo(alone - second.passedOn, 6);
    expect(taxesOf(s)).toEqual([first.tax, 0]);
    expect(first.tax).toBeCloseTo(germanAssessment(s, time).total, 6);
  });

  it("adds up small jobs and mini-jobs (§8 Abs. 2 SGB IV)", () => {
    const small = (job: number, ...minis: number[]) => {
      const s = auto(
        withMore(...minis.map((m) => ({ type: "minijob", yearlyGross: m * 12 }) as const)),
      );
      Object.assign(s.earnings[0], { yearlyGross: job * 12, bonus: 0 });
      return s;
    };
    const total = (s: AppState) => taxesOf(s).reduce((a, b) => a + b, 0);
    const oneJob = total(small(1_000));
    // Together above the limit: all are charged like one job, with unemployment insurance.
    const s = small(500, 500);
    expect(smallJobsAddUp(s)).toBe(true);
    expect(isChargedMinijob(s, s.earnings[1])).toBe(true);
    expect(total(s)).toBeCloseTo(oneJob, 6);
    expect(total(small(300, 400, 300))).toBeCloseTo(oneJob, 6);
    // Together within the limit, or next to a real job: exempt as before.
    expect(total(small(300, 200))).toBeCloseTo(200 * 12 * 0.036, 6);
    const main = small(1_000, 500);
    expect(smallJobsAddUp(main)).toBe(false);
    expect(total(main)).toBeCloseTo(oneJob + 500 * 12 * 0.036, 6);
  });

  it("keeps figures that no rate can express when switching the calculation off", () => {
    const cases: [Partial<Earning>[], (s: AppState) => void][] = [
      // Deductions as high as the gross.
      [[], (s) => (s.expenses.deductible[0].amount = 64_000)],
      // The first job's deductions exceed it; the rest belongs to the second one.
      [
        [{ yearlyGross: 40_000 }],
        (s) => Object.assign(s.earnings[0], { yearlyGross: 10_000, bonus: 0 }),
      ],
      // A premium above the pay.
      [
        [{ type: "selfEmployed", yearlyGross: 60_000 }],
        (s) => {
          Object.assign(s.earnings[0], { yearlyGross: 0, bonus: 0 });
          Object.assign(s.germanTax!, { health: "private", privatePremium: 900 });
        },
      ],
    ];
    for (const [more, patch] of cases) {
      const s = auto(withMore(...more));
      s.germanTax = defaultGermanTax(2026);
      s.expenses.deductible = [
        { id: "d", name: "", amount: 12_000, frequency: "yearly", category: "workExpenses" },
      ];
      patch(s);
      const before = taxesOf(s);
      setTaxAuto(s, false);
      taxesOf(s).forEach((v, i) => expect(v).toBeCloseTo(before[i], 2));
    }
  });

  it("raises the taxes with a higher manual share, also with deductions", () => {
    const s = auto(state());
    s.expenses.deductible = [
      { id: "d", name: "", amount: 10_000, frequency: "yearly", category: "workExpenses" },
    ];
    const [before] = taxesOf(s);
    const share = (before / 64_000) * 100;
    setTaxFigure(s, s.earnings[0], "percent", share + 0.5);
    expect(s.taxAuto).toBe(false);
    expect(taxesOf(s)[0]).toBeCloseTo(before + 0.005 * 64_000, 6);
  });

  it("keeps the taxes of the other sources when one gets a manual figure or another unit", () => {
    const s = auto(withMore({ type: "selfEmployed", yearlyGross: 40_000 }));
    Object.assign(s.earnings[0], { yearlyGross: 20_000, bonus: 0 });
    s.expenses.deductible = [
      { id: "d", name: "", amount: 1_500, frequency: "monthly", category: "basePension" },
    ];
    const other = taxesOf(s)[1];
    setTaxFigure(s, s.earnings[0], "percent", 9);
    expect(taxesOf(s)[0]).toBeCloseTo(1_800, 6);
    expect(taxesOf(s)[1]).toBeCloseTo(other, 6);

    const manual = withMore({ type: "selfEmployed", yearlyGross: 40_000 });
    manual.expenses.deductible = s.expenses.deductible;
    for (const e of manual.earnings) e.taxRate = 30;
    const before = taxesOf(manual);
    for (const unit of ["amount", "percent"] as const) {
      setTaxUnit(manual, manual.earnings[0], unit);
      expect(manual.earnings[0].taxUnit).toBe(unit);
      taxesOf(manual).forEach((v, i) => expect(v).toBeCloseTo(before[i], 6));
    }
  });

  it("forgets an old fixed amount of a source without income", () => {
    const s = auto(
      withMore({ type: "other", yearlyGross: 0, taxUnit: "amount", taxAmount: 3_000 }),
    );
    setTaxAuto(s, false);
    expect(taxesOf(s)[1]).toBe(0);
  });

  it("finds the gross for a net that turns an exempt mini-job into a charged one", () => {
    const s = auto(withMore({ type: "minijob", yearlyGross: 3_000, showNet: true }));
    Object.assign(s.earnings[0], { yearlyGross: 3_600, bonus: 0 });
    const time = computeTime(s);
    const e = s.earnings[1];
    e.yearlyGross = yearlyGrossFor("month", 500, s, time, e)!;
    expect(payPer("month", s, time, e)).toBeCloseTo(500, 2);
  });

  it("splits a fixed tax amount between pay and hidden bonus", () => {
    const s = state((x) => {
      Object.assign(x.earnings[0], { taxUnit: "amount", taxAmount: 16_000, showNet: true });
      x.earnings[0].withBonus = false; // 60,000 of 64,000
    });
    const [e] = s.earnings;
    const time = computeTime(s);
    expect(payPer("year", s, time, e)).toBeCloseTo(60_000 - 15_000, 6);
    expect(yearlyGrossFor("year", 45_000, s, time, e)).toBeCloseTo(60_000, 6);
  });

  it("ignores a bonus kept from a job after changing the type", () => {
    const s = state();
    setEarningType(s.earnings[0], "capital");
    expect(breakdownOf(s).basis).toBe(60_000);
    expect(s.earnings[0].taxRate).toBe(26.375);
  });

  it("refuses data without any earnings", () => {
    expect(() => parseAppState({ ...state(), earnings: [] })).toThrow(/earnings/);
  });
});

describe("state validation", () => {
  /** The state as version 2 stored it: one salary, and its commute with the tax settings. */
  const version2 = (s: AppState) => {
    const { earnings, germanTax, taxAuto, ...rest } = s;
    const { hasChildren: _h, ...oldTax } = germanTax ?? defaultGermanTax(2026);
    const {
      id,
      name: _n,
      type: _t,
      commuteKm,
      pensionExempt: _p,
      equityFund: _e,
      ...salary
    } = earnings[0];
    return {
      ...rest,
      money: { ...salary, taxAuto, germanTax: germanTax && { ...oldTax, commuteKm } },
      view: {
        ...s.view,
        collapsed: s.view.collapsed.map((x) => (x === id ? "earnings" : x)),
      },
    };
  };
  /** The state as version 1 stored it: bare, and without purchase dates. */
  const version1 = (s: AppState) => ({
    ...version2(s),
    expenses: {
      ...s.expenses,
      oneOff: s.expenses.oneOff.map(({ purchased: _purchased, ...item }) => item),
    },
  });
  /** Equal apart from the id a migrated salary gets. */
  const withoutId = (s: AppState) => ({
    ...s,
    earnings: s.earnings.map((e) => ({ ...e, id: "" })),
  });

  it("migrates older data step by step and refuses unknown versions", () => {
    const s = state();
    expect(migrateAppState(s, DATA_VERSION)).toBe(s);
    expect(withoutId(parseAppState(migrateAppState(version1(s), 1)))).toEqual(withoutId(s));
    expect(migrateAppState("garbage", 1)).toBe("garbage");
    expect(() => migrateAppState(s, 0)).toThrow(/No migration/);
  });

  it("turns the salary of older data into the first earnings, with everything set before", () => {
    const s = state((x) => {
      Object.assign(x.earnings[0], {
        yearlyGross: 71_000,
        taxUnit: "amount",
        commuteKm: 12,
      });
      x.taxAuto = true;
      x.germanTax = { ...defaultGermanTax(2026, "BY"), hasChildren: true, children: 2 };
      x.view.collapsed = ["time", x.earnings[0].id];
    });
    const migrated = parseStoredState({ version: 2, data: version2(s) });
    expect(migrated.earnings).toEqual([{ ...s.earnings[0], id: migrated.earnings[0].id }]);
    expect(migrated.taxAuto).toBe(true);
    expect(migrated.germanTax).toEqual(s.germanTax);
    expect(migrated.view.collapsed).toEqual(["time", migrated.earnings[0].id]);
    expect(yearlyTaxes(migrated, computeTime(migrated))).toBe(yearlyTaxes(s, computeTime(s)));
  });

  it("switches the calculation on for all earnings if it was on for any (version 3)", () => {
    const { taxAuto: _, ...rest } = state((x) => void x.earnings.push(newEarning("capital")));
    const version3 = (...auto: boolean[]) => ({
      version: 3,
      data: { ...rest, earnings: rest.earnings.map((e, i) => ({ ...e, taxAuto: auto[i] })) },
    });
    expect(parseStoredState(version3(false, true)).taxAuto).toBe(true);
    expect(parseStoredState(version3(false, false))).toEqual({ ...rest, taxAuto: false });
  });

  it("takes over from the number of children whether there are any (version 4)", () => {
    const version4 = (children: number) => {
      const { hasChildren: _, ...germanTax } = { ...defaultGermanTax(2026), children };
      return { version: 4, data: { ...state(), germanTax } };
    };
    expect(parseStoredState(version4(2)).germanTax).toMatchObject({
      hasChildren: true,
      children: 2,
    });
    expect(parseStoredState(version4(0)).germanTax?.hasChildren).toBe(false);
    expect(parseStoredState({ version: 4, data: state() }).germanTax).toBeNull();
  });

  it("calculates the child benefit of data without that setting (version 5)", () => {
    const s = state((x) => void x.earnings.push(newEarning("taxFree")));
    const earnings = s.earnings.map(({ calculated: _calculated, ...e }) => e);
    expect(parseStoredState({ version: 5, data: { ...s, earnings } })).toEqual(s);
  });

  it("stores the data version and reads data stored before there was one", () => {
    const s = state();
    const stored: unknown = JSON.parse(JSON.stringify(toStoredState(s)));
    expect(stored).toMatchObject({ version: DATA_VERSION });
    expect(parseStoredState(stored)).toEqual(s);
    expect(withoutId(parseStoredState(version1(s)))).toEqual(withoutId(s));
    expect(() => parseStoredState({ version: DATA_VERSION + 1, data: s })).toThrow(/newer/);
  });

  it("accepts the default state and rejects broken data", () => {
    const s = state();
    expect(parseAppState(JSON.parse(JSON.stringify(s)))).toEqual(s);
    expect(() =>
      parseAppState({ ...s, earnings: [{ ...s.earnings[0], yearlyGross: -1 }] }),
    ).toThrow(/yearlyGross|too small|>=0/i);
    expect(() => parseAppState({ ...s, time: { ...s.time, region: "XX" } })).toThrow(
      /region|option|expected/i,
    );
  });
});

describe("work week", () => {
  const MO_TH8_FR4 = [null, 8, 8, 8, 8, 4, null];

  it("computes exact yearly hours for uneven weeks", () => {
    const t = computeTime(
      state((s) => {
        s.time.weekHours = [...MO_TH8_FR4];
      }),
    );
    expect(t.hoursPerWeek).toBe(36);
    expect(t.hoursPerDay).toBeCloseTo(7.2, 9);
    expect(t.workDaysPerYear.value).toBe(223);
    // 2026: Mon–Thu 209 days × 8 + 52 Fridays × 4 − holidays (52 h) − 30 vacation × 7.2
    expect(t.workHoursPerYear).toBeCloseTo(1672 + 208 - 52 - 216, 6);
  });

  it("scales all work days to a new weekly total, keeping days off", () => {
    expect(withWeeklyHours(MO_TH8_FR4, 18)).toEqual([null, 4, 4, 4, 4, 2, null]);
    expect(withWeeklyHours(standardWeek(5, 0), 40)).toEqual(standardWeek(5, 8));
  });

  it("adds and removes days Monday-first", () => {
    expect(setDayCount(standardWeek(5, 8), 6)).toEqual(standardWeek(6, 8));
    expect(setDayCount(standardWeek(5, 8), 3)).toEqual(standardWeek(3, 8));
    const tueThu = [null, null, 6, null, 6, null, null];
    expect(setDayCount(tueThu, 3)).toEqual([null, 6, 6, null, 6, null, null]);
    expect(setDayCount(tueThu, 1)).toEqual([null, null, 6, null, null, null, null]);
    expect(setDayCount(tueThu, 0)).toEqual([null, null, 6, null, null, null, null]);
  });

  it("recognises standard weeks", () => {
    expect(isStandardWeek(standardWeek(5, 8))).toBe(true);
    expect(isStandardWeek(MO_TH8_FR4)).toBe(false);
    expect(isStandardWeek([null, null, 8, 8, 8, 8, 8])).toBe(false);
    expect(averageDayHours(MO_TH8_FR4)).toBeCloseTo(7.2, 9);
  });
});

describe("currency scale", () => {
  it("knows typical salaries and falls back to EUR", () => {
    expect(typicalYearlySalary("eur")).toBe(54_000);
    expect(typicalYearlySalary("KRW")).toBeGreaterThan(10_000_000);
    expect(typicalYearlySalary("kr")).toBe(54_000);
  });
});

describe("preferred locale", () => {
  it("picks the first supported browser language", () => {
    expect(preferredLocale(["ja-JP", "fr-CA", "en-US"])).toBe("fr-CA");
    expect(preferredLocale(["en-GB", "de-DE"])).toBe("en-GB");
    expect(preferredLocale(["ja-JP"])).toBe("ja-JP");
    expect(preferredLocale([])).toBe("en");
  });

  it("maps browser tags to UI languages, including Norwegian to Bokmål", () => {
    expect(languageOf("pt-BR")).toBe("pt");
    expect(languageOf("no")).toBe("nb");
    expect(languageOf("nn-NO")).toBe("nb");
    expect(languageOf("zh-CN")).toBeUndefined();
  });

  it("derives language, region and sample names from it", () => {
    const s = createDefaultState(preferredLocale(["zh-CH", "de-CH"]), new Date("2026-06-01"));
    expect(s.settings.language).toBe("de");
    expect(s.time.region).toBe("CH");
    expect(s.expenses.recurring[0].name).toBe("Miete");
  });
});
