import {
  type ColorSwatch,
  GARMENT_CATEGORY_BY_TYPE,
  type GarmentType,
} from "../types/wardrobe";
import {
  FOOTWEAR_FIRST_FORBIDDEN_NAMES,
  isFootwearLeadAllowed,
  LEATHER_TONE_NAMES,
} from "./garmentMaterials";
import { CANONICAL_LEADS_BY_GARMENT_TYPE } from "./garmentShoppability";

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
  "sweater",
  "overshirt",
  "jacket",
  "sneakers",
  "tote",
  "scarf",
]);

const CORE_CALFSKIN_LEATHER_NAMES = LEATHER_TONE_NAMES;

const SUNGLASSES_FRAME_NAMES: ReadonlySet<string> = new Set([
  ...CORE_CALFSKIN_LEATHER_NAMES,
  "Charcoal",
]);

const STRICT_LEATHER_NAMES: ReadonlySet<string> = new Set([
  ...CORE_CALFSKIN_LEATHER_NAMES,
  "Burgundy",
]);

const WATCH_CASE_ALLOWED_NAMES: ReadonlySet<string> = new Set([
  ...STRICT_LEATHER_NAMES,
  "Charcoal",
  "Navy",
]);

const PASTEL_SWATCH_NAMES: ReadonlySet<string> = new Set([
  "Cool Mint",
  "Powder Pink",
  "Soft Lavender",
  "Butter Yellow",
  "Soft Peach",
  "Pistachio",
  "Warm Aqua",
]);

const CASUAL_EARTH_SUEDE_NAMES: ReadonlySet<string> = new Set([
  "Sand",
  "Khaki",
  "Camel",
]);

const CASUAL_EARTH_NAMES: ReadonlySet<string> = new Set([
  "Terracotta",
  "Rust",
  "Mustard",
  "Amber",
  "Ochre",
  "Coral",
  ...CASUAL_EARTH_SUEDE_NAMES,
]);

const LIGHT_MID_TWILL_NEUTRAL_NAMES: ReadonlySet<string> = new Set([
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

const SUEDE_NEUTRAL_NAMES = LIGHT_MID_TWILL_NEUTRAL_NAMES;

const WHITE_SWATCH_NAMES: ReadonlySet<string> = new Set([
  "Soft White",
  "Crisp White",
  "White",
  "Cream",
  "Ivory",
  "Off-White",
]);

const SHIRTING_BLUE_NAMES: ReadonlySet<string> = new Set([
  "Light Blue",
  "Sky Blue",
  "Dusty Blue",
  "Chambray Blue",
  "Ice Blue",
]);

const DARK_BLUE_ANCHOR_NAMES: ReadonlySet<string> = new Set([
  "Navy",
  "Dark Indigo",
  "Slate Blue",
]);

const DARK_NEUTRAL_FABRIC_NAMES: ReadonlySet<string> = new Set([
  "Black",
  "Charcoal",
  "Chocolate Brown",
  "Espresso",
]);

const PURE_LEATHER_BROWN_NAMES: ReadonlySet<string> = new Set([
  "Dark Brown",
  "Tan",
]);

const EARTH_GREEN_TWILL_NAMES: ReadonlySet<string> = new Set([
  "Olive",
  "Sage",
  "Pine Green",
  "Forest Green",
]);

const FORMAL_SAFE_ACCENT_NAMES: ReadonlySet<string> = new Set([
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

/** Returns whether a swatch name represents pure leather brown tones (`Dark Brown` or `Tan`). */
export function isPureLeatherBrownName(name: string): boolean {
  return PURE_LEATHER_BROWN_NAMES.has(name);
}

/** Returns whether a swatch name represents earth-green twill tones (`Olive`, `Sage`, `Pine Green`, `Forest Green`). */
export function isEarthGreenTwillName(name: string): boolean {
  return EARTH_GREEN_TWILL_NAMES.has(name);
}

/** Four-tier retail shoppability and substrate affinity classification for a swatch on a garment. */
export type ShoppabilityTier = "forbidden" | "niche" | "common" | "canonical";

/** Evaluated shoppability tier and signed scoring weight for a `(GarmentType, ColorSwatch, ordinal)`. */
export interface ShoppabilityEvaluation {
  readonly tier: ShoppabilityTier;
  readonly score: number;
}

const FORBIDDEN_EVALUATION: ShoppabilityEvaluation = {
  tier: "forbidden",
  score: Number.NEGATIVE_INFINITY,
};

function shoppability(
  tier: ShoppabilityTier,
  score: number,
): ShoppabilityEvaluation {
  return { tier, score };
}

function evaluateStrictLeather(
  name: string,
  coreScore: number,
): ShoppabilityEvaluation | null {
  if (!STRICT_LEATHER_NAMES.has(name)) {
    return null;
  }
  return shoppability(
    "canonical",
    CORE_CALFSKIN_LEATHER_NAMES.has(name) ? coreScore : 1.6,
  );
}

function evaluateEveningPieceShoppability(
  type: "formal-dress" | "clutch",
  swatch: ColorSwatch,
): ShoppabilityEvaluation {
  const { name } = swatch;
  if (
    swatch.isStatement === true ||
    PASTEL_SWATCH_NAMES.has(name) ||
    CASUAL_EARTH_NAMES.has(name)
  ) {
    return FORBIDDEN_EVALUATION;
  }
  if (FORMAL_SAFE_ACCENT_NAMES.has(name)) {
    return shoppability("canonical", 2.6);
  }
  if (DARK_BLUE_ANCHOR_NAMES.has(name)) {
    return shoppability("canonical", 2.5);
  }
  if (DARK_NEUTRAL_FABRIC_NAMES.has(name)) {
    return shoppability("canonical", 2.4);
  }
  if (
    type === "clutch" &&
    CORE_CALFSKIN_LEATHER_NAMES.has(name) &&
    !CASUAL_EARTH_NAMES.has(name)
  ) {
    return shoppability("common", 1.4);
  }
  return shoppability("niche", -1.2);
}

function evaluateFootwearShoppability(
  type:
    | "oxfords"
    | "dress-shoes"
    | "boots"
    | "heels"
    | "loafers"
    | "flats"
    | "sandals"
    | "sneakers",
  swatch: ColorSwatch,
  ordinal: number,
): ShoppabilityEvaluation {
  const { name, role } = swatch;
  const isStatement = swatch.isStatement === true;

  switch (type) {
    case "oxfords":
    case "dress-shoes": {
      const idx = CANONICAL_LEADS_BY_GARMENT_TYPE[type]?.indexOf(name) ?? -1;
      if (idx !== -1) {
        return shoppability(
          "canonical",
          3.4 - idx * 0.12 + (name === "Burgundy" ? -0.9 : 0),
        );
      }
      if (name === "Tan" && ordinal >= 1) {
        return shoppability("common", 1.2);
      }
      return FORBIDDEN_EVALUATION;
    }
    case "boots":
      return evaluateStrictLeather(name, 3.5) ?? FORBIDDEN_EVALUATION;
    case "heels": {
      const strictLeather = evaluateStrictLeather(name, 3.2);
      if (strictLeather) {
        return strictLeather;
      }
      if (
        ordinal >= 1 &&
        SUEDE_NEUTRAL_NAMES.has(name) &&
        !FOOTWEAR_FIRST_FORBIDDEN_NAMES.has(name)
      ) {
        return shoppability("common", 1.0);
      }
      return FORBIDDEN_EVALUATION;
    }
    case "loafers":
    case "flats":
    case "sandals": {
      if (
        role === "accent" ||
        isStatement ||
        FOOTWEAR_FIRST_FORBIDDEN_NAMES.has(name)
      ) {
        return ordinal >= 1 && name === "Burgundy"
          ? shoppability("common", 0.9)
          : FORBIDDEN_EVALUATION;
      }
      const isEligibleSuede =
        (SUEDE_NEUTRAL_NAMES.has(name) || name === "Tan") &&
        !CASUAL_EARTH_SUEDE_NAMES.has(name);
      if (ordinal <= 0) {
        if (isEligibleSuede) {
          return shoppability("canonical", 4.2);
        }
        return CORE_CALFSKIN_LEATHER_NAMES.has(name)
          ? shoppability("canonical", 1.6)
          : FORBIDDEN_EVALUATION;
      }
      return isEligibleSuede ||
        STRICT_LEATHER_NAMES.has(name) ||
        SUEDE_NEUTRAL_NAMES.has(name)
        ? shoppability("canonical", 1.8)
        : FORBIDDEN_EVALUATION;
    }
    case "sneakers":
      if (!isFootwearLeadAllowed(name, "sneakers")) {
        return FORBIDDEN_EVALUATION;
      }
      if (WHITE_SWATCH_NAMES.has(name)) {
        return shoppability("canonical", ordinal <= 0 ? 4.8 : 2.2);
      }
      if (SUEDE_NEUTRAL_NAMES.has(name)) {
        return shoppability("canonical", 2.3);
      }
      if (
        DARK_BLUE_ANCHOR_NAMES.has(name) ||
        DARK_NEUTRAL_FABRIC_NAMES.has(name) ||
        CORE_CALFSKIN_LEATHER_NAMES.has(name)
      ) {
        return shoppability("common", 1.0);
      }
      if (isStatement) {
        return shoppability("common", 0.7);
      }
      return shoppability("niche", -0.6);
  }
}

function evaluateAccessoryShoppability(
  type:
    | "belt"
    | "watch"
    | "sunglasses"
    | "clutch"
    | "tie"
    | "pocket-square"
    | "bag"
    | "tote"
    | "crossbody"
    | "sling",
  swatch: ColorSwatch,
  ordinal: number,
): ShoppabilityEvaluation {
  const { name, role } = swatch;
  const isStatement = swatch.isStatement === true;

  switch (type) {
    case "belt":
      return evaluateStrictLeather(name, 3.5) ?? FORBIDDEN_EVALUATION;
    case "watch":
      if (ordinal <= 0) {
        return evaluateStrictLeather(name, 3.5) ?? FORBIDDEN_EVALUATION;
      }
      return WATCH_CASE_ALLOWED_NAMES.has(name)
        ? shoppability(
            "canonical",
            CORE_CALFSKIN_LEATHER_NAMES.has(name) ? 2.4 : 1.6,
          )
        : FORBIDDEN_EVALUATION;
    case "sunglasses":
      return SUNGLASSES_FRAME_NAMES.has(name)
        ? shoppability("canonical", name !== "Tan" ? 2.8 : 1.5)
        : FORBIDDEN_EVALUATION;
    case "clutch":
      return evaluateEveningPieceShoppability("clutch", swatch);
    case "tie":
    case "pocket-square":
      if (
        isStatement ||
        (ordinal < 2 &&
          (PASTEL_SWATCH_NAMES.has(name) || CASUAL_EARTH_NAMES.has(name)))
      ) {
        return FORBIDDEN_EVALUATION;
      }
      if (type === "pocket-square" && WHITE_SWATCH_NAMES.has(name)) {
        return shoppability("canonical", 3.6);
      }
      if (
        FORMAL_SAFE_ACCENT_NAMES.has(name) ||
        DARK_BLUE_ANCHOR_NAMES.has(name) ||
        DARK_NEUTRAL_FABRIC_NAMES.has(name)
      ) {
        return shoppability("canonical", 2.3);
      }
      if (SHIRTING_BLUE_NAMES.has(name)) {
        return shoppability("common", 1.4);
      }
      if (PASTEL_SWATCH_NAMES.has(name) || CASUAL_EARTH_NAMES.has(name)) {
        return shoppability("niche", -0.8);
      }
      return shoppability("common", 0.7);
    case "bag":
    case "tote":
    case "crossbody":
    case "sling":
      if (PASTEL_SWATCH_NAMES.has(name) || WHITE_SWATCH_NAMES.has(name)) {
        return shoppability("niche", -1.0);
      }
      if (
        CORE_CALFSKIN_LEATHER_NAMES.has(name) ||
        DARK_BLUE_ANCHOR_NAMES.has(name) ||
        DARK_NEUTRAL_FABRIC_NAMES.has(name) ||
        EARTH_GREEN_TWILL_NAMES.has(name) ||
        name === "Taupe" ||
        name === "Stone" ||
        name === "Khaki" ||
        name === "Camel"
      ) {
        return shoppability("canonical", 2.3);
      }
      if (
        name === "Burgundy" ||
        (role === "accent" && (type === "crossbody" || type === "tote"))
      ) {
        return shoppability("common", 1.6);
      }
      return shoppability("common", 0.6);
  }
}

function evaluateBottomShoppability(
  type:
    | "jeans"
    | "chinos"
    | "shorts"
    | "trousers"
    | "midi-skirt"
    | "joggers"
    | "leggings"
    | "lounge-shorts",
  swatch: ColorSwatch,
  ordinal: number,
): ShoppabilityEvaluation {
  const { name, role } = swatch;
  const isStatement = swatch.isStatement === true;

  if (role === "accent" || isStatement || PASTEL_SWATCH_NAMES.has(name)) {
    return FORBIDDEN_EVALUATION;
  }

  switch (type) {
    case "jeans":
      if (
        PURE_LEATHER_BROWN_NAMES.has(name) ||
        EARTH_GREEN_TWILL_NAMES.has(name)
      ) {
        return FORBIDDEN_EVALUATION;
      }
      if (DARK_BLUE_ANCHOR_NAMES.has(name)) {
        return shoppability("canonical", ordinal <= 0 ? 4.2 : 2.5);
      }
      if (name === "Black" || name === "Charcoal") {
        return shoppability("canonical", 2.5);
      }
      if (name === "Chocolate Brown" || name === "Espresso") {
        return shoppability("common", 1.5);
      }
      if (
        WHITE_SWATCH_NAMES.has(name) ||
        name === "Stone" ||
        name === "Light Gray" ||
        name === "Sand" ||
        name === "Taupe"
      ) {
        return ordinal >= 2
          ? shoppability("common", 1.3)
          : shoppability("niche", -0.8);
      }
      return FORBIDDEN_EVALUATION;
    case "chinos":
    case "shorts":
      if (name === "Dark Brown" || WHITE_SWATCH_NAMES.has(name)) {
        return FORBIDDEN_EVALUATION;
      }
      if (LIGHT_MID_TWILL_NEUTRAL_NAMES.has(name)) {
        return shoppability("canonical", 2.8);
      }
      if (EARTH_GREEN_TWILL_NAMES.has(name) || name === "Tan") {
        return shoppability("canonical", 2.4);
      }
      if (DARK_BLUE_ANCHOR_NAMES.has(name)) {
        return shoppability("canonical", 2.1);
      }
      if (DARK_NEUTRAL_FABRIC_NAMES.has(name)) {
        return shoppability("common", 1.3);
      }
      return shoppability("niche", -0.9);
    case "trousers":
    case "midi-skirt":
      if (WHITE_SWATCH_NAMES.has(name)) {
        return FORBIDDEN_EVALUATION;
      }
      if (DARK_NEUTRAL_FABRIC_NAMES.has(name)) {
        return shoppability("canonical", ordinal <= 0 ? 3.5 : 2.3);
      }
      if (DARK_BLUE_ANCHOR_NAMES.has(name)) {
        return shoppability("canonical", 2.6);
      }
      if (
        LIGHT_MID_TWILL_NEUTRAL_NAMES.has(name) ||
        EARTH_GREEN_TWILL_NAMES.has(name)
      ) {
        return shoppability("common", 1.6);
      }
      return shoppability("niche", -0.8);
    case "joggers":
    case "leggings":
    case "lounge-shorts":
      if (
        PURE_LEATHER_BROWN_NAMES.has(name) ||
        WHITE_SWATCH_NAMES.has(name) ||
        name === "Sky Blue"
      ) {
        return FORBIDDEN_EVALUATION;
      }
      if (type === "leggings") {
        if (
          DARK_NEUTRAL_FABRIC_NAMES.has(name) ||
          DARK_BLUE_ANCHOR_NAMES.has(name)
        ) {
          return shoppability("canonical", 2.8);
        }
        if (
          EARTH_GREEN_TWILL_NAMES.has(name) ||
          name === "Taupe" ||
          name === "Pewter"
        ) {
          return shoppability("common", 1.5);
        }
        return shoppability("niche", -0.5);
      }
      if (
        LIGHT_MID_TWILL_NEUTRAL_NAMES.has(name) ||
        DARK_BLUE_ANCHOR_NAMES.has(name) ||
        DARK_NEUTRAL_FABRIC_NAMES.has(name) ||
        EARTH_GREEN_TWILL_NAMES.has(name)
      ) {
        return shoppability("canonical", 2.2);
      }
      return shoppability("niche", -0.5);
  }
}

function evaluateOuterAndTailoringShoppability(
  type: "coat" | "trench-coat" | "overshirt" | "suit" | "blazer" | "jacket",
  swatch: ColorSwatch,
  ordinal: number,
): ShoppabilityEvaluation {
  const { name, role } = swatch;
  const isStatement = swatch.isStatement === true;

  switch (type) {
    case "coat":
    case "trench-coat": {
      const idx = CANONICAL_LEADS_BY_GARMENT_TYPE[type]?.indexOf(name) ?? -1;
      if (idx !== -1) {
        return shoppability(
          "canonical",
          ordinal <= 0 ? 4.8 - idx * 0.22 : 2.2 - idx * 0.08,
        );
      }
      return FORBIDDEN_EVALUATION;
    }
    case "overshirt": {
      const idx = CANONICAL_LEADS_BY_GARMENT_TYPE[type]?.indexOf(name) ?? -1;
      if (idx !== -1) {
        return shoppability("canonical", 2.8 - idx * 0.1);
      }
      if (isStatement) {
        return shoppability("common", 0.6);
      }
      if (ordinal >= 1 && WHITE_SWATCH_NAMES.has(name)) {
        return shoppability("niche", -0.8);
      }
      return FORBIDDEN_EVALUATION;
    }
    case "suit":
      if (
        isStatement ||
        PASTEL_SWATCH_NAMES.has(name) ||
        CASUAL_EARTH_NAMES.has(name) ||
        role === "accent"
      ) {
        return FORBIDDEN_EVALUATION;
      }
      if (
        name === "Charcoal" ||
        name === "Espresso" ||
        name === "Chocolate Brown" ||
        name === "Black"
      ) {
        return shoppability("canonical", 3.6);
      }
      if (name === "Navy" || name === "Dark Indigo") {
        return shoppability("canonical", 3.3);
      }
      if (
        LIGHT_MID_TWILL_NEUTRAL_NAMES.has(name) ||
        name === "Slate Blue" ||
        EARTH_GREEN_TWILL_NAMES.has(name)
      ) {
        return ordinal <= 0
          ? shoppability("niche", -0.5)
          : shoppability("common", 1.2);
      }
      return shoppability("niche", -1.0);
    case "blazer":
      if (
        role === "accent" ||
        isStatement ||
        PASTEL_SWATCH_NAMES.has(name) ||
        WHITE_SWATCH_NAMES.has(name)
      ) {
        return FORBIDDEN_EVALUATION;
      }
      if (DARK_BLUE_ANCHOR_NAMES.has(name)) {
        return shoppability("canonical", 3.4);
      }
      if (
        DARK_NEUTRAL_FABRIC_NAMES.has(name) ||
        LIGHT_MID_TWILL_NEUTRAL_NAMES.has(name) ||
        EARTH_GREEN_TWILL_NAMES.has(name)
      ) {
        return shoppability("canonical", 2.1);
      }
      return shoppability("niche", -0.6);
    case "jacket":
      if (PASTEL_SWATCH_NAMES.has(name) || WHITE_SWATCH_NAMES.has(name)) {
        return FORBIDDEN_EVALUATION;
      }
      if (isStatement) {
        return shoppability("common", 0.9);
      }
      if (role === "accent") {
        return shoppability("niche", -1.0);
      }
      if (name === "Dark Brown") {
        return shoppability("niche", -0.3);
      }
      if (
        EARTH_GREEN_TWILL_NAMES.has(name) ||
        name === "Taupe" ||
        name === "Khaki" ||
        name === "Stone" ||
        name === "Tan" ||
        name === "Camel" ||
        DARK_BLUE_ANCHOR_NAMES.has(name) ||
        DARK_NEUTRAL_FABRIC_NAMES.has(name)
      ) {
        return shoppability("canonical", 2.4);
      }
      if (LIGHT_MID_TWILL_NEUTRAL_NAMES.has(name)) {
        return shoppability("common", 1.5);
      }
      return shoppability("niche", -0.6);
  }
}

/** Retail hue families for accent-role swatches, grouped by how stores stock them. */
export type AccentHueFamily =
  | "wine"
  | "purple-rose"
  | "teal-green"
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
  Plum: "purple-rose",
  Violet: "purple-rose",
  "Soft Lavender": "purple-rose",
  "Powder Pink": "purple-rose",
  "Hyper Magenta": "purple-rose",
  "Dusty Teal": "teal-green",
  "Deep Teal": "teal-green",
  Teal: "teal-green",
  Emerald: "teal-green",
  "Pine Green": "teal-green",
  "Forest Green": "teal-green",
  Sage: "teal-green",
  "Kelly Green": "teal-green",
  Pistachio: "teal-green",
  Olive: "teal-green",
  "Cool Mint": "teal-green",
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
  Coral: "earth",
  "Acid Lime": "citrus",
  "Bright Tangerine": "citrus",
  "Sun Yellow": "citrus",
  "Butter Yellow": "citrus",
  "Soft Peach": "citrus",
};

/**
 * Accent hue-family retail fit tiers per garment type. Flannels are almost
 * always plaids stocked in wine/red, green/teal, and blue families — a solid
 * plum flannel is a rare retail find. Linen camp / short-sleeve shirts skew
 * blue, teal, sage, and earth. Plum (and purple generally) stays canonical
 * retail stock on knitwear, tees, and dresses, which is exactly why those
 * types sit outside this table.
 */
const ACCENT_HUE_FIT_TIER_BY_TYPE: Readonly<
  Partial<
    Record<GarmentType, Readonly<Record<AccentHueFamily, ShoppabilityTier>>>
  >
> = {
  flannel: {
    wine: "canonical",
    "teal-green": "common",
    blue: "common",
    earth: "common",
    "purple-rose": "niche",
    citrus: "niche",
  },
  "short-sleeve-shirt": {
    blue: "canonical",
    "teal-green": "canonical",
    wine: "common",
    earth: "common",
    citrus: "common",
    "purple-rose": "niche",
  },
  polo: {
    "teal-green": "canonical",
    blue: "canonical",
    earth: "common",
    citrus: "common",
    wine: "common",
    "purple-rose": "common",
  },
  henley: {
    "teal-green": "canonical",
    blue: "canonical",
    earth: "common",
    citrus: "common",
    wine: "common",
    "purple-rose": "common",
  },
};

/**
 * Returns the accent hue-family retail fit tier for a `(GarmentType, swatch
 * name)` pair, or `undefined` when either the garment type has no fit table
 * (tees, knitwear, quarter-zips, dresses stay canonical for every family) or
 * the swatch name has no hue-family entry.
 */
export function getAccentHueFitTier(
  type: GarmentType,
  swatchName: string,
): ShoppabilityTier | undefined {
  const familyTiers = ACCENT_HUE_FIT_TIER_BY_TYPE[type];
  if (familyTiers === undefined) {
    return undefined;
  }
  const family = ACCENT_HUE_FAMILY_BY_NAME[swatchName];
  return family === undefined ? undefined : familyTiers[family];
}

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

/**
 * Evaluates palette-independent retail shoppability and substrate affinity for a
 * `(GarmentType, ColorSwatch, ordinal)` triple.
 */
export function evaluateShoppability(
  type: GarmentType,
  swatch: ColorSwatch,
  ordinal = 0,
): ShoppabilityEvaluation {
  const evaluation = evaluateBaseShoppability(type, swatch, ordinal);
  // Accent hue-family retail fit: a niche-family accent (a solid plum flannel,
  // a citrus plaid) demotes to niche. Never raises a tier — common/canonical
  // family fits leave the substrate evaluation untouched, and forbidden
  // always wins.
  if (
    swatch.role === "accent" &&
    evaluation.tier !== "forbidden" &&
    getAccentHueFitTier(type, swatch.name) === "niche"
  ) {
    return shoppability("niche", NICHE_ACCENT_FIT_SCORE);
  }
  return evaluation;
}

/** Substrate-and-category shoppability before accent hue-family fit demotion. */
function evaluateBaseShoppability(
  type: GarmentType,
  swatch: ColorSwatch,
  ordinal = 0,
): ShoppabilityEvaluation {
  const { name, role } = swatch;
  const isStatement = swatch.isStatement === true;

  if (
    isStatement &&
    (!VIVID_ELIGIBLE_GARMENT_TYPES.has(type) ||
      GARMENT_CATEGORY_BY_TYPE[type] === "Bottoms")
  ) {
    return FORBIDDEN_EVALUATION;
  }

  switch (type) {
    case "oxfords":
    case "dress-shoes":
    case "boots":
    case "heels":
    case "loafers":
    case "flats":
    case "sandals":
    case "sneakers":
      return evaluateFootwearShoppability(type, swatch, ordinal);
    case "belt":
    case "watch":
    case "sunglasses":
    case "clutch":
    case "tie":
    case "pocket-square":
    case "bag":
    case "tote":
    case "crossbody":
    case "sling":
      return evaluateAccessoryShoppability(type, swatch, ordinal);
    case "jeans":
    case "chinos":
    case "shorts":
    case "trousers":
    case "midi-skirt":
    case "joggers":
    case "leggings":
    case "lounge-shorts":
      return evaluateBottomShoppability(type, swatch, ordinal);
    case "coat":
    case "trench-coat":
    case "overshirt":
    case "suit":
    case "blazer":
    case "jacket":
      return evaluateOuterAndTailoringShoppability(type, swatch, ordinal);
    case "formal-dress":
      return evaluateEveningPieceShoppability("formal-dress", swatch);
    case "dress-shirt":
      if (WHITE_SWATCH_NAMES.has(name)) {
        return shoppability("canonical", 3.6);
      }
      if (SHIRTING_BLUE_NAMES.has(name)) {
        return shoppability("canonical", 2.4);
      }
      if (
        name === "Light Gray" ||
        name === "Stone" ||
        name === "Warm Gray" ||
        name === "Sand" ||
        name === "Oatmeal"
      ) {
        return shoppability("common", 0.8);
      }
      return FORBIDDEN_EVALUATION;
    case "flannel":
    case "quarter-zip":
      if (
        isStatement ||
        (ordinal <= 0 &&
          (PASTEL_SWATCH_NAMES.has(name) ||
            (type === "flannel" && CASUAL_EARTH_NAMES.has(name))))
      ) {
        return FORBIDDEN_EVALUATION;
      }
      if (PURE_LEATHER_BROWN_NAMES.has(name)) {
        return shoppability("niche", -1.0);
      }
      if (WHITE_SWATCH_NAMES.has(name)) {
        return shoppability("niche", -1.2);
      }
      if (type === "quarter-zip" && SHIRTING_BLUE_NAMES.has(name)) {
        return shoppability("common", 1.0);
      }
      return shoppability("canonical", 2.2);
    case "hoodie":
      if (PURE_LEATHER_BROWN_NAMES.has(name)) {
        return shoppability("niche", -1.0);
      }
      if (WHITE_SWATCH_NAMES.has(name)) {
        return shoppability("niche", -1.2);
      }
      if (SHIRTING_BLUE_NAMES.has(name) && !PASTEL_SWATCH_NAMES.has(name)) {
        return shoppability("common", 1.1);
      }
      return shoppability("canonical", 2.3);
    case "sweater":
    case "cardigan":
      if (PURE_LEATHER_BROWN_NAMES.has(name)) {
        return shoppability("niche", -0.9);
      }
      if (WHITE_SWATCH_NAMES.has(name)) {
        return shoppability("common", 0.9);
      }
      if (
        type === "cardigan" &&
        SHIRTING_BLUE_NAMES.has(name) &&
        !PASTEL_SWATCH_NAMES.has(name)
      ) {
        return shoppability("common", 1.1);
      }
      return shoppability("canonical", 2.3);
    case "crewneck-tee":
    case "long-sleeve-tee":
    case "tank-top":
      if (name === "Dark Brown") {
        return shoppability("niche", -1.0);
      }
      if (WHITE_SWATCH_NAMES.has(name)) {
        return shoppability("canonical", ordinal <= 0 ? 3.4 : 2.1);
      }
      return shoppability("canonical", 2.1);
    case "day-dress":
      if (PURE_LEATHER_BROWN_NAMES.has(name)) {
        return shoppability("niche", -1.0);
      }
      if (DARK_NEUTRAL_FABRIC_NAMES.has(name)) {
        return shoppability("common", 1.2);
      }
      return shoppability("canonical", 2.3);
    case "work-dress":
      if (
        PASTEL_SWATCH_NAMES.has(name) ||
        isStatement ||
        WHITE_SWATCH_NAMES.has(name)
      ) {
        return shoppability("niche", -1.2);
      }
      if (name === "Dark Brown") {
        return shoppability("niche", -1.0);
      }
      return shoppability("canonical", 2.2);
    case "ocbd":
    case "button-down":
      if (isStatement || PURE_LEATHER_BROWN_NAMES.has(name)) {
        return FORBIDDEN_EVALUATION;
      }
      if (WHITE_SWATCH_NAMES.has(name)) {
        return shoppability("canonical", ordinal <= 0 ? 3.6 : 2.6);
      }
      if (SHIRTING_BLUE_NAMES.has(name)) {
        return shoppability("canonical", 3.0);
      }
      if (
        LIGHT_MID_TWILL_NEUTRAL_NAMES.has(name) ||
        EARTH_GREEN_TWILL_NAMES.has(name)
      ) {
        return shoppability("common", 1.5);
      }
      if (role === "accent" && ordinal >= 2) {
        return shoppability("common", 1.1);
      }
      return shoppability("niche", -0.6);
    default:
      if (name === "Dark Brown") {
        return shoppability("niche", -1.0);
      }
      return shoppability("canonical", 2.1);
  }
}
