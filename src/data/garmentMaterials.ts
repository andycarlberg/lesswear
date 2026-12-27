import type { GarmentType } from "../types/wardrobe";

/**
 * Material/finish vocabulary for the generalized garment-class layer
 * (issue #66). Swatches express which finishes they credibly read as, and
 * garment classes express which finishes lead their silhouettes — the two
 * lists together steer palette-native color resolution without any
 * per-palette overrides.
 */
export type MaterialFinish = "smooth-leather" | "suede" | "textile";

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
};

/**
 * Defines finish eligibility per footwear type (used for `notesByFinish`
 * resolution, sneaker finish-eligibility checks, and Light Gray
 * textile-footwear gating), while #1 retail/calfskin-first scoring lives in
 * `evaluateFootwearShoppability` (`src/lib/seeding/shoppability.ts`). Types
 * without an entry (belts, watches, sunglasses, and all non-footwear
 * templates) keep today's resolution byte-for-byte. There is deliberately NO
 * formality ordering here: smooth-leather shoes legitimately share the
 * palette's primary leather lead (issue #66 pillar 3).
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
