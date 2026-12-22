import { TriangleAlertIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { usesGermanAssessment } from "@/domain/compute";
import { germanStateOfRegion, initialGermanTax } from "@/domain/model";
import { useI18n } from "@/i18n/i18n";
import { useStore } from "@/state/store";

/**
 * Warns when the holiday region and the federal state of the German tax
 * calculation differ, with a one-click fix that adopts the other side's value.
 * `fix`: what this location changes ("region" in Time, "taxState" in the tax dialog).
 */
export function RegionMismatchAlert({ fix }: { fix: "region" | "taxState" }) {
  const { state, update } = useStore();
  const { t, regionName } = useI18n();
  const taxState = (state.germanTax ?? initialGermanTax(state)).state;
  const region = state.time.region;
  // Manual holidays have no region to compare; in Time it only matters while the German calculation is on.
  if (region === "OTHER" || region === `DE-${taxState}`) return null;
  if (fix === "region" && !usesGermanAssessment(state)) return null;

  const regionLabel = regionName(region);
  const stateLabel = regionName(`DE-${taxState}`);
  const regionState = germanStateOfRegion(region);

  return (
    <div
      role="alert"
      className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
    >
      <TriangleAlertIcon className="size-4 shrink-0" />
      <span className="min-w-0 flex-1">
        {t("regionMismatch", { region: regionLabel, state: stateLabel })}
      </span>
      {fix === "region" ? (
        <Button
          variant="outline"
          size="xs"
          onClick={() =>
            update((s) => {
              s.time.region = `DE-${taxState}`;
              s.time.overrides.publicHolidays = null;
            })
          }
        >
          {t("adopt", { name: stateLabel })}
        </Button>
      ) : (
        regionState && (
          <Button
            variant="outline"
            size="xs"
            onClick={() =>
              update((s) => {
                (s.germanTax ??= initialGermanTax(s)).state = regionState;
              })
            }
          >
            {t("adopt", { name: regionLabel })}
          </Button>
        )
      )}
    </div>
  );
}
