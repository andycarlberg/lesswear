import { useCallback, useReducer, useRef } from "react";
import { useWardrobePersistence } from "@/hooks/useWardrobePersistence";
import {
  clearOnboardingDraft,
  markOnboardingDraftReset,
} from "@/lib/onboardingDraft";
import {
  readResetGeneration,
  restoreResetGeneration,
  writeNextResetGeneration,
} from "@/lib/resetGeneration";
import {
  clearSavedAppState,
  exportStateJson,
  importStateJson,
  LEGACY_STORAGE_KEY,
  loadAppState,
  type SaveResult,
  STORAGE_KEY,
  type ValidationResult,
} from "@/lib/storage";
import type { ItemColorUpdate, WardrobeItemPatch } from "@/lib/wardrobeReducer";
import { type StoreInternalState, storeReducer } from "@/lib/wardrobeReducer";
import type {
  ColorAppetite,
  ItemStatus,
  PaletteHarmony,
  PaletteId,
  PaletteVibrancy,
  RecommenderAnswers,
  ReferenceProfile,
  StarterRoutine,
  WardrobeItem,
  WardrobeTrack,
} from "@/types/wardrobe";

export type { ItemColorUpdate, WardrobeItemPatch } from "@/lib/wardrobeReducer";

export type NewWardrobeItem = Omit<WardrobeItem, "id">;

export type ImportJsonResult = ValidationResult & {
  persisted?: boolean | undefined;
};

export interface ImportJsonOptions {
  readonly preservePersistenceBlock?: boolean | undefined;
}

// Issue #152: one SeedOptions object replaces the shared 7-positional-arg
// seed signature. The positional form stays accepted because ReferenceView's
// re-seed prop and unowned suites still call positionally; both forms map to
// the identical action payload, so reducer behavior is unchanged.
export interface SeedOptions {
  paletteId?: PaletteId | undefined;
  routine?: StarterRoutine | undefined;
  colorAppetite?: ColorAppetite | undefined;
  guideAnswers?: RecommenderAnswers | undefined;
  vibrancy?: PaletteVibrancy | undefined;
  harmony?: PaletteHarmony | undefined;
  track?: WardrobeTrack | undefined;
}

type LegacySeedPositionals = [
  routine?: StarterRoutine | undefined,
  colorAppetite?: ColorAppetite | undefined,
  guideAnswers?: RecommenderAnswers | undefined,
  vibrancy?: PaletteVibrancy | undefined,
  harmony?: PaletteHarmony | undefined,
  track?: WardrobeTrack | undefined,
];

function resolveSeedOptions(
  options: SeedOptions | PaletteId | undefined,
  legacy: LegacySeedPositionals,
): SeedOptions {
  // Legacy positional callers may legitimately pass undefined for paletteId
  // while still supplying later args (e.g. startEmpty(undefined, routine, ...)),
  // so both the string and the undefined branch must map the legacy positionals.
  if (options === undefined || typeof options === "string") {
    return {
      paletteId: options,
      routine: legacy[0],
      colorAppetite: legacy[1],
      guideAnswers: legacy[2],
      vibrancy: legacy[3],
      harmony: legacy[4],
      track: legacy[5],
    };
  }
  return options;
}

function hasSavedStorageKey(): boolean | null {
  try {
    if (typeof window === "undefined") {
      return null;
    }
    return (
      window.localStorage.getItem(STORAGE_KEY) !== null ||
      window.localStorage.getItem(LEGACY_STORAGE_KEY) !== null
    );
  } catch {
    return null;
  }
}

function createItemId(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }
  return `item-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function initStore(): StoreInternalState {
  const { state, storageError } = loadAppState();
  return {
    state,
    storageError,
    preservedLoadError: storageError,
    persistenceBlocked: storageError !== null,
    shouldPersist: false,
    knownResetGeneration: readResetGeneration(),
    hasPersistedOrLoaded:
      storageError === null && hasSavedStorageKey() === true,
  };
}

export function useWardrobeStore() {
  const [store, dispatch] = useReducer(storeReducer, undefined, initStore);
  const persistenceBlockedRef = useRef(store.persistenceBlocked);
  persistenceBlockedRef.current = store.persistenceBlocked;

  useWardrobePersistence(store, dispatch, hasSavedStorageKey);

  const clearStorageError = useCallback(() => {
    dispatch({ type: "CLEAR_STORAGE_ERROR" });
  }, []);

  const discardPreservedStorage = useCallback(() => {
    const result = clearSavedAppState();
    if (!result.ok) {
      dispatch({ type: "SET_STORAGE_ERROR", error: result.error });
      return;
    }
    // Issue #144: a destructive reset must invalidate pre-reset onboarding drafts, same-tab and cross-tab.
    clearOnboardingDraft();
    markOnboardingDraftReset();
    dispatch({ type: "RESOLVE_LOAD_ERROR" });
  }, []);

  const loadStarterCapsule = useCallback(
    (options?: SeedOptions | PaletteId, ...legacy: LegacySeedPositionals) => {
      const seed = resolveSeedOptions(options, legacy);
      dispatch({
        type: "SEED_CAPSULE",
        paletteId: seed.paletteId,
        routine: seed.routine,
        colorAppetite: seed.colorAppetite,
        paletteGuideAnswers: seed.guideAnswers,
        paletteVibrancy: seed.vibrancy,
        paletteHarmony: seed.harmony,
        wardrobeTrack: seed.track,
        now: Date.now(),
      });
    },
    [],
  );

  const startEmpty = useCallback(
    (options?: SeedOptions | PaletteId, ...legacy: LegacySeedPositionals) => {
      const seed = resolveSeedOptions(options, legacy);
      dispatch({
        type: "START_EMPTY",
        paletteId: seed.paletteId,
        routine: seed.routine,
        colorAppetite: seed.colorAppetite,
        paletteGuideAnswers: seed.guideAnswers,
        paletteVibrancy: seed.vibrancy,
        paletteHarmony: seed.harmony,
        wardrobeTrack: seed.track,
        now: Date.now(),
      });
    },
    [],
  );

  const addItem = useCallback((input: NewWardrobeItem): WardrobeItem => {
    const newItem: WardrobeItem = {
      ...input,
      id: createItemId(),
    };
    dispatch({ type: "ADD_ITEM", item: newItem, now: Date.now() });
    return newItem;
  }, []);

  const updateItem = useCallback(
    (id: string, updates: WardrobeItemPatch): void => {
      dispatch({ type: "UPDATE_ITEM", id, updates, now: Date.now() });
    },
    [],
  );

  const recolorItems = useCallback(
    (updates: readonly ItemColorUpdate[]): void => {
      dispatch({ type: "RECOLOR_ITEMS", updates, now: Date.now() });
    },
    [],
  );

  const markColorEdited = useCallback((id: string): void => {
    dispatch({ type: "SET_COLOR_EDITED", id, now: Date.now() });
  }, []);

  const deleteItem = useCallback((id: string): void => {
    dispatch({ type: "DELETE_ITEM", id, now: Date.now() });
  }, []);

  const setItemStatus = useCallback((id: string, status: ItemStatus): void => {
    dispatch({ type: "SET_ITEM_STATUS", id, status, now: Date.now() });
  }, []);

  const adjustSockOwned = useCallback((id: string, delta: number): void => {
    dispatch({ type: "ADJUST_SOCK_OWNED", id, delta, now: Date.now() });
  }, []);

  const setSockTarget = useCallback((id: string, targetCount: number): void => {
    dispatch({ type: "SET_SOCK_TARGET", id, targetCount, now: Date.now() });
  }, []);

  const updateProfile = useCallback(
    (updates: Partial<ReferenceProfile>): void => {
      dispatch({ type: "UPDATE_PROFILE", updates, now: Date.now() });
    },
    [],
  );

  const importJson = useCallback(
    (raw: string, options?: ImportJsonOptions): ImportJsonResult => {
      const result = importStateJson(raw);
      if (result.ok) {
        const persisted = !(
          options?.preservePersistenceBlock && persistenceBlockedRef.current
        );
        dispatch({
          type: "IMPORT_STATE",
          state: result.state,
          generation: readResetGeneration(),
          ...(options?.preservePersistenceBlock
            ? { preservePersistenceBlock: true }
            : {}),
        });
        return { ...result, persisted };
      }
      return result;
    },
    [],
  );

  const exportJson = useCallback((): string => {
    return exportStateJson(store.state);
  }, [store.state]);

  const resetAndReseed = useCallback(
    (
      options?: SeedOptions | PaletteId,
      ...legacy: LegacySeedPositionals
    ): void => {
      const seed = resolveSeedOptions(options, legacy);
      dispatch({
        type: "SEED_CAPSULE",
        paletteId: seed.paletteId,
        routine: seed.routine,
        colorAppetite: seed.colorAppetite,
        paletteGuideAnswers: seed.guideAnswers,
        paletteVibrancy: seed.vibrancy,
        paletteHarmony: seed.harmony,
        wardrobeTrack: seed.track,
        now: Date.now(),
      });
    },
    [],
  );

  const syncRoutine = useCallback((routine: StarterRoutine): void => {
    dispatch({ type: "SYNC_ROUTINE", routine, now: Date.now() });
  }, []);

  const resetAllData = useCallback((): SaveResult => {
    const previousGeneration = readResetGeneration();
    // Bump generation before removing keys so no stale tab can pass its
    // pre/post-write generation check during key removal.
    const nextGeneration = writeNextResetGeneration();
    const result = clearSavedAppState();
    if (!result.ok) {
      restoreResetGeneration(previousGeneration);
      dispatch({ type: "SET_STORAGE_ERROR", error: result.error });
      return result;
    }
    // Issue #144: a destructive reset must invalidate pre-reset onboarding drafts, same-tab and cross-tab.
    clearOnboardingDraft();
    markOnboardingDraftReset();
    dispatch({ type: "RESET_ALL_DATA", generation: nextGeneration });
    return result;
  }, []);

  return {
    state: store.state,
    storageError: store.storageError,
    persistenceBlocked: store.persistenceBlocked,
    clearStorageError,
    discardPreservedStorage,
    loadStarterCapsule,
    startEmpty,
    addItem,
    updateItem,
    recolorItems,
    markColorEdited,
    deleteItem,
    setItemStatus,
    adjustSockOwned,
    setSockTarget,
    updateProfile,
    importJson,
    exportJson,
    resetAndReseed,
    resetAllData,
    syncRoutine,
  };
}
