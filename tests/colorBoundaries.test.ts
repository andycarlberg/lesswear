import { describe, expect, it } from "vitest";
import { SWATCH_CATALOG } from "@/data/swatchCatalog";
import { hexToOklab, hexToOklch, oklabDistance } from "@/lib/color";
import { resolveColorBoundarySwatches } from "@/lib/colorBoundaries";
import { getPalette } from "@/lib/seeding";
import type { ColorPalette } from "@/types/wardrobe";

const HEX_PATTERN = /^#[0-9A-F]{6}$/;

describe("resolveColorBoundarySwatches", () => {
  const lightCool = getPalette("light-cool");
  const crispCool = getPalette("crisp-cool");
  const lightWarm = getPalette("light-warm");
  const midWarm = getPalette("mid-warm");
  const deepWarm = getPalette("deep-warm");
  const crispWarm = getPalette("crisp-warm");

  it("returns [] for invalid hex inputs", () => {
    for (const invalid of ["", "navy", "#12345", "#1234567", "#GGGGGG"]) {
      expect(resolveColorBoundarySwatches(invalid, lightCool)).toEqual([]);
    }
  });

  it("normalizes surrounding whitespace and lowercase hexes consistently", () => {
    const canonical = resolveColorBoundarySwatches(
      SWATCH_CATALOG["dusty-blue"].hex,
      lightCool,
      SWATCH_CATALOG["dusty-blue"],
    );
    const messy = resolveColorBoundarySwatches(
      `  ${SWATCH_CATALOG["dusty-blue"].hex.toLowerCase()}\t`,
      lightCool,
      SWATCH_CATALOG["dusty-blue"],
    );
    expect(messy).toEqual(canonical);
  });

  it("handles near-white swatches according to stark-white cautions and swatch temperature", () => {
    const softWhiteChips = resolveColorBoundarySwatches(
      SWATCH_CATALOG["soft-white"].hex,
      lightCool,
      SWATCH_CATALOG["soft-white"],
    );
    expect(softWhiteChips.map((chip) => chip.kind)).toEqual([
      "too-stark",
      "too-warm",
    ]);
    expect(softWhiteChips[0]?.hex).toBe("#FFFFFF");

    const crispWhiteChips = resolveColorBoundarySwatches(
      SWATCH_CATALOG["crisp-white"].hex,
      crispCool,
      SWATCH_CATALOG["crisp-white"],
    );
    expect(crispWhiteChips.map((chip) => chip.kind)).toEqual(["too-warm"]);

    const creamChips = resolveColorBoundarySwatches(
      SWATCH_CATALOG.cream.hex,
      midWarm,
      SWATCH_CATALOG.cream,
    );
    expect(creamChips.map((chip) => chip.kind)).toEqual([
      "too-stark",
      "too-cool",
    ]);

    const deepWarmIvoryChips = resolveColorBoundarySwatches(
      SWATCH_CATALOG.ivory.hex,
      deepWarm,
      SWATCH_CATALOG.ivory,
    );
    expect(deepWarmIvoryChips.map((chip) => chip.kind)).toEqual([
      "too-stark",
      "too-cool",
    ]);

    const crispWarmIvoryChips = resolveColorBoundarySwatches(
      SWATCH_CATALOG.ivory.hex,
      crispWarm,
      SWATCH_CATALOG.ivory,
    );
    expect(crispWarmIvoryChips.map((chip) => chip.kind)).toEqual(["too-cool"]);

    const offWhiteChips = resolveColorBoundarySwatches(
      SWATCH_CATALOG["off-white"].hex,
      lightWarm,
      SWATCH_CATALOG["off-white"],
    );
    expect(offWhiteChips.map((chip) => chip.kind)).toEqual(["too-cool"]);
  });

  it("derives 1-2 distinct, collision-free chips for custom non-catalog hexes without catalogSwatch", () => {
    const customHexes = [
      "#000000",
      "#FFFFFF",
      "#FF0000",
      "#00FF00",
      "#0000FF",
      "#808080",
      "#123456",
      "#C3D5E5",
      "#E5E5E5",
      "#1A1A1A",
    ];

    for (const palette of [lightCool, crispCool, lightWarm, midWarm]) {
      for (const hex of customHexes) {
        const targetLab = hexToOklab(hex);
        expect(targetLab).not.toBeNull();
        if (targetLab === null) continue;

        const chips = resolveColorBoundarySwatches(hex, palette);
        expect(
          chips.length,
          `${palette.id} custom ${hex} count`,
        ).toBeGreaterThanOrEqual(1);
        expect(chips.length).toBeLessThanOrEqual(2);
        expect(new Set(chips.map((c) => c.kind)).size).toBe(chips.length);

        for (const chip of chips) {
          expect(chip.hex).toMatch(HEX_PATTERN);
          expect(chip.label.trim().length).toBeGreaterThan(0);
          expect(chip.label).not.toMatch(/#[0-9A-Fa-f]{3,6}/);
          const chipLab = hexToOklab(chip.hex);
          expect(chipLab).not.toBeNull();
          if (chipLab !== null) {
            expect(oklabDistance(targetLab, chipLab)).toBeGreaterThanOrEqual(
              0.05,
            );
            for (const swatch of palette.swatches) {
              if (swatch.hex.toUpperCase() === hex.toUpperCase()) continue;
              const swatchLab = hexToOklab(swatch.hex);
              if (swatchLab !== null) {
                expect(
                  oklabDistance(chipLab, swatchLab),
                ).toBeGreaterThanOrEqual(0.035);
              }
            }
          }
        }
      }
    }
  });

  it("nudges or falls back when primary boundary candidates collide with another palette swatch", () => {
    const baseTargetHex = SWATCH_CATALOG["dusty-blue"].hex;
    const baseChips = resolveColorBoundarySwatches(
      baseTargetHex,
      lightCool,
      SWATCH_CATALOG["dusty-blue"],
    );
    expect(baseChips.length).toBe(2);
    const primaryTooLight = baseChips.find((chip) => chip.kind === "too-light");
    expect(primaryTooLight).toBeDefined();
    if (primaryTooLight === undefined) return;

    const syntheticPalette: ColorPalette = {
      ...lightCool,
      swatches: [
        ...lightCool.swatches,
        {
          name: "Colliding Sky",
          hex: primaryTooLight.hex,
          role: "top",
        },
      ],
    };

    const resolved = resolveColorBoundarySwatches(
      baseTargetHex,
      syntheticPalette,
      SWATCH_CATALOG["dusty-blue"],
    );
    expect(resolved.length).toBeGreaterThanOrEqual(1);
    expect(resolved.length).toBeLessThanOrEqual(2);
    expect(new Set(resolved.map((c) => c.kind)).size).toBe(resolved.length);

    const targetLab = hexToOklab(baseTargetHex);
    const collidingLab = hexToOklab(primaryTooLight.hex);
    if (targetLab === null || collidingLab === null) {
      throw new Error("Expected valid OKLab colors");
    }

    for (const chip of resolved) {
      const chipLab = hexToOklab(chip.hex);
      expect(chipLab).not.toBeNull();
      if (chipLab !== null) {
        expect(oklabDistance(targetLab, chipLab)).toBeGreaterThanOrEqual(0.05);
        expect(oklabDistance(collidingLab, chipLab)).toBeGreaterThanOrEqual(
          0.035,
        );
      }
    }

    // The nudged too-light chip should differ from the colliding swatch.
    const nudgedTooLight = resolved.find((chip) => chip.kind === "too-light");
    if (nudgedTooLight !== undefined) {
      expect(nudgedTooLight.hex).not.toBe(primaryTooLight.hex);
      const nudgedLch = hexToOklch(nudgedTooLight.hex);
      expect(nudgedLch?.L).toBeGreaterThanOrEqual(0.8);
    }
  });

  it("prioritizes temperature drift ahead of too-bright for low-chroma swatches and never emits too-dark for black", () => {
    const lightGrayChips = resolveColorBoundarySwatches(
      SWATCH_CATALOG["light-gray"].hex,
      lightCool,
      SWATCH_CATALOG["light-gray"],
    );
    expect(lightGrayChips.map((chip) => chip.kind)).toEqual([
      "too-light",
      "too-warm",
    ]);

    const blackChips = resolveColorBoundarySwatches(
      SWATCH_CATALOG.black.hex,
      crispCool,
      SWATCH_CATALOG.black,
    );
    expect(blackChips.length).toBeGreaterThanOrEqual(1);
    expect(blackChips.some((chip) => chip.kind === "too-dark")).toBe(false);
  });
});
