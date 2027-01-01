import {
  type AppState,
  type CategorySizes,
  type DeletedItemTombstones,
  PROFILE_SYNC_FIELDS,
  type ProfileFieldTimestamps,
  type ProfileSyncField,
  type RecommenderAnswers,
  type ReferenceProfile,
  SCHEMA_VERSION,
  SIZABLE_CATEGORIES,
  type StarterRoutine,
  type WardrobeItem,
} from "@/types/wardrobe";

function compareCodeUnits(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value
      .map((entry) => (entry === undefined ? "null" : canonicalJson(entry)))
      .join(",")}]`;
  }
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record).sort(compareCodeUnits);
  const parts: string[] = [];
  for (const key of keys) {
    const entry = record[key];
    if (entry !== undefined) {
      parts.push(`${JSON.stringify(key)}:${canonicalJson(entry)}`);
    }
  }
  return `{${parts.join(",")}}`;
}

function cloneItem(item: WardrobeItem): WardrobeItem {
  const cloned: WardrobeItem = {
    id: item.id,
    title: item.title,
    category: item.category,
    garmentType: item.garmentType,
    colorName: item.colorName,
    colorHex: item.colorHex,
    season: item.season,
    status: item.status,
    notes: item.notes,
  };
  if (item.finish !== undefined) {
    cloned.finish = item.finish;
  }
  if (item.colorEdited !== undefined) {
    cloned.colorEdited = item.colorEdited;
  }
  if (item.colorFallbackFrom !== undefined) {
    cloned.colorFallbackFrom = item.colorFallbackFrom;
  }
  if (item.ownedCount !== undefined) {
    cloned.ownedCount = item.ownedCount;
  }
  if (item.targetCount !== undefined) {
    cloned.targetCount = item.targetCount;
  }
  if (item.targetEdited !== undefined) {
    cloned.targetEdited = item.targetEdited;
  }
  if (item.notesEdited !== undefined) {
    cloned.notesEdited = item.notesEdited;
  }
  if (item.updatedAt !== undefined) {
    cloned.updatedAt = item.updatedAt;
  }
  return cloned;
}

function cloneCategorySizes(sizes: CategorySizes): CategorySizes {
  const cloned: CategorySizes = {};
  for (const category of SIZABLE_CATEGORIES) {
    const value = sizes[category];
    if (value !== undefined) {
      cloned[category] = value;
    }
  }
  return cloned;
}

function cloneStarterRoutine(routine: StarterRoutine): StarterRoutine {
  return {
    coverage: {
      lounge: routine.coverage.lounge,
      everyday: routine.coverage.everyday,
      "smart-casual": routine.coverage["smart-casual"],
      "business-casual": routine.coverage["business-casual"],
      formal: routine.coverage.formal,
    },
    climate: routine.climate,
  };
}

function clonePaletteGuideAnswers(
  answers: RecommenderAnswers,
): RecommenderAnswers {
  return {
    skinDepth: answers.skinDepth,
    hairColor: answers.hairColor,
    eyeColor: answers.eyeColor,
    undertone: answers.undertone,
    blackWhiteTest: answers.blackWhiteTest,
    colorAppetite: answers.colorAppetite,
  };
}

type ItemSideEntry =
  | { kind: "live"; ts: number; item: WardrobeItem; json: string }
  | { kind: "deleted"; ts: number };

function buildSideItemEntries(state: AppState): Map<string, ItemSideEntry> {
  const entries = new Map<string, ItemSideEntry>();

  for (const item of state.items) {
    entries.set(item.id, {
      kind: "live",
      ts: item.updatedAt ?? 0,
      item,
      json: canonicalJson(item),
    });
  }

  if (state.deletedItems !== undefined) {
    for (const [id, deletedAt] of Object.entries(state.deletedItems)) {
      const existing = entries.get(id);
      if (existing === undefined || deletedAt >= existing.ts) {
        entries.set(id, { kind: "deleted", ts: deletedAt });
      }
    }
  }

  return entries;
}

function pickItemEntry(
  left: ItemSideEntry | undefined,
  right: ItemSideEntry | undefined,
): ItemSideEntry | undefined {
  if (left === undefined) return right;
  if (right === undefined) return left;

  if (left.ts !== right.ts) {
    return left.ts > right.ts ? left : right;
  }

  if (left.kind === "deleted" && right.kind === "deleted") {
    return left;
  }
  if (left.kind === "deleted") {
    return left;
  }
  if (right.kind === "deleted") {
    return right;
  }

  if (left.json === right.json) {
    return left;
  }
  return compareCodeUnits(left.json, right.json) >= 0 ? left : right;
}

function pickFieldWinner<T>(
  valL: T | undefined,
  tsL: number,
  valR: T | undefined,
  tsR: number,
): { value: T | undefined; timestamp: number } {
  if (tsL > tsR) {
    return { value: valL, timestamp: tsL };
  }
  if (tsR > tsL) {
    return { value: valR, timestamp: tsR };
  }
  if (valL === undefined) {
    return { value: valR, timestamp: tsR };
  }
  if (valR === undefined) {
    return { value: valL, timestamp: tsL };
  }
  const jsonL = canonicalJson(valL);
  const jsonR = canonicalJson(valR);
  if (jsonL === jsonR) {
    return { value: valL, timestamp: tsL };
  }
  return compareCodeUnits(jsonL, jsonR) >= 0
    ? { value: valL, timestamp: tsL }
    : { value: valR, timestamp: tsR };
}

function mergeProfile(
  localProfile: ReferenceProfile,
  remoteProfile: ReferenceProfile,
): ReferenceProfile {
  const merged: ReferenceProfile = {
    activePaletteId: localProfile.activePaletteId,
    sizingNotes: localProfile.sizingNotes,
    customRules: localProfile.customRules,
  };
  const fieldUpdatedAt: ProfileFieldTimestamps = {};

  for (const field of PROFILE_SYNC_FIELDS) {
    const tsL = localProfile.fieldUpdatedAt?.[field] ?? 0;
    const tsR = remoteProfile.fieldUpdatedAt?.[field] ?? 0;
    let winningTs = 0;

    switch (field) {
      case "activePaletteId": {
        const winner = pickFieldWinner(
          localProfile.activePaletteId,
          tsL,
          remoteProfile.activePaletteId,
          tsR,
        );
        if (winner.value !== undefined) {
          merged.activePaletteId = winner.value;
        }
        winningTs = winner.timestamp;
        break;
      }
      case "wardrobeTrack": {
        const winner = pickFieldWinner(
          localProfile.wardrobeTrack,
          tsL,
          remoteProfile.wardrobeTrack,
          tsR,
        );
        if (winner.value !== undefined) {
          merged.wardrobeTrack = winner.value;
        }
        winningTs = winner.timestamp;
        break;
      }
      case "searchEngine": {
        const winner = pickFieldWinner(
          localProfile.searchEngine,
          tsL,
          remoteProfile.searchEngine,
          tsR,
        );
        if (winner.value !== undefined) {
          merged.searchEngine = winner.value;
        }
        winningTs = winner.timestamp;
        break;
      }
      case "colorAppetite": {
        const winner = pickFieldWinner(
          localProfile.colorAppetite,
          tsL,
          remoteProfile.colorAppetite,
          tsR,
        );
        if (winner.value !== undefined) {
          merged.colorAppetite = winner.value;
        }
        winningTs = winner.timestamp;
        break;
      }
      case "paletteVibrancy": {
        const winner = pickFieldWinner(
          localProfile.paletteVibrancy,
          tsL,
          remoteProfile.paletteVibrancy,
          tsR,
        );
        if (winner.value !== undefined) {
          merged.paletteVibrancy = winner.value;
        }
        winningTs = winner.timestamp;
        break;
      }
      case "paletteHarmony": {
        const winner = pickFieldWinner(
          localProfile.paletteHarmony,
          tsL,
          remoteProfile.paletteHarmony,
          tsR,
        );
        if (winner.value !== undefined) {
          merged.paletteHarmony = winner.value;
        }
        winningTs = winner.timestamp;
        break;
      }
      case "paletteGuideAnswers": {
        const winner = pickFieldWinner(
          localProfile.paletteGuideAnswers,
          tsL,
          remoteProfile.paletteGuideAnswers,
          tsR,
        );
        if (winner.value !== undefined) {
          merged.paletteGuideAnswers = clonePaletteGuideAnswers(winner.value);
        }
        winningTs = winner.timestamp;
        break;
      }
      case "categorySizes": {
        const winner = pickFieldWinner(
          localProfile.categorySizes,
          tsL,
          remoteProfile.categorySizes,
          tsR,
        );
        if (winner.value !== undefined) {
          merged.categorySizes = cloneCategorySizes(winner.value);
        }
        winningTs = winner.timestamp;
        break;
      }
      case "sizingNotes": {
        const winner = pickFieldWinner(
          localProfile.sizingNotes,
          tsL,
          remoteProfile.sizingNotes,
          tsR,
        );
        if (winner.value !== undefined) {
          merged.sizingNotes = winner.value;
        }
        winningTs = winner.timestamp;
        break;
      }
      case "legacySockNotes": {
        const winner = pickFieldWinner(
          localProfile.legacySockNotes,
          tsL,
          remoteProfile.legacySockNotes,
          tsR,
        );
        if (winner.value !== undefined) {
          merged.legacySockNotes = winner.value;
        }
        winningTs = winner.timestamp;
        break;
      }
      case "customRules": {
        const winner = pickFieldWinner(
          localProfile.customRules,
          tsL,
          remoteProfile.customRules,
          tsR,
        );
        if (winner.value !== undefined) {
          merged.customRules = winner.value;
        }
        winningTs = winner.timestamp;
        break;
      }
      case "starterRoutine": {
        const winner = pickFieldWinner(
          localProfile.starterRoutine,
          tsL,
          remoteProfile.starterRoutine,
          tsR,
        );
        if (winner.value !== undefined) {
          merged.starterRoutine = cloneStarterRoutine(winner.value);
        }
        winningTs = winner.timestamp;
        break;
      }
      default: {
        const exhaustive: never = field;
        throw new Error(`Unhandled profile sync field: ${String(exhaustive)}`);
      }
    }

    if (winningTs > 0) {
      fieldUpdatedAt[field] = winningTs;
    }
  }

  if (Object.keys(fieldUpdatedAt).length > 0) {
    merged.fieldUpdatedAt = fieldUpdatedAt;
  }

  return merged;
}

/**
 * Pure, deterministic, commutative, associative, and idempotent state merge
 * producing a canonical AppState without mutating either input.
 */
export function mergeAppState(local: AppState, remote: AppState): AppState {
  const localEntries = buildSideItemEntries(local);
  const remoteEntries = buildSideItemEntries(remote);

  const allIds = Array.from(
    new Set([...localEntries.keys(), ...remoteEntries.keys()]),
  ).sort(compareCodeUnits);

  const items: WardrobeItem[] = [];
  const deletedItems: DeletedItemTombstones = {};
  let hasDeletedItems = false;

  for (const id of allIds) {
    const winner = pickItemEntry(localEntries.get(id), remoteEntries.get(id));
    if (winner === undefined) {
      continue;
    }
    if (winner.kind === "live") {
      items.push(cloneItem(winner.item));
    } else {
      hasDeletedItems = true;
      Object.defineProperty(deletedItems, id, {
        value: winner.ts,
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
  }

  const merged: AppState = {
    schemaVersion: SCHEMA_VERSION,
    seeded: local.seeded || remote.seeded,
    items,
    profile: mergeProfile(local.profile, remote.profile),
  };

  if (hasDeletedItems) {
    merged.deletedItems = deletedItems;
  }

  return merged;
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

function copyProfileField(
  target: ReferenceProfile,
  field: ProfileSyncField,
  source: ReferenceProfile,
): void {
  switch (field) {
    case "activePaletteId":
      target.activePaletteId = source.activePaletteId;
      return;
    case "wardrobeTrack":
      if (source.wardrobeTrack === undefined) delete target.wardrobeTrack;
      else target.wardrobeTrack = source.wardrobeTrack;
      return;
    case "searchEngine":
      if (source.searchEngine === undefined) delete target.searchEngine;
      else target.searchEngine = source.searchEngine;
      return;
    case "colorAppetite":
      if (source.colorAppetite === undefined) delete target.colorAppetite;
      else target.colorAppetite = source.colorAppetite;
      return;
    case "paletteVibrancy":
      if (source.paletteVibrancy === undefined) delete target.paletteVibrancy;
      else target.paletteVibrancy = source.paletteVibrancy;
      return;
    case "paletteHarmony":
      if (source.paletteHarmony === undefined) delete target.paletteHarmony;
      else target.paletteHarmony = source.paletteHarmony;
      return;
    case "paletteGuideAnswers":
      if (source.paletteGuideAnswers === undefined) {
        delete target.paletteGuideAnswers;
      } else {
        target.paletteGuideAnswers = clonePaletteGuideAnswers(
          source.paletteGuideAnswers,
        );
      }
      return;
    case "categorySizes":
      if (source.categorySizes === undefined) {
        delete target.categorySizes;
      } else {
        target.categorySizes = cloneCategorySizes(source.categorySizes);
      }
      return;
    case "sizingNotes":
      target.sizingNotes = source.sizingNotes;
      return;
    case "legacySockNotes":
      if (source.legacySockNotes === undefined) delete target.legacySockNotes;
      else target.legacySockNotes = source.legacySockNotes;
      return;
    case "customRules":
      target.customRules = source.customRules;
      return;
    case "starterRoutine":
      if (source.starterRoutine === undefined) {
        delete target.starterRoutine;
      } else {
        target.starterRoutine = cloneStarterRoutine(source.starterRoutine);
      }
      return;
    default: {
      const exhaustive: never = field;
      throw new Error(`Unhandled profile sync field: ${String(exhaustive)}`);
    }
  }
}

function areProfileFieldValuesEqual(
  left: ReferenceProfile,
  right: ReferenceProfile,
  field: ProfileSyncField,
): boolean {
  const valL = left[field];
  const valR = right[field];
  if (valL === undefined || valR === undefined) {
    return valL === valR;
  }
  return canonicalJson(valL) === canonicalJson(valR);
}

export type ReplayLocalChangesResult =
  { ok: true; state: AppState } | { ok: false; error: string };

function readTombstone(
  deletedItems: DeletedItemTombstones | undefined,
  id: string,
): number | undefined {
  if (deletedItems === undefined || !Object.hasOwn(deletedItems, id)) {
    return undefined;
  }
  return deletedItems[id];
}

/**
 * Replays local mutations made between `baselineLocal` and `currentLocal` onto
 * `mergedState`, stamping replayed entries strictly newer than `mergedState` so
 * in-flight local edits survive even when `mergedState` carries higher remote
 * timestamps.
 */
export function replayLocalChanges(
  baselineLocal: AppState,
  currentLocal: AppState,
  mergedState: AppState,
): ReplayLocalChangesResult {
  const maxMergedTs = getMaxObservedTimestamp(mergedState);
  const bumpCandidate = maxMergedTs + 1;

  const resolveReplayedTimestamp = (localTs: number): number | null => {
    if (
      Number.isSafeInteger(localTs) &&
      localTs >= 0 &&
      localTs > maxMergedTs
    ) {
      return localTs;
    }
    if (!Number.isSafeInteger(bumpCandidate) || bumpCandidate <= maxMergedTs) {
      return null;
    }
    return bumpCandidate;
  };

  const baselineItems = new Map<string, WardrobeItem>(
    baselineLocal.items.map((item) => [item.id, item]),
  );
  const currentItems = new Map<string, WardrobeItem>(
    currentLocal.items.map((item) => [item.id, item]),
  );

  const replayedLive = new Map<string, WardrobeItem>(
    mergedState.items.map((item) => [item.id, cloneItem(item)]),
  );
  const replayedDeleted = new Map<string, number>(
    mergedState.deletedItems === undefined
      ? []
      : Object.entries(mergedState.deletedItems),
  );

  for (const [id, currentItem] of currentItems) {
    const baseItem = baselineItems.get(id);
    if (
      baseItem === undefined ||
      canonicalJson(baseItem) !== canonicalJson(currentItem)
    ) {
      const existingMerged = replayedLive.get(id);
      if (
        existingMerged !== undefined &&
        canonicalJson(existingMerged) === canonicalJson(currentItem)
      ) {
        continue;
      }
      const nextTs = resolveReplayedTimestamp(currentItem.updatedAt ?? 0);
      if (nextTs === null) {
        return {
          ok: false,
          error:
            "Timestamp limit reached while replaying local changes onto the merged wardrobe.",
        };
      }
      replayedLive.set(id, { ...cloneItem(currentItem), updatedAt: nextTs });
      replayedDeleted.delete(id);
    }
  }

  for (const id of baselineItems.keys()) {
    if (!currentItems.has(id)) {
      const localDeletedTs = readTombstone(currentLocal.deletedItems, id) ?? 0;
      if (!replayedLive.has(id) && replayedDeleted.get(id) === localDeletedTs) {
        continue;
      }
      const nextTs = resolveReplayedTimestamp(localDeletedTs);
      if (nextTs === null) {
        return {
          ok: false,
          error:
            "Timestamp limit reached while replaying local deletions onto the merged wardrobe.",
        };
      }
      replayedLive.delete(id);
      replayedDeleted.set(id, nextTs);
    }
  }

  if (currentLocal.deletedItems !== undefined) {
    for (const [id, deletedAt] of Object.entries(currentLocal.deletedItems)) {
      if (
        !currentItems.has(id) &&
        !baselineItems.has(id) &&
        readTombstone(baselineLocal.deletedItems, id) !== deletedAt
      ) {
        const nextTs = resolveReplayedTimestamp(deletedAt);
        if (nextTs === null) {
          return {
            ok: false,
            error:
              "Timestamp limit reached while replaying local tombstones onto the merged wardrobe.",
          };
        }
        replayedLive.delete(id);
        replayedDeleted.set(id, nextTs);
      }
    }
  }

  const allIds = Array.from(
    new Set([...replayedLive.keys(), ...replayedDeleted.keys()]),
  ).sort(compareCodeUnits);

  const items: WardrobeItem[] = [];
  const deletedItems: DeletedItemTombstones = {};
  let hasDeletedItems = false;

  for (const id of allIds) {
    const liveItem = replayedLive.get(id);
    if (liveItem !== undefined) {
      items.push(liveItem);
      continue;
    }
    const deletedTs = replayedDeleted.get(id);
    if (deletedTs !== undefined) {
      hasDeletedItems = true;
      Object.defineProperty(deletedItems, id, {
        value: deletedTs,
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
  }

  const replayedProfile: ReferenceProfile = {
    activePaletteId: mergedState.profile.activePaletteId,
    sizingNotes: mergedState.profile.sizingNotes,
    customRules: mergedState.profile.customRules,
  };
  const fieldUpdatedAt: ProfileFieldTimestamps = {};

  for (const field of PROFILE_SYNC_FIELDS) {
    const valueChanged = !areProfileFieldValuesEqual(
      baselineLocal.profile,
      currentLocal.profile,
      field,
    );
    const localFieldTs = currentLocal.profile.fieldUpdatedAt?.[field] ?? 0;
    const timestampChanged =
      (baselineLocal.profile.fieldUpdatedAt?.[field] ?? 0) !== localFieldTs;
    const changed = valueChanged || timestampChanged;
    if (changed) {
      const mergedFieldTs = mergedState.profile.fieldUpdatedAt?.[field] ?? 0;
      const alreadyMerged =
        areProfileFieldValuesEqual(
          mergedState.profile,
          currentLocal.profile,
          field,
        ) && mergedFieldTs === localFieldTs;
      copyProfileField(replayedProfile, field, currentLocal.profile);
      if (alreadyMerged) {
        if (mergedFieldTs > 0) {
          fieldUpdatedAt[field] = mergedFieldTs;
        }
        continue;
      }
      const nextTs = resolveReplayedTimestamp(localFieldTs);
      if (nextTs === null) {
        return {
          ok: false,
          error:
            "Timestamp limit reached while replaying profile edits onto the merged wardrobe.",
        };
      }
      fieldUpdatedAt[field] = nextTs;
    } else {
      copyProfileField(replayedProfile, field, mergedState.profile);
      const mergedFieldTs = mergedState.profile.fieldUpdatedAt?.[field];
      if (mergedFieldTs !== undefined && mergedFieldTs > 0) {
        fieldUpdatedAt[field] = mergedFieldTs;
      }
    }
  }

  if (Object.keys(fieldUpdatedAt).length > 0) {
    replayedProfile.fieldUpdatedAt = fieldUpdatedAt;
  }

  const result: AppState = {
    schemaVersion: SCHEMA_VERSION,
    seeded: mergedState.seeded || currentLocal.seeded,
    items,
    profile: replayedProfile,
  };
  if (hasDeletedItems) {
    result.deletedItems = deletedItems;
  }

  return { ok: true, state: result };
}
