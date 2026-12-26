import type { Entry, chartFormat } from "./chartData";

/** What the chart says about a slice at the mouse pointer. */
export function ChartTooltip({
  entry: e,
  format,
}: {
  entry: Entry;
  format: Pick<ReturnType<typeof chartFormat>, "money" | "time" | "percent">;
}) {
  return (
    <div className="flex flex-col gap-1 whitespace-nowrap">
      <div className="flex items-center justify-between gap-4 font-medium">
        <span className="flex min-w-0 items-center gap-2">
          <span className="size-2 shrink-0 rounded-full" style={{ background: e.color }} />
          <span className="truncate">{e.label}</span>
        </span>
        <span className="shrink-0 font-mono text-muted-foreground tabular-nums">
          {format.percent(e.share)}
        </span>
      </div>
      <div className="flex justify-between gap-4 font-mono tabular-nums">
        <span>{format.money(e.yearly)}</span>
        {!e.timeless && (
          <span className="text-muted-foreground">{format.time(e.share, e.cumulativeEnd)}</span>
        )}
      </div>
    </div>
  );
}
