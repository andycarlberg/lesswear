import type { PaletteId } from "@/types/wardrobe";

/**
 * Deterministic starter-slot id allocation, shared by the capsule assembly
 * and the sock group planner. Lives in its own leaf module so the seeding
 * dependency graph stays downward-only (capsuleAssembly → sockItems without
 * a cycle through the id allocator).
 */
export const STARTER_ID_PREFIX = "starter-";

/** Issue #207: engine-minted ids are always starter-...; anything else is
 * user content that sync must never trim or drift-flag. */
export function isSeededItemId(id: string): boolean {
  return id.startsWith(STARTER_ID_PREFIX);
}

export function allocateUniqueId(
  paletteId: PaletteId,
  slotKey: string,
  usedIds: Set<string>,
): string {
  const baseId = `starter-${paletteId}-${slotKey}`;
  if (!usedIds.has(baseId)) {
    usedIds.add(baseId);
    return baseId;
  }

  let suffix = 2;
  let candidate = `${baseId}-${suffix}`;
  while (usedIds.has(candidate)) {
    suffix += 1;
    candidate = `${baseId}-${suffix}`;
  }
  usedIds.add(candidate);
  return candidate;
}
