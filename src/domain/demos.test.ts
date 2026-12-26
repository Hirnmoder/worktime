import { describe, expect, it } from "vitest";
import {
  computeBreakdown,
  computeTime,
  withChildBenefit,
  yearlyEarnings,
  yearlyTaxes,
} from "./compute";
import { DEMOS, createDemo, startDemo, type DemoId } from "./demos";
import { LANGUAGES, parseAppState } from "./model";

const now = new Date("2026-06-01T12:00:00Z");
const demo = (id: DemoId, locale = "de-DE") =>
  withChildBenefit(createDemo(id, undefined, locale, now));

describe("examples", () => {
  it.each(DEMOS)("%s is valid in every language", (id) => {
    for (const language of LANGUAGES) {
      const s = withChildBenefit(createDemo(id, language, "de-DE", now));
      expect(parseAppState(structuredClone(s))).toEqual(s);
      expect(s.settings.language).toBe(language);
    }
  });

  it.each(DEMOS.filter((id) => id !== "blank"))("%s leaves some money over", (id) => {
    const s = demo(id);
    const b = computeBreakdown(s, computeTime(s));
    const free = b.groups.find((g) => g.group === "free")?.yearly ?? 0;
    expect(b.deficit).toBe(0);
    expect(free / b.basis).toBeGreaterThan(0.02);
    expect(free / b.basis).toBeLessThan(0.3);
  });

  it("shows the whole German calculation in the Bavarian example", () => {
    const s = demo("bavaria");
    expect(computeTime(s).hoursPerWeek).toBe(40);
    expect(s.earnings.map((e) => e.type)).toEqual(["job", "partnerJob", "capital", "childBenefit"]);
    expect(yearlyEarnings(s)).toBe(73_000 + 34_000 + 4_000 + 2 * 259 * 12);
    expect(yearlyTaxes(s, computeTime(s)) / 111_000).toBeGreaterThan(0.25);
  });

  it("sets up the other work weeks and currencies", () => {
    const four = computeTime(demo("fourDays"));
    expect([four.daysPerWeek, four.hoursPerWeek]).toEqual([4, 40]);
    const swiss = demo("switzerland");
    expect([swiss.settings.currency, swiss.time.region]).toEqual(["CHF", "CH"]);
    expect(computeTime(swiss).hoursPerWeek).toBeCloseTo(42, 9);
    const austria = demo("austria");
    expect(computeTime(austria).hoursPerWeek).toBeCloseTo(38.5, 9);
    expect(56_000 - yearlyTaxes(austria, computeTime(austria))).toBeCloseTo(38_976, 0);
  });

  it("starts blank with the calendar and currency of the visitor", () => {
    expect(yearlyEarnings(demo("blank"))).toBe(0);
    expect(demo("blank").taxAuto).toBe(true);
    expect(demo("blank", "fr-CH").settings.currency).toBe("CHF");
    const us = demo("blank", "en-US");
    expect([us.time.region, us.taxAuto, us.settings.currency]).toEqual(["US", false, "EUR"]);
  });

  it("picks the first example by language and country", () => {
    const picks = ["de-DE", "de", "de-AT", "de-CH", "fr-CH", "fr-FR", "en-US"].map((l) =>
      startDemo(l),
    );
    expect(picks).toEqual([
      "bavaria",
      "bavaria",
      "austria",
      "switzerland",
      "switzerland",
      "simple",
      "simple",
    ]);
  });
});
