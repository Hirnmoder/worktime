import { CheckIcon, PlusIcon } from "lucide-react";
import type { CSSProperties, ReactNode } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { germanTaxFor, rateForTaxes, yearlyGrossTotal } from "@/domain/compute";
import { TAX_COMPONENTS, churchTaxRate } from "@/domain/germanTax";
import {
  DISABILITY_DEGREES,
  FILING_STATUSES,
  GERMAN_STATES,
  HEALTH_INSURANCES,
  initialGermanTax,
  type FilingStatus,
  type GermanTaxSettings,
  type HealthInsurance,
} from "@/domain/model";
import { useI18n } from "@/i18n/i18n";
import type { MessageKey } from "@/i18n/messages";
import { NBSP, formatMoney, formatNumber, formatPercent } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useStore } from "@/state/store";
import { DeductibleTable, DeductibleTaxNote, addDeductible } from "./DeductibleTable";
import { NumberField } from "./NumberField";
import { RegionMismatchAlert } from "./RegionMismatchAlert";
import { TAX_COMPONENT_LABEL } from "./taxLabels";

const FILING_LABEL: Record<FilingStatus, MessageKey> = {
  single: "filingSingle",
  singleParent: "filingSingleParent",
  married: "filingMarried",
};

/** Tax classes that go with each marital status (VI, a second job, is not modelled). */
const TAX_CLASSES: Record<FilingStatus, number[]> = {
  single: [1],
  singleParent: [2],
  married: [3, 4, 5],
};
const DEFAULT_CLASS: Record<FilingStatus, number> = { single: 1, singleParent: 2, married: 4 };
const ROMAN = ["", "I", "II", "III", "IV", "V"];

const HEALTH_LABEL: Record<HealthInsurance, MessageKey> = {
  public: "healthPublic",
  private: "healthPrivate",
};

function Panel({
  title,
  children,
  className,
}: {
  title: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={cn(
        "flex min-w-0 flex-col gap-3 rounded-xl border border-[color-mix(in_oklch,var(--accent)_30%,transparent)] bg-[color-mix(in_oklch,var(--accent)_5%,transparent)] p-3",
        className,
      )}
    >
      <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
        {title}
      </h3>
      {children}
    </section>
  );
}

/** A labelled control row: label (+ hint) on the left, control on the right. */
function Field({
  label,
  hint,
  htmlFor,
  children,
}: {
  label: string;
  hint?: ReactNode;
  htmlFor?: string;
  children: ReactNode;
}) {
  return (
    // The control moves below the label where both do not fit side by side.
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <div className="flex min-w-32 flex-1 flex-col gap-0.5">
        <Label htmlFor={htmlFor} className="leading-tight">
          {label}
        </Label>
        {hint && <span className="text-xs leading-tight text-muted-foreground">{hint}</span>}
      </div>
      <div className="ml-auto flex max-w-full items-center justify-end gap-2">{children}</div>
    </div>
  );
}

function Row({
  label,
  value,
  strong = false,
  sign,
}: {
  label: string;
  value: string;
  strong?: boolean;
  sign?: "−" | "=";
}) {
  return (
    <div
      className={cn(
        "flex items-baseline justify-between gap-3 py-0.5",
        strong && "mt-1 border-t pt-1.5 font-semibold",
      )}
    >
      <span className={cn(!strong && "text-muted-foreground")}>
        {sign && <span className="inline-block w-4 font-mono">{sign}</span>}
        {label}
      </span>
      <span className="font-mono whitespace-nowrap tabular-nums">{value}</span>
    </div>
  );
}

export function TaxDialog({
  open,
  onOpenChange,
  accent,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  accent: string;
}) {
  const { state, time, update } = useStore();
  const { t, locale, regionName } = useI18n();
  const { year, currency } = state.settings;
  const m = state.money;
  const g = m.germanTax ?? initialGermanTax(state);
  const gross = yearlyGrossTotal(state);
  const result = germanTaxFor(state, time, gross);
  const social = result.params.social;
  const auto = m.taxAuto;

  // Statutory figures are euros; the user's own amounts use the selected currency.
  const eur = (v: number) => formatMoney(v, "EUR", locale, 0);
  const money = (v: number) => formatMoney(v, currency, locale, 0);
  const pct = (v: number) => `${formatNumber(v, locale, 2, true, 0)}${NBSP}%`;

  const set = (fn: (g: GermanTaxSettings) => void) =>
    update((s) => {
      fn((s.money.germanTax ??= initialGermanTax(s)));
    });

  const setAuto = (on: boolean) =>
    update((s) => {
      s.money.germanTax ??= initialGermanTax(s);
      s.money.taxAuto = on;
      // Keep the calculated figure as the manual value when switching it off.
      if (!on) {
        s.money.taxAmount = result.total;
        if (gross > 0) s.money.taxRate = rateForTaxes(state, result.total, gross);
      }
    });

  const stateItems = Object.fromEntries(GERMAN_STATES.map((c) => [c, regionName(`DE-${c}`)]));
  const filingItems = Object.fromEntries(FILING_STATUSES.map((f) => [f, t(FILING_LABEL[f])]));
  const classItems = Object.fromEntries([1, 2, 3, 4, 5].map((c) => [String(c), ROMAN[c]]));
  const disabilityItems = Object.fromEntries(
    DISABILITY_DEGREES.map((d) => [String(d), d === 0 ? t("disabilityNone") : String(d)]),
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        closeIcon={<CheckIcon />}
        closeLabel={t("done")}
        className="sm:max-w-4xl"
        style={{ "--accent": accent } as CSSProperties}
      >
        <DialogHeader>
          <DialogTitle>{t("taxDialogTitle")}</DialogTitle>
          <DialogDescription>{t("taxDialogDescription", { year: String(year) })}</DialogDescription>
          {!result.exactYear && (
            <p className="text-xs text-prime-yellow">
              {t("taxYearFallback", { year: String(year), used: String(result.paramsYear) })}
            </p>
          )}
          {currency !== "EUR" && (
            <p className="text-xs text-prime-yellow">{t("taxCurrencyNote")}</p>
          )}
        </DialogHeader>

        <Label className="flex w-fit items-center gap-2 text-sm">
          <Switch checked={auto} onCheckedChange={(on: boolean) => setAuto(on)} />
          {t("taxAutomatic")}
        </Label>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <Panel title={t("personal")}>
            <Field label={t("federalState")} hint={t("federalStateHint")}>
              <Select
                items={stateItems}
                value={g.state}
                onValueChange={(v) => {
                  if (v)
                    set((x) => {
                      x.state = v;
                    });
                }}
              >
                <SelectTrigger className="w-48" aria-label={t("federalState")}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {GERMAN_STATES.toSorted((a, b) =>
                    stateItems[a].localeCompare(stateItems[b], locale),
                  ).map((c) => (
                    <SelectItem key={c} value={c}>
                      {stateItems[c]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <RegionMismatchAlert fix="taxState" />
            <Field label={t("filing")}>
              <Select
                items={filingItems}
                value={g.filing}
                onValueChange={(v) => {
                  if (v)
                    set((x) => {
                      x.filing = v;
                      x.taxClass = DEFAULT_CLASS[v];
                    });
                }}
              >
                <SelectTrigger className="w-40" aria-label={t("filing")}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {FILING_STATUSES.map((f) => (
                    <SelectItem key={f} value={f}>
                      {t(FILING_LABEL[f])}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label={t("taxClass")} hint={t("taxClassHint")}>
              <Select
                items={classItems}
                value={String(g.taxClass)}
                disabled={TAX_CLASSES[g.filing].length < 2}
                onValueChange={(v) => {
                  if (v)
                    set((x) => {
                      x.taxClass = Number(v);
                    });
                }}
              >
                <SelectTrigger className="w-40" aria-label={t("taxClass")}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {TAX_CLASSES[g.filing].map((c) => (
                    <SelectItem key={c} value={String(c)}>
                      {ROMAN[c]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            {g.filing === "married" && (
              <Field label={t("partnerIncome")} hint={t("partnerIncomeHint")}>
                <NumberField
                  aria-label={t("partnerIncome")}
                  value={g.partnerIncome}
                  decimals={0}
                  onCommit={(v) =>
                    set((x) => {
                      x.partnerIncome = v;
                    })
                  }
                  className="w-40"
                />
              </Field>
            )}
            <Field label={t("birthYear")} hint={t("ageYears", { age: String(result.age) })}>
              <NumberField
                aria-label={t("birthYear")}
                value={g.birthYear}
                min={1900}
                max={year}
                decimals={0}
                grouping={false}
                onCommit={(v) =>
                  set((x) => {
                    x.birthYear = Math.round(v);
                  })
                }
                className="w-40"
              />
            </Field>
            <Field label={t("children")}>
              <NumberField
                aria-label={t("children")}
                value={g.children}
                max={20}
                decimals={0}
                onCommit={(v) =>
                  set((x) => {
                    x.children = Math.round(v);
                  })
                }
                className="w-40"
              />
            </Field>
            <Field label={t("churchTax")} hint={formatPercent(churchTaxRate(g.state), locale)}>
              <Switch
                aria-label={t("churchTax")}
                checked={g.churchTax}
                onCheckedChange={(on: boolean) =>
                  set((x) => {
                    x.churchTax = on;
                  })
                }
              />
            </Field>
            <Field label={t("disability")}>
              <Select
                items={disabilityItems}
                value={String(g.disability)}
                onValueChange={(v) => {
                  if (v !== null)
                    set((x) => {
                      x.disability = Number(v);
                    });
                }}
              >
                <SelectTrigger className="w-40" aria-label={t("disability")}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {DISABILITY_DEGREES.map((d) => (
                    <SelectItem key={d} value={String(d)}>
                      {d === 0 ? t("disabilityNone") : String(d)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </Panel>

          <Panel title={t("healthInsurance")}>
            <ToggleGroup
              variant="outline"
              spacing={0}
              value={[g.health]}
              onValueChange={(v: string[]) => {
                const next = v[0] as HealthInsurance | undefined;
                if (next)
                  set((x) => {
                    x.health = next;
                  });
              }}
              className="w-full"
            >
              {HEALTH_INSURANCES.map((h) => (
                <ToggleGroupItem
                  key={h}
                  value={h}
                  className="flex-1 data-pressed:bg-[color-mix(in_oklch,var(--accent)_25%,transparent)]"
                >
                  {t(HEALTH_LABEL[h])}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>

            {g.health === "public" ? (
              <Field
                label={t("healthExtraRate")}
                hint={t("averageValue", { value: pct(social.healthExtraAverage) })}
              >
                {g.healthExtraRate !== null && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      set((x) => {
                        x.healthExtraRate = null;
                      })
                    }
                  >
                    {t("useAverage")}
                  </Button>
                )}
                <NumberField
                  aria-label={t("healthExtraRate")}
                  value={result.rates.healthExtra}
                  max={10}
                  decimals={2}
                  onCommit={(v) =>
                    set((x) => {
                      x.healthExtraRate = v;
                    })
                  }
                  className="w-24"
                />
                <span className="text-muted-foreground">%</span>
              </Field>
            ) : (
              <>
                <Field
                  label={t("privatePremium")}
                  hint={t("employerSubsidy", { amount: eur(result.privateSubsidy / 12) })}
                >
                  <NumberField
                    aria-label={t("privatePremium")}
                    value={g.privatePremium}
                    decimals={2}
                    onCommit={(v) =>
                      set((x) => {
                        x.privatePremium = v;
                      })
                    }
                    className="w-32"
                  />
                </Field>
                {result.belowPrivateThreshold && (
                  <p className="text-xs text-prime-yellow">
                    {t("belowPrivateThreshold", { amount: eur(social.privateThreshold) })}
                  </p>
                )}
              </>
            )}

            <div className="mt-auto flex flex-col gap-0.5 rounded-lg bg-muted/30 p-2.5 text-xs">
              <span className="mb-1 font-medium text-muted-foreground">
                {t("employeeRates", { year: String(result.paramsYear) })}
              </span>
              {g.health === "public" && (
                <>
                  <Row
                    label={`${t("taxHealth")} · ${t("ceiling", { amount: eur(result.healthCeiling) })}`}
                    value={pct(result.rates.healthEmployee)}
                  />
                  <Row label={t("taxCare")} value={pct(result.rates.careEmployee)} />
                </>
              )}
              <Row
                label={`${t("taxPension")} · ${t("ceiling", { amount: eur(result.pensionCeiling) })}`}
                value={pct(result.rates.pensionEmployee)}
              />
              <Row label={t("taxUnemployment")} value={pct(result.rates.unemploymentEmployee)} />
            </div>
          </Panel>

          <Panel title={t("deductions")} className="md:col-span-2">
            <Field
              label={t("commuteKm")}
              hint={
                result.commute > 0
                  ? t("commuteAllowance", {
                      days: formatNumber(time.workDaysPerYear.value, locale, 0),
                      amount: money(result.commute),
                    })
                  : undefined
              }
            >
              <NumberField
                aria-label={t("commuteKm")}
                value={g.commuteKm}
                max={1000}
                decimals={1}
                onCommit={(v) =>
                  set((x) => {
                    x.commuteKm = v;
                  })
                }
                className="w-24"
              />
              <span className="text-muted-foreground">km</span>
            </Field>

            <div className="flex flex-col gap-1.5">
              <span className="text-sm font-medium">{t("deductibleExpenses")}</span>
              {!auto && <DeductibleTaxNote />}
              {state.expenses.deductible.length === 0 ? (
                <p className="text-xs text-muted-foreground">{t("noDeductions")}</p>
              ) : (
                <DeductibleTable />
              )}
              <Button
                variant="outline"
                size="sm"
                className="w-fit"
                onClick={() => update((s) => addDeductible(s, t("deductionNew")))}
              >
                <PlusIcon />
                {t("add")}
              </Button>
            </div>
          </Panel>

          <Panel title={t("calculation")} className="md:col-span-2">
            <div className="grid grid-cols-1 gap-x-8 gap-y-3 text-sm md:grid-cols-2">
              <div>
                <Row label={t("rowGross")} value={money(gross)} />
                <Row sign="−" label={t("rowWorkExpenses")} value={money(result.workExpenses)} />
                {result.ageRelief > 0 && (
                  <Row sign="−" label={t("rowAgeRelief")} value={money(result.ageRelief)} />
                )}
                {result.singleParentRelief > 0 && (
                  <Row
                    sign="−"
                    label={t("rowSingleParent")}
                    value={money(result.singleParentRelief)}
                  />
                )}
                <Row sign="=" label={t("rowTotalIncome")} value={money(result.totalIncome)} />
                <Row
                  sign="−"
                  label={t("rowPensionDeduction")}
                  value={money(result.pensionDeduction)}
                />
                <Row
                  sign="−"
                  label={t("rowHealthDeduction")}
                  value={money(result.healthDeduction)}
                />
                <Row
                  sign="−"
                  label={t("rowOtherSpecial")}
                  value={money(result.otherSpecialExpenses)}
                />
                {result.extraordinary + result.disabilityAllowance > 0 && (
                  <Row
                    sign="−"
                    label={t("rowExtraordinary")}
                    value={money(result.extraordinary + result.disabilityAllowance)}
                  />
                )}
                <Row strong label={t("rowTaxable")} value={money(result.taxableIncome)} />
                {result.jointTaxableIncome !== null && (
                  <Row label={t("rowTaxableJoint")} value={money(result.jointTaxableIncome)} />
                )}
                {result.childAllowanceUsed > 0 && (
                  <Row label={t("rowChildAllowance")} value={money(result.childAllowanceUsed)} />
                )}
              </div>
              <div>
                {TAX_COMPONENTS.filter(
                  (c) => result.amounts[c] > 0 || c === "incomeTax" || c === "health",
                ).map((c) => (
                  <Row key={c} label={t(TAX_COMPONENT_LABEL[c])} value={money(result.amounts[c])} />
                ))}
                <Row strong label={t("rowTotal")} value={money(result.total)} />
                <p className="text-right text-xs text-muted-foreground">
                  {gross > 0
                    ? t("ofGross", { percent: formatPercent(result.total / gross, locale) })
                    : NBSP}
                </p>
                <Row strong label={t("rowNet")} value={money(gross - result.total)} />
              </div>
            </div>
          </Panel>
        </div>

        <p className="text-xs text-muted-foreground">{t("taxEstimateNote")}</p>
      </DialogContent>
    </Dialog>
  );
}
