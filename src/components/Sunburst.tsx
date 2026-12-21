import { useEffect, useState, type ReactNode } from "react";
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
}

const SIZE = 320;
const C = SIZE / 2;
const R_HOLE = 84;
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

function layout(groups: SunburstGroup[]): Sector[] {
  const sectors: Sector[] = [];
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

/** Eases every sector towards its target; vanished sectors shrink to nothing first. */
function useEasedSectors(target: Sector[]): Sector[] {
  const [shown, setShown] = useState(target);

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      if (prefersReducedMotion()) return setShown(target);
      const byId = new Map(target.map((s) => [s.id, s]));
      let moving = false;
      const step = (from: number, to: number) => {
        const next = from + (to - from) * EASE;
        if (Math.abs(to - next) > EPSILON) {
          moving = true;
          return next;
        }
        return to;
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
          byId.delete(s.id);
        } else if (s.f1 - s.f0 > EPSILON) {
          // Removed: collapse onto its midpoint, keeping its own colour.
          const mid = (s.f0 + s.f1) / 2;
          next.push({ ...s, f0: step(s.f0, mid), f1: step(s.f1, mid) });
        }
      }
      // New sectors grow from their start position.
      for (const t of byId.values()) {
        moving = true;
        next.push({ ...t, f1: t.f0 + (t.f1 - t.f0) * EASE });
      }
      if (moving || next.length !== shown.length) setShown(next);
    });
    return () => cancelAnimationFrame(frame);
  }, [shown, target]);

  return shown;
}

export function Sunburst({
  groups,
  highlight,
  onHover,
  tooltip,
  center,
  label,
}: {
  groups: SunburstGroup[];
  /** Id of the highlighted group or child (from the chart or the list). */
  highlight: string | null;
  onHover: (id: string | null) => void;
  tooltip: (id: string) => ReactNode;
  center: ReactNode;
  label: string;
}) {
  const sectors = useEasedSectors(layout(groups));
  const [pointer, setPointer] = useState<{ x: number; y: number; id: string } | null>(null);

  const highlightGroup =
    highlight === null
      ? null
      : (groups.find((g) => g.id === highlight || g.children.some((c) => c.id === highlight))?.id ??
        null);

  const isLit = (s: Sector) => {
    if (highlight === null) return true;
    if (s.id === highlight) return true;
    // Hovering a group lights its children; hovering a child keeps its group lit.
    return s.group === highlightGroup && (s.id === s.group || highlight === s.group);
  };

  return (
    <div className="relative mx-auto aspect-square w-full max-w-sm">
      <svg
        viewBox={`0 0 ${SIZE} ${SIZE}`}
        role="img"
        aria-label={label}
        className="size-full overflow-visible"
      >
        <circle cx={C} cy={C} r={R_HOLE - 10} className="fill-muted/25" />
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
              className="cursor-pointer transition-opacity duration-200"
              onPointerEnter={() => onHover(s.id)}
              onPointerMove={(e) => setPointer({ x: e.clientX, y: e.clientY, id: s.id })}
              onPointerLeave={() => {
                onHover(null);
                setPointer(null);
              }}
            />
          );
        })}
      </svg>

      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
        {center}
      </div>

      {/* Portalled with fixed positioning: section wrappers clip overflow (collapse animation). */}
      {pointer &&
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
            {tooltip(pointer.id)}
          </div>,
          document.body,
        )}
    </div>
  );
}
