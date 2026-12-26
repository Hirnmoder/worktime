import { describe, expect, it } from "vitest";
import {
  TAX_YEARS,
  ageRelief,
  capitalTaxRates,
  computeGermanTax,
  contributionBases,
  disabilityAllowance,
  incomeTaxTariff,
  minijobContributions,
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
    expect(care({})).toBeCloseTo(2.4, 10);
    expect(care({ hasChildren: true, children: 1 })).toBeCloseTo(1.8, 10);
    expect(care({ hasChildren: true, children: 3 })).toBeCloseTo(1.3, 10);
    expect(care({ hasChildren: true, children: 7 })).toBeCloseTo(0.8, 10);
    expect(care({ hasChildren: true, children: 1 }, "SN")).toBeCloseTo(2.3, 10);
    // Parents of grown-up children pay no surcharge either; without children the count is ignored.
    expect(care({ hasChildren: true, children: 0 })).toBeCloseTo(1.8, 10);
    expect(care({ hasChildren: false, children: 3 })).toBeCloseTo(2.4, 10);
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
    const r = computeGermanTax(input(60_000, {}, { commuteKms: [30] }));
    expect(r.commute).toBeCloseTo(220 * 30 * 0.38, 6);
    expect(r.workExpenses).toBeCloseTo(r.commute, 6);
  });

  it("sets work expenses above the wage off against other income", () => {
    const with60 = computeGermanTax(input(3_000, {}, { otherIncome: 60_000, commuteKms: [60] }));
    const with90 = computeGermanTax(input(3_000, {}, { otherIncome: 60_000, commuteKms: [90] }));
    expect(with60.workExpenses).toBeGreaterThan(3_000);
    expect(with90.total).toBeLessThan(with60.total);
    // The lump sum alone never makes a loss.
    expect(computeGermanTax(input(500)).workExpenses).toBe(500);
  });

  it("knows no employer subsidy within the mini-job limit", () => {
    const own = { health: "private", privatePremium: 400 } as const;
    expect(computeGermanTax(input(7_200, own)).privateSubsidy).toBe(0);
    expect(computeGermanTax(input(7_300, own)).privateSubsidy).toBeGreaterThan(0);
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

  describe("investment income (§32d EStG)", () => {
    const capital = (
      yearly: number,
      equityFund = false,
      patch: Partial<GermanTaxSettings> = {},
      gross = 60_000,
    ) => {
      const settings = input(gross, patch, {
        employed: gross > 0,
        capital: [{ yearly, equityFund }],
      });
      return computeGermanTax(settings);
    };

    it("taxes gains above the saver's allowance at 25 % plus soli", () => {
      expect(capital(1_000).amounts.capitalTax).toBe(0);
      const r = capital(5_000);
      expect(r.amounts.capitalTax).toBeCloseTo(1_000 + 55, 6);
      expect(r.amounts.soli).toBe(0); // the wage alone stays below the exemption
      expect(r.total - computeGermanTax(input(60_000)).total).toBeCloseTo(4_000 * 0.26375, 6);
      expect(capital(5_000, false, { filing: "married" }).capital.saverAllowance).toBe(2_000);
    });

    it("exempts 30 % of equity fund income", () => {
      const r = capital(10_000, true);
      expect(r.capital.taxable).toBeCloseTo(6_000, 6);
      expect(r.amounts.capitalTax).toBeCloseTo(6_000 * 0.26375, 6);
    });

    // Published effective rates; simply adding 25 % × (1 + 5.5 % + 9 %) would give 28.625 %.
    it.each([
      ["none", 0, 25, 26.375],
      ["8 % (BY, BW)", 0.08, 24.51, 27.819],
      ["9 % (elsewhere)", 0.09, 24.45, 27.995],
    ])("has the effective rate for church tax %s", (_, church, flat, total) => {
      const rates = capitalTaxRates(church);
      expect(rates.tax * 100).toBeCloseTo(flat, 2);
      expect(rates.soli).toBeCloseTo(rates.tax * 0.055, 12);
      expect(rates.churchTax).toBeCloseTo(rates.tax * church, 12);
      expect(rates.total * 100).toBeCloseTo(total, 3);
    });

    it("charges church members by their state, apart from the church tax on wages", () => {
      const settings = { churchTax: true, state: "BY" } as const;
      const r = capital(5_000, false, settings);
      expect(r.amounts.capitalTax).toBeCloseTo((4_000 / 4.08) * 1.135, 6);
      expect(r.amounts.churchTax).toBe(computeGermanTax(input(60_000, settings)).amounts.churchTax);
      expect(capital(5_000, false, { ...settings, state: "NW" }).amounts.capitalTax).toBeCloseTo(
        (4_000 / 4.09) * 1.145,
        6,
      );
    });

    it("uses the personal rate where that is cheaper", () => {
      const r = capital(10_000, false, {}, 0);
      expect(r.capital.favourable).toBe(true);
      expect(r.total).toBe(0); // below the basic allowance, and no social security without a job
      expect(capital(200_000, false, {}, 0).capital.favourable).toBe(false);
    });
  });

  it("taxes further income without social security", () => {
    const base = computeGermanTax(input(60_000));
    const r = computeGermanTax(input(60_000, {}, { otherIncome: 10_000 }));
    expect(r.taxableIncome).toBe(base.taxableIncome + 10_000);
    expect(r.amounts.health).toBe(base.amounts.health);
    const alone = computeGermanTax(input(0, {}, { employed: false, otherIncome: 40_000 }));
    expect(alone.total).toBe(alone.amounts.incomeTax);
  });

  it("applies the €36 lump sum without a job, but never to flat-taxed investment income", () => {
    const only = (yearly: number) =>
      computeGermanTax(input(0, {}, { employed: false, capital: [{ yearly, equityFund: false }] }));
    // §2 (5b) EStG: flat-taxed gains are not part of the income special expenses reduce.
    const flat = only(200_000);
    expect(flat.capital.favourable).toBe(false);
    expect(flat.total).toBeCloseTo(199_000 * 0.26375, 6);
    // At the personal rate they are, and §10c EStG does not ask for a job; the €1,230 does.
    const personal = only(20_000);
    expect(personal.capital.favourable).toBe(true);
    expect(personal.workExpenses).toBe(0);
    expect(personal.taxableIncome).toBe(20_000 - 1_000 - 36);
  });

  it("compares the child allowance with Kindergeld for each child", () => {
    const of = (children: number, gross = 64_000) =>
      computeGermanTax(input(gross, { hasChildren: true, children }));
    const { tariff, childAllowance, childBenefit } = TAX_YEARS[2026];
    const used = [1, 2, 3, 4, 5, 8].map((n) => of(n).parts.children.withAllowance);
    // More children never cost an allowance that pays off for fewer.
    expect(used).toEqual(used.toSorted((a, b) => a - b));
    expect(used[0]).toBe(1);

    const r = of(5);
    const { withAllowance, count, allowance } = r.parts.children;
    expect(count).toBe(5);
    expect(allowance).toBe(childAllowance / 2);
    expect(withAllowance).toBeGreaterThan(0);
    expect(withAllowance).toBeLessThan(5);
    expect(r.childAllowanceUsed).toBe(withAllowance * allowance);
    // The count used is the cheapest one.
    const taxWith = (n: number) =>
      incomeTaxTariff(r.taxableIncome - n * allowance, tariff) + n * childBenefit * 6;
    const best = Math.min(...[0, 1, 2, 3, 4, 5].map(taxWith));
    expect(r.amounts.incomeTax).toBeCloseTo(best, 6);
    expect(of(5, 150_000).parts.children.withAllowance).toBe(5);
  });

  it("deducts more insurance where no employer contributes to it", () => {
    const deductions = [{ category: "insurance", yearly: 5_000 }] as const;
    const self = computeGermanTax(
      input(0, {}, { employed: false, otherIncome: 40_000, deductions }),
    );
    expect(self.healthDeduction).toBe(2_800);
    expect(self.parts.health.cap).toBe(2_800);
    const low = computeGermanTax(input(6_000, {}, { deductions }));
    expect(low.healthDeduction).toBe(1_900);
  });

  describe("low wages (Übergangsbereich)", () => {
    it("reduces the contribution bases like the official examples", () => {
      const monthly = (gross: number, year: number) => {
        const { own, total } = contributionBases(gross * 12, TAX_YEARS[year]);
        return [own / 12, total / 12];
      };
      // GKV-Spitzenverband, Grundsätzliche Hinweise of 31 March 2025.
      const [own, total] = monthly(950, 2025);
      expect(own).toBeCloseTo(545.71, 2);
      expect(total).toBeCloseTo(815.9, 1);
      const [own26, total26] = monthly(1_200, 2026);
      expect(own26).toBeCloseTo(854.69, 2);
      expect(total26).toBeCloseTo(1_083.25, 1);
    });

    it("starts at zero above the mini-job limit and ends at the full wage", () => {
      for (const p of Object.values(TAX_YEARS)) {
        expect(contributionBases(p.minijobLimit * 12, p).own).toBe(0);
        expect(contributionBases(p.minijobLimit * 12 + 0.12, p).own).toBeLessThan(1);
        const top = contributionBases(24_000, p);
        expect(top.own).toBeCloseTo(24_000, 6);
        expect(top.total).toBeCloseTo(24_000, 6);
        expect(contributionBases(24_012, p)).toEqual({ own: 24_012, total: 24_012 });
      }
    });

    it("charges contributions of a wage of 1,500 € and says so", () => {
      const r = computeGermanTax(input(18_000));
      const { health, care, pension, unemployment } = r.amounts;
      expect((health + care + pension + unemployment) / 12).toBeCloseTo(280.17, 1);
      expect(r.midijobBase! / 12).toBeCloseTo(1_284.18, 2);
      expect(r.withinMinijobLimit).toBe(false);
      expect(computeGermanTax(input(60_000)).midijobBase).toBeNull();
      expect(computeGermanTax(input(6_000))).toMatchObject({
        withinMinijobLimit: true,
        total: 0,
      });
    });
  });

  it("charges mini-jobs only the pension contribution", () => {
    expect(minijobContributions(7_236, 2026, false).pension).toBeCloseTo(7_236 * 0.036, 6);
    expect(minijobContributions(7_236, 2026, true).pension).toBe(0);
    expect(
      [2024, 2025, 2026, 2027].map((y) => minijobContributions(0, y, true).monthlyLimit),
    ).toEqual([538, 556, 603, 633]);
  });

  it.each([
    ["a plain case", 60_000, {}, []],
    ["church tax and a private pension beyond the maximum", 90_000, { churchTax: true }, [30_000]],
    ["private health insurance", 90_000, { health: "private", privatePremium: 700 }, []],
    ["a low wage with room for other insurance", 6_000, {}, []],
  ] as const)("splits the deductions into parts that add up: %s", (_, gross, patch, base) => {
    const deductions = [
      ...base.map((yearly) => ({ category: "basePension", yearly }) as const),
      { category: "insurance", yearly: 300 },
      { category: "workExpenses", yearly: 400 },
    ] as const;
    const r = computeGermanTax(input(gross, patch, { deductions, commuteKms: [gross / 6_000] }));
    const { work, pension, health, special } = r.parts;
    expect(Math.max(work.lumpSum, work.commute + work.other)).toBeCloseTo(r.workExpenses, 6);
    expect(pension.own + pension.basePension - pension.aboveCap).toBeCloseTo(r.pensionDeduction, 6);
    expect(health.health - health.sickPay + health.care + health.other).toBeCloseTo(
      r.healthDeduction,
      6,
    );
    const { lumpSum, ...actual } = special;
    const sum = Object.values(actual).reduce((a, b) => a + b, 0);
    expect(Math.max(lumpSum, sum)).toBeCloseTo(r.otherSpecialExpenses, 6);
    expect(lumpSum).toBe(36);
  });

  it("totals all components", () => {
    const r = computeGermanTax(input(60_000, { churchTax: true }));
    const sum = Object.values(r.amounts).reduce((a, b) => a + b, 0);
    expect(r.total).toBeCloseTo(sum, 6);
    expect(r.total / 60_000).toBeGreaterThan(0.3);
    expect(r.total / 60_000).toBeLessThan(0.45);
  });
});

describe("income entered for the partner", () => {
  const married = (partnerIncome: number) => ({ filing: "married", partnerIncome }) as const;

  it("counts when the flat tax is compared with the personal rate", () => {
    const capital = [{ yearly: 12_000, equityFund: false }];
    const none = { employed: false, capital };
    const rich = computeGermanTax(input(0, married(100_000), none));
    expect(rich.capital.favourable).toBe(false);
    expect(rich.amounts.capitalTax).toBeCloseTo(10_000 * 0.26375, 0);
    expect(computeGermanTax(input(0, married(0), none)).capital.favourable).toBe(true);
  });

  it("raises the burden that is reasonable for extraordinary expenses", () => {
    const deductions = [{ category: "extraordinary", yearly: 6_000 }] as const;
    const of = (partnerIncome: number) =>
      computeGermanTax(input(30_000, married(partnerIncome), { deductions })).extraordinary;
    expect(of(0)).toBeGreaterThan(4_000);
    expect(of(100_000)).toBe(0);
  });

  it("leaves both caps of the pension contributions to a single earner", () => {
    const deductions = [{ category: "basePension", yearly: 30_000 }] as const;
    const of = (partnerIncome: number) =>
      computeGermanTax(input(120_000, married(partnerIncome), { deductions })).pensionDeduction;
    expect(of(0)).toBeGreaterThan(39_000);
    expect(of(50_000)).toBeLessThan(22_000);
  });
});

describe("private health insurance", () => {
  const net = (gross: number) =>
    gross - computeGermanTax(input(gross, { health: "private", privatePremium: 700 })).total;

  it("is subsidised by no more than the contributions to the statutory one", () => {
    const of = (gross: number) =>
      computeGermanTax(input(gross, { health: "private", privatePremium: 700 })).privateSubsidy;
    expect(of(90_000)).toBe(4_200);
    expect(of(24_000)).toBeCloseTo(24_000 * (0.073 + 0.0145 + 0.018), 0);
  });

  it("does not make the net pay jump at the mini-job limit", () => {
    expect(net(7_300) - net(7_230)).toBeLessThan(1_000);
  });
});

describe("work after the retirement age", () => {
  const of = (birthYear: number, year: number, gross = 40_000, more = {}) =>
    computeGermanTax({
      ...input(gross, { birthYear }, more),
      year,
    });

  it("leaves 24,000 a year free of income tax since 2026 (Aktivrente)", () => {
    const r = of(1958, 2026);
    expect(r.activePension).toBe(24_000);
    expect(r.amounts.incomeTax).toBeLessThan(300);
    expect(of(1958, 2025).activePension).toBe(0);
    expect(of(1960, 2026).activePension).toBe(0);
    expect(of(1958, 2026, 10_000).activePension).toBe(10_000);
    // Pension and health insurance are still due, unemployment insurance is not.
    expect(r.amounts.pension).toBeGreaterThan(3_000);
    expect(r.amounts.health).toBeGreaterThan(3_000);
    expect(r.amounts.unemployment).toBe(0);
  });

  it("does not apply to mini-jobs and other income", () => {
    const mini = of(1958, 2026, 7_000, { minijobGross: 7_000 });
    expect(mini.activePension).toBe(0);
    const other = of(1958, 2026, 0, { employed: false, otherIncome: 40_000 });
    expect(other.activePension).toBe(0);
    expect(other.amounts.incomeTax).toBeGreaterThan(5_000);
  });

  it("deducts only the expenses that go with the taxable part of the pay", () => {
    const km = { commuteKms: [50] };
    const [young, old] = [of(1980, 2026, 48_000, km), of(1958, 2026, 48_000, km)];
    expect(old.workExpenses).toBeCloseTo(young.workExpenses / 2, 5);
  });
});
