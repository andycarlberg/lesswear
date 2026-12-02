import { Check, Plus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { GarmentIllustration } from "@/components/GarmentIllustration";
import { cn } from "@/lib/utils";
import {
  type ColorPalette,
  GARMENT_CATEGORIES,
  GARMENT_TYPES,
  type GarmentType,
  type ItemStatus,
  SEASONS,
  type Season,
  type WardrobeItem,
} from "@/types/wardrobe";

export interface WardrobeViewProps {
  items: readonly WardrobeItem[];
  activePalette?: ColorPalette | undefined;
  onSelectItem: (item: WardrobeItem) => void;
  onAddItem: () => void;
  onSetStatus: (id: string, status: ItemStatus) => void;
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
  | { kind: "after-undo"; itemId: string };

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

const GARMENT_TYPE_ORDER: ReadonlyMap<GarmentType, number> = new Map(
  GARMENT_TYPES.map((type, index) => [type, index]),
);

function sortCategoryItems(
  categoryItems: readonly WardrobeItem[],
  paletteOrder: ReadonlyMap<string, number>,
): WardrobeItem[] {
  const colorFrequency = new Map<string, number>();
  for (const item of categoryItems) {
    const key = `${item.garmentType}\0${item.colorName}`;
    colorFrequency.set(key, (colorFrequency.get(key) ?? 0) + 1);
  }

  return [...categoryItems].sort((a, b) => {
    const typeDelta =
      (GARMENT_TYPE_ORDER.get(a.garmentType) ?? Number.MAX_SAFE_INTEGER) -
      (GARMENT_TYPE_ORDER.get(b.garmentType) ?? Number.MAX_SAFE_INTEGER);
    if (typeDelta !== 0) return typeDelta;

    const aFreq = colorFrequency.get(`${a.garmentType}\0${a.colorName}`) ?? 0;
    const bFreq = colorFrequency.get(`${b.garmentType}\0${b.colorName}`) ?? 0;
    if (bFreq !== aFreq) return bFreq - aFreq;

    const aPaletteIdx =
      paletteOrder.get(a.colorName) ?? Number.MAX_SAFE_INTEGER;
    const bPaletteIdx =
      paletteOrder.get(b.colorName) ?? Number.MAX_SAFE_INTEGER;
    if (aPaletteIdx !== bPaletteIdx) return aPaletteIdx - bPaletteIdx;

    const colorDelta = a.colorName.localeCompare(b.colorName);
    if (colorDelta !== 0) return colorDelta;

    const titleDelta = a.title.localeCompare(b.title);
    if (titleDelta !== 0) return titleDelta;

    return a.id.localeCompare(b.id);
  });
}

/** Filterable wardrobe grid grouped by category with owned progress tracking. */
export function WardrobeView({
  items,
  activePalette,
  onSelectItem,
  onAddItem,
  onSetStatus,
}: WardrobeViewProps) {
  const [seasonFilter, setSeasonFilter] = useState<SeasonFilter>("All");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("All");
  const [lastStatusChange, setLastStatusChange] =
    useState<StatusChangeRecord | null>(null);
  const [pendingFocus, setPendingFocus] = useState<PendingFocusTarget | null>(
    null,
  );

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
    } else {
      const restoredButton =
        statusButtonRefs.current.get(pendingFocus.itemId) ??
        activeStatusFilterRef.current;
      restoredButton?.focus();
    }

    setPendingFocus(null);
  }, [pendingFocus]);

  const ownedCount = items.filter((item) => item.status === "Owned").length;
  const upgradeCount = items.filter((item) => item.status === "Upgrade").length;
  const totalCount = items.length;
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

  const paletteOrder = new Map(
    activePalette?.swatches.map((swatch, index) => [swatch.name, index]) ?? [],
  );

  const groupedCategories = GARMENT_CATEGORIES.map((category) => ({
    category,
    items: sortCategoryItems(
      filteredItems.filter((item) => item.category === category),
      paletteOrder,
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
  }

  function handleStatusFilterChange(nextFilter: StatusFilter) {
    setStatusFilter(nextFilter);
    setLastStatusChange(null);
  }

  function handleCycleStatus(item: WardrobeItem) {
    const nextStatus = NEXT_STATUS[item.status];
    if (statusFilter !== "All" && nextStatus !== statusFilter) {
      setPendingFocus({ kind: "after-cycle", itemId: item.id });
    }
    onSetStatus(item.id, nextStatus);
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
    onSetStatus(itemId, previousStatus);
    setLastStatusChange(null);
  }

  return (
    <section className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
      <header className="space-y-4 border-b border-hairline pb-5">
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
            onClick={onAddItem}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-sm font-medium text-surface transition-colors hover:bg-ink"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Add</span>
          </button>
        </div>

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
        </div>
      </header>

      <p className="sr-only" role="status" aria-live="polite">
        {lastStatusChange
          ? `${lastStatusChange.itemTitle} marked as ${lastStatusChange.nextStatus}.`
          : ""}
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

      {groupedCategories.length === 0 ? (
        <div className="mt-10 rounded-xl border border-hairline bg-surface px-6 py-12 text-center">
          <p className="text-base font-medium text-ink">
            {items.length === 0
              ? "Your wardrobe is empty"
              : "No garments match these filters"}
          </p>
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
              onClick={onAddItem}
              className="min-h-11 rounded-lg bg-accent px-4 py-2 text-sm font-medium text-surface transition-colors hover:bg-ink"
            >
              Add garment
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-6 space-y-8">
          {groupedCategories.map(({ category, items: categoryItems }) => (
            <section key={category} aria-label={category} className="space-y-3">
              <div className="flex items-baseline justify-between border-b border-hairline pb-2">
                <h2 className="text-xs font-medium tracking-[0.14em] text-ink-muted uppercase">
                  {category}
                </h2>
                <span className="text-xs text-ink-muted">
                  {categoryItems.length}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                {categoryItems.map((item) => {
                  const nextStatus = NEXT_STATUS[item.status];
                  return (
                    <article
                      key={item.id}
                      className={cn(
                        "group flex flex-col overflow-hidden rounded-lg border transition-colors",
                        item.status === "Need"
                          ? "border-dashed border-ink/25 bg-canvas/70 hover:border-ink/45"
                          : "border-hairline bg-surface hover:border-ink/35",
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => onSelectItem(item)}
                        className={cn(
                          "flex w-full flex-1 flex-col items-center px-3 pt-5 pb-3.5 text-center transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent",
                          item.status === "Need"
                            ? "hover:bg-surface/60"
                            : "hover:bg-canvas/40",
                        )}
                      >
                        <div className="h-24 w-24 shrink-0">
                          <GarmentIllustration
                            garmentType={item.garmentType}
                            fillHex={item.colorHex}
                          />
                        </div>
                        <span className="mt-2.5 text-sm leading-snug font-medium text-ink">
                          {item.title}
                        </span>
                      </button>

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
                        title={`Status: ${item.status} (click to mark ${nextStatus})`}
                        className={cn(
                          "inline-flex min-h-11 w-full items-center justify-center gap-1.5 border-t px-3 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent",
                          item.status === "Need"
                            ? "border-dashed border-ink/20 bg-surface/60 text-ink-muted hover:bg-surface hover:text-ink"
                            : item.status === "Upgrade"
                              ? "border-hairline bg-surface-muted text-ink hover:bg-hairline/60"
                              : "border-hairline bg-surface text-ink-muted hover:bg-canvas hover:text-ink",
                        )}
                      >
                        {item.status === "Owned" ? (
                          <>
                            <Check
                              className="h-3.5 w-3.5 shrink-0"
                              aria-hidden="true"
                            />
                            <span>Owned</span>
                          </>
                        ) : (
                          <span>{item.status}</span>
                        )}
                      </button>
                    </article>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </section>
  );
}
