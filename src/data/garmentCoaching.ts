import type { Category, ColorValue, GarmentType } from "../types/wardrobe";
import { LEATHER_TONE_NAMES } from "./garmentMaterials";

/** Maximum number of vivid statement pieces recommended across a starter capsule. */
export const MAX_VIVID_ITEMS = 2;

/** Casual, top, layer, and accessory archetypes eligible for vivid statement colors. */
export const VIVID_ELIGIBLE_GARMENT_TYPES: ReadonlySet<GarmentType> = new Set([
  "crewneck-tee",
  "long-sleeve-tee",
  "tank-top",
  "knit-top",
  "blouse",
  "turtleneck",
  "polo",
  "day-dress",
  "hoodie",
  "sweatshirt",
  "sweater",
  "overshirt",
  "sneakers",
  "tote",
  "scarf",
]);

export const CORE_CALFSKIN_LEATHER_NAMES: ReadonlySet<string> =
  LEATHER_TONE_NAMES;

export const SUNGLASSES_FRAME_NAMES: ReadonlySet<string> = new Set([
  ...CORE_CALFSKIN_LEATHER_NAMES,
  "Charcoal",
]);

export const STRICT_LEATHER_NAMES: ReadonlySet<string> = new Set([
  ...CORE_CALFSKIN_LEATHER_NAMES,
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
  ...STRICT_LEATHER_NAMES,
  ...WATCH_METAL_BRACELET_NAMES,
  ...WATCH_SUEDE_STRAP_NAMES,
  ...WATCH_CASUAL_STRAP_NAMES,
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

export const CASUAL_EARTH_SUEDE_NAMES: ReadonlySet<string> = new Set([
  "Sand",
  "Khaki",
  "Camel",
]);

export const CASUAL_EARTH_NAMES: ReadonlySet<string> = new Set([
  "Terracotta",
  "Rust",
  "Mustard",
  "Amber",
  "Ochre",
  "Coral",
  ...CASUAL_EARTH_SUEDE_NAMES,
]);

export const LIGHT_MID_TWILL_NEUTRAL_NAMES: ReadonlySet<string> = new Set([
  "Taupe",
  "Stone",
  "Sand",
  "Khaki",
  "Camel",
  "Oatmeal",
  "Light Gray",
  "Warm Gray",
  "Pewter",
]);

export const SUEDE_NEUTRAL_NAMES: ReadonlySet<string> =
  LIGHT_MID_TWILL_NEUTRAL_NAMES;

export const WHITE_SWATCH_NAMES: ReadonlySet<string> = new Set([
  "Soft White",
  "Crisp White",
  "White",
  "Cream",
  "Ivory",
  "Off-White",
]);

export const DARK_BLUE_ANCHOR_NAMES: ReadonlySet<string> = new Set([
  "Navy",
  "Dark Indigo",
  "Slate Blue",
]);

export const DARK_NEUTRAL_FABRIC_NAMES: ReadonlySet<string> = new Set([
  "Black",
  "Charcoal",
  "Chocolate Brown",
  "Espresso",
]);

export const PURE_LEATHER_BROWN_NAMES: ReadonlySet<string> = new Set([
  "Dark Brown",
  "Tan",
]);

export const EARTH_GREEN_TWILL_NAMES: ReadonlySet<string> = new Set([
  "Olive",
  "Sage",
  "Pine Green",
  "Forest Green",
]);

export const FORMAL_SAFE_ACCENT_NAMES: ReadonlySet<string> = new Set([
  "Burgundy",
  "Plum",
  "Deep Teal",
  "Pine Green",
  "Forest Green",
  "Emerald",
  "Royal Blue",
  "Cobalt",
  "Crimson",
  "Violet",
]);

/** Retail hue families for accent-role swatches, grouped by how stores stock them. */
export type AccentHueFamily =
  | "wine"
  | "pink-rose"
  | "purple"
  | "green"
  | "teal"
  | "blue"
  | "earth"
  | "citrus";

/**
 * Maps accent-capable swatch display names to their retail hue family. Camel is
 * accent-capable in warm palettes and belongs to `earth`; Khaki is never
 * accent-role and is deliberately absent.
 */
export const ACCENT_HUE_FAMILY_BY_NAME: Readonly<
  Record<string, AccentHueFamily>
> = {
  Burgundy: "wine",
  Crimson: "wine",
  Plum: "purple",
  Violet: "purple",
  "Soft Lavender": "purple",
  "Powder Pink": "pink-rose",
  "Hyper Magenta": "pink-rose",
  Emerald: "green",
  "Pine Green": "green",
  "Forest Green": "green",
  Sage: "green",
  "Kelly Green": "green",
  Pistachio: "green",
  Olive: "green",
  "Dusty Teal": "teal",
  "Deep Teal": "teal",
  Teal: "teal",
  "Cool Mint": "teal",
  "Royal Blue": "blue",
  Cobalt: "blue",
  "Slate Blue": "blue",
  "Dusty Blue": "blue",
  "Electric Blue": "blue",
  "Vivid Cobalt": "blue",
  "Chambray Blue": "blue",
  "Bright Cyan": "blue",
  Terracotta: "earth",
  Rust: "earth",
  Mustard: "earth",
  Amber: "earth",
  Ochre: "earth",
  Camel: "earth",
  Coral: "pink-rose",
  "Acid Lime": "citrus",
  "Bright Tangerine": "citrus",
  "Sun Yellow": "citrus",
  "Butter Yellow": "citrus",
  "Soft Peach": "citrus",
};

/** Signed weight a niche-family accent fit demotes to in `evaluateGarmentColorFit` / `evaluateRetailAvailability`. */
export const NICHE_ACCENT_FIT_SCORE = -1.0;

/**
 * OKLab lightness below which accent colors read as cold-weather textiles
 * (wool, flannel); warm-season garments lean lighter and airier.
 */
export const WARM_SEASON_DEEP_ACCENT_MAX_LIGHTNESS = 0.48;

/** Scored (never vetoed) penalty for deep accents on Warm-season garments. */
export const WARM_SEASON_DEEP_ACCENT_PENALTY = 2.0;

/**
 * OKLab lightness at or above which accent colors read as pastel warm-season
 * fabric (airy shirting, light knits); cold-season garments lean heavier.
 * Sits in the OKLab gap between the lightest non-pastel accent (Dusty Blue,
 * L ≈ 0.68) and the true pastels (Warm Aqua, L ≈ 0.80), so mid-tone accents
 * like Sage, Mustard, or Amber never trip it.
 */
export const COLD_SEASON_PASTEL_ACCENT_MIN_LIGHTNESS = 0.78;

/** Scored (never vetoed) penalty for pastel accents on Cold-season garments. */
export const COLD_SEASON_PASTEL_ACCENT_PENALTY = 2.0;

/** Minimum OKLab distance between same-type focal siblings in a seeded closet. */
export const SIBLING_DISTINCTNESS_MIN_OKLAB_DISTANCE = 0.08;

/**
 * Scored penalty per depth-value rank step for Pass 4B repeat-capacity
 * candidates on repeatable basic tops. Sized to flip sandwich/co-wear
 * tie-breaks (each bounded near ±2) without overriding shoppability tiers.
 */
export const DEPTH_ALIGNED_REPEAT_PENALTY = 1.1;

/**
 * Ranks a swatch's catalog VALUE against the palette's depth characteristic
 * for basic-top repeat fallbacks. `light` palettes prefer light neutrals and
 * demote dark repeats; `dark` (deep) palettes prefer dark/mid neutrals over
 * light repeats; `mid` palettes keep a balanced spread (no ranking). Applied
 * only inside the Pass 4B repeat-capacity branch, so first-choice placement
 * and non-repeatable silhouettes are untouched.
 */
export const DEPTH_VALUE_RANK_BY_PALETTE_DEPTH: Readonly<
  Record<ColorValue, Readonly<Record<ColorValue, number>>>
> = {
  light: { light: 0, mid: 1, dark: 2 },
  mid: { light: 0, mid: 0, dark: 0 },
  dark: { dark: 0, mid: 0, light: 1 },
};

/** Scored penalty per near-duplicate same-type focal sibling pair. */
export const SIBLING_NEAR_DUPLICATE_PENALTY = 1.5;

export const OXBLOOD_SECONDARY_ALLOWED_TYPES: ReadonlySet<GarmentType> =
  new Set([
    "oxfords",
    "dress-shoes",
    "boots",
    "loafers",
    "flats",
    "watch",
    "belt",
  ]);

export const NAVY_TRIAD_TYPES: ReadonlySet<GarmentType> = new Set([
  "jeans",
  "blazer",
  "coat",
]);

export const PASS_1_PRIMARY_BOTTOM_TYPES: readonly GarmentType[] = [
  "jeans",
  "chinos",
  "trousers",
  "midi-skirt",
  "work-dress",
  "shorts",
];

export const PASS_1_ORDERED_TYPES: readonly GarmentType[] = [
  "jeans",
  "chinos",
  "trousers",
  "midi-skirt",
  "shorts",
  "leggings",
  "joggers",
  "lounge-shorts",
  "oxfords",
  "dress-shoes",
  "boots",
  "heels",
  "belt",
  "watch",
  "sneakers",
  "loafers",
  "flats",
  "sandals",
];

export const PASS_2_ORDERED_TYPES: readonly GarmentType[] = [
  "suit",
  "coat",
  "trench-coat",
  "blazer",
  "jacket",
];

export const PASS_3_ORDERED_TYPES: readonly GarmentType[] = [
  "dress-shirt",
  "button-down",
  "crewneck-tee",
  "long-sleeve-tee",
  "tank-top",
  "blouse",
  "polo",
  "short-sleeve-shirt",
];

export const PASS_4B_EXEMPT_UTILITY_TOP_TYPES: ReadonlySet<GarmentType> =
  new Set(["crewneck-tee", "long-sleeve-tee", "tank-top"]);

export const PASS_4B_ORDERED_TYPES: readonly GarmentType[] = [
  "overshirt",
  "sweater",
  "cardigan",
  "flannel",
  "hoodie",
  "sweatshirt",
  "turtleneck",
  "knit-top",
  "blouse",
  "short-sleeve-shirt",
  "polo",
  "button-down",
  "day-dress",
  "work-dress",
  "long-sleeve-tee",
  "tank-top",
  "crewneck-tee",
];

export const PASS_5_ORDERED_TYPES: readonly GarmentType[] = [
  "formal-dress",
  "tie",
  "pocket-square",
  "scarf",
  "clutch",
  "crossbody",
  "tote",
  "sling",
  "bag",
  "sunglasses",
];

export const PASS_5_ACCENT_ELIGIBLE_TYPES: ReadonlySet<GarmentType> = new Set([
  "tie",
  "pocket-square",
  "scarf",
  "clutch",
  "crossbody",
  "formal-dress",
]);

export const PASS_5_ALWAYS_ACCENT_TYPES: ReadonlySet<GarmentType> = new Set([
  "tie",
  "formal-dress",
  "clutch",
]);

export const BRIGHT_POP_CATEGORY_ORDER: readonly Category[] = [
  "Layers & Outerwear",
  "Base Tops",
  "Dresses & One-Pieces",
  "Shoes",
  "Accessories",
];

export const FLAGSHIP_OVERCOAT_LEAD_TYPES: ReadonlySet<GarmentType> = new Set([
  "coat",
  "trench-coat",
  "suit",
]);

export const LOUNGE_BOTTOM_TYPES: ReadonlySet<GarmentType> = new Set([
  "joggers",
  "lounge-shorts",
  "leggings",
]);

export const SOFT_SHOE_TYPES: ReadonlySet<GarmentType> = new Set([
  "loafers",
  "flats",
  "sandals",
]);

export const FORMAL_ACCESSORY_TYPES: ReadonlySet<GarmentType> = new Set([
  "tie",
  "pocket-square",
  "scarf",
]);

export const CARRY_AND_EVENING_ACCESSORY_TYPES: ReadonlySet<GarmentType> =
  new Set(["clutch", "crossbody", "tote", "bag", "sling"]);
