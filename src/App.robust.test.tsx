import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";
import { createDefaultState, parseStoredState } from "./domain/model";
import { encodeSharedState } from "./domain/sharing";
import { loadInitialState } from "./state/store";

// Mistakes, full storage and other things that must not lose data or confuse.

const initial = (gross = 60_000) => {
  const s = createDefaultState("en-US", new Date("2026-06-01T12:00:00Z"));
  s.view.collapsed = [];
  s.earnings[0].yearlyGross = gross;
  return s;
};
const slider = (name: string) => screen.getByRole("slider", { name });
const now = (name: string) => Number(slider(name).getAttribute("aria-valuenow"));
const nudge = (name: string, key = "ArrowRight") => fireEvent.keyDown(slider(name), { key });
const button = (name: string) => screen.getByRole("button", { name });
const autosave = () => act(() => new Promise((resolve) => setTimeout(resolve, 400)));
const read = (key: string) => {
  const raw = localStorage.getItem(`worktime:${key}`);
  return raw === null ? null : parseStoredState(JSON.parse(raw));
};
const openMenu = async (item: string) => {
  const user = userEvent.setup();
  await user.click(button("Menu"));
  await user.click(await screen.findByRole("menuitem", { name: item }));
};

describe("what must not go wrong", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    window.location.hash = "";
  });

  it("keeps all data when a purchase date is mistyped", async () => {
    render(<App initial={initial(77_000)} />);
    await userEvent.setup().click(screen.getByRole("tab", { name: /One-off/ }));
    const date = screen.getAllByLabelText("Purchased")[0];
    expect(date).toHaveAttribute("max", "9999-12-31");
    fireEvent.change(date, { target: { value: "2026-03-04" } });
    await autosave();
    expect(read("state")!.expenses.oneOff[0].purchased).toBe("2026-03-04");

    // As saved by earlier versions.
    const raw = localStorage.getItem("worktime:state")!;
    localStorage.setItem("worktime:state", raw.replace("2026-03-04", "20266-03-04"));
    const loaded = loadInitialState();
    expect(loaded.corrupt).toBe(false);
    expect(loaded.state.earnings[0].yearlyGross).toBe(77_000);
    expect(loaded.state.expenses.oneOff[0].purchased).toBeNull();
  });

  it("says so when nothing can be saved, and loses nothing to a shared link", async () => {
    const token = await encodeSharedState(initial(90_000));
    const full = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      render(<App initial={initial(60_000)} />);
      nudge("Vacation days", "Home");
      await autosave();
      expect(await screen.findByText(/cannot be saved in this browser/)).toBeInTheDocument();
      window.location.hash = `#s=${token}`;
      fireEvent(window, new HashChangeEvent("hashchange"));
      fireEvent.click(await screen.findByRole("button", { name: "Discard" }));
      expect(now("Vacation days")).toBe(0);
      expect(document.querySelector("main")).toHaveFocus();
    } finally {
      full.mockRestore();
      warn.mockRestore();
    }
  });

  it("does not undo behind the question which side to keep", async () => {
    render(<App initial={initial()} />);
    fireEvent.click(button("Compare"));
    nudge("Vacation days", "Home");
    fireEvent.click(button("End comparison"));
    const keep = await screen.findByRole("button", { name: "Keep “Now”" });
    fireEvent.keyDown(keep, { key: "z", ctrlKey: true });
    fireEvent.keyDown(keep, { key: "z", ctrlKey: true });
    expect(read("baseline")).not.toBeNull();
    fireEvent.click(keep);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(now("Vacation days")).toBe(0);
    fireEvent.keyDown(document.body, { key: "z", ctrlKey: true });
    expect(screen.getByRole("columnheader", { name: "Before" })).toBeInTheDocument();
  });

  it("moves the focus on when the last entry of a list is removed", () => {
    const s = initial();
    s.expenses.recurring.length = 1;
    render(<App initial={s} />);
    fireEvent.click(button(`Remove: ${s.expenses.recurring[0].name}`));
    expect(button("Add")).toHaveFocus();
  });

  it("shows the same chart at the end of the guide, with names in the chosen language", async () => {
    const user = userEvent.setup();
    render(<App initial={initial()} />);
    await openMenu("Guided start");
    const dialog = await screen.findByRole("dialog");
    for (let i = 0; i < 4; i++)
      await user.click(within(dialog).getByRole("button", { name: "Next" }));
    const slots = ["name", "amount", "share"].map((x) =>
      dialog.querySelector(`[data-slot=chart-${x}]`),
    );
    expect(slots.every(Boolean)).toBe(true);
    expect(slots[0]).toHaveTextContent("2026");
  });

  it("reads dragged entries out by name", () => {
    render(<App initial={initial()} />);
    const grip = button("Drag to reorder: Recurring");
    expect(grip).not.toHaveAttribute("aria-roledescription");
    const hint = document.getElementById(grip.getAttribute("aria-describedby")!);
    expect(hint).toHaveTextContent(/^Press Space/);
  });

  it("stops drawing once the chart has arrived, also with reduced motion", async () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query.includes("reduce"),
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    try {
      render(<App initial={initial()} />);
      nudge("Per year", "End");
      await autosave();
      const frames = vi.spyOn(window, "requestAnimationFrame");
      await autosave();
      expect(frames.mock.calls.length).toBeLessThan(3);
      frames.mockRestore();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
