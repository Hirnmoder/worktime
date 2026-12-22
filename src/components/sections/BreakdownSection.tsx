import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { restrictToParentElement, restrictToVerticalAxis } from "@dnd-kit/modifiers";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ChevronRightIcon, GripVerticalIcon, ImageDownIcon, TriangleAlertIcon } from "lucide-react";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { dateAtYearFraction } from "@/domain/calendar";
import { normalizeGroupOrder, periodsPerYear, type GroupTotal } from "@/domain/compute";
import {
  SORT_MODES,
  TIMEFRAMES,
  type AppState,
  type SliceGroup,
  type SortMode,
  type Timeframe,
} from "@/domain/model";
import { useI18n } from "@/i18n/i18n";
import type { MessageKey } from "@/i18n/messages";
import {
  formatDayRange,
  formatDuration,
  formatMoney,
  formatNumber,
  formatPercent,
  moneyDecimals,
} from "@/lib/format";
import { NBSP } from "@/lib/typography";
import { cn } from "@/lib/utils";
import { useStore } from "@/state/store";
import { ACCENT, CHART_COLOR, CHART_DOT, Section, childShade, incomeColor } from "../Section";
import { earningName } from "../earningLabels";
import { INCOME_RING, Sunburst, layout, type SunburstChild, type SunburstGroup } from "../Sunburst";
import {
  buildChartSvg,
  embeddedFontCss,
  resolveColor,
  svgToPng,
  type ExportRow,
} from "../chartExport";
import { downloadBlob } from "@/lib/storage";
import { TAX_COMPONENT_LABEL } from "../taxLabels";

const GROUP_LABEL: Record<SliceGroup, MessageKey> = {
  taxes: "taxes",
  recurring: "recurring",
  oneOff: "oneOff",
  deductible: "deductible",
  savings: "savings",
  free: "free",
};

const TIMEFRAME_LABEL: Record<Timeframe, MessageKey> = {
  day: "day",
  week: "week",
  month: "month",
  year: "year",
};

const SORT_LABEL: Record<SortMode, MessageKey> = {
  custom: "sortCustom",
  shareDesc: "sortShareDesc",
  shareAsc: "sortShareAsc",
};

type ExpenseList = "recurring" | "oneOff" | "deductible" | "savings";
const isExpenseList = (g: SliceGroup): g is ExpenseList =>
  g === "recurring" || g === "oneOff" || g === "deductible" || g === "savings";

/** Reorders `items` to follow `ids` (unlisted items keep their relative order at the end). */
function reorderById<T extends { id: string }>(items: T[], ids: string[]): T[] {
  const index = new Map(ids.map((id, i) => [id, i]));
  return items.toSorted((a, b) => (index.get(a.id) ?? Infinity) - (index.get(b.id) ?? Infinity));
}

function applyOrder(s: AppState, list: ExpenseList, ids: string[]) {
  if (list === "oneOff") s.expenses.oneOff = reorderById(s.expenses.oneOff, ids);
  else if (list === "deductible") s.expenses.deductible = reorderById(s.expenses.deductible, ids);
  else s.expenses[list] = reorderById(s.expenses[list], ids);
}

interface Entry {
  label: string;
  share: number;
  yearly: number;
  cumulativeEnd: number;
  color: string;
  /** Income is earned all along, not in a slice of the time like expenses. */
  timeless?: boolean;
}

export function BreakdownSection() {
  const { state, time, breakdown, update } = useStore();
  const { t, locale } = useI18n();
  const units = { hours: t("unitHours"), minutes: t("unitMinutes"), seconds: t("unitSeconds") };
  const [hovered, setHovered] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set([INCOME_RING]));
  const { timeframe, sort, chartBasis } = state.view;
  const { currency, year } = state.settings;

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  /* ---------------------------------------------------------- figures */

  const perTimeframe = periodsPerYear(timeframe, time);
  const moneyFor = (yearly: number) => {
    if (perTimeframe <= 0) return "—";
    const v = yearly / perTimeframe;
    return formatMoney(v, currency, locale, moneyDecimals(v));
  };

  /** Time figure for a share of the salary in the selected timeframe. */
  const timeFor = (share: number, cumulativeEnd: number): string => {
    switch (timeframe) {
      case "day":
        return formatDuration(share * time.hoursPerDay, units, locale);
      case "week":
        return formatDuration(share * time.hoursPerWeek, units, locale);
      case "month": {
        // Below one work day, hours and minutes say more than "0.1 days".
        const days = (share * time.workDaysPerYear.value) / 12;
        return days >= 1
          ? `${formatNumber(days, locale, 1, true, 1)}${NBSP}${t("unitDays")}`
          : formatDuration(days * time.hoursPerDay, units, locale);
      }
      case "year": {
        const start = Math.min(1, cumulativeEnd - share);
        const end = Math.min(1, Math.max(start, cumulativeEnd - 1e-9));
        return formatDayRange(
          dateAtYearFraction(year, start),
          dateAtYearFraction(year, end),
          locale,
        );
      }
    }
  };

  const percent = (share: number) => formatPercent(share, locale);

  // Everything the list, chart and tooltip need, by group, child or earnings id.
  const entries = new Map<string, Entry>();
  const { income } = breakdown;
  const nameOf = (id: string) => {
    const e = state.earnings.find((x) => x.id === id);
    return e ? earningName(e, state, t) : "";
  };
  entries.set(INCOME_RING, {
    // A single source stands for all of them, so it lends its name.
    label: income.length === 1 ? nameOf(income[0].id) : t("earnings"),
    share: 1,
    yearly: breakdown.basis,
    cumulativeEnd: 1,
    color: ACCENT.earnings,
    timeless: true,
  });
  for (const s of income)
    entries.set(s.id, {
      ...s,
      label: nameOf(s.id),
      // By position in the earnings list, so it matches the group's own colour.
      color: incomeColor(state.earnings.findIndex((e) => e.id === s.id)),
      timeless: true,
    });
  for (const g of breakdown.groups) {
    const color = CHART_COLOR[g.group];
    entries.set(g.group, { ...g, label: t(GROUP_LABEL[g.group]), color });
    g.children.forEach((c, i) =>
      entries.set(c.id, {
        ...c,
        label: c.component
          ? t(TAX_COMPONENT_LABEL[c.component])
          : c.earning
            ? nameOf(c.earning)
            : (c.name ?? ""),
        color: childShade(color, i, g.children.length),
      }),
    );
  }
  const entry = (id: string): Entry =>
    entries.get(id) ?? { label: "", share: 0, yearly: 0, cumulativeEnd: 0, color: "transparent" };

  // Chart shares are normalised so a deficit cannot overflow the circle.
  const total = Math.max(
    1,
    breakdown.groups.reduce((sum, g) => sum + g.share, 0),
  );
  const chartGroups: SunburstGroup[] = breakdown.groups
    .filter((g) => g.yearly > 0)
    .map((g) => ({
      id: g.group,
      share: g.share / total,
      color: entry(g.group).color,
      children: g.children
        .filter((c) => c.yearly > 0)
        .map((c) => ({ id: c.id, share: c.share / total, color: entry(c.id).color })),
    }));

  // Expenses beyond the income leave a gap in the ring.
  const incomeRing: SunburstChild[] = income
    .filter((s) => s.yearly > 0)
    .map((s) => ({ id: s.id, share: s.share / total, color: entry(s.id).color }));

  const centerTop =
    timeframe === "day"
      ? formatDuration(time.hoursPerDay, units, locale)
      : timeframe === "week"
        ? formatDuration(time.hoursPerWeek, units, locale)
        : timeframe === "month"
          ? `${formatNumber(time.workDaysPerYear.value / 12, locale, 1, true, 1)}${NBSP}${t("unitDays")}`
          : String(year);

  /* ---------------------------------------------------------- ordering */

  /** In the net view taxes are hidden; keep their stored position when saving an order. */
  function withHiddenTaxes(order: SliceGroup[]): SliceGroup[] {
    if (chartBasis !== "net") return order;
    const full = normalizeGroupOrder(state.view.groupOrder);
    const result = [...order];
    result.splice(Math.min(full.indexOf("taxes"), result.length), 0, "taxes");
    return result;
  }

  /** Freezes the displayed (possibly sorted) order as the custom order, so nothing jumps. */
  function freezeDisplayedOrder(s: AppState) {
    s.view.groupOrder = withHiddenTaxes(breakdown.groups.map((g) => g.group));
    for (const g of breakdown.groups) {
      if (isExpenseList(g.group))
        applyOrder(
          s,
          g.group,
          g.children.map((c) => c.id),
        );
    }
    s.view.sort = "custom";
  }

  function onGroupDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    const order = breakdown.groups.map((g) => g.group);
    const from = order.indexOf(active.id as SliceGroup);
    const to = order.indexOf(over.id as SliceGroup);
    update((s) => {
      freezeDisplayedOrder(s);
      s.view.groupOrder = withHiddenTaxes(arrayMove(order, from, to));
    });
  }

  function onChildDragEnd(group: GroupTotal, { active, over }: DragEndEvent) {
    const list = group.group;
    if (!over || active.id === over.id || !isExpenseList(list)) return;
    const ids = group.children.map((c) => c.id);
    const moved = arrayMove(ids, ids.indexOf(String(active.id)), ids.indexOf(String(over.id)));
    update((s) => {
      freezeDisplayedOrder(s);
      applyOrder(s, list, moved);
    });
  }

  function onIncomeDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    const ids = income.map((s) => s.id);
    const moved = arrayMove(ids, ids.indexOf(String(active.id)), ids.indexOf(String(over.id)));
    update((s) => {
      freezeDisplayedOrder(s);
      s.earnings = reorderById(s.earnings, moved);
    });
  }

  function toggle(group: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(group)) next.delete(group);
      else next.add(group);
      return next;
    });
  }

  /* ---------------------------------------------------------- render */

  const groupOfHovered =
    hovered === null
      ? null
      : (breakdown.groups.find(
          (g) => g.group === hovered || g.children.some((c) => c.id === hovered),
        )?.group ?? null);

  const tooltip = (id: string) => {
    const e = entry(id);
    return (
      <div className="flex flex-col gap-1 whitespace-nowrap">
        <div className="flex items-center justify-between gap-4 font-medium">
          <span className="flex min-w-0 items-center gap-2">
            <span className="size-2 shrink-0 rounded-full" style={{ background: e.color }} />
            <span className="truncate">{e.label}</span>
          </span>
          <span className="shrink-0 font-mono text-muted-foreground tabular-nums">
            {percent(e.share)}
          </span>
        </div>
        <div className="flex justify-between gap-4 font-mono tabular-nums">
          <span>{moneyFor(e.yearly)}</span>
          {!e.timeless && (
            <span className="text-muted-foreground">{timeFor(e.share, e.cumulativeEnd)}</span>
          )}
        </div>
      </div>
    );
  };

  /** Arrow that opens or closes the children of a list row. */
  const expandButton = (id: string) => {
    const open = expanded.has(id);
    return (
      <button
        type="button"
        aria-expanded={open}
        aria-label={`${open ? t("collapse") : t("expand")}: ${entry(id).label}`}
        onClick={() => toggle(id)}
        className="flex size-5 items-center justify-center rounded text-muted-foreground hover:text-foreground"
      >
        <ChevronRightIcon className={cn("size-4 transition-transform", open && "rotate-90")} />
      </button>
    );
  };

  const countedLabel = (id: string, count: number) => (
    <>
      {entry(id).label}
      {count > 0 && <span className="ml-1.5 text-xs text-muted-foreground">({count})</span>}
    </>
  );

  const childRow = (id: string, parent: string, handle: ReactNode) => {
    const e = entry(id);
    return (
      <LegendRow
        handle={handle}
        lit={hovered === id || hovered === parent}
        onHover={(on) => setHovered(on ? id : null)}
        color={e.color}
        label={e.label}
        percent={percent(e.share)}
        money={moneyFor(e.yearly)}
        time={e.timeless ? undefined : timeFor(e.share, e.cumulativeEnd)}
      />
    );
  };

  const sortItems = Object.fromEntries(SORT_MODES.map((m) => [m, t(SORT_LABEL[m])]));

  function exportChart(format: "png" | "svg") {
    downloadChart(format).catch(() => toast.error(t("exportFailed")));
  }

  async function downloadChart(format: "png" | "svg") {
    const row = (e: Entry, level: 0 | 1, share: number, end: number): ExportRow => ({
      label: e.label,
      color: resolveColor(e.color),
      percent: percent(share),
      money: moneyFor(e.yearly),
      time: e.timeless ? "" : timeFor(share, end),
      level,
    });
    const incomeRows =
      income.length > 1
        ? [entry(INCOME_RING), ...income.map((s) => entry(s.id))]
        : [entry(INCOME_RING)];
    const groupRows = breakdown.groups
      .filter((g) => g.yearly > 0)
      .flatMap((g) => [
        row(entry(g.group), 0, g.share, g.cumulativeEnd),
        ...g.children
          .filter((c) => c.yearly > 0)
          .map((c) => row(entry(c.id), 1, c.share, c.cumulativeEnd)),
      ]);
    const rows = [
      ...incomeRows
        .filter((e) => e.yearly > 0)
        .map((e, i) => row(e, i === 0 ? 0 : 1, e.share, e.cumulativeEnd)),
      ...groupRows,
    ];
    const svg = buildChartSvg({
      title: t("breakdown"),
      subtitle: t("exportSubtitle", {
        year: String(year),
        timeframe: t(TIMEFRAME_LABEL[timeframe]),
        basis: t(chartBasis === "net" ? "chartNet" : "chartGross"),
      }),
      footer: t("exportFooter"),
      centerTop,
      centerBottom: moneyFor(breakdown.basis),
      sectors: layout(chartGroups, incomeRing).map((sector) => ({
        ...sector,
        color: resolveColor(sector.color),
      })),
      rows,
      theme: {
        background: resolveColor("var(--card)"),
        border: resolveColor("var(--border)"),
        foreground: resolveColor("var(--foreground)"),
        muted: resolveColor("var(--muted-foreground)"),
      },
      fontCss: await embeddedFontCss(),
    });
    const name = `worktime-${year}-${timeframe}-${chartBasis}`;
    if (format === "svg") downloadBlob(new Blob([svg], { type: "image/svg+xml" }), `${name}.svg`);
    else downloadBlob(await svgToPng(svg), `${name}.png`);
  }

  return (
    <Section
      title={t("breakdown")}
      accent={CHART_DOT}
      actions={
        <ToggleGroup
          variant="outline"
          size="sm"
          spacing={0}
          value={[timeframe]}
          onValueChange={(v: string[]) => {
            const next = v[0] as Timeframe | undefined;
            if (next)
              update((s) => {
                s.view.timeframe = next;
              });
          }}
        >
          {TIMEFRAMES.map((tf) => (
            <ToggleGroupItem
              key={tf}
              value={tf}
              className="px-3 data-pressed:bg-primary data-pressed:text-primary-foreground"
            >
              {t(TIMEFRAME_LABEL[tf])}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      }
    >
      <div className="flex flex-col gap-4 rounded-2xl border bg-card p-4">
        <Sunburst
          groups={chartGroups}
          income={incomeRing}
          highlight={hovered}
          onHover={setHovered}
          tooltip={tooltip}
          label={t("breakdown")}
          center={
            <>
              <span className="font-mono text-2xl font-semibold tracking-tight tabular-nums">
                {centerTop}
              </span>
              <span className="font-mono text-sm text-muted-foreground tabular-nums">
                {moneyFor(breakdown.basis)}
              </span>
            </>
          }
        />

        {breakdown.deficit > 0 && (
          <p className="flex items-center gap-2 rounded-lg border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm">
            <TriangleAlertIcon className="size-4 shrink-0 text-destructive" />
            {t("deficit", { amount: formatMoney(breakdown.deficit, currency, locale, 0) })}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <ToggleGroup
            variant="outline"
            size="sm"
            spacing={0}
            aria-label={t("chartBasis")}
            value={[chartBasis]}
            onValueChange={(v: string[]) => {
              const next = v[0];
              if (next === "gross" || next === "net")
                update((s) => {
                  s.view.chartBasis = next;
                });
            }}
          >
            {(["gross", "net"] as const).map((b) => (
              <ToggleGroupItem
                key={b}
                value={b}
                className="px-3 data-pressed:bg-primary data-pressed:text-primary-foreground"
              >
                {t(b === "gross" ? "chartGross" : "chartNet")}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          <div className="flex items-center gap-2">
            <Select
              items={sortItems}
              value={sort}
              onValueChange={(v) => {
                if (v)
                  update((s) => {
                    s.view.sort = v;
                  });
              }}
            >
              <SelectTrigger size="sm" aria-label={t("sortCustom")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SORT_MODES.map((m) => (
                  <SelectItem key={m} value={m}>
                    {sortItems[m]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <DropdownMenu>
              <DropdownMenuTrigger
                aria-label={t("exportChart")}
                title={t("exportChart")}
                className="flex size-8 items-center justify-center rounded-lg border border-input bg-input/30 text-muted-foreground hover:bg-input/60 hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
              >
                <ImageDownIcon className="size-4" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => exportChart("png")}>
                  {t("exportPng")}
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => exportChart("svg")}>
                  {t("exportSvg")}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
        {chartBasis === "net" && (
          <p className="-mt-2 text-xs text-muted-foreground">{t("chartNetHint")}</p>
        )}

        <div className="border-b pb-2 text-sm">
          <LegendRow
            handle={null}
            lit={hovered === INCOME_RING || income.some((s) => s.id === hovered)}
            onHover={(on) => setHovered(on ? INCOME_RING : null)}
            toggle={income.length > 1 ? expandButton(INCOME_RING) : <span className="size-5" />}
            color={entry(INCOME_RING).color}
            label={countedLabel(INCOME_RING, income.length > 1 ? income.length : 0)}
            percent={percent(1)}
            money={moneyFor(breakdown.basis)}
            strong
          />
          {income.length > 1 && expanded.has(INCOME_RING) && (
            <ChildList
              items={income}
              sortable
              sensors={sensors}
              onDragEnd={onIncomeDragEnd}
              dragLabel={t("dragToReorder")}
              render={(c, handle) => childRow(c.id, INCOME_RING, handle)}
            />
          )}
        </div>

        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          modifiers={[restrictToVerticalAxis, restrictToParentElement]}
          onDragEnd={onGroupDragEnd}
        >
          <SortableContext
            items={breakdown.groups.map((g) => g.group)}
            strategy={verticalListSortingStrategy}
          >
            <ul className="flex flex-col gap-0.5 text-sm">
              {breakdown.groups.map((g) => {
                const open = expanded.has(g.group);
                const e = entry(g.group);
                return (
                  <SortableItem key={g.group} id={g.group} dragLabel={t("dragToReorder")}>
                    {(handle) => (
                      <>
                        <LegendRow
                          handle={handle}
                          lit={hovered === g.group || groupOfHovered === g.group}
                          onHover={(on) => setHovered(on ? g.group : null)}
                          toggle={
                            g.children.length > 0 ? (
                              expandButton(g.group)
                            ) : (
                              <span className="size-5" />
                            )
                          }
                          color={e.color}
                          label={countedLabel(g.group, g.children.length)}
                          percent={percent(g.share)}
                          money={moneyFor(g.yearly)}
                          time={timeFor(g.share, g.cumulativeEnd)}
                          strong
                        />
                        {open && g.children.length > 0 && (
                          <ChildList
                            items={g.children}
                            // Tax components have a fixed order; only expense rows can be dragged.
                            sortable={isExpenseList(g.group)}
                            sensors={sensors}
                            onDragEnd={(ev) => onChildDragEnd(g, ev)}
                            dragLabel={t("dragToReorder")}
                            render={(c, childHandle) => childRow(c.id, g.group, childHandle)}
                          />
                        )}
                      </>
                    )}
                  </SortableItem>
                );
              })}
            </ul>
          </SortableContext>
        </DndContext>
      </div>
    </Section>
  );
}

function ChildList<T extends { id: string }>({
  items,
  sortable,
  sensors,
  onDragEnd,
  dragLabel,
  render,
}: {
  items: readonly T[];
  sortable: boolean;
  sensors: ReturnType<typeof useSensors>;
  onDragEnd: (event: DragEndEvent) => void;
  dragLabel: string;
  render: (child: T, handle: ReactNode) => ReactNode;
}) {
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      modifiers={[restrictToVerticalAxis, restrictToParentElement]}
      onDragEnd={onDragEnd}
    >
      <SortableContext items={items.map((c) => c.id)} strategy={verticalListSortingStrategy}>
        <ul className="mt-0.5 mb-1.5 ml-2.5 flex flex-col gap-0.5 border-l border-border/70 pl-4">
          {items.map((c) =>
            sortable ? (
              <SortableItem key={c.id} id={c.id} dragLabel={dragLabel}>
                {(handle) => render(c, handle)}
              </SortableItem>
            ) : (
              <li key={c.id} className="group/row relative">
                {render(c, null)}
              </li>
            ),
          )}
        </ul>
      </SortableContext>
    </DndContext>
  );
}

function SortableItem({
  id,
  dragLabel,
  children,
}: {
  id: string;
  dragLabel: string;
  children: (handle: ReactNode) => ReactNode;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id });
  // The grip sits in the left gutter and only fades in while the row is hovered or
  // focused (always faintly visible on touch screens, which have no hover).
  const handle = (
    <button
      type="button"
      ref={setActivatorNodeRef}
      {...attributes}
      {...listeners}
      aria-label={dragLabel}
      title={dragLabel}
      className="absolute top-1.5 -left-4 flex h-5 w-4 cursor-grab touch-none items-center justify-center rounded text-muted-foreground opacity-0 transition-opacity group-hover/row:opacity-100 hover:text-foreground focus-visible:opacity-100 active:cursor-grabbing pointer-coarse:opacity-50"
    >
      <GripVerticalIcon className="size-3.5" />
    </button>
  );
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn("group/row relative", isDragging && "z-10 rounded-lg bg-popover shadow-lg")}
    >
      {children(handle)}
    </li>
  );
}

function LegendRow({
  handle,
  toggle,
  lit,
  onHover,
  color,
  label,
  percent,
  money,
  time,
  strong = false,
}: {
  handle: ReactNode;
  toggle?: ReactNode;
  lit: boolean;
  onHover: (on: boolean) => void;
  color: string;
  label: ReactNode;
  percent: string;
  money: string;
  /** Left out for income (see Entry.timeless). */
  time?: string;
  strong?: boolean;
}) {
  return (
    <div
      onPointerEnter={() => onHover(true)}
      onPointerLeave={() => onHover(false)}
      className={cn(
        "grid grid-cols-[auto_1fr_auto] items-center gap-x-2 rounded-lg px-1 py-1 transition-colors",
        lit && "bg-accent/70",
      )}
    >
      {handle}
      {toggle ?? null}
      <span className={cn("flex min-w-0 items-center gap-2", !toggle && "col-span-2")}>
        <span
          aria-hidden
          className="size-2.5 shrink-0 rounded-full"
          style={{ background: color }}
        />
        <span
          className={cn(
            "truncate max-sm:whitespace-normal",
            strong ? "font-medium" : "text-foreground/85",
          )}
        >
          {label}
        </span>
        <span className="font-mono text-xs whitespace-nowrap text-muted-foreground tabular-nums">
          {percent}
        </span>
      </span>
      <span
        className={cn(
          "text-right font-mono whitespace-nowrap tabular-nums",
          strong && "font-medium",
        )}
      >
        {money}
      </span>
      {time !== undefined && (
        <span
          className={cn(
            "col-span-2 col-start-2 text-right font-mono text-xs whitespace-nowrap tabular-nums",
            strong ? "text-muted-foreground" : "text-muted-foreground/55",
          )}
        >
          {time}
        </span>
      )}
    </div>
  );
}
