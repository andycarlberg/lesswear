import type { RetailAvailabilityTier } from "@/data/garmentShoppability";
import type { SwatchId } from "@/data/swatchCatalog";
import { hexToOklch, normalizeHex, oklabDistance } from "@/lib/color";
import type {
  ColorPalette,
  ColorSwatch,
  GarmentType,
  SwatchRole,
  WardrobeTrack,
} from "@/types/wardrobe";
import {
  evaluateRetailAvailability,
  getGarmentGamutReductionConfig,
  getGarmentMaterialDomain,
} from "./shoppability";
import {
  CATALOG_SWATCH_BY_ID,
  CATALOG_SWATCH_ID_BY_HEX,
  CATALOG_SWATCH_ID_BY_LOWER_NAME,
  CATALOG_SWATCH_IDS_BY_LANE,
  getColorLaneForRetailFamily,
  getSwatchRackCueOverride,
} from "./swatchIndex";

export interface GamutReductionResult {
  readonly swatch: ColorSwatch;
  readonly reducedFrom?: SwatchId | undefined;
  readonly cueOverride?: string | undefined;
  readonly sourceRetailTier: Exclude<RetailAvailabilityTier, "unavailable">;
}

export interface ReductionLineage {
  readonly sourceSwatch: ColorSwatch;
  readonly reducedFrom: SwatchId;
  readonly targetSwatch: ColorSwatch;
  readonly cueOverride?: string | undefined;
}

export interface EffectiveSlotCandidate {
  readonly swatch: ColorSwatch;
  readonly sourceSwatch: ColorSwatch;
  readonly reducedFrom?: SwatchId | undefined;
  readonly cueOverride?: string | undefined;
  readonly sourceRetailTier: Exclude<RetailAvailabilityTier, "unavailable">;
  readonly paletteIndex: number;
}

const ROLE_PRIORITY: Readonly<Record<SwatchRole, number>> = {
  anchor: 0,
  top: 1,
  accent: 2,
};

/**
 * Returns garment-specific material swatches (such as watch metal bracelets)
 * that complement a palette without living inside `PALETTE_DEFINITIONS`.
 */
export function getGarmentMaterialSwatches(
  garmentType: GarmentType,
  palette: Pick<ColorPalette, "characteristics">,
): readonly ColorSwatch[] {
  if (garmentType !== "watch") {
    return [];
  }
  const ids: readonly SwatchId[] =
    palette.characteristics.temperature === "warm"
      ? ["brushed-steel", "soft-gold"]
      : ["brushed-steel"];
  const swatches: ColorSwatch[] = [];
  for (const id of ids) {
    const entry = CATALOG_SWATCH_BY_ID.get(id);
    if (entry !== undefined) {
      swatches.push({ name: entry.name, hex: entry.hex, role: "anchor" });
    }
  }
  return swatches;
}

/**
 * Resolves a garment-specific material swatch matching `colorHex` for
 * `(garmentType, palette)`, or `undefined` if none matches.
 */
export function findGarmentMaterialSwatch(
  colorHex: string,
  garmentType: GarmentType,
  palette: Pick<ColorPalette, "characteristics">,
): ColorSwatch | undefined {
  const normalized = normalizeHex(colorHex);
  return getGarmentMaterialSwatches(garmentType, palette).find(
    (swatch) => normalizeHex(swatch.hex) === normalized,
  );
}

function isTemperatureCompatibleOlive(
  targetId: SwatchId,
  targetName: string,
  paletteTemp: ColorPalette["characteristics"]["temperature"],
): boolean {
  if (targetName !== "Olive") {
    return true;
  }
  if (paletteTemp === "cool" && targetId === "warm-olive") {
    return false;
  }
  if (paletteTemp === "warm" && targetId === "cool-olive") {
    return false;
  }
  return true;
}

export function reduceToGarmentGamut(
  swatch: ColorSwatch,
  garmentType: GarmentType,
  track: WardrobeTrack,
  palette: ColorPalette,
): GamutReductionResult | null {
  const retailTier = evaluateRetailAvailability(
    garmentType,
    swatch.name,
    track,
  );
  if (retailTier === "unavailable") {
    return null;
  }

  const idealId =
    CATALOG_SWATCH_ID_BY_HEX.get(normalizeHex(swatch.hex)) ??
    CATALOG_SWATCH_ID_BY_LOWER_NAME.get(swatch.name.trim().toLowerCase());
  const domain = getGarmentMaterialDomain(garmentType, track);
  const config = getGarmentGamutReductionConfig(garmentType, track);

  if (
    retailTier === "canonical" ||
    retailTier === "common" ||
    !config.enabled ||
    idealId === undefined
  ) {
    const cueOverride =
      idealId !== undefined
        ? getSwatchRackCueOverride(idealId, domain)
        : undefined;
    return {
      swatch,
      ...(cueOverride !== undefined ? { cueOverride } : {}),
      sourceRetailTier: retailTier,
    };
  }

  const idealEntry = CATALOG_SWATCH_BY_ID.get(idealId);
  if (idealEntry === undefined) {
    return {
      swatch,
      sourceRetailTier: "niche",
    };
  }

  const laneOverride = config.laneOverrides?.[idealId];
  const familyOverride =
    laneOverride === undefined
      ? config.familyOverrides?.[idealEntry.retailFamily]
      : undefined;
  let rawCandidateIds: readonly SwatchId[];
  if (laneOverride !== undefined) {
    rawCandidateIds = laneOverride;
  } else if (familyOverride !== undefined) {
    rawCandidateIds = familyOverride;
  } else {
    const lane = getColorLaneForRetailFamily(idealEntry.retailFamily);
    rawCandidateIds =
      lane === "statement-accents" || lane === "leather"
        ? []
        : (CATALOG_SWATCH_IDS_BY_LANE.get(lane) ?? []);
  }

  const hardAvoidNames = new Set(
    palette.avoid.flatMap((entry) => entry.swatchNames ?? []),
  );
  const contrastCautionNames = new Set(
    palette.contrastCautions.flatMap((entry) => entry.swatchNames ?? []),
  );
  const paletteTemp = palette.characteristics.temperature;
  const idealOklch = hexToOklch(idealEntry.hex);

  const seenIds = new Set<SwatchId>();
  let best:
    | {
        readonly id: SwatchId;
        readonly name: string;
        readonly hex: string;
        readonly isVivid: boolean;
        readonly tempRank: number;
        readonly distance: number;
        readonly orderIndex: number;
      }
    | undefined;

  for (
    let orderIndex = 0;
    orderIndex < rawCandidateIds.length;
    orderIndex += 1
  ) {
    const targetId = rawCandidateIds[orderIndex];
    if (
      targetId === undefined ||
      targetId === idealId ||
      seenIds.has(targetId)
    ) {
      continue;
    }
    seenIds.add(targetId);

    const entry = CATALOG_SWATCH_BY_ID.get(targetId);
    if (entry === undefined) {
      continue;
    }
    if (
      evaluateRetailAvailability(garmentType, entry.name, track) !== "canonical"
    ) {
      continue;
    }
    if (hardAvoidNames.has(entry.name)) {
      continue;
    }
    if (
      config.allowContrastCaution !== true &&
      contrastCautionNames.has(entry.name)
    ) {
      continue;
    }
    if (!isTemperatureCompatibleOlive(targetId, entry.name, paletteTemp)) {
      continue;
    }

    const tempRank =
      entry.temperature === paletteTemp || entry.temperature === "neutral"
        ? 0
        : 1;
    const targetOklch = hexToOklch(entry.hex);
    const distance =
      idealOklch !== null && targetOklch !== null
        ? oklabDistance(idealOklch, targetOklch)
        : 0;

    if (
      best === undefined ||
      tempRank < best.tempRank ||
      (tempRank === best.tempRank && distance < best.distance) ||
      (tempRank === best.tempRank &&
        distance === best.distance &&
        orderIndex < best.orderIndex)
    ) {
      best = {
        id: targetId,
        name: entry.name,
        hex: entry.hex,
        isVivid: entry.chroma === "vivid",
        tempRank,
        distance,
        orderIndex,
      };
    }
  }

  if (best === undefined) {
    const cueOverride = getSwatchRackCueOverride(idealId, domain);
    return {
      swatch,
      ...(cueOverride !== undefined ? { cueOverride } : {}),
      sourceRetailTier: "niche",
    };
  }

  const targetSwatch: ColorSwatch = {
    name: best.name,
    hex: best.hex,
    role: swatch.role,
    ...(best.isVivid ? { isStatement: true } : {}),
  };
  const cueOverride = getSwatchRackCueOverride(best.id, domain);
  return {
    swatch: targetSwatch,
    reducedFrom: idealId,
    ...(cueOverride !== undefined ? { cueOverride } : {}),
    sourceRetailTier: "niche",
  };
}

export function findReductionLineage(
  colorHex: string,
  garmentType: GarmentType,
  track: WardrobeTrack,
  palette: ColorPalette,
): ReductionLineage | null {
  const normalized = normalizeHex(colorHex);
  if (palette.swatches.some((s) => normalizeHex(s.hex) === normalized)) {
    return null;
  }

  const prioritized = palette.swatches
    .map((swatch, index) => ({ swatch, index }))
    .sort(
      (a, b) =>
        ROLE_PRIORITY[a.swatch.role] - ROLE_PRIORITY[b.swatch.role] ||
        a.index - b.index,
    );

  for (const { swatch: sourceSwatch } of prioritized) {
    const result = reduceToGarmentGamut(
      sourceSwatch,
      garmentType,
      track,
      palette,
    );
    if (
      result !== null &&
      result.reducedFrom !== undefined &&
      normalizeHex(result.swatch.hex) === normalized
    ) {
      return {
        sourceSwatch,
        reducedFrom: result.reducedFrom,
        targetSwatch: result.swatch,
        ...(result.cueOverride !== undefined
          ? { cueOverride: result.cueOverride }
          : {}),
      };
    }
  }

  return null;
}

function shouldReplaceCandidate(
  current: EffectiveSlotCandidate,
  incoming: EffectiveSlotCandidate,
): boolean {
  const currentNative = current.reducedFrom === undefined;
  const incomingNative = incoming.reducedFrom === undefined;
  if (currentNative !== incomingNative) {
    return incomingNative;
  }
  const currentPriority = ROLE_PRIORITY[current.sourceSwatch.role];
  const incomingPriority = ROLE_PRIORITY[incoming.sourceSwatch.role];
  if (currentPriority !== incomingPriority) {
    return incomingPriority < currentPriority;
  }
  return incoming.paletteIndex < current.paletteIndex;
}

export function resolveSlotCandidates(
  garmentType: GarmentType,
  track: WardrobeTrack,
  palette: ColorPalette,
): readonly EffectiveSlotCandidate[] {
  const byHex = new Map<string, EffectiveSlotCandidate>();

  for (
    let paletteIndex = 0;
    paletteIndex < palette.swatches.length;
    paletteIndex += 1
  ) {
    const sourceSwatch = palette.swatches[paletteIndex];
    if (sourceSwatch === undefined) {
      continue;
    }
    const result = reduceToGarmentGamut(
      sourceSwatch,
      garmentType,
      track,
      palette,
    );
    if (result === null) {
      continue;
    }
    const hexKey = normalizeHex(result.swatch.hex);
    const candidate: EffectiveSlotCandidate = {
      swatch: result.swatch,
      sourceSwatch,
      ...(result.reducedFrom !== undefined
        ? { reducedFrom: result.reducedFrom }
        : {}),
      ...(result.cueOverride !== undefined
        ? { cueOverride: result.cueOverride }
        : {}),
      sourceRetailTier: result.sourceRetailTier,
      paletteIndex,
    };
    const existing = byHex.get(hexKey);
    if (existing === undefined || shouldReplaceCandidate(existing, candidate)) {
      byHex.set(hexKey, candidate);
    }
  }

  const domain = getGarmentMaterialDomain(garmentType, track);
  const materialSwatches = getGarmentMaterialSwatches(garmentType, palette);
  for (let idx = 0; idx < materialSwatches.length; idx += 1) {
    const swatch = materialSwatches[idx];
    if (swatch === undefined) {
      continue;
    }
    const retailTier = evaluateRetailAvailability(
      garmentType,
      swatch.name,
      track,
    );
    if (retailTier === "unavailable") {
      continue;
    }
    const hexKey = normalizeHex(swatch.hex);
    const swatchId =
      CATALOG_SWATCH_ID_BY_HEX.get(hexKey) ??
      CATALOG_SWATCH_ID_BY_LOWER_NAME.get(swatch.name.trim().toLowerCase());
    const cueOverride =
      swatchId !== undefined
        ? getSwatchRackCueOverride(swatchId, domain)
        : undefined;
    const candidate: EffectiveSlotCandidate = {
      swatch,
      sourceSwatch: swatch,
      ...(cueOverride !== undefined ? { cueOverride } : {}),
      sourceRetailTier: retailTier,
      paletteIndex: palette.swatches.length + idx,
    };
    const existing = byHex.get(hexKey);
    if (existing === undefined || shouldReplaceCandidate(existing, candidate)) {
      byHex.set(hexKey, candidate);
    }
  }

  return [...byHex.values()].sort((a, b) => a.paletteIndex - b.paletteIndex);
}
