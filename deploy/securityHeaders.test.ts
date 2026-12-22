import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";

const conf = readFileSync("deploy/security-headers.conf", "utf8");
const csp = /Content-Security-Policy "([^"]+)"/.exec(conf)?.[1] ?? "";
const directive = (name: string) =>
  csp
    .split(";")
    .map((d) => d.trim().split(/\s+/))
    .find(([n]) => n === name)
    ?.slice(1);

describe("security headers", () => {
  // The toast library injects its stylesheet when it is first imported.
  beforeAll(() => import("sonner"));

  it("allows exactly the inline stylesheets the app injects, by hash", () => {
    const styles = [...document.head.querySelectorAll("style")].map((s) => s.textContent ?? "");
    expect(styles.length).toBeGreaterThan(0);
    // The empty one: the element is inserted before its text is added.
    const hashes = ["", ...styles].map(
      (css) => `'sha256-${createHash("sha256").update(css).digest("base64")}'`,
    );
    expect(directive("style-src-elem")?.filter((s) => s.startsWith("'sha256-"))).toEqual(hashes);
  });

  it("denies by default and never allows inline or eval'd scripts", () => {
    expect(directive("default-src")).toEqual(["'none'"]);
    expect(directive("script-src")).toEqual(["'self'"]);
    expect(directive("require-trusted-types-for")).toEqual(["'script'"]);
    expect(csp).not.toMatch(/unsafe-eval|data:|\*/);
  });
});
