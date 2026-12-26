import { CopyPlusIcon, Trash2Icon } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Table, TableCell, TableFooter, TableRow } from "@/components/ui/table";
import { useI18n } from "@/i18n/i18n";

/**
 * Table of editable items. Where it is too narrow for all columns (phones,
 * popups), each row becomes a card; see `.item-table` in index.css. Cells take
 * their caption there from `data-label` and their place from `data-cell`:
 * "name", "wide" (a full line), "total", "actions"; others go two to a line.
 */
export function ItemTable({ children }: { children: ReactNode }) {
  return (
    <div className="item-table">
      <Table>{children}</Table>
    </div>
  );
}

export function ItemTotal({
  label,
  value,
  colSpan,
}: {
  label: string;
  value: string;
  colSpan: number;
}) {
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

/**
 * Removes a row and moves the keyboard focus to the same button of the next one, or to the
 * button that adds one if there is none left.
 */
function removeRow(button: HTMLElement, onRemove: () => void) {
  const row = button.closest("tr");
  const next = row?.nextElementSibling ?? row?.previousElementSibling;
  const add = button
    .closest("[role=tabpanel], [role=dialog]")
    ?.querySelector<HTMLElement>("[data-add-item]");
  onRemove();
  (next?.querySelector<HTMLElement>("[data-remove]") ?? add)?.focus({ preventScroll: true });
}

/** Last cell of a row: duplicates or removes the item. */
export function ItemActions({
  name,
  onDuplicate,
  onRemove,
}: {
  /** Of the item, to tell the buttons of the rows apart. */
  name: string;
  onDuplicate: () => void;
  onRemove: () => void;
}) {
  const { t } = useI18n();
  return (
    <TableCell data-cell="actions">
      <span className="flex justify-end pointer-coarse:gap-3">
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={`${t("duplicate")}: ${name}`}
          title={t("duplicate")}
          onClick={onDuplicate}
          className="text-muted-foreground"
        >
          <CopyPlusIcon />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          data-remove=""
          aria-label={`${t("remove")}: ${name}`}
          title={t("remove")}
          onClick={(e) => removeRow(e.currentTarget, onRemove)}
          className="text-muted-foreground hover:text-destructive"
        >
          <Trash2Icon />
        </Button>
      </span>
    </TableCell>
  );
}
