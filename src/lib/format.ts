import type { Language } from "@/domain/model";

/** Locale used for number/date formatting per UI language. */
export function localeFor(language: Language): string {
  return language === "de" ? "de-DE" : "en-US";
}

export interface Parts {
  value: string;
  unit?: string;
}

/** ISO-like codes (3 letters) are formatted by Intl; anything else is shown verbatim as a unit. */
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
  return numberFormat(locale, {
    minimumFractionDigits: Math.min(minDecimals, decimals),
    maximumFractionDigits: decimals,
    useGrouping: grouping,
  }).format(value);
}

/** Money split into number and currency symbol, e.g. { value: "5,333", unit: "€" }. */
export function moneyParts(value: number, currency: string, locale: string, decimals = 0): Parts {
  const code = currency.trim().toUpperCase();
  if (!isCurrencyCode(code)) {
    return { value: formatNumber(value, locale, decimals), unit: currency.trim() || undefined };
  }
  const parts = numberFormat(locale, {
    style: "currency",
    currency: code,
    currencyDisplay: "narrowSymbol",
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).formatToParts(value);
  const unit = parts.find((p) => p.type === "currency")?.value;
  const number = parts
    .filter((p) => p.type !== "currency" && p.type !== "literal")
    .map((p) => p.value)
    .join("");
  return { value: number, unit };
}

function formatMoneyRaw(value: number, currency: string, locale: string, decimals = 0): string {
  const code = currency.trim().toUpperCase();
  if (!isCurrencyCode(code)) {
    const unit = currency.trim();
    return unit
      ? `${formatNumber(value, locale, decimals)}${NBSP}${unit}`
      : formatNumber(value, locale, decimals);
  }
  return numberFormat(locale, {
    style: "currency",
    currency: code,
    currencyDisplay: "narrowSymbol",
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value);
}

/** Money as one unbreakable string, e.g. "5.333 €" or "$64,000". */
export function formatMoney(value: number, currency: string, locale: string, decimals = 0): string {
  return nowrap(formatMoneyRaw(value, currency, locale, decimals));
}

/** Sensible decimals for a money amount: fewer for big values, more for tiny per-second pay. */
export function moneyDecimals(value: number): number {
  const abs = Math.abs(value);
  if (abs >= 1000) return 0;
  if (abs >= 1) return 2;
  if (abs >= 0.01) return 3;
  return 4;
}

/** Non-breaking space: keeps numbers and their units on one line. */
export const NBSP = "\u00a0";

/** Replaces ordinary and thin spaces with non-breaking ones. */
export function nowrap(text: string): string {
  return text.replace(/ /g, NBSP).replace(/\u2009/g, "\u202f");
}

export function formatPercent(share: number, locale: string, decimals = 1): string {
  return `${formatNumber(share * 100, locale, decimals, true, decimals)}${NBSP}%`;
}

/**
 * Duration in hours, with the unit scale chosen by size so small values stay meaningful:
 * ≥ 1 h → "3 h 05 min" · ≥ 10 min → "32 min" · ≥ 1 min → "3 min 20 s" · ≥ 1 s → "35 s" · else "< 1 s".
 */
export function formatDuration(hours: number, language: Language): string {
  const seconds = Math.max(0, hours * 3600);
  const hUnit = language === "de" ? "Std." : "h";
  const join = (...parts: string[]) => parts.join(NBSP);
  if (seconds === 0) return join("0", "min");
  if (seconds < 0.5) return join("<", "1", "s");
  if (seconds < 60) return join(String(Math.round(seconds)), "s");
  if (seconds < 600) {
    const total = Math.round(seconds);
    const m = Math.floor(total / 60);
    const sec = total % 60;
    return sec === 0 ? join(String(m), "min") : join(String(m), "min", String(sec), "s");
  }
  const totalMinutes = Math.round(seconds / 60);
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  if (h === 0) return join(String(m), "min");
  return join(String(h), hUnit, String(m).padStart(2, "0"), "min");
}

export function formatDayRange(start: Date, end: Date, locale: string): string {
  const fmt = new Intl.DateTimeFormat(locale, { month: "short", day: "numeric", timeZone: "UTC" });
  return nowrap(fmt.formatRange(start, end));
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
  let s = text.replace(/[\s'\u00a0\u202f]/g, "").replace(/[^\d.,-]/g, "");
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
    const looksGrouped = chunks.length > 1 && chunks.slice(1).every((c) => /^\d{3}$/.test(c));
    const isDecimal = sep === decimal ? chunks.length === 2 : !looksGrouped;
    s = isDecimal ? chunks.join(".") : chunks.join("");
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : undefined;
}
