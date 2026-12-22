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
  type ShoppabilityTier,
  WARM_SEASON_DEEP_ACCENT_MAX_LIGHTNESS,
} from "@/data/garmentCoaching";
import {
  CORE_BOTTOM_GARMENT_TYPES,
  ELIGIBLE_FINISHES_BY_GARMENT_TYPE,
  type MaterialFinish,
} from "@/data/garmentMaterials";
import {
  DEFAULT_COLOR_APPETITE,
  TARGET_ACCENT_RATIO_BY_APPETITE,
} from "@/data/palettes";
import { COVERAGE_DAYS_BY_TIER } from "@/data/scheduleSizingTables";
import {
  GARMENT_ZONE_BY_TYPE,
  SOCIAL_TIER_WEIGHT,
} from "@/data/silhouetteCoachingTables";
import { hexToOklch, normalizeHex } from "@/lib/color";
import {
  type Category,
  type ColorAppetite,
  type ColorPalette,
  type ColorSwatch,
  DEFAULT_WARDROBE_TRACK,
  GARMENT_CATEGORY_BY_TYPE,
  type GarmentType,
  type PaletteMoodTuning,
  type StarterRoutine,
  type WardrobeItem,
  type WardrobeTrack,
} from "@/types/wardrobe";
import {
  type CoachSlotRequest,
  createRackLedger,
  createVividTracker,
  getTanBeltBoost,
  isClothingCategory,
  isSamePlacedColor,
  isStatementAllowed,
  type RackLedger,
  recordSwatchInVividTracker,
  resolveStatementCanonicalName,
  type VividTracker,
} from "./rackLedger";
import {
  evaluateShoppability,
  getSwatchFinishAffinities,
  isFootwearLeadAllowed,
} from "./shoppability";
import { getFocalMultiplier, getGarmentPoolId } from "./silhouetteCoaching";
import {
  countSameFocalPoolColor,
  getRepeatableCanonicalState,
  hasNearDuplicateFocalSibling,
  isFocalSiblingType,
  isSwatchFeasibleForSlot,
  type ScoreSlotOptions,
  scoreSwatchForSlot,
} from "./slotScoring";

const COLD_FOCAL_LAYER_TYPES: ReadonlySet<GarmentType> = new Set([
  "sweater",
  "cardigan",
  "turtleneck",
  "flannel",
  "quarter-zip",
  "overshirt",
]);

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

    const repeatState = getRepeatableCanonicalState(ledger, slot, options);
    if (repeatState !== null) {
      const canonicalWithCapacity = pool.filter(
        (c) =>
          c.tier === "canonical" &&
          effectiveSameCount(c.swatch.name) < repeatState.maxCopies,
      );
      if (canonicalWithCapacity.length > 0) {
        pool = narrowCandidates(
          canonicalWithCapacity,
          (c) => effectiveSameCount(c.swatch.name) === 0,
        );
      } else {
        pool = narrowCandidates(pool, (c) => c.tier !== "niche");
        pool = narrowCandidates(
          pool,
          (c) => effectiveSameCount(c.swatch.name) === 0,
        );
      }
    } else if (PASS_4B_EXEMPT_UTILITY_TOP_TYPES.has(slot.garmentType)) {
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
): readonly ColorSwatch[] {
  const tierRank: Record<ShoppabilityTier, number> = {
    canonical: 0,
    common: 1,
    niche: 2,
    forbidden: 3,
  };
  return palette.swatches
    .map((swatch, index) => {
      // Palette-relative subTier (#117): polo-style secondary-accent ordering
      // lives in the unified evaluation, threaded through as the 4th arg.
      const evaluation = evaluateShoppability(garmentType, swatch, 0, palette);
      return {
        swatch,
        index,
        tierRank: tierRank[evaluation.tier],
        score: evaluation.score,
        subTier: evaluation.subTier,
      };
    })
    .filter(
      (candidate) =>
        candidate.swatch.role !== "accent" &&
        candidate.swatch.isStatement !== true &&
        candidate.tierRank < 3,
    )
    .sort(
      (a, b) =>
        a.tierRank - b.tierRank ||
        b.score - a.score ||
        a.subTier - b.subTier ||
        a.index - b.index,
    )
    .slice(0, 3)
    .map((candidate) => candidate.swatch);
}

function pickLoungeAnchorSwatch(
  ledger: RackLedger,
  slot: CoachSlotRequest,
): ColorSwatch | null {
  const pool = getLoungeSwatchPool(ledger.palette, slot.garmentType);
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
        evaluateShoppability(garmentType, a, 0, activePalette).subTier -
        evaluateShoppability(garmentType, b, 0, activePalette).subTier;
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
      evaluateShoppability(garmentType, a, 0, activePalette).subTier -
      evaluateShoppability(garmentType, b, 0, activePalette).subTier;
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
  eligibleFinishes: ReadonlySet<MaterialFinish>,
): boolean {
  if (!isFootwearLeadAllowed(colorName, "sneakers")) {
    return false;
  }
  return getSwatchFinishAffinities(colorName).some((finish) =>
    eligibleFinishes.has(finish),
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

    const sneakerEligibleFinishes =
      garmentType === "sneakers"
        ? ELIGIBLE_FINISHES_BY_GARMENT_TYPE.sneakers
        : undefined;
    const guardReplaced = new Set<string>();

    for (const item of group) {
      let chosenSwatch: ColorSwatch | undefined;

      if (garmentType === "sneakers" && sneakerEligibleFinishes !== undefined) {
        // 1. Unclaimed, unused, finish-eligible in rotation (skipping claims & guardReplaced)
        chosenSwatch = rotation.find(
          (swatch) =>
            !coreBottomClaims.has(swatch.name) &&
            !guardReplaced.has(swatch.name) &&
            (typeColorCounts.get(swatch.name) ?? 0) === 0 &&
            isSneakerFinishEligible(swatch.name, sneakerEligibleFinishes) &&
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
