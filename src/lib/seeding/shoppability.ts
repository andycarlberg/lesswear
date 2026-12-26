import {
  ACCENT_HUE_FAMILY_BY_NAME,
  CORE_CALFSKIN_LEATHER_NAMES,
  STRICT_LEATHER_NAMES,
  SUNGLASSES_FRAME_NAMES,
  WATCH_CASE_ALLOWED_NAMES,
} from "@/data/garmentCoaching";
import {
  FINISH_AFFINITY_BY_SWATCH_NAME,
  type MaterialFinish,
} from "@/data/garmentMaterials";
import {
  type RetailAvailabilityMatcher,
  type RetailAvailabilityTier,
  type RetailMaterialTrait,
  SHOPPABILITY_PROFILES_BY_GARMENT_TYPE,
} from "@/data/garmentShoppability";
import type { GarmentType } from "@/types/wardrobe";
import {
  RETAIL_FAMILY_BY_SWATCH_NAME,
  type RetailColorFamily,
} from "./swatchIndex";

/** Affinity list for a swatch name; empty when the name is not finish-eligible. */
export function getSwatchFinishAffinities(
  colorName: string,
): readonly MaterialFinish[] {
  return Object.hasOwn(FINISH_AFFINITY_BY_SWATCH_NAME, colorName)
    ? (FINISH_AFFINITY_BY_SWATCH_NAME[colorName] ?? [])
    : [];
}

/**
 * Returns the hue-family retail fit tier for a `(GarmentType, swatchName)`
 * pair, or `undefined` when either the garment type has no fit table or the
 * swatch name has no hue-family entry.
 */
export function getAccentHueFitTier(
  type: GarmentType,
  swatchName: string,
): Exclude<RetailAvailabilityTier, "unavailable"> | undefined {
  const familyTiers = SHOPPABILITY_PROFILES_BY_GARMENT_TYPE[type].accentHueFit;
  if (familyTiers === undefined) {
    return undefined;
  }
  const family = ACCENT_HUE_FAMILY_BY_NAME[swatchName];
  return family === undefined ? undefined : familyTiers[family];
}

function hasMaterialTrait(
  trait: RetailMaterialTrait,
  swatchName: string,
): boolean {
  switch (trait) {
    case "calfskin":
      return CORE_CALFSKIN_LEATHER_NAMES.has(swatchName);
    case "strictLeather":
      return STRICT_LEATHER_NAMES.has(swatchName);
    case "watchCaseAllowed":
      return WATCH_CASE_ALLOWED_NAMES.has(swatchName);
    case "sunglassesFrame":
      return SUNGLASSES_FRAME_NAMES.has(swatchName);
  }
}

function matchesRetailRule(
  matcher: RetailAvailabilityMatcher,
  swatchName: string,
  family: RetailColorFamily | undefined,
): boolean {
  if (matcher.excludeSwatches?.includes(swatchName) === true) {
    return false;
  }
  if (
    matcher.excludeTraits?.some((trait) =>
      hasMaterialTrait(trait, swatchName),
    ) === true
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
  if (matcher.swatches?.includes(swatchName) === true) {
    return true;
  }
  return (
    matcher.traits?.some((trait) => hasMaterialTrait(trait, swatchName)) ===
    true
  );
}

/**
 * Evaluates pure retail availability for a `(GarmentType, swatchName)` pair.
 */
export function evaluateRetailAvailability(
  type: GarmentType,
  swatchName: string,
): RetailAvailabilityTier {
  const profile = SHOPPABILITY_PROFILES_BY_GARMENT_TYPE[type];
  const family = RETAIL_FAMILY_BY_SWATCH_NAME.get(swatchName);
  let tier: RetailAvailabilityTier = profile.defaultTier;
  for (const rule of profile.rules) {
    if (matchesRetailRule(rule.when, swatchName, family)) {
      tier = rule.tier;
      break;
    }
  }
  if (
    tier !== "unavailable" &&
    getAccentHueFitTier(type, swatchName) === "niche"
  ) {
    return "niche";
  }
  return tier;
}
