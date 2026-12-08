import type {
  ColorAppetite,
  PaletteHarmony,
  PaletteVibrancy,
  ReferenceProfile,
} from "../types/wardrobe";

export const DEFAULT_PALETTE_VIBRANCY: PaletteVibrancy = "muted";
export const DEFAULT_PALETTE_HARMONY: PaletteHarmony = "balanced";

const DEFAULT_PALETTE_APPETITE: ColorAppetite = "balanced";

export interface PaletteTuningOption<T extends string> {
  readonly value: T;
  readonly label: string;
  readonly hint: string;
}

/** Layperson-friendly vibrancy choices for the Color boldness control. */
export const PALETTE_VIBRANCY_OPTIONS: readonly PaletteTuningOption<PaletteVibrancy>[] =
  [
    {
      value: "pastel",
      label: "Light & airy",
      hint: "Soft pastel colors paired with lighter, breezy neutrals",
    },
    {
      value: "muted",
      label: "Soft & muted",
      hint: "Relaxed, low-key colors that blend in effortlessly",
    },
    {
      value: "rich",
      label: "Deep & rich",
      hint: "Fuller colors like jewel or earth tones that still feel classic",
    },
    {
      value: "vivid",
      label: "Bright pop",
      hint: "1–2 bright standout pieces, with calmer basics so nothing clashes",
    },
  ];

/** Layperson-friendly harmony choices for the How colors mix control. */
export const PALETTE_HARMONY_OPTIONS: readonly PaletteTuningOption<PaletteHarmony>[] =
  [
    {
      value: "tonal",
      label: "Same color family",
      hint: "Light-to-dark shades of the same colors for a clean, minimal look",
    },
    {
      value: "balanced",
      label: "Easy mix",
      hint: "Colors that naturally sit well together with minimal effort",
    },
    {
      value: "contrast",
      label: "Playful contrast",
      hint: "Adds one contrasting color to break things up",
    },
  ];

/** Resolves profile mood tuning fields with backwards-compatible defaults. */
export function resolvePaletteTuning(
  profile?: Pick<
    ReferenceProfile,
    "colorAppetite" | "paletteVibrancy" | "paletteHarmony"
  >,
): {
  colorAppetite: ColorAppetite;
  vibrancy: PaletteVibrancy;
  harmony: PaletteHarmony;
} {
  return {
    colorAppetite: profile?.colorAppetite ?? DEFAULT_PALETTE_APPETITE,
    vibrancy: profile?.paletteVibrancy ?? DEFAULT_PALETTE_VIBRANCY,
    harmony: profile?.paletteHarmony ?? DEFAULT_PALETTE_HARMONY,
  };
}
