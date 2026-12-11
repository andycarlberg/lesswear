import {
  DEFAULT_PALETTE_HARMONY,
  DEFAULT_PALETTE_VIBRANCY,
} from "../lib/paletteTuning";
import type {
  AvoidColorGuidance,
  ColorAppetite,
  ColorPalette,
  ColorSwatch,
  PaletteCharacteristics,
  PaletteHarmony,
  PaletteId,
  PaletteMoodTuning,
  PaletteVibrancy,
  SwatchChroma,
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
  readonly richAccents: readonly [SwatchId, SwatchId, SwatchId];
  readonly vividAccents: readonly [SwatchId, SwatchId];
  readonly compressedAnchors: readonly SwatchId[];
  readonly compressedTops: readonly SwatchId[];
  readonly tonalTops: readonly SwatchId[];
  readonly tonalAccents: readonly [SwatchId, SwatchId, SwatchId];
  readonly pastelTops: readonly SwatchId[];
  readonly pastelAccents: readonly [SwatchId, SwatchId, SwatchId];
  readonly contrastAccent: SwatchId;
  readonly avoid: readonly AvoidTuple[];
}

function toSwatch(id: SwatchId, role: SwatchRole): ColorSwatch {
  const entry = getCatalogSwatch(id);
  return entry.chroma === "vivid"
    ? { name: entry.name, hex: entry.hex, role, isStatement: true }
    : { name: entry.name, hex: entry.hex, role };
}

function toSwatches(
  swatchIds: readonly SwatchId[],
  role: SwatchRole,
): readonly ColorSwatch[] {
  return swatchIds.map((id) => toSwatch(id, role));
}

function toAvoidGuidance(
  entries: readonly AvoidTuple[],
): readonly AvoidColorGuidance[] {
  return entries.map(([label, sampleHexes]) => ({ label, sampleHexes }));
}

const CHROMA_ORDER_MUTED_FIRST: Readonly<Record<SwatchChroma, number>> = {
  muted: 0,
  balanced: 1,
  clear: 2,
  vivid: 3,
};

const CHROMA_ORDER_RICH_FIRST: Readonly<Record<SwatchChroma, number>> = {
  clear: 0,
  balanced: 1,
  muted: 2,
  vivid: 3,
};

function sortByChroma(
  ids: readonly SwatchId[],
  order: Readonly<Record<SwatchChroma, number>>,
): readonly SwatchId[] {
  return [...ids].sort(
    (a, b) =>
      order[getCatalogSwatch(a).chroma] - order[getCatalogSwatch(b).chroma],
  );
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

const MID_COOL_DEFINITION: PaletteDefinition = {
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
  accents: ["burgundy", "slate-blue", "plum"],
  compatibleAccents: ["burgundy", "slate-blue", "plum", "dusty-teal", "sage"],
  richAccents: ["cobalt", "emerald", "violet"],
  vividAccents: ["electric-blue", "hyper-magenta"],
  compressedAnchors: ["navy", "charcoal", "dark-brown"],
  compressedTops: ["soft-white", "stone", "pewter"],
  tonalTops: ["soft-white", "light-blue", "slate-blue", "pewter"],
  tonalAccents: ["dusty-teal", "pine-green", "cobalt"],
  pastelTops: ["soft-white", "light-gray", "ice-blue"],
  pastelAccents: ["soft-lavender", "cool-mint", "powder-pink"],
  contrastAccent: "crimson",
  avoid: [
    ["Stark Optic White", ["#FFFFFF"]],
    ["Jet Black", ["#0A0A0A"]],
    ["Warm Rust / Mustard / Camel", ["#B24A2A", "#C4912C", "#C19A6B"]],
    ["Neons", ["#39FF14", "#FF2A85", "#FFF01F"]],
  ],
};

const LIGHT_COOL_DEFINITION: PaletteDefinition = {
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
  accents: ["burgundy", "dusty-teal", "plum"],
  compatibleAccents: ["burgundy", "pine-green", "plum", "dusty-teal"],
  richAccents: ["cobalt", "violet", "emerald"],
  vividAccents: ["bright-cyan", "hyper-magenta"],
  compressedAnchors: ["slate-blue", "charcoal", "dark-brown"],
  compressedTops: ["soft-white", "stone", "dusty-blue"],
  tonalTops: ["soft-white", "light-gray", "light-blue", "chambray-blue"],
  tonalAccents: ["dusty-teal", "pine-green", "cobalt"],
  pastelTops: ["soft-white", "light-gray", "ice-blue"],
  pastelAccents: ["soft-lavender", "cool-mint", "powder-pink"],
  contrastAccent: "crimson",
  avoid: [
    ["Jet Black", ["#0A0A0A"]],
    ["Stark Optic White", ["#FFFFFF"]],
    ["Warm Orange / Mustard", ["#D96B27", "#C4912C"]],
    ["Neons", ["#39FF14", "#FF2A85", "#FFF01F"]],
  ],
};

const DEEP_COOL_DEFINITION: PaletteDefinition = {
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
  anchors: ["navy", "charcoal", "taupe", "dark-brown"],
  topsAndLayers: ["soft-white", "light-gray", "slate-blue", "cool-olive"],
  accents: ["burgundy", "plum", "deep-teal"],
  compatibleAccents: ["burgundy", "plum", "deep-teal", "dusty-teal"],
  richAccents: ["cobalt", "emerald", "violet"],
  vividAccents: ["vivid-cobalt", "hyper-magenta"],
  compressedAnchors: ["navy", "charcoal", "dark-brown"],
  compressedTops: ["soft-white", "light-gray", "pewter"],
  tonalTops: ["soft-white", "light-gray", "pewter", "slate-blue"],
  tonalAccents: ["dusty-teal", "deep-teal", "cobalt"],
  pastelTops: ["soft-white", "light-gray", "ice-blue"],
  pastelAccents: ["soft-lavender", "cool-mint", "powder-pink"],
  contrastAccent: "crimson",
  avoid: [
    ["Stark Optic White", ["#FFFFFF"]],
    ["Warm Camel / Mustard", ["#B58958", "#B88B3A"]],
    ["Pale Pastels", ["#E4BCC6", "#C2DBCB", "#E9DFA0"]],
    ["Neons", ["#39FF14", "#FF2A85", "#FFF01F"]],
  ],
};

const CRISP_COOL_DEFINITION: PaletteDefinition = {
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
  anchors: ["black", "charcoal", "navy", "pewter"],
  topsAndLayers: ["crisp-white", "light-gray", "light-blue", "slate-blue"],
  accents: ["burgundy", "emerald", "royal-blue"],
  compatibleAccents: [
    "burgundy",
    "emerald",
    "royal-blue",
    "plum",
    "deep-teal",
    "cool-olive",
  ],
  richAccents: ["cobalt", "emerald", "violet"],
  vividAccents: ["electric-blue", "hyper-magenta"],
  compressedAnchors: ["black", "charcoal", "navy"],
  compressedTops: ["crisp-white", "light-gray", "pewter"],
  tonalTops: ["crisp-white", "light-gray", "light-blue", "slate-blue"],
  tonalAccents: ["dusty-blue", "deep-teal", "royal-blue"],
  pastelTops: ["crisp-white", "light-gray", "ice-blue"],
  pastelAccents: ["soft-lavender", "cool-mint", "powder-pink"],
  contrastAccent: "crimson",
  avoid: [
    ["Muddy Browns", ["#7A634E", "#8B7765", "#6B5B45"]],
    ["Washed-Out Pastels", ["#E4BCC6", "#C2DBCB", "#E9DFA0"]],
  ],
};

const LIGHT_WARM_DEFINITION: PaletteDefinition = {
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
  anchors: ["navy", "chocolate-brown", "tan", "sand"],
  topsAndLayers: ["off-white", "oatmeal", "sky-blue", "sage"],
  accents: ["terracotta", "burgundy", "teal"],
  compatibleAccents: [
    "terracotta",
    "burgundy",
    "teal",
    "amber",
    "chambray-blue",
    "warm-olive",
  ],
  richAccents: ["coral", "ochre", "emerald"],
  vividAccents: ["bright-tangerine", "acid-lime"],
  compressedAnchors: ["navy", "chocolate-brown", "tan"],
  compressedTops: ["off-white", "oatmeal", "warm-gray"],
  tonalTops: ["off-white", "oatmeal", "khaki"],
  tonalAccents: ["camel", "ochre", "rust"],
  pastelTops: ["off-white", "oatmeal", "warm-aqua"],
  pastelAccents: ["soft-peach", "butter-yellow", "pistachio"],
  contrastAccent: "cobalt",
  avoid: [
    ["Jet Black", ["#0A0A0A"]],
    ["Heavy Charcoal", ["#3E4246"]],
    ["Neons", ["#39FF14", "#FF2A85", "#FFF01F"]],
  ],
};

const MID_WARM_DEFINITION: PaletteDefinition = {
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
  accents: ["rust", "burgundy", "deep-teal"],
  compatibleAccents: ["rust", "burgundy", "deep-teal", "mustard", "terracotta"],
  richAccents: ["coral", "ochre", "emerald"],
  vividAccents: ["bright-tangerine", "kelly-green"],
  compressedAnchors: ["dark-indigo", "chocolate-brown", "taupe"],
  compressedTops: ["cream", "warm-gray", "pewter"],
  tonalTops: ["cream", "sand", "tan"],
  tonalAccents: ["camel", "terracotta", "ochre"],
  pastelTops: ["off-white", "oatmeal", "warm-aqua"],
  pastelAccents: ["soft-peach", "butter-yellow", "pistachio"],
  contrastAccent: "cobalt",
  avoid: [
    ["Stark Optic White", ["#FFFFFF"]],
    ["Icy Pastels", ["#D6EEFF", "#E5D4FF", "#FFD6EC"]],
    ["Jet Black", ["#0A0A0A"]],
    ["Neons", ["#39FF14", "#FF2A85", "#FFF01F"]],
  ],
};

const DEEP_WARM_DEFINITION: PaletteDefinition = {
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
  anchors: ["navy", "espresso", "camel", "tan"],
  topsAndLayers: ["ivory", "warm-gray", "forest-green", "chambray-blue"],
  accents: ["burgundy", "deep-teal", "rust"],
  compatibleAccents: ["burgundy", "deep-teal", "rust", "amber", "warm-olive"],
  richAccents: ["crimson", "ochre", "emerald"],
  vividAccents: ["bright-tangerine", "kelly-green"],
  compressedAnchors: ["navy", "espresso", "taupe"],
  compressedTops: ["ivory", "warm-gray", "pewter"],
  tonalTops: ["ivory", "sand", "khaki"],
  tonalAccents: ["rust", "amber", "forest-green"],
  pastelTops: ["ivory", "warm-gray", "warm-aqua"],
  pastelAccents: ["soft-peach", "butter-yellow", "pistachio"],
  contrastAccent: "cobalt",
  avoid: [
    ["Stark Optic White", ["#FFFFFF"]],
    ["Icy Pastels", ["#D6EEFF", "#E5D4FF", "#FFD6EC"]],
    ["Neons", ["#39FF14", "#FF2A85", "#FFF01F"]],
  ],
};

const CRISP_WARM_DEFINITION: PaletteDefinition = {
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
  anchors: ["navy", "chocolate-brown", "tan", "camel"],
  topsAndLayers: ["ivory", "sand", "sky-blue", "warm-olive"],
  accents: ["terracotta", "emerald", "royal-blue"],
  compatibleAccents: ["terracotta", "emerald", "royal-blue", "amber", "teal"],
  richAccents: ["coral", "ochre", "teal"],
  vividAccents: ["bright-tangerine", "sun-yellow"],
  compressedAnchors: ["navy", "chocolate-brown", "tan"],
  compressedTops: ["ivory", "khaki", "camel"],
  tonalTops: ["ivory", "sand", "khaki"],
  tonalAccents: ["ochre", "coral", "rust"],
  pastelTops: ["ivory", "sand", "warm-aqua"],
  pastelAccents: ["soft-peach", "butter-yellow", "pistachio"],
  contrastAccent: "cobalt",
  avoid: [
    ["Muddy Grays", ["#7F8285", "#909396"]],
    ["Heavy Jet Black", ["#0A0A0A"]],
    ["Dusty Pastels", ["#E4BCC6", "#C2DBCB", "#E9DFA0"]],
  ],
};

const PALETTE_DEFINITIONS_BY_ID: Record<PaletteId, PaletteDefinition> = {
  "mid-cool": MID_COOL_DEFINITION,
  "light-cool": LIGHT_COOL_DEFINITION,
  "deep-cool": DEEP_COOL_DEFINITION,
  "crisp-cool": CRISP_COOL_DEFINITION,
  "light-warm": LIGHT_WARM_DEFINITION,
  "mid-warm": MID_WARM_DEFINITION,
  "deep-warm": DEEP_WARM_DEFINITION,
  "crisp-warm": CRISP_WARM_DEFINITION,
};

const MID_COOL = createPalette(MID_COOL_DEFINITION);
const LIGHT_COOL = createPalette(LIGHT_COOL_DEFINITION);
const DEEP_COOL = createPalette(DEEP_COOL_DEFINITION);
const CRISP_COOL = createPalette(CRISP_COOL_DEFINITION);
const LIGHT_WARM = createPalette(LIGHT_WARM_DEFINITION);
const MID_WARM = createPalette(MID_WARM_DEFINITION);
const DEEP_WARM = createPalette(DEEP_WARM_DEFINITION);
const CRISP_WARM = createPalette(CRISP_WARM_DEFINITION);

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

function collectUniqueSwatches(
  ids: readonly SwatchId[],
  role: SwatchRole,
  seenNames: Set<string>,
  limit?: number,
): ColorSwatch[] {
  const result: ColorSwatch[] = [];
  for (const id of ids) {
    if (limit !== undefined && result.length >= limit) {
      break;
    }
    const swatch = toSwatch(id, role);
    if (!seenNames.has(swatch.name)) {
      seenNames.add(swatch.name);
      result.push(swatch);
    }
  }
  return result;
}

function getAccentCandidateIds(
  definition: PaletteDefinition,
  vibrancy: PaletteVibrancy,
  harmony: PaletteHarmony,
  accentCount: number,
): readonly SwatchId[] {
  if (vibrancy === "vivid") {
    if (harmony === "contrast") {
      if (accentCount === 1) {
        return [
          definition.vividAccents[1],
          definition.contrastAccent,
          definition.vividAccents[0],
          ...definition.richAccents,
          ...definition.accents,
        ];
      }
      return [
        definition.vividAccents[0],
        definition.contrastAccent,
        definition.vividAccents[1],
        ...definition.richAccents,
        ...definition.accents,
      ];
    }
    if (harmony === "tonal") {
      return [
        definition.vividAccents[0],
        ...sortByChroma(definition.tonalAccents, CHROMA_ORDER_RICH_FIRST),
        ...definition.accents,
      ];
    }
    return [
      ...definition.vividAccents,
      ...definition.richAccents,
      ...definition.accents,
    ];
  }

  if (vibrancy === "pastel") {
    if (harmony === "contrast") {
      return [definition.contrastAccent, ...definition.pastelAccents];
    }
    if (harmony === "tonal") {
      return [definition.pastelAccents[1], ...definition.tonalAccents];
    }
    return definition.pastelAccents;
  }

  if (harmony === "tonal") {
    const tonalOrder =
      vibrancy === "rich" ? CHROMA_ORDER_RICH_FIRST : CHROMA_ORDER_MUTED_FIRST;
    return sortByChroma(definition.tonalAccents, tonalOrder);
  }

  const baseAccents =
    vibrancy === "rich" ? definition.richAccents : definition.accents;

  if (harmony === "contrast") {
    return [definition.contrastAccent, ...baseAccents];
  }

  return baseAccents;
}

/** Resolves a biological core palette with its active accents sliced to the chosen color appetite and mood tuning. */
export function resolvePalette(
  id: PaletteId,
  colorAppetite: ColorAppetite = DEFAULT_COLOR_APPETITE,
  tuning?: PaletteMoodTuning,
): ColorPalette {
  const base = PALETTES_BY_ID[id];
  const vibrancy = tuning?.vibrancy ?? DEFAULT_PALETTE_VIBRANCY;
  const harmony = tuning?.harmony ?? DEFAULT_PALETTE_HARMONY;
  const accentCount = ACCENT_COUNT_BY_APPETITE[colorAppetite];

  if (
    vibrancy === DEFAULT_PALETTE_VIBRANCY &&
    harmony === DEFAULT_PALETTE_HARMONY
  ) {
    const activeAccents = base.accents.slice(0, accentCount);
    const activeAccentSet = new Set(activeAccents);

    return {
      ...base,
      accents: activeAccents,
      swatches: base.swatches.filter(
        (swatch) =>
          swatch.role !== "accent" || activeAccentSet.has(swatch.name),
      ),
    };
  }

  const definition = PALETTE_DEFINITIONS_BY_ID[id];
  const anchorIds =
    vibrancy === "vivid" ? definition.compressedAnchors : definition.anchors;
  const topIds =
    vibrancy === "vivid"
      ? harmony === "tonal"
        ? definition.tonalTops
        : definition.compressedTops
      : vibrancy === "pastel"
        ? definition.pastelTops
        : harmony === "tonal"
          ? definition.tonalTops
          : definition.topsAndLayers;
  const accentCandidateIds = getAccentCandidateIds(
    definition,
    vibrancy,
    harmony,
    accentCount,
  );

  const seenNames = new Set<string>();
  const anchorSwatches = collectUniqueSwatches(anchorIds, "anchor", seenNames);
  const topSwatches = collectUniqueSwatches(topIds, "top", seenNames);
  const anchorAndTopNames = new Set(seenNames);
  const accentSwatches = collectUniqueSwatches(
    accentCandidateIds,
    "accent",
    seenNames,
    accentCount,
  );

  const anchorNames = anchorSwatches.map((swatch) => swatch.name);
  const topNames = topSwatches.map((swatch) => swatch.name);
  const accentNames = accentSwatches.map((swatch) => swatch.name);

  const compatibleSet = new Set<string>(accentNames);
  for (const compatName of base.compatibleAccents) {
    if (!anchorAndTopNames.has(compatName)) {
      compatibleSet.add(compatName);
    }
  }

  const avoid =
    vibrancy === "vivid"
      ? [
          ...base.avoid.filter((entry) => entry.label !== "Neons"),
          {
            label: "Multiple brights at once",
            sampleHexes: ["#1F5EFF", "#F97316"],
          },
        ]
      : vibrancy === "pastel"
        ? base.avoid.filter((entry) => !/pastel/i.test(entry.label))
        : base.avoid;

  return {
    ...base,
    anchors: anchorNames,
    topsAndLayers: topNames,
    accents: accentNames,
    compatibleAccents: [...compatibleSet],
    avoid,
    swatches: [...anchorSwatches, ...topSwatches, ...accentSwatches],
  };
}
