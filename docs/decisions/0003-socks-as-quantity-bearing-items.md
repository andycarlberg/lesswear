# Socks as Quantity-Bearing Wardrobe Items

- Status: accepted
- Date: 2026-12-18

## Context and Problem Statement

Socks entered Lesswear as a single free-text profile field (`sockRules`) that drove nothing: the seeding engine could not recommend concrete pair counts, the wardrobe grid had no sock entries to display, and users had no way to see or close an owned-versus-target gap (issue #109).

At the same time, socks are semantically different from every other wardrobe entry. Pairs are fungible consumables bought in homogeneous stacks ("six black crew socks"), not individually curated silhouettes; "replace this pair with a better version" is not a meaningful coaching step the way it is for a coat or an oxford. Modeling socks as ordinary `WardrobeItem`s without quantity support would either explode the grid with one card per pair or strand sock demand outside the item pipeline entirely.

## Considered Options

- N discrete `WardrobeItem`s, one per pair
- A separate `AppState.sockGroups` collection rendered as a bespoke list section
- One quantity-bearing `WardrobeItem` per homogeneous group, rendered as a new card style in the existing grid

## Decision Outcome

Chosen option: **one quantity-bearing `WardrobeItem` per homogeneous sock group**, rendered as a new card style in the existing wardrobe grid.

The wardrobe grid's one-card-per-entry model stays intact — a group _is_ one wardrobe entry — so seeding, routine sync, color cohesion, exports, and ordering all reuse the existing item pipeline instead of a parallel path, and the card's pair stepper communicates the owned-versus-target gap directly on the card. Per-pair items were rejected because they explode the card count for what is one purchase decision and erase group identity; a separate `sockGroups` collection was rejected because it would duplicate the sync/export/ordering state machine, need its own bespoke rendering, and receive none of the silhouette and color craft the item pipeline already carries.

The decision is implemented through the following sub-decisions:

1. **Binary status derived from counts:** Sock items are `Need` or `Owned` only — never `Upgrade` — because "replace this piece with a better version" is meaningless for a fungible pair stack; the stepper already encodes the gap. Status derives from counts (`ownedCount >= targetCount` iff `Owned`) and is enforced by `validateAppState`, which also enforces that quantity fields (`ownedCount` / `targetCount` / `targetEdited`) appear on sock garment types only.
2. **Targets are engine-seeded starting points:** `SET_SOCK_TARGET` stamps `targetEdited` (mirroring the `colorEdited` provenance pattern), after which `planRoutineSync` never retargets or removes the item; untouched zero-owned items remain retargetable and trimmable by demand.
3. **Colors resolve outside `allocateWardrobeColors`:** Sock colors resolve via per-type preference lists so sock groups never claim ledger swatches — zero color drift for existing seeded slots across the frozen palette sweeps.
4. **Axis collapse:** The issue's type/length/weight axes collapse into four garment types (`dress-socks`, `crew-socks`, `no-show-socks`, `boot-socks`), with weight mapped onto the existing `Season` field (lightweight = `Warm`, standard = `Year-Round`, mid-heavy = `Cold`).
5. **No-show color seed:** No-show socks are color-flexible in reality, but `WardrobeItem` requires a color, so the palette's lightest neutral is seeded and item notes carry the flexibility guidance.
6. **Headline counts exclude socks:** `summarizeStarterCapsule` is unchanged — sock pair counts are excluded from the headline piece count and surface as a separate quiet line instead, keeping the flexible capsule framing ("not 30 pieces") intact.
7. **`sockRules` removed in v8:** The free-text field is dropped in migration v8; non-empty text migrates to `profile.legacySockNotes` (validated, no UI surface, preserved in exports) so no user data is dropped. The v8 `ReferenceProfile` type tolerates the legacy `sockRules` key as an optional inert field — never written by v8 code, silently dropped by validation — so hand-built legacy states and restore flows keep loading.
8. **Seeding seam:** Sock groups are appended by `buildSeededCloset` — the store's seed/re-seed composition — on top of the clothing-only `buildStarterCapsule`, so clothing-capsule consumers (whole-closet canary snapshots, seed-drift targets, curated color ranks) keep the exact pre-#109 capsule shape and sock colors stay outside the allocation-ledger contract entirely.

### Consequences

- Good, because one card per homogeneous group keeps the wardrobe grid scannable while the pair stepper makes the owned-versus-target gap visible and directly actionable.
- Good, because socks ride the existing `WardrobeItem` pipeline — seeding, routine sync, storage validation, and Markdown shopping exports all work without a parallel state machine or bespoke rendering.
- Good, because binary count-derived status and `validateAppState`-enforced mutual exclusion keep quantity semantics deterministic and machine-checkable rather than a new UI convention to remember.
- Good, because resolving sock colors outside `allocateWardrobeColors` leaves the frozen palette sweeps and every existing seeded slot untouched.
- Bad (accepted trade-off), because quantity semantics are a one-off on `WardrobeItem` (validator-enforced mutual exclusion) rather than a generalized consumable model — underwear, tights, and similar consumables stay out of scope until a second quantity-bearing type actually demands the generalization.
- Bad (accepted trade-off), because manual sock adds default to a 1 target pair, so a user adding socks by hand starts from the minimal gap rather than a coached stack.
- Bad (accepted trade-off), because sock target updates in routine sync are intentionally absent from the sync breakdown disclosure, so target-only adjustments happen quietly without an explicit line item.

### Trouser-driven color groups (follow-up)

Amendment (issue #109 closeout): sub-decision 3's "per-type preference lists" is superseded for dress-socks and crew-socks — their seeded colors now derive from the wardrobe's actual bottoms (`planSockGroups`), planned per band. The dress band mirrors business-casual+formal wear and reads **trousers only** (chinos are casual-band — an earth-neutral chinos color belongs in the crew drawer, not a formal dress stack; with zero trousers the leatherTone / static fallback covers a dress-heavy routine). The casual band mirrors everyday+smart-casual wear and reads jeans + chinos + trousers. No-show and boot socks keep their single static color groups.

Qualification is two-pass. First, band bottoms are qualified: a bottom earns a color group only when its color name is in the neutral-family set (Charcoal, Navy, Black, Light Gray, Pewter, Warm Gray, plus the earth neutrals Taupe, Khaki, Stone, Sand, Dark Brown, Chocolate Brown, Espresso, Tan, Camel), except that a jeans bottom whose wash is NOT already a family name maps to Navy regardless of wash (dark/indigo denim canonically pairs with navy socks). Non-neutral bottoms (olive, burgundy, sage…) NEVER mint a matching sock group. Second, each non-qualifying bottom's demand weight is absorbed into the qualifying neutrals proportionally (largest remainder), so a wardrobe with one Charcoal trouser and one olive trouser still seeds one Charcoal group carrying both bottoms' weight rather than an olive sock group.

Fallbacks fire only at zero qualifying colors. The dress band matches the palette's dominant shoe leather via the leatherTone table (tan maps to Charcoal — matching socks to tan shoes reads overly literal) and only when that swatch is not resident falls through to the static preference list, then to the palette's lightest swatch. The static preference list (originally the sole color source) is demoted to a no-bottoms fallback for the casual band too, where a second static color group is minted only at ≥ 6 total pairs (below that the second group would be thinner than the 2-pair floor).

Pair targets split proportionally across a type's color groups by largest remainder (weighted by qualified bottom counts), with a 2-pair-per-group floor enforced by moving pairs from the largest group; totals below the floor × group count split evenly instead. A type's groups are ordered by pair target descending, then color name ascending.

Routine sync matches planned groups to surviving sock items by family: trouser-driven groups (dress, crew) match on garment type plus the normalized color HEX (a user-renamed group re-attaches through its shade; two same-named swatches with different hexes stay distinct), while no-show and boot groups match by garment type alone — their swatch color is a flexible placeholder for rendering, so an Owned group re-attaches even when the palette's placeholder shade changed. A protected group (owned pairs, `targetEdited`, or `colorEdited`) wins the match over an untouched duplicate of the same color, so user-owned counts and provenance survive re-syncs and a retarget never strands a purchased group as double-counted surplus — a re-seeded Navy group re-attaches to the user's Navy pairs rather than minting a duplicate. The color-resolution ledger remains untouched in both directions: socks never draw from `allocateWardrobeColors`, and surviving sock groups are likewise excluded from the ledger's input items so a custom sock color can never shift a clothing slot's pick (vivid capacity, co-wear tiers, per-type counts) — zero drift for the frozen palette sweeps.

**Denim mapping on palettes without a Navy swatch (intentional exception):** when the active palette has no resident Navy swatch (e.g. light-cool), a denim-mapped jeans wash keeps the jeans bottom's own wash as the group's name AND shade — "Slate Blue jeans" seed "Slate Blue" crew socks, not a catalog-Navy color the palette never shows. The wash is a real palette swatch, so the sock stays palette-coherent and the on-app card, the sync match, and the shopping bullet all describe the color the user actually buys. This residency exception is deliberate (product ruling); a canonical off-palette Navy was rejected.

### Heuristic-export refinements (second follow-up)

Amendment (2026-12-18, from the first heuristic export on `light-cool` with a lounge-heavy casual routine):

- **Neutral family includes earth neutrals.** Taupe, Khaki, Stone, Sand, Dark Brown, Chocolate Brown, Espresso, Tan, and Camel qualify alongside the gray/blue family — earth-toned chinos and trousers are canonical sock matches. Chromatic/accent bottoms (Burgundy, Olive, Sage) remain excluded and absorbed.
- **The denim mapping is name-first.** `SOCK_DENIM_SOCK_COLOR` (Navy) applies only to jeans washes that are NOT already neutral-family names — a Charcoal wash of jeans is a Charcoal sock, not a Navy one; Slate Blue/indigo washes still map to Navy.
- **Per-type group caps:** crew-socks legitimately holds up to three color stacks (`SOCK_MAX_GROUPS_BY_TYPE`: dress 2, crew 3, no-show/boot 1), and selection is additionally capped at the PAIR TOTAL so a thin-demand routine can never split into a zero-pair group (a validator-invalid mint).
- **No-show demand counts warm lounge days** (mirroring crew's climate-conditional lounge term) with its cap raised to 10, so a 7-10-days warm-weather lounge cycle is not clamped below laundry cadence. No-show titles stay bare ("No-Show Socks") while color fields stay populated for swatch rendering — the liner color is flexible by design.
- **`lounge-socks` is its own garment type (third follow-up).** Cold-weather lounge days no longer inflate the trouser-matched crew stack: `crew-socks` activates on everyday + smart-casual only and sizes strictly from those days, while `lounge-socks` activates on `cold && isActive("lounge")` and sizes one-pair-per-wear (`LOUNGE_SOCK_DAYS_SHARE = 1`) from lounge days, clamped to the shared group cap. Lounge socks are a single color-flexible static group (cozy gray/charcoal lead, swatch for rendering only, bare "Lounge Socks" title, `Cold` season) — joggers and lounge-shorts stay out of all bottom bands, and sync matches the type alone like no-show/boot so a placeholder-shade change never duplicates the group. A heavy cold lounge routine therefore buys its soft house stack separately from its everyday crew stack, so every Basics card maps to one distinct real-world purchase.
- **Untouched zero-owned groups reconcile season as well as target** on routine sync (`sockSeasonFor`): a climate change re-weights crew seasons without changing demand, while owned/`targetEdited`/`colorEdited` groups stay untouched.
- **Sock groups are entirely outside the bulk unbought recolor plan** (`planNeedRecolor`): relabeling any sock group to a static rotation lead would override pants matching, so off-palette sock remediation is engine-side (the group planner) or manual (item sheet), never bulk.
