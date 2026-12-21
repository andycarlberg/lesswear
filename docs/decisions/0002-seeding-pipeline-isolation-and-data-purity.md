# Isolated Seeding Pipeline Modules and Data-Only TypeScript Reference Tables

- Status: accepted
- Date: 2026-12-16

## Context and Problem Statement

Lesswear's wardrobe seeding logic evolved across ~6,000 lines spanning `src/data/` and `src/lib/` with inverted dependencies and mixed responsibilities:

- `src/data/starterCapsule.ts` and `src/data/garmentCoaching.ts` live under `src/data/` yet import upward from `src/lib/` to orchestrate capsule assembly, routine sync (`buildStarterCapsule`, `planRoutineSync`), silhouette selection (`selectCoachSilhouettes`), and co-wear rules.
- `src/lib/styleCoach.ts`, `src/lib/scheduleSizing.ts`, and `src/lib/paletteRecommender.ts` live under `src/lib/` yet embed static reference tables (`WEARS_PER_WASH`, `ROTATION_SHARES`, swatch-name lookup sets, and questionnaire option copy).
- Downstream consumers (`seedDrift`, `paletteCohesion`, `itemDefaults`, `planRoutineSync`) re-enter the seeding pipeline mid-stream, making the boundaries between stages difficult to trace or audit.

As the project transitions from rapid prototyping to long-term maintenance, we need a clean, zero-behavior-change architectural boundary for seeding and reference data that can be reached incrementally across staged refactors.

## Considered Options

### Pipeline structure

- Single monolithic seeding file or stateful `WardrobeSeeder` class
- Isolated seeding module directory (`src/seeding/` or `src/lib/seeding/`) with pure, stateless per-stage functions and a thin public façade

### Reference data format

- JSON files with runtime/test schema validation
- YAML or TOML files loaded via a Vite build plugin + schema validation
- Strictly data-only TypeScript modules (`as const satisfies ...`) enforced by static invariants

## Decision Outcome

Chosen options: **isolated stateless stage modules** for the seeding pipeline and **strictly data-only TypeScript (`as const satisfies ...`)** for built-in reference tables.

Every stage in the seeding pipeline is pure and deterministic with no instance lifecycle, so wrapping it in a class adds ceremony without benefit and complicates mid-stream reuse (`planRoutineSync`, `planSeedDrift`, `planCuratedNeedColors`, `recommendNextColorForGarment`). Keeping each stage as a focused module behind a clear façade preserves readability and isolated testability.

For reference data, Lesswear's tables are relational (`PaletteDefinition` → `SwatchId`, templates → `GarmentType` & `Season`, material affinities → `MaterialFinish`). Data-only TypeScript preserves compile-time foreign-key checking via `tsc` (`strict`, `exactOptionalPropertyTypes`, `noUncheckedIndexedAccess`), keeps inline domain rationale comments (such as ACI/Whirlpool wash-rate citations and shoppability rulings), and requires zero additional build plugins or duplicate schema layers. If user-editable runtime config is added later, it belongs at a runtime validation boundary (like `validateAppState` in `src/lib/storage.ts`) that layers overrides on top of these serializable built-in defaults.

This decision establishes three architectural invariants, enforced progressively via a ratcheting test in `tests/invariants.repo.test.ts`:

1. **One-way dependency direction (`src/types/` ← `src/data/` ← seeding/logic ← UI):**
   - Purified `src/data/` modules may import types (from `src/types/` or sibling `src/data/` modules) and pure `const` reference data from sibling purified `src/data/` modules, and must never import from legacy impure `src/data/` modules, `src/lib/`, `src/hooks/`, or `src/components/`.
2. **Data purity in `src/data/`:**
   - Purified `src/data/` modules export only plain, serializable `const` reference data (no orchestration functions, scoring algorithms, or stateful helpers). Lookup/resolution logic lives in the seeding/logic layer.
3. **Explicit stage boundaries with preserved mid-stream entry points:**
   - Seeding is organized by algorithmic stage (Stage 0 questionnaire/recommender, Stage 1 schedule demand, Stage 2 silhouette & color coaching, Stage 3 capsule assembly & sync) while continuing to expose the mid-stream functions needed by `seedDrift`, `paletteCohesion`, `itemDefaults`, and `planRoutineSync`.

### Consequences

- Good, because `tsc` catches broken `GarmentType`, `SwatchId`, `Season`, and `MaterialFinish` references immediately at edit/typecheck time without maintaining parallel JSON Schemas.
- Good, because inline comments explaining textile-care sources and styling audit rulings stay co-located with the data values they justify.
- Good, because the ratcheting invariant in `tests/invariants.repo.test.ts` lets us migrate one stage at a time while preventing regressions in already-cleaned modules.
- Good, because keeping `src/data/` plain and serializable leaves the door open to exporting or overriding defaults with user-supplied JSON later.
- Bad (accepted trade-off), because TypeScript files are less approachable for non-developer contributors than YAML; if non-technical editing ever becomes a requirement, migrating already-pure data modules to YAML + schema validation will be mechanical.
- Bad (accepted trade-off), because some tuning constants tightly coupled to scoring formulas (such as `paletteRecommender` feature weights) remain in process code rather than `src/data/` to avoid making formulas harder to read.
