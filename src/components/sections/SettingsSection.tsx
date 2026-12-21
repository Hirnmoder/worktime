import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { LOCALES } from "@/i18n/messages";
import { LANGUAGES } from "@/domain/model";
import { useI18n } from "@/i18n/i18n";
import { useStore } from "@/state/store";
import { NBSP, moneyParts } from "@/lib/format";
import { ACCENT, Section, SummaryBadge, useSectionCollapse } from "../Section";
import { CurrencyField } from "../CurrencyField";
import { SliderBox } from "../SliderBox";

export function SettingsSection() {
  const { state, update } = useStore();
  const { t, locale } = useI18n();
  const collapse = useSectionCollapse("settings");
  const code = state.settings.currency.trim();
  const symbol = moneyParts(0, code, locale).unit;

  return (
    <Section
      title={t("settings")}
      accent={ACCENT.settings}
      collapse={{
        ...collapse,
        summary: (
          <>
            <SummaryBadge>
              {[symbol, code].filter((x, i, all) => x && all.indexOf(x) === i).join(NBSP)}
            </SummaryBadge>
            <SummaryBadge>{state.settings.year}</SummaryBadge>
          </>
        ),
      }}
    >
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        <div className="flex h-28 flex-col items-center justify-between rounded-2xl border bg-card px-3 pt-3 pb-4">
          <Label
            htmlFor="currency"
            className="text-xs tracking-wide text-muted-foreground uppercase"
          >
            {t("currency")}
          </Label>
          <CurrencyField
            id="currency"
            value={state.settings.currency}
            onChange={(currency) =>
              update((s) => {
                s.settings.currency = currency;
              })
            }
          />
        </div>

        <SliderBox
          size="sm"
          label={t("year")}
          value={state.settings.year}
          min={2000}
          max={2040}
          hardMax={2200}
          step={1}
          accent={ACCENT.settings}
          format={(v) => ({ value: String(Math.round(v)) })}
          onChange={(v) =>
            update((s) => {
              s.settings.year = Math.round(v);
            })
          }
        />

        <div className="col-span-2 flex h-28 flex-col items-center justify-between rounded-2xl border bg-card px-3 pt-3 pb-4 md:col-span-1">
          <span className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
            {t("language")}
          </span>
          <Select
            items={Object.fromEntries(LANGUAGES.map((l) => [l, LOCALES[l].name]))}
            value={state.settings.language}
            onValueChange={(v) => {
              if (v)
                update((s) => {
                  s.settings.language = v;
                });
            }}
          >
            <SelectTrigger aria-label={t("language")} className="h-11 min-w-44 text-base">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {LANGUAGES.map((lang) => (
                <SelectItem key={lang} value={lang} lang={lang}>
                  {LOCALES[lang].name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
    </Section>
  );
}
