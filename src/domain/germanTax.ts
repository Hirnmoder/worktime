/**
 * German annual income tax assessment (Einkommensteuerveranlagung) for an
 * employee, plus the employee's share of social security contributions.
 *
 * Simplifications (documented in the UI as an estimate):
 * - Income is wages only; the partner's income enters as taxable income (zvE).
 * - Kinderfreibetrag: full amount for married couples, half otherwise; the
 *   Günstigerprüfung against Kindergeld is applied.
 * - Private health insurance premiums count fully as basic coverage.
 * - Riester contributions are deducted without the allowance (Zulage) check.
 * - Church tax paid is deducted as a special expense (steady state).
 */
import type { DeductionCategory, GermanTaxSettings } from "./model";

interface TariffParams {
  /** Grundfreibetrag. */
  basic: number;
  /** Upper bounds of zone 2 and zone 3. */
  zone2End: number;
  zone3End: number;
  /** Zone 2: (a2·y + b2)·y, y = (zvE − basic) / 10,000. */
  a2: number;
  b2: number;
  /** Zone 3: (a3·z + b3)·z + c3, z = (zvE − zone2End) / 10,000. */
  a3: number;
  b3: number;
  c3: number;
  /** Zone 4: 0.42·zvE − c4 up to zone4End; zone 5: 0.45·zvE − c5. */
  zone4End: number;
  c4: number;
  c5: number;
}

export interface YearParams {
  tariff: TariffParams;
  /** Solidaritätszuschlag Freigrenze (single; doubled for joint assessment). */
  soliExemption: number;
  /** Kinderfreibetrag + BEA-Freibetrag per child, both parents combined. */
  childAllowance: number;
  /** Kindergeld per child and month. */
  childBenefit: number;
  /** Arbeitnehmer-Pauschbetrag. */
  workLumpSum: number;
  /** Entlastungsbetrag für Alleinerziehende: base and per additional child. */
  singleParentBase: number;
  singleParentPerChild: number;
  /** Entfernungspauschale per km for km 1–20 and from km 21. */
  commuteRate: number;
  commuteRateFar: number;
  /** Höchstbetrag Altersvorsorgeaufwendungen (single). */
  pensionDeductionCap: number;
  /** Riester (§10a) maximum special-expense deduction. */
  riesterMax: number;
  /** Kinderbetreuungskosten: deductible share and maximum per child. */
  childcareShare: number;
  childcareMaxPerChild: number;
  /** Social security figures for the year. */
  social: {
    /** Beitragsbemessungsgrenze health/care insurance (yearly). */
    healthCeiling: number;
    /** Beitragsbemessungsgrenze pension/unemployment insurance (yearly), west / east. */
    pensionCeiling: number;
    pensionCeilingEast: number;
    /** Average Zusatzbeitrag in %. */
    healthExtraAverage: number;
    /** Total care insurance rate in % (without childless surcharge). */
    careRate: number;
    /** Childless surcharge on care insurance in % (employee only), from age 23. */
    careChildlessSurcharge: number;
    /** Versicherungspflichtgrenze (JAEG): above it, private insurance is possible. */
    privateThreshold: number;
  };
}

const COMMON_SOCIAL = {
  /** General health insurance rate in % (half each). */
  healthRate: 14.6,
  /** Pension insurance rate in % (half each). */
  pensionRate: 18.6,
  /** Unemployment insurance rate in % (half each). */
  unemploymentRate: 2.6,
  /** Age from which the childless surcharge on care insurance applies. */
  careChildlessAge: 23,
  /** Care insurance discount per child from the 2nd to the 5th child under 25. */
  careChildDiscount: 0.25,
  /** Saxony: employee pays this much more of the care rate (Buß- und Bettag). */
  careSaxonyExtra: 0.5,
} as const;

const COMMON_TAX = {
  soliRate: 0.055,
  /** Soli phase-in: at most 11.9 % of the tax above the exemption. */
  soliPhaseIn: 0.119,
  /** Sonderausgaben-Pauschbetrag per person. */
  specialLumpSum: 36,
  /** Cap of other provident expenses (sonstige Vorsorgeaufwendungen) for employees. */
  insuranceCap: 1_900,
  /** Krankengeld reduction of statutory health contributions in the deduction. */
  sickPayReduction: 0.04,
  /** Donations: at most this share of the Gesamtbetrag der Einkünfte. */
  donationsShare: 0.2,
} as const;

/** Behinderten-Pauschbetrag by degree of disability (§33b EStG, since 2021). */
const DISABILITY_ALLOWANCE: Record<number, number> = {
  20: 384,
  30: 620,
  40: 860,
  50: 1_140,
  60: 1_440,
  70: 1_780,
  80: 2_120,
  90: 2_460,
  100: 2_840,
};

/**
 * Yearly figures, verified Dec 2026 against §32a/§10/§24a EStG (gesetze-im-internet.de),
 * the SV-Rechengrößenverordnungen (BMAS/DRV) and the BMG average Zusatzbeitrag notices.
 */
export const TAX_YEARS: Record<number, YearParams> = {
  2024: {
    tariff: {
      basic: 11_784,
      zone2End: 17_005,
      zone3End: 66_760,
      a2: 954.8,
      b2: 1_400,
      a3: 181.19,
      b3: 2_397,
      c3: 991.21,
      zone4End: 277_825,
      c4: 10_636.31,
      c5: 18_971.06,
    },
    soliExemption: 18_130,
    childAllowance: 9_540,
    childBenefit: 250,
    workLumpSum: 1_230,
    singleParentBase: 4_260,
    singleParentPerChild: 240,
    commuteRate: 0.3,
    commuteRateFar: 0.38,
    pensionDeductionCap: 27_566,
    riesterMax: 2_100,
    childcareShare: 2 / 3,
    childcareMaxPerChild: 4_000,
    social: {
      healthCeiling: 62_100,
      pensionCeiling: 90_600,
      pensionCeilingEast: 89_400,
      healthExtraAverage: 1.7,
      careRate: 3.4,
      careChildlessSurcharge: 0.6,
      privateThreshold: 69_300,
    },
  },
  2025: {
    tariff: {
      basic: 12_096,
      zone2End: 17_443,
      zone3End: 68_480,
      a2: 932.3,
      b2: 1_400,
      a3: 176.64,
      b3: 2_397,
      c3: 1_015.13,
      zone4End: 277_825,
      c4: 10_911.92,
      c5: 19_246.67,
    },
    soliExemption: 19_950,
    childAllowance: 9_600,
    childBenefit: 255,
    workLumpSum: 1_230,
    singleParentBase: 4_260,
    singleParentPerChild: 240,
    commuteRate: 0.3,
    commuteRateFar: 0.38,
    pensionDeductionCap: 29_344,
    riesterMax: 2_100,
    childcareShare: 0.8,
    childcareMaxPerChild: 4_800,
    social: {
      healthCeiling: 66_150,
      pensionCeiling: 96_600,
      pensionCeilingEast: 96_600,
      healthExtraAverage: 2.5,
      careRate: 3.6,
      careChildlessSurcharge: 0.6,
      privateThreshold: 73_800,
    },
  },
  2026: {
    tariff: {
      basic: 12_348,
      zone2End: 17_799,
      zone3End: 69_878,
      a2: 914.51,
      b2: 1_400,
      a3: 173.1,
      b3: 2_397,
      c3: 1_034.87,
      zone4End: 277_825,
      c4: 11_135.63,
      c5: 19_470.38,
    },
    soliExemption: 20_350,
    childAllowance: 9_756,
    childBenefit: 259,
    workLumpSum: 1_230,
    singleParentBase: 4_260,
    singleParentPerChild: 240,
    commuteRate: 0.38,
    commuteRateFar: 0.38,
    pensionDeductionCap: 30_826,
    riesterMax: 2_100,
    childcareShare: 0.8,
    childcareMaxPerChild: 4_800,
    social: {
      healthCeiling: 69_750,
      pensionCeiling: 101_400,
      pensionCeilingEast: 101_400,
      healthExtraAverage: 2.9,
      careRate: 3.6,
      careChildlessSurcharge: 0.6,
      privateThreshold: 77_400,
    },
  },
  /**
   * 2027: social security per SV-Rechengrößen-VO 2027 and the care reform (PNOG,
   * passed by the Bundesrat on 18.12.2026: care ceiling aligned with health,
   * childless surcharge 0.9 pp). Income tax: the 2027 reform (BT-Drs. 21/8235) is
   * not enacted yet, so the 2026 tariff and allowances continue by law. Riester:
   * Altersvorsorgereformgesetz caps the deduction at 1,800 € (plus allowance).
   */
  2027: {
    tariff: {
      basic: 12_348,
      zone2End: 17_799,
      zone3End: 69_878,
      a2: 914.51,
      b2: 1_400,
      a3: 173.1,
      b3: 2_397,
      c3: 1_034.87,
      zone4End: 277_825,
      c4: 11_135.63,
      c5: 19_470.38,
    },
    soliExemption: 20_350,
    childAllowance: 9_756,
    childBenefit: 259,
    workLumpSum: 1_230,
    singleParentBase: 4_260,
    singleParentPerChild: 240,
    commuteRate: 0.38,
    commuteRateFar: 0.38,
    pensionDeductionCap: 32_308,
    riesterMax: 1_800,
    childcareShare: 0.8,
    childcareMaxPerChild: 4_800,
    social: {
      healthCeiling: 76_500,
      pensionCeiling: 106_200,
      pensionCeilingEast: 106_200,
      healthExtraAverage: 2.9,
      careRate: 3.6,
      careChildlessSurcharge: 0.9,
      privateThreshold: 84_150,
    },
  },
};

const KNOWN_YEARS = Object.keys(TAX_YEARS)
  .map(Number)
  .toSorted((a, b) => a - b);

/** Parameters for `year`, or the nearest year with known parameters. */
export function taxYearFor(year: number): { year: number; params: YearParams; exact: boolean } {
  const used = KNOWN_YEARS.reduce((best, y) =>
    Math.abs(y - year) < Math.abs(best - year) ? y : best,
  );
  return { year: used, params: TAX_YEARS[used], exact: used === year };
}

/**
 * Altersentlastungsbetrag (§24a EStG) for wages: share and cap, fixed by the
 * year following the 64th birthday. Declines 1.6 pp/76 € a year to 2020,
 * then 0.8 pp/38 € to 2022 and, after the Wachstumschancengesetz, 0.4 pp/19 €.
 */
export function ageRelief(firstYear: number): { share: number; cap: number } {
  if (firstYear <= 2005) return { share: 0.4, cap: 1_900 };
  if (firstYear <= 2020) {
    const n = firstYear - 2005;
    return { share: (40 - 1.6 * n) / 100, cap: 1_900 - 76 * n };
  }
  if (firstYear <= 2022) {
    const n = firstYear - 2020;
    return { share: (16 - 0.8 * n) / 100, cap: 760 - 38 * n };
  }
  const n = firstYear - 2022;
  return { share: Math.max(0, 14.4 - 0.4 * n) / 100, cap: Math.max(0, 684 - 19 * n) };
}

/** §32a EStG: income tax for a taxable income (Grundtabelle), in whole euros. */
export function incomeTaxTariff(zvE: number, t: TariffParams): number {
  const x = Math.floor(Math.max(0, zvE));
  let tax: number;
  if (x <= t.basic) tax = 0;
  else if (x <= t.zone2End) {
    const y = (x - t.basic) / 10_000;
    tax = (t.a2 * y + t.b2) * y;
  } else if (x <= t.zone3End) {
    const z = (x - t.zone2End) / 10_000;
    tax = (t.a3 * z + t.b3) * z + t.c3;
  } else if (x <= t.zone4End) tax = 0.42 * x - t.c4;
  else tax = 0.45 * x - t.c5;
  return Math.floor(tax);
}

/** Income tax under joint assessment (Splittingverfahren). */
export function splittingTariff(zvE: number, t: TariffParams): number {
  return 2 * incomeTaxTariff(Math.floor(Math.max(0, zvE)) / 2, t);
}

/**
 * Zumutbare Belastung (§33 Abs. 3 EStG), staged per income bracket (BFH VI R 75/14).
 * Columns: single without children, married without children, 1–2 children, 3+ children.
 */
export function reasonableBurden(income: number, married: boolean, children: number): number {
  const column = children >= 3 ? 3 : children >= 1 ? 2 : married ? 1 : 0;
  const rates = [
    [5, 4, 2, 1],
    [6, 5, 3, 1],
    [7, 6, 4, 2],
  ];
  const brackets = [15_340, 51_130, Number.POSITIVE_INFINITY];
  let burden = 0;
  let lower = 0;
  for (const [i, upper] of brackets.entries()) {
    const part = Math.min(income, upper) - lower;
    if (part <= 0) break;
    burden += (part * rates[i][column]) / 100;
    lower = upper;
  }
  return burden;
}

export function disabilityAllowance(degree: number): number {
  const steps = Object.keys(DISABILITY_ALLOWANCE)
    .map(Number)
    .filter((d) => d <= degree);
  return steps.length > 0 ? DISABILITY_ALLOWANCE[Math.max(...steps)] : 0;
}

/** Church tax rate: 8 % in Bavaria and Baden-Württemberg, 9 % elsewhere. */
export function churchTaxRate(state: string): number {
  return state === "BY" || state === "BW" ? 0.08 : 0.09;
}

/** East German states (incl. no part of Berlin) for the 2024 pension ceiling. */
const EAST_STATES = new Set(["BB", "MV", "SN", "ST", "TH"]);

export const TAX_COMPONENTS = [
  "incomeTax",
  "soli",
  "churchTax",
  "health",
  "care",
  "pension",
  "unemployment",
] as const;
export type TaxComponent = (typeof TAX_COMPONENTS)[number];

export interface GermanTaxResult {
  /** Year whose parameters were used and whether it matches the requested one. */
  paramsYear: number;
  exactYear: boolean;
  params: YearParams;
  /** Yearly amounts per component (employee share). */
  amounts: Record<TaxComponent, number>;
  total: number;
  /** Details for the explanation table. */
  age: number;
  workExpenses: number;
  commute: number;
  ageRelief: number;
  singleParentRelief: number;
  /** Gesamtbetrag der Einkünfte. */
  totalIncome: number;
  pensionDeduction: number;
  healthDeduction: number;
  otherSpecialExpenses: number;
  extraordinary: number;
  disabilityAllowance: number;
  /** Own taxable income (zvE) and, for joint assessment, the couple's. */
  taxableIncome: number;
  jointTaxableIncome: number | null;
  /** Kinderfreibetrag used in the assessment (0 if Kindergeld is better). */
  childAllowanceUsed: number;
  /** Rates actually applied, in %. */
  rates: {
    healthEmployee: number;
    healthExtra: number;
    careEmployee: number;
    pensionEmployee: number;
    unemploymentEmployee: number;
    churchTax: number;
  };
  /** Ceilings applied (yearly). */
  healthCeiling: number;
  pensionCeiling: number;
  /** Employer subsidy for private health insurance (yearly). */
  privateSubsidy: number;
  /** Gross is below the threshold for private health insurance. */
  belowPrivateThreshold: boolean;
}

export interface GermanTaxInput {
  /** Yearly gross wage. */
  gross: number;
  year: number;
  /** Work days per year (commuting). */
  workDays: number;
  settings: GermanTaxSettings;
  /** Tax-deductible expenses as yearly amounts. */
  deductions?: readonly { category: DeductionCategory; yearly: number }[];
}

export function computeGermanTax({
  gross: grossInput,
  year,
  workDays,
  settings: s,
  deductions = [],
}: GermanTaxInput): GermanTaxResult {
  const sumCategory = (category: DeductionCategory) =>
    deductions.filter((d) => d.category === category).reduce((acc, d) => acc + d.yearly, 0);
  const { year: paramsYear, params: p, exact } = taxYearFor(year);
  const { state } = s;
  const gross = Math.max(0, grossInput);
  const social = { ...COMMON_SOCIAL, ...p.social };
  const married = s.filing === "married";
  const age = year - s.birthYear;
  const children = s.children;

  /* ---- social security (employee share) ---- */
  const healthBase = Math.min(gross, social.healthCeiling);
  const pensionCeiling = EAST_STATES.has(state) ? social.pensionCeilingEast : social.pensionCeiling;
  const pensionBase = Math.min(gross, pensionCeiling);

  const healthExtra = s.healthExtraRate ?? social.healthExtraAverage;
  const healthEmployeeRate = social.healthRate / 2 + healthExtra / 2;
  const saxony = state === "SN";
  let careEmployeeRate = social.careRate / 2 + (saxony ? social.careSaxonyExtra : 0);
  if (children === 0 && age >= social.careChildlessAge)
    careEmployeeRate += social.careChildlessSurcharge;
  if (children >= 2) careEmployeeRate -= social.careChildDiscount * (Math.min(children, 5) - 1);
  const careEmployerRate = social.careRate / 2 - (saxony ? social.careSaxonyExtra : 0);

  let health = 0;
  let care = 0;
  let privateSubsidy = 0;
  if (s.health === "public") {
    health = (healthBase * healthEmployeeRate) / 100;
    care = (healthBase * careEmployeeRate) / 100;
  } else {
    const premium = s.privatePremium * 12;
    const maxSubsidy =
      (social.healthCeiling * (social.healthRate / 2 + social.healthExtraAverage / 2)) / 100 +
      (social.healthCeiling * careEmployerRate) / 100;
    privateSubsidy = Math.min(premium / 2, maxSubsidy);
    health = premium - privateSubsidy;
  }
  const pensionEmployeeRate = social.pensionRate / 2;
  const unemploymentEmployeeRate = social.unemploymentRate / 2;
  const pension = (pensionBase * pensionEmployeeRate) / 100;
  const unemployment = (pensionBase * unemploymentEmployeeRate) / 100;

  /* ---- income ---- */
  const perDayKm = Math.min(s.commuteKm, 20) * p.commuteRate;
  const perDayFar = Math.max(0, s.commuteKm - 20) * p.commuteRateFar;
  const commute = Math.max(0, workDays) * (perDayKm + perDayFar);
  const workExpenses = Math.min(
    gross,
    Math.max(p.workLumpSum, commute + sumCategory("workExpenses")),
  );
  const wageIncome = gross - workExpenses;

  const relief = ageRelief(s.birthYear + 65);
  const ageReliefAmount = s.birthYear + 64 < year ? Math.min(relief.share * gross, relief.cap) : 0;
  const singleParentRelief =
    s.filing === "singleParent" && children > 0
      ? p.singleParentBase + p.singleParentPerChild * (children - 1)
      : 0;
  const totalIncome = Math.max(0, wageIncome - ageReliefAmount - singleParentRelief);

  /* ---- special expenses (Sonderausgaben) ---- */
  const employerPension = pension; // equal split
  const basePension = sumCategory("basePension");
  const pensionDeduction = Math.max(
    0,
    Math.min(pension + employerPension + basePension, p.pensionDeductionCap) - employerPension,
  );
  const basicHealth =
    s.health === "public" ? health * (1 - COMMON_TAX.sickPayReduction) + care : health;
  const healthDeduction = Math.max(
    basicHealth,
    Math.min(COMMON_TAX.insuranceCap, basicHealth + unemployment + sumCategory("insurance")),
  );
  const riester = Math.min(sumCategory("riester"), p.riesterMax);
  const childcare = Math.min(
    sumCategory("childcare") * p.childcareShare,
    p.childcareMaxPerChild * children,
  );
  const donations = Math.min(sumCategory("donations"), COMMON_TAX.donationsShare * totalIncome);

  /* ---- extraordinary burdens ---- */
  const extraordinaryCosts = sumCategory("extraordinary");
  const extraordinary = Math.max(
    0,
    extraordinaryCosts - reasonableBurden(totalIncome, married, children),
  );
  const disability = disabilityAllowance(s.disability);

  /* ---- tax, iterating church tax as a special expense ---- */
  const share = married ? 1 : 0.5;
  const childAllowance = p.childAllowance * share * children;
  const childBenefitOffset = p.childBenefit * 12 * share * children;
  const tariff = (zvE: number) =>
    married ? splittingTariff(zvE, p.tariff) : incomeTaxTariff(zvE, p.tariff);
  const churchRate = s.churchTax ? churchTaxRate(state) : 0;

  let churchTax = 0;
  let result = {
    incomeTax: 0,
    soli: 0,
    churchTax: 0,
    otherSpecial: 0,
    zvE: 0,
    joint: null as number | null,
    allowanceUsed: 0,
  };
  for (let i = 0; i < 4; i++) {
    const otherSpecial = Math.max(
      COMMON_TAX.specialLumpSum,
      riester + childcare + donations + sumCategory("special") + churchTax,
    );
    const zvE = Math.max(
      0,
      Math.floor(
        totalIncome -
          pensionDeduction -
          healthDeduction -
          otherSpecial -
          extraordinary -
          disability,
      ),
    );
    const joint = married ? zvE + s.partnerIncome : zvE;
    const ownShare = joint > 0 ? zvE / joint : 0;

    const plain = tariff(joint);
    const withAllowance = tariff(joint - childAllowance);
    const allowanceBetter = children > 0 && plain - withAllowance > childBenefitOffset;
    const assessed = allowanceBetter ? withAllowance + childBenefitOffset : plain;

    // Soli and church tax always use the tax after child allowances (§51a EStG).
    const exemption = p.soliExemption * (married ? 2 : 1);
    const soliJoint =
      withAllowance <= exemption
        ? 0
        : Math.min(
            withAllowance * COMMON_TAX.soliRate,
            (withAllowance - exemption) * COMMON_TAX.soliPhaseIn,
          );
    const churchJoint = withAllowance * churchRate;

    churchTax = churchJoint * ownShare;
    result = {
      incomeTax: assessed * ownShare,
      soli: soliJoint * ownShare,
      churchTax,
      otherSpecial,
      zvE,
      joint: married ? joint : null,
      allowanceUsed: allowanceBetter ? childAllowance : 0,
    };
  }

  const amounts: Record<TaxComponent, number> = {
    incomeTax: result.incomeTax,
    soli: result.soli,
    churchTax: result.churchTax,
    health,
    care,
    pension,
    unemployment,
  };
  return {
    paramsYear,
    exactYear: exact,
    params: p,
    amounts,
    total: TAX_COMPONENTS.reduce((acc, k) => acc + amounts[k], 0),
    age,
    workExpenses,
    commute,
    ageRelief: ageReliefAmount,
    singleParentRelief,
    totalIncome,
    pensionDeduction,
    healthDeduction,
    otherSpecialExpenses: result.otherSpecial,
    extraordinary,
    disabilityAllowance: disability,
    taxableIncome: result.zvE,
    jointTaxableIncome: result.joint,
    childAllowanceUsed: result.allowanceUsed,
    rates: {
      healthEmployee: s.health === "public" ? healthEmployeeRate : 0,
      healthExtra,
      careEmployee: s.health === "public" ? careEmployeeRate : 0,
      pensionEmployee: pensionEmployeeRate,
      unemploymentEmployee: unemploymentEmployeeRate,
      churchTax: churchRate * 100,
    },
    healthCeiling: social.healthCeiling,
    pensionCeiling,
    privateSubsidy,
    belowPrivateThreshold: gross <= social.privateThreshold,
  };
}
