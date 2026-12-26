import { describe, expect, it } from "vitest";
import {
  formatDayRange,
  formatDuration,
  formatMoney,
  formatPercent,
  formatProduct,
  formatWeekday,
  labelled,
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
    ["0.125", ",", 0.125], // no group starts with a zero
    ["0,500", ".", 0.5],
    ["-3", ".", -3],
    ["\u22123", ".", -3], // as displayed
    ["31\u202f000,5", ",", 31000.5],
    ["abc", ".", undefined],
    ["1e9", ".", undefined],
  ])("parses %j (decimal %j) as %j", (text, decimal, expected) => {
    expect(parseNumber(text, decimal)).toBe(expected);
  });
});

/** Makes the spaces visible: "_" is a full non-breaking one, "~" a narrow one. */
const visible = (text: string) => text.replaceAll("\u00a0", "_").replaceAll("\u202f", "~");

describe("typography by language", () => {
  const day = (text: string) => new Date(`2026-${text}T00:00:00Z`);
  const units = { hours: "h", minutes: "min", seconds: "s" };

  // percent | € 4000 | € −31000 | CHF 31000 | duration | two months | one month | product
  it.each([
    [
      "en-US",
      "25% | €4,000 | −€31,000 | CHF_31,000 | 3_h_5_min | Jan_1–Apr_20 | Jan_1–20 | 2_×_€5",
    ],
    [
      "de-DE",
      "25~% | 4.000~€ | −31.000~€ | 31.000~CHF | 3~h_5~min | 1._Jan._–_20._Apr. | 1.–20._Jan. | 2~×~5~€",
    ],
    [
      "fr-FR",
      "25~% | 4~000~€ | −31~000~€ | 31~000~CHF | 3~h_5~min | 1er_janv.~–~20_avr. | 1er–20_janv. | 2_×_5~€",
    ],
    [
      "es-ES",
      "25~% | 4000~€ | −31~000~€ | 31~000~CHF | 3~h_5~min | 1_ene-20_abr | 1-20_ene | 2~×~5~€",
    ],
    [
      "it-IT",
      "25% | 4.000~€ | −31.000~€ | 31.000~CHF | 3~h_5~min | 1_gen_-_20_apr | 1-20_gen | 2_×_5~€",
    ],
    [
      "pt-PT",
      "25~% | 4~000~€ | −31~000~€ | 31~000~CHF | 3~h_5~min | 1_jan._–_20_abr. | 1–20_jan. | 2_×_5~€",
    ],
    [
      "nl-NL",
      "25% | €_4.000 | €_−31.000 | 31.000_CHF | 3_h_5_min | 1_jan_–_20_apr | 1–20_jan | 2_×_€_5",
    ],
    [
      "da-DK",
      "25_% | 4.000_€ | −31.000_€ | 31.000_CHF | 3_h_5_min | 1._jan._–_20._apr. | 1.-20._jan. | 2_×_5_€",
    ],
    [
      "sv-SE",
      "25_% | 4~000_€ | −31~000_€ | 31~000_CHF | 3_h_5_min | 1_jan.–20_apr. | 1–20_jan. | 2_×_5_€",
    ],
    [
      "nb-NO",
      "25_% | 4~000_€ | −31~000_€ | CHF_31~000 | 3_h_5_min | 1._jan.–20._apr. | 1.–20._jan. | 2_×_5_€",
    ],
    [
      "fi-FI",
      "25~% | 4~000~€ | −31~000~€ | 31~000~CHF | 3~h_5~min | 1.1.–20.4. | 1.–20.1. | 2_×_5~€",
    ],
  ])("follows the rules of %s", (locale, expected) => {
    const figures = [
      formatPercent(0.25, locale, 0),
      formatMoney(4000, "EUR", locale),
      formatMoney(-31_000, "EUR", locale),
      formatMoney(31_000, "CHF", locale),
      formatDuration(3 + 5 / 60, units, locale),
      formatDayRange(day("01-01"), day("04-20"), locale),
      formatDayRange(day("01-01"), day("01-20"), locale),
      formatProduct(2, formatMoney(5, "EUR", locale), locale),
    ];
    expect(figures.map(visible).join(" | ")).toBe(expected);
  });

  it("shows a single day once, and the weekday before it", () => {
    expect(formatDayRange(day("01-02"), day("01-02"), "de-DE")).toBe("2.\u00a0Jan.");
    expect(formatWeekday(day("01-01"), "en-US")).toBe("Thu, Jan\u00a01");
    expect(formatWeekday(day("01-01"), "fr-FR")).toBe("jeu. 1er\u00a0janv.");
  });

  it("sets a space before the colon in French only", () => {
    expect(visible(labelled("Total", "5", "fr-FR"))).toBe("Total_:_5");
    expect(visible(labelled("Total", "5", "en-US"))).toBe("Total:_5");
  });
});

describe("money formatting", () => {
  it("splits value and symbol", () => {
    expect(moneyParts(5333.33, "EUR", "de-DE")).toEqual({ value: "5.333", unit: "€" });
    expect(moneyParts(35.87, "USD", "en-US", 2)).toEqual({
      value: "35.87",
      unit: "$",
      unitFirst: true,
    });
  });

  it("treats other currency text like a symbol, but keeps letters off the number", () => {
    expect(moneyParts(10, "kr", "de-DE")).toEqual({ value: "10", unit: "kr" });
    expect(formatMoney(10, "₿", "en-US")).toBe("₿10");
    expect(visible(formatMoney(10, "kr", "en-US"))).toBe("kr_10");
    expect(formatMoney(10, "", "en-US")).toBe("10");
  });

  it("never shows a negative zero", () => {
    expect(formatMoney(-0.2, "EUR", "en-US")).toBe("€0");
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
    [8, "en", "8 h"],
    [3.0833, "en", "3 h 5 min"],
    [8, "de", "8 Std."],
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
    expect(formatDuration(hours, units, "en-US")).toBe(nb(expected));
  });
});
