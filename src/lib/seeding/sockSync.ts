import { isUntouchedSockGroup } from "@/lib/sockContract";
import type {
  ColorPalette,
  GarmentType,
  SockGarmentType,
  StarterRoutine,
  WardrobeItem,
} from "@/types/wardrobe";
import {
  isSockGarmentType,
  mintSockItem,
  type PlannedSockGroup,
  planSockGroups,
  sockSeasonFor,
} from "./sockItems";

export interface SockTargetUpdate {
  readonly id: string;
  readonly targetCount: number;
  readonly season: WardrobeItem["season"];
}

export interface SockSyncPlan {
  readonly toAdd: readonly WardrobeItem[];
  readonly toRemoveIds: readonly string[];
  readonly sockTargetUpdates: readonly SockTargetUpdate[];
  readonly plannedTargetByType: ReadonlyMap<SockGarmentType, number>;
  readonly protectedSurplusCount: number;
  readonly protectedSurplusByType: ReadonlyMap<GarmentType, number>;
}

/**
 * Issue #109 follow-up: planSockReconciliation runs the sock sync outside
 * the fixed-count/pool engine — pair totals come from computeSockDemand
 * alone, split into per-color groups planned from the bottoms that will
 * exist AFTER this sync (surviving items plus this sync's clothing
 * additions — a sync that adds jeans reconciles the sock groups in the
 * same pass, so one sync lands the wardrobe the routine implies). Existing
 * groups match planned groups by (garmentType, colorName, normalized
 * colorHex) with protected (purchased/edited) groups preferred over
 * untouched duplicates: unmatched planned groups mint; untouched zero-owned
 * matches retarget; unmatched existing groups trim only when fully
 * untouched (colorEdited = user picked the color: never auto-trim).
 * Owned or targetEdited groups are never mutated or removed (the
 * corrections surface via plan.sockTargetUpdates).
 */
export function planSockReconciliation(params: {
  readonly currentItems: readonly WardrobeItem[];
  /** survivingItems + clothing toAdd, at the planSockGroups call point */
  readonly postSyncClothing: readonly WardrobeItem[];
  readonly palette: ColorPalette;
  readonly routine: StarterRoutine;
  readonly usedIds: Set<string>;
}): SockSyncPlan {
  const { currentItems, postSyncClothing, palette, routine, usedIds } = params;
  const toAdd: WardrobeItem[] = [];
  const toRemoveIds: string[] = [];
  let protectedSurplusCount = 0;
  const protectedSurplusByType = new Map<GarmentType, number>();
  const plannedSockGroups = planSockGroups({
    routine,
    items: postSyncClothing,
    palette,
  });
  const sockTargetUpdates: SockTargetUpdate[] = [];
  const plannedTargetByType = new Map<SockGarmentType, number>();
  for (const group of plannedSockGroups) {
    plannedTargetByType.set(
      group.garmentType,
      (plannedTargetByType.get(group.garmentType) ?? 0) + group.targetCount,
    );
  }
  const matchedSockIds = new Set<string>();
  /**
   * Matching per sock family: no-show/boot/crew colors are flexible
   * placeholders (the swatch exists for rendering), so they match by TYPE
   * alone — an Owned no-show group re-attaches even when the palette's
   * liner shade changed. Trouser-driven groups match on the actual SHADE
   * (normalized hex): a renamed group re-attaches through its color, while
   * a different-shade bottom correctly mints its own group instead of
   * silently keeping the old shade.
   */
  const matchesPlannedGroup = (item: WardrobeItem, group: PlannedSockGroup) => {
    if (item.garmentType !== group.garmentType) {
      return false;
    }
    if (
      item.garmentType === "no-show-socks" ||
      item.garmentType === "boot-socks" ||
      item.garmentType === "crew-socks"
    ) {
      return !matchedSockIds.has(item.id);
    }
    return (
      item.colorHex.trim().toUpperCase() ===
        group.colorHex.trim().toUpperCase() && !matchedSockIds.has(item.id)
    );
  };
  for (const group of plannedSockGroups) {
    // A protected (purchased or user-edited) group wins the match over an
    // untouched duplicate of the same color: matching the untouched one
    // first would retarget it and strand the protected group as surplus,
    // doubling the shopping recommendation for the same planned pairs.
    const match =
      currentItems.find(
        (item) =>
          matchesPlannedGroup(item, group) && !isUntouchedSockGroup(item),
      ) ?? currentItems.find((item) => matchesPlannedGroup(item, group));
    if (match === undefined) {
      toAdd.push(
        mintSockItem({
          garmentType: group.garmentType,
          targetCount: group.targetCount,
          colorName: group.colorName,
          colorHex: group.colorHex,
          paletteId: palette.id,
          routine,
          usedIds,
        }),
      );
      continue;
    }
    matchedSockIds.add(match.id);
    const plannedSeason = sockSeasonFor(group.garmentType, routine);
    if (
      // The retarget guard must match the trim guard exactly: a colorEdited
      // zero-owned group is user-controlled (never trimmed) and must also
      // never be retargeted or re-seasoned behind the user's back.
      isUntouchedSockGroup(match) &&
      (match.targetCount !== group.targetCount ||
        match.season !== plannedSeason)
    ) {
      // Untouched zero-owned groups reconcile to the plan's pair target AND
      // its routine-derived season (a climate change re-weights crew seasons
      // without changing demand), keeping user-controlled or purchased
      // groups untouched.
      sockTargetUpdates.push({
        id: match.id,
        targetCount: group.targetCount,
        season: plannedSeason,
      });
    }
  }
  for (const candidate of currentItems) {
    if (!isSockGarmentType(candidate.garmentType)) {
      continue;
    }
    if (matchedSockIds.has(candidate.id)) {
      continue;
    }
    if (isUntouchedSockGroup(candidate)) {
      toRemoveIds.push(candidate.id);
    } else {
      protectedSurplusCount += 1;
      protectedSurplusByType.set(
        candidate.garmentType,
        (protectedSurplusByType.get(candidate.garmentType) ?? 0) + 1,
      );
    }
  }
  return {
    toAdd,
    toRemoveIds,
    sockTargetUpdates,
    plannedTargetByType,
    protectedSurplusCount,
    protectedSurplusByType,
  };
}
