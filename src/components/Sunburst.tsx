import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";

/** Half the tooltip's max width (max-w-72) plus a margin, to keep it on screen. */
const TOOLTIP_HALF_WIDTH = 152;
/** Below this distance to the viewport bottom the tooltip opens above the pointer. */
const TOOLTIP_FLIP_SPACE = 180;

/**
 * Two-level sunburst drawn as plain SVG.
 *
 * - Grows anticlockwise from 12 o'clock.
 * - Inner ring: groups. Outer ring: the group's children. Groups with fewer
 *   than two children span both rings (no redundant outer layer).
 * - Optional thin ring inside: the sources of income that pay for it all.
 * - Sectors are keyed by id, so colours never jump between slices when
 *   entries appear or disappear; geometry eases smoothly between states.
 */

export interface SunburstChild {
  id: string;
  share: number;
  color: string;
}

export interface SunburstGroup {
  id: string;
  share: number;
  color: string;
  children: SunburstChild[];
}

function flipUp(y: number): boolean {
  return y > window.innerHeight - TOOLTIP_FLIP_SPACE;
}

export interface Sector {
  id: string;
  /** Group id (equals id for group sectors). */
  group: string;
  color: string;
  /** Start/end as fraction of a full turn, anticlockwise from the top. */
  f0: number;
  f1: number;
  /** Inner/outer radius. */
  r0: number;
  r1: number;
  /** Closing in its own middle, because none of its siblings stays. */
  alone?: boolean;
}

/** Side length of the chart's viewBox. */
export const SUNBURST_SIZE = 320;
const SIZE = SUNBURST_SIZE;
const C = SIZE / 2;
const R_HOLE = 84;
/** The income ring, inside the hole. */
const R_INCOME_INNER = 68;
const R_INCOME_OUTER = 81;
const R_SPLIT = 113;
const R_OUTER = 152;
/** Gap between neighbouring slices and between the rings. */
const GAP = 2.5;
/** Corner radius of the slices (shrinks automatically for thin slices). */
const CORNER = 5;
const EASE = 0.2;
const EPSILON = 1e-4;

function point(r: number, f: number): string {
  const a = 2 * Math.PI * f;
  return `${(C - r * Math.sin(a)).toFixed(3)} ${(C - r * Math.cos(a)).toFixed(3)}`;
}

/**
 * Rounded annular sector, anticlockwise from f0 to f1.
 *
 * The slice is shrunk by the corner radius (plus half the gap) on every side and
 * then outlined in its own colour with a round line join of twice that radius:
 * the outline grows it back to full size with rounded corners. Thin slices get
 * a smaller radius so they never bulge beyond their real extent.
 */
export function roundedSector({ f0, f1, r0, r1 }: Sector): { d: string; stroke: number } {
  const span = Math.min(f1 - f0, 1 - 1e-5);
  if (span <= 0) return { d: "", stroke: 0 };
  const half = GAP / 2;
  const innerArc = 2 * Math.PI * r0 * span;
  const corner = Math.max(0, Math.min(CORNER, (r1 - r0) / 2 - half, innerArc / 2 - half));
  const inset = half + corner;
  const ri = r0 + inset;
  const ro = r1 - inset;
  // Angular inset (in turns) for a straight offset of `inset` at a given radius.
  const da = (r: number) => inset / (2 * Math.PI * r);
  const a0o = f0 + da(ro);
  const a1o = f0 + span - da(ro);
  const a0i = f0 + da(ri);
  const a1i = Math.max(a0i, f0 + span - da(ri));
  if (ro <= ri || a1o <= a0o) return { d: "", stroke: 0 };
  const large = (a: number, b: number) => (b - a > 0.5 ? 1 : 0);
  return {
    d: [
      `M ${point(ro, a0o)}`,
      `A ${ro} ${ro} 0 ${large(a0o, a1o)} 0 ${point(ro, a1o)}`,
      `L ${point(ri, a1i)}`,
      `A ${ri} ${ri} 0 ${large(a0i, a1i)} 1 ${point(ri, a0i)}`,
      "Z",
    ].join(" "),
    stroke: corner * 2,
  };
}

/** The whole extent of a sector, up to its neighbours. */
function fullSector({ f0, f1, r0, r1 }: Sector): string {
  const end = Math.min(f1, f0 + 1 - 1e-5);
  if (end <= f0) return "";
  const large = end - f0 > 0.5 ? 1 : 0;
  return [
    `M ${point(r1, f0)}`,
    `A ${r1} ${r1} 0 ${large} 0 ${point(r1, end)}`,
    `L ${point(r0, end)}`,
    `A ${r0} ${r0} 0 ${large} 1 ${point(r0, f0)}`,
    "Z",
  ].join(" ");
}

/** Id that highlights the whole income ring. */
export const INCOME_RING = "income";

export function layout(groups: SunburstGroup[], income: SunburstChild[] = []): Sector[] {
  const sectors: Sector[] = [];
  let fi = 0;
  for (const s of income) {
    sectors.push({
      id: s.id,
      group: INCOME_RING,
      color: s.color,
      f0: fi,
      f1: fi + s.share,
      r0: R_INCOME_INNER,
      r1: R_INCOME_OUTER,
    });
    fi += s.share;
  }
  let f = 0;
  for (const g of groups) {
    const split = g.children.length > 1;
    sectors.push({
      id: g.id,
      group: g.id,
      color: g.color,
      f0: f,
      f1: f + g.share,
      r0: R_HOLE,
      r1: split ? R_SPLIT : R_OUTER,
    });
    if (split) {
      let cf = f;
      for (const c of g.children) {
        sectors.push({
          id: c.id,
          group: g.id,
          color: c.color,
          f0: cf,
          f1: cf + c.share,
          r0: R_SPLIT,
          r1: R_OUTER,
        });
        cf += c.share;
      }
    }
    f += g.share;
  }
  return sectors;
}

function prefersReducedMotion(): boolean {
  return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}

const isGroup = (s: Sector) => s.id === s.group;

/** Whether none of the children next to `s` is there both before and after. */
function withoutSiblings(s: Sector, a: Iterable<Sector>, b: Map<string, Sector>): boolean {
  if (isGroup(s)) return false;
  for (const x of a) if (!isGroup(x) && x.group === s.group && b.has(x.id)) return false;
  return true;
}

/** The middle of a child, at the same place within its group when that moves from `a` to `b`. */
function middle(s: Sector, a?: Sector, b?: Sector): number {
  const at = (s.f0 + s.f1) / 2;
  return a && b && a.f1 > a.f0 ? b.f0 + ((at - a.f0) / (a.f1 - a.f0)) * (b.f1 - b.f0) : at;
}

/**
 * Where a removed sector closes: the end of the nearest surviving sector before
 * it (sibling, or its group's start for a child), at that sector's target
 * position. Edges of the vanishing sector then move in lockstep with their
 * neighbours, so nothing overlaps on the way.
 */
function closingPoint(s: Sector, shown: Sector[], target: Map<string, Sector>): number {
  const parentTarget = target.get(s.group);
  if (!isGroup(s) && !parentTarget) {
    const parent = shown.find((x) => x.id === s.group);
    // The income ring has no group sector: its sectors only follow each other.
    if (parent) return closingPoint(parent, shown, target);
  }
  let best: Sector | undefined;
  for (const x of shown) {
    const sameLevel = isGroup(s) ? isGroup(x) : !isGroup(x) && x.group === s.group;
    if (!sameLevel || x === s || !target.has(x.id) || x.f1 > s.f0 + EPSILON) continue;
    if (!best || x.f1 > best.f1) best = x;
  }
  if (best) return target.get(best.id)?.f1 ?? 0;
  return isGroup(s) ? 0 : (parentTarget?.f0 ?? 0);
}

/**
 * Where an added sector opens: the current end of the nearest sector before it
 * in the new layout that is already shown (sibling, or its group's start).
 */
function openingPoint(t: Sector, targets: Sector[], shown: Map<string, Sector>): number {
  const parentShown = shown.get(t.group);
  if (!isGroup(t) && !parentShown) {
    const parent = targets.find((x) => x.id === t.group);
    if (parent) return openingPoint(parent, targets, shown);
  }
  let edge = isGroup(t) ? 0 : (parentShown?.f0 ?? 0);
  for (const x of targets) {
    if (x === t) break;
    const sameLevel = isGroup(t) ? isGroup(x) : !isGroup(x) && x.group === t.group;
    const current = shown.get(x.id);
    if (sameLevel && current) edge = current.f1;
  }
  return edge;
}

/**
 * One animation frame: eases every sector towards its target. Removed sectors
 * close up where their gap disappears, added ones open where their gap
 * appears. If all children of a group come or go at once, there are no gaps
 * between them: each opens or closes in its own middle. Children always begin where their
 * group ends, also while that grows or shrinks. Returns null once everything has arrived.
 */
export function easeSectors(shown: Sector[], target: Sector[]): Sector[] | null {
  const byId = new Map(target.map((s) => [s.id, s]));
  const shownById = new Map(shown.map((s) => [s.id, s]));
  let moving = false;
  const step = (from: number, to: number) => {
    if (from === to) return to;
    moving = true; // also for the final snap onto the target
    const next = from + (to - from) * EASE;
    return Math.abs(to - next) > EPSILON ? next : to;
  };
  const next: Sector[] = [];
  for (const s of shown) {
    const t = byId.get(s.id);
    if (t) {
      if (t.color !== s.color) moving = true;
      next.push({
        ...t,
        f0: step(s.f0, t.f0),
        f1: step(s.f1, t.f1),
        r0: step(s.r0, t.r0),
        r1: step(s.r1, t.r1),
      });
    } else if (s.f1 - s.f0 > EPSILON) {
      // Removed: keep its own colour while closing up (dropped once closed).
      moving = true;
      const parent = shownById.get(s.group);
      const parentTarget = byId.get(s.group);
      // Decided once: siblings that open meanwhile must not attract it.
      const alone =
        s.alone ?? ((!parent || parentTarget !== undefined) && withoutSiblings(s, shown, byId));
      const at = alone ? middle(s, parent, parentTarget) : closingPoint(s, shown, byId);
      next.push({
        ...s,
        alone,
        f0: step(s.f0, at),
        f1: step(s.f1, at),
        // Pushed out to the rim if the group takes over the outer ring.
        r0: isGroup(s) || !parentTarget ? s.r0 : step(s.r0, parentTarget.r1),
      });
    }
  }
  for (const t of target) {
    if (shownById.has(t.id)) continue;
    moving = true;
    const parent = shownById.get(t.group);
    const parentTarget = byId.get(t.group);
    const at =
      (parent || !parentTarget) && withoutSiblings(t, target, shownById)
        ? middle(t, parentTarget, parent)
        : openingPoint(t, target, shownById);
    next.push({
      ...t,
      f0: step(at, t.f0),
      f1: step(at, t.f1),
      // In from the rim, right behind the group that makes room for it.
      r0: isGroup(t) || !parent ? t.r0 : step(parent.r1, t.r0),
    });
  }
  return moving || next.length !== shown.length ? next : null;
}

function useEasedSectors(target: Sector[]): Sector[] {
  const [shown, setShown] = useState(target);

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      // `target` is a new list each time: only if something differs, or this would never end.
      const next = easeSectors(shown, target);
      if (next) setShown(prefersReducedMotion() ? target : next);
    });
    return () => cancelAnimationFrame(frame);
  }, [shown, target]);

  return shown;
}

export function Sunburst({
  groups,
  income = [],
  highlight,
  onHover,
  onTap,
  tooltip,
  center,
  label,
}: {
  groups: SunburstGroup[];
  /** Sources of income for the inner ring; none = no ring. */
  income?: SunburstChild[];
  /** Id of the highlighted group or child (from the chart or the list). */
  highlight: string | null;
  onHover: (id: string | null) => void;
  /** A finger tapped a sector, or the rest of the chart (null). */
  onTap: (id: string | null) => void;
  /** Shown at the mouse pointer. */
  tooltip?: (id: string) => ReactNode;
  center: ReactNode;
  label: string;
}) {
  const sectors = useEasedSectors(layout(groups, income));
  const [pointer, setPointer] = useState<{ x: number; y: number; id: string } | null>(null);

  // Nothing to say about a slice that has just been removed.
  const tip = pointer && tooltip?.(pointer.id);

  // Fingers do not hover: they would only flash the tooltip while touching.
  const touch = useRef(false);

  const highlightGroup =
    highlight === null
      ? null
      : highlight === INCOME_RING || income.some((s) => s.id === highlight)
        ? INCOME_RING
        : (groups.find((g) => g.id === highlight || g.children.some((c) => c.id === highlight))
            ?.id ?? null);

  const isLit = (s: Sector) => {
    if (highlight === null) return true;
    if (s.id === highlight) return true;
    // Hovering a group lights its children; hovering a child keeps its group lit.
    return s.group === highlightGroup && (s.id === s.group || highlight === s.group);
  };

  const pointing = (id: string) => {
    const follow = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      setPointer({ x: e.clientX, y: e.clientY, id });
      // Not only on entering: the slice may have come to the mouse instead.
      onHover(id);
    };
    return {
      "data-sector": id,
      className: "cursor-pointer transition-opacity duration-200",
      onPointerEnter: follow,
      onPointerMove: follow,
      onPointerLeave: () => {
        onHover(null);
        setPointer(null);
      },
    };
  };

  return (
    <div className="relative mx-auto aspect-square w-full max-w-sm">
      {/* Taps are a shortcut: the list below the chart has the same figures as text. */}
      {/* oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions */}
      <svg
        viewBox={`0 0 ${SIZE} ${SIZE}`}
        role="img"
        aria-label={label}
        className="size-full overflow-visible"
        onPointerDown={(e) => {
          touch.current = e.pointerType === "touch" || e.pointerType === "pen";
        }}
        onClick={(e) => {
          // The mouse has the tooltip; it only clears what a finger has chosen.
          if (!touch.current) {
            onTap(null);
            return;
          }
          onTap(
            (e.target as Element).closest("[data-sector]")?.getAttribute("data-sector") ?? null,
          );
        }}
      >
        <circle
          cx={C}
          cy={C}
          r={(income.length > 0 ? R_INCOME_INNER : R_HOLE) - 10}
          className="fill-muted/25"
        />
        {/* Invisible slices without gaps: on the way from one to the next, the mouse is
            never between them, which would make everything flicker. */}
        {sectors.map((s) => (
          <path
            key={s.id}
            d={fullSector(s)}
            fill="transparent"
            stroke="transparent"
            strokeWidth={R_HOLE - R_INCOME_OUTER} // bridges the space between the rings
            {...pointing(s.id)}
          />
        ))}
        {sectors.map((s) => {
          const { d, stroke } = roundedSector(s);
          return (
            <path
              key={s.id}
              d={d}
              style={{
                fill: s.color,
                stroke: s.color,
                strokeWidth: stroke,
                strokeLinejoin: "round",
                opacity: isLit(s) ? 1 : 0.28,
              }}
              {...pointing(s.id)}
            />
          );
        })}
      </svg>

      <div className="pointer-events-none @container absolute inset-0 flex justify-center text-center">
        {center}
      </div>

      {/* Portalled with fixed positioning: section wrappers clip overflow (collapse animation). */}
      {pointer &&
        tip &&
        createPortal(
          <div
            className={cn(
              "pointer-events-none fixed z-50 w-max max-w-72 -translate-x-1/2 rounded-lg border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-xl",
              flipUp(pointer.y) && "-translate-y-full",
            )}
            style={{
              left: Math.min(
                Math.max(pointer.x, TOOLTIP_HALF_WIDTH),
                window.innerWidth - TOOLTIP_HALF_WIDTH,
              ),
              top: flipUp(pointer.y) ? pointer.y - 14 : pointer.y + 18,
            }}
          >
            {tip}
          </div>,
          document.body,
        )}
    </div>
  );
}
