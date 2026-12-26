import { GlobeIcon, PlusIcon } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { typicalYearlySalary } from "@/domain/currency";
import { hasBonus, setTaxFigure } from "@/domain/compute";
import { createDemo, type DemoId } from "@/domain/demos";
import { LANGUAGES, newId, type AppState, type Earning, type RecurringItem } from "@/domain/model";
import { setDayCount, withWeeklyHours } from "@/domain/workweek";
import { useI18n } from "@/i18n/i18n";
import { LOCALES } from "@/i18n/messages";
import { formatMoney, formatNumber, moneyParts } from "@/lib/format";
import { useStore, type Placement } from "@/state/store";
import { NumberField } from "./NumberField";
import { PresetList, ReplaceDialog } from "./PresetDialog";
import { HouseholdBadge } from "./Household";
import { ACCENT, incomeColor } from "./Section";
import { SliderBox, niceCeil, niceStep } from "./SliderBox";
import { Sunburst } from "./Sunburst";
import { earningName } from "./earningLabels";
import { ChartCenter } from "./ChartCenter";
import { chartEntries, chartFormat, chartSlices, longestTexts } from "./chartData";

const STEPS = ["start", "work", "pay", "spending", "result"] as const;
type Step = (typeof STEPS)[number];

/** Starting blank, the guide asks for the usual big items. */
function withBigItems(s: AppState): AppState {
  const n = LOCALES[s.settings.language].samples;
  const item = (name: string): RecurringItem => ({
    id: newId(),
    name,
    amount: 0,
    frequency: "monthly",
  });
  return {
    ...s,
    expenses: {
      ...s.expenses,
      recurring: [item(n.rent), item(n.groceries), item(n.insurance)],
      savings: [item(n.emergency)],
    },
  };
}

/**
 * The gentle way in: choose an example, enter the most important figures with the same
 * boxes as on the page, and see the result. Everything applies immediately.
 */
export function GuideDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent sheet className="gap-5 sm:max-w-2xl sm:p-6 max-sm:grid-rows-[1fr] max-sm:pb-0">
        {/* Starts over each time it is opened. */}
        <Guide onDone={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function Guide({ onDone }: { onDone: () => void }) {
  const { preset, replace } = useStore();
  const pristine = preset !== null;
  const { t, language } = useI18n();
  const [index, setIndex] = useState(0);
  const step: Step = STEPS[index];
  const [choice, setChoice] = useState<DemoId | "own">(preset ?? "own");
  /** The preset in use, so that going back and forth does not reset the figures. */
  const [applied, setApplied] = useState({ choice, language });
  const [asking, setAsking] = useState(false);

  const heading = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // The next step starts at its top, also for screen readers.
    if (index === 0) return;
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView?.({ block: "nearest" });
  }, [index]);

  // Edited figures stay as long as their preset stays chosen. Untouched ones are renewed in
  // another language for the names in it, and if undoing has brought back another preset.
  const needsPreset =
    choice !== "own" &&
    (choice !== applied.choice ||
      (preset !== null && (preset !== choice || language !== applied.language)));

  function begin(place: Placement = "now") {
    if (needsPreset) {
      const demo = createDemo(choice, language);
      replace(choice === "blank" ? withBigItems(demo) : demo, { place, preset: choice });
    }
    setApplied({ choice, language });
    setAsking(false);
    setIndex(1);
  }

  function next() {
    if (step === "result") onDone();
    else if (step !== "start") setIndex(index + 1);
    else if (needsPreset && !pristine) setAsking(true);
    else begin();
  }

  const content: Record<Step, () => ReactNode> = {
    start: () => <StartStep choice={choice} onChoose={setChoice} pristine={pristine} />,
    work: () => <WorkStep />,
    pay: () => <PayStep />,
    spending: () => <SpendingStep />,
    result: () => <ResultStep />,
  };
  const texts: Record<Step, [title: string, text: string]> = {
    start: [t("guideTitle"), t("guideIntro")],
    work: [t("guideWork"), t("guideWorkText")],
    pay: [t("guidePay"), t("guidePayText")],
    spending: [t("guideSpending"), t("guideSpendingText")],
    result: [t("breakdown"), t("guideResultText")],
  };

  return (
    <div className="flex min-w-0 flex-col gap-5">
      <DialogHeader ref={heading} tabIndex={-1} className="pr-10 outline-none">
        {index > 0 && step !== "result" && (
          <p className="text-xs text-muted-foreground">
            {t("guideStep", { step: String(index), count: String(STEPS.length - 2) })}
          </p>
        )}
        <DialogTitle className="text-xl">{texts[step][0]}</DialogTitle>
        <DialogDescription>{texts[step][1]}</DialogDescription>
      </DialogHeader>

      {content[step]()}

      {/* Always in reach, however long the step is. */}
      <div className="sticky bottom-0 z-10 -mx-4 mt-auto flex items-center justify-between gap-2 border-t bg-popover/95 p-4 backdrop-blur max-sm:pb-[max(1rem,env(safe-area-inset-bottom))] sm:-bottom-6 sm:-mx-6 sm:-mb-6 sm:px-6">
        {index === 0 ? (
          <Button variant="ghost" onClick={onDone}>
            {t("guideSkip")}
          </Button>
        ) : (
          <Button variant="ghost" onClick={() => setIndex(index - 1)}>
            {t("backToInputs")}
          </Button>
        )}
        <Button onClick={next}>{t(step === "result" ? "guideFinish" : "guideNext")}</Button>
      </div>

      <ReplaceDialog
        preset={asking && choice !== "own" ? choice : null}
        // The next steps edit the current figures.
        sides={["now"]}
        onClose={() => setAsking(false)}
        onReplace={begin}
      />
    </div>
  );
}

function StartStep({
  choice,
  onChoose,
  pristine,
}: {
  choice: DemoId | "own";
  onChoose: (id: DemoId | "own") => void;
  pristine: boolean;
}) {
  const { state, preset, replace, update } = useStore();
  const { t } = useI18n();
  return (
    <>
      <Select
        items={Object.fromEntries(LANGUAGES.map((l) => [l, LOCALES[l].name]))}
        value={state.settings.language}
        onValueChange={(v) => {
          if (!v) return;
          // An untouched preset gets the names of its entries in the new language, too.
          if (preset) replace(createDemo(preset, v), { preset });
          else
            update((s) => {
              s.settings.language = v;
            });
        }}
      >
        <SelectTrigger aria-label={t("language")} className="self-start">
          <GlobeIcon aria-hidden />
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {LANGUAGES.map((lang) => (
            <SelectItem key={lang} value={lang} lang={lang}>
              {LOCALES[lang].name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <div className="flex flex-col gap-2">
        <h3 className="font-medium">{t("guideStartWith")}</h3>
        <PresetList brief own={!pristine} selected={choice} onSelect={onChoose} />
      </div>
    </>
  );
}

function EditHint() {
  const { t } = useI18n();
  return (
    <p className="text-center text-xs text-muted-foreground">
      <span className="pointer-coarse:hidden">{t("editHintShort")}</span>
      <span className="hidden pointer-coarse:inline">{t("editHintTouch")}</span>
    </p>
  );
}

function WorkStep() {
  const { state, time, update } = useStore();
  const { t, locale } = useI18n();
  const week = state.time.weekHours;
  const figure = (unit: string, decimals: number) => (v: number) => ({
    value: formatNumber(v, locale, decimals, true, 0),
    unit,
  });
  return (
    <div className="flex flex-col gap-3">
      <div className="grid gap-2 sm:grid-cols-3">
        <SliderBox
          label={t("daysPerWeek")}
          value={time.daysPerWeek}
          min={1}
          max={7}
          hardMax={7}
          step={1}
          accent={ACCENT.time}
          format={figure(t("unitDays"), 1)}
          onChange={(v) =>
            update((s) => {
              s.time.weekHours = setDayCount(week, v);
            })
          }
        />
        <SliderBox
          label={t("hoursPerDay")}
          value={time.hoursPerDay}
          max={12}
          hardMax={24}
          step={0.25}
          accent={ACCENT.time}
          format={figure(t("unitHours"), 2)}
          onChange={(v) =>
            update((s) => {
              s.time.weekHours = withWeeklyHours(week, v * time.daysPerWeek);
            })
          }
        />
        <SliderBox
          label={t("vacationDays")}
          value={time.vacationDays}
          max={40}
          hardMax={366}
          step={0.5}
          accent={ACCENT.time}
          format={figure(t("unitDays"), 1)}
          onChange={(v) =>
            update((s) => {
              s.time.vacationDays = v;
            })
          }
        />
      </div>
      <EditHint />
    </div>
  );
}

function PayStep() {
  const { state, breakdown, update } = useStore();
  const { t, locale } = useI18n();
  const { currency } = state.settings;
  // The main source; child benefit is calculated.
  const index = Math.max(
    0,
    state.earnings.findIndex((e) => e.type !== "childBenefit" && e.type !== "partnerJob"),
  );
  const partnerJob = state.earnings.find((e) => e.type === "partnerJob");
  const earning = state.earnings[index];
  const range = niceCeil(typicalYearlySalary(currency) * 3);
  const money = (v: number) => moneyParts(v, currency, locale, 0);
  const edit = (fn: (e: Earning, s: AppState) => void) =>
    update((s) => {
      fn(s.earnings[index], s);
    });
  const taxes = breakdown.groups.find((g) => g.group === "taxes")?.yearly ?? 0;
  return (
    <div className="flex flex-col gap-3">
      <div className="grid gap-2 sm:grid-cols-3">
        <SliderBox
          label={t("grossPerYear")}
          value={earning.yearlyGross}
          max={range}
          step={niceStep(range / 200)}
          accent={ACCENT.earnings}
          format={money}
          onChange={(v) => edit((e) => void (e.yearlyGross = v))}
        />
        {hasBonus(earning) && (
          <SliderBox
            label={t("bonus")}
            value={earning.bonus}
            max={niceCeil(range / 5)}
            step={niceStep(range / 1000)}
            accent={ACCENT.earnings}
            format={money}
            onChange={(v) => edit((e) => void (e.bonus = v))}
          />
        )}
        {partnerJob && partnerJob.id !== earning.id && (
          <SliderBox
            label={earningName(partnerJob, state, t)}
            hint={t("grossPerYear")}
            value={partnerJob.yearlyGross}
            max={range}
            step={niceStep(range / 200)}
            accent={incomeColor(state.earnings.indexOf(partnerJob))}
            format={money}
            onChange={(v) =>
              edit((_, s) => {
                const e = s.earnings.find((x) => x.id === partnerJob.id);
                if (e) e.yearlyGross = v;
              })
            }
          />
        )}
        {!state.taxAuto && earning.taxUnit === "percent" && (
          <SliderBox
            label={t("taxRate")}
            value={earning.taxRate}
            max={100}
            hardMax={100}
            step={0.5}
            accent={ACCENT.taxes}
            format={(v) => ({ value: formatNumber(v, locale, 1, true, 1), unit: "%" })}
            onChange={(v) =>
              edit((e, s) => {
                setTaxFigure(s, e, "percent", v);
              })
            }
          />
        )}
      </div>
      {state.taxAuto && (
        <p className="text-sm text-muted-foreground">
          {t("guideTaxAuto", { amount: formatMoney(taxes, currency, locale, 0) })}
        </p>
      )}
      <HouseholdBadge state={state} className="self-start" />
      <EditHint />
    </div>
  );
}

function SpendingStep() {
  const { state, update } = useStore();
  const { t } = useI18n();
  const list = (key: "recurring" | "savings") => {
    const items = state.expenses[key];
    const edit = (id: string, fn: (item: RecurringItem) => void) =>
      update((s) => {
        const item = s.expenses[key].find((e) => e.id === id);
        if (item) fn(item);
      });
    return (
      <section className="flex flex-col gap-2">
        <h3 className="flex items-center gap-2 font-medium">
          <span aria-hidden className="size-2 rounded-full" style={{ background: ACCENT[key] }} />
          {t(key)}
        </h3>
        <ul className="flex flex-col gap-2">
          {items.map((item) => (
            <li
              key={item.id}
              className="grid grid-cols-[minmax(0,1fr)_5.5rem_4.25rem] items-center gap-2"
            >
              <Input
                value={item.name}
                aria-label={t("name")}
                onChange={(e) => {
                  const name = e.target.value;
                  edit(item.id, (it) => void (it.name = name));
                }}
              />
              <NumberField
                aria-label={`${t("amount")}: ${item.name}`}
                value={item.amount}
                onCommit={(v) => edit(item.id, (it) => void (it.amount = v))}
              />
              <span className="text-xs wrap-anywhere text-muted-foreground">
                {t(item.frequency)}
              </span>
            </li>
          ))}
        </ul>
        <Button
          variant="outline"
          size="sm"
          className="self-start"
          aria-label={`${t("add")}: ${t(key)}`}
          onClick={() =>
            update((s) => {
              s.expenses[key].push({
                id: newId(),
                name: t("newItem"),
                amount: 0,
                frequency: "monthly",
              });
            })
          }
        >
          <PlusIcon /> {t("add")}
        </Button>
      </section>
    );
  };
  return (
    <div className="grid gap-5 sm:grid-cols-2">
      {list("recurring")}
      {list("savings")}
    </div>
  );
}

function ResultStep() {
  const { state, time, breakdown } = useStore();
  const i18n = useI18n();
  const { t } = i18n;
  const [hovered, setHovered] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const entries = chartEntries(state, breakdown, t);
  const format = chartFormat(state, time, i18n);
  const known = (id: string | null) => (id !== null && entries.has(id) ? id : null);
  const highlight = known(hovered) ?? known(selected);
  const chosen = highlight === null ? undefined : entries.get(highlight);
  return (
    <div className="grid items-center gap-5 sm:grid-cols-2">
      <HouseholdBadge state={state} className="sm:col-span-2" />
      <Sunburst
        {...chartSlices(breakdown, entries)}
        highlight={highlight}
        onHover={setHovered}
        onTap={(id) => setSelected((prev) => (prev === id ? null : id))}
        label={t("breakdown")}
        center={
          <ChartCenter
            name={chosen?.label ?? format.whole}
            money={format.money(chosen?.yearly ?? breakdown.basis)}
            percent={chosen ? format.percent(chosen.share) : null}
            longest={longestTexts([{ entries, format }])}
          />
        }
      />
      <ul className="flex flex-col gap-2 text-sm">
        {breakdown.groups
          .filter((g) => g.yearly > 0)
          .map((g) => {
            const e = entries.get(g.group);
            return (
              <li key={g.group} className="grid grid-cols-[auto_1fr_auto] items-baseline gap-x-2">
                <span
                  aria-hidden
                  className="size-2.5 rounded-full"
                  style={{ background: e?.color }}
                />
                <span className="font-medium">{e?.label}</span>
                <span className="font-mono tabular-nums">{format.money(g.yearly)}</span>
                <span className="col-start-2 text-xs text-muted-foreground">
                  {format.time(g.share, g.cumulativeEnd)}
                </span>
                <span className="text-right font-mono text-xs text-muted-foreground tabular-nums">
                  {format.percent(g.share)}
                </span>
              </li>
            );
          })}
      </ul>
    </div>
  );
}
