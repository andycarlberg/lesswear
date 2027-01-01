export const GARMENT_CATEGORIES = [
  "Base Tops",
  "Bottoms",
  "Dresses & One-Pieces",
  "Layers & Outerwear",
  "Shoes",
  "Accessories",
] as const;

export type Category = (typeof GARMENT_CATEGORIES)[number];

export const SIZABLE_CATEGORIES = [
  "Base Tops",
  "Bottoms",
  "Dresses & One-Pieces",
  "Layers & Outerwear",
  "Shoes",
] as const satisfies readonly Exclude<Category, "Accessories">[];

export type SizableCategory = (typeof SIZABLE_CATEGORIES)[number];

export type CategorySizes = Partial<Record<SizableCategory, string>>;

export const SEASONS = ["Year-Round", "Warm", "Cold"] as const;

export type Season = (typeof SEASONS)[number];

export const ITEM_STATUSES = ["Need", "Owned", "Upgrade"] as const;

export type ItemStatus = (typeof ITEM_STATUSES)[number];

export const WARDROBE_TRACKS = [
  "menswear",
  "womenswear",
  "gender-neutral",
] as const;

export type WardrobeTrack = (typeof WARDROBE_TRACKS)[number];

export const DEFAULT_WARDROBE_TRACK: WardrobeTrack = "menswear";

export const SEARCH_ENGINES = ["duckduckgo", "google", "amazon"] as const;

export type SearchEngine = (typeof SEARCH_ENGINES)[number];

export const DEFAULT_SEARCH_ENGINE: SearchEngine = "duckduckgo";

export const GARMENT_TYPES = [
  "jeans",
  "chinos",
  "trousers",
  "shorts",
  "lounge-shorts",
  "joggers",
  "leggings",
  "midi-skirt",
  "day-dress",
  "work-dress",
  "formal-dress",
  "sneakers",
  "boots",
  "loafers",
  "dress-shoes",
  "oxfords",
  "flats",
  "sandals",
  "heels",
  "crewneck-tee",
  "long-sleeve-tee",
  "tank-top",
  "knit-top",
  "button-down",
  "blouse",
  "flannel",
  "short-sleeve-shirt",
  "polo",
  "dress-shirt",
  "turtleneck",
  "hoodie",
  "sweatshirt",
  "sweater",
  "cardigan",
  "overshirt",
  "blazer",
  "suit",
  "jacket",
  "coat",
  "trench-coat",
  "belt",
  "watch",
  "sunglasses",
  "bag",
  "tote",
  "crossbody",
  "sling",
  "clutch",
  "scarf",
  "tie",
  "pocket-square",
  "dress-socks",
  "casual-dress-socks",
  "crew-socks",
  "no-show-socks",
  "boot-socks",
] as const;

export type GarmentType = (typeof GARMENT_TYPES)[number];

export const GARMENT_CATEGORY_BY_TYPE: Record<GarmentType, Category> = {
  jeans: "Bottoms",
  chinos: "Bottoms",
  trousers: "Bottoms",
  shorts: "Bottoms",
  "lounge-shorts": "Bottoms",
  joggers: "Bottoms",
  leggings: "Bottoms",
  "midi-skirt": "Bottoms",
  "day-dress": "Dresses & One-Pieces",
  "work-dress": "Dresses & One-Pieces",
  "formal-dress": "Dresses & One-Pieces",
  sneakers: "Shoes",
  boots: "Shoes",
  loafers: "Shoes",
  "dress-shoes": "Shoes",
  oxfords: "Shoes",
  flats: "Shoes",
  sandals: "Shoes",
  heels: "Shoes",
  "crewneck-tee": "Base Tops",
  "long-sleeve-tee": "Base Tops",
  "tank-top": "Base Tops",
  "knit-top": "Base Tops",
  "button-down": "Base Tops",
  blouse: "Base Tops",
  flannel: "Base Tops",
  "short-sleeve-shirt": "Base Tops",
  polo: "Base Tops",
  "dress-shirt": "Base Tops",
  turtleneck: "Base Tops",
  hoodie: "Layers & Outerwear",
  sweatshirt: "Layers & Outerwear",
  sweater: "Layers & Outerwear",
  cardigan: "Layers & Outerwear",
  overshirt: "Layers & Outerwear",
  blazer: "Layers & Outerwear",
  suit: "Layers & Outerwear",
  jacket: "Layers & Outerwear",
  coat: "Layers & Outerwear",
  "trench-coat": "Layers & Outerwear",
  belt: "Accessories",
  watch: "Accessories",
  sunglasses: "Accessories",
  bag: "Accessories",
  tote: "Accessories",
  crossbody: "Accessories",
  sling: "Accessories",
  clutch: "Accessories",
  scarf: "Accessories",
  tie: "Accessories",
  "pocket-square": "Accessories",
  "dress-socks": "Accessories",
  "casual-dress-socks": "Accessories",
  "crew-socks": "Accessories",
  "no-show-socks": "Accessories",
  "boot-socks": "Accessories",
};

export const GARMENT_LABEL_BY_TYPE: Record<GarmentType, string> = {
  jeans: "Jeans",
  chinos: "Chinos",
  trousers: "Trousers",
  shorts: "Shorts",
  "lounge-shorts": "Lounge Shorts",
  joggers: "Joggers",
  leggings: "Leggings",
  "midi-skirt": "Midi Skirt",
  "day-dress": "Day Dress",
  "work-dress": "Work Dress",
  "formal-dress": "Formal Dress",
  sneakers: "Sneakers",
  boots: "Boots",
  loafers: "Loafers",
  "dress-shoes": "Dress Shoes",
  oxfords: "Oxfords",
  flats: "Flats",
  sandals: "Sandals",
  heels: "Heels",
  "crewneck-tee": "T-Shirt",
  "long-sleeve-tee": "Long-Sleeve Tee",
  "tank-top": "Tank Top",
  "knit-top": "Knit Top",
  "button-down": "Button-Down Shirt",
  blouse: "Blouse",
  flannel: "Flannel Shirt",
  "short-sleeve-shirt": "Short-Sleeve Button-Up",
  polo: "Polo",
  "dress-shirt": "Dress Shirt",
  turtleneck: "Turtleneck",
  hoodie: "Hoodie",
  sweatshirt: "Crewneck Sweatshirt",
  sweater: "Sweater",
  cardigan: "Cardigan",
  overshirt: "Overshirt",
  blazer: "Blazer",
  suit: "Suit",
  jacket: "Jacket",
  coat: "Coat",
  "trench-coat": "Trench Coat",
  belt: "Belt",
  watch: "Watch",
  sunglasses: "Sunglasses",
  bag: "Messenger Bag",
  tote: "Tote",
  crossbody: "Crossbody Bag",
  sling: "Sling Bag",
  clutch: "Clutch",
  scarf: "Scarf",
  tie: "Tie",
  "pocket-square": "Pocket Square",
  "dress-socks": "Dress Socks",
  "casual-dress-socks": "Casual Dress Socks",
  "crew-socks": "Crew Socks",
  "no-show-socks": "No-Show Socks",
  "boot-socks": "Boot Socks",
};

const ALL_WARDROBE_TRACKS: readonly WardrobeTrack[] = [
  "menswear",
  "womenswear",
  "gender-neutral",
];
const MENSWEAR_ONLY_TRACKS: readonly WardrobeTrack[] = ["menswear"];
const MENS_AND_NEUTRAL_TRACKS: readonly WardrobeTrack[] = [
  "menswear",
  "gender-neutral",
];
const WOMENS_AND_NEUTRAL_TRACKS: readonly WardrobeTrack[] = [
  "womenswear",
  "gender-neutral",
];
const WOMENSWEAR_ONLY_TRACKS: readonly WardrobeTrack[] = ["womenswear"];

export const GARMENT_TRACKS_BY_TYPE: Record<
  GarmentType,
  readonly WardrobeTrack[]
> = {
  "crewneck-tee": ALL_WARDROBE_TRACKS,
  "long-sleeve-tee": ALL_WARDROBE_TRACKS,
  "button-down": ALL_WARDROBE_TRACKS,
  "lounge-shorts": ALL_WARDROBE_TRACKS,
  joggers: ALL_WARDROBE_TRACKS,
  jeans: ALL_WARDROBE_TRACKS,
  trousers: ALL_WARDROBE_TRACKS,
  shorts: ALL_WARDROBE_TRACKS,
  hoodie: ALL_WARDROBE_TRACKS,
  sweatshirt: ALL_WARDROBE_TRACKS,
  sweater: ALL_WARDROBE_TRACKS,
  cardigan: ALL_WARDROBE_TRACKS,
  blazer: ALL_WARDROBE_TRACKS,
  suit: ALL_WARDROBE_TRACKS,
  jacket: ALL_WARDROBE_TRACKS,
  coat: ALL_WARDROBE_TRACKS,
  sneakers: ALL_WARDROBE_TRACKS,
  loafers: ALL_WARDROBE_TRACKS,
  boots: ALL_WARDROBE_TRACKS,
  belt: ALL_WARDROBE_TRACKS,
  sunglasses: ALL_WARDROBE_TRACKS,
  watch: ALL_WARDROBE_TRACKS,
  chinos: MENSWEAR_ONLY_TRACKS,
  "dress-shoes": MENSWEAR_ONLY_TRACKS,
  oxfords: MENSWEAR_ONLY_TRACKS,
  flannel: MENSWEAR_ONLY_TRACKS,
  "short-sleeve-shirt": MENSWEAR_ONLY_TRACKS,
  polo: MENSWEAR_ONLY_TRACKS,
  "dress-shirt": MENSWEAR_ONLY_TRACKS,
  overshirt: MENSWEAR_ONLY_TRACKS,
  bag: MENSWEAR_ONLY_TRACKS,
  tie: MENSWEAR_ONLY_TRACKS,
  "pocket-square": MENSWEAR_ONLY_TRACKS,
  "tank-top": WOMENS_AND_NEUTRAL_TRACKS,
  "knit-top": WOMENS_AND_NEUTRAL_TRACKS,
  turtleneck: WOMENS_AND_NEUTRAL_TRACKS,
  leggings: WOMENS_AND_NEUTRAL_TRACKS,
  "trench-coat": WOMENS_AND_NEUTRAL_TRACKS,
  sandals: WOMENS_AND_NEUTRAL_TRACKS,
  tote: WOMENS_AND_NEUTRAL_TRACKS,
  sling: MENS_AND_NEUTRAL_TRACKS,
  scarf: WOMENS_AND_NEUTRAL_TRACKS,
  blouse: WOMENSWEAR_ONLY_TRACKS,
  "midi-skirt": WOMENSWEAR_ONLY_TRACKS,
  "day-dress": WOMENSWEAR_ONLY_TRACKS,
  "work-dress": WOMENSWEAR_ONLY_TRACKS,
  "formal-dress": WOMENSWEAR_ONLY_TRACKS,
  flats: WOMENSWEAR_ONLY_TRACKS,
  heels: WOMENSWEAR_ONLY_TRACKS,
  crossbody: WOMENSWEAR_ONLY_TRACKS,
  clutch: WOMENSWEAR_ONLY_TRACKS,
  "dress-socks": ALL_WARDROBE_TRACKS,
  "casual-dress-socks": ALL_WARDROBE_TRACKS,
  "crew-socks": ALL_WARDROBE_TRACKS,
  "no-show-socks": ALL_WARDROBE_TRACKS,
  "boot-socks": ALL_WARDROBE_TRACKS,
};

export const SOCK_GARMENT_TYPES = [
  "dress-socks",
  "casual-dress-socks",
  "crew-socks",
  "no-show-socks",
  "boot-socks",
] as const;

export type SockGarmentType = (typeof SOCK_GARMENT_TYPES)[number];

export const MATERIAL_FINISHES = [
  "smooth-leather",
  "suede",
  "textile",
  "metal",
] as const;

export type MaterialFinish = (typeof MATERIAL_FINISHES)[number];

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
  finish?: MaterialFinish | undefined;
  colorEdited?: boolean | undefined;
  /**
   * Issue #228 color provenance (tri-state with colorEdited): records the
   * pre-reduction swatch name a retail stand-in replaced (e.g. a "Cream"
   * dress-shirt recolored to the "White" stand-in). Seeded =
   * !colorEdited && !colorFallbackFrom; user-reduced stand-in = colorEdited &&
   * colorFallbackFrom; user custom = colorEdited && !colorFallbackFrom.
   * Only valid on non-sock items; validators reject junk and
   * whitespace-only values.
   */
  colorFallbackFrom?: string | undefined;
  /**
   * Sock quantity contract (issue #109): only sock garment types carry
   * quantities — one item represents a homogeneous group of pairs, with
   * status deriving Need/Owned from the counts (never "Upgrade") and
   * targetEdited marking a user-customized target that routine sync must
   * never retarget. notesEdited marks user-authored notes the same way
   * (a notes-edited zero-owned group is user content, never trimmed).
   * Non-sock items must leave all four fields undefined.
   */
  ownedCount?: number | undefined;
  targetCount?: number | undefined;
  targetEdited?: boolean | undefined;
  notesEdited?: boolean | undefined;
  updatedAt?: number | undefined;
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
  readonly swatchNames?: readonly string[] | undefined;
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
  readonly contrastCautions: readonly AvoidColorGuidance[];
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

export const PROFILE_SYNC_FIELDS = [
  "activePaletteId",
  "wardrobeTrack",
  "searchEngine",
  "colorAppetite",
  "paletteVibrancy",
  "paletteHarmony",
  "paletteGuideAnswers",
  "categorySizes",
  "sizingNotes",
  "legacySockNotes",
  "customRules",
  "starterRoutine",
] as const;

export type ProfileSyncField = (typeof PROFILE_SYNC_FIELDS)[number];

export type ProfileFieldTimestamps = Partial<Record<ProfileSyncField, number>>;

export interface ReferenceProfile {
  activePaletteId: PaletteId;
  wardrobeTrack?: WardrobeTrack | undefined;
  searchEngine?: SearchEngine | undefined;
  colorAppetite?: ColorAppetite | undefined;
  paletteVibrancy?: PaletteVibrancy | undefined;
  paletteHarmony?: PaletteHarmony | undefined;
  paletteGuideAnswers?: RecommenderAnswers | undefined;
  categorySizes?: CategorySizes | undefined;
  sizingNotes: string;
  /**
   * v7 free-text sock notes carried forward by migration; no UI surface,
   * but preserved in state and JSON export.
   */
  legacySockNotes?: string | undefined;
  /**
   * v7 leftover tolerated only on legacy/hand-built states (issue #109):
   * never written by v8 code, dropped by validation, and deleted by the
   * v7→v8 migration (see ADR 0003).
   */
  sockRules?: string | undefined;
  customRules: string;
  starterRoutine?: StarterRoutine | undefined;
  fieldUpdatedAt?: ProfileFieldTimestamps | undefined;
}

export const SCHEMA_VERSION = 13 as const;

export type DeletedItemTombstones = Record<string, number>;

export interface AppState {
  schemaVersion: typeof SCHEMA_VERSION;
  seeded: boolean;
  items: WardrobeItem[];
  profile: ReferenceProfile;
  deletedItems?: DeletedItemTombstones | undefined;
}
