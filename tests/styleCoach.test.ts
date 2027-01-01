import { describe, expect, it } from "vitest";
import {
  ACCENT_HUE_FAMILY_BY_NAME,
  type AccentHueFamily,
  DARK_BLUE_ANCHOR_NAMES,
  DARK_NEUTRAL_FABRIC_NAMES,
  SIBLING_DISTINCTNESS_MIN_OKLAB_DISTANCE,
  WARM_SEASON_DEEP_ACCENT_MAX_LIGHTNESS,
} from "../src/data/garmentCoaching";
import type { RetailAvailabilityTier } from "../src/data/garmentShoppability";
import { DEFAULT_STARTER_ROUTINE } from "../src/data/routineOptions";
import { GARMENT_POOLS_BY_TRACK } from "../src/data/scheduleSizingTables";
import { SWATCH_CATALOG, SWATCH_CATALOG_LIST } from "../src/data/swatchCatalog";
import { hexToOklab, hexToOklch, oklabDistance } from "../src/lib/color";
import { recommendNextColorForGarment } from "../src/lib/itemDefaults";
import {
  allocateWardrobeColors,
  areZonesCoWearable,
  buildStarterCapsule,
  type CoachSlotRequest,
  computeScheduleDemand,
  evaluateGarmentColorFit,
  evaluateGarmentStyling,
  evaluateRetailAvailability,
  type FunctionalScheduleDemand,
  getAccentHueFitTier,
  getActiveCoachPools,
  getCoachGarmentRotation,
  getGarmentGamutReductionConfig,
  getGarmentPoolId,
  getSwatchFinishAffinities,
  PALETTES_BY_ID,
  planRoutineSync,
  reduceToGarmentGamut,
  resolvePalette,
  resolveShoppabilityProfile,
  selectCoachSilhouettes,
} from "../src/lib/seeding";
import {
  type Category,
  CLIMATES,
  type ColorAppetite,
  type ColorPalette,
  type ColorSwatch,
  GARMENT_CATEGORIES,
  GARMENT_CATEGORY_BY_TYPE,
  GARMENT_TYPES,
  type GarmentType,
  type PaletteId,
  type PaletteMoodTuning,
  type StarterRoutine,
  WARDROBE_TRACKS,
  type WardrobeItem,
  type WardrobeTrack,
} from "../src/types/wardrobe";

function createZeroCounts(): Record<GarmentType, number> {
  return Object.fromEntries(GARMENT_TYPES.map((type) => [type, 0])) as Record<
    GarmentType,
    number
  >;
}

function getSwatch(paletteId: PaletteId, name: string): ColorSwatch {
  const palette = PALETTES_BY_ID[paletteId];
  const found = palette.swatches.find((swatch) => swatch.name === name);
  if (found !== undefined) {
    return found;
  }
  throw new Error(`Swatch "${name}" not found in palette "${paletteId}".`);
}

function getResolvedSwatch(
  paletteId: PaletteId,
  colorAppetite: ColorAppetite,
  tuning: PaletteMoodTuning,
  name: string,
  track?: WardrobeTrack,
): ColorSwatch {
  const palette = resolvePalette(paletteId, colorAppetite, tuning, track);
  const found = palette.swatches.find((swatch) => swatch.name === name);
  if (found !== undefined) {
    return found;
  }
  throw new Error(
    `Swatch "${name}" not found in resolved palette "${paletteId}".`,
  );
}

function makeLockedItem(
  paletteId: PaletteId,
  garmentType: GarmentType,
  colorName: string,
  season: WardrobeItem["season"] = "Year-Round",
  status: WardrobeItem["status"] = "Owned",
): WardrobeItem {
  const swatch = getSwatch(paletteId, colorName);
  return {
    id: `locked-${garmentType}-${colorName.toLowerCase().replaceAll(" ", "-")}`,
    title: `${swatch.name} ${garmentType}`,
    category: GARMENT_CATEGORY_BY_TYPE[garmentType],
    garmentType,
    colorName: swatch.name,
    colorHex: swatch.hex,
    season,
    status,
    notes: "",
  };
}

function formatClosetCanary(
  items: readonly WardrobeItem[],
): Record<Category, readonly string[]> {
  const grouped = Object.fromEntries(
    GARMENT_CATEGORIES.map((category) => [category, [] as string[]]),
  ) as Record<Category, string[]>;

  for (const item of items) {
    grouped[item.category].push(
      `${item.garmentType}(${item.season[0]}):${item.colorName}`,
    );
  }

  return grouped;
}

const FOUR_SEASON_OFFICE_FORMAL_ROUTINE: StarterRoutine = {
  coverage: {
    lounge: "1-2-days",
    everyday: "3-5-days",
    "smart-casual": "3-5-days",
    "business-casual": "1-2-days",
    formal: "rarely",
  },
  climate: "four-season",
};

const MOSTLY_WARM_ROUTINE: StarterRoutine = {
  coverage: {
    lounge: "1-2-days",
    everyday: "3-5-days",
    "smart-casual": "3-5-days",
    "business-casual": "1-2-days",
    formal: "never",
  },
  climate: "mostly-warm",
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

describe("styleCoach Tier 1 isolated rules", () => {
  describe("computeScheduleDemand & selectCoachSilhouettes", () => {
    it("leaves pooled garment counts at 0 in fixedCounts and reports wear-units in poolTotals", () => {
      const menswearDemand = computeScheduleDemand(
        DEFAULT_STARTER_ROUTINE,
        "menswear",
      );
      expect(menswearDemand.fixedCounts.sweater).toBe(0);
      expect(menswearDemand.fixedCounts.cardigan).toBe(0);
      expect(menswearDemand.fixedCounts["long-sleeve-tee"]).toBeGreaterThan(0);
      expect(menswearDemand.fixedCounts.hoodie).toBe(0);
      expect(menswearDemand.fixedCounts.sweatshirt).toBe(0);
      expect(menswearDemand.poolTotals.knitwear).toBeGreaterThan(0);
      expect("cold-casual-tops" in menswearDemand.poolTotals).toBe(false);
      expect(menswearDemand.poolTotals["lounge-bottoms"]).toBe(0);
      expect(menswearDemand.poolTotals["casual-fleece"]).toBeGreaterThan(0);

      const womenswearDemand = computeScheduleDemand(
        DEFAULT_STARTER_ROUTINE,
        "womenswear",
      );
      expect(womenswearDemand.fixedCounts.sweater).toBe(0);
      expect(womenswearDemand.fixedCounts.cardigan).toBe(0);
      expect(womenswearDemand.fixedCounts.leggings).toBe(0);
      expect(womenswearDemand.fixedCounts.joggers).toBe(0);
      expect(womenswearDemand.fixedCounts.hoodie).toBe(0);
      expect(womenswearDemand.fixedCounts.sweatshirt).toBe(0);
      expect(womenswearDemand.poolTotals.knitwear).toBeGreaterThan(0);
      expect(womenswearDemand.poolTotals["lounge-bottoms"]).toBeGreaterThan(0);
      expect("cold-casual-tops" in womenswearDemand.poolTotals).toBe(false);
      expect(womenswearDemand.poolTotals["casual-fleece"]).toBeGreaterThan(0);

      const neutralDemand = computeScheduleDemand(
        DEFAULT_STARTER_ROUTINE,
        "gender-neutral",
      );
      expect(neutralDemand.fixedCounts.sweater).toBe(0);
      expect(neutralDemand.fixedCounts.cardigan).toBe(0);
      expect(neutralDemand.fixedCounts.joggers).toBe(0);
      expect(neutralDemand.fixedCounts.leggings).toBe(0);
      expect(neutralDemand.fixedCounts.hoodie).toBe(0);
      expect(neutralDemand.fixedCounts.sweatshirt).toBe(0);
      expect(neutralDemand.poolTotals.knitwear).toBeGreaterThan(0);
      expect(neutralDemand.poolTotals["lounge-bottoms"]).toBeGreaterThan(0);
      expect("cold-casual-tops" in neutralDemand.poolTotals).toBe(false);
      expect(neutralDemand.poolTotals["casual-fleece"]).toBeGreaterThan(0);
    });

    it("resolves menswear knitwear = 2 to sweater + cardigan regardless of business-casual coverage", () => {
      const demand: FunctionalScheduleDemand = {
        fixedCounts: createZeroCounts(),
        poolTotals: {
          knitwear: 2,
          "lounge-bottoms": 0,
          "casual-fleece": 0,
        },
      };

      for (const businessCasual of ["never", "rarely", "1-2-days"] as const) {
        const counts = selectCoachSilhouettes(
          demand,
          {
            coverage: {
              lounge: "1-2-days",
              everyday: "3-5-days",
              "smart-casual": "1-2-days",
              "business-casual": businessCasual,
              formal: "never",
            },
            climate: "four-season",
          },
          "menswear",
        );
        expect({
          sweater: counts.sweater,
          cardigan: counts.cardigan,
        }).toEqual({ sweater: 1, cardigan: 1 });
      }
    });

    it("preserves direct menswear long-sleeve-tee fixedCounts without pool substitution", () => {
      const demand: FunctionalScheduleDemand = {
        fixedCounts: {
          ...createZeroCounts(),
          "crewneck-tee": 3,
          "long-sleeve-tee": 2,
        },
        poolTotals: {
          knitwear: 0,
          "lounge-bottoms": 0,
          "casual-fleece": 0,
        },
      };

      for (const lounge of ["1-2-days", "7-10-days"] as const) {
        const counts = selectCoachSilhouettes(
          demand,
          {
            coverage: {
              lounge,
              everyday: "3-5-days",
              "smart-casual": "1-2-days",
              "business-casual": "never",
              formal: "never",
            },
            climate: "four-season",
          },
          "menswear",
        );
        expect(counts["long-sleeve-tee"]).toBe(2);
      }
    });

    it("credits an Owned cardigan in lockedItems against knitwear = 2 and fills the remaining 1 deficit with sweater", () => {
      const demand: FunctionalScheduleDemand = {
        fixedCounts: createZeroCounts(),
        poolTotals: {
          knitwear: 2,
          "lounge-bottoms": 0,
          "casual-fleece": 0,
        },
      };

      const ownedCardigan = makeLockedItem("light-cool", "cardigan", "Taupe");
      const counts = selectCoachSilhouettes(
        demand,
        DEFAULT_STARTER_ROUTINE,
        "menswear",
        [ownedCardigan],
      );

      expect({
        sweater: counts.sweater,
        cardigan: counts.cardigan,
      }).toEqual({ sweater: 1, cardigan: 1 });
    });
  });

  describe("getGarmentPoolId", () => {
    it("matches GARMENT_POOLS_BY_TRACK for every pool garment and returns null for non-pool garments across all tracks", () => {
      for (const track of WARDROBE_TRACKS) {
        const expectedPoolByType = new Map<GarmentType, string>();
        for (const pool of GARMENT_POOLS_BY_TRACK[track]) {
          for (const type of pool.types) {
            expectedPoolByType.set(type, pool.id);
          }
        }

        for (const garmentType of GARMENT_TYPES) {
          expect(getGarmentPoolId(garmentType, track)).toBe(
            expectedPoolByType.get(garmentType) ?? null,
          );
        }
      }
    });
  });

  describe("getActiveCoachPools", () => {
    it("keeps menswear knitwear unified as [sweater, cardigan] regardless of business-casual coverage and omits cold-casual-tops", () => {
      for (const tier of ["never", "rarely", "1-2-days"] as const) {
        const pools = getActiveCoachPools(
          {
            ...DEFAULT_STARTER_ROUTINE,
            coverage: {
              ...DEFAULT_STARTER_ROUTINE.coverage,
              "business-casual": tier,
            },
          },
          "menswear",
        );
        expect(pools.find((p) => p.id === "knitwear")?.types).toEqual([
          "sweater",
          "cardigan",
        ]);
        expect(pools.map((p) => p.id)).toEqual(["knitwear", "casual-fleece"]);
      }
    });

    it("keeps direct long-sleeve-tee demand out of active coach pools across outward and lounge-dominant routines", () => {
      const outwardRoutine: StarterRoutine = {
        coverage: {
          lounge: "1-2-days",
          everyday: "3-5-days",
          "smart-casual": "1-2-days",
          "business-casual": "never",
          formal: "never",
        },
        climate: "four-season",
      };
      const loungeDominantRoutine: StarterRoutine = {
        ...outwardRoutine,
        coverage: {
          ...outwardRoutine.coverage,
          lounge: "7-10-days",
        },
      };

      for (const routine of [outwardRoutine, loungeDominantRoutine]) {
        const demand = computeScheduleDemand(routine, "menswear");
        const pools = getActiveCoachPools(routine, "menswear");
        expect(demand.fixedCounts["long-sleeve-tee"]).toBeGreaterThan(0);
        expect("cold-casual-tops" in demand.poolTotals).toBe(false);
        expect(pools.some((p) => p.id === "knitwear")).toBe(true);
        expect(pools.map((p) => p.id)).not.toContain("cold-casual-tops");
      }
    });

    it("filters womenswear pools for mostly-warm climate and preserves GARMENT_POOLS_BY_TRACK elsewhere", () => {
      const warmPools = getActiveCoachPools(MOSTLY_WARM_ROUTINE, "womenswear");
      expect(warmPools).toEqual([
        { id: "knitwear", types: ["cardigan"] },
        { id: "lounge-bottoms", types: ["leggings"] },
        { id: "casual-fleece", types: ["hoodie", "sweatshirt"] },
      ]);

      for (const climate of ["four-season", "mostly-cold"] as const) {
        const nonWarmPools = getActiveCoachPools(
          { ...MOSTLY_WARM_ROUTINE, climate },
          "womenswear",
        );
        expect(nonWarmPools).toEqual(GARMENT_POOLS_BY_TRACK.womenswear);
      }

      for (const climate of CLIMATES) {
        expect(
          getActiveCoachPools(
            { ...MOSTLY_WARM_ROUTINE, climate },
            "gender-neutral",
          ),
        ).toEqual(GARMENT_POOLS_BY_TRACK["gender-neutral"]);
      }
    });

    it("always returns pool IDs and type lists that are subsets of GARMENT_POOLS_BY_TRACK[track]", () => {
      const routines: readonly StarterRoutine[] = [
        DEFAULT_STARTER_ROUTINE,
        FOUR_SEASON_OFFICE_FORMAL_ROUTINE,
        MOSTLY_WARM_ROUTINE,
        OFFICE_BIZ_ROUTINE,
      ];

      for (const track of WARDROBE_TRACKS) {
        const canonicalPools = GARMENT_POOLS_BY_TRACK[track];
        const canonicalById = new Map<string, ReadonlySet<GarmentType>>(
          canonicalPools.map((pool) => [
            pool.id,
            new Set<GarmentType>(pool.types),
          ]),
        );

        for (const baseRoutine of routines) {
          for (const climate of CLIMATES) {
            const routine = { ...baseRoutine, climate };
            const activePools = getActiveCoachPools(routine, track);

            expect(activePools.map((pool) => pool.id)).toEqual(
              canonicalPools.map((pool) => pool.id),
            );
            for (const activePool of activePools) {
              const allowedTypes = canonicalById.get(activePool.id);
              expect(allowedTypes).toBeDefined();
              expect(new Set(activePool.types).size).toBe(
                activePool.types.length,
              );
              for (const type of activePool.types) {
                expect(allowedTypes?.has(type)).toBe(true);
              }
            }
          }
        }
      }
    });
  });

  describe("areZonesCoWearable", () => {
    it("enforces Coat/Jacket mutual exclusion, dress-tier disjointness, and valid layering pairs", () => {
      expect(areZonesCoWearable("coat", "jacket")).toBe(false);
      expect(areZonesCoWearable("hoodie", "suit")).toBe(false);
      expect(areZonesCoWearable("hoodie", "blazer")).toBe(false);
      expect(areZonesCoWearable("sweatshirt", "suit")).toBe(false);
      expect(areZonesCoWearable("sweatshirt", "blazer")).toBe(false);
      expect(areZonesCoWearable("sweatshirt", "coat")).toBe(true);
      expect(areZonesCoWearable("sweatshirt", "overshirt")).toBe(true);
      expect(areZonesCoWearable("trousers", "jacket")).toBe(true);
      expect(areZonesCoWearable("cardigan", "coat")).toBe(true);
      expect(areZonesCoWearable("jeans", "sweater")).toBe(true);
      expect(areZonesCoWearable("sweater", "flannel")).toBe(true);
      expect(areZonesCoWearable("turtleneck", "day-dress")).toBe(true);
      expect(areZonesCoWearable("day-dress", "overshirt")).toBe(true);
    });
  });

  describe("evaluateGarmentColorFit", () => {
    it("applies hard vetoes for off-category swatches", () => {
      expect(
        evaluateGarmentColorFit("jeans", getSwatch("light-cool", "Dusty Teal"))
          .tier,
      ).toBe("forbidden");
      expect(
        evaluateGarmentColorFit("jeans", getSwatch("mid-cool", "Pine Green"))
          .tier,
      ).toBe("forbidden");
      expect(
        evaluateGarmentColorFit(
          "dress-shirt",
          getSwatch("light-cool", "Burgundy"),
        ).tier,
      ).toBe("forbidden");
      expect(
        evaluateGarmentColorFit("oxfords", getSwatch("light-warm", "Tan"), 0)
          .tier,
      ).toBe("forbidden");
      expect(
        evaluateGarmentColorFit(
          "flannel",
          getResolvedSwatch(
            "light-cool",
            "balanced",
            { vibrancy: "pastel", harmony: "balanced" },
            "Soft Lavender",
          ),
          0,
        ).tier,
      ).toBe("forbidden");
    });

    it("ranks canonical leads above non-canonical options and vetoes Slate Blue on light-cool coats", () => {
      const charcoal = evaluateGarmentColorFit(
        "coat",
        getSwatch("light-cool", "Charcoal"),
        0,
      );
      const taupe = evaluateGarmentColorFit(
        "coat",
        getSwatch("light-cool", "Taupe"),
        0,
      );
      const slateBlue = evaluateGarmentColorFit(
        "coat",
        getSwatch("light-cool", "Slate Blue"),
        0,
      );

      expect(charcoal.tier).toBe("canonical");
      expect(taupe.tier).toBe("canonical");
      expect(charcoal.score).toBeGreaterThan(taupe.score);
      expect(slateBlue.tier).toBe("forbidden");

      const lightGrayHoodie = evaluateGarmentColorFit(
        "hoodie",
        getSwatch("light-cool", "Light Gray"),
        0,
      );
      const softWhiteHoodie = evaluateGarmentColorFit(
        "hoodie",
        getSwatch("light-cool", "Soft White"),
        0,
      );
      expect(lightGrayHoodie.score).toBeGreaterThan(softWhiteHoodie.score);

      const lightGraySweatshirt = evaluateGarmentColorFit(
        "sweatshirt",
        getSwatch("light-cool", "Light Gray"),
        0,
      );
      const dustyBlueSweatshirt = evaluateGarmentColorFit(
        "sweatshirt",
        getSwatch("light-cool", "Dusty Blue"),
        0,
      );
      const darkBrownSweatshirt = evaluateGarmentColorFit(
        "sweatshirt",
        getSwatch("light-cool", "Dark Brown"),
        0,
      );
      const softWhiteSweatshirt = evaluateGarmentColorFit(
        "sweatshirt",
        getSwatch("light-cool", "Soft White"),
        0,
      );
      const pineGreenSweatshirt = evaluateGarmentColorFit(
        "sweatshirt",
        getSwatch("mid-cool", "Pine Green"),
        0,
      );
      expect(lightGraySweatshirt.tier).toBe("canonical");
      expect(dustyBlueSweatshirt.tier).toBe("common");
      // #189: HOODIE_AND_SWEATSHIRT_PROFILE sets defaultTier "common" (Dark
      // Brown / Soft White are common; Pine Green / Crisp White are niche).
      expect(darkBrownSweatshirt.tier).toBe("common");
      expect(softWhiteSweatshirt.tier).toBe("common");
      expect(pineGreenSweatshirt.tier).toBe("niche");
      expect(lightGraySweatshirt.score).toBeGreaterThan(
        softWhiteSweatshirt.score,
      );
    });

    it("leads loafers/flats/sandals #1 with smooth calfskin leather over eligible suede (#86)", () => {
      expect(
        evaluateGarmentColorFit(
          "loafers",
          getSwatch("light-cool", "Dark Brown"),
          0,
        ).score,
      ).toBe(4.2);
      expect(
        evaluateGarmentColorFit("flats", getSwatch("crisp-cool", "Black"), 0)
          .score,
      ).toBe(4.2);
      // Tan is claimed by the calfskin branch (it lives in both the calfskin
      // and suede-affine sets) at the same 4.2 it scored before #86.
      expect(
        evaluateGarmentColorFit("loafers", getSwatch("light-warm", "Tan"), 0)
          .score,
      ).toBe(4.2);
      // #189 + #188: suede/knit neutrals (Taupe on loafers, Warm Gray on
      // sandals) have retailTier "common", so the #188 retail-demotion score
      // cap clamps styling's 1.6 suede score to tierScores.common (0.9);
      // Pewter is unavailable on sandals in the 76-row matrix.
      expect(
        evaluateGarmentColorFit("loafers", getSwatch("light-cool", "Taupe"), 0)
          .score,
      ).toBe(0.9);
      expect(
        evaluateGarmentColorFit(
          "sandals",
          getSwatch("deep-warm", "Warm Gray"),
          0,
          undefined,
          "menswear",
        ).score,
      ).toBe(0.9);
      expect(
        evaluateGarmentColorFit(
          "sandals",
          getSwatch("crisp-cool", "Pewter"),
          0,
          undefined,
          "menswear",
        ).tier,
      ).toBe("forbidden");
      expect(
        evaluateGarmentColorFit("loafers", getSwatch("light-cool", "Taupe"), 1)
          .score,
      ).toBe(0.9);
      expect(
        evaluateGarmentColorFit(
          "loafers",
          getSwatch("light-cool", "Dark Brown"),
          0,
        ).tier,
      ).toBe("canonical");
      expect(
        evaluateGarmentColorFit("loafers", getSwatch("light-warm", "Sand"), 0)
          .tier,
      ).toBe("forbidden");
      expect(
        evaluateGarmentColorFit("sandals", getSwatch("crisp-warm", "Camel"), 0)
          .tier,
      ).toBe("forbidden");
    });
  });

  describe("controlled mini-rack allocateWardrobeColors", () => {
    it("routes secondary work-dress accents through the Pass 4A budget instead of Pass 1B pre-claiming (#85)", () => {
      const palette = resolvePalette("light-cool", "minimal");
      const routine: StarterRoutine = {
        coverage: {
          lounge: "1-2-days",
          everyday: "1-2-days",
          "smart-casual": "3-5-days",
          "business-casual": "rarely",
          formal: "never",
        },
        climate: "four-season",
      };
      const slotsToFill: CoachSlotRequest[] = [
        { garmentType: "work-dress", season: "Year-Round", ordinal: 0 },
        { garmentType: "work-dress", season: "Year-Round", ordinal: 1 },
        { garmentType: "sweater", season: "Cold", ordinal: 0 },
      ];

      const picks = allocateWardrobeColors({
        palette,
        routine,
        colorAppetite: "minimal",
        track: "womenswear",
        slotsToFill,
      });

      const [workDress1Pick, workDress2Pick, sweaterPick] = picks;
      expect(workDress1Pick?.role).not.toBe("accent");
      expect(sweaterPick?.name).toBe("Burgundy");
      // Pre-#85, Pass 1B allocated this slot with Pass-1 tiers (yielding a
      // Charcoal repeat) instead of waiting for Pass 4B neutral routing.
      expect(workDress2Pick?.name).toBe("Taupe");
      expect(workDress2Pick?.role).not.toBe("accent");
    });

    it("spreads cold mid-layers across contrasting neutrals instead of repeating Charcoal in a cold sandwich", () => {
      const palette = resolvePalette("light-cool", "minimal");
      const lockedItems: WardrobeItem[] = [
        makeLockedItem("light-cool", "coat", "Charcoal", "Cold"),
        makeLockedItem("light-cool", "trousers", "Charcoal", "Year-Round"),
        makeLockedItem("light-cool", "jeans", "Slate Blue", "Year-Round"),
      ];
      const slotsToFill: CoachSlotRequest[] = [
        { garmentType: "cardigan", season: "Cold", ordinal: 0 },
        { garmentType: "hoodie", season: "Cold", ordinal: 0 },
      ];

      const picks = allocateWardrobeColors({
        palette,
        routine: DEFAULT_STARTER_ROUTINE,
        colorAppetite: "minimal",
        track: "menswear",
        slotsToFill,
        lockedItems,
      });

      const [cardiganPick, hoodiePick] = picks;
      expect(cardiganPick?.name).not.toBe("Charcoal");
      expect(hoodiePick?.name).toBe("Light Gray");

      // When a higher-ROI sweater claims the single Burgundy accent, both
      // cardigan and hoodie spread across distinct contrasting neutrals.
      const neutralSpreadPicks = allocateWardrobeColors({
        palette,
        routine: DEFAULT_STARTER_ROUTINE,
        colorAppetite: "minimal",
        track: "menswear",
        slotsToFill: [
          { garmentType: "sweater", season: "Cold", ordinal: 0 },
          ...slotsToFill,
        ],
        lockedItems,
      });

      const [sweaterPick, spreadCardigan, spreadHoodie] = neutralSpreadPicks;
      expect(sweaterPick?.name).toBe("Burgundy");
      expect(spreadCardigan?.name).not.toBe("Charcoal");
      expect(spreadHoodie?.name).not.toBe("Charcoal");
      // #189: Dusty Blue is common on hoodie/cardigan and joins Light Gray /
      // Taupe / Sage as a contrasting cold mid-layer option.
      expect(["Light Gray", "Taupe", "Sage", "Dusty Blue"]).toContain(
        spreadCardigan?.name,
      );
      expect(["Light Gray", "Taupe", "Sage", "Dusty Blue"]).toContain(
        spreadHoodie?.name,
      );
      expect(spreadCardigan?.name).not.toBe(spreadHoodie?.name);
    });

    it("prioritizes sweater over hoodie for the single Burgundy accent by social ROI", () => {
      const palette = resolvePalette("light-cool", "minimal");
      const routine: StarterRoutine = {
        coverage: {
          lounge: "1-2-days",
          everyday: "never",
          "smart-casual": "3-5-days",
          "business-casual": "never",
          formal: "never",
        },
        climate: "four-season",
      };
      const slotsToFill: CoachSlotRequest[] = [
        { garmentType: "hoodie", season: "Cold", ordinal: 1 },
        { garmentType: "sweater", season: "Cold", ordinal: 0 },
      ];

      const picks = allocateWardrobeColors({
        palette,
        routine,
        colorAppetite: "minimal",
        track: "menswear",
        slotsToFill,
      });

      const [hoodiePick, sweaterPick] = picks;
      expect(sweaterPick?.name).toBe("Burgundy");
      expect(hoodiePick?.role).not.toBe("accent");
    });

    it("keeps Jacket allocation independent of locked Coat color when Bottoms stay fixed", () => {
      const palette = resolvePalette("mid-cool", "minimal");
      const fixedBottoms: WardrobeItem[] = [
        makeLockedItem("mid-cool", "jeans", "Navy", "Year-Round"),
        makeLockedItem("mid-cool", "trousers", "Charcoal", "Year-Round"),
      ];
      const slotsToFill: CoachSlotRequest[] = [
        { garmentType: "jacket", season: "Year-Round", ordinal: 0 },
      ];

      const withNavyCoat = allocateWardrobeColors({
        palette,
        routine: DEFAULT_STARTER_ROUTINE,
        colorAppetite: "minimal",
        track: "menswear",
        slotsToFill,
        lockedItems: [
          makeLockedItem("mid-cool", "coat", "Navy", "Cold"),
          ...fixedBottoms,
        ],
      });

      const withCharcoalCoat = allocateWardrobeColors({
        palette,
        routine: DEFAULT_STARTER_ROUTINE,
        colorAppetite: "minimal",
        track: "menswear",
        slotsToFill,
        lockedItems: [
          makeLockedItem("mid-cool", "coat", "Charcoal", "Cold"),
          ...fixedBottoms,
        ],
      });

      expect(withNavyCoat[0]?.name).toBe(withCharcoalCoat[0]?.name);
      // #189: Olive is canonical on jacket while Stone is common, so both
      // fixed-bottom runs land on Olive independently of locked Coat color.
      expect(withNavyCoat[0]?.name).toBe("Olive");
    });
  });
});

describe("styleCoach Tier 3 whole-closet canary snapshots", () => {
  const canaries: readonly {
    readonly label: string;
    readonly paletteId: PaletteId;
    readonly colorAppetite: ColorAppetite;
    readonly routine: StarterRoutine;
    readonly track: WardrobeTrack;
    readonly tuning?: PaletteMoodTuning;
    readonly expected: Record<Category, readonly string[]>;
  }[] = [
    {
      label: "1. light-cool / rich / Four-Season Office+Formal / menswear",
      paletteId: "light-cool",
      colorAppetite: "rich",
      routine: FOUR_SEASON_OFFICE_FORMAL_ROUTINE,
      track: "menswear",
      expected: {
        "Base Tops": [
          // Menswear crewneck-tee reduces Soft White -> White (contrast-caution).
          "crewneck-tee(Y):White",
          "crewneck-tee(Y):Light Gray",
          "crewneck-tee(Y):Charcoal",
          "crewneck-tee(Y):Burgundy",
          "long-sleeve-tee(C):Soft White",
          "long-sleeve-tee(C):Pine Green",
          "button-down(Y):Dusty Blue",
          "button-down(Y):Sage",
          "button-down(Y):Pine Green",
          "flannel(C):Pine Green",
          "flannel(C):Burgundy",
          "short-sleeve-shirt(W):Soft White",
          "short-sleeve-shirt(W):Powder Pink",
          "short-sleeve-shirt(W):Taupe",
          "polo(W):Slate Blue",
          "polo(W):Powder Pink",
          "dress-shirt(Y):White",
        ],
        Bottoms: [
          // #189: menswear jeans styling demotes Slate Blue ord 0 to niche, so
          // canonical Charcoal leads #1.
          "jeans(Y):Charcoal",
          "jeans(Y):Slate Blue",
          "chinos(Y):Taupe",
          "chinos(Y):Dark Brown",
          "trousers(Y):Light Gray",
          "shorts(W):Light Gray",
          "shorts(W):Olive",
          "shorts(W):Charcoal",
          // #116: knit-native Light Gray leads woven-toned lounge pools.
          "lounge-shorts(W):Light Gray",
          "joggers(C):Charcoal",
        ],
        "Dresses & One-Pieces": [],
        "Layers & Outerwear": [
          "hoodie(C):Dusty Blue",
          "sweater(C):Burgundy",
          "cardigan(C):Light Gray",
          "overshirt(C):Sage",
          "blazer(Y):Navy",
          "suit(Y):Charcoal",
          "jacket(Y):Taupe",
          "coat(C):Charcoal",
        ],
        Shoes: [
          "sneakers(Y):Soft White",
          "sneakers(Y):Light Gray",
          "boots(C):Dark Brown",
          "loafers(W):Dark Brown",
          "dress-shoes(Y):Dark Brown",
          "oxfords(Y):Dark Brown",
        ],
        Accessories: [
          "belt(Y):Dark Brown",
          "watch(Y):Brushed Steel",
          "sunglasses(Y):Charcoal",
          // #189 + #191: canonical Burgundy leads tie; pocket-square reduces
          // Soft White -> White and avoids matching the tie.
          "tie(Y):Burgundy",
          "pocket-square(Y):White",
        ],
      },
    },
    {
      label: "2. light-cool / balanced / DEFAULT_STARTER_ROUTINE / menswear",
      paletteId: "light-cool",
      colorAppetite: "balanced",
      routine: DEFAULT_STARTER_ROUTINE,
      track: "menswear",
      expected: {
        "Base Tops": [
          // Menswear crewneck-tee reduces Soft White -> White (contrast-caution).
          "crewneck-tee(Y):White",
          "crewneck-tee(Y):Light Gray",
          "crewneck-tee(Y):Charcoal",
          "crewneck-tee(Y):Slate Blue",
          "long-sleeve-tee(C):Soft White",
          "long-sleeve-tee(C):Pine Green",
          "button-down(Y):White",
          "flannel(C):Pine Green",
          "flannel(C):Dusty Blue",
          // The White tee frees the Soft White name for the shirt slot.
          "short-sleeve-shirt(W):Soft White",
          "short-sleeve-shirt(W):Burgundy",
          "polo(W):Dusty Blue",
        ],
        Bottoms: [
          "jeans(Y):Charcoal",
          "jeans(Y):Slate Blue",
          "chinos(Y):Taupe",
          "trousers(Y):Light Gray",
          "shorts(W):Light Gray",
          "shorts(W):Olive",
          // #116: knit-native Light Gray leads woven-toned lounge pools.
          "lounge-shorts(W):Light Gray",
          "joggers(C):Charcoal",
        ],
        "Dresses & One-Pieces": [],
        "Layers & Outerwear": [
          "hoodie(C):Sage",
          "sweater(C):Burgundy",
          "cardigan(C):Light Gray",
          "overshirt(C):Sage",
          "blazer(Y):Navy",
          "jacket(Y):Taupe",
          "coat(C):Charcoal",
        ],
        Shoes: [
          "sneakers(Y):Soft White",
          "sneakers(Y):Light Gray",
          "boots(C):Dark Brown",
          "loafers(W):Dark Brown",
          "dress-shoes(Y):Dark Brown",
        ],
        Accessories: [
          "belt(Y):Dark Brown",
          "watch(Y):Brushed Steel",
          "sunglasses(Y):Charcoal",
        ],
      },
    },
    {
      label: "3. mid-warm / rich / Four-Season Office+Formal / menswear",
      paletteId: "mid-warm",
      colorAppetite: "rich",
      routine: FOUR_SEASON_OFFICE_FORMAL_ROUTINE,
      track: "menswear",
      expected: {
        "Base Tops": [
          "crewneck-tee(Y):Cream",
          "crewneck-tee(Y):Forest Green",
          "crewneck-tee(Y):Olive",
          "crewneck-tee(Y):Dark Indigo",
          "long-sleeve-tee(C):Cream",
          "long-sleeve-tee(C):Olive",
          "button-down(Y):Chambray Blue",
          "button-down(Y):Olive",
          "button-down(Y):Burgundy",
          "flannel(C):Burgundy",
          "flannel(C):Mustard",
          "short-sleeve-shirt(W):Chambray Blue",
          "short-sleeve-shirt(W):Rust",
          "short-sleeve-shirt(W):Mustard",
          "polo(W):Dark Indigo",
          "polo(W):Rust",
          "dress-shirt(Y):White",
        ],
        Bottoms: [
          "jeans(Y):Dark Indigo",
          "jeans(Y):Chocolate Brown",
          "chinos(Y):Khaki",
          "chinos(Y):Forest Green",
          "trousers(Y):Charcoal",
          "shorts(W):Olive",
          "shorts(W):Taupe",
          "shorts(W):Khaki",
          // #116: Dark Indigo (dark-blue) leads mid-warm lounge-shorts over the
          // Chocolate Brown dark-neutral that leads joggers.
          "lounge-shorts(W):Dark Indigo",
          "joggers(C):Chocolate Brown",
        ],
        "Dresses & One-Pieces": [],
        "Layers & Outerwear": [
          "hoodie(C):Chambray Blue",
          "sweater(C):Burgundy",
          "cardigan(C):Rust",
          "overshirt(C):Olive",
          "blazer(Y):Light Gray",
          "suit(Y):Chocolate Brown",
          "jacket(Y):Dark Indigo",
          "coat(C):Taupe",
        ],
        Shoes: [
          "sneakers(Y):Cream",
          "sneakers(Y):Taupe",
          "boots(C):Chocolate Brown",
          "loafers(W):Chocolate Brown",
          "dress-shoes(Y):Chocolate Brown",
          "oxfords(Y):Chocolate Brown",
        ],
        Accessories: [
          "belt(Y):Chocolate Brown",
          "watch(Y):Brushed Steel",
          "sunglasses(Y):Chocolate Brown",
          "tie(Y):Forest Green",
          "pocket-square(Y):White",
        ],
      },
    },
    {
      label: "4. light-cool / balanced / DEFAULT_STARTER_ROUTINE / womenswear",
      paletteId: "light-cool",
      colorAppetite: "balanced",
      routine: DEFAULT_STARTER_ROUTINE,
      track: "womenswear",
      expected: {
        "Base Tops": [
          "crewneck-tee(Y):Soft White",
          "crewneck-tee(Y):Light Gray",
          "long-sleeve-tee(C):Dusty Blue",
          "tank-top(W):Charcoal",
          "knit-top(Y):Dusty Teal",
          "button-down(Y):Chambray Blue",
          "blouse(Y):Soft White",
          "turtleneck(C):Sage",
        ],
        Bottoms: [
          "jeans(Y):Slate Blue",
          "jeans(Y):Soft White",
          "trousers(Y):Taupe",
          "shorts(W):Light Gray",
          "shorts(W):Sage",
          // #116: knit-native Light Gray / dark-led Charcoal lounge leads.
          "lounge-shorts(W):Light Gray",
          "joggers(C):Charcoal",
          "leggings(Y):Charcoal",
          "midi-skirt(Y):Charcoal",
        ],
        "Dresses & One-Pieces": [
          "day-dress(W):Taupe",
          "work-dress(Y):Light Gray",
        ],
        "Layers & Outerwear": [
          "hoodie(C):Light Gray",
          "sweater(C):Burgundy",
          "cardigan(Y):Dusty Teal",
          "blazer(Y):Dusty Blue",
          "jacket(Y):Taupe",
          "coat(C):Charcoal",
        ],
        Shoes: [
          "sneakers(Y):Charcoal",
          "flats(Y):Dark Brown",
          "sandals(W):Dark Brown",
          "loafers(Y):Dark Brown",
          "boots(C):Dark Brown",
        ],
        Accessories: [
          "tote(Y):Charcoal",
          "crossbody(Y):Slate Blue",
          "belt(Y):Dark Brown",
          "scarf(C):Burgundy",
          "sunglasses(Y):Charcoal",
          "watch(Y):Brushed Steel",
        ],
      },
    },
    {
      label: "5. light-warm / rich / Mostly Warm / menswear",
      paletteId: "light-warm",
      colorAppetite: "rich",
      routine: MOSTLY_WARM_ROUTINE,
      track: "menswear",
      expected: {
        "Base Tops": [
          "crewneck-tee(Y):Off-White",
          "crewneck-tee(Y):Oatmeal",
          "crewneck-tee(Y):Navy",
          "crewneck-tee(Y):Sage",
          "button-down(Y):Sky Blue",
          "button-down(Y):White",
          "button-down(Y):Burgundy",
          "short-sleeve-shirt(W):Off-White",
          "short-sleeve-shirt(W):Terracotta",
          "short-sleeve-shirt(W):Amber",
          "polo(W):Tan",
          "polo(W):Amber",
        ],
        Bottoms: [
          "jeans(Y):Navy",
          "jeans(Y):Chocolate Brown",
          "chinos(Y):Sand",
          "chinos(Y):Tan",
          "trousers(Y):Chocolate Brown",
          "shorts(W):Sand",
          "shorts(W):Oatmeal",
          "shorts(W):Olive",
          // #116: knit-native Oatmeal leads the light-warm lounge pool; Navy
          // canonical takes the 1-slot placement when Oatmeal lands on shorts.
          "lounge-shorts(W):Navy",
        ],
        "Dresses & One-Pieces": [],
        "Layers & Outerwear": [
          "hoodie(C):Navy",
          "sweater(C):Burgundy",
          "blazer(Y):Navy",
          "jacket(Y):Sage",
        ],
        Shoes: [
          "sneakers(Y):Off-White",
          "sneakers(Y):White",
          "loafers(W):Tan",
          "dress-shoes(Y):Chocolate Brown",
        ],
        Accessories: [
          "belt(Y):Tan",
          "watch(Y):Brushed Steel",
          "sunglasses(Y):Chocolate Brown",
        ],
      },
    },
    {
      label:
        "6. mid-cool / balanced / DEFAULT_STARTER_ROUTINE / gender-neutral",
      paletteId: "mid-cool",
      colorAppetite: "balanced",
      routine: DEFAULT_STARTER_ROUTINE,
      track: "gender-neutral",
      expected: {
        "Base Tops": [
          "crewneck-tee(Y):Soft White",
          "crewneck-tee(Y):Olive",
          "crewneck-tee(Y):Navy",
          "crewneck-tee(Y):Charcoal",
          "long-sleeve-tee(C):Stone",
          "long-sleeve-tee(C):Navy",
          "tank-top(W):Soft White",
          "tank-top(W):Charcoal",
          "knit-top(Y):Slate Blue",
          "knit-top(Y):Charcoal",
          "button-down(Y):Light Blue",
          "button-down(Y):Pine Green",
          "turtleneck(C):Stone",
        ],
        Bottoms: [
          "jeans(Y):Navy",
          "jeans(Y):Soft White",
          "trousers(Y):Charcoal",
          "shorts(W):Stone",
          "shorts(W):Olive",
          "lounge-shorts(W):Navy",
          "joggers(C):Charcoal",
          "leggings(Y):Charcoal",
        ],
        "Dresses & One-Pieces": [],
        "Layers & Outerwear": [
          "hoodie(C):Light Blue",
          "sweater(C):Burgundy",
          "cardigan(C):Slate Blue",
          "blazer(Y):Navy",
          "jacket(Y):Olive",
          "coat(C):Navy",
        ],
        Shoes: [
          "sneakers(Y):Stone",
          "sneakers(Y):Charcoal",
          "boots(C):Dark Brown",
          "loafers(Y):Dark Brown",
          "sandals(W):Dark Brown",
        ],
        Accessories: [
          "belt(Y):Dark Brown",
          "watch(Y):Brushed Steel",
          "sunglasses(Y):Charcoal",
          "sling(Y):Navy",
          "scarf(Y):Burgundy",
        ],
      },
    },
    {
      label: "7. crisp-cool / rich / Office Biz / menswear",
      paletteId: "crisp-cool",
      colorAppetite: "rich",
      routine: OFFICE_BIZ_ROUTINE,
      track: "menswear",
      expected: {
        "Base Tops": [
          "crewneck-tee(Y):Crisp White",
          "crewneck-tee(Y):Light Gray",
          "crewneck-tee(Y):Black",
          "crewneck-tee(Y):Charcoal",
          "long-sleeve-tee(C):Crisp White",
          "long-sleeve-tee(C):Royal Blue",
          "button-down(Y):Crisp White",
          "button-down(Y):Light Blue",
          "button-down(Y):Royal Blue",
          "button-down(Y):Burgundy",
          "flannel(C):Royal Blue",
          "flannel(C):Emerald",
          "short-sleeve-shirt(W):Pewter",
          "short-sleeve-shirt(W):Emerald",
          "short-sleeve-shirt(W):Light Blue",
          "polo(W):Light Blue",
          "polo(W):Emerald",
          "polo(W):Pewter",
        ],
        Bottoms: [
          "jeans(Y):Navy",
          "jeans(Y):Charcoal",
          "chinos(Y):Pewter",
          "chinos(Y):Black",
          "trousers(Y):Black",
          "trousers(Y):Navy",
          "shorts(W):Light Gray",
          "shorts(W):Slate Blue",
          "shorts(W):Charcoal",
          "lounge-shorts(W):Light Gray",
          "joggers(C):Black",
        ],
        "Dresses & One-Pieces": [],
        "Layers & Outerwear": [
          "hoodie(C):Light Blue",
          "sweater(C):Burgundy",
          "cardigan(C):Light Gray",
          "overshirt(C):Light Gray",
          "blazer(Y):Light Gray",
          "blazer(Y):Pewter",
          "jacket(Y):Slate Blue",
          "coat(C):Navy",
        ],
        Shoes: [
          "sneakers(Y):Crisp White",
          "sneakers(Y):Light Gray",
          "boots(C):Black",
          "loafers(W):Black",
          "dress-shoes(Y):Black",
          "dress-shoes(Y):Burgundy",
        ],
        Accessories: [
          "belt(Y):Black",
          "watch(Y):Brushed Steel",
          "sunglasses(Y):Black",
        ],
      },
    },
    {
      label:
        "8. mid-cool / balanced / vivid+contrast / DEFAULT_STARTER_ROUTINE / menswear",
      paletteId: "mid-cool",
      colorAppetite: "balanced",
      routine: DEFAULT_STARTER_ROUTINE,
      track: "menswear",
      tuning: { vibrancy: "vivid", harmony: "contrast" },
      expected: {
        "Base Tops": [
          // Menswear crewneck-tee reduces Soft White -> White (contrast-caution).
          "crewneck-tee(Y):White",
          "crewneck-tee(Y):Pewter",
          "crewneck-tee(Y):Navy",
          "crewneck-tee(Y):Charcoal",
          "long-sleeve-tee(C):Soft White",
          "long-sleeve-tee(C):Electric Blue",
          "button-down(Y):White",
          "flannel(C):Crimson",
          "flannel(C):Dark Brown",
          "short-sleeve-shirt(W):Soft White",
          "short-sleeve-shirt(W):Stone",
          "polo(W):Charcoal",
        ],
        Bottoms: [
          "jeans(Y):Navy",
          "jeans(Y):Charcoal",
          "chinos(Y):Stone",
          "trousers(Y):Charcoal",
          "shorts(W):Stone",
          "shorts(W):Pewter",
          "lounge-shorts(W):Navy",
          "joggers(C):Charcoal",
        ],
        "Dresses & One-Pieces": [],
        "Layers & Outerwear": [
          "hoodie(C):Stone",
          "sweater(C):Soft White",
          "cardigan(C):Charcoal",
          "overshirt(C):Stone",
          "blazer(Y):Navy",
          "jacket(Y):Pewter",
          "coat(C):Navy",
        ],
        Shoes: [
          "sneakers(Y):Soft White",
          "sneakers(Y):Pewter",
          "boots(C):Dark Brown",
          "loafers(W):Dark Brown",
          "dress-shoes(Y):Dark Brown",
        ],
        Accessories: [
          "belt(Y):Dark Brown",
          "watch(Y):Brushed Steel",
          "sunglasses(Y):Charcoal",
        ],
      },
    },
  ];

  for (const canary of canaries) {
    it(`snapshots ${canary.label} with 0 unused palette swatches`, () => {
      const items = buildStarterCapsule(
        canary.paletteId,
        canary.routine,
        canary.colorAppetite,
        canary.tuning,
        canary.track,
      );
      const palette: ColorPalette = resolvePalette(
        canary.paletteId,
        canary.colorAppetite,
        canary.tuning,
        canary.track,
      );
      const usedNames = new Set(items.map((item) => item.colorName));
      const unused = palette.swatches
        .map((swatch) => swatch.name)
        .filter((name) => !usedNames.has(name));

      expect(unused).toEqual([]);
      expect(formatClosetCanary(items)).toEqual(canary.expected);
    });
  }
});

describe("accent retail fit, seasonal depth & sibling distinctness (issue 80 refinement)", () => {
  const plumAccent: ColorSwatch = {
    name: "Plum",
    hex: "#6D4960",
    role: "accent",
  };
  const burgundyAccent: ColorSwatch = {
    name: "Burgundy",
    hex: "#6B3442",
    role: "accent",
  };
  const dustyTealAccent: ColorSwatch = {
    name: "Dusty Teal",
    hex: "#4A7577",
    role: "accent",
  };
  const pineGreenAccent: ColorSwatch = {
    name: "Pine Green",
    hex: "#314E43",
    role: "accent",
  };
  const deepTealAccent: ColorSwatch = {
    name: "Deep Teal",
    hex: "#245E66",
    role: "accent",
  };
  const royalBlueStatement: ColorSwatch = {
    name: "Royal Blue",
    hex: "#2D5FA8",
    role: "accent",
    isStatement: true,
  };
  const powderPinkAccent: ColorSwatch = {
    name: "Powder Pink",
    hex: "#E4C3CE",
    role: "accent",
  };
  const coralAccent: ColorSwatch = {
    name: "Coral",
    hex: "#D45D48",
    role: "accent",
  };

  const RETAIL_RARE_SHIRT_TYPES: readonly GarmentType[] = [
    "flannel",
    "short-sleeve-shirt",
  ];
  const WARM_SHIRT_TYPES: readonly GarmentType[] = [
    "flannel",
    "short-sleeve-shirt",
    "polo",
  ];
  const ACCENT_KEEPER_TYPES: readonly GarmentType[] = [
    "crewneck-tee",
    "long-sleeve-tee",
    "cardigan",
    "sweater",
  ];

  function buildLightCoolRichOfficeBizCapsule(): WardrobeItem[] {
    return buildStarterCapsule(
      "light-cool",
      OFFICE_BIZ_ROUTINE,
      "rich",
      undefined,
      "menswear",
    );
  }

  function getAccentSwatchNames(palette: ColorPalette): ReadonlySet<string> {
    return new Set(
      palette.swatches
        .filter((swatch) => swatch.role === "accent")
        .map((swatch) => swatch.name),
    );
  }

  describe("accent hue-family retail fit", () => {
    it("forbids retail-unavailable purple accents on flannel and demotes short-sleeve shirts to niche (#189)", () => {
      // #189: purple flannels are retail "unavailable" in the 76-row matrix,
      // so evaluateGarmentColorFit returns "forbidden" while short-sleeve-shirt
      // retains the "niche" demotion.
      expect(
        evaluateGarmentColorFit("flannel", plumAccent, 0, undefined, "menswear")
          .tier,
      ).toBe("forbidden");
      expect(
        evaluateGarmentColorFit("short-sleeve-shirt", plumAccent, 0).tier,
      ).toBe("niche");
    });

    it("keeps wine accents canonical on flannel and demotes teal flannels to niche (#101)", () => {
      expect(
        evaluateGarmentColorFit(
          "flannel",
          burgundyAccent,
          0,
          undefined,
          "menswear",
        ).tier,
      ).toBe("canonical");
      expect(
        evaluateGarmentColorFit(
          "flannel",
          dustyTealAccent,
          0,
          undefined,
          "menswear",
        ).tier,
      ).toBe("niche");
    });

    it("splits the teal-green family: green flannels stay off niche while teal flannels demote to niche (#101)", () => {
      // Green keeps the "common" family fit in the tier table, but the accent
      // fit table is demotion-only ("common" never demotes the substrate
      // canonical flannel evaluation), so the evaluator pins canonical —
      // pinning both realities per the #89 unsatisfiable-pin posture.
      expect(getAccentHueFitTier("flannel", "Pine Green", "menswear")).toBe(
        "common",
      );
      expect(
        evaluateGarmentColorFit(
          "flannel",
          pineGreenAccent,
          0,
          undefined,
          "menswear",
        ).tier,
      ).toBe("canonical");
      // Deep Teal carries the "niche" family fit and demotes.
      expect(
        evaluateGarmentColorFit(
          "flannel",
          deepTealAccent,
          0,
          undefined,
          "menswear",
        ).tier,
      ).toBe("niche");
      // short-sleeve-shirt classifies teal as niche, while polo keeps teal
      // canonical in accentHueFit (demotion-only, so retail rules place Dusty Teal in common).
      expect(getAccentHueFitTier("short-sleeve-shirt", "Dusty Teal")).toBe(
        "niche",
      );
      expect(
        evaluateGarmentColorFit("short-sleeve-shirt", dustyTealAccent, 0).tier,
      ).toBe("niche");
      expect(getAccentHueFitTier("polo", "Dusty Teal")).toBe("canonical");
      expect(evaluateGarmentColorFit("polo", dustyTealAccent, 0).tier).toBe(
        "common",
      );
    });

    it("keeps pink pastels shoppable on short-sleeve shirts and polos (#89, #189)", () => {
      expect(
        evaluateGarmentColorFit("short-sleeve-shirt", powderPinkAccent, 0).tier,
      ).not.toBe("niche");
      expect(
        evaluateGarmentColorFit("polo", powderPinkAccent, 0).tier,
      ).not.toBe("niche");
    });

    it("keeps coral in the pink-rose family: unavailable on menswear flannel, forbidden ord 0 / common ord 1 on womenswear (#89, #189)", () => {
      // #189: menswear flannel makes pink-rose unavailable at all ordinals;
      // womenswear and gender-neutral admit pink-rose as retail "common", while
      // CASUAL_EARTH styling still forbids ordinal 0.
      expect(
        evaluateGarmentColorFit(
          "flannel",
          coralAccent,
          0,
          undefined,
          "menswear",
        ).tier,
      ).toBe("forbidden");
      expect(
        evaluateGarmentColorFit(
          "flannel",
          coralAccent,
          1,
          undefined,
          "menswear",
        ).tier,
      ).toBe("forbidden");
      expect(getAccentHueFitTier("flannel", "Coral", "menswear")).toBe("niche");
      expect(
        evaluateGarmentColorFit(
          "flannel",
          coralAccent,
          0,
          undefined,
          "womenswear",
        ).tier,
      ).toBe("forbidden");
      expect(
        evaluateGarmentColorFit(
          "flannel",
          coralAccent,
          1,
          undefined,
          "womenswear",
        ).tier,
      ).toBe("common");
      expect(
        evaluateGarmentColorFit(
          "flannel",
          coralAccent,
          1,
          undefined,
          "gender-neutral",
        ).tier,
      ).toBe("common");
    });

    it("leaves polo plum placements untouched", () => {
      expect(evaluateGarmentColorFit("polo", plumAccent, 0).tier).not.toBe(
        "niche",
      );
    });

    it("guardrail: crewneck-tee and womenswear/gender-neutral knitwear keep plum common while menswear knitwear marks plum unavailable", () => {
      for (const track of WARDROBE_TRACKS) {
        expect(
          evaluateGarmentColorFit(
            "crewneck-tee",
            plumAccent,
            0,
            undefined,
            track,
          ).tier,
          `crewneck-tee/${track}`,
        ).toBe("common");
      }
      for (const knitType of ["cardigan", "sweater"] as const) {
        expect(
          evaluateGarmentColorFit(
            knitType,
            plumAccent,
            0,
            undefined,
            "menswear",
          ),
          `${knitType}/menswear`,
        ).toMatchObject({ tier: "forbidden", retailTier: "unavailable" });
        for (const track of ["womenswear", "gender-neutral"] as const) {
          expect(
            evaluateGarmentColorFit(knitType, plumAccent, 0, undefined, track)
              .tier,
            `${knitType}/${track}`,
          ).toBe("common");
        }
      }
    });

    it("guardrail: forbidden stays forbidden on flannel for statement swatches", () => {
      expect(
        evaluateGarmentColorFit(
          "flannel",
          royalBlueStatement,
          0,
          undefined,
          "menswear",
        ).tier,
      ).toBe("forbidden");
    });

    it("exposes the hue-family fit tier only for fit-table garments", () => {
      expect(getAccentHueFitTier("crewneck-tee", "Plum")).toBeUndefined();
      expect(
        getAccentHueFitTier("flannel", "Not A Palette Swatch"),
      ).toBeUndefined();
      expect(getAccentHueFitTier("flannel", "Plum", "menswear")).toBe("niche");
      expect(getAccentHueFitTier("short-sleeve-shirt", "Plum")).toBe(
        evaluateGarmentColorFit("short-sleeve-shirt", plumAccent, 0).tier,
      );
    });

    it("maps accent-capable swatch names to hue families", () => {
      const plumFamily: AccentHueFamily | undefined =
        ACCENT_HUE_FAMILY_BY_NAME.Plum;
      expect(plumFamily).toBeDefined();
      expect(ACCENT_HUE_FAMILY_BY_NAME.Burgundy).toBeDefined();
      expect(ACCENT_HUE_FAMILY_BY_NAME["Dusty Teal"]).toBeDefined();
      expect(ACCENT_HUE_FAMILY_BY_NAME["Not A Palette Swatch"]).toBeUndefined();
    });

    it("pins the shared refinement thresholds", () => {
      expect(WARM_SEASON_DEEP_ACCENT_MAX_LIGHTNESS).toBe(0.48);
      expect(SIBLING_DISTINCTNESS_MIN_OKLAB_DISTANCE).toBe(0.08);
    });
  });

  describe("whole-closet properties (light-cool / rich / Office Biz / menswear)", () => {
    it("seeds menswear track-resolved accents cleanly off retail-rare shirts while womenswear keeps the unisex accent base seeded", () => {
      const items = buildLightCoolRichOfficeBizCapsule();

      const retailRareNames = items
        .filter((item) => RETAIL_RARE_SHIRT_TYPES.includes(item.garmentType))
        .map((item) => item.colorName);
      expect(retailRareNames).not.toContain("Plum");
      expect(retailRareNames).not.toContain("Dusty Teal");

      const seededColors = new Set(items.map((item) => item.colorName));
      expect(seededColors).toContain("Burgundy");
      expect(seededColors).toContain("Pine Green");
      expect(seededColors).toContain("Powder Pink");

      const womenswearItems = buildStarterCapsule(
        "light-cool",
        OFFICE_BIZ_ROUTINE,
        "rich",
        undefined,
        "womenswear",
      );
      const womenswearKeeperNames = womenswearItems
        .filter((item) => ACCENT_KEEPER_TYPES.includes(item.garmentType))
        .map((item) => item.colorName);
      // Womenswear resolves the unisex accent base, so Dusty Teal stays on
      // keeper knitwear while Plum remains seeded on focal
      // blouse/dress/scarf silhouettes; the retail breadth behind that access
      // is pinned separately by the CI accent-breadth invariant.
      expect(womenswearKeeperNames).toContain("Dusty Teal");
      expect(womenswearItems.some((item) => item.colorName === "Plum")).toBe(
        true,
      );
    });

    it("keeps pastel accents off Cold-season slots while pastel mood tuning still places them", () => {
      const items = buildStarterCapsule(
        "light-cool",
        DEFAULT_STARTER_ROUTINE,
        "rich",
        undefined,
        "menswear",
      );

      // Cold-season pastel guard: non-pastel accents (Burgundy, Pine Green)
      // are available, so Powder Pink never spends the Pass 4A budget on a
      // Cold slot — the trailing Cold long-sleeve-tee takes Pine Green
      // instead.
      const powderPinkItems = items.filter(
        (item) => item.colorName === "Powder Pink",
      );
      expect(powderPinkItems.length).toBeGreaterThanOrEqual(1);
      for (const item of powderPinkItems) {
        expect(item.season).not.toBe("Cold");
      }
      const coldLongSleeveTees = items.filter(
        (item) =>
          item.garmentType === "long-sleeve-tee" && item.season === "Cold",
      );
      expect(coldLongSleeveTees.length).toBeGreaterThanOrEqual(2);
      for (const item of coldLongSleeveTees) {
        expect(item.colorName).not.toBe("Powder Pink");
      }
      // Powder Pink keeps its realistic warm-season shirting placement.
      expect(
        items.some(
          (item) =>
            item.colorName === "Powder Pink" &&
            (item.season === "Warm" || item.season === "Year-Round"),
        ),
      ).toBe(true);

      // Pastel mood tuning: every active accent is pastel, so
      // hasNonPastelAccent is false and the hard guard stands down — pastel
      // accents still activate, including on Cold slots.
      const pastelTuning: PaletteMoodTuning = {
        vibrancy: "pastel",
        harmony: "balanced",
      };
      const pastelItems = buildStarterCapsule(
        "light-cool",
        DEFAULT_STARTER_ROUTINE,
        "rich",
        pastelTuning,
        "menswear",
      );
      const pastelAccentNames = new Set(
        resolvePalette("light-cool", "rich", pastelTuning, "menswear")
          .swatches.filter((swatch) => swatch.role === "accent")
          .map((swatch) => swatch.name),
      );
      const seededPastelAccents = pastelItems.filter((item) =>
        pastelAccentNames.has(item.colorName),
      );
      expect(seededPastelAccents.length).toBeGreaterThanOrEqual(1);
      expect(seededPastelAccents.some((item) => item.season === "Cold")).toBe(
        true,
      );
    });

    it("keeps flannel siblings perceptually distinct in OKLab", () => {
      const items = buildLightCoolRichOfficeBizCapsule();
      const flannels = items
        .filter((item) => item.garmentType === "flannel")
        .map((item) => ({ name: item.colorName, hex: item.colorHex }));

      const violations: string[] = [];
      for (let first = 0; first < flannels.length; first += 1) {
        for (let second = first + 1; second < flannels.length; second += 1) {
          const firstLab = hexToOklab(flannels[first]?.hex ?? "");
          const secondLab = hexToOklab(flannels[second]?.hex ?? "");
          if (
            firstLab !== null &&
            secondLab !== null &&
            oklabDistance(firstLab, secondLab) <
              SIBLING_DISTINCTNESS_MIN_OKLAB_DISTANCE
          ) {
            violations.push(
              `${flannels[first]?.name} vs ${flannels[second]?.name}`,
            );
          }
        }
      }
      expect(violations).toEqual([]);
    });

    it("keeps deep accents off warm-season retail shirt fabric", () => {
      const items = buildLightCoolRichOfficeBizCapsule();
      const accentNames = getAccentSwatchNames(
        resolvePalette("light-cool", "rich"),
      );

      const violations: string[] = [];
      for (const item of items) {
        if (
          !WARM_SHIRT_TYPES.includes(item.garmentType) ||
          item.season !== "Warm" ||
          !accentNames.has(item.colorName)
        ) {
          continue;
        }
        const lab = hexToOklab(item.colorHex);
        if (lab !== null && lab.L < WARM_SEASON_DEEP_ACCENT_MAX_LIGHTNESS) {
          violations.push(`${item.garmentType}: ${item.colorName}`);
        }
      }
      expect(violations).toEqual([]);
    });

    it("user-locked: lounge-bottom placements hold the narrowed core-anchor baseline", () => {
      const items = buildLightCoolRichOfficeBizCapsule();
      const colorNamesFor = (type: GarmentType): string[] =>
        items
          .filter((item) => item.garmentType === type)
          .map((item) => item.colorName)
          .sort();

      // narrowed core-anchor baseline (user-approved Commit 2 + Commit 3 sizing);
      // #116 pool re-lead: dark-led Charcoal joggers / knit Light Gray shorts:
      expect(colorNamesFor("joggers")).toEqual(["Charcoal"]);
      expect(colorNamesFor("lounge-shorts")).toEqual(["Light Gray"]);
      // menswear seeds no leggings
      expect(colorNamesFor("leggings")).toEqual([]);
    });

    it("user-locked: an accent still reaches a base tee after relocation", () => {
      const wfhCasualRoutine: StarterRoutine = {
        coverage: {
          lounge: "7-10-days",
          everyday: "3-5-days",
          "smart-casual": "1-2-days",
          "business-casual": "rarely",
          formal: "rarely",
        },
        climate: "four-season",
      };
      const items = buildStarterCapsule(
        "light-cool",
        wfhCasualRoutine,
        "rich",
        undefined,
        "menswear",
      );
      const accentNames = getAccentSwatchNames(
        resolvePalette("light-cool", "rich"),
      );

      const teeNames = items
        .filter(
          (item) =>
            item.garmentType === "crewneck-tee" ||
            item.garmentType === "long-sleeve-tee",
        )
        .map((item) => item.colorName);
      expect(teeNames.some((name) => accentNames.has(name))).toBe(true);
    });
  });

  it("keeps day-dress siblings perceptually distinct in OKLab (#88)", () => {
    // deep-cool's standard accents are all deep (Burgundy/Plum/Deep Teal), so
    // Pass 4A must place deep accents on the two Warm day-dress focal slots —
    // pre-#88 day-dress was outside SIBLING_DISTINCTNESS_FOCAL_TYPES, letting
    // the second dress land on Burgundy at Oklab 0.063 from the first Plum.
    const colors = allocateWardrobeColors({
      palette: resolvePalette("deep-cool", "balanced"),
      routine: FOUR_SEASON_OFFICE_FORMAL_ROUTINE,
      colorAppetite: "balanced",
      track: "womenswear",
      slotsToFill: [
        { garmentType: "day-dress", season: "Warm", ordinal: 0, poolId: null },
        { garmentType: "day-dress", season: "Warm", ordinal: 1, poolId: null },
      ],
    });

    const first = colors[0];
    const second = colors[1];
    expect(first?.name).not.toBe(second?.name);
    const firstLab = hexToOklab(first?.hex ?? "");
    const secondLab = hexToOklab(second?.hex ?? "");
    expect(firstLab).not.toBeNull();
    expect(secondLab).not.toBeNull();
    if (firstLab !== null && secondLab !== null) {
      expect(oklabDistance(firstLab, secondLab)).toBeGreaterThanOrEqual(
        SIBLING_DISTINCTNESS_MIN_OKLAB_DISTANCE,
      );
    }
  });

  it("documents the sibling-distinctness exemption scope when exported", async () => {
    const coachingModule = (await import(
      "../src/data/silhouetteCoachingTables"
    )) as unknown as Record<string, unknown>;
    const exempt = coachingModule.SIBLING_DISTINCTNESS_EXEMPT_TYPES;
    if (exempt === undefined) {
      // Not exported yet — this test skips rather than forcing the export.
      return;
    }
    const exemptTypes = new Set(exempt as Iterable<GarmentType>);
    expect(exemptTypes).toEqual(
      new Set<GarmentType>([
        "crewneck-tee",
        "long-sleeve-tee",
        "tank-top",
        "joggers",
        "leggings",
        "lounge-shorts",
      ]),
    );
  });

  describe("cross-knitwear poolId distinctness and dedupe", () => {
    it("prevents exact d=0.000 and near-duplicate d<0.08 cross-knitwear pairs across sweater and cardigan", () => {
      const palette = resolvePalette("light-cool", "rich");
      const slots: CoachSlotRequest[] = [
        {
          garmentType: "jeans",
          season: "Year-Round",
          ordinal: 0,
          poolId: null,
        },
        {
          garmentType: "coat",
          season: "Cold",
          ordinal: 0,
          poolId: null,
        },
        {
          garmentType: "sweater",
          season: "Cold",
          ordinal: 0,
          poolId: "knitwear",
        },
        {
          garmentType: "cardigan",
          season: "Cold",
          ordinal: 0,
          poolId: "knitwear",
        },
      ];

      const colors = allocateWardrobeColors({
        palette,
        routine: OFFICE_BIZ_ROUTINE,
        colorAppetite: "rich",
        track: "menswear",
        slotsToFill: slots,
      });

      const knits = colors.slice(2);
      expect(knits).toHaveLength(2);
      for (let i = 0; i < knits.length; i += 1) {
        for (let j = i + 1; j < knits.length; j += 1) {
          const first = knits[i];
          const second = knits[j];
          expect(first?.name).not.toBe(second?.name);
          const labA = hexToOklab(first?.hex ?? "");
          const labB = hexToOklab(second?.hex ?? "");
          expect(labA).not.toBeNull();
          expect(labB).not.toBeNull();
          if (labA !== null && labB !== null) {
            expect(oklabDistance(labA, labB)).toBeGreaterThanOrEqual(
              SIBLING_DISTINCTNESS_MIN_OKLAB_DISTANCE,
            );
          }
        }
      }
    });

    it("respects locked Owned knitwear pool siblings in planRoutineSync", () => {
      const ownedSweater = makeLockedItem(
        "light-cool",
        "sweater",
        "Burgundy",
        "Cold",
        "Owned",
      );
      const syncPlan = planRoutineSync(
        [ownedSweater],
        "light-cool",
        OFFICE_BIZ_ROUTINE,
        "rich",
        undefined,
        "menswear",
      );

      const addedKnits = syncPlan.toAdd.filter(
        (item) =>
          item.garmentType === "sweater" || item.garmentType === "cardigan",
      );
      expect(addedKnits.length).toBeGreaterThan(0);
      const sweaterLab = hexToOklab(ownedSweater.colorHex);
      expect(sweaterLab).not.toBeNull();
      for (const added of addedKnits) {
        expect(added.colorName).not.toBe("Burgundy");
        const addedLab = hexToOklab(added.colorHex);
        if (sweaterLab !== null && addedLab !== null) {
          expect(oklabDistance(sweaterLab, addedLab)).toBeGreaterThanOrEqual(
            SIBLING_DISTINCTNESS_MIN_OKLAB_DISTANCE,
          );
        }
      }
    });
  });

  describe("lounge-bottom narrowing & RackLedger exclusion (commit 2)", () => {
    it("cycles lounge bottoms strictly across the top 2-3 non-forbidden, non-accent pool swatches", () => {
      const wfhCasualRoutine: StarterRoutine = {
        coverage: {
          lounge: "7-10-days",
          everyday: "3-5-days",
          "smart-casual": "1-2-days",
          "business-casual": "rarely",
          formal: "rarely",
        },
        climate: "four-season",
      };
      const items = buildStarterCapsule(
        "light-cool",
        wfhCasualRoutine,
        "rich",
        undefined,
        "menswear",
      );
      // #116 + #189 + #191: knit-native Light Gray and canonical Charcoal lead;
      // menswear joggers reduce Slate Blue -> Navy (Taupe/Sand/Khaki are niche
      // on men's fleece), while lounge-shorts admit common (minOrdinal: 1) Slate Blue.
      const poolNames = new Set([
        "Charcoal",
        "Light Gray",
        "Navy",
        "Slate Blue",
      ]);
      const loungeBottoms = items.filter(
        (item) =>
          item.garmentType === "joggers" ||
          item.garmentType === "lounge-shorts",
      );

      expect(loungeBottoms.length).toBeGreaterThanOrEqual(8);
      for (const item of loungeBottoms) {
        expect(poolNames.has(item.colorName)).toBe(true);
      }
      expect(
        new Set(
          loungeBottoms
            .filter((i) => i.garmentType === "joggers")
            .map((i) => i.colorName),
        ).size,
      ).toBeLessThanOrEqual(3);
    });

    it("balances lounge-bottom anchor cycling around locked Owned items in planRoutineSync", () => {
      const ownedSlateJoggers = makeLockedItem(
        "light-cool",
        "joggers",
        "Slate Blue",
        "Cold",
        "Owned",
      );
      const ownedSlateJoggers2 = {
        ...makeLockedItem(
          "light-cool",
          "joggers",
          "Slate Blue",
          "Cold",
          "Owned",
        ),
        id: "locked-joggers-slate-blue-2",
      };
      const targetRoutine: StarterRoutine = {
        coverage: {
          lounge: "7-10-days",
          everyday: "1-2-days",
          "smart-casual": "never",
          "business-casual": "never",
          formal: "never",
        },
        climate: "mostly-cold",
      };

      const syncPlan = planRoutineSync(
        [ownedSlateJoggers, ownedSlateJoggers2],
        "light-cool",
        targetRoutine,
        "balanced",
        undefined,
        "menswear",
      );
      const addedJoggers = syncPlan.toAdd.filter(
        (item) => item.garmentType === "joggers",
      );
      expect(addedJoggers.length).toBeGreaterThan(0);
      for (const item of addedJoggers) {
        expect(item.colorName).not.toBe("Slate Blue");
      }
      // #116: the observed round-robin pool re-lead cycles the two
      // non-locked pool swatches (knit Light Gray fills behind Charcoal;
      // woven Taupe drops to common and out of the pool).
      expect(addedJoggers.map((item) => item.colorName)).toEqual([
        "Charcoal",
        "Light Gray",
      ]);
    });

    it("excludes lounge bottoms from RackLedger global saturation and accent budget", () => {
      const palette = resolvePalette("light-cool", "rich");
      const baseSlots: CoachSlotRequest[] = [
        {
          garmentType: "jeans",
          season: "Year-Round",
          ordinal: 0,
          poolId: null,
        },
        { garmentType: "coat", season: "Cold", ordinal: 0, poolId: null },
        {
          garmentType: "crewneck-tee",
          season: "Year-Round",
          ordinal: 0,
          poolId: null,
        },
        {
          garmentType: "crewneck-tee",
          season: "Year-Round",
          ordinal: 1,
          poolId: null,
        },
        { garmentType: "hoodie", season: "Cold", ordinal: 0, poolId: null },
      ];
      const lockedLounge = Array.from({ length: 6 }, (_, idx) => ({
        ...makeLockedItem(
          "light-cool",
          "joggers",
          idx % 2 === 0 ? "Slate Blue" : "Charcoal",
          "Cold",
          "Owned",
        ),
        id: `locked-jogger-${idx}`,
      }));

      const withoutLounge = allocateWardrobeColors({
        palette,
        routine: DEFAULT_STARTER_ROUTINE,
        colorAppetite: "rich",
        track: "menswear",
        slotsToFill: baseSlots,
      });
      const withLounge = allocateWardrobeColors({
        palette,
        routine: DEFAULT_STARTER_ROUTINE,
        colorAppetite: "rich",
        track: "menswear",
        slotsToFill: baseSlots,
        lockedItems: lockedLounge,
      });

      expect(withLounge.map((swatch) => swatch.name)).toEqual(
        withoutLounge.map((swatch) => swatch.name),
      );
    });

    it("keeps every non-lounge garment identical when lounge-bottom count changes from 2 to 6", () => {
      const palette = resolvePalette("light-cool", "rich");
      const nonLoungeSlots: CoachSlotRequest[] = [
        {
          garmentType: "jeans",
          season: "Year-Round",
          ordinal: 0,
          poolId: null,
        },
        {
          garmentType: "chinos",
          season: "Year-Round",
          ordinal: 0,
          poolId: null,
        },
        { garmentType: "coat", season: "Cold", ordinal: 0, poolId: null },
        {
          garmentType: "jacket",
          season: "Year-Round",
          ordinal: 0,
          poolId: null,
        },
        { garmentType: "overshirt", season: "Cold", ordinal: 0, poolId: null },
        {
          garmentType: "crewneck-tee",
          season: "Year-Round",
          ordinal: 0,
          poolId: null,
        },
        {
          garmentType: "crewneck-tee",
          season: "Year-Round",
          ordinal: 1,
          poolId: null,
        },
        {
          garmentType: "crewneck-tee",
          season: "Year-Round",
          ordinal: 2,
          poolId: null,
        },
        {
          garmentType: "crewneck-tee",
          season: "Year-Round",
          ordinal: 3,
          poolId: null,
        },
        {
          garmentType: "short-sleeve-shirt",
          season: "Warm",
          ordinal: 0,
          poolId: null,
        },
        {
          garmentType: "sweater",
          season: "Cold",
          ordinal: 0,
          poolId: "knitwear",
        },
        {
          garmentType: "sneakers",
          season: "Year-Round",
          ordinal: 0,
          poolId: null,
        },
      ];
      const makeLounge = (count: number): CoachSlotRequest[] =>
        Array.from({ length: count }, (_, idx) => ({
          garmentType:
            idx % 2 === 0 ? ("joggers" as const) : ("lounge-shorts" as const),
          season: idx % 2 === 0 ? ("Cold" as const) : ("Warm" as const),
          ordinal: Math.floor(idx / 2),
          poolId: null,
        }));

      const slots2 = [...nonLoungeSlots, ...makeLounge(2)];
      const slots6 = [...nonLoungeSlots, ...makeLounge(6)];

      const colors2 = allocateWardrobeColors({
        palette,
        routine: DEFAULT_STARTER_ROUTINE,
        colorAppetite: "rich",
        track: "menswear",
        slotsToFill: slots2,
      })
        .slice(0, nonLoungeSlots.length)
        .map((s) => s.name);

      const colors6 = allocateWardrobeColors({
        palette,
        routine: DEFAULT_STARTER_ROUTINE,
        colorAppetite: "rich",
        track: "menswear",
        slotsToFill: slots6,
      })
        .slice(0, nonLoungeSlots.length)
        .map((s) => s.name);

      expect(colors6).toEqual(colors2);
    });
  });

  describe("tiered Pass 4B guardrails", () => {
    it("prefers an unused canonical neutral over niche even when zoneAndConc penalizes the canonical", () => {
      const palette = resolvePalette("light-cool", "minimal", {
        vibrancy: "pastel",
        harmony: "tonal",
      });
      const locked = [
        makeLockedItem("light-cool", "polo", "Charcoal", "Warm"),
        makeLockedItem("light-cool", "crewneck-tee", "Taupe", "Year-Round"),
        makeLockedItem("light-cool", "long-sleeve-tee", "Taupe", "Cold"),
        makeLockedItem("light-cool", "button-down", "Taupe", "Year-Round"),
      ];
      const placed = allocateWardrobeColors({
        palette,
        routine: OFFICE_BIZ_ROUTINE,
        colorAppetite: "minimal",
        track: "menswear",
        slotsToFill: [
          { garmentType: "polo", season: "Warm", ordinal: 1, poolId: null },
        ],
        lockedItems: locked,
      });
      expect(placed[0]?.name).not.toBe("Dark Brown");
    });

    it("repeats a canonical neutral on crewneck-tee once distinct canonicals are exhausted rather than picking niche", () => {
      const palette = resolvePalette("light-cool", "rich");
      const canonicalTeeSwatches = palette.swatches.filter(
        (s) =>
          s.role !== "accent" &&
          evaluateGarmentColorFit("crewneck-tee", s, 2).tier !== "niche" &&
          evaluateGarmentColorFit("crewneck-tee", s, 2).tier !== "forbidden",
      );
      const locked = canonicalTeeSwatches.map((s, idx) => ({
        ...makeLockedItem("light-cool", "crewneck-tee", s.name, "Year-Round"),
        id: `locked-tee-${idx}`,
      }));
      const placed = allocateWardrobeColors({
        palette,
        routine: DEFAULT_STARTER_ROUTINE,
        colorAppetite: "rich",
        track: "menswear",
        slotsToFill: [
          {
            garmentType: "crewneck-tee",
            season: "Year-Round",
            ordinal: canonicalTeeSwatches.length,
            poolId: null,
          },
        ],
        lockedItems: locked,
      });
      expect(placed[0]?.name).not.toBe("Dark Brown");
    });

    it("avoids jacket's exact swatch on overshirt when another canonical neutral exists", () => {
      const palette = resolvePalette("light-cool", "rich");
      const locked = [
        makeLockedItem("light-cool", "jacket", "Sage", "Year-Round"),
        makeLockedItem("light-cool", "coat", "Charcoal", "Cold"),
      ];
      const placed = allocateWardrobeColors({
        palette,
        routine: DEFAULT_STARTER_ROUTINE,
        colorAppetite: "rich",
        track: "menswear",
        slotsToFill: [
          {
            garmentType: "overshirt",
            season: "Cold",
            ordinal: 0,
            poolId: null,
          },
        ],
        lockedItems: locked,
      });
      expect(placed[0]?.name).not.toBe("Sage");
    });

    it("avoids deep neutrals (OKLab L < 0.48) on Warm short-sleeve-shirt when lighter canonical neutrals exist", () => {
      const basePalette = resolvePalette("light-cool", "rich");
      const charcoal = basePalette.swatches.find((s) => s.name === "Charcoal");
      const lightGray = basePalette.swatches.find(
        (s) => s.name === "Light Gray",
      );
      expect(charcoal).toBeDefined();
      expect(lightGray).toBeDefined();
      if (!charcoal || !lightGray) return;

      const noAccentPalette = {
        ...basePalette,
        anchors: [charcoal.name],
        topsAndLayers: [lightGray.name],
        accents: [],
        compatibleAccents: [],
        swatches: [charcoal, lightGray],
      };

      const placed = allocateWardrobeColors({
        palette: noAccentPalette,
        routine: DEFAULT_STARTER_ROUTINE,
        colorAppetite: "rich",
        track: "menswear",
        slotsToFill: [
          {
            garmentType: "short-sleeve-shirt",
            season: "Warm",
            ordinal: 0,
            poolId: null,
          },
        ],
      });
      expect(placed[0]).toBeDefined();
      expect(placed[0]?.role).not.toBe("accent");
      expect(placed[0]?.name).not.toBe("Charcoal");
      const oklch = placed[0] ? hexToOklch(placed[0].hex) : null;
      expect(oklch).not.toBeNull();
      expect((oklch?.L ?? 0) >= 0.48).toBe(true);
    });
  });

  describe("getSwatchFinishAffinities", () => {
    it("returns listed affinities and an empty array for missing or inherited object keys", () => {
      expect(getSwatchFinishAffinities("Taupe")).toEqual(["suede", "textile"]);
      expect(getSwatchFinishAffinities("Nonexistent Swatch")).toEqual([]);
      expect(getSwatchFinishAffinities("constructor")).toEqual([]);
      expect(getSwatchFinishAffinities("toString")).toEqual([]);
    });
  });
});

describe("cross-palette knit-native lounge pooling (#116)", () => {
  const LOUNGE_HEAVY_ROUTINE: StarterRoutine = {
    coverage: {
      lounge: "7-10-days",
      everyday: "3-5-days",
      "smart-casual": "1-2-days",
      "business-casual": "never",
      formal: "never",
    },
    climate: "four-season",
  };

  const LAUNDRY_TYPES: readonly GarmentType[] = ["joggers", "lounge-shorts"];

  const seededLoungeItems = (
    paletteId: PaletteId,
    colorAppetite: ColorAppetite,
    track: WardrobeTrack,
  ): readonly WardrobeItem[] =>
    buildStarterCapsule(
      paletteId,
      LOUNGE_HEAVY_ROUTINE,
      colorAppetite,
      undefined,
      track,
    ).filter((item) => LAUNDRY_TYPES.includes(item.garmentType));

  const firstOccurrenceOrder = (names: readonly string[]): string[] => [
    ...new Set(names),
  ];

  it("ranks knit-native Light Gray into cool lounge pools ahead of Taupe (light-cool & deep-cool)", () => {
    for (const paletteId of ["light-cool", "deep-cool"] as const) {
      const items = seededLoungeItems(paletteId, "balanced", "menswear");
      const colors = items.map((item) => item.colorName);
      expect(colors).toContain("Light Gray");
      // #189: deep-cool has only Light Gray + Charcoal canonicals, and Taupe
      // is common (ahead of niche Slate Blue), so Taupe may appear only as a
      // 3rd-slot common fallback, never ahead of Light Gray.
      expect(colors[0]).not.toBe("Taupe");
      for (const garmentType of LAUNDRY_TYPES) {
        const typeColors = items
          .filter((item) => item.garmentType === garmentType)
          .map((item) => item.colorName);
        expect(new Set(typeColors).size).toBeLessThanOrEqual(3);
      }
    }
  });

  it("seeds warm knit neutrals (Oatmeal / Warm Gray) over woven Camel/Tan (light-warm & deep-warm)", () => {
    const lightWarm = seededLoungeItems("light-warm", "balanced", "menswear");
    const deepWarm = seededLoungeItems("deep-warm", "balanced", "menswear");
    const lightWarmColors = lightWarm.map((item) => item.colorName);
    const deepWarmColors = deepWarm.map((item) => item.colorName);
    expect(lightWarmColors).toContain("Oatmeal");
    expect(deepWarmColors).toContain("Warm Gray");
    for (const colors of [lightWarmColors, deepWarmColors]) {
      expect(colors).not.toContain("Camel");
      expect(colors).not.toContain("Tan");
    }
  });

  it("keeps crisp-warm lounge seeds canonical without accent leakage", () => {
    const palette = resolvePalette("crisp-warm", "balanced");
    const items = seededLoungeItems("crisp-warm", "balanced", "menswear");
    expect(items.length).toBeGreaterThan(0);
    for (const item of items) {
      const matched = palette.swatches.find(
        (swatch) => swatch.name === item.colorName,
      );
      expect(matched).toBeDefined();
      if (matched === undefined) continue;
      // No accent leakage: seeded lounge colors are never accent-role.
      expect(matched.role).not.toBe("accent");
      // Every seeded lounge color is a non-forbidden candidate.
      expect(
        evaluateGarmentColorFit(item.garmentType, matched, 0).tier,
      ).not.toBe("forbidden");
    }
  });

  it("falls back to the woven common tone under vivid compression with fewer than 3 canonical candidates (crisp-warm)", () => {
    const palette = resolvePalette("crisp-warm", "balanced", {
      vibrancy: "vivid",
    });
    // compressedTops [Ivory, Khaki, Camel] carries no Olive, leaving only
    // 2 canonical non-accents (Chocolate Brown, Navy) — Tan is forbidden.
    expect(palette.swatches.some((swatch) => swatch.name === "Olive")).toBe(
      false,
    );
    const colors = allocateWardrobeColors({
      palette,
      routine: LOUNGE_HEAVY_ROUTINE,
      colorAppetite: "balanced",
      track: "menswear",
      slotsToFill: [
        { garmentType: "joggers", season: "Cold", ordinal: 0, poolId: null },
        { garmentType: "joggers", season: "Cold", ordinal: 1, poolId: null },
        { garmentType: "joggers", season: "Cold", ordinal: 2, poolId: null },
      ],
    });
    // #189 + #191: Navy is canonical on joggers while Chocolate Brown is common
    // and Khaki is niche on menswear fleece, so Navy leads ahead of Chocolate Brown and Charcoal.
    expect(colors.map((swatch) => swatch.name)).toEqual([
      "Navy",
      "Chocolate Brown",
      "Charcoal",
    ]);
  });

  it("leads womenswear leggings on a dark neutral (light-cool flips Slate Blue -> Charcoal)", () => {
    const items = buildStarterCapsule(
      "light-cool",
      LOUNGE_HEAVY_ROUTINE,
      "balanced",
      undefined,
      "womenswear",
    );
    const firstLeggings = items.find((item) => item.garmentType === "leggings");
    expect(firstLeggings).toBeDefined();
    const leadName = firstLeggings?.colorName ?? "";
    expect(
      DARK_NEUTRAL_FABRIC_NAMES.has(leadName) ||
        DARK_BLUE_ANCHOR_NAMES.has(leadName),
    ).toBe(true);
    expect(leadName).toBe("Charcoal");
  });

  it("aligns getCoachGarmentRotation top-2/3 with the observed seeded lounge order (light-cool)", () => {
    const items = seededLoungeItems("light-cool", "balanced", "menswear");
    for (const garmentType of LAUNDRY_TYPES) {
      const seededOrder = firstOccurrenceOrder(
        items
          .filter((item) => item.garmentType === garmentType)
          .map((item) => item.colorName),
      );
      expect(seededOrder.length).toBeGreaterThan(0);
      const rotation = getCoachGarmentRotation({
        garmentType,
        activePalette: resolvePalette("light-cool", "balanced"),
        wardrobeTrack: "menswear",
      });
      // #189: lounge-shorts matches all 3; joggers matches top-2 canonicals
      // (Charcoal, Light Gray) while #3 diverges (Taupe common in pool vs
      // Slate Blue subTier in rotation).
      const prefix = garmentType === "lounge-shorts" ? 3 : 2;
      expect(rotation.slice(0, prefix).map((swatch) => swatch.name)).toEqual(
        seededOrder.slice(0, prefix),
      );
    }
  });
});

import {
  SIBLING_NEAR_DUPLICATE_PENALTY,
  VIVID_ELIGIBLE_GARMENT_TYPES,
  WARM_SEASON_DEEP_ACCENT_PENALTY,
} from "../src/data/garmentCoaching";
import { GARMENT_ZONE_BY_TYPE } from "../src/data/silhouetteCoachingTables";
import type { OklchColor } from "../src/lib/color";
import {
  createVividTracker,
  explainSwatchScore,
  isSwatchFeasibleForSlot,
  type PlacedRackEntry,
  type RackLedger,
  type ScoreSlotOptions,
  type SwatchScoreContribution,
  scoreSwatchForSlot,
} from "../src/lib/seeding";
import type { Season } from "../src/types/wardrobe";

function buildBreakdownLedger(
  palette: ColorPalette,
  placed: readonly PlacedRackEntry[] = [],
  coreBottomClaims: ReadonlySet<string> = new Set(),
): RackLedger {
  const swatchOklchByHex = new Map<string, OklchColor | null>();
  for (const swatch of palette.swatches) {
    swatchOklchByHex.set(
      swatch.hex.trim().toUpperCase(),
      hexToOklch(swatch.hex),
    );
  }
  return {
    palette,
    routine: DEFAULT_STARTER_ROUTINE,
    track: "menswear",
    totalClothingCount: 12,
    hasOvershirtInScope: false,
    hasNonDeepAccent: true,
    hasNonPastelAccent: true,
    placed: [...placed],
    typeColorCounts: new Map(),
    coreBottomClaims: new Set(coreBottomClaims),
    vividTracker: createVividTracker(palette),
    dressTiersByType: new Map(),
    swatchOklchByHex,
  };
}

function makePlacedEntry(
  paletteId: PaletteId,
  garmentType: GarmentType,
  colorName: string,
  ordinal = 0,
  season: Season = "Year-Round",
): PlacedRackEntry {
  const swatch = getSwatch(paletteId, colorName);
  return {
    garmentType,
    poolId: getGarmentPoolId(garmentType, "menswear"),
    category: GARMENT_CATEGORY_BY_TYPE[garmentType],
    zone: GARMENT_ZONE_BY_TYPE[garmentType],
    season,
    ordinal,
    swatchName: swatch.name,
    colorHex: swatch.hex.trim().toUpperCase(),
    oklch: hexToOklch(swatch.hex),
    role: swatch.role,
  };
}

function breakdownOptions(swatchIndex = 0): ScoreSlotOptions {
  return { allowAccents: true, swatchIndex };
}

describe("swatch score breakdown (#118)", () => {
  const MATRIX_PALETTES: readonly PaletteId[] = [
    "light-warm",
    "light-cool",
    "crisp-cool",
  ];

  const MATRIX_SLOTS: readonly CoachSlotRequest[] = [
    { garmentType: "crewneck-tee", season: "Year-Round", ordinal: 0 },
    { garmentType: "chinos", season: "Year-Round", ordinal: 0 },
    { garmentType: "sweater", season: "Year-Round", ordinal: 0 },
    { garmentType: "loafers", season: "Year-Round", ordinal: 0 },
    { garmentType: "belt", season: "Year-Round", ordinal: 0 },
    { garmentType: "tie", season: "Year-Round", ordinal: 0 },
  ];

  it("scoreSwatchForSlot is the exact left-fold of explainSwatchScore", () => {
    const violations: string[] = [];
    for (const paletteId of MATRIX_PALETTES) {
      const palette = PALETTES_BY_ID[paletteId];
      const ledger = buildBreakdownLedger(palette);
      for (const slot of MATRIX_SLOTS) {
        for (
          let swatchIndex = 0;
          swatchIndex < palette.swatches.length;
          swatchIndex += 1
        ) {
          const swatch = palette.swatches[swatchIndex];
          if (swatch === undefined) {
            continue;
          }
          const optionsVariants: readonly ScoreSlotOptions[] = [
            breakdownOptions(swatchIndex),
            {
              allowAccents: true,
              swatchIndex,
              accentUsagePenalty: 1.5,
            },
          ];
          for (const options of optionsVariants) {
            const total = scoreSwatchForSlot(ledger, slot, swatch, options);
            const folded = explainSwatchScore(
              ledger,
              slot,
              swatch,
              options,
            ).reduce((sum, contribution) => sum + contribution.delta, 0);
            if (folded !== total) {
              violations.push(
                `${paletteId}|${slot.garmentType}|${swatch.name}|${swatchIndex}`,
              );
            }
          }
        }
      }
    }
    expect(violations).toEqual([]);
  });

  it("isolates warm-season-depth for a deep accent on a Warm slot only", () => {
    const palette = PALETTES_BY_ID["light-warm"];
    const ledger = buildBreakdownLedger(palette);
    const burgundy = getSwatch("light-warm", "Burgundy");
    const burgundyOklch = hexToOklch(burgundy.hex);
    expect(
      burgundyOklch !== null &&
        burgundyOklch.L < WARM_SEASON_DEEP_ACCENT_MAX_LIGHTNESS,
    ).toBe(true);
    const options = breakdownOptions();

    const warmEntries = explainSwatchScore(
      ledger,
      { garmentType: "crewneck-tee", season: "Warm", ordinal: 0 },
      burgundy,
      options,
    ).filter((contribution) => contribution.rule === "warm-season-depth");
    expect(warmEntries).toEqual([
      { rule: "warm-season-depth", delta: -WARM_SEASON_DEEP_ACCENT_PENALTY },
    ]);

    const yearRoundEntries = explainSwatchScore(
      ledger,
      { garmentType: "crewneck-tee", season: "Year-Round", ordinal: 0 },
      burgundy,
      options,
    ).filter((contribution) => contribution.rule === "warm-season-depth");
    expect(yearRoundEntries).toEqual([]);
  });

  it("skips the unused-color novelty bonus at repeatable base-tee lead slots while white-family anchors keep it (#222)", () => {
    const palette = PALETTES_BY_ID["light-cool"];
    const ledger = buildBreakdownLedger(palette);
    const sage = getSwatch("light-cool", "Sage");
    const softWhite = getSwatch("light-cool", "Soft White");
    const hasNovelty = (contributions: readonly SwatchScoreContribution[]) =>
      contributions.some(
        (contribution) =>
          contribution.rule === "concentration-budget" &&
          contribution.delta === 1.5,
      );

    const leadSlot: CoachSlotRequest = {
      garmentType: "crewneck-tee",
      season: "Year-Round",
      ordinal: 0,
    };
    // Colored novelty must not boost the lead slot…
    expect(
      hasNovelty(
        explainSwatchScore(ledger, leadSlot, sage, breakdownOptions()),
      ),
    ).toBe(false);
    // …but white-family anchors keep it (soft-white lead survival, #212).
    expect(
      hasNovelty(
        explainSwatchScore(ledger, leadSlot, softWhite, breakdownOptions()),
      ),
    ).toBe(true);

    // Later ordinals keep the full diversity bonus.
    const repeatSlot: CoachSlotRequest = { ...leadSlot, ordinal: 2 };
    expect(
      hasNovelty(
        explainSwatchScore(ledger, repeatSlot, sage, breakdownOptions()),
      ),
    ).toBe(true);
  });

  it("isolates the sneaker-core-bottom-guard veto base by ordinal", () => {
    const palette = PALETTES_BY_ID["crisp-cool"];
    const navy = getSwatch("crisp-cool", "Navy");
    const ledger = buildBreakdownLedger(palette, [], new Set(["Navy"]));
    const cleanLedger = buildBreakdownLedger(palette);

    for (const ordinal of [0, 1]) {
      const slot: CoachSlotRequest = {
        garmentType: "sneakers",
        season: "Year-Round",
        ordinal,
      };
      const contributions = explainSwatchScore(
        ledger,
        slot,
        navy,
        breakdownOptions(),
      );
      expect(contributions).toHaveLength(1);
      const guard = contributions[0];
      expect(guard?.rule).toBe("sneaker-core-bottom-guard");
      const shopScore = evaluateGarmentColorFit(
        "sneakers",
        navy,
        ordinal,
      ).score;
      expect(guard?.delta).toBe(
        (ordinal >= 1 ? -1000 : -25) +
          shopScore -
          0 * 2000 -
          breakdownOptions().swatchIndex * 0.001,
      );

      const unclaimed = explainSwatchScore(
        cleanLedger,
        slot,
        navy,
        breakdownOptions(),
      );
      expect(
        unclaimed.some(
          (contribution) => contribution.rule === "sneaker-core-bottom-guard",
        ),
      ).toBe(false);
    }
  });

  it("isolates tan-belt-boost on a tan leather-tone light-depth palette only", () => {
    const beltSlot: CoachSlotRequest = {
      garmentType: "belt",
      season: "Year-Round",
      ordinal: 0,
    };

    const lightWarm = buildBreakdownLedger(PALETTES_BY_ID["light-warm"]);
    const boosted = explainSwatchScore(
      lightWarm,
      beltSlot,
      getSwatch("light-warm", "Tan"),
      breakdownOptions(),
    ).filter((contribution) => contribution.rule === "tan-belt-boost");
    expect(boosted).toEqual([{ rule: "tan-belt-boost", delta: 0.3 }]);

    const lightCool = buildBreakdownLedger(PALETTES_BY_ID["light-cool"]);
    const neutral = explainSwatchScore(
      lightCool,
      beltSlot,
      getSwatch("light-cool", "Dark Brown"),
      breakdownOptions(),
    ).filter((contribution) => contribution.rule === "tan-belt-boost");
    expect(neutral).toEqual([{ rule: "tan-belt-boost", delta: 0 }]);
  });

  it("emits one sibling-distinctness entry per near-duplicate focal sibling", () => {
    const slot: CoachSlotRequest = {
      garmentType: "sweater",
      season: "Year-Round",
      ordinal: 2,
    };
    const options = breakdownOptions();

    const emptyLedger = buildBreakdownLedger(PALETTES_BY_ID["light-warm"]);
    expect(
      explainSwatchScore(
        emptyLedger,
        slot,
        getSwatch("light-warm", "Sage"),
        options,
      ).filter((contribution) => contribution.rule === "sibling-distinctness"),
    ).toEqual([]);

    const nearDuplicateLedger = buildBreakdownLedger(
      PALETTES_BY_ID["light-warm"],
      [
        makePlacedEntry("light-warm", "sweater", "Sage", 0),
        makePlacedEntry("light-warm", "sweater", "Sage", 1),
      ],
    );
    const siblingEntries: readonly SwatchScoreContribution[] =
      explainSwatchScore(
        nearDuplicateLedger,
        slot,
        getSwatch("light-warm", "Sage"),
        options,
      ).filter((contribution) => contribution.rule === "sibling-distinctness");
    expect(siblingEntries).toEqual([
      { rule: "sibling-distinctness", delta: -SIBLING_NEAR_DUPLICATE_PENALTY },
      { rule: "sibling-distinctness", delta: -SIBLING_NEAR_DUPLICATE_PENALTY },
    ]);
  });

  it("isolates accessory-contrast -3.5 for a tie sharing a placed dress-shirt color", () => {
    const placed = [makePlacedEntry("light-cool", "dress-shirt", "Charcoal")];
    const ledger = buildBreakdownLedger(PALETTES_BY_ID["light-cool"], placed);
    const entries = explainSwatchScore(
      ledger,
      { garmentType: "tie", season: "Year-Round", ordinal: 0 },
      getSwatch("light-cool", "Charcoal"),
      breakdownOptions(),
    ).filter((contribution) => contribution.rule === "accessory-contrast");
    expect(entries).toEqual([{ rule: "accessory-contrast", delta: -3.5 }]);
  });

  it("emits index-tie-break last with the exact tie-break delta", () => {
    const contributions = explainSwatchScore(
      buildBreakdownLedger(PALETTES_BY_ID["light-warm"]),
      { garmentType: "belt", season: "Year-Round", ordinal: 0 },
      getSwatch("light-warm", "Tan"),
      breakdownOptions(7),
    );
    const last = contributions[contributions.length - 1];
    expect(last?.rule).toBe("index-tie-break");
    expect(last?.delta).toBe(-(7 * 0.001));
  });

  it("returns a single -Infinity slot-infeasible veto entry", () => {
    const ledger = buildBreakdownLedger(PALETTES_BY_ID["light-warm"]);
    const burgundy = getSwatch("light-warm", "Burgundy");
    const options: ScoreSlotOptions = {
      allowAccents: false,
      swatchIndex: 0,
    };
    const contributions = explainSwatchScore(
      ledger,
      { garmentType: "crewneck-tee", season: "Year-Round", ordinal: 0 },
      burgundy,
      options,
    );
    expect(contributions).toEqual([
      { rule: "slot-infeasible", delta: Number.NEGATIVE_INFINITY },
    ]);
    expect(
      scoreSwatchForSlot(
        ledger,
        { garmentType: "crewneck-tee", season: "Year-Round", ordinal: 0 },
        burgundy,
        options,
      ),
    ).toBe(Number.NEGATIVE_INFINITY);
  });

  it("returns a single -Infinity tier-forbidden veto entry", () => {
    const palette = resolvePalette("light-warm", "rich", {
      vibrancy: "rich",
      harmony: "balanced",
    });
    const ledger = buildBreakdownLedger(palette);
    const coral = palette.swatches.find((swatch) => swatch.name === "Coral");
    expect(coral).toBeDefined();
    if (coral === undefined) {
      return;
    }
    // Issue #89: statement feasibility must pass so the composer's forbidden
    // tier check is the veto — Coral is clear-chroma (never a vivid statement)
    // and flannel is not vivid-eligible.
    expect(coral.isStatement === true).toBe(false);
    expect(VIVID_ELIGIBLE_GARMENT_TYPES.has("flannel")).toBe(false);
    const flannelSlot: CoachSlotRequest = {
      garmentType: "flannel",
      season: "Year-Round",
      ordinal: 0,
    };
    expect(evaluateGarmentColorFit("flannel", coral, 0).tier).toBe("forbidden");
    const contributions = explainSwatchScore(
      ledger,
      flannelSlot,
      coral,
      breakdownOptions(),
    );
    expect(contributions).toEqual([
      { rule: "tier-forbidden", delta: Number.NEGATIVE_INFINITY },
    ]);
    expect(
      scoreSwatchForSlot(ledger, flannelSlot, coral, breakdownOptions()),
    ).toBe(Number.NEGATIVE_INFINITY);
  });
});

describe("tiered base-top shoppability & canonical repeats (#173)", () => {
  it("repeats canonical staples on 8-12 crewneck-tee rotations instead of scraping Taupe, Plum, Dusty Teal, or Dark Brown", () => {
    const wfhCasualRoutine: StarterRoutine = {
      coverage: {
        lounge: "7-10-days",
        everyday: "3-5-days",
        "smart-casual": "1-2-days",
        "business-casual": "rarely",
        formal: "never",
      },
      climate: "four-season",
    };
    const items = buildStarterCapsule(
      "light-cool",
      wfhCasualRoutine,
      "rich",
      undefined,
      "menswear",
    );
    const eightTees = items
      .filter((item) => item.garmentType === "crewneck-tee")
      .map((item) => item.colorName);
    expect(eightTees).toHaveLength(8);
    expect(new Set(eightTees).size).toBeLessThan(eightTees.length);
    for (const [index, color] of eightTees.entries()) {
      expect(["Taupe", "Plum", "Dusty Teal", "Dark Brown"]).not.toContain(
        color,
      );
      // Menswear Light Cool seeds the reduced Soft White stand-in as a White
      // tee in the bright base-layer slot 0; its effective tier is the
      // reduced "common".
      if (color === "White") {
        expect(index).toBe(0);
        continue;
      }
      const swatch = getSwatch("light-cool", color);
      // Pass 4B places 1 distinct copy of core-family common tees
      // (Slate Blue, Dusty Blue, Sage) before repeating canonical staples.
      const coreFirstPassCommon = new Set(["Slate Blue", "Dusty Blue", "Sage"]);
      const tier = evaluateGarmentColorFit(
        "crewneck-tee",
        swatch,
        2,
        undefined,
        "menswear",
      ).tier;
      if (coreFirstPassCommon.has(color)) {
        expect(tier).toBe("common");
      } else if (index >= 2) {
        expect(tier).toBe("canonical");
      }
    }

    const palette = resolvePalette("light-cool", "rich");
    const twelveTeeSlots: CoachSlotRequest[] = [
      ...Array.from({ length: 12 }, (_, ordinal) => ({
        garmentType: "crewneck-tee" as const,
        season: "Year-Round" as const,
        ordinal,
      })),
      { garmentType: "sweater", season: "Cold", ordinal: 0 },
    ];
    const twelvePicks = allocateWardrobeColors({
      palette,
      routine: wfhCasualRoutine,
      colorAppetite: "rich",
      track: "menswear",
      slotsToFill: twelveTeeSlots,
    })
      .slice(0, 12)
      .map((swatch) => swatch.name);
    const counts = new Map<string, number>();
    for (const color of twelvePicks) {
      expect(["Taupe", "Plum", "Dusty Teal", "Dark Brown"]).not.toContain(
        color,
      );
      counts.set(color, (counts.get(color) ?? 0) + 1);
    }
    // #189: light-cool offers 2 non-accent canonical tee swatches (Light Gray,
    // Charcoal), so 12 tees distribute evenly at 6 copies each.
    expect(Math.max(...counts.values())).toBeLessThanOrEqual(6);
    expect(Math.max(...counts.values())).toBeGreaterThanOrEqual(2);
  });

  it("balances Burgundy tee placement against Burgundy cold layers via RackLedger co-wear contrast", () => {
    const palette = resolvePalette("light-cool", "rich");
    const burgundy = getSwatch("light-cool", "Burgundy");
    const dressTiersByType = new Map<
      GarmentType,
      readonly ("everyday" | "smart-casual")[]
    >([
      ["crewneck-tee", ["everyday", "smart-casual"]],
      ["sweater", ["everyday", "smart-casual"]],
    ]);
    const emptyLedger: RackLedger = {
      ...buildBreakdownLedger(palette),
      dressTiersByType,
    };
    const sweaterLedger: RackLedger = {
      ...buildBreakdownLedger(palette, [
        makePlacedEntry("light-cool", "sweater", "Burgundy", 0, "Cold"),
      ]),
      dressTiersByType,
    };
    const teeSlot: CoachSlotRequest = {
      garmentType: "crewneck-tee",
      season: "Year-Round",
      ordinal: 2,
    };
    const coWearDelta = (ledger: RackLedger): number =>
      explainSwatchScore(ledger, teeSlot, burgundy, {
        allowAccents: true,
        swatchIndex: 0,
        hasColdFocalLayers: true,
      })
        .filter((entry) => entry.rule === "co-wear-contrast")
        .reduce((sum, entry) => sum + entry.delta, 0);

    expect(coWearDelta(sweaterLedger)).toBeLessThan(coWearDelta(emptyLedger));

    const picks = allocateWardrobeColors({
      palette,
      routine: DEFAULT_STARTER_ROUTINE,
      colorAppetite: "rich",
      track: "menswear",
      slotsToFill: Array.from({ length: 4 }, (_, ordinal) => ({
        garmentType: "crewneck-tee" as const,
        season: "Year-Round" as const,
        ordinal,
      })),
      lockedItems: [
        makeLockedItem("light-cool", "sweater", "Burgundy", "Cold", "Owned"),
      ],
    });
    expect(picks.map((swatch) => swatch.name)).not.toContain("Burgundy");
  });

  it("preserves Pass 4A common accents on tees in mostly-warm rich routines without cold focal layers", () => {
    const layerlessWarmRoutine: StarterRoutine = {
      coverage: {
        lounge: "7-10-days",
        everyday: "3-5-days",
        "smart-casual": "never",
        "business-casual": "never",
        formal: "never",
      },
      climate: "mostly-warm",
    };
    const items = buildStarterCapsule(
      "light-cool",
      layerlessWarmRoutine,
      "rich",
      undefined,
      "menswear",
    );
    const coldLayers = items.filter((item) =>
      ["sweater", "cardigan", "flannel", "overshirt"].includes(
        item.garmentType,
      ),
    );
    expect(coldLayers).toEqual([]);
    const teeColors = new Set(
      items
        .filter((item) => item.garmentType === "crewneck-tee")
        .map((item) => item.colorName),
    );
    expect(teeColors.has("Burgundy")).toBe(true);
    expect(teeColors.has("Pine Green")).toBe(true);
    expect(teeColors.has("Powder Pink")).toBe(true);
  });

  it("keeps strict -2000 non-duplication on focal garments even when all canonical swatches are placed", () => {
    const palette = resolvePalette("light-cool", "rich");
    const focalCases: readonly {
      readonly garmentType: GarmentType;
      readonly swatchName: string;
    }[] = [
      { garmentType: "sweater", swatchName: "Charcoal" },
      // #189: Charcoal is canonical on both flannel and chinos in menswear.
      { garmentType: "flannel", swatchName: "Charcoal" },
      { garmentType: "jacket", swatchName: "Taupe" },
      { garmentType: "chinos", swatchName: "Charcoal" },
    ];

    for (const { garmentType, swatchName } of focalCases) {
      const swatch = getSwatch("light-cool", swatchName);
      const ledger = buildBreakdownLedger(palette);
      ledger.typeColorCounts.set(
        garmentType,
        new Map(palette.swatches.map((entry) => [entry.name, 1])),
      );
      const slot: CoachSlotRequest = {
        garmentType,
        season: "Year-Round",
        ordinal: palette.swatches.length,
      };
      const shop = evaluateGarmentColorFit(garmentType, swatch, slot.ordinal);
      expect(shop.tier).toBe("canonical");
      const entry = explainSwatchScore(ledger, slot, swatch, {
        allowAccents: false,
        swatchIndex: 0,
        totalSlotsForType: palette.swatches.length + 2,
      }).find(
        (contribution) => contribution.rule === "shoppability-and-repeat",
      );
      expect(entry?.delta).toBe(shop.score - 2000);
    }
  });

  it("restricts the Cold long-sleeve-tee Pass 4A common-accent exemption to only the final ordinal (#201)", () => {
    const palette = resolvePalette("mid-cool", "rich");
    const plum = getSwatch("mid-cool", "Plum");
    expect(plum.role).toBe("accent");
    expect(
      evaluateGarmentColorFit("long-sleeve-tee", plum, 1, undefined, "menswear")
        .tier,
    ).toBe("common");

    const ledger = buildBreakdownLedger(palette);
    const baseOptions: ScoreSlotOptions = {
      allowAccents: true,
      forceAccentOnly: true,
      hasColdFocalLayers: true,
      swatchIndex: 0,
    };

    expect(
      isSwatchFeasibleForSlot(
        ledger,
        { garmentType: "long-sleeve-tee", season: "Cold", ordinal: 1 },
        plum,
        { ...baseOptions, totalSlotsForType: 3 },
      ),
    ).toBe(false);
    expect(
      isSwatchFeasibleForSlot(
        ledger,
        { garmentType: "long-sleeve-tee", season: "Cold", ordinal: 2 },
        plum,
        { ...baseOptions, totalSlotsForType: 3 },
      ),
    ).toBe(true);
    expect(
      isSwatchFeasibleForSlot(
        ledger,
        { garmentType: "long-sleeve-tee", season: "Cold", ordinal: 1 },
        plum,
        { ...baseOptions, totalSlotsForType: 2 },
      ),
    ).toBe(true);
    expect(
      isSwatchFeasibleForSlot(
        ledger,
        { garmentType: "long-sleeve-tee", season: "Year-Round", ordinal: 2 },
        plum,
        { ...baseOptions, totalSlotsForType: 3 },
      ),
    ).toBe(false);

    const makeSlots = (lstCount: number): CoachSlotRequest[] => [
      ...Array.from({ length: lstCount }, (_, ordinal) => ({
        garmentType: "long-sleeve-tee" as const,
        season: "Cold" as const,
        ordinal,
      })),
      { garmentType: "sweater", season: "Cold", ordinal: 0 },
      { garmentType: "cardigan", season: "Cold", ordinal: 0 },
    ];

    const routine: StarterRoutine = {
      coverage: {
        lounge: "3-5-days",
        everyday: "3-5-days",
        "smart-casual": "1-2-days",
        "business-casual": "never",
        formal: "never",
      },
      climate: "four-season",
    };

    const threeSlotResults = allocateWardrobeColors({
      palette,
      routine,
      colorAppetite: "rich",
      track: "menswear",
      slotsToFill: makeSlots(3),
    }).slice(0, 3);
    expect(threeSlotResults.map((swatch) => swatch.role)).toEqual([
      "top",
      "anchor",
      "accent",
    ]);
    expect(
      threeSlotResults.filter((swatch) => swatch.role !== "accent"),
    ).toHaveLength(2);
    expect(
      threeSlotResults.filter((swatch) => swatch.role === "accent"),
    ).toHaveLength(1);

    const twoSlotResults = allocateWardrobeColors({
      palette,
      routine,
      colorAppetite: "rich",
      track: "menswear",
      slotsToFill: makeSlots(2),
    }).slice(0, 2);
    expect(
      twoSlotResults.filter((swatch) => swatch.role === "accent"),
    ).toHaveLength(1);
    expect(twoSlotResults[1]?.role).toBe("accent");
  });

  it("caps per-accent concentration at Math.ceil(rawBudget / activeAccents.length) in Pass 4A across 3-accent rich four-season routines", () => {
    const wfhRoutine: StarterRoutine = {
      coverage: {
        lounge: "7-10-days",
        everyday: "3-5-days",
        "smart-casual": "1-2-days",
        "business-casual": "never",
        formal: "never",
      },
      climate: "four-season",
    };

    for (const paletteId of ["light-cool", "mid-warm"] as const) {
      const palette = resolvePalette(paletteId, "rich");
      const activeAccents = palette.swatches.filter(
        (swatch) => swatch.role === "accent",
      );
      const items = buildStarterCapsule(
        paletteId,
        wfhRoutine,
        "rich",
        undefined,
        "menswear",
      );
      const nonLoungeClothing = items.filter(
        (item) =>
          item.category !== "Shoes" &&
          item.category !== "Accessories" &&
          item.garmentType !== "joggers" &&
          item.garmentType !== "lounge-shorts" &&
          item.garmentType !== "leggings",
      );
      const rawBudget = Math.max(
        activeAccents.length,
        Math.round(nonLoungeClothing.length * 0.28),
      );
      const expectedCap = Math.ceil(rawBudget / activeAccents.length);

      for (const accent of activeAccents) {
        const count = nonLoungeClothing.filter(
          (item) => item.colorName === accent.name,
        ).length;
        expect(count).toBeLessThanOrEqual(expectedCap);
      }
    }
  });

  it("counts locked owned accents toward their own Pass 4A cap without shrinking the cap for other accents", () => {
    const palette = resolvePalette("light-cool", "rich");
    const slotsToFill: CoachSlotRequest[] = [
      { garmentType: "sweater", season: "Cold", ordinal: 0 },
      { garmentType: "flannel", season: "Cold", ordinal: 0 },
      { garmentType: "cardigan", season: "Cold", ordinal: 0 },
      { garmentType: "overshirt", season: "Cold", ordinal: 0 },
      { garmentType: "short-sleeve-shirt", season: "Warm", ordinal: 0 },
      { garmentType: "polo", season: "Warm", ordinal: 0 },
      { garmentType: "crewneck-tee", season: "Year-Round", ordinal: 0 },
      { garmentType: "crewneck-tee", season: "Year-Round", ordinal: 1 },
      { garmentType: "long-sleeve-tee", season: "Cold", ordinal: 0 },
      { garmentType: "long-sleeve-tee", season: "Cold", ordinal: 1 },
    ];
    // 12 total non-lounge clothing items -> rawBudget = Math.round(12 * 0.28) = 3,
    // maxPerAccent = Math.ceil(3 / 3) = 1. With 1 locked Owned Burgundy item,
    // Burgundy is already at cap (1) while Pine Green and Powder Pink still
    // get cap 1.
    const picks = allocateWardrobeColors({
      palette,
      routine: {
        coverage: {
          lounge: "7-10-days",
          everyday: "3-5-days",
          "smart-casual": "1-2-days",
          "business-casual": "never",
          formal: "never",
        },
        climate: "four-season",
      },
      colorAppetite: "rich",
      track: "menswear",
      slotsToFill,
      lockedItems: [
        makeLockedItem("light-cool", "flannel", "Burgundy", "Cold", "Owned"),
        makeLockedItem(
          "light-cool",
          "jeans",
          "Slate Blue",
          "Year-Round",
          "Owned",
        ),
      ],
    });
    const pickedNames = picks.map((swatch) => swatch.name);
    expect(pickedNames.filter((name) => name === "Burgundy")).toHaveLength(0);
    expect(pickedNames).toContain("Pine Green");
    expect(pickedNames).toContain("Powder Pink");
  });
});

describe("retail availability vs styling overlay seam (#188)", () => {
  const lightCool = PALETTES_BY_ID["light-cool"];
  const lightWarm = PALETTES_BY_ID["light-warm"];
  const midCool = PALETTES_BY_ID["mid-cool"];
  const softWhite = getSwatch("light-cool", "Soft White");
  const tan = getSwatch("light-warm", "Tan");
  const sand = getSwatch("light-warm", "Sand");
  const darkBrown = getSwatch("light-cool", "Dark Brown");
  const charcoal = getSwatch("light-cool", "Charcoal");
  const taupe = getSwatch("light-cool", "Taupe");
  const coral = getResolvedSwatch(
    "light-warm",
    "rich",
    { vibrancy: "rich", harmony: "balanced" },
    "Coral",
  );
  const plum = getResolvedSwatch(
    "light-cool",
    "rich",
    { vibrancy: "muted", harmony: "balanced" },
    "Plum",
    "gender-neutral",
  );
  const oliveAnchor = getSwatch("mid-cool", "Olive");
  const oliveAccent: ColorSwatch = { ...oliveAnchor, role: "accent" };

  it("keeps jeans + Soft White niche at every menswear ordinal via styling overlay while retail stays common (#222)", () => {
    expect(evaluateRetailAvailability("jeans", "Soft White")).toBe("common");
    expect(evaluateGarmentStyling("jeans", softWhite, 0)).toEqual({
      tier: "niche",
      score: -0.8,
      subTier: 4,
    });
    expect(evaluateGarmentStyling("jeans", softWhite, 2)).toEqual({
      tier: "niche",
      score: -0.8,
      subTier: 4,
    });
    expect(evaluateGarmentColorFit("jeans", softWhite, 0)).toEqual({
      tier: "niche",
      retailTier: "common",
      score: -0.8,
      subTier: 4,
    });
    expect(evaluateGarmentColorFit("jeans", softWhite, 2)).toEqual({
      tier: "niche",
      retailTier: "common",
      score: -0.8,
      subTier: 4,
    });
  });

  it("keeps menswear jeans ord-2 promotion on light-neutral washes only (#222)", () => {
    const stone = getSwatch("mid-cool", "Stone");
    const cream = getSwatch("mid-warm", "Cream");
    // Light-neutral washes keep the pair-3 promotion.
    expect(
      evaluateGarmentColorFit("jeans", stone, 2, undefined, "menswear"),
    ).toEqual({
      tier: "common",
      retailTier: "common",
      score: 1.3,
      subTier: 3,
    });
    expect(
      evaluateGarmentColorFit("jeans", stone, 0, undefined, "menswear"),
    ).toMatchObject({
      tier: "niche",
      score: -0.8,
    });
    // Warm soft-whites stay swept into the all-ordinal demotion.
    expect(
      evaluateGarmentColorFit("jeans", cream, 2, undefined, "menswear"),
    ).toEqual({
      tier: "niche",
      retailTier: "common",
      score: -0.8,
      subTier: 4,
    });
    // Womenswear / gender-neutral keep their minOrdinal: 1 promotion.
    for (const track of ["womenswear", "gender-neutral"] as const) {
      expect(
        evaluateGarmentColorFit("jeans", softWhite, 2, undefined, track),
      ).toEqual({
        tier: "common",
        retailTier: "common",
        score: 1.3,
        subTier: 4,
      });
    }
  });

  it("forbids oxfords + Tan at ordinal 0 via styling while admitting retail common at ordinal 1", () => {
    expect(evaluateRetailAvailability("oxfords", "Tan")).toBe("common");
    expect(evaluateGarmentStyling("oxfords", tan, 0)).toEqual({
      tier: "forbidden",
      subTier: 0,
    });
    expect(evaluateGarmentStyling("oxfords", tan, 1)).toEqual({
      tier: "common",
      score: 1.2,
      subTier: 0,
    });
    expect(evaluateGarmentColorFit("oxfords", tan, 0)).toEqual({
      tier: "forbidden",
      retailTier: "common",
      score: Number.NEGATIVE_INFINITY,
      subTier: 0,
    });
    expect(evaluateGarmentColorFit("oxfords", tan, 1)).toEqual({
      tier: "common",
      retailTier: "common",
      score: 1.2,
      subTier: 0,
    });
  });

  it("separates retail common loafers + Sand (casual earth suede forbidden at ord 0) from calfskin Dark Brown (#189)", () => {
    expect(evaluateRetailAvailability("loafers", "Sand")).toBe("common");
    expect(evaluateGarmentStyling("loafers", sand, 0)).toEqual({
      tier: "forbidden",
      subTier: 0,
    });
    expect(evaluateGarmentColorFit("loafers", sand, 0)).toEqual({
      tier: "forbidden",
      retailTier: "common",
      score: Number.NEGATIVE_INFINITY,
      subTier: 0,
    });

    expect(evaluateRetailAvailability("loafers", "Dark Brown")).toBe(
      "canonical",
    );
    expect(evaluateGarmentStyling("loafers", darkBrown, 0)).toEqual({
      score: 4.2,
      subTier: 0,
    });
    expect(evaluateGarmentColorFit("loafers", darkBrown, 0)).toEqual({
      tier: "canonical",
      retailTier: "canonical",
      score: 4.2,
      subTier: 0,
    });
  });

  it("blocks watch + Charcoal at ordinal 0 in styling while scoring common 1.2 at ordinal 1 (#189)", () => {
    expect(evaluateRetailAvailability("watch", "Charcoal")).toBe("common");
    expect(evaluateGarmentStyling("watch", charcoal, 0)).toEqual({
      tier: "forbidden",
      subTier: 0,
    });
    expect(evaluateGarmentStyling("watch", charcoal, 1)).toEqual({
      score: 1.2,
      subTier: 0,
    });
    expect(evaluateGarmentColorFit("watch", charcoal, 0)).toEqual({
      tier: "forbidden",
      retailTier: "common",
      score: Number.NEGATIVE_INFINITY,
      subTier: 0,
    });
    expect(evaluateGarmentColorFit("watch", charcoal, 1)).toEqual({
      tier: "common",
      retailTier: "common",
      score: 1.2,
      subTier: 0,
    });
  });

  it("demotes suit + Taupe to niche (-0.5) at ordinal 0 and leaves retail common (1.2) at ordinal 1", () => {
    expect(evaluateRetailAvailability("suit", "Taupe")).toBe("common");
    expect(evaluateGarmentStyling("suit", taupe, 0)).toEqual({
      tier: "niche",
      score: -0.5,
      subTier: 4,
    });
    expect(evaluateGarmentStyling("suit", taupe, 1)).toEqual({
      subTier: 4,
    });
    expect(evaluateGarmentColorFit("suit", taupe, 0)).toEqual({
      tier: "niche",
      retailTier: "common",
      score: -0.5,
      subTier: 4,
    });
    expect(evaluateGarmentColorFit("suit", taupe, 1)).toEqual({
      tier: "common",
      retailTier: "common",
      score: 1.2,
      subTier: 4,
    });
  });

  it("composes womenswear flannel Coral (casualEarth veto at ord 0, common at ord 1) and short-sleeve-shirt Plum niche (#189)", () => {
    // #189: Coral on menswear flannel is unavailable, while on womenswear
    // flannel it is retail common with casualEarth styling veto at ord 0.
    expect(getAccentHueFitTier("flannel", "Coral", "menswear")).toBe("niche");
    expect(evaluateRetailAvailability("flannel", "Coral", "menswear")).toBe(
      "unavailable",
    );
    expect(evaluateRetailAvailability("flannel", "Coral", "womenswear")).toBe(
      "common",
    );
    expect(
      evaluateGarmentStyling("flannel", coral, 0, undefined, "womenswear"),
    ).toEqual({
      tier: "forbidden",
      subTier: 2,
    });
    expect(
      evaluateGarmentStyling("flannel", coral, 1, undefined, "womenswear"),
    ).toEqual({
      subTier: 2,
    });
    expect(
      evaluateGarmentColorFit("flannel", coral, 0, undefined, "womenswear"),
    ).toEqual({
      tier: "forbidden",
      retailTier: "common",
      score: Number.NEGATIVE_INFINITY,
      subTier: 2,
    });
    expect(
      evaluateGarmentColorFit("flannel", coral, 1, undefined, "womenswear"),
    ).toEqual({
      tier: "common",
      retailTier: "common",
      score: 1.2,
      subTier: 2,
    });

    expect(getAccentHueFitTier("short-sleeve-shirt", "Plum")).toBe("niche");
    expect(evaluateRetailAvailability("short-sleeve-shirt", "Plum")).toBe(
      "niche",
    );
    expect(evaluateGarmentStyling("short-sleeve-shirt", plum, 0)).toEqual({
      subTier: 2,
    });
    expect(evaluateGarmentColorFit("short-sleeve-shirt", plum, 0)).toEqual({
      tier: "niche",
      retailTier: "niche",
      score: -1.0,
      subTier: 2,
    });
  });

  it("keeps chinos + Olive retail canonical regardless of swatch role while forbidding role accent in styling", () => {
    expect(evaluateRetailAvailability("chinos", "Olive")).toBe("canonical");
    expect(evaluateGarmentStyling("chinos", oliveAccent, 0)).toEqual({
      tier: "forbidden",
      subTier: 0,
    });
    expect(evaluateGarmentStyling("chinos", oliveAnchor, 0)).toEqual({
      score: 2.4,
      subTier: 0,
    });
    expect(evaluateGarmentColorFit("chinos", oliveAccent, 0)).toEqual({
      tier: "forbidden",
      retailTier: "canonical",
      score: Number.NEGATIVE_INFINITY,
      subTier: 0,
    });
    expect(evaluateGarmentColorFit("chinos", oliveAnchor, 0)).toEqual({
      tier: "canonical",
      retailTier: "canonical",
      score: 2.4,
      subTier: 0,
    });
  });

  it("forbids Soft White on womenswear chinos and blazer in styling while retail availability stays common (#189)", () => {
    // #189: Soft White chinos are unavailable on menswear and common on
    // womenswear/gender-neutral while styling still forbids ord 0.
    expect(evaluateRetailAvailability("chinos", "Soft White", "menswear")).toBe(
      "unavailable",
    );
    expect(
      evaluateRetailAvailability("chinos", "Soft White", "womenswear"),
    ).toBe("common");
    expect(
      evaluateGarmentStyling("chinos", softWhite, 0, undefined, "womenswear"),
    ).toEqual({
      tier: "forbidden",
      subTier: 0,
    });
    expect(
      evaluateGarmentColorFit("chinos", softWhite, 0, undefined, "womenswear"),
    ).toEqual({
      tier: "forbidden",
      retailTier: "common",
      score: Number.NEGATIVE_INFINITY,
      subTier: 0,
    });

    expect(
      evaluateRetailAvailability("blazer", "Soft White", "womenswear"),
    ).toBe("common");
    expect(
      evaluateGarmentStyling("blazer", softWhite, 0, undefined, "womenswear"),
    ).toEqual({
      tier: "forbidden",
      subTier: 0,
    });
    expect(
      evaluateGarmentColorFit("blazer", softWhite, 0, undefined, "womenswear"),
    ).toEqual({
      tier: "forbidden",
      retailTier: "common",
      score: Number.NEGATIVE_INFINITY,
      subTier: 0,
    });
  });

  it("forbids overshirt + Soft White at ordinal 0 (outside orderedLeads) and demotes it to niche (-0.8) at ordinal 1 (#189)", () => {
    expect(evaluateRetailAvailability("overshirt", "Soft White")).toBe(
      "common",
    );
    expect(evaluateGarmentStyling("overshirt", softWhite, 0)).toEqual({
      tier: "forbidden",
      subTier: 0,
    });
    expect(evaluateGarmentStyling("overshirt", softWhite, 1)).toEqual({
      tier: "niche",
      score: -0.8,
      subTier: 0,
    });
    expect(evaluateGarmentColorFit("overshirt", softWhite, 0)).toEqual({
      tier: "forbidden",
      retailTier: "common",
      score: Number.NEGATIVE_INFINITY,
      subTier: 0,
    });
    expect(evaluateGarmentColorFit("overshirt", softWhite, 1)).toEqual({
      tier: "niche",
      retailTier: "common",
      score: -0.8,
      subTier: 0,
    });
  });

  it("threads optional palette into evaluateGarmentStyling and matches retailTier across all seam cases", () => {
    const dustyTeal = getSwatch("light-cool", "Dusty Teal");
    expect(evaluateGarmentStyling("polo", dustyTeal, 0).subTier).toBe(3);
    expect(
      evaluateGarmentStyling("polo", dustyTeal, 0, lightCool).subTier,
    ).toBe(2);
    expect(
      evaluateGarmentColorFit("polo", dustyTeal, 0, lightCool).subTier,
    ).toBe(2);

    const cases: readonly (readonly [
      GarmentType,
      ColorSwatch,
      number,
      ColorPalette?,
    ])[] = [
      ["jeans", softWhite, 0, lightCool],
      ["jeans", softWhite, 2, lightCool],
      ["oxfords", tan, 0, lightWarm],
      ["oxfords", tan, 1, lightWarm],
      ["loafers", sand, 0, lightWarm],
      ["loafers", darkBrown, 0, lightCool],
      ["watch", charcoal, 0, lightCool],
      ["watch", charcoal, 1, lightCool],
      ["suit", taupe, 0, lightCool],
      ["suit", taupe, 1, lightCool],
      ["flannel", coral, 0],
      ["flannel", coral, 1],
      ["flannel", plum, 0],
      ["chinos", oliveAccent, 0, midCool],
      ["chinos", oliveAnchor, 0, midCool],
      ["chinos", softWhite, 0, lightCool],
      ["blazer", softWhite, 0, lightCool],
      ["overshirt", softWhite, 0, lightCool],
      ["overshirt", softWhite, 1, lightCool],
      ["polo", dustyTeal, 0, lightCool],
    ];

    for (const [garmentType, swatch, ordinal, palette] of cases) {
      const track: WardrobeTrack =
        garmentType === "flannel" || garmentType === "chinos"
          ? "womenswear"
          : "menswear";
      const composed = evaluateGarmentColorFit(
        garmentType,
        swatch,
        ordinal,
        palette,
        track,
      );
      const styling = evaluateGarmentStyling(
        garmentType,
        swatch,
        ordinal,
        palette,
        track,
      );
      expect(composed.retailTier).toBe(
        evaluateRetailAvailability(garmentType, swatch.name, track),
      );
      expect(composed.subTier).toBe(styling.subTier);
    }
  });
});

describe("track-separated shoppability matrix and permissive union (#189)", () => {
  const RETAIL_TIER_RANK: Readonly<Record<RetailAvailabilityTier, number>> = {
    unavailable: 0,
    niche: 1,
    common: 2,
    canonical: 3,
  };

  function maxRetailTier(
    a: RetailAvailabilityTier,
    b: RetailAvailabilityTier,
  ): RetailAvailabilityTier {
    return RETAIL_TIER_RANK[a] >= RETAIL_TIER_RANK[b] ? a : b;
  }

  const RETAIL_SPLIT_CASES: readonly {
    readonly garmentType: GarmentType;
    readonly divergences: readonly {
      readonly swatch: string;
      readonly menswear: RetailAvailabilityTier;
      readonly womenswear: RetailAvailabilityTier;
    }[];
  }[] = [
    {
      garmentType: "chinos",
      divergences: [
        { swatch: "Soft White", menswear: "unavailable", womenswear: "common" },
        { swatch: "White", menswear: "unavailable", womenswear: "common" },
        { swatch: "Sage", menswear: "niche", womenswear: "common" },
      ],
    },
    {
      garmentType: "shorts",
      divergences: [
        { swatch: "Soft White", menswear: "unavailable", womenswear: "common" },
        { swatch: "White", menswear: "unavailable", womenswear: "common" },
        { swatch: "Sage", menswear: "niche", womenswear: "common" },
      ],
    },
    {
      garmentType: "trousers",
      divergences: [
        { swatch: "Soft White", menswear: "unavailable", womenswear: "common" },
        { swatch: "Off-White", menswear: "unavailable", womenswear: "common" },
        { swatch: "Camel", menswear: "niche", womenswear: "common" },
      ],
    },
    {
      garmentType: "lounge-shorts",
      divergences: [
        { swatch: "Soft White", menswear: "unavailable", womenswear: "common" },
        { swatch: "Sage", menswear: "niche", womenswear: "common" },
      ],
    },
    {
      garmentType: "joggers",
      divergences: [
        { swatch: "Soft White", menswear: "unavailable", womenswear: "common" },
        { swatch: "Sage", menswear: "niche", womenswear: "common" },
      ],
    },
    {
      garmentType: "sandals",
      divergences: [
        { swatch: "Soft White", menswear: "unavailable", womenswear: "common" },
        { swatch: "White", menswear: "unavailable", womenswear: "common" },
      ],
    },
    {
      garmentType: "tank-top",
      divergences: [
        { swatch: "Olive", menswear: "common", womenswear: "canonical" },
        { swatch: "Soft White", menswear: "niche", womenswear: "common" },
        { swatch: "Camel", menswear: "niche", womenswear: "common" },
      ],
    },
    {
      garmentType: "button-down",
      divergences: [
        { swatch: "Soft White", menswear: "niche", womenswear: "common" },
        { swatch: "Dark Indigo", menswear: "niche", womenswear: "common" },
      ],
    },
    {
      garmentType: "flannel",
      divergences: [
        {
          swatch: "Powder Pink",
          menswear: "unavailable",
          womenswear: "common",
        },
        { swatch: "Coral", menswear: "unavailable", womenswear: "common" },
      ],
    },
    {
      garmentType: "turtleneck",
      divergences: [
        { swatch: "Burgundy", menswear: "common", womenswear: "canonical" },
        {
          swatch: "Powder Pink",
          menswear: "unavailable",
          womenswear: "common",
        },
        {
          swatch: "Soft Lavender",
          menswear: "unavailable",
          womenswear: "common",
        },
      ],
    },
    {
      garmentType: "sweater",
      divergences: [
        { swatch: "Dusty Teal", menswear: "niche", womenswear: "common" },
        { swatch: "Plum", menswear: "unavailable", womenswear: "common" },
        {
          swatch: "Powder Pink",
          menswear: "unavailable",
          womenswear: "common",
        },
        { swatch: "Cool Mint", menswear: "unavailable", womenswear: "common" },
        {
          swatch: "Hyper Magenta",
          menswear: "unavailable",
          womenswear: "common",
        },
      ],
    },
    {
      garmentType: "cardigan",
      divergences: [
        { swatch: "Dusty Teal", menswear: "niche", womenswear: "common" },
        { swatch: "Sage", menswear: "niche", womenswear: "common" },
        { swatch: "Pine Green", menswear: "niche", womenswear: "common" },
        { swatch: "Plum", menswear: "unavailable", womenswear: "common" },
        { swatch: "Cool Mint", menswear: "unavailable", womenswear: "common" },
        {
          swatch: "Hyper Magenta",
          menswear: "unavailable",
          womenswear: "common",
        },
      ],
    },
    {
      garmentType: "blazer",
      divergences: [
        {
          swatch: "Soft Lavender",
          menswear: "unavailable",
          womenswear: "common",
        },
        {
          swatch: "Dusty Teal",
          menswear: "unavailable",
          womenswear: "common",
        },
        { swatch: "Soft White", menswear: "niche", womenswear: "common" },
      ],
    },
    {
      garmentType: "suit",
      divergences: [
        { swatch: "Burgundy", menswear: "niche", womenswear: "common" },
        { swatch: "Forest Green", menswear: "niche", womenswear: "common" },
        {
          swatch: "Powder Pink",
          menswear: "unavailable",
          womenswear: "common",
        },
      ],
    },
    {
      garmentType: "coat",
      divergences: [
        { swatch: "Slate Blue", menswear: "niche", womenswear: "common" },
        { swatch: "Burgundy", menswear: "niche", womenswear: "common" },
        {
          swatch: "Dusty Teal",
          menswear: "unavailable",
          womenswear: "common",
        },
      ],
    },
    {
      garmentType: "trench-coat",
      divergences: [
        { swatch: "Camel", menswear: "common", womenswear: "canonical" },
        { swatch: "Soft White", menswear: "niche", womenswear: "common" },
        {
          swatch: "Dusty Blue",
          menswear: "unavailable",
          womenswear: "common",
        },
      ],
    },
    {
      garmentType: "dress-socks",
      divergences: [
        { swatch: "White", menswear: "niche", womenswear: "canonical" },
        { swatch: "Ivory", menswear: "niche", womenswear: "canonical" },
        { swatch: "Soft White", menswear: "niche", womenswear: "common" },
        { swatch: "Burgundy", menswear: "common", womenswear: "niche" },
      ],
    },
    {
      garmentType: "casual-dress-socks",
      divergences: [
        { swatch: "Navy", menswear: "canonical", womenswear: "common" },
        { swatch: "Burgundy", menswear: "canonical", womenswear: "common" },
        {
          swatch: "Soft White",
          menswear: "niche",
          womenswear: "canonical",
        },
        { swatch: "Oatmeal", menswear: "common", womenswear: "canonical" },
      ],
    },
  ];

  it("diverges menswear vs womenswear across all 18 retail-split garments and resolves gender-neutral to maxRetailTier across SWATCH_CATALOG_LIST", () => {
    expect(RETAIL_SPLIT_CASES).toHaveLength(18);

    for (const { garmentType, divergences } of RETAIL_SPLIT_CASES) {
      expect(resolveShoppabilityProfile(garmentType, "menswear").kind).toBe(
        "single",
      );
      expect(resolveShoppabilityProfile(garmentType, "womenswear").kind).toBe(
        "single",
      );
      expect(
        resolveShoppabilityProfile(garmentType, "gender-neutral").kind,
      ).toBe(garmentType === "button-down" ? "single" : "union");

      for (const { swatch, menswear, womenswear } of divergences) {
        expect(
          evaluateRetailAvailability(garmentType, swatch, "menswear"),
        ).toBe(menswear);
        expect(
          evaluateRetailAvailability(garmentType, swatch, "womenswear"),
        ).toBe(womenswear);
        expect(
          evaluateRetailAvailability(garmentType, swatch, "gender-neutral"),
        ).toBe(maxRetailTier(menswear, womenswear));
      }

      for (const catalogSwatch of SWATCH_CATALOG_LIST) {
        const mTier = evaluateRetailAvailability(
          garmentType,
          catalogSwatch.name,
          "menswear",
        );
        const wTier = evaluateRetailAvailability(
          garmentType,
          catalogSwatch.name,
          "womenswear",
        );
        const gTier = evaluateRetailAvailability(
          garmentType,
          catalogSwatch.name,
          "gender-neutral",
        );
        expect(gTier).toBe(maxRetailTier(mTier, wTier));
      }
    }

    expect(getAccentHueFitTier("flannel", "Powder Pink", "menswear")).toBe(
      "niche",
    );
    expect(getAccentHueFitTier("flannel", "Powder Pink", "womenswear")).toBe(
      "common",
    );
    expect(
      getAccentHueFitTier("flannel", "Powder Pink", "gender-neutral"),
    ).toBe("common");
  });

  it("never seeds Dusty Teal cardigan or sweater in light-cool menswear capsules", () => {
    for (const appetite of ["balanced", "rich"] as const) {
      const items = buildStarterCapsule(
        "light-cool",
        DEFAULT_STARTER_ROUTINE,
        appetite,
        undefined,
        "menswear",
      );
      const knitwear = items.filter(
        (item) =>
          item.garmentType === "cardigan" || item.garmentType === "sweater",
      );
      expect(
        knitwear.some((item) => item.garmentType === "sweater"),
        `light-cool/${appetite}/menswear sweater`,
      ).toBe(true);
      expect(
        knitwear.some((item) => item.garmentType === "cardigan"),
        `light-cool/${appetite}/menswear cardigan`,
      ).toBe(true);
      expect(
        knitwear.some((item) => item.colorName === "Dusty Teal"),
        `light-cool/${appetite}/menswear`,
      ).toBe(false);
    }
  });

  it("keeps button-down track-split gamut reduction and contrast caution scoped strictly to menswear (#201)", () => {
    const midCool = PALETTES_BY_ID["mid-cool"];
    const softWhite = getSwatch("light-cool", "Soft White");

    expect(
      evaluateRetailAvailability("button-down", "Soft White", "menswear"),
    ).toBe("niche");
    expect(
      evaluateRetailAvailability("button-down", "Dark Indigo", "menswear"),
    ).toBe("niche");
    expect(
      getGarmentGamutReductionConfig("button-down", "menswear")
        .allowContrastCaution,
    ).toBe(true);
    const menswearReduction = reduceToGarmentGamut(
      softWhite,
      "button-down",
      "menswear",
      midCool,
    );
    expect(menswearReduction?.reducedFrom).toBe("soft-white");
    expect(menswearReduction?.swatch.name).toBe("White");

    for (const track of ["womenswear", "gender-neutral"] as const) {
      expect(
        evaluateRetailAvailability("button-down", "Soft White", track),
      ).toBe("common");
      expect(
        getGarmentGamutReductionConfig("button-down", track)
          .allowContrastCaution,
      ).toBeUndefined();
      const nonMenswearReduction = reduceToGarmentGamut(
        softWhite,
        "button-down",
        track,
        midCool,
      );
      expect(nonMenswearReduction?.reducedFrom).toBeUndefined();
      expect(nonMenswearReduction?.swatch.name).toBe("Soft White");
    }
  });

  it("keeps jeans (17th split) retail common across tracks while diverging styling on Slate Blue ord 0 and Soft White ord 1", () => {
    const slateBlue = getSwatch("light-cool", "Slate Blue");
    const softWhite = getSwatch("light-cool", "Soft White");

    expect(resolveShoppabilityProfile("jeans", "gender-neutral").kind).toBe(
      "single",
    );
    for (const catalogSwatch of SWATCH_CATALOG_LIST) {
      const mTier = evaluateRetailAvailability(
        "jeans",
        catalogSwatch.name,
        "menswear",
      );
      expect(
        evaluateRetailAvailability("jeans", catalogSwatch.name, "womenswear"),
      ).toBe(mTier);
      expect(
        evaluateRetailAvailability(
          "jeans",
          catalogSwatch.name,
          "gender-neutral",
        ),
      ).toBe(mTier);
    }

    for (const track of WARDROBE_TRACKS) {
      expect(evaluateRetailAvailability("jeans", "Slate Blue", track)).toBe(
        "common",
      );
      expect(evaluateRetailAvailability("jeans", "Soft White", track)).toBe(
        "common",
      );
    }

    expect(
      evaluateGarmentStyling("jeans", slateBlue, 0, undefined, "menswear").tier,
    ).toBe("niche");
    expect(
      evaluateGarmentColorFit("jeans", slateBlue, 0, undefined, "menswear")
        .tier,
    ).toBe("niche");
    for (const track of ["womenswear", "gender-neutral"] as const) {
      expect(
        evaluateGarmentStyling("jeans", slateBlue, 0, undefined, track).tier,
      ).toBe("common");
      expect(
        evaluateGarmentColorFit("jeans", slateBlue, 0, undefined, track).tier,
      ).toBe("common");
    }

    expect(
      evaluateGarmentStyling("jeans", softWhite, 1, undefined, "menswear"),
    ).toMatchObject({ tier: "niche", score: -0.8 });
    expect(
      evaluateGarmentColorFit("jeans", softWhite, 1, undefined, "menswear"),
    ).toMatchObject({ tier: "niche", retailTier: "common", score: -0.8 });
    for (const track of ["womenswear", "gender-neutral"] as const) {
      expect(
        evaluateGarmentStyling("jeans", softWhite, 1, undefined, track).tier,
      ).toBeUndefined();
      expect(
        evaluateGarmentColorFit("jeans", softWhite, 1, undefined, track),
      ).toMatchObject({ tier: "common", retailTier: "common", score: 1.3 });
    }
  });

  it("splits optic-whites vs soft-whites across formal shirting and base tees", () => {
    const opticWhites = ["White", "Crisp White"] as const;
    const softWhites = ["Soft White", "Off-White", "Ivory", "Cream"] as const;

    for (const type of ["dress-shirt", "button-down", "polo"] as const) {
      for (const swatch of opticWhites) {
        expect(evaluateRetailAvailability(type, swatch, "menswear")).toBe(
          "canonical",
        );
      }
      for (const swatch of softWhites) {
        expect(evaluateRetailAvailability(type, swatch, "menswear")).toBe(
          "niche",
        );
      }
    }
    for (const track of ["womenswear", "gender-neutral"] as const) {
      for (const swatch of opticWhites) {
        expect(evaluateRetailAvailability("button-down", swatch, track)).toBe(
          "canonical",
        );
      }
      for (const swatch of softWhites) {
        expect(evaluateRetailAvailability("button-down", swatch, track)).toBe(
          "common",
        );
      }
    }

    for (const type of ["crewneck-tee", "long-sleeve-tee"] as const) {
      for (const swatch of opticWhites) {
        expect(evaluateRetailAvailability(type, swatch)).toBe("canonical");
      }
    }
    // Menswear crewneck-tee splits off the shared base-tee profile: Soft
    // White is niche (scarce at menswear retail) and reduces to White, while
    // Off-White, Ivory, and Cream keep the shared common tier and long-sleeve-tee
    // stays fully shared.
    expect(
      evaluateRetailAvailability("crewneck-tee", "Soft White", "menswear"),
    ).toBe("niche");
    expect(
      evaluateRetailAvailability("crewneck-tee", "Off-White", "menswear"),
    ).toBe("common");
    expect(
      evaluateRetailAvailability("crewneck-tee", "Ivory", "menswear"),
    ).toBe("common");
    expect(
      evaluateRetailAvailability("crewneck-tee", "Cream", "menswear"),
    ).toBe("common");
    for (const type of ["crewneck-tee", "long-sleeve-tee"] as const) {
      for (const track of ["womenswear", "gender-neutral"] as const) {
        for (const swatch of softWhites) {
          expect(evaluateRetailAvailability(type, swatch, track)).toBe(
            "common",
          );
        }
      }
    }
    for (const swatch of softWhites) {
      expect(
        evaluateRetailAvailability("long-sleeve-tee", swatch, "menswear"),
      ).toBe("common");
    }
  });

  it("caps blazer Dark Indigo and Slate Blue via #188 retail-demotion score cap so canonical Navy stays strictly ahead", () => {
    const navy = getSwatch("mid-cool", "Navy");
    const darkIndigo = getSwatch("mid-warm", "Dark Indigo");
    const slateBlue = getSwatch("light-cool", "Slate Blue");

    for (const track of WARDROBE_TRACKS) {
      expect(evaluateRetailAvailability("blazer", "Navy", track)).toBe(
        "canonical",
      );
      expect(evaluateRetailAvailability("blazer", "Dark Indigo", track)).toBe(
        "common",
      );
      expect(evaluateRetailAvailability("blazer", "Slate Blue", track)).toBe(
        track === "menswear" ? "niche" : "common",
      );

      expect(
        evaluateGarmentStyling("blazer", darkIndigo, 0, undefined, track).score,
      ).toBe(3.4);
      expect(
        evaluateGarmentStyling("blazer", slateBlue, 0, undefined, track).score,
      ).toBe(3.4);

      const navyFit = evaluateGarmentColorFit(
        "blazer",
        navy,
        0,
        undefined,
        track,
      );
      const darkIndigoFit = evaluateGarmentColorFit(
        "blazer",
        darkIndigo,
        0,
        undefined,
        track,
      );
      const slateBlueFit = evaluateGarmentColorFit(
        "blazer",
        slateBlue,
        0,
        undefined,
        track,
      );

      expect(navyFit).toMatchObject({
        tier: "canonical",
        retailTier: "canonical",
        score: 3.4,
      });
      expect(darkIndigoFit).toMatchObject({
        tier: "common",
        retailTier: "common",
        score: 1.3,
      });
      expect(slateBlueFit).toMatchObject(
        track === "menswear"
          ? { tier: "niche", retailTier: "niche", score: -0.6 }
          : { tier: "common", retailTier: "common", score: 1.3 },
      );
      expect(navyFit.score).toBeGreaterThan(darkIndigoFit.score);
      expect(navyFit.score).toBeGreaterThan(slateBlueFit.score);
    }
  });

  it("preserves styling guards where retail availability was loosened (#189)", () => {
    // dress-shirt: Black/Navy/Charcoal/Soft Lavender/Powder Pink are retail
    // common yet styling forbids them at ordinal 0.
    const dressShirtCases: readonly ColorSwatch[] = [
      getSwatch("crisp-cool", "Black"),
      getSwatch("mid-cool", "Navy"),
      getSwatch("light-cool", "Charcoal"),
      getResolvedSwatch(
        "light-cool",
        "balanced",
        { vibrancy: "pastel", harmony: "balanced" },
        "Soft Lavender",
      ),
      getResolvedSwatch(
        "light-cool",
        "rich",
        { vibrancy: "pastel", harmony: "balanced" },
        "Powder Pink",
      ),
    ];
    for (const swatch of dressShirtCases) {
      expect(evaluateRetailAvailability("dress-shirt", swatch.name)).toBe(
        "common",
      );
      expect(evaluateGarmentStyling("dress-shirt", swatch, 0).tier).toBe(
        "forbidden",
      );
      expect(evaluateGarmentColorFit("dress-shirt", swatch, 0)).toMatchObject({
        tier: "forbidden",
        retailTier: "common",
      });
      expect(evaluateGarmentColorFit("dress-shirt", swatch, 1)).toMatchObject({
        tier: "common",
        retailTier: "common",
      });
    }

    // tie and pocket-square: zero unavailable across the entire catalog, yet
    // TIE_AND_POCKET_SQUARE_GUARDS remain enforced at ordinals 0-1.
    const statementSwatch = getResolvedSwatch(
      "mid-cool",
      "balanced",
      { vibrancy: "vivid", harmony: "balanced" },
      "Electric Blue",
    );
    const pastelSwatch = getResolvedSwatch(
      "light-cool",
      "balanced",
      { vibrancy: "pastel", harmony: "balanced" },
      "Soft Lavender",
    );
    const casualEarthSwatch = getSwatch("light-warm", "Sand");
    for (const type of ["tie", "pocket-square"] as const) {
      for (const catalogSwatch of SWATCH_CATALOG_LIST) {
        expect(evaluateRetailAvailability(type, catalogSwatch.name)).not.toBe(
          "unavailable",
        );
      }
      expect(evaluateGarmentColorFit(type, statementSwatch, 0).tier).toBe(
        "forbidden",
      );
      expect(evaluateGarmentColorFit(type, statementSwatch, 2).tier).toBe(
        "forbidden",
      );
      for (const guardedSwatch of [pastelSwatch, casualEarthSwatch]) {
        expect(evaluateGarmentColorFit(type, guardedSwatch, 0).tier).toBe(
          "forbidden",
        );
        expect(evaluateGarmentColorFit(type, guardedSwatch, 1).tier).toBe(
          "forbidden",
        );
        expect(evaluateGarmentColorFit(type, guardedSwatch, 2).tier).toBe(
          "niche",
        );
      }
    }

    // sunglasses: all non-canonical swatches are retail common (zero
    // unavailable/niche), yet non-frame swatches and Tan stay styling-forbidden
    // at ordinal 0.
    for (const catalogSwatch of SWATCH_CATALOG_LIST) {
      expect(
        evaluateRetailAvailability("sunglasses", catalogSwatch.name),
      ).not.toBe("unavailable");
      expect(
        evaluateRetailAvailability("sunglasses", catalogSwatch.name),
      ).not.toBe("niche");
    }
    const tan = getSwatch("light-warm", "Tan");
    const navy = getSwatch("mid-cool", "Navy");
    expect(evaluateRetailAvailability("sunglasses", "Tan")).toBe("common");
    expect(evaluateRetailAvailability("sunglasses", "Navy")).toBe("common");
    expect(evaluateGarmentColorFit("sunglasses", tan, 0).tier).toBe(
      "forbidden",
    );
    expect(evaluateGarmentColorFit("sunglasses", navy, 0).tier).toBe(
      "forbidden",
    );
    expect(evaluateGarmentColorFit("sunglasses", tan, 1)).toMatchObject({
      tier: "common",
      retailTier: "common",
      score: 1.0,
    });

    // boot-socks: canonical/niche/common, zero unavailable.
    const bootCanonical = [
      "Black",
      "Charcoal",
      "Light Gray",
      "Warm Gray",
      "Oatmeal",
      "Dark Brown",
      "Olive",
    ] as const;
    for (const name of bootCanonical) {
      expect(evaluateRetailAvailability("boot-socks", name)).toBe("canonical");
    }
    for (const name of ["Slate Blue", "Sage"] as const) {
      expect(evaluateRetailAvailability("boot-socks", name)).toBe("niche");
    }
    for (const catalogSwatch of SWATCH_CATALOG_LIST) {
      expect(
        evaluateRetailAvailability("boot-socks", catalogSwatch.name),
      ).not.toBe("unavailable");
    }

    // crew-socks and no-show-socks: unrestricted (only canonical or common).
    for (const type of ["crew-socks", "no-show-socks"] as const) {
      for (const catalogSwatch of SWATCH_CATALOG_LIST) {
        const tier = evaluateRetailAvailability(type, catalogSwatch.name);
        expect(["canonical", "common"]).toContain(tier);
      }
      expect(
        evaluateGarmentColorFit(type, getSwatch("mid-cool", "Navy"), 0).tier,
      ).not.toBe("forbidden");
    }
  });

  it("enforces belt suede/woven/niche and watch metal/suede/textile shoppability, ordinal scoring, and rotations (#192)", () => {
    const brushedSteel: ColorSwatch = {
      name: SWATCH_CATALOG["brushed-steel"].name,
      hex: SWATCH_CATALOG["brushed-steel"].hex,
      role: "anchor",
    };
    const softGold: ColorSwatch = {
      name: SWATCH_CATALOG["soft-gold"].name,
      hex: SWATCH_CATALOG["soft-gold"].hex,
      role: "anchor",
    };
    const darkBrown = getSwatch("light-cool", "Dark Brown");
    const black = getSwatch("crisp-cool", "Black");
    const chocolateBrown = getSwatch("mid-warm", "Chocolate Brown");
    const espresso = getSwatch("deep-warm", "Espresso");
    const tan = getSwatch("light-warm", "Tan");
    const burgundy = getSwatch("light-cool", "Burgundy");
    const taupe = getSwatch("light-cool", "Taupe");
    const sand = getSwatch("light-warm", "Sand");
    const stone = getSwatch("mid-cool", "Stone");
    const camel = getSwatch("deep-warm", "Camel");
    const navy = getSwatch("mid-cool", "Navy");
    const darkIndigo = getSwatch("mid-warm", "Dark Indigo");
    const olive = getSwatch("mid-cool", "Olive");
    const khaki = getSwatch("mid-warm", "Khaki");
    const charcoal = getSwatch("light-cool", "Charcoal");
    const lightGray = getSwatch("light-cool", "Light Gray");
    const warmGray = getSwatch("deep-warm", "Warm Gray");
    const pewter = getSwatch("crisp-cool", "Pewter");
    const sage = getSwatch("light-cool", "Sage");
    const oatmeal = getSwatch("light-warm", "Oatmeal");
    const slateBlue = getSwatch("light-cool", "Slate Blue");
    const softWhite = getSwatch("light-cool", "Soft White");
    const plum = getResolvedSwatch(
      "light-cool",
      "rich",
      { vibrancy: "muted", harmony: "balanced" },
      "Plum",
      "gender-neutral",
    );

    // belt retail availability: calfskin canonical, Burgundy/suede/classic woven
    // common, edge woven niche, unrelated unavailable.
    for (const name of [
      "Black",
      "Dark Brown",
      "Chocolate Brown",
      "Espresso",
      "Tan",
    ] as const) {
      expect(evaluateRetailAvailability("belt", name)).toBe("canonical");
    }
    for (const name of [
      "Burgundy",
      "Taupe",
      "Sand",
      "Stone",
      "Camel",
      "Navy",
      "Dark Indigo",
      "Olive",
      "Khaki",
      "Charcoal",
    ] as const) {
      expect(evaluateRetailAvailability("belt", name)).toBe("common");
    }
    for (const name of [
      "Light Gray",
      "Warm Gray",
      "Pewter",
      "Sage",
      "Oatmeal",
    ] as const) {
      expect(evaluateRetailAvailability("belt", name)).toBe("niche");
    }
    for (const name of [
      "Soft White",
      "Plum",
      "Brushed Steel",
      "Slate Blue",
    ] as const) {
      expect(evaluateRetailAvailability("belt", name)).toBe("unavailable");
    }

    // belt ordinal-0: calfskin-only; ordinal-1+: calfskin 3.5 > Burgundy 1.4 >
    // suede 1.2 > classic woven 1.0 > Charcoal 0.8 > niche woven -0.5.
    expect(evaluateGarmentColorFit("belt", darkBrown, 0)).toMatchObject({
      tier: "canonical",
      retailTier: "canonical",
      score: 3.5,
    });
    for (const nonCalfskin of [
      taupe,
      burgundy,
      navy,
      charcoal,
      lightGray,
    ] as const) {
      expect(evaluateGarmentColorFit("belt", nonCalfskin, 0)).toMatchObject({
        tier: "forbidden",
        score: Number.NEGATIVE_INFINITY,
      });
    }
    expect(evaluateGarmentColorFit("belt", softWhite, 1)).toMatchObject({
      tier: "forbidden",
      retailTier: "unavailable",
      score: Number.NEGATIVE_INFINITY,
    });

    expect(evaluateGarmentColorFit("belt", darkBrown, 1)).toMatchObject({
      tier: "canonical",
      score: 3.5,
    });
    for (const suedeSwatch of [taupe, sand, stone, camel] as const) {
      expect(evaluateGarmentColorFit("belt", suedeSwatch, 1)).toMatchObject({
        tier: "common",
        score: 1.2,
      });
    }
    expect(evaluateGarmentColorFit("belt", burgundy, 1)).toMatchObject({
      tier: "common",
      score: 1.4,
    });
    for (const classicWoven of [navy, darkIndigo, olive, khaki] as const) {
      expect(evaluateGarmentColorFit("belt", classicWoven, 1)).toMatchObject({
        tier: "common",
        score: 1.0,
      });
    }
    expect(evaluateGarmentColorFit("belt", charcoal, 1)).toMatchObject({
      tier: "common",
      score: 0.8,
    });
    for (const nicheWoven of [
      lightGray,
      warmGray,
      pewter,
      sage,
      oatmeal,
    ] as const) {
      expect(evaluateGarmentColorFit("belt", nicheWoven, 1)).toMatchObject({
        tier: "niche",
        retailTier: "niche",
        score: -0.5,
      });
    }

    // belt getCoachGarmentRotation ordering: calfskin > Burgundy > suede >
    // classic woven > Charcoal > niche woven.
    expect(
      getCoachGarmentRotation({
        garmentType: "belt",
        activePalette: resolvePalette("light-cool", "rich"),
        wardrobeTrack: "menswear",
      }).map((swatch) => swatch.name),
    ).toEqual([
      "Dark Brown",
      "Burgundy",
      "Taupe",
      "Charcoal",
      "Light Gray",
      "Sage",
    ]);
    expect(
      getCoachGarmentRotation({
        garmentType: "belt",
        activePalette: resolvePalette("light-warm", "rich"),
        wardrobeTrack: "menswear",
      }).map((swatch) => swatch.name),
    ).toEqual([
      "Tan",
      "Chocolate Brown",
      "Burgundy",
      "Sand",
      "Navy",
      "Oatmeal",
      "Sage",
    ]);

    // watch retail availability: metal bracelet + calfskin canonical;
    // Burgundy/casual strap common; suede straps niche; unrelated unavailable.
    for (const swatch of [
      brushedSteel,
      softGold,
      black,
      darkBrown,
      chocolateBrown,
      espresso,
      tan,
    ] as const) {
      expect(evaluateRetailAvailability("watch", swatch.name)).toBe(
        "canonical",
      );
    }
    for (const swatch of [
      burgundy,
      charcoal,
      navy,
      darkIndigo,
      slateBlue,
      olive,
      sage,
      khaki,
    ] as const) {
      expect(evaluateRetailAvailability("watch", swatch.name)).toBe("common");
    }
    for (const swatch of [taupe, sand, stone] as const) {
      expect(evaluateRetailAvailability("watch", swatch.name)).toBe("niche");
    }
    for (const swatch of [softWhite, lightGray, plum, camel] as const) {
      expect(evaluateRetailAvailability("watch", swatch.name)).toBe(
        "unavailable",
      );
    }

    // watch ordinal-0: metal-only; Soft Gold 4.0 on warm womenswear vs 3.5 on
    // warm menswear/gender-neutral, Brushed Steel 3.8 across tracks.
    for (const track of ["menswear", "womenswear", "gender-neutral"] as const) {
      expect(
        evaluateGarmentColorFit("watch", brushedSteel, 0, undefined, track),
      ).toMatchObject({
        tier: "canonical",
        retailTier: "canonical",
        score: 3.8,
      });
    }
    expect(
      evaluateGarmentColorFit("watch", softGold, 0, undefined, "womenswear"),
    ).toMatchObject({
      tier: "canonical",
      score: 4.0,
    });
    for (const track of ["menswear", "gender-neutral"] as const) {
      expect(
        evaluateGarmentColorFit("watch", softGold, 0, undefined, track),
      ).toMatchObject({
        tier: "canonical",
        score: 3.5,
      });
    }
    for (const nonMetal of [
      darkBrown,
      burgundy,
      charcoal,
      navy,
      taupe,
    ] as const) {
      expect(evaluateGarmentColorFit("watch", nonMetal, 0)).toMatchObject({
        tier: "forbidden",
        score: Number.NEGATIVE_INFINITY,
      });
    }

    // watch ordinal-1+: calfskin 3.0 > metal 1.6 > Burgundy/Charcoal/Navy 1.2 >
    // other casual straps 1.0 > suede straps (niche) -0.5.
    expect(evaluateGarmentColorFit("watch", darkBrown, 1)).toMatchObject({
      tier: "canonical",
      score: 3.0,
    });
    for (const metal of [brushedSteel, softGold] as const) {
      expect(evaluateGarmentColorFit("watch", metal, 1)).toMatchObject({
        tier: "canonical",
        score: 1.6,
      });
    }
    for (const dressStrap of [burgundy, charcoal, navy] as const) {
      expect(evaluateGarmentColorFit("watch", dressStrap, 1)).toMatchObject({
        tier: "common",
        score: 1.2,
      });
    }
    for (const suedeStrap of [taupe, sand, stone] as const) {
      expect(evaluateGarmentColorFit("watch", suedeStrap, 1)).toMatchObject({
        tier: "niche",
        retailTier: "niche",
        score: -0.5,
      });
    }
    for (const casualStrap of [
      darkIndigo,
      slateBlue,
      olive,
      sage,
      khaki,
    ] as const) {
      expect(evaluateGarmentColorFit("watch", casualStrap, 1)).toMatchObject({
        tier: "common",
        score: 1.0,
      });
    }

    // watch getCoachGarmentRotation ordering across cool/warm and tracks.
    // Sage joins the mid-cool menswear rotation once it becomes a
    // track-resolved primary accent (ADR 0008).
    expect(
      getCoachGarmentRotation({
        garmentType: "watch",
        activePalette: resolvePalette("mid-cool", "rich"),
        wardrobeTrack: "menswear",
      }).map((swatch) => swatch.name),
    ).toEqual([
      "Brushed Steel",
      "Dark Brown",
      "Navy",
      "Charcoal",
      "Burgundy",
      "Olive",
      "Slate Blue",
      "Sage",
      "Stone",
    ]);
    expect(
      getCoachGarmentRotation({
        garmentType: "watch",
        activePalette: resolvePalette("light-warm", "rich"),
        wardrobeTrack: "menswear",
      }).map((swatch) => swatch.name),
    ).toEqual([
      "Brushed Steel",
      "Chocolate Brown",
      "Tan",
      "Soft Gold",
      "Navy",
      "Burgundy",
      "Sage",
      "Sand",
    ]);
    expect(
      getCoachGarmentRotation({
        garmentType: "watch",
        activePalette: resolvePalette("light-warm", "rich"),
        wardrobeTrack: "womenswear",
      }).map((swatch) => swatch.name),
    ).toEqual([
      "Soft Gold",
      "Chocolate Brown",
      "Tan",
      "Brushed Steel",
      "Navy",
      "Burgundy",
      "Sage",
      "Sand",
    ]);

    const lightWarmPalette = resolvePalette("light-warm", "rich");
    expect(
      recommendNextColorForGarment({
        garmentType: "watch",
        season: "Year-Round",
        activePalette: lightWarmPalette,
        wardrobeTrack: "menswear",
        existingItems: [
          {
            id: "existing-steel-watch",
            title: "Brushed Steel Watch",
            category: "Accessories",
            garmentType: "watch",
            colorName: brushedSteel.name,
            colorHex: brushedSteel.hex,
            season: "Year-Round",
            status: "Need",
            notes: "",
          },
        ],
      }).name,
    ).toBe("Chocolate Brown");
    expect(
      recommendNextColorForGarment({
        garmentType: "watch",
        season: "Year-Round",
        activePalette: lightWarmPalette,
        wardrobeTrack: "womenswear",
        existingItems: [
          {
            id: "existing-gold-watch",
            title: "Soft Gold Watch",
            category: "Accessories",
            garmentType: "watch",
            colorName: softGold.name,
            colorHex: softGold.hex,
            season: "Year-Round",
            status: "Need",
            notes: "",
          },
        ],
      }).name,
    ).toBe("Chocolate Brown");
  });
});

describe("gamut reduction RackLedger integration (#191)", () => {
  it("prevents duplicate Olive chinos when an Owned Olive pair is already placed and Pine Green reduces to Olive", () => {
    const midCool = resolvePalette("mid-cool", "balanced");
    const coolOlive = SWATCH_CATALOG["cool-olive"];
    const ownedOliveChinos: WardrobeItem = {
      id: "owned-olive-chinos",
      title: "Olive Chinos",
      category: "Bottoms",
      garmentType: "chinos",
      colorName: coolOlive.name,
      colorHex: coolOlive.hex,
      season: "Year-Round",
      status: "Owned",
      notes: "",
    };

    const picks = allocateWardrobeColors({
      palette: midCool,
      routine: DEFAULT_STARTER_ROUTINE,
      colorAppetite: "balanced",
      track: "menswear",
      slotsToFill: [
        { garmentType: "chinos", season: "Year-Round", ordinal: 1 },
      ],
      lockedItems: [ownedOliveChinos],
    });

    expect(picks).toHaveLength(1);
    expect(picks[0]?.name).not.toBe("Olive");
  });

  it("reduces niche menswear joggers Slate Blue -> Navy behind canonical Charcoal and Light Gray (woven Taupe is niche on men's fleece)", () => {
    const lightCool = resolvePalette("light-cool", "balanced");
    const picks = allocateWardrobeColors({
      palette: lightCool,
      routine: DEFAULT_STARTER_ROUTINE,
      colorAppetite: "balanced",
      track: "menswear",
      slotsToFill: [
        { garmentType: "joggers", season: "Cold", ordinal: 0 },
        { garmentType: "joggers", season: "Cold", ordinal: 1 },
        { garmentType: "joggers", season: "Cold", ordinal: 2 },
      ],
    });

    expect(picks.map((swatch) => swatch.name)).toEqual([
      "Charcoal",
      "Light Gray",
      "Navy",
    ]);
  });

  it("lets fashion-lead dress-shirt #1 take matte White as a reduced stand-in on light-cool, mid-cool, and mid-warm", () => {
    for (const paletteId of ["light-cool", "mid-cool", "mid-warm"] as const) {
      const palette = resolvePalette(paletteId, "balanced");
      const [lead] = allocateWardrobeColors({
        palette,
        routine: DEFAULT_STARTER_ROUTINE,
        colorAppetite: "balanced",
        track: "menswear",
        slotsToFill: [
          { garmentType: "dress-shirt", season: "Year-Round", ordinal: 0 },
        ],
      });
      expect(lead?.name, paletteId).toBe("White");
      expect(lead?.hex, paletteId).toBe(SWATCH_CATALOG.white.hex);
    }
  });

  it("keeps light-cool coat #1 on native canonical Charcoal instead of reduced Navy", () => {
    const lightCool = resolvePalette("light-cool", "balanced");
    const [coatLead] = allocateWardrobeColors({
      palette: lightCool,
      routine: DEFAULT_STARTER_ROUTINE,
      colorAppetite: "balanced",
      track: "menswear",
      slotsToFill: [{ garmentType: "coat", season: "Cold", ordinal: 0 }],
    });

    expect(coatLead?.name).toBe("Charcoal");
  });

  it("never spends Pass 4A accent budget on a reduced neutral", () => {
    // Give mid-cool minimal (1-accent budget) Pine Green as its sole accent:
    // on overshirt, Pine Green is niche and reduces to Olive (a neutral), while
    // on sweater Pine Green is native common. Pass 4A must NOT spend its 1-accent
    // budget reducing Pine Green -> Olive on overshirt; overshirt must defer to
    // Pass 4B neutral and sweater must receive Pine Green.
    const midCool = resolvePalette("mid-cool", "minimal");
    const pineAccentPalette: ColorPalette = {
      ...midCool,
      accents: ["Pine Green"],
      swatches: midCool.swatches.map((swatch) =>
        swatch.name === "Pine Green"
          ? { ...swatch, role: "accent" as const }
          : swatch.role === "accent"
            ? { ...swatch, role: "top" as const }
            : swatch,
      ),
    };

    const picks = allocateWardrobeColors({
      palette: pineAccentPalette,
      routine: DEFAULT_STARTER_ROUTINE,
      colorAppetite: "minimal",
      track: "menswear",
      slotsToFill: [
        { garmentType: "overshirt", season: "Cold", ordinal: 0 },
        { garmentType: "sweater", season: "Cold", ordinal: 0 },
      ],
    });

    expect(picks[0]?.name).not.toBe("Olive");
    expect(picks[1]?.name).toBe("Pine Green");
  });

  it("applies -3.5 accessory-contrast to white-family ties when dress shirts reduce to White", () => {
    const midWarm = resolvePalette("mid-warm", "minimal", {
      vibrancy: "vivid",
      harmony: "balanced",
    });
    const cream = getResolvedSwatch(
      "mid-warm",
      "minimal",
      { vibrancy: "vivid", harmony: "balanced" },
      "Cream",
    );
    const ledger = buildBreakdownLedger(midWarm, [
      {
        garmentType: "dress-shirt",
        ordinal: 0,
        season: "Year-Round",
        zone: "base-top",
        category: "Base Tops",
        poolId: getGarmentPoolId("dress-shirt", "menswear"),
        swatchName: "White",
        colorHex: SWATCH_CATALOG.white.hex,
        oklch: null,
        role: "top",
      },
    ]);
    const tieContributions = explainSwatchScore(
      ledger,
      { garmentType: "tie", season: "Year-Round", ordinal: 1 },
      cream,
      { allowAccents: false, swatchIndex: 3 },
    );

    expect(
      tieContributions
        .filter((entry) => entry.rule === "accessory-contrast")
        .map((entry) => entry.delta),
    ).toContain(-3.5);
  });

  it("stops Pass 4B repeatable canonicals from forcing cross-category clothing above 25%", () => {
    const wfhCasualRoutine: StarterRoutine = {
      coverage: {
        lounge: "7-10-days",
        everyday: "3-5-days",
        "smart-casual": "1-2-days",
        "business-casual": "rarely",
        formal: "never",
      },
      climate: "four-season",
    };
    const items = buildStarterCapsule(
      "light-cool",
      wfhCasualRoutine,
      "minimal",
      undefined,
      "menswear",
    );
    const clothing = items.filter(
      (item) =>
        item.category !== "Shoes" &&
        item.category !== "Accessories" &&
        item.garmentType !== "joggers" &&
        item.garmentType !== "lounge-shorts" &&
        item.garmentType !== "leggings",
    );
    const lightGrayCount = clothing.filter(
      (item) => item.colorName === "Light Gray",
    ).length;

    // Depth-aligned Pass 4B repeats keep Light Gray (the depth-light palette's
    // light canonical) at exactly the 25% concentration cap instead of
    // spilling a dark-neutral repeat.
    expect(lightGrayCount).toBe(7);
    expect(lightGrayCount / clothing.length).toBeLessThanOrEqual(0.25);
  });

  it("ranks light/mid twill shorts ahead of dark-neutrals and keeps light-cool menswear cohesive", () => {
    const lightGray = getSwatch("light-cool", "Light Gray");
    const charcoal = getSwatch("light-cool", "Charcoal");
    const lightGrayFit = evaluateGarmentColorFit(
      "shorts",
      lightGray,
      0,
      undefined,
      "menswear",
    );
    const charcoalFit = evaluateGarmentColorFit(
      "shorts",
      charcoal,
      0,
      undefined,
      "menswear",
    );
    expect(lightGrayFit.score).toBe(2.8);
    expect(charcoalFit.score).toBe(1.8);
    expect(lightGrayFit.score).toBeGreaterThan(charcoalFit.score);

    const items = buildStarterCapsule(
      "light-cool",
      DEFAULT_STARTER_ROUTINE,
      "balanced",
      undefined,
      "menswear",
    );
    const colorsFor = (type: GarmentType) =>
      items
        .filter((item) => item.garmentType === type)
        .map((item) => item.colorName);
    expect(colorsFor("shorts")).toEqual(["Light Gray", "Olive"]);
    expect(colorsFor("blazer")).toEqual(["Navy"]);
    expect(colorsFor("jacket")).toEqual(["Taupe"]);
    expect(colorsFor("sneakers")).toEqual(["Soft White", "Light Gray"]);
  });

  it("enforces systemic pocket-square, blazer/trousers, casual-fleece, flannel, lounge-shorts, and Pass 3 tee guards across all 8 palettes", () => {
    const wfhRich: StarterRoutine = {
      coverage: {
        lounge: "7-10-days",
        everyday: "3-5-days",
        "smart-casual": "1-2-days",
        "business-casual": "rarely",
        formal: "rarely",
      },
      climate: "four-season",
    };
    const officeFormal: StarterRoutine = {
      coverage: {
        lounge: "1-2-days",
        everyday: "1-2-days",
        "smart-casual": "1-2-days",
        "business-casual": "3-5-days",
        formal: "1-2-days",
      },
      climate: "four-season",
    };

    for (const paletteId of Object.keys(PALETTES_BY_ID) as PaletteId[]) {
      for (const track of WARDROBE_TRACKS) {
        for (const routine of [
          DEFAULT_STARTER_ROUTINE,
          wfhRich,
          officeFormal,
        ]) {
          const items = buildStarterCapsule(
            paletteId,
            routine,
            "rich",
            undefined,
            track,
          );
          const ofType = (type: GarmentType) =>
            items
              .filter((item) => item.garmentType === type)
              .map((item) => item.colorName);

          const pocketSquares = ofType("pocket-square");
          const ties = ofType("tie");
          if (pocketSquares[0] !== undefined) {
            expect(
              ["White", "Crisp White"],
              `${paletteId}/${track} pocket-square #1`,
            ).toContain(pocketSquares[0]);
            if (ties[0] !== undefined) {
              expect(
                pocketSquares[0],
                `${paletteId}/${track} pocket-square !== tie`,
              ).not.toBe(ties[0]);
            }
          }

          const blazers = ofType("blazer");
          const trousers = ofType("trousers");
          if (blazers[0] !== undefined && trousers[0] !== undefined) {
            expect(
              blazers[0],
              `${paletteId}/${track} blazer #1 !== trousers #1`,
            ).not.toBe(trousers[0]);
          }

          const hoodies = ofType("hoodie");
          const sweatshirts = ofType("sweatshirt");
          if (hoodies[0] !== undefined && sweatshirts[0] !== undefined) {
            expect(
              hoodies[0],
              `${paletteId}/${track} hoodie #1 !== sweatshirt #1`,
            ).not.toBe(sweatshirts[0]);
          }
        }
      }
    }

    const lightCoolWfh = buildStarterCapsule(
      "light-cool",
      wfhRich,
      "rich",
      { vibrancy: "muted", harmony: "balanced" },
      "menswear",
    );
    const byType = (type: GarmentType) =>
      lightCoolWfh
        .filter((item) => item.garmentType === type)
        .map((item) => item.colorName);

    expect(byType("crewneck-tee").slice(0, 2)).toEqual(["White", "Light Gray"]);
    expect(byType("flannel")).not.toContain("Soft White");
    expect([...new Set(byType("joggers"))]).toEqual([
      "Charcoal",
      "Light Gray",
      "Navy",
    ]);
    expect([...new Set(byType("lounge-shorts"))]).toEqual([
      "Light Gray",
      "Charcoal",
      "Slate Blue",
    ]);
  });

  it("places one distinct copy of core-family common tees before repeating canonical staples and never doubles common soft-whites", () => {
    const routine: StarterRoutine = {
      coverage: {
        lounge: "7-10-days",
        everyday: "3-5-days",
        "smart-casual": "1-2-days",
        "business-casual": "rarely",
        formal: "rarely",
      },
      climate: "four-season",
    };

    const lightCoolTees = buildStarterCapsule(
      "light-cool",
      routine,
      "rich",
      { vibrancy: "muted", harmony: "balanced" },
      "menswear",
    )
      .filter((item) => item.garmentType === "crewneck-tee")
      .map((item) => item.colorName);

    expect(lightCoolTees).toHaveLength(8);
    // Menswear Light Cool reduces Soft White to canonical White via the
    // shared contrast-caution mechanism, so the bright base layer is a
    // White tee, not a Light Gray duplicate.
    expect(lightCoolTees.filter((color) => color === "White")).toEqual([
      "White",
    ]);
    expect(lightCoolTees).not.toContain("Soft White");
    expect(lightCoolTees).toContain("Slate Blue");
    expect(lightCoolTees).toContain("Dusty Blue");
    expect(lightCoolTees).toContain("Sage");
    expect(lightCoolTees).toContain("Light Gray");
    expect(lightCoolTees).toContain("Charcoal");
    expect(lightCoolTees).toContain("Burgundy");
    expect(new Set(lightCoolTees).size).toBe(7);
    for (const excluded of ["Taupe", "Dark Brown", "Plum", "Dusty Teal"]) {
      expect(lightCoolTees).not.toContain(excluded);
    }
    const repeatedColors = lightCoolTees.filter(
      (color, index) => lightCoolTees.indexOf(color) !== index,
    );
    // Depth-aligned repeat ranking: with the leather-tone anchor no longer
    // absorbing near-face layers, Light Gray stays uncapped and the 25%-cap
    // repeat lands on the palette's light canonical instead of Charcoal.
    expect(repeatedColors).toEqual(["Light Gray"]);

    const midWarmTees = buildStarterCapsule(
      "mid-warm",
      routine,
      "rich",
      { vibrancy: "muted", harmony: "balanced" },
      "menswear",
    )
      .filter((item) => item.garmentType === "crewneck-tee")
      .map((item) => item.colorName);

    expect(midWarmTees).toHaveLength(8);
    expect(midWarmTees.filter((color) => color === "Cream")).toEqual(["Cream"]);
    expect(midWarmTees).toContain("Dark Indigo");
    expect(midWarmTees).toContain("Chambray Blue");
  });
});

describe("collared sibling preference locked-wardrobe regression (#206)", () => {
  it("retains the usable duplicate pool when the only distinct button-down color is forbidden at ordinal 0", () => {
    // Issue #206 review: crisp-cool (minimal, vivid/balanced) with five owned
    // dress shirts leaves Black as the single distinct button-down color, and
    // Black is forbidden at button-down ordinal 0 on womenswear. Narrowing to
    // that forbidden candidate pushed the slot into the palette fallback
    // (seeding Black); the sibling preference must retain the duplicate pool
    // instead, matching the pre-#206 seed (Crisp White).
    const routine: StarterRoutine = {
      ...DEFAULT_STARTER_ROUTINE,
      coverage: {
        ...DEFAULT_STARTER_ROUTINE.coverage,
        formal: "rarely",
      },
    };
    const ownedDressShirts = [
      "Charcoal",
      "Navy",
      "Crisp White",
      "Light Gray",
      "Pewter",
    ].map((colorName) =>
      makeLockedItem("crisp-cool", "dress-shirt", colorName),
    );

    const plan = planRoutineSync(
      ownedDressShirts,
      "crisp-cool",
      routine,
      "minimal",
      { vibrancy: "vivid", harmony: "balanced" },
      "womenswear",
    );

    // Scenario integrity: the owned dress shirts stay locked in the wardrobe.
    for (const item of ownedDressShirts) {
      expect(plan.toRemoveIds).not.toContain(item.id);
    }

    const addedButtonDowns = plan.toAdd.filter(
      (item) => item.garmentType === "button-down",
    );
    expect(addedButtonDowns).toHaveLength(1);
    expect(addedButtonDowns[0]?.colorName).toBe("Crisp White");
  });
});

describe("Pass 4A feasibility-aware unusedAccentsOnly", () => {
  it("does not starve remaining Pass 4A budget for unplaceable accents, while still reserving budget when a remaining slot can host it", () => {
    const base = resolvePalette("light-cool", "rich", undefined, "menswear");
    const burgundy = getSwatch("light-cool", "Burgundy");
    const plum = getSwatch("light-cool", "Plum");

    // Synthetic rich palette on menswear with [Burgundy, Plum, Dusty Teal]:
    // Plum is retail-unavailable and Dusty Teal niche on every menswear focal
    // knit/shirt silhouette (#101/#189), so after Burgundy lands on the
    // sweater both remaining accents have zero valid Pass 4A placements.
    // The naive unusedActiveAccentCount gate would then flip the trailing
    // flannel to unusedAccentsOnly and starve its budget; the feasible count
    // keeps Burgundy (below maxPerAccent, non-sibling focal pool) eligible.
    const customPalette: ColorPalette = {
      ...base,
      accents: ["Burgundy", "Plum", "Dusty Teal"],
      swatches: [
        ...base.swatches.filter((s) => s.role !== "accent"),
        { ...burgundy, role: "accent" },
        { ...plum, role: "accent" },
        {
          ...getSwatch("light-cool", "Dusty Teal"),
          role: "accent",
        },
      ],
    };

    // 15 non-focal clothing slots + 2 focal slots = 17 clothing ->
    // rawBudget = round(17 * 0.24) = 4, maxPerAccent = 2, accentBudget = 2.
    const baseNeutralSlots = [
      {
        garmentType: "jeans" as const,
        season: "Year-Round" as const,
        ordinal: 0,
      },
      {
        garmentType: "jeans" as const,
        season: "Year-Round" as const,
        ordinal: 1,
      },
      {
        garmentType: "chinos" as const,
        season: "Year-Round" as const,
        ordinal: 0,
      },
      {
        garmentType: "chinos" as const,
        season: "Year-Round" as const,
        ordinal: 1,
      },
      {
        garmentType: "trousers" as const,
        season: "Year-Round" as const,
        ordinal: 0,
      },
      {
        garmentType: "trousers" as const,
        season: "Year-Round" as const,
        ordinal: 1,
      },
      { garmentType: "shorts" as const, season: "Warm" as const, ordinal: 0 },
      { garmentType: "shorts" as const, season: "Warm" as const, ordinal: 1 },
      {
        garmentType: "crewneck-tee" as const,
        season: "Year-Round" as const,
        ordinal: 0,
      },
      {
        garmentType: "crewneck-tee" as const,
        season: "Year-Round" as const,
        ordinal: 1,
      },
      {
        garmentType: "button-down" as const,
        season: "Year-Round" as const,
        ordinal: 0,
      },
      { garmentType: "coat" as const, season: "Cold" as const, ordinal: 0 },
      {
        garmentType: "jacket" as const,
        season: "Year-Round" as const,
        ordinal: 0,
      },
      {
        garmentType: "blazer" as const,
        season: "Year-Round" as const,
        ordinal: 0,
      },
      { garmentType: "hoodie" as const, season: "Cold" as const, ordinal: 0 },
    ];
    const allocatedWithoutFeasibleAccent = allocateWardrobeColors({
      palette: customPalette,
      routine: DEFAULT_STARTER_ROUTINE,
      colorAppetite: "rich",
      track: "menswear",
      slotsToFill: [
        ...baseNeutralSlots,
        {
          garmentType: "sweater" as const,
          season: "Cold" as const,
          ordinal: 0,
        },
        {
          garmentType: "flannel" as const,
          season: "Cold" as const,
          ordinal: 0,
        },
      ],
    });
    const focalColors = allocatedWithoutFeasibleAccent
      .slice(baseNeutralSlots.length)
      .map((s) => s.name);
    // Both focal slots fill from the one feasible active accent (2x Burgundy)
    // instead of starving the trailing flannel waiting on unplaceable
    // Plum/Dusty Teal.
    expect(focalColors).toEqual(["Burgundy", "Burgundy"]);
    expect(focalColors).not.toContain("Plum");
    expect(focalColors).not.toContain("Dusty Teal");

    // When a remaining focal slot CAN host Plum (polo #2, ordinal 1), Pass 4A
    // counts Plum as feasible and reserves remainingBudget so Plum activates.
    const pineGreen = base.swatches.find((s) => s.name === "Pine Green");
    expect(pineGreen).toBeDefined();
    if (!pineGreen) return;
    const poloPalette: ColorPalette = {
      ...base,
      accents: ["Burgundy", "Pine Green", "Plum"],
      swatches: [
        ...base.swatches.filter((s) => s.role !== "accent"),
        { ...burgundy, role: "accent" },
        { ...pineGreen, role: "accent" },
        { ...plum, role: "accent" },
      ],
    };
    const poloNeutralSlots = [
      ...baseNeutralSlots.slice(0, 9),
      {
        garmentType: "crewneck-tee" as const,
        season: "Year-Round" as const,
        ordinal: 2,
      },
      { garmentType: "coat" as const, season: "Cold" as const, ordinal: 0 },
      {
        garmentType: "jacket" as const,
        season: "Year-Round" as const,
        ordinal: 0,
      },
    ];
    const slotsWithFeasiblePolo = [
      ...poloNeutralSlots,
      { garmentType: "polo" as const, season: "Warm" as const, ordinal: 0 },
      { garmentType: "polo" as const, season: "Warm" as const, ordinal: 1 },
      { garmentType: "sweater" as const, season: "Cold" as const, ordinal: 0 },
      { garmentType: "flannel" as const, season: "Cold" as const, ordinal: 0 },
      { garmentType: "flannel" as const, season: "Cold" as const, ordinal: 1 },
      { garmentType: "cardigan" as const, season: "Cold" as const, ordinal: 0 },
    ];
    const allocatedWithPolo = allocateWardrobeColors({
      palette: poloPalette,
      routine: DEFAULT_STARTER_ROUTINE,
      colorAppetite: "rich",
      track: "menswear",
      slotsToFill: slotsWithFeasiblePolo,
    });
    expect(allocatedWithPolo.map((s) => s.name)).toContain("Plum");
  });

  it("reserves trailing Pass 4A budget for a feasible unused accent against an already-used accent", () => {
    const base = resolvePalette("light-cool", "rich", undefined, "menswear");
    const burgundy = getSwatch("light-cool", "Burgundy");
    const plum = getSwatch("light-cool", "Plum");
    const pineGreen = base.swatches.find((s) => s.name === "Pine Green");
    expect(pineGreen).toBeDefined();
    if (!pineGreen) return;

    const customPalette: ColorPalette = {
      ...base,
      accents: ["Burgundy", "Pine Green", "Plum"],
      swatches: [
        ...base.swatches.filter((s) => s.role !== "accent"),
        { ...burgundy, role: "accent" },
        { ...pineGreen, role: "accent" },
        { ...plum, role: "accent" },
      ],
    };

    // Tight budget: 15 slot clothing + 2 locked Owned Burgundy knits = 17
    // clothing -> rawBudget = round(17 * 0.24) = 4, maxPerAccent = 2, and the
    // locked Burgundies sit at their own cap while shrinking accentBudget to
    // min(3 focal slots, 4 - 2) = 2. Plum is retail-unavailable on menswear
    // flannel, so after Pine Green takes the sweater the one remaining
    // budget unit is exactly what Plum needs on polo #2 — the reservation
    // gate holds the flannel for unplaced accents. Without the reservation
    // the already-used Pine Green would double onto the flannel, exhaust the
    // budget, and strand Plum, so these assertions fail in that world.
    const neutralSlots: CoachSlotRequest[] = [
      { garmentType: "jeans", season: "Year-Round", ordinal: 0 },
      { garmentType: "jeans", season: "Year-Round", ordinal: 1 },
      { garmentType: "chinos", season: "Year-Round", ordinal: 0 },
      { garmentType: "trousers", season: "Year-Round", ordinal: 0 },
      { garmentType: "shorts", season: "Warm", ordinal: 0 },
      { garmentType: "crewneck-tee", season: "Year-Round", ordinal: 0 },
      { garmentType: "crewneck-tee", season: "Year-Round", ordinal: 1 },
      { garmentType: "button-down", season: "Year-Round", ordinal: 0 },
      { garmentType: "coat", season: "Cold", ordinal: 0 },
      { garmentType: "jacket", season: "Year-Round", ordinal: 0 },
      { garmentType: "blazer", season: "Year-Round", ordinal: 0 },
    ];
    const picks = allocateWardrobeColors({
      palette: customPalette,
      routine: DEFAULT_STARTER_ROUTINE,
      colorAppetite: "rich",
      track: "menswear",
      slotsToFill: [
        ...neutralSlots,
        { garmentType: "sweater", season: "Cold", ordinal: 0 },
        { garmentType: "flannel", season: "Cold", ordinal: 0 },
        { garmentType: "polo", season: "Warm", ordinal: 0 },
        { garmentType: "polo", season: "Warm", ordinal: 1 },
      ],
      lockedItems: [
        makeLockedItem("light-cool", "cardigan", "Burgundy", "Cold", "Owned"),
        makeLockedItem("light-cool", "turtleneck", "Burgundy", "Cold", "Owned"),
      ],
    });
    const pickNames = picks.map((swatch) => swatch.name);
    const focalPicks = picks.slice(neutralSlots.length);
    // The already-used Pine Green leads the sweater but is held to one
    // copy: the flannel defers to a neutral instead of doubling it.
    expect(focalPicks[0]?.name).toBe("Pine Green");
    expect(focalPicks[1]?.name).not.toBe("Pine Green");
    expect(pickNames.filter((name) => name === "Pine Green")).toHaveLength(1);
    // The reserved budget unit lands the feasible unused accent on polo #2,
    // while the locked Burgundies stay at their own cap.
    expect(focalPicks[3]?.name).toBe("Plum");
    expect(pickNames).not.toContain("Burgundy");
  });
});
