import { ArrowLeftRightIcon, BookmarkIcon, ChevronRightIcon, XIcon } from "lucide-react";
import { useMemo, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { computeBreakdown, computeTime, isHousehold, partnerNet } from "@/domain/compute";
import { withSharedIds } from "@/domain/equivalents";
import type { AppState } from "@/domain/model";
import { useI18n } from "@/i18n/i18n";
import { formatMoney, formatNumber, moneyDecimals } from "@/lib/format";
import { NBSP } from "@/lib/typography";
import { cn } from "@/lib/utils";
import { inViewOf, sameFigures } from "@/state/history";
import { useStore } from "@/state/store";
import { ChartCenter } from "../ChartCenter";
import { ChartTooltip } from "../ChartTooltip";
import { CHART_DOT, Section } from "../Section";
import { INCOME_RING, Sunburst } from "../Sunburst";
import { HouseholdBadge } from "../Household";
import { earningName } from "../earningLabels";
import { TimeframeToggle } from "../TimeframeToggle";
import {
  GLYPH,
  chartEntries,
  chartFormat,
  chartSlices,
  formatDifference,
  freeOf,
  longestTexts,
} from "../chartData";

/** One of the two compared versions, with everything the charts and the table need. */
function useSide(state: AppState) {
  const i18n = useI18n();
  return useMemo(() => {
    const time = computeTime(state);
    const breakdown = computeBreakdown(state, time);
    const entries = chartEntries(state, breakdown, i18n.t);
    return {
      state,
      time,
      breakdown,
      entries,
      slices: chartSlices(breakdown, entries),
      format: chartFormat(state, time, i18n),
    };
  }, [state, i18n]);
}
type Side = ReturnType<typeof useSide>;

/** The chart of the current figures next to the one of the figures kept before. */
export function CompareSection({
  baseline,
  onBack,
  onEnd,
}: {
  baseline: AppState;
  onBack?: (() => void) | null;
  onEnd: () => void;
}) {
  const { state, startComparison, swapComparison } = useStore();
  const { t, locale } = useI18n();
  const [seenBefore, seenNow] = useMemo(
    () =>
      withSharedIds(
        // Seen the same way as the current figures, so that the slices are in the same places.
        { ...inViewOf(baseline, state), view: { ...state.view } },
        state,
        (e, s) => earningName(e, s, t),
      ),
    [baseline, state, t],
  );
  const before = useSide(seenBefore);
  const now = useSide(seenNow);
  const [hovered, setHovered] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const known = (id: string | null) =>
    id !== null && (now.entries.has(id) || before.entries.has(id)) ? id : null;
  const highlight = known(hovered) ?? known(selected);
  const tapped = hovered === null ? known(selected) : null;
  // The same sizes in both charts, whatever is pointed at.
  const longest = longestTexts([before, now]);
  const select = (id: string | null) => setSelected((prev) => (prev === id ? null : id));

  const sameCurrency = state.settings.currency === baseline.settings.currency;
  const sides = [
    { side: before, name: t("compareBefore") },
    { side: now, name: t("compareNow") },
  ];

  const difference = (a: number, b: number, decimals?: number) =>
    sameCurrency && Number.isFinite(b - a)
      ? formatDifference(b - a, state.settings.currency, locale, decimals)
      : "—";
  const moneyRow = (yearly: (side: Side) => number) => {
    const [a, b] = [yearly(before), yearly(now)];
    const [shownA, shownB] = [before.format.perTimeframe(a), now.format.perTimeframe(b)];
    return {
      before: before.format.money(a),
      now: now.format.money(b),
      // As exact as the larger of the two figures.
      difference: difference(
        shownA,
        shownB,
        moneyDecimals(Math.max(Math.abs(shownA), Math.abs(shownB))),
      ),
    };
  };

  const hoursText = (v: number) => `${formatNumber(v, locale, 0)}${NBSP}${t("unitHours")}`;
  const [hoursBefore, hoursNow] = [before.time.workHoursPerYear, now.time.workHoursPerYear];
  // The hours are the user's own, so the pay of the partner is left out.
  const hourly = ({ state: s, breakdown, time }: Side) =>
    time.workHoursPerYear > 0
      ? (breakdown.net - partnerNet(s, time)) / time.workHoursPerYear
      : Number.NaN;
  const household = isHousehold(before.state) || isHousehold(now.state);
  const hourlyText = (side: Side) => {
    const v = hourly(side);
    return Number.isFinite(v) ? formatMoney(v, side.state.settings.currency, locale, 2) : "—";
  };

  const groupIds = now.breakdown.groups.map((g) => g.group);
  const childIds = (group: string) => [
    ...new Set(
      [now, before].flatMap(
        (s) => s.breakdown.groups.find((g) => g.group === group)?.children.map((c) => c.id) ?? [],
      ),
    ),
  ];
  const yearlyOf = (id: string) => (side: Side) => side.entries.get(id)?.yearly ?? 0;
  const labelOf = (id: string) => (now.entries.get(id) ?? before.entries.get(id))?.label ?? "";
  const colorOf = (id: string) => (now.entries.get(id) ?? before.entries.get(id))?.color;

  const row = (id: string, options: { toggle?: ReactNode; child?: boolean } = {}) => (
    <CompareRow
      key={id}
      {...moneyRow(yearlyOf(id))}
      label={labelOf(id)}
      color={colorOf(id)}
      lit={highlight === id}
      onHover={(on) => setHovered(on ? id : null)}
      onTap={() => select(id)}
      {...options}
    />
  );

  return (
    <Section
      title={t("compareTitle")}
      accent={CHART_DOT}
      actions={<TimeframeToggle onBack={onBack} />}
    >
      <div className="flex flex-col gap-4 rounded-2xl border bg-card p-4 max-sm:p-3">
        <div className="relative grid grid-cols-2 gap-3 sm:gap-6 xl:gap-3">
          {/* Between the two names. */}
          <Button
            variant="outline"
            size="icon-sm"
            onClick={swapComparison}
            disabled={sameFigures(baseline, state)}
            focusableWhenDisabled // pressing the other button must not take the focus away
            aria-label={t("compareSwap")}
            title={t("compareSwap")}
            className="absolute -top-1.5 left-1/2 -translate-x-1/2 active:not-aria-[haspopup]:translate-y-0"
          >
            <ArrowLeftRightIcon />
          </Button>
          {sides.map(({ side, name }) => {
            const shown = highlight === null ? undefined : side.entries.get(highlight);
            return (
              <figure key={name} className="flex min-w-0 flex-col gap-2">
                <figcaption className="flex flex-1 flex-col items-center gap-0.5 text-center text-sm font-medium">
                  <span className="flex items-center gap-1.5">
                    {/* The same icon as on the button that starts over from here. */}
                    {side === before && (
                      <BookmarkIcon
                        aria-hidden
                        className="size-3.5 shrink-0 text-muted-foreground"
                      />
                    )}
                    {name}
                  </span>
                  <HouseholdBadge
                    state={side.state}
                    beside={side === now ? "right" : "left"}
                    className="font-normal"
                  />
                </figcaption>
                <Sunburst
                  {...side.slices}
                  highlight={highlight}
                  onHover={setHovered}
                  onTap={select}
                  tooltip={(id) => {
                    const e = side.entries.get(id);
                    return e && <ChartTooltip entry={e} format={side.format} />;
                  }}
                  label={`${name}: ${t("breakdown")}`}
                  center={
                    <ChartCenter
                      name={highlight === null ? side.format.whole : labelOf(highlight)}
                      money={side.format.money(
                        highlight === null ? side.breakdown.basis : (shown?.yearly ?? 0),
                      )}
                      percent={highlight === null ? null : side.format.percent(shown?.share ?? 0)}
                      longest={longest}
                    />
                  }
                />
              </figure>
            );
          })}
        </div>

        {/* Fingers get no popover: the full name of what they chose takes the place of the hint. */}
        <div className="grid text-center text-xs text-balance *:col-start-1 *:row-start-1">
          <p className={cn("text-muted-foreground", tapped !== null && "invisible")}>
            {t("compareHint")}
          </p>
          <output className="self-center wrap-anywhere">
            {tapped !== null && (
              <>
                <span
                  aria-hidden
                  className="mr-1.5 inline-block size-2 rounded-full"
                  style={{ background: colorOf(tapped) }}
                />
                {labelOf(tapped)}
              </>
            )}
          </output>
        </div>

        {/* Next to the inputs above the table: with it, the panel can be higher than the screen. */}
        <div className="flex flex-wrap justify-center gap-2 pointer-coarse:gap-4 max-xl:order-last">
          <Button variant="outline" size="sm" onClick={startComparison}>
            <BookmarkIcon /> {t("compareReset")}
          </Button>
          <Button size="sm" onClick={onEnd}>
            <XIcon /> {t("compareEnd")}
          </Button>
        </div>

        {state.view.chartBasis === "net" && (
          <p className="text-center text-xs text-balance text-muted-foreground">
            {t("chartNetHint")}
          </p>
        )}

        <div className="@container">
          <table className="w-full text-sm">
            <thead>
              <tr className="grid grid-cols-3 gap-x-2 border-b pb-1.5 text-right text-xs text-muted-foreground @md:grid-cols-[minmax(0,1fr)_7rem_7rem_7rem]">
                <th className="sr-only @md:not-sr-only" aria-label={t("name")} />
                <th className="font-medium">{t("compareBefore")}</th>
                <th className="font-medium">{t("compareNow")}</th>
                <th className="font-medium">{t("compareDifference")}</th>
              </tr>
            </thead>
            <tbody>
              {row(INCOME_RING)}
              {groupIds.flatMap((id) => {
                const children = id === "free" ? [] : childIds(id);
                const expanded = open.has(id);
                if (id === "free")
                  return [
                    <CompareRow
                      key={id}
                      {...moneyRow((side) => freeOf(side.breakdown))}
                      label={labelOf(id)}
                      color={colorOf(id)}
                      lit={highlight === id}
                      onHover={(on) => setHovered(on ? id : null)}
                      onTap={() => select(id)}
                      strong
                    />,
                  ];
                return [
                  row(id, {
                    toggle:
                      children.length > 0 ? (
                        <button
                          type="button"
                          aria-expanded={expanded}
                          aria-label={`${t(expanded ? "collapse" : "expand")}: ${labelOf(id)}`}
                          onClick={() =>
                            setOpen((prev) => {
                              const next = new Set(prev);
                              if (!next.delete(id)) next.add(id);
                              return next;
                            })
                          }
                          className="relative flex size-5 touch-target items-center justify-center rounded text-muted-foreground hover:text-foreground"
                        >
                          <ChevronRightIcon
                            className={cn("size-4 transition-transform", expanded && "rotate-90")}
                          />
                        </button>
                      ) : undefined,
                  }),
                  ...(expanded ? children.map((c) => row(c, { child: true })) : []),
                ];
              })}
              <CompareRow
                label={t("workHoursPerYear")}
                before={hoursText(hoursBefore)}
                now={hoursText(hoursNow)}
                difference={
                  Math.abs(hoursNow - hoursBefore) >= 0.5
                    ? (hoursNow > hoursBefore ? "+" : "") + hoursText(hoursNow - hoursBefore)
                    : null
                }
              />
              <CompareRow
                label={t("compareNetPerHour") + (household ? ` (${t("withoutPartner")})` : "")}
                before={hourlyText(before)}
                now={hourlyText(now)}
                difference={difference(hourly(before), hourly(now), 2)}
              />
            </tbody>
          </table>
        </div>
      </div>
    </Section>
  );
}

/** A figure in both versions: beside its name, or below it where that is too narrow. */
function CompareRow({
  label,
  color,
  before,
  now,
  difference,
  toggle,
  child = false,
  strong = false,
  lit = false,
  onHover,
  onTap,
}: {
  label: string;
  color?: string;
  before: string;
  now: string;
  /** Null: the same. */
  difference: string | null;
  toggle?: ReactNode;
  child?: boolean;
  strong?: boolean;
  lit?: boolean;
  onHover?: (on: boolean) => void;
  /** A finger tapped the row, but none of its buttons. */
  onTap?: () => void;
}) {
  const touch = useRef(false);
  const number = "text-right font-mono whitespace-nowrap tabular-nums";
  // Three columns, or 7rem each next to the name: long amounts are written smaller.
  const em = Math.max(before.length, now.length, difference?.length ?? 0) * GLYPH;
  const fontSize = `min(1em, calc((100cqi - 1rem) / ${3 * em}), ${7 / em}rem)`;
  return (
    // The tap is a shortcut to what the row itself says, so keyboards miss nothing.
    // oxlint-disable-next-line jsx-a11y/click-events-have-key-events
    <tr
      onPointerEnter={(e) => {
        if (e.pointerType !== "touch") onHover?.(true);
      }}
      onPointerDown={(e) => {
        touch.current = e.pointerType === "touch" || e.pointerType === "pen";
      }}
      onClick={(e) => {
        if (touch.current && !(e.target as Element).closest("button")) onTap?.();
      }}
      onPointerLeave={() => onHover?.(false)}
      className={cn(
        "grid grid-cols-3 items-center gap-x-2 rounded-lg py-1 transition-colors pointer-coarse:py-2.5 @md:grid-cols-[minmax(0,1fr)_7rem_7rem_7rem]",
        lit && "bg-accent/70",
        strong && "font-medium",
      )}
    >
      <th
        scope="row"
        className={cn(
          "col-span-3 flex min-w-0 items-center gap-2 text-left font-normal @md:col-span-1",
          strong && "font-medium",
          child && "pl-7 text-muted-foreground",
        )}
      >
        {color && (
          <span
            aria-hidden
            className="size-2.5 shrink-0 rounded-full"
            style={{ background: color }}
          />
        )}
        <span className="min-w-0 wrap-anywhere">{label}</span>
        {toggle}
      </th>
      <td style={{ fontSize }} className={cn(number, "text-muted-foreground")}>
        {before}
      </td>
      <td style={{ fontSize }} className={number}>
        {now}
      </td>
      <td
        style={{ fontSize }}
        className={cn(number, difference === null && "text-muted-foreground")}
      >
        {difference ?? "="}
      </td>
    </tr>
  );
}
