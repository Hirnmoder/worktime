import { act, fireEvent, render, screen } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAcceptOutside } from "./useAcceptOutside";

function Field() {
  const field = useRef<HTMLInputElement>(null);
  useAcceptOutside(field, true);
  return (
    <>
      <input ref={field} aria-label="field" />
      <button type="button">other</button>
    </>
  );
}

describe("useAcceptOutside", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    render(<Field />);
    screen.getByRole("textbox").focus();
  });
  afterEach(() => void vi.useRealTimers());
  const focused = () => document.activeElement === screen.getByRole("textbox");
  const press = (on: Element, pointerType: string) => {
    fireEvent.pointerDown(on, { pointerType });
    fireEvent.pointerUp(on, { pointerType });
  };

  it("leaves the field only after the tap has reached its target", () => {
    const other = screen.getByRole("button");
    let during: boolean | undefined;
    other.addEventListener("click", () => (during = focused()));
    press(other, "touch");
    expect(focused()).toBe(true);
    fireEvent.click(other);
    expect(during).toBe(true);
    expect(focused()).toBe(false);
  });

  it("does not depend on a click, which iOS leaves out", () => {
    press(document.body, "touch");
    act(() => void vi.advanceTimersByTime(500));
    expect(focused()).toBe(false);
  });

  it("stays open for taps inside, scrolling and the mouse", () => {
    press(screen.getByRole("textbox"), "touch");
    fireEvent.click(screen.getByRole("textbox"));
    fireEvent.pointerDown(document.body, { pointerType: "touch" });
    fireEvent.pointerCancel(document.body, { pointerType: "touch" });
    // Selecting text with the mouse may end outside of the field.
    fireEvent.pointerDown(screen.getByRole("textbox"), { pointerType: "mouse" });
    fireEvent.pointerUp(document.body, { pointerType: "mouse" });
    fireEvent.click(document.body);
    act(() => void vi.advanceTimersByTime(500));
    expect(focused()).toBe(true);
  });
});
