import { afterEach, describe, expect, it, vi } from "vitest";
import script from "../../public/theme.js?raw";

const root = document.documentElement;
const barColor = () => document.querySelector('meta[name="theme-color"]')?.getAttribute("content");

/** Class and colour after the script in <head>, and after the app has taken over. */
async function firstAndFinal(saved: string | null, light: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes("light") === light,
    addEventListener: () => {},
  }));
  root.className = "";
  document.head.innerHTML = '<meta name="theme-color" content="#06080b">';
  localStorage.clear();
  if (saved !== null) localStorage.setItem("worktime:theme", saved);
  // oxlint-disable-next-line no-eval -- runs our own file as the page does
  window.eval(script);
  const first = [root.className, barColor()];
  vi.resetModules();
  (await import("./theme")).initTheme();
  return { first, final: [root.className, barColor()] };
}

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
  root.className = "";
});

describe("theme before the first paint", () => {
  it.each([
    [null, true, "light"],
    [null, false, "dark"],
    ['"light"', false, "light"],
    ['"dark"', true, "dark"],
    ['"system"', false, "dark"],
    ["not json", true, "light"],
  ] as const)("saved %s, light system %s: %s", async (saved, light, expected) => {
    const { first, final } = await firstAndFinal(saved, light);
    expect(first[0]).toBe(expected);
    expect(final).toEqual(first);
  });
});
