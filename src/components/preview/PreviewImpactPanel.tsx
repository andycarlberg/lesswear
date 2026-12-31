import { ArrowRight } from "lucide-react";
import type { ClosetImpactPlan } from "@/lib/profilePreview";

export interface PreviewImpactPanelProps {
  readonly plan: ClosetImpactPlan;
  /**
   * Whether the previewed routine keeps any active coverage tier (issue
   * #220). Profile disables routine sync for all-`Never` routines, so the
   * panel must not present the sync counts as an available next step.
   */
  readonly routineSyncAvailable: boolean;
}

interface ColorShiftRowProps {
  readonly title: string;
  readonly fromName: string;
  readonly fromHex: string;
  readonly toName: string;
  readonly toHex: string;
}

/** From-to disclosure row: hex stays style-only, never user-facing text. */
function ColorShiftRow({
  title,
  fromName,
  fromHex,
  toName,
  toHex,
}: ColorShiftRowProps) {
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
      <span className="font-medium text-ink">{title}</span>
      <span className="inline-flex items-center gap-1.5 text-ink-muted">
        <span
          aria-hidden="true"
          className="h-3 w-3 shrink-0 rounded-full border border-ink/15"
          style={{ backgroundColor: fromHex }}
        />
        <span>{fromName}</span>
      </span>
      <ArrowRight
        className="h-3.5 w-3.5 shrink-0 text-ink-muted"
        aria-hidden="true"
      />
      <span className="sr-only">to</span>
      <span className="inline-flex items-center gap-1.5 font-medium text-ink">
        <span
          aria-hidden="true"
          className="h-3 w-3 shrink-0 rounded-full border border-ink/15"
          style={{ backgroundColor: toHex }}
        />
        <span>{toName}</span>
      </span>
    </div>
  );
}

function SectionLabel({ text }: { readonly text: string }) {
  return (
    <span className="block text-2xs font-medium tracking-label text-ink-muted uppercase">
      {text}
    </span>
  );
}

/**
 * Informational closet-impact preview (issue #220): counts and suggestion
 * lists over the impact plan, framed as what Profile's review actions will
 * offer AFTER applying. Deliberately button-free — a parallel editable
 * state here would fork the explicit-acknowledgment remediation contract
 * (#20/#21/#63/#114).
 */
export function PreviewImpactPanel({
  plan,
  routineSyncAvailable,
}: PreviewImpactPanelProps) {
  const { offPaletteItems, needRecolorPlan, seedDriftPlan, routineSyncPlan } =
    plan;
  const syncAddCount = routineSyncPlan.toAdd.length;
  const syncRemoveCount = routineSyncPlan.toRemoveIds.length;
  const sockTargetCount = routineSyncPlan.sockTargetUpdates.length;
  const hasSyncUpdates = syncAddCount + syncRemoveCount + sockTargetCount > 0;
  const hasAnyList =
    offPaletteItems.length > 0 ||
    needRecolorPlan.length > 0 ||
    seedDriftPlan.suggestions.length > 0 ||
    hasSyncUpdates;

  return (
    <div className="space-y-4">
      <p className="text-xs leading-relaxed text-ink-muted">
        Applying changes your profile only — every piece you own stays exactly
        as it is. Afterward, the review sections in Profile can walk through
        these suggested updates with you; nothing here changes automatically.
      </p>

      <p className="rounded-lg border border-hairline bg-surface px-3.5 py-2.5 text-xs font-medium text-ink">
        Staying as-is: {plan.preserved.ownedCount} owned ·{" "}
        {plan.preserved.upgradeCount} to upgrade · {plan.preserved.keptCount}{" "}
        kept by you. Unbought pieces can still be trimmed by the routine slot
        updates below.
      </p>

      {offPaletteItems.length > 0 ? (
        <section className="space-y-2">
          <SectionLabel text="Pieces outside the palette" />
          <ul className="space-y-1.5">
            {offPaletteItems.map((item) => (
              <li
                key={item.id}
                className="flex flex-wrap items-center gap-x-2 gap-y-0.5 rounded-lg border border-hairline bg-surface px-3 py-2 text-xs"
              >
                <span className="font-medium text-ink">{item.title}</span>
                <span className="inline-flex items-center gap-1.5 text-ink-muted">
                  <span
                    aria-hidden="true"
                    className="h-3 w-3 shrink-0 rounded-full border border-ink/15"
                    style={{ backgroundColor: item.colorHex }}
                  />
                  <span>{item.colorName}</span>
                </span>
                <span className="text-ink-muted">{item.status}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {needRecolorPlan.length > 0 ? (
        <section className="space-y-2">
          <SectionLabel text="Suggested colors for unbought pieces" />
          <ul className="space-y-1.5">
            {needRecolorPlan.map((change) => (
              <li
                key={change.item.id}
                className="rounded-lg border border-hairline bg-surface px-3 py-2 text-xs"
              >
                <ColorShiftRow
                  title={change.item.title}
                  fromName={change.item.colorName}
                  fromHex={change.item.colorHex}
                  toName={change.targetSwatch.name}
                  toHex={change.targetSwatch.hex}
                />
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {seedDriftPlan.suggestions.length > 0 ? (
        <section className="space-y-2">
          <SectionLabel text="Suggested color refresh" />
          <ul className="space-y-1.5">
            {seedDriftPlan.suggestions.map((suggestion) => (
              <li
                key={`${suggestion.item.id}:${suggestion.toSwatch.hex}`}
                className="rounded-lg border border-hairline bg-surface px-3 py-2 text-xs"
              >
                <ColorShiftRow
                  title={suggestion.item.title}
                  fromName={suggestion.fromName}
                  fromHex={suggestion.item.colorHex}
                  toName={suggestion.toSwatch.name}
                  toHex={suggestion.toSwatch.hex}
                />
                {suggestion.informational ? (
                  <p className="mt-1 text-2xs leading-relaxed text-ink-muted">
                    No change — kept as-is. The current capsule would seed{" "}
                    {suggestion.toSwatch.name}.
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {hasSyncUpdates ? (
        <section className="space-y-2">
          <SectionLabel text="Routine slot updates" />
          {routineSyncAvailable ? (
            <p className="rounded-lg border border-hairline bg-surface px-3.5 py-2.5 text-xs leading-relaxed text-ink-muted">
              Syncing this routine afterward: {syncAddCount} to add ·{" "}
              {syncRemoveCount} unbought pieces to remove · {sockTargetCount}{" "}
              sock-pair targets to update
            </p>
          ) : (
            <p className="rounded-lg border border-hairline bg-surface px-3.5 py-2.5 text-xs leading-relaxed text-ink-muted">
              Routine syncing is unavailable — every tier in this routine is set
              to Never, so Profile has no routine sync to run. Applying the
              profile change stays available; sync these slot updates later from
              an active routine.
            </p>
          )}
        </section>
      ) : null}

      {!hasAnyList ? (
        <p className="text-xs leading-relaxed text-ink-muted">
          No suggested updates came back from the color and routine reviews.
          Pieces you marked &quot;Keep as-is&quot; stay out of these
          suggestions, so an empty list here is not an exact-match check —
          Profile&apos;s review sections show the full picture after you apply.
        </p>
      ) : null}
    </div>
  );
}
