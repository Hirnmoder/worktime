import { EraserIcon, PlusIcon, Trash2Icon } from "lucide-react";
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
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { yearlyFromFrequency, yearlyOneOff } from "@/domain/compute";
import { FREQUENCIES, newId, type AppState, type RecurringItem } from "@/domain/model";
import { useI18n } from "@/i18n/i18n";
import { formatMoney } from "@/lib/format";
import { useStore } from "@/state/store";
import { ACCENT, CHART_COLOR, Section, SummaryBadge, useSectionCollapse } from "../Section";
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
    oneOff: state.expenses.oneOff.reduce((s, e) => s + yearlyOneOff(e), 0),
    savings: state.expenses.savings.reduce(
      (s, e) => s + yearlyFromFrequency(e.amount, e.frequency, year),
      0,
    ),
    deductible: state.expenses.deductible.reduce(
      (s, e) => s + yearlyFromFrequency(e.amount, e.frequency, year),
      0,
    ),
  };

  const frequencyItems = Object.fromEntries(FREQUENCIES.map((f) => [f, t(f)]));

  function recurringTable(list: RecurringList) {
    const items = state.expenses[list];
    const edit = (id: string, fn: (item: RecurringItem) => void) =>
      update((s) => {
        const item = s.expenses[list].find((e) => e.id === id);
        if (item) fn(item);
      });

    return (
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t("name")}</TableHead>
            <TableHead className="w-32 text-right">{t("amount")}</TableHead>
            <TableHead className="w-40">{t("frequency")}</TableHead>
            <TableHead className="w-32 text-right">{t("perYearShort")}</TableHead>
            <TableHead className="w-10" />
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((item) => (
            <TableRow key={item.id}>
              <TableCell>
                <Input
                  value={item.name}
                  aria-label={t("name")}
                  onChange={(e) => {
                    const name = e.target.value;
                    edit(item.id, (it) => void (it.name = name));
                  }}
                />
              </TableCell>
              <TableCell>
                <NumberField
                  aria-label={t("amount")}
                  value={item.amount}
                  onCommit={(v) => edit(item.id, (it) => void (it.amount = v))}
                />
              </TableCell>
              <TableCell>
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
              <TableCell className="text-right font-mono tabular-nums">
                {money(yearlyFromFrequency(item.amount, item.frequency, year))}
              </TableCell>
              <TableCell>
                <RemoveButton label={t("remove")} onClick={() => removeItem(list, item.id)} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
        <TotalFooter label={t("total")} value={money(totals[list])} colSpan={3} />
      </Table>
    );
  }

  function oneOffTable() {
    const edit = (id: string, fn: (item: AppState["expenses"]["oneOff"][number]) => void) =>
      update((s) => {
        const item = s.expenses.oneOff.find((e) => e.id === id);
        if (item) fn(item);
      });

    return (
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t("name")}</TableHead>
            <TableHead className="w-32 text-right">{t("amount")}</TableHead>
            <TableHead className="w-20 text-center">{t("spread")}</TableHead>
            <TableHead className="w-24 text-right">{t("usageYears")}</TableHead>
            <TableHead className="w-32 text-right">{t("perYearShort")}</TableHead>
            <TableHead className="w-10" />
          </TableRow>
        </TableHeader>
        <TableBody>
          {state.expenses.oneOff.map((item) => (
            <TableRow key={item.id}>
              <TableCell>
                <Input
                  value={item.name}
                  aria-label={t("name")}
                  onChange={(e) => {
                    const name = e.target.value;
                    edit(item.id, (it) => void (it.name = name));
                  }}
                />
              </TableCell>
              <TableCell>
                <NumberField
                  aria-label={t("amount")}
                  value={item.amount}
                  onCommit={(v) => edit(item.id, (it) => void (it.amount = v))}
                />
              </TableCell>
              <TableCell className="text-center">
                <Switch
                  aria-label={t("spread")}
                  checked={item.spread}
                  onCheckedChange={(checked: boolean) =>
                    edit(item.id, (it) => void (it.spread = checked))
                  }
                />
              </TableCell>
              <TableCell>
                <NumberField
                  aria-label={t("usageYears")}
                  value={item.years}
                  min={1}
                  decimals={1}
                  disabled={!item.spread}
                  onCommit={(v) => edit(item.id, (it) => void (it.years = v))}
                />
              </TableCell>
              <TableCell className="text-right font-mono tabular-nums">
                {money(yearlyOneOff(item))}
              </TableCell>
              <TableCell>
                <RemoveButton label={t("remove")} onClick={() => removeItem("oneOff", item.id)} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
        <TotalFooter label={t("total")} value={money(totals.oneOff)} colSpan={4} />
      </Table>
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
        });
      } else {
        s.expenses[list].push({ id: newId(), name: t("newItem"), amount: 0, frequency: "monthly" });
      }
    });
  }

  const tabs = [
    { key: "recurring", color: CHART_COLOR.recurring, content: recurringTable("recurring") },
    { key: "oneOff", color: CHART_COLOR.oneOff, content: oneOffTable() },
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
        <TabsList className="h-auto w-full flex-wrap justify-start">
          {tabs.map((tab) => (
            <TabsTrigger key={tab.key} value={tab.key} className="flex-none gap-2 px-3 py-1.5">
              <Dot color={tab.color} />
              {t(tab.key)}
              <span className="font-mono text-xs text-muted-foreground tabular-nums">
                {money(totals[tab.key])}
              </span>
            </TabsTrigger>
          ))}
        </TabsList>
        {tabs.map((tab) => (
          <TabsContent key={tab.key} value={tab.key} className="flex flex-col gap-3 pt-2">
            <div className="overflow-x-auto">{tab.content}</div>
            <Button
              variant="outline"
              size="sm"
              className="self-start"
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

function RemoveButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="text-muted-foreground hover:text-destructive"
    >
      <Trash2Icon />
    </Button>
  );
}

function TotalFooter({ label, value, colSpan }: { label: string; value: string; colSpan: number }) {
  return (
    <TableFooter>
      <TableRow>
        <TableCell colSpan={colSpan} className="font-medium">
          {label}
        </TableCell>
        <TableCell className="text-right font-mono font-semibold tabular-nums">{value}</TableCell>
        <TableCell />
      </TableRow>
    </TableFooter>
  );
}
