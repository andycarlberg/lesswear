import { Check, Compass } from "lucide-react";
import { useId, useState } from "react";
import {
  BLACK_WHITE_OPTION_BY_VALUE,
  COLOR_APPETITE_OPTION_BY_VALUE,
  EYE_COLOR_OPTION_BY_VALUE,
  HAIR_COLOR_OPTION_BY_VALUE,
  SKIN_DEPTH_OPTION_BY_VALUE,
  UNDERTONE_OPTION_BY_VALUE,
} from "@/data/paletteRecommenderOptions";
import { SWATCH_ROLE_LABEL } from "@/lib/color";
import {
  type PaletteRecommendation,
  recommendPalette,
  resolvePalette,
  type SelectionOption,
  toOptionList,
} from "@/lib/seeding";
import { cn } from "@/lib/utils";
import {
  BLACK_WHITE_RESULTS,
  type BlackWhiteResult,
  COLOR_APPETITES,
  type ColorAppetite,
  type ColorPalette,
  EYE_COLORS,
  type EyeColor,
  HAIR_COLORS,
  type HairColor,
  type PaletteId,
  type PaletteMoodTuning,
  type RecommenderAnswers,
  SKIN_DEPTHS,
  type SkinDepth,
  UNDERTONES,
  type Undertone,
  type WardrobeTrack,
} from "@/types/wardrobe";

const SKIN_DEPTH_OPTIONS = toOptionList(
  SKIN_DEPTHS,
  SKIN_DEPTH_OPTION_BY_VALUE,
);
const HAIR_COLOR_OPTIONS = toOptionList(
  HAIR_COLORS,
  HAIR_COLOR_OPTION_BY_VALUE,
);
const EYE_COLOR_OPTIONS = toOptionList(EYE_COLORS, EYE_COLOR_OPTION_BY_VALUE);
const UNDERTONE_OPTIONS = toOptionList(UNDERTONES, UNDERTONE_OPTION_BY_VALUE);
const BLACK_WHITE_OPTIONS = toOptionList(
  BLACK_WHITE_RESULTS,
  BLACK_WHITE_OPTION_BY_VALUE,
);
const COLOR_APPETITE_OPTIONS = toOptionList(
  COLOR_APPETITES,
  COLOR_APPETITE_OPTION_BY_VALUE,
);

export interface PaletteRecommenderDraft {
  skinDepth?: SkinDepth | undefined;
  hairColor?: HairColor | undefined;
  eyeColor?: EyeColor | undefined;
  undertone?: Undertone | undefined;
  blackWhiteTest?: BlackWhiteResult | undefined;
  colorAppetite?: ColorAppetite | undefined;
}

export interface PaletteRecommenderProps {
  activePaletteId: PaletteId;
  activeColorAppetite: ColorAppetite;
  tuning?: PaletteMoodTuning | undefined;
  wardrobeTrack?: WardrobeTrack | undefined;
  mode: "live" | "collapsible";
  draft?: PaletteRecommenderDraft | undefined;
  savedAnswers?: RecommenderAnswers | undefined;
  onDraftChange?: ((nextDraft: PaletteRecommenderDraft) => void) | undefined;
  onSelectPalette: (
    paletteId: PaletteId,
    colorAppetite: ColorAppetite,
    answers?: RecommenderAnswers,
  ) => void;
}

interface QuestionGroupProps<T extends string> {
  legend: string;
  description: string;
  options: readonly SelectionOption<T>[];
  selectedValue: T | undefined;
  columns?: 2 | 3;
  onSelect: (value: T) => void;
}

interface CandidateCard {
  readonly badge: "Best match" | "Also close";
  readonly palette: ColorPalette;
  readonly explanation: string;
}

function QuestionGroup<T extends string>({
  legend,
  description,
  options,
  selectedValue,
  columns = 3,
  onSelect,
}: QuestionGroupProps<T>) {
  return (
    <fieldset className="space-y-2 border-0 border-t border-hairline p-0 pt-4 first:border-t-0 first:pt-0">
      <legend className="text-xs font-medium tracking-label text-ink-muted uppercase">
        {legend}
      </legend>
      <p className="text-xs leading-snug text-ink-muted">{description}</p>
      <div
        className={cn(
          "grid grid-cols-1 gap-2",
          columns === 2 ? "sm:grid-cols-2" : "sm:grid-cols-3",
        )}
      >
        {options.map((option) => {
          const isSelected = selectedValue === option.value;
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={isSelected}
              onClick={() => onSelect(option.value)}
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
  );
}

export function toCompleteAnswers(
  draft: PaletteRecommenderDraft,
): RecommenderAnswers | null {
  if (
    !draft.skinDepth ||
    !draft.hairColor ||
    !draft.eyeColor ||
    !draft.undertone ||
    !draft.blackWhiteTest ||
    !draft.colorAppetite
  ) {
    return null;
  }
  return {
    skinDepth: draft.skinDepth,
    hairColor: draft.hairColor,
    eyeColor: draft.eyeColor,
    undertone: draft.undertone,
    blackWhiteTest: draft.blackWhiteTest,
    colorAppetite: draft.colorAppetite,
  };
}

function countAnswered(draft: PaletteRecommenderDraft): number {
  return [
    draft.skinDepth,
    draft.hairColor,
    draft.eyeColor,
    draft.undertone,
    draft.blackWhiteTest,
    draft.colorAppetite,
  ].filter(Boolean).length;
}

/** 6-question offline guide deriving personal coloring dimensions and accent appetite. */
export function PaletteRecommender({
  activePaletteId,
  activeColorAppetite,
  tuning,
  wardrobeTrack,
  mode,
  draft: controlledDraft,
  savedAnswers,
  onDraftChange,
  onSelectPalette,
}: PaletteRecommenderProps) {
  const panelId = useId();
  const [isOpen, setIsOpen] = useState(false);
  const [internalDraft, setInternalDraft] = useState<PaletteRecommenderDraft>(
    {},
  );
  const [previewPaletteId, setPreviewPaletteId] =
    useState<PaletteId>(activePaletteId);

  const draft = controlledDraft ?? internalDraft;
  const answeredCount = countAnswered(draft);
  const completeAnswers = toCompleteAnswers(draft);
  const recommendation: PaletteRecommendation | null = completeAnswers
    ? recommendPalette(completeAnswers, tuning, wardrobeTrack)
    : null;

  const candidates: readonly CandidateCard[] = recommendation
    ? recommendation.isRunnerUpClose
      ? [
          {
            badge: "Best match",
            palette: recommendation.primary.palette,
            explanation: recommendation.explanation,
          },
          {
            badge: "Also close",
            palette: recommendation.runnerUp.palette,
            explanation: recommendation.runnerUpExplanation,
          },
        ]
      : [
          {
            badge: "Best match",
            palette: recommendation.primary.palette,
            explanation: recommendation.explanation,
          },
        ]
    : [];

  const validPreviewId = recommendation
    ? candidates.some((candidate) => candidate.palette.id === previewPaletteId)
      ? previewPaletteId
      : recommendation.primary.palette.id
    : activePaletteId;
  const selectedCardId = mode === "live" ? activePaletteId : validPreviewId;
  const selectedPreviewPalette = resolvePalette(
    validPreviewId,
    completeAnswers?.colorAppetite ?? activeColorAppetite,
    tuning,
    wardrobeTrack,
  );

  function updateDraft(nextDraft: PaletteRecommenderDraft) {
    if (onDraftChange) {
      onDraftChange(nextDraft);
    } else {
      setInternalDraft(nextDraft);
    }
  }

  function handleUpdateDraft(updates: Partial<PaletteRecommenderDraft>) {
    const nextDraft: PaletteRecommenderDraft = { ...draft, ...updates };
    updateDraft(nextDraft);
    const nextComplete = toCompleteAnswers(nextDraft);
    if (!nextComplete) {
      if (mode === "live" && updates.colorAppetite !== undefined) {
        onSelectPalette(activePaletteId, updates.colorAppetite);
      }
      return;
    }

    const isBioChange =
      "skinDepth" in updates ||
      "hairColor" in updates ||
      "eyeColor" in updates ||
      "undertone" in updates ||
      "blackWhiteTest" in updates;
    const isAppetiteOnlyChange =
      !isBioChange && updates.colorAppetite !== undefined;

    const nextRec = recommendPalette(nextComplete, tuning, wardrobeTrack);
    const nextCandidateIds: readonly PaletteId[] = nextRec.isRunnerUpClose
      ? [nextRec.primary.palette.id, nextRec.runnerUp.palette.id]
      : [nextRec.primary.palette.id];

    const targetPaletteId =
      isAppetiteOnlyChange &&
      completeAnswers !== null &&
      nextCandidateIds.includes(selectedCardId)
        ? selectedCardId
        : nextRec.primary.palette.id;

    setPreviewPaletteId(targetPaletteId);
    if (mode === "live") {
      onSelectPalette(targetPaletteId, nextComplete.colorAppetite);
    }
  }

  function handleSelectCandidate(paletteId: PaletteId) {
    setPreviewPaletteId(paletteId);
    if (mode === "live" && completeAnswers) {
      onSelectPalette(paletteId, completeAnswers.colorAppetite);
    }
  }

  function handleReset() {
    updateDraft({});
    setPreviewPaletteId(activePaletteId);
  }

  function handleConfirmCollapsible() {
    if (!completeAnswers) {
      return;
    }
    onSelectPalette(
      validPreviewId,
      completeAnswers.colorAppetite,
      completeAnswers,
    );
    setIsOpen(false);
  }

  function handleToggleOpen() {
    if (!isOpen) {
      if (!controlledDraft) {
        setInternalDraft(
          savedAnswers
            ? { ...savedAnswers, colorAppetite: activeColorAppetite }
            : {},
        );
      }
      setPreviewPaletteId(activePaletteId);
      setIsOpen(true);
      return;
    }
    setIsOpen(false);
  }

  const guidePanel = (
    <div
      id={panelId}
      className="space-y-4 rounded-xl border border-hairline bg-canvas p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-hairline pb-3">
        <div className="space-y-1">
          <h3 className="text-sm font-semibold tracking-tight text-ink">
            Palette Guide
          </h3>
          <p className="text-xs leading-relaxed text-ink-muted">
            {mode === "live"
              ? "Six quick questions based on your natural skin, hair, and eye coloring—completely offline."
              : "Answer six quick questions to preview a match before switching—completely offline."}
          </p>
        </div>
        {answeredCount > 0 ? (
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-md border border-hairline bg-surface px-3 text-xs font-medium text-ink-muted transition-colors hover:border-ink/35 hover:text-ink"
          >
            Reset
          </button>
        ) : null}
      </div>

      <div className="space-y-4">
        <QuestionGroup
          legend="1. Natural skin depth"
          description="Sets how light or deep your everyday anchor garments sit without overpowering your face."
          options={SKIN_DEPTH_OPTIONS}
          selectedValue={draft.skinDepth}
          columns={2}
          onSelect={(skinDepth) => handleUpdateDraft({ skinDepth })}
        />
        <QuestionGroup
          legend="2. Natural hair color"
          description="Use eyebrows or beard if shaved or dyed—paired with skin depth to calculate your natural contrast."
          options={HAIR_COLOR_OPTIONS}
          selectedValue={draft.hairColor}
          columns={2}
          onSelect={(hairColor) => handleUpdateDraft({ hairColor })}
        />
        <QuestionGroup
          legend="3. Eye color & brightness"
          description="Refines contrast and clarity—especially helpful when hair is light, gray, or shaved."
          options={EYE_COLOR_OPTIONS}
          selectedValue={draft.eyeColor}
          onSelect={(eyeColor) => handleUpdateDraft({ eyeColor })}
        />
        <QuestionGroup
          legend="4. Jewelry & flattering tones"
          description="Think about which metals and shirt tones make you look rested vs. washed out—no color-theory jargon."
          options={UNDERTONE_OPTIONS}
          selectedValue={draft.undertone}
          columns={2}
          onSelect={(undertone) => handleUpdateDraft({ undertone })}
        />
        <QuestionGroup
          legend="5. The jet-black & bright-white test"
          description="Tests whether stark black and optic white sharpen or flatten your complexion."
          options={BLACK_WHITE_OPTIONS}
          selectedValue={draft.blackWhiteTest}
          onSelect={(blackWhiteTest) => handleUpdateDraft({ blackWhiteTest })}
        />
        <QuestionGroup
          legend="6. How much color"
          description="Decide how quiet or varied you want your everyday rotation to feel."
          options={COLOR_APPETITE_OPTIONS}
          selectedValue={draft.colorAppetite}
          onSelect={(colorAppetite) => handleUpdateDraft({ colorAppetite })}
        />
      </div>

      <div className="space-y-3 border-t border-hairline pt-4">
        <p aria-live="polite" aria-atomic="true" className="sr-only">
          {recommendation && completeAnswers
            ? `Best match: ${recommendation.primary.palette.name}.${
                recommendation.isRunnerUpClose
                  ? ` Also close: ${recommendation.runnerUp.palette.name}.`
                  : ""
              }`
            : ""}
        </p>
        {recommendation && completeAnswers ? (
          <>
            <fieldset
              className={cn(
                "grid gap-3 border-0 p-0",
                recommendation.isRunnerUpClose
                  ? "md:grid-cols-2"
                  : "grid-cols-1",
              )}
            >
              <legend className="sr-only">Recommended palettes</legend>
              {candidates.map((candidate) => {
                const isSelected = selectedCardId === candidate.palette.id;
                return (
                  <button
                    key={candidate.palette.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => handleSelectCandidate(candidate.palette.id)}
                    className={cn(
                      "flex min-h-11 flex-col items-start gap-3 rounded-xl border p-4 text-left transition-all duration-200",
                      isSelected
                        ? "border-ink bg-surface shadow-sm ring-1 ring-ink/10"
                        : "border-hairline bg-surface/65 hover:border-ink/35 hover:bg-surface",
                    )}
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <span className="text-2xs font-medium tracking-label text-ink-muted uppercase">
                        {candidate.badge}
                      </span>
                      {isSelected ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-surface-muted px-2 py-0.5 text-2xs font-medium text-ink">
                          <Check className="h-3 w-3" aria-hidden="true" />
                          <span>Selected</span>
                        </span>
                      ) : null}
                    </div>

                    <div className="flex w-full items-baseline justify-between gap-2">
                      <span className="text-base font-semibold text-ink">
                        {candidate.palette.name}
                      </span>
                      <span className="text-xs text-ink-muted">
                        {candidate.palette.subtitle}
                      </span>
                    </div>

                    <div
                      aria-hidden="true"
                      className="flex h-5 w-full overflow-hidden rounded-md border border-ink/10"
                    >
                      {candidate.palette.swatches.map((swatch) => (
                        <span
                          key={`${candidate.palette.id}-${swatch.name}`}
                          title={`${swatch.name} · ${SWATCH_ROLE_LABEL[swatch.role]}`}
                          className="h-full flex-1"
                          style={{ backgroundColor: swatch.hex }}
                        />
                      ))}
                    </div>

                    <p className="text-sm leading-relaxed text-ink">
                      {candidate.explanation}
                    </p>
                  </button>
                );
              })}
            </fieldset>

            {mode === "collapsible" ? (
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <button
                  type="button"
                  onClick={handleConfirmCollapsible}
                  className="inline-flex min-h-11 items-center justify-center rounded-lg bg-accent px-4 py-2 text-sm font-medium text-surface transition-colors hover:bg-ink"
                >
                  {selectedPreviewPalette.id === activePaletteId &&
                  completeAnswers.colorAppetite === activeColorAppetite
                    ? `Keep ${selectedPreviewPalette.name} (selected)`
                    : `Use ${selectedPreviewPalette.name}`}
                </button>
                <p className="text-xs text-ink-muted">
                  Or pick any palette directly below.
                </p>
              </div>
            ) : null}
          </>
        ) : (
          <div className="rounded-lg border border-hairline bg-surface p-4">
            <p className="text-xs text-ink-muted">
              Answer all 6 questions to see your tailored match ({answeredCount}{" "}
              of 6 answered).
            </p>
          </div>
        )}
      </div>
    </div>
  );

  if (mode === "live") {
    return guidePanel;
  }

  const savedRecommendation = savedAnswers
    ? recommendPalette(
        {
          ...savedAnswers,
          colorAppetite: activeColorAppetite,
        },
        tuning,
        wardrobeTrack,
      )
    : null;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <button
          type="button"
          aria-expanded={isOpen}
          aria-controls={panelId}
          onClick={handleToggleOpen}
          className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-hairline bg-surface px-3.5 py-2 text-xs font-medium text-ink transition-colors hover:border-ink/35 hover:bg-surface-muted/60"
        >
          <Compass
            className="h-4 w-4 shrink-0 text-ink-muted"
            aria-hidden="true"
          />
          <span>
            {isOpen
              ? "Hide palette guide"
              : savedAnswers
                ? "Edit palette guide"
                : "Not sure? Find your palette"}
          </span>
        </button>

        {!isOpen && savedRecommendation ? (
          <p className="text-xs text-ink-muted">
            Guide match:{" "}
            <span className="font-medium text-ink">
              {savedRecommendation.primary.palette.name}
            </span>
            {savedRecommendation.isRunnerUpClose ? (
              <>
                {" "}
                · Also close:{" "}
                <span className="font-medium text-ink">
                  {savedRecommendation.runnerUp.palette.name}
                </span>
              </>
            ) : null}
          </p>
        ) : null}
      </div>

      {isOpen ? guidePanel : null}
    </div>
  );
}
