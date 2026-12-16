import {
  type ColorSwatch,
  type DressTier,
  GARMENT_CATEGORY_BY_TYPE,
  type GarmentType,
  type StarterRoutine,
  type TierCoverage,
  type WardrobeItem,
  type WardrobeTrack,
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
const CO_WEARABLE_ZONE_PAIRS: ReadonlySet<string> = new Set([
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

/** Returns whether two garment silhouettes can physically layer or co-wear in one outfit. */
export function areZonesCoWearable(
  typeA: GarmentType,
  typeB: GarmentType,
): boolean {
  if (typeA === typeB) {
    return false;
  }

  if (typeA === "suit" || typeB === "suit") {
    const other = typeA === "suit" ? typeB : typeA;
    const otherZone = GARMENT_ZONE_BY_TYPE[other];
    return (
      other === "coat" ||
      other === "trench-coat" ||
      otherZone === "base-top" ||
      otherZone === "footwear"
    );
  }

  if (
    (typeA === "overshirt" && typeB === "jacket") ||
    (typeA === "jacket" && typeB === "overshirt") ||
    (typeA === "hoodie" && typeB === "blazer") ||
    (typeA === "blazer" && typeB === "hoodie")
  ) {
    return false;
  }

  const zoneA = GARMENT_ZONE_BY_TYPE[typeA];
  const zoneB = GARMENT_ZONE_BY_TYPE[typeB];
  if (zoneA === "outer-shell" && zoneB === "outer-shell") {
    return false;
  }

  const key = zoneA < zoneB ? `${zoneA}|${zoneB}` : `${zoneB}|${zoneA}`;
  return CO_WEARABLE_ZONE_PAIRS.has(key);
}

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

/** Outward social-visibility weighting per dress tier for accent ROI allocation. */
export const SOCIAL_TIER_WEIGHT: Readonly<Record<DressTier, number>> = {
  lounge: 0.08,
  everyday: 0.75,
  "smart-casual": 1.0,
  "business-casual": 0.72,
  formal: 0.45,
};

/** Returns the outward focal-piece accent multiplier for a `(GarmentType, ordinal)` slot. */
export function getFocalMultiplier(type: GarmentType, ordinal: number): number {
  switch (type) {
    case "sweater":
      return ordinal <= 0 ? 1.15 : 0.88;
    case "knit-top":
      return ordinal <= 0 ? 1.0 : 0.88;
    case "flannel":
      return ordinal <= 0 ? 1.02 : 0.9;
    case "short-sleeve-shirt":
      return ordinal <= 0 ? 0.8 : 1.05;
    case "day-dress":
      return ordinal <= 0 ? 0.95 : 1.0;
    case "blouse":
      return ordinal <= 0 ? 0.88 : 0.98;
    case "cardigan":
      return ordinal <= 0 ? 0.86 : 0.78;
    case "henley":
      return 0.92;
    case "scarf":
      return 0.95;
    case "polo":
      return ordinal <= 0 ? 0.5 : 0.9;
    case "quarter-zip":
      return ordinal <= 0 ? 0.6 : 0.78;
    case "turtleneck":
      return ordinal <= 0 ? 0.45 : 0.8;
    case "crewneck-tee":
      return ordinal >= 2 ? (ordinal === 3 ? 0.74 : 0.55) : 0;
    case "long-sleeve-tee":
      return ordinal >= 1 ? 0.65 : 0;
    case "tank-top":
      return ordinal >= 1 ? 0.6 : 0;
    case "ocbd":
    case "button-down":
      return ordinal >= 2 ? 0.48 : 0;
    case "hoodie":
      return ordinal >= 1 ? 0.42 : 0;
    case "work-dress":
      return ordinal >= 1 ? 0.65 : 0;
    default:
      return 0;
  }
}

/** Interchangeable functional garment pools allocated by the silhouette coach. */
export type FunctionalPoolId =
  | "knitwear"
  | "cold-casual-tops"
  | "lounge-bottoms";

/** Functional schedule output separating fixed silhouette counts from interchangeable pool totals. */
export interface FunctionalScheduleDemand {
  readonly fixedCounts: Readonly<Record<GarmentType, number>>;
  readonly poolTotals: Readonly<Record<FunctionalPoolId, number>>;
}

/** Nominal days covered per routine tier coverage option. */
export const COVERAGE_DAYS_BY_TIER: Readonly<Record<TierCoverage, number>> = {
  never: 0,
  rarely: 1,
  "1-2-days": 2,
  "3-5-days": 5,
  "7-10-days": 9,
  "2-weeks": 14,
};

export interface CoachPoolSpec {
  readonly id: FunctionalPoolId;
  readonly types: readonly GarmentType[];
}

export function getActiveCoachPools(
  demand: FunctionalScheduleDemand,
  routine: StarterRoutine,
  track: WardrobeTrack,
): readonly CoachPoolSpec[] {
  const l = COVERAGE_DAYS_BY_TIER[routine.coverage.lounge];
  const e = COVERAGE_DAYS_BY_TIER[routine.coverage.everyday];
  const s = COVERAGE_DAYS_BY_TIER[routine.coverage["smart-casual"]];
  const b = COVERAGE_DAYS_BY_TIER[routine.coverage["business-casual"]];

  switch (track) {
    case "menswear": {
      const hasUtilityFloor =
        demand.fixedCounts["crewneck-tee"] >= 3 && e >= 2 && s >= 2 && l <= e;
      return [
        {
          id: "knitwear",
          types:
            b >= 1
              ? ["sweater", "quarter-zip", "cardigan"]
              : ["sweater", "cardigan", "quarter-zip"],
        },
        {
          id: "cold-casual-tops",
          types: hasUtilityFloor
            ? ["henley", "long-sleeve-tee"]
            : ["long-sleeve-tee", "henley"],
        },
      ];
    }
    case "womenswear":
      return [
        {
          id: "knitwear",
          types:
            routine.climate === "mostly-warm"
              ? ["cardigan"]
              : ["sweater", "cardigan"],
        },
        {
          id: "lounge-bottoms",
          types:
            routine.climate === "mostly-warm"
              ? ["leggings"]
              : ["leggings", "joggers"],
        },
      ];
    case "gender-neutral":
      return [
        {
          id: "knitwear",
          types: ["sweater", "cardigan"],
        },
        {
          id: "lounge-bottoms",
          types: ["joggers", "leggings"],
        },
      ];
  }
}

function allocateCoachPool(
  counts: Record<GarmentType, number>,
  types: readonly GarmentType[],
  poolTotal: number,
  lockedItems?: readonly Pick<WardrobeItem, "garmentType">[],
): void {
  const safeTotal = Math.max(0, poolTotal);
  if (safeTotal === 0 || types.length === 0) {
    return;
  }

  if (!lockedItems || lockedItems.length === 0) {
    const base = Math.floor(safeTotal / types.length);
    const remainder = safeTotal % types.length;
    for (let index = 0; index < types.length; index += 1) {
      const type = types[index];
      if (type !== undefined) {
        counts[type] += base + (index < remainder ? 1 : 0);
      }
    }
    return;
  }

  const eligibleSet = new Set<GarmentType>(types);
  let lockedPoolCount = 0;
  for (const item of lockedItems) {
    if (eligibleSet.has(item.garmentType)) {
      counts[item.garmentType] += 1;
      lockedPoolCount += 1;
    }
  }

  const remainingDeficit = Math.max(0, safeTotal - lockedPoolCount);
  for (let step = 0; step < remainingDeficit; step += 1) {
    let chosenType = types[0];
    let minCount = Number.POSITIVE_INFINITY;
    for (const type of types) {
      const currentCount = counts[type];
      if (currentCount < minCount) {
        minCount = currentCount;
        chosenType = type;
      }
    }
    if (chosenType !== undefined) {
      counts[chosenType] += 1;
    }
  }
}

/**
 * Returns the interchangeable functional pool ID for `(garmentType, track)`,
 * or `null` when the silhouette is allocated as an independent role.
 */
export function getGarmentPoolId(
  garmentType: GarmentType,
  track: WardrobeTrack,
): FunctionalPoolId | null {
  switch (track) {
    case "menswear":
      if (
        garmentType === "sweater" ||
        garmentType === "quarter-zip" ||
        garmentType === "cardigan"
      ) {
        return "knitwear";
      }
      if (garmentType === "long-sleeve-tee" || garmentType === "henley") {
        return "cold-casual-tops";
      }
      return null;
    case "womenswear":
    case "gender-neutral":
      if (garmentType === "sweater" || garmentType === "cardigan") {
        return "knitwear";
      }
      if (garmentType === "leggings" || garmentType === "joggers") {
        return "lounge-bottoms";
      }
      return null;
  }
}

/**
 * Resolves palette-independent silhouette counts from functional schedule demand,
 * ordering interchangeable pool picks by track/routine coaching rules and respecting
 * any existing locked items in each active pool.
 */
export function selectCoachSilhouettes(
  demand: FunctionalScheduleDemand,
  routine: StarterRoutine,
  track: WardrobeTrack,
  lockedItems?: readonly Pick<WardrobeItem, "garmentType">[],
): Record<GarmentType, number> {
  const counts: Record<GarmentType, number> = { ...demand.fixedCounts };
  const activePools = getActiveCoachPools(demand, routine, track);

  for (const pool of activePools) {
    allocateCoachPool(
      counts,
      pool.types,
      demand.poolTotals[pool.id],
      lockedItems,
    );
  }

  return counts;
}
