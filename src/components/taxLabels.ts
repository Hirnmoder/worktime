import type { TaxComponent } from "@/domain/germanTax";
import type { MessageKey } from "@/i18n/messages";

export const TAX_COMPONENT_LABEL: Record<TaxComponent, MessageKey> = {
  incomeTax: "taxIncome",
  soli: "taxSoli",
  churchTax: "taxChurch",
  capitalTax: "taxCapital",
  health: "taxHealth",
  care: "taxCare",
  pension: "taxPension",
  unemployment: "taxUnemployment",
};
