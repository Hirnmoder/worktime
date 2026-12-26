import { PlusIcon, UsersIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { addPartnerJob, isHousehold, isJointlyAssessed } from "@/domain/compute";
import { initialGermanTax, type AppState } from "@/domain/model";
import { useI18n } from "@/i18n/i18n";
import type { MessageKey } from "@/i18n/messages";
import { cn } from "@/lib/utils";
import { useStore } from "@/state/store";

/** Whose figures these are and how they are taxed: null if they are only the user's. */
export function householdMode(state: AppState, t: (key: MessageKey) => string): string | null {
  if (!isHousehold(state)) return null;
  if (!state.taxAuto) return t("household");
  return `${t("household")} · ${t(isJointlyAssessed(state) ? "householdJoint" : "householdSeparate")}`;
}

/** Small label next to a chart: the figures are those of two people. */
export function HouseholdBadge({
  state,
  className,
  beside,
}: {
  state: AppState;
  className?: string;
  /** Two short lines, for one of two charts; the right one has the icon on the other side. */
  beside?: "left" | "right";
}) {
  const { t } = useI18n();
  const mode = householdMode(state, t);
  if (!mode) return null;
  const [who, how] = beside ? mode.split(" · ") : [mode];
  return (
    <span
      className={cn(
        "inline-flex max-w-full flex-col items-center text-center text-xs text-muted-foreground",
        className,
      )}
    >
      <span className="flex max-w-full items-center justify-center gap-1.5">
        <UsersIcon
          aria-hidden
          className={cn("size-3.5 shrink-0", beside === "right" && "order-last")}
        />
        <span className="min-w-0 text-balance">{who}</span>
      </span>
      {how && <span className="max-w-full hyphens-auto wrap-anywhere">{how}</span>}
    </span>
  );
}

/**
 * Says whether the income of one or of two people counts and how it is taxed, with the way
 * to change it. Nothing for a single person, where there is no doubt.
 */
export function HouseholdNote({ taxOnly = false }: { taxOnly?: boolean }) {
  const { state, update } = useStore();
  const { t } = useI18n();
  const household = isHousehold(state);
  const filing = state.taxAuto ? state.germanTax?.filing : undefined;
  if (!household && filing !== "married") return null;
  const joint = isJointlyAssessed(state);
  const texts: MessageKey[] = household
    ? [
        ...(taxOnly ? [] : (["householdNote"] as const)),
        ...(filing ? ([joint ? "householdJointNote" : "householdSeparateNote"] as const) : []),
        ...(filing === "singleParent" ? (["householdSingleParent"] as const) : []),
      ]
    : ["ownIncomeNote"];
  if (texts.length === 0) return null;
  return (
    <div
      role="note"
      className="flex items-start gap-3 rounded-xl border bg-muted/40 px-3 py-2.5 text-xs text-muted-foreground"
    >
      <UsersIcon aria-hidden className="mt-px size-4 shrink-0 text-foreground" />
      <div className="flex min-w-0 flex-col items-start gap-1">
        <span className="text-sm font-medium text-foreground">
          {householdMode(state, t) ?? t("ownIncome")}
        </span>
        {texts.map((key) => (
          <p key={key}>{t(key)}</p>
        ))}
        {household && filing && !joint && (
          <Button
            variant="outline"
            size="sm"
            className="mt-1 h-auto min-h-7 max-w-full py-1 text-foreground whitespace-normal"
            onClick={() =>
              update((s) => {
                const g = (s.germanTax ??= initialGermanTax(s));
                g.filing = "married";
                g.taxClass = 4;
              })
            }
          >
            {t("householdAssessJointly")}
          </Button>
        )}
        {!household && (
          <Button
            variant="outline"
            size="sm"
            className="mt-1 h-auto min-h-7 max-w-full py-1 text-foreground whitespace-normal"
            onClick={() => update(addPartnerJob)}
          >
            <PlusIcon /> {t("addPartnerJob")}
          </Button>
        )}
      </div>
    </div>
  );
}
