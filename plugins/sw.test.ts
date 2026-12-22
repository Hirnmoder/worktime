// @vitest-environment node
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";

const SCOPE = "https://example.org/app/";

/** Loads sw.js with fake worker globals; returns a fetch dispatcher. */
function loadWorker(precache: string[]) {
  const source = readFileSync(new URL("./sw.js", import.meta.url), "utf8")
    .replace("__VERSION__", "test")
    .replace(`'"__PRECACHE__"'`, `'${JSON.stringify(precache)}'`);
  const listeners = new Map<string, (event: unknown) => void>();
  const self = {
    registration: { scope: SCOPE },
    addEventListener: (type: string, fn: (event: unknown) => void) => listeners.set(type, fn),
  };
  // Handlers may start cache work; it never settles here, only routing is tested.
  const caches = { open: () => new Promise(() => {}) };
  runInNewContext(source, { self, caches, URL, JSON, Set });
  return (url: string, mode: "navigate" | "no-cors" = "no-cors", method = "GET") => {
    const respondWith = vi.fn<(response: unknown) => void>();
    listeners.get("fetch")?.({ request: { url, mode, method }, respondWith });
    return respondWith.mock.calls.length > 0;
  };
}

describe("service worker", () => {
  const handles = loadWorker(["./", "assets/index-abc.js", "licenses.json"]);

  it("serves the app page and its own files", () => {
    expect(handles(SCOPE, "navigate")).toBe(true);
    expect(handles(`${SCOPE}index.html`, "navigate")).toBe(true);
    expect(handles(`${SCOPE}?x=1#s=token`, "navigate")).toBe(true);
    expect(handles(`${SCOPE}assets/index-abc.js`)).toBe(true);
    expect(handles(`${SCOPE}licenses.json`)).toBe(true);
  });

  it("leaves everything else to the network, like the hoster's imprint", () => {
    expect(handles("https://example.org/legal.html", "navigate")).toBe(false);
    expect(handles(`${SCOPE}legal.html`, "navigate")).toBe(false);
    expect(handles(`${SCOPE}assets/other.js`)).toBe(false);
    expect(handles("https://cdn.example.com/x.js")).toBe(false);
    expect(handles(`${SCOPE}assets/index-abc.js`, "no-cors", "POST")).toBe(false);
  });
});
