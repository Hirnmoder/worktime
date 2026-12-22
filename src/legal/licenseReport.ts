/**
 * Shape of `licenses.json`, written by plugins/licenses.ts at build time and
 * shown in the legal notices dialog. Types only: shared by build and app.
 */

export interface PackageLicense {
  name: string;
  version: string;
  /** SPDX expression from package.json, e.g. "MIT" or "(MIT OR CC0-1.0)". */
  license: string;
  homepage?: string;
  /** Full text of the package's LICENSE / NOTICE files; empty if it ships none. */
  text: string;
}

export interface LicenseReport {
  /** Packages whose code, styles or fonts are part of the delivered app. */
  bundled: PackageLicense[];
  /** Tools used to build, check and test the app (not delivered). */
  tools: PackageLicense[];
}
