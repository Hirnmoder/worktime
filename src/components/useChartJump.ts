import { useEffect, useRef, useState, type RefObject } from "react";

/** Whether the page is scrolled to `target` or beyond it. */
function useReached(target: RefObject<HTMLElement | null>): boolean {
  const [reached, setReached] = useState(false);
  useEffect(() => {
    const el = target.current;
    if (!el || typeof IntersectionObserver === "undefined") return undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[entries.length - 1];
        setReached(entry.isIntersecting || entry.boundingClientRect.top < 0);
      },
      { rootMargin: "0px 0px -40% 0px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [target]);
  return reached;
}

const scrollBehavior = (): ScrollBehavior =>
  typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches
    ? "auto"
    : "smooth";

export interface ChartJump {
  /** The chart is in view, so its summary is not needed. */
  reached: boolean;
  /** Scrolls to the chart. */
  jump: () => void;
  /** After a jump: scrolls back to where it started. */
  back: (() => void) | null;
}

/** The way from the inputs to the chart and back, where they are not side by side. */
export function useChartJump(
  chart: RefObject<HTMLElement | null>,
  inputs: RefObject<HTMLElement | null>,
): ChartJump {
  const reached = useReached(chart);
  const [origin, setOrigin] = useState<number | null>(null);
  const wasReached = useRef(false);

  // Scrolling back up by hand makes the way back pointless.
  useEffect(() => {
    if (wasReached.current && !reached) setOrigin(null);
    wasReached.current = reached;
  }, [reached]);

  return {
    reached,
    jump: () => {
      setOrigin(window.scrollY);
      chart.current?.scrollIntoView({ block: "start", behavior: scrollBehavior() });
      chart.current?.focus({ preventScroll: true });
    },
    back:
      origin === null
        ? null
        : () => {
            window.scrollTo({ top: origin, behavior: scrollBehavior() });
            // The button disappears; keyboards go on with the inputs.
            inputs.current?.focus({ preventScroll: true });
            setOrigin(null);
          },
  };
}
