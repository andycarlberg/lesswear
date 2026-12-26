import { describe, expect, it } from "vitest";
import {
  ACCENT_HUE_FAMILY_BY_NAME,
  type AccentHueFamily,
  DARK_BLUE_ANCHOR_NAMES,
  DARK_NEUTRAL_FABRIC_NAMES,
  SIBLING_DISTINCTNESS_MIN_OKLAB_DISTANCE,
  WARM_SEASON_DEEP_ACCENT_MAX_LIGHTNESS,
} from "../src/data/garmentCoaching";
import { DEFAULT_STARTER_ROUTINE } from "../src/data/routineOptions";
import { GARMENT_POOLS_BY_TRACK } from "../src/data/scheduleSizingTables";
import { hexToOklab, hexToOklch, oklabDistance } from "../src/lib/color";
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
  getGarmentPoolId,
  getSwatchFinishAffinities,
  PALETTES_BY_ID,
  planRoutineSync,
  resolvePalette,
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
): ColorSwatch {
  const palette = resolvePalette(paletteId, colorAppetite, tuning);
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
      expect(menswearDemand.fixedCounts["quarter-zip"]).toBe(0);
      expect(menswearDemand.fixedCounts.cardigan).toBe(0);
      expect(menswearDemand.fixedCounts.henley).toBe(0);
      expect(menswearDemand.fixedCounts["long-sleeve-tee"]).toBe(0);
      expect(menswearDemand.fixedCounts.hoodie).toBe(0);
      expect(menswearDemand.fixedCounts.sweatshirt).toBe(0);
      expect(menswearDemand.poolTotals.knitwear).toBeGreaterThan(0);
      expect(menswearDemand.poolTotals["cold-casual-tops"]).toBeGreaterThan(0);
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
      expect(womenswearDemand.poolTotals["cold-casual-tops"]).toBe(0);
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
      expect(neutralDemand.poolTotals["cold-casual-tops"]).toBe(0);
      expect(neutralDemand.poolTotals["casual-fleece"]).toBeGreaterThan(0);
    });

    it("resolves menswear knitwear = 2 to sweater + quarter-zip when business-casual is active vs sweater + cardigan when business-casual is never", () => {
      const demand: FunctionalScheduleDemand = {
        fixedCounts: createZeroCounts(),
        poolTotals: {
          knitwear: 2,
          "cold-casual-tops": 0,
          "lounge-bottoms": 0,
          "casual-fleece": 0,
        },
      };

      const activeBizCounts = selectCoachSilhouettes(
        demand,
        {
          coverage: {
            lounge: "1-2-days",
            everyday: "3-5-days",
            "smart-casual": "1-2-days",
            "business-casual": "1-2-days",
            formal: "never",
          },
          climate: "four-season",
        },
        "menswear",
      );
      expect({
        sweater: activeBizCounts.sweater,
        "quarter-zip": activeBizCounts["quarter-zip"],
        cardigan: activeBizCounts.cardigan,
      }).toEqual({ sweater: 1, "quarter-zip": 1, cardigan: 0 });

      const smartCasualOnlyCounts = selectCoachSilhouettes(
        demand,
        {
          coverage: {
            lounge: "1-2-days",
            everyday: "3-5-days",
            "smart-casual": "1-2-days",
            "business-casual": "never",
            formal: "never",
          },
          climate: "four-season",
        },
        "menswear",
      );
      expect({
        sweater: smartCasualOnlyCounts.sweater,
        "quarter-zip": smartCasualOnlyCounts["quarter-zip"],
        cardigan: smartCasualOnlyCounts.cardigan,
      }).toEqual({ sweater: 1, "quarter-zip": 0, cardigan: 1 });
    });

    it("promotes henley for menswear cold-casual-tops = 1 when crewneck-tee >= 3 with outward coverage and leads long-sleeve-tee on lounge-dominant routines", () => {
      const demand: FunctionalScheduleDemand = {
        fixedCounts: {
          ...createZeroCounts(),
          "crewneck-tee": 3,
        },
        poolTotals: {
          knitwear: 0,
          "cold-casual-tops": 1,
          "lounge-bottoms": 0,
          "casual-fleece": 0,
        },
      };

      const outwardCounts = selectCoachSilhouettes(
        demand,
        {
          coverage: {
            lounge: "1-2-days",
            everyday: "3-5-days",
            "smart-casual": "1-2-days",
            "business-casual": "never",
            formal: "never",
          },
          climate: "four-season",
        },
        "menswear",
      );
      expect(outwardCounts.henley).toBe(1);
      expect(outwardCounts["long-sleeve-tee"]).toBe(0);

      const loungeDominantCounts = selectCoachSilhouettes(
        demand,
        {
          coverage: {
            lounge: "7-10-days",
            everyday: "1-2-days",
            "smart-casual": "1-2-days",
            "business-casual": "never",
            formal: "never",
          },
          climate: "four-season",
        },
        "menswear",
      );
      expect(loungeDominantCounts["long-sleeve-tee"]).toBe(1);
      expect(loungeDominantCounts.henley).toBe(0);
    });

    it("credits an Owned cardigan in lockedItems against knitwear = 2 and fills the remaining 1 deficit with sweater", () => {
      const demand: FunctionalScheduleDemand = {
        fixedCounts: createZeroCounts(),
        poolTotals: {
          knitwear: 2,
          "cold-casual-tops": 0,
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
        "quarter-zip": counts["quarter-zip"],
      }).toEqual({ sweater: 1, cardigan: 1, "quarter-zip": 0 });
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
    it("orders menswear knitwear with quarter-zip second when business-casual >= 1 day (rarely+) and demotes it last when never", () => {
      const demand = computeScheduleDemand(DEFAULT_STARTER_ROUTINE, "menswear");

      for (const tier of ["rarely", "1-2-days"] as const) {
        const activeBizPools = getActiveCoachPools(
          demand,
          {
            ...DEFAULT_STARTER_ROUTINE,
            coverage: {
              ...DEFAULT_STARTER_ROUTINE.coverage,
              "business-casual": tier,
            },
          },
          "menswear",
        );
        expect(activeBizPools.find((p) => p.id === "knitwear")?.types).toEqual([
          "sweater",
          "quarter-zip",
          "cardigan",
        ]);
      }

      const neverBizPools = getActiveCoachPools(
        demand,
        {
          ...DEFAULT_STARTER_ROUTINE,
          coverage: {
            ...DEFAULT_STARTER_ROUTINE.coverage,
            "business-casual": "never",
          },
        },
        "menswear",
      );
      expect(neverBizPools.find((p) => p.id === "knitwear")?.types).toEqual([
        "sweater",
        "cardigan",
        "quarter-zip",
      ]);
    });

    it("promotes henley first in menswear cold-casual-tops only when the utility floor is met", () => {
      const utilityDemand: FunctionalScheduleDemand = {
        fixedCounts: {
          ...createZeroCounts(),
          "crewneck-tee": 3,
        },
        poolTotals: {
          knitwear: 0,
          "cold-casual-tops": 1,
          "lounge-bottoms": 0,
          "casual-fleece": 0,
        },
      };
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

      const utilityPools = getActiveCoachPools(
        utilityDemand,
        outwardRoutine,
        "menswear",
      );
      expect(
        utilityPools.find((p) => p.id === "cold-casual-tops")?.types,
      ).toEqual(["henley", "long-sleeve-tee"]);

      const loungeDominantRoutine: StarterRoutine = {
        ...outwardRoutine,
        coverage: {
          ...outwardRoutine.coverage,
          lounge: "7-10-days",
        },
      };
      const loungePools = getActiveCoachPools(
        utilityDemand,
        loungeDominantRoutine,
        "menswear",
      );
      expect(
        loungePools.find((p) => p.id === "cold-casual-tops")?.types,
      ).toEqual(["long-sleeve-tee", "henley"]);
    });

    it("filters womenswear pools for mostly-warm climate and preserves GARMENT_POOLS_BY_TRACK elsewhere", () => {
      const demand = computeScheduleDemand(MOSTLY_WARM_ROUTINE, "womenswear");

      const warmPools = getActiveCoachPools(
        demand,
        MOSTLY_WARM_ROUTINE,
        "womenswear",
      );
      expect(warmPools).toEqual([
        { id: "knitwear", types: ["cardigan"] },
        { id: "lounge-bottoms", types: ["leggings"] },
        { id: "casual-fleece", types: ["hoodie", "sweatshirt"] },
      ]);

      for (const climate of ["four-season", "mostly-cold"] as const) {
        const nonWarmPools = getActiveCoachPools(
          demand,
          { ...MOSTLY_WARM_ROUTINE, climate },
          "womenswear",
        );
        expect(nonWarmPools).toEqual(GARMENT_POOLS_BY_TRACK.womenswear);
      }

      for (const climate of CLIMATES) {
        expect(
          getActiveCoachPools(
            demand,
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
            const demand = computeScheduleDemand(routine, track);
            const activePools = getActiveCoachPools(demand, routine, track);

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
      expect(areZonesCoWearable("quarter-zip", "coat")).toBe(true);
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
      expect(lightGraySweatshirt.tier).toBe("canonical");
      expect(dustyBlueSweatshirt.tier).toBe("common");
      expect(darkBrownSweatshirt.tier).toBe("niche");
      expect(softWhiteSweatshirt.tier).toBe("niche");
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
      expect(
        evaluateGarmentColorFit("loafers", getSwatch("light-cool", "Taupe"), 0)
          .score,
      ).toBe(1.6);
      expect(
        evaluateGarmentColorFit("sandals", getSwatch("crisp-cool", "Pewter"), 0)
          .score,
      ).toBe(1.6);
      expect(
        evaluateGarmentColorFit("loafers", getSwatch("light-cool", "Taupe"), 1)
          .score,
      ).toBe(1.8);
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
        { garmentType: "quarter-zip", season: "Cold", ordinal: 0 },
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

      const [quarterZipPick, hoodiePick] = picks;
      expect(quarterZipPick?.name).not.toBe("Charcoal");
      expect(hoodiePick?.name).toBe("Light Gray");

      // When a higher-ROI sweater claims the single Burgundy accent, both
      // quarter-zip and hoodie spread across distinct contrasting neutrals.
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

      const [sweaterPick, spreadQuarterZip, spreadHoodie] = neutralSpreadPicks;
      expect(sweaterPick?.name).toBe("Burgundy");
      expect(spreadQuarterZip?.name).not.toBe("Charcoal");
      expect(spreadHoodie?.name).not.toBe("Charcoal");
      expect(["Light Gray", "Taupe", "Sage"]).toContain(spreadQuarterZip?.name);
      expect(["Light Gray", "Taupe", "Sage"]).toContain(spreadHoodie?.name);
      expect(spreadQuarterZip?.name).not.toBe(spreadHoodie?.name);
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
      expect(withNavyCoat[0]?.name).toBe("Stone");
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
          "crewneck-tee(Y):Light Gray",
          "crewneck-tee(Y):Sage",
          // #173: Charcoal (canonical dark-neutral) replaces Taupe (common woven neutral).
          "crewneck-tee(Y):Charcoal",
          // #101: teal flannels demote to niche; Burgundy takes the freed tee slot.
          "crewneck-tee(Y):Burgundy",
          "long-sleeve-tee(C):Soft White",
          "henley(C):Plum",
          "ocbd(Y):Dusty Blue",
          "ocbd(Y):Soft White",
          "ocbd(Y):Plum",
          "flannel(C):Burgundy",
          // #101: teal flannels demote to niche; Dusty Blue takes the Pass 4A flannel slot.
          "flannel(C):Dusty Blue",
          "short-sleeve-shirt(W):Light Gray",
          "short-sleeve-shirt(W):Dusty Teal",
          // #92: shortSleeveShirt wears 1.5 -> 1.0 raises warm collared
          // demand to the count cap of 3.
          "short-sleeve-shirt(W):Sage",
          "polo(W):Dusty Blue",
          "polo(W):Dusty Teal",
          "dress-shirt(Y):Soft White",
        ],
        Bottoms: [
          "jeans(Y):Slate Blue",
          "jeans(Y):Charcoal",
          "chinos(Y):Taupe",
          "chinos(Y):Sage",
          "trousers(Y):Charcoal",
          "shorts(W):Light Gray",
          "shorts(W):Taupe",
          "shorts(W):Sage",
          // #116: knit-native Light Gray leads woven-toned lounge pools.
          "lounge-shorts(W):Light Gray",
          "joggers(C):Charcoal",
        ],
        "Dresses & One-Pieces": [],
        "Layers & Outerwear": [
          "hoodie(C):Light Gray",
          "sweater(C):Burgundy",
          "quarter-zip(C):Dusty Teal",
          // #91: Sage demoted below the dark neutrals; jacket/coat hold
          // Slate Blue/Charcoal, so the composite score lands Light Gray.
          "overshirt(C):Light Gray",
          "blazer(Y):Slate Blue",
          "suit(Y):Charcoal",
          "jacket(Y):Slate Blue",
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
          "watch(Y):Dark Brown",
          "sunglasses(Y):Charcoal",
          "tie(Y):Slate Blue",
          "pocket-square(Y):Soft White",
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
          "crewneck-tee(Y):Dusty Blue",
          "crewneck-tee(Y):Light Gray",
          "crewneck-tee(Y):Slate Blue",
          // #173: Charcoal (canonical dark-neutral) replaces Taupe (common woven neutral).
          "crewneck-tee(Y):Charcoal",
          "long-sleeve-tee(C):Soft White",
          "henley(C):Dusty Blue",
          "ocbd(Y):Soft White",
          "flannel(C):Burgundy",
          // #101: teal flannels demote to niche; Light Gray takes the freed flannel slot.
          "flannel(C):Light Gray",
          "short-sleeve-shirt(W):Soft White",
          "short-sleeve-shirt(W):Dusty Teal",
          "polo(W):Sage",
        ],
        Bottoms: [
          "jeans(Y):Slate Blue",
          "jeans(Y):Charcoal",
          "chinos(Y):Taupe",
          "trousers(Y):Charcoal",
          "shorts(W):Light Gray",
          "shorts(W):Sage",
          // #116: knit-native Light Gray leads woven-toned lounge pools.
          "lounge-shorts(W):Light Gray",
          "joggers(C):Charcoal",
        ],
        "Dresses & One-Pieces": [],
        "Layers & Outerwear": [
          // #101: teal flannels demote to niche; cascade reshuffles Layers — Light Gray hoodie, Dusty Teal quarter-zip.
          "hoodie(C):Light Gray",
          "sweater(C):Burgundy",
          "quarter-zip(C):Dusty Teal",
          "overshirt(C):Sage",
          "blazer(Y):Slate Blue",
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
          "watch(Y):Dark Brown",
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
          "crewneck-tee(Y):Olive",
          "crewneck-tee(Y):Chocolate Brown",
          "crewneck-tee(Y):Burgundy",
          "long-sleeve-tee(C):Forest Green",
          // #101: teal henley drops to common; Burgundy takes the freed henley slot.
          "henley(C):Burgundy",
          "ocbd(Y):Chambray Blue",
          "ocbd(Y):Cream",
          // #101: teal flannels demote to niche; the Deep Teal accent moves onto ocbd.
          "ocbd(Y):Deep Teal",
          "flannel(C):Burgundy",
          // #101: teal flannels demote to niche; Rust takes the freed flannel slot.
          "flannel(C):Rust",
          "short-sleeve-shirt(W):Chambray Blue",
          "short-sleeve-shirt(W):Rust",
          "short-sleeve-shirt(W):Taupe",
          "polo(W):Khaki",
          "polo(W):Olive",
          "dress-shirt(Y):Cream",
        ],
        Bottoms: [
          "jeans(Y):Dark Indigo",
          "jeans(Y):Chocolate Brown",
          "chinos(Y):Khaki",
          "chinos(Y):Olive",
          "trousers(Y):Chocolate Brown",
          "shorts(W):Taupe",
          "shorts(W):Forest Green",
          "shorts(W):Khaki",
          // #116: Dark Indigo (dark-blue) leads mid-warm lounge-shorts over the
          // Chocolate Brown dark-neutral that leads joggers.
          "lounge-shorts(W):Dark Indigo",
          "joggers(C):Chocolate Brown",
        ],
        "Dresses & One-Pieces": [],
        "Layers & Outerwear": [
          "hoodie(C):Khaki",
          "sweater(C):Rust",
          // #101: the Deep Teal accent moves from the demoted flannel to quarter-zip.
          "quarter-zip(C):Deep Teal",
          "overshirt(C):Olive",
          "blazer(Y):Dark Indigo",
          "suit(Y):Chocolate Brown",
          "jacket(Y):Taupe",
          "coat(C):Dark Indigo",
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
          "watch(Y):Chocolate Brown",
          "sunglasses(Y):Chocolate Brown",
          "tie(Y):Forest Green",
          "pocket-square(Y):Cream",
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
          "crewneck-tee(Y):Dusty Blue",
          "crewneck-tee(Y):Soft White",
          "long-sleeve-tee(C):Light Gray",
          "tank-top(W):Soft White",
          "knit-top(Y):Dusty Teal",
          "button-down(Y):Soft White",
          "blouse(Y):Sage",
          "turtleneck(C):Dusty Blue",
        ],
        Bottoms: [
          "jeans(Y):Slate Blue",
          "jeans(Y):Charcoal",
          "trousers(Y):Charcoal",
          "shorts(W):Light Gray",
          "shorts(W):Sage",
          // #116: knit-native Light Gray / dark-led Charcoal lounge leads.
          "lounge-shorts(W):Light Gray",
          "joggers(C):Charcoal",
          "leggings(Y):Charcoal",
          "midi-skirt(Y):Taupe",
        ],
        "Dresses & One-Pieces": [
          "day-dress(W):Dusty Blue",
          "work-dress(Y):Light Gray",
        ],
        "Layers & Outerwear": [
          "hoodie(C):Sage",
          "sweater(C):Burgundy",
          "cardigan(Y):Dusty Teal",
          "blazer(Y):Slate Blue",
          "jacket(Y):Taupe",
          "coat(C):Charcoal",
        ],
        Shoes: [
          "sneakers(Y):Soft White",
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
          "watch(Y):Dark Brown",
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
          "crewneck-tee(Y):Chocolate Brown",
          "crewneck-tee(Y):Sky Blue",
          "ocbd(Y):Sky Blue",
          "ocbd(Y):Off-White",
          "ocbd(Y):Burgundy",
          // #92: the third shirt re-runs the warm collared rotation.
          "short-sleeve-shirt(W):Sage",
          "short-sleeve-shirt(W):Terracotta",
          "short-sleeve-shirt(W):Teal",
          "polo(W):Tan",
          "polo(W):Teal",
        ],
        Bottoms: [
          "jeans(Y):Navy",
          "jeans(Y):Chocolate Brown",
          "chinos(Y):Sand",
          "chinos(Y):Tan",
          "trousers(Y):Chocolate Brown",
          "shorts(W):Oatmeal",
          "shorts(W):Sage",
          "shorts(W):Sand",
          // #116: knit-native Oatmeal leads the light-warm lounge pool.
          "lounge-shorts(W):Oatmeal",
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
          "sneakers(Y):Oatmeal",
          "loafers(W):Tan",
          "dress-shoes(Y):Chocolate Brown",
        ],
        Accessories: [
          "belt(Y):Tan",
          "watch(Y):Chocolate Brown",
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
          "crewneck-tee(Y):Pine Green",
          "crewneck-tee(Y):Navy",
          "crewneck-tee(Y):Olive",
          "long-sleeve-tee(C):Olive",
          "long-sleeve-tee(C):Pine Green",
          "tank-top(W):Soft White",
          "tank-top(W):Light Blue",
          "knit-top(Y):Slate Blue",
          "knit-top(Y):Light Blue",
          "button-down(Y):Light Blue",
          "button-down(Y):Soft White",
          "turtleneck(C):Stone",
        ],
        Bottoms: [
          "jeans(Y):Navy",
          "jeans(Y):Charcoal",
          "trousers(Y):Charcoal",
          "shorts(W):Stone",
          "shorts(W):Olive",
          // #116: knit-native Stone leads lounge-shorts; dark-led Charcoal
          // leads joggers/leggings.
          "lounge-shorts(W):Stone",
          "joggers(C):Charcoal",
          "leggings(Y):Charcoal",
        ],
        "Dresses & One-Pieces": [],
        "Layers & Outerwear": [
          "hoodie(C):Stone",
          "sweater(C):Burgundy",
          "cardigan(C):Slate Blue",
          "blazer(Y):Navy",
          "jacket(Y):Stone",
          "coat(C):Navy",
        ],
        Shoes: [
          "sneakers(Y):Soft White",
          "sneakers(Y):Stone",
          "boots(C):Dark Brown",
          "loafers(Y):Dark Brown",
          "sandals(W):Dark Brown",
        ],
        Accessories: [
          "belt(Y):Dark Brown",
          "watch(Y):Dark Brown",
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
          "crewneck-tee(Y):Navy",
          "long-sleeve-tee(C):Light Blue",
          "henley(C):Royal Blue",
          // #93: the cooler Crisp White hex nudges OKLab allocation scores
          // and swaps the first two ocbd slots.
          "ocbd(Y):Crisp White",
          "ocbd(Y):Light Blue",
          // #102: brighter jewel-tone hexes shift OKLab allocation scores and
          // re-run the crisp-cool rotation.
          "ocbd(Y):Royal Blue",
          "ocbd(Y):Pewter",
          // #92: the third shirt claims Burgundy, so Emerald backfills
          // flannel #2 and the shirts re-run their rotation.
          "flannel(C):Burgundy",
          "flannel(C):Emerald",
          "short-sleeve-shirt(W):Pewter",
          // #102: brighter jewel-tone hexes shift OKLab allocation scores and
          // re-run the crisp-cool rotation.
          "short-sleeve-shirt(W):Emerald",
          "short-sleeve-shirt(W):Crisp White",
          "polo(W):Charcoal",
          "polo(W):Emerald",
          "polo(W):Light Gray",
        ],
        Bottoms: [
          "jeans(Y):Navy",
          "jeans(Y):Charcoal",
          "chinos(Y):Pewter",
          "chinos(Y):Slate Blue",
          "trousers(Y):Black",
          "trousers(Y):Navy",
          "shorts(W):Light Gray",
          "shorts(W):Pewter",
          "shorts(W):Slate Blue",
          // #116: knit-native Pewter leads crisp-cool lounge-shorts; the
          // dark-neutral Black still leads joggers.
          "lounge-shorts(W):Pewter",
          "joggers(C):Black",
        ],
        "Dresses & One-Pieces": [],
        "Layers & Outerwear": [
          "hoodie(C):Light Gray",
          // #102: brighter jewel-tone hexes shift OKLab allocation scores and
          // re-run the crisp-cool rotation.
          "sweater(C):Royal Blue",
          "quarter-zip(C):Burgundy",
          "overshirt(C):Slate Blue",
          "blazer(Y):Slate Blue",
          "blazer(Y):Light Gray",
          "jacket(Y):Black",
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
        Accessories: ["belt(Y):Black", "watch(Y):Black", "sunglasses(Y):Black"],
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
          "crewneck-tee(Y):Soft White",
          // #173: Pewter (canonical knit-light-gray) replaces Stone (common woven neutral).
          "crewneck-tee(Y):Pewter",
          "crewneck-tee(Y):Navy",
          "crewneck-tee(Y):Charcoal",
          "long-sleeve-tee(C):Soft White",
          "henley(C):Charcoal",
          "ocbd(Y):Soft White",
          "flannel(C):Crimson",
          "flannel(C):Pewter",
          "short-sleeve-shirt(W):Stone",
          "short-sleeve-shirt(W):Pewter",
          "polo(W):Stone",
        ],
        Bottoms: [
          "jeans(Y):Navy",
          "jeans(Y):Charcoal",
          "chinos(Y):Stone",
          "trousers(Y):Charcoal",
          "shorts(W):Pewter",
          "shorts(W):Stone",
          // #116: knit-native Stone leads lounge-shorts; dark-led Charcoal
          // leads joggers.
          "lounge-shorts(W):Stone",
          "joggers(C):Charcoal",
        ],
        "Dresses & One-Pieces": [],
        "Layers & Outerwear": [
          "hoodie(C):Stone",
          "sweater(C):Electric Blue",
          "quarter-zip(C):Crimson",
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
          "watch(Y):Dark Brown",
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
    "quarter-zip",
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
    it("demotes retail-rare purple accents on flannel and short-sleeve shirts to niche", () => {
      expect(evaluateGarmentColorFit("flannel", plumAccent, 0).tier).toBe(
        "niche",
      );
      expect(
        evaluateGarmentColorFit("short-sleeve-shirt", plumAccent, 0).tier,
      ).toBe("niche");
    });

    it("keeps wine accents canonical on flannel and demotes teal flannels to niche (#101)", () => {
      expect(evaluateGarmentColorFit("flannel", burgundyAccent, 0).tier).toBe(
        "canonical",
      );
      expect(evaluateGarmentColorFit("flannel", dustyTealAccent, 0).tier).toBe(
        "niche",
      );
    });

    it("splits the teal-green family: green flannels stay off niche while teal flannels demote to niche (#101)", () => {
      // Green keeps the "common" family fit in the tier table, but the accent
      // fit table is demotion-only ("common" never demotes the substrate
      // canonical flannel evaluation), so the evaluator pins canonical —
      // pinning both realities per the #89 unsatisfiable-pin posture.
      expect(getAccentHueFitTier("flannel", "Pine Green")).toBe("common");
      expect(evaluateGarmentColorFit("flannel", pineGreenAccent, 0).tier).toBe(
        "canonical",
      );
      // Deep Teal carries the "niche" family fit and demotes.
      expect(evaluateGarmentColorFit("flannel", deepTealAccent, 0).tier).toBe(
        "niche",
      );
      // Short-sleeve shirts and polos stay canonical for both split families.
      expect(
        evaluateGarmentColorFit("short-sleeve-shirt", dustyTealAccent, 0).tier,
      ).toBe("canonical");
      expect(evaluateGarmentColorFit("polo", dustyTealAccent, 0).tier).toBe(
        "canonical",
      );
      // Teal henley carries the "common" family fit, but "common" never
      // demotes the substrate-canonical henley evaluation — both realities pinned.
      expect(getAccentHueFitTier("henley", "Dusty Teal")).toBe("common");
      expect(evaluateGarmentColorFit("henley", dustyTealAccent, 0).tier).toBe(
        "canonical",
      );
    });

    it("keeps pink pastels shoppable on short-sleeve shirts and polos but niche on henleys (#89)", () => {
      expect(
        evaluateGarmentColorFit("short-sleeve-shirt", powderPinkAccent, 0).tier,
      ).not.toBe("niche");
      expect(
        evaluateGarmentColorFit("polo", powderPinkAccent, 0).tier,
      ).not.toBe("niche");
      expect(evaluateGarmentColorFit("henley", powderPinkAccent, 0).tier).toBe(
        "niche",
      );
    });

    it("keeps coral in the pink-rose family, niche on flannel secondary slots (#89)", () => {
      // Ordinal 0 stays forbidden via the frozen CASUAL_EARTH substrate rule
      // (forbidden always wins over the family-tier demotion); the new
      // pink-rose niche tier is what demotes the secondary coral flannel slot.
      expect(evaluateGarmentColorFit("flannel", coralAccent, 0).tier).toBe(
        "forbidden",
      );
      expect(evaluateGarmentColorFit("flannel", coralAccent, 1).tier).toBe(
        "niche",
      );
    });

    it("leaves polo and henley plum placements untouched", () => {
      expect(evaluateGarmentColorFit("polo", plumAccent, 0).tier).not.toBe(
        "niche",
      );
      expect(evaluateGarmentColorFit("henley", plumAccent, 0).tier).not.toBe(
        "niche",
      );
    });

    it("guardrail: knitwear keeps canonical plum accents while crewneck-tee places plum in common (#173)", () => {
      expect(evaluateGarmentColorFit("crewneck-tee", plumAccent, 0).tier).toBe(
        "common",
      );
      expect(evaluateGarmentColorFit("quarter-zip", plumAccent, 0).tier).toBe(
        "canonical",
      );
      expect(evaluateGarmentColorFit("sweater", plumAccent, 0).tier).toBe(
        "canonical",
      );
    });

    it("guardrail: forbidden stays forbidden on flannel for statement swatches", () => {
      expect(
        evaluateGarmentColorFit("flannel", royalBlueStatement, 0).tier,
      ).toBe("forbidden");
    });

    it("exposes the hue-family fit tier only for fit-table garments", () => {
      expect(getAccentHueFitTier("crewneck-tee", "Plum")).toBeUndefined();
      expect(
        getAccentHueFitTier("flannel", "Not A Palette Swatch"),
      ).toBeUndefined();
      expect(getAccentHueFitTier("flannel", "Plum")).toBe(
        evaluateGarmentColorFit("flannel", plumAccent, 0).tier,
      );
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
    it("relocates Plum off retail-rare shirts while keeping it on a keeper silhouette", () => {
      const items = buildLightCoolRichOfficeBizCapsule();

      const retailRareNames = items
        .filter((item) => RETAIL_RARE_SHIRT_TYPES.includes(item.garmentType))
        .map((item) => item.colorName);
      expect(retailRareNames).not.toContain("Plum");

      const keeperNames = items
        .filter((item) => ACCENT_KEEPER_TYPES.includes(item.garmentType))
        .map((item) => item.colorName);
      expect(keeperNames).toContain("Plum");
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
    it("prevents exact d=0.000 and near-duplicate d<0.08 cross-knitwear pairs across sweater, quarter-zip, and cardigan", () => {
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
          garmentType: "quarter-zip",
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
      expect(knits).toHaveLength(3);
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
          item.garmentType === "sweater" ||
          item.garmentType === "quarter-zip" ||
          item.garmentType === "cardigan",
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

    it("never lets non-focal long-sleeve-tee block or penalize focal henley in cold-casual-tops", () => {
      // Minimal light-cool has a single accent (Burgundy). Lock a Burgundy
      // sweater so Pass 4A has 0 remaining accent budget and henley runs in
      // Pass 4B neutrals. Comparing a locked crewneck-tee (poolId: null) vs a
      // locked long-sleeve-tee (poolId: "cold-casual-tops") in the same base-top
      // color keeps zone/global saturation identical; henley must pick the
      // exact same swatch in both runs.
      const palette = resolvePalette("light-cool", "minimal");
      const baseSlots: CoachSlotRequest[] = [
        {
          garmentType: "jeans",
          season: "Year-Round",
          ordinal: 0,
          poolId: null,
        },
        {
          garmentType: "henley",
          season: "Cold",
          ordinal: 0,
          poolId: "cold-casual-tops",
        },
      ];
      const lockedSweater = makeLockedItem(
        "light-cool",
        "sweater",
        "Burgundy",
        "Cold",
        "Owned",
      );
      const lockedCrewneck = makeLockedItem(
        "light-cool",
        "crewneck-tee",
        "Soft White",
        "Year-Round",
        "Owned",
      );
      const lockedLongSleeve = makeLockedItem(
        "light-cool",
        "long-sleeve-tee",
        "Soft White",
        "Cold",
        "Owned",
      );

      const withCrewneck = allocateWardrobeColors({
        palette,
        routine: DEFAULT_STARTER_ROUTINE,
        colorAppetite: "minimal",
        track: "menswear",
        slotsToFill: baseSlots,
        lockedItems: [lockedSweater, lockedCrewneck],
      });
      const withLongSleeve = allocateWardrobeColors({
        palette,
        routine: DEFAULT_STARTER_ROUTINE,
        colorAppetite: "minimal",
        track: "menswear",
        slotsToFill: baseSlots,
        lockedItems: [lockedSweater, lockedLongSleeve],
      });

      expect(withLongSleeve[1]?.name).toBe(withCrewneck[1]?.name);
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
      // #116: the anchor-role gate is intentionally gone — the observed pool
      // is the top-3 non-accent, non-forbidden swatches ranked knit-native
      // light neutrals first (light-cool: Charcoal, Light Gray, Slate Blue;
      // woven Taupe demotes to common and drops out).
      const poolNames = new Set(["Charcoal", "Light Gray", "Slate Blue"]);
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
        makeLockedItem("light-cool", "ocbd", "Taupe", "Year-Round"),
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

  it("ranks knit-native Light Gray into cool lounge pools and demotes woven Taupe (light-cool & deep-cool)", () => {
    for (const paletteId of ["light-cool", "deep-cool"] as const) {
      const items = seededLoungeItems(paletteId, "balanced", "menswear");
      const colors = items.map((item) => item.colorName);
      expect(colors).toContain("Light Gray");
      expect(colors).not.toContain("Taupe");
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
    // Khaki wins the woven common fill over Camel by palette index.
    expect(colors.map((swatch) => swatch.name)).toEqual([
      "Chocolate Brown",
      "Navy",
      "Khaki",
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

  it("aligns getCoachGarmentRotation top-3 with the observed seeded lounge order (light-cool)", () => {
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
      });
      expect(rotation.slice(0, 3).map((swatch) => swatch.name)).toEqual(
        seededOrder,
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
    for (const color of eightTees) {
      expect(["Taupe", "Plum", "Dusty Teal", "Dark Brown"]).not.toContain(
        color,
      );
      const swatch = getSwatch("light-cool", color);
      expect(evaluateGarmentColorFit("crewneck-tee", swatch, 2).tier).toBe(
        "canonical",
      );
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
    expect(Math.max(...counts.values())).toBeLessThanOrEqual(3);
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
      ["sweater", "flannel", "quarter-zip", "overshirt"].includes(
        item.garmentType,
      ),
    );
    expect(coldLayers).toEqual([]);
    const teeColors = new Set(
      items
        .filter((item) => item.garmentType === "crewneck-tee")
        .map((item) => item.colorName),
    );
    expect(teeColors.has("Plum")).toBe(true);
    expect(teeColors.has("Dusty Teal")).toBe(true);
    expect(teeColors.has("Burgundy")).toBe(true);
  });

  it("keeps strict -2000 non-duplication on focal garments even when all canonical swatches are placed", () => {
    const palette = resolvePalette("light-cool", "rich");
    const focalCases: readonly {
      readonly garmentType: GarmentType;
      readonly swatchName: string;
    }[] = [
      { garmentType: "sweater", swatchName: "Charcoal" },
      { garmentType: "flannel", swatchName: "Slate Blue" },
      { garmentType: "jacket", swatchName: "Taupe" },
      { garmentType: "chinos", swatchName: "Taupe" },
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
      { garmentType: "quarter-zip", season: "Cold", ordinal: 0 },
      { garmentType: "overshirt", season: "Cold", ordinal: 0 },
      { garmentType: "short-sleeve-shirt", season: "Warm", ordinal: 0 },
      { garmentType: "polo", season: "Warm", ordinal: 0 },
      { garmentType: "crewneck-tee", season: "Year-Round", ordinal: 0 },
      { garmentType: "crewneck-tee", season: "Year-Round", ordinal: 1 },
      { garmentType: "crewneck-tee", season: "Year-Round", ordinal: 2 },
      { garmentType: "long-sleeve-tee", season: "Cold", ordinal: 0 },
    ];
    // 12 total non-lounge clothing items -> rawBudget = Math.round(12 * 0.28) = 3,
    // maxPerAccent = Math.ceil(3 / 3) = 1. With 1 locked Owned Burgundy item,
    // Burgundy is already at cap (1) while Plum and Dusty Teal still get cap 1.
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
    expect(pickedNames).toContain("Plum");
    expect(pickedNames).toContain("Dusty Teal");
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
  );
  const oliveAnchor = getSwatch("mid-cool", "Olive");
  const oliveAccent: ColorSwatch = { ...oliveAnchor, role: "accent" };

  it("demotes jeans + Soft White at ordinal 0 via styling overlay while keeping retail common", () => {
    expect(evaluateRetailAvailability("jeans", "Soft White")).toBe("common");
    expect(evaluateGarmentStyling("jeans", softWhite, 0)).toEqual({
      tier: "niche",
      score: -0.8,
      subTier: 4,
    });
    expect(evaluateGarmentStyling("jeans", softWhite, 2)).toEqual({
      score: 1.3,
      subTier: 4,
    });
    expect(evaluateGarmentColorFit("jeans", softWhite, 0)).toEqual({
      tier: "niche",
      retailTier: "common",
      score: -0.8,
      subTier: 4,
    });
    expect(evaluateGarmentColorFit("jeans", softWhite, 2)).toEqual({
      tier: "common",
      retailTier: "common",
      score: 1.3,
      subTier: 4,
    });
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

  it("separates retail canonical loafers + Sand (casual earth suede forbidden at ord 0) from calfskin Dark Brown", () => {
    expect(evaluateRetailAvailability("loafers", "Sand")).toBe("canonical");
    expect(evaluateGarmentStyling("loafers", sand, 0)).toEqual({
      tier: "forbidden",
      subTier: 0,
    });
    expect(evaluateGarmentColorFit("loafers", sand, 0)).toEqual({
      tier: "forbidden",
      retailTier: "canonical",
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

  it("blocks watch + Charcoal at ordinal 0 in styling while scoring canonical 1.6 at ordinal 1", () => {
    expect(evaluateRetailAvailability("watch", "Charcoal")).toBe("canonical");
    expect(evaluateGarmentStyling("watch", charcoal, 0)).toEqual({
      tier: "forbidden",
      subTier: 0,
    });
    expect(evaluateGarmentStyling("watch", charcoal, 1)).toEqual({
      subTier: 0,
    });
    expect(evaluateGarmentColorFit("watch", charcoal, 0)).toEqual({
      tier: "forbidden",
      retailTier: "canonical",
      score: Number.NEGATIVE_INFINITY,
      subTier: 0,
    });
    expect(evaluateGarmentColorFit("watch", charcoal, 1)).toEqual({
      tier: "canonical",
      retailTier: "canonical",
      score: 1.6,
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

  it("composes flannel accentHueFit retail niche with casualEarth styling veto on Coral and Plum", () => {
    expect(getAccentHueFitTier("flannel", "Coral")).toBe("niche");
    expect(evaluateRetailAvailability("flannel", "Coral")).toBe("niche");
    expect(evaluateGarmentStyling("flannel", coral, 0)).toEqual({
      tier: "forbidden",
      subTier: 2,
    });
    expect(evaluateGarmentStyling("flannel", coral, 1)).toEqual({
      subTier: 2,
    });
    expect(evaluateGarmentColorFit("flannel", coral, 0)).toEqual({
      tier: "forbidden",
      retailTier: "niche",
      score: Number.NEGATIVE_INFINITY,
      subTier: 2,
    });
    expect(evaluateGarmentColorFit("flannel", coral, 1)).toEqual({
      tier: "niche",
      retailTier: "niche",
      score: -1.0,
      subTier: 2,
    });

    expect(getAccentHueFitTier("flannel", "Plum")).toBe("niche");
    expect(evaluateRetailAvailability("flannel", "Plum")).toBe("niche");
    expect(evaluateGarmentStyling("flannel", plum, 0)).toEqual({
      subTier: 2,
    });
    expect(evaluateGarmentColorFit("flannel", plum, 0)).toEqual({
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

  it("forbids Soft White on chinos and blazer in styling while retail availability stays common", () => {
    expect(evaluateRetailAvailability("chinos", "Soft White")).toBe("common");
    expect(evaluateGarmentStyling("chinos", softWhite, 0)).toEqual({
      tier: "forbidden",
      subTier: 0,
    });
    expect(evaluateGarmentColorFit("chinos", softWhite, 0)).toEqual({
      tier: "forbidden",
      retailTier: "common",
      score: Number.NEGATIVE_INFINITY,
      subTier: 0,
    });

    expect(evaluateRetailAvailability("blazer", "Soft White")).toBe("common");
    expect(evaluateGarmentStyling("blazer", softWhite, 0)).toEqual({
      tier: "forbidden",
      subTier: 0,
    });
    expect(evaluateGarmentColorFit("blazer", softWhite, 0)).toEqual({
      tier: "forbidden",
      retailTier: "common",
      score: Number.NEGATIVE_INFINITY,
      subTier: 0,
    });
  });

  it("forbids overshirt + Soft White at ordinal 0 (outside orderedLeads) and admits retail niche (-0.8) at ordinal 1", () => {
    expect(evaluateRetailAvailability("overshirt", "Soft White")).toBe("niche");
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
      retailTier: "niche",
      score: Number.NEGATIVE_INFINITY,
      subTier: 0,
    });
    expect(evaluateGarmentColorFit("overshirt", softWhite, 1)).toEqual({
      tier: "niche",
      retailTier: "niche",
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
      const composed = evaluateGarmentColorFit(
        garmentType,
        swatch,
        ordinal,
        palette,
      );
      const styling = evaluateGarmentStyling(
        garmentType,
        swatch,
        ordinal,
        palette,
      );
      expect(composed.retailTier).toBe(
        evaluateRetailAvailability(garmentType, swatch.name),
      );
      expect(composed.subTier).toBe(styling.subTier);
    }
  });
});
