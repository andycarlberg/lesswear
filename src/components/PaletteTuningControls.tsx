import { COLOR_APPETITE_OPTION_BY_VALUE } from "@/data/paletteRecommenderOptions";
import {
  PALETTE_HARMONY_OPTIONS,
  PALETTE_VIBRANCY_OPTIONS,
} from "@/lib/paletteTuning";
import { type SelectionOption, toOptionList } from "@/lib/seeding";
import { cn } from "@/lib/utils";
import {
  COLOR_APPETITES,
  type ColorAppetite,
  type PaletteHarmony,
  type PaletteVibrancy,
} from "@/types/wardrobe";

const COLOR_APPETITE_OPTIONS = toOptionList(
  COLOR_APPETITES,
  COLOR_APPETITE_OPTION_BY_VALUE,
);

export interface PaletteTuningControlsProps {
  colorAppetite: ColorAppetite;
  vibrancy: PaletteVibrancy;
  harmony: PaletteHarmony;
  onColorAppetiteChange?: ((colorAppetite: ColorAppetite) => void) | undefined;
  onVibrancyChange: (vibrancy: PaletteVibrancy) => void;
  onHarmonyChange: (harmony: PaletteHarmony) => void;
  hideAppetite?: boolean | undefined;
  surface?: "canvas" | "surface" | undefined;
  className?: string | undefined;
}

interface TuningFieldsetProps<T extends string> {
  legend: string;
  description?: string | undefined;
  options: readonly SelectionOption<T>[];
  selectedValue: T;
  surface: "canvas" | "surface";
  onSelect: (value: T) => void;
}

function TuningFieldset<T extends string>({
  legend,
  description,
  options,
  selectedValue,
  surface,
  onSelect,
}: TuningFieldsetProps<T>) {
  return (
    <fieldset className="space-y-2 border-0 border-t border-hairline p-0 pt-4 first:border-t-0 first:pt-0">
      <legend className="text-xs font-medium tracking-label text-ink-muted uppercase">
        {legend}
      </legend>
      {description ? (
        <p className="text-xs leading-snug text-ink-muted">{description}</p>
      ) : null}
      <div
        className={cn(
          "grid grid-cols-1 gap-2",
          options.length === 4 ? "sm:grid-cols-2" : "sm:grid-cols-3",
        )}
      >
        {options.map((option) => {
          const isSelected = selectedValue === option.value;
          const stateClasses =
            surface === "surface"
              ? isSelected
                ? "border-ink bg-surface shadow-xs"
                : "border-hairline bg-surface/65 hover:border-ink/35 hover:bg-surface"
              : isSelected
                ? "border-ink bg-surface-muted shadow-xs"
                : "border-hairline bg-canvas hover:bg-surface-muted/60";

          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={isSelected}
              onClick={() => onSelect(option.value)}
              className={cn(
                "flex min-h-11 flex-col items-start justify-center gap-1 rounded-lg border px-3.5 py-2.5 text-left transition-colors",
                stateClasses,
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
  );
}

/** Approachable button-group dials for how much color, color boldness, and how colors mix. */
export function PaletteTuningControls({
  colorAppetite,
  vibrancy,
  harmony,
  onColorAppetiteChange,
  onVibrancyChange,
  onHarmonyChange,
  hideAppetite = false,
  surface = "canvas",
  className,
}: PaletteTuningControlsProps) {
  return (
    <div className={cn("space-y-4", className)}>
      {!hideAppetite ? (
        <TuningFieldset
          legend="How much color"
          description="Decide how quiet or varied you want your everyday rotation to feel."
          options={COLOR_APPETITE_OPTIONS}
          selectedValue={colorAppetite}
          surface={surface}
          onSelect={(value) => onColorAppetiteChange?.(value)}
        />
      ) : null}

      <TuningFieldset
        legend="Color boldness"
        description="Choose whether your colors stay soft and low-key or include a bright standout piece."
        options={PALETTE_VIBRANCY_OPTIONS}
        selectedValue={vibrancy}
        surface={surface}
        onSelect={onVibrancyChange}
      />

      <TuningFieldset
        legend="How colors mix"
        description="Choose whether your closet stays minimal and matching or mixes in a contrasting color."
        options={PALETTE_HARMONY_OPTIONS}
        selectedValue={harmony}
        surface={surface}
        onSelect={onHarmonyChange}
      />
    </div>
  );
}
