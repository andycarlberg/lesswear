# Track-Aware Primary Accents and Fashion-Grounded Palettes

- Status: accepted
- Date: 2026-12-31

## Context and Problem Statement

Lesswear's eight core palettes (`PaletteDefinition` in `src/data/palettes.ts`) were originally authored as track-agnostic Munsell color-harmony triples (`accents: [SwatchId, SwatchId, SwatchId]`), while retail garment availability (`src/data/garmentShoppability.ts`, per [ADR 0005](./0005-retail-shoppability-seam-and-gamut-reduction.md)) varies sharply by `WardrobeTrack` (`menswear`, `womenswear`, `gender-neutral`).

That gap surfaced deterministically when auditing `short-sleeve-shirt` retail stock. Solid teal camp-collar and short-sleeve button-up shirts are specialty/seasonal stock rather than mainstream core inventory, so `teal` belongs at `"niche"` on `short-sleeve-shirt` (with gamut reduction to `["forest-green", "navy"]`, matching `flannel`, `sweater`, and `cardigan`). Once `short-sleeve-shirt` demoted `teal` to `"niche"`, both `purple` (`Plum`) and `teal` (`Dusty Teal`, `Deep Teal`, `Teal`) had only a single non-niche focal-eligible menswear silhouette (`polo`, whose lead ordinal is consumed in Pass 3 utility allocation). In `light-cool` (`["burgundy", "dusty-teal", "plum"]`) and `deep-cool` (`["burgundy", "plum", "deep-teal"]`) `rich` menswear capsules under `DEFAULT_STARTER_ROUTINE` and `wfhCasual`, `Plum` and `Teal` were forced to compete for the single trailing Cold `long-sleeve-tee` accent-exempt fallback slot. Compounding the collision, Pass 4A's `unusedAccentsOnly = unusedActiveAccentCount >= remainingBudget` gate in `src/lib/seeding/styleCoach.ts` counted all unplaced active accents regardless of whether any remaining Pass 4A focal slot could legally host them—starving remaining focal budget whenever two unplaced accents had zero valid focal placements left.

## Considered Options

### Primary accent representation across wardrobe tracks

- **Keep a single track-agnostic `accents` 3-tuple and inflate menswear retail tiers** — violates [ADR 0005](./0005-retail-shoppability-seam-and-gamut-reduction.md)'s empirical retail-audit rule by disguising editorial palette rescue as mainstream retail stock.
- **Make `gender-neutral` a set union of `menswear` and `womenswear` primary accents** — breaks the 3-swatch invariant (`minimal: 1`, `balanced: 2`, `rich: 3`), alters `maxPerAccent = ceil(rawBudget / activeAccents.length)` across tracks, and dilutes palette focus on `gender-neutral`.
- **Keep `PaletteDefinition.accents` as the 3-swatch unisex base (`gender-neutral` resolves directly to `accents`), add sparse `accentOverridesByTrack` for track-specific 3-swatch primary triples, and retain secondary/demoted hues in track-agnostic `compatibleAccents`.**

### Pass 4A `unusedAccentsOnly` budget gating

- **Relax `slotScoring.ts`'s `long-sleeve-tee` trailing-ordinal exemption to admit multiple base-tee accent slots** — leaks primary accents onto utility base layers instead of focal knitwear and shirting.
- **Keep naive `unusedActiveAccentCount >= remainingBudget`** — allows an unplaceable active accent on a constrained routine (e.g., `mostly-warm` or locked-item closets) to block already-used feasible accents from filling `remainingBudget` up to `maxPerAccent`.
- **Count only unplaced active accents that have at least one feasible, non-forbidden unreduced placement among the remaining unassigned Pass 4A slots (`feasibleUnusedActiveAccentCount >= remainingBudget`).**

## Decision Outcome

Chosen option: **sparse 3-swatch `accentOverridesByTrack` over the 3-swatch unisex `accents` base, track-threaded `resolvePalette`, track-agnostic `compatibleAccents` retention, feasibility-aware Pass 4A `unusedAccentsOnly`, and a `>= 2` focal-garment CI retail-breadth invariant.**

1. **Retail-grounded `short-sleeve-shirt` `teal` demotion:**
   - `SHOPPABILITY_PROFILES_BY_GARMENT_TYPE["short-sleeve-shirt"]` keeps `kind: "shared"` and `defaultTier: "common"`, classifies `teal` as `"niche"` in both `rules` and `SHORT_SLEEVE_SHIRT_ACCENT_HUE_FIT`, and reduces `teal` via `gamutReduction.familyOverrides.teal = ["forest-green", "navy"]`.

2. **Sparse `accentOverridesByTrack` and 3-swatch `gender-neutral` base (`src/data/palettes.ts`, `src/lib/seeding/palettes.ts`):**
   - `PaletteDefinition.accents` remains the canonical 3-swatch unisex base; `gender-neutral` resolves directly to `definition.accents` (never a union of menswear and womenswear accents) so `minimal` (`1`), `balanced` (`2`), and `rich` (`3`) accent counts and `maxPerAccent` budgets remain identical across all tracks. `garmentShoppability.ts` keeps [ADR 0005](./0005-retail-shoppability-seam-and-gamut-reduction.md)'s permissive-union `gender-neutral` garment availability (`maxRetailTier(menswear, womenswear)`), where every base accent enjoys `5/5` focal silhouette breadth.
   - `PaletteDefinition.accentOverridesByTrack?: Partial<Record<WardrobeTrack, readonly [SwatchId, SwatchId, SwatchId]>>` supplies track-specific 3-swatch primary accents only where base accents lack focal retail breadth (`menswear` on `mid-cool`, `light-cool`, `deep-cool`, `light-warm`, `mid-warm`, and `deep-warm`; `womenswear`, `crisp-cool`, and `crisp-warm` require no overrides). Every swatch comes strictly from `SWATCH_CATALOG`, respects palette chroma constraints (`muted` palettes never admit `clear` swatches), and has zero overlap with `anchors`, `topsAndLayers`, `compressedAnchors`, or `compressedTops`.
   - `compatibleAccents` remains the broader, track-agnostic secondary pool containing both base hues (`plum`, `dusty-teal`, `deep-teal`, `teal`, `emerald`, `royal-blue`) and promoted track accents, so user-owned items, off-palette checks (`findOffPaletteItems`), and shopping guides remain non-destructive across tracks.
   - `resolvePalette(id, colorAppetite, tuning, styleTrack)` resolves `primaryAccentIds = definition.accentOverridesByTrack?.[styleTrack] ?? definition.accents` in both the default `muted`/`balanced` fast path and the mood-tuned `getAccentCandidateIds` path, and `styleTrack` is threaded through capsule assembly, routine sync, seed drift, active palette context, palette recommender/preview cards, and Markdown shopping briefs. Zero `SCHEMA_VERSION` bump is required.

3. **Feasibility-aware Pass 4A `unusedAccentsOnly` (`src/lib/seeding/styleCoach.ts`):**
   - Pass 4A counts an unplaced active accent toward `unusedAccentsOnly` only when at least one remaining unassigned Pass 4A slot admits an unreduced candidate for that accent under `isSwatchFeasibleForSlot` (`shopTier`, `hasColdFocalLayers`, deep-on-warm, and sibling/pool guards) and `evaluateGarmentColorFit(...) !== "forbidden"`, leaving `slotScoring.ts`'s `long-sleeve-tee` trailing-ordinal guard intact.
   - Pass 4A also carries a symmetric **Cold-season pastel-accent guard** mirroring the existing Warm-season deep-accent guard: a light pastel accent (OKLab `L >= COLD_SEASON_PASTEL_ACCENT_MIN_LIGHTNESS`, e.g. `Powder Pink`) never spends the accent budget on a `Cold` slot while the resolved palette offers a deeper accent (`ledger.hasNonPastelAccent`), because pastels read as warm-season fabric and cold-weather menswear knits rarely stock them. When `vibrancy === "pastel"` makes every active accent pastel, `hasNonPastelAccent` is false and pastels still place (only the soft `"cold-season-pastel"` score penalty applies), preserving pastel mood tuning.

4. **Structural CI retail-breadth invariant (`tests/invariants.seeding.test.ts`):**
   - Across every `(paletteId, colorAppetite, styleTrack)` triple, every resolved primary accent must have **at least 2 focal-eligible garment types** on `styleTrack` whose `evaluateRetailAvailability(type, accentName, styleTrack)` is neither `"niche"` nor `"unavailable"`.

### Consequences

- Good, because menswear primary accents (`Burgundy`, `Slate Blue`, `Sage`, `Pine Green`, `Powder Pink`, `Dusty Blue`, `Terracotta`, `Rust`, `Mustard`, `Amber`) are all stocked across `2–5` focal menswear silhouettes at mainstream retailers while `womenswear` and `gender-neutral` keep full access to `Plum` and `Teal` focal knitwear, blouses, dresses, and scarves (`5–7` focal silhouettes).
- Good, because `gender-neutral` preserves a strict 3-swatch primary accent budget without restricting `gender-neutral` garment shoppability, and `compatibleAccents` keeps owned `Plum`/`Teal` pieces valid on every track.
- Good, because threading `styleTrack` through `resolvePalette` guarantees that onboarding previews, profile palette cards, recommender cards, seed-drift targets, and exported shopping briefs display the exact primary accents seeded into the user's closet.
- **Maintenance rules for future palette and shoppability edits:**
  1. Before demoting any hue family or swatch to `"niche"` or `"unavailable"` in `src/data/garmentShoppability.ts`, run `pnpm test tests/invariants.seeding.test.ts`; if a track's resolved primary accent drops below 2 non-niche/non-unavailable focal silhouettes, add or update a 3-swatch `accentOverridesByTrack[track]` entry in `src/data/palettes.ts` rather than inflating retail tiers.
  2. When promoting a `SwatchId` into `accentOverridesByTrack`, use only existing `SWATCH_CATALOG` ids registered in `ACCENT_HUE_FAMILY_BY_NAME`, ensure zero overlap with that palette's `anchors`/`topsAndLayers`/`compressedAnchors`/`compressedTops`, preserve `chroma !== "clear"` on `muted` palettes, and include both the promoted swatch and any demoted base accent in `compatibleAccents`.
  3. Never add `gender-neutral` to `accentOverridesByTrack` or widen `accents` beyond 3 swatches; `PaletteDefinition.accents` is always the 3-swatch `gender-neutral` base.
