import {
  type GarmentType,
  type ItemStatus,
  SOCK_GARMENT_TYPES,
  type SockGarmentType,
  type WardrobeItem,
} from "@/types/wardrobe";

export const SOCK_OWNED_COUNT_MIN = 0;
export const SOCK_OWNED_COUNT_MAX = 99;
export const SOCK_TARGET_COUNT_MIN = 1;
export const SOCK_TARGET_COUNT_MAX = 99;

/** The four keys that exist only on sock groups. */
export const SOCK_QUANTITY_KEYS = [
  "ownedCount",
  "targetCount",
  "targetEdited",
  "notesEdited",
] as const;

// Deliberately does NOT reuse seeding's isSockGarmentType
// (src/lib/seeding/sockItems.ts): importing the seeding façade would cycle
// (the façade re-exports capsuleAssembly, which imports this module) and
// importing the internal is a boundary violation; both copies derive from the
// same SOCK_GARMENT_TYPES list.
const SOCK_GARMENT_TYPE_SET: ReadonlySet<string> = new Set(SOCK_GARMENT_TYPES);

export function isSockGarmentType(
  garmentType: GarmentType,
): garmentType is SockGarmentType {
  return SOCK_GARMENT_TYPE_SET.has(garmentType);
}

export function sockStatusFromCounts(
  ownedCount: number,
  targetCount: number,
): ItemStatus {
  return ownedCount >= targetCount ? "Owned" : "Need";
}

/**
 * Targets are integers 1..99: non-finite values are rejected (null) and
 * fractional ones are truncated BEFORE the bounds apply, so a fraction never
 * rounds its way into (or out of) range.
 */
export function clampSockTargetCount(raw: number): number | null {
  if (!Number.isFinite(raw)) {
    return null;
  }
  return Math.min(
    Math.max(Math.trunc(raw), SOCK_TARGET_COUNT_MIN),
    SOCK_TARGET_COUNT_MAX,
  );
}

/**
 * Quantities are integers: non-finite deltas are rejected (null), and the
 * DELTA is truncated before the sum so a fractional delta (-0.5) is a no-op,
 * never an extra removed pair. The ceiling is Math.max(targetCount,
 * currentOwned): a lowered target keeps surplus pairs, and they decrement one
 * at a time, so the ceiling is never below the current owned count.
 */
export function clampSockOwned(
  currentOwned: number,
  delta: number,
  targetCount: number,
): number | null {
  if (!Number.isFinite(delta)) {
    return null;
  }
  return Math.min(
    Math.max(currentOwned + Math.trunc(delta), SOCK_OWNED_COUNT_MIN),
    Math.max(targetCount, currentOwned),
  );
}

/**
 * Issue #109: the store owns the sock quantity contract at the mutation
 * boundary. Sock items always carry bounded integer pair counts with the
 * status derived from them (never "Upgrade"), so an ADD_ITEM or UPDATE_ITEM
 * caller that omits the fields still persists a validator-clean item.
 * Non-sock items never carry quantity keys at all — converting a silhouette
 * strips them (key absent, not merely undefined) so persisted state and the
 * shopping export honor the non-sock contract.
 */
export function normalizeSockContract(item: WardrobeItem): WardrobeItem {
  if (!isSockGarmentType(item.garmentType)) {
    // Key PRESENCE, not value: a conversion payload can carry explicit
    // `undefined` values (the sheet's sock→non-sock save), which leave the
    // keys present-but-undefined — the early-out must not mistake that for
    // an already-clean item.
    if (SOCK_QUANTITY_KEYS.every((key) => !Object.hasOwn(item, key))) {
      return item;
    }
    const stripped: WardrobeItem = { ...item };
    for (const key of SOCK_QUANTITY_KEYS) {
      delete stripped[key];
    }
    return stripped;
  }
  const rawTarget = item.targetCount;
  const rawOwned = item.ownedCount;
  const targetCount = Math.min(
    Math.max(
      Math.trunc(
        typeof rawTarget === "number" && Number.isFinite(rawTarget)
          ? rawTarget
          : 1,
      ),
      SOCK_TARGET_COUNT_MIN,
    ),
    SOCK_TARGET_COUNT_MAX,
  );
  const ownedCount = Math.min(
    Math.max(
      Math.trunc(
        typeof rawOwned === "number" && Number.isFinite(rawOwned)
          ? rawOwned
          : 0,
      ),
      SOCK_OWNED_COUNT_MIN,
    ),
    SOCK_OWNED_COUNT_MAX,
  );
  const status = sockStatusFromCounts(ownedCount, targetCount);
  const normalized: WardrobeItem = { ...item, ownedCount, targetCount, status };
  // Issue #228: sock items never carry stand-in provenance (the storage
  // validator rejects it on socks) — UPDATE_ITEM spreads the stored item
  // before this normalizer, so a direct patch flipping garmentType to a sock
  // must not persist a validator-invalid item.
  if (Object.hasOwn(normalized, "colorFallbackFrom")) {
    delete normalized.colorFallbackFrom;
  }
  return normalized;
}

/** Untouched = a zero-owned seeded Need group the user never edited in any
 * way. User-added (non-starter) groups are never "untouched": creating the
 * group is itself user input (Issue #207), so the sock pass never trims,
 * retargets, or re-seasons it, and it is preferred as a match over an
 * untouched seeded duplicate.
 *
 * The starter- id convention is single-homed in seeding/idAllocation's
 * isSeededItemId; like the SOCK_GARMENT_TYPE_SET derivation above, the check
 * is re-derived inline because this module must not import seeding internals
 * (façade-only boundary) or the façade itself (import cycle through
 * sockSync). */
export function isUntouchedSockGroup(item: WardrobeItem): boolean {
  return (
    item.id.startsWith("starter-") &&
    item.status === "Need" &&
    (item.ownedCount ?? 0) === 0 &&
    !item.targetEdited &&
    !item.colorEdited &&
    // Notes-edit provenance (issue #109 review): user-authored notes are
    // user content — a notes-edited zero-owned group never trims, exactly
    // like a target- or color-edited one.
    !item.notesEdited
  );
}
