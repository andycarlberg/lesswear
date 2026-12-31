# Ephemeral Profile Preview Seam

- Status: accepted
- Date: 2026-12-31

## Context and Problem Statement

Profile changes (palette, color appetite, mood tuning, wardrobe track, routine) currently commit blind: a user editing `activePaletteId`, `paletteVibrancy`/`paletteHarmony`, `wardrobeTrack`, or `starterRoutine` sees guardrail copy and swatch chips but must apply the change — or run a destructive re-seed — to learn what their wardrobe would become. Issue #220 introduces a Profile preview answering both questions before commit: what a fresh capsule would look like, and what the change does to the current closet.

The planners that can answer this already exist and are already pure (`buildSeededCloset`, `findOffPaletteItems`/`planNeedRecolor`, `planSeedDrift`, `planRoutineSync`), but each takes a different slice of profile fields. Consumers already re-derive their own argument bundles (ReferenceView's sync plan, App's shared seed-drift memo per issue #160, the disclosures' isolated-render fallbacks); a preview built ad hoc inside a view would be a fifth divergent copy, and a preview that persisted drafts, auto-applied remediation, or disagreed with the commit path would be worse than no preview.

## Considered Options

### Preview planning layer

- **Compute previews ad hoc inside the view** — another copy of the argument-bundle problem; the preview silently diverges from the commit path on the next planner change.
- **A pure seam (`src/lib/profilePreview.ts`) that normalizes inputs (`PreviewSettings`, every field concrete) and delegates to the existing planners** — the preview is a projection of the same functions the actions run, so parity is by construction and testable.

### Seeding parity

- **Raw `buildStarterCapsule`** (issue #220's original wording) — the clothing capsule only, which omits the minted sock groups.
- **`buildSeededCloset`** — the wardrobeReducer `SEED_CAPSULE` case seeds via `buildSeededCloset`, which appends routine-driven sock groups (issue #109); a preview that omitted them would not equal what a commit produces.

### Commit contract

- **Auto-apply the preview's remediation plans on Apply** — one button silently recoloring, syncing, and drift-remediating items behind the user's back; violates the explicit-acknowledgment remediation contract (issue #20's Need-only bulk recolor dialog, issue #114's drift bulk dialog, issue #21's sync disclosure).
- **Apply commits profile fields only via `UPDATE_PROFILE`** — item-level recolor/sync/drift remediation stays behind the existing explicit Profile actions and their acknowledgment gates; the preview merely counts and links to them.

### Tab navigation

- **Add `@radix-ui/react-tabs`** — a new dependency for exactly two tabs.
- **Hand-rolled 2-tab tablist** (ARIA `role="tablist"`/`tab`/`tabpanel`, `aria-selected`, arrow-key activation) — two tabs are small enough to hand-roll deliberately, matching the app's existing hand-rolled disclosure/dialog patterns.

### Preview state

- **A persistent sandbox wardrobe** — a shadow closet the user edits before committing, persisted separately; schema, storage-key, and migration surface for a v1 nicety.
- **Ephemeral, computed-on-demand plans with no persistence** — zero `localStorage`/`sessionStorage`/Drive writes until the explicit commit; nothing to clean up, sync, or migrate.

## Decision Outcome

Chosen options: **pure seam + `buildSeededCloset` parity + `UPDATE_PROFILE`-only commits + hand-rolled 2-tab tablist + no persistent sandbox.** The shell is a product-listing-page layout: the capsule renders through the main `WardrobeView` in a read-only mode (canonical category sections, Basics/sock grouping, priority ordering; every mutating affordance omitted) as the main pane, with the profile controls in a collapsible filter panel (left sidebar at `lg:`+).

`src/lib/profilePreview.ts` exports:

- `PreviewSettings` — `paletteId`, `colorAppetite`, `vibrancy`, `harmony`, `track`, `routine`, all concrete; callers normalize defaults before constructing, so the seam never re-derives fallbacks.
- `buildCapsulePreview(settings)` → `{ palette, closet, colorRanks, summary, sockSummary }` — `closet` via `buildSeededCloset(paletteId, routine, colorAppetite, tuning, track)` (commit parity, sock groups included); `colorRanks` via `getCuratedColorRanks(paletteId, routine, colorAppetite, tuning, track)` — the same per-type ranks the main wardrobe grid computes, so the read-only preview sorts 1:1 with it; `summary` via `summarizeStarterCapsule` (clothing pieces only — sock pairs never inflate piece totals, issue #109); `sockSummary` via `isSockGarmentType` + `summarizeSockPairs` over the seeded sock items, where `pairCount` is the seeded target budget (fresh groups own zero pairs).
- `buildClosetImpact(settings, items)` → `{ palette, offPaletteItems, needRecolorPlan, seedDriftPlan, routineSyncPlan, preserved }` — one `resolvePalette` shared by the plan's `palette` field and both cohesion planners, then `findOffPaletteItems`, `planNeedRecolor`, `planSeedDrift`, and `planRoutineSync` with the same argument bundles their Profile actions use. `preserved` tallies the INPUT items (status `Owned` / status `Upgrade` / `colorEdited === true`); kept pieces are excluded from the color-review lists (off-palette, Need recolor, drift) through the issue #112 planner exclusions, but this guarantee is scoped to color-review actions only — `routineSyncPlan` may still trim a seeded `Need` item regardless of `colorEdited` (for example when a climate change retires its slot), and the seam counts that plan without re-filtering it. The impact panel's "Staying as-is" copy states this scope explicitly.

Purity contract: no React, no browser IO (`window`/`document`/`localStorage`/`sessionStorage`/`navigator` — same discipline as the wardrobeReducer purity sweep), imports confined to the planners, `@/lib/wardrobeOrder` (curated color ranks), `@/types/wardrobe`, and `@/lib/color`; inputs are never mutated; output is deterministic across repeated calls.

Ephemeral contract: computing a preview writes nothing anywhere (local, session, or Drive). "Apply" is the only writing step, and it dispatches `UPDATE_PROFILE` with exactly the draft fields that differ from the settings snapshot taken when the dialog opened — never an empty payload, and never an unchanged draft field re-committed over a concurrent import or background Drive pull that changed the live profile while the preview stayed open.

### Consequences

- Good, because preview equals commit by construction: the same planners with the same argument bundles, pinned by the parity sweeps in `tests/profilePreview.test.ts` over a 2-palette × 2-appetite grid, with kept/Owned/Upgrade protections (issues #109/#112/#20) inherited from the planners rather than re-implemented.
- Good, because zero schema or storage surface changes: no `SCHEMA_VERSION` bump, no migration, no fixtures.
- Good, because the protected-content seams stay single-homed: a future surface cannot "preview" recoloring a piece that the actions would never touch without breaking the seam's pins.
- Cost: `buildCapsulePreview` resolves the palette twice (once for the plan's `palette` field, once inside `buildSeededCloset`'s scalar signature) — deterministic and cheap relative to the allocation work it frames.
- Cost: a hand-rolled tablist carries its own keyboard/ARIA responsibility; two tabs keep it small, but a third tab or composite widgets warrant a conscious revisit of `@radix-ui/react-tabs`, never a drive-by adoption.
- **v1 non-goal: a persistent sandbox wardrobe.** The seam's `items` parameter is where a shadow closet would plug in; introducing one requires its own ADR (schema, storage, sync blast radius).
- **Maintenance rule:** any new profile field that affects planning must thread through `PreviewSettings` and both builders in the same diff — otherwise the preview silently diverges from the commit path, and the parity tests only catch what they can serialize.
