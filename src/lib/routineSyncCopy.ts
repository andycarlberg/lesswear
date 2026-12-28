import type {
  RoutineSyncPlan,
  RoutineSyncPoolBreakdown,
  RoutineSyncSilhouetteBreakdown,
} from "@/lib/seeding";

/**
 * Neutral count-only delta parts for a sync-breakdown row (issue #21).
 * `surplusSuffix` distinguishes silhouette copy from the pool-scoped variant.
 */
export function formatSyncDeltaParts(
  toAddCount: number,
  toRemoveCount: number,
  protectedSurplusCount: number,
  surplusSuffix: string,
): readonly string[] {
  const parts: string[] = [];
  if (toAddCount > 0) {
    parts.push(`adds ${toAddCount}`);
  }
  if (toRemoveCount > 0) {
    parts.push(`removes ${toRemoveCount} unbought`);
  }
  if (protectedSurplusCount > 0) {
    const noun = protectedSurplusCount === 1 ? "piece" : "pieces";
    const verb = protectedSurplusCount === 1 ? "stays" : "stay";
    // "protected", not "Owned or Upgrade": a protected group can be an
    // unmatched Need sock group holding owned pairs or user-edited
    // targets/colors — no Owned status and no owned pairs at all.
    parts.push(
      `${protectedSurplusCount} extra protected ${noun} ${verb}${surplusSuffix}`,
    );
  }
  return parts;
}

export function formatSilhouetteDeltaCopy(
  entry: RoutineSyncSilhouetteBreakdown,
): string {
  return formatSyncDeltaParts(
    entry.toAddCount,
    entry.toRemoveCount,
    entry.protectedSurplusCount,
    "",
  ).join(" · ");
}

export function formatPoolDeltaCopy(pool: RoutineSyncPoolBreakdown): string {
  return [
    "interchangeable pool",
    `target ${pool.targetCount}`,
    ...formatSyncDeltaParts(
      pool.toAddCount,
      pool.toRemoveCount,
      pool.protectedSurplusCount,
      " in this pool",
    ),
  ].join(" · ");
}

export function formatSyncSummary(plan: RoutineSyncPlan): string {
  const parts: string[] = [];
  if (plan.toAdd.length > 0) {
    const noun = plan.toAdd.length === 1 ? "piece" : "pieces";
    parts.push(`Adds ${plan.toAdd.length} Need ${noun}`);
  }
  if (plan.toRemoveIds.length > 0) {
    const noun = plan.toRemoveIds.length === 1 ? "piece" : "pieces";
    parts.push(`Removes ${plan.toRemoveIds.length} unbought Need ${noun}`);
  }
  if (plan.sockTargetUpdates.length > 0) {
    // "groups", not "target groups": a correction may be season-only
    // (climate change re-weights crew seasons without moving the pair
    // target), so the wording covers both.
    const noun = plan.sockTargetUpdates.length === 1 ? "group" : "groups";
    parts.push(`Adjusts ${plan.sockTargetUpdates.length} sock ${noun}`);
  }
  return `${parts.join(" · ")}. Owned, Upgrade, edited, and manually added pieces stay untouched.`;
}

export function formatSyncStatus(
  plan: RoutineSyncPlan,
  canSyncRoutine: boolean,
  hasSyncChanges: boolean,
): string {
  if (!canSyncRoutine) {
    return "Select at least one active style below before syncing your roadmap.";
  }
  if (hasSyncChanges) {
    return formatSyncSummary(plan);
  }
  if (plan.protectedSurplusCount > 0) {
    const noun = plan.protectedSurplusCount === 1 ? "piece" : "pieces";
    const verb = plan.protectedSurplusCount === 1 ? "stays" : "stay";
    return `Nothing to change—${plan.protectedSurplusCount} extra protected ${noun} above this routine ${verb} untouched.`;
  }
  return "Your wardrobe already matches this routine.";
}
