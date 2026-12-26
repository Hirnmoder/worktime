/**
 * German annual income tax assessment (Einkommensteuerveranlagung) for an
 * employee, plus the employee's share of social security contributions. Further
 * income (self-employment, rent, investment income) is assessed together with the wage.
 *
 * Simplifications (documented in the UI as an estimate):
 * - The partner's income enters as taxable income (zvE).
 * - Self-employment, rent and other income: income tax only, no social security.
 * - A second mini-job next to a job is taxed individually, not at 20 % by the employer.
 * - Tax-free income does not raise the tax rate (no Progressionsvorbehalt).
 * - Kinderfreibetrag: full amount for married couples, half otherwise; the
 *   Günstigerprüfung against Kindergeld is applied.
 * - Private health insurance premiums count fully as basic coverage.
 * - Riester contributions are deducted without the allowance (Zulage) check.
 * - Church tax paid is deducted as a special expense (steady state).
 * - Wages up to the mini-job limit are free of contributions, whatever they are called.
 * - The retirement age is reached at the end of a year (see pastRetirementAge); the pension and
 *   health contributions of employed pensioners are not reduced.
 * - The reduced contributions of the Übergangsbereich (Midijob) follow the average month and
 *   also apply where they legally would not, e.g. to apprentices.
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
  /** Geringfügigkeitsgrenze: monthly earnings limit of mini-jobs. */
  minijobLimit: number;
  /** Arbeitnehmer-Pauschbetrag. */
  workLumpSum: number;
  /** Aktivrente (§3 Nr. 21 EStG): tax-free wages after the retirement age, per year. */
  activePension: number;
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
    /** Factor F of the Übergangsbereich (§20 Abs. 2a SGB IV), published for each year. */
    midijobFactor: number;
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
  /**
   * Cap of other provident expenses (sonstige Vorsorgeaufwendungen, §10 Abs. 4 EStG):
   * lower where an employer contributes to health insurance.
   */
  insuranceCapEmployed: 1_900,
  insuranceCap: 2_800,
  /** Krankengeld reduction of statutory health contributions in the deduction. */
  sickPayReduction: 0.04,
  /** Sparer-Pauschbetrag per person (§20 Abs. 9 EStG, since 2023). */
  saverAllowance: 1_000,
  /** Tax-free share of equity fund income (Teilfreistellung, §20 InvStG). */
  equityExemption: 0.3,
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
    minijobLimit: 538,
    workLumpSum: 1_230,
    activePension: 0,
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
      midijobFactor: 0.6846,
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
    minijobLimit: 556,
    workLumpSum: 1_230,
    activePension: 0,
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
      midijobFactor: 0.6683,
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
    minijobLimit: 603,
    workLumpSum: 1_230,
    activePension: 24_000,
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
      midijobFactor: 0.6619,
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
    minijobLimit: 633,
    workLumpSum: 1_230,
    activePension: 24_000,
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
      // Provisional: (14.6 + 2.9 + 15) / 42.3 under the new definition for 2027.
      midijobFactor: 0.7683,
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

/**
 * Whether the statutory retirement age (Regelaltersgrenze) was reached before `year`. It is
 * 66 years for those born in 1958, rising by two months a year to 67 for 1964. Only the year of
 * birth is known, so the year in which it is reached counts as before it.
 */
export const pastRetirementAge = (birthYear: number, year: number): boolean =>
  year > birthYear + (birthYear <= 1958 ? 66 : 67);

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

/** Entfernungspauschale for a year of commuting `km` one way. */
export function commuteAllowance(km: number, workDays: number, p: YearParams): number {
  return (
    Math.max(0, workDays) *
    (Math.min(km, 20) * p.commuteRate + Math.max(0, km - 20) * p.commuteRateFar)
  );
}

/** Church tax rate: 8 % in Bavaria and Baden-Württemberg, 9 % elsewhere. */
export function churchTaxRate(state: string): number {
  return state === "BY" || state === "BW" ? 0.08 : 0.09;
}

/** Employers of (commercial) mini-jobs pay 15 % pension insurance; the employee pays the rest. */
const MINIJOB_EMPLOYER_PENSION = 15;

/**
 * Mini-job: the employer pays the flat taxes and contributions, the employee only
 * the rest of the pension insurance rate, unless exempt.
 */
export function minijobContributions(gross: number, year: number, pensionExempt: boolean) {
  const { year: paramsYear, params, exact } = taxYearFor(year);
  const pensionRate = pensionExempt ? 0 : COMMON_SOCIAL.pensionRate - MINIJOB_EMPLOYER_PENSION;
  return {
    paramsYear,
    exactYear: exact,
    monthlyLimit: params.minijobLimit,
    pensionRate,
    pension: (Math.max(0, gross) * pensionRate) / 100,
  };
}

/**
 * Tax on investment income as shares of the taxable amount (§32d Abs. 1 EStG). Church
 * tax is deductible, which the law builds into the rate: income tax is e / (4 + k)
 * instead of 25 %. Soli (5.5 %, without any exemption here) and church tax are
 * charged on that. Total: 26.375 %, with 8 % church tax 27.819 %, with 9 % 27.995 %.
 */
export function capitalTaxRates(churchRate: number) {
  const tax = 1 / (4 + churchRate);
  const soli = tax * COMMON_TAX.soliRate;
  const churchTax = tax * churchRate;
  return { tax, soli, churchTax, total: tax + soli + churchTax };
}

/** Upper end of the Übergangsbereich (Midijob): monthly pay, since 2023. */
export const MIDIJOB_LIMIT = 2_000;

/**
 * What social security contributions are charged on (§20 Abs. 2a SGB IV), per year. Just above
 * the mini-job limit employees pay contributions on (almost) nothing, rising to their full pay
 * at MIDIJOB_LIMIT. The `total` base, on which both shares together are charged, is reduced less.
 */
export function contributionBases(gross: number, p: YearParams): { own: number; total: number } {
  const lower = p.minijobLimit;
  const monthly = gross / 12;
  if (monthly > MIDIJOB_LIMIT) return { own: gross, total: gross };
  if (monthly <= lower) return { own: 0, total: 0 };
  const f = p.social.midijobFactor;
  const span = MIDIJOB_LIMIT - lower;
  const above = monthly - lower;
  return {
    own: (MIDIJOB_LIMIT / span) * above * 12,
    total: (f * lower + (MIDIJOB_LIMIT / span - (lower / span) * f) * above) * 12,
  };
}

/** East German states (incl. no part of Berlin) for the 2024 pension ceiling. */
const EAST_STATES = new Set(["BB", "MV", "SN", "ST", "TH"]);

/** Parts of the taxes; `capitalTax` is the flat tax including its soli and church tax. */
export const TAX_COMPONENTS = [
  "incomeTax",
  "soli",
  "churchTax",
  "capitalTax",
  "health",
  "care",
  "pension",
  "unemployment",
] as const;
export type TaxComponent = (typeof TAX_COMPONENTS)[number];

export interface GermanTaxResult {
  /** The income assessed: wages, other taxable income and investment income. */
  wages: number;
  otherIncome: number;
  capital: {
    gross: number;
    /** Tax-free part of equity fund income (Teilfreistellung). */
    partialExemption: number;
    /** Saver's allowance (Sparer-Pauschbetrag) used. */
    saverAllowance: number;
    taxable: number;
    /** Flat tax and its surcharges as shares of the taxable amount. */
    rates: ReturnType<typeof capitalTaxRates>;
    /** Taxed at the personal rate, because it is lower (Günstigerprüfung). */
    favourable: boolean;
  };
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
  /** Wages that are tax-free after the retirement age (Aktivrente). */
  activePension: number;
  ageRelief: number;
  singleParentRelief: number;
  /** Gesamtbetrag der Einkünfte. */
  totalIncome: number;
  pensionDeduction: number;
  healthDeduction: number;
  otherSpecialExpenses: number;
  /** What the three deductions above are made of; the parts add up to them. */
  parts: {
    work: {
      /** Actual expenses: commuting allowance and entered ones. */
      commute: number;
      other: number;
      /** Deducted instead of the actual expenses unless they are higher. */
      lumpSum: number;
    };
    pension: {
      /** Own share of the statutory pension insurance. */
      own: number;
      basePension: number;
      /** Not deductible: beyond `cap`, which includes the employer's share. */
      aboveCap: number;
      cap: number;
    };
    health: {
      health: number;
      /** Not deductible: the part of statutory health insurance that pays for sick pay. */
      sickPay: number;
      care: number;
      /** Unemployment and other insurance, as far as there is room below `cap`. */
      other: number;
      cap: number;
    };
    special: {
      /** Actual expenses, as far as deductible. */
      riester: number;
      childcare: number;
      donations: number;
      other: number;
      churchTax: number;
      /** Deducted instead of the actual expenses if these are lower (§10c EStG). */
      lumpSum: number;
    };
    children: {
      /** Children under 25, and for how many of them the allowance beats Kindergeld. */
      count: number;
      withAllowance: number;
      /** Allowance per child. */
      allowance: number;
    };
  };
  extraordinary: number;
  disabilityAllowance: number;
  /** What the assessment of the spouse needs to know. */
  forSpouse: SpouseFigures;
  /** Own taxable income (zvE) and, for joint assessment, the couple's. */
  taxableIncome: number;
  jointTaxableIncome: number | null;
  /** Kinderfreibetrag used in the assessment (0 if Kindergeld is better for every child). */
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
  /** Reduced contributions (Midijob): the yearly pay that the own ones are charged on. */
  midijobBase: number | null;
  /** The wage is so low that it would usually be a mini-job. */
  withinMinijobLimit: boolean;
}

/** Figures of one spouse that count in the joint assessment of the other. */
export interface SpouseFigures {
  /** Taxable income; negative where the deductions exceed the income. */
  taxable: number;
  /** Gesamtbetrag der Einkünfte. */
  totalIncome: number;
  /** Contributions to the statutory pension insurance with the employer's share. */
  pension: number;
  churchRate: number;
}

export interface GermanTaxInput {
  /** Yearly gross wage, all jobs together. */
  gross: number;
  /** Part of `gross` from mini-jobs, which are never subject to unemployment insurance. */
  minijobGross?: number;
  /** False without any job: then there are no social security contributions. */
  employed?: boolean;
  /** One-way commuting distances in km, one per job. */
  commuteKms?: readonly number[];
  /** Profit from self-employment, rent and other income taxed at the personal rate. */
  otherIncome?: number;
  /** Investment income by source. */
  capital?: readonly { yearly: number; equityFund: boolean }[];
  year: number;
  /** Work days per year (commuting). */
  workDays: number;
  settings: GermanTaxSettings;
  /** Tax-deductible expenses as yearly amounts. */
  deductions?: readonly { category: DeductionCategory; yearly: number }[];
  /** The spouse if their income is known in detail (see computeCouple); married only. */
  spouse?: SpouseFigures;
}

/**
 * Two people of one household. If married, they are assessed jointly, and each bears the
 * part of the income tax that goes with the own taxable income; else each on their own.
 * Social security is always charged on each person's own pay.
 */
export function computeCouple(
  own: GermanTaxInput,
  partner: GermanTaxInput,
): { own: GermanTaxResult; partner: GermanTaxResult } {
  if (own.settings.filing !== "married") {
    const alone = { ...partner.settings, filing: "single", partnerIncome: 0 } as const;
    return {
      own: computeGermanTax(own),
      partner: computeGermanTax({ ...partner, settings: alone }),
    };
  }
  let partnerResult = computeGermanTax(partner);
  let ownResult = computeGermanTax({ ...own, spouse: partnerResult.forSpouse });
  // Each one's church tax lowers the taxable income of both: repeat until that settles.
  for (let i = 0; i < 8; i++) {
    const before = partnerResult.forSpouse.taxable + ownResult.forSpouse.taxable;
    partnerResult = computeGermanTax({ ...partner, spouse: ownResult.forSpouse });
    ownResult = computeGermanTax({ ...own, spouse: partnerResult.forSpouse });
    const now = partnerResult.forSpouse.taxable + ownResult.forSpouse.taxable;
    if (Math.abs(now - before) <= 1) break;
  }
  return { own: ownResult, partner: partnerResult };
}

export function computeGermanTax({
  gross: grossInput,
  year,
  workDays,
  settings: s,
  minijobGross = 0,
  employed = true,
  commuteKms = [],
  otherIncome = 0,
  capital = [],
  deductions = [],
  spouse: givenSpouse,
}: GermanTaxInput): GermanTaxResult {
  const sumCategory = (category: DeductionCategory) =>
    deductions.filter((d) => d.category === category).reduce((acc, d) => acc + d.yearly, 0);
  const { year: paramsYear, params: p, exact } = taxYearFor(year);
  const { state } = s;
  const gross = Math.max(0, grossInput);
  const social = { ...COMMON_SOCIAL, ...p.social };
  const married = s.filing === "married";
  // It counts twice for a couple; a known income of the partner has theirs deducted already.
  const specialLumpSum =
    COMMON_TAX.specialLumpSum * (married && !givenSpouse && s.partnerIncome === 0 ? 2 : 1);
  const spouse = married ? givenSpouse : undefined;
  const age = year - s.birthYear;
  const children = s.hasChildren ? s.children : 0;

  /* ---- social security (employee share) ---- */
  const bases = contributionBases(gross, p);
  const retired = pastRetirementAge(s.birthYear, year);
  const healthBase = Math.min(bases.own, social.healthCeiling);
  const pensionCeiling = EAST_STATES.has(state) ? social.pensionCeilingEast : social.pensionCeiling;
  const pensionBase = Math.min(bases.own, pensionCeiling);
  // §27 Abs. 2 SGB III: mini-jobs are not added to the main job here.
  const mainWage = Math.max(0, gross - minijobGross);
  // §28 SGB III: employees are exempt once they have reached the retirement age.
  const unemploymentBase = retired
    ? 0
    : Math.min(contributionBases(mainWage, p).own, pensionCeiling);

  const healthExtra = s.healthExtraRate ?? social.healthExtraAverage;
  const healthEmployeeRate = social.healthRate / 2 + healthExtra / 2;
  const saxony = state === "SN";
  let careEmployeeRate = social.careRate / 2 + (saxony ? social.careSaxonyExtra : 0);
  const childlessSurcharge =
    !s.hasChildren && age >= social.careChildlessAge ? social.careChildlessSurcharge : 0;
  if (children >= 2) careEmployeeRate -= social.careChildDiscount * (Math.min(children, 5) - 1);
  const careEmployerRate = social.careRate / 2 - (saxony ? social.careSaxonyExtra : 0);

  let health = 0;
  let care = 0;
  let privateSubsidy = 0;
  if (!employed) {
    // Voluntary insurance of the self-employed is not modelled.
  } else if (s.health === "public") {
    health = (healthBase * healthEmployeeRate) / 100;
    // The surcharge is not shared with the employer, so it is charged on the total base.
    care =
      (healthBase * careEmployeeRate +
        Math.min(bases.total, social.healthCeiling) * childlessSurcharge) /
      100;
  } else {
    const premium = s.privatePremium * 12;
    // §257 SGB V: at most what the employer would pay for the statutory insurance.
    const maxSubsidy =
      (Math.min(gross, social.healthCeiling) *
        (social.healthRate / 2 + social.healthExtraAverage / 2 + careEmployerRate)) /
      100;
    // Employers of mini-jobs do not contribute.
    privateSubsidy = bases.own > 0 ? Math.min(premium / 2, maxSubsidy) : 0;
    health = premium - privateSubsidy;
  }
  const pensionEmployeeRate = social.pensionRate / 2;
  const unemploymentEmployeeRate = social.unemploymentRate / 2;
  const pension = (pensionBase * pensionEmployeeRate) / 100;
  const unemployment = (unemploymentBase * unemploymentEmployeeRate) / 100;

  /* ---- wage income ---- */
  const commute = commuteKms.reduce((acc, km) => acc + commuteAllowance(km, workDays, p), 0);
  const otherWorkExpenses = sumCategory("workExpenses");
  // Only for jobs with contributions to the pension insurance, so not for mini-jobs.
  const activePension =
    retired && employed && contributionBases(mainWage, p).own > 0
      ? Math.min(mainWage, p.activePension)
      : 0;
  const taxableWage = gross - activePension;
  // Only the lump sum is limited to the wage; actual expenses also lower other income, except
  // for the part that goes with tax-free wages (§3c EStG).
  const workExpenses = employed
    ? Math.max(
        Math.min(taxableWage, p.workLumpSum),
        (commute + otherWorkExpenses) * (gross > 0 ? taxableWage / gross : 1),
      )
    : 0;

  /* ---- investment income after partial exemption and saver's allowance ---- */
  const capitalGross = capital.reduce((acc, c) => acc + c.yearly, 0);
  const partialExemption = capital.reduce(
    (acc, c) => acc + (c.equityFund ? c.yearly * COMMON_TAX.equityExemption : 0),
    0,
  );
  const saverAllowance = Math.min(
    capitalGross - partialExemption,
    COMMON_TAX.saverAllowance * (married ? 2 : 1),
  );
  const capitalTaxable = capitalGross - partialExemption - saverAllowance;

  /* ---- deductions that do not depend on the total income ---- */
  // An equal split, except that employers pay more of the reduced contributions.
  const employerPension =
    (Math.min(bases.total, pensionCeiling) * social.pensionRate) / 100 - pension;
  const basePension = sumCategory("basePension");
  // The cap counts twice for a couple; what the spouse needs of it is known, unless there is
  // only a taxable income of the partner, which may have used up theirs already.
  const pensionRoom = Math.max(
    p.pensionDeductionCap,
    spouse
      ? 2 * p.pensionDeductionCap - spouse.pension
      : married && s.partnerIncome === 0
        ? 2 * p.pensionDeductionCap
        : 0,
  );
  const pensionDeduction = Math.max(
    0,
    Math.min(pension + employerPension + basePension, pensionRoom) - employerPension,
  );
  const basicHealth =
    s.health === "public" ? health * (1 - COMMON_TAX.sickPayReduction) + care : health;
  const insuranceCap = employed ? COMMON_TAX.insuranceCapEmployed : COMMON_TAX.insuranceCap;
  const healthDeduction = Math.max(
    basicHealth,
    Math.min(insuranceCap, basicHealth + unemployment + sumCategory("insurance")),
  );
  const riester = Math.min(sumCategory("riester"), p.riesterMax);
  const childcare = Math.min(
    sumCategory("childcare") * p.childcareShare,
    p.childcareMaxPerChild * children,
  );
  const disability = disabilityAllowance(s.disability);
  const relief = ageRelief(s.birthYear + 65);
  const singleParentRelief =
    s.filing === "singleParent" && children > 0
      ? p.singleParentBase + p.singleParentPerChild * (children - 1)
      : 0;

  const share = married ? 1 : 0.5;
  const allowancePerChild = p.childAllowance * share;
  const benefitPerChild = p.childBenefit * 12 * share;
  const tariff = (zvE: number) =>
    married ? splittingTariff(zvE, p.tariff) : incomeTaxTariff(zvE, p.tariff);
  const churchRate = s.churchTax ? churchTaxRate(state) : 0;

  /**
   * For how many children the allowance saves more than Kindergeld. Compared child by
   * child (BFH III R 86/07): each further allowance saves less, so with several children
   * it may pay off for the first ones only.
   */
  function childrenWithAllowance(joint: number): number {
    let n = 0;
    const taxWith = (count: number) => tariff(joint - allowancePerChild * count);
    while (n < children && taxWith(n) - taxWith(n + 1) > benefitPerChild) n++;
    return n;
  }

  /** The assessment at the personal rate for wages, other income and `capitalIncluded`. */
  function assess(capitalIncluded: number) {
    const furtherIncome = otherIncome + capitalIncluded;
    const ageReliefAmount =
      s.birthYear + 64 < year
        ? Math.min(relief.share * (taxableWage + furtherIncome), relief.cap)
        : 0;
    const totalIncome = Math.max(
      0,
      taxableWage - workExpenses + furtherIncome - ageReliefAmount - singleParentRelief,
    );
    // The partner's taxable income is a little less than their total income, which is unknown.
    const coupleIncome = totalIncome + (spouse?.totalIncome ?? 0) + (married ? s.partnerIncome : 0);
    const donations = Math.min(sumCategory("donations"), COMMON_TAX.donationsShare * coupleIncome);
    const extraordinary = Math.max(
      0,
      sumCategory("extraordinary") - reasonableBurden(coupleIncome, married, children),
    );

    // Church tax is itself a special expense, so iterate until it settles.
    let churchTax = 0;
    let result = {
      incomeTax: 0,
      soli: 0,
      churchTax: 0,
      otherSpecial: 0,
      special: { riester, childcare, donations, other: 0, churchTax: 0, lumpSum: 0 },
      zvE: 0,
      /** Before the limit of zero: what is left of the deductions lowers the spouse's income. */
      taxable: 0,
      coupleTaxes: 0,
      joint: null as number | null,
      allowanceChildren: 0,
    };
    for (let i = 0; i < 4; i++) {
      const special = {
        riester,
        childcare,
        donations,
        other: sumCategory("special"),
        churchTax,
        lumpSum: specialLumpSum,
      };
      const otherSpecial = Math.max(
        special.lumpSum,
        riester + childcare + donations + special.other + churchTax,
      );
      const taxable = Math.floor(
        totalIncome -
          pensionDeduction -
          healthDeduction -
          otherSpecial -
          extraordinary -
          disability,
      );
      const zvE = Math.max(0, taxable);
      const spouseTaxable = spouse?.taxable ?? 0;
      const joint = spouse
        ? Math.max(0, taxable + spouseTaxable + s.partnerIncome)
        : married
          ? zvE + s.partnerIncome
          : zvE;
      // Shares of what each one has, even if the deductions of one lower the sum.
      const allShares = zvE + Math.max(0, spouseTaxable) + (married ? s.partnerIncome : 0);
      const ownShare = allShares > 0 ? zvE / allShares : 0;

      // Where the allowance is used, the Kindergeld received is added back (§31 EStG).
      const allowanceChildren = childrenWithAllowance(joint);
      const assessed =
        tariff(joint - allowancePerChild * allowanceChildren) + benefitPerChild * allowanceChildren;

      // Soli and church tax always use the tax after the allowances of all children (§51a EStG).
      const withAllowance = tariff(joint - allowancePerChild * children);
      const exemption = p.soliExemption * (married ? 2 : 1);
      const soliJoint =
        withAllowance <= exemption
          ? 0
          : Math.min(
              withAllowance * COMMON_TAX.soliRate,
              (withAllowance - exemption) * COMMON_TAX.soliPhaseIn,
            );
      const churchJoint = withAllowance * churchRate;
      const spouseShare = allShares > 0 ? Math.max(0, spouseTaxable) / allShares : 0;
      // Whoever bears it; only the church tax on an income entered for the partner is unknown.
      const coupleTaxes =
        assessed +
        soliJoint +
        withAllowance * (churchRate * ownShare + (spouse?.churchRate ?? 0) * spouseShare);

      churchTax = churchJoint * ownShare;
      result = {
        incomeTax: assessed * ownShare,
        soli: soliJoint * ownShare,
        churchTax,
        otherSpecial,
        special,
        zvE,
        taxable,
        coupleTaxes,
        joint: married ? joint : null,
        allowanceChildren,
      };
    }
    return { ...result, ageReliefAmount, totalIncome, extraordinary };
  }

  /* ---- investment income: flat tax, or the personal rate if that is cheaper (§32d EStG) ---- */
  const flatRates = capitalTaxRates(churchRate);
  let result = assess(0);
  let capitalFavourable = false;
  if (capitalTaxable > 0) {
    const included = assess(capitalTaxable);
    if (included.coupleTaxes < result.coupleTaxes + capitalTaxable * flatRates.total) {
      result = included;
      capitalFavourable = true;
    }
  }

  const flatBase = capitalFavourable ? 0 : capitalTaxable;

  const amounts: Record<TaxComponent, number> = {
    incomeTax: result.incomeTax,
    soli: result.soli,
    churchTax: result.churchTax,
    capitalTax: flatBase * flatRates.total,
    health,
    care,
    pension,
    unemployment,
  };
  return {
    wages: gross,
    otherIncome,
    capital: {
      gross: capitalGross,
      partialExemption,
      saverAllowance,
      taxable: capitalTaxable,
      favourable: capitalFavourable,
      rates: flatRates,
    },
    paramsYear,
    exactYear: exact,
    params: p,
    amounts,
    total: TAX_COMPONENTS.reduce((acc, k) => acc + amounts[k], 0),
    age,
    workExpenses,
    commute,
    activePension,
    ageRelief: result.ageReliefAmount,
    singleParentRelief,
    totalIncome: result.totalIncome,
    pensionDeduction,
    healthDeduction,
    otherSpecialExpenses: result.otherSpecial,
    parts: {
      work: { commute, other: otherWorkExpenses, lumpSum: p.workLumpSum },
      pension: {
        own: pension,
        basePension,
        aboveCap: pension + basePension - pensionDeduction,
        cap: pensionRoom,
      },
      health: {
        health,
        sickPay: health + care - basicHealth,
        care,
        other: healthDeduction - basicHealth,
        cap: insuranceCap,
      },
      special: result.special,
      children: {
        count: children,
        withAllowance: result.allowanceChildren,
        allowance: allowancePerChild,
      },
    },
    extraordinary: result.extraordinary,
    disabilityAllowance: disability,
    forSpouse: {
      taxable: result.taxable,
      totalIncome: result.totalIncome,
      pension: pension + employerPension,
      churchRate,
    },
    taxableIncome: result.zvE,
    jointTaxableIncome: result.joint,
    childAllowanceUsed: allowancePerChild * result.allowanceChildren,
    rates: {
      healthEmployee: s.health === "public" ? healthEmployeeRate : 0,
      healthExtra,
      careEmployee: s.health === "public" ? careEmployeeRate + childlessSurcharge : 0,
      pensionEmployee: pensionEmployeeRate,
      unemploymentEmployee: retired ? 0 : unemploymentEmployeeRate,
      churchTax: churchRate * 100,
    },
    healthCeiling: social.healthCeiling,
    pensionCeiling,
    privateSubsidy,
    belowPrivateThreshold: gross <= social.privateThreshold,
    midijobBase: employed && bases.own > 0 && bases.own < gross ? bases.own : null,
    withinMinijobLimit: employed && gross > 0 && bases.own === 0,
  };
}
