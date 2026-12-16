import type {
  BlackWhiteResult,
  ColorAppetite,
  ColorTemperature,
  ColorValue,
  ContrastLevel,
  EyeColor,
  HairColor,
  LeatherTone,
  SkinDepth,
  Undertone,
} from "../types/wardrobe";

export interface RecommenderOption<T extends string> {
  readonly value: T;
  readonly label: string;
  readonly hint: string;
}

export const SKIN_DEPTH_OPTIONS = [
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
] as const satisfies readonly RecommenderOption<SkinDepth>[];

export const HAIR_COLOR_OPTIONS = [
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
] as const satisfies readonly RecommenderOption<HairColor>[];

export const EYE_COLOR_OPTIONS = [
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
] as const satisfies readonly RecommenderOption<EyeColor>[];

export const UNDERTONE_OPTIONS = [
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
] as const satisfies readonly RecommenderOption<Undertone>[];

export const BLACK_WHITE_OPTIONS = [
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
] as const satisfies readonly RecommenderOption<BlackWhiteResult>[];

export const COLOR_APPETITE_OPTIONS = [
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
] as const satisfies readonly RecommenderOption<ColorAppetite>[];

export const TEMPERATURE_PHRASE = {
  cool: "cool undertones",
  neutral: "balanced neutral coloring",
  warm: "warm undertones",
} as const satisfies Readonly<Record<ColorTemperature, string>>;

export const DEPTH_PHRASE = {
  light: "lighter coloring depth",
  mid: "medium coloring depth",
  dark: "deeper coloring depth",
} as const satisfies Readonly<Record<ColorValue, string>>;

export const CONTRAST_PHRASE = {
  low: "soft low contrast",
  medium: "moderate feature contrast",
  high: "sharp light-against-dark contrast",
} as const satisfies Readonly<Record<ContrastLevel, string>>;

export const DEFAULT_APPETITE_PHRASE = {
  minimal: "a 1-accent neutral rotation",
  balanced: "2 understated accents",
  rich: "3 fuller accent choices",
} as const satisfies Readonly<Record<ColorAppetite, string>>;

export const LEATHER_LABEL = {
  black: "black",
  "dark-brown": "dark brown",
  tan: "tan",
} as const satisfies Readonly<Record<LeatherTone, string>>;
