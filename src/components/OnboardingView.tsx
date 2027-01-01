import { ArrowLeft, Check, Eye, SlidersHorizontal } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { GarmentIllustration } from "@/components/GarmentIllustration";
import {
  PaletteRecommender,
  type PaletteRecommenderDraft,
  toCompleteAnswers,
} from "@/components/PaletteRecommender";
import { PaletteTuningControls } from "@/components/PaletteTuningControls";
import { ProfilePreviewDialog } from "@/components/preview/ProfilePreviewDialog";
import { RoutineSelector } from "@/components/RoutineSelector";
import { SiteFooter } from "@/components/SiteFooter";
import { PaletteCard } from "@/components/ui/palette-card";
import { DEFAULT_STARTER_ROUTINE } from "@/data/routineOptions";
import { useActivePaletteContext } from "@/hooks/useActivePaletteContext";
import { SWATCH_ROLE_LABEL } from "@/lib/color";
import {
  clearOnboardingDraft,
  loadOnboardingDraft,
  saveOnboardingDraft,
} from "@/lib/onboardingDraft";
import { resolvePaletteTuning } from "@/lib/paletteTuning";
import type { PreviewSettings } from "@/lib/profilePreview";
import {
  buildStarterCapsule,
  hasActiveRoutineTier,
  PALETTES,
  planSockGroups,
  resolvePalette,
  summarizeStarterCapsule,
} from "@/lib/seeding";
import { cn } from "@/lib/utils";
import {
  getPreviewGarmentTypes,
  WARDROBE_TRACK_OPTIONS,
} from "@/lib/wardrobeTracks";
import {
  type ColorAppetite,
  type ColorPalette,
  type ColorSwatch,
  DEFAULT_WARDROBE_TRACK,
  GARMENT_CATEGORIES,
  GARMENT_LABEL_BY_TYPE,
  type GarmentType,
  type PaletteHarmony,
  type PaletteId,
  type PaletteVibrancy,
  type RecommenderAnswers,
  type StarterRoutine,
  type WardrobeTrack,
} from "@/types/wardrobe";

export interface OnboardingViewProps {
  initialPaletteId: PaletteId;
  initialWardrobeTrack?: WardrobeTrack | undefined;
  initialColorAppetite?: ColorAppetite | undefined;
  initialVibrancy?: PaletteVibrancy | undefined;
  initialHarmony?: PaletteHarmony | undefined;
  initialGuideAnswers?: RecommenderAnswers | undefined;
  initialRoutine?: StarterRoutine | undefined;
  onLoadStarterCapsule: (
    paletteId: PaletteId,
    routine: StarterRoutine,
    colorAppetite?: ColorAppetite,
    paletteGuideAnswers?: RecommenderAnswers,
    paletteVibrancy?: PaletteVibrancy,
    paletteHarmony?: PaletteHarmony,
    wardrobeTrack?: WardrobeTrack,
  ) => void;
  onStartEmpty: (
    paletteId: PaletteId,
    routine?: StarterRoutine,
    colorAppetite?: ColorAppetite,
    paletteGuideAnswers?: RecommenderAnswers,
    paletteVibrancy?: PaletteVibrancy,
    paletteHarmony?: PaletteHarmony,
    wardrobeTrack?: WardrobeTrack,
  ) => void;
}

type OnboardingStep = "palette" | "routine";
type PaletteSelectionMode = "recommend" | "browse";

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
  track: WardrobeTrack,
): readonly PreviewSample[] {
  const firstSwatch = palette.swatches[0] ?? FALLBACK_SWATCH;
  const anchors = palette.swatches.filter((swatch) => swatch.role === "anchor");
  const tops = palette.swatches.filter((swatch) => swatch.role === "top");
  const accents = palette.swatches.filter((swatch) => swatch.role === "accent");
  const garmentTypes = getPreviewGarmentTypes(track);

  const swatchesByTrack: Record<
    WardrobeTrack,
    readonly [ColorSwatch, ColorSwatch, ColorSwatch, ColorSwatch]
  > = {
    menswear: [
      pickSwatch(tops, 0, firstSwatch),
      pickSwatch(anchors, 2, firstSwatch),
      pickSwatch(anchors, 0, firstSwatch),
      pickSwatch(tops, 1, firstSwatch),
    ],
    womenswear: [
      pickSwatch(tops, 0, firstSwatch),
      pickSwatch(anchors, 1, firstSwatch),
      pickSwatch(accents, 0, pickSwatch(anchors, 0, firstSwatch)),
      pickSwatch(anchors, 3, pickSwatch(anchors, 0, firstSwatch)),
    ],
    "gender-neutral": [
      pickSwatch(tops, 0, firstSwatch),
      pickSwatch(anchors, 2, firstSwatch),
      pickSwatch(anchors, 0, firstSwatch),
      pickSwatch(anchors, 3, pickSwatch(anchors, 1, firstSwatch)),
    ],
  };

  const swatches = swatchesByTrack[track];
  return garmentTypes.map((garmentType, index) => ({
    garmentType,
    swatch: swatches[index] ?? firstSwatch,
  }));
}

function scrollToTop() {
  if (typeof window !== "undefined" && typeof window.scrollTo === "function") {
    window.scrollTo(0, 0);
  }
}

function OnboardingHeader() {
  return (
    <header className="sticky top-0 z-30 border-b border-hairline bg-surface">
      <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-2 px-4 py-2 sm:px-6 sm:py-2.5">
        <a
          href="./"
          className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-lg px-1.5 text-xs font-medium tracking-eyebrow text-ink-muted uppercase transition-colors hover:text-ink"
        >
          <img
            src="./favicon.svg"
            alt=""
            aria-hidden="true"
            className="h-6 w-6 shrink-0 rounded-sm"
          />
          <span>Lesswear</span>
        </a>
        <nav
          aria-label="Primary navigation"
          className="flex items-center gap-1"
        >
          <a
            href="./about"
            className="inline-flex min-h-11 items-center rounded-lg px-3 text-xs font-medium text-ink-muted transition-colors hover:bg-canvas hover:text-ink sm:px-4 sm:text-sm"
          >
            About
          </a>
        </nav>
      </div>
    </header>
  );
}

/** Two-step editorial welcome flow: color palette direction, then schedule & climate sizing. */
export function OnboardingView({
  initialPaletteId,
  initialWardrobeTrack,
  initialColorAppetite,
  initialVibrancy,
  initialHarmony,
  initialGuideAnswers,
  initialRoutine,
  onLoadStarterCapsule,
  onStartEmpty,
}: OnboardingViewProps) {
  const feelPanelId = useId();
  const savedDraft = useMemo(() => loadOnboardingDraft(), []);
  const [step, setStep] = useState<OnboardingStep>(
    savedDraft?.step ?? "palette",
  );
  const [paletteMode, setPaletteMode] = useState<PaletteSelectionMode>(
    savedDraft?.paletteMode ?? "recommend",
  );
  const [isFeelOpen, setIsFeelOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  // Closing the preview must return keyboard focus to the trigger that opened
  // it: this dialog has no Radix Trigger, so Radix's built-in restore target
  // is absent. Both steps' CTAs share the ref (only one step renders at a
  // time), mirroring the parent-owned toggle refs of the Profile disclosures
  // (#112/#114).
  const previewTriggerRef = useRef<HTMLButtonElement | null>(null);
  const [selectedTrack, setSelectedTrack] = useState<WardrobeTrack>(
    savedDraft?.selectedTrack ?? initialWardrobeTrack ?? DEFAULT_WARDROBE_TRACK,
  );
  const [selectedPaletteId, setSelectedPaletteId] = useState<PaletteId>(
    savedDraft?.selectedPaletteId ?? initialPaletteId,
  );
  const initialTuning = resolvePaletteTuning({
    colorAppetite:
      savedDraft?.selectedColorAppetite ??
      initialColorAppetite ??
      initialGuideAnswers?.colorAppetite,
    paletteVibrancy: savedDraft?.selectedVibrancy ?? initialVibrancy,
    paletteHarmony: savedDraft?.selectedHarmony ?? initialHarmony,
  });
  const [selectedColorAppetite, setSelectedColorAppetite] =
    useState<ColorAppetite>(initialTuning.colorAppetite);
  const [selectedVibrancy, setSelectedVibrancy] = useState<PaletteVibrancy>(
    initialTuning.vibrancy,
  );
  const [selectedHarmony, setSelectedHarmony] = useState<PaletteHarmony>(
    initialTuning.harmony,
  );
  const [recommenderDraft, setRecommenderDraft] =
    useState<PaletteRecommenderDraft>(() =>
      savedDraft
        ? savedDraft.recommenderDraft
        : initialGuideAnswers
          ? {
              ...initialGuideAnswers,
              colorAppetite:
                initialColorAppetite ?? initialGuideAnswers.colorAppetite,
            }
          : {},
    );
  const [hoveredSwatchName, setHoveredSwatchName] = useState<string | null>(
    null,
  );
  const [pinnedSwatchName, setPinnedSwatchName] = useState<string | null>(null);
  const [routine, setRoutine] = useState<StarterRoutine>(
    savedDraft?.routine ?? initialRoutine ?? DEFAULT_STARTER_ROUTINE,
  );

  useEffect(() => {
    saveOnboardingDraft({
      step,
      paletteMode,
      selectedTrack,
      selectedPaletteId,
      selectedColorAppetite,
      selectedVibrancy,
      selectedHarmony,
      recommenderDraft,
      routine,
    });
  }, [
    step,
    paletteMode,
    selectedTrack,
    selectedPaletteId,
    selectedColorAppetite,
    selectedVibrancy,
    selectedHarmony,
    recommenderDraft,
    routine,
  ]);

  const { activePalette: selectedPalette, activeTuning } =
    useActivePaletteContext({
      paletteId: selectedPaletteId,
      colorAppetite: selectedColorAppetite,
      vibrancy: selectedVibrancy,
      harmony: selectedHarmony,
      track: selectedTrack,
    });
  const inspectedSwatchName = hoveredSwatchName ?? pinnedSwatchName;
  const inspectedSwatch =
    selectedPalette.swatches.find(
      (swatch) => swatch.name === inspectedSwatchName,
    ) ?? null;
  const previewSamples = getPalettePreviewSamples(
    selectedPalette,
    selectedTrack,
  );
  const summary = summarizeStarterCapsule(routine, selectedTrack);
  const canLoadCapsule = hasActiveRoutineTier(routine);
  // Issue #109: sock pair demand is shown as its own quiet line — never
  // folded into the piece totals, since one sock "group" is many pairs. The
  // group count mirrors the seeding plan itself: sock groups are planned per
  // COLOR GROUP from the capsule's bottoms, so counting positive demand
  // types would understate the seeded drawer (e.g. two dress-sock color
  // groups count as 2, not 1). Memoized on the PRIMITIVE seeding inputs:
  // the plan runs a full capsule build + allocation, which must not repeat
  // per render (step-1 swatch hover re-renders constantly). activeTuning/
  // selectedPalette are memoized by useActivePaletteContext, but this memo
  // still keys on the primitives per the hook's contract for heavy memos.
  // Only the routine step consumes it.
  const sockPlannedGroups = useMemo(
    () =>
      step !== "routine" || !hasActiveRoutineTier(routine)
        ? []
        : planSockGroups({
            routine,
            items: buildStarterCapsule(
              selectedPaletteId,
              routine,
              selectedColorAppetite,
              { vibrancy: selectedVibrancy, harmony: selectedHarmony },
              selectedTrack,
            ),
            palette: resolvePalette(
              selectedPaletteId,
              selectedColorAppetite,
              {
                vibrancy: selectedVibrancy,
                harmony: selectedHarmony,
              },
              selectedTrack,
            ),
          }),
    [
      step,
      routine,
      selectedPaletteId,
      selectedColorAppetite,
      selectedVibrancy,
      selectedHarmony,
      selectedTrack,
    ],
  );
  const sockTargetPairs = sockPlannedGroups.reduce(
    (total, group) => total + group.targetCount,
    0,
  );
  const sockGroupCount = sockPlannedGroups.length;
  const completeGuideAnswers = toCompleteAnswers(recommenderDraft);

  function handleStepChange(nextStep: OnboardingStep) {
    setStep(nextStep);
    scrollToTop();
  }

  function getSwatchInteractionProps(swatchName: string) {
    return {
      onMouseEnter: () => setHoveredSwatchName(swatchName),
      onMouseLeave: () =>
        setHoveredSwatchName((prev) => (prev === swatchName ? null : prev)),
      onFocus: () => setHoveredSwatchName(swatchName),
      onBlur: () =>
        setHoveredSwatchName((prev) => (prev === swatchName ? null : prev)),
      onClick: () =>
        setPinnedSwatchName((prev) =>
          prev === swatchName ? null : swatchName,
        ),
    };
  }

  function handleLoadStarterCapsule() {
    clearOnboardingDraft();
    scrollToTop();
    onLoadStarterCapsule(
      selectedPaletteId,
      routine,
      selectedColorAppetite,
      completeGuideAnswers ?? undefined,
      selectedVibrancy,
      selectedHarmony,
      selectedTrack,
    );
  }

  function handleStartEmpty() {
    clearOnboardingDraft();
    scrollToTop();
    onStartEmpty(
      selectedPaletteId,
      routine,
      selectedColorAppetite,
      completeGuideAnswers ?? undefined,
      selectedVibrancy,
      selectedHarmony,
      selectedTrack,
    );
  }

  // Issue #220: the preview's commit reuses the existing positional seed
  // path verbatim — issue #152's runtime pins hold the 7-positional
  // invocation, so this must never migrate to the SeedOptions object form.
  /** Closes the preview; focus restoration rides Radix's close-auto-focus. */
  function closePreview(): void {
    setPreviewOpen(false);
  }

  function handlePreviewCommit(settings: PreviewSettings) {
    clearOnboardingDraft();
    scrollToTop();
    onLoadStarterCapsule(
      settings.paletteId,
      settings.routine,
      settings.colorAppetite,
      completeGuideAnswers ?? undefined,
      settings.vibrancy,
      settings.harmony,
      settings.track,
    );
    closePreview();
  }

  // Shared across both steps so each step's CTA row opens the same preview
  // seeded from the wizard's current selections; the dialog manages its own
  // draft, so edits inside never touch the wizard state above.
  const previewDialog = (
    <ProfilePreviewDialog
      mode="onboarding"
      open={previewOpen}
      onOpenChange={(open) => {
        if (!open) {
          closePreview();
          return;
        }
        setPreviewOpen(true);
      }}
      initialSettings={{
        paletteId: selectedPaletteId,
        colorAppetite: selectedColorAppetite,
        vibrancy: selectedVibrancy,
        harmony: selectedHarmony,
        track: selectedTrack,
        routine,
      }}
      onCommit={handlePreviewCommit}
      onDiscard={closePreview}
      focusTargetRef={previewTriggerRef}
    />
  );

  if (step === "routine") {
    return (
      <div className="flex min-h-dvh flex-col bg-canvas">
        <OnboardingHeader />
        <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col justify-center px-4 py-10 sm:px-6 sm:py-14">
          <div className="space-y-8">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-medium tracking-eyebrow text-ink-muted uppercase">
                  Lesswear · Step 2 of 2 · Your routine
                </p>
                <button
                  type="button"
                  onClick={() => handleStepChange("palette")}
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
                washes in {selectedPalette.name}. Every seeded item starts at
                Need and can be adjusted anytime.
              </p>
            </div>

            <section
              aria-label="Routine and climate"
              className="rounded-xl border border-hairline bg-surface p-4 sm:p-6"
            >
              <RoutineSelector
                value={routine}
                onChange={setRoutine}
                headingLevel={2}
                wardrobeTrack={selectedTrack}
              />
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
                      {GARMENT_CATEGORIES.filter(
                        (category) =>
                          category !== "Dresses & One-Pieces" ||
                          summary.byCategory[category] > 0,
                      ).map((category) => (
                        <span key={category}>
                          {category}:{" "}
                          <strong className="font-medium text-ink">
                            {summary.byCategory[category]}
                          </strong>
                        </span>
                      ))}
                    </div>
                    {sockTargetPairs > 0 ? (
                      <p className="text-xs text-ink-muted">
                        Socks: {sockTargetPairs} pairs across {sockGroupCount}{" "}
                        groups
                      </p>
                    ) : null}
                  </div>
                ) : (
                  <p className="text-sm text-ink-muted">
                    Select at least one style above to generate a starter
                    roadmap, or start empty.
                  </p>
                )}
              </div>
            </section>

            <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:items-center">
              <button
                type="button"
                disabled={!canLoadCapsule}
                onClick={handleLoadStarterCapsule}
                className="min-h-11 rounded-lg bg-accent px-5 py-2.5 text-sm font-medium text-surface transition-colors enabled:hover:bg-ink disabled:cursor-not-allowed disabled:opacity-45"
              >
                Load Starter Capsule
              </button>
              <button
                type="button"
                onClick={handleStartEmpty}
                className="min-h-11 rounded-lg border border-hairline bg-surface px-5 py-2.5 text-sm font-medium text-ink transition-colors hover:border-ink/35"
              >
                Start Empty
              </button>
              <button
                type="button"
                ref={previewTriggerRef}
                onClick={() => setPreviewOpen(true)}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-hairline bg-surface px-5 py-2.5 text-sm font-medium text-ink transition-colors hover:border-ink/35"
              >
                <Eye
                  className="h-4 w-4 shrink-0 text-ink-muted"
                  aria-hidden="true"
                />
                <span>Explore &amp; preview first</span>
              </button>
            </div>
          </div>
        </main>
        <SiteFooter className="mx-auto w-full max-w-4xl px-4 pb-8 sm:px-6" />
        {previewDialog}
      </div>
    );
  }

  return (
    <div className="flex min-h-dvh flex-col bg-canvas">
      <OnboardingHeader />
      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col justify-center px-4 py-10 sm:px-6 sm:py-14">
        <div className="space-y-8">
          <div className="space-y-3">
            <p className="text-xs font-medium tracking-eyebrow text-ink-muted uppercase">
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
            <p className="text-xs text-ink-muted">
              100% offline in your browser · No account or closet photos · Free
              &amp; open source
            </p>
            <div>
              <button
                type="button"
                ref={previewTriggerRef}
                onClick={() => setPreviewOpen(true)}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-hairline bg-surface px-5 py-2.5 text-sm font-medium text-ink transition-colors hover:border-ink/35"
              >
                <Eye
                  className="h-4 w-4 shrink-0 text-ink-muted"
                  aria-hidden="true"
                />
                <span>Explore &amp; preview first</span>
              </button>
            </div>
          </div>

          <section
            aria-label="Example wardrobe roadmap"
            className="rounded-xl border border-hairline bg-surface p-4 sm:p-5"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-xs font-medium tracking-label text-ink-muted uppercase">
                What you&apos;re building
              </h2>
              <p className="text-xs text-ink-muted">
                Example cards—once your roadmap is loaded, tap any piece to mark
                it Owned, Need, or Upgrade.
              </p>
            </div>
            <div className="mt-3 grid grid-cols-3 gap-2.5 sm:gap-3">
              {(["Owned", "Need", "Upgrade"] as const).map((status, index) => {
                const sample = previewSamples[index] ?? previewSamples[0];
                if (!sample) return null;
                const isNeed = status === "Need";
                return (
                  <div
                    key={`${sample.garmentType}-${status}`}
                    className={cn(
                      "flex flex-col items-center rounded-lg border px-2.5 py-3 text-center sm:px-3",
                      isNeed
                        ? "border-dashed border-hairline bg-canvas/70"
                        : "border-hairline bg-canvas",
                    )}
                  >
                    <div
                      aria-hidden="true"
                      className="h-14 w-14 sm:h-16 sm:w-16"
                    >
                      <GarmentIllustration
                        garmentType={sample.garmentType}
                        fillHex={sample.swatch.hex}
                      />
                    </div>
                    <span className="mt-1.5 text-xs font-medium text-ink">
                      {GARMENT_LABEL_BY_TYPE[sample.garmentType]}
                    </span>
                    <span className="mt-0.5 text-2xs text-ink-muted">
                      {sample.swatch.name}
                    </span>
                    <span
                      className={cn(
                        "mt-2 inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-2xs font-medium",
                        status === "Owned"
                          ? "border-ink/20 bg-surface text-ink"
                          : "border-hairline bg-surface/80 text-ink-muted",
                      )}
                    >
                      {status === "Owned" ? (
                        <Check className="h-3 w-3" aria-hidden="true" />
                      ) : null}
                      {status}
                    </span>
                  </div>
                );
              })}
            </div>
          </section>

          <section aria-label="Starting wardrobe">
            <fieldset className="border-0 p-0">
              <legend className="mb-3 text-xs font-medium tracking-label text-ink-muted uppercase">
                Starting wardrobe
              </legend>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                {WARDROBE_TRACK_OPTIONS.map((option) => {
                  const isSelected = selectedTrack === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => setSelectedTrack(option.value)}
                      className={cn(
                        "flex min-h-11 flex-col items-start justify-center gap-1 rounded-xl border p-3.5 text-left transition-colors",
                        isSelected
                          ? "border-ink bg-surface shadow-xs"
                          : "border-hairline bg-surface/65 hover:border-ink/35 hover:bg-surface",
                      )}
                    >
                      <span className="text-sm font-medium text-ink">
                        {option.label}
                      </span>
                      <span className="text-xs leading-snug text-ink-muted">
                        {option.hint}
                      </span>
                    </button>
                  );
                })}
              </div>
            </fieldset>
          </section>

          <section aria-label="Color palette" className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-baseline gap-2.5">
                <h2 className="text-xs font-medium tracking-label text-ink-muted uppercase">
                  {paletteMode === "recommend"
                    ? "Find your palette"
                    : "Choose a palette"}
                </h2>
                <span className="text-xs text-ink-muted">
                  {selectedPalette.name}
                </span>
              </div>

              <fieldset className="inline-flex rounded-lg border border-hairline bg-surface p-0.5">
                <legend className="sr-only">Palette selection mode</legend>
                <button
                  type="button"
                  aria-pressed={paletteMode === "recommend"}
                  onClick={() => setPaletteMode("recommend")}
                  className={cn(
                    "min-h-11 rounded-md px-3 text-xs font-medium transition-colors",
                    paletteMode === "recommend"
                      ? "bg-canvas text-ink shadow-xs"
                      : "text-ink-muted hover:text-ink",
                  )}
                >
                  Recommend a palette
                </button>
                <button
                  type="button"
                  aria-pressed={paletteMode === "browse"}
                  onClick={() => setPaletteMode("browse")}
                  className={cn(
                    "min-h-11 rounded-md px-3 text-xs font-medium transition-colors",
                    paletteMode === "browse"
                      ? "bg-canvas text-ink shadow-xs"
                      : "text-ink-muted hover:text-ink",
                  )}
                >
                  Pick directly
                </button>
              </fieldset>
            </div>

            {paletteMode === "recommend" ? (
              <div className="space-y-4">
                <PaletteRecommender
                  mode="live"
                  activePaletteId={selectedPaletteId}
                  activeColorAppetite={selectedColorAppetite}
                  tuning={activeTuning}
                  wardrobeTrack={selectedTrack}
                  draft={recommenderDraft}
                  onDraftChange={setRecommenderDraft}
                  onSelectPalette={(paletteId, colorAppetite) => {
                    setSelectedPaletteId(paletteId);
                    setSelectedColorAppetite(colorAppetite);
                  }}
                />

                <div className="space-y-3">
                  <button
                    type="button"
                    aria-expanded={isFeelOpen}
                    aria-controls={feelPanelId}
                    onClick={() => setIsFeelOpen((prev) => !prev)}
                    className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-hairline bg-surface px-3.5 py-2 text-xs font-medium text-ink transition-colors hover:border-ink/35 hover:bg-surface-muted/60"
                  >
                    <SlidersHorizontal
                      className="h-4 w-4 shrink-0 text-ink-muted"
                      aria-hidden="true"
                    />
                    <span>Fine-tune color boldness &amp; mix (optional)</span>
                  </button>

                  {isFeelOpen ? (
                    <div
                      id={feelPanelId}
                      className="rounded-xl border border-hairline bg-surface p-4 sm:p-5"
                    >
                      <PaletteTuningControls
                        hideAppetite
                        colorAppetite={selectedColorAppetite}
                        vibrancy={selectedVibrancy}
                        harmony={selectedHarmony}
                        onVibrancyChange={setSelectedVibrancy}
                        onHarmonyChange={setSelectedHarmony}
                        surface="canvas"
                      />
                    </div>
                  ) : null}
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <fieldset className="grid gap-3 border-0 p-0 sm:grid-cols-2">
                  <legend className="sr-only">Color palette</legend>
                  {PALETTES.map((basePalette) => {
                    const palette = resolvePalette(
                      basePalette.id,
                      selectedColorAppetite,
                      activeTuning,
                      selectedTrack,
                    );
                    return (
                      <PaletteCard
                        key={palette.id}
                        palette={palette}
                        isSelected={palette.id === selectedPaletteId}
                        onSelect={setSelectedPaletteId}
                        selectedClassName="flex min-h-11 flex-col items-start gap-3 rounded-xl border p-4 text-left transition-colors border-ink bg-surface shadow-xs"
                        unselectedClassName="flex min-h-11 flex-col items-start gap-3 rounded-xl border p-4 text-left transition-colors border-hairline bg-surface/65 hover:border-ink/35 hover:bg-surface"
                        swatchBarClassName="flex h-6 w-full overflow-hidden rounded-md border border-ink/10"
                      />
                    );
                  })}
                </fieldset>

                <PaletteTuningControls
                  className="border-t border-hairline pt-4"
                  colorAppetite={selectedColorAppetite}
                  vibrancy={selectedVibrancy}
                  harmony={selectedHarmony}
                  onColorAppetiteChange={(nextAppetite) => {
                    setSelectedColorAppetite(nextAppetite);
                    setRecommenderDraft((prev) =>
                      prev.colorAppetite !== undefined
                        ? { ...prev, colorAppetite: nextAppetite }
                        : prev,
                    );
                  }}
                  onVibrancyChange={setSelectedVibrancy}
                  onHarmonyChange={setSelectedHarmony}
                  surface="surface"
                />
              </div>
            )}
          </section>

          <section
            aria-label="Palette silhouette preview"
            className="rounded-xl border border-hairline bg-surface p-4 sm:p-5"
          >
            <div
              key={`${selectedPalette.id}-${selectedTrack}-${selectedColorAppetite}-${selectedVibrancy}-${selectedHarmony}`}
              className="animate-palette-preview motion-reduce:animate-none"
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
                <div className="space-y-0.5">
                  <p className="text-xs text-ink-muted">
                    Avoid:{" "}
                    {selectedPalette.avoid
                      .map((entry) => entry.label)
                      .join(" · ")}
                  </p>
                  {selectedPalette.contrastCautions.length > 0 && (
                    <p className="text-xs text-ink-muted">
                      Use with care:{" "}
                      {selectedPalette.contrastCautions
                        .map((entry) => entry.label)
                        .join(" · ")}
                    </p>
                  )}
                </div>
              </div>

              <div className="mt-3 space-y-2">
                <div className="flex flex-col gap-1 text-xs xs:flex-row xs:items-center xs:justify-between xs:gap-2">
                  {/* Issue #123: stacked below xs so the hover-driven live
                      status can't flip this row's wrap decision (hover/layout
                      feedback loop — see .workflow/brain.md); truncate keeps
                      the height fixed even under outlier font metrics. */}
                  <span className="font-medium text-ink-muted">
                    Palette colors
                  </span>
                  <span
                    aria-live="polite"
                    className="min-w-0 truncate text-ink-muted"
                  >
                    {inspectedSwatch ? (
                      <>
                        <strong className="font-medium text-ink">
                          {inspectedSwatch.name}
                        </strong>{" "}
                        · {SWATCH_ROLE_LABEL[inspectedSwatch.role]}
                      </>
                    ) : (
                      "Hover or tap any swatch to inspect"
                    )}
                  </span>
                </div>

                <div
                  aria-hidden="true"
                  className="flex h-7 w-full overflow-hidden rounded-md border border-ink/10"
                >
                  {selectedPalette.swatches.map((swatch) => {
                    const isInspected = inspectedSwatch?.name === swatch.name;
                    return (
                      <span
                        key={`${selectedPalette.id}-preview-${swatch.name}`}
                        className={cn(
                          "h-full flex-1 transition-all duration-150",
                          isInspected
                            ? "flex-[1.6] ring-2 ring-inset ring-surface/90"
                            : "",
                        )}
                        style={{ backgroundColor: swatch.hex }}
                      />
                    );
                  })}
                </div>

                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {selectedPalette.swatches.map((swatch) => {
                    const isPinned = pinnedSwatchName === swatch.name;
                    const isInspected = inspectedSwatch?.name === swatch.name;
                    return (
                      <button
                        key={`${selectedPalette.id}-chip-${swatch.name}`}
                        type="button"
                        aria-pressed={isPinned}
                        aria-label={`${swatch.name} (${SWATCH_ROLE_LABEL[swatch.role]})`}
                        title={`${swatch.name} · ${SWATCH_ROLE_LABEL[swatch.role]}`}
                        {...getSwatchInteractionProps(swatch.name)}
                        className={cn(
                          "inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3 py-2 text-xs transition-colors",
                          isInspected
                            ? "border-ink bg-surface-muted font-medium text-ink"
                            : "border-hairline bg-canvas text-ink-muted hover:border-ink/35 hover:text-ink",
                        )}
                      >
                        <span
                          aria-hidden="true"
                          className="h-2.5 w-2.5 shrink-0 rounded-full border border-ink/15"
                          style={{ backgroundColor: swatch.hex }}
                        />
                        <span>{swatch.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {previewSamples.map(({ garmentType, swatch }) => (
                  <div
                    key={garmentType}
                    className="flex flex-col items-center rounded-lg border border-hairline bg-canvas px-3 py-4 text-center"
                  >
                    <div aria-hidden="true" className="h-20 w-20">
                      <GarmentIllustration
                        garmentType={garmentType}
                        fillHex={swatch.hex}
                      />
                    </div>
                    <span className="mt-2 text-xs font-medium text-ink">
                      {GARMENT_LABEL_BY_TYPE[garmentType]}
                    </span>
                    <span className="mt-0.5 text-2xs text-ink-muted">
                      {swatch.name}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </section>

          <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:items-center">
            <button
              type="button"
              onClick={() => handleStepChange("routine")}
              className="min-h-11 rounded-lg bg-accent px-5 py-2.5 text-sm font-medium text-surface transition-colors hover:bg-ink"
            >
              Continue
            </button>
            <button
              type="button"
              onClick={handleStartEmpty}
              className="min-h-11 rounded-lg border border-hairline bg-surface px-5 py-2.5 text-sm font-medium text-ink transition-colors hover:border-ink/35"
            >
              Start Empty
            </button>
          </div>
        </div>
      </main>
      <SiteFooter className="mx-auto w-full max-w-4xl px-4 pb-8 sm:px-6" />
      {previewDialog}
    </div>
  );
}
