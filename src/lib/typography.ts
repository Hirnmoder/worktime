/** Non-breaking space: keeps what belongs together on one line. */
export const NBSP = "\u00a0";
/** Half as wide, also non-breaking. */
export const NNBSP = "\u202f";
/** The real minus sign; a hyphen is too short. */
export const MINUS = "\u2212";

/** How a language sets figures. Browsers (Intl) differ from these rules in many details. */
export interface Typography {
  /** Space before the percent sign. */
  percent: string;
  /** Thousands separator. */
  group: string;
  /** Four-digit numbers stay ungrouped ("4000", but "31 000"). */
  groupFromFive?: boolean;
  /** Where a currency symbol (€) and a currency code (CHF) stand, and the space between. */
  symbol: Placement;
  code: Placement;
  /** "−€5" instead of "€−5" (only for a unit before the amount). */
  minusFirst?: boolean;
  /** Space before unit symbols such as h, min or km; whole words always take a full one. */
  unit: string;
  /** Colon after a label (French sets a space before it). */
  colon?: string;
  /** Space around the multiplication sign. */
  times: string;
  /** Day of the month, and a date from that day and its month. */
  day: (day: number) => string;
  date: (day: string, month: string) => string;
  /** Between two days of the same month, and between two complete dates. */
  dayRange: string;
  dateRange: string;
}

interface Placement {
  before: boolean;
  space: string;
}

const before = (space: string): Placement => ({ before: true, space });
const after = (space: string): Placement => ({ before: false, space });

const plainDay = (day: number) => String(day);
const ordinalDay = (day: number) => `${day}.`;
const dayMonth = (day: string, month: string) => `${day}${NBSP}${month}`;

const spacedDash = `${NBSP}–${NBSP}`;

/**
 * By language, following its own authorities: Chicago Manual and Microsoft (en), Duden (de),
 * Imprimerie nationale and the EU style guide (fr), RAE (es), Italian typographic guides (it),
 * the EU style guide and NP 9 (pt), Taaladvies (nl), Dansk Sprognævn (da), Språkrådet (sv, nb),
 * Kotus (fi). Where they only ask for "a space", its width follows good typesetting there.
 */
const TYPOGRAPHY: Record<string, Typography> = {
  en: {
    percent: "",
    group: ",",
    symbol: before(""),
    code: before(NBSP),
    minusFirst: true,
    unit: NBSP,
    times: NBSP,
    day: plainDay,
    date: (day, month) => `${month}${NBSP}${day}`,
    dayRange: "–",
    dateRange: "–",
  },
  de: {
    percent: NNBSP,
    group: ".",
    symbol: after(NNBSP),
    code: after(NNBSP),
    unit: NNBSP,
    times: NNBSP,
    day: ordinalDay,
    date: dayMonth,
    dayRange: "–",
    dateRange: spacedDash,
  },
  fr: {
    percent: NNBSP,
    group: NNBSP,
    symbol: after(NNBSP),
    code: after(NNBSP),
    unit: NNBSP,
    colon: `${NBSP}:`,
    times: NBSP,
    day: (day) => (day === 1 ? "1er" : String(day)),
    date: dayMonth,
    dayRange: "–",
    dateRange: `${NNBSP}–${NNBSP}`,
  },
  es: {
    percent: NNBSP,
    group: NNBSP,
    groupFromFive: true,
    symbol: after(NNBSP),
    code: after(NNBSP),
    unit: NNBSP,
    times: NNBSP,
    day: plainDay,
    date: dayMonth,
    dayRange: "-",
    dateRange: "-",
  },
  it: {
    percent: "",
    group: ".",
    symbol: after(NNBSP),
    code: after(NNBSP),
    unit: NNBSP,
    times: NBSP,
    day: plainDay,
    date: dayMonth,
    dayRange: "-",
    dateRange: `${NBSP}-${NBSP}`,
  },
  pt: {
    percent: NNBSP,
    group: NNBSP,
    symbol: after(NNBSP),
    code: after(NNBSP),
    unit: NNBSP,
    times: NBSP,
    day: plainDay,
    date: dayMonth,
    dayRange: "–",
    dateRange: spacedDash,
  },
  nl: {
    percent: "",
    group: ".",
    symbol: before(NBSP),
    code: after(NBSP),
    unit: NBSP,
    times: NBSP,
    day: plainDay,
    date: dayMonth,
    dayRange: "–",
    dateRange: spacedDash,
  },
  da: {
    percent: NBSP,
    group: ".",
    symbol: after(NBSP),
    code: after(NBSP),
    unit: NBSP,
    times: NBSP,
    day: ordinalDay,
    date: dayMonth,
    dayRange: "-",
    dateRange: spacedDash,
  },
  sv: {
    percent: NBSP,
    group: NNBSP,
    symbol: after(NBSP),
    code: after(NBSP),
    unit: NBSP,
    times: NBSP,
    day: plainDay,
    date: dayMonth,
    dayRange: "–",
    dateRange: "–",
  },
  nb: {
    percent: NBSP,
    group: NNBSP,
    symbol: after(NBSP),
    code: before(NBSP),
    unit: NBSP,
    times: NBSP,
    day: ordinalDay,
    date: dayMonth,
    dayRange: "–",
    dateRange: "–",
  },
  fi: {
    percent: NNBSP,
    group: NNBSP,
    symbol: after(NNBSP),
    code: after(NNBSP),
    unit: NNBSP,
    times: NBSP,
    day: ordinalDay,
    date: (day, month) => day + month, // "1.1."
    dayRange: "–",
    dateRange: "–",
  },
};

/** The rules for a BCP 47 locale such as "de-DE" (English for unknown ones). */
export function typographyOf(locale: string): Typography {
  return TYPOGRAPHY[locale.split("-")[0]] ?? TYPOGRAPHY.en;
}
