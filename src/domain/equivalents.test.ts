import { describe, expect, it } from "vitest";
import { withSharedIds } from "./equivalents";
import { createDefaultState, newId, type AppState } from "./model";

const create = () => createDefaultState("en-US", new Date("2026-06-01T12:00:00Z"));
const nameIn = (e: AppState["earnings"][number]) => e.name || `(${e.type})`;
const link = (a: AppState, b: AppState) => withSharedIds(a, b, nameIn);
const ids = (list: { id: string }[]) => list.map((x) => x.id);
const recurring = (...names: string[]) => {
  const s = create();
  s.expenses.recurring = names.map((name) => ({
    id: newId(),
    name,
    amount: 1,
    frequency: "monthly",
  }));
  return s;
};

describe("withSharedIds", () => {
  it("links entries of the same name and category, whatever the currency", () => {
    const [a, b] = [create(), create()];
    b.settings.currency = "CHF";
    b.expenses.recurring.reverse();
    b.expenses.recurring[0].name = ` ${b.expenses.recurring[0].name.toUpperCase()} `;
    const [x, y] = link(a, b);
    expect(ids(y.expenses.recurring).toReversed()).toEqual(ids(x.expenses.recurring));
    expect(ids(y.expenses.savings)).toEqual(ids(x.expenses.savings));
    expect(ids(y.expenses.oneOff)).toEqual(ids(x.expenses.oneOff));
    expect(ids(y.earnings)).toEqual(ids(x.earnings));
    // Everything but the ids stays.
    expect(x.expenses.recurring.map((e) => e.name)).toEqual(
      a.expenses.recurring.map((e) => e.name),
    );
  });

  it("gives the same ids when the sides are exchanged", () => {
    const [a, b] = [recurring("Rent", "Food", "Rent"), recurring("Food", "Rent", "Gym", "Rent")];
    const [x, y] = link(a, b);
    expect(link(b, a)).toEqual([y, x]);
    // Several of one name: in their order, and never two with the same id.
    const [rent1, food, rent2] = ids(x.expenses.recurring);
    expect(ids(y.expenses.recurring)).toEqual([food, rent1, b.expenses.recurring[2].id, rent2]);
    expect(new Set([rent1, food, rent2]).size).toBe(3);
  });

  it("does not link other categories, or entries without a name", () => {
    const [a, b] = [recurring("Car", ""), recurring("", "Other")];
    a.expenses.oneOff = [];
    b.expenses.savings = [{ id: newId(), name: "Car", amount: 1, frequency: "monthly" }];
    const [x, y] = link(a, b);
    expect(ids(x.expenses.recurring)).toEqual(ids(a.expenses.recurring));
    expect(ids(y.expenses.savings)).toEqual(ids(b.expenses.savings));
  });

  it("prefers the same id over the same name", () => {
    const a = recurring("Rent", "Food");
    const b = structuredClone(a);
    b.expenses.recurring[0].name = "Food";
    b.expenses.recurring[1].name = "Rent";
    const [x, y] = link(a, b);
    expect(ids(x.expenses.recurring)).toEqual(ids(a.expenses.recurring));
    expect(ids(y.expenses.recurring)).toEqual(ids(a.expenses.recurring));
  });

  it("links unnamed sources of income by type if they are displayed differently", () => {
    const [a, b] = [create(), create()];
    b.earnings.push({ ...b.earnings[0], id: newId(), type: "capital" });
    // As in the app: a single one is just "Earnings".
    const [x, y] = withSharedIds(a, b, (e, s) => (s.earnings.length === 1 ? "Earnings" : e.type));
    expect(y.earnings[0].id).toBe(x.earnings[0].id);
    expect(y.earnings[1].id).toBe(b.earnings[1].id);
  });
});
