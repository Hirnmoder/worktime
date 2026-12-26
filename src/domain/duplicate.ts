import { newId, type AppState } from "./model";

/** "Rent" → "Rent (2)", or the next number that is free among `names`. */
function copyName(name: string, names: readonly string[]): string {
  const base = name.trim().replace(/\s*\(\d+\)$/, "");
  if (!base) return name;
  let n = 2;
  while (names.includes(`${base} (${n})`)) n++;
  return `${base} (${n})`;
}

function insertCopy<T extends { id: string; name: string }>(items: T[], id: string): T | undefined {
  const at = items.findIndex((x) => x.id === id);
  if (at === -1) return undefined;
  const names = items.map((x) => x.name.trim());
  const copy = { ...items[at], id: newId(), name: copyName(items[at].name, names) };
  items.splice(at + 1, 0, copy);
  return copy;
}

/** Inserts a copy of an expense right after it. */
export function duplicateItem(s: AppState, list: keyof AppState["expenses"], id: string): void {
  insertCopy<{ id: string; name: string }>(s.expenses[list], id);
}

/** Inserts a copy of a source of earnings right after it (child benefit exists only once). */
export function duplicateEarning(s: AppState, id: string): void {
  if (s.earnings.find((e) => e.id === id)?.type !== "childBenefit") insertCopy(s.earnings, id);
}
