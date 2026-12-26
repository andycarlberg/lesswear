import type { GarmentType } from "../types/wardrobe";
import type { AccentHueFamily } from "./garmentCoaching";
import type { RetailColorFamily } from "./swatchCatalog";

/**
 * Pure retail availability classification for a swatch name on a garment type.
 */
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

export interface SharedShoppabilityEntry {
  readonly kind: "shared";
  readonly profile: GarmentShoppabilityProfile;
}

export interface TrackSplitShoppabilityEntry {
  readonly kind: "track-split";
  readonly menswear: GarmentShoppabilityProfile;
  readonly womenswear: GarmentShoppabilityProfile;
  readonly "gender-neutral"?: GarmentShoppabilityProfile;
}

export type GarmentShoppabilityEntry =
  SharedShoppabilityEntry | TrackSplitShoppabilityEntry;

const ALL_WHITE_FAMILIES: readonly RetailColorFamily[] = [
  "optic-whites",
  "soft-whites",
];

const PASTEL_SWATCHES: readonly string[] = [
  "Cool Mint",
  "Powder Pink",
  "Soft Lavender",
  "Butter Yellow",
  "Soft Peach",
  "Pistachio",
  "Warm Aqua",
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

const CASUAL_EARTH_SWATCHES: readonly string[] = [
  "Terracotta",
  "Rust",
  "Mustard",
  "Amber",
  "Ochre",
  "Coral",
  "Sand",
  "Khaki",
  "Camel",
];

const FORMAL_SHOE_STOCKED_SWATCHES: readonly string[] = [
  "Black",
  "Dark Brown",
  "Chocolate Brown",
  "Espresso",
  "Burgundy",
];

const FORMAL_SHOE_PROFILE: GarmentShoppabilityProfile = {
  rules: [
    { when: { swatches: FORMAL_SHOE_STOCKED_SWATCHES }, tier: "canonical" },
    { when: { swatches: ["Tan"] }, tier: "common" },
  ],
  defaultTier: "unavailable",
};

const DRESS_HEEL_AND_FLAT_PROFILE: GarmentShoppabilityProfile = {
  rules: [
    {
      when: {
        traits: ["strictLeather"],
        swatches: ["Taupe", "Sand", "Stone"],
      },
      tier: "canonical",
    },
  ],
  defaultTier: "common",
};

const BASE_TEE_CANONICAL_SWATCHES: readonly string[] = [
  "Light Gray",
  "Warm Gray",
  "Pewter",
  "Oatmeal",
  "Navy",
  "Charcoal",
  "Black",
  "Olive",
  "Forest Green",
  "Burgundy",
];

const BASE_TEE_PROFILE: GarmentShoppabilityProfile = {
  rules: [
    {
      when: {
        families: ["optic-whites"],
        swatches: BASE_TEE_CANONICAL_SWATCHES,
      },
      tier: "canonical",
    },
  ],
  defaultTier: "common",
};

const HOODIE_AND_SWEATSHIRT_PROFILE: GarmentShoppabilityProfile = {
  rules: [
    {
      when: {
        swatches: [
          "Charcoal",
          "Black",
          "Light Gray",
          "Warm Gray",
          "Oatmeal",
          "Navy",
        ],
      },
      tier: "canonical",
    },
    { when: { swatches: ["Pine Green", "Crisp White"] }, tier: "niche" },
  ],
  defaultTier: "common",
};

const CHINOS_CANONICAL_SWATCHES: readonly string[] = [
  "Khaki",
  "Sand",
  "Stone",
  "Olive",
  "Navy",
  "Charcoal",
  "Black",
  "Pewter",
];

const CHINOS_SHARED_COMMON_SWATCHES: readonly string[] = [
  "Dark Indigo",
  "Oatmeal",
  "Camel",
  "Tan",
  "Taupe",
  "Warm Gray",
  "Light Gray",
  "Forest Green",
  "Dark Brown",
  "Chocolate Brown",
  "Espresso",
];

const SHORTS_CANONICAL_SWATCHES: readonly string[] = [
  "Khaki",
  "Sand",
  "Stone",
  "Olive",
  "Navy",
  "Charcoal",
  "Black",
  "Light Gray",
];

const SHORTS_SHARED_COMMON_SWATCHES: readonly string[] = [
  "Dark Indigo",
  "Oatmeal",
  "Camel",
  "Tan",
  "Taupe",
  "Pewter",
  "Warm Gray",
  "Forest Green",
  "Dark Brown",
  "Chocolate Brown",
  "Espresso",
  "Slate Blue",
];

const TROUSERS_CANONICAL_SWATCHES: readonly string[] = [
  "Charcoal",
  "Black",
  "Navy",
  "Pewter",
  "Light Gray",
  "Taupe",
];

const TROUSERS_SHARED_COMMON_SWATCHES: readonly string[] = [
  "Warm Gray",
  "Khaki",
  "Stone",
  "Sand",
  "Olive",
  "Chocolate Brown",
  "Espresso",
];

const TROUSERS_NICHE_SWATCHES: readonly string[] = [
  "Dark Indigo",
  "Slate Blue",
  "Sage",
  "Forest Green",
];

const LOUNGE_BOTTOM_CANONICAL_SWATCHES: readonly string[] = [
  "Charcoal",
  "Black",
  "Light Gray",
  "Warm Gray",
  "Navy",
];

const LOUNGE_BOTTOM_SHARED_COMMON_SWATCHES: readonly string[] = [
  "Oatmeal",
  "Stone",
  "Olive",
  "Forest Green",
  "Dark Indigo",
  "Pewter",
  "Chocolate Brown",
  "Espresso",
  "Taupe",
  "Sand",
  "Khaki",
];

const SANDALS_CANONICAL_SWATCHES: readonly string[] = [
  "Black",
  "Dark Brown",
  "Chocolate Brown",
  "Espresso",
  "Tan",
  "Taupe",
  "Sand",
  "Stone",
];

const SANDALS_SHARED_COMMON_SWATCHES: readonly string[] = [
  "Camel",
  "Navy",
  "Olive",
  "Charcoal",
  "Warm Gray",
  "Light Gray",
];

const HENLEY_CANONICAL_SWATCHES: readonly string[] = [
  "Charcoal",
  "Black",
  "Navy",
  "Light Gray",
  "Warm Gray",
  "Oatmeal",
  "Olive",
  "Forest Green",
  "Burgundy",
  "White",
];

const FLANNEL_CANONICAL_SWATCHES: readonly string[] = [
  "Navy",
  "Dark Indigo",
  "Charcoal",
  "Black",
  "Olive",
  "Forest Green",
  "Pine Green",
  "Burgundy",
  "Crimson",
];

const FLANNEL_SHARED_COMMON_SWATCHES: readonly string[] = [
  "Slate Blue",
  "Sage",
  "Light Gray",
  "Warm Gray",
  "Oatmeal",
  "Dark Brown",
  "Chocolate Brown",
  "Espresso",
  "Tan",
  "Camel",
  "Taupe",
  "Stone",
  "Sand",
  "Khaki",
];

const BLAZER_CANONICAL_SWATCHES: readonly string[] = [
  "Navy",
  "Charcoal",
  "Black",
  "Light Gray",
  "Warm Gray",
  "Taupe",
];

const SUIT_CANONICAL_SWATCHES: readonly string[] = [
  "Charcoal",
  "Black",
  "Navy",
  "Light Gray",
];

const COAT_CANONICAL_SWATCHES: readonly string[] = [
  "Navy",
  "Charcoal",
  "Black",
  "Camel",
  "Taupe",
  "Light Gray",
];

const TRENCH_SHARED_CANONICAL_SWATCHES: readonly string[] = [
  "Khaki",
  "Stone",
  "Sand",
  "Taupe",
  "Navy",
  "Charcoal",
  "Black",
];

const COLLARED_SHIRT_CANONICAL_SWATCHES: readonly string[] = [
  "Light Blue",
  "Chambray Blue",
  "Sky Blue",
];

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

const HENLEY_MENSWEAR_ACCENT_HUE_FIT: Readonly<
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

const HENLEY_WOMENSWEAR_ACCENT_HUE_FIT: Readonly<
  Record<AccentHueFamily, Exclude<RetailAvailabilityTier, "unavailable">>
> = {
  ...HENLEY_MENSWEAR_ACCENT_HUE_FIT,
  "pink-rose": "common",
};

const FLANNEL_MENSWEAR_ACCENT_HUE_FIT: Readonly<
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

const FLANNEL_WOMENSWEAR_ACCENT_HUE_FIT: Readonly<
  Record<AccentHueFamily, Exclude<RetailAvailabilityTier, "unavailable">>
> = {
  ...FLANNEL_MENSWEAR_ACCENT_HUE_FIT,
  "pink-rose": "common",
};

/**
 * Single authoritative track-aware retail availability matrix for all 59
 * `GarmentType` values (16 track-split + 43 shared, encoding all 76 approved
 * retail audit rows). Interpreted purely by `src/lib/seeding/shoppability.ts`.
 */
export const SHOPPABILITY_PROFILES_BY_GARMENT_TYPE: Readonly<
  Record<GarmentType, GarmentShoppabilityEntry>
> = {
  jeans: {
    kind: "shared",
    profile: {
      rules: [
        {
          when: { families: ["leather-browns", "earth-greens"] },
          tier: "unavailable",
        },
        {
          when: { swatches: ["Navy", "Dark Indigo", "Charcoal", "Black"] },
          tier: "canonical",
        },
        {
          when: {
            families: ["soft-whites"],
            swatches: [
              "Slate Blue",
              "Chocolate Brown",
              "Espresso",
              "Light Gray",
              "Stone",
              "Sand",
              "Taupe",
              "White",
            ],
          },
          tier: "common",
        },
      ],
      defaultTier: "unavailable",
    },
  },
  chinos: {
    kind: "track-split",
    menswear: {
      rules: [
        { when: { swatches: CHINOS_CANONICAL_SWATCHES }, tier: "canonical" },
        { when: { swatches: CHINOS_SHARED_COMMON_SWATCHES }, tier: "common" },
        {
          when: { swatches: ["Slate Blue", "Sage", "Pine Green"] },
          tier: "niche",
        },
      ],
      defaultTier: "unavailable",
    },
    womenswear: {
      rules: [
        { when: { swatches: CHINOS_CANONICAL_SWATCHES }, tier: "canonical" },
        {
          when: {
            families: ["soft-whites"],
            swatches: [...CHINOS_SHARED_COMMON_SWATCHES, "Sage", "White"],
          },
          tier: "common",
        },
        { when: { swatches: ["Slate Blue", "Pine Green"] }, tier: "niche" },
      ],
      defaultTier: "unavailable",
    },
  },
  shorts: {
    kind: "track-split",
    menswear: {
      rules: [
        { when: { swatches: SHORTS_CANONICAL_SWATCHES }, tier: "canonical" },
        { when: { swatches: SHORTS_SHARED_COMMON_SWATCHES }, tier: "common" },
        { when: { swatches: ["Sage"] }, tier: "niche" },
      ],
      defaultTier: "unavailable",
    },
    womenswear: {
      rules: [
        { when: { swatches: SHORTS_CANONICAL_SWATCHES }, tier: "canonical" },
        {
          when: {
            families: ["soft-whites"],
            swatches: [...SHORTS_SHARED_COMMON_SWATCHES, "Sage", "White"],
          },
          tier: "common",
        },
      ],
      defaultTier: "unavailable",
    },
  },
  trousers: {
    kind: "track-split",
    menswear: {
      rules: [
        { when: { swatches: TROUSERS_CANONICAL_SWATCHES }, tier: "canonical" },
        {
          when: { swatches: TROUSERS_SHARED_COMMON_SWATCHES },
          tier: "common",
        },
        {
          when: { swatches: [...TROUSERS_NICHE_SWATCHES, "Camel"] },
          tier: "niche",
        },
      ],
      defaultTier: "unavailable",
    },
    womenswear: {
      rules: [
        { when: { swatches: TROUSERS_CANONICAL_SWATCHES }, tier: "canonical" },
        {
          when: {
            swatches: [
              ...TROUSERS_SHARED_COMMON_SWATCHES,
              "Camel",
              "Soft White",
              "Off-White",
            ],
          },
          tier: "common",
        },
        { when: { swatches: TROUSERS_NICHE_SWATCHES }, tier: "niche" },
      ],
      defaultTier: "unavailable",
    },
  },
  "midi-skirt": {
    kind: "shared",
    profile: {
      rules: [
        {
          when: { swatches: ["Black", "Navy", "Charcoal", "Taupe"] },
          tier: "canonical",
        },
        {
          when: {
            families: ["soft-whites"],
            swatches: [
              "Pewter",
              "Light Gray",
              "Warm Gray",
              "Khaki",
              "Stone",
              "Sand",
              "Camel",
              "Olive",
              "Chocolate Brown",
              "Espresso",
              "Burgundy",
              "Forest Green",
            ],
          },
          tier: "common",
        },
        {
          when: { swatches: ["Dark Indigo", "Slate Blue", "Sage"] },
          tier: "niche",
        },
      ],
      defaultTier: "unavailable",
    },
  },
  "lounge-shorts": {
    kind: "track-split",
    menswear: {
      rules: [
        {
          when: { swatches: LOUNGE_BOTTOM_CANONICAL_SWATCHES },
          tier: "canonical",
        },
        {
          when: {
            swatches: [...LOUNGE_BOTTOM_SHARED_COMMON_SWATCHES, "Slate Blue"],
          },
          tier: "common",
        },
        { when: { swatches: ["Sage", "Pine Green"] }, tier: "niche" },
      ],
      defaultTier: "unavailable",
    },
    womenswear: {
      rules: [
        {
          when: { swatches: LOUNGE_BOTTOM_CANONICAL_SWATCHES },
          tier: "canonical",
        },
        {
          when: {
            families: ["soft-whites"],
            swatches: [
              ...LOUNGE_BOTTOM_SHARED_COMMON_SWATCHES,
              "Slate Blue",
              "Sage",
            ],
          },
          tier: "common",
        },
        { when: { swatches: ["Pine Green"] }, tier: "niche" },
      ],
      defaultTier: "unavailable",
    },
  },
  joggers: {
    kind: "track-split",
    menswear: {
      rules: [
        {
          when: { swatches: LOUNGE_BOTTOM_CANONICAL_SWATCHES },
          tier: "canonical",
        },
        {
          when: { swatches: LOUNGE_BOTTOM_SHARED_COMMON_SWATCHES },
          tier: "common",
        },
        {
          when: { swatches: ["Slate Blue", "Sage", "Pine Green"] },
          tier: "niche",
        },
      ],
      defaultTier: "unavailable",
    },
    womenswear: {
      rules: [
        {
          when: { swatches: LOUNGE_BOTTOM_CANONICAL_SWATCHES },
          tier: "canonical",
        },
        {
          when: {
            families: ["soft-whites"],
            swatches: [...LOUNGE_BOTTOM_SHARED_COMMON_SWATCHES, "Sage"],
          },
          tier: "common",
        },
        { when: { swatches: ["Slate Blue", "Pine Green"] }, tier: "niche" },
      ],
      defaultTier: "unavailable",
    },
  },
  leggings: {
    kind: "shared",
    profile: {
      rules: [
        {
          when: { swatches: ["Black", "Charcoal", "Navy"] },
          tier: "canonical",
        },
        {
          when: {
            swatches: [
              "Dark Indigo",
              "Chocolate Brown",
              "Espresso",
              "Forest Green",
              "Olive",
              "Pewter",
              "Warm Gray",
              "Light Gray",
              "Taupe",
              "Slate Blue",
              "Burgundy",
            ],
          },
          tier: "common",
        },
        {
          when: { swatches: ["Sage", "Pine Green", "Oatmeal"] },
          tier: "niche",
        },
      ],
      defaultTier: "unavailable",
    },
  },
  "day-dress": {
    kind: "shared",
    profile: {
      rules: [
        { when: { families: ["leather-browns"] }, tier: "unavailable" },
        {
          when: {
            families: ["soft-whites"],
            swatches: [
              "Black",
              "Navy",
              "Dark Indigo",
              "White",
              "Olive",
              "Light Blue",
              "Chambray Blue",
              "Khaki",
              "Sand",
              "Stone",
              "Taupe",
              "Oatmeal",
            ],
          },
          tier: "canonical",
        },
      ],
      defaultTier: "common",
    },
  },
  "work-dress": {
    kind: "shared",
    profile: {
      rules: [
        {
          when: {
            families: ["optic-whites", "leather-browns"],
            swatches: [...PASTEL_SWATCHES, ...VIVID_STOCKED_SWATCHES],
          },
          tier: "unavailable",
        },
        {
          when: { swatches: ["Black", "Navy", "Charcoal", "Taupe"] },
          tier: "canonical",
        },
        {
          when: {
            families: ["soft-whites"],
            swatches: [
              "Pewter",
              "Light Gray",
              "Warm Gray",
              "Khaki",
              "Stone",
              "Sand",
              "Camel",
              "Olive",
              "Chocolate Brown",
              "Espresso",
              "Slate Blue",
              "Burgundy",
              "Forest Green",
              "Deep Teal",
              "Plum",
            ],
          },
          tier: "common",
        },
        {
          when: { swatches: ["Dark Indigo", "Sage", "Pine Green"] },
          tier: "niche",
        },
      ],
      defaultTier: "unavailable",
    },
  },
  "formal-dress": {
    kind: "shared",
    profile: {
      rules: [
        {
          when: {
            swatches: [
              "Black",
              "Navy",
              "Charcoal",
              "Burgundy",
              "Forest Green",
              "Emerald",
              "Deep Teal",
              "Plum",
            ],
          },
          tier: "canonical",
        },
        {
          when: {
            swatches: [
              "Chocolate Brown",
              "Espresso",
              "Pewter",
              "Taupe",
              "Slate Blue",
              "Dusty Blue",
              "Sage",
              "Crimson",
            ],
          },
          tier: "common",
        },
        {
          when: {
            swatches: ["Dark Indigo", "Pine Green", "Light Gray", "Warm Gray"],
          },
          tier: "niche",
        },
      ],
      defaultTier: "unavailable",
    },
  },
  sneakers: {
    kind: "shared",
    profile: {
      rules: [
        {
          when: {
            families: ALL_WHITE_FAMILIES,
            swatches: [
              "Light Gray",
              "Warm Gray",
              "Charcoal",
              "Black",
              "Navy",
              "Stone",
              "Sand",
              "Taupe",
            ],
          },
          tier: "canonical",
        },
        {
          when: {
            swatches: [
              "Dark Indigo",
              "Pewter",
              "Oatmeal",
              "Khaki",
              "Camel",
              "Dark Brown",
              "Chocolate Brown",
              "Espresso",
              "Tan",
              "Olive",
              "Forest Green",
              "Burgundy",
              ...VIVID_STOCKED_SWATCHES,
            ],
          },
          tier: "common",
        },
      ],
      defaultTier: "niche",
    },
  },
  boots: {
    kind: "shared",
    profile: {
      rules: [
        { when: { traits: ["strictLeather"] }, tier: "canonical" },
        {
          when: { swatches: ["Taupe", "Sand", "Stone", "Camel"] },
          tier: "common",
        },
      ],
      defaultTier: "unavailable",
    },
  },
  loafers: {
    kind: "shared",
    profile: {
      rules: [
        { when: { traits: ["strictLeather"] }, tier: "canonical" },
        {
          when: {
            swatches: [
              "Taupe",
              "Sand",
              "Stone",
              "Camel",
              "Navy",
              "Light Gray",
              "Warm Gray",
              "Oatmeal",
            ],
          },
          tier: "common",
        },
      ],
      defaultTier: "unavailable",
    },
  },
  flats: {
    kind: "shared",
    profile: DRESS_HEEL_AND_FLAT_PROFILE,
  },
  sandals: {
    kind: "track-split",
    menswear: {
      rules: [
        { when: { swatches: SANDALS_CANONICAL_SWATCHES }, tier: "canonical" },
        { when: { swatches: SANDALS_SHARED_COMMON_SWATCHES }, tier: "common" },
      ],
      defaultTier: "unavailable",
    },
    womenswear: {
      rules: [
        { when: { swatches: SANDALS_CANONICAL_SWATCHES }, tier: "canonical" },
        {
          when: {
            families: ["soft-whites"],
            swatches: [...SANDALS_SHARED_COMMON_SWATCHES, "White"],
          },
          tier: "common",
        },
      ],
      defaultTier: "unavailable",
    },
  },
  "dress-shoes": {
    kind: "shared",
    profile: FORMAL_SHOE_PROFILE,
  },
  oxfords: {
    kind: "shared",
    profile: FORMAL_SHOE_PROFILE,
  },
  heels: {
    kind: "shared",
    profile: DRESS_HEEL_AND_FLAT_PROFILE,
  },
  "crewneck-tee": {
    kind: "shared",
    profile: BASE_TEE_PROFILE,
  },
  "long-sleeve-tee": {
    kind: "shared",
    profile: BASE_TEE_PROFILE,
  },
  "tank-top": {
    kind: "track-split",
    menswear: {
      rules: [
        {
          when: {
            families: ["optic-whites"],
            swatches: ["Light Gray", "Warm Gray", "Charcoal", "Black", "Navy"],
          },
          tier: "canonical",
        },
        {
          when: {
            families: ["soft-whites"],
            swatches: [
              "Sage",
              "Chocolate Brown",
              "Espresso",
              "Dark Brown",
              "Tan",
              "Camel",
            ],
          },
          tier: "niche",
        },
      ],
      defaultTier: "common",
    },
    womenswear: {
      rules: [
        {
          when: {
            families: ["optic-whites"],
            swatches: [
              "Light Gray",
              "Warm Gray",
              "Charcoal",
              "Black",
              "Navy",
              "Olive",
            ],
          },
          tier: "canonical",
        },
      ],
      defaultTier: "common",
    },
  },
  "knit-top": {
    kind: "shared",
    profile: {
      rules: [
        {
          when: {
            families: ALL_WHITE_FAMILIES,
            swatches: [
              "Light Gray",
              "Warm Gray",
              "Pewter",
              "Oatmeal",
              "Navy",
              "Charcoal",
              "Black",
              "Olive",
              "Forest Green",
            ],
          },
          tier: "canonical",
        },
      ],
      defaultTier: "common",
    },
  },
  henley: {
    kind: "track-split",
    menswear: {
      rules: [
        { when: { families: ["pink-rose"] }, tier: "unavailable" },
        {
          when: {
            families: ["soft-whites"],
            swatches: HENLEY_CANONICAL_SWATCHES,
          },
          tier: "canonical",
        },
      ],
      defaultTier: "common",
      accentHueFit: HENLEY_MENSWEAR_ACCENT_HUE_FIT,
    },
    womenswear: {
      rules: [
        {
          when: {
            families: ["soft-whites"],
            swatches: HENLEY_CANONICAL_SWATCHES,
          },
          tier: "canonical",
        },
      ],
      defaultTier: "common",
      accentHueFit: HENLEY_WOMENSWEAR_ACCENT_HUE_FIT,
    },
  },
  ocbd: {
    kind: "shared",
    profile: {
      rules: [
        {
          when: {
            families: ["leather-browns"],
            swatches: VIVID_STOCKED_SWATCHES,
          },
          tier: "unavailable",
        },
        {
          when: {
            families: ["optic-whites"],
            swatches: COLLARED_SHIRT_CANONICAL_SWATCHES,
          },
          tier: "canonical",
        },
        {
          when: {
            families: ["soft-whites"],
            swatches: ["Charcoal", "Dark Indigo", "Slate Blue"],
          },
          tier: "niche",
        },
      ],
      defaultTier: "common",
    },
  },
  "button-down": {
    kind: "shared",
    profile: {
      rules: [
        {
          when: {
            families: ["leather-browns"],
            swatches: VIVID_STOCKED_SWATCHES,
          },
          tier: "unavailable",
        },
        {
          when: {
            families: ["optic-whites"],
            swatches: COLLARED_SHIRT_CANONICAL_SWATCHES,
          },
          tier: "canonical",
        },
        { when: { swatches: ["Charcoal", "Slate Blue"] }, tier: "niche" },
      ],
      defaultTier: "common",
    },
  },
  blouse: {
    kind: "shared",
    profile: {
      rules: [
        {
          when: {
            families: ["soft-whites"],
            swatches: [
              "White",
              "Black",
              "Navy",
              "Light Blue",
              "Sky Blue",
              "Light Gray",
            ],
          },
          tier: "canonical",
        },
      ],
      defaultTier: "common",
    },
  },
  flannel: {
    kind: "track-split",
    menswear: {
      rules: [
        {
          when: {
            families: ["optic-whites", "pink-rose", "purple", "citrus"],
            swatches: VIVID_STOCKED_SWATCHES,
          },
          tier: "unavailable",
        },
        { when: { swatches: FLANNEL_CANONICAL_SWATCHES }, tier: "canonical" },
        {
          when: {
            families: ["soft-whites", "shirting-blues", "earth-accents"],
            swatches: FLANNEL_SHARED_COMMON_SWATCHES,
          },
          tier: "common",
        },
        { when: { families: ["teal"] }, tier: "niche" },
      ],
      defaultTier: "common",
      accentHueFit: FLANNEL_MENSWEAR_ACCENT_HUE_FIT,
    },
    womenswear: {
      rules: [
        {
          when: {
            families: ["optic-whites", "purple", "citrus"],
            swatches: VIVID_STOCKED_SWATCHES,
          },
          tier: "unavailable",
        },
        { when: { swatches: FLANNEL_CANONICAL_SWATCHES }, tier: "canonical" },
        {
          when: {
            families: [
              "soft-whites",
              "shirting-blues",
              "earth-accents",
              "pink-rose",
            ],
            swatches: FLANNEL_SHARED_COMMON_SWATCHES,
          },
          tier: "common",
        },
        { when: { families: ["teal"] }, tier: "niche" },
      ],
      defaultTier: "common",
      accentHueFit: FLANNEL_WOMENSWEAR_ACCENT_HUE_FIT,
    },
  },
  "short-sleeve-shirt": {
    kind: "shared",
    profile: {
      rules: [
        {
          when: {
            families: ["soft-whites"],
            swatches: [
              "White",
              "Light Blue",
              "Chambray Blue",
              "Navy",
              "Black",
              "Olive",
            ],
          },
          tier: "canonical",
        },
        {
          when: { families: ["purple"], swatches: ["Pine Green"] },
          tier: "niche",
        },
      ],
      defaultTier: "common",
      accentHueFit: SHORT_SLEEVE_SHIRT_ACCENT_HUE_FIT,
    },
  },
  polo: {
    kind: "shared",
    profile: {
      rules: [
        {
          when: {
            families: ["optic-whites"],
            swatches: [
              "Navy",
              "Dark Indigo",
              "Charcoal",
              "Black",
              "Light Gray",
              "Warm Gray",
              "Olive",
              "Forest Green",
              "Light Blue",
              "Burgundy",
            ],
          },
          tier: "canonical",
        },
        { when: { families: ["soft-whites"] }, tier: "niche" },
      ],
      defaultTier: "common",
      accentHueFit: POLO_ACCENT_HUE_FIT,
    },
  },
  "dress-shirt": {
    kind: "shared",
    profile: {
      rules: [
        {
          when: {
            families: ["optic-whites"],
            swatches: ["Light Blue", "Sky Blue"],
          },
          tier: "canonical",
        },
        {
          when: {
            swatches: [
              "Dusty Blue",
              "Ice Blue",
              "Light Gray",
              "Warm Gray",
              "Stone",
              "Black",
              "Navy",
              "Charcoal",
              "Soft Lavender",
              "Powder Pink",
            ],
          },
          tier: "common",
        },
        {
          when: {
            families: ["soft-whites"],
            swatches: ["Sand", "Oatmeal"],
          },
          tier: "niche",
        },
      ],
      defaultTier: "unavailable",
    },
  },
  turtleneck: {
    kind: "track-split",
    menswear: {
      rules: [
        {
          when: {
            families: ["pink-rose", "purple", "citrus"],
            swatches: [...VIVID_STOCKED_SWATCHES, ...PASTEL_SWATCHES],
          },
          tier: "unavailable",
        },
        {
          when: {
            families: ["soft-whites"],
            swatches: [
              "Charcoal",
              "Black",
              "Navy",
              "Light Gray",
              "Warm Gray",
              "Oatmeal",
              "Camel",
              "Taupe",
            ],
          },
          tier: "canonical",
        },
      ],
      defaultTier: "common",
    },
    womenswear: {
      rules: [
        {
          when: {
            families: ["soft-whites"],
            swatches: [
              "Charcoal",
              "Black",
              "Navy",
              "Light Gray",
              "Warm Gray",
              "Oatmeal",
              "Burgundy",
              "Forest Green",
              "Olive",
              "Camel",
              "Taupe",
            ],
          },
          tier: "canonical",
        },
      ],
      defaultTier: "common",
    },
  },
  hoodie: {
    kind: "shared",
    profile: HOODIE_AND_SWEATSHIRT_PROFILE,
  },
  sweatshirt: {
    kind: "shared",
    profile: HOODIE_AND_SWEATSHIRT_PROFILE,
  },
  sweater: {
    kind: "shared",
    profile: {
      rules: [
        {
          when: {
            families: ["soft-whites"],
            swatches: [
              "Charcoal",
              "Black",
              "Navy",
              "Light Gray",
              "Warm Gray",
              "Oatmeal",
              "Olive",
              "Forest Green",
              "Burgundy",
              "Camel",
              "Taupe",
            ],
          },
          tier: "canonical",
        },
      ],
      defaultTier: "common",
    },
  },
  "quarter-zip": {
    kind: "shared",
    profile: {
      rules: [
        {
          when: {
            swatches: [
              "Charcoal",
              "Black",
              "Navy",
              "Light Gray",
              "Warm Gray",
              "Oatmeal",
              "Olive",
              "Forest Green",
              "Burgundy",
            ],
          },
          tier: "canonical",
        },
      ],
      defaultTier: "common",
    },
  },
  cardigan: {
    kind: "shared",
    profile: {
      rules: [
        {
          when: {
            families: ["soft-whites"],
            swatches: [
              "Charcoal",
              "Black",
              "Navy",
              "Light Gray",
              "Warm Gray",
              "Oatmeal",
              "Olive",
              "Forest Green",
              "Camel",
              "Taupe",
              "Burgundy",
            ],
          },
          tier: "canonical",
        },
      ],
      defaultTier: "common",
    },
  },
  overshirt: {
    kind: "shared",
    profile: {
      rules: [
        {
          when: {
            swatches: [
              "Olive",
              "Navy",
              "Dark Indigo",
              "Charcoal",
              "Black",
              "Khaki",
              "Taupe",
              "Chocolate Brown",
            ],
          },
          tier: "canonical",
        },
        { when: { swatches: ["Pine Green"] }, tier: "niche" },
      ],
      defaultTier: "common",
    },
  },
  blazer: {
    kind: "track-split",
    menswear: {
      rules: [
        { when: { swatches: BLAZER_CANONICAL_SWATCHES }, tier: "canonical" },
        {
          when: {
            swatches: [
              "Dark Indigo",
              "Slate Blue",
              "Pewter",
              "Stone",
              "Sand",
              "Oatmeal",
              "Khaki",
              "Camel",
              "Olive",
              "Forest Green",
              "Chocolate Brown",
              "Espresso",
              "Dark Brown",
              "Tan",
              "Burgundy",
            ],
          },
          tier: "common",
        },
        {
          when: {
            families: ["soft-whites", "shirting-blues"],
            swatches: ["Sage", "Pine Green"],
          },
          tier: "niche",
        },
      ],
      defaultTier: "unavailable",
    },
    womenswear: {
      rules: [
        { when: { swatches: BLAZER_CANONICAL_SWATCHES }, tier: "canonical" },
        { when: { swatches: ["Pine Green"] }, tier: "niche" },
      ],
      defaultTier: "common",
    },
  },
  suit: {
    kind: "track-split",
    menswear: {
      rules: [
        { when: { swatches: SUIT_CANONICAL_SWATCHES }, tier: "canonical" },
        {
          when: {
            swatches: [
              "Dark Indigo",
              "Warm Gray",
              "Pewter",
              "Taupe",
              "Stone",
              "Khaki",
              "Sand",
              "Camel",
              "Olive",
              "Chocolate Brown",
              "Espresso",
              "Slate Blue",
            ],
          },
          tier: "common",
        },
        {
          when: {
            families: ["soft-whites", "shirting-blues"],
            swatches: ["Sage", "Forest Green", "Pine Green", "Burgundy"],
          },
          tier: "niche",
        },
      ],
      defaultTier: "unavailable",
    },
    womenswear: {
      rules: [
        { when: { swatches: SUIT_CANONICAL_SWATCHES }, tier: "canonical" },
        { when: { swatches: ["Pine Green"] }, tier: "niche" },
      ],
      defaultTier: "common",
    },
  },
  jacket: {
    kind: "shared",
    profile: {
      rules: [
        {
          when: {
            swatches: [
              "Olive",
              "Navy",
              "Dark Indigo",
              "Charcoal",
              "Black",
              "Khaki",
              "Taupe",
              "Chocolate Brown",
            ],
          },
          tier: "canonical",
        },
        { when: { swatches: ["Pine Green"] }, tier: "niche" },
      ],
      defaultTier: "common",
    },
  },
  coat: {
    kind: "track-split",
    menswear: {
      rules: [
        { when: { swatches: COAT_CANONICAL_SWATCHES }, tier: "canonical" },
        {
          when: {
            swatches: [
              "Dark Indigo",
              "Warm Gray",
              "Pewter",
              "Stone",
              "Khaki",
              "Sand",
              "Oatmeal",
              "Chocolate Brown",
              "Espresso",
              "Dark Brown",
              "Olive",
              "Forest Green",
            ],
          },
          tier: "common",
        },
        {
          when: {
            families: ["soft-whites"],
            swatches: ["Slate Blue", "Burgundy", "Pine Green", "Sage"],
          },
          tier: "niche",
        },
      ],
      defaultTier: "unavailable",
    },
    womenswear: {
      rules: [
        { when: { swatches: COAT_CANONICAL_SWATCHES }, tier: "canonical" },
        { when: { swatches: ["Pine Green"] }, tier: "niche" },
      ],
      defaultTier: "common",
    },
  },
  "trench-coat": {
    kind: "track-split",
    menswear: {
      rules: [
        {
          when: { swatches: TRENCH_SHARED_CANONICAL_SWATCHES },
          tier: "canonical",
        },
        {
          when: {
            swatches: [
              "Camel",
              "Tan",
              "Light Gray",
              "Warm Gray",
              "Pewter",
              "Dark Indigo",
              "Chocolate Brown",
              "Espresso",
              "Dark Brown",
              "Olive",
              "Oatmeal",
            ],
          },
          tier: "common",
        },
        {
          when: {
            families: ["soft-whites"],
            swatches: [
              "Forest Green",
              "Pine Green",
              "Sage",
              "Slate Blue",
              "Burgundy",
            ],
          },
          tier: "niche",
        },
      ],
      defaultTier: "unavailable",
    },
    womenswear: {
      rules: [
        {
          when: { swatches: [...TRENCH_SHARED_CANONICAL_SWATCHES, "Camel"] },
          tier: "canonical",
        },
        { when: { swatches: ["Pine Green"] }, tier: "niche" },
      ],
      defaultTier: "common",
    },
  },
  belt: {
    kind: "shared",
    profile: {
      rules: [
        { when: { traits: ["calfskin"] }, tier: "canonical" },
        { when: { swatches: ["Burgundy"] }, tier: "common" },
      ],
      defaultTier: "unavailable",
    },
  },
  watch: {
    kind: "shared",
    profile: {
      rules: [
        { when: { traits: ["calfskin"] }, tier: "canonical" },
        {
          when: { swatches: ["Burgundy", "Charcoal", "Navy"] },
          tier: "common",
        },
      ],
      defaultTier: "unavailable",
    },
  },
  sunglasses: {
    kind: "shared",
    profile: {
      rules: [
        {
          when: {
            swatches: [
              "Black",
              "Dark Brown",
              "Chocolate Brown",
              "Espresso",
              "Charcoal",
            ],
          },
          tier: "canonical",
        },
      ],
      defaultTier: "common",
    },
  },
  bag: {
    kind: "shared",
    profile: {
      rules: [
        {
          when: {
            swatches: [
              "Black",
              "Charcoal",
              "Dark Brown",
              "Chocolate Brown",
              "Espresso",
              "Navy",
              "Olive",
              "Khaki",
              "Tan",
            ],
          },
          tier: "canonical",
        },
        {
          when: {
            families: ALL_WHITE_FAMILIES,
            swatches: ["Slate Blue", "Sage", ...PASTEL_SWATCHES],
          },
          tier: "niche",
        },
      ],
      defaultTier: "common",
    },
  },
  tote: {
    kind: "shared",
    profile: {
      rules: [
        {
          when: {
            swatches: [
              "Black",
              "Dark Brown",
              "Tan",
              "Khaki",
              "Off-White",
              "Cream",
              "Ivory",
              "Oatmeal",
            ],
          },
          tier: "canonical",
        },
        { when: { swatches: PASTEL_SWATCHES }, tier: "niche" },
      ],
      defaultTier: "common",
    },
  },
  crossbody: {
    kind: "shared",
    profile: {
      rules: [
        {
          when: {
            swatches: [
              "Black",
              "Dark Brown",
              "Tan",
              "Khaki",
              "Cream",
              "Off-White",
            ],
          },
          tier: "canonical",
        },
      ],
      defaultTier: "common",
    },
  },
  sling: {
    kind: "shared",
    profile: {
      rules: [
        {
          when: {
            swatches: ["Black", "Charcoal", "Navy", "Olive", "Dark Brown"],
          },
          tier: "canonical",
        },
        {
          when: {
            families: ALL_WHITE_FAMILIES,
            swatches: ["Sage", ...PASTEL_SWATCHES],
          },
          tier: "niche",
        },
      ],
      defaultTier: "common",
    },
  },
  clutch: {
    kind: "shared",
    profile: {
      rules: [
        {
          when: {
            swatches: [
              ...VIVID_STOCKED_SWATCHES,
              ...PASTEL_SWATCHES,
              ...CASUAL_EARTH_SWATCHES,
            ],
          },
          tier: "unavailable",
        },
        {
          when: {
            swatches: [
              "Black",
              "Navy",
              "Dark Indigo",
              "Charcoal",
              "Burgundy",
              "Deep Teal",
              "Emerald",
              "Plum",
            ],
          },
          tier: "canonical",
        },
        {
          when: {
            families: ALL_WHITE_FAMILIES,
            swatches: ["Dark Brown", "Tan", "Chocolate Brown", "Espresso"],
          },
          tier: "common",
        },
      ],
      defaultTier: "niche",
    },
  },
  scarf: {
    kind: "shared",
    profile: {
      rules: [
        {
          when: {
            swatches: [
              "Black",
              "Charcoal",
              "Light Gray",
              "Warm Gray",
              "Navy",
              "Burgundy",
              "Camel",
              "Oatmeal",
              "Cream",
              "Ivory",
            ],
          },
          tier: "canonical",
        },
      ],
      defaultTier: "common",
    },
  },
  tie: {
    kind: "shared",
    profile: {
      rules: [
        {
          when: {
            swatches: ["Navy", "Charcoal", "Black", "Burgundy", "Forest Green"],
          },
          tier: "canonical",
        },
      ],
      defaultTier: "common",
    },
  },
  "pocket-square": {
    kind: "shared",
    profile: {
      rules: [
        {
          when: {
            families: ["optic-whites"],
            swatches: ["Navy", "Black", "Burgundy", "Charcoal"],
          },
          tier: "canonical",
        },
      ],
      defaultTier: "common",
    },
  },
  "dress-socks": {
    kind: "track-split",
    menswear: {
      rules: [
        {
          when: { swatches: ["Black", "Charcoal", "Navy", "Dark Brown"] },
          tier: "canonical",
        },
        {
          when: {
            swatches: [
              "Light Gray",
              "Warm Gray",
              "Dark Indigo",
              "Chocolate Brown",
              "Espresso",
              "Burgundy",
              "Olive",
              "Khaki",
            ],
          },
          tier: "common",
        },
      ],
      defaultTier: "niche",
    },
    womenswear: {
      rules: [
        {
          when: { swatches: ["Black", "Charcoal", "Navy", "White", "Ivory"] },
          tier: "canonical",
        },
        {
          when: {
            swatches: [
              "Light Gray",
              "Espresso",
              "Dark Brown",
              "Tan",
              "Soft White",
              "Off-White",
              "Cream",
              "Warm Gray",
              "Dark Indigo",
              "Chocolate Brown",
            ],
          },
          tier: "common",
        },
      ],
      defaultTier: "niche",
    },
  },
  "casual-dress-socks": {
    kind: "track-split",
    menswear: {
      rules: [
        {
          when: {
            swatches: [
              "Black",
              "Charcoal",
              "Navy",
              "Light Gray",
              "Dark Brown",
              "Olive",
              "Burgundy",
            ],
          },
          tier: "canonical",
        },
        {
          when: { families: ALL_WHITE_FAMILIES, swatches: ["Sage"] },
          tier: "niche",
        },
      ],
      defaultTier: "common",
    },
    womenswear: {
      rules: [
        {
          when: {
            swatches: [
              "Black",
              "Charcoal",
              "Light Gray",
              "Oatmeal",
              "White",
              "Soft White",
              "Dark Brown",
              "Taupe",
            ],
          },
          tier: "canonical",
        },
        { when: { swatches: ["Sage"] }, tier: "niche" },
      ],
      defaultTier: "common",
    },
  },
  "crew-socks": {
    kind: "shared",
    profile: {
      rules: [
        {
          when: {
            swatches: [
              "White",
              "Light Gray",
              "Warm Gray",
              "Oatmeal",
              "Charcoal",
              "Black",
              "Navy",
            ],
          },
          tier: "canonical",
        },
      ],
      defaultTier: "common",
    },
  },
  "no-show-socks": {
    kind: "shared",
    profile: {
      rules: [
        {
          when: {
            swatches: ["Black", "White", "Light Gray", "Charcoal", "Tan"],
          },
          tier: "canonical",
        },
      ],
      defaultTier: "common",
    },
  },
  "boot-socks": {
    kind: "shared",
    profile: {
      rules: [
        {
          when: {
            swatches: [
              "Black",
              "Charcoal",
              "Light Gray",
              "Warm Gray",
              "Oatmeal",
              "Dark Brown",
              "Olive",
            ],
          },
          tier: "canonical",
        },
        { when: { swatches: ["Slate Blue", "Sage"] }, tier: "niche" },
      ],
      defaultTier: "common",
    },
  },
};
