import type { AppState } from "./model";

interface Item {
  id: string;
  name: string;
}

/** Everything with an id, by category. */
const lists = ({ earnings, expenses }: AppState): Item[][] => [
  earnings,
  expenses.recurring,
  expenses.oneOff,
  expenses.deductible,
  expenses.savings,
];

const normalized = (name: string) => name.replaceAll("\u00ad", "").trim().toLowerCase();

/**
 * Two states in which entries that mean the same have the same id, for comparing them.
 *
 * Entries with the same id already are the same, even if renamed. Presets and shared
 * links bring new ids, though: other entries belong together if they have the same name
 * in the same category (several of one name in their order), sources of income without a
 * name of their own also by their type.
 *
 * Exchanging `a` and `b` exchanges the results, so that the ids of both stay as they are.
 */
export function withSharedIds(
  a: AppState,
  b: AppState,
  /** Displayed name of an entry without a name of its own. */
  earningNameIn: (e: AppState["earnings"][number], state: AppState) => string,
): [AppState, AppState] {
  const shared = new Map<string, string>();
  const idsOf = (state: AppState) => new Set(lists(state).flatMap((l) => l.map((x) => x.id)));
  const [idsA, idsB] = [idsOf(a), idsOf(b)];

  const link = <T extends Item>(
    listA: readonly T[],
    listB: readonly T[],
    keyA: (x: T) => string,
    keyB: (x: T) => string = keyA,
  ) => {
    const open = listB.filter((x) => !idsA.has(x.id) && !shared.has(x.id));
    for (const x of listA) {
      const key = keyA(x);
      if (!key || idsB.has(x.id) || shared.has(x.id)) continue;
      const at = open.findIndex((y) => keyB(y) === key);
      if (at === -1) continue;
      const [y] = open.splice(at, 1);
      const id = x.id < y.id ? x.id : y.id;
      shared.set(x.id, id).set(y.id, id);
    }
  };

  link(
    a.earnings,
    b.earnings,
    (e) => normalized(earningNameIn(e, a)),
    (e) => normalized(earningNameIn(e, b)),
  );
  link(a.earnings, b.earnings, (e) => (e.name.trim() ? "" : e.type));
  const [, ...expensesA] = lists(a);
  const [, ...expensesB] = lists(b);
  expensesA.forEach((list, i) => link(list, expensesB[i], (x) => normalized(x.name)));

  if (shared.size === 0) return [a, b];
  const rename = <T extends Item>(list: T[]) =>
    list.map((x) => ({ ...x, id: shared.get(x.id) ?? x.id }));
  const renamed = (state: AppState): AppState => ({
    ...state,
    earnings: rename(state.earnings),
    expenses: {
      ...state.expenses,
      recurring: rename(state.expenses.recurring),
      oneOff: rename(state.expenses.oneOff),
      deductible: rename(state.expenses.deductible),
      savings: rename(state.expenses.savings),
    },
  });
  return [renamed(a), renamed(b)];
}
