import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));

/**
 * The version of the source tree according to git: the tag of the commit ("v1.2.0"),
 * the last tag with the distance to it ("v1.2.0-3-ga62b243") or, without any tag, the
 * commit hash ("a62b243"). "-dirty" marks uncommitted changes to tracked files.
 */
export function gitVersion(directory = ROOT): string {
  try {
    return execFileSync("git", ["describe", "--tags", "--always", "--dirty", "--abbrev=7"], {
      cwd: directory,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    // No git or no repository, e.g. a downloaded source archive.
    return "unknown";
  }
}
