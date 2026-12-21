import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  PAY_PERIODS,
  payPer,
  periodsPerYear,
  yearlyGrossFor,
  type PayPeriod,
} from "@/domain/compute";
import type { MessageKey } from "@/i18n/messages";
import { useI18n } from "@/i18n/i18n";
import { formatNumber, moneyParts } from "@/lib/format";
import { useStore } from "@/state/store";
import { typicalYearlySalary } from "@/domain/currency";
import { ACCENT, Section, SliderGrid } from "../Section";
import { SliderBox, niceCeil, niceStep } from "../SliderBox";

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
  const accent = ACCENT.earnings;
  const typical = typicalYearlySalary(currency);
  const yearlyRange = niceCeil(typical * RANGE_FACTOR);
  const bonusRange = niceCeil(typical * BONUS_FACTOR);
  const m = state.money;

  const money = (decimals: number) => (v: number) => moneyParts(v, currency, locale, decimals);
  const variant = [m.showNet ? t("netShort") : t("gross"), m.withBonus ? t("inclBonus") : null]
    .filter(Boolean)
    .join(" · ");

  return (
    <Section
      title={t("earnings")}
      accent={accent}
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
          value={m.taxRate}
          max={60}
          hardMax={90}
          step={0.5}
          accent={ACCENT.taxes}
          format={(v) => ({ value: formatNumber(v, locale, 1, true, 0), unit: "%" })}
          onChange={(v) =>
            update((s) => {
              s.money.taxRate = v;
            })
          }
        />
      </SliderGrid>
    </Section>
  );
}
