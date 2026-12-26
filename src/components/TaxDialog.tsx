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
import {
  assessedCount,
  childBenefit,
  earningGross,
  germanAssessment,
  germanShares,
  hasBonus,
  hasChildBenefit,
  isHousehold,
  isChargedMinijob,
  personOf,
  smallJobsAddUp,
  minijobMonthlyPay,
  setTaxAuto,
} from "@/domain/compute";
import {
  MIDIJOB_LIMIT,
  TAX_COMPONENTS,
  churchTaxRate,
  commuteAllowance,
  minijobContributions,
  taxYearFor,
} from "@/domain/germanTax";
import {
  DISABILITY_DEGREES,
  FILING_STATUSES,
  GERMAN_STATES,
  HEALTH_INSURANCES,
  initialGermanTax,
  newEarning,
  type AppState,
  type Earning,
  type FilingStatus,
  type GermanTaxSettings,
  type HealthInsurance,
  type TaxPerson,
} from "@/domain/model";
import { useI18n } from "@/i18n/i18n";
import type { MessageKey } from "@/i18n/messages";
import { formatMoney, formatNumber, formatPercent } from "@/lib/format";
import { NBSP } from "@/lib/typography";
import { cn } from "@/lib/utils";
import { useStore } from "@/state/store";
import { DeductibleTable, DeductibleTaxNote, addDeductible } from "./DeductibleTable";
import { HouseholdNote } from "./Household";
import { InfoPopover } from "./InfoPopover";
import { NumberField } from "./NumberField";
import { RegionMismatchAlert } from "./RegionMismatchAlert";
import { earningName } from "./earningLabels";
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
  hint,
  children,
  className,
}: {
  title: string;
  hint?: string;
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
        {hint && <span className="font-normal tracking-normal normal-case"> · {hint}</span>}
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
  info,
}: {
  label: string;
  value: string;
  strong?: boolean;
  sign?: "+" | "−" | "=";
  /** Explanation behind an info icon. */
  info?: ReactNode;
}) {
  const { t } = useI18n();
  return (
    <div
      className={cn(
        "flex items-baseline justify-between gap-3 py-0.5",
        strong && "mt-1 border-t pt-1.5 font-semibold",
      )}
    >
      <span className={cn("flex min-w-0 items-baseline", !strong && "text-muted-foreground")}>
        {sign && <span className="w-4 shrink-0 font-mono">{sign}</span>}
        <span className="min-w-0 wrap-anywhere">
          {label}
          {info && <InfoPopover label={`${t("showDetails")}: ${label}`}>{info}</InfoPopover>}
        </span>
      </span>
      <span className="font-mono whitespace-nowrap tabular-nums">{value}</span>
    </div>
  );
}

/** The parts a figure is made of (zero ones left out), with the rule behind it. */
function PartsInfo({
  parts,
  note,
  money,
}: {
  /** Label and amount; negative amounts are subtracted. */
  parts: [label: string, amount: number][];
  note: string;
  money: (v: number) => string;
}) {
  const shown = parts.filter(([, amount]) => Math.abs(amount) >= 0.5);
  return (
    <>
      {shown.map(([label, amount], i) => (
        <Row
          key={label}
          sign={amount < 0 ? "−" : i > 0 ? "+" : undefined}
          label={label}
          value={money(Math.abs(amount))}
        />
      ))}
      {/* Without any parts there is nothing to separate the rule from. */}
      <p className={cn("text-muted-foreground", shown.length > 0 && "mt-1.5 border-t pt-1.5")}>
        {note}
      </p>
    </>
  );
}

/** Tax settings of one source of income; what they offer depends on its type. */
export function TaxDialog({
  earning,
  open,
  onOpenChange,
  accent,
}: {
  earning: Earning;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  accent: string;
}) {
  const { state, time, update } = useStore();
  const { t, locale, regionName } = useI18n();
  const { year, currency } = state.settings;
  const g = state.germanTax ?? initialGermanTax(state);
  const person = personOf(earning);
  const isPartner = person === "partner";
  const household = isHousehold(state);
  /** The personal data of the one who earns this. */
  const p = isPartner ? g.partner : g;
  // Taxes depend on the whole income of a person, so all their sources are assessed together.
  const result = germanAssessment(state, time, person);
  const { parts } = result;
  const own = germanShares(state, time, person).get(earning.id);
  const joint = assessedCount(state, person) > 1;
  const gross = result.wages + result.otherIncome + result.capital.gross;
  const social = result.params.social;
  const auto = state.taxAuto;
  const chargedMinijob = isChargedMinijob(state, earning);
  const addedUp = smallJobsAddUp(state) && (earning.type === "job" || chargedMinijob);
  const isJob = hasBonus(earning) || chargedMinijob;
  const isCapital = earning.type === "capital";
  const isMinijob = earning.type === "minijob" && !chargedMinijob;
  const several = state.earnings.length > 1;
  const name = earningName(earning, state, t);
  const personalRate =
    result.wages + result.otherIncome > 0 || result.capital.favourable || !isCapital;

  // III goes with V, and IV with IV.
  const taxClass = isPartner ? 8 - g.taxClass : g.taxClass;

  // Statutory figures are euros; the user's own amounts use the selected currency.
  const eur = (v: number) => formatMoney(v, "EUR", locale, 0);
  const money = (v: number) => formatMoney(v, currency, locale, 0);
  const pct = (v: number) => formatPercent(v / 100, locale, 2, 0);
  /** Share as a percentage with up to three decimals, so the parts add up visibly. */
  const rate = (v: number) => formatPercent(v, locale, 3, 0);

  const set = (fn: (g: GermanTaxSettings) => void) =>
    update((s) => {
      fn((s.germanTax ??= initialGermanTax(s)));
    });

  const setPerson = (fn: (p: TaxPerson) => void) => set((x) => fn(isPartner ? x.partner : x));

  const edit = (fn: (e: Earning, s: AppState) => void) =>
    update((s) => {
      const e = s.earnings.find((x) => x.id === earning.id);
      if (e) fn(e, s);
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
        sheet
        closeIcon={<CheckIcon />}
        closeLabel={t("done")}
        className={isMinijob ? "sm:max-w-xl" : "sm:max-w-4xl lg:max-w-6xl"}
        style={{ "--accent": accent } as CSSProperties}
      >
        <DialogHeader>
          <DialogTitle>
            {t("taxDialogTitle")}
            {several && ` · ${name}`}
          </DialogTitle>
          <DialogDescription>{t("taxDialogDescription", { year: String(year) })}</DialogDescription>
          {!result.exactYear && (
            <p className="text-xs text-warning">
              {t("taxYearFallback", { year: String(year), used: String(result.paramsYear) })}
            </p>
          )}
          {currency !== "EUR" && <p className="text-xs text-warning">{t("taxCurrencyNote")}</p>}
        </DialogHeader>

        <div className="flex flex-col gap-1">
          <Label className="flex w-fit items-center gap-2 text-sm">
            <Switch
              checked={auto}
              aria-describedby="tax-automatic-hint"
              onCheckedChange={(on: boolean) => update((s) => setTaxAuto(s, on))}
            />
            <span>
              {t("taxAutomatic")}
              {several && (
                <span className="font-normal text-muted-foreground">
                  {" "}
                  ({t(household ? "personBoth" : "personalShared")})
                </span>
              )}
            </span>
          </Label>
          <p id="tax-automatic-hint" className="text-xs text-muted-foreground">
            {t("taxAutomaticHint", { field: t("taxRate") })}
          </p>
        </div>

        <HouseholdNote taxOnly />

        {addedUp ? (
          <p className="text-xs text-warning">
            {t("smallJobsAddUp", { amount: eur(taxYearFor(year).params.minijobLimit) })}
          </p>
        ) : (
          chargedMinijob && <p className="text-xs text-warning">{t("minijobCharged")}</p>
        )}

        {isMinijob ? (
          <MinijobPanel earning={earning} edit={edit} />
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <Panel
              title={t("personal")}
              hint={several && !household ? t("personalShared") : undefined}
            >
              {household && (
                <h4 className="text-xs font-medium text-muted-foreground">{t("personBoth")}</h4>
              )}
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
              {(!isPartner || g.filing === "married") && (
                <Field
                  label={
                    t("taxClass") +
                    (household ? ` · ${t(isPartner ? "personPartner" : "personYou")}` : "")
                  }
                  hint={t("taxClassHint")}
                >
                  <Select
                    items={classItems}
                    value={String(taxClass)}
                    disabled={TAX_CLASSES[g.filing].length < 2}
                    onValueChange={(v) => {
                      if (v)
                        set((x) => {
                          x.taxClass = isPartner ? 8 - Number(v) : Number(v);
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
              )}
              {g.filing === "married" && (
                <Field
                  label={t(household ? "partnerOtherIncome" : "partnerIncome")}
                  hint={t(household ? "partnerOtherIncomeHint" : "partnerIncomeHint")}
                >
                  <NumberField
                    aria-label={t(household ? "partnerOtherIncome" : "partnerIncome")}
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
              <Field label={t("hasChildren")} hint={t("hasChildrenHint")}>
                <Switch
                  aria-label={t("hasChildren")}
                  checked={g.hasChildren}
                  onCheckedChange={(on: boolean) =>
                    set((x) => {
                      x.hasChildren = on;
                    })
                  }
                />
              </Field>
              {g.hasChildren && (
                <Field
                  label={t("children")}
                  hint={
                    g.children > 0 && hasChildBenefit(state) ? t("childBenefitCounted") : undefined
                  }
                >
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
              )}
              {household && (
                <h4 className="mt-1 border-t pt-3 text-xs font-medium text-muted-foreground">
                  {t(isPartner ? "personPartner" : "personYou")}
                </h4>
              )}
              <Field label={t("birthYear")} hint={t("ageYears", { age: String(result.age) })}>
                <NumberField
                  aria-label={t("birthYear")}
                  value={p.birthYear}
                  min={1900}
                  max={year}
                  decimals={0}
                  grouping={false}
                  onCommit={(v) =>
                    setPerson((x) => {
                      x.birthYear = Math.round(v);
                    })
                  }
                  className="w-40"
                />
              </Field>
              <Field label={t("churchTax")} hint={formatPercent(churchTaxRate(g.state), locale)}>
                <Switch
                  aria-label={t("churchTax")}
                  checked={p.churchTax}
                  onCheckedChange={(on: boolean) =>
                    setPerson((x) => {
                      x.churchTax = on;
                    })
                  }
                />
              </Field>
              <Field label={t("disability")}>
                <Select
                  items={disabilityItems}
                  value={String(p.disability)}
                  onValueChange={(v) => {
                    if (v !== null)
                      setPerson((x) => {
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
              {/* At the end, so that nothing moves when it appears. The assessment adds the benefit to the tax; as income it has to be counted, too. */}
              {g.hasChildren && g.children > 0 && !hasChildBenefit(state) && (
                <Button
                  variant="outline"
                  size="sm"
                  className="h-auto min-h-7 max-w-full self-end py-1 whitespace-normal"
                  onClick={() => update((s) => void s.earnings.push(newEarning("childBenefit")))}
                >
                  <PlusIcon />
                  {t("addChildBenefit", { amount: eur(childBenefit(state).monthly) })}
                </Button>
              )}
            </Panel>

            {isCapital && (
              <Panel title={t("typeCapital")}>
                <Field label={t("equityFund")} hint={t("equityFundHint")}>
                  <Switch
                    aria-label={t("equityFund")}
                    checked={earning.equityFund}
                    onCheckedChange={(on: boolean) => edit((e) => void (e.equityFund = on))}
                  />
                </Field>
                <div className="flex flex-col gap-0.5 text-sm">
                  <Row label={t("rowCapital")} value={money(result.capital.gross)} />
                  {result.capital.partialExemption > 0 && (
                    <Row
                      sign="−"
                      label={t("rowPartialExemption")}
                      value={money(result.capital.partialExemption)}
                    />
                  )}
                  <Row
                    sign="−"
                    label={t("rowSaverAllowance")}
                    value={money(result.capital.saverAllowance)}
                  />
                  <Row
                    strong
                    label={t("rowCapitalTaxable")}
                    value={money(result.capital.taxable)}
                  />
                </div>
                {result.capital.favourable ? (
                  <p className="text-xs text-muted-foreground">
                    {t("capitalFavourable", { rate: rate(result.capital.rates.total) })}
                  </p>
                ) : (
                  <>
                    <div className="flex flex-col gap-0.5 text-sm">
                      <Row
                        label={`${t("rowFlatTax")} · ${rate(result.capital.rates.tax)}`}
                        value={money(result.capital.taxable * result.capital.rates.tax)}
                      />
                      <Row
                        sign="+"
                        label={`${t("taxSoli")} · ${rate(result.capital.rates.soli)}`}
                        value={money(result.capital.taxable * result.capital.rates.soli)}
                      />
                      {result.capital.rates.churchTax > 0 && (
                        <Row
                          sign="+"
                          label={`${t("taxChurch")} · ${rate(result.capital.rates.churchTax)}`}
                          value={money(result.capital.taxable * result.capital.rates.churchTax)}
                        />
                      )}
                      <Row
                        strong
                        label={`${t("rowEffectiveRate")} · ${rate(result.capital.rates.total)}`}
                        value={money(result.amounts.capitalTax)}
                      />
                    </div>
                    {result.capital.rates.churchTax > 0 && (
                      <p className="text-xs text-muted-foreground">
                        {t("capitalChurchHint", { rate: rate(result.capital.rates.tax) })}
                      </p>
                    )}
                  </>
                )}
              </Panel>
            )}

            {isJob && (
              <Panel title={t("healthInsurance")}>
                <ToggleGroup
                  variant="outline"
                  spacing={0}
                  value={[p.health]}
                  onValueChange={(v: string[]) => {
                    const next = v[0] as HealthInsurance | undefined;
                    if (next)
                      setPerson((x) => {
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

                {p.health === "public" ? (
                  <Field
                    label={t("healthExtraRate")}
                    hint={t("averageValue", { value: pct(social.healthExtraAverage) })}
                  >
                    {p.healthExtraRate !== null && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() =>
                          setPerson((x) => {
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
                        setPerson((x) => {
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
                        value={p.privatePremium}
                        decimals={2}
                        onCommit={(v) =>
                          setPerson((x) => {
                            x.privatePremium = v;
                          })
                        }
                        className="w-32"
                      />
                    </Field>
                    {result.belowPrivateThreshold && (
                      <p className="text-xs text-warning">
                        {t("belowPrivateThreshold", { amount: eur(social.privateThreshold) })}
                      </p>
                    )}
                  </>
                )}

                {result.midijobBase !== null && (
                  <p className="text-xs text-warning">
                    {t("midijobNote", {
                      limit: eur(result.params.minijobLimit),
                      max: eur(MIDIJOB_LIMIT),
                      base: eur(result.midijobBase),
                    })}
                  </p>
                )}
                {result.withinMinijobLimit && p.health === "public" && (
                  <p className="text-xs text-warning">
                    {t("belowMinijobLimit", { amount: eur(result.params.minijobLimit) })}
                  </p>
                )}

                <div className="mt-auto flex flex-col gap-0.5 rounded-lg bg-muted/30 p-2.5 text-xs">
                  <span className="mb-1 font-medium text-muted-foreground">
                    {t("employeeRates", { year: String(result.paramsYear) })}
                  </span>
                  {p.health === "public" && (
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
                  {(!chargedMinijob || addedUp) && (
                    <Row
                      label={t("taxUnemployment")}
                      value={pct(result.rates.unemploymentEmployee)}
                    />
                  )}
                </div>
              </Panel>
            )}

            {!isCapital && (
              <Panel title={t("deductions")} className={isJob ? "md:col-span-2" : undefined}>
                {!isJob && <p className="text-xs text-warning">{t("socialNotCovered")}</p>}
                {isJob && (
                  <Field
                    label={t("commuteKm")}
                    hint={
                      earning.commuteKm > 0
                        ? t("commuteAllowance", {
                            days: formatNumber(time.workDaysPerYear.value, locale, 0),
                            amount: money(
                              commuteAllowance(
                                earning.commuteKm,
                                time.workDaysPerYear.value,
                                result.params,
                              ),
                            ),
                          })
                        : undefined
                    }
                  >
                    <NumberField
                      aria-label={t("commuteKm")}
                      value={earning.commuteKm}
                      max={1000}
                      decimals={1}
                      onCommit={(v) => edit((e) => void (e.commuteKm = v))}
                      className="w-24"
                    />
                    <span className="text-muted-foreground">km</span>
                  </Field>
                )}

                {isPartner && (
                  <p className="text-xs text-muted-foreground">{t("partnerDeductionsNote")}</p>
                )}
                {!isPartner && (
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
                      data-add-item=""
                      onClick={() => update((s) => addDeductible(s, t("deductionNew")))}
                    >
                      <PlusIcon />
                      {t("add")}
                    </Button>
                  </div>
                )}
              </Panel>
            )}

            <Panel
              title={t("calculation")}
              hint={household ? t(isPartner ? "personPartner" : "personYou") : undefined}
              className="md:col-span-2"
            >
              <div className="grid grid-cols-1 gap-x-8 gap-y-3 text-sm md:grid-cols-2">
                {personalRate && (
                  <div>
                    {(result.wages > 0 || isJob) && (
                      <>
                        <Row label={t("rowGross")} value={money(result.wages)} />
                        <Row
                          sign="−"
                          label={t("rowWorkExpenses")}
                          info={
                            <PartsInfo
                              parts={
                                result.workExpenses > parts.work.lumpSum
                                  ? [
                                      [t("infoCommute"), parts.work.commute],
                                      [t("infoOtherWork"), parts.work.other],
                                    ]
                                  : [[t("infoLumpSum"), result.workExpenses]]
                              }
                              note={t("infoWorkNote", { amount: eur(parts.work.lumpSum) })}
                              money={money}
                            />
                          }
                          value={money(result.workExpenses)}
                        />
                      </>
                    )}
                    {result.otherIncome > 0 && (
                      <Row sign="+" label={t("rowOtherIncome")} value={money(result.otherIncome)} />
                    )}
                    {result.capital.favourable && (
                      <Row
                        sign="+"
                        label={t("rowCapitalTaxable")}
                        value={money(result.capital.taxable)}
                      />
                    )}
                    {result.activePension > 0 && (
                      <Row
                        sign="−"
                        label={t("rowActivePension")}
                        value={money(result.activePension)}
                      />
                    )}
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
                      info={
                        <PartsInfo
                          parts={[
                            [t("taxPension"), parts.pension.own],
                            [t("catBasePension"), parts.pension.basePension],
                            [t("infoAboveCap"), -parts.pension.aboveCap],
                          ]}
                          note={t("infoPensionNote", { amount: eur(parts.pension.cap) })}
                          money={money}
                        />
                      }
                      value={money(result.pensionDeduction)}
                    />
                    <Row
                      sign="−"
                      label={t("rowHealthDeduction")}
                      info={
                        <PartsInfo
                          parts={[
                            [t("taxHealth"), parts.health.health],
                            [t("infoSickPay"), -parts.health.sickPay],
                            [t("taxCare"), parts.health.care],
                            [t("infoOtherInsurance"), parts.health.other],
                          ]}
                          note={t("infoHealthNote", { amount: eur(parts.health.cap) })}
                          money={money}
                        />
                      }
                      value={money(result.healthDeduction)}
                    />
                    <Row
                      sign="−"
                      label={t("rowOtherSpecial")}
                      info={
                        <PartsInfo
                          parts={
                            result.otherSpecialExpenses > parts.special.lumpSum
                              ? [
                                  [t("taxChurch"), parts.special.churchTax],
                                  [t("catRiester"), parts.special.riester],
                                  [t("catChildcare"), parts.special.childcare],
                                  [t("catDonations"), parts.special.donations],
                                  [t("catSpecial"), parts.special.other],
                                ]
                              : [[t("infoLumpSum"), parts.special.lumpSum]]
                          }
                          note={t("infoSpecialNote", { amount: eur(parts.special.lumpSum) })}
                          money={money}
                        />
                      }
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
                    {parts.children.count > 0 && (
                      <Row
                        label={t("rowChildAllowance")}
                        info={
                          <PartsInfo
                            parts={[]}
                            note={t("infoChildNote", {
                              amount: eur(parts.children.allowance),
                              used: String(parts.children.withAllowance),
                              count: String(parts.children.count),
                            })}
                            money={money}
                          />
                        }
                        value={money(result.childAllowanceUsed)}
                      />
                    )}
                  </div>
                )}
                <div>
                  {TAX_COMPONENTS.filter(
                    (c) =>
                      result.amounts[c] > 0 || (isJob && (c === "incomeTax" || c === "health")),
                  ).map((c) => (
                    <Row
                      key={c}
                      label={t(TAX_COMPONENT_LABEL[c])}
                      value={money(result.amounts[c])}
                    />
                  ))}
                  <Row strong label={t("rowTotal")} value={money(result.total)} />
                  <p className="text-right text-xs text-muted-foreground">
                    {gross > 0
                      ? t("ofGross", { percent: formatPercent(result.total / gross, locale) })
                      : NBSP}
                  </p>
                  <Row strong label={t("rowNet")} value={money(gross - result.total)} />
                  {joint && (
                    <Row strong label={t("rowOwnShare", { name })} value={money(own?.tax ?? 0)} />
                  )}
                </div>
              </div>
              {result.jointTaxableIncome !== null &&
                result.taxableIncome < result.jointTaxableIncome && (
                  <p className="text-xs text-muted-foreground">
                    {t("jointShareNote", {
                      percent: formatPercent(
                        Math.min(1, result.taxableIncome / result.jointTaxableIncome),
                        locale,
                      ),
                    })}
                  </p>
                )}
              {joint && <p className="text-xs text-muted-foreground">{t("taxShareNote")}</p>}
              {own && own.passedOn >= 0.5 && (
                <p className="text-xs text-warning">
                  {/* Without deductions of its own, it only hands on what it has received. */}
                  {t(
                    own.tax - own.passedOn + own.received < 0 ? "taxPassedOn" : "taxPassedThrough",
                    {
                      amount: money(own.passedOn),
                    },
                  )}
                </p>
              )}
              {own && own.received >= 0.5 && own.passedOn < 0.5 && (
                <p className="text-xs text-warning">
                  {t("taxReceived", { amount: money(own.received) })}
                </p>
              )}
            </Panel>
          </div>
        )}

        <p className="text-xs text-muted-foreground">{t("taxEstimateNote")}</p>
      </DialogContent>
    </Dialog>
  );
}

/** Exempt mini-job: all the employee may owe is a pension contribution. */
function MinijobPanel({
  earning,
  edit,
}: {
  earning: Earning;
  edit: (fn: (e: Earning) => void) => void;
}) {
  const { state } = useStore();
  const { t, locale } = useI18n();
  const { year, currency } = state.settings;
  const mini = minijobContributions(earningGross(earning), year, earning.pensionExempt);
  const monthly = minijobMonthlyPay(state);
  const limit = formatMoney(mini.monthlyLimit, "EUR", locale, 0);
  return (
    <Panel title={t("typeMinijob")}>
      <p className="text-xs text-muted-foreground">{t("minijobNote")}</p>
      <Field label={t("minijobExempt")} hint={t("minijobExemptHint")}>
        <Switch
          aria-label={t("minijobExempt")}
          checked={earning.pensionExempt}
          onCheckedChange={(on: boolean) => edit((e) => void (e.pensionExempt = on))}
        />
      </Field>
      <div className="flex flex-col gap-0.5 text-sm">
        <Row label={t("minijobLimit", { year: String(mini.paramsYear) })} value={limit} />
        <Row
          label={`${t("taxPension")} · ${formatPercent(mini.pensionRate / 100, locale, 2, 0)}`}
          value={formatMoney(mini.pension, currency, locale, 0)}
        />
      </div>
      {/* Half a cent of tolerance: the yearly figure may come from a rounded slider. */}
      {monthly > mini.monthlyLimit + 0.005 && (
        <p className="text-xs text-warning">{t("minijobOverLimit", { amount: limit })}</p>
      )}
    </Panel>
  );
}
