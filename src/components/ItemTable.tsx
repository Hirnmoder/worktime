import type { ReactNode } from "react";
import { Table, TableCell, TableFooter, TableRow } from "@/components/ui/table";

/**
 * Table of editable items. Where it is too narrow for all columns (phones,
 * popups), each row becomes a card; see `.item-table` in index.css. Cells take
 * their caption there from `data-label` and their place from `data-cell`:
 * "name", "wide" (a full line), "total", "remove"; others go two to a line.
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
