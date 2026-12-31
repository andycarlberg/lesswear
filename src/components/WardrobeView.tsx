import { Check, Plus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { GarmentIllustration } from "@/components/GarmentIllustration";
import { PairStepper } from "@/components/ui/pair-stepper";
import { summarizeSockPairs } from "@/lib/seeding";
import { clampSockOwned, sockStatusFromCounts } from "@/lib/sockContract";
import { cn } from "@/lib/utils";
import type { CuratedColorRanks } from "@/lib/wardrobeOrder";
import { sortWardrobeItemsByCapsulePriority } from "@/lib/wardrobeOrder";
import {
  GARMENT_CATEGORIES,
  type ItemStatus,
  SEASONS,
  type Season,
  SOCK_GARMENT_TYPES,
  type WardrobeItem,
} from "@/types/wardrobe";

const EMPTY_COLOR_RANKS: CuratedColorRanks = new Map();

export interface WardrobeViewProps {
  items: readonly WardrobeItem[];
  /**
   * Curated per-type color ranks for the active generation context; without
   * them the grid falls back to allocation-ordinal ordering.
   */
  colorRanks?: CuratedColorRanks | undefined;
  /**
   * Read-only preview mode (issue #220 PLP): renders the exact same canonical
   * category grid and season filter chips, and omits every live-only
   * mutating/tracking affordance — owned progress bar, status filter chips,
   * Add Item, status-cycle footers, sock steppers, Undo toast, and clickable
   * item-detail triggers. The live handlers become optional in this mode and
   * are never invoked; existing live callers pass them unchanged.
   */
  readOnly?: boolean | undefined;
  onSelectItem?: ((item: WardrobeItem) => void) | undefined;
  onAddItem?: (() => void) | undefined;
  onSetStatus?: ((id: string, status: ItemStatus) => void) | undefined;
  /**
   * Issue #109: pair-count stepper for sock group cards (never cycles
   * status). Optional because it is only exercised by sock cards; hosts
   * that can never show socks may omit it.
   */
  onAdjustSockOwned?: ((id: string, delta: number) => void) | undefined;
}

type SeasonFilter = "All" | Season;
type StatusFilter = "All" | ItemStatus;

interface StatusChangeRecord {
  itemId: string;
  itemTitle: string;
  previousStatus: ItemStatus;
  nextStatus: ItemStatus;
}

type PendingFocusTarget =
  | { kind: "after-cycle"; itemId: string }
  | { kind: "after-undo"; itemId: string }
  | { kind: "after-pair-change"; itemId: string };

const SEASON_FILTERS: readonly SeasonFilter[] = ["All", ...SEASONS];
const STATUS_FILTERS: readonly StatusFilter[] = [
  "All",
  "Need",
  "Upgrade",
  "Owned",
];

const NEXT_STATUS: Record<ItemStatus, ItemStatus> = {
  Need: "Owned",
  Owned: "Upgrade",
  Upgrade: "Need",
};

/** Filterable wardrobe grid grouped by category with owned progress tracking. */
export function WardrobeView({
  items,
  colorRanks,
  readOnly = false,
  onSelectItem,
  onAddItem,
  onSetStatus,
  onAdjustSockOwned,
}: WardrobeViewProps) {
  const [seasonFilter, setSeasonFilter] = useState<SeasonFilter>("All");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("All");
  const [lastStatusChange, setLastStatusChange] =
    useState<StatusChangeRecord | null>(null);
  const [pendingFocus, setPendingFocus] = useState<PendingFocusTarget | null>(
    null,
  );
  /** Issue #109: pair-count changes announce through the same live region. */
  const [pairCountAnnouncement, setPairCountAnnouncement] = useState<
    string | null
  >(null);

  const undoButtonRef = useRef<HTMLButtonElement | null>(null);
  const statusButtonRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const activeStatusFilterRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (pendingFocus === null) {
      return;
    }

    if (pendingFocus.kind === "after-cycle") {
      if (!statusButtonRefs.current.has(pendingFocus.itemId)) {
        const fallback = undoButtonRef.current ?? activeStatusFilterRef.current;
        fallback?.focus();
      }
    } else if (pendingFocus.kind === "after-pair-change") {
      // Pair-count changes never register a status footer, so a sock card
      // that left the active filter falls straight back to the filter
      // control — never the status-only Undo action.
      if (!statusButtonRefs.current.has(pendingFocus.itemId)) {
        activeStatusFilterRef.current?.focus();
      }
    } else {
      const restoredButton =
        statusButtonRefs.current.get(pendingFocus.itemId) ??
        activeStatusFilterRef.current;
      restoredButton?.focus();
    }

    setPendingFocus(null);
  }, [pendingFocus]);

  // Issue #109: the headline piece counters exclude sock groups — one
  // group is many pairs, so consumable pair counts never skew the wardrobe
  // total; sock pair progress lives in the Basics section header.
  const headlineItems = items.filter(
    (item) => !SOCK_GARMENT_TYPES.some((type) => type === item.garmentType),
  );
  const ownedCount = headlineItems.filter(
    (item) => item.status === "Owned",
  ).length;
  const upgradeCount = headlineItems.filter(
    (item) => item.status === "Upgrade",
  ).length;
  const totalCount = headlineItems.length;
  const progressPercent =
    totalCount === 0 ? 0 : Math.round((ownedCount / totalCount) * 100);

  const hasActiveFilters = seasonFilter !== "All" || statusFilter !== "All";

  const filteredItems = items.filter((item) => {
    const matchesSeason =
      seasonFilter === "All" || item.season === seasonFilter;
    const matchesStatus =
      statusFilter === "All" || item.status === statusFilter;
    return matchesSeason && matchesStatus;
  });

  // Issue #109: sock groups live in their own "Basics" section below
  // Accessories (leaving room for future grouped consumables), so the
  // Accessories count badge stays single-unit garments only.
  const basicsItems = sortWardrobeItemsByCapsulePriority(
    filteredItems.filter((item) =>
      SOCK_GARMENT_TYPES.some((type) => type === item.garmentType),
    ),
    colorRanks ?? EMPTY_COLOR_RANKS,
  );
  const basicsSummary = summarizeSockPairs(basicsItems);
  const groupedCategories = GARMENT_CATEGORIES.map((category) => ({
    category,
    items: sortWardrobeItemsByCapsulePriority(
      filteredItems.filter(
        (item) =>
          item.category === category &&
          !SOCK_GARMENT_TYPES.some((type) => type === item.garmentType),
      ),
      colorRanks ?? EMPTY_COLOR_RANKS,
    ),
  })).filter((group) => group.items.length > 0);

  const hiddenChangeUndo =
    lastStatusChange !== null &&
    statusFilter !== "All" &&
    lastStatusChange.nextStatus !== statusFilter &&
    items.some(
      (item) =>
        item.id === lastStatusChange.itemId &&
        item.status === lastStatusChange.nextStatus,
    )
      ? lastStatusChange
      : null;

  function clearFilters() {
    setSeasonFilter("All");
    setStatusFilter("All");
    setLastStatusChange(null);
    setPairCountAnnouncement(null);
  }

  function handleStatusFilterChange(nextFilter: StatusFilter) {
    setStatusFilter(nextFilter);
    setLastStatusChange(null);
    setPairCountAnnouncement(null);
  }

  function handleCycleStatus(item: WardrobeItem) {
    const nextStatus = NEXT_STATUS[item.status];
    if (statusFilter !== "All" && nextStatus !== statusFilter) {
      setPendingFocus({ kind: "after-cycle", itemId: item.id });
    }
    onSetStatus?.(item.id, nextStatus);
    // One message per announcement: a stale pair-count line would be
    // re-announced alongside the new status text.
    setPairCountAnnouncement(null);
    setLastStatusChange({
      itemId: item.id,
      itemTitle: item.title,
      previousStatus: item.status,
      nextStatus,
    });
  }

  function handleUndoStatusChange() {
    if (!hiddenChangeUndo) {
      return;
    }
    const { itemId, previousStatus } = hiddenChangeUndo;
    setPendingFocus({ kind: "after-undo", itemId });
    onSetStatus?.(itemId, previousStatus);
    setPairCountAnnouncement(null);
    setLastStatusChange(null);
  }

  /**
   * Issue #109: sock card stepper handler. Sock status derives from the pair
   * counts, so an adjustment can move the card out of the active Need/Owned
   * filter and unmount the focused stepper — detect that transition, hand
   * focus back to the active filter, and announce the resulting count.
   */
  function handleAdjustSockCount(item: WardrobeItem, delta: number) {
    const nextOwnedPairs =
      clampSockOwned(item.ownedCount ?? 0, delta, item.targetCount ?? 0) ??
      item.ownedCount ??
      0;
    const nextStatus = sockStatusFromCounts(
      nextOwnedPairs,
      item.targetCount ?? 0,
    );
    if (statusFilter !== "All" && nextStatus !== statusFilter) {
      setPendingFocus({ kind: "after-pair-change", itemId: item.id });
    }
    onAdjustSockOwned?.(item.id, delta);
    setPairCountAnnouncement(
      `${item.title}: ${nextOwnedPairs} of ${item.targetCount ?? 0} pairs owned.`,
    );
  }

  /**
   * One wardrobe card, shared by the category grids and the Basics section:
   * sock types render the pair stepper footer; every other silhouette keeps
   * the status-cycle footer. In readOnly mode the card renders the exact same
   * framing non-interactively — no detail trigger, footer, or stepper mounts.
   */
  function renderWardrobeCard(item: WardrobeItem) {
    const isSockItem = SOCK_GARMENT_TYPES.some(
      (type) => type === item.garmentType,
    );
    const articleClassName = cn(
      "group flex flex-col overflow-hidden rounded-lg border transition-colors",
      // readOnly (issue #220 preview): status is not shown, so the Need
      // dashed framing would read as a live status cue — always solid
      // neutral chrome.
      readOnly
        ? "border-hairline bg-surface"
        : item.status === "Need"
          ? "border-dashed border-ink/25 bg-canvas/70 hover:border-ink/45"
          : "border-hairline bg-surface hover:border-ink/35",
    );
    const cardBody = (
      <div className="flex w-full flex-1 flex-col items-center px-3 pt-5 pb-3.5 text-center">
        <div className="h-24 w-24 shrink-0" aria-hidden="true">
          <GarmentIllustration
            garmentType={item.garmentType}
            fillHex={item.colorHex}
          />
        </div>
        <span className="mt-2.5 text-sm leading-snug font-medium text-ink">
          {item.title}
        </span>
      </div>
    );
    if (readOnly) {
      return (
        <article key={item.id} className={articleClassName}>
          {cardBody}
        </article>
      );
    }
    const nextStatus = NEXT_STATUS[item.status];
    return (
      <article key={item.id} className={articleClassName}>
        <button
          type="button"
          onClick={() => onSelectItem?.(item)}
          className={cn(
            "flex w-full flex-1 flex-col items-center px-3 pt-5 pb-3.5 text-center transition-colors focus-visible:-outline-offset-2",
            item.status === "Need"
              ? "hover:bg-surface/60"
              : "hover:bg-canvas/40",
          )}
        >
          <div className="h-24 w-24 shrink-0" aria-hidden="true">
            <GarmentIllustration
              garmentType={item.garmentType}
              fillHex={item.colorHex}
            />
          </div>
          <span className="mt-2.5 text-sm leading-snug font-medium text-ink">
            {item.title}
          </span>
        </button>

        {isSockItem ? (
          <PairStepper
            variant="footer"
            label={item.title}
            ownedCount={item.ownedCount ?? 0}
            targetCount={item.targetCount ?? 0}
            onChange={(delta) => handleAdjustSockCount(item, delta)}
            wrapperClassName={cn(
              item.status === "Need"
                ? "border-dashed border-ink/20 bg-surface/60"
                : "border-hairline bg-surface",
            )}
          />
        ) : (
          <button
            ref={(node) => {
              if (node) {
                statusButtonRefs.current.set(item.id, node);
              } else {
                statusButtonRefs.current.delete(item.id);
              }
            }}
            type="button"
            onClick={() => handleCycleStatus(item)}
            aria-label={`Change ${item.title} status from ${item.status} to ${nextStatus}`}
            className={cn(
              "inline-flex min-h-11 w-full items-center justify-center gap-1.5 border-t px-3 text-xs font-medium transition-colors focus-visible:-outline-offset-2",
              item.status === "Need"
                ? "border-dashed border-ink/20 bg-surface/60 text-ink-muted hover:bg-surface hover:text-ink"
                : item.status === "Upgrade"
                  ? "border-hairline bg-surface-muted text-ink hover:bg-hairline/60"
                  : "border-hairline bg-surface text-ink-muted hover:bg-canvas hover:text-ink",
            )}
          >
            {item.status === "Owned" ? (
              <>
                <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Owned</span>
              </>
            ) : (
              <span>{item.status}</span>
            )}
          </button>
        )}
      </article>
    );
  }

  return (
    <section className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
      <header className="space-y-4 border-b border-hairline pb-5">
        {readOnly ? null : <h1 className="sr-only">Wardrobe</h1>}
        {readOnly ? null : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <p className="text-sm font-medium text-ink">
                  {ownedCount} of {totalCount} owned
                </p>
                {upgradeCount > 0 ? (
                  <p className="text-xs text-ink-muted">
                    {upgradeCount} to upgrade
                  </p>
                ) : null}
              </div>
              <div
                role="progressbar"
                aria-label="Owned wardrobe progress"
                aria-valuemin={0}
                aria-valuemax={totalCount}
                aria-valuenow={ownedCount}
                className="h-1.5 w-full max-w-md overflow-hidden rounded-full bg-hairline"
              >
                <div
                  className="h-full rounded-full bg-accent transition-[width] duration-200"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
            </div>

            <button
              type="button"
              onClick={() => onAddItem?.()}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-sm font-medium text-surface transition-colors hover:bg-ink"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Add</span>
            </button>
          </div>
        )}

        <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <fieldset className="flex flex-wrap items-center gap-1.5 border-0 p-0">
            <legend className="sr-only">Filter by season</legend>
            {SEASON_FILTERS.map((option) => {
              const isSelected = seasonFilter === option;
              return (
                <button
                  key={option}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => setSeasonFilter(option)}
                  className={cn(
                    "min-h-11 rounded-full border px-3.5 text-xs font-medium transition-colors",
                    isSelected
                      ? "border-accent bg-accent text-surface"
                      : "border-hairline bg-surface text-ink-muted hover:border-ink/30 hover:text-ink",
                  )}
                >
                  {option}
                </button>
              );
            })}
          </fieldset>

          {readOnly ? null : (
            <fieldset className="flex flex-wrap items-center gap-1.5 border-0 p-0">
              <legend className="sr-only">Filter by status</legend>
              {STATUS_FILTERS.map((option) => {
                const isSelected = statusFilter === option;
                return (
                  <button
                    key={option}
                    ref={isSelected ? activeStatusFilterRef : null}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => handleStatusFilterChange(option)}
                    className={cn(
                      "min-h-11 rounded-full border px-3.5 text-xs font-medium transition-colors",
                      isSelected
                        ? "border-accent bg-accent text-surface"
                        : "border-hairline bg-surface text-ink-muted hover:border-ink/30 hover:text-ink",
                    )}
                  >
                    {option}
                  </button>
                );
              })}
            </fieldset>
          )}
        </div>
      </header>

      {/* One message per announcement: only the most recent action speaks,
          so a stale status line is never re-announced beside a pair count. */}
      <p className="sr-only" role="status" aria-live="polite">
        {pairCountAnnouncement ??
          (lastStatusChange
            ? `${lastStatusChange.itemTitle} marked as ${lastStatusChange.nextStatus}.`
            : "")}
      </p>

      {hiddenChangeUndo !== null ? (
        <div className="mt-4 flex items-center justify-between gap-3 rounded-lg border border-hairline bg-surface px-3.5 py-2 text-xs text-ink-muted">
          <span>
            Marked {hiddenChangeUndo.itemTitle} as {hiddenChangeUndo.nextStatus}
          </span>
          <button
            ref={undoButtonRef}
            type="button"
            onClick={handleUndoStatusChange}
            className="min-h-11 shrink-0 rounded-md px-2.5 text-xs font-medium text-ink transition-colors hover:bg-surface-muted"
          >
            Undo
          </button>
        </div>
      ) : null}

      {groupedCategories.length === 0 && basicsItems.length === 0 ? (
        <div className="mt-10 rounded-xl border border-hairline bg-surface px-6 py-12 text-center">
          <p className="text-base font-medium text-ink">
            {readOnly
              ? items.length === 0
                ? "No pieces yet"
                : "No pieces match this season filter"
              : items.length === 0
                ? "Your wardrobe is empty"
                : "No garments match these filters"}
          </p>
          {readOnly ? (
            <p className="mt-1.5 text-sm text-ink-muted">
              {items.length === 0
                ? "Select at least one active style in settings to generate a capsule."
                : "Try a different season to see every seeded piece."}
            </p>
          ) : (
            <>
              <p className="mt-1.5 text-sm text-ink-muted">
                {items.length === 0
                  ? "Add your first piece to start building your capsule."
                  : "Try widening your season or status filters, or add a new garment."}
              </p>
              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                {hasActiveFilters ? (
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="min-h-11 rounded-lg border border-hairline bg-canvas px-4 py-2 text-sm font-medium text-ink transition-colors hover:border-ink/30"
                  >
                    Clear filters
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => onAddItem?.()}
                  className="min-h-11 rounded-lg bg-accent px-4 py-2 text-sm font-medium text-surface transition-colors hover:bg-ink"
                >
                  Add garment
                </button>
              </div>
            </>
          )}
        </div>
      ) : (
        <div className="mt-6 space-y-8">
          {groupedCategories.map(({ category, items: categoryItems }) => (
            <section key={category} aria-label={category} className="space-y-3">
              <div className="flex items-baseline justify-between border-b border-hairline pb-2">
                <h2 className="text-xs font-medium tracking-label text-ink-muted uppercase">
                  {category}
                </h2>
                <span className="text-xs text-ink-muted">
                  {categoryItems.length}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                {categoryItems.map((item) => renderWardrobeCard(item))}
              </div>
            </section>
          ))}

          {basicsItems.length > 0 ? (
            <section aria-label="Basics" className="space-y-3">
              <div className="flex items-baseline justify-between border-b border-hairline pb-2">
                <h2 className="text-xs font-medium tracking-label text-ink-muted uppercase">
                  Basics
                </h2>
                {/* Pair progress, not a piece count: one group is many
                    pairs, so the headline wardrobe total stays untouched. */}
                <span className="text-xs text-ink-muted">
                  {basicsSummary.ownedPairs} / {basicsSummary.targetPairs} pairs
                  · {basicsSummary.groupCount}{" "}
                  {basicsSummary.groupCount === 1 ? "group" : "groups"}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                {basicsItems.map((item) => renderWardrobeCard(item))}
              </div>
            </section>
          ) : null}
        </div>
      )}
    </section>
  );
}
