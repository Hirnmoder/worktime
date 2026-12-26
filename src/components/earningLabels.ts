import type { AppState, Earning, EarningType } from "@/domain/model";
import type { MessageKey } from "@/i18n/messages";

export const EARNING_TYPE_LABEL: Record<EarningType, MessageKey> = {
  job: "typeJob",
  partnerJob: "typePartnerJob",
  minijob: "typeMinijob",
  selfEmployed: "typeSelfEmployed",
  capital: "typeCapital",
  other: "typeOther",
  taxFree: "typeTaxFree",
  childBenefit: "typeChildBenefit",
};

/**
 * Display name of a source of income: its own name, or else its type (numbered if
 * there are several unnamed ones); a single unnamed one of the user is just "Earnings".
 */
export function earningName(
  e: Pick<Earning, "id" | "name" | "type">,
  state: AppState,
  t: (key: MessageKey) => string,
): string {
  const name = e.name.trim();
  if (name) return name;
  if (state.earnings.length === 1 && e.type !== "partnerJob") return t("earnings");
  const alike = state.earnings.filter((x) => x.type === e.type && !x.name.trim());
  const n = alike.findIndex((x) => x.id === e.id) + 1;
  return t(EARNING_TYPE_LABEL[e.type]) + (n > 1 ? ` ${n}` : "");
}
