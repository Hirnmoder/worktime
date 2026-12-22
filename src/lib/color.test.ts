import { describe, expect, it } from "vitest";
import { toHexColor } from "./color";

describe("toHexColor", () => {
  it.each([
    ["oklch(0.59 0.19 260)", "#3077ec"], // --prime-blue
    ["oklch(0.83 0.155 93)", "#eac436"], // --prime-yellow
    ["oklch(0.6 0.2 295)", "#8c5ee8"], // --prime-violet
    ["oklch(1 0 none)", "#ffffff"],
    ["rgb(245, 128, 40)", "#f58028"],
  ])("converts %s", (css, hex) => {
    expect(toHexColor(css)).toBe(hex);
  });

  it("blends translucent colours onto the backdrop", () => {
    expect(toHexColor("oklch(1 0 0 / 0.2)", "rgb(0, 0, 0)")).toBe("#333333");
    expect(toHexColor("rgba(255, 255, 255, 0.5)", "oklch(1 0 0)")).toBe("#ffffff");
  });

  it("returns other notations unchanged", () => {
    expect(toHexColor("color(display-p3 1 0 0)")).toBe("color(display-p3 1 0 0)");
  });
});
