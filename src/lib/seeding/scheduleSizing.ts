import { DEFAULT_STARTER_ROUTINE } from "@/data/routineOptions";
import {
  COVERAGE_DAYS_BY_TIER,
  type FunctionalPoolId,
  type FunctionalScheduleDemand,
  GARMENT_POOLS_BY_TRACK,
  type GarmentPool,
  MAX_LOUNGE_BOTTOM_POOL,
  MAX_LOUNGE_SHORTS,
  MAX_MENSWEAR_JOGGERS,
  POOL_CATEGORY_BY_ID,
  ROTATION_SHARES,
  SNEAKER_ROTATION_THRESHOLD_DAYS,
  TIE_DAYS_PER_ROTATION,
  WEARS_PER_WASH,
} from "@/data/scheduleSizingTables";
import {
  type Category,
  DEFAULT_WARDROBE_TRACK,
  DRESS_TIERS,
  GARMENT_CATEGORY_BY_TYPE,
  GARMENT_TYPES,
  type GarmentType,
  type StarterRoutine,
  type TierCoverage,
  type WardrobeTrack,
} from "@/types/wardrobe";

export type { FunctionalPoolId, FunctionalScheduleDemand, GarmentPool };

/** Returns interchangeable garment pools for the selected wardrobe track. */
export function getGarmentPools(
  track: WardrobeTrack = DEFAULT_WARDROBE_TRACK,
): readonly GarmentPool[] {
  return GARMENT_POOLS_BY_TRACK[track];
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
    sweatshirt: 0,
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
    // Sock demand lives in computeSockDemand (src/lib/seeding/sockItems.ts),
    // not the schedule demand tables; zero counts keep summarizeStarterCapsule
    // totals and byCategory unaffected so consumable pair counts never skew
    // headline piece counts.
    "dress-socks": 0,
    "casual-dress-socks": 0,
    "crew-socks": 0,
    "no-show-socks": 0,
    "boot-socks": 0,
  };
}

/** Returns true if at least one dress tier is active (not "never"). */
export function hasActiveRoutineTier(routine: StarterRoutine): boolean {
  return DRESS_TIERS.some((tier) => isActive(routine.coverage[tier]));
}

function computeCasualFleeceCount(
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
      "casual-fleece": computeCasualFleeceCount(lounge, everyday, l, e, cold),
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
      "casual-fleece": computeCasualFleeceCount(lounge, everyday, l, e, cold),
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
      "casual-fleece": computeCasualFleeceCount(lounge, everyday, l, e, cold),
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
        "casual-fleece": 0,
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

  for (const [poolId, count] of Object.entries(demand.poolTotals) as [
    FunctionalPoolId,
    number,
  ][]) {
    byCategory[POOL_CATEGORY_BY_ID[poolId]] += count;
    total += count;
  }

  return { total, byCategory };
}
