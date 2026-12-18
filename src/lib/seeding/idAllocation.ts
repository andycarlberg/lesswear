import type { PaletteId } from "@/types/wardrobe";

/**
 * Deterministic starter-slot id allocation, shared by the capsule assembly
 * and the sock group planner. Lives in its own leaf module so the seeding
 * dependency graph stays downward-only (capsuleAssembly → sockItems without
 * a cycle through the id allocator).
 */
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
