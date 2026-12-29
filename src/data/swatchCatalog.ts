import type {
  ColorTemperature,
  ColorValue,
  MaterialFinish,
  SwatchChroma,
} from "../types/wardrobe";

export const RETAIL_COLOR_FAMILIES = [
  "optic-whites",
  "soft-whites",
  "knit-light-grays",
  "woven-light-neutrals",
  "dark-neutrals",
  "leather-browns",
  "dark-blues",
  "shirting-blues",
  "earth-greens",
  "wine",
  "purple",
  "pink-rose",
  "teal",
  "accent-greens",
  "bright-blues",
  "earth-accents",
  "citrus",
  "metals",
] as const;

export type RetailColorFamily = (typeof RETAIL_COLOR_FAMILIES)[number];

export const MATERIAL_DOMAINS = [
  "denim",
  "twill",
  "tailoring",
  "fleece-lounge",
  "athletic-knit",
  "dress-woven",
  "evening",
  "footwear-sneaker",
  "strict-leather",
  "soft-shoe",
  "belt",
  "watch",
  "knit-jersey",
  "shirting",
  "shirting-flannel",
  "knit-pique",
  "shirting-formal",
  "knitwear",
  "outerwear-casual",
  "outerwear-formal",
  "eyewear",
  "carry",
  "neckwear",
  "socks",
] as const;

export type MaterialDomain = (typeof MATERIAL_DOMAINS)[number];

export const COLOR_LANES = [
  "whites",
  "dark-blues",
  "dark-neutrals",
  "light-grays",
  "light-twill-neutrals",
  "earth-greens",
  "shirting-blues",
  "leather",
  "metals",
  "wine",
  "teal",
  "purple",
  "accent-greens",
  "bright-blues",
  "earth-accents",
  "statement-accents",
] as const;

export type ColorLane = (typeof COLOR_LANES)[number];

export const COLOR_LANE_BY_RETAIL_FAMILY: Readonly<
  Record<RetailColorFamily, ColorLane>
> = {
  "optic-whites": "whites",
  "soft-whites": "whites",
  "dark-blues": "dark-blues",
  "dark-neutrals": "dark-neutrals",
  "knit-light-grays": "light-grays",
  "woven-light-neutrals": "light-twill-neutrals",
  "earth-greens": "earth-greens",
  "shirting-blues": "shirting-blues",
  "leather-browns": "leather",
  wine: "wine",
  teal: "teal",
  purple: "purple",
  "accent-greens": "accent-greens",
  "bright-blues": "bright-blues",
  "earth-accents": "earth-accents",
  "pink-rose": "statement-accents",
  citrus: "statement-accents",
  metals: "metals",
};

export interface CatalogSwatch {
  readonly name: string;
  readonly hex: string;
  readonly temperature: ColorTemperature;
  readonly value: ColorValue;
  readonly chroma: SwatchChroma;
  readonly retailFamily: RetailColorFamily;
  readonly rackCue: string;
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
    retailFamily: "dark-blues",
    rackCue: "Midnight blue, dark ink, or marine blue (skip royal blue).",
  },
  charcoal: {
    name: "Charcoal",
    hex: "#363B40",
    temperature: "neutral",
    value: "dark",
    chroma: "muted",
    retailFamily: "dark-neutrals",
    rackCue: "Dark heather gray, slate gray, or graphite.",
  },
  black: {
    name: "Black",
    hex: "#1C1E21",
    temperature: "neutral",
    value: "dark",
    chroma: "clear",
    retailFamily: "dark-neutrals",
    rackCue: "True jet black (skip washed or faded charcoal).",
  },
  "cool-olive": {
    name: "Olive",
    hex: "#555D4D",
    temperature: "cool",
    value: "mid",
    chroma: "muted",
    retailFamily: "earth-greens",
    rackCue: "Gray-green, dark sage, or muted moss (skip yellow-green).",
  },
  "warm-olive": {
    name: "Olive",
    hex: "#5D6142",
    temperature: "warm",
    value: "mid",
    chroma: "muted",
    retailFamily: "earth-greens",
    rackCue: "Army green, moss green, or fatigue green (skip gray-green).",
  },
  "dark-brown": {
    name: "Dark Brown",
    hex: "#4A372D",
    temperature: "neutral",
    value: "dark",
    chroma: "muted",
    retailFamily: "leather-browns",
    rackCue: "Walnut, deep coffee, or dark cocoa.",
  },
  "chocolate-brown": {
    name: "Chocolate Brown",
    hex: "#483226",
    temperature: "warm",
    value: "dark",
    chroma: "balanced",
    retailFamily: "dark-neutrals",
    rackCue: "Cocoa, warm chestnut, or dark mahogany.",
  },
  espresso: {
    name: "Espresso",
    hex: "#3B261D",
    temperature: "warm",
    value: "dark",
    chroma: "balanced",
    retailFamily: "dark-neutrals",
    rackCue: "Dark roast, bitter chocolate, or near-black brown.",
  },
  "dark-indigo": {
    name: "Dark Indigo",
    hex: "#2B3648",
    temperature: "cool",
    value: "dark",
    chroma: "muted",
    retailFamily: "dark-blues",
    rackCue: "Raw denim, rinse blue, or muted midnight blue.",
  },
  "slate-blue": {
    name: "Slate Blue",
    hex: "#43607B",
    temperature: "cool",
    value: "mid",
    chroma: "muted",
    retailFamily: "dark-blues",
    rackCue: "Steel blue, storm blue, or muted denim.",
  },
  khaki: {
    name: "Khaki",
    hex: "#A99573",
    temperature: "warm",
    value: "mid",
    chroma: "muted",
    retailFamily: "woven-light-neutrals",
    rackCue: "Chino tan, warm beige, or field tan.",
  },
  camel: {
    name: "Camel",
    hex: "#B58958",
    temperature: "warm",
    value: "mid",
    chroma: "balanced",
    retailFamily: "woven-light-neutrals",
    rackCue: "Warm tan, golden brown, or saddle brown.",
  },
  tan: {
    name: "Tan",
    hex: "#946D46",
    temperature: "warm",
    value: "mid",
    chroma: "balanced",
    retailFamily: "leather-browns",
    rackCue: "Cognac, saddle leather, or warm medium brown.",
  },
  sand: {
    name: "Sand",
    hex: "#CFC0A6",
    temperature: "warm",
    value: "light",
    chroma: "muted",
    retailFamily: "woven-light-neutrals",
    rackCue: "Light khaki, pale beige, or dune (skip cool gray).",
  },
  taupe: {
    name: "Taupe",
    hex: "#83766B",
    temperature: "neutral",
    value: "mid",
    chroma: "muted",
    retailFamily: "woven-light-neutrals",
    rackCue: "Mushroom, warm greige, or gray-brown.",
  },
  "soft-white": {
    name: "Soft White",
    hex: "#EFEDE8",
    temperature: "neutral",
    value: "light",
    chroma: "muted",
    retailFamily: "soft-whites",
    rackCue: "Off-white, bone, natural, or ecru (skip stark white).",
  },
  "crisp-white": {
    name: "Crisp White",
    hex: "#F6F8FA",
    temperature: "cool",
    value: "light",
    chroma: "clear",
    retailFamily: "optic-whites",
    rackCue: "Optic white, snow white, or pure bright white (skip cream).",
  },
  white: {
    name: "White",
    hex: "#F2F1ED",
    temperature: "neutral",
    value: "light",
    chroma: "balanced",
    retailFamily: "optic-whites",
    rackCue: "Natural, chalk, or clean bright white (skip yellow cream).",
  },
  cream: {
    name: "Cream",
    hex: "#EAE2D0",
    temperature: "warm",
    value: "light",
    chroma: "muted",
    retailFamily: "soft-whites",
    rackCue: "Warm off-white, vanilla, or light butter (skip bright white).",
  },
  ivory: {
    name: "Ivory",
    hex: "#F3EFE4",
    temperature: "warm",
    value: "light",
    chroma: "balanced",
    retailFamily: "soft-whites",
    rackCue: "Eggshell, warm white, or light cream (skip stark white).",
  },
  "off-white": {
    name: "Off-White",
    hex: "#F4F1EA",
    temperature: "warm",
    value: "light",
    chroma: "muted",
    retailFamily: "soft-whites",
    rackCue: "Natural, ecru, or unbleached canvas (skip bright white).",
  },
  stone: {
    name: "Stone",
    hex: "#B9B8B2",
    temperature: "neutral",
    value: "light",
    chroma: "muted",
    retailFamily: "woven-light-neutrals",
    rackCue: "Cool greige, pale putty, or light heather gray (skip warm tan).",
  },
  "light-gray": {
    name: "Light Gray",
    hex: "#9FA6AD",
    temperature: "cool",
    value: "light",
    chroma: "muted",
    retailFamily: "knit-light-grays",
    rackCue: "Silver-gray, ash gray, or pale heather gray.",
  },
  "warm-gray": {
    name: "Warm Gray",
    hex: "#ABA49A",
    temperature: "warm",
    value: "light",
    chroma: "muted",
    retailFamily: "knit-light-grays",
    rackCue: "Light taupe-gray, greige, or heather gray (skip icy silver).",
  },
  "light-blue": {
    name: "Light Blue",
    hex: "#A8BED1",
    temperature: "cool",
    value: "light",
    chroma: "balanced",
    retailFamily: "shirting-blues",
    rackCue: "Oxford blue, powder blue, or pale sky blue.",
  },
  "sky-blue": {
    name: "Sky Blue",
    hex: "#93B6D0",
    temperature: "cool",
    value: "light",
    chroma: "balanced",
    retailFamily: "shirting-blues",
    rackCue: "Clear light blue, baby blue, or soft cornflower.",
  },
  "dusty-blue": {
    name: "Dusty Blue",
    hex: "#7B9DBB",
    temperature: "cool",
    value: "light",
    chroma: "muted",
    retailFamily: "shirting-blues",
    rackCue: "Washed denim, faded slate, or muted powder blue.",
  },
  "chambray-blue": {
    name: "Chambray Blue",
    hex: "#7A94A8",
    temperature: "cool",
    value: "mid",
    chroma: "muted",
    retailFamily: "shirting-blues",
    rackCue: "Faded denim, light indigo, or washed workshirt blue.",
  },
  "pine-green": {
    name: "Pine Green",
    hex: "#314E43",
    temperature: "cool",
    value: "dark",
    chroma: "muted",
    retailFamily: "earth-greens",
    rackCue: "Spruce, evergreen, or deep blue-green (skip yellow-olive).",
  },
  "forest-green": {
    name: "Forest Green",
    hex: "#314A2E",
    temperature: "warm",
    value: "dark",
    chroma: "balanced",
    retailFamily: "earth-greens",
    rackCue: "Hunter green, pine, or deep moss green.",
  },
  sage: {
    name: "Sage",
    hex: "#778F76",
    temperature: "neutral",
    value: "mid",
    chroma: "muted",
    retailFamily: "earth-greens",
    rackCue: "Eucalyptus, muted light green, or soft gray-green.",
  },
  burgundy: {
    name: "Burgundy",
    hex: "#6B3442",
    temperature: "cool",
    value: "dark",
    chroma: "balanced",
    retailFamily: "wine",
    rackCue: "Maroon, wine, or oxblood.",
  },
  emerald: {
    name: "Emerald",
    hex: "#1D7A54",
    temperature: "cool",
    value: "dark",
    chroma: "clear",
    retailFamily: "accent-greens",
    rackCue: "Jewel green, rich kelly, or bright evergreen.",
  },
  "royal-blue": {
    name: "Royal Blue",
    hex: "#2440A6",
    temperature: "cool",
    value: "dark",
    chroma: "clear",
    retailFamily: "bright-blues",
    rackCue: "Sapphire, cobalt, or deep bright blue.",
  },
  terracotta: {
    name: "Terracotta",
    hex: "#B3644B",
    temperature: "warm",
    value: "mid",
    chroma: "balanced",
    retailFamily: "earth-accents",
    rackCue: "Clay, muted brick, or warm rust-orange.",
  },
  rust: {
    name: "Rust",
    hex: "#9E4B32",
    temperature: "warm",
    value: "mid",
    chroma: "balanced",
    retailFamily: "earth-accents",
    rackCue: "Burnt orange, cinnamon, or reddish-brown.",
  },
  mustard: {
    name: "Mustard",
    hex: "#B88B3A",
    temperature: "warm",
    value: "mid",
    chroma: "balanced",
    retailFamily: "earth-accents",
    rackCue: "Dijon, dark gold, or ochre yellow (skip neon yellow).",
  },
  amber: {
    name: "Amber",
    hex: "#C48224",
    temperature: "warm",
    value: "mid",
    chroma: "clear",
    retailFamily: "earth-accents",
    rackCue: "Golden honey, marigold, or warm caramel-gold.",
  },
  "dusty-teal": {
    name: "Dusty Teal",
    hex: "#4A7577",
    temperature: "cool",
    value: "mid",
    chroma: "muted",
    retailFamily: "teal",
    rackCue:
      "Muted blue-green, slate-green, or faded aqua (skip bright turquoise).",
  },
  "deep-teal": {
    name: "Deep Teal",
    hex: "#245E66",
    temperature: "cool",
    value: "dark",
    chroma: "balanced",
    retailFamily: "teal",
    rackCue: "Dark blue-green, deep spruce, or dark peacock.",
  },
  teal: {
    name: "Teal",
    hex: "#36767B",
    temperature: "cool",
    value: "mid",
    chroma: "balanced",
    retailFamily: "teal",
    rackCue: "Ocean blue-green, medium peacock, or muted turquoise.",
  },
  plum: {
    name: "Plum",
    hex: "#6D4960",
    temperature: "cool",
    value: "dark",
    chroma: "muted",
    retailFamily: "purple",
    rackCue: "Fig, eggplant, or muted/heathered purple.",
  },
  "electric-blue": {
    name: "Electric Blue",
    hex: "#1F5EFF",
    temperature: "cool",
    value: "mid",
    chroma: "vivid",
    retailFamily: "bright-blues",
    rackCue: "Bright cobalt, neon royal, or vivid blue.",
  },
  "hyper-magenta": {
    name: "Hyper Magenta",
    hex: "#D91E75",
    temperature: "cool",
    value: "mid",
    chroma: "vivid",
    retailFamily: "pink-rose",
    rackCue: "Hot pink, fuchsia, or bright berry.",
  },
  "bright-cyan": {
    name: "Bright Cyan",
    hex: "#0099B8",
    temperature: "cool",
    value: "mid",
    chroma: "vivid",
    retailFamily: "bright-blues",
    rackCue: "Vivid aqua, bright turquoise, or pool blue.",
  },
  "vivid-cobalt": {
    name: "Vivid Cobalt",
    hex: "#1D4ED8",
    temperature: "cool",
    value: "mid",
    chroma: "vivid",
    retailFamily: "bright-blues",
    rackCue: "Saturated royal blue, bright sapphire, or electric blue.",
  },
  "acid-lime": {
    name: "Acid Lime",
    hex: "#84CC16",
    temperature: "warm",
    value: "light",
    chroma: "vivid",
    retailFamily: "citrus",
    rackCue: "Neon lime, chartreuse, or bright yellow-green.",
  },
  "bright-tangerine": {
    name: "Bright Tangerine",
    hex: "#F97316",
    temperature: "warm",
    value: "mid",
    chroma: "vivid",
    retailFamily: "citrus",
    rackCue: "Vivid orange, clementine, or citrus orange.",
  },
  "kelly-green": {
    name: "Kelly Green",
    hex: "#16A34A",
    temperature: "warm",
    value: "mid",
    chroma: "vivid",
    retailFamily: "accent-greens",
    rackCue: "Bright grass green, shamrock, or vivid emerald.",
  },
  "sun-yellow": {
    name: "Sun Yellow",
    hex: "#EAB308",
    temperature: "warm",
    value: "light",
    chroma: "vivid",
    retailFamily: "citrus",
    rackCue: "Lemon yellow, sunflower, or bright primary yellow.",
  },
  crimson: {
    name: "Crimson",
    hex: "#9E2A3B",
    temperature: "cool",
    value: "dark",
    chroma: "clear",
    retailFamily: "wine",
    rackCue: "Deep cherry, ruby red, or true blue-red (skip orange-red).",
  },
  ochre: {
    name: "Ochre",
    hex: "#B67B28",
    temperature: "warm",
    value: "mid",
    chroma: "clear",
    retailFamily: "earth-accents",
    rackCue: "Golden brown, dark mustard, or warm honey.",
  },
  cobalt: {
    name: "Cobalt",
    hex: "#1A6AD4",
    temperature: "cool",
    value: "mid",
    chroma: "clear",
    retailFamily: "bright-blues",
    rackCue: "Bright royal blue, sapphire, or clear medium blue.",
  },
  coral: {
    name: "Coral",
    hex: "#D45D48",
    temperature: "warm",
    value: "mid",
    chroma: "clear",
    retailFamily: "pink-rose",
    rackCue: "Warm salmon, melon, or orange-pink.",
  },
  violet: {
    name: "Violet",
    hex: "#6942A8",
    temperature: "cool",
    value: "dark",
    chroma: "clear",
    retailFamily: "purple",
    rackCue: "Bright purple, royal purple, or amethyst.",
  },
  pewter: {
    name: "Pewter",
    hex: "#6E747A",
    temperature: "neutral",
    value: "mid",
    chroma: "muted",
    retailFamily: "knit-light-grays",
    rackCue: "Gunmetal, medium-dark gray, or dark steel gray.",
  },
  oatmeal: {
    name: "Oatmeal",
    hex: "#DDD5C7",
    temperature: "warm",
    value: "light",
    chroma: "muted",
    retailFamily: "knit-light-grays",
    rackCue: "Heathered beige, natural marl, or flecked cream.",
  },
  "ice-blue": {
    name: "Ice Blue",
    hex: "#C6DDF0",
    temperature: "cool",
    value: "light",
    chroma: "balanced",
    retailFamily: "shirting-blues",
    rackCue: "Frost blue, glacier blue, or very pale cool blue.",
  },
  "soft-lavender": {
    name: "Soft Lavender",
    hex: "#CFC2DE",
    temperature: "cool",
    value: "light",
    chroma: "muted",
    retailFamily: "purple",
    rackCue: "Pale lilac, wisteria, or light muted purple.",
  },
  "cool-mint": {
    name: "Cool Mint",
    hex: "#B5D9CE",
    temperature: "cool",
    value: "light",
    chroma: "muted",
    retailFamily: "teal",
    rackCue:
      "Pale seafoam, light aqua-green, or pastel mint (skip yellow-green).",
  },
  "powder-pink": {
    name: "Powder Pink",
    hex: "#E4C3CE",
    temperature: "cool",
    value: "light",
    chroma: "muted",
    retailFamily: "pink-rose",
    rackCue: "Pale blush, ballet pink, or light cool pink (skip peach).",
  },
  "butter-yellow": {
    name: "Butter Yellow",
    hex: "#EFE0A6",
    temperature: "warm",
    value: "light",
    chroma: "balanced",
    retailFamily: "citrus",
    rackCue: "Pale lemon, light cream-yellow, or soft pastel yellow.",
  },
  "soft-peach": {
    name: "Soft Peach",
    hex: "#ECC2AA",
    temperature: "warm",
    value: "light",
    chroma: "balanced",
    retailFamily: "citrus",
    rackCue: "Light apricot, pale melon, or warm blush.",
  },
  pistachio: {
    name: "Pistachio",
    hex: "#C4D7B2",
    temperature: "warm",
    value: "light",
    chroma: "muted",
    retailFamily: "accent-greens",
    rackCue: "Pale sage, soft celery, or light warm green.",
  },
  "warm-aqua": {
    name: "Warm Aqua",
    hex: "#84CFC4",
    temperature: "warm",
    value: "light",
    chroma: "balanced",
    retailFamily: "teal",
    rackCue: "Sea glass, light turquoise, or pale teal.",
  },
  "brushed-steel": {
    name: "Brushed Steel",
    hex: "#B5BAC0",
    temperature: "cool",
    value: "light",
    chroma: "muted",
    retailFamily: "metals",
    rackCue:
      "Brushed stainless steel, matte titanium, or silver Milanese mesh bracelet.",
  },
  "soft-gold": {
    name: "Soft Gold",
    hex: "#C5B084",
    temperature: "warm",
    value: "light",
    chroma: "muted",
    retailFamily: "metals",
    rackCue:
      "Brushed soft gold, champagne-steel, or muted brass link or Milanese mesh bracelet.",
  },
} as const satisfies Record<string, CatalogSwatch>;

export type SwatchId = keyof typeof SWATCH_CATALOG;

export const SWATCH_CATALOG_LIST: readonly CatalogSwatch[] =
  Object.values(SWATCH_CATALOG);

const OLIVE_RACK_CUE_OVERRIDES: Readonly<
  Partial<Record<MaterialDomain, string>>
> = {
  twill: "Muted or garment-dyed olive cotton twill.",
  "outerwear-casual": "Matte waxed canvas or brushed twill olive.",
  carry: "Muted olive waxed canvas or nylon.",
  belt: "Woven or web olive cotton/nylon belt.",
  watch: "Matte olive nylon, NATO, or canvas field strap.",
};

const TAUPE_STONE_RACK_CUE_OVERRIDES: Readonly<
  Partial<Record<MaterialDomain, string>>
> = {
  tailoring: "Structured matte taupe or stone worsted/crepe.",
  "outerwear-formal": "Classic stone or taupe gabardine or wool blend.",
  "footwear-sneaker": "Muted suede or canvas stone/taupe.",
};

const SHIRTING_BLUE_RACK_CUE_OVERRIDES: Readonly<
  Partial<Record<MaterialDomain, string>>
> = {
  shirting: "Classic Oxford, poplin, or chambray weave.",
  "shirting-formal": "Classic pinpoint Oxford or fine twill light blue.",
};

const SOFT_WHITE_KNIT_JERSEY_RACK_CUE =
  "Natural, ecru, or bone mid-tier heavyweight, waffle, or ribbed cotton.";

const SOFT_WHITE_RACK_CUE_OVERRIDES: Readonly<
  Partial<Record<MaterialDomain, string>>
> = {
  "dress-woven": "Lined, opaque matte weave.",
  tailoring: "Lined, opaque matte weave for secondary pieces.",
  "knit-jersey": SOFT_WHITE_KNIT_JERSEY_RACK_CUE,
};

/**
 * Temperature-split rack cues for the soft-whites family: the family's base
 * catalog cues lean warm, so only the cool lane carries entries — cool/neutral
 * palettes get chalky washed-white cues that explicitly steer away from warm
 * ecru/bone and glossy optic white. The warm lane is deliberately absent so
 * warm palettes fall straight through to each swatch's own catalog cue and
 * the shared `SWATCH_RACK_CUE_OVERRIDES`. A temperature domain entry wins
 * before the warm-leaning family override for that domain; domains without a
 * temperature entry keep their `SWATCH_RACK_CUE_OVERRIDES` override.
 */
export const SOFT_WHITE_TEMPERATURE_RACK_CUES: Readonly<
  Partial<
    Record<
      "cool" | "warm",
      Readonly<Partial<Record<MaterialDomain | "base", string>>>
    >
  >
> = {
  cool: {
    base: "Chalk, alabaster, cloud, salt, or matte washed white (skip warm natural, ecru, or bone and glossy optic white).",
    "knit-jersey":
      "Chalk, alabaster, or matte washed heavyweight, waffle, or ribbed cotton (skip warm ecru and bone).",
  },
};

export const SWATCH_RACK_CUE_OVERRIDES: Readonly<
  Partial<Record<SwatchId, Readonly<Partial<Record<MaterialDomain, string>>>>>
> = {
  white: {
    "shirting-formal":
      "Matte pinpoint Oxford, fine twill, or herringbone over glossy poplin.",
    shirting: "Matte Oxford basketweave, naturally softer than poplin.",
    "knit-pique": "Textured pique knit that diffuses glare.",
    "knit-jersey":
      "Heavyweight, slub, garment-dyed, or ribbed matte cotton white; lean on layering instead of stark dark contrast.",
    neckwear: "Matte white linen with texture that kills glare.",
    "footwear-sneaker": "Matte leather or canvas white.",
  },
  navy: {
    "fleece-lounge": "Heathered or marled navy fleece or French terry.",
    "athletic-knit": "Opaque matte navy performance knit.",
    twill: "Standard brushed or garment-dyed cotton twill navy.",
    tailoring:
      "Worsted wool, flannel, or hopsack navy with micro-weave finish.",
    "outerwear-formal": "Wool, cashmere, or gabardine navy.",
    carry: "Ballistic nylon, waxed canvas, or structured leather navy.",
    neckwear: "Grenadine, knit, or matte woven silk navy.",
    socks: "Fine merino, Pima cotton, or ribbed crew navy.",
    belt: "Woven, braided, or cotton-web navy belt.",
    watch: "Matte navy nylon, NATO, or fluoroelastomer watch strap.",
  },
  charcoal: {
    denim: "Soft-washed charcoal denim without heavy distressing.",
    "fleece-lounge": "Heathered charcoal fleece or French terry.",
    tailoring: "Heathered or micro-weave worsted charcoal.",
    "outerwear-formal": "Wool, cashmere, or gabardine charcoal.",
    "athletic-knit": "Opaque matte charcoal interlock knit.",
    belt: "Woven or braided dark charcoal cotton/nylon belt.",
    watch: "Matte charcoal nylon, perlon, or fluoroelastomer strap.",
  },
  "light-gray": {
    "fleece-lounge": "Athletic heather gray fleece or French terry.",
    "athletic-knit": "Heathered light gray for squat-proof opacity.",
    tailoring: "Heathered light gray worsted or crepe.",
    "outerwear-formal": "Herringbone or heathered light gray.",
    socks: "Heather light gray merino or cotton crew.",
    belt: "Woven or braided light gray cotton/nylon belt.",
  },
  "warm-gray": {
    belt: "Woven or braided warm gray cotton/nylon belt.",
  },
  pewter: {
    belt: "Woven or braided pewter cotton/nylon belt.",
  },
  oatmeal: {
    belt: "Woven or braided oatmeal cotton/nylon belt.",
  },
  "dark-indigo": {
    denim: "Raw, rinse, or clean dark indigo denim without heavy distressing.",
    belt: "Woven or braided dark indigo cotton-web belt.",
    watch: "Matte dark indigo nylon, NATO, or canvas strap.",
  },
  "cool-olive": OLIVE_RACK_CUE_OVERRIDES,
  "warm-olive": OLIVE_RACK_CUE_OVERRIDES,
  sage: {
    belt: "Woven or braided sage cotton-web belt.",
    watch: "Matte sage nylon, NATO, or canvas strap.",
  },
  taupe: {
    ...TAUPE_STONE_RACK_CUE_OVERRIDES,
    belt: "Brushed taupe suede strap matched to suede footwear.",
    watch: "Matte taupe suede watch strap for smart-casual wear.",
  },
  stone: {
    ...TAUPE_STONE_RACK_CUE_OVERRIDES,
    belt: "Brushed stone suede strap matched to cool suede footwear.",
    watch: "Matte stone suede watch strap for smart-casual wear.",
  },
  sand: {
    belt: "Brushed sand suede strap matched to warm suede footwear.",
    watch: "Matte sand suede watch strap for smart-casual wear.",
  },
  camel: {
    belt: "Brushed camel suede or warm saddle-tan strap.",
  },
  khaki: {
    belt: "Woven, braided, or heavyweight cotton-web khaki belt.",
    watch: "Matte khaki nylon, NATO, or canvas field strap.",
  },
  "slate-blue": {
    denim: "Clean mid-to-light vintage wash, skip heavy distressing.",
    shirting: "Chambray or muted blue woven shirt.",
    tailoring: "Textured mid-blue hopsack or birdseye.",
    socks: "Tonal blue 3- or 5-pack casual-dress crew.",
    watch: "Matte slate-blue nylon, NATO, or canvas strap.",
  },
  "forest-green": {
    "shirting-flannel": "Deep brushed plaid or heather forest green.",
    "fleece-lounge": "Deep forest or hunter green fleece.",
  },
  burgundy: {
    "strict-leather":
      "Oxblood, merlot, or dark cordovan (skip bright cherry red).",
    neckwear: "Grenadine, knit, or matte woven silk burgundy.",
    belt: "Oxblood, merlot, or dark cordovan leather (skip bright cherry red).",
    watch:
      "Oxblood, merlot, or dark cordovan leather strap (skip bright cherry red).",
  },
  tan: {
    "strict-leather": "Cognac or walnut smooth calfskin.",
    "soft-shoe": "Cognac or walnut leather or brushed suede.",
    belt: "Cognac or walnut smooth calfskin.",
    watch: "Cognac or walnut smooth leather watch strap.",
  },
  "chambray-blue": SHIRTING_BLUE_RACK_CUE_OVERRIDES,
  "light-blue": SHIRTING_BLUE_RACK_CUE_OVERRIDES,
  "soft-white": SOFT_WHITE_RACK_CUE_OVERRIDES,
  "off-white": SOFT_WHITE_RACK_CUE_OVERRIDES,
  ivory: SOFT_WHITE_RACK_CUE_OVERRIDES,
  cream: SOFT_WHITE_RACK_CUE_OVERRIDES,
};

export const FINISH_RACK_CUE_TEMPLATE_BY_DOMAIN: Readonly<
  Partial<
    Record<MaterialDomain, Readonly<Partial<Record<MaterialFinish, string>>>>
  >
> = {
  watch: {
    "smooth-leather":
      "Smooth matte {color} leather watch strap (skip glossy patent).",
    suede: "Matte {color} suede watch strap for smart-casual wear.",
    textile:
      "Matte {color} nylon, NATO, perlon, or fluoroelastomer watch strap.",
    metal:
      "Brushed {color} stainless steel, titanium, or Milanese mesh bracelet.",
  },
  belt: {
    "smooth-leather": "Smooth full-grain {color} calfskin belt strap.",
    suede: "Brushed {color} suede belt strap matched to suede footwear.",
    textile: "Woven, braided, or heavyweight cotton-web {color} belt.",
  },
  "footwear-sneaker": {
    "smooth-leather":
      "Smooth matte {color} full-grain leather court sneaker upper.",
    suede: "Brushed {color} suede trainer upper.",
    textile: "Matte {color} breathable mesh or canvas trainer upper.",
  },
  "soft-shoe": {
    "smooth-leather": "Smooth matte {color} leather.",
    suede: "Brushed {color} suede.",
  },
};
