import type { RegionId } from "@/domain/holidays";
import type { holidays, messages } from "./locales/en";

export type MessageKey = keyof typeof messages;
export type Messages = Record<MessageKey, string>;
export type HolidayKey = keyof typeof holidays;

/** Names of the entries in the examples. */
export interface SampleNames {
  rent: string;
  groceries: string;
  insurance: string;
  subscriptions: string;
  phone: string;
  car: string;
  etf: string;
  emergency: string;
  vacation: string;
  transport: string;
  laptop: string;
  /** Swiss private pension (Säule 3a). */
  pillar3a: string;
}

/** Everything language-specific: UI strings, holiday and region names, sample data. */
export interface LocaleData {
  /** Native name, shown in the language picker. */
  name: string;
  /** BCP 47 locale for number and date formatting. */
  intl: string;
  messages: Messages;
  holidays: Record<HolidayKey, string>;
  /** Region names; "OTHER" is labelled by the message regionOther. */
  regions: Record<Exclude<RegionId, "OTHER">, string>;
  samples: SampleNames;
}
