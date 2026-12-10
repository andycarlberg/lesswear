import {
  BLACK_WHITE_RESULTS,
  CLIMATES,
  COLOR_APPETITES,
  type ColorAppetite,
  DRESS_TIERS,
  EYE_COLORS,
  HAIR_COLORS,
  PALETTE_HARMONIES,
  PALETTE_IDS,
  PALETTE_VIBRANCIES,
  type PaletteHarmony,
  type PaletteId,
  type PaletteVibrancy,
  type RecommenderAnswers,
  SKIN_DEPTHS,
  type StarterRoutine,
  TIER_COVERAGES,
  UNDERTONES,
  WARDROBE_TRACKS,
  type WardrobeTrack,
} from "@/types/wardrobe";

export const ONBOARDING_DRAFT_KEY = "lesswear:onboarding-draft";
export const ONBOARDING_DRAFT_RESET_KEY = "lesswear:onboarding-draft-reset";

export type OnboardingRecommenderDraft = {
  readonly [K in keyof RecommenderAnswers]?: RecommenderAnswers[K] | undefined;
};

export interface OnboardingDraft {
  readonly step: "palette" | "routine";
  readonly paletteMode: "recommend" | "browse";
  readonly selectedTrack: WardrobeTrack;
  readonly selectedPaletteId: PaletteId;
  readonly selectedColorAppetite: ColorAppetite;
  readonly selectedVibrancy: PaletteVibrancy;
  readonly selectedHarmony: PaletteHarmony;
  readonly recommenderDraft: OnboardingRecommenderDraft;
  readonly routine: StarterRoutine;
}

function isOneOf<T extends string>(
  value: unknown,
  allowed: readonly T[],
): value is T {
  return (
    typeof value === "string" && (allowed as readonly string[]).includes(value)
  );
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseRecommenderDraft(
  value: unknown,
): OnboardingRecommenderDraft | null {
  if (!isPlainRecord(value)) {
    return null;
  }

  const parsed: {
    skinDepth?: RecommenderAnswers["skinDepth"];
    hairColor?: RecommenderAnswers["hairColor"];
    eyeColor?: RecommenderAnswers["eyeColor"];
    undertone?: RecommenderAnswers["undertone"];
    blackWhiteTest?: RecommenderAnswers["blackWhiteTest"];
    colorAppetite?: RecommenderAnswers["colorAppetite"];
  } = {};

  if (value.skinDepth !== undefined) {
    if (!isOneOf(value.skinDepth, SKIN_DEPTHS)) return null;
    parsed.skinDepth = value.skinDepth;
  }
  if (value.hairColor !== undefined) {
    if (!isOneOf(value.hairColor, HAIR_COLORS)) return null;
    parsed.hairColor = value.hairColor;
  }
  if (value.eyeColor !== undefined) {
    if (!isOneOf(value.eyeColor, EYE_COLORS)) return null;
    parsed.eyeColor = value.eyeColor;
  }
  if (value.undertone !== undefined) {
    if (!isOneOf(value.undertone, UNDERTONES)) return null;
    parsed.undertone = value.undertone;
  }
  if (value.blackWhiteTest !== undefined) {
    if (!isOneOf(value.blackWhiteTest, BLACK_WHITE_RESULTS)) return null;
    parsed.blackWhiteTest = value.blackWhiteTest;
  }
  if (value.colorAppetite !== undefined) {
    if (!isOneOf(value.colorAppetite, COLOR_APPETITES)) return null;
    parsed.colorAppetite = value.colorAppetite;
  }

  return parsed;
}

function parseRoutine(value: unknown): StarterRoutine | null {
  if (!isPlainRecord(value) || !isOneOf(value.climate, CLIMATES)) {
    return null;
  }
  if (!isPlainRecord(value.coverage)) {
    return null;
  }

  const coverage: Partial<
    Record<(typeof DRESS_TIERS)[number], (typeof TIER_COVERAGES)[number]>
  > = {};
  for (const tier of DRESS_TIERS) {
    const tierValue = value.coverage[tier];
    if (!isOneOf(tierValue, TIER_COVERAGES)) {
      return null;
    }
    coverage[tier] = tierValue;
  }

  return {
    climate: value.climate,
    coverage: coverage as StarterRoutine["coverage"],
  };
}

function getSessionStorage(): Storage | null {
  if (typeof window === "undefined") {
    return null;
  }
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

function getLocalStorage(): Storage | null {
  if (typeof window === "undefined") {
    return null;
  }
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function readDraftResetEpoch(): string | null {
  const storage = getLocalStorage();
  if (!storage) {
    return null;
  }
  try {
    return storage.getItem(ONBOARDING_DRAFT_RESET_KEY);
  } catch {
    return null;
  }
}

/** Records a new cross-tab reset marker so pre-reset drafts in other tabs are ignored. */
export function markOnboardingDraftReset(): void {
  const storage = getLocalStorage();
  if (!storage) {
    return;
  }
  try {
    storage.setItem(
      ONBOARDING_DRAFT_RESET_KEY,
      `${Date.now()}-${Math.random().toString(36).slice(2)}`,
    );
  } catch {
    // Ignore storage quota or private-mode errors.
  }
}

/** Loads and validates an in-progress onboarding draft from sessionStorage. */
export function loadOnboardingDraft(): OnboardingDraft | null {
  const storage = getSessionStorage();
  if (!storage) {
    return null;
  }

  try {
    const raw = storage.getItem(ONBOARDING_DRAFT_KEY);
    if (!raw) {
      return null;
    }
    const parsed: unknown = JSON.parse(raw);
    if (!isPlainRecord(parsed)) {
      return null;
    }

    const currentEpoch = readDraftResetEpoch();
    const draftEpoch =
      typeof parsed.resetEpoch === "string" ? parsed.resetEpoch : null;
    if (draftEpoch !== currentEpoch) {
      clearOnboardingDraft();
      return null;
    }

    if (parsed.step !== "palette" && parsed.step !== "routine") {
      return null;
    }
    if (parsed.paletteMode !== "recommend" && parsed.paletteMode !== "browse") {
      return null;
    }
    if (
      !isOneOf(parsed.selectedTrack, WARDROBE_TRACKS) ||
      !isOneOf(parsed.selectedPaletteId, PALETTE_IDS) ||
      !isOneOf(parsed.selectedColorAppetite, COLOR_APPETITES) ||
      !isOneOf(parsed.selectedVibrancy, PALETTE_VIBRANCIES) ||
      !isOneOf(parsed.selectedHarmony, PALETTE_HARMONIES)
    ) {
      return null;
    }

    const recommenderDraft = parseRecommenderDraft(parsed.recommenderDraft);
    const routine = parseRoutine(parsed.routine);
    if (!recommenderDraft || !routine) {
      return null;
    }

    return {
      step: parsed.step,
      paletteMode: parsed.paletteMode,
      selectedTrack: parsed.selectedTrack,
      selectedPaletteId: parsed.selectedPaletteId,
      selectedColorAppetite: parsed.selectedColorAppetite,
      selectedVibrancy: parsed.selectedVibrancy,
      selectedHarmony: parsed.selectedHarmony,
      recommenderDraft,
      routine,
    };
  } catch {
    return null;
  }
}

/** Best-effort persistence of in-progress onboarding choices in sessionStorage. */
export function saveOnboardingDraft(draft: OnboardingDraft): void {
  const storage = getSessionStorage();
  if (!storage) {
    return;
  }
  try {
    storage.setItem(
      ONBOARDING_DRAFT_KEY,
      JSON.stringify({
        ...draft,
        resetEpoch: readDraftResetEpoch(),
      }),
    );
  } catch {
    // Ignore storage quota or private-mode errors for non-critical draft state.
  }
}

/** Removes any saved onboarding draft from sessionStorage. */
export function clearOnboardingDraft(): void {
  const storage = getSessionStorage();
  if (!storage) {
    return;
  }
  try {
    storage.removeItem(ONBOARDING_DRAFT_KEY);
  } catch {
    // Ignore best-effort cleanup failure.
  }
}
