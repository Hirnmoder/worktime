import {
  DndContext,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DndContextProps,
  type DragEndEvent,
  type Over,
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
import { useRef, useState, type ReactNode } from "react";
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
import { normalizeGroupOrder, type GroupTotal } from "@/domain/compute";
import { SORT_MODES, type AppState, type SliceGroup, type SortMode } from "@/domain/model";
import { useI18n } from "@/i18n/i18n";
import type { MessageKey } from "@/i18n/messages";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useStore } from "@/state/store";
import { ChartCenter } from "../ChartCenter";
import { ChartTooltip } from "../ChartTooltip";
import { CHART_DOT, Section } from "../Section";
import { INCOME_RING, Sunburst, layout } from "../Sunburst";
import { HouseholdBadge, householdMode } from "../Household";
import { TimeframeToggle } from "../TimeframeToggle";
import {
  TIMEFRAME_LABEL,
  chartEntries,
  chartFormat,
  chartSlices,
  freeOf,
  longestTexts,
  type Entry,
} from "../chartData";
import {
  buildChartSvg,
  embeddedFontCss,
  resolveColor,
  svgToPng,
  type ExportRow,
} from "../chartExport";
import { canShareImages, nativeShare } from "@/lib/nativeShare";
import { downloadBlob } from "@/lib/storage";

const SORT_LABEL: Record<SortMode, MessageKey> = {
  custom: "sortCustom",
  shareDesc: "sortShareDesc",
  shareAsc: "sortShareAsc",
};

type DragTexts = NonNullable<DndContextProps["accessibility"]>;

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

export function BreakdownSection({
  onBack,
}: {
  /** Leads back to the inputs after a jump to the chart. */
  onBack?: (() => void) | null;
}) {
  const { state, time, breakdown, update } = useStore();
  const i18n = useI18n();
  const { t, locale } = i18n;
  const [hovered, setHovered] = useState<string | null>(null);
  /** Chosen by a tap: shown in the middle of the chart until the next tap. */
  const [selected, setSelected] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set([INCOME_RING]));
  const { timeframe, sort, chartBasis } = state.view;
  const { currency, year } = state.settings;

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 4 } }),
    // Hold first, so that scrolling the page never reorders anything.
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  /* ---------------------------------------------------------- figures */

  const texts = chartFormat(state, time, i18n);
  const { money: moneyFor, time: timeFor, percent, whole: centerTop } = texts;
  const { income } = breakdown;
  const entries = chartEntries(state, breakdown, t);
  const entry = (id: string): Entry =>
    entries.get(id) ?? { label: "", share: 0, yearly: 0, cumulativeEnd: 0, color: "transparent" };
  const { groups: chartGroups, income: incomeRing } = chartSlices(breakdown, entries);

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

  /** What screen readers say while an entry is moved. */
  const nameOf = (id: string) => entry(id).label;
  const positionOf = ({ active, over }: Pick<DragEndEvent, "active"> & { over?: Over | null }) => {
    const { items, index } = (over ?? active).data.current?.sortable ?? { items: [], index: 0 };
    return t("dragPosition", {
      name: nameOf(String(active.id)),
      position: String(index + 1),
      count: String(items.length),
    });
  };
  const dragTexts: DragTexts = {
    screenReaderInstructions: { draggable: t("dragInstructions") },
    announcements: {
      onDragStart: positionOf,
      onDragOver: positionOf,
      onDragEnd: positionOf,
      onDragCancel: ({ active }) => positionOf({ active }),
    },
  };

  /* ---------------------------------------------------------- render */

  const select = (id: string | null) => setSelected((prev) => (prev === id ? null : id));
  const chosen = selected === null ? undefined : entries.get(selected);
  // A slice that is gone (e.g. after an undo) no longer reports that the mouse has left it.
  const known = hovered !== null && entries.has(hovered) ? hovered : null;
  const highlight = known ?? (chosen ? selected : null);

  const groupOfHighlight =
    highlight === null
      ? null
      : (breakdown.groups.find(
          (g) => g.group === highlight || g.children.some((c) => c.id === highlight),
        )?.group ?? null);

  const tooltip = (id: string) => {
    const e = entries.get(id);
    return e && <ChartTooltip entry={e} format={texts} />;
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
        className="relative flex size-5 items-center justify-center rounded text-muted-foreground hover:text-foreground pointer-coarse:after:absolute pointer-coarse:after:-inset-y-3 pointer-coarse:after:right-[-1.375rem] pointer-coarse:after:left-0"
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
        lit={highlight === id || highlight === parent}
        onHover={(on) => setHovered(on ? id : null)}
        onTap={() => select(id)}
        color={e.color}
        label={e.label}
        percent={percent(e.share)}
        money={moneyFor(e.yearly)}
        time={e.timeless ? undefined : timeFor(e.share, e.cumulativeEnd)}
      />
    );
  };

  const sortItems = Object.fromEntries(SORT_MODES.map((m) => [m, t(SORT_LABEL[m])]));

  const exportName = `worktime-${year}-${timeframe}-${chartBasis}`;
  const exportFailed = () => toast.error(t("exportFailed"));

  function exportChart(format: "png" | "svg") {
    downloadChart(format).catch(exportFailed);
  }

  async function downloadChart(format: "png" | "svg") {
    const svg = await chartSvg();
    if (format === "svg")
      downloadBlob(new Blob([svg], { type: "image/svg+xml" }), `${exportName}.svg`);
    else downloadBlob(await svgToPng(svg), `${exportName}.png`);
  }

  async function shareChart() {
    const png = await svgToPng(await chartSvg());
    const files = [new File([png], `${exportName}.png`, { type: "image/png" })];
    if ((await nativeShare({ files })) === "blocked")
      toast(t("shareImageReady"), {
        action: {
          label: t("shareLink"),
          onClick: () => void nativeShare({ files }).catch(exportFailed),
        },
      });
  }

  async function chartSvg(): Promise<string> {
    const row = (e: Entry, level: 0 | 1, share: number, end: number): ExportRow => ({
      // Hyphenation is for the narrow list only.
      label: e.label.replaceAll("\u00ad", ""),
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
    return buildChartSvg({
      title: t("breakdown"),
      subtitle: [
        t("exportSubtitle", {
          year: String(year),
          timeframe: t(TIMEFRAME_LABEL[timeframe]),
          basis: t(chartBasis === "net" ? "chartNet" : "chartGross"),
        }),
        householdMode(state, t),
      ]
        .filter(Boolean)
        .join(" · "),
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
  }

  return (
    <Section
      title={t("breakdown")}
      accent={CHART_DOT}
      actions={<TimeframeToggle onBack={onBack} />}
    >
      <div className="flex flex-col gap-4 rounded-2xl border bg-card p-4">
        <HouseholdBadge state={state} className="self-center" />
        <Sunburst
          groups={chartGroups}
          income={incomeRing}
          highlight={highlight}
          onHover={setHovered}
          onTap={select}
          tooltip={tooltip}
          label={t("breakdown")}
          center={
            <output className="contents">
              <ChartCenter
                name={chosen?.label ?? centerTop}
                money={moneyFor(chosen?.yearly ?? breakdown.basis)}
                percent={chosen ? percent(chosen.share) : null}
                time={
                  chosen && !chosen.timeless
                    ? timeFor(chosen.share, chosen.cumulativeEnd)
                    : undefined
                }
                longest={longestTexts([{ entries, format: texts }])}
                wrap
              />
            </output>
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
              <SelectTrigger size="sm" aria-label={t("sortOrder")}>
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
                className="relative flex size-8 touch-target items-center justify-center rounded-lg border border-input bg-input/30 text-muted-foreground hover:bg-input/60 hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
              >
                <ImageDownIcon className="size-4" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-auto">
                {canShareImages() && (
                  <DropdownMenuItem onClick={() => void shareChart().catch(exportFailed)}>
                    {t("shareImage")}
                  </DropdownMenuItem>
                )}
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
            lit={highlight === INCOME_RING || income.some((s) => s.id === highlight)}
            onHover={(on) => setHovered(on ? INCOME_RING : null)}
            onTap={() => select(INCOME_RING)}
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
              accessibility={dragTexts}
              nameOf={nameOf}
              render={(c, handle) => childRow(c.id, INCOME_RING, handle)}
            />
          )}
        </div>

        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          modifiers={[restrictToVerticalAxis, restrictToParentElement]}
          onDragEnd={onGroupDragEnd}
          accessibility={dragTexts}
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
                  <SortableItem key={g.group} id={g.group} name={nameOf(g.group)}>
                    {(handle) => (
                      <>
                        <LegendRow
                          handle={handle}
                          lit={groupOfHighlight === g.group}
                          onHover={(on) => setHovered(on ? g.group : null)}
                          onTap={() => select(g.group)}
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
                          // Less than nothing in a deficit, as everywhere else.
                          money={moneyFor(g.group === "free" ? freeOf(breakdown) : g.yearly)}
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
                            accessibility={dragTexts}
                            nameOf={nameOf}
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

/** The rows of a group or of the income, which can be dragged if `sortable`. */
function ChildList<T extends { id: string }>({
  items,
  sortable,
  sensors,
  onDragEnd,
  accessibility,
  nameOf,
  render,
}: {
  items: readonly T[];
  sortable: boolean;
  sensors: ReturnType<typeof useSensors>;
  onDragEnd: (event: DragEndEvent) => void;
  accessibility: DragTexts;
  nameOf: (id: string) => string;
  render: (child: T, handle: ReactNode) => ReactNode;
}) {
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      modifiers={[restrictToVerticalAxis, restrictToParentElement]}
      onDragEnd={onDragEnd}
      accessibility={accessibility}
    >
      <SortableContext items={items.map((c) => c.id)} strategy={verticalListSortingStrategy}>
        <ul className="mt-0.5 mb-1.5 ml-2.5 flex flex-col gap-0.5 border-l border-border/70 pl-4">
          {items.map((c) =>
            sortable ? (
              <SortableItem key={c.id} id={c.id} name={nameOf(c.id)}>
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
  name,
  children,
}: {
  id: string;
  /** Of the entry, to tell the grips apart. */
  name: string;
  children: (handle: ReactNode) => ReactNode;
}) {
  const { t } = useI18n();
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
      aria-roledescription={undefined} // an English word otherwise
      aria-label={`${t("dragToReorder")}: ${name}`}
      title={t("dragToReorder")}
      className="absolute top-1.5 -left-4 flex h-5 w-4 cursor-grab touch-manipulation select-none items-center [-webkit-touch-callout:none] pointer-coarse:after:absolute pointer-coarse:after:-inset-y-3 pointer-coarse:after:-left-4 pointer-coarse:after:right-0 justify-center rounded text-muted-foreground opacity-0 transition-opacity group-hover/row:opacity-100 hover:text-foreground focus-visible:opacity-100 active:cursor-grabbing pointer-coarse:opacity-50"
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
  onTap,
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
  /** A finger tapped the row, but none of its buttons. */
  onTap: () => void;
  color: string;
  label: ReactNode;
  percent: string;
  money: string;
  /** Left out for income (see Entry.timeless). */
  time?: string;
  strong?: boolean;
}) {
  const touch = useRef(false);
  return (
    // The tap is a shortcut to what the row itself says, so keyboards miss nothing.
    // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions
    <div
      onPointerEnter={(e) => {
        if (e.pointerType !== "touch") onHover(true);
      }}
      onPointerDown={(e) => {
        touch.current = e.pointerType === "touch" || e.pointerType === "pen";
      }}
      onClick={(e) => {
        if (touch.current && !(e.target as Element).closest("button")) onTap();
      }}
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
          title={typeof label === "string" ? label : undefined}
          className={cn(
            "truncate max-sm:whitespace-normal max-sm:hyphens-auto max-sm:wrap-anywhere",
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
            "col-span-2 col-start-2 text-right font-mono text-xs whitespace-nowrap text-muted-foreground tabular-nums",
          )}
        >
          {time}
        </span>
      )}
    </div>
  );
}
