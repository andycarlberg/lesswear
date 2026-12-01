import type {
  ColorPalette,
  ColorSwatch,
  PaletteId,
  SwatchRole,
} from "../types/wardrobe";

type SwatchTuple = readonly [name: string, hex: string];

interface PaletteDefinition {
  readonly id: PaletteId;
  readonly name: string;
  readonly subtitle: string;
  readonly anchors: readonly SwatchTuple[];
  readonly topsAndLayers: readonly SwatchTuple[];
  readonly accents: readonly SwatchTuple[];
  readonly avoid: readonly string[];
}

function toSwatches(
  entries: readonly SwatchTuple[],
  role: SwatchRole,
): readonly ColorSwatch[] {
  return entries.map(([name, hex]) => ({ name, hex, role }));
}

function createPalette(definition: PaletteDefinition): ColorPalette {
  const anchorSwatches = toSwatches(definition.anchors, "anchor");
  const topSwatches = toSwatches(definition.topsAndLayers, "top");
  const accentSwatches = toSwatches(definition.accents, "accent");

  return {
    id: definition.id,
    name: definition.name,
    subtitle: definition.subtitle,
    anchors: anchorSwatches.map((swatch) => swatch.name),
    topsAndLayers: topSwatches.map((swatch) => swatch.name),
    accents: accentSwatches.map((swatch) => swatch.name),
    avoid: definition.avoid,
    swatches: [...anchorSwatches, ...topSwatches, ...accentSwatches],
  };
}

const COOL_NEUTRAL = createPalette({
  id: "cool-neutral",
  name: "Cool-Neutral",
  subtitle: "Low–Med Contrast",
  anchors: [
    ["Midnight Navy", "#1E2A3A"],
    ["Charcoal", "#363B40"],
    ["Dark Indigo", "#263347"],
    ["Cool Olive", "#555D4D"],
    ["Cool Stone", "#8E9294"],
    ["Dark Brown Leather", "#4A372D"],
  ],
  topsAndLayers: [
    ["Light Blue", "#A8BED1"],
    ["Slate Blue", "#5B738B"],
    ["Sage", "#8A9B87"],
    ["Pine Green", "#314E43"],
    ["Dove Gray", "#C3C7C9"],
    ["Soft White", "#EFEDE8"],
  ],
  accents: [
    ["Muted Plum", "#664D5E"],
    ["Cool Burgundy", "#6B3442"],
    ["Dusty Teal", "#4A7577"],
  ],
  avoid: ["Stark Optic White", "Jet Black", "Warm Rust/Mustard/Camel", "Neons"],
});

const WARM_EARTH = createPalette({
  id: "warm-earth",
  name: "Warm-Earth",
  subtitle: "Low–Med Contrast",
  anchors: [
    ["Chocolate Brown", "#483226"],
    ["Olive", "#5D6142"],
    ["Warm Khaki", "#A99573"],
    ["Dark Indigo", "#2B3648"],
    ["Warm Charcoal", "#433F3C"],
  ],
  topsAndLayers: [
    ["Cream/Ecru", "#EAE2D0"],
    ["Oatmeal", "#D5CBB8"],
    ["Forest Green", "#2F4938"],
    ["Chambray", "#7A94A8"],
    ["Terracotta", "#B3644B"],
  ],
  accents: [
    ["Rust", "#9E4B32"],
    ["Mustard", "#B88B3A"],
    ["Warm Burgundy", "#743536"],
  ],
  avoid: ["Stark Optic White", "Icy Pastels", "Jet Black", "Neons"],
});

const HIGH_CONTRAST = createPalette({
  id: "high-contrast",
  name: "High-Contrast Classic",
  subtitle: "High Contrast",
  anchors: [
    ["Black", "#1C1E21"],
    ["Charcoal", "#383C42"],
    ["Dark Navy", "#1D293B"],
    ["Raw Indigo", "#222E46"],
  ],
  topsAndLayers: [
    ["Crisp White", "#F4F4F0"],
    ["Slate", "#66727E"],
    ["Light Blue", "#B0C6DA"],
    ["Mid-Gray", "#888D92"],
  ],
  accents: [
    ["Burgundy", "#6F2B38"],
    ["Emerald", "#295C46"],
    ["Cobalt", "#2D5182"],
  ],
  avoid: ["Muddy Browns", "Washed-Out Pastels"],
});

const MONOCHROME = createPalette({
  id: "monochrome",
  name: "Minimalist Monochrome",
  subtitle: "Tonal Monochrome",
  anchors: [
    ["Black", "#1C1E21"],
    ["Charcoal", "#393C40"],
    ["Mid-Gray", "#7E8287"],
    ["Navy", "#242F40"],
  ],
  topsAndLayers: [
    ["White", "#F2F1ED"],
    ["Heather Gray", "#B4B7BA"],
    ["Slate", "#5E6670"],
    ["Stone", "#C8C5BD"],
  ],
  accents: [
    ["Muted Olive", "#5B6150"],
    ["Deep Navy", "#1A2433"],
  ],
  avoid: ["High-Saturation Colors", "Warm Earth Tones"],
});

export const PALETTES: readonly ColorPalette[] = [
  COOL_NEUTRAL,
  WARM_EARTH,
  HIGH_CONTRAST,
  MONOCHROME,
];

export const PALETTES_BY_ID: Record<PaletteId, ColorPalette> = {
  "cool-neutral": COOL_NEUTRAL,
  "warm-earth": WARM_EARTH,
  "high-contrast": HIGH_CONTRAST,
  monochrome: MONOCHROME,
};

export const DEFAULT_PALETTE_ID: PaletteId = "cool-neutral";

export function getPalette(id: PaletteId): ColorPalette {
  return PALETTES_BY_ID[id];
}
