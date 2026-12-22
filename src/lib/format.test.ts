import { describe, expect, it } from "vitest";
import {
  formatDayRange,
  formatDuration,
  formatMoney,
  formatPercent,
  moneyDecimals,
  moneyParts,
  parseNumber,
} from "./format";

describe("parseNumber", () => {
  it.each([
    ["1234", ".", 1234],
    ["1.234,5", ",", 1234.5],
    ["1,234.5", ".", 1234.5],
    ["1.234", ",", 1234], // German grouping
    ["1.234", ".", 1.234], // English decimal
    ["1,5", ",", 1.5],
    ["1,5", ".", 1.5], // not grouping (only one digit after)
    ["1,234", ".", 1234], // English grouping
    ["1 234,50 €", ",", 1234.5],
    ["60.000", ",", 60000],
    ["-3", ".", -3],
    ["abc", ".", undefined],
  ])("parses %j (decimal %j) as %j", (text, decimal, expected) => {
    expect(parseNumber(text, decimal)).toBe(expected);
  });
});

describe("money formatting", () => {
  it("splits value and symbol", () => {
    expect(moneyParts(5333.33, "EUR", "de-DE")).toEqual({ value: "5.333", unit: "€" });
    expect(moneyParts(35.87, "USD", "en-US", 2)).toEqual({ value: "35.87", unit: "$" });
  });

  it("shows non-ISO currency text verbatim", () => {
    expect(moneyParts(10, "kr", "de-DE")).toEqual({ value: "10", unit: "kr" });
    expect(formatMoney(10, "₿", "en-US")).toBe("10\u00a0₿");
  });
});

describe("moneyDecimals", () => {
  it.each([
    [0, 0],
    [12_345, 0],
    [12.5, 2],
    [0.05, 3],
    [0.004, 4],
  ])("%d → %d decimals", (value, decimals) => {
    expect(moneyDecimals(value)).toBe(decimals);
  });
});

describe("formatDuration", () => {
  const nb = (text: string) => text.replace(/ /g, "\u00a0");
  it.each([
    [8, "en", "8 h 00 min"],
    [3.0833, "en", "3 h 05 min"],
    [8, "de", "8 Std. 00 min"],
    [0.5, "de", "30 min"],
    [0.1, "en", "6 min"],
    [3 / 60 + 20 / 3600, "en", "3 min 20 s"],
    [2 / 60, "en", "2 min"],
    [35 / 3600, "en", "35 s"],
    [0.1 / 3600, "en", "< 1 s"],
    [0, "en", "0 min"],
  ] as const)("formats %d h (%s) as %j", (hours, lang, expected) => {
    const units =
      lang === "de"
        ? { hours: "Std.", minutes: "min", seconds: "s" }
        : { hours: "h", minutes: "min", seconds: "s" };
    expect(formatDuration(hours, units)).toBe(nb(expected));
  });
});

describe("non-breaking output", () => {
  it("never breaks between number and unit", () => {
    expect(formatPercent(0.375, "en-US")).toBe("37.5\u00a0%");
    expect(formatMoney(10, "kr", "en-US")).toBe("10\u00a0kr");
    expect(formatDayRange(new Date("2026-01-01"), new Date("2026-03-04"), "en-US")).not.toMatch(
      /[ \u2009]/,
    );
  });
});
