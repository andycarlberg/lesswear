import { ELIGIBLE_FINISHES_BY_GARMENT_TYPE } from "@/data/garmentMaterials";
import {
  formatInvalidValue,
  isNonNegativeInteger,
  isRecord,
  migrateAppState,
} from "@/lib/migrations";
import {
  isSockGarmentType,
  SOCK_OWNED_COUNT_MAX,
  SOCK_OWNED_COUNT_MIN,
  SOCK_QUANTITY_KEYS,
  SOCK_TARGET_COUNT_MAX,
  SOCK_TARGET_COUNT_MIN,
  sockStatusFromCounts,
} from "@/lib/sockContract";
import { getStorage } from "@/lib/utils";
import {
  type AppState,
  BLACK_WHITE_RESULTS,
  type BlackWhiteResult,
  type Category,
  type CategorySizes,
  CLIMATES,
  type Climate,
  COLOR_APPETITES,
  type ColorAppetite,
  type DeletedItemTombstones,
  DRESS_TIERS,
  EYE_COLORS,
  type EyeColor,
  GARMENT_CATEGORIES,
  GARMENT_TYPES,
  type GarmentType,
  HAIR_COLORS,
  type HairColor,
  ITEM_STATUSES,
  type ItemStatus,
  MATERIAL_FINISHES,
  type MaterialFinish,
  PALETTE_HARMONIES,
  PALETTE_IDS,
  PALETTE_VIBRANCIES,
  type PaletteHarmony,
  type PaletteId,
  type PaletteVibrancy,
  PROFILE_SYNC_FIELDS,
  type ProfileFieldTimestamps,
  type RecommenderAnswers,
  type ReferenceProfile,
  type RoutineCoverage,
  SCHEMA_VERSION,
  SEARCH_ENGINES,
  SEASONS,
  type SearchEngine,
  type Season,
  SIZABLE_CATEGORIES,
  SKIN_DEPTHS,
  type SkinDepth,
  type StarterRoutine,
  TIER_COVERAGES,
  type TierCoverage,
  UNDERTONES,
  type Undertone,
  WARDROBE_TRACKS,
  type WardrobeItem,
  type WardrobeTrack,
} from "@/types/wardrobe";

// Versioning lives inside payload `schemaVersion`, not the storage key.
export const STORAGE_KEY = "lesswear:state";
export const LEGACY_STORAGE_KEY = "lesswear:state:v1";
export const RESET_GENERATION_KEY = "lesswear:resetGeneration";

const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;
const VALID_CATEGORIES = new Set<string>(GARMENT_CATEGORIES);
const VALID_GARMENT_TYPES = new Set<string>(GARMENT_TYPES);
const VALID_SEASONS = new Set<string>(SEASONS);
const VALID_STATUSES = new Set<string>(ITEM_STATUSES);
const VALID_MATERIAL_FINISHES = new Set<string>(MATERIAL_FINISHES);
const VALID_PALETTES = new Set<string>(PALETTE_IDS);
const VALID_COLOR_APPETITES = new Set<string>(COLOR_APPETITES);
const VALID_PALETTE_VIBRANCIES = new Set<string>(PALETTE_VIBRANCIES);
const VALID_PALETTE_HARMONIES = new Set<string>(PALETTE_HARMONIES);
const VALID_SKIN_DEPTHS = new Set<string>(SKIN_DEPTHS);
const VALID_HAIR_COLORS = new Set<string>(HAIR_COLORS);
const VALID_EYE_COLORS = new Set<string>(EYE_COLORS);
const VALID_UNDERTONES = new Set<string>(UNDERTONES);
const VALID_BLACK_WHITE_RESULTS = new Set<string>(BLACK_WHITE_RESULTS);
const VALID_TIER_COVERAGES = new Set<string>(TIER_COVERAGES);
const VALID_CLIMATES = new Set<string>(CLIMATES);
const VALID_SIZABLE_CATEGORIES = new Set<string>(SIZABLE_CATEGORIES);
const VALID_WARDROBE_TRACKS = new Set<string>(WARDROBE_TRACKS);
const VALID_SEARCH_ENGINES = new Set<string>(SEARCH_ENGINES);
const VALID_PROFILE_SYNC_FIELDS = new Set<string>(PROFILE_SYNC_FIELDS);

export type ValidationResult =
  { ok: true; state: AppState } | { ok: false; error: string };

export type SaveResult = { ok: true } | { ok: false; error: string };

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function validateEnum<T extends string>(
  value: unknown,
  allowed: Set<string>,
  label: string,
): { ok: true; value: T } | { ok: false; error: string } {
  if (typeof value !== "string" || !allowed.has(value)) {
    return {
      ok: false,
      error: `Invalid ${label}: ${formatInvalidValue(value)}`,
    };
  }
  return { ok: true, value: value as T };
}

function validateItem(
  input: unknown,
  index: number,
): { ok: true; item: WardrobeItem } | { ok: false; error: string } {
  if (!isRecord(input)) {
    return { ok: false, error: `items[${index}] must be an object` };
  }

  if (!isNonEmptyString(input.id)) {
    return {
      ok: false,
      error: `items[${index}].id must be a non-empty string`,
    };
  }

  if (!isNonEmptyString(input.title)) {
    return {
      ok: false,
      error: `items[${index}].title must be a non-empty string`,
    };
  }

  const category = validateEnum<Category>(
    input.category,
    VALID_CATEGORIES,
    `items[${index}].category`,
  );
  if (!category.ok) return category;

  const garmentType = validateEnum<GarmentType>(
    input.garmentType,
    VALID_GARMENT_TYPES,
    `items[${index}].garmentType`,
  );
  if (!garmentType.ok) return garmentType;

  if (!isNonEmptyString(input.colorName)) {
    return {
      ok: false,
      error: `items[${index}].colorName must be a non-empty string`,
    };
  }

  if (
    typeof input.colorHex !== "string" ||
    !HEX_COLOR_RE.test(input.colorHex)
  ) {
    return {
      ok: false,
      error: `items[${index}].colorHex must be a #RRGGBB hex color`,
    };
  }

  const season = validateEnum<Season>(
    input.season,
    VALID_SEASONS,
    `items[${index}].season`,
  );
  if (!season.ok) return season;

  const status = validateEnum<ItemStatus>(
    input.status,
    VALID_STATUSES,
    `items[${index}].status`,
  );
  if (!status.ok) return status;

  if (typeof input.notes !== "string") {
    return { ok: false, error: `items[${index}].notes must be a string` };
  }

  if (
    input.colorEdited !== undefined &&
    typeof input.colorEdited !== "boolean"
  ) {
    return {
      ok: false,
      error: `items[${index}].colorEdited must be a boolean`,
    };
  }

  if (
    input.colorFallbackFrom !== undefined &&
    !isNonEmptyString(input.colorFallbackFrom)
  ) {
    return {
      ok: false,
      error: `items[${index}].colorFallbackFrom must be a non-empty string`,
    };
  }

  if (input.updatedAt !== undefined && !isNonNegativeInteger(input.updatedAt)) {
    return {
      ok: false,
      error: `items[${index}].updatedAt must be a non-negative safe integer`,
    };
  }

  let validatedFinish: MaterialFinish | undefined;
  if (input.finish !== undefined) {
    const finish = validateEnum<MaterialFinish>(
      input.finish,
      VALID_MATERIAL_FINISHES,
      `items[${index}].finish`,
    );
    if (!finish.ok) return finish;
    const eligible = ELIGIBLE_FINISHES_BY_GARMENT_TYPE[garmentType.value];
    if (eligible === undefined || eligible.size <= 1) {
      return {
        ok: false,
        error: `items[${index}].finish is only valid for multi-finish items`,
      };
    }
    if (!eligible.has(finish.value)) {
      return {
        ok: false,
        error: `items[${index}].finish "${finish.value}" is not valid for garmentType "${garmentType.value}"`,
      };
    }
    validatedFinish = finish.value;
  }

  // Sock quantity contract (issue #109): a sock item represents a homogeneous
  // group of pairs with required owned/target counts; status derives
  // Need/Owned from those counts and is never "Upgrade". Non-sock items must
  // not carry any quantity fields.
  const isSock = isSockGarmentType(garmentType.value);
  let sockOwnedCount: number | undefined;
  let sockTargetCount: number | undefined;
  let sockTargetEdited: boolean | undefined;
  let sockNotesEdited: boolean | undefined;

  if (isSock) {
    if (
      typeof input.ownedCount !== "number" ||
      !Number.isInteger(input.ownedCount) ||
      input.ownedCount < SOCK_OWNED_COUNT_MIN ||
      input.ownedCount > SOCK_OWNED_COUNT_MAX
    ) {
      return {
        ok: false,
        error: `items[${index}].ownedCount must be an integer between 0 and 99`,
      };
    }
    if (
      typeof input.targetCount !== "number" ||
      !Number.isInteger(input.targetCount) ||
      input.targetCount < SOCK_TARGET_COUNT_MIN ||
      input.targetCount > SOCK_TARGET_COUNT_MAX
    ) {
      // targetCount 0 is invalid: deleting the item is how a user expresses
      // "none wanted".
      return {
        ok: false,
        error: `items[${index}].targetCount must be an integer between 1 and 99`,
      };
    }
    const derivedStatus = sockStatusFromCounts(
      input.ownedCount,
      input.targetCount,
    );
    if (status.value === "Upgrade") {
      return {
        ok: false,
        error: `items[${index}].status must be "Need" or "Owned" for sock items`,
      };
    }
    if (status.value === "Owned" && derivedStatus === "Need") {
      return {
        ok: false,
        error: `items[${index}].status must be "Need" when ownedCount < targetCount`,
      };
    }
    if (status.value === "Need" && derivedStatus === "Owned") {
      return {
        ok: false,
        error: `items[${index}].status must be "Owned" when ownedCount >= targetCount`,
      };
    }
    if (
      input.targetEdited !== undefined &&
      typeof input.targetEdited !== "boolean"
    ) {
      return {
        ok: false,
        error: `items[${index}].targetEdited must be a boolean`,
      };
    }
    if (
      input.notesEdited !== undefined &&
      typeof input.notesEdited !== "boolean"
    ) {
      return {
        ok: false,
        error: `items[${index}].notesEdited must be a boolean`,
      };
    }
    // Issue #228 cross-type rule (quantity contract mold): sock group
    // colors are bottom-derived, so a stand-in provenance label is
    // meaningless there.
    if (input.colorFallbackFrom !== undefined) {
      return {
        ok: false,
        error: `items[${index}].colorFallbackFrom is only valid for non-sock items`,
      };
    }
    sockOwnedCount = input.ownedCount;
    sockTargetCount = input.targetCount;
    if (input.targetEdited !== undefined) {
      sockTargetEdited = input.targetEdited;
    }
    if (input.notesEdited !== undefined) {
      sockNotesEdited = input.notesEdited;
    }
  } else {
    for (const key of SOCK_QUANTITY_KEYS) {
      if (input[key] !== undefined) {
        return {
          ok: false,
          error: `items[${index}].${key} is only valid for sock items`,
        };
      }
    }
  }

  const item: WardrobeItem = {
    id: input.id,
    title: input.title,
    category: category.value,
    garmentType: garmentType.value,
    colorName: input.colorName,
    colorHex: input.colorHex,
    season: season.value,
    status: status.value,
    notes: input.notes,
  };
  if (validatedFinish !== undefined) {
    item.finish = validatedFinish;
  }
  if (input.colorEdited !== undefined) {
    item.colorEdited = input.colorEdited;
  }
  if (input.colorFallbackFrom !== undefined) {
    item.colorFallbackFrom = input.colorFallbackFrom;
  }
  if (input.updatedAt !== undefined) {
    item.updatedAt = input.updatedAt;
  }
  if (sockOwnedCount !== undefined && sockTargetCount !== undefined) {
    item.ownedCount = sockOwnedCount;
    item.targetCount = sockTargetCount;
    if (sockTargetEdited !== undefined) {
      item.targetEdited = sockTargetEdited;
    }
    if (sockNotesEdited !== undefined) {
      item.notesEdited = sockNotesEdited;
    }
  }

  return { ok: true, item };
}

function validateStarterRoutine(
  input: unknown,
): { ok: true; routine: StarterRoutine } | { ok: false; error: string } {
  if (!isRecord(input)) {
    return { ok: false, error: "profile.starterRoutine must be an object" };
  }

  if (!isRecord(input.coverage)) {
    return {
      ok: false,
      error: "profile.starterRoutine.coverage must be an object",
    };
  }

  const coverage = {} as RoutineCoverage;
  for (const tier of DRESS_TIERS) {
    const tierResult = validateEnum<TierCoverage>(
      input.coverage[tier],
      VALID_TIER_COVERAGES,
      `profile.starterRoutine.coverage.${tier}`,
    );
    if (!tierResult.ok) return tierResult;
    coverage[tier] = tierResult.value;
  }

  const climate = validateEnum<Climate>(
    input.climate,
    VALID_CLIMATES,
    "profile.starterRoutine.climate",
  );
  if (!climate.ok) return climate;

  return {
    ok: true,
    routine: {
      coverage,
      climate: climate.value,
    },
  };
}

function validatePaletteGuideAnswers(
  input: unknown,
): { ok: true; answers: RecommenderAnswers } | { ok: false; error: string } {
  if (!isRecord(input)) {
    return {
      ok: false,
      error: "profile.paletteGuideAnswers must be an object",
    };
  }

  const skinDepth = validateEnum<SkinDepth>(
    input.skinDepth,
    VALID_SKIN_DEPTHS,
    "profile.paletteGuideAnswers.skinDepth",
  );
  if (!skinDepth.ok) return skinDepth;

  const hairColor = validateEnum<HairColor>(
    input.hairColor,
    VALID_HAIR_COLORS,
    "profile.paletteGuideAnswers.hairColor",
  );
  if (!hairColor.ok) return hairColor;

  const eyeColor = validateEnum<EyeColor>(
    input.eyeColor,
    VALID_EYE_COLORS,
    "profile.paletteGuideAnswers.eyeColor",
  );
  if (!eyeColor.ok) return eyeColor;

  const undertone = validateEnum<Undertone>(
    input.undertone,
    VALID_UNDERTONES,
    "profile.paletteGuideAnswers.undertone",
  );
  if (!undertone.ok) return undertone;

  const blackWhiteTest = validateEnum<BlackWhiteResult>(
    input.blackWhiteTest,
    VALID_BLACK_WHITE_RESULTS,
    "profile.paletteGuideAnswers.blackWhiteTest",
  );
  if (!blackWhiteTest.ok) return blackWhiteTest;

  const colorAppetite = validateEnum<ColorAppetite>(
    input.colorAppetite,
    VALID_COLOR_APPETITES,
    "profile.paletteGuideAnswers.colorAppetite",
  );
  if (!colorAppetite.ok) return colorAppetite;

  return {
    ok: true,
    answers: {
      skinDepth: skinDepth.value,
      hairColor: hairColor.value,
      eyeColor: eyeColor.value,
      undertone: undertone.value,
      blackWhiteTest: blackWhiteTest.value,
      colorAppetite: colorAppetite.value,
    },
  };
}

function validateCategorySizes(
  input: unknown,
): { ok: true; categorySizes: CategorySizes } | { ok: false; error: string } {
  if (!isRecord(input)) {
    return { ok: false, error: "profile.categorySizes must be an object" };
  }

  for (const key of Object.keys(input)) {
    if (!VALID_SIZABLE_CATEGORIES.has(key)) {
      return {
        ok: false,
        error: `Unknown profile.categorySizes key: ${key}`,
      };
    }
  }

  const categorySizes: CategorySizes = {};
  for (const category of SIZABLE_CATEGORIES) {
    if (Object.hasOwn(input, category)) {
      const value = input[category];
      if (value !== undefined) {
        if (typeof value !== "string") {
          return {
            ok: false,
            error: `profile.categorySizes.${category} must be a string (got ${formatInvalidValue(value)})`,
          };
        }
        categorySizes[category] = value;
      }
    }
  }

  return { ok: true, categorySizes };
}

function validateFieldUpdatedAt(
  input: unknown,
):
  | { ok: true; fieldUpdatedAt: ProfileFieldTimestamps }
  | { ok: false; error: string } {
  if (!isRecord(input)) {
    return { ok: false, error: "profile.fieldUpdatedAt must be an object" };
  }

  for (const key of Object.keys(input)) {
    if (!VALID_PROFILE_SYNC_FIELDS.has(key)) {
      return {
        ok: false,
        error: `Unknown profile.fieldUpdatedAt key: ${key}`,
      };
    }
  }

  const fieldUpdatedAt: ProfileFieldTimestamps = {};
  for (const field of PROFILE_SYNC_FIELDS) {
    if (Object.hasOwn(input, field)) {
      const value = input[field];
      if (value !== undefined) {
        if (!isNonNegativeInteger(value)) {
          return {
            ok: false,
            error: `profile.fieldUpdatedAt.${field} must be a non-negative safe integer (got ${formatInvalidValue(value)})`,
          };
        }
        fieldUpdatedAt[field] = value;
      }
    }
  }

  return { ok: true, fieldUpdatedAt };
}

function validateDeletedItems(
  input: unknown,
  liveItemIds: ReadonlySet<string>,
):
  | { ok: true; deletedItems: DeletedItemTombstones }
  | { ok: false; error: string } {
  if (!isRecord(input)) {
    return { ok: false, error: "deletedItems must be an object" };
  }

  const deletedItems: DeletedItemTombstones = {};
  for (const key of Object.keys(input)) {
    if (!isNonEmptyString(key)) {
      return {
        ok: false,
        error: "deletedItems keys must be non-empty strings",
      };
    }
    if (liveItemIds.has(key)) {
      return {
        ok: false,
        error: `deletedItems key collides with live item id: ${key}`,
      };
    }
    const value = input[key];
    if (!isNonNegativeInteger(value)) {
      return {
        ok: false,
        error: `deletedItems.${key} must be a non-negative safe integer (got ${formatInvalidValue(value)})`,
      };
    }
    Object.defineProperty(deletedItems, key, {
      value,
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }

  return { ok: true, deletedItems };
}

function validateProfile(
  input: unknown,
): { ok: true; profile: ReferenceProfile } | { ok: false; error: string } {
  if (!isRecord(input)) {
    return { ok: false, error: "profile must be an object" };
  }

  const activePaletteId = validateEnum<PaletteId>(
    input.activePaletteId,
    VALID_PALETTES,
    "profile.activePaletteId",
  );
  if (!activePaletteId.ok) return activePaletteId;

  if (typeof input.sizingNotes !== "string") {
    return { ok: false, error: "profile.sizingNotes must be a string" };
  }
  if (
    input.legacySockNotes !== undefined &&
    typeof input.legacySockNotes !== "string"
  ) {
    return { ok: false, error: "profile.legacySockNotes must be a string" };
  }
  if (typeof input.customRules !== "string") {
    return { ok: false, error: "profile.customRules must be a string" };
  }

  const profile: ReferenceProfile = {
    activePaletteId: activePaletteId.value,
    sizingNotes: input.sizingNotes,
    customRules: input.customRules,
  };

  if (input.legacySockNotes !== undefined) {
    profile.legacySockNotes = input.legacySockNotes;
  }

  if (input.wardrobeTrack !== undefined) {
    const trackResult = validateEnum<WardrobeTrack>(
      input.wardrobeTrack,
      VALID_WARDROBE_TRACKS,
      "profile.wardrobeTrack",
    );
    if (!trackResult.ok) {
      return trackResult;
    }
    profile.wardrobeTrack = trackResult.value;
  }

  if (input.searchEngine !== undefined) {
    const searchEngineResult = validateEnum<SearchEngine>(
      input.searchEngine,
      VALID_SEARCH_ENGINES,
      "profile.searchEngine",
    );
    if (!searchEngineResult.ok) {
      return searchEngineResult;
    }
    profile.searchEngine = searchEngineResult.value;
  }

  if (input.colorAppetite !== undefined) {
    const appetiteResult = validateEnum<ColorAppetite>(
      input.colorAppetite,
      VALID_COLOR_APPETITES,
      "profile.colorAppetite",
    );
    if (!appetiteResult.ok) {
      return appetiteResult;
    }
    profile.colorAppetite = appetiteResult.value;
  }

  if (input.paletteVibrancy !== undefined) {
    const vibrancyResult = validateEnum<PaletteVibrancy>(
      input.paletteVibrancy,
      VALID_PALETTE_VIBRANCIES,
      "profile.paletteVibrancy",
    );
    if (!vibrancyResult.ok) {
      return vibrancyResult;
    }
    profile.paletteVibrancy = vibrancyResult.value;
  }

  if (input.paletteHarmony !== undefined) {
    const harmonyResult = validateEnum<PaletteHarmony>(
      input.paletteHarmony,
      VALID_PALETTE_HARMONIES,
      "profile.paletteHarmony",
    );
    if (!harmonyResult.ok) {
      return harmonyResult;
    }
    profile.paletteHarmony = harmonyResult.value;
  }

  if (input.starterRoutine !== undefined) {
    const routineResult = validateStarterRoutine(input.starterRoutine);
    if (!routineResult.ok) {
      return routineResult;
    }
    profile.starterRoutine = routineResult.routine;
  }

  if (input.paletteGuideAnswers !== undefined) {
    const guideResult = validatePaletteGuideAnswers(input.paletteGuideAnswers);
    if (!guideResult.ok) {
      return guideResult;
    }
    profile.paletteGuideAnswers = guideResult.answers;
  }

  if (input.categorySizes !== undefined) {
    const sizesResult = validateCategorySizes(input.categorySizes);
    if (!sizesResult.ok) {
      return sizesResult;
    }
    profile.categorySizes = sizesResult.categorySizes;
  }

  if (input.fieldUpdatedAt !== undefined) {
    const fieldUpdatedAtResult = validateFieldUpdatedAt(input.fieldUpdatedAt);
    if (!fieldUpdatedAtResult.ok) {
      return fieldUpdatedAtResult;
    }
    profile.fieldUpdatedAt = fieldUpdatedAtResult.fieldUpdatedAt;
  }

  return {
    ok: true,
    profile,
  };
}

export function createDefaultState(
  paletteId: PaletteId = "mid-cool",
): AppState {
  return {
    schemaVersion: SCHEMA_VERSION,
    seeded: false,
    items: [],
    profile: {
      activePaletteId: paletteId,
      sizingNotes: "",
      customRules: "",
    },
  };
}

export function validateAppState(input: unknown): ValidationResult {
  if (!isRecord(input)) {
    return { ok: false, error: "State must be a JSON object" };
  }

  if (input.schemaVersion !== SCHEMA_VERSION) {
    return {
      ok: false,
      error: `Unsupported schemaVersion: ${formatInvalidValue(input.schemaVersion)} (expected ${SCHEMA_VERSION})`,
    };
  }

  if (typeof input.seeded !== "boolean") {
    return { ok: false, error: "seeded must be a boolean" };
  }

  if (!Array.isArray(input.items)) {
    return { ok: false, error: "items must be an array" };
  }

  const items: WardrobeItem[] = [];
  const seenIds = new Set<string>();
  for (let i = 0; i < input.items.length; i += 1) {
    const itemResult = validateItem(input.items[i], i);
    if (!itemResult.ok) {
      return itemResult;
    }
    if (seenIds.has(itemResult.item.id)) {
      return {
        ok: false,
        error: `Duplicate item id at items[${i}]: ${itemResult.item.id}`,
      };
    }
    seenIds.add(itemResult.item.id);
    items.push(itemResult.item);
  }

  const profileResult = validateProfile(input.profile);
  if (!profileResult.ok) {
    return profileResult;
  }

  let deletedItems: DeletedItemTombstones | undefined;
  if (input.deletedItems !== undefined) {
    const deletedResult = validateDeletedItems(input.deletedItems, seenIds);
    if (!deletedResult.ok) {
      return deletedResult;
    }
    deletedItems = deletedResult.deletedItems;
  }

  const state: AppState = {
    schemaVersion: SCHEMA_VERSION,
    seeded: input.seeded,
    items,
    profile: profileResult.profile,
  };
  if (deletedItems !== undefined) {
    state.deletedItems = deletedItems;
  }

  return {
    ok: true,
    state,
  };
}

export function loadAppState(): {
  state: AppState;
  storageError: string | null;
} {
  const storage = getStorage();
  if (!storage) {
    return {
      state: createDefaultState(),
      storageError: "Browser localStorage is unavailable.",
    };
  }

  let raw: string | null;
  try {
    raw = storage.getItem(STORAGE_KEY);
    if (raw === null) {
      raw = storage.getItem(LEGACY_STORAGE_KEY);
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      state: createDefaultState(),
      storageError: `Failed to read saved wardrobe data: ${message}`,
    };
  }

  if (raw === null) {
    return { state: createDefaultState(), storageError: null };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      state: createDefaultState(),
      storageError: `Saved wardrobe data is corrupted (invalid JSON: ${message}). Existing stored data was preserved.`,
    };
  }

  const migrated = migrateAppState(parsed);
  if (!migrated.ok) {
    return {
      state: createDefaultState(),
      storageError: `Saved wardrobe data could not be loaded (${migrated.error}). Existing stored data was preserved.`,
    };
  }

  const validated = validateAppState(migrated.data);
  if (!validated.ok) {
    return {
      state: createDefaultState(),
      storageError: `Saved wardrobe data failed validation (${validated.error}). Existing stored data was preserved.`,
    };
  }

  return { state: validated.state, storageError: null };
}

export function saveAppState(state: AppState): SaveResult {
  const validated = validateAppState(state);
  if (!validated.ok) {
    return { ok: false, error: validated.error };
  }

  const storage = getStorage();
  if (!storage) {
    return { ok: false, error: "Browser localStorage is unavailable." };
  }

  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(validated.state));
    return { ok: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      ok: false,
      error: `Failed to save wardrobe data: ${message}`,
    };
  }
}

export function removeSavedAppStateIfUnchanged(state: AppState): void {
  const validated = validateAppState(state);
  if (!validated.ok) {
    return;
  }

  const storage = getStorage();
  if (!storage) {
    return;
  }

  const expected = JSON.stringify(validated.state);
  try {
    if (storage.getItem(STORAGE_KEY) === expected) {
      storage.removeItem(STORAGE_KEY);
    }
  } catch {
    // Best-effort cleanup of a stale post-reset write.
  }
}

export function clearSavedAppState(): SaveResult {
  const storage = getStorage();
  if (!storage) {
    return { ok: false, error: "Browser localStorage is unavailable." };
  }

  try {
    // Remove the legacy key first so a legacy cleanup failure leaves the
    // active saved copy intact.
    storage.removeItem(LEGACY_STORAGE_KEY);
    storage.removeItem(STORAGE_KEY);
    return { ok: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      ok: false,
      error: `Failed to clear saved wardrobe data: ${message}`,
    };
  }
}

export function exportStateJson(state: AppState): string {
  return JSON.stringify(state, null, 2);
}

export function importStateJson(raw: string): ValidationResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { ok: false, error: `Invalid JSON: ${message}` };
  }

  const migrated = migrateAppState(parsed);
  if (!migrated.ok) {
    return { ok: false, error: migrated.error };
  }

  return validateAppState(migrated.data);
}
