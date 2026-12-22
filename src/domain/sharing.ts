import {
  DATA_VERSION,
  migrateAppState,
  newId,
  parseAppState,
  type AppState,
  type Earning,
  type Language,
} from "./model";
import { ShareError, decodeShare, encodeShare } from "@/lib/share";

/**
 * Shared links carry the figures, not the sharer's device preferences: item ids
 * (long, random and meaningless elsewhere), the UI language and collapsed
 * sections are left out and filled in by the receiver.
 */
type SharedState = Omit<AppState, "settings" | "earnings" | "expenses" | "view"> & {
  settings: Omit<AppState["settings"], "language">;
  earnings: Omit<Earning, "id">[];
  expenses: { [K in keyof AppState["expenses"]]: Omit<AppState["expenses"][K][number], "id">[] };
  view: Omit<AppState["view"], "collapsed">;
};

function stripIds<T extends { id: string }>(items: readonly T[]): Omit<T, "id">[] {
  return items.map(({ id: _id, ...rest }) => rest);
}

export function toSharedState(state: AppState): SharedState {
  const { language: _language, ...settings } = state.settings;
  const { collapsed: _collapsed, ...view } = state.view;
  const { recurring, oneOff, savings, deductible } = state.expenses;
  return {
    ...state,
    settings,
    earnings: stripIds(state.earnings),
    expenses: {
      recurring: stripIds(recurring),
      oneOff: stripIds(oneOff),
      savings: stripIds(savings),
      deductible: stripIds(deductible),
    },
    view,
  };
}

function withIds(items: unknown): unknown {
  return Array.isArray(items)
    ? items.map((item: unknown) =>
        typeof item === "object" && item !== null ? { ...item, id: newId() } : item,
      )
    : items;
}

/** Validates shared data and completes it with the receiver's preferences. */
export function fromSharedState(
  data: unknown,
  receiver: { language: Language; collapsed: AppState["view"]["collapsed"] },
): AppState {
  const shared = data as Partial<
    Record<"settings" | "expenses" | "view", Record<string, unknown>>
  > & {
    earnings?: unknown;
  };
  if (typeof shared !== "object" || shared === null) throw new ShareError("No shared data.");
  const expenses = Object.fromEntries(
    Object.entries(shared.expenses ?? {}).map(([key, items]) => [key, withIds(items)]),
  );
  return parseAppState({
    ...shared,
    settings: { ...shared.settings, language: receiver.language },
    earnings: withIds(shared.earnings),
    expenses,
    view: { ...shared.view, collapsed: receiver.collapsed },
  });
}

export function encodeSharedState(state: AppState): Promise<string> {
  return encodeShare(toSharedState(state), DATA_VERSION);
}

/** Decodes a share token; throws ShareError for broken, foreign or newer data. */
export async function decodeSharedState(
  token: string,
  receiver: Parameters<typeof fromSharedState>[1],
): Promise<AppState> {
  const { version, data } = await decodeShare(token);
  if (version > DATA_VERSION) throw new ShareError("The link was made by a newer WorkTime.");
  try {
    return fromSharedState(
      version === DATA_VERSION ? data : migrateAppState(data, version),
      receiver,
    );
  } catch (error) {
    throw new ShareError("The shared data is invalid.", { cause: error });
  }
}
