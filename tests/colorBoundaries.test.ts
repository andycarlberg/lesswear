import { describe, expect, it } from "vitest";
import { SWATCH_CATALOG } from "@/data/swatchCatalog";
import { hexToOklab, hexToOklch, oklabDistance } from "@/lib/color";
import {
  type ColorBoundaryGarmentContext,
  resolveColorAcceptableRange,
  resolveColorBoundarySwatches,
} from "@/lib/colorBoundaries";
import {
  CATALOG_SWATCH_BY_ID,
  CATALOG_SWATCH_ID_BY_HEX,
  getPalette,
  PALETTES,
  resolvePalette,
} from "@/lib/seeding";
import {
  COLOR_APPETITES,
  type ColorPalette,
  type GarmentType,
  PALETTE_HARMONIES,
  PALETTE_IDS,
  PALETTE_VIBRANCIES,
  WARDROBE_TRACKS,
} from "@/types/wardrobe";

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

  it("preserves perceptual boundary direction after gamut mapping for saturated custom targets", () => {
    const saturatedTargets = [
      "#0000FF",
      "#FF0000",
      "#00FF00",
      "#FFFF00",
      "#00FFFF",
      "#FF00FF",
    ];

    const blueLightWarm = resolveColorBoundarySwatches("#0000FF", lightWarm);
    expect(blueLightWarm.length).toBeGreaterThanOrEqual(1);
    expect(blueLightWarm.length).toBeLessThanOrEqual(2);
    expect(blueLightWarm.some((chip) => chip.kind === "too-cool")).toBe(false);

    const violations: string[] = [];
    for (const palette of PALETTES) {
      for (const hex of saturatedTargets) {
        const targetLab = hexToOklab(hex);
        if (targetLab === null) {
          throw new Error(`Expected valid OKLab for ${hex}`);
        }
        const chips = resolveColorBoundarySwatches(hex, palette);
        if (chips.length < 1 || chips.length > 2) {
          violations.push(
            `${palette.id} ${hex}: expected 1-2 chips, got ${chips.length}`,
          );
          continue;
        }
        for (const chip of chips) {
          const chipLab = hexToOklab(chip.hex);
          if (chipLab === null) {
            violations.push(`${palette.id} ${hex}: invalid chip ${chip.hex}`);
            continue;
          }
          const dL = chipLab.L - targetLab.L;
          const db = chipLab.b - targetLab.b;
          const targetC = Math.hypot(targetLab.a, targetLab.b);
          const chipC = Math.hypot(chipLab.a, chipLab.b);
          const directionOk =
            chip.kind === "too-light" || chip.kind === "too-stark"
              ? dL > 0
              : chip.kind === "too-dark"
                ? dL < 0
                : chip.kind === "too-bright"
                  ? chipC > targetC
                  : chip.kind === "too-warm"
                    ? db >= 0.01
                    : chip.kind === "too-cool"
                      ? db <= -0.01
                      : false;
          if (!directionOk) {
            violations.push(
              `${palette.id} ${hex} -> ${chip.kind} (${chip.hex}): reversed/collapsed direction (dL=${dL.toFixed(4)}, db=${db.toFixed(4)}, dC=${(chipC - targetC).toFixed(4)})`,
            );
          }
        }
      }
    }

    expect(violations, violations.join("\n")).toEqual([]);
  });

  it("falls back to non-colliding light counters for near-black custom targets across all 8 palettes and 288 mood combinations", () => {
    const darkTargets = ["#001111", "#050A0A", "#110800"];
    const violations: string[] = [];

    const checkPalette = (palette: ColorPalette, labelPrefix: string): void => {
      for (const hex of darkTargets) {
        const targetLab = hexToOklab(hex);
        if (targetLab === null) {
          throw new Error(`Expected valid OKLab for ${hex}`);
        }
        const chips = resolveColorBoundarySwatches(hex, palette);
        if (chips.length < 1 || chips.length > 2) {
          violations.push(
            `${labelPrefix} ${hex}: expected 1-2 chips, got ${chips.length}`,
          );
          continue;
        }
        for (const chip of chips) {
          if (chip.kind === "too-dark") {
            violations.push(
              `${labelPrefix} ${hex}: must not emit too-dark (${chip.hex})`,
            );
          }
          const chipLab = hexToOklab(chip.hex);
          if (chipLab === null) {
            violations.push(`${labelPrefix} ${hex}: invalid chip ${chip.hex}`);
            continue;
          }
          const targetDistance = oklabDistance(targetLab, chipLab);
          if (targetDistance < 0.05) {
            violations.push(
              `${labelPrefix} ${hex} -> ${chip.kind} (${chip.hex}): distance ${targetDistance.toFixed(4)} < 0.05`,
            );
          }
          const dL = chipLab.L - targetLab.L;
          const db = chipLab.b - targetLab.b;
          const targetC = Math.hypot(targetLab.a, targetLab.b);
          const chipC = Math.hypot(chipLab.a, chipLab.b);
          const directionOk =
            chip.kind === "too-light" || chip.kind === "too-stark"
              ? dL > 0
              : chip.kind === "too-bright"
                ? chipC > targetC
                : chip.kind === "too-warm"
                  ? db >= 0.01
                  : chip.kind === "too-cool"
                    ? db <= -0.01
                    : false;
          if (!directionOk) {
            violations.push(
              `${labelPrefix} ${hex} -> ${chip.kind} (${chip.hex}): reversed/collapsed direction`,
            );
          }
          for (const swatch of palette.swatches) {
            if (swatch.hex.toUpperCase() === hex.toUpperCase()) continue;
            const swatchLab = hexToOklab(swatch.hex);
            if (swatchLab !== null) {
              const collisionDistance = oklabDistance(chipLab, swatchLab);
              if (collisionDistance < 0.035) {
                violations.push(
                  `${labelPrefix} ${hex} -> ${chip.kind} (${chip.hex}) collides with ${swatch.name} (${swatch.hex}) at ${collisionDistance.toFixed(4)}`,
                );
              }
            }
          }
        }
      }
    };

    for (const palette of PALETTES) {
      checkPalette(palette, `base:${palette.id}`);
    }

    let combinations = 0;
    for (const paletteId of PALETTE_IDS) {
      for (const appetite of COLOR_APPETITES) {
        for (const vibrancy of PALETTE_VIBRANCIES) {
          for (const harmony of PALETTE_HARMONIES) {
            combinations += 1;
            checkPalette(
              resolvePalette(paletteId, appetite, { vibrancy, harmony }),
              `${paletteId}/${appetite}/${vibrancy}/${harmony}`,
            );
          }
        }
      }
    }

    expect(combinations).toBe(288);
    expect(violations, violations.join("\n")).toEqual([]);
  });

  it("keeps light-cool basics in the established lightness band with dusty-blue strictly below L=0.86 and muted dark-neutral warm drift", () => {
    const dustyBlue = SWATCH_CATALOG["dusty-blue"];
    const dustyChips = resolveColorBoundarySwatches(
      dustyBlue.hex,
      lightCool,
      dustyBlue,
    );
    const dustyTooLight = dustyChips.find((chip) => chip.kind === "too-light");
    expect(dustyTooLight).toBeDefined();
    const dustyTooLightL =
      dustyTooLight !== undefined
        ? hexToOklch(dustyTooLight.hex)?.L
        : undefined;
    expect(dustyTooLightL).toBeGreaterThanOrEqual(0.8);
    expect(dustyTooLightL).toBeLessThan(0.86);
    const iceBlueL = hexToOklch(SWATCH_CATALOG["ice-blue"].hex)?.L;
    expect(iceBlueL).toBeGreaterThan(0.86);

    for (const id of [
      "light-gray",
      "charcoal",
      "pewter",
      "slate-blue",
    ] as const) {
      const swatch = SWATCH_CATALOG[id];
      const targetL = hexToOklch(swatch.hex)?.L;
      expect(targetL).toBeDefined();
      if (targetL === undefined) continue;
      const chips = resolveColorBoundarySwatches(swatch.hex, lightCool, swatch);
      const lightnessChip = chips.find(
        (chip) => chip.kind === "too-light" || chip.kind === "too-dark",
      );
      expect(lightnessChip, `${id} lightness chip`).toBeDefined();
      const chipL =
        lightnessChip !== undefined
          ? hexToOklch(lightnessChip.hex)?.L
          : undefined;
      expect(chipL, `${id} lightness value`).toBeDefined();
      if (chipL !== undefined) {
        expect(Math.abs(chipL - targetL), `${id} |dL|`).toBeGreaterThanOrEqual(
          0.135,
        );
      }
    }

    for (const [id, palette] of [
      ["charcoal", lightCool],
      ["black", crispCool],
    ] as const) {
      const swatch = SWATCH_CATALOG[id];
      const chips = resolveColorBoundarySwatches(swatch.hex, palette, swatch);
      const tooWarm = chips.find((chip) => chip.kind === "too-warm");
      expect(tooWarm, `${palette.id} ${id} too-warm`).toBeDefined();
      const tooWarmC =
        tooWarm !== undefined ? hexToOklch(tooWarm.hex)?.C : undefined;
      expect(tooWarmC, `${palette.id} ${id} too-warm chroma`).toBeLessThan(
        0.04,
      );
    }
  });

  it("defaults to severity avoid when garmentContext is omitted and softens too-stark to caution only on finish-mitigated garments", () => {
    const omitted = resolveColorBoundarySwatches(
      SWATCH_CATALOG["soft-white"].hex,
      lightCool,
      SWATCH_CATALOG["soft-white"],
    );
    expect(omitted.map((chip) => [chip.kind, chip.severity])).toEqual([
      ["too-stark", "avoid"],
      ["too-warm", "avoid"],
    ]);
    expect(omitted[0]?.fallbackCue).toBeUndefined();

    const starkCautionPalettes = [
      {
        id: "mid-cool" as const,
        swatchId: "soft-white" as const,
        hardKind: "too-warm" as const,
      },
      {
        id: "light-cool" as const,
        swatchId: "soft-white" as const,
        hardKind: "too-warm" as const,
      },
      {
        id: "deep-cool" as const,
        swatchId: "soft-white" as const,
        hardKind: "too-warm" as const,
      },
      {
        id: "mid-warm" as const,
        swatchId: "cream" as const,
        hardKind: "too-cool" as const,
      },
      {
        id: "deep-warm" as const,
        swatchId: "ivory" as const,
        hardKind: "too-cool" as const,
      },
    ];
    const mitigatedGarments: readonly GarmentType[] = [
      "short-sleeve-shirt",
      "button-down",
      "crewneck-tee",
      "long-sleeve-tee",
      "tank-top",
      "knit-top",
      "polo",
      "dress-shirt",
      "pocket-square",
      "sneakers",
    ];
    const nonMitigatedGarments: readonly GarmentType[] = [
      "sweater",
      "cardigan",
      "coat",
      "suit",
      "blazer",
      "trousers",
      "blouse",
      "day-dress",
      "tie",
    ];

    const violations: string[] = [];
    for (const entry of starkCautionPalettes) {
      const palette = getPalette(entry.id);
      const swatch = SWATCH_CATALOG[entry.swatchId];
      for (const track of WARDROBE_TRACKS) {
        for (const garmentType of mitigatedGarments) {
          const chips = resolveColorBoundarySwatches(
            swatch.hex,
            palette,
            swatch,
            { garmentType, track },
          );
          const stark = chips.find((chip) => chip.kind === "too-stark");
          const hard = chips.find((chip) => chip.kind === entry.hardKind);
          if (
            stark === undefined ||
            stark.severity !== "caution" ||
            stark.label !== "Stark · matte OK" ||
            stark.fallbackCue === undefined ||
            stark.fallbackCue.trim().length === 0 ||
            /#[0-9A-Fa-f]{3,6}/.test(stark.fallbackCue)
          ) {
            violations.push(
              `${entry.id}/${track}/${garmentType}: expected caution stark chip with cue, got ${JSON.stringify(stark)}`,
            );
          }
          if (hard === undefined || hard.severity !== "avoid") {
            violations.push(
              `${entry.id}/${track}/${garmentType}: expected ${entry.hardKind} avoid, got ${JSON.stringify(hard)}`,
            );
          }
        }
        for (const garmentType of nonMitigatedGarments) {
          const chips = resolveColorBoundarySwatches(
            swatch.hex,
            palette,
            swatch,
            { garmentType, track },
          );
          const stark = chips.find((chip) => chip.kind === "too-stark");
          if (
            stark === undefined ||
            stark.severity !== "avoid" ||
            stark.label !== "Too stark" ||
            stark.fallbackCue !== undefined
          ) {
            violations.push(
              `${entry.id}/${track}/${garmentType}: expected hard-avoid stark chip, got ${JSON.stringify(stark)}`,
            );
          }
        }
      }
    }
    expect(violations, violations.join("\n")).toEqual([]);
  });

  it("reflects explicit finish overrides in sneaker caution fallbackCue while staying hex-free", () => {
    const defaultSneakers = resolveColorBoundarySwatches(
      SWATCH_CATALOG["soft-white"].hex,
      lightCool,
      SWATCH_CATALOG["soft-white"],
      { garmentType: "sneakers", track: "menswear" },
    );
    expect(defaultSneakers[0]?.fallbackCue).toBe(
      "White works in matte leather, suede, or canvas.",
    );

    const suedeSneakers = resolveColorBoundarySwatches(
      SWATCH_CATALOG["soft-white"].hex,
      lightCool,
      SWATCH_CATALOG["soft-white"],
      { garmentType: "sneakers", track: "menswear", finish: "suede" },
    );
    expect(suedeSneakers[0]?.severity).toBe("caution");
    expect(suedeSneakers[0]?.fallbackCue).toBe(
      "White works in matte or brushed finishes — Brushed white suede trainer upper.",
    );
    expect(suedeSneakers[0]?.fallbackCue).not.toMatch(/#[0-9A-Fa-f]{3,6}/);

    const textileSneakers = resolveColorBoundarySwatches(
      SWATCH_CATALOG["soft-white"].hex,
      lightCool,
      SWATCH_CATALOG["soft-white"],
      { garmentType: "sneakers", track: "menswear", finish: "textile" },
    );
    expect(textileSneakers[0]?.severity).toBe("caution");
    expect(textileSneakers[0]?.fallbackCue).toBe(
      "White works in matte or brushed finishes — Matte white breathable mesh or canvas trainer upper.",
    );
    expect(textileSneakers[0]?.fallbackCue).not.toMatch(/#[0-9A-Fa-f]{3,6}/);
  });

  it("computes resolveColorAcceptableRange cleanly for invalid hexes, extremes, and representative palette swatches", () => {
    expect(resolveColorAcceptableRange("invalid", lightCool, [])).toBeNull();
    expect(resolveColorAcceptableRange("#12345", lightCool, [])).toBeNull();

    const whiteChips = resolveColorBoundarySwatches("#FFFFFF", lightCool);
    const whiteRange = resolveColorAcceptableRange(
      "#FFFFFF",
      lightCool,
      whiteChips,
    );
    expect(whiteRange?.targetHex).toBe("#FFFFFF");
    expect(whiteRange?.lighterHex).toBeNull();
    expect(whiteRange?.darkerHex).toMatch(HEX_PATTERN);

    const blackChips = resolveColorBoundarySwatches("#000000", crispCool);
    const blackRange = resolveColorAcceptableRange(
      "#000000",
      crispCool,
      blackChips,
    );
    expect(blackRange?.targetHex).toBe("#000000");
    expect(blackRange?.darkerHex).toBeNull();

    for (const hex of ["#FF0000", "#0000FF"]) {
      const chips = resolveColorBoundarySwatches(hex, lightCool);
      const range = resolveColorAcceptableRange(hex, lightCool, chips);
      expect(range?.targetHex).toBe(hex);
      const targetLab = hexToOklab(hex);
      if (targetLab === null) continue;
      for (const sideHex of [range?.lighterHex, range?.darkerHex]) {
        if (sideHex == null) continue;
        expect(sideHex).toMatch(HEX_PATTERN);
        const sideLab = hexToOklab(sideHex);
        expect(sideLab).not.toBeNull();
        if (sideLab === null) continue;
        const distTarget = oklabDistance(sideLab, targetLab);
        for (const chip of chips) {
          const boundLab = hexToOklab(chip.hex);
          if (boundLab === null) continue;
          const distBound = oklabDistance(sideLab, boundLab);
          expect(distTarget).toBeLessThan(distBound);
          expect(distBound).toBeGreaterThanOrEqual(0.025);
        }
      }
    }

    const samplePairs = [
      ["light-cool", "soft-white"],
      ["light-cool", "white"],
      ["crisp-cool", "crisp-white"],
      ["light-warm", "off-white"],
      ["mid-warm", "cream"],
      ["deep-warm", "ivory"],
      ["light-cool", "charcoal"],
      ["light-cool", "dark-brown"],
      ["crisp-cool", "black"],
      ["deep-warm", "espresso"],
      ["light-cool", "dusty-blue"],
      ["light-warm", "sand"],
      ["light-warm", "oatmeal"],
    ] as const;

    for (const [paletteId, swatchId] of samplePairs) {
      const palette = getPalette(paletteId);
      const swatch = SWATCH_CATALOG[swatchId];
      const chips = resolveColorBoundarySwatches(swatch.hex, palette, swatch);
      const range = resolveColorAcceptableRange(swatch.hex, palette, chips);
      expect(range, `${paletteId} ${swatchId}`).not.toBeNull();
      expect(range?.lighterHex, `${paletteId} ${swatchId} lighter`).toMatch(
        HEX_PATTERN,
      );
      expect(range?.darkerHex, `${paletteId} ${swatchId} darker`).toMatch(
        HEX_PATTERN,
      );
      const targetLch = hexToOklch(swatch.hex);
      const lighterLch =
        range?.lighterHex != null ? hexToOklch(range.lighterHex) : null;
      const darkerLch =
        range?.darkerHex != null ? hexToOklch(range.darkerHex) : null;
      if (targetLch && lighterLch && darkerLch) {
        expect(darkerLch.L).toBeLessThan(targetLch.L);
        expect(lighterLch.L).toBeGreaterThan(targetLch.L);
        expect(lighterLch.L - targetLch.L).toBeGreaterThanOrEqual(0.015);
        expect(targetLch.L - darkerLch.L).toBeGreaterThanOrEqual(0.015);
      }
      if (
        paletteId === "light-cool" ||
        paletteId === "mid-warm" ||
        paletteId === "deep-warm"
      ) {
        expect(range?.lighterHex).not.toBe("#FFFFFF");
      }
    }
  });

  it("enforces stark-white clearance on stark-white-caution palettes even when too-stark is omitted", () => {
    const whiteLab = hexToOklab("#FFFFFF");
    expect(whiteLab).not.toBeNull();
    if (whiteLab === null) return;

    const nearWhiteGrayChips = resolveColorBoundarySwatches(
      "#F2F2F2",
      lightCool,
    );
    expect(nearWhiteGrayChips.some((chip) => chip.kind === "too-stark")).toBe(
      false,
    );
    const nearWhiteGrayRange = resolveColorAcceptableRange(
      "#F2F2F2",
      lightCool,
      nearWhiteGrayChips,
    );
    expect(nearWhiteGrayRange?.lighterHex).toBeNull();
    expect(nearWhiteGrayRange?.darkerHex).toMatch(HEX_PATTERN);

    const whiteStandInChips = resolveColorBoundarySwatches(
      SWATCH_CATALOG.white.hex,
      lightCool,
      SWATCH_CATALOG.white,
    );
    expect(whiteStandInChips.some((chip) => chip.kind === "too-stark")).toBe(
      false,
    );
    const whiteStandInRange = resolveColorAcceptableRange(
      SWATCH_CATALOG.white.hex,
      lightCool,
      whiteStandInChips,
    );
    expect(whiteStandInRange?.lighterHex).toMatch(HEX_PATTERN);
    const lighterLab =
      whiteStandInRange?.lighterHex != null
        ? hexToOklab(whiteStandInRange.lighterHex)
        : null;
    expect(lighterLab).not.toBeNull();
    if (lighterLab !== null) {
      expect(oklabDistance(lighterLab, whiteLab)).toBeGreaterThanOrEqual(0.025);
    }

    const pureWhiteChips = resolveColorBoundarySwatches("#FFFFFF", lightCool);
    const pureWhiteRange = resolveColorAcceptableRange(
      "#FFFFFF",
      lightCool,
      pureWhiteChips,
    );
    expect(pureWhiteRange?.lighterHex).toBeNull();
    expect(pureWhiteRange?.darkerHex).toMatch(HEX_PATTERN);
  });

  it("caps chroma loss after gamut mapping by trying smaller lightness steps or omitting unstable flanks", () => {
    const vividLightWarm = resolvePalette("light-warm", "balanced", {
      vibrancy: "vivid",
    });
    const vividMidCool = resolvePalette("mid-cool", "balanced", {
      vibrancy: "vivid",
    });

    for (const [palette, swatchId] of [
      [vividLightWarm, "bright-tangerine"],
      [vividMidCool, "electric-blue"],
    ] as const) {
      const swatch = SWATCH_CATALOG[swatchId];
      const targetLch = hexToOklch(swatch.hex);
      expect(targetLch).not.toBeNull();
      if (targetLch === null) continue;
      const chips = resolveColorBoundarySwatches(swatch.hex, palette, swatch);
      const range = resolveColorAcceptableRange(swatch.hex, palette, chips);
      expect(range?.lighterHex, `${palette.id} ${swatchId} lighter`).toMatch(
        HEX_PATTERN,
      );
      expect(range?.darkerHex, `${palette.id} ${swatchId} darker`).toMatch(
        HEX_PATTERN,
      );
      for (const sideHex of [range?.lighterHex, range?.darkerHex]) {
        if (sideHex == null) continue;
        const sideLch = hexToOklch(sideHex);
        expect(sideLch).not.toBeNull();
        if (sideLch !== null) {
          expect(targetLch.C - sideLch.C).toBeLessThanOrEqual(0.015);
        }
      }
    }

    const greenTarget = hexToOklch("#00FF00");
    expect(greenTarget).not.toBeNull();
    const greenChips = resolveColorBoundarySwatches("#00FF00", lightCool);
    const greenRange = resolveColorAcceptableRange(
      "#00FF00",
      lightCool,
      greenChips,
    );
    expect(greenRange?.lighterHex).toBeNull();
    expect(greenRange?.darkerHex).toMatch(HEX_PATTERN);
    const greenDarker =
      greenRange?.darkerHex != null ? hexToOklch(greenRange.darkerHex) : null;
    if (greenTarget !== null && greenDarker !== null) {
      expect(greenTarget.C - greenDarker.C).toBeLessThanOrEqual(0.015);
    }
  });
});

describe("away-from-face boundary reservations (#229)", () => {
  const AWAY_GARMENT_TYPES = [
    "chinos",
    "jeans",
    "trousers",
    "sneakers",
    "joggers",
  ] as const satisfies readonly GarmentType[];
  const NEAR_FACE_GARMENT_TYPES = [
    "crewneck-tee",
    "sweater",
    "button-down",
  ] as const satisfies readonly GarmentType[];
  const MOOD_SAMPLE = [
    { vibrancy: "muted", harmony: "tonal" },
    { vibrancy: "rich", harmony: "contrast" },
  ] as const;
  // Mirrors the unexported colorBoundaries constants so the zone predicates
  // stay independently recomputed instead of sharing the implementation's
  // notion of a clash zone.
  const STARK_ZONE_MIN_L = 0.9;
  const STARK_ZONE_MAX_C = 0.03;
  const NEAR_BLACK_ZONE_MAX_L = 0.24;
  const BLACK_CAUTION_MAX_L = 0.2;
  const WIDENED_DL = 0.14;
  const LIGHT_CEILING_L = 0.88;

  const buildSweepPalettes = (): Array<{
    label: string;
    palette: ColorPalette;
    track: (typeof WARDROBE_TRACKS)[number];
  }> => {
    const entries: Array<{
      label: string;
      palette: ColorPalette;
      track: (typeof WARDROBE_TRACKS)[number];
    }> = [];
    for (const id of PALETTE_IDS) {
      for (const track of WARDROBE_TRACKS) {
        entries.push({
          label: `${id}/${track}/default`,
          palette: resolvePalette(id, "balanced", undefined, track),
          track,
        });
        for (const mood of MOOD_SAMPLE) {
          entries.push({
            label: `${id}/${track}/${mood.vibrancy}/${mood.harmony}`,
            palette: resolvePalette(
              id,
              "balanced",
              { vibrancy: mood.vibrancy, harmony: mood.harmony },
              track,
            ),
            track,
          });
        }
      }
    }
    return entries;
  };

  const hasStarkWhiteCautionIn = (palette: ColorPalette): boolean =>
    palette.contrastCautions.some(
      (entry) =>
        entry.swatchNames?.some(
          (name) => name === "White" || name === "Crisp White",
        ) === true ||
        entry.sampleHexes.some((hex) => hex.trim().toUpperCase() === "#FFFFFF"),
    );

  const hasNearBlackCautionIn = (palette: ColorPalette): boolean =>
    palette.contrastCautions.some((entry) =>
      entry.sampleHexes.some((hex) => {
        const lab = hexToOklab(hex);
        return lab !== null && lab.L <= BLACK_CAUTION_MAX_L;
      }),
    );

  const chipLab = (hex: string) => {
    const lab = hexToOklab(hex);
    if (lab === null) {
      throw new Error(`invalid swatch hex ${hex}`);
    }
    return lab;
  };

  it("pins the issue example: light-cool menswear Taupe chinos renders a single Too warm Skip with the widened In-zone range", () => {
    const lightCool = resolvePalette(
      "light-cool",
      "balanced",
      undefined,
      "menswear",
    );
    const taupe = SWATCH_CATALOG.taupe;
    const awayContext: ColorBoundaryGarmentContext = {
      garmentType: "chinos",
      track: "menswear",
    };
    const chips = resolveColorBoundarySwatches(
      taupe.hex,
      lightCool,
      taupe,
      awayContext,
    );
    expect(chips).toEqual([
      {
        kind: "too-warm",
        severity: "avoid",
        label: "Too warm",
        hex: "#97703F",
      },
    ]);
    const range = resolveColorAcceptableRange(
      taupe.hex,
      lightCool,
      chips,
      awayContext,
    );
    expect(range).toEqual({
      lighterHex: "#AEA094",
      targetHex: "#83766B",
      darkerHex: "#5B4E44",
    });

    // The same taupe hex face-framing (sweater) keeps the pre-change output.
    const nearContext: ColorBoundaryGarmentContext = {
      garmentType: "sweater",
      track: "menswear",
    };
    const nearChips = resolveColorBoundarySwatches(
      taupe.hex,
      lightCool,
      taupe,
      nearContext,
    );
    expect(nearChips.map((chip) => chip.kind)).toEqual([
      "too-light",
      "too-warm",
    ]);
    expect(
      resolveColorAcceptableRange(taupe.hex, lightCool, nearChips, nearContext),
    ).toEqual({
      lighterHex: "#92857A",
      targetHex: "#83766B",
      darkerHex: "#74685D",
    });
  });

  it("sweeps every palette, mood sample, track, swatch, and away garment for zone-legal chips and widened-range properties", () => {
    const sweepPalettes = buildSweepPalettes();
    const expectedCombinations =
      sweepPalettes.reduce(
        (sum, { palette }) => sum + palette.swatches.length,
        0,
      ) * AWAY_GARMENT_TYPES.length;
    const violations: string[] = [];
    let combinations = 0;
    for (const { label, palette, track } of sweepPalettes) {
      const starkCaution = hasStarkWhiteCautionIn(palette);
      const blackCaution = hasNearBlackCautionIn(palette);
      const cautionAvoidLabs: NonNullable<ReturnType<typeof hexToOklab>>[] = [];
      for (const entry of [...palette.avoid, ...palette.contrastCautions]) {
        for (const hex of entry.sampleHexes) {
          const lab = hexToOklab(hex);
          if (lab !== null) {
            cautionAvoidLabs.push(lab);
          }
        }
      }
      for (const swatch of palette.swatches) {
        const targetLab = hexToOklab(swatch.hex);
        if (targetLab === null) {
          violations.push(`${label} ${swatch.name}: invalid hex ${swatch.hex}`);
          continue;
        }
        const normalizedTarget = swatch.hex.trim().toUpperCase();
        const paletteLabs: NonNullable<ReturnType<typeof hexToOklab>>[] = [];
        for (const other of palette.swatches) {
          if (other.hex.trim().toUpperCase() === normalizedTarget) {
            continue;
          }
          const lab = hexToOklab(other.hex);
          if (lab !== null) {
            paletteLabs.push(lab);
          }
        }
        const catalogId = CATALOG_SWATCH_ID_BY_HEX.get(normalizedTarget);
        const catalogSwatch =
          catalogId !== undefined
            ? CATALOG_SWATCH_BY_ID.get(catalogId)
            : undefined;
        const contextlessChips = resolveColorBoundarySwatches(
          swatch.hex,
          palette,
          catalogSwatch,
        );
        const contextlessRange = resolveColorAcceptableRange(
          swatch.hex,
          palette,
          contextlessChips,
        );

        for (const garmentType of AWAY_GARMENT_TYPES) {
          combinations += 1;
          const context: ColorBoundaryGarmentContext = { garmentType, track };
          const chips = resolveColorBoundarySwatches(
            swatch.hex,
            palette,
            catalogSwatch,
            context,
          );
          const chipsAgain = resolveColorBoundarySwatches(
            swatch.hex,
            palette,
            catalogSwatch,
            context,
          );
          if (JSON.stringify(chipsAgain) !== JSON.stringify(chips)) {
            violations.push(
              `${label} ${swatch.name}/${garmentType}: chips not stable across calls`,
            );
          }
          if (chips.length < 1 || chips.length > 2) {
            violations.push(
              `${label} ${swatch.name}/${garmentType}: expected 1-2 chips, got ${chips.length}`,
            );
            continue;
          }
          const seenKinds = new Set<string>();
          for (const chip of chips) {
            if (seenKinds.has(chip.kind)) {
              violations.push(
                `${label} ${swatch.name}/${garmentType}: duplicate kind ${chip.kind}`,
              );
            }
            seenKinds.add(chip.kind);
            const lab = chipLab(chip.hex);
            const chroma = Math.hypot(lab.a, lab.b);
            if (
              chip.kind === "too-light" &&
              !(
                (lab.L >= STARK_ZONE_MIN_L &&
                  chroma < STARK_ZONE_MAX_C &&
                  starkCaution) ||
                // Last-resort stepped fallbacks (|dL| >= 0.30) are never
                // suppressed — the 1-2 chip guarantee outranks the zone rule.
                Math.abs(lab.L - targetLab.L) >= 0.3
              )
            ) {
              violations.push(
                `${label} ${swatch.name}/${garmentType}: too-light ${chip.hex} (L=${lab.L.toFixed(3)}, C=${chroma.toFixed(3)}) outside stark clash zone`,
              );
            }
            if (
              chip.kind === "too-dark" &&
              !(
                (lab.L <= NEAR_BLACK_ZONE_MAX_L && blackCaution) ||
                Math.abs(lab.L - targetLab.L) >= 0.3
              )
            ) {
              violations.push(
                `${label} ${swatch.name}/${garmentType}: too-dark ${chip.hex} (L=${lab.L.toFixed(3)}) outside near-black clash zone`,
              );
            }
            if (oklabDistance(targetLab, lab) < 0.05) {
              violations.push(
                `${label} ${swatch.name}/${garmentType}: ${chip.kind} chip ${chip.hex} closer than 0.05 to target`,
              );
            }
          }
          const range = resolveColorAcceptableRange(
            swatch.hex,
            palette,
            chips,
            context,
          );
          const rangeAgain = resolveColorAcceptableRange(
            swatch.hex,
            palette,
            chips,
            context,
          );
          if (JSON.stringify(rangeAgain) !== JSON.stringify(range)) {
            violations.push(
              `${label} ${swatch.name}/${garmentType}: range not stable across calls`,
            );
          }
          if (range === null || contextlessRange === null) {
            violations.push(
              `${label} ${swatch.name}/${garmentType}: null range`,
            );
            continue;
          }
          for (const side of ["lighterHex", "darkerHex"] as const) {
            const awayHex = range[side];
            if (awayHex === null) {
              violations.push(
                `${label} ${swatch.name}/${garmentType}: ${side} null`,
              );
              continue;
            }
            const awayLab = chipLab(awayHex);
            const actualDL = Math.abs(awayLab.L - targetLab.L);
            if (actualDL > WIDENED_DL + 0.006) {
              violations.push(
                `${label} ${swatch.name}/${garmentType}: ${side} |dL| ${actualDL.toFixed(3)} > 0.14`,
              );
            }
            if (
              side === "lighterHex" &&
              actualDL > 0.05 + 1e-6 &&
              awayLab.L > LIGHT_CEILING_L + 0.006
            ) {
              violations.push(
                `${label} ${swatch.name}/${garmentType}: widened lighter L ${awayLab.L.toFixed(3)} above ceiling 0.88`,
              );
            }
            if (actualDL > 0.05 + 1e-6) {
              for (const other of paletteLabs) {
                const dist = oklabDistance(awayLab, other);
                if (dist < 0.035) {
                  violations.push(
                    `${label} ${swatch.name}/${garmentType}: widened ${side} ${awayHex} within ${dist.toFixed(3)} of a palette swatch`,
                  );
                  break;
                }
              }
              for (const boundLab of cautionAvoidLabs) {
                const dist = oklabDistance(awayLab, boundLab);
                if (dist < 0.025) {
                  violations.push(
                    `${label} ${swatch.name}/${garmentType}: widened ${side} ${awayHex} within ${dist.toFixed(3)} of an avoid/caution sample`,
                  );
                  break;
                }
              }
            }
            // Never narrower than contextless unless the narrowing is
            // attributable to the widened side's new absolute clearance
            // (the contextless endpoint itself sits inside a clearance zone).
            const ctxHex = contextlessRange[side];
            if (ctxHex === null) {
              violations.push(
                `${label} ${swatch.name}: contextless ${side} null`,
              );
              continue;
            }
            const ctxLab = chipLab(ctxHex);
            const ctxDL = Math.abs(ctxLab.L - targetLab.L);
            if (actualDL < ctxDL - 1e-6) {
              const clearanceBinding =
                paletteLabs.some(
                  (other) => oklabDistance(ctxLab, other) < 0.035,
                ) ||
                cautionAvoidLabs.some(
                  (boundLab) => oklabDistance(ctxLab, boundLab) < 0.025,
                );
              if (!clearanceBinding) {
                violations.push(
                  `${label} ${swatch.name}/${garmentType}: ${side} narrowed to ${actualDL.toFixed(3)} < contextless ${ctxDL.toFixed(3)} without clearance attribution`,
                );
              }
            }
          }
        }
      }
    }
    expect(combinations).toBe(expectedCombinations);
    expect(violations, violations.join("\n")).toEqual([]);
  });

  it("pins zone-retention and away-from-face dark-floor expectations", () => {
    const context = (
      garmentType: GarmentType,
    ): ColorBoundaryGarmentContext => ({
      garmentType,
      track: "menswear",
    });
    const chinos = context("chinos");

    // Stone mid-cool chinos: the #FFFFFF too-light chip sits in the stark
    // clash zone, so it is retained and the light side stays clamped.
    const midCool = resolvePalette(
      "mid-cool",
      "balanced",
      undefined,
      "menswear",
    );
    const stone = SWATCH_CATALOG.stone;
    const stoneChips = resolveColorBoundarySwatches(
      stone.hex,
      midCool,
      stone,
      chinos,
    );
    expect(stoneChips.map((chip) => chip.kind)).toEqual([
      "too-light",
      "too-warm",
    ]);
    const stoneRange = resolveColorAcceptableRange(
      stone.hex,
      midCool,
      stoneChips,
      chinos,
    );
    expect(stoneRange).not.toBeNull();
    if (stoneRange !== null) {
      expect(hexToOklch(stoneRange.lighterHex ?? "")?.L).toBeCloseTo(0.832, 2);
      expect(hexToOklch(stoneRange.darkerHex ?? "")?.L).toBeCloseTo(0.642, 2);
    }

    // Charcoal light-cool jeans: near-black zone + Jet Black caution keeps
    // the too-dark chip; crisp-cool has no black caution (black is an anchor),
    // so the chip drops and the dark side bounds near the too-warm chip.
    const lightCool = resolvePalette(
      "light-cool",
      "balanced",
      undefined,
      "menswear",
    );
    const crispCool = resolvePalette(
      "crisp-cool",
      "balanced",
      undefined,
      "menswear",
    );
    const charcoal = SWATCH_CATALOG.charcoal;
    const lightCoolChips = resolveColorBoundarySwatches(
      charcoal.hex,
      lightCool,
      charcoal,
      {
        garmentType: "jeans",
        track: "menswear",
      },
    );
    expect(lightCoolChips.map((chip) => chip.kind)).toEqual([
      "too-dark",
      "too-warm",
    ]);
    const crispCoolChips = resolveColorBoundarySwatches(
      charcoal.hex,
      crispCool,
      charcoal,
      {
        garmentType: "jeans",
        track: "menswear",
      },
    );
    expect(crispCoolChips.map((chip) => chip.kind)).toEqual(["too-warm"]);
    const crispCoolRange = resolveColorAcceptableRange(
      charcoal.hex,
      crispCool,
      crispCoolChips,
      { garmentType: "jeans", track: "menswear" },
    );
    expect(crispCoolRange).not.toBeNull();
    if (crispCoolRange !== null) {
      expect(hexToOklch(crispCoolRange.lighterHex ?? "")?.L).toBeCloseTo(
        0.49,
        2,
      );
      expect(hexToOklch(crispCoolRange.darkerHex ?? "")?.L).toBeCloseTo(
        0.314,
        2,
      );
    }

    // Pine mid-cool chinos: near-black backfill keeps the too-dark chip.
    const pine = SWATCH_CATALOG["pine-green"];
    const pineChips = resolveColorBoundarySwatches(
      pine.hex,
      midCool,
      pine,
      chinos,
    );
    expect(pineChips.map((chip) => chip.kind)).toEqual([
      "too-warm",
      "too-dark",
    ]);
    const pineRange = resolveColorAcceptableRange(
      pine.hex,
      midCool,
      pineChips,
      chinos,
    );
    expect(pineRange).not.toBeNull();
    if (pineRange !== null) {
      expect(hexToOklch(pineRange.lighterHex ?? "")?.L).toBeCloseTo(0.538, 2);
      expect(hexToOklch(pineRange.darkerHex ?? "")?.L).toBeCloseTo(0.349, 2);
    }

    // Navy / Espresso: the 0.20 dark floor binds — endpoints stay >= 0.19.
    const navy = SWATCH_CATALOG.navy;
    for (const paletteId of PALETTE_IDS) {
      const palette = resolvePalette(
        paletteId,
        "balanced",
        undefined,
        "menswear",
      );
      if (
        !palette.swatches.some(
          (s) => s.hex.trim().toUpperCase() === navy.hex.trim().toUpperCase(),
        )
      ) {
        continue;
      }
      const navyChips = resolveColorBoundarySwatches(
        navy.hex,
        palette,
        navy,
        chinos,
      );
      const navyRange = resolveColorAcceptableRange(
        navy.hex,
        palette,
        navyChips,
        chinos,
      );
      expect(navyRange).not.toBeNull();
      if (navyRange?.darkerHex !== null && navyRange !== null) {
        expect(hexToOklch(navyRange.darkerHex)?.L).toBeGreaterThanOrEqual(0.19);
      }
    }
    const deepWarm = resolvePalette(
      "deep-warm",
      "balanced",
      undefined,
      "menswear",
    );
    const espresso = SWATCH_CATALOG.espresso;
    const espressoChips = resolveColorBoundarySwatches(
      espresso.hex,
      deepWarm,
      espresso,
      chinos,
    );
    const espressoRange = resolveColorAcceptableRange(
      espresso.hex,
      deepWarm,
      espressoChips,
      chinos,
    );
    expect(espressoRange).not.toBeNull();
    if (espressoRange !== null) {
      expect(
        hexToOklch(espressoRange.darkerHex ?? "")?.L,
      ).toBeGreaterThanOrEqual(0.19);
    }

    // Black crisp-cool chinos stays byte-identical to the pre-change output.
    const black = SWATCH_CATALOG.black;
    const blackChips = resolveColorBoundarySwatches(
      black.hex,
      crispCool,
      black,
      chinos,
    );
    expect(blackChips).toEqual([
      {
        kind: "too-warm",
        severity: "avoid",
        label: "Too warm",
        hex: "#1E1405",
      },
    ]);
    expect(
      resolveColorAcceptableRange(black.hex, crispCool, blackChips, chinos),
    ).toEqual({
      lighterHex: "#2F3134",
      targetHex: "#1C1E21",
      darkerHex: "#141619",
    });

    // Dark Brown deep-cool keeps a retained near-black dark endpoint at the
    // clamped 0.215 step (0.305 on mid/light-cool).
    const deepCool = resolvePalette(
      "deep-cool",
      "balanced",
      undefined,
      "menswear",
    );
    const darkBrown = SWATCH_CATALOG["dark-brown"];
    const darkBrownChips = resolveColorBoundarySwatches(
      darkBrown.hex,
      deepCool,
      darkBrown,
      chinos,
    );
    const darkBrownRange = resolveColorAcceptableRange(
      darkBrown.hex,
      deepCool,
      darkBrownChips,
      chinos,
    );
    expect(darkBrownRange).not.toBeNull();
    if (darkBrownRange !== null) {
      expect(hexToOklch(darkBrownRange.darkerHex ?? "")?.L).toBeCloseTo(
        0.215,
        2,
      );
    }
  });

  it("keeps contextless and near-face outputs byte-identical across every palette, swatch, and track", () => {
    for (const paletteId of PALETTE_IDS) {
      for (const track of WARDROBE_TRACKS) {
        const palette = resolvePalette(paletteId, "balanced", undefined, track);
        for (const swatch of palette.swatches) {
          const catalogId = CATALOG_SWATCH_ID_BY_HEX.get(
            swatch.hex.trim().toUpperCase(),
          );
          const catalogSwatch =
            catalogId !== undefined
              ? CATALOG_SWATCH_BY_ID.get(catalogId)
              : undefined;
          const contextlessChips = resolveColorBoundarySwatches(
            swatch.hex,
            palette,
            catalogSwatch,
          );
          const contextlessRange = resolveColorAcceptableRange(
            swatch.hex,
            palette,
            contextlessChips,
          );
          expect(contextlessRange).toEqual(
            resolveColorAcceptableRange(
              swatch.hex,
              palette,
              contextlessChips,
              undefined,
            ),
          );
          for (const garmentType of NEAR_FACE_GARMENT_TYPES) {
            const nearContext: ColorBoundaryGarmentContext = {
              garmentType,
              track,
            };
            const nearChips = resolveColorBoundarySwatches(
              swatch.hex,
              palette,
              catalogSwatch,
              nearContext,
            );
            expect(
              nearChips.map((chip) => ({ kind: chip.kind, hex: chip.hex })),
            ).toEqual(
              contextlessChips.map((chip) => ({
                kind: chip.kind,
                hex: chip.hex,
              })),
            );
            for (const chip of nearChips) {
              const contextlessChip = contextlessChips.find(
                (candidate) => candidate.kind === chip.kind,
              );
              expect(contextlessChip).toBeDefined();
              if (chip.severity !== contextlessChip?.severity) {
                expect(chip.kind).toBe("too-stark");
                expect(chip.severity).toBe("caution");
              }
            }
            const nearRange = resolveColorAcceptableRange(
              swatch.hex,
              palette,
              nearChips,
              nearContext,
            );
            expect(nearRange).toEqual(contextlessRange);
            expect(nearRange).toEqual(
              resolveColorAcceptableRange(swatch.hex, palette, nearChips),
            );
          }
        }
      }
    }
  });
});
