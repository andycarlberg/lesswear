/**
 * Issue #109 sock seeding constants. Data-only module (docs/decisions/0002):
 * plain serializable values plus rationale comments — no functions. The
 * demand/lookup logic consuming these tables lives in
 * `src/lib/seeding/sockItems.ts`.
 */
import type { LeatherTone, SockGarmentType } from "../types/wardrobe";

/**
 * One pair = one wear between washes, so sock targets scale from the tiers'
 * COVERAGE_DAYS_BY_TIER days plus a one-pair buffer. Targets are starting
 * points the user adjusts to their own laundry cadence (issue #109
 * philosophy). Issue #125 splits the everyday demand across the two
 * bottom-adjacent stacks: casual-dress sizes from everyday + smart-casual,
 * crew sizes from everyday + cold-weather lounge.
 */
export const DRESS_SOCK_DAYS_SHARE = 0.75;
export const CASUAL_DRESS_SMART_DAYS_SHARE = 0.75;
export const CASUAL_DRESS_EVERYDAY_DAYS_SHARE = 0.5;
export const CREW_EVERYDAY_DAYS_SHARE = 0.5;
export const NO_SHOW_DAYS_SHARE = 0.5;
export const SOCK_TARGET_BUFFER = 1;
export const MAX_SOCK_GROUP_TARGET = 10;
/** Matches MAX_SOCK_GROUP_TARGET so a 7-10-days warm-weather lounge cycle is not clamped below laundry cadence. */
export const MAX_NO_SHOW_TARGET = 10;

/**
 * Wool boot socks earn multiple wears between washes, so they seed from the
 * climate's boot cadence rather than the per-day crew formula: four-season
 * wearers reach for boots roughly half the year, mostly-cold wearers most of
 * the year.
 */
export const BOOT_CREW_TARGET_BY_CLIMATE = {
  "four-season": 3,
  "mostly-cold": 4,
} as const;

/**
 * Preferred lead swatch names per sock group, in priority order. Dress socks
 * match dark trouser neutrals; no-show color is flexible in reality (issue
 * #109), but WardrobeItem requires a color, so the palette's lightest neutral
 * leads.
 */
export const SOCK_COLOR_PREFERENCE_BY_TYPE = {
  "dress-socks": ["Charcoal", "Navy", "Black"],
  "casual-dress-socks": ["Charcoal", "Navy", "Light Gray"],
  "no-show-socks": ["Soft White", "Light Gray", "Off-White", "Crisp White"],
  "boot-socks": ["Charcoal", "Pewter", "Navy"],
  // Crew color is flexible in reality (cozy heather grays lead); the
  // swatch exists for rendering, matching the no-show approach.
  "crew-socks": ["Light Gray", "Pewter", "Charcoal"],
} as const satisfies Readonly<Record<SockGarmentType, readonly string[]>>;

/**
 * Seeded shopping guidance per sock group. `{color}` is replaced with the
 * resolved swatch NAME (never a hex) by the logic layer in sockItems.ts.
 * Issue #125's thin-weave/footwear distinction: casual-dress pairs with
 * casual trousers and leather casual shoes; crew is cushioned housewear
 * for joggers/slippers and lifestyle sneakers, color flexible (no {color}).
 */
export const SOCK_NOTE_BY_TYPE = {
  "dress-socks":
    "Fine-gauge over-the-calf or mid-calf; stick to solid {color} (or tonal micro-texture) matching trousers or shoes.",
  "casual-dress-socks":
    "Thin-weave, fine-gauge flat-knit combed cotton or lightweight merino; solid or subtle pattern (dots, stripes, marl) anchored in {color}. Pairs with jeans, chinos, or casual trousers and loafers, derbies, chukkas, or minimalist leather sneakers.",
  "no-show-socks":
    "Color is flexible (neutral black, white, gray, or skin-tone). Use ultra-low liners with silicone grips for loafers/flats, or low-cut/tab-back no-show for sneakers.",
  "boot-socks": "Mid- or heavy-weight wool; ensure height clears boot collar.",
  "crew-socks":
    "Soft, cushioned, or ribbed cotton/merino for indoor loungewear with joggers or slippers and casual everyday jeans with lifestyle or athletic sneakers; color is flexible.",
} as const satisfies Readonly<Record<SockGarmentType, string>>;

/**
 * Issue #109 follow-up: sock groups are seeded per COLOR GROUP derived from
 * the wardrobe's actual bottoms (socks match the pants), not one static
 * preference per sock type. Band membership is a TYPE set, not a persisted
 * tier: items carry no dress tiers (issue #55), so the mapping is
 * documentary — the dress band serves business-casual+formal wear and the
 * casual band serves everyday+smart-casual wear.
 */
export const SOCK_BOTTOM_TYPES_BY_BAND = {
  // Dress band: trousers only. Chinos are everyday/smart-casual pants — an
  // earth-neutral chinos color (Taupe) belongs in the casual band's crew
  // groups, not in a formal dress stack; with zero trousers the
  // leatherTone / static fallback covers a dress-heavy routine.
  dress: ["trousers"],
  casual: ["jeans", "chinos", "trousers"],
} as const;

export type SockBottomBand = keyof typeof SOCK_BOTTOM_TYPES_BY_BAND;

/**
 * Swatch names qualifying as sock neutrals — the gray/blue/charcoal family
 * plus the earth neutrals (taupe, khaki, stone, sand, browns, tan, camel):
 * earth-toned chinos and trousers are canonical sock matches. Chromatic and
 * accent bottoms (Burgundy, Olive, Sage, and every other non-neutral) never
 * mint a matching sock group — their demand weight is absorbed into the
 * qualifying neutrals instead, and the leatherTone fallback only fires when
 * NO neutral qualifies.
 */
export const SOCK_NEUTRAL_FAMILY_NAMES: ReadonlySet<string> = new Set([
  "Charcoal",
  "Navy",
  "Black",
  "Light Gray",
  "Pewter",
  "Warm Gray",
  "Taupe",
  "Khaki",
  "Stone",
  "Sand",
  "Dark Brown",
  "Chocolate Brown",
  "Espresso",
  "Tan",
  "Camel",
]);

/**
 * Non-family jeans washes (Slate Blue, Indigo) map to Navy: dark/indigo
 * denim canonically pairs with navy socks, and wash variation does not
 * change the pairing. Neutral-family washes (Charcoal, Black, etc.) are
 * NAME-FIRST — they qualify by their own color before this mapping ever
 * applies, so a Charcoal wash of jeans stays a Charcoal sock.
 */
export const SOCK_DENIM_SOCK_COLOR = "Navy" as const;

/**
 * Dress-band-only last resort when zero dress-band bottoms qualify as
 * neutrals: match the palette's dominant shoe leather. `tan` maps to
 * Charcoal (matching socks to tan shoes reads overly literal; the palette's
 * dark trouser neutral is the canonical buy).
 */
export const SOCK_FALLBACK_COLOR_BY_LEATHER_TONE = {
  black: "Black",
  "dark-brown": "Dark Brown",
  tan: "Charcoal",
} as const satisfies Readonly<Record<LeatherTone, string>>;

/**
 * Per-type color-group caps: casual-dress drawers legitimately hold three
 * neutral stacks (e.g. Charcoal, Slate Blue, Taupe), while dress drawers
 * stay at two and crew/no-show/boot remain single stacks.
 */
export const SOCK_MAX_GROUPS_BY_TYPE = {
  "dress-socks": 2,
  "casual-dress-socks": 3,
  "crew-socks": 1,
  "no-show-socks": 1,
  "boot-socks": 1,
} as const satisfies Readonly<Record<SockGarmentType, number>>;

/**
 * Crew-sock demand share: one pair per wear between washes (crew socks are
 * worn once around the house before laundering), so cold-weather lounge
 * days map 1:1 to pairs — same one-per-wear philosophy as the other sock
 * formulas.
 */
export const CREW_LOUNGE_DAYS_SHARE = 1;

/**
 * The 2-pair floor applies only when the total demand can give EVERY
 * selected group at least two pairs (total >= floor × group count); under
 * thin demand the split stays even and one-pair groups are intended
 * (e.g. two trouser colors at a 2-pair demand split 1/1).
 */
export const SOCK_MIN_PAIRS_PER_GROUP = 2;

/**
 * Static-fallback crew doubling threshold: below 6 total pairs the second
 * static color group would be thinner than the 2-pair floor, so the
 * preference lead carries the whole demand alone.
 */
export const SOCK_SECOND_STATIC_GROUP_MIN_TOTAL = 6;
