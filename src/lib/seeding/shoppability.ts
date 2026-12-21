import {
  ACCENT_HUE_FAMILY_BY_NAME,
  ACCENT_HUE_FIT_TIER_BY_TYPE,
  CASUAL_EARTH_NAMES,
  CASUAL_EARTH_SUEDE_NAMES,
  CORE_CALFSKIN_LEATHER_NAMES,
  DARK_BLUE_ANCHOR_NAMES,
  DARK_NEUTRAL_FABRIC_NAMES,
  EARTH_GREEN_TWILL_NAMES,
  FORMAL_SAFE_ACCENT_NAMES,
  LIGHT_BASE_NEUTRAL_NAMES,
  LIGHT_MID_TWILL_NEUTRAL_NAMES,
  LOUNGE_KNIT_LIGHT_NEUTRAL_NAMES,
  NICHE_ACCENT_FIT_SCORE,
  PASTEL_SWATCH_NAMES,
  PURE_LEATHER_BROWN_NAMES,
  SHIRTING_BLUE_NAMES,
  type ShoppabilityEvaluation,
  type ShoppabilityTier,
  STRICT_LEATHER_NAMES,
  SUEDE_NEUTRAL_NAMES,
  SUNGLASSES_FRAME_NAMES,
  VIVID_ELIGIBLE_GARMENT_TYPES,
  WARM_LOUNGE_LIGHT_NEUTRAL_NAMES,
  WATCH_CASE_ALLOWED_NAMES,
  WHITE_SWATCH_NAMES,
} from "@/data/garmentCoaching";
import {
  ELIGIBLE_FINISHES_BY_GARMENT_TYPE,
  FINISH_AFFINITY_BY_SWATCH_NAME,
  FOOTWEAR_FIRST_FORBIDDEN_NAMES,
  LEATHER_TONE_NAMES,
  type MaterialFinish,
} from "@/data/garmentMaterials";
import { CANONICAL_LEADS_BY_GARMENT_TYPE } from "@/data/garmentShoppability";
import {
  type ColorPalette,
  type ColorSwatch,
  GARMENT_CATEGORY_BY_TYPE,
  type GarmentType,
} from "@/types/wardrobe";

/** Affinity list for a swatch name; empty when the name is not finish-eligible. */
export function getSwatchFinishAffinities(
  colorName: string,
): readonly MaterialFinish[] {
  return Object.hasOwn(FINISH_AFFINITY_BY_SWATCH_NAME, colorName)
    ? (FINISH_AFFINITY_BY_SWATCH_NAME[colorName] ?? [])
    : [];
}

/**
 * Whether a swatch name may serve as a footwear lead color for a garment
 * type. Sage/Olive/Light Blue never do; Light Gray reads as a textile
 * trainer material on textile-first types (sneakers) but as fabric on the
 * suede/leather silhouettes, where it stays excluded.
 */
export function isFootwearLeadAllowed(
  colorName: string,
  garmentType: GarmentType,
): boolean {
  if (!FOOTWEAR_FIRST_FORBIDDEN_NAMES.has(colorName)) {
    return true;
  }
  return (
    colorName === "Light Gray" &&
    (ELIGIBLE_FINISHES_BY_GARMENT_TYPE[garmentType]?.has("textile") ?? false)
  );
}

/**
 * Internal tier+score shape so the ~100 `shoppability(tier, score)` call sites
 * stay untouched; `evaluateShoppability` attaches the unified `subTier` rank
 * at its exits before returning the public `ShoppabilityEvaluation`.
 */
interface ShoppabilityEvaluationBase {
  readonly tier: ShoppabilityTier;
  readonly score: number;
}

const FORBIDDEN_EVALUATION: ShoppabilityEvaluationBase = {
  tier: "forbidden",
  score: Number.NEGATIVE_INFINITY,
};

function shoppability(
  tier: ShoppabilityTier,
  score: number,
): ShoppabilityEvaluationBase {
  return { tier, score };
}

function evaluateStrictLeather(
  name: string,
  coreScore: number,
): ShoppabilityEvaluationBase | null {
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
): ShoppabilityEvaluationBase {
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
): ShoppabilityEvaluationBase {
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
        if (CORE_CALFSKIN_LEATHER_NAMES.has(name)) {
          return shoppability("canonical", 4.2);
        }
        return isEligibleSuede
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
): ShoppabilityEvaluationBase {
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
): ShoppabilityEvaluationBase {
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
      // Joggers & lounge-shorts (#116): knit-native light neutrals are the
      // canonical French-terry/fleece buys and must be checked BEFORE the
      // woven twill set; remaining woven twill tones are the graceful
      // common fallback, never outranking the knit staples. The year-round
      // heathered staples (`LOUNGE_KNIT_LIGHT_NEUTRAL_NAMES`) are canonical
      // on both silhouettes; `WARM_LOUNGE_LIGHT_NEUTRAL_NAMES` (`Stone`) is
      // additive lounge-shorts-only, so joggers defer it to the woven common
      // tier behind the dark-blue and earth-green canon.
      if (
        LOUNGE_KNIT_LIGHT_NEUTRAL_NAMES.has(name) ||
        (type === "lounge-shorts" &&
          WARM_LOUNGE_LIGHT_NEUTRAL_NAMES.has(name)) ||
        DARK_NEUTRAL_FABRIC_NAMES.has(name) ||
        DARK_BLUE_ANCHOR_NAMES.has(name) ||
        EARTH_GREEN_TWILL_NAMES.has(name)
      ) {
        return shoppability("canonical", 2.2);
      }
      if (LIGHT_MID_TWILL_NEUTRAL_NAMES.has(name)) {
        return shoppability("common", 1.3);
      }
      return shoppability("niche", -0.5);
  }
}

function evaluateOuterAndTailoringShoppability(
  type: "coat" | "trench-coat" | "overshirt" | "suit" | "blazer" | "jacket",
  swatch: ColorSwatch,
  ordinal: number,
): ShoppabilityEvaluationBase {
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

/**
 * Evaluates palette-independent retail shoppability and substrate affinity for a
 * `(GarmentType, ColorSwatch, ordinal)` triple.
 *
 * The optional `palette` is passed only where a garment genuinely needs
 * palette-relative context — polo's secondary-accent subTier tie-break (issue
 * #117). All existing 3-arg callers are unaffected: their subTier is
 * palette-independent.
 */
export function evaluateShoppability(
  type: GarmentType,
  swatch: ColorSwatch,
  ordinal = 0,
  palette?: ColorPalette,
): ShoppabilityEvaluation {
  const evaluation = evaluateBaseShoppability(type, swatch, ordinal);
  let base = evaluation;
  // Accent hue-family retail fit: a niche-family accent (a solid plum flannel,
  // a citrus plaid) demotes to niche. Never raises a tier — common/canonical
  // family fits leave the substrate evaluation untouched, and forbidden
  // always wins.
  if (
    swatch.role === "accent" &&
    evaluation.tier !== "forbidden" &&
    getAccentHueFitTier(type, swatch.name) === "niche"
  ) {
    base = shoppability("niche", NICHE_ACCENT_FIT_SCORE);
  }
  // Always constructs a new object (spread) — never mutate the shared
  // FORBIDDEN_EVALUATION const, which is reused across call sites.
  return { ...base, subTier: getSecondarySubTier(type, swatch, palette) };
}

/** Substrate-and-category shoppability before accent hue-family fit demotion. */
function evaluateBaseShoppability(
  type: GarmentType,
  swatch: ColorSwatch,
  ordinal = 0,
): ShoppabilityEvaluationBase {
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
    case "sweatshirt":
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

/**
 * #117: the per-garment color-family priority hierarchy, relocated verbatim
 * from styleCoach.ts's former `getSecondaryTierBucket`. Not derivable from
 * scores: buckets encode intra-tier editorial ordering (jeans niche tier:
 * light-mid < White < default all at score -0.8; polo ranks its palette's
 * secondary accent above canonical light-mid neutrals), and for ~15 garment
 * types (polo, henley, knit-top, blouse, scarf, ...) this switch IS the de
 * facto color-family hierarchy because evaluateBaseShoppability gives them a
 * near-flat canonical 2.1 via its default branch. Only polo reads `palette`.
 */
function getSecondarySubTier(
  garmentType: GarmentType,
  swatch: ColorSwatch,
  palette?: ColorPalette,
): number {
  const { name, role } = swatch;
  const isStatement = swatch.isStatement === true;

  switch (garmentType) {
    case "jeans":
      if (DARK_BLUE_ANCHOR_NAMES.has(name)) return 0;
      if (name === "Charcoal" || name === "Black") return 1;
      if (name === "Chocolate Brown" || name === "Espresso") return 2;
      if (LIGHT_MID_TWILL_NEUTRAL_NAMES.has(name)) return 3;
      if (WHITE_SWATCH_NAMES.has(name)) return 4;
      return 5;
    case "lounge-shorts":
      // #116: bucket order is intentionally monotonic with shoppability tier
      // (canonical families 0-3, common woven 4, niche/default 5) so
      // getCoachGarmentRotation and getLoungeSwatchPool stay aligned.
      // `WARM_LOUNGE_LIGHT_NEUTRAL_NAMES` (`Stone`) is lounge-shorts-only and
      // joins the knit staples at bucket 0.
      if (
        LOUNGE_KNIT_LIGHT_NEUTRAL_NAMES.has(name) ||
        WARM_LOUNGE_LIGHT_NEUTRAL_NAMES.has(name)
      ) {
        return 0;
      }
      if (DARK_BLUE_ANCHOR_NAMES.has(name)) return 1;
      if (DARK_NEUTRAL_FABRIC_NAMES.has(name)) return 2;
      if (EARTH_GREEN_TWILL_NAMES.has(name)) return 3;
      if (LIGHT_MID_TWILL_NEUTRAL_NAMES.has(name)) return 4;
      return 5;
    case "joggers":
      // #116: bucket order is intentionally monotonic with shoppability tier
      // (canonical families 0-3, common woven 4, niche/default 5) so
      // getCoachGarmentRotation and getLoungeSwatchPool stay aligned. Knit
      // must outrank dark-blue AND earth-green: on light-cool four canonical
      // candidates compete for three pool slots, so knit sits at bucket 1.
      // `WARM_LOUNGE_LIGHT_NEUTRAL_NAMES` (`Stone`) is lounge-shorts-only, so
      // joggers defer it to the woven bucket 4 (`LIGHT_MID_TWILL_NEUTRAL_NAMES`),
      // keeping the frozen mid-cool Warm joggers recommendation (Olive, per
      // tests/itemDefaults.test.ts) ahead of it.
      if (DARK_NEUTRAL_FABRIC_NAMES.has(name)) return 0;
      if (LOUNGE_KNIT_LIGHT_NEUTRAL_NAMES.has(name)) return 1;
      if (DARK_BLUE_ANCHOR_NAMES.has(name)) return 2;
      if (EARTH_GREEN_TWILL_NAMES.has(name)) return 3;
      if (LIGHT_MID_TWILL_NEUTRAL_NAMES.has(name)) return 4;
      return 5;
    case "leggings":
      if (DARK_NEUTRAL_FABRIC_NAMES.has(name)) return 0;
      if (DARK_BLUE_ANCHOR_NAMES.has(name)) return 1;
      if (EARTH_GREEN_TWILL_NAMES.has(name)) return 2;
      if (LIGHT_MID_TWILL_NEUTRAL_NAMES.has(name)) return 3;
      return 4;
    case "crewneck-tee":
      if (WHITE_SWATCH_NAMES.has(name)) return 0;
      if (LIGHT_BASE_NEUTRAL_NAMES.has(name)) return 1;
      if (DARK_BLUE_ANCHOR_NAMES.has(name) && role !== "accent") return 2;
      if (EARTH_GREEN_TWILL_NAMES.has(name)) return 3;
      if (SHIRTING_BLUE_NAMES.has(name)) return 4;
      if (role === "accent" && !isStatement) return 5;
      if (isStatement) return 6;
      if (name === "Pewter") return 7;
      if (DARK_NEUTRAL_FABRIC_NAMES.has(name)) return 8;
      return 9;
    case "long-sleeve-tee":
    case "tank-top":
      if (WHITE_SWATCH_NAMES.has(name)) return 0;
      if (LIGHT_BASE_NEUTRAL_NAMES.has(name)) return 1;
      if (isStatement) return 2;
      if (SHIRTING_BLUE_NAMES.has(name)) return 3;
      if (DARK_BLUE_ANCHOR_NAMES.has(name) && role !== "accent") return 4;
      if (EARTH_GREEN_TWILL_NAMES.has(name)) return 5;
      if (role === "accent") return 6;
      if (name === "Pewter") return 7;
      if (DARK_NEUTRAL_FABRIC_NAMES.has(name)) return 8;
      return 9;
    case "polo": {
      if (DARK_BLUE_ANCHOR_NAMES.has(name)) return 0;
      if (WHITE_SWATCH_NAMES.has(name)) return 1;
      const secondaryAccent = palette?.accents[1] ?? palette?.accents[0];
      if (secondaryAccent !== undefined && name === secondaryAccent) return 2;
      if (role === "accent") return 3;
      if (LIGHT_MID_TWILL_NEUTRAL_NAMES.has(name)) return 4;
      if (EARTH_GREEN_TWILL_NAMES.has(name)) return 5;
      if (SHIRTING_BLUE_NAMES.has(name)) return 6;
      return 7;
    }
    case "hoodie":
    case "sweatshirt":
      if (name === "Charcoal") return 0;
      if (name === "Black") return 1;
      if (isStatement) return 2;
      if (DARK_BLUE_ANCHOR_NAMES.has(name)) return 3;
      if (role === "accent") return 4;
      if (LIGHT_MID_TWILL_NEUTRAL_NAMES.has(name)) return 5;
      if (EARTH_GREEN_TWILL_NAMES.has(name)) return 6;
      if (DARK_NEUTRAL_FABRIC_NAMES.has(name)) return 7;
      return 8;
    case "sweater":
      if (DARK_BLUE_ANCHOR_NAMES.has(name)) return 0;
      if (role === "accent" && !isStatement) return 1;
      if (isStatement) return 2;
      if (DARK_NEUTRAL_FABRIC_NAMES.has(name)) return 3;
      if (EARTH_GREEN_TWILL_NAMES.has(name)) return 4;
      if (LIGHT_MID_TWILL_NEUTRAL_NAMES.has(name)) return 5;
      return 6;
    case "quarter-zip":
    case "cardigan":
    case "flannel":
    case "turtleneck":
      if (name === "Charcoal" || name === "Black") return 0;
      if (DARK_BLUE_ANCHOR_NAMES.has(name)) return 1;
      if (role === "accent" && !isStatement) return 2;
      if (isStatement) return 3;
      if (EARTH_GREEN_TWILL_NAMES.has(name)) return 4;
      if (LIGHT_MID_TWILL_NEUTRAL_NAMES.has(name)) return 5;
      return 6;
    case "henley":
    case "knit-top":
      if (garmentType === "knit-top" && WHITE_SWATCH_NAMES.has(name)) {
        return 0;
      }
      if (LIGHT_MID_TWILL_NEUTRAL_NAMES.has(name)) return 1;
      if (DARK_BLUE_ANCHOR_NAMES.has(name)) return 2;
      if (role === "accent") return 3;
      if (EARTH_GREEN_TWILL_NAMES.has(name)) return 4;
      if (DARK_NEUTRAL_FABRIC_NAMES.has(name)) return 5;
      return 6;
    case "blouse":
    case "short-sleeve-shirt":
      if (WHITE_SWATCH_NAMES.has(name)) return 0;
      if (SHIRTING_BLUE_NAMES.has(name)) return 1;
      if (garmentType === "short-sleeve-shirt" && role === "accent") return 2;
      if (LIGHT_MID_TWILL_NEUTRAL_NAMES.has(name)) return 3;
      if (role === "accent") return 4;
      if (EARTH_GREEN_TWILL_NAMES.has(name)) return 5;
      if (DARK_BLUE_ANCHOR_NAMES.has(name)) return 6;
      return 7;
    case "day-dress":
      if (DARK_BLUE_ANCHOR_NAMES.has(name)) return 0;
      if (role === "accent" && !isStatement) return 1;
      if (isStatement) return 2;
      if (EARTH_GREEN_TWILL_NAMES.has(name)) return 3;
      if (LIGHT_MID_TWILL_NEUTRAL_NAMES.has(name)) return 4;
      return 5;
    case "work-dress":
    case "suit":
      if (DARK_NEUTRAL_FABRIC_NAMES.has(name)) return 0;
      if (DARK_BLUE_ANCHOR_NAMES.has(name)) return 1;
      if (EARTH_GREEN_TWILL_NAMES.has(name)) return 2;
      if (role === "accent") return 3;
      if (LIGHT_MID_TWILL_NEUTRAL_NAMES.has(name)) return 4;
      return 5;
    case "formal-dress":
      if (FORMAL_SAFE_ACCENT_NAMES.has(name)) return 0;
      if (DARK_NEUTRAL_FABRIC_NAMES.has(name)) return 1;
      if (DARK_BLUE_ANCHOR_NAMES.has(name)) return 2;
      return 3;
    case "tie":
      if (DARK_BLUE_ANCHOR_NAMES.has(name)) return 0;
      if (FORMAL_SAFE_ACCENT_NAMES.has(name)) return 1;
      if (DARK_NEUTRAL_FABRIC_NAMES.has(name)) return 2;
      if (SHIRTING_BLUE_NAMES.has(name)) return 3;
      return 4;
    case "scarf":
      if (FORMAL_SAFE_ACCENT_NAMES.has(name)) return 0;
      if (LIGHT_MID_TWILL_NEUTRAL_NAMES.has(name)) return 1;
      if (role === "accent") return 2;
      if (DARK_BLUE_ANCHOR_NAMES.has(name)) return 3;
      if (DARK_NEUTRAL_FABRIC_NAMES.has(name)) return 4;
      return 5;
    case "sling":
    case "crossbody":
      if (DARK_NEUTRAL_FABRIC_NAMES.has(name)) return 0;
      if (LEATHER_TONE_NAMES.has(name)) return 1;
      if (EARTH_GREEN_TWILL_NAMES.has(name)) return 2;
      if (DARK_BLUE_ANCHOR_NAMES.has(name)) return 3;
      if (LIGHT_MID_TWILL_NEUTRAL_NAMES.has(name)) return 4;
      if (role === "accent") return 5;
      return 6;
    case "bag":
      if (LEATHER_TONE_NAMES.has(name)) return 0;
      if (DARK_NEUTRAL_FABRIC_NAMES.has(name)) return 1;
      if (DARK_BLUE_ANCHOR_NAMES.has(name)) return 2;
      if (EARTH_GREEN_TWILL_NAMES.has(name)) return 3;
      if (LIGHT_MID_TWILL_NEUTRAL_NAMES.has(name)) return 4;
      return 5;
    case "tote":
      if (DARK_BLUE_ANCHOR_NAMES.has(name)) return 0;
      if (LEATHER_TONE_NAMES.has(name)) return 1;
      if (DARK_NEUTRAL_FABRIC_NAMES.has(name)) return 2;
      if (EARTH_GREEN_TWILL_NAMES.has(name)) return 3;
      if (LIGHT_MID_TWILL_NEUTRAL_NAMES.has(name)) return 4;
      if (role === "accent") return 5;
      return 6;
    default:
      return 0;
  }
}
