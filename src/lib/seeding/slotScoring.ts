import {
  CARRY_AND_EVENING_ACCESSORY_TYPES,
  COLD_SEASON_PASTEL_ACCENT_MIN_LIGHTNESS,
  COLD_SEASON_PASTEL_ACCENT_PENALTY,
  DEPTH_ALIGNED_REPEAT_PENALTY,
  EARTH_GREEN_TWILL_NAMES,
  FLAGSHIP_OVERCOAT_LEAD_TYPES,
  FORMAL_ACCESSORY_TYPES,
  LOUNGE_BOTTOM_TYPES,
  OXBLOOD_SECONDARY_ALLOWED_TYPES,
  PURE_LEATHER_BROWN_NAMES,
  SIBLING_DISTINCTNESS_MIN_OKLAB_DISTANCE,
  SIBLING_NEAR_DUPLICATE_PENALTY,
  SOFT_SHOE_TYPES,
  WARM_SEASON_DEEP_ACCENT_MAX_LIGHTNESS,
  WARM_SEASON_DEEP_ACCENT_PENALTY,
  WHITE_SWATCH_NAMES,
} from "@/data/garmentCoaching";
import type { GarmentColorFitEvaluation } from "@/data/garmentStyling";
import type { FunctionalPoolId } from "@/data/scheduleSizingTables";
import {
  GARMENT_ZONE_BY_TYPE,
  type OutfitZone,
  SIBLING_DISTINCTNESS_EXEMPT_TYPES,
  SIBLING_DISTINCTNESS_FOCAL_TYPES,
} from "@/data/silhouetteCoachingTables";
import {
  hexToOklch,
  normalizeHex,
  type OklchColor,
  oklabDistance,
} from "@/lib/color";
import {
  type Category,
  type ColorPalette,
  type ColorSwatch,
  GARMENT_CATEGORY_BY_TYPE,
  type GarmentType,
} from "@/types/wardrobe";
import { resolveSlotCandidates } from "./gamutReduction";
import {
  type CoachSlotRequest,
  computeCoWearContrastScore,
  computeSandwichScore,
  getDepthValueRank,
  getTanBeltBoost,
  isClothingCategory,
  isFaceClashingLeatherAnchor,
  isNearFaceGarment,
  isSamePlacedColor,
  isStatementAllowed,
  type RackLedger,
  resolveStatementCanonicalName,
  seasonsOverlap,
} from "./rackLedger";
import { getGarmentPoolId } from "./silhouetteCoaching";
import {
  evaluateGarmentColorFit,
  getGarmentRepeatConfig,
} from "./stylingRules";

export interface ScoreSlotOptions {
  readonly allowAccents: boolean;
  readonly forceAccentOnly?: boolean | undefined;
  readonly unusedAccentsOnly?: boolean | undefined;
  readonly accentUsagePenalty?: number | undefined;
  readonly usePass4BTiers?: boolean | undefined;
  readonly totalSlotsForType?: number | undefined;
  readonly hasColdFocalLayers?: boolean | undefined;
  readonly maxPerAccent?: number | undefined;
  readonly isReduced?: boolean | undefined;
  /**
   * Depth-aware Pass 4B repeat ranking: set for repeatable basic-top slots
   * (repeat-capacity state active) so repeat fallbacks rank candidates by
   * palette depth vs. swatch value instead of the fixed neutral order.
   */
  readonly depthAlignRepeat?: boolean | undefined;
  readonly swatchIndex: number;
}

export function isFocalSiblingType(type: GarmentType): boolean {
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

export function countSameFocalPoolColor(
  ledger: RackLedger,
  slot: CoachSlotRequest,
  swatchName: string,
): number {
  const slotPoolId =
    slot.poolId !== undefined
      ? slot.poolId
      : getGarmentPoolId(slot.garmentType, ledger.track);
  // Keep casual-fleece mates (hoodie/sweatshirt) off the exact same color
  // without adding them to the frozen focal-sibling OKLab distance guard.
  if (slotPoolId === "casual-fleece") {
    let count = 0;
    for (const entry of ledger.placed) {
      if (entry.poolId === "casual-fleece" && entry.swatchName === swatchName) {
        count += 1;
      }
    }
    return count;
  }
  if (!isFocalSiblingType(slot.garmentType)) {
    return 0;
  }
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

export function hasNearDuplicateFocalSibling(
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

/** Returns whether an accent swatch's OKLab lightness reads as a warm-season pastel. */
function isPastelAccentSwatch(
  ledger: RackLedger,
  swatch: ColorSwatch,
): boolean {
  const oklch =
    ledger.swatchOklchByHex.get(normalizeHex(swatch.hex)) ??
    hexToOklch(swatch.hex);
  return oklch !== null && oklch.L >= COLD_SEASON_PASTEL_ACCENT_MIN_LIGHTNESS;
}

export function isSwatchFeasibleForSlot(
  ledger: RackLedger,
  slot: CoachSlotRequest,
  swatch: ColorSwatch,
  options: ScoreSlotOptions,
): boolean {
  // Near-face vs. grounding/leather anchor separation: the palette's
  // leather-tone anchor stays off face-framing silhouettes when it clashes
  // with the palette characteristics (e.g. a dark leather tone on a
  // light-depth palette, a warm leather tone on a cool palette) instead of
  // absorbing sibling-deduplication spill-over next to the face. The same
  // swatch remains fully eligible for footwear, belts, bottoms, and every
  // palette where it harmonizes near the face.
  if (
    isNearFaceGarment(slot.garmentType) &&
    isFaceClashingLeatherAnchor(ledger.palette, swatch.name)
  ) {
    return false;
  }

  if (options.forceAccentOnly) {
    if (options.isReduced === true) {
      return false;
    }
    if (swatch.role !== "accent") {
      return false;
    }
    // Pass 4A accent-budget filter: niche-tier swatches never spend the
    // budget (a solid plum flannel is a rare retail find). This is a filter,
    // not a penalty — the slot is skipped without consuming budget, and the
    // swatch stays reachable on keeper silhouettes in later passes.
    const shopTier = evaluateGarmentColorFit(
      slot.garmentType,
      swatch,
      slot.ordinal,
      undefined,
      ledger.track,
      false,
    ).tier;
    if (shopTier === "niche") {
      return false;
    }
    // Issue #173: when cold focal layers are in scope, keep common accents
    // (Plum, Dusty Teal) off Year-Round/Warm repeatable base tops in Pass 4A;
    // warm/layerless routines stay open so rich users still receive accents
    // on tees, and only the final Cold long-sleeve-tee slot (#201 henley
    // consolidation) keeps the single common-accent slot formerly held by
    // henley while earlier ordinals stay neutral for cold-weather layering.
    if (
      options.hasColdFocalLayers === true &&
      !(
        slot.garmentType === "long-sleeve-tee" &&
        slot.season === "Cold" &&
        options.totalSlotsForType !== undefined &&
        slot.ordinal === options.totalSlotsForType - 1
      ) &&
      getGarmentRepeatConfig(slot.garmentType) !== undefined &&
      shopTier !== "canonical"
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
    // Pass 4A cold-season pastel budget guard (symmetric to the warm-depth
    // guard): a pastel accent never spends the accent budget on a Cold-season
    // slot while the palette offers a deeper accent (pastels read as
    // warm-season fabric, and cold-weather menswear knits rarely stock
    // them); the slot defers to Pass 4B neutrals and the budget flows to
    // lower-ROI focal slots. When every palette accent is pastel (pastel
    // mood tuning), pastels are the only accents available and still place —
    // the scored penalty below then applies.
    if (
      slot.season === "Cold" &&
      ledger.hasNonPastelAccent &&
      isPastelAccentSwatch(ledger, swatch)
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
    if (options.maxPerAccent !== undefined) {
      const normalizedSwatchHex = normalizeHex(swatch.hex);
      let placedAccentCount = 0;
      for (const entry of ledger.placed) {
        if (
          !LOUNGE_BOTTOM_TYPES.has(entry.garmentType) &&
          isSamePlacedColor(normalizedSwatchHex, entry)
        ) {
          placedAccentCount += 1;
        }
      }
      if (placedAccentCount >= options.maxPerAccent) {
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

/**
 * Issue #118: one atomic `score +=` statement of the former monolith per
 * contribution, emitted by a single shared composer so
 * `scoreSwatchForSlot` and `explainSwatchScore` can never drift apart.
 */
export interface SwatchScoreContribution {
  readonly rule: string;
  readonly delta: number;
}

export function isRepeatableStapleTier(
  tier: GarmentColorFitEvaluation["tier"],
  _swatchName?: string,
  isReduced = false,
): boolean {
  return !isReduced && tier === "canonical";
}

/**
 * Computes repeat capacity and canonical saturation for repeatable base tops
 * (#173), shared by `scoreShoppabilityAndRepeat` and Pass 4B candidate narrowing.
 */
export function getRepeatableCanonicalState(
  ledger: RackLedger,
  slot: CoachSlotRequest,
  options: Omit<ScoreSlotOptions, "swatchIndex">,
): { readonly maxCopies: number; readonly allCanonicalPlaced: boolean } | null {
  const repeatConfig = getGarmentRepeatConfig(slot.garmentType);
  if (repeatConfig === undefined) {
    return null;
  }
  const counts = ledger.typeColorCounts.get(slot.garmentType);
  let canonicalPoolSize = 0;
  let allCanonicalPlaced = true;
  const candidates = resolveSlotCandidates(
    slot.garmentType,
    ledger.track,
    ledger.palette,
  );
  for (const candidate of candidates) {
    const isReduced = candidate.reducedFrom !== undefined;
    if (isReduced) {
      continue;
    }
    const evaluation = evaluateGarmentColorFit(
      slot.garmentType,
      candidate.swatch,
      slot.ordinal,
      undefined,
      ledger.track,
      isReduced,
    );
    if (
      !isRepeatableStapleTier(evaluation.tier, candidate.swatch.name, isReduced)
    ) {
      continue;
    }
    if (
      !isSwatchFeasibleForSlot(ledger, slot, candidate.swatch, {
        ...options,
        isReduced,
        swatchIndex: candidate.paletteIndex,
      })
    ) {
      continue;
    }
    canonicalPoolSize += 1;
    if ((counts?.get(candidate.swatch.name) ?? 0) < 1) {
      allCanonicalPlaced = false;
    }
  }
  const maxCopies = Math.max(
    repeatConfig.maxCopiesPerSwatch,
    Math.ceil(
      (options.totalSlotsForType ?? 0) / Math.max(1, canonicalPoolSize),
    ),
  );
  return {
    maxCopies,
    allCanonicalPlaced: canonicalPoolSize > 0 && allCanonicalPlaced,
  };
}

function scoreShoppabilityAndRepeat(
  ledger: RackLedger,
  shop: GarmentColorFitEvaluation,
  swatchName: string,
  slot: CoachSlotRequest,
  options: ScoreSlotOptions,
  effectiveSameCount: number,
): readonly SwatchScoreContribution[] {
  let repeatPenalty = 0;
  if (effectiveSameCount > 0) {
    const repeatState = isRepeatableStapleTier(
      shop.tier,
      swatchName,
      options.isReduced === true,
    )
      ? getRepeatableCanonicalState(ledger, slot, options)
      : null;
    repeatPenalty =
      repeatState !== null &&
      effectiveSameCount < repeatState.maxCopies &&
      repeatState.allCanonicalPlaced
        ? -0.6 * effectiveSameCount
        : -effectiveSameCount * 2000;
  }
  return [
    {
      rule: "shoppability-and-repeat",
      delta: shop.score * (slot.ordinal === 0 ? 1.4 : 1.0) + repeatPenalty,
    },
  ];
}

function scoreWarmSeasonDepth(
  slot: CoachSlotRequest,
  swatch: ColorSwatch,
  options: ScoreSlotOptions,
  swatchOklch: OklchColor | null,
): readonly SwatchScoreContribution[] {
  if (
    slot.season === "Warm" &&
    (swatch.role === "accent" || options.usePass4BTiers === true) &&
    swatchOklch !== null &&
    swatchOklch.L < WARM_SEASON_DEEP_ACCENT_MAX_LIGHTNESS
  ) {
    return [
      { rule: "warm-season-depth", delta: -WARM_SEASON_DEEP_ACCENT_PENALTY },
    ];
  }
  return [];
}

function scoreColdSeasonPastel(
  slot: CoachSlotRequest,
  swatch: ColorSwatch,
  swatchOklch: OklchColor | null,
): readonly SwatchScoreContribution[] {
  // Accent-role only, deliberately narrower than scoreWarmSeasonDepth's
  // Pass 4B clause: winter-classic light neutrals (Cream, Oatmeal, Stone,
  // Light Blue) are legitimately shoppable on Cold slots, so only true
  // pastel accents take the nudge.
  if (
    slot.season === "Cold" &&
    swatch.role === "accent" &&
    swatchOklch !== null &&
    swatchOklch.L >= COLD_SEASON_PASTEL_ACCENT_MIN_LIGHTNESS
  ) {
    return [
      {
        rule: "cold-season-pastel",
        delta: -COLD_SEASON_PASTEL_ACCENT_PENALTY,
      },
    ];
  }
  return [];
}

/**
 * Depth-aware Pass 4B repeat ranking (repeatable basic tops only): ranks
 * repeat-fallback candidates by palette depth against the swatch's catalog
 * value so a depth-light palette does not duplicate a dark neutral while an
 * uncapped light neutral exists, and a deep palette does not repeat light
 * neutrals ahead of dark/mid ones. Mid palettes rank all values equal.
 */
function scoreDepthAlignedRepeat(
  ledger: RackLedger,
  options: ScoreSlotOptions,
  swatch: ColorSwatch,
): readonly SwatchScoreContribution[] {
  if (options.depthAlignRepeat !== true) {
    return [];
  }
  const rank = getDepthValueRank(ledger.palette, swatch.name);
  if (rank === 0) {
    return [];
  }
  return [
    {
      rule: "depth-alignment",
      delta: -(rank * DEPTH_ALIGNED_REPEAT_PENALTY),
    },
  ];
}

function scoreSiblingDistinctness(
  ledger: RackLedger,
  slot: CoachSlotRequest,
  swatchOklch: OklchColor | null,
): readonly SwatchScoreContribution[] {
  if (!isFocalSiblingType(slot.garmentType)) {
    return [];
  }
  // Sibling distinctness: two near-identical focal garments (including
  // interchangeable pool mates like sweater + cardigan) read as an accidental
  // repeat. Scoped to focal-vs-focal pairs only — base tees and lounge bottoms
  // are exempt, and non-focal utility items never penalize focal pool mates.
  const slotPoolId =
    slot.poolId !== undefined
      ? slot.poolId
      : getGarmentPoolId(slot.garmentType, ledger.track);
  const slotKey = getFocalSiblingKey(slot.garmentType, slotPoolId);
  const contributions: SwatchScoreContribution[] = [];
  for (const entry of ledger.placed) {
    if (
      isFocalSiblingType(entry.garmentType) &&
      getFocalSiblingKey(entry.garmentType, entry.poolId) === slotKey &&
      entry.oklch !== null &&
      swatchOklch !== null &&
      oklabDistance(swatchOklch, entry.oklch) <
        SIBLING_DISTINCTNESS_MIN_OKLAB_DISTANCE
    ) {
      contributions.push({
        rule: "sibling-distinctness",
        delta: -SIBLING_NEAR_DUPLICATE_PENALTY,
      });
    }
  }
  return contributions;
}

function scoreCoWearContrast(
  ledger: RackLedger,
  slot: CoachSlotRequest,
  swatch: ColorSwatch,
  swatchHexNormalized: string,
  swatchOklch: OklchColor | null,
  isFlagshipOvercoatLead: boolean,
): readonly SwatchScoreContribution[] {
  if (isFlagshipOvercoatLead) {
    return [];
  }
  return [
    {
      rule: "co-wear-contrast",
      delta: computeCoWearContrastScore(
        ledger,
        slot,
        swatchHexNormalized,
        swatch.name,
        swatchOklch,
      ),
    },
  ];
}

// Cold mid-layer coat contrast & jacket <-> overshirt diversity
function scoreOuterLayerDiversity(
  ledger: RackLedger,
  slot: CoachSlotRequest,
  zone: OutfitZone,
  swatchHexNormalized: string,
  swatchName: string,
): readonly SwatchScoreContribution[] {
  const contributions: SwatchScoreContribution[] = [];
  if (zone === "knit-mid" || zone === "shirt-jacket") {
    const coatLeadMatches = ledger.placed.some(
      (entry) =>
        entry.garmentType === "coat" &&
        entry.ordinal === 0 &&
        isSamePlacedColor(swatchHexNormalized, entry),
    );
    if (coatLeadMatches) {
      contributions.push({ rule: "outer-layer-diversity", delta: -2.6 });
    }
  }
  if (slot.garmentType === "overshirt") {
    const jacketMatches = ledger.placed.some(
      (entry) =>
        entry.garmentType === "jacket" &&
        isSamePlacedColor(swatchHexNormalized, entry),
    );
    if (jacketMatches) {
      contributions.push({ rule: "outer-layer-diversity", delta: -1.6 });
    }
  }
  // Tailored separates guard: matching blazer + trousers reads as a faux-suit.
  if (slot.garmentType === "blazer") {
    const trousersMatch = ledger.placed.some(
      (entry) =>
        entry.garmentType === "trousers" &&
        isSamePlacedColor(swatchHexNormalized, entry),
    );
    if (trousersMatch) {
      contributions.push({ rule: "outer-layer-diversity", delta: -2.8 });
    }
  }
  if (
    slot.garmentType === "jacket" &&
    ledger.hasOvershirtInScope &&
    EARTH_GREEN_TWILL_NAMES.has(swatchName)
  ) {
    contributions.push({ rule: "outer-layer-diversity", delta: -0.45 });
  }
  return contributions;
}

function scoreSandwich(
  ledger: RackLedger,
  slot: CoachSlotRequest,
  zone: OutfitZone,
  swatchHexNormalized: string,
  swatchOklch: OklchColor | null,
): readonly SwatchScoreContribution[] {
  if (
    !(zone === "knit-mid" || zone === "shirt-jacket" || zone === "base-top")
  ) {
    return [];
  }
  return [
    {
      rule: "sandwich",
      delta: computeSandwichScore(
        ledger,
        slot,
        swatchHexNormalized,
        swatchOklch,
      ),
    },
  ];
}

// Bottom polarity diversity (non-lounge bottoms)
function scoreBottomPolarity(
  ledger: RackLedger,
  slot: CoachSlotRequest,
  zone: OutfitZone,
  swatchOklch: OklchColor | null,
): readonly SwatchScoreContribution[] {
  if (
    !(
      zone === "bottom" &&
      !LOUNGE_BOTTOM_TYPES.has(slot.garmentType) &&
      swatchOklch !== null
    )
  ) {
    return [];
  }
  const peerBottoms = ledger.placed.filter(
    (entry) =>
      entry.zone === "bottom" &&
      !LOUNGE_BOTTOM_TYPES.has(entry.garmentType) &&
      seasonsOverlap(slot.season, entry.season),
  );
  if (peerBottoms.length === 0) {
    return [];
  }
  const contributions: SwatchScoreContribution[] = [];
  const hasLightPeer = peerBottoms.some(
    (entry) => entry.oklch !== null && entry.oklch.L >= 0.5,
  );
  if (!hasLightPeer && swatchOklch.L >= 0.5) {
    contributions.push({ rule: "bottom-polarity", delta: 1.4 });
  }
  const hasDarkPeer = peerBottoms.some(
    (entry) => entry.oklch !== null && entry.oklch.L < 0.48,
  );
  if (!hasDarkPeer && swatchOklch.L < 0.48) {
    contributions.push({ rule: "bottom-polarity", delta: 1.2 });
  }
  return contributions;
}

// Clothing zone & wardrobe concentration budget (home-only lounge bottoms excluded)
function scoreConcentrationBudget(
  ledger: RackLedger,
  slot: CoachSlotRequest,
  category: Category,
  zone: OutfitZone,
  swatchHexNormalized: string,
  swatchName: string,
  isFlagshipOvercoatLead: boolean,
): readonly SwatchScoreContribution[] {
  if (
    !(
      isClothingCategory(category) &&
      !isFlagshipOvercoatLead &&
      !LOUNGE_BOTTOM_TYPES.has(slot.garmentType)
    )
  ) {
    return [];
  }
  let sameZoneCount = 0;
  let clothingCountWithColor = 0;
  let totalPlacedWithColor = 0;

  for (const entry of ledger.placed) {
    if (
      LOUNGE_BOTTOM_TYPES.has(entry.garmentType) ||
      !isSamePlacedColor(swatchHexNormalized, entry)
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

  const share =
    clothingCountWithColor / Math.max(12, ledger.totalClothingCount);
  const contributions: SwatchScoreContribution[] = [
    { rule: "concentration-budget", delta: -(sameZoneCount * 1.65) },
    {
      rule: "concentration-budget",
      delta: -(share >= 0.18
        ? ((share - 0.15) * 20) ** 1.4
        : clothingCountWithColor * 0.35),
    },
  ];
  // Issue #222: repeatable base tees lead from the canonical neutral rack, so
  // an unplaced color's novelty bonus must not outrank core neutral staples
  // at the lead slot (ordinal 0). White-family anchors keep the bonus so a
  // soft-white tee lead (#212) still survives same-zone white penalties.
  const isRepeatableBaseTeeLead =
    slot.ordinal === 0 &&
    getGarmentRepeatConfig(slot.garmentType) !== undefined &&
    !WHITE_SWATCH_NAMES.has(swatchName);
  if (
    totalPlacedWithColor === 0 &&
    !isRepeatableBaseTeeLead &&
    !PURE_LEATHER_BROWN_NAMES.has(swatchName) &&
    (zone === "base-top" ||
      zone === "knit-mid" ||
      zone === "shirt-jacket" ||
      zone === "one-piece")
  ) {
    contributions.push({ rule: "concentration-budget", delta: 1.5 });
  }
  return contributions;
}

// Footwear & formal accessory polish
function scoreSoftShoeDiversity(
  ledger: RackLedger,
  slot: CoachSlotRequest,
  swatchHexNormalized: string,
): readonly SwatchScoreContribution[] {
  if (!SOFT_SHOE_TYPES.has(slot.garmentType)) {
    return [];
  }
  let siblingSoftUsed = 0;
  for (const entry of ledger.placed) {
    if (
      entry.garmentType !== slot.garmentType &&
      SOFT_SHOE_TYPES.has(entry.garmentType) &&
      isSamePlacedColor(swatchHexNormalized, entry)
    ) {
      siblingSoftUsed += 1;
    }
  }
  return [{ rule: "soft-shoe-diversity", delta: -(siblingSoftUsed * 0.35) }];
}

function scoreTanBeltBoost(
  slot: CoachSlotRequest,
  palette: ColorPalette,
  swatchName: string,
): readonly SwatchScoreContribution[] {
  return [
    {
      rule: "tan-belt-boost",
      delta: getTanBeltBoost(slot.garmentType, palette, swatchName),
    },
  ];
}

function scoreAccessoryContrast(
  ledger: RackLedger,
  slot: CoachSlotRequest,
  swatchHexNormalized: string,
  swatchName: string,
): readonly SwatchScoreContribution[] {
  const contributions: SwatchScoreContribution[] = [];
  if (CARRY_AND_EVENING_ACCESSORY_TYPES.has(slot.garmentType)) {
    let sameAccessoryColorCount = 0;
    for (const entry of ledger.placed) {
      if (
        entry.category === "Accessories" &&
        isSamePlacedColor(swatchHexNormalized, entry)
      ) {
        sameAccessoryColorCount += 1;
      }
    }
    contributions.push({
      rule: "accessory-contrast",
      delta: -(sameAccessoryColorCount * 1.8),
    });
  }
  if (FORMAL_ACCESSORY_TYPES.has(slot.garmentType)) {
    const matchesType = (targetType: GarmentType): boolean =>
      ledger.placed.some(
        (entry) =>
          entry.garmentType === targetType &&
          isSamePlacedColor(swatchHexNormalized, entry),
      );
    // Issue #191: dress shirts often project off-whites (Cream/Soft White) to
    // White; keep ties off any white-family shade when the shirt is white.
    const matchesWhiteShirt =
      WHITE_SWATCH_NAMES.has(swatchName) &&
      ledger.placed.some(
        (entry) =>
          entry.garmentType === "dress-shirt" &&
          WHITE_SWATCH_NAMES.has(entry.swatchName),
      );
    if (
      slot.garmentType === "tie" &&
      (matchesType("dress-shirt") || matchesWhiteShirt)
    ) {
      contributions.push({ rule: "accessory-contrast", delta: -3.5 });
    } else if (slot.garmentType === "pocket-square" && matchesType("tie")) {
      contributions.push({ rule: "accessory-contrast", delta: -3.5 });
    } else if (slot.garmentType === "scarf" && matchesType("coat")) {
      contributions.push({ rule: "accessory-contrast", delta: -2.2 });
    } else if (
      matchesType("suit") ||
      matchesType("dress-shirt") ||
      matchesType("coat")
    ) {
      contributions.push({ rule: "accessory-contrast", delta: -0.8 });
    }
  }
  return contributions;
}

function scoreAccentUsage(
  ledger: RackLedger,
  options: ScoreSlotOptions,
  swatchHexNormalized: string,
): readonly SwatchScoreContribution[] {
  if (
    !(
      options.accentUsagePenalty !== undefined && options.accentUsagePenalty > 0
    )
  ) {
    return [];
  }
  const accentUsageCount = ledger.placed.filter(
    (entry) =>
      !LOUNGE_BOTTOM_TYPES.has(entry.garmentType) &&
      isSamePlacedColor(swatchHexNormalized, entry),
  ).length;
  return [
    {
      rule: "accent-usage",
      delta: -(accentUsageCount * options.accentUsagePenalty),
    },
  ];
}

function scoreIndexTieBreak(
  options: ScoreSlotOptions,
): readonly SwatchScoreContribution[] {
  return [{ rule: "index-tie-break", delta: -(options.swatchIndex * 0.001) }];
}

function composeSwatchScoreRules(
  ledger: RackLedger,
  slot: CoachSlotRequest,
  swatch: ColorSwatch,
  options: ScoreSlotOptions,
): readonly SwatchScoreContribution[] {
  if (!isSwatchFeasibleForSlot(ledger, slot, swatch, options)) {
    return [{ rule: "slot-infeasible", delta: Number.NEGATIVE_INFINITY }];
  }

  const shop = evaluateGarmentColorFit(
    slot.garmentType,
    swatch,
    slot.ordinal,
    undefined,
    ledger.track,
    options.isReduced === true,
  );
  if (shop.tier === "forbidden") {
    return [{ rule: "tier-forbidden", delta: Number.NEGATIVE_INFINITY }];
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
    return [
      {
        rule: "sneaker-core-bottom-guard",
        delta:
          (slot.ordinal >= 1 ? -1000 : -25) +
          shop.score -
          sameTypeUsed * 2000 -
          options.swatchIndex * 0.001,
      },
    ];
  }

  const category = GARMENT_CATEGORY_BY_TYPE[slot.garmentType];
  const zone = GARMENT_ZONE_BY_TYPE[slot.garmentType];
  const swatchHexNormalized = normalizeHex(swatch.hex);
  const swatchOklch =
    ledger.swatchOklchByHex.get(swatchHexNormalized) ?? hexToOklch(swatch.hex);
  const isFlagshipOvercoatLead =
    FLAGSHIP_OVERCOAT_LEAD_TYPES.has(slot.garmentType) && slot.ordinal === 0;

  return [
    ...scoreShoppabilityAndRepeat(
      ledger,
      shop,
      swatch.name,
      slot,
      options,
      effectiveSameCount,
    ),
    ...scoreWarmSeasonDepth(slot, swatch, options, swatchOklch),
    ...scoreColdSeasonPastel(slot, swatch, swatchOklch),
    ...scoreDepthAlignedRepeat(ledger, options, swatch),
    ...scoreSiblingDistinctness(ledger, slot, swatchOklch),
    ...scoreCoWearContrast(
      ledger,
      slot,
      swatch,
      swatchHexNormalized,
      swatchOklch,
      isFlagshipOvercoatLead,
    ),
    ...scoreOuterLayerDiversity(
      ledger,
      slot,
      zone,
      swatchHexNormalized,
      swatch.name,
    ),
    ...scoreSandwich(ledger, slot, zone, swatchHexNormalized, swatchOklch),
    ...scoreBottomPolarity(ledger, slot, zone, swatchOklch),
    ...scoreConcentrationBudget(
      ledger,
      slot,
      category,
      zone,
      swatchHexNormalized,
      swatch.name,
      isFlagshipOvercoatLead,
    ),
    ...scoreSoftShoeDiversity(ledger, slot, swatchHexNormalized),
    ...scoreTanBeltBoost(slot, ledger.palette, swatch.name),
    ...scoreAccessoryContrast(ledger, slot, swatchHexNormalized, swatch.name),
    ...scoreAccentUsage(ledger, options, swatchHexNormalized),
    ...scoreIndexTieBreak(options),
  ];
}

export function scoreSwatchForSlot(
  ledger: RackLedger,
  slot: CoachSlotRequest,
  swatch: ColorSwatch,
  options: ScoreSlotOptions,
): number {
  return composeSwatchScoreRules(ledger, slot, swatch, options).reduce(
    (total, contribution) => total + contribution.delta,
    0,
  );
}

/** Returns the exact contribution list `scoreSwatchForSlot` folds into a total. */
export function explainSwatchScore(
  ledger: RackLedger,
  slot: CoachSlotRequest,
  swatch: ColorSwatch,
  options: ScoreSlotOptions,
): readonly SwatchScoreContribution[] {
  return composeSwatchScoreRules(ledger, slot, swatch, options);
}
