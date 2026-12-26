import { useEffect, type RefObject } from "react";

/** iOS sends no click for a tap on something that is not clickable. */
const NO_CLICK_MS = 400;

/**
 * Ends the editing of a field by a tap outside of it, which accepts the text. The mouse
 * needs no help: pressing it elsewhere takes the focus off the field. Phones do not always
 * do that. The field is left only after the tap has reached its target, because accepting
 * may change the layout, and the tap would land on something else.
 */
export function useAcceptOutside(field: RefObject<HTMLElement | null>, editing: boolean): void {
  useEffect(() => {
    if (!editing) return undefined;
    let outside = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const accept = () => {
      clearTimeout(timer);
      if (!outside) return;
      outside = false;
      if (field.current === document.activeElement) field.current?.blur();
    };
    const onDown = (e: globalThis.PointerEvent) => {
      clearTimeout(timer);
      outside =
        e.pointerType !== "mouse" &&
        e.target instanceof Node &&
        !(field.current?.contains(e.target) ?? true);
    };
    const onUp = () => {
      if (outside) timer = setTimeout(accept, NO_CLICK_MS);
    };
    // A scroll gesture: the field stays open.
    const onCancel = () => {
      outside = false;
    };
    document.addEventListener("pointerdown", onDown, true);
    document.addEventListener("pointerup", onUp, true);
    document.addEventListener("pointercancel", onCancel, true);
    document.addEventListener("click", accept);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("pointerdown", onDown, true);
      document.removeEventListener("pointerup", onUp, true);
      document.removeEventListener("pointercancel", onCancel, true);
      document.removeEventListener("click", accept);
    };
  }, [field, editing]);
}
