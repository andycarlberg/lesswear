import type { GarmentType } from "../../src/types/wardrobe";

// Issue #132: these curated-set mirrors are the frozen test oracles (brain.md
// #59/#78), pinned to production by the parity block in
// tests/invariants.domain.test.ts and the subset pin in tests/invariants.seeding.test.ts.

export const COLD_MID_LAYER_TYPES: ReadonlySet<GarmentType> = new Set([
  "sweater",
  "quarter-zip",
  "cardigan",
  "hoodie",
  "sweatshirt",
  "flannel",
  "overshirt",
]);

/** Focal same-type siblings whose seeded colors must stay perceptually distinct. */
export const FOCAL_SIBLING_TYPES: ReadonlySet<GarmentType> = new Set([
  "flannel",
  "short-sleeve-shirt",
  "sweater",
  "quarter-zip",
  "cardigan",
  "polo",
  "day-dress",
  "work-dress",
  "knit-top",
  "blouse",
  "overshirt",
]);

export const SUNGLASSES_FRAME_NAMES: ReadonlySet<string> = new Set([
  "Black",
  "Charcoal",
  "Dark Brown",
  "Chocolate Brown",
  "Espresso",
  "Tan",
]);

// Issue #132: the Burgundy-inclusive mirror below pairs with production
// STRICT_LEATHER_NAMES (garmentCoaching), NOT the five-tone
// garmentMaterials.LEATHER_TONE_NAMES (which pins to its own literal).
export const LEATHER_TONE_NAMES: ReadonlySet<string> = new Set([
  "Black",
  "Dark Brown",
  "Chocolate Brown",
  "Espresso",
  "Tan",
  "Burgundy",
]);

export const SUEDE_BELT_NAMES: ReadonlySet<string> = new Set([
  "Taupe",
  "Sand",
  "Stone",
  "Camel",
]);

export const CASUAL_TEXTILE_BELT_NAMES: ReadonlySet<string> = new Set([
  "Navy",
  "Dark Indigo",
  "Olive",
  "Khaki",
  "Charcoal",
]);

export const WATCH_METAL_BRACELET_NAMES: ReadonlySet<string> = new Set([
  "Brushed Steel",
  "Soft Gold",
]);

export const WATCH_SUEDE_STRAP_NAMES: ReadonlySet<string> = new Set([
  "Taupe",
  "Sand",
  "Stone",
]);

export const WATCH_CASUAL_STRAP_NAMES: ReadonlySet<string> = new Set([
  "Charcoal",
  "Navy",
  "Dark Indigo",
  "Slate Blue",
  "Olive",
  "Sage",
  "Khaki",
]);

export const WATCH_STRAP_ALLOWED_NAMES: ReadonlySet<string> = new Set([
  ...LEATHER_TONE_NAMES,
  ...WATCH_METAL_BRACELET_NAMES,
  ...WATCH_SUEDE_STRAP_NAMES,
  ...WATCH_CASUAL_STRAP_NAMES,
]);

export const FOOTWEAR_FIRST_FORBIDDEN: ReadonlySet<string> = new Set([
  "Sage",
  "Olive",
  "Light Blue",
  "Light Gray",
]);

export const PASTEL_SWATCH_NAMES: ReadonlySet<string> = new Set([
  "Cool Mint",
  "Powder Pink",
  "Soft Lavender",
  "Butter Yellow",
  "Soft Peach",
  "Pistachio",
  "Warm Aqua",
]);

export const CASUAL_EARTH_NAMES: ReadonlySet<string> = new Set([
  "Terracotta",
  "Rust",
  "Mustard",
  "Amber",
  "Ochre",
  "Coral",
  "Sand",
  "Khaki",
  "Camel",
]);

// Issue #66 curated set: names that read as suede/nubuck/textile footwear
// neutrals rather than smooth calfskin (triaged per brain.md #59 — a
// forbidden-set miss fails silently while an allowed-set miss fails loudly).
export const SUEDE_NEUTRAL_NAMES: ReadonlySet<string> = new Set([
  "Taupe",
  "Stone",
  "Sand",
  "Khaki",
  "Camel",
  "Oatmeal",
  "Warm Gray",
  "Light Gray",
  "Pewter",
]);

// Issue #66: notes tokens that identify a textile/suede finish on footwear.
export const FOOTWEAR_TEXTILE_TOKENS: readonly string[] = [
  "suede",
  "mesh",
  "nubuck",
];

// Tan's affinity list contains 'suede' (smooth-leather dominant), so it is a
// steering-eligible suede-affine neutral on the warm palettes.
export const SMOOTH_LEATHER_SUEDE_AFFINE: ReadonlySet<string> = new Set([
  "Tan",
]);

export const CORE_BOTTOM_TYPES: readonly GarmentType[] = ["jeans", "chinos"];

export const FOOTWEAR_TYPES: readonly GarmentType[] = [
  "sneakers",
  "boots",
  "loafers",
  "dress-shoes",
  "oxfords",
  "flats",
  "sandals",
  "heels",
];

export const NON_SNEAKER_FOOTWEAR_TYPES: readonly GarmentType[] =
  FOOTWEAR_TYPES.filter((type) => type !== "sneakers");

// Footwear types whose finish vocabulary is suede/textile-first (issue #66).
export const SUEDE_FIRST_FOOTWEAR_TYPES: readonly GarmentType[] = [
  "loafers",
  "flats",
  "sandals",
  "sneakers",
];
