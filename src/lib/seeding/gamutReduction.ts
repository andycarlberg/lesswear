import type { RetailAvailabilityTier } from "@/data/garmentShoppability";
import type { SwatchId } from "@/data/swatchCatalog";
import { hexToOklch, normalizeHex, oklabDistance } from "@/lib/color";
import {
  type ColorPalette,
  type ColorSwatch,
  type GarmentType,
  SOCK_GARMENT_TYPES,
  type SwatchRole,
  type WardrobeTrack,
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

const RETAIL_TIER_PICKER_RANK: Readonly<
  Record<RetailAvailabilityTier, number>
> = {
  canonical: 0,
  common: 1,
  niche: 2,
  unavailable: 3,
};

const SOCK_GARMENT_TYPE_SET: ReadonlySet<string> = new Set<string>(
  SOCK_GARMENT_TYPES,
);

interface Temp0WalkOptions {
  /** Issue #228: lineage validation treats palette-member hexes as direct picks, not reductions. */
  readonly excludePaletteMemberHexes?: boolean | undefined;
}

interface Temp0Candidate {
  readonly id: SwatchId;
  readonly name: string;
  readonly hex: string;
  readonly isVivid: boolean;
  readonly distance: number;
  readonly orderIndex: number;
}

/**
 * Issue #228: shared candidate walk mirroring `reduceToGarmentGamut`'s filter
 * set, restricted to temperature-rank-0 targets only and yielding ALL matches
 * (nearest first) instead of a single best — the picker tiers, the
 * common→canonical fallback, and recorded-lineage validation all rank or
 * membership-test the same candidate set. Unlike the projection path, the ideal
 * itself may be any retail tier (a `common` color still walks to its canonical
 * stand-in lane).
 */
function collectTemp0Candidates(
  idealId: SwatchId,
  garmentType: GarmentType,
  track: WardrobeTrack,
  palette: ColorPalette,
  options: Temp0WalkOptions = {},
): readonly Temp0Candidate[] {
  const config = getGarmentGamutReductionConfig(garmentType, track);
  if (!config.enabled) {
    return [];
  }
  const idealEntry = CATALOG_SWATCH_BY_ID.get(idealId);
  if (idealEntry === undefined) {
    return [];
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
  const paletteMemberHexes = options.excludePaletteMemberHexes
    ? new Set(palette.swatches.map((swatch) => normalizeHex(swatch.hex)))
    : undefined;
  const idealOklch = hexToOklch(idealEntry.hex);

  const seenIds = new Set<SwatchId>();
  const candidates: Temp0Candidate[] = [];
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
    const isTemp0 =
      entry.temperature === paletteTemp || entry.temperature === "neutral";
    if (!isTemp0) {
      continue;
    }
    if (paletteMemberHexes?.has(normalizeHex(entry.hex))) {
      continue;
    }

    const targetOklch = hexToOklch(entry.hex);
    const distance =
      idealOklch !== null && targetOklch !== null
        ? oklabDistance(idealOklch, targetOklch)
        : 0;
    candidates.push({
      id: targetId,
      name: entry.name,
      hex: entry.hex,
      isVivid: entry.chroma === "vivid",
      distance,
      orderIndex,
    });
  }

  return candidates.sort(
    (a, b) => a.distance - b.distance || a.orderIndex - b.orderIndex,
  );
}

export interface PickerSwatchTierEntry {
  readonly swatch: ColorSwatch;
  readonly swatchId: SwatchId;
  readonly retailTier: RetailAvailabilityTier;
  /** Palette swatch this canonical stand-in was projected from (tier 2 only). */
  readonly standInForName?: string | undefined;
  /** True for garment-material entries (such as watch metals) outside the palette. */
  readonly isMaterial?: boolean | undefined;
}

export interface PickerColorTiers {
  readonly palette: readonly PickerSwatchTierEntry[];
  readonly retailStandIns: readonly PickerSwatchTierEntry[];
  readonly outsidePalette: readonly PickerSwatchTierEntry[];
}

function toPickerCatalogSwatchId(swatch: ColorSwatch): SwatchId | undefined {
  return (
    CATALOG_SWATCH_ID_BY_HEX.get(normalizeHex(swatch.hex)) ??
    CATALOG_SWATCH_ID_BY_LOWER_NAME.get(swatch.name.trim().toLowerCase())
  );
}

/**
 * Issue #228: resolves the three swatch-picker tiers for a garment — the
 * palette's own swatches ordered canonical → common → niche → unavailable,
 * canonical retail stand-ins projected from palette swatches (plus garment
 * material swatches), and every remaining catalog swatch deduped by display
 * name (temperature-matching variants win duplicate names, e.g. Olive).
 */
export function resolvePickerColorTiers(
  garmentType: GarmentType,
  track: WardrobeTrack,
  palette: ColorPalette,
): PickerColorTiers {
  const paletteTierUnsorted: PickerSwatchTierEntry[] = [];
  for (const swatch of palette.swatches) {
    const swatchId = toPickerCatalogSwatchId(swatch);
    if (swatchId === undefined) {
      continue;
    }
    paletteTierUnsorted.push({
      swatch,
      swatchId,
      retailTier: evaluateRetailAvailability(garmentType, swatch.name, track),
    });
  }
  const paletteTier = [...paletteTierUnsorted].sort(
    (a, b) =>
      RETAIL_TIER_PICKER_RANK[a.retailTier] -
      RETAIL_TIER_PICKER_RANK[b.retailTier],
  );

  const tier1Hexes = new Set(
    palette.swatches.map((swatch) => normalizeHex(swatch.hex)),
  );
  const reservedNames = new Set(palette.swatches.map((swatch) => swatch.name));
  const retailStandIns: PickerSwatchTierEntry[] = [];
  for (const candidate of resolveSlotCandidates(garmentType, track, palette)) {
    const hexKey = normalizeHex(candidate.swatch.hex);
    if (tier1Hexes.has(hexKey)) {
      continue;
    }
    const swatchId = toPickerCatalogSwatchId(candidate.swatch);
    if (swatchId === undefined) {
      continue;
    }
    const isStandIn = candidate.reducedFrom !== undefined;
    reservedNames.add(candidate.swatch.name);
    retailStandIns.push({
      swatch: candidate.swatch,
      swatchId,
      retailTier: evaluateRetailAvailability(
        garmentType,
        candidate.swatch.name,
        track,
      ),
      ...(isStandIn
        ? { standInForName: candidate.sourceSwatch.name }
        : { isMaterial: true }),
    });
  }

  const outsidePalette: PickerSwatchTierEntry[] = [];
  const tier3IndexByName = new Map<string, number>();
  for (const [swatchId, entry] of CATALOG_SWATCH_BY_ID) {
    if (reservedNames.has(entry.name)) {
      continue;
    }
    const pickerEntry: PickerSwatchTierEntry = {
      swatch: {
        name: entry.name,
        hex: entry.hex,
        role: "top",
        ...(entry.chroma === "vivid" ? { isStatement: true } : {}),
      },
      swatchId,
      retailTier: evaluateRetailAvailability(garmentType, entry.name, track),
    };
    const existingIndex = tier3IndexByName.get(entry.name);
    if (existingIndex !== undefined) {
      // Duplicate display name: keep the palette-temperature-matching variant.
      const existing = outsidePalette[existingIndex];
      const matchesTemp =
        existing !== undefined &&
        CATALOG_SWATCH_BY_ID.get(existing.swatchId)?.temperature ===
          palette.characteristics.temperature;
      if (
        !matchesTemp &&
        entry.temperature === palette.characteristics.temperature
      ) {
        outsidePalette[existingIndex] = pickerEntry;
      }
      continue;
    }
    tier3IndexByName.set(entry.name, outsidePalette.length);
    outsidePalette.push(pickerEntry);
  }

  return {
    palette: paletteTier,
    retailStandIns,
    outsidePalette,
  };
}

export interface CommonToCanonicalFallback {
  readonly swatch: ColorSwatch;
  readonly swatchId: SwatchId;
  /** Hex-resolved catalog name of the recorded color, never the user label. */
  readonly fromName: string;
}

export interface CommonToCanonicalFallbackOptions {
  readonly garmentType: GarmentType;
  readonly track: WardrobeTrack;
  readonly palette: ColorPalette;
  readonly colorHex: string;
  /** Unused for resolution: provenance is hex-authoritative (#20). */
  readonly colorName: string;
  readonly siblingHexes?: readonly string[] | undefined;
}

/**
 * Issue #228: resolves the canonical stand-in recorded when a picker pick on a
 * `common`-tier color is nudged to the garment's canonical tier. Sibling usage
 * is a soft preference (unused candidates rank first); when every temp0
 * candidate is sibling-used the nearest one is returned anyway — never a
 * temperature-mismatched fallback. The ideal is NOT excluded for palette
 * membership: flagship case is `Taupe`, itself a palette anchor.
 */
export function resolveCommonToCanonicalFallback(
  options: CommonToCanonicalFallbackOptions,
): CommonToCanonicalFallback | null {
  const { garmentType, track, palette, colorHex, siblingHexes } = options;
  const normalized = normalizeHex(colorHex);
  const idealId = CATALOG_SWATCH_ID_BY_HEX.get(normalized);
  if (idealId === undefined) {
    return null;
  }
  const idealEntry = CATALOG_SWATCH_BY_ID.get(idealId);
  if (idealEntry === undefined) {
    return null;
  }
  if (
    evaluateRetailAvailability(garmentType, idealEntry.name, track) !== "common"
  ) {
    return null;
  }

  const candidates = collectTemp0Candidates(
    idealId,
    garmentType,
    track,
    palette,
  );
  const nearest = candidates[0];
  if (nearest === undefined) {
    return null;
  }

  const siblingSet = new Set(
    (siblingHexes ?? []).map((hex) => normalizeHex(hex)),
  );
  let chosen = nearest;
  for (const candidate of candidates) {
    if (!siblingSet.has(normalizeHex(candidate.hex))) {
      chosen = candidate;
      break;
    }
  }

  const idealPaletteSwatch = palette.swatches.find(
    (swatch) => normalizeHex(swatch.hex) === normalized,
  );
  return {
    swatch: {
      name: chosen.name,
      hex: chosen.hex,
      role: idealPaletteSwatch?.role ?? "top",
      ...(chosen.isVivid ? { isStatement: true } : {}),
    },
    swatchId: chosen.id,
    fromName: idealEntry.name,
  };
}

/**
 * Issue #228: validation-on-read for explicitly recorded fallback provenance
 * (`colorFallbackFrom` + the recorded hex). Returns null unless the recorded
 * name is a current palette swatch on a non-sock garment with enabled
 * reduction whose retail tier for `(garmentType, track)` is exactly `common`,
 * and the recorded hex sits in that source's temp0 candidate set — palette
 * switches, direct picks, and drift all fail loudly as `null`.
 */
export function resolveRecordedFallbackLineage(
  colorFallbackFrom: string,
  colorHex: string,
  garmentType: GarmentType,
  track: WardrobeTrack,
  palette: ColorPalette,
): ReductionLineage | null {
  if (SOCK_GARMENT_TYPE_SET.has(garmentType)) {
    return null;
  }
  const sourceSwatch = palette.swatches.find(
    (swatch) =>
      swatch.name.trim().toLowerCase() ===
      colorFallbackFrom.trim().toLowerCase(),
  );
  if (sourceSwatch === undefined) {
    return null;
  }
  const sourceId = CATALOG_SWATCH_ID_BY_HEX.get(normalizeHex(sourceSwatch.hex));
  if (sourceId === undefined) {
    return null;
  }
  const config = getGarmentGamutReductionConfig(garmentType, track);
  if (!config.enabled) {
    return null;
  }
  if (
    evaluateRetailAvailability(garmentType, sourceSwatch.name, track) !==
    "common"
  ) {
    return null;
  }

  const candidates = collectTemp0Candidates(
    sourceId,
    garmentType,
    track,
    palette,
    { excludePaletteMemberHexes: true },
  );
  const normalized = normalizeHex(colorHex);
  const matched = candidates.find(
    (candidate) => normalizeHex(candidate.hex) === normalized,
  );
  if (matched === undefined) {
    return null;
  }

  const domain = getGarmentMaterialDomain(garmentType, track);
  const cueOverride = getSwatchRackCueOverride(matched.id, domain);
  return {
    sourceSwatch,
    reducedFrom: sourceId,
    targetSwatch: {
      name: matched.name,
      hex: matched.hex,
      role: sourceSwatch.role,
      ...(matched.isVivid ? { isStatement: true } : {}),
    },
    ...(cueOverride !== undefined ? { cueOverride } : {}),
  };
}
