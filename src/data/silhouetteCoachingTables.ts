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
  "button-down": "base-top",
  blouse: "base-top",
  "short-sleeve-shirt": "base-top",
  polo: "base-top",
  "dress-shirt": "base-top",
  turtleneck: "base-top",
  flannel: "shirt-jacket",
  overshirt: "shirt-jacket",
  hoodie: "knit-mid",
  sweatshirt: "knit-mid",
  sweater: "knit-mid",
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
  "dress-socks": "accessory",
  "casual-dress-socks": "accessory",
  "crew-socks": "accessory",
  "no-show-socks": "accessory",
  "boot-socks": "accessory",
};

/** Alphabetically sorted unordered zone pairs that can be worn together. */
export const CO_WEARABLE_ZONE_PAIRS: ReadonlySet<string> = new Set([
  "base-top|bottom",
  "base-top|one-piece",
  "bottom|knit-mid",
  "bottom|outer-shell",
  "bottom|shirt-jacket",
  "bottom|tailored-layer",
  "bottom|footwear",
  "footwear|one-piece",
  "one-piece|outer-shell",
  "one-piece|shirt-jacket",
  "one-piece|tailored-layer",
  "knit-mid|one-piece",
  "base-top|knit-mid",
  "base-top|outer-shell",
  "base-top|shirt-jacket",
  "base-top|tailored-layer",
  "knit-mid|outer-shell",
  "knit-mid|shirt-jacket",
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

/** Outward focal-piece accent multiplier curve per `(GarmentType, ordinal)` slot. */
export const FOCAL_MULTIPLIER_BY_GARMENT_TYPE: Readonly<
  Partial<Record<GarmentType, readonly number[]>>
> = {
  sweater: [1.15, 0.88],
  "knit-top": [1.0, 0.88],
  flannel: [1.02, 0.9],
  "short-sleeve-shirt": [0.8, 1.05],
  "day-dress": [0.95, 1.0],
  blouse: [0.88, 0.98],
  cardigan: [0.86, 0.78],
  scarf: [0.95],
  polo: [0.5, 0.9],
  turtleneck: [0.45, 0.8],
  "crewneck-tee": [0, 0, 0.55, 0.74, 0.55],
  "long-sleeve-tee": [0, 0.65],
  "tank-top": [0, 0.6],
  "button-down": [0, 0, 0.48],
  hoodie: [0, 0.42],
  sweatshirt: [0, 0.42],
  "work-dress": [0, 0.65],
};

/**
 * Focal garment types whose same-type seeded colors must stay perceptually
 * distinct (scope mirror validated in tests/invariants.domain.test.ts; the
 * near-duplicate guard runs in tests/invariants.seeding.test.ts): focal
 * plaids, camp shirts, knits, dresses, blouses, knit-tops, and overshirts.
 * Near-duplicate focal garments read as an accidental repeat; base tees,
 * lounge bottoms, jeans, and footwear are deliberately outside — tonal sets
 * there are a casual-capsule feature.
 */
export const SIBLING_DISTINCTNESS_FOCAL_TYPES: ReadonlySet<GarmentType> =
  new Set([
    "flannel",
    "short-sleeve-shirt",
    "sweater",
    "cardigan",
    "polo",
    "day-dress",
    "work-dress",
    "knit-top",
    "blouse",
    "overshirt",
  ]);

/**
 * Garment silhouettes whose seeded color reads directly against the face or
 * neckline: everything in the base-top, shirt-jacket, knit-mid, one-piece,
 * and tailored-layer zones, plus scarves (draped at the collar despite their
 * accessory zone). Bottoms, footwear, belts, and socks sit away from the face
 * and are deliberately outside — this is the scope for face-harmony rules
 * such as demoting a palette's leather-tone anchor near the face (the
 * near-face vs. grounding/leather anchor separation in the seeding coach).
 */
export const NEAR_FACE_GARMENT_TYPES: ReadonlySet<GarmentType> = new Set([
  // base-top
  "crewneck-tee",
  "long-sleeve-tee",
  "tank-top",
  "knit-top",
  "button-down",
  "blouse",
  "short-sleeve-shirt",
  "polo",
  "dress-shirt",
  "turtleneck",
  // shirt-jacket
  "flannel",
  "overshirt",
  // knit-mid
  "hoodie",
  "sweatshirt",
  "sweater",
  "cardigan",
  // one-piece
  "day-dress",
  "work-dress",
  "formal-dress",
  // tailored-layer
  "blazer",
  "suit",
  // accessory draped at the collar
  "scarf",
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
