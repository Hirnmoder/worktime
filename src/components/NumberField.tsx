import { useRef, useState, type ComponentProps } from "react";
import { Input } from "@/components/ui/input";
import { useI18n } from "@/i18n/i18n";
import { decimalSeparator, formatNumber, parseNumber } from "@/lib/format";
import { useAcceptOutside } from "@/lib/useAcceptOutside";
import { cn } from "@/lib/utils";

/**
 * Text input for locale-formatted numbers. Shows the formatted value; while
 * focused the user edits freely; leaving the field or Enter accepts the text, Escape
 * restores the value.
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
  const field = useRef<HTMLInputElement>(null);
  /** Set by Escape: the blur that follows must not accept the text. */
  const cancelled = useRef(false);
  /** The text when the editing began: the value may change meanwhile. */
  const untouched = useRef("");
  useAcceptOutside(field, draft !== null);

  const editText = formatNumber(value, locale, decimals, false, 0);

  function commit() {
    if (draft === null) return;
    setDraft(null);
    if (cancelled.current) return;
    // Untouched text may be a rounded display of the value; it must not replace it.
    if (draft === untouched.current) return;
    const parsed = parseNumber(draft, decimalSeparator(locale));
    if (parsed !== undefined && parsed !== value) onCommit(Math.min(max, Math.max(min, parsed)));
  }

  return (
    <Input
      ref={field}
      inputMode="decimal"
      enterKeyHint="done"
      autoComplete="off"
      value={draft ?? formatNumber(value, locale, decimals, grouping, 0)}
      onFocus={(e) => {
        cancelled.current = false;
        untouched.current = editText;
        setDraft(editText);
        // After the click, which would place the cursor; but never what is typed already.
        requestAnimationFrame(() => {
          if (e.target.value === untouched.current) e.target.select();
        });
      }}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") {
          // The first Escape only takes back the text; it does not close the dialog around it.
          if (draft !== null && draft !== untouched.current) e.stopPropagation();
          cancelled.current = true;
          e.currentTarget.blur();
        }
      }}
      className={cn("text-right font-mono tabular-nums", className)}
      {...props}
    />
  );
}
