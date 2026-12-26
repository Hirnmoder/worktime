import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";
import {
  createDefaultState,
  defaultGermanTax,
  parseStoredState,
  toStoredState,
  type AppState,
} from "./domain/model";
import { initTheme } from "./lib/theme";
import { loadInitialState } from "./state/store";

// Undo and redo, comparing, duplicating and the appearance.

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
const undo = () => fireEvent.click(button("Undo"));
const redo = () => fireEvent.click(button("Redo"));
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

describe("features", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    window.location.hash = "";
    document.documentElement.className = "";
  });

  describe("undo and redo", () => {
    it("is there from the start, and takes back and repeats changes", async () => {
      render(<App initial={initial()} />);
      const tools = within(screen.getByRole("toolbar"));
      expect(tools.getByRole("button", { name: "Undo" })).toHaveAttribute("aria-disabled", "true");
      expect(tools.getByRole("button", { name: "Compare" })).toBeEnabled();
      const before = now("Vacation days");
      nudge("Vacation days", "Home");
      expect(button("Undo")).not.toHaveAttribute("aria-disabled", "true");
      expect(button("Redo")).toHaveAttribute("aria-disabled", "true");

      nudge("Per year", "Home"); // another value: a step of its own
      undo();
      expect(now("Vacation days")).toBe(0);
      undo();
      expect(now("Vacation days")).toBe(before);
      expect(button("Undo")).toHaveAttribute("aria-disabled", "true");
      await autosave();
      expect(read("state")!.time.vacationDays).toBe(before);

      redo();
      redo();
      expect(now("Vacation days")).toBe(0);
      expect(now("Per year")).toBe(0);
      expect(button("Redo")).toHaveAttribute("aria-disabled", "true");
    });

    it("works with the keyboard, except while typing", async () => {
      render(<App initial={initial()} />);
      const before = now("Vacation days");
      nudge("Vacation days", "Home");
      fireEvent.keyDown(document.body, { key: "z", ctrlKey: true });
      expect(now("Vacation days")).toBe(before);
      fireEvent.keyDown(document.body, { key: "Z", metaKey: true, shiftKey: true });
      expect(now("Vacation days")).toBe(0);
      fireEvent.keyDown(screen.getAllByRole("textbox")[0], { key: "z", ctrlKey: true });
      expect(now("Vacation days")).toBe(0);
    });

    it("does not take back how the figures are looked at", async () => {
      render(<App initial={initial()} />);
      const before = now("Vacation days");
      nudge("Vacation days", "Home");
      const user = userEvent.setup();
      await user.click(screen.getByRole("button", { name: "Month" }));
      expect(button("Undo")).toBeEnabled();
      undo();
      expect(now("Vacation days")).toBe(before);
      expect(button("Undo")).toHaveAttribute("aria-disabled", "true");
      expect(screen.getByRole("button", { name: "Month" })).toHaveAttribute("aria-pressed", "true");
    });

    it("keeps a typed value and the drag that accepted it apart", async () => {
      render(<App initial={initial()} />);
      const user = userEvent.setup();
      const before = now("Per month");
      await user.dblClick(slider("Per month"));
      const field = within(slider("Per month")).getByRole<HTMLInputElement>("textbox");
      await user.clear(field);
      await user.type(field, "7000");
      const at = (x: number) => ({ pointerId: 1, isPrimary: true, button: 0, clientX: x });
      fireEvent.pointerDown(slider("Per hour"), at(100));
      act(() => field.blur());
      fireEvent.pointerMove(slider("Per hour"), at(110));
      fireEvent.pointerMove(slider("Per hour"), at(120));
      fireEvent.pointerUp(slider("Per hour"), at(120));
      undo();
      expect(now("Per month")).toBe(7_000);
      undo();
      expect(now("Per month")).toBe(before);
    });

    it("brings back a removed entry", async () => {
      render(<App initial={initial()} />);
      const user = userEvent.setup();
      await user.click(screen.getAllByRole("button", { name: "Remove: Rent" })[0]);
      expect(screen.queryByDisplayValue("Rent")).toBeNull();
      // The keyboard focus moves on to the next entry.
      expect(button("Remove: Groceries")).toHaveFocus();
      undo();
      expect(screen.getByDisplayValue("Rent")).toBeInTheDocument();
    });
  });

  describe("comparing", () => {
    const difference = () => {
      const row = screen.getByRole("row", { name: /^Yours to keep|^Free/ });
      return within(row).getAllByRole("cell").at(-1)!.textContent;
    };

    it("starts over from the current figures, which can be taken back", () => {
      render(<App initial={initial()} />);
      const hours = () => screen.getByRole("row", { name: /^Work hours per year/ }).textContent;
      fireEvent.click(button("Compare"));
      // Two equal sides: nothing to swap.
      expect(button("Swap")).toHaveAttribute("aria-disabled", "true");
      nudge("Vacation days", "Home");
      expect(button("Swap")).not.toHaveAttribute("aria-disabled", "true");
      const changed = hours();
      expect(changed).not.toMatch(/=$/);
      fireEvent.click(button("Compare from here"));
      expect(hours()).toMatch(/=$/);
      expect(button("Swap")).toHaveAttribute("aria-disabled", "true");
      undo();
      expect(hours()).toBe(changed);
    });

    it("tells about the slice at the mouse pointer, in either chart", () => {
      render(<App initial={initial()} />);
      const tip = () => document.querySelector("body > .fixed.bg-popover")?.textContent ?? null;
      const point = (chart: string) => {
        const slice = screen.getByRole("img", { name: chart }).querySelector("[data-sector=free]")!;
        fireEvent.pointerMove(slice, { pointerType: "mouse", clientX: 100, clientY: 100 });
        const text = tip();
        fireEvent.pointerLeave(slice);
        expect(tip()).toBeNull();
        return text;
      };
      const alone = point("Where your money goes");
      expect(alone).toMatch(/%.*€/);
      fireEvent.click(button("Compare"));
      nudge("Per year", "End");
      expect(point("Before: Where your money goes")).toBe(alone);
      expect(point("Now: Where your money goes")).toMatch(/%.*€/);
      expect(point("Now: Where your money goes")).not.toBe(alone);
    });

    it("keeps the middle of the charts steady from slice to slice", () => {
      render(<App initial={initial()} />);
      fireEvent.click(button("Compare"));
      const chart = screen.getByRole("img", { name: "Now: Where your money goes" });
      const slots = (name: string) => [
        ...document.querySelectorAll<HTMLElement>(`figure [data-slot=chart-${name}]`),
      ];
      const sizes = () =>
        ["name", "amount", "share"].flatMap((s) => slots(s).map((e) => e.style.fontSize));
      const before = sizes();
      expect(before).toHaveLength(6);
      expect(before.every(Boolean)).toBe(true);
      expect(slots("share")[1]).toHaveClass("invisible");
      const ids = [...chart.querySelectorAll("[data-sector]")].map((e) =>
        e.getAttribute("data-sector"),
      );
      for (const id of new Set(ids)) {
        // The slice, and the invisible outline that fills the gap to the next one.
        const parts = chart.querySelectorAll(`[data-sector="${id}"]`);
        expect(parts).toHaveLength(2);
        fireEvent.pointerEnter(parts[0], { pointerType: "mouse" });
        expect(sizes()).toEqual(before);
        expect(slots("share")[1]).not.toHaveClass("invisible");
        fireEvent.pointerLeave(parts[0]);
      }
      // The only income is all of it, and says so.
      fireEvent.pointerEnter(chart.querySelector("[data-sector]")!, { pointerType: "mouse" });
      expect(slots("share")[1]).toHaveTextContent("100");
    });

    it("finds the same entry on the other side, also with another id and currency", () => {
      const other = initial();
      other.settings.currency = "CHF";
      other.expenses.recurring[0].amount *= 2;
      const own = initial();
      expect(other.expenses.recurring[0].id).not.toBe(own.expenses.recurring[0].id);
      localStorage.setItem("worktime:baseline", JSON.stringify(toStoredState(other)));
      render(<App initial={own} />);
      const { name } = own.expenses.recurring[0];
      const chart = screen.getByRole("img", { name: "Now: Where your money goes" });
      const names = () =>
        [...document.querySelectorAll("figure [data-slot=chart-name]")].map((e) => e.textContent);
      const amounts = () =>
        [...document.querySelectorAll("figure [data-slot=chart-amount]")].map((e) => e.textContent);
      const slice = [...chart.querySelectorAll("[data-sector]")].find((e) => {
        fireEvent.pointerEnter(e, { pointerType: "mouse" });
        return names()[1] === name;
      });
      expect(slice).toBeDefined();
      expect(names()).toEqual([name, name]);
      expect(amounts().every((a) => /[1-9]/.test(a))).toBe(true);
      // One row in the table, not one for each side.
      fireEvent.click(button("Expand: Recurring"));
      const panel = within(document.querySelector("aside")!);
      expect(panel.getAllByRole("row", { name: new RegExp(`^${name}`) })).toHaveLength(1);
    });

    it("puts the figures from before next to the current ones", async () => {
      const first = render(<App initial={initial()} />);
      await openMenu("Compare");
      expect(screen.getByRole("columnheader", { name: "Before" })).toBeInTheDocument();
      nudge("Vacation days", "Home");
      nudge("Per year", "End");
      expect(difference()).toMatch(/^\+/);
      await autosave();
      expect(read("baseline")!.earnings[0].yearlyGross).toBe(60_000);
      first.unmount();

      // Survives a reload.
      const { state, corrupt, sample } = loadInitialState();
      render(<App initial={state} corrupt={corrupt} sample={sample} />);
      expect(difference()).toMatch(/^\+/);

      const high = now("Per year");
      fireEvent.click(button("Swap"));
      expect(now("Per year")).toBeLessThan(high);
      expect(difference()).toMatch(/^[−-]/);

      fireEvent.click(button("End comparison"));
      fireEvent.click(await screen.findByRole("button", { name: "Keep “Now”" }));
      expect(screen.queryByRole("columnheader", { name: "Before" })).toBeNull();
      expect(read("baseline")).toBeNull();
      undo();
      expect(screen.getByRole("columnheader", { name: "Before" })).toBeInTheDocument();
    });

    it("lets the user go back to the earlier figures at the end", async () => {
      render(<App initial={initial()} />);
      const user = userEvent.setup();
      const before = now("Vacation days");
      await openMenu("Compare");
      nudge("Vacation days", "Home");
      await user.click(button("End comparison"));
      await user.click(await screen.findByRole("button", { name: "Cancel" }));
      expect(read("baseline")).not.toBeNull();
      await user.click(button("End comparison"));
      await user.click(await screen.findByRole("button", { name: "Keep “Before”" }));
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      expect(now("Vacation days")).toBe(before);
      expect(read("baseline")).toBeNull();
      undo();
      expect(now("Vacation days")).toBe(0);
      expect(read("baseline")).not.toBeNull();
      redo();

      // Without any difference there is nothing to ask.
      await openMenu("Compare");
      await user.click(button("End comparison"));
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(read("baseline")).toBeNull();
    });

    it("shows no difference between two currencies", () => {
      const other = initial(90_000);
      other.settings.currency = "USD";
      localStorage.setItem("worktime:baseline", JSON.stringify(toStoredState(other)));
      render(<App initial={initial()} />);
      expect(difference()).toBe("—");
    });

    it("can keep one's own figures when choosing a preset", async () => {
      render(<App initial={initial(77_000)} />);
      const user = userEvent.setup();
      await openMenu("Presets");
      await user.click(await screen.findByRole("radio", { name: "Austria" }));
      await user.click(button("Use preset"));
      await user.click(await screen.findByRole("button", { name: "Compare with my figures" }));
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      expect(read("baseline")!.earnings[0].yearlyGross).toBe(77_000);
      undo();
      expect(read("baseline")).toBeNull();
      await autosave();
      expect(read("state")!.earnings[0].yearlyGross).toBe(77_000);
    });
  });

  it("replaces only the chosen side with a preset while comparing", async () => {
    render(<App initial={initial(77_000)} />);
    const user = userEvent.setup();
    await openMenu("Compare");
    nudge("Vacation days", "Home");
    const use = async (preset: string, side: string) => {
      await openMenu("Presets");
      await user.click(await screen.findByRole("radio", { name: preset }));
      await user.click(button("Use preset"));
      const ask = await screen.findByRole("dialog", { name: "Replace which side?" });
      expect(within(ask).queryByRole("button", { name: "Compare with my figures" })).toBeNull();
      await user.click(within(ask).getByRole("button", { name: side }));
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      await autosave();
      return { now: read("state")!, before: read("baseline")! };
    };
    const first = await use("Austria", "Replace “Before”");
    expect(first.before.time.region).toBe("AT");
    expect(first.now.earnings[0].yearlyGross).toBe(77_000);
    expect(first.now.time.vacationDays).toBe(0);

    const second = await use("Switzerland", "Replace “Now”");
    expect(second.now.time.region).toBe("CH");
    expect(second.before).toEqual(first.before);

    undo();
    undo();
    await autosave();
    expect(read("baseline")!.earnings[0].yearlyGross).toBe(77_000);
    expect(read("state")!.earnings[0].yearlyGross).toBe(77_000);
  });

  it("asks before replacing one's own figures after swapping them back", async () => {
    render(<App initial={initial(77_000)} />);
    const user = userEvent.setup();
    const use = async () => {
      await openMenu("Presets");
      await user.click(await screen.findByRole("radio", { name: "Austria" }));
      await user.click(button("Use preset"));
    };
    await use();
    await user.click(await screen.findByRole("button", { name: "Compare with my figures" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    fireEvent.click(button("Swap"));
    fireEvent.click(button("End comparison"));
    await user.click(await screen.findByRole("button", { name: "Keep “Now”" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await use();
    expect(await screen.findByRole("button", { name: "Replace data" })).toBeInTheDocument();
  });

  it("only asks before replacing figures of one's own", async () => {
    render(<App initial={initial()} />);
    const user = userEvent.setup();
    const use = async (name: string) => {
      await openMenu("Presets");
      await user.click(await screen.findByRole("radio", { name }));
      await user.click(button("Use preset"));
    };
    await use("Austria");
    await user.click(await screen.findByRole("button", { name: "Replace data" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    // An untouched preset is nobody's work.
    await use("Start blank");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.queryByDisplayValue("Rent")).toBeNull();
    // From the first own change on, there is something to lose.
    nudge("Vacation days", "Home");
    await use("Austria");
    expect(await screen.findByRole("button", { name: "Replace data" })).toBeInTheDocument();
  });

  describe("dragging where the figure jumps", () => {
    const germany = (patch: (s: AppState) => void) => {
      const s = initial();
      s.taxAuto = true;
      s.germanTax = defaultGermanTax(2026);
      patch(s);
      return s;
    };
    const dragBy = async (name: string, dx: number) => {
      const at = (x: number) => ({ pointerId: 1, isPrimary: true, button: 0, clientX: x });
      const box = slider(name);
      vi.spyOn(box, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 200, 60));
      fireEvent.pointerDown(box, at(100));
      for (let i = 1; i <= Math.abs(dx); i++)
        fireEvent.pointerMove(box, at(100 + i * Math.sign(dx)));
      fireEvent.pointerUp(box, at(100 + dx));
      await autosave();
      return read("state")!;
    };

    it("goes on in euros when a tax share is more than a rate can express", async () => {
      const s = germany((x) => {
        Object.assign(x.earnings[0], { yearlyGross: 24_000, bonus: 0 });
        x.expenses.deductible = [
          { id: "d", name: "", amount: 20_000, frequency: "yearly", category: "basePension" },
        ];
      });
      render(<App initial={s} />);
      const [e] = (await dragBy("Taxes & social security", 30)).earnings;
      expect(e.taxUnit).toBe("amount");
      expect(e.taxAmount).toBeGreaterThan(5_500); // 21.8 % of 24,000 at the start
    });

    it("gets past net pay that does not exist", async () => {
      const s = germany((x) => {
        Object.assign(x.earnings[0], { yearlyGross: 12_000, bonus: 0, showNet: true });
        Object.assign(x.germanTax!, { health: "private", privatePremium: 500 });
      });
      render(<App initial={s} />);
      const [e] = (await dragBy("Per month", -60)).earnings;
      expect(e.yearlyGross).toBeLessThan(603 * 12);
    });
  });

  it("pre-selects the preset in use, also after a reload and after changes", async () => {
    const user = userEvent.setup();
    const reload = () => {
      const { state, sample } = loadInitialState();
      return render(<App initial={state} sample={sample} />);
    };
    const bavaria = async () => {
      await user.click(button("Presets"));
      return screen.findByRole("radio", { name: "Family in Bavaria" });
    };
    const first = render(<App initial={initial()} />);
    const choice = await bavaria();
    expect(choice).not.toBeChecked();
    await user.click(choice);
    await user.click(button("Use preset"));
    await user.click(await screen.findByRole("button", { name: "Replace data" }));
    await autosave();
    first.unmount();

    const second = reload();
    expect(await bavaria()).toBeChecked();
    // Choosing another one without using it does not count.
    await user.click(screen.getByRole("radio", { name: "Austria" }));
    await user.click(button("Cancel"));
    expect(await bavaria()).toBeChecked();
    await user.click(button("Cancel"));

    nudge("Vacation days");
    await autosave();
    second.unmount();
    reload();
    expect(await bavaria()).toBeChecked();
  });

  it("duplicates expenses and earnings", async () => {
    render(<App initial={initial()} />);
    const user = userEvent.setup();
    const first = () => screen.getAllByRole("button", { name: "Duplicate: Rent" })[0];
    await user.click(first());
    expect(screen.getByDisplayValue("Rent (2)")).toBeInTheDocument();
    await user.click(first());
    expect(screen.getByDisplayValue("Rent (3)")).toBeInTheDocument();
    await autosave();
    const [rent, copy] = read("state")!.expenses.recurring;
    expect({ ...copy, id: "", name: "" }).toEqual({ ...rent, id: "", name: "" });
    expect(copy.id).not.toBe(rent.id);

    const count = () => read("state")!.earnings.length;
    expect(count()).toBe(1);
    await user.click(screen.getAllByRole("button", { name: "Duplicate: Earnings" })[0]);
    await autosave();
    expect(count()).toBe(2);
  });

  describe("appearance", () => {
    const choose = async (name: string) => {
      const user = userEvent.setup();
      // The menu stays open, to look at the result.
      if (!screen.queryByRole("menu")) await user.click(button("Menu"));
      await user.click(await screen.findByRole("menuitemradio", { name }));
    };
    const dark = () => document.documentElement.classList.contains("dark");
    const system = (light: boolean) =>
      vi.spyOn(window, "matchMedia").mockImplementation(
        (query) =>
          ({
            matches: query.includes("light") ? light : query.includes("dark") ? !light : false,
            media: query,
            addEventListener: () => {},
            removeEventListener: () => {},
          }) as unknown as MediaQueryList,
      );

    it("follows the system until chosen otherwise", async () => {
      const media = system(true);
      initTheme();
      expect(dark()).toBe(false);
      render(<App initial={initial()} />);
      await choose("Dark");
      expect(dark()).toBe(true);
      initTheme(); // the next visit
      expect(dark()).toBe(true);
      await choose("Automatic");
      expect(dark()).toBe(false);
      await choose("Light");
      media.mockRestore();
      system(false);
      initTheme();
      expect(dark()).toBe(false);
      vi.restoreAllMocks();
    });
  });
});
