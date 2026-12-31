import type {
  ColorAppetite,
  PaletteCharacteristics,
  PaletteId,
  WardrobeTrack,
} from "../types/wardrobe";
import type { SwatchId } from "./swatchCatalog";

export type AvoidTuple = readonly [
  label: string,
  sampleHexes: readonly string[],
  swatchIds?: readonly SwatchId[],
];

export interface PaletteDefinition {
  readonly id: PaletteId;
  readonly name: string;
  readonly subtitle: string;
  readonly characteristics: PaletteCharacteristics;
  readonly anchors: readonly SwatchId[];
  readonly topsAndLayers: readonly SwatchId[];
  readonly accents: readonly [SwatchId, SwatchId, SwatchId];
  readonly accentOverridesByTrack?: Readonly<
    Partial<Record<WardrobeTrack, readonly [SwatchId, SwatchId, SwatchId]>>
  >;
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
  readonly contrastCautions: readonly AvoidTuple[];
}

const NEON_SWATCH_IDS: readonly SwatchId[] = [
  "electric-blue",
  "hyper-magenta",
  "bright-cyan",
  "vivid-cobalt",
  "acid-lime",
  "bright-tangerine",
  "kelly-green",
  "sun-yellow",
];

const PALE_PASTEL_SWATCH_IDS: readonly SwatchId[] = [
  "soft-lavender",
  "cool-mint",
  "powder-pink",
  "butter-yellow",
  "soft-peach",
  "pistachio",
  "warm-aqua",
];

const ICY_PASTEL_SWATCH_IDS: readonly SwatchId[] = [
  "ice-blue",
  "soft-lavender",
  "cool-mint",
  "powder-pink",
];

const DUSTY_PASTEL_SWATCH_IDS: readonly SwatchId[] = [
  "soft-lavender",
  "cool-mint",
  "powder-pink",
  "pistachio",
];

const WARM_RUST_MUSTARD_CAMEL_IDS: readonly SwatchId[] = [
  "rust",
  "terracotta",
  "mustard",
  "amber",
  "ochre",
  "camel",
];

const WARM_ORANGE_MUSTARD_IDS: readonly SwatchId[] = [
  "terracotta",
  "rust",
  "mustard",
  "amber",
  "ochre",
  "coral",
];

const WARM_CAMEL_MUSTARD_IDS: readonly SwatchId[] = [
  "camel",
  "mustard",
  "amber",
  "ochre",
  "rust",
  "terracotta",
];

const MUDDY_BROWN_SWATCH_IDS: readonly SwatchId[] = [
  "dark-brown",
  "chocolate-brown",
  "espresso",
  "tan",
  "camel",
  "khaki",
  "sand",
  "taupe",
];

const MUDDY_GRAY_SWATCH_IDS: readonly SwatchId[] = [
  "pewter",
  "light-gray",
  "warm-gray",
  "stone",
  "taupe",
];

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
  accentOverridesByTrack: {
    menswear: ["burgundy", "slate-blue", "sage"],
  },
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
    [
      "Warm Rust / Mustard / Camel",
      ["#B24A2A", "#C4912C", "#C19A6B"],
      WARM_RUST_MUSTARD_CAMEL_IDS,
    ],
    ["Neons", ["#39FF14", "#FF2A85", "#FFF01F"], NEON_SWATCH_IDS],
  ],
  contrastCautions: [
    [
      "Stark Optic White (matte weaves/layering)",
      ["#FFFFFF"],
      ["white", "crisp-white"],
    ],
    ["Jet Black (formalwear only)", ["#0A0A0A"], ["black"]],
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
  accentOverridesByTrack: {
    menswear: ["burgundy", "pine-green", "powder-pink"],
  },
  compatibleAccents: [
    "burgundy",
    "pine-green",
    "powder-pink",
    "plum",
    "dusty-teal",
  ],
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
    ["Warm Orange / Mustard", ["#D96B27", "#C4912C"], WARM_ORANGE_MUSTARD_IDS],
    ["Neons", ["#39FF14", "#FF2A85", "#FFF01F"], NEON_SWATCH_IDS],
  ],
  contrastCautions: [
    [
      "Stark Optic White (matte weaves/layering)",
      ["#FFFFFF"],
      ["white", "crisp-white"],
    ],
    ["Jet Black (formalwear only)", ["#0A0A0A"], ["black"]],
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
  accentOverridesByTrack: {
    menswear: ["burgundy", "pine-green", "dusty-blue"],
  },
  compatibleAccents: [
    "burgundy",
    "pine-green",
    "dusty-blue",
    "plum",
    "deep-teal",
    "dusty-teal",
  ],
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
    ["Warm Camel / Mustard", ["#B58958", "#B88B3A"], WARM_CAMEL_MUSTARD_IDS],
    ["Pale Pastels", ["#E4BCC6", "#C2DBCB", "#E9DFA0"], PALE_PASTEL_SWATCH_IDS],
    ["Neons", ["#39FF14", "#FF2A85", "#FFF01F"], NEON_SWATCH_IDS],
  ],
  contrastCautions: [
    [
      "Stark Optic White (matte weaves/layering)",
      ["#FFFFFF"],
      ["white", "crisp-white"],
    ],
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
    ["Muddy Browns", ["#7A634E", "#8B7765", "#6B5B45"], MUDDY_BROWN_SWATCH_IDS],
    [
      "Washed-Out Pastels",
      ["#E4BCC6", "#C2DBCB", "#E9DFA0"],
      PALE_PASTEL_SWATCH_IDS,
    ],
  ],
  contrastCautions: [],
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
  accentOverridesByTrack: {
    menswear: ["terracotta", "burgundy", "amber"],
  },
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
  avoid: [["Neons", ["#39FF14", "#FF2A85", "#FFF01F"], NEON_SWATCH_IDS]],
  contrastCautions: [
    ["Jet Black", ["#0A0A0A"], ["black"]],
    [
      "Heavy Charcoal (soften with heathered/warm-gray alternatives)",
      ["#3E4246"],
      ["charcoal"],
    ],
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
  accentOverridesByTrack: {
    menswear: ["rust", "burgundy", "mustard"],
  },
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
    ["Icy Pastels", ["#D6EEFF", "#E5D4FF", "#FFD6EC"], ICY_PASTEL_SWATCH_IDS],
    ["Neons", ["#39FF14", "#FF2A85", "#FFF01F"], NEON_SWATCH_IDS],
  ],
  contrastCautions: [
    [
      "Stark Optic White (prefer ivory/matte Oxford)",
      ["#FFFFFF"],
      ["white", "crisp-white"],
    ],
    ["Jet Black (formalwear only)", ["#0A0A0A"], ["black"]],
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
  accentOverridesByTrack: {
    menswear: ["burgundy", "rust", "amber"],
  },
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
    ["Icy Pastels", ["#D6EEFF", "#E5D4FF", "#FFD6EC"], ICY_PASTEL_SWATCH_IDS],
    ["Neons", ["#39FF14", "#FF2A85", "#FFF01F"], NEON_SWATCH_IDS],
  ],
  contrastCautions: [
    [
      "Stark Optic White (prefer ivory/matte Oxford)",
      ["#FFFFFF"],
      ["white", "crisp-white"],
    ],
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
    ["Muddy Grays", ["#7F8285", "#909396"], MUDDY_GRAY_SWATCH_IDS],
    [
      "Dusty Pastels",
      ["#E4BCC6", "#C2DBCB", "#E9DFA0"],
      DUSTY_PASTEL_SWATCH_IDS,
    ],
  ],
  contrastCautions: [
    ["Heavy Jet Black (formalwear only)", ["#0A0A0A"], ["black"]],
  ],
};

export const PALETTE_DEFINITIONS: readonly PaletteDefinition[] = [
  MID_COOL_DEFINITION,
  LIGHT_COOL_DEFINITION,
  DEEP_COOL_DEFINITION,
  CRISP_COOL_DEFINITION,
  LIGHT_WARM_DEFINITION,
  MID_WARM_DEFINITION,
  DEEP_WARM_DEFINITION,
  CRISP_WARM_DEFINITION,
];

export const PALETTE_DEFINITIONS_BY_ID: Readonly<
  Record<PaletteId, PaletteDefinition>
> = {
  "mid-cool": MID_COOL_DEFINITION,
  "light-cool": LIGHT_COOL_DEFINITION,
  "deep-cool": DEEP_COOL_DEFINITION,
  "crisp-cool": CRISP_COOL_DEFINITION,
  "light-warm": LIGHT_WARM_DEFINITION,
  "mid-warm": MID_WARM_DEFINITION,
  "deep-warm": DEEP_WARM_DEFINITION,
  "crisp-warm": CRISP_WARM_DEFINITION,
};

export const DEFAULT_PALETTE_ID: PaletteId = "mid-cool";
export const DEFAULT_COLOR_APPETITE: ColorAppetite = "balanced";

export const ACCENT_COUNT_BY_APPETITE: Readonly<Record<ColorAppetite, number>> =
  {
    minimal: 1,
    balanced: 2,
    rich: 3,
  };

export const TARGET_ACCENT_RATIO_BY_APPETITE: Readonly<
  Record<ColorAppetite, number>
> = {
  minimal: 0.08,
  balanced: 0.16,
  rich: 0.24,
};
