# AGENTS.md — Lesswear

Repo-specific guide for coding agents working in Lesswear (offline-first capsule wardrobe roadmap PWA). See [`.workflow/brain.md`](.workflow/brain.md) for aesthetic and domain judgment notes; do not duplicate its prose here.

## Stack & Toolchain

- **Runtime & tooling:** `mise.toml` (`node` 26.15.0, `pnpm` 10.33.3).
- **App:** React 19, Vite 8, Tailwind CSS v4, Radix UI (`@radix-ui/react-dialog`, `@radix-ui/react-alert-dialog`), `lucide-react`, `vite-plugin-pwa` (Workbox `generateSW`, relative `./` paths).
- **Quality:** TypeScript (`strict`, `exactOptionalPropertyTypes`, `noUncheckedIndexedAccess`, `verbatimModuleSyntax`, `noUnusedLocals`, `noUnusedParameters`), Biome (`noExplicitAny`, `noConsole`, `useImportType`, `a11y` rules), Vitest + Testing Library (`jsdom`).

## Codebase Map

- `src/types/wardrobe.ts` — Core domain types, garment enums/categories, `SCHEMA_VERSION`, `AppState`.
- `src/lib/` — Pure logic:
  - `migrations.ts` — Sequential state migration pipeline (`MIGRATIONS`, `migrateAppState`, `runMigrationPipeline`).
  - `storage.ts` — `localStorage` persistence (`STORAGE_KEY = "lesswear:state"`), strict validation (`validateAppState`), JSON import/export.
  - `paletteRecommender.ts`, `scheduleSizing.ts`, `shoppingContext.ts`, `color.ts`, `utils.ts`.
- `src/data/` — Static color cores (`palettes.ts`), swatch catalog (`swatchCatalog.ts`), starter capsule & routine sync (`starterCapsule.ts`).
- `src/hooks/useWardrobeStore.ts` — `useReducer` store with `persistenceBlocked` safety on failed loads.
- `src/components/` — Views and UI: `WardrobeView.tsx`, `ItemDetailSheet.tsx`, `ReferenceView.tsx` (UI tab label: **Profile**), `OnboardingView.tsx`, `PaletteRecommender.tsx`, `RoutineSelector.tsx`, `GarmentIllustration.tsx`, `garments/` (34 SVGs), `GarmentContactSheet.tsx` (`?preview=garments`), `ui/`.
- `tests/` — `storage.test.ts`, `shoppingContext.test.ts`, `paletteRecommender.test.ts`, `starterCapsule.test.ts`, `invariants.*.test.ts`, and `fixtures/storage/`.

## Verification Commands

- `pnpm check` — Runs `pnpm typecheck` (`tsc --noEmit`), `pnpm lint` (`biome check .`), and `pnpm test` (`vitest run`).
- `pnpm build && pnpm test` — Rebuilds `dist/` and exercises production relative-path and Workbox Service Worker precache invariants in `tests/invariants.dist.test.ts`.

## Core Guardrails

Read [`.workflow/brain.md`](.workflow/brain.md) before modifying UI, palettes, SVGs, or persistence. Whenever a bug or convention is deterministically checkable, promote it into `biome.json` or the `tests/invariants.*.test.ts` suite rather than adding prose.

- **Hard anti-goals:** Offline-first by default: wardrobe data lives in localStorage and the app is fully usable offline. The only permitted network is user-opt-in BYO storage providers, confined to `src/lib/storageProviders/` and reachable only through the `src/hooks/useStorageSync.ts` seam (statically enforced in `tests/invariants.repo.test.ts`). Never add photo uploads/camera capture (`accept="image..."`, `getUserMedia`), `indexedDB`, outfit/weather pickers, or wear-count/laundry tracking.
- **UI & domain:** Never expose `#RRGGBB` hex codes in user-facing UI or Markdown exports. Keep interactive touch targets `min-h-11` (`44px+`). Keep palette switches non-destructive (Option A+) and capsule sizing flexible (never anchor copy to "30 pieces").
- **Storage & schema changes:** Keep `STORAGE_KEY = "lesswear:state"` versionless. Any `AppState` or `ReferenceProfile` schema change that affects backwards compatibility must bump `SCHEMA_VERSION`, add a pure sequential step in `src/lib/migrations.ts`, and add a frozen `v{N}-*.json` fixture under `tests/fixtures/storage/`. Keep `loadAppState()` read-only on migration and preserve `localStorage` (`persistenceBlocked`) on load/validation errors.
- **BYO storage:** The Google Drive provider reads a per-deployment OAuth client ID from gitignored `.env.local` (`VITE_GOOGLE_DRIVE_CLIENT_ID` — never in the repo). No Terms of Service is published — privacy policy only; revisit if accounts, payments, or a sync server ever ship.
- **Comment style:** Comments state non-obvious _why_, never narrate the diff. Anchor an unclear change to its issue with an `Issue #NNN:` prefix, but keep it to 1–3 lines — mechanism, history, and alternatives belong in `.workflow/brain.md` or the PR body, not stacked block comments. Code comments are not the reflect ledger; brain.md is.

## `.workflow/` Orchestration (Noodle-Inspired DAG)

The repo includes a lightweight DAG runner inspired by [Noodle](https://github.com/poteto/noodle):

- `.workflow/orders.json` — Gitignored local runtime state holding the active issue's declarative task DAG (`id`, `issue`, `wave`, `title`, `deps`, `model`, `status`, `owned_paths`, `acceptance`, `details`). Replaced per issue rather than committed.
- `.workflow/run.py` — Harness-agnostic orchestrator: `python3 .workflow/run.py --issue N` (or `--order ID`, `--wave N`, or `--dry-run` to preview the resolved DAG) from any harness or terminal. Executes the target slice, runs `pnpm check` + `coderabbit review --uncommitted --include-untracked --agent --gate major`, performs up to 2 bounded repairs, runs an additive-only `pro` Reflect pass (auto-reverting `biome.json` / the `tests/invariants.*.test.ts` suite if `pnpm check` breaks), and stops uncommitted for human diff review. Each order, repair, and Reflect pass runs in an isolated git worktree under `.workflow/.worktrees/`, and only changes within that call's owned paths are applied back to the project root (CodeRabbit gate degrades to `skipped` on missing CLI, quota exhaustion, or timeouts — included reviews are capped per rolling hour). Agent spawning is backend-pluggable: CLI/OpenCode runs headless `opencode run` sessions (`--auto --archived`; tier→model mapping in `.workflow/backends.json`, overridable by gitignored `.workflow/backends.local.json`), while Antigravity keeps its native one-shot path via the `.workflow/antigravity.py` binding (same Script tool shape: `ScriptPath: "<repo-root>/.workflow/antigravity.py"` with `Args: {"issue": N}`, `{"order": "ID"}`, or `{"wave": N}`; the binding needs the harness's top-level-await execution, so never run it with plain `python3`).
- `.workflow/brain.md` — Injected into every worker prompt for non-automatable domain/aesthetic judgment.

### When to Use `.workflow/` vs. Direct Edits

- **Use `.workflow/`** for multi-file issues or features where parallel execution, independent test authorship, or the `pnpm check` + CodeRabbit + Reflect loop earns its coordination cost.
- **Edit directly** for small 1–2 file fixes, docs updates, or config tweaks.

### Reflect & Self-Improvement Loop (Do Not Skip)

- **Always execute `.workflow/` orders through `.workflow/run.py`** (`python3 .workflow/run.py …`, or the `.workflow/antigravity.py` binding under Antigravity). Never hand-implement orders from `.workflow/orders.json` or stop after `pnpm check` passes—doing so bypasses the CodeRabbit review gate and skips the mandatory `pro` Reflect pass.
- **Three-phase lifecycle:** `.workflow/run.py` runs **Execute DAG → Quality & Bounded Repair** (`pnpm check` + `coderabbit review --uncommitted --include-untracked --agent --gate major`, up to 2 `flash` repair passes) **→ Additive Reflect** (`pro`).
- **What Reflect does:** Reviews the run's execution history and failure signals, promotes repeatable bug classes or missed conventions into deterministic checks in `biome.json` or the `tests/invariants.*.test.ts` suite (additive-only: never weakens or deletes existing rules or tests), and updates `.workflow/brain.md` only for genuinely non-automatable aesthetic/domain judgment.
- **Auto-revert safety net & post-run review:** `.workflow/run.py` re-runs `pnpm check` after Reflect. If a newly added rule breaks passing code, it auto-reverts `biome.json` and the `tests/invariants.*.test.ts` suite and appends a `## <run_label> Deferred Rule Proposal` section to `.workflow/brain.md`. Always review Reflect's summary and any deferred rule proposals before handing the diff to the human.
- **Direct edits (1–2 files):** When bypassing `.workflow/run.py` for a small change, still promote any repeatable bug class or convention that surfaces into `biome.json` or the `tests/invariants.*.test.ts` suite (or `.workflow/brain.md` if non-automatable) before finishing.

### Order Authoring Rules

- **Replace `.workflow/orders.json` per issue:** Write only the current issue's orders (never append across merged issues), and start root orders with `"deps": []` (no cross-issue `deps` chaining).
- Keep `owned_paths` **strictly disjoint** across any orders that can run in parallel.
- Write **self-contained** `details` with exact file paths, exported symbols, types, and error contracts—workflow agents do not see the parent conversation.
- Set `"model": "flash"` or `"model": "pro"` explicitly on every order; never use `"inherit"` under dual-model plan/execute sessions (see `.workflow/brain.md`).

Minimal `.workflow/orders.json` shape:

```json
{
  "orders": [
    {
      "id": "issue-42-tests",
      "issue": 42,
      "wave": 1,
      "title": "Add regression tests for ...",
      "deps": [],
      "model": "flash",
      "status": "pending",
      "owned_paths": ["tests/invariants.domain.test.ts"],
      "acceptance": "Tests fail before fix and pass after.",
      "details": "..."
    }
  ]
}
```

### Recommended DAG Shapes

Only fan out where disjoint file ownership produces real leverage:

1. **Parallel slices → integrator:** Fan out independent modules (e.g., separate garment SVG files or separate views) into a single integration/test order.
2. **2→1 TDD fan-in (high-correctness logic):** Fan out `flash` test/fixture authorship and `flash` invariant updates in parallel, then converge on a single `flash` implementer (ideal for storage, migrations, sizing, and palette math).
3. **Single order:** One `flash` order for tightly coupled changes that share a small contract while still benefiting from the automated Gate → Repair → `pro` Reflect pipeline.
