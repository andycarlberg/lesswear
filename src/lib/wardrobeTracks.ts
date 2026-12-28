import type {
  ColorTemperature,
  GarmentType,
  SizableCategory,
  WardrobeTrack,
} from "@/types/wardrobe";

export interface WardrobeTrackOption {
  readonly value: WardrobeTrack;
  readonly label: string;
  readonly hint: string;
}

const WARDROBE_TRACK_LABEL_BY_VALUE: Record<WardrobeTrack, string> = {
  menswear: "Menswear",
  womenswear: "Womenswear",
  "gender-neutral": "Gender-Neutral",
};

export const WARDROBE_TRACK_OPTIONS: readonly WardrobeTrackOption[] = [
  {
    value: "menswear",
    label: WARDROBE_TRACK_LABEL_BY_VALUE.menswear,
    hint: "Chinos, button-downs, oxfords, suits & ties",
  },
  {
    value: "womenswear",
    label: WARDROBE_TRACK_LABEL_BY_VALUE.womenswear,
    hint: "Separates, dresses, skirts, flats & heels",
  },
  {
    value: "gender-neutral",
    label: WARDROBE_TRACK_LABEL_BY_VALUE["gender-neutral"],
    hint: "Trousers, knits, blazers & loafers — no dresses or ties",
  },
];

const CATEGORY_SIZE_PLACEHOLDERS_BY_TRACK: Record<
  WardrobeTrack,
  Record<SizableCategory, string>
> = {
  menswear: {
    "Base Tops": 'e.g., L, 16 / 34–35 · 22.5" pit-to-pit',
    Bottoms: 'e.g., 32×30, L · 11" rise',
    "Dresses & One-Pieces": 'e.g., S, 4–6 · 38" length',
    "Layers & Outerwear": 'e.g., L, 44R · 23" chest',
    Shoes: "e.g., 10.5D · EU 43.5",
  },
  womenswear: {
    "Base Tops": 'e.g., S / 4–6 · 19" pit-to-pit',
    Bottoms: 'e.g., 27 / 4 · 10.5" rise',
    "Dresses & One-Pieces": 'e.g., S / 4–6 · 38" length',
    "Layers & Outerwear": 'e.g., S / 4 · 15.5" shoulder',
    Shoes: "e.g., US 8 · EU 38.5",
  },
  "gender-neutral": {
    "Base Tops": 'e.g., M · 20.5" pit-to-pit',
    Bottoms: 'e.g., 30" waist · 30" inseam',
    "Dresses & One-Pieces": 'e.g., M · 38" length',
    "Layers & Outerwear": 'e.g., M · 21" chest',
    Shoes: "e.g., EU 40",
  },
};

const METAL_TONE_GUIDANCE_BY_TEMPERATURE: Record<ColorTemperature, string> = {
  cool: "Silver & White Gold",
  warm: "Gold & Brass",
  neutral: "Brushed Silver or Soft Gold",
};

const PREVIEW_GARMENT_TYPES_BY_TRACK: Record<
  WardrobeTrack,
  readonly [GarmentType, GarmentType, GarmentType, GarmentType]
> = {
  menswear: ["button-down", "chinos", "jacket", "sneakers"],
  womenswear: ["blouse", "trousers", "day-dress", "flats"],
  "gender-neutral": ["button-down", "trousers", "blazer", "loafers"],
};

/** Returns the human-readable label for a wardrobe track. */
export function getWardrobeTrackLabel(track: WardrobeTrack): string {
  return WARDROBE_TRACK_LABEL_BY_VALUE[track];
}

/** Returns track-specific size placeholder strings for each sizable category. */
export function getCategorySizePlaceholders(
  track: WardrobeTrack,
): Record<SizableCategory, string> {
  return CATEGORY_SIZE_PLACEHOLDERS_BY_TRACK[track];
}

/** Returns recommended metal tone guidance for a color temperature. */
export function getMetalToneGuidance(temperature: ColorTemperature): string {
  return METAL_TONE_GUIDANCE_BY_TEMPERATURE[temperature];
}

/** Returns the four starter preview silhouettes for a wardrobe track. */
export function getPreviewGarmentTypes(
  track: WardrobeTrack,
): readonly [GarmentType, GarmentType, GarmentType, GarmentType] {
  return PREVIEW_GARMENT_TYPES_BY_TRACK[track];
}
