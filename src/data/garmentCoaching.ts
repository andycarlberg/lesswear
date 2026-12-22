import type { Category, GarmentType } from "../types/wardrobe";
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

export const WATCH_CASE_ALLOWED_NAMES: ReadonlySet<string> = new Set([
  ...STRICT_LEATHER_NAMES,
  "Charcoal",
  "Navy",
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

export const LIGHT_BASE_NEUTRAL_NAMES: ReadonlySet<string> = new Set([
  "Taupe",
  "Stone",
  "Sand",
  "Khaki",
  "Camel",
  "Oatmeal",
  "Light Gray",
  "Warm Gray",
]);

export const LIGHT_MID_TWILL_NEUTRAL_NAMES: ReadonlySet<string> = new Set([
  ...LIGHT_BASE_NEUTRAL_NAMES,
  "Pewter",
]);

/**
 * Year-round heathered French-terry / fleece knit staples that read as
 * lounge-bottom fabric on BOTH `joggers` and `lounge-shorts`. Deliberately a
 * subset of `LIGHT_MID_TWILL_NEUTRAL_NAMES`, so every consumer must check
 * this knit set BEFORE the woven twill set; woven chino tones (Taupe, Khaki,
 * Sand, Tan, Camel) stay twill-only. Curated-set triage in the Issue #59
 * mold: which names read as knit vs woven is human judgment.
 */
export const LOUNGE_KNIT_LIGHT_NEUTRAL_NAMES: ReadonlySet<string> = new Set([
  "Light Gray",
  "Warm Gray",
  "Pewter",
  "Oatmeal",
]);

/**
 * Warm-weather lounge-shorts-only light neutral (#116): `Stone` is a flat
 * light greige that reads as heathered French terry on short summer shorts
 * (preserving the frozen mid-cool Warm lounge-shorts contract in
 * tests/itemDefaults.test.ts, which pins that lead on Stone) while
 * full-length cold-weather `joggers` defer it to the woven `common` tier
 * behind the dark-blue and earth-green canon (preserving the frozen mid-cool
 * Warm joggers contract on Olive). Disjoint from
 * `LOUNGE_KNIT_LIGHT_NEUTRAL_NAMES`; both are subsets of
 * `LIGHT_MID_TWILL_NEUTRAL_NAMES`. Per-type curated triage in the Issue #59 /
 * Issue #66 asymmetry mold: the two lounge silhouettes deliberately disagree
 * on one swatch name.
 */
export const WARM_LOUNGE_LIGHT_NEUTRAL_NAMES: ReadonlySet<string> = new Set([
  "Stone",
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

export const SHIRTING_BLUE_NAMES: ReadonlySet<string> = new Set([
  "Light Blue",
  "Sky Blue",
  "Dusty Blue",
  "Chambray Blue",
  "Ice Blue",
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

/** Four-tier retail shoppability and substrate affinity classification for a swatch on a garment. */
export type ShoppabilityTier = "forbidden" | "niche" | "common" | "canonical";

/** Evaluated shoppability tier and signed scoring weight for a `(GarmentType, ColorSwatch, ordinal)`. */
export interface ShoppabilityEvaluation {
  readonly tier: ShoppabilityTier;
  readonly score: number;
  /**
   * Ordinal-independent per-garment color-family priority rank (integer, lower
   * = higher priority) consumed as the tie-break by getCoachGarmentRotation
   * and getLoungeSwatchPool sorts. Computed once in
   * src/lib/seeding/shoppability.ts (issue #117): this replaces the former
   * duplicate getSecondaryTierBucket switch in styleCoach.ts.
   */
  readonly subTier: number;
}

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

/**
 * Accent hue-family retail fit tiers per garment type. Flannels are almost
 * always plaids stocked in wine/red, green, teal, and blue families — a solid
 * plum flannel is a rare retail find. Green shirting (sage/olive/forest
 * greens) is mainstream flannel retail, while solid teal flannels are rare,
 * so the green/teal family splits: teal flannel demotes to niche and teal
 * henley drops to common. Linen camp / short-sleeve shirts skew blue, teal,
 * sage, and earth. Pink pastels and corals are standard warm-weather retail
 * on camp/linen shirts and polos but rare as pink/coral henleys and solid
 * pink/coral flannels, which is why `pink-rose` splits from purple. Plum (and
 * purple generally) stays canonical retail stock on knitwear, tees, and
 * dresses, which is exactly why those types sit outside this table.
 */
export const ACCENT_HUE_FIT_TIER_BY_TYPE: Readonly<
  Partial<
    Record<GarmentType, Readonly<Record<AccentHueFamily, ShoppabilityTier>>>
  >
> = {
  flannel: {
    wine: "canonical",
    "pink-rose": "niche",
    purple: "niche",
    green: "common",
    teal: "niche",
    blue: "common",
    earth: "common",
    citrus: "niche",
  },
  "short-sleeve-shirt": {
    blue: "canonical",
    green: "canonical",
    teal: "canonical",
    wine: "common",
    "pink-rose": "common",
    purple: "niche",
    earth: "common",
    citrus: "common",
  },
  polo: {
    green: "canonical",
    teal: "canonical",
    blue: "canonical",
    earth: "common",
    citrus: "common",
    wine: "common",
    "pink-rose": "common",
    purple: "common",
  },
  henley: {
    green: "canonical",
    teal: "common",
    blue: "canonical",
    earth: "common",
    citrus: "common",
    wine: "common",
    "pink-rose": "niche",
    purple: "common",
  },
};

/** Signed weight a niche-family accent fit demotes to in `evaluateShoppability`. */
export const NICHE_ACCENT_FIT_SCORE = -1.0;

/**
 * OKLab lightness below which accent colors read as cold-weather textiles
 * (wool, flannel); warm-season garments lean lighter and airier.
 */
export const WARM_SEASON_DEEP_ACCENT_MAX_LIGHTNESS = 0.48;

/** Scored (never vetoed) penalty for deep accents on Warm-season garments. */
export const WARM_SEASON_DEEP_ACCENT_PENALTY = 2.0;

/** Minimum OKLab distance between same-type focal siblings in a seeded closet. */
export const SIBLING_DISTINCTNESS_MIN_OKLAB_DISTANCE = 0.08;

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
  "ocbd",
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
  "quarter-zip",
  "flannel",
  "hoodie",
  "sweatshirt",
  "turtleneck",
  "knit-top",
  "blouse",
  "henley",
  "short-sleeve-shirt",
  "polo",
  "ocbd",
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
