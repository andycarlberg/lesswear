import type { DressTier, GarmentType } from "../types/wardrobe";

/** Physical layering and styling zones used to reason about co-wear compatibility. */
export type OutfitZone =
  | "bottom"
  | "one-piece"
  | "base-top"
  | "shirt-jacket"
  | "knit-mid"
  | "tailored-layer"
  | "outer-shell"
  | "footwear"
  | "accessory";

/** Maps every garment silhouette to its vertical outfit zone. */
export const GARMENT_ZONE_BY_TYPE: Readonly<Record<GarmentType, OutfitZone>> = {
  jeans: "bottom",
  chinos: "bottom",
  trousers: "bottom",
  shorts: "bottom",
  "lounge-shorts": "bottom",
  joggers: "bottom",
  leggings: "bottom",
  "midi-skirt": "bottom",
  "day-dress": "one-piece",
  "work-dress": "one-piece",
  "formal-dress": "one-piece",
  sneakers: "footwear",
  boots: "footwear",
  loafers: "footwear",
  "dress-shoes": "footwear",
  oxfords: "footwear",
  flats: "footwear",
  sandals: "footwear",
  heels: "footwear",
  "crewneck-tee": "base-top",
  "long-sleeve-tee": "base-top",
  "tank-top": "base-top",
  "knit-top": "base-top",
  henley: "base-top",
  ocbd: "base-top",
  "button-down": "base-top",
  blouse: "base-top",
  "short-sleeve-shirt": "base-top",
  polo: "base-top",
  "dress-shirt": "base-top",
  turtleneck: "base-top",
  flannel: "shirt-jacket",
  overshirt: "shirt-jacket",
  hoodie: "knit-mid",
  sweater: "knit-mid",
  "quarter-zip": "knit-mid",
  cardigan: "knit-mid",
  blazer: "tailored-layer",
  suit: "tailored-layer",
  jacket: "outer-shell",
  coat: "outer-shell",
  "trench-coat": "outer-shell",
  belt: "accessory",
  watch: "accessory",
  sunglasses: "accessory",
  bag: "accessory",
  tote: "accessory",
  crossbody: "accessory",
  sling: "accessory",
  clutch: "accessory",
  scarf: "accessory",
  tie: "accessory",
  "pocket-square": "accessory",
};

/** Alphabetically sorted unordered zone pairs that can be worn together. */
export const CO_WEARABLE_ZONE_PAIRS: ReadonlySet<string> = new Set([
  "base-top|bottom",
  "bottom|knit-mid",
  "bottom|outer-shell",
  "bottom|shirt-jacket",
  "bottom|tailored-layer",
  "bottom|footwear",
  "footwear|one-piece",
  "one-piece|outer-shell",
  "one-piece|tailored-layer",
  "knit-mid|one-piece",
  "base-top|knit-mid",
  "base-top|outer-shell",
  "base-top|shirt-jacket",
  "base-top|tailored-layer",
  "knit-mid|outer-shell",
  "outer-shell|shirt-jacket",
  "outer-shell|tailored-layer",
  "knit-mid|tailored-layer",
]);

/** Outward social-visibility weighting per dress tier for accent ROI allocation. */
export const SOCIAL_TIER_WEIGHT: Readonly<Record<DressTier, number>> = {
  lounge: 0.08,
  everyday: 0.75,
  "smart-casual": 1.0,
  "business-casual": 0.72,
  formal: 0.45,
};

/**
 * Focal garment types whose same-type seeded colors must stay perceptually
 * distinct (mirrors the sweep scope in tests/invariants.test.ts): focal
 * plaids, camp shirts, and knits. Near-duplicate focal garments read as an
 * accidental repeat; base tees, lounge bottoms, jeans, and footwear are
 * deliberately outside — tonal sets there are a casual-capsule feature.
 */
export const SIBLING_DISTINCTNESS_FOCAL_TYPES: ReadonlySet<GarmentType> =
  new Set([
    "flannel",
    "short-sleeve-shirt",
    "sweater",
    "quarter-zip",
    "cardigan",
    "polo",
  ]);

/**
 * Garments exempt from sibling distinctness by explicit user ruling: base
 * tees and lounge bottoms legitimately form tonal sets (Taupe/Sage joggers,
 * Burgundy + Plum tees) — near-duplicates there are a feature of a casual
 * capsule, not a bug.
 */
export const SIBLING_DISTINCTNESS_EXEMPT_TYPES: ReadonlySet<GarmentType> =
  new Set([
    "crewneck-tee",
    "long-sleeve-tee",
    "tank-top",
    "joggers",
    "leggings",
    "lounge-shorts",
  ]);
