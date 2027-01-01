/**
 * Issue #137: pure payload construction for the item sheet, co-located with
 * the store-side twin `sockContract.ts` (#135). Moved verbatim from
 * ItemDetailSheet (:119-270 draft helpers and :696-784 payload build);
 * validation side effects (focus, picker open, microtasks) stay in the
 * component wrapper.
 */
import {
  getDefaultSeasonForGarment,
  isValidExplicitFinish,
  recommendDefaultFinishForGarment,
  recommendNextColorForGarment,
} from "@/lib/itemDefaults";
import { buildDefaultItemTitle } from "@/lib/seeding";
import { isSockGarmentType, sockStatusFromCounts } from "@/lib/sockContract";
import {
  type Category,
  type ColorAppetite,
  type ColorPalette,
  GARMENT_CATEGORIES,
  GARMENT_CATEGORY_BY_TYPE,
  GARMENT_TRACKS_BY_TYPE,
  GARMENT_TYPES,
  type GarmentType,
  type ItemStatus,
  type MaterialFinish,
  type PaletteMoodTuning,
  type Season,
  type StarterRoutine,
  type WardrobeItem,
  type WardrobeTrack,
} from "@/types/wardrobe";

export interface ItemDraft {
  title: string;
  category: Category;
  garmentType: GarmentType;
  colorName: string;
  colorHex: string;
  season: Season;
  status: ItemStatus;
  notes: string;
  finish?: MaterialFinish | undefined;
  /**
   * Issue #228: recorded common→canonical stand-in provenance ("the item's
   * color stands in for this common palette swatch"). Copied in edit mode so
   * a no-op save persists it; cleared by direct picks and garment switches.
   */
  colorFallbackFrom?: string | undefined;
  /** Issue #109: pair counts, only populated while drafting a sock item. */
  ownedCount?: number | undefined;
  targetCount?: number | undefined;
}

export interface ValidationError {
  field: "title" | "colorName";
  message: string;
}

export const GARMENT_TYPES_BY_CATEGORY: Record<
  Category,
  readonly GarmentType[]
> = {
  Bottoms: GARMENT_TYPES.filter(
    (type) => GARMENT_CATEGORY_BY_TYPE[type] === "Bottoms",
  ),
  "Dresses & One-Pieces": GARMENT_TYPES.filter(
    (type) => GARMENT_CATEGORY_BY_TYPE[type] === "Dresses & One-Pieces",
  ),
  Shoes: GARMENT_TYPES.filter(
    (type) => GARMENT_CATEGORY_BY_TYPE[type] === "Shoes",
  ),
  "Base Tops": GARMENT_TYPES.filter(
    (type) => GARMENT_CATEGORY_BY_TYPE[type] === "Base Tops",
  ),
  "Layers & Outerwear": GARMENT_TYPES.filter(
    (type) => GARMENT_CATEGORY_BY_TYPE[type] === "Layers & Outerwear",
  ),
  Accessories: GARMENT_TYPES.filter(
    (type) => GARMENT_CATEGORY_BY_TYPE[type] === "Accessories",
  ),
};

export function getVisibleSilhouettes(
  category: Category,
  wardrobeTrack: WardrobeTrack,
  showAllStyles: boolean,
  selectedGarmentType?: GarmentType,
): {
  silhouettes: readonly GarmentType[];
  hasHiddenStyles: boolean;
} {
  const allInCategory = GARMENT_TYPES_BY_CATEGORY[category];
  const baseTrackMatches = allInCategory.filter((type) =>
    GARMENT_TRACKS_BY_TYPE[type].includes(wardrobeTrack),
  );
  // Fall back to all silhouettes when the track has 0 items in this category
  // (e.g., menswear/gender-neutral in Dresses & One-Pieces).
  if (baseTrackMatches.length === 0) {
    return { silhouettes: allInCategory, hasHiddenStyles: false };
  }
  const trackInCategory =
    selectedGarmentType !== undefined &&
    allInCategory.includes(selectedGarmentType) &&
    !baseTrackMatches.includes(selectedGarmentType)
      ? allInCategory.filter(
          (type) =>
            GARMENT_TRACKS_BY_TYPE[type].includes(wardrobeTrack) ||
            type === selectedGarmentType,
        )
      : baseTrackMatches;
  const hasHiddenStyles =
    trackInCategory.length > 0 && trackInCategory.length < allInCategory.length;
  return {
    silhouettes: showAllStyles ? allInCategory : trackInCategory,
    hasHiddenStyles,
  };
}

export function getFirstGarmentType(
  category: Category,
  wardrobeTrack: WardrobeTrack,
  showAllStyles: boolean,
): GarmentType {
  const { silhouettes } = getVisibleSilhouettes(
    category,
    wardrobeTrack,
    showAllStyles,
  );
  return silhouettes[0] ?? "jeans";
}

export function getSockDraftCounts(
  garmentType: GarmentType,
): Pick<ItemDraft, "ownedCount" | "targetCount"> {
  // Issue #109: the validator requires counts on sock items, so manual sock
  // adds start at 0 owned of a 1-pair target for the user to adjust.
  return isSockGarmentType(garmentType)
    ? { ownedCount: 0, targetCount: 1 }
    : {};
}

export function createDraft(
  item: WardrobeItem | null,
  activePalette: ColorPalette,
  wardrobeTrack: WardrobeTrack,
  existingItems: readonly WardrobeItem[],
  colorAppetite: ColorAppetite | undefined,
  paletteMood: PaletteMoodTuning | undefined,
  isLegacyNote?:
    | ((
        garmentType: GarmentType,
        note: string,
        track: WardrobeTrack,
        colorName?: string,
      ) => boolean)
    | undefined,
  starterRoutine?: StarterRoutine | undefined,
): ItemDraft {
  if (item !== null) {
    return {
      title: item.title,
      category: item.category,
      garmentType: item.garmentType,
      colorName: item.colorName,
      colorHex: item.colorHex,
      season: item.season,
      status: item.status,
      ...(item.finish !== undefined ? { finish: item.finish } : {}),
      // Issue #228: recorded stand-in provenance rides the edit draft so a
      // save without color edits persists it unchanged.
      ...(item.colorFallbackFrom !== undefined
        ? { colorFallbackFrom: item.colorFallbackFrom }
        : {}),
      notes:
        item.notesEdited !== true &&
        isLegacyNote?.(
          item.garmentType,
          item.notes,
          wardrobeTrack,
          item.colorName,
        )
          ? ""
          : item.notes,
    };
  }

  const defaultCategory = GARMENT_CATEGORIES[0];
  const initialGarmentType = getFirstGarmentType(
    defaultCategory,
    wardrobeTrack,
    false,
  );
  const initialSeason = getDefaultSeasonForGarment(
    initialGarmentType,
    wardrobeTrack,
  );
  const initialFinish = recommendDefaultFinishForGarment({
    garmentType: initialGarmentType,
    existingItems,
    starterRoutine,
    wardrobeTrack,
  });
  const defaultSwatch = recommendNextColorForGarment({
    garmentType: initialGarmentType,
    season: initialSeason,
    activePalette,
    existingItems,
    wardrobeTrack,
    colorAppetite,
    paletteMood,
    finish: initialFinish,
  });

  return {
    // Issue #208: add-mode drafts open pre-filled with the seeder's
    // `<Color> <Suffix>` title; useItemDraft/ItemDetailSheet keep it
    // live-updated until the user types.
    title: buildDefaultItemTitle(
      initialGarmentType,
      defaultSwatch.name,
      wardrobeTrack,
    ),
    category: defaultCategory,
    garmentType: initialGarmentType,
    colorName: defaultSwatch.name,
    colorHex: defaultSwatch.hex,
    season: initialSeason,
    status: "Need",
    notes: "",
    ...(initialFinish !== undefined ? { finish: initialFinish } : {}),
    ...getSockDraftCounts(initialGarmentType),
  };
}

/** Pure inputs to payload construction; the sheet resolves sock counts
 * upstream (live-store counts for an edited sock group, draft counts
 * otherwise) since the same values feed render. */
export interface BuildItemPayloadInput {
  readonly draft: ItemDraft;
  readonly item: WardrobeItem | null;
  readonly sockOwnedCount: number;
  readonly sockTargetCount: number;
  readonly targetTouched: boolean;
  readonly colorTouched: boolean;
  readonly notesTouched: boolean;
}

export type ItemPayloadResult =
  | { readonly ok: true; readonly payload: Omit<WardrobeItem, "id"> }
  | { readonly ok: false; readonly error: ValidationError };

export function buildItemPayload(
  input: BuildItemPayloadInput,
): ItemPayloadResult {
  const { draft, item } = input;
  const isEditMode = item !== null;
  const trimmedTitle = draft.title.trim();
  const trimmedColorName = draft.colorName.trim();

  if (trimmedTitle.length === 0) {
    return {
      ok: false,
      error: { field: "title", message: "Enter a title for this item." },
    };
  }

  if (trimmedColorName.length === 0) {
    return {
      ok: false,
      error: { field: "colorName", message: "Enter a color label." },
    };
  }

  const validDraftFinish =
    draft.finish !== undefined &&
    isValidExplicitFinish(draft.garmentType, draft.finish)
      ? draft.finish
      : undefined;
  const clearingStoredFinish =
    item !== null &&
    item.finish !== undefined &&
    validDraftFinish === undefined;

  const basePayload = {
    title: trimmedTitle,
    category: draft.category,
    garmentType: draft.garmentType,
    colorName: trimmedColorName,
    colorHex: draft.colorHex.toUpperCase(),
    season: draft.season,
    status: draft.status,
    notes: draft.notes,
    // Issue #228: emitted unconditionally — explicit undefined clears
    // recorded provenance through UPDATE_ITEM's {...item, ...restUpdates}
    // merge (the finish/quantity precedent), a defined value persists it.
    colorFallbackFrom: draft.colorFallbackFrom,
    ...(validDraftFinish !== undefined
      ? { finish: validDraftFinish }
      : clearingStoredFinish
        ? { finish: undefined }
        : {}),
    // Issue #207: add-mode color provenance rides in basePayload so a
    // non-sock add with a user-picked color also stamps colorEdited (sock
    // saves keep the identical payload; edit-mode saves keep stamping via
    // UPDATE_ITEM's change comparison). colorTouched is only ever set by
    // explicit user input, so engine-chosen colors stay suggestion-eligible.
    ...(input.colorTouched && !isEditMode ? { colorEdited: true } : {}),
  };

  const isDraftSock = isSockGarmentType(draft.garmentType);
  if (isDraftSock) {
    // Issue #109: sock saves carry pair counts with the status the store
    // derives from them (never "Upgrade"). Draft provenance rides along:
    // a user-touched target/color/notes marks the saved group as
    // user-owned content that routine sync never retargets or trims
    // (edit-mode saves get the same stamps from the UPDATE_ITEM reducer,
    // which compares the patch against the stored item; the add-mode
    // color stamp lives in basePayload since Issue #207).
    // A non-sock→sock CONVERSION with carried notes also stamps: the
    // stored item's notes become sock-group notes the engine never
    // seeded, and the reducer's change-comparison alone would miss them
    // when the user switches silhouette without editing the text.
    const conversionCarriesNotes =
      item !== null &&
      !isSockGarmentType(item.garmentType) &&
      draft.notes.trim() !== "";
    return {
      ok: true,
      payload: {
        ...basePayload,
        // Sock items never carry stand-in provenance (the validator rejects
        // it); the draft-level garment-switch clearing makes this a no-op
        // guard for the non-sock→sock conversion path.
        colorFallbackFrom: undefined,
        status: sockStatusFromCounts(
          input.sockOwnedCount,
          input.sockTargetCount,
        ),
        ownedCount: input.sockOwnedCount,
        targetCount: input.sockTargetCount,
        ...(input.targetTouched ? { targetEdited: true } : {}),
        ...(input.notesTouched || conversionCarriesNotes
          ? { notesEdited: true }
          : {}),
      },
    };
  }

  if (
    item !== null &&
    (item.ownedCount !== undefined ||
      item.targetCount !== undefined ||
      item.targetEdited !== undefined)
  ) {
    // Silhouette switched from a sock group to a plain garment: clear the
    // quantity fields so the saved item honors the non-sock contract. The
    // draft status was reseeded from the live count-derived status at
    // switch time (and tracks later manual selections), so basePayload's
    // draft status is authoritative here.
    return {
      ok: true,
      payload: {
        ...basePayload,
        ownedCount: undefined,
        targetCount: undefined,
        targetEdited: undefined,
      },
    };
  }

  return { ok: true, payload: basePayload };
}
