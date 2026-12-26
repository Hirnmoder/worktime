import { ChevronDownIcon, UsersIcon } from "lucide-react";
import { useMemo } from "react";
import { computeBreakdown, computeTime, isHousehold, periodsPerYear } from "@/domain/compute";
import { useI18n } from "@/i18n/i18n";
import { formatMoney, moneyDecimals } from "@/lib/format";
import { useStore } from "@/state/store";
import { CHART_COLOR } from "./Section";
import { formatDifference, freeOf } from "./chartData";
import type { ChartJump } from "./useChartJump";

/**
 * Where the chart is not next to the inputs: a slim bar with the results at the bottom of
 * the screen, until the chart itself is in view. A tap leads there.
 */
export function SummaryBar({ reached, jump }: Pick<ChartJump, "reached" | "jump">) {
  const { state, time, breakdown, baseline } = useStore();
  const { t, locale } = useI18n();

  const { timeframe } = state.view;
  const periods = periodsPerYear(timeframe, time);
  const money = (yearly: number) => {
    if (periods <= 0) return "—";
    const v = yearly / periods;
    return formatMoney(v, state.settings.currency, locale, moneyDecimals(v));
  };
  const free = freeOf(breakdown);
  // While comparing, the difference is what counts.
  const before = useMemo(() => {
    if (!baseline || baseline.settings.currency !== state.settings.currency) return undefined;
    const beforeTime = computeTime(baseline);
    const { chartBasis } = state.view;
    const b = computeBreakdown({ ...baseline, view: { ...baseline.view, chartBasis } }, beforeTime);
    const beforePeriods = periodsPerYear(timeframe, beforeTime);
    return beforePeriods > 0 ? freeOf(b) / beforePeriods : Number.NaN;
  }, [baseline, state.settings.currency, state.view, timeframe]);
  const now = periods > 0 ? free / periods : Number.NaN;
  const difference = useMemo(() => {
    if (before === undefined) return undefined;
    if (!Number.isFinite(now - before)) return "—";
    const decimals = moneyDecimals(Math.max(Math.abs(now), Math.abs(before)));
    return formatDifference(now - before, state.settings.currency, locale, decimals) ?? "=";
  }, [before, now, state.settings.currency, locale]);

  if (reached) return null;
  return (
    <button
      type="button"
      onClick={jump}
      className="fixed inset-x-0 bottom-0 z-30 bg-card/95 pb-[env(safe-area-inset-bottom)] text-xs shadow-[0_-4px_16px_oklch(0_0_0/0.4)] backdrop-blur outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset xl:hidden"
    >
      {/* The chart in one line, so that every change shows while a slider moves. */}
      <span aria-hidden className="flex h-1 w-full gap-px bg-muted">
        {breakdown.groups.map((g) => (
          <span
            key={g.group}
            style={{ flexGrow: g.yearly, background: CHART_COLOR[g.group] }}
            className="basis-0"
          />
        ))}
      </span>
      <span className="mx-auto flex h-10 max-w-2xl items-center justify-between gap-3 px-4">
        {isHousehold(state) && (
          <span className="-mr-1 shrink-0 text-muted-foreground">
            <UsersIcon aria-hidden className="size-4" />
            <span className="sr-only">{t("household")}</span>
          </span>
        )}
        {difference === undefined && <Figure label={t("netShort")} value={money(breakdown.net)} />}
        <Figure label={t("free")} value={money(free)} negative={free < 0} />
        {difference !== undefined && <Figure label={t("compareDifference")} value={difference} />}
        <span className="flex shrink-0 items-center gap-1 text-muted-foreground">
          <span className={difference === undefined ? "max-[359px]:sr-only" : "max-sm:sr-only"}>
            {t(timeframe)}
          </span>
          <ChevronDownIcon aria-hidden className="size-4" />
        </span>
      </span>
    </button>
  );
}

function Figure({
  label,
  value,
  negative = false,
}: {
  label: string;
  value: string;
  negative?: boolean;
}) {
  return (
    <span className="flex min-w-0 items-baseline gap-1.5">
      <span className="shrink-[999] truncate text-muted-foreground">{label}</span>{" "}
      <span
        className={`font-mono text-sm font-semibold truncate tabular-nums ${negative ? "text-destructive" : ""}`}
      >
        {value}
      </span>
    </span>
  );
}
