# Lesswear

**[lesswear.app](https://lesswear.app)** — a calm, visual wardrobe roadmap that helps you build a cohesive, intentional wardrobe: spot what you already own, see what is missing, and check what colors actually belong when you are standing in a store—without turning getting dressed into a daily chore.

Rather than prescribing one universal piece count, Lesswear gives you a practical starting roadmap you can add to, trim, and tailor to your own schedule and climate.

## Features

- **Schedule-Driven Starter Sizing:** Two-step onboarding lets you choose your color palette first, then tailor your starting roadmap by days to cover across four dress levels (`Lounge`, `Everyday`, `Smart Casual`, `Business Casual`) and climate (`Four-Season`, `Mostly Warm`, `Mostly Cold`)—with non-destructive routine syncing in Reference whenever life or work changes.
- **Color Palettes & Store-Ready Swatches:** Pick from eight curated, store-recognizable color palettes with large paint-chip swatches (**Anchors**, **Tops & Layers**, **Accents**) and crossed-out **Avoid** cues so you can match colors on a rack at a glance.
- **Visual Wardrobe Roadmap:** Browse a clean gallery of minimalist garment illustrations grouped by category (`Bottoms`, `Shoes`, `Base Tops`, `Layers & Outerwear`, `Accessories`), filter by season (`Year-Round`, `Warm`, `Cold`) and status (`Need`, `Owned`, `Upgrade`), and track ownership progress at a glance.
- **Focused Item View:** Tap any piece to update its status (`Need` / `Owned` / `Upgrade`), inspect its single intended color (with a one-tap **Change** palette picker), choose its silhouette, and keep fit, fabric, or sizing notes.
- **Personal Reference & Guardrails:** Store your sizing notes, sock rules, and personal style rules alongside your active palette. Switching palettes updates your Reference guide and color picker while leaving all existing wardrobe items untouched—including colors outside the new palette—with an explicit option to replace them with a fresh starter capsule.
- **Export & Portability:** Copy a clean, plain-English Markdown shopping list of items marked `Need` or `Upgrade`, and back up or restore your wardrobe via JSON export and import.
- **Offline & Private by Default:** Runs locally in your browser and installs to your phone home screen for offline use in stores—no sign-up required.

## Planned Features

- [x] **Faster Status Toggling:** Cycle `Need` / `Owned` / `Upgrade` directly from each wardrobe card's full-width bottom status control in a single tap.
- [x] **Schedule-Driven Starter Sizing:** Deterministic rules based on your days-to-cover across dress levels and climate to calculate a tailored starting count per garment type—giving you a concrete baseline to add, remove, sync, or tweak to taste.
- [x] **Wider Palette Library:** Additional curated seasonal and tonal color palettes beyond the initial four.
- [ ] **Offline Palette Recommender:** A short 3–4 question offline guide (contrast level, warm vs. cool preference, routine/climate) to recommend a starting palette without photos or a backend.

## What Lesswear Intentionally Doesn't Do

Lesswear stays useful by leaving out features that add maintenance without helping you decide what to buy:

- **No clothing photography:** You never have to photograph, crop, or catalog your closet on hangers.
- **No daily outfit picker or weather planner:** Lesswear helps you build a wardrobe where pieces already work together, rather than telling you what to wear each morning.
- **No wear-count or laundry tracking:** No daily logging or upkeep chores.
- **No accounts, feeds, or shopping links:** No sign-up, no social sharing, and no brand or affiliate links pushing you to buy.

---

## Tech Stack

- **App:** Vite 8, React 19, strict TypeScript, Tailwind CSS v4 (`@tailwindcss/vite`), Radix UI, `lucide-react`
- **Persistence & Offline PWA:** Versioned `localStorage` JSON state (`lesswear:state:v1`) with strict import validation, `vite-plugin-pwa` (Workbox `generateSW`, `autoUpdate`), and relative `./` paths portable across both Vercel root domains and GitHub Pages subpaths
- **Quality & Testing:** Biome and Vitest + `@testing-library/react` + `jsdom` (including domain, anti-goal, and 29×3 SVG contract invariants in [tests/invariants.test.ts](tests/invariants.test.ts))

## Local Development & Scripts

Toolchain versions are pinned in [mise.toml](mise.toml) (`node` 24.15.0, `pnpm` 10.33.3).

```bash
pnpm install
pnpm dev       # Start local Vite dev server (append ?preview=garments for the 29-SVG contact sheet)
```

Available scripts in [package.json](package.json):

- `pnpm check` — Run `pnpm typecheck`, `pnpm lint`, and `pnpm test`
- `pnpm typecheck` — Run strict TypeScript type-checking (`tsc --noEmit`)
- `pnpm lint` — Run Biome lint and formatting checks (`biome check .`)
- `pnpm format` — Format workspace files with Biome (`biome format --write .`)
- `pnpm test` — Run the Vitest suite (`vitest run`)
- `pnpm build` — Type-check and build the production bundle and Service Worker into `dist/`
- `pnpm preview` — Serve the production `dist/` PWA locally for verification

## Orchestration (`.workflow/`)

This project was built using a lightweight 4-wave DAG orchestrator under `.workflow/`, inspired by [Noodle](https://github.com/poteto/noodle):

- **[.workflow/orders.json](.workflow/orders.json):** Declarative 15-order, 4-wave dependency graph (`W1-scaffold`, `W2-*` parallel domain/SVG slices + `W2-integrate`, `W3-*` parallel UI views + `W3-integrate`, and `W4-verify-docs`).
- **[.workflow/brain.md](.workflow/brain.md):** Non-automatable visual, SVG craft, and UX judgment notes (promoting repeatable issues into deterministic lint, type, or test checks first).
- **[.workflow/run.py](.workflow/run.py):** Executes ready DAG batches in parallel (`flash` / `pro` tiers), runs `pnpm check` + local `coderabbit review` with bounded repair (`max_repairs = 2`), performs an additive-only `pro` reflect pass, and stops at each wave boundary for human review.

## License

Licensed under the [GNU General Public License v3.0](LICENSE).
