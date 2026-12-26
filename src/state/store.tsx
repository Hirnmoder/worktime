import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import {
  computeBreakdown,
  computeTime,
  withChildBenefit,
  type Breakdown,
  type TimeFigures,
} from "@/domain/compute";
import { DEMOS, createDemo, startDemo, type DemoId } from "@/domain/demos";
import { parseStoredState, toStoredState, type AppState } from "@/domain/model";
import {
  inViewOf,
  record,
  redo as redoStep,
  startHistory,
  undo as undoStep,
  type Doc,
  type Moment,
} from "./history";
import { backupLocal, loadLocal, removeLocal, saveLocal } from "@/lib/storage";

const STORAGE_KEY = "state";
/** Holds data that could not be read, so replacing it with defaults loses nothing. */
const BACKUP_KEY = "state-unreadable";
/** The shared data being previewed: per tab, so it survives a reload. */
const PREVIEW_KEY = "preview";
/** Set until the guided start of the first visit is finished or skipped. */
const SAMPLE_KEY = "sample";
/** The preset that the saved data still exactly is. */
const PRESET_KEY = "preset";
/** The preset used last, even if its figures have been changed since. */
const LAST_PRESET_KEY = "lastPreset";
/** The figures that the current ones are compared with. */
const BASELINE_KEY = "baseline";
const SAVE_DELAY_MS = 300;

/**
 * Where new figures go: in place of the current ones, in place of the earlier ones that
 * these are compared with, or next to the current ones, which become the earlier ones.
 */
export type Placement = "now" | "before" | "beside";

export type Updater = (draft: AppState) => void;

interface Store {
  state: AppState;
  time: TimeFigures;
  breakdown: Breakdown;
  /** Mutate a copy of the state; the copy replaces the current state. */
  update: (fn: Updater) => void;
  /**
   * Replace the state (import, preset). During a preview only the preview changes.
   * `preset`: the one that `next` comes from, if any; `place`: "now" unless given.
   */
  replace: (next: AppState, options?: { preset?: DemoId; place?: Placement }) => void;
  /** Takes back the last change, or a change taken back; null if there is none. */
  undo: (() => void) | null;
  redo: (() => void) | null;
  /** The preset that the data still exactly is, so that replacing it loses nothing. */
  preset: DemoId | null;
  /** Earlier figures to compare the current ones with; seen like the current ones. */
  baseline: AppState | null;
  /** Keep the current figures for comparison (again). */
  startComparison: () => void;
  /** Go on with the earlier figures and compare them with the current ones. */
  swapComparison: () => void;
  /** Go on with one of the two sides and drop the other. */
  endComparison: (keep: "before" | "now") => void;
  /** True while showing shared data that is not saved as the user's own. */
  previewing: boolean;
  /** Show `shared` without touching the user's saved data. */
  startPreview: (shared: AppState) => void;
  /** Keep the previewed data as the user's own, or go back to the saved data. */
  endPreview: (keep: boolean) => void;
  /** The latest changes could not be saved in this browser. */
  saveFailed: boolean;
  /** True until a first-time visitor has finished or skipped the guided start. */
  sample: boolean;
  dismissSample: () => void;
}

const StoreContext = createContext<Store | null>(null);

function loadFlag(key: string): boolean {
  try {
    return loadLocal(key, (data) => data === true) ?? false;
  } catch {
    return false;
  }
}

function saveFlag(key: string, on: boolean): void {
  try {
    if (on) saveLocal(key, true);
    else removeLocal(key);
  } catch {
    // Storage is blocked: the next visit starts with the example again anyway.
  }
}

function loadPreset(key = PRESET_KEY): DemoId | null {
  try {
    return loadLocal(key, (data) => DEMOS.find((id) => id === data) ?? null) ?? null;
  } catch {
    return null;
  }
}

export const loadLastPreset = () => loadPreset(LAST_PRESET_KEY);

function savePreset(preset: DemoId | null): void {
  try {
    if (preset) {
      saveLocal(PRESET_KEY, preset);
      saveLocal(LAST_PRESET_KEY, preset);
    } else removeLocal(PRESET_KEY);
  } catch {
    // Storage is blocked: nothing is saved that could be asked about.
  }
}

/**
 * Loads persisted state; reports whether stored data had to be discarded and
 * whether the state is example data the user has not chosen.
 */
export function loadInitialState(): { state: AppState; corrupt: boolean; sample: boolean } {
  try {
    const stored = loadLocal(STORAGE_KEY, parseStoredState);
    if (stored) return { state: stored, corrupt: false, sample: loadFlag(SAMPLE_KEY) };
    return { state: createDemo(startDemo()), corrupt: false, sample: true };
  } catch {
    const example = { state: createDemo(startDemo()), sample: true };
    try {
      backupLocal(STORAGE_KEY, BACKUP_KEY);
    } catch (error) {
      // Storage is blocked, so there is nothing that could be corrupt.
      if (error instanceof DOMException && error.name === "SecurityError")
        return { ...example, corrupt: false };
      // Full: nothing to back up to.
    }
    return { state: createDemo(startDemo()), corrupt: true, sample: true };
  }
}

/** A preview has its own comparison, as it has its own data. */
const placeOf = (previewing: boolean) => (previewing ? sessionStorage : localStorage);

function loadBaseline(previewing: boolean): AppState | null {
  try {
    return loadLocal(BASELINE_KEY, parseStoredState, placeOf(previewing)) ?? null;
  } catch {
    return null;
  }
}

/** What could not be saved the last time, as storage can be full or blocked. */
const failedSaves = new Set<string>();
const savingListeners = new Set<() => void>();
const savingFails = () => failedSaves.size > 0;
function subscribeToSaving(listener: () => void) {
  savingListeners.add(listener);
  return () => savingListeners.delete(listener);
}
function reportSaving(key: string, error?: unknown) {
  if (error === undefined) failedSaves.delete(key);
  else {
    console.warn("Saving failed", error);
    failedSaves.add(key);
  }
  for (const listener of savingListeners) listener();
}

function persistBaseline(baseline: AppState | null, previewing: boolean): void {
  try {
    if (baseline) saveLocal(BASELINE_KEY, toStoredState(baseline), placeOf(previewing));
    else removeLocal(BASELINE_KEY, placeOf(previewing));
    reportSaving(BASELINE_KEY);
  } catch (error) {
    reportSaving(BASELINE_KEY, error);
  }
}

/** The preview this tab was showing before a reload, if any. */
function loadPreview(): AppState | undefined {
  try {
    return loadLocal(PREVIEW_KEY, parseStoredState, sessionStorage);
  } catch {
    return undefined;
  }
}

function persist(state: AppState, previewing: boolean): void {
  try {
    if (previewing) saveLocal(PREVIEW_KEY, toStoredState(state), sessionStorage);
    else saveLocal(STORAGE_KEY, toStoredState(state));
    reportSaving(STORAGE_KEY);
  } catch (error) {
    reportSaving(STORAGE_KEY, error);
  }
}

function clearPreview(): void {
  try {
    removeLocal(PREVIEW_KEY, sessionStorage);
    removeLocal(BASELINE_KEY, sessionStorage);
  } catch {
    // Storage is blocked, so there is no saved preview either.
  }
}

/** Accepts what is being typed, so that it does not come back after an undo. */
function finishTyping(): void {
  if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur();
}

/** Counts presses, so that everything changed during one of them is one undo step. */
function usePress(): () => Moment {
  const press = useRef<number | null>(null);
  useEffect(() => {
    let count = 0;
    let next: number | null = null;
    /** Fingers and buttons that are down: a second one does not start a new step. */
    const down = new Set<number>();
    const begin = (e: PointerEvent) => {
      // Known already: its end got lost.
      if (down.size === 0 || down.has(e.pointerId)) {
        next = ++count;
        press.current = null;
      }
      down.add(e.pointerId);
    };
    // Only from the first movement on: pressing somewhere may first accept a typed value,
    // which is a step of its own.
    const move = (e: PointerEvent) => {
      if (down.has(e.pointerId)) press.current = next;
    };
    // Not in the capture phase: components may still react to the end of a press.
    const end = (e: PointerEvent) => {
      down.delete(e.pointerId);
      if (down.size === 0) press.current = null;
    };
    window.addEventListener("pointerdown", begin, true);
    window.addEventListener("pointermove", move, true);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
    return () => {
      window.removeEventListener("pointerdown", begin, true);
      window.removeEventListener("pointermove", move, true);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
    };
  }, []);
  return useCallback(() => ({ at: Date.now(), press: press.current }), []);
}

export function StoreProvider({
  initial,
  initialSample = false,
  children,
}: {
  initial: AppState;
  initialSample?: boolean;
  children: ReactNode;
}) {
  const [restored] = useState(loadPreview);
  const [history, setHistory] = useState(() =>
    startHistory({
      state: withChildBenefit(restored ?? initial),
      baseline: loadBaseline(restored !== undefined),
      // Without anything saved, this is the example of the first visit.
      preset:
        restored !== undefined
          ? null
          : initialSample && !loadFlag(SAMPLE_KEY)
            ? startDemo()
            : loadPreset(),
    }),
  );
  const { state, baseline, preset } = history.present;
  const [previewing, setPreviewing] = useState(restored !== undefined);
  const [sample, setSample] = useState(initialSample);
  const saveFailed = useSyncExternalStore(subscribeToSaving, savingFails);
  /** The user's own data during a preview, in case it could not be saved. */
  const unsaved = useRef<Doc | null>(null);
  /** Writes the latest change now instead of after the delay; null once written. */
  const pendingSave = useRef<(() => void) | null>(null);
  const moment = usePress();

  const change = useCallback(
    (fn: (doc: Doc) => Doc) => {
      const now = moment();
      setHistory((h) => {
        const next = fn(h.present);
        return record(h, { ...next, state: withChildBenefit(next.state) }, now);
      });
    },
    [moment],
  );

  const update = useCallback(
    (fn: Updater) =>
      change((doc) => {
        const draft = structuredClone(doc.state);
        fn(draft);
        return { ...doc, state: draft, preset: null };
      }),
    [change],
  );

  // Debounced autosave: everything stays in this browser. A preview is kept apart
  // from the user's own data, for this tab only.
  useEffect(() => {
    const save = () => {
      pendingSave.current = null;
      persist(state, previewing);
    };
    pendingSave.current = save;
    const id = setTimeout(() => {
      if (pendingSave.current === save) save();
    }, SAVE_DELAY_MS);
    return () => {
      clearTimeout(id);
      if (pendingSave.current === save) pendingSave.current = null;
    };
  }, [state, previewing]);

  // Do not lose the last change when the page is closed or sent to the background
  // (phones often end background pages without a `pagehide`).
  useEffect(() => {
    const flush = () => pendingSave.current?.();
    const onVisibility = () => {
      if (document.visibilityState === "hidden") flush();
    };
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  useEffect(() => persistBaseline(baseline, previewing), [baseline, previewing]);
  useEffect(() => saveFlag(SAMPLE_KEY, sample), [sample]);
  // The user's own data is untouched by a preview.
  useEffect(() => {
    if (!previewing) savePreset(preset);
  }, [preset, previewing]);
  const dismissSample = useCallback(() => setSample(false), []);

  const replace = useCallback<Store["replace"]>(
    (next, { preset: from, place = "now" } = {}) =>
      change((doc) =>
        place === "before"
          ? { ...doc, baseline: withChildBenefit(next) }
          : {
              state: next,
              baseline: place === "beside" ? doc.state : doc.baseline,
              preset: from ?? null,
            },
      ),
    [change],
  );

  const undo = useCallback(() => {
    finishTyping();
    setHistory(undoStep);
  }, []);
  const redo = useCallback(() => {
    finishTyping();
    setHistory(redoStep);
  }, []);

  const startComparison = useCallback(
    () => change((doc) => ({ ...doc, baseline: doc.state })),
    [change],
  );
  const swapComparison = useCallback(
    () =>
      change((doc) =>
        doc.baseline
          ? {
              state: inViewOf(doc.baseline, doc.state),
              baseline: doc.state,
              // Nobody noted whether the earlier figures were the user's own.
              preset: null,
            }
          : doc,
      ),
    [change],
  );
  const endComparison = useCallback<Store["endComparison"]>(
    (keep) =>
      change((doc) =>
        keep === "before" && doc.baseline
          ? { state: inViewOf(doc.baseline, doc.state), baseline: null, preset: null }
          : { ...doc, baseline: null },
      ),
    [change],
  );

  const startPreview = useCallback(
    (shared: AppState) => {
      pendingSave.current?.(); // the user's own last change
      if (!previewing) unsaved.current = savingFails() ? history.present : null;
      setPreviewing(true);
      setHistory(startHistory({ state: withChildBenefit(shared), baseline: null, preset: null }));
    },
    [previewing, history.present],
  );

  const endPreview = useCallback((keep: boolean) => {
    pendingSave.current = null;
    clearPreview();
    // The saved data was left untouched during the preview, so reload it.
    const own: Doc = unsaved.current ?? {
      state: withChildBenefit(loadInitialState().state),
      baseline: loadBaseline(false),
      preset: loadPreset(),
    };
    unsaved.current = null;
    if (keep) setSample(false);
    // Undoing brings the user's own data back.
    setHistory((h) =>
      keep
        ? startHistory({ ...h.present, baseline: own.baseline, preset: null }, [own])
        : startHistory(own),
    );
    setPreviewing(false);
  }, []);

  const time = useMemo(() => computeTime(state), [state]);
  const breakdown = useMemo(() => computeBreakdown(state, time), [state, time]);

  const store = useMemo(
    () => ({
      state,
      time,
      breakdown,
      update,
      replace,
      undo: history.past.length > 0 ? undo : null,
      redo: history.future.length > 0 ? redo : null,
      preset,
      baseline,
      startComparison,
      swapComparison,
      endComparison,
      previewing,
      startPreview,
      endPreview,
      saveFailed,
      sample: sample && !previewing,
      dismissSample,
    }),
    [
      state,
      time,
      breakdown,
      update,
      replace,
      history.past.length,
      history.future.length,
      undo,
      redo,
      preset,
      baseline,
      startComparison,
      swapComparison,
      endComparison,
      previewing,
      startPreview,
      endPreview,
      saveFailed,
      sample,
      dismissSample,
    ],
  );
  return <StoreContext.Provider value={store}>{children}</StoreContext.Provider>;
}

// oxlint-disable-next-line react/only-export-components
export function useStore(): Store {
  const store = useContext(StoreContext);
  if (!store) throw new Error("useStore must be used inside <StoreProvider>");
  return store;
}
