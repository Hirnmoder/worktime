import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  computeBreakdown,
  computeTime,
  withChildBenefit,
  type Breakdown,
  type TimeFigures,
} from "@/domain/compute";
import { createDemo, startDemo } from "@/domain/demos";
import { parseStoredState, toStoredState, type AppState } from "@/domain/model";
import { backupLocal, loadLocal, removeLocal, saveLocal } from "@/lib/storage";

const STORAGE_KEY = "state";
/** Holds data that could not be read, so replacing it with defaults loses nothing. */
const BACKUP_KEY = "state-unreadable";
/** The shared data being previewed: per tab, so it survives a reload. */
const PREVIEW_KEY = "preview";
/** Set while the saved data is still the example shown on the first visit. */
const SAMPLE_KEY = "sample";
const SAVE_DELAY_MS = 300;

export type Updater = (draft: AppState) => void;

interface Store {
  state: AppState;
  time: TimeFigures;
  breakdown: Breakdown;
  /** Mutate a copy of the state; the copy replaces the current state. */
  update: (fn: Updater) => void;
  /** Replace the state (import, preset). During a preview only the preview changes. */
  replace: (next: AppState) => void;
  /** True while showing shared data that is not saved as the user's own. */
  previewing: boolean;
  /** Show `shared` without touching the user's saved data. */
  startPreview: (shared: AppState) => void;
  /** Keep the previewed data as the user's own, or go back to the saved data. */
  endPreview: (keep: boolean) => void;
  /** True while the figures are the example of the first visit, not chosen by the user. */
  sample: boolean;
  /** The user has understood that the figures are an example. */
  dismissSample: () => void;
}

const StoreContext = createContext<Store | null>(null);

function loadSample(): boolean {
  try {
    return loadLocal(SAMPLE_KEY, (data) => data === true) ?? false;
  } catch {
    return false;
  }
}

function persistSample(sample: boolean): void {
  try {
    if (sample) saveLocal(SAMPLE_KEY, true);
    else removeLocal(SAMPLE_KEY);
  } catch {
    // Storage is blocked: the next visit starts with the example again anyway.
  }
}

/**
 * Loads persisted state; reports whether stored data had to be discarded and
 * whether the state is example data the user has not chosen.
 */
export function loadInitialState(): { state: AppState; corrupt: boolean; sample: boolean } {
  try {
    const stored = loadLocal(STORAGE_KEY, parseStoredState);
    if (stored) return { state: stored, corrupt: false, sample: loadSample() };
    return { state: createDemo(startDemo()), corrupt: false, sample: true };
  } catch {
    try {
      backupLocal(STORAGE_KEY, BACKUP_KEY);
    } catch {
      // Storage is blocked or full: nothing to back up to.
    }
    return { state: createDemo(startDemo()), corrupt: true, sample: true };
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
  } catch (error) {
    console.warn("Saving failed", error);
  }
}

function clearPreview(): void {
  try {
    removeLocal(PREVIEW_KEY, sessionStorage);
  } catch {
    // Storage is blocked, so there is no saved preview either.
  }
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
  const [state, setState] = useState(() => withChildBenefit(restored ?? initial));
  const [previewing, setPreviewing] = useState(restored !== undefined);
  const [sample, setSample] = useState(initialSample);
  /** Writes the latest change now instead of after the delay; null once written. */
  const pendingSave = useRef<(() => void) | null>(null);

  const update = useCallback((fn: Updater) => {
    setState((prev) => {
      const draft = structuredClone(prev);
      fn(draft);
      return withChildBenefit(draft);
    });
  }, []);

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

  useEffect(() => persistSample(sample), [sample]);
  const dismissSample = useCallback(() => setSample(false), []);

  const replace = useCallback(
    (next: AppState) => {
      setState(withChildBenefit(next));
      // Replacing a preview leaves the user's own data, and so the example, as it is.
      if (!previewing) setSample(false);
    },
    [previewing],
  );

  const startPreview = useCallback((shared: AppState) => {
    pendingSave.current?.(); // the user's own last change
    setPreviewing(true);
    setState(withChildBenefit(shared));
  }, []);

  const endPreview = useCallback((keep: boolean) => {
    pendingSave.current = null;
    clearPreview();
    // The saved data was left untouched during the preview, so reload it.
    if (keep) setSample(false);
    else setState(withChildBenefit(loadInitialState().state));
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
      previewing,
      startPreview,
      endPreview,
      sample: sample && !previewing,
      dismissSample,
    }),
    [
      state,
      time,
      breakdown,
      update,
      replace,
      previewing,
      startPreview,
      endPreview,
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
