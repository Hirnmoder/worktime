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
  replace: (next: AppState) => void;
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

  const update = useCallback((fn: Updater) => {
    setState((prev) => {
      const draft = structuredClone(prev);
      fn(draft);
      return draft;
    });
  }, []);

  // Debounced autosave: everything stays in this browser.
  useEffect(() => {
    const id = setTimeout(() => saveLocal(STORAGE_KEY, state), SAVE_DELAY_MS);
    return () => clearTimeout(id);
  }, [state]);

  const time = useMemo(() => computeTime(state), [state]);
  const breakdown = useMemo(() => computeBreakdown(state, time), [state, time]);

  const store = useMemo(
    () => ({ state, time, breakdown, update, replace: setState }),
    [state, time, breakdown, update],
  );
  return <StoreContext.Provider value={store}>{children}</StoreContext.Provider>;
}

// oxlint-disable-next-line react/only-export-components
export function useStore(): Store {
  const store = useContext(StoreContext);
  if (!store) throw new Error("useStore must be used inside <StoreProvider>");
  return store;
}
