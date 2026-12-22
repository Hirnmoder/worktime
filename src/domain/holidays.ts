import {
  addDays,
  easterSunday,
  isoDay,
  nthWeekdayOfMonth,
  utcDate,
  weekday,
  type Weekday,
} from "./calendar";

/**
 * Public holidays for supported regions.
 *
 * Scope notes (kept deliberately simple; users can unlink and override the count):
 * - Germany: national + state holidays. Holidays that apply only in some
 *   municipalities (Corpus Christi in parts of SN/TH, Augsburg Peace Festival)
 *   are omitted; Assumption Day is counted for BY (majority of municipalities,
 *   incl. Munich) and SL.
 * - Switzerland: the set observed in most cantons. Cantonal rules vary widely.
 * - USA: federal holidays with the observed-day rule (Sat → Fri, Sun → Mon).
 */

export const GERMAN_STATES = [
  "BW",
  "BY",
  "BE",
  "BB",
  "HB",
  "HH",
  "HE",
  "MV",
  "NI",
  "NW",
  "RP",
  "SL",
  "SN",
  "ST",
  "SH",
  "TH",
] as const;
export type GermanState = (typeof GERMAN_STATES)[number];

export const REGIONS = [
  ...GERMAN_STATES.map((s) => `DE-${s}` as const),
  "AT",
  "CH",
  "US",
  "OTHER",
] as const;
export type RegionId = (typeof REGIONS)[number];

export function isRegionId(value: string): value is RegionId {
  return (REGIONS as readonly string[]).includes(value);
}

export interface Holiday {
  date: Date;
  /** Stable key for translation, e.g. "goodFriday". */
  key: string;
}

type Rule = (year: number) => Holiday | undefined;

const fixed =
  (key: string, month: number, day: number, fromYear = 0): Rule =>
  (year) =>
    year >= fromYear ? { key, date: utcDate(year, month, day) } : undefined;

const easterOffset =
  (key: string, offset: number): Rule =>
  (year) => ({ key, date: addDays(easterSunday(year), offset) });

const onlyIn =
  (years: number[], rule: Rule): Rule =>
  (year) =>
    years.includes(year) ? rule(year) : undefined;

const goodFriday = easterOffset("goodFriday", -2);
const easterSundayRule = easterOffset("easterSunday", 0);
const easterMonday = easterOffset("easterMonday", 1);
const ascension = easterOffset("ascension", 39);
const whitSunday = easterOffset("whitSunday", 49);
const whitMonday = easterOffset("whitMonday", 50);
const corpusChristi = easterOffset("corpusChristi", 60);

/** Buß- und Bettag: the Wednesday before November 23. */
const repentanceDay: Rule = (year) => {
  const nov23 = utcDate(year, 11, 23);
  const back = (weekday(nov23) - 3 + 7) % 7 || 7;
  return { key: "repentanceDay", date: addDays(nov23, -back) };
};

const GERMANY_NATIONAL: Rule[] = [
  fixed("newYear", 1, 1),
  goodFriday,
  easterMonday,
  fixed("labourDay", 5, 1),
  ascension,
  whitMonday,
  fixed("germanUnity", 10, 3),
  fixed("christmas", 12, 25),
  fixed("boxingDay", 12, 26),
  // 500th anniversary of the Reformation: nationwide in 2017.
  onlyIn([2017], fixed("reformationDay", 10, 31)),
];

const epiphany = fixed("epiphany", 1, 6);
const allSaints = fixed("allSaints", 11, 1);
const assumption = fixed("assumption", 8, 15);
const reformation = fixed("reformationDay", 10, 31);
// In 2017 these states already get the nationwide holiday; duplicates are merged later.
const reformationSince2018 = fixed("reformationDay", 10, 31, 2018);

const GERMANY_STATE: Record<GermanState, Rule[]> = {
  BW: [epiphany, corpusChristi, allSaints],
  BY: [epiphany, corpusChristi, assumption, allSaints],
  BE: [
    fixed("womensDay", 3, 8, 2019),
    onlyIn([2020, 2025], fixed("liberationDay", 5, 8)),
    // 75th anniversary of the 1953 uprising in East Germany.
    onlyIn([2028], fixed("uprisingDay", 6, 17)),
  ],
  BB: [easterSundayRule, whitSunday, reformation],
  HB: [reformationSince2018],
  HH: [reformationSince2018],
  HE: [corpusChristi],
  MV: [fixed("womensDay", 3, 8, 2023), reformation],
  NI: [reformationSince2018],
  NW: [corpusChristi, allSaints],
  RP: [corpusChristi, allSaints],
  SL: [corpusChristi, assumption, allSaints],
  SN: [reformation, repentanceDay],
  ST: [epiphany, reformation],
  SH: [reformationSince2018],
  TH: [fixed("childrensDay", 9, 20, 2019), reformation],
};

const AUSTRIA: Rule[] = [
  fixed("newYear", 1, 1),
  epiphany,
  easterMonday,
  fixed("labourDay", 5, 1),
  ascension,
  whitMonday,
  corpusChristi,
  assumption,
  fixed("nationalDay", 10, 26),
  allSaints,
  fixed("immaculateConception", 12, 8),
  fixed("christmas", 12, 25),
  fixed("stStephensDay", 12, 26),
];

const SWITZERLAND: Rule[] = [
  fixed("newYear", 1, 1),
  goodFriday,
  easterMonday,
  ascension,
  whitMonday,
  fixed("swissNationalDay", 8, 1),
  fixed("christmas", 12, 25),
  fixed("stStephensDay", 12, 26),
];

/** US federal holidays as observed: Saturday → Friday before, Sunday → Monday after. */
function observed(key: string, date: Date): Holiday {
  const wd = weekday(date);
  return { key, date: wd === 6 ? addDays(date, -1) : wd === 0 ? addDays(date, 1) : date };
}

function usFederal(year: number): Holiday[] {
  const forYear = (y: number): Holiday[] => {
    const list: Holiday[] = [
      observed("newYear", utcDate(y, 1, 1)),
      { key: "mlkDay", date: nthWeekdayOfMonth(y, 1, 1, 3) },
      { key: "presidentsDay", date: nthWeekdayOfMonth(y, 2, 1, 3) },
      { key: "memorialDay", date: nthWeekdayOfMonth(y, 5, 1, -1) },
      observed("independenceDay", utcDate(y, 7, 4)),
      { key: "laborDayUs", date: nthWeekdayOfMonth(y, 9, 1, 1) },
      { key: "columbusDay", date: nthWeekdayOfMonth(y, 10, 1, 2) },
      observed("veteransDay", utcDate(y, 11, 11)),
      { key: "thanksgiving", date: nthWeekdayOfMonth(y, 11, 4, 4) },
      observed("christmas", utcDate(y, 12, 25)),
    ];
    if (y >= 2021) list.push(observed("juneteenth", utcDate(y, 6, 19)));
    return list;
  };
  // New Year's Day on a Saturday is observed on Dec 31 of the previous year.
  return [...forYear(year), ...forYear(year + 1)].filter((h) => h.date.getUTCFullYear() === year);
}

/** All public holidays of a region in a year, sorted by date, without duplicates. */
export function holidaysFor(region: RegionId, year: number): Holiday[] {
  let list: Holiday[];
  if (region.startsWith("DE-")) {
    const state = region.slice(3) as GermanState;
    list = [...GERMANY_NATIONAL, ...GERMANY_STATE[state]]
      .map((rule) => rule(year))
      .filter((h): h is Holiday => h !== undefined);
  } else if (region === "AT" || region === "CH") {
    list = (region === "AT" ? AUSTRIA : SWITZERLAND)
      .map((rule) => rule(year))
      .filter((h): h is Holiday => h !== undefined);
  } else if (region === "US") {
    list = usFederal(year);
  } else {
    list = [];
  }

  const byDay = new Map<string, Holiday>();
  for (const h of list) if (!byDay.has(isoDay(h.date))) byDay.set(isoDay(h.date), h);
  return [...byDay.values()].toSorted((a, b) => a.date.getTime() - b.date.getTime());
}

/** Holidays that fall on one of the person's work weekdays (only those reduce work days). */
export function holidaysOnWorkdays(
  region: RegionId,
  year: number,
  workdays: Set<Weekday>,
): Holiday[] {
  return holidaysFor(region, year).filter((h) => workdays.has(weekday(h.date)));
}
