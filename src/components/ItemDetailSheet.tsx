import { Check, Copy, ExternalLink, Search } from "lucide-react";
import {
  type FormEvent,
  type ReactNode,
  useEffect,
  useId,
  useMemo,
  useRef,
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
import { PairStepper } from "@/components/ui/pair-stepper";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { DEFAULT_COLOR_APPETITE } from "@/data/palettes";
import { useEphemeralFeedback } from "@/hooks/useEphemeralFeedback";
import { useItemDraft } from "@/hooks/useItemDraft";
import type {
  NewWardrobeItem,
  WardrobeItemPatch,
} from "@/hooks/useWardrobeStore";
import { getCategorySize } from "@/lib/categorySizing";
import { normalizeHex } from "@/lib/color";
import {
  type ColorBoundaryGarmentContext,
  resolveColorAcceptableRange,
  resolveColorBoundarySwatches,
} from "@/lib/colorBoundaries";
import { formatGarmentDressTiers } from "@/lib/garmentPurpose";
import {
  getDefaultSeasonForGarment,
  recommendDefaultFinishForGarment,
  recommendNextColorForGarment,
} from "@/lib/itemDefaults";
import {
  buildItemPayload,
  getFirstGarmentType,
  getVisibleSilhouettes,
  type ItemDraft,
} from "@/lib/itemPayload";
import {
  buildItemSearchUrl,
  getSearchEngineLabel,
  shouldShowItemSearch,
} from "@/lib/itemSearch";
import {
  isInPaletteOrReduced,
  suggestOffPaletteReplacement,
} from "@/lib/paletteCohesion";
import { planSeedDrift, type SeedDriftPlan } from "@/lib/seedDrift";
import {
  buildDefaultItemTitle,
  CATALOG_SWATCH_BY_ID,
  CATALOG_SWATCH_ID_BY_HEX,
  type CommonToCanonicalFallback,
  evaluateRetailAvailability,
  getGarmentFinishLabel,
  getMultiFinishOptionsForGarment,
  type PickerSwatchTierEntry,
  resolveCommonToCanonicalFallback,
  resolveEffectiveGarmentFinish,
  resolvePickerColorTiers,
  updateDefaultItemTitle,
} from "@/lib/seeding";
import { buildItemShoppingContextMarkdown } from "@/lib/shoppingContext";
import {
  COLOR_BOUNDARY_TOLERANCE_NOTE,
  resolveColorRackCue,
  resolveGarmentGuide,
  resolveRetailReductionNote,
} from "@/lib/shoppingGuide";
import {
  clampSockOwned,
  SOCK_TARGET_COUNT_MAX,
  SOCK_TARGET_COUNT_MIN,
} from "@/lib/sockContract";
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
  type GarmentType,
  ITEM_STATUSES,
  type ItemStatus,
  type MaterialFinish,
  type PaletteMoodTuning,
  type ReferenceProfile,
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
  /**
   * The profile's STORED starter routine, threaded raw so the brief's
   * Climate/Wear Mix lines match the list export for routine-less
   * profiles; the defaulted `starterRoutine` prop above stays chip-only.
   */
  storedStarterRoutine?: StarterRoutine | undefined;
  /** Profile portability fields the Copy Shopping Brief consumes; optional so isolated renders omit them. */
  sizingNotes?: string | undefined;
  customRules?: string | undefined;
  /**
   * App-computed drift plan (issue #160): when present, the drift chip
   * resolves its row from this plan instead of re-running planSeedDrift.
   * Absent (add-mode launches, isolated renders), the sheet keeps its local
   * self-computation.
   */
  seedDriftPlan?: SeedDriftPlan | undefined;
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
  storedStarterRoutine,
  sizingNotes,
  customRules,
  seedDriftPlan,
  triagePosition,
  onSaveNew,
  onUpdateItem,
  onSaveAndNext,
  onSetStatus,
  onAdjustSockOwned,
  onSetSockTarget,
  onDeleteItem,
}: ItemDetailSheetProps) {
  // Issue #142: draft lifecycle (draft, reset key, touched flags, and the
  // reset sweep) lives in useItemDraft; handler-applied smart defaults
  // (#133) stay in this component's selection handlers.
  const {
    draft,
    setDraft,
    validationError,
    setValidationError,
    deleteDialogOpen,
    setDeleteDialogOpen,
    colorPickerOpen,
    setColorPickerOpen,
    moreColorsOpen,
    setMoreColorsOpen,
    showAllStyles,
    setShowAllStyles,
    seasonTouched,
    setSeasonTouched,
    finishTouched,
    setFinishTouched,
    colorTouched,
    setColorTouched,
    titleTouched,
    setTitleTouched,
    targetTouched,
    setTargetTouched,
    notesTouched,
    setNotesTouched,
    targetInputValue,
    setTargetInputValue,
  } = useItemDraft({
    open,
    item,
    activePalette,
    wardrobeTrack,
    existingItems,
    colorAppetite,
    paletteMood,
    starterRoutine,
  });
  const {
    feedback: briefCopyFeedback,
    reportSuccess: reportBriefCopySuccess,
    reportError: reportBriefCopyError,
    clear: clearBriefCopyFeedback,
  } = useEphemeralFeedback();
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

  // Issue #187: the sheet body stays mounted across closes and triage
  // "Save & next" swaps, so each open/item change starts a new brief
  // session: stale "Copied"/error state drops (errors have no auto-clear)
  // and any in-flight clipboard write is invalidated so its completion
  // cannot report into the next session. The hook still cancels its own
  // revert timer on unmount.
  const briefSessionEpochRef = useRef(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: open/currentItemId are session-boundary triggers, not reads — the epoch must bump exactly when the sheet closes or triage swaps items (#187)
  useEffect(() => {
    briefSessionEpochRef.current += 1;
    clearBriefCopyFeedback();
  }, [open, currentItemId, clearBriefCopyFeedback]);

  const fieldIdPrefix = useId();
  const titleId = `${fieldIdPrefix}-title`;
  const categoryId = `${fieldIdPrefix}-category`;
  const seasonId = `${fieldIdPrefix}-season`;
  const colorPickerId = `${fieldIdPrefix}-color-picker`;
  const moreColorsId = `${fieldIdPrefix}-more-colors`;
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
  const finishOptions = getMultiFinishOptionsForGarment(draft.garmentType);
  const isMultiFinish = finishOptions.length > 1;
  const displayFinish = isMultiFinish
    ? resolveEffectiveGarmentFinish(
        draft.garmentType,
        draft.colorName,
        draft.finish,
      )
    : undefined;
  const wearPurposeSummary = formatGarmentDressTiers(
    draft.garmentType,
    wardrobeTrack,
    displayFinish,
  );
  const colorRackCue = resolveColorRackCue(
    draft.colorHex,
    draft.colorName,
    draft.garmentType,
    wardrobeTrack,
    undefined,
    draft.finish,
  );
  const garmentGuide = resolveGarmentGuide(
    draft.garmentType,
    draft.colorName,
    wardrobeTrack,
    draft.finish,
  );
  const reductionNote = resolveRetailReductionNote(
    draft.colorHex,
    draft.colorName,
    draft.garmentType,
    wardrobeTrack,
    activePalette,
    draft.finish,
    // Issue #228: recorded common→canonical provenance validates on read, so
    // a just-tapped swap reads "Retail stand-in for {source}" immediately.
    { colorFallbackFrom: draft.colorFallbackFrom },
  );
  const draftCatalogSwatchId = CATALOG_SWATCH_ID_BY_HEX.get(
    normalizeHex(draft.colorHex),
  );
  const draftCatalogSwatch =
    draftCatalogSwatchId !== undefined
      ? CATALOG_SWATCH_BY_ID.get(draftCatalogSwatchId)
      : undefined;
  const colorBoundaryGarmentContext: ColorBoundaryGarmentContext = {
    garmentType: draft.garmentType,
    track: wardrobeTrack,
    ...(draft.finish !== undefined ? { finish: draft.finish } : {}),
  };
  const colorBoundaryChips = resolveColorBoundarySwatches(
    draft.colorHex,
    activePalette,
    draftCatalogSwatch,
    colorBoundaryGarmentContext,
  );
  const colorAcceptableRange =
    colorBoundaryChips.length > 0
      ? resolveColorAcceptableRange(
          draft.colorHex,
          activePalette,
          colorBoundaryChips,
          colorBoundaryGarmentContext,
        )
      : null;
  const cautionBoundaryChips = colorBoundaryChips.filter(
    (chip) => chip.severity === "caution",
  );
  const avoidBoundaryChips = colorBoundaryChips.filter(
    (chip) => chip.severity === "avoid",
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
  const isDraftInPalette = isInPaletteOrReduced(
    {
      colorHex: draft.colorHex,
      garmentType: draft.garmentType,
      colorFallbackFrom: draft.colorFallbackFrom,
    },
    activePalette,
    wardrobeTrack,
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
            colorFallbackFrom: draft.colorFallbackFrom,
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
  // Issue #110: in-palette drift suggestion. The App shell passes the plan
  // it computes once per state change (issue #160); the local planSeedDrift
  // run stays only as the fallback for launches without one. The guard
  // mirrors the off-palette chip's edit-mode/item gates, but keeps only
  // in-palette drafts — the two chips are mutually exclusive.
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
    const plan =
      seedDriftPlan ??
      planSeedDrift({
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
    seedDriftPlan,
    existingItems,
    activePalette.id,
    colorAppetite,
    paletteMood,
    wardrobeTrack,
  ]);
  // Issue #228: common→canonical stand-in chip. Resolution is hex-based and
  // sibling-aware; the single-chip rule (off-palette > drift > this) is
  // enforced at render so the advisory slot never stacks two suggestions.
  const commonToCanonicalSuggestion = useMemo(() => {
    if (!isEditMode || isDraftSock || effectiveStatus === "Owned") {
      return null;
    }
    return resolveCommonToCanonicalFallback({
      garmentType: draft.garmentType,
      track: wardrobeTrack,
      palette: activePalette,
      colorHex: draft.colorHex,
      colorName: draft.colorName,
      siblingHexes: existingItems
        .filter(
          (candidate) =>
            candidate.garmentType === draft.garmentType &&
            candidate.id !== driftedItemId,
        )
        .map((candidate) => candidate.colorHex),
    });
  }, [
    isEditMode,
    isDraftSock,
    effectiveStatus,
    driftedItemId,
    draft.garmentType,
    draft.colorHex,
    draft.colorName,
    activePalette,
    wardrobeTrack,
    existingItems,
  ]);
  const showCommonToCanonicalChip =
    commonToCanonicalSuggestion !== null &&
    offPaletteSuggestion === null &&
    driftSuggestion === null;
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
  const suggestedFinish =
    !isEditMode && isMultiFinish
      ? recommendDefaultFinishForGarment({
          garmentType: draft.garmentType,
          existingItems,
          starterRoutine,
          wardrobeTrack,
        })
      : undefined;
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
        finish: draft.finish,
      })
    : null;

  // Issue #228: three-tier picker replaces the flat material+palette grid —
  // tier1 orders the palette canonically for this garment, tier2 carries the
  // reduced retail stand-ins (and garment materials such as watch metals),
  // tier3 holds every remaining catalog swatch behind a disclosure.
  const colorTiers = useMemo(
    () =>
      resolvePickerColorTiers(draft.garmentType, wardrobeTrack, activePalette),
    [draft.garmentType, wardrobeTrack, activePalette],
  );
  // Tier 2 renders every garment-derived stand-in in both modes: filtering it
  // to the add-mode recommendation would orphan the other reductions (their
  // names are reserved from tier 3, so "More colors" cannot recover them).
  // 'Easier to find' tier-1 annotations only carry information while the
  // current color is a common-tier swatch — a canonical pick already IS the
  // easy-to-find option.
  const isDraftColorCommonTier =
    draftCatalogSwatch !== undefined &&
    evaluateRetailAvailability(
      draft.garmentType,
      draftCatalogSwatch.name,
      wardrobeTrack,
    ) === "common";

  function isSuggestedTierEntry(entry: PickerSwatchTierEntry): boolean {
    return (
      suggestedSwatch !== null &&
      entry.swatch.name === suggestedSwatch.name &&
      entry.swatch.hex.toUpperCase() === suggestedSwatch.hex.toUpperCase()
    );
  }

  /** Single annotation slot per tile: Suggested > stand-in source > Easier to find. */
  function resolveTileAnnotation(
    entry: PickerSwatchTierEntry,
    section: "palette" | "standIns",
  ): string | null {
    if (isSuggestedTierEntry(entry)) {
      return "Suggested";
    }
    if (section === "standIns" && entry.standInForName !== undefined) {
      return `For ${entry.standInForName}`;
    }
    if (
      section === "palette" &&
      isDraftColorCommonTier &&
      entry.retailTier === "canonical"
    ) {
      return "Easier to find";
    }
    return null;
  }

  /** Issue #228: tier tile renderer — the tier-1/2/3 sections share the
   * original flat-picker tile anatomy and its pick handler. */
  function renderSwatchTier(
    entries: readonly PickerSwatchTierEntry[],
    section: "palette" | "standIns" | "outsidePalette",
  ): ReactNode {
    return (
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
        {entries.map((entry) => {
          const isSelected =
            draft.colorHex.toUpperCase() === entry.swatch.hex.toUpperCase() &&
            draft.colorName.trim() === entry.swatch.name;
          const annotation =
            section === "outsidePalette"
              ? null
              : resolveTileAnnotation(entry, section);
          // Retail microcopy stays visual-only for the accessible NAME (the
          // pinned tile-name queries in unowned suites anticipate exact
          // swatch names), but rides the tile's aria-describedby so screen
          // readers still receive the guidance. The Suggested state already
          // carries its annotation in the name.
          const descriptionId =
            annotation !== null && annotation !== "Suggested"
              ? `picker-annotation-${section}-${entry.swatchId}`
              : undefined;
          return (
            <button
              key={`${entry.swatch.name}-${entry.swatch.hex}`}
              type="button"
              aria-pressed={isSelected}
              aria-describedby={descriptionId}
              onClick={() => handlePickerSwatchPick(entry.swatch)}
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
                style={{ backgroundColor: entry.swatch.hex }}
              >
                {isSelected ? (
                  <span className="absolute top-1.5 right-1.5 inline-flex h-5 w-5 items-center justify-center rounded-full bg-surface text-ink shadow-xs ring-1 ring-ink/15">
                    <Check className="h-3 w-3" aria-hidden="true" />
                  </span>
                ) : null}
              </span>
              <span className="text-xs leading-tight text-ink">
                {entry.swatch.name}
              </span>
              {annotation !== null ? (
                <span
                  id={
                    annotation === "Suggested"
                      ? undefined
                      : `picker-annotation-${section}-${entry.swatchId}`
                  }
                  aria-hidden={annotation === "Suggested" ? undefined : true}
                  className="text-2xs leading-none font-medium text-ink-muted"
                >
                  {annotation}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
    );
  }

  // Issue #133: smart defaults apply exactly once — at draft creation and in
  // these selection handlers — never during render.

  // Issue #208: while the add-mode title is untouched it behaves as a
  // derived field — any handler that actually changes the garment type or
  // color re-derives the title from the seeder's `<Color> <Suffix>`
  // convention. Edit mode and user-typed titles pass through unchanged;
  // the change gate keeps no-op clicks and finish-only swaps (whose
  // suffixes are finish-independent) from refilling a cleared field.
  function setDraftWithDefaultTitle(
    updater: (prev: ItemDraft) => ItemDraft,
  ): void {
    setDraft((prev) => {
      const next = updater(prev);
      if (
        isEditMode ||
        titleTouched ||
        (next.garmentType === prev.garmentType &&
          next.colorName === prev.colorName)
      ) {
        return next;
      }
      return {
        ...next,
        title: buildDefaultItemTitle(
          next.garmentType,
          next.colorName,
          wardrobeTrack,
        ),
      };
    });
  }

  function applyCreateGarmentDefaults(
    prev: ItemDraft,
    nextCategory: Category,
    nextGarmentType: GarmentType,
  ): ItemDraft {
    if (
      nextCategory === prev.category &&
      nextGarmentType === prev.garmentType
    ) {
      return prev;
    }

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
        ...(nextGarmentType !== prev.garmentType
          ? {
              finish: undefined,
              // Issue #228: stand-in provenance is hex-validated per garment;
              // a silhouette switch invalidates it.
              colorFallbackFrom: undefined,
            }
          : {}),
        ...(leavingSock && liveItemStatus !== null
          ? { status: liveItemStatus }
          : {}),
      };
    }

    const nextSeason = seasonTouched
      ? prev.season
      : getDefaultSeasonForGarment(nextGarmentType, wardrobeTrack);
    const nextFinish = recommendDefaultFinishForGarment({
      garmentType: nextGarmentType,
      existingItems,
      starterRoutine,
      wardrobeTrack,
    });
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
          finish: nextFinish,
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
      finish: nextFinish,
      ...(nextSwatch !== null
        ? { colorName: nextSwatch.name, colorHex: nextSwatch.hex }
        : {}),
      // Issue #228: add-mode drafts never carry recorded provenance, but the
      // sweep keeps both garment-default branches symmetric.
      ...(nextGarmentType !== prev.garmentType
        ? { colorFallbackFrom: undefined }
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
      const nextOwned = clampSockOwned(
        prev.ownedCount ?? 0,
        delta,
        prev.targetCount ?? 1,
      );
      return nextOwned === null ? prev : { ...prev, ownedCount: nextOwned };
    });
  }

  function parseTargetInput(raw: string): number | null {
    const trimmed = raw.trim();
    if (!/^\d+$/.test(trimmed)) {
      return null;
    }
    const parsed = Number.parseInt(trimmed, 10);
    return parsed >= SOCK_TARGET_COUNT_MIN && parsed <= SOCK_TARGET_COUNT_MAX
      ? parsed
      : null;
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
    const belongsToNext =
      GARMENT_CATEGORY_BY_TYPE[draft.garmentType] === nextCategory;
    if (!belongsToNext && !isEditMode) {
      const nextGarmentType = getFirstGarmentType(
        nextCategory,
        wardrobeTrack,
        showAllStyles,
      );
      if (nextGarmentType !== draft.garmentType) {
        setFinishTouched(false);
      }
    }
    setDraftWithDefaultTitle((prev) => {
      if (GARMENT_CATEGORY_BY_TYPE[prev.garmentType] === nextCategory) {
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
    if (!isEditMode && nextGarmentType !== draft.garmentType) {
      setFinishTouched(false);
    }
    setDraftWithDefaultTitle((prev) =>
      applyCreateGarmentDefaults(prev, prev.category, nextGarmentType),
    );
  }

  /** Issue #228: common→canonical stand-in tap. The hex change alone stamps
   * colorEdited via the reducer's change comparison; recorded provenance
   * makes the saved item read "Retail stand-in for {source}". */
  function handleCommonToCanonicalTap(fallback: CommonToCanonicalFallback) {
    setDraftWithDefaultTitle((prev) => {
      const nextTitle = updateDefaultItemTitle(
        prev.title,
        prev.colorName,
        fallback.swatch.name,
        prev.garmentType,
        wardrobeTrack,
      );
      // Lineage semantics (#228): a palette-member target is a direct pick —
      // record provenance only for genuine non-member reductions, which is
      // all the read-side lineage validation accepts.
      const targetIsPaletteMember = activePalette.swatches.some(
        (swatch) =>
          normalizeHex(swatch.hex) === normalizeHex(fallback.swatch.hex),
      );
      return {
        ...prev,
        colorHex: fallback.swatch.hex,
        colorName: fallback.swatch.name,
        ...(targetIsPaletteMember
          ? { colorFallbackFrom: undefined }
          : { colorFallbackFrom: fallback.fromName }),
        ...(nextTitle !== undefined ? { title: nextTitle } : {}),
      };
    });
    setValidationError(null);
    setColorPickerOpen(false);
  }

  /** Issue #228: shared tier-tile pick. Every direct pick (tier 1, 2, or 3)
   * clears recorded stand-in provenance — recognition is hex-based, so a
   * stale from-name must never ride a hand-picked color. */
  function handlePickerSwatchPick(swatch: PickerSwatchTierEntry["swatch"]) {
    if (!isEditMode) {
      setColorTouched(true);
    }
    setDraftWithDefaultTitle((prev) => ({
      ...prev,
      colorHex: swatch.hex,
      colorName: swatch.name,
      colorFallbackFrom: undefined,
    }));
    setValidationError(null);
    if (item !== null) {
      setColorPickerOpen(false);
    }
  }

  function handleFinishSelect(nextFinish: MaterialFinish) {
    if (nextFinish === draft.finish) {
      return;
    }
    if (isEditMode) {
      setDraft((prev) => ({ ...prev, finish: nextFinish }));
      return;
    }
    setFinishTouched(true);
    setDraftWithDefaultTitle((prev) => {
      if (colorTouched) {
        return { ...prev, finish: nextFinish };
      }
      const nextSwatch = recommendNextColorForGarment({
        garmentType: prev.garmentType,
        season: prev.season,
        activePalette,
        existingItems,
        wardrobeTrack,
        colorAppetite,
        paletteMood,
        finish: nextFinish,
      });
      return {
        ...prev,
        finish: nextFinish,
        colorName: nextSwatch.name,
        colorHex: nextSwatch.hex,
      };
    });
  }

  function handleSeasonChange(nextSeason: Season) {
    if (!isEditMode) {
      setSeasonTouched(true);
    }
    setDraftWithDefaultTitle((prev) => {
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
        finish: prev.finish,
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
    const result = buildItemPayload({
      draft,
      item,
      sockOwnedCount,
      sockTargetCount,
      targetTouched,
      colorTouched,
      notesTouched,
    });
    if (!result.ok) {
      setValidationError(result.error);
      if (result.error.field === "title") {
        titleInputRef.current?.focus();
      } else if (colorPickerOpen) {
        colorNameInputRef.current?.focus();
      } else {
        setColorPickerOpen(true);
        queueMicrotask(() => {
          colorNameInputRef.current?.focus();
        });
      }
      return null;
    }
    return result.payload;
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

  async function handleCopyShoppingBrief() {
    // Issue #187: both brief inputs build at click time so unsaved draft
    // edits (title, color, sock targets, notes) are reflected immediately.
    // Mirrors UPDATE_ITEM's save-time provenance stamping: in edit mode the
    // reducer stamps colorEdited on a hex (case-insensitive) or name change,
    // so the live draft must too.
    const sessionEpoch = briefSessionEpochRef.current;
    const briefItem: WardrobeItem = {
      id: item?.id ?? "draft",
      title: draft.title,
      category: draft.category,
      garmentType: draft.garmentType,
      colorName: draft.colorName.trim(),
      colorHex: draft.colorHex,
      season: draft.season,
      status: effectiveStatus,
      notes: draft.notes,
      ...(draft.finish !== undefined ? { finish: draft.finish } : {}),
      ...(isDraftSock
        ? { ownedCount: sockOwnedCount, targetCount: sockTargetCount }
        : {}),
      ...(item?.notesEdited === true || notesTouched
        ? { notesEdited: true }
        : {}),
      ...(item?.colorEdited === true ||
      (item !== null &&
        (normalizeHex(draft.colorHex) !== normalizeHex(item.colorHex) ||
          draft.colorName.trim() !== item.colorName))
        ? { colorEdited: true }
        : {}),
      // Issue #228: the brief must mirror the live draft's recorded
      // provenance (#187: unsaved draft edits are reflected at click time),
      // so a just-tapped Easier-to-find swap copies stand-in wording.
      ...(draft.colorFallbackFrom !== undefined
        ? { colorFallbackFrom: draft.colorFallbackFrom }
        : {}),
    };
    const briefProfile: ReferenceProfile = {
      activePaletteId: activePalette.id,
      wardrobeTrack,
      colorAppetite,
      paletteVibrancy: paletteMood?.vibrancy,
      paletteHarmony: paletteMood?.harmony,
      categorySizes,
      sizingNotes: sizingNotes ?? "",
      customRules: customRules ?? "",
      starterRoutine: storedStarterRoutine,
    };
    const markdown = buildItemShoppingContextMarkdown(briefItem, briefProfile);
    if (
      typeof navigator === "undefined" ||
      !navigator.clipboard ||
      typeof navigator.clipboard.writeText !== "function"
    ) {
      reportBriefCopyError("Clipboard access is unavailable in this browser.");
      return;
    }
    try {
      await navigator.clipboard.writeText(markdown);
      // A close or triage item swap started a new session while the write
      // was in flight; its completion must not report into it.
      if (briefSessionEpochRef.current !== sessionEpoch) {
        return;
      }
      reportBriefCopySuccess("Copied shopping brief to clipboard.");
    } catch (error) {
      if (briefSessionEpochRef.current !== sessionEpoch) {
        return;
      }
      const detail = error instanceof Error ? error.message : "Unknown error";
      reportBriefCopyError(`Could not copy shopping brief: ${detail}`);
    }
  }

  const guideAndNotesSection = (
    <>
      {colorRackCue !== null ||
      colorBoundaryChips.length > 0 ||
      garmentGuide !== null ||
      reductionNote !== null ||
      !isDraftInPalette ? (
        <div className="rounded-lg border border-hairline bg-canvas px-3 py-2.5 space-y-1.5">
          <p className="text-xs font-medium tracking-wide text-ink-muted uppercase">
            Shopping guide
          </p>
          {/* Issue #228: quiet disclosure for recorded stand-ins and manual
           * off-palette picks — no warning color, remediation stays in the
           * advisory chip slot above. */}
          {!isDraftInPalette ? (
            <p className="text-xs leading-relaxed text-ink-muted">
              <span className="font-medium text-ink">Palette: </span>
              Outside {activePalette.name} — intentional exception.
            </p>
          ) : null}
          {colorRackCue !== null ? (
            <p className="text-xs leading-relaxed text-ink-muted">
              <span className="font-medium text-ink">Color: </span>
              {colorRackCue}
            </p>
          ) : null}
          {colorBoundaryChips.length > 0 && colorAcceptableRange !== null ? (
            <div className="space-y-2 pt-1 pb-1">
              {/* biome-ignore lint/a11y/useSemanticElements: read-only swatch comparison strip, not a form control fieldset (#214) */}
              <div
                role="group"
                aria-label="Color match boundaries"
                className="space-y-2"
              >
                <div className="space-y-1">
                  <p className="text-2xs font-medium tracking-wide text-ink uppercase">
                    In-zone range
                  </p>
                  <div className="flex items-stretch">
                    {colorAcceptableRange.lighterHex !== null ? (
                      <span
                        aria-hidden="true"
                        className="block h-9 flex-1 rounded-l-md border border-r-0 border-ink/15"
                        style={{
                          backgroundColor: colorAcceptableRange.lighterHex,
                        }}
                      />
                    ) : null}
                    <span
                      aria-hidden="true"
                      className={cn(
                        "z-10 block h-9 flex-[1.35] border border-ink/20 ring-2 ring-ink ring-offset-1 ring-offset-canvas",
                        colorAcceptableRange.lighterHex === null &&
                          colorAcceptableRange.darkerHex === null
                          ? "rounded-md"
                          : "rounded-[5px]",
                      )}
                      style={{
                        backgroundColor: colorAcceptableRange.targetHex,
                      }}
                    />
                    {colorAcceptableRange.darkerHex !== null ? (
                      <span
                        aria-hidden="true"
                        className="block h-9 flex-1 rounded-r-md border border-l-0 border-ink/15"
                        style={{
                          backgroundColor: colorAcceptableRange.darkerHex,
                        }}
                      />
                    ) : null}
                  </div>
                  <div className="flex items-center text-2xs leading-tight">
                    {colorAcceptableRange.lighterHex !== null ? (
                      <span className="flex-1 text-left text-ink-muted">
                        Lighter OK
                      </span>
                    ) : null}
                    <span
                      className={cn(
                        "inline-flex flex-[1.35] items-center gap-1 font-medium text-ink",
                        colorAcceptableRange.lighterHex !== null &&
                          colorAcceptableRange.darkerHex !== null
                          ? "justify-center"
                          : colorAcceptableRange.lighterHex === null
                            ? "justify-start"
                            : "justify-end",
                      )}
                    >
                      <span
                        aria-hidden="true"
                        className="h-1.5 w-1.5 shrink-0 rounded-full bg-ink"
                      />
                      <span>Target</span>
                    </span>
                    {colorAcceptableRange.darkerHex !== null ? (
                      <span className="flex-1 text-right text-ink-muted">
                        Darker OK
                      </span>
                    ) : null}
                  </div>
                </div>
                <div
                  className={cn(
                    cautionBoundaryChips.length > 0 &&
                      avoidBoundaryChips.length > 0
                      ? "flex items-start gap-2.5"
                      : "space-y-1",
                  )}
                >
                  {cautionBoundaryChips.length > 0 ? (
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="text-2xs font-medium tracking-wide text-ink uppercase">
                        Caution
                      </p>
                      <div
                        className={cn(
                          "grid gap-1.5",
                          cautionBoundaryChips.length >= 2
                            ? "grid-cols-2"
                            : "grid-cols-1",
                        )}
                      >
                        {cautionBoundaryChips.map((chip) => (
                          <div
                            key={chip.kind}
                            className="flex min-w-0 flex-col gap-1"
                          >
                            <span
                              aria-hidden="true"
                              className="block h-8 w-full rounded-md border border-ink/25"
                              style={{ backgroundColor: chip.hex }}
                            />
                            <span className="inline-flex items-center gap-1.5 text-2xs leading-tight text-ink">
                              <span
                                aria-hidden="true"
                                className="h-1.5 w-1.5 shrink-0 rounded-full border border-ink/70"
                              />
                              <span>{chip.label}</span>
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}
                  {avoidBoundaryChips.length > 0 ? (
                    <div
                      className={cn(
                        "min-w-0 flex-1 space-y-1",
                        cautionBoundaryChips.length > 0
                          ? "border-l border-hairline pl-2.5"
                          : "",
                      )}
                    >
                      <p className="text-2xs font-medium tracking-wide text-ink-muted uppercase">
                        Skip
                      </p>
                      <div
                        className={cn(
                          "grid gap-1.5",
                          avoidBoundaryChips.length >= 2
                            ? "grid-cols-2"
                            : "grid-cols-1",
                        )}
                      >
                        {avoidBoundaryChips.map((chip) => (
                          <div
                            key={chip.kind}
                            className="flex min-w-0 flex-col gap-1"
                          >
                            <span
                              aria-hidden="true"
                              className="block h-8 w-full rounded-md border border-dashed border-ink/30"
                              style={{ backgroundColor: chip.hex }}
                            />
                            <span className="inline-flex items-center gap-1.5 text-2xs leading-tight text-ink-muted">
                              <span
                                aria-hidden="true"
                                className="h-0.5 w-2 shrink-0 rounded-full bg-ink-muted/75"
                              />
                              <span>{chip.label}</span>
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </div>
              </div>
              <p className="text-2xs leading-relaxed text-ink-muted">
                {COLOR_BOUNDARY_TOLERANCE_NOTE}
              </p>
            </div>
          ) : null}
          {reductionNote?.kind === "reduced-stand-in" ? (
            <p className="text-xs leading-relaxed text-ink-muted">
              <span className="font-medium text-ink">Retail stand-in: </span>
              For {reductionNote.sourceColorName} —{" "}
              {reductionNote.cue !== null && reductionNote.cue !== colorRackCue
                ? reductionNote.cue
                : "closest off-the-rack staple."}
            </p>
          ) : reductionNote?.kind === "niche-alternative" ? (
            <p className="text-xs leading-relaxed text-ink-muted">
              <span className="font-medium text-ink">Store tip: </span>
              Hard to find off the rack; {reductionNote.targetColorName} is the
              closest staple
              {reductionNote.cue ? ` — ${reductionNote.cue}` : ""}
            </p>
          ) : null}
          {garmentGuide !== null ? (
            <p className="text-xs leading-relaxed text-ink-muted">
              <span className="font-medium text-ink">Fabric &amp; fit: </span>
              {garmentGuide}
            </p>
          ) : null}
        </div>
      ) : null}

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
            // Issue #109 / #168: any user typing in Notes (in both Add and
            // Edit modes) marks the saved sock group as user content
            // (notesEdited), even if the user explicitly re-enters text
            // matching previously cleared legacy guidance.
            setNotesTouched(true);
            setDraft((prev) => ({
              ...prev,
              notes: event.target.value,
            }));
          }}
          placeholder="Brand, size, fit notes, or where you bought it…"
          className="w-full rounded-md border border-border-control bg-surface px-3 py-2.5 text-sm leading-relaxed text-ink placeholder:text-ink-muted"
        />
      </div>
    </>
  );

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
                <PairStepper
                  variant="fieldset"
                  label={sockLabel}
                  ownedCount={sockOwnedCount}
                  targetCount={sockTargetCount}
                  onChange={handleAdjustSock}
                />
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
              {showItemSearch ? (
                <div className="mt-3.5 flex flex-wrap justify-center gap-2">
                  {itemSearchUrl !== null ? (
                    <a
                      href={itemSearchUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-border-control bg-surface px-4 text-sm font-medium text-ink shadow-xs transition-colors hover:bg-surface-muted"
                    >
                      <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>
                        Search on {getSearchEngineLabel(searchEngine)}
                      </span>
                      <ExternalLink
                        className="h-3.5 w-3.5 shrink-0 text-ink-muted"
                        aria-hidden="true"
                      />
                      <span className="sr-only"> (opens in new tab)</span>
                    </a>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => {
                      void handleCopyShoppingBrief();
                    }}
                    className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-border-control bg-surface px-4 text-sm font-medium text-ink shadow-xs transition-colors hover:bg-surface-muted"
                  >
                    {briefCopyFeedback?.kind === "success" ? (
                      <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                    ) : (
                      <Copy className="h-4 w-4 shrink-0" aria-hidden="true" />
                    )}
                    <span>
                      {briefCopyFeedback?.kind === "success"
                        ? "Copied"
                        : "Copy Shopping Brief"}
                    </span>
                  </button>
                </div>
              ) : null}
              <div aria-live="polite" aria-atomic="true">
                {briefCopyFeedback ? (
                  <p
                    role={
                      briefCopyFeedback.kind === "error" ? "alert" : "status"
                    }
                    className={
                      briefCopyFeedback.kind === "error"
                        ? "mt-2 text-center text-xs text-danger"
                        : "mt-2 text-center text-xs text-ink-muted"
                    }
                  >
                    {briefCopyFeedback.text}
                  </p>
                ) : null}
              </div>
            </div>

            {isEditMode ? guideAndNotesSection : null}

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
                  const nextTitle = event.target.value;
                  // Issue #208: any non-empty edit locks the title as user
                  // content; clearing back to empty hands it back to the
                  // engine so the next garment/color change re-prefills.
                  setTitleTouched(nextTitle.trim() !== "");
                  setDraft((prev) => ({ ...prev, title: nextTitle }));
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

            {isMultiFinish ? (
              <fieldset className="space-y-2">
                <legend className="text-xs font-medium tracking-wide text-ink-muted uppercase">
                  Material / Finish
                </legend>
                {!isEditMode && suggestedFinish !== undefined ? (
                  <p className="text-2xs font-medium text-ink-muted">
                    {finishTouched
                      ? "Manual"
                      : `Suggested: ${getGarmentFinishLabel(draft.garmentType, suggestedFinish)}`}
                  </p>
                ) : null}
                <div
                  className={
                    finishOptions.length === 3
                      ? "grid grid-cols-2 gap-2 xs:grid-cols-3"
                      : "grid grid-cols-2 gap-2"
                  }
                >
                  {finishOptions.map((finish) => {
                    const isSelected = displayFinish === finish;
                    return (
                      <button
                        key={finish}
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => handleFinishSelect(finish)}
                        className={cn(
                          "flex min-h-11 items-center justify-center rounded-lg border px-3 py-2 text-center text-xs font-medium transition-colors",
                          isSelected
                            ? "border-ink bg-surface text-ink ring-1 ring-ink"
                            : "border-hairline bg-canvas text-ink-muted hover:bg-surface hover:text-ink",
                        )}
                      >
                        {getGarmentFinishLabel(draft.garmentType, finish)}
                      </button>
                    );
                  })}
                </div>
              </fieldset>
            ) : null}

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
                        ? reductionNote?.kind === "reduced-stand-in"
                          ? `${activePalette.name} · Retail stand-in for ${reductionNote.sourceColorName}`
                          : isDraftInPalette
                            ? activePalette.name
                            : `Outside ${activePalette.name}`
                        : colorTouched
                          ? // Issue #228: an off-palette manual pick must not
                            // read as in-palette; keep the honest Outside cue.
                            isDraftInPalette
                            ? `${activePalette.name} · Manual`
                            : `Outside ${activePalette.name} · Manual`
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
                      // Issue #228: a suggestion tap is a direct pick — any
                      // recorded stand-in provenance is stale.
                      setDraft((prev) => ({
                        ...prev,
                        colorHex: offPaletteSuggestion.swatch.hex,
                        colorName: offPaletteSuggestion.swatch.name,
                        colorFallbackFrom: undefined,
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
                          colorFallbackFrom: undefined,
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

              {showCommonToCanonicalChip && commonToCanonicalSuggestion ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-hairline bg-surface px-3 py-2">
                  <div className="flex min-w-0 items-center gap-2 text-xs text-ink-muted">
                    <span
                      aria-hidden="true"
                      className="h-4 w-4 shrink-0 rounded-full border border-ink/15"
                      style={{
                        backgroundColor: commonToCanonicalSuggestion.swatch.hex,
                      }}
                    />
                    <span className="truncate">
                      Easier to find in stores:{" "}
                      <span className="font-medium text-ink">
                        {commonToCanonicalSuggestion.swatch.name}
                      </span>
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      handleCommonToCanonicalTap(commonToCanonicalSuggestion)
                    }
                    className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-md border border-hairline bg-canvas px-3 text-xs font-medium text-ink transition-colors hover:bg-surface-muted"
                  >
                    Use {commonToCanonicalSuggestion.swatch.name}
                  </button>
                </div>
              ) : null}

              {colorPickerOpen ? (
                <div
                  id={colorPickerId}
                  className="space-y-3 rounded-lg border border-hairline bg-surface p-3"
                >
                  <div className="space-y-1.5">
                    <p className="text-2xs font-medium tracking-wide text-ink-muted uppercase">
                      In {activePalette.name}
                    </p>
                    {renderSwatchTier(colorTiers.palette, "palette")}
                  </div>

                  {colorTiers.retailStandIns.length > 0 ? (
                    <div className="space-y-1.5">
                      <p className="text-2xs font-medium tracking-wide text-ink-muted uppercase">
                        Retail stand-ins
                      </p>
                      {renderSwatchTier(colorTiers.retailStandIns, "standIns")}
                    </div>
                  ) : null}

                  <div className="space-y-1.5">
                    <button
                      type="button"
                      aria-expanded={moreColorsOpen}
                      aria-controls={moreColorsId}
                      onClick={() => setMoreColorsOpen((prev) => !prev)}
                      className="inline-flex min-h-11 items-center justify-center rounded-md border border-hairline bg-surface px-3.5 text-xs font-medium text-ink transition-colors hover:bg-surface-muted"
                    >
                      {moreColorsOpen ? "Fewer colors" : "More colors"}
                    </button>
                    {/* Conditionally rendered so collapsed tier-3 tiles stay
                     * unfocusable; the wrapper carries the disclosure's
                     * aria-controls target so the expanded region is
                     * addressable. */}
                    {moreColorsOpen ? (
                      <div id={moreColorsId}>
                        {renderSwatchTier(
                          colorTiers.outsidePalette,
                          "outsidePalette",
                        )}
                      </div>
                    ) : null}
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
                        setDraftWithDefaultTitle((prev) => ({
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

            {!isEditMode ? guideAndNotesSection : null}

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
