import type { RefObject } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useI18n } from "@/i18n/i18n";
import { useStore } from "@/state/store";

/** Asks which side of the comparison to go on with. */
export function EndComparisonDialog({
  open,
  onOpenChange,
  chart,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Gets the focus if the button that opened this is gone. */
  chart: RefObject<HTMLElement | null>;
}) {
  const { endComparison, baseline } = useStore();
  const { t } = useI18n();
  const keep = (side: "before" | "now") => {
    endComparison(side);
    onOpenChange(false);
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="sm:max-w-md"
        finalFocus={() => {
          if (baseline) return true;
          chart.current?.focus({ preventScroll: true });
          return false;
        }}
      >
        <DialogHeader>
          <DialogTitle>{t("compareEndTitle")}</DialogTitle>
          <DialogDescription>{t("compareEndText")}</DialogDescription>
        </DialogHeader>
        <DialogFooter className="sm:flex-wrap">
          <DialogClose render={<Button variant="ghost" />}>{t("cancel")}</DialogClose>
          <Button variant="outline" onClick={() => keep("before")}>
            {t("compareKeepBefore")}
          </Button>
          <Button variant="outline" onClick={() => keep("now")}>
            {t("compareKeepNow")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
