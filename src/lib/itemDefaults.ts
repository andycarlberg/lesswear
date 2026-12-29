import { normalizeHex } from "@/lib/color";
import {
  CATALOG_SWATCH_BY_ID,
  CATALOG_SWATCH_ID_BY_HEX,
  CATALOG_SWATCH_ID_BY_LOWER_NAME,
  CATALOG_VALUE_BY_HEX,
  CATALOG_VALUE_BY_LOWER_NAME,
  getGarmentColorRotation,
  getMultiFinishOptionsForGarment,
  getStarterTemplateForGarment,
  getSwatchFinishAffinitiesForGarment,
  isValidExplicitFinish,
  reduceToGarmentGamut,
  resolveEffectiveGarmentFinish,
} from "@/lib/seeding";
import {
  type ColorAppetite,
  type ColorPalette,
  type ColorSwatch,
  DEFAULT_WARDROBE_TRACK,
  type GarmentType,
  type MaterialFinish,
  type PaletteMoodTuning,
  type Season,
  type StarterRoutine,
  type WardrobeItem,
  type WardrobeTrack,
} from "../types/wardrobe";

export { isValidExplicitFinish };

const FALLBACK_SWATCH: ColorSwatch = {
  name: "Navy",
  hex: "#1E2A3A",
  role: "anchor",
};

/** Returns the default season from the garment's starter template, or Year-Round. */
export function getDefaultSeasonForGarment(
  garmentType: GarmentType,
  wardrobeTrack?: WardrobeTrack | undefined,
): Season {
  return (
    getStarterTemplateForGarment(garmentType, wardrobeTrack)?.season ??
    "Year-Round"
  );
}

export interface RecommendItemColorParams {
  garmentType: GarmentType;
  season: Season;
  activePalette: ColorPalette;
  existingItems?: readonly WardrobeItem[] | undefined;
  wardrobeTrack?: WardrobeTrack | undefined;
  colorAppetite?: ColorAppetite | undefined;
  paletteMood?: PaletteMoodTuning | undefined;
  finish?: MaterialFinish | undefined;
}

export interface RecommendItemFinishParams {
  garmentType: GarmentType;
  existingItems?: readonly WardrobeItem[] | undefined;
  starterRoutine?: StarterRoutine | undefined;
  wardrobeTrack?: WardrobeTrack | undefined;
}

function getFinishPriorityLadder(
  garmentType: GarmentType,
  starterRoutine: StarterRoutine | undefined,
): readonly MaterialFinish[] {
  const coverage = starterRoutine?.coverage;
  const hasSmartOrHigher =
    coverage === undefined ||
    coverage["smart-casual"] !== "never" ||
    coverage["business-casual"] !== "never" ||
    coverage.formal !== "never";
  const hasCasual =
    coverage === undefined ||
    coverage.lounge !== "never" ||
    coverage.everyday !== "never";
  const hasLounge = coverage !== undefined && coverage.lounge !== "never";

  switch (garmentType) {
    case "watch":
      if (!hasSmartOrHigher) {
        return ["metal", "textile", "smooth-leather", "suede"];
      }
      return hasCasual
        ? ["metal", "smooth-leather", "textile", "suede"]
        : ["metal", "smooth-leather", "suede", "textile"];
    case "belt":
      return !hasSmartOrHigher
        ? ["smooth-leather", "textile", "suede"]
        : ["smooth-leather", "suede", "textile"];
    case "sneakers":
      return !hasSmartOrHigher || hasLounge
        ? ["smooth-leather", "textile", "suede"]
        : ["smooth-leather", "suede", "textile"];
    case "loafers":
    case "flats":
    case "sandals":
      return ["smooth-leather", "suede"];
    default:
      return getMultiFinishOptionsForGarment(garmentType);
  }
}

/**
 * Recommends the next material finish for a multi-finish silhouette by picking
 * the first finish in the routine-aware priority ladder with the fewest
 * existing same-silhouette items.
 */
export function recommendDefaultFinishForGarment(
  params: RecommendItemFinishParams,
): MaterialFinish | undefined {
  if (getMultiFinishOptionsForGarment(params.garmentType).length <= 1) {
    return undefined;
  }
  const ladder = getFinishPriorityLadder(
    params.garmentType,
    params.starterRoutine,
  );
  const firstFinish = ladder[0];
  if (firstFinish === undefined) {
    return undefined;
  }

  const counts = new Map<MaterialFinish, number>();
  for (const item of params.existingItems ?? []) {
    if (item.garmentType !== params.garmentType) {
      continue;
    }
    const effectiveFinish = resolveEffectiveGarmentFinish(
      item.garmentType,
      item.colorName,
      item.finish,
    );
    if (effectiveFinish !== undefined) {
      counts.set(effectiveFinish, (counts.get(effectiveFinish) ?? 0) + 1);
    }
  }

  let bestFinish = firstFinish;
  let bestCount = counts.get(firstFinish) ?? 0;
  for (let index = 1; index < ladder.length; index += 1) {
    const finish = ladder[index];
    if (finish === undefined) {
      continue;
    }
    const count = counts.get(finish) ?? 0;
    if (count < bestCount) {
      bestFinish = finish;
      bestCount = count;
    }
  }
  return bestFinish;
}

function getSwatchValue(swatch: ColorSwatch) {
  return (
    CATALOG_VALUE_BY_HEX.get(swatch.hex.toUpperCase()) ??
    CATALOG_VALUE_BY_LOWER_NAME.get(swatch.name.toLowerCase())
  );
}

function getSeasonalTier(swatch: ColorSwatch, season: Season): number {
  if (season === "Year-Round") {
    return 0;
  }
  const value = getSwatchValue(swatch);
  if (value === undefined) {
    return 1;
  }
  if (season === "Warm") {
    return value === "light" || value === "mid" ? 0 : 1;
  }
  return value === "dark" || value === "mid" ? 0 : 1;
}

function countMatchingItems(
  items: readonly WardrobeItem[],
  swatch: ColorSwatch,
  context: {
    garmentType: GarmentType;
    track: WardrobeTrack;
    palette: ColorPalette;
  },
): number {
  const targetHex = normalizeHex(swatch.hex);
  const targetName = swatch.name.toLowerCase();
  let count = 0;
  for (const item of items) {
    if (
      normalizeHex(item.colorHex) === targetHex ||
      item.colorName.trim().toLowerCase() === targetName
    ) {
      count += 1;
      continue;
    }
    // A reduced stand-in also absorbs items whose color reduces to it, so an
    // owned Soft White tee blocks a duplicate-looking White recommendation.
    const itemSwatch = findCatalogSwatchForItem(item);
    if (itemSwatch === undefined) {
      continue;
    }
    const reduced = reduceToGarmentGamut(
      itemSwatch,
      context.garmentType,
      context.track,
      context.palette,
    );
    if (
      reduced?.reducedFrom !== undefined &&
      normalizeHex(reduced.swatch.hex) === targetHex
    ) {
      count += 1;
    }
  }
  return count;
}

function findCatalogSwatchForItem(item: WardrobeItem): ColorSwatch | undefined {
  const hexId = CATALOG_SWATCH_ID_BY_HEX.get(normalizeHex(item.colorHex));
  if (hexId !== undefined) {
    const entry = CATALOG_SWATCH_BY_ID.get(hexId);
    if (entry !== undefined) {
      return { name: entry.name, hex: entry.hex, role: "top" };
    }
  }
  const nameId = CATALOG_SWATCH_ID_BY_LOWER_NAME.get(
    item.colorName.trim().toLowerCase(),
  );
  if (nameId === undefined) {
    return undefined;
  }
  const entry = CATALOG_SWATCH_BY_ID.get(nameId);
  return entry === undefined
    ? undefined
    : { name: entry.name, hex: entry.hex, role: "top" };
}

/**
 * Recommends the next color swatch for a garment by minimizing existing usage
 * count, then seasonal Munsell value tier, then template rotation order.
 */
export function recommendNextColorForGarment(
  params: RecommendItemColorParams,
): ColorSwatch {
  const rotation = getGarmentColorRotation(params);
  const targetFinish = params.finish;
  let candidates = rotation;
  if (targetFinish !== undefined) {
    const matchesFinish = (swatch: ColorSwatch): boolean =>
      getSwatchFinishAffinitiesForGarment(
        params.garmentType,
        swatch.name,
      ).includes(targetFinish);
    const rotationMatches = rotation.filter(matchesFinish);
    if (rotationMatches.length > 0) {
      candidates = rotationMatches;
    } else {
      const paletteMatches =
        params.activePalette.swatches.filter(matchesFinish);
      if (paletteMatches.length > 0) {
        candidates = paletteMatches;
      }
    }
  }
  const firstCandidate = candidates[0];
  if (firstCandidate === undefined) {
    return params.activePalette.swatches[0] ?? FALLBACK_SWATCH;
  }

  const sameGarmentItems = (params.existingItems ?? []).filter(
    (item) => item.garmentType === params.garmentType,
  );

  const track = params.wardrobeTrack ?? DEFAULT_WARDROBE_TRACK;
  const matchContext = {
    garmentType: params.garmentType,
    track,
    palette: params.activePalette,
  };

  let bestSwatch = firstCandidate;
  let bestUsageCount = countMatchingItems(
    sameGarmentItems,
    firstCandidate,
    matchContext,
  );
  let bestTier = getSeasonalTier(firstCandidate, params.season);

  for (let index = 1; index < candidates.length; index += 1) {
    const candidate = candidates[index];
    if (candidate === undefined) {
      continue;
    }
    const usageCount = countMatchingItems(
      sameGarmentItems,
      candidate,
      matchContext,
    );
    const tier = getSeasonalTier(candidate, params.season);
    if (
      usageCount < bestUsageCount ||
      (usageCount === bestUsageCount && tier < bestTier)
    ) {
      bestSwatch = candidate;
      bestUsageCount = usageCount;
      bestTier = tier;
    }
  }

  return bestSwatch;
}
