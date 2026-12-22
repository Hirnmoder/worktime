// @vitest-environment node
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { gitVersion } from "./version.ts";

describe("gitVersion", () => {
  let dir: string;
  const git = (...args: string[]) =>
    execFileSync(
      "git",
      [
        "-c",
        "user.name=t",
        "-c",
        "user.email=t@example.invalid",
        "-c",
        "commit.gpgsign=false",
      ].concat(args),
      { cwd: dir, stdio: "ignore" },
    );
  const commit = (text: string) => {
    writeFileSync(join(dir, "file"), text);
    git("add", "file");
    git("commit", "-m", text);
  };

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "worktime-version-"));
  });
  afterEach(() => rmSync(dir, { recursive: true }));

  it("is the commit hash until there is a tag, then follows the tags", () => {
    git("init");
    commit("one");
    expect(gitVersion(dir)).toMatch(/^[0-9a-f]{7,}$/);
    git("tag", "v1.0.0");
    expect(gitVersion(dir)).toBe("v1.0.0");
    commit("two");
    expect(gitVersion(dir)).toMatch(/^v1\.0\.0-1-g[0-9a-f]{7,}$/);
    writeFileSync(join(dir, "file"), "changed");
    expect(gitVersion(dir)).toMatch(/-dirty$/);
  });

  it("does not fail without a repository", () => {
    expect(gitVersion(dir)).toBe("unknown");
  });
});
