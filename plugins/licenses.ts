import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Plugin } from "vite";
import type { LicenseReport, PackageLicense } from "../src/legal/licenseReport.ts";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const NODE_MODULES = "/node_modules/";
const LICENSE_FILE = /^(licen[cs]e|copying|notice)([.-].*)?$/i;
/** Bundler-generated modules that carry code from these packages. */
const VIRTUAL_MODULES: [RegExp, string][] = [
  [/^\0rolldown\//, "rolldown"],
  [/^\0vite\//, "vite"],
];

/** Package name of an import specifier ("@scope/pkg/file.css" → "@scope/pkg"). */
export function packageName(specifier: string): string {
  const parts = specifier.split("/");
  return specifier.startsWith("@") ? parts.slice(0, 2).join("/") : parts[0];
}

/** Package directory of a module id inside node_modules (innermost package). */
export function packageDirOf(id: string): string | undefined {
  const path = id.split("?")[0].replaceAll("\\", "/");
  const at = path.lastIndexOf(NODE_MODULES);
  if (at < 0) return undefined;
  const start = at + NODE_MODULES.length;
  return path.slice(0, start) + packageName(path.slice(start));
}

/** Browsable URL of a package.json repository field ("owner/repo", "git+https://….git"). */
export function repositoryUrl(repository: string | undefined): string | undefined {
  if (!repository) return undefined;
  if (/^[\w.-]+\/[\w.-]+$/.test(repository)) return `https://github.com/${repository}`;
  const github = /^github:(.+)$/.exec(repository);
  if (github) return `https://github.com/${github[1]}`;
  return repository
    .replace(/^git\+/, "")
    .replace(/^git:\/\//, "https://")
    .replace(/\.git$/, "");
}

function readPackage(dir: string): PackageLicense {
  const pkg = JSON.parse(readFileSync(join(dir, "package.json"), "utf8")) as {
    name: string;
    version: string;
    license?: string | { type: string };
    homepage?: string;
    repository?: string | { url: string };
  };
  const repository = repositoryUrl(
    typeof pkg.repository === "string" ? pkg.repository : pkg.repository?.url,
  );
  const text = readdirSync(dir)
    .filter((file) => LICENSE_FILE.test(file))
    .toSorted()
    .map((file) => readFileSync(join(dir, file), "utf8").trim())
    .join("\n\n");
  return {
    name: pkg.name,
    version: pkg.version,
    license: (typeof pkg.license === "string" ? pkg.license : pkg.license?.type) ?? "UNKNOWN",
    homepage: pkg.homepage ?? repository ?? `https://www.npmjs.com/package/${pkg.name}`,
    text,
  };
}

const moduleDir = (name: string) => join(ROOT, "node_modules", name);

/** Packages pulled in by `@import` in the stylesheet (inlined by Tailwind). */
function cssImportDirs(): string[] {
  const css = readFileSync(join(ROOT, "src/index.css"), "utf8");
  return [...css.matchAll(/@import\s+["']([^"'.][^"']*)["']/g)].map((m) =>
    moduleDir(packageName(m[1])),
  );
}

function directDependencyDirs(kind: "dependencies" | "devDependencies"): string[] {
  const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as Record<
    string,
    Record<string, string> | undefined
  >;
  return Object.keys(pkg[kind] ?? {}).map(moduleDir);
}

function collect(dirs: Iterable<string>): PackageLicense[] {
  const byKey = new Map<string, PackageLicense>();
  for (const dir of dirs) {
    if (!existsSync(join(dir, "package.json"))) continue;
    const entry = readPackage(dir);
    byKey.set(`${entry.name}@${entry.version}`, entry);
  }
  return [...byKey.values()].toSorted(
    (a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version),
  );
}

export function licenseReport(bundledDirs: Iterable<string>): LicenseReport {
  const bundled = collect([...bundledDirs, ...cssImportDirs()]);
  const shipped = new Set(bundled.map((p) => p.name));
  const tools = collect(directDependencyDirs("devDependencies")).filter(
    (p) => !shipped.has(p.name),
  );
  return { bundled, tools };
}

/**
 * Emits licenses.json: everything in the bundle's module graph and the
 * stylesheet's imports, plus the build tools. The dev server has no complete
 * module graph and serves the direct dependencies instead.
 */
export function licenses(): Plugin {
  return {
    name: "worktime:licenses",
    configureServer(server) {
      server.middlewares.use("/licenses.json", (_req, res) => {
        const report = licenseReport(directDependencyDirs("dependencies"));
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify(report));
      });
    },
    generateBundle(_options, bundle) {
      const dirs = new Set<string>();
      for (const output of Object.values(bundle)) {
        if (output.type !== "chunk") continue;
        for (const id of output.moduleIds) {
          const virtual = VIRTUAL_MODULES.find(([pattern]) => pattern.test(id));
          const dir = virtual ? moduleDir(virtual[1]) : packageDirOf(id);
          if (dir) dirs.add(dir);
        }
      }
      this.emitFile({
        type: "asset",
        fileName: "licenses.json",
        source: JSON.stringify(licenseReport(dirs)),
      });
    },
  };
}
