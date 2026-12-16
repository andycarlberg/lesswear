# Sequential Style-Coach Pipeline for Starter Wardrobe Generation

- Status: accepted
- Date: 2026-12-15

## Context and Problem Statement

Lesswear previously generated starter capsules by evaluating a static `SemanticColorSlot` sequence independently per garment silhouette (`PALETTE_SEEDING_SLOTS` + `slotSequence`) and splitting interchangeable garment pools (`knitwear`, `cold-casual-tops`) via blind round-robin (`distributeAcrossTypes`).

Because each garment template chose its standalone local-optimum color without observing the rest of the closet, 10–14 garments piled onto the primary dark neutral—creating winter monochrome stacking across `Coat`, `Jacket`, `Quarter-Zip`, `Hoodie`, `Flannel`, `Jeans`, and `Trousers`—while primary accents repeated and secondary neutrals and accents went unused across Cold, Warm, and Year-Round outfits. Pairwise lead-slot collision checks required maintaining a growing manual allowlist (`LEAD_SLOT_ALLOWLIST`) rather than addressing closet-wide balance, and blind round-robin pool splitting could not adapt intra-pool silhouettes to a user's office versus casual routine.

## Considered Options

- Independent per-template slot sequences with pairwise collision allowlists
- Global black-box combinatorial solver (ILP / simulated annealing)
- Sequential 3-stage Style-Coach pipeline (Functional Demand -> Silhouette Pass -> Frame-First Rack-Ledger Color Zipper)

## Decision Outcome

Chosen option: `"Sequential 3-stage Style-Coach pipeline (Functional Demand -> Silhouette Pass -> Frame-First Rack-Ledger Color Zipper)"`, because it solves closet-wide color and silhouette balance deterministically in sub-millisecond offline execution while preserving Lesswear's UX contracts and human-auditable styling rules. Independent per-template slot sequences cannot prevent global neutral or accent bunching without continually expanding pairwise exemptions, whereas a global ILP or simulated annealing solver introduces unnecessary algorithmic complexity, opaque failure modes, and runtime overhead for an offline-first browser PWA.

The pipeline enforces four core architectural invariants:

1. **Strict sequential separation (`How many -> Which silhouette -> What color`):**
   - `scheduleSizing` computes pure calendar and laundry functional demands (fixed staples plus unresolved pool totals).
   - The Coach Silhouette Pass resolves interchangeable pools from `(functionalDemand, routine, track, lockedItems)` without reading color settings. This preserves Lesswear's UX contract where schedule changes add or trim items via `planRoutineSync`; palette, appetite, or mood changes update target colors without silently recoloring existing items, and confirmed recoloring via `planSeedDrift` and `ReferenceView` applies eligible same-type replacements one-for-one.
   - The Coach Color Pass assigns swatches against a live `RackLedger` that tracks global neutral/accent concentration and outfit co-wear exposure.

2. **`Frame First, Fill Second` pass ordering:**
   - Color assignment proceeds in five ordered tiers: `Bottoms & Footwear -> Outer Shells & Tailoring -> Utility Base Top Canvas -> ROI-Ranked Accents & Sandwich Mid-Layers -> Finishing Accessories`.
   - Low-color-freedom, high-wear-frequency hubs (`Bottoms`, `Coat`, `Jacket`, `Suit`) lock before 8–10-swatch flexible inner layers so inner tops and knits never corner `Coat` or `Jacket` out of their narrow retail-canonical neutral menus.
   - `Coat` and `Jacket` are treated as mutually exclusive outer shells (`coWear = 0`), while `Jacket` diversifies across canonical field and shell neutrals against its true co-wear `Bottoms` and global neutral concentration.

3. **Non-destructive rack-aware routine sync:**
   - `planRoutineSync` loads all surviving items (`Owned`, `Upgrade`, and existing `Need`) into the `RackLedger` untouched and scores only newly added deficits against the live closet, honoring the no-silent-recolor rule (Option A+ palette model).

4. **Verification via a 3-tier test pyramid:**
   - **Tier 1:** Isolated deterministic rule unit tests covering pool resolution, pass ordering, `RackLedger` scoring, and co-wear exclusions.
   - **Tier 2:** Exhaustive ~2,600+ combination coaching invariant sweeps across tracks, climates, routines, palettes, appetites, and mood settings.
   - **Tier 3:** Eight human-readable whole-closet canary snapshots guarding representative real-world capsules.

### Consequences

- Good, because closet-wide `RackLedger` scoring eliminates winter monochrome neutral stacking and repeated primary accent bunching across Cold, Warm, and Year-Round outfits.
- Good, because replacing per-template static slot progressions removes ~2,400 lines of static slot tables and the 60-pair `LEAD_SLOT_ALLOWLIST`.
- Good, because deterministic greedy pass execution runs in `<1ms` offline with transparent, rule-level diagnostics.
- Good, because the pipeline requires zero `SCHEMA_VERSION` bump; existing v7 users preserve their closets untouched and surface optional color updates via `seedDrift`.
- Bad (accepted trade-off), because routine monotonicity must now be asserted at the functional-unit/pool level rather than per individual `GarmentType` so intra-pool silhouettes can adapt between office and non-office routines.
