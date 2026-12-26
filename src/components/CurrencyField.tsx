import { ChevronDownIcon } from "lucide-react";
import { useMemo } from "react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { useI18n } from "@/i18n/i18n";
import { moneyParts } from "@/lib/format";

/** Common currencies offered in the picker; any other code or symbol can be typed. */
export const COMMON_CURRENCIES = [
  "EUR",
  "USD",
  "GBP",
  "JPY",
  "CHF",
  "CNY",
  "INR",
  "KRW",
  "CAD",
  "AUD",
  "NZD",
  "SEK",
  "NOK",
  "DKK",
  "PLN",
  "CZK",
  "HUF",
  "TRY",
  "BRL",
  "MXN",
  "ZAR",
  "SGD",
  "HKD",
  "ILS",
  "AED",
  "THB",
] as const;

export function CurrencyField({
  id,
  value,
  onChange,
}: {
  id: string;
  value: string;
  onChange: (currency: string) => void;
}) {
  const { t, locale } = useI18n();

  const options = useMemo(() => {
    const names = new Intl.DisplayNames(locale, { type: "currency" });
    return COMMON_CURRENCIES.map((code) => ({
      code,
      symbol: moneyParts(0, code, locale).unit ?? code,
      name: names.of(code) ?? code,
    }));
  }, [locale]);

  const symbol = moneyParts(0, value, locale).unit;

  return (
    <div className="flex items-center gap-2 max-sm:gap-1">
      {/* Symbol first, then one joined control: code input + picker button. */}
      <span
        aria-hidden
        className="min-w-6 text-right font-mono text-2xl font-semibold text-muted-foreground"
      >
        {symbol && symbol.toUpperCase() !== value.trim().toUpperCase() ? symbol : ""}
      </span>
      <div className="flex items-stretch rounded-lg shadow-xs">
        <Input
          id={id}
          value={value}
          maxLength={3}
          autoComplete="off"
          spellCheck={false}
          title={t("currencyCustom")}
          onChange={(e) => onChange(e.target.value.slice(0, 3))}
          className="h-11 w-24 pointer-coarse:h-11 rounded-r-none text-center font-mono text-2xl font-semibold tracking-widest max-sm:w-14 max-sm:px-1 max-sm:text-lg max-sm:tracking-normal focus-visible:z-10"
        />
        <DropdownMenu>
          <DropdownMenuTrigger
            aria-label={t("currencyPick")}
            className="flex w-9 items-center justify-center rounded-r-lg border border-l-0 border-input bg-input/30 text-muted-foreground hover:bg-input/60 hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            <ChevronDownIcon className="size-4" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="max-h-80 w-72">
            <DropdownMenuGroup>
              <DropdownMenuLabel className="text-xs text-muted-foreground">
                {t("currencyCustom")}
              </DropdownMenuLabel>
              {options.map((c) => (
                <DropdownMenuItem key={c.code} onClick={() => onChange(c.code)} className="gap-3">
                  <span className="w-8 text-center font-mono">{c.symbol}</span>
                  <span className="font-mono text-xs text-muted-foreground">{c.code}</span>
                  <span className="truncate">{c.name}</span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  );
}
