import {
  BRIGHT_POP_CATEGORY_ORDER,
  LOUNGE_BOTTOM_TYPES,
  PASS_1_ORDERED_TYPES,
  PASS_1_PRIMARY_BOTTOM_TYPES,
  PASS_2_ORDERED_TYPES,
  PASS_3_ORDERED_TYPES,
  PASS_4B_EXEMPT_UTILITY_TOP_TYPES,
  PASS_4B_ORDERED_TYPES,
  PASS_5_ACCENT_ELIGIBLE_TYPES,
  PASS_5_ALWAYS_ACCENT_TYPES,
  PASS_5_ORDERED_TYPES,
  WARM_SEASON_DEEP_ACCENT_MAX_LIGHTNESS,
} from "@/data/garmentCoaching";
import { CORE_BOTTOM_GARMENT_TYPES } from "@/data/garmentMaterials";
import type { GarmentStylingTier } from "@/data/garmentStyling";
import { TARGET_ACCENT_RATIO_BY_APPETITE } from "@/data/palettes";
import { COVERAGE_DAYS_BY_TIER } from "@/data/scheduleSizingTables";
import {
  GARMENT_ZONE_BY_TYPE,
  SOCIAL_TIER_WEIGHT,
} from "@/data/silhouetteCoachingTables";
import { hexToOklch, normalizeHex } from "@/lib/color";
import {
  type ColorAppetite,
  type ColorPalette,
  type ColorSwatch,
  GARMENT_CATEGORY_BY_TYPE,
  type GarmentType,
  type StarterRoutine,
  type WardrobeItem,
  type WardrobeTrack,
} from "@/types/wardrobe";
import {
  type EffectiveSlotCandidate,
  resolveSlotCandidates,
} from "./gamutReduction";
import {
  type CoachSlotRequest,
  createRackLedger,
  isClothingCategory,
  isCollaredSiblingColorSlot,
  isFaceClashingLeatherAnchor,
  isNearFaceGarment,
  isSamePlacedColor,
  isStatementAllowed,
  type RackLedger,
  recordSwatchInVividTracker,
} from "./rackLedger";
import { getFocalMultiplier, getGarmentPoolId } from "./silhouetteCoaching";
import {
  countSameFocalPoolColor,
  getRepeatableCanonicalState,
  hasNearDuplicateFocalSibling,
  isFocalSiblingType,
  isRepeatableStapleTier,
  isSwatchFeasibleForSlot,
  type ScoreSlotOptions,
  scoreSwatchForSlot,
} from "./slotScoring";
import {
  evaluateGarmentColorFit,
  getGarmentRepeatConfig,
  isFirstPassRepeatableCommon,
} from "./stylingRules";

const COLD_FOCAL_LAYER_TYPES: ReadonlySet<GarmentType> = new Set([
  "sweater",
  "cardigan",
  "turtleneck",
  "flannel",
  "overshirt",
]);

function narrowCandidates<T>(
  pool: readonly T[],
  predicate: (candidate: T) => boolean,
): readonly T[] {
  const next = pool.filter(predicate);
  return next.length > 0 ? next : pool;
}

/**
 * Adjacent-formality collared-shirt sibling preference (soft): when the
 * capsule holds a dress-shirt plus exactly one button-down, the button-down
 * ordinal 0 pool steps away from duplicating the dress-shirt color (the two
 * share the long-sleeve collared woven silhouette). Capsules with no
 * dress-shirt or with >= 2 button-downs are untouched. The narrow is soft
 * twice over: when no distinct candidate exists, or when every distinct
 * candidate is unusable (`isUsable` mirrors the caller's score guards), the
 * duplicate pool is retained — a usable dress-shirt duplicate beats a
 * forbidden distinct color reaching the palette fallback.
 */
function narrowCollaredSiblingDuplicates<T>(
  ledger: RackLedger,
  slot: CoachSlotRequest,
  totalSlotsForType: number | undefined,
  pool: readonly T[],
  getSwatch: (candidate: T) => ColorSwatch,
  isUsable: (candidate: T) => boolean,
): readonly T[] {
  if (!isCollaredSiblingColorSlot(slot, totalSlotsForType, ledger)) {
    return pool;
  }
  const dressShirtHexes = new Set(
    ledger.placed
      .filter((entry) => entry.garmentType === "dress-shirt")
      .map((entry) => entry.colorHex),
  );
  const distinctPool = pool.filter((candidate) => {
    const swatch = getSwatch(candidate);
    return !dressShirtHexes.has(normalizeHex(swatch.hex));
  });
  if (distinctPool.length === 0 || !distinctPool.some(isUsable)) {
    return pool;
  }
  return distinctPool;
}

function pickBestSwatchForSlot(
  ledger: RackLedger,
  slot: CoachSlotRequest,
  options: Omit<ScoreSlotOptions, "swatchIndex">,
): ColorSwatch | null {
  const candidates = resolveSlotCandidates(
    slot.garmentType,
    ledger.track,
    ledger.palette,
  );

  if (options.usePass4BTiers === true) {
    interface Pass4BCandidate {
      readonly swatch: ColorSwatch;
      readonly index: number;
      readonly isReduced: boolean;
      readonly tier: ReturnType<typeof evaluateGarmentColorFit>["tier"];
    }
    const narrowByShoppabilityTier = (
      currentPool: readonly Pass4BCandidate[],
    ): readonly Pass4BCandidate[] => {
      const nativeNonNiche = narrowCandidates(
        currentPool,
        (c) => c.tier !== "niche" && !c.isReduced,
      );
      return narrowCandidates(nativeNonNiche, (c) => c.tier !== "niche");
    };
    let pool: readonly Pass4BCandidate[] = candidates
      .map((candidate) => {
        const isReduced = candidate.reducedFrom !== undefined;
        return {
          swatch: candidate.swatch,
          index: candidate.paletteIndex,
          isReduced,
          tier: evaluateGarmentColorFit(
            slot.garmentType,
            candidate.swatch,
            slot.ordinal,
            undefined,
            ledger.track,
            isReduced,
          ).tier,
        };
      })
      .filter(
        ({ swatch, index, isReduced, tier }) =>
          tier !== "forbidden" &&
          isSwatchFeasibleForSlot(ledger, slot, swatch, {
            ...options,
            isReduced,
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

    const repeatState = getRepeatableCanonicalState(ledger, slot, options);
    if (repeatState !== null) {
      const wouldExceedConcentrationCap = (
        swatch: ColorSwatch,
        sameTypeCount: number,
      ): boolean => {
        if (ledger.totalClothingCount <= 0) {
          return false;
        }
        const hexNormalized = normalizeHex(swatch.hex);
        let clothingCountWithColor = 0;
        for (const entry of ledger.placed) {
          if (
            isClothingCategory(entry.category) &&
            !LOUNGE_BOTTOM_TYPES.has(entry.garmentType) &&
            isSamePlacedColor(hexNormalized, entry)
          ) {
            clothingCountWithColor += 1;
          }
        }
        // Keep single-type synthetic runs repeating evenly while blocking
        // cross-category repeats from breaching the 25% wardrobe cap.
        return (
          clothingCountWithColor > sameTypeCount &&
          (clothingCountWithColor + 1) / ledger.totalClothingCount > 0.25
        );
      };
      const unplacedCanonical = pool.filter(
        (c) =>
          isRepeatableStapleTier(c.tier, c.swatch.name, c.isReduced) &&
          effectiveSameCount(c.swatch.name) === 0,
      );
      const unplacedFirstPassCommon = pool.filter(
        (c) =>
          !c.isReduced &&
          c.tier === "common" &&
          c.swatch.role !== "accent" &&
          isFirstPassRepeatableCommon(slot.garmentType, c.swatch.name) &&
          effectiveSameCount(c.swatch.name) === 0,
      );
      const canonicalWithCapacity = pool.filter(
        (c) =>
          isRepeatableStapleTier(c.tier, c.swatch.name, c.isReduced) &&
          effectiveSameCount(c.swatch.name) < repeatState.maxCopies &&
          !wouldExceedConcentrationCap(
            c.swatch,
            effectiveSameCount(c.swatch.name),
          ),
      );
      if (unplacedCanonical.length > 0) {
        pool = unplacedCanonical;
      } else if (unplacedFirstPassCommon.length > 0) {
        pool = unplacedFirstPassCommon;
      } else if (canonicalWithCapacity.length > 0) {
        pool = canonicalWithCapacity;
      } else {
        pool = narrowByShoppabilityTier(pool);
        pool = narrowCandidates(
          pool,
          (c) => effectiveSameCount(c.swatch.name) === 0,
        );
      }
    } else if (PASS_4B_EXEMPT_UTILITY_TOP_TYPES.has(slot.garmentType)) {
      pool = narrowByShoppabilityTier(pool);
      pool = narrowCandidates(
        pool,
        (c) => effectiveSameCount(c.swatch.name) === 0,
      );
    } else {
      pool = narrowCandidates(
        pool,
        (c) => effectiveSameCount(c.swatch.name) === 0,
      );
      pool = narrowByShoppabilityTier(pool);
    }

    pool = narrowCollaredSiblingDuplicates(
      ledger,
      slot,
      options.totalSlotsForType,
      pool,
      (candidate) => candidate.swatch,
      // The Pass 4B pool is feasibility- and forbidden-filtered above, so
      // every distinct candidate here is usable by construction.
      () => true,
    );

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
      // Depth-aligned repeat ranking applies only to actual repeat-copy
      // selection (color already placed on this type or its focal pool);
      // first-choice placement among unplaced candidates keeps base scoring.
      const candidateScore = scoreSwatchForSlot(
        ledger,
        slot,
        candidate.swatch,
        {
          ...options,
          depthAlignRepeat:
            repeatState !== null &&
            effectiveSameCount(candidate.swatch.name) > 0,
          isReduced: candidate.isReduced,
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

  const effectiveSameCount = (swatchName: string): number =>
    Math.max(
      ledger.typeColorCounts.get(slot.garmentType)?.get(swatchName) ?? 0,
      countSameFocalPoolColor(ledger, slot, swatchName),
    );
  const preferPass3Canonical =
    slot.ordinal >= 1 && getGarmentRepeatConfig(slot.garmentType) !== undefined;
  let searchCandidates = candidates;
  if (preferPass3Canonical) {
    const unplacedCanonical = candidates.filter((candidate) => {
      const isReduced = candidate.reducedFrom !== undefined;
      if (isReduced || effectiveSameCount(candidate.swatch.name) !== 0) {
        return false;
      }
      const evaluation = evaluateGarmentColorFit(
        slot.garmentType,
        candidate.swatch,
        slot.ordinal,
        undefined,
        ledger.track,
        false,
      );
      return (
        isRepeatableStapleTier(evaluation.tier, candidate.swatch.name, false) &&
        isSwatchFeasibleForSlot(ledger, slot, candidate.swatch, {
          ...options,
          isReduced: false,
          swatchIndex: candidate.paletteIndex,
        })
      );
    });
    if (unplacedCanonical.length > 0) {
      searchCandidates = unplacedCanonical;
    }
  }
  // Usability mirrors scoreSwatchForSlot's -Infinity guards (slot-infeasible
  // / tier-forbidden): a distinct candidate that cannot earn a real score
  // must not justify discarding the usable duplicate pool.
  const isSiblingCandidateUsable = (
    candidate: EffectiveSlotCandidate,
  ): boolean =>
    scoreSwatchForSlot(ledger, slot, candidate.swatch, {
      ...options,
      isReduced: candidate.reducedFrom !== undefined,
      swatchIndex: candidate.paletteIndex,
    }) > Number.NEGATIVE_INFINITY;
  searchCandidates = narrowCollaredSiblingDuplicates(
    ledger,
    slot,
    options.totalSlotsForType,
    searchCandidates,
    (candidate) => candidate.swatch,
    isSiblingCandidateUsable,
  );

  let bestSwatch: ColorSwatch | null = null;
  let bestScore = Number.NEGATIVE_INFINITY;

  for (const candidate of searchCandidates) {
    const isReduced = candidate.reducedFrom !== undefined;
    const candidateScore = scoreSwatchForSlot(ledger, slot, candidate.swatch, {
      ...options,
      isReduced,
      swatchIndex: candidate.paletteIndex,
    });
    if (candidateScore > bestScore) {
      bestScore = candidateScore;
      bestSwatch = candidate.swatch;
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
  // Near-face fallback guard: keep the palette's face-clashing leather-tone
  // anchor out of the last-resort picks for face-framing slots so the
  // sibling-deduplication spill-over cannot re-enter through the fallback.
  const nearFace = isNearFaceGarment(slot.garmentType);
  const isEligibleFallback = (swatch: ColorSwatch): boolean =>
    !(nearFace && isFaceClashingLeatherAnchor(ledger.palette, swatch.name));
  if (!statementAllowed) {
    const nonStatement = ledger.palette.swatches.find(
      (swatch) => swatch.isStatement !== true && isEligibleFallback(swatch),
    );
    if (nonStatement !== undefined) {
      return nonStatement;
    }
  }
  const first = ledger.palette.swatches.find(isEligibleFallback);
  if (first === undefined) {
    throw new Error(`Palette "${ledger.palette.id}" has no swatches.`);
  }
  return first;
}

/**
 * #116: lounge bottoms rank knit-native light neutrals ahead of woven twill
 * tones. Candidates are every non-accent, non-statement, non-forbidden
 * palette swatch; the pure sort implements "prefer canonical, fall back to
 * common only when fewer than 3 canonical, degrade to niche gracefully" with
 * no special cases, subsuming both old anchor-role fallback branches.
 */
function getLoungeSwatchPool(
  palette: ColorPalette,
  garmentType: GarmentType,
  track: WardrobeTrack,
): readonly ColorSwatch[] {
  const tierRank: Record<GarmentStylingTier | "reduced", number> = {
    canonical: 0,
    common: 1,
    reduced: 2,
    niche: 3,
    forbidden: 4,
  };
  const candidates = resolveSlotCandidates(garmentType, track, palette);
  const rankCandidates = (ordinal: number) =>
    candidates
      .map((candidate) => {
        const isReduced = candidate.reducedFrom !== undefined;
        // Palette-relative subTier (#117): polo-style secondary-accent ordering
        // lives in the unified evaluation, threaded through as the 4th arg.
        const evaluation = evaluateGarmentColorFit(
          garmentType,
          candidate.swatch,
          ordinal,
          palette,
          track,
          isReduced,
        );
        const rankKey: GarmentStylingTier | "reduced" =
          evaluation.tier === "forbidden"
            ? "forbidden"
            : isReduced
              ? "reduced"
              : evaluation.tier;
        return {
          swatch: candidate.swatch,
          index: candidate.paletteIndex,
          tierRank: tierRank[rankKey],
          score: evaluation.score,
          subTier: evaluation.subTier,
        };
      })
      .filter(
        (candidate) =>
          candidate.swatch.role !== "accent" &&
          candidate.swatch.isStatement !== true &&
          candidate.tierRank < 4,
      )
      .sort(
        (a, b) =>
          a.tierRank - b.tierRank ||
          b.score - a.score ||
          a.subTier - b.subTier ||
          a.index - b.index,
      );

  const ord0 = rankCandidates(0);
  const lead = ord0[0]?.swatch;
  if (lead === undefined) {
    return [];
  }
  const leadHex = normalizeHex(lead.hex);
  const secondary = rankCandidates(1)
    .filter((candidate) => normalizeHex(candidate.swatch.hex) !== leadHex)
    .slice(0, 2)
    .map((candidate) => candidate.swatch);
  return [lead, ...secondary];
}

function pickLoungeAnchorSwatch(
  ledger: RackLedger,
  slot: CoachSlotRequest,
): ColorSwatch | null {
  const pool = getLoungeSwatchPool(
    ledger.palette,
    slot.garmentType,
    ledger.track,
  );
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
  totalSlotsByType: ReadonlyMap<GarmentType, number>,
  hasColdFocalLayers: boolean,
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
    const totalSlotsForType = totalSlotsByType.get(slot.garmentType);
    if (LOUNGE_BOTTOM_TYPES.has(slot.garmentType)) {
      const loungeChoice =
        pickLoungeAnchorSwatch(ledger, slot) ??
        pickBestSwatchForSlot(ledger, slot, {
          allowAccents: false,
          totalSlotsForType,
          hasColdFocalLayers,
        }) ??
        pickFallbackSwatch(ledger, slot);
      commitSlotAllocation(ledger, slotIndex, slot, loungeChoice, results);
      continue;
    }
    let chosen = pickBestSwatchForSlot(ledger, slot, {
      allowAccents,
      usePass4BTiers,
      totalSlotsForType,
      hasColdFocalLayers,
    });
    if (chosen === null && !allowAccents && allowAccentFallback) {
      chosen = pickBestSwatchForSlot(ledger, slot, {
        allowAccents: true,
        usePass4BTiers,
        totalSlotsForType,
        hasColdFocalLayers,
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

  const hasColdFocalLayers =
    slotsToFill.some((slot) => COLD_FOCAL_LAYER_TYPES.has(slot.garmentType)) ||
    lockedItems.some((item) => COLD_FOCAL_LAYER_TYPES.has(item.garmentType));

  const totalSlotsByType = new Map<GarmentType, number>();
  for (const slot of slotsToFill) {
    totalSlotsByType.set(
      slot.garmentType,
      (totalSlotsByType.get(slot.garmentType) ?? 0) + 1,
    );
  }
  for (const item of lockedItems) {
    totalSlotsByType.set(
      item.garmentType,
      (totalSlotsByType.get(item.garmentType) ?? 0) + 1,
    );
  }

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
    allocateSlotIndices(
      ledger,
      slotsToFill,
      indices,
      false,
      true,
      results,
      totalSlotsByType,
      hasColdFocalLayers,
    );
  }

  // Pass 1B: remaining bottoms, shoes, belt, watch. Secondary work-dress
  // slots (ordinal >= 1) wait for Pass 4A accent competition (#85) and fall
  // back to Pass 4B neutrals like day-dress.
  for (const garmentType of PASS_1_ORDERED_TYPES) {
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
      totalSlotsByType,
      hasColdFocalLayers,
    );
  }

  // Pass 2: Outer shells & tailoring
  for (const garmentType of PASS_2_ORDERED_TYPES) {
    const indices = indicesByType.get(garmentType) ?? [];
    allocateSlotIndices(
      ledger,
      slotsToFill,
      indices,
      false,
      true,
      results,
      totalSlotsByType,
      hasColdFocalLayers,
    );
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
    allocateSlotIndices(
      ledger,
      slotsToFill,
      indices,
      false,
      true,
      results,
      totalSlotsByType,
      hasColdFocalLayers,
    );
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
    // Deliberately use rawBudget (not remaining accentBudget) so locked owned
    // accents count against their own color's cap without shrinking the cap
    // for other accents.
    const maxPerAccent = Math.ceil(rawBudget / activeAccents.length);

    const slotCandidatesByType = new Map<
      GarmentType,
      readonly EffectiveSlotCandidate[]
    >();
    const getPass4ACandidates = (
      garmentType: GarmentType,
    ): readonly EffectiveSlotCandidate[] => {
      const cached = slotCandidatesByType.get(garmentType);
      if (cached !== undefined) {
        return cached;
      }
      const resolved = resolveSlotCandidates(
        garmentType,
        ledger.track,
        ledger.palette,
      );
      slotCandidatesByType.set(garmentType, resolved);
      return resolved;
    };

    let accentsAssigned = 0;
    for (let focalIdx = 0; focalIdx < focalSlots.length; focalIdx += 1) {
      if (accentsAssigned >= accentBudget) {
        break;
      }
      const candidate = focalSlots[focalIdx];
      if (candidate === undefined) {
        continue;
      }
      const slot = slotsToFill[candidate.index];
      if (slot === undefined) {
        continue;
      }
      const remainingBudget = accentBudget - accentsAssigned;
      // Only reserve remaining budget for unplaced accents that can actually
      // land on at least one remaining Pass 4A slot; an unplaceable accent
      // must not block feasible active accents below maxPerAccent.
      const feasibleUnusedActiveAccentCount = activeAccents.filter((accent) => {
        const accentHex = normalizeHex(accent.hex);
        const alreadyPlaced = ledger.placed.some(
          (entry) =>
            !LOUNGE_BOTTOM_TYPES.has(entry.garmentType) &&
            isSamePlacedColor(accentHex, entry),
        );
        if (alreadyPlaced) {
          return false;
        }
        for (let remIdx = focalIdx; remIdx < focalSlots.length; remIdx += 1) {
          const remFocal = focalSlots[remIdx];
          if (remFocal === undefined || results[remFocal.index] !== undefined) {
            continue;
          }
          const remSlot = slotsToFill[remFocal.index];
          if (remSlot === undefined) {
            continue;
          }
          const matchingCandidate = getPass4ACandidates(
            remSlot.garmentType,
          ).find(
            (c) =>
              c.reducedFrom === undefined &&
              normalizeHex(c.swatch.hex) === accentHex,
          );
          if (matchingCandidate === undefined) {
            continue;
          }
          if (
            evaluateGarmentColorFit(
              remSlot.garmentType,
              matchingCandidate.swatch,
              remSlot.ordinal,
              undefined,
              ledger.track,
              false,
            ).tier !== "forbidden" &&
            isSwatchFeasibleForSlot(ledger, remSlot, matchingCandidate.swatch, {
              allowAccents: true,
              forceAccentOnly: true,
              unusedAccentsOnly: false,
              maxPerAccent,
              totalSlotsForType: totalSlotsByType.get(remSlot.garmentType),
              hasColdFocalLayers,
              isReduced: false,
              swatchIndex: matchingCandidate.paletteIndex,
            })
          ) {
            return true;
          }
        }
        return false;
      }).length;
      const unusedAccentsOnly =
        feasibleUnusedActiveAccentCount >= remainingBudget;
      const chosen = pickBestSwatchForSlot(ledger, slot, {
        allowAccents: true,
        forceAccentOnly: true,
        unusedAccentsOnly,
        accentUsagePenalty: 5.0,
        maxPerAccent,
        totalSlotsForType: totalSlotsByType.get(slot.garmentType),
        hasColdFocalLayers,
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
      totalSlotsByType,
      hasColdFocalLayers,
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
        totalSlotsByType,
        hasColdFocalLayers,
      );
    }
  }

  // Safety sweep for any unplaced slots
  for (let index = 0; index < slotsToFill.length; index += 1) {
    if (results[index] === undefined) {
      allocateSlotIndices(
        ledger,
        slotsToFill,
        [index],
        false,
        true,
        results,
        totalSlotsByType,
        hasColdFocalLayers,
      );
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
          evaluateGarmentColorFit(
            slot.garmentType,
            firstStatementSwatch,
            slot.ordinal,
            undefined,
            ledger.track,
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

// Issue #155: the need-color planning + rotation kernel moved to
// ./needColors; these stay importable from styleCoach for the Stage-4
// capsuleAssembly seam (styleCoach -> needColors, never the reverse).
export { getCoachGarmentRotation, planCoachNeedColors } from "./needColors";
