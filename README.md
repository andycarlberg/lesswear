<div align="center">
  <a href="https://lesswear.app">
    <img src="public/favicon.svg" alt="Lesswear logo" width="88" height="88" />
  </a>

  <h1>Lesswear</h1>

  <p>
    <strong>A free, open-source, offline-first visual wardrobe roadmap.</strong><br />
    Build a cohesive wardrobe that works together on autopilot—grounded in color science, sized to your actual week, and ready at the store rack.
  </p>

  <p>
    <a href="https://lesswear.app"><strong>Open lesswear.app →</strong></a>
    &nbsp;&nbsp;·&nbsp;&nbsp;
    <a href="#how-it-works">How It Works</a>
    &nbsp;&nbsp;·&nbsp;&nbsp;
    <a href="#what-lesswear-intentionally-doesnt-do">Philosophy</a>
    &nbsp;&nbsp;·&nbsp;&nbsp;
    <a href="#local-development--testing">Local Dev</a>
    &nbsp;&nbsp;·&nbsp;&nbsp;
    <a href="https://ko-fi.com/andycarlberg">Tip jar</a>
  </p>

  <p>
    <sub>Offline-First PWA &nbsp;·&nbsp; No Accounts &nbsp;·&nbsp; Optional BYO Drive Sync &nbsp;·&nbsp; No Photos or Tracking &nbsp;·&nbsp; <a href="LICENSE">GPL-3.0</a></sub>
  </p>
</div>

---

Most closet apps turn into daily maintenance chores—photographing clothes on hangers, logging outfits, tracking laundry. Lesswear solves the harder, higher-leverage problem up front: **deciding what belongs in your closet before you buy**. Everything lives locally in your browser (`localStorage`), installs to your phone home screen as an offline PWA, optionally syncs to your own Google Drive, and exports cleanly to plain-English Markdown or JSON backups whenever you want it.

<p align="center">
  <img src="docs/assets/wardrobe-preview.png" alt="Lesswear visual wardrobe roadmap showing categorized garment illustrations with Owned, Need, and Upgrade status cards" width="900" />
</p>

| Color Science, Not Guesswork                                                                                                                   | Sized to Your Week                                                                                                                                              | Built for the Store Rack                                                                                                                            |
| :--------------------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------- |
| 6-question offline Munsell guide mapping to 8 biological palettes, large in-store swatches, and store-tag color names—no selfies or hex codes. | Starter counts tailored to your wardrobe track (`Menswear`, `Womenswear`, `Gender-Neutral`), weekly routine, and climate—syncing without touching owned pieces. | Minimalist garment silhouettes, one-tap `Need → Owned → Upgrade` tracking, quantity-bearing sock stacks, and plain-English Markdown or JSON export. |

## How It Works

### 1. A color system grounded in color science—not guesswork

Most online color quizzes rely on selfies, vague "season" stereotypes, or debunked myths like wrist vein color and sunburn reaction. Lesswear starts with a short, **6-question offline Palette Guide** grounded in Munsell color theory and modern menswear/capsule contrast practice:

- **Derives contrast for you:** Calculates overall depth and facial value contrast mathematically from natural **skin depth**, **hair/brow/beard color**, and **eye brightness**, with deep-skin depth protection and clean handling for gray or shaved hair.
- **Tests clarity directly:** A simple **jet-black & bright-white shirt check** replaces abstract chroma questions, while **jewelry & flattering tones** includes **olive skin** explicitly.
- **Separates biology from personal taste:** Your natural coloring maps to **8 symmetric biological palettes** (`4 Cool × 4 Warm` — `Light`, `Classic/Warm Earth`, `Deep`, and `Crisp`), with separate **Best match** and **Also close** cards when two cores are tight—plus one-tap **Pick directly** browsing. Independently, **Color appetite** (`1`–`3` accents), **Color boldness**, and **How colors mix** tune how bold or tonal your closet feels, so _any_ coloring can dress strictly minimalist or richer.
- **Whole-closet Style-Coach allocation:** A deterministic 3-stage pipeline ([ADR 0001](docs/decisions/0001-style-coach-wardrobe-generation.md)) resolves functional demand into silhouettes and assigns colors frame-first (`Bottoms & Footwear -> Outer Shells & Tailoring -> Base Tops -> Accents & Mid-Layers -> Accessories`)—balancing neutral concentration, co-wear diversity, retail shoppability, and seasonal depth across the entire closet.
- **Built for store racks:** No `#RRGGBB` hex codes or paint-tube jargon appear in the UI or shopping list. Swatches use ordinary clothing-tag color names (`Navy`, `Dark Brown`, `Chambray Blue`, `Burgundy`, `Royal Blue`) verified for perceptual distinctness (`CIELAB ΔE`) and grouped into **Anchors**, **Tops & Layers**, **Accents**, and crossed-out **Avoid** cues.

### 2. Starter sizing tailored to your actual week

Rather than prescribing a rigid "30-piece capsule," Lesswear starts with your wardrobe track (`Menswear`, `Womenswear`, or `Gender-Neutral`) and calculates a baseline starting rotation from how many days between washes you need across five dress levels (`Lounge`, `Everyday`, `Smart Casual`, `Business Casual`, `Formal`) and your climate (`Four-Season`, `Mostly Warm`, `Mostly Cold`):

- Crossover staples (crewneck tees, denim, chinos, knitwear) pool automatically across tiers instead of naive double-counting.
- Every starter item begins at `Need` so you check off what you already own instead of inheriting clutter.
- Whenever your schedule or job changes, **Sync roadmap to routine** in Profile adds missing `Need` gaps and trims only surplus `Need` placeholders—never touching your `Owned` or `Upgrade` pieces.

### 3. Visual roadmap, in-store reference, and portable data

- **Visual Wardrobe Roadmap:** Browse clean garment illustrations grouped by category (`Base Tops`, `Bottoms`, `Dresses & One-Pieces`, `Layers & Outerwear`, `Shoes`, `Accessories`), filter by season (`Year-Round`, `Warm`, `Cold`) and status (`Need`, `Owned`, `Upgrade`), and cycle `Need` → `Owned` → `Upgrade` in a single tap from each card. Socks render as quantity-bearing stack cards with pair steppers and trouser-matched color groups.
- **Focused Item View:** Tap any piece to change its color from your active palette, switch its silhouette, update its status, read its derived **Shopping Guide** (material, cut, and wear-purpose guidance kept separate from your personal notes), or open a passive user-initiated search link (`DuckDuckGo`, `Google`, or `Amazon`—no affiliate parameters) on `Need` or `Upgrade` items.
- **Non-Destructive Profile:** Store sizing notes and personal style guardrails alongside large in-store swatch chips and crossed-out **Avoid** reminders. Switching palettes or color tuning updates your guide and color picker without altering existing wardrobe items—optional **Off-palette** and **Seed-drift** disclosures let you review or re-color `Need` items deliberately, and a local **Start over** action resets browser data cleanly.
- **Export, Backup & Optional Sync:** Copy a clean Markdown shopping list of items marked `Need` or `Upgrade`, export and import your full wardrobe backup as versioned JSON, or opt into **Google Drive** BYO sync (`drive.file` scope, direct browser ↔ Google Drive). Official deployments can enable an optional stateless Web-Standard OAuth token-exchange broker (`server/googleAuthBroker.ts`) for reload-persistent sessions, while static self-hosters fall back to browser-only Google Identity Services (GIS).

## What Lesswear Intentionally Doesn't Do

Lesswear stays useful by leaving out features that add upkeep without helping you decide what to buy:

- **No clothing photography:** Never photograph, crop, or catalog your closet on hangers.
- **No daily outfit picker or weather planner:** Build a wardrobe where pieces already work together instead of being told what to wear each morning.
- **No wear-count or laundry tracking:** No daily logging chores.
- **No accounts, feeds, or brand/affiliate links:** No sign-up, no social sharing, and no brand-pushed or affiliate links.

## Architecture & Verification

- **Architecture Decision Records ([docs/decisions/](docs/decisions/)):** Documents the 3-stage Style-Coach pipeline, seeding pipeline isolation, quantity-bearing sock groups, and the stateless OAuth broker + phased sync roadmap.
- **Zero-knowledge-by-design Drive sync:** The optional OAuth broker ([server/googleAuthBroker.ts](server/googleAuthBroker.ts)) is a zero-dependency Web Standard (`Request` → `Response`) handler that only exchanges/refreshes/revokes tokens with `oauth2.googleapis.com`; all wardrobe JSON reads and writes flow directly browser ↔ Google Drive, and [tests/invariants.repo.test.ts](tests/invariants.repo.test.ts) statically enforces those network, `src/`/`server/` isolation, and timeout boundaries.
- **Privacy:** The official instance operates with no user accounts or database; see [lesswear.app/privacy](https://lesswear.app/privacy) ([legal/privacy.html](legal/privacy.html)).

---

## Local Development & Testing

Toolchain versions are pinned in [mise.toml](mise.toml) (`node` 26.15.0, `pnpm` 10.33.3).

```bash
pnpm install
pnpm dev       # Start local Vite dev server (?preview=garments opens the SVG contact sheet)
```

To test optional Google Drive sync locally, copy [.env.example](.env.example) to `.env.local` and set `VITE_GOOGLE_DRIVE_CLIENT_ID` (static GIS mode). To also test persistent broker sessions locally, configure `VITE_GOOGLE_DRIVE_AUTH_BROKER_PATH=/api/auth/google` alongside the server `GOOGLE_DRIVE_*` variables and run `vercel dev`.

Available scripts in [package.json](package.json):

- `pnpm check` — Run `pnpm typecheck`, `pnpm lint`, and `pnpm test`
- `pnpm typecheck` — Strict TypeScript check (`tsc --noEmit`)
- `pnpm lint` — Biome lint and formatting check (`biome check .`)
- `pnpm format` — Format workspace files with Biome (`biome format --write .`)
- `pnpm test` — Run the Vitest suite (`vitest run`) covering schedule sizing, Munsell & `CIELAB ΔE` palette invariants, 6-question recommender reachability, strict import validation, anti-goal static guards (no IndexedDB or camera/image input; network confined to `src/lib/storageProviders/` and the isolated `server/googleAuthBroker.ts` OAuth broker), the SVG contract tests, and built Service Worker precaching
- `pnpm build` — Type-check and build the production app + Service Worker into `dist/`
- `pnpm build:site` — Build `dist/` for the official `lesswear.app` instance (including `legal/privacy.html`)
- `pnpm preview` — Serve the production `dist/` PWA locally
- `pnpm a11y:browser` — Run headless Chromium accessibility checks against the built app

`pnpm build` outputs a 100% static `dist/` bundle with relative `./` paths that can be served from any static host (omitting `VITE_GOOGLE_DRIVE_AUTH_BROKER_PATH` automatically uses the browser-only GIS flow).

## Contributing

Bug reports, UX refinements, and pull requests are welcome via [GitHub Issues](https://github.com/andycarlberg/lesswear/issues). Please preserve the project's core guardrails (offline-first by default with network confined to opt-in BYO storage providers and the isolated stateless OAuth broker, no image uploads or camera capture, no accounts, no exposed hex codes in user-facing UI, and `44px+` touch targets) and make sure `pnpm check` and `pnpm build` pass before opening a PR.

> **A note on Womenswear & Gender-Neutral tracks:** Lesswear started from my own closet (traditional menswear), and as a cis/het guy, I know significantly less about fashion outside that lane. I've done my best to make the Womenswear and Gender-Neutral tracks thoughtful and genuinely useful—not just menswear with swapped nouns—but I almost certainly have blind spots. If a starter piece, ratio, fit note, or label feels off, please open an issue; feedback and education are very welcome.

## Built With

Lesswear stands on open-source tools including [React](https://react.dev/), [TypeScript](https://www.typescriptlang.org/), [Vite](https://vite.dev/), [Tailwind CSS](https://tailwindcss.com/), [Radix UI](https://www.radix-ui.com/), [Lucide Icons](https://lucide.dev/), [vite-plugin-pwa](https://vite-pwa-org.netlify.app/) / Workbox, [Biome](https://biomejs.dev/), [Vitest](https://vitest.dev/), and [Testing Library](https://testing-library.com/). The repository also includes a lightweight `.workflow/` DAG orchestrator ([.workflow/brain.md](.workflow/brain.md), [.workflow/run.py](.workflow/run.py), with gitignored `.workflow/orders.json` runtime state) with automated quality gates and a Reflect pass, inspired by [Noodle](https://github.com/poteto/noodle).

## Support

Lesswear is free and open-source with no accounts or tracking. If it has been useful, you can [buy me a coffee on Ko-fi](https://ko-fi.com/andycarlberg) to help cover domain renewals and keep small independent tools running.

## License

Licensed under the [GNU General Public License v3.0](LICENSE).
