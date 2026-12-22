// @vitest-environment node
import { describe, expect, it } from "vitest";
import { licenseReport, packageDirOf, packageName, repositoryUrl } from "./licenses";

describe("license collection", () => {
  it("finds the innermost package of a module id", () => {
    expect(packageName("@scope/pkg/file.css")).toBe("@scope/pkg");
    expect(packageName("react/jsx-runtime")).toBe("react");
    expect(packageDirOf("/app/node_modules/react/index.js")).toBe("/app/node_modules/react");
    expect(packageDirOf("/app/node_modules/a/node_modules/@b/c/dist/x.js?url")).toBe(
      "/app/node_modules/a/node_modules/@b/c",
    );
    expect(packageDirOf("/app/src/App.tsx")).toBeUndefined();
  });

  it("turns repository fields into browsable URLs", () => {
    expect(repositoryUrl("lukeed/clsx")).toBe("https://github.com/lukeed/clsx");
    expect(repositoryUrl("github:owner/repo")).toBe("https://github.com/owner/repo");
    expect(repositoryUrl("git+https://github.com/a/b.git")).toBe("https://github.com/a/b");
    expect(repositoryUrl(undefined)).toBeUndefined();
  });

  it("reports stylesheet imports as bundled with their license texts, tools separately", () => {
    const { bundled, tools } = licenseReport([]);
    const names = bundled.map((p) => p.name);
    expect(names).toEqual(
      expect.arrayContaining(["tailwindcss", "@fontsource-variable/geist", "tw-animate-css"]),
    );
    const geist = bundled.find((p) => p.name === "@fontsource-variable/geist");
    expect(geist?.license).toBe("OFL-1.1");
    expect(geist?.text).toContain("SIL Open Font License");
    expect(tools.map((p) => p.name)).toContain("vitest");
    expect(tools.map((p) => p.name)).not.toContain("tailwindcss"); // already listed as bundled
  });
});
