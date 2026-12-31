import type { GarmentType } from "../types/wardrobe";
import type { AccentHueFamily } from "./garmentCoaching";
import type {
  MaterialDomain,
  RetailColorFamily,
  SwatchId,
} from "./swatchCatalog";

/**
 * Pure retail availability classification for a swatch name on a garment type.
 */
export type RetailAvailabilityTier =
  "canonical" | "common" | "niche" | "unavailable";

/** Material-level swatch traits interpreted by `src/lib/seeding/shoppability.ts`. */
export type RetailMaterialTrait =
  | "calfskin"
  | "strictLeather"
  | "watchMetalBracelet"
  | "watchStrapAllowed"
  | "sunglassesFrame";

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

export interface GamutReductionConfig {
  readonly enabled: boolean;
  readonly allowContrastCaution?: boolean;
  readonly laneOverrides?: Readonly<
    Partial<Record<SwatchId, readonly SwatchId[]>>
  >;
  readonly familyOverrides?: Readonly<
    Partial<Record<RetailColorFamily, readonly SwatchId[]>>
  >;
}

export interface GarmentShoppabilityProfile {
  readonly rules: readonly RetailAvailabilityRule[];
  readonly defaultTier: RetailAvailabilityTier;
  readonly materialDomain: MaterialDomain;
  readonly gamutReduction: GamutReductionConfig;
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

const GAMUT_REDUCTION_DISABLED: GamutReductionConfig = {
  enabled: false,
};

const FORMAL_SHOE_PROFILE: GarmentShoppabilityProfile = {
  rules: [
    { when: { swatches: FORMAL_SHOE_STOCKED_SWATCHES }, tier: "canonical" },
    { when: { swatches: ["Tan"] }, tier: "common" },
  ],
  defaultTier: "unavailable",
  materialDomain: "strict-leather",
  gamutReduction: GAMUT_REDUCTION_DISABLED,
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
  materialDomain: "soft-shoe",
  gamutReduction: GAMUT_REDUCTION_DISABLED,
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
  materialDomain: "knit-jersey",
  gamutReduction: GAMUT_REDUCTION_DISABLED,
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
  materialDomain: "fleece-lounge",
  gamutReduction: {
    enabled: true,
    laneOverrides: {
      "pine-green": ["forest-green", "navy"],
      "crisp-white": ["white"],
    },
  },
};

// Cool-toned Soft White crewneck tees are genuinely scarce at menswear retail
// (stores jump from optic white to warm cream/ecru or heather gray), so the
// tee reduces to canonical White through the shared `allowContrastCaution`
// soft-whites mechanism instead of collapsing onto Light Gray duplicates.
const CREWNECK_TEE_MENSWEAR_PROFILE: GarmentShoppabilityProfile = {
  rules: [
    {
      when: {
        families: ["optic-whites"],
        swatches: BASE_TEE_CANONICAL_SWATCHES,
      },
      tier: "canonical",
    },
    { when: { swatches: ["Soft White"] }, tier: "niche" },
  ],
  defaultTier: "common",
  materialDomain: "knit-jersey",
  gamutReduction: {
    enabled: true,
    allowContrastCaution: true,
    familyOverrides: {
      "soft-whites": ["white"],
    },
  },
};

const KNITWEAR_CANONICAL_SWATCHES: readonly string[] = [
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
];

const KNITWEAR_MENSWEAR_COMMON_SWATCHES: readonly string[] = [
  "Dark Brown",
  "Chocolate Brown",
  "Espresso",
  "Stone",
  "Sand",
  "Khaki",
  "Pewter",
  "Tan",
  "Dark Indigo",
  "Slate Blue",
  "Dusty Blue",
  "Rust",
];

const KNITWEAR_WOMENSWEAR_PROFILE: GarmentShoppabilityProfile = {
  rules: [
    {
      when: {
        families: ["soft-whites"],
        swatches: KNITWEAR_CANONICAL_SWATCHES,
      },
      tier: "canonical",
    },
  ],
  defaultTier: "common",
  materialDomain: "knitwear",
  gamutReduction: GAMUT_REDUCTION_DISABLED,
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
];

const LOUNGE_BOTTOM_MENSWEAR_NICHE_SWATCHES: readonly string[] = [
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

const BLAZER_MENSWEAR_CANONICAL_SWATCHES: readonly string[] = [
  "Navy",
  "Charcoal",
  "Black",
  "Light Gray",
  "Warm Gray",
];

const BLAZER_WOMENSWEAR_CANONICAL_SWATCHES: readonly string[] = [
  ...BLAZER_MENSWEAR_CANONICAL_SWATCHES,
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
  teal: "niche",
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

const BUTTON_DOWN_WOMENSWEAR_PROFILE: GarmentShoppabilityProfile = {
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
  materialDomain: "shirting",
  gamutReduction: {
    enabled: true,
    laneOverrides: {
      charcoal: ["navy", "light-gray"],
      "slate-blue": ["chambray-blue", "light-blue"],
    },
  },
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
 * Single authoritative track-aware retail availability matrix for all 56
 * `GarmentType` values (16 track-split + 40 shared). Interpreted purely by
 * `src/lib/seeding/shoppability.ts`.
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
      materialDomain: "denim",
      gamutReduction: { enabled: true },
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
      materialDomain: "twill",
      gamutReduction: {
        enabled: true,
        laneOverrides: {
          "slate-blue": ["navy"],
          sage: ["cool-olive", "warm-olive"],
          "pine-green": ["cool-olive", "warm-olive"],
        },
      },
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
      materialDomain: "twill",
      gamutReduction: {
        enabled: true,
        laneOverrides: {
          "slate-blue": ["navy"],
          "pine-green": ["cool-olive", "warm-olive"],
        },
      },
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
      materialDomain: "twill",
      gamutReduction: {
        enabled: true,
        laneOverrides: {
          sage: ["cool-olive", "warm-olive"],
        },
      },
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
      materialDomain: "twill",
      gamutReduction: GAMUT_REDUCTION_DISABLED,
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
      materialDomain: "tailoring",
      gamutReduction: {
        enabled: true,
        laneOverrides: {
          "dark-indigo": ["navy"],
          "slate-blue": ["navy", "pewter"],
          sage: ["taupe", "pewter"],
          "forest-green": ["charcoal", "navy"],
          camel: ["taupe"],
        },
      },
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
      materialDomain: "tailoring",
      gamutReduction: {
        enabled: true,
        laneOverrides: {
          "dark-indigo": ["navy"],
          "slate-blue": ["navy", "pewter"],
          sage: ["taupe", "pewter"],
          "forest-green": ["charcoal", "navy"],
        },
      },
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
      materialDomain: "tailoring",
      gamutReduction: {
        enabled: true,
        laneOverrides: {
          "dark-indigo": ["navy"],
          "slate-blue": ["navy", "charcoal"],
          sage: ["taupe", "charcoal"],
        },
      },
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
        {
          when: {
            swatches: [
              ...LOUNGE_BOTTOM_MENSWEAR_NICHE_SWATCHES,
              "Sage",
              "Pine Green",
            ],
          },
          tier: "niche",
        },
      ],
      defaultTier: "unavailable",
      materialDomain: "fleece-lounge",
      gamutReduction: {
        enabled: true,
        laneOverrides: {
          taupe: ["charcoal", "light-gray"],
          sand: ["light-gray", "warm-gray"],
          khaki: ["charcoal", "light-gray"],
          sage: ["charcoal", "light-gray"],
          "pine-green": ["charcoal", "navy"],
        },
      },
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
              ...LOUNGE_BOTTOM_MENSWEAR_NICHE_SWATCHES,
              "Slate Blue",
              "Sage",
            ],
          },
          tier: "common",
        },
        { when: { swatches: ["Pine Green"] }, tier: "niche" },
      ],
      defaultTier: "unavailable",
      materialDomain: "fleece-lounge",
      gamutReduction: {
        enabled: true,
        laneOverrides: {
          "pine-green": ["charcoal", "navy"],
        },
      },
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
          when: {
            swatches: [
              ...LOUNGE_BOTTOM_MENSWEAR_NICHE_SWATCHES,
              "Slate Blue",
              "Sage",
              "Pine Green",
            ],
          },
          tier: "niche",
        },
      ],
      defaultTier: "unavailable",
      materialDomain: "fleece-lounge",
      gamutReduction: {
        enabled: true,
        laneOverrides: {
          taupe: ["charcoal", "light-gray"],
          sand: ["light-gray", "warm-gray"],
          khaki: ["charcoal", "light-gray"],
          "slate-blue": ["navy"],
          sage: ["charcoal", "light-gray"],
          "pine-green": ["charcoal", "navy"],
        },
      },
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
              ...LOUNGE_BOTTOM_MENSWEAR_NICHE_SWATCHES,
              "Sage",
            ],
          },
          tier: "common",
        },
        { when: { swatches: ["Slate Blue", "Pine Green"] }, tier: "niche" },
      ],
      defaultTier: "unavailable",
      materialDomain: "fleece-lounge",
      gamutReduction: {
        enabled: true,
        laneOverrides: {
          "slate-blue": ["navy"],
          "pine-green": ["charcoal", "navy"],
        },
      },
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
      materialDomain: "athletic-knit",
      gamutReduction: {
        enabled: true,
        laneOverrides: {
          sage: ["charcoal", "navy"],
          "pine-green": ["navy", "charcoal"],
          oatmeal: ["charcoal", "navy"],
        },
      },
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
      materialDomain: "dress-woven",
      gamutReduction: GAMUT_REDUCTION_DISABLED,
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
      materialDomain: "tailoring",
      gamutReduction: {
        enabled: true,
        laneOverrides: {
          "dark-indigo": ["navy"],
          sage: ["taupe", "charcoal"],
          "pine-green": ["charcoal", "navy"],
        },
      },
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
      materialDomain: "evening",
      gamutReduction: {
        enabled: true,
        laneOverrides: {
          "dark-indigo": ["navy"],
          "pine-green": ["forest-green"],
          "light-gray": ["charcoal"],
          "warm-gray": ["charcoal"],
        },
      },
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
      materialDomain: "footwear-sneaker",
      gamutReduction: {
        enabled: true,
        laneOverrides: {
          "slate-blue": ["navy", "light-gray"],
          sage: ["stone", "light-gray"],
          "pine-green": ["charcoal", "navy"],
        },
        familyOverrides: {
          "shirting-blues": ["light-gray", "white"],
          wine: ["charcoal", "navy"],
          teal: ["charcoal", "navy"],
          purple: ["charcoal", "navy"],
          "accent-greens": ["charcoal", "navy"],
          "bright-blues": ["charcoal", "navy"],
          "earth-accents": ["charcoal", "navy"],
          "pink-rose": ["soft-white", "light-gray"],
          citrus: ["soft-white", "light-gray"],
        },
      },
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
      materialDomain: "strict-leather",
      gamutReduction: GAMUT_REDUCTION_DISABLED,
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
      materialDomain: "soft-shoe",
      gamutReduction: GAMUT_REDUCTION_DISABLED,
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
      materialDomain: "soft-shoe",
      gamutReduction: GAMUT_REDUCTION_DISABLED,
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
      materialDomain: "soft-shoe",
      gamutReduction: GAMUT_REDUCTION_DISABLED,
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
    kind: "track-split",
    menswear: CREWNECK_TEE_MENSWEAR_PROFILE,
    womenswear: BASE_TEE_PROFILE,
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
      materialDomain: "knit-jersey",
      gamutReduction: {
        enabled: true,
        allowContrastCaution: true,
        familyOverrides: {
          "soft-whites": ["white"],
        },
        laneOverrides: {
          sage: ["cool-olive", "warm-olive", "charcoal"],
          "chocolate-brown": ["charcoal"],
          espresso: ["charcoal"],
          "dark-brown": ["charcoal"],
          tan: ["taupe", "light-gray"],
          camel: ["taupe", "light-gray"],
        },
      },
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
      materialDomain: "knit-jersey",
      gamutReduction: GAMUT_REDUCTION_DISABLED,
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
      materialDomain: "knit-jersey",
      gamutReduction: GAMUT_REDUCTION_DISABLED,
    },
  },
  "button-down": {
    kind: "track-split",
    menswear: {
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
      materialDomain: "shirting",
      gamutReduction: {
        enabled: true,
        allowContrastCaution: true,
        familyOverrides: {
          "soft-whites": ["white"],
        },
        laneOverrides: {
          charcoal: ["navy", "light-gray"],
          "dark-indigo": ["navy"],
          "slate-blue": ["chambray-blue", "light-blue"],
        },
      },
    },
    womenswear: BUTTON_DOWN_WOMENSWEAR_PROFILE,
    // Explicit override so gender-neutral does not union-inherit menswear's
    // allowContrastCaution or soft-whites -> white reduction.
    "gender-neutral": BUTTON_DOWN_WOMENSWEAR_PROFILE,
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
        { when: { swatches: ["Dark Brown"] }, tier: "niche" },
      ],
      defaultTier: "common",
      materialDomain: "dress-woven",
      gamutReduction: GAMUT_REDUCTION_DISABLED,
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
      materialDomain: "shirting-flannel",
      gamutReduction: {
        enabled: true,
        familyOverrides: {
          teal: ["forest-green", "navy"],
        },
      },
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
      materialDomain: "shirting-flannel",
      gamutReduction: {
        enabled: true,
        familyOverrides: {
          teal: ["forest-green", "navy"],
        },
      },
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
        // Solid teal camp-collar and short-sleeve button-ups are seasonal/specialty
        // stock rather than core year-round shirting inventory at mainstream retailers.
        {
          when: { families: ["purple", "teal"], swatches: ["Pine Green"] },
          tier: "niche",
        },
      ],
      defaultTier: "common",
      materialDomain: "shirting",
      gamutReduction: {
        enabled: true,
        familyOverrides: {
          purple: ["navy", "burgundy"],
          teal: ["forest-green", "navy"],
        },
        laneOverrides: {
          "pine-green": ["cool-olive", "warm-olive"],
        },
      },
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
        {
          when: { families: ["soft-whites"], swatches: ["Dark Brown"] },
          tier: "niche",
        },
      ],
      defaultTier: "common",
      materialDomain: "knit-pique",
      gamutReduction: {
        enabled: true,
        allowContrastCaution: true,
        familyOverrides: {
          "soft-whites": ["white"],
        },
      },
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
      materialDomain: "shirting-formal",
      gamutReduction: {
        enabled: true,
        allowContrastCaution: true,
        familyOverrides: {
          "soft-whites": ["white"],
        },
        laneOverrides: {
          sand: ["stone", "light-gray"],
          oatmeal: ["light-gray", "stone"],
        },
      },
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
      materialDomain: "knitwear",
      gamutReduction: GAMUT_REDUCTION_DISABLED,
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
      materialDomain: "knitwear",
      gamutReduction: GAMUT_REDUCTION_DISABLED,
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
    kind: "track-split",
    menswear: {
      rules: [
        {
          when: {
            families: ["soft-whites"],
            swatches: KNITWEAR_CANONICAL_SWATCHES,
          },
          tier: "canonical",
        },
        {
          when: {
            swatches: [
              ...KNITWEAR_MENSWEAR_COMMON_SWATCHES,
              "Sage",
              "Pine Green",
            ],
          },
          tier: "common",
        },
        {
          when: {
            families: ["teal"],
            excludeSwatches: PASTEL_SWATCHES,
          },
          tier: "niche",
        },
      ],
      defaultTier: "unavailable",
      materialDomain: "knitwear",
      gamutReduction: {
        enabled: true,
        familyOverrides: {
          teal: ["forest-green", "navy"],
        },
      },
    },
    womenswear: KNITWEAR_WOMENSWEAR_PROFILE,
  },
  cardigan: {
    kind: "track-split",
    menswear: {
      rules: [
        {
          when: {
            families: ["soft-whites"],
            swatches: KNITWEAR_CANONICAL_SWATCHES,
          },
          tier: "canonical",
        },
        {
          when: { swatches: KNITWEAR_MENSWEAR_COMMON_SWATCHES },
          tier: "common",
        },
        {
          when: {
            families: ["teal"],
            swatches: ["Sage", "Pine Green"],
            excludeSwatches: PASTEL_SWATCHES,
          },
          tier: "niche",
        },
      ],
      defaultTier: "unavailable",
      materialDomain: "knitwear",
      gamutReduction: {
        enabled: true,
        familyOverrides: {
          teal: ["forest-green", "navy"],
        },
        laneOverrides: {
          sage: ["cool-olive", "warm-olive", "forest-green"],
          "pine-green": ["forest-green", "navy"],
        },
      },
    },
    womenswear: KNITWEAR_WOMENSWEAR_PROFILE,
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
      materialDomain: "outerwear-casual",
      gamutReduction: {
        enabled: true,
        laneOverrides: {
          "pine-green": ["cool-olive", "warm-olive", "navy"],
        },
      },
    },
  },
  blazer: {
    kind: "track-split",
    menswear: {
      rules: [
        {
          when: { swatches: BLAZER_MENSWEAR_CANONICAL_SWATCHES },
          tier: "canonical",
        },
        {
          when: {
            swatches: [
              "Dark Indigo",
              "Taupe",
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
            swatches: ["Slate Blue", "Sage", "Pine Green"],
          },
          tier: "niche",
        },
      ],
      defaultTier: "unavailable",
      materialDomain: "tailoring",
      gamutReduction: {
        enabled: true,
        laneOverrides: {
          "slate-blue": ["navy"],
          sage: ["light-gray", "charcoal"],
          "pine-green": ["navy", "charcoal"],
        },
        familyOverrides: {
          "soft-whites": ["light-gray"],
          "shirting-blues": ["navy", "light-gray"],
        },
      },
    },
    womenswear: {
      rules: [
        {
          when: { swatches: BLAZER_WOMENSWEAR_CANONICAL_SWATCHES },
          tier: "canonical",
        },
        { when: { swatches: ["Pine Green"] }, tier: "niche" },
      ],
      defaultTier: "common",
      materialDomain: "tailoring",
      gamutReduction: {
        enabled: true,
        laneOverrides: {
          "pine-green": ["navy", "charcoal"],
        },
      },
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
      materialDomain: "tailoring",
      gamutReduction: {
        enabled: true,
        laneOverrides: {
          sage: ["light-gray", "charcoal"],
          "forest-green": ["charcoal", "navy"],
          "pine-green": ["charcoal", "navy"],
          burgundy: ["charcoal", "navy"],
        },
        familyOverrides: {
          "soft-whites": ["light-gray"],
          "shirting-blues": ["navy", "light-gray"],
        },
      },
    },
    womenswear: {
      rules: [
        { when: { swatches: SUIT_CANONICAL_SWATCHES }, tier: "canonical" },
        { when: { swatches: ["Pine Green"] }, tier: "niche" },
      ],
      defaultTier: "common",
      materialDomain: "tailoring",
      gamutReduction: {
        enabled: true,
        laneOverrides: {
          "pine-green": ["charcoal", "navy"],
        },
      },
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
        {
          when: { families: ["shirting-blues"], swatches: ["Pine Green"] },
          tier: "niche",
        },
      ],
      defaultTier: "common",
      materialDomain: "outerwear-casual",
      gamutReduction: {
        enabled: true,
        familyOverrides: {
          "shirting-blues": ["navy", "charcoal"],
        },
        laneOverrides: {
          "pine-green": ["cool-olive", "warm-olive", "navy"],
        },
      },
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
      materialDomain: "outerwear-formal",
      gamutReduction: {
        enabled: true,
        laneOverrides: {
          "slate-blue": ["navy", "charcoal"],
          burgundy: ["charcoal", "navy"],
          "pine-green": ["charcoal", "navy"],
          sage: ["taupe", "light-gray"],
        },
        familyOverrides: {
          "soft-whites": ["light-gray", "taupe"],
        },
      },
    },
    womenswear: {
      rules: [
        { when: { swatches: COAT_CANONICAL_SWATCHES }, tier: "canonical" },
        { when: { swatches: ["Pine Green"] }, tier: "niche" },
      ],
      defaultTier: "common",
      materialDomain: "outerwear-formal",
      gamutReduction: {
        enabled: true,
        laneOverrides: {
          "pine-green": ["charcoal", "navy"],
        },
      },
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
      materialDomain: "outerwear-formal",
      gamutReduction: {
        enabled: true,
        laneOverrides: {
          "forest-green": ["charcoal", "navy"],
          "pine-green": ["charcoal", "navy"],
          sage: ["stone", "taupe"],
          "slate-blue": ["navy", "charcoal"],
          burgundy: ["charcoal", "navy"],
        },
        familyOverrides: {
          "soft-whites": ["stone", "taupe"],
        },
      },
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
      materialDomain: "outerwear-formal",
      gamutReduction: {
        enabled: true,
        laneOverrides: {
          "pine-green": ["charcoal", "navy"],
        },
      },
    },
  },
  belt: {
    kind: "shared",
    profile: {
      rules: [
        { when: { traits: ["calfskin"] }, tier: "canonical" },
        {
          when: {
            swatches: [
              "Burgundy",
              "Taupe",
              "Sand",
              "Stone",
              "Camel",
              "Navy",
              "Dark Indigo",
              "Olive",
              "Khaki",
              "Charcoal",
            ],
          },
          tier: "common",
        },
        {
          when: {
            swatches: ["Light Gray", "Warm Gray", "Pewter", "Sage", "Oatmeal"],
          },
          tier: "niche",
        },
      ],
      defaultTier: "unavailable",
      materialDomain: "belt",
      gamutReduction: GAMUT_REDUCTION_DISABLED,
    },
  },
  watch: {
    kind: "shared",
    profile: {
      rules: [
        {
          when: { traits: ["watchMetalBracelet", "calfskin"] },
          tier: "canonical",
        },
        { when: { swatches: ["Taupe", "Sand", "Stone"] }, tier: "niche" },
        { when: { traits: ["watchStrapAllowed"] }, tier: "common" },
      ],
      defaultTier: "unavailable",
      materialDomain: "watch",
      gamutReduction: GAMUT_REDUCTION_DISABLED,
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
      materialDomain: "eyewear",
      gamutReduction: GAMUT_REDUCTION_DISABLED,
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
      materialDomain: "carry",
      gamutReduction: {
        enabled: true,
        laneOverrides: {
          "slate-blue": ["navy", "charcoal"],
          sage: ["cool-olive", "warm-olive"],
        },
        familyOverrides: {
          "optic-whites": ["stone", "light-gray"],
          "soft-whites": ["stone", "light-gray"],
          "pink-rose": ["charcoal", "navy", "cool-olive", "warm-olive"],
          citrus: ["charcoal", "navy", "cool-olive", "warm-olive"],
        },
      },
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
      materialDomain: "carry",
      gamutReduction: {
        enabled: true,
        familyOverrides: {
          "pink-rose": ["navy", "charcoal", "cool-olive", "warm-olive"],
          citrus: ["navy", "charcoal", "cool-olive", "warm-olive"],
        },
      },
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
      materialDomain: "strict-leather",
      gamutReduction: GAMUT_REDUCTION_DISABLED,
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
      materialDomain: "carry",
      gamutReduction: {
        enabled: true,
        laneOverrides: {
          sage: ["cool-olive", "warm-olive"],
        },
        familyOverrides: {
          "optic-whites": ["stone", "light-gray"],
          "soft-whites": ["stone", "light-gray"],
          "pink-rose": ["charcoal", "navy", "cool-olive", "warm-olive"],
          citrus: ["charcoal", "navy", "cool-olive", "warm-olive"],
        },
      },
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
      materialDomain: "evening",
      gamutReduction: {
        enabled: true,
        laneOverrides: {
          "slate-blue": ["navy"],
        },
        familyOverrides: {
          "knit-light-grays": ["charcoal", "dark-brown"],
          "woven-light-neutrals": ["charcoal", "dark-brown"],
        },
      },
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
      materialDomain: "knitwear",
      gamutReduction: GAMUT_REDUCTION_DISABLED,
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
      materialDomain: "neckwear",
      gamutReduction: GAMUT_REDUCTION_DISABLED,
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
        {
          when: { families: ["soft-whites"] },
          tier: "niche",
        },
      ],
      defaultTier: "common",
      materialDomain: "neckwear",
      gamutReduction: {
        enabled: true,
        allowContrastCaution: true,
        familyOverrides: { "soft-whites": ["white"] },
      },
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
      materialDomain: "socks",
      gamutReduction: {
        enabled: true,
        laneOverrides: {
          "slate-blue": ["navy", "charcoal"],
          sage: ["cool-olive", "warm-olive", "charcoal"],
          "forest-green": ["charcoal", "navy"],
          plum: ["charcoal", "burgundy"],
          "deep-teal": ["navy", "charcoal"],
        },
        familyOverrides: {
          "optic-whites": ["light-gray", "charcoal"],
          "soft-whites": ["light-gray", "charcoal"],
          "woven-light-neutrals": ["light-gray", "khaki"],
        },
      },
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
      materialDomain: "socks",
      gamutReduction: {
        enabled: true,
        laneOverrides: {
          "slate-blue": ["navy", "charcoal"],
          sage: ["light-gray", "charcoal"],
          burgundy: ["charcoal", "espresso"],
          "cool-olive": ["charcoal"],
          "warm-olive": ["charcoal"],
          "forest-green": ["charcoal", "navy"],
          plum: ["charcoal"],
          "deep-teal": ["navy", "charcoal"],
        },
      },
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
      materialDomain: "socks",
      gamutReduction: {
        enabled: true,
        laneOverrides: {
          sage: ["cool-olive", "warm-olive", "charcoal"],
        },
        familyOverrides: {
          "optic-whites": ["light-gray", "charcoal"],
          "soft-whites": ["light-gray", "charcoal"],
        },
      },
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
      materialDomain: "socks",
      gamutReduction: {
        enabled: true,
        laneOverrides: {
          sage: ["light-gray", "charcoal", "oatmeal"],
        },
      },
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
      materialDomain: "socks",
      gamutReduction: GAMUT_REDUCTION_DISABLED,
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
      materialDomain: "socks",
      gamutReduction: GAMUT_REDUCTION_DISABLED,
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
      materialDomain: "socks",
      gamutReduction: {
        enabled: true,
        laneOverrides: {
          "slate-blue": ["navy", "charcoal"],
          sage: ["cool-olive", "warm-olive", "charcoal"],
        },
      },
    },
  },
};
