# Two-Way Substitution Silhouette Taxonomy Rule

- Status: accepted
- Date: 2026-12-27

## Context and Problem Statement

Before Issue #201, `GARMENT_TYPES` carried 59 silhouettes across three tracks, including three menswear-only variants whose garment role, dress tiers, layering position, laundry cadence, and retail color stock overlapped almost completely with an existing cross-track silhouette:

- `henley` alongside `long-sleeve-tee` (paired in the menswear-only `cold-casual-tops` pool)
- `quarter-zip` alongside `sweater` (split in the menswear-only 3-entry `knitwear` pool, requiring a `b >= 1` ordering hack in `getActiveCoachPools`)
- `ocbd` alongside `button-down` (`ocbd` restricted to `menswear`, `button-down` restricted to `womenswear` and `gender-neutral`)

Without an explicit taxonomy criterion, adding neckline, placket, or weave variants multiplies SVG maintenance, pool-ordering branches (`hasUtilityFloor`, `b >= 1`), retail availability rows, and styling rules without improving the user's wardrobe guidance.

## Considered Options

### Taxonomy rule for keeping vs. consolidating silhouettes

- **Keep neckline/placket/weave variants as distinct `GarmentType`s** — preserves micro-silhouette SVGs and literal labels (`Henley`, `Quarter-Zip`, `OCBD Shirt`), but inflates `GARMENT_TYPES`, fragments pool sizing with special-case coach branches, and prevents cross-track convergence.
- **Collapse every garment sharing an outfit zone** — over-consolidates genuinely different garments such as `cardigan` into `sweater` or `dress-shirt` into `button-down`, losing meaningful dress-tier, layering, wash-rate, and retail-gamut distinctions.
- **Adopt the Two-Way Substitution Taxonomy Rule across four structural axes**, requiring a silhouette to differ from its nearest sibling on at least two axes to justify a separate `GarmentType`.

### Handling legacy v11 backups during consolidation

- **Reject backups containing removed `garmentType` values** — breaks existing users' local storage and Drive backups.
- **Rewrite legacy titles and notes to the consolidated template text** — silently destroys user context about whether their actual garment is a henley, quarter-zip, or Oxford cloth button-down.
- **Non-destructive single-pass `v11 -> v12` migration** that remaps only `garmentType` while preserving user-visible `title`, `notes`, `colorName`, `colorHex`, `finish`, and timestamps.

## Decision Outcome

Chosen option: **adopt the Two-Way Substitution Taxonomy Rule**, consolidate `henley`, `quarter-zip`, and `ocbd` into `long-sleeve-tee`, `sweater`, and `button-down` (59 → 56 `GarmentType` values), bump `SCHEMA_VERSION` from `11` to `12`, and add the non-destructive `migrateV11ToV12` step.

1. **Four structural axes (litmus test: fail at least 2 axes to stay separate):**
   - **Dress-tier reach** (`src/data/garmentPurpose.ts`): distinct sets of `DressTier` occasions.
   - **Layering / outfit zone** (`GARMENT_ZONE_BY_TYPE` in `src/data/silhouetteCoachingTables.ts`): distinct vertical stacking or co-wear mechanics.
   - **Seasonality / laundry economics** (`WEARS_PER_WASH` and rotation shares in `src/data/scheduleSizingTables.ts`): meaningfully different wear cadence or seasonal demand.
   - **Retail color gamut / material domain** (`src/data/garmentShoppability.ts`): distinct `materialDomain`, retail tier availability, or gamut-reduction behavior.

2. **Three Issue #201 consolidations (each differs on fewer than 2 axes):**
   - `henley` → `long-sleeve-tee`: identical `["lounge", "everyday"]` dress tiers, `base-top` zone, `WEARS_PER_WASH.baseTop` (`1.0`), and `knit-jersey` material domain. Removes the menswear-only `cold-casual-tops` pool and `hasUtilityFloor` reversal branch; `long-sleeve-tee` template notes across all three tracks explicitly list henley placket as a neckline preference.
   - `quarter-zip` → `sweater`: identical `["everyday", "smart-casual", "business-casual"]` dress tiers, `knit-mid` zone, `WEARS_PER_WASH.sweater` (`5.0`), and `knitwear` material domain. Unifies `GARMENT_POOLS_BY_TRACK.menswear` `knitwear` to `["sweater", "cardigan"]` (matching `womenswear` and `gender-neutral`) and removes the `b >= 1` ordering branch; `sweater` template notes across all three tracks explicitly list V-neck and quarter-zip as preference variants.
   - `ocbd` → `button-down`: identical `base-top` zone and `shirting` material domain, with track-split differences handled directly via `TRACK_GARMENT_DRESS_TIERS.menswear["button-down"]` (`["smart-casual", "business-casual"]`) and a `kind: "track-split"` retail profile in `src/data/garmentShoppability.ts` (menswear inherits the former `ocbd` profile including `allowContrastCaution: true` and `soft-whites -> white` reduction; `gender-neutral` pins `BUTTON_DOWN_WOMENSWEAR_PROFILE` explicitly so it does not union-inherit menswear's reduction rules). `WEARS_PER_WASH.ocbd` is renamed `buttonDownCasual` (`1.2`) and `button-down` joins `ALL_WARDROBE_TRACKS`.

3. **Explicitly kept separate silhouettes:**
   - `cardigan` (vs. `sweater`): kept separate because an open-front button layer has distinct wear/layering utility over collared shirts, slip dresses, and tees (indoor outerwear that works open or buttoned, Year-Round on womenswear vs. Cold on menswear/gender-neutral) and distinct pocket/placket silhouette mechanics.
   - `dress-shirt` (vs. `button-down`): kept separate because it differs on dress-tier reach (`["formal"]` only vs. `["smart-casual", "business-casual"]` / `["smart-casual", "business-casual", "formal"]`), laundry/wear cadence (`WEARS_PER_WASH.dressShirt` `1.0` vs. casual Oxford `buttonDownCasual` `1.2`), and retail color gamut/material domain (`shirting-formal` with strict formal exclusions vs. `shirting`).

4. **Non-destructive `v11 -> v12` migration (`src/lib/migrations.ts`):**
   - `migrateV11ToV12` maps `garmentType` in a single pass using `Object.hasOwn` prototype guards (`henley` → `long-sleeve-tee`, `quarter-zip` → `sweater`, `ocbd` → `button-down`) and stamps `schemaVersion: 12` without mutating inputs.
   - Preserves `id`, `title`, `category`, `colorName`, `colorHex`, `season`, `status`, `notes`, `finish`, `colorEdited`, `updatedAt`, and all other fields.
   - Old `henley`, `quarter-zip`, and `ocbd` template notes are deliberately excluded from `HISTORICAL_SEEDED_NOTES_BY_TYPE` in `src/lib/shoppingGuide.ts` so migrated items keep their descriptive copy visible in Edit mode, while the 6 pre-#201 unmodified `long-sleeve-tee` and `sweater` notes are added so unchanged seeded items remain recognized as legacy defaults.

5. **Out-of-scope follow-up candidates (untouched in #201):**
   - Carry consolidation across `bag` / `tote` / `crossbody` / `sling`
   - `hoodie` / `sweatshirt`
   - `dress-shoes` / `oxfords`

### Consequences

- Good, because `GARMENT_TYPES` shrinks from 59 to 56 with zero orphaned map keys, SVG geometries, or pool-ordering special cases (`hasUtilityFloor`, `b >= 1`, `cold-casual-tops`).
- Good, because `button-down` spans `ALL_WARDROBE_TRACKS` and `knitwear` is unified as `["sweater", "cardigan"]` across all three tracks, simplifying cross-track seeding and coaching.
- Good, because track-split shoppability and `TRACK_GARMENT_DRESS_TIERS` preserve menswear's exact Oxford-weave `button-down` behavior and `dress-shirt` formal boundary without leaking `allowContrastCaution` into `gender-neutral`.
- Good, because `migrateV11ToV12` upgrades legacy v11 archives losslessly while keeping user-facing Henley, Quarter-Zip, and OCBD titles and notes intact.
- Bad (accepted trade-off), because users browsing the garment picker select `Long-Sleeve Tee`, `Sweater`, or `Button-Down Shirt` rather than dedicated `Henley`, `Quarter-Zip`, or `OCBD Shirt` icons; preference variants live in template guidance notes and custom titles/notes instead.
- Bad (accepted trade-off), because `gender-neutral` requires an explicit `"gender-neutral": BUTTON_DOWN_WOMENSWEAR_PROFILE` override in `src/data/garmentShoppability.ts` to avoid union-inheriting menswear's gamut-reduction settings.
