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
import { computeBreakdown, computeTime, type Breakdown, type TimeFigures } from "@/domain/compute";
import { createDefaultState, parseStoredState, toStoredState, type AppState } from "@/domain/model";
import { backupLocal, loadLocal, removeLocal, saveLocal } from "@/lib/storage";

const STORAGE_KEY = "state";
/** Holds data that could not be read, so replacing it with defaults loses nothing. */
const BACKUP_KEY = "state-unreadable";
/** The shared data being previewed: per tab, so it survives a reload. */
const PREVIEW_KEY = "preview";
const SAVE_DELAY_MS = 300;

export type Updater = (draft: AppState) => void;

interface Store {
  state: AppState;
  time: TimeFigures;
  breakdown: Breakdown;
  /** Mutate a copy of the state; the copy replaces the current state. */
  update: (fn: Updater) => void;
  /** Replace the state (import, reset). During a preview only the preview changes. */
  replace: (next: AppState) => void;
  /** True while showing shared data that is not saved as the user's own. */
  previewing: boolean;
  /** Show `shared` without touching the user's saved data. */
  startPreview: (shared: AppState) => void;
  /** Keep the previewed data as the user's own, or go back to the saved data. */
  endPreview: (keep: boolean) => void;
}

const StoreContext = createContext<Store | null>(null);

/** Loads persisted state; reports whether stored data had to be discarded. */
export function loadInitialState(): { state: AppState; corrupt: boolean } {
  try {
    const stored = loadLocal(STORAGE_KEY, parseStoredState);
    return { state: stored ?? createDefaultState(), corrupt: false };
  } catch {
    try {
      backupLocal(STORAGE_KEY, BACKUP_KEY);
    } catch {
      // Storage is blocked or full: nothing to back up to.
    }
    return { state: createDefaultState(), corrupt: true };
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

export function StoreProvider({ initial, children }: { initial: AppState; children: ReactNode }) {
  const [restored] = useState(loadPreview);
  const [state, setState] = useState(restored ?? initial);
  const [previewing, setPreviewing] = useState(restored !== undefined);
  /** Writes the latest change now instead of after the delay; null once written. */
  const pendingSave = useRef<(() => void) | null>(null);

  const update = useCallback((fn: Updater) => {
    setState((prev) => {
      const draft = structuredClone(prev);
      fn(draft);
      return draft;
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

  const startPreview = useCallback((shared: AppState) => {
    pendingSave.current?.(); // the user's own last change
    setPreviewing(true);
    setState(shared);
  }, []);

  const endPreview = useCallback((keep: boolean) => {
    pendingSave.current = null;
    clearPreview();
    // The saved data was left untouched during the preview, so reload it.
    if (!keep) setState(loadInitialState().state);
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
      replace: setState,
      previewing,
      startPreview,
      endPreview,
    }),
    [state, time, breakdown, update, previewing, startPreview, endPreview],
  );
  return <StoreContext.Provider value={store}>{children}</StoreContext.Provider>;
}

// oxlint-disable-next-line react/only-export-components
export function useStore(): Store {
  const store = useContext(StoreContext);
  if (!store) throw new Error("useStore must be used inside <StoreProvider>");
  return store;
}
