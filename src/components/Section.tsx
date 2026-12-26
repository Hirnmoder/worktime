import { ChevronDownIcon } from "lucide-react";
import { useId, useState, type CSSProperties, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n/i18n";
import { cn } from "@/lib/utils";
import { useStore } from "@/state/store";

/** Accent colour per area of the app, shared by sliders, tables and chart. */
export const ACCENT = {
  settings: "var(--accent-neutral)",
  time: "var(--prime-cyan)",
  earnings: "var(--prime-yellow)",
  expenses: "var(--prime-orange)",
  taxes: "var(--prime-violet)",
  recurring: "var(--prime-orange)",
  oneOff: "var(--prime-ember)",
  deductible: "var(--prime-plum)",
  savings: "var(--prime-green)",
  // Time is money: what is left over is time worked for yourself.
  free: "var(--prime-cyan)",
} as const;

/**
 * Breakdown chart colours. Taxes are violet and tax-deductible expenses a deeper
 * plum of the same family; expenses pair the same way: orange (recurring) and a
 * deeper ember orange (one-off); savings green and the
 * rest cyan like the Time section. Yellow is reserved for earnings (see incomeColor).
 */
export const CHART_COLOR = {
  taxes: ACCENT.taxes,
  recurring: ACCENT.recurring,
  oneOff: ACCENT.oneOff,
  deductible: ACCENT.deductible,
  savings: ACCENT.savings,
  free: ACCENT.free,
} as const;

/**
 * Shade i of n for a group's children: progressively lighter and slightly less
 * saturated tints of the base colour (no transparency, so they never turn muddy). Uses CSS relative colour syntax.
 */
export function childShade(base: string, i: number, n: number): string {
  const t = n <= 1 ? 0 : i / (n - 1);
  const dl = (0.05 + t * 0.15).toFixed(3);
  const k = (0.92 - t * 0.32).toFixed(3);
  return `oklch(from ${base} min(calc(l + ${dl}), var(--shade-max)) calc(c * ${k}) h)`;
}

/** Golds as [lightness, chroma factor], alternating light and dark so neighbours stand apart. */
const INCOME_SHADES = [
  [0.66, 0.85],
  [0.94, 0.45],
  [0.54, 0.65],
  [0.8, 0.4],
] as const;

/**
 * Colour of the i-th source in the chart's income ring and of its earnings group.
 * It only depends on the position, so adding a source recolours no other.
 */
export function incomeColor(i: number): string {
  if (i === 0) return ACCENT.earnings;
  const [l, c] = INCOME_SHADES[(i - 1) % INCOME_SHADES.length];
  return `oklch(from ${ACCENT.earnings} min(${l}, var(--shade-max)) calc(c * ${c}) h)`;
}

/** A conic "mini donut" of the chart colours, used as the breakdown section's dot. */
export const CHART_DOT = `conic-gradient(${[
  CHART_COLOR.taxes,
  CHART_COLOR.deductible,
  CHART_COLOR.recurring,
  CHART_COLOR.oneOff,
  CHART_COLOR.savings,
  CHART_COLOR.free,
  CHART_COLOR.taxes,
].join(", ")})`;

/** Collapse state of an input section (CollapsibleSection) or earnings group (its id), persisted with the view settings. */
export function useSectionCollapse(id: string) {
  const { state, update } = useStore();
  const collapsed = state.view.collapsed.includes(id);
  const onToggle = () =>
    update((s) => {
      s.view.collapsed = collapsed
        ? s.view.collapsed.filter((x) => x !== id)
        : [...s.view.collapsed, id];
    });
  return { collapsed, onToggle };
}

export function Section({
  title,
  titleInput,
  titleAction,
  accent,
  actions,
  collapse,
  children,
  className,
}: {
  title: string;
  /** Takes the place of the title (and its collapse button) while it is edited. */
  titleInput?: ReactNode;
  /** Button next to the title; hidden while collapsed, like `actions`. */
  titleAction?: ReactNode;
  /** A CSS colour, or any CSS background (e.g. a gradient) for the title dot. */
  accent: string;
  actions?: ReactNode;
  /** Makes the section collapsible; `summary` (badges) is shown while collapsed. */
  collapse?: { collapsed: boolean; onToggle: () => void; summary: ReactNode };
  children: ReactNode;
  className?: string;
}) {
  const contentId = useId();
  const collapsed = collapse?.collapsed ?? false;
  const isGradient = accent.includes("gradient(");
  const dot = (
    <span
      aria-hidden
      className="size-2.5 shrink-0 rounded-full"
      style={{
        background: accent,
        boxShadow: isGradient ? "0 0 10px oklch(1 0 0 / 0.25)" : `0 0 10px ${accent}`,
      }}
    />
  );

  return (
    <section
      className={cn("flex flex-col", className)}
      // A gradient is no colour: it would make every `bg-accent` inside invalid.
      style={isGradient ? undefined : ({ "--accent": accent } as CSSProperties)}
    >
      <header className="flex min-h-9 flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
          <div className="flex min-w-0 items-center gap-1">
            <h2 className="min-w-0 text-lg font-semibold tracking-tight">
              {titleInput ? (
                <span className="flex items-center gap-2.5">
                  {dot}
                  {titleInput}
                </span>
              ) : collapse ? (
                <button
                  type="button"
                  aria-expanded={!collapsed}
                  aria-controls={contentId}
                  onClick={collapse.onToggle}
                  className="relative -mx-1.5 flex touch-target items-center gap-2.5 rounded-lg px-1.5 py-0.5 text-left outline-none hover:bg-accent/50 focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  {dot}
                  <span className="min-w-0 wrap-anywhere">{title}</span>
                  <ChevronDownIcon
                    aria-hidden
                    className={cn(
                      "size-4 shrink-0 text-muted-foreground transition-transform duration-300",
                      collapsed && "-rotate-90",
                    )}
                  />
                </button>
              ) : (
                <span className="flex items-center gap-2.5">
                  {dot}
                  {title}
                </span>
              )}
            </h2>
            {!collapsed && titleAction}
          </div>
          {collapse && collapsed && (
            <div className="flex animate-in flex-wrap gap-1.5 duration-300 fade-in-0 slide-in-from-left-2">
              {collapse.summary}
            </div>
          )}
        </div>
        {!collapsed && actions}
      </header>

      {/* Animates height via grid rows; inert + aria-hidden take collapsed content out of tab order and a11y tree. */}
      <div
        id={contentId}
        inert={collapsed}
        aria-hidden={collapsed || undefined}
        className={cn(
          "grid transition-[grid-template-rows,opacity] duration-300 ease-out",
          collapsed ? "grid-rows-[0fr] opacity-0" : "grid-rows-[1fr] opacity-100",
        )}
      >
        {/* Negative margin + padding so focus rings/glows are not clipped by overflow-hidden. */}
        <div className="-m-1.5 min-h-0 overflow-hidden p-1.5">
          <div className="mt-4 flex flex-col gap-4">{children}</div>
        </div>
      </div>
    </section>
  );
}

/** Compact pill summarising a collapsed section, tinted with the section accent. */
export function SummaryBadge({
  label,
  accent,
  action,
  children,
}: {
  /** Muted caption in front of the value, e.g. "Savings". */
  label?: ReactNode;
  /** Overrides the section accent for this badge's tint. */
  accent?: string;
  /** Makes the badge a button; `name` is its accessible name. */
  action?: { name: string; onClick: () => void };
  children: ReactNode;
}) {
  const props = {
    style: accent ? ({ "--accent": accent } as CSSProperties) : undefined,
    className: cn(
      "inline-flex items-center gap-1.5 rounded-full border border-[color-mix(in_oklch,var(--accent)_45%,transparent)] bg-[color-mix(in_oklch,var(--accent)_12%,transparent)] px-2.5 py-0.5 font-mono text-xs whitespace-nowrap tabular-nums",
      // The pseudo-element enlarges the tap area beyond the small pill.
      action &&
        "relative transition-colors outline-none after:absolute after:-inset-x-1 after:-inset-y-2.5 hover:bg-[color-mix(in_oklch,var(--accent)_28%,transparent)] focus-visible:ring-3 focus-visible:ring-ring/50",
    ),
  };
  const content = (
    <>
      {label && <span className="font-sans text-muted-foreground">{label}</span>}
      {children}
    </>
  );
  return action ? (
    <button type="button" aria-label={action.name} onClick={action.onClick} {...props}>
      {content}
    </button>
  ) : (
    <span {...props}>{content}</span>
  );
}

/**
 * Grid of SliderBoxes. With `more`, phones first show only the important ones and a
 * button for the `secondary` ones.
 */
export function SliderGrid({ more = false, children }: { more?: boolean; children: ReactNode }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  return (
    <div className="flex flex-col gap-2" data-more={more && !open ? "closed" : undefined}>
      {/* One column on phones, then two: there, a last single box takes the full width. */}
      <div className="grid gap-2 sm:grid-cols-2 sm:gap-3 md:grid-cols-3 sm:max-md:[&>:last-child:nth-child(odd)]:col-span-2 2xl:grid-cols-4">
        {children}
      </div>
      {more && (
        <Button
          variant="ghost"
          size="sm"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="self-center text-muted-foreground sm:hidden"
        >
          {t(open ? "fewerFigures" : "moreFigures")}
          <ChevronDownIcon className={cn("transition-transform", open && "rotate-180")} />
        </Button>
      )}
    </div>
  );
}
