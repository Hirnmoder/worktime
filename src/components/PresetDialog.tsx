import { useState } from "react";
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
import { DEMOS, createDemo, startDemo, type DemoId } from "@/domain/demos";
import { useI18n } from "@/i18n/i18n";
import type { MessageKey } from "@/i18n/messages";
import { useStore } from "@/state/store";

const TEXT: Record<DemoId, [title: MessageKey, description: MessageKey]> = {
  bavaria: ["demoBavaria", "demoBavariaText"],
  fourDays: ["demoFourDays", "demoFourDaysText"],
  switzerland: ["demoSwitzerland", "demoSwitzerlandText"],
  austria: ["demoAustria", "demoAustriaText"],
  simple: ["demoSimple", "demoSimpleText"],
  blank: ["demoBlank", "demoBlankText"],
};

/** Replaces the data with one of the examples, or starts without any. */
export function PresetDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { replace } = useStore();
  const { t, language } = useI18n();
  const [selected, setSelected] = useState<DemoId>(() => startDemo());
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t("presetsTitle")}</DialogTitle>
          <DialogDescription>{t("presetsConfirm")}</DialogDescription>
        </DialogHeader>
        <div role="radiogroup" aria-label={t("presetsTitle")} className="grid gap-2 sm:grid-cols-2">
          {DEMOS.map((id) => {
            const [title, description] = TEXT[id];
            return (
              <label
                key={id}
                className="flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 transition-colors hover:bg-muted/50 has-checked:border-primary has-checked:bg-primary/10 has-focus-visible:ring-3 has-focus-visible:ring-ring/50"
              >
                <input
                  type="radio"
                  name="demo"
                  aria-label={t(title)}
                  aria-describedby={`demo-${id}`}
                  checked={selected === id}
                  onChange={() => setSelected(id)}
                  className="mt-0.5 size-4 shrink-0 accent-primary outline-none"
                />
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="font-medium">{t(title)}</span>
                  <span id={`demo-${id}`} className="text-xs text-muted-foreground">
                    {t(description)}
                  </span>
                </span>
              </label>
            );
          })}
        </div>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>{t("cancel")}</DialogClose>
          <Button
            variant="destructive"
            onClick={() => {
              // Keep the chosen UI language, so the sample entries match it.
              replace(createDemo(selected, language));
              onOpenChange(false);
            }}
          >
            {t("presetsReplace")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
