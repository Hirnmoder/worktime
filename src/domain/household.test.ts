import { describe, expect, it } from "vitest";
import {
  addPartnerJob,
  changeEarningType,
  computeBreakdown,
  computeTime,
  earningTaxes,
  germanAssessment,
  germanShares,
  isHousehold,
  isJointlyAssessed,
  partnerNet,
  setTaxAuto,
  yearlyGrossFor,
  yearlyTaxes,
} from "./compute";
import { duplicateEarning } from "./duplicate";
import {
  TAX_YEARS,
  computeCouple,
  computeGermanTax,
  incomeTaxTariff,
  splittingTariff,
  type GermanTaxInput,
} from "./germanTax";
import {
  createDefaultState,
  defaultGermanTax,
  migrateAppState,
  newEarning,
  parseAppState,
  type AppState,
  type Earning,
  type GermanTaxSettings,
} from "./model";

const input = (
  gross: number,
  patch: Partial<GermanTaxSettings> = {},
  more: Partial<GermanTaxInput> = {},
): GermanTaxInput => ({
  gross,
  year: 2026,
  workDays: 220,
  settings: { ...defaultGermanTax(2026), filing: "married", ...patch },
  ...more,
});

function household(
  own: number,
  partner: number,
  tax: Partial<GermanTaxSettings> = {},
  ...further: Partial<Earning>[]
): AppState {
  const s = createDefaultState("de-DE", new Date("2026-06-01T12:00:00Z"), "de");
  s.earnings = [
    { ...newEarning("job"), yearlyGross: own },
    { ...newEarning("partnerJob"), yearlyGross: partner },
    ...further.map((e) => ({ ...newEarning(e.type ?? "job"), ...e })),
  ];
  s.taxAuto = true;
  s.germanTax = { ...defaultGermanTax(2026, "BY"), filing: "married", taxClass: 4, ...tax };
  return s;
}
const taxesOf = (s: AppState, i: number) => earningTaxes(s, computeTime(s), s.earnings[i]);

describe("joint assessment of a couple", () => {
  const { tariff } = TAX_YEARS[2026];

  it("divides exactly the tax of the splitting tariff by the taxable incomes", () => {
    const { own, partner } = computeCouple(input(70_000), input(30_000));
    const joint = own.taxableIncome + partner.taxableIncome;
    expect(own.jointTaxableIncome).toBe(joint);
    expect(partner.jointTaxableIncome).toBe(joint);
    expect(own.amounts.incomeTax + partner.amounts.incomeTax).toBeCloseTo(
      splittingTariff(joint, tariff),
      6,
    );
    expect(own.amounts.incomeTax / partner.amounts.incomeTax).toBeCloseTo(
      own.taxableIncome / partner.taxableIncome,
      9,
    );
  });

  it("charges social security to each on their own, with their own ceilings", () => {
    const { own, partner } = computeCouple(input(150_000), input(30_000));
    const alone = (gross: number) => computeGermanTax(input(gross, { filing: "single" })).amounts;
    for (const c of ["pension", "health", "care", "unemployment"] as const) {
      expect(own.amounts[c]).toBeCloseTo(alone(150_000)[c], 6);
      expect(partner.amounts[c]).toBeCloseTo(alone(30_000)[c], 6);
    }
  });

  it("does not depend on who is who", () => {
    const patch = { churchTax: true, hasChildren: true, children: 2 };
    const a = computeCouple(input(90_000, patch), input(25_000, patch));
    const b = computeCouple(input(25_000, patch), input(90_000, patch));
    expect(a.own.total).toBeCloseTo(b.partner.total, 0);
    expect(a.partner.total).toBeCloseTo(b.own.total, 0);
  });

  it("costs the same as two single people if both earn the same", () => {
    const { own, partner } = computeCouple(input(50_000), input(50_000));
    const single = computeGermanTax(input(50_000, { filing: "single" }));
    expect(own.total).toBeCloseTo(single.total, 0);
    expect(partner.total).toBeCloseTo(single.total, 0);
  });

  it("taxes each at the own tariff if they are not married", () => {
    const { own, partner } = computeCouple(
      input(70_000, { filing: "single" }),
      input(30_000, { filing: "single" }),
    );
    for (const r of [own, partner]) {
      expect(r.jointTaxableIncome).toBeNull();
      expect(r.amounts.incomeTax).toBeCloseTo(incomeTaxTariff(r.taxableIncome, tariff), 6);
    }
  });

  it("lets deductions beyond the own income lower the partner's tax", () => {
    const deductions = [{ category: "donations" as const, yearly: 10_000 }];
    const without = computeCouple(input(0), input(80_000));
    const after = computeCouple(input(0, {}, { deductions }), input(80_000));
    expect(after.own.taxableIncome).toBe(0);
    expect(after.partner.total).toBeLessThan(without.partner.total - 2_000);
  });

  it("doubles the cap for retirement savings, whoever pays them", () => {
    const cap = TAX_YEARS[2026].pensionDeductionCap;
    const deductions = [{ category: "basePension" as const, yearly: 60_000 }];
    const { own, partner } = computeCouple(input(90_000, {}, { deductions }), input(30_000));
    // With the employers' shares, which are free of tax anyway.
    const deducted = own.pensionDeduction + partner.pensionDeduction;
    const employers = (90_000 + 30_000) * 0.093;
    expect(deducted + employers).toBeCloseTo(2 * cap, 0);
  });

  it("charges church tax only on the share of the member", () => {
    const { own, partner } = computeCouple(input(60_000, { churchTax: true }), input(60_000));
    expect(own.amounts.churchTax).toBeGreaterThan(0);
    expect(partner.amounts.churchTax).toBe(0);
  });
});

describe("household", () => {
  it("adds up both incomes and all taxes", () => {
    const s = household(68_000, 30_000, { churchTax: true, hasChildren: true, children: 1 });
    const time = computeTime(s);
    const b = computeBreakdown(s, time);
    expect(isHousehold(s) && isJointlyAssessed(s)).toBe(true);
    expect(b.basis).toBe(98_000);
    const taxes = b.groups.find((g) => g.group === "taxes")!;
    expect(taxes.children.reduce((acc, c) => acc + c.yearly, 0)).toBeCloseTo(taxes.yearly, 6);
    expect(taxesOf(s, 0) + taxesOf(s, 1)).toBeCloseTo(taxes.yearly, 6);
    expect(partnerNet(s, time)).toBeCloseTo(30_000 - taxesOf(s, 1), 6);
  });

  it("uses the personal data of the partner for their job only", () => {
    const s = household(68_000, 30_000);
    const [own, partner] = [taxesOf(s, 0), taxesOf(s, 1)];
    s.germanTax!.partner.healthExtraRate = 4.5;
    expect(taxesOf(s, 1)).toBeGreaterThan(partner);
    // The deductible contributions lower the tax of both a little.
    expect(taxesOf(s, 0)).toBeLessThanOrEqual(own);
    expect(own - taxesOf(s, 0)).toBeLessThan(50);
  });

  it("splits several sources of each person without a remainder", () => {
    const s = household(
      68_000,
      22_000,
      {},
      { type: "partnerJob", yearlyGross: 9_000 },
      { type: "capital", yearlyGross: 6_000 },
      { type: "selfEmployed", yearlyGross: 5_000 },
    );
    const time = computeTime(s);
    for (const person of ["self", "partner"] as const) {
      const shares = [...germanShares(s, time, person).values()];
      expect(shares.reduce((acc, x) => acc + x.tax, 0)).toBeCloseTo(
        germanAssessment(s, time, person).total,
        4,
      );
    }
  });

  it("finds the gross for a net pay of the partner", () => {
    const s = household(68_000, 30_000);
    const time = computeTime(s);
    const e = s.earnings[1];
    e.showNet = true;
    e.yearlyGross = yearlyGrossFor("month", 1_800, s, time, e)!;
    expect((e.yearlyGross - earningTaxes(s, time, e)) / 12).toBeCloseTo(1_800, 1);
  });

  it("does not mix up the partner's job with a mini-job of the user", () => {
    const s = household(0, 6_000, {}, { type: "minijob", yearlyGross: 6_000 });
    s.earnings.shift();
    expect(taxesOf(s, 1)).toBeCloseTo(6_000 * 0.036, 6);
  });

  it("keeps the taxes when switching to manual rates", () => {
    const s = household(68_000, 30_000);
    const before = yearlyTaxes(s, computeTime(s));
    setTaxAuto(s, false);
    expect(yearlyTaxes(s, computeTime(s))).toBeCloseTo(before, 4);
    expect(isJointlyAssessed(s)).toBe(false);
  });

  it("turns the known taxable income of the partner into a job", () => {
    const s = household(68_000, 0, { partnerIncome: 24_000 });
    s.earnings.pop();
    const own = taxesOf(s, 0);
    addPartnerJob(s);
    expect(s.germanTax!.partnerIncome).toBe(0);
    expect(s.earnings[1].yearlyGross).toBeGreaterThan(28_000);
    expect(Math.abs(taxesOf(s, 0) - own)).toBeLessThan(15);
  });

  it("does not count the partner twice if another source becomes their job", () => {
    const s = household(68_000, 0, { partnerIncome: 24_000 });
    s.earnings[1] = { ...newEarning("other"), yearlyGross: 30_000 };
    changeEarningType(s, s.earnings[1], "partnerJob");
    expect(s.germanTax!.partnerIncome).toBe(0);
  });

  it("copies a job of the partner as another one of theirs", () => {
    const s = household(68_000, 30_000);
    duplicateEarning(s, s.earnings[1].id);
    expect(s.earnings.map((e) => e.type)).toEqual(["job", "partnerJob", "partnerJob"]);
  });

  it("reads older data, with the user's data as the first guess for the partner", () => {
    const s = household(68_000, 30_000, { churchTax: true, birthYear: 1980 });
    const { partner: _, ...germanTax } = s.germanTax!;
    const old = { ...s, earnings: [s.earnings[0]], germanTax };
    const parsed = parseAppState(migrateAppState(structuredClone(old), 6));
    expect(parsed.germanTax!.partner).toMatchObject({ churchTax: true, birthYear: 1980 });
    expect(taxesOf(parsed, 0)).toBe(taxesOf({ ...s, earnings: [s.earnings[0]] }, 0));
  });
});
