import {
  CheckIcon,
  CopyPlusIcon,
  PencilIcon,
  PlusIcon,
  Settings2Icon,
  Trash2Icon,
} from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import {
  PAY_PERIODS,
  assessedCount,
  childBenefit,
  earningGross,
  earningTaxes,
  germanAssessment,
  hasBonus,
  hasChildBenefit,
  addPartnerJob,
  changeEarningType,
  isHousehold,
  isPassive,
  isTaxFree,
  manualDeduction,
  payPer,
  personOf,
  germanShares,
  periodsPerYear,
  setTaxFigure,
  setTaxUnit,
  yearlyGrossFor,
  type PayPeriod,
} from "@/domain/compute";
import { duplicateEarning } from "@/domain/duplicate";
import {
  EARNING_TYPES,
  initialGermanTax,
  newEarning,
  type AppState,
  type Earning,
  type EarningType,
} from "@/domain/model";
import type { MessageKey } from "@/i18n/messages";
import { useI18n } from "@/i18n/i18n";
import {
  formatMoney,
  formatNumber,
  formatPercent,
  formatProduct,
  labelled,
  moneyParts,
} from "@/lib/format";
import { useStore } from "@/state/store";
import { typicalYearlySalary } from "@/domain/currency";
import { TAX_COMPONENTS, taxYearFor } from "@/domain/germanTax";
import {
  ACCENT,
  Section,
  SliderGrid,
  SummaryBadge,
  incomeColor,
  useSectionCollapse,
} from "../Section";
import { NumberField } from "../NumberField";
import { SliderBox, niceCeil, niceStep } from "../SliderBox";
import { HouseholdNote } from "../Household";
import { TaxDialog } from "../TaxDialog";
import { EARNING_TYPE_LABEL, earningName } from "../earningLabels";
import { TAX_COMPONENT_LABEL } from "../taxLabels";

const LABELS: Record<PayPeriod, MessageKey> = {
  year: "perYear",
  month: "perMonth",
  week: "perWeek",
  day: "perDay",
  hour: "perHour",
  minute: "perMinute",
  second: "perSecond",
};

const DECIMALS: Record<PayPeriod, number> = {
  year: 0,
  month: 0,
  week: 0,
  day: 0,
  hour: 2,
  minute: 2,
  second: 4,
};

/** Span of the yearly slider by type, as a multiple of a typical salary in the currency. */
const RANGE_FACTOR: Record<EarningType, number> = {
  job: 3,
  partnerJob: 3,
  minijob: 0.2,
  selfEmployed: 3,
  capital: 0.5,
  other: 1,
  taxFree: 0.5,
  childBenefit: 0.2,
};
/** The bonus slider spans ~40 % of a typical salary. */
const BONUS_FACTOR = 0.4;

/** Starts typing at once in a field that the user has just asked for. */
const focusField = (el: HTMLInputElement | null) => el?.focus();

/** All sources of income, each in its own group, and a button to add another one. */
export function EarningsSections() {
  const { state, update } = useStore();
  const { t } = useI18n();
  return (
    <div className="flex flex-col gap-8">
      <HouseholdNote />
      {state.earnings.map((e, i) => (
        <EarningsGroup key={e.id} earning={e} index={i} />
      ))}
      <DropdownMenu>
        <DropdownMenuTrigger
          data-add-earnings=""
          render={<Button variant="outline" size="sm" className="self-start" />}
        >
          <PlusIcon /> {t("addEarnings")}
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-auto">
          {EARNING_TYPES.filter((x) => x !== "childBenefit" || !hasChildBenefit(state)).map(
            (type) => (
              <DropdownMenuItem
                key={type}
                onClick={() =>
                  update((s) => {
                    if (type === "partnerJob" && !isHousehold(s)) addPartnerJob(s);
                    else s.earnings.push(newEarning(type));
                  })
                }
              >
                {t(EARNING_TYPE_LABEL[type])}
              </DropdownMenuItem>
            ),
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

function EarningsGroup({ earning: m, index }: { earning: Earning; index: number }) {
  const { state, time, update } = useStore();
  const { currency } = state.settings;
  const { t, locale } = useI18n();
  const collapse = useSectionCollapse(m.id);
  const accent = incomeColor(index);
  const name = earningName(m, state, t);
  const taxed = !isTaxFree(m);
  const benefit = m.type === "childBenefit" ? childBenefit(state) : null;
  const passive = isPassive(m);
  const typical = typicalYearlySalary(currency);
  const yearlyRange = niceCeil(typical * RANGE_FACTOR[m.type]);
  const bonusRange = niceCeil(typical * BONUS_FACTOR);
  const [taxDialogOpen, setTaxDialogOpen] = useState(false);
  const [removeOpen, setRemoveOpen] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const renameButton = useRef<HTMLButtonElement>(null);
  /** The name when the editing began, for Escape. */
  const nameBefore = useRef("");

  const edit = (fn: (e: Earning, s: AppState) => void) =>
    update((s) => {
      const e = s.earnings.find((x) => x.id === m.id);
      if (e) fn(e, s);
    });
  const rename = (next: string) => edit((e) => void (e.name = next));
  function remove() {
    update((s) => {
      if (s.earnings.length < 2) return; // at least one must stay
      s.earnings = s.earnings.filter((x) => x.id !== m.id);
      s.view.collapsed = s.view.collapsed.filter((x) => x !== m.id);
    });
    // This section and its popup are gone then, and the keyboard focus with them.
    setTimeout(() =>
      document.querySelector<HTMLElement>("[data-add-earnings]")?.focus({ preventScroll: true }),
    );
  }

  // Taxes are due on everything earned, whether or not the pay figures show the bonus.
  const basis = earningGross(m);
  const taxes = earningTaxes(state, time, m);
  const taxMax = Math.max(1, basis);
  const percentUnit = m.taxUnit === "percent";
  // Share of the gross; in manual % mode the slider shows the rate as entered.
  const taxShare = basis > 0 ? (taxes / basis) * 100 : 0;
  const taxPercent = percentUnit && !state.taxAuto ? m.taxRate : taxShare;
  const deducted = !state.taxAuto && percentUnit && manualDeduction(state, m) > 0;
  const german = state.taxAuto ? taxYearFor(state.settings.year) : null;
  // The hint shows the figure in the other unit, or where the automatic value comes from.
  const baseHint = german
    ? t(german.exact ? "taxGermanyHint" : "taxGermanyHintFallback", {
        year: String(german.year),
      })
    : percentUnit
      ? t(deducted ? "amountPerYearAfterDeductions" : "amountPerYear", {
          amount: formatMoney(taxes, currency, locale, 0),
        })
      : t("ofGross", { percent: formatPercent(taxShare / 100, locale) });
  // Where the deductions exceed the taxes, zero is a limit, not the result.
  const bears = state.taxAuto ? germanShares(state, time, personOf(m)).get(m.id) : undefined;
  const taxHint =
    bears && bears.passedOn >= 0.5
      ? t("taxZeroHint", { hint: baseHint })
      : bears && bears.received >= 0.5
        ? t("taxLoweredHint", { hint: baseHint })
        : baseHint;
  // The parts of the tax are known for a source assessed on its own; several are assessed jointly.
  const parts =
    state.taxAuto && m.type !== "minijob" && assessedCount(state, personOf(m)) === 1
      ? germanAssessment(state, time, personOf(m))
      : null;
  const taxInfo = parts && (
    <div className="flex flex-col gap-0.5">
      {TAX_COMPONENTS.filter((c) => parts.amounts[c] > 0).map((c) => (
        <div key={c} className="flex justify-between gap-4">
          <span>{t(TAX_COMPONENT_LABEL[c])}</span>
          <span className="font-mono tabular-nums">
            {formatMoney(parts.amounts[c], currency, locale, 0)}
          </span>
        </div>
      ))}
    </div>
  );
  const taxUnits = {
    label: t("taxUnit"),
    value: m.taxUnit,
    options: [
      { value: "percent", label: "%" },
      { value: "amount", label: moneyParts(0, currency, locale).unit ?? currency },
    ],
    onChange: (unit: string) =>
      update((s) => {
        if (unit !== "percent" && unit !== "amount") return;
        const e = s.earnings.find((x) => x.id === m.id);
        if (!e) return;
        setTaxUnit(s, e, unit);
      }),
  };

  const money = (decimals: number) => (v: number) => moneyParts(v, currency, locale, decimals);
  const variant = taxed
    ? [m.showNet ? t("netShort") : t("gross"), hasBonus(m) && m.withBonus ? t("inclBonus") : null]
        .filter(Boolean)
        .join(" · ")
    : "";
  const aroundTheClock = t("aroundTheClock", { days: String(time.daysInYear) });
  const typeItems = Object.fromEntries(EARNING_TYPES.map((x) => [x, t(EARNING_TYPE_LABEL[x])]));

  /** Children times the statutory rate per `period`; next to an own amount for comparison. */
  const benefitHint = (period: "year" | "month"): string | null => {
    if (!benefit) return null;
    const rate = benefit.rate * (period === "year" ? 12 : 1);
    const calculation = formatProduct(
      benefit.children,
      formatMoney(rate, "EUR", locale, 0),
      locale,
    );
    return m.calculated ? calculation : labelled(t("calculated"), calculation, locale);
  };

  const periods = benefit
    ? // By the minute or second it would only be fractions of a cent.
      PAY_PERIODS.filter((p) => p !== "minute" && p !== "second")
    : personOf(m) === "partner"
      ? // The work days and hours are those of the user.
        PAY_PERIODS.filter((p) => p === "year" || p === "month" || p === "week")
      : PAY_PERIODS;

  const payBoxes = (
    <>
      {periods.map((period) => {
        const n = periodsPerYear(period, time, passive);
        const value = payPer(period, state, time, m);
        const byTheClock = passive && ["day", "hour", "minute", "second"].includes(period);
        return (
          <SliderBox
            key={period}
            label={t(passive && period === "day" ? "perCalendarDay" : LABELS[period])}
            value={value}
            secondary={period !== "month" && period !== "hour"}
            max={n > 0 ? yearlyRange / n : 1}
            accent={accent}
            format={money(DECIMALS[period])}
            // All boxes show the same calculated amount, so each can unlink and link it.
            link={
              benefit
                ? {
                    linked: m.calculated,
                    onToggle: () => edit((e) => void (e.calculated = !m.calculated)),
                  }
                : undefined
            }
            hint={
              benefit && (period === "year" || period === "month")
                ? benefitHint(period)
                : Number.isFinite(value)
                  ? [variant, byTheClock ? aroundTheClock : ""].filter(Boolean).join(" · ")
                  : t("noWorkTime")
            }
            onChange={(v) => {
              const yearly = yearlyGrossFor(period, v, state, time, m);
              if (yearly !== undefined)
                edit((e) => {
                  e.yearlyGross = yearly;
                  e.calculated = false;
                });
            }}
          />
        );
      })}
    </>
  );
  const inputBoxes = taxed && (
    <>
      <SliderBox
        label={t(hasBonus(m) ? "baseSalary" : "grossPerYear")}
        value={m.yearlyGross}
        max={yearlyRange}
        step={niceStep(yearlyRange / 300)}
        accent={accent}
        format={money(0)}
        onChange={(v) => edit((e) => void (e.yearlyGross = v))}
      />
      {hasBonus(m) && (
        <SliderBox
          label={t("bonus")}
          value={m.bonus}
          max={bonusRange}
          step={niceStep(bonusRange / 200)}
          accent={accent}
          format={money(0)}
          onChange={(v) => edit((e) => void (e.bonus = v))}
        />
      )}
      <SliderBox
        label={t("taxRate")}
        value={percentUnit ? taxPercent : taxes}
        // Neutral bounds: 0–100 % or 0 up to the total earnings.
        max={percentUnit ? 100 : taxMax}
        hardMax={percentUnit ? 100 : taxMax}
        step={percentUnit ? 0.5 : niceStep(taxMax / 300)}
        accent={ACCENT.taxes}
        format={
          percentUnit
            ? (v) => ({ value: formatNumber(v, locale, 1, true, 1), unit: "%" })
            : money(0)
        }
        units={taxUnits}
        hint={taxHint}
        info={taxInfo || undefined}
        action={{
          label: t("taxSettings"),
          icon: <Settings2Icon />,
          onClick: () => setTaxDialogOpen(true),
        }}
        // Moving the slider sets a manual figure (and leaves the automatic calculation for all earnings).
        onChange={(v) =>
          edit((e, s) => {
            setTaxFigure(s, e, percentUnit ? "percent" : "amount", v);
          })
        }
      />
    </>
  );

  return (
    <Section
      title={name}
      titleInput={
        renaming && (
          <Input
            ref={focusField}
            value={m.name}
            placeholder={name}
            aria-label={t("name")}
            onFocus={(ev) => ev.target.select()}
            onChange={(ev) => rename(ev.target.value)}
            onKeyDown={(ev) => {
              if (ev.key !== "Enter" && ev.key !== "Escape") return;
              // Otherwise the same key press would click the button that gets the focus.
              ev.preventDefault();
              if (ev.key === "Escape") rename(nameBefore.current);
              // Leaving the field ends the editing.
              renameButton.current?.focus();
            }}
            onBlur={() => setRenaming(false)}
            className="w-56 min-w-0 max-sm:w-36"
          />
        )
      }
      titleAction={
        <>
          {/* The same button starts and ends the editing, so it can keep the focus. */}
          <Button
            ref={renameButton}
            variant="ghost"
            size="icon-sm"
            aria-label={renaming ? t("done") : `${t("editName")}: ${name}`}
            title={t(renaming ? "done" : "editName")}
            // Keep the focus in the field: its blur would end the editing before the click.
            onPointerDown={(ev) => renaming && ev.preventDefault()}
            onMouseDown={(ev) => renaming && ev.preventDefault()}
            onClick={() => {
              nameBefore.current = m.name;
              setRenaming(!renaming);
            }}
            className="text-muted-foreground"
          >
            {renaming ? <CheckIcon /> : <PencilIcon />}
          </Button>
          {m.type !== "childBenefit" && !renaming && (
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`${t("duplicate")}: ${name}`}
              title={t("duplicate")}
              onClick={() => update((s) => duplicateEarning(s, m.id))}
              className="text-muted-foreground pointer-coarse:ml-2"
            >
              <CopyPlusIcon />
            </Button>
          )}
        </>
      }
      accent={accent}
      collapse={{
        ...collapse,
        summary: (
          <>
            <SummaryBadge label={variant.charAt(0).toUpperCase() + variant.slice(1)}>
              {t("amountPerYear", {
                amount: formatMoney(payPer("year", state, time, m), currency, locale, 0),
              })}
            </SummaryBadge>
            {taxed && (
              <SummaryBadge label={t("taxes")} accent={ACCENT.taxes}>
                {t("amountPerYear", { amount: formatMoney(taxes, currency, locale, 0) })}
              </SummaryBadge>
            )}
          </>
        ),
      }}
      actions={
        <div className="ml-auto flex min-w-0 items-center gap-2 text-sm text-muted-foreground">
          {t("type")}
          <Select
            items={typeItems}
            value={m.type}
            onValueChange={(v) => {
              if (v && v !== m.type) edit((e, s) => changeEarningType(s, e, v));
            }}
          >
            <SelectTrigger className="min-w-0 text-foreground" aria-label={t("earningType")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {EARNING_TYPES.filter(
                (x) => x !== "childBenefit" || x === m.type || !hasChildBenefit(state),
              ).map((x) => (
                <SelectItem key={x} value={x}>
                  {typeItems[x]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {state.earnings.length > 1 && (
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`${t("removeEarnings")}: ${name}`}
              title={t("removeEarnings")}
              // Nothing to lose yet: no need to ask.
              onClick={() => (basis > 0 ? setRemoveOpen(true) : remove())}
              className="text-muted-foreground hover:text-destructive"
            >
              <Trash2Icon />
            </Button>
          )}
        </div>
      }
    >
      {taxed && (
        <div className="flex flex-wrap items-center gap-5 text-sm">
          {hasBonus(m) && (
            <Label className="flex items-center gap-2">
              <Switch
                checked={m.withBonus}
                onCheckedChange={(checked: boolean) => edit((e) => void (e.withBonus = checked))}
              />
              {t("withBonus")}
            </Label>
          )}
          <Label className="flex items-center gap-2">
            <Switch
              checked={m.showNet}
              onCheckedChange={(checked: boolean) => edit((e) => void (e.showNet = checked))}
            />
            {t("net")}
          </Label>
        </div>
      )}

      {benefit && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
          <span className="font-medium">{t("children")}</span>
          <NumberField
            aria-label={t("children")}
            value={benefit.children}
            max={20}
            decimals={0}
            onCommit={(v) =>
              update((s) => {
                // The same figure as in the personal data of the tax calculation.
                const g = (s.germanTax ??= initialGermanTax(s));
                g.children = Math.round(v);
                if (g.children > 0) g.hasChildren = true;
              })
            }
            className="w-20"
          />
          <span className="min-w-56 flex-1 text-xs text-muted-foreground">
            {t("childBenefitNote")}
          </span>
        </div>
      )}

      {hasBonus(m) ? (
        <>
          <SliderGrid more>{payBoxes}</SliderGrid>
          <SliderGrid>{inputBoxes}</SliderGrid>
        </>
      ) : (
        // Few boxes: one grid without a half-empty row in between.
        <SliderGrid more>
          {payBoxes}
          {inputBoxes}
        </SliderGrid>
      )}
      {taxed && (
        <TaxDialog
          earning={m}
          open={taxDialogOpen}
          onOpenChange={setTaxDialogOpen}
          accent={ACCENT.taxes}
        />
      )}

      <Dialog open={removeOpen} onOpenChange={setRemoveOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("removeEarningsTitle", { name })}</DialogTitle>
            <DialogDescription>{t("removeEarningsConfirm")}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>{t("cancel")}</DialogClose>
            <Button variant="destructive" onClick={remove}>
              {t("remove")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Section>
  );
}
