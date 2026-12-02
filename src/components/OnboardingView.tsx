import { ArrowLeft } from "lucide-react";
import { useState } from "react";
import { GarmentIllustration } from "@/components/GarmentIllustration";
import { RoutineSelector } from "@/components/RoutineSelector";
import { getPalette, PALETTES } from "@/data/palettes";
import {
  DEFAULT_STARTER_ROUTINE,
  hasActiveRoutineTier,
  summarizeStarterCapsule,
} from "@/lib/scheduleSizing";
import { cn } from "@/lib/utils";
import {
  type ColorPalette,
  type ColorSwatch,
  GARMENT_CATEGORIES,
  GARMENT_LABEL_BY_TYPE,
  type GarmentType,
  type PaletteId,
  type StarterRoutine,
} from "@/types/wardrobe";

export interface OnboardingViewProps {
  initialPaletteId: PaletteId;
  initialRoutine?: StarterRoutine | undefined;
  onLoadStarterCapsule: (paletteId: PaletteId, routine: StarterRoutine) => void;
  onStartEmpty: (paletteId: PaletteId, routine?: StarterRoutine) => void;
}

type OnboardingStep = "palette" | "routine";

interface PreviewSample {
  garmentType: GarmentType;
  swatch: ColorSwatch;
}

const FALLBACK_SWATCH: ColorSwatch = {
  name: "Navy",
  hex: "#1E2A3A",
  role: "anchor",
};

function pickSwatch(
  pool: readonly ColorSwatch[],
  index: number,
  fallback: ColorSwatch,
): ColorSwatch {
  return pool[index] ?? pool[0] ?? fallback;
}

function getPalettePreviewSamples(
  palette: ColorPalette,
): readonly PreviewSample[] {
  const firstSwatch = palette.swatches[0] ?? FALLBACK_SWATCH;
  const anchors = palette.swatches.filter((swatch) => swatch.role === "anchor");
  const tops = palette.swatches.filter((swatch) => swatch.role === "top");

  return [
    {
      garmentType: "ocbd",
      swatch: pickSwatch(tops, 0, firstSwatch),
    },
    {
      garmentType: "chinos",
      swatch: pickSwatch(anchors, 2, firstSwatch),
    },
    {
      garmentType: "jacket",
      swatch: pickSwatch(anchors, 0, firstSwatch),
    },
    {
      garmentType: "sneakers",
      swatch: pickSwatch(tops, 1, firstSwatch),
    },
  ];
}

/** Two-step editorial welcome flow: color palette direction, then schedule & climate sizing. */
export function OnboardingView({
  initialPaletteId,
  initialRoutine,
  onLoadStarterCapsule,
  onStartEmpty,
}: OnboardingViewProps) {
  const [step, setStep] = useState<OnboardingStep>("palette");
  const [selectedPaletteId, setSelectedPaletteId] =
    useState<PaletteId>(initialPaletteId);
  const [routine, setRoutine] = useState<StarterRoutine>(
    initialRoutine ?? DEFAULT_STARTER_ROUTINE,
  );

  const selectedPalette = getPalette(selectedPaletteId);
  const previewSamples = getPalettePreviewSamples(selectedPalette);
  const summary = summarizeStarterCapsule(routine);
  const canLoadCapsule = hasActiveRoutineTier(routine);

  if (step === "routine") {
    return (
      <main className="mx-auto flex min-h-dvh max-w-4xl flex-col justify-center px-4 py-10 sm:px-6 sm:py-14">
        <div className="space-y-8">
          <header className="space-y-3 border-t border-hairline pt-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-medium tracking-[0.16em] text-ink-muted uppercase">
                Lesswear · Step 2 of 2 · Your routine
              </p>
              <button
                type="button"
                onClick={() => setStep("palette")}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-ink-muted transition-colors hover:bg-surface hover:text-ink"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Back</span>
              </button>
            </div>
            <h1 className="text-2xl font-medium tracking-tight text-ink sm:text-3xl">
              Size your starting rotation
            </h1>
            <p className="max-w-xl text-sm leading-relaxed text-ink-muted sm:text-base">
              Set how many days of each dress level you need to cover between
              washes in {selectedPalette.name}. Every seeded item starts at Need
              and can be adjusted anytime.
            </p>
          </header>

          <section
            aria-label="Routine and climate"
            className="rounded-xl border border-hairline bg-surface p-4 sm:p-6"
          >
            <RoutineSelector value={routine} onChange={setRoutine} />
          </section>

          <section
            aria-label="Starting roadmap summary"
            className="rounded-xl border border-hairline bg-surface/65 p-4 sm:p-5"
          >
            <div role="status" aria-live="polite" aria-atomic="true">
              {canLoadCapsule ? (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="text-sm font-medium text-ink">
                      {summary.total} starting pieces
                    </span>
                    <span className="text-xs text-ink-muted">
                      Palette: {selectedPalette.name}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-muted">
                    {GARMENT_CATEGORIES.map((category) => (
                      <span key={category}>
                        {category}:{" "}
                        <strong className="font-medium text-ink">
                          {summary.byCategory[category]}
                        </strong>
                      </span>
                    ))}
                  </div>
                </div>
              ) : (
                <p className="text-sm text-ink-muted">
                  Select at least one style above to generate a starter roadmap,
                  or start empty.
                </p>
              )}
            </div>
          </section>

          <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:items-center">
            <button
              type="button"
              disabled={!canLoadCapsule}
              onClick={() => onLoadStarterCapsule(selectedPaletteId, routine)}
              className="min-h-11 rounded-lg bg-accent px-5 py-2.5 text-sm font-medium text-surface transition-colors hover:bg-ink disabled:cursor-not-allowed disabled:opacity-45"
            >
              Load Starter Capsule
            </button>
            <button
              type="button"
              onClick={() => onStartEmpty(selectedPaletteId, routine)}
              className="min-h-11 rounded-lg border border-hairline bg-surface px-5 py-2.5 text-sm font-medium text-ink transition-colors hover:border-ink/35"
            >
              Start Empty
            </button>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-4xl flex-col justify-center px-4 py-10 sm:px-6 sm:py-14">
      <div className="space-y-8">
        <header className="space-y-3 border-t border-hairline pt-6">
          <p className="text-xs font-medium tracking-[0.16em] text-ink-muted uppercase">
            Lesswear · Step 1 of 2 · Color direction
          </p>
          <h1 className="text-2xl font-medium tracking-tight text-ink sm:text-3xl">
            Build a deliberate wardrobe
          </h1>
          <p className="max-w-xl text-sm leading-relaxed text-ink-muted sm:text-base">
            Map what you already own, spot what is missing, and replace pieces
            with intention. Choose a color direction to begin—every capsule
            adapts to your own routine and climate.
          </p>
        </header>

        <section aria-label="Color palette" className="space-y-3">
          <div className="flex items-baseline justify-between">
            <h2 className="text-xs font-medium tracking-[0.14em] text-ink-muted uppercase">
              Choose a palette
            </h2>
            <span className="text-xs text-ink-muted">
              {selectedPalette.name}
            </span>
          </div>

          <fieldset className="grid gap-3 border-0 p-0 sm:grid-cols-2">
            <legend className="sr-only">Color palette</legend>
            {PALETTES.map((palette) => {
              const isSelected = palette.id === selectedPaletteId;
              return (
                <button
                  key={palette.id}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => setSelectedPaletteId(palette.id)}
                  className={cn(
                    "flex min-h-11 flex-col items-start gap-3 rounded-xl border p-4 text-left transition-colors",
                    isSelected
                      ? "border-ink bg-surface shadow-xs"
                      : "border-hairline bg-surface/65 hover:border-ink/35 hover:bg-surface",
                  )}
                >
                  <div className="flex w-full items-baseline justify-between gap-2">
                    <span className="text-sm font-medium text-ink">
                      {palette.name}
                    </span>
                    <span className="text-xs text-ink-muted">
                      {palette.subtitle}
                    </span>
                  </div>

                  <div
                    className="flex h-6 w-full overflow-hidden rounded-md border border-ink/10"
                    aria-hidden="true"
                  >
                    {palette.swatches.map((swatch) => (
                      <span
                        key={`${palette.id}-${swatch.name}`}
                        title={swatch.name}
                        className="h-full flex-1"
                        style={{ backgroundColor: swatch.hex }}
                      />
                    ))}
                  </div>
                </button>
              );
            })}
          </fieldset>
        </section>

        <section
          aria-label="Palette silhouette preview"
          className="rounded-xl border border-hairline bg-surface p-4 sm:p-5"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-hairline pb-3">
            <div>
              <h2 className="text-sm font-medium text-ink">
                {selectedPalette.name} preview
              </h2>
              <p className="text-xs text-ink-muted">
                {selectedPalette.subtitle}
              </p>
            </div>
            <p className="text-xs text-ink-muted">
              Avoid:{" "}
              {selectedPalette.avoid.map((entry) => entry.label).join(" · ")}
            </p>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {previewSamples.map(({ garmentType, swatch }) => (
              <div
                key={garmentType}
                className="flex flex-col items-center rounded-lg border border-hairline bg-canvas px-3 py-4 text-center"
              >
                <div className="h-20 w-20">
                  <GarmentIllustration
                    garmentType={garmentType}
                    fillHex={swatch.hex}
                  />
                </div>
                <span className="mt-2 text-xs font-medium text-ink">
                  {GARMENT_LABEL_BY_TYPE[garmentType]}
                </span>
                <span className="mt-0.5 text-[11px] text-ink-muted">
                  {swatch.name}
                </span>
              </div>
            ))}
          </div>
        </section>

        <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:items-center">
          <button
            type="button"
            onClick={() => setStep("routine")}
            className="min-h-11 rounded-lg bg-accent px-5 py-2.5 text-sm font-medium text-surface transition-colors hover:bg-ink"
          >
            Continue
          </button>
          <button
            type="button"
            onClick={() => onStartEmpty(selectedPaletteId, routine)}
            className="min-h-11 rounded-lg border border-hairline bg-surface px-5 py-2.5 text-sm font-medium text-ink transition-colors hover:border-ink/35"
          >
            Start Empty
          </button>
        </div>
      </div>
    </main>
  );
}
