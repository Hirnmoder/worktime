import { createContext, useContext, useMemo, type ReactNode } from "react";
import type { Language } from "@/domain/model";
import { LOCALES, type MessageKey } from "./messages";

export interface I18n {
  language: Language;
  locale: string;
  t: (key: MessageKey, vars?: Record<string, string>) => string;
  holidayName: (key: string) => string;
  regionName: (region: string) => string;
}

function createI18n(language: Language): I18n {
  const { messages, holidays, regions, intl } = LOCALES[language];
  return {
    language,
    locale: intl,
    t: (key, vars) => {
      let text = messages[key];
      if (vars)
        for (const [k, v] of Object.entries(vars)) text = text.replaceAll(`{${k}}`, () => v);
      return text;
    },
    holidayName: (key) => (holidays as Record<string, string>)[key] ?? key,
    regionName: (region) => (regions as Record<string, string>)[region] ?? region,
  };
}

const I18nContext = createContext<I18n>(createI18n("en"));

export function I18nProvider({ language, children }: { language: Language; children: ReactNode }) {
  const value = useMemo(() => createI18n(language), [language]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

// oxlint-disable-next-line react/only-export-components
export function useI18n(): I18n {
  return useContext(I18nContext);
}
