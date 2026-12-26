import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";
import { createDefaultState, parseStoredState, toStoredState, type AppState } from "./domain/model";
import { encodeSharedState } from "./domain/sharing";
import { loadInitialState } from "./state/store";

// What users entered must neither get lost nor change by itself.

const initial = (gross = 60_000) => {
  const s = createDefaultState("en-US", new Date("2026-06-01T12:00:00Z"));
  s.view.collapsed = [];
  s.earnings[0].yearlyGross = gross;
  return s;
};
const slider = (name: string) => screen.getByRole("slider", { name });
const now = (name: string) => Number(slider(name).getAttribute("aria-valuenow"));
const store = (s: AppState) =>
  localStorage.setItem("worktime:state", JSON.stringify(toStoredState(s)));
const stored = () => parseStoredState(JSON.parse(localStorage.getItem("worktime:state") ?? "null"));
const autosave = () => act(() => new Promise((resolve) => setTimeout(resolve, 400)));

describe("user data", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    window.location.hash = "";
  });

  it("backs up stored data it cannot read before replacing it", async () => {
    localStorage.setItem("worktime:state", '{"version":999,"data":{"precious":1}}');
    const { state, corrupt } = loadInitialState();
    render(<App initial={state} corrupt={corrupt} />);
    expect(await screen.findByText(/could not be read/)).toBeInTheDocument();
    await autosave();
    expect(localStorage.getItem("worktime:state-unreadable")).toContain("precious");
    expect(stored().earnings[0].yearlyGross).toBe(60_000);
  });

  it("saves the last change when the page is closed right after it", () => {
    render(<App initial={initial()} />);
    fireEvent.keyDown(slider("Base salary (gross)"), { key: "ArrowRight" });
    const edited = now("Base salary (gross)");
    expect(edited).toBeGreaterThan(60_000);
    window.dispatchEvent(new Event("pagehide"));
    expect(stored().earnings[0].yearlyGross).toBe(edited);
  });

  it.each(["Per month", "Per hour", "Per second"])(
    "keeps the salary when the %s field is opened and closed unchanged",
    async (name) => {
      render(<App initial={initial()} />);
      const user = userEvent.setup();
      await user.dblClick(slider(name));
      await user.keyboard("{Enter}");
      expect(within(slider(name)).queryByRole("textbox")).not.toBeInTheDocument();
      expect(now("Per year")).toBe(60_000);
    },
  );

  it("keeps a table amount with hidden decimals when its field is only visited", async () => {
    const s = initial();
    s.expenses.recurring[0].amount = 33.3333;
    render(<App initial={s} />);
    const field = screen.getAllByRole("textbox", { name: "Amount" })[0];
    fireEvent.focus(field);
    fireEvent.blur(field);
    await autosave();
    expect(stored().expenses.recurring[0].amount).toBe(33.3333);
  });

  it("applies a purchase date to the selected year", async () => {
    render(<App initial={initial()} />);
    await userEvent.setup().click(screen.getByRole("tab", { name: /One-off/ }));
    expect(screen.getByRole("columnheader", { name: "in 2026" })).toBeInTheDocument();
    const [phone] = screen.getAllByLabelText("Purchased");
    const row = within(phone.closest("tr") as HTMLElement);
    expect(row.getByText("€300")).toBeInTheDocument();
    fireEvent.change(phone, { target: { value: "2026-07-02" } });
    expect(row.getByText("€150")).toBeInTheDocument(); // 183 of 365 days
    fireEvent.change(phone, { target: { value: "" } });
    expect(row.getByText("€300")).toBeInTheDocument();
  });

  describe("while previewing a shared link", () => {
    async function openPreview() {
      store(initial(77_000));
      window.location.hash = `s=${await encodeSharedState(initial(96_000))}`;
      const view = render(<App initial={initial(77_000)} />);
      await screen.findByText(/viewing shared data/);
      expect(now("Base salary (gross)")).toBe(96_000);
      return view;
    }

    it("keeps the user's own data when choosing a preset", async () => {
      await openPreview();
      const user = userEvent.setup();
      await user.click(screen.getByRole("button", { name: "Presets" }));
      const dialog = await screen.findByRole("dialog");
      await user.click(within(dialog).getByRole("button", { name: "Use preset" }));
      await user.click(await screen.findByRole("button", { name: "Replace data" }));
      expect(now("Base salary (gross)")).toBe(60_000);
      await autosave();
      expect(stored().earnings[0].yearlyGross).toBe(77_000);

      await user.click(screen.getByRole("button", { name: "Discard" }));
      expect(now("Base salary (gross)")).toBe(77_000);
    });

    it("shows the preview again after a reload, with its changes, until it ends", async () => {
      const { unmount } = await openPreview();
      fireEvent.keyDown(slider("Base salary (gross)"), { key: "ArrowRight" });
      const edited = now("Base salary (gross)");
      window.dispatchEvent(new Event("pagehide"));
      unmount();

      const reloaded = render(<App initial={loadInitialState().state} />);
      expect(screen.getByText(/viewing shared data/)).toBeInTheDocument();
      expect(now("Base salary (gross)")).toBe(edited);
      await userEvent.setup().click(screen.getByRole("button", { name: "Discard" }));
      reloaded.unmount();

      render(<App initial={loadInitialState().state} />);
      expect(screen.queryByText(/viewing shared data/)).not.toBeInTheDocument();
      expect(now("Base salary (gross)")).toBe(77_000);
    });
  });

  describe("the guided start", () => {
    const open = () => {
      const { state, corrupt, sample } = loadInitialState();
      return render(<App initial={state} corrupt={corrupt} sample={sample} />);
    };
    const guide = () => screen.queryByRole("dialog", { name: "Welcome to WorkTime" });
    const press = (name: string) =>
      userEvent.setup().click(within(screen.getByRole("dialog")).getByRole("button", { name }));

    it("opens on the first visit and after a reload, until it is skipped", async () => {
      const first = open();
      expect(guide()).toBeInTheDocument();
      await autosave();
      first.unmount();

      const second = open();
      await press("Look around first");
      await waitFor(() => expect(guide()).toBeNull());
      second.unmount();

      open();
      expect(guide()).toBeNull();
    });

    it("leads from a preset over the main figures to the result", async () => {
      open();
      const user = userEvent.setup();
      const dialog = () => within(screen.getByRole("dialog"));
      expect(dialog().getAllByRole("radio")).toHaveLength(6); // no own figures yet
      await user.click(dialog().getByRole("radio", { name: "Start blank" }));
      await press("Next");

      expect(dialog().getByText("Step 1 of 3")).toBeInTheDocument();
      fireEvent.keyDown(dialog().getByRole("slider", { name: "Vacation days" }), { key: "Home" });
      await press("Next");
      fireEvent.keyDown(dialog().getByRole("slider", { name: "Gross per year" }), { key: "End" });
      await press("Next");
      const rent = dialog().getByRole("textbox", { name: "Amount: Rent" });
      await user.click(rent);
      await user.type(rent, "1000{Enter}");

      // Going back and forth keeps what was entered, and now it is the visitor's own data.
      for (let i = 0; i < 3; i++) await press("Back");
      expect(dialog().getByRole("radio", { name: "My current figures" })).toBeInTheDocument();
      expect(dialog().getByRole("radio", { name: "Start blank" })).toBeChecked();
      for (let i = 0; i < 3; i++) await press("Next");
      expect(dialog().getByRole("textbox", { name: "Amount: Rent" })).toHaveValue("1,000");
      await press("Next");
      expect(dialog().getByText("Recurring")).toBeInTheDocument();
      await press("Show all figures");

      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      expect(now("Vacation days")).toBe(0);
      expect(now("Base salary (gross)")).toBeGreaterThan(100_000);
      expect(localStorage.getItem("worktime:sample")).toBeNull();
    });

    it("remembers the chosen preset over a reload", async () => {
      const first = open();
      await userEvent.setup().click(screen.getByRole("radio", { name: "Austria" }));
      await press("Next");
      await autosave();
      first.unmount();
      open();
      expect(screen.getByRole("radio", { name: "Austria" })).toBeChecked();
      await press("Next");
      await autosave();
      expect(stored().time.region).toBe("AT");
    });

    it("asks before a preset replaces one's own figures", async () => {
      store(initial(77_000));
      open();
      expect(guide()).toBeNull();
      const user = userEvent.setup();
      await user.click(screen.getByRole("button", { name: "Menu" }));
      await user.click(await screen.findByRole("menuitem", { name: "Guided start" }));
      expect(screen.getByRole("radio", { name: "My current figures" })).toBeChecked();
      await user.click(screen.getByRole("radio", { name: "Austria" }));
      await user.click(screen.getByRole("button", { name: "Next" }));
      await user.click(await screen.findByRole("button", { name: "Cancel" }));
      await autosave();
      expect(stored().earnings[0].yearlyGross).toBe(77_000);
    });

    it("waits while shared data is shown, and returns when that is discarded", async () => {
      window.location.hash = `s=${await encodeSharedState(initial(96_000))}`;
      open();
      const discard = await screen.findByRole("button", { name: "Discard", hidden: true });
      await waitFor(() => expect(guide()).toBeNull());
      await userEvent.setup().click(discard);
      expect(await screen.findByRole("dialog")).toBeInTheDocument();
    });

    it("is gone once shared data is kept", async () => {
      window.location.hash = `s=${await encodeSharedState(initial(96_000))}`;
      open();
      const keep = await screen.findByRole("button", { name: "Keep as my data", hidden: true });
      await waitFor(() => expect(guide()).toBeNull());
      await userEvent.setup().click(keep);
      expect(guide()).toBeNull();
      expect(localStorage.getItem("worktime:sample")).toBeNull();
    });
  });

  it("reports a refused import in the UI language", async () => {
    const s = initial();
    s.settings.language = "de";
    render(<App initial={s} />);
    const click = vi.spyOn(HTMLInputElement.prototype, "click").mockImplementation(function (
      this: HTMLInputElement,
    ) {
      Object.defineProperty(this, "files", { value: [new File(["{nope"], "x.json")] });
      this.dispatchEvent(new Event("change"));
    });
    fireEvent.click(screen.getByRole("button", { name: "Menü" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Importieren" }));
    expect(await screen.findByText("Die Datei enthält kein gültiges JSON.")).toBeInTheDocument();
    click.mockRestore();
  });
});
