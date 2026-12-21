import { describe, expect, it } from "vitest";
import { decimalsOf, niceCeil, niceStep } from "./SliderBox";

describe("slider maths", () => {
  it.each([
    [0.25, 2],
    [0.5, 1],
    [10, 0],
    [0.0001, 4],
    [2.5, 1],
  ])("decimalsOf(%d) = %d", (step, expected) => expect(decimalsOf(step)).toBe(expected));

  it("rounds ranges up to nice numbers", () => {
    expect(niceCeil(120_000)).toBe(150_000);
    expect(niceCeil(151_000)).toBe(200_000);
    expect(niceCeil(7)).toBe(8);
    expect(niceCeil(0.012)).toBe(0.015);
  });

  it("picks 1/2/5 steps", () => {
    expect(niceStep(750)).toBe(1000);
    expect(niceStep(600)).toBe(500);
    expect(niceStep(0.06)).toBe(0.05);
    expect(niceStep(25)).toBe(20);
  });
});
