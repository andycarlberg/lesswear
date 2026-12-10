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
    <sub>100% Offline PWA &nbsp;·&nbsp; No Accounts or Cloud &nbsp;·&nbsp; No Photos or Tracking &nbsp;·&nbsp; <a href="LICENSE">GPL-3.0</a></sub>
  </p>
</div>

---

Most closet apps turn into daily maintenance chores—photographing clothes on hangers, logging outfits, tracking laundry. Lesswear solves the harder, higher-leverage problem up front: **deciding what belongs in your closet before you buy**. Everything lives locally in your browser (`localStorage`), installs to your phone home screen as an offline PWA, and exports cleanly to plain-English Markdown or JSON backups whenever you want it.

| Color Science, Not Guesswork                                                                                                                   | Sized to Your Week                                                                                                                                              | Built for the Store Rack                                                                                                                            |
| :--------------------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------- |
| 6-question offline Munsell guide mapping to 8 biological palettes, large in-store swatches, and store-tag color names—no selfies or hex codes. | Starter counts tailored to your wardrobe track (`Menswear`, `Womenswear`, `Gender-Neutral`), weekly routine, and climate—syncing without touching owned pieces. | 52 minimalist garment silhouettes, one-tap `Need → Owned → Upgrade` tracking, and plain-English Markdown or JSON export—100% local in your browser. |

## How It Works

### 1. A color system grounded in color science—not guesswork

Most online color quizzes rely on selfies, vague "season" stereotypes, or debunked myths like wrist vein color and sunburn reaction. Lesswear starts with a short, **6-question offline Palette Guide** grounded in Munsell color theory and modern menswear/capsule contrast practice:

- **Derives contrast for you:** Rather than asking you to guess whether you are "low" or "high" contrast (where beginners routinely misclassify deep skin + dark hair), Lesswear derives overall depth and facial value contrast mathematically from natural **skin depth**, **hair/brow/beard color**, and **eye brightness**.
- **Tests clarity directly:** A simple **jet-black & bright-white shirt check** replaces abstract chroma questions, while **jewelry & flattering tones** includes **olive skin** explicitly instead of forcing muted neutral-warm complexions into the wrong bucket. Deep-skin depth protection ensures deep complexions with dark hair are never misrouted into pale palettes, and gray or shaved hair is handled cleanly.
- **Separates biology from personal taste:** Your natural coloring maps to **8 symmetric biological palettes** (`4 Cool × 4 Warm` — `Light`, `Classic/Warm Earth`, `Deep`, and `Crisp`), with separate **Best match** and **Also close** cards when two cores are tight—plus one-tap **Pick directly** browsing. Independently, **Color appetite** scales how many non-neutral accents sit in your closet (`1` quiet accent, `2` subtle accents, or `3` clearer accents), so _any_ coloring can dress strictly minimalist or richer.
- **Built for store racks:** No `#RRGGBB` hex codes or paint-tube jargon appear in the UI or shopping list. Swatches use ordinary clothing-tag color names (`Navy`, `Dark Brown`, `Chambray Blue`, `Burgundy`, `Royal Blue`) verified for perceptual distinctness (`CIELAB ΔE`) and grouped into **Anchors**, **Tops & Layers**, **Accents**, and crossed-out **Avoid** cues.

### 2. Starter sizing tailored to your actual week

Rather than prescribing a rigid "30-piece capsule," Lesswear starts with your wardrobe track (`Menswear`, `Womenswear`, or `Gender-Neutral`) and calculates a baseline starting rotation from how many days between washes you need across five dress levels (`Lounge`, `Everyday`, `Smart Casual`, `Business Casual`, `Formal`) and your climate (`Four-Season`, `Mostly Warm`, `Mostly Cold`):

- Crossover staples (crewneck tees, denim, chinos, knitwear) pool automatically across tiers instead of naive double-counting.
- Every starter item begins at `Need` so you check off what you already own instead of inheriting clutter.
- Whenever your schedule or job changes, **Sync roadmap to routine** in Profile adds missing `Need` gaps and trims only surplus `Need` placeholders—never touching your `Owned` or `Upgrade` pieces.

### 3. Visual roadmap, in-store reference, and portable data

- **Visual Wardrobe Roadmap:** Browse 52 clean garment illustrations grouped by category (`Base Tops`, `Bottoms`, `Dresses & One-Pieces`, `Layers & Outerwear`, `Shoes`, `Accessories`), filter by season (`Year-Round`, `Warm`, `Cold`) and status (`Need`, `Owned`, `Upgrade`), and cycle `Need` → `Owned` → `Upgrade` in a single tap from each card.
- **Focused Item View:** Tap any piece to change its color from your active palette, switch its silhouette, update its status, or keep fit, fabric, and sizing notes.
- **Non-Destructive Profile:** Store sizing notes, sock rules, and personal style guardrails alongside large in-store swatch chips and crossed-out **Avoid** reminders. Switching palettes or Color appetite updates your guide and color picker without altering existing wardrobe items—unless you explicitly confirm a re-seed.
- **Export & Portability:** Copy a clean Markdown shopping list of items marked `Need` or `Upgrade`, or export and import your full wardrobe backup as versioned JSON.

## What Lesswear Intentionally Doesn't Do

Lesswear stays useful by leaving out features that add upkeep without helping you decide what to buy:

- **No clothing photography:** Never photograph, crop, or catalog your closet on hangers.
- **No daily outfit picker or weather planner:** Build a wardrobe where pieces already work together instead of being told what to wear each morning.
- **No wear-count or laundry tracking:** No daily logging chores.
- **No accounts, feeds, or shopping links:** No sign-up, no social sharing, and no brand or affiliate links pushing purchases.

---

## Local Development & Testing

Toolchain versions are pinned in [mise.toml](mise.toml) (`node` 26.15.0, `pnpm` 10.33.3).

```bash
pnpm install
pnpm dev       # Start local Vite dev server (?preview=garments opens the 52-SVG contact sheet)
```

Available scripts in [package.json](package.json):

- `pnpm check` — Run `pnpm typecheck`, `pnpm lint`, and `pnpm test`
- `pnpm typecheck` — Strict TypeScript check (`tsc --noEmit`)
- `pnpm lint` — Biome lint and formatting check (`biome check .`)
- `pnpm format` — Format workspace files with Biome (`biome format --write .`)
- `pnpm test` — Run the Vitest suite (`vitest run`) covering schedule sizing, Munsell & `CIELAB ΔE` palette invariants, 6-question recommender reachability, strict import validation, anti-goal static guards (no IndexedDB, camera/image input, or network `fetch`), the 52×3 SVG contract, and built Service Worker precaching
- `pnpm build` — Type-check and build the production app + Service Worker into `dist/`
- `pnpm preview` — Serve the production `dist/` PWA locally

## Contributing

Bug reports, UX refinements, and pull requests are welcome via [GitHub Issues](https://github.com/andycarlberg/lesswear/issues). Please preserve the project's core guardrails (100% offline, no image uploads or camera capture, no external network calls or accounts, no exposed hex codes in user-facing UI, and `44px+` touch targets) and make sure `pnpm check` and `pnpm build` pass before opening a PR.

> **A note on Womenswear & Gender-Neutral tracks:** Lesswear started from my own closet (traditional menswear), and as a cis/het guy, I know significantly less about fashion outside that lane. I've done my best to make the Womenswear and Gender-Neutral tracks thoughtful and genuinely useful—not just menswear with swapped nouns—but I almost certainly have blind spots. If a starter piece, ratio, fit note, or label feels off, please open an issue; feedback and education are very welcome.

## Built With

Lesswear stands on open-source tools including [React](https://react.dev/), [TypeScript](https://www.typescriptlang.org/), [Vite](https://vite.dev/), [Tailwind CSS](https://tailwindcss.com/), [Radix UI](https://www.radix-ui.com/), [Lucide Icons](https://lucide.dev/), [vite-plugin-pwa](https://vite-pwa-org.netlify.app/) / Workbox, [Biome](https://biomejs.dev/), [Vitest](https://vitest.dev/), and [Testing Library](https://testing-library.com/). The repository also includes a lightweight 4-wave `.workflow/` orchestrator ([.workflow/brain.md](.workflow/brain.md), [.workflow/run.py](.workflow/run.py), with gitignored `.workflow/orders.json` runtime state) inspired by [Noodle](https://github.com/poteto/noodle).

## Support

Lesswear is free and open-source with no accounts or tracking. If it has been useful, you can [buy me a coffee on Ko-fi](https://ko-fi.com/andycarlberg) to help cover domain renewals and keep small independent tools running.

## License

Licensed under the [GNU General Public License v3.0](LICENSE).
