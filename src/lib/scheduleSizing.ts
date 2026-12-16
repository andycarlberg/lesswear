import {
  COVERAGE_DAYS_BY_TIER,
  type FunctionalPoolId,
  type FunctionalScheduleDemand,
  selectCoachSilhouettes,
} from "@/data/garmentCoaching";
import {
  type Category,
  type Climate,
  DEFAULT_WARDROBE_TRACK,
  DRESS_TIERS,
  type DressTier,
  GARMENT_CATEGORY_BY_TYPE,
  GARMENT_TYPES,
  type GarmentType,
  type StarterRoutine,
  type TierCoverage,
  type WardrobeTrack,
} from "@/types/wardrobe";

export type { FunctionalPoolId, FunctionalScheduleDemand };

export interface RoutineOption<T extends string> {
  readonly value: T;
  readonly label: string;
  readonly hint: string;
}

export interface DressTierOption {
  readonly value: DressTier;
  readonly label: string;
  readonly hint: string;
}

export interface GarmentPool {
  readonly id: FunctionalPoolId;
  readonly types: readonly GarmentType[];
}

const KNITWEAR_POOL_TYPES = ["sweater", "quarter-zip", "cardigan"] as const;
const COLD_CASUAL_TOP_POOL_TYPES = ["long-sleeve-tee", "henley"] as const;
const TRACK_KNITWEAR_POOL_TYPES = ["sweater", "cardigan"] as const;
const WOMENSWEAR_LOUNGE_BOTTOM_POOL_TYPES = ["leggings", "joggers"] as const;
const GENDER_NEUTRAL_LOUNGE_BOTTOM_POOL_TYPES = [
  "joggers",
  "leggings",
] as const;

/** Interchangeable garment pools ordered from highest to lowest starter priority. */
export const GARMENT_POOLS: readonly GarmentPool[] = [
  { id: "knitwear", types: KNITWEAR_POOL_TYPES },
  { id: "cold-casual-tops", types: COLD_CASUAL_TOP_POOL_TYPES },
];

const WOMENSWEAR_GARMENT_POOLS: readonly GarmentPool[] = [
  { id: "knitwear", types: TRACK_KNITWEAR_POOL_TYPES },
  { id: "lounge-bottoms", types: WOMENSWEAR_LOUNGE_BOTTOM_POOL_TYPES },
];

const GENDER_NEUTRAL_GARMENT_POOLS: readonly GarmentPool[] = [
  { id: "knitwear", types: TRACK_KNITWEAR_POOL_TYPES },
  { id: "lounge-bottoms", types: GENDER_NEUTRAL_LOUNGE_BOTTOM_POOL_TYPES },
];

/** Returns interchangeable garment pools for the selected wardrobe track. */
export function getGarmentPools(
  track: WardrobeTrack = DEFAULT_WARDROBE_TRACK,
): readonly GarmentPool[] {
  switch (track) {
    case "womenswear":
      return WOMENSWEAR_GARMENT_POOLS;
    case "gender-neutral":
      return GENDER_NEUTRAL_GARMENT_POOLS;
    case "menswear":
      return GARMENT_POOLS;
  }
}

export const DEFAULT_STARTER_ROUTINE: StarterRoutine = {
  coverage: {
    lounge: "1-2-days",
    everyday: "3-5-days",
    "smart-casual": "1-2-days",
    "business-casual": "rarely",
    formal: "never",
  },
  climate: "four-season",
};

export const DRESS_TIER_OPTIONS: readonly DressTierOption[] = [
  {
    value: "lounge",
    label: "Lounge",
    hint: "WFH & relaxing — lounge shorts, joggers, tees, hoodies",
  },
  {
    value: "everyday",
    label: "Everyday",
    hint: "Errands & casual outings — jeans, chinos, fitted tees, sneakers",
  },
  {
    value: "smart-casual",
    label: "Smart Casual",
    hint: "Date nights & dinners — button-downs, knitwear, blazer; jeans OK",
  },
  {
    value: "business-casual",
    label: "Business Casual",
    hint: "Office & meetings — collared shirts, chinos, trousers, dress shoes",
  },
  {
    value: "formal",
    label: "Formal",
    hint: "Weddings, interviews & events — suit, dress shirt, oxfords, tie",
  },
];

const WOMENSWEAR_DRESS_TIER_OPTIONS: readonly DressTierOption[] = [
  {
    value: "lounge",
    label: "Lounge",
    hint: "WFH & relaxing — leggings, joggers, lounge shorts, tees, hoodies",
  },
  {
    value: "everyday",
    label: "Everyday",
    hint: "Errands & casual outings — jeans, tees, knit tops, day dresses, sneakers",
  },
  {
    value: "smart-casual",
    label: "Smart Casual",
    hint: "Date nights & dinners — blouses, midi skirts, knitwear, loafers, trench",
  },
  {
    value: "business-casual",
    label: "Business Casual",
    hint: "Office & meetings — trousers, blouses, work dresses, blazers, flats",
  },
  {
    value: "formal",
    label: "Formal",
    hint: "Weddings, galas & events — formal dresses, heels, clutch; suit for 5d+",
  },
];

const GENDER_NEUTRAL_DRESS_TIER_OPTIONS: readonly DressTierOption[] = [
  {
    value: "lounge",
    label: "Lounge",
    hint: "WFH & relaxing — joggers, leggings, lounge shorts, tees, hoodies",
  },
  {
    value: "everyday",
    label: "Everyday",
    hint: "Errands & casual outings — jeans, tees, tank tops, knit tops, sneakers",
  },
  {
    value: "smart-casual",
    label: "Smart Casual",
    hint: "Date nights & dinners — button-downs, knitwear, trousers, loafers, trench",
  },
  {
    value: "business-casual",
    label: "Business Casual",
    hint: "Office & meetings — button-downs, trousers, blazers, loafers",
  },
  {
    value: "formal",
    label: "Formal",
    hint: "Weddings, interviews & events — suit, button-down, loafers, scarf",
  },
];

/** Returns dress-tier options with track-appropriate garment examples. */
export function getDressTierOptions(
  track: WardrobeTrack = DEFAULT_WARDROBE_TRACK,
): readonly DressTierOption[] {
  switch (track) {
    case "womenswear":
      return WOMENSWEAR_DRESS_TIER_OPTIONS;
    case "gender-neutral":
      return GENDER_NEUTRAL_DRESS_TIER_OPTIONS;
    case "menswear":
      return DRESS_TIER_OPTIONS;
  }
}

export const TIER_COVERAGE_OPTIONS: readonly RoutineOption<TierCoverage>[] = [
  { value: "never", label: "Never", hint: "0 days" },
  { value: "rarely", label: "Rarely", hint: "Occasional" },
  { value: "1-2-days", label: "1–2 days", hint: "1–2 days" },
  { value: "3-5-days", label: "3–5 days", hint: "3–5 days" },
  { value: "7-10-days", label: "7–10 days", hint: "7–10 days" },
  { value: "2-weeks", label: "2 weeks", hint: "Up to 14 days" },
];

export const CLIMATE_OPTIONS: readonly RoutineOption<Climate>[] = [
  {
    value: "four-season",
    label: "Four-Season",
    hint: "Warm summers, cool transitions, cold winters",
  },
  {
    value: "mostly-warm",
    label: "Mostly Warm",
    hint: "Breathable layers, skips heavy winter gear",
  },
  {
    value: "mostly-cold",
    label: "Mostly Cold",
    hint: "More long sleeves, skips shorts and summer gear",
  },
];

/**
 * Pure textile-care wears-per-wash divisors (`w`).
 *
 * Anchored to published guidance bands from:
 * - ACI: https://www.cleaninginstitute.org/cleaning-tips/clothes/laundry-basics
 * - Whirlpool: https://www.whirlpool.com/blog/washers-and-dryers/how-often-should-you-wash-your-clothes.html
 */
const WEARS_PER_WASH = {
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
  /** Whirlpool shirts & blouses 1-2 midpoint (linen-cotton slub worn solo). */
  shortSleeveShirt: 1.5,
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

const MAX_MENSWEAR_JOGGERS = 6;
const MAX_LOUNGE_SHORTS = 7;
const MAX_LOUNGE_BOTTOM_POOL = 8;
const TIE_DAYS_PER_ROTATION = 3;

/** Explicit per-garment rotation shares (`s`) separated from pure textile-care wash rates. */
const ROTATION_SHARES = {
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

const SNEAKER_ROTATION_THRESHOLD_DAYS = 5;

function isActive(coverage: TierCoverage): boolean {
  return coverage !== "never";
}

function isRegular(coverage: TierCoverage): boolean {
  return coverage !== "never" && coverage !== "rarely";
}

function blendPool(primaryDays: number, secondaryDays: number): number {
  const high = Math.max(primaryDays, secondaryDays);
  const low = Math.min(primaryDays, secondaryDays);
  return Math.min(14, high + Math.floor(low * 0.4));
}

function createZeroCounts(): Record<GarmentType, number> {
  return {
    jeans: 0,
    chinos: 0,
    trousers: 0,
    shorts: 0,
    "lounge-shorts": 0,
    joggers: 0,
    leggings: 0,
    "midi-skirt": 0,
    "day-dress": 0,
    "work-dress": 0,
    "formal-dress": 0,
    sneakers: 0,
    boots: 0,
    loafers: 0,
    "dress-shoes": 0,
    oxfords: 0,
    flats: 0,
    sandals: 0,
    heels: 0,
    "crewneck-tee": 0,
    "long-sleeve-tee": 0,
    "tank-top": 0,
    "knit-top": 0,
    henley: 0,
    ocbd: 0,
    "button-down": 0,
    blouse: 0,
    flannel: 0,
    "short-sleeve-shirt": 0,
    polo: 0,
    "dress-shirt": 0,
    turtleneck: 0,
    hoodie: 0,
    sweater: 0,
    "quarter-zip": 0,
    cardigan: 0,
    overshirt: 0,
    blazer: 0,
    suit: 0,
    jacket: 0,
    coat: 0,
    "trench-coat": 0,
    belt: 0,
    watch: 0,
    sunglasses: 0,
    bag: 0,
    tote: 0,
    crossbody: 0,
    sling: 0,
    clutch: 0,
    scarf: 0,
    tie: 0,
    "pocket-square": 0,
  };
}

/** Returns true if at least one dress tier is active (not "never"). */
export function hasActiveRoutineTier(routine: StarterRoutine): boolean {
  return DRESS_TIERS.some((tier) => isActive(routine.coverage[tier]));
}

/** Returns true when two starter routines have identical coverage and climate. */
export function areRoutinesEqual(
  a: StarterRoutine,
  b: StarterRoutine,
): boolean {
  return (
    a.climate === b.climate &&
    DRESS_TIERS.every((tier) => a.coverage[tier] === b.coverage[tier])
  );
}

function computeHoodieCount(
  lounge: TierCoverage,
  everyday: TierCoverage,
  l: number,
  e: number,
  cold: boolean,
): number {
  if (!cold) {
    return isRegular(lounge) ? 1 : 0;
  }
  if (!isActive(lounge) && !isRegular(everyday)) {
    return 0;
  }
  return Math.min(
    3,
    Math.max(
      1,
      Math.ceil(
        blendPool(l, Math.floor(e * ROTATION_SHARES.shared.hoodieEveryday)) /
          WEARS_PER_WASH.hoodie,
      ),
    ),
  );
}

function computeBeltCount(routine: StarterRoutine): number {
  const {
    everyday,
    "smart-casual": smart,
    "business-casual": biz,
    formal,
  } = routine.coverage;
  return isActive(everyday) ||
    isActive(smart) ||
    isActive(biz) ||
    isActive(formal)
    ? 1
    : 0;
}

function computeMenswearDemand(
  routine: StarterRoutine,
): FunctionalScheduleDemand {
  const lounge = routine.coverage.lounge;
  const everyday = routine.coverage.everyday;
  const smart = routine.coverage["smart-casual"];
  const biz = routine.coverage["business-casual"];
  const formal = routine.coverage.formal;

  const l = COVERAGE_DAYS_BY_TIER[lounge];
  const e = COVERAGE_DAYS_BY_TIER[everyday];
  const s = COVERAGE_DAYS_BY_TIER[smart];
  const b = COVERAGE_DAYS_BY_TIER[biz];
  const f = COVERAGE_DAYS_BY_TIER[formal];

  const warm = routine.climate !== "mostly-cold";
  const cold = routine.climate !== "mostly-warm";

  const casualTopDays = blendPool(l, e);
  const collaredDays = blendPool(s, b);
  const jeansDays = blendPool(
    e,
    Math.ceil(s * ROTATION_SHARES.menswear.jeansSmart),
  );
  const chinosDays = blendPool(
    blendPool(
      Math.ceil(e * ROTATION_SHARES.menswear.chinosEveryday),
      Math.ceil(s * ROTATION_SHARES.menswear.chinosSmart),
    ),
    Math.ceil(b * ROTATION_SHARES.menswear.chinosBiz),
  );

  const coldCasualTopTotal =
    cold && casualTopDays > 0
      ? Math.max(
          1,
          Math.round(
            (casualTopDays *
              (routine.climate === "mostly-cold"
                ? ROTATION_SHARES.menswear.coldCasualTopCold
                : ROTATION_SHARES.menswear.coldCasualTopDefault)) /
              WEARS_PER_WASH.baseTop,
          ),
        )
      : 0;

  // collaredDays acts as an additive outer-layer share for cold knitwear.
  const knitTotal = cold
    ? isActive(everyday) || isActive(smart) || isActive(biz)
      ? Math.min(
          4,
          Math.max(
            e >= 5 || isRegular(smart) || isRegular(biz) ? 2 : 1,
            Math.ceil(
              blendPool(
                Math.floor(e * ROTATION_SHARES.menswear.knitEveryday),
                collaredDays,
              ) / WEARS_PER_WASH.sweater,
            ),
          ),
        )
      : 0
    : isRegular(smart) || isRegular(biz)
      ? 1
      : 0;

  // Low-frequency dress-footwear consolidation (issue #71): below regular
  // business-casual/formal coverage, derbies and oxfords collapse into a
  // single dress-leather pair. Derbies lead when they already earn office
  // (any business-casual trigger) or heavy smart-casual wear (s >= 5);
  // oxfords lead when rare formal is the only dress trigger. Either tier
  // going regular (1-2-days+) falls through to the independent seeding
  // below and restores both pairs. The zero-trigger guard matters: light
  // smart-casual alone (biz never + formal never) must stay 0/0.
  const inLowDressBand = !isRegular(biz) && !isRegular(formal);
  const dressFootwearTriggered = isActive(biz) || isActive(formal) || s >= 5;
  const derbyLeadsLowDress = inLowDressBand && (isActive(biz) || s >= 5);

  return {
    fixedCounts: {
      ...createZeroCounts(),
      // Bottoms
      "lounge-shorts":
        warm && isActive(lounge)
          ? Math.min(
              MAX_LOUNGE_SHORTS,
              Math.ceil(l / WEARS_PER_WASH.loungeShorts),
            )
          : 0,
      joggers:
        cold && isActive(lounge)
          ? Math.min(
              MAX_MENSWEAR_JOGGERS,
              Math.ceil(l / WEARS_PER_WASH.joggers),
            )
          : 0,
      jeans:
        isActive(everyday) || isActive(smart)
          ? Math.min(
              3,
              Math.max(1, Math.ceil(jeansDays / WEARS_PER_WASH.jeans)),
            )
          : 0,
      chinos:
        isRegular(everyday) || isActive(smart) || isActive(biz)
          ? Math.min(
              5,
              Math.max(1, Math.ceil(chinosDays / WEARS_PER_WASH.chinos)),
            )
          : 0,
      trousers: isActive(biz)
        ? b >= 5
          ? Math.min(
              4,
              Math.max(
                2,
                Math.ceil(
                  (b * ROTATION_SHARES.menswear.trousersBiz) /
                    WEARS_PER_WASH.trousers,
                ),
              ),
            )
          : 1
        : s >= 5
          ? 1
          : 0,
      // Inherits jeansDays as a warm-season substitute for jeans rather than applying a second share.
      shorts:
        warm && (isActive(everyday) || isRegular(smart))
          ? Math.min(
              6,
              Math.max(1, Math.ceil(jeansDays / WEARS_PER_WASH.shorts)),
            )
          : 0,

      // Shoes
      sneakers:
        isActive(lounge) || isActive(everyday) || isActive(smart)
          ? l + e >= SNEAKER_ROTATION_THRESHOLD_DAYS
            ? 2
            : 1
          : 0,
      boots:
        cold && (isActive(everyday) || isActive(smart) || isActive(biz))
          ? 1
          : 0,
      loafers: warm && (isRegular(smart) || isActive(biz)) ? 1 : 0,
      "dress-shoes":
        inLowDressBand && dressFootwearTriggered
          ? derbyLeadsLowDress
            ? 1
            : 0
          : isActive(biz)
            ? b >= 5
              ? 2
              : 1
            : s >= 5
              ? 1
              : 0,
      oxfords:
        inLowDressBand && dressFootwearTriggered
          ? derbyLeadsLowDress
            ? 0
            : 1
          : isActive(formal)
            ? f >= 5
              ? 2
              : 1
            : 0,

      // Base Tops (uncapped so 2-week stretches cover full laundry/trip windows)
      "crewneck-tee":
        casualTopDays === 0
          ? 0
          : Math.max(
              1,
              Math.round(
                (casualTopDays *
                  (routine.climate === "mostly-cold"
                    ? ROTATION_SHARES.menswear.crewneckTeeCold
                    : routine.climate === "four-season"
                      ? ROTATION_SHARES.menswear.crewneckTeeFourSeason
                      : ROTATION_SHARES.menswear.crewneckTeeWarm)) /
                  WEARS_PER_WASH.baseTop,
              ),
            ),
      flannel:
        cold && (isRegular(everyday) || isRegular(smart))
          ? Math.min(
              2,
              Math.max(
                1,
                Math.ceil(
                  (blendPool(e, s) * ROTATION_SHARES.menswear.flannel) /
                    WEARS_PER_WASH.flannel,
                ),
              ),
            )
          : 0,
      "short-sleeve-shirt":
        warm && (isRegular(everyday) || isRegular(smart))
          ? Math.min(
              3,
              Math.max(
                1,
                Math.ceil(
                  (blendPool(e, s) *
                    ROTATION_SHARES.menswear.shortSleeveShirt) /
                    WEARS_PER_WASH.shortSleeveShirt,
                ),
              ),
            )
          : 0,
      ocbd:
        collaredDays === 0
          ? 0
          : Math.max(
              1,
              Math.ceil(
                (collaredDays *
                  (routine.climate === "mostly-cold"
                    ? ROTATION_SHARES.menswear.ocbdCold
                    : ROTATION_SHARES.menswear.ocbdDefault)) /
                  WEARS_PER_WASH.ocbd,
              ),
            ),
      polo:
        warm && (isRegular(smart) || isRegular(biz))
          ? Math.max(
              1,
              Math.ceil(
                (collaredDays *
                  (routine.climate === "mostly-warm"
                    ? ROTATION_SHARES.menswear.poloWarm
                    : ROTATION_SHARES.menswear.poloDefault)) /
                  WEARS_PER_WASH.polo,
              ),
            )
          : 0,
      "dress-shirt": isActive(formal)
        ? Math.max(1, Math.ceil(f / WEARS_PER_WASH.dressShirt))
        : 0,

      // Layers & Outerwear
      hoodie: computeHoodieCount(lounge, everyday, l, e, cold),
      overshirt:
        cold && (isActive(everyday) || isRegular(smart)) ? (e >= 9 ? 2 : 1) : 0,
      blazer: isActive(smart) || isActive(biz) ? (b >= 5 ? 2 : 1) : 0,
      suit: isActive(formal) ? (f >= 9 ? 3 : f >= 5 ? 2 : 1) : 0,
      jacket:
        isActive(lounge) ||
        isActive(everyday) ||
        isActive(smart) ||
        isActive(biz)
          ? 1
          : 0,
      coat: cold ? 1 : 0,

      // Accessories
      belt: computeBeltCount(routine),
      watch:
        f >= 5 &&
        (isActive(lounge) ||
          isActive(everyday) ||
          isActive(smart) ||
          isActive(biz))
          ? 2
          : 1,
      sunglasses: 1,
      bag: 0,
      tie: isActive(formal)
        ? f >= 5
          ? Math.min(4, Math.ceil(f / TIE_DAYS_PER_ROTATION))
          : 1
        : 0,
      "pocket-square": isActive(formal) ? (f >= 5 ? 2 : 1) : 0,
    },
    poolTotals: {
      knitwear: knitTotal,
      "cold-casual-tops": coldCasualTopTotal,
      "lounge-bottoms": 0,
    },
  };
}

function computeWomenswearDemand(
  routine: StarterRoutine,
): FunctionalScheduleDemand {
  const lounge = routine.coverage.lounge;
  const everyday = routine.coverage.everyday;
  const smart = routine.coverage["smart-casual"];
  const biz = routine.coverage["business-casual"];
  const formal = routine.coverage.formal;

  const l = COVERAGE_DAYS_BY_TIER[lounge];
  const e = COVERAGE_DAYS_BY_TIER[everyday];
  const s = COVERAGE_DAYS_BY_TIER[smart];
  const b = COVERAGE_DAYS_BY_TIER[biz];
  const f = COVERAGE_DAYS_BY_TIER[formal];

  const warm = routine.climate !== "mostly-cold";
  const cold = routine.climate !== "mostly-warm";

  const dayDress =
    warm && isActive(everyday)
      ? e >= 9
        ? !cold
          ? 3
          : 2
        : e >= 5
          ? !cold
            ? 2
            : 1
          : 1
      : 0;
  const workDress =
    isRegular(smart) || isActive(biz) ? (b >= 9 ? 3 : b >= 5 ? 2 : 1) : 0;
  const formalDress = isActive(formal) ? (f >= 9 ? 3 : f >= 5 ? 2 : 1) : 0;

  // Apply dress displacement before pooling so counts stay monotonic across tier changes.
  // dayDress is Warm-only, so do not subtract it from Year-Round jeans when cold is true.
  const effEveryday = isActive(everyday) ? Math.max(1, e - dayDress) : 0;
  const effectiveCasualDays = blendPool(l, effEveryday);
  const jeansDays = blendPool(
    cold ? e : effEveryday,
    Math.ceil(s * ROTATION_SHARES.womenswear.jeansSmart),
  );

  const effSmartWork = isActive(smart) ? Math.max(1, s - (s >= 2 ? 1 : 0)) : 0;
  const effBizWork = isActive(biz)
    ? Math.max(1, b - (b >= 9 ? 3 : b >= 5 ? 2 : 1))
    : 0;
  const workTopDays = blendPool(effSmartWork, effBizWork);

  const loungeBottomTotal = !isActive(lounge)
    ? 0
    : !cold
      ? Math.min(
          MAX_LOUNGE_BOTTOM_POOL,
          Math.max(
            1,
            Math.ceil(
              (l * ROTATION_SHARES.womenswear.loungePoolWarm) /
                WEARS_PER_WASH.leggings,
            ),
          ),
        )
      : Math.min(
          MAX_LOUNGE_BOTTOM_POOL,
          Math.ceil(
            (l * ROTATION_SHARES.womenswear.loungePoolLeggings) /
              WEARS_PER_WASH.leggings +
              (l * ROTATION_SHARES.womenswear.loungePoolJoggers) /
                WEARS_PER_WASH.joggers,
          ),
        );

  const knitTotal = !cold
    ? isActive(smart) || isActive(biz)
      ? 1
      : 0
    : isActive(everyday) || isActive(smart) || isActive(biz)
      ? Math.min(4, Math.max(2, b >= 5 || blendPool(s, b) >= 7 ? 3 : 2))
      : 0;

  const trenchCoat = s >= 5 || b >= 5 ? 1 : 0;

  return {
    fixedCounts: {
      ...createZeroCounts(),
      // Bottoms
      "lounge-shorts":
        warm && isActive(lounge)
          ? Math.min(
              MAX_LOUNGE_SHORTS,
              Math.max(
                1,
                Math.ceil(
                  (l *
                    (!cold
                      ? ROTATION_SHARES.womenswear.loungeShortsWarm
                      : ROTATION_SHARES.womenswear.loungeShortsFourSeason)) /
                    WEARS_PER_WASH.loungeShorts,
                ),
              ),
            )
          : 0,
      jeans:
        isActive(everyday) || isActive(smart)
          ? Math.min(
              3,
              Math.max(1, Math.ceil(jeansDays / WEARS_PER_WASH.jeans)),
            )
          : 0,
      trousers: isActive(biz)
        ? b >= 5
          ? Math.min(
              4,
              Math.max(
                2,
                Math.ceil(
                  (b * ROTATION_SHARES.womenswear.trousersBiz) /
                    WEARS_PER_WASH.trousers,
                ),
              ),
            )
          : 1
        : s >= 5
          ? 1
          : 0,
      // Inherits effEveryday as a warm-season substitute for jeans rather than applying a second share.
      shorts:
        warm && (isActive(everyday) || isRegular(smart))
          ? Math.min(
              5,
              Math.max(1, Math.ceil(effEveryday / WEARS_PER_WASH.shorts)),
            )
          : 0,
      "midi-skirt": isRegular(smart) || isActive(biz) ? (b >= 5 ? 2 : 1) : 0,

      // Dresses & One-Pieces
      "day-dress": dayDress,
      "work-dress": workDress,
      "formal-dress": formalDress,

      // Shoes
      sneakers:
        isActive(lounge) || isActive(everyday) || isActive(smart)
          ? e >= 9
            ? 2
            : 1
          : 0,
      flats:
        isActive(everyday) || isActive(smart) || isActive(biz)
          ? b >= 9
            ? 2
            : 1
          : 0,
      sandals: warm && (isActive(everyday) || isActive(smart)) ? 1 : 0,
      loafers: isRegular(smart) || isActive(biz) ? 1 : 0,
      boots:
        cold && (isActive(everyday) || isActive(smart) || isActive(biz))
          ? 1
          : 0,
      heels: isActive(formal) || b >= 5 ? (f >= 5 ? 2 : 1) : 0,

      // Base Tops
      "crewneck-tee":
        effectiveCasualDays === 0
          ? 0
          : Math.max(
              1,
              Math.round(
                (effectiveCasualDays *
                  (!warm
                    ? ROTATION_SHARES.womenswear.crewneckTeeCold
                    : ROTATION_SHARES.womenswear.crewneckTeeDefault)) /
                  WEARS_PER_WASH.baseTop,
              ),
            ),
      "long-sleeve-tee":
        cold && effectiveCasualDays > 0
          ? Math.max(
              1,
              Math.ceil(
                (effectiveCasualDays *
                  (warm
                    ? ROTATION_SHARES.womenswear.longSleeveTeeWarm
                    : ROTATION_SHARES.womenswear.longSleeveTeeCold)) /
                  WEARS_PER_WASH.baseTop,
              ),
            )
          : 0,
      "tank-top":
        warm && effectiveCasualDays > 0
          ? Math.max(
              1,
              Math.round(
                (effectiveCasualDays *
                  (!cold
                    ? ROTATION_SHARES.womenswear.tankTopWarm
                    : ROTATION_SHARES.womenswear.tankTopFourSeason)) /
                  WEARS_PER_WASH.baseTop,
              ),
            )
          : 0,
      "knit-top":
        isActive(everyday) || isActive(smart) || isActive(biz)
          ? s >= 5 || b >= 5
            ? 2
            : 1
          : 0,
      "button-down":
        isActive(smart) || isActive(biz) || f >= 5
          ? Math.max(
              1,
              Math.ceil(
                (workTopDays * ROTATION_SHARES.womenswear.buttonDown) /
                  WEARS_PER_WASH.buttonDown +
                  (f >= 5 ? 1 : 0),
              ),
            )
          : 0,
      blouse:
        isRegular(smart) || isActive(biz)
          ? Math.max(
              1,
              Math.ceil(
                (workTopDays *
                  (warm
                    ? ROTATION_SHARES.womenswear.blouseWarm
                    : ROTATION_SHARES.womenswear.blouseCold)) /
                  WEARS_PER_WASH.blouse,
              ),
            )
          : 0,
      turtleneck:
        cold && (isActive(everyday) || isActive(smart) || isActive(biz))
          ? !warm && (s >= 5 || b >= 5)
            ? 2
            : 1
          : 0,

      // Layers & Outerwear
      hoodie: computeHoodieCount(lounge, everyday, l, e, cold),
      blazer: isRegular(smart) || isActive(biz) ? (b >= 5 ? 2 : 1) : 0,
      suit: f >= 5 ? (f >= 9 ? 2 : 1) : 0,
      jacket: l >= 5 || e >= 5 ? 1 : 0,
      coat: cold ? 1 : 0,
      "trench-coat": trenchCoat,

      // Accessories
      tote: isRegular(smart) || isActive(biz) ? 1 : 0,
      crossbody: isActive(everyday) || isActive(smart) ? 1 : 0,
      belt: computeBeltCount(routine),
      scarf:
        cold &&
        (isActive(everyday) ||
          isActive(smart) ||
          isActive(biz) ||
          isActive(formal))
          ? 1
          : 0,
      sunglasses: 1,
      watch:
        f >= 5 &&
        (isActive(lounge) ||
          isActive(everyday) ||
          isActive(smart) ||
          isActive(biz))
          ? 2
          : 1,
      clutch: isActive(formal) ? 1 : 0,
    },
    poolTotals: {
      knitwear: knitTotal,
      "cold-casual-tops": 0,
      "lounge-bottoms": loungeBottomTotal,
    },
  };
}

function computeGenderNeutralDemand(
  routine: StarterRoutine,
): FunctionalScheduleDemand {
  const lounge = routine.coverage.lounge;
  const everyday = routine.coverage.everyday;
  const smart = routine.coverage["smart-casual"];
  const biz = routine.coverage["business-casual"];
  const formal = routine.coverage.formal;

  const l = COVERAGE_DAYS_BY_TIER[lounge];
  const e = COVERAGE_DAYS_BY_TIER[everyday];
  const s = COVERAGE_DAYS_BY_TIER[smart];
  const b = COVERAGE_DAYS_BY_TIER[biz];
  const f = COVERAGE_DAYS_BY_TIER[formal];

  const warm = routine.climate !== "mostly-cold";
  const cold = routine.climate !== "mostly-warm";

  const casualTopDays = blendPool(l, e);
  const collaredDays = blendPool(s, b);
  const buttonDownDays = blendPool(collaredDays, f);
  const jeansDays = blendPool(
    e,
    Math.ceil(s * ROTATION_SHARES.genderNeutral.jeansSmart),
  );
  const trousersDays = blendPool(
    Math.ceil(e * ROTATION_SHARES.genderNeutral.trousersEveryday),
    collaredDays,
  );

  const loungeBottomTotal =
    !isActive(lounge) || !cold
      ? 0
      : Math.min(
          MAX_LOUNGE_BOTTOM_POOL,
          Math.ceil(
            (l * ROTATION_SHARES.genderNeutral.loungePoolLeggings) /
              WEARS_PER_WASH.leggings +
              (l * ROTATION_SHARES.genderNeutral.loungePoolJoggers) /
                WEARS_PER_WASH.joggers,
          ),
        );

  // collaredDays acts as an additive outer-layer share for cold knitwear.
  const knitTotal = cold
    ? isActive(everyday) || isActive(smart) || isActive(biz)
      ? Math.min(
          4,
          Math.max(
            e >= 5 || isRegular(smart) || isRegular(biz) ? 2 : 1,
            Math.ceil(
              blendPool(
                Math.floor(e * ROTATION_SHARES.genderNeutral.knitEveryday),
                collaredDays,
              ) / WEARS_PER_WASH.sweater,
            ),
          ),
        )
      : 0
    : isRegular(smart) || isRegular(biz)
      ? 1
      : 0;
  const trenchCoat = s >= 5 || b >= 5 ? 1 : 0;

  return {
    fixedCounts: {
      ...createZeroCounts(),
      // Bottoms (pants-only)
      "lounge-shorts":
        warm && isActive(lounge)
          ? Math.min(
              MAX_LOUNGE_SHORTS,
              Math.max(
                1,
                Math.ceil(
                  (l *
                    (!cold
                      ? ROTATION_SHARES.genderNeutral.loungeShortsWarm
                      : ROTATION_SHARES.genderNeutral.loungeShortsFourSeason)) /
                    WEARS_PER_WASH.loungeShorts,
                ),
              ),
            )
          : 0,
      jeans:
        isActive(everyday) || isActive(smart)
          ? Math.min(
              3,
              Math.max(1, Math.ceil(jeansDays / WEARS_PER_WASH.jeans)),
            )
          : 0,
      trousers:
        isRegular(everyday) || isActive(smart) || isActive(biz)
          ? Math.min(
              5,
              Math.max(1, Math.ceil(trousersDays / WEARS_PER_WASH.trousers)),
            )
          : 0,
      // Inherits jeansDays as a warm-season substitute for jeans rather than applying a second share.
      shorts:
        warm && (isActive(everyday) || isRegular(smart))
          ? Math.min(
              5,
              Math.max(1, Math.ceil(jeansDays / WEARS_PER_WASH.shorts)),
            )
          : 0,

      // Shoes
      sneakers:
        isActive(lounge) || isActive(everyday) || isActive(smart)
          ? l + e >= SNEAKER_ROTATION_THRESHOLD_DAYS
            ? 2
            : 1
          : 0,
      boots:
        cold && (isActive(everyday) || isActive(smart) || isActive(biz))
          ? 1
          : 0,
      sandals: warm && (isActive(everyday) || isActive(smart)) ? 1 : 0,
      loafers:
        isRegular(smart) || isActive(biz) || isActive(formal)
          ? f >= 5
            ? 2
            : 1
          : 0,

      // Base Tops
      "crewneck-tee":
        casualTopDays === 0
          ? 0
          : !warm
            ? Math.max(
                1,
                Math.round(
                  (casualTopDays *
                    ROTATION_SHARES.genderNeutral.crewneckTeeCold) /
                    WEARS_PER_WASH.baseTop,
                ),
              )
            : Math.max(
                1,
                Math.round(
                  (casualTopDays *
                    ROTATION_SHARES.genderNeutral.crewneckTeeDefault) /
                    WEARS_PER_WASH.baseTop,
                ),
              ),
      "long-sleeve-tee":
        cold && casualTopDays > 0
          ? Math.max(
              1,
              Math.round(
                (casualTopDays *
                  (warm
                    ? ROTATION_SHARES.genderNeutral.longSleeveTeeWarm
                    : ROTATION_SHARES.genderNeutral.longSleeveTeeCold)) /
                  WEARS_PER_WASH.baseTop,
              ),
            )
          : 0,
      "tank-top":
        warm && casualTopDays > 0
          ? Math.max(
              1,
              Math.round(
                (casualTopDays *
                  (!cold
                    ? ROTATION_SHARES.genderNeutral.tankTopWarm
                    : ROTATION_SHARES.genderNeutral.tankTopFourSeason)) /
                  WEARS_PER_WASH.baseTop,
              ),
            )
          : 0,
      "knit-top":
        isActive(everyday) || isActive(smart) || isActive(biz)
          ? e >= 5 || s >= 5 || b >= 5
            ? 2
            : 1
          : 0,
      "button-down":
        buttonDownDays === 0
          ? 0
          : Math.max(
              1,
              Math.ceil(
                (buttonDownDays *
                  (warm
                    ? ROTATION_SHARES.genderNeutral.buttonDownWarm
                    : ROTATION_SHARES.genderNeutral.buttonDownCold)) /
                  WEARS_PER_WASH.buttonDown,
              ),
            ),
      turtleneck:
        cold && (isActive(everyday) || isActive(smart) || isActive(biz))
          ? !warm && (s >= 5 || b >= 5)
            ? 2
            : 1
          : 0,

      // Layers & Outerwear
      hoodie: computeHoodieCount(lounge, everyday, l, e, cold),
      blazer: isActive(smart) || isActive(biz) ? (b >= 5 ? 2 : 1) : 0,
      suit: isActive(formal) ? (f >= 9 ? 3 : f >= 5 ? 2 : 1) : 0,
      jacket: l >= 5 || e >= 5 ? 1 : 0,
      coat: cold ? 1 : 0,
      "trench-coat": trenchCoat,

      // Accessories
      belt: computeBeltCount(routine),
      watch:
        f >= 5 &&
        (isActive(lounge) ||
          isActive(everyday) ||
          isActive(smart) ||
          isActive(biz))
          ? 2
          : 1,
      sunglasses: 1,
      tote: isRegular(biz) ? 1 : 0,
      sling: isActive(everyday) ? 1 : 0,
      scarf:
        (cold && (isActive(everyday) || isActive(smart) || isActive(biz))) ||
        isActive(formal)
          ? 1
          : 0,
    },
    poolTotals: {
      knitwear: knitTotal,
      "cold-casual-tops": 0,
      "lounge-bottoms": loungeBottomTotal,
    },
  };
}

/**
 * Computes functional wardrobe demand separated into fixed silhouette counts
 * and unresolved interchangeable pool totals.
 */
export function computeScheduleDemand(
  routine: StarterRoutine = DEFAULT_STARTER_ROUTINE,
  track: WardrobeTrack = DEFAULT_WARDROBE_TRACK,
): FunctionalScheduleDemand {
  if (!hasActiveRoutineTier(routine)) {
    return {
      fixedCounts: createZeroCounts(),
      poolTotals: {
        knitwear: 0,
        "cold-casual-tops": 0,
        "lounge-bottoms": 0,
      },
    };
  }

  switch (track) {
    case "womenswear":
      return computeWomenswearDemand(routine);
    case "gender-neutral":
      return computeGenderNeutralDemand(routine);
    case "menswear":
      return computeMenswearDemand(routine);
  }
}

/**
 * Computes deterministic starting garment counts from 5-tier coverage
 * ("days to cover") and climate using internal wear rates, crossover pooling,
 * and coach silhouette allocation.
 */
export function computeStarterCounts(
  routine: StarterRoutine = DEFAULT_STARTER_ROUTINE,
  track: WardrobeTrack = DEFAULT_WARDROBE_TRACK,
): Record<GarmentType, number> {
  return selectCoachSilhouettes(
    computeScheduleDemand(routine, track),
    routine,
    track,
  );
}

export interface StarterCapsuleSummary {
  readonly total: number;
  readonly byCategory: Record<Category, number>;
}

/** Summarizes total and per-category starting piece counts directly from functional demand. */
export function summarizeStarterCapsule(
  routine: StarterRoutine = DEFAULT_STARTER_ROUTINE,
  track: WardrobeTrack = DEFAULT_WARDROBE_TRACK,
): StarterCapsuleSummary {
  const demand = computeScheduleDemand(routine, track);
  const byCategory: Record<Category, number> = {
    "Base Tops": 0,
    Bottoms: 0,
    "Dresses & One-Pieces": 0,
    "Layers & Outerwear": 0,
    Shoes: 0,
    Accessories: 0,
  };

  let total = 0;
  for (const garmentType of GARMENT_TYPES) {
    const count = demand.fixedCounts[garmentType];
    byCategory[GARMENT_CATEGORY_BY_TYPE[garmentType]] += count;
    total += count;
  }

  byCategory["Layers & Outerwear"] += demand.poolTotals.knitwear;
  byCategory["Base Tops"] += demand.poolTotals["cold-casual-tops"];
  byCategory.Bottoms += demand.poolTotals["lounge-bottoms"];
  total +=
    demand.poolTotals.knitwear +
    demand.poolTotals["cold-casual-tops"] +
    demand.poolTotals["lounge-bottoms"];

  return { total, byCategory };
}
