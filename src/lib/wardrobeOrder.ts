import {
  GARMENT_TYPES,
  type GarmentType,
  type WardrobeItem,
} from "@/types/wardrobe";

/**
 * Canonical garment-type display order (Bottoms before Shoes, etc.), shared by
 * the wardrobe grid. Unknown types sort last for forward compatibility.
 */
export const GARMENT_TYPE_ORDER: ReadonlyMap<GarmentType, number> = new Map(
  GARMENT_TYPES.map((type, index) => [type, index]),
);

const STARTER_ID_PREFIX = "starter-";
const TRAILING_ORDINAL = /-(\d+)$/;

/**
 * Derives the capsule slot ordinal from a starter item id at display time
 * (`starter-<paletteId>-<slotKey>` = slot 1, then `-2`, `-3`, ...). No template
 * slotKey ends in `-<digits>`, so the trailing suffix is unambiguous. Returns
 * null for non-starter (custom) ids.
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
 * Sorts items into capsule priority order: garment type first, then starter
 * slot ordinals (custom items after seeded ones), with stable input order for
 * remaining ties. Status-independent by design — never reads the filtered
 * subset, so cycling statuses never reorders the grid.
 */
export function sortWardrobeItemsByCapsulePriority(
  items: readonly WardrobeItem[],
): WardrobeItem[] {
  return [...items].sort((a, b) => {
    const typeDelta =
      (GARMENT_TYPE_ORDER.get(a.garmentType) ?? Number.MAX_SAFE_INTEGER) -
      (GARMENT_TYPE_ORDER.get(b.garmentType) ?? Number.MAX_SAFE_INTEGER);
    if (typeDelta !== 0) return typeDelta;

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
