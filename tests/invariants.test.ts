import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { cleanup, render } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { GarmentIllustration } from "../src/components/GarmentIllustration";
import { PALETTES } from "../src/data/palettes";
import { buildStarterCapsule } from "../src/data/starterCapsule";
import {
  GARMENT_CATEGORIES,
  GARMENT_CATEGORY_BY_TYPE,
  GARMENT_LABEL_BY_TYPE,
  GARMENT_TYPES,
  ITEM_STATUSES,
  PALETTE_IDS,
} from "../src/types/wardrobe";

afterEach(cleanup);

const ROOT_DIR = resolve(".");
const SRC_DIR = join(ROOT_DIR, "src");
const DIST_DIR = join(ROOT_DIR, "dist");

function collectSourceFiles(dir: string): string[] {
  const entries = readdirSync(dir);
  const files: string[] = [];
  for (const entry of entries) {
    const fullPath = join(dir, entry);
    if (statSync(fullPath).isDirectory()) {
      files.push(...collectSourceFiles(fullPath));
    } else if (/\.(ts|tsx)$/.test(entry)) {
      files.push(fullPath);
    }
  }
  return files;
}

describe("domain invariants", () => {
  it("defines 27 unique garment types mapped to valid categories and labels", () => {
    expect(GARMENT_TYPES).toHaveLength(27);
    expect(new Set(GARMENT_TYPES).size).toBe(27);

    const validCategories = new Set<string>(GARMENT_CATEGORIES);
    for (const type of GARMENT_TYPES) {
      expect(validCategories.has(GARMENT_CATEGORY_BY_TYPE[type])).toBe(true);
      expect(GARMENT_LABEL_BY_TYPE[type].trim().length).toBeGreaterThan(0);
    }
  });
});

describe("anti-goal static guards", () => {
  const sourceFiles = collectSourceFiles(SRC_DIR);

  it("never uses IndexedDB, image capture/upload, or external network fetch", () => {
    for (const file of sourceFiles) {
      const content = readFileSync(file, "utf8");
      expect(content, `indexedDB found in ${file}`).not.toMatch(
        /\b(indexedDB|IDBDatabase)\b/,
      );
      expect(content, `image input found in ${file}`).not.toMatch(
        /accept\s*=\s*["']image/i,
      );
      expect(content, `camera capture found in ${file}`).not.toMatch(
        /\bgetUserMedia\b/,
      );
      expect(content, `external fetch found in ${file}`).not.toMatch(
        /\bfetch\s*\(/,
      );
    }
  });
});

describe("static build portability", () => {
  it("uses relative paths in dist/index.html and manifest when built", () => {
    const distIndex = join(DIST_DIR, "index.html");
    if (!existsSync(distIndex)) {
      return;
    }

    const html = readFileSync(distIndex, "utf8");
    expect(html).not.toMatch(/\b(?:src|href)=["']\/(?!\/)/);

    const manifestPath = join(DIST_DIR, "manifest.webmanifest");
    if (existsSync(manifestPath)) {
      const manifestRaw = readFileSync(manifestPath, "utf8");
      const manifest = JSON.parse(manifestRaw) as {
        start_url?: string;
        scope?: string;
        icons?: Array<{ src?: string }>;
      };
      if (manifest.start_url) {
        expect(manifest.start_url.startsWith("/")).toBe(false);
      }
      if (manifest.scope) {
        expect(manifest.scope.startsWith("/")).toBe(false);
      }
      for (const icon of manifest.icons ?? []) {
        if (icon.src) {
          expect(icon.src.startsWith("/")).toBe(false);
        }
      }
    }
  });
});

const HEX_SWATCH_PATTERN = /^#[0-9A-Fa-f]{6}$/;

describe("garment 27x3 SVG contract", () => {
  const combinations = GARMENT_TYPES.flatMap((garmentType) =>
    ITEM_STATUSES.map((status) => ({ garmentType, status })),
  );

  it.each(combinations)(
    "renders $garmentType ($status) with valid 120x120 SVG, title, no text, uniform strokes, and Need dasharray",
    ({ garmentType, status }) => {
      const { container, unmount } = render(
        createElement(GarmentIllustration, {
          garmentType,
          fillHex: "#5E738B",
          status,
        }),
      );

      try {
        const svg = container.querySelector("svg");
        expect(svg).not.toBeNull();
        if (!svg) {
          return;
        }

        expect(svg.getAttribute("viewBox")).toBe("0 0 120 120");

        const title = svg.querySelector("title");
        expect(title).not.toBeNull();
        expect(title?.textContent?.trim().length ?? 0).toBeGreaterThan(0);

        expect(svg.querySelectorAll("text")).toHaveLength(0);

        const strokedElements = Array.from(
          svg.querySelectorAll("[stroke-width]"),
        );
        expect(strokedElements.length).toBeGreaterThan(0);

        const expectedOutlineWidth = status === "Need" ? 1.6 : 1.85;
        const expectedOutlineStroke = status === "Need" ? "#6B7280" : "#1F2428";

        for (const el of strokedElements) {
          const width = Number(el.getAttribute("stroke-width"));
          expect(Number.isFinite(width)).toBe(true);
          expect(width).toBeGreaterThanOrEqual(1.2);
          expect(width).toBeLessThanOrEqual(2);

          if (el.getAttribute("stroke") === expectedOutlineStroke) {
            expect(width).toBe(expectedOutlineWidth);
          } else {
            expect(width).toBe(1.35);
          }
        }

        const outlineElements = Array.from(
          svg.querySelectorAll(`[stroke="${expectedOutlineStroke}"]`),
        );
        expect(outlineElements.length).toBeGreaterThan(0);

        const dashedElements = Array.from(
          svg.querySelectorAll("[stroke-dasharray]"),
        );
        if (status === "Need") {
          expect(dashedElements.length).toBe(outlineElements.length);
          for (const el of outlineElements) {
            expect(
              el.getAttribute("stroke-dasharray")?.trim().length ?? 0,
            ).toBeGreaterThan(0);
          }
        } else {
          expect(dashedElements).toHaveLength(0);
        }
      } finally {
        unmount();
      }
    },
  );
});

describe("palette & starter-capsule integrity", () => {
  it("validates all 4 palettes have #RRGGBB swatches and starter capsules start at Need", () => {
    expect(PALETTES).toHaveLength(4);
    expect(PALETTES).toHaveLength(PALETTE_IDS.length);

    const validGarmentTypes = new Set<string>(GARMENT_TYPES);

    for (const palette of PALETTES) {
      expect(palette.swatches.length).toBeGreaterThan(0);
      for (const swatch of palette.swatches) {
        expect(swatch.hex).toMatch(HEX_SWATCH_PATTERN);
      }

      const items = buildStarterCapsule(palette.id);
      expect(items.length).toBeGreaterThan(0);

      const ids = new Set<string>();
      for (const item of items) {
        expect(item.id.trim().length).toBeGreaterThan(0);
        expect(ids.has(item.id)).toBe(false);
        ids.add(item.id);

        expect(item.title.trim().length).toBeGreaterThan(0);
        expect(validGarmentTypes.has(item.garmentType)).toBe(true);
        expect(item.category).toBe(GARMENT_CATEGORY_BY_TYPE[item.garmentType]);
        expect(item.colorHex).toMatch(HEX_SWATCH_PATTERN);
        expect(item.status).toBe("Need");
      }
    }
  });
});
