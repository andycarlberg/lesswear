import type {
  AvoidColorGuidance,
  ColorAppetite,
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

const MID_COOL = createPalette({
  id: "mid-cool",
  name: "Classic Cool",
  subtitle: "Cool · Mid · Muted",
  characteristics: {
    temperature: "cool",
    contrast: "medium",
    depth: "mid",
    chroma: "muted",
    leatherTone: "dark-brown",
  },
  anchors: ["navy", "charcoal", "cool-olive", "dark-brown"],
  topsAndLayers: ["soft-white", "stone", "light-blue", "pine-green"],
  accents: ["dusty-teal", "burgundy", "slate-blue"],
  compatibleAccents: ["dusty-teal", "burgundy", "slate-blue", "plum", "sage"],
  avoid: [
    ["Stark Optic White", ["#FFFFFF"]],
    ["Jet Black", ["#0A0A0A"]],
    ["Warm Rust / Mustard / Camel", ["#B24A2A", "#C4912C", "#C19A6B"]],
    ["Neons", ["#39FF14", "#FF2A85", "#FFF01F"]],
  ],
});

const LIGHT_COOL = createPalette({
  id: "light-cool",
  name: "Light Cool",
  subtitle: "Cool · Light · Soft",
  characteristics: {
    temperature: "cool",
    contrast: "low",
    depth: "light",
    chroma: "muted",
    leatherTone: "dark-brown",
  },
  anchors: ["slate-blue", "charcoal", "taupe", "dark-brown"],
  topsAndLayers: ["soft-white", "light-gray", "dusty-blue", "sage"],
  accents: ["dusty-teal", "plum", "pine-green"],
  compatibleAccents: ["dusty-teal", "plum", "pine-green", "burgundy"],
  avoid: [
    ["Jet Black", ["#0A0A0A"]],
    ["Stark Optic White", ["#FFFFFF"]],
    ["Warm Orange / Mustard", ["#D96B27", "#C4912C"]],
    ["Neons", ["#39FF14", "#FF2A85", "#FFF01F"]],
  ],
});

const DEEP_COOL = createPalette({
  id: "deep-cool",
  name: "Deep Cool",
  subtitle: "Cool · Deep · Soft",
  characteristics: {
    temperature: "cool",
    contrast: "medium",
    depth: "dark",
    chroma: "muted",
    leatherTone: "dark-brown",
  },
  anchors: ["navy", "charcoal", "dark-brown"],
  topsAndLayers: ["soft-white", "light-gray", "slate-blue", "cool-olive"],
  accents: ["deep-teal", "burgundy", "plum"],
  compatibleAccents: ["deep-teal", "burgundy", "plum", "dusty-teal"],
  avoid: [
    ["Stark Optic White", ["#FFFFFF"]],
    ["Warm Camel / Mustard", ["#B58958", "#B88B3A"]],
    ["Pale Pastels", ["#E6D5D8", "#D9E4DC", "#ECE5C7"]],
    ["Neons", ["#39FF14", "#FF2A85", "#FFF01F"]],
  ],
});

const CRISP_COOL = createPalette({
  id: "crisp-cool",
  name: "Crisp Cool",
  subtitle: "Cool · High Contrast · Clear",
  characteristics: {
    temperature: "cool",
    contrast: "high",
    depth: "dark",
    chroma: "clear",
    leatherTone: "black",
  },
  anchors: ["black", "charcoal", "navy"],
  topsAndLayers: ["crisp-white", "light-gray", "light-blue"],
  accents: ["burgundy", "emerald", "royal-blue"],
  compatibleAccents: [
    "burgundy",
    "emerald",
    "royal-blue",
    "plum",
    "deep-teal",
    "cool-olive",
  ],
  avoid: [
    ["Muddy Browns", ["#7A634E", "#8B7765", "#6B5B45"]],
    ["Washed-Out Pastels", ["#E6D5D8", "#D9E4DC", "#ECE5C7"]],
  ],
});

const LIGHT_WARM = createPalette({
  id: "light-warm",
  name: "Light Warm",
  subtitle: "Warm · Light · Soft",
  characteristics: {
    temperature: "warm",
    contrast: "low",
    depth: "light",
    chroma: "balanced",
    leatherTone: "tan",
  },
  anchors: ["navy", "tan", "sand"],
  topsAndLayers: ["off-white", "sage", "sky-blue"],
  accents: ["terracotta", "teal", "amber"],
  compatibleAccents: [
    "terracotta",
    "teal",
    "amber",
    "chambray-blue",
    "warm-olive",
  ],
  avoid: [
    ["Jet Black", ["#0A0A0A"]],
    ["Heavy Charcoal", ["#2F3337"]],
    ["Neons", ["#39FF14", "#FF2A85", "#FFF01F"]],
  ],
});

const MID_WARM = createPalette({
  id: "mid-warm",
  name: "Warm Earth",
  subtitle: "Warm · Mid · Muted",
  characteristics: {
    temperature: "warm",
    contrast: "medium",
    depth: "mid",
    chroma: "muted",
    leatherTone: "dark-brown",
  },
  anchors: ["chocolate-brown", "warm-olive", "khaki", "dark-indigo"],
  topsAndLayers: ["cream", "forest-green", "chambray-blue", "taupe"],
  accents: ["rust", "mustard", "deep-teal"],
  compatibleAccents: ["rust", "mustard", "deep-teal", "terracotta", "burgundy"],
  avoid: [
    ["Stark Optic White", ["#FFFFFF"]],
    ["Icy Pastels", ["#D6EEFF", "#E5D4FF", "#FFD6EC"]],
    ["Jet Black", ["#0A0A0A"]],
    ["Neons", ["#39FF14", "#FF2A85", "#FFF01F"]],
  ],
});

const DEEP_WARM = createPalette({
  id: "deep-warm",
  name: "Deep Warm",
  subtitle: "Warm · Deep · Rich",
  characteristics: {
    temperature: "warm",
    contrast: "medium",
    depth: "dark",
    chroma: "balanced",
    leatherTone: "dark-brown",
  },
  anchors: ["navy", "espresso", "camel"],
  topsAndLayers: ["ivory", "warm-gray", "forest-green", "chambray-blue"],
  accents: ["burgundy", "deep-teal", "amber"],
  compatibleAccents: ["burgundy", "deep-teal", "amber", "rust", "warm-olive"],
  avoid: [
    ["Stark Optic White", ["#FFFFFF"]],
    ["Icy Pastels", ["#D6EEFF", "#E5D4FF", "#FFD6EC"]],
    ["Neons", ["#39FF14", "#FF2A85", "#FFF01F"]],
  ],
});

const CRISP_WARM = createPalette({
  id: "crisp-warm",
  name: "Crisp Warm",
  subtitle: "Warm · Clear · Fresh",
  characteristics: {
    temperature: "warm",
    contrast: "high",
    depth: "mid",
    chroma: "clear",
    leatherTone: "tan",
  },
  anchors: ["navy", "camel", "chocolate-brown"],
  topsAndLayers: ["ivory", "sky-blue", "warm-olive"],
  accents: ["terracotta", "emerald", "amber"],
  compatibleAccents: ["terracotta", "emerald", "amber", "teal", "royal-blue"],
  avoid: [
    ["Muddy Grays", ["#7F8285", "#909396"]],
    ["Heavy Jet Black", ["#0A0A0A"]],
    ["Dusty Pastels", ["#E6D5D8", "#D9E4DC", "#ECE5C7"]],
  ],
});

export const PALETTES: readonly ColorPalette[] = [
  MID_COOL,
  LIGHT_COOL,
  DEEP_COOL,
  CRISP_COOL,
  LIGHT_WARM,
  MID_WARM,
  DEEP_WARM,
  CRISP_WARM,
];

export const PALETTES_BY_ID: Record<PaletteId, ColorPalette> = {
  "mid-cool": MID_COOL,
  "light-cool": LIGHT_COOL,
  "deep-cool": DEEP_COOL,
  "crisp-cool": CRISP_COOL,
  "light-warm": LIGHT_WARM,
  "mid-warm": MID_WARM,
  "deep-warm": DEEP_WARM,
  "crisp-warm": CRISP_WARM,
};

export const DEFAULT_PALETTE_ID: PaletteId = "mid-cool";
export const DEFAULT_COLOR_APPETITE: ColorAppetite = "balanced";

export const ACCENT_COUNT_BY_APPETITE: Readonly<Record<ColorAppetite, number>> =
  {
    minimal: 1,
    balanced: 2,
    rich: 3,
  };

export function getPalette(id: PaletteId): ColorPalette {
  return PALETTES_BY_ID[id];
}

/** Resolves a biological core palette with its active accents sliced to the chosen color appetite. */
export function resolvePalette(
  id: PaletteId,
  colorAppetite: ColorAppetite = DEFAULT_COLOR_APPETITE,
): ColorPalette {
  const base = PALETTES_BY_ID[id];
  const activeAccents = base.accents.slice(
    0,
    ACCENT_COUNT_BY_APPETITE[colorAppetite],
  );
  const activeAccentSet = new Set(activeAccents);

  return {
    ...base,
    accents: activeAccents,
    swatches: base.swatches.filter(
      (swatch) => swatch.role !== "accent" || activeAccentSet.has(swatch.name),
    ),
  };
}
