import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { chromium } from "playwright";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";

const OUTPUT_PATH = resolve("public/og-image.png");
const VIEWPORT = { width: 1200, height: 630 };

const SHOWCASE_GARMENTS = [
  {
    garmentType: "button-down",
    title: "Button-Down Shirt",
    colorName: "Soft White",
    fillHex: "#F5F4F0",
    status: "Owned",
  },
  {
    garmentType: "chinos",
    title: "Chinos",
    colorName: "Navy",
    fillHex: "#1E2A3A",
    status: "Owned",
  },
  {
    garmentType: "sweater",
    title: "Crew Sweater",
    colorName: "Slate Blue",
    fillHex: "#5E738B",
    status: "Need",
  },
  {
    garmentType: "jacket",
    title: "Field Jacket",
    colorName: "Olive",
    fillHex: "#55614B",
    status: "Upgrade",
  },
  {
    garmentType: "sneakers",
    title: "Minimal Sneakers",
    colorName: "Warm White",
    fillHex: "#EFECE4",
    status: "Owned",
  },
  {
    garmentType: "trench-coat",
    title: "Trench Coat",
    colorName: "Charcoal",
    fillHex: "#363A40",
    status: "Need",
  },
];

function escapeHtml(value) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function renderStatusPill(status) {
  const checkIcon =
    status === "Owned"
      ? '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>'
      : "";
  const statusClass =
    status === "Owned"
      ? "pill-owned"
      : status === "Upgrade"
        ? "pill-upgrade"
        : "pill-need";
  return `<span class="pill ${statusClass}">${checkIcon}<span>${escapeHtml(status)}</span></span>`;
}

function buildOgHtml(GarmentIllustration) {
  const paletteSegments = SHOWCASE_GARMENTS.map(
    (item) =>
      `<span class="palette-segment" style="background-color: ${item.fillHex};"></span>`,
  ).join("");

  const cardsHtml = SHOWCASE_GARMENTS.map((item) => {
    const svgMarkup = renderToStaticMarkup(
      createElement(GarmentIllustration, {
        garmentType: item.garmentType,
        fillHex: item.fillHex,
        title: item.title,
      }),
    );
    const cardClass = item.status === "Need" ? "card card-need" : "card";

    return `
      <article class="${cardClass}">
        <div class="svg-wrap">${svgMarkup}</div>
        <div class="card-meta">
          <div class="card-title">${escapeHtml(item.title)}</div>
          <div class="card-color">${escapeHtml(item.colorName)}</div>
        </div>
        ${renderStatusPill(item.status)}
      </article>
    `;
  }).join("");

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <title>Lesswear OG Preview</title>
    <style>
      * {
        box-sizing: border-box;
        margin: 0;
        padding: 0;
      }

      html,
      body {
        width: 1200px;
        height: 630px;
        overflow: hidden;
        background-color: #F3F0E9;
        color: #1F2428;
        font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        -webkit-font-smoothing: antialiased;
      }

      .canvas {
        width: 1200px;
        height: 630px;
        padding: 52px 58px;
        display: flex;
        align-items: stretch;
        justify-content: space-between;
        gap: 44px;
        background-color: #F3F0E9;
      }

      .copy-col {
        width: 440px;
        flex-shrink: 0;
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        padding: 6px 0;
      }

      .eyebrow {
        font-size: 13px;
        font-weight: 600;
        letter-spacing: 0.16em;
        text-transform: uppercase;
        color: #6B6B66;
      }

      .headline {
        margin-top: 18px;
        font-size: 42px;
        line-height: 1.08;
        font-weight: 600;
        letter-spacing: -0.025em;
        color: #1F2428;
      }

      .subtitle {
        margin-top: 18px;
        font-size: 18px;
        line-height: 1.5;
        color: #6B6B66;
      }

      .palette-bar {
        margin-top: 30px;
        width: 240px;
        height: 12px;
        border-radius: 999px;
        overflow: hidden;
        display: flex;
        border: 1px solid #E2DFD7;
        background-color: #FFFFFF;
      }

      .palette-segment {
        flex: 1;
        height: 100%;
      }

      .palette-segment + .palette-segment {
        border-left: 1px solid rgba(31, 36, 40, 0.08);
      }

      .footer-note {
        padding-top: 18px;
        border-top: 1px solid #E2DFD7;
        font-size: 13px;
        line-height: 1.4;
        color: #6B6B66;
      }

      .grid-col {
        flex: 1;
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        grid-template-rows: repeat(2, minmax(0, 1fr));
        gap: 16px;
      }

      .card {
        background-color: #FFFFFF;
        border: 1px solid #E2DFD7;
        border-radius: 12px;
        padding: 18px 14px 16px;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: space-between;
        text-align: center;
      }

      .card-need {
        background-color: #F3F0E9;
        border: 1.5px dashed #D6D2C9;
      }

      .svg-wrap {
        width: 88px;
        height: 88px;
        flex-shrink: 0;
        display: flex;
        align-items: center;
        justify-content: center;
      }

      .svg-wrap svg {
        display: block;
        width: 88px;
        height: 88px;
      }

      .card-meta {
        margin-top: 8px;
      }

      .card-title {
        font-size: 14px;
        font-weight: 600;
        line-height: 1.25;
        color: #1F2428;
      }

      .card-color {
        margin-top: 2px;
        font-size: 12px;
        line-height: 1.25;
        color: #6B6B66;
      }

      .pill {
        margin-top: 10px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 4px;
        min-height: 24px;
        padding: 3px 10px;
        border-radius: 999px;
        font-size: 11px;
        font-weight: 600;
        letter-spacing: 0.02em;
      }

      .pill-owned {
        background-color: #FFFFFF;
        border: 1px solid #E2DFD7;
        color: #1F2428;
      }

      .pill-upgrade {
        background-color: #EFECE6;
        border: 1px solid #E2DFD7;
        color: #1F2428;
      }

      .pill-need {
        background-color: transparent;
        border: 1px solid #D6D2C9;
        color: #6B6B66;
      }
    </style>
  </head>
  <body>
    <main class="canvas">
      <section class="copy-col">
        <div>
          <p class="eyebrow">LESSWEAR</p>
          <h1 class="headline">Visual capsule wardrobe roadmap</h1>
          <p class="subtitle">
            Map what you already own, spot what is missing, and replace pieces with intention.
          </p>
          <div class="palette-bar" aria-hidden="true">${paletteSegments}</div>
        </div>
        <p class="footer-note">
          100% offline in your browser · No account or closet photos
        </p>
      </section>
      <section class="grid-col" aria-label="Example capsule wardrobe cards">
        ${cardsHtml}
      </section>
    </main>
  </body>
</html>`;
}

async function main() {
  let viteServer;
  let browser;
  try {
    viteServer = await createServer({
      server: { middlewareMode: true },
      appType: "custom",
      logLevel: "silent",
    });

    const { GarmentIllustration } = await viteServer.ssrLoadModule(
      "/src/components/GarmentIllustration.tsx",
    );

    const html = buildOgHtml(GarmentIllustration);
    mkdirSync(dirname(OUTPUT_PATH), { recursive: true });

    browser = await chromium.launch();
    const context = await browser.newContext({
      viewport: VIEWPORT,
      deviceScaleFactor: 1,
    });
    const page = await context.newPage();
    await page.setContent(html, { waitUntil: "load" });
    const pngBuffer = await page.screenshot({ type: "png" });
    writeFileSync(OUTPUT_PATH, pngBuffer);
    await context.close();

    process.stdout.write(`Generated ${OUTPUT_PATH}\n`);
  } finally {
    if (browser) {
      await browser.close();
    }
    if (viteServer) {
      await viteServer.close();
    }
  }
}

main().catch((error) => {
  const message =
    error instanceof Error ? (error.stack ?? error.message) : String(error);
  process.stderr.write(`${message}\n`);
  process.exit(1);
});
