import { PALETTES, resolvePalette } from "@/data/palettes";
import { DEFAULT_PALETTE_VIBRANCY } from "@/lib/paletteTuning";
import {
  BLACK_WHITE_RESULTS,
  type BlackWhiteResult,
  COLOR_APPETITES,
  type ColorAppetite,
  type ColorChroma,
  type ColorPalette,
  type ColorTemperature,
  type ColorValue,
  type ContrastLevel,
  EYE_COLORS,
  type EyeColor,
  HAIR_COLORS,
  type HairColor,
  type LeatherTone,
  type PaletteMoodTuning,
  type PaletteVibrancy,
  type RecommenderAnswers,
  SKIN_DEPTHS,
  type SkinDepth,
  UNDERTONES,
  type Undertone,
} from "@/types/wardrobe";

export {
  BLACK_WHITE_RESULTS,
  type BlackWhiteResult,
  COLOR_APPETITES,
  type ColorAppetite,
  EYE_COLORS,
  type EyeColor,
  HAIR_COLORS,
  type HairColor,
  type RecommenderAnswers,
  SKIN_DEPTHS,
  type SkinDepth,
  UNDERTONES,
  type Undertone,
};

export interface RecommenderOption<T extends string> {
  readonly value: T;
  readonly label: string;
  readonly hint: string;
}

export const SKIN_DEPTH_OPTIONS: readonly RecommenderOption<SkinDepth>[] = [
  {
    value: "fair",
    label: "Fair / Light",
    hint: "Pale to light ivory or light beige",
  },
  {
    value: "light-medium",
    label: "Light–Medium",
    hint: "Light tan, beige, or light olive",
  },
  {
    value: "medium-tan",
    label: "Medium–Tan",
    hint: "Golden tan, olive, or light-to-medium brown",
  },
  {
    value: "deep",
    label: "Deep / Dark",
    hint: "Rich brown to deep espresso",
  },
];

export const HAIR_COLOR_OPTIONS: readonly RecommenderOption<HairColor>[] = [
  {
    value: "blonde-light",
    label: "Blonde / Light brown",
    hint: "Golden, ash, or light brown",
  },
  {
    value: "red-auburn",
    label: "Red / Auburn / Strawberry",
    hint: "Copper, strawberry blonde, or reddish brown",
  },
  {
    value: "medium-brown",
    label: "Medium brown",
    hint: "Classic chestnut or neutral mid brown",
  },
  {
    value: "dark-black",
    label: "Dark brown / Black",
    hint: "Deep espresso brown to jet black",
  },
  {
    value: "gray-silver",
    label: "Gray / Silver / White",
    hint: "Natural silver, salt-and-pepper, or white",
  },
];

export const EYE_COLOR_OPTIONS: readonly RecommenderOption<EyeColor>[] = [
  {
    value: "bright-light",
    label: "Bright / clear light",
    hint: "Vivid blue, green, or bright hazel that clearly stands out",
  },
  {
    value: "soft-muted",
    label: "Soft / muted light-to-medium",
    hint: "Gray-blue, soft green, muted hazel, or light amber",
  },
  {
    value: "dark-brown",
    label: "Medium to dark brown / black",
    hint: "Warm brown, espresso, or nearly black",
  },
];

export const UNDERTONE_OPTIONS: readonly RecommenderOption<Undertone>[] = [
  {
    value: "cool",
    label: "Silver & cool whites",
    hint: "Silver or steel watches beat gold; cool white or navy looks cleaner than mustard, orange, or camel",
  },
  {
    value: "warm",
    label: "Gold & earthy tones",
    hint: "Gold or brass watches beat silver; cream, olive, or brown looks healthier than stark icy white",
  },
  {
    value: "olive",
    label: "Muted olive / golden-green skin",
    hint: "Skin has a subtle muted green-gold cast; earthy olive, charcoal, or rust beats bright pastels",
  },
  {
    value: "neutral",
    label: "Either works / not sure",
    hint: "Both silver and gold look fine, and neither crisp white nor cream looks obviously off",
  },
];

export const BLACK_WHITE_OPTIONS: readonly RecommenderOption<BlackWhiteResult>[] =
  [
    {
      value: "sharp",
      label: "Sharp & effortless",
      hint: "Pure black and stark optic white flatter me easily",
    },
    {
      value: "harsh",
      label: "A bit harsh",
      hint: "Softer darks (navy, charcoal, espresso) and off-white/cream look better",
    },
    {
      value: "unsure",
      label: "Not sure",
      hint: "Haven't noticed a clear difference either way",
    },
  ];

export const COLOR_APPETITE_OPTIONS: readonly RecommenderOption<ColorAppetite>[] =
  [
    {
      value: "minimal",
      label: "Mostly neutrals",
      hint: "Calm, streamlined closet anchored in neutrals",
    },
    {
      value: "balanced",
      label: "A few colors",
      hint: "Easy everyday variety—a neutral base balanced with easygoing color",
    },
    {
      value: "rich",
      label: "More color",
      hint: "A fuller color rotation across tops and layers that still mixes cleanly",
    },
  ];

export interface DerivedColorProfile {
  readonly temperature: ColorTemperature;
  readonly isOlive: boolean;
  /** Neutral undertone leaning warm via red-auburn hair — kept soft so cool palettes stay close runner-ups. */
  readonly isWarmLeaningNeutral: boolean;
  readonly depth: ColorValue;
  readonly contrast: ContrastLevel;
  readonly chroma: ColorChroma;
}

export interface ScoredPalette {
  readonly palette: ColorPalette;
  readonly score: number;
  readonly maxScore: number;
}

export interface PaletteRecommendation {
  readonly derivedProfile: DerivedColorProfile;
  readonly colorAppetite: ColorAppetite;
  readonly primary: ScoredPalette;
  readonly runnerUp: ScoredPalette;
  readonly isRunnerUpClose: boolean;
  readonly explanation: string;
  readonly runnerUpExplanation: string;
}

export const MAX_RECOMMENDER_SCORE = 21;
export const CLOSE_RUNNER_UP_DELTA = 3;

const SKIN_LIGHTNESS: Record<SkinDepth, number> = {
  fair: 0,
  "light-medium": 1,
  "medium-tan": 2,
  deep: 3,
};

const HAIR_LIGHTNESS: Record<HairColor, number> = {
  "gray-silver": 0,
  "blonde-light": 0.5,
  "red-auburn": 1.2,
  "medium-brown": 1.8,
  "dark-black": 3.0,
};

const EYE_LIGHTNESS: Record<EyeColor, number> = {
  "bright-light": 0.5,
  "soft-muted": 1.3,
  "dark-brown": 2.8,
};

const CONTRAST_RANK: Record<ContrastLevel, number> = {
  low: 0,
  medium: 1,
  high: 2,
};

const DEPTH_RANK: Record<ColorValue, number> = {
  light: 0,
  mid: 1,
  dark: 2,
};

const CHROMA_RANK: Record<ColorChroma, number> = {
  muted: 0,
  balanced: 1,
  clear: 2,
};

const TEMPERATURE_PHRASE: Record<ColorTemperature, string> = {
  cool: "cool undertones",
  neutral: "balanced neutral coloring",
  warm: "warm undertones",
};

const DEPTH_PHRASE: Record<ColorValue, string> = {
  light: "lighter coloring depth",
  mid: "medium coloring depth",
  dark: "deeper coloring depth",
};

const CONTRAST_PHRASE: Record<ContrastLevel, string> = {
  low: "soft low contrast",
  medium: "moderate feature contrast",
  high: "sharp light-against-dark contrast",
};

const DEFAULT_APPETITE_PHRASE: Record<ColorAppetite, string> = {
  minimal: "a 1-accent neutral rotation",
  balanced: "2 understated accents",
  rich: "3 fuller accent choices",
};

function describeResolvedAccents(
  palette: ColorPalette,
  colorAppetite: ColorAppetite,
  vibrancy: PaletteVibrancy,
): string {
  if (vibrancy === DEFAULT_PALETTE_VIBRANCY) {
    return DEFAULT_APPETITE_PHRASE[colorAppetite];
  }

  const accentSwatches = palette.swatches.filter(
    (swatch) => swatch.role === "accent",
  );
  const totalCount = accentSwatches.length;
  const statementCount = accentSwatches.filter(
    (swatch) => swatch.isStatement === true,
  ).length;

  if (statementCount > 0) {
    if (statementCount === totalCount) {
      return statementCount === 1
        ? "a bright statement accent"
        : `${statementCount} bright statement accents`;
    }
    const statementWord = statementCount === 1 ? "accent" : "accents";
    return `${totalCount} accents including ${statementCount} bright statement ${statementWord}`;
  }

  if (totalCount === 1) {
    return "a 1-accent rotation";
  }
  return `${totalCount} accent choices`;
}

const LEATHER_LABEL: Record<LeatherTone, string> = {
  black: "black",
  "dark-brown": "dark brown",
  tan: "tan",
};

interface RankedEntry {
  readonly index: number;
  readonly palette: ColorPalette;
  readonly score: number;
  readonly tScore: number;
  readonly dScore: number;
  readonly kScore: number;
  readonly cScore: number;
}

/** Derives biological Munsell dimensions (temperature, depth, facial contrast, chroma) from Q1-Q5. */
export function deriveColorProfile(
  answers: Omit<RecommenderAnswers, "colorAppetite">,
): DerivedColorProfile {
  const skin = SKIN_LIGHTNESS[answers.skinDepth];
  const hair = HAIR_LIGHTNESS[answers.hairColor];
  const eyes = EYE_LIGHTNESS[answers.eyeColor];

  let temperature: ColorTemperature = "neutral";
  let isOlive = false;
  let isWarmLeaningNeutral = false;
  if (answers.undertone === "cool") {
    temperature = "cool";
  } else if (answers.undertone === "warm") {
    temperature = "warm";
  } else if (answers.undertone === "olive") {
    temperature = "warm";
    isOlive = true;
  } else if (answers.hairColor === "red-auburn") {
    temperature = "warm";
    isWarmLeaningNeutral = true;
  } else if (answers.hairColor === "gray-silver") {
    temperature = "cool";
  }

  const weightedDepth = 0.52 * skin + 0.33 * hair + 0.15 * eyes;
  let depth: ColorValue = "mid";
  if (weightedDepth <= 0.85) {
    depth = "light";
  } else if (weightedDepth >= 2.2) {
    depth = "dark";
  }

  const skinHairGap = Math.abs(skin - hair);
  const spread = Math.max(skin, hair, eyes) - Math.min(skin, hair, eyes);
  let contrastScore = skinHairGap * 0.75 + spread * 0.25;
  if (
    answers.eyeColor === "bright-light" &&
    (hair >= 3.0 || answers.blackWhiteTest === "sharp")
  ) {
    contrastScore += 0.35;
  }
  if (answers.blackWhiteTest === "sharp") {
    contrastScore += 0.45;
  } else if (answers.blackWhiteTest === "harsh") {
    contrastScore -= 0.3;
  }

  let contrast: ContrastLevel = "medium";
  if (contrastScore < 0.95) {
    contrast = "low";
  } else if (contrastScore >= 1.95) {
    contrast = "high";
  }

  if (
    answers.skinDepth === "deep" &&
    answers.hairColor === "dark-black" &&
    answers.blackWhiteTest === "sharp"
  ) {
    contrast = "high";
  }

  let chromaScore = 1;
  if (answers.blackWhiteTest === "sharp") {
    chromaScore += 1;
  } else if (answers.blackWhiteTest === "harsh") {
    chromaScore -= 1;
  }
  if (answers.eyeColor === "bright-light") {
    chromaScore += 0.5;
  } else if (answers.eyeColor === "soft-muted") {
    chromaScore -= 0.5;
  }
  if (isOlive) {
    chromaScore -= 0.5;
  }

  let chroma: ColorChroma = "balanced";
  if (chromaScore <= 0.5) {
    chroma = "muted";
  } else if (chromaScore >= 1.75) {
    chroma = "clear";
  }

  return {
    temperature,
    isOlive,
    isWarmLeaningNeutral,
    depth,
    contrast,
    chroma,
  };
}

function scoreOrdinalDistance(
  distance: number,
  exactPoints: number,
  adjacentPoints: number,
): number {
  if (distance === 0) {
    return exactPoints;
  }
  if (distance === 1) {
    return adjacentPoints;
  }
  return 0;
}

function scorePalette(
  palette: ColorPalette,
  derived: DerivedColorProfile,
  answers: RecommenderAnswers,
  index: number,
): RankedEntry {
  const { characteristics } = palette;

  let tScore = 0;
  if (derived.temperature === "neutral") {
    tScore = characteristics.temperature === "cool" ? 4 : 3;
  } else if (derived.isOlive) {
    const highContrastCoolOlive =
      answers.hairColor === "dark-black" && answers.blackWhiteTest === "sharp";
    tScore =
      characteristics.temperature === "warm"
        ? highContrastCoolOlive
          ? 4
          : 5
        : highContrastCoolOlive
          ? 4
          : 3;
  } else if (derived.isWarmLeaningNeutral) {
    tScore = characteristics.temperature === "warm" ? 5 : 3;
  } else {
    tScore = characteristics.temperature === derived.temperature ? 6 : 0;
  }

  const dDist = Math.abs(
    DEPTH_RANK[derived.depth] - DEPTH_RANK[characteristics.depth],
  );
  let dScore = scoreOrdinalDistance(dDist, 6, 2);
  if (answers.skinDepth === "deep" && characteristics.depth === "light") {
    dScore -= 5;
  }
  if (
    answers.skinDepth === "fair" &&
    answers.hairColor === "blonde-light" &&
    characteristics.depth === "dark"
  ) {
    dScore -= 3;
  }
  if (
    characteristics.chroma === "clear" &&
    characteristics.depth === "dark" &&
    answers.hairColor === "dark-black" &&
    derived.contrast === "high" &&
    derived.depth === "mid"
  ) {
    dScore = 5;
  }

  const cDist = Math.abs(
    CONTRAST_RANK[derived.contrast] - CONTRAST_RANK[characteristics.contrast],
  );
  const cScore = scoreOrdinalDistance(cDist, 4, 2);

  const kDist = Math.abs(
    CHROMA_RANK[derived.chroma] - CHROMA_RANK[characteristics.chroma],
  );
  let kScore = scoreOrdinalDistance(kDist, 4, 2);
  if (
    answers.blackWhiteTest === "harsh" &&
    characteristics.chroma === "clear"
  ) {
    kScore -= 3;
  }
  if (
    answers.blackWhiteTest === "sharp" &&
    characteristics.chroma === "clear" &&
    (dDist === 0 || characteristics.depth === "dark")
  ) {
    kScore += 1;
  }

  return {
    index,
    palette,
    score: tScore + dScore + cScore + kScore,
    tScore,
    dScore,
    kScore,
    cScore,
  };
}

function formatEnglishList(items: readonly string[]): string {
  if (items.length === 0) {
    return "";
  }
  if (items.length === 1) {
    return items[0] ?? "";
  }
  if (items.length === 2) {
    return `${items[0]} and ${items[1]}`;
  }
  return `${items.slice(0, -1).join(", ")}, and ${items[items.length - 1]}`;
}

function buildExplanation(
  palette: ColorPalette,
  derived: DerivedColorProfile,
  colorAppetite: ColorAppetite,
  vibrancy: PaletteVibrancy = DEFAULT_PALETTE_VIBRANCY,
): string {
  const { characteristics } = palette;
  const tempPhrase = derived.isOlive
    ? "olive-friendly muted tones"
    : TEMPERATURE_PHRASE[characteristics.temperature];

  const appetitePhrase = describeResolvedAccents(
    palette,
    colorAppetite,
    vibrancy,
  );
  const firstSentence = `${palette.name} matches ${tempPhrase}, ${DEPTH_PHRASE[characteristics.depth]}, and ${CONTRAST_PHRASE[characteristics.contrast]} with ${appetitePhrase}.`;

  const anchorSummary = formatEnglishList(palette.anchors.slice(0, 3));
  const leatherSummary = LEATHER_LABEL[characteristics.leatherTone];
  const accentSummary =
    palette.accents.length === 1
      ? `a single ${palette.accents[0]} accent`
      : `${formatEnglishList(palette.accents)} accents`;

  const secondSentence = `In your closet, it centers on ${anchorSummary} staples, ${leatherSummary} leather, and ${accentSummary}.`;

  return `${firstSentence} ${secondSentence}`;
}

/** Deterministically derives personal coloring dimensions and matches them to the 8 biological palettes + accent appetite. */
export function recommendPalette(
  answers: RecommenderAnswers,
  tuning?: PaletteMoodTuning,
): PaletteRecommendation {
  if (PALETTES.length < 2) {
    throw new Error(
      "Expected at least two curated palettes for recommendation.",
    );
  }

  const derivedProfile = deriveColorProfile(answers);
  const ranked = PALETTES.map((palette, index) =>
    scorePalette(palette, derivedProfile, answers, index),
  ).sort((left, right) => {
    if (right.score !== left.score) {
      return right.score - left.score;
    }
    if (right.tScore !== left.tScore) {
      return right.tScore - left.tScore;
    }
    if (right.dScore !== left.dScore) {
      return right.dScore - left.dScore;
    }
    if (right.kScore !== left.kScore) {
      return right.kScore - left.kScore;
    }
    if (right.cScore !== left.cScore) {
      return right.cScore - left.cScore;
    }
    return left.index - right.index;
  });

  const top = ranked[0];
  const second = ranked[1];
  if (!top || !second) {
    throw new Error("Failed to rank curated palettes.");
  }

  const resolvedPrimary = resolvePalette(
    top.palette.id,
    answers.colorAppetite,
    tuning,
  );
  const resolvedRunnerUp = resolvePalette(
    second.palette.id,
    answers.colorAppetite,
    tuning,
  );

  const resolvedVibrancy = tuning?.vibrancy ?? DEFAULT_PALETTE_VIBRANCY;

  return {
    derivedProfile,
    colorAppetite: answers.colorAppetite,
    primary: {
      palette: resolvedPrimary,
      score: top.score,
      maxScore: MAX_RECOMMENDER_SCORE,
    },
    runnerUp: {
      palette: resolvedRunnerUp,
      score: second.score,
      maxScore: MAX_RECOMMENDER_SCORE,
    },
    isRunnerUpClose: top.score - second.score <= CLOSE_RUNNER_UP_DELTA,
    explanation: buildExplanation(
      resolvedPrimary,
      derivedProfile,
      answers.colorAppetite,
      resolvedVibrancy,
    ),
    runnerUpExplanation: buildExplanation(
      resolvedRunnerUp,
      derivedProfile,
      answers.colorAppetite,
      resolvedVibrancy,
    ),
  };
}
