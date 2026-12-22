import { Settings2Icon } from "lucide-react";
import { useState } from "react";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  PAY_PERIODS,
  payPer,
  germanTaxFor,
  periodsPerYear,
  rateForTaxes,
  yearlyDeductible,
  yearlyGrossFor,
  yearlyEarnings,
  yearlyTaxes,
  type PayPeriod,
} from "@/domain/compute";
import type { MessageKey } from "@/i18n/messages";
import { useI18n } from "@/i18n/i18n";
import { formatMoney, formatNumber, moneyParts } from "@/lib/format";
import { useStore } from "@/state/store";
import { typicalYearlySalary } from "@/domain/currency";
import { TAX_COMPONENTS } from "@/domain/germanTax";
import { ACCENT, Section, SliderGrid, SummaryBadge, useSectionCollapse } from "../Section";
import { SliderBox, niceCeil, niceStep } from "../SliderBox";
import { TaxDialog } from "../TaxDialog";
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

/** The yearly slider spans ~3 × a typical salary in the selected currency. */
const RANGE_FACTOR = 3;
/** The bonus slider spans ~40 % of a typical salary. */
const BONUS_FACTOR = 0.4;

export function EarningsSection() {
  const { state, time, update } = useStore();
  const { currency } = state.settings;
  const { t, locale } = useI18n();
  const collapse = useSectionCollapse("earnings");
  const accent = ACCENT.earnings;
  const typical = typicalYearlySalary(currency);
  const yearlyRange = niceCeil(typical * RANGE_FACTOR);
  const bonusRange = niceCeil(typical * BONUS_FACTOR);
  const m = state.money;
  const [taxDialogOpen, setTaxDialogOpen] = useState(false);

  // Taxes are due on everything earned, whether or not the pay figures show the bonus.
  const basis = yearlyEarnings(state);
  const taxes = yearlyTaxes(state, time, basis);
  const taxMax = Math.max(1, basis);
  const percentUnit = m.taxUnit === "percent";
  // Share of the gross; in manual % mode the slider shows the rate as entered.
  const taxShare = basis > 0 ? (taxes / basis) * 100 : 0;
  const taxPercent = percentUnit && !m.taxAuto ? m.taxRate : taxShare;
  const deducted = !m.taxAuto && percentUnit && yearlyDeductible(state) > 0;
  const german = m.taxAuto ? germanTaxFor(state, time, basis) : null;
  // The hint shows the figure in the other unit, or where the automatic value comes from.
  const taxHint = german
    ? t(german.exactYear ? "taxGermanyHint" : "taxGermanyHintFallback", {
        year: String(german.paramsYear),
      })
    : percentUnit
      ? t(deducted ? "amountPerYearAfterDeductions" : "amountPerYear", {
          amount: formatMoney(taxes, currency, locale, 0),
        })
      : t("ofGross", { percent: formatNumber(taxShare, locale, 1, true, 1) + "\u00a0%" });
  const taxInfo = german && (
    <div className="flex min-w-56 flex-col gap-0.5">
      {TAX_COMPONENTS.filter((c) => german.amounts[c] > 0).map((c) => (
        <div key={c} className="flex justify-between gap-4">
          <span>{t(TAX_COMPONENT_LABEL[c])}</span>
          <span className="font-mono tabular-nums">
            {formatMoney(german.amounts[c], currency, locale, 0)}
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
        s.money.taxUnit = unit;
        // Keep today's figure when switching, so only the unit changes.
        if (unit === "amount") s.money.taxAmount = taxes;
        else s.money.taxRate = rateForTaxes(state, taxes, basis);
      }),
  };

  const money = (decimals: number) => (v: number) => moneyParts(v, currency, locale, decimals);
  const variant = [m.showNet ? t("netShort") : t("gross"), m.withBonus ? t("inclBonus") : null]
    .filter(Boolean)
    .join(" · ");

  return (
    <Section
      title={t("earnings")}
      accent={accent}
      collapse={{
        ...collapse,
        summary: (
          <>
            <SummaryBadge label={variant.charAt(0).toUpperCase() + variant.slice(1)}>
              {t("amountPerYear", {
                amount: formatMoney(payPer("year", state, time), currency, locale, 0),
              })}
            </SummaryBadge>
            <SummaryBadge label={t("taxes")} accent={ACCENT.taxes}>
              {t("amountPerYear", { amount: formatMoney(taxes, currency, locale, 0) })}
            </SummaryBadge>
          </>
        ),
      }}
      actions={
        <div className="flex flex-wrap items-center gap-5 text-sm">
          <Label className="flex items-center gap-2">
            <Switch
              checked={m.withBonus}
              onCheckedChange={(checked: boolean) =>
                update((s) => {
                  s.money.withBonus = checked;
                })
              }
            />
            {t("withBonus")}
          </Label>
          <Label className="flex items-center gap-2">
            <Switch
              checked={m.showNet}
              onCheckedChange={(checked: boolean) =>
                update((s) => {
                  s.money.showNet = checked;
                })
              }
            />
            {t("net")}
          </Label>
        </div>
      }
    >
      <SliderGrid>
        {PAY_PERIODS.map((period) => {
          const n = periodsPerYear(period, time);
          const value = payPer(period, state, time);
          return (
            <SliderBox
              key={period}
              label={t(LABELS[period])}
              value={value}
              max={n > 0 ? yearlyRange / n : 1}
              accent={accent}
              format={money(DECIMALS[period])}
              hint={Number.isFinite(value) ? variant : t("noWorkTime")}
              onChange={(v) => {
                const yearly = yearlyGrossFor(period, v, state, time);
                if (yearly !== undefined)
                  update((s) => {
                    s.money.yearlyGross = yearly;
                  });
              }}
            />
          );
        })}
      </SliderGrid>

      <SliderGrid>
        <SliderBox
          label={t("baseSalary")}
          value={m.yearlyGross}
          max={yearlyRange}
          step={niceStep(yearlyRange / 300)}
          accent={accent}
          format={money(0)}
          onChange={(v) =>
            update((s) => {
              s.money.yearlyGross = v;
            })
          }
        />
        <SliderBox
          label={t("bonus")}
          value={m.bonus}
          max={bonusRange}
          step={niceStep(bonusRange / 200)}
          accent={accent}
          format={money(0)}
          onChange={(v) =>
            update((s) => {
              s.money.bonus = v;
            })
          }
        />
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
          // Moving the slider sets a manual figure (and leaves the automatic calculation).
          onChange={(v) =>
            update((s) => {
              s.money.taxAuto = false;
              if (percentUnit) s.money.taxRate = v;
              else s.money.taxAmount = v;
            })
          }
        />
      </SliderGrid>
      <TaxDialog open={taxDialogOpen} onOpenChange={setTaxDialogOpen} accent={ACCENT.taxes} />
    </Section>
  );
}
