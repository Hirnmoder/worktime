import type { DemoId } from "@/domain/demos";
import type { AppState } from "@/domain/model";

/** Everything the user can change and take back. */
export interface Doc {
  state: AppState;
  /** The figures the current ones are compared with, if any. */
  baseline: AppState | null;
  /** The example or preset that `state` still exactly is: replacing it loses nothing. */
  preset: DemoId | null;
}

/** When and how a change happened, to decide what belongs to one step. */
export interface Moment {
  /** Milliseconds. */
  at: number;
  /** Number of the press (finger or mouse button) held down during the change, if any. */
  press: number | null;
}

interface Step extends Moment {
  paths: ReadonlySet<string>;
  /** Undone steps before this one, in case it comes to nothing. */
  future: Doc[];
}

export interface History {
  present: Doc;
  /** Oldest first. */
  past: Doc[];
  /** Next one to redo first. */
  future: Doc[];
  /** The latest step, while further changes may join it. */
  last: Step | null;
}

const MAX_STEPS = 100;
/** Pause that separates two steps when typing or using arrow keys. */
const PAUSE_MS = 1000;

export const startHistory = (present: Doc, past: Doc[] = []): History => ({
  present,
  past,
  future: [],
  last: null,
});

/**
 * How the figures are looked at (timeframe, collapsed sections, language …) is not
 * part of the history: undoing must not switch the view.
 */
function figures({ settings, view, ...rest }: AppState) {
  const { language: _language, ...kept } = settings;
  return { ...rest, settings: kept, order: { sort: view.sort, groupOrder: view.groupOrder } };
}

/** `state` as it was, seen the way `current` is. */
export function inViewOf(state: AppState, current: AppState): AppState {
  return {
    ...state,
    settings: { ...state.settings, language: current.settings.language },
    view: { ...current.view, sort: state.view.sort, groupOrder: state.view.groupOrder },
  };
}

/** Collects the places where `a` and `b` differ, e.g. "earnings.0.bonus". */
function differences(a: unknown, b: unknown, path = "", into = new Set<string>()): Set<string> {
  if (Object.is(a, b)) return into;
  const containers =
    typeof a === "object" && typeof b === "object" && a !== null && b !== null
      ? [Object.keys(a), Object.keys(b)]
      : undefined;
  // Added, removed or replaced as a whole.
  if (!containers || containers[0].length !== containers[1].length) return into.add(path);
  for (const key of containers[0])
    differences(
      (a as Record<string, unknown>)[key],
      (b as Record<string, unknown>)[key],
      `${path}.${key}`,
      into,
    );
  return into;
}

const changes = (a: Doc, b: Doc) =>
  differences(
    { ...figures(a.state), baseline: a.baseline },
    { ...figures(b.state), baseline: b.baseline },
  );

/** Whether two states hold the same figures, however they are looked at. */
export const sameFigures = (a: AppState, b: AppState) =>
  differences(figures(a), figures(b)).size === 0;

const isValue = (doc: Doc, path: string) =>
  ["number", "string"].includes(
    typeof path
      .split(".")
      .slice(1)
      .reduce<unknown>(
        (at, key) => (at as Record<string, unknown> | null | undefined)?.[key],
        figures(doc.state),
      ),
  );

/** Whether a change continues the last step: the same drag, or typing without a pause. */
function joins(last: Step | null, paths: ReadonlySet<string>, doc: Doc, now: Moment): boolean {
  if (!last || last.press !== now.press) return false;
  if (now.press !== null) return [...paths].some((p) => last.paths.has(p));
  return (
    now.at - last.at < PAUSE_MS &&
    last.paths.size === paths.size &&
    [...paths].every((p) => last.paths.has(p) && isValue(doc, p))
  );
}

/** Replaces the present and remembers the way back. */
export function record(h: History, next: Doc, now: Moment): History {
  const paths = changes(h.present, next);
  if (paths.size === 0)
    return { ...h, present: { ...next, preset: next.preset ?? h.present.preset } };
  if (!joins(h.last, paths, next, now))
    return {
      present: next,
      past: [...h.past, h.present].slice(-MAX_STEPS),
      future: [],
      last: { ...now, paths, future: h.future },
    };
  const before = h.past.at(-1);
  // Back where the step began, e.g. a cancelled drag: as if nothing had happened.
  if (before && h.last && changes(before, next).size === 0)
    return {
      present: { ...next, preset: before.preset },
      past: h.past.slice(0, -1),
      future: h.last.future,
      last: null,
    };
  return {
    ...h,
    present: next,
    last: { ...h.last!, ...now, paths: new Set([...h.last!.paths, ...paths]) },
  };
}

const show = (doc: Doc, current: Doc): Doc => ({
  ...doc,
  state: inViewOf(doc.state, current.state),
});

export function undo(h: History): History {
  const previous = h.past.at(-1);
  if (!previous) return h;
  return {
    present: show(previous, h.present),
    past: h.past.slice(0, -1),
    future: [h.present, ...h.future],
    last: null,
  };
}

export function redo(h: History): History {
  const [next, ...future] = h.future;
  if (!next) return h;
  return { present: show(next, h.present), past: [...h.past, h.present], future, last: null };
}
