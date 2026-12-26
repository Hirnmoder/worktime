import { MINUS, NBSP, typographyOf } from "./typography";

/** Unit labels of a duration ("h", "min", "s"), from the UI language. */
export interface DurationUnits {
  hours: string;
  minutes: string;
  seconds: string;
}

export interface Parts {
  value: string;
  unit?: string;
  /** The unit stands before the value in this language ("€ 5"). */
  unitFirst?: boolean;
}

/** ISO-like codes (3 letters) are known to Intl; anything else is shown verbatim as a unit. */
function isCurrencyCode(currency: string): boolean {
  return /^[A-Z]{3}$/.test(currency);
}

const cache = new Map<string, Intl.NumberFormat>();
function numberFormat(locale: string, options: Intl.NumberFormatOptions): Intl.NumberFormat {
  const key = locale + JSON.stringify(options);
  let nf = cache.get(key);
  if (!nf) {
    nf = new Intl.NumberFormat(locale, options);
    cache.set(key, nf);
  }
  return nf;
}

/** Formats with up to `decimals` fraction digits (at least `minDecimals`). */
export function formatNumber(
  value: number,
  locale: string,
  decimals = 0,
  grouping = true,
  minDecimals = decimals,
): string {
  const { group, groupFromFive } = typographyOf(locale);
  return numberFormat(locale, {
    minimumFractionDigits: Math.min(minDecimals, decimals),
    maximumFractionDigits: decimals,
    useGrouping: grouping && (groupFromFive ? "min2" : "always"),
    signDisplay: "negative", // no "−0"
  })
    .formatToParts(value)
    .map((p) => (p.type === "group" ? group : p.type === "minusSign" ? MINUS : p.value))
    .join("");
}

/** The symbol of a currency ("€"), its code if it has none ("CHF"), or the text as entered. */
function currencyUnit(currency: string, locale: string): string {
  const code = currency.trim().toUpperCase();
  if (!isCurrencyCode(code)) return currency.trim();
  const options = { style: "currency", currency: code, currencyDisplay: "narrowSymbol" } as const;
  const parts = numberFormat(locale, options).formatToParts(0);
  return parts.find((p) => p.type === "currency")?.value ?? code;
}

function placementOf(unit: string, locale: string) {
  const { symbol, code } = typographyOf(locale);
  const placement = isCurrencyCode(unit) ? code : symbol;
  // Letters never touch the number: "$5", but "kr 5".
  return /\p{L}$/u.test(unit) && !placement.space ? { ...placement, space: NBSP } : placement;
}

/** Money split into number and currency symbol, e.g. { value: "5,333", unit: "€" }. */
export function moneyParts(value: number, currency: string, locale: string, decimals = 0): Parts {
  const unit = currencyUnit(currency, locale);
  const number = formatNumber(value, locale, decimals);
  if (!unit) return { value: number };
  return placementOf(unit, locale).before
    ? { value: number, unit, unitFirst: true }
    : { value: number, unit };
}

/** Money as one unbreakable string, set as usual in the language: "5.333 €" or "$64,000". */
export function formatMoney(value: number, currency: string, locale: string, decimals = 0): string {
  const { value: number, unit } = moneyParts(value, currency, locale, decimals);
  if (!unit) return number;
  const { before, space } = placementOf(unit, locale);
  if (!before) return number + space + unit;
  if (typographyOf(locale).minusFirst && number.startsWith(MINUS))
    return MINUS + unit + space + number.slice(MINUS.length);
  return unit + space + number;
}

/** Sensible decimals for a money amount: fewer for big values, more for tiny per-second pay. */
export function moneyDecimals(value: number): number {
  const abs = Math.abs(value);
  if (abs === 0 || abs >= 1000) return 0;
  if (abs >= 1) return 2;
  if (abs >= 0.01) return 3;
  return 4;
}

/** A share as percentage, spaced as usual in the language: "37.5%" or "37,5 %". */
export function formatPercent(
  share: number,
  locale: string,
  decimals = 1,
  minDecimals = decimals,
): string {
  const number = formatNumber(share * 100, locale, decimals, true, minDecimals);
  return `${number}${typographyOf(locale).percent}%`;
}

/** A label and what it introduces: "Total: 5". */
export function labelled(label: string, text: string, locale: string): string {
  return `${label}${typographyOf(locale).colon ?? ":"}${NBSP}${text}`;
}

/** A number with a unit symbol such as h: "40 h". */
export function withUnit(number: string, unit: string, locale: string): string {
  return `${number}${typographyOf(locale).unit}${unit}`;
}

/** A count times an amount: "2 × €259". */
export function formatProduct(count: number, amount: string, locale: string): string {
  const { times } = typographyOf(locale);
  return `${formatNumber(count, locale)}${times}×${times}${amount}`;
}

/**
 * Duration in hours, with the unit scale chosen by size so small values stay meaningful:
 * ≥ 1 h → "3 h 5 min" · ≥ 10 min → "32 min" · ≥ 1 min → "3 min 20 s" · ≥ 1 s → "35 s" · else "< 1 s".
 */
export function formatDuration(hours: number, units: DurationUnits, locale: string): string {
  const seconds = Math.max(0, hours * 3600);
  const { hours: hUnit, minutes: mUnit, seconds: sUnit } = units;
  const { unit: space } = typographyOf(locale);
  const pair = (value: number, unit: string) => `${value}${space}${unit}`;
  if (seconds === 0) return pair(0, mUnit);
  if (seconds < 0.5) return `<${NBSP}${pair(1, sUnit)}`;
  if (Math.round(seconds) < 60) return pair(Math.round(seconds), sUnit);
  if (seconds < 600) {
    const total = Math.round(seconds);
    const m = pair(Math.floor(total / 60), mUnit);
    return total % 60 === 0 ? m : `${m}${NBSP}${pair(total % 60, sUnit)}`;
  }
  const totalMinutes = Math.round(seconds / 60);
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  if (h === 0) return pair(m, mUnit);
  return m === 0 ? pair(h, hUnit) : `${pair(h, hUnit)}${NBSP}${pair(m, mUnit)}`;
}

function monthName(date: Date, locale: string): string {
  const monthOf = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locale, { ...options, timeZone: "UTC" })
      .formatToParts(date)
      .find((p) => p.type === "month")?.value ?? "";
  if (locale.startsWith("fi")) return `${date.getUTCMonth() + 1}.`;
  const inDate = monthOf({ day: "numeric", month: "short" });
  // Some languages fall back to a number next to a day, although the name is more usual.
  return /^\d/.test(inDate) ? monthOf({ month: "short" }) : inDate;
}

/** Day and month: "Jan 1", "1. Jan.", "1er janv.". */
export function formatDay(date: Date, locale: string): string {
  const { day, date: join } = typographyOf(locale);
  return join(day(date.getUTCDate()), monthName(date, locale));
}

/** With the weekday before it: "Thu, Jan 1". */
export function formatWeekday(date: Date, locale: string): string {
  const options = { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" } as const;
  const parts = new Intl.DateTimeFormat(locale, options).formatToParts(date);
  const at = parts.findIndex((p) => p.type === "weekday");
  return `${parts[at].value}${parts[at + 1].value}${formatDay(date, locale)}`;
}

export function formatDayRange(start: Date, end: Date, locale: string): string {
  const { day, date, dayRange, dateRange } = typographyOf(locale);
  const last = formatDay(end, locale);
  if (formatDay(start, locale) === last) return last;
  if (start.getUTCMonth() !== end.getUTCMonth())
    return `${formatDay(start, locale)}${dateRange}${last}`;
  const days = `${day(start.getUTCDate())}${dayRange}${day(end.getUTCDate())}`;
  return date(days, monthName(end, locale));
}

export function decimalSeparator(locale: string): string {
  return (
    numberFormat(locale, {})
      .formatToParts(1.5)
      .find((p) => p.type === "decimal")?.value ?? "."
  );
}

/**
 * Parses user-typed numbers such as "1.234,5", "1,234.5", "1234.5" or "1 234,5".
 * - Both "." and "," present: the last one is the decimal separator.
 * - Only one kind: it is the locale's decimal separator → decimal; otherwise it is
 *   grouping if every occurrence is followed by exactly three digits, else decimal.
 */
export function parseNumber(text: string, decimal = "."): number | undefined {
  if (/\de\d/i.test(text)) return undefined; // "1e9" is not 19
  let s = text
    .replace(/\u2212/g, "-")
    .replace(/[\s'\u00a0\u202f]/g, "")
    .replace(/[^\d.,-]/g, "");
  if (!/\d/.test(s)) return undefined;

  const hasDot = s.includes(".");
  const hasComma = s.includes(",");
  if (hasDot && hasComma) {
    const dec = s.lastIndexOf(".") > s.lastIndexOf(",") ? "." : ",";
    s = s
      .split(dec === "." ? "," : ".")
      .join("")
      .replace(dec, ".");
  } else if (hasDot || hasComma) {
    const sep = hasDot ? "." : ",";
    const chunks = s.split(sep);
    // "0.125" is no grouped number, whatever the language.
    const looksGrouped =
      /^-?[1-9]\d{0,2}$/.test(chunks[0]) && chunks.slice(1).every((c) => /^\d{3}$/.test(c));
    const isDecimal = sep === decimal ? chunks.length === 2 : !looksGrouped;
    s = isDecimal ? chunks.join(".") : chunks.join("");
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : undefined;
}
