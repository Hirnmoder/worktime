import { z } from "zod";
import { LOCALES } from "@/i18n/locales";
import { GERMAN_STATES, REGIONS, type GermanState, type RegionId } from "./holidays";

export { GERMAN_STATES, type GermanState };
import { standardWeek } from "./workweek";

// No eval-compiled parsers: the CSP forbids eval, so don't even probe for it.
z.config({ jitless: true });

/**
 * Version of the persisted/exported/shared data shape. Bump it on every change
 * and register a migration in MIGRATIONS, so nobody loses their data.
 */
export const DATA_VERSION = 2;

/**
 * Migrations by the version they upgrade *from* (data of version v → v + 1).
 * They run before validation, so they must cope with malformed data.
 */
const MIGRATIONS: Record<number, (data: unknown) => unknown> = {
  1: addPurchaseDates,
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Version 2: one-off expenses have an optional purchase date. */
function addPurchaseDates(data: unknown): unknown {
  if (!isRecord(data) || !isRecord(data.expenses) || !Array.isArray(data.expenses.oneOff))
    return data;
  const oneOff = data.expenses.oneOff.map((item: unknown) =>
    isRecord(item) ? { purchased: null, ...item } : item,
  );
  return { ...data, expenses: { ...data.expenses, oneOff } };
}

/** Upgrades data of an older version step by step to DATA_VERSION. */
export function migrateAppState(data: unknown, fromVersion: number): unknown {
  let current = data;
  for (let v = fromVersion; v < DATA_VERSION; v++) {
    const migrate = MIGRATIONS[v];
    if (!migrate) throw new Error(`No migration from data version ${v}.`);
    current = migrate(current);
  }
  return current;
}

/** UI languages (each has a file in src/i18n/locales). */
export const LANGUAGES = [
  "en",
  "de",
  "fr",
  "es",
  "it",
  "pt",
  "nl",
  "da",
  "sv",
  "nb",
  "fi",
] as const;
export const TIMEFRAMES = ["day", "week", "month", "year"] as const;
export const FREQUENCIES = ["weekly", "monthly", "quarterly", "yearly"] as const;
/** Slices of the salary, in default display order. */
export const SLICE_GROUPS = [
  "taxes",
  "deductible",
  "recurring",
  "oneOff",
  "savings",
  "free",
] as const;
export const SORT_MODES = ["custom", "shareDesc", "shareAsc"] as const;
/** What the breakdown chart's full circle is: gross pay (with taxes) or net pay (without). */
export const CHART_BASES = ["gross", "net"] as const;
/** Input sections that can be collapsed to a summary badge. */
export const COLLAPSIBLE_SECTIONS = ["settings", "time", "earnings", "expenses"] as const;
/** Unit of the manual taxes & social security figure: share of gross or yearly amount. */
export const TAX_UNITS = ["percent", "amount"] as const;
export const FILING_STATUSES = ["single", "singleParent", "married"] as const;
export const HEALTH_INSURANCES = ["public", "private"] as const;
/** Categories of tax-deductible expenses, each with its own legal cap. */
export const DEDUCTION_CATEGORIES = [
  "basePension",
  "riester",
  "insurance",
  "workExpenses",
  "childcare",
  "donations",
  "special",
  "extraordinary",
] as const;
/** Degrees of disability (GdB) with a lump-sum allowance; 0 = none. */
export const DISABILITY_DEGREES = [0, 20, 30, 40, 50, 60, 70, 80, 90, 100] as const;

export type Language = (typeof LANGUAGES)[number];
export type CollapsibleSection = (typeof COLLAPSIBLE_SECTIONS)[number];
export type Timeframe = (typeof TIMEFRAMES)[number];
export type Frequency = (typeof FREQUENCIES)[number];
export type SliceGroup = (typeof SLICE_GROUPS)[number];
export type SortMode = (typeof SORT_MODES)[number];
export type ChartBasis = (typeof CHART_BASES)[number];
export type TaxUnit = (typeof TAX_UNITS)[number];
export type FilingStatus = (typeof FILING_STATUSES)[number];
export type HealthInsurance = (typeof HEALTH_INSURANCES)[number];
export type DeductionCategory = (typeof DEDUCTION_CATEGORIES)[number];

const amount = z.number().min(0);

const recurringItemSchema = z.object({
  id: z.string(),
  name: z.string(),
  amount,
  frequency: z.enum(FREQUENCIES),
});

const oneOffItemSchema = z.object({
  id: z.string(),
  name: z.string(),
  amount,
  /** true: spread over `years`; false: the full amount counts at once. */
  spread: z.boolean(),
  years: z.number().min(1),
  /** Purchase date (YYYY-MM-DD); null = undated, counts in every selected year. */
  purchased: z.iso.date().nullable(),
});

/** A tax-deductible expense: counts as spending and, with the German calculation, lowers taxes. */
const deductibleItemSchema = recurringItemSchema.extend({
  category: z.enum(DEDUCTION_CATEGORIES),
});

/** Inputs for the German annual income tax assessment and employee social security. */
const germanTaxSchema = z.object({
  /** Federal state: church tax rate, Saxony care insurance rule, 2024 east pension ceiling. */
  state: z.enum(GERMAN_STATES),
  filing: z.enum(FILING_STATUSES),
  /** Wage tax class; only affects monthly withholding, not the annual assessment. */
  taxClass: z.number().int().min(1).max(5),
  /** Partner's taxable income (zvE) for joint assessment; married only. */
  partnerIncome: amount,
  birthYear: z.number().int().min(1900).max(2200),
  /** Children under 25 (Kinderfreibetrag, care insurance discounts). */
  children: z.number().int().min(0).max(20),
  churchTax: z.boolean(),
  health: z.enum(HEALTH_INSURANCES),
  /** Zusatzbeitrag of the health fund in %; null = average for the year. */
  healthExtraRate: z.number().min(0).max(10).nullable(),
  /** Private health + care insurance premium per month (before employer subsidy). */
  privatePremium: amount,
  /** Degree of disability (GdB); 0 = none. */
  disability: z.number().int().min(0).max(100),
  /** One-way commuting distance in km (Pendlerpauschale). */
  commuteKm: amount,
});

export function defaultGermanTax(year: number, state: GermanState = "NW"): GermanTaxSettings {
  return {
    state,
    filing: "single",
    taxClass: 1,
    partnerIncome: 0,
    birthYear: year - 35,
    children: 0,
    churchTax: false,
    health: "public",
    healthExtraRate: null,
    privatePremium: 0,
    disability: 0,
    commuteKm: 0,
  };
}

export const appStateSchema = z.object({
  settings: z.object({
    currency: z.string().max(3),
    year: z.number().int().min(1900).max(2200),
    language: z.enum(LANGUAGES),
  }),
  time: z.object({
    region: z.enum(REGIONS),
    /** Hours per weekday, index 0 = Sunday … 6 = Saturday; null = day off. */
    weekHours: z
      .array(z.number().min(0).max(24).nullable())
      .length(7)
      .refine((w) => w.some((h) => h !== null), "At least one work day is required"),
    vacationDays: amount,
    /** Holiday count used when region is OTHER. */
    manualHolidays: amount,
    /** Manual values for unlinked sliders; null = linked (calculated). */
    overrides: z.object({
      publicHolidays: amount.nullable(),
      weekendDays: amount.nullable(),
      workDaysPerYear: amount.nullable(),
    }),
  }),
  money: z.object({
    /** Annual gross base salary, without bonus. */
    yearlyGross: amount,
    /** Annual bonus amount (gross). */
    bonus: amount,
    /** Taxes and social security in percent of gross (unit "percent"). */
    taxRate: z.number().min(0).max(100),
    /** Fixed yearly taxes and social security (unit "amount"). */
    taxAmount: amount,
    taxUnit: z.enum(TAX_UNITS),
    /** Calculate taxes with the German system instead of the manual figure. */
    taxAuto: z.boolean(),
    /** Settings of the German calculation; null until first configured. */
    germanTax: germanTaxSchema.nullable(),
    /** Whether the pay figures include the bonus; taxes and the chart always do. */
    withBonus: z.boolean(),
    showNet: z.boolean(),
  }),
  expenses: z.object({
    recurring: z.array(recurringItemSchema),
    oneOff: z.array(oneOffItemSchema),
    savings: z.array(recurringItemSchema),
    deductible: z.array(deductibleItemSchema),
  }),
  view: z.object({
    timeframe: z.enum(TIMEFRAMES),
    /** Custom order of the breakdown groups (used when sort is "custom"). */
    groupOrder: z.array(z.enum(SLICE_GROUPS)),
    sort: z.enum(SORT_MODES),
    chartBasis: z.enum(CHART_BASES),
    /** Input sections currently collapsed to their summary badge. */
    collapsed: z.array(z.enum(COLLAPSIBLE_SECTIONS)),
  }),
});

export type AppState = z.infer<typeof appStateSchema>;
export type RecurringItem = z.infer<typeof recurringItemSchema>;
export type OneOffItem = z.infer<typeof oneOffItemSchema>;
export type GermanTaxSettings = z.infer<typeof germanTaxSchema>;
export type DeductibleItem = z.infer<typeof deductibleItemSchema>;
export type OverrideKey = keyof AppState["time"]["overrides"];

export function newId(): string {
  return crypto.randomUUID();
}

function defaultRegion(locale: string): RegionId {
  if (/-AT$/i.test(locale)) return "AT";
  if (/-CH$/i.test(locale)) return "CH";
  if (/^en-US$/i.test(locale)) return "US";
  if (/^de/i.test(locale)) return "DE-NW";
  return "OTHER";
}

/** Browser tags that map to another supported language (Norwegian → Bokmål). */
const LANGUAGE_ALIASES: Record<string, Language> = { no: "nb", nn: "nb" };

/** The supported UI language of a BCP 47 tag ("fr-CA" → "fr"), if any. */
export function languageOf(tag: string): Language | undefined {
  const base = tag.toLowerCase().split("-")[0];
  return LANGUAGES.find((l) => l === base) ?? LANGUAGE_ALIASES[base];
}

/**
 * The browser's preferred locale: the first of `navigator.languages` in a
 * supported language (so "pl-PL, de-DE" picks German), else the primary one.
 */
export function preferredLocale(
  languages: readonly string[] = typeof navigator === "undefined"
    ? []
    : navigator.languages?.length
      ? navigator.languages
      : [navigator.language],
): string {
  return languages.find((l) => languageOf(l) !== undefined) ?? languages[0] ?? "en";
}

/** The German state of a holiday region ("DE-BY" → "BY"), or undefined outside Germany. */
export function germanStateOfRegion(region: string): GermanState | undefined {
  const code = /^DE-([A-Z]{2})$/.exec(region)?.[1];
  return GERMAN_STATES.find((s) => s === code);
}

/**
 * German tax settings for first use: the federal state starts from the holiday
 * region (if it is in Germany) and is independent afterwards.
 */
export function initialGermanTax(state: AppState): GermanTaxSettings {
  return defaultGermanTax(state.settings.year, germanStateOfRegion(state.time.region));
}

/** Initial state for first-time visitors, with sample data so the charts are not empty. */
export function createDefaultState(
  locale = preferredLocale(),
  now = new Date(),
  /** Overrides the language derived from `locale` (e.g. keep the UI language on reset). */
  languageOverride?: Language,
): AppState {
  const language: Language = languageOverride ?? languageOf(locale) ?? "en";
  const region = defaultRegion(locale);
  const n = LOCALES[language].samples;
  return {
    settings: {
      currency: "EUR",
      year: now.getFullYear(),
      language,
    },
    time: {
      region,
      weekHours: standardWeek(5, 8),
      vacationDays: region === "US" ? 15 : 30,
      manualHolidays: 10,
      overrides: { publicHolidays: null, weekendDays: null, workDaysPerYear: null },
    },
    money: {
      yearlyGross: 60_000,
      bonus: 4_000,
      taxRate: 38,
      taxAmount: 0,
      taxUnit: "percent",
      taxAuto: false,
      germanTax: null,
      withBonus: false,
      showNet: false,
    },
    expenses: {
      recurring: [
        { id: newId(), name: n.rent, amount: 1_100, frequency: "monthly" },
        { id: newId(), name: n.groceries, amount: 450, frequency: "monthly" },
        { id: newId(), name: n.insurance, amount: 900, frequency: "yearly" },
        { id: newId(), name: n.subscriptions, amount: 45, frequency: "monthly" },
      ],
      oneOff: [
        { id: newId(), name: n.phone, amount: 900, spread: true, years: 3, purchased: null },
        { id: newId(), name: n.car, amount: 24_000, spread: true, years: 8, purchased: null },
      ],
      savings: [
        { id: newId(), name: n.etf, amount: 300, frequency: "monthly" },
        { id: newId(), name: n.emergency, amount: 100, frequency: "monthly" },
      ],
      deductible: [],
    },
    view: {
      timeframe: "year",
      groupOrder: [...SLICE_GROUPS],
      sort: "custom",
      chartBasis: "gross",
      // Currency, year and language rarely change; start with them tucked away.
      collapsed: ["settings"],
    },
  };
}

/** Validates unknown data (from storage or an import) into the current state shape. */
export function parseAppState(input: unknown): AppState {
  return appStateSchema.parse(input);
}

/** Data as kept in browser storage: the state with its data version. */
export interface StoredState {
  version: number;
  data: AppState;
}

export function toStoredState(state: AppState): StoredState {
  return { version: DATA_VERSION, data: state };
}

/** Reads stored data of any known version; throws if it is invalid or from a newer app. */
export function parseStoredState(input: unknown): AppState {
  // Version 1 was stored as the bare state, without a version number.
  const { version, data } =
    isRecord(input) && typeof input.version === "number"
      ? { version: input.version, data: input.data }
      : { version: 1, data: input };
  if (version > DATA_VERSION) throw new Error(`Stored data has newer version ${version}.`);
  return parseAppState(migrateAppState(data, version));
}
