import { useCallback, useEffect, useReducer } from "react";
import {
  clearOnboardingDraft,
  markOnboardingDraftReset,
} from "@/lib/onboardingDraft";
import {
  clearSavedAppState,
  exportStateJson,
  importStateJson,
  LEGACY_STORAGE_KEY,
  loadAppState,
  RESET_GENERATION_KEY,
  removeSavedAppStateIfUnchanged,
  type SaveResult,
  STORAGE_KEY,
  saveAppState,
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

function readResetGeneration(): string | null {
  try {
    if (typeof window === "undefined") {
      return null;
    }
    return window.localStorage.getItem(RESET_GENERATION_KEY);
  } catch {
    return null;
  }
}

function writeNextResetGeneration(): string | null {
  const next = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  try {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(RESET_GENERATION_KEY, next);
      return next;
    }
  } catch {
    // Best-effort: wardrobe keys are already cleared; fall back to null.
  }
  return null;
}

function restoreResetGeneration(previous: string | null): void {
  try {
    if (typeof window === "undefined") {
      return;
    }
    if (previous === null) {
      window.localStorage.removeItem(RESET_GENERATION_KEY);
    } else {
      window.localStorage.setItem(RESET_GENERATION_KEY, previous);
    }
  } catch {
    // Best-effort rollback on failed clearSavedAppState.
  }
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

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }
    const handleStorageChange = (event: StorageEvent) => {
      const resetKeyChanged =
        event.key === RESET_GENERATION_KEY && event.newValue !== null;
      const wardrobeKeyCleared =
        (event.key === STORAGE_KEY ||
          event.key === LEGACY_STORAGE_KEY ||
          event.key === null) &&
        event.newValue === null;
      if (resetKeyChanged || wardrobeKeyCleared) {
        dispatch({
          type: "RESET_ALL_DATA",
          generation: readResetGeneration(),
        });
      }
    };
    window.addEventListener("storage", handleStorageChange);
    return () => {
      window.removeEventListener("storage", handleStorageChange);
    };
  }, []);

  useEffect(() => {
    if (!store.shouldPersist) {
      return;
    }

    // Prevent a stale tab/realm with pre-reset state from writing its old
    // wardrobe back to localStorage after another tab reset it (even if the
    // other tab already started a fresh wardrobe).
    const persistedGeneration = readResetGeneration();
    if (
      persistedGeneration !== store.knownResetGeneration ||
      (store.hasPersistedOrLoaded && hasSavedStorageKey() === false)
    ) {
      dispatch({ type: "RESET_ALL_DATA", generation: persistedGeneration });
      return;
    }

    const result = saveAppState(store.state);
    if (!result.ok) {
      dispatch({ type: "SET_STORAGE_ERROR", error: result.error });
      return;
    }

    // Re-check generation after writing: if another tab completed a reset
    // between the pre-check and setItem, remove only our exact stale write so a
    // newer wardrobe saved by another tab is never deleted.
    const postWriteGeneration = readResetGeneration();
    if (postWriteGeneration !== store.knownResetGeneration) {
      removeSavedAppStateIfUnchanged(store.state);
      dispatch({ type: "RESET_ALL_DATA", generation: postWriteGeneration });
      return;
    }

    dispatch({ type: "MARK_PERSISTED" });
  }, [
    store.state,
    store.shouldPersist,
    store.knownResetGeneration,
    store.hasPersistedOrLoaded,
  ]);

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
    (
      paletteId?: PaletteId,
      routine?: StarterRoutine,
      colorAppetite?: ColorAppetite,
      paletteGuideAnswers?: RecommenderAnswers,
      paletteVibrancy?: PaletteVibrancy,
      paletteHarmony?: PaletteHarmony,
      wardrobeTrack?: WardrobeTrack,
    ) => {
      dispatch({
        type: "SEED_CAPSULE",
        paletteId,
        routine,
        colorAppetite,
        paletteGuideAnswers,
        paletteVibrancy,
        paletteHarmony,
        wardrobeTrack,
      });
    },
    [],
  );

  const startEmpty = useCallback(
    (
      paletteId?: PaletteId,
      routine?: StarterRoutine,
      colorAppetite?: ColorAppetite,
      paletteGuideAnswers?: RecommenderAnswers,
      paletteVibrancy?: PaletteVibrancy,
      paletteHarmony?: PaletteHarmony,
      wardrobeTrack?: WardrobeTrack,
    ) => {
      dispatch({
        type: "START_EMPTY",
        paletteId,
        routine,
        colorAppetite,
        paletteGuideAnswers,
        paletteVibrancy,
        paletteHarmony,
        wardrobeTrack,
      });
    },
    [],
  );

  const addItem = useCallback((input: NewWardrobeItem): WardrobeItem => {
    const newItem: WardrobeItem = {
      ...input,
      id: createItemId(),
    };
    dispatch({ type: "ADD_ITEM", item: newItem });
    return newItem;
  }, []);

  const updateItem = useCallback(
    (id: string, updates: WardrobeItemPatch): void => {
      dispatch({ type: "UPDATE_ITEM", id, updates });
    },
    [],
  );

  const recolorItems = useCallback(
    (updates: readonly ItemColorUpdate[]): void => {
      dispatch({ type: "RECOLOR_ITEMS", updates });
    },
    [],
  );

  const markColorEdited = useCallback((id: string): void => {
    dispatch({ type: "SET_COLOR_EDITED", id });
  }, []);

  const deleteItem = useCallback((id: string): void => {
    dispatch({ type: "DELETE_ITEM", id });
  }, []);

  const setItemStatus = useCallback((id: string, status: ItemStatus): void => {
    dispatch({ type: "SET_ITEM_STATUS", id, status });
  }, []);

  const adjustSockOwned = useCallback((id: string, delta: number): void => {
    dispatch({ type: "ADJUST_SOCK_OWNED", id, delta });
  }, []);

  const setSockTarget = useCallback((id: string, targetCount: number): void => {
    dispatch({ type: "SET_SOCK_TARGET", id, targetCount });
  }, []);

  const updateProfile = useCallback(
    (updates: Partial<ReferenceProfile>): void => {
      dispatch({ type: "UPDATE_PROFILE", updates });
    },
    [],
  );

  const importJson = useCallback((raw: string): ValidationResult => {
    const result = importStateJson(raw);
    if (result.ok) {
      dispatch({
        type: "IMPORT_STATE",
        state: result.state,
        generation: readResetGeneration(),
      });
    }
    return result;
  }, []);

  const exportJson = useCallback((): string => {
    return exportStateJson(store.state);
  }, [store.state]);

  const resetAndReseed = useCallback(
    (
      paletteId?: PaletteId,
      routine?: StarterRoutine,
      colorAppetite?: ColorAppetite,
      paletteGuideAnswers?: RecommenderAnswers,
      paletteVibrancy?: PaletteVibrancy,
      paletteHarmony?: PaletteHarmony,
      wardrobeTrack?: WardrobeTrack,
    ): void => {
      dispatch({
        type: "SEED_CAPSULE",
        paletteId,
        routine,
        colorAppetite,
        paletteGuideAnswers,
        paletteVibrancy,
        paletteHarmony,
        wardrobeTrack,
      });
    },
    [],
  );

  const syncRoutine = useCallback((routine: StarterRoutine): void => {
    dispatch({ type: "SYNC_ROUTINE", routine });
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
