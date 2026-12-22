import type { Dispatch } from "react";
import { useEffect } from "react";
import { readResetGeneration } from "@/lib/resetGeneration";
import {
  LEGACY_STORAGE_KEY,
  RESET_GENERATION_KEY,
  removeSavedAppStateIfUnchanged,
  STORAGE_KEY,
  saveAppState,
} from "@/lib/storage";
import type { StoreAction, StoreInternalState } from "@/lib/wardrobeReducer";

// Issue #146: cross-tab reset-generation effects. hasSavedStorageKey stays
// single-homed in useWardrobeStore (locked decision) and is injected here
// because the persist guard consumes it.
export function useWardrobePersistence(
  store: StoreInternalState,
  dispatch: Dispatch<StoreAction>,
  hasSavedStorageKey: () => boolean | null,
): void {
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
  }, [dispatch]);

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
    dispatch,
    hasSavedStorageKey,
  ]);
}
