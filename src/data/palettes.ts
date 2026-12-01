import type {
  AvoidColorGuidance,
  ColorPalette,
  ColorSwatch,
  PaletteId,
  SwatchRole,
} from "../types/wardrobe";

type SwatchTuple = readonly [name: string, hex: string];
type AvoidTuple = readonly [label: string, sampleHexes: readonly string[]];

interface PaletteDefinition {
  readonly id: PaletteId;
  readonly name: string;
  readonly subtitle: string;
  readonly anchors: readonly SwatchTuple[];
  readonly topsAndLayers: readonly SwatchTuple[];
  readonly accents: readonly SwatchTuple[];
  readonly avoid: readonly AvoidTuple[];
}

function toSwatches(
  entries: readonly SwatchTuple[],
  role: SwatchRole,
): readonly ColorSwatch[] {
  return entries.map(([name, hex]) => ({ name, hex, role }));
}

function toAvoidGuidance(
  entries: readonly AvoidTuple[],
): readonly AvoidColorGuidance[] {
  return entries.map(([label, sampleHexes]) => ({ label, sampleHexes }));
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
    avoid: toAvoidGuidance(definition.avoid),
    swatches: [...anchorSwatches, ...topSwatches, ...accentSwatches],
  };
}

const COOL_NEUTRAL = createPalette({
  id: "cool-neutral",
  name: "Cool-Neutral",
  subtitle: "Low–Med Contrast",
  anchors: [
    ["Navy", "#1E2A3A"],
    ["Charcoal", "#363B40"],
    ["Olive", "#555D4D"],
    ["Dark Brown", "#4A372D"],
  ],
  topsAndLayers: [
    ["Soft White", "#EFEDE8"],
    ["Stone", "#B9B8B2"],
    ["Light Blue", "#A8BED1"],
    ["Pine Green", "#314E43"],
  ],
  accents: [
    ["Burgundy", "#6B3442"],
    ["Dusty Teal", "#4A7577"],
  ],
  avoid: [
    ["Stark Optic White", ["#FFFFFF"]],
    ["Jet Black", ["#0A0A0A"]],
    ["Warm Rust / Mustard / Camel", ["#B24A2A", "#C4912C", "#C19A6B"]],
    ["Neons", ["#39FF14", "#FF2A85", "#FFF01F"]],
  ],
});

const WARM_EARTH = createPalette({
  id: "warm-earth",
  name: "Warm-Earth",
  subtitle: "Low–Med Contrast",
  anchors: [
    ["Chocolate Brown", "#483226"],
    ["Olive", "#5D6142"],
    ["Khaki", "#A99573"],
    ["Dark Indigo", "#2B3648"],
  ],
  topsAndLayers: [
    ["Cream", "#EAE2D0"],
    ["Forest Green", "#2F4938"],
    ["Chambray Blue", "#7A94A8"],
    ["Terracotta", "#B3644B"],
  ],
  accents: [
    ["Rust", "#9E4B32"],
    ["Mustard", "#B88B3A"],
  ],
  avoid: [
    ["Stark Optic White", ["#FFFFFF"]],
    ["Icy Pastels", ["#D6EEFF", "#E5D4FF", "#FFD6EC"]],
    ["Jet Black", ["#0A0A0A"]],
    ["Neons", ["#39FF14", "#FF2A85", "#FFF01F"]],
  ],
});

const HIGH_CONTRAST = createPalette({
  id: "high-contrast",
  name: "High-Contrast Classic",
  subtitle: "High Contrast",
  anchors: [
    ["Black", "#1C1E21"],
    ["Charcoal", "#383C42"],
    ["Navy", "#1D293B"],
  ],
  topsAndLayers: [
    ["Crisp White", "#F4F4F0"],
    ["Light Gray", "#AEB3B8"],
    ["Light Blue", "#B0C6DA"],
  ],
  accents: [
    ["Burgundy", "#6F2B38"],
    ["Emerald", "#295C46"],
    ["Cobalt", "#2D5182"],
  ],
  avoid: [
    ["Muddy Browns", ["#7A634E", "#8B7765", "#6B5B45"]],
    ["Washed-Out Pastels", ["#E6D5D8", "#D9E4DC", "#ECE5C7"]],
  ],
});

const MONOCHROME = createPalette({
  id: "monochrome",
  name: "Minimalist Monochrome",
  subtitle: "Tonal Monochrome",
  anchors: [
    ["Black", "#1C1E21"],
    ["Charcoal", "#393C40"],
    ["Navy", "#242F40"],
  ],
  topsAndLayers: [
    ["White", "#F2F1ED"],
    ["Light Gray", "#B4B7BA"],
    ["Stone", "#C8C5BD"],
  ],
  accents: [["Olive", "#5B6150"]],
  avoid: [
    ["High-Saturation Colors", ["#E63946", "#2563EB", "#F59E0B"]],
    ["Warm Earth Tones", ["#A85134", "#B88B3A", "#8B5A2B"]],
  ],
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
