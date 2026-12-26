import { cn } from "@/lib/utils";
import { GLYPH, type longestTexts } from "./chartData";

/** Average width of a letter in the proportional font, in em. */
const LETTER = 0.5;

/** A font size at which `length` characters take `width` % of the chart, within limits in rem. */
const fit = (length: number, glyph: number, width: number, min: number, max: number) =>
  `clamp(${min}rem, ${(width / (Math.max(1, length) * glyph)).toFixed(2)}cqi, ${max}rem)`;

/**
 * The text in the middle of a chart: name, amount and share, one line each.
 *
 * Nothing moves when another slice is pointed at: the amount is always in the
 * very centre, and the font sizes depend on the longest texts of all slices
 * instead of those shown. A name that is still too long is cut off, or takes a
 * second line above the first with `wrap`.
 */
export function ChartCenter({
  name,
  money,
  percent,
  time,
  longest,
  wrap = false,
}: {
  name: string;
  money: string;
  /** Null: the whole circle, which needs no share. Its line stays free. */
  percent: string | null;
  time?: string;
  longest: ReturnType<typeof longestTexts>;
  wrap?: boolean;
}) {
  return (
    <span className="grid h-full w-[40cqi] grid-rows-[1fr_auto_1fr] justify-items-center leading-tight">
      <span
        data-slot="chart-name"
        className={cn(
          "max-w-[38cqi] self-end tracking-tight text-muted-foreground",
          wrap ? "line-clamp-2 text-balance wrap-anywhere hyphens-auto" : "truncate",
        )}
        // A few very long names do not make all the others tiny.
        style={{ fontSize: fit(Math.min(longest.name, 24), LETTER, 38, 0.5625, 0.8125) }}
      >
        {name}
      </span>
      <span
        data-slot="chart-amount"
        className="font-mono leading-[1.15] font-semibold whitespace-nowrap tabular-nums"
        style={{ fontSize: fit(longest.money, GLYPH, 39, 0.375, 1.25) }}
      >
        {money}
      </span>
      <span className="flex flex-col items-center font-mono text-muted-foreground tabular-nums">
        <span
          data-slot="chart-share"
          className={percent === null ? "invisible" : undefined}
          style={{ fontSize: "clamp(0.5625rem, 6cqi, 0.75rem)" }}
        >
          {percent ?? "100"}
        </span>
        {time !== undefined && (
          <span
            className="max-w-[34cqi] text-balance"
            style={{ fontSize: fit(longest.time, GLYPH, 34, 0.5625, 0.6875) }}
          >
            {time}
          </span>
        )}
      </span>
    </span>
  );
}
