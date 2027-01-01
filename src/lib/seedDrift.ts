import { normalizeHex } from "@/lib/color";
import {
  buildStarterCapsule,
  computeStarterCounts,
  findGarmentMaterialSwatch,
  findReductionLineage,
  isSeededItemId,
  resolvePalette,
  resolveRecordedFallbackLineage,
  updateDefaultItemTitle,
} from "@/lib/seeding";
import {
  type ColorAppetite,
  type ColorSwatch,
  DEFAULT_WARDROBE_TRACK,
  type GarmentType,
  type ItemStatus,
  type PaletteId,
  type PaletteMoodTuning,
  type StarterRoutine,
  type WardrobeItem,
  type WardrobeTrack,
} from "@/types/wardrobe";

/**
 * Generation drift happens when a wardrobe was seeded before a palette or
 * slot recalibration: the drift colors are still in-palette, so an
 * off-palette check cannot see them. Drift is detected by COMPOSITION — per
 * garment type, the wardrobe's color multiset is compared against the
 * current starter-capsule generator's multiset — never by slot ordinal, so a
 * pure rotation (same colors, different slots) produces zero output.
 */
export interface SeedDriftItem {
  readonly id: string;
  readonly title: string;
  readonly garmentType: GarmentType;
  readonly colorName: string;
  readonly colorHex: string;
  readonly status: ItemStatus;
  /** Structural flag that may not exist yet on WardrobeItem. */
  readonly colorEdited?: boolean | undefined;
  /** Structural flag that may not exist yet on WardrobeItem (#228). */
  readonly colorFallbackFrom?: string | undefined;
}

export interface SeedDriftSuggestion {
  /** The row being updated or kept. */
  readonly item: SeedDriftItem;
  /** The absorber's current color name. */
  readonly fromName: string;
  /** The deficit target swatch. */
  readonly toSwatch: ColorSwatch;
  readonly nextTitle?: string | undefined;
  /**
   * True for Owned/Upgrade surplus-only rows: no recolor action is allowed,
   * the row only discloses the missing color.
   */
  readonly informational: boolean;
}

export interface SeedDriftPlan {
  readonly suggestions: readonly SeedDriftSuggestion[];
  /** Active palette swatches absent from EVERY wardrobe item. */
  readonly coverageGaps: readonly ColorSwatch[];
}

export interface PlanSeedDriftParams {
  readonly items: readonly SeedDriftItem[];
  readonly paletteId: PaletteId;
  readonly routine: StarterRoutine;
  readonly colorAppetite: ColorAppetite;
  readonly tuning?: PaletteMoodTuning | undefined;
  readonly track?: WardrobeTrack | undefined;
}

function bumpCount(map: Map<string, number>, hex: string): void {
  map.set(hex, (map.get(hex) ?? 0) + 1);
}

function groupByType<T extends { garmentType: GarmentType }>(
  items: readonly T[],
): { types: GarmentType[]; byType: Map<GarmentType, T[]> } {
  const byType = new Map<GarmentType, T[]>();
  const types: GarmentType[] = [];
  for (const item of items) {
    const group = byType.get(item.garmentType);
    if (group !== undefined) {
      group.push(item);
    } else {
      byType.set(item.garmentType, [item]);
      types.push(item.garmentType);
    }
  }
  return { types, byType };
}

/**
 * Plans recolor suggestions that bring a pre-recalibration wardrobe back in
 * line with the current starter-capsule generator. Pure and deterministic:
 * inputs are never mutated and the output order is stable.
 */
export function planSeedDrift(params: PlanSeedDriftParams): SeedDriftPlan {
  const track = params.track ?? DEFAULT_WARDROBE_TRACK;
  const target = buildStarterCapsule(
    params.paletteId,
    params.routine,
    params.colorAppetite,
    params.tuning,
    track,
  );
  const palette = resolvePalette(
    params.paletteId,
    params.colorAppetite,
    params.tuning,
    track,
  );
  const targetCounts = computeStarterCounts(params.routine, track);

  const swatchByHex = new Map(
    palette.swatches.map(
      (swatch) => [normalizeHex(swatch.hex), swatch] as const,
    ),
  );

  const targetGroups = groupByType(target);
  const targetTypes = targetGroups.types;
  const targetItemsByType = targetGroups.byType;

  const wardrobeGroups = groupByType(params.items);
  const wardrobeByType = wardrobeGroups.byType;

  // Baseline composition per garment type. Mirrors planRoutineSync's
  // trim accounting (Issue #207): user-added items are protected content
  // that rides ABOVE the routine target, so only the trailing seeded
  // `Need` items the trim would remove are excluded. Manual adds and
  // Owned/Upgrade pieces always count — they are real pieces that can
  // satisfy composition.
  const baselineByType = new Map<GarmentType, readonly SeedDriftItem[]>();
  for (const [garmentType, typeItems] of wardrobeByType) {
    const customCount = typeItems.filter(
      (item) => !isSeededItemId(item.id),
    ).length;
    const coreCount = typeItems.length - customCount;
    let excess = Math.max(0, coreCount - targetCounts[garmentType]);
    const excludedIds = new Set<string>();
    for (
      let index = typeItems.length - 1;
      index >= 0 && excess > 0;
      index -= 1
    ) {
      const candidate = typeItems[index];
      if (
        candidate !== undefined &&
        candidate.status === "Need" &&
        isSeededItemId(candidate.id)
      ) {
        excludedIds.add(candidate.id);
        excess -= 1;
      }
    }
    baselineByType.set(
      garmentType,
      typeItems.filter((item) => !excludedIds.has(item.id)),
    );
  }

  const genCountsByType = new Map<GarmentType, Map<string, number>>();
  for (const [garmentType, items] of targetItemsByType) {
    const counts = new Map<string, number>();
    for (const item of items) {
      bumpCount(counts, normalizeHex(item.colorHex));
    }
    genCountsByType.set(garmentType, counts);
  }

  const baselineCountsByType = new Map<GarmentType, Map<string, number>>();
  for (const [garmentType, items] of baselineByType) {
    const counts = new Map<string, number>();
    for (const item of items) {
      bumpCount(counts, normalizeHex(item.colorHex));
    }
    baselineCountsByType.set(garmentType, counts);
  }

  const deficitCountsByType = new Map<GarmentType, Map<string, number>>();
  const surplusCountsByType = new Map<GarmentType, Map<string, number>>();
  for (const garmentType of targetTypes) {
    const genCounts =
      genCountsByType.get(garmentType) ?? new Map<string, number>();
    const baselineCounts =
      baselineCountsByType.get(garmentType) ?? new Map<string, number>();
    const hexes = new Set<string>([
      ...genCounts.keys(),
      ...baselineCounts.keys(),
    ]);
    const deficits = new Map<string, number>();
    const surpluses = new Map<string, number>();
    for (const hex of hexes) {
      const delta = (genCounts.get(hex) ?? 0) - (baselineCounts.get(hex) ?? 0);
      if (delta > 0) {
        deficits.set(hex, delta);
      } else if (delta < 0) {
        surpluses.set(hex, -delta);
      }
    }
    if (deficits.size > 0) {
      deficitCountsByType.set(garmentType, deficits);
    }
    if (surpluses.size > 0) {
      surplusCountsByType.set(garmentType, surpluses);
    }
  }

  // Deterministic deficit order: accent-role swatches lead the plan (color
  // shortfalls surface before structural neutrals), then deficits in
  // garment-type target order — each (type, color) deficit at the target
  // position of its first unfilled slot. Within one deficit, rows follow
  // wardrobe order.
  interface DeficitEntry {
    garmentType: GarmentType;
    hex: string;
    rolePriority: number;
    firstIndex: number;
  }
  const recordedTypeHexes = new Set<string>();
  const deficitEntries: DeficitEntry[] = [];
  let targetIndex = 0;
  for (const targetItem of target) {
    const hex = normalizeHex(targetItem.colorHex);
    const typeHexKey = `${targetItem.garmentType}|${hex}`;
    if (
      (deficitCountsByType.get(targetItem.garmentType)?.get(hex) ?? 0) > 0 &&
      !recordedTypeHexes.has(typeHexKey)
    ) {
      recordedTypeHexes.add(typeHexKey);
      deficitEntries.push({
        garmentType: targetItem.garmentType,
        hex,
        rolePriority: swatchByHex.get(hex)?.role === "accent" ? 0 : 1,
        firstIndex: targetIndex,
      });
    }
    targetIndex += 1;
  }
  deficitEntries.sort(
    (a, b) => a.rolePriority - b.rolePriority || a.firstIndex - b.firstIndex,
  );

  const resolveDeficitSwatch = (
    hex: string,
    templateItem: WardrobeItem | undefined,
  ): ColorSwatch => {
    const paletteMatch = swatchByHex.get(hex);
    if (paletteMatch !== undefined) {
      return paletteMatch;
    }
    // Off-sequence deficit: describe it from the target item, preferring the
    // role the palette gives the same color name ("accent" only as the last
    // resort).
    if (templateItem !== undefined) {
      const materialSwatch = findGarmentMaterialSwatch(
        hex,
        templateItem.garmentType,
        palette,
      );
      if (materialSwatch !== undefined) {
        return materialSwatch;
      }
      const matchedRole = palette.swatches.find(
        (swatch) => swatch.name === templateItem.colorName,
      )?.role;
      return {
        name: templateItem.colorName,
        hex: templateItem.colorHex,
        role: matchedRole ?? "accent",
      };
    }
    const fallbackSwatch = palette.swatches[0];
    if (fallbackSwatch === undefined) {
      throw new Error(`Palette "${palette.id}" has no swatches.`);
    }
    return { ...fallbackSwatch };
  };

  const suggestions: SeedDriftSuggestion[] = [];
  const remainingSurplusByType = new Map<GarmentType, Map<string, number>>();
  for (const [garmentType, surpluses] of surplusCountsByType) {
    remainingSurplusByType.set(garmentType, new Map(surpluses));
  }

  // Consumed absorbers are tracked across the whole plan: each eligible Need
  // item may absorb at most one deficit, so a later deficit cannot re-pair
  // the same item even though each deficit restarts the baseline scan.
  const consumedAbsorberIds = new Set<string>();

  for (const deficitEntry of deficitEntries) {
    const deficitHex = deficitEntry.hex;
    const garmentType = deficitEntry.garmentType;
    const deficitCount =
      deficitCountsByType.get(garmentType)?.get(deficitHex) ?? 0;
    if (deficitCount <= 0) {
      continue;
    }
    const remainingSurplus = remainingSurplusByType.get(garmentType);
    const baseline = baselineByType.get(garmentType) ?? [];
    const templateItem = targetItemsByType
      .get(garmentType)
      ?.find((item) => normalizeHex(item.colorHex) === deficitHex);
    const toSwatch = resolveDeficitSwatch(deficitHex, templateItem);

    // Pair each deficit unit with the first eligible Need absorber holding
    // a still-unconsumed surplus color for this type (1:1 pairing). Drift
    // rows never name user-added items (Issue #207): only seeded pieces are
    // recolor candidates, so a manual add can satisfy composition but is
    // never rewritten behind the user's back.
    let remainingDeficit = deficitCount;
    for (const absorber of baseline) {
      if (remainingDeficit <= 0) {
        break;
      }
      if (
        !isSeededItemId(absorber.id) ||
        absorber.status !== "Need" ||
        absorber.colorEdited === true ||
        consumedAbsorberIds.has(absorber.id)
      ) {
        continue;
      }
      const absorberHex = normalizeHex(absorber.colorHex);
      const available = remainingSurplus?.get(absorberHex) ?? 0;
      if (available <= 0) {
        continue;
      }
      consumedAbsorberIds.add(absorber.id);
      remainingSurplus?.set(absorberHex, available - 1);
      remainingDeficit -= 1;
      const nextTitle = updateDefaultItemTitle(
        absorber.title,
        absorber.colorName,
        toSwatch.name,
        absorber.garmentType,
        track,
      );
      suggestions.push({
        item: absorber,
        fromName: absorber.colorName,
        toSwatch,
        ...(nextTitle !== undefined ? { nextTitle } : {}),
        informational: false,
      });
    }

    // Deficit units with no eligible absorber: when the surplus is held by
    // protected rows, emit one informational row per deficit color using
    // the first Owned/Upgrade surplus row as the representative. Kept rows
    // (colorEdited === true) are excluded as representatives so Keep can
    // dismiss the disclosure, but they stay in the baseline so their color
    // still contributes to composition. Need rows with colorEdited === true
    // are never suggested, never shown, and never counted as absorbers —
    // the user's explicit choice wins. Informational disclosures likewise
    // never name a user-added item (Issue #207): drift speaks only for the
    // engine's own pieces.
    if (remainingDeficit > 0) {
      const protectedRow = baseline.find(
        (item) =>
          isSeededItemId(item.id) &&
          (item.status === "Owned" || item.status === "Upgrade") &&
          item.colorEdited !== true &&
          (remainingSurplus?.get(normalizeHex(item.colorHex)) ?? 0) > 0,
      );
      if (protectedRow !== undefined) {
        suggestions.push({
          item: protectedRow,
          fromName: protectedRow.colorName,
          toSwatch,
          informational: true,
        });
      }
    }
  }

  // Coverage gaps: active palette swatches absent from every item of the
  // FULL items list — an owned or manually added piece represents its color
  // regardless of routine alignment.
  const presentHexes = new Set<string>();
  for (const item of params.items) {
    presentHexes.add(normalizeHex(item.colorHex));
    // Issue #228: recorded stand-in provenance covers its source palette
    // slot the same way niche reductions do (advisory display surface only —
    // suggestion planning below is unchanged and never consumes the key).
    const lineage =
      findReductionLineage(item.colorHex, item.garmentType, track, palette) ??
      (item.colorFallbackFrom !== undefined
        ? resolveRecordedFallbackLineage(
            item.colorFallbackFrom,
            item.colorHex,
            item.garmentType,
            track,
            palette,
          )
        : null);
    if (lineage !== null) {
      presentHexes.add(normalizeHex(lineage.sourceSwatch.hex));
    }
  }
  const coverageGaps = palette.swatches.filter(
    (swatch) => !presentHexes.has(normalizeHex(swatch.hex)),
  );

  return { suggestions, coverageGaps };
}
