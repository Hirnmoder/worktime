import type { Language } from "@/domain/model";
import type { LocaleData } from "../types";
import { en } from "./en";
import { de } from "./de";
import { fr } from "./fr";
import { es } from "./es";
import { it } from "./it";
import { pt } from "./pt";
import { nl } from "./nl";
import { da } from "./da";
import { sv } from "./sv";
import { nb } from "./nb";
import { fi } from "./fi";

/** All UI languages. Add a language: create locales/xx.ts, register it here and in LANGUAGES. */
export const LOCALES: Record<Language, LocaleData> = { en, de, fr, es, it, pt, nl, da, sv, nb, fi };
