import { describe, expect, it } from "vitest";
import {
  TAX_YEARS,
  ageRelief,
  computeGermanTax,
  disabilityAllowance,
  incomeTaxTariff,
  reasonableBurden,
  splittingTariff,
  taxYearFor,
  type GermanTaxInput,
} from "./germanTax";
import { defaultGermanTax, type GermanState, type GermanTaxSettings } from "./model";

function input(
  gross: number,
  patch: Partial<GermanTaxSettings> = {},
  more: Partial<GermanTaxInput> = {},
): GermanTaxInput {
  return {
    gross,
    year: 2026,
    workDays: 220,
    settings: { ...defaultGermanTax(2026), ...patch },
    ...more,
  };
}

describe("income tax tariff (§32a EStG)", () => {
  for (const [year, { tariff }] of Object.entries(TAX_YEARS)) {
    it(`is continuous across the zone boundaries in ${year}`, () => {
      for (const edge of [tariff.basic, tariff.zone2End, tariff.zone3End, tariff.zone4End]) {
        const below = incomeTaxTariff(edge, tariff);
        const above = incomeTaxTariff(edge + 1, tariff);
        expect(above - below).toBeGreaterThanOrEqual(0);
        expect(above - below).toBeLessThanOrEqual(2);
      }
    });

    it(`is zero up to the basic allowance and has a 45 % top rate in ${year}`, () => {
      expect(incomeTaxTariff(tariff.basic, tariff)).toBe(0);
      expect(incomeTaxTariff(tariff.basic + 100, tariff)).toBeGreaterThan(0);
      const top = incomeTaxTariff(400_000, tariff);
      expect(incomeTaxTariff(410_000, tariff) - top).toBeCloseTo(4_500, -1);
    });
  }

  it("taxes a couple like two halves (splitting)", () => {
    const { tariff } = TAX_YEARS[2026];
    expect(splittingTariff(80_000, tariff)).toBe(2 * incomeTaxTariff(40_000, tariff));
    expect(splittingTariff(80_000, tariff)).toBeLessThan(incomeTaxTariff(80_000, tariff));
  });

  it("falls back to the nearest year with known figures", () => {
    expect(taxYearFor(2026)).toMatchObject({ year: 2026, exact: true });
    expect(taxYearFor(2010)).toMatchObject({ year: 2024, exact: false });
  });
});

describe("allowances", () => {
  it("stages the reasonable burden per bracket", () => {
    // 15,340 × 5 % + (30,000 − 15,340) × 6 %
    expect(reasonableBurden(30_000, false, 0)).toBeCloseTo(767 + 879.6, 6);
    expect(reasonableBurden(30_000, false, 3)).toBeCloseTo(300, 6);
  });

  it("looks up the disability allowance by degree", () => {
    expect(disabilityAllowance(0)).toBe(0);
    expect(disabilityAllowance(50)).toBe(1_140);
    expect(disabilityAllowance(55)).toBe(1_140);
    expect(disabilityAllowance(100)).toBe(2_840);
  });

  it("declines the age relief by cohort", () => {
    expect(ageRelief(2005)).toEqual({ share: 0.4, cap: 1_900 });
    expect(ageRelief(2020).cap).toBe(760);
    expect(ageRelief(2058).share).toBeCloseTo(0, 10);
  });
});

describe("German taxes and social security", () => {
  it("computes employee social security up to the ceilings", () => {
    const r = computeGermanTax(input(60_000));
    // 7.3 % + half of the 2.9 % average additional contribution
    expect(r.amounts.health).toBeCloseTo(60_000 * 0.0875, 6);
    // 1.8 % + 0.6 % childless surcharge (age 35)
    expect(r.amounts.care).toBeCloseTo(60_000 * 0.024, 6);
    expect(r.amounts.pension).toBeCloseTo(60_000 * 0.093, 6);
    expect(r.amounts.unemployment).toBeCloseTo(60_000 * 0.013, 6);

    const high = computeGermanTax(input(200_000));
    expect(high.amounts.health).toBeCloseTo(TAX_YEARS[2026].social.healthCeiling * 0.0875, 6);
    expect(high.amounts.pension).toBeCloseTo(TAX_YEARS[2026].social.pensionCeiling * 0.093, 6);
  });

  it("applies care insurance discounts for children and the Saxony rule", () => {
    const care = (patch: Partial<GermanTaxSettings>, state: GermanState = "NW") =>
      computeGermanTax(input(50_000, { ...patch, state })).rates.careEmployee;
    expect(care({ children: 0 })).toBeCloseTo(2.4, 10);
    expect(care({ children: 1 })).toBeCloseTo(1.8, 10);
    expect(care({ children: 3 })).toBeCloseTo(1.3, 10);
    expect(care({ children: 7 })).toBeCloseTo(0.8, 10);
    expect(care({ children: 1 }, "SN")).toBeCloseTo(2.3, 10);
    // No childless surcharge below 23
    expect(care({ birthYear: 2006 })).toBeCloseTo(1.8, 10);
  });

  it("derives taxable income from wage minus deductions", () => {
    const r = computeGermanTax(input(60_000));
    expect(r.workExpenses).toBe(1_230);
    expect(r.totalIncome).toBe(58_770);
    expect(r.taxableIncome).toBe(
      Math.floor(58_770 - r.pensionDeduction - r.healthDeduction - r.otherSpecialExpenses),
    );
    expect(r.amounts.incomeTax).toBe(incomeTaxTariff(r.taxableIncome, TAX_YEARS[2026].tariff));
    expect(r.amounts.soli).toBe(0);
    expect(r.amounts.churchTax).toBe(0);
  });

  it("uses the commuting allowance when above the lump sum", () => {
    const r = computeGermanTax(input(60_000, { commuteKm: 30 }));
    expect(r.commute).toBeCloseTo(220 * 30 * 0.38, 6);
    expect(r.workExpenses).toBeCloseTo(r.commute, 6);
  });

  it("lowers the tax with deductions and joint assessment", () => {
    const base = computeGermanTax(input(70_000)).amounts.incomeTax;
    const pension = computeGermanTax(
      input(70_000, {}, { deductions: [{ category: "basePension", yearly: 3_000 }] }),
    ).amounts.incomeTax;
    expect(pension).toBeLessThan(base);
    const married = computeGermanTax(input(70_000, { filing: "married", partnerIncome: 0 }));
    expect(married.amounts.incomeTax).toBeLessThan(base);
    expect(married.jointTaxableIncome).toBe(married.taxableIncome);
  });

  it("charges solidarity surcharge and church tax on high incomes", () => {
    const r = computeGermanTax(input(150_000, { churchTax: true, state: "BY" }));
    expect(r.amounts.soli).toBeGreaterThan(0);
    expect(r.amounts.soli).toBeLessThanOrEqual(r.amounts.incomeTax * 0.055 + 1e-6);
    expect(r.rates.churchTax).toBe(8);
    expect(r.amounts.churchTax).toBeGreaterThan(0);
  });

  it("caps the private health insurance subsidy", () => {
    const r = computeGermanTax(input(90_000, { health: "private", privatePremium: 800 }));
    expect(r.privateSubsidy).toBeCloseTo(4_800, 6);
    expect(r.amounts.health).toBeCloseTo(4_800, 6);
    expect(r.amounts.care).toBe(0);
  });

  it("uses the 2027 social security figures", () => {
    const childless = computeGermanTax(input(50_000, {}, { year: 2027 }));
    expect(childless.exactYear).toBe(true);
    expect(childless.rates.careEmployee).toBeCloseTo(2.7, 10);
    const pkv = computeGermanTax(
      input(100_000, { health: "private", privatePremium: 2_000 }, { year: 2027 }),
    );
    // Maximum employer subsidy: 557.81 (health) + 114.75 (care) per month
    expect(pkv.privateSubsidy / 12).toBeCloseTo(557.8125 + 114.75, 6);
    // Income tax tariff of 2026 continues by law
    expect(TAX_YEARS[2027].tariff).toEqual(TAX_YEARS[2026].tariff);
  });

  it("totals all components", () => {
    const r = computeGermanTax(input(60_000, { churchTax: true }));
    const sum = Object.values(r.amounts).reduce((a, b) => a + b, 0);
    expect(r.total).toBeCloseTo(sum, 6);
    expect(r.total / 60_000).toBeGreaterThan(0.3);
    expect(r.total / 60_000).toBeLessThan(0.45);
  });
});
