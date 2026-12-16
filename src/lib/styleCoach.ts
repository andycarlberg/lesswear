import {
  evaluateShoppability,
  isEarthGreenTwillName,
  isPureLeatherBrownName,
  MAX_VIVID_ITEMS,
  SIBLING_DISTINCTNESS_MIN_OKLAB_DISTANCE,
  SIBLING_NEAR_DUPLICATE_PENALTY,
  VIVID_ELIGIBLE_GARMENT_TYPES,
  WARM_SEASON_DEEP_ACCENT_MAX_LIGHTNESS,
  WARM_SEASON_DEEP_ACCENT_PENALTY,
} from "@/data/garmentCoaching";
import {
  CORE_BOTTOM_GARMENT_TYPES,
  FINISH_ORDER_BY_GARMENT_TYPE,
  getSwatchFinishAffinities,
  isFootwearLeadAllowed,
  LEATHER_TONE_NAMES,
  type MaterialFinish,
} from "@/data/garmentMaterials";
import { DEFAULT_COLOR_APPETITE } from "@/data/palettes";
import {
  COVERAGE_DAYS_BY_TIER,
  type FunctionalPoolId,
} from "@/data/scheduleSizingTables";
import {
  GARMENT_ZONE_BY_TYPE,
  type OutfitZone,
  SIBLING_DISTINCTNESS_EXEMPT_TYPES,
  SIBLING_DISTINCTNESS_FOCAL_TYPES,
  SOCIAL_TIER_WEIGHT,
} from "@/data/silhouetteCoachingTables";
import { SWATCH_CATALOG_LIST } from "@/data/swatchCatalog";
import {
  hexToOklch,
  isValidHex,
  type OklchColor,
  oklabDistance,
} from "@/lib/color";
import { getGarmentDressTiers } from "@/lib/garmentPurpose";
import {
  areZonesCoWearable,
  getFocalMultiplier,
  getGarmentPoolId,
} from "@/lib/seeding";
import {
  type Category,
  type ColorAppetite,
  type ColorPalette,
  type ColorSwatch,
  DEFAULT_WARDROBE_TRACK,
  type DressTier,
  GARMENT_CATEGORY_BY_TYPE,
  type GarmentType,
  type PaletteMoodTuning,
  type Season,
  type StarterRoutine,
  type SwatchRole,
  type WardrobeItem,
  type WardrobeTrack,
} from "@/types/wardrobe";

const VIVID_CATALOG_NAMES: ReadonlySet<string> = new Set(
  SWATCH_CATALOG_LIST.filter((entry) => entry.chroma === "vivid").map(
    (entry) => entry.name,
  ),
);

const VIVID_CATALOG_HEX_TO_NAME: ReadonlyMap<string, string> = new Map(
  SWATCH_CATALOG_LIST.filter((entry) => entry.chroma === "vivid").map(
    (entry) => [entry.hex.toUpperCase(), entry.name],
  ),
);

const WHITE_SWATCH_NAMES: ReadonlySet<string> = new Set([
  "Soft White",
  "Crisp White",
  "White",
  "Cream",
  "Ivory",
  "Off-White",
]);

const LIGHT_BASE_NEUTRAL_NAMES: ReadonlySet<string> = new Set([
  "Taupe",
  "Stone",
  "Sand",
  "Khaki",
  "Camel",
  "Oatmeal",
  "Light Gray",
  "Warm Gray",
]);

const LIGHT_MID_TWILL_NEUTRAL_NAMES: ReadonlySet<string> = new Set([
  ...LIGHT_BASE_NEUTRAL_NAMES,
  "Pewter",
]);

const DARK_BLUE_ANCHOR_NAMES: ReadonlySet<string> = new Set([
  "Navy",
  "Dark Indigo",
  "Slate Blue",
]);

const DARK_NEUTRAL_FABRIC_NAMES: ReadonlySet<string> = new Set([
  "Black",
  "Charcoal",
  "Chocolate Brown",
  "Espresso",
]);

const EARTH_GREEN_TWILL_NAMES: ReadonlySet<string> = new Set([
  "Olive",
  "Sage",
  "Pine Green",
  "Forest Green",
]);

const SHIRTING_BLUE_NAMES: ReadonlySet<string> = new Set([
  "Light Blue",
  "Sky Blue",
  "Dusty Blue",
  "Chambray Blue",
  "Ice Blue",
]);

const FORMAL_SAFE_ACCENT_NAMES: ReadonlySet<string> = new Set([
  "Burgundy",
  "Plum",
  "Deep Teal",
  "Pine Green",
  "Forest Green",
  "Emerald",
  "Royal Blue",
  "Cobalt",
  "Crimson",
  "Violet",
]);

const OXBLOOD_SECONDARY_ALLOWED_TYPES: ReadonlySet<GarmentType> = new Set([
  "oxfords",
  "dress-shoes",
  "boots",
  "loafers",
  "flats",
  "watch",
  "belt",
]);

const FLAGSHIP_OVERCOAT_LEAD_TYPES: ReadonlySet<GarmentType> = new Set([
  "coat",
  "trench-coat",
  "suit",
]);

const NAVY_TRIAD_TYPES: ReadonlySet<GarmentType> = new Set([
  "jeans",
  "blazer",
  "coat",
]);

const LOUNGE_BOTTOM_TYPES: ReadonlySet<GarmentType> = new Set([
  "joggers",
  "lounge-shorts",
  "leggings",
]);

const SOFT_SHOE_TYPES: ReadonlySet<GarmentType> = new Set([
  "loafers",
  "flats",
  "sandals",
]);

const FORMAL_ACCESSORY_TYPES: ReadonlySet<GarmentType> = new Set([
  "tie",
  "pocket-square",
  "scarf",
]);

const PASS_1_PRIMARY_BOTTOM_TYPES: readonly GarmentType[] = [
  "jeans",
  "chinos",
  "trousers",
  "midi-skirt",
  "work-dress",
  "shorts",
];

const CARRY_AND_EVENING_ACCESSORY_TYPES: ReadonlySet<GarmentType> = new Set([
  "clutch",
  "crossbody",
  "tote",
  "bag",
  "sling",
]);

const PASS_1_ORDERED_TYPES: readonly GarmentType[] = [
  "jeans",
  "chinos",
  "trousers",
  "midi-skirt",
  "work-dress",
  "shorts",
  "leggings",
  "joggers",
  "lounge-shorts",
  "oxfords",
  "dress-shoes",
  "boots",
  "heels",
  "belt",
  "watch",
  "sneakers",
  "loafers",
  "flats",
  "sandals",
];

const PASS_2_ORDERED_TYPES: readonly GarmentType[] = [
  "suit",
  "coat",
  "trench-coat",
  "blazer",
  "jacket",
];

const PASS_3_ORDERED_TYPES: readonly GarmentType[] = [
  "dress-shirt",
  "ocbd",
  "button-down",
  "crewneck-tee",
  "long-sleeve-tee",
  "tank-top",
  "blouse",
  "polo",
  "short-sleeve-shirt",
];

const PASS_4B_EXEMPT_UTILITY_TOP_TYPES: ReadonlySet<GarmentType> = new Set([
  "crewneck-tee",
  "long-sleeve-tee",
  "tank-top",
]);

const PASS_4B_ORDERED_TYPES: readonly GarmentType[] = [
  "overshirt",
  "sweater",
  "cardigan",
  "quarter-zip",
  "flannel",
  "hoodie",
  "turtleneck",
  "knit-top",
  "blouse",
  "henley",
  "short-sleeve-shirt",
  "polo",
  "ocbd",
  "button-down",
  "day-dress",
  "long-sleeve-tee",
  "tank-top",
  "crewneck-tee",
];

const PASS_5_ORDERED_TYPES: readonly GarmentType[] = [
  "formal-dress",
  "tie",
  "pocket-square",
  "scarf",
  "clutch",
  "crossbody",
  "tote",
  "sling",
  "bag",
  "sunglasses",
];

const PASS_5_ACCENT_ELIGIBLE_TYPES: ReadonlySet<GarmentType> = new Set([
  "tie",
  "pocket-square",
  "scarf",
  "clutch",
  "crossbody",
  "formal-dress",
]);

const PASS_5_ALWAYS_ACCENT_TYPES: ReadonlySet<GarmentType> = new Set([
  "tie",
  "formal-dress",
  "clutch",
]);

const TARGET_ACCENT_RATIO_BY_APPETITE: Readonly<Record<ColorAppetite, number>> =
  {
    minimal: 0.08,
    balanced: 0.16,
    rich: 0.24,
  };

const BRIGHT_POP_CATEGORY_ORDER: readonly Category[] = [
  "Layers & Outerwear",
  "Base Tops",
  "Dresses & One-Pieces",
  "Shoes",
  "Accessories",
];

function normalizeHex(hex: string): string {
  return hex.trim().toUpperCase();
}

function isClothingCategory(category: Category): boolean {
  return category !== "Shoes" && category !== "Accessories";
}

function seasonsOverlap(seasonA: Season, seasonB: Season): boolean {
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

function recordSwatchInVividTracker(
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
  readonly placed: PlacedRackEntry[];
  readonly typeColorCounts: Map<GarmentType, Map<string, number>>;
  readonly coreBottomClaims: Set<string>;
  readonly vividTracker: VividTracker;
  readonly dressTiersByType: ReadonlyMap<GarmentType, readonly DressTier[]>;
  readonly swatchOklchByHex: ReadonlyMap<string, OklchColor | null>;
}

function createRackLedger(params: {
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
    const matchedSwatch = swatchByHex.get(normalizedHex);
    const swatchName = matchedSwatch?.name ?? item.colorName;

    if (matchedSwatch !== undefined) {
      let counts = typeColorCounts.get(item.garmentType);
      if (counts === undefined) {
        counts = new Map<string, number>();
        typeColorCounts.set(item.garmentType, counts);
      }
      counts.set(matchedSwatch.name, (counts.get(matchedSwatch.name) ?? 0) + 1);

      if (CORE_BOTTOM_GARMENT_TYPES.has(item.garmentType)) {
        coreBottomClaims.add(matchedSwatch.name);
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
      role: matchedSwatch?.role,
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
  for (const swatch of palette.swatches) {
    const oklch = swatchOklchByHex.get(normalizeHex(swatch.hex)) ?? null;
    if (
      swatch.role === "accent" &&
      oklch !== null &&
      oklch.L >= WARM_SEASON_DEEP_ACCENT_MAX_LIGHTNESS
    ) {
      hasNonDeepAccent = true;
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

function getTanBeltBoost(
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

function isSamePlacedColor(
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

function computeCoWearContrastScore(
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

function computeSandwichScore(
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

interface ScoreSlotOptions {
  readonly allowAccents: boolean;
  readonly forceAccentOnly?: boolean | undefined;
  readonly unusedAccentsOnly?: boolean | undefined;
  readonly accentUsagePenalty?: number | undefined;
  readonly usePass4BTiers?: boolean | undefined;
  readonly swatchIndex: number;
}

function isFocalSiblingType(type: GarmentType): boolean {
  return (
    SIBLING_DISTINCTNESS_FOCAL_TYPES.has(type) &&
    !SIBLING_DISTINCTNESS_EXEMPT_TYPES.has(type)
  );
}

function getFocalSiblingKey(
  garmentType: GarmentType,
  poolId: FunctionalPoolId | null,
): string {
  return poolId ?? garmentType;
}

function countSameFocalPoolColor(
  ledger: RackLedger,
  slot: CoachSlotRequest,
  swatchName: string,
): number {
  if (!isFocalSiblingType(slot.garmentType)) {
    return 0;
  }
  const slotPoolId =
    slot.poolId !== undefined
      ? slot.poolId
      : getGarmentPoolId(slot.garmentType, ledger.track);
  const slotKey = getFocalSiblingKey(slot.garmentType, slotPoolId);
  let count = 0;
  for (const entry of ledger.placed) {
    if (
      isFocalSiblingType(entry.garmentType) &&
      getFocalSiblingKey(entry.garmentType, entry.poolId) === slotKey &&
      entry.swatchName === swatchName
    ) {
      count += 1;
    }
  }
  return count;
}

function hasNearDuplicateFocalSibling(
  ledger: RackLedger,
  slot: CoachSlotRequest,
  swatch: ColorSwatch,
): boolean {
  if (!isFocalSiblingType(slot.garmentType)) {
    return false;
  }
  const swatchOklch =
    ledger.swatchOklchByHex.get(normalizeHex(swatch.hex)) ??
    hexToOklch(swatch.hex);
  if (swatchOklch === null) {
    return false;
  }
  const slotPoolId =
    slot.poolId !== undefined
      ? slot.poolId
      : getGarmentPoolId(slot.garmentType, ledger.track);
  const slotKey = getFocalSiblingKey(slot.garmentType, slotPoolId);
  for (const entry of ledger.placed) {
    if (
      isFocalSiblingType(entry.garmentType) &&
      getFocalSiblingKey(entry.garmentType, entry.poolId) === slotKey &&
      entry.oklch !== null &&
      oklabDistance(swatchOklch, entry.oklch) <
        SIBLING_DISTINCTNESS_MIN_OKLAB_DISTANCE
    ) {
      return true;
    }
  }
  return false;
}

/** Returns whether an accent swatch's OKLab lightness reads as a cold-weather textile. */
function isDeepAccentSwatch(ledger: RackLedger, swatch: ColorSwatch): boolean {
  const oklch =
    ledger.swatchOklchByHex.get(normalizeHex(swatch.hex)) ??
    hexToOklch(swatch.hex);
  return oklch !== null && oklch.L < WARM_SEASON_DEEP_ACCENT_MAX_LIGHTNESS;
}

function isSwatchFeasibleForSlot(
  ledger: RackLedger,
  slot: CoachSlotRequest,
  swatch: ColorSwatch,
  options: ScoreSlotOptions,
): boolean {
  if (options.forceAccentOnly) {
    if (swatch.role !== "accent") {
      return false;
    }
    // Pass 4A accent-budget filter: niche-tier swatches never spend the
    // budget (a solid plum flannel is a rare retail find). This is a filter,
    // not a penalty — the slot is skipped without consuming budget, and the
    // swatch stays reachable on keeper silhouettes in later passes.
    if (
      evaluateShoppability(slot.garmentType, swatch, slot.ordinal).tier ===
      "niche"
    ) {
      return false;
    }
    // Pass 4A warm-depth budget guard: a deep accent never spends the accent
    // budget on a Warm-season slot while the palette offers a lighter accent
    // (deep accents read as cold-weather textiles); the slot defers to Pass
    // 4B neutrals and the budget flows to lower-ROI focal slots. When every
    // palette accent is deep, deep accents are the only accents available
    // and still place — the scored penalty below then applies.
    if (
      slot.season === "Warm" &&
      ledger.hasNonDeepAccent &&
      isDeepAccentSwatch(ledger, swatch)
    ) {
      return false;
    }
    if (options.unusedAccentsOnly === true) {
      const normalizedSwatchHex = normalizeHex(swatch.hex);
      if (
        ledger.placed.some(
          (entry) =>
            !LOUNGE_BOTTOM_TYPES.has(entry.garmentType) &&
            isSamePlacedColor(normalizedSwatchHex, entry),
        )
      ) {
        return false;
      }
    }
    const sameTypeUsed =
      ledger.typeColorCounts.get(slot.garmentType)?.get(swatch.name) ?? 0;
    if (
      sameTypeUsed > 0 ||
      countSameFocalPoolColor(ledger, slot, swatch.name) > 0 ||
      hasNearDuplicateFocalSibling(ledger, slot, swatch)
    ) {
      return false;
    }
  }

  if (!options.allowAccents && swatch.role === "accent") {
    const isSecondaryOxblood =
      swatch.name === "Burgundy" &&
      slot.ordinal >= 1 &&
      OXBLOOD_SECONDARY_ALLOWED_TYPES.has(slot.garmentType);
    if (!isSecondaryOxblood) {
      return false;
    }
  }

  if (swatch.isStatement === true) {
    const category = GARMENT_CATEGORY_BY_TYPE[slot.garmentType];
    if (!isStatementAllowed(slot.garmentType, category, ledger.vividTracker)) {
      return false;
    }
    const canonicalStatement =
      resolveStatementCanonicalName(ledger.palette, swatch.name, swatch.hex) ??
      swatch.name;
    if (ledger.vividTracker.usedVividColors.has(canonicalStatement)) {
      return false;
    }
  }

  return true;
}

function scoreSwatchForSlot(
  ledger: RackLedger,
  slot: CoachSlotRequest,
  swatch: ColorSwatch,
  options: ScoreSlotOptions,
): number {
  if (!isSwatchFeasibleForSlot(ledger, slot, swatch, options)) {
    return Number.NEGATIVE_INFINITY;
  }

  const shop = evaluateShoppability(slot.garmentType, swatch, slot.ordinal);
  if (shop.tier === "forbidden") {
    return Number.NEGATIVE_INFINITY;
  }

  const sameTypeUsed =
    ledger.typeColorCounts.get(slot.garmentType)?.get(swatch.name) ?? 0;
  const effectiveSameCount = Math.max(
    sameTypeUsed,
    countSameFocalPoolColor(ledger, slot, swatch.name),
  );

  // #66 sneaker-vs-core-bottom guard
  if (
    slot.garmentType === "sneakers" &&
    ledger.coreBottomClaims.has(swatch.name)
  ) {
    return (
      (slot.ordinal >= 1 ? -1000 : -25) +
      shop.score -
      sameTypeUsed * 2000 -
      options.swatchIndex * 0.001
    );
  }

  const category = GARMENT_CATEGORY_BY_TYPE[slot.garmentType];
  const zone = GARMENT_ZONE_BY_TYPE[slot.garmentType];
  const normalizedHex = normalizeHex(swatch.hex);
  const swatchOklch =
    ledger.swatchOklchByHex.get(normalizedHex) ?? hexToOklch(swatch.hex);
  const isFlagshipOvercoatLead =
    FLAGSHIP_OVERCOAT_LEAD_TYPES.has(slot.garmentType) && slot.ordinal === 0;

  let score =
    shop.score * (slot.ordinal === 0 ? 1.4 : 1.0) - effectiveSameCount * 2000;

  // Warm-season depth: deep accents (OKLab L below the warm threshold — Plum,
  // Burgundy) read as cold-weather textiles; warm-season garments lean lighter
  // and airier. Scored across all passes, never a veto — a deep accent must
  // still place when it is the only accent available. Scoped to Warm slots
  // only: Year-Round tees legitimately carry deep accents, and Cold slots
  // want depth.
  if (
    slot.season === "Warm" &&
    (swatch.role === "accent" || options.usePass4BTiers === true) &&
    swatchOklch !== null &&
    swatchOklch.L < WARM_SEASON_DEEP_ACCENT_MAX_LIGHTNESS
  ) {
    score -= WARM_SEASON_DEEP_ACCENT_PENALTY;
  }

  // Sibling distinctness: two near-identical focal garments (including
  // interchangeable pool mates like sweater + quarter-zip/cardigan) read as
  // an accidental repeat. Scoped to focal-vs-focal pairs only — base tees and
  // lounge bottoms are exempt, and non-focal utility items never penalize
  // focal pool mates (e.g. long-sleeve-tee vs. henley).
  if (isFocalSiblingType(slot.garmentType)) {
    const slotPoolId =
      slot.poolId !== undefined
        ? slot.poolId
        : getGarmentPoolId(slot.garmentType, ledger.track);
    const slotKey = getFocalSiblingKey(slot.garmentType, slotPoolId);
    for (const entry of ledger.placed) {
      if (
        isFocalSiblingType(entry.garmentType) &&
        getFocalSiblingKey(entry.garmentType, entry.poolId) === slotKey &&
        entry.oklch !== null &&
        swatchOklch !== null &&
        oklabDistance(swatchOklch, entry.oklch) <
          SIBLING_DISTINCTNESS_MIN_OKLAB_DISTANCE
      ) {
        score -= SIBLING_NEAR_DUPLICATE_PENALTY;
      }
    }
  }

  if (!isFlagshipOvercoatLead) {
    score += computeCoWearContrastScore(
      ledger,
      slot,
      normalizedHex,
      swatch.name,
      swatchOklch,
    );
  }

  // Cold mid-layer coat contrast & jacket <-> overshirt diversity
  if (zone === "knit-mid" || zone === "shirt-jacket") {
    const coatLeadMatches = ledger.placed.some(
      (entry) =>
        entry.garmentType === "coat" &&
        entry.ordinal === 0 &&
        isSamePlacedColor(normalizedHex, entry),
    );
    if (coatLeadMatches) {
      score -= 2.6;
    }
  }
  if (slot.garmentType === "overshirt") {
    const jacketMatches = ledger.placed.some(
      (entry) =>
        entry.garmentType === "jacket" &&
        isSamePlacedColor(normalizedHex, entry),
    );
    if (jacketMatches) {
      score -= 1.6;
    }
  }
  if (
    slot.garmentType === "jacket" &&
    ledger.hasOvershirtInScope &&
    isEarthGreenTwillName(swatch.name)
  ) {
    score -= 0.45;
  }

  // Sandwich score
  if (zone === "knit-mid" || zone === "shirt-jacket" || zone === "base-top") {
    score += computeSandwichScore(ledger, slot, normalizedHex, swatchOklch);
  }

  // Bottom polarity diversity (non-lounge bottoms)
  if (
    zone === "bottom" &&
    !LOUNGE_BOTTOM_TYPES.has(slot.garmentType) &&
    swatchOklch !== null
  ) {
    const peerBottoms = ledger.placed.filter(
      (entry) =>
        entry.zone === "bottom" &&
        !LOUNGE_BOTTOM_TYPES.has(entry.garmentType) &&
        seasonsOverlap(slot.season, entry.season),
    );
    if (peerBottoms.length > 0) {
      const hasLightPeer = peerBottoms.some(
        (entry) => entry.oklch !== null && entry.oklch.L >= 0.5,
      );
      if (!hasLightPeer && swatchOklch.L >= 0.5) {
        score += 1.4;
      }
      const hasDarkPeer = peerBottoms.some(
        (entry) => entry.oklch !== null && entry.oklch.L < 0.48,
      );
      if (!hasDarkPeer && swatchOklch.L < 0.48) {
        score += 1.2;
      }
    }
  }

  // Clothing zone & wardrobe concentration budget (home-only lounge bottoms excluded)
  if (
    isClothingCategory(category) &&
    !isFlagshipOvercoatLead &&
    !LOUNGE_BOTTOM_TYPES.has(slot.garmentType)
  ) {
    let sameZoneCount = 0;
    let clothingCountWithColor = 0;
    let totalPlacedWithColor = 0;

    for (const entry of ledger.placed) {
      if (
        LOUNGE_BOTTOM_TYPES.has(entry.garmentType) ||
        !isSamePlacedColor(normalizedHex, entry)
      ) {
        continue;
      }
      totalPlacedWithColor += 1;
      if (entry.zone === zone) {
        sameZoneCount += 1;
      }
      if (isClothingCategory(entry.category)) {
        clothingCountWithColor += 1;
      }
    }

    score -= sameZoneCount * 1.65;
    const share =
      clothingCountWithColor / Math.max(12, ledger.totalClothingCount);
    score -=
      share >= 0.18
        ? ((share - 0.15) * 20) ** 1.4
        : clothingCountWithColor * 0.35;

    if (
      totalPlacedWithColor === 0 &&
      !isPureLeatherBrownName(swatch.name) &&
      (zone === "base-top" ||
        zone === "knit-mid" ||
        zone === "shirt-jacket" ||
        zone === "one-piece")
    ) {
      score += 1.5;
    }
  }

  // Footwear & formal accessory polish
  if (SOFT_SHOE_TYPES.has(slot.garmentType)) {
    let siblingSoftUsed = 0;
    for (const entry of ledger.placed) {
      if (
        entry.garmentType !== slot.garmentType &&
        SOFT_SHOE_TYPES.has(entry.garmentType) &&
        isSamePlacedColor(normalizedHex, entry)
      ) {
        siblingSoftUsed += 1;
      }
    }
    score -= siblingSoftUsed * 0.35;
  }

  score += getTanBeltBoost(slot.garmentType, ledger.palette, swatch.name);

  if (CARRY_AND_EVENING_ACCESSORY_TYPES.has(slot.garmentType)) {
    let sameAccessoryColorCount = 0;
    for (const entry of ledger.placed) {
      if (
        entry.category === "Accessories" &&
        isSamePlacedColor(normalizedHex, entry)
      ) {
        sameAccessoryColorCount += 1;
      }
    }
    score -= sameAccessoryColorCount * 1.8;
  }

  if (FORMAL_ACCESSORY_TYPES.has(slot.garmentType)) {
    const matchesType = (targetType: GarmentType): boolean =>
      ledger.placed.some(
        (entry) =>
          entry.garmentType === targetType &&
          isSamePlacedColor(normalizedHex, entry),
      );
    if (slot.garmentType === "tie" && matchesType("dress-shirt")) {
      score -= 3.5;
    } else if (slot.garmentType === "scarf" && matchesType("coat")) {
      score -= 2.2;
    } else if (
      matchesType("suit") ||
      matchesType("dress-shirt") ||
      matchesType("coat")
    ) {
      score -= 0.8;
    }
  }

  if (
    options.accentUsagePenalty !== undefined &&
    options.accentUsagePenalty > 0
  ) {
    const accentUsageCount = ledger.placed.filter(
      (entry) =>
        !LOUNGE_BOTTOM_TYPES.has(entry.garmentType) &&
        isSamePlacedColor(normalizedHex, entry),
    ).length;
    score -= accentUsageCount * options.accentUsagePenalty;
  }

  return score - options.swatchIndex * 0.001;
}

function narrowCandidates<T>(
  pool: readonly T[],
  predicate: (candidate: T) => boolean,
): readonly T[] {
  const next = pool.filter(predicate);
  return next.length > 0 ? next : pool;
}

function pickBestSwatchForSlot(
  ledger: RackLedger,
  slot: CoachSlotRequest,
  options: Omit<ScoreSlotOptions, "swatchIndex">,
): ColorSwatch | null {
  if (options.usePass4BTiers === true) {
    interface Pass4BCandidate {
      readonly swatch: ColorSwatch;
      readonly index: number;
      readonly tier: ReturnType<typeof evaluateShoppability>["tier"];
    }
    let pool: readonly Pass4BCandidate[] = ledger.palette.swatches
      .map((swatch, index) => ({
        swatch,
        index,
        tier: evaluateShoppability(slot.garmentType, swatch, slot.ordinal).tier,
      }))
      .filter(
        ({ swatch, index, tier }) =>
          tier !== "forbidden" &&
          isSwatchFeasibleForSlot(ledger, slot, swatch, {
            ...options,
            swatchIndex: index,
          }),
      );

    if (pool.length === 0) {
      return null;
    }

    const effectiveSameCount = (swatchName: string): number =>
      Math.max(
        ledger.typeColorCounts.get(slot.garmentType)?.get(swatchName) ?? 0,
        countSameFocalPoolColor(ledger, slot, swatchName),
      );

    if (PASS_4B_EXEMPT_UTILITY_TOP_TYPES.has(slot.garmentType)) {
      pool = narrowCandidates(pool, (c) => c.tier !== "niche");
      pool = narrowCandidates(
        pool,
        (c) => effectiveSameCount(c.swatch.name) === 0,
      );
    } else {
      pool = narrowCandidates(
        pool,
        (c) => effectiveSameCount(c.swatch.name) === 0,
      );
      pool = narrowCandidates(pool, (c) => c.tier !== "niche");
    }

    if (isFocalSiblingType(slot.garmentType)) {
      pool = narrowCandidates(
        pool,
        (c) => !hasNearDuplicateFocalSibling(ledger, slot, c.swatch),
      );
    }

    if (slot.garmentType === "overshirt") {
      pool = narrowCandidates(
        pool,
        (c) =>
          !ledger.placed.some(
            (entry) =>
              entry.garmentType === "jacket" &&
              isSamePlacedColor(normalizeHex(c.swatch.hex), entry),
          ),
      );
    }

    if (slot.season === "Warm") {
      pool = narrowCandidates(pool, (c) => {
        const oklch =
          ledger.swatchOklchByHex.get(normalizeHex(c.swatch.hex)) ??
          hexToOklch(c.swatch.hex);
        return (
          oklch === null || oklch.L >= WARM_SEASON_DEEP_ACCENT_MAX_LIGHTNESS
        );
      });
    }

    let bestSwatch: ColorSwatch | null = null;
    let bestScore = Number.NEGATIVE_INFINITY;
    for (const candidate of pool) {
      const candidateScore = scoreSwatchForSlot(
        ledger,
        slot,
        candidate.swatch,
        {
          ...options,
          swatchIndex: candidate.index,
        },
      );
      if (candidateScore > bestScore) {
        bestScore = candidateScore;
        bestSwatch = candidate.swatch;
      }
    }
    return bestSwatch;
  }

  let bestSwatch: ColorSwatch | null = null;
  let bestScore = Number.NEGATIVE_INFINITY;

  for (let index = 0; index < ledger.palette.swatches.length; index += 1) {
    const swatch = ledger.palette.swatches[index];
    if (swatch === undefined) {
      continue;
    }
    const candidateScore = scoreSwatchForSlot(ledger, slot, swatch, {
      ...options,
      swatchIndex: index,
    });
    if (candidateScore > bestScore) {
      bestScore = candidateScore;
      bestSwatch = swatch;
    }
  }

  return bestSwatch;
}

function commitSlotAllocation(
  ledger: RackLedger,
  slotIndex: number,
  slot: CoachSlotRequest,
  swatch: ColorSwatch,
  results: (ColorSwatch | undefined)[],
): void {
  const category = GARMENT_CATEGORY_BY_TYPE[slot.garmentType];
  const normalizedHex = normalizeHex(swatch.hex);

  results[slotIndex] = swatch;

  let counts = ledger.typeColorCounts.get(slot.garmentType);
  if (counts === undefined) {
    counts = new Map<string, number>();
    ledger.typeColorCounts.set(slot.garmentType, counts);
  }
  counts.set(swatch.name, (counts.get(swatch.name) ?? 0) + 1);

  if (CORE_BOTTOM_GARMENT_TYPES.has(slot.garmentType)) {
    ledger.coreBottomClaims.add(swatch.name);
  }

  recordSwatchInVividTracker(
    ledger.vividTracker,
    ledger.palette,
    category,
    swatch,
  );

  ledger.placed.push({
    garmentType: slot.garmentType,
    poolId:
      slot.poolId !== undefined
        ? slot.poolId
        : getGarmentPoolId(slot.garmentType, ledger.track),
    category,
    zone: GARMENT_ZONE_BY_TYPE[slot.garmentType],
    season: slot.season,
    ordinal: slot.ordinal,
    swatchName: swatch.name,
    colorHex: normalizedHex,
    oklch: ledger.swatchOklchByHex.get(normalizedHex) ?? hexToOklch(swatch.hex),
    role: swatch.role,
  });
}

function pickFallbackSwatch(
  ledger: RackLedger,
  slot: CoachSlotRequest,
): ColorSwatch {
  const category = GARMENT_CATEGORY_BY_TYPE[slot.garmentType];
  const statementAllowed = isStatementAllowed(
    slot.garmentType,
    category,
    ledger.vividTracker,
  );
  if (!statementAllowed) {
    const nonStatement = ledger.palette.swatches.find(
      (swatch) => swatch.isStatement !== true,
    );
    if (nonStatement !== undefined) {
      return nonStatement;
    }
  }
  const first = ledger.palette.swatches[0];
  if (first === undefined) {
    throw new Error(`Palette "${ledger.palette.id}" has no swatches.`);
  }
  return first;
}

function getLoungeAnchorPool(
  palette: ColorPalette,
  garmentType: GarmentType,
): readonly ColorSwatch[] {
  const anchorPool = palette.swatches
    .filter(
      (swatch) =>
        swatch.role === "anchor" &&
        evaluateShoppability(garmentType, swatch, 0).tier !== "forbidden",
    )
    .slice(0, 3);
  if (anchorPool.length > 0) {
    return anchorPool;
  }
  return palette.swatches
    .filter(
      (swatch) =>
        swatch.role !== "accent" &&
        evaluateShoppability(garmentType, swatch, 0).tier !== "forbidden",
    )
    .slice(0, 3);
}

function pickLoungeAnchorSwatch(
  ledger: RackLedger,
  slot: CoachSlotRequest,
): ColorSwatch | null {
  const pool = getLoungeAnchorPool(ledger.palette, slot.garmentType);
  if (pool.length === 0) {
    return null;
  }
  const counts = ledger.typeColorCounts.get(slot.garmentType);
  let bestSwatch: ColorSwatch | null = null;
  let bestCount = Number.POSITIVE_INFINITY;
  for (const swatch of pool) {
    const count = counts?.get(swatch.name) ?? 0;
    if (count < bestCount) {
      bestCount = count;
      bestSwatch = swatch;
    }
  }
  return bestSwatch;
}

function allocateSlotIndices(
  ledger: RackLedger,
  slotsToFill: readonly CoachSlotRequest[],
  indices: readonly number[],
  allowAccents: boolean,
  allowAccentFallback: boolean,
  results: (ColorSwatch | undefined)[],
  usePass4BTiers = false,
): void {
  for (const slotIndex of indices) {
    if (results[slotIndex] !== undefined) {
      continue;
    }
    const slot = slotsToFill[slotIndex];
    if (slot === undefined) {
      continue;
    }
    if (LOUNGE_BOTTOM_TYPES.has(slot.garmentType)) {
      const loungeChoice =
        pickLoungeAnchorSwatch(ledger, slot) ??
        pickBestSwatchForSlot(ledger, slot, { allowAccents: false }) ??
        pickFallbackSwatch(ledger, slot);
      commitSlotAllocation(ledger, slotIndex, slot, loungeChoice, results);
      continue;
    }
    let chosen = pickBestSwatchForSlot(ledger, slot, {
      allowAccents,
      usePass4BTiers,
    });
    if (chosen === null && !allowAccents && allowAccentFallback) {
      chosen = pickBestSwatchForSlot(ledger, slot, {
        allowAccents: true,
        usePass4BTiers,
      });
    }
    if (chosen === null) {
      chosen = pickFallbackSwatch(ledger, slot);
    }
    commitSlotAllocation(ledger, slotIndex, slot, chosen, results);
  }
}

function isPass3UtilitySlot(
  slot: CoachSlotRequest,
  colorAppetite: ColorAppetite,
): boolean {
  switch (slot.garmentType) {
    case "dress-shirt":
      return true;
    case "ocbd":
    case "button-down":
    case "crewneck-tee":
      return slot.ordinal <= 1;
    case "long-sleeve-tee":
    case "tank-top":
    case "polo":
      return slot.ordinal === 0;
    case "blouse":
      return slot.ordinal === 0 && colorAppetite !== "rich";
    case "short-sleeve-shirt":
      return slot.ordinal === 0 && colorAppetite === "minimal";
    default:
      return false;
  }
}

function computeSlotSocialRoi(
  ledger: RackLedger,
  slot: CoachSlotRequest,
): number {
  const multiplier = getFocalMultiplier(slot.garmentType, slot.ordinal);
  if (multiplier <= 0) {
    return 0;
  }
  const tiers = ledger.dressTiersByType.get(slot.garmentType) ?? [];
  let weightedDays = 0;
  for (const tier of tiers) {
    weightedDays +=
      SOCIAL_TIER_WEIGHT[tier] *
      COVERAGE_DAYS_BY_TIER[ledger.routine.coverage[tier]];
  }
  return multiplier * Math.max(0.5, weightedDays);
}

export interface AllocateWardrobeColorsParams {
  readonly palette: ColorPalette;
  readonly routine: StarterRoutine;
  readonly colorAppetite: ColorAppetite;
  readonly track: WardrobeTrack;
  readonly slotsToFill: readonly CoachSlotRequest[];
  readonly lockedItems?: readonly WardrobeItem[] | undefined;
}

/**
 * Allocates swatches deterministically for `slotsToFill` using the 5-pass
 * Frame-First RackLedger zipper (`Bottoms & Footwear -> Outer Shells & Tailoring ->
 * Utility Base Top Canvas -> ROI-Ranked Accents & Mid-Layers -> Finishing Accessories`).
 */
export function allocateWardrobeColors(
  params: AllocateWardrobeColorsParams,
): ColorSwatch[] {
  const { palette, routine, colorAppetite, track, slotsToFill } = params;
  const lockedItems = params.lockedItems ?? [];

  if (slotsToFill.length === 0) {
    return [];
  }
  if (palette.swatches.length === 0) {
    throw new Error(`Palette "${palette.id}" has no swatches.`);
  }

  const ledger = createRackLedger({
    palette,
    routine,
    track,
    slotsToFill,
    lockedItems,
  });

  const results: (ColorSwatch | undefined)[] = Array.from({
    length: slotsToFill.length,
  });

  const indicesByType = new Map<GarmentType, number[]>();
  for (let index = 0; index < slotsToFill.length; index += 1) {
    const slot = slotsToFill[index];
    if (slot === undefined) {
      continue;
    }
    const bucket = indicesByType.get(slot.garmentType);
    if (bucket !== undefined) {
      bucket.push(index);
    } else {
      indicesByType.set(slot.garmentType, [index]);
    }
  }
  for (const bucket of indicesByType.values()) {
    bucket.sort((a, b) => {
      const slotA = slotsToFill[a];
      const slotB = slotsToFill[b];
      if (slotA === undefined || slotB === undefined) {
        return a - b;
      }
      return slotA.ordinal - slotB.ordinal || a - b;
    });
  }

  // Pass 1A: #1 ordinals of primary bottoms & work-dress
  for (const garmentType of PASS_1_PRIMARY_BOTTOM_TYPES) {
    const indices = (indicesByType.get(garmentType) ?? []).filter(
      (idx) => slotsToFill[idx]?.ordinal === 0,
    );
    allocateSlotIndices(ledger, slotsToFill, indices, false, true, results);
  }

  // Pass 1B: remaining bottoms, shoes, belt, watch
  for (const garmentType of PASS_1_ORDERED_TYPES) {
    const indices = (indicesByType.get(garmentType) ?? []).filter(
      (idx) => results[idx] === undefined,
    );
    for (const idx of indices) {
      const slot = slotsToFill[idx];
      if (slot === undefined) {
        continue;
      }
      const allowAccents = garmentType === "work-dress" && slot.ordinal >= 1;
      allocateSlotIndices(
        ledger,
        slotsToFill,
        [idx],
        allowAccents,
        true,
        results,
      );
    }
  }

  // Pass 2: Outer shells & tailoring
  for (const garmentType of PASS_2_ORDERED_TYPES) {
    const indices = indicesByType.get(garmentType) ?? [];
    allocateSlotIndices(ledger, slotsToFill, indices, false, true, results);
  }

  // Pass 3: Utility Base Top Canvas
  for (const garmentType of PASS_3_ORDERED_TYPES) {
    const indices = (indicesByType.get(garmentType) ?? []).filter((idx) => {
      const slot = slotsToFill[idx];
      return (
        slot !== undefined &&
        results[idx] === undefined &&
        isPass3UtilitySlot(slot, colorAppetite)
      );
    });
    allocateSlotIndices(ledger, slotsToFill, indices, false, true, results);
  }

  // Pass 4A: Authoritative ROI-Ranked Accent Budget
  const activeAccents = palette.swatches.filter(
    (swatch) => swatch.role === "accent",
  );
  if (activeAccents.length > 0) {
    const focalSlots: { index: number; roi: number }[] = [];
    for (let index = 0; index < slotsToFill.length; index += 1) {
      if (results[index] !== undefined) {
        continue;
      }
      const slot = slotsToFill[index];
      if (slot === undefined) {
        continue;
      }
      const multiplier = getFocalMultiplier(slot.garmentType, slot.ordinal);
      if (multiplier > 0) {
        focalSlots.push({
          index,
          roi: computeSlotSocialRoi(ledger, slot),
        });
      }
    }

    focalSlots.sort((a, b) => b.roi - a.roi || a.index - b.index);

    const targetRatio = TARGET_ACCENT_RATIO_BY_APPETITE[colorAppetite];
    const rawBudget = Math.max(
      activeAccents.length,
      Math.round(ledger.totalClothingCount * targetRatio),
    );
    const activeAccentHexes = new Set(
      activeAccents.map((swatch) => normalizeHex(swatch.hex)),
    );
    const lockedClothingAccentCount =
      lockedItems.length === 0
        ? 0
        : lockedItems.filter(
            (item) =>
              isClothingCategory(GARMENT_CATEGORY_BY_TYPE[item.garmentType]) &&
              !LOUNGE_BOTTOM_TYPES.has(item.garmentType) &&
              activeAccentHexes.has(normalizeHex(item.colorHex)),
          ).length;

    const accentBudget = Math.min(
      focalSlots.length,
      Math.max(0, rawBudget - lockedClothingAccentCount),
    );

    let accentsAssigned = 0;
    for (const candidate of focalSlots) {
      if (accentsAssigned >= accentBudget) {
        break;
      }
      const slot = slotsToFill[candidate.index];
      if (slot === undefined) {
        continue;
      }
      const remainingBudget = accentBudget - accentsAssigned;
      const unusedActiveAccentCount = activeAccents.filter(
        (accent) =>
          !ledger.placed.some(
            (entry) =>
              !LOUNGE_BOTTOM_TYPES.has(entry.garmentType) &&
              isSamePlacedColor(normalizeHex(accent.hex), entry),
          ),
      ).length;
      const unusedAccentsOnly = unusedActiveAccentCount >= remainingBudget;
      const chosen = pickBestSwatchForSlot(ledger, slot, {
        allowAccents: true,
        forceAccentOnly: true,
        unusedAccentsOnly,
        accentUsagePenalty: 5.0,
      });
      if (chosen !== null) {
        commitSlotAllocation(ledger, candidate.index, slot, chosen, results);
        accentsAssigned += 1;
      }
    }
  }

  // Pass 4B: Remaining mid-layers & tops
  for (const garmentType of PASS_4B_ORDERED_TYPES) {
    const indices = (indicesByType.get(garmentType) ?? []).filter(
      (idx) => results[idx] === undefined,
    );
    allocateSlotIndices(
      ledger,
      slotsToFill,
      indices,
      false,
      true,
      results,
      true,
    );
  }

  // Pass 5: Remaining accessories & evening pieces
  for (const garmentType of PASS_5_ORDERED_TYPES) {
    const indices = (indicesByType.get(garmentType) ?? []).filter(
      (idx) => results[idx] === undefined,
    );
    for (const idx of indices) {
      const hasUnusedActiveAccent = activeAccents.some((accent) => {
        const accentHex = normalizeHex(accent.hex);
        return !ledger.placed.some(
          (entry) =>
            !LOUNGE_BOTTOM_TYPES.has(entry.garmentType) &&
            entry.colorHex === accentHex,
        );
      });
      const allowAccents = PASS_5_ACCENT_ELIGIBLE_TYPES.has(garmentType)
        ? colorAppetite !== "minimal" ||
          hasUnusedActiveAccent ||
          PASS_5_ALWAYS_ACCENT_TYPES.has(garmentType)
        : false;
      allocateSlotIndices(
        ledger,
        slotsToFill,
        [idx],
        allowAccents,
        true,
        results,
      );
    }
  }

  // Safety sweep for any unplaced slots
  for (let index = 0; index < slotsToFill.length; index += 1) {
    if (results[index] === undefined) {
      allocateSlotIndices(ledger, slotsToFill, [index], false, true, results);
    }
  }

  // Tiny-routine Bright-pop guarantee
  const firstStatementSwatch = palette.swatches.find(
    (swatch) => swatch.isStatement === true,
  );
  if (
    lockedItems.every((item) => LOUNGE_BOTTOM_TYPES.has(item.garmentType)) &&
    firstStatementSwatch !== undefined &&
    ledger.vividTracker.totalCount === 0
  ) {
    for (const category of BRIGHT_POP_CATEGORY_ORDER) {
      const targetIndex = slotsToFill.findIndex(
        (slot) =>
          GARMENT_CATEGORY_BY_TYPE[slot.garmentType] === category &&
          isStatementAllowed(slot.garmentType, category, ledger.vividTracker) &&
          evaluateShoppability(
            slot.garmentType,
            firstStatementSwatch,
            slot.ordinal,
          ).tier !== "forbidden",
      );
      if (targetIndex !== -1) {
        results[targetIndex] = firstStatementSwatch;
        break;
      }
    }
  }

  return results.map((swatch, index) => {
    if (swatch !== undefined) {
      return swatch;
    }
    const slot = slotsToFill[index];
    if (slot === undefined) {
      return palette.swatches[0] as ColorSwatch;
    }
    return pickFallbackSwatch(ledger, slot);
  });
}

function isLightMidNeutral(name: string): boolean {
  return LIGHT_MID_TWILL_NEUTRAL_NAMES.has(name);
}

function getSecondaryTierBucket(
  garmentType: GarmentType,
  swatch: ColorSwatch,
  palette: ColorPalette,
): number {
  const { name, role } = swatch;
  const isStatement = swatch.isStatement === true;

  switch (garmentType) {
    case "jeans":
      if (DARK_BLUE_ANCHOR_NAMES.has(name)) return 0;
      if (name === "Charcoal" || name === "Black") return 1;
      if (name === "Chocolate Brown" || name === "Espresso") return 2;
      if (isLightMidNeutral(name)) return 3;
      if (WHITE_SWATCH_NAMES.has(name)) return 4;
      return 5;
    case "lounge-shorts":
      if (isLightMidNeutral(name)) return 0;
      if (DARK_BLUE_ANCHOR_NAMES.has(name)) return 1;
      if (DARK_NEUTRAL_FABRIC_NAMES.has(name)) return 2;
      if (EARTH_GREEN_TWILL_NAMES.has(name)) return 3;
      return 4;
    case "joggers":
    case "leggings":
      if (DARK_NEUTRAL_FABRIC_NAMES.has(name)) return 0;
      if (DARK_BLUE_ANCHOR_NAMES.has(name)) return 1;
      if (EARTH_GREEN_TWILL_NAMES.has(name)) return 2;
      if (isLightMidNeutral(name)) return 3;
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
      const secondaryAccent = palette.accents[1] ?? palette.accents[0];
      if (secondaryAccent !== undefined && name === secondaryAccent) return 2;
      if (role === "accent") return 3;
      if (isLightMidNeutral(name)) return 4;
      if (EARTH_GREEN_TWILL_NAMES.has(name)) return 5;
      if (SHIRTING_BLUE_NAMES.has(name)) return 6;
      return 7;
    }
    case "hoodie":
      if (name === "Charcoal") return 0;
      if (name === "Black") return 1;
      if (isStatement) return 2;
      if (DARK_BLUE_ANCHOR_NAMES.has(name)) return 3;
      if (role === "accent") return 4;
      if (isLightMidNeutral(name)) return 5;
      if (EARTH_GREEN_TWILL_NAMES.has(name)) return 6;
      if (DARK_NEUTRAL_FABRIC_NAMES.has(name)) return 7;
      return 8;
    case "sweater":
      if (DARK_BLUE_ANCHOR_NAMES.has(name)) return 0;
      if (role === "accent" && !isStatement) return 1;
      if (isStatement) return 2;
      if (DARK_NEUTRAL_FABRIC_NAMES.has(name)) return 3;
      if (EARTH_GREEN_TWILL_NAMES.has(name)) return 4;
      if (isLightMidNeutral(name)) return 5;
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
      if (isLightMidNeutral(name)) return 5;
      return 6;
    case "henley":
    case "knit-top":
      if (garmentType === "knit-top" && WHITE_SWATCH_NAMES.has(name)) {
        return 0;
      }
      if (isLightMidNeutral(name)) return 1;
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
      if (isLightMidNeutral(name)) return 3;
      if (role === "accent") return 4;
      if (EARTH_GREEN_TWILL_NAMES.has(name)) return 5;
      if (DARK_BLUE_ANCHOR_NAMES.has(name)) return 6;
      return 7;
    case "day-dress":
      if (DARK_BLUE_ANCHOR_NAMES.has(name)) return 0;
      if (role === "accent" && !isStatement) return 1;
      if (isStatement) return 2;
      if (EARTH_GREEN_TWILL_NAMES.has(name)) return 3;
      if (isLightMidNeutral(name)) return 4;
      return 5;
    case "work-dress":
    case "suit":
      if (DARK_NEUTRAL_FABRIC_NAMES.has(name)) return 0;
      if (DARK_BLUE_ANCHOR_NAMES.has(name)) return 1;
      if (EARTH_GREEN_TWILL_NAMES.has(name)) return 2;
      if (role === "accent") return 3;
      if (isLightMidNeutral(name)) return 4;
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
      if (isLightMidNeutral(name)) return 1;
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
      if (isLightMidNeutral(name)) return 4;
      if (role === "accent") return 5;
      return 6;
    case "bag":
      if (LEATHER_TONE_NAMES.has(name)) return 0;
      if (DARK_NEUTRAL_FABRIC_NAMES.has(name)) return 1;
      if (DARK_BLUE_ANCHOR_NAMES.has(name)) return 2;
      if (EARTH_GREEN_TWILL_NAMES.has(name)) return 3;
      if (isLightMidNeutral(name)) return 4;
      return 5;
    case "tote":
      if (DARK_BLUE_ANCHOR_NAMES.has(name)) return 0;
      if (LEATHER_TONE_NAMES.has(name)) return 1;
      if (DARK_NEUTRAL_FABRIC_NAMES.has(name)) return 2;
      if (EARTH_GREEN_TWILL_NAMES.has(name)) return 3;
      if (isLightMidNeutral(name)) return 4;
      if (role === "accent") return 5;
      return 6;
    default:
      return 0;
  }
}

function getLeadShoppabilityRank(
  garmentType: GarmentType,
  swatch: ColorSwatch,
  palette: ColorPalette,
): number {
  const shop0 = evaluateShoppability(garmentType, swatch, 0);
  if (shop0.tier === "forbidden") {
    return Number.NEGATIVE_INFINITY;
  }
  const anchorBoost =
    garmentType === "trench-coat" && swatch.role === "anchor" ? 0.5 : 0;
  return (
    shop0.score +
    anchorBoost +
    getTanBeltBoost(garmentType, palette, swatch.name)
  );
}

function getMaxOrdinalShoppability(
  garmentType: GarmentType,
  swatch: ColorSwatch,
): number {
  let best = Number.NEGATIVE_INFINITY;
  for (const ord of [0, 1, 2] as const) {
    const evaluation = evaluateShoppability(garmentType, swatch, ord);
    if (evaluation.tier !== "forbidden" && evaluation.score > best) {
      best = evaluation.score;
    }
  }
  return best;
}

function isPermittedAtOrd0(
  garmentType: GarmentType,
  swatch: ColorSwatch,
): boolean {
  return evaluateShoppability(garmentType, swatch, 0).tier !== "forbidden";
}

export interface GetCoachGarmentRotationParams {
  readonly garmentType: GarmentType;
  readonly activePalette: ColorPalette;
  readonly existingItems?: readonly WardrobeItem[] | undefined;
  readonly wardrobeTrack?: WardrobeTrack | undefined;
  readonly colorAppetite?: ColorAppetite | undefined;
  readonly paletteMood?: PaletteMoodTuning | undefined;
}

/**
 * Computes deterministic, shoppability-first candidate swatches for a single
 * garment silhouette, respecting vivid statement caps and deduplication.
 */
export function getCoachGarmentRotation(
  params: GetCoachGarmentRotationParams,
): readonly ColorSwatch[] {
  const { garmentType, activePalette } = params;
  if (activePalette.swatches.length === 0) {
    return [];
  }

  const category = GARMENT_CATEGORY_BY_TYPE[garmentType];
  const tracker = createVividTracker(activePalette, params.existingItems ?? []);
  const statementAllowed = isStatementAllowed(garmentType, category, tracker);

  const nonForbidden = activePalette.swatches.filter((swatch) =>
    [0, 1, 2].some(
      (ord) =>
        evaluateShoppability(garmentType, swatch, ord).tier !== "forbidden",
    ),
  );
  const baseCandidates =
    nonForbidden.length > 0 ? nonForbidden : activePalette.swatches;

  let filtered: readonly ColorSwatch[] = baseCandidates.filter((swatch) => {
    if (swatch.isStatement !== true) {
      return true;
    }
    if (!statementAllowed) {
      return false;
    }
    const canonicalName =
      resolveStatementCanonicalName(activePalette, swatch.name, swatch.hex) ??
      swatch.name;
    return !tracker.usedVividColors.has(canonicalName);
  });

  if (filtered.length === 0) {
    const nonStatementPalette = activePalette.swatches.filter(
      (swatch) => swatch.isStatement !== true,
    );
    filtered =
      nonStatementPalette.length > 0
        ? nonStatementPalette
        : activePalette.swatches;
  }

  const indexByHex = new Map<string, number>(
    activePalette.swatches.map((swatch, idx) => [
      normalizeHex(swatch.hex),
      idx,
    ]),
  );

  // Choose #1 lead from top evaluateShoppability(garmentType, swatch, 0)
  // non-statement swatch (or statement if no non-statement ord-0 candidate exists).
  const ord0NonStatement = filtered.filter(
    (swatch) =>
      swatch.isStatement !== true && isPermittedAtOrd0(garmentType, swatch),
  );
  const leadPool =
    ord0NonStatement.length > 0
      ? ord0NonStatement
      : filtered.filter((swatch) => isPermittedAtOrd0(garmentType, swatch));

  let leadSwatch: ColorSwatch | undefined;
  if (leadPool.length > 0) {
    leadSwatch = [...leadPool].sort((a, b) => {
      const scoreDelta =
        getLeadShoppabilityRank(garmentType, b, activePalette) -
        getLeadShoppabilityRank(garmentType, a, activePalette);
      if (scoreDelta !== 0) {
        return scoreDelta;
      }
      const tierDelta =
        getSecondaryTierBucket(garmentType, a, activePalette) -
        getSecondaryTierBucket(garmentType, b, activePalette);
      if (tierDelta !== 0) {
        return tierDelta;
      }
      const idxA = indexByHex.get(normalizeHex(a.hex)) ?? 0;
      const idxB = indexByHex.get(normalizeHex(b.hex)) ?? 0;
      return idxA - idxB;
    })[0];
  }

  const remaining =
    leadSwatch !== undefined
      ? filtered.filter(
          (swatch) => normalizeHex(swatch.hex) !== normalizeHex(leadSwatch.hex),
        )
      : [...filtered];

  remaining.sort((a, b) => {
    const permA = isPermittedAtOrd0(garmentType, a) ? 0 : 1;
    const permB = isPermittedAtOrd0(garmentType, b) ? 0 : 1;
    if (permA !== permB) {
      return permA - permB;
    }

    const tierDelta =
      getSecondaryTierBucket(garmentType, a, activePalette) -
      getSecondaryTierBucket(garmentType, b, activePalette);
    if (tierDelta !== 0) {
      return tierDelta;
    }

    const shopDelta =
      getMaxOrdinalShoppability(garmentType, b) -
      getMaxOrdinalShoppability(garmentType, a);
    if (shopDelta !== 0) {
      return shopDelta;
    }

    const idxA = indexByHex.get(normalizeHex(a.hex)) ?? 0;
    const idxB = indexByHex.get(normalizeHex(b.hex)) ?? 0;
    return idxA - idxB;
  });

  return leadSwatch !== undefined ? [leadSwatch, ...remaining] : remaining;
}

export interface PlanCoachNeedColorsOptions {
  readonly colorAppetite?: ColorAppetite | undefined;
  readonly tuning?: PaletteMoodTuning | undefined;
  readonly wardrobeTrack?: WardrobeTrack | undefined;
}

export interface PlanCoachNeedColorAssignment {
  readonly item: WardrobeItem;
  readonly targetSwatch: ColorSwatch;
  readonly nextTitle?: string | undefined;
}

function isSneakerFinishEligible(
  colorName: string,
  finishOrder: readonly MaterialFinish[],
): boolean {
  if (!isFootwearLeadAllowed(colorName, "sneakers")) {
    return false;
  }
  return getSwatchFinishAffinities(colorName).some((finish) =>
    finishOrder.includes(finish),
  );
}

function isSwatchStatementSelectable(
  swatch: ColorSwatch,
  garmentType: GarmentType,
  category: Category,
  palette: ColorPalette,
  tracker: VividTracker,
): boolean {
  if (swatch.isStatement !== true) {
    return true;
  }
  if (!isStatementAllowed(garmentType, category, tracker)) {
    return false;
  }
  const canonicalName =
    resolveStatementCanonicalName(palette, swatch.name, swatch.hex) ??
    swatch.name;
  return !tracker.usedVividColors.has(canonicalName);
}

/**
 * Plans missing curated swatch assignments for off-palette `Need` items while
 * honoring core-bottom footwear claims, vivid caps, and title updates.
 */
export function planCoachNeedColors(
  items: readonly WardrobeItem[],
  offPaletteNeedItems: readonly WardrobeItem[],
  palette: ColorPalette,
  resolveTitleUpdate: (
    item: WardrobeItem,
    targetColorName: string,
    track: WardrobeTrack,
  ) => string | undefined,
  options?: PlanCoachNeedColorsOptions,
): PlanCoachNeedColorAssignment[] {
  if (offPaletteNeedItems.length === 0 || palette.swatches.length === 0) {
    return [];
  }

  const colorAppetite = options?.colorAppetite ?? DEFAULT_COLOR_APPETITE;
  const track = options?.wardrobeTrack ?? DEFAULT_WARDROBE_TRACK;

  const swatchByHex = new Map<string, ColorSwatch>(
    palette.swatches.map((swatch) => [normalizeHex(swatch.hex), swatch]),
  );
  const offPaletteNeedIds = new Set(offPaletteNeedItems.map((item) => item.id));
  const survivingItems = items.filter(
    (item) => !offPaletteNeedIds.has(item.id),
  );
  const vividTracker = createVividTracker(palette, survivingItems);

  const coreBottomClaims = new Set<string>();
  for (const item of survivingItems) {
    if (!CORE_BOTTOM_GARMENT_TYPES.has(item.garmentType)) {
      continue;
    }
    const matched = swatchByHex.get(normalizeHex(item.colorHex));
    if (matched !== undefined) {
      coreBottomClaims.add(matched.name);
    }
  }

  const offPaletteByType = new Map<GarmentType, WardrobeItem[]>();
  for (const item of offPaletteNeedItems) {
    const group = offPaletteByType.get(item.garmentType);
    if (group !== undefined) {
      group.push(item);
    } else {
      offPaletteByType.set(item.garmentType, [item]);
    }
  }

  const groupEntries = [...offPaletteByType.entries()].sort(
    ([typeA], [typeB]) =>
      Number(CORE_BOTTOM_GARMENT_TYPES.has(typeB)) -
      Number(CORE_BOTTOM_GARMENT_TYPES.has(typeA)),
  );

  const assignmentById = new Map<string, PlanCoachNeedColorAssignment>();

  for (const [garmentType, group] of groupEntries) {
    const category = GARMENT_CATEGORY_BY_TYPE[garmentType];
    const rotation = getCoachGarmentRotation({
      garmentType,
      activePalette: palette,
      wardrobeTrack: track,
      colorAppetite,
      paletteMood: options?.tuning,
    });

    const typeColorCounts = new Map<string, number>();
    for (const kept of survivingItems) {
      if (kept.garmentType !== garmentType) {
        continue;
      }
      const matched = swatchByHex.get(normalizeHex(kept.colorHex));
      if (matched !== undefined) {
        typeColorCounts.set(
          matched.name,
          (typeColorCounts.get(matched.name) ?? 0) + 1,
        );
      }
    }

    const sneakerFinishOrder =
      garmentType === "sneakers"
        ? FINISH_ORDER_BY_GARMENT_TYPE.sneakers
        : undefined;
    const guardReplaced = new Set<string>();

    for (const item of group) {
      let chosenSwatch: ColorSwatch | undefined;

      if (garmentType === "sneakers" && sneakerFinishOrder !== undefined) {
        // 1. Unclaimed, unused, finish-eligible in rotation (skipping claims & guardReplaced)
        chosenSwatch = rotation.find(
          (swatch) =>
            !coreBottomClaims.has(swatch.name) &&
            !guardReplaced.has(swatch.name) &&
            (typeColorCounts.get(swatch.name) ?? 0) === 0 &&
            isSneakerFinishEligible(swatch.name, sneakerFinishOrder) &&
            isSwatchStatementSelectable(
              swatch,
              garmentType,
              category,
              palette,
              vividTracker,
            ),
        );

        // 2. Unclaimed, unused, any non-accent non-forbidden in rotation
        if (chosenSwatch === undefined) {
          chosenSwatch = rotation.find(
            (swatch) =>
              !coreBottomClaims.has(swatch.name) &&
              !guardReplaced.has(swatch.name) &&
              (typeColorCounts.get(swatch.name) ?? 0) === 0 &&
              swatch.role !== "accent" &&
              isFootwearLeadAllowed(swatch.name, "sneakers") &&
              isSwatchStatementSelectable(
                swatch,
                garmentType,
                category,
                palette,
                vividTracker,
              ),
          );
        }

        // 3. Unclaimed, unused in palette.swatches (non-statement, allowed, non-accent first)
        if (chosenSwatch === undefined) {
          chosenSwatch = palette.swatches.find(
            (swatch) =>
              !coreBottomClaims.has(swatch.name) &&
              !guardReplaced.has(swatch.name) &&
              (typeColorCounts.get(swatch.name) ?? 0) === 0 &&
              swatch.isStatement !== true &&
              swatch.role !== "accent" &&
              isFootwearLeadAllowed(swatch.name, "sneakers"),
          );
        }

        if (chosenSwatch !== undefined && chosenSwatch !== rotation[0]) {
          guardReplaced.add(chosenSwatch.name);
        }
      }

      // General unused swatch in rotation
      if (chosenSwatch === undefined) {
        chosenSwatch = rotation.find(
          (swatch) =>
            (typeColorCounts.get(swatch.name) ?? 0) === 0 &&
            (garmentType !== "sneakers" ||
              !coreBottomClaims.has(swatch.name)) &&
            isSwatchStatementSelectable(
              swatch,
              garmentType,
              category,
              palette,
              vividTracker,
            ),
        );
      }

      // General unused swatch in rotation even if claimed
      if (chosenSwatch === undefined) {
        chosenSwatch = rotation.find(
          (swatch) =>
            (typeColorCounts.get(swatch.name) ?? 0) === 0 &&
            isSwatchStatementSelectable(
              swatch,
              garmentType,
              category,
              palette,
              vividTracker,
            ),
        );
      }

      // Least-used selectable swatch in rotation
      if (chosenSwatch === undefined) {
        let bestCount = Number.POSITIVE_INFINITY;
        for (const swatch of rotation) {
          if (
            !isSwatchStatementSelectable(
              swatch,
              garmentType,
              category,
              palette,
              vividTracker,
            )
          ) {
            continue;
          }
          const count = typeColorCounts.get(swatch.name) ?? 0;
          if (count < bestCount) {
            bestCount = count;
            chosenSwatch = swatch;
          }
        }
      }

      if (chosenSwatch === undefined) {
        chosenSwatch =
          palette.swatches.find((swatch) => swatch.isStatement !== true) ??
          palette.swatches[0];
      }

      if (chosenSwatch === undefined) {
        continue;
      }

      typeColorCounts.set(
        chosenSwatch.name,
        (typeColorCounts.get(chosenSwatch.name) ?? 0) + 1,
      );
      recordSwatchInVividTracker(vividTracker, palette, category, chosenSwatch);

      if (CORE_BOTTOM_GARMENT_TYPES.has(garmentType)) {
        coreBottomClaims.add(chosenSwatch.name);
      }

      const nextTitle = resolveTitleUpdate(item, chosenSwatch.name, track);
      assignmentById.set(item.id, {
        item,
        targetSwatch: chosenSwatch,
        ...(nextTitle !== undefined ? { nextTitle } : {}),
      });
    }
  }

  const assignments: PlanCoachNeedColorAssignment[] = [];
  for (const item of offPaletteNeedItems) {
    const assignment = assignmentById.get(item.id);
    if (assignment !== undefined) {
      assignments.push(assignment);
    }
  }
  return assignments;
}
