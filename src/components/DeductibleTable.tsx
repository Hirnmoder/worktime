import { Settings2Icon, Trash2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { yearlyFromFrequency } from "@/domain/compute";
import {
  DEDUCTION_CATEGORIES,
  FREQUENCIES,
  initialGermanTax,
  newId,
  type AppState,
  type DeductibleItem,
  type DeductionCategory,
} from "@/domain/model";
import { useI18n } from "@/i18n/i18n";
import type { MessageKey } from "@/i18n/messages";
import { formatMoney } from "@/lib/format";
import { useStore } from "@/state/store";
import { NumberField } from "./NumberField";

export const CATEGORY_LABEL: Record<DeductionCategory, MessageKey> = {
  basePension: "catBasePension",
  riester: "catRiester",
  insurance: "catInsurance",
  workExpenses: "catWorkExpenses",
  childcare: "catChildcare",
  donations: "catDonations",
  special: "catSpecial",
  extraordinary: "catExtraordinary",
};

/** Appends a new tax-deductible expense (yearly, private pension by default). */
export function addDeductible(s: AppState, name: string) {
  s.expenses.deductible.push({
    id: newId(),
    name,
    amount: 0,
    frequency: "yearly",
    category: "basePension",
  });
}

/**
 * How the deductions affect taxes in the current tax mode, with a shortcut to the
 * German calculation where they have no (or only a rough) effect.
 */
export function DeductibleTaxNote() {
  const { state, update } = useStore();
  const { t } = useI18n();
  const m = state.money;
  const mode = m.taxAuto ? "auto" : m.taxUnit;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-2 pb-1 text-xs text-muted-foreground">
      <p className="max-w-prose">
        {t("deductibleNote")}{" "}
        {mode === "amount" ? (
          // Alert: with a fixed amount the deductions have no tax effect at all.
          <span className="font-medium text-destructive">{t("deductibleNoteAmount")}</span>
        ) : (
          t(mode === "auto" ? "deductibleNoteAuto" : "deductibleNotePercent")
        )}
      </p>
      {mode !== "auto" && (
        <Button
          variant="outline"
          size="xs"
          onClick={() =>
            update((s) => {
              s.money.germanTax ??= initialGermanTax(s);
              s.money.taxAuto = true;
            })
          }
        >
          <Settings2Icon />
          {t("deductibleEnableGerman")}
        </Button>
      )}
    </div>
  );
}

/**
 * The tax-deductible expenses, shared by the Expenses section and the German
 * tax dialog: both edit the same list.
 */
export function DeductibleTable() {
  const { state, update } = useStore();
  const { t, locale } = useI18n();
  const { currency, year } = state.settings;
  const money = (v: number) => formatMoney(v, currency, locale, 0);
  const items = state.expenses.deductible;
  const frequencyItems = Object.fromEntries(FREQUENCIES.map((f) => [f, t(f)]));
  const categoryItems = Object.fromEntries(
    DEDUCTION_CATEGORIES.map((c) => [c, t(CATEGORY_LABEL[c])]),
  );
  const total = items.reduce((acc, e) => acc + yearlyFromFrequency(e.amount, e.frequency, year), 0);

  const edit = (id: string, fn: (item: DeductibleItem) => void) =>
    update((s) => {
      const item = s.expenses.deductible.find((e) => e.id === id);
      if (item) fn(item);
    });

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>{t("name")}</TableHead>
          <TableHead className="w-56">{t("category")}</TableHead>
          <TableHead className="w-32 text-right">{t("amount")}</TableHead>
          <TableHead className="w-36">{t("frequency")}</TableHead>
          <TableHead className="w-28 text-right">{t("perYearShort")}</TableHead>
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
              <Select
                items={categoryItems}
                value={item.category}
                onValueChange={(v) => {
                  if (v) edit(item.id, (it) => void (it.category = v));
                }}
              >
                <SelectTrigger className="w-full" aria-label={t("category")}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {DEDUCTION_CATEGORIES.map((c) => (
                    <SelectItem key={c} value={c}>
                      {t(CATEGORY_LABEL[c])}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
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
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={t("remove")}
                title={t("remove")}
                onClick={() =>
                  update((s) => {
                    s.expenses.deductible = s.expenses.deductible.filter((e) => e.id !== item.id);
                  })
                }
                className="text-muted-foreground hover:text-destructive"
              >
                <Trash2Icon />
              </Button>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
      <TableFooter>
        <TableRow>
          <TableCell colSpan={4} className="font-medium">
            {t("total")}
          </TableCell>
          <TableCell className="text-right font-mono font-semibold tabular-nums">
            {money(total)}
          </TableCell>
          <TableCell />
        </TableRow>
      </TableFooter>
    </Table>
  );
}
