import { ChevronDown } from "lucide-react";
import { useState } from "react";
import {
  formatPoolDeltaCopy,
  formatSilhouetteDeltaCopy,
} from "@/lib/routineSyncCopy";
import type { RoutineSyncPlan } from "@/lib/seeding";
import { cn } from "@/lib/utils";

/**
 * Sync-breakdown disclosure (#21): Profile's collapsed "See the exact pieces"
 * panel listing the pending routine-sync diff per silhouette and per
 * interchangeable pool. Renders only when the plan carries breakdown rows.
 */
export interface SyncBreakdownDisclosureProps {
  /** The parent's routine-sync plan — the Sync status row shares it. */
  readonly plan: RoutineSyncPlan;
  readonly canSyncRoutine: boolean;
  readonly hasSyncChanges: boolean;
  /** Keys the controlled panel DOM id: `${fieldIdPrefix}-sync-breakdown-panel`. */
  readonly fieldIdPrefix: string;
}

export function SyncBreakdownDisclosure({
  plan,
  canSyncRoutine,
  hasSyncChanges,
  fieldIdPrefix,
}: SyncBreakdownDisclosureProps) {
  const [syncBreakdownOpen, setSyncBreakdownOpen] = useState(false);
  // The disclosure renders silhouette/pool rows only — a target-only plan
  // keeps Sync enabled but shows no empty breakdown.
  const hasSyncBreakdown =
    canSyncRoutine &&
    (plan.silhouetteBreakdown.length > 0 ||
      plan.poolBreakdown.length > 0 ||
      (!hasSyncChanges && plan.protectedSurplusCount > 0));
  const syncBreakdownPanelId = `${fieldIdPrefix}-sync-breakdown-panel`;

  if (!hasSyncBreakdown) {
    return null;
  }

  return (
    <div className="mt-3 rounded-lg border border-hairline bg-canvas/60">
      <button
        type="button"
        aria-expanded={syncBreakdownOpen}
        aria-controls={syncBreakdownPanelId}
        onClick={() => setSyncBreakdownOpen((prev) => !prev)}
        className="flex min-h-11 w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-surface-muted/50 sm:px-4"
      >
        <span className="min-w-0 text-xs font-medium text-ink">
          See the exact pieces
        </span>
        <span className="inline-flex shrink-0 items-center gap-1.5 text-xs font-medium text-ink-muted">
          <span>{syncBreakdownOpen ? "Hide" : "Review"}</span>
          <ChevronDown
            className={cn(
              "h-4 w-4 transition-transform",
              syncBreakdownOpen && "rotate-180",
            )}
            aria-hidden="true"
          />
        </span>
      </button>

      {syncBreakdownOpen ? (
        <div
          id={syncBreakdownPanelId}
          className="border-t border-hairline px-3.5 py-3 sm:px-4"
        >
          <ul className="space-y-2">
            {plan.silhouetteBreakdown.map((entry) => (
              <li
                key={entry.garmentType}
                className="rounded-lg border border-hairline bg-surface px-3 py-2.5"
              >
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                  <span className="text-sm font-medium text-ink">
                    {entry.label}
                  </span>
                  <span className="text-xs text-ink-muted">
                    {formatSilhouetteDeltaCopy(entry)}
                  </span>
                </div>
              </li>
            ))}
            {plan.poolBreakdown.map((pool) => (
              <li
                key={pool.poolId}
                className="rounded-lg border border-hairline bg-surface px-3 py-2.5"
              >
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                  <span className="text-sm font-medium text-ink">
                    {pool.memberLabels.join(" · ")}
                  </span>
                  <span className="text-xs text-ink-muted">
                    {formatPoolDeltaCopy(pool)}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
