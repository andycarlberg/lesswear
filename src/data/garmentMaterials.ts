import type { GarmentType, MaterialFinish } from "../types/wardrobe";

export type { MaterialFinish } from "../types/wardrobe";

/**
 * Swatch names that read as shoe/belt leather. Ground truth for the
 * smooth-leather fallbacks (leatherSecondary anchor scan); tests keep local
 * mirrors. Burgundy is a smooth-leather *finish* (see
 * `FINISH_AFFINITY_BY_SWATCH_NAME`) but not a belt/shoe leather *tone*.
 */
export const LEATHER_TONE_NAMES: ReadonlySet<string> = new Set([
  "Black",
  "Dark Brown",
  "Chocolate Brown",
  "Espresso",
  "Tan",
]);

/**
 * Dominant-finish-first affinity per swatch name (triage rule per
 * brain.md #59: a forbidden-set miss fails silently while an allowed-set
 * miss fails loudly, so every footwear-credible name is listed here and
 * names without an entry are not finish-eligible for footwear leads).
 * `['textile']`-only entries (Sage, Olive) are never footwear leads —
 * consistent with FOOTWEAR_FIRST_FORBIDDEN.
 */
export const FINISH_AFFINITY_BY_SWATCH_NAME: Readonly<
  Record<string, readonly MaterialFinish[]>
> = {
  Black: ["smooth-leather"],
  "Dark Brown": ["smooth-leather"],
  "Chocolate Brown": ["smooth-leather"],
  Espresso: ["smooth-leather"],
  Burgundy: ["smooth-leather"],
  Tan: ["smooth-leather", "suede"],
  "Soft White": ["smooth-leather", "textile"],
  "Crisp White": ["smooth-leather", "textile"],
  "Off-White": ["smooth-leather", "textile"],
  Ivory: ["smooth-leather", "textile"],
  Cream: ["smooth-leather", "textile"],
  Taupe: ["suede", "textile"],
  Stone: ["suede", "textile"],
  Sand: ["suede", "textile"],
  Khaki: ["suede", "textile"],
  Camel: ["suede", "textile"],
  Oatmeal: ["suede", "textile"],
  "Warm Gray": ["suede", "textile"],
  "Light Gray": ["suede", "textile"],
  Pewter: ["suede", "textile"],
  Sage: ["textile"],
  Olive: ["textile"],
  "Brushed Steel": ["metal"],
  "Soft Gold": ["metal"],
};

/**
 * Defines finish eligibility for footwear, belts, and watches (used for
 * `notesByFinish` resolution, sneaker finish-eligibility checks, and Light
 * Gray textile-footwear gating), while #1 retail/calfskin-first scoring lives
 * in `evaluateGarmentColorFit` (`src/lib/seeding/stylingRules.ts`).
 */
export const ELIGIBLE_FINISHES_BY_GARMENT_TYPE: Readonly<
  Partial<Record<GarmentType, ReadonlySet<MaterialFinish>>>
> = {
  sneakers: new Set<MaterialFinish>(["textile", "suede", "smooth-leather"]),
  loafers: new Set<MaterialFinish>(["suede", "smooth-leather"]),
  flats: new Set<MaterialFinish>(["suede", "smooth-leather"]),
  sandals: new Set<MaterialFinish>(["suede", "smooth-leather"]),
  boots: new Set<MaterialFinish>(["smooth-leather"]),
  "dress-shoes": new Set<MaterialFinish>(["smooth-leather"]),
  oxfords: new Set<MaterialFinish>(["smooth-leather"]),
  heels: new Set<MaterialFinish>(["smooth-leather"]),
  belt: new Set<MaterialFinish>(["smooth-leather", "suede", "textile"]),
  watch: new Set<MaterialFinish>([
    "smooth-leather",
    "metal",
    "suede",
    "textile",
  ]),
};

/**
 * Display order and option lists for the six multi-finish silhouettes
 * (issue #199).
 */
export const MULTI_FINISH_OPTIONS_BY_GARMENT_TYPE: Readonly<
  Partial<Record<GarmentType, readonly MaterialFinish[]>>
> = {
  watch: ["metal", "smooth-leather", "suede", "textile"],
  belt: ["smooth-leather", "suede", "textile"],
  sneakers: ["smooth-leather", "suede", "textile"],
  loafers: ["smooth-leather", "suede"],
  flats: ["smooth-leather", "suede"],
  sandals: ["smooth-leather", "suede"],
};

export const DEFAULT_FINISH_LABELS: Readonly<Record<MaterialFinish, string>> = {
  "smooth-leather": "Smooth Leather",
  suede: "Suede",
  textile: "Textile",
  metal: "Metal Bracelet",
};

export const FINISH_LABEL_BY_GARMENT_TYPE: Readonly<
  Partial<
    Record<GarmentType, Readonly<Partial<Record<MaterialFinish, string>>>>
  >
> = {
  watch: {
    metal: "Metal Bracelet",
    "smooth-leather": "Smooth Leather",
    suede: "Suede",
    textile: "Nylon & Sport",
  },
  belt: {
    "smooth-leather": "Smooth Leather",
    suede: "Suede",
    textile: "Woven & Web",
  },
  sneakers: {
    "smooth-leather": "Smooth Leather",
    suede: "Suede",
    textile: "Mesh & Canvas",
  },
  loafers: {
    "smooth-leather": "Smooth Leather",
    suede: "Suede",
  },
  flats: {
    "smooth-leather": "Smooth Leather",
    suede: "Suede",
  },
  sandals: {
    "smooth-leather": "Smooth Leather",
    suede: "Suede",
  },
};

/**
 * Garment-scoped finish overrides for swatches whose footwear material
 * differs from their accessory strap material (e.g., woven textile belts
 * and nylon/NATO watch straps).
 */
export const FINISH_AFFINITY_OVERRIDES_BY_GARMENT_TYPE: Readonly<
  Partial<
    Record<GarmentType, Readonly<Record<string, readonly MaterialFinish[]>>>
  >
> = {
  belt: {
    Khaki: ["textile"],
    Oatmeal: ["textile"],
    "Light Gray": ["textile"],
    "Warm Gray": ["textile"],
    Pewter: ["textile"],
    Charcoal: ["textile"],
    Navy: ["textile"],
    "Dark Indigo": ["textile"],
    "Slate Blue": ["textile"],
  },
  watch: {
    Charcoal: ["textile"],
    Navy: ["textile"],
    "Dark Indigo": ["textile"],
    "Slate Blue": ["textile"],
    Khaki: ["textile"],
  },
};

/**
 * Core everyday/smart-casual bottoms whose seeded colors are claimed
 * against secondary casual footwear (issue #66 pillar 2). Tailored wool
 * `trousers` stay on soft `co-wear-contrast` instead of hard-vetoing
 * casual sneakers #2.
 */
export const CORE_BOTTOM_GARMENT_TYPES: ReadonlySet<GarmentType> =
  new Set<GarmentType>(["jeans", "chinos"]);

/**
 * Swatch names that never read as a footwear lead (mirrors the invariants
 * curated set FOOTWEAR_FIRST_FORBIDDEN; Sage/Olive are textile-only and
 * Light Blue/Light Gray read as fabric, not shoe material).
 */
export const FOOTWEAR_FIRST_FORBIDDEN_NAMES: ReadonlySet<string> = new Set([
  "Sage",
  "Olive",
  "Light Blue",
  "Light Gray",
]);
