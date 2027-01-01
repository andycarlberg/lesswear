import { isValidMultiFinish } from "@/lib/finishContract";
import { isSockGarmentType } from "@/lib/sockContract";
import {
  type ColorAppetite,
  DEFAULT_SEARCH_ENGINE,
  DEFAULT_WARDROBE_TRACK,
  type GarmentType,
  type PaletteId,
  PROFILE_SYNC_FIELDS,
  SCHEMA_VERSION,
  SEARCH_ENGINES,
  type SearchEngine,
  WARDROBE_TRACKS,
  type WardrobeTrack,
} from "@/types/wardrobe";

const VALID_WARDROBE_TRACKS: ReadonlySet<string> = new Set(WARDROBE_TRACKS);
const VALID_SEARCH_ENGINES: ReadonlySet<string> = new Set(SEARCH_ENGINES);
const VALID_PROFILE_SYNC_FIELDS: ReadonlySet<string> = new Set(
  PROFILE_SYNC_FIELDS,
);

function isWardrobeTrack(value: unknown): value is WardrobeTrack {
  return typeof value === "string" && VALID_WARDROBE_TRACKS.has(value);
}

function isSearchEngine(value: unknown): value is SearchEngine {
  return typeof value === "string" && VALID_SEARCH_ENGINES.has(value);
}

export function isNonNegativeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function formatInvalidValue(value: unknown): string {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  const valueType = typeof value;
  if (valueType === "object" || valueType === "function") {
    return valueType;
  }
  return String(value);
}

export type MigrationStepResult =
  { ok: true; state: Record<string, unknown> } | { ok: false; error: string };

export type MigrationStep = (
  state: Record<string, unknown>,
) => MigrationStepResult;

export type MigrationRegistry = Readonly<Record<number, MigrationStep>>;

export type MigrationResult =
  | {
      ok: true;
      data: Record<string, unknown>;
      fromVersion: number;
      toVersion: number;
      migrated: boolean;
    }
  | { ok: false; error: string };

const LEGACY_PALETTE_MIGRATION: Readonly<
  Record<string, { paletteId: PaletteId; colorAppetite?: ColorAppetite }>
> = {
  "cool-neutral": { paletteId: "mid-cool" },
  "warm-earth": { paletteId: "mid-warm" },
  "high-contrast": { paletteId: "crisp-cool" },
  monochrome: { paletteId: "crisp-cool", colorAppetite: "minimal" },
  "warm-classic": { paletteId: "deep-warm" },
  "coastal-light": { paletteId: "light-warm" },
  "soft-cool": { paletteId: "light-cool" },
  "warm-minimal": { paletteId: "mid-warm", colorAppetite: "minimal" },
};

export function migrateV1ToV2(
  state: Record<string, unknown>,
): MigrationStepResult {
  let nextProfile: Record<string, unknown> | undefined;

  if (
    isRecord(state.profile) &&
    typeof state.profile.activePaletteId === "string" &&
    Object.hasOwn(LEGACY_PALETTE_MIGRATION, state.profile.activePaletteId)
  ) {
    const mapping = LEGACY_PALETTE_MIGRATION[state.profile.activePaletteId];
    if (mapping) {
      nextProfile = {
        ...state.profile,
        activePaletteId: mapping.paletteId,
      };
      if (
        state.profile.colorAppetite === undefined &&
        mapping.colorAppetite !== undefined
      ) {
        nextProfile.colorAppetite = mapping.colorAppetite;
      }
    }
  }

  return {
    ok: true,
    state:
      nextProfile !== undefined
        ? { ...state, profile: nextProfile, schemaVersion: 2 }
        : { ...state, schemaVersion: 2 },
  };
}

export function migrateV2ToV3(
  state: Record<string, unknown>,
): MigrationStepResult {
  return {
    ok: true,
    state: { ...state, schemaVersion: 3 },
  };
}

export function migrateV3ToV4(
  state: Record<string, unknown>,
): MigrationStepResult {
  if (
    isRecord(state.profile) &&
    isRecord(state.profile.starterRoutine) &&
    isRecord(state.profile.starterRoutine.coverage) &&
    state.profile.starterRoutine.coverage.formal === undefined
  ) {
    const nextCoverage: Record<string, unknown> = {
      ...state.profile.starterRoutine.coverage,
      formal: "never",
    };
    const nextStarterRoutine: Record<string, unknown> = {
      ...state.profile.starterRoutine,
      coverage: nextCoverage,
    };
    const nextProfile: Record<string, unknown> = {
      ...state.profile,
      starterRoutine: nextStarterRoutine,
    };
    return {
      ok: true,
      state: { ...state, profile: nextProfile, schemaVersion: 4 },
    };
  }

  return {
    ok: true,
    state: { ...state, schemaVersion: 4 },
  };
}

export function migrateV4ToV5(
  state: Record<string, unknown>,
): MigrationStepResult {
  if (
    isRecord(state.profile) &&
    !isWardrobeTrack(state.profile.wardrobeTrack)
  ) {
    return {
      ok: true,
      state: {
        ...state,
        profile: {
          ...state.profile,
          wardrobeTrack: DEFAULT_WARDROBE_TRACK,
        },
        schemaVersion: 5,
      },
    };
  }

  return {
    ok: true,
    state: { ...state, schemaVersion: 5 },
  };
}

export function migrateV5ToV6(
  state: Record<string, unknown>,
): MigrationStepResult {
  if (isRecord(state.profile) && !isSearchEngine(state.profile.searchEngine)) {
    return {
      ok: true,
      state: {
        ...state,
        profile: {
          ...state.profile,
          searchEngine: DEFAULT_SEARCH_ENGINE,
        },
        schemaVersion: 6,
      },
    };
  }

  return {
    ok: true,
    state: { ...state, schemaVersion: 6 },
  };
}

export function migrateV6ToV7(
  state: Record<string, unknown>,
): MigrationStepResult {
  if (Array.isArray(state.items)) {
    let normalizedAny = false;
    const items = state.items.map((item) => {
      if (
        !isRecord(item) ||
        !Object.hasOwn(item, "colorEdited") ||
        item.colorEdited === true
      ) {
        return item;
      }
      // Tolerant no-write normalization (Issue #101): only a stored
      // colorEdited: true is meaningful ("the user explicitly picked or kept
      // this color"); null/false/0/"yes"/any other junk behaves identically to
      // an absent key, so normalize it away. Never add the key.
      normalizedAny = true;
      const normalized = { ...item };
      delete normalized.colorEdited;
      return normalized;
    });

    if (normalizedAny) {
      return { ok: true, state: { ...state, items, schemaVersion: 7 } };
    }
  }

  return { ok: true, state: { ...state, schemaVersion: 7 } };
}

export function migrateV7ToV8(
  state: Record<string, unknown>,
): MigrationStepResult {
  // Tolerant migration (brain.md #101 posture): normalize junk legacy values
  // and strip stray quantity keys from legacy items BEFORE stamping v8, so
  // any pre-v8 archive that the v7 validator would have accepted loads
  // cleanly. Declared-v8 backups stay under the strict v8 validator.
  let mutated = false;
  let next: Record<string, unknown> = state;

  if (isRecord(state.profile) && Object.hasOwn(state.profile, "sockRules")) {
    const profile = state.profile;
    // Carry v7 free-text sock notes forward as legacySockNotes, PRESERVING
    // notes already captured: distinct texts join (existing first, v7 note
    // appended), identical texts do not duplicate. sockRules itself never
    // survives v8 — the key is deleted even when the text is empty, so no
    // dead field lingers in the migrated payload.
    const nextProfile: Record<string, unknown> = { ...profile };
    const existing =
      typeof profile.legacySockNotes === "string" &&
      profile.legacySockNotes.length > 0
        ? profile.legacySockNotes
        : null;
    const incoming =
      typeof profile.sockRules === "string" && profile.sockRules.length > 0
        ? profile.sockRules
        : null;
    if (incoming !== null) {
      nextProfile.legacySockNotes =
        existing !== null && existing !== incoming
          ? `${existing}\n${incoming}`
          : (existing ?? incoming);
    }
    delete nextProfile.sockRules;
    next = { ...state, profile: nextProfile };
    mutated = true;
  }

  // A v7 profile can carry a junk (non-string / null) legacySockNotes from a
  // hand-edited backup: without valid text to keep, remove it so the v8
  // validator accepts the archive.
  if (isRecord(next.profile)) {
    const legacy = next.profile.legacySockNotes;
    if (legacy !== undefined && typeof legacy !== "string") {
      const nextProfile = { ...next.profile };
      delete nextProfile.legacySockNotes;
      next = { ...next, profile: nextProfile };
      mutated = true;
    }
  }

  // Stray quantity fields on legacy (necessarily non-sock) items would fail
  // the v8 validator's non-sock contract; strip them. Runs whether or not
  // the profile had sockRules.
  if (Array.isArray(state.items)) {
    let strippedAny = false;
    const items = state.items.map((item) => {
      if (!isRecord(item) || !Object.hasOwn(item, "garmentType")) {
        return item;
      }
      const stray =
        Object.hasOwn(item, "ownedCount") ||
        Object.hasOwn(item, "targetCount") ||
        Object.hasOwn(item, "targetEdited") ||
        Object.hasOwn(item, "notesEdited");
      if (!stray) {
        return item;
      }
      strippedAny = true;
      const stripped = { ...item };
      delete stripped.ownedCount;
      delete stripped.targetCount;
      delete stripped.targetEdited;
      delete stripped.notesEdited;
      return stripped;
    });
    if (strippedAny) {
      next = { ...next, items };
      mutated = true;
    }
  }

  return {
    ok: true,
    state: mutated
      ? { ...next, schemaVersion: 8 }
      : { ...state, schemaVersion: 8 },
  };
}

/**
 * Issue #125 sock taxonomy rename, applied as a SINGLE PASS over each
 * item's ORIGINAL v8 garmentType: v8 `crew-socks` (the thin, trouser-
 * matched stack) becomes `casual-dress-socks`, and v8 `lounge-socks`
 * (the cushioned housewear stack) becomes `crew-socks` — never re-mapped
 * twice. Titles, notes, and seasons stay untouched (stale-title precedent
 * #103; routine sync re-seasons untouched groups). Items without a
 * garmentType key or with a non-remapped type pass through unchanged.
 */
const SOCK_TYPE_RENAME_V8_TO_V9: Readonly<Record<string, string>> = {
  "crew-socks": "casual-dress-socks",
  "lounge-socks": "crew-socks",
};

export function migrateV8ToV9(
  state: Record<string, unknown>,
): MigrationStepResult {
  if (Array.isArray(state.items)) {
    let renamedAny = false;
    const items = state.items.map((item) => {
      if (
        !isRecord(item) ||
        !Object.hasOwn(item, "garmentType") ||
        typeof item.garmentType !== "string" ||
        !Object.hasOwn(SOCK_TYPE_RENAME_V8_TO_V9, item.garmentType)
      ) {
        return item;
      }
      // The hasOwn guard above is load-bearing: a hostile "toString"
      // garmentType must never resolve to an inherited property.
      const renamedType = SOCK_TYPE_RENAME_V8_TO_V9[item.garmentType];
      if (renamedType === undefined) {
        return item;
      }
      renamedAny = true;
      return { ...item, garmentType: renamedType };
    });

    if (renamedAny) {
      return { ok: true, state: { ...state, items, schemaVersion: 9 } };
    }
  }

  return { ok: true, state: { ...state, schemaVersion: 9 } };
}

/**
 * Tolerant v9→v10 migration (issue #19): never invents timestamps from a
 * clock (legacy items/profile fields stay unstamped so merge treats them as
 * epoch 0) and strips any invalid pre-v10 merge metadata before stamping
 * schemaVersion: 10.
 */
export function migrateV9ToV10(
  state: Record<string, unknown>,
): MigrationStepResult {
  let next: Record<string, unknown> = state;
  let mutated = false;
  const liveItemIds = new Set<string>();

  if (Array.isArray(state.items)) {
    let strippedItemTimestamps = false;
    const items = state.items.map((item) => {
      if (!isRecord(item)) {
        return item;
      }
      if (typeof item.id === "string") {
        liveItemIds.add(item.id);
      }
      if (
        Object.hasOwn(item, "updatedAt") &&
        !isNonNegativeInteger(item.updatedAt)
      ) {
        strippedItemTimestamps = true;
        const normalized = { ...item };
        delete normalized.updatedAt;
        return normalized;
      }
      return item;
    });
    if (strippedItemTimestamps) {
      next = { ...next, items };
      mutated = true;
    }
  }

  if (Object.hasOwn(state, "deletedItems")) {
    if (!isRecord(state.deletedItems)) {
      const copy = { ...next };
      delete copy.deletedItems;
      next = copy;
      mutated = true;
    } else {
      const rawEntries = Object.entries(state.deletedItems);
      const cleanDeleted: Record<string, number> = {};
      let keptCount = 0;
      for (const [key, value] of rawEntries) {
        if (
          key.trim().length > 0 &&
          isNonNegativeInteger(value) &&
          !liveItemIds.has(key)
        ) {
          Object.defineProperty(cleanDeleted, key, {
            value,
            enumerable: true,
            writable: true,
            configurable: true,
          });
          keptCount += 1;
        }
      }
      if (keptCount === 0) {
        const copy = { ...next };
        delete copy.deletedItems;
        next = copy;
        mutated = true;
      } else if (keptCount !== rawEntries.length) {
        next = { ...next, deletedItems: cleanDeleted };
        mutated = true;
      }
    }
  }

  if (
    isRecord(state.profile) &&
    Object.hasOwn(state.profile, "fieldUpdatedAt")
  ) {
    const rawFieldUpdatedAt = state.profile.fieldUpdatedAt;
    if (!isRecord(rawFieldUpdatedAt)) {
      const nextProfile = { ...state.profile };
      delete nextProfile.fieldUpdatedAt;
      next = { ...next, profile: nextProfile };
      mutated = true;
    } else {
      const rawEntries = Object.entries(rawFieldUpdatedAt);
      const cleanFieldUpdatedAt: Record<string, number> = {};
      let keptCount = 0;
      for (const [key, value] of rawEntries) {
        if (VALID_PROFILE_SYNC_FIELDS.has(key) && isNonNegativeInteger(value)) {
          cleanFieldUpdatedAt[key] = value;
          keptCount += 1;
        }
      }
      if (keptCount === 0) {
        const nextProfile = { ...state.profile };
        delete nextProfile.fieldUpdatedAt;
        next = { ...next, profile: nextProfile };
        mutated = true;
      } else if (keptCount !== rawEntries.length) {
        next = {
          ...next,
          profile: {
            ...state.profile,
            fieldUpdatedAt: cleanFieldUpdatedAt,
          },
        };
        mutated = true;
      }
    }
  }

  return {
    ok: true,
    state: mutated
      ? { ...next, schemaVersion: 10 }
      : { ...state, schemaVersion: 10 },
  };
}

/**
 * Tolerant v10→v11 migration (issue #199): never mutates input and never
 * invents `finish` on items without the key. When an item already carries an
 * own `finish` key, keep it only if it is valid for that item's multi-finish
 * garmentType; otherwise delete the key before stamping schemaVersion: 11.
 */
export function migrateV10ToV11(
  state: Record<string, unknown>,
): MigrationStepResult {
  if (Array.isArray(state.items)) {
    let normalizedAny = false;
    const items = state.items.map((item) => {
      if (!isRecord(item) || !Object.hasOwn(item, "finish")) {
        return item;
      }
      if (
        typeof item.garmentType === "string" &&
        isValidMultiFinish(item.garmentType, item.finish)
      ) {
        return item;
      }
      normalizedAny = true;
      const normalized = { ...item };
      delete normalized.finish;
      return normalized;
    });

    if (normalizedAny) {
      return { ok: true, state: { ...state, items, schemaVersion: 11 } };
    }
  }

  return { ok: true, state: { ...state, schemaVersion: 11 } };
}

/**
 * Issue #201 silhouette consolidation under the two-way substitution rule,
 * applied as a SINGLE PASS over each item's ORIGINAL v11 garmentType:
 * `henley` -> `long-sleeve-tee`, `quarter-zip` -> `sweater`, and
 * `ocbd` -> `button-down`. Preserves user titles, notes, colors, finish,
 * timestamps, and all other fields without mutating input.
 */
const SILHOUETTE_CONSOLIDATION_V11_TO_V12: Readonly<Record<string, string>> = {
  henley: "long-sleeve-tee",
  "quarter-zip": "sweater",
  ocbd: "button-down",
};

export function migrateV11ToV12(
  state: Record<string, unknown>,
): MigrationStepResult {
  if (Array.isArray(state.items)) {
    let mappedAny = false;
    const items = state.items.map((item) => {
      if (
        !isRecord(item) ||
        !Object.hasOwn(item, "garmentType") ||
        typeof item.garmentType !== "string" ||
        !Object.hasOwn(SILHOUETTE_CONSOLIDATION_V11_TO_V12, item.garmentType)
      ) {
        return item;
      }
      // The hasOwn guard above is load-bearing: hostile prototype keys
      // ("toString", "__proto__") must never resolve to inherited properties.
      const mappedType = SILHOUETTE_CONSOLIDATION_V11_TO_V12[item.garmentType];
      if (mappedType === undefined) {
        return item;
      }
      mappedAny = true;
      return { ...item, garmentType: mappedType };
    });

    if (mappedAny) {
      return { ok: true, state: { ...state, items, schemaVersion: 12 } };
    }
  }

  return { ok: true, state: { ...state, schemaVersion: 12 } };
}

/**
 * Tolerant v12→v13 migration (issue #228, #101 mold): a stray or junk
 * `colorFallbackFrom` never blocks the load — the key survives only on
 * non-sock items holding a non-empty string after trim (whitespace-only
 * counts as junk), and the migration never adds the key. Declared-v13
 * payloads stay under the strict v13 validator.
 */
export function migrateV12ToV13(
  state: Record<string, unknown>,
): MigrationStepResult {
  if (Array.isArray(state.items)) {
    let strippedAny = false;
    const items = state.items.map((item) => {
      if (!isRecord(item) || !Object.hasOwn(item, "colorFallbackFrom")) {
        return item;
      }
      const isSockItem =
        typeof item.garmentType === "string" &&
        isSockGarmentType(item.garmentType as GarmentType);
      if (
        !isSockItem &&
        typeof item.colorFallbackFrom === "string" &&
        item.colorFallbackFrom.trim().length > 0
      ) {
        return item;
      }
      strippedAny = true;
      const stripped = { ...item };
      delete stripped.colorFallbackFrom;
      return stripped;
    });

    if (strippedAny) {
      return { ok: true, state: { ...state, items, schemaVersion: 13 } };
    }
  }

  return { ok: true, state: { ...state, schemaVersion: 13 } };
}

export const MIGRATIONS: MigrationRegistry = {
  1: migrateV1ToV2,
  2: migrateV2ToV3,
  3: migrateV3ToV4,
  4: migrateV4ToV5,
  5: migrateV5ToV6,
  6: migrateV6ToV7,
  7: migrateV7ToV8,
  8: migrateV8ToV9,
  9: migrateV9ToV10,
  10: migrateV10ToV11,
  11: migrateV11ToV12,
  12: migrateV12ToV13,
};

export function runMigrationPipeline(
  input: unknown,
  targetVersion: number,
  migrations: MigrationRegistry,
): MigrationResult {
  if (!isRecord(input)) {
    return { ok: false, error: "State must be a JSON object" };
  }

  const version = input.schemaVersion;
  if (
    typeof version !== "number" ||
    !Number.isInteger(version) ||
    version < 1
  ) {
    return {
      ok: false,
      error: `Unsupported schemaVersion: ${formatInvalidValue(version)} (expected a positive integer up to ${targetVersion})`,
    };
  }

  if (version > targetVersion) {
    return {
      ok: false,
      error: `This wardrobe data uses a newer schemaVersion (${version}) than this version of Lesswear supports (v${targetVersion}). Update Lesswear before loading or importing it.`,
    };
  }

  let current: Record<string, unknown> = input;
  let currentVersion = version;

  while (currentVersion < targetVersion) {
    const step = Object.hasOwn(migrations, currentVersion)
      ? migrations[currentVersion]
      : undefined;
    if (!step) {
      return {
        ok: false,
        error: `Unsupported schemaVersion: ${version} (missing migration from v${currentVersion} to v${currentVersion + 1})`,
      };
    }

    const stepResult = step(current);
    if (!stepResult.ok) {
      return { ok: false, error: stepResult.error };
    }

    const nextState = stepResult.state;
    if (
      !isRecord(nextState) ||
      nextState.schemaVersion !== currentVersion + 1
    ) {
      return {
        ok: false,
        error: `Migration from v${currentVersion} did not advance schemaVersion to ${currentVersion + 1}`,
      };
    }

    current = nextState;
    currentVersion += 1;
  }

  return {
    ok: true,
    data: current,
    fromVersion: version,
    toVersion: currentVersion,
    migrated: version !== currentVersion,
  };
}

export function migrateAppState(input: unknown): MigrationResult {
  return runMigrationPipeline(input, SCHEMA_VERSION, MIGRATIONS);
}
