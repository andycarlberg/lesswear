import type { GarmentType } from "../types/wardrobe";
import type { AccentHueFamily } from "./garmentCoaching";
import type { RetailColorFamily } from "./swatchCatalog";

/**
 * Unordered retail stock lists for garment classes with narrow in-store
 * color availability. Styling order lives in `src/data/garmentStyling.ts`.
 */
const OVERCOAT_STOCKED_SWATCHES: readonly string[] = [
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

const TRENCH_STOCKED_SWATCHES: readonly string[] = [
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

const SHACKET_STOCKED_SWATCHES: readonly string[] = [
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

const FORMAL_SHOE_STOCKED_SWATCHES: readonly string[] = [
  "Black",
  "Dark Brown",
  "Chocolate Brown",
  "Espresso",
  "Burgundy",
];

const VIVID_STOCKED_SWATCHES: readonly string[] = [
  "Electric Blue",
  "Hyper Magenta",
  "Bright Cyan",
  "Vivid Cobalt",
  "Acid Lime",
  "Bright Tangerine",
  "Kelly Green",
  "Sun Yellow",
];

const FORMAL_EVENING_HUE_SWATCHES: readonly string[] = [
  "Burgundy",
  "Plum",
  "Deep Teal",
  "Pine Green",
  "Forest Green",
  "Emerald",
  "Royal Blue",
  "Cobalt",
  "Crimson",
  "Violet",
];

/** Pure retail availability classification for a swatch name on a garment type. */
export type RetailAvailabilityTier =
  "canonical" | "common" | "niche" | "unavailable";

/** Material-level swatch traits interpreted by `src/lib/seeding/shoppability.ts`. */
export type RetailMaterialTrait =
  "calfskin" | "strictLeather" | "watchCaseAllowed" | "sunglassesFrame";

/**
 * Declarative predicate over `(RetailColorFamily, swatchName, materialTraits)`.
 * Positive fields (`families`, `swatches`, `traits`) combine with OR;
 * exclusions (`excludeSwatches`, `excludeTraits`) combine with AND.
 */
export interface RetailAvailabilityMatcher {
  readonly families?: readonly RetailColorFamily[];
  readonly swatches?: readonly string[];
  readonly traits?: readonly RetailMaterialTrait[];
  readonly excludeTraits?: readonly RetailMaterialTrait[];
  readonly excludeSwatches?: readonly string[];
}

export interface RetailAvailabilityRule {
  readonly when: RetailAvailabilityMatcher;
  readonly tier: RetailAvailabilityTier;
}

export interface GarmentShoppabilityProfile {
  readonly rules: readonly RetailAvailabilityRule[];
  readonly defaultTier: RetailAvailabilityTier;
  readonly accentHueFit?: Readonly<
    Record<AccentHueFamily, Exclude<RetailAvailabilityTier, "unavailable">>
  >;
}

const TWILL_NEUTRAL_FAMILIES: readonly RetailColorFamily[] = [
  "knit-light-grays",
  "woven-light-neutrals",
];

const DARK_ANCHOR_FAMILIES: readonly RetailColorFamily[] = [
  "dark-blues",
  "dark-neutrals",
];

const LOUNGE_UNAVAILABLE_RULE: RetailAvailabilityRule = {
  when: { families: ["leather-browns", "whites"], swatches: ["Sky Blue"] },
  tier: "unavailable",
};

const STRICT_LEATHER_BOOT_AND_BELT_PROFILE: GarmentShoppabilityProfile = {
  rules: [
    { when: { traits: ["calfskin", "strictLeather"] }, tier: "canonical" },
  ],
  defaultTier: "unavailable",
};

const FORMAL_SHOE_PROFILE: GarmentShoppabilityProfile = {
  rules: [
    { when: { swatches: FORMAL_SHOE_STOCKED_SWATCHES }, tier: "canonical" },
    { when: { swatches: ["Tan"] }, tier: "common" },
  ],
  defaultTier: "unavailable",
};

const SOFT_SHOE_PROFILE: GarmentShoppabilityProfile = {
  rules: [
    {
      when: {
        families: TWILL_NEUTRAL_FAMILIES,
        traits: ["calfskin", "strictLeather"],
      },
      tier: "canonical",
    },
  ],
  defaultTier: "unavailable",
};

const EVENING_PIECE_RULES: readonly RetailAvailabilityRule[] = [
  {
    when: {
      families: DARK_ANCHOR_FAMILIES,
      swatches: FORMAL_EVENING_HUE_SWATCHES,
    },
    tier: "canonical",
  },
];

const CARRY_PROFILE: GarmentShoppabilityProfile = {
  rules: [
    { when: { families: ["whites"] }, tier: "niche" },
    {
      when: {
        traits: ["calfskin"],
        families: ["dark-blues", "dark-neutrals", "earth-greens"],
        swatches: ["Taupe", "Stone", "Khaki", "Camel"],
      },
      tier: "canonical",
    },
    { when: { swatches: ["Burgundy"] }, tier: "common" },
  ],
  defaultTier: "common",
};

const CHINOS_AND_SHORTS_PROFILE: GarmentShoppabilityProfile = {
  rules: [
    { when: { swatches: ["Dark Brown"] }, tier: "unavailable" },
    { when: { families: ["whites"] }, tier: "common" },
    {
      when: {
        families: [...TWILL_NEUTRAL_FAMILIES, "earth-greens", "dark-blues"],
        swatches: ["Tan"],
      },
      tier: "canonical",
    },
    { when: { families: ["dark-neutrals"] }, tier: "common" },
  ],
  defaultTier: "niche",
};

const TROUSERS_AND_SKIRT_PROFILE: GarmentShoppabilityProfile = {
  rules: [
    { when: { families: ["whites"] }, tier: "common" },
    { when: { families: DARK_ANCHOR_FAMILIES }, tier: "canonical" },
    {
      when: { families: [...TWILL_NEUTRAL_FAMILIES, "earth-greens"] },
      tier: "common",
    },
  ],
  defaultTier: "niche",
};

const DEFAULT_KNIT_AND_TEE_PROFILE: GarmentShoppabilityProfile = {
  rules: [{ when: { swatches: ["Dark Brown"] }, tier: "niche" }],
  defaultTier: "canonical",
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

const BASE_TEE_CANONICAL_FAMILIES: readonly RetailColorFamily[] = [
  "whites",
  "knit-light-grays",
  "dark-blues",
  "dark-neutrals",
  "earth-greens",
  "shirting-blues",
  "wine",
];

const BASE_TEE_PROFILE: GarmentShoppabilityProfile = {
  rules: [
    { when: { families: ["leather-browns"] }, tier: "niche" },
    { when: { families: BASE_TEE_CANONICAL_FAMILIES }, tier: "canonical" },
    { when: { families: BASE_TEE_COMMON_FAMILIES }, tier: "common" },
  ],
  defaultTier: "common",
};

const HOODIE_AND_SWEATSHIRT_PROFILE: GarmentShoppabilityProfile = {
  rules: [
    { when: { families: ["leather-browns", "whites"] }, tier: "niche" },
    { when: { families: ["shirting-blues"] }, tier: "common" },
  ],
  defaultTier: "canonical",
};

const COLLARED_SHIRT_PROFILE: GarmentShoppabilityProfile = {
  rules: [
    { when: { families: ["leather-browns"] }, tier: "unavailable" },
    { when: { families: ["whites", "shirting-blues"] }, tier: "canonical" },
    {
      when: { families: [...TWILL_NEUTRAL_FAMILIES, "earth-greens"] },
      tier: "common",
    },
  ],
  defaultTier: "common",
};

const TIE_SHARED_RULES: readonly RetailAvailabilityRule[] = [
  {
    when: {
      families: DARK_ANCHOR_FAMILIES,
      swatches: FORMAL_EVENING_HUE_SWATCHES,
    },
    tier: "canonical",
  },
  { when: { families: ["shirting-blues"] }, tier: "common" },
];

/**
 * Hue-family retail fit tiers per garment type. Flannels stock primarily in
 * wine/red, green, and blue plaids while solid plum, teal, pink/coral, and
 * citrus flannels are rare finds. Camp/short-sleeve shirts skew blue, teal,
 * sage, and earth. Knitwear, tees, and dresses stay canonical across hues and
 * remain outside this table.
 */
const FLANNEL_ACCENT_HUE_FIT: Readonly<
  Record<AccentHueFamily, Exclude<RetailAvailabilityTier, "unavailable">>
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
  Record<AccentHueFamily, Exclude<RetailAvailabilityTier, "unavailable">>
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

const POLO_ACCENT_HUE_FIT: Readonly<
  Record<AccentHueFamily, Exclude<RetailAvailabilityTier, "unavailable">>
> = {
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
  Record<AccentHueFamily, Exclude<RetailAvailabilityTier, "unavailable">>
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
 * Single authoritative retail availability profile for all 59 `GarmentType`
 * values, interpreted purely by `src/lib/seeding/shoppability.ts`.
 */
export const SHOPPABILITY_PROFILES_BY_GARMENT_TYPE: Readonly<
  Record<GarmentType, GarmentShoppabilityProfile>
> = {
  jeans: {
    rules: [
      {
        when: { families: ["leather-browns", "earth-greens"] },
        tier: "unavailable",
      },
      {
        when: { families: ["dark-blues"], swatches: ["Black", "Charcoal"] },
        tier: "canonical",
      },
      {
        when: {
          families: ["whites"],
          swatches: [
            "Chocolate Brown",
            "Espresso",
            "Stone",
            "Light Gray",
            "Sand",
            "Taupe",
          ],
        },
        tier: "common",
      },
    ],
    defaultTier: "unavailable",
  },
  chinos: CHINOS_AND_SHORTS_PROFILE,
  shorts: CHINOS_AND_SHORTS_PROFILE,
  trousers: TROUSERS_AND_SKIRT_PROFILE,
  "midi-skirt": TROUSERS_AND_SKIRT_PROFILE,
  "lounge-shorts": {
    rules: [
      LOUNGE_UNAVAILABLE_RULE,
      // #116: Stone reads as heathered French terry on warm-weather shorts,
      // joining knit-light-grays in canonical while joggers keep Stone woven common.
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
      },
      { when: { families: TWILL_NEUTRAL_FAMILIES }, tier: "common" },
    ],
    defaultTier: "niche",
  },
  joggers: {
    rules: [
      LOUNGE_UNAVAILABLE_RULE,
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
      },
      { when: { families: TWILL_NEUTRAL_FAMILIES }, tier: "common" },
    ],
    defaultTier: "niche",
  },
  leggings: {
    rules: [
      LOUNGE_UNAVAILABLE_RULE,
      { when: { families: DARK_ANCHOR_FAMILIES }, tier: "canonical" },
      {
        when: { families: ["earth-greens"], swatches: ["Taupe", "Pewter"] },
        tier: "common",
      },
    ],
    defaultTier: "niche",
  },
  "day-dress": {
    rules: [
      { when: { families: ["leather-browns"] }, tier: "niche" },
      { when: { families: ["dark-neutrals"] }, tier: "common" },
    ],
    defaultTier: "canonical",
  },
  "work-dress": {
    rules: [
      {
        when: { families: ["whites"], swatches: ["Dark Brown"] },
        tier: "niche",
      },
    ],
    defaultTier: "canonical",
  },
  "formal-dress": {
    rules: EVENING_PIECE_RULES,
    defaultTier: "niche",
  },
  sneakers: {
    rules: [
      {
        when: { families: ["whites", ...TWILL_NEUTRAL_FAMILIES] },
        tier: "canonical",
      },
      {
        when: {
          families: DARK_ANCHOR_FAMILIES,
          traits: ["calfskin"],
          swatches: VIVID_STOCKED_SWATCHES,
        },
        tier: "common",
      },
    ],
    defaultTier: "niche",
  },
  boots: STRICT_LEATHER_BOOT_AND_BELT_PROFILE,
  loafers: SOFT_SHOE_PROFILE,
  flats: SOFT_SHOE_PROFILE,
  sandals: SOFT_SHOE_PROFILE,
  "dress-shoes": FORMAL_SHOE_PROFILE,
  oxfords: FORMAL_SHOE_PROFILE,
  heels: {
    rules: [
      { when: { traits: ["calfskin", "strictLeather"] }, tier: "canonical" },
      { when: { families: TWILL_NEUTRAL_FAMILIES }, tier: "common" },
    ],
    defaultTier: "unavailable",
  },
  "crewneck-tee": BASE_TEE_PROFILE,
  "long-sleeve-tee": BASE_TEE_PROFILE,
  "tank-top": BASE_TEE_PROFILE,
  "knit-top": DEFAULT_KNIT_AND_TEE_PROFILE,
  henley: {
    ...DEFAULT_KNIT_AND_TEE_PROFILE,
    accentHueFit: HENLEY_ACCENT_HUE_FIT,
  },
  ocbd: COLLARED_SHIRT_PROFILE,
  "button-down": COLLARED_SHIRT_PROFILE,
  blouse: DEFAULT_KNIT_AND_TEE_PROFILE,
  flannel: {
    rules: [
      { when: { families: ["leather-browns", "whites"] }, tier: "niche" },
    ],
    defaultTier: "canonical",
    accentHueFit: FLANNEL_ACCENT_HUE_FIT,
  },
  "short-sleeve-shirt": {
    ...DEFAULT_KNIT_AND_TEE_PROFILE,
    accentHueFit: SHORT_SLEEVE_SHIRT_ACCENT_HUE_FIT,
  },
  polo: {
    ...DEFAULT_KNIT_AND_TEE_PROFILE,
    accentHueFit: POLO_ACCENT_HUE_FIT,
  },
  "dress-shirt": {
    rules: [
      { when: { families: ["whites", "shirting-blues"] }, tier: "canonical" },
      {
        when: {
          swatches: ["Light Gray", "Stone", "Warm Gray", "Sand", "Oatmeal"],
        },
        tier: "common",
      },
    ],
    defaultTier: "unavailable",
  },
  turtleneck: DEFAULT_KNIT_AND_TEE_PROFILE,
  hoodie: HOODIE_AND_SWEATSHIRT_PROFILE,
  sweatshirt: HOODIE_AND_SWEATSHIRT_PROFILE,
  sweater: {
    rules: [
      { when: { families: ["leather-browns"] }, tier: "niche" },
      { when: { families: ["whites"] }, tier: "common" },
    ],
    defaultTier: "canonical",
  },
  "quarter-zip": HOODIE_AND_SWEATSHIRT_PROFILE,
  cardigan: {
    rules: [
      { when: { families: ["leather-browns"] }, tier: "niche" },
      { when: { families: ["whites", "shirting-blues"] }, tier: "common" },
    ],
    defaultTier: "canonical",
  },
  overshirt: {
    rules: [
      { when: { swatches: SHACKET_STOCKED_SWATCHES }, tier: "canonical" },
      { when: { swatches: VIVID_STOCKED_SWATCHES }, tier: "common" },
      { when: { families: ["whites"] }, tier: "niche" },
    ],
    defaultTier: "unavailable",
  },
  blazer: {
    rules: [
      { when: { families: ["whites"] }, tier: "common" },
      {
        when: {
          families: [
            ...DARK_ANCHOR_FAMILIES,
            ...TWILL_NEUTRAL_FAMILIES,
            "earth-greens",
          ],
        },
        tier: "canonical",
      },
    ],
    defaultTier: "niche",
  },
  suit: {
    rules: [
      {
        when: {
          families: ["dark-neutrals"],
          swatches: ["Navy", "Dark Indigo"],
        },
        tier: "canonical",
      },
      {
        when: {
          families: [...TWILL_NEUTRAL_FAMILIES, "earth-greens"],
          swatches: ["Slate Blue"],
        },
        tier: "common",
      },
    ],
    defaultTier: "niche",
  },
  jacket: {
    rules: [
      { when: { families: ["whites"] }, tier: "common" },
      { when: { swatches: ["Dark Brown"] }, tier: "niche" },
      {
        when: {
          families: ["earth-greens", ...DARK_ANCHOR_FAMILIES],
          swatches: ["Taupe", "Khaki", "Stone", "Tan", "Camel"],
        },
        tier: "canonical",
      },
      {
        when: {
          families: TWILL_NEUTRAL_FAMILIES,
          swatches: VIVID_STOCKED_SWATCHES,
        },
        tier: "common",
      },
    ],
    defaultTier: "niche",
  },
  coat: {
    rules: [
      { when: { swatches: OVERCOAT_STOCKED_SWATCHES }, tier: "canonical" },
    ],
    defaultTier: "unavailable",
  },
  "trench-coat": {
    rules: [{ when: { swatches: TRENCH_STOCKED_SWATCHES }, tier: "canonical" }],
    defaultTier: "unavailable",
  },
  belt: STRICT_LEATHER_BOOT_AND_BELT_PROFILE,
  watch: {
    rules: [{ when: { traits: ["watchCaseAllowed"] }, tier: "canonical" }],
    defaultTier: "unavailable",
  },
  sunglasses: {
    rules: [{ when: { traits: ["sunglassesFrame"] }, tier: "canonical" }],
    defaultTier: "unavailable",
  },
  bag: CARRY_PROFILE,
  tote: CARRY_PROFILE,
  crossbody: CARRY_PROFILE,
  sling: CARRY_PROFILE,
  clutch: {
    rules: [
      ...EVENING_PIECE_RULES,
      { when: { traits: ["calfskin"] }, tier: "common" },
    ],
    defaultTier: "niche",
  },
  scarf: DEFAULT_KNIT_AND_TEE_PROFILE,
  tie: {
    rules: TIE_SHARED_RULES,
    defaultTier: "common",
  },
  "pocket-square": {
    rules: [
      { when: { families: ["whites"] }, tier: "canonical" },
      ...TIE_SHARED_RULES,
    ],
    defaultTier: "common",
  },
  "dress-socks": DEFAULT_KNIT_AND_TEE_PROFILE,
  "casual-dress-socks": DEFAULT_KNIT_AND_TEE_PROFILE,
  "crew-socks": DEFAULT_KNIT_AND_TEE_PROFILE,
  "no-show-socks": DEFAULT_KNIT_AND_TEE_PROFILE,
  "boot-socks": DEFAULT_KNIT_AND_TEE_PROFILE,
};
