import type { GarmentType } from "../types/wardrobe";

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
  "Sage",
  "Forest Green",
  "Pine Green",
  "Navy",
  "Dark Indigo",
  "Slate Blue",
  "Charcoal",
  "Black",
  "Chocolate Brown",
  "Espresso",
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
