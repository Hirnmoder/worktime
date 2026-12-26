import { EraserIcon, PlusIcon } from "lucide-react";
import { useState } from "react";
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
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { yearlyFromFrequency, yearlyOneOff } from "@/domain/compute";
import { duplicateItem } from "@/domain/duplicate";
import { FREQUENCIES, newId, type AppState, type RecurringItem } from "@/domain/model";
import { useI18n } from "@/i18n/i18n";
import { formatMoney } from "@/lib/format";
import { useStore } from "@/state/store";
import { ACCENT, CHART_COLOR, Section, SummaryBadge, useSectionCollapse } from "../Section";
import { ItemActions, ItemTable, ItemTotal } from "../ItemTable";
import { NumberField } from "../NumberField";
import { DeductibleTable, DeductibleTaxNote, addDeductible } from "../DeductibleTable";

type RecurringList = "recurring" | "savings";

function Dot({ color }: { color: string }) {
  return (
    <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ background: color }} />
  );
}

export function ExpensesSection() {
  const { state, update } = useStore();
  const { t, locale } = useI18n();
  const collapse = useSectionCollapse("expenses");
  const { currency, year } = state.settings;
  const money = (v: number) => formatMoney(v, currency, locale, 0);
  const [clearOpen, setClearOpen] = useState(false);
  const empty = Object.values(state.expenses).every((list) => list.length === 0);

  const totals = {
    recurring: state.expenses.recurring.reduce(
      (s, e) => s + yearlyFromFrequency(e.amount, e.frequency, year),
      0,
    ),
    oneOff: state.expenses.oneOff.reduce((s, e) => s + yearlyOneOff(e, year), 0),
    savings: state.expenses.savings.reduce(
      (s, e) => s + yearlyFromFrequency(e.amount, e.frequency, year),
      0,
    ),
    deductible: state.expenses.deductible.reduce(
      (s, e) => s + yearlyFromFrequency(e.amount, e.frequency, year),
      0,
    ),
  };

  /** A purchase date makes one-off figures specific to the selected year. */
  const inYear = t("inYear", { year: String(year) });

  const frequencyItems = Object.fromEntries(FREQUENCIES.map((f) => [f, t(f)]));

  function recurringTable(list: RecurringList) {
    const items = state.expenses[list];
    const edit = (id: string, fn: (item: RecurringItem) => void) =>
      update((s) => {
        const item = s.expenses[list].find((e) => e.id === id);
        if (item) fn(item);
      });

    return (
      <ItemTable>
        <TableHeader>
          <TableRow>
            <TableHead>{t("name")}</TableHead>
            <TableHead className="w-32 text-right">{t("amount")}</TableHead>
            <TableHead className="w-40">{t("frequency")}</TableHead>
            <TableHead className="w-32 text-right">{t("perYearShort")}</TableHead>
            <TableHead className="w-18" />
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((item) => (
            <TableRow key={item.id}>
              <TableCell data-cell="name">
                <Input
                  value={item.name}
                  aria-label={t("name")}
                  onChange={(e) => {
                    const name = e.target.value;
                    edit(item.id, (it) => void (it.name = name));
                  }}
                />
              </TableCell>
              <TableCell data-label={t("amount")}>
                <NumberField
                  aria-label={t("amount")}
                  value={item.amount}
                  onCommit={(v) => edit(item.id, (it) => void (it.amount = v))}
                />
              </TableCell>
              <TableCell data-label={t("frequency")}>
                <Select
                  items={frequencyItems}
                  value={item.frequency}
                  onValueChange={(v) => {
                    if (v) edit(item.id, (it) => void (it.frequency = v));
                  }}
                >
                  <SelectTrigger className="w-full" aria-label={t("frequency")}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {FREQUENCIES.map((f) => (
                      <SelectItem key={f} value={f}>
                        {t(f)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </TableCell>
              <TableCell
                data-cell="total"
                data-label={t("perYearShort")}
                className="text-right font-mono tabular-nums"
              >
                {money(yearlyFromFrequency(item.amount, item.frequency, year))}
              </TableCell>
              <ItemActions
                name={item.name}
                onDuplicate={() => update((s) => duplicateItem(s, list, item.id))}
                onRemove={() => removeItem(list, item.id)}
              />
            </TableRow>
          ))}
        </TableBody>
        <ItemTotal label={t("total")} value={money(totals[list])} colSpan={3} />
      </ItemTable>
    );
  }

  function oneOffTable() {
    const edit = (id: string, fn: (item: AppState["expenses"]["oneOff"][number]) => void) =>
      update((s) => {
        const item = s.expenses.oneOff.find((e) => e.id === id);
        if (item) fn(item);
      });

    return (
      <ItemTable>
        <TableHeader>
          <TableRow>
            <TableHead>{t("name")}</TableHead>
            <TableHead className="w-28 text-right">{t("amount")}</TableHead>
            <TableHead className="w-36">{t("purchased")}</TableHead>
            <TableHead className="w-14 text-center">{t("spread")}</TableHead>
            <TableHead className="w-16 text-right">{t("usageYears")}</TableHead>
            <TableHead className="w-24 text-right">{inYear}</TableHead>
            <TableHead className="w-18" />
          </TableRow>
        </TableHeader>
        <TableBody>
          {state.expenses.oneOff.map((item) => (
            <TableRow key={item.id}>
              <TableCell data-cell="name">
                <Input
                  value={item.name}
                  aria-label={t("name")}
                  onChange={(e) => {
                    const name = e.target.value;
                    edit(item.id, (it) => void (it.name = name));
                  }}
                />
              </TableCell>
              <TableCell data-label={t("amount")}>
                <NumberField
                  aria-label={t("amount")}
                  value={item.amount}
                  onCommit={(v) => edit(item.id, (it) => void (it.amount = v))}
                />
              </TableCell>
              <TableCell data-label={t("purchased")}>
                <Input
                  type="date"
                  max="9999-12-31" // else browsers accept years with six digits
                  aria-label={t("purchased")}
                  title={t("purchasedHint")}
                  value={item.purchased ?? ""}
                  onChange={(e) => {
                    // Empty while incomplete or cleared: undated.
                    const { value } = e.target;
                    const purchased = /^\d{4}-\d\d-\d\d$/.test(value) ? value : null;
                    edit(item.id, (it) => void (it.purchased = purchased));
                  }}
                />
              </TableCell>
              <TableCell className="text-center" data-label={t("spread")}>
                <Switch
                  aria-label={t("spread")}
                  checked={item.spread}
                  onCheckedChange={(checked: boolean) =>
                    edit(item.id, (it) => void (it.spread = checked))
                  }
                />
              </TableCell>
              <TableCell data-label={t("usageYears")}>
                <NumberField
                  aria-label={t("usageYears")}
                  value={item.years}
                  min={1}
                  decimals={1}
                  disabled={!item.spread}
                  onCommit={(v) => edit(item.id, (it) => void (it.years = v))}
                />
              </TableCell>
              <TableCell
                data-cell="total"
                data-label={inYear}
                className="text-right font-mono tabular-nums"
              >
                {money(yearlyOneOff(item, year))}
              </TableCell>
              <ItemActions
                name={item.name}
                onDuplicate={() => update((s) => duplicateItem(s, "oneOff", item.id))}
                onRemove={() => removeItem("oneOff", item.id)}
              />
            </TableRow>
          ))}
        </TableBody>
        <ItemTotal label={t("total")} value={money(totals.oneOff)} colSpan={5} />
      </ItemTable>
    );
  }

  function removeItem(list: keyof AppState["expenses"], id: string) {
    update((s) => {
      const items = s.expenses[list];
      items.splice(
        items.findIndex((e) => e.id === id),
        1,
      );
    });
  }

  function addItem(list: keyof AppState["expenses"]) {
    update((s) => {
      if (list === "deductible") addDeductible(s, t("newItem"));
      else if (list === "oneOff") {
        s.expenses.oneOff.push({
          id: newId(),
          name: t("newItem"),
          amount: 0,
          spread: true,
          years: 3,
          purchased: null,
        });
      } else {
        s.expenses[list].push({ id: newId(), name: t("newItem"), amount: 0, frequency: "monthly" });
      }
    });
  }

  const tabs = [
    { key: "recurring", color: CHART_COLOR.recurring, content: recurringTable("recurring") },
    {
      key: "oneOff",
      color: CHART_COLOR.oneOff,
      content: (
        <>
          <p className="max-w-prose px-2 pb-1 text-xs text-muted-foreground">
            {t("purchasedHint")}
          </p>
          {oneOffTable()}
        </>
      ),
    },
    {
      key: "deductible",
      color: CHART_COLOR.deductible,
      content: (
        <>
          <DeductibleTaxNote />
          <DeductibleTable />
        </>
      ),
    },
    { key: "savings", color: CHART_COLOR.savings, content: recurringTable("savings") },
  ] as const;

  return (
    <Section
      title={t("expenses")}
      accent={ACCENT.expenses}
      collapse={{
        ...collapse,
        summary: (
          <>
            <SummaryBadge label={t("expenses")}>
              {t("amountPerYear", { amount: money(totals.recurring + totals.oneOff) })}
            </SummaryBadge>
            <SummaryBadge label={t("deductible")} accent={CHART_COLOR.deductible}>
              {t("amountPerYear", { amount: money(totals.deductible) })}
            </SummaryBadge>
            <SummaryBadge label={t("savings")} accent={CHART_COLOR.savings}>
              {t("amountPerYear", { amount: money(totals.savings) })}
            </SummaryBadge>
          </>
        ),
      }}
      actions={
        <Button
          variant="ghost"
          size="sm"
          disabled={empty}
          onClick={() => setClearOpen(true)}
          className="text-muted-foreground hover:text-destructive"
        >
          <EraserIcon />
          {t("clearAll")}
        </Button>
      }
    >
      <Tabs defaultValue="recurring" className="rounded-2xl border bg-card p-3">
        <TabsList className="w-full flex-wrap justify-start max-sm:grid max-sm:grid-cols-2">
          {tabs.map((tab) => (
            <TabsTrigger
              key={tab.key}
              value={tab.key}
              className="min-w-0 flex-none gap-2 px-3 py-1.5 max-sm:h-full max-sm:justify-start pointer-coarse:py-2.5"
            >
              <Dot color={tab.color} />
              <span className="flex min-w-0 items-center gap-2 max-sm:flex-col max-sm:items-start max-sm:gap-0 max-sm:text-left max-sm:whitespace-normal">
                <span className="max-w-full max-sm:leading-tight max-sm:hyphens-auto max-sm:wrap-anywhere">
                  {t(tab.key)}
                </span>{" "}
                <span className="font-mono text-xs whitespace-nowrap text-muted-foreground tabular-nums">
                  {money(totals[tab.key])}
                </span>
              </span>
            </TabsTrigger>
          ))}
        </TabsList>
        {tabs.map((tab) => (
          <TabsContent key={tab.key} value={tab.key} className="flex flex-col gap-3 pt-2">
            <div>{tab.content}</div>
            <Button
              variant="outline"
              size="sm"
              className="self-start"
              data-add-item=""
              onClick={() => addItem(tab.key)}
            >
              <PlusIcon /> {t("add")}
            </Button>
          </TabsContent>
        ))}
      </Tabs>

      <Dialog open={clearOpen} onOpenChange={setClearOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("clearAllTitle")}</DialogTitle>
            <DialogDescription>{t("clearAllConfirm")}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>{t("cancel")}</DialogClose>
            <Button
              variant="destructive"
              onClick={() => {
                update((s) => {
                  s.expenses = { recurring: [], oneOff: [], deductible: [], savings: [] };
                });
                setClearOpen(false);
              }}
            >
              {t("clearAll")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Section>
  );
}
