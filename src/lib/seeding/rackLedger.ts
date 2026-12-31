import {
  COLD_SEASON_PASTEL_ACCENT_MIN_LIGHTNESS,
  DEPTH_VALUE_RANK_BY_PALETTE_DEPTH,
  LOUNGE_BOTTOM_TYPES,
  MAX_VIVID_ITEMS,
  NAVY_TRIAD_TYPES,
  VIVID_ELIGIBLE_GARMENT_TYPES,
  WARM_SEASON_DEEP_ACCENT_MAX_LIGHTNESS,
} from "@/data/garmentCoaching";
import { CORE_BOTTOM_GARMENT_TYPES } from "@/data/garmentMaterials";
import {
  COVERAGE_DAYS_BY_TIER,
  type FunctionalPoolId,
} from "@/data/scheduleSizingTables";
import {
  GARMENT_ZONE_BY_TYPE,
  NEAR_FACE_GARMENT_TYPES,
  type OutfitZone,
} from "@/data/silhouetteCoachingTables";
import {
  hexToOklch,
  isValidHex,
  normalizeHex,
  type OklchColor,
  oklabDistance,
} from "@/lib/color";
import { getGarmentDressTiers } from "@/lib/garmentPurpose";
import {
  type Category,
  type ColorPalette,
  type ColorSwatch,
  type DressTier,
  GARMENT_CATEGORY_BY_TYPE,
  type GarmentType,
  type Season,
  type StarterRoutine,
  type SwatchRole,
  type WardrobeItem,
  type WardrobeTrack,
} from "@/types/wardrobe";
import {
  findGarmentMaterialSwatch,
  findReductionLineage,
} from "./gamutReduction";
import { areZonesCoWearable, getGarmentPoolId } from "./silhouetteCoaching";
import {
  CATALOG_SWATCH_BY_ID,
  CATALOG_SWATCH_ID_BY_LOWER_NAME,
  VIVID_CATALOG_HEX_TO_NAME,
  VIVID_CATALOG_NAMES,
} from "./swatchIndex";

export function isClothingCategory(category: Category): boolean {
  return category !== "Shoes" && category !== "Accessories";
}

/** Returns whether a seeded slot's color reads directly against the face. */
export function isNearFaceGarment(garmentType: GarmentType): boolean {
  return NEAR_FACE_GARMENT_TYPES.has(garmentType);
}

/**
 * Near-face vs. grounding/leather anchor separation: the palette's
 * leather-tone anchor may frame the face only when it harmonizes with the
 * palette characteristics. A dark leather tone reads harsh next to the face
 * on a light-depth palette and a warm leather tone reads muddy next to the
 * face on a cool palette; the same swatch stays fully eligible for footwear,
 * belts, bottoms, and every palette where it harmonizes near the face.
 */
export function isFaceClashingLeatherAnchor(
  palette: ColorPalette,
  swatchName: string,
): boolean {
  const leatherEntry = CATALOG_SWATCH_BY_ID.get(
    palette.characteristics.leatherTone,
  );
  if (leatherEntry === undefined || leatherEntry.name !== swatchName) {
    return false;
  }
  const { temperature, depth } = palette.characteristics;
  return (
    (leatherEntry.value === "dark" && depth === "light") ||
    (leatherEntry.temperature === "warm" && temperature === "cool")
  );
}

/**
 * Depth-aware repeat ranking: ranks a candidate's catalog VALUE against the
 * palette depth for the Pass 4B repeat-capacity branch. Names outside the
 * catalog (garment material swatches) rank neutral.
 */
export function getDepthValueRank(
  palette: ColorPalette,
  swatchName: string,
): number {
  const swatchId = CATALOG_SWATCH_ID_BY_LOWER_NAME.get(
    swatchName.trim().toLowerCase(),
  );
  const entry =
    swatchId !== undefined ? CATALOG_SWATCH_BY_ID.get(swatchId) : undefined;
  if (entry === undefined) {
    return 0;
  }
  return DEPTH_VALUE_RANK_BY_PALETTE_DEPTH[palette.characteristics.depth][
    entry.value
  ];
}

/**
 * Adjacent-formality collared-shirt sibling preference: `dress-shirt` and
 * `button-down` share the long-sleeve collared woven silhouette and step
 * up/down across each other's formality lane, so a capsule holding a
 * dress-shirt plus exactly one button-down must not duplicate the
 * dress-shirt color on that button-down. Returns whether the slot is scoped
 * by the rule (the duplicate-exclusion itself is a soft pool narrow that
 * falls back to the full pool when no alternative candidate exists).
 */
export function isCollaredSiblingColorSlot(
  slot: CoachSlotRequest,
  totalSlotsForType: number | undefined,
  ledger: RackLedger,
): boolean {
  return (
    slot.garmentType === "button-down" &&
    slot.ordinal === 0 &&
    totalSlotsForType === 1 &&
    ledger.placed.some((entry) => entry.garmentType === "dress-shirt")
  );
}

export function seasonsOverlap(seasonA: Season, seasonB: Season): boolean {
  return (
    seasonA === "Year-Round" || seasonB === "Year-Round" || seasonA === seasonB
  );
}

/**
 * Resolves the canonical vivid statement swatch name for an item or swatch
 * hex-authoritatively against both active palette statements and the catalog.
 */
export function resolveStatementCanonicalName(
  palette: ColorPalette,
  colorName: string,
  colorHex?: string,
): string | null {
  if (colorHex !== undefined) {
    const normalized = normalizeHex(colorHex);
    if (isValidHex(normalized)) {
      const paletteMatch = palette.swatches.find(
        (entry) =>
          entry.isStatement === true && normalizeHex(entry.hex) === normalized,
      );
      if (paletteMatch !== undefined) {
        return paletteMatch.name;
      }
      return VIVID_CATALOG_HEX_TO_NAME.get(normalized) ?? null;
    }
  }

  const nameMatch = palette.swatches.find((entry) => entry.name === colorName);
  if (nameMatch !== undefined) {
    return nameMatch.isStatement === true ? nameMatch.name : null;
  }
  return VIVID_CATALOG_NAMES.has(colorName) ? colorName : null;
}

export interface VividTracker {
  totalCount: number;
  readonly byCategory: Record<Category, number>;
  readonly categoryColorCounts: Record<Category, Map<string, number>>;
  readonly usedVividColors: Set<string>;
}

/**
 * Creates a hex-authoritative vivid statement tracker seeded from existing
 * items so renamed vivid pieces count toward caps and deduplication.
 */
export function createVividTracker(
  palette: ColorPalette,
  existingItems: readonly WardrobeItem[] = [],
): VividTracker {
  const byCategory: Record<Category, number> = {
    "Base Tops": 0,
    Bottoms: 0,
    "Dresses & One-Pieces": 0,
    "Layers & Outerwear": 0,
    Shoes: 0,
    Accessories: 0,
  };
  const categoryColorCounts: Record<Category, Map<string, number>> = {
    "Base Tops": new Map(),
    Bottoms: new Map(),
    "Dresses & One-Pieces": new Map(),
    "Layers & Outerwear": new Map(),
    Shoes: new Map(),
    Accessories: new Map(),
  };
  const usedVividColors = new Set<string>();
  let totalCount = 0;

  for (const item of existingItems) {
    const colorMap = categoryColorCounts[item.category];
    colorMap.set(item.colorName, (colorMap.get(item.colorName) ?? 0) + 1);

    const canonicalStatement = resolveStatementCanonicalName(
      palette,
      item.colorName,
      item.colorHex,
    );
    if (canonicalStatement !== null) {
      totalCount += 1;
      byCategory[item.category] += 1;
      usedVividColors.add(canonicalStatement);
    }
  }

  return { totalCount, byCategory, categoryColorCounts, usedVividColors };
}

/** Returns whether a garment slot may receive a vivid statement swatch under caps. */
export function isStatementAllowed(
  garmentType: GarmentType,
  category: Category,
  tracker: VividTracker,
): boolean {
  if (!VIVID_ELIGIBLE_GARMENT_TYPES.has(garmentType)) {
    return false;
  }
  if (tracker.totalCount >= MAX_VIVID_ITEMS) {
    return false;
  }
  if (category === "Bottoms") {
    return false;
  }
  if (category === "Base Tops" && tracker.byCategory["Base Tops"] >= 1) {
    return false;
  }
  return true;
}

export function recordSwatchInVividTracker(
  tracker: VividTracker,
  palette: ColorPalette,
  category: Category,
  swatch: ColorSwatch,
): void {
  const colorMap = tracker.categoryColorCounts[category];
  colorMap.set(swatch.name, (colorMap.get(swatch.name) ?? 0) + 1);

  const canonicalStatement = resolveStatementCanonicalName(
    palette,
    swatch.name,
    swatch.hex,
  );
  if (canonicalStatement !== null) {
    tracker.totalCount += 1;
    tracker.byCategory[category] += 1;
    tracker.usedVividColors.add(canonicalStatement);
  }
}

export interface CoachSlotRequest {
  readonly garmentType: GarmentType;
  readonly season: Season;
  readonly ordinal: number;
  readonly poolId?: FunctionalPoolId | null | undefined;
}

export interface PlacedRackEntry {
  readonly garmentType: GarmentType;
  readonly poolId: FunctionalPoolId | null;
  readonly category: Category;
  readonly zone: OutfitZone;
  readonly season: Season;
  readonly ordinal: number;
  readonly swatchName: string;
  readonly colorHex: string;
  readonly oklch: OklchColor | null;
  readonly role: SwatchRole | undefined;
}

export interface RackLedger {
  readonly palette: ColorPalette;
  readonly routine: StarterRoutine;
  readonly track: WardrobeTrack;
  readonly totalClothingCount: number;
  readonly hasOvershirtInScope: boolean;
  /**
   * Whether the resolved palette offers at least one accent light enough
   * (OKLab L >= WARM_SEASON_DEEP_ACCENT_MAX_LIGHTNESS) for warm-season
   * fabric. When false, deep accents are the only accents available and
   * still spend the Pass 4A budget on Warm-season slots.
   */
  readonly hasNonDeepAccent: boolean;
  /**
   * Whether the resolved palette offers at least one accent deep enough
   * (OKLab L < COLD_SEASON_PASTEL_ACCENT_MIN_LIGHTNESS) for cold-season
   * fabric. When false (pastel mood tuning), pastel accents are the only
   * accents available and still spend the Pass 4A budget on Cold-season
   * slots.
   */
  readonly hasNonPastelAccent: boolean;
  readonly placed: PlacedRackEntry[];
  readonly typeColorCounts: Map<GarmentType, Map<string, number>>;
  readonly coreBottomClaims: Set<string>;
  readonly vividTracker: VividTracker;
  readonly dressTiersByType: ReadonlyMap<GarmentType, readonly DressTier[]>;
  readonly swatchOklchByHex: ReadonlyMap<string, OklchColor | null>;
}

export function createRackLedger(params: {
  palette: ColorPalette;
  routine: StarterRoutine;
  track: WardrobeTrack;
  slotsToFill: readonly CoachSlotRequest[];
  lockedItems: readonly WardrobeItem[];
}): RackLedger {
  const { palette, routine, track, slotsToFill, lockedItems } = params;

  const swatchByHex = new Map<string, ColorSwatch>();
  const swatchOklchByHex = new Map<string, OklchColor | null>();
  for (const swatch of palette.swatches) {
    const normalized = normalizeHex(swatch.hex);
    swatchByHex.set(normalized, swatch);
    swatchOklchByHex.set(normalized, hexToOklch(swatch.hex));
  }

  const placed: PlacedRackEntry[] = [];
  const typeColorCounts = new Map<GarmentType, Map<string, number>>();
  const coreBottomClaims = new Set<string>();
  const lockedOrdinalByType = new Map<GarmentType, number>();

  let totalClothingCount = 0;
  let hasOvershirtInScope = false;

  for (const item of lockedItems) {
    const category = GARMENT_CATEGORY_BY_TYPE[item.garmentType];
    if (
      isClothingCategory(category) &&
      !LOUNGE_BOTTOM_TYPES.has(item.garmentType)
    ) {
      totalClothingCount += 1;
    }
    if (item.garmentType === "overshirt") {
      hasOvershirtInScope = true;
    }

    const ordinal = lockedOrdinalByType.get(item.garmentType) ?? 0;
    lockedOrdinalByType.set(item.garmentType, ordinal + 1);

    const normalizedHex = normalizeHex(item.colorHex);
    const matchedSwatch =
      swatchByHex.get(normalizedHex) ??
      findGarmentMaterialSwatch(item.colorHex, item.garmentType, palette);
    const lineage =
      matchedSwatch === undefined
        ? findReductionLineage(item.colorHex, item.garmentType, track, palette)
        : null;
    const effectiveSwatchName =
      matchedSwatch?.name ?? lineage?.targetSwatch.name;
    const swatchName = effectiveSwatchName ?? item.colorName;

    if (effectiveSwatchName !== undefined) {
      let counts = typeColorCounts.get(item.garmentType);
      if (counts === undefined) {
        counts = new Map<string, number>();
        typeColorCounts.set(item.garmentType, counts);
      }
      counts.set(
        effectiveSwatchName,
        (counts.get(effectiveSwatchName) ?? 0) + 1,
      );

      if (CORE_BOTTOM_GARMENT_TYPES.has(item.garmentType)) {
        coreBottomClaims.add(effectiveSwatchName);
      }
    }

    placed.push({
      garmentType: item.garmentType,
      poolId: getGarmentPoolId(item.garmentType, track),
      category,
      zone: GARMENT_ZONE_BY_TYPE[item.garmentType],
      season: item.season,
      ordinal,
      swatchName,
      colorHex: normalizedHex,
      oklch: swatchOklchByHex.get(normalizedHex) ?? hexToOklch(item.colorHex),
      role: matchedSwatch?.role ?? lineage?.sourceSwatch.role,
    });
  }

  for (const slot of slotsToFill) {
    if (
      isClothingCategory(GARMENT_CATEGORY_BY_TYPE[slot.garmentType]) &&
      !LOUNGE_BOTTOM_TYPES.has(slot.garmentType)
    ) {
      totalClothingCount += 1;
    }
    if (slot.garmentType === "overshirt") {
      hasOvershirtInScope = true;
    }
  }

  const dressTiersByType = new Map<GarmentType, readonly DressTier[]>();
  const allTypes = new Set<GarmentType>([
    ...placed.map((entry) => entry.garmentType),
    ...slotsToFill.map((slot) => slot.garmentType),
  ]);
  for (const garmentType of allTypes) {
    dressTiersByType.set(garmentType, getGarmentDressTiers(garmentType, track));
  }

  let hasNonDeepAccent = false;
  let hasNonPastelAccent = false;
  for (const swatch of palette.swatches) {
    if (swatch.role !== "accent") {
      continue;
    }
    const oklch = swatchOklchByHex.get(normalizeHex(swatch.hex)) ?? null;
    if (oklch === null) {
      continue;
    }
    if (oklch.L >= WARM_SEASON_DEEP_ACCENT_MAX_LIGHTNESS) {
      hasNonDeepAccent = true;
    }
    if (oklch.L < COLD_SEASON_PASTEL_ACCENT_MIN_LIGHTNESS) {
      hasNonPastelAccent = true;
    }
    if (hasNonDeepAccent && hasNonPastelAccent) {
      break;
    }
  }

  return {
    palette,
    routine,
    track,
    totalClothingCount,
    hasOvershirtInScope,
    hasNonDeepAccent,
    hasNonPastelAccent,
    placed,
    typeColorCounts,
    coreBottomClaims,
    vividTracker: createVividTracker(palette, lockedItems),
    dressTiersByType,
    swatchOklchByHex,
  };
}

function getSharedTierWeight(
  ledger: RackLedger,
  typeA: GarmentType,
  typeB: GarmentType,
): number {
  const tiersA = ledger.dressTiersByType.get(typeA);
  const tiersB = ledger.dressTiersByType.get(typeB);
  if (tiersA === undefined || tiersB === undefined) {
    return 0;
  }
  let weight = 0;
  for (const tier of tiersA) {
    if (tiersB.includes(tier)) {
      weight += Math.max(
        0.5,
        COVERAGE_DAYS_BY_TIER[ledger.routine.coverage[tier]],
      );
    }
  }
  return weight;
}

function shareCommonDressTier(
  ledger: RackLedger,
  typeA: GarmentType,
  typeB: GarmentType,
  typeC: GarmentType,
): boolean {
  const tiersA = ledger.dressTiersByType.get(typeA);
  const tiersB = ledger.dressTiersByType.get(typeB);
  const tiersC = ledger.dressTiersByType.get(typeC);
  if (tiersA === undefined || tiersB === undefined || tiersC === undefined) {
    return false;
  }
  return tiersA.some((tier) => tiersB.includes(tier) && tiersC.includes(tier));
}

export function getTanBeltBoost(
  garmentType: GarmentType,
  palette: ColorPalette,
  swatchName: string,
): number {
  return garmentType === "belt" &&
    palette.characteristics.leatherTone === "tan" &&
    palette.characteristics.depth === "light" &&
    swatchName === "Tan"
    ? 0.3
    : 0;
}

export function isSamePlacedColor(
  swatchHexNormalized: string,
  entry: PlacedRackEntry,
): boolean {
  return entry.colorHex === swatchHexNormalized;
}

function isCanonicalNavyTriadPair(
  swatchName: string,
  slot: CoachSlotRequest,
  entry: PlacedRackEntry,
): boolean {
  return (
    swatchName === "Navy" &&
    slot.ordinal === 0 &&
    entry.ordinal === 0 &&
    NAVY_TRIAD_TYPES.has(slot.garmentType) &&
    NAVY_TRIAD_TYPES.has(entry.garmentType)
  );
}

function isChinosLoafersLeadPair(
  slot: CoachSlotRequest,
  entry: PlacedRackEntry,
): boolean {
  return (
    slot.ordinal === 0 &&
    entry.ordinal === 0 &&
    ((slot.garmentType === "chinos" && entry.garmentType === "loafers") ||
      (slot.garmentType === "loafers" && entry.garmentType === "chinos"))
  );
}

export function computeCoWearContrastScore(
  ledger: RackLedger,
  slot: CoachSlotRequest,
  swatchHexNormalized: string,
  swatchName: string,
  swatchOklch: OklchColor | null,
): number {
  if (swatchOklch === null) {
    return 0;
  }

  let totalW = 0;
  let contrastSum = 0;

  for (const entry of ledger.placed) {
    if (
      LOUNGE_BOTTOM_TYPES.has(entry.garmentType) ||
      entry.oklch === null ||
      !seasonsOverlap(slot.season, entry.season) ||
      !areZonesCoWearable(slot.garmentType, entry.garmentType)
    ) {
      continue;
    }

    const w = getSharedTierWeight(ledger, slot.garmentType, entry.garmentType);
    if (w <= 0) {
      continue;
    }

    totalW += w;
    if (isSamePlacedColor(swatchHexNormalized, entry)) {
      const samePenalty =
        isCanonicalNavyTriadPair(swatchName, slot, entry) ||
        isChinosLoafersLeadPair(slot, entry)
          ? -0.15
          : -2.4;
      contrastSum += samePenalty * w;
      continue;
    }

    const dL = Math.abs(swatchOklch.L - entry.oklch.L);
    const dE = oklabDistance(swatchOklch, entry.oklch);
    if (dL >= 0.17 || dE >= 0.15) {
      contrastSum += 0.9 * w;
    } else if (dL < 0.08 && swatchOklch.C < 0.04 && entry.oklch.C < 0.04) {
      contrastSum += -0.8 * w;
    } else {
      contrastSum += 0.25 * w;
    }
  }

  return totalW > 0 ? (contrastSum / totalW) * 2.0 : 0;
}

export function computeSandwichScore(
  ledger: RackLedger,
  slot: CoachSlotRequest,
  swatchHexNormalized: string,
  swatchOklch: OklchColor | null,
): number {
  if (swatchOklch === null) {
    return 0;
  }

  const bottoms = ledger.placed.filter(
    (entry) =>
      entry.zone === "bottom" && !LOUNGE_BOTTOM_TYPES.has(entry.garmentType),
  );
  if (bottoms.length === 0) {
    return 0;
  }

  let frames = 0;
  let goodSandwiches = 0;

  if (slot.season !== "Warm") {
    const outers = ledger.placed.filter(
      (entry) => entry.zone === "outer-shell" || entry.garmentType === "blazer",
    );
    for (const bottom of bottoms) {
      if (
        bottom.season === "Warm" ||
        bottom.oklch === null ||
        !areZonesCoWearable(slot.garmentType, bottom.garmentType)
      ) {
        continue;
      }
      for (const outer of outers) {
        if (
          outer.season === "Warm" ||
          outer.oklch === null ||
          !areZonesCoWearable(slot.garmentType, outer.garmentType) ||
          !areZonesCoWearable(bottom.garmentType, outer.garmentType) ||
          !shareCommonDressTier(
            ledger,
            slot.garmentType,
            bottom.garmentType,
            outer.garmentType,
          )
        ) {
          continue;
        }
        frames += 1;

        const distinctFromBoth =
          !isSamePlacedColor(swatchHexNormalized, bottom) &&
          !isSamePlacedColor(swatchHexNormalized, outer);
        if (!distinctFromBoth) {
          continue;
        }

        const dLb = Math.abs(swatchOklch.L - bottom.oklch.L);
        const dLo = Math.abs(swatchOklch.L - outer.oklch.L);
        if ((dLb >= 0.14 && dLo >= 0.14) || swatchOklch.C >= 0.065) {
          goodSandwiches += 1.0;
        } else if (dLb >= 0.14 || dLo >= 0.14) {
          goodSandwiches += 0.45;
        }
      }
    }
  }

  if (slot.season !== "Cold") {
    const footwear = ledger.placed.filter((entry) => entry.zone === "footwear");
    for (const bottom of bottoms) {
      if (
        bottom.season === "Cold" ||
        bottom.oklch === null ||
        !areZonesCoWearable(slot.garmentType, bottom.garmentType)
      ) {
        continue;
      }
      for (const shoe of footwear) {
        if (
          shoe.season === "Cold" ||
          shoe.oklch === null ||
          !areZonesCoWearable(bottom.garmentType, shoe.garmentType) ||
          !shareCommonDressTier(
            ledger,
            slot.garmentType,
            bottom.garmentType,
            shoe.garmentType,
          )
        ) {
          continue;
        }
        frames += 1;

        if (isSamePlacedColor(swatchHexNormalized, bottom)) {
          continue;
        }

        const dLb = Math.abs(swatchOklch.L - bottom.oklch.L);
        const topBottomContrast = dLb >= 0.15 || swatchOklch.C >= 0.065;
        if (!topBottomContrast) {
          continue;
        }

        const dLShoeBottom = Math.abs(shoe.oklch.L - bottom.oklch.L);
        const dLTopShoe = Math.abs(swatchOklch.L - shoe.oklch.L);
        if (dLShoeBottom >= 0.14 && dLTopShoe <= 0.18) {
          goodSandwiches += 1.0;
        } else {
          goodSandwiches += 0.55;
        }
      }
    }
  }

  return frames > 0 ? (goodSandwiches / frames) * 1.9 : 0;
}
