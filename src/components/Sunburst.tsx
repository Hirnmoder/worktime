import { useEffect, useRef, useState, type ReactNode } from "react";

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

interface Sector {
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
const RING_GAP = 3;
const EASE = 0.2;
const EPSILON = 1e-4;

function point(r: number, f: number): string {
  const a = 2 * Math.PI * f;
  return `${(C - r * Math.sin(a)).toFixed(3)} ${(C - r * Math.cos(a)).toFixed(3)}`;
}

/** Annular sector path, anticlockwise from f0 to f1. */
function sectorPath({ f0, f1, r0, r1 }: Sector): string {
  const span = Math.min(f1 - f0, 1 - 1e-5);
  if (span <= 0) return "";
  const end = f0 + span;
  const large = span > 0.5 ? 1 : 0;
  return [
    `M ${point(r1, f0)}`,
    `A ${r1} ${r1} 0 ${large} 0 ${point(r1, end)}`,
    `L ${point(r0, end)}`,
    `A ${r0} ${r0} 0 ${large} 1 ${point(r0, f0)}`,
    "Z",
  ].join(" ");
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
          r0: R_SPLIT + RING_GAP,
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
  const containerRef = useRef<HTMLDivElement>(null);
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
    <div ref={containerRef} className="relative mx-auto aspect-square w-full max-w-sm">
      <svg
        viewBox={`0 0 ${SIZE} ${SIZE}`}
        role="img"
        aria-label={label}
        className="size-full overflow-visible"
      >
        <circle cx={C} cy={C} r={R_HOLE - 10} className="fill-muted/25" />
        {sectors.map((s) => (
          <path
            key={s.id}
            d={sectorPath(s)}
            style={{ fill: s.color, opacity: isLit(s) ? 1 : 0.28 }}
            className="cursor-pointer stroke-card transition-opacity duration-200 [stroke-linejoin:round] [stroke-width:2]"
            onPointerEnter={() => onHover(s.id)}
            onPointerMove={(e) => {
              const rect = containerRef.current?.getBoundingClientRect();
              if (rect) setPointer({ x: e.clientX - rect.left, y: e.clientY - rect.top, id: s.id });
            }}
            onPointerLeave={() => {
              onHover(null);
              setPointer(null);
            }}
          />
        ))}
      </svg>

      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
        {center}
      </div>

      {pointer && (
        <div
          className="pointer-events-none absolute z-10 w-max max-w-72 -translate-x-1/2 rounded-lg border bg-popover px-3 py-2 text-xs shadow-xl"
          style={{ left: pointer.x, top: pointer.y + 18 }}
        >
          {tooltip(pointer.id)}
        </div>
      )}
    </div>
  );
}
