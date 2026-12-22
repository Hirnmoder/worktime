import { useState, type ComponentProps } from "react";
import { Input } from "@/components/ui/input";
import { useI18n } from "@/i18n/i18n";
import { decimalSeparator, formatNumber, parseNumber } from "@/lib/format";
import { cn } from "@/lib/utils";

/**
 * Text input for locale-formatted numbers. Shows the formatted value; while
 * focused the user edits freely and the value is committed on blur or Enter.
 */
export function NumberField({
  value,
  onCommit,
  min = 0,
  max = Number.POSITIVE_INFINITY,
  decimals = 2,
  grouping = true,
  className,
  ...props
}: Omit<ComponentProps<"input">, "value" | "onChange"> & {
  value: number;
  onCommit: (value: number) => void;
  min?: number;
  max?: number;
  decimals?: number;
  /** Thousands separators in the displayed value (off for years). */
  grouping?: boolean;
}) {
  const { locale } = useI18n();
  const [draft, setDraft] = useState<string | null>(null);

  const editText = formatNumber(value, locale, decimals, false, 0);

  function commit() {
    if (draft === null) return;
    setDraft(null);
    // Untouched text may be a rounded display of the value; it must not replace it.
    if (draft === editText) return;
    const parsed = parseNumber(draft, decimalSeparator(locale));
    if (parsed !== undefined && parsed !== value) onCommit(Math.min(max, Math.max(min, parsed)));
  }

  return (
    <Input
      inputMode="decimal"
      autoComplete="off"
      value={draft ?? formatNumber(value, locale, decimals, grouping, 0)}
      onFocus={(e) => {
        setDraft(editText);
        requestAnimationFrame(() => e.target.select());
      }}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") {
          setDraft(null);
          e.currentTarget.blur();
        }
      }}
      className={cn("text-right font-mono tabular-nums", className)}
      {...props}
    />
  );
}
