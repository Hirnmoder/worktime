import { useSyncExternalStore } from "react";
import { loadLocal, removeLocal, saveLocal } from "./storage";

/** Appearance of the app: a preference of this device, not part of the user's data. */
export const THEMES = ["system", "light", "dark"] as const;
export type Theme = (typeof THEMES)[number];

const KEY = "theme";
/** Colour of the browser's bars around the page: the page background in hex. */
const BAR_COLOR = { light: "#f5f7fa", dark: "#06080b" };

const isTheme = (x: unknown): x is Theme => THEMES.some((theme) => theme === x);
const lightSystem =
  typeof matchMedia === "function" ? matchMedia("(prefers-color-scheme: light)") : undefined;

function load(): Theme {
  try {
    return loadLocal(KEY, (data) => (isTheme(data) ? data : "system")) ?? "system";
  } catch {
    return "system";
  }
}

let theme = load();
const listeners = new Set<() => void>();

const resolved = (): "light" | "dark" =>
  theme === "system" ? (lightSystem?.matches ? "light" : "dark") : theme;

function apply(): void {
  const now = resolved();
  document.documentElement.classList.toggle("dark", now === "dark");
  document.documentElement.classList.toggle("light", now === "light");
  document
    .querySelector<HTMLMetaElement>('meta[name="theme-color"]')
    ?.setAttribute("content", BAR_COLOR[now]);
  for (const listener of listeners) listener();
}

/** Applies the saved theme and follows the system and other tabs. */
export function initTheme(): void {
  apply();
  lightSystem?.addEventListener("change", apply);
  window.addEventListener("storage", (e) => {
    if (e.key !== null && !e.key.endsWith(`:${KEY}`)) return;
    theme = load();
    apply();
  });
}

export function setTheme(next: Theme): void {
  theme = next;
  try {
    if (next === "system") removeLocal(KEY);
    else saveLocal(KEY, next);
  } catch {
    // Storage is blocked: the choice lasts until the page is closed.
  }
  apply();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The chosen theme and the one it comes down to. */
export function useTheme(): { theme: Theme; resolved: "light" | "dark" } {
  return {
    theme: useSyncExternalStore(subscribe, () => theme),
    resolved: useSyncExternalStore(subscribe, resolved),
  };
}
