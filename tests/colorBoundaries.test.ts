import { describe, expect, it } from "vitest";
import { SWATCH_CATALOG } from "@/data/swatchCatalog";
import { hexToOklab, hexToOklch, oklabDistance } from "@/lib/color";
import {
  resolveColorAcceptableRange,
  resolveColorBoundarySwatches,
} from "@/lib/colorBoundaries";
import { getPalette, PALETTES, resolvePalette } from "@/lib/seeding";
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
