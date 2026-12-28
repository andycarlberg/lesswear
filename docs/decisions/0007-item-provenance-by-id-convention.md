# Item Provenance by Starter-Id Convention

- Status: accepted
- Date: 2026-12-28

## Context and Problem Statement

Routine Sync (`planRoutineSync`) and Seed Drift (`planSeedDrift`) treated every wardrobe item as engine-managed capsule content: Roadmap Sync trimmed unbought `Need` items past a routine's target and Seed Drift named surplus-holding or deficit-absorbing items in its disclosure rows, regardless of who created the item. A user's manually added watch, sweater, or sock group could therefore be removed by a routine change or silently recolored by a drift suggestion — user content destroyed by the engine's own housekeeping.

The engine and the user mint item ids through exactly two seams: `allocateUniqueId` (also used by `mintSockItem`) deterministically produces `starter-{paletteId}-{slotKey}` ids (with `-2`, `-3`, ... allocation suffixes), while `createItemId` in `src/hooks/useWardrobeStore.ts` is the only user-side minter (`crypto.randomUUID` or an `item-...` fallback). The id convention already carried provenance information that two consumers relied on before this decision (`planSeedDrift`'s baseline exclusion and `wardrobeOrder`'s `getStarterSlotOrdinal`), but nothing stated it as a contract.

## Considered Options

- **Derive provenance from the `starter-` id prefix convention** — item provenance is `isSeededItemId(id)` (`id.startsWith("starter-")`), promoted into a single shared predicate in `src/lib/seeding/idAllocation.ts` next to `allocateUniqueId`, the convention's author. Zero schema surface; existing backups are already correctly classified on next load.
- **Add an explicit `userAdded: true` field** — requires `SCHEMA_VERSION` 12 → 13, a tolerant migration whose only possible inference for existing items IS the id prefix (a legacy backup cannot distinguish a user add from an untouched seed by any other signal), a frozen `v13` fixture, a `validateItem` whitelist entry, and a `mergeState` field-copy rule — schema churn to store exactly what the id already encodes.

## Decision Outcome

Chosen option: **derive item provenance from the `starter-` id prefix convention** (`isSeededItemId` in `src/lib/seeding/idAllocation.ts`). Option B is Option A's inference plus schema churn for zero behavioral gain: the migration's inference step would compute `!id.startsWith("starter-")` for every existing item, which the direct derivation gets for free and heals existing backups on next load with no migration.

### Consequences

- **"Customs ride on top" accounting.** On the destructive (trim/baseline) side, routine sync and seed-drift baseline composition measure the SEEDED core against the routine target: user-added items are never trim/baseline-exclusion candidates and surface as protected surplus when beyond the target. On the constructive (add) side, `planRoutineSync`'s surviving-item counting is unchanged — customs count toward deficits, like `Owned` items already do — and seed-drift composition keeps counting customs (they satisfy deficits, preserving the pinned "manual add satisfies a deficit" behavior). Seed drift never NAMES a user-added item: neither recolor absorbers nor informational representatives may carry a non-starter id.
- **The convention is promoted into a deterministic sweep** (`tests/invariants.domain.test.ts`): every item minted by `buildSeededCloset` across all palettes, tracks, and routines satisfies `isSeededItemId`, and representative user-side id shapes (`crypto.randomUUID`, `item-...`, custom slugs) are pinned false.
- **Color-intent provenance stays with `colorEdited`.** The add-mode stamp (`colorTouched && !isEditMode → colorEdited: true`) is hoisted from the sock-only branch into `buildItemPayload`'s basePayload so any add with a user-picked color carries it; edit-mode saves keep stamping via `UPDATE_ITEM`'s change comparison. `colorTouched` is only ever set by explicit user input (swatch click / color-label typing in `ItemDetailSheet`), so smart defaults never stamp and engine-chosen colors stay suggestion-eligible across palette switches.
- **Finish-aware watch material comparison is explicitly DEFERRED** to a follow-up issue: comparing a custom textile watch strap against a metal watch target would need garment-material context in seed drift. Post-fix this case is unreachable through drift's mutating paths (customs are never drift absorbers), so it surfaces only as informational coverage, never a recolor suggestion.
