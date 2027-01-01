import { DEFAULT_STARTER_ROUTINE } from "@/data/routineOptions";
import { normalizeItemFinish } from "@/lib/finishContract";
import { buildSeededCloset, planRoutineSync } from "@/lib/seeding";
import { isLegacySeededNote } from "@/lib/shoppingGuide";
import {
  clampSockOwned,
  clampSockTargetCount,
  isSockGarmentType,
  normalizeSockContract,
  sockStatusFromCounts,
} from "@/lib/sockContract";
import { createDefaultState } from "@/lib/storage";
import {
  type AppState,
  type ColorAppetite,
  DEFAULT_WARDROBE_TRACK,
  type DeletedItemTombstones,
  type ItemStatus,
  type PaletteHarmony,
  type PaletteId,
  type PaletteVibrancy,
  PROFILE_SYNC_FIELDS,
  type ProfileFieldTimestamps,
  type RecommenderAnswers,
  type ReferenceProfile,
  type StarterRoutine,
  type WardrobeItem,
  type WardrobeTrack,
} from "@/types/wardrobe";

export type WardrobeItemPatch = Partial<Omit<WardrobeItem, "id">>;

export interface ItemColorUpdate {
  readonly id: string;
  readonly colorName: string;
  readonly colorHex: string;
  readonly title?: string | undefined;
}

export interface StoreInternalState {
  state: AppState;
  storageError: string | null;
  preservedLoadError: string | null;
  persistenceBlocked: boolean;
  shouldPersist: boolean;
  knownResetGeneration: string | null;
  hasPersistedOrLoaded: boolean;
}

export type StoreAction =
  | {
      type: "SEED_CAPSULE";
      paletteId?: PaletteId | undefined;
      routine?: StarterRoutine | undefined;
      colorAppetite?: ColorAppetite | undefined;
      paletteGuideAnswers?: RecommenderAnswers | undefined;
      paletteVibrancy?: PaletteVibrancy | undefined;
      paletteHarmony?: PaletteHarmony | undefined;
      wardrobeTrack?: WardrobeTrack | undefined;
      now?: number | undefined;
    }
  | { type: "SYNC_ROUTINE"; routine: StarterRoutine; now?: number | undefined }
  | {
      type: "START_EMPTY";
      paletteId?: PaletteId | undefined;
      routine?: StarterRoutine | undefined;
      colorAppetite?: ColorAppetite | undefined;
      paletteGuideAnswers?: RecommenderAnswers | undefined;
      paletteVibrancy?: PaletteVibrancy | undefined;
      paletteHarmony?: PaletteHarmony | undefined;
      wardrobeTrack?: WardrobeTrack | undefined;
      now?: number | undefined;
    }
  | { type: "ADD_ITEM"; item: WardrobeItem; now?: number | undefined }
  | {
      type: "UPDATE_ITEM";
      id: string;
      updates: WardrobeItemPatch;
      now?: number | undefined;
    }
  | { type: "SET_COLOR_EDITED"; id: string; now?: number | undefined }
  | {
      type: "RECOLOR_ITEMS";
      updates: readonly ItemColorUpdate[];
      now?: number | undefined;
    }
  | { type: "DELETE_ITEM"; id: string; now?: number | undefined }
  | {
      type: "SET_ITEM_STATUS";
      id: string;
      status: ItemStatus;
      now?: number | undefined;
    }
  | {
      type: "ADJUST_SOCK_OWNED";
      id: string;
      delta: number;
      now?: number | undefined;
    }
  | {
      type: "SET_SOCK_TARGET";
      id: string;
      targetCount: number;
      now?: number | undefined;
    }
  | {
      type: "UPDATE_PROFILE";
      updates: Partial<ReferenceProfile>;
      now?: number | undefined;
    }
  | {
      type: "IMPORT_STATE";
      state: AppState;
      generation: string | null;
      preservePersistenceBlock?: boolean | undefined;
    }
  | { type: "CLEAR_STORAGE_ERROR" }
  | { type: "RESOLVE_LOAD_ERROR" }
  | { type: "RESET_ALL_DATA"; generation: string | null }
  | { type: "SET_STORAGE_ERROR"; error: string }
  | { type: "MARK_PERSISTED" };

function areValuesEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) {
    return true;
  }
  if (
    typeof a !== "object" ||
    a === null ||
    typeof b !== "object" ||
    b === null
  ) {
    return false;
  }
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) {
      return false;
    }
    for (let index = 0; index < a.length; index += 1) {
      if (!areValuesEqual(a[index], b[index])) {
        return false;
      }
    }
    return true;
  }
  const recordA = a as Record<string, unknown>;
  const recordB = b as Record<string, unknown>;
  const keysA = Object.keys(recordA).filter(
    (key) => recordA[key] !== undefined,
  );
  const keysB = Object.keys(recordB).filter(
    (key) => recordB[key] !== undefined,
  );
  if (keysA.length !== keysB.length) {
    return false;
  }
  for (const key of keysA) {
    if (
      !Object.hasOwn(recordB, key) ||
      !areValuesEqual(recordA[key], recordB[key])
    ) {
      return false;
    }
  }
  return true;
}

function stampProfileFieldTimestamps(
  previous: ReferenceProfile,
  next: ReferenceProfile,
  now: number,
): ReferenceProfile {
  const timestamps: ProfileFieldTimestamps = {};
  for (const field of PROFILE_SYNC_FIELDS) {
    const prevTimestamp = previous.fieldUpdatedAt?.[field];
    if (!areValuesEqual(previous[field], next[field])) {
      timestamps[field] = now;
    } else if (prevTimestamp !== undefined) {
      timestamps[field] = prevTimestamp;
    }
  }
  if (Object.keys(timestamps).length === 0) {
    if (!Object.hasOwn(next, "fieldUpdatedAt")) {
      return next;
    }
    const cleaned: ReferenceProfile = { ...next };
    delete cleaned.fieldUpdatedAt;
    return cleaned;
  }
  return {
    ...next,
    fieldUpdatedAt: timestamps,
  };
}

function updateDeletedItems(
  existing: DeletedItemTombstones | undefined,
  addIds: readonly string[],
  removeIds: ReadonlySet<string>,
  now: number,
): DeletedItemTombstones | undefined {
  const map = new Map<string, number>(
    existing === undefined ? [] : Object.entries(existing),
  );
  for (const id of removeIds) {
    map.delete(id);
  }
  for (const id of addIds) {
    map.set(id, now);
  }
  if (map.size === 0) {
    return undefined;
  }
  return Object.fromEntries(map);
}

function withOptionalDeletedItems(
  state: AppState,
  deletedItems: DeletedItemTombstones | undefined,
): AppState {
  if (deletedItems === undefined) {
    if (!Object.hasOwn(state, "deletedItems")) {
      return state;
    }
    const copy: AppState = { ...state };
    delete copy.deletedItems;
    return copy;
  }
  return { ...state, deletedItems };
}

function applyMutation(
  current: StoreInternalState,
  nextState: AppState,
): StoreInternalState {
  const normalizedState =
    nextState.deletedItems !== undefined &&
    Object.keys(nextState.deletedItems).length === 0
      ? withOptionalDeletedItems(nextState, undefined)
      : nextState;
  if (current.persistenceBlocked) {
    return {
      ...current,
      state: normalizedState,
      storageError: current.storageError ?? current.preservedLoadError,
      shouldPersist: false,
    };
  }
  return {
    ...current,
    state: normalizedState,
    shouldPersist: true,
  };
}

function getMaxObservedTimestamp(state: AppState): number {
  let max = 0;
  for (const item of state.items) {
    if (item.updatedAt !== undefined && item.updatedAt > max) {
      max = item.updatedAt;
    }
  }
  if (state.deletedItems !== undefined) {
    for (const deletedAt of Object.values(state.deletedItems)) {
      if (deletedAt > max) {
        max = deletedAt;
      }
    }
  }
  if (state.profile.fieldUpdatedAt !== undefined) {
    for (const fieldUpdatedAt of Object.values(state.profile.fieldUpdatedAt)) {
      if (fieldUpdatedAt !== undefined && fieldUpdatedAt > max) {
        max = fieldUpdatedAt;
      }
    }
  }
  return max;
}

const TIMESTAMP_EXHAUSTED_ERROR =
  "Timestamp limit reached: cannot record newer edits without overwriting merge history.";

function applyClockExhaustedError(
  current: StoreInternalState,
): StoreInternalState {
  return {
    ...current,
    storageError: TIMESTAMP_EXHAUSTED_ERROR,
    shouldPersist: current.shouldPersist,
  };
}

function resolveMutationTimestamp(
  state: AppState,
  actionNow: number | undefined,
): number | null {
  const now = actionNow ?? 0;
  if (!Number.isSafeInteger(now) || now < 0) {
    return null;
  }
  const maxObserved = getMaxObservedTimestamp(state);
  // Keep local mutations strictly ahead of any already-observed remote
  // timestamp (e.g. imported from a clock-skewed device) so subsequent merges
  // never discard local edits in favor of unchanged future-dated state.
  if (maxObserved > 0 && now <= maxObserved) {
    const next = maxObserved + 1;
    if (!Number.isSafeInteger(next) || next <= maxObserved) {
      return null;
    }
    return next;
  }
  return now;
}

export function storeReducer(
  current: StoreInternalState,
  action: StoreAction,
): StoreInternalState {
  switch (action.type) {
    case "SEED_CAPSULE": {
      const now = resolveMutationTimestamp(current.state, action.now);
      if (now === null) return applyClockExhaustedError(current);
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
      const draftProfile: ReferenceProfile = {
        ...current.state.profile,
        activePaletteId: targetPaletteId,
        starterRoutine: targetRoutine,
      };
      if (action.wardrobeTrack !== undefined) {
        draftProfile.wardrobeTrack = action.wardrobeTrack;
      }
      if (targetColorAppetite !== undefined) {
        draftProfile.colorAppetite = targetColorAppetite;
      }
      if (action.paletteGuideAnswers !== undefined) {
        draftProfile.paletteGuideAnswers = action.paletteGuideAnswers;
      }
      if (targetVibrancy !== undefined) {
        draftProfile.paletteVibrancy = targetVibrancy;
      }
      if (targetHarmony !== undefined) {
        draftProfile.paletteHarmony = targetHarmony;
      }
      const nextProfile = stampProfileFieldTimestamps(
        current.state.profile,
        draftProfile,
        now,
      );
      const seededItems = buildSeededCloset(
        targetPaletteId,
        targetRoutine,
        targetColorAppetite,
        { vibrancy: targetVibrancy, harmony: targetHarmony },
        targetTrack,
      ).map((item) => ({ ...item, updatedAt: now }));
      const nextIds = new Set(seededItems.map((item) => item.id));
      const removedIds = current.state.items
        .filter((item) => !nextIds.has(item.id))
        .map((item) => item.id);
      const nextDeletedItems = updateDeletedItems(
        current.state.deletedItems,
        removedIds,
        nextIds,
        now,
      );
      return applyMutation(
        current,
        withOptionalDeletedItems(
          {
            ...current.state,
            seeded: true,
            items: seededItems,
            profile: nextProfile,
          },
          nextDeletedItems,
        ),
      );
    }

    case "SYNC_ROUTINE": {
      const now = resolveMutationTimestamp(current.state, action.now);
      if (now === null) return applyClockExhaustedError(current);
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
      const addedIds = new Set(plan.toAdd.map((item) => item.id));
      const modifiedIds = new Set(
        plan.sockTargetUpdates.map((update) => update.id),
      );
      const nextItems = plan.nextItems.map((item) =>
        addedIds.has(item.id) || modifiedIds.has(item.id)
          ? { ...item, updatedAt: now }
          : item,
      );
      const nextIds = new Set(nextItems.map((item) => item.id));
      const removedIds = current.state.items
        .filter((item) => !nextIds.has(item.id))
        .map((item) => item.id);
      const nextDeletedItems = updateDeletedItems(
        current.state.deletedItems,
        removedIds,
        nextIds,
        now,
      );
      const nextProfile = stampProfileFieldTimestamps(
        current.state.profile,
        {
          ...current.state.profile,
          starterRoutine: action.routine,
        },
        now,
      );
      return applyMutation(
        current,
        withOptionalDeletedItems(
          {
            ...current.state,
            seeded: true,
            items: nextItems,
            profile: nextProfile,
          },
          nextDeletedItems,
        ),
      );
    }

    case "START_EMPTY": {
      const now = resolveMutationTimestamp(current.state, action.now);
      if (now === null) return applyClockExhaustedError(current);
      const targetPaletteId =
        action.paletteId ?? current.state.profile.activePaletteId;
      const draftProfile: ReferenceProfile = {
        ...current.state.profile,
        activePaletteId: targetPaletteId,
      };
      if (action.wardrobeTrack !== undefined) {
        draftProfile.wardrobeTrack = action.wardrobeTrack;
      }
      if (action.routine !== undefined) {
        draftProfile.starterRoutine = action.routine;
      }
      if (action.colorAppetite !== undefined) {
        draftProfile.colorAppetite = action.colorAppetite;
      }
      if (action.paletteGuideAnswers !== undefined) {
        draftProfile.paletteGuideAnswers = action.paletteGuideAnswers;
      }
      if (action.paletteVibrancy !== undefined) {
        draftProfile.paletteVibrancy = action.paletteVibrancy;
      }
      if (action.paletteHarmony !== undefined) {
        draftProfile.paletteHarmony = action.paletteHarmony;
      }
      const nextProfile = stampProfileFieldTimestamps(
        current.state.profile,
        draftProfile,
        now,
      );
      const removedIds = current.state.items.map((item) => item.id);
      const nextDeletedItems = updateDeletedItems(
        current.state.deletedItems,
        removedIds,
        new Set(),
        now,
      );
      return applyMutation(
        current,
        withOptionalDeletedItems(
          {
            ...current.state,
            seeded: true,
            items: [],
            profile: nextProfile,
          },
          nextDeletedItems,
        ),
      );
    }

    case "ADD_ITEM": {
      if (
        action.item.updatedAt !== undefined &&
        (!Number.isSafeInteger(action.item.updatedAt) ||
          action.item.updatedAt < 0)
      ) {
        return applyClockExhaustedError(current);
      }
      const now = resolveMutationTimestamp(current.state, action.now);
      if (now === null) return applyClockExhaustedError(current);
      const nextItem: WardrobeItem = {
        ...normalizeItemFinish(normalizeSockContract(action.item)),
        updatedAt: action.item.updatedAt ?? now,
      };
      const nextDeletedItems = updateDeletedItems(
        current.state.deletedItems,
        [],
        new Set([nextItem.id]),
        now,
      );
      return applyMutation(
        current,
        withOptionalDeletedItems(
          {
            ...current.state,
            seeded: true,
            items: [...current.state.items, nextItem],
          },
          nextDeletedItems,
        ),
      );
    }

    case "UPDATE_ITEM": {
      const now = resolveMutationTimestamp(current.state, action.now);
      if (now === null) return applyClockExhaustedError(current);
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
      delete restUpdates.updatedAt;
      const targetItem = current.state.items.find(
        (candidate) => candidate.id === action.id,
      );
      const clearingLegacyNote =
        restUpdates.notes === "" &&
        targetItem !== undefined &&
        targetItem.notesEdited !== true &&
        isLegacySeededNote(
          targetItem.garmentType,
          targetItem.notes,
          undefined,
          targetItem.colorName,
        );
      const shouldStampNotesEdited =
        restUpdates.notesEdited === true ||
        (restUpdates.notes !== undefined &&
          targetItem !== undefined &&
          restUpdates.notes !== targetItem.notes &&
          !clearingLegacyNote);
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
          const normalized = normalizeItemFinish(
            normalizeSockContract(updated),
          );
          return shouldStampColorEdited
            ? { ...normalized, colorEdited: true, updatedAt: now }
            : { ...normalized, updatedAt: now };
        }),
      });
    }

    case "SET_COLOR_EDITED": {
      // Keep-dismissal path for the drift disclosure: stamps colorEdited: true
      // ("the user explicitly kept this color"). No-op for unknown ids.
      if (!current.state.items.some((item) => item.id === action.id)) {
        return current;
      }
      const now = resolveMutationTimestamp(current.state, action.now);
      if (now === null) return applyClockExhaustedError(current);
      return applyMutation(current, {
        ...current.state,
        items: current.state.items.map((item) =>
          item.id === action.id
            ? { ...item, colorEdited: true, updatedAt: now }
            : item,
        ),
      });
    }

    case "RECOLOR_ITEMS": {
      if (action.updates.length === 0) {
        return current;
      }
      const now = resolveMutationTimestamp(current.state, action.now);
      if (now === null) return applyClockExhaustedError(current);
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
        // Issue #168: clear legacy seeded template notes on recolor while
        // leaving user-authored notes untouched.
        const clearLegacyNote =
          item.notesEdited !== true &&
          isLegacySeededNote(
            item.garmentType,
            item.notes,
            current.state.profile.wardrobeTrack ?? DEFAULT_WARDROBE_TRACK,
            item.colorName,
          );
        return {
          ...item,
          colorName: update.colorName,
          colorHex: update.colorHex,
          // Issue #228: bulk recolor replaces the color, so any recorded
          // stand-in provenance is stale — clear it.
          colorFallbackFrom: undefined,
          ...(update.title !== undefined ? { title: update.title } : {}),
          ...(clearLegacyNote ? { notes: "" } : {}),
          updatedAt: now,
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

    case "DELETE_ITEM": {
      if (!current.state.items.some((item) => item.id === action.id)) {
        return current;
      }
      const now = resolveMutationTimestamp(current.state, action.now);
      if (now === null) return applyClockExhaustedError(current);
      const nextDeletedItems = updateDeletedItems(
        current.state.deletedItems,
        [action.id],
        new Set(),
        now,
      );
      return applyMutation(
        current,
        withOptionalDeletedItems(
          {
            ...current.state,
            items: current.state.items.filter((item) => item.id !== action.id),
          },
          nextDeletedItems,
        ),
      );
    }

    case "SET_ITEM_STATUS": {
      const now = resolveMutationTimestamp(current.state, action.now);
      if (now === null) return applyClockExhaustedError(current);
      // Issue #109: route through the sock normalizer so a status dispatch on
      // a sock group can never persist "Upgrade" or desync status from its
      // pair counts — sock status is count-derived, whatever the caller asks
      // for. Non-sock items pass through unchanged.
      return applyMutation(current, {
        ...current.state,
        items: current.state.items.map((item) =>
          item.id === action.id
            ? {
                ...normalizeSockContract({ ...item, status: action.status }),
                updatedAt: now,
              }
            : item,
        ),
      });
    }

    case "ADJUST_SOCK_OWNED": {
      // Issue #109: sock items carry an owned/target pair count pair; status
      // re-derives from the counts (never "Upgrade"). No-op for unknown or
      // non-sock ids — quantities must stay undefined on non-sock items.
      const sockItem = current.state.items.find(
        (item) => item.id === action.id,
      );
      if (sockItem === undefined || !isSockGarmentType(sockItem.garmentType)) {
        return current;
      }
      // A non-finite delta is a pinned NO-OP: the stored item stays
      // untouched (no applyMutation, no persist). The truncation and
      // adjustment-ceiling rationale lives in clampSockOwned.
      const nextOwned = clampSockOwned(
        sockItem.ownedCount ?? 0,
        action.delta,
        sockItem.targetCount ?? 0,
      );
      if (nextOwned === null) {
        return current;
      }
      const now = resolveMutationTimestamp(current.state, action.now);
      if (now === null) return applyClockExhaustedError(current);
      const nextStatus = sockStatusFromCounts(
        nextOwned,
        sockItem.targetCount ?? 0,
      );
      return applyMutation(current, {
        ...current.state,
        items: current.state.items.map((item) =>
          item.id === action.id
            ? {
                ...item,
                ownedCount: nextOwned,
                status: nextStatus,
                updatedAt: now,
              }
            : item,
        ),
      });
    }

    case "SET_SOCK_TARGET": {
      const sockItem = current.state.items.find(
        (item) => item.id === action.id,
      );
      if (sockItem === undefined || !isSockGarmentType(sockItem.garmentType)) {
        return current;
      }
      // A non-finite target is a pinned NO-OP: the stored item stays
      // untouched (no applyMutation, no persist). The truncate-then-bounds
      // rationale lives in clampSockTargetCount.
      const nextTarget = clampSockTargetCount(action.targetCount);
      if (nextTarget === null) {
        return current;
      }
      const now = resolveMutationTimestamp(current.state, action.now);
      if (now === null) return applyClockExhaustedError(current);
      const nextStatus = sockStatusFromCounts(
        sockItem.ownedCount ?? 0,
        nextTarget,
      );
      return applyMutation(current, {
        ...current.state,
        items: current.state.items.map((item) =>
          item.id === action.id
            ? {
                ...item,
                targetCount: nextTarget,
                targetEdited: true,
                status: nextStatus,
                updatedAt: now,
              }
            : item,
        ),
      });
    }

    case "UPDATE_PROFILE": {
      const now = resolveMutationTimestamp(current.state, action.now);
      if (now === null) return applyClockExhaustedError(current);
      const profileUpdates: Partial<ReferenceProfile> = { ...action.updates };
      delete profileUpdates.fieldUpdatedAt;
      const nextProfile = stampProfileFieldTimestamps(
        current.state.profile,
        {
          ...current.state.profile,
          ...profileUpdates,
        },
        now,
      );
      return applyMutation(current, {
        ...current.state,
        profile: nextProfile,
      });
    }

    case "IMPORT_STATE":
      if (action.preservePersistenceBlock && current.persistenceBlocked) {
        return {
          ...current,
          state: action.state,
          storageError: current.storageError ?? current.preservedLoadError,
          shouldPersist: false,
          knownResetGeneration: action.generation,
          hasPersistedOrLoaded: false,
        };
      }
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
        storageError:
          current.storageError === TIMESTAMP_EXHAUSTED_ERROR
            ? current.storageError
            : null,
        shouldPersist: false,
        hasPersistedOrLoaded: true,
      };
  }
}
