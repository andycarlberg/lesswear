import {
  CLIMATE_OPTION_BY_VALUE,
  DRESS_TIER_HINTS_BY_TRACK,
  DRESS_TIER_LABEL_BY_TIER,
  TIER_COVERAGE_OPTION_BY_VALUE,
} from "@/data/routineOptions";
import { toOptionList } from "@/lib/seeding";
import { cn } from "@/lib/utils";
import {
  CLIMATES,
  type Climate,
  DEFAULT_WARDROBE_TRACK,
  DRESS_TIERS,
  type DressTier,
  type StarterRoutine,
  TIER_COVERAGES,
  type TierCoverage,
  type WardrobeTrack,
} from "@/types/wardrobe";

const TIER_COVERAGE_OPTIONS = toOptionList(
  TIER_COVERAGES,
  TIER_COVERAGE_OPTION_BY_VALUE,
);
const CLIMATE_OPTIONS = toOptionList(CLIMATES, CLIMATE_OPTION_BY_VALUE);

export interface RoutineSelectorProps {
  value: StarterRoutine;
  onChange: (next: StarterRoutine) => void;
  headingLevel?: 2 | 3 | undefined;
  wardrobeTrack?: WardrobeTrack | undefined;
}

/** 5-tier days-to-cover + climate selector for starter sizing and routine syncing. */
export function RoutineSelector({
  value,
  onChange,
  headingLevel = 3,
  wardrobeTrack = DEFAULT_WARDROBE_TRACK,
}: RoutineSelectorProps) {
  const HeadingTag = headingLevel === 2 ? "h2" : "h3";
  const dressTierHints = DRESS_TIER_HINTS_BY_TRACK[wardrobeTrack];
  function handleCoverageChange(tier: DressTier, nextCoverage: TierCoverage) {
    onChange({
      ...value,
      coverage: {
        ...value.coverage,
        [tier]: nextCoverage,
      },
    });
  }

  function handleClimateChange(climate: Climate) {
    onChange({
      ...value,
      climate,
    });
  }

  return (
    <div className="space-y-6">
      <div className="space-y-4">
        <div>
          <HeadingTag className="text-xs font-medium tracking-label text-ink-muted uppercase">
            Days to cover per dress level
          </HeadingTag>
          <p className="mt-1 text-xs text-ink-muted">
            Pick your longest stretch between washes for each style—shared
            staples pool automatically across dress levels.
          </p>
        </div>

        <div className="space-y-4">
          {DRESS_TIERS.map((tier) => {
            const label = DRESS_TIER_LABEL_BY_TIER[tier];
            const hint = dressTierHints[tier];
            const currentCoverage = value.coverage[tier];
            return (
              <div
                key={tier}
                className="space-y-2 border-t border-hairline pt-3 first:border-t-0 first:pt-0"
              >
                <div className="flex flex-col gap-0.5">
                  <span className="text-sm font-medium text-ink">{label}</span>
                  <span className="text-xs text-ink-muted">{hint}</span>
                </div>

                <fieldset className="grid grid-cols-3 gap-2 border-0 p-0 sm:grid-cols-6">
                  <legend className="sr-only">{label} days to cover</legend>
                  {TIER_COVERAGE_OPTIONS.map((option) => {
                    const isSelected = currentCoverage === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        aria-pressed={isSelected}
                        aria-label={`${label}: ${option.label}`}
                        onClick={() => handleCoverageChange(tier, option.value)}
                        className={cn(
                          "flex min-h-11 items-center justify-center rounded-lg border px-2.5 py-2 text-center text-xs font-medium transition-colors",
                          isSelected
                            ? "border-ink bg-surface text-ink shadow-xs"
                            : "border-hairline bg-canvas text-ink-muted hover:border-ink/35 hover:bg-surface hover:text-ink",
                        )}
                      >
                        {option.label}
                      </button>
                    );
                  })}
                </fieldset>
              </div>
            );
          })}
        </div>
      </div>

      <fieldset className="space-y-2.5 border-0 border-t border-hairline p-0 pt-5">
        <legend className="text-xs font-medium tracking-label text-ink-muted uppercase">
          Climate
        </legend>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {CLIMATE_OPTIONS.map((option) => {
            const isSelected = value.climate === option.value;
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={isSelected}
                onClick={() => handleClimateChange(option.value)}
                className={cn(
                  "flex min-h-11 flex-col items-start justify-center gap-1 rounded-lg border px-3.5 py-2.5 text-left transition-colors",
                  isSelected
                    ? "border-ink bg-surface shadow-xs"
                    : "border-hairline bg-surface/65 hover:border-ink/35 hover:bg-surface",
                )}
              >
                <span className="text-sm font-medium text-ink">
                  {option.label}
                </span>{" "}
                <span className="text-xs leading-snug text-ink-muted">
                  {option.hint}
                </span>
              </button>
            );
          })}
        </div>
      </fieldset>
    </div>
  );
}
