import {
  DEFAULT_PALETTE_HARMONY,
  DEFAULT_PALETTE_VIBRANCY,
} from "../lib/paletteTuning";
import {
  computeStarterCounts,
  DEFAULT_STARTER_ROUTINE,
  GARMENT_POOLS,
} from "../lib/scheduleSizing";
import {
  type Category,
  type ColorAppetite,
  type ColorPalette,
  type ColorSwatch,
  GARMENT_CATEGORY_BY_TYPE,
  type GarmentType,
  type PaletteId,
  type PaletteMoodTuning,
  type Season,
  type StarterRoutine,
  type WardrobeItem,
} from "../types/wardrobe";
import { DEFAULT_COLOR_APPETITE, resolvePalette } from "./palettes";
import { SWATCH_CATALOG_LIST } from "./swatchCatalog";

export const MAX_VIVID_ITEMS = 2;

export const VIVID_ELIGIBLE_GARMENT_TYPES: ReadonlySet<GarmentType> = new Set([
  "crewneck-tee",
  "long-sleeve-tee",
  "polo",
  "hoodie",
  "sweater",
  "overshirt",
  "jacket",
  "sneakers",
]);

const VIVID_CATALOG_NAMES: ReadonlySet<string> = new Set(
  SWATCH_CATALOG_LIST.filter((entry) => entry.chroma === "vivid").map(
    (entry) => entry.name,
  ),
);

const VIVID_CATALOG_HEX_TO_NAME: ReadonlyMap<string, string> = new Map(
  SWATCH_CATALOG_LIST.filter((entry) => entry.chroma === "vivid").map(
    (entry) => [entry.hex.toUpperCase(), entry.name],
  ),
);

export type SemanticColorSlot =
  | "blueAnchor"
  | "darkNeutralAnchor"
  | "lightNeutralAnchor"
  | "earthAnchor"
  | "leatherPrimary"
  | "leatherSecondary"
  | "lightBaseTop"
  | "midNeutralTop"
  | "lightBlueTop"
  | "layerMid"
  | "formalAccent"
  | "accentPrimary"
  | "accentSecondary"
  | "accentTertiary";

type SlotMap = Readonly<Record<SemanticColorSlot, string>>;

export const PALETTE_SEEDING_SLOTS: Readonly<Record<PaletteId, SlotMap>> = {
  "mid-cool": {
    blueAnchor: "Navy",
    darkNeutralAnchor: "Charcoal",
    lightNeutralAnchor: "Stone",
    earthAnchor: "Olive",
    leatherPrimary: "Dark Brown",
    leatherSecondary: "Charcoal",
    lightBaseTop: "Soft White",
    midNeutralTop: "Stone",
    lightBlueTop: "Light Blue",
    layerMid: "Pine Green",
    formalAccent: "Burgundy",
    accentPrimary: "Dusty Teal",
    accentSecondary: "Burgundy",
    accentTertiary: "Slate Blue",
  },
  "light-cool": {
    blueAnchor: "Slate Blue",
    darkNeutralAnchor: "Charcoal",
    lightNeutralAnchor: "Taupe",
    earthAnchor: "Sage",
    leatherPrimary: "Dark Brown",
    leatherSecondary: "Taupe",
    lightBaseTop: "Soft White",
    midNeutralTop: "Light Gray",
    lightBlueTop: "Dusty Blue",
    layerMid: "Dusty Blue",
    formalAccent: "Plum",
    accentPrimary: "Dusty Teal",
    accentSecondary: "Plum",
    accentTertiary: "Pine Green",
  },
  "deep-cool": {
    blueAnchor: "Navy",
    darkNeutralAnchor: "Charcoal",
    lightNeutralAnchor: "Slate Blue",
    earthAnchor: "Olive",
    leatherPrimary: "Dark Brown",
    leatherSecondary: "Charcoal",
    lightBaseTop: "Soft White",
    midNeutralTop: "Light Gray",
    lightBlueTop: "Slate Blue",
    layerMid: "Olive",
    formalAccent: "Burgundy",
    accentPrimary: "Deep Teal",
    accentSecondary: "Burgundy",
    accentTertiary: "Plum",
  },
  "crisp-cool": {
    blueAnchor: "Navy",
    darkNeutralAnchor: "Black",
    lightNeutralAnchor: "Charcoal",
    earthAnchor: "Charcoal",
    leatherPrimary: "Black",
    leatherSecondary: "Charcoal",
    lightBaseTop: "Crisp White",
    midNeutralTop: "Light Gray",
    lightBlueTop: "Light Blue",
    layerMid: "Charcoal",
    formalAccent: "Burgundy",
    accentPrimary: "Burgundy",
    accentSecondary: "Emerald",
    accentTertiary: "Royal Blue",
  },
  "light-warm": {
    blueAnchor: "Navy",
    darkNeutralAnchor: "Navy",
    lightNeutralAnchor: "Sand",
    earthAnchor: "Tan",
    leatherPrimary: "Tan",
    leatherSecondary: "Sand",
    lightBaseTop: "Off-White",
    midNeutralTop: "Sage",
    lightBlueTop: "Sky Blue",
    layerMid: "Sage",
    formalAccent: "Teal",
    accentPrimary: "Terracotta",
    accentSecondary: "Teal",
    accentTertiary: "Amber",
  },
  "mid-warm": {
    blueAnchor: "Dark Indigo",
    darkNeutralAnchor: "Chocolate Brown",
    lightNeutralAnchor: "Khaki",
    earthAnchor: "Olive",
    leatherPrimary: "Chocolate Brown",
    leatherSecondary: "Khaki",
    lightBaseTop: "Cream",
    midNeutralTop: "Taupe",
    lightBlueTop: "Chambray Blue",
    layerMid: "Forest Green",
    formalAccent: "Forest Green",
    accentPrimary: "Rust",
    accentSecondary: "Mustard",
    accentTertiary: "Deep Teal",
  },
  "deep-warm": {
    blueAnchor: "Navy",
    darkNeutralAnchor: "Espresso",
    lightNeutralAnchor: "Camel",
    earthAnchor: "Forest Green",
    leatherPrimary: "Espresso",
    leatherSecondary: "Camel",
    lightBaseTop: "Ivory",
    midNeutralTop: "Warm Gray",
    lightBlueTop: "Chambray Blue",
    layerMid: "Forest Green",
    formalAccent: "Burgundy",
    accentPrimary: "Burgundy",
    accentSecondary: "Deep Teal",
    accentTertiary: "Amber",
  },
  "crisp-warm": {
    blueAnchor: "Navy",
    darkNeutralAnchor: "Chocolate Brown",
    lightNeutralAnchor: "Camel",
    earthAnchor: "Olive",
    leatherPrimary: "Camel",
    leatherSecondary: "Chocolate Brown",
    lightBaseTop: "Ivory",
    midNeutralTop: "Camel",
    lightBlueTop: "Sky Blue",
    layerMid: "Olive",
    formalAccent: "Emerald",
    accentPrimary: "Terracotta",
    accentSecondary: "Emerald",
    accentTertiary: "Amber",
  },
};

type SlotSequence = readonly [SemanticColorSlot, ...SemanticColorSlot[]];

interface StarterTemplate {
  readonly slotKey: string;
  readonly garmentType: GarmentType;
  readonly season: Season;
  readonly titleSuffix: string;
  readonly notes: string;
  readonly slotSequence: SlotSequence;
  readonly slotSequenceByAppetite?: Partial<
    Record<ColorAppetite, SlotSequence>
  >;
}

const STARTER_TEMPLATES: readonly StarterTemplate[] = [
  {
    slotKey: "bottoms-jeans",
    garmentType: "jeans",
    season: "Year-Round",
    titleSuffix: "Jeans",
    notes:
      "Mid-weight 12-13oz cotton denim with a clean straight leg and no distressing.",
    slotSequence: ["blueAnchor", "darkNeutralAnchor", "lightNeutralAnchor"],
  },
  {
    slotKey: "bottoms-chinos",
    garmentType: "chinos",
    season: "Year-Round",
    titleSuffix: "Chinos",
    notes:
      "Brushed cotton twill with light stretch; hemmed with minimal break for casual or smart wear.",
    slotSequence: [
      "lightNeutralAnchor",
      "blueAnchor",
      "earthAnchor",
      "darkNeutralAnchor",
    ],
  },
  {
    slotKey: "bottoms-trousers",
    garmentType: "trousers",
    season: "Year-Round",
    titleSuffix: "Trousers",
    notes:
      "Four-season worsted wool or wool-blend drape; tailored waist with a gentle taper.",
    slotSequence: [
      "darkNeutralAnchor",
      "blueAnchor",
      "leatherPrimary",
      "lightNeutralAnchor",
      "earthAnchor",
    ],
  },
  {
    slotKey: "bottoms-shorts",
    garmentType: "shorts",
    season: "Warm",
    titleSuffix: "Chino Shorts",
    notes:
      "7-inch or 8-inch inseam in breathable organic cotton twill sitting cleanly above the knee.",
    slotSequence: [
      "earthAnchor",
      "lightNeutralAnchor",
      "blueAnchor",
      "darkNeutralAnchor",
    ],
  },
  {
    slotKey: "bottoms-lounge-shorts",
    garmentType: "lounge-shorts",
    season: "Warm",
    titleSuffix: "Lounge Shorts",
    notes:
      "Soft French terry or lightweight cotton-blend drawstring shorts with a relaxed 6-to-7-inch inseam.",
    slotSequence: [
      "darkNeutralAnchor",
      "blueAnchor",
      "lightNeutralAnchor",
      "earthAnchor",
      "midNeutralTop",
      "darkNeutralAnchor",
      "blueAnchor",
    ],
  },
  {
    slotKey: "bottoms-joggers",
    garmentType: "joggers",
    season: "Cold",
    titleSuffix: "Joggers",
    notes:
      "Structured heavyweight French terry with a tailored ankle cuff for travel and off-duty days.",
    slotSequence: [
      "darkNeutralAnchor",
      "blueAnchor",
      "earthAnchor",
      "lightNeutralAnchor",
      "midNeutralTop",
    ],
  },
  {
    slotKey: "shoes-sneakers",
    garmentType: "sneakers",
    season: "Year-Round",
    titleSuffix: "Sneakers",
    notes:
      "Low-profile full-grain leather court sneakers with tonal stitching and minimal branding.",
    slotSequence: ["lightBaseTop", "lightNeutralAnchor"],
  },
  {
    slotKey: "shoes-boots",
    garmentType: "boots",
    season: "Cold",
    titleSuffix: "Boots",
    notes:
      "Goodyear-welted calfskin or suede with a slim rubber lug sole for wet weather.",
    slotSequence: ["leatherPrimary", "leatherSecondary"],
  },
  {
    slotKey: "shoes-loafers",
    garmentType: "loafers",
    season: "Warm",
    titleSuffix: "Loafers",
    notes:
      "Unlined leather or suede loafers suited for sockless summer wear and smart-casual trousers.",
    slotSequence: ["leatherPrimary", "leatherSecondary"],
  },
  {
    slotKey: "shoes-dress-shoes",
    garmentType: "dress-shoes",
    season: "Year-Round",
    titleSuffix: "Dress Shoes",
    notes:
      "Plain-toe full-grain leather derbies that bridge tailored trousers and dark denim.",
    slotSequence: ["leatherPrimary", "leatherSecondary"],
  },
  {
    slotKey: "shoes-oxfords",
    garmentType: "oxfords",
    season: "Year-Round",
    titleSuffix: "Oxfords",
    notes:
      "Closed-lacing cap-toe calfskin oxfords with a sleek leather sole for suits and formal events.",
    slotSequence: ["leatherPrimary", "leatherSecondary"],
  },
  {
    slotKey: "base-tops-crewneck-tee",
    garmentType: "crewneck-tee",
    season: "Year-Round",
    titleSuffix: "Crewneck Tee",
    notes:
      "180-210gsm combed cotton jersey with a ribbed collar that holds its shape alone or under layers.",
    slotSequence: [
      "lightBaseTop",
      "midNeutralTop",
      "blueAnchor",
      "earthAnchor",
      "lightBlueTop",
      "accentPrimary",
      "layerMid",
      "darkNeutralAnchor",
      "accentSecondary",
    ],
    slotSequenceByAppetite: {
      minimal: [
        "lightBaseTop",
        "midNeutralTop",
        "blueAnchor",
        "earthAnchor",
        "lightBlueTop",
        "darkNeutralAnchor",
        "layerMid",
        "accentPrimary",
      ],
      rich: [
        "lightBaseTop",
        "midNeutralTop",
        "blueAnchor",
        "accentPrimary",
        "layerMid",
        "earthAnchor",
        "lightBlueTop",
        "accentSecondary",
        "darkNeutralAnchor",
        "accentTertiary",
      ],
    },
  },
  {
    slotKey: "base-tops-long-sleeve-tee",
    garmentType: "long-sleeve-tee",
    season: "Cold",
    titleSuffix: "Long-Sleeve Tee",
    notes:
      "Mid-weight interlock cotton with snug ribbed cuffs for easy layering under overshirts or hoodies.",
    slotSequence: [
      "lightBaseTop",
      "midNeutralTop",
      "accentPrimary",
      "lightBlueTop",
      "blueAnchor",
    ],
    slotSequenceByAppetite: {
      minimal: [
        "lightBaseTop",
        "midNeutralTop",
        "lightBlueTop",
        "blueAnchor",
        "earthAnchor",
      ],
      rich: [
        "lightBaseTop",
        "midNeutralTop",
        "accentTertiary",
        "lightBlueTop",
        "accentPrimary",
      ],
    },
  },
  {
    slotKey: "base-tops-henley",
    garmentType: "henley",
    season: "Cold",
    titleSuffix: "Henley",
    notes:
      "Textured cotton-blend thermal knit with a three-button placket for solo or layered wear.",
    slotSequence: ["midNeutralTop", "accentSecondary"],
    slotSequenceByAppetite: {
      minimal: ["midNeutralTop", "blueAnchor"],
      rich: ["accentTertiary", "midNeutralTop"],
    },
  },
  {
    slotKey: "base-tops-ocbd",
    garmentType: "ocbd",
    season: "Year-Round",
    titleSuffix: "Oxford Button-Down",
    notes:
      "Classic basketweave cotton Oxford cloth with a soft collar roll; works tucked or untucked.",
    slotSequence: [
      "lightBaseTop",
      "lightBlueTop",
      "midNeutralTop",
      "layerMid",
      "lightBaseTop",
      "accentSecondary",
      "lightBlueTop",
    ],
  },
  {
    slotKey: "base-tops-flannel",
    garmentType: "flannel",
    season: "Cold",
    titleSuffix: "Flannel Shirt",
    notes:
      "Double-brushed cotton flannel with subtle depth; worn buttoned or open over a tee.",
    slotSequence: ["accentPrimary", "accentSecondary", "layerMid"],
    slotSequenceByAppetite: {
      minimal: ["accentPrimary", "layerMid", "blueAnchor"],
      rich: ["accentPrimary", "accentTertiary", "accentSecondary"],
    },
  },
  {
    slotKey: "base-tops-short-sleeve-shirt",
    garmentType: "short-sleeve-shirt",
    season: "Warm",
    titleSuffix: "Short-Sleeve Shirt",
    notes:
      "Breathable linen-cotton slub weave with a relaxed drape and straight hem.",
    slotSequence: [
      "lightBaseTop",
      "lightBlueTop",
      "accentPrimary",
      "accentSecondary",
    ],
    slotSequenceByAppetite: {
      minimal: ["lightBaseTop", "lightBlueTop", "layerMid"],
      rich: ["lightBlueTop", "accentPrimary", "lightBaseTop", "accentTertiary"],
    },
  },
  {
    slotKey: "base-tops-polo",
    garmentType: "polo",
    season: "Warm",
    titleSuffix: "Polo",
    notes:
      "Open-weave cotton piqué or fine-gauge knit with a structured collar that stays crisp.",
    slotSequence: [
      "accentSecondary",
      "blueAnchor",
      "lightBaseTop",
      "midNeutralTop",
    ],
    slotSequenceByAppetite: {
      minimal: ["blueAnchor", "lightBaseTop", "midNeutralTop", "accentPrimary"],
      rich: ["accentSecondary", "accentTertiary", "blueAnchor", "lightBaseTop"],
    },
  },
  {
    slotKey: "base-tops-dress-shirt",
    garmentType: "dress-shirt",
    season: "Year-Round",
    titleSuffix: "Dress Shirt",
    notes:
      "Crisp two-ply cotton poplin or fine twill with a spread collar, clean pocketless front, and tailored cuffs.",
    slotSequence: [
      "lightBaseTop",
      "lightBlueTop",
      "lightBaseTop",
      "midNeutralTop",
    ],
  },
  {
    slotKey: "layers-hoodie",
    garmentType: "hoodie",
    season: "Cold",
    titleSuffix: "Hoodie",
    notes:
      "Mid-to-heavyweight loopback French terry or fleece hoodie (pullover or full-zip) with a clean structured hood.",
    slotSequence: [
      "darkNeutralAnchor",
      "accentPrimary",
      "blueAnchor",
      "earthAnchor",
    ],
    slotSequenceByAppetite: {
      minimal: [
        "darkNeutralAnchor",
        "blueAnchor",
        "earthAnchor",
        "midNeutralTop",
      ],
      rich: [
        "darkNeutralAnchor",
        "accentPrimary",
        "blueAnchor",
        "accentTertiary",
      ],
    },
  },
  {
    slotKey: "layers-sweater",
    garmentType: "sweater",
    season: "Cold",
    titleSuffix: "Sweater",
    notes:
      "Fine 12-gauge extra-fine merino wool; warm without bulk over tees or collared shirts.",
    slotSequence: [
      "accentPrimary",
      "blueAnchor",
      "darkNeutralAnchor",
      "layerMid",
    ],
    slotSequenceByAppetite: {
      minimal: [
        "layerMid",
        "blueAnchor",
        "darkNeutralAnchor",
        "lightNeutralAnchor",
      ],
      rich: [
        "accentSecondary",
        "accentTertiary",
        "blueAnchor",
        "darkNeutralAnchor",
      ],
    },
  },
  {
    slotKey: "layers-quarter-zip",
    garmentType: "quarter-zip",
    season: "Cold",
    titleSuffix: "Quarter-Zip",
    notes:
      "Mid-weight merino or cotton-cashmere knit with a tonal zipper for smart cold-weather layering.",
    slotSequence: ["accentSecondary", "blueAnchor"],
    slotSequenceByAppetite: {
      minimal: ["darkNeutralAnchor", "blueAnchor"],
      rich: ["accentPrimary", "accentTertiary"],
    },
  },
  {
    slotKey: "layers-cardigan",
    garmentType: "cardigan",
    season: "Cold",
    titleSuffix: "Cardigan",
    notes:
      "Substantial lambswool or cotton-merino knit that doubles as indoor outerwear.",
    slotSequence: ["darkNeutralAnchor", "accentPrimary", "lightNeutralAnchor"],
    slotSequenceByAppetite: {
      minimal: ["darkNeutralAnchor", "blueAnchor", "lightNeutralAnchor"],
      rich: ["accentTertiary", "darkNeutralAnchor", "lightNeutralAnchor"],
    },
  },
  {
    slotKey: "layers-overshirt",
    garmentType: "overshirt",
    season: "Cold",
    titleSuffix: "Overshirt",
    notes:
      "Heavy 9-11oz brushed cotton twill cut slightly boxy to layer cleanly over knitwear.",
    slotSequence: ["blueAnchor", "layerMid", "accentPrimary"],
    slotSequenceByAppetite: {
      minimal: ["blueAnchor", "earthAnchor", "lightNeutralAnchor"],
      rich: ["blueAnchor", "accentTertiary", "earthAnchor"],
    },
  },
  {
    slotKey: "layers-blazer",
    garmentType: "blazer",
    season: "Year-Round",
    titleSuffix: "Blazer",
    notes:
      "Soft-shouldered hopsack wool or cotton-linen blend that dresses up denim or trousers.",
    slotSequence: ["blueAnchor", "darkNeutralAnchor", "lightNeutralAnchor"],
  },
  {
    slotKey: "layers-suit",
    garmentType: "suit",
    season: "Year-Round",
    titleSuffix: "Suit",
    notes:
      "Two-piece worsted wool suit with structured shoulders, notch lapels, and matching tailored trousers.",
    slotSequence: [
      "darkNeutralAnchor",
      "blueAnchor",
      "lightNeutralAnchor",
      "earthAnchor",
    ],
  },
  {
    slotKey: "layers-jacket",
    garmentType: "jacket",
    season: "Year-Round",
    titleSuffix: "Jacket",
    notes:
      "Weather-resistant outer layer—cotton canvas, nylon, or technical shell with clean utility pockets.",
    slotSequence: ["earthAnchor", "blueAnchor"],
  },
  {
    slotKey: "layers-coat",
    garmentType: "coat",
    season: "Cold",
    titleSuffix: "Coat",
    notes:
      "Mid-thigh tailored melton wool coat sized to skim comfortably over a blazer or knit.",
    slotSequence: ["darkNeutralAnchor", "blueAnchor", "lightNeutralAnchor"],
  },
  {
    slotKey: "accessories-belt",
    garmentType: "belt",
    season: "Year-Round",
    titleSuffix: "Belt",
    notes:
      "1.25-inch full-grain vegetable-tanned leather strap with a matte brushed buckle.",
    slotSequence: ["leatherPrimary"],
  },
  {
    slotKey: "accessories-watch",
    garmentType: "watch",
    season: "Year-Round",
    titleSuffix: "Watch",
    notes:
      "38mm brushed steel case with a clean dial and interchangeable leather or nylon strap.",
    slotSequence: ["midNeutralTop", "leatherPrimary", "leatherSecondary"],
  },
  {
    slotKey: "accessories-sunglasses",
    garmentType: "sunglasses",
    season: "Warm",
    titleSuffix: "Sunglasses",
    notes:
      "Medium-scale keyhole bridge frame in cured cellulose acetate with polarized lenses.",
    slotSequence: ["darkNeutralAnchor"],
  },
  {
    slotKey: "accessories-bag",
    garmentType: "bag",
    season: "Year-Round",
    titleSuffix: "Bag",
    notes:
      "Heavy 18oz waxed canvas with reinforced leather handles for daily carry or overnight trips.",
    slotSequence: ["blueAnchor"],
  },
  {
    slotKey: "accessories-tie",
    garmentType: "tie",
    season: "Year-Round",
    titleSuffix: "Tie",
    notes:
      "Classic 3-inch silk grenadine or woven twill necktie in a versatile solid tone.",
    slotSequence: [
      "blueAnchor",
      "formalAccent",
      "darkNeutralAnchor",
      "accentPrimary",
      "accentSecondary",
    ],
    slotSequenceByAppetite: {
      minimal: ["blueAnchor", "darkNeutralAnchor", "formalAccent", "layerMid"],
      rich: ["blueAnchor", "formalAccent", "accentPrimary", "accentTertiary"],
    },
  },
  {
    slotKey: "accessories-pocket-square",
    garmentType: "pocket-square",
    season: "Year-Round",
    titleSuffix: "Pocket Square",
    notes:
      "Hand-rolled linen or silk pocket square folded cleanly for suit breast pockets.",
    slotSequence: ["lightBaseTop", "formalAccent"],
    slotSequenceByAppetite: {
      minimal: ["lightBaseTop", "midNeutralTop"],
      rich: ["lightBaseTop", "formalAccent"],
    },
  },
];

function resolveStatementCanonicalName(
  palette: ColorPalette,
  colorName: string,
  colorHex?: string,
): string | null {
  if (colorHex !== undefined) {
    const normalizedHex = colorHex.trim().toUpperCase();
    const paletteHexMatch = palette.swatches.find(
      (entry) =>
        entry.isStatement === true && entry.hex.toUpperCase() === normalizedHex,
    );
    if (paletteHexMatch) {
      return paletteHexMatch.name;
    }
    const catalogHexName = VIVID_CATALOG_HEX_TO_NAME.get(normalizedHex);
    if (catalogHexName !== undefined) {
      return catalogHexName;
    }
  }
  const swatch = palette.swatches.find((entry) => entry.name === colorName);
  if (swatch) {
    return swatch.isStatement === true ? swatch.name : null;
  }
  return VIVID_CATALOG_NAMES.has(colorName) ? colorName : null;
}

function isStatementColor(
  palette: ColorPalette,
  colorName: string,
  colorHex?: string,
): boolean {
  return resolveStatementCanonicalName(palette, colorName, colorHex) !== null;
}

interface VividTracker {
  totalCount: number;
  byCategory: Record<Category, number>;
  categoryColorCounts: Record<Category, Map<string, number>>;
  usedVividColors: Set<string>;
}

function createVividTracker(
  palette: ColorPalette,
  existingItems: readonly WardrobeItem[] = [],
): VividTracker {
  const byCategory: Record<Category, number> = {
    "Base Tops": 0,
    Bottoms: 0,
    "Layers & Outerwear": 0,
    Shoes: 0,
    Accessories: 0,
  };
  const categoryColorCounts: Record<Category, Map<string, number>> = {
    "Base Tops": new Map(),
    Bottoms: new Map(),
    "Layers & Outerwear": new Map(),
    Shoes: new Map(),
    Accessories: new Map(),
  };
  const usedVividColors = new Set<string>();

  let totalCount = 0;
  for (const item of existingItems) {
    const colorMap = categoryColorCounts[item.category];
    colorMap.set(item.colorName, (colorMap.get(item.colorName) ?? 0) + 1);
    const canonicalStatement = resolveStatementCanonicalName(
      palette,
      item.colorName,
      item.colorHex,
    );
    if (canonicalStatement !== null) {
      totalCount += 1;
      byCategory[item.category] += 1;
      usedVividColors.add(canonicalStatement);
    }
  }

  return { totalCount, byCategory, categoryColorCounts, usedVividColors };
}

function isStatementAllowed(
  garmentType: GarmentType,
  category: Category,
  tracker: VividTracker,
): boolean {
  if (!VIVID_ELIGIBLE_GARMENT_TYPES.has(garmentType)) {
    return false;
  }
  if (tracker.totalCount >= MAX_VIVID_ITEMS) {
    return false;
  }
  if (category === "Bottoms") {
    return false;
  }
  if (category === "Base Tops" && tracker.byCategory["Base Tops"] >= 1) {
    return false;
  }
  return true;
}

function pickUnusedVividColor(
  palette: ColorPalette,
  preferredColor: string,
  tracker: VividTracker,
): string | null {
  if (!tracker.usedVividColors.has(preferredColor)) {
    return preferredColor;
  }
  const alternative = palette.swatches.find(
    (swatch) =>
      swatch.isStatement === true && !tracker.usedVividColors.has(swatch.name),
  );
  return alternative?.name ?? null;
}

function recordAllocatedColor(
  tracker: VividTracker,
  palette: ColorPalette,
  category: Category,
  colorName: string,
): void {
  const colorMap = tracker.categoryColorCounts[category];
  colorMap.set(colorName, (colorMap.get(colorName) ?? 0) + 1);
  if (isStatementColor(palette, colorName)) {
    tracker.totalCount += 1;
    tracker.byCategory[category] += 1;
    tracker.usedVividColors.add(colorName);
  }
}

function resolveSlotColor(
  slot: SemanticColorSlot,
  slotMap: SlotMap,
  palette: ColorPalette,
  activeNames: ReadonlySet<string>,
  isDefaultMood: boolean,
): string {
  const anyFallback =
    palette.topsAndLayers[0] ??
    palette.anchors[0] ??
    palette.swatches[0]?.name ??
    "";

  if (
    slot === "accentPrimary" ||
    slot === "accentSecondary" ||
    slot === "accentTertiary"
  ) {
    if (isDefaultMood) {
      const staticName = slotMap[slot];
      if (activeNames.has(staticName)) {
        return staticName;
      }
      return activeNames.has(slotMap.layerMid)
        ? slotMap.layerMid
        : slotMap.blueAnchor;
    }
    if (slot === "accentPrimary") {
      return palette.accents[0] ?? anyFallback;
    }
    if (slot === "accentSecondary") {
      return palette.accents[1] ?? palette.accents[0] ?? anyFallback;
    }
    return palette.accents[2] ?? palette.accents[0] ?? anyFallback;
  }

  const staticName = slotMap[slot];
  if (activeNames.has(staticName)) {
    return staticName;
  }

  const anchors = palette.anchors;
  const tops = palette.topsAndLayers;
  const anchorFallback = anchors[0] ?? anyFallback;
  const topFallback = tops[0] ?? anyFallback;

  switch (slot) {
    case "blueAnchor":
      return anchors[0] ?? anchorFallback;
    case "darkNeutralAnchor":
      return anchors[1] ?? anchorFallback;
    case "lightNeutralAnchor":
    case "earthAnchor":
      return anchors[2] ?? anchors[1] ?? anchorFallback;
    case "leatherPrimary":
      return anchors[anchors.length - 1] ?? anchorFallback;
    case "leatherSecondary":
      return anchors[1] ?? anchorFallback;
    case "lightBaseTop":
      return tops[0] ?? topFallback;
    case "midNeutralTop":
      return tops[1] ?? topFallback;
    case "lightBlueTop":
      return tops[2] ?? tops[1] ?? topFallback;
    case "layerMid":
      return tops[3] ?? tops[2] ?? tops[1] ?? topFallback;
    case "formalAccent":
      return (
        palette.swatches.find(
          (swatch) => swatch.role === "accent" && swatch.isStatement !== true,
        )?.name ??
        tops[3] ??
        tops[2] ??
        anchorFallback
      );
  }
}

function getColorSequence(
  template: StarterTemplate,
  paletteId: PaletteId,
  palette: ColorPalette,
  colorAppetite: ColorAppetite,
  isDefaultMood: boolean,
): readonly [string, ...string[]] {
  const slotMap = PALETTE_SEEDING_SLOTS[paletteId];
  const activeNames = new Set(palette.swatches.map((swatch) => swatch.name));
  const fallbackColor =
    palette.topsAndLayers[0] ??
    palette.anchors[0] ??
    palette.swatches[0]?.name ??
    "";
  const sequence =
    template.slotSequenceByAppetite?.[colorAppetite] ?? template.slotSequence;
  const deduped: string[] = [];
  const seenSlots = new Set<SemanticColorSlot>();
  const seenColors = new Set<string>();

  for (const slot of sequence) {
    const colorName = resolveSlotColor(
      slot,
      slotMap,
      palette,
      activeNames,
      isDefaultMood,
    );
    const isIntentionalSlotRepeat = seenSlots.has(slot);
    seenSlots.add(slot);

    if (deduped[deduped.length - 1] === colorName) {
      continue;
    }
    if (!isIntentionalSlotRepeat && seenColors.has(colorName)) {
      continue;
    }

    deduped.push(colorName);
    seenColors.add(colorName);
  }

  const first = deduped[0];
  if (!first) {
    return [fallbackColor];
  }
  return [first, ...deduped.slice(1)];
}

function resolveSwatch(palette: ColorPalette, colorName: string): ColorSwatch {
  const swatch =
    palette.swatches.find((entry) => entry.name === colorName) ??
    palette.swatches[0];
  if (!swatch) {
    throw new Error(`Palette "${palette.id}" has no swatches.`);
  }
  return swatch;
}

function pickNonStatementColor(
  category: Category,
  palette: ColorPalette,
  colorList: readonly [string, ...string[]],
  startIndex: number,
  typeColorCounts: ReadonlyMap<string, number>,
  tracker: VividTracker,
): string {
  const sequenceCandidates: string[] = [];
  const seenCandidates = new Set<string>();

  for (let offset = 1; offset <= colorList.length; offset += 1) {
    const candidate = colorList[(startIndex + offset) % colorList.length];
    if (
      candidate !== undefined &&
      !isStatementColor(palette, candidate) &&
      !seenCandidates.has(candidate)
    ) {
      seenCandidates.add(candidate);
      sequenceCandidates.push(candidate);
    }
  }

  const fallbackSources =
    category === "Bottoms" || category === "Shoes"
      ? [...palette.anchors, ...palette.topsAndLayers]
      : [...palette.topsAndLayers, ...palette.anchors];

  const fallbackCandidates: string[] = [];
  for (const candidate of fallbackSources) {
    if (
      !isStatementColor(palette, candidate) &&
      !seenCandidates.has(candidate)
    ) {
      seenCandidates.add(candidate);
      fallbackCandidates.push(candidate);
    }
  }

  const unusedSequence = sequenceCandidates.find(
    (candidate) => (typeColorCounts.get(candidate) ?? 0) === 0,
  );
  if (unusedSequence !== undefined) {
    return unusedSequence;
  }

  const categoryCounts = tracker.categoryColorCounts[category];
  let bestFallbackUnused: string | undefined;
  let bestFallbackCategoryCount = Number.POSITIVE_INFINITY;
  for (const candidate of fallbackCandidates) {
    if ((typeColorCounts.get(candidate) ?? 0) > 0) {
      continue;
    }
    const categoryCount = categoryCounts.get(candidate) ?? 0;
    if (categoryCount < bestFallbackCategoryCount) {
      bestFallbackCategoryCount = categoryCount;
      bestFallbackUnused = candidate;
    }
  }
  if (bestFallbackUnused !== undefined) {
    return bestFallbackUnused;
  }

  const allCandidates = [...sequenceCandidates, ...fallbackCandidates];
  let bestRepeat: string | undefined;
  let bestTypeCount = Number.POSITIVE_INFINITY;
  let bestCategoryCount = Number.POSITIVE_INFINITY;
  for (const candidate of allCandidates) {
    const typeCount = typeColorCounts.get(candidate) ?? 0;
    const categoryCount = categoryCounts.get(candidate) ?? 0;
    if (
      typeCount < bestTypeCount ||
      (typeCount === bestTypeCount && categoryCount < bestCategoryCount)
    ) {
      bestTypeCount = typeCount;
      bestCategoryCount = categoryCount;
      bestRepeat = candidate;
    }
  }

  return (
    bestRepeat ??
    palette.swatches.find((swatch) => !swatch.isStatement)?.name ??
    palette.swatches[0]?.name ??
    ""
  );
}

function allocateUniqueId(
  paletteId: PaletteId,
  slotKey: string,
  usedIds: Set<string>,
): string {
  const baseId = `starter-${paletteId}-${slotKey}`;
  if (!usedIds.has(baseId)) {
    usedIds.add(baseId);
    return baseId;
  }

  let suffix = 2;
  let candidate = `${baseId}-${suffix}`;
  while (usedIds.has(candidate)) {
    suffix += 1;
    candidate = `${baseId}-${suffix}`;
  }
  usedIds.add(candidate);
  return candidate;
}

function pickMissingColors(
  template: StarterTemplate,
  paletteId: PaletteId,
  palette: ColorPalette,
  colorAppetite: ColorAppetite,
  existingItems: readonly WardrobeItem[],
  targetCount: number,
  tracker: VividTracker,
  isDefaultMood: boolean,
): string[] {
  const neededCount = targetCount - existingItems.length;
  if (neededCount <= 0) {
    return [];
  }

  const category = GARMENT_CATEGORY_BY_TYPE[template.garmentType];
  const colorList = getColorSequence(
    template,
    paletteId,
    palette,
    colorAppetite,
    isDefaultMood,
  );
  const remainingByColor = new Map<string, number>();
  const typeColorCounts = new Map<string, number>();
  for (const item of existingItems) {
    remainingByColor.set(
      item.colorName,
      (remainingByColor.get(item.colorName) ?? 0) + 1,
    );
    typeColorCounts.set(
      item.colorName,
      (typeColorCounts.get(item.colorName) ?? 0) + 1,
    );
  }

  const consumedEarly = new Set<string>();
  const missingColors: string[] = [];

  for (let index = 0; index < targetCount; index += 1) {
    const plannedColor = colorList[index % colorList.length] ?? colorList[0];
    const availableCount = remainingByColor.get(plannedColor) ?? 0;
    if (availableCount > 0) {
      remainingByColor.set(plannedColor, availableCount - 1);
      continue;
    }

    const plannedIsStatement = isStatementColor(palette, plannedColor);
    const statementAllowed = isStatementAllowed(
      template.garmentType,
      category,
      tracker,
    );

    let chosenColor: string;
    if (
      (plannedIsStatement && !statementAllowed) ||
      (!plannedIsStatement && consumedEarly.has(plannedColor))
    ) {
      chosenColor = pickNonStatementColor(
        category,
        palette,
        colorList,
        index,
        typeColorCounts,
        tracker,
      );
      consumedEarly.add(chosenColor);
    } else if (plannedIsStatement && statementAllowed) {
      const vividCandidate = pickUnusedVividColor(
        palette,
        plannedColor,
        tracker,
      );
      if (vividCandidate !== null) {
        chosenColor = vividCandidate;
      } else {
        chosenColor = pickNonStatementColor(
          category,
          palette,
          colorList,
          index,
          typeColorCounts,
          tracker,
        );
        consumedEarly.add(chosenColor);
      }
    } else {
      chosenColor = plannedColor;
    }

    typeColorCounts.set(
      chosenColor,
      (typeColorCounts.get(chosenColor) ?? 0) + 1,
    );
    recordAllocatedColor(tracker, palette, category, chosenColor);
    missingColors.push(chosenColor);

    if (missingColors.length >= neededCount) {
      break;
    }
  }

  return missingColors;
}

function buildTemplateItem(
  template: StarterTemplate,
  palette: ColorPalette,
  colorName: string,
  usedIds: Set<string>,
): WardrobeItem {
  const swatch = resolveSwatch(palette, colorName);

  return {
    id: allocateUniqueId(palette.id, template.slotKey, usedIds),
    title: `${swatch.name} ${template.titleSuffix}`,
    category: GARMENT_CATEGORY_BY_TYPE[template.garmentType],
    garmentType: template.garmentType,
    colorName: swatch.name,
    colorHex: swatch.hex,
    season: template.season,
    status: "Need",
    notes: template.notes,
  };
}

/**
 * Generates a schedule- and climate-tailored starter capsule where every item
 * starts at `Need`.
 */
export function buildStarterCapsule(
  paletteId: PaletteId,
  routine: StarterRoutine = DEFAULT_STARTER_ROUTINE,
  colorAppetite: ColorAppetite = DEFAULT_COLOR_APPETITE,
  tuning?: PaletteMoodTuning,
): WardrobeItem[] {
  const isDefaultMood =
    (tuning?.vibrancy ?? DEFAULT_PALETTE_VIBRANCY) ===
      DEFAULT_PALETTE_VIBRANCY &&
    (tuning?.harmony ?? DEFAULT_PALETTE_HARMONY) === DEFAULT_PALETTE_HARMONY;
  const palette = resolvePalette(paletteId, colorAppetite, tuning);
  const counts = computeStarterCounts(routine);
  const items: WardrobeItem[] = [];
  const usedIds = new Set<string>();
  const tracker = createVividTracker(palette);
  const templateByType = new Map(
    STARTER_TEMPLATES.map((template) => [template.garmentType, template]),
  );

  for (const template of STARTER_TEMPLATES) {
    const count = counts[template.garmentType];
    if (count <= 0) {
      continue;
    }

    const allocatedColors = pickMissingColors(
      template,
      paletteId,
      palette,
      colorAppetite,
      [],
      count,
      tracker,
      isDefaultMood,
    );
    for (const colorName of allocatedColors) {
      items.push(buildTemplateItem(template, palette, colorName, usedIds));
    }
  }

  const firstStatementSwatch = palette.swatches.find(
    (swatch) => swatch.isStatement === true,
  );
  if (firstStatementSwatch && tracker.totalCount === 0) {
    const preferredOrder: readonly Category[] = [
      "Layers & Outerwear",
      "Base Tops",
      "Shoes",
    ];
    let targetIndex = -1;
    for (const category of preferredOrder) {
      targetIndex = items.findIndex(
        (item) =>
          item.category === category &&
          VIVID_ELIGIBLE_GARMENT_TYPES.has(item.garmentType),
      );
      if (targetIndex !== -1) {
        break;
      }
    }
    const targetItem = targetIndex !== -1 ? items[targetIndex] : undefined;
    const targetTemplate = targetItem
      ? templateByType.get(targetItem.garmentType)
      : undefined;
    if (targetItem && targetTemplate) {
      items[targetIndex] = {
        ...targetItem,
        title: `${firstStatementSwatch.name} ${targetTemplate.titleSuffix}`,
        colorName: firstStatementSwatch.name,
        colorHex: firstStatementSwatch.hex,
      };
    }
  }

  return items;
}

export interface RoutineSyncPlan {
  readonly toAdd: readonly WardrobeItem[];
  readonly toRemoveIds: readonly string[];
  readonly protectedSurplusCount: number;
  readonly nextItems: WardrobeItem[];
}

/**
 * Computes a non-destructive diff to align an existing wardrobe to a target
 * routine: adds missing `Need` items and trims surplus unbought `Need` items,
 * never altering or removing `Owned` or `Upgrade` pieces.
 */
export function planRoutineSync(
  currentItems: readonly WardrobeItem[],
  paletteId: PaletteId,
  routine: StarterRoutine,
  colorAppetite: ColorAppetite = DEFAULT_COLOR_APPETITE,
  tuning?: PaletteMoodTuning,
): RoutineSyncPlan {
  const isDefaultMood =
    (tuning?.vibrancy ?? DEFAULT_PALETTE_VIBRANCY) ===
      DEFAULT_PALETTE_VIBRANCY &&
    (tuning?.harmony ?? DEFAULT_PALETTE_HARMONY) === DEFAULT_PALETTE_HARMONY;
  const palette = resolvePalette(paletteId, colorAppetite, tuning);
  const targetCounts = computeStarterCounts(routine);
  const usedIds = new Set(currentItems.map((item) => item.id));
  const templateByType = new Map(
    STARTER_TEMPLATES.map((template) => [template.garmentType, template]),
  );
  const pooledTypes = new Set<GarmentType>(
    GARMENT_POOLS.flatMap((pool) => pool.types),
  );
  const toAdd: WardrobeItem[] = [];
  const toRemoveIds: string[] = [];
  let protectedSurplusCount = 0;

  for (const template of STARTER_TEMPLATES) {
    if (pooledTypes.has(template.garmentType)) {
      continue;
    }

    const target = targetCounts[template.garmentType];
    const existing = currentItems.filter(
      (item) => item.garmentType === template.garmentType,
    );

    if (existing.length > target) {
      let remainingToRemove = existing.length - target;
      for (
        let index = existing.length - 1;
        index >= 0 && remainingToRemove > 0;
        index -= 1
      ) {
        const candidate = existing[index];
        if (candidate && candidate.status === "Need") {
          toRemoveIds.push(candidate.id);
          remainingToRemove -= 1;
        }
      }
      protectedSurplusCount += remainingToRemove;
    }
  }

  for (const pool of GARMENT_POOLS) {
    const poolTypeSet = new Set<GarmentType>(pool.types);
    let poolTarget = 0;
    for (const type of pool.types) {
      poolTarget += targetCounts[type];
    }

    const poolExisting = currentItems.filter((item) =>
      poolTypeSet.has(item.garmentType),
    );

    if (poolExisting.length > poolTarget) {
      let remainingToRemove = poolExisting.length - poolTarget;
      for (
        let typeIdx = pool.types.length - 1;
        typeIdx >= 0 && remainingToRemove > 0;
        typeIdx -= 1
      ) {
        const type = pool.types[typeIdx];
        if (!type) continue;
        const itemsOfType = poolExisting.filter(
          (item) => item.garmentType === type,
        );
        for (
          let index = itemsOfType.length - 1;
          index >= 0 && remainingToRemove > 0;
          index -= 1
        ) {
          const candidate = itemsOfType[index];
          if (candidate && candidate.status === "Need") {
            toRemoveIds.push(candidate.id);
            remainingToRemove -= 1;
          }
        }
      }
      protectedSurplusCount += remainingToRemove;
    }
  }

  const removeSet = new Set(toRemoveIds);
  const survivingItems = currentItems.filter((item) => !removeSet.has(item.id));
  const tracker = createVividTracker(palette, survivingItems);

  for (const template of STARTER_TEMPLATES) {
    if (pooledTypes.has(template.garmentType)) {
      continue;
    }

    const target = targetCounts[template.garmentType];
    const existing = survivingItems.filter(
      (item) => item.garmentType === template.garmentType,
    );

    if (existing.length < target) {
      const missingColors = pickMissingColors(
        template,
        paletteId,
        palette,
        colorAppetite,
        existing,
        target,
        tracker,
        isDefaultMood,
      );
      for (const colorName of missingColors) {
        toAdd.push(buildTemplateItem(template, palette, colorName, usedIds));
      }
    }
  }

  for (const pool of GARMENT_POOLS) {
    const poolTypeSet = new Set<GarmentType>(pool.types);
    let poolTarget = 0;
    for (const type of pool.types) {
      poolTarget += targetCounts[type];
    }

    const poolExisting = survivingItems.filter((item) =>
      poolTypeSet.has(item.garmentType),
    );

    if (poolExisting.length < poolTarget) {
      const existingByType = new Map<GarmentType, WardrobeItem[]>();
      for (const type of pool.types) {
        existingByType.set(type, []);
      }
      for (const item of poolExisting) {
        existingByType.get(item.garmentType)?.push(item);
      }

      const missingCount = poolTarget - poolExisting.length;
      for (let step = 0; step < missingCount; step += 1) {
        let chosenType = pool.types[0];
        let minCount = Number.MAX_SAFE_INTEGER;
        for (const type of pool.types) {
          const count = existingByType.get(type)?.length ?? 0;
          if (count < minCount) {
            minCount = count;
            chosenType = type;
          }
        }
        if (!chosenType) continue;
        const template = templateByType.get(chosenType);
        if (!template) continue;

        const existingOfType = existingByType.get(chosenType) ?? [];
        const missingColors = pickMissingColors(
          template,
          paletteId,
          palette,
          colorAppetite,
          existingOfType,
          existingOfType.length + 1,
          tracker,
          isDefaultMood,
        );
        const colorName =
          missingColors[0] ??
          getColorSequence(
            template,
            paletteId,
            palette,
            colorAppetite,
            isDefaultMood,
          )[0];
        const newItem = buildTemplateItem(
          template,
          palette,
          colorName,
          usedIds,
        );
        toAdd.push(newItem);
        existingOfType.push(newItem);
        existingByType.set(chosenType, existingOfType);
      }
    }
  }

  const nextItems = [...survivingItems, ...toAdd];

  return { toAdd, toRemoveIds, protectedSurplusCount, nextItems };
}
