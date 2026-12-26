# Retail Shoppability Seam, Track Inheritance, and Gamut Reduction

- Status: accepted
- Date: 2026-12-25

## Context and Problem Statement

`src/data/garmentShoppability.ts` and `src/lib/seeding/shoppability.ts` previously conflated objective retail stock availability with style-coach taste inside a single `SHOPPABILITY_PROFILES_BY_GARMENT_TYPE` table across all 59 `GarmentType`s: ordinal gates (`minOrdinal`, `maxOrdinal`, `ordinal0Score`), formality and occasion bans (`BOTTOM_FORBIDDEN_RULE`, `EVENING_PIECE_RULES`, `TIE_AND_POCKET_SQUARE_GUARDS`, `VIVID_ELIGIBLE_GARMENT_TYPES`, `footwearLeadBlocked`, `CASUAL_EARTH_SUEDE_NAMES`), lead rankings (`orderedLeads`), numeric weights, secondary tie-break buckets (`subTierBuckets`), and per-swatch repeat limits (`repeatable`).

Because retail stock and editorial coaching shared one seam (`evaluateShoppability(type, swatch, ordinal, palette?)`), callers could not ask whether a garment is stocked at retail without fabricating `ColorSwatch` or `ordinal` values, retail audits could not be separated from styling opinions, retail stock could not vary cleanly across wardrobe tracks (`menswear`, `womenswear`, `gender-neutral`), and `RackLedger` could not narrow per-slot candidates cleanly when two-tier avoids and track-aware retail availability arrive across issues #188–#191.

## Considered Options

### Retail shoppability vs. styling overlays (#188)

- **Keep a single combined profile table** — keeps retail stock entangled with ordinal gates, palette context, and scoring weights, preventing pure retail queries and independent retail audits.
- **Dual-authority mirrored tier tables (`minTier` across two full 59-garment family tables)** — rejected because any #189 retail availability edit would silently drift or be shadowed unless mirrored manually in `src/data/garmentStyling.ts`.
- **Single-authority ordinal-free retail availability seam (`garmentShoppability` / `shoppability`) composed with ADR 0002 data-only styling overlays (`garmentStyling` / `stylingRules`).**

### `gender-neutral` retail track resolution (#189)

- **Maintain a third independent 59-garment retail availability matrix** — duplicates retail stock data for shared silhouettes and multiplies drift during audits.
- **Hard-alias `gender-neutral` retail availability to `menswear`** — unnecessarily hides colors stocked in womenswear cuts and fabrics at major retailers.
- **Permissive-union track inheritance (`maxRetailTier(menswear, womenswear)`) with decoupled silhouette curation and styling overlays.**

### Gamut narrowing and lineage storage (#190–#191)

- **Persist per-item gamut/fallback lineage fields with a `SCHEMA_VERSION` bump** — adds migration surface for data deterministically derivable from current state.
- **Synthesize placeholder `ColorSwatch` / `ordinal` arguments against the legacy `evaluateShoppability` seam** — couples `RackLedger` candidate narrowing to styling rules and synthetic ordinals.
- **Per-slot `RackLedger` gamut reduction using the retail-availability seam directly, with derived display-time lineage and zero `SCHEMA_VERSION` bump.**

## Decision Outcome

Chosen option: **single-authority ordinal-free retail shoppability composed with ADR 0002 styling overlays, permissive-union `gender-neutral` track inheritance, and schema-neutral `RackLedger` gamut reduction**, governing the 4-issue arc (#188–#191).

1. **Single-authority ordinal-free retail shoppability and data-only styling overlays (#188):**
   - `src/data/garmentShoppability.ts` and `src/lib/seeding/shoppability.ts` answer one ordinal-free, palette-free, role-free, mood-free, and score-free question—`evaluateRetailAvailability(type, swatchName) -> "canonical" | "common" | "niche" | "unavailable"`—as the **single authority** for base retail stock availability.
   - `src/data/garmentStyling.ts` (strictly data-only per [ADR 0002](./0002-seeding-pipeline-isolation-and-data-purity.md), enforced via `collectPurifiedDataViolations` in `tests/helpers/boundaryAst.ts`) and `src/lib/seeding/stylingRules.ts` hold all coaching overlays—`orderedLeads`, fashion guards (`BOTTOM_FORBIDDEN_RULE`, `EVENING_PIECE_RULES`, `TIE_AND_POCKET_SQUARE_GUARDS`, `VIVID_ELIGIBLE_GARMENT_TYPES`, `footwearLeadBlocked`, `CASUAL_EARTH_SUEDE_NAMES`), ordinal gates (`minOrdinal`, `maxOrdinal`, `ordinal0Score`), `tierScores`, score overrides, `subTierBuckets`, and `repeatable` limits—without duplicating retail color-family membership tables.
   - `src/lib/seeding/stylingRules.ts` composes base retail availability with styling overlays through `evaluateGarmentColorFit(type, swatch, ordinal, palette?)`.
   - **Epistemic boundary:** TypeScript types and static AST invariants enforce _structural_ separation by making ordinal, palette, role, mood, and score fields unrepresentable in retail availability data, but they cannot prove a developer's _epistemic intent_; keeping editorial taste out of retail cells relies on retail-audit review discipline during #189 ("can you walk into a major retailer and buy this?").

2. **`gender-neutral` permissive-union track inheritance (#189):**
   - Rather than duplicating a third retail availability matrix or hard-aliasing `gender-neutral` to `menswear`, `gender-neutral` resolves retail availability via permissive union `maxRetailTier(menswear, womenswear)` for garments stocked in either track.
   - Curated silhouette membership (`STARTER_TEMPLATES_BY_TRACK`) and fashion/styling overlays stay decoupled from retail inheritance, preserving `gender-neutral` capsule curation while exposing real retail stock across both parent tracks.

3. **Per-slot `RackLedger` gamut reduction with derived display-time lineage and zero `SCHEMA_VERSION` bump (#190–#191):**
   - As retail availability splits and two-tier avoids land (#190), seeding narrows per-slot color candidates inside `src/lib/seeding/rackLedger.ts` using the retail-availability seam directly, without fabricating fake `ColorSwatch` or `ordinal` values.
   - Display-time gamut and fallback lineage are derived on demand without persisting new fields or bumping `SCHEMA_VERSION`, remaining schema-neutral per [ADR 0001](./0001-style-coach-wardrobe-generation.md) and preserving `tests/invariants.migrations.test.ts` contracts.

### Consequences

- Good, because any module (including `RackLedger` and retail audits) can query base retail stock via `evaluateRetailAvailability(type, swatchName)` without synthetic `ColorSwatch` or `ordinal` inputs.
- Good, because keeping retail family membership single-homed in `src/data/garmentShoppability.ts` prevents silent drift or shadowing during #189 retail audits.
- Good, because `src/data/garmentStyling.ts` inherits [ADR 0002](./0002-seeding-pipeline-isolation-and-data-purity.md) compile-time type checking and static `collectPurifiedDataViolations` data purity.
- Good, because `gender-neutral` track inheritance reuses `menswear` and `womenswear` retail data without maintaining a third 59-garment matrix.
- Good, because `RackLedger` gamut reduction and display-time lineage require zero `SCHEMA_VERSION` bump and keep `tests/invariants.migrations.test.ts` untouched.
- Bad (accepted trade-off), because structural types and AST invariants cannot detect editorial taste disguised as a retail tier; keeping retail cells purely empirical requires #189 review discipline.
