import { ArrowUpIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { TIMEFRAMES, type Timeframe } from "@/domain/model";
import { useI18n } from "@/i18n/i18n";
import { useStore } from "@/state/store";
import { TIMEFRAME_LABEL } from "./chartData";

/** Heading controls of the chart: its timeframe and, after a jump, the way back. */
export function TimeframeToggle({ onBack }: { onBack?: (() => void) | null }) {
  const { state, update } = useStore();
  const { t } = useI18n();
  return (
    <div className="flex min-w-0 grow flex-wrap items-center justify-end gap-3 max-sm:justify-between">
      {onBack && (
        <Button
          variant="outline"
          size="sm"
          onClick={onBack}
          aria-label={t("backToInputs")}
          className="order-last sm:order-first xl:hidden"
        >
          <ArrowUpIcon /> <span className="max-[374px]:hidden">{t("backToInputs")}</span>
        </Button>
      )}
      <ToggleGroup
        variant="outline"
        size="sm"
        spacing={0}
        value={[state.view.timeframe]}
        onValueChange={(v: string[]) => {
          const next = v[0] as Timeframe | undefined;
          if (next)
            update((s) => {
              s.view.timeframe = next;
            });
        }}
      >
        {TIMEFRAMES.map((tf) => (
          <ToggleGroupItem
            key={tf}
            value={tf}
            className="px-3 data-pressed:bg-primary data-pressed:text-primary-foreground"
          >
            {t(TIMEFRAME_LABEL[tf])}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </div>
  );
}
