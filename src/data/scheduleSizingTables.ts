import type {
  Category,
  GarmentType,
  TierCoverage,
  WardrobeTrack,
} from "../types/wardrobe";

/** Interchangeable functional garment pools allocated by the silhouette coach. */
export type FunctionalPoolId =
  | "knitwear"
  | "cold-casual-tops"
  | "lounge-bottoms"
  | "casual-fleece";

/** Functional schedule output separating fixed silhouette counts from interchangeable pool totals. */
export interface FunctionalScheduleDemand {
  readonly fixedCounts: Readonly<Record<GarmentType, number>>;
  readonly poolTotals: Readonly<Record<FunctionalPoolId, number>>;
}

export interface GarmentPool {
  readonly id: FunctionalPoolId;
  readonly types: readonly GarmentType[];
}

/** Nominal days covered per routine tier coverage option. */
export const COVERAGE_DAYS_BY_TIER = {
  never: 0,
  rarely: 1,
  "1-2-days": 2,
  "3-5-days": 5,
  "7-10-days": 9,
  "2-weeks": 14,
} as const satisfies Readonly<Record<TierCoverage, number>>;

/** Maps each interchangeable functional pool to its primary wardrobe category. */
export const POOL_CATEGORY_BY_ID = {
  knitwear: "Layers & Outerwear",
  "cold-casual-tops": "Base Tops",
  "lounge-bottoms": "Bottoms",
  "casual-fleece": "Layers & Outerwear",
} as const satisfies Readonly<Record<FunctionalPoolId, Category>>;

/** Interchangeable garment pools ordered from highest to lowest starter priority per wardrobe track. */
export const GARMENT_POOLS_BY_TRACK = {
  menswear: [
    { id: "knitwear", types: ["sweater", "quarter-zip", "cardigan"] },
    { id: "cold-casual-tops", types: ["long-sleeve-tee", "henley"] },
    { id: "casual-fleece", types: ["hoodie", "sweatshirt"] },
  ],
  womenswear: [
    { id: "knitwear", types: ["sweater", "cardigan"] },
    { id: "lounge-bottoms", types: ["leggings", "joggers"] },
    { id: "casual-fleece", types: ["hoodie", "sweatshirt"] },
  ],
  "gender-neutral": [
    { id: "knitwear", types: ["sweater", "cardigan"] },
    { id: "lounge-bottoms", types: ["joggers", "leggings"] },
    { id: "casual-fleece", types: ["hoodie", "sweatshirt"] },
  ],
} as const satisfies Readonly<Record<WardrobeTrack, readonly GarmentPool[]>>;

/**
 * Pure textile-care wears-per-wash divisors (`w`).
 *
 * Anchored to published guidance bands from:
 * - ACI: https://www.cleaninginstitute.org/cleaning-tips/clothes/laundry-basics
 * - Whirlpool: https://www.whirlpool.com/blog/washers-and-dryers/how-often-should-you-wash-your-clothes.html
 */
export const WEARS_PER_WASH = {
  /** ACI & Whirlpool: t-shirts and tank tops = 1 wear. */
  baseTop: 1.0,
  /** proxy: warm-weather knit worn next to skin (matches ACI/Whirlpool t-shirt = 1; bottom of Whirlpool shirts 1-2). */
  polo: 1.0,
  /** ACI: silks = 1 wear (silk/Tencel draped next to skin; Whirlpool shirts/blouses = 1-2). */
  blouse: 1.0,
  /** ACI: whites = 1 wear (formal poplin; ACI general dress shirts = a few, Whirlpool shirts = 1-2). */
  dressShirt: 1.0,
  /** Bottom of Whirlpool shirts & blouses 1-2 band; crisp poplin worn next to skin and covers formal days on gender-neutral. */
  buttonDown: 1.0,
  /** Lower end of Whirlpool shirts & blouses 1-2 band (ACI dress shirts = a few); mostly single-wear Oxford with occasional re-wear over a tee. */
  ocbd: 1.2,
  /** Parity with polo: linen-cotton slub worn solo, next to skin in peak heat (#92). */
  shortSleeveShirt: 1.0,
  /** proxy: worn buttoned or open over a tee (between Whirlpool solo shirt 1-2 and layered sweater up to 6 / ACI sweater 3-4). */
  flannel: 3.0,
  /** proxy/adjusted: low-sweat sedentary indoor loungewear over underwear in opaque compression knit (diverges from ACI 1.0 for sweaty activewear). */
  leggings: 1.5,
  /** proxy: bottom of Whirlpool sweatpants/sleepwear 2-3 band for warm-season cotton/terry wear. */
  loungeShorts: 2.0,
  /** Whirlpool sweatpants = 2-3 midpoint (non-exercise lounging; ACI pajamas = 3-4) for 12-15h full-day WFH wear. */
  joggers: 2.5,
  /** proxy: Whirlpool dress pants/slacks = 2-3 midpoint (cotton twill). */
  chinos: 2.5,
  /** proxy: Whirlpool dress pants/slacks = 2-3 midpoint (cotton twill/linen). */
  shorts: 2.5,
  /** Between Whirlpool slacks (2-3) and ACI slacks ("a few", 3-4); shared across all three tracks. */
  trousers: 3.0,
  /** Midpoint between ACI jeans (3) and Whirlpool jeans (4-5); shared across all three tracks. */
  jeans: 4.0,
  /** proxy: heavy cotton terry worn over a tee (between Whirlpool sweatpants 2-3 and layered sweater up to 6). */
  hoodie: 4.5,
  /** Midpoint between ACI sweaters (3-4) and Whirlpool layered sweaters (up to 6 with undershirt). */
  sweater: 5.0,
} as const;

/** Explicit per-garment rotation shares (`s`) separated from pure textile-care wash rates. */
export const ROTATION_SHARES = {
  shared: {
    hoodieEveryday: 0.5,
  },
  menswear: {
    jeansSmart: 0.5,
    chinosEveryday: 0.4,
    chinosSmart: 0.6,
    chinosBiz: 0.6,
    trousersBiz: 0.6,
    coldCasualTopCold: 0.35,
    coldCasualTopDefault: 0.3,
    knitEveryday: 0.4,
    crewneckTeeCold: 0.55,
    crewneckTeeFourSeason: 0.75,
    crewneckTeeWarm: 0.85,
    flannel: 0.67,
    shortSleeveShirt: 0.33,
    ocbdCold: 0.8,
    ocbdDefault: 0.55,
    poloWarm: 0.4,
    poloDefault: 0.3,
  },
  womenswear: {
    jeansSmart: 0.5,
    loungePoolWarm: 0.5,
    loungePoolLeggings: 0.5,
    loungePoolJoggers: 0.5,
    loungeShortsWarm: 0.5,
    loungeShortsFourSeason: 0.4,
    trousersBiz: 0.6,
    crewneckTeeCold: 0.4,
    crewneckTeeDefault: 0.5,
    longSleeveTeeWarm: 0.25,
    longSleeveTeeCold: 0.35,
    tankTopWarm: 0.35,
    tankTopFourSeason: 0.25,
    buttonDown: 0.35,
    blouseWarm: 0.5,
    blouseCold: 0.25,
  },
  genderNeutral: {
    jeansSmart: 0.5,
    trousersEveryday: 0.4,
    loungePoolLeggings: 0.5,
    loungePoolJoggers: 0.5,
    knitEveryday: 0.4,
    loungeShortsWarm: 1.0,
    loungeShortsFourSeason: 0.5,
    crewneckTeeCold: 0.55,
    crewneckTeeDefault: 0.7,
    longSleeveTeeWarm: 0.35,
    longSleeveTeeCold: 0.45,
    tankTopWarm: 0.4,
    tankTopFourSeason: 0.3,
    buttonDownWarm: 0.65,
    buttonDownCold: 0.75,
  },
} as const;

/** Maximum joggers seeded in the menswear starter capsule. */
export const MAX_MENSWEAR_JOGGERS = 6;

/** Maximum lounge shorts seeded across warm-capable tracks. */
export const MAX_LOUNGE_SHORTS = 7;

/** Maximum combined pieces seeded in the interchangeable lounge-bottoms pool. */
export const MAX_LOUNGE_BOTTOM_POOL = 8;

/** Nominal formal days covered per tie in the formal rotation. */
export const TIE_DAYS_PER_ROTATION = 3;

/** Combined lounge and everyday days threshold for seeding a second pair of sneakers. */
export const SNEAKER_ROTATION_THRESHOLD_DAYS = 5;
