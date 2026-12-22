import { ArrowRight, ChevronDown } from "lucide-react";
import { type RefObject, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import type { ItemColorUpdate } from "@/hooks/useWardrobeStore";
import { normalizeHex } from "@/lib/color";
import { planSeedDrift, type SeedDriftPlan } from "@/lib/seedDrift";
import { cn } from "@/lib/utils";
import type {
  ColorAppetite,
  ColorSwatch,
  ItemStatus,
  PaletteHarmony,
  PaletteId,
  PaletteVibrancy,
  StarterRoutine,
  WardrobeItem,
  WardrobeTrack,
} from "@/types/wardrobe";
import {
  DisclosureRow,
  OFF_PALETTE_STATUS_ORDER,
} from "./off-palette-disclosure";

/**
 * Seed-drift disclosure (#63/#110/#114): Profile's collapsed list of pieces
 * whose composition no longer matches the current starter-capsule generator,
 * with per-row Update/Keep affordances, the bulk suggested-colors dialog, and
 * the quiet coverage-gap paragraph for unrepresented palette swatches. Kept
 * pieces (colorEdited) leave the plan; informational rows stay Keep-only.
 */
const MAX_SEED_DRIFT_SWATCH_DOTS = 6;

function formatCoverageGapCopy(
  gaps: readonly ColorSwatch[],
): string | undefined {
  if (gaps.length === 0) {
    return undefined;
  }
  const names = gaps.map((swatch) => swatch.name);
  const last = names[names.length - 1];
  if (last === undefined) {
    return undefined;
  }
  if (names.length === 1) {
    return `${last} is in your palette but not your wardrobe.`;
  }
  return `${names.slice(0, -1).join(", ")} and ${last} are in your palette but not your wardrobe.`;
}

export interface SeedDriftDisclosureProps {
  readonly items: readonly WardrobeItem[];
  readonly paletteId: PaletteId;
  /** Palette display name for the intro copy. */
  readonly paletteName: string;
  readonly routine: StarterRoutine;
  readonly colorAppetite: ColorAppetite;
  readonly vibrancy: PaletteVibrancy;
  readonly harmony: PaletteHarmony;
  readonly track: WardrobeTrack;
  /**
   * App-computed plan (issue #160): consumed instead of the local memo when
   * present, so the full-capsule run happens once per state change in the
   * App shell. Isolated renders omit it and keep the local fallback.
   */
  readonly seedDriftPlan?: SeedDriftPlan | undefined;
  /** Keys the controlled panel DOM id: `${fieldIdPrefix}-seed-drift-panel`. */
  readonly fieldIdPrefix: string;
  /**
   * Parent-owned toggle button ref (#114 contract): the disclosure attaches
   * it so per-row restores can target the toggle while rows stay mounted.
   */
  readonly toggleRef: RefObject<HTMLButtonElement | null>;
  /** Fallback focus target once the plan unmounts the disclosure. */
  readonly headingRef: RefObject<HTMLHeadingElement | null>;
  readonly onSelectItem?:
    | ((item: WardrobeItem, triageQueueIds?: readonly string[]) => void)
    | undefined;
  readonly onRecolorItems?:
    | ((updates: readonly ItemColorUpdate[]) => void)
    | undefined;
  readonly onMarkColorEdited?: ((id: string) => void) | undefined;
}

export function SeedDriftDisclosure({
  items,
  paletteId,
  paletteName,
  routine,
  colorAppetite,
  vibrancy,
  harmony,
  track,
  seedDriftPlan,
  fieldIdPrefix,
  toggleRef,
  headingRef,
  onSelectItem,
  onRecolorItems,
  onMarkColorEdited,
}: SeedDriftDisclosureProps) {
  // Seed-drift focus restoration: the per-row handlers and the bulk-confirm
  // dialog each carry their own signal ref, and each is consumed only by its
  // own mechanism (the row-signature effect vs. the dialog's
  // onCloseAutoFocus) — they must never consume each other's signal (#114).
  const seedDriftRowResolvedRef = useRef(false);
  const seedDriftBulkConfirmedRef = useRef(false);
  const [seedDriftOpen, setSeedDriftOpen] = useState(false);
  const [seedDriftDialogOpen, setSeedDriftDialogOpen] = useState(false);
  const [seedDriftStatusFilter, setSeedDriftStatusFilter] = useState<
    "All" | ItemStatus
  >("All");

  // Issue #160: the App shell passes the plan it computes once per state
  // change; the local memo stays only as the isolated-render fallback.
  const effectiveSeedDriftPlan = useMemo(
    () =>
      seedDriftPlan ??
      planSeedDrift({
        items,
        paletteId,
        routine,
        colorAppetite,
        tuning: { vibrancy, harmony },
        track,
      }),
    [
      seedDriftPlan,
      items,
      paletteId,
      routine,
      colorAppetite,
      vibrancy,
      harmony,
      track,
    ],
  );
  const seedDriftSuggestions = [...effectiveSeedDriftPlan.suggestions].sort(
    (first, second) =>
      OFF_PALETTE_STATUS_ORDER.indexOf(first.item.status) -
      OFF_PALETTE_STATUS_ORDER.indexOf(second.item.status),
  );
  const seedDriftActionableRows = seedDriftSuggestions.filter(
    (row) => !row.informational,
  );
  const seedDriftActionableCount = seedDriftActionableRows.length;
  const seedDriftGapCopy = formatCoverageGapCopy(
    effectiveSeedDriftPlan.coverageGaps,
  );
  const seedDriftPanelId = `${fieldIdPrefix}-seed-drift-panel`;
  const seedDriftSwatches: string[] = [];
  const seenSeedDriftHexes = new Set<string>();
  // One protected piece can legitimately represent several deficit colors
  // informationally; the header and status breakdown count physical pieces,
  // not rows.
  const seedDriftStatusById = new Map<string, ItemStatus>();
  for (const row of seedDriftSuggestions) {
    seedDriftStatusById.set(row.item.id, row.item.status);
    const normalizedHex = normalizeHex(row.toSwatch.hex);
    if (!seenSeedDriftHexes.has(normalizedHex)) {
      seenSeedDriftHexes.add(normalizedHex);
      seedDriftSwatches.push(row.toSwatch.hex);
    }
  }
  const seedDriftStatusCounts: Record<ItemStatus, number> = {
    Need: 0,
    Owned: 0,
    Upgrade: 0,
  };
  for (const status of seedDriftStatusById.values()) {
    seedDriftStatusCounts[status] += 1;
  }
  const presentSeedDriftStatuses = OFF_PALETTE_STATUS_ORDER.filter(
    (status) => seedDriftStatusCounts[status] > 0,
  );
  const seedDriftBreakdown = presentSeedDriftStatuses
    .map((status) => `${seedDriftStatusCounts[status]} ${status}`)
    .join(" · ");
  const visibleSeedDriftSwatches = seedDriftSwatches.slice(
    0,
    MAX_SEED_DRIFT_SWATCH_DOTS,
  );
  const overflowSeedDriftSwatchCount = Math.max(
    0,
    seedDriftSwatches.length - MAX_SEED_DRIFT_SWATCH_DOTS,
  );
  const seedDriftCount = seedDriftStatusById.size;
  const hasSeedDriftDisclosure = seedDriftCount > 0;
  const hasSeedDriftGapsOnly =
    seedDriftCount === 0 && effectiveSeedDriftPlan.coverageGaps.length > 0;
  // Status pills (#110): the same filter contract as the off-palette panel.
  // Filtering drives the rendered rows and the triage queue only — header
  // counts and swatch dots always reflect the unfiltered plan.
  const effectiveSeedDriftStatusFilter =
    seedDriftStatusFilter !== "All" &&
    seedDriftStatusCounts[seedDriftStatusFilter] > 0
      ? seedDriftStatusFilter
      : "All";
  const filteredSeedDriftRows =
    effectiveSeedDriftStatusFilter === "All"
      ? seedDriftSuggestions
      : seedDriftSuggestions.filter(
          (row) => row.item.status === effectiveSeedDriftStatusFilter,
        );
  // A representative piece can serve several deficit colors, so the visible
  // triage queue is deduped while keeping display order.
  const filteredDriftRowIds = [
    ...new Set(filteredSeedDriftRows.map((row) => row.item.id)),
  ];
  // Seed-drift rows carry a reduced item shape (SeedDriftItem); the triage
  // call resolves the full wardrobe item by id so onSelectItem keeps its
  // WardrobeItem contract.
  const wardrobeItemById = new Map(
    items.map((item) => [item.id, item] as const),
  );
  // Three-variant intro copy (#110). The drift rows always carry Update/Keep
  // affordances (optional-invoked), so the full variant keys on the recolor
  // and Keep handlers being wired, the Select-only variant on a triage
  // handler without them.
  const seedDriftIntroCopy =
    onRecolorItems && onMarkColorEdited
      ? `The starter capsule for ${paletteName} was updated after some of these pieces were added. Select any piece to review it, or Update color to apply the suggestion. Keep a piece to leave it as-is. Kept pieces leave this list.`
      : onSelectItem
        ? `The starter capsule for ${paletteName} was updated after some of these pieces were added. Select any piece to review it.`
        : `The starter capsule for ${paletteName} was updated after some of these pieces were added.`;

  if (seedDriftDialogOpen && seedDriftActionableCount < 2) {
    setSeedDriftDialogOpen(false);
  }
  // Key focus restoration on the full row signature, not the row count: a
  // resolution can replace the representative piece without changing how many
  // rows render (Keep dismisses the first informational row and another
  // protected piece takes over). An empty signature means the plan emptied,
  // which also means the disclosure unmounted and its toggle ref is null, so
  // a single toggle-??-heading expression covers both branches. Per-row only:
  // bulk-confirm restores are handled by the dialog's own onCloseAutoFocus
  // with its dedicated ref, so this effect never fires while the dialog
  // remains open (#114).
  const seedDriftRowSignature = seedDriftSuggestions
    .map((row) => `${row.item.id}:${row.toSwatch.hex}`)
    .join("|");
  // biome-ignore lint/correctness/useExhaustiveDependencies: seedDriftRowSignature keys the effect to re-run on row changes; it is intentionally a signal, not a value read in the body (#114)
  useEffect(() => {
    if (!seedDriftRowResolvedRef.current) {
      return;
    }
    seedDriftRowResolvedRef.current = false;
    const target = toggleRef.current ?? headingRef.current;
    target?.focus();
  }, [seedDriftRowSignature]);

  return (
    <>
      {hasSeedDriftGapsOnly && seedDriftGapCopy !== undefined ? (
        <div className="mt-3 rounded-lg border border-hairline bg-canvas/60 px-3.5 py-3 sm:px-4">
          <p className="text-xs leading-relaxed text-ink-muted">
            {seedDriftGapCopy}
          </p>
        </div>
      ) : null}

      {hasSeedDriftDisclosure ? (
        <div className="mt-3 rounded-lg border border-hairline bg-canvas/60">
          <button
            ref={toggleRef}
            type="button"
            aria-expanded={seedDriftOpen}
            aria-controls={seedDriftPanelId}
            onClick={() => setSeedDriftOpen((prev) => !prev)}
            className="flex min-h-11 w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-surface-muted/50 sm:px-4"
          >
            <span className="min-w-0 space-y-1">
              <span className="block text-xs font-medium text-ink">
                {seedDriftCount}{" "}
                {seedDriftCount === 1
                  ? "piece matches an earlier capsule version"
                  : "pieces match an earlier capsule version"}
              </span>
              <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                <span
                  aria-hidden="true"
                  className="inline-flex items-center gap-1"
                >
                  {visibleSeedDriftSwatches.map((hex) => (
                    <span
                      key={hex}
                      className="h-3.5 w-3.5 rounded-full border border-ink/15"
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                  {overflowSeedDriftSwatchCount > 0 ? (
                    <span className="text-2xs font-medium text-ink-muted">
                      +{overflowSeedDriftSwatchCount}
                    </span>
                  ) : null}
                </span>
                <span className="text-xs text-ink-muted">
                  {seedDriftBreakdown}
                </span>
              </span>
            </span>
            <span className="inline-flex shrink-0 items-center gap-1.5 text-xs font-medium text-ink-muted">
              <span>{seedDriftOpen ? "Hide" : "Review"}</span>
              <ChevronDown
                className={cn(
                  "h-4 w-4 transition-transform",
                  seedDriftOpen && "rotate-180",
                )}
                aria-hidden="true"
              />
            </span>
          </button>

          {seedDriftOpen ? (
            <div
              id={seedDriftPanelId}
              className="border-t border-hairline px-3.5 py-3 sm:px-4"
            >
              <p className="text-xs leading-relaxed text-ink-muted">
                {seedDriftIntroCopy}
              </p>

              {presentSeedDriftStatuses.length > 1 ? (
                <fieldset className="mt-3 flex flex-wrap gap-1.5 border-0 p-0">
                  <legend className="sr-only">
                    Filter seed-drift pieces by status
                  </legend>
                  <button
                    type="button"
                    aria-pressed={effectiveSeedDriftStatusFilter === "All"}
                    onClick={() => setSeedDriftStatusFilter("All")}
                    className={cn(
                      "inline-flex min-h-11 items-center rounded-lg border px-3 text-xs font-medium transition-colors",
                      effectiveSeedDriftStatusFilter === "All"
                        ? "border-ink bg-surface-muted text-ink"
                        : "border-hairline bg-surface text-ink-muted hover:text-ink",
                    )}
                  >
                    All ({seedDriftCount})
                  </button>
                  {presentSeedDriftStatuses.map((status) => {
                    const isActive = effectiveSeedDriftStatusFilter === status;
                    return (
                      <button
                        key={status}
                        type="button"
                        aria-pressed={isActive}
                        onClick={() => setSeedDriftStatusFilter(status)}
                        className={cn(
                          "inline-flex min-h-11 items-center rounded-lg border px-3 text-xs font-medium transition-colors",
                          isActive
                            ? "border-ink bg-surface-muted text-ink"
                            : "border-hairline bg-surface text-ink-muted hover:text-ink",
                        )}
                      >
                        {status} ({seedDriftStatusCounts[status]})
                      </button>
                    );
                  })}
                </fieldset>
              ) : null}

              <ul
                // biome-ignore lint/a11y/noNoninteractiveTabindex: Scrollable region needs keyboard access per axe-core scrollable-region-focusable
                tabIndex={0}
                aria-label="Pieces matching an earlier capsule version"
                className="mt-3 grid max-h-96 grid-cols-1 gap-2 overflow-y-auto pr-0.5 rounded-lg focus:outline-none focus-visible:ring-1 focus-visible:ring-ink"
              >
                {filteredSeedDriftRows.map((row) => {
                  const colorUpdate = {
                    id: row.item.id,
                    colorName: row.toSwatch.name,
                    colorHex: row.toSwatch.hex,
                    ...(row.nextTitle !== undefined
                      ? { title: row.nextTitle }
                      : {}),
                  };
                  return (
                    <DisclosureRow
                      key={`${row.item.id}:${row.toSwatch.hex}`}
                      item={row.item}
                      selectable={onSelectItem !== undefined}
                      onSelect={
                        onSelectItem
                          ? () => {
                              const currentItem = wardrobeItemById.get(
                                row.item.id,
                              );
                              if (!currentItem) {
                                return;
                              }
                              onSelectItem(currentItem, filteredDriftRowIds);
                            }
                          : undefined
                      }
                      target={{
                        fromName: row.fromName,
                        fromHex: row.item.colorHex,
                        toSwatch: row.toSwatch,
                      }}
                      caption={
                        row.informational
                          ? `Kept as-is. The current version would seed ${row.toSwatch.name}.`
                          : undefined
                      }
                      update={
                        row.informational
                          ? undefined
                          : {
                              ariaLabel: `Update color: ${row.item.title} to ${row.toSwatch.name}`,
                              onTrigger: () => {
                                seedDriftRowResolvedRef.current = true;
                                onRecolorItems?.([colorUpdate]);
                              },
                            }
                      }
                      keep={{
                        ariaLabel: `Keep ${row.item.title} as-is`,
                        onTrigger: () => {
                          seedDriftRowResolvedRef.current = true;
                          onMarkColorEdited?.(row.item.id);
                        },
                      }}
                    />
                  );
                })}
              </ul>

              {seedDriftActionableCount > 1 ? (
                <div className="mt-3">
                  <AlertDialog
                    open={seedDriftDialogOpen && seedDriftActionableCount > 1}
                    onOpenChange={setSeedDriftDialogOpen}
                  >
                    <AlertDialogTrigger asChild>
                      <button
                        type="button"
                        className="inline-flex min-h-11 items-center justify-center rounded-lg border border-hairline bg-surface px-3.5 py-2 text-xs font-medium text-ink transition-colors hover:bg-surface-muted"
                      >
                        Update {seedDriftActionableCount} suggested colors
                      </button>
                    </AlertDialogTrigger>

                    <AlertDialogContent
                      className="sm:max-w-lg"
                      onCloseAutoFocus={(event) => {
                        if (!seedDriftBulkConfirmedRef.current) {
                          return;
                        }
                        seedDriftBulkConfirmedRef.current = false;
                        event.preventDefault();
                        // Issue #114 — same contract as the off-palette
                        // dialog; heading only when the disclosure
                        // unmounted with the plan.
                        const target = toggleRef.current ?? headingRef.current;
                        target?.focus();
                      }}
                    >
                      <AlertDialogHeader>
                        <AlertDialogTitle>
                          Update {seedDriftActionableCount} suggested colors?
                        </AlertDialogTitle>
                        <AlertDialogDescription>
                          Assigns each unbought piece its suggested palette
                          color. Default color-prefixed titles update to match,
                          while custom titles, Owned and Upgrade pieces, and
                          notes stay untouched.
                        </AlertDialogDescription>
                      </AlertDialogHeader>

                      <ul
                        // biome-ignore lint/a11y/noNoninteractiveTabindex: Scrollable region needs keyboard access per axe-core scrollable-region-focusable
                        tabIndex={0}
                        aria-label="Planned color updates"
                        className="mt-3 max-h-64 space-y-2 overflow-y-auto rounded-lg border border-hairline bg-canvas/60 p-2.5 focus:outline-none focus-visible:ring-1 focus-visible:ring-ink"
                      >
                        {seedDriftActionableRows.map((row) => (
                          <li
                            key={row.item.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-hairline bg-surface px-3 py-2 text-xs"
                          >
                            <span className="min-w-0 truncate font-medium text-ink">
                              {row.item.title}
                            </span>
                            <span className="flex shrink-0 items-center gap-1.5 text-ink-muted">
                              <span className="inline-flex items-center gap-1.5">
                                <span
                                  aria-hidden="true"
                                  className="h-3.5 w-3.5 shrink-0 rounded-full border border-ink/15"
                                  style={{
                                    backgroundColor: row.item.colorHex,
                                  }}
                                />
                                <span>{row.fromName}</span>
                              </span>
                              <ArrowRight
                                className="h-3.5 w-3.5 shrink-0 text-ink-muted"
                                aria-hidden="true"
                              />
                              <span className="sr-only">to</span>
                              <span className="inline-flex items-center gap-1.5 font-medium text-ink">
                                <span
                                  aria-hidden="true"
                                  className="h-3.5 w-3.5 shrink-0 rounded-full border border-ink/15"
                                  style={{
                                    backgroundColor: row.toSwatch.hex,
                                  }}
                                />
                                <span>{row.toSwatch.name}</span>
                              </span>
                            </span>
                          </li>
                        ))}
                      </ul>

                      <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction
                          onClick={() => {
                            seedDriftBulkConfirmedRef.current = true;
                            onRecolorItems?.(
                              seedDriftActionableRows.map(
                                ({ item, toSwatch, nextTitle }) => ({
                                  id: item.id,
                                  colorName: toSwatch.name,
                                  colorHex: toSwatch.hex,
                                  ...(nextTitle !== undefined
                                    ? { title: nextTitle }
                                    : {}),
                                }),
                              ),
                            );
                          }}
                        >
                          Update suggested colors
                        </AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                </div>
              ) : null}

              {seedDriftGapCopy !== undefined ? (
                <p className="mt-3 text-xs leading-relaxed text-ink-muted">
                  {seedDriftGapCopy}
                </p>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
