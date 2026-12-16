import { DEFAULT_COLOR_APPETITE } from "@/data/palettes";
import { DEFAULT_STARTER_ROUTINE } from "@/data/routineOptions";
import { buildStarterCapsule } from "@/data/starterCapsule";
import {
  type ColorAppetite,
  DEFAULT_WARDROBE_TRACK,
  GARMENT_TYPES,
  type GarmentType,
  type PaletteId,
  type PaletteMoodTuning,
  type StarterRoutine,
  type WardrobeItem,
  type WardrobeTrack,
} from "@/types/wardrobe";

/**
 * Canonical garment-type display order (Bottoms before Shoes, etc.), shared by
 * the wardrobe grid. Unknown types sort last for forward compatibility.
 */
export const GARMENT_TYPE_ORDER: ReadonlyMap<GarmentType, number> = new Map(
  GARMENT_TYPES.map((type, index) => [type, index]),
);

/**
 * Per garment type, each curated color's slot rank: the index of its first
 * appearance in that type's generation color list (issue #73 review: an item's
 * curated slot is its color's position in the sequence the capsule builder
 * resolves — including #66 footwear guard re-routes — not its allocation
 * suffix). Colors outside the list (user-edited or custom colors, types a
 * track never seeds) are unranked and trail ranked colors.
 */
export type CuratedColorRanks = ReadonlyMap<
  GarmentType,
  ReadonlyMap<string, number>
>;

const STARTER_ID_PREFIX = "starter-";
const TRAILING_ORDINAL = /-(\d+)$/;
const UNRANKED = Number.MAX_SAFE_INTEGER;

const curatedRankCache = new Map<string, CuratedColorRanks>();

/**
 * Derives the capsule slot ordinal from a starter item id at display time
 * (`starter-<paletteId>-<slotKey>` = slot 1, then `-2`, `-3`, ...). No template
 * slotKey ends in `-<digits>`, so the trailing suffix is unambiguous. Returns
 * null for non-starter (custom) ids.
 *
 * The suffix is an *allocation* order, not a slot rank: routine sync mints ids
 * in whatever order colors are missing, so allocation history can hand the
 * bare id to a secondary color. It is only a same-color tie-break here; curated
 * order comes from `getCuratedColorRanks`.
 */
export function getStarterSlotOrdinal(id: string): number | null {
  if (!id.startsWith(STARTER_ID_PREFIX)) {
    return null;
  }
  const match = TRAILING_ORDINAL.exec(id);
  if (match === null) {
    return 1;
  }
  return Number.parseInt(match[1] ?? "", 10);
}

/**
 * Curated per-type color ranks for one capsule-generation context. Backed by a
 * module cache keyed on the full generation input set — `buildStarterCapsule`
 * is pure and deterministic, so identical inputs always reuse the same ranks.
 * Mirrors `buildStarterCapsule`'s signature so callers can pass the exact
 * arguments any item set was generated with.
 */
export function getCuratedColorRanks(
  paletteId: PaletteId,
  routine: StarterRoutine = DEFAULT_STARTER_ROUTINE,
  colorAppetite: ColorAppetite = DEFAULT_COLOR_APPETITE,
  tuning?: PaletteMoodTuning,
  track: WardrobeTrack = DEFAULT_WARDROBE_TRACK,
): CuratedColorRanks {
  const cacheKey = JSON.stringify([
    paletteId,
    routine,
    colorAppetite,
    tuning?.vibrancy,
    tuning?.harmony,
    track,
  ]);
  const cached = curatedRankCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  const ranks = new Map<GarmentType, Map<string, number>>();
  for (const item of buildStarterCapsule(
    paletteId,
    routine,
    colorAppetite,
    tuning,
    track,
  )) {
    let byType = ranks.get(item.garmentType);
    if (!byType) {
      byType = new Map<string, number>();
      ranks.set(item.garmentType, byType);
    }
    if (!byType.has(item.colorName)) {
      byType.set(item.colorName, byType.size);
    }
  }

  curatedRankCache.set(cacheKey, ranks);
  return ranks;
}

function getCuratedRank(
  item: WardrobeItem,
  colorRanks: CuratedColorRanks,
): number {
  return colorRanks.get(item.garmentType)?.get(item.colorName) ?? UNRANKED;
}

/**
 * Sorts items into capsule priority order: garment type first, then each
 * item's curated color slot rank (an item matching a curated color leads with
 * that color's slot position whether it was seeded or manually added), then
 * starter slot ordinals for same-color ties, with unranked colors trailing
 * (starters by ordinal, customs after) and stable input order for remaining
 * ties. Status-independent by design — never reads the filtered subset, so
 * cycling statuses never reorders the grid.
 */
export function sortWardrobeItemsByCapsulePriority(
  items: readonly WardrobeItem[],
  colorRanks: CuratedColorRanks,
): WardrobeItem[] {
  return [...items].sort((a, b) => {
    const typeDelta =
      (GARMENT_TYPE_ORDER.get(a.garmentType) ?? UNRANKED) -
      (GARMENT_TYPE_ORDER.get(b.garmentType) ?? UNRANKED);
    if (typeDelta !== 0) return typeDelta;

    const rankDelta =
      getCuratedRank(a, colorRanks) - getCuratedRank(b, colorRanks);
    if (rankDelta !== 0) return rankDelta;

    const aOrdinal = getStarterSlotOrdinal(a.id);
    const bOrdinal = getStarterSlotOrdinal(b.id);
    if (aOrdinal === null && bOrdinal !== null) return 1;
    if (aOrdinal !== null && bOrdinal === null) return -1;
    if (aOrdinal !== null && bOrdinal !== null && aOrdinal !== bOrdinal) {
      return aOrdinal - bOrdinal;
    }

    return 0;
  });
}
