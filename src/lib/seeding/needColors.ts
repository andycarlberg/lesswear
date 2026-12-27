import {
  CORE_BOTTOM_GARMENT_TYPES,
  ELIGIBLE_FINISHES_BY_GARMENT_TYPE,
  type MaterialFinish,
} from "@/data/garmentMaterials";
import { DEFAULT_COLOR_APPETITE } from "@/data/palettes";
import { normalizeHex } from "@/lib/color";
import {
  type Category,
  type ColorAppetite,
  type ColorPalette,
  type ColorSwatch,
  DEFAULT_WARDROBE_TRACK,
  GARMENT_CATEGORY_BY_TYPE,
  type GarmentType,
  type PaletteMoodTuning,
  type WardrobeItem,
  type WardrobeTrack,
} from "@/types/wardrobe";
import {
  findGarmentMaterialSwatch,
  findReductionLineage,
  resolveSlotCandidates,
} from "./gamutReduction";
import {
  createVividTracker,
  getTanBeltBoost,
  isStatementAllowed,
  recordSwatchInVividTracker,
  resolveStatementCanonicalName,
  type VividTracker,
} from "./rackLedger";
import { getSwatchFinishAffinities } from "./shoppability";
import { evaluateGarmentColorFit, isFootwearLeadAllowed } from "./stylingRules";

function getLeadShoppabilityRank(
  garmentType: GarmentType,
  swatch: ColorSwatch,
  palette: ColorPalette,
  track: WardrobeTrack,
  isReduced = false,
): number {
  const shop0 = evaluateGarmentColorFit(
    garmentType,
    swatch,
    0,
    undefined,
    track,
    isReduced,
  );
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
  track: WardrobeTrack,
  isReduced = false,
): number {
  let best = Number.NEGATIVE_INFINITY;
  for (const ord of [0, 1, 2] as const) {
    const evaluation = evaluateGarmentColorFit(
      garmentType,
      swatch,
      ord,
      undefined,
      track,
      isReduced,
    );
    if (evaluation.tier !== "forbidden" && evaluation.score > best) {
      best = evaluation.score;
    }
  }
  return best;
}

function isPermittedAtOrd0(
  garmentType: GarmentType,
  swatch: ColorSwatch,
  track: WardrobeTrack,
  isReduced = false,
): boolean {
  return (
    evaluateGarmentColorFit(garmentType, swatch, 0, undefined, track, isReduced)
      .tier !== "forbidden"
  );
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
  const track = params.wardrobeTrack ?? DEFAULT_WARDROBE_TRACK;

  const category = GARMENT_CATEGORY_BY_TYPE[garmentType];
  const tracker = createVividTracker(activePalette, params.existingItems ?? []);
  const statementAllowed = isStatementAllowed(garmentType, category, tracker);

  const candidates = resolveSlotCandidates(garmentType, track, activePalette);
  const candidateByHex = new Map(
    candidates.map((candidate) => [
      normalizeHex(candidate.swatch.hex),
      candidate,
    ]),
  );
  const isReducedForSwatch = (swatch: ColorSwatch): boolean =>
    candidateByHex.get(normalizeHex(swatch.hex))?.reducedFrom !== undefined;

  const nonForbidden = candidates
    .filter((candidate) => {
      const isReduced = candidate.reducedFrom !== undefined;
      return [0, 1, 2].some(
        (ord) =>
          evaluateGarmentColorFit(
            garmentType,
            candidate.swatch,
            ord,
            undefined,
            track,
            isReduced,
          ).tier !== "forbidden",
      );
    })
    .map((candidate) => candidate.swatch);
  const baseCandidates =
    nonForbidden.length > 0
      ? nonForbidden
      : candidates.length > 0
        ? candidates.map((candidate) => candidate.swatch)
        : activePalette.swatches;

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
    candidates.map((candidate) => [
      normalizeHex(candidate.swatch.hex),
      candidate.paletteIndex,
    ]),
  );

  // Choose #1 lead from top evaluateGarmentColorFit(garmentType, swatch, 0)
  // non-statement swatch (or statement if no non-statement ord-0 candidate exists).
  const ord0NonStatement = filtered.filter(
    (swatch) =>
      swatch.isStatement !== true &&
      isPermittedAtOrd0(garmentType, swatch, track, isReducedForSwatch(swatch)),
  );
  const leadPool =
    ord0NonStatement.length > 0
      ? ord0NonStatement
      : filtered.filter((swatch) =>
          isPermittedAtOrd0(
            garmentType,
            swatch,
            track,
            isReducedForSwatch(swatch),
          ),
        );

  let leadSwatch: ColorSwatch | undefined;
  if (leadPool.length > 0) {
    leadSwatch = [...leadPool].sort((a, b) => {
      const reducedA = isReducedForSwatch(a);
      const reducedB = isReducedForSwatch(b);
      const scoreDelta =
        getLeadShoppabilityRank(
          garmentType,
          b,
          activePalette,
          track,
          reducedB,
        ) -
        getLeadShoppabilityRank(garmentType, a, activePalette, track, reducedA);
      if (scoreDelta !== 0) {
        return scoreDelta;
      }
      const tierDelta =
        evaluateGarmentColorFit(
          garmentType,
          a,
          0,
          activePalette,
          track,
          reducedA,
        ).subTier -
        evaluateGarmentColorFit(
          garmentType,
          b,
          0,
          activePalette,
          track,
          reducedB,
        ).subTier;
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
    const reducedA = isReducedForSwatch(a);
    const reducedB = isReducedForSwatch(b);

    if (garmentType === "watch") {
      const evalA = evaluateGarmentColorFit(
        garmentType,
        a,
        1,
        activePalette,
        track,
        reducedA,
      );
      const evalB = evaluateGarmentColorFit(
        garmentType,
        b,
        1,
        activePalette,
        track,
        reducedB,
      );
      const permA = evalA.tier === "forbidden" ? 1 : 0;
      const permB = evalB.tier === "forbidden" ? 1 : 0;
      if (permA !== permB) {
        return permA - permB;
      }
      if (evalA.subTier !== evalB.subTier) {
        return evalA.subTier - evalB.subTier;
      }
      if (evalA.score !== evalB.score) {
        return evalB.score - evalA.score;
      }
      const idxA = indexByHex.get(normalizeHex(a.hex)) ?? 0;
      const idxB = indexByHex.get(normalizeHex(b.hex)) ?? 0;
      return idxA - idxB;
    }

    const permA = isPermittedAtOrd0(garmentType, a, track, reducedA) ? 0 : 1;
    const permB = isPermittedAtOrd0(garmentType, b, track, reducedB) ? 0 : 1;
    if (permA !== permB) {
      return permA - permB;
    }

    const tierDelta =
      evaluateGarmentColorFit(garmentType, a, 0, activePalette, track, reducedA)
        .subTier -
      evaluateGarmentColorFit(garmentType, b, 0, activePalette, track, reducedB)
        .subTier;
    if (tierDelta !== 0) {
      return tierDelta;
    }

    const shopDelta =
      getMaxOrdinalShoppability(garmentType, b, track, reducedB) -
      getMaxOrdinalShoppability(garmentType, a, track, reducedA);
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
      continue;
    }
    const lineage = findReductionLineage(
      item.colorHex,
      item.garmentType,
      track,
      palette,
    );
    if (lineage !== null) {
      coreBottomClaims.add(lineage.targetSwatch.name);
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
      const matched =
        swatchByHex.get(normalizeHex(kept.colorHex)) ??
        findGarmentMaterialSwatch(kept.colorHex, kept.garmentType, palette);
      if (matched !== undefined) {
        typeColorCounts.set(
          matched.name,
          (typeColorCounts.get(matched.name) ?? 0) + 1,
        );
        continue;
      }
      const lineage = findReductionLineage(
        kept.colorHex,
        kept.garmentType,
        track,
        palette,
      );
      if (lineage !== null) {
        typeColorCounts.set(
          lineage.targetSwatch.name,
          (typeColorCounts.get(lineage.targetSwatch.name) ?? 0) + 1,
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
