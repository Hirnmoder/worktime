/**
 * Sample data to start from: the examples show what the app can do, "blank" is for
 * entering one's own figures. The tax rates outside Germany are rough estimates.
 */
import { LOCALES } from "@/i18n/locales";
import {
  createDefaultState,
  defaultGermanTax,
  germanStateOfRegion,
  initialGermanTax,
  newEarning,
  newId,
  preferredLocale,
  type AppState,
  type DeductibleItem,
  type Earning,
  type Frequency,
  type Language,
  type OneOffItem,
  type RecurringItem,
} from "./model";
import { standardWeek } from "./workweek";

export const DEMOS = ["bavaria", "fourDays", "switzerland", "austria", "simple", "blank"] as const;
export type DemoId = (typeof DEMOS)[number];

/** The example a new visitor starts with, by the browser's language and country. */
export function startDemo(locale = preferredLocale()): DemoId {
  if (/-CH$/i.test(locale)) return "switzerland";
  if (/-AT$/i.test(locale)) return "austria";
  return /^de/i.test(locale) ? "bavaria" : "simple";
}

const earning = (patch: Partial<Earning>): Earning => ({
  ...newEarning(patch.type ?? "job"),
  ...patch,
});
const item = (name: string, amount: number, frequency: Frequency = "monthly"): RecurringItem => ({
  id: newId(),
  name,
  amount,
  frequency,
});
const deductible = (
  category: DeductibleItem["category"],
  ...args: Parameters<typeof item>
): DeductibleItem => ({ ...item(...args), category });
/** A purchase spread over `years`, or one that counts at once. */
const oneOff = (
  name: string,
  amount: number,
  years?: number,
  purchased: string | null = null,
): OneOffItem => ({
  id: newId(),
  name,
  amount,
  spread: years !== undefined,
  years: years ?? 1,
  purchased,
});

export function createDemo(
  id: DemoId,
  /** Language of the interface and the sample entries; by default the browser's. */
  language?: Language,
  locale = preferredLocale(),
  now = new Date(),
): AppState {
  const s = createDefaultState(locale, now, language);
  const { samples: n, messages } = LOCALES[s.settings.language];
  const { year } = s.settings;
  switch (id) {
    case "bavaria":
      s.time.region = "DE-BY";
      s.earnings = [
        earning({ yearlyGross: 68_000, bonus: 5_000, commuteKm: 18 }),
        earning({ type: "partnerJob", yearlyGross: 34_000, commuteKm: 9 }),
        earning({ type: "capital", yearlyGross: 4_000, equityFund: true }),
        earning({ type: "childBenefit" }),
      ];
      s.taxAuto = true;
      s.germanTax = {
        ...defaultGermanTax(year, "BY"),
        filing: "married",
        taxClass: 4,
        hasChildren: true,
        children: 2,
        churchTax: true,
      };
      s.expenses = {
        recurring: [
          item(n.rent, 1_600),
          item(n.groceries, 750),
          item(n.insurance, 1_100, "yearly"),
          item(n.subscriptions, 45),
        ],
        oneOff: [
          oneOff(n.vacation, 2_400),
          oneOff(n.phone, 900, 3, `${year - 1}-09-01`),
          oneOff(n.car, 28_000, 10, `${year - 3}-04-01`),
        ],
        savings: [item(n.etf, 400), item(n.emergency, 150)],
        deductible: [
          deductible("childcare", messages.catChildcare, 200),
          deductible("basePension", messages.catBasePension, 100),
          deductible("donations", messages.catDonations, 25),
          deductible("workExpenses", n.laptop, 400, "yearly"),
        ],
      };
      break;
    case "fourDays":
      s.time.region = "DE-BE";
      s.time.weekHours = standardWeek(4, 10);
      s.time.vacationDays = 24;
      s.earnings = [earning({ yearlyGross: 54_000, commuteKm: 8 })];
      s.taxAuto = true;
      s.germanTax = defaultGermanTax(year, "BE");
      s.expenses = {
        recurring: [
          item(n.rent, 950),
          item(n.groceries, 380),
          item(n.transport, 63),
          item(n.subscriptions, 35),
        ],
        oneOff: [oneOff(n.vacation, 1_500), oneOff(n.phone, 900, 3)],
        savings: [item(n.etf, 250), item(n.emergency, 100)],
        deductible: [],
      };
      break;
    case "switzerland":
      s.settings.currency = "CHF";
      s.time.region = "CH";
      s.time.weekHours = standardWeek(5, 8.4);
      s.time.vacationDays = 25;
      // The bonus is the 13th salary. Health insurance is not part of the taxes there.
      s.earnings = [earning({ yearlyGross: 84_000, bonus: 7_000, taxRate: 21 })];
      s.expenses = {
        recurring: [
          item(n.rent, 1_900),
          item(messages.healthInsurance, 420),
          item(n.groceries, 650),
          item(n.transport, 80),
          item(n.subscriptions, 50),
        ],
        oneOff: [oneOff(n.vacation, 3_000), oneOff(n.phone, 900, 3)],
        savings: [item(n.pillar3a, 600), item(n.etf, 400)],
        deductible: [],
      };
      break;
    case "austria":
      s.time.region = "AT";
      s.time.weekHours = standardWeek(5, 7.7);
      s.time.vacationDays = 25;
      // The bonus is the 13th and 14th salary: 14 × 4,000 leave about 38,970 net (2026).
      s.earnings = [earning({ yearlyGross: 48_000, bonus: 8_000, taxRate: 30.4 })];
      s.expenses = {
        recurring: [
          item(n.rent, 900),
          item(n.groceries, 420),
          item(n.transport, 1_400, "yearly"),
          item(n.insurance, 700, "yearly"),
        ],
        oneOff: [oneOff(n.vacation, 1_800), oneOff(n.car, 20_000, 8)],
        savings: [item(n.etf, 250), item(n.emergency, 100)],
        deductible: [],
      };
      break;
    case "blank":
      if (s.time.region === "CH") s.settings.currency = "CHF";
      s.earnings = [earning({})];
      s.expenses = { recurring: [], oneOff: [], savings: [], deductible: [] };
      // In Germany the taxes are calculated from the first figure on.
      if (germanStateOfRegion(s.time.region)) {
        s.taxAuto = true;
        s.germanTax = initialGermanTax(s);
      }
      break;
    case "simple": // the default state as it is
  }
  return s;
}
