import { Plus } from "lucide-react";
import { useState } from "react";
import { GarmentIllustration } from "@/components/GarmentIllustration";
import { cn } from "@/lib/utils";
import {
  GARMENT_CATEGORIES,
  type ItemStatus,
  SEASONS,
  type Season,
  type WardrobeItem,
} from "@/types/wardrobe";

export interface WardrobeViewProps {
  items: readonly WardrobeItem[];
  onSelectItem: (item: WardrobeItem) => void;
  onAddItem: () => void;
}

type SeasonFilter = "All" | Season;
type StatusFilter = "All" | ItemStatus;

const SEASON_FILTERS: readonly SeasonFilter[] = ["All", ...SEASONS];
const STATUS_FILTERS: readonly StatusFilter[] = [
  "All",
  "Need",
  "Upgrade",
  "Owned",
];

/** Filterable wardrobe grid grouped by category with owned progress tracking. */
export function WardrobeView({
  items,
  onSelectItem,
  onAddItem,
}: WardrobeViewProps) {
  const [seasonFilter, setSeasonFilter] = useState<SeasonFilter>("All");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("All");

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

  const groupedCategories = GARMENT_CATEGORIES.map((category) => ({
    category,
    items: filteredItems.filter((item) => item.category === category),
  })).filter((group) => group.items.length > 0);

  function clearFilters() {
    setSeasonFilter("All");
    setStatusFilter("All");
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
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => setStatusFilter(option)}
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
                {categoryItems.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelectItem(item)}
                    className={cn(
                      "group relative flex min-h-11 flex-col items-center rounded-lg border px-3 pt-5 pb-3 text-center transition-colors",
                      item.status === "Need"
                        ? "border-dashed border-ink/25 bg-canvas/70 hover:border-ink/45 hover:bg-surface/80"
                        : "border-hairline bg-surface hover:border-ink/35",
                    )}
                  >
                    {item.status === "Upgrade" ? (
                      <span className="absolute top-2 right-2 rounded-full border border-hairline bg-surface-muted px-2 py-0.5 text-[10px] leading-none font-medium text-ink">
                        Upgrade
                      </span>
                    ) : item.status === "Need" ? (
                      <span className="absolute top-2 right-2 rounded-full border border-hairline bg-surface px-2 py-0.5 text-[10px] leading-none font-medium text-ink-muted">
                        Need
                      </span>
                    ) : null}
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
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </section>
  );
}
