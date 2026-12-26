import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import { App } from "./App";
import {
  createDefaultState,
  defaultGermanTax,
  newEarning,
  parseStoredState,
  type FilingStatus,
} from "./domain/model";

// Two incomes in one household: the job of the partner and what the page says about it.

const initial = (filing: FilingStatus | null, partner?: number, partnerIncome = 0) => {
  const s = createDefaultState("en-US", new Date("2026-06-01T12:00:00Z"));
  s.view.collapsed = [];
  s.earnings[0].yearlyGross = 60_000;
  s.earnings[0].bonus = 0;
  if (partner !== undefined) s.earnings.push({ ...newEarning("partnerJob"), yearlyGross: partner });
  if (filing) {
    s.taxAuto = true;
    s.germanTax = { ...defaultGermanTax(2026, "BY"), filing, partnerIncome };
  }
  return s;
};
const note = () => screen.queryByRole("note");
const stored = () => parseStoredState(JSON.parse(localStorage.getItem("worktime:state") ?? "null"));
const autosave = () => act(() => new Promise((resolve) => setTimeout(resolve, 400)));
const click = (name: string | RegExp, index = 0) =>
  fireEvent.click(screen.getAllByRole("button", { name })[index]);

describe("household", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it("says nothing about households as long as there is one person", () => {
    render(<App initial={initial("single")} />);
    expect(note()).toBeNull();
    expect(screen.queryByText("Household income")).toBeNull();
  });

  it("adds up both incomes in the chart and says so", () => {
    render(<App initial={initial("married", 30_000)} />);
    expect(note()).toHaveTextContent("Household · joint assessment");
    expect(note()).toHaveTextContent("all expenses are shared");
    expect(screen.getByText("Household income")).toBeInTheDocument();
    expect(screen.getAllByText("€90,000").length).toBeGreaterThan(0);
    // The hours are those of the user: no hourly pay for the partner.
    expect(screen.getAllByRole("slider", { name: "Per month" })).toHaveLength(2);
    expect(screen.getAllByRole("slider", { name: "Per hour" })).toHaveLength(1);
  });

  it("is added from the menu, next to the own job", async () => {
    render(<App initial={initial(null)} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Add earnings" }));
    await user.click(await screen.findByRole("menuitem", { name: "Partner’s job" }));
    expect(note()).toHaveTextContent("Household");
    // Without the German calculation there is nothing to say about the assessment.
    expect(note()).not.toHaveTextContent("assess");
    await autosave();
    expect(stored().earnings.map((e) => e.type)).toEqual(["job", "partnerJob"]);
  });

  it("explains that the partner's income is missing, and adds their job", async () => {
    render(<App initial={initial("married", undefined, 24_000)} />);
    expect(note()).toHaveTextContent("Only your own income");
    click("Add partner’s job");
    expect(note()).toHaveTextContent("Household · joint assessment");
    await autosave();
    expect(stored().germanTax!.partnerIncome).toBe(0);
    expect(stored().earnings[1].yearlyGross).toBeGreaterThan(24_000);
  });

  it("offers joint assessment to couples that are taxed separately", async () => {
    render(<App initial={initial("singleParent", 30_000)} />);
    expect(note()).toHaveTextContent("Household · taxed separately");
    expect(note()).toHaveTextContent("relief for single parents");
    click("Married: assess jointly");
    expect(note()).toHaveTextContent("Household · joint assessment");
    await autosave();
    expect(stored().germanTax!.filing).toBe("married");
  });

  it("keeps the personal data of both apart in the tax settings", async () => {
    render(<App initial={initial("married", 30_000)} />);
    const user = userEvent.setup();
    const open = async (index: number) => {
      await user.click(screen.getAllByRole("button", { name: "German tax calculation" })[index]);
      return screen.findByRole("dialog");
    };
    const partner = await open(1);
    expect(partner).toHaveTextContent("Your partner");
    expect(partner).toHaveTextContent("Household · joint assessment");
    await user.click(within(partner).getByRole("switch", { name: /Church tax/ }));
    await user.keyboard("{Escape}");
    await autosave();
    expect(stored().germanTax!.partner.churchTax).toBe(true);
    expect(stored().germanTax!.churchTax).toBe(false);
  });
});
