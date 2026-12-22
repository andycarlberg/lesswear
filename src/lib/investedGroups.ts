import { SOCK_GARMENT_TYPES, type WardrobeItem } from "@/types/wardrobe";

// Issue #109: a Need sock group can hold recorded pairs (ownedCount > 0
// while the target is unmet), so partial ownership must also gate the
// destructive re-seed acknowledgment — replacing the capsule would
// otherwise silently discard those pairs.
export function investedSockGroupCount(items: readonly WardrobeItem[]): number {
  return items.filter(
    (item) =>
      SOCK_GARMENT_TYPES.some((sockType) => sockType === item.garmentType) &&
      item.status === "Need" &&
      (item.ownedCount ?? 0) > 0,
  ).length;
}
