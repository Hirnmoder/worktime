import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";
import { computeGermanTax } from "./domain/germanTax";
import { createDefaultState, defaultGermanTax, newEarning } from "./domain/model";
import { encodeSharedState } from "./domain/sharing";

// en-US → region US, 2026: 365 − 104 weekend − 11 holidays − 15 vacation = 235 workdays.
// Settings start collapsed for new users; most tests need them open.
const initial = () => {
  const s = createDefaultState("en-US", new Date("2026-06-01T12:00:00Z"));
  s.view.collapsed = [];
  s.earnings[0].withBonus = true;
  return s;
};

const slider = (name: string) => screen.getByRole("slider", { name });
const now = (name: string) => Number(slider(name).getAttribute("aria-valuenow"));

async function pickLanguage(name: string) {
  const user = userEvent.setup();
  await user.click(screen.getByRole("combobox", { name: "Language" }));
  await user.click(await screen.findByRole("option", { name }));
}

async function typeInto(name: string, text: string) {
  const user = userEvent.setup();
  await user.dblClick(slider(name));
  const input = within(slider(name)).getByRole("textbox");
  await user.clear(input);
  await user.type(input, `${text}{Enter}`);
}

describe("App", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it("renders all sections", () => {
    render(<App initial={initial()} />);
    for (const heading of ["General", "Time", "Earnings", "Expenses", "Where your money goes"]) {
      expect(screen.getByRole("heading", { name: heading })).toBeInTheDocument();
    }
    expect(now("Workdays per year")).toBe(235);
    expect(now("Per year")).toBe(64_000); // 60k base + 4k bonus
  });

  it("starts without the bonus in the pay figures, but with it in taxes and chart", async () => {
    render(<App initial={createDefaultState("en-US", new Date("2026-06-01T12:00:00Z"))} />);
    const chartTotal = () => screen.getAllByText("€64,000");
    expect(now("Per year")).toBe(60_000);
    expect(within(slider("Taxes & social security")).getByText("€24,320/year")).toBeVisible();
    expect(chartTotal()).toHaveLength(2); // chart centre and earnings row

    await userEvent.setup().click(screen.getByRole("switch", { name: "With bonus" }));
    expect(now("Per year")).toBe(64_000);
    expect(within(slider("Taxes & social security")).getByText("€24,320/year")).toBeVisible();
    expect(chartTotal()).toHaveLength(2); // chart centre and earnings row
  });

  it("propagates a typed yearly salary to all linked money sliders", async () => {
    render(<App initial={initial()} />);
    await typeInto("Per year", "120000");
    expect(now("Per year")).toBe(120_000);
    expect(now("Per month")).toBeCloseTo(10_000, 6);
    expect(now("Base salary (gross)")).toBeCloseTo(116_000, 6);
    expect(now("Per hour")).toBeCloseTo(120_000 / (235 * 8), 6);
  });

  it("drives the yearly salary from the hourly slider", async () => {
    render(<App initial={initial()} />);
    await typeInto("Per hour", "50");
    expect(now("Per hour")).toBeCloseTo(50, 6);
    expect(now("Per year")).toBeCloseTo(50 * 235 * 8, 6);
  });

  it("changes values with the keyboard", () => {
    render(<App initial={initial()} />);
    fireEvent.keyDown(slider("Hours per day"), { key: "ArrowRight" });
    expect(now("Hours per day")).toBe(8.25);
    expect(now("Hours per week")).toBe(41.25);
  });

  it("unlinks work days when overridden and links them again", async () => {
    render(<App initial={initial()} />);
    await typeInto("Workdays per year", "200");
    expect(now("Workdays per year")).toBe(200);
    expect(now("Work hours per year")).toBe(1600);

    const toggle = within(
      slider("Workdays per year").closest<HTMLElement>("[data-slot=slider-box]")!,
    ).getByRole("button");
    expect(toggle).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(toggle);
    expect(now("Workdays per year")).toBe(235);
  });

  it("switches the UI language", async () => {
    render(<App initial={initial()} />);
    await pickLanguage("Deutsch");
    expect(screen.getByRole("heading", { name: "Zeit" })).toBeInTheDocument();
    expect(slider("Arbeitstage pro Jahr")).toBeInTheDocument();
  });

  it("shows the language next to the collapsed general settings", async () => {
    const state = initial();
    state.view.collapsed = [];
    render(<App initial={state} />);
    const header = () => screen.getByRole("button", { name: /^(General|Allgemein)$/ });
    const badge = (name: string) => within(header().closest("header")!).queryByText(name);
    await pickLanguage("Deutsch");
    expect(badge("Deutsch")).toBeNull();
    fireEvent.click(header());
    expect(badge("Deutsch")).toBeInTheDocument();
  });

  it("opens the general settings at the language selector from the language badge", () => {
    const state = initial();
    state.view.collapsed = ["settings"];
    render(<App initial={state} />);
    const header = screen.getByRole("button", { name: "General" });
    fireEvent.click(screen.getByRole("button", { name: /^Language:\sEnglish$/ }));
    expect(header).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("combobox", { name: "Language" })).toHaveFocus();
  });

  it("shows the version and links to the source code in the footer", () => {
    render(<App initial={initial()} />);
    const footer = within(screen.getByRole("contentinfo"));
    expect(footer.getByRole("link", { name: "GitHub" })).toHaveAttribute(
      "href",
      "https://github.com/Hirnmoder/worktime",
    );
    expect(APP_VERSION).not.toBe("");
    expect(footer.getByText(/Version/)).toHaveTextContent(`Version ${APP_VERSION}`);
  });

  it("autosaves to localStorage", async () => {
    render(<App initial={initial()} />);
    fireEvent.keyDown(slider("Vacation days"), { key: "ArrowRight" });
    await new Promise((r) => setTimeout(r, 400));
    const saved = JSON.parse(localStorage.getItem("worktime:state") ?? "{}");
    expect(saved.data.time.vacationDays).toBe(15.5);
  });

  it("shows the legal notices with the project and third-party licenses", async () => {
    const report = {
      bundled: [{ name: "react", version: "19.0.0", license: "MIT", text: "MIT License (react)" }],
      tools: [{ name: "vitest", version: "5.0.0", license: "MIT", text: "" }],
    };
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(JSON.stringify(report)));
    const user = userEvent.setup();
    render(<App initial={initial()} />);
    await user.click(screen.getByRole("button", { name: "Licenses & privacy" }));
    const dialog = await screen.findByRole("dialog", { name: "Licenses & privacy" });
    expect(within(dialog).getByText(/Copyright \(c\) 2026 Hirnmoder/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole("tab", { name: "Third-party software" }));
    expect(await within(dialog).findByText("react")).toBeInTheDocument();
    expect(within(dialog).getByText("MIT License (react)")).toBeInTheDocument();
    expect(within(dialog).getByText("vitest")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith("./licenses.json");
    fetchMock.mockRestore();
  });

  it("shows the privacy statement translated, marked as machine translation", async () => {
    const user = userEvent.setup();
    render(<App initial={initial()} />);
    await pickLanguage("Deutsch");
    await user.click(screen.getByRole("button", { name: "Lizenzen & Datenschutz" }));
    const dialog = await screen.findByRole("dialog", { name: "Licenses & privacy" });
    await user.click(within(dialog).getByRole("tab", { name: "Privacy" }));
    expect(within(dialog).getByText(/Maschinell übersetzt/)).toBeInTheDocument();
    expect(within(dialog).getByText(/läuft vollständig in deinem Browser/)).toBeInTheDocument();
    expect(within(dialog).getByText("English (authoritative)")).toBeInTheDocument();
  });

  describe("shared links", () => {
    async function openSharedLink() {
      const shared = initial();
      shared.earnings[0].yearlyGross = 96_000;
      window.location.hash = `s=${await encodeSharedState(shared)}`;
      localStorage.setItem("worktime:state", JSON.stringify(initial()));
      render(<App initial={initial()} />);
      await screen.findByText(/viewing shared data/);
    }

    afterEach(() => {
      window.location.hash = "";
    });

    it("previews shared data without saving it, then discards it", async () => {
      await openSharedLink();
      expect(now("Per year")).toBe(100_000);
      expect(window.location.hash).toBe("");
      await new Promise((r) => setTimeout(r, 400));
      expect(
        JSON.parse(localStorage.getItem("worktime:state") ?? "{}").data.earnings[0].yearlyGross,
      ).toBe(60_000);
      await userEvent.setup().click(screen.getByRole("button", { name: "Discard" }));
      expect(now("Per year")).toBe(64_000);
      expect(screen.queryByText(/viewing shared data/)).not.toBeInTheDocument();
    });

    it("keeps shared data as the user's own", async () => {
      await openSharedLink();
      await userEvent.setup().click(screen.getByRole("button", { name: "Keep as my data" }));
      await new Promise((r) => setTimeout(r, 400));
      expect(
        JSON.parse(localStorage.getItem("worktime:state") ?? "{}").data.earnings[0].yearlyGross,
      ).toBe(96_000);
      expect(screen.queryByText(/viewing shared data/)).not.toBeInTheDocument();
    });

    it("reports unreadable links", async () => {
      window.location.hash = "s=garbage";
      render(<App initial={initial()} />);
      expect(await screen.findByText("The shared link could not be read.")).toBeInTheDocument();
    });

    it("creates a link in the share dialog", async () => {
      render(<App initial={initial()} />);
      await userEvent.setup().click(screen.getByRole("button", { name: "Share" }));
      const field = await screen.findByRole("textbox", { name: "Share as link" });
      await vi.waitFor(() => expect((field as HTMLInputElement).value).toMatch(/#s=[\w-]+$/));
      expect(screen.getByText(/\d characters/)).toBeInTheDocument();
    });
  });

  describe("dragging", () => {
    beforeEach(() => {
      vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
        x: 0,
        y: 0,
        left: 0,
        top: 0,
        right: 200,
        bottom: 144,
        width: 200,
        height: 144,
        toJSON: () => ({}),
      });
    });
    afterEach(() => vi.restoreAllMocks());

    const drag = (name: string, from: number, to: number, shiftKey = false) => {
      const el = slider(name);
      fireEvent.pointerDown(el, { pointerId: 1, clientX: from, button: 0 });
      // Move in small steps like a real pointer.
      for (let x = from + 2; x <= to; x += 2) {
        fireEvent.pointerMove(el, { pointerId: 1, clientX: x, shiftKey });
      }
      fireEvent.pointerUp(el, { pointerId: 1, clientX: to });
    };

    it("moves relative to the current value instead of jumping to the pointer", () => {
      render(<App initial={initial()} />);
      // Hours per day: 8 of 0–12 over 200 px; starting at the far right must not jump to 12.
      drag("Hours per day", 190, 200);
      expect(now("Hours per day")).toBe(8.5); // 8 + 10/200 × 12 = 8.6 → step 0.25
    });

    it("keeps fixed steps when dragging finely with Shift", () => {
      render(<App initial={initial()} />);
      drag("Days per week", 0, 120, true); // 120/200 × 6 / 10 = +0.36 → stays 5
      expect(now("Days per week")).toBe(5);
      drag("Days per week", 0, 200, true); // +0.6 → 6
      expect(now("Days per week")).toBe(6);
    });
  });

  it("shows no hourly pay without work time", async () => {
    render(<App initial={initial()} />);
    await typeInto("Hours per day", "0");
    expect(slider("Per hour")).toHaveAttribute("aria-disabled", "true");
    expect(slider("Per hour")).toHaveAttribute("aria-valuetext", "—");
    expect(within(slider("Per hour")).getByText("no working time")).toBeInTheDocument();
  });

  it("lists breakdown groups collapsed and expands them on demand", async () => {
    render(<App initial={initial()} />);
    const user = userEvent.setup();
    expect(screen.queryByText("Rent", { selector: "aside span" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Expand: Recurring" }));
    expect(screen.getByText("Rent", { selector: "aside span" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Collapse: Recurring" }));
    expect(screen.queryByText("Rent", { selector: "aside span" })).not.toBeInTheDocument();
  });

  it("picks a currency from the list and accepts typed codes", async () => {
    render(<App initial={initial()} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Choose currency" }));
    await user.click(await screen.findByRole("menuitem", { name: /JPY/ }));
    expect(screen.getByLabelText("Currency")).toHaveValue("JPY");
    expect(slider("Per year")).toHaveAttribute("aria-valuetext", "¥ 64,000");

    const input = screen.getByLabelText("Currency");
    await user.clear(input);
    await user.type(input, "GBP");
    expect(slider("Per year")).toHaveAttribute("aria-valuetext", "£ 64,000");
  });

  it("edits the work week per weekday from the gear dialog", async () => {
    render(<App initial={initial()} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Edit workweek" }));
    const dialog = await screen.findByRole("dialog");

    const friday = within(dialog).getByRole("textbox", { name: "Fri h" });
    await user.clear(friday);
    await user.type(friday, "4{Enter}");
    await user.click(within(dialog).getByRole("switch", { name: "Wed" }));
    await user.click(within(dialog).getByRole("button", { name: "Done" }));

    // Mon, Tue, Thu at 8 h + Fri at 4 h.
    expect(now("Days per week")).toBe(4);
    expect(now("Hours per week")).toBe(28);
    expect(now("Hours per day")).toBeCloseTo(7, 9);
    expect(within(slider("Days per week")).getByText("Mon Tue Thu Fri")).toBeInTheDocument();
    expect(within(slider("Hours per day")).getByText("average")).toBeInTheDocument();
  });

  it("scales salary ranges to the currency", async () => {
    render(<App initial={initial()} />);
    expect(Number(slider("Base salary (gross)").getAttribute("aria-valuemax"))).toBe(200_000);
    const user = userEvent.setup();
    const input = screen.getByLabelText("Currency");
    await user.clear(input);
    await user.type(input, "KRW");
    expect(Number(slider("Base salary (gross)").getAttribute("aria-valuemax"))).toBe(150_000_000);
  });

  it("starts new users with the global settings collapsed", () => {
    render(<App initial={createDefaultState("en-US", new Date("2026-06-01T12:00:00Z"))} />);
    expect(screen.getByRole("button", { name: "General" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    expect(screen.getByText(/Not legally binding/)).toBeInTheDocument();
  });

  it("switches the tax figure between a rate and a fixed yearly amount", async () => {
    render(<App initial={initial()} />);
    const user = userEvent.setup();
    const tax = "Taxes & social security";
    expect(now(tax)).toBe(38);
    expect(slider(tax)).toHaveAttribute("aria-valuemax", "100");
    // Always one decimal for the tax rate, even when it is whole.
    expect(within(slider(tax)).getByText("38.0")).toBeInTheDocument();
    expect(within(slider(tax)).getByText("€24,320/year")).toBeInTheDocument();

    await user.click(within(slider(tax)).getByRole("button", { name: "€" }));
    expect(now(tax)).toBeCloseTo(24_320, 6);
    // The new unit shows at once (no easing from 38 up to 24,320) and spans 0 – gross.
    expect(within(slider(tax)).getByText("24,320")).toBeInTheDocument();
    expect(slider(tax)).toHaveAttribute("aria-valuemax", "64000");
    expect(within(slider(tax)).getByText("38.0% of gross")).toBeInTheDocument();

    // A fixed amount stays put when the salary changes.
    await typeInto("Per year", "100000");
    expect(now(tax)).toBeCloseTo(24_320, 6);

    await user.click(within(slider(tax)).getByRole("button", { name: "%" }));
    expect(now(tax)).toBeCloseTo(24.32, 6);
  });

  it("calculates German taxes from the gear dialog and splits them in the chart", async () => {
    render(<App initial={initial()} />);
    const user = userEvent.setup();
    const tax = "Taxes & social security";
    await user.click(screen.getByRole("button", { name: "German tax calculation" }));
    const dialog = await screen.findByRole("dialog");
    await user.click(
      within(dialog).getByRole("switch", { name: "Calculate with the German tax system" }),
    );
    expect(within(dialog).getByText("Income tax")).toBeInTheDocument();
    // An info icon explains where the lump sum comes from.
    const details = within(dialog).getByRole("button", {
      name: /^Details: Other special expenses/,
    });
    await user.click(details);
    expect(
      await screen.findByText(/at least the lump sum \(Sonderausgaben-Pauschbetrag\) of €36/),
    ).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(
      screen.queryByText(/at least the lump sum \(Sonderausgaben-Pauschbetrag\) of €36/),
    ).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Done" }));

    const expected = computeGermanTax({
      gross: 64_000,
      year: 2026,
      workDays: 235,
      settings: defaultGermanTax(2026),
    });
    expect(now(tax)).toBeCloseTo((expected.total / 64_000) * 100, 6);
    expect(within(slider(tax)).getByText("German tax system 2026")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Expand: Taxes & social security" }));
    for (const part of ["Income tax", "Health insurance", "Pension insurance"])
      expect(screen.getByText(part, { selector: "aside span" })).toBeInTheDocument();

    // Setting the slider by hand leaves the automatic calculation.
    await typeInto(tax, "30");
    expect(within(slider(tax)).getByText("€19,200/year")).toBeInTheDocument();
  });

  it("shares tax-deductible expenses between the Expenses tab and the tax dialog", async () => {
    render(<App initial={initial()} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole("tab", { name: /Tax-deductible/ }));
    const panel = screen.getByRole("tabpanel");
    expect(
      within(panel).getByText(/applied to your gross pay minus these expenses/),
    ).toBeInTheDocument();
    await user.click(within(panel).getByRole("button", { name: "Add" }));
    const name = within(panel).getByDisplayValue("New item");
    await user.clear(name);
    await user.type(name, "Rürup");

    await user.click(screen.getByRole("button", { name: "German tax calculation" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByDisplayValue("Rürup")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Done" }));

    // The note's shortcut turns on the German calculation.
    await user.click(within(panel).getByRole("button", { name: "Use the German tax calculation" }));
    expect(
      within(slider("Taxes & social security")).getByText("German tax system 2026"),
    ).toBeInTheDocument();
    expect(within(panel).getByText(/also deducts these expenses/)).toBeInTheDocument();
  });

  it("clears all expenses after confirmation", async () => {
    render(<App initial={initial()} />);
    const user = userEvent.setup();
    expect(screen.getByDisplayValue("Rent")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Clear all" }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Clear all" }));
    expect(screen.queryByDisplayValue("Rent")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Clear all" })).toBeDisabled();
  });

  it("keeps the chosen language with a preset, including the sample entries", async () => {
    render(<App initial={initial()} />);
    const user = userEvent.setup();
    await pickLanguage("Deutsch");
    await user.click(screen.getByRole("button", { name: "Vorlagen" }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Vorlage verwenden" }));
    await user.click(await screen.findByRole("button", { name: "Daten ersetzen" }));
    expect(screen.getByRole("heading", { name: "Zeit" })).toBeInTheDocument();
    expect(screen.getByDisplayValue("Miete")).toBeInTheDocument();
  });

  it("starts over with an example, or blank", async () => {
    render(<App initial={initial()} />);
    const user = userEvent.setup();
    const load = async (name: string) => {
      await user.click(screen.getByRole("button", { name: "Presets" }));
      const dialog = within(await screen.findByRole("dialog"));
      await user.click(dialog.getByRole("radio", { name }));
      await user.click(dialog.getByRole("button", { name: "Use preset" }));
    };
    await load("Family in Bavaria");
    await user.click(await screen.findByRole("button", { name: "Replace data" }));
    expect(screen.getByRole("heading", { name: "Investment income" })).toBeInTheDocument();
    expect(screen.getByText("2 × €259")).toBeInTheDocument();
    expect(screen.getByDisplayValue("Groceries")).toBeInTheDocument();

    await load("Start blank");
    expect(screen.queryByRole("heading", { name: "Investment income" })).not.toBeInTheDocument();
    expect(now("Per year")).toBe(0);
    expect(now("Days per week")).toBe(5);
    expect(screen.queryByDisplayValue("Rent")).not.toBeInTheDocument();
  });

  it("warns when the holiday region and the tax state differ, at both places", async () => {
    const s = initial();
    s.time.region = "DE-NW";
    s.taxAuto = true;
    s.germanTax = { ...defaultGermanTax(2026), state: "BY" };
    render(<App initial={s} />);
    const user = userEvent.setup();
    const message =
      "The holiday region (North Rhine-Westphalia) differs from the federal state used for the tax calculation (Bavaria).";
    expect(screen.getByRole("alert")).toHaveTextContent(message);

    await user.click(screen.getByRole("button", { name: "German tax calculation" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("alert")).toHaveTextContent(message);
    await user.click(within(dialog).getByRole("button", { name: "Done" }));

    // Adopting the tax state as holiday region resolves both warnings.
    await user.click(screen.getByRole("button", { name: "Use Bavaria" }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("collapses sections to summary badges and expands them again", async () => {
    render(<App initial={initial()} />);
    const user = userEvent.setup();
    // Testing Library normalises non-breaking spaces to plain ones when matching text.
    const header = (name: string) =>
      within(screen.getByRole("button", { name }).closest("header") as HTMLElement);

    await user.click(screen.getByRole("button", { name: "Time" }));
    expect(screen.getByRole("button", { name: "Time" })).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("slider", { name: "Hours per day" })).not.toBeInTheDocument();
    expect(header("Time").getByText("8 h/day")).toBeInTheDocument();
    expect(header("Time").getByText("235 workdays")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Earnings" }));
    expect(header("Earnings").getByText("€64,000/year")).toBeInTheDocument();
    expect(header("Earnings").getByText("Gross · incl. bonus")).toBeInTheDocument();
    // 38 % of 64,000
    expect(header("Earnings").getByText("€24,320/year")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "General" }));
    expect(header("General").getByText("€ EUR")).toBeInTheDocument();
    expect(header("General").getByText("2026")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Expenses" }));
    // Recurring 1,100×12 + 450×12 + 900 + 45×12 plus one-off 900/3 + 24,000/8
    expect(header("Expenses").getByText("€23,340/year")).toBeInTheDocument();
    // Savings 300×12 + 100×12
    expect(header("Expenses").getByText("€4,800/year")).toBeInTheDocument();
    expect(header("Expenses").getByText("Tax-deductible")).toBeInTheDocument();
    expect(header("Expenses").getByText("€0/year")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Time" }));
    expect(slider("Hours per day")).toBeInTheDocument();
  });

  describe("several earnings", () => {
    const group = (name: string) =>
      within(screen.getByRole("button", { name }).closest("section") as HTMLElement);
    const value = (g: ReturnType<typeof group>, name: string) =>
      Number(g.getByRole("slider", { name }).getAttribute("aria-valuenow"));
    const legend = (text: string) => screen.queryByText(text, { selector: "aside span" });

    async function add(type: string) {
      const user = userEvent.setup();
      await user.click(screen.getByRole("button", { name: "Add earnings" }));
      await user.click(await screen.findByRole("menuitem", { name: type }));
      return user;
    }

    it("adds, names and removes a group in step with the chart list", async () => {
      render(<App initial={initial()} />);
      expect(screen.queryByRole("button", { name: /Remove earnings/ })).not.toBeInTheDocument();
      const user = await add("Investment income");
      expect(legend("Investment income")).toBeInTheDocument();

      const added = group("Investment income");
      expect(added.queryByRole("switch", { name: "With bonus" })).not.toBeInTheDocument();
      await user.dblClick(added.getByRole("slider", { name: "Per year" }));
      await user.keyboard("{Control>}a{/Control}16000{Enter}");
      expect(value(added, "Per day")).toBeCloseTo(16_000 / 365, 6);
      // The job keeps its own figures; the chart covers both.
      expect(value(group("Job"), "Per year")).toBe(64_000);
      expect(screen.getAllByText("€80,000").length).toBeGreaterThan(0);

      // The name only turns into an input on request; Escape restores the old one.
      const input = () => added.queryByRole("textbox", { name: "Name" });
      const editName = () => added.getByRole("button", { name: /^Edit name/ });
      expect(input()).not.toBeInTheDocument();
      await user.click(editName());
      expect(input()).toHaveFocus();
      await user.keyboard("Oops{Escape}");
      expect(input()).not.toBeInTheDocument();
      expect(editName()).toHaveFocus();
      expect(legend("Investment income")).toBeInTheDocument();
      await user.click(editName());
      await user.keyboard("ETF");
      await user.click(added.getByRole("button", { name: "Done" }));
      expect(input()).not.toBeInTheDocument();
      expect(legend("ETF")).toBeInTheDocument();
      expect(legend("Investment income")).not.toBeInTheDocument();

      await user.click(screen.getByRole("button", { name: "Remove earnings: ETF" }));
      const dialog = await screen.findByRole("dialog", { name: "Remove “ETF”?" });
      await user.click(within(dialog).getByRole("button", { name: "Remove" }));
      expect(legend("ETF")).not.toBeInTheDocument();
      expect(now("Per year")).toBe(64_000);
    });

    it("offers the tax settings that fit the type", async () => {
      const s = initial();
      s.taxAuto = true;
      render(<App initial={s} />);
      const user = await add("Mini-job (Germany)");
      const open = async (name: string) => {
        await user.click(group(name).getByRole("button", { name: "German tax calculation" }));
        return within(await screen.findByRole("dialog"));
      };
      const mini = await open("Mini-job (Germany)");
      expect(mini.getByText("€603")).toBeInTheDocument();
      await user.click(mini.getByRole("switch", { name: "Exempt from pension insurance" }));
      expect(mini.queryByText("Health insurance")).not.toBeInTheDocument();
      await user.click(mini.getByRole("button", { name: "Done" }));

      const added = group("Mini-job (Germany)");
      await user.click(added.getByRole("combobox", { name: "Type of earnings" }));
      await user.click(await screen.findByRole("option", { name: "Investment income" }));
      const capital = await open("Investment income");
      expect(
        capital.getByRole("switch", { name: "Equity funds / equity ETFs" }),
      ).toBeInTheDocument();
      expect(capital.getByText(/assessed together/)).toBeInTheDocument();
      await user.click(capital.getByRole("button", { name: "Done" }));

      await user.click(
        group("Investment income").getByRole("combobox", { name: "Type of earnings" }),
      );
      await user.click(await screen.findByRole("option", { name: "Tax-free income" }));
      const free = group("Tax-free income");
      expect(free.queryByRole("slider", { name: /Taxes/ })).not.toBeInTheDocument();
      expect(free.queryByRole("switch", { name: /Net/ })).not.toBeInTheDocument();
    });

    it("asks for children, explains work expenses and charges a second mini-job", async () => {
      const s = initial();
      s.taxAuto = true;
      s.earnings[0].commuteKm = 30;
      s.earnings.push({ ...newEarning("minijob"), name: "First", yearlyGross: 4_800 });
      s.earnings.push({ ...newEarning("minijob"), name: "Second", yearlyGross: 6_000 });
      render(<App initial={s} />);
      const user = userEvent.setup();
      const open = async (i: number) => {
        const buttons = screen.getAllByRole("button", { name: "German tax calculation" });
        await user.click(buttons[i]);
        return within(await screen.findByRole("dialog"));
      };
      const job = await open(0);
      expect(job.queryByRole("textbox", { name: "Children under 25" })).not.toBeInTheDocument();
      await user.click(job.getByRole("switch", { name: "I have children" }));
      const children = job.getByRole("textbox", { name: "Children under 25" });
      expect(children).toHaveValue("0");
      await user.clear(children);
      await user.type(children, "5{Enter}");
      await user.click(job.getByRole("button", { name: /^Details: Child tax allowance/ }));
      expect(await screen.findByText(/Children with the allowance: \d of 5/)).toBeInTheDocument();
      await user.keyboard("{Escape}");
      await user.click(job.getByRole("button", { name: /^Details: Work expenses/ }));
      expect(
        await screen.findByText("Commuting allowance (Entfernungspauschale)"),
      ).toBeInTheDocument();
      expect(
        screen.getByText(/at least the lump sum \(Arbeitnehmer-Pauschbetrag\) of €1,230/),
      ).toBeInTheDocument();
      await user.keyboard("{Escape}");
      await user.click(job.getByRole("button", { name: "Done" }));

      const first = await open(1);
      expect(first.getByText("€603")).toBeInTheDocument();
      expect(
        first.queryByText(/only the first mini-job in your list is exempt/),
      ).not.toBeInTheDocument();
      await user.click(first.getByRole("button", { name: "Done" }));
      const second = await open(2);
      expect(
        second.getByText(/only the first mini-job in your list is exempt/),
      ).toBeInTheDocument();
      expect(second.getByText("Taxes & social security for “Second”")).toBeInTheDocument();
      expect(second.queryByText(/days → /)).not.toBeInTheDocument(); // the job's commute, not its own
    });

    it("adds the child benefit from the tax popup and keeps it up to date", async () => {
      const s = initial();
      s.taxAuto = true;
      s.germanTax = { ...defaultGermanTax(2026), hasChildren: true, children: 2 };
      render(<App initial={s} />);
      const user = userEvent.setup();
      const name = "Child benefit (Kindergeld)";
      await user.click(screen.getByRole("button", { name: "German tax calculation" }));
      const dialog = within(await screen.findByRole("dialog"));
      const button = { name: "Count child benefit as income (€518/month)" };
      await user.click(dialog.getByRole("button", button));
      expect(dialog.queryByRole("button", button)).not.toBeInTheDocument();
      expect(dialog.getByText("Child benefit is counted as income")).toBeInTheDocument();
      await user.click(dialog.getByRole("button", { name: "Done" }));

      const benefit = group(name);
      expect(legend(name)).toBeInTheDocument();
      expect(value(benefit, "Per month")).toBe(518);
      expect(benefit.getByText("2 × €259")).toBeInTheDocument();
      expect(benefit.getByText("2 × €3,108")).toBeInTheDocument();
      expect(benefit.queryByRole("switch")).not.toBeInTheDocument();
      const children = benefit.getByRole("textbox", { name: "Children under 25" });
      await user.clear(children);
      await user.type(children, "3{Enter}");
      expect(value(benefit, "Per month")).toBe(777);

      // An own amount stays until it is linked again.
      await user.dblClick(benefit.getByRole("slider", { name: "Per month" }));
      await user.keyboard("{Control>}a{/Control}259{Enter}");
      expect(value(benefit, "Per month")).toBe(259);
      expect(benefit.getByText(/^calculated:\s3 × €3,108$/)).toBeInTheDocument();
      const links = benefit.getAllByRole("button", { name: /Manual value/ });
      expect(links).toHaveLength(5); // year to hour; smaller units make no sense here
      await user.click(links[0]);
      expect(value(benefit, "Per month")).toBe(777);

      // There is only one child benefit.
      await user.click(screen.getByRole("button", { name: "Add earnings" }));
      expect(await screen.findByRole("menuitem", { name: "Tax-free income" })).toBeVisible();
      expect(screen.queryByRole("menuitem", { name })).not.toBeInTheDocument();
    });

    it("draws no line in an info popup without any parts", async () => {
      const s = initial();
      s.taxAuto = true;
      s.earnings[0].type = "other"; // no pension or health insurance
      render(<App initial={s} />);
      const user = userEvent.setup();
      await user.click(screen.getByRole("button", { name: "German tax calculation" }));
      const dialog = within(await screen.findByRole("dialog"));
      await user.click(dialog.getByRole("button", { name: /^Details: Pension/ }));
      expect(await screen.findByText(/Contributions count up to/)).not.toHaveClass("border-t");
      await user.keyboard("{Escape}");
      await user.click(dialog.getByRole("button", { name: /^Details: Other special expenses/ }));
      expect(
        await screen.findByText(/at least the lump sum \(Sonderausgaben-Pauschbetrag\) of €36/),
      ).toHaveClass("border-t");
    });
  });
});
