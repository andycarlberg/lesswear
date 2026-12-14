import { isValidHex } from "../lib/color";
import {
  DEFAULT_PALETTE_HARMONY,
  DEFAULT_PALETTE_VIBRANCY,
} from "../lib/paletteTuning";
import {
  computeStarterCounts,
  DEFAULT_STARTER_ROUTINE,
  type GarmentPool,
  getGarmentPools,
} from "../lib/scheduleSizing";
import {
  type Category,
  type Climate,
  type ColorAppetite,
  type ColorPalette,
  type ColorSwatch,
  DEFAULT_WARDROBE_TRACK,
  GARMENT_CATEGORY_BY_TYPE,
  GARMENT_LABEL_BY_TYPE,
  GARMENT_TYPES,
  type GarmentType,
  type PaletteId,
  type PaletteMoodTuning,
  type Season,
  type StarterRoutine,
  WARDROBE_TRACKS,
  type WardrobeItem,
  type WardrobeTrack,
} from "../types/wardrobe";
import {
  CORE_BOTTOM_GARMENT_TYPES,
  FINISH_ORDER_BY_GARMENT_TYPE,
  FOOTWEAR_FIRST_FORBIDDEN_NAMES,
  getSwatchFinishAffinities,
  isFootwearLeadAllowed,
  LEATHER_TONE_NAMES,
  type MaterialFinish,
} from "./garmentMaterials";
import { CANONICAL_LEADS_BY_GARMENT_TYPE } from "./garmentShoppability";
import { DEFAULT_COLOR_APPETITE, resolvePalette } from "./palettes";
import { SWATCH_CATALOG_LIST } from "./swatchCatalog";

export const MAX_VIVID_ITEMS = 2;

export const VIVID_ELIGIBLE_GARMENT_TYPES: ReadonlySet<GarmentType> = new Set([
  "crewneck-tee",
  "long-sleeve-tee",
  "tank-top",
  "knit-top",
  "blouse",
  "turtleneck",
  "polo",
  "day-dress",
  "hoodie",
  "sweater",
  "overshirt",
  "jacket",
  "sneakers",
  "tote",
  "scarf",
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

/**
 * Deep, saturated accent names that stay credible on formal event pieces
 * (ties, pocket squares, evening clutches, formal dresses) when a mood-tuned
 * palette drops the seeded formalAccent swatch.
 */
const FORMAL_SAFE_ACCENT_NAMES: ReadonlySet<string> = new Set([
  "Burgundy",
  "Plum",
  "Deep Teal",
  "Pine Green",
  "Forest Green",
  "Emerald",
  "Royal Blue",
  "Cobalt",
  "Crimson",
  "Violet",
]);

/**
 * Light-to-mid neutral swatch names preferred when a mood-tuned palette drops
 * the seeded lightNeutralAnchor/earthAnchor swatch, so bottoms and outerwear
 * never fall back onto a blind anchors[2] index (which can be a dark or
 * saturated anchor like Olive or Dark Indigo).
 */
const LIGHT_MID_NEUTRAL_NAMES: ReadonlySet<string> = new Set([
  "Taupe",
  "Stone",
  "Sand",
  "Khaki",
  "Camel",
  "Pewter",
  "Light Gray",
  "Warm Gray",
  "Oatmeal",
]);

// LEATHER_TONE_NAMES lives in ./garmentMaterials (issue #66 smooth-leather
// ground truth) and is imported above.

/**
 * Suede-affine neutrals that the audit's §5 #3 taxonomy classifies as casual
 * earth tones stay out of the suede-first footwear-lead steering: smart-casual
 * loafers/flats/sandals never lead a formal-adjacent capsule on
 * Sand/Khaki/Camel (the formalwear ordinal sweep owns that boundary), so the
 * steering falls through to the next eligible suede neutral or the template's
 * smooth-leather resolution.
 */
const CASUAL_EARTH_SUEDE_NAMES: ReadonlySet<string> = new Set([
  "Sand",
  "Khaki",
  "Camel",
]);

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
    leatherSecondary: "Burgundy",
    lightBaseTop: "Soft White",
    midNeutralTop: "Stone",
    lightBlueTop: "Light Blue",
    layerMid: "Pine Green",
    formalAccent: "Burgundy",
    accentPrimary: "Burgundy",
    accentSecondary: "Slate Blue",
    accentTertiary: "Plum",
  },
  "light-cool": {
    blueAnchor: "Slate Blue",
    darkNeutralAnchor: "Charcoal",
    lightNeutralAnchor: "Taupe",
    earthAnchor: "Sage",
    leatherPrimary: "Dark Brown",
    leatherSecondary: "Burgundy",
    lightBaseTop: "Soft White",
    midNeutralTop: "Light Gray",
    lightBlueTop: "Dusty Blue",
    layerMid: "Sage",
    formalAccent: "Burgundy",
    accentPrimary: "Burgundy",
    accentSecondary: "Dusty Teal",
    accentTertiary: "Plum",
  },
  "deep-cool": {
    blueAnchor: "Navy",
    darkNeutralAnchor: "Charcoal",
    lightNeutralAnchor: "Taupe",
    earthAnchor: "Olive",
    leatherPrimary: "Dark Brown",
    leatherSecondary: "Burgundy",
    lightBaseTop: "Soft White",
    midNeutralTop: "Light Gray",
    lightBlueTop: "Slate Blue",
    layerMid: "Olive",
    formalAccent: "Burgundy",
    accentPrimary: "Burgundy",
    accentSecondary: "Plum",
    accentTertiary: "Deep Teal",
  },
  "crisp-cool": {
    blueAnchor: "Navy",
    darkNeutralAnchor: "Black",
    lightNeutralAnchor: "Pewter",
    earthAnchor: "Pewter",
    leatherPrimary: "Black",
    leatherSecondary: "Burgundy",
    lightBaseTop: "Crisp White",
    midNeutralTop: "Light Gray",
    lightBlueTop: "Light Blue",
    layerMid: "Slate Blue",
    formalAccent: "Burgundy",
    accentPrimary: "Burgundy",
    accentSecondary: "Emerald",
    accentTertiary: "Royal Blue",
  },
  "light-warm": {
    blueAnchor: "Navy",
    darkNeutralAnchor: "Chocolate Brown",
    lightNeutralAnchor: "Sand",
    earthAnchor: "Tan",
    leatherPrimary: "Tan",
    leatherSecondary: "Chocolate Brown",
    lightBaseTop: "Off-White",
    midNeutralTop: "Oatmeal",
    lightBlueTop: "Sky Blue",
    layerMid: "Sage",
    formalAccent: "Burgundy",
    accentPrimary: "Terracotta",
    accentSecondary: "Burgundy",
    accentTertiary: "Teal",
  },
  "mid-warm": {
    blueAnchor: "Dark Indigo",
    darkNeutralAnchor: "Chocolate Brown",
    lightNeutralAnchor: "Khaki",
    earthAnchor: "Olive",
    leatherPrimary: "Chocolate Brown",
    leatherSecondary: "Burgundy",
    lightBaseTop: "Cream",
    midNeutralTop: "Taupe",
    lightBlueTop: "Chambray Blue",
    layerMid: "Forest Green",
    formalAccent: "Burgundy",
    accentPrimary: "Rust",
    accentSecondary: "Burgundy",
    accentTertiary: "Deep Teal",
  },
  "deep-warm": {
    blueAnchor: "Navy",
    darkNeutralAnchor: "Espresso",
    lightNeutralAnchor: "Camel",
    earthAnchor: "Forest Green",
    leatherPrimary: "Espresso",
    leatherSecondary: "Tan",
    lightBaseTop: "Ivory",
    midNeutralTop: "Warm Gray",
    lightBlueTop: "Chambray Blue",
    layerMid: "Forest Green",
    formalAccent: "Burgundy",
    accentPrimary: "Burgundy",
    accentSecondary: "Deep Teal",
    accentTertiary: "Rust",
  },
  "crisp-warm": {
    blueAnchor: "Navy",
    darkNeutralAnchor: "Chocolate Brown",
    lightNeutralAnchor: "Camel",
    earthAnchor: "Olive",
    leatherPrimary: "Chocolate Brown",
    leatherSecondary: "Tan",
    lightBaseTop: "Ivory",
    midNeutralTop: "Sand",
    lightBlueTop: "Sky Blue",
    layerMid: "Olive",
    formalAccent: "Emerald",
    accentPrimary: "Terracotta",
    accentSecondary: "Emerald",
    accentTertiary: "Royal Blue",
  },
};

type SlotSequence = readonly [SemanticColorSlot, ...SemanticColorSlot[]];

export interface StarterTemplate {
  readonly slotKey: string;
  readonly garmentType: GarmentType;
  readonly season: Season;
  readonly titleSuffix: string;
  readonly notes: string;
  /**
   * Issue #66: finish-specific note copy for footwear templates. The seeded
   * note resolves from the (garmentType, material/finish) pair — the chosen
   * color's dominant finish that also appears in the type's finish order
   * picks the variant, and `notes` stays the fallback for smooth-leather
   * ordinals and all non-footwear templates.
   */
  readonly notesByFinish?: Partial<Record<MaterialFinish, string>>;
  readonly slotSequence: SlotSequence;
  readonly slotSequenceByAppetite?: Partial<
    Record<ColorAppetite, SlotSequence>
  >;
}

const MENSWEAR_TEMPLATES: readonly StarterTemplate[] = [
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
      "midNeutralTop",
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
      "midNeutralTop",
      "blueAnchor",
      "darkNeutralAnchor",
      "lightNeutralAnchor",
      "earthAnchor",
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
    notesByFinish: {
      textile:
        "Breathable recycled-mesh low-profile trainers with a cushioned footbed and minimal branding.",
      suede:
        "Unlined suede low-profile trainers with tonal stitching and a cushioned footbed for everyday wear.",
    },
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
    notesByFinish: {
      suede:
        "Unlined suede penny loafers suited for sockless summer wear and smart-casual trousers.",
    },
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
      "accentSecondary",
      "layerMid",
      "darkNeutralAnchor",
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
      // Audit §4.4: the rich appetite's third accent previously rode the
      // overshirt rich override and demoted behind the canonical-first
      // shoppability leads; the henley knit carries it instead (accent-
      // tertiary knits — plum/teal/royal — are retail-real; audit WI-4).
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
    slotSequence: ["darkNeutralAnchor", "accentPrimary", "accentSecondary"],
    slotSequenceByAppetite: {
      minimal: ["darkNeutralAnchor", "layerMid", "blueAnchor"],
      rich: ["darkNeutralAnchor", "accentPrimary", "accentTertiary"],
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
      "blueAnchor",
      "lightBaseTop",
      "accentSecondary",
      "midNeutralTop",
    ],
    slotSequenceByAppetite: {
      minimal: ["blueAnchor", "lightBaseTop", "midNeutralTop", "accentPrimary"],
      rich: [
        "blueAnchor",
        "lightBaseTop",
        "accentSecondary",
        "accentTertiary",
        "midNeutralTop",
      ],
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
      "accentSecondary",
      "accentPrimary",
      "blueAnchor",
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
    slotSequence: ["darkNeutralAnchor", "accentSecondary", "blueAnchor"],
    slotSequenceByAppetite: {
      minimal: ["darkNeutralAnchor", "blueAnchor"],
      rich: ["darkNeutralAnchor", "accentPrimary", "accentTertiary"],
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
      rich: ["darkNeutralAnchor", "accentTertiary", "lightNeutralAnchor"],
    },
  },
  {
    slotKey: "layers-overshirt",
    garmentType: "overshirt",
    season: "Cold",
    titleSuffix: "Overshirt",
    notes:
      "Heavy 9-11oz brushed cotton twill cut slightly boxy to layer cleanly over knitwear.",
    slotSequence: ["earthAnchor", "layerMid", "blueAnchor"],
    slotSequenceByAppetite: {
      minimal: ["earthAnchor", "blueAnchor", "lightNeutralAnchor"],
      rich: ["earthAnchor", "accentTertiary", "blueAnchor"],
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
    slotSequence: ["darkNeutralAnchor", "earthAnchor", "blueAnchor"],
  },
  {
    slotKey: "layers-coat",
    garmentType: "coat",
    season: "Cold",
    titleSuffix: "Coat",
    notes:
      "Mid-thigh tailored melton wool coat sized to skim comfortably over a blazer or knit.",
    slotSequence: ["blueAnchor", "lightNeutralAnchor", "darkNeutralAnchor"],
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
    // Audit review: the case slot must resolve to a color distinct from the
    // leatherPrimary lead — leatherSecondary is a different leather tone on
    // every palette, so two-watch routines never dedupe into duplicates.
    slotSequence: ["leatherPrimary", "leatherSecondary"],
  },
  {
    slotKey: "accessories-sunglasses",
    garmentType: "sunglasses",
    season: "Warm",
    titleSuffix: "Sunglasses",
    notes:
      "Medium-scale keyhole bridge frame in cured cellulose acetate with polarized lenses.",
    slotSequence: ["darkNeutralAnchor", "leatherPrimary"],
  },
  {
    slotKey: "accessories-bag",
    garmentType: "bag",
    season: "Year-Round",
    titleSuffix: "Messenger Bag",
    notes:
      "Structured leather or heavyweight waxed-canvas messenger or laptop bag sized for daily commute essentials.",
    slotSequence: ["leatherPrimary", "darkNeutralAnchor", "blueAnchor"],
  },
  {
    slotKey: "accessories-sling",
    garmentType: "sling",
    season: "Year-Round",
    titleSuffix: "Sling Bag",
    notes:
      "Compact water-resistant nylon or waxed-canvas sling with matte hardware for everyday errands and transit.",
    slotSequence: [
      "darkNeutralAnchor",
      "leatherPrimary",
      "earthAnchor",
      "blueAnchor",
    ],
    slotSequenceByAppetite: {
      minimal: ["darkNeutralAnchor", "leatherPrimary", "blueAnchor"],
      rich: [
        "darkNeutralAnchor",
        "leatherPrimary",
        "earthAnchor",
        "accentPrimary",
      ],
    },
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
      "lightBlueTop",
      "accentPrimary",
      "accentSecondary",
    ],
    slotSequenceByAppetite: {
      minimal: ["blueAnchor", "darkNeutralAnchor", "formalAccent", "layerMid"],
      rich: ["blueAnchor", "formalAccent", "lightBlueTop", "accentTertiary"],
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

const WOMENSWEAR_TEMPLATES: readonly StarterTemplate[] = [
  {
    slotKey: "bottoms-jeans",
    garmentType: "jeans",
    season: "Year-Round",
    titleSuffix: "Jeans",
    notes:
      "Mid-to-high-rise straight or relaxed denim with zero distressing so it pairs with flats, sneakers, or blazers.",
    slotSequence: ["blueAnchor", "darkNeutralAnchor", "lightBaseTop"],
  },
  {
    slotKey: "bottoms-trousers",
    garmentType: "trousers",
    season: "Year-Round",
    titleSuffix: "Trousers",
    notes:
      "High-waisted tailored wide or straight leg with clean drape that balances fitted knits and tucked blouses.",
    slotSequence: [
      "darkNeutralAnchor",
      "blueAnchor",
      "midNeutralTop",
      "lightNeutralAnchor",
      "earthAnchor",
    ],
  },
  {
    slotKey: "bottoms-shorts",
    garmentType: "shorts",
    season: "Warm",
    titleSuffix: "Tailored Shorts",
    notes:
      "Mid-thigh breathable cotton-linen blend with a clean waist tab for easy proportion play with tanks and button-downs.",
    slotSequence: [
      "midNeutralTop",
      "lightNeutralAnchor",
      "blueAnchor",
      "earthAnchor",
      "darkNeutralAnchor",
    ],
  },
  {
    slotKey: "bottoms-lounge-shorts",
    garmentType: "lounge-shorts",
    season: "Warm",
    titleSuffix: "Lounge Shorts",
    notes:
      "Soft organic cotton jersey or French terry pull-on shorts with a relaxed rise for warm at-home days.",
    slotSequence: [
      "midNeutralTop",
      "blueAnchor",
      "darkNeutralAnchor",
      "lightNeutralAnchor",
      "earthAnchor",
    ],
  },
  {
    slotKey: "bottoms-joggers",
    garmentType: "joggers",
    season: "Cold",
    titleSuffix: "Joggers",
    notes:
      "Midweight tapered French terry with a neat ankle cuff for travel, errands, and off-duty layering.",
    slotSequence: [
      "darkNeutralAnchor",
      "blueAnchor",
      "earthAnchor",
      "lightNeutralAnchor",
      "midNeutralTop",
    ],
  },
  {
    slotKey: "bottoms-leggings",
    garmentType: "leggings",
    season: "Year-Round",
    titleSuffix: "Leggings",
    notes:
      "Opaque matte compression-knit ankle leggings sized to pair effortlessly under longer tunics, tees, and cardigans.",
    slotSequence: [
      "darkNeutralAnchor",
      "blueAnchor",
      "earthAnchor",
      "lightNeutralAnchor",
    ],
  },
  {
    slotKey: "bottoms-midi-skirt",
    garmentType: "midi-skirt",
    season: "Year-Round",
    titleSuffix: "Midi Skirt",
    notes:
      "Bias-cut satin or fluid A-line midi length that moves cleanly with tucked tees in summer or boots and knits in winter.",
    slotSequence: [
      "darkNeutralAnchor",
      "blueAnchor",
      "lightNeutralAnchor",
      "earthAnchor",
    ],
  },
  {
    slotKey: "dresses-day-dress",
    garmentType: "day-dress",
    season: "Warm",
    titleSuffix: "Day Dress",
    notes:
      "Breathable cotton poplin or linen-blend midi silhouette that works solo with sandals or layered under a cardigan.",
    slotSequence: [
      "blueAnchor",
      "accentPrimary",
      "accentSecondary",
      "earthAnchor",
      "layerMid",
    ],
    slotSequenceByAppetite: {
      minimal: ["blueAnchor", "earthAnchor", "layerMid", "darkNeutralAnchor"],
      rich: ["accentPrimary", "blueAnchor", "accentSecondary", "earthAnchor"],
    },
  },
  {
    slotKey: "dresses-work-dress",
    garmentType: "work-dress",
    season: "Year-Round",
    titleSuffix: "Work Dress",
    notes:
      "Structured knee-to-midi sheath or wrap dress in seasonless crepe that layers cleanly beneath a tailored blazer.",
    slotSequence: [
      "darkNeutralAnchor",
      "blueAnchor",
      "layerMid",
      "formalAccent",
    ],
  },
  {
    slotKey: "dresses-formal-dress",
    garmentType: "formal-dress",
    season: "Year-Round",
    titleSuffix: "Formal Dress",
    notes:
      "Fluid evening midi or floor-skimming silhouette in matte silk or crepe tailored for weddings and formal occasions.",
    slotSequence: ["formalAccent", "darkNeutralAnchor", "blueAnchor"],
    slotSequenceByAppetite: {
      minimal: ["darkNeutralAnchor", "blueAnchor", "formalAccent"],
    },
  },
  {
    slotKey: "shoes-sneakers",
    garmentType: "sneakers",
    season: "Year-Round",
    titleSuffix: "Sneakers",
    notes:
      "Low-profile full-grain leather court sneakers with slim proportions that balance denim, trousers, and day dresses.",
    notesByFinish: {
      textile:
        "Breathable recycled-mesh low-profile trainers with slim proportions that balance denim, trousers, and day dresses.",
      suede:
        "Unlined suede low-profile trainers with slim proportions for denim, trousers, and day dresses.",
    },
    slotSequence: ["lightBaseTop", "lightNeutralAnchor"],
  },
  {
    slotKey: "shoes-flats",
    garmentType: "flats",
    season: "Year-Round",
    titleSuffix: "Flats",
    notes:
      "Supple almond-toe leather ballet flats or slingbacks that anchor work dresses, trousers, and cropped jeans.",
    notesByFinish: {
      suede:
        "Unlined suede ballet flats or slingbacks with a soft almond toe for dresses, trousers, and cropped denim.",
    },
    slotSequence: ["leatherPrimary", "lightNeutralAnchor", "darkNeutralAnchor"],
    slotSequenceByAppetite: {
      rich: ["leatherPrimary", "lightNeutralAnchor", "accentPrimary"],
    },
  },
  {
    slotKey: "shoes-sandals",
    garmentType: "sandals",
    season: "Warm",
    titleSuffix: "Sandals",
    notes:
      "Minimal flat leather slide or ankle-strap sandals with cushioned footbeds for warm-weather dresses and linen.",
    notesByFinish: {
      suede:
        "Suede footbed slides or ankle-strap sandals with a cushioned base for warm-weather dresses and linen.",
    },
    slotSequence: ["leatherPrimary", "leatherSecondary", "lightNeutralAnchor"],
  },
  {
    slotKey: "shoes-loafers",
    garmentType: "loafers",
    season: "Year-Round",
    titleSuffix: "Loafers",
    notes:
      "Structured leather penny or horsebit loafers that bring polished structure to trousers, midi skirts, and denim.",
    notesByFinish: {
      suede:
        "Unlined suede penny or horsebit loafers that bring soft structure to trousers, midi skirts, and denim.",
    },
    slotSequence: ["leatherPrimary", "leatherSecondary", "darkNeutralAnchor"],
  },
  {
    slotKey: "shoes-boots",
    garmentType: "boots",
    season: "Cold",
    titleSuffix: "Boots",
    notes:
      "Sleek ankle chelsea or block-heel leather boots with a weather-ready sole sized to tuck under trousers and skirts.",
    slotSequence: ["leatherPrimary", "leatherSecondary"],
  },
  {
    slotKey: "shoes-heels",
    garmentType: "heels",
    season: "Year-Round",
    titleSuffix: "Heels",
    notes:
      "Walkable 2-inch block-heel pumps or strappy sandals in smooth leather to elevate tailored dresses and eveningwear.",
    slotSequence: ["leatherPrimary", "lightNeutralAnchor", "darkNeutralAnchor"],
  },
  {
    slotKey: "base-tops-crewneck-tee",
    garmentType: "crewneck-tee",
    season: "Year-Round",
    titleSuffix: "Crewneck Tee",
    notes:
      "Smooth midweight organic cotton jersey cut to skim cleanly tucked into high-rise bottoms or layered under blazers.",
    slotSequence: [
      "lightBaseTop",
      "midNeutralTop",
      "blueAnchor",
      "earthAnchor",
      "lightBlueTop",
      "accentPrimary",
      "accentSecondary",
      "layerMid",
      "darkNeutralAnchor",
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
      "Soft fine-ribbed or interlock cotton base layer with slim sleeves that glide effortlessly under cardigans and jackets.",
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
    slotKey: "base-tops-tank-top",
    garmentType: "tank-top",
    season: "Warm",
    titleSuffix: "Tank Top",
    notes:
      "High-neck ribbed cotton-modal tank with bra-friendly straps that acts as a sleek warm-weather base under blazers or solo.",
    slotSequence: [
      "lightBaseTop",
      "midNeutralTop",
      "darkNeutralAnchor",
      "accentPrimary",
      "lightBlueTop",
    ],
    slotSequenceByAppetite: {
      minimal: [
        "lightBaseTop",
        "midNeutralTop",
        "darkNeutralAnchor",
        "blueAnchor",
      ],
      rich: [
        "lightBaseTop",
        "accentPrimary",
        "midNeutralTop",
        "accentSecondary",
      ],
    },
  },
  {
    slotKey: "base-tops-knit-top",
    garmentType: "knit-top",
    season: "Year-Round",
    titleSuffix: "Knit Top",
    notes:
      "Fine-gauge short-sleeve or elbow-sleeve sweater knit that bridges tee comfort with polished office-ready texture.",
    slotSequence: [
      "midNeutralTop",
      "blueAnchor",
      "accentSecondary",
      "lightBaseTop",
      "layerMid",
    ],
    slotSequenceByAppetite: {
      minimal: ["midNeutralTop", "blueAnchor", "lightBaseTop", "layerMid"],
      balanced: [
        "midNeutralTop",
        "accentSecondary",
        "blueAnchor",
        "lightBaseTop",
      ],
      rich: [
        "accentSecondary",
        "midNeutralTop",
        "accentTertiary",
        "blueAnchor",
      ],
    },
  },
  {
    slotKey: "base-tops-button-down",
    garmentType: "button-down",
    season: "Year-Round",
    titleSuffix: "Button-Down Shirt",
    notes:
      "Crisp cotton poplin or relaxed linen-cotton shirt sized to French-tuck into jeans, knot over dresses, or button under blazers.",
    slotSequence: [
      "lightBaseTop",
      "lightBlueTop",
      "midNeutralTop",
      "layerMid",
      "lightBaseTop",
    ],
  },
  {
    slotKey: "base-tops-blouse",
    garmentType: "blouse",
    season: "Year-Round",
    titleSuffix: "Blouse",
    notes:
      "Fluid matte silk or Tencel drape with clean neckline lines that softens tailored trousers and midi skirts.",
    slotSequence: [
      "lightBaseTop",
      "accentPrimary",
      "lightBlueTop",
      "midNeutralTop",
      "accentSecondary",
    ],
    slotSequenceByAppetite: {
      minimal: ["lightBaseTop", "lightBlueTop", "midNeutralTop", "layerMid"],
      balanced: [
        "lightBaseTop",
        "accentPrimary",
        "accentSecondary",
        "lightBlueTop",
      ],
      rich: [
        "lightBaseTop",
        "accentPrimary",
        "accentSecondary",
        "lightBlueTop",
        "accentTertiary",
      ],
    },
  },
  {
    slotKey: "base-tops-turtleneck",
    garmentType: "turtleneck",
    season: "Cold",
    titleSuffix: "Turtleneck",
    notes:
      "Slim merino-blend ribbed turtleneck that frames tailored blazers, slip dresses, and high-waisted trousers in cold weather.",
    slotSequence: [
      "darkNeutralAnchor",
      "lightBaseTop",
      "midNeutralTop",
      "accentSecondary",
      "layerMid",
    ],
    slotSequenceByAppetite: {
      minimal: [
        "darkNeutralAnchor",
        "lightBaseTop",
        "midNeutralTop",
        "blueAnchor",
      ],
      rich: [
        "darkNeutralAnchor",
        "accentSecondary",
        "lightBaseTop",
        "accentTertiary",
      ],
    },
  },
  {
    slotKey: "layers-hoodie",
    garmentType: "hoodie",
    season: "Cold",
    titleSuffix: "Hoodie",
    notes:
      "Relaxed midweight loopback French terry pullover or zip hoodie sized for easy layering over tees and leggings.",
    slotSequence: [
      "darkNeutralAnchor",
      "accentSecondary",
      "accentPrimary",
      "blueAnchor",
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
      "Fine-gauge merino or cashmere crewneck with balanced hip length to wear over shirts, slip dresses, or trousers.",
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
    slotKey: "layers-cardigan",
    garmentType: "cardigan",
    season: "Year-Round",
    titleSuffix: "Cardigan",
    notes:
      "Soft fine-knit button cardigan for effortless temperature control over tanks, blouses, and dresses year-round.",
    slotSequence: [
      "darkNeutralAnchor",
      "lightNeutralAnchor",
      "accentPrimary",
      "layerMid",
    ],
    slotSequenceByAppetite: {
      minimal: ["darkNeutralAnchor", "blueAnchor", "lightNeutralAnchor"],
      balanced: ["darkNeutralAnchor", "accentSecondary", "lightNeutralAnchor"],
      rich: ["darkNeutralAnchor", "accentTertiary", "lightNeutralAnchor"],
    },
  },
  {
    slotKey: "layers-blazer",
    garmentType: "blazer",
    season: "Year-Round",
    titleSuffix: "Blazer",
    notes:
      "Single-breasted relaxed-tailored blazer in seasonless wool or crepe that pulls together denim, trousers, and dresses.",
    slotSequence: ["blueAnchor", "darkNeutralAnchor", "lightNeutralAnchor"],
  },
  {
    slotKey: "layers-suit",
    garmentType: "suit",
    season: "Year-Round",
    titleSuffix: "Suit",
    notes:
      "Matched tailored blazer and high-rise trousers in fluid four-season suiting for formal meetings and events.",
    slotSequence: ["darkNeutralAnchor", "blueAnchor", "lightNeutralAnchor"],
  },
  {
    slotKey: "layers-jacket",
    garmentType: "jacket",
    season: "Year-Round",
    titleSuffix: "Jacket",
    notes:
      "Cropped utility or denim-style everyday outer layer proportioned to hit cleanly at the high hip over dresses and jeans.",
    slotSequence: ["earthAnchor", "blueAnchor", "darkNeutralAnchor"],
  },
  {
    slotKey: "layers-coat",
    garmentType: "coat",
    season: "Cold",
    titleSuffix: "Coat",
    notes:
      "Tailored below-the-knee wool wrap or double-breasted coat sized to skim smoothly over blazers and chunky knits.",
    slotSequence: ["blueAnchor", "lightNeutralAnchor", "darkNeutralAnchor"],
  },
  {
    slotKey: "layers-trench-coat",
    garmentType: "trench-coat",
    season: "Year-Round",
    titleSuffix: "Trench Coat",
    notes:
      "Water-repellent belted cotton gabardine trench that elevates workwear, trousers, and midi silhouettes in transitional weather.",
    slotSequence: ["lightNeutralAnchor", "darkNeutralAnchor", "blueAnchor"],
  },
  {
    slotKey: "accessories-tote",
    garmentType: "tote",
    season: "Year-Round",
    titleSuffix: "Tote",
    notes:
      "Structured leather or heavyweight canvas work tote sized for a laptop, daily essentials, and clean shoulder drape.",
    slotSequence: ["blueAnchor", "leatherSecondary", "leatherPrimary"],
  },
  {
    slotKey: "accessories-crossbody",
    garmentType: "crossbody",
    season: "Year-Round",
    titleSuffix: "Crossbody Bag",
    notes:
      "Compact hands-free leather crossbody with minimal hardware for weekend errands and smart-casual dinners.",
    slotSequence: ["leatherSecondary", "earthAnchor", "leatherPrimary"],
    slotSequenceByAppetite: {
      minimal: ["leatherSecondary", "darkNeutralAnchor", "leatherPrimary"],
      rich: ["accentPrimary", "formalAccent", "leatherSecondary"],
    },
  },
  {
    slotKey: "accessories-clutch",
    garmentType: "clutch",
    season: "Year-Round",
    titleSuffix: "Clutch",
    notes:
      "Slim envelope or frame evening bag sized for essentials when dressing for weddings and formal occasions.",
    slotSequence: ["formalAccent", "leatherSecondary", "darkNeutralAnchor"],
    slotSequenceByAppetite: {
      minimal: ["darkNeutralAnchor", "blueAnchor", "formalAccent"],
      rich: ["formalAccent", "darkNeutralAnchor", "leatherPrimary"],
    },
  },
  {
    slotKey: "accessories-belt",
    garmentType: "belt",
    season: "Year-Round",
    titleSuffix: "Belt",
    notes:
      "1-inch full-grain leather belt with subtle hardware to define trouser waists, jeans, and belted layers.",
    slotSequence: ["leatherPrimary", "leatherSecondary"],
  },
  {
    slotKey: "accessories-scarf",
    garmentType: "scarf",
    season: "Cold",
    titleSuffix: "Scarf",
    notes:
      "Soft woven wool-cashmere or modal wrap that adds warmth and a refined tonal accent over coats and blazers.",
    slotSequence: ["formalAccent", "midNeutralTop", "accentSecondary"],
    slotSequenceByAppetite: {
      minimal: ["midNeutralTop", "formalAccent", "blueAnchor"],
      rich: ["accentTertiary", "accentPrimary", "formalAccent"],
    },
  },
  {
    slotKey: "accessories-sunglasses",
    garmentType: "sunglasses",
    season: "Warm",
    titleSuffix: "Sunglasses",
    notes:
      "Balanced medium-scale acetate frames with polarized lenses suited to year-round daylight.",
    slotSequence: ["darkNeutralAnchor", "leatherPrimary"],
  },
  {
    slotKey: "accessories-watch",
    garmentType: "watch",
    season: "Year-Round",
    titleSuffix: "Watch",
    notes:
      "Clean low-profile 34mm watch case on a leather or mesh strap that blends with everyday and tailored pieces.",
    // Audit review: the case slot must resolve to a color distinct from the
    // leatherPrimary lead — leatherSecondary is a different leather tone on
    // every palette, so two-watch routines never dedupe into duplicates.
    slotSequence: ["leatherPrimary", "leatherSecondary"],
  },
];

const GENDER_NEUTRAL_TEMPLATES: readonly StarterTemplate[] = [
  {
    slotKey: "bottoms-jeans",
    garmentType: "jeans",
    season: "Year-Round",
    titleSuffix: "Jeans",
    notes:
      "Midweight 12-13oz non-distressed denim with a clean straight or relaxed cut that pairs across tees and blazers.",
    slotSequence: ["blueAnchor", "darkNeutralAnchor", "lightBaseTop"],
  },
  {
    slotKey: "bottoms-trousers",
    garmentType: "trousers",
    season: "Year-Round",
    titleSuffix: "Trousers",
    notes:
      "Four-season tailored pleated or straight-leg drape built to bridge casual knits, button-downs, and formal suits.",
    slotSequence: [
      "darkNeutralAnchor",
      "blueAnchor",
      "midNeutralTop",
      "lightNeutralAnchor",
      "earthAnchor",
    ],
  },
  {
    slotKey: "bottoms-shorts",
    garmentType: "shorts",
    season: "Warm",
    titleSuffix: "Shorts",
    notes:
      "Breathable cotton twill or linen-blend shorts with a clean 7-inch inseam for warm-weather versatility.",
    slotSequence: [
      "midNeutralTop",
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
      "Soft French terry drawstring shorts with an easy relaxed cut for home and warm off-duty days.",
    slotSequence: [
      "midNeutralTop",
      "blueAnchor",
      "darkNeutralAnchor",
      "lightNeutralAnchor",
      "earthAnchor",
    ],
  },
  {
    slotKey: "bottoms-joggers",
    garmentType: "joggers",
    season: "Cold",
    titleSuffix: "Joggers",
    notes:
      "Structured heavyweight French terry joggers with a neat tapered ankle for travel and relaxed days.",
    slotSequence: [
      "darkNeutralAnchor",
      "blueAnchor",
      "earthAnchor",
      "lightNeutralAnchor",
      "midNeutralTop",
    ],
  },
  {
    slotKey: "bottoms-leggings",
    garmentType: "leggings",
    season: "Year-Round",
    titleSuffix: "Leggings",
    notes:
      "Opaque matte knit leggings designed as a comfortable lounge base or under oversized tees, hoodies, and long coats.",
    slotSequence: [
      "darkNeutralAnchor",
      "blueAnchor",
      "earthAnchor",
      "lightNeutralAnchor",
    ],
  },
  {
    slotKey: "shoes-sneakers",
    garmentType: "sneakers",
    season: "Year-Round",
    titleSuffix: "Sneakers",
    notes:
      "Low-profile full-grain leather court sneakers with tonal stitching that ground jeans, shorts, and relaxed suiting.",
    notesByFinish: {
      textile:
        "Breathable recycled-mesh low-profile trainers with a cushioned footbed that ground jeans, shorts, and relaxed suiting.",
      suede:
        "Unlined suede low-profile trainers with tonal stitching for jeans, shorts, and relaxed suiting.",
    },
    slotSequence: ["lightBaseTop", "lightNeutralAnchor"],
  },
  {
    slotKey: "shoes-boots",
    garmentType: "boots",
    season: "Cold",
    titleSuffix: "Boots",
    notes:
      "Weather-resistant leather chelsea or lace-up boots with a slim lug sole for wet and cold seasons.",
    slotSequence: ["leatherPrimary", "leatherSecondary"],
  },
  {
    slotKey: "shoes-loafers",
    garmentType: "loafers",
    season: "Year-Round",
    titleSuffix: "Loafers",
    notes:
      "Polished full-grain leather penny loafers structured enough for tailored trousers and formal suiting yet easy with denim.",
    notesByFinish: {
      suede:
        "Unlined suede penny loafers that stay easy with denim while holding structure for tailored trousers.",
    },
    slotSequence: ["leatherPrimary", "leatherSecondary", "darkNeutralAnchor"],
  },
  {
    slotKey: "shoes-sandals",
    garmentType: "sandals",
    season: "Warm",
    titleSuffix: "Sandals",
    notes:
      "Minimalist two-strap leather sandals with a contoured footbed for hot days and relaxed summer trousers.",
    notesByFinish: {
      suede:
        "Suede two-strap sandals with a contoured footbed for hot days and relaxed summer trousers.",
    },
    slotSequence: ["leatherPrimary", "leatherSecondary", "lightNeutralAnchor"],
  },
  {
    slotKey: "base-tops-crewneck-tee",
    garmentType: "crewneck-tee",
    season: "Year-Round",
    titleSuffix: "Crewneck Tee",
    notes:
      "190-210gsm combed cotton jersey with a clean boxy-classic fit that layers smoothly under button-downs and blazers.",
    slotSequence: [
      "lightBaseTop",
      "midNeutralTop",
      "blueAnchor",
      "earthAnchor",
      "lightBlueTop",
      "accentPrimary",
      "accentSecondary",
      "layerMid",
      "darkNeutralAnchor",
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
      "Midweight interlock cotton with structured cuffs for standalone wear or clean layering under knits and coats.",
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
    slotKey: "base-tops-tank-top",
    garmentType: "tank-top",
    season: "Warm",
    titleSuffix: "Tank Top",
    notes:
      "Substantial ribbed cotton tank with clean armholes for warm days solo or layered open under a button-down.",
    slotSequence: [
      "lightBaseTop",
      "midNeutralTop",
      "darkNeutralAnchor",
      "accentPrimary",
      "lightBlueTop",
    ],
    slotSequenceByAppetite: {
      minimal: [
        "lightBaseTop",
        "midNeutralTop",
        "darkNeutralAnchor",
        "blueAnchor",
      ],
      rich: [
        "lightBaseTop",
        "accentPrimary",
        "midNeutralTop",
        "accentSecondary",
      ],
    },
  },
  {
    slotKey: "base-tops-knit-top",
    garmentType: "knit-top",
    season: "Year-Round",
    titleSuffix: "Knit Top",
    notes:
      "Fine-gauge breathable short-sleeve knit that elevates casual trousers without needing a collar.",
    slotSequence: [
      "midNeutralTop",
      "blueAnchor",
      "accentSecondary",
      "lightBaseTop",
      "layerMid",
    ],
    slotSequenceByAppetite: {
      minimal: ["midNeutralTop", "blueAnchor", "lightBaseTop", "layerMid"],
      balanced: [
        "midNeutralTop",
        "accentSecondary",
        "blueAnchor",
        "lightBaseTop",
      ],
      rich: [
        "accentSecondary",
        "midNeutralTop",
        "accentTertiary",
        "blueAnchor",
      ],
    },
  },
  {
    slotKey: "base-tops-button-down",
    garmentType: "button-down",
    season: "Year-Round",
    titleSuffix: "Button-Down Shirt",
    notes:
      "Crisp cotton poplin or Oxford-weave button-down tailored to wear open over a tee, tucked into trousers, or paired with a suit.",
    slotSequence: [
      "lightBaseTop",
      "lightBlueTop",
      "midNeutralTop",
      "layerMid",
      "lightBaseTop",
      "accentSecondary",
    ],
  },
  {
    slotKey: "base-tops-turtleneck",
    garmentType: "turtleneck",
    season: "Cold",
    titleSuffix: "Turtleneck",
    notes:
      "Fine merino-blend mock or fold-over turtleneck that replaces a shirt-and-tie under blazers and tailored suits in cold weather.",
    slotSequence: [
      "darkNeutralAnchor",
      "lightBaseTop",
      "midNeutralTop",
      "accentSecondary",
      "layerMid",
    ],
    slotSequenceByAppetite: {
      minimal: [
        "darkNeutralAnchor",
        "lightBaseTop",
        "midNeutralTop",
        "blueAnchor",
      ],
      rich: [
        "darkNeutralAnchor",
        "accentSecondary",
        "lightBaseTop",
        "accentTertiary",
      ],
    },
  },
  {
    slotKey: "layers-hoodie",
    garmentType: "hoodie",
    season: "Cold",
    titleSuffix: "Hoodie",
    notes:
      "Mid-to-heavyweight French terry hoodie with a clean drape that layers easily under trench coats and wool overcoats.",
    slotSequence: [
      "darkNeutralAnchor",
      "accentSecondary",
      "accentPrimary",
      "blueAnchor",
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
      "Extra-fine 12-gauge merino crewneck cut cleanly to skim over tees and collared shirts without bunching.",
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
    slotKey: "layers-cardigan",
    garmentType: "cardigan",
    season: "Cold",
    titleSuffix: "Cardigan",
    notes:
      "Substantial merino or cotton-knit V-neck cardigan with relaxed proportion over tees, tanks, or button-downs.",
    slotSequence: [
      "darkNeutralAnchor",
      "accentPrimary",
      "lightNeutralAnchor",
      "layerMid",
    ],
    slotSequenceByAppetite: {
      minimal: ["darkNeutralAnchor", "blueAnchor", "lightNeutralAnchor"],
      balanced: ["darkNeutralAnchor", "accentSecondary", "lightNeutralAnchor"],
      rich: ["darkNeutralAnchor", "accentTertiary", "lightNeutralAnchor"],
    },
  },
  {
    slotKey: "layers-blazer",
    garmentType: "blazer",
    season: "Year-Round",
    titleSuffix: "Blazer",
    notes:
      "Soft-shouldered relaxed-cut blazer in breathable wool or hopsack that sharpens jeans, trousers, and turtlenecks.",
    slotSequence: ["blueAnchor", "darkNeutralAnchor", "lightNeutralAnchor"],
  },
  {
    slotKey: "layers-suit",
    garmentType: "suit",
    season: "Year-Round",
    titleSuffix: "Suit",
    notes:
      "Unrestricted two-piece worsted wool suit with clean drape, structured lapels, and matching straight-leg trousers.",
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
      "Weather-resistant chore or technical shell jacket with clean utility pockets and room for midweight knits underneath.",
    slotSequence: ["earthAnchor", "blueAnchor", "darkNeutralAnchor"],
  },
  {
    slotKey: "layers-coat",
    garmentType: "coat",
    season: "Cold",
    titleSuffix: "Coat",
    notes:
      "Straight-cut mid-thigh wool overcoat tailored with generous sleeve room to glide over blazers and hoodies.",
    slotSequence: ["blueAnchor", "lightNeutralAnchor", "darkNeutralAnchor"],
  },
  {
    slotKey: "layers-trench-coat",
    garmentType: "trench-coat",
    season: "Year-Round",
    titleSuffix: "Trench Coat",
    notes:
      "Long-line water-repellent cotton gabardine trench coat with clean raglans for transitional rain and smart layering.",
    slotSequence: ["lightNeutralAnchor", "darkNeutralAnchor", "blueAnchor"],
  },
  {
    slotKey: "accessories-belt",
    garmentType: "belt",
    season: "Year-Round",
    titleSuffix: "Belt",
    notes:
      "1.25-inch full-grain vegetable-tanned leather belt with a clean brushed buckle that anchors denim and trousers.",
    slotSequence: ["leatherPrimary", "leatherSecondary"],
  },
  {
    slotKey: "accessories-watch",
    garmentType: "watch",
    season: "Year-Round",
    titleSuffix: "Watch",
    notes:
      "36mm brushed steel case with a clean legible dial and quick-release strap for everyday and formal wear.",
    // Audit review: the case slot must resolve to a color distinct from the
    // leatherPrimary lead — leatherSecondary is a different leather tone on
    // every palette, so two-watch routines never dedupe into duplicates.
    slotSequence: ["leatherPrimary", "leatherSecondary"],
  },
  {
    slotKey: "accessories-sunglasses",
    garmentType: "sunglasses",
    season: "Warm",
    titleSuffix: "Sunglasses",
    notes:
      "Balanced keyhole-bridge acetate frames with polarized lenses suited to year-round glare.",
    slotSequence: ["darkNeutralAnchor", "leatherPrimary"],
  },
  {
    slotKey: "accessories-tote",
    garmentType: "tote",
    season: "Year-Round",
    titleSuffix: "Tote",
    notes:
      "Structured heavyweight waxed canvas or leather work tote sized for a laptop and commute essentials.",
    slotSequence: ["blueAnchor", "leatherPrimary", "darkNeutralAnchor"],
  },
  {
    slotKey: "accessories-sling",
    garmentType: "sling",
    season: "Year-Round",
    titleSuffix: "Sling Bag",
    notes:
      "Compact water-resistant nylon or waxed-canvas sling with matte hardware for everyday errands and transit.",
    slotSequence: [
      "darkNeutralAnchor",
      "leatherPrimary",
      "earthAnchor",
      "blueAnchor",
    ],
    slotSequenceByAppetite: {
      minimal: ["darkNeutralAnchor", "leatherPrimary", "blueAnchor"],
      rich: [
        "darkNeutralAnchor",
        "leatherPrimary",
        "earthAnchor",
        "accentPrimary",
      ],
    },
  },
  {
    slotKey: "accessories-scarf",
    garmentType: "scarf",
    season: "Year-Round",
    titleSuffix: "Scarf",
    notes:
      "Lightweight wool-silk or fine cashmere scarf that finishes tailored suits and winter overcoats with tonal depth.",
    slotSequence: ["formalAccent", "midNeutralTop", "accentSecondary"],
    slotSequenceByAppetite: {
      minimal: ["midNeutralTop", "formalAccent", "blueAnchor"],
      rich: ["accentTertiary", "accentPrimary", "formalAccent"],
    },
  },
];

/** Returns starter garment templates for the selected wardrobe track. */
export function getStarterTemplates(
  track: WardrobeTrack = DEFAULT_WARDROBE_TRACK,
): readonly StarterTemplate[] {
  switch (track) {
    case "womenswear":
      return WOMENSWEAR_TEMPLATES;
    case "gender-neutral":
      return GENDER_NEUTRAL_TEMPLATES;
    case "menswear":
      return MENSWEAR_TEMPLATES;
  }
}

/**
 * Finds the starter template for a garment type, preferring the active track
 * and falling back across remaining tracks so all garment types resolve.
 */
export function getStarterTemplateForGarment(
  garmentType: GarmentType,
  track: WardrobeTrack = DEFAULT_WARDROBE_TRACK,
): StarterTemplate | undefined {
  const primaryMatch = getStarterTemplates(track).find(
    (template) => template.garmentType === garmentType,
  );
  if (primaryMatch !== undefined) {
    return primaryMatch;
  }

  for (const fallbackTrack of WARDROBE_TRACKS) {
    if (fallbackTrack === track) {
      continue;
    }
    const fallbackMatch = getStarterTemplates(fallbackTrack).find(
      (template) => template.garmentType === garmentType,
    );
    if (fallbackMatch !== undefined) {
      return fallbackMatch;
    }
  }

  return undefined;
}

function resolveStatementCanonicalName(
  palette: ColorPalette,
  colorName: string,
  colorHex?: string,
): string | null {
  if (colorHex !== undefined) {
    const normalizedHex = colorHex.trim().toUpperCase();
    if (isValidHex(normalizedHex)) {
      const paletteHexMatch = palette.swatches.find(
        (entry) =>
          entry.isStatement === true &&
          entry.hex.toUpperCase() === normalizedHex,
      );
      if (paletteHexMatch) {
        return paletteHexMatch.name;
      }
      return VIVID_CATALOG_HEX_TO_NAME.get(normalizedHex) ?? null;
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
    "Dresses & One-Pieces": 0,
    "Layers & Outerwear": 0,
    Shoes: 0,
    Accessories: 0,
  };
  const categoryColorCounts: Record<Category, Map<string, number>> = {
    "Base Tops": new Map(),
    Bottoms: new Map(),
    "Dresses & One-Pieces": new Map(),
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

/**
 * True when a tops-and-layers swatch name still reads as a light blue knit or
 * woven. Mood-tuned palettes can drop the seeded lightBlueTop swatch, so the
 * fallback prefers any surviving blue-family top before a blind tops[2] index
 * (audit P2-2); returns false for every non-blue name.
 */
function isBlueFamilyTopName(name: string): boolean {
  return (
    name.includes("Blue") || name.includes("Cyan") || name.includes("Cobalt")
  );
}

/**
 * Per-call resolution context for `resolveSlotColor`. Neutral fallbacks are
 * order-dependent (audit P1-1): the light/earth anchor scan skips the color
 * `midNeutralTop` resolved to, and the `layerMid` positional chain skips the
 * color `lightNeutralAnchor` resolved to, so one mood-compressed neutral
 * cannot silently occupy several co-wearable lead slots. Exclusions apply
 * only on fallback paths — static-name hits are unchanged.
 */
interface SlotResolutionContext {
  readonly anyFallback: string;
  readonly midNeutralTopFallback: string;
  readonly lightNeutralFallback: string;
  readonly earthAnchorFallback: string;
  readonly layerMidFallback: string;
  readonly neutralAccentFallback: string;
}

function createSlotResolutionContext(
  slotMap: SlotMap,
  palette: ColorPalette,
  activeNames: ReadonlySet<string>,
): SlotResolutionContext {
  const anyFallback =
    palette.topsAndLayers[0] ??
    palette.anchors[0] ??
    palette.swatches[0]?.name ??
    "";
  const anchors = palette.anchors;
  const tops = palette.topsAndLayers;
  const anchorFallback = anchors[0] ?? anyFallback;

  // 1. midNeutralTop: static name when active, else the tops[1] positional.
  const midNeutralTopColor = activeNames.has(slotMap.midNeutralTop)
    ? slotMap.midNeutralTop
    : (tops[1] ?? anyFallback);

  // 2. light/earth anchor fallbacks: the light/mid scan assigns candidates in
  // swatch order — lightNeutral takes the first that is not the resolved
  // midNeutralTop color, earthAnchor the next that is neither (audit P1-1:
  // the two anchor scans must not collapse onto one swatch). Ladder tails
  // (anchors[2] -> anchors[1]) also skip the lightNeutral resolution.
  const lightMidCandidates = palette.swatches
    .filter(
      (swatch) =>
        (swatch.role === "anchor" || swatch.role === "top") &&
        LIGHT_MID_NEUTRAL_NAMES.has(swatch.name) &&
        swatch.name !== midNeutralTopColor,
    )
    .map((swatch) => swatch.name);
  // Ladder tail: when the scan exhausts (starved pastel/tonal corners), take
  // the first unclaimed top before dropping to the dark anchors — anchors[2]
  // is frequently the earth anchor's static color, and landing the light
  // neutral on it would re-bind a co-wearable lead (audit P1-1).
  const lightBaseTopColor = activeNames.has(slotMap.lightBaseTop)
    ? slotMap.lightBaseTop
    : "";
  const unclaimedTop = [tops[2], tops[3]].find(
    (candidate) =>
      candidate !== undefined &&
      candidate !== midNeutralTopColor &&
      candidate !== lightBaseTopColor,
  );
  const lightNeutralFallback =
    lightMidCandidates[0] ??
    unclaimedTop ??
    anchors[2] ??
    anchors[1] ??
    anchorFallback;
  const lightNeutralAnchorColor = activeNames.has(slotMap.lightNeutralAnchor)
    ? slotMap.lightNeutralAnchor
    : lightNeutralFallback;
  const earthAnchorFallback =
    [
      lightMidCandidates.find((name) => name !== lightNeutralAnchorColor),
      anchors[2],
      anchors[1],
    ].find(
      (candidate) =>
        candidate !== undefined && candidate !== lightNeutralAnchorColor,
    ) ?? anchorFallback;

  // 3. layerMid fallback: tops[3] -> tops[2] -> tops[1], skipping the resolved
  // lightNeutralAnchor and earthAnchor colors (audit P1-1 exclusion), else
  // tops[0].
  const earthAnchorColor = activeNames.has(slotMap.earthAnchor)
    ? slotMap.earthAnchor
    : earthAnchorFallback;
  let layerMidFallback = tops[0] ?? anyFallback;
  for (const candidate of [tops[3], tops[2], tops[1]]) {
    if (
      candidate !== undefined &&
      candidate !== lightNeutralAnchorColor &&
      candidate !== earthAnchorColor
    ) {
      layerMidFallback = candidate;
      break;
    }
  }
  const layerMidColor = activeNames.has(slotMap.layerMid)
    ? slotMap.layerMid
    : layerMidFallback;

  // Missing accent slots fall back to the effective layerMid neutral (always
  // an active swatch name, mood-consistent) instead of the static slot name.
  return {
    anyFallback,
    midNeutralTopFallback: tops[1] ?? anyFallback,
    lightNeutralFallback,
    earthAnchorFallback,
    layerMidFallback,
    neutralAccentFallback: layerMidColor || slotMap.blueAnchor,
  };
}

function resolveSlotColor(
  slot: SemanticColorSlot,
  slotMap: SlotMap,
  palette: ColorPalette,
  activeNames: ReadonlySet<string>,
  isDefaultMood: boolean,
  context: SlotResolutionContext,
): string {
  const anyFallback = context.anyFallback;

  // Missing accent slots fall back to the same neutral slots the default
  // mood uses (effective layerMid, then blueAnchor) instead of collapsing
  // onto palette.accents[0], which flooded minimal/non-default-mood capsules
  // with a single repeated accent (audit P1-4); the effective layerMid keeps
  // that neutralization mood-consistent (audit P1-1).
  const neutralAccentFallback = context.neutralAccentFallback;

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
      return neutralAccentFallback;
    }
    if (slot === "accentPrimary") {
      return palette.accents[0] ?? anyFallback;
    }
    if (slot === "accentSecondary") {
      return palette.accents[1] ?? neutralAccentFallback;
    }
    return palette.accents[2] ?? neutralAccentFallback;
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
      // Audit P1-1: the scan (precomputed in the context) skips the resolved
      // midNeutralTop color so one mood-compressed neutral cannot bind
      // several co-wearable lead slots.
      return context.lightNeutralFallback;
    case "earthAnchor":
      // Audit P1-1: the earth scan additionally skips the resolved
      // lightNeutralAnchor color — the two anchor fallbacks must not
      // collapse onto one swatch.
      return context.earthAnchorFallback;
    case "leatherPrimary":
      return anchors[anchors.length - 1] ?? anchorFallback;
    case "leatherSecondary": {
      // Audit P1-2: prefer any leather-tone anchor (Dark Brown, Tan, Black...)
      // over a blind anchors[1] index, which can be Charcoal or Olive on
      // mood-tuned palettes and reads as suede-fabric, not shoe leather.
      const leatherToneAnchor = anchors.find((name) =>
        LEATHER_TONE_NAMES.has(name),
      );
      return leatherToneAnchor ?? anchors[1] ?? anchorFallback;
    }
    case "lightBaseTop":
      return tops[0] ?? topFallback;
    case "midNeutralTop":
      return context.midNeutralTopFallback;
    case "lightBlueTop": {
      // Audit P2-2: when the seeded light-blue top swatch is dropped by a
      // mood, prefer the first surviving blue-family top over a blind
      // tops[2] index; no-op when no blue-family top remains.
      const blueFamilyTop = tops.find((name) => isBlueFamilyTopName(name));
      return blueFamilyTop ?? tops[2] ?? tops[1] ?? topFallback;
    }
    case "layerMid":
      // Audit P1-1: the positional chain (precomputed in the context) skips
      // the resolved lightNeutralAnchor color on fallback paths.
      return context.layerMidFallback;
    case "formalAccent": {
      // Audit P2-3 proposed a blueAnchor fallback here, but every tie
      // sequence also carries a blueAnchor slot, so the fallback color
      // always collides in getColorSequence's dedupe and promotes
      // accents[0] (pastel/earth statements) into formal tie #2. The dark
      // neutral is the event-safe floor; Charcoal-matching-suit ties remain
      // the documented conservative residual.
      const formalSafeAccent = palette.swatches.find(
        (swatch) =>
          swatch.role === "accent" &&
          swatch.isStatement !== true &&
          FORMAL_SAFE_ACCENT_NAMES.has(swatch.name),
      )?.name;
      return formalSafeAccent ?? anchors[1] ?? anchors[0] ?? anyFallback;
    }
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
  const context = createSlotResolutionContext(slotMap, palette, activeNames);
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
      context,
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

  // Audit §4.4 (shoppability-first seeding rule): for garment classes where
  // retail commonness is load-bearing, canonical members lead the sequence in
  // canonical-list priority order and non-canonical resolved colors demote
  // behind them (never removed — the swatch picker stays free). Without a
  // canonical list the sequence is unchanged.
  const canonicalLeads = CANONICAL_LEADS_BY_GARMENT_TYPE[template.garmentType];
  let ordered: readonly string[] = deduped;
  if (canonicalLeads !== undefined && canonicalLeads.length > 0) {
    const canonical = deduped
      .filter((colorName) => canonicalLeads.includes(colorName))
      .sort((a, b) => canonicalLeads.indexOf(a) - canonicalLeads.indexOf(b));
    const nonCanonical = deduped.filter(
      (colorName) => !canonicalLeads.includes(colorName),
    );
    ordered = [...canonical, ...nonCanonical];
  }

  // Issue #66 (pillar 1): the class-generalized material/finish layer ranks
  // finish-compatible resolved colors ahead of non-compatible ones for
  // footwear types (demote-never-remove, same pattern as the canonical pass).
  // Multi-finish types (sneakers/loafers/flats/sandals) additionally grow
  // their rotation with the remaining active finish-compatible swatches so
  // the swatch picker covers every palette-native material match
  // (membership only grows, never removes); single-finish smooth-leather
  // types keep their resolved leather rotation unchanged.
  const finishOrder = FINISH_ORDER_BY_GARMENT_TYPE[template.garmentType];
  if (finishOrder !== undefined && finishOrder.length > 0) {
    ordered = rankAndGrowFootwearColors(
      palette,
      template.garmentType,
      ordered,
      finishOrder,
      finishOrder.length > 1,
    );
  }

  const orderedFirst = ordered[0];
  if (!orderedFirst) {
    return [fallbackColor];
  }
  return [orderedFirst, ...ordered.slice(1)];
}

/** Swatch names that read as white court/trainer materials, not calfskin. */
const WHITE_SWATCH_NAMES: ReadonlySet<string> = new Set([
  "Soft White",
  "Crisp White",
  "Off-White",
  "Ivory",
  "Cream",
]);

/**
 * Issue #66: garment-scoped affinity view. The white court swatches read as
 * smooth leather only on textile-first sneakers (white court trainers); on
 * suede/leather silhouettes they are not finish-eligible, so they never
 * enter formal-shoe sequences, rotations, or guard replacements.
 */
function getGarmentFinishAffinities(
  colorName: string,
  garmentType: GarmentType,
): readonly MaterialFinish[] {
  if (WHITE_SWATCH_NAMES.has(colorName) && garmentType !== "sneakers") {
    return [];
  }
  return getSwatchFinishAffinities(colorName);
}

function isGarmentFinishCompatible(
  colorName: string,
  garmentType: GarmentType,
  finishOrder: readonly MaterialFinish[],
): boolean {
  return getGarmentFinishAffinities(colorName, garmentType).some((finish) =>
    finishOrder.includes(finish),
  );
}

/**
 * Issue #66: stable finish-affinity ranking for footwear sequences —
 * finish-compatible resolved colors order ahead of non-compatible ones
 * (demote-never-remove). Multi-finish types additionally grow the rotation
 * with the remaining active finish-compatible swatches in palette order
 * (statements and disallowed footwear leads stay out; the vivid caps govern
 * statements).
 */
function rankAndGrowFootwearColors(
  palette: ColorPalette,
  garmentType: GarmentType,
  colors: readonly string[],
  finishOrder: readonly MaterialFinish[],
  growRotation: boolean,
): readonly string[] {
  const compatible = colors.filter((colorName) =>
    isGarmentFinishCompatible(colorName, garmentType, finishOrder),
  );
  const incompatible = colors.filter(
    (colorName) =>
      !isGarmentFinishCompatible(colorName, garmentType, finishOrder),
  );
  if (!growRotation) {
    return [...compatible, ...incompatible];
  }
  const present = new Set<string>([...compatible, ...incompatible]);
  const appended: string[] = [];
  for (const swatch of palette.swatches) {
    if (present.has(swatch.name)) {
      continue;
    }
    if (
      swatch.isStatement === true ||
      !isFootwearLeadAllowed(swatch.name, garmentType) ||
      !isGarmentFinishCompatible(swatch.name, garmentType, finishOrder)
    ) {
      continue;
    }
    appended.push(swatch.name);
    present.add(swatch.name);
  }
  // Appended rotation colors trail the resolved sequence so the original
  // slot resolution (and ordinal mapping in pickMissingColors) is preserved;
  // they only fill ordinals past the resolved length.
  return [...compatible, ...incompatible, ...appended];
}

/**
 * Resolves the full 14-slot semantic map for a palette combination using the
 * same resolution `getColorSequence` uses. Exported for the effective-slot
 * invariants (audit WI-1) so tests cannot drift from production resolution.
 */
export function resolveEffectiveSlotMap(
  paletteId: PaletteId,
  colorAppetite: ColorAppetite = DEFAULT_COLOR_APPETITE,
  tuning?: PaletteMoodTuning,
): Readonly<Record<SemanticColorSlot, string>> {
  const palette = resolvePalette(paletteId, colorAppetite, tuning);
  const slotMap = PALETTE_SEEDING_SLOTS[paletteId];
  const activeNames = new Set(palette.swatches.map((swatch) => swatch.name));
  const isDefaultMood =
    (tuning?.vibrancy ?? DEFAULT_PALETTE_VIBRANCY) ===
      DEFAULT_PALETTE_VIBRANCY &&
    (tuning?.harmony ?? DEFAULT_PALETTE_HARMONY) === DEFAULT_PALETTE_HARMONY;
  const context = createSlotResolutionContext(slotMap, palette, activeNames);
  const map = {} as Record<SemanticColorSlot, string>;
  for (const slot of Object.keys(slotMap) as SemanticColorSlot[]) {
    map[slot] = resolveSlotColor(
      slot,
      slotMap,
      palette,
      activeNames,
      isDefaultMood,
      context,
    );
  }
  return map;
}

/**
 * Returns the ordered candidate swatches for a garment type, respecting
 * starter template slot order and vivid statement limits.
 */
export function getGarmentColorRotation(params: {
  garmentType: GarmentType;
  activePalette: ColorPalette;
  existingItems?: readonly WardrobeItem[] | undefined;
  wardrobeTrack?: WardrobeTrack | undefined;
  colorAppetite?: ColorAppetite | undefined;
  paletteMood?: PaletteMoodTuning | undefined;
}): readonly ColorSwatch[] {
  const template = getStarterTemplateForGarment(
    params.garmentType,
    params.wardrobeTrack ?? DEFAULT_WARDROBE_TRACK,
  );

  let candidates: readonly ColorSwatch[];
  if (template === undefined) {
    candidates = params.activePalette.swatches;
  } else {
    const isDefaultMood =
      (params.paletteMood?.vibrancy ?? DEFAULT_PALETTE_VIBRANCY) ===
        DEFAULT_PALETTE_VIBRANCY &&
      (params.paletteMood?.harmony ?? DEFAULT_PALETTE_HARMONY) ===
        DEFAULT_PALETTE_HARMONY;
    const sequence = getColorSequence(
      template,
      params.activePalette.id,
      params.activePalette,
      params.colorAppetite ?? DEFAULT_COLOR_APPETITE,
      isDefaultMood,
    );
    const seenNames = new Set<string>();
    const mapped: ColorSwatch[] = [];
    for (const colorName of sequence) {
      if (seenNames.has(colorName)) {
        continue;
      }
      const match = params.activePalette.swatches.find(
        (swatch) => swatch.name === colorName,
      );
      if (match !== undefined) {
        seenNames.add(colorName);
        mapped.push(match);
      }
    }
    candidates = mapped;
  }

  const tracker = createVividTracker(
    params.activePalette,
    params.existingItems ?? [],
  );
  const statementAllowed = isStatementAllowed(
    params.garmentType,
    GARMENT_CATEGORY_BY_TYPE[params.garmentType],
    tracker,
  );

  if (!statementAllowed) {
    const filtered = candidates.filter((swatch) => swatch.isStatement !== true);
    if (filtered.length > 0) {
      return filtered;
    }
    const nonStatementPaletteSwatches = params.activePalette.swatches.filter(
      (swatch) => swatch.isStatement !== true,
    );
    return nonStatementPaletteSwatches.length > 0
      ? nonStatementPaletteSwatches
      : params.activePalette.swatches;
  }

  return candidates;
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

/**
 * Issue #66 (pillar 1, suede-first steering): the #1 ordinal of footwear
 * whose finish order leads with suede (loafers/flats/sandals) prefers the
 * earliest active suede-affine neutral — scanning palette.swatches order for
 * determinism, excluding footwear-first-forbidden names, accent-role and
 * statement swatches, and the casual-earth suede tones the formalwear
 * ordinal sweep keeps off formal-adjacent leads. Returns null when the
 * palette offers no eligible suede neutral (the caller keeps the template's
 * existing smooth-leather resolution unchanged).
 */
function findSuedeFirstLead(palette: ColorPalette): string | null {
  for (const swatch of palette.swatches) {
    if (
      swatch.role === "accent" ||
      swatch.isStatement === true ||
      FOOTWEAR_FIRST_FORBIDDEN_NAMES.has(swatch.name) ||
      CASUAL_EARTH_SUEDE_NAMES.has(swatch.name)
    ) {
      continue;
    }
    if (!getSwatchFinishAffinities(swatch.name).includes("suede")) {
      continue;
    }
    return swatch.name;
  }
  return null;
}

/**
 * Issue #66 (pillar 2): cross-category neutral collision guard. The planned
 * wrap-around color for a footwear ordinal is replaced with the best active
 * palette swatch when it is already claimed by a seeded core bottom
 * (jeans/chinos/trousers) or carries no finish compatible with the garment's
 * finish order. Candidates rank finish-compatible first (by the garment's
 * own finish preference order), unclaimed, unused by earlier ordinals of the
 * same type, non-accent-role over accents, then earliest palette.swatches
 * order; statements and footwear-first-forbidden names never replace. When
 * no candidate exists the planned color is kept (documented residual).
 *
 * Ordinal #1 resolution stays byte-for-byte except for suede-first steering
 * (which ignores claims by design — the chinos|loafers Taupe lead pair is
 * the pre-authorized texture-differentiated class) and the sneaker lead,
 * which yields to the collision guard only when a core bottom already
 * claimed its retail-canonical color.
 */
function resolveFootwearPlannedColor(
  template: StarterTemplate,
  palette: ColorPalette,
  plannedColor: string,
  ordinalIndex: number,
  coreBottomClaims: ReadonlySet<string>,
  typeColorCounts: ReadonlyMap<string, number>,
  guardReplaced: ReadonlySet<string>,
): string {
  const finishOrder = FINISH_ORDER_BY_GARMENT_TYPE[template.garmentType];
  if (finishOrder === undefined || finishOrder.length === 0) {
    return plannedColor;
  }

  if (ordinalIndex === 0 && finishOrder[0] === "suede") {
    return findSuedeFirstLead(palette) ?? plannedColor;
  }

  const guardApplies = ordinalIndex > 0 || template.garmentType === "sneakers";
  if (!guardApplies) {
    return plannedColor;
  }

  // A color the guard already placed at an earlier ordinal is situational,
  // never an intentional wrap-around repeat: a later ordinal planning it
  // re-routes through the guard instead of duplicating the replacement.
  const isClaimed =
    coreBottomClaims.has(plannedColor) ||
    (ordinalIndex > 0 && guardReplaced.has(plannedColor));
  const isFinishIncompatible = !isGarmentFinishCompatible(
    plannedColor,
    template.garmentType,
    finishOrder,
  );
  if (!isClaimed && !isFinishIncompatible) {
    return plannedColor;
  }
  return (
    findBestFootwearAlternative(
      palette,
      template.garmentType,
      finishOrder,
      coreBottomClaims,
      typeColorCounts,
    ) ?? plannedColor
  );
}

function findBestFootwearAlternative(
  palette: ColorPalette,
  garmentType: GarmentType,
  finishOrder: readonly MaterialFinish[],
  coreBottomClaims: ReadonlySet<string>,
  typeColorCounts: ReadonlyMap<string, number>,
): string | null {
  const isEligible = (swatch: ColorSwatch): boolean =>
    swatch.isStatement !== true &&
    isFootwearLeadAllowed(swatch.name, garmentType) &&
    !coreBottomClaims.has(swatch.name) &&
    (typeColorCounts.get(swatch.name) ?? 0) === 0;

  // Finish-compatible candidates first, ranked by the garment's own finish
  // preference order, then non-accent-role over accents, then earliest
  // palette order.
  let bestName: string | null = null;
  let bestFinishIndex = Number.POSITIVE_INFINITY;
  let bestAccentPenalty = Number.POSITIVE_INFINITY;
  for (const swatch of palette.swatches) {
    if (!isEligible(swatch)) {
      continue;
    }
    let finishIndex = Number.POSITIVE_INFINITY;
    for (const finish of getGarmentFinishAffinities(swatch.name, garmentType)) {
      const orderIndex = finishOrder.indexOf(finish);
      if (orderIndex !== -1 && orderIndex < finishIndex) {
        finishIndex = orderIndex;
      }
    }
    if (finishIndex === Number.POSITIVE_INFINITY) {
      continue;
    }
    const accentPenalty = swatch.role === "accent" ? 1 : 0;
    if (
      finishIndex < bestFinishIndex ||
      (finishIndex === bestFinishIndex && accentPenalty < bestAccentPenalty)
    ) {
      bestFinishIndex = finishIndex;
      bestAccentPenalty = accentPenalty;
      bestName = swatch.name;
    }
  }
  if (bestName !== null) {
    return bestName;
  }

  // Documented residual: when the palette offers no finish-compatible
  // alternative, smooth-leather/suede types keep the planned color, but the
  // casual sneaker class may take any clean active swatch (canvas/mesh
  // trainers are finish-agnostic) so a claimed color is not re-seeded.
  if (garmentType !== "sneakers") {
    return null;
  }
  for (const swatch of palette.swatches) {
    if (!isEligible(swatch)) {
      continue;
    }
    if (swatch.role === "accent") {
      continue;
    }
    return swatch.name;
  }
  return null;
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
  coreBottomClaims: ReadonlySet<string>,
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
  // Issue #66: colors freshly placed by the footwear guard at an earlier
  // ordinal; later ordinals planning the same color re-route through the
  // guard instead of duplicating it.
  const guardReplaced = new Set<string>();
  const missingColors: string[] = [];

  for (let index = 0; index < targetCount; index += 1) {
    const plannedSlotColor =
      colorList[index % colorList.length] ?? colorList[0];
    const plannedColor = resolveFootwearPlannedColor(
      template,
      palette,
      plannedSlotColor,
      index,
      coreBottomClaims,
      typeColorCounts,
      guardReplaced,
    );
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
    if (plannedColor !== plannedSlotColor && chosenColor === plannedColor) {
      guardReplaced.add(plannedColor);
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

/**
 * Issue #66: resolve the seeded note from the (garmentType, material/finish)
 * pair. The chosen color's affinity list is iterated dominant-finish-first
 * and the FIRST entry that also appears in the garment type's finish order
 * wins (load-bearing direction: Soft White Sneakers keep the white
 * court-leather copy while Light Gray Sneakers resolve suede); the template
 * note stays the fallback for smooth-leather ordinals and non-footwear.
 */
function resolveTemplateNotes(
  template: StarterTemplate,
  colorName: string,
): string {
  const finishOrder = FINISH_ORDER_BY_GARMENT_TYPE[template.garmentType];
  if (template.notesByFinish === undefined || finishOrder === undefined) {
    return template.notes;
  }
  const dominantFinish = getSwatchFinishAffinities(colorName).find((finish) =>
    finishOrder.includes(finish),
  );
  if (dominantFinish === undefined) {
    return template.notes;
  }
  return template.notesByFinish[dominantFinish] ?? template.notes;
}

/**
 * Issue #66: re-resolves generated notes when a color recommendation (seed
 * drift or off-palette recoloring) changes an item's color. Returns the new
 * notes only when the stored notes are still a template-generated note for
 * the garment type — user-authored notes are always preserved — and only
 * when the resolved note actually differs, so reducers rewrite on real
 * drift. Undefined means "leave the notes untouched".
 */
export function resolveGeneratedNotes(
  garmentType: GarmentType,
  track: WardrobeTrack,
  colorName: string,
  currentNotes: string,
): string | undefined {
  const template = findTemplateForGarmentType(garmentType, track);
  if (template === undefined) {
    return undefined;
  }
  const generatedNotes = new Set<string>([
    template.notes,
    ...Object.values(template.notesByFinish ?? {}),
  ]);
  if (!generatedNotes.has(currentNotes)) {
    return undefined;
  }
  const nextNotes = resolveTemplateNotes(template, colorName);
  return nextNotes === currentNotes ? undefined : nextNotes;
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
    notes: resolveTemplateNotes(template, swatch.name),
  };
}

/**
 * Issue #66 (pillar 2): core-bottom colors claimed against secondary casual
 * footwear, resolved hex-authoritatively (brain.md #20) so a renamed but
 * in-palette bottom still claims its swatch — "My beige" chinos on the Taupe
 * hex claim Taupe, not the custom label. Off-palette bottoms claim nothing:
 * palette-native footwear never picks a color their hex matches anyway.
 */
function collectCoreBottomClaims(
  items: readonly WardrobeItem[],
  palette: ColorPalette,
): Set<string> {
  const swatchNameByHex = new Map<string, string>(
    palette.swatches.map((swatch) => [
      swatch.hex.trim().toUpperCase(),
      swatch.name,
    ]),
  );
  const claims = new Set<string>();
  for (const item of items) {
    if (!CORE_BOTTOM_GARMENT_TYPES.has(item.garmentType)) {
      continue;
    }
    const claimedName = swatchNameByHex.get(item.colorHex.trim().toUpperCase());
    if (claimedName !== undefined) {
      claims.add(claimedName);
    }
  }
  return claims;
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
  track: WardrobeTrack = DEFAULT_WARDROBE_TRACK,
): WardrobeItem[] {
  const isDefaultMood =
    (tuning?.vibrancy ?? DEFAULT_PALETTE_VIBRANCY) ===
      DEFAULT_PALETTE_VIBRANCY &&
    (tuning?.harmony ?? DEFAULT_PALETTE_HARMONY) === DEFAULT_PALETTE_HARMONY;
  const palette = resolvePalette(paletteId, colorAppetite, tuning);
  const counts = computeStarterCounts(routine, track);
  const templates = getStarterTemplates(track);
  const items: WardrobeItem[] = [];
  const usedIds = new Set<string>();
  const tracker = createVividTracker(palette);
  const templateByType = new Map(
    templates.map((template) => [template.garmentType, template]),
  );
  // Issue #66: bottoms precede shoes in template order, so the claims set is
  // complete by the time casual footwear resolves its ordinals.
  const coreBottomClaims = new Set<string>();

  for (const template of templates) {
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
      coreBottomClaims,
    );
    if (CORE_BOTTOM_GARMENT_TYPES.has(template.garmentType)) {
      for (const colorName of allocatedColors) {
        coreBottomClaims.add(colorName);
      }
    }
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
      "Dresses & One-Pieces",
      "Shoes",
      "Accessories",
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

function isSeasonCompatibleWithClimate(
  season: Season,
  climate: Climate,
): boolean {
  if (climate === "mostly-warm") return season !== "Cold";
  if (climate === "mostly-cold") return season !== "Warm";
  return true;
}

interface PoolPartition {
  readonly eligibleTypes: readonly GarmentType[];
  readonly ineligibleTypes: readonly GarmentType[];
  readonly poolTarget: number;
}

function partitionPoolByClimate(
  pool: GarmentPool,
  climate: Climate,
  targetCounts: Readonly<Record<GarmentType, number>>,
  templateByType: ReadonlyMap<GarmentType, StarterTemplate>,
): PoolPartition {
  let poolTarget = 0;
  let poolHasClimateCompatibleType = false;
  for (const type of pool.types) {
    poolTarget += targetCounts[type];
    const template = templateByType.get(type);
    if (template && isSeasonCompatibleWithClimate(template.season, climate)) {
      poolHasClimateCompatibleType = true;
    }
  }

  if (poolTarget === 0) {
    return {
      eligibleTypes: [],
      ineligibleTypes: pool.types,
      poolTarget: 0,
    };
  }

  const eligibleTypes: GarmentType[] = [];
  const ineligibleTypes: GarmentType[] = [];
  for (const type of pool.types) {
    const template = templateByType.get(type);
    const isIneligible =
      targetCounts[type] === 0 &&
      poolHasClimateCompatibleType &&
      (!template || !isSeasonCompatibleWithClimate(template.season, climate));
    if (isIneligible) {
      ineligibleTypes.push(type);
    } else {
      eligibleTypes.push(type);
    }
  }

  return { eligibleTypes, ineligibleTypes, poolTarget };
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
  track: WardrobeTrack = DEFAULT_WARDROBE_TRACK,
): RoutineSyncPlan {
  const isDefaultMood =
    (tuning?.vibrancy ?? DEFAULT_PALETTE_VIBRANCY) ===
      DEFAULT_PALETTE_VIBRANCY &&
    (tuning?.harmony ?? DEFAULT_PALETTE_HARMONY) === DEFAULT_PALETTE_HARMONY;
  const palette = resolvePalette(paletteId, colorAppetite, tuning);
  const targetCounts = computeStarterCounts(routine, track);
  const templates = getStarterTemplates(track);
  const garmentPools = getGarmentPools(track);
  const usedIds = new Set(currentItems.map((item) => item.id));
  const templateByType = new Map(
    templates.map((template) => [template.garmentType, template]),
  );
  const pooledTypes = new Set<GarmentType>(
    garmentPools.flatMap((pool) => pool.types),
  );
  const poolPartitions = garmentPools.map((pool) =>
    partitionPoolByClimate(pool, routine.climate, targetCounts, templateByType),
  );
  const toAdd: WardrobeItem[] = [];
  const toRemoveIds: string[] = [];
  let protectedSurplusCount = 0;

  for (const garmentType of GARMENT_TYPES) {
    if (pooledTypes.has(garmentType)) {
      continue;
    }

    const target = targetCounts[garmentType];
    const existing = currentItems.filter(
      (item) => item.garmentType === garmentType,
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

  for (const partition of poolPartitions) {
    // Trim climate-ineligible items outside the interchangeable pool so they cannot mask eligible deficits.
    for (const ineligibleType of partition.ineligibleTypes) {
      const existingIneligible = currentItems.filter(
        (item) => item.garmentType === ineligibleType,
      );
      for (let index = existingIneligible.length - 1; index >= 0; index -= 1) {
        const candidate = existingIneligible[index];
        if (!candidate) continue;
        if (candidate.status === "Need") {
          toRemoveIds.push(candidate.id);
        } else {
          protectedSurplusCount += 1;
        }
      }
    }

    if (partition.eligibleTypes.length === 0) {
      continue;
    }

    const eligibleTypeSet = new Set<GarmentType>(partition.eligibleTypes);
    const poolExisting = currentItems.filter((item) =>
      eligibleTypeSet.has(item.garmentType),
    );

    if (poolExisting.length > partition.poolTarget) {
      let remainingToRemove = poolExisting.length - partition.poolTarget;
      for (
        let typeIdx = partition.eligibleTypes.length - 1;
        typeIdx >= 0 && remainingToRemove > 0;
        typeIdx -= 1
      ) {
        const type = partition.eligibleTypes[typeIdx];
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
  // Issue #66: retained core bottoms keep their claims even after a trim,
  // and newly planned core-bottom colors join the claims as the loop walks
  // the template array (bottoms precede shoes).
  const coreBottomClaims = collectCoreBottomClaims(survivingItems, palette);

  for (const template of templates) {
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
        coreBottomClaims,
      );
      if (CORE_BOTTOM_GARMENT_TYPES.has(template.garmentType)) {
        for (const colorName of missingColors) {
          coreBottomClaims.add(colorName);
        }
      }
      for (const colorName of missingColors) {
        toAdd.push(buildTemplateItem(template, palette, colorName, usedIds));
      }
    }
  }

  for (const partition of poolPartitions) {
    if (partition.eligibleTypes.length === 0 || partition.poolTarget === 0) {
      continue;
    }

    const eligibleTypeSet = new Set<GarmentType>(partition.eligibleTypes);
    const poolExisting = survivingItems.filter((item) =>
      eligibleTypeSet.has(item.garmentType),
    );

    if (poolExisting.length < partition.poolTarget) {
      const existingByType = new Map<GarmentType, WardrobeItem[]>();
      for (const type of partition.eligibleTypes) {
        existingByType.set(type, []);
      }
      for (const item of poolExisting) {
        existingByType.get(item.garmentType)?.push(item);
      }

      const missingCount = partition.poolTarget - poolExisting.length;
      for (let step = 0; step < missingCount; step += 1) {
        let chosenType = partition.eligibleTypes[0];
        let maxDeficit = Number.NEGATIVE_INFINITY;
        let minCount = Number.MAX_SAFE_INTEGER;
        for (const type of partition.eligibleTypes) {
          const count = existingByType.get(type)?.length ?? 0;
          const deficit = targetCounts[type] - count;
          if (
            deficit > maxDeficit ||
            (deficit === maxDeficit && count < minCount)
          ) {
            maxDeficit = deficit;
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
          coreBottomClaims,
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

export interface CuratedNeedColorAssignment {
  readonly item: WardrobeItem;
  readonly targetSwatch: ColorSwatch;
  readonly nextTitle?: string | undefined;
}

export interface CuratedNeedColorOptions {
  readonly colorAppetite?: ColorAppetite | undefined;
  readonly tuning?: PaletteMoodTuning | undefined;
  readonly wardrobeTrack?: WardrobeTrack | undefined;
}

function findTemplateForGarmentType(
  garmentType: GarmentType,
  preferredTrack: WardrobeTrack,
): StarterTemplate | undefined {
  const trackCollections: readonly (readonly StarterTemplate[])[] = [
    getStarterTemplates(preferredTrack),
    MENSWEAR_TEMPLATES,
    WOMENSWEAR_TEMPLATES,
    GENDER_NEUTRAL_TEMPLATES,
  ];
  for (const templates of trackCollections) {
    const match = templates.find(
      (template) => template.garmentType === garmentType,
    );
    if (match !== undefined) {
      return match;
    }
  }
  return undefined;
}

function resolveUpdatedDefaultTitle(
  item: Pick<WardrobeItem, "title" | "colorName" | "garmentType">,
  targetColorName: string,
  preferredTrack: WardrobeTrack = DEFAULT_WARDROBE_TRACK,
): string | undefined {
  const candidateSuffixes = new Set<string>();
  const trackCollections: readonly (readonly StarterTemplate[])[] = [
    getStarterTemplates(preferredTrack),
    MENSWEAR_TEMPLATES,
    WOMENSWEAR_TEMPLATES,
    GENDER_NEUTRAL_TEMPLATES,
  ];
  for (const templates of trackCollections) {
    for (const template of templates) {
      if (template.garmentType === item.garmentType) {
        candidateSuffixes.add(template.titleSuffix);
      }
    }
  }
  candidateSuffixes.add(GARMENT_LABEL_BY_TYPE[item.garmentType]);

  for (const suffix of candidateSuffixes) {
    if (item.title === `${item.colorName} ${suffix}`) {
      return `${targetColorName} ${suffix}`;
    }
  }
  return undefined;
}

export function getEligibleSwatchesForGarment(
  garmentType: GarmentType,
  palette: ColorPalette,
  options?: CuratedNeedColorOptions,
): readonly ColorSwatch[] {
  if (palette.swatches.length === 0) {
    return [];
  }
  const colorAppetite = options?.colorAppetite ?? DEFAULT_COLOR_APPETITE;
  const track = options?.wardrobeTrack ?? DEFAULT_WARDROBE_TRACK;
  const isDefaultMood =
    (options?.tuning?.vibrancy ?? DEFAULT_PALETTE_VIBRANCY) ===
      DEFAULT_PALETTE_VIBRANCY &&
    (options?.tuning?.harmony ?? DEFAULT_PALETTE_HARMONY) ===
      DEFAULT_PALETTE_HARMONY;
  const template = findTemplateForGarmentType(garmentType, track);
  if (template === undefined) {
    // Audit P1-2: garments outside VIVID_ELIGIBLE_GARMENT_TYPES never receive
    // vivid statement swatches, mirroring the seeding/manual-add paths.
    if (!VIVID_ELIGIBLE_GARMENT_TYPES.has(garmentType)) {
      const nonStatement = palette.swatches.filter(
        (swatch) => swatch.isStatement !== true,
      );
      return nonStatement.length > 0 ? nonStatement : palette.swatches;
    }
    return palette.swatches;
  }

  const colorList = getColorSequence(
    template,
    palette.id,
    palette,
    colorAppetite,
    isDefaultMood,
  );
  const swatchByName = new Map(
    palette.swatches.map((swatch) => [swatch.name, swatch]),
  );
  const eligible: ColorSwatch[] = [];
  const seenHexes = new Set<string>();
  for (const colorName of colorList) {
    const swatch = swatchByName.get(colorName);
    if (swatch === undefined) {
      continue;
    }
    const normalizedHex = swatch.hex.trim().toUpperCase();
    if (!seenHexes.has(normalizedHex)) {
      seenHexes.add(normalizedHex);
      eligible.push(swatch);
    }
  }
  // Audit P1-2: the closest-match off-palette path must obey the same
  // statement cap as seeding — bright pieces never land on heritage
  // tailored/formal silhouettes (tie, sling, crossbody) via eligibility.
  if (!VIVID_ELIGIBLE_GARMENT_TYPES.has(garmentType)) {
    const nonStatement = eligible.filter(
      (swatch) => swatch.isStatement !== true,
    );
    if (nonStatement.length > 0) {
      return nonStatement;
    }
    const nonStatementPalette = palette.swatches.filter(
      (swatch) => swatch.isStatement !== true,
    );
    return nonStatementPalette.length > 0
      ? nonStatementPalette
      : palette.swatches;
  }
  return eligible.length > 0 ? eligible : palette.swatches;
}

export function updateDefaultItemTitle(
  title: string,
  oldColorName: string,
  newColorName: string,
  garmentType: GarmentType,
  wardrobeTrack: WardrobeTrack = DEFAULT_WARDROBE_TRACK,
): string | undefined {
  return resolveUpdatedDefaultTitle(
    {
      title,
      colorName: oldColorName,
      garmentType,
    },
    newColorName,
    wardrobeTrack,
  );
}

/**
 * Assigns each off-palette `Need` item the highest-priority missing curated color
 * for its silhouette in `palette`, accounting for `Owned`, `Upgrade`, and in-palette
 * `Need` items already covering slots. Updates `title` only when it matches an
 * untouched default `"{colorName} {silhouette}"` title.
 */
export function planCuratedNeedColors(
  items: readonly WardrobeItem[],
  offPaletteNeedItems: readonly WardrobeItem[],
  palette: ColorPalette,
  options?: CuratedNeedColorOptions,
): CuratedNeedColorAssignment[] {
  if (offPaletteNeedItems.length === 0 || palette.swatches.length === 0) {
    return [];
  }

  const colorAppetite = options?.colorAppetite ?? DEFAULT_COLOR_APPETITE;
  const track = options?.wardrobeTrack ?? DEFAULT_WARDROBE_TRACK;
  const isDefaultMood =
    (options?.tuning?.vibrancy ?? DEFAULT_PALETTE_VIBRANCY) ===
      DEFAULT_PALETTE_VIBRANCY &&
    (options?.tuning?.harmony ?? DEFAULT_PALETTE_HARMONY) ===
      DEFAULT_PALETTE_HARMONY;

  const swatchByHex = new Map<string, ColorSwatch>(
    palette.swatches.map((swatch) => [swatch.hex.trim().toUpperCase(), swatch]),
  );
  const offPaletteNeedIds = new Set(offPaletteNeedItems.map((item) => item.id));
  const survivingItems = items.filter(
    (item) => !offPaletteNeedIds.has(item.id),
  );
  const tracker = createVividTracker(palette, survivingItems);
  // Issue #66: claims must come from the whole surviving wardrobe's core
  // bottoms even though pickMissingColors only consults same-garment-type
  // kept items — off-palette Need footwear remediation obeys the same
  // collision rule as capsule seeding.
  const coreBottomClaims = collectCoreBottomClaims(survivingItems, palette);

  const offPaletteByType = new Map<GarmentType, WardrobeItem[]>();
  for (const item of offPaletteNeedItems) {
    const group = offPaletteByType.get(item.garmentType);
    if (group !== undefined) {
      group.push(item);
    } else {
      offPaletteByType.set(item.garmentType, [item]);
    }
  }

  const assignmentById = new Map<string, CuratedNeedColorAssignment>();

  // Issue #66: bottom groups recolor first so footwear groups see their new
  // claims; bottom groups keep the seeded claim snapshot so bottom-to-bottom
  // assignments stay unchanged. The returned assignment order is unaffected —
  // it is rebuilt from offPaletteNeedItems below.
  const groupEntries = [...offPaletteByType.entries()].sort(
    ([typeA], [typeB]) =>
      Number(CORE_BOTTOM_GARMENT_TYPES.has(typeB)) -
      Number(CORE_BOTTOM_GARMENT_TYPES.has(typeA)),
  );
  const bottomClaimsSnapshot = new Set(coreBottomClaims);

  for (const [garmentType, group] of groupEntries) {
    const template = findTemplateForGarmentType(garmentType, track);
    if (template === undefined) {
      continue;
    }

    const inPaletteKeptOfType: WardrobeItem[] = [];
    for (const kept of survivingItems) {
      if (kept.garmentType !== garmentType) {
        continue;
      }
      const matchedSwatch = swatchByHex.get(kept.colorHex.trim().toUpperCase());
      if (matchedSwatch !== undefined) {
        inPaletteKeptOfType.push(
          kept.colorName === matchedSwatch.name
            ? kept
            : { ...kept, colorName: matchedSwatch.name },
        );
      }
    }

    const missingColors = pickMissingColors(
      template,
      palette.id,
      palette,
      colorAppetite,
      inPaletteKeptOfType,
      inPaletteKeptOfType.length + group.length,
      tracker,
      isDefaultMood,
      CORE_BOTTOM_GARMENT_TYPES.has(garmentType)
        ? bottomClaimsSnapshot
        : coreBottomClaims,
    );

    const fallbackColor = palette.swatches[0]?.name ?? "";
    for (let index = 0; index < group.length; index += 1) {
      const item = group[index];
      if (item === undefined) {
        continue;
      }
      const colorName = missingColors[index] ?? fallbackColor;
      const targetSwatch = resolveSwatch(palette, colorName);
      const nextTitle = resolveUpdatedDefaultTitle(
        item,
        targetSwatch.name,
        track,
      );
      assignmentById.set(item.id, {
        item,
        targetSwatch,
        ...(nextTitle !== undefined ? { nextTitle } : {}),
      });
    }

    if (CORE_BOTTOM_GARMENT_TYPES.has(garmentType)) {
      for (const colorName of missingColors) {
        coreBottomClaims.add(colorName);
      }
    }
  }

  const assignments: CuratedNeedColorAssignment[] = [];
  for (const item of offPaletteNeedItems) {
    const assignment = assignmentById.get(item.id);
    if (assignment !== undefined) {
      assignments.push(assignment);
    }
  }
  return assignments;
}
