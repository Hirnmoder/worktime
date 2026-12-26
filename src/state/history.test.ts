import { describe, expect, it } from "vitest";
import { createDefaultState, type AppState } from "@/domain/model";
import { record, redo, startHistory, undo, type Doc, type History } from "./history";

const doc = (): Doc => ({
  state: createDefaultState("en-US", new Date("2026-06-01T12:00:00Z")),
  baseline: null,
  preset: "simple",
});
const changed = (h: History, fn: (s: AppState) => void): Doc => {
  const state = structuredClone(h.present.state);
  fn(state);
  return { ...h.present, state, preset: null };
};
const vacation = (h: History) => h.present.state.time.vacationDays;
const setVacation = (h: History, v: number, at: number, press: number | null = null) =>
  record(
    h,
    changed(h, (s) => void (s.time.vacationDays = v)),
    { at, press },
  );
const setGross = (h: History, v: number, at: number, press: number | null = null) =>
  record(
    h,
    changed(h, (s) => void (s.earnings[0].yearlyGross = v)),
    { at, press },
  );

describe("history", () => {
  it("makes one step of a drag, however long it takes", () => {
    let h = startHistory(doc());
    const before = vacation(h);
    for (let i = 0; i < 20; i++) h = setVacation(h, i, i * 5_000, 1);
    expect(h.past).toHaveLength(1);
    // The next drag of the same slider is another one.
    h = setVacation(h, 50, 95_100, 2);
    expect(h.past).toHaveLength(2);
    h = undo(undo(h));
    expect(vacation(h)).toBe(before);
    expect(vacation(redo(redo(h)))).toBe(50);
  });

  it("forgets a cancelled drag and keeps what could be redone", () => {
    let h = startHistory(doc());
    h = undo(setVacation(h, 3, 0, 1));
    const before = vacation(h);
    h = setVacation(h, 5, 5_000, 2);
    h = setVacation(h, before, 5_100, 2);
    expect(h.past).toHaveLength(0);
    expect(h.present.preset).toBe("simple");
    expect(vacation(redo(h))).toBe(3);
  });

  it("joins keystrokes for the same value until there is a pause", () => {
    let h = startHistory(doc());
    h = setVacation(h, 1, 0);
    h = setVacation(h, 2, 500);
    h = setVacation(h, 3, 1_400);
    expect(h.past).toHaveLength(1);
    h = setGross(h, 1, 1_500);
    expect(h.past).toHaveLength(2);
    h = setGross(h, 2, 3_000);
    expect(h.past).toHaveLength(3);
  });

  it("keeps added entries apart even when added quickly", () => {
    let h = startHistory(doc());
    for (let i = 0; i < 3; i++)
      h = record(
        h,
        changed(h, (s) => {
          s.expenses.recurring.push({ ...s.expenses.recurring[0], id: `new-${i}` });
        }),
        { at: i, press: null },
      );
    expect(h.past).toHaveLength(3);
  });

  it("does not record or undo how the figures are looked at", () => {
    let h = startHistory(doc());
    h = record(
      h,
      changed(h, (s) => {
        s.settings.language = "de";
        s.view.collapsed = ["time"];
      }),
      { at: 0, press: null },
    );
    expect(h.past).toHaveLength(0);
    expect(h.present.preset).toBe("simple");
    h = setVacation(h, 1, 5_000);
    h = record(
      h,
      changed(h, (s) => void (s.settings.language = "fr")),
      { at: 9_000, press: null },
    );
    h = undo(h);
    expect(h.present.state.settings.language).toBe("fr");
    expect(h.present.state.view.collapsed).toEqual(["time"]);
  });

  it("drops the redo steps with a new change, and very old steps", () => {
    let h = startHistory(doc());
    h = undo(setVacation(h, 1, 0));
    h = setGross(h, 1, 5_000);
    expect(h.future).toHaveLength(0);
    for (let i = 0; i < 300; i++) h = setVacation(h, i % 7, i * 5_000 + 10_000);
    expect(h.past).toHaveLength(100);
  });
});
