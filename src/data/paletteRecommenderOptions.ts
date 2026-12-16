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
import type { OptionCopy } from "./routineOptions";

export const SKIN_DEPTH_OPTION_BY_VALUE = {
  fair: {
    label: "Fair / Light",
    hint: "Pale to light ivory or light beige",
  },
  "light-medium": {
    label: "Light–Medium",
    hint: "Light tan, beige, or light olive",
  },
  "medium-tan": {
    label: "Medium–Tan",
    hint: "Golden tan, olive, or light-to-medium brown",
  },
  deep: {
    label: "Deep / Dark",
    hint: "Rich brown to deep espresso",
  },
} as const satisfies Readonly<Record<SkinDepth, OptionCopy>>;

export const HAIR_COLOR_OPTION_BY_VALUE = {
  "blonde-light": {
    label: "Blonde / Light brown",
    hint: "Golden, ash, or light brown",
  },
  "red-auburn": {
    label: "Red / Auburn / Strawberry",
    hint: "Copper, strawberry blonde, or reddish brown",
  },
  "medium-brown": {
    label: "Medium brown",
    hint: "Classic chestnut or neutral mid brown",
  },
  "dark-black": {
    label: "Dark brown / Black",
    hint: "Deep espresso brown to jet black",
  },
  "gray-silver": {
    label: "Gray / Silver / White",
    hint: "Natural silver, salt-and-pepper, or white",
  },
} as const satisfies Readonly<Record<HairColor, OptionCopy>>;

export const EYE_COLOR_OPTION_BY_VALUE = {
  "bright-light": {
    label: "Bright / clear light",
    hint: "Vivid blue, green, or bright hazel that clearly stands out",
  },
  "soft-muted": {
    label: "Soft / muted light-to-medium",
    hint: "Gray-blue, soft green, muted hazel, or light amber",
  },
  "dark-brown": {
    label: "Medium to dark brown / black",
    hint: "Warm brown, espresso, or nearly black",
  },
} as const satisfies Readonly<Record<EyeColor, OptionCopy>>;

export const UNDERTONE_OPTION_BY_VALUE = {
  cool: {
    label: "Silver & cool whites",
    hint: "Silver or steel watches beat gold; cool white or navy looks cleaner than mustard, orange, or camel",
  },
  warm: {
    label: "Gold & earthy tones",
    hint: "Gold or brass watches beat silver; cream, olive, or brown looks healthier than stark icy white",
  },
  olive: {
    label: "Muted olive / golden-green skin",
    hint: "Skin has a subtle muted green-gold cast; earthy olive, charcoal, or rust beats bright pastels",
  },
  neutral: {
    label: "Either works / not sure",
    hint: "Both silver and gold look fine, and neither crisp white nor cream looks obviously off",
  },
} as const satisfies Readonly<Record<Undertone, OptionCopy>>;

export const BLACK_WHITE_OPTION_BY_VALUE = {
  sharp: {
    label: "Sharp & effortless",
    hint: "Pure black and stark optic white flatter me easily",
  },
  harsh: {
    label: "A bit harsh",
    hint: "Softer darks (navy, charcoal, espresso) and off-white/cream look better",
  },
  unsure: {
    label: "Not sure",
    hint: "Haven't noticed a clear difference either way",
  },
} as const satisfies Readonly<Record<BlackWhiteResult, OptionCopy>>;

export const COLOR_APPETITE_OPTION_BY_VALUE = {
  minimal: {
    label: "Mostly neutrals",
    hint: "Calm, streamlined closet anchored in neutrals",
  },
  balanced: {
    label: "A few colors",
    hint: "Easy everyday variety—a neutral base balanced with easygoing color",
  },
  rich: {
    label: "More color",
    hint: "A fuller color rotation across tops and layers that still mixes cleanly",
  },
} as const satisfies Readonly<Record<ColorAppetite, OptionCopy>>;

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
