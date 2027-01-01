import { useState } from "react";
import {
  createDraft,
  type ItemDraft,
  type ValidationError,
} from "@/lib/itemPayload";
import { isLegacySeededNote } from "@/lib/shoppingGuide";
import type {
  ColorAppetite,
  ColorPalette,
  PaletteMoodTuning,
  StarterRoutine,
  WardrobeItem,
  WardrobeTrack,
} from "@/types/wardrobe";

export interface UseItemDraftInput {
  open: boolean;
  item: WardrobeItem | null;
  activePalette: ColorPalette;
  wardrobeTrack: WardrobeTrack;
  existingItems: readonly WardrobeItem[];
  colorAppetite: ColorAppetite | undefined;
  paletteMood: PaletteMoodTuning | undefined;
  starterRoutine?: StarterRoutine | undefined;
}

/**
 * Issue #142: draft lifecycle for the item sheet, extracted verbatim from
 * `ItemDetailSheet`. Owns the reset key (`edit:{id}` / `new` / `closed`),
 * the draft, and every state the reset sweep clears (validation error,
 * dialog/picker/visibility toggles, per-field touched flags, raw target
 * input). Handler-applied smart defaults (#133) live in the sheet's
 * selection handlers — this hook never touches the render phase beyond the
 * reset sweep below.
 */
export function useItemDraft({
  open,
  item,
  activePalette,
  wardrobeTrack,
  existingItems,
  colorAppetite,
  paletteMood,
  starterRoutine,
}: UseItemDraftInput) {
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
      isLegacySeededNote,
      starterRoutine,
    ),
  );
  const [validationError, setValidationError] =
    useState<ValidationError | null>(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [colorPickerOpen, setColorPickerOpen] = useState(item === null);
  /** Issue #228: tier-3 "More colors" disclosure, collapsed on every open. */
  const [moreColorsOpen, setMoreColorsOpen] = useState(false);
  const [showAllStyles, setShowAllStyles] = useState(false);
  const [seasonTouched, setSeasonTouched] = useState(false);
  const [finishTouched, setFinishTouched] = useState(false);
  const [colorTouched, setColorTouched] = useState(false);
  /** Issue #208: user-typed titles lock against engine re-prefill; clearing
   * the field back to empty hands the title back to the engine. */
  const [titleTouched, setTitleTouched] = useState(false);
  /** Issue #109 review: draft provenance — user-touched target/notes mark
   * the saved sock group as user-owned content that sync never retargets
   * or trims (mirrors SET_SOCK_TARGET's stamping on the live path). */
  const [targetTouched, setTargetTouched] = useState(false);
  const [notesTouched, setNotesTouched] = useState(false);
  /** Raw target-pairs input text; null shows the last valid target. */
  const [targetInputValue, setTargetInputValue] = useState<string | null>(null);

  // Reset sweep runs during render (setState-during-render pattern): a
  // changed reset key discards this render and re-renders from a fresh
  // draft, exactly as when the logic lived inline in the sheet.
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
        isLegacySeededNote,
        starterRoutine,
      );
      setDraft(nextDraft);
      setValidationError(null);
      setDeleteDialogOpen(false);
      setColorPickerOpen(item === null);
      setMoreColorsOpen(false);
      setShowAllStyles(false);
      setSeasonTouched(false);
      setFinishTouched(false);
      setColorTouched(false);
      setTitleTouched(false);
      setTargetTouched(false);
      setNotesTouched(false);
      setTargetInputValue(null);
    }
  }

  return {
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
  };
}
