import {
  ACCENT_HUE_FAMILY_BY_NAME,
  CASUAL_EARTH_NAMES,
  CASUAL_EARTH_SUEDE_NAMES,
  CORE_CALFSKIN_LEATHER_NAMES,
  FORMAL_SAFE_ACCENT_NAMES,
  NICHE_ACCENT_FIT_SCORE,
  PASTEL_SWATCH_NAMES,
  type ShoppabilityEvaluation,
  type ShoppabilityTier,
  STRICT_LEATHER_NAMES,
  SUNGLASSES_FRAME_NAMES,
  VIVID_ELIGIBLE_GARMENT_TYPES,
  WATCH_CASE_ALLOWED_NAMES,
} from "@/data/garmentCoaching";
import {
  ELIGIBLE_FINISHES_BY_GARMENT_TYPE,
  FINISH_AFFINITY_BY_SWATCH_NAME,
  FOOTWEAR_FIRST_FORBIDDEN_NAMES,
  type MaterialFinish,
} from "@/data/garmentMaterials";
import {
  type GarmentRepeatableConfig,
  type GarmentShoppabilityProfile,
  SHOPPABILITY_PROFILES_BY_GARMENT_TYPE,
  type ShoppabilityMatcher,
  type SubTierMatcher,
  type SwatchTrait,
} from "@/data/garmentShoppability";
import {
  type ColorPalette,
  type ColorSwatch,
  GARMENT_CATEGORY_BY_TYPE,
  type GarmentType,
} from "@/types/wardrobe";
import {
  RETAIL_FAMILY_BY_SWATCH_NAME,
  type RetailColorFamily,
} from "./swatchIndex";

interface ShoppabilityEvaluationBase {
  readonly tier: ShoppabilityTier;
  readonly score: number;
}

const FORBIDDEN_EVALUATION: ShoppabilityEvaluationBase = {
  tier: "forbidden",
  score: Number.NEGATIVE_INFINITY,
};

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

/** Returns the repeat configuration for a garment type, if canonical copies may repeat. */
export function getGarmentRepeatConfig(
  type: GarmentType,
): GarmentRepeatableConfig | undefined {
  return SHOPPABILITY_PROFILES_BY_GARMENT_TYPE[type].repeatable;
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
  const familyTiers = SHOPPABILITY_PROFILES_BY_GARMENT_TYPE[type].accentHueFit;
  if (familyTiers === undefined) {
    return undefined;
  }
  const family = ACCENT_HUE_FAMILY_BY_NAME[swatchName];
  return family === undefined ? undefined : familyTiers[family];
}

function hasTrait(
  trait: SwatchTrait,
  type: GarmentType,
  swatch: ColorSwatch,
): boolean {
  const { name, role } = swatch;
  switch (trait) {
    case "statement":
      return swatch.isStatement === true;
    case "accent":
      return role === "accent";
    case "nonAccent":
      return role !== "accent";
    case "pastel":
      return PASTEL_SWATCH_NAMES.has(name);
    case "casualEarth":
      return CASUAL_EARTH_NAMES.has(name);
    case "casualEarthSuede":
      return CASUAL_EARTH_SUEDE_NAMES.has(name);
    case "formalSafeAccent":
      return FORMAL_SAFE_ACCENT_NAMES.has(name);
    case "calfskin":
      return CORE_CALFSKIN_LEATHER_NAMES.has(name);
    case "strictLeather":
      return STRICT_LEATHER_NAMES.has(name);
    case "watchCaseAllowed":
      return WATCH_CASE_ALLOWED_NAMES.has(name);
    case "sunglassesFrame":
      return SUNGLASSES_FRAME_NAMES.has(name);
    case "footwearLeadBlocked":
      return !isFootwearLeadAllowed(name, type);
  }
}

function matchesRule(
  matcher: ShoppabilityMatcher,
  type: GarmentType,
  swatch: ColorSwatch,
  ordinal: number,
  family: RetailColorFamily | undefined,
): boolean {
  if (matcher.minOrdinal !== undefined && ordinal < matcher.minOrdinal) {
    return false;
  }
  if (matcher.maxOrdinal !== undefined && ordinal > matcher.maxOrdinal) {
    return false;
  }
  if (matcher.excludeSwatches?.includes(swatch.name) === true) {
    return false;
  }
  if (
    matcher.excludeTraits?.some((trait) => hasTrait(trait, type, swatch)) ===
    true
  ) {
    return false;
  }
  const hasPositiveConstraint =
    matcher.families !== undefined ||
    matcher.swatches !== undefined ||
    matcher.traits !== undefined;
  if (!hasPositiveConstraint) {
    return true;
  }
  if (family !== undefined && matcher.families?.includes(family) === true) {
    return true;
  }
  if (matcher.swatches?.includes(swatch.name) === true) {
    return true;
  }
  return (
    matcher.traits?.some((trait) => hasTrait(trait, type, swatch)) === true
  );
}

function evaluateProfile(
  profile: GarmentShoppabilityProfile,
  type: GarmentType,
  swatch: ColorSwatch,
  ordinal: number,
  family: RetailColorFamily | undefined,
): ShoppabilityEvaluationBase {
  if (
    swatch.isStatement === true &&
    (!VIVID_ELIGIBLE_GARMENT_TYPES.has(type) ||
      GARMENT_CATEGORY_BY_TYPE[type] === "Bottoms")
  ) {
    return FORBIDDEN_EVALUATION;
  }

  const { orderedLeads } = profile;
  if (orderedLeads !== undefined) {
    const idx = orderedLeads.swatches.indexOf(swatch.name);
    if (idx !== -1) {
      const base =
        ordinal <= 0 && orderedLeads.ordinal0BaseScore !== undefined
          ? orderedLeads.ordinal0BaseScore
          : orderedLeads.baseScore;
      const step =
        ordinal <= 0 && orderedLeads.ordinal0Step !== undefined
          ? orderedLeads.ordinal0Step
          : orderedLeads.step;
      const adjustment =
        orderedLeads.scoreAdjustments !== undefined &&
        Object.hasOwn(orderedLeads.scoreAdjustments, swatch.name)
          ? (orderedLeads.scoreAdjustments[swatch.name] ?? 0)
          : 0;
      return { tier: "canonical", score: base - idx * step + adjustment };
    }
  }

  for (const rule of profile.rules) {
    if (!matchesRule(rule.when, type, swatch, ordinal, family)) {
      continue;
    }
    if (rule.tier === "forbidden") {
      return FORBIDDEN_EVALUATION;
    }
    const score =
      ordinal <= 0 && rule.ordinal0Score !== undefined
        ? rule.ordinal0Score
        : rule.score;
    return { tier: rule.tier, score };
  }

  const { defaultEvaluation } = profile;
  if (defaultEvaluation.tier === "forbidden") {
    return FORBIDDEN_EVALUATION;
  }
  return { tier: defaultEvaluation.tier, score: defaultEvaluation.score };
}

function evaluateSubTier(
  buckets: readonly SubTierMatcher[] | undefined,
  type: GarmentType,
  swatch: ColorSwatch,
  family: RetailColorFamily | undefined,
  palette: ColorPalette | undefined,
): number {
  if (buckets === undefined) {
    return 0;
  }
  const secondaryAccent = palette?.accents[1] ?? palette?.accents[0];
  for (let i = 0; i < buckets.length; i += 1) {
    const bucket = buckets[i];
    if (bucket === undefined) {
      continue;
    }
    if (bucket.secondaryAccent === true) {
      if (secondaryAccent !== undefined && swatch.name === secondaryAccent) {
        return i;
      }
      continue;
    }
    if (matchesRule(bucket, type, swatch, 0, family)) {
      return i;
    }
  }
  return buckets.length;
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
  const profile = SHOPPABILITY_PROFILES_BY_GARMENT_TYPE[type];
  const family = RETAIL_FAMILY_BY_SWATCH_NAME.get(swatch.name);
  let base = evaluateProfile(profile, type, swatch, ordinal, family);
  // #172 parity: accentHueFit demotes "niche" to NICHE_ACCENT_FIT_SCORE and
  // leaves "common"/"canonical" untouched so this refactor preserves zero
  // behavioral change; forbidden always wins.
  if (
    swatch.role === "accent" &&
    base.tier !== "forbidden" &&
    getAccentHueFitTier(type, swatch.name) === "niche"
  ) {
    base = { tier: "niche", score: NICHE_ACCENT_FIT_SCORE };
  }
  // Always constructs a new object (spread) — never mutate the shared
  // FORBIDDEN_EVALUATION const, which is reused across call sites.
  return {
    ...base,
    subTier: evaluateSubTier(
      profile.subTierBuckets,
      type,
      swatch,
      family,
      palette,
    ),
  };
}
