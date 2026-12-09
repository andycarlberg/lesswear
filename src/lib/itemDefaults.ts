import {
  getGarmentColorRotation,
  getStarterTemplateForGarment,
} from "../data/starterCapsule";
import { SWATCH_CATALOG_LIST } from "../data/swatchCatalog";
import type {
  ColorAppetite,
  ColorPalette,
  ColorSwatch,
  ColorValue,
  GarmentType,
  PaletteMoodTuning,
  Season,
  WardrobeItem,
  WardrobeTrack,
} from "../types/wardrobe";

const FALLBACK_SWATCH: ColorSwatch = {
  name: "Navy",
  hex: "#1E2A3A",
  role: "anchor",
};

const VALUE_BY_HEX: ReadonlyMap<string, ColorValue> = new Map(
  SWATCH_CATALOG_LIST.map((entry) => [entry.hex.toUpperCase(), entry.value]),
);

const VALUE_BY_NAME: ReadonlyMap<string, ColorValue> = new Map(
  SWATCH_CATALOG_LIST.map((entry) => [entry.name.toLowerCase(), entry.value]),
);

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
}

function getSwatchValue(swatch: ColorSwatch): ColorValue | undefined {
  return (
    VALUE_BY_HEX.get(swatch.hex.toUpperCase()) ??
    VALUE_BY_NAME.get(swatch.name.toLowerCase())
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
): number {
  const targetHex = swatch.hex.toUpperCase();
  const targetName = swatch.name.toLowerCase();
  let count = 0;
  for (const item of items) {
    if (
      item.colorHex.trim().toUpperCase() === targetHex ||
      item.colorName.trim().toLowerCase() === targetName
    ) {
      count += 1;
    }
  }
  return count;
}

/**
 * Recommends the next color swatch for a garment by minimizing existing usage
 * count, then seasonal Munsell value tier, then template rotation order.
 */
export function recommendNextColorForGarment(
  params: RecommendItemColorParams,
): ColorSwatch {
  const candidates = getGarmentColorRotation(params);
  const firstCandidate = candidates[0];
  if (firstCandidate === undefined) {
    return params.activePalette.swatches[0] ?? FALLBACK_SWATCH;
  }

  const sameGarmentItems = (params.existingItems ?? []).filter(
    (item) => item.garmentType === params.garmentType,
  );

  let bestSwatch = firstCandidate;
  let bestUsageCount = countMatchingItems(sameGarmentItems, firstCandidate);
  let bestTier = getSeasonalTier(firstCandidate, params.season);

  for (let index = 1; index < candidates.length; index += 1) {
    const candidate = candidates[index];
    if (candidate === undefined) {
      continue;
    }
    const usageCount = countMatchingItems(sameGarmentItems, candidate);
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
