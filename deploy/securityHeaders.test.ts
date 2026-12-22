import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { render } from "@testing-library/react";
import { createElement } from "react";
import { beforeAll, describe, expect, it } from "vitest";
import { Select, SelectContent, SelectItem } from "@/components/ui/select";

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
    const count = () => document.querySelectorAll("style").length;
    const fromToasts = count();
    expect(fromToasts).toBeGreaterThan(0);

    // Base UI adds a stylesheet when a dropdown opens.
    const item = createElement(SelectItem, { value: "a" }, "A");
    render(createElement(Select, { defaultOpen: true }, createElement(SelectContent, null, item)));
    expect(count()).toBeGreaterThan(fromToasts);

    const styles = [...document.querySelectorAll("style")].map((s) => s.textContent ?? "");
    // The empty one: the toast library inserts its element before adding the text.
    const hashes = ["", ...styles].map(
      (css) => `'sha256-${createHash("sha256").update(css).digest("base64")}'`,
    );
    const allowed = directive("style-src-elem") ?? [];
    expect(new Set(allowed.filter((s) => s.startsWith("'sha256-")))).toEqual(new Set(hashes));
    expect(allowed).not.toContain("'unsafe-inline'");
  });

  it("denies by default and never allows inline or eval'd scripts", () => {
    expect(directive("default-src")).toEqual(["'none'"]);
    expect(directive("script-src")).toEqual(["'self'"]);
    expect(directive("require-trusted-types-for")).toEqual(["'script'"]);
    expect(csp).not.toMatch(/unsafe-eval|data:|\*/);
  });
});
