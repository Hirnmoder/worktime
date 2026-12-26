import { Redo2Icon, Columns2Icon, Undo2Icon } from "lucide-react";
import { useEffect, useEffectEvent } from "react";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n/i18n";
import { cn } from "@/lib/utils";
import { useStore } from "@/state/store";

/** Text fields have their own undo while they are edited. */
const isTextField = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  target.matches('input:not([type="radio"], [type="checkbox"], [type="file"]), textarea');

/** Ctrl/⌘+Z takes back a change, with Shift (or Ctrl+Y) it is made again. */
function useUndoKeys(enabled: boolean) {
  const { undo, redo } = useStore();
  const onKeyDown = useEffectEvent((e: KeyboardEvent) => {
    if (!enabled || !(e.ctrlKey || e.metaKey) || e.altKey || isTextField(e.target)) return;
    const key = e.key.toLowerCase();
    const action = key === "y" || (key === "z" && e.shiftKey) ? redo : key === "z" ? undo : null;
    if (!action) return;
    e.preventDefault();
    action();
  });
  useEffect(() => {
    const listener = (e: KeyboardEvent) => onKeyDown(e);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);
}

/**
 * Undo, redo and compare: part of the sticky title row on phones, a small tab at the top
 * edge of larger screens. Always there, as comparing does not need a change first.
 */
export function EditTools({
  onCompare,
  undoKeys,
}: {
  onCompare: () => void;
  /** Whether Ctrl+Z works: not behind a question about the current figures. */
  undoKeys: boolean;
}) {
  const { undo, redo, baseline } = useStore();
  const { t } = useI18n();
  useUndoKeys(undoKeys);
  return (
    <div
      role="toolbar"
      aria-label={[t("undo"), t("redo"), t("compare")].join(", ")}
      className={cn(
        "flex gap-1 pointer-coarse:gap-2",
        "sm:fixed sm:top-0 sm:left-1/2 sm:z-40 sm:-translate-x-1/2 sm:rounded-b-xl sm:border sm:border-t-0 sm:bg-popover/95 sm:p-1 sm:shadow-lg sm:backdrop-blur",
      )}
    >
      <Button
        variant="ghost"
        size="icon"
        disabled={!undo}
        focusableWhenDisabled // the last step must not take the keyboard focus away
        onClick={() => undo?.()}
        aria-label={t("undo")}
        title={t("undo")}
      >
        <Undo2Icon />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        disabled={!redo}
        focusableWhenDisabled
        onClick={() => redo?.()}
        aria-label={t("redo")}
        title={t("redo")}
      >
        <Redo2Icon />
      </Button>
      <Button
        variant="ghost"
        onClick={onCompare}
        aria-pressed={baseline !== null}
        aria-label={t("compare")}
        title={t("compare")}
        className="aria-pressed:text-prime-cyan max-md:size-8 max-md:px-0"
      >
        <Columns2Icon /> <span className="max-md:hidden">{t("compare")}</span>
      </Button>
    </div>
  );
}
