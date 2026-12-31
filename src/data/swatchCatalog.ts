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
  readonly retailNames?: readonly string[];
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
    retailNames: ["True Navy", "Midnight Navy", "Dark Navy", "Deep Navy"],
  },
  charcoal: {
    name: "Charcoal",
    hex: "#363B40",
    temperature: "neutral",
    value: "dark",
    chroma: "muted",
    retailFamily: "dark-neutrals",
    rackCue:
      "Dark heather gray or graphite — noticeably lighter than jet black, darker than mid-gray (skip washed light gray).",
    retailNames: ["Dark Heather Gray", "Graphite", "Carbon"],
  },
  black: {
    name: "Black",
    hex: "#1C1E21",
    temperature: "neutral",
    value: "dark",
    chroma: "clear",
    retailFamily: "dark-neutrals",
    rackCue: "True jet black (skip washed or faded charcoal).",
    retailNames: ["True Black", "Jet Black", "Pitch Black"],
  },
  "cool-olive": {
    name: "Olive",
    hex: "#555D4D",
    temperature: "cool",
    value: "mid",
    chroma: "muted",
    retailFamily: "earth-greens",
    rackCue:
      "Gray-green or loden — darker than dusty sage, lighter than pine, with a cool gray cast (skip warm yellow-olive or khaki).",
    retailNames: ["Olive Gray", "Loden Green", "Cypress"],
  },
  "warm-olive": {
    name: "Olive",
    hex: "#5D6142",
    temperature: "warm",
    value: "mid",
    chroma: "muted",
    retailFamily: "earth-greens",
    rackCue:
      "Army, fatigue, or moss green — darker than sage, lighter than forest, with a warm golden cast (skip cool gray-green or kelly).",
    retailNames: ["Army Green", "Olive Drab", "Moss Green", "Fatigue Green"],
  },
  "dark-brown": {
    name: "Dark Brown",
    hex: "#4A372D",
    temperature: "neutral",
    value: "dark",
    chroma: "muted",
    retailFamily: "leather-browns",
    rackCue: "Walnut, deep coffee, or dark cocoa.",
    retailNames: ["Dark Walnut", "Walnut", "Rich Coffee"],
  },
  "chocolate-brown": {
    name: "Chocolate Brown",
    hex: "#483226",
    temperature: "warm",
    value: "dark",
    chroma: "balanced",
    retailFamily: "dark-neutrals",
    rackCue: "Rich cocoa or warm chestnut.",
    retailNames: ["Chocolate", "Cocoa", "Chestnut"],
  },
  espresso: {
    name: "Espresso",
    hex: "#3B261D",
    temperature: "warm",
    value: "dark",
    chroma: "balanced",
    retailFamily: "dark-neutrals",
    rackCue: "Dark roast, bitter chocolate, or near-black brown.",
    retailNames: ["Dark Espresso", "Dark Roast", "Bitter Chocolate"],
  },
  "dark-indigo": {
    name: "Dark Indigo",
    hex: "#2B3648",
    temperature: "cool",
    value: "dark",
    chroma: "muted",
    retailFamily: "dark-blues",
    rackCue: "Raw denim, rinse blue, or muted midnight blue.",
    retailNames: ["Indigo", "Dark Rinse", "Raw Indigo", "Dark Wash"],
  },
  "slate-blue": {
    name: "Slate Blue",
    hex: "#43607B",
    temperature: "cool",
    value: "mid",
    chroma: "muted",
    retailFamily: "dark-blues",
    rackCue:
      "Storm or steel blue — darker and grayer than chambray, closer to faded dark denim (skip bright navy or sky blue).",
    retailNames: ["Storm Blue", "Steel Blue", "Indigo Slate"],
  },
  khaki: {
    name: "Khaki",
    hex: "#A99573",
    temperature: "warm",
    value: "mid",
    chroma: "muted",
    retailFamily: "woven-light-neutrals",
    rackCue: "Chino tan, warm beige, or field tan.",
    retailNames: ["British Khaki", "Classic Khaki", "Field Khaki"],
  },
  camel: {
    name: "Camel",
    hex: "#B58958",
    temperature: "warm",
    value: "mid",
    chroma: "balanced",
    retailFamily: "woven-light-neutrals",
    rackCue: "Warm tan, golden brown, or saddle brown.",
    retailNames: ["Heather Camel", "Warm Camel", "Caramel"],
  },
  tan: {
    name: "Tan",
    hex: "#946D46",
    temperature: "warm",
    value: "mid",
    chroma: "balanced",
    retailFamily: "leather-browns",
    rackCue: "Cognac, saddle leather, or warm medium brown.",
    retailNames: ["Cognac", "Saddle", "Desert Tan"],
  },
  sand: {
    name: "Sand",
    hex: "#CFC0A6",
    temperature: "warm",
    value: "light",
    chroma: "muted",
    retailFamily: "woven-light-neutrals",
    rackCue:
      "Light chino beige or dune — noticeably lighter than medium khaki, warmer and darker than cream (skip cool gray or stark white).",
    retailNames: ["Sand Dune", "Dune", "Light Khaki", "Warm Beige"],
  },
  taupe: {
    name: "Taupe",
    hex: "#83766B",
    temperature: "neutral",
    value: "mid",
    chroma: "muted",
    retailFamily: "woven-light-neutrals",
    rackCue:
      "Mushroom or muted gray-brown — mid-tone like pewter, clearly darker than pale beige and lighter than dark brown (skip orange-tan).",
    retailNames: ["Mushroom", "Smoky Taupe", "Driftwood"],
  },
  "soft-white": {
    name: "Soft White",
    hex: "#EFEDE8",
    temperature: "neutral",
    value: "light",
    chroma: "muted",
    retailFamily: "soft-whites",
    rackCue:
      "Chalk or matte washed white — just off stark white with cool/gray undertone (skip glossy optic white, warm ecru/bone, or tan-flecked oatmeal).",
    retailNames: ["Chalk", "Chalk White", "Washed White"],
  },
  "crisp-white": {
    name: "Crisp White",
    hex: "#F6F8FA",
    temperature: "cool",
    value: "light",
    chroma: "clear",
    retailFamily: "optic-whites",
    rackCue: "Optic white, snow white, or pure bright white (skip cream).",
    retailNames: ["Optic White", "Bright White", "Pure White"],
  },
  white: {
    name: "White",
    hex: "#F2F1ED",
    temperature: "neutral",
    value: "light",
    chroma: "balanced",
    retailFamily: "optic-whites",
    rackCue: "Natural, chalk, or clean bright white (skip yellow cream).",
    retailNames: ["True White", "Classic White"],
  },
  cream: {
    name: "Cream",
    hex: "#EAE2D0",
    temperature: "warm",
    value: "light",
    chroma: "muted",
    retailFamily: "soft-whites",
    rackCue: "Warm off-white, vanilla, or light butter (skip bright white).",
    retailNames: ["Winter White", "Vanilla", "Warm Cream"],
  },
  ivory: {
    name: "Ivory",
    hex: "#F3EFE4",
    temperature: "warm",
    value: "light",
    chroma: "balanced",
    retailFamily: "soft-whites",
    rackCue: "Eggshell, warm white, or light cream (skip stark white).",
    retailNames: ["Warm White", "Eggshell"],
  },
  "off-white": {
    name: "Off-White",
    hex: "#F4F1EA",
    temperature: "warm",
    value: "light",
    chroma: "muted",
    retailFamily: "soft-whites",
    rackCue: "Natural, ecru, or unbleached canvas (skip bright white).",
    retailNames: ["Natural", "Ecru", "Bone"],
  },
  stone: {
    name: "Stone",
    hex: "#B9B8B2",
    temperature: "neutral",
    value: "light",
    chroma: "muted",
    retailFamily: "woven-light-neutrals",
    rackCue:
      "Pale putty or neutral greige — clearly darker than white, lighter and grayer than khaki chinos (skip warm tan or cream).",
    retailNames: ["Putty", "Light Stone", "Greige"],
  },
  "light-gray": {
    name: "Light Gray",
    hex: "#9FA6AD",
    temperature: "cool",
    value: "light",
    chroma: "muted",
    retailFamily: "knit-light-grays",
    rackCue:
      "Silver-gray or pale heather — clearly lighter than mid-gray/pewter, cool-toned (skip warm beige-gray or near-white).",
    retailNames: [
      "Heather Gray",
      "Heathered Gray",
      "Athletic Heather",
      "Silver Gray",
    ],
  },
  "warm-gray": {
    name: "Warm Gray",
    hex: "#ABA49A",
    temperature: "warm",
    value: "light",
    chroma: "muted",
    retailFamily: "knit-light-grays",
    rackCue:
      "Light greige or taupe-tinted heather — same light depth as heather gray, with a subtle warm cast (skip icy silver or dark pewter).",
    retailNames: ["Warm Heather Gray", "Heather Taupe", "Dune Gray"],
  },
  "light-blue": {
    name: "Light Blue",
    hex: "#A8BED1",
    temperature: "cool",
    value: "light",
    chroma: "balanced",
    retailFamily: "shirting-blues",
    rackCue:
      "Pale blue or soft shirt blue — clearly lighter than chambray, softer than bright baby blue (skip near-white or royal blue).",
    retailNames: ["Pale Blue", "Soft Blue"],
  },
  "sky-blue": {
    name: "Sky Blue",
    hex: "#93B6D0",
    temperature: "cool",
    value: "light",
    chroma: "balanced",
    retailFamily: "shirting-blues",
    rackCue:
      "Clear baby blue — lighter than mid-wash denim and clearer than grayed slate (skip icy white or royal blue).",
    retailNames: ["Baby Blue", "Clear Blue"],
  },
  "dusty-blue": {
    name: "Dusty Blue",
    hex: "#7B9DBB",
    temperature: "cool",
    value: "light",
    chroma: "muted",
    retailFamily: "shirting-blues",
    rackCue:
      "Medium-washed denim or faded slate — closer in depth to mid-wash jeans than a white tee (skip baby or sky blue).",
    retailNames: ["Cadet Blue", "Denim Blue", "Washed Blue", "Faded Blue"],
  },
  "chambray-blue": {
    name: "Chambray Blue",
    hex: "#7A94A8",
    temperature: "cool",
    value: "mid",
    chroma: "muted",
    retailFamily: "shirting-blues",
    rackCue:
      "Washed workshirt or faded denim blue — clearly darker than pale Oxford blue, lighter than dark indigo (skip baby blue or navy).",
    retailNames: ["Chambray", "Medium Chambray", "Light Indigo"],
  },
  "pine-green": {
    name: "Pine Green",
    hex: "#314E43",
    temperature: "cool",
    value: "dark",
    chroma: "muted",
    retailFamily: "earth-greens",
    rackCue: "Spruce, evergreen, or deep blue-green (skip yellow-olive).",
    retailNames: ["Spruce", "Evergreen", "Dark Pine"],
  },
  "forest-green": {
    name: "Forest Green",
    hex: "#314A2E",
    temperature: "warm",
    value: "dark",
    chroma: "balanced",
    retailFamily: "earth-greens",
    rackCue: "Hunter green, pine, or deep moss green.",
    retailNames: ["Hunter Green", "Forest Moss", "Dark Green"],
  },
  sage: {
    name: "Sage",
    hex: "#778F76",
    temperature: "neutral",
    value: "mid",
    chroma: "muted",
    retailFamily: "earth-greens",
    rackCue:
      "Eucalyptus or dusty gray-green — clearly lighter than army olive, deeper than pastel mint (skip bright kelly or yellow-green).",
    retailNames: ["Eucalyptus", "Faded Sage", "Dusty Sage"],
  },
  burgundy: {
    name: "Burgundy",
    hex: "#6B3442",
    temperature: "cool",
    value: "dark",
    chroma: "balanced",
    retailFamily: "wine",
    rackCue: "Maroon, wine, or oxblood.",
    retailNames: ["Wine", "Bordeaux", "Merlot", "Maroon", "Oxblood"],
  },
  emerald: {
    name: "Emerald",
    hex: "#1D7A54",
    temperature: "cool",
    value: "dark",
    chroma: "clear",
    retailFamily: "accent-greens",
    rackCue: "Jewel green, rich kelly, or bright evergreen.",
    retailNames: ["Emerald Green", "Jewel Green"],
  },
  "royal-blue": {
    name: "Royal Blue",
    hex: "#2440A6",
    temperature: "cool",
    value: "dark",
    chroma: "clear",
    retailFamily: "bright-blues",
    rackCue: "Sapphire, cobalt, or deep bright blue.",
    retailNames: ["Sapphire", "Sapphire Blue", "Bright Navy"],
  },
  terracotta: {
    name: "Terracotta",
    hex: "#B3644B",
    temperature: "warm",
    value: "mid",
    chroma: "balanced",
    retailFamily: "earth-accents",
    rackCue: "Clay, muted brick, or warm rust-orange.",
    retailNames: ["Clay", "Sienna", "Brick"],
  },
  rust: {
    name: "Rust",
    hex: "#9E4B32",
    temperature: "warm",
    value: "mid",
    chroma: "balanced",
    retailFamily: "earth-accents",
    rackCue: "Burnt orange, cinnamon, or reddish-brown.",
    retailNames: ["Burnt Orange", "Cinnamon", "Russet", "Copper"],
  },
  mustard: {
    name: "Mustard",
    hex: "#B88B3A",
    temperature: "warm",
    value: "mid",
    chroma: "balanced",
    retailFamily: "earth-accents",
    rackCue: "Dijon, dark gold, or ochre yellow (skip neon yellow).",
    retailNames: ["Dijon", "Harvest Gold", "Mustard Yellow"],
  },
  amber: {
    name: "Amber",
    hex: "#C48224",
    temperature: "warm",
    value: "mid",
    chroma: "clear",
    retailFamily: "earth-accents",
    rackCue: "Golden honey, marigold, or warm caramel-gold.",
    retailNames: ["Marigold", "Honey Gold", "Goldenrod"],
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
    retailNames: ["Dark Teal", "Petrol", "Dark Peacock"],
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
    retailNames: ["Eggplant", "Fig", "Aubergine", "Heather Plum"],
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
    retailNames: ["Fuchsia", "Hot Pink", "Magenta"],
  },
  "bright-cyan": {
    name: "Bright Cyan",
    hex: "#0099B8",
    temperature: "cool",
    value: "mid",
    chroma: "vivid",
    retailFamily: "bright-blues",
    rackCue: "Vivid aqua, bright turquoise, or pool blue.",
    retailNames: ["Turquoise", "Pool Blue", "Bright Aqua"],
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
    retailNames: ["Chartreuse", "Neon Lime", "Lime Green"],
  },
  "bright-tangerine": {
    name: "Bright Tangerine",
    hex: "#F97316",
    temperature: "warm",
    value: "mid",
    chroma: "vivid",
    retailFamily: "citrus",
    rackCue: "Vivid orange, clementine, or citrus orange.",
    retailNames: ["Tangerine", "Clementine", "Bright Orange"],
  },
  "kelly-green": {
    name: "Kelly Green",
    hex: "#16A34A",
    temperature: "warm",
    value: "mid",
    chroma: "vivid",
    retailFamily: "accent-greens",
    rackCue: "Bright grass green, shamrock, or vivid emerald.",
    retailNames: ["Shamrock", "Grass Green", "Bright Green"],
  },
  "sun-yellow": {
    name: "Sun Yellow",
    hex: "#EAB308",
    temperature: "warm",
    value: "light",
    chroma: "vivid",
    retailFamily: "citrus",
    rackCue: "Lemon yellow, sunflower, or bright primary yellow.",
    retailNames: ["Lemon Yellow", "Sunflower", "Bright Yellow"],
  },
  crimson: {
    name: "Crimson",
    hex: "#9E2A3B",
    temperature: "cool",
    value: "dark",
    chroma: "clear",
    retailFamily: "wine",
    rackCue: "Deep cherry, ruby red, or true blue-red (skip orange-red).",
    retailNames: ["Garnet", "Ruby Red", "Cherry Red"],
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
    retailNames: ["Cobalt Blue", "Bright Blue", "True Blue"],
  },
  coral: {
    name: "Coral",
    hex: "#D45D48",
    temperature: "warm",
    value: "mid",
    chroma: "clear",
    retailFamily: "pink-rose",
    rackCue: "Warm salmon, melon, or orange-pink.",
    retailNames: ["Salmon", "Melon", "Coral Red"],
  },
  violet: {
    name: "Violet",
    hex: "#6942A8",
    temperature: "cool",
    value: "dark",
    chroma: "clear",
    retailFamily: "purple",
    rackCue: "Bright purple, royal purple, or amethyst.",
    retailNames: ["Amethyst", "Royal Purple", "Deep Violet"],
  },
  pewter: {
    name: "Pewter",
    hex: "#6E747A",
    temperature: "neutral",
    value: "mid",
    chroma: "muted",
    retailFamily: "knit-light-grays",
    rackCue: "Medium-dark gray or steel gray.",
    retailNames: ["Pewter Heather", "Steel Gray", "Medium Heather Gray"],
  },
  oatmeal: {
    name: "Oatmeal",
    hex: "#DDD5C7",
    temperature: "warm",
    value: "light",
    chroma: "muted",
    retailFamily: "knit-light-grays",
    rackCue:
      "Heathered beige or natural marl with warm tan/oat flecks — clearly warmer than a white tee (skip cool silver-gray).",
    retailNames: ["Oatmeal Heather", "Heather Oatmeal", "Oat"],
  },
  "ice-blue": {
    name: "Ice Blue",
    hex: "#C6DDF0",
    temperature: "cool",
    value: "light",
    chroma: "balanced",
    retailFamily: "shirting-blues",
    rackCue:
      "Frost or glacier blue — just a hint of cool blue past stark white, paler than a classic Oxford shirt (skip baby blue or teal).",
    retailNames: ["Glacier Blue", "Frost Blue", "Icy Blue"],
  },
  "soft-lavender": {
    name: "Soft Lavender",
    hex: "#CFC2DE",
    temperature: "cool",
    value: "light",
    chroma: "muted",
    retailFamily: "purple",
    rackCue: "Pale lilac, wisteria, or light muted purple.",
    retailNames: ["Lilac", "Lavender", "Faded Lilac", "Wisteria"],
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
    retailNames: ["Seafoam", "Mint", "Mint Green"],
  },
  "powder-pink": {
    name: "Powder Pink",
    hex: "#E4C3CE",
    temperature: "cool",
    value: "light",
    chroma: "muted",
    retailFamily: "pink-rose",
    rackCue:
      "Pale cool pink or soft blush — noticeably tinted against white (skip peach or salmon).",
    retailNames: ["Blush", "Ballet Pink", "Pale Pink", "Soft Pink"],
  },
  "butter-yellow": {
    name: "Butter Yellow",
    hex: "#EFE0A6",
    temperature: "warm",
    value: "light",
    chroma: "balanced",
    retailFamily: "citrus",
    rackCue: "Pale lemon, light cream-yellow, or soft pastel yellow.",
    retailNames: ["Buttercream", "Pale Yellow", "Soft Yellow"],
  },
  "soft-peach": {
    name: "Soft Peach",
    hex: "#ECC2AA",
    temperature: "warm",
    value: "light",
    chroma: "balanced",
    retailFamily: "citrus",
    rackCue: "Light apricot, pale melon, or warm blush.",
    retailNames: ["Peach", "Apricot", "Peach Blush"],
  },
  pistachio: {
    name: "Pistachio",
    hex: "#C4D7B2",
    temperature: "warm",
    value: "light",
    chroma: "muted",
    retailFamily: "accent-greens",
    rackCue: "Pale sage, soft celery, or light warm green.",
    retailNames: ["Pale Sage", "Light Sage", "Celery"],
  },
  "warm-aqua": {
    name: "Warm Aqua",
    hex: "#84CFC4",
    temperature: "warm",
    value: "light",
    chroma: "balanced",
    retailFamily: "teal",
    rackCue: "Sea glass, light turquoise, or pale teal.",
    retailNames: ["Sea Glass", "Aqua", "Light Turquoise"],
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

const COOL_OLIVE_RACK_CUE_OVERRIDES: Readonly<
  Partial<Record<MaterialDomain, string>>
> = {
  twill:
    "Muted gray-green or loden cotton twill (skip warm yellow-olive or tan khaki).",
  "outerwear-casual":
    "Matte gray-green waxed canvas or brushed twill (skip warm yellow-olive).",
  carry: "Muted gray-green waxed canvas or matte nylon (skip yellow-olive).",
  belt: "Woven or web gray-green olive cotton/nylon belt (skip yellow-olive).",
  watch: "Matte gray-green olive nylon, NATO, or canvas field strap.",
};

const WARM_OLIVE_RACK_CUE_OVERRIDES: Readonly<
  Partial<Record<MaterialDomain, string>>
> = {
  twill:
    "Warm army or moss cotton twill — darker than khaki (skip cool gray-green).",
  "outerwear-casual":
    "Matte warm army-olive waxed canvas or brushed twill (skip cool gray-green).",
  carry:
    "Warm moss or fatigue-olive waxed canvas or nylon (skip cool gray-green).",
  belt: "Woven or web warm army-olive cotton/nylon belt (skip cool gray-green).",
  watch: "Matte warm olive nylon, NATO, or canvas field strap.",
};

const TAUPE_RACK_CUE_OVERRIDES: Readonly<
  Partial<Record<MaterialDomain, string>>
> = {
  tailoring:
    "Structured matte mushroom or mid gray-brown worsted/crepe — deeper than pale stone (skip warm camel).",
  "outerwear-formal":
    "Mid mushroom or muted gray-brown gabardine or wool blend — deeper than tan trench (skip dark brown).",
  "footwear-sneaker":
    "Muted mid mushroom or gray-brown suede or canvas — darker than light stone (skip orange-tan).",
};

const STONE_RACK_CUE_OVERRIDES: Readonly<
  Partial<Record<MaterialDomain, string>>
> = {
  tailoring:
    "Structured matte pale putty or light greige worsted/crepe — lighter than mid-gray (skip warm tan).",
  "outerwear-formal":
    "Light putty or pale greige gabardine or wool blend — grayer than tan trench khaki (skip yellow beige).",
  "footwear-sneaker":
    "Muted pale putty or light greige suede or canvas (skip warm tan or stark white).",
};

const LIGHT_BLUE_RACK_CUE_OVERRIDES: Readonly<
  Partial<Record<MaterialDomain, string>>
> = {
  shirting:
    "Pale Oxford cloth or matte poplin — lighter than medium chambray (skip stark white or bright sky blue).",
  "shirting-formal":
    "Pale pinpoint Oxford or fine twill — clearly tinted past white (skip icy near-white or dark chambray).",
};

const CHAMBRAY_BLUE_RACK_CUE_OVERRIDES: Readonly<
  Partial<Record<MaterialDomain, string>>
> = {
  shirting:
    "Medium washed chambray or light-indigo workshirt weave — deeper than pale Oxford blue (skip dark raw denim).",
  "shirting-formal":
    "Muted mid-light blue fine twill or end-on-end weave — deeper than pale Oxford (skip bright cobalt).",
};

const SOFT_WHITE_KNIT_JERSEY_RACK_CUE =
  "Chalk or matte washed heavyweight, waffle, or ribbed cotton — cool/gray cast (skip glossy optic white, warm ecru/bone, or tan oatmeal heather).";

const SOFT_WHITE_RACK_CUE_OVERRIDES: Readonly<
  Partial<Record<MaterialDomain, string>>
> = {
  "dress-woven": "Lined, opaque matte weave.",
  tailoring: "Lined, opaque matte weave for secondary pieces.",
  "knit-jersey": SOFT_WHITE_KNIT_JERSEY_RACK_CUE,
};

// Warm off-whites keep their warm-leaning rack language: their base cues and
// these shared knit-jersey/dress-woven/tailoring overrides stay untouched by
// palette temperature (no warm palette definition includes `soft-white`, so
// the cool-vs-warm split is static per swatch, not runtime).
const WARM_OFF_WHITE_KNIT_JERSEY_RACK_CUE =
  "Natural, ecru, or bone mid-tier heavyweight, waffle, or ribbed cotton.";

const WARM_OFF_WHITE_RACK_CUE_OVERRIDES: Readonly<
  Partial<Record<MaterialDomain, string>>
> = {
  "dress-woven": "Lined, opaque matte weave.",
  tailoring: "Lined, opaque matte weave for secondary pieces.",
  "knit-jersey": WARM_OFF_WHITE_KNIT_JERSEY_RACK_CUE,
};

// Pale cool pink is shoppable as a common accent across every track on
// shirting, formal shirting, polo pique, jersey, dresses/blouses, and
// knitwear, so its domain cues stay track-agnostic: matte and textured
// finishes keep the tint reading deliberate rather than glossy or peach.
const POWDER_PINK_RACK_CUE_OVERRIDES: Readonly<
  Partial<Record<MaterialDomain, string>>
> = {
  shirting:
    "Matte Oxford, end-on-end, or slub linen in pale cool pink (skip peach, salmon, or glossy poplin).",
  "shirting-formal":
    "Matte pinpoint Oxford, fine twill, or end-on-end in pale cool pink (skip warm peach or saturated rose).",
  "knit-pique":
    "Textured pique in pale cool pink or soft blush (skip coral, peach, or hot pink).",
  "knit-jersey":
    "Matte, heathered, or slub pale cool pink jersey (skip glossy blush, peach, or near-white tint).",
  "dress-woven":
    "Matte, brushed, or textured cool blush or pale pink woven (skip glossy satin peach or warm coral).",
  knitwear:
    "Matte, brushed, or textured cool blush or pale pink knit (skip glossy satin peach or warm coral).",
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
    denim:
      "Dark washed charcoal denim without heavy distressing — lighter than jet black, darker than mid-gray (skip faded gray).",
    "fleece-lounge":
      "Dark heathered charcoal fleece or French terry — darker than mid-gray (skip jet black or light heather).",
    tailoring:
      "Heathered or micro-weave worsted charcoal — clearly lighter than black, darker than pewter.",
    "outerwear-formal":
      "Dark charcoal wool, cashmere, or gabardine — noticeably lighter than black (skip mid-gray).",
    "athletic-knit":
      "Opaque matte dark charcoal interlock knit (skip faded mid-gray).",
    belt: "Woven or braided dark charcoal cotton/nylon belt.",
    watch: "Matte charcoal nylon, perlon, or fluoroelastomer strap.",
  },
  "light-gray": {
    "fleece-lounge":
      "Cool athletic heather gray fleece or French terry — lighter than mid-gray (skip warm oatmeal).",
    "athletic-knit":
      "Cool heathered light gray for squat-proof opacity (skip warm greige or near-white).",
    tailoring:
      "Cool heathered silver-gray worsted or crepe — lighter than pewter (skip warm beige-gray).",
    "outerwear-formal":
      "Cool herringbone or heathered silver-gray — lighter than mid-gray (skip warm taupe).",
    socks: "Cool heather light-gray merino or cotton crew (skip warm oatmeal).",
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
  "cool-olive": COOL_OLIVE_RACK_CUE_OVERRIDES,
  "warm-olive": WARM_OLIVE_RACK_CUE_OVERRIDES,
  sage: {
    belt: "Woven or braided sage cotton-web belt.",
    watch: "Matte sage nylon, NATO, or canvas strap.",
  },
  taupe: {
    ...TAUPE_RACK_CUE_OVERRIDES,
    belt: "Brushed taupe suede strap matched to suede footwear.",
    watch: "Matte taupe suede watch strap for smart-casual wear.",
  },
  stone: {
    ...STONE_RACK_CUE_OVERRIDES,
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
    denim:
      "Clean faded dark-to-medium indigo wash without heavy distressing (skip pale light-wash denim).",
    shirting:
      "Muted steel-blue Oxford, twill, or brushed weave — darker and grayer than chambray (skip pale sky blue).",
    tailoring:
      "Textured muted steel-blue hopsack or birdseye — lighter and grayer than navy (skip bright royal blue).",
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
  "chambray-blue": CHAMBRAY_BLUE_RACK_CUE_OVERRIDES,
  "light-blue": LIGHT_BLUE_RACK_CUE_OVERRIDES,
  "powder-pink": POWDER_PINK_RACK_CUE_OVERRIDES,
  "soft-white": SOFT_WHITE_RACK_CUE_OVERRIDES,
  "off-white": WARM_OFF_WHITE_RACK_CUE_OVERRIDES,
  ivory: WARM_OFF_WHITE_RACK_CUE_OVERRIDES,
  cream: WARM_OFF_WHITE_RACK_CUE_OVERRIDES,
};

/**
 * Declarative fallback guidance paired 1:1 with `SWATCH_RACK_CUE_OVERRIDES.white`:
 * explains how matte/textured finishes mitigate stark-white contrast cautions
 * for garments in each domain (used by boundary caution chips and Shopping Brief).
 */
export const WHITE_MATTE_FALLBACK_CUE_BY_DOMAIN: Readonly<
  Partial<Record<MaterialDomain, string>>
> = {
  "shirting-formal":
    "White works in matte pinpoint Oxford, fine twill, or herringbone rather than glossy poplin.",
  shirting:
    "White works in matte or textured weaves (slub linen, Oxford cloth) rather than glossy poplin.",
  "knit-pique": "White works in a textured pique knit that diffuses glare.",
  "knit-jersey":
    "White works in heavyweight, slub, garment-dyed, or ribbed matte cotton; layer to soften contrast.",
  neckwear: "White works in matte linen with texture that diffuses glare.",
  "footwear-sneaker": "White works in matte leather, suede, or canvas.",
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
