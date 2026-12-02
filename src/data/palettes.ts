import type {
  AvoidColorGuidance,
  ColorPalette,
  ColorSwatch,
  PaletteCharacteristics,
  PaletteId,
  SwatchRole,
} from "../types/wardrobe";
import { getCatalogSwatch, type SwatchId } from "./swatchCatalog";

type AvoidTuple = readonly [label: string, sampleHexes: readonly string[]];

interface PaletteDefinition {
  readonly id: PaletteId;
  readonly name: string;
  readonly subtitle: string;
  readonly characteristics: PaletteCharacteristics;
  readonly anchors: readonly SwatchId[];
  readonly topsAndLayers: readonly SwatchId[];
  readonly accents: readonly SwatchId[];
  readonly compatibleAccents: readonly SwatchId[];
  readonly avoid: readonly AvoidTuple[];
}

function toSwatches(
  swatchIds: readonly SwatchId[],
  role: SwatchRole,
): readonly ColorSwatch[] {
  return swatchIds.map((id) => {
    const entry = getCatalogSwatch(id);
    return { name: entry.name, hex: entry.hex, role };
  });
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
    characteristics: definition.characteristics,
    anchors: anchorSwatches.map((swatch) => swatch.name),
    topsAndLayers: topSwatches.map((swatch) => swatch.name),
    accents: accentSwatches.map((swatch) => swatch.name),
    compatibleAccents: definition.compatibleAccents.map(
      (id) => getCatalogSwatch(id).name,
    ),
    avoid: toAvoidGuidance(definition.avoid),
    swatches: [...anchorSwatches, ...topSwatches, ...accentSwatches],
  };
}

const COOL_NEUTRAL = createPalette({
  id: "cool-neutral",
  name: "Cool-Neutral",
  subtitle: "Low–Med Contrast",
  characteristics: {
    temperature: "cool",
    contrast: "medium",
    depth: "mid",
    chroma: "muted",
    leatherTone: "dark-brown",
  },
  anchors: ["navy", "charcoal", "cool-olive", "dark-brown"],
  topsAndLayers: ["soft-white", "stone", "light-blue", "pine-green"],
  accents: ["burgundy", "dusty-teal"],
  compatibleAccents: ["burgundy", "dusty-teal", "plum", "slate-blue", "sage"],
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
  characteristics: {
    temperature: "warm",
    contrast: "medium",
    depth: "mid",
    chroma: "muted",
    leatherTone: "dark-brown",
  },
  anchors: ["chocolate-brown", "warm-olive", "khaki", "dark-indigo"],
  topsAndLayers: ["cream", "forest-green", "chambray-blue", "terracotta"],
  accents: ["rust", "mustard"],
  compatibleAccents: ["rust", "mustard", "burgundy", "deep-teal", "amber"],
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
  characteristics: {
    temperature: "cool",
    contrast: "high",
    depth: "dark",
    chroma: "clear",
    leatherTone: "black",
  },
  anchors: ["black", "charcoal", "navy"],
  topsAndLayers: ["crisp-white", "light-gray", "light-blue"],
  accents: ["burgundy", "emerald", "cobalt"],
  compatibleAccents: ["burgundy", "emerald", "cobalt", "plum", "deep-teal"],
  avoid: [
    ["Muddy Browns", ["#7A634E", "#8B7765", "#6B5B45"]],
    ["Washed-Out Pastels", ["#E6D5D8", "#D9E4DC", "#ECE5C7"]],
  ],
});

const MONOCHROME = createPalette({
  id: "monochrome",
  name: "Minimalist Monochrome",
  subtitle: "Tonal Monochrome",
  characteristics: {
    temperature: "neutral",
    contrast: "high",
    depth: "dark",
    chroma: "muted",
    leatherTone: "black",
  },
  anchors: ["black", "charcoal", "navy"],
  topsAndLayers: ["white", "light-gray", "stone"],
  accents: ["cool-olive"],
  compatibleAccents: ["cool-olive", "burgundy", "slate-blue", "pine-green"],
  avoid: [
    ["High-Saturation Colors", ["#E63946", "#2563EB", "#F59E0B"]],
    ["Warm Earth Tones", ["#A85134", "#B88B3A", "#8B5A2B"]],
  ],
});

const WARM_CLASSIC = createPalette({
  id: "warm-classic",
  name: "Warm Classic",
  subtitle: "Warm · High Contrast",
  characteristics: {
    temperature: "warm",
    contrast: "high",
    depth: "dark",
    chroma: "balanced",
    leatherTone: "dark-brown",
  },
  anchors: ["navy", "espresso", "camel"],
  topsAndLayers: ["ivory", "warm-gray", "forest-green", "light-blue"],
  accents: ["burgundy", "amber", "deep-teal"],
  compatibleAccents: ["burgundy", "amber", "deep-teal", "rust", "warm-olive"],
  avoid: [
    ["Stark Optic White", ["#FFFFFF"]],
    ["Icy Pastels", ["#D6EEFF", "#E5D4FF", "#FFD6EC"]],
    ["Neons", ["#39FF14", "#FF2A85", "#FFF01F"]],
  ],
});

const COASTAL_LIGHT = createPalette({
  id: "coastal-light",
  name: "Coastal Light",
  subtitle: "Light · Warm-Weather",
  characteristics: {
    temperature: "warm",
    contrast: "low",
    depth: "light",
    chroma: "balanced",
    leatherTone: "tan",
  },
  anchors: ["navy", "tan", "sand"],
  topsAndLayers: ["off-white", "sage", "sky-blue"],
  accents: ["terracotta", "teal"],
  compatibleAccents: ["terracotta", "teal", "amber", "chambray-blue"],
  avoid: [
    ["Jet Black", ["#0A0A0A"]],
    ["Heavy Charcoal", ["#2F3337"]],
    ["Neons", ["#39FF14", "#FF2A85", "#FFF01F"]],
  ],
});

const SOFT_COOL = createPalette({
  id: "soft-cool",
  name: "Soft Cool",
  subtitle: "Low Contrast · Cool",
  characteristics: {
    temperature: "cool",
    contrast: "low",
    depth: "light",
    chroma: "muted",
    leatherTone: "dark-brown",
  },
  anchors: ["slate-blue", "charcoal", "taupe"],
  topsAndLayers: ["soft-white", "light-gray", "dusty-blue", "sage"],
  accents: ["plum", "dusty-teal"],
  compatibleAccents: ["plum", "dusty-teal", "burgundy", "pine-green"],
  avoid: [
    ["Jet Black", ["#0A0A0A"]],
    ["Stark Optic White", ["#FFFFFF"]],
    ["Warm Orange / Mustard", ["#D96B27", "#C4912C"]],
    ["Neons", ["#39FF14", "#FF2A85", "#FFF01F"]],
  ],
});

const WARM_MINIMAL = createPalette({
  id: "warm-minimal",
  name: "Warm Minimalist",
  subtitle: "Tonal · Warm Neutral",
  characteristics: {
    temperature: "warm",
    contrast: "low",
    depth: "mid",
    chroma: "muted",
    leatherTone: "dark-brown",
  },
  anchors: ["espresso", "taupe", "camel"],
  topsAndLayers: ["cream", "warm-gray", "warm-olive"],
  accents: ["terracotta"],
  compatibleAccents: ["terracotta", "rust", "forest-green", "amber"],
  avoid: [
    ["Jet Black", ["#0A0A0A"]],
    ["Cool Bright Blues", ["#2563EB", "#60A5FA"]],
    ["Icy Pastels", ["#D6EEFF", "#E5D4FF", "#FFD6EC"]],
    ["Neons", ["#39FF14", "#FF2A85", "#FFF01F"]],
  ],
});

export const PALETTES: readonly ColorPalette[] = [
  COOL_NEUTRAL,
  WARM_EARTH,
  HIGH_CONTRAST,
  MONOCHROME,
  WARM_CLASSIC,
  COASTAL_LIGHT,
  SOFT_COOL,
  WARM_MINIMAL,
];

export const PALETTES_BY_ID: Record<PaletteId, ColorPalette> = {
  "cool-neutral": COOL_NEUTRAL,
  "warm-earth": WARM_EARTH,
  "high-contrast": HIGH_CONTRAST,
  monochrome: MONOCHROME,
  "warm-classic": WARM_CLASSIC,
  "coastal-light": COASTAL_LIGHT,
  "soft-cool": SOFT_COOL,
  "warm-minimal": WARM_MINIMAL,
};

export const DEFAULT_PALETTE_ID: PaletteId = "cool-neutral";

export function getPalette(id: PaletteId): ColorPalette {
  return PALETTES_BY_ID[id];
}
