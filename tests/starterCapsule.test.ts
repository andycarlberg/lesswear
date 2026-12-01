import { describe, expect, it } from "vitest";
import {
  DEFAULT_PALETTE_ID,
  getPalette,
  PALETTES,
  PALETTES_BY_ID,
} from "../src/data/palettes";
import { buildStarterCapsule } from "../src/data/starterCapsule";
import {
  GARMENT_CATEGORIES,
  GARMENT_CATEGORY_BY_TYPE,
  GARMENT_TYPES,
  PALETTE_IDS,
  SEASONS,
} from "../src/types/wardrobe";

const HEX_COLOR_PATTERN = /^#[0-9A-Fa-f]{6}$/;

describe("palettes", () => {
  it("exports all four palettes with consistent lookup helpers", () => {
    expect(DEFAULT_PALETTE_ID).toBe("cool-neutral");
    expect(PALETTES).toHaveLength(PALETTE_IDS.length);

    for (const paletteId of PALETTE_IDS) {
      const palette = getPalette(paletteId);
      expect(palette).toBe(PALETTES_BY_ID[paletteId]);
      expect(PALETTES).toContain(palette);
      expect(palette.id).toBe(paletteId);
      expect(palette.name.trim().length).toBeGreaterThan(0);
      expect(palette.subtitle.trim().length).toBeGreaterThan(0);
    }
  });

  it("defines anchors, topsAndLayers, accents, avoid, and matching swatches for every palette", () => {
    for (const palette of PALETTES) {
      expect(palette.anchors.length).toBeGreaterThan(0);
      expect(palette.topsAndLayers.length).toBeGreaterThan(0);
      expect(palette.accents.length).toBeGreaterThan(0);
      expect(palette.avoid.length).toBeGreaterThan(0);

      const expectedSwatchCount =
        palette.anchors.length +
        palette.topsAndLayers.length +
        palette.accents.length;
      expect(palette.swatches).toHaveLength(expectedSwatchCount);

      const swatchByName = new Map(
        palette.swatches.map((swatch) => [swatch.name, swatch]),
      );
      expect(swatchByName.size).toBe(expectedSwatchCount);

      for (const anchor of palette.anchors) {
        expect(swatchByName.get(anchor)?.role).toBe("anchor");
      }
      for (const top of palette.topsAndLayers) {
        expect(swatchByName.get(top)?.role).toBe("top");
      }
      for (const accent of palette.accents) {
        expect(swatchByName.get(accent)?.role).toBe("accent");
      }
      for (const swatch of palette.swatches) {
        expect(swatch.hex).toMatch(HEX_COLOR_PATTERN);
      }
      for (const avoidEntry of palette.avoid) {
        expect(avoidEntry.label.trim().length).toBeGreaterThan(0);
        expect(avoidEntry.sampleHexes.length).toBeGreaterThanOrEqual(1);
        expect(avoidEntry.sampleHexes.length).toBeLessThanOrEqual(3);
        for (const hex of avoidEntry.sampleHexes) {
          expect(hex).toMatch(HEX_COLOR_PATTERN);
        }
      }
    }
  });
});

describe("buildStarterCapsule", () => {
  it.each(PALETTE_IDS)(
    "builds a balanced 3-season Need capsule for palette %s",
    (paletteId) => {
      const palette = getPalette(paletteId);
      const swatchHexByName = new Map(
        palette.swatches.map((swatch) => [swatch.name, swatch.hex]),
      );
      const swatchRoleByName = new Map(
        palette.swatches.map((swatch) => [swatch.name, swatch.role]),
      );

      const items = buildStarterCapsule(paletteId);
      const secondRun = buildStarterCapsule(paletteId);

      expect(items).toEqual(secondRun);
      expect(items.length).toBeGreaterThanOrEqual(24);
      expect(items.length).toBeLessThanOrEqual(32);

      const ids = new Set(items.map((item) => item.id));
      expect(ids.size).toBe(items.length);

      const categories = new Set(items.map((item) => item.category));
      for (const category of GARMENT_CATEGORIES) {
        expect(categories.has(category)).toBe(true);
      }

      const seasons = new Set(items.map((item) => item.season));
      for (const season of SEASONS) {
        expect(seasons.has(season)).toBe(true);
      }

      const garmentTypes = new Set(items.map((item) => item.garmentType));
      for (const garmentType of GARMENT_TYPES) {
        expect(garmentTypes.has(garmentType)).toBe(true);
      }

      const usedRoles = new Set<string>();

      for (const item of items) {
        expect(item.status).toBe("Need");
        expect(item.category).toBe(GARMENT_CATEGORY_BY_TYPE[item.garmentType]);
        expect(item.colorHex).toMatch(HEX_COLOR_PATTERN);
        expect(swatchHexByName.get(item.colorName)).toBe(item.colorHex);
        expect(item.title).toContain(item.colorName);
        expect(item.notes.trim().length).toBeGreaterThan(0);
        expect(item.title.toLowerCase()).not.toContain("30 pieces");
        expect(item.notes.toLowerCase()).not.toContain("30 pieces");

        const role = swatchRoleByName.get(item.colorName);
        expect(role).toBeDefined();
        if (role) {
          usedRoles.add(role);
        }
      }

      expect(usedRoles).toEqual(new Set(["anchor", "top", "accent"]));
    },
  );
});
