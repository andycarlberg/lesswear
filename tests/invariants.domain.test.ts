import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { cleanup } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import {
  ACCENT_HUE_FAMILY_BY_NAME,
  type AccentHueFamily,
  BRIGHT_POP_CATEGORY_ORDER,
  CARRY_AND_EVENING_ACCESSORY_TYPES,
  CASUAL_EARTH_SUEDE_NAMES,
  CASUAL_EARTH_NAMES as COACH_CASUAL_EARTH_NAMES,
  CASUAL_TEXTILE_BELT_NAMES as COACH_CASUAL_TEXTILE_BELT_NAMES,
  PASTEL_SWATCH_NAMES as COACH_PASTEL_SWATCH_NAMES,
  SUEDE_BELT_NAMES as COACH_SUEDE_BELT_NAMES,
  SUEDE_NEUTRAL_NAMES as COACH_SUEDE_NEUTRAL_NAMES,
  SUNGLASSES_FRAME_NAMES as COACH_SUNGLASSES_FRAME_NAMES,
  WATCH_CASUAL_STRAP_NAMES as COACH_WATCH_CASUAL_STRAP_NAMES,
  WATCH_METAL_BRACELET_NAMES as COACH_WATCH_METAL_BRACELET_NAMES,
  WATCH_STRAP_ALLOWED_NAMES as COACH_WATCH_STRAP_ALLOWED_NAMES,
  WATCH_SUEDE_STRAP_NAMES as COACH_WATCH_SUEDE_STRAP_NAMES,
  CORE_CALFSKIN_LEATHER_NAMES,
  DARK_BLUE_ANCHOR_NAMES,
  DARK_NEUTRAL_FABRIC_NAMES,
  EARTH_GREEN_TWILL_NAMES,
  FLAGSHIP_OVERCOAT_LEAD_TYPES,
  FORMAL_ACCESSORY_TYPES,
  FORMAL_SAFE_ACCENT_NAMES,
  LIGHT_MID_TWILL_NEUTRAL_NAMES,
  LOUNGE_BOTTOM_TYPES,
  NAVY_TRIAD_TYPES,
  OXBLOOD_SECONDARY_ALLOWED_TYPES,
  PASS_1_ORDERED_TYPES,
  PASS_1_PRIMARY_BOTTOM_TYPES,
  PASS_2_ORDERED_TYPES,
  PASS_3_ORDERED_TYPES,
  PASS_4B_EXEMPT_UTILITY_TOP_TYPES,
  PASS_4B_ORDERED_TYPES,
  PASS_5_ACCENT_ELIGIBLE_TYPES,
  PASS_5_ALWAYS_ACCENT_TYPES,
  PASS_5_ORDERED_TYPES,
  PURE_LEATHER_BROWN_NAMES,
  SOFT_SHOE_TYPES,
  STRICT_LEATHER_NAMES,
  VIVID_ELIGIBLE_GARMENT_TYPES,
  WHITE_SWATCH_NAMES,
} from "../src/data/garmentCoaching";
import {
  CORE_BOTTOM_GARMENT_TYPES,
  DEFAULT_FINISH_LABELS,
  ELIGIBLE_FINISHES_BY_GARMENT_TYPE,
  FINISH_AFFINITY_BY_SWATCH_NAME,
  FINISH_AFFINITY_OVERRIDES_BY_GARMENT_TYPE,
  FINISH_LABEL_BY_GARMENT_TYPE,
  FOOTWEAR_FIRST_FORBIDDEN_NAMES as MATERIAL_FOOTWEAR_FIRST_FORBIDDEN_NAMES,
  LEATHER_TONE_NAMES as MATERIAL_LEATHER_TONE_NAMES,
  type MaterialFinish,
  MULTI_FINISH_OPTIONS_BY_GARMENT_TYPE,
} from "../src/data/garmentMaterials";
import { FINISH_GARMENT_DRESS_TIERS } from "../src/data/garmentPurpose";
import {
  type GarmentShoppabilityProfile,
  type RetailAvailabilityMatcher,
  type RetailAvailabilityTier,
  type RetailMaterialTrait,
  SHOPPABILITY_PROFILES_BY_GARMENT_TYPE,
} from "../src/data/garmentShoppability";
import {
  CANONICAL_LEADS_BY_GARMENT_TYPE,
  type GarmentStylingTier,
  STYLING_PROFILES_BY_GARMENT_TYPE,
  type StylingMatcher,
  type StylingSwatchTrait,
} from "../src/data/garmentStyling";
import {
  ACCENT_COUNT_BY_APPETITE,
  DEFAULT_COLOR_APPETITE,
  DEFAULT_PALETTE_ID,
  PALETTE_DEFINITIONS,
  PALETTE_DEFINITIONS_BY_ID,
  TARGET_ACCENT_RATIO_BY_APPETITE,
} from "../src/data/palettes";
import {
  CLIMATE_OPTION_BY_VALUE,
  DEFAULT_STARTER_ROUTINE,
  DRESS_TIER_HINTS_BY_TRACK,
  DRESS_TIER_LABEL_BY_TIER,
  TIER_COVERAGE_OPTION_BY_VALUE,
} from "../src/data/routineOptions";
import {
  GARMENT_POOLS_BY_TRACK,
  MAX_LOUNGE_BOTTOM_POOL,
  MAX_LOUNGE_SHORTS,
  MAX_MENSWEAR_JOGGERS,
  POOL_CATEGORY_BY_ID,
  SNEAKER_ROTATION_THRESHOLD_DAYS,
  TIE_DAYS_PER_ROTATION,
  WEARS_PER_WASH,
} from "../src/data/scheduleSizingTables";
import {
  CO_WEARABLE_ZONE_PAIRS,
  FOCAL_MULTIPLIER_BY_GARMENT_TYPE,
  GARMENT_ZONE_BY_TYPE,
  NEAR_FACE_GARMENT_TYPES,
  type OutfitZone,
  SIBLING_DISTINCTNESS_EXEMPT_TYPES,
  SIBLING_DISTINCTNESS_FOCAL_TYPES,
  SOCIAL_TIER_WEIGHT,
} from "../src/data/silhouetteCoachingTables";
import {
  GENDER_NEUTRAL_TEMPLATES,
  MENSWEAR_TEMPLATES,
  STARTER_TEMPLATES_BY_TRACK,
  WOMENSWEAR_TEMPLATES,
} from "../src/data/starterCapsule";
import {
  COLOR_LANE_BY_RETAIL_FAMILY,
  COLOR_LANES,
  FINISH_RACK_CUE_TEMPLATE_BY_DOMAIN,
  MATERIAL_DOMAINS,
  RETAIL_COLOR_FAMILIES,
  SWATCH_CATALOG,
  SWATCH_CATALOG_LIST,
  SWATCH_RACK_CUE_OVERRIDES,
  WHITE_MATTE_FALLBACK_CUE_BY_DOMAIN,
} from "../src/data/swatchCatalog";
import { normalizeHex } from "../src/lib/color";
import { getGarmentDressTiers } from "../src/lib/garmentPurpose";
import { GARMENT_TYPES_BY_CATEGORY } from "../src/lib/itemPayload";
import {
  buildItemSearchUrl,
  getSearchEngineLabel,
  SEARCH_ENGINE_OPTIONS,
} from "../src/lib/itemSearch";
import {
  clearOnboardingDraft,
  ONBOARDING_DRAFT_RESET_KEY,
} from "../src/lib/onboardingDraft";
import {
  DEFAULT_PALETTE_HARMONY,
  DEFAULT_PALETTE_VIBRANCY,
  resolvePaletteTuning,
} from "../src/lib/paletteTuning";
import { planSeedDrift, type SeedDriftItem } from "../src/lib/seedDrift";
import {
  areZonesCoWearable,
  buildSeededCloset,
  buildStarterCapsule,
  computeScheduleDemand,
  computeStarterCounts,
  evaluateRetailAvailability,
  type FunctionalPoolId,
  findGarmentMaterialSwatch,
  getActiveCoachPools,
  getFinishRackCueTemplate,
  getFocalMultiplier,
  getGarmentFinishLabel,
  getGarmentMaterialDomain,
  getGarmentMaterialSwatches,
  getGarmentPoolId,
  getGarmentPools,
  getMultiFinishOptionsForGarment,
  getPalette,
  getStarterTemplates,
  getSwatchFinishAffinities,
  getSwatchFinishAffinitiesForGarment,
  getWhiteMatteFallbackCue,
  isFootwearLeadAllowed,
  isSeededItemId,
  isSockGarmentType,
  isValidExplicitFinish,
  PALETTES,
  PALETTES_BY_ID,
  resolveEffectiveGarmentFinish,
  resolvePalette,
  resolveShoppabilityProfile,
  selectCoachSilhouettes,
  summarizeStarterCapsule,
} from "../src/lib/seeding";
import { getStarterSlotOrdinal } from "../src/lib/wardrobeOrder";
import {
  type Category,
  CLIMATES,
  COLOR_APPETITES,
  DEFAULT_WARDROBE_TRACK,
  DRESS_TIERS,
  type DressTier,
  GARMENT_CATEGORIES,
  GARMENT_CATEGORY_BY_TYPE,
  GARMENT_LABEL_BY_TYPE,
  GARMENT_TRACKS_BY_TYPE,
  GARMENT_TYPES,
  type GarmentType,
  MATERIAL_FINISHES,
  PALETTE_HARMONIES,
  PALETTE_IDS,
  PALETTE_VIBRANCIES,
  type PaletteId,
  type ReferenceProfile,
  SEARCH_ENGINES,
  type StarterRoutine,
  TIER_COVERAGES,
  WARDROBE_TRACKS,
  type WardrobeTrack,
} from "../src/types/wardrobe";
import {
  CASUAL_EARTH_NAMES,
  CASUAL_TEXTILE_BELT_NAMES,
  COLD_MID_LAYER_TYPES,
  CORE_BOTTOM_TYPES,
  FOCAL_SIBLING_TYPES,
  FOOTWEAR_FIRST_FORBIDDEN,
  FOOTWEAR_TYPES,
  LEATHER_TONE_NAMES,
  PASTEL_SWATCH_NAMES,
  SUEDE_BELT_NAMES,
  SUEDE_NEUTRAL_NAMES,
  SUNGLASSES_FRAME_NAMES,
  WATCH_CASUAL_STRAP_NAMES,
  WATCH_METAL_BRACELET_NAMES,
  WATCH_STRAP_ALLOWED_NAMES,
  WATCH_SUEDE_STRAP_NAMES,
} from "./helpers/capsuleFixtures";

const ROOT_DIR = resolve(".");
const SRC_DIR = join(ROOT_DIR, "src");

afterEach(() => {
  cleanup();
  clearOnboardingDraft();
  window.localStorage.removeItem(ONBOARDING_DRAFT_RESET_KEY);
});

describe("domain invariants", () => {
  it("defines 56 unique garment types mapped to valid categories, labels, and wardrobe tracks", () => {
    expect(GARMENT_TYPES).toHaveLength(56);
    expect(new Set(GARMENT_TYPES).size).toBe(56);

    const validCategories = new Set<string>(GARMENT_CATEGORIES);
    const validTracks = new Set<string>(WARDROBE_TRACKS);
    for (const type of GARMENT_TYPES) {
      expect(validCategories.has(GARMENT_CATEGORY_BY_TYPE[type])).toBe(true);
      expect(GARMENT_LABEL_BY_TYPE[type].trim().length).toBeGreaterThan(0);

      const tracks = GARMENT_TRACKS_BY_TYPE[type];
      expect(tracks.length).toBeGreaterThan(0);
      expect(new Set(tracks).size).toBe(tracks.length);
      for (const track of tracks) {
        expect(validTracks.has(track)).toBe(true);
      }
    }
  });

  it("maps every garment type to a unique display label", () => {
    const labels = GARMENT_TYPES.map((type) =>
      GARMENT_LABEL_BY_TYPE[type].trim(),
    );
    expect(new Set(labels).size).toBe(GARMENT_TYPES.length);
  });

  it("pins Issue #201 consolidated silhouette and pool taxonomy", () => {
    const garmentTypeSet = new Set<string>(GARMENT_TYPES);
    expect(garmentTypeSet.has("henley")).toBe(false);
    expect(garmentTypeSet.has("quarter-zip")).toBe(false);
    expect(garmentTypeSet.has("ocbd")).toBe(false);

    expect(GARMENT_TRACKS_BY_TYPE["button-down"]).toEqual([
      "menswear",
      "womenswear",
      "gender-neutral",
    ]);

    expect(Object.hasOwn(POOL_CATEGORY_BY_ID, "cold-casual-tops")).toBe(false);
  });

  it("pins the two canonical category orders and their deliberate disagreement (#137 reflect)", () => {
    // Issue #137: a wave-1 oracle asserted the category lists concatenated
    // in GARMENT_CATEGORIES order equal GARMENT_TYPES — unsatisfiable,
    // because the two enums carry deliberately different canonical orders.
    // GARMENT_CATEGORIES is the UI/default order (WardrobeView grid
    // sections, ItemDetailSheet category tabs, createDraft's default
    // category); GARMENT_TYPES is the type-ordinal order (wardrobeOrder
    // type ranks, planRoutineSync's silhouette sort). Reordering either is
    // a conscious decision, never a harmonization drive-by.
    expect(GARMENT_CATEGORIES[0]).toBe("Base Tops");

    // First-appearance category order inside GARMENT_TYPES — what the
    // GARMENT_TYPES_BY_CATEGORY record keys mirror (Bottoms lead, jeans at
    // type rank 0).
    const typeGroupOrder: Category[] = [];
    for (const type of GARMENT_TYPES) {
      const category = GARMENT_CATEGORY_BY_TYPE[type];
      if (!typeGroupOrder.includes(category)) {
        typeGroupOrder.push(category);
      }
    }
    expect(typeGroupOrder).toEqual([
      "Bottoms",
      "Dresses & One-Pieces",
      "Shoes",
      "Base Tops",
      "Layers & Outerwear",
      "Accessories",
    ]);
    expect(Object.keys(GARMENT_TYPES_BY_CATEGORY)).toEqual(typeGroupOrder);
    // The disagreement is the contract: harmonizing either enum into the
    // other silently reshuffles grid sections, the add-item default
    // category, sync mint order, and capsule-priority type ranks.
    expect(typeGroupOrder).not.toEqual([...GARMENT_CATEGORIES]);
  });

  it("maps DRESS_TIER_LABEL_BY_TIER cleanly to DRESS_TIERS and keeps VIVID_ELIGIBLE_GARMENT_TYPES valid", () => {
    expect(new Set(DRESS_TIERS).size).toBe(DRESS_TIERS.length);
    expect(Object.keys(DRESS_TIER_LABEL_BY_TIER)).toEqual([...DRESS_TIERS]);
    expect(Object.keys(TIER_COVERAGE_OPTION_BY_VALUE)).toEqual([
      ...TIER_COVERAGES,
    ]);
    expect(Object.keys(CLIMATE_OPTION_BY_VALUE)).toEqual([...CLIMATES]);

    const validGarmentTypes = new Set<string>(GARMENT_TYPES);
    for (const garmentType of VIVID_ELIGIBLE_GARMENT_TYPES) {
      expect(validGarmentTypes.has(garmentType)).toBe(true);
    }
    for (const formalType of [
      "suit",
      "dress-shirt",
      "oxfords",
      "tie",
      "pocket-square",
      "formal-dress",
      "work-dress",
      "heels",
      "clutch",
    ] as const) {
      expect(VIVID_ELIGIBLE_GARMENT_TYPES.has(formalType)).toBe(false);
    }
    // #90: jackets are the capsule's primary outer shell — never vivid-eligible
    expect(VIVID_ELIGIBLE_GARMENT_TYPES.has("jacket")).toBe(false);
  });

  it("aligns dress tier options, starter templates, and garment pools cleanly across all 3 wardrobe tracks", () => {
    for (const track of WARDROBE_TRACKS) {
      const tierHints = DRESS_TIER_HINTS_BY_TRACK[track];
      expect(Object.keys(tierHints)).toEqual([...DRESS_TIERS]);
      for (const tier of DRESS_TIERS) {
        expect(DRESS_TIER_LABEL_BY_TIER[tier].trim().length).toBeGreaterThan(0);
        expect(tierHints[tier].trim().length).toBeGreaterThan(0);
      }

      const templates = getStarterTemplates(track);
      expect(templates.length).toBeGreaterThan(0);
      const templateTypes = new Set<GarmentType>();
      const slotKeys = new Set<string>();
      for (const template of templates) {
        expect(GARMENT_TRACKS_BY_TYPE[template.garmentType]).toContain(track);
        expect(templateTypes.has(template.garmentType)).toBe(false);
        templateTypes.add(template.garmentType);
        expect(slotKeys.has(template.slotKey)).toBe(false);
        slotKeys.add(template.slotKey);
      }

      const pools = getGarmentPools(track);
      const poolIds = new Set<string>();
      const pooledTypes = new Set<GarmentType>();
      for (const pool of pools) {
        expect(poolIds.has(pool.id)).toBe(false);
        poolIds.add(pool.id);
        expect(pool.types.length).toBeGreaterThan(0);
        for (const garmentType of pool.types) {
          expect(GARMENT_TRACKS_BY_TYPE[garmentType]).toContain(track);
          expect(templateTypes.has(garmentType)).toBe(true);
          expect(pooledTypes.has(garmentType)).toBe(false);
          pooledTypes.add(garmentType);
        }
      }
    }
  });

  it("keeps summarizeStarterCapsule, computeStarterCounts, selectCoachSilhouettes, and getGarmentPools aligned across all tracks, climates, and routines (#80 reflect)", () => {
    const EXPECTED_POOL_CATEGORY: Readonly<Record<FunctionalPoolId, string>> = {
      knitwear: "Layers & Outerwear",
      "lounge-bottoms": "Bottoms",
      "casual-fleece": "Layers & Outerwear",
    };
    expect(POOL_CATEGORY_BY_ID).toEqual(EXPECTED_POOL_CATEGORY);

    const emptyCoverage: StarterRoutine["coverage"] = {
      lounge: "never",
      everyday: "never",
      "smart-casual": "never",
      "business-casual": "never",
      formal: "never",
    };
    const allMaxCoverage: StarterRoutine["coverage"] = {
      lounge: "2-weeks",
      everyday: "2-weeks",
      "smart-casual": "2-weeks",
      "business-casual": "2-weeks",
      formal: "2-weeks",
    };
    const violations: string[] = [];

    for (const track of WARDROBE_TRACKS) {
      const pools = getGarmentPools(track);
      const poolTypesById = new Map<FunctionalPoolId, ReadonlySet<GarmentType>>(
        pools.map((pool) => [pool.id, new Set(pool.types)]),
      );

      for (const climate of CLIMATES) {
        const routines: StarterRoutine[] = [
          { coverage: allMaxCoverage, climate },
        ];
        for (const baseCoverage of [
          DEFAULT_STARTER_ROUTINE.coverage,
          emptyCoverage,
        ]) {
          for (const tier of DRESS_TIERS) {
            for (const coverage of TIER_COVERAGES) {
              routines.push({
                coverage: { ...baseCoverage, [tier]: coverage },
                climate,
              });
            }
          }
        }

        for (const routine of routines) {
          const demand = computeScheduleDemand(routine, track);
          const counts = computeStarterCounts(routine, track);
          const coachCounts = selectCoachSilhouettes(demand, routine, track);
          const summary = summarizeStarterCapsule(routine, track);

          if (JSON.stringify(counts) !== JSON.stringify(coachCounts)) {
            violations.push(
              `${track}/${climate}: computeStarterCounts diverged from selectCoachSilhouettes`,
            );
          }

          let total = 0;
          for (const category of GARMENT_CATEGORIES) {
            const catCount = GARMENT_TYPES.filter(
              (type) => GARMENT_CATEGORY_BY_TYPE[type] === category,
            ).reduce((sum, type) => sum + counts[type], 0);
            total += catCount;
            if (catCount !== summary.byCategory[category]) {
              violations.push(
                `${track}/${climate} ${category}: counted ${catCount} vs summary ${summary.byCategory[category]}`,
              );
            }
          }
          if (total !== summary.total) {
            violations.push(
              `${track}/${climate}: counted total ${total} vs summary ${summary.total}`,
            );
          }

          for (const [poolId, poolTotal] of Object.entries(
            demand.poolTotals,
          ) as [FunctionalPoolId, number][]) {
            const allowedTypes = poolTypesById.get(poolId);
            if (poolTotal > 0 && (!allowedTypes || allowedTypes.size === 0)) {
              violations.push(
                `${track}/${climate}: poolTotals.${poolId}=${poolTotal} missing in getGarmentPools`,
              );
              continue;
            }
            if (!allowedTypes) {
              continue;
            }
            let allocatedDelta = 0;
            for (const type of allowedTypes) {
              const expectedCategory = EXPECTED_POOL_CATEGORY[poolId];
              if (
                POOL_CATEGORY_BY_ID[poolId] !== expectedCategory ||
                GARMENT_CATEGORY_BY_TYPE[type] !== expectedCategory
              ) {
                violations.push(
                  `${track}: pool ${poolId} type ${type} category mismatch`,
                );
              }
              if (demand.fixedCounts[type] !== 0) {
                violations.push(
                  `${track}/${climate}: pooled type ${type} must have fixedCounts=0, got ${demand.fixedCounts[type]}`,
                );
              }
              allocatedDelta += counts[type] - demand.fixedCounts[type];
            }
            if (allocatedDelta !== poolTotal) {
              violations.push(
                `${track}/${climate}: pool ${poolId} allocated ${allocatedDelta} vs poolTotal ${poolTotal}`,
              );
            }
          }
        }
      }
    }

    expect(violations, violations.join("\n")).toEqual([]);
  });

  it("unifies getActiveCoachPools and getGarmentPoolId under GARMENT_POOLS_BY_TRACK across tracks, climates, and representative routines (#78)", () => {
    const representativeCoverages: readonly {
      readonly label: string;
      readonly coverage: StarterRoutine["coverage"];
    }[] = [
      {
        label: "default",
        coverage: DEFAULT_STARTER_ROUTINE.coverage,
      },
      {
        label: "business-casual-active",
        coverage: {
          lounge: "never",
          everyday: "1-2-days",
          "smart-casual": "1-2-days",
          "business-casual": "3-5-days",
          formal: "never",
        },
      },
      {
        label: "heavy-everyday-smart-casual",
        coverage: {
          lounge: "1-2-days",
          everyday: "7-10-days",
          "smart-casual": "3-5-days",
          "business-casual": "never",
          formal: "never",
        },
      },
    ];

    const violations: string[] = [];

    for (const track of WARDROBE_TRACKS) {
      const trackPools = GARMENT_POOLS_BY_TRACK[track];
      const trackPoolTypesById = new Map<
        FunctionalPoolId,
        ReadonlySet<GarmentType>
      >(trackPools.map((pool) => [pool.id, new Set<GarmentType>(pool.types)]));

      const trackPoolOrderById = new Map<
        FunctionalPoolId,
        readonly GarmentType[]
      >(trackPools.map((pool) => [pool.id, pool.types]));

      for (const garmentType of GARMENT_TYPES) {
        const expectedPoolId =
          trackPools.find((pool) =>
            (pool.types as readonly GarmentType[]).includes(garmentType),
          )?.id ?? null;
        const actualPoolId = getGarmentPoolId(garmentType, track);
        if (actualPoolId !== expectedPoolId) {
          violations.push(
            `${track} / ${garmentType}: getGarmentPoolId returned ${String(actualPoolId)} vs GARMENT_POOLS_BY_TRACK ${String(expectedPoolId)}`,
          );
        }
      }

      for (const climate of CLIMATES) {
        for (const { label, coverage } of representativeCoverages) {
          const routine: StarterRoutine = { coverage, climate };
          const activePools = getActiveCoachPools(routine, track);
          const seenPoolIds = new Set<FunctionalPoolId>();

          for (const activePool of activePools) {
            if (seenPoolIds.has(activePool.id)) {
              violations.push(
                `${track}/${climate}/${label}: duplicate active pool ${activePool.id}`,
              );
            }
            seenPoolIds.add(activePool.id);

            const canonicalTypes = trackPoolTypesById.get(activePool.id);
            if (!canonicalTypes) {
              violations.push(
                `${track}/${climate}/${label}: active pool ${activePool.id} missing from GARMENT_POOLS_BY_TRACK[${track}]`,
              );
              continue;
            }
            const canonicalOrder = trackPoolOrderById.get(activePool.id);
            if (
              activePool.id === "casual-fleece" &&
              canonicalOrder &&
              activePool.types.join("|") !== canonicalOrder.join("|")
            ) {
              violations.push(
                `${track}/${climate}/${label}: active pool casual-fleece reordered/filtered to [${activePool.types.join(", ")}] vs canonical [${canonicalOrder.join(", ")}]`,
              );
            }
            if (activePool.types.length === 0) {
              violations.push(
                `${track}/${climate}/${label}: active pool ${activePool.id} has empty types`,
              );
            }
            const seenTypes = new Set<GarmentType>();
            for (const type of activePool.types) {
              if (seenTypes.has(type)) {
                violations.push(
                  `${track}/${climate}/${label}: active pool ${activePool.id} returned duplicate type ${type}`,
                );
              }
              seenTypes.add(type);
              if (!canonicalTypes.has(type)) {
                violations.push(
                  `${track}/${climate}/${label}: active pool ${activePool.id} returned ${type} outside GARMENT_POOLS_BY_TRACK[${track}]`,
                );
              }
            }
          }
          if (seenPoolIds.size !== trackPools.length) {
            violations.push(
              `${track}/${climate}/${label}: getActiveCoachPools returned ${seenPoolIds.size} pools vs GARMENT_POOLS_BY_TRACK[${track}] ${trackPools.length}`,
            );
          }
        }
      }
    }

    expect(violations, violations.join("\n")).toEqual([]);
  });

  it("distributes casual-fleece 1 -> [1, 0], 2 -> [1, 1], 3 -> [2, 1] and honors locked hoodie/sweatshirt items across all tracks, climates, and utility-floor routines", () => {
    const zeroFixedCounts = Object.fromEntries(
      GARMENT_TYPES.map((type) => [type, 0]),
    ) as Record<GarmentType, number>;
    const heavyUtilityCoverage: StarterRoutine["coverage"] = {
      lounge: "1-2-days",
      everyday: "7-10-days",
      "smart-casual": "3-5-days",
      "business-casual": "never",
      formal: "never",
    };
    const violations: string[] = [];

    for (const track of WARDROBE_TRACKS) {
      for (const climate of CLIMATES) {
        for (const [routineLabel, coverage] of [
          ["default", DEFAULT_STARTER_ROUTINE.coverage],
          ["heavy-utility", heavyUtilityCoverage],
        ] as const) {
          const routine: StarterRoutine = { coverage, climate };
          for (const [poolTotal, expected] of [
            [1, [1, 0]],
            [2, [1, 1]],
            [3, [2, 1]],
          ] as const) {
            const counts = selectCoachSilhouettes(
              {
                fixedCounts: zeroFixedCounts,
                poolTotals: {
                  knitwear: 0,
                  "lounge-bottoms": 0,
                  "casual-fleece": poolTotal,
                },
              },
              routine,
              track,
            );
            const actual = [counts.hoodie, counts.sweatshirt] as const;
            if (actual[0] !== expected[0] || actual[1] !== expected[1]) {
              violations.push(
                `${track}/${climate}/${routineLabel} casual-fleece=${poolTotal}: expected [${expected.join(", ")}], got [${actual.join(", ")}]`,
              );
            }
          }

          const lockedScenarios = [
            {
              label: "locked-hoodie@1",
              poolTotal: 1,
              lockedItems: [{ garmentType: "hoodie" as const }],
              expected: [1, 0] as const,
            },
            {
              label: "locked-sweatshirt@1",
              poolTotal: 1,
              lockedItems: [{ garmentType: "sweatshirt" as const }],
              expected: [0, 1] as const,
            },
            {
              label: "locked-sweatshirt@2",
              poolTotal: 2,
              lockedItems: [{ garmentType: "sweatshirt" as const }],
              expected: [1, 1] as const,
            },
          ] as const;
          for (const scenario of lockedScenarios) {
            const counts = selectCoachSilhouettes(
              {
                fixedCounts: zeroFixedCounts,
                poolTotals: {
                  knitwear: 0,
                  "lounge-bottoms": 0,
                  "casual-fleece": scenario.poolTotal,
                },
              },
              routine,
              track,
              scenario.lockedItems,
            );
            const actual = [counts.hoodie, counts.sweatshirt] as const;
            if (
              actual[0] !== scenario.expected[0] ||
              actual[1] !== scenario.expected[1]
            ) {
              violations.push(
                `${track}/${climate}/${routineLabel} ${scenario.label}: expected [${scenario.expected.join(", ")}], got [${actual.join(", ")}]`,
              );
            }
          }
        }
      }
    }

    expect(violations, violations.join("\n")).toEqual([]);
  });

  it("validates silhouetteCoachingTables zone keys, canonical co-wear pairs, sibling distinctness scopes, and social tier weights (#78 reflect)", () => {
    const EXPECTED_OUTFIT_ZONES: readonly OutfitZone[] = [
      "bottom",
      "one-piece",
      "base-top",
      "shirt-jacket",
      "knit-mid",
      "tailored-layer",
      "outer-shell",
      "footwear",
      "accessory",
    ];
    const validZones = new Set<string>(EXPECTED_OUTFIT_ZONES);
    const validGarments = new Set<string>(GARMENT_TYPES);

    expect(Object.keys(GARMENT_ZONE_BY_TYPE).sort()).toEqual(
      [...GARMENT_TYPES].sort(),
    );
    const zoneViolations: string[] = [];
    for (const garmentType of GARMENT_TYPES) {
      if (!validZones.has(GARMENT_ZONE_BY_TYPE[garmentType])) {
        zoneViolations.push(
          `${garmentType} mapped to unknown outfit zone ${GARMENT_ZONE_BY_TYPE[garmentType]}`,
        );
      }
    }
    expect(zoneViolations, zoneViolations.join("\n")).toEqual([]);

    const expectedColdMidLayerTypes = GARMENT_TYPES.filter((garmentType) => {
      const zone = GARMENT_ZONE_BY_TYPE[garmentType];
      return zone === "knit-mid" || zone === "shirt-jacket";
    }).sort();
    expect([...COLD_MID_LAYER_TYPES].sort()).toEqual(expectedColdMidLayerTypes);

    expect(CO_WEARABLE_ZONE_PAIRS.size).toBeGreaterThan(0);
    const pairViolations: string[] = [];
    for (const pair of CO_WEARABLE_ZONE_PAIRS) {
      const parts = pair.split("|");
      if (parts.length !== 2) {
        pairViolations.push(`malformed zone pair: ${pair}`);
        continue;
      }
      const [left, right] = parts;
      if (
        left === undefined ||
        right === undefined ||
        !validZones.has(left) ||
        !validZones.has(right)
      ) {
        pairViolations.push(`unknown OutfitZone in pair: ${pair}`);
        continue;
      }
      if (!(left < right)) {
        pairViolations.push(
          `non-canonical zone pair order (expected left < right): ${pair}`,
        );
      }
    }
    expect(pairViolations, pairViolations.join("\n")).toEqual([]);

    const coWearViolations: string[] = [];
    for (const typeA of GARMENT_TYPES) {
      if (areZonesCoWearable(typeA, typeA)) {
        coWearViolations.push(`${typeA} must not be co-wearable with itself`);
      }
      for (const typeB of GARMENT_TYPES) {
        if (
          areZonesCoWearable(typeA, typeB) !== areZonesCoWearable(typeB, typeA)
        ) {
          coWearViolations.push(
            `areZonesCoWearable asymmetry between ${typeA} and ${typeB}`,
          );
        }
      }
    }
    expect(coWearViolations, coWearViolations.join("\n")).toEqual([]);

    expect(SIBLING_DISTINCTNESS_FOCAL_TYPES).toEqual(FOCAL_SIBLING_TYPES);
    const siblingViolations: string[] = [];
    for (const focalType of SIBLING_DISTINCTNESS_FOCAL_TYPES) {
      if (!validGarments.has(focalType)) {
        siblingViolations.push(`unknown focal sibling type: ${focalType}`);
      }
      if (SIBLING_DISTINCTNESS_EXEMPT_TYPES.has(focalType)) {
        siblingViolations.push(
          `focal sibling type ${focalType} also listed in SIBLING_DISTINCTNESS_EXEMPT_TYPES`,
        );
      }
    }
    for (const exemptType of SIBLING_DISTINCTNESS_EXEMPT_TYPES) {
      if (!validGarments.has(exemptType)) {
        siblingViolations.push(`unknown exempt sibling type: ${exemptType}`);
      }
    }
    expect(siblingViolations, siblingViolations.join("\n")).toEqual([]);

    expect(Object.keys(SOCIAL_TIER_WEIGHT).sort()).toEqual(
      [...DRESS_TIERS].sort(),
    );
    const weightViolations: string[] = [];
    for (const tier of DRESS_TIERS) {
      const weight = SOCIAL_TIER_WEIGHT[tier];
      if (!Number.isFinite(weight) || weight <= 0) {
        weightViolations.push(
          `SOCIAL_TIER_WEIGHT[${tier}] must be a positive finite number, got ${weight}`,
        );
      }
    }
    expect(weightViolations, weightViolations.join("\n")).toEqual([]);
  });

  it("pins NEAR_FACE_GARMENT_TYPES to the face-adjacent zones plus scarf so away-from-face triage stays loud (#229 reflect)", () => {
    // Mirrors the documented semantics in silhouetteCoachingTables.ts rather
    // than importing another notion of near-face: since #229 the set gates
    // both the #206 seeding leather-anchor face demotion and user-facing
    // color-boundary guidance, so an untriaged new type (or a silent
    // membership flip) must fail here instead of drifting both systems.
    const FACE_ADJACENT_ZONES = new Set<OutfitZone>([
      "base-top",
      "shirt-jacket",
      "knit-mid",
      "one-piece",
      "tailored-layer",
    ]);
    const expectedNearFace = GARMENT_TYPES.filter((garmentType) =>
      FACE_ADJACENT_ZONES.has(GARMENT_ZONE_BY_TYPE[garmentType]),
    )
      .concat("scarf")
      .sort();
    expect([...NEAR_FACE_GARMENT_TYPES].sort()).toEqual(expectedNearFace);
  });

  it("validates Stage 3 purified data tables (garmentMaterials, garmentCoaching, garmentShoppability, garmentStyling) against catalog swatches, garment types, and independent oracles (#78 reflect)", () => {
    const catalogSwatchNames = new Set(
      SWATCH_CATALOG_LIST.map((entry) => entry.name),
    );
    const validGarmentTypes = new Set<string>(GARMENT_TYPES);
    const validMaterialFinishes = new Set<MaterialFinish>([
      "smooth-leather",
      "suede",
      "textile",
      "metal",
    ]);
    const expectedAccentFamilies: readonly AccentHueFamily[] = [
      "wine",
      "pink-rose",
      "purple",
      "green",
      "teal",
      "blue",
      "earth",
      "citrus",
    ];
    const validAccentFamilies = new Set<string>(expectedAccentFamilies);
    const validAccentFitTiers = new Set<string>([
      "canonical",
      "common",
      "niche",
    ]);
    const violations: string[] = [];

    const checkCatalogSwatchNames = (
      tableName: string,
      names: Iterable<string>,
    ): void => {
      for (const name of names) {
        if (!catalogSwatchNames.has(name)) {
          violations.push(
            `${tableName}: unknown catalog swatch name "${name}"`,
          );
        }
      }
    };

    const swatchNameTables: readonly (readonly [string, Iterable<string>])[] = [
      ["garmentMaterials.LEATHER_TONE_NAMES", MATERIAL_LEATHER_TONE_NAMES],
      [
        "garmentMaterials.FINISH_AFFINITY_BY_SWATCH_NAME",
        Object.keys(FINISH_AFFINITY_BY_SWATCH_NAME),
      ],
      [
        "garmentMaterials.FOOTWEAR_FIRST_FORBIDDEN_NAMES",
        MATERIAL_FOOTWEAR_FIRST_FORBIDDEN_NAMES,
      ],
      [
        "garmentCoaching.CORE_CALFSKIN_LEATHER_NAMES",
        CORE_CALFSKIN_LEATHER_NAMES,
      ],
      ["garmentCoaching.SUNGLASSES_FRAME_NAMES", COACH_SUNGLASSES_FRAME_NAMES],
      ["garmentCoaching.STRICT_LEATHER_NAMES", STRICT_LEATHER_NAMES],
      ["garmentCoaching.SUEDE_BELT_NAMES", COACH_SUEDE_BELT_NAMES],
      [
        "garmentCoaching.CASUAL_TEXTILE_BELT_NAMES",
        COACH_CASUAL_TEXTILE_BELT_NAMES,
      ],
      [
        "garmentCoaching.WATCH_METAL_BRACELET_NAMES",
        COACH_WATCH_METAL_BRACELET_NAMES,
      ],
      [
        "garmentCoaching.WATCH_SUEDE_STRAP_NAMES",
        COACH_WATCH_SUEDE_STRAP_NAMES,
      ],
      [
        "garmentCoaching.WATCH_CASUAL_STRAP_NAMES",
        COACH_WATCH_CASUAL_STRAP_NAMES,
      ],
      [
        "garmentCoaching.WATCH_STRAP_ALLOWED_NAMES",
        COACH_WATCH_STRAP_ALLOWED_NAMES,
      ],
      ["garmentCoaching.PASTEL_SWATCH_NAMES", COACH_PASTEL_SWATCH_NAMES],
      ["garmentCoaching.CASUAL_EARTH_SUEDE_NAMES", CASUAL_EARTH_SUEDE_NAMES],
      ["garmentCoaching.CASUAL_EARTH_NAMES", COACH_CASUAL_EARTH_NAMES],
      [
        "garmentCoaching.LIGHT_MID_TWILL_NEUTRAL_NAMES",
        LIGHT_MID_TWILL_NEUTRAL_NAMES,
      ],
      ["garmentCoaching.SUEDE_NEUTRAL_NAMES", COACH_SUEDE_NEUTRAL_NAMES],
      ["garmentCoaching.WHITE_SWATCH_NAMES", WHITE_SWATCH_NAMES],
      ["garmentCoaching.DARK_BLUE_ANCHOR_NAMES", DARK_BLUE_ANCHOR_NAMES],
      ["garmentCoaching.DARK_NEUTRAL_FABRIC_NAMES", DARK_NEUTRAL_FABRIC_NAMES],
      ["garmentCoaching.PURE_LEATHER_BROWN_NAMES", PURE_LEATHER_BROWN_NAMES],
      ["garmentCoaching.EARTH_GREEN_TWILL_NAMES", EARTH_GREEN_TWILL_NAMES],
      ["garmentCoaching.FORMAL_SAFE_ACCENT_NAMES", FORMAL_SAFE_ACCENT_NAMES],
      [
        "garmentCoaching.ACCENT_HUE_FAMILY_BY_NAME",
        Object.keys(ACCENT_HUE_FAMILY_BY_NAME),
      ],
    ];
    for (const [tableName, names] of swatchNameTables) {
      checkCatalogSwatchNames(tableName, names);
    }

    for (const [garmentType, leads] of Object.entries(
      CANONICAL_LEADS_BY_GARMENT_TYPE,
    )) {
      if (!validGarmentTypes.has(garmentType)) {
        violations.push(
          `garmentStyling.CANONICAL_LEADS_BY_GARMENT_TYPE: unknown garment type ${garmentType}`,
        );
      }
      if (!leads || leads.length === 0) {
        violations.push(
          `garmentStyling.CANONICAL_LEADS_BY_GARMENT_TYPE[${garmentType}]: must be non-empty`,
        );
        continue;
      }
      if (new Set(leads).size !== leads.length) {
        violations.push(
          `garmentStyling.CANONICAL_LEADS_BY_GARMENT_TYPE[${garmentType}]: contains duplicate swatch names`,
        );
      }
      checkCatalogSwatchNames(
        `garmentStyling.CANONICAL_LEADS_BY_GARMENT_TYPE[${garmentType}]`,
        leads,
      );
    }

    // Independent literal oracle parity (brain.md #78): keep extracted
    // src/data/ tables pinned against independent literals in this suite.
    const EXPECTED_CALFSKIN_LEATHER_NAMES = new Set([
      "Black",
      "Dark Brown",
      "Chocolate Brown",
      "Espresso",
      "Tan",
    ]);
    expect(MATERIAL_LEATHER_TONE_NAMES).toEqual(
      EXPECTED_CALFSKIN_LEATHER_NAMES,
    );
    expect(CORE_CALFSKIN_LEATHER_NAMES).toEqual(
      EXPECTED_CALFSKIN_LEATHER_NAMES,
    );
    expect(STRICT_LEATHER_NAMES).toEqual(LEATHER_TONE_NAMES);
    expect(COACH_SUNGLASSES_FRAME_NAMES).toEqual(SUNGLASSES_FRAME_NAMES);
    expect(COACH_SUEDE_BELT_NAMES).toEqual(SUEDE_BELT_NAMES);
    expect(COACH_CASUAL_TEXTILE_BELT_NAMES).toEqual(CASUAL_TEXTILE_BELT_NAMES);
    expect(COACH_WATCH_METAL_BRACELET_NAMES).toEqual(
      WATCH_METAL_BRACELET_NAMES,
    );
    expect(COACH_WATCH_SUEDE_STRAP_NAMES).toEqual(WATCH_SUEDE_STRAP_NAMES);
    expect(COACH_WATCH_CASUAL_STRAP_NAMES).toEqual(WATCH_CASUAL_STRAP_NAMES);
    expect(COACH_WATCH_STRAP_ALLOWED_NAMES).toEqual(WATCH_STRAP_ALLOWED_NAMES);
    expect(MATERIAL_FOOTWEAR_FIRST_FORBIDDEN_NAMES).toEqual(
      FOOTWEAR_FIRST_FORBIDDEN,
    );
    expect(COACH_PASTEL_SWATCH_NAMES).toEqual(PASTEL_SWATCH_NAMES);
    expect(COACH_CASUAL_EARTH_NAMES).toEqual(CASUAL_EARTH_NAMES);
    expect(COACH_SUEDE_NEUTRAL_NAMES).toEqual(SUEDE_NEUTRAL_NAMES);
    // Issue #132: pin the alias target itself — production SUEDE_NEUTRAL_NAMES
    // is declared as LIGHT_MID_TWILL_NEUTRAL_NAMES, so pin the twill set
    // against the fixture mirror explicitly.
    expect(LIGHT_MID_TWILL_NEUTRAL_NAMES).toEqual(SUEDE_NEUTRAL_NAMES);
    expect(CORE_BOTTOM_GARMENT_TYPES).toEqual(new Set(CORE_BOTTOM_TYPES));

    // #141 reflect: the five coach type sets relocated out of styleCoach.ts
    // are extracted src/data/ tables — pin membership against independent
    // literals (the #78 oracle principle) so any edit stays a conscious
    // #59-mold triage decision, never silent relocation or merge drift.
    expect(FLAGSHIP_OVERCOAT_LEAD_TYPES).toEqual(
      new Set(["coat", "trench-coat", "suit"]),
    );
    expect(LOUNGE_BOTTOM_TYPES).toEqual(
      new Set(["joggers", "lounge-shorts", "leggings"]),
    );
    expect(SOFT_SHOE_TYPES).toEqual(new Set(["loafers", "flats", "sandals"]));
    expect(FORMAL_ACCESSORY_TYPES).toEqual(
      new Set(["tie", "pocket-square", "scarf"]),
    );
    expect(CARRY_AND_EVENING_ACCESSORY_TYPES).toEqual(
      new Set(["clutch", "crossbody", "tote", "bag", "sling"]),
    );

    // garmentMaterials finish tables & shoppability lookup alignment
    const eligibleFinishKeys = Object.keys(
      ELIGIBLE_FINISHES_BY_GARMENT_TYPE,
    ).sort();
    const expectedFinishKeys = [...FOOTWEAR_TYPES, "belt", "watch"].sort();
    if (
      eligibleFinishKeys.length !== expectedFinishKeys.length ||
      eligibleFinishKeys.some((key, idx) => key !== expectedFinishKeys[idx])
    ) {
      violations.push(
        `ELIGIBLE_FINISHES_BY_GARMENT_TYPE: key set [${eligibleFinishKeys.join(", ")}] does not match footwear + belt/watch [${expectedFinishKeys.join(", ")}]`,
      );
    }
    for (const [garmentType, eligibleFinishes] of Object.entries(
      ELIGIBLE_FINISHES_BY_GARMENT_TYPE,
    )) {
      if (!validGarmentTypes.has(garmentType)) {
        violations.push(
          `ELIGIBLE_FINISHES_BY_GARMENT_TYPE: unknown garment type ${garmentType}`,
        );
      }
      if (!eligibleFinishes || eligibleFinishes.size === 0) {
        violations.push(
          `ELIGIBLE_FINISHES_BY_GARMENT_TYPE[${garmentType}]: must be non-empty`,
        );
        continue;
      }
      for (const finish of eligibleFinishes) {
        if (!validMaterialFinishes.has(finish)) {
          violations.push(
            `ELIGIBLE_FINISHES_BY_GARMENT_TYPE[${garmentType}]: invalid finish ${finish}`,
          );
        }
      }
    }

    for (const [swatchName, affinities] of Object.entries(
      FINISH_AFFINITY_BY_SWATCH_NAME,
    )) {
      if (affinities.length === 0) {
        violations.push(
          `FINISH_AFFINITY_BY_SWATCH_NAME[${swatchName}]: must be non-empty`,
        );
        continue;
      }
      if (new Set(affinities).size !== affinities.length) {
        violations.push(
          `FINISH_AFFINITY_BY_SWATCH_NAME[${swatchName}]: contains duplicate finishes`,
        );
      }
      for (const finish of affinities) {
        if (!validMaterialFinishes.has(finish)) {
          violations.push(
            `FINISH_AFFINITY_BY_SWATCH_NAME[${swatchName}]: invalid finish ${finish}`,
          );
        }
      }
      if (
        affinities.length === 1 &&
        affinities[0] === "textile" &&
        !MATERIAL_FOOTWEAR_FIRST_FORBIDDEN_NAMES.has(swatchName)
      ) {
        violations.push(
          `FINISH_AFFINITY_BY_SWATCH_NAME[${swatchName}]: textile-only swatch must be in FOOTWEAR_FIRST_FORBIDDEN_NAMES`,
        );
      }
      const resolvedAffinities = getSwatchFinishAffinities(swatchName);
      if (
        resolvedAffinities.length !== affinities.length ||
        resolvedAffinities.some((finish, idx) => finish !== affinities[idx])
      ) {
        violations.push(
          `FINISH_AFFINITY_BY_SWATCH_NAME[${swatchName}]: getSwatchFinishAffinities returned [${resolvedAffinities.join(", ")}], expected [${affinities.join(", ")}]`,
        );
      }
    }

    expect(getSwatchFinishAffinities("__proto__")).toEqual([]);
    expect(getSwatchFinishAffinities("constructor")).toEqual([]);
    expect(getSwatchFinishAffinities("toString")).toEqual([]);

    for (const metalName of WATCH_METAL_BRACELET_NAMES) {
      const affinities = FINISH_AFFINITY_BY_SWATCH_NAME[metalName];
      if (
        affinities === undefined ||
        affinities.length !== 1 ||
        affinities[0] !== "metal"
      ) {
        violations.push(
          `FINISH_AFFINITY_BY_SWATCH_NAME[${metalName}]: expected ["metal"], got ${JSON.stringify(affinities)}`,
        );
      }
    }

    for (const [garmentType, overrides] of Object.entries(
      FINISH_AFFINITY_OVERRIDES_BY_GARMENT_TYPE,
    )) {
      if (!validGarmentTypes.has(garmentType)) {
        violations.push(
          `FINISH_AFFINITY_OVERRIDES_BY_GARMENT_TYPE: unknown garment type ${garmentType}`,
        );
        continue;
      }
      if (!overrides) {
        continue;
      }
      for (const [swatchName, affinities] of Object.entries(overrides)) {
        if (!catalogSwatchNames.has(swatchName)) {
          violations.push(
            `FINISH_AFFINITY_OVERRIDES_BY_GARMENT_TYPE[${garmentType}]: unknown catalog swatch name "${swatchName}"`,
          );
        }
        if (affinities.length === 0) {
          violations.push(
            `FINISH_AFFINITY_OVERRIDES_BY_GARMENT_TYPE[${garmentType}][${swatchName}]: must be non-empty`,
          );
          continue;
        }
        if (new Set(affinities).size !== affinities.length) {
          violations.push(
            `FINISH_AFFINITY_OVERRIDES_BY_GARMENT_TYPE[${garmentType}][${swatchName}]: contains duplicate finishes`,
          );
        }
        for (const finish of affinities) {
          if (!validMaterialFinishes.has(finish)) {
            violations.push(
              `FINISH_AFFINITY_OVERRIDES_BY_GARMENT_TYPE[${garmentType}][${swatchName}]: invalid finish ${finish}`,
            );
          }
        }
      }
    }

    for (const garmentType of GARMENT_TYPES) {
      const overrides = FINISH_AFFINITY_OVERRIDES_BY_GARMENT_TYPE[garmentType];
      for (const swatchName of catalogSwatchNames) {
        const expected =
          overrides !== undefined && Object.hasOwn(overrides, swatchName)
            ? (overrides[swatchName] ?? [])
            : getSwatchFinishAffinities(swatchName);
        const actual = getSwatchFinishAffinitiesForGarment(
          garmentType,
          swatchName,
        );
        if (
          actual.length !== expected.length ||
          actual.some((finish, idx) => finish !== expected[idx])
        ) {
          violations.push(
            `getSwatchFinishAffinitiesForGarment(${garmentType}, ${swatchName}) returned [${actual.join(", ")}], expected [${expected.join(", ")}]`,
          );
        }
      }
    }

    expect(getSwatchFinishAffinitiesForGarment("belt", "__proto__")).toEqual(
      [],
    );
    expect(getSwatchFinishAffinitiesForGarment("watch", "constructor")).toEqual(
      [],
    );
    expect(getSwatchFinishAffinitiesForGarment("belt", "toString")).toEqual([]);

    for (const swatchName of catalogSwatchNames) {
      if (!Object.hasOwn(FINISH_AFFINITY_BY_SWATCH_NAME, swatchName)) {
        if (getSwatchFinishAffinities(swatchName).length > 0) {
          violations.push(
            `getSwatchFinishAffinities(${swatchName}) returned non-empty for unmapped swatch`,
          );
        }
      }
      for (const garmentType of GARMENT_TYPES) {
        const expectedAllowed =
          !MATERIAL_FOOTWEAR_FIRST_FORBIDDEN_NAMES.has(swatchName) ||
          (swatchName === "Light Gray" && garmentType === "sneakers");
        if (
          isFootwearLeadAllowed(swatchName, garmentType) !== expectedAllowed
        ) {
          violations.push(
            `isFootwearLeadAllowed(${swatchName}, ${garmentType}) disagreed with FOOTWEAR_FIRST_FORBIDDEN_NAMES + Light Gray textile rule`,
          );
        }
      }
    }

    const validRetailFamilies = new Set<string>(RETAIL_COLOR_FAMILIES);
    const retailFamilyByName = new Map<string, string>();
    const usedRetailFamilies = new Set<string>();
    const catalogNamesByRetailFamily = new Map<string, Set<string>>();
    for (const entry of SWATCH_CATALOG_LIST) {
      if (!validRetailFamilies.has(entry.retailFamily)) {
        violations.push(
          `SWATCH_CATALOG.${entry.name}: invalid retailFamily "${entry.retailFamily}"`,
        );
      }
      const existingFamily = retailFamilyByName.get(entry.name);
      if (
        existingFamily !== undefined &&
        existingFamily !== entry.retailFamily
      ) {
        violations.push(
          `SWATCH_CATALOG.${entry.name}: conflicting retailFamily "${existingFamily}" vs "${entry.retailFamily}"`,
        );
      }
      retailFamilyByName.set(entry.name, entry.retailFamily);
      usedRetailFamilies.add(entry.retailFamily);
      let familyNames = catalogNamesByRetailFamily.get(entry.retailFamily);
      if (familyNames === undefined) {
        familyNames = new Set<string>();
        catalogNamesByRetailFamily.set(entry.retailFamily, familyNames);
      }
      familyNames.add(entry.name);
    }
    for (const family of RETAIL_COLOR_FAMILIES) {
      if (!usedRetailFamilies.has(family)) {
        violations.push(
          `RETAIL_COLOR_FAMILIES: "${family}" has no matching SWATCH_CATALOG entry`,
        );
      }
    }

    // #172 reflect: keep CatalogSwatch.retailFamily partitions aligned with
    // the remaining garmentCoaching.ts sets (including the #116 knit+woven
    // twill union) so neither representation can drift silently.
    const checkNameSetParity = (
      label: string,
      actual: ReadonlySet<string>,
      expected: ReadonlySet<string>,
    ): void => {
      const missing = [...expected].filter((name) => !actual.has(name)).sort();
      const extra = [...actual].filter((name) => !expected.has(name)).sort();
      if (missing.length > 0 || extra.length > 0) {
        violations.push(
          `${label}: missing [${missing.join(", ")}], extra [${extra.join(", ")}]`,
        );
      }
    };
    const exactRetailFamilySets: readonly (readonly [
      string,
      ReadonlySet<string>,
    ])[] = [
      ["optic-whites", new Set(["White", "Crisp White"])],
      ["soft-whites", new Set(["Soft White", "Off-White", "Ivory", "Cream"])],
      ["dark-blues", DARK_BLUE_ANCHOR_NAMES],
      ["dark-neutrals", DARK_NEUTRAL_FABRIC_NAMES],
      ["leather-browns", PURE_LEATHER_BROWN_NAMES],
      ["earth-greens", EARTH_GREEN_TWILL_NAMES],
      ["metals", WATCH_METAL_BRACELET_NAMES],
    ];
    for (const [family, expectedSet] of exactRetailFamilySets) {
      checkNameSetParity(
        `SWATCH_CATALOG retailFamily "${family}" vs garmentCoaching`,
        catalogNamesByRetailFamily.get(family) ?? new Set<string>(),
        expectedSet,
      );
    }
    const whiteUnion = new Set<string>([
      ...(catalogNamesByRetailFamily.get("optic-whites") ?? []),
      ...(catalogNamesByRetailFamily.get("soft-whites") ?? []),
    ]);
    checkNameSetParity(
      'SWATCH_CATALOG retailFamily "optic-whites" ∪ "soft-whites" vs WHITE_SWATCH_NAMES',
      whiteUnion,
      WHITE_SWATCH_NAMES,
    );
    const twillUnion = new Set<string>([
      ...(catalogNamesByRetailFamily.get("knit-light-grays") ?? []),
      ...(catalogNamesByRetailFamily.get("woven-light-neutrals") ?? []),
    ]);
    checkNameSetParity(
      'SWATCH_CATALOG retailFamily "knit-light-grays" ∪ "woven-light-neutrals" vs LIGHT_MID_TWILL_NEUTRAL_NAMES',
      twillUnion,
      LIGHT_MID_TWILL_NEUTRAL_NAMES,
    );

    const validRetailTiers = new Set<RetailAvailabilityTier>([
      "canonical",
      "common",
      "niche",
      "unavailable",
    ]);
    const retailTierRank: Readonly<Record<RetailAvailabilityTier, number>> = {
      unavailable: 0,
      niche: 1,
      common: 2,
      canonical: 3,
    };
    const maxRetailTier = (
      a: RetailAvailabilityTier,
      b: RetailAvailabilityTier,
    ): RetailAvailabilityTier =>
      retailTierRank[a] >= retailTierRank[b] ? a : b;
    const validTracks = new Set<string>(WARDROBE_TRACKS);
    const validRetailTraits = new Set<RetailMaterialTrait>([
      "calfskin",
      "strictLeather",
      "watchMetalBracelet",
      "watchStrapAllowed",
      "sunglassesFrame",
    ]);
    const validStylingTiers = new Set<GarmentStylingTier>([
      "forbidden",
      "niche",
      "common",
      "canonical",
    ]);
    const validStylingTraits = new Set<StylingSwatchTrait>([
      "statement",
      "accent",
      "pastel",
      "casualEarth",
      "casualEarthSuede",
      "formalSafeAccent",
      "calfskin",
      "strictLeather",
      "watchMetalBracelet",
      "watchStrapAllowed",
      "sunglassesFrame",
      "footwearLeadBlocked",
    ]);
    const validTierScoreKeys = new Set<string>([
      "canonical",
      "common",
      "niche",
    ]);

    const checkRetailMatcher = (
      label: string,
      matcher: RetailAvailabilityMatcher,
    ): void => {
      if (matcher.families !== undefined) {
        for (const family of matcher.families) {
          if (!validRetailFamilies.has(family)) {
            violations.push(`${label}: unknown retailFamily "${family}"`);
          }
        }
      }
      if (matcher.swatches !== undefined) {
        checkCatalogSwatchNames(`${label}.swatches`, matcher.swatches);
      }
      if (matcher.excludeSwatches !== undefined) {
        checkCatalogSwatchNames(
          `${label}.excludeSwatches`,
          matcher.excludeSwatches,
        );
      }
      if (matcher.traits !== undefined) {
        for (const trait of matcher.traits) {
          if (!validRetailTraits.has(trait)) {
            violations.push(`${label}: unknown retail trait "${trait}"`);
          }
        }
      }
      if (matcher.excludeTraits !== undefined) {
        for (const trait of matcher.excludeTraits) {
          if (!validRetailTraits.has(trait)) {
            violations.push(
              `${label}: unknown excluded retail trait "${trait}"`,
            );
          }
        }
      }
    };

    const checkStylingMatcher = (
      label: string,
      matcher: StylingMatcher,
    ): void => {
      if (matcher.tracks !== undefined) {
        if (matcher.tracks.length === 0) {
          violations.push(`${label}.tracks: must be non-empty when present`);
        }
        for (const track of matcher.tracks) {
          if (!validTracks.has(track)) {
            violations.push(
              `${label}.tracks: unknown wardrobe track "${track}"`,
            );
          }
        }
      }
      if (
        matcher.minOrdinal !== undefined &&
        matcher.maxOrdinal !== undefined &&
        matcher.minOrdinal > matcher.maxOrdinal
      ) {
        violations.push(
          `${label}: impossible ordinal range minOrdinal (${matcher.minOrdinal}) > maxOrdinal (${matcher.maxOrdinal})`,
        );
      }
      if (matcher.families !== undefined) {
        for (const family of matcher.families) {
          if (!validRetailFamilies.has(family)) {
            violations.push(`${label}: unknown retailFamily "${family}"`);
          }
        }
      }
      if (matcher.swatches !== undefined) {
        checkCatalogSwatchNames(`${label}.swatches`, matcher.swatches);
      }
      if (matcher.excludeSwatches !== undefined) {
        checkCatalogSwatchNames(
          `${label}.excludeSwatches`,
          matcher.excludeSwatches,
        );
      }
      if (matcher.traits !== undefined) {
        for (const trait of matcher.traits) {
          if (!validStylingTraits.has(trait)) {
            violations.push(`${label}: unknown styling trait "${trait}"`);
          }
        }
      }
      if (matcher.excludeTraits !== undefined) {
        for (const trait of matcher.excludeTraits) {
          if (!validStylingTraits.has(trait)) {
            violations.push(
              `${label}: unknown excluded styling trait "${trait}"`,
            );
          }
        }
      }
    };

    for (const key of Object.keys(SHOPPABILITY_PROFILES_BY_GARMENT_TYPE)) {
      if (!validGarmentTypes.has(key)) {
        violations.push(
          `SHOPPABILITY_PROFILES_BY_GARMENT_TYPE: unknown garment type ${key}`,
        );
      }
    }
    for (const key of Object.keys(STYLING_PROFILES_BY_GARMENT_TYPE)) {
      if (!validGarmentTypes.has(key)) {
        violations.push(
          `STYLING_PROFILES_BY_GARMENT_TYPE: unknown garment type ${key}`,
        );
      }
    }
    const expectedFamilyKeys = [...expectedAccentFamilies].sort();
    const checkShoppabilityProfile = (
      label: string,
      profile: GarmentShoppabilityProfile,
    ): void => {
      if (!validRetailTiers.has(profile.defaultTier)) {
        violations.push(
          `${label}.defaultTier: invalid tier ${profile.defaultTier}`,
        );
      }
      for (let i = 0; i < profile.rules.length; i += 1) {
        const rule = profile.rules[i];
        if (rule !== undefined) {
          if (!validRetailTiers.has(rule.tier)) {
            violations.push(
              `${label}.rules[${i}].tier: invalid tier ${rule.tier}`,
            );
          }
          checkRetailMatcher(`${label}.rules[${i}]`, rule.when);
        }
      }
      if (profile.accentHueFit !== undefined) {
        const familyTierKeys = Object.keys(profile.accentHueFit).sort();
        if (
          familyTierKeys.length !== expectedFamilyKeys.length ||
          familyTierKeys.some((key, idx) => key !== expectedFamilyKeys[idx])
        ) {
          violations.push(
            `${label}.accentHueFit: key set [${familyTierKeys.join(", ")}] does not match AccentHueFamily [${expectedFamilyKeys.join(", ")}]`,
          );
        }
        for (const family of expectedAccentFamilies) {
          const tier = profile.accentHueFit[family];
          if (!validAccentFitTiers.has(tier)) {
            violations.push(
              `${label}.accentHueFit[${family}]: expected canonical/common/niche (evaluateRetailAvailability ignores forbidden), got ${tier}`,
            );
          }
        }
      }
    };

    for (const garmentType of GARMENT_TYPES) {
      const shoppabilityEntry =
        SHOPPABILITY_PROFILES_BY_GARMENT_TYPE[garmentType];
      if (shoppabilityEntry === undefined) {
        violations.push(
          `SHOPPABILITY_PROFILES_BY_GARMENT_TYPE: missing entry for ${garmentType}`,
        );
      } else if (shoppabilityEntry.kind === "shared") {
        checkShoppabilityProfile(
          `SHOPPABILITY_PROFILES_BY_GARMENT_TYPE[${garmentType}].profile`,
          shoppabilityEntry.profile,
        );
      } else if (shoppabilityEntry.kind === "track-split") {
        checkShoppabilityProfile(
          `SHOPPABILITY_PROFILES_BY_GARMENT_TYPE[${garmentType}].menswear`,
          shoppabilityEntry.menswear,
        );
        checkShoppabilityProfile(
          `SHOPPABILITY_PROFILES_BY_GARMENT_TYPE[${garmentType}].womenswear`,
          shoppabilityEntry.womenswear,
        );
        if (shoppabilityEntry["gender-neutral"] !== undefined) {
          checkShoppabilityProfile(
            `SHOPPABILITY_PROFILES_BY_GARMENT_TYPE[${garmentType}]["gender-neutral"]`,
            shoppabilityEntry["gender-neutral"],
          );
        }
      } else {
        violations.push(
          `SHOPPABILITY_PROFILES_BY_GARMENT_TYPE[${garmentType}]: invalid entry kind`,
        );
      }

      if (shoppabilityEntry !== undefined) {
        for (const track of WARDROBE_TRACKS) {
          const resolved = resolveShoppabilityProfile(garmentType, track);
          if (resolved.kind !== "single" && resolved.kind !== "union") {
            violations.push(
              `resolveShoppabilityProfile(${garmentType}, ${track}): invalid resolution kind`,
            );
          }
          for (const swatchName of catalogSwatchNames) {
            const tier = evaluateRetailAvailability(
              garmentType,
              swatchName,
              track,
            );
            if (!validRetailTiers.has(tier)) {
              violations.push(
                `evaluateRetailAvailability(${garmentType}, ${swatchName}, ${track}): invalid tier ${tier}`,
              );
            }
          }
        }
        if (
          shoppabilityEntry.kind === "track-split" &&
          shoppabilityEntry["gender-neutral"] === undefined
        ) {
          for (const swatchName of catalogSwatchNames) {
            const menswearTier = evaluateRetailAvailability(
              garmentType,
              swatchName,
              "menswear",
            );
            const womenswearTier = evaluateRetailAvailability(
              garmentType,
              swatchName,
              "womenswear",
            );
            const neutralTier = evaluateRetailAvailability(
              garmentType,
              swatchName,
              "gender-neutral",
            );
            const expectedUnionTier = maxRetailTier(
              menswearTier,
              womenswearTier,
            );
            if (neutralTier !== expectedUnionTier) {
              violations.push(
                `evaluateRetailAvailability(${garmentType}, ${swatchName}, "gender-neutral"): got "${neutralTier}", expected permissive union "${expectedUnionTier}" (menswear="${menswearTier}", womenswear="${womenswearTier}")`,
              );
            }
          }
        }
      }

      const stylingProfile = STYLING_PROFILES_BY_GARMENT_TYPE[garmentType];
      if (stylingProfile === undefined) {
        violations.push(
          `STYLING_PROFILES_BY_GARMENT_TYPE: missing profile for ${garmentType}`,
        );
        continue;
      }
      const canonicalLeads = CANONICAL_LEADS_BY_GARMENT_TYPE[garmentType];
      const profileLeads = stylingProfile.orderedLeads?.swatches;
      if (canonicalLeads !== undefined || profileLeads !== undefined) {
        const leadsMatch =
          canonicalLeads !== undefined &&
          profileLeads !== undefined &&
          canonicalLeads.length === profileLeads.length &&
          canonicalLeads.every((name, idx) => name === profileLeads[idx]);
        if (!leadsMatch) {
          violations.push(
            `STYLING_PROFILES_BY_GARMENT_TYPE[${garmentType}].orderedLeads.swatches: must match CANONICAL_LEADS_BY_GARMENT_TYPE[${garmentType}]`,
          );
        }
      }
      if (stylingProfile.orderedLeads !== undefined) {
        const { swatches, scoreAdjustments } = stylingProfile.orderedLeads;
        const leadSwatchSet = new Set(swatches);
        if (swatches.length === 0) {
          violations.push(
            `STYLING_PROFILES_BY_GARMENT_TYPE[${garmentType}].orderedLeads.swatches: must be non-empty`,
          );
        }
        if (leadSwatchSet.size !== swatches.length) {
          violations.push(
            `STYLING_PROFILES_BY_GARMENT_TYPE[${garmentType}].orderedLeads.swatches: contains duplicate swatch names`,
          );
        }
        checkCatalogSwatchNames(
          `STYLING_PROFILES_BY_GARMENT_TYPE[${garmentType}].orderedLeads.swatches`,
          swatches,
        );
        for (const swatchName of swatches) {
          for (const track of WARDROBE_TRACKS) {
            const retailTier = evaluateRetailAvailability(
              garmentType,
              swatchName,
              track,
            );
            if (retailTier !== "canonical" && retailTier !== "common") {
              violations.push(
                `STYLING_PROFILES_BY_GARMENT_TYPE[${garmentType}].orderedLeads.swatches: "${swatchName}" (${track}) has retail availability "${retailTier}", expected "canonical" or "common"`,
              );
            }
          }
        }
        if (scoreAdjustments !== undefined) {
          const adjustedNames = Object.keys(scoreAdjustments);
          checkCatalogSwatchNames(
            `STYLING_PROFILES_BY_GARMENT_TYPE[${garmentType}].orderedLeads.scoreAdjustments`,
            adjustedNames,
          );
          for (const adjustedName of adjustedNames) {
            if (!leadSwatchSet.has(adjustedName)) {
              violations.push(
                `STYLING_PROFILES_BY_GARMENT_TYPE[${garmentType}].orderedLeads.scoreAdjustments: "${adjustedName}" is not in orderedLeads.swatches`,
              );
            }
          }
        }
      }
      if (stylingProfile.tierScores !== undefined) {
        for (const [tierKey, scoreVal] of Object.entries(
          stylingProfile.tierScores,
        )) {
          if (!validTierScoreKeys.has(tierKey)) {
            violations.push(
              `STYLING_PROFILES_BY_GARMENT_TYPE[${garmentType}].tierScores: invalid tier key "${tierKey}"`,
            );
          }
          if (typeof scoreVal !== "number" || !Number.isFinite(scoreVal)) {
            violations.push(
              `STYLING_PROFILES_BY_GARMENT_TYPE[${garmentType}].tierScores[${tierKey}]: expected finite number, got ${scoreVal}`,
            );
          }
        }
      }
      if (stylingProfile.rules !== undefined) {
        for (let i = 0; i < stylingProfile.rules.length; i += 1) {
          const rule = stylingProfile.rules[i];
          if (rule !== undefined) {
            if (rule.tier !== undefined && !validStylingTiers.has(rule.tier)) {
              violations.push(
                `STYLING_PROFILES_BY_GARMENT_TYPE[${garmentType}].rules[${i}].tier: invalid tier ${rule.tier}`,
              );
            }
            checkStylingMatcher(
              `STYLING_PROFILES_BY_GARMENT_TYPE[${garmentType}].rules[${i}]`,
              rule.when,
            );
          }
        }
      }
      if (stylingProfile.subTierBuckets !== undefined) {
        for (let i = 0; i < stylingProfile.subTierBuckets.length; i += 1) {
          const bucket = stylingProfile.subTierBuckets[i];
          if (bucket !== undefined) {
            if (bucket.secondaryAccent === true) {
              const ignoredFields = (
                [
                  "families",
                  "swatches",
                  "traits",
                  "excludeTraits",
                  "excludeSwatches",
                  "minOrdinal",
                  "maxOrdinal",
                ] as const
              ).filter((field) => bucket[field] !== undefined);
              if (ignoredFields.length > 0) {
                violations.push(
                  `STYLING_PROFILES_BY_GARMENT_TYPE[${garmentType}].subTierBuckets[${i}]: secondaryAccent ignores [${ignoredFields.join(", ")}]`,
                );
              }
            }
            checkStylingMatcher(
              `STYLING_PROFILES_BY_GARMENT_TYPE[${garmentType}].subTierBuckets[${i}]`,
              bucket,
            );
          }
        }
      }
      if (stylingProfile.repeatable !== undefined) {
        const max = stylingProfile.repeatable.maxCopiesPerSwatch;
        if (!Number.isInteger(max) || max <= 0) {
          violations.push(
            `STYLING_PROFILES_BY_GARMENT_TYPE[${garmentType}].repeatable.maxCopiesPerSwatch: must be a positive integer, got ${max}`,
          );
        }
        const firstPassCommonFamilies =
          stylingProfile.repeatable.firstPassCommonFamilies;
        if (firstPassCommonFamilies !== undefined) {
          const validRetailFamilySet = new Set<string>(RETAIL_COLOR_FAMILIES);
          const forbiddenFirstPassFamilies = new Set<string>([
            "woven-light-neutrals",
            "leather-browns",
          ]);
          for (const family of firstPassCommonFamilies) {
            if (!validRetailFamilySet.has(family)) {
              violations.push(
                `STYLING_PROFILES_BY_GARMENT_TYPE[${garmentType}].repeatable.firstPassCommonFamilies: unknown family "${family}"`,
              );
            }
            if (forbiddenFirstPassFamilies.has(family)) {
              violations.push(
                `STYLING_PROFILES_BY_GARMENT_TYPE[${garmentType}].repeatable.firstPassCommonFamilies: "${family}" must stay behind canonical repeats`,
              );
            }
          }
        }
        // #173 reflect: keep repeatable profiles strictly off focal siblings,
        // prevent untriaged defaults from entering the canonical repeat pool,
        // and verify explicit canonical/common/niche coverage per track.
        if (SIBLING_DISTINCTNESS_FOCAL_TYPES.has(garmentType)) {
          violations.push(
            `STYLING_PROFILES_BY_GARMENT_TYPE[${garmentType}].repeatable: focal sibling types must keep strict -2000 non-duplication`,
          );
        }
        if (shoppabilityEntry !== undefined) {
          const allowedRepeatableTiers = new Set<RetailAvailabilityTier>([
            "canonical",
            "common",
            "niche",
          ]);
          for (const track of WARDROBE_TRACKS) {
            const resolved = resolveShoppabilityProfile(garmentType, track);
            const resolvedProfiles =
              resolved.kind === "single"
                ? [resolved.profile]
                : [...resolved.profiles];
            for (const profile of resolvedProfiles) {
              if (profile.defaultTier === "canonical") {
                violations.push(
                  `SHOPPABILITY_PROFILES_BY_GARMENT_TYPE[${garmentType}] (${track}).defaultTier: repeatable profiles must not default untriaged families to "canonical"`,
                );
              }
            }
            const observedTiers = new Set<RetailAvailabilityTier>();
            for (const swatchName of catalogSwatchNames) {
              const tier = evaluateRetailAvailability(
                garmentType,
                swatchName,
                track,
              );
              observedTiers.add(tier);
              if (!allowedRepeatableTiers.has(tier)) {
                violations.push(
                  `SHOPPABILITY_PROFILES_BY_GARMENT_TYPE[${garmentType}] (${track}): repeatable swatch "${swatchName}" resolved to "${tier}", expected canonical/common/niche`,
                );
              }
            }
            if (
              !observedTiers.has("canonical") ||
              !observedTiers.has("common")
            ) {
              violations.push(
                `SHOPPABILITY_PROFILES_BY_GARMENT_TYPE[${garmentType}] (${track}): repeatable profile must cover both canonical and common tiers (observed: [${[...observedTiers].sort().join(", ")}])`,
              );
            }
          }
        }
      }
    }

    for (const [swatchName, family] of Object.entries(
      ACCENT_HUE_FAMILY_BY_NAME,
    )) {
      if (!validAccentFamilies.has(family)) {
        violations.push(
          `ACCENT_HUE_FAMILY_BY_NAME[${swatchName}]: unknown hue family ${family}`,
        );
      }
    }

    expect(violations, violations.join("\n")).toEqual([]);
  });

  it("validates Stage 4 purified data tables (palettes, starterCapsule) against PALETTE_IDS, SWATCH_CATALOG, WARDROBE_TRACKS, GARMENT_TRACKS_BY_TYPE, and ELIGIBLE_FINISHES_BY_GARMENT_TYPE (#78)", () => {
    const violations: string[] = [];

    expect(PALETTE_DEFINITIONS.length).toBe(8);
    expect(new Set(PALETTE_DEFINITIONS.map((entry) => entry.id)).size).toBe(8);
    expect(PALETTE_DEFINITIONS.map((entry) => entry.id)).toEqual([
      ...PALETTE_IDS,
    ]);
    expect(Object.keys(PALETTE_DEFINITIONS_BY_ID).sort()).toEqual(
      [...PALETTE_IDS].sort(),
    );
    expect(DEFAULT_PALETTE_ID).toBe("mid-cool");
    expect(DEFAULT_COLOR_APPETITE).toBe("balanced");
    expect(ACCENT_COUNT_BY_APPETITE).toEqual({
      minimal: 1,
      balanced: 2,
      rich: 3,
    });
    expect(SWATCH_CATALOG_LIST).toEqual(Object.values(SWATCH_CATALOG));
    const seenCatalogHexes = new Set<string>();
    for (const [swatchId, swatch] of Object.entries(SWATCH_CATALOG)) {
      const normalizedHex = swatch.hex.trim().toUpperCase();
      if (!/^#[0-9A-F]{6}$/.test(normalizedHex)) {
        violations.push(
          `SWATCH_CATALOG[${swatchId}]: invalid hex ${swatch.hex}`,
        );
      }
      if (seenCatalogHexes.has(normalizedHex)) {
        violations.push(
          `SWATCH_CATALOG[${swatchId}]: duplicate hex ${normalizedHex}`,
        );
      }
      seenCatalogHexes.add(normalizedHex);
    }
    // #93: near-neutral whites carry no hue, so channel ordering is the only
    // temperature signal — cool-tagged whites must have blue > red and
    // warm-tagged whites red > blue.
    const whiteFamily = new Set([
      "Crisp White",
      "Soft White",
      "White",
      "Off-White",
      "Cream",
      "Ivory",
    ]);
    for (const [swatchId, swatch] of Object.entries(SWATCH_CATALOG)) {
      if (!whiteFamily.has(swatch.name)) continue;
      const r = Number.parseInt(swatch.hex.slice(1, 3), 16);
      const b = Number.parseInt(swatch.hex.slice(5, 7), 16);
      if (swatch.temperature === "cool" && b <= r) {
        violations.push(
          `SWATCH_CATALOG[${swatchId}]: cool white has blue ${b} <= red ${r}`,
        );
      }
      if (swatch.temperature === "warm" && r <= b) {
        violations.push(
          `SWATCH_CATALOG[${swatchId}]: warm white has red ${r} <= blue ${b}`,
        );
      }
    }
    expect(PALETTES.map((entry) => entry.id)).toEqual([...PALETTE_IDS]);
    for (const paletteId of PALETTE_IDS) {
      expect(getPalette(paletteId)).toBe(PALETTES_BY_ID[paletteId]);
      expect(
        resolvePalette(paletteId, undefined, {
          vibrancy: undefined,
          harmony: undefined,
        }),
      ).toEqual(resolvePalette(paletteId));
      expect(resolvePalette(paletteId)).toEqual(
        resolvePalette(paletteId, DEFAULT_COLOR_APPETITE, {
          vibrancy: DEFAULT_PALETTE_VIBRANCY,
          harmony: DEFAULT_PALETTE_HARMONY,
        }),
      );
    }

    const swatchArrayFields = [
      "anchors",
      "topsAndLayers",
      "accents",
      "compatibleAccents",
      "richAccents",
      "vividAccents",
      "compressedAnchors",
      "compressedTops",
      "tonalTops",
      "tonalAccents",
      "pastelTops",
      "pastelAccents",
    ] as const;

    for (const definition of PALETTE_DEFINITIONS) {
      if (PALETTE_DEFINITIONS_BY_ID[definition.id] !== definition) {
        violations.push(
          `PALETTE_DEFINITIONS_BY_ID[${definition.id}] does not match PALETTE_DEFINITIONS entry`,
        );
      }
      for (const field of swatchArrayFields) {
        const swatchIds = definition[field];
        if (swatchIds.length === 0) {
          violations.push(
            `PALETTE_DEFINITIONS[${definition.id}].${field} must not be empty`,
          );
        }
        for (const swatchId of swatchIds) {
          if (!Object.hasOwn(SWATCH_CATALOG, swatchId)) {
            violations.push(
              `PALETTE_DEFINITIONS[${definition.id}].${field}: unknown SwatchId "${swatchId}"`,
            );
          }
        }
      }
      if (
        definition.accents.length !== 3 ||
        new Set(definition.accents).size !== 3
      ) {
        violations.push(
          `PALETTE_DEFINITIONS[${definition.id}].accents must contain exactly 3 distinct SwatchIds`,
        );
      }
      if (definition.accentOverridesByTrack !== undefined) {
        const anchorAndTopNames = new Set(
          [
            ...definition.anchors,
            ...definition.topsAndLayers,
            ...definition.compressedAnchors,
            ...definition.compressedTops,
          ]
            .filter((id) => Object.hasOwn(SWATCH_CATALOG, id))
            .map((id) => SWATCH_CATALOG[id].name),
        );
        const compatibleSet = new Set(definition.compatibleAccents);
        for (const [trackKey, overrideIds] of Object.entries(
          definition.accentOverridesByTrack,
        )) {
          if (
            !(WARDROBE_TRACKS as readonly string[]).includes(trackKey) ||
            trackKey === "gender-neutral"
          ) {
            violations.push(
              `PALETTE_DEFINITIONS[${definition.id}].accentOverridesByTrack: invalid or disallowed track key "${trackKey}" (gender-neutral must resolve directly to accents)`,
            );
            continue;
          }
          if (
            overrideIds === undefined ||
            overrideIds.length !== 3 ||
            new Set(overrideIds).size !== 3
          ) {
            violations.push(
              `PALETTE_DEFINITIONS[${definition.id}].accentOverridesByTrack[${trackKey}] must contain 3 distinct SwatchIds`,
            );
            continue;
          }
          for (const swatchId of overrideIds) {
            if (!Object.hasOwn(SWATCH_CATALOG, swatchId)) {
              violations.push(
                `PALETTE_DEFINITIONS[${definition.id}].accentOverridesByTrack[${trackKey}]: unknown SwatchId "${swatchId}"`,
              );
              continue;
            }
            const catalogEntry = SWATCH_CATALOG[swatchId];
            if (anchorAndTopNames.has(catalogEntry.name)) {
              violations.push(
                `PALETTE_DEFINITIONS[${definition.id}].accentOverridesByTrack[${trackKey}]: "${swatchId}" (${catalogEntry.name}) overlaps anchors/topsAndLayers`,
              );
            }
            if (!compatibleSet.has(swatchId)) {
              violations.push(
                `PALETTE_DEFINITIONS[${definition.id}].accentOverridesByTrack[${trackKey}]: "${swatchId}" missing from compatibleAccents`,
              );
            }
            if (
              definition.characteristics.chroma === "muted" &&
              catalogEntry.chroma === "clear"
            ) {
              violations.push(
                `PALETTE_DEFINITIONS[${definition.id}].accentOverridesByTrack[${trackKey}]: clear-chroma "${swatchId}" disallowed on muted palette`,
              );
            }
          }
        }
      }
      if (!Object.hasOwn(SWATCH_CATALOG, definition.contrastAccent)) {
        violations.push(
          `PALETTE_DEFINITIONS[${definition.id}].contrastAccent: unknown SwatchId "${definition.contrastAccent}"`,
        );
      }
      if (definition.avoid.length === 0) {
        violations.push(
          `PALETTE_DEFINITIONS[${definition.id}].avoid must not be empty`,
        );
      }
      for (const [label, sampleHexes] of definition.avoid) {
        if (label.trim().length === 0 || sampleHexes.length === 0) {
          violations.push(
            `PALETTE_DEFINITIONS[${definition.id}].avoid: invalid entry "${label}"`,
          );
        }
        for (const hex of sampleHexes) {
          if (!/^#[0-9A-Fa-f]{6}$/.test(hex)) {
            violations.push(
              `PALETTE_DEFINITIONS[${definition.id}].avoid[${label}]: invalid hex "${hex}"`,
            );
          }
        }
      }
      if (definition.id === "crisp-cool") {
        if (definition.contrastCautions.length !== 0) {
          violations.push(
            `PALETTE_DEFINITIONS[${definition.id}].contrastCautions must be empty`,
          );
        }
      } else if (definition.contrastCautions.length === 0) {
        violations.push(
          `PALETTE_DEFINITIONS[${definition.id}].contrastCautions must not be empty`,
        );
      }
      for (const [
        label,
        sampleHexes,
        swatchIds,
      ] of definition.contrastCautions) {
        if (label.trim().length === 0 || sampleHexes.length === 0) {
          violations.push(
            `PALETTE_DEFINITIONS[${definition.id}].contrastCautions: invalid entry "${label}"`,
          );
        }
        for (const hex of sampleHexes) {
          if (!/^#[0-9A-Fa-f]{6}$/.test(hex)) {
            violations.push(
              `PALETTE_DEFINITIONS[${definition.id}].contrastCautions[${label}]: invalid hex "${hex}"`,
            );
          }
        }
        if (swatchIds === undefined || swatchIds.length === 0) {
          violations.push(
            `PALETTE_DEFINITIONS[${definition.id}].contrastCautions[${label}]: swatchIds must be non-empty`,
          );
        } else {
          for (const swatchId of swatchIds) {
            if (!Object.hasOwn(SWATCH_CATALOG, swatchId)) {
              violations.push(
                `PALETTE_DEFINITIONS[${definition.id}].contrastCautions[${label}]: unknown SwatchId "${swatchId}"`,
              );
            }
          }
        }
      }
    }

    expect(Object.keys(STARTER_TEMPLATES_BY_TRACK).sort()).toEqual(
      [...WARDROBE_TRACKS].sort(),
    );
    expect(STARTER_TEMPLATES_BY_TRACK.menswear).toBe(MENSWEAR_TEMPLATES);
    expect(STARTER_TEMPLATES_BY_TRACK.womenswear).toBe(WOMENSWEAR_TEMPLATES);
    expect(STARTER_TEMPLATES_BY_TRACK["gender-neutral"]).toBe(
      GENDER_NEUTRAL_TEMPLATES,
    );

    for (const track of WARDROBE_TRACKS) {
      const templates = STARTER_TEMPLATES_BY_TRACK[track];
      const seenSlotKeys = new Set<string>();
      const seenGarmentTypes = new Set<GarmentType>();

      for (const template of templates) {
        if (!GARMENT_TRACKS_BY_TYPE[template.garmentType].includes(track)) {
          violations.push(
            `STARTER_TEMPLATES_BY_TRACK[${track}]: garmentType "${template.garmentType}" is not in GARMENT_TRACKS_BY_TYPE`,
          );
        }
        if (
          template.titleSuffix.trim().length === 0 ||
          template.notes.trim().length === 0
        ) {
          violations.push(
            `STARTER_TEMPLATES_BY_TRACK[${track}][${template.slotKey}]: titleSuffix and notes must be non-empty`,
          );
        }
        if (seenSlotKeys.has(template.slotKey)) {
          violations.push(
            `STARTER_TEMPLATES_BY_TRACK[${track}]: duplicate slotKey "${template.slotKey}"`,
          );
        }
        seenSlotKeys.add(template.slotKey);

        if (seenGarmentTypes.has(template.garmentType)) {
          violations.push(
            `STARTER_TEMPLATES_BY_TRACK[${track}]: duplicate garmentType "${template.garmentType}"`,
          );
        }
        seenGarmentTypes.add(template.garmentType);

        if (template.notesByFinish) {
          const validFinishes: ReadonlySet<string> =
            ELIGIBLE_FINISHES_BY_GARMENT_TYPE[template.garmentType] ??
            new Set();
          for (const finish of Object.keys(template.notesByFinish)) {
            if (!validFinishes.has(finish)) {
              violations.push(
                `STARTER_TEMPLATES_BY_TRACK[${track}][${template.slotKey}].notesByFinish: invalid finish "${finish}" for garmentType "${template.garmentType}"`,
              );
            }
          }
        }
      }

      for (const garmentType of GARMENT_TYPES) {
        // Issue #109: sock groups seed from computeSockDemand via the
        // dedicated sock pass, not from STARTER_TEMPLATES — they are
        // deliberately template-free on every track.
        if (isSockGarmentType(garmentType)) {
          continue;
        }
        if (
          GARMENT_TRACKS_BY_TYPE[garmentType].includes(track) &&
          !seenGarmentTypes.has(garmentType)
        ) {
          violations.push(
            `STARTER_TEMPLATES_BY_TRACK[${track}]: missing template for track-eligible garmentType "${garmentType}"`,
          );
        }
      }
    }

    expect(violations, violations.join("\n")).toEqual([]);
  });

  it("keeps swatch-hex fixtures in tests/color.test.ts registered and synced with SWATCH_CATALOG (#102 reflect)", () => {
    // #102's catalog retune is silent-if-missed (pure helpers accept any
    // well-formed hex), so every catalog-swatch hex literal used as a
    // tests/color.test.ts fixture is registered below; non-swatch exempt.
    const colorTestSwatchHexFixtures = {
      "Dark Brown": "#4A372D",
      Tan: "#946D46",
      Black: "#1C1E21",
      Sand: "#CFC0A6",
      Charcoal: "#363B40",
      Navy: "#1E2A3A",
      "Soft White": "#EFEDE8",
      Taupe: "#83766B",
      Burgundy: "#6B3442",
      Emerald: "#1D7A54",
      Espresso: "#3B261D",
    } as const;

    const catalogHexByName = new Map<string, string>();
    for (const swatch of SWATCH_CATALOG_LIST) {
      catalogHexByName.set(swatch.name, swatch.hex);
    }

    const colorTestSource = readFileSync(
      join(ROOT_DIR, "tests", "color.test.ts"),
      "utf8",
    );
    const violations: string[] = [];

    for (const [name, hex] of Object.entries(colorTestSwatchHexFixtures)) {
      const catalogHex = catalogHexByName.get(name);
      if (catalogHex !== hex) {
        violations.push(
          `tests/color.test.ts fixture "${name}" pins ${hex} but SWATCH_CATALOG has ${catalogHex ?? "no swatch of that name"} — sync the literal after a retune`,
        );
      }
      if (!colorTestSource.includes(hex)) {
        violations.push(
          `tests/color.test.ts no longer uses the registered ${name} hex ${hex} — update this registry`,
        );
      }
    }

    // Completeness: a catalog-swatch hex literal added to tests/color.test.ts
    // without a registry entry above fails loudly instead of silently
    // detaching from the catalog on the next retune.
    const catalogHexes = new Set<string>(
      SWATCH_CATALOG_LIST.map((swatch) => swatch.hex.toUpperCase()),
    );
    const registeredHexes = new Set<string>(
      Object.values(colorTestSwatchHexFixtures).map((hex) => hex.toUpperCase()),
    );
    for (const match of colorTestSource.matchAll(/#[0-9A-Fa-f]{6}\b/g)) {
      const hex = match[0].toUpperCase();
      if (catalogHexes.has(hex) && !registeredHexes.has(hex)) {
        violations.push(
          `tests/color.test.ts uses catalog swatch hex ${hex} without a colorTestSwatchHexFixtures registry entry`,
        );
      }
    }

    expect(violations, violations.join("\n")).toEqual([]);
  });

  it("keeps singleton role-query names free of bare unanchored swatch-name regexes (#110 reflect)", () => {
    // #110 injected swatch names into accessible names, so a bare unanchored
    // swatch-name regex goes vacuously green until a multi-match crash:
    // anchor (^/$), phrase-embed, or assert structurally; AllByRole exempt.
    const swatchNames = new Set(
      SWATCH_CATALOG_LIST.map((swatch) => swatch.name),
    );
    const testFiles = readdirSync(join(ROOT_DIR, "tests")).filter((file) =>
      /\.test\.tsx?$/.test(file),
    );
    // Non-vacuity guard: a path mistake must not silently empty the sweep.
    // The #110 disclosure sweeps' home anchors the suite (survives the
    // monolith deletion that completes the #107 split).
    expect(testFiles).toContain("seedDriftReference.test.ts");
    expect(testFiles).toContain("invariants.ui-profile.test.ts");

    const singletonRoleQueryNamePattern =
      /\b(?:get|query|find)ByRole\(\s*(["'])[^"']+\1\s*,\s*\{[^{}]*?name:\s*\/([^/\n]+)\/[a-z]*/g;
    // Positive control, split across fragments so this file's own source
    // scan cannot match the control text: the scanner must keep catching
    // the exact pre-#110 failure shape, so an edit that silences the
    // scanner fails here instead of turning the sweep vacuously green.
    const controlSource = [
      "queryByRole",
      '("button", { name: /Burgundy/i })',
    ].join("");
    const controlMatches = [
      ...controlSource.matchAll(singletonRoleQueryNamePattern),
    ];
    expect(controlMatches.map((match) => match[2])).toEqual(["Burgundy"]);

    const violations: string[] = [];
    for (const file of testFiles) {
      const content = readFileSync(join(ROOT_DIR, "tests", file), "utf8");
      for (const match of content.matchAll(singletonRoleQueryNamePattern)) {
        const pattern = match[2] ?? "";
        if (pattern.startsWith("^") || pattern.endsWith("$")) {
          continue;
        }
        if (!swatchNames.has(pattern)) {
          continue;
        }
        const line = content.slice(0, match.index ?? 0).split("\n").length;
        violations.push(
          `${file}:${line}: singleton role query uses bare unanchored swatch-name regex /${pattern}/ — anchor it, embed it in a longer phrase, or assert structurally`,
        );
      }
    }

    expect(violations, violations.join("\n")).toEqual([]);
  });

  it("validates Issue #84 extracted policy tables, pass partitioning, finish-note completeness, and focal-multiplier clamping (#84 reflect)", () => {
    const violations: string[] = [];
    const validGarmentTypes = new Set<string>(GARMENT_TYPES);
    const validCategories = new Set<string>(GARMENT_CATEGORIES);

    // 1. scheduleSizingTables scalar caps & thresholds: positive integers, consistent pool bounds, zero dead exports.
    const sizingScalars = {
      MAX_MENSWEAR_JOGGERS,
      MAX_LOUNGE_SHORTS,
      MAX_LOUNGE_BOTTOM_POOL,
      TIE_DAYS_PER_ROTATION,
      SNEAKER_ROTATION_THRESHOLD_DAYS,
    } as const;
    for (const [name, value] of Object.entries(sizingScalars)) {
      if (!Number.isInteger(value) || value <= 0) {
        violations.push(
          `scheduleSizingTables.${name}: must be a positive integer, got ${value}`,
        );
      }
    }
    if (MAX_LOUNGE_BOTTOM_POOL < MAX_LOUNGE_SHORTS) {
      violations.push(
        `scheduleSizingTables: MAX_LOUNGE_BOTTOM_POOL (${MAX_LOUNGE_BOTTOM_POOL}) < MAX_LOUNGE_SHORTS (${MAX_LOUNGE_SHORTS})`,
      );
    }
    // #92: a linen-cotton short-sleeve shirt worn solo never out-wears a
    // collared shirt (polo parity).
    if (WEARS_PER_WASH.shortSleeveShirt > WEARS_PER_WASH.buttonDownCasual) {
      violations.push(
        `scheduleSizingTables.WEARS_PER_WASH.shortSleeveShirt (${WEARS_PER_WASH.shortSleeveShirt}) must not exceed buttonDownCasual (${WEARS_PER_WASH.buttonDownCasual})`,
      );
    }
    if (WEARS_PER_WASH.shortSleeveShirt > WEARS_PER_WASH.buttonDown) {
      violations.push(
        `scheduleSizingTables.WEARS_PER_WASH.shortSleeveShirt (${WEARS_PER_WASH.shortSleeveShirt}) must not exceed buttonDown (${WEARS_PER_WASH.buttonDown})`,
      );
    }
    const sizingTablesSource = readFileSync(
      join(SRC_DIR, "data", "scheduleSizingTables.ts"),
      "utf8",
    );
    const sizingLogicSource = readFileSync(
      join(SRC_DIR, "lib", "seeding", "scheduleSizing.ts"),
      "utf8",
    )
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/\/\/.*$/gm, "");
    for (const match of sizingTablesSource.matchAll(
      /^export const ([A-Z0-9_]+)\s*=\s*\d+;/gm,
    )) {
      const exportName = match[1];
      if (
        exportName &&
        !new RegExp(`\\b${exportName}\\b`).test(sizingLogicSource)
      ) {
        violations.push(
          `scheduleSizingTables.${exportName}: exported scalar constant is unused in scheduleSizing.ts`,
        );
      }
    }

    // 2. FOCAL_MULTIPLIER_BY_GARMENT_TYPE & getFocalMultiplier clamping contract.
    for (const [garmentType, multipliers] of Object.entries(
      FOCAL_MULTIPLIER_BY_GARMENT_TYPE,
    )) {
      if (!validGarmentTypes.has(garmentType)) {
        violations.push(
          `FOCAL_MULTIPLIER_BY_GARMENT_TYPE: unknown garment type "${garmentType}"`,
        );
        continue;
      }
      if (!multipliers || multipliers.length === 0) {
        violations.push(
          `FOCAL_MULTIPLIER_BY_GARMENT_TYPE[${garmentType}]: must be non-empty`,
        );
        continue;
      }
      let hasPositive = false;
      for (const multiplier of multipliers) {
        if (!Number.isFinite(multiplier) || multiplier < 0) {
          violations.push(
            `FOCAL_MULTIPLIER_BY_GARMENT_TYPE[${garmentType}]: multiplier must be finite >= 0, got ${multiplier}`,
          );
        }
        if (multiplier > 0) {
          hasPositive = true;
        }
      }
      if (!hasPositive) {
        violations.push(
          `FOCAL_MULTIPLIER_BY_GARMENT_TYPE[${garmentType}]: dead all-zero entry`,
        );
      }
    }
    for (const garmentType of GARMENT_TYPES) {
      const multipliers = FOCAL_MULTIPLIER_BY_GARMENT_TYPE[garmentType];
      if (multipliers === undefined) {
        if (
          getFocalMultiplier(garmentType, 0) !== 0 ||
          getFocalMultiplier(garmentType, 2) !== 0
        ) {
          violations.push(
            `getFocalMultiplier(${garmentType}): unmapped type must return 0`,
          );
        }
        continue;
      }
      if (getFocalMultiplier(garmentType, -1) !== multipliers[0]) {
        violations.push(
          `getFocalMultiplier(${garmentType}, -1): failed to clamp negative ordinal to index 0`,
        );
      }
      for (let i = 0; i < multipliers.length; i += 1) {
        if (getFocalMultiplier(garmentType, i) !== multipliers[i]) {
          violations.push(
            `getFocalMultiplier(${garmentType}, ${i}): mismatch against FOCAL_MULTIPLIER_BY_GARMENT_TYPE`,
          );
        }
      }
      const tail = multipliers[multipliers.length - 1];
      if (getFocalMultiplier(garmentType, multipliers.length + 5) !== tail) {
        violations.push(
          `getFocalMultiplier(${garmentType}, ${multipliers.length + 5}): failed to clamp high ordinal to tail`,
        );
      }
    }

    // 3. TARGET_ACCENT_RATIO_BY_APPETITE coverage, bounds, and monotonicity.
    const ratioKeys = Object.keys(TARGET_ACCENT_RATIO_BY_APPETITE).sort();
    const expectedAppetiteKeys = [...COLOR_APPETITES].sort();
    if (
      ratioKeys.length !== expectedAppetiteKeys.length ||
      ratioKeys.some((key, idx) => key !== expectedAppetiteKeys[idx])
    ) {
      violations.push(
        `TARGET_ACCENT_RATIO_BY_APPETITE: key set [${ratioKeys.join(", ")}] does not match COLOR_APPETITES [${expectedAppetiteKeys.join(", ")}]`,
      );
    }
    for (const appetite of COLOR_APPETITES) {
      const ratio = TARGET_ACCENT_RATIO_BY_APPETITE[appetite];
      if (!Number.isFinite(ratio) || ratio <= 0 || ratio >= 1) {
        violations.push(
          `TARGET_ACCENT_RATIO_BY_APPETITE[${appetite}]: must be strictly inside (0, 1), got ${ratio}`,
        );
      }
    }
    if (
      !(
        TARGET_ACCENT_RATIO_BY_APPETITE.minimal <
          TARGET_ACCENT_RATIO_BY_APPETITE.balanced &&
        TARGET_ACCENT_RATIO_BY_APPETITE.balanced <
          TARGET_ACCENT_RATIO_BY_APPETITE.rich
      )
    ) {
      violations.push(
        "TARGET_ACCENT_RATIO_BY_APPETITE: must increase strictly minimal < balanced < rich",
      );
    }

    // 4. garmentCoaching 5-pass partition completeness & sub-table consistency.
    const orderedPassLists: readonly (readonly [
      string,
      readonly GarmentType[],
    ])[] = [
      ["PASS_1_PRIMARY_BOTTOM_TYPES", PASS_1_PRIMARY_BOTTOM_TYPES],
      ["PASS_1_ORDERED_TYPES", PASS_1_ORDERED_TYPES],
      ["PASS_2_ORDERED_TYPES", PASS_2_ORDERED_TYPES],
      ["PASS_3_ORDERED_TYPES", PASS_3_ORDERED_TYPES],
      ["PASS_4B_ORDERED_TYPES", PASS_4B_ORDERED_TYPES],
      ["PASS_5_ORDERED_TYPES", PASS_5_ORDERED_TYPES],
    ];
    for (const [listName, list] of orderedPassLists) {
      if (list.length === 0) {
        violations.push(`${listName}: must not be empty`);
      }
      if (new Set(list).size !== list.length) {
        violations.push(`${listName}: contains duplicate garment types`);
      }
      for (const garmentType of list) {
        if (!validGarmentTypes.has(garmentType)) {
          violations.push(`${listName}: unknown garment type "${garmentType}"`);
        }
      }
    }

    const pass1Set = new Set<GarmentType>(PASS_1_ORDERED_TYPES);
    const pass2Set = new Set<GarmentType>(PASS_2_ORDERED_TYPES);
    const pass3Set = new Set<GarmentType>(PASS_3_ORDERED_TYPES);
    const pass4BSet = new Set<GarmentType>(PASS_4B_ORDERED_TYPES);
    const pass3And4BSet = new Set<GarmentType>([
      ...PASS_3_ORDERED_TYPES,
      ...PASS_4B_ORDERED_TYPES,
    ]);
    const pass5Set = new Set<GarmentType>(PASS_5_ORDERED_TYPES);

    const stageGroups: readonly (readonly [
      string,
      ReadonlySet<GarmentType>,
    ])[] = [
      ["PASS_1", pass1Set],
      ["PASS_2", pass2Set],
      ["PASS_3_OR_4B", pass3And4BSet],
      ["PASS_5", pass5Set],
    ];
    const coveredPassTypes = new Set<GarmentType>();
    for (const [groupName, groupSet] of stageGroups) {
      for (const garmentType of groupSet) {
        if (coveredPassTypes.has(garmentType)) {
          violations.push(
            `styleCoach pass partition: "${garmentType}" appears in ${groupName} and an earlier disjoint pass`,
          );
        }
        coveredPassTypes.add(garmentType);
      }
    }
    for (const garmentType of GARMENT_TYPES) {
      // Issue #109: sock groups mint in the dedicated sock pass outside the
      // styleCoach ledger (computeSockDemand + mintSockItem), so they never
      // route through PASS_1..5.
      if (isSockGarmentType(garmentType)) {
        continue;
      }
      if (!coveredPassTypes.has(garmentType)) {
        violations.push(
          `styleCoach pass partition: "${garmentType}" omitted from PASS_1..5_ORDERED_TYPES`,
        );
      }
    }

    for (const garmentType of PASS_1_PRIMARY_BOTTOM_TYPES) {
      if (getFocalMultiplier(garmentType, 1) > 0) {
        // #85: the Pass 4B exception applies only to focal secondary types —
        // secondary ordinals route through Pass 4A/4B, never Pass 1B.
        if (!pass4BSet.has(garmentType)) {
          violations.push(
            `PASS_4B_ORDERED_TYPES: "${garmentType}" has a positive ordinal-1 focal multiplier, so secondary ordinals must route through Pass 4A/4B (#85), not Pass 1B`,
          );
        }
        if (pass1Set.has(garmentType)) {
          violations.push(
            `PASS_1_ORDERED_TYPES: "${garmentType}" has a positive ordinal-1 focal multiplier and must not be allocated in Pass 1B (#85)`,
          );
        }
      } else if (!pass1Set.has(garmentType)) {
        violations.push(
          `PASS_1_PRIMARY_BOTTOM_TYPES: "${garmentType}" missing from PASS_1_ORDERED_TYPES`,
        );
      }
    }
    // #85: Pass 1B claims every ordinal of its member types with Pass-1
    // tiers before the Pass 4A ROI budget runs, so a member carrying any
    // positive focal multiplier at ordinals >= 1 both bypasses the accent
    // competition and gets tiered like a utility anchor — the bug class the
    // removed per-slot work-dress accent hack papered over. Pass 1B is for
    // non-focal utility anchors; focal secondary ordinals route through
    // Pass 4A/4B membership instead.
    for (const garmentType of PASS_1_ORDERED_TYPES) {
      const multipliers = FOCAL_MULTIPLIER_BY_GARMENT_TYPE[garmentType];
      if (multipliers === undefined) {
        continue;
      }
      for (let ordinal = 1; ordinal <= multipliers.length; ordinal += 1) {
        if (getFocalMultiplier(garmentType, ordinal) > 0) {
          violations.push(
            `PASS_1_ORDERED_TYPES: "${garmentType}" has a positive focal multiplier at ordinals >= 1, so it must route secondary ordinals through Pass 4A/4B (#85), not Pass 1B`,
          );
          break;
        }
      }
    }
    if (PASS_4B_EXEMPT_UTILITY_TOP_TYPES.size === 0) {
      violations.push("PASS_4B_EXEMPT_UTILITY_TOP_TYPES: must not be empty");
    }
    for (const garmentType of PASS_4B_EXEMPT_UTILITY_TOP_TYPES) {
      if (!pass3Set.has(garmentType) || !pass4BSet.has(garmentType)) {
        violations.push(
          `PASS_4B_EXEMPT_UTILITY_TOP_TYPES: "${garmentType}" must be in both PASS_3_ORDERED_TYPES and PASS_4B_ORDERED_TYPES`,
        );
      }
    }
    if (PASS_5_ACCENT_ELIGIBLE_TYPES.size === 0) {
      violations.push("PASS_5_ACCENT_ELIGIBLE_TYPES: must not be empty");
    }
    for (const garmentType of PASS_5_ACCENT_ELIGIBLE_TYPES) {
      if (!pass5Set.has(garmentType)) {
        violations.push(
          `PASS_5_ACCENT_ELIGIBLE_TYPES: "${garmentType}" missing from PASS_5_ORDERED_TYPES`,
        );
      }
    }
    if (PASS_5_ALWAYS_ACCENT_TYPES.size === 0) {
      violations.push("PASS_5_ALWAYS_ACCENT_TYPES: must not be empty");
    }
    for (const garmentType of PASS_5_ALWAYS_ACCENT_TYPES) {
      if (!PASS_5_ACCENT_ELIGIBLE_TYPES.has(garmentType)) {
        violations.push(
          `PASS_5_ALWAYS_ACCENT_TYPES: "${garmentType}" is dead unless also in PASS_5_ACCENT_ELIGIBLE_TYPES`,
        );
      }
    }
    // #141 reflect: every exported ReadonlySet<GarmentType> in the purified
    // garmentCoaching table must be triaged into garmentTypeSetTables below —
    // a future curated set fails loudly here instead of shipping unpinned
    // (the #59/#139 untriated-addition-fails-by-default mold).
    const garmentTypeSetTables: readonly (readonly [
      string,
      ReadonlySet<GarmentType>,
    ])[] = [
      ["CARRY_AND_EVENING_ACCESSORY_TYPES", CARRY_AND_EVENING_ACCESSORY_TYPES],
      ["FLAGSHIP_OVERCOAT_LEAD_TYPES", FLAGSHIP_OVERCOAT_LEAD_TYPES],
      ["FORMAL_ACCESSORY_TYPES", FORMAL_ACCESSORY_TYPES],
      ["LOUNGE_BOTTOM_TYPES", LOUNGE_BOTTOM_TYPES],
      ["NAVY_TRIAD_TYPES", NAVY_TRIAD_TYPES],
      ["OXBLOOD_SECONDARY_ALLOWED_TYPES", OXBLOOD_SECONDARY_ALLOWED_TYPES],
      ["PASS_4B_EXEMPT_UTILITY_TOP_TYPES", PASS_4B_EXEMPT_UTILITY_TOP_TYPES],
      ["PASS_5_ACCENT_ELIGIBLE_TYPES", PASS_5_ACCENT_ELIGIBLE_TYPES],
      ["PASS_5_ALWAYS_ACCENT_TYPES", PASS_5_ALWAYS_ACCENT_TYPES],
      ["SOFT_SHOE_TYPES", SOFT_SHOE_TYPES],
      ["VIVID_ELIGIBLE_GARMENT_TYPES", VIVID_ELIGIBLE_GARMENT_TYPES],
    ];
    for (const [setName, set] of garmentTypeSetTables) {
      if (set.size === 0) {
        violations.push(`${setName}: must not be empty`);
      }
      for (const garmentType of set) {
        if (!validGarmentTypes.has(garmentType)) {
          violations.push(`${setName}: unknown garment type "${garmentType}"`);
        }
      }
    }
    const triagedTypeSetNames = new Set(
      garmentTypeSetTables.map(([setName]) => setName),
    );
    const garmentCoachingSource = readFileSync(
      join(ROOT_DIR, "src", "data", "garmentCoaching.ts"),
      "utf8",
    );
    const exportedTypeSetNames = [
      ...garmentCoachingSource.matchAll(
        /export const\s+(\w+):\s*ReadonlySet<GarmentType>/g,
      ),
    ].flatMap((match) => {
      // noUncheckedIndexedAccess: the capture group reads as
      // string | undefined until guarded — no bare index access (#137).
      const name = match[1];
      return name === undefined ? [] : [name];
    });
    for (const name of exportedTypeSetNames) {
      if (!triagedTypeSetNames.has(name)) {
        violations.push(
          `garmentCoaching.${name}: exported ReadonlySet<GarmentType> not triaged into the garment-type-set validation table (#141 reflect)`,
        );
      }
    }

    if (
      new Set(BRIGHT_POP_CATEGORY_ORDER).size !==
      BRIGHT_POP_CATEGORY_ORDER.length
    ) {
      violations.push(
        "BRIGHT_POP_CATEGORY_ORDER: contains duplicate categories",
      );
    }
    for (const category of BRIGHT_POP_CATEGORY_ORDER) {
      if (!validCategories.has(category)) {
        violations.push(
          `BRIGHT_POP_CATEGORY_ORDER: unknown category "${category}"`,
        );
      }
      if (category === "Bottoms") {
        violations.push(
          'BRIGHT_POP_CATEGORY_ORDER: must exclude "Bottoms" (#99 rule)',
        );
      }
    }
    const expectedBrightPopCategories = GARMENT_CATEGORIES.filter(
      (category) => category !== "Bottoms",
    );
    if (
      [...BRIGHT_POP_CATEGORY_ORDER].sort().join("|") !==
      [...expectedBrightPopCategories].sort().join("|")
    ) {
      violations.push(
        "BRIGHT_POP_CATEGORY_ORDER: must cover every non-Bottoms category",
      );
    }

    // 5. Bidirectional ELIGIBLE_FINISHES_BY_GARMENT_TYPE -> notesByFinish check:
    // every non-smooth-leather eligible finish has non-empty template copy.
    for (const track of WARDROBE_TRACKS) {
      for (const template of STARTER_TEMPLATES_BY_TRACK[track]) {
        const eligibleFinishes =
          ELIGIBLE_FINISHES_BY_GARMENT_TYPE[template.garmentType];
        if (!eligibleFinishes) {
          continue;
        }
        for (const finish of eligibleFinishes) {
          if (finish === "smooth-leather") {
            continue;
          }
          const finishCopy = template.notesByFinish?.[finish];
          if (!finishCopy || finishCopy.trim().length === 0) {
            violations.push(
              `STARTER_TEMPLATES_BY_TRACK[${track}][${template.slotKey}].notesByFinish: missing copy for eligible non-leather finish "${finish}"`,
            );
          }
        }
      }
    }

    expect(violations, violations.join("\n")).toEqual([]);
  });

  it("keeps every starter slotKey parsing as ordinal 1 so capsule-priority ids stay unambiguous (#67)", () => {
    // getStarterSlotOrdinal treats a trailing -<digits> in starter ids as the
    // allocateUniqueId ordinal (-2, -3, ...). A slotKey ending in digits would
    // make its own #1 id parse as a later ordinal and collide with the stem
    // slot's ordinal expansions, so template authors must never name one that way.
    const violations: string[] = [];
    for (const track of WARDROBE_TRACKS) {
      for (const template of getStarterTemplates(track)) {
        const firstSlotId = `starter-mid-cool-${template.slotKey}`;
        if (getStarterSlotOrdinal(firstSlotId) !== 1) {
          violations.push(
            `${track}: #1 id "${firstSlotId}" must parse as ordinal 1 — slotKeys may not end in -<digits>`,
          );
        }
      }
    }
    expect(violations).toEqual([]);
  });

  it("mints only starter- ids across every seeding surface so provenance stays derivable from the id convention (#207)", () => {
    // ADR 0007: item provenance is derived from the id convention, not a
    // schema field — sync's trim/baseline/absorber accounting treats any
    // non-starter id as user content. That derivation is only sound if the
    // engine mints starter- ids and nothing else, swept across every
    // palette x track plus a heavier routine that exercises minted surplus
    // suffixes (-2, -3, ...).
    const violations: string[] = [];
    const heavyRoutine: StarterRoutine = {
      coverage: {
        lounge: "3-5-days",
        everyday: "3-5-days",
        "smart-casual": "3-5-days",
        "business-casual": "3-5-days",
        formal: "3-5-days",
      },
      climate: "four-season",
    };
    const surfaces: [PaletteId, StarterRoutine, WardrobeTrack][] = [];
    for (const paletteId of PALETTE_IDS) {
      for (const track of WARDROBE_TRACKS) {
        surfaces.push([paletteId, DEFAULT_STARTER_ROUTINE, track]);
      }
    }
    surfaces.push(["light-cool", heavyRoutine, "menswear"]);

    let mintedCount = 0;
    for (const [paletteId, routine, track] of surfaces) {
      for (const item of buildSeededCloset(
        paletteId,
        routine,
        "balanced",
        undefined,
        track,
      )) {
        mintedCount += 1;
        if (!isSeededItemId(item.id)) {
          violations.push(
            `${paletteId} (${track}): seeded item id "${item.id}" does not satisfy isSeededItemId`,
          );
        }
      }
    }
    expect(mintedCount).toBeGreaterThan(0);
    expect(violations).toEqual([]);

    // Representative user-side ids (the exact fixtures used across the
    // suite) must classify as user content, never as engine-minted.
    for (const userId of [
      "2fb0c36c-58a9-4885-b41d-59136fabfb6d",
      "item-manual-1",
      "custom-vivid-casual-dress-socks",
    ]) {
      expect(isSeededItemId(userId)).toBe(false);
    }
  });

  it("aligns SEARCH_ENGINE_OPTIONS 1-to-1 with SEARCH_ENGINES and keeps starter capsule search URLs free of hex codes", () => {
    const optionIds = SEARCH_ENGINE_OPTIONS.map((option) => option.id);
    expect(optionIds).toEqual([...SEARCH_ENGINES]);
    expect(new Set(optionIds).size).toBe(SEARCH_ENGINES.length);

    for (const option of SEARCH_ENGINE_OPTIONS) {
      expect(option.label.trim().length).toBeGreaterThan(0);
      expect(getSearchEngineLabel(option.id)).toBe(option.label);
    }

    for (const paletteId of PALETTE_IDS) {
      for (const track of WARDROBE_TRACKS) {
        const capsule = buildStarterCapsule(
          paletteId,
          DEFAULT_STARTER_ROUTINE,
          "balanced",
          undefined,
          track,
        );
        for (const item of capsule) {
          for (const engine of SEARCH_ENGINES) {
            const url = buildItemSearchUrl(
              {
                title: item.title,
                colorName: item.colorName,
                garmentType: item.garmentType,
                wardrobeTrack: track,
              },
              engine,
            );
            expect(url).not.toMatch(/#[0-9A-Fa-f]{6}/);
            expect(decodeURIComponent(url)).not.toMatch(/#[0-9A-Fa-f]{6}/);
          }
        }
      }
    }
  });

  it("builds valid hex-free https search URLs across all 56 garments, tracks, and search engines", () => {
    for (const garmentType of GARMENT_TYPES) {
      const label = GARMENT_LABEL_BY_TYPE[garmentType];
      for (const track of WARDROBE_TRACKS) {
        for (const engine of SEARCH_ENGINES) {
          for (const input of [
            {
              title: label,
              colorName: "Navy",
              garmentType,
              wardrobeTrack: track,
            },
            {
              title: `${label} #1E2A3A`,
              colorName: "Soft White #fff",
              garmentType,
              wardrobeTrack: track,
            },
            {
              title: "   ",
              colorName: "Olive",
              garmentType,
              wardrobeTrack: track,
            },
          ]) {
            const url = buildItemSearchUrl(input, engine);
            const parsed = new URL(url);
            expect(parsed.protocol).toBe("https:");
            const rawParam =
              parsed.searchParams.get("q") ?? parsed.searchParams.get("k");
            expect(rawParam?.trim().length ?? 0).toBeGreaterThan(0);
            expect(url).not.toMatch(/#[0-9A-Fa-f]{3,6}/);
            expect(decodeURIComponent(url)).not.toMatch(/#[0-9A-Fa-f]{3,6}/);
          }
        }
      }
    }
  });

  it("keeps the seed-drift dual-path resolutions in sync: App's context resolution and the sheet fallback's own defaults compute identical plans (#160 reflect)", () => {
    // #160 reflect: App's drift-plan memo resolves appetite/tuning through
    // useActivePaletteContext (paletteTuning's private appetite default),
    // while ItemDetailSheet's isolated-render fallback applies its own
    // `colorAppetite ?? DEFAULT_COLOR_APPETITE` and passes raw tuning
    // fields. Both call sites claim agreement only in comments, the
    // pinning suites exercise the fallback path, and the full-App flow
    // exercises the App path with different fixtures — so a default split
    // would never redden any test. Pin the default equality, then the
    // plan-level agreement for the same profile state.
    expect(resolvePaletteTuning()).toEqual({
      colorAppetite: DEFAULT_COLOR_APPETITE,
      vibrancy: DEFAULT_PALETTE_VIBRANCY,
      harmony: DEFAULT_PALETTE_HARMONY,
    });

    const driftItems: readonly SeedDriftItem[] = [
      {
        id: "reflect-drift-chinos",
        title: "Charcoal Chinos",
        garmentType: "chinos",
        colorName: SWATCH_CATALOG.charcoal.name,
        colorHex: SWATCH_CATALOG.charcoal.hex,
        status: "Need",
      },
      {
        id: "reflect-drift-tee",
        title: "Navy Crewneck Tee",
        garmentType: "crewneck-tee",
        colorName: SWATCH_CATALOG.navy.name,
        colorHex: SWATCH_CATALOG.navy.hex,
        status: "Owned",
      },
    ];
    const profiles: readonly Pick<
      ReferenceProfile,
      "colorAppetite" | "paletteVibrancy" | "paletteHarmony" | "wardrobeTrack"
    >[] = [
      // Untuned legacy profile: every default resolution engages.
      {},
      {
        colorAppetite: "rich",
        paletteVibrancy: "vivid",
        paletteHarmony: "contrast",
        wardrobeTrack: "gender-neutral",
      },
    ];
    for (const profile of profiles) {
      // App.tsx (#160): the memo consumes useActivePaletteContext values.
      const contextTuning = resolvePaletteTuning({
        colorAppetite: profile.colorAppetite,
        paletteVibrancy: profile.paletteVibrancy,
        paletteHarmony: profile.paletteHarmony,
      });
      const appShellPlan = planSeedDrift({
        items: driftItems,
        paletteId: DEFAULT_PALETTE_ID,
        routine: DEFAULT_STARTER_ROUTINE,
        colorAppetite: contextTuning.colorAppetite,
        tuning: {
          vibrancy: contextTuning.vibrancy,
          harmony: contextTuning.harmony,
        },
        track: profile.wardrobeTrack ?? DEFAULT_WARDROBE_TRACK,
      });
      // ItemDetailSheet (#160): raw profile fields with the sheet's own
      // appetite default and raw (possibly undefined) tuning.
      const sheetFallbackPlan = planSeedDrift({
        items: driftItems,
        paletteId: DEFAULT_PALETTE_ID,
        routine: DEFAULT_STARTER_ROUTINE,
        colorAppetite: profile.colorAppetite ?? DEFAULT_COLOR_APPETITE,
        tuning: {
          vibrancy: profile.paletteVibrancy,
          harmony: profile.paletteHarmony,
        },
        track: profile.wardrobeTrack ?? DEFAULT_WARDROBE_TRACK,
      });
      expect(sheetFallbackPlan).toEqual(appShellPlan);
    }
  });

  it("enforces MATERIAL_DOMAINS, COLOR_LANES, COLOR_LANE_BY_RETAIL_FAMILY, SWATCH_RACK_CUE_OVERRIDES, and profile gamutReduction integrity (#191)", () => {
    const validDomains = new Set<string>(MATERIAL_DOMAINS);
    const validLanes = new Set<string>(COLOR_LANES);
    const hexPattern = /#[0-9A-Fa-f]{3,6}/;
    const violations: string[] = [];

    if (new Set(MATERIAL_DOMAINS).size !== MATERIAL_DOMAINS.length) {
      violations.push("MATERIAL_DOMAINS contains duplicate entries");
    }
    if (new Set(COLOR_LANES).size !== COLOR_LANES.length) {
      violations.push("COLOR_LANES contains duplicate entries");
    }

    for (const family of RETAIL_COLOR_FAMILIES) {
      const lane = COLOR_LANE_BY_RETAIL_FAMILY[family];
      if (!validLanes.has(lane)) {
        violations.push(
          `COLOR_LANE_BY_RETAIL_FAMILY[${family}] mapped to unknown lane "${lane}"`,
        );
      }
    }

    for (const [swatchId, byDomain] of Object.entries(
      SWATCH_RACK_CUE_OVERRIDES,
    )) {
      if (!Object.hasOwn(SWATCH_CATALOG, swatchId)) {
        violations.push(
          `SWATCH_RACK_CUE_OVERRIDES has unknown swatch "${swatchId}"`,
        );
      }
      if (byDomain === undefined) {
        continue;
      }
      for (const [domain, cue] of Object.entries(byDomain)) {
        if (!validDomains.has(domain)) {
          violations.push(
            `SWATCH_RACK_CUE_OVERRIDES[${swatchId}] has unknown domain "${domain}"`,
          );
        }
        if (cue !== undefined) {
          if (cue.trim().length === 0) {
            violations.push(
              `SWATCH_RACK_CUE_OVERRIDES[${swatchId}][${domain}] must not be empty`,
            );
          }
          if (hexPattern.test(cue) || cue.includes("#")) {
            violations.push(
              `SWATCH_RACK_CUE_OVERRIDES[${swatchId}][${domain}] leaked hex/hash: ${cue}`,
            );
          }
        }
      }
    }

    for (const garmentType of GARMENT_TYPES) {
      const entry = SHOPPABILITY_PROFILES_BY_GARMENT_TYPE[garmentType];
      const profiles =
        entry.kind === "shared"
          ? [entry.profile]
          : [
              entry.menswear,
              entry.womenswear,
              ...(entry["gender-neutral"] !== undefined
                ? [entry["gender-neutral"]]
                : []),
            ];
      for (const profile of profiles) {
        if (!validDomains.has(profile.materialDomain)) {
          violations.push(
            `${garmentType}: invalid materialDomain "${profile.materialDomain}"`,
          );
        }
        if (typeof profile.gamutReduction.enabled !== "boolean") {
          violations.push(
            `${garmentType}: gamutReduction.enabled must be boolean`,
          );
        }
      }
    }

    expect(violations, violations.join("\n")).toEqual([]);
  });

  it("keeps WHITE_MATTE_FALLBACK_CUE_BY_DOMAIN synced 1:1 with SWATCH_RACK_CUE_OVERRIDES.white and covers every allowContrastCaution domain", () => {
    const validDomains = new Set<string>(MATERIAL_DOMAINS);
    const hexPattern = /#[0-9A-Fa-f]{3,6}/;
    const jargonPattern = /\boklch\b|\boklab\b|\bAI\b|\bagent\b/i;
    const violations: string[] = [];

    const whiteOverrideDomains = Object.keys(
      SWATCH_RACK_CUE_OVERRIDES.white ?? {},
    ).sort();
    const fallbackDomains = Object.keys(
      WHITE_MATTE_FALLBACK_CUE_BY_DOMAIN,
    ).sort();
    expect(fallbackDomains).toEqual(whiteOverrideDomains);

    for (const [domain, cue] of Object.entries(
      WHITE_MATTE_FALLBACK_CUE_BY_DOMAIN,
    )) {
      if (!validDomains.has(domain)) {
        violations.push(
          `WHITE_MATTE_FALLBACK_CUE_BY_DOMAIN has unknown domain "${domain}"`,
        );
        continue;
      }
      if (cue === undefined || cue.trim().length === 0) {
        violations.push(
          `WHITE_MATTE_FALLBACK_CUE_BY_DOMAIN[${domain}] must not be empty`,
        );
        continue;
      }
      if (cue.length > 160) {
        violations.push(
          `WHITE_MATTE_FALLBACK_CUE_BY_DOMAIN[${domain}] exceeds 160 chars (${cue.length})`,
        );
      }
      if (hexPattern.test(cue) || cue.includes("#")) {
        violations.push(
          `WHITE_MATTE_FALLBACK_CUE_BY_DOMAIN[${domain}] leaked hex/hash: ${cue}`,
        );
      }
      if (jargonPattern.test(cue)) {
        violations.push(
          `WHITE_MATTE_FALLBACK_CUE_BY_DOMAIN[${domain}] leaked jargon: ${cue}`,
        );
      }
      if (
        getWhiteMatteFallbackCue(
          domain as (typeof MATERIAL_DOMAINS)[number],
        ) !== cue
      ) {
        violations.push(
          `getWhiteMatteFallbackCue(${domain}) diverged from WHITE_MATTE_FALLBACK_CUE_BY_DOMAIN`,
        );
      }
    }

    for (const garmentType of GARMENT_TYPES) {
      const entry = SHOPPABILITY_PROFILES_BY_GARMENT_TYPE[garmentType];
      const profiles =
        entry.kind === "shared"
          ? [entry.profile]
          : [
              entry.menswear,
              entry.womenswear,
              ...(entry["gender-neutral"] !== undefined
                ? [entry["gender-neutral"]]
                : []),
            ];
      for (const profile of profiles) {
        if (
          profile.gamutReduction.allowContrastCaution === true &&
          WHITE_MATTE_FALLBACK_CUE_BY_DOMAIN[profile.materialDomain] ===
            undefined
        ) {
          violations.push(
            `${garmentType} (${profile.materialDomain}) enables allowContrastCaution without a WHITE_MATTE_FALLBACK_CUE_BY_DOMAIN entry`,
          );
        }
      }
    }

    expect(violations, violations.join("\n")).toEqual([]);
  });

  it("keeps gamutReduction override maps non-empty, valid, duplicate-free, and non-self-referencing and populates Hard Avoid swatchIds (#191 reflect)", () => {
    const validFamilies = new Set<string>(RETAIL_COLOR_FAMILIES);
    const violations: string[] = [];

    for (const garmentType of GARMENT_TYPES) {
      const entry = SHOPPABILITY_PROFILES_BY_GARMENT_TYPE[garmentType];
      const profileEntries: readonly (readonly [
        string,
        GarmentShoppabilityProfile,
      ])[] =
        entry.kind === "shared"
          ? [["shared", entry.profile]]
          : [
              ["menswear", entry.menswear],
              ["womenswear", entry.womenswear],
              ...(entry["gender-neutral"] !== undefined
                ? ([["gender-neutral", entry["gender-neutral"]]] as const)
                : []),
            ];

      for (const [scope, profile] of profileEntries) {
        const { laneOverrides, familyOverrides } = profile.gamutReduction;
        if (laneOverrides !== undefined) {
          for (const [sourceId, targets] of Object.entries(laneOverrides)) {
            if (!Object.hasOwn(SWATCH_CATALOG, sourceId)) {
              violations.push(
                `${garmentType} (${scope}): laneOverrides key "${sourceId}" missing from SWATCH_CATALOG`,
              );
            }
            if (targets === undefined || targets.length === 0) {
              violations.push(
                `${garmentType} (${scope}): laneOverrides["${sourceId}"] must not be empty`,
              );
              continue;
            }
            if (new Set(targets).size !== targets.length) {
              violations.push(
                `${garmentType} (${scope}): laneOverrides["${sourceId}"] contains duplicate targets`,
              );
            }
            for (const targetId of targets) {
              if (!Object.hasOwn(SWATCH_CATALOG, targetId)) {
                violations.push(
                  `${garmentType} (${scope}): laneOverrides["${sourceId}"] references unknown target "${targetId}"`,
                );
              }
              if (targetId === sourceId) {
                violations.push(
                  `${garmentType} (${scope}): laneOverrides["${sourceId}"] must not self-map`,
                );
              }
            }
          }
        }

        if (familyOverrides !== undefined) {
          for (const [family, targets] of Object.entries(familyOverrides)) {
            if (!validFamilies.has(family)) {
              violations.push(
                `${garmentType} (${scope}): familyOverrides key "${family}" missing from RETAIL_COLOR_FAMILIES`,
              );
            }
            if (targets === undefined || targets.length === 0) {
              violations.push(
                `${garmentType} (${scope}): familyOverrides["${family}"] must not be empty`,
              );
              continue;
            }
            if (new Set(targets).size !== targets.length) {
              violations.push(
                `${garmentType} (${scope}): familyOverrides["${family}"] contains duplicate targets`,
              );
            }
            for (const targetId of targets) {
              if (!Object.hasOwn(SWATCH_CATALOG, targetId)) {
                violations.push(
                  `${garmentType} (${scope}): familyOverrides["${family}"] references unknown target "${targetId}"`,
                );
              }
            }
          }
        }
      }
    }

    for (const definition of PALETTE_DEFINITIONS) {
      for (const [label, , swatchIds] of definition.avoid) {
        if (swatchIds === undefined || swatchIds.length === 0) {
          violations.push(
            `${definition.id}: avoid entry "${label}" must declare non-empty swatchIds`,
          );
          continue;
        }
        if (new Set(swatchIds).size !== swatchIds.length) {
          violations.push(
            `${definition.id}: avoid entry "${label}" contains duplicate swatchIds`,
          );
        }
        for (const id of swatchIds) {
          if (!Object.hasOwn(SWATCH_CATALOG, id)) {
            violations.push(
              `${definition.id}: avoid entry "${label}" references unknown swatchId "${id}"`,
            );
          }
        }
      }
    }

    expect(violations, violations.join("\n")).toEqual([]);
  });

  it("keeps garment material swatches catalog-valid, non-colliding, retail-canonical, and belt/watch retail swatches finish-covered (#192 reflect)", () => {
    const violations: string[] = [];
    const catalogByName = new Map(
      SWATCH_CATALOG_LIST.map((entry) => [entry.name, entry]),
    );

    for (const paletteId of PALETTE_IDS) {
      for (const appetite of COLOR_APPETITES) {
        for (const vibrancy of PALETTE_VIBRANCIES) {
          for (const harmony of PALETTE_HARMONIES) {
            const palette = resolvePalette(paletteId, appetite, {
              vibrancy,
              harmony,
            });
            const paletteHexes = new Set(
              palette.swatches.map((swatch) => normalizeHex(swatch.hex)),
            );
            const paletteNames = new Set(
              palette.swatches.map((swatch) => swatch.name),
            );
            const paletteCtx = `${paletteId} (${appetite}, ${vibrancy}/${harmony})`;

            for (const garmentType of GARMENT_TYPES) {
              const materialSwatches = getGarmentMaterialSwatches(
                garmentType,
                palette,
              );
              const eligibleFinishes =
                ELIGIBLE_FINISHES_BY_GARMENT_TYPE[garmentType];
              const seenMaterialHexes = new Set<string>();

              for (const swatch of materialSwatches) {
                const normalizedHex = normalizeHex(swatch.hex);
                const context = `${paletteCtx} ${garmentType} material swatch "${swatch.name}"`;

                if (seenMaterialHexes.has(normalizedHex)) {
                  violations.push(`${context}: duplicate material hex`);
                }
                seenMaterialHexes.add(normalizedHex);

                const catalogEntry = catalogByName.get(swatch.name);
                if (
                  catalogEntry === undefined ||
                  normalizeHex(catalogEntry.hex) !== normalizedHex
                ) {
                  violations.push(
                    `${context}: missing or hex-mismatched in SWATCH_CATALOG`,
                  );
                }
                if (
                  paletteHexes.has(normalizedHex) ||
                  paletteNames.has(swatch.name)
                ) {
                  violations.push(
                    `${context}: collides with native palette swatch`,
                  );
                }
                const roundTrip = findGarmentMaterialSwatch(
                  normalizedHex.toLowerCase(),
                  garmentType,
                  palette,
                );
                if (
                  roundTrip === undefined ||
                  roundTrip.name !== swatch.name ||
                  normalizeHex(roundTrip.hex) !== normalizedHex
                ) {
                  violations.push(
                    `${context}: failed findGarmentMaterialSwatch round-trip`,
                  );
                }
                for (const track of WARDROBE_TRACKS) {
                  if (
                    evaluateRetailAvailability(
                      garmentType,
                      swatch.name,
                      track,
                    ) !== "canonical"
                  ) {
                    violations.push(
                      `${context} (${track}): must be retail-canonical`,
                    );
                  }
                }
                if (
                  eligibleFinishes !== undefined &&
                  !getSwatchFinishAffinitiesForGarment(
                    garmentType,
                    swatch.name,
                  ).some((finish) => eligibleFinishes.has(finish))
                ) {
                  violations.push(
                    `${context}: has no eligible finish in ELIGIBLE_FINISHES_BY_GARMENT_TYPE`,
                  );
                }
              }
            }
          }
        }
      }
    }

    for (const garmentType of ["belt", "watch"] as const) {
      const eligibleFinishes = ELIGIBLE_FINISHES_BY_GARMENT_TYPE[garmentType];
      if (eligibleFinishes === undefined) {
        violations.push(
          `ELIGIBLE_FINISHES_BY_GARMENT_TYPE[${garmentType}]: missing entry`,
        );
        continue;
      }
      for (const track of WARDROBE_TRACKS) {
        const template = STARTER_TEMPLATES_BY_TRACK[track].find(
          (entry) => entry.garmentType === garmentType,
        );
        if (template === undefined) {
          violations.push(`${track}: missing ${garmentType} starter template`);
          continue;
        }
        if (template.notes.trim().length === 0) {
          violations.push(
            `${track}: ${garmentType} base notes must be non-empty`,
          );
        }
        for (const finish of eligibleFinishes) {
          if (finish === "smooth-leather") {
            continue;
          }
          const copy = template.notesByFinish?.[finish];
          if (copy === undefined || copy.trim().length === 0) {
            violations.push(
              `${track}: ${garmentType} missing notesByFinish.${finish}`,
            );
          }
        }
        for (const entry of SWATCH_CATALOG_LIST) {
          if (
            evaluateRetailAvailability(garmentType, entry.name, track) ===
            "unavailable"
          ) {
            continue;
          }
          const hasEligibleFinish = getSwatchFinishAffinitiesForGarment(
            garmentType,
            entry.name,
          ).some((finish) => eligibleFinishes.has(finish));
          if (!hasEligibleFinish) {
            violations.push(
              `${track}: ${garmentType} retail-eligible "${entry.name}" lacks an eligible finish affinity`,
            );
          }
        }
      }
    }

    expect(violations, violations.join("\n")).toEqual([]);
  });

  it("pins multi-finish table parity, track-intersected FINISH_GARMENT_DRESS_TIERS subset/union contracts, zero-hex rack cue templates, and watch seeding (#199)", () => {
    const EXPECTED_MULTI_FINISH_TYPES: readonly GarmentType[] = [
      "belt",
      "flats",
      "loafers",
      "sandals",
      "sneakers",
      "watch",
    ];
    const validMultiFinishSet = new Set<GarmentType>(
      EXPECTED_MULTI_FINISH_TYPES,
    );
    const validFinishes = new Set<string>(MATERIAL_FINISHES);
    const validDomains = new Set<string>(MATERIAL_DOMAINS);
    const tierIndexByTier = new Map<DressTier, number>(
      DRESS_TIERS.map((tier, index) => [tier, index]),
    );
    const hexPattern = /#[0-9A-Fa-f]{3,6}/;
    const violations: string[] = [];

    // 1. MULTI_FINISH_OPTIONS_BY_GARMENT_TYPE === exact set of ELIGIBLE_FINISHES_BY_GARMENT_TYPE with size > 1.
    const multiEligibleTypes = (
      Object.entries(ELIGIBLE_FINISHES_BY_GARMENT_TYPE) as [
        GarmentType,
        ReadonlySet<MaterialFinish> | undefined,
      ][]
    )
      .filter(([, set]) => set !== undefined && set.size > 1)
      .map(([type]) => type)
      .sort();
    expect(multiEligibleTypes).toEqual([...EXPECTED_MULTI_FINISH_TYPES]);
    expect(Object.keys(MULTI_FINISH_OPTIONS_BY_GARMENT_TYPE).sort()).toEqual([
      ...EXPECTED_MULTI_FINISH_TYPES,
    ]);
    expect(Object.keys(FINISH_LABEL_BY_GARMENT_TYPE).sort()).toEqual([
      ...EXPECTED_MULTI_FINISH_TYPES,
    ]);
    expect(Object.keys(FINISH_GARMENT_DRESS_TIERS).sort()).toEqual([
      ...EXPECTED_MULTI_FINISH_TYPES,
    ]);

    for (const finish of MATERIAL_FINISHES) {
      const defaultLabel = DEFAULT_FINISH_LABELS[finish];
      if (defaultLabel.trim().length === 0) {
        violations.push(`DEFAULT_FINISH_LABELS[${finish}] must be non-empty`);
      }
    }

    for (const garmentType of GARMENT_TYPES) {
      const eligible = ELIGIBLE_FINISHES_BY_GARMENT_TYPE[garmentType];
      const options = MULTI_FINISH_OPTIONS_BY_GARMENT_TYPE[garmentType];
      if (!validMultiFinishSet.has(garmentType)) {
        if (options !== undefined) {
          violations.push(
            `MULTI_FINISH_OPTIONS_BY_GARMENT_TYPE[${garmentType}] must be absent for non-multi-finish type`,
          );
        }
        if (getMultiFinishOptionsForGarment(garmentType).length !== 0) {
          violations.push(
            `getMultiFinishOptionsForGarment(${garmentType}) must return []`,
          );
        }
        for (const finish of MATERIAL_FINISHES) {
          if (isValidExplicitFinish(garmentType, finish)) {
            violations.push(
              `isValidExplicitFinish(${garmentType}, ${finish}) must be false`,
            );
          }
        }
        continue;
      }

      if (eligible === undefined || eligible.size <= 1) {
        violations.push(
          `ELIGIBLE_FINISHES_BY_GARMENT_TYPE[${garmentType}] must have size > 1`,
        );
        continue;
      }
      if (options === undefined) {
        violations.push(
          `MULTI_FINISH_OPTIONS_BY_GARMENT_TYPE[${garmentType}] is missing`,
        );
        continue;
      }
      if (new Set(options).size !== options.length) {
        violations.push(
          `MULTI_FINISH_OPTIONS_BY_GARMENT_TYPE[${garmentType}] contains duplicate entries`,
        );
      }
      if (
        options.length !== eligible.size ||
        options.some((finish) => !eligible.has(finish))
      ) {
        violations.push(
          `MULTI_FINISH_OPTIONS_BY_GARMENT_TYPE[${garmentType}] [${options.join(", ")}] does not match ELIGIBLE_FINISHES_BY_GARMENT_TYPE [${[...eligible].join(", ")}]`,
        );
      }
      if (getMultiFinishOptionsForGarment(garmentType) !== options) {
        violations.push(
          `getMultiFinishOptionsForGarment(${garmentType}) diverged from MULTI_FINISH_OPTIONS_BY_GARMENT_TYPE`,
        );
      }

      const labelMap = FINISH_LABEL_BY_GARMENT_TYPE[garmentType];
      if (labelMap === undefined) {
        violations.push(
          `FINISH_LABEL_BY_GARMENT_TYPE[${garmentType}] is missing`,
        );
      } else {
        for (const labelFinish of Object.keys(labelMap)) {
          if (!eligible.has(labelFinish as MaterialFinish)) {
            violations.push(
              `FINISH_LABEL_BY_GARMENT_TYPE[${garmentType}] has ineligible finish "${labelFinish}"`,
            );
          }
        }
      }

      for (const finish of eligible) {
        if (!isValidExplicitFinish(garmentType, finish)) {
          violations.push(
            `isValidExplicitFinish(${garmentType}, ${finish}) must be true`,
          );
        }
        const label = labelMap?.[finish] ?? DEFAULT_FINISH_LABELS[finish];
        if (label.trim().length === 0) {
          violations.push(
            `FINISH_LABEL_BY_GARMENT_TYPE[${garmentType}][${finish}] / DEFAULT_FINISH_LABELS[${finish}] must be non-empty`,
          );
        }
        if (getGarmentFinishLabel(garmentType, finish) !== label) {
          violations.push(
            `getGarmentFinishLabel(${garmentType}, ${finish}) returned "${getGarmentFinishLabel(garmentType, finish)}", expected "${label}"`,
          );
        }
      }

      // 2. Track-aware FINISH_GARMENT_DRESS_TIERS subset and union contracts.
      const finishTierEntry = FINISH_GARMENT_DRESS_TIERS[garmentType];
      if (finishTierEntry === undefined) {
        violations.push(`FINISH_GARMENT_DRESS_TIERS[${garmentType}] missing`);
        continue;
      }
      for (const finishKey of Object.keys(finishTierEntry)) {
        if (!eligible.has(finishKey as MaterialFinish)) {
          violations.push(
            `FINISH_GARMENT_DRESS_TIERS[${garmentType}] has ineligible finish "${finishKey}"`,
          );
        }
      }
      for (const finish of eligible) {
        const tableTiers = finishTierEntry[finish];
        if (tableTiers === undefined || tableTiers.length === 0) {
          violations.push(
            `FINISH_GARMENT_DRESS_TIERS[${garmentType}][${finish}] missing or empty`,
          );
        } else {
          for (const tier of tableTiers) {
            if (!tierIndexByTier.has(tier)) {
              violations.push(
                `FINISH_GARMENT_DRESS_TIERS[${garmentType}][${finish}] has unknown tier "${tier}"`,
              );
            }
          }
        }
      }

      for (const track of WARDROBE_TRACKS) {
        const baseTiers = getGarmentDressTiers(garmentType, track);
        const baseTierSet = new Set<DressTier>(baseTiers);
        const unionTiers = new Set<DressTier>();

        for (const finish of eligible) {
          const intersected = getGarmentDressTiers(garmentType, track, finish);
          if (intersected.length === 0) {
            violations.push(
              `getGarmentDressTiers(${garmentType}, ${track}, ${finish}) must be non-empty`,
            );
            continue;
          }
          let prevOrder = -1;
          for (const tier of intersected) {
            const order = tierIndexByTier.get(tier);
            if (order === undefined || order <= prevOrder) {
              violations.push(
                `getGarmentDressTiers(${garmentType}, ${track}, ${finish}) is not strictly ordered per DRESS_TIERS: [${intersected.join(", ")}]`,
              );
              break;
            }
            prevOrder = order;
            if (!baseTierSet.has(tier)) {
              violations.push(
                `getGarmentDressTiers(${garmentType}, ${track}, ${finish}) tier "${tier}" is not in base track tiers [${baseTiers.join(", ")}]`,
              );
            }
            unionTiers.add(tier);
          }
        }

        const orderedUnion = DRESS_TIERS.filter((tier) => unionTiers.has(tier));
        if (orderedUnion.join("|") !== baseTiers.join("|")) {
          violations.push(
            `getGarmentDressTiers(${garmentType}, ${track}) union [${orderedUnion.join(", ")}] != base [${baseTiers.join(", ")}]`,
          );
        }

        // 3. FINISH_RACK_CUE_TEMPLATE_BY_DOMAIN completeness & zero-hex guard.
        const domain = getGarmentMaterialDomain(garmentType, track);
        for (const finish of eligible) {
          const template = FINISH_RACK_CUE_TEMPLATE_BY_DOMAIN[domain]?.[finish];
          if (template === undefined || template.trim().length === 0) {
            violations.push(
              `FINISH_RACK_CUE_TEMPLATE_BY_DOMAIN[${domain}][${finish}] missing or empty for ${garmentType}/${track}`,
            );
            continue;
          }
          if (getFinishRackCueTemplate(domain, finish) !== template) {
            violations.push(
              `getFinishRackCueTemplate(${domain}, ${finish}) diverged from FINISH_RACK_CUE_TEMPLATE_BY_DOMAIN`,
            );
          }
          if (!template.includes("{color}")) {
            violations.push(
              `FINISH_RACK_CUE_TEMPLATE_BY_DOMAIN[${domain}][${finish}] must include "{color}": ${template}`,
            );
          }
          if (hexPattern.test(template) || template.includes("#")) {
            violations.push(
              `FINISH_RACK_CUE_TEMPLATE_BY_DOMAIN[${domain}][${finish}] leaked hex/hash: ${template}`,
            );
          }
        }
      }
    }

    for (const [domain, byFinish] of Object.entries(
      FINISH_RACK_CUE_TEMPLATE_BY_DOMAIN,
    )) {
      if (!validDomains.has(domain)) {
        violations.push(
          `FINISH_RACK_CUE_TEMPLATE_BY_DOMAIN has unknown domain "${domain}"`,
        );
      }
      if (byFinish === undefined) {
        continue;
      }
      for (const [finish, template] of Object.entries(byFinish)) {
        if (!validFinishes.has(finish)) {
          violations.push(
            `FINISH_RACK_CUE_TEMPLATE_BY_DOMAIN[${domain}] has unknown finish "${finish}"`,
          );
        }
        if (template !== undefined) {
          if (template.trim().length === 0 || !template.includes("{color}")) {
            violations.push(
              `FINISH_RACK_CUE_TEMPLATE_BY_DOMAIN[${domain}][${finish}] must be non-empty with {color}`,
            );
          }
          if (hexPattern.test(template) || template.includes("#")) {
            violations.push(
              `FINISH_RACK_CUE_TEMPLATE_BY_DOMAIN[${domain}][${finish}] leaked hex/hash: ${template}`,
            );
          }
        }
      }
    }

    // 4. Watch #1 (metal) / watch #2 (smooth leather) seeding rules stay unchanged
    // and seeded items never persist item.finish.
    const twoWatchRoutine: StarterRoutine = {
      coverage: {
        lounge: "1-2-days",
        everyday: "3-5-days",
        "smart-casual": "1-2-days",
        "business-casual": "1-2-days",
        formal: "3-5-days",
      },
      climate: "four-season",
    };

    for (const paletteId of PALETTE_IDS) {
      const palette = PALETTE_DEFINITIONS_BY_ID[paletteId];
      for (const track of WARDROBE_TRACKS) {
        for (const [routineLabel, routine] of [
          ["default", DEFAULT_STARTER_ROUTINE],
          ["two-watch", twoWatchRoutine],
        ] as const) {
          const clothingCapsule = buildStarterCapsule(
            paletteId,
            routine,
            "balanced",
            undefined,
            track,
          );
          const fullCloset = buildSeededCloset(
            paletteId,
            routine,
            "balanced",
            undefined,
            track,
          );
          for (const item of [...clothingCapsule, ...fullCloset]) {
            if (Object.hasOwn(item, "finish") || item.finish !== undefined) {
              violations.push(
                `${paletteId}/${track}/${routineLabel}: seeded item ${item.id} persisted finish=${String(item.finish)}`,
              );
            }
          }

          const watches = clothingCapsule.filter(
            (item) => item.garmentType === "watch",
          );
          const expectedCount = routineLabel === "two-watch" ? 2 : 1;
          if (watches.length !== expectedCount) {
            violations.push(
              `${paletteId}/${track}/${routineLabel}: expected ${expectedCount} watches, got ${watches.length}`,
            );
            continue;
          }

          const watch1 = watches[0];
          const expectedMetal =
            palette.characteristics.temperature === "warm" &&
            track === "womenswear"
              ? "Soft Gold"
              : "Brushed Steel";
          if (
            watch1 === undefined ||
            watch1.colorName !== expectedMetal ||
            !WATCH_METAL_BRACELET_NAMES.has(watch1.colorName) ||
            resolveEffectiveGarmentFinish(
              "watch",
              watch1.colorName,
              watch1.finish,
            ) !== "metal"
          ) {
            violations.push(
              `${paletteId}/${track}/${routineLabel}: watch #1 (${watch1?.colorName ?? "missing"}) must be metal (${expectedMetal})`,
            );
          }

          if (routineLabel === "two-watch") {
            const watch2 = watches[1];
            if (
              watch2 === undefined ||
              !MATERIAL_LEATHER_TONE_NAMES.has(watch2.colorName) ||
              resolveEffectiveGarmentFinish(
                "watch",
                watch2.colorName,
                watch2.finish,
              ) !== "smooth-leather"
            ) {
              violations.push(
                `${paletteId}/${track}/${routineLabel}: watch #2 (${watch2?.colorName ?? "missing"}) must be smooth-leather tone`,
              );
            }
          }
        }
      }
    }

    expect(violations, violations.join("\n")).toEqual([]);
  });
});
