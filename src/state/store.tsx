import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { computeBreakdown, computeTime, type Breakdown, type TimeFigures } from "@/domain/compute";
import { createDefaultState, parseAppState, type AppState } from "@/domain/model";
import { loadLocal, saveLocal } from "@/lib/storage";

const STORAGE_KEY = "state";
const SAVE_DELAY_MS = 300;

export type Updater = (draft: AppState) => void;

interface Store {
  state: AppState;
  time: TimeFigures;
  breakdown: Breakdown;
  /** Mutate a copy of the state; the copy replaces the current state. */
  update: (fn: Updater) => void;
  /** Replace the state as the user's own data (ends a preview). */
  replace: (next: AppState) => void;
  /** True while showing shared data that is not saved. */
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
    const stored = loadLocal(STORAGE_KEY, parseAppState);
    return { state: stored ?? createDefaultState(), corrupt: false };
  } catch {
    return { state: createDefaultState(), corrupt: true };
  }
}

export function StoreProvider({ initial, children }: { initial: AppState; children: ReactNode }) {
  const [state, setState] = useState(initial);
  const [previewing, setPreviewing] = useState(false);

  const update = useCallback((fn: Updater) => {
    setState((prev) => {
      const draft = structuredClone(prev);
      fn(draft);
      return draft;
    });
  }, []);

  // Debounced autosave: everything stays in this browser. Previews are never saved.
  useEffect(() => {
    if (previewing) return;
    const id = setTimeout(() => saveLocal(STORAGE_KEY, state), SAVE_DELAY_MS);
    return () => clearTimeout(id);
  }, [state, previewing]);

  const replace = useCallback((next: AppState) => {
    setPreviewing(false);
    setState(next);
  }, []);

  const startPreview = useCallback((shared: AppState) => {
    setPreviewing(true);
    setState(shared);
  }, []);

  const endPreview = useCallback((keep: boolean) => {
    // The saved data was left untouched during the preview, so reload it.
    if (!keep) setState(loadInitialState().state);
    setPreviewing(false);
  }, []);

  const time = useMemo(() => computeTime(state), [state]);
  const breakdown = useMemo(() => computeBreakdown(state, time), [state, time]);

  const store = useMemo(
    () => ({ state, time, breakdown, update, replace, previewing, startPreview, endPreview }),
    [state, time, breakdown, update, replace, previewing, startPreview, endPreview],
  );
  return <StoreContext.Provider value={store}>{children}</StoreContext.Provider>;
}

// oxlint-disable-next-line react/only-export-components
export function useStore(): Store {
  const store = useContext(StoreContext);
  if (!store) throw new Error("useStore must be used inside <StoreProvider>");
  return store;
}
