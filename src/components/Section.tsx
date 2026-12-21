import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Accent colour per area of the app, shared by sliders, tables and chart. */
export const ACCENT = {
  settings: "var(--prime-violet)",
  time: "var(--prime-cyan)",
  earnings: "var(--prime-yellow)",
  expenses: "var(--prime-orange)",
  taxes: "var(--prime-red)",
  recurring: "var(--prime-blue)",
  oneOff: "var(--prime-magenta)",
  savings: "var(--prime-green)",
  free: "var(--prime-yellow)",
} as const;

/**
 * Breakdown chart colours. Taxes stand apart in red; the other groups follow a
 * calm spectrum (blue → magenta → green → gold) so neighbours stay distinct.
 */
export const CHART_COLOR = {
  taxes: ACCENT.taxes,
  recurring: ACCENT.recurring,
  oneOff: ACCENT.oneOff,
  savings: ACCENT.savings,
  free: ACCENT.free,
} as const;

/**
 * Shade i of n for a group's children: progressively lighter and slightly less
 * saturated tints of the base colour (no transparency, so they never turn muddy
 * on the dark background). Uses CSS relative colour syntax.
 */
export function childShade(base: string, i: number, n: number): string {
  const t = n <= 1 ? 0 : i / (n - 1);
  const dl = (0.05 + t * 0.15).toFixed(3);
  const k = (0.92 - t * 0.32).toFixed(3);
  return `oklch(from ${base} min(calc(l + ${dl}), 0.95) calc(c * ${k}) h)`;
}

/** A conic "mini donut" of the chart colours, used as the breakdown section's dot. */
export const CHART_DOT = `conic-gradient(${[
  CHART_COLOR.taxes,
  CHART_COLOR.recurring,
  CHART_COLOR.oneOff,
  CHART_COLOR.savings,
  CHART_COLOR.free,
  CHART_COLOR.taxes,
].join(", ")})`;

export function Section({
  title,
  accent,
  actions,
  children,
  className,
}: {
  title: string;
  /** A CSS colour, or any CSS background (e.g. a gradient) for the title dot. */
  accent: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const isGradient = accent.includes("gradient(");
  return (
    <section className={cn("flex flex-col gap-4", className)}>
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2.5 text-lg font-semibold tracking-tight">
          <span
            aria-hidden
            className="size-2.5 rounded-full"
            style={{
              background: accent,
              boxShadow: isGradient ? "0 0 10px oklch(1 0 0 / 0.25)" : `0 0 10px ${accent}`,
            }}
          />
          {title}
        </h2>
        {actions}
      </header>
      {children}
    </section>
  );
}

export function SliderGrid({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-2 gap-3 md:grid-cols-3 2xl:grid-cols-4">{children}</div>;
}
