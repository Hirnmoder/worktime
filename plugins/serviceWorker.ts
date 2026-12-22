import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import type { Plugin } from "vite";

const TEMPLATE = new URL("./sw.js", import.meta.url);
const PUBLIC_DIR = new URL("../public/", import.meta.url);

/**
 * Emits `sw.js` with the precache list of this build: the page, every bundle
 * file and the files from public/. Runs for production builds only.
 */
export function serviceWorker(): Plugin {
  return {
    name: "worktime:service-worker",
    apply: "build",
    enforce: "post",
    generateBundle(_options, bundle) {
      const built = Object.keys(bundle).filter(
        (file) => !file.endsWith(".map") && file !== "index.html",
      );
      const files = ["./", ...built, ...readdirSync(PUBLIC_DIR)].toSorted();
      // Hash the contents, not only the names: icons, the manifest and
      // licenses.json keep their names when they change.
      const hash = createHash("sha256").update(files.join("\n"));
      for (const file of Object.keys(bundle).toSorted()) {
        const output = bundle[file];
        hash.update(output.type === "chunk" ? output.code : output.source);
      }
      for (const file of readdirSync(PUBLIC_DIR).toSorted())
        hash.update(readFileSync(new URL(file, PUBLIC_DIR)));
      const version = hash.digest("hex").slice(0, 12);
      const source = readFileSync(TEMPLATE, "utf8")
        .replace("__VERSION__", version)
        .replace(`'"__PRECACHE__"'`, `'${JSON.stringify(files)}'`);
      this.emitFile({ type: "asset", fileName: "sw.js", source });
    },
  };
}
