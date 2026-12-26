import { useId, useRef, useState } from "react";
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
import { cn } from "@/lib/utils";
import { loadLastPreset, useStore, type Placement } from "@/state/store";

export const PRESET_TEXT: Record<DemoId, [title: MessageKey, description: MessageKey]> = {
  bavaria: ["demoBavaria", "demoBavariaText"],
  fourDays: ["demoFourDays", "demoFourDaysText"],
  switzerland: ["demoSwitzerland", "demoSwitzerlandText"],
  austria: ["demoAustria", "demoAustriaText"],
  simple: ["demoSimple", "demoSimpleText"],
  blank: ["demoBlank", "demoBlankText"],
};

/** The examples to choose from; `own` stands for keeping one's own figures. */
export function PresetList({
  selected,
  onSelect,
  own = false,
  brief = false,
}: {
  selected: DemoId | "own";
  onSelect: (id: DemoId | "own") => void;
  own?: boolean;
  /** On phones only the chosen one is described, which keeps the list short. */
  brief?: boolean;
}) {
  const { t } = useI18n();
  const name = useId();
  const options = [
    ...(own ? [{ id: "own" as const, title: t("guideKeep"), text: t("guideKeepText") }] : []),
    ...DEMOS.map((id) => ({ id, title: t(PRESET_TEXT[id][0]), text: t(PRESET_TEXT[id][1]) })),
  ];
  return (
    <div
      role="radiogroup"
      aria-label={t("presetsTitle")}
      className="grid content-start gap-2 sm:grid-cols-2"
    >
      {options.map(({ id, title, text }) => (
        <label
          key={id}
          className="flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 transition-colors hover:bg-muted/50 has-checked:border-primary has-checked:bg-primary/10 has-focus-visible:ring-3 has-focus-visible:ring-ring/50"
        >
          <input
            type="radio"
            name={name}
            aria-label={title}
            aria-describedby={`${name}-${id}`}
            checked={selected === id}
            onChange={() => onSelect(id)}
            className="mt-0.5 size-4 shrink-0 accent-primary outline-none"
          />
          <span className="flex min-w-0 flex-col gap-0.5">
            <span className="font-medium">{title}</span>
            <span
              id={`${name}-${id}`}
              className={cn(
                "text-xs text-muted-foreground",
                brief && selected !== id && "max-sm:sr-only",
              )}
            >
              {text}
            </span>
          </span>
        </label>
      ))}
    </div>
  );
}

/**
 * Asks before a preset replaces the user's own figures. While comparing, it asks which
 * side to replace, and the other side stays.
 */
export function ReplaceDialog({
  preset,
  sides = ["before", "now"],
  onClose,
  onReplace,
}: {
  /** The chosen preset; null = closed. */
  preset: DemoId | null;
  /** The sides of a comparison that can be replaced. */
  sides?: readonly ("before" | "now")[];
  onClose: () => void;
  onReplace: (place: Placement) => void;
}) {
  const { baseline } = useStore();
  const { t } = useI18n();
  // Keeps its content while it closes.
  const [shown, setShown] = useState({ preset, comparing: baseline !== null });
  if (preset !== null && (preset !== shown.preset || shown.comparing !== (baseline !== null)))
    setShown({ preset, comparing: baseline !== null });
  const name = shown.preset ? t(PRESET_TEXT[shown.preset][0]) : "";
  return (
    <Dialog open={preset !== null} onOpenChange={(open) => !open && onClose()}>
      {/* Wide enough for the three buttons in one row in every language. */}
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>
            {t(shown.comparing ? "presetsSideTitle" : "presetsReplaceTitle")}
          </DialogTitle>
          <DialogDescription>
            {t(shown.comparing ? "presetsSideText" : "presetsConfirm", { name })}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="sm:flex-wrap">
          <DialogClose render={<Button variant="ghost" />}>{t("cancel")}</DialogClose>
          {shown.comparing ? (
            sides.map((side) => (
              <Button key={side} variant="outline" onClick={() => onReplace(side)}>
                {t(side === "before" ? "presetsSideBefore" : "presetsSideNow")}
              </Button>
            ))
          ) : (
            <>
              <Button variant="outline" onClick={() => onReplace("now")}>
                {t("presetsReplace")}
              </Button>
              <Button onClick={() => onReplace("beside")}>{t("presetsCompare")}</Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Replaces the data with one of the examples, or starts without any. */
export function PresetDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useI18n();
  const popup = useRef<HTMLDivElement>(null);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* Focusing the chosen preset would open small screens scrolled past the title. */}
      <DialogContent
        ref={popup}
        initialFocus={popup}
        sheet
        className="max-sm:grid-rows-[auto_1fr_auto] max-sm:pb-0 sm:max-w-2xl"
      >
        <DialogHeader>
          <DialogTitle>{t("presetsTitle")}</DialogTitle>
          <DialogDescription>{t("presetsIntro")}</DialogDescription>
        </DialogHeader>
        {/* Starts over each time the dialog is opened. */}
        <PresetChooser onDone={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function PresetChooser({ onDone }: { onDone: () => void }) {
  const { replace, preset, baseline } = useStore();
  const { t, language } = useI18n();
  // The one in use, else the one used last, else the one that suits the visitor.
  const [selected, setSelected] = useState<DemoId>(() => preset ?? loadLastPreset() ?? startDemo());
  const [asking, setAsking] = useState(false);

  function apply(place: Placement = "now") {
    // Keep the chosen UI language, so the sample entries match it.
    replace(createDemo(selected, language), { place, preset: selected });
    setAsking(false);
    onDone();
  }

  return (
    <>
      <PresetList brief selected={selected} onSelect={(id) => id !== "own" && setSelected(id)} />
      <DialogFooter className="max-sm:sticky max-sm:bottom-0 max-sm:flex-row max-sm:justify-between max-sm:mb-0 max-sm:rounded-none max-sm:bg-popover max-sm:pb-[max(1rem,env(safe-area-inset-bottom))]">
        <DialogClose render={<Button variant="outline" />}>{t("cancel")}</DialogClose>
        {/* Only the user's own figures are worth a question, or which side is meant. */}
        <Button onClick={() => (preset && !baseline ? apply() : setAsking(true))}>
          {t("presetUse")}
        </Button>
      </DialogFooter>
      <ReplaceDialog
        preset={asking ? selected : null}
        onClose={() => setAsking(false)}
        onReplace={apply}
      />
    </>
  );
}
