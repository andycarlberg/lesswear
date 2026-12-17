import {
  COVERAGE_DAYS_BY_TIER,
  type FunctionalPoolId,
  type FunctionalScheduleDemand,
  GARMENT_POOLS_BY_TRACK,
  type GarmentPool,
} from "@/data/scheduleSizingTables";
import {
  CO_WEARABLE_ZONE_PAIRS,
  FOCAL_MULTIPLIER_BY_GARMENT_TYPE,
  GARMENT_ZONE_BY_TYPE,
} from "@/data/silhouetteCoachingTables";
import type {
  GarmentType,
  StarterRoutine,
  WardrobeItem,
  WardrobeTrack,
} from "@/types/wardrobe";

/** Returns whether two garment silhouettes can physically layer or co-wear in one outfit. */
export function areZonesCoWearable(
  typeA: GarmentType,
  typeB: GarmentType,
): boolean {
  if (typeA === typeB) {
    return false;
  }

  if (typeA === "suit" || typeB === "suit") {
    const other = typeA === "suit" ? typeB : typeA;
    const otherZone = GARMENT_ZONE_BY_TYPE[other];
    return (
      other === "coat" ||
      other === "trench-coat" ||
      otherZone === "base-top" ||
      otherZone === "footwear"
    );
  }

  if (
    (typeA === "overshirt" && typeB === "jacket") ||
    (typeA === "jacket" && typeB === "overshirt") ||
    (typeA === "hoodie" && typeB === "blazer") ||
    (typeA === "blazer" && typeB === "hoodie") ||
    (typeA === "sweatshirt" && typeB === "blazer") ||
    (typeA === "blazer" && typeB === "sweatshirt")
  ) {
    return false;
  }

  const zoneA = GARMENT_ZONE_BY_TYPE[typeA];
  const zoneB = GARMENT_ZONE_BY_TYPE[typeB];
  if (zoneA === "outer-shell" && zoneB === "outer-shell") {
    return false;
  }

  const key = zoneA < zoneB ? `${zoneA}|${zoneB}` : `${zoneB}|${zoneA}`;
  return CO_WEARABLE_ZONE_PAIRS.has(key);
}

/** Returns the outward focal-piece accent multiplier for a `(GarmentType, ordinal)` slot. */
export function getFocalMultiplier(type: GarmentType, ordinal: number): number {
  const multipliers = FOCAL_MULTIPLIER_BY_GARMENT_TYPE[type];
  if (multipliers === undefined || multipliers.length === 0) {
    return 0;
  }
  const clampedIndex = Math.max(0, Math.min(ordinal, multipliers.length - 1));
  return multipliers[clampedIndex] ?? 0;
}

/**
 * Returns active interchangeable garment pools for `(demand, routine, track)`
 * derived from `GARMENT_POOLS_BY_TRACK` with routine-aware priority orderings
 * and `mostly-warm` climate filters.
 */
export function getActiveCoachPools(
  demand: FunctionalScheduleDemand,
  routine: StarterRoutine,
  track: WardrobeTrack,
): readonly GarmentPool[] {
  const l = COVERAGE_DAYS_BY_TIER[routine.coverage.lounge];
  const e = COVERAGE_DAYS_BY_TIER[routine.coverage.everyday];
  const s = COVERAGE_DAYS_BY_TIER[routine.coverage["smart-casual"]];
  const b = COVERAGE_DAYS_BY_TIER[routine.coverage["business-casual"]];

  switch (track) {
    case "menswear": {
      const hasUtilityFloor =
        demand.fixedCounts["crewneck-tee"] >= 3 && e >= 2 && s >= 2 && l <= e;
      return GARMENT_POOLS_BY_TRACK.menswear.map((pool): GarmentPool => {
        if (pool.id === "knitwear") {
          return b >= 1
            ? pool
            : {
                id: pool.id,
                types: [
                  ...pool.types.filter((type) => type !== "quarter-zip"),
                  "quarter-zip",
                ],
              };
        }
        if (pool.id === "cold-casual-tops") {
          return hasUtilityFloor
            ? { id: pool.id, types: [...pool.types].reverse() }
            : pool;
        }
        return pool;
      });
    }
    case "womenswear":
      if (routine.climate !== "mostly-warm") {
        return GARMENT_POOLS_BY_TRACK.womenswear;
      }
      return GARMENT_POOLS_BY_TRACK.womenswear.map((pool): GarmentPool => {
        if (pool.id === "knitwear") {
          return {
            id: pool.id,
            types: pool.types.filter((type) => type === "cardigan"),
          };
        }
        if (pool.id === "lounge-bottoms") {
          return {
            id: pool.id,
            types: pool.types.filter((type) => type === "leggings"),
          };
        }
        return pool;
      });
    case "gender-neutral":
      return GARMENT_POOLS_BY_TRACK["gender-neutral"];
  }
}

function allocateCoachPool(
  counts: Record<GarmentType, number>,
  types: readonly GarmentType[],
  poolTotal: number,
  lockedItems?: readonly Pick<WardrobeItem, "garmentType">[],
): void {
  const safeTotal = Math.max(0, poolTotal);
  if (safeTotal === 0 || types.length === 0) {
    return;
  }

  if (!lockedItems || lockedItems.length === 0) {
    const base = Math.floor(safeTotal / types.length);
    const remainder = safeTotal % types.length;
    for (let index = 0; index < types.length; index += 1) {
      const type = types[index];
      if (type !== undefined) {
        counts[type] += base + (index < remainder ? 1 : 0);
      }
    }
    return;
  }

  const eligibleSet = new Set<GarmentType>(types);
  let lockedPoolCount = 0;
  for (const item of lockedItems) {
    if (eligibleSet.has(item.garmentType)) {
      counts[item.garmentType] += 1;
      lockedPoolCount += 1;
    }
  }

  const remainingDeficit = Math.max(0, safeTotal - lockedPoolCount);
  for (let step = 0; step < remainingDeficit; step += 1) {
    let chosenType = types[0];
    let minCount = Number.POSITIVE_INFINITY;
    for (const type of types) {
      const currentCount = counts[type];
      if (currentCount < minCount) {
        minCount = currentCount;
        chosenType = type;
      }
    }
    if (chosenType !== undefined) {
      counts[chosenType] += 1;
    }
  }
}

/**
 * Returns the interchangeable functional pool ID for `(garmentType, track)`,
 * or `null` when the silhouette is allocated as an independent role.
 */
export function getGarmentPoolId(
  garmentType: GarmentType,
  track: WardrobeTrack,
): FunctionalPoolId | null {
  const pools: readonly GarmentPool[] = GARMENT_POOLS_BY_TRACK[track];
  return pools.find((pool) => pool.types.includes(garmentType))?.id ?? null;
}

/**
 * Resolves palette-independent silhouette counts from functional schedule demand,
 * ordering interchangeable pool picks by track/routine coaching rules and respecting
 * any existing locked items in each active pool.
 */
export function selectCoachSilhouettes(
  demand: FunctionalScheduleDemand,
  routine: StarterRoutine,
  track: WardrobeTrack,
  lockedItems?: readonly Pick<WardrobeItem, "garmentType">[],
): Record<GarmentType, number> {
  const counts: Record<GarmentType, number> = { ...demand.fixedCounts };
  const activePools = getActiveCoachPools(demand, routine, track);

  for (const pool of activePools) {
    allocateCoachPool(
      counts,
      pool.types,
      demand.poolTotals[pool.id],
      lockedItems,
    );
  }

  return counts;
}
