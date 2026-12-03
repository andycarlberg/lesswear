import type {
  ColorChroma,
  ColorTemperature,
  ColorValue,
} from "../types/wardrobe";

export interface CatalogSwatch {
  readonly name: string;
  readonly hex: string;
  readonly temperature: ColorTemperature;
  readonly value: ColorValue;
  readonly chroma: ColorChroma;
}

/**
 * Curated, store-recognizable garment swatches tagged with Munsell color axes
 * (temperature, value, chroma). Palettes assemble from these authoritative entries.
 */
export const SWATCH_CATALOG = {
  navy: {
    name: "Navy",
    hex: "#1E2A3A",
    temperature: "cool",
    value: "dark",
    chroma: "balanced",
  },
  charcoal: {
    name: "Charcoal",
    hex: "#363B40",
    temperature: "neutral",
    value: "dark",
    chroma: "muted",
  },
  black: {
    name: "Black",
    hex: "#1C1E21",
    temperature: "neutral",
    value: "dark",
    chroma: "clear",
  },
  "cool-olive": {
    name: "Olive",
    hex: "#555D4D",
    temperature: "cool",
    value: "mid",
    chroma: "muted",
  },
  "warm-olive": {
    name: "Olive",
    hex: "#5D6142",
    temperature: "warm",
    value: "mid",
    chroma: "muted",
  },
  "dark-brown": {
    name: "Dark Brown",
    hex: "#4A372D",
    temperature: "neutral",
    value: "dark",
    chroma: "muted",
  },
  "chocolate-brown": {
    name: "Chocolate Brown",
    hex: "#483226",
    temperature: "warm",
    value: "dark",
    chroma: "balanced",
  },
  espresso: {
    name: "Espresso",
    hex: "#3B261D",
    temperature: "warm",
    value: "dark",
    chroma: "balanced",
  },
  "dark-indigo": {
    name: "Dark Indigo",
    hex: "#2B3648",
    temperature: "cool",
    value: "dark",
    chroma: "muted",
  },
  "slate-blue": {
    name: "Slate Blue",
    hex: "#43607B",
    temperature: "cool",
    value: "mid",
    chroma: "muted",
  },
  khaki: {
    name: "Khaki",
    hex: "#A99573",
    temperature: "warm",
    value: "mid",
    chroma: "muted",
  },
  camel: {
    name: "Camel",
    hex: "#B58958",
    temperature: "warm",
    value: "mid",
    chroma: "balanced",
  },
  tan: {
    name: "Tan",
    hex: "#946D46",
    temperature: "warm",
    value: "mid",
    chroma: "balanced",
  },
  sand: {
    name: "Sand",
    hex: "#CFC0A6",
    temperature: "warm",
    value: "light",
    chroma: "muted",
  },
  taupe: {
    name: "Taupe",
    hex: "#83766B",
    temperature: "neutral",
    value: "mid",
    chroma: "muted",
  },
  "soft-white": {
    name: "Soft White",
    hex: "#EFEDE8",
    temperature: "neutral",
    value: "light",
    chroma: "muted",
  },
  "crisp-white": {
    name: "Crisp White",
    hex: "#F4F4F0",
    temperature: "cool",
    value: "light",
    chroma: "clear",
  },
  white: {
    name: "White",
    hex: "#F2F1ED",
    temperature: "neutral",
    value: "light",
    chroma: "balanced",
  },
  cream: {
    name: "Cream",
    hex: "#EAE2D0",
    temperature: "warm",
    value: "light",
    chroma: "muted",
  },
  ivory: {
    name: "Ivory",
    hex: "#F3EFE4",
    temperature: "warm",
    value: "light",
    chroma: "balanced",
  },
  "off-white": {
    name: "Off-White",
    hex: "#F4F1EA",
    temperature: "warm",
    value: "light",
    chroma: "muted",
  },
  stone: {
    name: "Stone",
    hex: "#B9B8B2",
    temperature: "neutral",
    value: "light",
    chroma: "muted",
  },
  "light-gray": {
    name: "Light Gray",
    hex: "#9FA6AD",
    temperature: "cool",
    value: "light",
    chroma: "muted",
  },
  "warm-gray": {
    name: "Warm Gray",
    hex: "#ABA49A",
    temperature: "warm",
    value: "light",
    chroma: "muted",
  },
  "light-blue": {
    name: "Light Blue",
    hex: "#A8BED1",
    temperature: "cool",
    value: "light",
    chroma: "balanced",
  },
  "sky-blue": {
    name: "Sky Blue",
    hex: "#93B6D0",
    temperature: "cool",
    value: "light",
    chroma: "balanced",
  },
  "dusty-blue": {
    name: "Dusty Blue",
    hex: "#7B9DBB",
    temperature: "cool",
    value: "light",
    chroma: "muted",
  },
  "chambray-blue": {
    name: "Chambray Blue",
    hex: "#7A94A8",
    temperature: "cool",
    value: "mid",
    chroma: "muted",
  },
  "pine-green": {
    name: "Pine Green",
    hex: "#314E43",
    temperature: "cool",
    value: "dark",
    chroma: "muted",
  },
  "forest-green": {
    name: "Forest Green",
    hex: "#2F4938",
    temperature: "warm",
    value: "dark",
    chroma: "balanced",
  },
  sage: {
    name: "Sage",
    hex: "#778F76",
    temperature: "neutral",
    value: "mid",
    chroma: "muted",
  },
  burgundy: {
    name: "Burgundy",
    hex: "#6B3442",
    temperature: "cool",
    value: "dark",
    chroma: "balanced",
  },
  emerald: {
    name: "Emerald",
    hex: "#295C46",
    temperature: "cool",
    value: "dark",
    chroma: "clear",
  },
  "royal-blue": {
    name: "Royal Blue",
    hex: "#2D5182",
    temperature: "cool",
    value: "dark",
    chroma: "clear",
  },
  terracotta: {
    name: "Terracotta",
    hex: "#B3644B",
    temperature: "warm",
    value: "mid",
    chroma: "balanced",
  },
  rust: {
    name: "Rust",
    hex: "#9E4B32",
    temperature: "warm",
    value: "mid",
    chroma: "balanced",
  },
  mustard: {
    name: "Mustard",
    hex: "#B88B3A",
    temperature: "warm",
    value: "mid",
    chroma: "balanced",
  },
  amber: {
    name: "Amber",
    hex: "#C48224",
    temperature: "warm",
    value: "mid",
    chroma: "clear",
  },
  "dusty-teal": {
    name: "Dusty Teal",
    hex: "#4A7577",
    temperature: "cool",
    value: "mid",
    chroma: "muted",
  },
  "deep-teal": {
    name: "Deep Teal",
    hex: "#245E66",
    temperature: "cool",
    value: "dark",
    chroma: "balanced",
  },
  teal: {
    name: "Teal",
    hex: "#36767B",
    temperature: "cool",
    value: "mid",
    chroma: "balanced",
  },
  plum: {
    name: "Plum",
    hex: "#6D4960",
    temperature: "cool",
    value: "dark",
    chroma: "muted",
  },
} as const satisfies Record<string, CatalogSwatch>;

export type SwatchId = keyof typeof SWATCH_CATALOG;

export const SWATCH_CATALOG_LIST: readonly CatalogSwatch[] =
  Object.values(SWATCH_CATALOG);

export function getCatalogSwatch(id: SwatchId): CatalogSwatch {
  return SWATCH_CATALOG[id];
}
