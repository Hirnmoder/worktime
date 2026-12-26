import { dateAtYearFraction } from "@/domain/calendar";
import { isHousehold, periodsPerYear, type Breakdown, type TimeFigures } from "@/domain/compute";
import type { AppState, SliceGroup, Timeframe } from "@/domain/model";
import type { I18n } from "@/i18n/i18n";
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
import { ACCENT, CHART_COLOR, childShade, incomeColor } from "./Section";
import { INCOME_RING, type SunburstChild, type SunburstGroup } from "./Sunburst";
import { earningName } from "./earningLabels";
import { TAX_COMPONENT_LABEL } from "./taxLabels";

export const GROUP_LABEL: Record<SliceGroup, MessageKey> = {
  taxes: "taxes",
  recurring: "recurring",
  oneOff: "oneOff",
  deductible: "deductible",
  savings: "savings",
  free: "free",
};

export const TIMEFRAME_LABEL: Record<Timeframe, MessageKey> = {
  day: "day",
  week: "week",
  month: "month",
  year: "year",
};

/** What the chart, its list and its tooltip say about one slice. */
export interface Entry {
  label: string;
  share: number;
  yearly: number;
  cumulativeEnd: number;
  color: string;
  /** Income is earned all along, not in a slice of the time like expenses. */
  timeless?: boolean;
}

/** All entries by group, child or earnings id. */
export function chartEntries(
  state: AppState,
  breakdown: Breakdown,
  t: I18n["t"],
): Map<string, Entry> {
  const entries = new Map<string, Entry>();
  const { income } = breakdown;
  const nameOf = (id: string) => {
    const e = state.earnings.find((x) => x.id === id);
    return e ? earningName(e, state, t) : "";
  };
  entries.set(INCOME_RING, {
    // A single source stands for all of them, so it lends its name.
    label:
      income.length === 1
        ? nameOf(income[0].id)
        : t(isHousehold(state) ? "householdIncome" : "earnings"),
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
  return entries;
}

/** The slices to draw. */
export function chartSlices(
  { groups, income }: Breakdown,
  entries: ReadonlyMap<string, Entry>,
): { groups: SunburstGroup[]; income: SunburstChild[] } {
  const color = (id: string) => entries.get(id)?.color ?? "transparent";
  // Shares are normalised so a deficit cannot overflow the circle.
  const total = Math.max(
    1,
    groups.reduce((sum, g) => sum + g.share, 0),
  );
  return {
    groups: groups
      .filter((g) => g.yearly > 0)
      .map((g) => ({
        id: g.group,
        share: g.share / total,
        color: color(g.group),
        children: g.children
          .filter((c) => c.yearly > 0)
          .map((c) => ({ id: c.id, share: c.share / total, color: color(c.id) })),
      })),
    // Expenses beyond the income leave a gap in the ring.
    income: income
      .filter((s) => s.yearly > 0)
      .map((s) => ({ id: s.id, share: s.share / total, color: color(s.id) })),
  };
}

/** "+€300" or "−€300"; null if there is no difference that shows. */
export function formatDifference(
  v: number,
  currency: string,
  locale: string,
  decimals = moneyDecimals(v),
): string | null {
  // From half a unit of the last decimal shown, and never less than half a cent.
  if (!(Math.abs(v) >= 0.5 / 10 ** Math.min(2, decimals))) return null;
  const text = formatMoney(v, currency, locale, decimals);
  return v > 0 ? `+${text}` : text;
}

/** What is left, or minus what is missing. */
export const freeOf = ({ groups, deficit }: Breakdown): number =>
  deficit > 0 ? -deficit : (groups.find((g) => g.group === "free")?.yearly ?? 0);

/** Texts for amounts and shares in the selected timeframe. */
export function chartFormat(state: AppState, time: TimeFigures, { t, locale }: I18n) {
  const { timeframe } = state.view;
  const { currency, year } = state.settings;
  const units = { hours: t("unitHours"), minutes: t("unitMinutes"), seconds: t("unitSeconds") };
  const periods = periodsPerYear(timeframe, time);
  const daysText = (days: number) =>
    `${formatNumber(days, locale, 1, true, 1)}${NBSP}${t("unitDays")}`;

  return {
    percent: (share: number) => formatPercent(share, locale),
    money: (yearly: number) => {
      if (periods <= 0) return "—";
      const v = yearly / periods;
      return formatMoney(v, currency, locale, moneyDecimals(v));
    },
    /** An amount per year in the selected timeframe. */
    perTimeframe: (yearly: number) => (periods > 0 ? yearly / periods : Number.NaN),
    /** Time figure for a share of the salary. */
    time: (share: number, cumulativeEnd: number): string => {
      switch (timeframe) {
        case "day":
          return formatDuration(share * time.hoursPerDay, units, locale);
        case "week":
          return formatDuration(share * time.hoursPerWeek, units, locale);
        case "month": {
          // Below one work day, hours and minutes say more than "0.1 days".
          const days = (share * time.workDaysPerYear.value) / 12;
          return days >= 1
            ? daysText(days)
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
    },
    /** The time that the full circle stands for. */
    whole:
      timeframe === "day"
        ? formatDuration(time.hoursPerDay, units, locale)
        : timeframe === "week"
          ? formatDuration(time.hoursPerWeek, units, locale)
          : timeframe === "month"
            ? daysText(time.workDaysPerYear.value / 12)
            : String(year),
  };
}

/** Width of a figure in the monospaced font, in em. */
export const GLYPH = 0.63;

/** Lengths of the longest texts that the middle of the charts can show. */
export function longestTexts(
  sides: readonly {
    entries: ReadonlyMap<string, Entry>;
    format: ReturnType<typeof chartFormat>;
  }[],
): { name: number; money: number; time: number } {
  const longest = { name: 0, money: 0, time: 0 };
  for (const { entries, format } of sides) {
    longest.name = Math.max(longest.name, format.whole.length);
    for (const e of entries.values()) {
      longest.name = Math.max(longest.name, e.label.replaceAll("\u00ad", "").length);
      longest.money = Math.max(longest.money, format.money(e.yearly).length);
      if (!e.timeless)
        longest.time = Math.max(longest.time, format.time(e.share, e.cumulativeEnd).length);
    }
  }
  return longest;
}
