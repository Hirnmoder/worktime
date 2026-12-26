import { Settings2Icon } from "lucide-react";
import { useState } from "react";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { Linkable } from "@/domain/compute";
import { GERMAN_STATES, REGIONS, isRegionId } from "@/domain/holidays";
import type { OverrideKey } from "@/domain/model";
import { useI18n } from "@/i18n/i18n";
import { WEEK_ORDER, isStandardWeek, setDayCount, withWeeklyHours } from "@/domain/workweek";
import { formatNumber, formatWeekday, labelled } from "@/lib/format";
import { useStore } from "@/state/store";
import { ACCENT, Section, SliderGrid, SummaryBadge, useSectionCollapse } from "../Section";
import { SliderBox } from "../SliderBox";
import { RegionMismatchAlert } from "../RegionMismatchAlert";
import { WorkWeekDialog } from "../WorkWeekDialog";

export function TimeSection() {
  const { state, time, update } = useStore();
  const { t, locale, regionName, holidayName } = useI18n();
  const collapse = useSectionCollapse("time");
  const accent = ACCENT.time;
  const region = state.time.region;
  const week = state.time.weekHours;
  const standard = isStandardWeek(week);
  const [weekOpen, setWeekOpen] = useState(false);
  const setWeek = (next: (number | null)[]) =>
    update((s) => {
      s.time.weekHours = next;
    });
  const pattern = WEEK_ORDER.filter((wd) => week[wd] !== null)
    .map((wd) =>
      new Date(Date.UTC(2024, 0, 7 + wd)).toLocaleDateString(locale, {
        weekday: "short",
        timeZone: "UTC",
      }),
    )
    .join(" ");

  const hours = (v: number) => ({
    value: formatNumber(v, locale, 2, true, 0),
    unit: t("unitHours"),
  });
  const days = (v: number) => ({ value: formatNumber(v, locale, 1, true, 0), unit: t("unitDays") });

  /** Props for a calculated value that can be unlinked and overridden. */
  const overridable = (key: OverrideKey, figure: Linkable) => ({
    value: figure.value,
    onChange: (v: number) =>
      update((s) => {
        s.time.overrides[key] = v;
      }),
    link: {
      linked: figure.linked,
      onToggle: () =>
        update((s) => {
          s.time.overrides[key] = figure.linked ? figure.value : null;
        }),
    },
    hint: figure.linked
      ? t("calculated")
      : labelled(t("calculated"), formatNumber(figure.computed, locale, 1, true, 0), locale),
  });

  const regionItems = Object.fromEntries(
    REGIONS.map((r) => [r, r === "OTHER" ? t("regionOther") : regionName(r)]),
  );

  const holidayList =
    time.holidays.length > 0 ? (
      <ul className="flex flex-col gap-0.5">
        {time.holidays.map((h) => (
          <li
            key={h.date.toISOString()}
            className={
              h.onWorkday
                ? "flex justify-between gap-4"
                : "flex justify-between gap-4 line-through opacity-45"
            }
          >
            <span>{holidayName(h.key)}</span>
            <span className="tabular-nums opacity-70">{formatWeekday(h.date, locale)}</span>
          </li>
        ))}
        {time.holidays.some((h) => !h.onWorkday) && (
          <li className="mt-1 border-t pt-1 opacity-70">{t("holidayLegend")}</li>
        )}
      </ul>
    ) : (
      t("noHolidays")
    );

  return (
    <Section
      title={t("time")}
      accent={accent}
      collapse={{
        ...collapse,
        summary: (
          <>
            <SummaryBadge>
              {t("hoursPerDayBadge", { hours: formatNumber(time.hoursPerDay, locale, 2, true, 0) })}
            </SummaryBadge>
            <SummaryBadge>
              {t("workDaysBadge", {
                days: formatNumber(time.workDaysPerYear.value, locale, 1, true, 0),
              })}
            </SummaryBadge>
          </>
        ),
      }}
      actions={
        <div className="flex min-w-0 items-center gap-2 text-sm text-muted-foreground">
          {t("region")}
          <Select
            items={regionItems}
            value={region}
            onValueChange={(v) => {
              if (typeof v === "string" && isRegionId(v))
                update((s) => {
                  s.time.region = v;
                  s.time.overrides.publicHolidays = null;
                });
            }}
          >
            <SelectTrigger aria-label={t("region")} className="min-w-0 text-foreground sm:min-w-56">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectLabel>{t("germany")}</SelectLabel>
                {GERMAN_STATES.map((st) => (
                  <SelectItem key={st} value={`DE-${st}`}>
                    {regionName(`DE-${st}`)}
                  </SelectItem>
                ))}
              </SelectGroup>
              <SelectSeparator />
              {(["AT", "CH", "US", "OTHER"] as const).map((r) => (
                <SelectItem key={r} value={r}>
                  {regionItems[r]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      }
    >
      <RegionMismatchAlert fix="region" />
      <SliderGrid more>
        <SliderBox
          label={t("hoursPerDay")}
          value={time.hoursPerDay}
          max={12}
          hardMax={24}
          step={0.25}
          accent={accent}
          format={hours}
          hint={standard ? undefined : t("average")}
          onChange={(v) => setWeek(withWeeklyHours(week, v * time.daysPerWeek))}
        />
        <SliderBox
          label={t("daysPerWeek")}
          value={time.daysPerWeek}
          min={1}
          max={7}
          hardMax={7}
          step={1}
          accent={accent}
          format={days}
          hint={standard ? undefined : pattern}
          action={{
            label: t("workWeekEdit"),
            icon: <Settings2Icon />,
            onClick: () => setWeekOpen(true),
          }}
          onChange={(v) => setWeek(setDayCount(week, v))}
        />
        <SliderBox
          label={t("hoursPerWeek")}
          secondary
          value={time.hoursPerWeek}
          max={60}
          hardMax={168}
          step={0.5}
          accent={accent}
          format={hours}
          onChange={(v) => setWeek(withWeeklyHours(week, v))}
        />
        <SliderBox
          label={t("vacationDays")}
          value={time.vacationDays}
          max={40}
          hardMax={366}
          step={0.5}
          accent={accent}
          format={days}
          onChange={(v) =>
            update((s) => {
              s.time.vacationDays = v;
            })
          }
        />
        {region === "OTHER" ? (
          <SliderBox
            label={t("publicHolidays")}
            value={state.time.manualHolidays}
            max={20}
            hardMax={366}
            step={1}
            accent={accent}
            format={days}
            onChange={(v) =>
              update((s) => {
                s.time.manualHolidays = v;
              })
            }
          />
        ) : (
          <SliderBox
            label={t("publicHolidays")}
            max={20}
            hardMax={366}
            step={1}
            accent={accent}
            format={days}
            info={holidayList}
            {...overridable("publicHolidays", time.publicHolidays)}
            hint={
              time.publicHolidays.linked
                ? `${t("onWorkdays")} · ${regionName(region)}`
                : overridable("publicHolidays", time.publicHolidays).hint
            }
          />
        )}
        <SliderBox
          label={t("weekendDays")}
          secondary={time.weekendDays.linked}
          max={160}
          hardMax={time.daysInYear}
          step={1}
          accent={accent}
          format={days}
          {...overridable("weekendDays", time.weekendDays)}
        />
        <SliderBox
          label={t("workDaysPerYear")}
          max={300}
          hardMax={time.daysInYear}
          step={1}
          accent={accent}
          format={days}
          {...overridable("workDaysPerYear", time.workDaysPerYear)}
        />
        <SliderBox
          label={t("workHoursPerYear")}
          secondary
          value={time.workHoursPerYear}
          max={2500}
          hardMax={8784}
          step={10}
          accent={accent}
          format={(v) => ({ value: formatNumber(v, locale, 0), unit: t("unitHours") })}
          onChange={(v) => {
            // Scale the week so the year adds up to v hours.
            if (time.workHoursPerYear > 0) {
              setWeek(withWeeklyHours(week, (time.hoursPerWeek * v) / time.workHoursPerYear));
            } else if (time.workDaysPerYear.value > 0) {
              setWeek(withWeeklyHours(week, (v / time.workDaysPerYear.value) * time.daysPerWeek));
            }
          }}
        />
      </SliderGrid>
      <WorkWeekDialog
        open={weekOpen}
        onOpenChange={setWeekOpen}
        week={week}
        onChange={setWeek}
        accent={accent}
      />
    </Section>
  );
}
