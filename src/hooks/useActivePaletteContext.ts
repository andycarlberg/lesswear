import { useMemo } from "react";
import { resolvePaletteTuning } from "@/lib/paletteTuning";
import { resolvePalette } from "@/lib/seeding";
import {
  type ColorAppetite,
  type ColorPalette,
  DEFAULT_WARDROBE_TRACK,
  type PaletteHarmony,
  type PaletteId,
  type PaletteMoodTuning,
  type PaletteVibrancy,
  type WardrobeTrack,
} from "@/types/wardrobe";

export interface ActivePaletteContextInput {
  readonly paletteId: PaletteId;
  readonly colorAppetite?: ColorAppetite | null | undefined;
  readonly vibrancy?: PaletteVibrancy | null | undefined;
  readonly harmony?: PaletteHarmony | null | undefined;
  readonly track?: WardrobeTrack | null | undefined;
}

export interface ActivePaletteContext {
  readonly activePalette: ColorPalette;
  /**
   * Normalized mood tuning with concrete values, assignable to
   * `PaletteMoodTuning` (whose fields stay optional/`| undefined`).
   */
  readonly activeTuning: PaletteMoodTuning & {
    readonly vibrancy: PaletteVibrancy;
    readonly harmony: PaletteHarmony;
  };
  readonly activeColorAppetite: ColorAppetite;
  readonly activeTrack: WardrobeTrack;
}

/**
 * Single derivation of the active palette context (issue #156): appetite and
 * mood tuning normalize exactly as `resolvePaletteTuning` does (defaults where
 * null/undefined) and the track falls back to `DEFAULT_WARDROBE_TRACK`.
 *
 * Memoized on the keyed primitive inputs, so `activeTuning`/`activePalette`
 * keep stable identities across unrelated re-renders. Consumers with heavy
 * memos that must not re-run per render may still key their dependency arrays
 * on the primitives instead of these objects.
 */
export function useActivePaletteContext(
  input: ActivePaletteContextInput,
): ActivePaletteContext {
  const { paletteId, colorAppetite, vibrancy, harmony, track } = input;

  return useMemo(() => {
    const tuning = resolvePaletteTuning({
      colorAppetite: colorAppetite ?? undefined,
      paletteVibrancy: vibrancy ?? undefined,
      paletteHarmony: harmony ?? undefined,
    });
    const activeTuning: PaletteMoodTuning & {
      readonly vibrancy: PaletteVibrancy;
      readonly harmony: PaletteHarmony;
    } = {
      vibrancy: tuning.vibrancy,
      harmony: tuning.harmony,
    };
    const activeTrack = track ?? DEFAULT_WARDROBE_TRACK;
    return {
      activePalette: resolvePalette(
        paletteId,
        tuning.colorAppetite,
        activeTuning,
        activeTrack,
      ),
      activeTuning,
      activeColorAppetite: tuning.colorAppetite,
      activeTrack,
    };
  }, [paletteId, colorAppetite, vibrancy, harmony, track]);
}
