import { describe, expect, it } from "vitest";
import { LANGUAGES } from "@/domain/model";
import { LOCALES, type MessageKey } from "./messages";

const placeholders = (text: string) => [...text.matchAll(/\{\w+\}/g)].map(String).toSorted();

/** Other languages also name the German term, as it stands on German forms and payslips. */
const GERMAN_TERMS: Partial<Record<MessageKey, string>> = {
  taxEstimateNote: "Lohnsteuer",
  taxClass: "Steuerklasse",
  taxClassHint: "Lohnsteuer",
  partnerIncomeHint: "Ehegattensplitting",
  hasChildrenHint: "Pflegeversicherung",
  churchTax: "Kirchensteuer",
  disability: "Grad der Behinderung",
  healthExtraRate: "Zusatzbeitrag",
  belowPrivateThreshold: "Versicherungspflichtgrenze",
  ceiling: "BBG",
  catBasePension: "Rürup-Rente",
  catRiester: "Riester-Rente",
  catWorkExpenses: "Werbungskosten",
  catSpecial: "Sonderausgaben",
  catExtraordinary: "außergewöhnliche Belastungen",
  rowWorkExpenses: "Werbungskosten",
  rowAgeRelief: "Altersentlastungsbetrag",
  rowActivePension: "Aktivrente",
  rowSingleParent: "Entlastungsbetrag für Alleinerziehende",
  rowTotalIncome: "Gesamtbetrag der Einkünfte",
  rowPensionDeduction: "Altersvorsorgeaufwendungen",
  rowOtherSpecial: "Sonderausgaben",
  rowExtraordinary: "außergewöhnliche Belastungen",
  rowTaxable: "zu versteuerndes Einkommen",
  rowChildAllowance: "Kinderfreibetrag",
  infoSickPay: "Krankengeld",
  infoCommute: "Entfernungspauschale",
  infoWorkNote: "Arbeitnehmer-Pauschbetrag",
  infoChildNote: "Kinderfreibetrag",
  infoLumpSum: "Pauschbetrag",
  infoSpecialNote: "Sonderausgaben-Pauschbetrag",
  taxSoli: "Soli",
  typeChildBenefit: "Kindergeld",
  minijobLimit: "Minijob-Grenze",
  midijobNote: "Übergangsbereich",
  rowPartialExemption: "Teilfreistellung",
  rowSaverAllowance: "Sparer-Pauschbetrag",
  capitalFavourable: "Günstigerprüfung",
  rowFlatTax: "Abgeltungsteuer",
};

describe.each(LANGUAGES)("texts in %s", (language) => {
  const keys = Object.keys(LOCALES.en.messages) as MessageKey[];
  const { messages } = LOCALES[language];

  it("have the same placeholders as the English ones", () => {
    const of = (all: Record<MessageKey, string>) =>
      Object.fromEntries(keys.map((key) => [key, placeholders(all[key])]));
    expect(of(messages)).toEqual(of(LOCALES.en.messages));
  });

  it.skipIf(language === "de")("name the German tax terms in parentheses", () => {
    const missing = Object.entries(GERMAN_TERMS).filter(
      ([key, term]) => !messages[key as MessageKey].includes(`(${term})`),
    );
    expect(missing).toEqual([]);
  });
});
