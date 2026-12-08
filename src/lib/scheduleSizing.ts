import {
  type Category,
  type Climate,
  DRESS_TIERS,
  type DressTier,
  GARMENT_CATEGORY_BY_TYPE,
  GARMENT_TYPES,
  type GarmentType,
  type StarterRoutine,
  type TierCoverage,
} from "@/types/wardrobe";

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
  readonly id: string;
  readonly types: readonly GarmentType[];
}

const KNITWEAR_POOL_TYPES = ["sweater", "quarter-zip", "cardigan"] as const;
const COLD_CASUAL_TOP_POOL_TYPES = ["long-sleeve-tee", "henley"] as const;

/** Interchangeable garment pools ordered from highest to lowest starter priority. */
export const GARMENT_POOLS: readonly GarmentPool[] = [
  { id: "knitwear", types: KNITWEAR_POOL_TYPES },
  { id: "cold-casual-tops", types: COLD_CASUAL_TOP_POOL_TYPES },
];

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

const COVERAGE_DAYS: Record<TierCoverage, number> = {
  never: 0,
  rarely: 1,
  "1-2-days": 2,
  "3-5-days": 5,
  "7-10-days": 9,
  "2-weeks": 14,
};

/** Internal wears-per-wash divisors and rotation thresholds grounded in textile care. */
const WEARS_PER_WASH = {
  loungeShorts: 1.5,
  joggers: 1.5,
  jeans: 4.5,
  chinos: 2.8,
  trousers: 4.0,
  shorts: 2.5,
  ocbd: 1.2,
  dressShirt: 1.0,
  flannel: 4.5,
  shortSleeveShirt: 3.5,
  hoodie: 4.5,
  sweater: 5.5,
} as const;

const SNEAKER_ROTATION_THRESHOLD_DAYS = 5;

function distributeAcrossTypes<T extends GarmentType>(
  total: number,
  types: readonly T[],
): Record<T, number> {
  const result = {} as Record<T, number>;
  const safeTotal = Math.max(0, total);
  const base = Math.floor(safeTotal / types.length);
  const remainder = safeTotal % types.length;

  for (let index = 0; index < types.length; index += 1) {
    const type = types[index];
    if (type !== undefined) {
      result[type] = base + (index < remainder ? 1 : 0);
    }
  }
  return result;
}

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
    sneakers: 0,
    boots: 0,
    loafers: 0,
    "dress-shoes": 0,
    oxfords: 0,
    "crewneck-tee": 0,
    "long-sleeve-tee": 0,
    henley: 0,
    ocbd: 0,
    flannel: 0,
    "short-sleeve-shirt": 0,
    polo: 0,
    "dress-shirt": 0,
    hoodie: 0,
    sweater: 0,
    "quarter-zip": 0,
    cardigan: 0,
    overshirt: 0,
    blazer: 0,
    suit: 0,
    jacket: 0,
    coat: 0,
    belt: 0,
    watch: 0,
    sunglasses: 0,
    bag: 0,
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

/**
 * Computes deterministic starting garment counts from 5-tier coverage
 * ("days to cover") and climate using internal wear rates and crossover pooling.
 */
export function computeStarterCounts(
  routine: StarterRoutine = DEFAULT_STARTER_ROUTINE,
): Record<GarmentType, number> {
  if (!hasActiveRoutineTier(routine)) {
    return createZeroCounts();
  }

  const lounge = routine.coverage.lounge;
  const everyday = routine.coverage.everyday;
  const smart = routine.coverage["smart-casual"];
  const biz = routine.coverage["business-casual"];
  const formal = routine.coverage.formal;

  const l = COVERAGE_DAYS[lounge];
  const e = COVERAGE_DAYS[everyday];
  const s = COVERAGE_DAYS[smart];
  const b = COVERAGE_DAYS[biz];
  const f = COVERAGE_DAYS[formal];

  const warm = routine.climate !== "mostly-cold";
  const cold = routine.climate !== "mostly-warm";

  const casualTopDays = blendPool(l, e);
  const collaredDays = blendPool(s, b);
  const jeansDays = blendPool(e, Math.ceil(s * 0.5));
  const chinosDays = blendPool(
    blendPool(Math.ceil(e * 0.4), Math.ceil(s * 0.6)),
    Math.ceil(b * 0.6),
  );

  const coldCasualTopTotal =
    cold && casualTopDays > 0
      ? Math.max(
          1,
          Math.round(
            casualTopDays * (routine.climate === "mostly-cold" ? 0.35 : 0.3),
          ),
        )
      : 0;
  const coldCasualTopCounts = distributeAcrossTypes(
    coldCasualTopTotal,
    COLD_CASUAL_TOP_POOL_TYPES,
  );

  const knitTotal = cold
    ? isActive(everyday) || isActive(smart) || isActive(biz)
      ? Math.min(
          4,
          Math.max(
            1,
            Math.ceil(
              blendPool(Math.floor(e * 0.4), collaredDays) /
                WEARS_PER_WASH.sweater,
            ),
          ),
        )
      : 0
    : isRegular(smart) || isRegular(biz)
      ? 1
      : 0;
  const knitCounts = distributeAcrossTypes(knitTotal, KNITWEAR_POOL_TYPES);

  return {
    // Bottoms
    "lounge-shorts":
      warm && isActive(lounge) ? Math.ceil(l / WEARS_PER_WASH.loungeShorts) : 0,
    joggers:
      cold && isActive(lounge) ? Math.ceil(l / WEARS_PER_WASH.joggers) : 0,
    jeans:
      isActive(everyday) || isActive(smart)
        ? Math.min(3, Math.max(1, Math.ceil(jeansDays / WEARS_PER_WASH.jeans)))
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
            Math.max(2, Math.ceil((b * 0.6) / WEARS_PER_WASH.trousers)),
          )
        : 1
      : s >= 5
        ? 1
        : 0,
    shorts:
      warm && (isActive(everyday) || isRegular(smart))
        ? Math.min(6, Math.max(1, Math.ceil(jeansDays / WEARS_PER_WASH.shorts)))
        : 0,

    // Shoes
    sneakers:
      isActive(lounge) || isActive(everyday) || isActive(smart)
        ? l + e >= SNEAKER_ROTATION_THRESHOLD_DAYS
          ? 2
          : 1
        : 0,
    boots:
      cold && (isActive(everyday) || isActive(smart) || isActive(biz)) ? 1 : 0,
    loafers: warm && (isRegular(smart) || isActive(biz)) ? 1 : 0,
    "dress-shoes": isActive(biz) ? (b >= 5 ? 2 : 1) : s >= 5 ? 1 : 0,
    oxfords: isActive(formal) ? (f >= 5 ? 2 : 1) : 0,

    // Base Tops (uncapped so 2-week stretches cover full laundry/trip windows)
    "crewneck-tee":
      casualTopDays === 0
        ? 0
        : routine.climate === "mostly-cold"
          ? Math.max(1, Math.round(casualTopDays * 0.65))
          : casualTopDays,
    "long-sleeve-tee": coldCasualTopCounts["long-sleeve-tee"],
    henley: coldCasualTopCounts.henley,
    flannel:
      cold && (isRegular(everyday) || isRegular(smart))
        ? Math.min(
            3,
            Math.max(1, Math.ceil(blendPool(e, s) / WEARS_PER_WASH.flannel)),
          )
        : 0,
    "short-sleeve-shirt":
      warm && (isRegular(everyday) || isRegular(smart))
        ? Math.min(
            4,
            Math.max(
              1,
              Math.ceil(blendPool(e, s) / WEARS_PER_WASH.shortSleeveShirt),
            ),
          )
        : 0,
    ocbd:
      collaredDays === 0
        ? 0
        : routine.climate === "mostly-cold"
          ? Math.max(1, Math.ceil(collaredDays / WEARS_PER_WASH.ocbd))
          : Math.max(1, Math.ceil((collaredDays * 0.65) / WEARS_PER_WASH.ocbd)),
    polo:
      warm && (isRegular(smart) || isRegular(biz))
        ? Math.max(
            1,
            Math.ceil(
              collaredDays * (routine.climate === "mostly-warm" ? 0.45 : 0.35),
            ),
          )
        : 0,
    "dress-shirt": isActive(formal)
      ? Math.max(1, Math.ceil(f / WEARS_PER_WASH.dressShirt))
      : 0,

    // Layers & Outerwear
    hoodie: cold
      ? isActive(lounge) || isRegular(everyday)
        ? Math.min(
            3,
            Math.max(
              1,
              Math.ceil(
                blendPool(l, Math.floor(e * 0.5)) / WEARS_PER_WASH.hoodie,
              ),
            ),
          )
        : 0
      : isRegular(lounge)
        ? 1
        : 0,
    sweater: knitCounts.sweater,
    "quarter-zip": knitCounts["quarter-zip"],
    cardigan: knitCounts.cardigan,
    overshirt:
      cold && (isActive(everyday) || isRegular(smart)) ? (e >= 5 ? 2 : 1) : 0,
    blazer: isActive(smart) || isActive(biz) ? (b >= 5 ? 2 : 1) : 0,
    suit: isActive(formal) ? (f >= 9 ? 3 : f >= 5 ? 2 : 1) : 0,
    jacket: 1,
    coat: cold ? 1 : 0,

    // Accessories
    belt:
      isActive(everyday) || isActive(smart) || isActive(biz) || isActive(formal)
        ? 1
        : 0,
    watch:
      f >= 5 &&
      (isActive(lounge) ||
        isActive(everyday) ||
        isActive(smart) ||
        isActive(biz))
        ? 2
        : 1,
    sunglasses: 1,
    bag: 1,
    tie: isActive(formal) ? (f >= 5 ? Math.min(4, Math.ceil(f / 3)) : 1) : 0,
    "pocket-square": isActive(formal) ? (f >= 5 ? 2 : 1) : 0,
  };
}

export interface StarterCapsuleSummary {
  readonly total: number;
  readonly byCategory: Record<Category, number>;
}

/** Summarizes total and per-category starting piece counts for a routine. */
export function summarizeStarterCapsule(
  routine: StarterRoutine = DEFAULT_STARTER_ROUTINE,
): StarterCapsuleSummary {
  const counts = computeStarterCounts(routine);
  const byCategory: Record<Category, number> = {
    Bottoms: 0,
    Shoes: 0,
    "Base Tops": 0,
    "Layers & Outerwear": 0,
    Accessories: 0,
  };

  let total = 0;
  for (const garmentType of GARMENT_TYPES) {
    const count = counts[garmentType];
    byCategory[GARMENT_CATEGORY_BY_TYPE[garmentType]] += count;
    total += count;
  }

  return { total, byCategory };
}
