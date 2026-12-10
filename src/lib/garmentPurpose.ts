import {
  DEFAULT_WARDROBE_TRACK,
  DRESS_TIERS,
  type DressTier,
  type GarmentType,
  type WardrobeTrack,
} from "@/types/wardrobe";

export const DRESS_TIER_LABEL_BY_TIER: Record<DressTier, string> = {
  lounge: "Lounge",
  everyday: "Everyday",
  "smart-casual": "Smart Casual",
  "business-casual": "Business Casual",
  formal: "Formal",
};

const BASE_GARMENT_DRESS_TIERS: Record<GarmentType, readonly DressTier[]> = {
  // Bottoms
  jeans: ["everyday", "smart-casual"],
  chinos: ["everyday", "smart-casual", "business-casual"],
  trousers: ["smart-casual", "business-casual"],
  shorts: ["everyday", "smart-casual"],
  "lounge-shorts": ["lounge"],
  joggers: ["lounge"],
  leggings: ["lounge"],
  "midi-skirt": ["smart-casual", "business-casual"],

  // Dresses & One-Pieces
  "day-dress": ["everyday"],
  "work-dress": ["smart-casual", "business-casual"],
  "formal-dress": ["formal"],

  // Shoes
  sneakers: ["lounge", "everyday", "smart-casual"],
  boots: ["everyday", "smart-casual", "business-casual"],
  loafers: ["smart-casual", "business-casual"],
  "dress-shoes": ["smart-casual", "business-casual"],
  oxfords: ["formal"],
  flats: ["everyday", "smart-casual", "business-casual"],
  sandals: ["everyday", "smart-casual"],
  heels: ["business-casual", "formal"],

  // Base Tops
  "crewneck-tee": ["lounge", "everyday"],
  "long-sleeve-tee": ["lounge", "everyday"],
  "tank-top": ["lounge", "everyday"],
  "knit-top": ["everyday", "smart-casual", "business-casual"],
  henley: ["lounge", "everyday"],
  ocbd: ["smart-casual", "business-casual"],
  "button-down": ["smart-casual", "business-casual", "formal"],
  blouse: ["smart-casual", "business-casual"],
  flannel: ["everyday", "smart-casual"],
  "short-sleeve-shirt": ["everyday", "smart-casual"],
  polo: ["smart-casual", "business-casual"],
  "dress-shirt": ["formal"],
  turtleneck: ["everyday", "smart-casual", "business-casual"],

  // Layers & Outerwear
  hoodie: ["lounge", "everyday"],
  sweater: ["everyday", "smart-casual", "business-casual"],
  "quarter-zip": ["everyday", "smart-casual", "business-casual"],
  cardigan: ["everyday", "smart-casual", "business-casual"],
  overshirt: ["everyday", "smart-casual"],
  blazer: ["smart-casual", "business-casual"],
  suit: ["formal"],
  jacket: ["lounge", "everyday", "smart-casual", "business-casual"],
  coat: ["lounge", "everyday", "smart-casual", "business-casual", "formal"],
  "trench-coat": ["smart-casual", "business-casual"],

  // Accessories
  belt: ["everyday", "smart-casual", "business-casual", "formal"],
  watch: ["lounge", "everyday", "smart-casual", "business-casual", "formal"],
  sunglasses: [
    "lounge",
    "everyday",
    "smart-casual",
    "business-casual",
    "formal",
  ],
  bag: ["everyday", "smart-casual", "business-casual"],
  tote: ["smart-casual", "business-casual"],
  crossbody: ["everyday", "smart-casual"],
  sling: ["everyday"],
  clutch: ["formal"],
  scarf: ["everyday", "smart-casual", "business-casual", "formal"],
  tie: ["formal"],
  "pocket-square": ["formal"],
};

const TRACK_GARMENT_DRESS_TIERS: Partial<
  Record<WardrobeTrack, Partial<Record<GarmentType, readonly DressTier[]>>>
> = {
  womenswear: {
    jacket: ["lounge", "everyday"],
  },
  "gender-neutral": {
    trousers: ["everyday", "smart-casual", "business-casual"],
    loafers: ["smart-casual", "business-casual", "formal"],
    jacket: ["lounge", "everyday"],
    tote: ["business-casual"],
  },
};

/** Returns the dress tiers a garment supports for the given track in canonical order. */
export function getGarmentDressTiers(
  garmentType: GarmentType,
  track: WardrobeTrack = DEFAULT_WARDROBE_TRACK,
): readonly DressTier[] {
  const tiers =
    TRACK_GARMENT_DRESS_TIERS[track]?.[garmentType] ??
    BASE_GARMENT_DRESS_TIERS[garmentType];
  return DRESS_TIERS.filter((tier) => tiers.includes(tier));
}

/** Formats a garment's supported dress tiers as a comma-separated label. */
export function formatGarmentDressTiers(
  garmentType: GarmentType,
  track: WardrobeTrack = DEFAULT_WARDROBE_TRACK,
): string {
  return getGarmentDressTiers(garmentType, track)
    .map((tier) => DRESS_TIER_LABEL_BY_TIER[tier])
    .join(", ");
}
