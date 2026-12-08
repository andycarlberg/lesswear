export const GARMENT_CATEGORIES = [
  "Base Tops",
  "Bottoms",
  "Layers & Outerwear",
  "Shoes",
  "Accessories",
] as const;

export type Category = (typeof GARMENT_CATEGORIES)[number];

export const SIZABLE_CATEGORIES = [
  "Base Tops",
  "Bottoms",
  "Layers & Outerwear",
  "Shoes",
] as const satisfies readonly Exclude<Category, "Accessories">[];

export type SizableCategory = (typeof SIZABLE_CATEGORIES)[number];

export type CategorySizes = Partial<Record<SizableCategory, string>>;

export const SEASONS = ["Year-Round", "Warm", "Cold"] as const;

export type Season = (typeof SEASONS)[number];

export const ITEM_STATUSES = ["Need", "Owned", "Upgrade"] as const;

export type ItemStatus = (typeof ITEM_STATUSES)[number];

export const GARMENT_TYPES = [
  "jeans",
  "chinos",
  "trousers",
  "shorts",
  "lounge-shorts",
  "joggers",
  "sneakers",
  "boots",
  "loafers",
  "dress-shoes",
  "oxfords",
  "crewneck-tee",
  "long-sleeve-tee",
  "henley",
  "ocbd",
  "flannel",
  "short-sleeve-shirt",
  "polo",
  "dress-shirt",
  "hoodie",
  "sweater",
  "quarter-zip",
  "cardigan",
  "overshirt",
  "blazer",
  "suit",
  "jacket",
  "coat",
  "belt",
  "watch",
  "sunglasses",
  "bag",
  "tie",
  "pocket-square",
] as const;

export type GarmentType = (typeof GARMENT_TYPES)[number];

export const GARMENT_CATEGORY_BY_TYPE: Record<GarmentType, Category> = {
  jeans: "Bottoms",
  chinos: "Bottoms",
  trousers: "Bottoms",
  shorts: "Bottoms",
  "lounge-shorts": "Bottoms",
  joggers: "Bottoms",
  sneakers: "Shoes",
  boots: "Shoes",
  loafers: "Shoes",
  "dress-shoes": "Shoes",
  oxfords: "Shoes",
  "crewneck-tee": "Base Tops",
  "long-sleeve-tee": "Base Tops",
  henley: "Base Tops",
  ocbd: "Base Tops",
  flannel: "Base Tops",
  "short-sleeve-shirt": "Base Tops",
  polo: "Base Tops",
  "dress-shirt": "Base Tops",
  hoodie: "Layers & Outerwear",
  sweater: "Layers & Outerwear",
  "quarter-zip": "Layers & Outerwear",
  cardigan: "Layers & Outerwear",
  overshirt: "Layers & Outerwear",
  blazer: "Layers & Outerwear",
  suit: "Layers & Outerwear",
  jacket: "Layers & Outerwear",
  coat: "Layers & Outerwear",
  belt: "Accessories",
  watch: "Accessories",
  sunglasses: "Accessories",
  bag: "Accessories",
  tie: "Accessories",
  "pocket-square": "Accessories",
};

export const GARMENT_LABEL_BY_TYPE: Record<GarmentType, string> = {
  jeans: "Jeans",
  chinos: "Chinos",
  trousers: "Trousers",
  shorts: "Shorts",
  "lounge-shorts": "Lounge Shorts",
  joggers: "Joggers",
  sneakers: "Sneakers",
  boots: "Boots",
  loafers: "Loafers",
  "dress-shoes": "Dress Shoes",
  oxfords: "Oxfords",
  "crewneck-tee": "Crewneck Tee",
  "long-sleeve-tee": "Long-Sleeve Tee",
  henley: "Henley",
  ocbd: "OCBD Shirt",
  flannel: "Flannel Shirt",
  "short-sleeve-shirt": "Short-Sleeve Shirt",
  polo: "Polo",
  "dress-shirt": "Dress Shirt",
  hoodie: "Hoodie",
  sweater: "Sweater",
  "quarter-zip": "Quarter-Zip",
  cardigan: "Cardigan",
  overshirt: "Overshirt",
  blazer: "Blazer",
  suit: "Suit",
  jacket: "Jacket",
  coat: "Coat",
  belt: "Belt",
  watch: "Watch",
  sunglasses: "Sunglasses",
  bag: "Bag",
  tie: "Tie",
  "pocket-square": "Pocket Square",
};

export interface WardrobeItem {
  id: string;
  title: string;
  category: Category;
  garmentType: GarmentType;
  colorName: string;
  colorHex: string;
  season: Season;
  status: ItemStatus;
  notes: string;
}

export type SwatchRole = "anchor" | "top" | "accent";

export interface ColorSwatch {
  name: string;
  hex: string;
  role: SwatchRole;
  isStatement?: boolean | undefined;
}

export const COLOR_TEMPERATURES = ["cool", "neutral", "warm"] as const;

export type ColorTemperature = (typeof COLOR_TEMPERATURES)[number];

export const COLOR_VALUES = ["light", "mid", "dark"] as const;

export type ColorValue = (typeof COLOR_VALUES)[number];

export const COLOR_CHROMAS = ["muted", "balanced", "clear"] as const;

export type ColorChroma = (typeof COLOR_CHROMAS)[number];

export const SWATCH_CHROMAS = ["muted", "balanced", "clear", "vivid"] as const;

export type SwatchChroma = (typeof SWATCH_CHROMAS)[number];

export const PALETTE_VIBRANCIES = ["pastel", "muted", "rich", "vivid"] as const;

export type PaletteVibrancy = (typeof PALETTE_VIBRANCIES)[number];

export const PALETTE_HARMONIES = ["tonal", "balanced", "contrast"] as const;

export type PaletteHarmony = (typeof PALETTE_HARMONIES)[number];

export interface PaletteMoodTuning {
  readonly vibrancy?: PaletteVibrancy | undefined;
  readonly harmony?: PaletteHarmony | undefined;
}

export const CONTRAST_LEVELS = ["low", "medium", "high"] as const;

export type ContrastLevel = (typeof CONTRAST_LEVELS)[number];

export const LEATHER_TONES = ["black", "dark-brown", "tan"] as const;

export type LeatherTone = (typeof LEATHER_TONES)[number];

export interface PaletteCharacteristics {
  readonly temperature: ColorTemperature;
  readonly contrast: ContrastLevel;
  readonly depth: ColorValue;
  readonly chroma: ColorChroma;
  readonly leatherTone: LeatherTone;
}

export const COLOR_APPETITES = ["minimal", "balanced", "rich"] as const;

export type ColorAppetite = (typeof COLOR_APPETITES)[number];

export const PALETTE_IDS = [
  "mid-cool",
  "light-cool",
  "deep-cool",
  "crisp-cool",
  "light-warm",
  "mid-warm",
  "deep-warm",
  "crisp-warm",
] as const;

export type PaletteId = (typeof PALETTE_IDS)[number];

export interface AvoidColorGuidance {
  label: string;
  sampleHexes: readonly string[];
}

export interface ColorPalette {
  id: PaletteId;
  name: string;
  subtitle: string;
  characteristics: PaletteCharacteristics;
  anchors: readonly string[];
  topsAndLayers: readonly string[];
  accents: readonly string[];
  compatibleAccents: readonly string[];
  avoid: readonly AvoidColorGuidance[];
  swatches: readonly ColorSwatch[];
}

export const DRESS_TIERS = [
  "lounge",
  "everyday",
  "smart-casual",
  "business-casual",
  "formal",
] as const;

export type DressTier = (typeof DRESS_TIERS)[number];

export const TIER_COVERAGES = [
  "never",
  "rarely",
  "1-2-days",
  "3-5-days",
  "7-10-days",
  "2-weeks",
] as const;

export type TierCoverage = (typeof TIER_COVERAGES)[number];

export const CLIMATES = ["four-season", "mostly-warm", "mostly-cold"] as const;

export type Climate = (typeof CLIMATES)[number];

export type RoutineCoverage = Record<DressTier, TierCoverage>;

export interface StarterRoutine {
  coverage: RoutineCoverage;
  climate: Climate;
}

export const SKIN_DEPTHS = [
  "fair",
  "light-medium",
  "medium-tan",
  "deep",
] as const;

export type SkinDepth = (typeof SKIN_DEPTHS)[number];

export const HAIR_COLORS = [
  "blonde-light",
  "red-auburn",
  "medium-brown",
  "dark-black",
  "gray-silver",
] as const;

export type HairColor = (typeof HAIR_COLORS)[number];

export const EYE_COLORS = ["bright-light", "soft-muted", "dark-brown"] as const;

export type EyeColor = (typeof EYE_COLORS)[number];

export const UNDERTONES = ["cool", "warm", "olive", "neutral"] as const;

export type Undertone = (typeof UNDERTONES)[number];

export const BLACK_WHITE_RESULTS = ["sharp", "harsh", "unsure"] as const;

export type BlackWhiteResult = (typeof BLACK_WHITE_RESULTS)[number];

export interface RecommenderAnswers {
  readonly skinDepth: SkinDepth;
  readonly hairColor: HairColor;
  readonly eyeColor: EyeColor;
  readonly undertone: Undertone;
  readonly blackWhiteTest: BlackWhiteResult;
  readonly colorAppetite: ColorAppetite;
}

export interface ReferenceProfile {
  activePaletteId: PaletteId;
  colorAppetite?: ColorAppetite | undefined;
  paletteVibrancy?: PaletteVibrancy | undefined;
  paletteHarmony?: PaletteHarmony | undefined;
  paletteGuideAnswers?: RecommenderAnswers | undefined;
  categorySizes?: CategorySizes | undefined;
  sizingNotes: string;
  sockRules: string;
  customRules: string;
  starterRoutine?: StarterRoutine | undefined;
}

export const SCHEMA_VERSION = 4 as const;

export interface AppState {
  schemaVersion: typeof SCHEMA_VERSION;
  seeded: boolean;
  items: WardrobeItem[];
  profile: ReferenceProfile;
}
