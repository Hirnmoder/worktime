import { CheckIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import type { Weekday } from "@/domain/calendar";
import {
  WEEK_ORDER,
  averageDayHours,
  hoursOn,
  standardWeek,
  weeklyHours,
  workdaysOf,
  type WeekHours,
} from "@/domain/workweek";
import { useI18n } from "@/i18n/i18n";
import type { MessageKey } from "@/i18n/messages";
import { formatNumber, labelled, withUnit } from "@/lib/format";
import { cn } from "@/lib/utils";
import { NumberField } from "./NumberField";

const PRESETS: { key: MessageKey; week: (number | null)[] }[] = [
  { key: "presetFive", week: standardWeek(5, 8) },
  { key: "presetFour", week: standardWeek(4, 8) },
  { key: "presetFourTen", week: standardWeek(4, 10) },
  { key: "presetShortFriday", week: [null, 8.5, 8.5, 8.5, 8.5, 6, null] },
];

/** Localised short weekday name (Jan 7, 2024 was a Sunday). */
function weekdayName(wd: Weekday, locale: string): string {
  return new Date(Date.UTC(2024, 0, 7 + wd)).toLocaleDateString(locale, {
    weekday: "short",
    timeZone: "UTC",
  });
}

export function WorkWeekDialog({
  open,
  onOpenChange,
  week,
  onChange,
  accent,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  week: WeekHours;
  onChange: (week: (number | null)[]) => void;
  accent: string;
}) {
  const { t, locale } = useI18n();
  const workdays = workdaysOf(week);
  const hoursUnit = t("unitHours");

  const setDay = (wd: Weekday, hours: number | null) => {
    const next = [...week];
    next[wd] = hours;
    onChange(next);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        sheet
        closeIcon={<CheckIcon />}
        closeLabel={t("done")}
        className="sm:max-w-2xl"
        style={{ "--accent": accent } as React.CSSProperties}
      >
        <DialogHeader>
          <DialogTitle>{t("workWeek")}</DialogTitle>
          <DialogDescription>{t("workWeekDescription")}</DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-4 gap-2 sm:grid-cols-7">
          {WEEK_ORDER.map((wd) => {
            const on = week[wd] !== null;
            const name = weekdayName(wd, locale);
            return (
              <div
                key={wd}
                className={cn(
                  "flex flex-col items-center gap-2 rounded-xl border p-2 transition-colors pointer-coarse:gap-3",
                  on
                    ? "border-[color-mix(in_oklch,var(--accent)_45%,transparent)] bg-[color-mix(in_oklch,var(--accent)_10%,transparent)]"
                    : "bg-muted/30",
                )}
              >
                <span className="text-xs font-medium tracking-wide uppercase">{name}</span>
                <Switch
                  aria-label={name}
                  checked={on}
                  // The last remaining work day cannot be switched off.
                  disabled={on && workdays.size === 1}
                  onCheckedChange={(checked: boolean) =>
                    setDay(wd, checked ? Math.round((averageDayHours(week) || 8) * 4) / 4 : null)
                  }
                />
                {on ? (
                  <NumberField
                    aria-label={`${name} ${hoursUnit}`}
                    value={hoursOn(week, wd)}
                    max={24}
                    decimals={2}
                    onCommit={(v) => setDay(wd, Math.min(24, v))}
                    className="w-full px-1 text-center"
                  />
                ) : (
                  <span className="flex h-8 items-center text-xs pointer-coarse:h-10 text-muted-foreground">
                    {t("dayOff")}
                  </span>
                )}
              </div>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
          <div className="flex flex-wrap gap-1.5">
            {PRESETS.map((p) => (
              <Button key={p.key} variant="outline" size="sm" onClick={() => onChange(p.week)}>
                {t(p.key)}
              </Button>
            ))}
          </div>
          <span className="text-muted-foreground">
            {labelled(t("perWeekTotal"), "", locale)}
            <span className="font-mono font-semibold whitespace-nowrap text-foreground tabular-nums">
              {withUnit(formatNumber(weeklyHours(week), locale, 2, true, 0), hoursUnit, locale)}
            </span>
          </span>
        </div>
      </DialogContent>
    </Dialog>
  );
}
