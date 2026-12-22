import type { GarmentType } from "../types/wardrobe";
import type { AccentHueFamily, ShoppabilityTier } from "./garmentCoaching";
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
  "Pine Green",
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

/** Declarative swatch properties interpreted by `src/lib/seeding/shoppability.ts`. */
export type SwatchTrait =
  | "statement"
  | "accent"
  | "pastel"
  | "casualEarth"
  | "casualEarthSuede"
  | "formalSafeAccent"
  | "calfskin"
  | "strictLeather"
  | "watchCaseAllowed"
  | "sunglassesFrame"
  | "footwearLeadBlocked";

/**
 * Declarative predicate over `(RetailColorFamily, swatchName, traits, ordinal)`.
 * Positive fields (`families`, `swatches`, `traits`) combine with OR; ordinal
 * bounds and exclusions (`excludeSwatches`, `excludeTraits`) combine with AND.
 */
export interface ShoppabilityMatcher {
  readonly families?: readonly RetailColorFamily[];
  readonly swatches?: readonly string[];
  readonly traits?: readonly SwatchTrait[];
  readonly excludeTraits?: readonly SwatchTrait[];
  readonly excludeSwatches?: readonly string[];
  readonly minOrdinal?: number;
  readonly maxOrdinal?: number;
}

/**
 * Bucket matcher for `subTierBuckets`, where array index equals `subTier`.
 * `secondaryAccent: true` matches the active palette's `accents[1] ?? accents[0]`
 * (used by polo so its subTier stays palette-relative).
 */
export interface SubTierMatcher extends ShoppabilityMatcher {
  readonly secondaryAccent?: true;
}

export type ShoppabilityRule =
  | {
      readonly when: ShoppabilityMatcher;
      readonly tier: "forbidden";
    }
  | {
      readonly when: ShoppabilityMatcher;
      readonly tier: Exclude<ShoppabilityTier, "forbidden">;
      readonly score: number;
      readonly ordinal0Score?: number;
    };

export type DefaultShoppabilityEvaluation =
  | { readonly tier: "forbidden" }
  | {
      readonly tier: Exclude<ShoppabilityTier, "forbidden">;
      readonly score: number;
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
}

export interface GarmentShoppabilityProfile {
  readonly orderedLeads?: OrderedLeadsConfig;
  readonly rules: readonly ShoppabilityRule[];
  readonly defaultEvaluation: DefaultShoppabilityEvaluation;
  readonly subTierBuckets?: readonly SubTierMatcher[];
  readonly accentHueFit?: Readonly<Record<AccentHueFamily, ShoppabilityTier>>;
  readonly repeatable?: GarmentRepeatableConfig;
}

const FORBIDDEN_DEFAULT: DefaultShoppabilityEvaluation = {
  tier: "forbidden",
};

const TWILL_NEUTRAL_FAMILIES: readonly RetailColorFamily[] = [
  "knit-light-grays",
  "woven-light-neutrals",
];

const DARK_ANCHOR_FAMILIES: readonly RetailColorFamily[] = [
  "dark-blues",
  "dark-neutrals",
];

const BOTTOM_FORBIDDEN_RULE: ShoppabilityRule = {
  when: { traits: ["accent", "statement", "pastel"] },
  tier: "forbidden",
};

const LOUNGE_FORBIDDEN_RULE: ShoppabilityRule = {
  when: { families: ["leather-browns", "whites"], swatches: ["Sky Blue"] },
  tier: "forbidden",
};

const STRICT_LEATHER_BOOT_AND_BELT_PROFILE: GarmentShoppabilityProfile = {
  rules: [
    { when: { traits: ["calfskin"] }, tier: "canonical", score: 3.5 },
    { when: { traits: ["strictLeather"] }, tier: "canonical", score: 1.6 },
  ],
  defaultEvaluation: FORBIDDEN_DEFAULT,
};

const FORMAL_SHOE_PROFILE: GarmentShoppabilityProfile = {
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
  ],
  defaultEvaluation: FORBIDDEN_DEFAULT,
};

const SOFT_SHOE_PROFILE: GarmentShoppabilityProfile = {
  rules: [
    { when: { traits: ["footwearLeadBlocked"] }, tier: "forbidden" },
    {
      when: { traits: ["accent"], maxOrdinal: 0 },
      tier: "forbidden",
    },
    {
      when: {
        traits: ["accent"],
        minOrdinal: 1,
        excludeSwatches: ["Burgundy"],
      },
      tier: "forbidden",
    },
    {
      when: { traits: ["accent"], minOrdinal: 1 },
      tier: "common",
      score: 0.9,
    },
    {
      when: { maxOrdinal: 0, traits: ["calfskin"] },
      tier: "canonical",
      score: 4.2,
    },
    {
      when: {
        maxOrdinal: 0,
        families: TWILL_NEUTRAL_FAMILIES,
        swatches: ["Tan"],
        excludeTraits: ["casualEarthSuede"],
      },
      tier: "canonical",
      score: 1.6,
    },
    { when: { maxOrdinal: 0 }, tier: "forbidden" },
    {
      when: {
        families: TWILL_NEUTRAL_FAMILIES,
        traits: ["strictLeather"],
      },
      tier: "canonical",
      score: 1.8,
    },
  ],
  defaultEvaluation: FORBIDDEN_DEFAULT,
};

const EVENING_PIECE_RULES: readonly ShoppabilityRule[] = [
  {
    when: { traits: ["statement", "pastel", "casualEarth"] },
    tier: "forbidden",
  },
  { when: { traits: ["formalSafeAccent"] }, tier: "canonical", score: 2.6 },
  { when: { families: ["dark-blues"] }, tier: "canonical", score: 2.5 },
  { when: { families: ["dark-neutrals"] }, tier: "canonical", score: 2.4 },
];

const CARRY_COMMON_RULES: readonly ShoppabilityRule[] = [
  {
    when: { families: ["whites"], traits: ["pastel"] },
    tier: "niche",
    score: -1.0,
  },
  {
    when: {
      traits: ["calfskin"],
      families: ["dark-blues", "dark-neutrals", "earth-greens"],
      swatches: ["Taupe", "Stone", "Khaki", "Camel"],
    },
    tier: "canonical",
    score: 2.3,
  },
];

const SLING_AND_CROSSBODY_SUB_TIER_BUCKETS: readonly SubTierMatcher[] = [
  { families: ["dark-neutrals"] },
  { traits: ["calfskin"] },
  { families: ["earth-greens"] },
  { families: ["dark-blues"] },
  { families: TWILL_NEUTRAL_FAMILIES },
  { traits: ["accent"] },
];

const CHINOS_AND_SHORTS_PROFILE: GarmentShoppabilityProfile = {
  rules: [
    BOTTOM_FORBIDDEN_RULE,
    {
      when: { swatches: ["Dark Brown"], families: ["whites"] },
      tier: "forbidden",
    },
    {
      when: { families: TWILL_NEUTRAL_FAMILIES },
      tier: "canonical",
      score: 2.8,
    },
    {
      when: { families: ["earth-greens"], swatches: ["Tan"] },
      tier: "canonical",
      score: 2.4,
    },
    { when: { families: ["dark-blues"] }, tier: "canonical", score: 2.1 },
    { when: { families: ["dark-neutrals"] }, tier: "common", score: 1.3 },
  ],
  defaultEvaluation: { tier: "niche", score: -0.9 },
};

const TROUSERS_AND_SKIRT_PROFILE: GarmentShoppabilityProfile = {
  rules: [
    BOTTOM_FORBIDDEN_RULE,
    { when: { families: ["whites"] }, tier: "forbidden" },
    {
      when: { families: ["dark-neutrals"] },
      tier: "canonical",
      score: 2.3,
      ordinal0Score: 3.5,
    },
    { when: { families: ["dark-blues"] }, tier: "canonical", score: 2.6 },
    {
      when: { families: [...TWILL_NEUTRAL_FAMILIES, "earth-greens"] },
      tier: "common",
      score: 1.6,
    },
  ],
  defaultEvaluation: { tier: "niche", score: -0.8 },
};

const DEFAULT_KNIT_AND_TEE_RULES: readonly ShoppabilityRule[] = [
  { when: { swatches: ["Dark Brown"] }, tier: "niche", score: -1.0 },
];

const DEFAULT_KNIT_AND_TEE_PROFILE: GarmentShoppabilityProfile = {
  rules: DEFAULT_KNIT_AND_TEE_RULES,
  defaultEvaluation: { tier: "canonical", score: 2.1 },
};

const BASE_TEE_COMMON_FAMILIES: readonly RetailColorFamily[] = [
  "woven-light-neutrals",
  "purple",
  "teal",
  "pink-rose",
  "earth-accents",
  "citrus",
  "accent-greens",
  "bright-blues",
];

const BASE_TEE_CANONICAL_NON_WHITE_FAMILIES: readonly RetailColorFamily[] = [
  "knit-light-grays",
  "dark-blues",
  "dark-neutrals",
  "earth-greens",
  "shirting-blues",
  "wine",
];

const BASE_TEE_RULES: readonly ShoppabilityRule[] = [
  { when: { families: ["leather-browns"] }, tier: "niche", score: -1.0 },
  {
    when: { families: ["whites"] },
    tier: "canonical",
    score: 2.1,
    ordinal0Score: 3.4,
  },
  {
    when: { families: BASE_TEE_CANONICAL_NON_WHITE_FAMILIES },
    tier: "canonical",
    score: 2.1,
  },
  {
    when: { families: BASE_TEE_COMMON_FAMILIES },
    tier: "common",
    score: 1.1,
  },
];

const BASE_TEE_REPEATABLE: GarmentRepeatableConfig = {
  maxCopiesPerSwatch: 2,
};

const CREWNECK_TEE_SUB_TIER_BUCKETS: readonly SubTierMatcher[] = [
  { families: ["whites"] },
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
  { families: ["whites"] },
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

const LONG_TEE_AND_TANK_PROFILE: GarmentShoppabilityProfile = {
  rules: BASE_TEE_RULES,
  defaultEvaluation: { tier: "common", score: 1.1 },
  subTierBuckets: LONG_TEE_AND_TANK_SUB_TIER_BUCKETS,
  repeatable: BASE_TEE_REPEATABLE,
};

const HOODIE_AND_SWEATSHIRT_PROFILE: GarmentShoppabilityProfile = {
  rules: [
    { when: { families: ["leather-browns"] }, tier: "niche", score: -1.0 },
    { when: { families: ["whites"] }, tier: "niche", score: -1.2 },
    {
      when: { families: ["shirting-blues"], excludeTraits: ["pastel"] },
      tier: "common",
      score: 1.1,
    },
  ],
  defaultEvaluation: { tier: "canonical", score: 2.3 },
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

const COLLARED_SHIRT_PROFILE: GarmentShoppabilityProfile = {
  rules: [
    {
      when: { traits: ["statement"], families: ["leather-browns"] },
      tier: "forbidden",
    },
    {
      when: { families: ["whites"] },
      tier: "canonical",
      score: 2.6,
      ordinal0Score: 3.6,
    },
    { when: { families: ["shirting-blues"] }, tier: "canonical", score: 3.0 },
    {
      when: { families: [...TWILL_NEUTRAL_FAMILIES, "earth-greens"] },
      tier: "common",
      score: 1.5,
    },
    {
      when: { traits: ["accent"], minOrdinal: 2 },
      tier: "common",
      score: 1.1,
    },
  ],
  defaultEvaluation: { tier: "niche", score: -0.6 },
};

const TIE_AND_POCKET_SQUARE_SHARED_RULES: readonly ShoppabilityRule[] = [
  {
    when: {
      traits: ["formalSafeAccent"],
      families: DARK_ANCHOR_FAMILIES,
    },
    tier: "canonical",
    score: 2.3,
  },
  { when: { families: ["shirting-blues"] }, tier: "common", score: 1.4 },
  {
    when: { traits: ["pastel", "casualEarth"] },
    tier: "niche",
    score: -0.8,
  },
];

const TIE_AND_POCKET_SQUARE_GUARDS: readonly ShoppabilityRule[] = [
  { when: { traits: ["statement"] }, tier: "forbidden" },
  {
    when: { maxOrdinal: 1, traits: ["pastel", "casualEarth"] },
    tier: "forbidden",
  },
];

/**
 * Accent hue-family retail fit tiers per garment type. Flannels are almost
 * always plaids stocked in wine/red, green, teal, and blue families — a solid
 * plum flannel is a rare retail find. Green shirting (sage/olive/forest
 * greens) is mainstream flannel retail, while solid teal flannels are rare,
 * so the green/teal family splits: teal flannel demotes to niche and teal
 * henley drops to common. Linen camp / short-sleeve shirts skew blue, teal,
 * sage, and earth. Pink pastels and corals are standard warm-weather retail
 * on camp/linen shirts and polos but rare as pink/coral henleys and solid
 * pink/coral flannels, which is why `pink-rose` splits from purple. Plum (and
 * purple generally) stays canonical retail stock on knitwear, tees, and
 * dresses, which is exactly why those types sit outside this table.
 */
const FLANNEL_ACCENT_HUE_FIT: Readonly<
  Record<AccentHueFamily, ShoppabilityTier>
> = {
  wine: "canonical",
  "pink-rose": "niche",
  purple: "niche",
  green: "common",
  teal: "niche",
  blue: "common",
  earth: "common",
  citrus: "niche",
};

const SHORT_SLEEVE_SHIRT_ACCENT_HUE_FIT: Readonly<
  Record<AccentHueFamily, ShoppabilityTier>
> = {
  blue: "canonical",
  green: "canonical",
  teal: "canonical",
  wine: "common",
  "pink-rose": "common",
  purple: "niche",
  earth: "common",
  citrus: "common",
};

const POLO_ACCENT_HUE_FIT: Readonly<Record<AccentHueFamily, ShoppabilityTier>> =
  {
    green: "canonical",
    teal: "canonical",
    blue: "canonical",
    earth: "common",
    citrus: "common",
    wine: "common",
    "pink-rose": "common",
    purple: "common",
  };

const HENLEY_ACCENT_HUE_FIT: Readonly<
  Record<AccentHueFamily, ShoppabilityTier>
> = {
  green: "canonical",
  teal: "common",
  blue: "canonical",
  earth: "common",
  citrus: "common",
  wine: "common",
  "pink-rose": "niche",
  purple: "common",
};

/**
 * Authoritative declarative shoppability and subTier profile for all 59
 * `GarmentType` values, interpreted purely by `src/lib/seeding/shoppability.ts`.
 */
export const SHOPPABILITY_PROFILES_BY_GARMENT_TYPE: Readonly<
  Record<GarmentType, GarmentShoppabilityProfile>
> = {
  jeans: {
    rules: [
      BOTTOM_FORBIDDEN_RULE,
      {
        when: { families: ["leather-browns", "earth-greens"] },
        tier: "forbidden",
      },
      {
        when: { families: ["dark-blues"] },
        tier: "canonical",
        score: 2.5,
        ordinal0Score: 4.2,
      },
      {
        when: { swatches: ["Black", "Charcoal"] },
        tier: "canonical",
        score: 2.5,
      },
      {
        when: { swatches: ["Chocolate Brown", "Espresso"] },
        tier: "common",
        score: 1.5,
      },
      {
        when: {
          minOrdinal: 2,
          families: ["whites"],
          swatches: ["Stone", "Light Gray", "Sand", "Taupe"],
        },
        tier: "common",
        score: 1.3,
      },
      {
        when: {
          maxOrdinal: 1,
          families: ["whites"],
          swatches: ["Stone", "Light Gray", "Sand", "Taupe"],
        },
        tier: "niche",
        score: -0.8,
      },
    ],
    defaultEvaluation: FORBIDDEN_DEFAULT,
    subTierBuckets: [
      { families: ["dark-blues"] },
      { swatches: ["Charcoal", "Black"] },
      { swatches: ["Chocolate Brown", "Espresso"] },
      { families: TWILL_NEUTRAL_FAMILIES },
      { families: ["whites"] },
    ],
  },
  chinos: CHINOS_AND_SHORTS_PROFILE,
  shorts: CHINOS_AND_SHORTS_PROFILE,
  trousers: TROUSERS_AND_SKIRT_PROFILE,
  "midi-skirt": TROUSERS_AND_SKIRT_PROFILE,
  "lounge-shorts": {
    rules: [
      BOTTOM_FORBIDDEN_RULE,
      LOUNGE_FORBIDDEN_RULE,
      // #116: Stone reads as heathered French terry on warm-weather shorts,
      // joining knit-light-grays in canonical while joggers defer Stone to woven common.
      {
        when: {
          families: [
            "knit-light-grays",
            "dark-neutrals",
            "dark-blues",
            "earth-greens",
          ],
          swatches: ["Stone"],
        },
        tier: "canonical",
        score: 2.2,
      },
      {
        when: { families: TWILL_NEUTRAL_FAMILIES },
        tier: "common",
        score: 1.3,
      },
    ],
    defaultEvaluation: { tier: "niche", score: -0.5 },
    subTierBuckets: [
      { families: ["knit-light-grays"], swatches: ["Stone"] },
      { families: ["dark-blues"] },
      { families: ["dark-neutrals"] },
      { families: ["earth-greens"] },
      { families: TWILL_NEUTRAL_FAMILIES },
    ],
  },
  joggers: {
    rules: [
      BOTTOM_FORBIDDEN_RULE,
      LOUNGE_FORBIDDEN_RULE,
      {
        when: {
          families: [
            "knit-light-grays",
            "dark-neutrals",
            "dark-blues",
            "earth-greens",
          ],
        },
        tier: "canonical",
        score: 2.2,
      },
      {
        when: { families: TWILL_NEUTRAL_FAMILIES },
        tier: "common",
        score: 1.3,
      },
    ],
    defaultEvaluation: { tier: "niche", score: -0.5 },
    subTierBuckets: [
      { families: ["dark-neutrals"] },
      { families: ["knit-light-grays"] },
      { families: ["dark-blues"] },
      { families: ["earth-greens"] },
      { families: TWILL_NEUTRAL_FAMILIES },
    ],
  },
  leggings: {
    rules: [
      BOTTOM_FORBIDDEN_RULE,
      LOUNGE_FORBIDDEN_RULE,
      {
        when: { families: DARK_ANCHOR_FAMILIES },
        tier: "canonical",
        score: 2.8,
      },
      {
        when: { families: ["earth-greens"], swatches: ["Taupe", "Pewter"] },
        tier: "common",
        score: 1.5,
      },
    ],
    defaultEvaluation: { tier: "niche", score: -0.5 },
    subTierBuckets: [
      { families: ["dark-neutrals"] },
      { families: ["dark-blues"] },
      { families: ["earth-greens"] },
      { families: TWILL_NEUTRAL_FAMILIES },
    ],
  },
  "day-dress": {
    rules: [
      { when: { families: ["leather-browns"] }, tier: "niche", score: -1.0 },
      { when: { families: ["dark-neutrals"] }, tier: "common", score: 1.2 },
    ],
    defaultEvaluation: { tier: "canonical", score: 2.3 },
    subTierBuckets: [
      { families: ["dark-blues"] },
      { traits: ["accent"], excludeTraits: ["statement"] },
      { traits: ["statement"] },
      { families: ["earth-greens"] },
      { families: TWILL_NEUTRAL_FAMILIES },
    ],
  },
  "work-dress": {
    rules: [
      {
        when: { traits: ["pastel", "statement"], families: ["whites"] },
        tier: "niche",
        score: -1.2,
      },
      { when: { swatches: ["Dark Brown"] }, tier: "niche", score: -1.0 },
    ],
    defaultEvaluation: { tier: "canonical", score: 2.2 },
    subTierBuckets: WORK_DRESS_AND_SUIT_SUB_TIER_BUCKETS,
  },
  "formal-dress": {
    rules: EVENING_PIECE_RULES,
    defaultEvaluation: { tier: "niche", score: -1.2 },
    subTierBuckets: [
      { traits: ["formalSafeAccent"] },
      { families: ["dark-neutrals"] },
      { families: ["dark-blues"] },
    ],
  },
  sneakers: {
    rules: [
      { when: { traits: ["footwearLeadBlocked"] }, tier: "forbidden" },
      {
        when: { families: ["whites"] },
        tier: "canonical",
        score: 2.2,
        ordinal0Score: 4.8,
      },
      {
        when: { families: TWILL_NEUTRAL_FAMILIES },
        tier: "canonical",
        score: 2.3,
      },
      {
        when: { families: DARK_ANCHOR_FAMILIES, traits: ["calfskin"] },
        tier: "common",
        score: 1.0,
      },
      { when: { traits: ["statement"] }, tier: "common", score: 0.7 },
    ],
    defaultEvaluation: { tier: "niche", score: -0.6 },
  },
  boots: STRICT_LEATHER_BOOT_AND_BELT_PROFILE,
  loafers: SOFT_SHOE_PROFILE,
  flats: SOFT_SHOE_PROFILE,
  sandals: SOFT_SHOE_PROFILE,
  "dress-shoes": FORMAL_SHOE_PROFILE,
  oxfords: FORMAL_SHOE_PROFILE,
  heels: {
    rules: [
      { when: { traits: ["calfskin"] }, tier: "canonical", score: 3.2 },
      { when: { traits: ["strictLeather"] }, tier: "canonical", score: 1.6 },
      {
        when: {
          minOrdinal: 1,
          families: TWILL_NEUTRAL_FAMILIES,
          excludeTraits: ["footwearLeadBlocked"],
        },
        tier: "common",
        score: 1.0,
      },
    ],
    defaultEvaluation: FORBIDDEN_DEFAULT,
  },
  "crewneck-tee": {
    rules: BASE_TEE_RULES,
    defaultEvaluation: { tier: "common", score: 1.1 },
    subTierBuckets: CREWNECK_TEE_SUB_TIER_BUCKETS,
    repeatable: BASE_TEE_REPEATABLE,
  },
  "long-sleeve-tee": LONG_TEE_AND_TANK_PROFILE,
  "tank-top": LONG_TEE_AND_TANK_PROFILE,
  "knit-top": {
    ...DEFAULT_KNIT_AND_TEE_PROFILE,
    subTierBuckets: [
      { families: ["whites"] },
      { families: TWILL_NEUTRAL_FAMILIES },
      { families: ["dark-blues"] },
      { traits: ["accent"] },
      { families: ["earth-greens"] },
      { families: ["dark-neutrals"] },
    ],
  },
  henley: {
    ...DEFAULT_KNIT_AND_TEE_PROFILE,
    accentHueFit: HENLEY_ACCENT_HUE_FIT,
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
  ocbd: COLLARED_SHIRT_PROFILE,
  "button-down": COLLARED_SHIRT_PROFILE,
  blouse: {
    ...DEFAULT_KNIT_AND_TEE_PROFILE,
    subTierBuckets: [
      { families: ["whites"] },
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
    rules: [
      { when: { traits: ["statement"] }, tier: "forbidden" },
      {
        when: { maxOrdinal: 0, traits: ["pastel", "casualEarth"] },
        tier: "forbidden",
      },
      { when: { families: ["leather-browns"] }, tier: "niche", score: -1.0 },
      { when: { families: ["whites"] }, tier: "niche", score: -1.2 },
    ],
    defaultEvaluation: { tier: "canonical", score: 2.2 },
    subTierBuckets: KNIT_LAYER_SUB_TIER_BUCKETS,
    accentHueFit: FLANNEL_ACCENT_HUE_FIT,
  },
  "short-sleeve-shirt": {
    ...DEFAULT_KNIT_AND_TEE_PROFILE,
    accentHueFit: SHORT_SLEEVE_SHIRT_ACCENT_HUE_FIT,
    subTierBuckets: [
      { families: ["whites"] },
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
    ...DEFAULT_KNIT_AND_TEE_PROFILE,
    accentHueFit: POLO_ACCENT_HUE_FIT,
    subTierBuckets: [
      { families: ["dark-blues"] },
      { families: ["whites"] },
      { secondaryAccent: true },
      { traits: ["accent"] },
      { families: TWILL_NEUTRAL_FAMILIES },
      { families: ["earth-greens"] },
      { families: ["shirting-blues"] },
    ],
  },
  "dress-shirt": {
    rules: [
      { when: { families: ["whites"] }, tier: "canonical", score: 3.6 },
      { when: { families: ["shirting-blues"] }, tier: "canonical", score: 2.4 },
      {
        when: {
          swatches: ["Light Gray", "Stone", "Warm Gray", "Sand", "Oatmeal"],
        },
        tier: "common",
        score: 0.8,
      },
    ],
    defaultEvaluation: FORBIDDEN_DEFAULT,
  },
  turtleneck: {
    ...DEFAULT_KNIT_AND_TEE_PROFILE,
    subTierBuckets: KNIT_LAYER_SUB_TIER_BUCKETS,
  },
  hoodie: HOODIE_AND_SWEATSHIRT_PROFILE,
  sweatshirt: HOODIE_AND_SWEATSHIRT_PROFILE,
  sweater: {
    rules: [
      { when: { families: ["leather-browns"] }, tier: "niche", score: -0.9 },
      { when: { families: ["whites"] }, tier: "common", score: 0.9 },
    ],
    defaultEvaluation: { tier: "canonical", score: 2.3 },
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
    rules: [
      { when: { traits: ["statement"] }, tier: "forbidden" },
      { when: { maxOrdinal: 0, traits: ["pastel"] }, tier: "forbidden" },
      { when: { families: ["leather-browns"] }, tier: "niche", score: -1.0 },
      { when: { families: ["whites"] }, tier: "niche", score: -1.2 },
      { when: { families: ["shirting-blues"] }, tier: "common", score: 1.0 },
    ],
    defaultEvaluation: { tier: "canonical", score: 2.2 },
    subTierBuckets: KNIT_LAYER_SUB_TIER_BUCKETS,
  },
  cardigan: {
    rules: [
      { when: { families: ["leather-browns"] }, tier: "niche", score: -0.9 },
      { when: { families: ["whites"] }, tier: "common", score: 0.9 },
      {
        when: { families: ["shirting-blues"], excludeTraits: ["pastel"] },
        tier: "common",
        score: 1.1,
      },
    ],
    defaultEvaluation: { tier: "canonical", score: 2.3 },
    subTierBuckets: KNIT_LAYER_SUB_TIER_BUCKETS,
  },
  overshirt: {
    orderedLeads: {
      swatches: SHACKET_CANONICAL_LEADS,
      baseScore: 2.8,
      step: 0.1,
    },
    rules: [
      { when: { traits: ["statement"] }, tier: "common", score: 0.6 },
      {
        when: { minOrdinal: 1, families: ["whites"] },
        tier: "niche",
        score: -0.8,
      },
    ],
    defaultEvaluation: FORBIDDEN_DEFAULT,
  },
  blazer: {
    rules: [
      {
        when: {
          traits: ["accent", "statement", "pastel"],
          families: ["whites"],
        },
        tier: "forbidden",
      },
      { when: { families: ["dark-blues"] }, tier: "canonical", score: 3.4 },
      {
        when: {
          families: [
            ...DARK_ANCHOR_FAMILIES,
            ...TWILL_NEUTRAL_FAMILIES,
            "earth-greens",
          ],
        },
        tier: "canonical",
        score: 2.1,
      },
    ],
    defaultEvaluation: { tier: "niche", score: -0.6 },
  },
  suit: {
    rules: [
      {
        when: { traits: ["statement", "pastel", "casualEarth", "accent"] },
        tier: "forbidden",
      },
      { when: { families: ["dark-neutrals"] }, tier: "canonical", score: 3.6 },
      {
        when: { swatches: ["Navy", "Dark Indigo"] },
        tier: "canonical",
        score: 3.3,
      },
      {
        when: {
          maxOrdinal: 0,
          families: [...TWILL_NEUTRAL_FAMILIES, "earth-greens"],
          swatches: ["Slate Blue"],
        },
        tier: "niche",
        score: -0.5,
      },
      {
        when: {
          minOrdinal: 1,
          families: [...TWILL_NEUTRAL_FAMILIES, "earth-greens"],
          swatches: ["Slate Blue"],
        },
        tier: "common",
        score: 1.2,
      },
    ],
    defaultEvaluation: { tier: "niche", score: -1.0 },
    subTierBuckets: WORK_DRESS_AND_SUIT_SUB_TIER_BUCKETS,
  },
  jacket: {
    rules: [
      { when: { traits: ["pastel"], families: ["whites"] }, tier: "forbidden" },
      { when: { traits: ["statement"] }, tier: "common", score: 0.9 },
      { when: { traits: ["accent"] }, tier: "niche", score: -1.0 },
      { when: { swatches: ["Dark Brown"] }, tier: "niche", score: -0.3 },
      {
        when: {
          families: ["earth-greens", ...DARK_ANCHOR_FAMILIES],
          swatches: ["Taupe", "Khaki", "Stone", "Tan", "Camel"],
        },
        tier: "canonical",
        score: 2.4,
      },
      {
        when: { families: TWILL_NEUTRAL_FAMILIES },
        tier: "common",
        score: 1.5,
      },
    ],
    defaultEvaluation: { tier: "niche", score: -0.6 },
  },
  coat: {
    orderedLeads: {
      swatches: OVERCOAT_CANONICAL_LEADS,
      baseScore: 2.2,
      step: 0.08,
      ordinal0BaseScore: 4.8,
      ordinal0Step: 0.22,
    },
    rules: [],
    defaultEvaluation: FORBIDDEN_DEFAULT,
  },
  "trench-coat": {
    orderedLeads: {
      swatches: TRENCH_CANONICAL_LEADS,
      baseScore: 2.2,
      step: 0.08,
      ordinal0BaseScore: 4.8,
      ordinal0Step: 0.22,
    },
    rules: [],
    defaultEvaluation: FORBIDDEN_DEFAULT,
  },
  belt: STRICT_LEATHER_BOOT_AND_BELT_PROFILE,
  watch: {
    rules: [
      {
        when: { maxOrdinal: 0, traits: ["calfskin"] },
        tier: "canonical",
        score: 3.5,
      },
      {
        when: { maxOrdinal: 0, traits: ["strictLeather"] },
        tier: "canonical",
        score: 1.6,
      },
      { when: { maxOrdinal: 0 }, tier: "forbidden" },
      { when: { traits: ["calfskin"] }, tier: "canonical", score: 2.4 },
      {
        when: { traits: ["watchCaseAllowed"] },
        tier: "canonical",
        score: 1.6,
      },
    ],
    defaultEvaluation: FORBIDDEN_DEFAULT,
  },
  sunglasses: {
    rules: [
      {
        when: { traits: ["sunglassesFrame"], excludeSwatches: ["Tan"] },
        tier: "canonical",
        score: 2.8,
      },
      { when: { traits: ["sunglassesFrame"] }, tier: "canonical", score: 1.5 },
    ],
    defaultEvaluation: FORBIDDEN_DEFAULT,
  },
  bag: {
    rules: [
      ...CARRY_COMMON_RULES,
      { when: { swatches: ["Burgundy"] }, tier: "common", score: 1.6 },
    ],
    defaultEvaluation: { tier: "common", score: 0.6 },
    subTierBuckets: [
      { traits: ["calfskin"] },
      { families: ["dark-neutrals"] },
      { families: ["dark-blues"] },
      { families: ["earth-greens"] },
      { families: TWILL_NEUTRAL_FAMILIES },
    ],
  },
  tote: {
    rules: [
      ...CARRY_COMMON_RULES,
      {
        when: { swatches: ["Burgundy"], traits: ["accent"] },
        tier: "common",
        score: 1.6,
      },
    ],
    defaultEvaluation: { tier: "common", score: 0.6 },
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
    rules: [
      ...CARRY_COMMON_RULES,
      {
        when: { swatches: ["Burgundy"], traits: ["accent"] },
        tier: "common",
        score: 1.6,
      },
    ],
    defaultEvaluation: { tier: "common", score: 0.6 },
    subTierBuckets: SLING_AND_CROSSBODY_SUB_TIER_BUCKETS,
  },
  sling: {
    rules: [
      ...CARRY_COMMON_RULES,
      { when: { swatches: ["Burgundy"] }, tier: "common", score: 1.6 },
    ],
    defaultEvaluation: { tier: "common", score: 0.6 },
    subTierBuckets: SLING_AND_CROSSBODY_SUB_TIER_BUCKETS,
  },
  clutch: {
    rules: [
      ...EVENING_PIECE_RULES,
      { when: { traits: ["calfskin"] }, tier: "common", score: 1.4 },
    ],
    defaultEvaluation: { tier: "niche", score: -1.2 },
  },
  scarf: {
    ...DEFAULT_KNIT_AND_TEE_PROFILE,
    subTierBuckets: [
      { traits: ["formalSafeAccent"] },
      { families: TWILL_NEUTRAL_FAMILIES },
      { traits: ["accent"] },
      { families: ["dark-blues"] },
      { families: ["dark-neutrals"] },
    ],
  },
  tie: {
    rules: [
      ...TIE_AND_POCKET_SQUARE_GUARDS,
      ...TIE_AND_POCKET_SQUARE_SHARED_RULES,
    ],
    defaultEvaluation: { tier: "common", score: 0.7 },
    subTierBuckets: [
      { families: ["dark-blues"] },
      { traits: ["formalSafeAccent"] },
      { families: ["dark-neutrals"] },
      { families: ["shirting-blues"] },
    ],
  },
  "pocket-square": {
    rules: [
      ...TIE_AND_POCKET_SQUARE_GUARDS,
      { when: { families: ["whites"] }, tier: "canonical", score: 3.6 },
      ...TIE_AND_POCKET_SQUARE_SHARED_RULES,
    ],
    defaultEvaluation: { tier: "common", score: 0.7 },
  },
  "dress-socks": DEFAULT_KNIT_AND_TEE_PROFILE,
  "casual-dress-socks": DEFAULT_KNIT_AND_TEE_PROFILE,
  "crew-socks": DEFAULT_KNIT_AND_TEE_PROFILE,
  "no-show-socks": DEFAULT_KNIT_AND_TEE_PROFILE,
  "boot-socks": DEFAULT_KNIT_AND_TEE_PROFILE,
};
