import { GlobeIcon } from "lucide-react";
import { useRef, useState } from "react";
import { flushSync } from "react-dom";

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
import { labelled, moneyParts } from "@/lib/format";
import { NBSP } from "@/lib/typography";
import { cn } from "@/lib/utils";
import { ACCENT, Section, SummaryBadge, useSectionCollapse } from "../Section";
import { CurrencyField } from "../CurrencyField";
import { SliderBox } from "../SliderBox";

export function SettingsSection() {
  const { state, update } = useStore();
  const { t, locale } = useI18n();
  const collapse = useSectionCollapse("settings");
  const code = state.settings.currency.trim();
  const symbol = moneyParts(0, code, locale).unit;
  const languageName = LOCALES[state.settings.language].name;
  const languageSelect = useRef<HTMLButtonElement>(null);
  // Browsers show no focus ring after a click, so the shortcut asks for one.
  const [languageMarked, setLanguageMarked] = useState(false);

  const goToLanguage = () => {
    // Collapsed content is inert: it can only be focused once the section is open.
    flushSync(() => {
      collapse.onToggle();
      setLanguageMarked(true);
    });
    const select = languageSelect.current;
    select?.focus({ preventScroll: true });
    // Scrolling waits for the opening animation (300 ms), which still clips the content.
    setTimeout(() => select?.scrollIntoView?.({ block: "nearest" }), 320);
  };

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
            <SummaryBadge
              action={{
                name: labelled(t("language"), languageName, locale),
                onClick: goToLanguage,
              }}
            >
              <GlobeIcon aria-hidden className="size-3.5" />
              <span className="font-sans">{languageName}</span>
            </SummaryBadge>
          </>
        ),
      }}
    >
      <div className="grid gap-2 sm:grid-cols-2 sm:gap-3 md:grid-cols-3">
        <div className="flex h-28 flex-col items-center justify-between rounded-2xl border bg-card px-3 pt-3 pb-4 max-sm:h-15 max-sm:flex-row max-sm:py-2">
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

        <div className="flex h-28 flex-col items-center justify-between rounded-2xl border bg-card px-3 pt-3 pb-4 max-sm:h-15 max-sm:flex-row max-sm:py-2 sm:max-md:col-span-2">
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
            <SelectTrigger
              ref={languageSelect}
              aria-label={t("language")}
              onBlur={() => setLanguageMarked(false)}
              className={cn(
                "h-11 min-w-44 scroll-my-8 text-base",
                languageMarked && "border-ring ring-3 ring-ring/50",
              )}
            >
              {/* Recognisable without reading the UI language, should it have been guessed wrong. */}
              <GlobeIcon aria-hidden />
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
