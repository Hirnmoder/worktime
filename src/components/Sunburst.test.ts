import { describe, expect, it } from "vitest";
import { roundedSector, type Sector } from "./Sunburst";

const sector = (f0: number, f1: number, r0 = 84, r1 = 152): Sector => ({
  id: "x",
  group: "x",
  color: "red",
  f0,
  f1,
  r0,
  r1,
});

describe("roundedSector", () => {
  it("rounds corners with a stroke that grows the inset shape back to size", () => {
    const { d, stroke } = roundedSector(sector(0, 0.25));
    expect(d).toMatch(/^M .* A .* L .* A .* Z$/);
    expect(stroke).toBe(10); // 2 × corner radius
  });

  it("shrinks the corner radius for thin slices", () => {
    const thin = roundedSector(sector(0, 0.004)); // ~2.1 px wide at the inner radius
    expect(thin.stroke).toBeLessThan(10);
    expect(thin.stroke).toBeGreaterThanOrEqual(0);
  });

  it("draws nothing for empty slices", () => {
    expect(roundedSector(sector(0.3, 0.3)).d).toBe("");
  });
});
