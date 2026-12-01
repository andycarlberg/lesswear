import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  GARMENT_CATEGORIES,
  GARMENT_CATEGORY_BY_TYPE,
  GARMENT_LABEL_BY_TYPE,
  GARMENT_TYPES,
} from "../src/types/wardrobe";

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
