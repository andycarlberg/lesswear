import {
  ACCENT_HUE_FAMILY_BY_NAME,
  CORE_CALFSKIN_LEATHER_NAMES,
  STRICT_LEATHER_NAMES,
  SUNGLASSES_FRAME_NAMES,
  WATCH_METAL_BRACELET_NAMES,
  WATCH_STRAP_ALLOWED_NAMES,
} from "@/data/garmentCoaching";
import {
  DEFAULT_FINISH_LABELS,
  ELIGIBLE_FINISHES_BY_GARMENT_TYPE,
  FINISH_AFFINITY_BY_SWATCH_NAME,
  FINISH_AFFINITY_OVERRIDES_BY_GARMENT_TYPE,
  FINISH_LABEL_BY_GARMENT_TYPE,
  type MaterialFinish,
  MULTI_FINISH_OPTIONS_BY_GARMENT_TYPE,
} from "@/data/garmentMaterials";
import {
  type GamutReductionConfig,
  type GarmentShoppabilityProfile,
  type RetailAvailabilityMatcher,
  type RetailAvailabilityTier,
  type RetailMaterialTrait,
  SHOPPABILITY_PROFILES_BY_GARMENT_TYPE,
} from "@/data/garmentShoppability";
import {
  DEFAULT_WARDROBE_TRACK,
  type GarmentType,
  type WardrobeTrack,
} from "@/types/wardrobe";
import {
  type MaterialDomain,
  RETAIL_FAMILY_BY_SWATCH_NAME,
  type RetailColorFamily,
  type SwatchId,
} from "./swatchIndex";

const RETAIL_TIER_RANK: Readonly<Record<RetailAvailabilityTier, number>> = {
  unavailable: 0,
  niche: 1,
  common: 2,
  canonical: 3,
};

export type ResolvedShoppabilityProfile =
  | { readonly kind: "single"; readonly profile: GarmentShoppabilityProfile }
  | {
      readonly kind: "union";
      readonly profiles: readonly [
        GarmentShoppabilityProfile,
        GarmentShoppabilityProfile,
      ];
    };

/** Affinity list for a swatch name; empty when the name is not finish-eligible. */
export function getSwatchFinishAffinities(
  colorName: string,
): readonly MaterialFinish[] {
  return Object.hasOwn(FINISH_AFFINITY_BY_SWATCH_NAME, colorName)
    ? (FINISH_AFFINITY_BY_SWATCH_NAME[colorName] ?? [])
    : [];
}

/** Garment-scoped finish affinities, checking garment overrides before base catalog affinities. */
export function getSwatchFinishAffinitiesForGarment(
  garmentType: GarmentType,
  colorName: string,
): readonly MaterialFinish[] {
  const overrides = Object.hasOwn(
    FINISH_AFFINITY_OVERRIDES_BY_GARMENT_TYPE,
    garmentType,
  )
    ? FINISH_AFFINITY_OVERRIDES_BY_GARMENT_TYPE[garmentType]
    : undefined;
  if (overrides !== undefined && Object.hasOwn(overrides, colorName)) {
    const override = overrides[colorName];
    if (override !== undefined) {
      return override;
    }
  }
  return getSwatchFinishAffinities(colorName);
}

/** Ordered finish options for multi-finish silhouettes; empty otherwise. */
export function getMultiFinishOptionsForGarment(
  garmentType: GarmentType,
): readonly MaterialFinish[] {
  return MULTI_FINISH_OPTIONS_BY_GARMENT_TYPE[garmentType] ?? [];
}

/** Returns true when `finish` is one of the valid options on a multi-finish silhouette. */
export function isValidExplicitFinish(
  garmentType: GarmentType,
  finish: MaterialFinish,
): boolean {
  const eligible = ELIGIBLE_FINISHES_BY_GARMENT_TYPE[garmentType];
  return eligible !== undefined && eligible.size > 1 && eligible.has(finish);
}

/** Returns the display label for `(garmentType, finish)`. */
export function getGarmentFinishLabel(
  garmentType: GarmentType,
  finish: MaterialFinish,
): string {
  return (
    FINISH_LABEL_BY_GARMENT_TYPE[garmentType]?.[finish] ??
    DEFAULT_FINISH_LABELS[finish]
  );
}

/**
 * Resolves the effective finish for `(garmentType, colorName)` by preferring an
 * eligible `explicitFinish` and otherwise picking the first eligible catalog
 * finish affinity for the swatch name.
 */
export function resolveEffectiveGarmentFinish(
  garmentType: GarmentType,
  colorName: string,
  explicitFinish?: MaterialFinish,
): MaterialFinish | undefined {
  const eligible = ELIGIBLE_FINISHES_BY_GARMENT_TYPE[garmentType];
  if (eligible === undefined) {
    return undefined;
  }
  if (explicitFinish !== undefined && eligible.has(explicitFinish)) {
    return explicitFinish;
  }
  return getSwatchFinishAffinitiesForGarment(garmentType, colorName).find(
    (finish) => eligible.has(finish),
  );
}

/**
 * Resolves the shoppability profile(s) for `(GarmentType, track)`.
 * `gender-neutral` inherits the permissive union of `menswear` and
 * `womenswear` unless an explicit override profile is provided.
 */
export function resolveShoppabilityProfile(
  type: GarmentType,
  track: WardrobeTrack = DEFAULT_WARDROBE_TRACK,
): ResolvedShoppabilityProfile {
  const entry = SHOPPABILITY_PROFILES_BY_GARMENT_TYPE[type];
  if (entry.kind === "shared") {
    return { kind: "single", profile: entry.profile };
  }
  if (track === "menswear") {
    return { kind: "single", profile: entry.menswear };
  }
  if (track === "womenswear") {
    return { kind: "single", profile: entry.womenswear };
  }
  const override = entry["gender-neutral"];
  if (override !== undefined) {
    return { kind: "single", profile: override };
  }
  return { kind: "union", profiles: [entry.menswear, entry.womenswear] };
}

/**
 * Returns the hue-family retail fit tier for a `(GarmentType, swatchName, track)`
 * triple, or `undefined` when no resolved profile defines a fit entry for the
 * swatch's hue family. Unions return the higher-ranked tier.
 */
export function getAccentHueFitTier(
  type: GarmentType,
  swatchName: string,
  track: WardrobeTrack = DEFAULT_WARDROBE_TRACK,
): Exclude<RetailAvailabilityTier, "unavailable"> | undefined {
  const family = ACCENT_HUE_FAMILY_BY_NAME[swatchName];
  if (family === undefined) {
    return undefined;
  }
  const resolved = resolveShoppabilityProfile(type, track);
  if (resolved.kind === "single") {
    return resolved.profile.accentHueFit?.[family];
  }
  const [first, second] = resolved.profiles;
  const tierA = first.accentHueFit?.[family];
  const tierB = second.accentHueFit?.[family];
  if (tierA === undefined) {
    return tierB;
  }
  if (tierB === undefined) {
    return tierA;
  }
  return RETAIL_TIER_RANK[tierA] >= RETAIL_TIER_RANK[tierB] ? tierA : tierB;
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
    case "watchMetalBracelet":
      return WATCH_METAL_BRACELET_NAMES.has(swatchName);
    case "watchStrapAllowed":
      return WATCH_STRAP_ALLOWED_NAMES.has(swatchName);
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

function evaluateSingleProfile(
  profile: GarmentShoppabilityProfile,
  swatchName: string,
  family: RetailColorFamily | undefined,
): RetailAvailabilityTier {
  let tier: RetailAvailabilityTier = profile.defaultTier;
  for (const rule of profile.rules) {
    if (matchesRetailRule(rule.when, swatchName, family)) {
      tier = rule.tier;
      break;
    }
  }
  if (tier !== "unavailable" && profile.accentHueFit !== undefined) {
    const hueFamily = ACCENT_HUE_FAMILY_BY_NAME[swatchName];
    if (
      hueFamily !== undefined &&
      profile.accentHueFit[hueFamily] === "niche"
    ) {
      return "niche";
    }
  }
  return tier;
}

/**
 * Evaluates pure retail availability for a `(GarmentType, swatchName, track)`
 * triple. On permissive-union entries, returns the highest-ranked tier.
 */
export function evaluateRetailAvailability(
  type: GarmentType,
  swatchName: string,
  track: WardrobeTrack = DEFAULT_WARDROBE_TRACK,
): RetailAvailabilityTier {
  const resolved = resolveShoppabilityProfile(type, track);
  const family = RETAIL_FAMILY_BY_SWATCH_NAME.get(swatchName);
  if (resolved.kind === "single") {
    return evaluateSingleProfile(resolved.profile, swatchName, family);
  }
  const [first, second] = resolved.profiles;
  const tierA = evaluateSingleProfile(first, swatchName, family);
  const tierB = evaluateSingleProfile(second, swatchName, family);
  return RETAIL_TIER_RANK[tierA] >= RETAIL_TIER_RANK[tierB] ? tierA : tierB;
}

export function getGarmentMaterialDomain(
  type: GarmentType,
  track: WardrobeTrack = DEFAULT_WARDROBE_TRACK,
): MaterialDomain {
  const resolved = resolveShoppabilityProfile(type, track);
  return resolved.kind === "single"
    ? resolved.profile.materialDomain
    : resolved.profiles[0].materialDomain;
}

function mergeOverrideRecords<K extends string>(
  first: Readonly<Partial<Record<K, readonly SwatchId[]>>> | undefined,
  second: Readonly<Partial<Record<K, readonly SwatchId[]>>> | undefined,
): Readonly<Partial<Record<K, readonly SwatchId[]>>> | undefined {
  if (first === undefined && second === undefined) {
    return undefined;
  }
  const merged: Partial<Record<K, readonly SwatchId[]>> = {};
  const keys = new Set<K>([
    ...((first !== undefined ? Object.keys(first) : []) as K[]),
    ...((second !== undefined ? Object.keys(second) : []) as K[]),
  ]);
  for (const key of keys) {
    const a = first?.[key] ?? [];
    const b = second?.[key] ?? [];
    merged[key] = [...new Set<SwatchId>([...a, ...b])];
  }
  return merged;
}

export function getGarmentGamutReductionConfig(
  type: GarmentType,
  track: WardrobeTrack = DEFAULT_WARDROBE_TRACK,
): GamutReductionConfig {
  const resolved = resolveShoppabilityProfile(type, track);
  if (resolved.kind === "single") {
    return resolved.profile.gamutReduction;
  }
  const [first, second] = resolved.profiles;
  const laneOverrides = mergeOverrideRecords(
    first.gamutReduction.laneOverrides,
    second.gamutReduction.laneOverrides,
  );
  const familyOverrides = mergeOverrideRecords(
    first.gamutReduction.familyOverrides,
    second.gamutReduction.familyOverrides,
  );
  return {
    enabled: first.gamutReduction.enabled || second.gamutReduction.enabled,
    ...(first.gamutReduction.allowContrastCaution === true ||
    second.gamutReduction.allowContrastCaution === true
      ? { allowContrastCaution: true }
      : {}),
    ...(laneOverrides !== undefined ? { laneOverrides } : {}),
    ...(familyOverrides !== undefined ? { familyOverrides } : {}),
  };
}
