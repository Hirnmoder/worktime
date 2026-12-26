import { Link2Icon, Unlink2Icon } from "lucide-react";
import {
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import { cn } from "@/lib/utils";
import type { AppState } from "@/domain/model";
import { useI18n } from "@/i18n/i18n";
import { decimalSeparator, formatNumber, parseNumber, type Parts } from "@/lib/format";
import { useAcceptOutside } from "@/lib/useAcceptOutside";
import { useStore } from "@/state/store";
import { InfoPopover } from "./InfoPopover";

export interface SliderBoxProps {
  label: string;
  value: number;
  onChange: (value: number) => void;
  /** Default visible range; grows automatically when the value exceeds it. */
  max: number;
  min?: number;
  /** Absolute upper limit (e.g. 24 hours per day); typed values are clamped to it. */
  hardMax?: number;
  /** Drag/keyboard step. Defaults to a "nice" step for the visible range. */
  step?: number;
  format: (value: number) => Parts;
  /** Accent colour (CSS colour, e.g. "var(--prime-cyan)"). */
  accent: string;
  /** Shows the link toggle. Linked = calculated from other inputs. */
  link?: { linked: boolean; onToggle: () => void };
  /** Small text under the value. */
  hint?: ReactNode;
  /** Details behind an info icon (e.g. the list of holidays). */
  info?: ReactNode;
  /** Extra button in the top-right corner (e.g. a gear for detailed settings). */
  action?: { label: string; icon: ReactNode; onClick: () => void };
  /** Replaces the unit with a small switch between units (e.g. % / €). */
  units?: {
    label: string;
    value: string;
    options: { value: string; label: string }[];
    onChange: (value: string) => void;
  };
  /** "sm" for compact settings rows. */
  size?: "default" | "sm";
  /** Less important: phones only show it on request (see SliderGrid). */
  secondary?: boolean;
  className?: string;
}

const DRAG_THRESHOLD_PX = 4;
/** Fingers are less precise, and a swipe that is not clearly sideways is a scroll. */
const TOUCH_THRESHOLD_PX = 10;
const TOUCH_SIDEWAYS_RATIO = 1.5;
const FINE_FACTOR = 10;

/** Rounds up to a "nice" number (1, 1.5, 2, 2.5, 3, 4, 5, 6, 8 × 10^n). */
export function niceCeil(x: number): number {
  if (x <= 0) return 1;
  const magnitude = 10 ** Math.floor(Math.log10(x));
  for (const m of [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) {
    if (m * magnitude >= x - 1e-9) return m * magnitude;
  }
  return 10 * magnitude;
}

/** A 1/2/5 × 10^n step close to `x`. */
export function niceStep(x: number): number {
  if (x <= 0) return 1;
  const magnitude = 10 ** Math.floor(Math.log10(x));
  const m = x / magnitude;
  return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * magnitude;
}

/** Number of decimals needed to represent `step` exactly (0.25 → 2, 0.5 → 1, 10 → 0). */
export function decimalsOf(step: number): number {
  let d = 0;
  while (d < 10 && Math.abs(Math.round(step * 10 ** d) - step * 10 ** d) > 1e-9) d++;
  return d;
}

function prefersReducedMotion(): boolean {
  return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * The number to display: eases towards `target` frame by frame (so values that
 * change because of *other* sliders glide), while `jump` sets it immediately
 * (for changes made on this slider itself).
 */
function useAnimatedNumber(target: number, resetKey?: string): [number, (v: number) => void] {
  const [shown, setShown] = useState(target);
  // A new scale (e.g. % → €) is not a change of the value: jump instead of easing
  // across orders of magnitude. Adjusting state during render avoids a stale frame.
  const [key, setKey] = useState(resetKey);
  if (key !== resetKey) {
    setKey(resetKey);
    setShown(target);
  }

  useEffect(() => {
    if (Object.is(shown, target)) return undefined;
    const frame = requestAnimationFrame(() => {
      // Jump straight to/from "not available" (NaN) values; there is nothing to ease.
      if (!Number.isFinite(shown) || !Number.isFinite(target) || prefersReducedMotion()) {
        return setShown(target);
      }
      const next = shown + (target - shown) * 0.28;
      const done = Math.abs(target - next) <= Math.max(Math.abs(target) * 1e-4, 1e-6);
      setShown(done ? target : next);
    });
    return () => cancelAnimationFrame(frame);
  }, [shown, target]);

  return [Number.isFinite(target) ? shown : target, setShown];
}

function joinParts({ value, unit, unitFirst }: Parts): string {
  return (unitFirst ? [unit, value] : [value, unit]).filter(Boolean).join(" ");
}

interface DragState {
  pointerId: number;
  touch: boolean;
  startX: number;
  startY: number;
  lastX: number;
  width: number;
  max: number;
  /** Unsnapped running value, so small (and Shift) moves accumulate. */
  raw: number;
  active: boolean;
  /** The value at the start and the one asked for last. */
  from: number;
  asked: number;
  /** The app has answered the first change, maybe with a figure that means something else. */
  answered: boolean;
  /** The unit that the scale is in. */
  unit?: string;
  /** All data before the drag, in case the browser takes the gesture over for scrolling. */
  before: AppState;
}

export function SliderBox({
  label,
  value,
  onChange,
  max,
  min = 0,
  hardMax = Number.POSITIVE_INFINITY,
  step: stepProp,
  format,
  accent,
  link,
  hint,
  info,
  action,
  units,
  size = "default",
  secondary = false,
  className,
}: SliderBoxProps) {
  const { t, locale } = useI18n();
  const { state, update } = useStore();
  const labelId = useId();
  const slider = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const drag = useRef<DragState | null>(null);
  /** A touch that has not moved so far: lifting the finger is a tap. */
  const tap = useRef(false);
  /** The text when the editing began: the value may change meanwhile. */
  const untouched = useRef("");
  /** The link button was pressed to finish typing, not to link. */
  const finishing = useRef(false);
  const [dragMax, setDragMax] = useState<number | null>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  useAcceptOutside(field, editing);

  // Visible range: frozen while dragging so the scale does not move under the pointer.
  const topFor = () => Math.min(hardMax, value > max ? niceCeil(value * 1.25) : max);
  const rangeMax = dragMax ?? topFor();
  const stepFor = (top: number) => stepProp ?? niceStep((top - min) / 200);
  const step = stepFor(rangeMax);
  // Shift always slows the drag down; it only refines the step for sliders without an
  // explicit step (an explicit step such as "1 day" must stay valid).
  const fineStepFor = (top: number) => stepProp ?? stepFor(top) / FINE_FACTOR;
  /** NaN means "not available" (e.g. pay per hour with zero work hours). */
  const unavailable = !Number.isFinite(value);

  const [shown, jumpTo] = useAnimatedNumber(value, units?.value);
  const cornerIcons = Math.max(info ? 1 : 0, (action ? 1 : 0) + (link ? 1 : 0));

  const fill = rangeMax > min ? Math.min(1, Math.max(0, (shown - min) / (rangeMax - min))) : 0;
  const parts: Parts = unavailable ? { value: "—" } : format(shown);
  const unit = parts.unit && (
    <span className="font-sans text-base font-medium text-muted-foreground">{parts.unit}</span>
  );
  // Shrinks long values to the width of the box: 1ch = 0.6em in the mono font, next
  // to the padding and the unit (or the wider unit switch).
  const fitWidth = `calc((100cqi - ${units ? 7 : 4}rem) / ${(0.6 * Math.max(1, parts.value.length)).toFixed(1)})`;
  const valueText = unavailable ? "—" : joinParts(format(value));

  function emit(next: number) {
    if (next === value || !Number.isFinite(next)) return;
    jumpTo(next);
    onChange(next);
  }

  function snap(v: number, s: number, top: number): number {
    const clamped = Math.min(top, Math.max(min, v));
    return Number((Math.round(clamped / s) * s).toFixed(decimalsOf(s)));
  }

  function onPointerDown(e: PointerEvent<HTMLDivElement>) {
    // A second finger must not take over a drag, nor start one next to it.
    if (drag.current?.active || (e.pointerType === "touch" && !e.isPrimary)) return;
    tap.current = false;
    if (editing || unavailable || e.button !== 0) return;
    if ((e.target as HTMLElement).closest("button")) return;
    const touch = e.pointerType === "touch" || e.pointerType === "pen";
    tap.current = touch;
    drag.current = {
      pointerId: e.pointerId,
      touch,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      width: e.currentTarget.getBoundingClientRect().width || 1,
      max: rangeMax,
      raw: value,
      active: false,
      from: value,
      asked: value,
      answered: false,
      unit: units?.value,
      before: state,
    };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  }

  function onPointerMove(e: PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d || d.pointerId !== e.pointerId) return;
    if (!d.active) {
      const dx = Math.abs(e.clientX - d.startX);
      const dy = Math.abs(e.clientY - d.startY);
      if (d.touch) {
        if (Math.max(dx, dy) < TOUCH_THRESHOLD_PX) return;
        tap.current = false;
        if (dx < dy * TOUCH_SIDEWAYS_RATIO) {
          drag.current = null; // a scroll
          return;
        }
        d.lastX = e.clientX; // the value starts moving here, without a jump
      } else if (dx < DRAG_THRESHOLD_PX) return;
      d.active = true;
      setDragMax(d.max);
    }
    // Relative drag: the value moves with the pointer from where it was, it never jumps.
    // One box width corresponds to the whole visible range.
    const dx = e.clientX - d.lastX;
    d.lastX = e.clientX;
    if (units?.value !== d.unit) {
      // The figure has changed to another unit: go on from there, on the new scale.
      d.unit = units?.value;
      d.max = topFor();
      d.raw = value;
      d.answered = true;
      setDragMax(d.max);
    } else if (!d.answered && value !== d.from) {
      // E.g. a tax share that has become a rate after deductions: go on from there. Only
      // once, as later differences are limits or jumps that the drag has to get past.
      d.answered = true;
      if (Math.abs(value - d.asked) > stepFor(d.max)) d.raw += value - d.asked;
    }
    const speed = e.shiftKey ? 1 / FINE_FACTOR : 1;
    d.raw = Math.min(d.max, Math.max(min, d.raw + (dx / d.width) * (d.max - min) * speed));
    d.asked = snap(d.raw, e.shiftKey ? fineStepFor(d.max) : stepFor(d.max), d.max);
    emit(d.asked);
  }

  function endDrag(e: PointerEvent<HTMLDivElement>) {
    if (drag.current?.pointerId !== e.pointerId) return;
    drag.current = null;
    setDragMax(null);
    e.currentTarget.releasePointerCapture?.(e.pointerId);
  }

  /** The browser took the gesture over, e.g. for scrolling: it was not meant for the slider. */
  function cancelDrag(e: PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    tap.current = false;
    endDrag(e);
    // Everything goes back, as a drag may also change more than its own value.
    if (d?.active && d.pointerId === e.pointerId) update((s) => void Object.assign(s, d.before));
  }

  const editText = () =>
    formatNumber(value, locale, Math.max(decimalsOf(step), countDecimals(value)), false);

  function startEdit() {
    untouched.current = editText();
    setDraft(untouched.current);
    setEditing(true);
  }

  /** Ends the editing; `refocus` keeps keyboard users on the slider. */
  function endEdit(accept: boolean, refocus = false) {
    if (!field.current) return;
    field.current = null; // moving the focus also blurs the field, which must not end it twice
    setEditing(false);
    if (refocus) slider.current?.focus({ preventScroll: true });
    if (!accept) return;
    // Untouched text may be a rounded display of the value; it must not replace it.
    if (draft === untouched.current) return;
    const parsed = parseNumber(draft, decimalSeparator(locale));
    if (parsed !== undefined) emit(Math.min(hardMax, Math.max(min, parsed)));
  }

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (editing || unavailable) return;
    // Keys on inner buttons (unit switch, gear, link) are theirs, not the slider's.
    if ((e.target as HTMLElement).closest("button")) return;
    const big = step * 10;
    const actions: Record<string, () => number> = {
      ArrowRight: () => value + step,
      ArrowUp: () => value + step,
      ArrowLeft: () => value - step,
      ArrowDown: () => value - step,
      PageUp: () => value + big,
      PageDown: () => value - big,
      Home: () => min,
      End: () => rangeMax,
    };
    if (e.key === "Enter" || e.key === "F2") {
      e.preventDefault();
      startEdit();
    } else if (actions[e.key]) {
      e.preventDefault();
      // Keyboard steps may grow the range, so clamp only to the hard limit.
      emit(snap(actions[e.key](), step, Math.min(hardMax, Math.max(rangeMax, value + big))));
    }
  }

  const unlinked = link !== undefined && !link.linked;
  const style = { "--accent": accent } as CSSProperties;

  return (
    <div
      data-slot="slider-box"
      className={cn(
        "group/box relative",
        // Phones: a narrow box in the middle. The sides stay free for scrolling and the icons.
        "max-sm:grid max-sm:grid-cols-[2.75rem_minmax(0,1fr)_2.75rem] max-sm:items-center",
        secondary && "max-sm:in-data-[more=closed]:hidden",
        className,
      )}
      style={style}
    >
      <div
        ref={slider}
        // A native <input type="range"> cannot host this layout (label, value, link toggle).
        // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role
        role="slider"
        tabIndex={unavailable ? -1 : 0}
        aria-labelledby={labelId}
        aria-valuemin={min}
        aria-valuemax={rangeMax}
        aria-valuenow={unavailable ? undefined : value}
        aria-disabled={unavailable || undefined}
        aria-valuetext={valueText}
        data-dragging={dragMax !== null || undefined}
        data-unlinked={unlinked || undefined}
        data-size={size}
        className={cn(
          "@container group/slider relative isolate h-36 cursor-ew-resize aria-disabled:cursor-default aria-disabled:opacity-60 data-[size=sm]:h-28 max-sm:col-start-2 max-sm:row-start-1 max-sm:h-auto max-sm:data-[size=sm]:h-auto touch-pan-y overflow-hidden rounded-2xl border bg-card select-none",
          "transition-[border-color,box-shadow] duration-200 outline-none",
          "hover:border-[color-mix(in_oklch,var(--accent)_45%,transparent)]",
          "focus-visible:border-(--accent) focus-visible:ring-3 focus-visible:ring-[color-mix(in_oklch,var(--accent)_35%,transparent)]",
          "data-dragging:border-(--accent)",
          "data-unlinked:border-dashed data-unlinked:border-[color-mix(in_oklch,var(--accent)_70%,transparent)]",
        )}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={cancelDrag}
        onClick={(e) => {
          // Assistive technology may click without any pointer (detail 0).
          const wanted =
            tap.current ||
            (e.detail === 0 && !unavailable && !(e.target as HTMLElement).closest("button, input"));
          if (wanted && !editing) startEdit();
          tap.current = false;
        }}
        onDoubleClick={(e) => {
          if (!editing && !unavailable && !(e.target as HTMLElement).closest("button")) startEdit();
        }}
        onKeyDown={onKeyDown}
      >
        {/* fill */}
        <div
          aria-hidden
          className="absolute inset-y-0 left-0 -z-10 bg-linear-to-r from-[color-mix(in_oklch,var(--accent)_4%,transparent)] to-[color-mix(in_oklch,var(--accent)_26%,transparent)]"
          style={{ width: `${fill * 100}%` }}
        />
        {/* leading edge */}
        <div
          aria-hidden
          className="absolute inset-y-0 -z-10 w-0.5 bg-(--accent) shadow-[0_0_14px_2px_var(--accent)] transition-opacity group-hover/slider:opacity-100 group-data-dragging/slider:opacity-100"
          style={{ left: `calc(${fill * 100}% - 1px)`, opacity: fill > 0 ? 0.75 : 0 }}
        />

        <div
          className={cn(
            "flex h-full flex-col items-center justify-between px-3 pt-3 pb-2.5 max-sm:grid max-sm:min-h-15 max-sm:grid-cols-[minmax(0,1fr)_auto] max-sm:content-center max-sm:gap-x-3 max-sm:gap-y-0.5 max-sm:py-1.5",
            // The unit switch leaves no room for the label where the box is very narrow.
            units && "max-sm:@max-[15rem]:grid-cols-1",
          )}
        >
          <span
            id={labelId}
            // Keep the centred label clear of the wider corner group (icons ≈ 1.375rem each).
            style={
              {
                "--label-width": `calc(100% - ${2 * (0.5 + 1.375 * cornerIcons)}rem)`,
              } as CSSProperties
            }
            className="line-clamp-2 max-sm:line-clamp-3 text-center sm:max-w-(--label-width) max-sm:text-left text-xs leading-tight font-medium tracking-wide text-balance hyphens-auto text-muted-foreground uppercase max-sm:text-[11px] max-sm:tracking-normal"
          >
            {label}
          </span>

          {editing ? (
            <input
              ref={field}
              // oxlint-disable-next-line jsx-a11y/no-autofocus -- edit mode is entered explicitly by the user
              autoFocus
              inputMode="decimal"
              enterKeyHint="done"
              aria-label={label}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onFocus={(e) => e.target.select()}
              onBlur={() => endEdit(true)}
              onKeyDown={(e) => {
                if (e.key === "Enter") endEdit(true, true);
                if (e.key === "Escape") endEdit(false, true);
              }}
              className="w-4/5 rounded-lg border border-(--accent) bg-background/60 px-2 py-1 text-center font-mono text-3xl font-semibold tabular-nums outline-none max-sm:row-span-2 max-sm:w-[min(9rem,55cqi)] max-sm:py-0.5 max-sm:text-xl"
            />
          ) : (
            <span
              className={cn(
                "flex items-baseline gap-1.5 font-mono font-semibold tracking-tight tabular-nums max-sm:row-span-2 max-sm:self-center max-sm:text-xl",
                size === "sm" ? "text-2xl" : "text-4xl",
                units && "max-sm:@max-[15rem]:row-span-1 max-sm:@max-[15rem]:justify-between",
              )}
            >
              {!units && parts.unitFirst && unit}
              <span style={{ fontSize: `min(1em, ${fitWidth})` }}>{parts.value}</span>
              {units ? (
                <span
                  // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- inline group inside the value line
                  role="group"
                  aria-label={units.label}
                  className="flex self-center rounded-lg border bg-background/40 p-0.5 font-sans text-sm font-medium tracking-normal"
                >
                  {units.options.map((o) => {
                    const active = o.value === units.value;
                    return (
                      <button
                        key={o.value}
                        type="button"
                        aria-pressed={active}
                        onClick={() => units.onChange(o.value)}
                        className={cn(
                          "relative min-w-7 touch-target rounded-md px-1.5 py-0.5 transition-colors pointer-coarse:min-w-9 pointer-coarse:py-1",
                          active
                            ? "bg-[color-mix(in_oklch,var(--accent)_25%,transparent)] text-foreground"
                            : "text-muted-foreground hover:text-foreground",
                        )}
                      >
                        {o.label}
                      </button>
                    );
                  })}
                </span>
              ) : (
                !parts.unitFirst && unit
              )}
            </span>
          )}

          <span className="line-clamp-2 min-h-4 text-center max-sm:col-start-1 max-sm:min-h-0 max-sm:text-left max-sm:text-[11px] text-xs leading-tight text-muted-foreground">
            {hint}
          </span>
        </div>
      </div>

      {info && (
        <div className="absolute top-2 left-2 flex max-sm:static max-sm:col-start-1 max-sm:row-start-1 max-sm:justify-center">
          <InfoPopover label={`${t("showDetails")}: ${label}`} side="bottom">
            {info}
          </InfoPopover>
        </div>
      )}

      {(action || link) && (
        <div className="absolute top-2 right-2 flex items-center gap-0.5 max-sm:static max-sm:col-start-3 max-sm:row-start-1 max-sm:justify-center">
          {action && (
            <button
              type="button"
              onClick={action.onClick}
              aria-label={action.label}
              title={action.label}
              className="relative touch-target rounded-md p-1 text-muted-foreground transition-colors hover:bg-[color-mix(in_oklch,var(--accent)_20%,transparent)] hover:text-(--accent) [&_svg]:size-3.5"
            >
              {action.icon}
            </button>
          )}
          {link && (
            <button
              type="button"
              onPointerDown={() => {
                finishing.current = editing && draft !== untouched.current;
              }}
              onClick={() => {
                if (!finishing.current) link.onToggle();
                finishing.current = false;
              }}
              aria-pressed={link.linked}
              aria-label={link.linked ? t("linked") : t("unlinked")}
              title={link.linked ? t("linked") : t("unlinked")}
              className={cn(
                "relative touch-target rounded-md p-1 transition-colors",
                link.linked
                  ? "text-muted-foreground hover:text-foreground"
                  : "bg-[color-mix(in_oklch,var(--accent)_20%,transparent)] text-(--accent)",
              )}
            >
              {link.linked ? (
                <Link2Icon className="size-3.5" />
              ) : (
                <Unlink2Icon className="size-3.5" />
              )}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function countDecimals(v: number): number {
  const s = String(v);
  const i = s.indexOf(".");
  return i === -1 ? 0 : Math.min(4, s.length - i - 1);
}
