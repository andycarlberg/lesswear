# Lesswear — Engineering & Aesthetic Brain

Keep this file strictly for non-automatable judgment calls. Whenever a wave surfaces a repeatable bug, promote it into `biome.json`, `tsconfig.json`, or `tests/invariants.test.ts` first; prose is the last resort.

## Visual & Editorial Restraint
- Inspired by Dieter Rams, Kinfolk, and 2015-era Cladwell Roadmaps: warm off-white paper canvas (`#F7F6F3`), crisp ink (`#1F2428`), subtle hairlines (`#E2DFD7`), generous whitespace, and 44px+ mobile tap targets.
- Wardrobe cards use an `<article>` with two sibling `<button>`s: the main illustration + title button opens details, and a full-width `min-h-11` (`44px+`) bottom status cycle footer (`Need` on recessed dashed card framing, `Owned` with check icon, `Upgrade`) cycles `Need` → `Owned` → `Upgrade` → `Need` — no notes, tags, or hex codes on grid cards.

## SVG Craft & Contrast
- All 53 garment silhouettes share `viewBox="0 0 120 120"` and stay inside the `12..108` frame with a uniform `1.85px` solid `#1F2428` outline across all statuses (no dashed/dotted strokes on filled garment contours).
- All statuses (`Owned`, `Upgrade`, and `Need`) render full target color (`fillOpacity: 1`) with luminance-aware interior detail strokes (`rgba(255,255,255,0.45)` on dark fabrics, `rgba(31,36,40,0.42)` on light/mid fabrics). Status distinction lives outside `<svg>` via dashed recessed card framing and clean solid-hairline `Need` / `Upgrade` pills.

## Domain & UX Guardrails
- **Flexible capsule size:** Never anchor copy or UI around "30 pieces" — the starter capsule is a starting template users customize to their schedule and needs, and every seeded item starts at `Need`.
- **Destructive remote restore needs explicit acknowledgment:** Loading the remote copy over local state (StorageSyncSection "open") is gated behind an explicit acknowledgment, mirroring the Re-seed dialog's backup-ack pattern — any future sync action that can silently replace local data must keep this gating rather than adding an undo path.
- **Option A+ palette model:** `WardrobeItem` stores literal `colorName` and `colorHex`. Switching `activePaletteId` in Reference updates guardrails and the swatch picker without silently mutating existing items; offer an explicit confirmed re-seed action instead.
- **Opinionated 80/20 style coach:** Seed capsules to coach users toward strong, hand-curated wardrobes (the 80/20 of what works well, not lowest-common-denominator habits), while leaving niche extras as manual adds. Starter capsules and color slot progressions should feel hand-curated rather than mechanically cycling generic slots—when a generic slot (`accentPrimary`, etc.) produces an awkward real-world default (e.g., teal or terracotta as a sole formal tie), add a dedicated semantic slot (like `formalAccent`) or restrained ordering so every routine level (`rarely` → `2 weeks`) feels intentional.
- **Anti-goals:** Offline-first by default: wardrobe data lives in localStorage and the app is fully usable offline. The only permitted network is user-opt-in BYO storage providers, confined to `src/lib/storageProviders/` and reachable only through the `src/hooks/useStorageSync.ts` seam (statically enforced in `tests/invariants.test.ts`). Never add photo uploads/camera capture, IndexedDB, outfit/weather pickers, or wear-count/laundry tracking.

## Wave 2 Notes
- Use explicit `"flash"` / `"pro"` tiers inside `.workflow/run.py` (never `"inherit"` under dual-model plan/execute sessions, where child agents inherit the `[plan review due]` hook).
- Format untrusted JSON values safely in validators without `String()` on arbitrary objects (handles `{ toString: null }`) and reject duplicate item IDs.

## Wave 3 Notes (Color System & Copy)
- **Store-recognizable color system:** Keep palette swatches distinct and store-recognizable (avoid near-duplicate grays or redundant dark blues), render them as large paint-chip tiles so colors are easy to match in-store at a glance, and never expose hex codes in the UI or shopping list export.
- **Plain portability framing:** Keep export/backup wording grounded (`Export & Portability`, `Copy Shopping List`) rather than framing it around AI.
- **Offline Palette Guide & Option A Cores:** The palette library comprises 8 symmetric biological color cores (4 Cool × 4 Warm) resolved by `resolvePalette(paletteId, colorAppetite)` (`1` / `2` / `3` active accents), matched via the 6-question Munsell/PCA intake (`src/lib/paletteRecommender.ts`, `src/components/PaletteRecommender.tsx`) while keeping Climate strictly in `RoutineSelector`. Constrained per-swatch accent customization from `compatibleAccents` remains a separate follow-up.

## Issue #27 Notes (Accessibility & Workflow)
- **Audit conditional UI branches in a11y flows:** DOM and browser accessibility checks (`tests/a11y.test.ts`, `scripts/a11y-browser-check.mjs`) must set up state so protected/conditional controls render before `axe-core` and touch-target assertions run (e.g., marking an item `Owned` before opening the Profile Re-seed dialog so its acknowledgment checkbox is audited).
- **CodeRabbit lockfile triage:** `coderabbit review --uncommitted` may ignore local `pnpm-lock.yaml` diffs and raise a false-positive `major` question when `package.json` changes; verify lockfile sync deterministically via `pnpm install --frozen-lockfile`.

## Issue #99 Notes (Parametric Palette Tuning)
- **Layperson tuning copy & progressive disclosure:** Phrase mood dials in everyday wardrobe language (`How much color`, `Color boldness`: `Light & airy` / `Soft & muted` / `Deep & rich` / `Bright pop`, `How colors mix`: `Same color family` / `Easy mix` / `Playful contrast`) instead of color-theory jargon, and keep `Fine-tune color boldness & mix (optional)` collapsed by default in onboarding recommend mode so the 6-question intake stays calm and scannable.
- **Restrained statement accents:** Keep `Bright pop` grounded by compressed neutrals (`1–2` vivid accents total, excluded from bottoms, capped at `<= 1` base top, and restricted to casual/sport/shell archetypes in `VIVID_ELIGIBLE_GARMENT_TYPES` so bright pieces never land on heritage tailored/flannel slots).

## Issue #8 Notes (Formalwear Tier)
- **Opt-in formalwear default:** Keep `formal: "never"` in `DEFAULT_STARTER_ROUTINE` so casual starter capsules stay uncluttered until users opt into formal occasions, and keep formalwear excluded from `Bright pop` vivid statement accents (`VIVID_ELIGIBLE_GARMENT_TYPES`).
- **Tailored silhouette distinction:** Keep formal silhouettes distinct from adjacent smart/business-casual pieces at small card sizes (closed-lacing cap-toe `oxfords` vs derby `dress-shoes`, spread-collar pocketless `dress-shirt` vs `ocbd`, and unified 2-piece `suit` vs `blazer`).

## Issue #101 Notes (Wardrobe Tracks & 52 Silhouettes)
- **Track curation & manual flexibility:** `menswear`, `womenswear`, and `gender-neutral` define curated starter tracks (`DEFAULT_WARDROBE_TRACK = "menswear"` for legacy backups; `gender-neutral` stays a deliberate pants-and-tailoring capsule without skirts, dresses, or heels), while `ItemDetailSheet` leaves all 52 silhouettes across all 6 categories manually addable.
- **Tolerant migration for prior ignored fields:** Because older validators ignored unknown profile fields, future schema migrations that add validated optional fields must normalize `null` and unknown legacy values (not just `undefined`) before stamping the new `schemaVersion`, while keeping `SCHEMA_VERSION` validation strict.

## Issue #12 Notes (Item Search)
- **Restrained shopping link boundary:** Online item search stays a passive user-initiated `target="_blank"` link inside `ItemDetailSheet` edit mode only for `Need` and `Upgrade` items (never on `Owned` items, add mode, or `WardrobeView` grid cards), defaults to `DuckDuckGo` (`duckduckgo` / `google` / `amazon` only, no affiliate params or in-app search requests), and omits `#RRGGBB` hex tokens from queries.

## Issue #41 Notes (Bag Seeding & Carry Silhouettes)
- **Manual-only carry restraint:** Keep menswear `bag` (`"Messenger Bag"`) manual-add only (`bag: 0` in starter sizing) rather than cluttering clothing capsules, and never seed bags from `lounge`-only routines (`tote` reserved for `smart-casual` `1-2-days`+ or `business-casual` needs, `sling` for `gender-neutral` `everyday` only, `crossbody` `womenswear`-only, and `clutch` `womenswear` `formal`-only).
- **Carry silhouette distinction:** Keep the four carry silhouettes distinct at card size—horizontal flap `bag` with twin buckle straps, vertical open-top `tote`, compact structured purse `crossbody` with thin arch strap, and compact horizontal zip `sling` pouch with wide side-mounted webbing straps and quick-release buckle.

## Issue #15 Notes (Smart Item Defaults)
- **Soft suggestions without hidden locks:** Smart defaults in `ItemDetailSheet` should coach users toward natural seasons and cohesive palette rotation without ever hiding silhouettes or locking swatches, and without cluttering Edit mode.

## Issue #20 Notes (Off-Palette Disclosure)
- **Calm, Profile-only off-palette review:** Off-palette items surface solely as a collapsed-by-default neutral disclosure (`Review` -> `ItemDetailSheet`) inside Profile's Active Color Palette section and omit completely when empty—never add warning icons, red/amber nags, wardrobe health scores, silent/unconfirmed auto-recolor actions, or off-palette badges onto `WardrobeView` grid cards.
- **Hex-authoritative cohesion:** Match palette membership by normalized `colorHex` rather than `colorName` (`src/lib/paletteCohesion.ts`) so same-name swatches across temperatures (e.g., cool vs. warm `Olive`) and custom user labels stay distinct while keeping `#RRGGBB` strings hidden from UI.
- **Explicit Need-only remediation & edit-mode triage:** Bulk palette re-coloring (`planNeedRecolor` / `RECOLOR_ITEMS`) requires an explicit `AlertDialog` swatch-mapping preview inside Profile's expanded off-palette disclosure and strictly leaves `Owned` and `Upgrade` items untouched; `ItemDetailSheet` edit mode shows at most a single neutral OKLab closest-swatch hint (`findClosestPaletteSwatch`), and `Save & next` triage only appears when launched from Profile's off-palette list (never from `WardrobeView` or Add Item).

## Issue #48 Notes (Hard Reset & Async Race Boundaries)
- **Quiet local-only Start over:** Keep "Start over" / "Reset all data" visually calm at the bottom of Profile (omitted when `onResetAllData` is absent), require an explicit acknowledgment checkbox on every reset regardless of item count/status (alongside an inline backup download and clear list of wiped local categories), and never delete remote Drive backups.
- **Guard destructive resets against in-flight async work:** Any new async state or metadata reader/writer must either invalidate pending completions on reset/re-seed/unmount (epoch/mount guard) or block destructive resets while active so late promise resolutions cannot resurrect cleared data or sync links.

## Issue #52 Notes (First-Visit Orientation & Public Positioning)
- **Understated first-visit framing:** Keep onboarding Step 1 free of marketing hero clutter, feature grids, or modal tours—pair a single-line plain trust summary and a compact, non-interactive 3-card `What you're building` preview (`Owned`, `Need`, `Upgrade` synced to the selected track and palette) with a quiet top-level `About · Privacy · GitHub` footer outside `<main>`, and route deeper explanation to `public/about.html`.
- **Self-contained, non-precached public pages:** Keep `public/about.html` and `public/og-image.png` aligned with the warm-paper editorial palette (`#F7F6F3` / `#1F2428` / `#E2DFD7`) and plain layperson wardrobe copy, without leaking `legal/privacy.html` (official-instance-only via `build:site`) into `public/` or adding non-app assets to the offline SW precache.

## Issue #55 Notes (Garment Wear Purpose)
- **Derived read-only dress-tier guidance:** Compute `Wear for:` solely at display time from `(garmentType, wardrobeTrack)` inside `ItemDetailSheet`'s preview card—never persist per-item dress tiers in `SCHEMA_VERSION`, add an editable tier control, or surface `Wear for:` badges on `WardrobeView` grid cards, onboarding previews, or Markdown shopping exports.

## Issue #58 Notes (Palette Core Slots & Avoid-Sample Integrity)
- **Recognizable avoid chips while clearing the floor:** When an avoid sample fails the deltaE76 >= 12 floor against its own palette's swatches, recolor it to a *more chromatic exemplar of the same avoid category*—pale-pastel chips stay pale pastels, "Heavy Charcoal" stays a dark near-neutral—never to an arbitrary far-away color; the floor is automated, but "still reads as its avoid category" is human judgment. Vivid mode's "Multiple brights at once" entry is exempt for accents because its samples are the palette's own vivid statement swatches by design.
- **Aggregate combination sweeps before failing:** `expect` inside nested (palette x appetite x vibrancy x harmony) loops aborts on the first miss and masks every later violation—this suite's first avoid-floor run surfaced only 1 of 4 drifting pairs. Author new sweeps to collect all violations and assert once (see the aggregate floor in `tests/invariants.test.ts`), and when a legacy abort-on-first sweep is red, re-verify with a throwaway collect-all diagnostic before repairing.

## Issue #59 Notes (Capsule Material & Formal Safety)
- **Hand-curated material categories:** The `capsule material & formal safety` sweeps in `tests/invariants.test.ts` only recognize names listed in their curated sets (`LEATHER_TONE_NAMES`, `SUNGLASSES_FRAME_NAMES`, `WATCH_CASE_ALLOWED_NAMES`, `FOOTWEAR_FIRST_FORBIDDEN`, `PASTEL_SWATCH_NAMES`, `CASUAL_EARTH_NAMES`). When a wave adds a swatch name, deliberately triage it into (or out of) these sets — whether a new name *reads as* footwear leather, a watch-case color, a pastel, or a casual earth is human judgment, and a forbidden-set miss fails silently while an allowed-set miss fails loudly.
- **Deliberate residuals, not bugs:** The minimal pocket-square #2 crisp-warm Sand wrap is a residual the audit's §4.B table never retuned (exempted with a comment in the formalwear sweep), and the audit's optional P2-2 day-dress reorder was consciously left unapplied (outside §4.B, nothing in the executable spec pins it). Retune these only with an explicit audit update, never as drive-by fixes.

## Issue #61 Notes (Re-Audit Residuals & Rejected P2-3)
- **Accepted texture-differentiated navy set:** Navy `coat #1` over navy `blazer #1` / `jeans #1` (melton over hopsack over denim) and `Pewter` `chinos #1 == overshirt #1` on crisp-cool are accepted residuals from the 2026-12-10 re-audit — the §5 #1 lead-slot anti-collision allowlist documents them; retune only with an explicit audit update.
- **Never fall formalAccent back onto blueAnchor:** Every tie sequence also carries a blueAnchor slot, so a blueAnchor `formalAccent` fallback always collides in `getColorSequence`'s dedupe and promotes `accents[0]` (pastel/earth statements) into formal tie #2 — re-audit P2-3's "navy tie" idea was rejected for this reason (Charcoal-matching-suit ties remain the conservative residual). Any future formalAccent fallback must land on a color absent from the same garment's slot sequence.
- **Deferred P2 tail:** Tonal wine rebalance (P2-4), sibling co-occurrence cap (P2-5), dark day-dress reorder (P2-7), and P2-1/8/9 stayed out of issue #61 by scope decision — revisit only with a fresh audit, not drive-bys.
