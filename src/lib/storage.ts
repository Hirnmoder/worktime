/**
 * Browser-local persistence plus user-triggered JSON export/import.
 *
 * Everything stays on the user's device: localStorage for the working copy,
 * a downloaded .json file for backups and moving data between browsers.
 * Exports are wrapped in a small envelope so imports can recognise and
 * version-check the file before handing the payload to the caller.
 */

export const APP_ID = "worktime";

export interface ExportEnvelope<T> {
  app: typeof APP_ID;
  /** Schema version of `data`; bump it when the data shape changes. */
  version: number;
  exportedAt: string;
  data: T;
}

/** Validates unknown input and returns typed data, or throws. */
export type Parser<T> = (input: unknown) => T;

/** Why an import was refused; the UI translates it. */
export type ImportProblem = "notJson" | "notExport" | "newerVersion" | "invalidData";

export class ImportError extends Error {
  override name = "ImportError";
  readonly problem: ImportProblem;
  constructor(problem: ImportProblem, options?: ErrorOptions) {
    super(`Import refused: ${problem}`, options);
    this.problem = problem;
  }
}

const STORAGE_PREFIX = `${APP_ID}:`;

/** Reads `key` from this browser's storage (or the tab's, with `sessionStorage`). */
export function loadLocal<T>(
  key: string,
  parse: Parser<T>,
  storage: Storage = localStorage,
): T | undefined {
  const raw = storage.getItem(STORAGE_PREFIX + key);
  if (raw === null) return undefined;
  return parse(JSON.parse(raw));
}

export function saveLocal(key: string, data: unknown, storage: Storage = localStorage): void {
  storage.setItem(STORAGE_PREFIX + key, JSON.stringify(data));
}

export function removeLocal(key: string, storage: Storage = localStorage): void {
  storage.removeItem(STORAGE_PREFIX + key);
}

/** Copies the raw value of `key` to `backupKey`, whatever it contains. */
export function backupLocal(key: string, backupKey: string): void {
  const raw = localStorage.getItem(STORAGE_PREFIX + key);
  if (raw !== null) localStorage.setItem(STORAGE_PREFIX + backupKey, raw);
}

export function createEnvelope<T>(data: T, version: number, now = new Date()): ExportEnvelope<T> {
  return { app: APP_ID, version, exportedAt: now.toISOString(), data };
}

/**
 * Parses exported JSON text; throws ImportError if it cannot be used. `migrate`
 * receives the payload and its version and must return data in the current shape
 * (or throw for unsupported versions).
 */
export function parseEnvelope<T>(
  text: string,
  currentVersion: number,
  parse: Parser<T>,
  migrate: (data: unknown, fromVersion: number) => unknown = (data) => data,
): T {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new ImportError("notJson");
  }

  if (
    typeof json !== "object" ||
    json === null ||
    (json as Partial<ExportEnvelope<unknown>>).app !== APP_ID ||
    typeof (json as Partial<ExportEnvelope<unknown>>).version !== "number"
  ) {
    throw new ImportError("notExport");
  }

  const { version, data } = json as ExportEnvelope<unknown>;
  if (version > currentVersion) throw new ImportError("newerVersion");

  try {
    return parse(version === currentVersion ? data : migrate(data, version));
  } catch (error) {
    throw new ImportError("invalidData", { cause: error });
  }
}

/** Saves a blob as a file via a temporary download link. */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/** Triggers a browser download of `data` as a WorkTime JSON export. */
export function downloadExport(data: unknown, version: number, filename?: string): void {
  const envelope = createEnvelope(data, version);
  const blob = new Blob([JSON.stringify(envelope, null, 2)], { type: "application/json" });
  downloadBlob(blob, filename ?? `worktime-${envelope.exportedAt.slice(0, 10)}.json`);
}

/** Opens a file picker and resolves with the selected file's text (undefined if cancelled). */
export function pickJsonFile(): Promise<string | undefined> {
  return new Promise((resolve, reject) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "application/json,.json";
    input.addEventListener("change", () => {
      const file = input.files?.[0];
      if (file) {
        file.text().then(resolve, reject);
      } else {
        resolve(undefined);
      }
    });
    input.addEventListener("cancel", () => resolve(undefined));
    input.click();
  });
}
