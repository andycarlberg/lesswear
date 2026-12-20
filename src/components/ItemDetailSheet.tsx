import { Check, ExternalLink, Search } from "lucide-react";
import {
  type FormEvent,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { GarmentIllustration } from "@/components/GarmentIllustration";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { DEFAULT_COLOR_APPETITE } from "@/data/palettes";
import type {
  NewWardrobeItem,
  WardrobeItemPatch,
} from "@/hooks/useWardrobeStore";
import { getCategorySize } from "@/lib/categorySizing";
import { formatGarmentDressTiers } from "@/lib/garmentPurpose";
import {
  getDefaultSeasonForGarment,
  recommendNextColorForGarment,
} from "@/lib/itemDefaults";
import {
  buildItemSearchUrl,
  getSearchEngineLabel,
  shouldShowItemSearch,
} from "@/lib/itemSearch";
import {
  isItemInPalette,
  suggestOffPaletteReplacement,
} from "@/lib/paletteCohesion";
import { planSeedDrift } from "@/lib/seedDrift";
import { updateDefaultItemTitle } from "@/lib/seeding";
import { cn } from "@/lib/utils";
import { getWardrobeTrackLabel } from "@/lib/wardrobeTracks";
import {
  type Category,
  type CategorySizes,
  type ColorAppetite,
  type ColorPalette,
  DEFAULT_SEARCH_ENGINE,
  DEFAULT_WARDROBE_TRACK,
  GARMENT_CATEGORIES,
  GARMENT_CATEGORY_BY_TYPE,
  GARMENT_LABEL_BY_TYPE,
  GARMENT_TRACKS_BY_TYPE,
  GARMENT_TYPES,
  type GarmentType,
  ITEM_STATUSES,
  type ItemStatus,
  type PaletteMoodTuning,
  SEASONS,
  type SearchEngine,
  type Season,
  SOCK_GARMENT_TYPES,
  type StarterRoutine,
  type WardrobeItem,
  type WardrobeTrack,
} from "@/types/wardrobe";

export interface ItemDetailSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  item: WardrobeItem | null;
  activePalette: ColorPalette;
  existingItems?: readonly WardrobeItem[] | undefined;
  colorAppetite?: ColorAppetite | undefined;
  paletteMood?: PaletteMoodTuning | undefined;
  categorySizes?: CategorySizes | undefined;
  wardrobeTrack?: WardrobeTrack | undefined;
  searchEngine?: SearchEngine | undefined;
  /** The active starter routine, enabling the #110 drift suggestion chip. */
  starterRoutine?: StarterRoutine | undefined;
  triagePosition?:
    | {
        readonly current: number;
        readonly total: number;
        readonly hasNext: boolean;
      }
    | undefined;
  onSaveNew: (item: NewWardrobeItem) => void;
  onUpdateItem: (id: string, updates: WardrobeItemPatch) => void;
  onSaveAndNext?:
    | ((id: string, updates: WardrobeItemPatch) => void)
    | undefined;
  onSetStatus: (id: string, status: ItemStatus) => void;
  /**
   * Issue #109: pair-count stepper for sock items (never cycles status).
   * Optional because only sock-bearing hosts dispatch pair changes; the
   * sheet renders sock controls read-only-safe and the calls are guarded.
   */
  onAdjustSockOwned?: ((id: string, delta: number) => void) | undefined;
  /** Issue #109: editable sock target-pairs field (1..99). */
  onSetSockTarget?: ((id: string, targetCount: number) => void) | undefined;
  onDeleteItem: (id: string) => void;
}

interface ItemDraft {
  title: string;
  category: Category;
  garmentType: GarmentType;
  colorName: string;
  colorHex: string;
  season: Season;
  status: ItemStatus;
  notes: string;
  /** Issue #109: pair counts, only populated while drafting a sock item. */
  ownedCount?: number | undefined;
  targetCount?: number | undefined;
}

interface ValidationError {
  field: "title" | "colorName";
  message: string;
}

const GARMENT_TYPES_BY_CATEGORY: Record<Category, readonly GarmentType[]> = {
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

function getVisibleSilhouettes(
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

function getFirstGarmentType(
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

function getSockDraftCounts(
  garmentType: GarmentType,
): Pick<ItemDraft, "ownedCount" | "targetCount"> {
  // Issue #109: the validator requires counts on sock items, so manual sock
  // adds start at 0 owned of a 1-pair target for the user to adjust.
  return SOCK_GARMENT_TYPES.some((type) => type === garmentType)
    ? { ownedCount: 0, targetCount: 1 }
    : {};
}

function createDraft(
  item: WardrobeItem | null,
  activePalette: ColorPalette,
  wardrobeTrack: WardrobeTrack,
  existingItems: readonly WardrobeItem[],
  colorAppetite: ColorAppetite | undefined,
  paletteMood: PaletteMoodTuning | undefined,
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
      notes: item.notes,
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
  const defaultSwatch = recommendNextColorForGarment({
    garmentType: initialGarmentType,
    season: initialSeason,
    activePalette,
    existingItems,
    wardrobeTrack,
    colorAppetite,
    paletteMood,
  });

  return {
    title: "",
    category: defaultCategory,
    garmentType: initialGarmentType,
    colorName: defaultSwatch.name,
    colorHex: defaultSwatch.hex,
    season: initialSeason,
    status: "Need",
    notes: "",
    ...getSockDraftCounts(initialGarmentType),
  };
}

/** Add/edit slide-over sheet for a single wardrobe item with status, silhouette, and swatch controls. */
export function ItemDetailSheet({
  open,
  onOpenChange,
  item,
  activePalette,
  existingItems = [],
  colorAppetite,
  paletteMood,
  categorySizes,
  wardrobeTrack = DEFAULT_WARDROBE_TRACK,
  searchEngine = DEFAULT_SEARCH_ENGINE,
  starterRoutine,
  triagePosition,
  onSaveNew,
  onUpdateItem,
  onSaveAndNext,
  onSetStatus,
  onAdjustSockOwned,
  onSetSockTarget,
  onDeleteItem,
}: ItemDetailSheetProps) {
  const resetKey = open ? (item ? `edit:${item.id}` : "new") : "closed";
  const [prevResetKey, setPrevResetKey] = useState(resetKey);
  const [draft, setDraft] = useState<ItemDraft>(() =>
    createDraft(
      item,
      activePalette,
      wardrobeTrack,
      existingItems,
      colorAppetite,
      paletteMood,
    ),
  );
  const [validationError, setValidationError] =
    useState<ValidationError | null>(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [colorPickerOpen, setColorPickerOpen] = useState(item === null);
  const [showAllStyles, setShowAllStyles] = useState(false);
  const [seasonTouched, setSeasonTouched] = useState(false);
  const [colorTouched, setColorTouched] = useState(false);
  /** Issue #109 review: draft provenance — user-touched target/notes mark
   * the saved sock group as user-owned content that sync never retargets
   * or trims (mirrors SET_SOCK_TARGET's stamping on the live path). */
  const [targetTouched, setTargetTouched] = useState(false);
  const [notesTouched, setNotesTouched] = useState(false);
  /** Raw target-pairs input text; null shows the last valid target. */
  const [targetInputValue, setTargetInputValue] = useState<string | null>(null);
  const titleInputRef = useRef<HTMLInputElement>(null);
  const colorNameInputRef = useRef<HTMLInputElement>(null);
  const pendingTriageFocusRef = useRef(false);

  const currentItemId = item?.id;
  useEffect(() => {
    if (open && currentItemId !== undefined && pendingTriageFocusRef.current) {
      pendingTriageFocusRef.current = false;
      titleInputRef.current?.focus();
    }
  }, [open, currentItemId]);

  if (resetKey !== prevResetKey) {
    setPrevResetKey(resetKey);
    if (open) {
      const nextDraft = createDraft(
        item,
        activePalette,
        wardrobeTrack,
        existingItems,
        colorAppetite,
        paletteMood,
      );
      setDraft(nextDraft);
      setValidationError(null);
      setDeleteDialogOpen(false);
      setColorPickerOpen(item === null);
      setShowAllStyles(false);
      setSeasonTouched(false);
      setColorTouched(false);
      setTargetTouched(false);
      setNotesTouched(false);
      setTargetInputValue(null);
    }
  }

  const fieldIdPrefix = useId();
  const titleId = `${fieldIdPrefix}-title`;
  const categoryId = `${fieldIdPrefix}-category`;
  const seasonId = `${fieldIdPrefix}-season`;
  const colorPickerId = `${fieldIdPrefix}-color-picker`;
  const colorNameId = `${fieldIdPrefix}-color-name`;
  const notesId = `${fieldIdPrefix}-notes`;
  const errorId = `${fieldIdPrefix}-error`;
  const targetId = `${fieldIdPrefix}-target`;

  const isEditMode = item !== null;
  /** Live count/store-derived status of the edited item (null in add mode). */
  const liveItemStatus = item?.status ?? null;
  const { silhouettes: silhouettesInCategory, hasHiddenStyles } =
    getVisibleSilhouettes(
      draft.category,
      wardrobeTrack,
      showAllStyles,
      draft.garmentType,
    );
  const trimmedColorLabel = draft.colorName.trim();
  const savedCategorySize = getCategorySize(categorySizes, draft.category);
  const wearPurposeSummary = formatGarmentDressTiers(
    draft.garmentType,
    wardrobeTrack,
  );
  // Issue #109: sock items never use the status cycle — their Need/Owned
  // status derives from the pair counts. Edit mode reads the live store item
  // (stepper and target dispatches update it immediately); add mode drafts
  // the counts locally.
  const isDraftSock = SOCK_GARMENT_TYPES.some(
    (type) => type === draft.garmentType,
  );
  // Live-store counts apply only while the STORED item is itself a sock; a
  // non-sock item mid-conversion (silhouette switched to a sock, not yet
  // saved) drafts counts locally — the store would reject quantity
  // dispatches against the still-non-sock item, so the steppers must edit
  // the draft until the conversion save lands.
  const liveSockItem =
    item !== null &&
    SOCK_GARMENT_TYPES.some((type) => type === item.garmentType)
      ? item
      : null;
  const sockOwnedCount = liveSockItem
    ? (liveSockItem.ownedCount ?? 0)
    : (draft.ownedCount ?? 0);
  const sockTargetCount = liveSockItem
    ? (liveSockItem.targetCount ?? 1)
    : (draft.targetCount ?? 1);
  const sockStatus: ItemStatus =
    sockOwnedCount >= sockTargetCount ? "Owned" : "Need";
  // The status every status-aware surface should see: for sock drafts it
  // reflects the LIVE pair counts (a stepped-up group reads Owned even
  // while draft.status still holds the sheet-open snapshot).
  const effectiveStatus = isDraftSock ? sockStatus : draft.status;
  const sockLabel =
    draft.title.trim() || GARMENT_LABEL_BY_TYPE[draft.garmentType];
  const isDraftInPalette = isItemInPalette(
    { colorHex: draft.colorHex },
    activePalette,
  );
  const offPaletteSuggestion =
    isEditMode && item !== null && !isDraftInPalette
      ? suggestOffPaletteReplacement(
          {
            id: item.id,
            title: draft.title,
            garmentType: draft.garmentType,
            colorName: draft.colorName,
            colorHex: draft.colorHex,
            // Count-derived for socks: an off-palette group stepped up to
            // its target suggests the closest OKLab swatch (Owned framing),
            // not a curated-need slot (brain.md #20 semantics).
            status: effectiveStatus,
          },
          activePalette,
          existingItems,
          { colorAppetite, tuning: paletteMood, wardrobeTrack },
        )
      : null;
  // Issue #110: in-palette drift suggestion. planSeedDrift regenerates the
  // whole starter capsule, so it is memoized to stay off the keystroke path.
  // The guard mirrors the off-palette chip's edit-mode/item gates, but keeps
  // only in-palette drafts — the two chips are mutually exclusive.
  const driftedItemId = item?.id;
  const driftedItemGarmentType = item?.garmentType;
  // biome-ignore lint/correctness/useExhaustiveDependencies: draft.colorHex is a signal-only dependency — the plan reads the stored wardrobe, not the draft; it keys the chip to draft recolors (#110)
  const driftSuggestion = useMemo(() => {
    if (
      !isEditMode ||
      driftedItemId === undefined ||
      // The plan's rows describe the SAVED item; a draft whose silhouette
      // has been changed (silhouette handlers touch only the draft) must
      // not keep advertising the saved garment's suggestion (#110 review).
      draft.garmentType !== driftedItemGarmentType ||
      !isDraftInPalette ||
      starterRoutine === undefined
    ) {
      return null;
    }
    const plan = planSeedDrift({
      items: existingItems ?? [],
      paletteId: activePalette.id,
      routine: starterRoutine,
      // Mirrors the App-level drift plan's appetite resolution.
      colorAppetite: colorAppetite ?? DEFAULT_COLOR_APPETITE,
      tuning: paletteMood,
      track: wardrobeTrack,
    });
    const row = plan.suggestions.find(
      (candidate) =>
        candidate.item.id === driftedItemId && !candidate.informational,
    );
    if (row === undefined) {
      return null;
    }
    return { toSwatch: row.toSwatch };
  }, [
    driftedItemId,
    driftedItemGarmentType,
    draft.colorHex,
    draft.garmentType,
    isEditMode,
    isDraftInPalette,
    starterRoutine,
    existingItems,
    activePalette.id,
    colorAppetite,
    paletteMood,
    wardrobeTrack,
  ]);
  const showItemSearch = shouldShowItemSearch(isEditMode, effectiveStatus);
  const itemSearchUrl = showItemSearch
    ? buildItemSearchUrl(
        {
          title: draft.title,
          colorName: draft.colorName,
          garmentType: draft.garmentType,
          wardrobeTrack,
        },
        searchEngine,
      )
    : null;
  const suggestedSeason = !isEditMode
    ? getDefaultSeasonForGarment(draft.garmentType, wardrobeTrack)
    : null;
  const effectiveSeason =
    !isEditMode && !seasonTouched && suggestedSeason !== null
      ? suggestedSeason
      : draft.season;
  const suggestedSwatch = !isEditMode
    ? recommendNextColorForGarment({
        garmentType: draft.garmentType,
        season: effectiveSeason,
        activePalette,
        existingItems,
        wardrobeTrack,
        colorAppetite,
        paletteMood,
      })
    : null;

  if (
    open &&
    !isEditMode &&
    ((!seasonTouched &&
      suggestedSeason !== null &&
      draft.season !== suggestedSeason) ||
      (!colorTouched &&
        suggestedSwatch !== null &&
        (draft.colorName !== suggestedSwatch.name ||
          draft.colorHex.toUpperCase() !== suggestedSwatch.hex.toUpperCase())))
  ) {
    setDraft((prev) => ({
      ...prev,
      season:
        !seasonTouched && suggestedSeason !== null
          ? suggestedSeason
          : prev.season,
      colorName:
        !colorTouched && suggestedSwatch !== null
          ? suggestedSwatch.name
          : prev.colorName,
      colorHex:
        !colorTouched && suggestedSwatch !== null
          ? suggestedSwatch.hex
          : prev.colorHex,
    }));
  }

  function applyCreateGarmentDefaults(
    prev: ItemDraft,
    nextCategory: Category,
    nextGarmentType: GarmentType,
  ): ItemDraft {
    if (isEditMode) {
      // Issue #109: leaving a sock silhouette reseeds the draft status from
      // the live item — stepper clicks while the sheet was open may have
      // moved the count-derived status past the stale draft, and the status
      // selector must show what a save will persist. Manual selections made
      // after the switch overwrite it.
      const leavingSock =
        SOCK_GARMENT_TYPES.some((type) => type === prev.garmentType) &&
        !SOCK_GARMENT_TYPES.some((type) => type === nextGarmentType);
      return {
        ...prev,
        category: nextCategory,
        garmentType: nextGarmentType,
        ...(leavingSock && liveItemStatus !== null
          ? { status: liveItemStatus }
          : {}),
      };
    }

    const nextSeason = seasonTouched
      ? prev.season
      : getDefaultSeasonForGarment(nextGarmentType, wardrobeTrack);
    const nextSwatch = colorTouched
      ? null
      : recommendNextColorForGarment({
          garmentType: nextGarmentType,
          season: nextSeason,
          activePalette,
          existingItems,
          wardrobeTrack,
          colorAppetite,
          paletteMood,
        });
    const nextIsSock = SOCK_GARMENT_TYPES.some(
      (type) => type === nextGarmentType,
    );
    const prevIsSock = SOCK_GARMENT_TYPES.some(
      (type) => type === prev.garmentType,
    );

    return {
      ...prev,
      category: nextCategory,
      garmentType: nextGarmentType,
      season: nextSeason,
      ...(nextSwatch !== null
        ? { colorName: nextSwatch.name, colorHex: nextSwatch.hex }
        : {}),
      // Issue #109: sock drafts carry pair counts; non-sock drafts must not.
      ...(nextIsSock
        ? {
            ownedCount: prevIsSock ? (prev.ownedCount ?? 0) : 0,
            targetCount: prevIsSock ? (prev.targetCount ?? 1) : 1,
          }
        : prevIsSock
          ? { ownedCount: undefined, targetCount: undefined }
          : {}),
    };
  }

  function handleStatusSelect(nextStatus: ItemStatus) {
    setDraft((prev) => ({ ...prev, status: nextStatus }));
    if (item !== null) {
      onSetStatus(item.id, nextStatus);
    }
  }

  /** Issue #109: pair stepper — dispatches to the store for a LIVE sock
   * item, drafts locally for add mode and for a mid-conversion non-sock
   * item (the store rejects quantity dispatches on non-sock ids). */
  function handleAdjustSock(delta: number) {
    if (liveSockItem !== null) {
      onAdjustSockOwned?.(liveSockItem.id, delta);
      return;
    }
    // Same ceiling as the store reducer: a lowered target keeps surplus
    // drafted pairs, so decrements remove exactly one pair and only
    // increments below the (raised) ceiling clamp at the target.
    setDraft((prev) => {
      const draftedOwned = prev.ownedCount ?? 0;
      const ceiling = Math.max(prev.targetCount ?? 1, draftedOwned);
      return {
        ...prev,
        ownedCount: Math.min(Math.max(draftedOwned + delta, 0), ceiling),
      };
    });
  }

  function parseTargetInput(raw: string): number | null {
    const trimmed = raw.trim();
    if (!/^\d+$/.test(trimmed)) {
      return null;
    }
    const parsed = Number.parseInt(trimmed, 10);
    return parsed >= 1 && parsed <= 99 ? parsed : null;
  }

  function handleTargetChange(raw: string) {
    setTargetInputValue(raw);
    const parsedTarget = parseTargetInput(raw);
    if (parsedTarget === null) {
      return;
    }
    if (liveSockItem !== null) {
      onSetSockTarget?.(liveSockItem.id, parsedTarget);
      return;
    }
    // Draft path (add mode / mid-conversion): mark the target as
    // user-touched so the saved group carries targetEdited and routine
    // sync treats the number as user-owned.
    setTargetTouched(true);
    setDraft((prev) => ({ ...prev, targetCount: parsedTarget }));
  }

  function handleTargetBlur() {
    setTargetInputValue(null);
  }

  function handleCategoryChange(nextCategory: Category) {
    setDraft((prev) => {
      const belongsToNext =
        GARMENT_CATEGORY_BY_TYPE[prev.garmentType] === nextCategory;
      if (belongsToNext) {
        return {
          ...prev,
          category: nextCategory,
        };
      }
      const nextGarmentType = getFirstGarmentType(
        nextCategory,
        wardrobeTrack,
        showAllStyles,
      );
      return applyCreateGarmentDefaults(prev, nextCategory, nextGarmentType);
    });
  }

  function handleSilhouetteSelect(nextGarmentType: GarmentType) {
    setDraft((prev) =>
      applyCreateGarmentDefaults(prev, prev.category, nextGarmentType),
    );
  }

  function handleSeasonChange(nextSeason: Season) {
    if (!isEditMode) {
      setSeasonTouched(true);
    }
    setDraft((prev) => {
      if (isEditMode || colorTouched) {
        return { ...prev, season: nextSeason };
      }
      const nextSwatch = recommendNextColorForGarment({
        garmentType: prev.garmentType,
        season: nextSeason,
        activePalette,
        existingItems,
        wardrobeTrack,
        colorAppetite,
        paletteMood,
      });
      return {
        ...prev,
        season: nextSeason,
        colorName: nextSwatch.name,
        colorHex: nextSwatch.hex,
      };
    });
  }

  function validateAndBuildPayload(): NewWardrobeItem | null {
    const trimmedTitle = draft.title.trim();
    const trimmedColorName = draft.colorName.trim();

    if (trimmedTitle.length === 0) {
      setValidationError({
        field: "title",
        message: "Enter a title for this item.",
      });
      titleInputRef.current?.focus();
      return null;
    }

    if (trimmedColorName.length === 0) {
      setValidationError({
        field: "colorName",
        message: "Enter a color label.",
      });
      if (colorPickerOpen) {
        colorNameInputRef.current?.focus();
      } else {
        setColorPickerOpen(true);
        queueMicrotask(() => {
          colorNameInputRef.current?.focus();
        });
      }
      return null;
    }

    const basePayload = {
      title: trimmedTitle,
      category: draft.category,
      garmentType: draft.garmentType,
      colorName: trimmedColorName,
      colorHex: draft.colorHex.toUpperCase(),
      season: draft.season,
      status: draft.status,
      notes: draft.notes,
    };

    if (isDraftSock) {
      // Issue #109: sock saves carry pair counts with the status the store
      // derives from them (never "Upgrade"). Draft provenance rides along:
      // a user-touched target/color/notes marks the saved group as
      // user-owned content that routine sync never retargets or trims
      // (edit-mode saves get the same stamps from the UPDATE_ITEM reducer,
      // which compares the patch against the stored item).
      // A non-sock→sock CONVERSION with carried notes also stamps: the
      // stored item's notes become sock-group notes the engine never
      // seeded, and the reducer's change-comparison alone would miss them
      // when the user switches silhouette without editing the text.
      const conversionCarriesNotes =
        item !== null &&
        !SOCK_GARMENT_TYPES.some((type) => type === item.garmentType) &&
        draft.notes.trim() !== "";
      return {
        ...basePayload,
        status: sockStatus,
        ownedCount: sockOwnedCount,
        targetCount: sockTargetCount,
        ...(targetTouched ? { targetEdited: true } : {}),
        ...(colorTouched && !isEditMode ? { colorEdited: true } : {}),
        ...(notesTouched || conversionCarriesNotes
          ? { notesEdited: true }
          : {}),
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
        ...basePayload,
        ownedCount: undefined,
        targetCount: undefined,
        targetEdited: undefined,
      };
    }

    return basePayload;
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const payload = validateAndBuildPayload();
    if (payload === null) {
      return;
    }

    if (item === null) {
      onSaveNew(payload);
    } else {
      onUpdateItem(item.id, payload);
    }
    onOpenChange(false);
  }

  function handleSaveAndNext() {
    if (item === null || onSaveAndNext === undefined) {
      return;
    }

    const payload = validateAndBuildPayload();
    if (payload === null) {
      return;
    }

    pendingTriageFocusRef.current = true;
    onSaveAndNext(item.id, payload);
  }

  function handleConfirmDelete() {
    if (item === null) {
      return;
    }
    onDeleteItem(item.id);
    setDeleteDialogOpen(false);
    onOpenChange(false);
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent>
        <SheetHeader>
          {isEditMode && triagePosition !== undefined ? (
            <p
              aria-live="polite"
              aria-atomic="true"
              className="text-xs font-medium text-ink-muted"
            >
              Color review · {triagePosition.current} of {triagePosition.total}
              <span className="sr-only"> — {draft.title}</span>
            </p>
          ) : null}
          <SheetTitle>{isEditMode ? "Edit Item" : "Add Item"}</SheetTitle>
          <SheetDescription>
            {isEditMode
              ? "Update status, silhouette, color, and notes."
              : "Add a garment to your capsule roadmap."}
          </SheetDescription>
        </SheetHeader>

        <form
          onSubmit={handleSubmit}
          noValidate
          className="flex min-h-0 flex-1 flex-col"
        >
          <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
            {isDraftSock ? (
              <fieldset className="space-y-2.5">
                <legend className="text-xs font-medium tracking-wide text-ink-muted uppercase">
                  Sock pairs
                </legend>
                <div className="flex items-center justify-between gap-2 rounded-lg border border-hairline bg-surface-muted p-1">
                  <button
                    type="button"
                    aria-disabled={sockOwnedCount <= 0}
                    aria-label={`Remove a pair of ${sockLabel}`}
                    onClick={() => {
                      // aria-disabled keeps the button focusable at the
                      // limit, so the handler guards the bound.
                      if (sockOwnedCount <= 0) {
                        return;
                      }
                      handleAdjustSock(-1);
                    }}
                    className="inline-flex min-h-11 min-w-11 flex-1 items-center justify-center rounded-md text-base font-medium text-ink transition-colors enabled:hover:bg-surface aria-disabled:cursor-not-allowed aria-disabled:opacity-45"
                  >
                    −
                  </button>
                  {/* Live region: stepper clicks change the count without
                      moving focus, so the result announces politely. */}
                  <span
                    role="status"
                    aria-live="polite"
                    className="min-w-16 text-center text-xs font-medium text-ink"
                  >
                    {sockOwnedCount} of {sockTargetCount} pairs
                    <span className="sr-only">
                      {` — ${sockLabel}: ${sockOwnedCount} of ${sockTargetCount} pairs owned`}
                    </span>
                  </span>
                  <button
                    type="button"
                    aria-disabled={sockOwnedCount >= sockTargetCount}
                    aria-label={`Add a pair of ${sockLabel}`}
                    onClick={() => {
                      if (sockOwnedCount >= sockTargetCount) {
                        return;
                      }
                      handleAdjustSock(1);
                    }}
                    className="inline-flex min-h-11 min-w-11 flex-1 items-center justify-center rounded-md text-base font-medium text-ink transition-colors enabled:hover:bg-surface aria-disabled:cursor-not-allowed aria-disabled:opacity-45"
                  >
                    +
                  </button>
                </div>
                <div className="space-y-1">
                  <label
                    htmlFor={targetId}
                    className="block text-xs text-ink-muted"
                  >
                    Target pairs
                  </label>
                  <input
                    id={targetId}
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    min={1}
                    max={99}
                    value={targetInputValue ?? String(sockTargetCount)}
                    onChange={(event) => handleTargetChange(event.target.value)}
                    onBlur={handleTargetBlur}
                    className="min-h-11 w-full rounded-md border border-border-control bg-canvas px-3 py-2 text-sm text-ink"
                  />
                </div>
              </fieldset>
            ) : (
              <fieldset>
                <legend className="sr-only">Item status</legend>
                <div className="grid grid-cols-3 gap-1 rounded-lg border border-hairline bg-surface-muted p-1">
                  {ITEM_STATUSES.map((status) => {
                    const isSelected = draft.status === status;
                    return (
                      <button
                        key={status}
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => handleStatusSelect(status)}
                        className={cn(
                          "min-h-11 rounded-md px-3 text-sm font-medium transition-colors",
                          isSelected
                            ? "bg-ink text-surface"
                            : "text-ink-muted hover:text-ink",
                        )}
                      >
                        {status}
                      </button>
                    );
                  })}
                </div>
              </fieldset>
            )}

            <div
              className={cn(
                "relative flex flex-col items-center rounded-xl border bg-canvas px-4 py-5",
                effectiveStatus === "Need"
                  ? "border-dashed border-ink/25"
                  : "border-hairline",
              )}
            >
              {isDraftSock ? (
                <span className="absolute top-2.5 right-2.5 rounded-full border border-hairline bg-surface px-2 py-0.5 text-2xs leading-none font-medium text-ink-muted">
                  {sockOwnedCount} / {sockTargetCount} pairs
                </span>
              ) : draft.status === "Upgrade" ? (
                <span className="absolute top-2.5 right-2.5 rounded-full border border-hairline bg-surface px-2 py-0.5 text-2xs leading-none font-medium text-ink">
                  Upgrade
                </span>
              ) : draft.status === "Need" ? (
                <span className="absolute top-2.5 right-2.5 rounded-full border border-hairline bg-surface px-2 py-0.5 text-2xs leading-none font-medium text-ink-muted">
                  Need
                </span>
              ) : null}
              <div className="h-28 w-28">
                <GarmentIllustration
                  garmentType={draft.garmentType}
                  fillHex={draft.colorHex}
                  title={
                    draft.title.trim() ||
                    GARMENT_LABEL_BY_TYPE[draft.garmentType]
                  }
                />
              </div>
              <p className="mt-2 text-xs text-ink-muted">
                {GARMENT_LABEL_BY_TYPE[draft.garmentType]}
                {trimmedColorLabel ? ` · ${trimmedColorLabel}` : ""}
              </p>
              {savedCategorySize !== null ? (
                <p className="mt-1 text-center text-xs text-ink-muted">
                  <span>{draft.category} size: </span>
                  <span className="font-medium text-ink">
                    {savedCategorySize}
                  </span>
                </p>
              ) : null}
              <p className="mt-1 text-center text-xs text-ink-muted">
                <span>Wear for: </span>
                <span className="font-medium text-ink">
                  {wearPurposeSummary}
                </span>
              </p>
              {itemSearchUrl !== null ? (
                <a
                  href={itemSearchUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-3.5 inline-flex min-h-11 items-center gap-2 rounded-lg border border-border-control bg-surface px-4 text-sm font-medium text-ink shadow-xs transition-colors hover:bg-surface-muted"
                >
                  <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Search on {getSearchEngineLabel(searchEngine)}</span>
                  <ExternalLink
                    className="h-3.5 w-3.5 shrink-0 text-ink-muted"
                    aria-hidden="true"
                  />
                  <span className="sr-only"> (opens in new tab)</span>
                </a>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor={titleId}
                className="block text-xs font-medium tracking-wide text-ink-muted uppercase"
              >
                Title
              </label>
              <input
                ref={titleInputRef}
                id={titleId}
                type="text"
                value={draft.title}
                onChange={(event) => {
                  setDraft((prev) => ({ ...prev, title: event.target.value }));
                  setValidationError(null);
                }}
                aria-invalid={
                  validationError?.field === "title" ? true : undefined
                }
                aria-describedby={
                  validationError?.field === "title" ? errorId : undefined
                }
                placeholder={`e.g. ${GARMENT_LABEL_BY_TYPE[draft.garmentType]}`}
                className="min-h-11 w-full rounded-md border border-border-control bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-muted"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor={categoryId}
                className="block text-xs font-medium tracking-wide text-ink-muted uppercase"
              >
                Category
              </label>
              <select
                id={categoryId}
                value={draft.category}
                onChange={(event) =>
                  handleCategoryChange(event.target.value as Category)
                }
                className="min-h-11 w-full rounded-md border border-border-control bg-surface px-3 py-2 text-sm text-ink"
              >
                {GARMENT_CATEGORIES.map((category) => (
                  <option key={category} value={category}>
                    {category}
                  </option>
                ))}
              </select>
            </div>

            <fieldset className="space-y-2">
              <legend className="text-xs font-medium tracking-wide text-ink-muted uppercase">
                Silhouette
              </legend>
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                {silhouettesInCategory.map((garmentType) => {
                  const isSelected = draft.garmentType === garmentType;
                  return (
                    <button
                      key={garmentType}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => handleSilhouetteSelect(garmentType)}
                      className={cn(
                        "flex min-h-11 flex-col items-center justify-center gap-1 rounded-lg border px-2 py-2 text-center transition-colors",
                        isSelected
                          ? "border-ink bg-surface ring-1 ring-ink"
                          : "border-hairline bg-canvas hover:bg-surface",
                      )}
                    >
                      <div aria-hidden="true" className="h-10 w-10">
                        <GarmentIllustration
                          garmentType={garmentType}
                          fillHex={draft.colorHex}
                          title={GARMENT_LABEL_BY_TYPE[garmentType]}
                        />
                      </div>
                      <span className="text-2xs leading-tight text-ink">
                        {GARMENT_LABEL_BY_TYPE[garmentType]}
                      </span>
                    </button>
                  );
                })}
              </div>
              {hasHiddenStyles ? (
                <button
                  type="button"
                  aria-pressed={showAllStyles}
                  onClick={() => setShowAllStyles((prev) => !prev)}
                  className="inline-flex min-h-11 items-center justify-center rounded-md border border-hairline bg-surface px-3.5 text-xs font-medium text-ink transition-colors hover:bg-surface-muted"
                >
                  {showAllStyles
                    ? `Show ${getWardrobeTrackLabel(wardrobeTrack)} styles`
                    : "Show all styles"}
                </button>
              ) : null}
            </fieldset>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor={seasonId}
                  className="block text-xs font-medium tracking-wide text-ink-muted uppercase"
                >
                  Season
                </label>
                {!isEditMode ? (
                  <span className="text-2xs font-medium text-ink-muted">
                    {seasonTouched
                      ? "Manual"
                      : `Suggested for ${GARMENT_LABEL_BY_TYPE[draft.garmentType]}`}
                  </span>
                ) : null}
              </div>
              <select
                id={seasonId}
                value={draft.season}
                onChange={(event) =>
                  handleSeasonChange(event.target.value as Season)
                }
                className="min-h-11 w-full rounded-md border border-border-control bg-surface px-3 py-2 text-sm text-ink"
              >
                {SEASONS.map((season) => (
                  <option key={season} value={season}>
                    {suggestedSeason === season
                      ? `${season} (Suggested)`
                      : season}
                  </option>
                ))}
              </select>
            </div>

            <fieldset className="space-y-3">
              <legend className="text-xs font-medium tracking-wide text-ink-muted uppercase">
                Color
              </legend>

              <div className="flex items-center justify-between gap-3 rounded-lg border border-hairline bg-canvas p-2.5">
                <div className="flex min-w-0 items-center gap-3">
                  <span
                    aria-hidden="true"
                    className="h-11 w-16 shrink-0 rounded-md border border-ink/15"
                    style={{ backgroundColor: draft.colorHex }}
                  />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-ink">
                      {trimmedColorLabel || "Selected color"}
                    </p>
                    <p className="truncate text-xs text-ink-muted">
                      {isEditMode
                        ? isDraftInPalette
                          ? activePalette.name
                          : `Outside ${activePalette.name}`
                        : colorTouched
                          ? `${activePalette.name} · Manual`
                          : `Suggested for ${GARMENT_LABEL_BY_TYPE[draft.garmentType]}`}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  aria-expanded={colorPickerOpen}
                  aria-controls={colorPickerId}
                  onClick={() => setColorPickerOpen((prev) => !prev)}
                  className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-md border border-hairline bg-surface px-3.5 text-xs font-medium text-ink transition-colors hover:bg-surface-muted"
                >
                  {colorPickerOpen ? "Done" : "Change"}
                </button>
              </div>

              {isEditMode &&
              !isDraftInPalette &&
              offPaletteSuggestion !== null ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-hairline bg-surface px-3 py-2">
                  <div className="flex min-w-0 items-center gap-2 text-xs text-ink-muted">
                    <span
                      aria-hidden="true"
                      className="h-4 w-4 shrink-0 rounded-full border border-ink/15"
                      style={{
                        backgroundColor: offPaletteSuggestion.swatch.hex,
                      }}
                    />
                    <span className="truncate">
                      {offPaletteSuggestion.reason === "curated-need"
                        ? `Suggested in ${activePalette.name}:`
                        : `Closest in ${activePalette.name}:`}{" "}
                      <span className="font-medium text-ink">
                        {offPaletteSuggestion.swatch.name}
                      </span>
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setDraft((prev) => ({
                        ...prev,
                        colorHex: offPaletteSuggestion.swatch.hex,
                        colorName: offPaletteSuggestion.swatch.name,
                        ...(offPaletteSuggestion.nextTitle !== undefined
                          ? { title: offPaletteSuggestion.nextTitle }
                          : {}),
                      }));
                      setValidationError(null);
                      setColorPickerOpen(false);
                    }}
                    className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-md border border-hairline bg-canvas px-3 text-xs font-medium text-ink transition-colors hover:bg-surface-muted"
                  >
                    Use {offPaletteSuggestion.swatch.name}
                  </button>
                </div>
              ) : null}

              {driftSuggestion !== null ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-hairline bg-surface px-3 py-2">
                  <div className="flex min-w-0 items-center gap-2 text-xs text-ink-muted">
                    <span
                      aria-hidden="true"
                      className="h-4 w-4 shrink-0 rounded-full border border-ink/15"
                      style={{ backgroundColor: driftSuggestion.toSwatch.hex }}
                    />
                    <span className="truncate">
                      Current capsule suggests:{" "}
                      <span className="font-medium text-ink">
                        {driftSuggestion.toSwatch.name}
                      </span>
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setDraft((prev) => {
                        // Recompute the default-title conversion from the
                        // CURRENT draft (the plan's nextTitle describes the
                        // saved item): a custom title the user typed before
                        // applying the suggestion stays untouched, while an
                        // unchanged default title converts (#110 review).
                        const nextTitle = updateDefaultItemTitle(
                          prev.title,
                          prev.colorName,
                          driftSuggestion.toSwatch.name,
                          prev.garmentType,
                          wardrobeTrack,
                        );
                        return {
                          ...prev,
                          colorHex: driftSuggestion.toSwatch.hex,
                          colorName: driftSuggestion.toSwatch.name,
                          ...(nextTitle !== undefined
                            ? { title: nextTitle }
                            : {}),
                        };
                      });
                      setValidationError(null);
                      setColorPickerOpen(false);
                    }}
                    className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-md border border-hairline bg-canvas px-3 text-xs font-medium text-ink transition-colors hover:bg-surface-muted"
                  >
                    Use {driftSuggestion.toSwatch.name}
                  </button>
                </div>
              ) : null}

              {colorPickerOpen ? (
                <div
                  id={colorPickerId}
                  className="space-y-3 rounded-lg border border-hairline bg-surface p-3"
                >
                  <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                    {activePalette.swatches.map((swatch) => {
                      const isSelected =
                        draft.colorHex.toUpperCase() ===
                          swatch.hex.toUpperCase() &&
                        draft.colorName.trim() === swatch.name;
                      const isSuggested =
                        suggestedSwatch !== null &&
                        swatch.name === suggestedSwatch.name &&
                        swatch.hex.toUpperCase() ===
                          suggestedSwatch.hex.toUpperCase();
                      return (
                        <button
                          key={`${swatch.name}-${swatch.hex}`}
                          type="button"
                          aria-pressed={isSelected}
                          onClick={() => {
                            if (!isEditMode) {
                              setColorTouched(true);
                            }
                            setDraft((prev) => ({
                              ...prev,
                              colorHex: swatch.hex,
                              colorName: swatch.name,
                            }));
                            setValidationError(null);
                            if (item !== null) {
                              setColorPickerOpen(false);
                            }
                          }}
                          className={cn(
                            "flex min-h-11 flex-col items-start gap-1.5 rounded-lg border p-2 text-left transition-colors",
                            isSelected
                              ? "border-ink bg-surface font-medium text-ink ring-1 ring-ink"
                              : "border-hairline bg-canvas text-ink hover:bg-surface",
                          )}
                        >
                          <span
                            aria-hidden="true"
                            className="relative block h-10 w-full rounded-md border border-ink/15"
                            style={{ backgroundColor: swatch.hex }}
                          >
                            {isSelected ? (
                              <span className="absolute top-1.5 right-1.5 inline-flex h-5 w-5 items-center justify-center rounded-full bg-surface text-ink shadow-xs ring-1 ring-ink/15">
                                <Check className="h-3 w-3" aria-hidden="true" />
                              </span>
                            ) : null}
                          </span>
                          <span className="text-xs leading-tight text-ink">
                            {swatch.name}
                          </span>
                          {isSuggested ? (
                            <span className="text-2xs leading-none font-medium text-ink-muted">
                              Suggested
                            </span>
                          ) : null}
                        </button>
                      );
                    })}
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor={colorNameId}
                      className="block text-xs text-ink-muted"
                    >
                      Color label
                    </label>
                    <input
                      ref={colorNameInputRef}
                      id={colorNameId}
                      type="text"
                      value={draft.colorName}
                      onChange={(event) => {
                        if (!isEditMode) {
                          setColorTouched(true);
                        }
                        setDraft((prev) => ({
                          ...prev,
                          colorName: event.target.value,
                        }));
                        setValidationError(null);
                      }}
                      aria-invalid={
                        validationError?.field === "colorName"
                          ? true
                          : undefined
                      }
                      aria-describedby={
                        validationError?.field === "colorName"
                          ? errorId
                          : undefined
                      }
                      placeholder="e.g. Washed Olive"
                      className="min-h-11 w-full rounded-md border border-border-control bg-canvas px-3 py-2 text-sm text-ink placeholder:text-ink-muted"
                    />
                  </div>
                </div>
              ) : null}
            </fieldset>

            <div className="space-y-1.5">
              <label
                htmlFor={notesId}
                className="block text-xs font-medium tracking-wide text-ink-muted uppercase"
              >
                Notes
              </label>
              <textarea
                id={notesId}
                rows={3}
                value={draft.notes}
                onChange={(event) => {
                  // Issue #109 review: user-typed notes mark the saved sock
                  // group as user content (notesEdited). In add mode ANY
                  // typing counts — the notes may precede the silhouette
                  // switch to a sock (typing on the default non-sock
                  // silhouette, then converting). Edit-mode saves get the
                  // same stamp from the UPDATE_ITEM reducer on any notes
                  // change, plus the payload's conversion case below for
                  // carried notes on a non-sock→sock switch.
                  if (!isEditMode) {
                    setNotesTouched(true);
                  }
                  setDraft((prev) => ({
                    ...prev,
                    notes: event.target.value,
                  }));
                }}
                placeholder="Fit, fabric, brand, or replacement notes…"
                className="w-full rounded-md border border-border-control bg-surface px-3 py-2.5 text-sm leading-relaxed text-ink placeholder:text-ink-muted"
              />
            </div>

            {validationError !== null ? (
              <p id={errorId} role="alert" className="text-sm text-danger">
                {validationError.message}
              </p>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-hairline bg-surface px-5 pt-4 pb-safe-4 sm:pb-4">
            {isEditMode ? (
              <button
                type="button"
                onClick={() => setDeleteDialogOpen(true)}
                className="inline-flex min-h-11 items-center justify-center rounded-md border border-hairline px-4 py-2 text-sm font-medium text-danger transition-colors hover:bg-surface-muted"
              >
                Delete
              </button>
            ) : (
              <span />
            )}

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onOpenChange(false)}
                className="inline-flex min-h-11 items-center justify-center rounded-md border border-hairline bg-surface px-4 py-2 text-sm font-medium text-ink transition-colors hover:bg-surface-muted"
              >
                Cancel
              </button>
              {isEditMode && triagePosition?.hasNext && onSaveAndNext ? (
                <>
                  <button
                    type="submit"
                    className="inline-flex min-h-11 items-center justify-center rounded-md border border-hairline bg-surface px-4 py-2 text-sm font-medium text-ink transition-colors hover:bg-surface-muted"
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveAndNext}
                    className="inline-flex min-h-11 items-center justify-center rounded-md bg-ink px-5 py-2 text-sm font-medium text-surface transition-opacity hover:opacity-90"
                  >
                    Save &amp; next
                  </button>
                </>
              ) : (
                <button
                  type="submit"
                  className="inline-flex min-h-11 items-center justify-center rounded-md bg-ink px-5 py-2 text-sm font-medium text-surface transition-opacity hover:opacity-90"
                >
                  {isEditMode ? "Save changes" : "Add item"}
                </button>
              )}
            </div>
          </div>
        </form>

        {item !== null ? (
          <AlertDialog
            open={deleteDialogOpen}
            onOpenChange={setDeleteDialogOpen}
          >
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Delete “{item.title}”?</AlertDialogTitle>
                <AlertDialogDescription>
                  This removes the item from your wardrobe roadmap. This action
                  cannot be undone.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction
                  onClick={handleConfirmDelete}
                  className="bg-danger text-surface"
                >
                  Delete item
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}
