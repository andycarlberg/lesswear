import type { GarmentType, WardrobeTrack } from "../types/wardrobe";
import type { RetailAvailabilityTier } from "./garmentShoppability";
import type { RetailColorFamily } from "./swatchCatalog";

/**
 * Ordered canonical color-name lists for the garment classes where retail
 * commonness is load-bearing (audit §4.4, shoppability-first seeding rule).
 *
 * Priority = array order: inside `getColorSequence`, canonical members lead
 * the resolved sequence in this order and non-canonical resolved colors
 * demote behind them (never removed — the swatch picker stays free). The
 * boundaries are per-class judgment: Slate Blue is canonical for shackets
 * but not overcoats, Tan is canonical for shackets but not formal shoes, and
 * knits/tees/scarves/bags stay unconstrained so pastel/vivid mood variety is
 * not sterilized (audit: the Dusty Teal verdict). Triage new swatch names
 * into (or out of) these lists alongside the brain.md #59 material sets.
 */
export const OVERCOAT_CANONICAL_LEADS: readonly string[] = [
  "Navy",
  "Dark Indigo",
  "Charcoal",
  "Black",
  "Espresso",
  "Chocolate Brown",
  "Camel",
  "Taupe",
  "Warm Gray",
  "Light Gray",
  "Pewter",
  "Stone",
  "Khaki",
  "Sand",
  "Oatmeal",
];

/**
 * Trench coats keep their own neutrals-first order: khaki/taupe/sand/stone
 * are the canonical trench colors, so the shared overcoat order (Navy first)
 * would repoint every trench lead and regress the audit's no-regression
 * requirement (trench leads must remain unchanged on already-canonical
 * palettes).
 */
export const TRENCH_CANONICAL_LEADS: readonly string[] = [
  "Taupe",
  "Khaki",
  "Sand",
  "Stone",
  "Camel",
  "Light Gray",
  "Pewter",
  "Oatmeal",
  "Warm Gray",
  "Navy",
  "Charcoal",
  "Black",
  "Chocolate Brown",
  "Espresso",
  "Dark Indigo",
];

export const SHACKET_CANONICAL_LEADS: readonly string[] = [
  "Olive",
  "Forest Green",
  "Navy",
  "Dark Indigo",
  "Slate Blue",
  "Charcoal",
  "Black",
  "Chocolate Brown",
  "Espresso",
  "Sage",
  "Tan",
  "Camel",
  "Taupe",
  "Khaki",
  "Stone",
  "Light Gray",
  "Pewter",
];

export const FORMAL_SHOE_CANONICAL_LEADS: readonly string[] = [
  "Black",
  "Dark Brown",
  "Chocolate Brown",
  "Espresso",
  "Burgundy",
];

/**
 * GarmentType -> ordered canonical list. Deliberately scoped to the classes
 * with confirmed shoppability findings (audit P1-4, P2-11, P2-12); everything
 * else seeds by its template order unchanged.
 */
export const CANONICAL_LEADS_BY_GARMENT_TYPE: Readonly<
  Partial<Record<GarmentType, readonly string[]>>
> = {
  coat: OVERCOAT_CANONICAL_LEADS,
  "trench-coat": TRENCH_CANONICAL_LEADS,
  overshirt: SHACKET_CANONICAL_LEADS,
  oxfords: FORMAL_SHOE_CANONICAL_LEADS,
  // Maintainer-accepted: dress-shoes join oxfords in the formal-shoe set, so
  // light-warm Tan derbies demote to #2 behind Chocolate Brown.
  "dress-shoes": FORMAL_SHOE_CANONICAL_LEADS,
};

/** Four-tier styling and retail-composed fit classification for a swatch on a garment. */
export type GarmentStylingTier = "forbidden" | "niche" | "common" | "canonical";

/** Partial styling overlay produced by `evaluateGarmentStyling` before retail composition. */
export interface GarmentStylingOverlay {
  readonly tier?: GarmentStylingTier | undefined;
  readonly score?: number | undefined;
  /**
   * Ordinal-independent per-garment color-family priority rank (integer, lower
   * = higher priority) consumed as the tie-break by getCoachGarmentRotation
   * and getLoungeSwatchPool sorts.
   */
  readonly subTier: number;
}

/** Composed retail availability + styling evaluation for a `(GarmentType, ColorSwatch, ordinal)`. */
export interface GarmentColorFitEvaluation {
  readonly tier: GarmentStylingTier;
  readonly retailTier: RetailAvailabilityTier;
  readonly score: number;
  readonly subTier: number;
  readonly isReduced?: boolean;
  readonly hasFashionLead?: boolean;
}

/** Declarative swatch traits interpreted by `src/lib/seeding/stylingRules.ts`. */
export type StylingSwatchTrait =
  | "statement"
  | "accent"
  | "pastel"
  | "casualEarth"
  | "casualEarthSuede"
  | "formalSafeAccent"
  | "calfskin"
  | "strictLeather"
  | "watchMetalBracelet"
  | "watchStrapAllowed"
  | "sunglassesFrame"
  | "footwearLeadBlocked";

/**
 * Declarative predicate over `(RetailColorFamily, swatchName, traits, ordinal)`.
 * Positive fields (`families`, `swatches`, `traits`) combine with OR; ordinal
 * bounds and exclusions (`excludeSwatches`, `excludeTraits`) combine with AND.
 */
export interface StylingMatcher {
  readonly tracks?: readonly WardrobeTrack[];
  readonly families?: readonly RetailColorFamily[];
  readonly swatches?: readonly string[];
  readonly traits?: readonly StylingSwatchTrait[];
  readonly excludeTraits?: readonly StylingSwatchTrait[];
  readonly excludeSwatches?: readonly string[];
  readonly minOrdinal?: number;
  readonly maxOrdinal?: number;
}

/**
 * Bucket matcher for `subTierBuckets`, where array index equals `subTier`.
 * `secondaryAccent: true` matches the active palette's `accents[1] ?? accents[0]`
 * (used by polo so its subTier stays palette-relative).
 */
export interface SubTierMatcher extends StylingMatcher {
  readonly secondaryAccent?: true;
}

export type StylingRule =
  | {
      readonly when: StylingMatcher;
      readonly tier: "forbidden";
    }
  | {
      readonly when: StylingMatcher;
      readonly tier?: Exclude<GarmentStylingTier, "forbidden">;
      readonly score?: number;
      readonly ordinal0Score?: number;
    };

export interface OrderedLeadsConfig {
  readonly swatches: readonly string[];
  readonly baseScore: number;
  readonly step: number;
  readonly ordinal0BaseScore?: number;
  readonly ordinal0Step?: number;
  readonly scoreAdjustments?: Readonly<Record<string, number>>;
}

export interface GarmentRepeatableConfig {
  readonly maxCopiesPerSwatch: number;
  /**
   * Retail color families whose non-accent `common` swatches place 1 distinct
   * copy on repeatable base tops before retail-canonical staples repeat,
   * keeping #173's base-top variety decoupled from #189's big-box retail seam.
   */
  readonly firstPassCommonFamilies?: readonly RetailColorFamily[];
}

export interface GarmentStylingProfile {
  readonly orderedLeads?: OrderedLeadsConfig;
  readonly rules?: readonly StylingRule[];
  readonly tierScores?: Readonly<
    Partial<Record<Exclude<RetailAvailabilityTier, "unavailable">, number>>
  >;
  readonly subTierBuckets?: readonly SubTierMatcher[];
  readonly repeatable?: GarmentRepeatableConfig;
}

const ALL_WHITE_FAMILIES: readonly RetailColorFamily[] = [
  "optic-whites",
  "soft-whites",
];

const TWILL_NEUTRAL_FAMILIES: readonly RetailColorFamily[] = [
  "knit-light-grays",
  "woven-light-neutrals",
];

const DARK_ANCHOR_FAMILIES: readonly RetailColorFamily[] = [
  "dark-blues",
  "dark-neutrals",
];

const VIVID_SWATCH_NAMES: readonly string[] = [
  "Electric Blue",
  "Hyper Magenta",
  "Bright Cyan",
  "Vivid Cobalt",
  "Acid Lime",
  "Bright Tangerine",
  "Kelly Green",
  "Sun Yellow",
];

const FORBIDDEN_REST_RULE: StylingRule = {
  when: {},
  tier: "forbidden",
};

const BOTTOM_FORBIDDEN_RULE: StylingRule = {
  when: { traits: ["accent", "statement", "pastel"] },
  tier: "forbidden",
};

const FORMAL_SHOE_STYLING: GarmentStylingProfile = {
  tierScores: { canonical: 3.4, common: 1.2 },
  orderedLeads: {
    swatches: FORMAL_SHOE_CANONICAL_LEADS,
    baseScore: 3.4,
    step: 0.12,
    scoreAdjustments: { Burgundy: -0.9 },
  },
  rules: [
    {
      when: { minOrdinal: 1, swatches: ["Tan"] },
      tier: "common",
      score: 1.2,
    },
    FORBIDDEN_REST_RULE,
  ],
};

const SOFT_SHOE_STYLING: GarmentStylingProfile = {
  tierScores: { canonical: 1.8, common: 0.9, niche: -0.6 },
  rules: [
    {
      when: { traits: ["footwearLeadBlocked"], maxOrdinal: 0 },
      tier: "forbidden",
    },
    { when: { traits: ["accent"], maxOrdinal: 0 }, tier: "forbidden" },
    { when: { traits: ["accent"], minOrdinal: 1 }, tier: "common" },
    { when: { maxOrdinal: 0, traits: ["calfskin"] }, score: 4.2 },
    {
      when: {
        maxOrdinal: 0,
        families: TWILL_NEUTRAL_FAMILIES,
        swatches: ["Tan"],
        excludeTraits: ["casualEarthSuede"],
      },
      score: 1.6,
    },
    { when: { maxOrdinal: 0 }, tier: "forbidden" },
    {
      when: {
        families: TWILL_NEUTRAL_FAMILIES,
        traits: ["strictLeather"],
      },
    },
  ],
};

const EVENING_PIECE_RULES: readonly StylingRule[] = [
  {
    when: { traits: ["statement", "pastel", "casualEarth"] },
    tier: "forbidden",
  },
  { when: { traits: ["formalSafeAccent"] }, score: 2.6 },
  { when: { families: ["dark-blues"] }, score: 2.5 },
  { when: { families: ["dark-neutrals"] }, score: 2.4 },
];

const CARRY_COMMON_RULES: readonly StylingRule[] = [
  {
    when: { families: ALL_WHITE_FAMILIES, traits: ["pastel"] },
    tier: "niche",
    score: -1.0,
  },
  {
    when: {
      traits: ["calfskin"],
      families: ["dark-blues", "dark-neutrals", "earth-greens"],
      swatches: ["Taupe", "Stone", "Khaki", "Camel"],
    },
  },
];

const CARRY_TIER_SCORES: GarmentStylingProfile["tierScores"] = {
  canonical: 2.3,
  common: 1.4,
  niche: -1.0,
};

const SLING_AND_CROSSBODY_SUB_TIER_BUCKETS: readonly SubTierMatcher[] = [
  { families: ["dark-neutrals"] },
  { traits: ["calfskin"] },
  { families: ["earth-greens"] },
  { families: ["dark-blues"] },
  { families: TWILL_NEUTRAL_FAMILIES },
  { traits: ["accent"] },
];

const CHINOS_AND_SHORTS_TIER_SCORES: GarmentStylingProfile["tierScores"] = {
  canonical: 2.8,
  common: 1.3,
  niche: -0.9,
};

const TROUSERS_AND_SKIRT_TIER_SCORES: GarmentStylingProfile["tierScores"] = {
  canonical: 2.6,
  common: 1.6,
  niche: -0.8,
};

const LOUNGE_SHORTS_AND_JOGGERS_TIER_SCORES: GarmentStylingProfile["tierScores"] =
  {
    canonical: 2.2,
    common: 1.3,
    niche: -0.5,
  };

const DEFAULT_KNIT_AND_TEE_STYLING: GarmentStylingProfile = {
  tierScores: { canonical: 2.1, common: 1.1, niche: -1.0 },
};

const BASE_TEE_TIER_SCORES: GarmentStylingProfile["tierScores"] = {
  canonical: 2.1,
  common: 1.1,
  niche: -1.0,
};

const BASE_TEE_RULES: readonly StylingRule[] = [
  { when: { families: ["optic-whites"] }, ordinal0Score: 3.4 },
  {
    when: { families: ["soft-whites"] },
    tier: "common",
    ordinal0Score: 3.4,
  },
];

const BASE_TEE_REPEATABLE: GarmentRepeatableConfig = {
  maxCopiesPerSwatch: 2,
  firstPassCommonFamilies: ["dark-blues", "shirting-blues", "earth-greens"],
};

const CREWNECK_TEE_SUB_TIER_BUCKETS: readonly SubTierMatcher[] = [
  { families: ALL_WHITE_FAMILIES },
  { families: ["knit-light-grays"] },
  { families: ["dark-blues"] },
  { families: ["dark-neutrals"] },
  { families: ["earth-greens"] },
  { families: ["shirting-blues"] },
  { families: ["wine"] },
  { traits: ["statement"] },
  { families: ["woven-light-neutrals"] },
  { traits: ["accent"], excludeTraits: ["statement"] },
];

const LONG_TEE_AND_TANK_SUB_TIER_BUCKETS: readonly SubTierMatcher[] = [
  { families: ALL_WHITE_FAMILIES },
  { families: ["knit-light-grays"], excludeSwatches: ["Pewter"] },
  { traits: ["statement"] },
  { swatches: ["Pewter"] },
  { families: ["dark-blues"] },
  { families: ["dark-neutrals"] },
  { families: ["earth-greens"] },
  { families: ["shirting-blues"] },
  { families: ["wine"] },
  { families: ["woven-light-neutrals"] },
  { traits: ["accent"], excludeTraits: ["statement"] },
];

const LONG_TEE_AND_TANK_STYLING: GarmentStylingProfile = {
  tierScores: BASE_TEE_TIER_SCORES,
  rules: BASE_TEE_RULES,
  subTierBuckets: LONG_TEE_AND_TANK_SUB_TIER_BUCKETS,
  repeatable: BASE_TEE_REPEATABLE,
};

const HOODIE_AND_SWEATSHIRT_STYLING: GarmentStylingProfile = {
  tierScores: { canonical: 2.3, common: 1.1, niche: -1.0 },
  rules: [{ when: { families: ALL_WHITE_FAMILIES }, score: -1.2 }],
  subTierBuckets: [
    { swatches: ["Charcoal"] },
    { swatches: ["Black"] },
    { traits: ["statement"] },
    { families: ["dark-blues"] },
    { traits: ["accent"] },
    { families: TWILL_NEUTRAL_FAMILIES },
    { families: ["earth-greens"] },
    { families: ["dark-neutrals"] },
  ],
};

const KNIT_LAYER_SUB_TIER_BUCKETS: readonly SubTierMatcher[] = [
  { swatches: ["Charcoal", "Black"] },
  { families: ["dark-blues"] },
  { traits: ["accent"], excludeTraits: ["statement"] },
  { traits: ["statement"] },
  { families: ["earth-greens"] },
  { families: TWILL_NEUTRAL_FAMILIES },
];

const WORK_DRESS_AND_SUIT_SUB_TIER_BUCKETS: readonly SubTierMatcher[] = [
  { families: ["dark-neutrals"] },
  { families: ["dark-blues"] },
  { families: ["earth-greens"] },
  { traits: ["accent"] },
  { families: TWILL_NEUTRAL_FAMILIES },
];

const COLLARED_SHIRT_SHARED_RULES: readonly StylingRule[] = [
  { when: { families: ["optic-whites"] }, score: 2.6, ordinal0Score: 3.6 },
  { when: { families: ["shirting-blues"] } },
  { when: { families: [...TWILL_NEUTRAL_FAMILIES, "earth-greens"] } },
  { when: { traits: ["accent"], minOrdinal: 2 }, score: 1.1 },
  { when: {}, tier: "niche", score: -0.6 },
];

const COLLARED_SHIRT_TIER_SCORES: GarmentStylingProfile["tierScores"] = {
  canonical: 3.0,
  common: 1.5,
  niche: -0.6,
};

const TIE_AND_POCKET_SQUARE_GUARDS: readonly StylingRule[] = [
  { when: { traits: ["statement"] }, tier: "forbidden" },
  {
    when: { maxOrdinal: 1, traits: ["pastel", "casualEarth"] },
    tier: "forbidden",
  },
];

const TIE_AND_POCKET_SQUARE_SHARED_RULES: readonly StylingRule[] = [
  { when: { families: ["shirting-blues"] }, score: 1.4 },
  { when: { traits: ["pastel", "casualEarth"] }, tier: "niche", score: -0.8 },
];

const TIE_AND_POCKET_SQUARE_TIER_SCORES: GarmentStylingProfile["tierScores"] = {
  canonical: 2.3,
  common: 0.7,
  niche: -0.8,
};

/**
 * Authoritative ADR 0002 declarative styling overlays, score tables,
 * ordered leads, repeatability, and subTier buckets for all 59 `GarmentType`s.
 */
export const STYLING_PROFILES_BY_GARMENT_TYPE: Readonly<
  Record<GarmentType, GarmentStylingProfile>
> = {
  jeans: {
    tierScores: { canonical: 2.5, common: 1.5, niche: -0.8 },
    rules: [
      BOTTOM_FORBIDDEN_RULE,
      {
        when: { families: ["dark-blues"], excludeSwatches: ["Slate Blue"] },
        ordinal0Score: 4.2,
      },
      {
        when: {
          tracks: ["womenswear", "gender-neutral"],
          swatches: ["Slate Blue"],
        },
        tier: "common",
        ordinal0Score: 3.2,
      },
      {
        when: {
          tracks: ["menswear"],
          maxOrdinal: 0,
          swatches: ["Slate Blue"],
        },
        tier: "niche",
        score: -0.8,
      },
      {
        when: {
          tracks: ["menswear"],
          maxOrdinal: 1,
          families: ["soft-whites"],
          swatches: ["Stone", "Light Gray", "Sand", "Taupe", "White"],
        },
        tier: "niche",
        score: -0.8,
      },
      {
        when: {
          tracks: ["menswear"],
          minOrdinal: 2,
          families: ["soft-whites"],
          swatches: ["Stone", "Light Gray", "Sand", "Taupe", "White"],
        },
        score: 1.3,
      },
      {
        when: {
          tracks: ["womenswear", "gender-neutral"],
          maxOrdinal: 0,
          families: ["soft-whites"],
          swatches: ["Stone", "Sand", "Taupe", "White"],
        },
        tier: "niche",
        score: -0.8,
      },
      {
        when: {
          tracks: ["womenswear", "gender-neutral"],
          minOrdinal: 1,
          families: ["soft-whites"],
          swatches: ["Stone", "Sand", "Taupe", "White"],
        },
        score: 1.3,
      },
    ],
    subTierBuckets: [
      { families: ["dark-blues"] },
      { swatches: ["Charcoal", "Black"] },
      { swatches: ["Chocolate Brown", "Espresso"] },
      { families: TWILL_NEUTRAL_FAMILIES },
      { families: ALL_WHITE_FAMILIES },
    ],
  },
  chinos: {
    tierScores: CHINOS_AND_SHORTS_TIER_SCORES,
    rules: [
      BOTTOM_FORBIDDEN_RULE,
      {
        when: {
          maxOrdinal: 0,
          families: ALL_WHITE_FAMILIES,
          swatches: ["Sage"],
        },
        tier: "forbidden",
      },
      { when: { families: ["earth-greens"], swatches: ["Tan"] }, score: 2.4 },
      { when: { families: ["dark-blues"] }, score: 2.1 },
    ],
  },
  shorts: {
    tierScores: CHINOS_AND_SHORTS_TIER_SCORES,
    rules: [
      BOTTOM_FORBIDDEN_RULE,
      {
        when: {
          maxOrdinal: 0,
          families: ALL_WHITE_FAMILIES,
          swatches: ["Sage", "Slate Blue"],
        },
        tier: "forbidden",
      },
      { when: { families: ["earth-greens"], swatches: ["Tan"] }, score: 2.4 },
      { when: { families: ["dark-blues"] }, score: 2.1 },
      { when: { families: ["dark-neutrals"] }, score: 1.8 },
    ],
  },
  trousers: {
    tierScores: TROUSERS_AND_SKIRT_TIER_SCORES,
    rules: [
      BOTTOM_FORBIDDEN_RULE,
      {
        when: { maxOrdinal: 0, families: ALL_WHITE_FAMILIES },
        tier: "forbidden",
      },
      {
        when: { families: ["dark-neutrals"] },
        score: 2.3,
        ordinal0Score: 3.5,
      },
    ],
  },
  "midi-skirt": {
    tierScores: TROUSERS_AND_SKIRT_TIER_SCORES,
    rules: [
      {
        when: {
          maxOrdinal: 0,
          families: ALL_WHITE_FAMILIES,
          swatches: ["Burgundy", "Forest Green"],
        },
        tier: "forbidden",
      },
      { when: { minOrdinal: 1, swatches: ["Burgundy"] }, tier: "common" },
      BOTTOM_FORBIDDEN_RULE,
      {
        when: { families: ["dark-neutrals"] },
        score: 2.3,
        ordinal0Score: 3.5,
      },
    ],
  },
  "lounge-shorts": {
    tierScores: LOUNGE_SHORTS_AND_JOGGERS_TIER_SCORES,
    rules: [
      BOTTOM_FORBIDDEN_RULE,
      {
        when: {
          maxOrdinal: 0,
          families: ["soft-whites"],
          swatches: ["Slate Blue", "Sage"],
        },
        tier: "forbidden",
      },
    ],
    subTierBuckets: [
      { families: ["knit-light-grays"], swatches: ["Stone"] },
      { families: ["dark-blues"] },
      { families: ["dark-neutrals"] },
      { families: ["earth-greens"] },
      { families: TWILL_NEUTRAL_FAMILIES },
    ],
  },
  joggers: {
    tierScores: LOUNGE_SHORTS_AND_JOGGERS_TIER_SCORES,
    rules: [
      BOTTOM_FORBIDDEN_RULE,
      {
        when: {
          maxOrdinal: 0,
          families: ["soft-whites"],
          swatches: ["Sage"],
        },
        tier: "forbidden",
      },
    ],
    subTierBuckets: [
      { families: ["dark-neutrals"] },
      { families: ["knit-light-grays"] },
      { families: ["dark-blues"] },
      { families: ["earth-greens"] },
      { families: TWILL_NEUTRAL_FAMILIES },
    ],
  },
  leggings: {
    tierScores: { canonical: 2.8, common: 1.5, niche: -0.5 },
    rules: [
      {
        when: {
          maxOrdinal: 0,
          swatches: [
            "Warm Gray",
            "Light Gray",
            "Taupe",
            "Slate Blue",
            "Burgundy",
          ],
        },
        tier: "forbidden",
      },
      { when: { minOrdinal: 1, swatches: ["Burgundy"] }, tier: "common" },
      BOTTOM_FORBIDDEN_RULE,
    ],
    subTierBuckets: [
      { families: ["dark-neutrals"] },
      { families: ["dark-blues"] },
      { families: ["earth-greens"] },
      { families: TWILL_NEUTRAL_FAMILIES },
    ],
  },
  "day-dress": {
    tierScores: { canonical: 2.3, common: 1.2, niche: -1.0 },
    subTierBuckets: [
      { families: ["dark-blues"] },
      { traits: ["accent"], excludeTraits: ["statement"] },
      { traits: ["statement"] },
      { families: ["earth-greens"] },
      { families: TWILL_NEUTRAL_FAMILIES },
    ],
  },
  "work-dress": {
    tierScores: { canonical: 2.2, common: 1.2, niche: -1.0 },
    rules: [
      {
        when: { maxOrdinal: 0, families: ["soft-whites"] },
        tier: "forbidden",
      },
      {
        when: { traits: ["pastel", "statement"] },
        tier: "niche",
        score: -1.2,
      },
    ],
    subTierBuckets: WORK_DRESS_AND_SUIT_SUB_TIER_BUCKETS,
  },
  "formal-dress": {
    tierScores: { canonical: 2.6, common: 1.3, niche: -1.2 },
    rules: [
      { when: { families: ALL_WHITE_FAMILIES }, tier: "forbidden" },
      ...EVENING_PIECE_RULES,
    ],
    subTierBuckets: [
      { traits: ["formalSafeAccent"] },
      { families: ["dark-neutrals"] },
      { families: ["dark-blues"] },
    ],
  },
  sneakers: {
    tierScores: { canonical: 2.3, common: 1.0, niche: -0.6 },
    rules: [
      {
        when: { maxOrdinal: 0, traits: ["footwearLeadBlocked"] },
        tier: "forbidden",
      },
      {
        when: {
          maxOrdinal: 0,
          swatches: ["Olive", "Forest Green", "Burgundy"],
          traits: ["statement"],
        },
        tier: "forbidden",
      },
      {
        when: { families: ALL_WHITE_FAMILIES },
        score: 2.2,
        ordinal0Score: 4.8,
      },
      { when: { families: TWILL_NEUTRAL_FAMILIES } },
      { when: { families: DARK_ANCHOR_FAMILIES, traits: ["calfskin"] } },
      {
        when: { minOrdinal: 1, traits: ["statement"] },
        tier: "common",
        score: 0.7,
      },
      { when: { swatches: VIVID_SWATCH_NAMES }, tier: "niche", score: -0.6 },
    ],
  },
  boots: {
    tierScores: { canonical: 1.6, common: 1.1, niche: -0.8 },
    rules: [
      {
        when: { maxOrdinal: 0, swatches: ["Taupe", "Sand", "Stone", "Camel"] },
        tier: "forbidden",
      },
      { when: { traits: ["calfskin"] }, score: 3.5 },
    ],
  },
  loafers: SOFT_SHOE_STYLING,
  flats: SOFT_SHOE_STYLING,
  sandals: SOFT_SHOE_STYLING,
  "dress-shoes": FORMAL_SHOE_STYLING,
  oxfords: FORMAL_SHOE_STYLING,
  heels: {
    tierScores: { canonical: 1.6, common: 1.0, niche: -0.6 },
    rules: [
      {
        when: { maxOrdinal: 0, traits: ["footwearLeadBlocked"] },
        tier: "forbidden",
      },
      { when: { maxOrdinal: 0, traits: ["calfskin"] }, score: 3.2 },
      { when: { maxOrdinal: 0, traits: ["strictLeather"] } },
      {
        when: {
          maxOrdinal: 0,
          swatches: ["Taupe", "Stone"],
          excludeTraits: ["casualEarthSuede", "footwearLeadBlocked"],
        },
      },
      { when: { maxOrdinal: 0 }, tier: "forbidden" },
    ],
  },
  "crewneck-tee": {
    tierScores: BASE_TEE_TIER_SCORES,
    rules: BASE_TEE_RULES,
    subTierBuckets: CREWNECK_TEE_SUB_TIER_BUCKETS,
    repeatable: BASE_TEE_REPEATABLE,
  },
  "long-sleeve-tee": LONG_TEE_AND_TANK_STYLING,
  "tank-top": LONG_TEE_AND_TANK_STYLING,
  "knit-top": {
    ...DEFAULT_KNIT_AND_TEE_STYLING,
    subTierBuckets: [
      { families: ALL_WHITE_FAMILIES },
      { families: TWILL_NEUTRAL_FAMILIES },
      { families: ["dark-blues"] },
      { traits: ["accent"] },
      { families: ["earth-greens"] },
      { families: ["dark-neutrals"] },
    ],
  },
  henley: {
    ...DEFAULT_KNIT_AND_TEE_STYLING,
    subTierBuckets: [
      // Preserve bucket 0 index parity with knit-top (no white bucket on henley).
      { swatches: [] },
      { families: TWILL_NEUTRAL_FAMILIES },
      { families: ["dark-blues"] },
      { traits: ["accent"] },
      { families: ["earth-greens"] },
      { families: ["dark-neutrals"] },
    ],
  },
  ocbd: {
    tierScores: COLLARED_SHIRT_TIER_SCORES,
    rules: [
      { when: { maxOrdinal: 0, swatches: ["Black"] }, tier: "forbidden" },
      ...COLLARED_SHIRT_SHARED_RULES,
    ],
  },
  "button-down": {
    tierScores: COLLARED_SHIRT_TIER_SCORES,
    rules: [
      { when: { maxOrdinal: 0, swatches: ["Black"] }, tier: "forbidden" },
      {
        when: { maxOrdinal: 0, families: ["soft-whites"] },
        tier: "niche",
        score: -0.6,
      },
      { when: { minOrdinal: 1, families: ["soft-whites"] } },
      ...COLLARED_SHIRT_SHARED_RULES,
    ],
  },
  blouse: {
    ...DEFAULT_KNIT_AND_TEE_STYLING,
    subTierBuckets: [
      { families: ALL_WHITE_FAMILIES },
      { families: ["shirting-blues"] },
      // Preserve bucket 2 index parity with short-sleeve-shirt.
      { swatches: [] },
      { families: TWILL_NEUTRAL_FAMILIES },
      { traits: ["accent"] },
      { families: ["earth-greens"] },
      { families: ["dark-blues"] },
    ],
  },
  flannel: {
    tierScores: { canonical: 2.2, common: 1.2, niche: -1.0 },
    rules: [
      { when: { traits: ["statement"] }, tier: "forbidden" },
      {
        when: { maxOrdinal: 0, traits: ["pastel", "casualEarth"] },
        tier: "forbidden",
      },
      {
        when: { maxOrdinal: 0, families: ["soft-whites"] },
        tier: "niche",
        score: -1.2,
      },
      {
        when: { minOrdinal: 1, families: ["soft-whites"] },
        score: 0.2,
      },
      {
        when: {
          maxOrdinal: 0,
          families: ["shirting-blues", "earth-accents", "pink-rose"],
          swatches: ["Light Gray", "Warm Gray", "Oatmeal"],
        },
        tier: "niche",
        score: -1.0,
      },
    ],
    subTierBuckets: KNIT_LAYER_SUB_TIER_BUCKETS,
  },
  "short-sleeve-shirt": {
    ...DEFAULT_KNIT_AND_TEE_STYLING,
    subTierBuckets: [
      { families: ALL_WHITE_FAMILIES },
      { families: ["shirting-blues"] },
      { traits: ["accent"] },
      { families: TWILL_NEUTRAL_FAMILIES },
      // Shadowed by bucket 2; kept to preserve numeric index parity (5/6) with the former switch.
      { traits: ["accent"] },
      { families: ["earth-greens"] },
      { families: ["dark-blues"] },
    ],
  },
  polo: {
    ...DEFAULT_KNIT_AND_TEE_STYLING,
    subTierBuckets: [
      { families: ["dark-blues"] },
      { families: ALL_WHITE_FAMILIES },
      { secondaryAccent: true },
      { traits: ["accent"] },
      { families: TWILL_NEUTRAL_FAMILIES },
      { families: ["earth-greens"] },
      { families: ["shirting-blues"] },
    ],
  },
  "dress-shirt": {
    tierScores: { canonical: 2.4, common: 0.8, niche: -0.8 },
    rules: [
      { when: { families: ["optic-whites"] }, score: 3.6 },
      {
        when: {
          maxOrdinal: 0,
          families: ["pink-rose"],
          swatches: ["Black", "Navy", "Charcoal", "Soft Lavender"],
        },
        tier: "forbidden",
      },
    ],
  },
  turtleneck: {
    ...DEFAULT_KNIT_AND_TEE_STYLING,
    subTierBuckets: KNIT_LAYER_SUB_TIER_BUCKETS,
  },
  hoodie: HOODIE_AND_SWEATSHIRT_STYLING,
  sweatshirt: HOODIE_AND_SWEATSHIRT_STYLING,
  sweater: {
    tierScores: { canonical: 2.3, common: 0.9, niche: -0.9 },
    subTierBuckets: [
      { families: ["dark-blues"] },
      { traits: ["accent"], excludeTraits: ["statement"] },
      { traits: ["statement"] },
      { families: ["dark-neutrals"] },
      { families: ["earth-greens"] },
      { families: TWILL_NEUTRAL_FAMILIES },
    ],
  },
  "quarter-zip": {
    tierScores: { canonical: 2.2, common: 1.0, niche: -1.0 },
    rules: [
      { when: { traits: ["statement"] }, tier: "forbidden" },
      { when: { maxOrdinal: 0, traits: ["pastel"] }, tier: "forbidden" },
      { when: { families: ALL_WHITE_FAMILIES }, score: -1.2 },
    ],
    subTierBuckets: KNIT_LAYER_SUB_TIER_BUCKETS,
  },
  cardigan: {
    tierScores: { canonical: 2.3, common: 1.1, niche: -0.9 },
    rules: [{ when: { families: ALL_WHITE_FAMILIES }, score: 0.9 }],
    subTierBuckets: KNIT_LAYER_SUB_TIER_BUCKETS,
  },
  overshirt: {
    tierScores: { canonical: 2.8, common: 1.4, niche: -0.8 },
    orderedLeads: {
      swatches: SHACKET_CANONICAL_LEADS,
      baseScore: 2.8,
      step: 0.1,
    },
    rules: [
      { when: { traits: ["statement"] }, tier: "common", score: 0.6 },
      {
        when: { minOrdinal: 1, families: ["soft-whites"] },
        tier: "niche",
        score: -0.8,
      },
      FORBIDDEN_REST_RULE,
    ],
  },
  blazer: {
    tierScores: { canonical: 2.1, common: 1.3, niche: -0.6 },
    rules: [
      {
        when: { traits: ["accent", "statement", "pastel"] },
        tier: "forbidden",
      },
      {
        when: { maxOrdinal: 0, families: ALL_WHITE_FAMILIES },
        tier: "forbidden",
      },
      { when: { families: ["dark-blues"] }, score: 3.4 },
    ],
  },
  suit: {
    tierScores: { canonical: 3.6, common: 1.2, niche: -1.0 },
    rules: [
      {
        when: { traits: ["statement", "pastel", "casualEarth", "accent"] },
        tier: "forbidden",
      },
      {
        when: {
          maxOrdinal: 0,
          families: ALL_WHITE_FAMILIES,
          swatches: ["Slate Blue", "Sage", "Burgundy"],
        },
        tier: "forbidden",
      },
      { when: { swatches: ["Navy", "Dark Indigo"] }, score: 3.3 },
      {
        when: {
          maxOrdinal: 0,
          families: [...TWILL_NEUTRAL_FAMILIES, "earth-greens"],
        },
        tier: "niche",
        score: -0.5,
      },
    ],
    subTierBuckets: WORK_DRESS_AND_SUIT_SUB_TIER_BUCKETS,
  },
  jacket: {
    tierScores: { canonical: 2.4, common: 1.5, niche: -0.6 },
    rules: [
      {
        when: {
          maxOrdinal: 0,
          traits: ["pastel"],
          families: ALL_WHITE_FAMILIES,
        },
        tier: "forbidden",
      },
      { when: { traits: ["statement"] }, tier: "common", score: 0.9 },
      { when: { traits: ["accent"] }, tier: "niche", score: -1.0 },
      { when: { swatches: ["Dark Brown"] }, tier: "niche", score: -0.3 },
    ],
  },
  coat: {
    tierScores: { canonical: 2.2, common: 1.2, niche: -0.8 },
    orderedLeads: {
      swatches: OVERCOAT_CANONICAL_LEADS,
      baseScore: 2.2,
      step: 0.08,
      ordinal0BaseScore: 4.8,
      ordinal0Step: 0.22,
    },
    rules: [{ when: { maxOrdinal: 0 }, tier: "forbidden" }],
  },
  "trench-coat": {
    tierScores: { canonical: 2.2, common: 1.2, niche: -0.8 },
    orderedLeads: {
      swatches: TRENCH_CANONICAL_LEADS,
      baseScore: 2.2,
      step: 0.08,
      ordinal0BaseScore: 4.8,
      ordinal0Step: 0.22,
    },
    rules: [{ when: { maxOrdinal: 0 }, tier: "forbidden" }],
  },
  belt: {
    tierScores: { canonical: 1.6, common: 1.4, niche: -0.5 },
    rules: [
      {
        when: { maxOrdinal: 0, excludeTraits: ["calfskin"] },
        tier: "forbidden",
      },
      { when: { traits: ["calfskin"] }, score: 3.5 },
      { when: { minOrdinal: 1, swatches: ["Burgundy"] }, score: 1.4 },
      {
        when: { minOrdinal: 1, swatches: ["Taupe", "Sand", "Stone", "Camel"] },
        score: 1.2,
      },
      {
        when: {
          minOrdinal: 1,
          swatches: ["Navy", "Dark Indigo", "Olive", "Khaki"],
        },
        score: 1.0,
      },
      { when: { minOrdinal: 1, swatches: ["Charcoal"] }, score: 0.8 },
    ],
    subTierBuckets: [
      { traits: ["calfskin"] },
      { swatches: ["Burgundy"] },
      { swatches: ["Taupe", "Sand", "Stone", "Camel"] },
      { swatches: ["Navy", "Dark Indigo", "Olive", "Khaki"] },
      { swatches: ["Charcoal"] },
    ],
  },
  watch: {
    tierScores: { canonical: 1.6, common: 1.2, niche: -0.5 },
    rules: [
      {
        when: {
          maxOrdinal: 0,
          tracks: ["womenswear"],
          swatches: ["Soft Gold"],
        },
        score: 4.0,
      },
      { when: { maxOrdinal: 0, swatches: ["Brushed Steel"] }, score: 3.8 },
      { when: { maxOrdinal: 0, traits: ["watchMetalBracelet"] }, score: 3.5 },
      {
        when: { maxOrdinal: 0, excludeTraits: ["watchMetalBracelet"] },
        tier: "forbidden",
      },
      { when: { minOrdinal: 1, traits: ["calfskin"] }, score: 3.0 },
      { when: { minOrdinal: 1, traits: ["watchMetalBracelet"] }, score: 1.6 },
      {
        when: { minOrdinal: 1, swatches: ["Burgundy", "Charcoal", "Navy"] },
        score: 1.2,
      },
      {
        when: {
          minOrdinal: 1,
          swatches: ["Dark Indigo", "Slate Blue", "Olive", "Sage", "Khaki"],
        },
        score: 1.0,
      },
    ],
  },
  sunglasses: {
    tierScores: { canonical: 2.8, common: 1.0 },
    rules: [
      { when: { maxOrdinal: 0, swatches: ["Tan"] }, tier: "forbidden" },
      {
        when: { maxOrdinal: 0, excludeTraits: ["sunglassesFrame"] },
        tier: "forbidden",
      },
      { when: { minOrdinal: 1, swatches: ["Tan"] }, score: 1.5 },
    ],
  },
  bag: {
    tierScores: CARRY_TIER_SCORES,
    rules: [
      ...CARRY_COMMON_RULES,
      { when: { swatches: ["Burgundy"] }, score: 1.6 },
    ],
    subTierBuckets: [
      { traits: ["calfskin"] },
      { families: ["dark-neutrals"] },
      { families: ["dark-blues"] },
      { families: ["earth-greens"] },
      { families: TWILL_NEUTRAL_FAMILIES },
    ],
  },
  tote: {
    tierScores: CARRY_TIER_SCORES,
    rules: [
      ...CARRY_COMMON_RULES,
      { when: { swatches: ["Burgundy"], traits: ["accent"] }, score: 1.6 },
    ],
    subTierBuckets: [
      { families: ["dark-blues"] },
      { traits: ["calfskin"] },
      { families: ["dark-neutrals"] },
      { families: ["earth-greens"] },
      { families: TWILL_NEUTRAL_FAMILIES },
      { traits: ["accent"] },
    ],
  },
  crossbody: {
    tierScores: CARRY_TIER_SCORES,
    rules: [
      ...CARRY_COMMON_RULES,
      { when: { swatches: ["Burgundy"], traits: ["accent"] }, score: 1.6 },
    ],
    subTierBuckets: SLING_AND_CROSSBODY_SUB_TIER_BUCKETS,
  },
  sling: {
    tierScores: CARRY_TIER_SCORES,
    rules: [
      ...CARRY_COMMON_RULES,
      { when: { swatches: ["Burgundy"] }, score: 1.6 },
    ],
    subTierBuckets: SLING_AND_CROSSBODY_SUB_TIER_BUCKETS,
  },
  clutch: {
    tierScores: { canonical: 2.6, common: 1.4, niche: -1.2 },
    rules: EVENING_PIECE_RULES,
  },
  scarf: {
    ...DEFAULT_KNIT_AND_TEE_STYLING,
    subTierBuckets: [
      { traits: ["formalSafeAccent"] },
      { families: TWILL_NEUTRAL_FAMILIES },
      { traits: ["accent"] },
      { families: ["dark-blues"] },
      { families: ["dark-neutrals"] },
    ],
  },
  tie: {
    tierScores: TIE_AND_POCKET_SQUARE_TIER_SCORES,
    rules: [
      ...TIE_AND_POCKET_SQUARE_GUARDS,
      ...TIE_AND_POCKET_SQUARE_SHARED_RULES,
    ],
    subTierBuckets: [
      { families: ["dark-blues"] },
      { traits: ["formalSafeAccent"] },
      { families: ["dark-neutrals"] },
      { families: ["shirting-blues"] },
    ],
  },
  "pocket-square": {
    tierScores: { canonical: 2.3, common: 1.5, niche: -0.8 },
    rules: [
      ...TIE_AND_POCKET_SQUARE_GUARDS,
      { when: { families: ["optic-whites"] }, score: 3.6 },
      { when: { families: ["soft-whites"] }, score: 1.5 },
      { when: { families: ["shirting-blues"] }, score: 1.4 },
      {
        when: { traits: ["pastel", "casualEarth"] },
        tier: "niche",
        score: -0.8,
      },
      { when: { swatches: ["Navy", "Black", "Burgundy", "Charcoal"] } },
      { when: {}, score: 0.7 },
    ],
  },
  "dress-socks": DEFAULT_KNIT_AND_TEE_STYLING,
  "casual-dress-socks": DEFAULT_KNIT_AND_TEE_STYLING,
  "crew-socks": DEFAULT_KNIT_AND_TEE_STYLING,
  "no-show-socks": DEFAULT_KNIT_AND_TEE_STYLING,
  "boot-socks": DEFAULT_KNIT_AND_TEE_STYLING,
};
