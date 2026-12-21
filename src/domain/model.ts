import { z } from "zod";
import { REGIONS, type RegionId } from "./holidays";
import { standardWeek } from "./workweek";

/** Bump when the persisted/exported shape changes; add a migration in parseAppState. */
export const DATA_VERSION = 1;

export const LANGUAGES = ["en", "de"] as const;
export const TIMEFRAMES = ["day", "week", "month", "year"] as const;
export const FREQUENCIES = ["weekly", "monthly", "quarterly", "yearly"] as const;
/** Slices of the salary, in default display order. */
export const SLICE_GROUPS = ["taxes", "recurring", "oneOff", "savings", "free"] as const;
export const SORT_MODES = ["custom", "shareDesc", "shareAsc"] as const;

export type Language = (typeof LANGUAGES)[number];
export type Timeframe = (typeof TIMEFRAMES)[number];
export type Frequency = (typeof FREQUENCIES)[number];
export type SliceGroup = (typeof SLICE_GROUPS)[number];
export type SortMode = (typeof SORT_MODES)[number];

const amount = z.number().finite().min(0);

/** Data saved before per-weekday hours stored `hoursPerDay` + `daysPerWeek`. */
function migrateLegacyWeek(input: unknown): unknown {
  if (typeof input !== "object" || input === null || "weekHours" in input) return input;
  const legacy = input as { hoursPerDay?: unknown; daysPerWeek?: unknown };
  if (typeof legacy.hoursPerDay !== "number" || typeof legacy.daysPerWeek !== "number")
    return input;
  return { ...input, weekHours: standardWeek(legacy.daysPerWeek, legacy.hoursPerDay) };
}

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
  /** true: spread over `years`; false: full amount counts in the selected year. */
  spread: z.boolean(),
  years: z.number().finite().min(1),
});

export const appStateSchema = z.object({
  settings: z.object({
    currency: z.string().max(3),
    year: z.number().int().min(1900).max(2200),
    language: z.enum(LANGUAGES),
  }),
  time: z.preprocess(
    migrateLegacyWeek,
    z.object({
      region: z.enum(REGIONS),
      /** Hours per weekday, index 0 = Sunday … 6 = Saturday; null = day off. */
      weekHours: z
        .array(z.number().finite().min(0).max(24).nullable())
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
  ),
  money: z.object({
    /** Annual gross base salary, without bonus. */
    yearlyGross: amount,
    /** Annual bonus amount (gross). */
    bonus: amount,
    /** Taxes and social security in percent of gross. */
    taxRate: z.number().finite().min(0).max(90),
    withBonus: z.boolean(),
    showNet: z.boolean(),
  }),
  expenses: z.object({
    recurring: z.array(recurringItemSchema),
    oneOff: z.array(oneOffItemSchema),
    savings: z.array(recurringItemSchema),
  }),
  view: z.object({
    timeframe: z.enum(TIMEFRAMES),
    /** Custom order of the breakdown groups (used when sort is "custom"). */
    groupOrder: z.array(z.enum(SLICE_GROUPS)).default([...SLICE_GROUPS]),
    sort: z.enum(SORT_MODES).default("custom"),
  }),
});

export type AppState = z.infer<typeof appStateSchema>;
export type RecurringItem = z.infer<typeof recurringItemSchema>;
export type OneOffItem = z.infer<typeof oneOffItemSchema>;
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

const SAMPLE_NAMES = {
  en: {
    rent: "Rent",
    groceries: "Groceries",
    insurance: "Insurance",
    subscriptions: "Subscriptions",
    phone: "Smartphone",
    car: "Car",
    etf: "ETF savings plan",
    emergency: "Emergency fund",
  },
  de: {
    rent: "Miete",
    groceries: "Lebensmittel",
    insurance: "Versicherungen",
    subscriptions: "Abos",
    phone: "Smartphone",
    car: "Auto",
    etf: "ETF-Sparplan",
    emergency: "Notgroschen",
  },
} as const;

/** Initial state for first-time visitors, with sample data so the charts are not empty. */
export function createDefaultState(
  locale = typeof navigator === "undefined" ? "en" : navigator.language,
  now = new Date(),
): AppState {
  const language: Language = /^de/i.test(locale) ? "de" : "en";
  const region = defaultRegion(locale);
  const n = SAMPLE_NAMES[language];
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
    money: { yearlyGross: 60_000, bonus: 4_000, taxRate: 38, withBonus: true, showNet: false },
    expenses: {
      recurring: [
        { id: newId(), name: n.rent, amount: 1_100, frequency: "monthly" },
        { id: newId(), name: n.groceries, amount: 450, frequency: "monthly" },
        { id: newId(), name: n.insurance, amount: 900, frequency: "yearly" },
        { id: newId(), name: n.subscriptions, amount: 45, frequency: "monthly" },
      ],
      oneOff: [
        { id: newId(), name: n.phone, amount: 900, spread: true, years: 3 },
        { id: newId(), name: n.car, amount: 24_000, spread: true, years: 8 },
      ],
      savings: [
        { id: newId(), name: n.etf, amount: 300, frequency: "monthly" },
        { id: newId(), name: n.emergency, amount: 100, frequency: "monthly" },
      ],
    },
    view: { timeframe: "year", groupOrder: [...SLICE_GROUPS], sort: "custom" },
  };
}

/** Validates unknown data (from storage or an import) into the current state shape. */
export function parseAppState(input: unknown): AppState {
  return appStateSchema.parse(input);
}
