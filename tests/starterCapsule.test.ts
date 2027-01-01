import { describe, expect, it } from "vitest";
import {
  MAX_VIVID_ITEMS,
  VIVID_ELIGIBLE_GARMENT_TYPES,
} from "../src/data/garmentCoaching";
import {
  DEFAULT_COLOR_APPETITE,
  DEFAULT_PALETTE_ID,
} from "../src/data/palettes";
import { DEFAULT_STARTER_ROUTINE } from "../src/data/routineOptions";
import { GARMENT_POOLS_BY_TRACK } from "../src/data/scheduleSizingTables";
import { SWATCH_CATALOG, SWATCH_CATALOG_LIST } from "../src/data/swatchCatalog";
import { normalizeHex } from "../src/lib/color";
import { isInPaletteOrReduced } from "../src/lib/paletteCohesion";
import {
  buildDefaultItemTitle,
  buildSeededCloset,
  buildStarterCapsule,
  CATALOG_SWATCH_ID_BY_HEX,
  computeScheduleDemand,
  computeSockDemand,
  computeStarterCounts,
  findGarmentMaterialSwatch,
  findReductionLineage,
  getActiveCoachPools,
  getEligibleSwatchesForGarment,
  getGarmentColorRotation,
  getGarmentPools,
  getPalette,
  getStarterTemplateForGarment,
  isSockGarmentType,
  PALETTES,
  PALETTES_BY_ID,
  planRoutineSync,
  type RoutineSyncPlan,
  type RoutineSyncPoolBreakdown,
  type RoutineSyncSilhouetteBreakdown,
  resolvePalette,
  summarizeStarterCapsule,
} from "../src/lib/seeding";
import { resolveGarmentGuide } from "../src/lib/shoppingGuide";
import {
  CLIMATES,
  COLOR_APPETITES,
  COLOR_TEMPERATURES,
  COLOR_VALUES,
  CONTRAST_LEVELS,
  DRESS_TIERS,
  GARMENT_CATEGORIES,
  GARMENT_CATEGORY_BY_TYPE,
  GARMENT_LABEL_BY_TYPE,
  GARMENT_TRACKS_BY_TYPE,
  GARMENT_TYPES,
  type GarmentType,
  LEATHER_TONES,
  PALETTE_HARMONIES,
  PALETTE_IDS,
  PALETTE_VIBRANCIES,
  type PaletteId,
  SEASONS,
  type StarterRoutine,
  SWATCH_CHROMAS,
  TIER_COVERAGES,
  WARDROBE_TRACKS,
  type WardrobeItem,
  type WardrobeTrack,
} from "../src/types/wardrobe";

const HEX_COLOR_PATTERN = /^#[0-9A-Fa-f]{6}$/;

// Issue #66 material/finish classification. Smooth-leather tones are the
// calfskin/full-grain shoe colors; suede neutrals read naturally in
// suede/nubuck footwear; textile-affine neutrals read as mesh/knit trainers.
const SMOOTH_LEATHER_TONE_SET: ReadonlySet<string> = new Set([
  "Black",
  "Dark Brown",
  "Chocolate Brown",
  "Espresso",
  "Tan",
  "Burgundy",
]);
const SUEDE_NEUTRAL_SET: ReadonlySet<string> = new Set([
  "Taupe",
  "Stone",
  "Sand",
  "Khaki",
  "Camel",
  "Oatmeal",
  "Warm Gray",
  "Pewter",
]);
const TEXTILE_AFFINE_SET: ReadonlySet<string> = new Set(["Light Gray"]);
const SUEDE_OR_TEXTILE_SET: ReadonlySet<string> = new Set([
  ...SUEDE_NEUTRAL_SET,
  ...TEXTILE_AFFINE_SET,
]);
// Suede-neutral loafers may never drift onto layer greens/blues or the
// textile trainer gray (sneaker territory).
const LOAFER_FORBIDDEN_SET: ReadonlySet<string> = new Set([
  "Sage",
  "Olive",
  "Light Blue",
  "Light Gray",
]);

function srgbToLab(hex: string): readonly [number, number, number] {
  const red = Number.parseInt(hex.slice(1, 3), 16) / 255;
  const green = Number.parseInt(hex.slice(3, 5), 16) / 255;
  const blue = Number.parseInt(hex.slice(5, 7), 16) / 255;
  const linearize = (channel: number) =>
    channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;

  const lr = linearize(red);
  const lg = linearize(green);
  const lb = linearize(blue);

  const x = (0.4124564 * lr + 0.3575761 * lg + 0.1804375 * lb) / 0.95047;
  const y = (0.2126729 * lr + 0.7151522 * lg + 0.072175 * lb) / 1.0;
  const z = (0.0193339 * lr + 0.119192 * lg + 0.9503041 * lb) / 1.08883;

  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const fx = f(x);
  const fy = f(y);
  const fz = f(z);

  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

function deltaE76(hexA: string, hexB: string): number {
  const [l1, a1, b1] = srgbToLab(hexA);
  const [l2, a2, b2] = srgbToLab(hexB);
  return Math.hypot(l1 - l2, a1 - a2, b1 - b2);
}

describe("palettes", () => {
  it("exports all 8 curated palettes with consistent lookup helpers", () => {
    expect(DEFAULT_PALETTE_ID).toBe("mid-cool");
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

  it("defines anchors, topsAndLayers, accents, avoid, contrastCautions, and matching swatches for every palette", () => {
    const catalogNames = new Set(
      SWATCH_CATALOG_LIST.map((entry) => entry.name),
    );

    for (const palette of PALETTES) {
      expect(palette.anchors.length).toBeGreaterThan(0);
      expect(palette.topsAndLayers.length).toBeGreaterThan(0);
      expect(palette.accents.length).toBeGreaterThan(0);
      expect(palette.avoid.length).toBeGreaterThan(0);
      if (palette.id === "crisp-cool") {
        expect(palette.contrastCautions).toHaveLength(0);
      } else {
        expect(palette.contrastCautions.length).toBeGreaterThan(0);
      }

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
      for (const entry of [...palette.avoid, ...palette.contrastCautions]) {
        expect(entry.label.trim().length).toBeGreaterThan(0);
        expect(entry.sampleHexes.length).toBeGreaterThanOrEqual(1);
        expect(entry.sampleHexes.length).toBeLessThanOrEqual(3);
        for (const hex of entry.sampleHexes) {
          expect(hex).toMatch(HEX_COLOR_PATTERN);
        }
        if (entry.swatchNames !== undefined) {
          expect(entry.swatchNames.length).toBeGreaterThan(0);
          for (const swatchName of entry.swatchNames) {
            expect(catalogNames.has(swatchName)).toBe(true);
          }
        }
      }
      for (const cautionEntry of palette.contrastCautions) {
        expect(cautionEntry.swatchNames).toBeDefined();
      }
    }
  });

  it("pins the Sheet 3 Section 2 split of avoid and contrastCautions across all 8 palettes", () => {
    const expectedByPalette: Record<
      PaletteId,
      {
        readonly avoidLabels: readonly string[];
        readonly cautions: readonly {
          readonly label: string;
          readonly swatchNames: readonly string[];
        }[];
      }
    > = {
      "mid-cool": {
        avoidLabels: ["Warm Rust / Mustard / Camel", "Neons"],
        cautions: [
          {
            label: "Stark Optic White (matte weaves/layering)",
            swatchNames: ["White", "Crisp White"],
          },
          {
            label: "Jet Black (formalwear only)",
            swatchNames: ["Black"],
          },
        ],
      },
      "light-cool": {
        avoidLabels: ["Warm Orange / Mustard", "Neons"],
        cautions: [
          {
            label: "Stark Optic White (matte weaves/layering)",
            swatchNames: ["White", "Crisp White"],
          },
          {
            label: "Jet Black (formalwear only)",
            swatchNames: ["Black"],
          },
        ],
      },
      "deep-cool": {
        avoidLabels: ["Warm Camel / Mustard", "Pale Pastels", "Neons"],
        cautions: [
          {
            label: "Stark Optic White (matte weaves/layering)",
            swatchNames: ["White", "Crisp White"],
          },
        ],
      },
      "crisp-cool": {
        avoidLabels: ["Muddy Browns", "Washed-Out Pastels"],
        cautions: [],
      },
      "light-warm": {
        avoidLabels: ["Neons"],
        cautions: [
          {
            label: "Jet Black",
            swatchNames: ["Black"],
          },
          {
            label:
              "Heavy Charcoal (soften with heathered/warm-gray alternatives)",
            swatchNames: ["Charcoal"],
          },
        ],
      },
      "mid-warm": {
        avoidLabels: ["Icy Pastels", "Neons"],
        cautions: [
          {
            label: "Stark Optic White (prefer ivory/matte Oxford)",
            swatchNames: ["White", "Crisp White"],
          },
          {
            label: "Jet Black (formalwear only)",
            swatchNames: ["Black"],
          },
        ],
      },
      "deep-warm": {
        avoidLabels: ["Icy Pastels", "Neons"],
        cautions: [
          {
            label: "Stark Optic White (prefer ivory/matte Oxford)",
            swatchNames: ["White", "Crisp White"],
          },
        ],
      },
      "crisp-warm": {
        avoidLabels: ["Muddy Grays", "Dusty Pastels"],
        cautions: [
          {
            label: "Heavy Jet Black (formalwear only)",
            swatchNames: ["Black"],
          },
        ],
      },
    };

    for (const paletteId of PALETTE_IDS) {
      const palette = getPalette(paletteId);
      const expected = expectedByPalette[paletteId];
      expect(palette.avoid.map((entry) => entry.label)).toEqual(
        expected.avoidLabels,
      );
      expect(
        palette.contrastCautions.map((entry) => ({
          label: entry.label,
          swatchNames: entry.swatchNames,
        })),
      ).toEqual(expected.cautions);
    }
  });

  it("validates Munsell swatch catalog, palette characteristics, and compatibleAccents", () => {
    const validTemps = new Set<string>(COLOR_TEMPERATURES);
    const validValues = new Set<string>(COLOR_VALUES);
    const validChromas = new Set<string>(SWATCH_CHROMAS);
    const validContrasts = new Set<string>(CONTRAST_LEVELS);
    const validLeathers = new Set<string>(LEATHER_TONES);
    const catalogNames = new Set(
      SWATCH_CATALOG_LIST.map((entry) => entry.name),
    );
    const catalogChromaByName = new Map(
      SWATCH_CATALOG_LIST.map((entry) => [entry.name, entry.chroma]),
    );

    expect(Object.keys(SWATCH_CATALOG).length).toBeGreaterThanOrEqual(35);
    expect(catalogNames.has("Cobalt")).toBe(true);
    expect(catalogNames.has("Royal Blue")).toBe(true);
    expect(getPalette("crisp-cool").accents).toContain("Royal Blue");
    for (const swatch of SWATCH_CATALOG_LIST) {
      expect(swatch.name.trim().length).toBeGreaterThan(0);
      expect(swatch.hex).toMatch(HEX_COLOR_PATTERN);
      expect(validTemps.has(swatch.temperature)).toBe(true);
      expect(validValues.has(swatch.value)).toBe(true);
      expect(validChromas.has(swatch.chroma)).toBe(true);
    }

    for (const palette of PALETTES) {
      expect(validTemps.has(palette.characteristics.temperature)).toBe(true);
      expect(validContrasts.has(palette.characteristics.contrast)).toBe(true);
      expect(validValues.has(palette.characteristics.depth)).toBe(true);
      expect(validChromas.has(palette.characteristics.chroma)).toBe(true);
      expect(validLeathers.has(palette.characteristics.leatherTone)).toBe(true);
      if (palette.characteristics.leatherTone === "black") {
        expect(palette.anchors).toContain("Black");
      }

      expect(palette.compatibleAccents.length).toBeGreaterThanOrEqual(
        palette.accents.length,
      );
      expect(new Set(palette.compatibleAccents).size).toBe(
        palette.compatibleAccents.length,
      );
      for (const accent of palette.accents) {
        expect(palette.compatibleAccents).toContain(accent);
      }
      const anchorAndTopNames = new Set([
        ...palette.anchors,
        ...palette.topsAndLayers,
      ]);
      for (const accentName of palette.compatibleAccents) {
        expect(catalogNames.has(accentName)).toBe(true);
        expect(anchorAndTopNames.has(accentName)).toBe(false);
        if (palette.characteristics.chroma === "muted") {
          expect(catalogChromaByName.get(accentName)).not.toBe("clear");
        }
      }
      if (palette.characteristics.chroma === "muted") {
        for (const swatch of palette.swatches) {
          expect(catalogChromaByName.get(swatch.name)).not.toBe("clear");
        }
      }
    }
  });

  it("maintains unique swatch hexes and perceptual separation (CIELAB deltaE >= 10) across all 216 resolved palettes", () => {
    for (const paletteId of PALETTE_IDS) {
      for (const colorAppetite of COLOR_APPETITES) {
        for (const vibrancy of PALETTE_VIBRANCIES) {
          for (const harmony of PALETTE_HARMONIES) {
            const palette = resolvePalette(paletteId, colorAppetite, {
              vibrancy,
              harmony,
            });
            const hexes = palette.swatches.map((swatch) => swatch.hex);
            expect(new Set(hexes).size).toBe(hexes.length);

            let minDeltaE = Number.POSITIVE_INFINITY;
            for (let i = 0; i < palette.swatches.length; i += 1) {
              for (let j = i + 1; j < palette.swatches.length; j += 1) {
                const swatchA = palette.swatches[i];
                const swatchB = palette.swatches[j];
                if (!swatchA || !swatchB) continue;
                const distance = deltaE76(swatchA.hex, swatchB.hex);
                if (distance < minDeltaE) {
                  minDeltaE = distance;
                }
              }
            }

            expect(
              minDeltaE,
              `${paletteId} (${colorAppetite}, ${vibrancy}, ${harmony}) minDeltaE=${minDeltaE.toFixed(2)}`,
            ).toBeGreaterThanOrEqual(10);
          }
        }
      }
    }

    const crispTonalRich = resolvePalette("crisp-cool", "rich", {
      vibrancy: "rich",
      harmony: "tonal",
    });
    expect(crispTonalRich.accents).toEqual([
      "Royal Blue",
      "Deep Teal",
      "Dusty Blue",
    ]);
  });

  it("slices active accents via resolvePalette for minimal (1), balanced (2), and rich (3) across tracks", () => {
    expect(DEFAULT_COLOR_APPETITE).toBe("balanced");

    for (const paletteId of PALETTE_IDS) {
      const base = getPalette(paletteId);
      expect(base.accents).toHaveLength(3);

      // gender-neutral resolves directly to the 3-swatch unisex base.
      const gnMinimal = resolvePalette(
        paletteId,
        "minimal",
        undefined,
        "gender-neutral",
      );
      const gnBalanced = resolvePalette(
        paletteId,
        "balanced",
        undefined,
        "gender-neutral",
      );
      const gnRich = resolvePalette(
        paletteId,
        "rich",
        undefined,
        "gender-neutral",
      );
      expect(gnMinimal.accents).toEqual(base.accents.slice(0, 1));
      expect(gnBalanced.accents).toEqual(base.accents.slice(0, 2));
      expect(gnRich.accents).toEqual(base.accents);

      // Omitted styleTrack defaults to menswear (DEFAULT_WARDROBE_TRACK).
      expect(resolvePalette(paletteId, "rich")).toEqual(
        resolvePalette(paletteId, "rich", undefined, "menswear"),
      );

      for (const track of WARDROBE_TRACKS) {
        const minimal = resolvePalette(paletteId, "minimal", undefined, track);
        const balanced = resolvePalette(
          paletteId,
          "balanced",
          undefined,
          track,
        );
        const rich = resolvePalette(paletteId, "rich", undefined, track);

        expect(rich.accents).toHaveLength(3);
        expect(new Set(rich.accents).size).toBe(3);
        expect(minimal.accents).toEqual(rich.accents.slice(0, 1));
        expect(balanced.accents).toEqual(rich.accents.slice(0, 2));
        expect(
          minimal.swatches.filter((s) => s.role === "accent"),
        ).toHaveLength(1);
        expect(
          balanced.swatches.filter((s) => s.role === "accent"),
        ).toHaveLength(2);
        expect(rich.swatches.filter((s) => s.role === "accent")).toHaveLength(
          3,
        );

        const anchorAndTopNames = new Set([
          ...rich.anchors,
          ...rich.topsAndLayers,
        ]);
        for (const accentName of rich.accents) {
          expect(anchorAndTopNames.has(accentName)).toBe(false);
          expect(rich.compatibleAccents).toContain(accentName);
        }
        // Secondary/base hues remain in compatibleAccents across all tracks.
        for (const baseAccent of base.accents) {
          expect(rich.compatibleAccents).toContain(baseAccent);
        }
      }
    }
  });
});

describe("buildStarterCapsule", () => {
  it.each(PALETTE_IDS)(
    "builds a balanced 3-season Need capsule for palette %s across all colorAppetite levels",
    (paletteId) => {
      for (const colorAppetite of COLOR_APPETITES) {
        const palette = resolvePalette(paletteId, colorAppetite);
        const items = buildStarterCapsule(
          paletteId,
          DEFAULT_STARTER_ROUTINE,
          colorAppetite,
        );
        expect(items.length).toBeGreaterThanOrEqual(28);
        for (const item of items) {
          if (isSockGarmentType(item.garmentType)) {
            expect(
              CATALOG_SWATCH_ID_BY_HEX.has(normalizeHex(item.colorHex)),
            ).toBe(true);
          } else {
            expect(isInPaletteOrReduced(item, palette, "menswear")).toBe(true);
          }
        }
      }

      const palette = resolvePalette(paletteId, DEFAULT_COLOR_APPETITE);
      const swatchRoleByName = new Map(
        palette.swatches.map((swatch) => [swatch.name, swatch.role]),
      );

      const items = buildStarterCapsule(paletteId);
      const secondRun = buildStarterCapsule(paletteId);

      expect(items).toEqual(secondRun);
      expect(items.length).toBeGreaterThanOrEqual(28);
      expect(items.length).toBeLessThanOrEqual(46);

      const ids = new Set(items.map((item) => item.id));
      expect(ids.size).toBe(items.length);

      const categories = new Set(items.map((item) => item.category));
      for (const category of GARMENT_CATEGORIES) {
        if (category === "Dresses & One-Pieces") {
          expect(categories.has(category)).toBe(false);
        } else {
          expect(categories.has(category)).toBe(true);
        }
      }

      const womenswearItems = buildStarterCapsule(
        paletteId,
        DEFAULT_STARTER_ROUTINE,
        DEFAULT_COLOR_APPETITE,
        undefined,
        "womenswear",
      );
      const womenswearCategories = new Set(
        womenswearItems.map((item) => item.category),
      );
      for (const category of GARMENT_CATEGORIES) {
        expect(womenswearCategories.has(category)).toBe(true);
      }

      const seasons = new Set(items.map((item) => item.season));
      for (const season of SEASONS) {
        expect(seasons.has(season)).toBe(true);
      }

      const usedRoles = new Set<string>();

      for (const item of items) {
        expect(item.status).toBe("Need");
        expect(item.category).toBe(GARMENT_CATEGORY_BY_TYPE[item.garmentType]);
        expect(item.colorHex).toMatch(HEX_COLOR_PATTERN);
        if (isSockGarmentType(item.garmentType)) {
          expect(
            CATALOG_SWATCH_ID_BY_HEX.has(normalizeHex(item.colorHex)),
          ).toBe(true);
        } else {
          expect(isInPaletteOrReduced(item, palette, "menswear")).toBe(true);
        }
        expect(item.title).toContain(item.colorName);
        expect(item.notes).toBe("");
        expect(item.title.toLowerCase()).not.toContain("30 pieces");
        expect(item.notes.toLowerCase()).not.toContain("30 pieces");

        const role =
          swatchRoleByName.get(item.colorName) ??
          findGarmentMaterialSwatch(item.colorHex, item.garmentType, palette)
            ?.role ??
          findReductionLineage(
            item.colorHex,
            item.garmentType,
            "menswear",
            palette,
          )?.sourceSwatch.role;
        expect(role).toBeDefined();
        if (role) {
          usedRoles.add(role);
        }
      }

      expect(usedRoles).toEqual(new Set(["anchor", "top", "accent"]));
    },
  );
});

const TEST_ROUTINES: readonly StarterRoutine[] = [
  DEFAULT_STARTER_ROUTINE,
  {
    coverage: {
      lounge: "7-10-days",
      everyday: "1-2-days",
      "smart-casual": "rarely",
      "business-casual": "never",
      formal: "never",
    },
    climate: "four-season",
  },
  {
    coverage: {
      lounge: "2-weeks",
      everyday: "never",
      "smart-casual": "never",
      "business-casual": "never",
      formal: "never",
    },
    climate: "mostly-warm",
  },
  {
    coverage: {
      lounge: "rarely",
      everyday: "1-2-days",
      "smart-casual": "3-5-days",
      "business-casual": "7-10-days",
      formal: "never",
    },
    climate: "mostly-cold",
  },
  {
    coverage: {
      lounge: "2-weeks",
      everyday: "2-weeks",
      "smart-casual": "2-weeks",
      "business-casual": "2-weeks",
      formal: "never",
    },
    climate: "four-season",
  },
  {
    coverage: {
      lounge: "2-weeks",
      everyday: "2-weeks",
      "smart-casual": "2-weeks",
      "business-casual": "2-weeks",
      formal: "never",
    },
    climate: "mostly-warm",
  },
  {
    coverage: {
      lounge: "2-weeks",
      everyday: "2-weeks",
      "smart-casual": "2-weeks",
      "business-casual": "2-weeks",
      formal: "never",
    },
    climate: "mostly-cold",
  },
  {
    coverage: {
      lounge: "1-2-days",
      everyday: "3-5-days",
      "smart-casual": "1-2-days",
      "business-casual": "rarely",
      formal: "rarely",
    },
    climate: "four-season",
  },
  {
    coverage: {
      lounge: "1-2-days",
      everyday: "1-2-days",
      "smart-casual": "3-5-days",
      "business-casual": "3-5-days",
      formal: "3-5-days",
    },
    climate: "four-season",
  },
];

describe("schedule-driven starter sizing", () => {
  it("keeps buildStarterCapsule(paletteId) equivalent to DEFAULT_STARTER_ROUTINE", () => {
    for (const paletteId of PALETTE_IDS) {
      expect(buildStarterCapsule(paletteId)).toEqual(
        buildStarterCapsule(paletteId, DEFAULT_STARTER_ROUTINE),
      );
    }
  });

  it("returns an empty capsule when all five tiers are never", () => {
    const emptyRoutine: StarterRoutine = {
      coverage: {
        lounge: "never",
        everyday: "never",
        "smart-casual": "never",
        "business-casual": "never",
        formal: "never",
      },
      climate: "four-season",
    };

    expect(summarizeStarterCapsule(emptyRoutine).total).toBe(0);
    for (const paletteId of PALETTE_IDS) {
      expect(buildStarterCapsule(paletteId, emptyRoutine)).toEqual([]);
    }
  });

  it.each(PALETTE_IDS)(
    // Per-palette split (issue #107) drops the old suite-wide 30s timeout:
    // the slowest measured palette case is ~0.25s against Vitest's default
    // 5s testTimeout, so no per-case timeout is needed.
    "generates valid, deterministic capsules across diverse personas for palette %s",
    (paletteId) => {
      for (const track of WARDROBE_TRACKS) {
        const palette = resolvePalette(
          paletteId,
          DEFAULT_COLOR_APPETITE,
          undefined,
          track,
        );
        for (const routine of TEST_ROUTINES) {
          // The full seeded closet (issue #109) so the per-category
          // assertions below cover the sock groups' Accessories membership
          // too; the summary comparison slices them back out.
          const items = buildSeededCloset(
            paletteId,
            routine,
            DEFAULT_COLOR_APPETITE,
            undefined,
            track,
          );
          expect(items).toEqual(
            buildSeededCloset(
              paletteId,
              routine,
              DEFAULT_COLOR_APPETITE,
              undefined,
              track,
            ),
          );

          const summary = summarizeStarterCapsule(routine, track);
          // Issue #109: sock pair groups seed through computeSockDemand
          // outside the schedule demand tables, so summarizeStarterCapsule
          // totals (and byCategory counts) intentionally exclude them —
          // pin the schedule-demand contract on the non-sock slice and the
          // sock groups on top.
          const sockGroups = items.filter((item) =>
            isSockGarmentType(item.garmentType),
          );
          expect(
            items.filter((item) => !isSockGarmentType(item.garmentType)),
          ).toHaveLength(summary.total);

          const ids = new Set(items.map((item) => item.id));
          expect(ids.size).toBe(items.length);

          for (const category of GARMENT_CATEGORIES) {
            const catCount = items.filter(
              (item) => item.category === category,
            ).length;
            const expectedCategoryCount =
              category === "Accessories"
                ? summary.byCategory[category] + sockGroups.length
                : summary.byCategory[category];
            expect(catCount).toBe(expectedCategoryCount);
          }

          for (const item of items) {
            expect(item.status).toBe("Need");
            expect(GARMENT_TRACKS_BY_TYPE[item.garmentType]).toContain(track);
            expect(item.category).toBe(
              GARMENT_CATEGORY_BY_TYPE[item.garmentType],
            );
            expect(item.colorHex).toMatch(HEX_COLOR_PATTERN);
            if (isSockGarmentType(item.garmentType)) {
              expect(
                CATALOG_SWATCH_ID_BY_HEX.has(normalizeHex(item.colorHex)),
              ).toBe(true);
            } else {
              expect(isInPaletteOrReduced(item, palette, track)).toBe(true);
            }
            // No-show and crew colors are flexible, so their titles
            // stay bare (issue #109; crew joined the bare-title list in
            // issue #125) while every other item leads its title with
            // the color name.
            if (
              item.garmentType !== "no-show-socks" &&
              item.garmentType !== "crew-socks"
            ) {
              expect(item.title).toContain(item.colorName);
            } else if (item.garmentType === "no-show-socks") {
              expect(item.title).toBe("No-Show Socks");
            } else {
              expect(item.title).toBe("Crew Socks");
            }
            expect(item.notes).toBe("");
          }
        }
      }

      const reachableTypes = new Set(
        WARDROBE_TRACKS.flatMap((track) =>
          TEST_ROUTINES.flatMap((routine) =>
            buildSeededCloset(
              paletteId,
              routine,
              DEFAULT_COLOR_APPETITE,
              undefined,
              track,
            ).map((item) => item.garmentType),
          ),
        ),
      );
      const MANUAL_ONLY_GARMENT_TYPES = new Set<GarmentType>(["bag"]);
      for (const garmentType of GARMENT_TYPES) {
        expect(reachableTypes.has(garmentType)).toBe(
          !MANUAL_ONLY_GARMENT_TYPES.has(garmentType),
        );
      }
    },
    15_000,
  );

  it("cycles base neutrals first, then adds color, then repeats core neutrals cleanly", () => {
    const maxWarmRoutine: StarterRoutine = {
      coverage: {
        lounge: "2-weeks",
        everyday: "2-weeks",
        "smart-casual": "never",
        "business-casual": "never",
        formal: "never",
      },
      climate: "mostly-warm",
    };
    const items = buildStarterCapsule("mid-cool", maxWarmRoutine);
    const tees = items.filter((item) => item.garmentType === "crewneck-tee");

    expect(tees.length).toBeGreaterThanOrEqual(10);
    // #173 + #189 + #191: Pass 3 prefers canonical staples at ordinal >= 1,
    // Pass 4B places core-family common tees once before canonical repeats,
    // and never repeats common tees ahead of them. Menswear reduces the
    // Soft White lead to the canonical White stand-in.
    expect(tees.slice(0, 10).map((item) => item.colorName)).toEqual([
      "White",
      "Navy",
      "Slate Blue",
      "Burgundy",
      "Olive",
      "Charcoal",
      "Pine Green",
      "Light Blue",
      "Navy",
      "Olive",
    ]);
    expect(new Set(tees.slice(0, 10).map((item) => item.colorName)).size).toBe(
      8,
    );
    expect(tees[10]?.colorName).toBe("Charcoal");
    expect(tees[11]?.colorName).toBe("Navy");
    expect(tees[11]?.title).toBe("Navy T-Shirt");
    expect(tees[11]?.id).not.toBe(tees[1]?.id);
  });

  it("pools crossover garments instead of summing overlapping tiers naively", () => {
    const loungeOnly: StarterRoutine = {
      coverage: {
        lounge: "7-10-days",
        everyday: "never",
        "smart-casual": "never",
        "business-casual": "never",
        formal: "never",
      },
      climate: "four-season",
    };
    const loungePlusShortEveryday: StarterRoutine = {
      coverage: {
        lounge: "7-10-days",
        everyday: "1-2-days",
        "smart-casual": "never",
        "business-casual": "never",
        formal: "never",
      },
      climate: "four-season",
    };

    const loungeOnlyTees = computeStarterCounts(loungeOnly)["crewneck-tee"];
    const pooledTees = computeStarterCounts(loungePlusShortEveryday)[
      "crewneck-tee"
    ];

    expect(pooledTees).toBe(loungeOnlyTees);
    expect(pooledTees).toBe(7);
  });

  function expectFunctionalMonotonicity(
    lower: Readonly<Record<GarmentType, number>>,
    higher: Readonly<Record<GarmentType, number>>,
    track: WardrobeTrack,
  ): void {
    const pools = getGarmentPools(track);
    const pooledTypes = new Set(pools.flatMap((pool) => pool.types));

    let lowerTotal = 0;
    let higherTotal = 0;
    const lowerByCategory: Record<(typeof GARMENT_CATEGORIES)[number], number> =
      {
        "Base Tops": 0,
        Bottoms: 0,
        "Dresses & One-Pieces": 0,
        "Layers & Outerwear": 0,
        Shoes: 0,
        Accessories: 0,
      };
    const higherByCategory: Record<
      (typeof GARMENT_CATEGORIES)[number],
      number
    > = {
      "Base Tops": 0,
      Bottoms: 0,
      "Dresses & One-Pieces": 0,
      "Layers & Outerwear": 0,
      Shoes: 0,
      Accessories: 0,
    };

    for (const garmentType of GARMENT_TYPES) {
      if (!pooledTypes.has(garmentType)) {
        expect(lower[garmentType]).toBeLessThanOrEqual(higher[garmentType]);
      }
      const category = GARMENT_CATEGORY_BY_TYPE[garmentType];
      lowerByCategory[category] += lower[garmentType];
      higherByCategory[category] += higher[garmentType];
      lowerTotal += lower[garmentType];
      higherTotal += higher[garmentType];
    }

    for (const pool of pools) {
      const lowerPoolSum = pool.types.reduce(
        (sum, type) => sum + lower[type],
        0,
      );
      const higherPoolSum = pool.types.reduce(
        (sum, type) => sum + higher[type],
        0,
      );
      expect(lowerPoolSum).toBeLessThanOrEqual(higherPoolSum);
    }

    expect(lowerTotal).toBeLessThanOrEqual(higherTotal);
    for (const category of GARMENT_CATEGORIES) {
      expect(lowerByCategory[category]).toBeLessThanOrEqual(
        higherByCategory[category],
      );
    }
  }

  it("increases or maintains every garment count monotonically as any tier coverage increases", () => {
    for (const climate of CLIMATES) {
      for (const tier of DRESS_TIERS) {
        const baseCoverage = { ...DEFAULT_STARTER_ROUTINE.coverage };
        for (let i = 0; i < TIER_COVERAGES.length - 1; i += 1) {
          const currentCoverage = TIER_COVERAGES[i];
          const nextCoverage = TIER_COVERAGES[i + 1];
          if (!currentCoverage || !nextCoverage) continue;

          const lower = computeStarterCounts({
            coverage: { ...baseCoverage, [tier]: currentCoverage },
            climate,
          });
          const higher = computeStarterCounts({
            coverage: { ...baseCoverage, [tier]: nextCoverage },
            climate,
          });

          expectFunctionalMonotonicity(lower, higher, "menswear");
        }
      }
    }
  });

  it("enforces climate exclusions for mostly-warm and mostly-cold", () => {
    const warmExcluded: readonly GarmentType[] = [
      "joggers",
      "coat",
      "boots",
      "flannel",
      "cardigan",
      "overshirt",
      "long-sleeve-tee",
    ];
    const coldExcluded: readonly GarmentType[] = [
      "lounge-shorts",
      "shorts",
      "short-sleeve-shirt",
      "loafers",
      "polo",
    ];

    const allMax = {
      lounge: "2-weeks",
      everyday: "2-weeks",
      "smart-casual": "2-weeks",
      "business-casual": "2-weeks",
      formal: "never",
    } as const;

    const warmCounts = computeStarterCounts({
      coverage: allMax,
      climate: "mostly-warm",
    });
    for (const garmentType of warmExcluded) {
      expect(warmCounts[garmentType]).toBe(0);
    }

    const coldCounts = computeStarterCounts({
      coverage: allMax,
      climate: "mostly-cold",
    });
    for (const garmentType of coldExcluded) {
      expect(coldCounts[garmentType]).toBe(0);
    }
  });

  it("scales lounge-shorts at 2.0 wears/wash (capped at 7) in warm and four-season climates", () => {
    const expectedByCoverage = [
      ["never", 0],
      ["rarely", 1],
      ["1-2-days", 1],
      ["3-5-days", 3],
      ["7-10-days", 5],
      ["2-weeks", 7],
    ] as const;

    for (const climate of ["four-season", "mostly-warm"] as const) {
      for (const [coverage, expected] of expectedByCoverage) {
        const counts = computeStarterCounts({
          coverage: {
            ...DEFAULT_STARTER_ROUTINE.coverage,
            lounge: coverage,
          },
          climate,
        });
        expect(counts["lounge-shorts"]).toBe(expected);
      }
    }
  });

  it("scales joggers at 2.5 wears/wash (capped at 6) and keeps base tops uncapped through 2 weeks", () => {
    const expectedJoggers = [
      ["never", 0],
      ["rarely", 1],
      ["1-2-days", 1],
      ["3-5-days", 2],
      ["7-10-days", 4],
      ["2-weeks", 6],
    ] as const;

    for (const climate of ["four-season", "mostly-cold"] as const) {
      for (const [coverage, expected] of expectedJoggers) {
        const counts = computeStarterCounts({
          coverage: {
            ...DEFAULT_STARTER_ROUTINE.coverage,
            lounge: coverage,
          },
          climate,
        });
        expect(counts.joggers).toBe(expected);
      }
    }

    const warmTwoWeekLounge = computeStarterCounts({
      coverage: {
        lounge: "2-weeks",
        everyday: "never",
        "smart-casual": "never",
        "business-casual": "never",
        formal: "never",
      },
      climate: "mostly-warm",
    });
    expect(warmTwoWeekLounge["crewneck-tee"]).toBe(12);
    expect(warmTwoWeekLounge["lounge-shorts"]).toBe(7);

    const coldTwoWeekBiz = computeStarterCounts({
      coverage: {
        lounge: "never",
        everyday: "never",
        "smart-casual": "never",
        "business-casual": "2-weeks",
        formal: "never",
      },
      climate: "mostly-cold",
    });
    expect(coldTwoWeekBiz["button-down"]).toBe(10);
    expect(coldTwoWeekBiz.trousers).toBe(3);

    const fiveDayCasual = computeStarterCounts({
      coverage: {
        lounge: "never",
        everyday: "3-5-days",
        "smart-casual": "never",
        "business-casual": "never",
        formal: "never",
      },
      climate: "four-season",
    });
    expect(fiveDayCasual.jeans).toBe(2);
    expect(fiveDayCasual.sneakers).toBe(2);
  });

  it("syncs non-destructively when adding or retiring a dress tier", () => {
    const initialRoutine: StarterRoutine = {
      coverage: {
        lounge: "3-5-days",
        everyday: "3-5-days",
        "smart-casual": "1-2-days",
        "business-casual": "never",
        formal: "never",
      },
      climate: "four-season",
    };
    const initialItems = buildStarterCapsule("mid-cool", initialRoutine);

    // Promote user to a business-casual job while keeping existing items
    const officeRoutine: StarterRoutine = {
      ...initialRoutine,
      coverage: {
        ...initialRoutine.coverage,
        "business-casual": "3-5-days",
      },
    };
    const addPlan = planRoutineSync(initialItems, "mid-cool", officeRoutine);
    expect(addPlan.toAdd.length).toBeGreaterThan(0);
    expect(addPlan.toAdd.some((item) => item.garmentType === "trousers")).toBe(
      true,
    );
    expect(addPlan.toAdd.every((item) => item.status === "Need")).toBe(true);

    // Mark trousers Owned and blazer Upgrade, then retire business-casual back to never
    const itemsWithOwnedAndUpgrade = addPlan.nextItems.map((item) => {
      if (item.garmentType === "trousers") {
        return { ...item, status: "Owned" as const };
      }
      if (item.garmentType === "blazer") {
        return { ...item, status: "Upgrade" as const };
      }
      return item;
    });

    const retirePlan = planRoutineSync(
      itemsWithOwnedAndUpgrade,
      "mid-cool",
      initialRoutine,
    );
    expect(retirePlan.toRemoveIds.length).toBeGreaterThan(0);
    // Owned trousers and Upgrade blazer MUST never be removed
    expect(
      retirePlan.nextItems.some(
        (item) => item.garmentType === "trousers" && item.status === "Owned",
      ),
    ).toBe(true);
    expect(
      retirePlan.nextItems.some(
        (item) => item.garmentType === "blazer" && item.status === "Upgrade",
      ),
    ).toBe(true);
    // All removed items must have been Need
    const removedSet = new Set(retirePlan.toRemoveIds);
    for (const item of itemsWithOwnedAndUpgrade) {
      if (removedSet.has(item.id)) {
        expect(item.status).toBe("Need");
      }
    }
  });

  it("keeps plain-English titles without (2) suffixes and unique IDs across sync trim + expand", () => {
    const warmRoutine: StarterRoutine = {
      coverage: {
        lounge: "2-weeks",
        everyday: "never",
        "smart-casual": "never",
        "business-casual": "never",
        formal: "never",
      },
      climate: "mostly-warm",
    };
    const seeded = buildStarterCapsule("mid-cool", warmRoutine);
    // #189: pick the first repeated canonical crewneck-tee color (Olive) so
    // the trim+expand ID/title test exercises a real 2nd copy.
    const oliveTees = seeded.filter(
      (item) =>
        item.garmentType === "crewneck-tee" && item.colorName === "Olive",
    );
    expect(oliveTees.length).toBeGreaterThanOrEqual(2);
    const secondOliveTeeId = oliveTees[1]?.id;
    const fourteenTees = seeded.map((item) =>
      item.id === secondOliveTeeId
        ? { ...item, status: "Owned" as const }
        : item,
    );

    const leanRoutine: StarterRoutine = {
      coverage: {
        lounge: "rarely",
        everyday: "never",
        "smart-casual": "never",
        "business-casual": "never",
        formal: "never",
      },
      climate: "mostly-warm",
    };
    const trimmed = planRoutineSync(fourteenTees, "mid-cool", leanRoutine);
    const expanded = planRoutineSync(
      trimmed.nextItems,
      "mid-cool",
      warmRoutine,
    );

    const expandedTees = expanded.nextItems.filter(
      (item) => item.garmentType === "crewneck-tee",
    );
    expect(new Set(expandedTees.map((item) => item.id)).size).toBe(
      expandedTees.length,
    );
    expect(
      expandedTees.some(
        (item) => item.id === secondOliveTeeId && item.status === "Owned",
      ),
    ).toBe(true);
    expect(expandedTees.every((item) => !/\(\d+\)$/.test(item.title))).toBe(
      true,
    );
  });

  it("distributes knitwear pool across sweater and cardigan on all tracks and sizes direct long-sleeve-tee for 100% cold casual top coverage", () => {
    expect(GARMENT_POOLS_BY_TRACK.menswear.map((pool) => pool.id)).toEqual([
      "knitwear",
      "casual-fleece",
    ]);
    for (const track of WARDROBE_TRACKS) {
      expect(
        GARMENT_POOLS_BY_TRACK[track].find((pool) => pool.id === "knitwear")
          ?.types,
      ).toEqual(["sweater", "cardigan"]);
    }

    // Knitwear pool: 1 -> Sweater only; 2 -> Sweater + Cardigan regardless of
    // business-casual coverage; 3 -> 2 Sweater + 1 Cardigan.
    // One-knit floor survives only for low-volume cold routines (all rarely/never);
    // regular smart-casual (1-2-days+) seeds two knits minimum.
    const oneKnit = computeStarterCounts({
      coverage: {
        lounge: "never",
        everyday: "never",
        "smart-casual": "rarely",
        "business-casual": "never",
        formal: "never",
      },
      climate: "four-season",
    });
    expect([oneKnit.sweater, oneKnit.cardigan]).toEqual([1, 0]);

    const twoKnitFloor = computeStarterCounts({
      coverage: {
        lounge: "never",
        everyday: "never",
        "smart-casual": "1-2-days",
        "business-casual": "never",
        formal: "never",
      },
      climate: "four-season",
    });
    expect([twoKnitFloor.sweater, twoKnitFloor.cardigan]).toEqual([1, 1]);

    const twoKnits = computeStarterCounts({
      coverage: {
        lounge: "never",
        everyday: "never",
        "smart-casual": "3-5-days",
        "business-casual": "3-5-days",
        formal: "never",
      },
      climate: "four-season",
    });
    expect([twoKnits.sweater, twoKnits.cardigan]).toEqual([1, 1]);

    const threeKnits = computeStarterCounts({
      coverage: {
        lounge: "never",
        everyday: "never",
        "smart-casual": "2-weeks",
        "business-casual": "2-weeks",
        formal: "never",
      },
      climate: "mostly-cold",
    });
    expect([threeKnits.sweater, threeKnits.cardigan]).toEqual([2, 1]);

    // Direct fixed long-sleeve-tee sizing gives 100% cold casual top coverage
    // in mostly-cold for 5, 9, and 14 days without cold-casual-tops pooling.
    for (const [coverage, days] of [
      ["3-5-days", 5],
      ["7-10-days", 9],
      ["2-weeks", 14],
    ] as const) {
      const routine: StarterRoutine = {
        coverage: {
          lounge: coverage,
          everyday: "never",
          "smart-casual": "never",
          "business-casual": "never",
          formal: "never",
        },
        climate: "mostly-cold",
      };
      const demand = computeScheduleDemand(routine, "menswear");
      const counts = computeStarterCounts(routine, "menswear");
      const totalCasualTops =
        counts["crewneck-tee"] + counts["long-sleeve-tee"];
      expect(demand.fixedCounts["long-sleeve-tee"]).toBe(
        Math.max(1, Math.round(days * 0.35)),
      );
      expect(counts["long-sleeve-tee"]).toBe(
        demand.fixedCounts["long-sleeve-tee"],
      );
      expect(totalCasualTops).toBe(
        Math.round(days * 0.55) + Math.round(days * 0.35),
      );
    }
  });

  it("syncs GARMENT_POOLS by combined total so user silhouette swaps stay respected", () => {
    const twoKnitRoutine: StarterRoutine = {
      coverage: {
        lounge: "never",
        everyday: "never",
        "smart-casual": "3-5-days",
        "business-casual": "3-5-days",
        formal: "never",
      },
      climate: "four-season",
    };
    const threeKnitRoutine: StarterRoutine = {
      ...twoKnitRoutine,
      coverage: {
        ...twoKnitRoutine.coverage,
        "smart-casual": "2-weeks",
        "business-casual": "2-weeks",
      },
    };
    const oneKnitRoutine: StarterRoutine = {
      ...twoKnitRoutine,
      coverage: {
        ...twoKnitRoutine.coverage,
        "smart-casual": "rarely",
        "business-casual": "never",
      },
    };

    // User swaps seeded Cardigan into a Sweater -> still 2 knits total
    const seeded = buildStarterCapsule("mid-cool", twoKnitRoutine);
    const swapped = seeded.map((item) =>
      item.garmentType === "cardigan"
        ? {
            ...item,
            garmentType: "sweater" as const,
            title: "Charcoal Sweater",
          }
        : item,
    );

    const noOpSync = planRoutineSync(swapped, "mid-cool", twoKnitRoutine);
    expect(
      noOpSync.toAdd.some(
        (item) =>
          item.garmentType === "sweater" || item.garmentType === "cardigan",
      ),
    ).toBe(false);
    expect(noOpSync.toRemoveIds).toHaveLength(0);

    // Growing knit pool 2 -> 3 adds the missing Cardigan (not another Sweater)
    const grownSync = planRoutineSync(swapped, "mid-cool", threeKnitRoutine);
    const addedKnits = grownSync.toAdd.filter((item) =>
      ["sweater", "cardigan"].includes(item.garmentType),
    );
    expect(addedKnits).toHaveLength(1);
    expect(addedKnits[0]?.garmentType).toBe("cardigan");

    // Mark Cardigan Owned, then shrink pool 3 -> 1: keeps Owned Cardigan and trims Need items in reverse priority
    const withOwnedCardigan = grownSync.nextItems.map((item) =>
      item.garmentType === "cardigan"
        ? { ...item, status: "Owned" as const }
        : item,
    );
    const shrunkSync = planRoutineSync(
      withOwnedCardigan,
      "mid-cool",
      oneKnitRoutine,
    );
    const remainingKnits = shrunkSync.nextItems.filter((item) =>
      ["sweater", "cardigan"].includes(item.garmentType),
    );
    expect(remainingKnits).toHaveLength(1);
    expect(remainingKnits[0]?.garmentType).toBe("cardigan");
    expect(remainingKnits[0]?.status).toBe("Owned");
  });

  it("distributes casual-fleece round-robin across hoodie and sweatshirt and recognizes locked sweatshirt swaps", () => {
    const oneFleeceRoutine: StarterRoutine = {
      coverage: {
        lounge: "1-2-days",
        everyday: "never",
        "smart-casual": "never",
        "business-casual": "never",
        formal: "never",
      },
      climate: "four-season",
    };
    const twoFleeceRoutine: StarterRoutine = {
      ...oneFleeceRoutine,
      coverage: {
        ...oneFleeceRoutine.coverage,
        lounge: "7-10-days",
        everyday: "3-5-days",
      },
    };
    const threeFleeceRoutine: StarterRoutine = {
      ...oneFleeceRoutine,
      coverage: {
        ...oneFleeceRoutine.coverage,
        lounge: "2-weeks",
      },
    };

    for (const track of WARDROBE_TRACKS) {
      const oneCounts = computeStarterCounts(oneFleeceRoutine, track);
      expect([oneCounts.hoodie, oneCounts.sweatshirt]).toEqual([1, 0]);

      const twoCounts = computeStarterCounts(twoFleeceRoutine, track);
      expect([twoCounts.hoodie, twoCounts.sweatshirt]).toEqual([1, 1]);

      const threeCounts = computeStarterCounts(threeFleeceRoutine, track);
      expect([threeCounts.hoodie, threeCounts.sweatshirt]).toEqual([2, 1]);

      // One saved Owned hoodie satisfies casual-fleece = 1 across all tracks without adding a sweatshirt or second hoodie.
      const savedWithHoodie = buildStarterCapsule(
        "mid-cool",
        oneFleeceRoutine,
        undefined,
        undefined,
        track,
      ).map((item) =>
        item.garmentType === "hoodie"
          ? { ...item, status: "Owned" as const }
          : item,
      );
      const savedHoodieSync = planRoutineSync(
        savedWithHoodie,
        "mid-cool",
        oneFleeceRoutine,
        undefined,
        undefined,
        track,
      );
      expect(
        savedHoodieSync.toAdd.filter(
          (item) =>
            item.garmentType === "hoodie" || item.garmentType === "sweatshirt",
        ),
      ).toHaveLength(0);
      expect(savedHoodieSync.toRemoveIds).toHaveLength(0);
    }

    // Swapping the seeded hoodie into a sweatshirt satisfies casual-fleece = 1 with no churn.
    const seededOne = buildStarterCapsule("mid-cool", oneFleeceRoutine);
    const swappedToSweatshirt = seededOne.map((item) =>
      item.garmentType === "hoodie"
        ? {
            ...item,
            garmentType: "sweatshirt" as const,
            title: "Light Gray Crewneck Sweatshirt",
          }
        : item,
    );
    const noOpSync = planRoutineSync(
      swappedToSweatshirt,
      "mid-cool",
      oneFleeceRoutine,
    );
    expect(
      noOpSync.toAdd.some(
        (item) =>
          item.garmentType === "hoodie" || item.garmentType === "sweatshirt",
      ),
    ).toBe(false);
    expect(noOpSync.toRemoveIds).toHaveLength(0);

    // Growing casual-fleece 1 -> 2 when sweatshirt is held adds the missing hoodie.
    const grownSync = planRoutineSync(
      swappedToSweatshirt,
      "mid-cool",
      twoFleeceRoutine,
    );
    const addedFleece = grownSync.toAdd.filter(
      (item) =>
        item.garmentType === "hoodie" || item.garmentType === "sweatshirt",
    );
    expect(addedFleece).toHaveLength(1);
    expect(addedFleece[0]?.garmentType).toBe("hoodie");

    // Marking sweatshirt Owned and shrinking 2 -> 1 preserves Owned sweatshirt and trims Need hoodie.
    const withOwnedSweatshirt = grownSync.nextItems.map((item) =>
      item.garmentType === "sweatshirt"
        ? { ...item, status: "Owned" as const }
        : item,
    );
    const shrunkSync = planRoutineSync(
      withOwnedSweatshirt,
      "mid-cool",
      oneFleeceRoutine,
    );
    const remainingFleece = shrunkSync.nextItems.filter(
      (item) =>
        item.garmentType === "hoodie" || item.garmentType === "sweatshirt",
    );
    expect(remainingFleece).toHaveLength(1);
    expect(remainingFleece[0]?.garmentType).toBe("sweatshirt");
    expect(remainingFleece[0]?.status).toBe("Owned");
  });

  it("trims surplus Need items in active pool order while preserving Owned and Upgrade", () => {
    // Post-#201 menswear knitwear pool is ["sweater", "cardigan"] regardless
    // of business-casual coverage: fresh 3-knit seeds 2 sweater + 1 cardigan,
    // and shrinking 3 -> 2 trims cardigan Need before sweater Need.
    const threeKnitRoutine: StarterRoutine = {
      coverage: {
        lounge: "rarely",
        everyday: "3-5-days",
        "smart-casual": "2-weeks",
        "business-casual": "2-weeks",
        formal: "never",
      },
      climate: "four-season",
    };
    const twoKnitNoBizRoutine: StarterRoutine = {
      coverage: {
        lounge: "rarely",
        everyday: "3-5-days",
        "smart-casual": "1-2-days",
        "business-casual": "never",
        formal: "never",
      },
      climate: "four-season",
    };

    const seeded = buildStarterCapsule("mid-cool", threeKnitRoutine);
    const trimmed = planRoutineSync(seeded, "mid-cool", twoKnitNoBizRoutine);
    const remainingKnitTypes = trimmed.nextItems
      .filter((item) => ["sweater", "cardigan"].includes(item.garmentType))
      .map((item) => item.garmentType);
    expect(remainingKnitTypes).toEqual(["sweater", "sweater"]);

    // When cardigan is Owned (protected) and one sweater is Upgrade (protected),
    // the unprotected sweater Need is trimmed instead.
    let markedSweaterUpgrade = false;
    const withOwnedCardigan = seeded.map((item) => {
      if (item.garmentType === "cardigan") {
        return { ...item, status: "Owned" as const };
      }
      if (!markedSweaterUpgrade && item.garmentType === "sweater") {
        markedSweaterUpgrade = true;
        return { ...item, status: "Upgrade" as const };
      }
      return item;
    });
    const protectedTrim = planRoutineSync(
      withOwnedCardigan,
      "mid-cool",
      twoKnitNoBizRoutine,
    );
    const protectedKnitTypes = protectedTrim.nextItems
      .filter((item) => ["sweater", "cardigan"].includes(item.garmentType))
      .map((item) => `${item.garmentType}:${item.status}`);
    expect(protectedKnitTypes).toEqual(["sweater:Upgrade", "cardigan:Owned"]);
  });

  it("picks missing planned colors on sync when retained items skip earlier sequence entries", () => {
    // Non-pooled case: Soft White then Light Blue crewneck tee; keep Light Blue Owned, shrink, then restore
    const twoDayWarm: StarterRoutine = {
      coverage: {
        lounge: "1-2-days",
        everyday: "never",
        "smart-casual": "never",
        "business-casual": "never",
        formal: "never",
      },
      climate: "mostly-warm",
    };
    const rarelyWarm: StarterRoutine = {
      ...twoDayWarm,
      coverage: { ...twoDayWarm.coverage, lounge: "rarely" },
    };

    const seededWarm = buildStarterCapsule("mid-cool", twoDayWarm);
    // #189: twoDayWarm seeds Olive + Stone crewneck-tees; mark the 2nd (Stone)
    // Owned, shrink, then restore -> adds missing 1st (Olive).
    const warmWithSecondOwned = seededWarm.map((item) =>
      item.garmentType === "crewneck-tee" && item.colorName === "Stone"
        ? { ...item, status: "Owned" as const }
        : item,
    );
    const trimmedWarm = planRoutineSync(
      warmWithSecondOwned,
      "mid-cool",
      rarelyWarm,
    );
    expect(
      trimmedWarm.nextItems.filter(
        (item) => item.garmentType === "crewneck-tee",
      ),
    ).toHaveLength(1);

    const restoredFromSecond = planRoutineSync(
      trimmedWarm.nextItems,
      "mid-cool",
      twoDayWarm,
    );
    const restoredTees = restoredFromSecond.toAdd.filter(
      (item) => item.garmentType === "crewneck-tee",
    );
    expect(restoredTees).toHaveLength(1);
    expect(restoredTees[0]?.colorName).toBe("Olive");

    // Symmetric case: Olive retained -> restoring adds Stone
    const warmWithFirstOwned = seededWarm.map((item) =>
      item.garmentType === "crewneck-tee" && item.colorName === "Olive"
        ? { ...item, status: "Owned" as const }
        : item,
    );
    const trimmedToFirst = planRoutineSync(
      warmWithFirstOwned,
      "mid-cool",
      rarelyWarm,
    );
    const restoredFromFirst = planRoutineSync(
      trimmedToFirst.nextItems,
      "mid-cool",
      twoDayWarm,
    );
    const addedAfterFirst = restoredFromFirst.toAdd.filter(
      (item) => item.garmentType === "crewneck-tee",
    );
    expect(addedAfterFirst).toHaveLength(1);
    expect(addedAfterFirst[0]?.colorName).toBe("Charcoal");

    // Direct fixed long-sleeve-tee case: keep Olive Owned, shrink, then restore
    const nineDayCold: StarterRoutine = {
      coverage: {
        lounge: "7-10-days",
        everyday: "never",
        "smart-casual": "never",
        "business-casual": "never",
        formal: "never",
      },
      climate: "mostly-cold",
    };
    const rarelyCold: StarterRoutine = {
      ...nineDayCold,
      coverage: { ...nineDayCold.coverage, lounge: "rarely" },
    };
    const seededCold = buildStarterCapsule("mid-cool", nineDayCold);
    const coldWithOliveRetained = seededCold.map((item) =>
      item.garmentType === "long-sleeve-tee" && item.colorName === "Olive"
        ? { ...item, status: "Owned" as const }
        : item,
    );
    const trimmedCold = planRoutineSync(
      coldWithOliveRetained,
      "mid-cool",
      rarelyCold,
    );
    const restoredCold = planRoutineSync(
      trimmedCold.nextItems,
      "mid-cool",
      nineDayCold,
    );
    const addedLongSleeves = restoredCold.toAdd.filter(
      (item) => item.garmentType === "long-sleeve-tee",
    );
    expect(addedLongSleeves).toHaveLength(2);
    expect(addedLongSleeves.some((item) => item.colorName === "Olive")).toBe(
      false,
    );
  });

  it("reports protectedSurplusCount when non-Need items exceed routine targets", () => {
    const routine: StarterRoutine = {
      coverage: {
        lounge: "3-5-days",
        everyday: "never",
        "smart-casual": "never",
        "business-casual": "never",
        formal: "never",
      },
      climate: "mostly-warm",
    };
    const leanRoutine: StarterRoutine = {
      ...routine,
      coverage: { ...routine.coverage, lounge: "1-2-days" },
    };

    const seeded = buildSeededCloset("mid-cool", routine);
    const exactPlan = planRoutineSync(seeded, "mid-cool", routine);
    expect(exactPlan.toAdd).toHaveLength(0);
    expect(exactPlan.toRemoveIds).toHaveLength(0);
    expect(exactPlan.protectedSurplusCount).toBe(0);

    // Mark all items Owned so nothing can be removed when shrinking to 1-2 days
    const allOwned = seeded.map((item) => ({
      ...item,
      status: "Owned" as const,
      // Sock groups must stay validator-clean: an Owned sock group always
      // owns its full target, unlike the status-only clothing flip.
      ...(isSockGarmentType(item.garmentType)
        ? { ownedCount: item.targetCount ?? 0 }
        : {}),
    }));
    const surplusPlan = planRoutineSync(allOwned, "mid-cool", leanRoutine);
    expect(surplusPlan.toAdd).toHaveLength(0);
    expect(surplusPlan.toRemoveIds).toHaveLength(0);
    expect(surplusPlan.protectedSurplusCount).toBe(5);
  });

  it("syncs non-destructively on newly added palettes while preserving Owned and Upgrade pieces", () => {
    const baseRoutine: StarterRoutine = {
      coverage: {
        lounge: "3-5-days",
        everyday: "3-5-days",
        "smart-casual": "rarely",
        "business-casual": "never",
        formal: "never",
      },
      climate: "mostly-warm",
    };
    const expandedRoutine: StarterRoutine = {
      ...baseRoutine,
      coverage: {
        ...baseRoutine.coverage,
        "business-casual": "3-5-days",
      },
    };

    const initialItems = buildStarterCapsule("light-warm", baseRoutine);
    const itemsWithOwned = initialItems.map((item, idx) =>
      idx === 0 ? { ...item, status: "Owned" as const } : item,
    );

    const addPlan = planRoutineSync(
      itemsWithOwned,
      "light-warm",
      expandedRoutine,
    );
    expect(addPlan.toAdd.length).toBeGreaterThan(0);
    expect(addPlan.toAdd.every((item) => item.status === "Need")).toBe(true);
    expect(
      addPlan.toAdd.some((item) => item.colorName === "Chocolate Brown"),
    ).toBe(true);

    const withUpgrade = addPlan.nextItems.map((item) =>
      item.garmentType === "trousers"
        ? { ...item, status: "Upgrade" as const }
        : item,
    );
    const retirePlan = planRoutineSync(withUpgrade, "light-warm", baseRoutine);
    expect(
      retirePlan.nextItems.some(
        (item) => item.garmentType === "trousers" && item.status === "Upgrade",
      ),
    ).toBe(true);
    expect(
      retirePlan.nextItems.some(
        (item) => item.id === itemsWithOwned[0]?.id && item.status === "Owned",
      ),
    ).toBe(true);
  });

  it("scales accent seeding across colorAppetite levels and reaches accentTertiary for all 8 palettes", () => {
    for (const paletteId of PALETTE_IDS) {
      const fullPalette = resolvePalette(paletteId, "rich");
      const balancedPalette = resolvePalette(paletteId, "balanced");

      const countAccents = (appetite: (typeof COLOR_APPETITES)[number]) => {
        const resolved = resolvePalette(paletteId, appetite);
        const accentNames = new Set(resolved.accents);
        const accentItems = buildStarterCapsule(
          paletteId,
          DEFAULT_STARTER_ROUTINE,
          appetite,
        ).filter((item) => accentNames.has(item.colorName));
        return {
          total: accentItems.length,
          distinctNames: new Set(accentItems.map((item) => item.colorName)),
        };
      };

      const minimal = countAccents("minimal");
      const balanced = countAccents("balanced");
      const rich = countAccents("rich");

      expect(minimal.distinctNames).toEqual(new Set([fullPalette.accents[0]]));
      expect(balanced.distinctNames).toEqual(new Set(balancedPalette.accents));
      expect(rich.distinctNames).toEqual(new Set(fullPalette.accents));
      expect(minimal.total).toBeGreaterThan(0);
      expect(minimal.total).toBeLessThan(balanced.total);
      expect(balanced.total).toBeLessThan(rich.total);

      if (paletteId === "light-cool") {
        const womensBalancedPalette = resolvePalette(
          paletteId,
          "balanced",
          undefined,
          "womenswear",
        );
        const womensRichPalette = resolvePalette(
          paletteId,
          "rich",
          undefined,
          "womenswear",
        );
        const womensBalanced = buildStarterCapsule(
          paletteId,
          DEFAULT_STARTER_ROUTINE,
          "balanced",
          undefined,
          "womenswear",
        ).filter((item) =>
          new Set(womensBalancedPalette.accents).has(item.colorName),
        ).length;
        const womensRich = buildStarterCapsule(
          paletteId,
          DEFAULT_STARTER_ROUTINE,
          "rich",
          undefined,
          "womenswear",
        ).filter((item) =>
          new Set(womensRichPalette.accents).has(item.colorName),
        ).length;
        expect(womensBalanced).toBeLessThan(womensRich);
      }
    }
  });

  it("keeps Light Cool leather consistent, avoids double Sage/Soft White bloat, and spreads rich accents", () => {
    const routine: StarterRoutine = {
      coverage: {
        lounge: "7-10-days",
        everyday: "3-5-days",
        "smart-casual": "1-2-days",
        "business-casual": "rarely",
        formal: "never",
      },
      climate: "four-season",
    };

    const items = buildStarterCapsule("light-cool", routine, "rich");

    const leatherTypes = new Set<GarmentType>([
      "boots",
      "loafers",
      "dress-shoes",
      "belt",
    ]);
    const leatherItems = items.filter((item) =>
      leatherTypes.has(item.garmentType),
    );
    expect(leatherItems).toHaveLength(4);

    // Issue #66 (refined) + #86: material/finish roles are decoupled from
    // palette pools — boots/dress-shoes/belt keep smooth-leather leads (the
    // shared single-belt/watch cohesion lead is intentional) while the
    // soft-shoe loafers lead prefers a smooth-leather tone and keeps the
    // eligible suede-affine neutral as its permitted fallback. There is NO
    // cross-type distinctness floor: formality differentiates via silhouette
    // and material copy, not color exclusivity.
    for (const item of leatherItems) {
      if (item.garmentType === "loafers") {
        expect(
          SMOOTH_LEATHER_TONE_SET.has(item.colorName) ||
            SUEDE_NEUTRAL_SET.has(item.colorName),
        ).toBe(true);
      } else {
        expect(SMOOTH_LEATHER_TONE_SET.has(item.colorName)).toBe(true);
      }
    }

    const crewneckTees = items.filter(
      (item) => item.garmentType === "crewneck-tee",
    );
    // Menswear crewneck-tee reduces Soft White -> White (contrast-caution),
    // so no tee ever seeds as Soft White.
    expect(
      crewneckTees.filter((item) => item.colorName === "Soft White"),
    ).toHaveLength(0);
    const teeColors = new Set(crewneckTees.map((item) => item.colorName));
    // #173: common accents stay off crewneck tees when cold focal layers are
    // in scope, so tees repeat canonical shades while Powder Pink lands on
    // warm shirting only (the Cold-season pastel guard keeps it off the
    // trailing Cold long-sleeve-tee slot).
    expect(teeColors.has("Powder Pink")).toBe(false);

    expect(
      items.filter((item) => item.colorName === "Burgundy").length,
    ).toBeGreaterThanOrEqual(2);
    expect(
      items.filter((item) => item.colorName === "Pine Green").length,
    ).toBeGreaterThanOrEqual(1);
    const knitwear = items.filter(
      (item) =>
        item.garmentType === "cardigan" || item.garmentType === "sweater",
    );
    expect(knitwear.some((item) => item.garmentType === "sweater")).toBe(true);
    expect(knitwear.some((item) => item.garmentType === "cardigan")).toBe(true);
    expect(knitwear.some((item) => item.colorName === "Powder Pink")).toBe(
      false,
    );
    const powderPinkCount = items.filter(
      (item) => item.colorName === "Powder Pink",
    ).length;
    expect(powderPinkCount).toBeGreaterThanOrEqual(1);
    // Cold-season pastel guard: with non-pastel accents available, Powder
    // Pink seeds only on Warm/Year-Round slots, never Cold ones.
    expect(
      items.some(
        (item) => item.colorName === "Powder Pink" && item.season === "Cold",
      ),
    ).toBe(false);

    const loungeShorts = items.filter(
      (item) => item.garmentType === "lounge-shorts",
    );
    expect(loungeShorts.length).toBeGreaterThanOrEqual(5);
    // #116 + #189 + #191: light-cool menswear joggers reduce Slate Blue -> Navy
    // (woven Taupe/Sand/Khaki are niche on men's fleece), while lounge-shorts
    // admit common (minOrdinal: 1) Slate Blue on secondary slots.
    const loungeShortsAnchors = new Set([
      "Charcoal",
      "Light Gray",
      "Slate Blue",
    ]);
    for (const item of loungeShorts) {
      expect(loungeShortsAnchors.has(item.colorName)).toBe(true);
    }
    expect(new Set(loungeShorts.map((item) => item.colorName)).size).toBe(3);

    const joggers = items.filter((item) => item.garmentType === "joggers");
    expect(joggers.length).toBeGreaterThanOrEqual(4);
    const joggerAnchors = new Set(["Charcoal", "Light Gray", "Navy"]);
    for (const item of joggers) {
      expect(joggerAnchors.has(item.colorName)).toBe(true);
    }
    expect(new Set(joggers.map((item) => item.colorName)).size).toBe(3);

    const warmCollaredColors = items
      .filter(
        (item) =>
          item.garmentType === "short-sleeve-shirt" ||
          item.garmentType === "polo",
      )
      .map((item) => item.colorName);
    // Soft White leads short-sleeve-shirt #1, Powder Pink takes short-sleeve #2
    // (teal demoted to niche on short-sleeve-shirt), and Dusty Blue takes polo.
    expect(warmCollaredColors).toEqual([
      "Soft White",
      "Powder Pink",
      "Dusty Blue",
    ]);

    const overshirtColors = items
      .filter((item) => item.garmentType === "overshirt")
      .map((item) => item.colorName);
    expect(overshirtColors).toEqual(["Sage"]);
  });

  it("keeps Everyday 7-10 menswear off white jeans and anchors crewneck-tee slot 1 on White (#222)", () => {
    const coverage = {
      lounge: "7-10-days",
      everyday: "7-10-days",
      "smart-casual": "1-2-days",
      "business-casual": "rarely",
      formal: "rarely",
    } as const;
    const routine: StarterRoutine = { coverage, climate: "four-season" };

    for (const appetite of ["balanced", "rich"] as const) {
      const items = buildStarterCapsule("light-cool", routine, appetite);
      const colorsOf = (type: GarmentType) =>
        items
          .filter((item) => item.garmentType === type)
          .map((item) => item.colorName);

      // No Soft White jeans claim -> sneakers keep their white lead (#66).
      expect(colorsOf("jeans")).toEqual(["Charcoal", "Slate Blue", "Taupe"]);
      expect(colorsOf("sneakers")).toEqual(["Soft White", "Light Gray"]);
      const tees = colorsOf("crewneck-tee");
      expect(tees[0]).toBe("White");
      expect(tees).toContain("Light Gray");
      expect(tees).toContain("Charcoal");
      // Sage never outranks the neutral staples for slot 1.
      expect(tees.indexOf("Sage")).not.toBe(0);
    }

    // The Everyday 3-5 baseline is unchanged by the fix.
    const baseline: StarterRoutine = {
      coverage: { ...coverage, everyday: "3-5-days" },
      climate: "four-season",
    };
    for (const appetite of ["balanced", "rich"] as const) {
      const items = buildStarterCapsule("light-cool", baseline, appetite);
      const tees = items.filter((item) => item.garmentType === "crewneck-tee");
      expect(tees[0]?.colorName).toBe("White");
      expect(
        items.some(
          (item) =>
            item.garmentType === "jeans" && item.colorName === "Soft White",
        ),
      ).toBe(false);
    }
  });

  it("keeps layerMid reachable and avoids non-adjacent slot collisions across all 8 palettes", () => {
    const wfhCasual: StarterRoutine = {
      coverage: {
        lounge: "7-10-days",
        everyday: "3-5-days",
        "smart-casual": "1-2-days",
        "business-casual": "rarely",
        formal: "never",
      },
      climate: "four-season",
    };
    const officeCold: StarterRoutine = {
      coverage: {
        lounge: "1-2-days",
        everyday: "1-2-days",
        "smart-casual": "3-5-days",
        "business-casual": "7-10-days",
        formal: "never",
      },
      climate: "mostly-cold",
    };
    const warmCasual: StarterRoutine = {
      coverage: {
        lounge: "3-5-days",
        everyday: "7-10-days",
        "smart-casual": "3-5-days",
        "business-casual": "rarely",
        formal: "never",
      },
      climate: "mostly-warm",
    };

    for (const routine of [warmCasual]) {
      expect(
        buildStarterCapsule("mid-cool", routine, "rich").some(
          (item) => item.colorName === "Pine Green",
        ),
      ).toBe(true);
      expect(
        buildStarterCapsule("mid-warm", routine, "rich").some(
          (item) => item.colorName === "Forest Green",
        ),
      ).toBe(true);
    }

    expect(
      buildStarterCapsule("mid-warm", wfhCasual, "rich").some(
        (item) => item.colorName === "Forest Green",
      ),
    ).toBe(true);

    for (const routine of [wfhCasual]) {
      expect(
        buildStarterCapsule("mid-cool", routine, "balanced").some(
          (item) => item.colorName === "Pine Green",
        ),
      ).toBe(true);
      expect(
        buildStarterCapsule("mid-warm", routine, "balanced").some(
          (item) => item.colorName === "Forest Green",
        ),
      ).toBe(true);
    }

    const crispCoolChinos = buildStarterCapsule(
      "crisp-cool",
      officeCold,
      "rich",
    )
      .filter((item) => item.garmentType === "chinos")
      .map((item) => item.colorName);
    // #189: Pewter and Charcoal are canonical on chinos while Light Gray is
    // common and Slate Blue is niche.
    expect(crispCoolChinos).toEqual(["Pewter", "Charcoal", "Light Gray"]);

    const crispWarmWfh = buildStarterCapsule("crisp-warm", wfhCasual, "rich");
    for (const item of crispWarmWfh.filter(
      (entry) =>
        entry.garmentType === "joggers" ||
        entry.garmentType === "lounge-shorts",
    )) {
      expect(item.colorName).not.toBe("Sky Blue");
    }
    expect(
      crispWarmWfh.find((entry) => entry.garmentType === "watch")?.colorName,
    ).toBe("Brushed Steel");
    const crispWarmFirstNineTees = crispWarmWfh
      .filter((entry) => entry.garmentType === "crewneck-tee")
      .slice(0, 9)
      .map((entry) => entry.colorName);
    // #173 + #189 + #191: canonical repeats hold 4 distinct shades across
    // warm palettes while gamut reduction shifts off-white/soft-white leads.
    expect(new Set(crispWarmFirstNineTees).size).toBe(4);

    const lightWarmFirstEightTees = buildStarterCapsule(
      "light-warm",
      wfhCasual,
      "rich",
    )
      .filter((entry) => entry.garmentType === "crewneck-tee")
      .slice(0, 8)
      .map((entry) => entry.colorName);
    // #201 consolidation frees a focal Pass 4A accent slot onto crewneck-tee
    // (Burgundy), bringing the first 8 tees to 6 distinct shades.
    expect(new Set(lightWarmFirstEightTees).size).toBe(6);
  });

  it("never throws across all 216 (paletteId, colorAppetite, vibrancy, harmony) combinations and matches resolved palette swatches", () => {
    for (const paletteId of PALETTE_IDS) {
      for (const colorAppetite of COLOR_APPETITES) {
        for (const vibrancy of PALETTE_VIBRANCIES) {
          for (const harmony of PALETTE_HARMONIES) {
            const tuning = { vibrancy, harmony };
            const resolved = resolvePalette(paletteId, colorAppetite, tuning);

            const items = buildStarterCapsule(
              paletteId,
              DEFAULT_STARTER_ROUTINE,
              colorAppetite,
              tuning,
            );
            expect(items.length).toBeGreaterThan(0);
            for (const item of items) {
              if (isSockGarmentType(item.garmentType)) {
                expect(
                  CATALOG_SWATCH_ID_BY_HEX.has(normalizeHex(item.colorHex)),
                ).toBe(true);
              } else {
                expect(isInPaletteOrReduced(item, resolved, "menswear")).toBe(
                  true,
                );
              }
            }

            const synced = planRoutineSync(
              items.slice(0, 5),
              paletteId,
              DEFAULT_STARTER_ROUTINE,
              colorAppetite,
              tuning,
            );
            for (const item of synced.nextItems) {
              if (isSockGarmentType(item.garmentType)) {
                expect(
                  CATALOG_SWATCH_ID_BY_HEX.has(normalizeHex(item.colorHex)),
                ).toBe(true);
              } else {
                expect(isInPaletteOrReduced(item, resolved, "menswear")).toBe(
                  true,
                );
              }
            }
          }
        }
      }
    }
  });

  it.each(PALETTE_IDS)(
    "caps vivid statement items at <= 2 total, 0 on Bottoms, and <= 1 on Base Tops for %s",
    (paletteId) => {
      for (const colorAppetite of COLOR_APPETITES) {
        for (const harmony of PALETTE_HARMONIES) {
          const tuning = { vibrancy: "vivid" as const, harmony };
          const resolved = resolvePalette(paletteId, colorAppetite, tuning);
          const statementNames = new Set(
            resolved.swatches
              .filter((swatch) => swatch.isStatement)
              .map((swatch) => swatch.name),
          );

          for (const routine of TEST_ROUTINES) {
            const items = buildStarterCapsule(
              paletteId,
              routine,
              colorAppetite,
              tuning,
            );
            const statementItems = items.filter((item) =>
              statementNames.has(item.colorName),
            );
            const bottomStatements = statementItems.filter(
              (item) => item.category === "Bottoms",
            );
            const baseTopStatements = statementItems.filter(
              (item) => item.category === "Base Tops",
            );

            expect(statementItems.length).toBeLessThanOrEqual(MAX_VIVID_ITEMS);
            expect(bottomStatements).toHaveLength(0);
            expect(baseTopStatements.length).toBeLessThanOrEqual(1);
          }
        }
      }
    },
  );

  it("preserves category variety and distinct vivid swatches in vivid mode", () => {
    const wfhCasual: StarterRoutine = {
      coverage: {
        lounge: "7-10-days",
        everyday: "3-5-days",
        "smart-casual": "1-2-days",
        "business-casual": "rarely",
        formal: "never",
      },
      climate: "four-season",
    };
    const vividRichItems = buildStarterCapsule("mid-cool", wfhCasual, "rich", {
      vibrancy: "vivid",
      harmony: "balanced",
    });
    const tees = vividRichItems.filter(
      (item) => item.garmentType === "crewneck-tee",
    );
    expect(tees.length).toBe(8);
    // #173 + #189 + #191: canonical + soft-white repeats hold 4 distinct
    // staple shades across 8 tees in vivid mode.
    expect(new Set(tees.slice(0, 8).map((item) => item.colorName)).size).toBe(
      4,
    );

    const bottoms = vividRichItems.filter(
      (item) => item.category === "Bottoms",
    );
    expect(
      new Set(bottoms.map((item) => item.colorName)).size,
    ).toBeGreaterThanOrEqual(3);

    // Vivid items stay <= 2 total, split across distinct vivid swatches, and
    // stay on casual/sport/shell garments with <= 1 Base Top and 0 Bottoms.
    const balancedVivid = buildStarterCapsule(
      "mid-cool",
      DEFAULT_STARTER_ROUTINE,
      "balanced",
      { vibrancy: "vivid", harmony: "balanced" },
    );
    const balancedVividPalette = resolvePalette("mid-cool", "balanced", {
      vibrancy: "vivid",
      harmony: "balanced",
    });
    const vividNames = new Set(
      balancedVividPalette.swatches
        .filter((swatch) => swatch.isStatement)
        .map((swatch) => swatch.name),
    );
    const balancedStatementItems = balancedVivid.filter((item) =>
      vividNames.has(item.colorName),
    );
    expect(balancedStatementItems.length).toBeGreaterThanOrEqual(1);
    expect(balancedStatementItems.length).toBeLessThanOrEqual(MAX_VIVID_ITEMS);
    expect(
      new Set(balancedStatementItems.map((item) => item.colorName)).size,
    ).toBe(balancedStatementItems.length);
    expect(
      balancedStatementItems.filter((item) => item.category === "Bottoms"),
    ).toHaveLength(0);
    expect(
      balancedStatementItems.filter((item) => item.category === "Base Tops")
        .length,
    ).toBeLessThanOrEqual(1);
    for (const item of balancedStatementItems) {
      expect(VIVID_ELIGIBLE_GARMENT_TYPES.has(item.garmentType)).toBe(true);
    }

    // Pastel vibrancy generates valid capsules with 0 statement items across all 8 cores
    for (const paletteId of PALETTE_IDS) {
      const pastelItems = buildStarterCapsule(
        paletteId,
        DEFAULT_STARTER_ROUTINE,
        "balanced",
        { vibrancy: "pastel", harmony: "balanced" },
      );
      expect(pastelItems.length).toBeGreaterThan(0);
      expect(
        pastelItems.filter((item) => vividNames.has(item.colorName)),
      ).toHaveLength(0);
    }

    // Light Warm retains Tan leather belt and Light Cool retains Dark Brown under Bright pop
    const lightWarmVivid = buildStarterCapsule(
      "light-warm",
      DEFAULT_STARTER_ROUTINE,
      "balanced",
      { vibrancy: "vivid", harmony: "balanced" },
    );
    expect(
      lightWarmVivid.find((item) => item.garmentType === "belt")?.colorName,
    ).toBe("Tan");
    const lightCoolVivid = buildStarterCapsule(
      "light-cool",
      DEFAULT_STARTER_ROUTINE,
      "balanced",
      { vibrancy: "vivid", harmony: "balanced" },
    );
    expect(
      lightCoolVivid.find((item) => item.garmentType === "belt")?.colorName,
    ).toBe("Dark Brown");

    // Default-dial (muted + balanced) minimal OCBD fallback matches legacy 2-arg output
    expect(
      buildStarterCapsule("mid-cool", wfhCasual, "minimal", {
        vibrancy: "muted",
        harmony: "balanced",
      }),
    ).toEqual(buildStarterCapsule("mid-cool", wfhCasual, "minimal"));
  });

  it("respects existing statement items during planRoutineSync across categories", () => {
    const baseRoutine: StarterRoutine = {
      coverage: {
        lounge: "1-2-days",
        everyday: "3-5-days",
        "smart-casual": "rarely",
        "business-casual": "never",
        formal: "never",
      },
      climate: "four-season",
    };
    const expandedRoutine: StarterRoutine = {
      ...baseRoutine,
      coverage: {
        ...baseRoutine.coverage,
        "smart-casual": "3-5-days",
        "business-casual": "3-5-days",
      },
    };
    const tuning = { vibrancy: "vivid" as const, harmony: "balanced" as const };
    const resolved = resolvePalette("mid-cool", "rich", tuning);
    const statementNames = new Set(
      resolved.swatches
        .filter((swatch) => swatch.isStatement)
        .map((swatch) => swatch.name),
    );

    const seeded = buildStarterCapsule("mid-cool", baseRoutine, "rich", tuning);
    const ownedWithExistingStatements = seeded.map((item) => ({
      ...item,
      status: "Owned" as const,
    }));
    const existingStatementCount = ownedWithExistingStatements.filter((item) =>
      statementNames.has(item.colorName),
    ).length;
    expect(existingStatementCount).toBeLessThanOrEqual(MAX_VIVID_ITEMS);

    const synced = planRoutineSync(
      ownedWithExistingStatements,
      "mid-cool",
      expandedRoutine,
      "rich",
      tuning,
    );
    const nextStatements = synced.nextItems.filter((item) =>
      statementNames.has(item.colorName),
    );
    expect(nextStatements.length).toBeLessThanOrEqual(MAX_VIVID_ITEMS);
    expect(
      nextStatements.filter((item) => item.category === "Bottoms"),
    ).toHaveLength(0);
    expect(
      nextStatements.filter((item) => item.category === "Base Tops").length,
    ).toBeLessThanOrEqual(1);

    // When 2 vivid items are already Owned, syncing adds 0 new vivid items and preserves flannel color variety
    const twoVividOwned = [
      ...ownedWithExistingStatements.filter(
        (item) => !statementNames.has(item.colorName),
      ),
      {
        id: "custom-vivid-tee",
        title: "Electric Blue Crewneck Tee",
        category: "Base Tops" as const,
        garmentType: "crewneck-tee" as const,
        colorName: "Electric Blue",
        colorHex: "#1F5EFF",
        season: "Year-Round" as const,
        status: "Owned" as const,
        notes: "Statement tee",
      },
      {
        id: "custom-vivid-sweater",
        title: "Hyper Magenta Sweater",
        category: "Layers & Outerwear" as const,
        garmentType: "sweater" as const,
        colorName: "Hyper Magenta",
        colorHex: "#D91E75",
        season: "Cold" as const,
        status: "Owned" as const,
        notes: "Statement knit",
      },
    ];
    const cappedSync = planRoutineSync(
      twoVividOwned,
      "mid-cool",
      expandedRoutine,
      "balanced",
      tuning,
    );
    expect(
      cappedSync.toAdd.some((item) => statementNames.has(item.colorName)),
    ).toBe(false);
    const addedFlannels = cappedSync.toAdd.filter(
      (item) => item.garmentType === "flannel",
    );
    expect(new Set(addedFlannels.map((item) => item.colorName)).size).toBe(
      addedFlannels.length,
    );
  });

  it("seeds 0 formalwear items by default (formal: 'never'), 1 of each formalwear silhouette at formal: 'rarely', and consolidates rare formal footwear into the derby pair", () => {
    const formalTypes: readonly GarmentType[] = [
      "suit",
      "dress-shirt",
      "oxfords",
      "tie",
      "pocket-square",
    ];
    // Issue #71: on the default routine (rare business-casual trigger) rare
    // formal consolidates into the derby pair, so oxfords hold until formal
    // or business-casual reaches "1-2-days".
    const rarelySeededTypes: readonly GarmentType[] = [
      "suit",
      "dress-shirt",
      "tie",
      "pocket-square",
    ];

    const defaultCounts = computeStarterCounts(DEFAULT_STARTER_ROUTINE);
    for (const garmentType of formalTypes) {
      expect(defaultCounts[garmentType]).toBe(0);
    }
    const defaultItems = buildStarterCapsule(
      "mid-cool",
      DEFAULT_STARTER_ROUTINE,
    );
    expect(
      defaultItems.filter((item) => formalTypes.includes(item.garmentType)),
    ).toHaveLength(0);

    const rarelyFormalRoutine: StarterRoutine = {
      ...DEFAULT_STARTER_ROUTINE,
      coverage: {
        ...DEFAULT_STARTER_ROUTINE.coverage,
        formal: "rarely",
      },
    };
    const rarelyCounts = computeStarterCounts(rarelyFormalRoutine);
    for (const garmentType of rarelySeededTypes) {
      expect(rarelyCounts[garmentType]).toBe(1);
    }
    expect(rarelyCounts.oxfords).toBe(0);
    expect(rarelyCounts["dress-shoes"]).toBe(1);

    for (const paletteId of PALETTE_IDS) {
      const items = buildStarterCapsule(paletteId, rarelyFormalRoutine);
      for (const garmentType of rarelySeededTypes) {
        expect(
          items.filter((item) => item.garmentType === garmentType),
        ).toHaveLength(1);
      }
      expect(
        items.filter((item) => item.garmentType === "oxfords"),
      ).toHaveLength(0);
    }

    const lightCoolRichTie = buildStarterCapsule(
      "light-cool",
      rarelyFormalRoutine,
      "rich",
    ).find((item) => item.garmentType === "tie");
    // #189: canonical Burgundy leads tie ahead of common Slate Blue.
    expect(lightCoolRichTie?.colorName).toBe("Burgundy");

    const midCoolTie = buildStarterCapsule(
      "mid-cool",
      rarelyFormalRoutine,
    ).find((item) => item.garmentType === "tie");
    expect(midCoolTie?.colorName).toBe("Burgundy");
  });

  it("seeds distinct formal-safe Tie #1/#2 and Pocket Square #1/#2 off dress-shirt across all 8 palettes", () => {
    const regularFormalRoutine: StarterRoutine = {
      ...DEFAULT_STARTER_ROUTINE,
      coverage: {
        ...DEFAULT_STARTER_ROUTINE.coverage,
        formal: "3-5-days",
      },
    };
    const forbiddenFormalAccessoryColors = new Set([
      "Terracotta",
      "Rust",
      "Mustard",
      "Amber",
      "Ochre",
      "Coral",
      "Sand",
      "Khaki",
      "Camel",
      "Cool Mint",
      "Powder Pink",
      "Soft Lavender",
      "Butter Yellow",
      "Soft Peach",
      "Pistachio",
      "Warm Aqua",
    ]);

    for (const paletteId of PALETTE_IDS) {
      for (const appetite of ["balanced", "rich"] as const) {
        const items = buildStarterCapsule(
          paletteId,
          regularFormalRoutine,
          appetite,
        );
        const dressShirt = items.find(
          (item) => item.garmentType === "dress-shirt",
        );
        const ties = items.filter((item) => item.garmentType === "tie");
        const pocketSquares = items.filter(
          (item) => item.garmentType === "pocket-square",
        );

        expect(ties).toHaveLength(2);
        expect(ties[0]?.colorName).not.toBe(ties[1]?.colorName);
        for (const tie of ties) {
          expect(forbiddenFormalAccessoryColors.has(tie.colorName)).toBe(false);
          expect(tie.colorName).not.toBe(dressShirt?.colorName);
        }

        expect(pocketSquares).toHaveLength(2);
        expect(pocketSquares[0]?.colorName).not.toBe(
          pocketSquares[1]?.colorName,
        );
        for (const ps of pocketSquares) {
          expect(forbiddenFormalAccessoryColors.has(ps.colorName)).toBe(false);
        }
      }
    }

    const midCoolTies = buildStarterCapsule("mid-cool", regularFormalRoutine)
      .filter((item) => item.garmentType === "tie")
      .map((item) => item.colorName);
    expect(midCoolTies).toEqual(["Burgundy", "Olive"]);

    const midWarmTies = buildStarterCapsule("mid-warm", regularFormalRoutine)
      .filter((item) => item.garmentType === "tie")
      .map((item) => item.colorName);
    expect(midWarmTies).toEqual(["Forest Green", "Burgundy"]);

    const crispCoolTies = buildStarterCapsule(
      "crisp-cool",
      regularFormalRoutine,
    )
      .filter((item) => item.garmentType === "tie")
      .map((item) => item.colorName);
    expect(crispCoolTies).toEqual(["Burgundy", "Navy"]);

    const lightCoolTies = buildStarterCapsule(
      "light-cool",
      regularFormalRoutine,
      "rich",
    )
      .filter((item) => item.garmentType === "tie")
      .map((item) => item.colorName);
    expect(lightCoolTies).toEqual(["Burgundy", "Slate Blue"]);
  });

  it("seeds 2 watches only when formal is 3-5 days+ alongside a non-formal tier", () => {
    expect(computeStarterCounts(DEFAULT_STARTER_ROUTINE).watch).toBe(1);
    expect(
      computeStarterCounts({
        ...DEFAULT_STARTER_ROUTINE,
        coverage: { ...DEFAULT_STARTER_ROUTINE.coverage, formal: "rarely" },
      }).watch,
    ).toBe(1);
    expect(
      computeStarterCounts({
        ...DEFAULT_STARTER_ROUTINE,
        coverage: { ...DEFAULT_STARTER_ROUTINE.coverage, formal: "1-2-days" },
      }).watch,
    ).toBe(1);
    expect(
      computeStarterCounts({
        climate: "four-season",
        coverage: {
          lounge: "never",
          everyday: "never",
          "smart-casual": "never",
          "business-casual": "never",
          formal: "3-5-days",
        },
      }).watch,
    ).toBe(1);

    const regularFormalRoutine: StarterRoutine = {
      ...DEFAULT_STARTER_ROUTINE,
      coverage: {
        ...DEFAULT_STARTER_ROUTINE.coverage,
        formal: "3-5-days",
      },
    };
    expect(computeStarterCounts(regularFormalRoutine).watch).toBe(2);

    const watches = buildStarterCapsule(
      "mid-cool",
      regularFormalRoutine,
    ).filter((item) => item.garmentType === "watch");
    expect(watches.map((item) => item.colorName)).toEqual([
      "Brushed Steel",
      "Dark Brown",
    ]);

    for (const paletteId of PALETTE_IDS) {
      const paletteWatches = buildStarterCapsule(
        paletteId,
        regularFormalRoutine,
      ).filter((item) => item.garmentType === "watch");
      expect(paletteWatches).toHaveLength(2);
      expect(paletteWatches[0]?.colorName, paletteId).toBe("Brushed Steel");
      expect(
        SMOOTH_LEATHER_TONE_SET.has(paletteWatches[1]?.colorName ?? ""),
        paletteId,
      ).toBe(true);
      expect(paletteWatches[0]?.colorName).not.toBe(
        paletteWatches[1]?.colorName,
      );
    }

    const crispWarmWatches = buildStarterCapsule(
      "crisp-warm",
      regularFormalRoutine,
    ).filter((item) => item.garmentType === "watch");
    expect(crispWarmWatches.map((item) => item.colorName)).toEqual([
      "Brushed Steel",
      "Chocolate Brown",
    ]);

    // Warm womenswear leads Soft Gold for watch #1; cool womenswear leads Brushed Steel (#192).
    expect(
      buildStarterCapsule(
        "mid-warm",
        DEFAULT_STARTER_ROUTINE,
        DEFAULT_COLOR_APPETITE,
        undefined,
        "womenswear",
      ).find((item) => item.garmentType === "watch")?.colorName,
    ).toBe("Soft Gold");
    expect(
      buildStarterCapsule(
        "mid-cool",
        DEFAULT_STARTER_ROUTINE,
        DEFAULT_COLOR_APPETITE,
        undefined,
        "womenswear",
      ).find((item) => item.garmentType === "watch")?.colorName,
    ).toBe("Brushed Steel");

    const twoWeekFormalRoutine: StarterRoutine = {
      ...DEFAULT_STARTER_ROUTINE,
      coverage: {
        ...DEFAULT_STARTER_ROUTINE.coverage,
        formal: "2-weeks",
      },
    };
    const lightWarmSuits = buildStarterCapsule(
      "light-warm",
      twoWeekFormalRoutine,
    ).filter((item) => item.garmentType === "suit");
    // #189 + #191: canonical Navy leads #1 while Off-White/Sky Blue reduce
    // onto Light Gray and Chocolate Brown takes #3.
    expect(lightWarmSuits.map((item) => item.colorName)).toEqual([
      "Navy",
      "Light Gray",
      "Chocolate Brown",
    ]);

    const crispCoolTies = buildStarterCapsule(
      "crisp-cool",
      twoWeekFormalRoutine,
    ).filter((item) => item.garmentType === "tie");
    expect(crispCoolTies.map((item) => item.colorName)).toEqual([
      "Burgundy",
      "Pewter",
      "Slate Blue",
      "Emerald",
    ]);

    const deepWarmTies = buildStarterCapsule(
      "deep-warm",
      twoWeekFormalRoutine,
    ).filter((item) => item.garmentType === "tie");
    expect(deepWarmTies.map((item) => item.colorName)).toEqual([
      "Forest Green",
      "Burgundy",
      "Espresso",
      "Tan",
    ]);
  });

  it("scales formalwear counts monotonically across all coverage tiers and climates without violating climate exclusions", () => {
    const formalTypes: readonly GarmentType[] = [
      "suit",
      "dress-shirt",
      "oxfords",
      "tie",
      "pocket-square",
    ];
    const warmExcluded: readonly GarmentType[] = [
      "joggers",
      "coat",
      "boots",
      "flannel",
      "cardigan",
      "overshirt",
      "long-sleeve-tee",
    ];
    const coldExcluded: readonly GarmentType[] = [
      "lounge-shorts",
      "shorts",
      "short-sleeve-shirt",
      "loafers",
      "polo",
    ];

    for (const climate of CLIMATES) {
      let prevCounts = computeStarterCounts({
        coverage: { ...DEFAULT_STARTER_ROUTINE.coverage, formal: "never" },
        climate,
      });

      for (let i = 1; i < TIER_COVERAGES.length; i += 1) {
        const coverage = TIER_COVERAGES[i];
        if (!coverage) continue;
        const counts = computeStarterCounts({
          coverage: { ...DEFAULT_STARTER_ROUTINE.coverage, formal: coverage },
          climate,
        });

        for (const garmentType of GARMENT_TYPES) {
          expect(prevCounts[garmentType]).toBeLessThanOrEqual(
            counts[garmentType],
          );
        }
        for (const formalType of formalTypes) {
          // Issue #71: rare formal consolidates into the derby pair whenever
          // smart-casual/business-casual is active (this sweep keeps
          // smart-casual at "1-2-days" and business-casual at "rarely"), so
          // the oxford floor only asserts from "1-2-days" upward.
          if (formalType === "oxfords" && coverage === "rarely") continue;
          expect(counts[formalType]).toBeGreaterThanOrEqual(1);
        }
        if (climate === "mostly-warm") {
          for (const excluded of warmExcluded) {
            expect(counts[excluded]).toBe(0);
          }
        }
        if (climate === "mostly-cold") {
          for (const excluded of coldExcluded) {
            expect(counts[excluded]).toBe(0);
          }
        }
        prevCounts = counts;
      }

      // 2-weeks formal scales up above rarely counts
      expect(prevCounts.suit).toBeGreaterThan(1);
      expect(prevCounts["dress-shirt"]).toBeGreaterThan(1);
      expect(prevCounts.oxfords).toBeGreaterThan(1);
      expect(prevCounts.tie).toBeGreaterThan(1);
      expect(prevCounts["pocket-square"]).toBeGreaterThan(1);
    }
  });

  it("consolidates low-frequency dress footwear into one derby/oxford pair (issue #71)", () => {
    const routineWith = (
      overrides: Partial<StarterRoutine["coverage"]>,
    ): StarterRoutine => ({
      ...DEFAULT_STARTER_ROUTINE,
      coverage: { ...DEFAULT_STARTER_ROUTINE.coverage, ...overrides },
      climate: "four-season",
    });

    // Headline case: rare office + rare formal over light smart-casual share
    // the derby pair — oxfords wait until either tier reaches "1-2-days".
    const headline = routineWith({
      "smart-casual": "1-2-days",
      "business-casual": "rarely",
      formal: "rarely",
    });
    expect(computeStarterCounts(headline)["dress-shoes"]).toBe(1);
    expect(computeStarterCounts(headline).oxfords).toBe(0);

    // Formal-only rare (smart + biz never): the oxford is the single pair.
    const formalOnlyRare = routineWith({
      "smart-casual": "never",
      "business-casual": "never",
      formal: "rarely",
    });
    expect(computeStarterCounts(formalOnlyRare).oxfords).toBe(1);
    expect(computeStarterCounts(formalOnlyRare)["dress-shoes"]).toBe(0);

    // Zero-trigger guard: light smart-casual alone must not seed dress
    // leather when neither biz nor formal ever triggers.
    const zeroTrigger = routineWith({
      "smart-casual": "1-2-days",
      "business-casual": "never",
      formal: "never",
    });
    expect(computeStarterCounts(zeroTrigger)["dress-shoes"]).toBe(0);
    expect(computeStarterCounts(zeroTrigger).oxfords).toBe(0);

    // Heavy smart-casual still earns the derby on its own (existing s >= 5).
    const smartHeavy = routineWith({
      "smart-casual": "3-5-days",
      "business-casual": "never",
      formal: "never",
    });
    expect(computeStarterCounts(smartHeavy)["dress-shoes"]).toBe(1);
    expect(computeStarterCounts(smartHeavy).oxfords).toBe(0);

    // Either tier going regular ("1-2-days"+) restores both pairs.
    const formalRegular = routineWith({ formal: "1-2-days" });
    expect(computeStarterCounts(formalRegular)["dress-shoes"]).toBe(1);
    expect(computeStarterCounts(formalRegular).oxfords).toBe(1);

    const bizRegular = routineWith({
      "business-casual": "1-2-days",
      formal: "rarely",
    });
    expect(computeStarterCounts(bizRegular)["dress-shoes"]).toBe(1);
    expect(computeStarterCounts(bizRegular).oxfords).toBe(1);
  });

  it("never assigns Bright pop vivid statement colors to formalwear items", () => {
    const formalTypes = new Set<GarmentType>([
      "suit",
      "dress-shirt",
      "oxfords",
      "tie",
      "pocket-square",
    ]);
    for (const formalType of formalTypes) {
      expect(VIVID_ELIGIBLE_GARMENT_TYPES.has(formalType)).toBe(false);
    }

    const formalHeavyRoutine: StarterRoutine = {
      coverage: {
        lounge: "never",
        everyday: "never",
        "smart-casual": "never",
        "business-casual": "never",
        formal: "2-weeks",
      },
      climate: "four-season",
    };

    for (const paletteId of PALETTE_IDS) {
      for (const colorAppetite of COLOR_APPETITES) {
        for (const harmony of PALETTE_HARMONIES) {
          const tuning = { vibrancy: "vivid" as const, harmony };
          const resolved = resolvePalette(paletteId, colorAppetite, tuning);
          const statementNames = new Set(
            resolved.swatches
              .filter((swatch) => swatch.isStatement)
              .map((swatch) => swatch.name),
          );

          const items = buildStarterCapsule(
            paletteId,
            formalHeavyRoutine,
            colorAppetite,
            tuning,
          );
          const formalItems = items.filter((item) =>
            formalTypes.has(item.garmentType),
          );
          expect(formalItems.length).toBeGreaterThan(0);
          for (const item of formalItems) {
            expect(statementNames.has(item.colorName)).toBe(false);
          }

          const statementItems = items.filter((item) =>
            statementNames.has(item.colorName),
          );
          expect(statementItems.length).toBeLessThanOrEqual(MAX_VIVID_ITEMS);
          for (const item of statementItems) {
            expect(VIVID_ELIGIBLE_GARMENT_TYPES.has(item.garmentType)).toBe(
              true,
            );
          }
        }
      }
    }
  });

  it("syncs formalwear non-destructively when toggling formal between never and rarely", () => {
    const formalTypes: readonly GarmentType[] = [
      "suit",
      "dress-shirt",
      "oxfords",
      "tie",
      "pocket-square",
    ];
    const baseRoutine = DEFAULT_STARTER_ROUTINE;
    const formalRoutine: StarterRoutine = {
      ...baseRoutine,
      coverage: {
        ...baseRoutine.coverage,
        formal: "rarely",
      },
    };

    const initialItems = buildStarterCapsule("mid-cool", baseRoutine);
    expect(
      initialItems.some((item) => formalTypes.includes(item.garmentType)),
    ).toBe(false);

    const addPlan = planRoutineSync(initialItems, "mid-cool", formalRoutine);
    for (const formalType of formalTypes) {
      // Issue #71: rare formal consolidates into the derby pair on the
      // default routine, so oxfords are not among the rarely-seeded adds.
      if (formalType === "oxfords") continue;
      expect(
        addPlan.toAdd.filter((item) => item.garmentType === formalType),
      ).toHaveLength(1);
    }
    expect(addPlan.toAdd.some((item) => item.garmentType === "oxfords")).toBe(
      false,
    );
    expect(addPlan.toAdd.every((item) => item.status === "Need")).toBe(true);
    expect(addPlan.toRemoveIds).toHaveLength(0);

    // Mark suit Owned and dress-shirt Upgrade, leave tie/pocket-square as Need
    const itemsWithProtectedFormal = addPlan.nextItems.map((item) => {
      if (item.garmentType === "suit") {
        return { ...item, status: "Owned" as const };
      }
      if (item.garmentType === "dress-shirt") {
        return { ...item, status: "Upgrade" as const };
      }
      return item;
    });

    const retirePlan = planRoutineSync(
      itemsWithProtectedFormal,
      "mid-cool",
      baseRoutine,
    );
    const removedSet = new Set(retirePlan.toRemoveIds);
    const removedTypes = new Set(
      itemsWithProtectedFormal
        .filter((item) => removedSet.has(item.id))
        .map((item) => item.garmentType),
    );
    expect(removedTypes).toEqual(new Set(["tie", "pocket-square"]));

    expect(
      retirePlan.nextItems.some(
        (item) => item.garmentType === "suit" && item.status === "Owned",
      ),
    ).toBe(true);
    expect(
      retirePlan.nextItems.some(
        (item) =>
          item.garmentType === "dress-shirt" && item.status === "Upgrade",
      ),
    ).toBe(true);
    expect(
      retirePlan.nextItems.some((item) =>
        ["tie", "pocket-square"].includes(item.garmentType),
      ),
    ).toBe(false);
    expect(retirePlan.protectedSurplusCount).toBe(2);
  });

  it("trims and re-adds the consolidated oxford as formal crosses the 1-2-days threshold (issue #71)", () => {
    const seededRoutine: StarterRoutine = {
      ...DEFAULT_STARTER_ROUTINE,
      coverage: {
        ...DEFAULT_STARTER_ROUTINE.coverage,
        formal: "1-2-days",
      },
    };
    const rareFormalRoutine: StarterRoutine = {
      ...DEFAULT_STARTER_ROUTINE,
      coverage: {
        ...DEFAULT_STARTER_ROUTINE.coverage,
        formal: "rarely",
      },
    };

    // Seed at 1-2-days formal: both dress pairs are present.
    const seedPlan = planRoutineSync(
      buildStarterCapsule("mid-cool", DEFAULT_STARTER_ROUTINE),
      "mid-cool",
      seededRoutine,
    );
    expect(
      seedPlan.toAdd.filter((item) => item.garmentType === "oxfords"),
    ).toHaveLength(1);
    const seededItems = seedPlan.nextItems;
    expect(
      seededItems.filter((item) => item.garmentType === "oxfords"),
    ).toHaveLength(1);

    // Lower formal to rarely: the Need-status oxford becomes surplus and is
    // trimmed (the derby pair already covers the rare office + formal wear).
    const trimPlan = planRoutineSync(
      seededItems,
      "mid-cool",
      rareFormalRoutine,
    );
    const removedOxfords = seededItems.filter(
      (item) =>
        item.garmentType === "oxfords" &&
        trimPlan.toRemoveIds.includes(item.id),
    );
    expect(removedOxfords).toHaveLength(1);
    expect(removedOxfords[0]?.status).toBe("Need");
    expect(
      trimPlan.nextItems.filter((item) => item.garmentType === "oxfords"),
    ).toHaveLength(0);

    // Raise formal back to 1-2-days: the oxford is re-added as a Need item.
    const restorePlan = planRoutineSync(
      trimPlan.nextItems,
      "mid-cool",
      seededRoutine,
    );
    expect(
      restorePlan.toAdd.filter((item) => item.garmentType === "oxfords"),
    ).toHaveLength(1);
    expect(
      restorePlan.toAdd
        .filter((item) => item.garmentType === "oxfords")
        .every((item) => item.status === "Need"),
    ).toBe(true);
  });

  it("covers the 4 Womenswear scenarios: piece counts, warm/formal exclusions, and dress displacement", () => {
    // 1. Default Hybrid 4-Season
    const defaultWomensCounts = computeStarterCounts(
      DEFAULT_STARTER_ROUTINE,
      "womenswear",
    );
    expect(
      summarizeStarterCapsule(DEFAULT_STARTER_ROUTINE, "womenswear").total,
    ).toBe(36);
    expect(defaultWomensCounts["day-dress"]).toBe(1);
    expect(defaultWomensCounts["work-dress"]).toBe(1);
    expect(defaultWomensCounts["formal-dress"]).toBe(0);
    expect(defaultWomensCounts.heels).toBe(0);
    expect(defaultWomensCounts.clutch).toBe(0);
    expect(defaultWomensCounts.suit).toBe(0);
    expect(defaultWomensCounts["lounge-shorts"]).toBe(1);
    expect(defaultWomensCounts["trench-coat"]).toBe(0);
    expect(defaultWomensCounts.watch).toBe(1);
    // Dress displacement: day-dress (1) reduces effective everyday from 5 to 4
    expect(defaultWomensCounts["crewneck-tee"]).toBe(2);
    expect(defaultWomensCounts["long-sleeve-tee"]).toBe(1);
    expect(defaultWomensCounts["tank-top"]).toBe(1);
    expect(defaultWomensCounts.shorts).toBe(2);

    // 2. WFH Casual Mostly Warm
    const wfhWarmRoutine: StarterRoutine = {
      coverage: {
        lounge: "7-10-days",
        everyday: "3-5-days",
        "smart-casual": "rarely",
        "business-casual": "never",
        formal: "never",
      },
      climate: "mostly-warm",
    };
    const wfhWarmCounts = computeStarterCounts(wfhWarmRoutine, "womenswear");
    expect(summarizeStarterCapsule(wfhWarmRoutine, "womenswear").total).toBe(
      32,
    );
    expect(wfhWarmCounts["day-dress"]).toBe(2);
    expect(wfhWarmCounts.leggings).toBe(3);
    expect(wfhWarmCounts["lounge-shorts"]).toBe(3);
    expect(wfhWarmCounts.sandals).toBe(1);
    expect(wfhWarmCounts["tank-top"]).toBe(4);
    expect(wfhWarmCounts["crewneck-tee"]).toBe(5);
    expect(wfhWarmCounts.shorts).toBe(2);
    expect(wfhWarmCounts.watch).toBe(1);
    for (const excluded of [
      "joggers",
      "boots",
      "coat",
      "long-sleeve-tee",
      "turtleneck",
      "sweater",
      "scarf",
      "work-dress",
      "formal-dress",
      "heels",
      "clutch",
      "suit",
      "trousers",
      "midi-skirt",
      "blouse",
      "blazer",
      "loafers",
    ] as const) {
      expect(wfhWarmCounts[excluded]).toBe(0);
    }

    // 3. Corporate 5-Day 4-Season
    const corporateRoutine: StarterRoutine = {
      coverage: {
        lounge: "1-2-days",
        everyday: "1-2-days",
        "smart-casual": "3-5-days",
        "business-casual": "3-5-days",
        formal: "never",
      },
      climate: "four-season",
    };
    const corporateCounts = computeStarterCounts(
      corporateRoutine,
      "womenswear",
    );
    expect(summarizeStarterCapsule(corporateRoutine, "womenswear").total).toBe(
      43,
    );
    expect(corporateCounts["work-dress"]).toBe(2);
    expect(corporateCounts.trousers).toBe(2);
    expect(corporateCounts["midi-skirt"]).toBe(2);
    expect(corporateCounts.blazer).toBe(2);
    expect(corporateCounts["trench-coat"]).toBe(1);
    expect(corporateCounts.heels).toBe(1);
    expect(corporateCounts.flats).toBe(1);
    expect(corporateCounts.tote).toBe(1);
    // Trench replaces utility jacket when everyday <= 1-2 days
    expect(corporateCounts.jacket).toBe(0);
    expect(corporateCounts["day-dress"]).toBe(1);
    expect(corporateCounts["formal-dress"]).toBe(0);
    expect(corporateCounts.suit).toBe(0);
    expect(corporateCounts.clutch).toBe(0);
    // Work-dress displacement: effSmartWork=4, effBizWork=3 -> workTopDays=5 -> 2 button-downs, 3 blouses
    expect(corporateCounts["button-down"]).toBe(2);
    expect(corporateCounts.blouse).toBe(3);

    // 4. Cold Minimalist + Wedding Guest Mostly Cold
    const coldWeddingRoutine: StarterRoutine = {
      coverage: {
        lounge: "1-2-days",
        everyday: "3-5-days",
        "smart-casual": "1-2-days",
        "business-casual": "never",
        formal: "rarely",
      },
      climate: "mostly-cold",
    };
    const coldWeddingCounts = computeStarterCounts(
      coldWeddingRoutine,
      "womenswear",
    );
    expect(
      summarizeStarterCapsule(coldWeddingRoutine, "womenswear").total,
    ).toBe(33);
    expect(coldWeddingCounts["formal-dress"]).toBe(1);
    expect(coldWeddingCounts.heels).toBe(1);
    expect(coldWeddingCounts.clutch).toBe(1);
    expect(coldWeddingCounts.suit).toBe(0);
    expect(coldWeddingCounts.coat).toBe(1);
    expect(coldWeddingCounts.boots).toBe(1);
    expect(coldWeddingCounts.scarf).toBe(1);
    expect(coldWeddingCounts.turtleneck).toBe(1);
    expect(coldWeddingCounts.sweater).toBe(1);
    expect(coldWeddingCounts.cardigan).toBe(1);
    // Warm-only items and day-dress excluded in mostly-cold
    for (const warmExcluded of [
      "lounge-shorts",
      "shorts",
      "day-dress",
      "sandals",
      "tank-top",
    ] as const) {
      expect(coldWeddingCounts[warmExcluded]).toBe(0);
    }

    // Verify all 4 scenarios produce valid capsules with strictly womenswear-track items
    for (const routine of [
      DEFAULT_STARTER_ROUTINE,
      wfhWarmRoutine,
      corporateRoutine,
      coldWeddingRoutine,
    ]) {
      const items = buildStarterCapsule(
        "mid-cool",
        routine,
        "balanced",
        undefined,
        "womenswear",
      );
      // Issue #109: the clothing-only builder must NEVER emit sock groups
      // (they belong to buildSeededCloset's planner) — the FULL length
      // equals the clothing summary, so a sock-emitting regression cannot
      // hide behind a filtered comparison. buildSeededCloset's own
      // closure (summary + sock groups) is pinned in the seeding
      // invariants sweep.
      expect(items).toHaveLength(
        summarizeStarterCapsule(routine, "womenswear").total,
      );
      expect(
        items.filter((item) => isSockGarmentType(item.garmentType)),
      ).toEqual([]);
      for (const item of items) {
        expect(GARMENT_TRACKS_BY_TYPE[item.garmentType]).toContain(
          "womenswear",
        );
      }
    }
  });

  it("enforces Gender-Neutral pants-only invariant and formal suiting/scarf seeding", () => {
    const excludedInGenderNeutral: readonly GarmentType[] = [
      "day-dress",
      "work-dress",
      "formal-dress",
      "midi-skirt",
      "blouse",
      "flats",
      "heels",
      "clutch",
      "tie",
      "oxfords",
      "dress-shoes",
      "dress-shirt",
      "chinos",
      "flannel",
      "short-sleeve-shirt",
      "polo",
      "overshirt",
      "bag",
      "crossbody",
      "pocket-square",
    ];

    const maxFormalRoutine: StarterRoutine = {
      coverage: {
        lounge: "2-weeks",
        everyday: "2-weeks",
        "smart-casual": "2-weeks",
        "business-casual": "2-weeks",
        formal: "2-weeks",
      },
      climate: "four-season",
    };

    for (const routine of [...TEST_ROUTINES, maxFormalRoutine]) {
      const counts = computeStarterCounts(routine, "gender-neutral");
      for (const excluded of excludedInGenderNeutral) {
        expect(counts[excluded]).toBe(0);
      }
      const items = buildStarterCapsule(
        "mid-cool",
        routine,
        "balanced",
        undefined,
        "gender-neutral",
      );
      for (const item of items) {
        expect(excludedInGenderNeutral).not.toContain(item.garmentType);
        expect(GARMENT_TRACKS_BY_TYPE[item.garmentType]).toContain(
          "gender-neutral",
        );
      }
    }

    // Formal: never seeds 0 suits (and 0 scarves in warm climate)
    const warmDefaultRoutine: StarterRoutine = {
      ...DEFAULT_STARTER_ROUTINE,
      climate: "mostly-warm",
    };
    const warmDefaultCounts = computeStarterCounts(
      warmDefaultRoutine,
      "gender-neutral",
    );
    expect(warmDefaultCounts.suit).toBe(0);
    expect(warmDefaultCounts.scarf).toBe(0);

    // Formal: rarely seeds suit + button-down + loafers + scarf (still pants-only)
    const formalOnlyRoutine: StarterRoutine = {
      coverage: {
        lounge: "never",
        everyday: "never",
        "smart-casual": "never",
        "business-casual": "never",
        formal: "rarely",
      },
      climate: "mostly-warm",
    };
    const formalOnlyCounts = computeStarterCounts(
      formalOnlyRoutine,
      "gender-neutral",
    );
    expect(formalOnlyCounts.suit).toBe(1);
    expect(formalOnlyCounts["button-down"]).toBe(1);
    expect(formalOnlyCounts.loafers).toBe(1);
    expect(formalOnlyCounts.scarf).toBe(1);
    for (const excluded of excludedInGenderNeutral) {
      expect(formalOnlyCounts[excluded]).toBe(0);
    }

    const formalItems = buildStarterCapsule(
      "mid-cool",
      formalOnlyRoutine,
      "balanced",
      undefined,
      "gender-neutral",
    );
    expect(formalItems.map((item) => item.garmentType)).toEqual(
      expect.arrayContaining(["suit", "button-down", "loafers", "scarf"]),
    );

    // Monotonicity holds across all 3 wardrobe tracks (including low-Everyday Smart Casual -> Trench transitions)
    const monotonicityBaseCoverages = [
      DEFAULT_STARTER_ROUTINE.coverage,
      {
        lounge: "1-2-days" as const,
        everyday: "1-2-days" as const,
        "smart-casual": "1-2-days" as const,
        "business-casual": "never" as const,
        formal: "never" as const,
      },
    ];
    for (const track of WARDROBE_TRACKS) {
      for (const climate of CLIMATES) {
        for (const baseCoverage of monotonicityBaseCoverages) {
          for (const tier of DRESS_TIERS) {
            for (let i = 0; i < TIER_COVERAGES.length - 1; i += 1) {
              const currentCoverage = TIER_COVERAGES[i];
              const nextCoverage = TIER_COVERAGES[i + 1];
              if (!currentCoverage || !nextCoverage) continue;

              const lower = computeStarterCounts(
                {
                  coverage: { ...baseCoverage, [tier]: currentCoverage },
                  climate,
                },
                track,
              );
              const higher = computeStarterCounts(
                {
                  coverage: { ...baseCoverage, [tier]: nextCoverage },
                  climate,
                },
                track,
              );

              expectFunctionalMonotonicity(lower, higher, track);
            }
          }
        }
      }
    }
  });

  it("syncs Womenswear and Gender-Neutral capsules non-destructively via planRoutineSync", () => {
    // 1. Womenswear: adding & retiring formalwear + pool swap preservation
    expect(getGarmentPools("womenswear").map((pool) => pool.id)).toEqual([
      "knitwear",
      "lounge-bottoms",
      "casual-fleece",
    ]);
    const womensBase = DEFAULT_STARTER_ROUTINE;
    const womensFormal: StarterRoutine = {
      ...womensBase,
      coverage: { ...womensBase.coverage, formal: "rarely" },
    };

    const initialWomens = buildSeededCloset(
      "mid-cool",
      womensBase,
      "balanced",
      undefined,
      "womenswear",
    );
    const addWomensFormal = planRoutineSync(
      initialWomens,
      "mid-cool",
      womensFormal,
      "balanced",
      undefined,
      "womenswear",
    );
    expect(
      addWomensFormal.toAdd.map((item) => item.garmentType).sort(),
    ).toEqual(["clutch", "formal-dress", "heels"]);
    expect(addWomensFormal.toAdd.every((item) => item.status === "Need")).toBe(
      true,
    );

    const protectedWomens = addWomensFormal.nextItems.map((item) => {
      if (item.garmentType === "formal-dress") {
        return { ...item, status: "Owned" as const };
      }
      if (item.garmentType === "heels") {
        return { ...item, status: "Upgrade" as const };
      }
      return item;
    });
    const retireWomensFormal = planRoutineSync(
      protectedWomens,
      "mid-cool",
      womensBase,
      "balanced",
      undefined,
      "womenswear",
    );
    expect(retireWomensFormal.toRemoveIds).toHaveLength(1);
    expect(retireWomensFormal.protectedSurplusCount).toBe(2);
    expect(
      retireWomensFormal.nextItems.some(
        (item) =>
          item.garmentType === "formal-dress" && item.status === "Owned",
      ),
    ).toBe(true);
    expect(
      retireWomensFormal.nextItems.some(
        (item) => item.garmentType === "heels" && item.status === "Upgrade",
      ),
    ).toBe(true);
    expect(
      retireWomensFormal.nextItems.some(
        (item) => item.garmentType === "clutch",
      ),
    ).toBe(false);

    // Womenswear pool swap: leggings -> joggers stays recognized by lounge-bottoms pool
    const swappedWomens = initialWomens.map((item) =>
      item.garmentType === "leggings"
        ? {
            ...item,
            garmentType: "joggers" as const,
            title: "Charcoal Joggers",
          }
        : item,
    );
    const womensPoolNoOp = planRoutineSync(
      swappedWomens,
      "mid-cool",
      womensBase,
      "balanced",
      undefined,
      "womenswear",
    );
    expect(womensPoolNoOp.toAdd).toHaveLength(0);
    expect(womensPoolNoOp.toRemoveIds).toHaveLength(0);

    // 2. Gender-Neutral: adding & retiring formalwear + pool swap preservation
    expect(getGarmentPools("gender-neutral").map((pool) => pool.id)).toEqual([
      "knitwear",
      "lounge-bottoms",
      "casual-fleece",
    ]);
    const neutralWarmBase: StarterRoutine = {
      ...DEFAULT_STARTER_ROUTINE,
      climate: "mostly-warm",
    };
    const neutralWarmFormal: StarterRoutine = {
      ...neutralWarmBase,
      coverage: { ...neutralWarmBase.coverage, formal: "rarely" },
    };

    const initialNeutral = buildSeededCloset(
      "mid-cool",
      neutralWarmBase,
      "balanced",
      undefined,
      "gender-neutral",
    );
    const addNeutralFormal = planRoutineSync(
      initialNeutral,
      "mid-cool",
      neutralWarmFormal,
      "balanced",
      undefined,
      "gender-neutral",
    );
    expect(
      addNeutralFormal.toAdd.map((item) => item.garmentType).sort(),
    ).toEqual(["scarf", "suit"]);
    expect(addNeutralFormal.toAdd.every((item) => item.status === "Need")).toBe(
      true,
    );

    const protectedNeutral = addNeutralFormal.nextItems.map((item) =>
      item.garmentType === "suit"
        ? { ...item, status: "Owned" as const }
        : item,
    );
    const retireNeutralFormal = planRoutineSync(
      protectedNeutral,
      "mid-cool",
      neutralWarmBase,
      "balanced",
      undefined,
      "gender-neutral",
    );
    expect(retireNeutralFormal.protectedSurplusCount).toBe(1);
    expect(
      retireNeutralFormal.nextItems.some(
        (item) => item.garmentType === "suit" && item.status === "Owned",
      ),
    ).toBe(true);
    expect(
      retireNeutralFormal.nextItems.some(
        (item) => item.garmentType === "scarf",
      ),
    ).toBe(false);

    // Gender-Neutral pool swap: sweater -> cardigan stays recognized by knitwear pool
    const swappedNeutral = initialNeutral.map((item) =>
      item.garmentType === "sweater"
        ? {
            ...item,
            garmentType: "cardigan" as const,
            title: "Charcoal Cardigan",
          }
        : item,
    );
    const neutralPoolNoOp = planRoutineSync(
      swappedNeutral,
      "mid-cool",
      neutralWarmBase,
      "balanced",
      undefined,
      "gender-neutral",
    );
    expect(neutralPoolNoOp.toAdd).toHaveLength(0);
    expect(neutralPoolNoOp.toRemoveIds).toHaveLength(0);

    // 3. Keeps climate-ineligible garments out of interchangeable pools when switching to mostly-warm
    const neutralFourSeason = buildSeededCloset(
      "mid-cool",
      DEFAULT_STARTER_ROUTINE,
      "balanced",
      undefined,
      "gender-neutral",
    );
    expect(
      neutralFourSeason.filter((item) => item.garmentType === "joggers"),
    ).toHaveLength(1);
    expect(
      neutralFourSeason.filter((item) => item.garmentType === "leggings"),
    ).toHaveLength(1);

    const neutralWarmSync = planRoutineSync(
      neutralFourSeason,
      "mid-cool",
      neutralWarmBase,
      "balanced",
      undefined,
      "gender-neutral",
    );
    expect(
      neutralWarmSync.nextItems.filter(
        (item) => item.garmentType === "joggers",
      ),
    ).toHaveLength(0);
    expect(
      neutralWarmSync.nextItems.filter(
        (item) => item.garmentType === "leggings",
      ),
    ).toHaveLength(0);
    expect(
      neutralWarmSync.toAdd.every(
        (item) => item.garmentType === "lounge-shorts",
      ),
    ).toBe(true);

    // Owned climate-ineligible joggers are preserved while mostly-warm gender-neutral omits leggings
    const neutralOwnedJoggersOnly = neutralFourSeason
      .filter((item) => item.garmentType !== "leggings")
      .map((item) =>
        item.garmentType === "joggers"
          ? { ...item, status: "Owned" as const }
          : item,
      );
    const neutralOwnedJoggerWarmSync = planRoutineSync(
      neutralOwnedJoggersOnly,
      "mid-cool",
      neutralWarmBase,
      "balanced",
      undefined,
      "gender-neutral",
    );
    expect(
      neutralOwnedJoggerWarmSync.nextItems.some(
        (item) => item.garmentType === "joggers" && item.status === "Owned",
      ),
    ).toBe(true);
    expect(
      neutralOwnedJoggerWarmSync.nextItems.filter(
        (item) => item.garmentType === "leggings",
      ),
    ).toHaveLength(0);

    // Womenswear knitwear pool: switching four-season -> mostly-warm removes Cold sweater and keeps Year-Round cardigan
    const womensWarmSync = planRoutineSync(
      initialWomens,
      "mid-cool",
      { ...womensBase, climate: "mostly-warm" },
      "balanced",
      undefined,
      "womenswear",
    );
    expect(
      womensWarmSync.nextItems.filter((item) => item.garmentType === "sweater"),
    ).toHaveLength(0);
    expect(
      womensWarmSync.nextItems.filter(
        (item) => item.garmentType === "cardigan",
      ),
    ).toHaveLength(1);

    // Foreign-track Need items (e.g., Menswear Need OCBD) are removed on Womenswear sync while Owned/Upgrade stay untouched
    let markedOwnedChinos = false;
    const menswearSeed = buildStarterCapsule(
      "mid-cool",
      DEFAULT_STARTER_ROUTINE,
      "balanced",
      undefined,
      "menswear",
    ).map((item) => {
      if (!markedOwnedChinos && item.garmentType === "chinos") {
        markedOwnedChinos = true;
        return { ...item, status: "Owned" as const };
      }
      return item;
    });
    const foreignNeedFlannel = menswearSeed.find(
      (item) => item.garmentType === "flannel" && item.status === "Need",
    );
    const ownedForeignChinos = menswearSeed.find(
      (item) => item.garmentType === "chinos" && item.status === "Owned",
    );
    expect(foreignNeedFlannel).toBeDefined();
    expect(ownedForeignChinos).toBeDefined();
    const crossTrackSync = planRoutineSync(
      menswearSeed,
      "mid-cool",
      DEFAULT_STARTER_ROUTINE,
      "balanced",
      undefined,
      "womenswear",
    );
    expect(crossTrackSync.toRemoveIds).toContain(foreignNeedFlannel?.id);
    expect(crossTrackSync.toRemoveIds).not.toContain(ownedForeignChinos?.id);
    expect(
      crossTrackSync.nextItems.some(
        (item) => item.id === ownedForeignChinos?.id,
      ),
    ).toBe(true);
    expect(
      crossTrackSync.nextItems.some(
        (item) => item.garmentType === "flannel" && item.status === "Need",
      ),
    ).toBe(false);
  });

  it("seeds leather-first womenswear shoes and accessories on crisp-cool with rich color appetite and vibrancy", () => {
    const items = buildStarterCapsule(
      "crisp-cool",
      {
        coverage: {
          lounge: "3-5-days",
          everyday: "1-2-days",
          "smart-casual": "3-5-days",
          "business-casual": "3-5-days",
          formal: "1-2-days",
        },
        climate: "four-season",
      },
      "rich",
      { vibrancy: "rich", harmony: "balanced" },
      "womenswear",
    );

    const shoes = items.filter((item) => item.category === "Shoes");
    const accessories = items.filter((item) => item.category === "Accessories");

    // Issue #66 + #86: secondary casual footwear stops duplicating core
    // bottom colors, and the leather-first steering leads flats/sandals on
    // the palette's calfskin tone (Black on crisp-cool, shared with heels #1
    // and the smooth-leather tiers — footwear is exempt from focal
    // distinctness). Sneakers keep their light top swatch.
    const firstByType = new Map<string, string>();
    for (const shoe of shoes) {
      if (!firstByType.has(shoe.garmentType)) {
        firstByType.set(shoe.garmentType, shoe.colorName);
      }
    }
    for (const type of ["flats", "sandals"] as const) {
      expect(firstByType.get(type)).toBe("Black");
    }
    expect(firstByType.get("heels")).toBe("Black");
    expect(firstByType.get("sneakers")).toBe("Crisp White");

    const firstHexByType = new Map<string, string>();
    for (const shoe of shoes) {
      if (!firstHexByType.has(shoe.garmentType)) {
        firstHexByType.set(shoe.garmentType, shoe.colorHex);
      }
    }

    const resolvedCrispCoolRich = resolvePalette("crisp-cool", "rich", {
      vibrancy: "rich",
      harmony: "balanced",
    });
    const swatchRoleByName = new Map(
      resolvedCrispCoolRich.swatches.map((swatch) => [
        swatch.name,
        swatch.role,
      ]),
    );
    const activeLeatherTones = new Set(
      resolvedCrispCoolRich.swatches
        .filter((swatch) => SMOOTH_LEATHER_TONE_SET.has(swatch.name))
        .map((swatch) => swatch.name),
    );
    for (const type of ["boots", "loafers"] as const) {
      const leadColorName = firstByType.get(type);
      expect(leadColorName).toBeDefined();
      if (leadColorName === undefined) {
        continue;
      }
      expect(
        SMOOTH_LEATHER_TONE_SET.has(leadColorName) ||
          (type === "loafers" && SUEDE_NEUTRAL_SET.has(leadColorName)),
      ).toBe(true);
      if (type === "loafers") {
        expect(swatchRoleByName.get(leadColorName)).not.toBe("accent");
        expect(LOAFER_FORBIDDEN_SET.has(leadColorName)).toBe(false);
      }
    }
    if (activeLeatherTones.size >= 2) {
      const shoeLeadHexes = new Set(firstHexByType.values());
      expect(shoeLeadHexes.size).toBeGreaterThanOrEqual(2);
    }

    expect(
      new Set(accessories.map((item) => item.colorName)).size,
    ).toBeGreaterThanOrEqual(4);
    // Belt, watch, and sunglasses lead leatherPrimary/darkNeutralAnchor (Black
    // on crisp-cool); tote/crossbody/clutch/scarf stay off Black.
    expect(
      accessories.filter((item) => item.colorName === "Black").length,
    ).toBeLessThanOrEqual(3);
    for (const type of ["tote", "crossbody", "clutch", "scarf"] as const) {
      expect(
        accessories.find((item) => item.garmentType === type)?.colorName,
      ).not.toBe("Black");
    }
  });

  it("enforces Option A sizing & color refinements across all 3 tracks", () => {
    // 1. Womenswear heavy multi-tier routine: tight base-top budget, weekend day-dress, watch, lounge-shorts, light crisp-cool shorts
    const womensHeavyRoutine: StarterRoutine = {
      coverage: {
        lounge: "3-5-days",
        everyday: "1-2-days",
        "smart-casual": "3-5-days",
        "business-casual": "3-5-days",
        formal: "1-2-days",
      },
      climate: "four-season",
    };
    const womensHeavyItems = buildStarterCapsule(
      "crisp-cool",
      womensHeavyRoutine,
      "rich",
      { vibrancy: "rich", harmony: "balanced" },
      "womenswear",
    );
    expect(
      womensHeavyItems.filter((item) => item.category === "Base Tops").length,
    ).toBeLessThanOrEqual(15);
    expect(
      womensHeavyItems.some((item) => item.garmentType === "day-dress"),
    ).toBe(true);
    expect(
      womensHeavyItems.some((item) => item.garmentType === "lounge-shorts"),
    ).toBe(true);
    expect(
      womensHeavyItems.filter((item) => item.garmentType === "watch"),
    ).toHaveLength(1);
    expect(
      womensHeavyItems.find((item) => item.garmentType === "shorts")?.colorName,
    ).toBe("Light Gray");

    // 2. Gender-Neutral: blended formal button-down (no uncapped +f) & 0 leggings in mostly-warm
    const neutralHeavyCounts = computeStarterCounts(
      {
        coverage: {
          lounge: "never",
          everyday: "1-2-days",
          "smart-casual": "1-2-days",
          "business-casual": "3-5-days",
          formal: "3-5-days",
        },
        climate: "four-season",
      },
      "gender-neutral",
    );
    expect(neutralHeavyCounts["button-down"]).toBeLessThanOrEqual(6);

    const neutralWarmLounge = computeStarterCounts(
      {
        coverage: {
          lounge: "3-5-days",
          everyday: "3-5-days",
          "smart-casual": "never",
          "business-casual": "never",
          formal: "never",
        },
        climate: "mostly-warm",
      },
      "gender-neutral",
    );
    expect(neutralWarmLounge.leggings).toBe(0);
    expect(neutralWarmLounge["lounge-shorts"]).toBeGreaterThanOrEqual(1);

    // 3. Menswear: formal-only skips casual utility jacket
    const mensFormalOnly = computeStarterCounts(
      {
        coverage: {
          lounge: "never",
          everyday: "never",
          "smart-casual": "never",
          "business-casual": "never",
          formal: "1-2-days",
        },
        climate: "four-season",
      },
      "menswear",
    );
    expect(mensFormalOnly.jacket).toBe(0);
  });

  it("enforces Issue #41 bag labels, track mappings, and cross-track bag seeding rules", () => {
    expect(GARMENT_LABEL_BY_TYPE.bag).toBe("Messenger Bag");
    expect(GARMENT_LABEL_BY_TYPE.sling).toBe("Sling Bag");
    expect(GARMENT_TRACKS_BY_TYPE.bag).toEqual(["menswear"]);
    expect(GARMENT_TRACKS_BY_TYPE.sling).toEqual([
      "menswear",
      "gender-neutral",
    ]);
    expect(GARMENT_TRACKS_BY_TYPE.crossbody).toEqual(["womenswear"]);
    expect(GARMENT_TRACKS_BY_TYPE.tote).toEqual([
      "womenswear",
      "gender-neutral",
    ]);

    const menswearRoutines: readonly StarterRoutine[] = [
      DEFAULT_STARTER_ROUTINE,
      {
        coverage: {
          lounge: "2-weeks",
          everyday: "never",
          "smart-casual": "never",
          "business-casual": "never",
          formal: "never",
        },
        climate: "four-season",
      },
      {
        coverage: {
          lounge: "never",
          everyday: "2-weeks",
          "smart-casual": "never",
          "business-casual": "never",
          formal: "never",
        },
        climate: "four-season",
      },
      {
        coverage: {
          lounge: "never",
          everyday: "never",
          "smart-casual": "2-weeks",
          "business-casual": "never",
          formal: "never",
        },
        climate: "four-season",
      },
      {
        coverage: {
          lounge: "never",
          everyday: "never",
          "smart-casual": "never",
          "business-casual": "2-weeks",
          formal: "never",
        },
        climate: "four-season",
      },
      {
        coverage: {
          lounge: "never",
          everyday: "never",
          "smart-casual": "never",
          "business-casual": "never",
          formal: "2-weeks",
        },
        climate: "four-season",
      },
    ];
    for (const routine of menswearRoutines) {
      const counts = computeStarterCounts(routine, "menswear");
      expect(counts.bag).toBe(0);
      expect(counts.sling).toBe(0);
    }

    const womensEverydayOnly = computeStarterCounts(
      {
        coverage: {
          lounge: "never",
          everyday: "3-5-days",
          "smart-casual": "never",
          "business-casual": "never",
          formal: "never",
        },
        climate: "four-season",
      },
      "womenswear",
    );
    expect(womensEverydayOnly.tote).toBe(0);
    expect(womensEverydayOnly.crossbody).toBe(1);

    const womensSmartRarely = computeStarterCounts(
      {
        coverage: {
          lounge: "never",
          everyday: "never",
          "smart-casual": "rarely",
          "business-casual": "never",
          formal: "never",
        },
        climate: "four-season",
      },
      "womenswear",
    );
    expect(womensSmartRarely.tote).toBe(0);
    expect(womensSmartRarely.crossbody).toBe(1);

    const womensSmartRegular = computeStarterCounts(
      {
        coverage: {
          lounge: "never",
          everyday: "never",
          "smart-casual": "1-2-days",
          "business-casual": "never",
          formal: "never",
        },
        climate: "four-season",
      },
      "womenswear",
    );
    expect(womensSmartRegular.tote).toBe(1);
    expect(womensSmartRegular.crossbody).toBe(1);

    const womensBizRarely = computeStarterCounts(
      {
        coverage: {
          lounge: "never",
          everyday: "never",
          "smart-casual": "never",
          "business-casual": "rarely",
          formal: "never",
        },
        climate: "four-season",
      },
      "womenswear",
    );
    expect(womensBizRarely.tote).toBe(1);

    const womensFormalOnly = computeStarterCounts(
      {
        coverage: {
          lounge: "never",
          everyday: "never",
          "smart-casual": "never",
          "business-casual": "never",
          formal: "rarely",
        },
        climate: "four-season",
      },
      "womenswear",
    );
    expect(womensFormalOnly.clutch).toBe(1);
    expect(womensFormalOnly.tote).toBe(0);
    expect(womensFormalOnly.crossbody).toBe(0);

    const neutralLoungeOnly = computeStarterCounts(
      {
        coverage: {
          lounge: "2-weeks",
          everyday: "never",
          "smart-casual": "never",
          "business-casual": "never",
          formal: "never",
        },
        climate: "four-season",
      },
      "gender-neutral",
    );
    expect(neutralLoungeOnly.sling).toBe(0);
    expect(neutralLoungeOnly.tote).toBe(0);

    const neutralFormalOnly = computeStarterCounts(
      {
        coverage: {
          lounge: "never",
          everyday: "never",
          "smart-casual": "never",
          "business-casual": "never",
          formal: "2-weeks",
        },
        climate: "four-season",
      },
      "gender-neutral",
    );
    expect(neutralFormalOnly.sling).toBe(0);
    expect(neutralFormalOnly.tote).toBe(0);

    const neutralEveryday = computeStarterCounts(
      {
        coverage: {
          lounge: "never",
          everyday: "rarely",
          "smart-casual": "never",
          "business-casual": "never",
          formal: "never",
        },
        climate: "four-season",
      },
      "gender-neutral",
    );
    expect(neutralEveryday.sling).toBe(1);
    expect(neutralEveryday.tote).toBe(0);

    const neutralSmart = computeStarterCounts(
      {
        coverage: {
          lounge: "never",
          everyday: "never",
          "smart-casual": "rarely",
          "business-casual": "never",
          formal: "never",
        },
        climate: "four-season",
      },
      "gender-neutral",
    );
    expect(neutralSmart.sling).toBe(0);
    expect(neutralSmart.tote).toBe(0);

    const neutralEverydayRoutine: StarterRoutine = {
      coverage: {
        lounge: "never",
        everyday: "rarely",
        "smart-casual": "never",
        "business-casual": "never",
        formal: "never",
      },
      climate: "four-season",
    };
    const midCoolNeutralSling = buildStarterCapsule(
      "mid-cool",
      neutralEverydayRoutine,
      "balanced",
      undefined,
      "gender-neutral",
    ).find((item) => item.garmentType === "sling");
    expect(midCoolNeutralSling?.colorName).toBe("Navy");

    const deepWarmNeutralSling = buildStarterCapsule(
      "deep-warm",
      neutralEverydayRoutine,
      "balanced",
      undefined,
      "gender-neutral",
    ).find((item) => item.garmentType === "sling");
    expect(deepWarmNeutralSling?.colorName).toBe("Navy");

    const neutralBizRarely = computeStarterCounts(
      {
        coverage: {
          lounge: "never",
          everyday: "never",
          "smart-casual": "never",
          "business-casual": "rarely",
          formal: "never",
        },
        climate: "four-season",
      },
      "gender-neutral",
    );
    expect(neutralBizRarely.sling).toBe(0);
    expect(neutralBizRarely.tote).toBe(0);

    const neutralBizRegular = computeStarterCounts(
      {
        coverage: {
          lounge: "never",
          everyday: "never",
          "smart-casual": "never",
          "business-casual": "1-2-days",
          formal: "never",
        },
        climate: "four-season",
      },
      "gender-neutral",
    );
    expect(neutralBizRegular.tote).toBe(1);
  });
});

describe("footwear finish & collision behavior (#66)", () => {
  const GRID_ROUTINE: StarterRoutine = {
    coverage: {
      lounge: "3-5-days",
      everyday: "3-5-days",
      "smart-casual": "3-5-days",
      "business-casual": "3-5-days",
      formal: "3-5-days",
    },
    climate: "four-season",
  };

  const FOOTWEAR_TYPES: readonly GarmentType[] = [
    "sneakers",
    "boots",
    "loafers",
    "dress-shoes",
    "oxfords",
    "flats",
    "sandals",
    "heels",
  ];
  const BOTTOM_TYPES: readonly GarmentType[] = ["jeans", "chinos"];
  const SUEDE_NOTE_PATTERN = /suede|mesh|nubuck/;
  const CALFSKIN_NOTE_PATTERN = /calfskin|full-grain/;
  const HEX_TOKEN_PATTERN = /#[0-9A-Fa-f]{6}/;

  function buildGridCapsule(paletteId: PaletteId, track: WardrobeTrack) {
    return buildStarterCapsule(
      paletteId,
      GRID_ROUTINE,
      "balanced",
      undefined,
      track,
    );
  }

  function firstLeadByType(
    items: readonly WardrobeItem[],
    predicate: (item: WardrobeItem) => boolean,
  ): Map<GarmentType, WardrobeItem> {
    const leads = new Map<GarmentType, WardrobeItem>();
    for (const item of items) {
      if (predicate(item) && !leads.has(item.garmentType)) {
        leads.set(item.garmentType, item);
      }
    }
    return leads;
  }

  it("pins the flagship light-cool menswear capsule and moves sneakers #2 to a suede/textile neutral", () => {
    const items = buildStarterCapsule(
      "light-cool",
      DEFAULT_STARTER_ROUTINE,
      "balanced",
      undefined,
      "menswear",
    );

    const findFirst = (type: GarmentType) =>
      items.find((item) => item.garmentType === type);
    // #189: menswear jeans styling demotes Slate Blue ord 0 to niche, so
    // canonical Charcoal leads #1.
    expect(findFirst("jeans")?.colorName).toBe("Charcoal");
    expect(findFirst("trousers")?.colorName).toBe("Light Gray");
    expect(findFirst("chinos")?.colorName).toBe("Taupe");

    // Smooth-leather footwear shares the palette's primary leather lead by
    // design (single-belt/watch cohesion); formality differentiates via
    // silhouette and material copy, not color exclusivity.
    expect(findFirst("boots")?.colorName).toBe("Dark Brown");
    expect(findFirst("dress-shoes")?.colorName).toBe("Dark Brown");
    expect(findFirst("boots")?.notes).toBe("");
    expect(findFirst("dress-shoes")?.notes).toBe("");
    expect(
      (
        resolveGarmentGuide(
          "boots",
          findFirst("boots")?.colorName ?? "",
          "menswear",
        ) ?? ""
      ).toLowerCase(),
    ).toContain("calfskin");
    expect(
      (
        resolveGarmentGuide(
          "dress-shoes",
          findFirst("dress-shoes")?.colorName ?? "",
          "menswear",
        ) ?? ""
      ).toLowerCase(),
    ).toContain("full-grain");

    // Smooth-leather-first soft shoes (#86): the loafers lead now prefers the
    // palette's calfskin tone (Dark Brown) over eligible suede neutrals,
    // sharing the belt/watch leather lead — formality differentiates via
    // silhouette and material copy, not color exclusivity. Footwear is exempt
    // from focal distinctness, so sharing Dark Brown with boots/dress-shoes
    // is by design. The Warm-season loafers template resolves its
    // smooth-leather fallback note ("Unlined leather or suede loafers...").
    expect(findFirst("loafers")?.colorName).toBe("Dark Brown");
    expect(findFirst("loafers")?.notes).toBe("");
    const loafersGuide = (
      resolveGarmentGuide(
        "loafers",
        findFirst("loafers")?.colorName ?? "",
        "menswear",
      ) ?? ""
    ).toLowerCase();
    expect(loafersGuide).toContain("leather");

    const sneakers = items.filter((item) => item.garmentType === "sneakers");
    expect(sneakers).toHaveLength(2);
    expect(sneakers[0]?.colorName).toBe("Soft White");
    expect(sneakers[0]?.notes).toBe("");
    const firstGuide = (
      resolveGarmentGuide(
        "sneakers",
        sneakers[0]?.colorName ?? "",
        "menswear",
      ) ?? ""
    ).toLowerCase();
    expect(firstGuide).toContain("leather");

    const secondSneakers = sneakers[1];
    // #66 + #191: with tailored trousers excluded from CORE_BOTTOM_GARMENT_TYPES,
    // native canonical Light Gray wins sneakers #2 cleanly.
    expect(secondSneakers?.colorName).toBe("Light Gray");
    expect(secondSneakers?.notes).toBe("");

    const secondGuide = (
      resolveGarmentGuide(
        "sneakers",
        secondSneakers?.colorName ?? "",
        "menswear",
      ) ?? ""
    ).toLowerCase();
    expect(secondGuide).toMatch(SUEDE_NOTE_PATTERN);

    // Oxfords seed once formal coverage reaches "1-2-days" (below that, rare
    // formal consolidates into the derby pair per issue #71); the shared
    // smooth-leather lead holds there too.
    const formalRoutine: StarterRoutine = {
      ...DEFAULT_STARTER_ROUTINE,
      coverage: {
        ...DEFAULT_STARTER_ROUTINE.coverage,
        formal: "1-2-days",
      },
    };
    const formalItems = buildStarterCapsule(
      "light-cool",
      formalRoutine,
      "balanced",
      undefined,
      "menswear",
    );
    const formalFirst = (type: GarmentType) =>
      formalItems.find((item) => item.garmentType === type);
    expect(formalFirst("oxfords")?.colorName).toBe("Dark Brown");
    expect(formalFirst("dress-shoes")?.colorName).toBe("Dark Brown");
    expect(formalFirst("boots")?.colorName).toBe("Dark Brown");
    expect(formalFirst("oxfords")?.notes).toBe("");
    expect(
      (
        resolveGarmentGuide(
          "oxfords",
          formalFirst("oxfords")?.colorName ?? "",
          "menswear",
        ) ?? ""
      ).toLowerCase(),
    ).toContain("calfskin");
  });

  it("keeps secondary sneakers off every core bottom color across all palettes and tracks", () => {
    const violations: string[] = [];
    for (const paletteId of PALETTE_IDS) {
      for (const track of WARDROBE_TRACKS) {
        const items = buildGridCapsule(paletteId, track);
        const bottomColors = new Set(
          items
            .filter((item) => BOTTOM_TYPES.includes(item.garmentType))
            .map((item) => item.colorName),
        );
        const sneakers = items.filter(
          (item) => item.garmentType === "sneakers",
        );
        const secondSneakers = sneakers[1];
        if (
          secondSneakers !== undefined &&
          bottomColors.has(secondSneakers.colorName)
        ) {
          violations.push(
            `${paletteId}/${track}: sneakers #2 '${secondSneakers.colorName}' duplicates core bottoms [${[...bottomColors].sort().join(", ")}]`,
          );
        }
      }
    }
    expect(violations).toEqual([]);
  });

  it("pins lead finish roles instead of formality-tier distinctness", () => {
    // Refined contract (#66, #86): smooth-leather footwear tiers MAY share the
    // palette's primary leather lead (single-belt/watch cohesion is
    // intentional; formality differentiates via silhouette and material
    // copy, not color exclusivity), while soft shoes (loafers/flats/sandals)
    // lead with a leather tone whenever the palette offers one — eligible
    // suede-affine neutrals are only the fallback. No lead may be an
    // accent-role swatch or a footwear-first forbidden color.
    // Eligible leather tones for soft-shoe leads (#86): the five calfskin
    // tones the scorer rewards, NOT the Burgundy-inclusive smooth set —
    // Burgundy is an accent and must never count as eligible leather.
    const LEATHER_TONE_MEMBERSHIP: ReadonlySet<string> = new Set([
      "Black",
      "Dark Brown",
      "Chocolate Brown",
      "Espresso",
      "Tan",
    ]);
    const violations: string[] = [];
    for (const paletteId of PALETTE_IDS) {
      const palette = resolvePalette(paletteId, "balanced");
      const swatchRoleByName = new Map(
        palette.swatches.map((swatch) => [swatch.name, swatch.role] as const),
      );
      const eligibleSuedeNames = new Set(
        palette.swatches
          .filter(
            (swatch) =>
              swatch.role !== "accent" &&
              swatch.isStatement !== true &&
              !LOAFER_FORBIDDEN_SET.has(swatch.name) &&
              (SUEDE_NEUTRAL_SET.has(swatch.name) || swatch.name === "Tan"),
          )
          .map((swatch) => swatch.name),
      );
      const eligibleLeatherNames = new Set(
        palette.swatches
          .filter(
            (swatch) =>
              swatch.role !== "accent" &&
              swatch.isStatement !== true &&
              !LOAFER_FORBIDDEN_SET.has(swatch.name) &&
              LEATHER_TONE_MEMBERSHIP.has(swatch.name),
          )
          .map((swatch) => swatch.name),
      );
      for (const track of WARDROBE_TRACKS) {
        const leads = firstLeadByType(
          buildGridCapsule(paletteId, track),
          (item) =>
            item.category === "Shoes" && item.garmentType !== "sneakers",
        );
        for (const [type, lead] of leads) {
          const context = `${paletteId}/${track} ${type} #1`;
          const smoothFirst =
            type === "boots" ||
            type === "oxfords" ||
            type === "dress-shoes" ||
            type === "heels";
          if (smoothFirst) {
            if (!SMOOTH_LEATHER_TONE_SET.has(lead.colorName)) {
              violations.push(
                `${context} '${lead.colorName}' left the smooth-leather set`,
              );
            }
          } else if (eligibleLeatherNames.size > 0) {
            if (!eligibleLeatherNames.has(lead.colorName)) {
              violations.push(
                `${context} '${lead.colorName}' ignored eligible leather tones [${[...eligibleLeatherNames].join(", ")}]`,
              );
            }
          } else if (eligibleSuedeNames.size > 0) {
            if (!eligibleSuedeNames.has(lead.colorName)) {
              violations.push(
                `${context} '${lead.colorName}' ignored eligible suede neutrals [${[...eligibleSuedeNames].join(", ")}]`,
              );
            }
          } else if (!SMOOTH_LEATHER_TONE_SET.has(lead.colorName)) {
            violations.push(
              `${context} '${lead.colorName}' left the smooth-leather set with no eligible suede neutral available`,
            );
          }
          if (swatchRoleByName.get(lead.colorName) === "accent") {
            violations.push(
              `${context} '${lead.colorName}' is an accent-role swatch`,
            );
          }
          if (LOAFER_FORBIDDEN_SET.has(lead.colorName)) {
            violations.push(
              `${context} '${lead.colorName}' is in the forbidden loafers set`,
            );
          }
        }
      }
    }
    expect(violations).toEqual([]);
  });

  it("couples footwear notes to the resolved material finish of the seeded color", () => {
    const violations: string[] = [];
    for (const paletteId of PALETTE_IDS) {
      for (const track of WARDROBE_TRACKS) {
        const shoes = buildGridCapsule(paletteId, track).filter(
          (item) => item.category === "Shoes",
        );
        for (const item of shoes) {
          const context = `${paletteId}/${track} ${item.garmentType} '${item.colorName}'`;
          if (item.notes !== "") {
            violations.push(
              `${context}: expected empty notes, got "${item.notes}"`,
            );
          }
          const guide = resolveGarmentGuide(
            item.garmentType,
            item.colorName,
            track,
          );
          if (guide === null || guide.trim().length === 0) {
            violations.push(`${context}: empty guide copy`);
            continue;
          }
          if (HEX_TOKEN_PATTERN.test(guide)) {
            violations.push(`${context}: guide leaks a #RRGGBB token`);
          }
          const guideLower = guide.toLowerCase();
          const takesSuedeCopy =
            SUEDE_OR_TEXTILE_SET.has(item.colorName) &&
            (item.garmentType === "loafers" ||
              item.garmentType === "flats" ||
              item.garmentType === "sandals" ||
              item.garmentType === "sneakers");
          if (takesSuedeCopy && !SUEDE_NOTE_PATTERN.test(guideLower)) {
            violations.push(
              `${context}: suede/textile colorway lacks suede/mesh/nubuck guide ("${guide}")`,
            );
          }
          const takesCalfskinCopy =
            (item.garmentType === "oxfords" ||
              item.garmentType === "dress-shoes") &&
            SMOOTH_LEATHER_TONE_SET.has(item.colorName);
          if (takesCalfskinCopy && !CALFSKIN_NOTE_PATTERN.test(guideLower)) {
            violations.push(
              `${context}: smooth-leather colorway lost calfskin/full-grain guide ("${guide}")`,
            );
          }
        }
      }
    }
    expect(violations).toEqual([]);
  });

  it("grows sneaker picker eligibility to cover white, taupe, and light-gray neutrals and keeps every footwear rotation populated", () => {
    const lightCoolBalanced = resolvePalette("light-cool", "balanced");
    const eligibleSneakerNames = getEligibleSwatchesForGarment(
      "sneakers",
      lightCoolBalanced,
      { colorAppetite: "balanced", wardrobeTrack: "menswear" },
    ).map((swatch) => swatch.name);
    const eligibilityViolations: string[] = [];
    for (const requiredName of ["Soft White", "Taupe", "Light Gray"]) {
      if (!eligibleSneakerNames.includes(requiredName)) {
        eligibilityViolations.push(
          `sneaker eligibility on light-cool balanced is missing '${requiredName}' (eligible: [${eligibleSneakerNames.join(", ")}])`,
        );
      }
    }
    expect(eligibilityViolations).toEqual([]);

    const rotationViolations: string[] = [];
    for (const paletteId of PALETTE_IDS) {
      const activePalette = resolvePalette(paletteId, "balanced");
      for (const track of WARDROBE_TRACKS) {
        for (const garmentType of FOOTWEAR_TYPES.filter((type) =>
          GARMENT_TRACKS_BY_TYPE[type].includes(track),
        )) {
          const rotation = getGarmentColorRotation({
            garmentType,
            activePalette,
            wardrobeTrack: track,
          });
          if (rotation.length < 1) {
            rotationViolations.push(
              `${paletteId}/${track}: ${garmentType} color rotation is empty`,
            );
          }
        }
      }
    }
    expect(rotationViolations).toEqual([]);
  });

  it("does not subtract Warm-only day-dress from Year-Round womenswear jeans in four-season or mostly-cold climates", () => {
    const baseCoverage = {
      lounge: "never" as const,
      everyday: "7-10-days" as const,
      "smart-casual": "never" as const,
      "business-casual": "never" as const,
      formal: "never" as const,
    };
    const fourSeasonCounts = computeStarterCounts(
      { coverage: baseCoverage, climate: "four-season" },
      "womenswear",
    );
    const mostlyWarmCounts = computeStarterCounts(
      { coverage: baseCoverage, climate: "mostly-warm" },
      "womenswear",
    );
    expect(fourSeasonCounts["day-dress"]).toBe(2);
    expect(fourSeasonCounts.jeans).toBe(3);
    expect(mostlyWarmCounts["day-dress"]).toBe(3);
    expect(mostlyWarmCounts.jeans).toBe(2);
  });
});

describe("planRoutineSync silhouette and pool breakdown (issue #21)", () => {
  // Unanchored so embedded tokens anywhere in serialized breakdown JSON match.
  const BREAKDOWN_HEX_PATTERN = /#[0-9A-Fa-f]{6}/;

  const CASUAL_ROUTINE: StarterRoutine = {
    coverage: {
      lounge: "3-5-days",
      everyday: "3-5-days",
      "smart-casual": "1-2-days",
      "business-casual": "never",
      formal: "never",
    },
    climate: "four-season",
  };
  const LEAN_ROUTINE: StarterRoutine = {
    coverage: {
      lounge: "1-2-days",
      everyday: "never",
      "smart-casual": "never",
      "business-casual": "never",
      formal: "never",
    },
    climate: "four-season",
  };
  const OFFICE_BIZ_ROUTINE: StarterRoutine = {
    coverage: {
      lounge: "1-2-days",
      everyday: "3-5-days",
      "smart-casual": "3-5-days",
      "business-casual": "3-5-days",
      formal: "never",
    },
    climate: "four-season",
  };
  const NEUTRAL_LOUNGE_NEVER_ROUTINE: StarterRoutine = {
    coverage: {
      lounge: "never",
      everyday: "1-2-days",
      "smart-casual": "never",
      "business-casual": "never",
      formal: "never",
    },
    climate: "four-season",
  };

  /**
   * Collects every violation of the issue #21 breakdown contract for one
   * sync plan (collect-then-assert-once per the repo's #58 convention).
   * Covers: delta-only silhouette entries in GARMENT_TYPES order (1),
   * delta-only pool entries in active-pool declaration order (2), poolId
   * active-membership tagging (3), the three reconciliation sums (4), and
   * label fidelity plus hex leakage (5).
   */
  function collectBreakdownViolations(
    plan: RoutineSyncPlan,
    context: string,
    routine: StarterRoutine,
    track: WardrobeTrack,
  ): string[] {
    const silhouette: readonly RoutineSyncSilhouetteBreakdown[] =
      plan.silhouetteBreakdown;
    const pools: readonly RoutineSyncPoolBreakdown[] = plan.poolBreakdown;
    const violations: string[] = [];

    // Invariant 5: no breakdown object may carry a hex token.
    if (BREAKDOWN_HEX_PATTERN.test(JSON.stringify([silhouette, pools]) ?? "")) {
      violations.push(`${context}: breakdown JSON leaks a #RRGGBB token`);
    }

    // Invariant 5: labels mirror GARMENT_LABEL_BY_TYPE.
    const knownLabels = new Set(Object.values(GARMENT_LABEL_BY_TYPE));
    for (const entry of silhouette) {
      if (entry.label !== GARMENT_LABEL_BY_TYPE[entry.garmentType]) {
        violations.push(
          `${context}: silhouette '${entry.garmentType}' label '${entry.label}' does not match GARMENT_LABEL_BY_TYPE`,
        );
      }
    }
    for (const pool of pools) {
      for (const memberLabel of pool.memberLabels) {
        if (!knownLabels.has(memberLabel)) {
          violations.push(
            `${context}: pool '${pool.poolId}' member label '${memberLabel}' is not a GARMENT_LABEL_BY_TYPE value`,
          );
        }
      }
    }

    // Invariant 1: silhouette entries carry a delta and follow GARMENT_TYPES order.
    let lastTypeIndex = -1;
    for (const entry of silhouette) {
      if (
        entry.toAddCount + entry.toRemoveCount + entry.protectedSurplusCount <=
        0
      ) {
        violations.push(
          `${context}: silhouette entry '${entry.garmentType}' carries no delta`,
        );
      }
      const typeIndex = GARMENT_TYPES.indexOf(entry.garmentType);
      if (typeIndex < 0 || typeIndex <= lastTypeIndex) {
        violations.push(
          `${context}: silhouette entry '${entry.garmentType}' is out of GARMENT_TYPES order`,
        );
      }
      lastTypeIndex = typeIndex;
    }

    // Contract point 3: poolId tags active-pool membership (including
    // climate-ineligible members); null marks the fixed-count branch.
    const activePools = getActiveCoachPools(routine, track);
    for (const entry of silhouette) {
      const owningPool = activePools.find((pool) =>
        pool.types.includes(entry.garmentType),
      );
      const expectedPoolId = owningPool?.id ?? null;
      if (entry.poolId !== expectedPoolId) {
        violations.push(
          `${context}: silhouette '${entry.garmentType}' poolId '${entry.poolId}' !== expected '${expectedPoolId}'`,
        );
      }
    }

    // Invariant 2: pool entries carry a delta and follow active-pool order.
    const poolIdsWithEntries = new Set(pools.map((pool) => pool.poolId));
    const expectedPoolOrder = activePools
      .map((pool) => pool.id)
      .filter((poolId) => poolIdsWithEntries.has(poolId));
    const actualPoolOrder = pools.map((pool) => pool.poolId);
    if (actualPoolOrder.join("|") !== expectedPoolOrder.join("|")) {
      violations.push(
        `${context}: pool entries [${actualPoolOrder.join(", ")}] are not the active pools with deltas in declaration order [${expectedPoolOrder.join(", ")}]`,
      );
    }
    for (const pool of pools) {
      if (
        pool.toAddCount + pool.toRemoveCount + pool.protectedSurplusCount <=
        0
      ) {
        violations.push(
          `${context}: pool entry '${pool.poolId}' carries no delta`,
        );
      }
    }

    // Invariant 4: reconciliation against the plan totals.
    const addSum = silhouette.reduce((sum, entry) => sum + entry.toAddCount, 0);
    if (addSum !== plan.toAdd.length) {
      violations.push(
        `${context}: silhouette toAddCount sum ${addSum} !== plan.toAdd.length ${plan.toAdd.length}`,
      );
    }
    const removeSum = silhouette.reduce(
      (sum, entry) => sum + entry.toRemoveCount,
      0,
    );
    if (removeSum !== plan.toRemoveIds.length) {
      violations.push(
        `${context}: silhouette toRemoveCount sum ${removeSum} !== plan.toRemoveIds.length ${plan.toRemoveIds.length}`,
      );
    }
    const silhouetteProtectedSum = silhouette.reduce(
      (sum, entry) => sum + entry.protectedSurplusCount,
      0,
    );
    const poolProtectedSum = pools.reduce(
      (sum, pool) => sum + pool.protectedSurplusCount,
      0,
    );
    if (
      silhouetteProtectedSum + poolProtectedSum !==
      plan.protectedSurplusCount
    ) {
      violations.push(
        `${context}: protected sums ${silhouetteProtectedSum} + ${poolProtectedSum} !== plan.protectedSurplusCount ${plan.protectedSurplusCount}`,
      );
    }

    return violations;
  }

  it("scenario A — add-only growth: breakdown mirrors business-casual adds", () => {
    const officeRoutine: StarterRoutine = {
      ...CASUAL_ROUTINE,
      coverage: { ...CASUAL_ROUTINE.coverage, "business-casual": "3-5-days" },
    };
    const seeded = buildSeededCloset("mid-cool", CASUAL_ROUTINE);
    const plan = planRoutineSync(seeded, "mid-cool", officeRoutine);

    // #189 + #191: adding business-casual bottoms shifts the casual-dress sock
    // pairing (replacing Stone with Dark Brown) while minting 2 dress-socks groups.
    expect(plan.toRemoveIds).toEqual([
      "starter-mid-cool-accessories-casual-dress-socks-3",
    ]);
    expect(plan.protectedSurplusCount).toBe(0);
    expect(plan.poolBreakdown).toEqual([]);

    const addCounts = new Map<GarmentType, number>();
    for (const item of plan.toAdd) {
      addCounts.set(
        item.garmentType,
        (addCounts.get(item.garmentType) ?? 0) + 1,
      );
    }
    expect(Object.fromEntries(addCounts)).toEqual({
      chinos: 1,
      trousers: 2,
      "dress-shoes": 2,
      "button-down": 2,
      polo: 1,
      blazer: 1,
      "dress-socks": 2,
      "casual-dress-socks": 1,
    });

    // Every added/removed silhouette carries an entry in GARMENT_TYPES order.
    expect(plan.silhouetteBreakdown.map((entry) => entry.garmentType)).toEqual([
      "chinos",
      "trousers",
      "dress-shoes",
      "button-down",
      "polo",
      "blazer",
      "dress-socks",
      "casual-dress-socks",
    ]);
    for (const entry of plan.silhouetteBreakdown) {
      expect(entry.poolId).toBeNull();
      const added = plan.toAdd.filter(
        (item) => item.garmentType === entry.garmentType,
      );
      const removed = seeded.filter(
        (item) =>
          item.garmentType === entry.garmentType &&
          plan.toRemoveIds.includes(item.id),
      );
      expect(entry.toAddCount).toBe(added.length);
      expect(entry.toRemoveCount).toBe(removed.length);
      expect(added.length).toBeGreaterThan(0);
      // No removals or protected surplus here, so the ledger closes exactly.
      // Issue #109: sock pass entries count GROUPS while their targetCount
      // is in PAIRS (from computeSockDemand), so the closing equation only
      // applies to the fixed schedule-demand entries.
      if (!isSockGarmentType(entry.garmentType)) {
        expect(
          entry.existingCount + entry.toAddCount - entry.toRemoveCount,
        ).toBe(entry.targetCount);
      } else {
        // The sock row's targetCount is the group's PAIR target from
        // computeSockDemand, not the group count it reports in toAddCount.
        expect(entry.targetCount).toBe(
          computeSockDemand(officeRoutine)[
            entry.garmentType as keyof ReturnType<typeof computeSockDemand>
          ],
        );
      }
    }

    expect(
      collectBreakdownViolations(plan, "scenario A", officeRoutine, "menswear"),
    ).toEqual([]);
  });

  it("scenario B — remove-only Need trims: breakdown mirrors lean-routine removals", () => {
    const leanDemand = computeScheduleDemand(LEAN_ROUTINE, "menswear");
    expect(leanDemand.poolTotals).toEqual({
      knitwear: 0,
      "lounge-bottoms": 0,
      "casual-fleece": 1,
    });

    const seeded = buildSeededCloset("mid-cool", DEFAULT_STARTER_ROUTINE);
    const plan = planRoutineSync(seeded, "mid-cool", LEAN_ROUTINE);

    expect(plan.toAdd).toEqual([]);
    expect(plan.protectedSurplusCount).toBe(0);

    const removedCounts = new Map<GarmentType, number>();
    for (const item of seeded) {
      if (plan.toRemoveIds.includes(item.id)) {
        removedCounts.set(
          item.garmentType,
          (removedCounts.get(item.garmentType) ?? 0) + 1,
        );
      }
    }
    expect(Object.fromEntries(removedCounts)).toEqual({
      jeans: 2,
      chinos: 1,
      trousers: 1,
      shorts: 2,
      sneakers: 1,
      boots: 1,
      loafers: 1,
      "dress-shoes": 1,
      "crewneck-tee": 2,
      "long-sleeve-tee": 1,
      "button-down": 1,
      flannel: 2,
      "short-sleeve-shirt": 2,
      polo: 1,
      sweater: 1,
      cardigan: 1,
      overshirt: 1,
      blazer: 1,
      belt: 1,
      // Issue #109/#125: LEAN_ROUTINE has no business-casual or formal
      // coverage, so dress-sock DEMAND is zero and planSockGroups skips
      // the type entirely (the leatherTone/static fallback never runs —
      // color selection happens only for demanded types). The seeded
      // Charcoal dress group (the band's only group after the
      // trousers-only narrowing) is unmatched and trims. Casual-dress:
      // LEAN has no everyday or smart-casual coverage either, so
      // casual-dress demand is zero and ALL THREE seeded casual-dress
      // color groups trim. Crew: LEAN's cold lounge days keep the
      // cushioned crew stack's demand alive, so the seeded crew group
      // RETARGETS instead of trimming. Boot: the lean wardrobe keeps no
      // boots (the seeded Need boots trim with the clothing), so the
      // boots-presence gate yields zero demand and the boot group trims.
      // No-show retains its group (warm lounge days count toward its
      // demand) — it retargets instead of trimming.
      "dress-socks": 1,
      "casual-dress-socks": 3,
      "boot-socks": 1,
    });

    for (const [garmentType, count] of removedCounts) {
      const entry = plan.silhouetteBreakdown.find(
        (candidate) => candidate.garmentType === garmentType,
      );
      expect(entry, `${garmentType} missing a silhouette entry`).toBeDefined();
      expect(entry?.toRemoveCount).toBe(count);
    }

    // Entries exist only where a current piece or a demand target exists.
    for (const entry of plan.silhouetteBreakdown) {
      expect(entry.existingCount === 0 && entry.targetCount === 0).toBe(false);
    }

    // Pool entry: knitwear trims to 0, fully climate-eligible in four-season.
    expect(plan.poolBreakdown.map((pool) => pool.poolId)).toEqual(["knitwear"]);
    const knitwearPool = plan.poolBreakdown[0];
    expect(knitwearPool?.targetCount).toBe(0);
    expect(knitwearPool?.toAddCount).toBe(0);
    expect(knitwearPool?.toRemoveCount).toBe(2);
    expect(knitwearPool?.protectedSurplusCount).toBe(0);
    expect(knitwearPool?.memberLabels).toEqual(["Sweater", "Cardigan"]);

    expect(
      collectBreakdownViolations(plan, "scenario B", LEAN_ROUTINE, "menswear"),
    ).toEqual([]);
  });

  it("scenario C — protected-only: surplus is reported per silhouette without status alteration", () => {
    const seeded = buildSeededCloset("mid-cool", DEFAULT_STARTER_ROUTINE);
    const allOwned = seeded.map((item) => ({
      ...item,
      status: "Owned" as const,
      // Sock groups must stay validator-clean: an Owned sock group always
      // owns its full target, unlike the status-only clothing flip.
      ...(isSockGarmentType(item.garmentType)
        ? { ownedCount: item.targetCount ?? 0 }
        : {}),
    }));
    const plan = planRoutineSync(allOwned, "mid-cool", LEAN_ROUTINE);

    expect(plan.toAdd).toHaveLength(0);
    expect(plan.toRemoveIds).toHaveLength(0);
    // Issue #109/#125: of the seven seeded sock color groups left over from
    // the heavier routine, the dress group and all THREE casual-dress
    // color groups are protected surplus (zero lean demand — casual-dress
    // sizes from everyday + smart only). The cushioned crew group and the
    // no-show group MATCH (LEAN's lounge days keep their demand alive, so
    // they re-attach instead of stranding as surplus); the boot group
    // MATCHES (the boots-presence gate reads the post-sync wardrobe, whose
    // Owned boots survive, so the wool group re-attaches instead of
    // stranding as surplus) — 24 silhouettes + 4 sock groups = 28.
    expect(plan.protectedSurplusCount).toBe(28);

    for (const entry of plan.silhouetteBreakdown) {
      expect(entry.toAddCount).toBe(0);
      expect(entry.toRemoveCount).toBe(0);
      expect(entry.protectedSurplusCount).toBeGreaterThan(0);
      // No framing beyond the contract's count fields: the breakdown never
      // carries status-alteration data.
      expect(Object.keys(entry).sort()).toEqual([
        "existingCount",
        "garmentType",
        "label",
        "poolId",
        "protectedSurplusCount",
        "targetCount",
        "toAddCount",
        "toRemoveCount",
      ]);
    }
    for (const pool of plan.poolBreakdown) {
      expect(pool.toAddCount).toBe(0);
      expect(pool.toRemoveCount).toBe(0);
      expect(pool.protectedSurplusCount).toBeGreaterThan(0);
    }

    expect(
      collectBreakdownViolations(plan, "scenario C", LEAN_ROUTINE, "menswear"),
    ).toEqual([]);
  });

  it("scenario D — locked Owned knitwear sibling: no sweater entry, pool carries the sibling add", () => {
    const demand = computeScheduleDemand(OFFICE_BIZ_ROUTINE, "menswear");
    expect(demand.poolTotals.knitwear).toBe(2);
    expect(demand.fixedCounts["long-sleeve-tee"]).toBe(2);

    const ownedSweater: WardrobeItem = {
      id: "locked-sweater-burgundy",
      title: "Burgundy Sweater",
      category: GARMENT_CATEGORY_BY_TYPE.sweater,
      garmentType: "sweater",
      colorName: "Burgundy",
      colorHex: "#6B2737",
      season: "Cold",
      status: "Owned",
      notes: "",
    };
    const plan = planRoutineSync(
      [ownedSweater],
      "light-cool",
      OFFICE_BIZ_ROUTINE,
      "rich",
      undefined,
      "menswear",
    );

    expect(plan.toRemoveIds).toEqual([]);
    expect(plan.protectedSurplusCount).toBe(0);

    // The locked sweater fills its knitwear slot: no add and no silhouette
    // entry may claim a sweater delta.
    expect(plan.toAdd.some((item) => item.garmentType === "sweater")).toBe(
      false,
    );
    expect(
      plan.silhouetteBreakdown.find((entry) => entry.garmentType === "sweater"),
    ).toBeUndefined();

    const addedCardigans = plan.toAdd.filter(
      (item) => item.garmentType === "cardigan",
    );
    expect(addedCardigans).toHaveLength(1);
    const cardiganEntry = plan.silhouetteBreakdown.find(
      (entry) => entry.garmentType === "cardigan",
    );
    expect(cardiganEntry?.toAddCount).toBe(1);
    expect(cardiganEntry?.poolId).toBe("knitwear");

    const addedKnits = plan.toAdd.filter((item) =>
      ["sweater", "cardigan"].includes(item.garmentType),
    );
    const knitwearPool = plan.poolBreakdown.find(
      (pool) => pool.poolId === "knitwear",
    );
    expect(knitwearPool).toBeDefined();
    expect(knitwearPool?.toAddCount).toBe(addedKnits.length);
    expect(knitwearPool?.targetCount).toBe(2);
    expect(knitwearPool?.memberLabels).toEqual(["Sweater", "Cardigan"]);

    expect(
      collectBreakdownViolations(
        plan,
        "scenario D",
        OFFICE_BIZ_ROUTINE,
        "menswear",
      ),
    ).toEqual([]);
  });

  it("scenario E — zero-demand pool: ineligible members stay pool-tagged with per-type deltas", () => {
    const demand = computeScheduleDemand(
      NEUTRAL_LOUNGE_NEVER_ROUTINE,
      "gender-neutral",
    );
    expect(demand.poolTotals).toEqual({
      knitwear: 1,
      "lounge-bottoms": 0,
      "casual-fleece": 1,
    });

    const leggingsItem: WardrobeItem = {
      id: "neutral-leggings-1",
      title: "Charcoal Leggings",
      category: GARMENT_CATEGORY_BY_TYPE.leggings,
      garmentType: "leggings",
      colorName: "Charcoal",
      colorHex: "#3E4A52",
      season: "Year-Round",
      status: "Need",
      notes: "",
    };
    const joggersItem: WardrobeItem = {
      id: "neutral-joggers-1",
      title: "Taupe Joggers",
      category: GARMENT_CATEGORY_BY_TYPE.joggers,
      garmentType: "joggers",
      colorName: "Taupe",
      colorHex: "#8B7D6B",
      season: "Year-Round",
      status: "Owned",
      notes: "",
    };
    const plan = planRoutineSync(
      [leggingsItem, joggersItem],
      "mid-cool",
      NEUTRAL_LOUNGE_NEVER_ROUTINE,
      DEFAULT_COLOR_APPETITE,
      undefined,
      "gender-neutral",
    );

    // Issue #207 (ADR 0007): the Need leggings is a user-added (non-starter
    // id) piece — protected surplus, never trimmed — and the Owned joggers
    // is protected per-type; both stay tagged to their (ineligible)
    // lounge-bottoms pool.
    expect(plan.toRemoveIds).toEqual([]);

    // Both members keep their per-type protected-surplus rows.
    const leggingsEntry = plan.silhouetteBreakdown.find(
      (entry) => entry.garmentType === "leggings",
    );
    expect(leggingsEntry, "leggings missing a silhouette entry").toBeDefined();
    expect(leggingsEntry?.toRemoveCount).toBe(0);
    expect(leggingsEntry?.protectedSurplusCount).toBe(1);
    expect(leggingsEntry?.poolId).toBe("lounge-bottoms");
    const joggersEntry = plan.silhouetteBreakdown.find(
      (entry) => entry.garmentType === "joggers",
    );
    expect(joggersEntry, "joggers missing a silhouette entry").toBeDefined();
    expect(joggersEntry?.toRemoveCount).toBe(0);
    expect(joggersEntry?.protectedSurplusCount).toBe(1);
    expect(joggersEntry?.poolId).toBe("lounge-bottoms");

    // The zero-demand lounge-bottoms pool yields no pool entry while the
    // knitwear pool grows by one sweater.
    expect(
      plan.poolBreakdown.find((pool) => pool.poolId === "lounge-bottoms"),
    ).toBeUndefined();
    const addedSweaters = plan.toAdd.filter(
      (item) => item.garmentType === "sweater",
    );
    expect(addedSweaters).toHaveLength(1);
    const knitwearPool = plan.poolBreakdown.find(
      (pool) => pool.poolId === "knitwear",
    );
    expect(knitwearPool).toBeDefined();
    expect(knitwearPool?.toAddCount).toBe(1);
    expect(knitwearPool?.toRemoveCount).toBe(0);
    expect(knitwearPool?.protectedSurplusCount).toBe(0);
    expect(knitwearPool?.memberLabels).toEqual(["Sweater", "Cardigan"]);
    const sweaterEntry = plan.silhouetteBreakdown.find(
      (entry) => entry.garmentType === "sweater",
    );
    expect(sweaterEntry?.toAddCount).toBe(1);
    expect(sweaterEntry?.poolId).toBe("knitwear");

    expect(
      collectBreakdownViolations(
        plan,
        "scenario E",
        NEUTRAL_LOUNGE_NEVER_ROUTINE,
        "gender-neutral",
      ),
    ).toEqual([]);
  });

  it("scenario F — exact-match wardrobe yields empty breakdowns", () => {
    const seeded = buildSeededCloset("mid-cool", DEFAULT_STARTER_ROUTINE);
    const plan = planRoutineSync(
      seeded,
      "mid-cool",
      DEFAULT_STARTER_ROUTINE,
      DEFAULT_COLOR_APPETITE,
      undefined,
      "menswear",
    );

    expect(plan.toAdd).toEqual([]);
    expect(plan.toRemoveIds).toEqual([]);
    expect(plan.protectedSurplusCount).toBe(0);
    expect(plan.silhouetteBreakdown).toEqual([]);
    expect(plan.poolBreakdown).toEqual([]);

    expect(
      collectBreakdownViolations(
        plan,
        "scenario F",
        DEFAULT_STARTER_ROUTINE,
        "menswear",
      ),
    ).toEqual([]);
  });

  it("scenario G — aggregate reconciliation sweep across palettes, tracks, and routines", () => {
    const sweepPalettes = ["mid-cool", "light-warm"] as const;
    const sweepRoutines = [DEFAULT_STARTER_ROUTINE, LEAN_ROUTINE];

    const violations: string[] = [];
    for (const paletteId of sweepPalettes) {
      for (const track of WARDROBE_TRACKS) {
        const seeded = buildStarterCapsule(
          paletteId,
          DEFAULT_STARTER_ROUTINE,
          DEFAULT_COLOR_APPETITE,
          undefined,
          track,
        );
        for (const routine of sweepRoutines) {
          const plan = planRoutineSync(
            seeded,
            paletteId,
            routine,
            DEFAULT_COLOR_APPETITE,
            undefined,
            track,
          );
          violations.push(
            ...collectBreakdownViolations(
              plan,
              `${paletteId}/${track}`,
              routine,
              track,
            ),
          );
        }
      }
    }
    expect(violations).toEqual([]);
  });

  // Issue #207 (ADR 0007): user-added (non-starter) items are protected
  // content that rides ABOVE the routine target. The trim measures the
  // seeded core against the target and never removes a custom piece.
  describe("provenance-aware trim accounting (issue #207)", () => {
    // Watch target 1 (f < 5), mirroring the seedDrift.test.ts repro.
    const WATCH_TARGET_ONE_ROUTINE: StarterRoutine = {
      coverage: {
        lounge: "7-10-days",
        everyday: "3-5-days",
        "smart-casual": "1-2-days",
        "business-casual": "rarely",
        formal: "rarely",
      },
      climate: "four-season",
    };

    const customCharcoalWatch: WardrobeItem = {
      id: "2fb0c36c-58a9-4885-b41d-59136fabfb6d",
      title: "Charcoal Sport Watch Band for Pixel Watch 4",
      category: GARMENT_CATEGORY_BY_TYPE.watch,
      garmentType: "watch",
      colorName: "Charcoal",
      colorHex: "#363B40",
      season: "Year-Round",
      status: "Need",
      notes: "",
      finish: "textile",
    };

    it("never trims a user-added item that rides above the routine target (the #207 repro)", () => {
      const seededWatch = buildStarterCapsule(
        "light-cool",
        WATCH_TARGET_ONE_ROUTINE,
        "rich",
        undefined,
        "menswear",
      ).filter((item) => item.garmentType === "watch");
      expect(seededWatch).toHaveLength(1);

      const plan = planRoutineSync(
        [...seededWatch, customCharcoalWatch],
        "light-cool",
        WATCH_TARGET_ONE_ROUTINE,
        "rich",
        undefined,
        "menswear",
      );

      expect(plan.toRemoveIds).toEqual([]);
      expect(plan.protectedSurplusCount).toBe(1);
      const watchEntry = plan.silhouetteBreakdown.find(
        (entry) => entry.garmentType === "watch",
      );
      expect(watchEntry).toEqual({
        garmentType: "watch",
        label: GARMENT_LABEL_BY_TYPE.watch,
        poolId: null,
        targetCount: 1,
        existingCount: 2,
        toAddCount: 0,
        toRemoveCount: 0,
        protectedSurplusCount: 1,
      });
      expect(
        plan.nextItems.some((item) => item.id === customCharcoalWatch.id),
      ).toBe(true);
      expect(
        plan.nextItems.some((item) => item.id === seededWatch[0]?.id),
      ).toBe(true);
    });

    it("measures the seeded core against the trim target and removes only trailing seeded Needs when customs ride along", () => {
      // DEFAULT_STARTER_ROUTINE seeds 4 menswear crewneck-tees; LEAN_ROUTINE
      // targets 2. With one custom tee appended, the old total-based trim
      // removed 3 pieces (the custom included); the new core-based trim
      // removes exactly the 2 trailing seeded Needs.
      const seeded = buildSeededCloset("mid-cool", DEFAULT_STARTER_ROUTINE);
      const seededTees = seeded.filter(
        (item) => item.garmentType === "crewneck-tee",
      );
      expect(seededTees.length).toBeGreaterThan(2);
      const customTee: WardrobeItem = {
        id: "custom-tee-1",
        title: "Charcoal Tee",
        category: GARMENT_CATEGORY_BY_TYPE["crewneck-tee"],
        garmentType: "crewneck-tee",
        colorName: "Charcoal",
        colorHex: "#363B40",
        season: "Year-Round",
        status: "Need",
        notes: "",
      };
      const plan = planRoutineSync(
        [...seededTees, customTee],
        "mid-cool",
        LEAN_ROUTINE,
      );

      const removedTeeIds = plan.toRemoveIds.filter((id) =>
        [...seededTees, customTee].some((item) => item.id === id),
      );
      expect(removedTeeIds).toHaveLength(seededTees.length - 2);
      // Only trailing seeded Needs are removed; the custom piece survives.
      const trailingSeeded = seededTees.slice(-(seededTees.length - 2));
      expect(new Set(removedTeeIds)).toEqual(
        new Set(trailingSeeded.map((item) => item.id)),
      );
      expect(plan.toRemoveIds).not.toContain(customTee.id);
      expect(plan.protectedSurplusCount).toBe(1);
    });

    it("counts customs toward deficits like Owned items: custom replaces deleted seed with no add and no remove", () => {
      const seeded = buildSeededCloset("mid-cool", DEFAULT_STARTER_ROUTINE);
      const seededBelt = seeded.find((item) => item.garmentType === "belt");
      expect(seededBelt).toBeDefined();
      const customBelt: WardrobeItem = {
        id: "custom-belt-1",
        title: "Tan Belt",
        category: GARMENT_CATEGORY_BY_TYPE.belt,
        garmentType: "belt",
        colorName: "Tan",
        colorHex: "#A87D50",
        season: "Year-Round",
        status: "Need",
        notes: "",
      };
      const plan = planRoutineSync(
        [...seeded.filter((item) => item.garmentType !== "belt"), customBelt],
        "mid-cool",
        DEFAULT_STARTER_ROUTINE,
      );

      expect(plan.toRemoveIds).toEqual([]);
      expect(plan.toAdd.some((item) => item.garmentType === "belt")).toBe(
        false,
      );
      expect(plan.nextItems.some((item) => item.id === customBelt.id)).toBe(
        true,
      );
    });

    it("protects a custom Need item of a climate-ineligible type instead of trimming it", () => {
      // Womenswear mostly-warm: the Cold-season sweater drops out of the
      // knitwear pool (the Year-Round cardigan holds its demand), so a
      // custom Need sweater is protected surplus instead of being trimmed.
      const seeded = buildSeededCloset(
        "mid-cool",
        DEFAULT_STARTER_ROUTINE,
        "balanced",
        undefined,
        "womenswear",
      );
      const seededSweaters = seeded.filter(
        (item) => item.garmentType === "sweater",
      );
      expect(seededSweaters.length).toBeGreaterThan(0);
      const customSweater: WardrobeItem = {
        id: "custom-sweater-1",
        title: "Charcoal Sweater",
        category: GARMENT_CATEGORY_BY_TYPE.sweater,
        garmentType: "sweater",
        colorName: "Charcoal",
        colorHex: "#363B40",
        season: "Cold",
        status: "Need",
        notes: "",
      };
      const mostlyWarmRoutine: StarterRoutine = {
        ...DEFAULT_STARTER_ROUTINE,
        climate: "mostly-warm",
      };
      expect(
        computeScheduleDemand(mostlyWarmRoutine, "womenswear").fixedCounts
          .sweater,
      ).toBe(0);
      const plan = planRoutineSync(
        [
          ...seeded.filter((item) => item.garmentType !== "sweater"),
          customSweater,
        ],
        "mid-cool",
        mostlyWarmRoutine,
        "balanced",
        undefined,
        "womenswear",
      );

      expect(plan.toRemoveIds).not.toContain(customSweater.id);
      expect(plan.nextItems.some((item) => item.id === customSweater.id)).toBe(
        true,
      );
      const sweaterEntry = plan.silhouetteBreakdown.find(
        (entry) => entry.garmentType === "sweater",
      );
      expect(sweaterEntry?.protectedSurplusCount).toBe(1);
      expect(plan.protectedSurplusCount).toBe(1);
    });

    it("reports pool-level protected surplus when a custom piece pushes a pool over target", () => {
      // gender-neutral NEUTRAL_LOUNGE_NEVER_ROUTINE keeps a knitwear target
      // of 1: the seeded sweater plus a custom cardigan rides one above it.
      // The old pool trim removed the trailing Need cardigan (custom); the
      // core-based trim removes nothing and reports pool-level surplus.
      const seeded = buildSeededCloset(
        "mid-cool",
        NEUTRAL_LOUNGE_NEVER_ROUTINE,
        "balanced",
        undefined,
        "gender-neutral",
      );
      const seededSweater = seeded.find(
        (item) => item.garmentType === "sweater",
      );
      expect(seededSweater).toBeDefined();
      const customCardigan: WardrobeItem = {
        id: "custom-cardigan-1",
        title: "Charcoal Cardigan",
        category: GARMENT_CATEGORY_BY_TYPE.cardigan,
        garmentType: "cardigan",
        colorName: "Charcoal",
        colorHex: "#363B40",
        season: "Cold",
        status: "Need",
        notes: "",
      };
      const plan = planRoutineSync(
        [seededSweater as WardrobeItem, customCardigan],
        "mid-cool",
        NEUTRAL_LOUNGE_NEVER_ROUTINE,
        "balanced",
        undefined,
        "gender-neutral",
      );

      expect(plan.toRemoveIds).toEqual([]);
      const knitwearPool = plan.poolBreakdown.find(
        (pool) => pool.poolId === "knitwear",
      );
      expect(knitwearPool?.protectedSurplusCount).toBe(1);
      expect(knitwearPool?.toRemoveCount).toBe(0);
      expect(plan.nextItems.some((item) => item.id === customCardigan.id)).toBe(
        true,
      );
    });
  });
});

describe("buildDefaultItemTitle (#208)", () => {
  it("reuses the active track's starter template suffix so track-split silhouettes resolve per track", () => {
    expect(buildDefaultItemTitle("shorts", "Charcoal", "menswear")).toBe(
      "Charcoal Chino Shorts",
    );
    expect(buildDefaultItemTitle("shorts", "Charcoal", "womenswear")).toBe(
      "Charcoal Tailored Shorts",
    );
    expect(buildDefaultItemTitle("watch", "Charcoal", "menswear")).toBe(
      "Charcoal Watch",
    );
  });

  it("matches the seeded sock-group title convention verbatim", () => {
    // Color-flexible placeholder stacks stay bare (#109/#125).
    expect(buildDefaultItemTitle("crew-socks", "Charcoal", "menswear")).toBe(
      "Crew Socks",
    );
    expect(buildDefaultItemTitle("no-show-socks", "Navy", "menswear")).toBe(
      "No-Show Socks",
    );
    // Trouser-driven stacks lead with their color.
    expect(buildDefaultItemTitle("dress-socks", "Navy", "menswear")).toBe(
      "Navy Dress Socks",
    );
    expect(
      buildDefaultItemTitle("casual-dress-socks", "Charcoal", "menswear"),
    ).toBe("Charcoal Casual Dress Socks");
    expect(buildDefaultItemTitle("boot-socks", "Charcoal", "menswear")).toBe(
      "Charcoal Boot Socks",
    );
  });

  it("trims the color label and falls back to the bare suffix or sock label when empty", () => {
    expect(buildDefaultItemTitle("watch", "  Charcoal  ", "menswear")).toBe(
      "Charcoal Watch",
    );
    expect(buildDefaultItemTitle("watch", "   ", "menswear")).toBe("Watch");
    expect(buildDefaultItemTitle("dress-socks", "   ", "menswear")).toBe(
      "Dress Socks",
    );
  });

  it("reproduces every seeded closet title verbatim (single-homing backstop)", () => {
    // The equality only depends on (garmentType, colorName, track), so two
    // palettes per track exercise the convention without a full 24-build
    // seeding sweep.
    for (const paletteId of ["mid-cool", "crisp-warm"] as const) {
      for (const track of WARDROBE_TRACKS) {
        const items = buildSeededCloset(
          paletteId,
          DEFAULT_STARTER_ROUTINE,
          DEFAULT_COLOR_APPETITE,
          undefined,
          track,
        );
        for (const item of items) {
          expect(
            buildDefaultItemTitle(item.garmentType, item.colorName, track),
            `${paletteId} ${track} ${item.garmentType} "${item.title}"`,
          ).toBe(item.title);
        }
      }
    }
  });

  it("resolves a color-prefixed title for every non-sock garment type across all tracks", () => {
    for (const track of WARDROBE_TRACKS) {
      for (const garmentType of GARMENT_TYPES) {
        if (isSockGarmentType(garmentType)) {
          continue;
        }
        const title = buildDefaultItemTitle(garmentType, "Charcoal", track);
        expect(title.startsWith("Charcoal "), `${track} ${garmentType}`).toBe(
          true,
        );
        // No template gap may degrade the title to a literal "undefined".
        expect(title.includes("undefined"), title).toBe(false);
        // The template-first lookup must resolve cross-track (the
        // invariants.domain sweep only guarantees per-track-eligible
        // coverage).
        expect(
          getStarterTemplateForGarment(garmentType, track),
          `${track} ${garmentType}`,
        ).toBeDefined();
      }
    }
  });
});
