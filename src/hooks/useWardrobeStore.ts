import { useCallback, useEffect, useReducer } from "react";
import { DEFAULT_STARTER_ROUTINE } from "@/data/routineOptions";
import {
  buildSeededCloset,
  planRoutineSync,
  resolveGeneratedNotes,
} from "@/lib/seeding";
import {
  clearSavedAppState,
  createDefaultState,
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
import {
  type AppState,
  type ColorAppetite,
  DEFAULT_WARDROBE_TRACK,
  type ItemStatus,
  type PaletteHarmony,
  type PaletteId,
  type PaletteVibrancy,
  type RecommenderAnswers,
  type ReferenceProfile,
  SOCK_GARMENT_TYPES,
  type StarterRoutine,
  type WardrobeItem,
  type WardrobeTrack,
} from "@/types/wardrobe";

export type NewWardrobeItem = Omit<WardrobeItem, "id">;
export type WardrobeItemPatch = Partial<Omit<WardrobeItem, "id">>;

export interface ItemColorUpdate {
  readonly id: string;
  readonly colorName: string;
  readonly colorHex: string;
  readonly title?: string | undefined;
}

interface StoreInternalState {
  state: AppState;
  storageError: string | null;
  preservedLoadError: string | null;
  persistenceBlocked: boolean;
  shouldPersist: boolean;
  knownResetGeneration: string | null;
  hasPersistedOrLoaded: boolean;
}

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

type StoreAction =
  | {
      type: "SEED_CAPSULE";
      paletteId?: PaletteId | undefined;
      routine?: StarterRoutine | undefined;
      colorAppetite?: ColorAppetite | undefined;
      paletteGuideAnswers?: RecommenderAnswers | undefined;
      paletteVibrancy?: PaletteVibrancy | undefined;
      paletteHarmony?: PaletteHarmony | undefined;
      wardrobeTrack?: WardrobeTrack | undefined;
    }
  | { type: "SYNC_ROUTINE"; routine: StarterRoutine }
  | {
      type: "START_EMPTY";
      paletteId?: PaletteId | undefined;
      routine?: StarterRoutine | undefined;
      colorAppetite?: ColorAppetite | undefined;
      paletteGuideAnswers?: RecommenderAnswers | undefined;
      paletteVibrancy?: PaletteVibrancy | undefined;
      paletteHarmony?: PaletteHarmony | undefined;
      wardrobeTrack?: WardrobeTrack | undefined;
    }
  | { type: "ADD_ITEM"; item: WardrobeItem }
  | { type: "UPDATE_ITEM"; id: string; updates: WardrobeItemPatch }
  | { type: "SET_COLOR_EDITED"; id: string }
  | { type: "RECOLOR_ITEMS"; updates: readonly ItemColorUpdate[] }
  | { type: "DELETE_ITEM"; id: string }
  | { type: "SET_ITEM_STATUS"; id: string; status: ItemStatus }
  | { type: "ADJUST_SOCK_OWNED"; id: string; delta: number }
  | { type: "SET_SOCK_TARGET"; id: string; targetCount: number }
  | { type: "UPDATE_PROFILE"; updates: Partial<ReferenceProfile> }
  | { type: "IMPORT_STATE"; state: AppState; generation: string | null }
  | { type: "CLEAR_STORAGE_ERROR" }
  | { type: "RESOLVE_LOAD_ERROR" }
  | { type: "RESET_ALL_DATA"; generation: string | null }
  | { type: "SET_STORAGE_ERROR"; error: string }
  | { type: "MARK_PERSISTED" };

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

function applyMutation(
  current: StoreInternalState,
  nextState: AppState,
): StoreInternalState {
  if (current.persistenceBlocked) {
    return {
      ...current,
      state: nextState,
      storageError: current.storageError ?? current.preservedLoadError,
      shouldPersist: false,
    };
  }
  return {
    ...current,
    state: nextState,
    shouldPersist: true,
  };
}

function isSockGarment(garmentType: WardrobeItem["garmentType"]): boolean {
  return SOCK_GARMENT_TYPES.some((sockType) => sockType === garmentType);
}

/**
 * Issue #109: the store owns the sock quantity contract at the mutation
 * boundary. Sock items always carry bounded integer pair counts with the
 * status derived from them (never "Upgrade"), so an ADD_ITEM or UPDATE_ITEM
 * caller that omits the fields still persists a validator-clean item.
 * Non-sock items never carry quantity keys at all — converting a silhouette
 * strips them (key absent, not merely undefined) so persisted state and the
 * shopping export honor the non-sock contract.
 */
function normalizeSockContract(item: WardrobeItem): WardrobeItem {
  if (!isSockGarment(item.garmentType)) {
    // Key PRESENCE, not value: a conversion payload can carry explicit
    // `undefined` values (the sheet's sock→non-sock save), which leave the
    // keys present-but-undefined — the early-out must not mistake that for
    // an already-clean item.
    if (
      !Object.hasOwn(item, "ownedCount") &&
      !Object.hasOwn(item, "targetCount") &&
      !Object.hasOwn(item, "targetEdited") &&
      !Object.hasOwn(item, "notesEdited")
    ) {
      return item;
    }
    const stripped: WardrobeItem = { ...item };
    delete stripped.ownedCount;
    delete stripped.targetCount;
    delete stripped.targetEdited;
    delete stripped.notesEdited;
    return stripped;
  }
  const rawTarget = item.targetCount;
  const rawOwned = item.ownedCount;
  const targetCount = Math.min(
    Math.max(
      Math.trunc(
        typeof rawTarget === "number" && Number.isFinite(rawTarget)
          ? rawTarget
          : 1,
      ),
      1,
    ),
    99,
  );
  const ownedCount = Math.min(
    Math.max(
      Math.trunc(
        typeof rawOwned === "number" && Number.isFinite(rawOwned)
          ? rawOwned
          : 0,
      ),
      0,
    ),
    99,
  );
  const status: ItemStatus = ownedCount >= targetCount ? "Owned" : "Need";
  return { ...item, ownedCount, targetCount, status };
}

function storeReducer(
  current: StoreInternalState,
  action: StoreAction,
): StoreInternalState {
  switch (action.type) {
    case "SEED_CAPSULE": {
      const targetPaletteId =
        action.paletteId ?? current.state.profile.activePaletteId;
      const targetRoutine =
        action.routine ??
        current.state.profile.starterRoutine ??
        DEFAULT_STARTER_ROUTINE;
      const targetColorAppetite =
        action.colorAppetite ?? current.state.profile.colorAppetite;
      const targetVibrancy =
        action.paletteVibrancy ?? current.state.profile.paletteVibrancy;
      const targetHarmony =
        action.paletteHarmony ?? current.state.profile.paletteHarmony;
      const targetTrack =
        action.wardrobeTrack ??
        current.state.profile.wardrobeTrack ??
        DEFAULT_WARDROBE_TRACK;
      const nextProfile: ReferenceProfile = {
        ...current.state.profile,
        activePaletteId: targetPaletteId,
        starterRoutine: targetRoutine,
      };
      if (action.wardrobeTrack !== undefined) {
        nextProfile.wardrobeTrack = action.wardrobeTrack;
      }
      if (targetColorAppetite !== undefined) {
        nextProfile.colorAppetite = targetColorAppetite;
      }
      if (action.paletteGuideAnswers !== undefined) {
        nextProfile.paletteGuideAnswers = action.paletteGuideAnswers;
      }
      if (targetVibrancy !== undefined) {
        nextProfile.paletteVibrancy = targetVibrancy;
      }
      if (targetHarmony !== undefined) {
        nextProfile.paletteHarmony = targetHarmony;
      }
      return applyMutation(current, {
        ...current.state,
        seeded: true,
        items: buildSeededCloset(
          targetPaletteId,
          targetRoutine,
          targetColorAppetite,
          { vibrancy: targetVibrancy, harmony: targetHarmony },
          targetTrack,
        ),
        profile: nextProfile,
      });
    }

    case "SYNC_ROUTINE": {
      const plan = planRoutineSync(
        current.state.items,
        current.state.profile.activePaletteId,
        action.routine,
        current.state.profile.colorAppetite,
        {
          vibrancy: current.state.profile.paletteVibrancy,
          harmony: current.state.profile.paletteHarmony,
        },
        current.state.profile.wardrobeTrack ?? DEFAULT_WARDROBE_TRACK,
      );
      return applyMutation(current, {
        ...current.state,
        seeded: true,
        items: plan.nextItems,
        profile: {
          ...current.state.profile,
          starterRoutine: action.routine,
        },
      });
    }

    case "START_EMPTY": {
      const targetPaletteId =
        action.paletteId ?? current.state.profile.activePaletteId;
      const nextProfile: ReferenceProfile = {
        ...current.state.profile,
        activePaletteId: targetPaletteId,
      };
      if (action.wardrobeTrack !== undefined) {
        nextProfile.wardrobeTrack = action.wardrobeTrack;
      }
      if (action.routine !== undefined) {
        nextProfile.starterRoutine = action.routine;
      }
      if (action.colorAppetite !== undefined) {
        nextProfile.colorAppetite = action.colorAppetite;
      }
      if (action.paletteGuideAnswers !== undefined) {
        nextProfile.paletteGuideAnswers = action.paletteGuideAnswers;
      }
      if (action.paletteVibrancy !== undefined) {
        nextProfile.paletteVibrancy = action.paletteVibrancy;
      }
      if (action.paletteHarmony !== undefined) {
        nextProfile.paletteHarmony = action.paletteHarmony;
      }
      return applyMutation(current, {
        ...current.state,
        seeded: true,
        items: [],
        profile: nextProfile,
      });
    }

    case "ADD_ITEM":
      return applyMutation(current, {
        ...current.state,
        seeded: true,
        items: [...current.state.items, normalizeSockContract(action.item)],
      });

    case "UPDATE_ITEM": {
      // Color provenance (Option C tri-state, fail-open): only colorEdited:
      // true is ever written. A color change (user picked a different swatch
      // or color label) or an explicit colorEdited: true stamps provenance;
      // colorEdited: false in a patch is ignored — absence stays absent so
      // generator-fresh items remain eligible for suggestion. Unchanged
      // color fields in a full-sheet save do not count as a color edit.
      // Notes provenance (issue #109 review): a notes change or an explicit
      // notesEdited: true stamps notesEdited — a notes-edited zero-owned
      // sock group is user content that routine sync must never trim.
      const { colorEdited, ...restUpdates } = action.updates;
      const targetItem = current.state.items.find(
        (candidate) => candidate.id === action.id,
      );
      const shouldStampNotesEdited =
        restUpdates.notesEdited === true ||
        (restUpdates.notes !== undefined &&
          targetItem !== undefined &&
          restUpdates.notes !== targetItem.notes);
      if (shouldStampNotesEdited && restUpdates.notesEdited === undefined) {
        restUpdates.notesEdited = true;
      }
      return applyMutation(current, {
        ...current.state,
        items: current.state.items.map((item) => {
          if (item.id !== action.id) {
            return item;
          }
          const updated: WardrobeItem = { ...item, ...restUpdates };
          const shouldStampColorEdited =
            colorEdited === true ||
            // Compare hexes case-insensitively: ItemDetailSheet normalizes
            // colorHex to uppercase on every save, so a case-only diff is not
            // a color change and must not stamp provenance.
            (restUpdates.colorHex !== undefined &&
              restUpdates.colorHex.trim().toUpperCase() !==
                item.colorHex.trim().toUpperCase()) ||
            (restUpdates.colorName !== undefined &&
              restUpdates.colorName !== item.colorName);
          const normalized = normalizeSockContract(updated);
          return shouldStampColorEdited
            ? { ...normalized, colorEdited: true }
            : normalized;
        }),
      });
    }

    case "SET_COLOR_EDITED": {
      // Keep-dismissal path for the drift disclosure: stamps colorEdited: true
      // ("the user explicitly kept this color"). No-op for unknown ids.
      if (!current.state.items.some((item) => item.id === action.id)) {
        return current;
      }
      return applyMutation(current, {
        ...current.state,
        items: current.state.items.map((item) =>
          item.id === action.id ? { ...item, colorEdited: true } : item,
        ),
      });
    }

    case "RECOLOR_ITEMS": {
      if (action.updates.length === 0) {
        return current;
      }
      const updatesById = new Map<string, ItemColorUpdate>(
        action.updates.map((update) => [update.id, update]),
      );
      let hasMatch = false;
      const nextItems = current.state.items.map((item) => {
        const update = updatesById.get(item.id);
        if (update === undefined) {
          return item;
        }
        hasMatch = true;
        // Issue #66: a recolor recommendation (seed drift or off-palette
        // remediation) that changes the resolved finish must carry the
        // generated notes with it; user-authored notes are preserved inside
        // resolveGeneratedNotes (undefined means leave untouched).
        const nextNotes = resolveGeneratedNotes(
          item.garmentType,
          current.state.profile.wardrobeTrack ?? DEFAULT_WARDROBE_TRACK,
          update.colorName,
          item.notes,
        );
        return {
          ...item,
          colorName: update.colorName,
          colorHex: update.colorHex,
          ...(update.title !== undefined ? { title: update.title } : {}),
          ...(nextNotes !== undefined ? { notes: nextNotes } : {}),
        };
      });
      if (!hasMatch) {
        return current;
      }
      return applyMutation(current, {
        ...current.state,
        items: nextItems,
      });
    }

    case "DELETE_ITEM":
      return applyMutation(current, {
        ...current.state,
        items: current.state.items.filter((item) => item.id !== action.id),
      });

    case "SET_ITEM_STATUS":
      // Issue #109: route through the sock normalizer so a status dispatch on
      // a sock group can never persist "Upgrade" or desync status from its
      // pair counts — sock status is count-derived, whatever the caller asks
      // for. Non-sock items pass through unchanged.
      return applyMutation(current, {
        ...current.state,
        items: current.state.items.map((item) =>
          item.id === action.id
            ? normalizeSockContract({ ...item, status: action.status })
            : item,
        ),
      });

    case "ADJUST_SOCK_OWNED": {
      // Issue #109: sock items carry an owned/target pair count pair; status
      // re-derives from the counts (never "Upgrade"). No-op for unknown or
      // non-sock ids — quantities must stay undefined on non-sock items.
      const sockItem = current.state.items.find(
        (item) => item.id === action.id,
      );
      if (
        sockItem === undefined ||
        !SOCK_GARMENT_TYPES.some((type) => type === sockItem.garmentType)
      ) {
        return current;
      }
      // The adjustment ceiling is the target only while the group is below
      // it; surplus pairs kept by a lowered target must decrement one at a
      // time, so the ceiling is never below the current owned count.
      // Quantities are integers: reject non-finite deltas and truncate the
      // DELTA itself before it applies — truncating the sum would let a
      // fractional delta (-0.5) remove an extra pair.
      if (!Number.isFinite(action.delta)) {
        return current;
      }
      const currentOwned = sockItem.ownedCount ?? 0;
      const adjustmentCeiling = Math.max(
        sockItem.targetCount ?? 0,
        currentOwned,
      );
      const nextOwned = Math.min(
        Math.max(currentOwned + Math.trunc(action.delta), 0),
        adjustmentCeiling,
      );
      const nextStatus: ItemStatus =
        nextOwned >= (sockItem.targetCount ?? 0) ? "Owned" : "Need";
      return applyMutation(current, {
        ...current.state,
        items: current.state.items.map((item) =>
          item.id === action.id
            ? { ...item, ownedCount: nextOwned, status: nextStatus }
            : item,
        ),
      });
    }

    case "SET_SOCK_TARGET": {
      const sockItem = current.state.items.find(
        (item) => item.id === action.id,
      );
      if (
        sockItem === undefined ||
        !SOCK_GARMENT_TYPES.some((type) => type === sockItem.garmentType)
      ) {
        return current;
      }
      // Targets are integers 1..99: reject non-finite values and truncate
      // fractional ones before the bounds apply.
      if (!Number.isFinite(action.targetCount)) {
        return current;
      }
      const nextTarget = Math.min(
        Math.max(Math.trunc(action.targetCount), 1),
        99,
      );
      const nextStatus: ItemStatus =
        (sockItem.ownedCount ?? 0) >= nextTarget ? "Owned" : "Need";
      return applyMutation(current, {
        ...current.state,
        items: current.state.items.map((item) =>
          item.id === action.id
            ? {
                ...item,
                targetCount: nextTarget,
                targetEdited: true,
                status: nextStatus,
              }
            : item,
        ),
      });
    }

    case "UPDATE_PROFILE":
      return applyMutation(current, {
        ...current.state,
        profile: {
          ...current.state.profile,
          ...action.updates,
        },
      });

    case "IMPORT_STATE":
      return {
        ...current,
        state: action.state,
        storageError: null,
        preservedLoadError: null,
        persistenceBlocked: false,
        shouldPersist: true,
        knownResetGeneration: action.generation,
        hasPersistedOrLoaded: false,
      };

    case "CLEAR_STORAGE_ERROR":
      return {
        ...current,
        storageError: null,
      };

    case "RESOLVE_LOAD_ERROR":
      return {
        ...current,
        storageError: null,
        preservedLoadError: null,
        persistenceBlocked: false,
        shouldPersist: current.state.seeded || current.state.items.length > 0,
      };

    case "RESET_ALL_DATA":
      return {
        state: createDefaultState(),
        storageError: null,
        preservedLoadError: null,
        persistenceBlocked: false,
        shouldPersist: false,
        knownResetGeneration: action.generation,
        hasPersistedOrLoaded: false,
      };

    case "SET_STORAGE_ERROR":
      return {
        ...current,
        storageError: action.error,
        shouldPersist: false,
      };

    case "MARK_PERSISTED":
      return {
        ...current,
        storageError: null,
        shouldPersist: false,
        hasPersistedOrLoaded: true,
      };
  }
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
