import {
  CASUAL_EARTH_NAMES,
  CASUAL_EARTH_SUEDE_NAMES,
  CORE_CALFSKIN_LEATHER_NAMES,
  FORMAL_SAFE_ACCENT_NAMES,
  PASTEL_SWATCH_NAMES,
  STRICT_LEATHER_NAMES,
  SUNGLASSES_FRAME_NAMES,
  VIVID_ELIGIBLE_GARMENT_TYPES,
  WATCH_METAL_BRACELET_NAMES,
  WATCH_STRAP_ALLOWED_NAMES,
} from "@/data/garmentCoaching";
import {
  ELIGIBLE_FINISHES_BY_GARMENT_TYPE,
  FOOTWEAR_FIRST_FORBIDDEN_NAMES,
} from "@/data/garmentMaterials";
import {
  type GarmentColorFitEvaluation,
  type GarmentRepeatableConfig,
  type GarmentStylingOverlay,
  type GarmentStylingProfile,
  type GarmentStylingTier,
  STYLING_PROFILES_BY_GARMENT_TYPE,
  type StylingMatcher,
  type StylingSwatchTrait,
  type SubTierMatcher,
} from "@/data/garmentStyling";
import {
  type ColorPalette,
  type ColorSwatch,
  DEFAULT_WARDROBE_TRACK,
  GARMENT_CATEGORY_BY_TYPE,
  type GarmentType,
  type WardrobeTrack,
} from "@/types/wardrobe";
import { evaluateRetailAvailability } from "./shoppability";
import {
  RETAIL_FAMILY_BY_SWATCH_NAME,
  type RetailColorFamily,
} from "./swatchIndex";

const TIER_RANK: Readonly<Record<GarmentStylingTier, number>> = {
  forbidden: 0,
  niche: 1,
  common: 2,
  canonical: 3,
};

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
    GARMENT_CATEGORY_BY_TYPE[garmentType] === "Shoes" &&
    (ELIGIBLE_FINISHES_BY_GARMENT_TYPE[garmentType]?.has("textile") ?? false)
  );
}

/** Returns the repeat configuration for a garment type, if canonical copies may repeat. */
export function getGarmentRepeatConfig(
  type: GarmentType,
): GarmentRepeatableConfig | undefined {
  return STYLING_PROFILES_BY_GARMENT_TYPE[type].repeatable;
}

/**
 * Returns whether a `common` non-accent swatch belongs to the garment's
 * first-pass variety families (placed once before canonical staples repeat).
 */
export function isFirstPassRepeatableCommon(
  type: GarmentType,
  swatchName: string,
): boolean {
  const families =
    STYLING_PROFILES_BY_GARMENT_TYPE[type].repeatable?.firstPassCommonFamilies;
  if (families === undefined) {
    return false;
  }
  const family = RETAIL_FAMILY_BY_SWATCH_NAME.get(swatchName);
  return family !== undefined && families.includes(family);
}

function hasTrait(
  trait: StylingSwatchTrait,
  type: GarmentType,
  swatch: ColorSwatch,
): boolean {
  const { name, role } = swatch;
  switch (trait) {
    case "statement":
      return swatch.isStatement === true;
    case "accent":
      return role === "accent";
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
    case "watchMetalBracelet":
      return WATCH_METAL_BRACELET_NAMES.has(name);
    case "watchStrapAllowed":
      return WATCH_STRAP_ALLOWED_NAMES.has(name);
    case "sunglassesFrame":
      return SUNGLASSES_FRAME_NAMES.has(name);
    case "footwearLeadBlocked":
      return !isFootwearLeadAllowed(name, type);
  }
}

function matchesRule(
  matcher: StylingMatcher,
  type: GarmentType,
  swatch: ColorSwatch,
  ordinal: number,
  family: RetailColorFamily | undefined,
  track: WardrobeTrack,
): boolean {
  if (matcher.tracks !== undefined && !matcher.tracks.includes(track)) {
    return false;
  }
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

function evaluateSubTier(
  buckets: readonly SubTierMatcher[] | undefined,
  type: GarmentType,
  swatch: ColorSwatch,
  family: RetailColorFamily | undefined,
  palette: ColorPalette | undefined,
  track: WardrobeTrack,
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
    if (matchesRule(bucket, type, swatch, 0, family, track)) {
      return i;
    }
  }
  return buckets.length;
}

function evaluateStylingProfile(
  profile: GarmentStylingProfile,
  type: GarmentType,
  swatch: ColorSwatch,
  ordinal: number,
  family: RetailColorFamily | undefined,
  track: WardrobeTrack,
): {
  readonly tier?: GarmentStylingTier | undefined;
  readonly score?: number | undefined;
} {
  if (
    swatch.isStatement === true &&
    (!VIVID_ELIGIBLE_GARMENT_TYPES.has(type) ||
      GARMENT_CATEGORY_BY_TYPE[type] === "Bottoms")
  ) {
    return { tier: "forbidden" };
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

  if (profile.rules !== undefined) {
    for (const rule of profile.rules) {
      if (!matchesRule(rule.when, type, swatch, ordinal, family, track)) {
        continue;
      }
      if (rule.tier === "forbidden") {
        return { tier: "forbidden" };
      }
      const score =
        ordinal <= 0 && rule.ordinal0Score !== undefined
          ? rule.ordinal0Score
          : rule.score;
      return { tier: rule.tier, score };
    }
  }

  return {};
}

/**
 * Evaluates ADR 0002 declarative styling overlays (`tier`, `score`, `subTier`)
 * for a `(GarmentType, ColorSwatch, ordinal, palette?, track?)` without applying
 * retail availability.
 */
export function evaluateGarmentStyling(
  type: GarmentType,
  swatch: ColorSwatch,
  ordinal = 0,
  palette?: ColorPalette,
  track: WardrobeTrack = DEFAULT_WARDROBE_TRACK,
): GarmentStylingOverlay {
  const profile = STYLING_PROFILES_BY_GARMENT_TYPE[type];
  const family = RETAIL_FAMILY_BY_SWATCH_NAME.get(swatch.name);
  const overlay = evaluateStylingProfile(
    profile,
    type,
    swatch,
    ordinal,
    family,
    track,
  );
  return {
    ...overlay,
    subTier: evaluateSubTier(
      profile.subTierBuckets,
      type,
      swatch,
      family,
      palette,
      track,
    ),
  };
}

function minEffectiveTier(
  retailTier: Exclude<GarmentColorFitEvaluation["retailTier"], "unavailable">,
  stylingTier: Exclude<GarmentStylingTier, "forbidden">,
): Exclude<GarmentStylingTier, "forbidden"> {
  return TIER_RANK[retailTier] <= TIER_RANK[stylingTier]
    ? retailTier
    : stylingTier;
}

/**
 * Composes pure retail availability (`./shoppability`) with declarative
 * styling overlays (`src/data/garmentStyling.ts`) to produce the unified
 * `{ tier, retailTier, score, subTier }` evaluation consumed by seeding.
 */
export function evaluateGarmentColorFit(
  type: GarmentType,
  swatch: ColorSwatch,
  ordinal = 0,
  palette?: ColorPalette,
  track: WardrobeTrack = DEFAULT_WARDROBE_TRACK,
  isReduced = false,
): GarmentColorFitEvaluation {
  const retailTier = evaluateRetailAvailability(type, swatch.name, track);
  const styling = evaluateGarmentStyling(type, swatch, ordinal, palette, track);
  if (retailTier === "unavailable" || styling.tier === "forbidden") {
    return {
      tier: "forbidden",
      retailTier,
      score: Number.NEGATIVE_INFINITY,
      subTier: styling.subTier,
    };
  }
  const effectiveTier =
    styling.tier !== undefined
      ? minEffectiveTier(retailTier, styling.tier)
      : retailTier;
  const profile = STYLING_PROFILES_BY_GARMENT_TYPE[type];
  const retailDemoted =
    (styling.tier === undefined && retailTier !== "canonical") ||
    (styling.tier !== undefined &&
      TIER_RANK[retailTier] < TIER_RANK[styling.tier]);
  const tierScore = profile.tierScores?.[effectiveTier];
  let targetScore: number | undefined;
  if (styling.score !== undefined) {
    if (retailDemoted) {
      if (tierScore === undefined) {
        throw new Error(
          `Missing tierScores entry for garmentType "${type}" at tier "${effectiveTier}".`,
        );
      }
      targetScore = Math.min(styling.score, tierScore);
    } else {
      targetScore = styling.score;
    }
  } else {
    targetScore = tierScore;
  }
  if (targetScore === undefined) {
    throw new Error(
      `Missing tierScores entry for garmentType "${type}" at tier "${effectiveTier}".`,
    );
  }
  if (!isReduced) {
    return {
      tier: effectiveTier,
      retailTier,
      score: targetScore,
      subTier: styling.subTier,
    };
  }
  const orderedLeadBase =
    profile.orderedLeads !== undefined
      ? ordinal <= 0 && profile.orderedLeads.ordinal0BaseScore !== undefined
        ? profile.orderedLeads.ordinal0BaseScore
        : profile.orderedLeads.baseScore
      : undefined;
  const canonicalBase =
    orderedLeadBase ?? profile.tierScores?.canonical ?? targetScore;
  const fashionLeadDelta = targetScore - canonicalBase;
  if (fashionLeadDelta > 0) {
    return {
      tier: "common",
      retailTier,
      score: targetScore - 0.4,
      subTier: styling.subTier,
      isReduced: true,
      hasFashionLead: true,
    };
  }
  const commonBase = profile.tierScores?.common;
  const nicheBase = profile.tierScores?.niche;
  const reducedBase =
    commonBase !== undefined && nicheBase !== undefined
      ? Math.max(nicheBase + 0.2, commonBase - 0.35)
      : commonBase !== undefined
        ? commonBase - 0.35
        : targetScore - 1.5;
  const score =
    targetScore < 0 ? Math.min(reducedBase, targetScore) : reducedBase;
  return {
    tier: "common",
    retailTier,
    score,
    subTier: styling.subTier,
    isReduced: true,
    hasFashionLead: false,
  };
}
