import { useCallback, useEffect, useReducer } from "react";
import { buildStarterCapsule } from "@/data/starterCapsule";
import {
  exportStateJson,
  importStateJson,
  loadAppState,
  saveAppState,
  type ValidationResult,
} from "@/lib/storage";
import type {
  AppState,
  ItemStatus,
  PaletteId,
  ReferenceProfile,
  WardrobeItem,
} from "@/types/wardrobe";

export type NewWardrobeItem = Omit<WardrobeItem, "id">;
export type WardrobeItemPatch = Partial<Omit<WardrobeItem, "id">>;

interface StoreInternalState {
  state: AppState;
  storageError: string | null;
  shouldPersist: boolean;
}

type StoreAction =
  | { type: "SEED_CAPSULE"; paletteId?: PaletteId | undefined }
  | { type: "START_EMPTY"; paletteId?: PaletteId | undefined }
  | { type: "ADD_ITEM"; item: WardrobeItem }
  | { type: "UPDATE_ITEM"; id: string; updates: WardrobeItemPatch }
  | { type: "DELETE_ITEM"; id: string }
  | { type: "SET_ITEM_STATUS"; id: string; status: ItemStatus }
  | { type: "UPDATE_PROFILE"; updates: Partial<ReferenceProfile> }
  | { type: "IMPORT_STATE"; state: AppState }
  | { type: "CLEAR_STORAGE_ERROR" }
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
    shouldPersist: false,
  };
}

function storeReducer(
  current: StoreInternalState,
  action: StoreAction,
): StoreInternalState {
  switch (action.type) {
    case "SEED_CAPSULE": {
      const targetPaletteId =
        action.paletteId ?? current.state.profile.activePaletteId;
      return {
        ...current,
        state: {
          ...current.state,
          seeded: true,
          items: buildStarterCapsule(targetPaletteId),
          profile: {
            ...current.state.profile,
            activePaletteId: targetPaletteId,
          },
        },
        shouldPersist: true,
      };
    }

    case "START_EMPTY": {
      const targetPaletteId =
        action.paletteId ?? current.state.profile.activePaletteId;
      return {
        ...current,
        state: {
          ...current.state,
          seeded: true,
          items: [],
          profile: {
            ...current.state.profile,
            activePaletteId: targetPaletteId,
          },
        },
        shouldPersist: true,
      };
    }

    case "ADD_ITEM":
      return {
        ...current,
        state: {
          ...current.state,
          seeded: true,
          items: [...current.state.items, action.item],
        },
        shouldPersist: true,
      };

    case "UPDATE_ITEM":
      return {
        ...current,
        state: {
          ...current.state,
          items: current.state.items.map((item) =>
            item.id === action.id ? { ...item, ...action.updates } : item,
          ),
        },
        shouldPersist: true,
      };

    case "DELETE_ITEM":
      return {
        ...current,
        state: {
          ...current.state,
          items: current.state.items.filter((item) => item.id !== action.id),
        },
        shouldPersist: true,
      };

    case "SET_ITEM_STATUS":
      return {
        ...current,
        state: {
          ...current.state,
          items: current.state.items.map((item) =>
            item.id === action.id ? { ...item, status: action.status } : item,
          ),
        },
        shouldPersist: true,
      };

    case "UPDATE_PROFILE":
      return {
        ...current,
        state: {
          ...current.state,
          profile: {
            ...current.state.profile,
            ...action.updates,
          },
        },
        shouldPersist: true,
      };

    case "IMPORT_STATE":
      return {
        ...current,
        state: action.state,
        shouldPersist: true,
      };

    case "CLEAR_STORAGE_ERROR":
      return {
        ...current,
        storageError: null,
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
      };
  }
}

export function useWardrobeStore() {
  const [store, dispatch] = useReducer(storeReducer, undefined, initStore);

  useEffect(() => {
    if (!store.shouldPersist) {
      return;
    }

    const result = saveAppState(store.state);
    if (!result.ok) {
      dispatch({ type: "SET_STORAGE_ERROR", error: result.error });
    } else {
      dispatch({ type: "MARK_PERSISTED" });
    }
  }, [store.state, store.shouldPersist]);

  const clearStorageError = useCallback(() => {
    dispatch({ type: "CLEAR_STORAGE_ERROR" });
  }, []);

  const loadStarterCapsule = useCallback((paletteId?: PaletteId) => {
    dispatch({ type: "SEED_CAPSULE", paletteId });
  }, []);

  const startEmpty = useCallback((paletteId?: PaletteId) => {
    dispatch({ type: "START_EMPTY", paletteId });
  }, []);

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

  const deleteItem = useCallback((id: string): void => {
    dispatch({ type: "DELETE_ITEM", id });
  }, []);

  const setItemStatus = useCallback((id: string, status: ItemStatus): void => {
    dispatch({ type: "SET_ITEM_STATUS", id, status });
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
      dispatch({ type: "IMPORT_STATE", state: result.state });
    }
    return result;
  }, []);

  const exportJson = useCallback((): string => {
    return exportStateJson(store.state);
  }, [store.state]);

  const resetAndReseed = useCallback((paletteId?: PaletteId): void => {
    dispatch({ type: "SEED_CAPSULE", paletteId });
  }, []);

  return {
    state: store.state,
    storageError: store.storageError,
    clearStorageError,
    loadStarterCapsule,
    startEmpty,
    addItem,
    updateItem,
    deleteItem,
    setItemStatus,
    updateProfile,
    importJson,
    exportJson,
    resetAndReseed,
  };
}
