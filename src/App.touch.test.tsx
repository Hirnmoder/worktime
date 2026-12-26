import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";
import { createDefaultState } from "./domain/model";

const initial = () => {
  const s = createDefaultState("en-US", new Date("2026-06-01T12:00:00Z"));
  s.view.collapsed = [];
  return s;
};
const slider = (name: string) => screen.getByRole("slider", { name });
const now = (name: string) => Number(slider(name).getAttribute("aria-valuenow"));

/** Moves a finger over a slider through `points`, relative to where it is put down. */
function touch(name: string, points: [x: number, y: number][], end: "Up" | "Cancel" = "Up") {
  const el = slider(name);
  const at = ([x, y]: [number, number]) => ({
    pointerId: 1,
    pointerType: "touch",
    isPrimary: true,
    button: 0,
    detail: 1,
    clientX: 100 + x,
    clientY: 100 + y,
  });
  fireEvent.pointerDown(el, at([0, 0]));
  for (const p of points) fireEvent.pointerMove(el, at(p));
  const last = at(points.at(-1) ?? [0, 0]);
  if (end === "Up") {
    fireEvent.pointerUp(el, last);
    fireEvent.click(el, last);
  } else fireEvent.pointerCancel(el, last);
}

describe("editing by touch and keyboard", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(
      new DOMRect(0, 0, 200, 60),
    );
  });
  afterEach(() => vi.restoreAllMocks());

  it("drags sideways, but leaves the value alone while scrolling", () => {
    render(<App initial={initial()} />);
    touch("Hours per day", [
      [2, 20],
      [10, 90],
      [60, 200],
    ]);
    expect(now("Hours per day")).toBe(8);
    touch("Hours per day", [
      [12, 1],
      [40, 4],
    ]);
    expect(now("Hours per day")).toBeGreaterThan(8);
  });

  it("restores everything when the browser takes over a drag", () => {
    const state = initial();
    render(<App initial={state} />);
    const before = slider("Workdays per year").getAttribute("aria-valuetext");
    touch(
      "Workdays per year",
      [
        [12, 1],
        [60, 4],
      ],
      "Cancel",
    );
    expect(slider("Workdays per year")).toHaveAttribute("aria-valuetext", before);
    // Still calculated: changing its inputs changes it.
    fireEvent.keyDown(slider("Vacation days"), { key: "ArrowRight" });
    expect(now("Workdays per year")).toBeLessThan(235);
  });

  it("types after one tap, accepts a tap outside and cancels with Escape", async () => {
    render(<App initial={initial()} />);
    const user = userEvent.setup();
    const edit = () => within(slider("Per month")).getByRole<HTMLInputElement>("textbox");
    touch("Per month", []);
    await user.clear(edit());
    await user.type(edit(), "6000");
    fireEvent.pointerDown(document.body, { pointerType: "touch" });
    fireEvent.pointerUp(document.body, { pointerType: "touch" });
    fireEvent.click(document.body);
    await waitFor(() => expect(now("Per month")).toBe(6_000));

    touch("Per month", []);
    await user.clear(edit());
    await user.type(edit(), "9999{Escape}");
    expect(within(slider("Per month")).queryByRole("textbox")).toBeNull();
    expect(now("Per month")).toBe(6_000);
  });

  it("does not type after a click with the mouse", () => {
    render(<App initial={initial()} />);
    fireEvent.pointerDown(slider("Per month"), { pointerId: 1, pointerType: "mouse", button: 0 });
    fireEvent.pointerUp(slider("Per month"), { pointerId: 1, pointerType: "mouse", button: 0 });
    expect(within(slider("Per month")).queryByRole("textbox")).toBeNull();
  });

  it("cancels table amounts with Escape and accepts them otherwise", async () => {
    render(<App initial={initial()} />);
    const user = userEvent.setup();
    const field = screen.getAllByRole<HTMLInputElement>("textbox", { name: "Amount" })[0];
    const before = field.value;
    await user.click(field);
    await user.clear(field);
    await user.type(field, "999{Escape}");
    expect(field.value).toBe(before);
    await user.click(field);
    await user.clear(field);
    await user.type(field, "999");
    await user.click(document.body);
    expect(field.value).toBe("999");
  });
});

describe("on phones", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it("shows a tapped slice in the middle of the chart until the next tap", () => {
    render(<App initial={initial()} />);
    const chart = screen.getByRole("img", { name: /Where your money goes/ });
    const tap = (el: Element) => {
      fireEvent.pointerDown(el, { pointerType: "touch" });
      fireEvent.click(el);
    };
    const chosen = () => document.querySelector("aside output");
    const whole = () => {
      expect(chosen()).toHaveTextContent(/^2026/);
      // All of it needs no share, but the line keeps its place.
      expect(document.querySelector("[data-slot=chart-share]")).toHaveClass("invisible");
    };
    whole();
    tap(chart.querySelector("[data-sector=taxes]")!);
    expect(chosen()).toHaveTextContent("Taxes & social security");
    expect(chosen()).toHaveTextContent("38.0%");
    expect(document.querySelector("[data-slot=chart-share]")).not.toHaveClass("invisible");
    tap(chart.querySelector("[data-sector=savings]")!);
    expect(chosen()).toHaveTextContent("Savings");
    tap(chart);
    whole();
    // The mouse has the tooltip instead.
    fireEvent.pointerDown(chart, { pointerType: "mouse" });
    fireEvent.click(chart.querySelector("[data-sector=taxes]")!);
    whole();
  });

  it("sums up the result in a bar that leads to the chart and back", async () => {
    let report: (entry: Partial<IntersectionObserverEntry>) => void = () => {};
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(callback: (entries: Partial<IntersectionObserverEntry>[]) => void) {
          report = (entry) => callback([entry]);
        }
        observe() {}
        disconnect() {}
      },
    );
    const scrollIntoView = vi.fn<() => void>();
    const scrollTo = vi.fn<() => void>();
    Element.prototype.scrollIntoView = scrollIntoView;
    vi.stubGlobal("scrollTo", scrollTo);
    try {
      render(<App initial={initial()} />);
      const user = userEvent.setup();
      const bar = () => screen.queryByRole("button", { name: /Yours to keep.*€11,540/ });
      await user.click(bar()!);
      expect(scrollIntoView).toHaveBeenCalled();
      act(() => report({ isIntersecting: true }));
      expect(bar()).toBeNull();
      await user.click(screen.getByRole("button", { name: "Back" }));
      expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: "smooth" });
      expect(screen.queryByRole("button", { name: "Back" })).toBeNull();
    } finally {
      vi.unstubAllGlobals();
      Reflect.deleteProperty(Element.prototype, "scrollIntoView");
    }
  });

  it("keeps everything else in a menu", async () => {
    render(<App initial={initial()} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Menu" }));
    const items = (await screen.findAllByRole("menuitem")).map((i) => i.textContent.trim());
    expect(items).toEqual([
      "Presets",
      "Share",
      "Compare",
      "Guided start",
      "Import",
      "Export",
      "Install app",
    ]);
    await user.click(screen.getByRole("menuitem", { name: "Presets" }));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
  });

  it("offers the share sheet for links where there is one", async () => {
    const share = vi
      .fn<(data: ShareData) => Promise<void>>()
      .mockRejectedValueOnce(new DOMException("closed", "AbortError"))
      .mockResolvedValue();
    Object.defineProperty(navigator, "share", { value: share, configurable: true });
    try {
      render(<App initial={initial()} />);
      const user = userEvent.setup();
      await user.click(screen.getByRole("button", { name: "Share" }));
      const button = await screen.findByRole("button", { name: /Share via/ });
      await waitFor(() => expect(button).toBeEnabled());
      await user.click(button);
      expect(share.mock.calls[0][0].url).toMatch(/^http.*#/);
      // Closing the sheet is no failure.
      expect(screen.queryByText(/could not/i)).toBeNull();
    } finally {
      Reflect.deleteProperty(navigator, "share");
    }
  });
});
