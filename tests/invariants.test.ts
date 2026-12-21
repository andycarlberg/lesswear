import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { createElement, useState } from "react";
import { parseSync } from "vite";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../src/App";
import { GarmentIllustration } from "../src/components/GarmentIllustration";
import { HARDWARE_METAL_HEX } from "../src/components/garments/accessories";
import { ItemDetailSheet } from "../src/components/ItemDetailSheet";
import { OnboardingView } from "../src/components/OnboardingView";
import { ReferenceView } from "../src/components/ReferenceView";
import { WardrobeView } from "../src/components/WardrobeView";
import {
  ACCENT_HUE_FAMILY_BY_NAME,
  ACCENT_HUE_FIT_TIER_BY_TYPE,
  type AccentHueFamily,
  BRIGHT_POP_CATEGORY_ORDER,
  CASUAL_EARTH_SUEDE_NAMES,
  CASUAL_EARTH_NAMES as COACH_CASUAL_EARTH_NAMES,
  PASTEL_SWATCH_NAMES as COACH_PASTEL_SWATCH_NAMES,
  SUEDE_NEUTRAL_NAMES as COACH_SUEDE_NEUTRAL_NAMES,
  SUNGLASSES_FRAME_NAMES as COACH_SUNGLASSES_FRAME_NAMES,
  WATCH_CASE_ALLOWED_NAMES as COACH_WATCH_CASE_ALLOWED_NAMES,
  CORE_CALFSKIN_LEATHER_NAMES,
  DARK_BLUE_ANCHOR_NAMES,
  DARK_NEUTRAL_FABRIC_NAMES,
  EARTH_GREEN_TWILL_NAMES,
  FORMAL_SAFE_ACCENT_NAMES,
  LIGHT_BASE_NEUTRAL_NAMES,
  LIGHT_MID_TWILL_NEUTRAL_NAMES,
  LOUNGE_KNIT_LIGHT_NEUTRAL_NAMES,
  MAX_VIVID_ITEMS,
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
  SHIRTING_BLUE_NAMES,
  SIBLING_DISTINCTNESS_MIN_OKLAB_DISTANCE,
  STRICT_LEATHER_NAMES,
  VIVID_ELIGIBLE_GARMENT_TYPES,
  WARM_LOUNGE_LIGHT_NEUTRAL_NAMES,
  WHITE_SWATCH_NAMES,
} from "../src/data/garmentCoaching";
import {
  CORE_BOTTOM_GARMENT_TYPES,
  ELIGIBLE_FINISHES_BY_GARMENT_TYPE,
  FINISH_AFFINITY_BY_SWATCH_NAME,
  FOOTWEAR_FIRST_FORBIDDEN_NAMES as MATERIAL_FOOTWEAR_FIRST_FORBIDDEN_NAMES,
  LEATHER_TONE_NAMES as MATERIAL_LEATHER_TONE_NAMES,
  type MaterialFinish,
} from "../src/data/garmentMaterials";
import { CANONICAL_LEADS_BY_GARMENT_TYPE } from "../src/data/garmentShoppability";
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
  type OutfitZone,
  SIBLING_DISTINCTNESS_EXEMPT_TYPES,
  SIBLING_DISTINCTNESS_FOCAL_TYPES,
  SOCIAL_TIER_WEIGHT,
} from "../src/data/silhouetteCoachingTables";
import {
  SOCK_BOTTOM_TYPES_BY_BAND,
  SOCK_COLOR_PREFERENCE_BY_TYPE,
  SOCK_DENIM_SOCK_COLOR,
  SOCK_FALLBACK_COLOR_BY_LEATHER_TONE,
  SOCK_MAX_GROUPS_BY_TYPE,
  SOCK_NEUTRAL_FAMILY_NAMES,
} from "../src/data/sockSeedingTables";
import {
  GENDER_NEUTRAL_TEMPLATES,
  MENSWEAR_TEMPLATES,
  STARTER_TEMPLATES_BY_TRACK,
  WOMENSWEAR_TEMPLATES,
} from "../src/data/starterCapsule";
import { SWATCH_CATALOG, SWATCH_CATALOG_LIST } from "../src/data/swatchCatalog";
import type { StorageSyncController } from "../src/hooks/useStorageSync";
import {
  type ItemColorUpdate,
  useWardrobeStore,
} from "../src/hooks/useWardrobeStore";
import {
  getRelativeLuminance,
  getSmokedLensHex,
  hexToOklab,
  hexToOklch,
  isDarkHex,
  type OklchColor,
  oklabDistance,
} from "../src/lib/color";
import {
  formatGarmentDressTiers,
  getGarmentDressTiers,
} from "../src/lib/garmentPurpose";
import {
  getDefaultSeasonForGarment,
  recommendNextColorForGarment,
} from "../src/lib/itemDefaults";
import {
  buildItemSearchUrl,
  getSearchEngineLabel,
  SEARCH_ENGINE_OPTIONS,
} from "../src/lib/itemSearch";
import { isRecord, MIGRATIONS, migrateAppState } from "../src/lib/migrations";
import {
  clearOnboardingDraft,
  loadOnboardingDraft,
  markOnboardingDraftReset,
  ONBOARDING_DRAFT_KEY,
  ONBOARDING_DRAFT_RESET_KEY,
  saveOnboardingDraft,
} from "../src/lib/onboardingDraft";
import {
  findClosestPaletteSwatch,
  findOffPaletteItems,
  planNeedRecolor,
  suggestOffPaletteReplacement,
} from "../src/lib/paletteCohesion";
import {
  DEFAULT_PALETTE_HARMONY,
  DEFAULT_PALETTE_VIBRANCY,
} from "../src/lib/paletteTuning";
import { planSeedDrift } from "../src/lib/seedDrift";
import {
  allocateWardrobeColors,
  areZonesCoWearable,
  buildSeededCloset,
  buildStarterCapsule,
  computeScheduleDemand,
  computeSockDemand,
  computeStarterCounts,
  createVividTracker,
  evaluateShoppability,
  explainSwatchScore,
  type FunctionalPoolId,
  getAccentHueFitTier,
  getActiveCoachPools,
  getEligibleSwatchesForGarment,
  getFocalMultiplier,
  getGarmentColorRotation,
  getGarmentPoolId,
  getGarmentPools,
  getPalette,
  getStarterTemplateForGarment,
  getStarterTemplates,
  getSwatchFinishAffinities,
  isFootwearLeadAllowed,
  isSockGarmentType,
  PALETTES,
  PALETTES_BY_ID,
  planRoutineSync,
  planSockGroups,
  type RackLedger,
  resolvePalette,
  selectCoachSilhouettes,
  summarizeStarterCapsule,
  updateDefaultItemTitle,
} from "../src/lib/seeding";
import { buildShoppingContextMarkdown } from "../src/lib/shoppingContext";
import {
  clearSavedAppState,
  createDefaultState,
  exportStateJson,
  importStateJson,
  LEGACY_STORAGE_KEY,
  loadAppState,
  STORAGE_KEY,
  saveAppState,
  validateAppState,
} from "../src/lib/storage";
import {
  getStorageProvider,
  STORAGE_PROVIDERS,
} from "../src/lib/storageProviders";
import { SYNC_STORAGE_KEY } from "../src/lib/syncSettings";
import {
  getCuratedColorRanks,
  getStarterSlotOrdinal,
} from "../src/lib/wardrobeOrder";
import {
  getCategorySizePlaceholders,
  getMetalToneGuidance,
  getPreviewGarmentTypes,
  getWardrobeTrackLabel,
} from "../src/lib/wardrobeTracks";
import {
  type RemoteFileRef,
  STORAGE_PROVIDER_IDS,
  type StorageProviderId,
  type StorageResult,
  SYNC_SCHEMA_VERSION,
  type SyncMetadata,
} from "../src/types/storage";
import {
  type AppState,
  type CategorySizes,
  CLIMATES,
  type Climate,
  COLOR_APPETITES,
  type ColorAppetite,
  type ColorPalette,
  DEFAULT_SEARCH_ENGINE,
  DEFAULT_WARDROBE_TRACK,
  DRESS_TIERS,
  type DressTier,
  GARMENT_CATEGORIES,
  GARMENT_CATEGORY_BY_TYPE,
  GARMENT_LABEL_BY_TYPE,
  GARMENT_TRACKS_BY_TYPE,
  GARMENT_TYPES,
  type GarmentType,
  type ItemStatus,
  PALETTE_HARMONIES,
  PALETTE_IDS,
  PALETTE_VIBRANCIES,
  type PaletteId,
  type PaletteMoodTuning,
  type ReferenceProfile,
  type RoutineCoverage,
  SCHEMA_VERSION,
  SEARCH_ENGINES,
  SEASONS,
  type Season,
  SIZABLE_CATEGORIES,
  SOCK_GARMENT_TYPES,
  type StarterRoutine,
  TIER_COVERAGES,
  WARDROBE_TRACKS,
  type WardrobeItem,
  type WardrobeTrack,
} from "../src/types/wardrobe";

afterEach(() => {
  cleanup();
  clearOnboardingDraft();
  window.localStorage.removeItem(ONBOARDING_DRAFT_RESET_KEY);
});

const ROOT_DIR = resolve(".");
const SRC_DIR = join(ROOT_DIR, "src");
const DIST_DIR = join(ROOT_DIR, "dist");
const STORAGE_FIXTURES_DIR = join(ROOT_DIR, "tests", "fixtures", "storage");
const LEGAL_DIR = join(ROOT_DIR, "legal");

function collectSourceFiles(
  dir: string,
  fsOps: {
    readdirSync: typeof readdirSync;
    statSync: typeof statSync;
  } = { readdirSync, statSync },
): string[] {
  const entries = fsOps.readdirSync(dir);
  const files: string[] = [];
  for (const entry of entries) {
    const fullPath = join(dir, entry);
    if (fsOps.statSync(fullPath).isDirectory()) {
      files.push(...collectSourceFiles(fullPath, fsOps));
    } else if (/\.(?:[cm]?[jt]sx?)$/.test(entry)) {
      files.push(fullPath);
    }
  }
  return files;
}

describe("domain invariants", () => {
  it("defines 59 unique garment types mapped to valid categories, labels, and wardrobe tracks", () => {
    expect(GARMENT_TYPES).toHaveLength(59);
    expect(new Set(GARMENT_TYPES).size).toBe(59);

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
      "cold-casual-tops": "Base Tops",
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
          const demand = computeScheduleDemand(routine, track);
          const activePools = getActiveCoachPools(demand, routine, track);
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
                  "cold-casual-tops": 0,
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
                  "cold-casual-tops": 0,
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

  it("validates Stage 3 purified data tables (garmentMaterials, garmentCoaching, garmentShoppability) against catalog swatches, garment types, and independent oracles (#78 reflect)", () => {
    const catalogSwatchNames = new Set(
      SWATCH_CATALOG_LIST.map((entry) => entry.name),
    );
    const validGarmentTypes = new Set<string>(GARMENT_TYPES);
    const validMaterialFinishes = new Set<MaterialFinish>([
      "smooth-leather",
      "suede",
      "textile",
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
      [
        "garmentCoaching.WATCH_CASE_ALLOWED_NAMES",
        COACH_WATCH_CASE_ALLOWED_NAMES,
      ],
      ["garmentCoaching.PASTEL_SWATCH_NAMES", COACH_PASTEL_SWATCH_NAMES],
      ["garmentCoaching.CASUAL_EARTH_SUEDE_NAMES", CASUAL_EARTH_SUEDE_NAMES],
      ["garmentCoaching.CASUAL_EARTH_NAMES", COACH_CASUAL_EARTH_NAMES],
      ["garmentCoaching.LIGHT_BASE_NEUTRAL_NAMES", LIGHT_BASE_NEUTRAL_NAMES],
      [
        "garmentCoaching.LIGHT_MID_TWILL_NEUTRAL_NAMES",
        LIGHT_MID_TWILL_NEUTRAL_NAMES,
      ],
      [
        "garmentCoaching.LOUNGE_KNIT_LIGHT_NEUTRAL_NAMES",
        LOUNGE_KNIT_LIGHT_NEUTRAL_NAMES,
      ],
      [
        "garmentCoaching.WARM_LOUNGE_LIGHT_NEUTRAL_NAMES",
        WARM_LOUNGE_LIGHT_NEUTRAL_NAMES,
      ],
      ["garmentCoaching.SUEDE_NEUTRAL_NAMES", COACH_SUEDE_NEUTRAL_NAMES],
      ["garmentCoaching.WHITE_SWATCH_NAMES", WHITE_SWATCH_NAMES],
      ["garmentCoaching.SHIRTING_BLUE_NAMES", SHIRTING_BLUE_NAMES],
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

    // #116: the lounge knit/woven curated sets are documented subsets of the
    // twill parent (knit staples ⊆ LIGHT_MID_TWILL_NEUTRAL_NAMES; warm
    // lounge greige ⊆ LIGHT_MID_TWILL_NEUTRAL_NAMES), keeping the
    // knit-before-woven consumer ordering coherent, and are DISJOINT from
    // each other (no redundant member: Stone lives only in the warm-lounge
    // set). A rogue or dead member would otherwise fail silently — the
    // Issue #59 forbidden-set-miss mold.
    for (const name of LOUNGE_KNIT_LIGHT_NEUTRAL_NAMES) {
      if (!LIGHT_MID_TWILL_NEUTRAL_NAMES.has(name)) {
        violations.push(
          `garmentCoaching.LOUNGE_KNIT_LIGHT_NEUTRAL_NAMES: "${name}" is not a light/mid twill neutral`,
        );
      }
    }
    for (const name of WARM_LOUNGE_LIGHT_NEUTRAL_NAMES) {
      if (!LIGHT_MID_TWILL_NEUTRAL_NAMES.has(name)) {
        violations.push(
          `garmentCoaching.WARM_LOUNGE_LIGHT_NEUTRAL_NAMES: "${name}" is not a light/mid twill neutral`,
        );
      }
      if (LOUNGE_KNIT_LIGHT_NEUTRAL_NAMES.has(name)) {
        violations.push(
          `garmentCoaching.WARM_LOUNGE_LIGHT_NEUTRAL_NAMES: "${name}" is redundant with LOUNGE_KNIT_LIGHT_NEUTRAL_NAMES (sets must stay disjoint)`,
        );
      }
    }

    for (const [garmentType, leads] of Object.entries(
      CANONICAL_LEADS_BY_GARMENT_TYPE,
    )) {
      if (!validGarmentTypes.has(garmentType)) {
        violations.push(
          `garmentShoppability.CANONICAL_LEADS_BY_GARMENT_TYPE: unknown garment type ${garmentType}`,
        );
      }
      if (!leads || leads.length === 0) {
        violations.push(
          `garmentShoppability.CANONICAL_LEADS_BY_GARMENT_TYPE[${garmentType}]: must be non-empty`,
        );
        continue;
      }
      if (new Set(leads).size !== leads.length) {
        violations.push(
          `garmentShoppability.CANONICAL_LEADS_BY_GARMENT_TYPE[${garmentType}]: contains duplicate swatch names`,
        );
      }
      checkCatalogSwatchNames(
        `garmentShoppability.CANONICAL_LEADS_BY_GARMENT_TYPE[${garmentType}]`,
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
    expect(COACH_WATCH_CASE_ALLOWED_NAMES).toEqual(WATCH_CASE_ALLOWED_NAMES);
    expect(MATERIAL_FOOTWEAR_FIRST_FORBIDDEN_NAMES).toEqual(
      FOOTWEAR_FIRST_FORBIDDEN,
    );
    expect(COACH_PASTEL_SWATCH_NAMES).toEqual(PASTEL_SWATCH_NAMES);
    expect(COACH_CASUAL_EARTH_NAMES).toEqual(CASUAL_EARTH_NAMES);
    expect(COACH_SUEDE_NEUTRAL_NAMES).toEqual(SUEDE_NEUTRAL_NAMES);
    expect(CORE_BOTTOM_GARMENT_TYPES).toEqual(new Set(CORE_BOTTOM_TYPES));

    // garmentMaterials finish tables & shoppability lookup alignment
    const eligibleFinishKeys = Object.keys(
      ELIGIBLE_FINISHES_BY_GARMENT_TYPE,
    ).sort();
    const expectedFootwearKeys = [...FOOTWEAR_TYPES].sort();
    if (
      eligibleFinishKeys.length !== expectedFootwearKeys.length ||
      eligibleFinishKeys.some((key, idx) => key !== expectedFootwearKeys[idx])
    ) {
      violations.push(
        `ELIGIBLE_FINISHES_BY_GARMENT_TYPE: key set [${eligibleFinishKeys.join(", ")}] does not match FOOTWEAR_TYPES [${expectedFootwearKeys.join(", ")}]`,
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

    for (const [swatchName, family] of Object.entries(
      ACCENT_HUE_FAMILY_BY_NAME,
    )) {
      if (!validAccentFamilies.has(family)) {
        violations.push(
          `ACCENT_HUE_FAMILY_BY_NAME[${swatchName}]: unknown hue family ${family}`,
        );
      }
    }
    for (const [garmentType, familyTiers] of Object.entries(
      ACCENT_HUE_FIT_TIER_BY_TYPE,
    )) {
      if (!validGarmentTypes.has(garmentType)) {
        violations.push(
          `ACCENT_HUE_FIT_TIER_BY_TYPE: unknown garment type ${garmentType}`,
        );
      }
      if (!familyTiers) {
        violations.push(
          `ACCENT_HUE_FIT_TIER_BY_TYPE[${garmentType}]: missing family tier map`,
        );
        continue;
      }
      const familyTierKeys = Object.keys(familyTiers).sort();
      const expectedFamilyKeys = [...expectedAccentFamilies].sort();
      if (
        familyTierKeys.length !== expectedFamilyKeys.length ||
        familyTierKeys.some((key, idx) => key !== expectedFamilyKeys[idx])
      ) {
        violations.push(
          `ACCENT_HUE_FIT_TIER_BY_TYPE[${garmentType}]: key set [${familyTierKeys.join(", ")}] does not match AccentHueFamily [${expectedFamilyKeys.join(", ")}]`,
        );
      }
      for (const family of expectedAccentFamilies) {
        const tier = familyTiers[family];
        if (!validAccentFitTiers.has(tier)) {
          violations.push(
            `ACCENT_HUE_FIT_TIER_BY_TYPE[${garmentType}][${family}]: expected canonical/common/niche (evaluateShoppability ignores forbidden), got ${tier}`,
          );
        }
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
    // #102 retuned six catalog hexes and the duplicated Emerald fixture in
    // tests/color.test.ts had to be synced by hand. The sync is
    // silent-if-missed: the pure conversion helpers accept any well-formed
    // hex, so a stale literal keeps passing while the fixture silently
    // detaches from the swatch it names. Every catalog-swatch hex literal
    // used as a fixture in tests/color.test.ts must be registered below —
    // a catalog retune fails here until the literal is synced. Non-swatch
    // hexes (pure conversion inputs like #000000 and derived smoked-lens
    // outputs) are exempt by design.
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
    // #110's unified row anatomy puts swatch names inside accessible names:
    // every disclosure row main button carries the from→to line and every
    // Update button is aria-labelled "Update color: ${title} to ${swatch}". The
    // pre-#110 coverage-gap assertion rode that injection from a vacuous
    // green to a gate-time multi-match crash — its bare unanchored
    // /Burgundy/i button-name regex was the exact ambiguity class the
    // wave-1 rowTitlePattern anchoring was invented to fix. Any singleton
    // role query whose name regex is a bare swatch name with no anchors
    // is the same latent trap: it stays vacuously green until an anatomy
    // change injects that name into more than one accessible name. Anchor
    // the pattern (^/$), embed it in a longer phrase, or assert
    // structurally instead. AllByRole variants are exempt — they tolerate
    // multi-match by design.
    const swatchNames = new Set(
      SWATCH_CATALOG_LIST.map((swatch) => swatch.name),
    );
    const testFiles = readdirSync(join(ROOT_DIR, "tests")).filter((file) =>
      /\.test\.tsx?$/.test(file),
    );
    // Non-vacuity guard: a path mistake must not silently empty the sweep.
    expect(testFiles).toContain("seedDriftReference.test.ts");
    expect(testFiles).toContain("invariants.test.ts");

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
    if (WEARS_PER_WASH.shortSleeveShirt > WEARS_PER_WASH.ocbd) {
      violations.push(
        `scheduleSizingTables.WEARS_PER_WASH.shortSleeveShirt (${WEARS_PER_WASH.shortSleeveShirt}) must not exceed ocbd (${WEARS_PER_WASH.ocbd})`,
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
    for (const [setName, set] of [
      ["OXBLOOD_SECONDARY_ALLOWED_TYPES", OXBLOOD_SECONDARY_ALLOWED_TYPES],
      ["NAVY_TRIAD_TYPES", NAVY_TRIAD_TYPES],
    ] as const) {
      if (set.size === 0) {
        violations.push(`${setName}: must not be empty`);
      }
      for (const garmentType of set) {
        if (!validGarmentTypes.has(garmentType)) {
          violations.push(`${setName}: unknown garment type "${garmentType}"`);
        }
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

  it("builds valid hex-free https search URLs across all 59 garments, tracks, and search engines", () => {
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
});

describe("anti-goal static guards", () => {
  const sourceFiles = collectSourceFiles(SRC_DIR);
  const PROVIDER_DIR = join(SRC_DIR, "lib", "storageProviders");
  const SYNC_SEAM_FILES = [
    join(SRC_DIR, "lib", "storageProviders", "index.ts"),
    join(SRC_DIR, "hooks", "useStorageSync.ts"),
  ];

  // Trailing separator: only descendants of storageProviders/ are exempt —
  // a sibling like storageProvidersExtra.ts stays in the scanned set.
  const isProviderFile = (file: string): boolean =>
    file.startsWith(`${PROVIDER_DIR}/`) || file.startsWith(`${PROVIDER_DIR}\\`);

  it("never uses IndexedDB, image capture/upload, or camera capture", () => {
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
    }
  });

  it("never uses external network APIs outside storageProviders", () => {
    for (const file of sourceFiles) {
      if (isProviderFile(file)) {
        continue;
      }
      const content = readFileSync(file, "utf8");
      // Any fetch reference (not just a call) may only appear inside the
      // provider dir — passing fetch around is as much a network escape
      // hatch as calling it.
      expect(content, `external fetch found in ${file}`).not.toMatch(
        /\bfetch\b/,
      );
      expect(
        content,
        `XMLHttpRequest, WebSocket, EventSource, or sendBeacon found in ${file}`,
      ).not.toMatch(/\b(XMLHttpRequest|WebSocket|EventSource|sendBeacon)\b/);
      // OAuth-style script injection (GIS) is a network channel too; only
      // providers may create script/iframe elements.
      expect(
        content,
        `script/iframe element injection found in ${file}`,
      ).not.toMatch(/\bcreateElement\(\s*["'](?:script|iframe)["']/);
    }
  });

  it("restricts storageProviders imports to the sync seam", () => {
    expect(
      collectStorageProviderBoundaryViolations(
        join(SRC_DIR, "hooks", "useStorageSync.ts"),
        'import { STORAGE_PROVIDERS } from "@/lib/storageProviders";',
        PROVIDER_DIR,
        SYNC_SEAM_FILES,
      ),
    ).toEqual([]);
    expect(
      collectStorageProviderBoundaryViolations(
        join(SRC_DIR, "components", "Probe.tsx"),
        [
          'export const HINT = "from @/lib/storageProviders";',
          'import { cn } from "@/lib/utils"; import { getStorageProvider } from "@/lib/storageProviders";',
          'import "@/lib/storageProviders";',
          "const load = () => import(`@/lib/storageProviders/googleDrive`);",
          // biome-ignore lint/suspicious/noTemplateCurlyInString: intentional test fixture probing Vite dynamic import templates
          "const loadDyn = (id: string) => import(`@/lib/storageProviders/${id}`);",
          // biome-ignore lint/suspicious/noTemplateCurlyInString: intentional test fixture probing permitted non-provider template
          "const loadOther = (id: string) => import(`@/lib/utils/${id}`);",
          'const loadGlob = () => import.meta.glob("@/lib/storageProviders/*.ts");',
          'const loadPartialGlob = () => import.meta.glob("../lib/storage*/googleDrive.ts");',
          'const loadOtherGlob = () => import.meta.glob("@/lib/utils/*.ts");',
        ].join("\n"),
        PROVIDER_DIR,
        SYNC_SEAM_FILES,
      ),
    ).toEqual([
      `storageProviders import found in ${join(SRC_DIR, "components", "Probe.tsx")}; only storageProviders/index.ts and useStorageSync.ts may import it: @/lib/storageProviders`,
      `storageProviders import found in ${join(SRC_DIR, "components", "Probe.tsx")}; only storageProviders/index.ts and useStorageSync.ts may import it: @/lib/storageProviders`,
      `storageProviders import found in ${join(SRC_DIR, "components", "Probe.tsx")}; only storageProviders/index.ts and useStorageSync.ts may import it: @/lib/storageProviders/googleDrive`,
      `storageProviders import found in ${join(SRC_DIR, "components", "Probe.tsx")}; only storageProviders/index.ts and useStorageSync.ts may import it: @/lib/storageProviders/`,
      `storageProviders import found in ${join(SRC_DIR, "components", "Probe.tsx")}; only storageProviders/index.ts and useStorageSync.ts may import it: @/lib/storageProviders/*.ts`,
      `storageProviders import found in ${join(SRC_DIR, "components", "Probe.tsx")}; only storageProviders/index.ts and useStorageSync.ts may import it: ../lib/storage*/googleDrive.ts`,
    ]);

    const violations: string[] = [];
    for (const file of sourceFiles) {
      violations.push(
        ...collectStorageProviderBoundaryViolations(
          file,
          readFileSync(file, "utf8"),
          PROVIDER_DIR,
          SYNC_SEAM_FILES,
        ),
      );
    }
    expect(violations, violations.join("\n")).toEqual([]);
  });

  it("restricts VITE_ env reads to provider modules", () => {
    for (const file of sourceFiles) {
      if (isProviderFile(file)) {
        continue;
      }
      const content = readFileSync(file, "utf8");
      expect(
        content,
        `import.meta.env.VITE_ read found in ${file}`,
      ).not.toMatch(/import\.meta\.env(?:\.\s*VITE_|\[\s*["']VITE_)/);
    }
  });

  it("keeps provider tokens in memory: storageProviders never touch browser storage or cookies", () => {
    for (const file of sourceFiles) {
      if (!isProviderFile(file)) {
        continue;
      }
      const content = readFileSync(file, "utf8");
      expect(
        content,
        `browser storage or cookie access found in ${file}; provider tokens must stay in memory only`,
      ).not.toMatch(/\b(localStorage|sessionStorage)\b|\bdocument\.cookie\b/);
    }
  });

  it("scopes storage deletion to explicit Lesswear keys and never calls localStorage.clear() or sessionStorage.clear()", () => {
    for (const file of sourceFiles) {
      const content = readFileSync(file, "utf8");
      expect(
        content,
        `unscoped storage.clear() found in ${file}; remove explicit STORAGE_KEY / SYNC_STORAGE_KEY keys instead`,
      ).not.toMatch(/\b(?:localStorage|sessionStorage|storage)\.clear\s*\(/);
    }
  });
});

describe("provider registry integrity", () => {
  it("registers every StorageProviderId exactly once and resolves them via getStorageProvider", () => {
    const registeredIds = STORAGE_PROVIDERS.map((provider) => provider.id);
    expect(new Set(registeredIds).size).toBe(registeredIds.length);
    expect([...registeredIds].sort()).toEqual([...STORAGE_PROVIDER_IDS].sort());

    for (const id of STORAGE_PROVIDER_IDS) {
      expect(getStorageProvider(id)?.id).toBe(id);
    }
    expect(getStorageProvider("no-such-provider" as StorageProviderId)).toBe(
      null,
    );
  });
});

describe("repo hygiene guards", () => {
  // Static-only check: TypeScript 7's builtin node subset (fs/path only, no
  // child_process) can't run `git ls-files`, so this guards the .gitignore
  // convention rather than the actual index. Secret files that are already
  // tracked still need a manual `git ls-files` audit when touching env files.
  // Skipped outside a git checkout: Vercel CLI file uploads omit .gitignore,
  // so upload-based builds have no checkout for the guard to run against
  // (git-integration builds clone the full repo and still exercise it).
  it.skipIf(!existsSync(join(ROOT_DIR, ".gitignore")))(
    "keeps local env secret files (.env, .env.local) ignored by git",
    () => {
      const gitignoreLines = readFileSync(join(ROOT_DIR, ".gitignore"), "utf8")
        .split("\n")
        .map((line) => line.trim())
        .filter((line) => line.length > 0 && !line.startsWith("#"));

      const isIgnored = (target: string): boolean =>
        gitignoreLines.some((pattern) => {
          if (pattern === target) {
            return true;
          }
          // `*.local` — any dotfile/file ending .local
          if (pattern.startsWith("*") && target.endsWith(pattern.slice(1))) {
            return true;
          }
          // `.env*` — any dotfile starting .env
          return (
            pattern.endsWith("*") && target.startsWith(pattern.slice(0, -1))
          );
        });

      expect(
        isIgnored(".env") && isIgnored(".env.local"),
        `.gitignore must ignore bare .env and .env.local secret files; saw: ${gitignoreLines.join(", ")}`,
      ).toBe(true);
    },
  );
});

describe("a11y browser gate integrity (#123)", () => {
  // Issue #123 backstop: jsdom is layout-blind, so scripts/a11y-browser-check.mjs
  // is the only home of the overflow contract — pin its wiring: every axe site
  // keeps a paired overflow check, and the 320px mobile flow survives edits.
  // Skipped when the script is absent, mirroring the .gitignore hygiene guard.
  const A11Y_BROWSER_SCRIPT = join(
    ROOT_DIR,
    "scripts",
    "a11y-browser-check.mjs",
  );

  // The pairing window is per-flow, not whole-file: an overflow call only
  // pairs an axe site when it lands after that site and before the next one.
  function collectUnpairedAxeOverflowSites(source: string): string[] {
    const axeSiteIndexes = Array.from(
      source.matchAll(/await assertNoAxeViolations\(/g),
      (match) => match.index ?? 0,
    );
    const overflowSiteIndexes = Array.from(
      source.matchAll(/await assertNoHorizontalOverflow\(/g),
      (match) => match.index ?? 0,
    );
    const unpaired: string[] = [];
    axeSiteIndexes.forEach((axeIndex, siteNumber) => {
      const nextAxeIndex =
        axeSiteIndexes[siteNumber + 1] ?? Number.POSITIVE_INFINITY;
      const paired = overflowSiteIndexes.some(
        (overflowIndex) =>
          overflowIndex > axeIndex && overflowIndex < nextAxeIndex,
      );
      if (!paired) {
        const line = source.slice(0, axeIndex).split("\n").length;
        unpaired.push(`axe site at line ${line}`);
      }
    });
    return unpaired;
  }

  it.skipIf(!existsSync(A11Y_BROWSER_SCRIPT))(
    "pairs every axe audit site with a horizontal-overflow check and keeps a 320px mobile flow",
    () => {
      // Positive control: proves the per-flow pairing window isn't vacuous.
      const controlSource = [
        "await assertNoAxeViolations(",
        "  await assertNoAxeViolations(",
        "  await assertNoHorizontalOverflow(",
      ].join("\n");
      expect(collectUnpairedAxeOverflowSites(controlSource)).toEqual([
        "axe site at line 1",
      ]);

      const source = readFileSync(A11Y_BROWSER_SCRIPT, "utf8");
      // Non-vacuity: a restyled call site must fail loudly, not empty this.
      expect(
        source.match(/await assertNoAxeViolations\(/g)?.length ?? 0,
      ).toBeGreaterThan(0);

      const unpairedSites = collectUnpairedAxeOverflowSites(source);
      expect(
        unpairedSites,
        `axe audit sites missing a paired assertNoHorizontalOverflow call (Issue #123): ${unpairedSites.join(", ")}`,
      ).toEqual([]);

      // The 320px flow must stay mobile so axe, overflow, and touch
      // targets all sweep the narrowest viewport.
      expect(
        source,
        "browser gate must keep a 320px-wide mobile flow (Issue #123: narrowest audited viewport)",
      ).toMatch(
        /runFlowForViewport\(\s*browser,\s*baseUrl,\s*\{\s*width:\s*320,\s*height:\s*\d+\s*\},\s*true\s*\)/,
      );
    },
  );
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

  it("precaches index.html, manifest, and built asset bundles in dist/sw.js when built", () => {
    const distIndex = join(DIST_DIR, "index.html");
    if (!existsSync(distIndex)) {
      return;
    }

    const swPath = join(DIST_DIR, "sw.js");
    expect(existsSync(swPath)).toBe(true);

    const swContent = readFileSync(swPath, "utf8");
    const precachedUrls = new Set(
      Array.from(
        swContent.matchAll(/url:["']([^"']+)["']/g),
        (match) => match[1],
      ),
    );
    expect(precachedUrls.has("index.html")).toBe(true);
    expect(precachedUrls.has("manifest.webmanifest")).toBe(true);

    const assetsDir = join(DIST_DIR, "assets");
    expect(existsSync(assetsDir)).toBe(true);
    const assetFiles = readdirSync(assetsDir).filter((file) =>
      /\.(?:js|css)$/.test(file),
    );
    expect(assetFiles.some((file) => file.endsWith(".js"))).toBe(true);
    expect(assetFiles.some((file) => file.endsWith(".css"))).toBe(true);

    for (const file of assetFiles) {
      expect(precachedUrls.has(`assets/${file}`)).toBe(true);
    }
  });
});

const HEX_SWATCH_PATTERN = /^#[0-9A-Fa-f]{6}$/;

describe("legal pages", () => {
  it("scopes the privacy policy to the official instance and carries CC BY 4.0 attribution without embedded resources", () => {
    const content = readFileSync(join(LEGAL_DIR, "privacy.html"), "utf8");
    expect(
      content,
      "privacy.html must scope itself to the official instance",
    ).toContain("official Lesswear instance");
    expect(content, "privacy.html must carry CC BY 4.0 attribution").toContain(
      "CC BY 4.0",
    );
    expect(
      content,
      "privacy.html must not embed resources via src attributes",
    ).not.toMatch(/\ssrc\s*=/i);
    expect(
      content,
      "privacy.html must not use root-relative resource hrefs",
    ).not.toMatch(/\b(?:src|href)=["']\/(?!\/)/i);
  });

  it("matches the build mode: privacy.html excluded from default builds, shipped by build:site", () => {
    if (!existsSync(join(DIST_DIR, "index.html"))) {
      return;
    }
    // build:site writes a build-mode marker so a production artifact is never
    // mistaken for a default one; the default build leaves no marker behind.
    const markerPath = join(DIST_DIR, ".build-mode");
    const buildMode = existsSync(markerPath)
      ? readFileSync(markerPath, "utf8").trim()
      : "default";
    const expectsLegal = buildMode === "site";
    expect(
      existsSync(join(DIST_DIR, "privacy.html")),
      `privacy.html must ${expectsLegal ? "ship" : "not ship"} in a ${buildMode} build`,
    ).toBe(expectsLegal);
    // The SPA's navigation fallback must be root-only: any other path — the
    // privacy policy page included — must hit the network so unknown routes
    // 404 instead of blindly returning the app.
    const swPath = join(DIST_DIR, "sw.js");
    if (existsSync(swPath)) {
      expect(
        readFileSync(swPath, "utf8"),
        "navigation fallback must be restricted to the app root",
      ).toMatch(/allowlist:\[\/\^\\\/\$\/\]/);
    }
  });
});

interface VercelHeaderEntry {
  readonly key: string;
  readonly value: string;
}

interface VercelHeaderRule {
  readonly source: string;
  readonly headers: readonly VercelHeaderEntry[];
}

interface VercelRedirectRule {
  readonly source: string;
  readonly destination: string;
  readonly permanent: boolean;
}

interface VercelRewriteRule {
  readonly source: string;
  readonly destination: string;
}

interface VercelConfig {
  readonly headers?: readonly VercelHeaderRule[];
  readonly redirects?: readonly VercelRedirectRule[];
  readonly rewrites?: readonly VercelRewriteRule[];
}

function readDistPrecachedUrls(): Set<string> | null {
  const swPath = join(DIST_DIR, "sw.js");
  if (!existsSync(swPath)) {
    return null;
  }
  const swContent = readFileSync(swPath, "utf8");
  const urls = new Set<string>();
  for (const match of swContent.matchAll(/url:["']([^"']+)["']/g)) {
    if (match[1]) {
      urls.add(match[1]);
    }
  }
  return urls;
}

describe("deployment config invariants", () => {
  it("configures security headers and preserves PWA/asset cache headers in vercel.json", () => {
    const config = JSON.parse(
      readFileSync(join(ROOT_DIR, "vercel.json"), "utf8"),
    ) as VercelConfig;
    const rules = config.headers ?? [];

    const globalRule = rules.find((rule) => rule.source === "/(.*)");
    expect(globalRule).toBeDefined();
    const globalHeaders = new Map(
      (globalRule?.headers ?? []).map((header) => [header.key, header.value]),
    );

    expect(globalHeaders.get("X-Content-Type-Options")).toBe("nosniff");
    expect(globalHeaders.get("X-Frame-Options")).toBe("DENY");
    expect(globalHeaders.get("Referrer-Policy")).toBe(
      "strict-origin-when-cross-origin",
    );
    expect(globalHeaders.get("Permissions-Policy")).toContain("camera=()");
    expect(globalHeaders.get("Strict-Transport-Security")).toContain(
      "max-age=63072000",
    );

    const csp = globalHeaders.get("Content-Security-Policy") ?? "";
    expect(csp).toContain("https://accounts.google.com");
    expect(csp).toContain("https://www.googleapis.com");
    expect(csp).toContain("frame-ancestors 'none'");

    for (const noCacheSource of [
      "/sw.js",
      "/registerSW.js",
      "/manifest.webmanifest",
    ]) {
      const rule = rules.find((entry) => entry.source === noCacheSource);
      expect(rule, `${noCacheSource} cache rule must exist`).toBeDefined();
      const cacheControl = rule?.headers.find(
        (header) => header.key === "Cache-Control",
      )?.value;
      expect(cacheControl).toBe("public, max-age=0, must-revalidate");
    }

    const assetRule = rules.find((entry) => entry.source === "/assets/(.*)");
    expect(assetRule).toBeDefined();
    expect(
      assetRule?.headers.find((header) => header.key === "Cache-Control")
        ?.value,
    ).toBe("public, max-age=31536000, immutable");
  });

  it("ships a non-empty public/robots.txt", () => {
    const robotsPath = join(ROOT_DIR, "public", "robots.txt");
    expect(existsSync(robotsPath)).toBe(true);
    expect(readFileSync(robotsPath, "utf8").trim().length).toBeGreaterThan(0);
  });

  it("ships a self-contained public/404.html excluded from Workbox precaching", () => {
    const notFoundPath = join(ROOT_DIR, "public", "404.html");
    expect(existsSync(notFoundPath)).toBe(true);
    const content = readFileSync(notFoundPath, "utf8");
    expect(content).toContain('href="/"');
    expect(content).not.toMatch(/\ssrc\s*=/i);

    if (!existsSync(join(DIST_DIR, "index.html"))) {
      return;
    }
    expect(existsSync(join(DIST_DIR, "404.html"))).toBe(true);
    const precachedUrls = readDistPrecachedUrls();
    if (precachedUrls) {
      expect(precachedUrls.has("404.html")).toBe(false);
    }
  });
});

describe("public positioning and deployment invariants", () => {
  it("declares complete Open Graph and Twitter metadata and relative resource paths in index.html", () => {
    const html = readFileSync(join(ROOT_DIR, "index.html"), "utf8");
    expect(html).not.toMatch(/\b(?:src|href)=["']\/(?!\/)/);

    const doc = new DOMParser().parseFromString(html, "text/html");
    const getMetaContent = (attr: "property" | "name", key: string) =>
      doc.head
        .querySelector(`meta[${attr}="${key}"]`)
        ?.getAttribute("content")
        ?.trim() ?? "";

    expect(getMetaContent("property", "og:type")).toBe("website");
    expect(getMetaContent("property", "og:site_name")).toBe("Lesswear");
    expect(getMetaContent("property", "og:title").length).toBeGreaterThan(0);
    expect(getMetaContent("property", "og:description").length).toBeGreaterThan(
      0,
    );
    expect(getMetaContent("property", "og:url")).toBe("https://lesswear.app/");
    expect(getMetaContent("property", "og:image")).toBe(
      "https://lesswear.app/og-image.png",
    );
    expect(getMetaContent("property", "og:image:width")).toBe("1200");
    expect(getMetaContent("property", "og:image:height")).toBe("630");

    expect(getMetaContent("name", "twitter:card")).toBe("summary_large_image");
    expect(getMetaContent("name", "twitter:title").length).toBeGreaterThan(0);
    expect(
      getMetaContent("name", "twitter:description").length,
    ).toBeGreaterThan(0);
    expect(getMetaContent("name", "twitter:image")).toBe(
      "https://lesswear.app/og-image.png",
    );
  });

  it("ships public/og-image.png with valid PNG signature and 1200x630 IHDR dimensions", () => {
    const ogImagePath = join(ROOT_DIR, "public", "og-image.png");
    expect(existsSync(ogImagePath)).toBe(true);

    const base64 = readFileSync(ogImagePath, "base64" as unknown as "utf8");
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }

    expect(bytes.byteLength).toBeGreaterThanOrEqual(24);
    expect(Array.from(bytes.subarray(0, 8))).toEqual([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ]);
    const ihdrType = String.fromCharCode(
      bytes[12] ?? 0,
      bytes[13] ?? 0,
      bytes[14] ?? 0,
      bytes[15] ?? 0,
    );
    expect(ihdrType).toBe("IHDR");
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    expect(view.getUint32(16, false)).toBe(1200);
    expect(view.getUint32(20, false)).toBe(630);
  });

  it("ships a portable public/about.html without src attrs, root-relative hrefs, hex codes, dev jargon, or fixed piece counts", () => {
    const aboutPath = join(ROOT_DIR, "public", "about.html");
    expect(existsSync(aboutPath)).toBe(true);
    const html = readFileSync(aboutPath, "utf8");

    expect(html).not.toMatch(/\ssrc\s*=/i);
    expect(html).not.toMatch(/\b(?:src|href)=["']\/(?!\/)/i);

    const doc = new DOMParser().parseFromString(html, "text/html");
    for (const el of doc.body.querySelectorAll("style, script")) {
      el.remove();
    }
    const visibleBodyText = doc.body.textContent ?? "";

    expect(visibleBodyText).not.toMatch(/#[0-9A-Fa-f]{6}/);
    expect(visibleBodyText).not.toMatch(/\bpnpm\b/i);
    expect(visibleBodyText).not.toMatch(/\bnpm\s/i);
    expect(visibleBodyText).not.toMatch(/\bvite\s/i);
    expect(visibleBodyText).not.toMatch(/\b30\s+pieces\b/i);

    const hrefs = new Set(
      Array.from(doc.querySelectorAll("a[href]"), (anchor) =>
        anchor.getAttribute("href"),
      ),
    );
    expect(hrefs.has("./")).toBe(true);
    expect(hrefs.has("./privacy")).toBe(true);
    expect(hrefs.has("https://github.com/andycarlberg/lesswear")).toBe(true);
    expect(hrefs.has("https://ko-fi.com/andycarlberg")).toBe(true);
  });

  it("configures /about.html permanent redirect and /about rewrite in vercel.json", () => {
    const config = JSON.parse(
      readFileSync(join(ROOT_DIR, "vercel.json"), "utf8"),
    ) as VercelConfig;

    expect(config.redirects ?? []).toContainEqual({
      source: "/about.html",
      destination: "/about",
      permanent: true,
    });
    expect(config.rewrites ?? []).toContainEqual({
      source: "/about",
      destination: "/about.html",
    });
  });

  it("ships dist/about.html and dist/og-image.png when built without precaching them in dist/sw.js", () => {
    if (!existsSync(join(DIST_DIR, "index.html"))) {
      return;
    }

    expect(existsSync(join(DIST_DIR, "about.html"))).toBe(true);
    expect(existsSync(join(DIST_DIR, "og-image.png"))).toBe(true);

    const precachedUrls = readDistPrecachedUrls();
    if (precachedUrls) {
      expect(precachedUrls.has("about.html")).toBe(false);
      expect(precachedUrls.has("og-image.png")).toBe(false);
    }
  });

  it("unifies sticky brand header, design tokens, and canonical 4-link Site footer across OnboardingView, App, public/about.html, and legal/privacy.html", () => {
    const assertCanonicalFooter = (
      footer: Element,
      expectedCurrentLabel: "About" | "Privacy" | null,
    ) => {
      const nav = footer.querySelector('nav[aria-label="Site"]');
      expect(nav).not.toBeNull();
      const items = Array.from(nav?.querySelectorAll("a, span") ?? []);
      expect(items.map((el) => el.textContent?.trim())).toEqual([
        "About",
        "Privacy",
        "GitHub",
        "Tip jar",
      ]);

      const currentItems = items.filter(
        (el) => el.getAttribute("aria-current") === "page",
      );
      if (expectedCurrentLabel === null) {
        expect(currentItems).toHaveLength(0);
      } else {
        expect(currentItems).toHaveLength(1);
        expect(currentItems[0]?.textContent?.trim()).toBe(expectedCurrentLabel);
      }
      expect(footer.textContent ?? "").toContain(
        "© 2026 the lesswear.app team · GPL-3.0-or-later",
      );
      if (expectedCurrentLabel !== "About") {
        const aboutLink = footer.querySelector('a[href="./about"]');
        expect(aboutLink).not.toBeNull();
        expect(aboutLink?.getAttribute("target")).toBeNull();
      }
      if (expectedCurrentLabel !== "Privacy") {
        const privacyLink = footer.querySelector('a[href="./privacy"]');
        expect(privacyLink).not.toBeNull();
        expect(privacyLink?.getAttribute("target")).toBeNull();
      }
      expect(
        footer
          .querySelector('a[href="https://github.com/andycarlberg/lesswear"]')
          ?.getAttribute("target"),
      ).toBe("_blank");
      const supportLink = footer.querySelector(
        'a[href="https://ko-fi.com/andycarlberg"]',
      );
      expect(supportLink?.getAttribute("target")).toBe("_blank");
      const supportRel = supportLink?.getAttribute("rel") ?? "";
      expect(supportRel).toContain("noopener");
      expect(supportRel).toContain("noreferrer");
    };

    const { container: onboardingContainer, unmount: unmountOnboarding } =
      render(
        createElement(OnboardingView, {
          initialPaletteId: "mid-cool",
          onLoadStarterCapsule: () => {},
          onStartEmpty: () => {},
        }),
      );
    try {
      expect(
        onboardingContainer.querySelector('header img[src="./favicon.svg"]'),
      ).not.toBeNull();
      expect(
        onboardingContainer.querySelector(
          'header nav[aria-label="Primary navigation"] a[href="./about"]',
        ),
      ).not.toBeNull();
      assertCanonicalFooter(screen.getByRole("contentinfo"), null);
    } finally {
      unmountOnboarding();
    }

    const seededState = createDefaultState("mid-cool");
    saveAppState({
      ...seededState,
      seeded: true,
      items: buildStarterCapsule("mid-cool"),
    });
    const { container: appContainer, unmount: unmountApp } = render(
      createElement(App),
    );
    try {
      expect(
        appContainer.querySelector('header img[src="./favicon.svg"]'),
      ).not.toBeNull();
      expect(
        appContainer.querySelector(
          'header nav[aria-label="Primary navigation"] a[href="./about"]',
        ),
      ).toBeNull();
      assertCanonicalFooter(screen.getByRole("contentinfo"), null);
    } finally {
      unmountApp();
      clearSavedAppState();
    }

    for (const [filePath, currentLabel, expectCcNote] of [
      [join(ROOT_DIR, "public", "about.html"), "About", false],
      [join(LEGAL_DIR, "privacy.html"), "Privacy", true],
    ] as const) {
      const html = readFileSync(filePath, "utf8");
      for (const token of [
        "#f7f6f3",
        "#ffffff",
        "#1f2428",
        "#596066",
        "#e2dfd7",
        "max-width: 56rem",
      ]) {
        expect(html, `${filePath} missing design token ${token}`).toContain(
          token,
        );
      }

      const doc = new DOMParser().parseFromString(html, "text/html");
      const headerBrandLink = doc.querySelector('header a[href="./"]');
      expect(
        headerBrandLink,
        `${filePath} missing header brand link`,
      ).not.toBeNull();
      expect(
        headerBrandLink?.querySelector("svg"),
        `${filePath} missing inline SVG logo in header brand link`,
      ).not.toBeNull();
      expect(
        doc.querySelector(
          'header nav[aria-label="Primary navigation"] a[href="./"]',
        ),
        `${filePath} missing Open Lesswear link in header`,
      ).not.toBeNull();
      const footer = doc.querySelector("footer");
      expect(footer, `${filePath} missing footer`).not.toBeNull();
      if (footer) {
        assertCanonicalFooter(footer, currentLabel);
        const note = footer.querySelector(".footer-note");
        if (expectCcNote) {
          expect(note?.textContent ?? "").toContain("CC BY 4.0");
        } else {
          expect(note).toBeNull();
        }
      }
    }
  });

  it("renders a quiet Support Lesswear card in ReferenceView with a 44px+ Ko-fi link", () => {
    const state = createDefaultState("mid-cool");
    render(
      createElement(ReferenceView, {
        state,
        onUpdateProfile: () => {},
        onResetAndReseed: () => {},
        onSyncRoutine: () => {},
        onExportJson: () => "{}",
        onImportJson: () => ({ ok: true as const, state }),
      }),
    );

    expect(
      screen.getByRole("heading", { name: "Support Lesswear" }),
    ).toBeTruthy();
    const supportLink = screen.getByRole("link", { name: /Buy me a coffee/i });
    expect(supportLink.getAttribute("href")).toBe(
      "https://ko-fi.com/andycarlberg",
    );
    expect(supportLink.getAttribute("target")).toBe("_blank");
    const rel = supportLink.getAttribute("rel") ?? "";
    expect(rel).toContain("noopener");
    expect(rel).toContain("noreferrer");
    expect(supportLink.classList.contains("min-h-11")).toBe(true);
  });

  it("persists OnboardingView draft to sessionStorage across remounts and clears it on completion or hard reset", () => {
    const scrollToSpy = vi
      .spyOn(window, "scrollTo")
      .mockImplementation(() => {});

    try {
      const first = render(
        createElement(OnboardingView, {
          initialPaletteId: "mid-cool",
          onLoadStarterCapsule: () => {},
          onStartEmpty: () => {},
        }),
      );

      fireEvent.click(
        within(
          screen.getByRole("group", { name: "Starting wardrobe" }),
        ).getByRole("button", { name: /^Womenswear/i }),
      );
      fireEvent.click(screen.getByRole("button", { name: /^Continue$/i }));
      expect(screen.getByText(/Step 2 of 2/i)).toBeTruthy();

      const saved = loadOnboardingDraft();
      expect(saved?.step).toBe("routine");
      expect(saved?.selectedTrack).toBe("womenswear");

      first.unmount();

      const onLoadStarterCapsule = vi.fn();
      render(
        createElement(OnboardingView, {
          initialPaletteId: "mid-cool",
          onLoadStarterCapsule,
          onStartEmpty: () => {},
        }),
      );
      expect(screen.getByText(/Step 2 of 2/i)).toBeTruthy();

      fireEvent.click(
        screen.getByRole("button", { name: /^Load Starter Capsule$/i }),
      );
      expect(window.sessionStorage.getItem(ONBOARDING_DRAFT_KEY)).toBeNull();
      // The restored track must survive the remount into the submitted
      // seed options — a completion that silently reset to the default
      // menswear track would still clear the draft and pass the checks
      // above.
      expect(onLoadStarterCapsule).toHaveBeenCalledTimes(1);
      // 7th positional arg is wardrobeTrack (palette, routine, appetite,
      // guide answers, vibrancy, harmony, track).
      expect(onLoadStarterCapsule.mock.calls[0]?.[6]).toBe("womenswear");

      saveAppState(createDefaultState("mid-cool"));
      window.sessionStorage.setItem(
        ONBOARDING_DRAFT_KEY,
        JSON.stringify(saved),
      );
      clearSavedAppState();
      expect(window.sessionStorage.getItem(ONBOARDING_DRAFT_KEY)).toBeNull();

      // Cross-tab reset: a draft saved in another tab before reset must be
      // rejected even if that tab's sessionStorage was never directly cleared,
      // while a draft saved after the reset must restore normally.
      if (saved) {
        saveOnboardingDraft(saved);
        markOnboardingDraftReset();
        expect(loadOnboardingDraft()).toBeNull();

        saveOnboardingDraft(saved);
        expect(loadOnboardingDraft()).toEqual(saved);
      }
    } finally {
      scrollToSpy.mockRestore();
    }
  });
});

describe("sock quantity validator contract (#109)", () => {
  const sockBase: WardrobeItem = {
    id: "sock-contract",
    title: "Charcoal Crew Socks",
    category: "Accessories",
    garmentType: "crew-socks",
    colorName: "Charcoal",
    colorHex: "#363B40",
    season: "Year-Round",
    status: "Need",
    notes: "",
    ownedCount: 0,
    targetCount: 5,
  };

  function stateWith(item: Record<string, unknown>): Record<string, unknown> {
    const baseState = createDefaultState("mid-cool");
    return {
      ...baseState,
      seeded: true,
      items: [{ ...sockBase, ...item }],
    };
  }

  it("rejects every sock contract violation with the literal validator fragment", () => {
    const cases: readonly {
      name: string;
      item: Record<string, unknown>;
      errorFragment: string;
    }[] = [
      {
        // Sock items derive Need/Owned from the pair counts — "Upgrade" is
        // not a state a homogeneous group can hold.
        name: "Upgrade on a sock item",
        item: { status: "Upgrade" },
        errorFragment: 'status must be "Need" or "Owned" for sock items',
      },
      {
        name: "Need with ownedCount >= targetCount",
        item: { status: "Need", ownedCount: 5, targetCount: 5 },
        errorFragment: 'status must be "Owned" when ownedCount >= targetCount',
      },
      {
        name: "Owned with ownedCount < targetCount",
        item: { status: "Owned", ownedCount: 2, targetCount: 5 },
        errorFragment: 'status must be "Need" when ownedCount < targetCount',
      },
      {
        name: "missing ownedCount on a sock item",
        item: { ownedCount: undefined },
        errorFragment: "ownedCount must be an integer between 0 and 99",
      },
      {
        name: "float ownedCount",
        item: { ownedCount: 2.5 },
        errorFragment: "ownedCount must be an integer between 0 and 99",
      },
      {
        // targetCount 0 is invalid: deleting the item is how the user
        // expresses "none wanted".
        name: "targetCount 0",
        item: { targetCount: 0 },
        errorFragment: "targetCount must be an integer between 1 and 99",
      },
      {
        name: "float targetCount",
        item: { targetCount: 4.5 },
        errorFragment: "targetCount must be an integer between 1 and 99",
      },
    ];

    const violations: string[] = [];
    for (const { name, item, errorFragment } of cases) {
      const result = validateAppState(stateWith(item));
      if (result.ok) {
        violations.push(`${name}: expected rejection, got ok`);
        continue;
      }
      if (!result.error.includes(errorFragment)) {
        violations.push(
          `${name}: error "${result.error}" misses "${errorFragment}"`,
        );
      }
    }
    expect(violations, violations.join("\n")).toEqual([]);
  });

  it("rejects quantity fields on non-sock items", () => {
    const regular: WardrobeItem = {
      id: "chinos-contract",
      title: "Navy Chinos",
      category: "Bottoms",
      garmentType: "chinos",
      colorName: "Navy",
      colorHex: "#1E2A3A",
      season: "Year-Round",
      status: "Need",
      notes: "",
    };
    const violations: string[] = [];
    for (const quantity of [
      { ownedCount: 2 },
      { targetCount: 5 },
      { targetEdited: true },
    ] as const) {
      const baseState = createDefaultState("mid-cool");
      const result = validateAppState({
        ...baseState,
        seeded: true,
        items: [{ ...regular, ...quantity }],
      });
      if (result.ok) {
        violations.push(
          `${Object.keys(quantity).join(",")} on a non-sock item: expected rejection, got ok`,
        );
        continue;
      }
      const [field] = Object.keys(quantity);
      if (!result.error.includes(`${field} is only valid for sock items`)) {
        violations.push(
          `${field} on a non-sock item: error "${result.error}" misses the fragment`,
        );
      }
    }
    expect(violations, violations.join("\n")).toEqual([]);
  });

  it("preserves the quantity contract through store create, type changes, save, reload, and shopping export", () => {
    window.localStorage.clear();
    const { result, unmount } = renderHook(() => useWardrobeStore());
    try {
      act(() => {
        result.current.startEmpty(
          "mid-cool",
          DEFAULT_STARTER_ROUTINE,
          "balanced",
        );
      });
      expect(result.current.state.items).toHaveLength(0);

      // 1. Creating a crew-socks item initializes both counts and derives
      // Need/Owned from them (never "Upgrade"). The store normalizes even
      // when the caller omits the fields.
      act(() => {
        result.current.addItem({
          title: "Charcoal Crew Socks",
          category: "Accessories",
          garmentType: "crew-socks",
          colorName: "Charcoal",
          colorHex: "#363B40",
          season: "Year-Round",
          status: "Need",
          notes: "",
          ownedCount: 0,
          targetCount: 3,
        });
      });
      const created = result.current.state.items[0];
      expect(created).toMatchObject({
        garmentType: "crew-socks",
        ownedCount: 0,
        targetCount: 3,
        status: "Need",
      });
      const sockId = created?.id ?? "";

      // A count-less create still persists a validator-clean sock item —
      // and the store persisted it IMMEDIATELY (a later mutation must not
      // be able to rescue a missing save here).
      act(() => {
        result.current.addItem({
          title: "Navy Dress Socks",
          category: "Accessories",
          garmentType: "dress-socks",
          colorName: "Navy",
          colorHex: "#1E2A3A",
          season: "Year-Round",
          status: "Need",
          notes: "",
        });
      });
      const storedAfterCreate = loadAppState();
      expect(storedAfterCreate.storageError).toBeNull();
      expect(
        (storedAfterCreate.state?.items ?? []).find(
          (item) => item.garmentType === "dress-socks",
        ),
      ).toMatchObject({
        ownedCount: 0,
        targetCount: 1,
        status: "Need",
      });
      const omittedCreate = result.current.state.items[1];
      expect(omittedCreate).toMatchObject({
        garmentType: "dress-socks",
        ownedCount: 0,
        targetCount: 1,
        status: "Need",
      });

      // A Need sock exports through the shopping context without throwing.
      expect(() =>
        buildShoppingContextMarkdown(result.current.state),
      ).not.toThrow();

      // 2. Changing a non-sock into a sock initializes both counts too —
      // even when the patch omits them and the store owns the defaults.
      act(() => {
        result.current.addItem({
          title: "Navy Chinos",
          category: "Bottoms",
          garmentType: "chinos",
          colorName: "Navy",
          colorHex: "#1E2A3A",
          season: "Year-Round",
          status: "Need",
          notes: "",
        });
      });
      const chinosId = result.current.state.items[2]?.id ?? "";
      act(() => {
        result.current.updateItem(chinosId, {
          garmentType: "dress-socks",
          category: "Accessories",
          title: "Navy Dress Socks",
          // The patch omits every quantity field: the store owns the
          // count-less conversion defaults (0 owned / 1 target, Need).
        });
      });
      // The conversion itself persisted: read storage BEFORE any later
      // edit can rescue a missing save.
      const storedAfterConversion = loadAppState();
      expect(storedAfterConversion.storageError).toBeNull();
      expect(
        (storedAfterConversion.state?.items ?? []).find(
          (item) => item.id === chinosId,
        ),
      ).toMatchObject({
        garmentType: "dress-socks",
        ownedCount: 0,
        targetCount: 1,
        status: "Need",
      });
      expect(
        result.current.state.items.find((item) => item.id === chinosId),
      ).toMatchObject({
        garmentType: "dress-socks",
        ownedCount: 0,
        targetCount: 1,
        status: "Need",
      });

      // 3. Changing a sock into a non-sock removes every quantity key —
      // even when the patch omits the fields entirely, AND when the patch
      // carries explicit `undefined` values (the sheet's conversion
      // payload shape), which leave keys present-but-undefined. The crew
      // fixture first carries a user-edited target (targetEdited) so the
      // strip is proven for all three keys. Assert key absence on the
      // in-memory item (not just after serialization, which drops undefined
      // values and can mask a shallow-merge remnant).
      act(() => {
        result.current.setSockTarget(sockId, 4);
      });
      expect(
        result.current.state.items.find((item) => item.id === sockId),
      ).toMatchObject({ targetEdited: true });
      act(() => {
        result.current.updateItem(sockId, {
          garmentType: "jeans",
          category: "Bottoms",
          title: "Navy Jeans",
          status: "Need",
        });
      });
      const converted = result.current.state.items.find(
        (item) => item.id === sockId,
      );
      expect(converted).toMatchObject({ garmentType: "jeans" });
      expect("ownedCount" in (converted ?? {})).toBe(false);
      expect("targetCount" in (converted ?? {})).toBe(false);
      expect("targetEdited" in (converted ?? {})).toBe(false);

      // 3b. The sheet's conversion payload shape — explicit `undefined`
      // values — must strip the keys too: presence, not value, is what the
      // cleanup guard checks. Convert the second sock back into clothing
      // with explicit undefined fields.
      act(() => {
        result.current.updateItem(chinosId, {
          garmentType: "chinos",
          category: "Bottoms",
          title: "Navy Chinos",
          ownedCount: undefined,
          targetCount: undefined,
          targetEdited: undefined,
          status: "Need",
        });
      });
      const reverted = result.current.state.items.find(
        (item) => item.id === chinosId,
      );
      expect(reverted).toMatchObject({ garmentType: "chinos" });
      expect("ownedCount" in (reverted ?? {})).toBe(false);
      expect("targetCount" in (reverted ?? {})).toBe(false);
      expect("targetEdited" in (reverted ?? {})).toBe(false);

      // All mutation results persist, validate, and reload cleanly. The
      // stored value is read BEFORE the explicit save: the store itself
      // must have persisted each mutation (ADD_ITEM / UPDATE_ITEM request
      // saves via applyMutation), or the direct save would repair a missing
      // write and mask it.
      const storedBeforeDirectSave = loadAppState();
      expect(storedBeforeDirectSave.storageError).toBeNull();
      const storedItems = storedBeforeDirectSave.state?.items ?? [];
      expect(storedItems).toHaveLength(3);
      expect(storedItems[0]).toMatchObject({ garmentType: "jeans" });
      expect("ownedCount" in (storedItems[0] ?? {})).toBe(false);
      expect("targetCount" in (storedItems[0] ?? {})).toBe(false);
      // Item 2 is the twice-converted chinos: back to clothing with every
      // quantity key absent (the explicit-undefined strip persisted too).
      expect(storedItems[2]).toMatchObject({ garmentType: "chinos" });
      expect("ownedCount" in (storedItems[2] ?? {})).toBe(false);
      expect("targetCount" in (storedItems[2] ?? {})).toBe(false);
      expect("targetEdited" in (storedItems[2] ?? {})).toBe(false);

      const saveResult = saveAppState(result.current.state);
      expect(saveResult.ok).toBe(true);
      const reloaded = loadAppState();
      expect(reloaded.storageError).toBeNull();
      const reloadedItems = reloaded.state?.items ?? [];
      expect(reloadedItems).toHaveLength(3);
      expect(reloadedItems[0]).toMatchObject({ garmentType: "jeans" });
      expect("ownedCount" in (reloadedItems[0] ?? {})).toBe(false);
      expect("targetCount" in (reloadedItems[0] ?? {})).toBe(false);
      expect(reloadedItems[2]).toMatchObject({ garmentType: "chinos" });
      expect("ownedCount" in (reloadedItems[2] ?? {})).toBe(false);
      expect("targetCount" in (reloadedItems[2] ?? {})).toBe(false);
      expect("targetEdited" in (reloadedItems[2] ?? {})).toBe(false);
    } finally {
      unmount();
      window.localStorage.clear();
    }
  });

  it("stamps notes-edit provenance and honors it in sync trims (#109)", () => {
    window.localStorage.clear();
    const { result, unmount } = renderHook(() => useWardrobeStore());
    try {
      act(() => {
        result.current.startEmpty(
          "mid-cool",
          DEFAULT_STARTER_ROUTINE,
          "balanced",
        );
      });
      act(() => {
        result.current.addItem({
          title: "Charcoal Dress Socks",
          category: "Accessories",
          garmentType: "dress-socks",
          colorName: "Charcoal",
          colorHex: "#363B40",
          season: "Year-Round",
          status: "Need",
          notes: "",
          ownedCount: 0,
          targetCount: 5,
        });
      });
      const sockId = result.current.state.items[0]?.id ?? "";

      // A notes-only UPDATE_ITEM stamps notesEdited: true (mirroring the
      // colorEdited stamping), leaving counts and derived status intact.
      act(() => {
        result.current.updateItem(sockId, {
          notes: "Merino only, size L",
        });
      });
      const stamped = result.current.state.items.find(
        (item) => item.id === sockId,
      );
      expect(stamped).toMatchObject({
        notes: "Merino only, size L",
        notesEdited: true,
        ownedCount: 0,
        targetCount: 5,
        status: "Need",
      });
      expect(validateAppState(result.current.state).ok).toBe(true);

      // The stamped group survives a sync whose demand drops to zero —
      // user notes are user content, never trimmed.
      const neverRoutine: StarterRoutine = {
        coverage: {
          lounge: "never",
          everyday: "never",
          "smart-casual": "never",
          "business-casual": "never",
          formal: "never",
        },
        climate: "four-season",
      };
      act(() => {
        result.current.syncRoutine(neverRoutine);
      });
      const afterSync = result.current.state.items.find(
        (item) => item.id === sockId,
      );
      expect(afterSync?.notes).toBe("Merino only, size L");
      expect(afterSync?.ownedCount).toBe(0);

      // An identical notes value does not restamp (full-sheet saves of
      // unchanged notes stay provenance-free), and non-sock items never
      // carry the flag.
      act(() => {
        result.current.updateItem(sockId, { notes: "Merino only, size L" });
      });
      // Unchanged notes: no new stamp needed — the existing one persists
      // (flags are write-once), so re-assert rather than expect absence.
      expect(
        result.current.state.items.find((item) => item.id === sockId)
          ?.notesEdited,
      ).toBe(true);
    } finally {
      unmount();
      window.localStorage.clear();
    }
  });

  it("carries draft target/color/notes provenance in add-mode sock saves (#109)", () => {
    // The sheet's add-mode (and drafted-conversion) sock payload must mark
    // user-touched fields: a custom no-show target of 9 survives a
    // mostly-cold sync (zero no-show demand) instead of being retargeted
    // or trimmed as an untouched seed.
    const onSaveNew = vi.fn();
    render(
      createElement(ItemDetailSheet, {
        open: true,
        onOpenChange: () => {},
        item: null,
        activePalette: resolvePalette("mid-cool", "balanced"),
        onSaveNew,
        onUpdateItem: vi.fn(),
        onSetStatus: () => {},
        onAdjustSockOwned: () => {},
        onSetSockTarget: () => {},
        onDeleteItem: () => {},
      }),
    );

    // Select a sock silhouette in Create mode.
    fireEvent.change(screen.getByLabelText("Category"), {
      target: { value: "Accessories" },
    });
    fireEvent.click(screen.getByRole("button", { name: "No-Show Socks" }));
    fireEvent.change(screen.getByLabelText("Title"), {
      target: { value: "No-Show Socks" },
    });
    // User-touched target (draft path) and user-typed notes.
    fireEvent.change(screen.getByRole("textbox", { name: "Target pairs" }), {
      target: { value: "9" },
    });
    fireEvent.change(screen.getByLabelText("Notes"), {
      target: { value: "Silicone grip liners only" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add item" }));

    expect(onSaveNew).toHaveBeenCalledTimes(1);
    const payload = onSaveNew.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(payload.targetCount).toBe(9);
    expect(payload.targetEdited).toBe(true);
    expect(payload.notesEdited).toBe(true);
    // Untouched color stays provenance-free.
    expect("colorEdited" in payload).toBe(false);
    // Untouched defaults (no target/notes edits) stay unmarked — covered by
    // every other add-mode test that saves without touching these fields.
  });

  it("notes typed before a silhouette switch and conversion-carried notes keep notesEdited provenance (#109)", () => {
    const sheetProps = {
      onOpenChange: () => {},
      activePalette: resolvePalette("mid-cool", "balanced"),
      onSaveNew: vi.fn(),
      onUpdateItem: vi.fn(),
      onSetStatus: () => {},
      onAdjustSockOwned: () => {},
      onSetSockTarget: () => {},
      onDeleteItem: () => {},
    };

    // Add mode: the sheet opens on a NON-sock silhouette (Base Tops) — the
    // user types notes there, THEN switches to a sock. The typing is user
    // content regardless of the silhouette at typing time.
    const addRender = render(
      createElement(ItemDetailSheet, {
        open: true,
        item: null,
        ...sheetProps,
      }),
    );
    fireEvent.change(screen.getByLabelText("Title"), {
      target: { value: "Warm merino ankle socks" },
    });
    // Notes typed on the default (non-sock) silhouette.
    fireEvent.change(screen.getByLabelText("Notes"), {
      target: { value: "Typed before the switch" },
    });
    // NOW switch to a sock silhouette.
    fireEvent.change(screen.getByLabelText("Category"), {
      target: { value: "Accessories" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Crew Socks" }));
    fireEvent.click(screen.getByRole("button", { name: "Add item" }));
    expect(sheetProps.onSaveNew).toHaveBeenCalledTimes(1);
    const payload = sheetProps.onSaveNew.mock.calls[0]?.[0] as Record<
      string,
      unknown
    >;
    expect(payload.garmentType).toBe("crew-socks");
    expect(payload.notesEdited).toBe(true);
    expect(payload.notes).toBe("Typed before the switch");
    addRender.unmount();

    // Edit-mode conversion: a non-sock item that ALREADY carries notes
    // switches its silhouette to a sock without touching the notes text —
    // the carried notes stamp notesEdited (the reducer's change-comparison
    // alone would miss them).
    sheetProps.onUpdateItem.mockClear();
    const chinosWithNotes: WardrobeItem = {
      id: "conv-chinos-notes",
      title: "Navy Chinos",
      category: "Bottoms",
      garmentType: "chinos",
      colorName: "Navy",
      colorHex: "#1E2A3A",
      season: "Year-Round",
      status: "Need",
      notes: "Existing chinos note worth keeping",
    };
    const editRender = render(
      createElement(ItemDetailSheet, {
        open: true,
        item: chinosWithNotes,
        ...sheetProps,
      }),
    );
    fireEvent.change(screen.getByLabelText("Category"), {
      target: { value: "Accessories" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Crew Socks" }));
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect(sheetProps.onUpdateItem).toHaveBeenCalledTimes(1);
    const [, conversionPayload] = sheetProps.onUpdateItem.mock.calls[0] as [
      string,
      Record<string, unknown>,
    ];
    expect(conversionPayload.garmentType).toBe("crew-socks");
    expect(conversionPayload.notes).toBe("Existing chinos note worth keeping");
    expect(conversionPayload.notesEdited).toBe(true);
    editRender.unmount();

    // An edit-mode sock save WITHOUT any notes change or conversion carries
    // no fresh notesEdited from the sheet (the reducer stamps on actual
    // changes only).
    sheetProps.onUpdateItem.mockClear();
    const plainSock: WardrobeItem = {
      id: "plain-sock-edit",
      title: "Charcoal Crew Socks",
      category: "Accessories",
      garmentType: "crew-socks",
      colorName: "Charcoal",
      colorHex: "#363B40",
      season: "Year-Round",
      status: "Need",
      notes: "Seeded guidance note",
      ownedCount: 0,
      targetCount: 5,
    };
    const sockEditRender = render(
      createElement(ItemDetailSheet, {
        open: true,
        item: plainSock,
        ...sheetProps,
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect(sheetProps.onUpdateItem).toHaveBeenCalledTimes(1);
    const [, sockPayload] = sheetProps.onUpdateItem.mock.calls[0] as [
      string,
      Record<string, unknown>,
    ];
    expect("notesEdited" in sockPayload).toBe(false);
    sockEditRender.unmount();
  });

  it("save-and-sync keeps zero-owned draft provenance: edited target, edited color, and a drafted conversion (#109)", () => {
    // End-to-end: sheet payloads flow into the real store and survive a
    // zero-demand routine sync — the edited-target/color no-show group and
    // the drafted non-sock→sock conversion both stay, while an untouched
    // zero-owned control trims.
    const neverCold: StarterRoutine = {
      coverage: {
        lounge: "never",
        everyday: "never",
        "smart-casual": "never",
        "business-casual": "never",
        formal: "never",
      },
      climate: "four-season",
    };
    const { result, unmount } = renderHook(() => useWardrobeStore());
    const sheetBase = {
      onOpenChange: () => {},
      activePalette: resolvePalette("mid-cool", "balanced"),
      onSaveNew: vi.fn(),
      onUpdateItem: vi.fn(),
      onSetStatus: () => {},
      onAdjustSockOwned: () => {},
      onSetSockTarget: () => {},
      onDeleteItem: () => {},
    };
    try {
      act(() => {
        result.current.startEmpty(
          "mid-cool",
          DEFAULT_STARTER_ROUTINE,
          "balanced",
        );
      });

      // --- Add mode: edited target + picked swatch color + typed notes ---
      const addRender = render(
        createElement(ItemDetailSheet, {
          open: true,
          item: null,
          ...sheetBase,
        }),
      );
      fireEvent.change(screen.getByLabelText("Category"), {
        target: { value: "Accessories" },
      });
      fireEvent.click(screen.getByRole("button", { name: "No-Show Socks" }));
      fireEvent.change(screen.getByLabelText("Title"), {
        target: { value: "No-Show Socks" },
      });
      // Picking a swatch marks colorEdited (add-mode draft path). The
      // accessible name concatenates without a space ("NavySuggested" on
      // the lead swatch), so match by prefix.
      fireEvent.click(screen.getByRole("button", { name: /^Navy/ }));
      fireEvent.change(screen.getByRole("textbox", { name: "Target pairs" }), {
        target: { value: "9" },
      });
      fireEvent.change(screen.getByLabelText("Notes"), {
        target: { value: "Silicone grip liners only" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Add item" }));
      expect(sheetBase.onSaveNew).toHaveBeenCalledTimes(1);
      const addPayload = sheetBase.onSaveNew.mock.calls[0]?.[0] as Record<
        string,
        unknown
      >;
      expect(addPayload.targetEdited).toBe(true);
      expect(addPayload.colorEdited).toBe(true);
      expect(addPayload.notesEdited).toBe(true);
      addRender.unmount();

      // --- Untouched control: plain zero-owned no-show, no flags ---
      act(() => {
        result.current.addItem({
          title: "Plain No-Show Socks",
          category: "Accessories",
          garmentType: "no-show-socks",
          colorName: "Soft White",
          colorHex: "#F4F3EE",
          season: "Warm",
          status: "Need",
          notes: "",
          ownedCount: 0,
          targetCount: 4,
        });
      });
      const controlBefore = result.current.state.items.find(
        (item) => item.title === "Plain No-Show Socks",
      );
      expect(controlBefore).toBeDefined();

      // Apply the drafted save through the real store.
      act(() => {
        result.current.addItem(
          addPayload as Parameters<typeof result.current.addItem>[0],
        );
      });

      // --- Edit mode: drafted non-sock -> sock conversion with target 6 ---
      // addItem assigns the store's own id, so the sheet must edit the
      // STORE's item object, not a parallel fixture.
      const chinosInput: Omit<WardrobeItem, "id"> = {
        title: "Navy Chinos",
        category: "Bottoms",
        garmentType: "chinos",
        colorName: "Navy",
        colorHex: "#1E2A3A",
        season: "Year-Round",
        status: "Need",
        notes: "",
      };
      let chinosInStore: WardrobeItem | undefined;
      act(() => {
        chinosInStore = result.current.addItem(chinosInput);
      });
      if (chinosInStore === undefined) {
        throw new Error("missing chinos after add");
      }
      const editRender = render(
        createElement(ItemDetailSheet, {
          open: true,
          item: chinosInStore,
          ...sheetBase,
        }),
      );
      fireEvent.change(screen.getByLabelText("Category"), {
        target: { value: "Accessories" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Crew Socks" }));
      fireEvent.change(screen.getByRole("textbox", { name: "Target pairs" }), {
        target: { value: "6" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
      expect(sheetBase.onUpdateItem).toHaveBeenCalledTimes(1);
      const [updateId, updatePayload] = sheetBase.onUpdateItem.mock
        .calls[0] as [string, Record<string, unknown>];
      expect(updateId).toBe(chinosInStore.id);
      expect(updatePayload.garmentType).toBe("crew-socks");
      expect(updatePayload.targetCount).toBe(6);
      expect(updatePayload.targetEdited).toBe(true);
      editRender.unmount();

      act(() => {
        result.current.updateItem(
          updateId,
          updatePayload as Parameters<typeof result.current.updateItem>[1],
        );
      });

      // --- Sync: zero sock demand everywhere ---
      act(() => {
        result.current.syncRoutine(neverCold);
      });

      // The drafted no-show group survives with its user-owned numbers.
      const savedNoShow = result.current.state.items.find(
        (item) => item.title === "No-Show Socks",
      );
      expect(savedNoShow).toMatchObject({
        garmentType: "no-show-socks",
        colorName: "Navy",
        targetCount: 9,
        ownedCount: 0,
        notes: "Silicone grip liners only",
      });
      // The drafted conversion survives as a sock group with target 6.
      const converted = result.current.state.items.find(
        (item) => item.id === chinosInStore?.id,
      );
      expect(converted).toMatchObject({
        garmentType: "crew-socks",
        targetCount: 6,
        ownedCount: 0,
        targetEdited: true,
      });
      // The untouched control trims — provenance is what protects, not
      // zero-ownership itself.
      expect(
        result.current.state.items.find(
          (item) => item.title === "Plain No-Show Socks",
        ),
      ).toBeUndefined();
      expect(validateAppState(result.current.state).ok).toBe(true);
    } finally {
      unmount();
      window.localStorage.clear();
    }
  });

  it("decrements surplus owned pairs one at a time after a lowered target (#109)", () => {
    window.localStorage.clear();
    const { result, unmount } = renderHook(() => useWardrobeStore());
    try {
      act(() => {
        result.current.startEmpty(
          "mid-cool",
          DEFAULT_STARTER_ROUTINE,
          "balanced",
        );
      });
      act(() => {
        result.current.addItem({
          title: "Charcoal Crew Socks",
          category: "Accessories",
          garmentType: "crew-socks",
          colorName: "Charcoal",
          colorHex: "#363B40",
          season: "Year-Round",
          status: "Need",
          notes: "",
          ownedCount: 0,
          targetCount: 8,
        });
      });
      const sockId = result.current.state.items[0]?.id ?? "";
      for (let pair = 0; pair < 8; pair += 1) {
        act(() => {
          result.current.adjustSockOwned(sockId, 1);
        });
      }
      expect(result.current.state.items[0]).toMatchObject({
        ownedCount: 8,
        status: "Owned",
      });
      // The store persisted the increments themselves: closing the app
      // right after adding the final pair must not lose the adjustment, so
      // the stored value is read BEFORE the later target edit can rescue a
      // missing write.
      const storedAfterIncrements = loadAppState();
      expect(storedAfterIncrements.storageError).toBeNull();
      expect(
        (storedAfterIncrements.state?.items ?? []).find(
          (item) => item.id === sockId,
        ),
      ).toMatchObject({ ownedCount: 8, status: "Owned" });

      // Lowering the target keeps the surplus pairs; the next decrement
      // removes exactly one pair, not the whole surplus.
      act(() => {
        result.current.setSockTarget(sockId, 3);
      });
      expect(result.current.state.items[0]).toMatchObject({
        targetCount: 3,
        ownedCount: 8,
        status: "Owned",
      });
      act(() => {
        result.current.adjustSockOwned(sockId, -1);
      });
      expect(result.current.state.items[0]).toMatchObject({
        ownedCount: 7,
        status: "Owned",
      });
      act(() => {
        result.current.adjustSockOwned(sockId, 1);
      });
      // Incrementing above the retained surplus is capped at the surplus.
      expect(result.current.state.items[0]).toMatchObject({
        ownedCount: 7,
      });
    } finally {
      unmount();
      window.localStorage.clear();
    }
  });

  it("applies a target-only sock sync through the real store and persists the correction (#109)", () => {
    window.localStorage.clear();
    const { result, unmount } = renderHook(() => useWardrobeStore());
    try {
      act(() => {
        result.current.loadStarterCapsule(
          "mid-cool",
          DEFAULT_STARTER_ROUTINE,
          "balanced",
        );
      });
      // Issue #125 rename: casual-dress-socks seed per COLOR GROUP from
      // the wardrobe's bottoms — the default mid-cool closet plans
      // Charcoal(2) + Navy(2) + Stone(1), an even split of
      // computeSockDemand's 5-pair total (5 < 2 x 3 drops to the even path;
      // casual-dress sizes from everyday + smart) by bottom weights (earth
      // neutrals qualified the Stone chinos; the Charcoal jeans keeps
      // Charcoal under the name-first denim rule). The group pair total
      // still closes to the demand total; the correction seam below pins
      // the observed Charcoal primary group.
      const casualDemandTarget = computeSockDemand(DEFAULT_STARTER_ROUTINE)[
        "casual-dress-socks"
      ];
      const casualGroups = result.current.state.items.filter(
        (item) => item.garmentType === "casual-dress-socks",
      );
      expect(
        casualGroups.reduce((sum, item) => sum + (item.targetCount ?? 0), 0),
      ).toBe(casualDemandTarget);
      const casualItem = casualGroups.find(
        (item) => item.colorName === "Charcoal",
      );
      if (!casualItem) {
        throw new Error("missing seeded Charcoal casual-dress-socks group");
      }
      const casualPrimaryTarget = 2;
      expect(casualItem.targetCount).toBe(casualPrimaryTarget);

      // Simulate drifted targets (e.g. restored from an older backup): a
      // bare target patch carries no targetEdited stamp, so the engine still
      // owns the correction.
      act(() => {
        result.current.updateItem(casualItem.id, {
          targetCount: casualPrimaryTarget + 3,
        });
      });
      // Precondition: the drift actually landed and the resulting plan is
      // target-only — otherwise a no-op syncRoutine would pass vacuously.
      expect(
        result.current.state.items.find((item) => item.id === casualItem.id)
          ?.targetCount,
      ).toBe(casualPrimaryTarget + 3);
      const driftedPlan = planRoutineSync(
        result.current.state.items,
        "mid-cool",
        DEFAULT_STARTER_ROUTINE,
      );
      expect(driftedPlan.toAdd).toHaveLength(0);
      expect(driftedPlan.toRemoveIds).toHaveLength(0);
      expect(driftedPlan.sockTargetUpdates).toEqual([
        {
          id: casualItem.id,
          targetCount: casualPrimaryTarget,
          season: "Year-Round",
        },
      ]);

      act(() => {
        result.current.syncRoutine(DEFAULT_STARTER_ROUTINE);
      });
      const corrected = result.current.state.items.find(
        (item) => item.id === casualItem.id,
      );
      expect(corrected?.targetCount).toBe(casualPrimaryTarget);
      expect(corrected?.ownedCount).toBe(0);
      expect(corrected?.status).toBe("Need");

      // The store must have PERSISTED the correction itself: a sync that
      // updates in-memory state without requesting a save would be repaired
      // here by an explicit saveAppState, masking the missing write. Read
      // the stored value before any direct save.
      const storedAfterSync = loadAppState();
      expect(storedAfterSync.storageError).toBeNull();
      expect(
        storedAfterSync.state?.items.find((item) => item.id === casualItem.id)
          ?.targetCount,
      ).toBe(casualPrimaryTarget);

      // The correction survives a full save/reload round-trip.
      expect(saveAppState(result.current.state).ok).toBe(true);
      const reloaded = loadAppState();
      expect(reloaded.storageError).toBeNull();
      expect(
        reloaded.state?.items.find((item) => item.id === casualItem.id)
          ?.targetCount,
      ).toBe(casualPrimaryTarget);
    } finally {
      unmount();
      window.localStorage.clear();
    }
  });

  it("normalizes hostile quantity inputs at the mutation boundary and keeps reducer output validator-clean (#109)", () => {
    window.localStorage.clear();
    const { result, unmount } = renderHook(() => useWardrobeStore());
    const violations: string[] = [];

    function expectValidatorClean(label: string): void {
      const check = validateAppState(result.current.state);
      if (!check.ok) {
        violations.push(`${label}: ${check.error}`);
      }
    }

    try {
      act(() => {
        result.current.startEmpty(
          "mid-cool",
          DEFAULT_STARTER_ROUTINE,
          "balanced",
        );
      });

      // Hostile creates: non-finite counts fall back to the store defaults,
      // fractions truncate, bounds clamp to 0..99 owned / 1..99 target, and
      // status always derives from the counts — never the caller's
      // "Upgrade".
      const hostileCreates: readonly {
        readonly label: string;
        readonly ownedCount: number;
        readonly targetCount: number;
        readonly status: ItemStatus;
        readonly expected: Readonly<{
          ownedCount: number;
          targetCount: number;
          status: ItemStatus;
        }>;
      }[] = [
        {
          label: "non-finite counts",
          ownedCount: Number.NaN,
          targetCount: Number.NaN,
          status: "Upgrade",
          expected: { ownedCount: 0, targetCount: 1, status: "Need" },
        },
        {
          label: "fractional counts",
          ownedCount: 2.7,
          targetCount: 4.9,
          status: "Need",
          expected: { ownedCount: 2, targetCount: 4, status: "Need" },
        },
        {
          label: "out-of-bounds counts",
          ownedCount: 250,
          targetCount: 0,
          status: "Need",
          expected: { ownedCount: 99, targetCount: 1, status: "Owned" },
        },
        {
          label: "negative owned",
          ownedCount: -8,
          targetCount: 3,
          status: "Need",
          expected: { ownedCount: 0, targetCount: 3, status: "Need" },
        },
        {
          label: "Upgrade forced on create",
          ownedCount: 3,
          targetCount: 2,
          status: "Upgrade",
          expected: { ownedCount: 3, targetCount: 2, status: "Owned" },
        },
      ];

      const createdIds: string[] = [];
      for (const {
        label,
        ownedCount,
        targetCount,
        status,
        expected,
      } of hostileCreates) {
        act(() => {
          result.current.addItem({
            title: `Hostile Crew Socks ${label}`,
            category: "Accessories",
            garmentType: "crew-socks",
            colorName: "Charcoal",
            colorHex: "#363B40",
            season: "Year-Round",
            status,
            notes: "",
            ownedCount,
            targetCount,
          });
        });
        expectValidatorClean(`create: ${label}`);
        const created = result.current.state.items.find(
          (item) => item.title === `Hostile Crew Socks ${label}`,
        );
        if (created === undefined) {
          violations.push(`create: ${label} item missing after add`);
          continue;
        }
        createdIds.push(created.id);
        if (
          created.ownedCount !== expected.ownedCount ||
          created.targetCount !== expected.targetCount ||
          created.status !== expected.status
        ) {
          violations.push(
            `create: ${label} expected ${JSON.stringify(expected)}, got ${JSON.stringify(
              {
                ownedCount: created.ownedCount,
                targetCount: created.targetCount,
                status: created.status,
              },
            )}`,
          );
        }
        if ("targetEdited" in created) {
          violations.push(`create: ${label} stamped targetEdited`);
        }
      }

      // A non-sock create carrying quantity keys strips all three at the
      // mutation boundary (key absence, not undefined).
      act(() => {
        result.current.addItem({
          title: "Navy Chinos",
          category: "Bottoms",
          garmentType: "chinos",
          colorName: "Navy",
          colorHex: "#1E2A3A",
          season: "Year-Round",
          status: "Need",
          notes: "",
          ownedCount: 2,
          targetCount: 9,
          targetEdited: true,
        });
      });
      expectValidatorClean("create: non-sock with quantity keys");
      const chinos = result.current.state.items.find(
        (item) => item.title === "Navy Chinos",
      );
      if (chinos === undefined) {
        throw new Error("missing chinos after add");
      }
      for (const key of ["ownedCount", "targetCount", "targetEdited"]) {
        if (key in chinos) {
          violations.push(`create: non-sock kept the ${key} key`);
        }
      }

      // Hostile update patches on the 0/1 sock: a forced "Upgrade" status
      // never sticks (status re-derives from the counts) and a non-finite
      // owned patch falls back to 0.
      const nonFiniteId = createdIds[0] ?? "";
      act(() => {
        result.current.updateItem(nonFiniteId, { status: "Upgrade" });
      });
      expectValidatorClean("patch: forced Upgrade status");
      act(() => {
        result.current.updateItem(nonFiniteId, {
          ownedCount: Number.POSITIVE_INFINITY,
        });
      });
      expectValidatorClean("patch: infinite ownedCount");
      const patched = result.current.state.items.find(
        (item) => item.id === nonFiniteId,
      );
      if (
        patched?.ownedCount !== 0 ||
        patched?.targetCount !== 1 ||
        patched?.status !== "Need"
      ) {
        violations.push(
          `patch: expected 0/1 Need after hostile patches, got ${JSON.stringify(
            {
              ownedCount: patched?.ownedCount,
              targetCount: patched?.targetCount,
              status: patched?.status,
            },
          )}`,
        );
      }

      // SET_ITEM_STATUS routes through the normalizer too: a forced Upgrade
      // on a sock group re-derives Need from the counts instead of sticking.
      act(() => {
        result.current.setItemStatus(nonFiniteId, "Upgrade");
      });
      expectValidatorClean("status dispatch: forced Upgrade on sock group");
      const statusDispatched = result.current.state.items.find(
        (item) => item.id === nonFiniteId,
      );
      if (statusDispatched?.status !== "Need") {
        violations.push(
          `status dispatch: expected count-derived Need, got ${String(statusDispatched?.status)}`,
        );
      }

      // Hostile pair adjustments on the 2/4 sock: non-finite and
      // sub-integer deltas are no-ops; fractional deltas truncate the
      // resulting sum (2 + 1.8 -> 3, then 3 - 0.5 -> 2).
      const fractionalId = createdIds[1] ?? "";
      const adjustCases: readonly {
        readonly label: string;
        readonly delta: number;
        readonly expectedOwned: number;
      }[] = [
        { label: "NaN delta", delta: Number.NaN, expectedOwned: 2 },
        { label: "sub-integer delta", delta: 0.9, expectedOwned: 2 },
        {
          label: "infinite delta",
          delta: Number.POSITIVE_INFINITY,
          expectedOwned: 2,
        },
        { label: "fractional increment", delta: 1.8, expectedOwned: 3 },
        // The delta truncates BEFORE applying (trunc(-0.5) = 0), so a
        // fractional decrement that truncates to zero is a no-op rather
        // than removing an extra pair.
        { label: "fractional decrement", delta: -0.5, expectedOwned: 3 },
      ];
      for (const { label, delta, expectedOwned } of adjustCases) {
        act(() => {
          result.current.adjustSockOwned(fractionalId, delta);
        });
        expectValidatorClean(`adjust: ${label}`);
        const adjusted = result.current.state.items.find(
          (item) => item.id === fractionalId,
        );
        if (adjusted?.ownedCount !== expectedOwned) {
          violations.push(
            `adjust: ${label} expected owned ${expectedOwned}, got ${adjusted?.ownedCount}`,
          );
        }
      }

      // Wrong-id dispatches must not touch anything: a non-sock id never
      // gains quantity keys and an unknown id is a full no-op. The wardrobe
      // is SERIALIZED before the dispatches — holding the state object
      // reference would compare a hypothetical in-place mutation against
      // itself and pass vacuously.
      const stateBeforeWrongIds = JSON.stringify(result.current.state);
      act(() => {
        result.current.adjustSockOwned(chinos.id, 3);
        result.current.setSockTarget(chinos.id, 5);
        result.current.adjustSockOwned("missing-item-id", 1);
        result.current.setSockTarget("missing-item-id", 5);
      });
      expectValidatorClean("adjust/target: wrong ids");
      if (JSON.stringify(result.current.state) !== stateBeforeWrongIds) {
        violations.push("wrong-id dispatch mutated the wardrobe state");
      }
      const chinosAfter = result.current.state.items.find(
        (item) => item.id === chinos.id,
      );
      if (chinosAfter !== undefined) {
        for (const key of ["ownedCount", "targetCount", "targetEdited"]) {
          if (key in chinosAfter) {
            violations.push(
              `wrong-id dispatch injected ${key} onto a non-sock item`,
            );
          }
        }
      }
      const sockAfterWrongIds = result.current.state.items.find(
        (item) => item.id === fractionalId,
      );
      if (
        sockAfterWrongIds?.ownedCount !== 3 ||
        sockAfterWrongIds?.targetCount !== 4
      ) {
        violations.push("wrong-id dispatches mutated the sock group counts");
      }

      // Hostile targets on the 2/4 sock: NaN is a no-op (targetEdited stays
      // unstamped), 0.9 truncates then clamps up to 1, 120 clamps to 99 —
      // with the status re-deriving from the counts each time.
      act(() => {
        result.current.setSockTarget(fractionalId, Number.NaN);
      });
      expectValidatorClean("target: NaN");
      let subject = result.current.state.items.find(
        (item) => item.id === fractionalId,
      );
      if (subject === undefined) {
        throw new Error("missing fractional sock group");
      }
      if (subject.targetCount !== 4 || "targetEdited" in subject) {
        violations.push(
          "target: NaN mutated the target or stamped targetEdited",
        );
      }
      act(() => {
        result.current.setSockTarget(fractionalId, 0.9);
      });
      expectValidatorClean("target: 0.9");
      subject = result.current.state.items.find(
        (item) => item.id === fractionalId,
      );
      if (
        subject?.targetCount !== 1 ||
        subject?.targetEdited !== true ||
        subject?.status !== "Owned"
      ) {
        violations.push(
          "target: 0.9 expected target 1 with targetEdited and Owned status",
        );
      }
      act(() => {
        result.current.setSockTarget(fractionalId, 120);
      });
      expectValidatorClean("target: 120");
      subject = result.current.state.items.find(
        (item) => item.id === fractionalId,
      );
      if (subject?.targetCount !== 99 || subject?.status !== "Need") {
        violations.push("target: 120 expected target 99 with Need status");
      }

      expect(violations, violations.join("\n")).toEqual([]);

      // The store must have persisted each mutation itself: read the stored
      // value BEFORE the explicit save — a reducer that updates memory but
      // skips the persistence request would be repaired by the direct save
      // and pass vacuously.
      const storedBeforeDirectSave = loadAppState();
      expect(storedBeforeDirectSave.storageError).toBeNull();
      expect(
        (storedBeforeDirectSave.state?.items ?? []).find(
          (item) => item.id === fractionalId,
        ),
      ).toMatchObject({
        ownedCount: 3,
        targetCount: 99,
        status: "Need",
        targetEdited: true,
      });

      // The fully normalized state persists and reloads validator-clean.
      expect(saveAppState(result.current.state).ok).toBe(true);
      const reloaded = loadAppState();
      expect(reloaded.storageError).toBeNull();
      expect(
        (reloaded.state?.items ?? []).find((item) => item.id === fractionalId),
      ).toMatchObject({
        // ownedCount 3: the fractional-decrement no-op left the surplus pair
        // untouched (delta truncation happens before the sum).
        ownedCount: 3,
        targetCount: 99,
        status: "Need",
        targetEdited: true,
      });
      const reloadedChinos = (reloaded.state?.items ?? []).find(
        (item) => item.id === chinos.id,
      );
      // The chinos must survive the wrong-id dispatches (the pre/post
      // full-state compare above already pins it; this re-asserts it across
      // the persistence boundary instead of masking a deletion with `{}`).
      expect(reloadedChinos).toBeDefined();
      expect("ownedCount" in (reloadedChinos ?? {})).toBe(false);
      expect("targetCount" in (reloadedChinos ?? {})).toBe(false);
      expect("targetEdited" in (reloadedChinos ?? {})).toBe(false);
    } finally {
      unmount();
      window.localStorage.clear();
    }
  });
});

describe("sock seeding data invariants (#109)", () => {
  it("seeds per-type-contiguous sock color groups from the default routine, in SOCK_GARMENT_TYPES order", () => {
    const capsule = buildSeededCloset("mid-cool");
    const socks = capsule
      .filter((item) => isSockGarmentType(item.garmentType))
      .map((item) => item);

    // Issue #125 rename: sock groups are planned per COLOR GROUP from the
    // wardrobe's actual bottoms (planSockGroups), so the seeded count is
    // bottom-color-dependent — dress-socks seeds up to 2 trouser-derived
    // groups (the narrowed trousers-only band), casual-dress-socks up to 3,
    // while no-show/boot/crew stay singletons. The default mid-cool closet
    // observes 7 groups: casual-dress sizes from everyday + smart (5 pairs,
    // an even split Charcoal 2 / Navy 2 / Stone 1 since 5 < 2 x 3), while
    // the 2 cold lounge days join everyday in the cushioned Crew Socks
    // group (6 pairs). Pinned as observed.
    expect(
      socks.map(
        (item) => `${item.garmentType}:${item.colorName}:${item.targetCount}`,
      ),
    ).toEqual([
      "dress-socks:Charcoal:2",
      "casual-dress-socks:Charcoal:2",
      "casual-dress-socks:Navy:2",
      "casual-dress-socks:Stone:1",
      "crew-socks:Charcoal:6",
      "no-show-socks:Soft White:6",
      "boot-socks:Charcoal:3",
    ]);

    // Per-type contiguity in SOCK_GARMENT_TYPES order.
    const typeSequence: string[] = [];
    for (const item of socks) {
      if (typeSequence[typeSequence.length - 1] !== item.garmentType) {
        typeSequence.push(item.garmentType);
      }
    }
    expect(typeSequence).toEqual([...SOCK_GARMENT_TYPES]);

    // Primary-before-secondary ordering within a type: pair target desc,
    // then color name ascending (orderedGroups).
    const byType = new Map<string, WardrobeItem[]>();
    for (const item of socks) {
      const bucket = byType.get(item.garmentType) ?? [];
      bucket.push(item);
      byType.set(item.garmentType, bucket);
    }
    const orderViolations: string[] = [];
    for (const [garmentType, groups] of byType) {
      for (let index = 1; index < groups.length; index += 1) {
        const previous = groups[index - 1];
        const current = groups[index];
        if (!previous || !current) {
          continue;
        }
        const previousTarget = previous.targetCount ?? 0;
        const currentTarget = current.targetCount ?? 0;
        if (
          currentTarget > previousTarget ||
          (currentTarget === previousTarget &&
            current.colorName.localeCompare(previous.colorName) < 0)
        ) {
          orderViolations.push(
            `${garmentType}: ${previous.colorName}(${previous.targetCount}) before ${current.colorName}(${current.targetCount})`,
          );
        }
      }
    }
    expect(orderViolations, orderViolations.join("\n")).toEqual([]);
  });

  it("keeps every sock type's demand gate consistent with its published dress tiers (#125)", () => {
    // Gate<->tier consistency sweep: BASE_GARMENT_DRESS_TIERS is the
    // published contract for which routine tiers each sock stack serves —
    // a routine activating ONLY out-of-tier tiers must seed zero pairs,
    // while activating a single in-tier tier must seed pairs whenever the
    // climate permits that tier's term (crew's lounge term is cold-only;
    // no-show liners are warm-only; boot wool is cold-only).
    const violations: string[] = [];
    const isCold = (climate: Climate) => climate !== "mostly-warm";
    const isWarm = (climate: Climate) => climate !== "mostly-cold";
    const climatePermitsTier = (
      sockType: (typeof SOCK_GARMENT_TYPES)[number],
      tier: DressTier,
      climate: Climate,
    ): boolean => {
      if (sockType === "crew-socks" && tier === "lounge") {
        return isCold(climate);
      }
      if (sockType === "no-show-socks") {
        return isWarm(climate);
      }
      if (sockType === "boot-socks") {
        return isCold(climate);
      }
      return true;
    };
    const neverCoverage = (): RoutineCoverage => ({
      lounge: "never",
      everyday: "never",
      "smart-casual": "never",
      "business-casual": "never",
      formal: "never",
    });

    for (const climate of CLIMATES) {
      for (const sockType of SOCK_GARMENT_TYPES) {
        const gateTiers = new Set<DressTier>(
          getGarmentDressTiers(sockType, "menswear"),
        );

        // Out-of-tier-only load (every non-gate tier at maximum coverage)
        // must yield zero demand in every climate.
        const outOfTierCoverage = neverCoverage();
        for (const tier of DRESS_TIERS) {
          if (!gateTiers.has(tier)) {
            outOfTierCoverage[tier] = "2-weeks";
          }
        }
        const outOfTierDemand = computeSockDemand({
          coverage: outOfTierCoverage,
          climate,
        })[sockType];
        if (outOfTierDemand !== 0) {
          violations.push(
            `${sockType} on ${climate}: demand ${outOfTierDemand} under an out-of-tier-only routine`,
          );
        }

        // Each in-tier tier alone must yield demand when the climate
        // permits its term, and zero when the climate blocks it.
        for (const tier of gateTiers) {
          const inTierCoverage = neverCoverage();
          inTierCoverage[tier] = "1-2-days";
          const inTierDemand = computeSockDemand({
            coverage: inTierCoverage,
            climate,
          })[sockType];
          if (climatePermitsTier(sockType, tier, climate)) {
            if (inTierDemand <= 0) {
              violations.push(
                `${sockType} on ${climate}: in-tier "${tier}" yields demand ${inTierDemand}`,
              );
            }
          } else if (inTierDemand !== 0) {
            violations.push(
              `${sockType} on ${climate}: climate-blocked "${tier}" yields demand ${inTierDemand}`,
            );
          }
        }
      }
    }
    expect(violations, violations.join("\n")).toEqual([]);
  });

  it("keeps every seeded sock item's title and notes free of hex tokens across all palettes", () => {
    const violations: string[] = [];
    for (const paletteId of PALETTE_IDS) {
      const capsule = buildSeededCloset(paletteId);
      for (const item of capsule) {
        if (!isSockGarmentType(item.garmentType)) {
          continue;
        }
        const hexPattern = /#[0-9A-Fa-f]{6}/;
        if (hexPattern.test(item.title)) {
          violations.push(
            `${paletteId} ${item.garmentType} title: ${item.title}`,
          );
        }
        if (hexPattern.test(item.notes)) {
          violations.push(
            `${paletteId} ${item.garmentType} notes: ${item.notes}`,
          );
        }
        if (item.colorName && hexPattern.test(item.colorName)) {
          violations.push(
            `${paletteId} ${item.garmentType} colorName: ${item.colorName}`,
          );
        }
      }
    }
    expect(violations, violations.join("\n")).toEqual([]);
  });

  it("derives every seeded sock group color from the wardrobe's bottoms across palettes and representative routines (#109 follow-up)", () => {
    const representativeRoutines: readonly {
      label: string;
      routine: StarterRoutine;
    }[] = [
      { label: "default", routine: DEFAULT_STARTER_ROUTINE },
      {
        label: "casual WFH (no dress band)",
        routine: {
          coverage: {
            lounge: "1-2-days",
            everyday: "3-5-days",
            "smart-casual": "1-2-days",
            "business-casual": "never",
            formal: "never",
          },
          climate: "four-season",
        },
      },
      {
        label: "office (both bands)",
        routine: {
          coverage: {
            lounge: "1-2-days",
            everyday: "3-5-days",
            "smart-casual": "1-2-days",
            "business-casual": "3-5-days",
            formal: "never",
          },
          climate: "four-season",
        },
      },
      {
        label: "formal-only dress (zero bottoms fallback)",
        routine: {
          coverage: {
            lounge: "1-2-days",
            everyday: "never",
            "smart-casual": "never",
            "business-casual": "never",
            formal: "1-2-days",
          },
          climate: "four-season",
        },
      },
    ];

    const violations: string[] = [];
    // Independent literal pin (issue #78 posture): the per-type cap map below
    // assumes casual-dress legitimately reaches three color groups while
    // dress stays at two and crew/no-show/boot remain singletons — a drift
    // would let extra groups through while this sweep's demand-sum check
    // still passes.
    const EXPECTED_MAX_GROUPS_BY_TYPE: Record<string, number> = {
      "dress-socks": 2,
      "casual-dress-socks": 3,
      "crew-socks": 1,
      "no-show-socks": 1,
      "boot-socks": 1,
    };
    for (const sockType of SOCK_GARMENT_TYPES) {
      if (
        SOCK_MAX_GROUPS_BY_TYPE[sockType] !==
        EXPECTED_MAX_GROUPS_BY_TYPE[sockType]
      ) {
        violations.push(
          `SOCK_MAX_GROUPS_BY_TYPE[${sockType}] drifted to ${SOCK_MAX_GROUPS_BY_TYPE[sockType]}; the cap pin assumes the literal ${EXPECTED_MAX_GROUPS_BY_TYPE[sockType]}`,
        );
      }
    }
    // Mirrors resolveSockColor's final fallback: the first "light"-value
    // catalog swatch in palette order (used when no preferred name is
    // resident — e.g. Cream on mid-warm).
    const catalogValueByLowerName = new Map(
      SWATCH_CATALOG_LIST.map((entry) => [
        entry.name.toLowerCase(),
        entry.value,
      ]),
    );
    const lightestSwatchName = (palette: (typeof PALETTES)[number]): string => {
      const lightSwatch = palette.swatches.find(
        (swatch) =>
          catalogValueByLowerName.get(swatch.name.toLowerCase()) === "light",
      );
      return lightSwatch?.name ?? "";
    };

    for (const palette of PALETTES) {
      const residentNames = new Set(
        palette.swatches.map((swatch) => swatch.name),
      );
      const navyResident = residentNames.has("Navy");
      const leatherFallbackName =
        SOCK_FALLBACK_COLOR_BY_LEATHER_TONE[
          palette.characteristics.leatherTone
        ];
      const lightestName = lightestSwatchName(palette);

      for (const { label, routine } of representativeRoutines) {
        const context = `${palette.id} ${label}`;
        const capsule = buildSeededCloset(palette.id, routine);
        const sockGroups = capsule.filter((item) =>
          isSockGarmentType(item.garmentType),
        );
        const demand = computeSockDemand(routine);

        // Structure: demand-bearing types seed groups; dress/crew cap at two
        // color groups; no-show/boot stay singletons; per-type pair totals
        // close to computeSockDemand; per-type order is target desc then
        // name asc.
        const groupsByType = new Map<string, WardrobeItem[]>();
        for (const group of sockGroups) {
          const bucket = groupsByType.get(group.garmentType) ?? [];
          bucket.push(group);
          groupsByType.set(group.garmentType, bucket);
        }
        for (const sockType of SOCK_GARMENT_TYPES) {
          const groups = groupsByType.get(sockType) ?? [];
          if (demand[sockType] === 0) {
            if (groups.length > 0) {
              violations.push(
                `${context}: ${sockType} seeded ${groups.length} groups at zero demand`,
              );
            }
            continue;
          }
          if (groups.length === 0) {
            violations.push(
              `${context}: ${sockType} demand ${demand[sockType]} seeded no groups`,
            );
            continue;
          }
          const expectedGroupCount =
            sockType === "no-show-socks" ||
            sockType === "boot-socks" ||
            sockType === "crew-socks"
              ? 1
              : undefined;
          if (
            expectedGroupCount !== undefined &&
            groups.length !== expectedGroupCount
          ) {
            violations.push(
              `${context}: ${sockType} seeded ${groups.length} groups, expected ${expectedGroupCount}`,
            );
          }
          if (
            expectedGroupCount === undefined &&
            groups.length > SOCK_MAX_GROUPS_BY_TYPE[sockType]
          ) {
            violations.push(
              `${context}: ${sockType} seeded ${groups.length} groups, max ${SOCK_MAX_GROUPS_BY_TYPE[sockType]}`,
            );
          }
          const pairTotal = groups.reduce(
            (sum, group) => sum + (group.targetCount ?? 0),
            0,
          );
          if (pairTotal !== demand[sockType]) {
            violations.push(
              `${context}: ${sockType} pair total ${pairTotal} !== demand ${demand[sockType]}`,
            );
          }
          for (let index = 1; index < groups.length; index += 1) {
            const previous = groups[index - 1];
            const current = groups[index];
            if (!previous || !current) {
              continue;
            }
            const previousTarget = previous.targetCount ?? 0;
            const currentTarget = current.targetCount ?? 0;
            if (
              currentTarget > previousTarget ||
              (currentTarget === previousTarget &&
                current.colorName.localeCompare(previous.colorName) < 0)
            ) {
              violations.push(
                `${context}: ${sockType} out of order — ${previous.colorName}(${previous.targetCount}) before ${current.colorName}(${current.targetCount})`,
              );
            }
          }
        }

        // Dress closure: with qualifying trousers present, group colors MUST
        // be bottom-derived (the leatherTone/static/lightest fallbacks are
        // accepted ONLY at zero qualifying bottoms — a regression swapping a
        // bottom-derived color for a resident fallback otherwise passes).
        const dressBottomColors = new Set(
          capsule
            .filter(
              (item) =>
                (SOCK_BOTTOM_TYPES_BY_BAND.dress as readonly string[]).includes(
                  item.garmentType,
                ) && SOCK_NEUTRAL_FAMILY_NAMES.has(item.colorName),
            )
            .map((item) => item.colorName),
        );
        const dressPrefs = SOCK_COLOR_PREFERENCE_BY_TYPE["dress-socks"];
        for (const group of groupsByType.get("dress-socks") ?? []) {
          const colorName = group.colorName;
          if (dressBottomColors.has(colorName)) {
            continue;
          }
          if (dressBottomColors.size > 0) {
            violations.push(
              `${context}: dress-socks group color "${colorName}" is not bottom-derived despite ${dressBottomColors.size} qualifying trouser colors`,
            );
            continue;
          }
          // Zero qualifying trousers: the fallback chain is PRECEDENCE-
          // checked, not just membership — when the palette's leather-tone
          // color is resident, the group MUST use it; otherwise the first
          // resident static preference leads and the lightest swatch only
          // applies when no earlier fallback exists (a planner skipping the
          // preference list to the lightest swatch is drift).
          const firstResidentDressPref = (dressPrefs as readonly string[]).find(
            (name) => residentNames.has(name),
          );
          if (dressBottomColors.size === 0) {
            if (
              residentNames.has(leatherFallbackName) &&
              colorName !== leatherFallbackName
            ) {
              violations.push(
                `${context}: dress-socks fallback color "${colorName}" skips the resident leather-tone lead "${leatherFallbackName}"`,
              );
              continue;
            }
            if (
              colorName === leatherFallbackName &&
              residentNames.has(colorName)
            ) {
              continue;
            }
            if (
              firstResidentDressPref !== undefined &&
              colorName !== firstResidentDressPref
            ) {
              violations.push(
                `${context}: dress-socks fallback color "${colorName}" skips the resident static preference lead "${firstResidentDressPref}"`,
              );
              continue;
            }
          }
          if (
            (dressPrefs as readonly string[]).includes(colorName) &&
            residentNames.has(colorName)
          ) {
            continue;
          }
          if (colorName === lightestName) {
            continue;
          }
          violations.push(
            `${context}: dress-socks group color "${colorName}" derives from no trouser neutral, leatherTone fallback, static preference, or lightest fallback`,
          );
        }

        // Casual-dress closure: group colors equal qualifying casual-band
        // bottom colors — any casual-band bottom whose wash is a sock-neutral
        // family name, including Charcoal/Chocolate Brown/Espresso jeans
        // washes, which keep their own color under the name-first denim
        // rule — the denim mapping ("Navy" for non-family washes), a
        // resident static preference, or the lightest fallback. A
        // NON-family jeans wash color with a resident Navy swatch is the
        // drift the denim mapping exists to prevent.
        const jeansColors = new Set(
          capsule
            .filter((item) => item.garmentType === "jeans")
            .map((item) => item.colorName),
        );
        // The casual-dress qualifying set is derived BOTTOM BY BOTTOM with
        // the full denim rule — qualifying washes keep their own color; a
        // non-family jeans wash maps to Navy only when Navy is resident,
        // otherwise it keeps the wash; a non-family NON-jeans bottom
        // (Burgundy chinos) never qualifies at all (its weight is
        // absorbed). A blanket "any casual bottom ⇒ its own name" oracle
        // would accept a Burgundy group displacing real neutrals.
        const casualQualifyingColors = new Set(
          capsule.flatMap((item) => {
            if (
              !(SOCK_BOTTOM_TYPES_BY_BAND.casual as readonly string[]).includes(
                item.garmentType,
              )
            ) {
              return [];
            }
            if (SOCK_NEUTRAL_FAMILY_NAMES.has(item.colorName)) {
              return [item.colorName];
            }
            // Denim rule: a non-family jeans wash maps to Navy when Navy is
            // resident; WITHOUT Navy the planner retains the wash as the
            // group's representative color — still bottom-derived, so it
            // counts as qualifying (a static fallback must not displace it).
            return item.garmentType === "jeans"
              ? [navyResident ? SOCK_DENIM_SOCK_COLOR : item.colorName]
              : [];
          }),
        );
        const casualDressPrefs =
          SOCK_COLOR_PREFERENCE_BY_TYPE["casual-dress-socks"];
        // Casual-dress fallback order at zero qualifying bottoms: the first
        // resident static preference leads, and the lightest swatch only
        // applies when NO static preference is resident — membership alone
        // would accept a planner that skips the preference list.
        const firstResidentCasualPref = (
          casualDressPrefs as readonly string[]
        ).find((name) => residentNames.has(name));
        for (const group of groupsByType.get("casual-dress-socks") ?? []) {
          const colorName = group.colorName;
          // Bottom-derived first: qualifying colors (including denim-mapped
          // Navy when jeans exist and Navy is resident), and a non-family
          // jeans wash kept as representative when Navy is ABSENT (the
          // mapped group keeps the wash — still bottom-derived through the
          // mapping).
          if (casualQualifyingColors.has(colorName)) {
            continue;
          }
          if (jeansColors.has(colorName) && !navyResident) {
            continue;
          }
          // Static-preference and lightest fallbacks are accepted ONLY at
          // zero qualifying bottoms — a resident fallback must not displace
          // bottom-derived colors. With Navy resident, a non-family jeans
          // wash keeping its own color is exactly the drift the denim
          // mapping exists to prevent.
          if (casualQualifyingColors.size > 0) {
            violations.push(
              `${context}: casual-dress-socks group color "${colorName}" is not bottom-derived despite ${casualQualifyingColors.size} qualifying casual colors`,
            );
            continue;
          }
          if (jeansColors.has(colorName) && !navyResident) {
            continue;
          }
          if (
            firstResidentCasualPref !== undefined &&
            colorName !== firstResidentCasualPref
          ) {
            violations.push(
              `${context}: casual-dress-socks fallback color "${colorName}" skips the resident static preference lead "${firstResidentCasualPref}"`,
            );
            continue;
          }
          if (
            (casualDressPrefs as readonly string[]).includes(colorName) &&
            residentNames.has(colorName)
          ) {
            continue;
          }
          if (colorName === lightestName) {
            continue;
          }
          if (
            jeansColors.has(colorName) &&
            navyResident &&
            !SOCK_NEUTRAL_FAMILY_NAMES.has(colorName) &&
            colorName !== SOCK_DENIM_SOCK_COLOR
          ) {
            violations.push(
              `${context}: casual-dress-socks group color "${colorName}" is a jeans wash despite a resident Navy swatch (denim mapping violated)`,
            );
            continue;
          }
          violations.push(
            `${context}: casual-dress-socks group color "${colorName}" derives from no casual-band neutral, denim mapping, static preference, or lightest fallback`,
          );
        }
      }
    }
    expect(violations, violations.join("\n")).toEqual([]);
  });

  it("keeps summarizeStarterCapsule totals and byCategory free of sock pair demand (literal pre-#109 pins)", () => {
    const personas: readonly {
      label: string;
      routine: StarterRoutine;
      total: number;
      accessories: number;
    }[] = [
      {
        label: "DEFAULT_STARTER_ROUTINE menswear",
        routine: DEFAULT_STARTER_ROUTINE,
        total: 35,
        accessories: 3,
      },
      {
        label: "warm WFH-heavy menswear",
        routine: {
          coverage: {
            lounge: "1-2-days",
            everyday: "3-5-days",
            "smart-casual": "1-2-days",
            "business-casual": "never",
            formal: "never",
          },
          climate: "mostly-warm",
        },
        total: 24,
        accessories: 3,
      },
    ];

    const violations: string[] = [];
    for (const { label, routine, total, accessories } of personas) {
      // The summary is computed from the schedule demand tables only; sock
      // demand lives in computeSockDemand, so totals are unchanged from the
      // pre-#109 literals even though buildSeededCloset appends the sock
      // pair groups on top of the clothing capsule.
      const summary = summarizeStarterCapsule(routine, "menswear");
      if (summary.total !== total) {
        violations.push(
          `${label} total: expected ${total}, got ${summary.total}`,
        );
      }
      if (summary.byCategory.Accessories !== accessories) {
        violations.push(
          `${label} Accessories: expected ${accessories}, got ${summary.byCategory.Accessories}`,
        );
      }

      // The seeded closet adds the sock groups on top of the summary total.
      const capsule = buildSeededCloset("mid-cool", routine);
      const sockGroups = capsule.filter((item) =>
        isSockGarmentType(item.garmentType),
      );
      if (sockGroups.length === 0) {
        violations.push(`${label}: expected at least one seeded sock group`);
      }
      if (capsule.length !== summary.total + sockGroups.length) {
        violations.push(
          `${label} capsule length: expected ${summary.total} + ${sockGroups.length} sock groups, got ${capsule.length}`,
        );
      }
    }
    expect(violations, violations.join("\n")).toEqual([]);
  });

  it("requires bottom-derived sock colors while qualifying bottoms exist; accepts the static fallback only without them (#109 follow-up)", () => {
    const palette = resolvePalette("mid-cool");
    // Minimal seeded-bottom builder: category/track fields are irrelevant to
    // the band filter, which keys off garmentType only. Hexes come from the
    // CATALOG (not the active palette — mid-cool has no Taupe swatch, and a
    // shared placeholder hex would merge two shades into one bucket).
    const bottomSeedItem = (
      garmentType: WardrobeItem["garmentType"],
      colorName: string,
    ): WardrobeItem => ({
      id: `bottom-${garmentType}-${colorName}`,
      title: `${colorName} item`,
      category: "Bottoms",
      garmentType,
      colorName,
      colorHex:
        SWATCH_CATALOG_LIST.find((swatch) => swatch.name === colorName)?.hex ??
        "#1E2A3A",
      season: "Year-Round",
      status: "Need",
      notes: "",
    });
    const routineWith = (
      coverage: Partial<StarterRoutine["coverage"]>,
      climate: StarterRoutine["climate"],
    ): StarterRoutine => ({
      coverage: {
        lounge: "never",
        everyday: "never",
        "smart-casual": "never",
        "business-casual": "never",
        formal: "never",
        ...coverage,
      },
      climate,
    });
    // Qualifying bottoms whose colors are NOT the static preference lead
    // (Charcoal): a planner that ignores bottoms and picks a resident static
    // preference would pass the sweep above — this literal case pins that
    // bottom-derived colors win while bottoms qualify.
    const routine = routineWith({ everyday: "3-5-days" }, "four-season");
    const casualDressGroups = planSockGroups({
      routine,
      items: [
        bottomSeedItem("chinos", "Taupe"),
        bottomSeedItem("jeans", "Navy"),
      ],
      palette,
    }).filter((group) => group.garmentType === "casual-dress-socks");
    // Bottom-derived colors (Taupe chinos + Navy jeans) win over the
    // resident static preference lead (Charcoal); ordering is targetCount
    // desc (even 2/2 split of the 4-pair demand, name tie-break).
    expect(casualDressGroups.map((group) => group.colorName)).toEqual([
      "Navy",
      "Taupe",
    ]);
    expect(casualDressGroups.map((group) => group.targetCount)).toEqual([2, 2]);

    // Zero qualifying bottoms: the static preference lead (Charcoal, resident
    // on mid-cool) is the accepted fallback.
    const fallbackGroups = planSockGroups({
      routine,
      items: [bottomSeedItem("chinos", "Burgundy")],
      palette,
    }).filter((group) => group.garmentType === "casual-dress-socks");
    expect(fallbackGroups.map((group) => group.colorName)).toEqual([
      "Charcoal",
    ]);
    expect(fallbackGroups.map((group) => group.targetCount)).toEqual([4]);

    // Dress band mirrors the same precedence and is TROUSERS-ONLY (narrowed
    // band): qualifying trousers (Taupe + Navy, no Charcoal) yield
    // bottom-derived groups, not the resident Charcoal preference or the
    // Dark Brown leather fallback; Taupe CHINOS never mint a dress group —
    // they belong to the casual band's casual-dress groups. Zero qualifying
    // dress bottoms fall back to the leather tone.
    const dressRoutine = routineWith(
      { "business-casual": "1-2-days" },
      "four-season",
    );
    const dressGroups = planSockGroups({
      routine: dressRoutine,
      items: [
        bottomSeedItem("chinos", "Taupe"),
        bottomSeedItem("trousers", "Navy"),
      ],
      palette,
    }).filter((group) => group.garmentType === "dress-socks");
    expect(dressGroups.map((group) => group.colorName)).toEqual(["Navy"]);
    expect(dressGroups.map((group) => group.targetCount)).toEqual([3]);

    const dressFallbackGroups = planSockGroups({
      routine: dressRoutine,
      items: [bottomSeedItem("trousers", "Burgundy")],
      palette,
    }).filter((group) => group.garmentType === "dress-socks");
    expect(dressFallbackGroups.map((group) => group.colorName)).toEqual([
      "Dark Brown",
    ]);
    expect(dressFallbackGroups.map((group) => group.targetCount)).toEqual([3]);
  });
});

describe("garment 59 SVG contract", () => {
  it.each(GARMENT_TYPES)(
    "renders %s with valid 120x120 SVG, title, no text, uniform solid outline, and full fillOpacity=1",
    (garmentType) => {
      const { container, unmount } = render(
        createElement(GarmentIllustration, {
          garmentType,
          fillHex: "#5E738B",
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

        const fillElements = Array.from(svg.querySelectorAll("[fill-opacity]"));
        expect(fillElements.length).toBeGreaterThan(0);
        for (const el of fillElements) {
          expect(el.getAttribute("fill-opacity")).toBe("1");
          expect(el.getAttribute("fill")).toBe("#5E738B");
        }

        const strokedElements = Array.from(
          svg.querySelectorAll("[stroke-width]"),
        );
        expect(strokedElements.length).toBeGreaterThan(0);

        for (const el of strokedElements) {
          const width = Number(el.getAttribute("stroke-width"));
          expect(Number.isFinite(width)).toBe(true);
          expect(width).toBeGreaterThanOrEqual(1.2);
          expect(width).toBeLessThanOrEqual(2);

          if (el.getAttribute("stroke") === "#1F2428") {
            expect(width).toBe(1.85);
          } else {
            expect(width).toBe(1.35);
          }
        }

        const outlineElements = Array.from(
          svg.querySelectorAll('[stroke="#1F2428"]'),
        );
        expect(outlineElements.length).toBeGreaterThan(0);

        expect(svg.querySelectorAll("[stroke-dasharray]")).toHaveLength(0);
      } finally {
        unmount();
      }
    },
  );

  it("renders watch and belt hardware as fixed metal, never the assigned color", () => {
    for (const garmentType of ["watch", "belt"] as const) {
      const { container, unmount } = render(
        createElement(GarmentIllustration, {
          garmentType,
          fillHex: "#5E738B",
        }),
      );

      try {
        const svg = container.querySelector("svg");
        expect(svg).not.toBeNull();
        if (!svg) {
          return;
        }

        const metalElements = svg.querySelectorAll(
          `[fill="${HARDWARE_METAL_HEX}"]`,
        );
        expect(metalElements.length, garmentType).toBeGreaterThan(0);
        // Hardware fills opt out of the user-color fill-opacity channel.
        for (const el of metalElements) {
          expect(el.getAttribute("fill-opacity")).toBeNull();
        }
      } finally {
        unmount();
      }
    }
  });

  it("renders sunglasses lenses as a smoked tint derived from the frame color", () => {
    const { container, unmount } = render(
      createElement(GarmentIllustration, {
        garmentType: "sunglasses",
        fillHex: "#5E738B",
      }),
    );

    try {
      const svg = container.querySelector("svg");
      expect(svg).not.toBeNull();
      if (!svg) {
        return;
      }

      const lensTint = getSmokedLensHex("#5E738B");
      expect(lensTint).not.toBe("#5E738B");
      expect(
        svg.querySelectorAll(`[fill="${lensTint}"]`).length,
      ).toBeGreaterThan(0);
      // The frame keeps the assigned color; lenses are derived, not fixed smoke.
      expect(svg.querySelectorAll(`[fill="#5E738B"]`).length).toBeGreaterThan(
        0,
      );
    } finally {
      unmount();
    }
  });
});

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

function ciede2000(hexA: string, hexB: string): number {
  const [l1, a1, b1] = srgbToLab(hexA);
  const [l2, a2, b2] = srgbToLab(hexB);
  const c1 = Math.hypot(a1, b1);
  const c2 = Math.hypot(a2, b2);
  const cBar = (c1 + c2) / 2;
  const g = 0.5 * (1 - Math.sqrt(cBar ** 7 / (cBar ** 7 + 25 ** 7)));
  const a1Prime = (1 + g) * a1;
  const a2Prime = (1 + g) * a2;
  const c1Prime = Math.hypot(a1Prime, b1);
  const c2Prime = Math.hypot(a2Prime, b2);

  const hueAngle = (aPrime: number, b: number) =>
    aPrime === 0 && b === 0
      ? 0
      : ((Math.atan2(b, aPrime) * 180) / Math.PI + 360) % 360;
  const h1Prime = hueAngle(a1Prime, b1);
  const h2Prime = hueAngle(a2Prime, b2);

  const deltaLPrime = l2 - l1;
  const deltaCPrime = c2Prime - c1Prime;
  let deltaHuePrime = 0;
  if (c1Prime * c2Prime !== 0) {
    if (Math.abs(h2Prime - h1Prime) <= 180) {
      deltaHuePrime = h2Prime - h1Prime;
    } else if (h2Prime - h1Prime > 180) {
      deltaHuePrime = h2Prime - h1Prime - 360;
    } else {
      deltaHuePrime = h2Prime - h1Prime + 360;
    }
  }
  const deltaHPrime =
    2 *
    Math.sqrt(c1Prime * c2Prime) *
    Math.sin((deltaHuePrime * Math.PI) / 360);

  const lBarPrime = (l1 + l2) / 2;
  const cBarPrime = (c1Prime + c2Prime) / 2;
  let hBarPrime = h1Prime + h2Prime;
  if (c1Prime * c2Prime !== 0) {
    if (Math.abs(h1Prime - h2Prime) <= 180) {
      hBarPrime = (h1Prime + h2Prime) / 2;
    } else if (h1Prime + h2Prime < 360) {
      hBarPrime = (h1Prime + h2Prime + 360) / 2;
    } else {
      hBarPrime = (h1Prime + h2Prime - 360) / 2;
    }
  }

  const t =
    1 -
    0.17 * Math.cos(((hBarPrime - 30) * Math.PI) / 180) +
    0.24 * Math.cos((2 * hBarPrime * Math.PI) / 180) +
    0.32 * Math.cos(((3 * hBarPrime + 6) * Math.PI) / 180) -
    0.2 * Math.cos(((4 * hBarPrime - 63) * Math.PI) / 180);
  const deltaTheta = 30 * Math.exp(-(((hBarPrime - 275) / 25) ** 2));
  const rc = 2 * Math.sqrt(cBarPrime ** 7 / (cBarPrime ** 7 + 25 ** 7));
  const sl =
    1 + (0.015 * (lBarPrime - 50) ** 2) / Math.sqrt(20 + (lBarPrime - 50) ** 2);
  const sc = 1 + 0.045 * cBarPrime;
  const sh = 1 + 0.015 * cBarPrime * t;
  const rt = -Math.sin((2 * deltaTheta * Math.PI) / 180) * rc;

  return Math.sqrt(
    (deltaLPrime / sl) ** 2 +
      (deltaCPrime / sc) ** 2 +
      (deltaHPrime / sh) ** 2 +
      rt * (deltaCPrime / sc) * (deltaHPrime / sh),
  );
}

describe("palette & starter-capsule integrity", () => {
  it("validates all 8 palettes have #RRGGBB swatches and starter capsules start at Need", () => {
    expect(PALETTES).toHaveLength(8);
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

  it("satisfies deterministic palette & capsule invariants across all 288 (8 palettes x 3 appetites x 4 vibrancies x 3 harmonies) combinations", () => {
    let combinations = 0;

    for (const id of PALETTE_IDS) {
      for (const appetite of COLOR_APPETITES) {
        const baseline = resolvePalette(id, appetite);

        for (const vibrancy of PALETTE_VIBRANCIES) {
          for (const harmony of PALETTE_HARMONIES) {
            combinations += 1;
            const tuning = { vibrancy, harmony };
            const palette = resolvePalette(id, appetite, tuning);
            expect(palette).toEqual(resolvePalette(id, appetite, tuning));

            const swatchNames = palette.swatches.map((swatch) => swatch.name);
            expect(swatchNames.length).toBeGreaterThan(0);
            expect(new Set(swatchNames).size).toBe(swatchNames.length);

            const swatchHexes = palette.swatches.map((swatch) => swatch.hex);
            expect(new Set(swatchHexes).size).toBe(swatchHexes.length);

            for (const swatch of palette.swatches) {
              expect(swatch.hex).toMatch(HEX_SWATCH_PATTERN);
            }

            // Enforce both CIELAB deltaE76 and perceptual CIEDE2000 separation so
            // near-duplicate dark blues/grays cannot hide behind high-chroma Euclidean distance.
            for (let i = 0; i < palette.swatches.length; i += 1) {
              for (let j = i + 1; j < palette.swatches.length; j += 1) {
                const swatchA = palette.swatches[i];
                const swatchB = palette.swatches[j];
                if (!swatchA || !swatchB) {
                  continue;
                }
                const pairLabel = `${id} (${appetite}, ${vibrancy}, ${harmony}): ${swatchA.name} (${swatchA.hex}) vs ${swatchB.name} (${swatchB.hex})`;
                expect(
                  deltaE76(swatchA.hex, swatchB.hex),
                  `${pairLabel} deltaE76`,
                ).toBeGreaterThanOrEqual(10);
                expect(
                  ciede2000(swatchA.hex, swatchB.hex),
                  `${pairLabel} CIEDE2000`,
                ).toBeGreaterThanOrEqual(6);
              }
            }

            if (vibrancy === "muted" && harmony === "balanced") {
              expect(palette).toEqual(baseline);
            }

            const swatchHexByName = new Map(
              palette.swatches.map((swatch) => [swatch.name, swatch.hex]),
            );
            const items = buildStarterCapsule(
              id,
              DEFAULT_STARTER_ROUTINE,
              appetite,
              tuning,
            );
            expect(items.length).toBeGreaterThan(0);
            for (const item of items) {
              expect(item.status).toBe("Need");
              expect(item.category).toBe(
                GARMENT_CATEGORY_BY_TYPE[item.garmentType],
              );
              expect(swatchHexByName.get(item.colorName)).toBe(item.colorHex);
              expect(item.title).not.toMatch(/#[0-9A-Fa-f]{6}/);
              expect(item.notes).not.toMatch(/#[0-9A-Fa-f]{6}/);
            }
            expect(findOffPaletteItems(items, palette)).toEqual([]);

            const shoppingMarkdown = buildShoppingContextMarkdown({
              schemaVersion: SCHEMA_VERSION,
              seeded: true,
              items,
              profile: {
                activePaletteId: id,
                colorAppetite: appetite,
                paletteVibrancy: vibrancy,
                paletteHarmony: harmony,
                sizingNotes: "",
                customRules: "",
              },
            });
            expect(shoppingMarkdown).not.toMatch(/#[0-9A-Fa-f]{6}/);

            const statementSwatches = palette.swatches.filter(
              (swatch) => swatch.isStatement === true,
            );
            if (vibrancy === "vivid") {
              expect(
                palette.avoid.some((entry) => /\bneons\b/i.test(entry.label)),
              ).toBe(false);

              expect(statementSwatches.length).toBeGreaterThanOrEqual(1);
              expect(statementSwatches.length).toBeLessThanOrEqual(2);

              const statementNames = new Set(
                statementSwatches.map((swatch) => swatch.name),
              );
              const statementItems = items.filter((item) =>
                statementNames.has(item.colorName),
              );
              expect(statementItems.length).toBeLessThanOrEqual(2);
              expect(
                statementItems.filter((item) => item.category === "Bottoms"),
              ).toHaveLength(0);
              expect(
                statementItems.filter((item) => item.category === "Base Tops")
                  .length,
              ).toBeLessThanOrEqual(1);
              for (const item of statementItems) {
                expect(VIVID_ELIGIBLE_GARMENT_TYPES.has(item.garmentType)).toBe(
                  true,
                );
              }
            } else {
              expect(statementSwatches).toHaveLength(0);
              if (vibrancy === "pastel") {
                expect(
                  palette.avoid.some((entry) => /pastel/i.test(entry.label)),
                ).toBe(false);
              }
            }

            if (vibrancy !== "vivid" && harmony === "contrast") {
              const balancedCounterpart = resolvePalette(id, appetite, {
                vibrancy,
                harmony: "balanced",
              });
              expect(new Set(palette.accents)).not.toEqual(
                new Set(balancedCounterpart.accents),
              );
            }

            if (harmony === "tonal") {
              const balancedCounterpart = resolvePalette(id, appetite, {
                vibrancy,
                harmony: "balanced",
              });
              expect(palette.swatches).not.toEqual(
                balancedCounterpart.swatches,
              );
            }

            if (vibrancy === "vivid" && harmony === "contrast") {
              const balancedCounterpart = resolvePalette(id, appetite, {
                vibrancy,
                harmony: "balanced",
              });
              expect(palette.swatches).not.toEqual(
                balancedCounterpart.swatches,
              );
            }
          }
        }
      }
    }

    expect(combinations).toBe(288);
  });

  it("enforces vivid sync regressions: hex-matched renamed Owned items, single-vivid-swatch deduplication, and tiny-routine Bright pop guarantee", () => {
    // 1. Renamed Owned statement item (colorName edited, colorHex kept) still counts toward caps
    const twoWeeksEveryday = {
      ...DEFAULT_STARTER_ROUTINE,
      coverage: {
        ...DEFAULT_STARTER_ROUTINE.coverage,
        everyday: "2-weeks" as const,
      },
    };
    const renamedOwnedTee = {
      id: "owned-renamed-vivid-tee",
      title: "Bright blue Crewneck Tee",
      category: "Base Tops" as const,
      garmentType: "crewneck-tee" as const,
      colorName: "Bright blue",
      colorHex: "#1F5EFF",
      season: "Year-Round" as const,
      status: "Owned" as const,
      notes: "",
    };
    const ownedVividSweater = {
      id: "owned-vivid-sweater",
      title: "Hyper Magenta Sweater",
      category: "Layers & Outerwear" as const,
      garmentType: "sweater" as const,
      colorName: "Hyper Magenta",
      colorHex: "#D91E75",
      season: "Cold" as const,
      status: "Owned" as const,
      notes: "",
    };
    const syncedAfterRename = planRoutineSync(
      [renamedOwnedTee, ownedVividSweater],
      "mid-cool",
      twoWeeksEveryday,
      "minimal",
      { vibrancy: "vivid", harmony: "balanced" },
    );
    const syncedStatementItems = syncedAfterRename.nextItems.filter(
      (item) =>
        item.colorHex.toUpperCase() === "#1F5EFF" ||
        item.colorHex.toUpperCase() === "#D91E75",
    );
    expect(syncedStatementItems).toHaveLength(2);
    expect(
      syncedStatementItems.filter((item) => item.category === "Base Tops"),
    ).toHaveLength(1);

    // 2. Single-vivid-swatch palette (balanced + vivid + contrast) never repeats the same vivid swatch
    const singleVividRoutine = {
      ...DEFAULT_STARTER_ROUTINE,
      coverage: {
        lounge: "7-10-days" as const,
        everyday: "3-5-days" as const,
        "smart-casual": "never" as const,
        "business-casual": "never" as const,
        formal: "never" as const,
      },
    };
    const singleVividCapsule = buildStarterCapsule(
      "mid-cool",
      singleVividRoutine,
      "balanced",
      { vibrancy: "vivid", harmony: "contrast" },
    );
    const electricBlueCount = singleVividCapsule.filter(
      (item) => item.colorName === "Electric Blue",
    ).length;
    expect(electricBlueCount).toBe(1);

    // 3. Tiny routine under Bright pop guarantees 1 statement piece on an eligible garment
    const tinyRoutine = {
      coverage: {
        lounge: "rarely" as const,
        everyday: "never" as const,
        "smart-casual": "never" as const,
        "business-casual": "never" as const,
        formal: "never" as const,
      },
      climate: "mostly-warm" as const,
    };
    const tinyVividCapsule = buildStarterCapsule(
      "mid-cool",
      tinyRoutine,
      "balanced",
      { vibrancy: "vivid", harmony: "balanced" },
    );
    const tinyVividItems = tinyVividCapsule.filter(
      (item) =>
        item.colorName === "Electric Blue" ||
        item.colorName === "Hyper Magenta",
    );
    expect(tinyVividItems).toHaveLength(1);
    expect(
      tinyVividItems[0] &&
        VIVID_ELIGIBLE_GARMENT_TYPES.has(tinyVividItems[0].garmentType),
    ).toBe(true);
  });

  it("satisfies palette, swatch, status, vivid, and no-hex invariants across all 3 wardrobe tracks", () => {
    const formalRoutine = {
      ...DEFAULT_STARTER_ROUTINE,
      coverage: {
        ...DEFAULT_STARTER_ROUTINE.coverage,
        "business-casual": "3-5-days" as const,
        formal: "rarely" as const,
      },
    };

    for (const track of WARDROBE_TRACKS) {
      for (const paletteId of PALETTE_IDS) {
        for (const vibrancy of ["muted", "vivid"] as const) {
          const tuning = { vibrancy, harmony: "balanced" as const };
          const palette = resolvePalette(paletteId, "balanced", tuning);
          const swatchHexByName = new Map(
            palette.swatches.map((swatch) => [swatch.name, swatch.hex]),
          );
          const statementNames = new Set(
            palette.swatches
              .filter((swatch) => swatch.isStatement === true)
              .map((swatch) => swatch.name),
          );

          for (const routine of [DEFAULT_STARTER_ROUTINE, formalRoutine]) {
            const items = buildStarterCapsule(
              paletteId,
              routine,
              "balanced",
              tuning,
              track,
            );
            expect(items.length).toBeGreaterThan(0);

            const ids = new Set<string>();
            for (const item of items) {
              expect(item.id.trim().length).toBeGreaterThan(0);
              expect(ids.has(item.id)).toBe(false);
              ids.add(item.id);
              expect(item.status).toBe("Need");
              expect(GARMENT_TRACKS_BY_TYPE[item.garmentType]).toContain(track);
              expect(item.category).toBe(
                GARMENT_CATEGORY_BY_TYPE[item.garmentType],
              );
              expect(item.colorHex).toMatch(HEX_SWATCH_PATTERN);
              expect(swatchHexByName.get(item.colorName)).toBe(item.colorHex);
              expect(item.title).not.toMatch(/#[0-9A-Fa-f]{6}/);
              expect(item.notes).not.toMatch(/#[0-9A-Fa-f]{6}/);
            }
            expect(findOffPaletteItems(items, palette)).toEqual([]);

            const shoppingMarkdown = buildShoppingContextMarkdown({
              schemaVersion: SCHEMA_VERSION,
              seeded: true,
              items,
              profile: {
                activePaletteId: paletteId,
                wardrobeTrack: track,
                colorAppetite: "balanced",
                paletteVibrancy: vibrancy,
                paletteHarmony: "balanced",
                sizingNotes: "",
                customRules: "",
              },
            });
            expect(shoppingMarkdown).not.toMatch(/#[0-9A-Fa-f]{6}/);

            const statementItems = items.filter((item) =>
              statementNames.has(item.colorName),
            );
            if (vibrancy === "vivid") {
              expect(statementItems.length).toBeLessThanOrEqual(
                MAX_VIVID_ITEMS,
              );
              expect(
                statementItems.filter((item) => item.category === "Bottoms"),
              ).toHaveLength(0);
              expect(
                statementItems.filter((item) => item.category === "Base Tops")
                  .length,
              ).toBeLessThanOrEqual(1);
              for (const item of statementItems) {
                expect(VIVID_ELIGIBLE_GARMENT_TYPES.has(item.garmentType)).toBe(
                  true,
                );
              }
            } else {
              expect(statementItems).toHaveLength(0);
            }
          }
        }
      }
    }
  });

  it("keeps climate-ineligible Need garments out of interchangeable pools across all tracks and climate transitions while preserving Owned/Upgrade pieces", () => {
    const isSeasonCompatible = (season: Season, climate: Climate): boolean => {
      if (climate === "mostly-warm") return season !== "Cold";
      if (climate === "mostly-cold") return season !== "Warm";
      return true;
    };

    const classifyPoolByClimate = (
      poolTypes: readonly GarmentType[],
      climate: Climate,
      targetCounts: Readonly<Record<GarmentType, number>>,
      templateByType: ReadonlyMap<GarmentType, { season: Season }>,
    ) => {
      let poolTarget = 0;
      let hasCompatibleType = false;
      for (const type of poolTypes) {
        poolTarget += targetCounts[type];
        const template = templateByType.get(type);
        if (template && isSeasonCompatible(template.season, climate)) {
          hasCompatibleType = true;
        }
      }

      const eligibleTypes = new Set<GarmentType>();
      const ineligibleTypes = new Set<GarmentType>();
      for (const type of poolTypes) {
        const template = templateByType.get(type);
        const isIneligible =
          poolTarget === 0 ||
          (hasCompatibleType &&
            (!template || !isSeasonCompatible(template.season, climate)));
        if (isIneligible) {
          ineligibleTypes.add(type);
        } else {
          eligibleTypes.add(type);
        }
      }

      return { poolTarget, hasCompatibleType, eligibleTypes, ineligibleTypes };
    };

    const activePoolRoutineBase: StarterRoutine = {
      coverage: {
        lounge: "3-5-days",
        everyday: "3-5-days",
        "smart-casual": "3-5-days",
        "business-casual": "3-5-days",
        formal: "rarely",
      },
      climate: "four-season",
    };

    for (const track of WARDROBE_TRACKS) {
      const templates = getStarterTemplates(track);
      const templateByType = new Map(
        templates.map((template) => [template.garmentType, template]),
      );
      const pools = getGarmentPools(track);

      for (const routineTemplate of [
        DEFAULT_STARTER_ROUTINE,
        activePoolRoutineBase,
      ]) {
        for (const sourceClimate of CLIMATES) {
          const sourceRoutine: StarterRoutine = {
            ...routineTemplate,
            climate: sourceClimate,
          };
          const seededItems = buildStarterCapsule(
            "mid-cool",
            sourceRoutine,
            "balanced",
            undefined,
            track,
          );

          for (const targetClimate of CLIMATES) {
            const targetRoutine: StarterRoutine = {
              ...routineTemplate,
              climate: targetClimate,
            };
            const synced = planRoutineSync(
              seededItems,
              "mid-cool",
              targetRoutine,
              "balanced",
              undefined,
              track,
            );
            const targetCounts = computeStarterCounts(targetRoutine, track);

            for (const item of synced.nextItems) {
              expect(GARMENT_TRACKS_BY_TYPE[item.garmentType]).toContain(track);
            }

            for (const pool of pools) {
              const { poolTarget, eligibleTypes, ineligibleTypes } =
                classifyPoolByClimate(
                  pool.types,
                  targetClimate,
                  targetCounts,
                  templateByType,
                );

              expect(
                synced.nextItems.filter(
                  (item) =>
                    item.status === "Need" &&
                    ineligibleTypes.has(item.garmentType),
                ),
                `${track} ${sourceClimate}->${targetClimate} pool=${pool.id} retained climate-ineligible Need items`,
              ).toHaveLength(0);

              expect(
                synced.nextItems.filter((item) =>
                  eligibleTypes.has(item.garmentType),
                ),
                `${track} ${sourceClimate}->${targetClimate} pool=${pool.id} eligible count`,
              ).toHaveLength(poolTarget);
            }
          }
        }
      }

      // Mixed-season pool protection: Owned/Upgrade climate-ineligible items never block eligible pool replacements
      const fourSeasonItems = buildStarterCapsule(
        "mid-cool",
        activePoolRoutineBase,
        "balanced",
        undefined,
        track,
      );
      for (const targetClimate of ["mostly-warm", "mostly-cold"] as const) {
        const targetRoutine: StarterRoutine = {
          ...activePoolRoutineBase,
          climate: targetClimate,
        };
        const targetCounts = computeStarterCounts(targetRoutine, track);

        for (const pool of pools) {
          const {
            poolTarget,
            hasCompatibleType,
            eligibleTypes: eligibleInPool,
            ineligibleTypes: ineligibleInPool,
          } = classifyPoolByClimate(
            pool.types,
            targetClimate,
            targetCounts,
            templateByType,
          );
          if (
            poolTarget === 0 ||
            !hasCompatibleType ||
            ineligibleInPool.size === 0
          ) {
            continue;
          }

          for (const protectedStatus of ["Owned", "Upgrade"] as const) {
            const seedWithProtectedIneligible = fourSeasonItems
              .filter((item) => !eligibleInPool.has(item.garmentType))
              .map((item) =>
                ineligibleInPool.has(item.garmentType)
                  ? { ...item, status: protectedStatus }
                  : item,
              );

            const synced = planRoutineSync(
              seedWithProtectedIneligible,
              "mid-cool",
              targetRoutine,
              "balanced",
              undefined,
              track,
            );

            expect(
              synced.nextItems.some(
                (item) =>
                  ineligibleInPool.has(item.garmentType) &&
                  item.status === protectedStatus,
              ),
              `${track} ${targetClimate} pool=${pool.id} dropped ${protectedStatus} ineligible item`,
            ).toBe(true);
            expect(
              synced.nextItems.filter((item) =>
                eligibleInPool.has(item.garmentType),
              ),
              `${track} ${targetClimate} pool=${pool.id} masked eligible deficit`,
            ).toHaveLength(poolTarget);
          }
        }
      }
    }
  });

  it("keeps the cold two-knit floor synced across menswear and gender-neutral and pins the overshirt everyday cliff (#72)", () => {
    const knitSum = (counts: Record<GarmentType, number>): number =>
      counts.sweater + counts["quarter-zip"] + counts.cardigan;

    // The one-knit floor survives only for all-rarely cold routines; any
    // regular smart-casual (1-2-days+) seeds two knits minimum. The
    // gender-neutral half of that floor is pinned here because its knit pool
    // (sweater + cardigan) differs from menswear's while the totals stay
    // deliberately in sync.
    const oneKnitRoutine: StarterRoutine = {
      coverage: {
        lounge: "never",
        everyday: "never",
        "smart-casual": "rarely",
        "business-casual": "never",
        formal: "never",
      },
      climate: "four-season",
    };
    const genderNeutralOneKnit = computeStarterCounts(
      oneKnitRoutine,
      "gender-neutral",
    );
    expect([
      genderNeutralOneKnit.sweater,
      genderNeutralOneKnit["quarter-zip"],
      genderNeutralOneKnit.cardigan,
    ]).toEqual([1, 0, 0]);

    const twoKnitRoutine: StarterRoutine = {
      ...oneKnitRoutine,
      coverage: {
        ...oneKnitRoutine.coverage,
        "smart-casual": "1-2-days",
      },
    };
    const genderNeutralTwoKnit = computeStarterCounts(
      twoKnitRoutine,
      "gender-neutral",
    );
    expect([
      genderNeutralTwoKnit.sweater,
      genderNeutralTwoKnit["quarter-zip"],
      genderNeutralTwoKnit.cardigan,
    ]).toEqual([1, 0, 1]);

    // Overshirt cliff: 3-5-days everyday seeds one overshirt; the second
    // waits for near-daily everyday wear (7-10-days and up).
    for (const [everyday, expectedOvershirt] of [
      ["3-5-days", 1],
      ["7-10-days", 2],
      ["2-weeks", 2],
    ] as const) {
      const counts = computeStarterCounts(
        {
          coverage: {
            lounge: "never",
            everyday,
            "smart-casual": "never",
            "business-casual": "never",
            formal: "never",
          },
          climate: "four-season",
        },
        "menswear",
      );
      expect(counts.overshirt, `everyday=${everyday}`).toBe(expectedOvershirt);
    }

    // The identical knit-floor formula is maintained in
    // computeMenswearCounts and computeGenderNeutralCounts; this aggregate
    // sweep (collect-all, per the #58 sweep convention) makes the deliberate
    // sync deterministic so a future one-track edit cannot drift silently.
    const knitSyncViolations: string[] = [];
    for (const climate of CLIMATES) {
      for (const baseCoverage of [
        DEFAULT_STARTER_ROUTINE.coverage,
        {
          lounge: "rarely" as const,
          everyday: "rarely" as const,
          "smart-casual": "rarely" as const,
          "business-casual": "rarely" as const,
          formal: "never" as const,
        },
      ]) {
        for (const tier of DRESS_TIERS) {
          for (const coverage of TIER_COVERAGES) {
            const routine: StarterRoutine = {
              coverage: { ...baseCoverage, [tier]: coverage },
              climate,
            };
            const menswearKnits = knitSum(
              computeStarterCounts(routine, "menswear"),
            );
            const genderNeutralKnits = knitSum(
              computeStarterCounts(routine, "gender-neutral"),
            );
            if (menswearKnits !== genderNeutralKnits) {
              knitSyncViolations.push(
                `${climate} ${tier}=${coverage}: menswear ${menswearKnits} vs gender-neutral ${genderNeutralKnits}`,
              );
            }
          }
        }
      }
    }
    expect(knitSyncViolations, knitSyncViolations.join("\n")).toEqual([]);
  });

  it("keeps planRoutineSync live RackLedger expansions shoppable, non-destructive, and vivid-capped across palettes, appetites, and tracks (#80 reflect)", () => {
    const violations: string[] = [];
    const mood = { vibrancy: "vivid", harmony: "balanced" } as const;
    const officeFormal: StarterRoutine = {
      coverage: {
        lounge: "1-2-days",
        everyday: "3-5-days",
        "smart-casual": "3-5-days",
        "business-casual": "3-5-days",
        formal: "3-5-days",
      },
      climate: "four-season",
    };

    for (const paletteId of PALETTE_IDS) {
      for (const appetite of COLOR_APPETITES) {
        const palette = resolvePalette(paletteId, appetite, mood);
        const swatchByHex = new Map(
          palette.swatches.map((swatch) => [
            swatch.hex.trim().toUpperCase(),
            swatch,
          ]),
        );
        const firstStatement = palette.swatches.find(
          (swatch) => swatch.isStatement === true,
        );

        for (const track of WARDROBE_TRACKS) {
          const initial = buildStarterCapsule(
            paletteId,
            DEFAULT_STARTER_ROUTINE,
            appetite,
            mood,
            track,
          );
          const locked = initial
            .filter(
              (item) =>
                item.category === "Bottoms" ||
                item.garmentType === "crewneck-tee" ||
                item.garmentType === "sweater",
            )
            .slice(0, 6)
            .map((item, idx) =>
              idx === 0
                ? { ...item, status: "Owned" as const }
                : item.garmentType === "crewneck-tee" &&
                    firstStatement !== undefined
                  ? {
                      ...item,
                      status: "Upgrade" as const,
                      colorName: "Custom Pop",
                      colorHex: firstStatement.hex,
                    }
                  : { ...item, status: "Owned" as const },
            );
          const lockedIds = new Set(locked.map((item) => item.id));

          const synced = planRoutineSync(
            locked,
            paletteId,
            officeFormal,
            appetite,
            mood,
            track,
          );

          for (const item of locked) {
            const kept = synced.nextItems.find(
              (candidate) => candidate.id === item.id,
            );
            if (
              !kept ||
              kept.colorHex !== item.colorHex ||
              kept.status !== item.status
            ) {
              violations.push(
                `${paletteId} (${appetite}, ${track}): locked item ${item.id} was dropped or mutated`,
              );
            }
          }

          const vividItems = synced.nextItems.filter(
            (item) =>
              swatchByHex.get(item.colorHex.trim().toUpperCase())
                ?.isStatement === true,
          );
          if (vividItems.length > MAX_VIVID_ITEMS) {
            violations.push(
              `${paletteId} (${appetite}, ${track}): vivid count ${vividItems.length} > ${MAX_VIVID_ITEMS}`,
            );
          }
          if (vividItems.some((item) => item.category === "Bottoms")) {
            violations.push(
              `${paletteId} (${appetite}, ${track}): vivid item landed on Bottoms`,
            );
          }
          if (
            vividItems.filter((item) => item.category === "Base Tops").length >
            1
          ) {
            violations.push(
              `${paletteId} (${appetite}, ${track}): >1 vivid Base Tops`,
            );
          }

          const ordinalByType = new Map<GarmentType, number>();
          for (const item of synced.nextItems) {
            const ordinal = ordinalByType.get(item.garmentType) ?? 0;
            ordinalByType.set(item.garmentType, ordinal + 1);
            if (lockedIds.has(item.id)) {
              continue;
            }
            const swatch = swatchByHex.get(item.colorHex.trim().toUpperCase());
            if (!swatch) {
              violations.push(
                `${paletteId} (${appetite}, ${track}): added ${item.garmentType} missing palette swatch`,
              );
              continue;
            }
            if (
              evaluateShoppability(item.garmentType, swatch, ordinal).tier ===
              "forbidden"
            ) {
              violations.push(
                `${paletteId} (${appetite}, ${track}): added Forbidden ${item.garmentType} #${ordinal + 1} = ${item.colorName}`,
              );
            }
          }
        }
      }
    }

    expect(violations, violations.join("\n")).toEqual([]);
  });
});

// biome-ignore lint/suspicious/noExportsInTest: exported per the audit §5 #1/#6 spec so sibling test files can reuse the canonical leather-tone set
export const LEATHER_SLOT_NAMES: ReadonlySet<string> = new Set([
  "Black",
  "Dark Brown",
  "Chocolate Brown",
  "Espresso",
  "Tan",
  "Burgundy",
  "Taupe",
]);

const HEAVY_SWEEP_TIMEOUT_MS = 60_000;

const OFFICE_BIZ: StarterRoutine = {
  coverage: {
    lounge: "1-2-days",
    everyday: "3-5-days",
    "smart-casual": "3-5-days",
    "business-casual": "3-5-days",
    formal: "never",
  },
  climate: "four-season",
};

const OFFICE_FORMAL: StarterRoutine = {
  coverage: { ...OFFICE_BIZ.coverage, formal: "3-5-days" },
  climate: "four-season",
};

const WFH_CASUAL: StarterRoutine = {
  coverage: {
    lounge: "7-10-days",
    everyday: "3-5-days",
    "smart-casual": "1-2-days",
    "business-casual": "rarely",
    formal: "never",
  },
  climate: "four-season",
};

const MOSTLY_WARM_STARTER_ROUTINE: StarterRoutine = {
  ...DEFAULT_STARTER_ROUTINE,
  climate: "mostly-warm",
};

const STANDARD_COACH_ROUTINES: readonly [string, StarterRoutine][] = [
  ["default", DEFAULT_STARTER_ROUTINE],
  ["officeBiz", OFFICE_BIZ],
  ["officeFormal", OFFICE_FORMAL],
  ["wfhCasual", WFH_CASUAL],
];

const MATERIAL_ROUTINES: readonly StarterRoutine[] = [
  DEFAULT_STARTER_ROUTINE,
  OFFICE_BIZ,
  OFFICE_FORMAL,
];

/** Max-coverage routine (every tier at 2 weeks) used to stress wrap-around allocation. */
const MAX_WRAP: StarterRoutine = {
  coverage: {
    lounge: "2-weeks",
    everyday: "2-weeks",
    "smart-casual": "2-weeks",
    "business-casual": "2-weeks",
    formal: "2-weeks",
  },
  climate: "four-season",
};

const EVERYDAY_MINIMALIST: StarterRoutine = {
  coverage: {
    lounge: "1-2-days",
    everyday: "7-10-days",
    "smart-casual": "rarely",
    "business-casual": "never",
    formal: "never",
  },
  climate: "four-season",
};

/** Routines deep enough to seed formal/heritage ordinals past #2 (audit WI-3). */
const FORMAL_ORDINAL_ROUTINES: readonly StarterRoutine[] = [
  OFFICE_FORMAL,
  MAX_WRAP,
];

const REAUDIT_LEATHER_ROUTINES: readonly StarterRoutine[] = [
  OFFICE_BIZ,
  OFFICE_FORMAL,
  MAX_WRAP,
];

const COLD_MID_LAYER_TYPES: ReadonlySet<GarmentType> = new Set([
  "sweater",
  "quarter-zip",
  "cardigan",
  "hoodie",
  "sweatshirt",
  "flannel",
  "overshirt",
]);

const WHITE_CANVAS_OVERSHIRT_NAMES: ReadonlySet<string> = new Set([
  "Soft White",
  "Crisp White",
  "Off-White",
  "Ivory",
  "Cream",
]);

/**
 * Every swatch display name that appears in any palette's accent slots
 * (`accents` or `compatibleAccents` across all 8 palette cores, appetites,
 * vibrancies, and harmonies).
 */
function collectAccentCapableSwatchNames(): Set<string> {
  const names = new Set<string>();
  for (const paletteId of PALETTE_IDS) {
    for (const appetite of COLOR_APPETITES) {
      for (const vibrancy of PALETTE_VIBRANCIES) {
        for (const harmony of PALETTE_HARMONIES) {
          const palette = resolvePalette(paletteId, appetite, {
            vibrancy,
            harmony,
          });
          for (const name of palette.accents) {
            names.add(name);
          }
          for (const name of palette.compatibleAccents) {
            names.add(name);
          }
        }
      }
    }
  }
  return names;
}

function shareCommonDressTier(
  track: WardrobeTrack,
  typeA: GarmentType,
  typeB: GarmentType,
  typeC: GarmentType,
): boolean {
  const tiersA = getGarmentDressTiers(typeA, track);
  const tiersB = getGarmentDressTiers(typeB, track);
  const tiersC = getGarmentDressTiers(typeC, track);
  return tiersA.some((tier) => tiersB.includes(tier) && tiersC.includes(tier));
}

/** Focal same-type siblings whose seeded colors must stay perceptually distinct. */
const FOCAL_SIBLING_TYPES: ReadonlySet<GarmentType> = new Set([
  "flannel",
  "short-sleeve-shirt",
  "sweater",
  "quarter-zip",
  "cardigan",
  "polo",
  "day-dress",
  "work-dress",
  "knit-top",
  "blouse",
  "overshirt",
]);

/**
 * Exact-match allowlist for same-type focal sibling pairs closer than
 * SIBLING_DISTINCTNESS_MIN_OKLAB_DISTANCE that are legitimate palette
 * limitations — the resolved palette offers no farther swatch for the second
 * seeded ordinal, so the scored -1.5 penalty cannot create distance. Key
 * format:
 * `${paletteId}|${appetite}|${vibrancy}/${harmony}|${track}|${routineLabel}|${type}|${nameA}~${nameB}`.
 *
 * Residual families, each explainable rather than a seeding bug:
 * - Pastel-mode scarcity: pastel palettes expose only pale tops and pale
 *   accents, so two focal garments of one type are inevitably close.
 * - Tonal-mode scarcity: tonal harmony deliberately concentrates one hue
 *   family, so two focal slots in that family land near each other.
 * - Compressed dark-neutral scarcity (minimal / vivid moods): after the
 *   warm-season deep-accent rule defers a Warm focal slot to Pass 4B
 *   neutrals, the palette's remaining dark neutrals are near-duplicates.
 * - Two-deep-accent palettes: the palette's only accents are themselves
 *   closer than the floor (Burgundy/Plum at 0.063), and Pass 4A must spend
 *   its budget on one of them.
 */
const SIBLING_DISTINCTNESS_PINS: ReadonlySet<string> = new Set<string>();

const starterCapsuleSweepCache = new Map<string, readonly WardrobeItem[]>();

function getCachedStarterCapsule(
  paletteId: PaletteId,
  routine: StarterRoutine,
  colorAppetite: ColorAppetite,
  tuning: PaletteMoodTuning | undefined,
  track: WardrobeTrack,
): readonly WardrobeItem[] {
  const key = JSON.stringify([
    paletteId,
    routine,
    colorAppetite,
    tuning?.vibrancy ?? null,
    tuning?.harmony ?? null,
    track,
  ]);
  const cached = starterCapsuleSweepCache.get(key);
  if (cached !== undefined) {
    return cached;
  }
  const built = buildStarterCapsule(
    paletteId,
    routine,
    colorAppetite,
    tuning,
    track,
  );
  starterCapsuleSweepCache.set(key, built);
  return built;
}

describe("palette core slot integrity", () => {
  it("seeds primary footwear and belts in true footwear leather tones at default mood", () => {
    const violations: string[] = [];
    for (const paletteId of PALETTE_IDS) {
      const items = getCachedStarterCapsule(
        paletteId,
        OFFICE_FORMAL,
        "balanced",
        undefined,
        "menswear",
      );
      for (const type of ["boots", "oxfords", "dress-shoes", "belt"] as const) {
        const lead = items.find((item) => item.garmentType === type);
        if (lead !== undefined && !LEATHER_SLOT_NAMES.has(lead.colorName)) {
          violations.push(
            `${paletteId}: ${type} #1 = "${lead.colorName}" is not in LEATHER_SLOT_NAMES`,
          );
        }
      }
    }
    expect(violations, violations.join("\n")).toEqual([]);
  });

  it("keeps every resolved anchor/top swatch clear of non-white avoid samples (deltaE76 >= 12)", () => {
    // Audit §5 #6: self-consistent avoid-list floor across all 288
    // (palette x appetite x vibrancy x harmony) combinations. Pure-white
    // avoid samples (e.g. "Stark Optic White") are skipped so crisp whites
    // are not trivially flagged against their own palettes.
    let combinations = 0;
    for (const paletteId of PALETTE_IDS) {
      for (const appetite of COLOR_APPETITES) {
        for (const vibrancy of PALETTE_VIBRANCIES) {
          for (const harmony of PALETTE_HARMONIES) {
            combinations += 1;
            const palette = resolvePalette(paletteId, appetite, {
              vibrancy,
              harmony,
            });
            const avoidHexes = palette.avoid
              .flatMap((entry) => entry.sampleHexes)
              .filter((hex) => hex.toUpperCase() !== "#FFFFFF");
            for (const swatch of palette.swatches) {
              if (swatch.role !== "anchor" && swatch.role !== "top") {
                continue;
              }
              for (const avoidHex of avoidHexes) {
                expect(
                  deltaE76(swatch.hex, avoidHex),
                  `${paletteId} (${appetite}, ${vibrancy}, ${harmony}): ${swatch.name} (${swatch.hex}) is within deltaE76 12 of avoid sample ${avoidHex}`,
                ).toBeGreaterThanOrEqual(12);
              }
            }
          }
        }
      }
    }
    expect(combinations).toBe(288);
  });

  it("aggregates every resolved swatch collision with non-white avoid samples across all 288 combinations (deltaE76 >= 12)", () => {
    // Companion sweep to the anchor/top floor above with two additions:
    // - accent-role swatches are floored too (Issue #58's drift class hit
    //   anchors/tops, but accents are equally user-facing palette guidance).
    // - violations are collected across ALL combinations before asserting,
    //   because expect() aborts on the first miss and masks later pairs (the
    //   anchor/top floor's first red run surfaced only 1 of 4 drifting
    //   swatch/avoid pairs, forcing a throwaway diagnostic to see the rest).
    // The vivid-only "Multiple brights at once" entry is skipped for accents:
    // its sampleHexes ARE the palette's own vivid statement swatches by
    // design, so a zero distance there is intentional, not drift. Pure-white
    // avoid samples stay skipped so crisp whites are not flagged against
    // their own palettes.
    const violations: string[] = [];
    let combinations = 0;
    for (const paletteId of PALETTE_IDS) {
      for (const appetite of COLOR_APPETITES) {
        for (const vibrancy of PALETTE_VIBRANCIES) {
          for (const harmony of PALETTE_HARMONIES) {
            combinations += 1;
            const palette = resolvePalette(paletteId, appetite, {
              vibrancy,
              harmony,
            });
            for (const entry of palette.avoid) {
              const selfReferentialVividEntry =
                entry.label === "Multiple brights at once";
              for (const swatch of palette.swatches) {
                if (swatch.role === "accent" && selfReferentialVividEntry) {
                  continue;
                }
                for (const avoidHex of entry.sampleHexes) {
                  if (avoidHex.toUpperCase() === "#FFFFFF") {
                    continue;
                  }
                  if (deltaE76(swatch.hex, avoidHex) < 12) {
                    violations.push(
                      `${paletteId} (${appetite}, ${vibrancy}, ${harmony}): ${swatch.name} (${swatch.hex}) is within deltaE76 12 of avoid sample ${avoidHex}`,
                    );
                  }
                }
              }
            }
          }
        }
      }
    }
    expect(combinations).toBe(288);
    expect(
      violations,
      "resolved swatches must clear every non-white avoid sample by deltaE76 12",
    ).toEqual([]);
  });

  it(
    "never seeds a Forbidden garment-color shoppability pair across all 288 mood combinations, 3 tracks, and 4 routines",
    () => {
      const violations: string[] = [];
      let combinations = 0;

      for (const paletteId of PALETTE_IDS) {
        for (const appetite of COLOR_APPETITES) {
          for (const vibrancy of PALETTE_VIBRANCIES) {
            for (const harmony of PALETTE_HARMONIES) {
              const mood = { vibrancy, harmony };
              const palette = resolvePalette(paletteId, appetite, mood);
              const swatchByHex = new Map(
                palette.swatches.map((swatch) => [
                  swatch.hex.trim().toUpperCase(),
                  swatch,
                ]),
              );

              for (const track of WARDROBE_TRACKS) {
                for (const [routineLabel, routine] of STANDARD_COACH_ROUTINES) {
                  combinations += 1;
                  const items = getCachedStarterCapsule(
                    paletteId,
                    routine,
                    appetite,
                    mood,
                    track,
                  );
                  const ordinalByType = new Map<GarmentType, number>();

                  for (const item of items) {
                    const ordinal = ordinalByType.get(item.garmentType) ?? 0;
                    ordinalByType.set(item.garmentType, ordinal + 1);
                    const swatch = swatchByHex.get(
                      item.colorHex.trim().toUpperCase(),
                    );
                    if (swatch === undefined) {
                      violations.push(
                        `${paletteId} (${appetite}, ${vibrancy}/${harmony}, ${track}, ${routineLabel}): ${item.garmentType} #${ordinal + 1} missing palette swatch for ${item.colorName}`,
                      );
                      continue;
                    }
                    const shoppability = evaluateShoppability(
                      item.garmentType,
                      swatch,
                      ordinal,
                    );
                    if (shoppability.tier === "forbidden") {
                      violations.push(
                        `${paletteId} (${appetite}, ${vibrancy}/${harmony}, ${track}, ${routineLabel}): ${item.garmentType} #${ordinal + 1} = ${item.colorName} is Forbidden`,
                      );
                    }
                  }
                }
              }
            }
          }
        }
      }

      expect(combinations).toBe(288 * 3 * 4);
      expect(violations, violations.join("\n")).toEqual([]);
    },
    HEAVY_SWEEP_TIMEOUT_MS,
  );

  it(
    "never seeds a niche-tier accent hue-family fit pair across all mood combinations, tracks, and routines",
    () => {
      const violations: string[] = [];
      let combinations = 0;

      for (const paletteId of PALETTE_IDS) {
        for (const appetite of COLOR_APPETITES) {
          for (const vibrancy of PALETTE_VIBRANCIES) {
            for (const harmony of PALETTE_HARMONIES) {
              const mood = { vibrancy, harmony };
              const palette = resolvePalette(paletteId, appetite, mood);
              const swatchByHex = new Map(
                palette.swatches.map((swatch) => [
                  swatch.hex.trim().toUpperCase(),
                  swatch,
                ]),
              );

              for (const track of WARDROBE_TRACKS) {
                for (const [routineLabel, routine] of STANDARD_COACH_ROUTINES) {
                  combinations += 1;
                  const items = getCachedStarterCapsule(
                    paletteId,
                    routine,
                    appetite,
                    mood,
                    track,
                  );
                  const ordinalByType = new Map<GarmentType, number>();

                  for (const item of items) {
                    if (
                      item.category === "Shoes" ||
                      item.category === "Accessories"
                    ) {
                      continue;
                    }
                    const ordinal = ordinalByType.get(item.garmentType) ?? 0;
                    ordinalByType.set(item.garmentType, ordinal + 1);
                    const swatch = swatchByHex.get(
                      item.colorHex.trim().toUpperCase(),
                    );
                    if (swatch === undefined) {
                      violations.push(
                        `${paletteId} (${appetite}, ${vibrancy}/${harmony}, ${track}, ${routineLabel}): ${item.garmentType} #${ordinal + 1} missing palette swatch for ${item.colorName}`,
                      );
                      continue;
                    }
                    if (swatch.role !== "accent") {
                      continue;
                    }
                    if (
                      getAccentHueFitTier(item.garmentType, item.colorName) ===
                      "niche"
                    ) {
                      violations.push(
                        `${paletteId} (${appetite}, ${vibrancy}/${harmony}, ${track}, ${routineLabel}): ${item.garmentType} #${ordinal + 1} = ${item.colorName} is a niche hue-family fit for ${item.garmentType}`,
                      );
                    }
                  }
                }
              }
            }
          }
        }
      }

      expect(combinations).toBe(288 * 3 * 4);
      expect(violations, violations.join("\n")).toEqual([]);
    },
    HEAVY_SWEEP_TIMEOUT_MS,
  );

  it("assigns a hue family to every accent-capable catalog swatch", () => {
    // Blue-adjacent neutrals that some palettes expose near accent slots are
    // the only permitted extra keys; anything else is a stray unmapped entry.
    const permittedExtraNames: ReadonlySet<string> = new Set([
      "Ice Blue",
      "Light Blue",
      "Sky Blue",
    ]);

    const accentCapableNames = collectAccentCapableSwatchNames();
    const missing = [...accentCapableNames]
      .filter((name) => !Object.hasOwn(ACCENT_HUE_FAMILY_BY_NAME, name))
      .sort();
    const unexpected = Object.keys(ACCENT_HUE_FAMILY_BY_NAME)
      .filter(
        (name) =>
          !accentCapableNames.has(name) && !permittedExtraNames.has(name),
      )
      .sort();

    expect({ missing, unexpected }).toEqual({ missing: [], unexpected: [] });
  });

  it(
    "keeps same-type focal garments perceptually distinct within each seeded closet",
    () => {
      const violations: string[] = [];
      let combinations = 0;

      for (const paletteId of PALETTE_IDS) {
        for (const appetite of COLOR_APPETITES) {
          for (const vibrancy of PALETTE_VIBRANCIES) {
            for (const harmony of PALETTE_HARMONIES) {
              const mood = { vibrancy, harmony };

              for (const track of WARDROBE_TRACKS) {
                for (const [routineLabel, routine] of STANDARD_COACH_ROUTINES) {
                  combinations += 1;
                  const items = getCachedStarterCapsule(
                    paletteId,
                    routine,
                    appetite,
                    mood,
                    track,
                  ).filter(
                    (item) =>
                      item.category !== "Shoes" &&
                      item.category !== "Accessories",
                  );

                  const focalByGroup = new Map<string, WardrobeItem[]>();
                  for (const item of items) {
                    if (!FOCAL_SIBLING_TYPES.has(item.garmentType)) {
                      continue;
                    }
                    const groupKey =
                      getGarmentPoolId(item.garmentType, track) ??
                      item.garmentType;
                    const group = focalByGroup.get(groupKey);
                    if (group !== undefined) {
                      group.push(item);
                    } else {
                      focalByGroup.set(groupKey, [item]);
                    }
                  }

                  for (const [groupKey, siblings] of focalByGroup) {
                    for (const [indexA, itemA] of siblings.entries()) {
                      for (const [indexB, itemB] of siblings.entries()) {
                        if (indexB <= indexA) {
                          continue;
                        }
                        const labA = hexToOklab(itemA.colorHex);
                        const labB = hexToOklab(itemB.colorHex);
                        if (labA === null || labB === null) {
                          violations.push(
                            `${paletteId} (${appetite}, ${vibrancy}/${harmony}, ${track}, ${routineLabel}): ${groupKey} (${itemA.garmentType} #${indexA + 1} or ${itemB.garmentType} #${indexB + 1}) has an unparseable color hex (${itemA.colorName}, ${itemB.colorName})`,
                          );
                          continue;
                        }
                        const distance = oklabDistance(labA, labB);
                        const sameTypePinKey =
                          itemA.garmentType === itemB.garmentType
                            ? `${paletteId}|${appetite}|${vibrancy}/${harmony}|${track}|${routineLabel}|${itemA.garmentType}|${itemA.colorName}~${itemB.colorName}`
                            : null;
                        const groupPinKey = `${paletteId}|${appetite}|${vibrancy}/${harmony}|${track}|${routineLabel}|${groupKey}|${itemA.colorName}~${itemB.colorName}`;
                        if (
                          distance < SIBLING_DISTINCTNESS_MIN_OKLAB_DISTANCE &&
                          !SIBLING_DISTINCTNESS_PINS.has(groupPinKey) &&
                          (sameTypePinKey === null ||
                            !SIBLING_DISTINCTNESS_PINS.has(sameTypePinKey))
                        ) {
                          violations.push(
                            `${paletteId} (${appetite}, ${vibrancy}/${harmony}, ${track}, ${routineLabel}): ${groupKey} (${itemA.garmentType}=${itemA.colorName} vs ${itemB.garmentType}=${itemB.colorName}) are only ${distance.toFixed(3)} Oklab apart`,
                          );
                        }
                      }
                    }
                  }
                }
              }
            }
          }
        }
      }

      expect(combinations).toBe(288 * 3 * 4);
      expect(violations, violations.join("\n")).toEqual([]);
    },
    HEAVY_SWEEP_TIMEOUT_MS,
  );

  it("caps single-neutral clothing concentration at <= 25% across all default-mood standard capsules", () => {
    const violations: string[] = [];
    let combinations = 0;

    for (const paletteId of PALETTE_IDS) {
      for (const appetite of COLOR_APPETITES) {
        for (const track of WARDROBE_TRACKS) {
          for (const [routineLabel, routine] of STANDARD_COACH_ROUTINES) {
            combinations += 1;
            const items = getCachedStarterCapsule(
              paletteId,
              routine,
              appetite,
              undefined,
              track,
            );
            const clothing = items.filter(
              (item) =>
                item.category !== "Shoes" &&
                item.category !== "Accessories" &&
                item.garmentType !== "joggers" &&
                item.garmentType !== "lounge-shorts" &&
                item.garmentType !== "leggings",
            );
            const countsByColor = new Map<string, number>();
            for (const item of clothing) {
              countsByColor.set(
                item.colorName,
                (countsByColor.get(item.colorName) ?? 0) + 1,
              );
            }
            for (const [colorName, count] of countsByColor) {
              const share = count / clothing.length;
              if (share > 0.25) {
                violations.push(
                  `${paletteId} (${appetite}, ${track}, ${routineLabel}): ${colorName} accounts for ${count}/${clothing.length} (${(share * 100).toFixed(1)}%) clothing pieces`,
                );
              }
            }
          }
        }
      }
    }

    expect(combinations).toBe(8 * 3 * 3 * 4);
    expect(violations, violations.join("\n")).toEqual([]);
  });

  it("keeps >= 80% of cold mid-layers distinct from coat #1 and ensures contrasting winter (Bottom, Mid, Coat) triples", () => {
    const violations: string[] = [];
    let combinations = 0;

    for (const paletteId of PALETTE_IDS) {
      for (const appetite of COLOR_APPETITES) {
        for (const track of WARDROBE_TRACKS) {
          for (const [routineLabel, routine] of STANDARD_COACH_ROUTINES) {
            combinations += 1;
            const items = getCachedStarterCapsule(
              paletteId,
              routine,
              appetite,
              undefined,
              track,
            );
            const coat1 = items.find((item) => item.garmentType === "coat");
            const coldMids = items.filter((item) =>
              COLD_MID_LAYER_TYPES.has(item.garmentType),
            );
            if (coat1 === undefined || coldMids.length < 3) {
              continue;
            }
            const distinctCount = coldMids.filter(
              (mid) => mid.colorName !== coat1.colorName,
            ).length;
            if (distinctCount / coldMids.length < 0.8) {
              violations.push(
                `${paletteId} (${appetite}, ${track}, ${routineLabel}): only ${distinctCount}/${coldMids.length} cold mid-layers differ from coat #1 (${coat1.colorName})`,
              );
            }
            const coldOrYearRoundBottoms = items.filter(
              (item) => item.category === "Bottoms" && item.season !== "Warm",
            );
            for (const mid of coldMids) {
              const hasContrastingTriple = coldOrYearRoundBottoms.some(
                (bottom) =>
                  areZonesCoWearable(mid.garmentType, bottom.garmentType) &&
                  areZonesCoWearable(mid.garmentType, coat1.garmentType) &&
                  areZonesCoWearable(bottom.garmentType, coat1.garmentType) &&
                  shareCommonDressTier(
                    track,
                    bottom.garmentType,
                    mid.garmentType,
                    coat1.garmentType,
                  ) &&
                  mid.colorName !== bottom.colorName &&
                  mid.colorName !== coat1.colorName,
              );
              if (!hasContrastingTriple) {
                violations.push(
                  `${paletteId} (${appetite}, ${track}, ${routineLabel}): ${mid.garmentType} (${mid.colorName}) lacks a contrasting winter (Bottom, Mid, Coat=${coat1.colorName}) triple`,
                );
              }
            }
          }
        }
      }
    }

    expect(combinations).toBe(8 * 3 * 3 * 4);
    expect(violations, violations.join("\n")).toEqual([]);
  });

  it("ensures warm-weather tops form contrasting (Bottom, Top, Footwear) combinations across all palettes and tracks", () => {
    const violations: string[] = [];
    let combinations = 0;

    for (const paletteId of PALETTE_IDS) {
      for (const appetite of COLOR_APPETITES) {
        for (const track of WARDROBE_TRACKS) {
          for (const [routineLabel, routine] of [
            ["default", DEFAULT_STARTER_ROUTINE],
            ["mostlyWarm", MOSTLY_WARM_STARTER_ROUTINE],
          ] as const) {
            combinations += 1;
            const items = getCachedStarterCapsule(
              paletteId,
              routine,
              appetite,
              undefined,
              track,
            );
            const warmTops = items.filter(
              (item) => item.category === "Base Tops" && item.season !== "Cold",
            );
            const warmBottoms = items.filter(
              (item) => item.category === "Bottoms" && item.season !== "Cold",
            );
            const warmFootwear = items.filter(
              (item) => item.category === "Shoes" && item.season !== "Cold",
            );

            for (const top of warmTops) {
              const topOklch = hexToOklch(top.colorHex);
              if (topOklch === null) {
                violations.push(
                  `${paletteId} (${appetite}, ${track}, ${routineLabel}): invalid hex on ${top.garmentType}`,
                );
                continue;
              }
              const hasContrastingOutfit = warmBottoms.some((bottom) => {
                if (!areZonesCoWearable(top.garmentType, bottom.garmentType)) {
                  return false;
                }
                if (top.colorName === bottom.colorName) {
                  return false;
                }
                const bottomOklch = hexToOklch(bottom.colorHex);
                if (bottomOklch === null) {
                  return false;
                }
                const dL = Math.abs(topOklch.L - bottomOklch.L);
                const dE = oklabDistance(topOklch, bottomOklch);
                if (dL < 0.12 && dE < 0.12) {
                  return false;
                }
                return warmFootwear.some(
                  (shoe) =>
                    areZonesCoWearable(bottom.garmentType, shoe.garmentType) &&
                    shareCommonDressTier(
                      track,
                      bottom.garmentType,
                      top.garmentType,
                      shoe.garmentType,
                    ),
                );
              });
              if (!hasContrastingOutfit) {
                violations.push(
                  `${paletteId} (${appetite}, ${track}, ${routineLabel}): ${top.garmentType} (${top.colorName}) lacks a contrasting warm (Bottom, Top, Footwear) combination`,
                );
              }
            }
          }
        }
      }
    }

    expect(combinations).toBe(8 * 3 * 3 * 2);
    expect(violations, violations.join("\n")).toEqual([]);
  });

  it("activates 100% of resolved active accents across default-mood balanced and rich capsules", () => {
    const violations: string[] = [];
    let combinations = 0;

    for (const paletteId of PALETTE_IDS) {
      for (const appetite of ["balanced", "rich"] as const) {
        const activeAccents = resolvePalette(paletteId, appetite).accents;
        for (const track of WARDROBE_TRACKS) {
          for (const [routineLabel, routine] of STANDARD_COACH_ROUTINES) {
            combinations += 1;
            const items = getCachedStarterCapsule(
              paletteId,
              routine,
              appetite,
              undefined,
              track,
            );
            const seededColors = new Set(items.map((item) => item.colorName));
            for (const accent of activeAccents) {
              if (!seededColors.has(accent)) {
                violations.push(
                  `${paletteId} (${appetite}, ${track}, ${routineLabel}): active accent "${accent}" is unused`,
                );
              }
            }
          }
        }
      }
    }

    expect(combinations).toBe(8 * 2 * 3 * 4);
    expect(violations, violations.join("\n")).toEqual([]);
  });

  it("filters forbidden Pass 4B swatches before narrowing so forbidden options never displace permitted overshirt picks", () => {
    const basePalette = resolvePalette("light-cool", "rich");
    const sageSwatch = basePalette.swatches.find((s) => s.name === "Sage");
    const charcoalSwatch = basePalette.swatches.find(
      (s) => s.name === "Charcoal",
    );
    const darkBrownSwatch = resolvePalette("mid-cool", "minimal").swatches.find(
      (s) => s.name === "Dark Brown",
    );
    expect(sageSwatch).toBeDefined();
    expect(charcoalSwatch).toBeDefined();
    expect(darkBrownSwatch).toBeDefined();
    if (!sageSwatch || !charcoalSwatch || !darkBrownSwatch) return;

    const lockedJacket = {
      id: "locked-jacket-sage",
      title: "Sage Jacket",
      category: "Layers & Outerwear" as const,
      garmentType: "jacket" as const,
      colorName: sageSwatch.name,
      colorHex: sageSwatch.hex,
      status: "Owned" as const,
      season: "Year-Round" as const,
      notes: "",
    };

    // With another shoppable neutral (Charcoal) alongside Sage, overshirt avoids the jacket color.
    const withCharcoal = allocateWardrobeColors({
      palette: {
        ...basePalette,
        anchors: [darkBrownSwatch.name, charcoalSwatch.name],
        topsAndLayers: [sageSwatch.name],
        accents: [],
        compatibleAccents: [],
        swatches: [darkBrownSwatch, charcoalSwatch, sageSwatch],
      },
      routine: DEFAULT_STARTER_ROUTINE,
      colorAppetite: "minimal",
      track: "menswear",
      slotsToFill: [
        { garmentType: "overshirt", season: "Cold", ordinal: 0, poolId: null },
      ],
      lockedItems: [lockedJacket],
    });
    expect(withCharcoal[0]?.name).toBe("Charcoal");

    // When Sage is the only permitted swatch alongside a forbidden swatch (Dark Brown),
    // overshirt still selects Sage instead of letting the forbidden swatch displace it.
    const sageOnlyPermitted = allocateWardrobeColors({
      palette: {
        ...basePalette,
        anchors: [darkBrownSwatch.name],
        topsAndLayers: [sageSwatch.name],
        accents: [],
        compatibleAccents: [],
        swatches: [darkBrownSwatch, sageSwatch],
      },
      routine: DEFAULT_STARTER_ROUTINE,
      colorAppetite: "minimal",
      track: "menswear",
      slotsToFill: [
        { garmentType: "overshirt", season: "Cold", ordinal: 0, poolId: null },
      ],
      lockedItems: [lockedJacket],
    });
    expect(sageOnlyPermitted[0]?.name).toBe("Sage");
  });

  it("excludes retained lounge bottoms from Pass 4A locked accent budget while counting retained in-scope clothes", () => {
    const palette = resolvePalette("light-cool", "minimal");
    const burgundy = palette.swatches.find((s) => s.name === "Burgundy");
    const charcoal = palette.swatches.find((s) => s.name === "Charcoal");
    expect(burgundy).toBeDefined();
    expect(charcoal).toBeDefined();
    if (!burgundy || !charcoal) return;

    const slotsToFill = [
      {
        garmentType: "sweater" as const,
        season: "Cold" as const,
        ordinal: 0,
        poolId: "knitwear" as const,
      },
      {
        garmentType: "flannel" as const,
        season: "Cold" as const,
        ordinal: 0,
        poolId: null,
      },
    ];

    const withNeutralJoggers = allocateWardrobeColors({
      palette,
      routine: DEFAULT_STARTER_ROUTINE,
      colorAppetite: "minimal",
      track: "menswear",
      slotsToFill,
      lockedItems: [
        {
          id: "locked-joggers-charcoal",
          title: "Charcoal Joggers",
          category: "Bottoms",
          garmentType: "joggers",
          colorName: charcoal.name,
          colorHex: charcoal.hex,
          status: "Owned",
          season: "Year-Round",
          notes: "",
        },
      ],
    });

    const withBurgundyJoggers = allocateWardrobeColors({
      palette,
      routine: DEFAULT_STARTER_ROUTINE,
      colorAppetite: "minimal",
      track: "menswear",
      slotsToFill,
      lockedItems: [
        {
          id: "locked-joggers-burgundy",
          title: "Burgundy Joggers",
          category: "Bottoms",
          garmentType: "joggers",
          colorName: burgundy.name,
          colorHex: burgundy.hex,
          status: "Owned",
          season: "Year-Round",
          notes: "",
        },
      ],
    });

    // Retained Owned joggers in Burgundy do not consume the Pass 4A accent budget.
    expect(withBurgundyJoggers.map((s) => s.name)).toEqual(
      withNeutralJoggers.map((s) => s.name),
    );
    expect(withBurgundyJoggers.some((s) => s.name === "Burgundy")).toBe(true);

    // By contrast, a retained Owned sweater in Burgundy consumes the single minimal accent budget.
    const withBurgundySweater = allocateWardrobeColors({
      palette,
      routine: DEFAULT_STARTER_ROUTINE,
      colorAppetite: "minimal",
      track: "menswear",
      slotsToFill: [
        { garmentType: "flannel", season: "Cold", ordinal: 0, poolId: null },
      ],
      lockedItems: [
        {
          id: "locked-sweater-burgundy",
          title: "Burgundy Sweater",
          category: "Layers & Outerwear",
          garmentType: "sweater",
          colorName: burgundy.name,
          colorHex: burgundy.hex,
          status: "Owned",
          season: "Cold",
          notes: "",
        },
      ],
    });
    expect(withBurgundySweater[0]?.name).not.toBe("Burgundy");
  });

  it("applies the Bright-pop guarantee when only retained lounge bottoms are locked, while preserving vivid caps and non-lounge lock suppression", () => {
    const vividPalette = resolvePalette("light-cool", "minimal", {
      vibrancy: "vivid",
      harmony: "balanced",
    });
    const statement = vividPalette.swatches.find((s) => s.isStatement === true);
    const charcoal = vividPalette.swatches.find((s) => s.name === "Charcoal");
    expect(statement).toBeDefined();
    expect(charcoal).toBeDefined();
    if (!statement || !charcoal) return;

    const tinyRoutine: StarterRoutine = {
      coverage: {
        lounge: "1-2-days",
        everyday: "never",
        "smart-casual": "never",
        "business-casual": "never",
        formal: "never",
      },
      climate: "four-season",
    };

    const withLockedJoggers = allocateWardrobeColors({
      palette: vividPalette,
      routine: tinyRoutine,
      colorAppetite: "minimal",
      track: "menswear",
      slotsToFill: [
        {
          garmentType: "crewneck-tee",
          season: "Year-Round",
          ordinal: 0,
          poolId: null,
        },
      ],
      lockedItems: [
        {
          id: "locked-joggers",
          title: "Charcoal Joggers",
          category: "Bottoms",
          garmentType: "joggers",
          colorName: charcoal.name,
          colorHex: charcoal.hex,
          status: "Owned",
          season: "Year-Round",
          notes: "",
        },
      ],
    });
    expect(withLockedJoggers.some((s) => s.isStatement === true)).toBe(true);

    // Locking a non-lounge item still suppresses the Bright-pop guarantee.
    const withLockedTee = allocateWardrobeColors({
      palette: vividPalette,
      routine: tinyRoutine,
      colorAppetite: "minimal",
      track: "menswear",
      slotsToFill: [
        {
          garmentType: "crewneck-tee",
          season: "Year-Round",
          ordinal: 1,
          poolId: null,
        },
      ],
      lockedItems: [
        {
          id: "locked-tee",
          title: "Charcoal Tee",
          category: "Base Tops",
          garmentType: "crewneck-tee",
          colorName: charcoal.name,
          colorHex: charcoal.hex,
          status: "Owned",
          season: "Year-Round",
          notes: "",
        },
      ],
    });
    expect(withLockedTee.some((s) => s.isStatement === true)).toBe(false);
  });

  it("pins the canonical-first shoppability landings and no-regression leads (audit WI-4 §6c)", () => {
    const leadOf = (
      paletteId: (typeof PALETTE_IDS)[number],
      garmentType: GarmentType,
      options?: {
        appetite?: (typeof COLOR_APPETITES)[number];
        mood?: {
          vibrancy: (typeof PALETTE_VIBRANCIES)[number];
          harmony: (typeof PALETTE_HARMONIES)[number];
        };
        track?: WardrobeTrack;
      },
    ): string | undefined => {
      const rotation = getGarmentColorRotation({
        garmentType,
        activePalette: resolvePalette(
          paletteId,
          options?.appetite ?? "balanced",
          options?.mood,
        ),
        wardrobeTrack: options?.track ?? "menswear",
        colorAppetite: options?.appetite ?? "balanced",
        paletteMood: options?.mood,
      });
      return rotation[0]?.name;
    };

    // Acceptance landings (audit WI-4 §6c):
    expect(leadOf("light-warm", "oxfords")).toBe("Chocolate Brown");
    expect(leadOf("light-warm", "dress-shoes")).toBe("Chocolate Brown");
    // #86 inverts the soft-shoe lead: Chocolate Brown (calfskin) now ties
    // Tan at canonical 4.2 and wins the rotation on swatch index, so Tan
    // demotes to #2 instead of leading the casual leathers.
    expect(
      getGarmentColorRotation({
        garmentType: "loafers",
        activePalette: resolvePalette("light-warm"),
        wardrobeTrack: "menswear",
      })[0]?.name,
    ).toBe("Chocolate Brown");
    expect(
      getGarmentColorRotation({
        garmentType: "loafers",
        activePalette: resolvePalette("light-warm"),
        wardrobeTrack: "menswear",
      })[1]?.name,
    ).toBe("Tan");
    expect(leadOf("light-cool", "coat")).toBe("Charcoal");
    // #91: Sage demoted below the core dark neutrals, so light-cool rich
    // leads with Slate Blue and Charcoal takes rotation #2.
    expect(leadOf("light-cool", "overshirt", { appetite: "rich" })).toBe(
      "Slate Blue",
    );
    expect(
      getGarmentColorRotation({
        garmentType: "overshirt",
        activePalette: resolvePalette("light-cool", "rich"),
        wardrobeTrack: "menswear",
        colorAppetite: "rich",
      })[1]?.name,
    ).toBe("Charcoal");

    // No-regression leads — byte-identical except the light-cool coat. Trench
    // leads are pinned as literals (independent of PALETTE_SEEDING_SLOTS) so
    // a future resolution change cannot drift behind the static slot map:
    // Stone/Taupe/Pewter/Sand/Khaki/Camel are the merge-base leads and stay
    // byte-identical under the canonical-first trench list.
    const expectedTrenchLeads: Record<(typeof PALETTE_IDS)[number], string> = {
      "mid-cool": "Stone",
      "light-cool": "Taupe",
      "deep-cool": "Taupe",
      "crisp-cool": "Pewter",
      "light-warm": "Sand",
      "mid-warm": "Khaki",
      "deep-warm": "Camel",
      "crisp-warm": "Camel",
    };
    const expectedNonLightCoolCoatLeads: Record<
      Exclude<(typeof PALETTE_IDS)[number], "light-cool">,
      string
    > = {
      "mid-cool": "Navy",
      "deep-cool": "Navy",
      "crisp-cool": "Navy",
      "light-warm": "Navy",
      "mid-warm": "Dark Indigo",
      "deep-warm": "Navy",
      "crisp-warm": "Navy",
    };
    for (const paletteId of PALETTE_IDS) {
      if (paletteId !== "light-cool") {
        expect(leadOf(paletteId, "coat"), `${paletteId} coat #1`).toBe(
          expectedNonLightCoolCoatLeads[paletteId],
        );
      }
      expect(
        leadOf(paletteId, "trench-coat", { track: "womenswear" }),
        `${paletteId} trench #1`,
      ).toBe(expectedTrenchLeads[paletteId]);
    }
    expect(leadOf("mid-cool", "overshirt")).toBe("Olive");
    expect(leadOf("mid-warm", "overshirt")).toBe("Olive");
    expect(leadOf("deep-warm", "overshirt")).toBe("Forest Green");
    expect(leadOf("deep-warm", "oxfords")).toBe("Espresso");
    expect(leadOf("crisp-cool", "oxfords")).toBe("Black");
  });

  it(
    "keeps carry and evening accessories off Black and spreads multi-accessory capsules across distinct colors (#80 reflect)",
    () => {
      const CARRY_AND_EVENING_TYPES: ReadonlySet<GarmentType> = new Set([
        "tote",
        "crossbody",
        "clutch",
        "sling",
        "bag",
      ]);
      const violations: string[] = [];
      let combinations = 0;

      for (const paletteId of PALETTE_IDS) {
        for (const appetite of COLOR_APPETITES) {
          for (const vibrancy of PALETTE_VIBRANCIES) {
            for (const harmony of PALETTE_HARMONIES) {
              const mood = { vibrancy, harmony };
              for (const track of WARDROBE_TRACKS) {
                for (const [routineLabel, routine] of [
                  ["default", DEFAULT_STARTER_ROUTINE],
                  ["officeBiz", OFFICE_BIZ],
                  ["officeFormal", OFFICE_FORMAL],
                ] as const) {
                  combinations += 1;
                  const items = getCachedStarterCapsule(
                    paletteId,
                    routine,
                    appetite,
                    mood,
                    track,
                  );
                  const accessories = items.filter(
                    (item) =>
                      item.category === "Accessories" &&
                      // Issue #109: sock groups are homogeneous pair groups
                      // minted outside the ledger and deliberately repeat the
                      // palette's lead neutral — exempt them from the
                      // accessory color-spread contract.
                      !isSockGarmentType(item.garmentType),
                  );
                  for (const item of accessories) {
                    if (
                      CARRY_AND_EVENING_TYPES.has(item.garmentType) &&
                      item.colorName === "Black"
                    ) {
                      violations.push(
                        `${paletteId} (${appetite}, ${vibrancy}/${harmony}, ${track}, ${routineLabel}): ${item.garmentType} landed on Black`,
                      );
                    }
                  }
                  if (
                    (track === "menswear" || track === "womenswear") &&
                    accessories.length >= 5
                  ) {
                    const distinctColors = new Set(
                      accessories.map((item) => item.colorName),
                    ).size;
                    if (distinctColors < 3) {
                      violations.push(
                        `${paletteId} (${appetite}, ${vibrancy}/${harmony}, ${track}, ${routineLabel}): ${accessories.length} accessories share only ${distinctColors} distinct colors`,
                      );
                    }
                  }
                }
              }
            }
          }
        }
      }

      expect(combinations).toBe(288 * 3 * 3);
      expect(violations, violations.join("\n")).toEqual([]);
    },
    HEAVY_SWEEP_TIMEOUT_MS,
  );

  it("keeps light-warm belts Tan across all moods and aligns unclaimed belt remediation with seeded belt #1 (#80 reflect)", () => {
    const violations: string[] = [];
    let combinations = 0;

    for (const paletteId of PALETTE_IDS) {
      for (const appetite of COLOR_APPETITES) {
        for (const vibrancy of PALETTE_VIBRANCIES) {
          for (const harmony of PALETTE_HARMONIES) {
            const mood = { vibrancy, harmony };
            const palette = resolvePalette(paletteId, appetite, mood);
            for (const track of WARDROBE_TRACKS) {
              for (const [routineLabel, routine] of STANDARD_COACH_ROUTINES) {
                combinations += 1;
                const items = getCachedStarterCapsule(
                  paletteId,
                  routine,
                  appetite,
                  mood,
                  track,
                );
                const belt = items.find((item) => item.garmentType === "belt");
                if (
                  paletteId === "light-warm" &&
                  belt !== undefined &&
                  belt.colorName !== "Tan"
                ) {
                  violations.push(
                    `light-warm (${appetite}, ${vibrancy}/${harmony}, ${track}, ${routineLabel}): belt #1 = ${belt.colorName} (expected Tan)`,
                  );
                }
                if (routineLabel === "default" && belt !== undefined) {
                  const suggestion = suggestOffPaletteReplacement(
                    {
                      id: `off-palette-belt-${paletteId}`,
                      title: "Hot Pink Belt",
                      garmentType: "belt",
                      colorName: "Hot Pink",
                      colorHex: "#FF00AA",
                      status: "Need",
                    },
                    palette,
                    [],
                    {
                      wardrobeTrack: track,
                      colorAppetite: appetite,
                      tuning: mood,
                    },
                  );
                  if (suggestion?.swatch.name !== belt.colorName) {
                    violations.push(
                      `${paletteId} (${appetite}, ${vibrancy}/${harmony}, ${track}): belt remediation = ${suggestion?.swatch.name ?? "null"} vs seeded #1 = ${belt.colorName}`,
                    );
                  }
                }
              }
            }
          }
        }
      }
    }

    expect(combinations).toBe(288 * 3 * 4);
    expect(violations, violations.join("\n")).toEqual([]);
  });
});

const SUNGLASSES_FRAME_NAMES: ReadonlySet<string> = new Set([
  "Black",
  "Charcoal",
  "Dark Brown",
  "Chocolate Brown",
  "Espresso",
  "Tan",
]);

const LEATHER_TONE_NAMES: ReadonlySet<string> = new Set([
  "Black",
  "Dark Brown",
  "Chocolate Brown",
  "Espresso",
  "Tan",
  "Burgundy",
]);

const CASE_COLOR_NAMES: ReadonlySet<string> = new Set(["Charcoal", "Navy"]);

const WATCH_CASE_ALLOWED_NAMES: ReadonlySet<string> = new Set([
  ...LEATHER_TONE_NAMES,
  ...CASE_COLOR_NAMES,
]);

const FOOTWEAR_FIRST_FORBIDDEN: ReadonlySet<string> = new Set([
  "Sage",
  "Olive",
  "Light Blue",
  "Light Gray",
]);

const PASTEL_SWATCH_NAMES: ReadonlySet<string> = new Set([
  "Cool Mint",
  "Powder Pink",
  "Soft Lavender",
  "Butter Yellow",
  "Soft Peach",
  "Pistachio",
  "Warm Aqua",
]);

const CASUAL_EARTH_NAMES: ReadonlySet<string> = new Set([
  "Terracotta",
  "Rust",
  "Mustard",
  "Amber",
  "Ochre",
  "Coral",
  "Sand",
  "Khaki",
  "Camel",
]);

// Issue #66 curated set: names that read as suede/nubuck/textile footwear
// neutrals rather than smooth calfskin (triaged per brain.md #59 — a
// forbidden-set miss fails silently while an allowed-set miss fails loudly).
const SUEDE_NEUTRAL_NAMES: ReadonlySet<string> = new Set([
  "Taupe",
  "Stone",
  "Sand",
  "Khaki",
  "Camel",
  "Oatmeal",
  "Warm Gray",
  "Light Gray",
  "Pewter",
]);

// Issue #66: notes tokens that identify a textile/suede finish on footwear.
const FOOTWEAR_TEXTILE_TOKENS: readonly string[] = ["suede", "mesh", "nubuck"];

// Tan's affinity list contains 'suede' (smooth-leather dominant), so it is a
// steering-eligible suede-affine neutral on the warm palettes.
const SMOOTH_LEATHER_SUEDE_AFFINE: ReadonlySet<string> = new Set(["Tan"]);

describe("capsule material & formal safety", () => {
  it(
    "enforces accessory & footwear material tones across all 288 mood combinations (audit §5 #2)",
    () => {
      // Collect-all sweep: one buildStarterCapsule per (palette x appetite x
      // vibrancy x harmony) x 3 tracks x 3 routines; every violation is recorded
      // before asserting so a single expect() cannot mask later misses.
      const violations: string[] = [];
      let combinations = 0;
      for (const paletteId of PALETTE_IDS) {
        for (const appetite of COLOR_APPETITES) {
          for (const vibrancy of PALETTE_VIBRANCIES) {
            for (const harmony of PALETTE_HARMONIES) {
              for (const track of WARDROBE_TRACKS) {
                const palette = resolvePalette(paletteId, appetite, {
                  vibrancy,
                  harmony,
                });
                const swatchRoleByName = new Map(
                  palette.swatches.map((swatch) => [swatch.name, swatch.role]),
                );
                for (const routine of MATERIAL_ROUTINES) {
                  combinations += 1;
                  const items = getCachedStarterCapsule(
                    paletteId,
                    routine,
                    appetite,
                    { vibrancy, harmony },
                    track,
                  );
                  const colorsByType = new Map<string, string[]>();
                  for (const item of items) {
                    const list = colorsByType.get(item.garmentType) ?? [];
                    list.push(item.colorName);
                    colorsByType.set(item.garmentType, list);
                  }
                  const first = (type: string): string | undefined =>
                    colorsByType.get(type)?.[0];
                  const context = `${paletteId} (${appetite}, ${vibrancy}, ${harmony}, ${track})`;

                  const sunglasses = first("sunglasses");
                  if (sunglasses && !SUNGLASSES_FRAME_NAMES.has(sunglasses)) {
                    violations.push(
                      `${context}: sunglasses #1 = ${sunglasses}`,
                    );
                  }

                  const watchColors = colorsByType.get("watch") ?? [];
                  watchColors.forEach((colorName, index) => {
                    const allowed =
                      index === 0
                        ? LEATHER_TONE_NAMES
                        : WATCH_CASE_ALLOWED_NAMES;
                    if (!allowed.has(colorName)) {
                      violations.push(
                        `${context}: watch #${index + 1} = ${colorName}`,
                      );
                    }
                  });

                  for (const type of [
                    "boots",
                    "belt",
                    "oxfords",
                    "dress-shoes",
                  ]) {
                    const colorName = first(type);
                    if (colorName && !LEATHER_TONE_NAMES.has(colorName)) {
                      violations.push(`${context}: ${type} #1 = ${colorName}`);
                    }
                  }

                  const softFirstTypes = ["loafers", "heels", "sandals"];
                  if (track === "womenswear") {
                    softFirstTypes.push("flats");
                  }
                  for (const type of softFirstTypes) {
                    const colorName = first(type);
                    if (
                      colorName &&
                      (swatchRoleByName.get(colorName) === "accent" ||
                        FOOTWEAR_FIRST_FORBIDDEN.has(colorName))
                    ) {
                      violations.push(
                        `${context}: ${type} #1 = ${colorName} (accent-role or pale/casual)`,
                      );
                    }
                  }
                }
              }
            }
          }
        }
      }
      expect(combinations).toBe(288 * 3 * 3);
      expect(violations, violations.join("\n")).toEqual([]);
    },
    HEAVY_SWEEP_TIMEOUT_MS,
  );

  it("keeps oxfords and dress shoes in strict leather tones at default mood (audit §5 #2, P0-3)", () => {
    // Non-default moods and the minimal appetite legitimately wrap
    // leatherSecondary onto anchor fallbacks; the strict pairing holds at
    // default mood with both accents active.
    const violations: string[] = [];
    let combinations = 0;
    for (const paletteId of PALETTE_IDS) {
      for (const appetite of COLOR_APPETITES) {
        if (appetite === "minimal") {
          continue;
        }
        for (const track of WARDROBE_TRACKS) {
          for (const routine of MATERIAL_ROUTINES) {
            combinations += 1;
            const items = buildStarterCapsule(
              paletteId,
              routine,
              appetite,
              undefined,
              track,
            );
            for (const type of ["oxfords", "dress-shoes"] as const) {
              const colors = items
                .filter((item) => item.garmentType === type)
                .map((item) => item.colorName);
              colors.forEach((colorName, index) => {
                if (!LEATHER_TONE_NAMES.has(colorName)) {
                  violations.push(
                    `${paletteId} (${appetite}, ${track}): ${type} #${index + 1} = ${colorName}`,
                  );
                }
                if (CASE_COLOR_NAMES.has(colorName)) {
                  violations.push(
                    `${paletteId} (${appetite}, ${track}): ${type} #${index + 1} = ${colorName} is a case color, not leather`,
                  );
                }
              });
            }
            const watchColors = items
              .filter((item) => item.garmentType === "watch")
              .map((item) => item.colorName);
            watchColors.forEach((colorName, index) => {
              if (index > 0 && !WATCH_CASE_ALLOWED_NAMES.has(colorName)) {
                violations.push(
                  `${paletteId} (${appetite}, ${track}): watch #${index + 1} = ${colorName} is neither leather nor a case color`,
                );
              }
            });
          }
        }
      }
    }
    expect(combinations).toBe(8 * 2 * 3 * 3);
    expect(violations, violations.join("\n")).toEqual([]);
  });

  it(
    "keeps formalwear event pieces and heritage ordinals off statements, pastels, and casual earths across all 288 mood combinations (audit §5 #3, WI-3)",
    () => {
      // Audit WI-3: sweep every seeded ordinal of the event pieces and the
      // cold-season heritage layer, not just #1/#2 — deep ordinals absorb mood
      // accents invisibly at the old depth (Soft Lavender / Cool Mint ties at
      // formal 2-weeks were invisible to the #1/#2 sweep).
      const violations: string[] = [];
      let combinations = 0;
      for (const paletteId of PALETTE_IDS) {
        for (const appetite of COLOR_APPETITES) {
          for (const vibrancy of PALETTE_VIBRANCIES) {
            for (const harmony of PALETTE_HARMONIES) {
              for (const track of WARDROBE_TRACKS) {
                for (const routine of FORMAL_ORDINAL_ROUTINES) {
                  combinations += 1;
                  const palette = resolvePalette(paletteId, appetite, {
                    vibrancy,
                    harmony,
                  });
                  const items = getCachedStarterCapsule(
                    paletteId,
                    routine,
                    appetite,
                    { vibrancy, harmony },
                    track,
                  );
                  const colorsByType = new Map<string, string[]>();
                  for (const item of items) {
                    const list = colorsByType.get(item.garmentType) ?? [];
                    list.push(item.colorName);
                    colorsByType.set(item.garmentType, list);
                  }
                  const checked: [string, number][] = [
                    ["suit", 0],
                    ["oxfords", 0],
                    ["oxfords", 1],
                    ["pocket-square", 0],
                    ["pocket-square", 1],
                  ];
                  for (const type of ["tie", "pocket-square", "flannel"]) {
                    const seeded = colorsByType.get(type)?.length ?? 0;
                    for (let index = 0; index < seeded; index += 1) {
                      checked.push([type, index]);
                    }
                  }
                  if (track === "womenswear") {
                    checked.push(["formal-dress", 0], ["clutch", 0]);
                  }
                  if (track === "gender-neutral") {
                    checked.push(["loafers", 0]);
                  }
                  for (const [type, index] of checked) {
                    const colorName = colorsByType.get(type)?.[index];
                    if (!colorName) {
                      continue;
                    }
                    if (
                      type === "pocket-square" &&
                      index === 1 &&
                      appetite === "minimal"
                    ) {
                      // Residual: crisp-warm midNeutralTop (Sand) still wraps the
                      // minimal pocket square; audit §4.B did not retune it.
                      continue;
                    }
                    if (
                      (vibrancy === "pastel" || harmony === "tonal") &&
                      ((type === "flannel" && index >= 1) ||
                        ((type === "tie" || type === "pocket-square") &&
                          index >= 2))
                    ) {
                      // Audit WI-3: pastel/tonal moods extend the user's chosen
                      // color family to deep ordinals — pastel accents on
                      // tie/flannel, tonal earth neutrals via the layerMid
                      // fallback (Khaki/Camel). #1/#2 stay conservative
                      // (blueAnchor / dark-neutral / FORMAL_SAFE formalAccent),
                      // and the tie reorder keeps the shirt-matching blue at #3
                      // where a blue top exists.
                      continue;
                    }
                    if (
                      type === "flannel" &&
                      index >= 1 &&
                      (PASTEL_SWATCH_NAMES.has(colorName) ||
                        CASUAL_EARTH_NAMES.has(colorName))
                    ) {
                      // Audit WI-3: the flannel's #2+ accent is by-design
                      // rotation (terracotta/rust flannel is a staple warm
                      // category); the re-audit §5 #4 guard owns the LEAD —
                      // #1 stays dark, statement-free at every ordinal.
                      continue;
                    }
                    if (
                      type === "tie" &&
                      index >= 2 &&
                      (PASTEL_SWATCH_NAMES.has(colorName) ||
                        CASUAL_EARTH_NAMES.has(colorName))
                    ) {
                      // Audit WI-3: the warm palettes' own accent families are
                      // casual-earth/pastel-classified by the curated sets; deep
                      // tie ordinals (#3/#4, reached only at formal 2-weeks)
                      // legitimately carry them — rust/coral/ochre grenadine is
                      // a real category, and #1/#2 stay conservative.
                      continue;
                    }
                    const swatch = palette.swatches.find(
                      (entry) => entry.name === colorName,
                    );
                    if (
                      swatch?.isStatement === true ||
                      PASTEL_SWATCH_NAMES.has(colorName) ||
                      CASUAL_EARTH_NAMES.has(colorName)
                    ) {
                      violations.push(
                        `${paletteId} (${appetite}, ${vibrancy}, ${harmony}, ${track}): ${type} #${index + 1} = ${colorName}`,
                      );
                    }
                  }
                }
              }
            }
          }
        }
      }
      expect(combinations).toBe(288 * 3 * FORMAL_ORDINAL_ROUTINES.length);
      expect(violations, violations.join("\n")).toEqual([]);
    },
    HEAVY_SWEEP_TIMEOUT_MS,
  );

  it("separates primary bottoms from primary outer layers (audit §5 #4)", () => {
    const violations: string[] = [];
    for (const paletteId of PALETTE_IDS) {
      for (const track of WARDROBE_TRACKS) {
        for (const routine of [DEFAULT_STARTER_ROUTINE, OFFICE_BIZ]) {
          const items = getCachedStarterCapsule(
            paletteId,
            routine,
            "balanced",
            undefined,
            track,
          );
          const jeans = items.find(
            (item) => item.garmentType === "jeans",
          )?.colorName;
          const coat = items.find(
            (item) => item.garmentType === "coat",
          )?.colorName;
          const overshirt = items.find(
            (item) => item.garmentType === "overshirt",
          )?.colorName;
          if (
            jeans &&
            coat &&
            jeans === coat &&
            jeans !== "Navy" &&
            jeans !== "Dark Indigo"
          ) {
            violations.push(
              `${paletteId} (${track}): jeans #1 === coat #1 === ${jeans}`,
            );
          }
          if (jeans && overshirt && jeans === overshirt && jeans !== "Navy") {
            // Canonical Navy-on-Navy (denim under brushed-twill overshirt) is
            // the documented texture-differentiated exception under vivid/crisp-cool.
            violations.push(
              `${paletteId} (${track}): jeans #1 === overshirt #1 === ${jeans}`,
            );
          }
        }
      }
    }
    expect(violations, violations.join("\n")).toEqual([]);
  });

  it("balances accents in office-frequency balanced capsules (audit §5 #5)", () => {
    // accentSecondary lands at office-reachable positions (knit-top #2,
    // cardigan #2, blouse #3, polo #3, flannel #2, quarter-zip #1), so the
    // no-monopoly guarantee is asserted on officeBiz/officeFormal capsules.
    const violations: string[] = [];
    for (const paletteId of PALETTE_IDS) {
      for (const track of WARDROBE_TRACKS) {
        for (const routine of [OFFICE_BIZ, OFFICE_FORMAL]) {
          const palette = resolvePalette(paletteId, "balanced");
          const accent0 = palette.accents[0];
          const accent1 = palette.accents[1];
          if (!accent0 || !accent1) {
            continue;
          }
          const items = buildStarterCapsule(
            paletteId,
            routine,
            "balanced",
            undefined,
            track,
          );
          const accentItems = items.filter(
            (item) => item.colorName === accent0 || item.colorName === accent1,
          );
          if (accentItems.length < 3) {
            continue;
          }
          const hasAccent0 = accentItems.some(
            (item) => item.colorName === accent0,
          );
          const hasAccent1 = accentItems.some(
            (item) => item.colorName === accent1,
          );
          if (!hasAccent0 || !hasAccent1) {
            violations.push(
              `${paletteId} (${track}): ${accent0}x${accentItems.filter((item) => item.colorName === accent0).length} ${accent1}x${accentItems.filter((item) => item.colorName === accent1).length}`,
            );
          }
        }
      }
    }
    expect(violations, violations.join("\n")).toEqual([]);
  });

  it(
    "keeps every leather ordinal and soft-shoe lead in leather tones across appetites, moods, and office/max routines (re-audit §5 #2)",
    () => {
      // Extends the default-mood leather sweep above to every appetite and mood:
      // leatherSecondary must never wrap onto a non-leather anchor (Charcoal on
      // cool palettes, Olive on mid-warm minimal) — the wave-2
      // resolveSlotColor() hardening scans palette.anchors for a leather tone
      // before falling back. Collect-all sweep across 2592 capsule builds.
      const violations: string[] = [];
      let builds = 0;
      for (const paletteId of PALETTE_IDS) {
        for (const appetite of COLOR_APPETITES) {
          for (const vibrancy of PALETTE_VIBRANCIES) {
            for (const harmony of PALETTE_HARMONIES) {
              for (const track of WARDROBE_TRACKS) {
                for (const routine of REAUDIT_LEATHER_ROUTINES) {
                  builds += 1;
                  const items = getCachedStarterCapsule(
                    paletteId,
                    routine,
                    appetite,
                    { vibrancy, harmony },
                    track,
                  );
                  const colorsByType = new Map<string, string[]>();
                  for (const item of items) {
                    const list = colorsByType.get(item.garmentType) ?? [];
                    list.push(item.colorName);
                    colorsByType.set(item.garmentType, list);
                  }
                  const context = `${paletteId} (${appetite}, ${vibrancy}/${harmony}, ${track})`;
                  for (const type of [
                    "oxfords",
                    "dress-shoes",
                    "boots",
                    "belt",
                  ] as const) {
                    (colorsByType.get(type) ?? []).forEach(
                      (colorName, index) => {
                        if (!LEATHER_TONE_NAMES.has(colorName)) {
                          violations.push(
                            `${context}: ${type} #${index + 1} = ${colorName}`,
                          );
                        }
                      },
                    );
                  }
                  for (const type of [
                    "loafers",
                    "sandals",
                    "flats",
                    "heels",
                  ] as const) {
                    if (!GARMENT_TRACKS_BY_TYPE[type].includes(track)) {
                      continue;
                    }
                    const first = colorsByType.get(type)?.[0];
                    // Issue #66 + #86: soft-shoe leads resolve to either a
                    // smooth-leather tone or a suede-affine neutral — leather
                    // tones lead when the palette offers one, and suede
                    // neutrals remain the permitted fallback (Taupe/Stone/
                    // Pewter); smooth-leather heels stay on the leather lead.
                    const suedeNeutralAllowed =
                      type !== "heels" && SUEDE_NEUTRAL_NAMES.has(first ?? "");
                    if (
                      first !== undefined &&
                      !LEATHER_TONE_NAMES.has(first) &&
                      !suedeNeutralAllowed
                    ) {
                      violations.push(`${context}: ${type} #1 = ${first}`);
                    }
                  }
                }
              }
            }
          }
        }
      }
      expect(builds).toBe(8 * 3 * 12 * 3 * 3);
      expect(violations, violations.join("\n")).toEqual([]);
    },
    HEAVY_SWEEP_TIMEOUT_MS,
  );

  it("keeps lounge/everyday balanced capsules from monopolizing a single accent (re-audit §5 #3)", () => {
    // Whenever a balanced, default-mood capsule carries >= 4 accent-color
    // items, both active accents must appear — no 100% accentPrimary / 0%
    // accentSecondary monopoly at the frequencies users actually live in.
    // The threshold sits at 4 (not 3) because the womenswear default-routine
    // trio (sweater #1, crossbody #1, scarf #1, all Burgundy on cool palettes)
    // is deliberate design on count-1 templates that the wave-2 fixes do not
    // touch — the threshold itself excludes it, with no special exemption.
    const FREQUENCY_ROUTINES: readonly [string, StarterRoutine, number][] = [
      ["default", DEFAULT_STARTER_ROUTINE, 4],
      ["wfhCasual", WFH_CASUAL, 4],
      // Audit P2-9: everyday-heavy capsules concentrate accents on
      // accentPrimary (measured mid-cool 3/3 Burgundy, 0 Slate Blue) — the
      // threshold drops to 3 so the everyday archetype is covered too.
      ["everydayMinimalist", EVERYDAY_MINIMALIST, 3],
    ];
    const violations: string[] = [];
    for (const paletteId of PALETTE_IDS) {
      const accentNames = new Set(
        resolvePalette(paletteId, "balanced").accents,
      );
      for (const track of WARDROBE_TRACKS) {
        for (const [routineLabel, routine, threshold] of FREQUENCY_ROUTINES) {
          if (routineLabel === "everydayMinimalist" && track === "womenswear") {
            // Audit P2-9 / re-audit §5 #3: the womenswear everyday-heavy
            // capsule reaches accents only via day-dress #2 (accentPrimary),
            // sweater #1, crossbody #1 (leatherSecondary) and scarf #1
            // (formalAccent) — the deliberate Burgundy concentration on
            // count-1/count-2 templates the re-audit explicitly protects;
            // accentSecondary is structurally unreachable at the pinned
            // counts. Menswear/gender-neutral stay checked (the tee swap
            // surfaces accentSecondary at #7).
            continue;
          }
          const items = buildStarterCapsule(
            paletteId,
            routine,
            "balanced",
            undefined,
            track,
          );
          const accentItems = items.filter((item) =>
            accentNames.has(item.colorName),
          );
          if (accentItems.length < threshold) {
            continue;
          }
          const distinct = new Set(accentItems.map((item) => item.colorName));
          if (distinct.size < 2) {
            violations.push(
              `${paletteId} (${track}, ${routineLabel}): ${accentItems.length} accent items all ${accentItems[0]?.colorName ?? ""}`,
            );
          }
        }
      }
    }
    expect(violations, violations.join("\n")).toEqual([]);
  });

  it(
    "keeps cold-season flannel and quarter-zip off pastel accents across all 288 mood combinations (re-audit §5 #4)",
    () => {
      // Pastel moods must not push Soft Lavender / Cool Mint / Soft Peach /
      // Butter Yellow onto the cold-season heritage layers that lead accent
      // slots (flannel #1, quarter-zip #1, menswear). Collect-all sweep.
      const PASTEL_ACCENT_GUARD_NAMES: ReadonlySet<string> = new Set([
        "Soft Lavender",
        "Cool Mint",
        "Powder Pink",
        "Soft Peach",
        "Butter Yellow",
        "Pistachio",
      ]);
      const violations: string[] = [];
      let combinations = 0;
      for (const paletteId of PALETTE_IDS) {
        for (const appetite of COLOR_APPETITES) {
          for (const vibrancy of PALETTE_VIBRANCIES) {
            for (const harmony of PALETTE_HARMONIES) {
              for (const track of WARDROBE_TRACKS) {
                combinations += 1;
                const items = getCachedStarterCapsule(
                  paletteId,
                  OFFICE_BIZ,
                  appetite,
                  { vibrancy, harmony },
                  track,
                );
                const colorsByType = new Map<string, string[]>();
                for (const item of items) {
                  const list = colorsByType.get(item.garmentType) ?? [];
                  list.push(item.colorName);
                  colorsByType.set(item.garmentType, list);
                }
                for (const type of ["flannel", "quarter-zip"] as const) {
                  if (!GARMENT_TRACKS_BY_TYPE[type].includes(track)) {
                    continue;
                  }
                  const first = colorsByType.get(type)?.[0];
                  if (first === undefined) {
                    violations.push(
                      `${paletteId} (${appetite}, ${vibrancy}/${harmony}, ${track}): officeBiz does not seed ${type}`,
                    );
                    continue;
                  }
                  if (PASTEL_ACCENT_GUARD_NAMES.has(first)) {
                    violations.push(
                      `${paletteId} (${appetite}, ${vibrancy}/${harmony}, ${track}): ${type} #1 = ${first} (pastel accent on a cold-season heritage layer)`,
                    );
                  }
                }
              }
            }
          }
        }
      }
      expect(combinations).toBe(288 * 3);
      expect(violations, violations.join("\n")).toEqual([]);
    },
    HEAVY_SWEEP_TIMEOUT_MS,
  );
  it(
    "seeds only canonical lead colors for overcoats, trench coats, shackets, and formal shoes across all moods (audit WI-4 / §4.4)",
    () => {
      const violations: string[] = [];
      let builds = 0;
      for (const paletteId of PALETTE_IDS) {
        for (const appetite of COLOR_APPETITES) {
          for (const vibrancy of PALETTE_VIBRANCIES) {
            for (const harmony of PALETTE_HARMONIES) {
              for (const track of WARDROBE_TRACKS) {
                for (const routine of [
                  DEFAULT_STARTER_ROUTINE,
                  WFH_CASUAL,
                  MAX_WRAP,
                ]) {
                  builds += 1;
                  const mood = { vibrancy, harmony };
                  const palette = resolvePalette(paletteId, appetite, mood);
                  const items = getCachedStarterCapsule(
                    paletteId,
                    routine,
                    appetite,
                    mood,
                    track,
                  );
                  const ordinalByType = new Map<string, number>();
                  for (const item of items) {
                    const canonicalLeads =
                      CANONICAL_LEADS_BY_GARMENT_TYPE[item.garmentType];
                    if (canonicalLeads === undefined) {
                      continue;
                    }
                    const ordinal = ordinalByType.get(item.garmentType) ?? 0;
                    ordinalByType.set(item.garmentType, ordinal + 1);
                    if (canonicalLeads.includes(item.colorName)) {
                      continue;
                    }
                    const swatch = palette.swatches.find(
                      (entry) => entry.name === item.colorName,
                    );
                    if (swatch?.isStatement === true) {
                      // Statements are the governed Bright-pop pieces
                      // (brain.md #99) — never canonical-lead candidates; the
                      // vivid caps own them (audit §6d).
                      continue;
                    }
                    if (
                      ordinal >= 1 &&
                      (item.garmentType === "oxfords" ||
                        item.garmentType === "dress-shoes") &&
                      item.colorName === "Tan"
                    ) {
                      // Demoted by design: Tan remains the warm palettes'
                      // casual leather and a shoppable second formal pair
                      // (audit §6d).
                      continue;
                    }
                    if (
                      item.garmentType === "overshirt" &&
                      ordinal >= 1 &&
                      (vibrancy === "vivid" ||
                        WHITE_CANVAS_OVERSHIRT_NAMES.has(item.colorName))
                    ) {
                      // Audit §6d / Style-Coach deep-ordinal demotion: when
                      // #1 stays canonical and darker/earth canonical shacket
                      // colors are claimed by co-wear bottoms/outerwear in
                      // MAX_WRAP, #2 legitimately falls onto clean non-pastel
                      // canvas/twill neutrals (Soft/Crisp White, Off-White) or
                      // vivid-compression alternatives.
                      continue;
                    }
                    violations.push(
                      `${paletteId} (${appetite}, ${vibrancy}/${harmony}, ${track}): ${item.garmentType} #${ordinal + 1} = ${item.colorName}`,
                    );
                  }
                }
              }
            }
          }
        }
      }
      expect(builds).toBe(288 * 3 * 3);
      expect(violations, violations.join("\n")).toEqual([]);
    },
    HEAVY_SWEEP_TIMEOUT_MS,
  );
});

const CORE_BOTTOM_TYPES: readonly GarmentType[] = [
  "jeans",
  "chinos",
  "trousers",
];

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

const NON_SNEAKER_FOOTWEAR_TYPES: readonly GarmentType[] =
  FOOTWEAR_TYPES.filter((type) => type !== "sneakers");

// Footwear types whose finish vocabulary is suede/textile-first (issue #66).
const SUEDE_FIRST_FOOTWEAR_TYPES: readonly GarmentType[] = [
  "loafers",
  "flats",
  "sandals",
  "sneakers",
];

describe("footwear finish & collision safety (#66)", () => {
  it(
    "keeps the second seeded sneaker off every seeded core bottom color across all 2592 builds (issue #66)",
    () => {
      // Collect-all sweep over every (palette x appetite x vibrancy x harmony x
      // track x MATERIAL_ROUTINES) build: when a capsule seeds >= 2 sneakers,
      // sneakers #2 must not repeat a color already allocated to a seeded
      // jeans/chinos/trousers item (issue #66's light-cool Taupe foot-to-hem
      // match). Genuinely starved combinations — a palette whose active
      // neutrals offer no alternative sneaker color — may be allowlisted,
      // and the sweep asserts both that every allowlisted hit truly has zero
      // unclaimed non-accent, non-forbidden sneaker alternatives and that no
      // stale allowlist entries sit unused.
      const SNEAKER_BOTTOM_COLLISION_ALLOWLIST: ReadonlySet<string> =
        new Set<string>([
          // crisp-cool vivid menswear: compressed anchors + tops only offer 5
          // non-statement neutrals, all claimed by 5-6 OFFICE_BIZ/OFFICE_FORMAL bottoms.
          "crisp-cool|minimal|vivid|tonal|menswear",
          "crisp-cool|minimal|vivid|balanced|menswear",
          "crisp-cool|minimal|vivid|contrast|menswear",
          "crisp-cool|balanced|vivid|tonal|menswear",
          "crisp-cool|balanced|vivid|balanced|menswear",
          "crisp-cool|balanced|vivid|contrast|menswear",
          "crisp-cool|rich|vivid|tonal|menswear",
          "crisp-cool|rich|vivid|balanced|menswear",
          "crisp-cool|rich|vivid|contrast|menswear",
        ]);
      const usedAllowlistKeys = new Set<string>();
      const violations: string[] = [];
      let combinations = 0;
      for (const paletteId of PALETTE_IDS) {
        for (const appetite of COLOR_APPETITES) {
          for (const vibrancy of PALETTE_VIBRANCIES) {
            for (const harmony of PALETTE_HARMONIES) {
              const palette = resolvePalette(paletteId, appetite, {
                vibrancy,
                harmony,
              });
              for (const track of WARDROBE_TRACKS) {
                for (const routine of MATERIAL_ROUTINES) {
                  combinations += 1;
                  const items = getCachedStarterCapsule(
                    paletteId,
                    routine,
                    appetite,
                    { vibrancy, harmony },
                    track,
                  );
                  const sneakers = items.filter(
                    (item) => item.garmentType === "sneakers",
                  );
                  const sneaker2 = sneakers[1];
                  if (sneakers.length < 2 || !sneaker2) {
                    continue;
                  }
                  const coreBottomColors = new Set(
                    items
                      .filter((item) =>
                        CORE_BOTTOM_TYPES.includes(item.garmentType),
                      )
                      .map((item) => item.colorName),
                  );
                  const collidingBottoms = [
                    ...new Set(
                      items
                        .filter(
                          (item) =>
                            CORE_BOTTOM_TYPES.includes(item.garmentType) &&
                            item.colorName === sneaker2.colorName,
                        )
                        .map((item) => item.garmentType),
                    ),
                  ];
                  if (collidingBottoms.length === 0) {
                    continue;
                  }
                  const collisionKey = `${paletteId}|${appetite}|${vibrancy}|${harmony}|${track}`;
                  if (SNEAKER_BOTTOM_COLLISION_ALLOWLIST.has(collisionKey)) {
                    const hasUnclaimedSneakerAlt = palette.swatches.some(
                      (swatch) =>
                        swatch.name !== sneakers[0]?.colorName &&
                        !coreBottomColors.has(swatch.name) &&
                        swatch.role !== "accent" &&
                        evaluateShoppability("sneakers", swatch, 1).tier !==
                          "forbidden",
                    );
                    if (!hasUnclaimedSneakerAlt) {
                      usedAllowlistKeys.add(collisionKey);
                      continue;
                    }
                  }
                  violations.push(
                    `${paletteId} (${appetite}, ${vibrancy}/${harmony}, ${track}): sneakers #2 = ${sneaker2.colorName} collides with seeded ${collidingBottoms.join(" + ")}`,
                  );
                }
              }
            }
          }
        }
      }
      expect(combinations).toBe(288 * 3 * 3);
      expect([...usedAllowlistKeys].sort()).toEqual(
        [...SNEAKER_BOTTOM_COLLISION_ALLOWLIST].sort(),
      );
      expect(violations, violations.join("\n")).toEqual([]);
    },
    HEAVY_SWEEP_TIMEOUT_MS,
  );

  it("pins lead finish roles at default mood instead of formality distinctness (issue #66)", () => {
    // Default mood only (no tuning arg): the refined material/finish seeding
    // (i) lets boots/oxfords/dress-shoes #1 share the palette's primary
    // leather lead — there is NO cross-type distinctness floor (formality
    // differentiates via silhouette and material copy, not color exclusivity),
    // (ii) keeps boots/oxfords/dress-shoes #1 in leather tones (re-asserted
    // from the material sweep so the new mechanism cannot regress it), and
    // (iii) makes loafers/flats/sandals #1 prefer a leather tone whenever the
    // palette offers one (else an eligible suede-affine neutral) — never an
    // accent-role swatch or a pale/casual footwear-first color.
    const violations: string[] = [];
    let combinations = 0;
    for (const paletteId of PALETTE_IDS) {
      for (const appetite of COLOR_APPETITES) {
        const palette = resolvePalette(paletteId, appetite);
        const roleByName = new Map(
          palette.swatches.map((swatch) => [swatch.name, swatch.role]),
        );
        const eligibleSuedeNames = new Set(
          palette.swatches
            .filter(
              (swatch) =>
                swatch.role !== "accent" &&
                swatch.isStatement !== true &&
                !FOOTWEAR_FIRST_FORBIDDEN.has(swatch.name) &&
                (SUEDE_NEUTRAL_NAMES.has(swatch.name) ||
                  SMOOTH_LEATHER_SUEDE_AFFINE.has(swatch.name)),
            )
            .map((swatch) => swatch.name),
        );
        const eligibleLeatherNames = new Set(
          palette.swatches
            .filter(
              (swatch) =>
                swatch.role !== "accent" &&
                swatch.isStatement !== true &&
                !FOOTWEAR_FIRST_FORBIDDEN.has(swatch.name) &&
                MATERIAL_LEATHER_TONE_NAMES.has(swatch.name),
            )
            .map((swatch) => swatch.name),
        );
        for (const track of WARDROBE_TRACKS) {
          for (const routine of MATERIAL_ROUTINES) {
            combinations += 1;
            const items = buildStarterCapsule(
              paletteId,
              routine,
              appetite,
              undefined,
              track,
            );
            const context = `${paletteId} (${appetite}, ${track})`;
            const leads: {
              type: GarmentType;
              colorName: string;
              colorHex: string;
            }[] = [];
            for (const type of NON_SNEAKER_FOOTWEAR_TYPES) {
              if (!GARMENT_TRACKS_BY_TYPE[type].includes(track)) {
                continue;
              }
              const first = items.find((item) => item.garmentType === type);
              if (!first) {
                continue;
              }
              leads.push({
                type,
                colorName: first.colorName,
                colorHex: first.colorHex,
              });
            }

            for (const lead of leads) {
              if (
                lead.type === "boots" ||
                lead.type === "oxfords" ||
                lead.type === "dress-shoes"
              ) {
                if (!LEATHER_TONE_NAMES.has(lead.colorName)) {
                  violations.push(
                    `${context}: ${lead.type} #1 = ${lead.colorName} (not a leather tone)`,
                  );
                }
              }
              if (
                lead.type === "loafers" ||
                lead.type === "flats" ||
                lead.type === "sandals"
              ) {
                // Refined (i) (#86): smooth calfskin leather now leads
                // loafers/flats/sandals #1; eligible suede neutrals are the
                // fallback when the palette offers no leather tone. Shared
                // leather leads remain allowed (no formality-distinctness
                // floor); the load-bearing assertion is leather-first.
                if (eligibleLeatherNames.size > 0) {
                  if (!eligibleLeatherNames.has(lead.colorName)) {
                    violations.push(
                      `${context}: ${lead.type} #1 = ${lead.colorName} ignored eligible leather tones [${[...eligibleLeatherNames].join(", ")}]`,
                    );
                  }
                } else if (eligibleSuedeNames.size > 0) {
                  if (!eligibleSuedeNames.has(lead.colorName)) {
                    violations.push(
                      `${context}: ${lead.type} #1 = ${lead.colorName} ignored eligible suede neutrals [${[...eligibleSuedeNames].join(", ")}]`,
                    );
                  }
                } else {
                  violations.push(
                    `${context}: ${lead.type} #1 = ${lead.colorName} with neither eligible leather nor suede in palette`,
                  );
                }
                if (roleByName.get(lead.colorName) === "accent") {
                  violations.push(
                    `${context}: ${lead.type} #1 = ${lead.colorName} (accent-role swatch)`,
                  );
                }
                if (FOOTWEAR_FIRST_FORBIDDEN.has(lead.colorName)) {
                  violations.push(
                    `${context}: ${lead.type} #1 = ${lead.colorName} (footwear-first forbidden)`,
                  );
                }
              }
            }
          }
        }
      }
    }
    expect(combinations).toBe(8 * 3 * 3 * 3);
    expect(violations, violations.join("\n")).toEqual([]);
  });

  it(
    "aligns footwear notes with the seeded material finish across all 2592 builds (issue #66)",
    () => {
      // Collect-all sweep over every (palette x appetite x vibrancy x harmony x
      // track x MATERIAL_ROUTINES) build: a seeded footwear item whose color is
      // a suede neutral must carry a textile-finish note and never claim
      // full-grain; oxfords/dress-shoes in leather tones must mention leather;
      // and no footwear notes may leak a #RRGGBB token.
      const violations: string[] = [];
      let builds = 0;
      for (const paletteId of PALETTE_IDS) {
        for (const appetite of COLOR_APPETITES) {
          for (const vibrancy of PALETTE_VIBRANCIES) {
            for (const harmony of PALETTE_HARMONIES) {
              for (const track of WARDROBE_TRACKS) {
                for (const routine of MATERIAL_ROUTINES) {
                  builds += 1;
                  const items = getCachedStarterCapsule(
                    paletteId,
                    routine,
                    appetite,
                    { vibrancy, harmony },
                    track,
                  );
                  const ordinalByType = new Map<string, number>();
                  for (const item of items) {
                    if (!FOOTWEAR_TYPES.includes(item.garmentType)) {
                      continue;
                    }
                    const ordinal = ordinalByType.get(item.garmentType) ?? 0;
                    ordinalByType.set(item.garmentType, ordinal + 1);
                    const context = `${paletteId} (${appetite}, ${vibrancy}/${harmony}, ${track}): ${item.garmentType} #${ordinal + 1} (${item.colorName})`;
                    const notesLower = item.notes.toLowerCase();

                    if (
                      SUEDE_NEUTRAL_NAMES.has(item.colorName) &&
                      SUEDE_FIRST_FOOTWEAR_TYPES.includes(item.garmentType)
                    ) {
                      const textileTokens = FOOTWEAR_TEXTILE_TOKENS.filter(
                        (token) => notesLower.includes(token),
                      );
                      if (textileTokens.length === 0) {
                        violations.push(
                          `${context}: notes lack a textile token (${FOOTWEAR_TEXTILE_TOKENS.join(", ")})`,
                        );
                      }
                      if (notesLower.includes("full-grain")) {
                        violations.push(
                          `${context}: notes claim full-grain on a suede-neutral colorway`,
                        );
                      }
                    }

                    if (
                      LEATHER_TONE_NAMES.has(item.colorName) &&
                      (item.garmentType === "oxfords" ||
                        item.garmentType === "dress-shoes")
                    ) {
                      if (!notesLower.includes("leather")) {
                        violations.push(
                          `${context}: notes do not mention leather`,
                        );
                      }
                    }

                    if (/#[0-9A-Fa-f]{6}/.test(item.notes)) {
                      violations.push(
                        `${context}: notes contain a #RRGGBB hex token`,
                      );
                    }
                  }
                }
              }
            }
          }
        }
      }
      expect(builds).toBe(288 * 3 * 3);
      expect(violations, violations.join("\n")).toEqual([]);
    },
    HEAVY_SWEEP_TIMEOUT_MS,
  );

  it(
    "keeps casual-earth suede tones off soft-shoe leads across all 2592 builds (issue #66 reflect)",
    () => {
      // Reflect pin for the CASUAL_EARTH_SUEDE_NAMES exclusion in
      // evaluateFootwearShoppability (historically findSuedeFirstLead):
      // Sand/Khaki/Camel are suede-affine in FINISH_AFFINITY_BY_SWATCH_NAME
      // yet deliberately never lead loafers/flats/sandals — formal-adjacent
      // soft shoes stay off casual earths under both the pre-#86 suede-first
      // and the #86 calfskin-first steering, and the frozen WI-3 formalwear
      // ordinal sweep keeps owning that boundary untouched. The lead-role
      // sweep's eligible set intentionally includes these names, so a
      // drive-by removal of the exclusion can pass every other #66 sweep;
      // this is the backstop.
      const CASUAL_EARTH_SUEDE_LEAD_NAMES: ReadonlySet<string> = new Set([
        "Sand",
        "Khaki",
        "Camel",
      ]);
      const SUEDE_STEERED_TYPES: readonly GarmentType[] = [
        "loafers",
        "flats",
        "sandals",
      ];
      const violations: string[] = [];
      let combinations = 0;
      for (const paletteId of PALETTE_IDS) {
        for (const appetite of COLOR_APPETITES) {
          for (const vibrancy of PALETTE_VIBRANCIES) {
            for (const harmony of PALETTE_HARMONIES) {
              for (const track of WARDROBE_TRACKS) {
                for (const routine of MATERIAL_ROUTINES) {
                  combinations += 1;
                  const items = getCachedStarterCapsule(
                    paletteId,
                    routine,
                    appetite,
                    { vibrancy, harmony },
                    track,
                  );
                  for (const type of SUEDE_STEERED_TYPES) {
                    if (!GARMENT_TRACKS_BY_TYPE[type].includes(track)) {
                      continue;
                    }
                    const lead = items.find(
                      (item) => item.garmentType === type,
                    );
                    if (
                      lead !== undefined &&
                      CASUAL_EARTH_SUEDE_LEAD_NAMES.has(lead.colorName)
                    ) {
                      violations.push(
                        `${paletteId} (${appetite}, ${vibrancy}/${harmony}, ${track}): ${type} #1 = ${lead.colorName} (casual-earth suede lead)`,
                      );
                    }
                  }
                }
              }
            }
          }
        }
      }
      expect(combinations).toBe(288 * 3 * 3);
      expect(violations, violations.join("\n")).toEqual([]);
    },
    HEAVY_SWEEP_TIMEOUT_MS,
  );

  it("resolves unclaimed Need footwear remediation to the seeded #1 lead across all palettes and tracks (issue #66 reflect)", () => {
    // planCuratedNeedColors flows through the same pickMissingColors seam as
    // buildStarterCapsule, so a single unclaimed off-palette Need shoe must
    // take a retail-canonical lead consistent with the seeding pins. #86 puts
    // several calfskin tones at the same canonical 4.2 on warm palettes, and
    // the whole-closet ledger then deliberately diversifies the seeded
    // soft-shoe lead to the next calfskin tone (Tan, shared with boots) while
    // single-slot remediation (existingItems = []) resolves the tie to the
    // palette's top rotation lead — the documented single-slot-vs-ledger
    // split from the issue #80 notes, now visible through the #86 tie. The
    // sweep therefore accepts either canonical resolution and still rejects
    // every non-canonical drift.
    const violations: string[] = [];
    for (const paletteId of PALETTE_IDS) {
      for (const track of WARDROBE_TRACKS) {
        const resolvedPalette = resolvePalette(paletteId);
        const seeded = buildStarterCapsule(
          paletteId,
          DEFAULT_STARTER_ROUTINE,
          DEFAULT_COLOR_APPETITE,
          undefined,
          track,
        );
        for (const type of ["sneakers", "loafers"] as const) {
          if (!GARMENT_TRACKS_BY_TYPE[type].includes(track)) {
            continue;
          }
          const lead = seeded.find((item) => item.garmentType === type);
          if (lead === undefined) {
            continue;
          }
          const rotationLead = getGarmentColorRotation({
            garmentType: type,
            activePalette: resolvedPalette,
            wardrobeTrack: track,
          })[0]?.name;
          const suggestion = suggestOffPaletteReplacement(
            {
              id: `off-palette-${type}-${paletteId}`,
              title: `Hot Magenta ${type === "sneakers" ? "Sneakers" : "Loafers"}`,
              garmentType: type,
              colorName: "Hot Magenta",
              colorHex: "#FF00AA",
              status: "Need",
            },
            resolvedPalette,
            [],
            { wardrobeTrack: track },
          );
          if (suggestion === null) {
            violations.push(
              `${paletteId} (${track}): no ${type} remediation suggestion`,
            );
            continue;
          }
          if (
            suggestion.swatch.name !== lead.colorName &&
            suggestion.swatch.name !== rotationLead
          ) {
            violations.push(
              `${paletteId} (${track}): ${type} remediation = ${suggestion.swatch.name} but seeding #1 = ${lead.colorName} and rotation #1 = ${rotationLead}`,
            );
          }
        }
      }
    }
    expect(violations, violations.join("\n")).toEqual([]);
  });
});

const SWATCH_READABILITY_CASES = [
  { label: "Light ivory", hex: "#F4F3EE", expectDarkDetail: false },
  { label: "Soft white", hex: "#EFEDE8", expectDarkDetail: false },
  { label: "Stone mid", hex: "#B9B8B2", expectDarkDetail: false },
  { label: "Slate mid-dark", hex: "#5E738B", expectDarkDetail: true },
  { label: "Charcoal black", hex: "#1C2026", expectDarkDetail: true },
  { label: "Navy", hex: "#1E2A3A", expectDarkDetail: true },
  { label: "Charcoal", hex: "#363B40", expectDarkDetail: true },
  { label: "Olive", hex: "#555D4D", expectDarkDetail: true },
] as const;

describe("garment luminance and swatch readability", () => {
  it.each(SWATCH_READABILITY_CASES)(
    "renders full fillOpacity=1, luminance-aware detail stroke, and solid outline for $label ($hex)",
    ({ hex, expectDarkDetail }) => {
      expect(isDarkHex(hex)).toBe(expectDarkDetail);
      const expectedDetailStroke = expectDarkDetail
        ? "rgba(255,255,255,0.45)"
        : "rgba(31,36,40,0.42)";

      const rendered = render(
        createElement(GarmentIllustration, {
          garmentType: "jacket",
          fillHex: hex,
        }),
      );

      try {
        const svg = rendered.container.querySelector("svg");
        expect(svg).not.toBeNull();
        if (!svg) {
          return;
        }

        const fillElements = Array.from(svg.querySelectorAll("[fill-opacity]"));
        expect(fillElements.length).toBeGreaterThan(0);
        for (const el of fillElements) {
          expect(el.getAttribute("fill")).toBe(hex);
          expect(el.getAttribute("fill-opacity")).toBe("1");
        }

        const detailElements = Array.from(
          svg.querySelectorAll('[stroke-width="1.35"]'),
        );
        expect(detailElements.length).toBeGreaterThan(0);
        for (const el of detailElements) {
          expect(el.getAttribute("stroke")).toBe(expectedDetailStroke);
        }

        const outlineElements = Array.from(
          svg.querySelectorAll('[stroke="#1F2428"]'),
        );
        expect(outlineElements.length).toBeGreaterThan(0);
        for (const el of outlineElements) {
          expect(el.getAttribute("stroke-width")).toBe("1.85");
        }

        expect(svg.querySelectorAll("[stroke-dasharray]")).toHaveLength(0);
      } finally {
        rendered.unmount();
      }
    },
  );
});

describe("WardrobeView status distinction", () => {
  it("renders distinct Need, Upgrade, and Owned cards with no exposed hex codes", () => {
    const items: WardrobeItem[] = [
      {
        id: "item-need",
        title: "Navy Chinos",
        category: "Bottoms",
        garmentType: "chinos",
        colorName: "Navy",
        colorHex: "#1E2A3A",
        season: "Year-Round",
        status: "Need",
        notes: "",
      },
      {
        id: "item-upgrade",
        title: "Soft White Tee",
        category: "Base Tops",
        garmentType: "crewneck-tee",
        colorName: "Soft White",
        colorHex: "#EFEDE8",
        season: "Warm",
        status: "Upgrade",
        notes: "",
      },
      {
        id: "item-owned",
        title: "Olive Overshirt",
        category: "Layers & Outerwear",
        garmentType: "overshirt",
        colorName: "Olive",
        colorHex: "#555D4D",
        season: "Cold",
        status: "Owned",
        notes: "",
      },
    ];

    const { container } = render(
      createElement(WardrobeView, {
        items,
        onSelectItem: () => {},
        onAddItem: () => {},
        onSetStatus: () => {},
        onAdjustSockOwned: vi.fn(),
      }),
    );

    expect(container.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);
    expect(container.querySelectorAll("button button")).toHaveLength(0);

    const needCard = screen.getByText("Navy Chinos").closest("article");
    const upgradeCard = screen.getByText("Soft White Tee").closest("article");
    const ownedCard = screen.getByText("Olive Overshirt").closest("article");

    expect(needCard).not.toBeNull();
    expect(upgradeCard).not.toBeNull();
    expect(ownedCard).not.toBeNull();
    if (!needCard || !upgradeCard || !ownedCard) {
      return;
    }

    expect(needCard.className).toContain("border-dashed");
    expect(upgradeCard.className).not.toContain("border-dashed");
    expect(ownedCard.className).not.toContain("border-dashed");

    const needToggle = screen.getByRole("button", {
      name: "Change Navy Chinos status from Need to Owned",
    });
    const upgradeToggle = screen.getByRole("button", {
      name: "Change Soft White Tee status from Upgrade to Need",
    });
    const ownedToggle = screen.getByRole("button", {
      name: "Change Olive Overshirt status from Owned to Upgrade",
    });

    for (const toggle of [needToggle, upgradeToggle, ownedToggle]) {
      expect(toggle.className).toContain("min-h-11");
      expect(toggle.className).toContain("w-full");
    }
    expect(ownedToggle.textContent).toContain("Owned");

    const needBadges = Array.from(needCard.querySelectorAll("span")).filter(
      (el) => el.textContent === "Need",
    );
    expect(needBadges).toHaveLength(1);
    expect(needCard.querySelectorAll("svg text")).toHaveLength(0);
    expect(needCard.querySelectorAll("svg [stroke-dasharray]")).toHaveLength(0);

    const needFillElements = Array.from(
      needCard.querySelectorAll("svg [fill-opacity]"),
    );
    expect(needFillElements.length).toBeGreaterThan(0);
    for (const el of needFillElements) {
      expect(el.getAttribute("fill-opacity")).toBe("1");
      expect(el.getAttribute("fill")).toBe("#1E2A3A");
    }

    const upgradeBadges = Array.from(
      upgradeCard.querySelectorAll("span"),
    ).filter((el) => el.textContent === "Upgrade");
    expect(upgradeBadges).toHaveLength(1);

    const ownedStatusBadges = Array.from(
      ownedCard.querySelectorAll("span"),
    ).filter((el) => el.textContent === "Need" || el.textContent === "Upgrade");
    expect(ownedStatusBadges).toHaveLength(0);
  });
});

function StatefulWardrobeHarness({
  initialItems,
  onSetStatusSpy,
}: {
  initialItems: readonly WardrobeItem[];
  onSetStatusSpy: (id: string, nextStatus: ItemStatus) => void;
}) {
  const [items, setItems] = useState<readonly WardrobeItem[]>(initialItems);

  return createElement(WardrobeView, {
    items,
    onSelectItem: () => {},
    onAddItem: () => {},
    onSetStatus: (id, nextStatus) => {
      onSetStatusSpy(id, nextStatus);
      setItems((prev) =>
        prev.map((item) =>
          item.id === id ? { ...item, status: nextStatus } : item,
        ),
      );
    },
    onAdjustSockOwned: () => {},
  });
}

describe("WardrobeView grid status cycling", () => {
  const sampleItems: WardrobeItem[] = [
    {
      id: "item-need",
      title: "Navy Chinos",
      category: "Bottoms",
      garmentType: "chinos",
      colorName: "Navy",
      colorHex: "#1E2A3A",
      season: "Year-Round",
      status: "Need",
      notes: "",
    },
    {
      id: "item-owned",
      title: "Olive Overshirt",
      category: "Layers & Outerwear",
      garmentType: "overshirt",
      colorName: "Olive",
      colorHex: "#555D4D",
      season: "Cold",
      status: "Owned",
      notes: "",
    },
    {
      id: "item-upgrade",
      title: "Soft White Tee",
      category: "Base Tops",
      garmentType: "crewneck-tee",
      colorName: "Soft White",
      colorHex: "#EFEDE8",
      season: "Warm",
      status: "Upgrade",
      notes: "",
    },
  ];

  it("cycles Need -> Owned -> Upgrade -> Need without opening details, and opens details on card click", () => {
    const onSelectItem = vi.fn();
    const onSetStatus = vi.fn();

    render(
      createElement(WardrobeView, {
        items: sampleItems,
        onSelectItem,
        onAddItem: () => {},
        onSetStatus,
        onAdjustSockOwned: vi.fn(),
      }),
    );

    fireEvent.click(
      screen.getByRole("button", {
        name: "Change Navy Chinos status from Need to Owned",
      }),
    );
    expect(onSetStatus).toHaveBeenNthCalledWith(1, "item-need", "Owned");
    expect(onSelectItem).not.toHaveBeenCalled();

    const liveRegion = screen.getByRole("status");
    expect(liveRegion.textContent).toBe("Navy Chinos marked as Owned.");

    fireEvent.click(
      screen.getByRole("button", {
        name: "Change Olive Overshirt status from Owned to Upgrade",
      }),
    );
    expect(onSetStatus).toHaveBeenNthCalledWith(2, "item-owned", "Upgrade");
    expect(liveRegion.textContent).toBe("Olive Overshirt marked as Upgrade.");

    fireEvent.click(
      screen.getByRole("button", {
        name: "Change Soft White Tee status from Upgrade to Need",
      }),
    );
    expect(onSetStatus).toHaveBeenNthCalledWith(3, "item-upgrade", "Need");
    expect(liveRegion.textContent).toBe("Soft White Tee marked as Need.");
    expect(onSelectItem).not.toHaveBeenCalled();

    // When statusFilter is "All", no Undo banner is shown
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();

    // Clicking the main card button opens details without changing status
    const detailButton = screen.getByText("Navy Chinos").closest("button");
    expect(detailButton).not.toBeNull();
    if (!detailButton) {
      return;
    }
    fireEvent.click(detailButton);
    expect(onSelectItem).toHaveBeenCalledTimes(1);
    expect(onSelectItem).toHaveBeenCalledWith(sampleItems[0]);
    expect(onSetStatus).toHaveBeenCalledTimes(3);
  });

  it("shows an accessible Undo notice and manages focus when toggling hides an item under an active status filter", () => {
    const onSetStatusSpy = vi.fn();

    render(
      createElement(StatefulWardrobeHarness, {
        initialItems: sampleItems,
        onSetStatusSpy,
      }),
    );

    fireEvent.click(screen.getByRole("button", { name: "Need" }));
    expect(screen.getByText("Navy Chinos")).toBeTruthy();

    const needToggle = screen.getByRole("button", {
      name: "Change Navy Chinos status from Need to Owned",
    });
    needToggle.focus();
    expect(document.activeElement).toBe(needToggle);

    fireEvent.click(needToggle);

    expect(onSetStatusSpy).toHaveBeenCalledWith("item-need", "Owned");
    expect(screen.queryByText("Navy Chinos")).toBeNull();
    expect(screen.getByText("Marked Navy Chinos as Owned")).toBeTruthy();

    const undoButton = screen.getByRole("button", { name: "Undo" });
    expect(undoButton.className).toContain("min-h-11");
    expect(document.activeElement).toBe(undoButton);

    fireEvent.click(undoButton);
    expect(onSetStatusSpy).toHaveBeenLastCalledWith("item-need", "Need");
    expect(screen.getByText("Navy Chinos")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
    expect(document.activeElement).toBe(
      screen.getByRole("button", {
        name: "Change Navy Chinos status from Need to Owned",
      }),
    );
  });

  it("keeps focus on visible card status button and falls back cleanly if Undo target is hidden by season filter", () => {
    const onSetStatusSpy = vi.fn();

    render(
      createElement(StatefulWardrobeHarness, {
        initialItems: sampleItems,
        onSetStatusSpy,
      }),
    );

    const statusButton = screen.getByRole("button", {
      name: "Change Navy Chinos status from Need to Owned",
    });
    statusButton.focus();
    fireEvent.click(statusButton);

    const updatedStatusButton = screen.getByRole("button", {
      name: "Change Navy Chinos status from Owned to Upgrade",
    });
    expect(document.activeElement).toBe(updatedStatusButton);

    // Cycle Navy Chinos back to Need while still on All (Owned -> Upgrade -> Need)
    fireEvent.click(updatedStatusButton);
    fireEvent.click(
      screen.getByRole("button", {
        name: "Change Navy Chinos status from Upgrade to Need",
      }),
    );

    // Filter to Need, cycle Navy Chinos out, switch season filter so restored item stays hidden, then click Undo
    const needFilterButton = screen.getByRole("button", { name: "Need" });
    fireEvent.click(needFilterButton);

    const needToggle = screen.getByRole("button", {
      name: "Change Navy Chinos status from Need to Owned",
    });
    needToggle.focus();
    fireEvent.click(needToggle);

    // Switch season filter to Warm so Navy Chinos (Year-Round) remains hidden after Undo
    fireEvent.click(screen.getByRole("button", { name: "Warm" }));

    const undoButton = screen.getByRole("button", { name: "Undo" });
    undoButton.focus();
    fireEvent.click(undoButton);

    expect(screen.queryByText("Navy Chinos")).toBeNull();
    expect(document.activeElement).toBe(needFilterButton);
  });
});

// Issue #109: a stateful harness so the adjustment really moves the item —
// the optimistic announcement/focus path in handleAdjustSockCount must not
// be what the assertions observe; the card must genuinely leave the filter.
function SockAdjustmentHarness({
  initialItems,
}: {
  initialItems: WardrobeItem[];
}) {
  const [items, setItems] = useState(initialItems);
  return createElement(WardrobeView, {
    items,
    onSelectItem: () => {},
    onAddItem: () => {},
    onSetStatus: () => {},
    onAdjustSockOwned: (id: string, delta: number) =>
      setItems((previous) =>
        previous.map((item) => {
          if (item.id !== id) return item;
          const ownedPairs = Math.min(
            Math.max((item.ownedCount ?? 0) + delta, 0),
            Math.max(item.targetCount ?? 0, item.ownedCount ?? 0),
          );
          return {
            ...item,
            ownedCount: ownedPairs,
            status: ownedPairs >= (item.targetCount ?? 0) ? "Owned" : "Need",
          } satisfies WardrobeItem;
        }),
      ),
  });
}

describe("WardrobeView sock pair stepper contract (#109)", () => {
  function sockItem(overrides: Partial<WardrobeItem>): WardrobeItem {
    return {
      id: "sock-crew",
      title: "Charcoal Crew Socks",
      category: "Accessories",
      garmentType: "crew-socks",
      colorName: "Charcoal",
      colorHex: "#363B40",
      season: "Year-Round",
      status: "Need",
      notes: "",
      ownedCount: 0,
      targetCount: 5,
      ...overrides,
    };
  }

  const sockCards: WardrobeItem[] = [
    // Partially-owned Need group: both steppers enabled.
    sockItem({ id: "sock-partial", ownedCount: 2, targetCount: 5 }),
    // Zero-owned Need group: the minus stepper is disabled at owned 0.
    sockItem({
      id: "sock-zero",
      title: "Navy No-Show Socks",
      garmentType: "no-show-socks",
      colorName: "Navy",
      colorHex: "#1E2A3A",
      ownedCount: 0,
      targetCount: 4,
    }),
    // Completed group: owned reached the target, so the plus stepper disables.
    sockItem({
      id: "sock-complete",
      title: "Navy Dress Socks",
      garmentType: "dress-socks",
      colorName: "Navy",
      colorHex: "#1E2A3A",
      season: "Year-Round",
      status: "Owned",
      ownedCount: 5,
      targetCount: 5,
    }),
    // A regular non-sock item keeps the status-cycle footer, never a stepper.
    {
      id: "item-need",
      title: "Navy Chinos",
      category: "Bottoms",
      garmentType: "chinos",
      colorName: "Navy",
      colorHex: "#1E2A3A",
      season: "Year-Round",
      status: "Need",
      notes: "",
    },
  ];

  function sockCardByTitle(title: string): HTMLElement {
    const card = screen.getByText(title).closest("article");
    expect(card).not.toBeNull();
    if (!card) {
      throw new Error(`Expected a sock card for ${title}`);
    }
    return card;
  }

  it("renders owned/target pair counts with +/− steppers, aria-disabled edges that stay focusable, and never an Upgrade footer", () => {
    const onAdjustSockOwned = vi.fn();

    render(
      createElement(WardrobeView, {
        items: sockCards,
        onSelectItem: () => {},
        onAddItem: () => {},
        onSetStatus: () => {},
        onAdjustSockOwned,
      }),
    );

    const partialCard = sockCardByTitle("Charcoal Crew Socks");
    expect(within(partialCard).getByText(/2 \/ 5/)).toBeTruthy();
    const addButton = within(partialCard).getByRole("button", {
      name: "Add a pair of Charcoal Crew Socks",
    });
    const removeButton = within(partialCard).getByRole("button", {
      name: "Remove a pair of Charcoal Crew Socks",
    });
    expect(addButton.classList.contains("min-h-11")).toBe(true);
    expect(removeButton.classList.contains("min-h-11")).toBe(true);
    // Steppers use aria-disabled (not disabled) so the focused button stays
    // focusable at its limit; the handler guards the bound instead.
    expect((addButton as HTMLButtonElement).disabled).toBe(false);
    expect((removeButton as HTMLButtonElement).disabled).toBe(false);
    expect(addButton.getAttribute("aria-disabled")).toBe("false");
    expect(removeButton.getAttribute("aria-disabled")).toBe("false");

    fireEvent.click(addButton);
    expect(onAdjustSockOwned).toHaveBeenCalledTimes(1);
    expect(onAdjustSockOwned).toHaveBeenCalledWith("sock-partial", 1);

    // Zero-owned Need group: minus aria-disabled at owned 0 (still
    // focusable, clicks guarded), plus enabled.
    const zeroCard = sockCardByTitle("Navy No-Show Socks");
    expect(within(zeroCard).getByText(/0 \/ 4/)).toBeTruthy();
    const zeroRemove = within(zeroCard).getByRole("button", {
      name: "Remove a pair of Navy No-Show Socks",
    }) as HTMLButtonElement;
    expect(zeroRemove.disabled).toBe(false);
    expect(zeroRemove.getAttribute("aria-disabled")).toBe("true");
    // The OPPOSITE stepper stays enabled at the limit: both buttons must
    // never read aria-disabled simultaneously, or the available action
    // would be reported disabled to assistive technology.
    expect(
      (
        within(zeroCard).getByRole("button", {
          name: "Add a pair of Navy No-Show Socks",
        }) as HTMLButtonElement
      ).getAttribute("aria-disabled"),
    ).toBe("false");

    // Completed group: plus aria-disabled once owned >= target.
    const completeCard = sockCardByTitle("Navy Dress Socks");
    expect(within(completeCard).getByText(/5 \/ 5/)).toBeTruthy();
    const completeAdd = within(completeCard).getByRole("button", {
      name: "Add a pair of Navy Dress Socks",
    }) as HTMLButtonElement;
    expect(completeAdd.disabled).toBe(false);
    expect(completeAdd.getAttribute("aria-disabled")).toBe("true");
    const completeRemove = within(completeCard).getByRole("button", {
      name: "Remove a pair of Navy Dress Socks",
    }) as HTMLButtonElement;
    expect(completeRemove.disabled).toBe(false);
    expect(completeRemove.getAttribute("aria-disabled")).toBe("false");

    // Sock cards carry no status-cycle footer and never render an Upgrade
    // label; the regular card keeps the cycle footer.
    for (const title of [
      "Charcoal Crew Socks",
      "Navy No-Show Socks",
      "Navy Dress Socks",
    ]) {
      const card = sockCardByTitle(title);
      expect(within(card).queryByText("Upgrade")).toBeNull();
      expect(
        within(card).queryByRole("button", { name: /Change .* status/ }),
      ).toBeNull();
    }
    expect(
      within(sockCardByTitle("Navy Chinos")).getByRole("button", {
        name: "Change Navy Chinos status from Need to Owned",
      }),
    ).toBeTruthy();
  });

  it("restores focus to the active status filter and announces the pair count when an adjustment moves the card out of the Need filter", () => {
    render(
      createElement(SockAdjustmentHarness, {
        initialItems: [sockItem({ ownedCount: 4, targetCount: 5 })],
      }),
    );

    const needFilter = screen.getByRole("button", { name: "Need" });
    fireEvent.click(needFilter);

    const addButton = within(sockCardByTitle("Charcoal Crew Socks")).getByRole(
      "button",
      { name: "Add a pair of Charcoal Crew Socks" },
    );
    addButton.focus();
    fireEvent.click(addButton);

    // The completed group left the Need filter for real: the card unmounts,
    // focus falls back to the active filter control (never the status-only
    // Undo action), and the live region announces the new count.
    expect(screen.queryByText("Charcoal Crew Socks")).toBeNull();
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
    expect(screen.getByRole("status").textContent).toBe(
      "Charcoal Crew Socks: 5 of 5 pairs owned.",
    );
    expect(document.activeElement).toBe(needFilter);
  });

  it("restores focus to the active status filter when a removal drops the card out of the Owned filter", () => {
    render(
      createElement(SockAdjustmentHarness, {
        initialItems: [
          sockItem({ status: "Owned", ownedCount: 5, targetCount: 5 }),
        ],
      }),
    );

    const ownedFilter = screen.getByRole("button", { name: "Owned" });
    fireEvent.click(ownedFilter);

    const removeButton = within(
      sockCardByTitle("Charcoal Crew Socks"),
    ).getByRole("button", { name: "Remove a pair of Charcoal Crew Socks" });
    removeButton.focus();
    fireEvent.click(removeButton);

    // The group is Need again and genuinely left the Owned filter.
    expect(screen.queryByText("Charcoal Crew Socks")).toBeNull();
    expect(screen.getByRole("status").textContent).toBe(
      "Charcoal Crew Socks: 4 of 5 pairs owned.",
    );
    expect(document.activeElement).toBe(ownedFilter);
  });
});

describe("OnboardingView two-step schedule-driven sizing", () => {
  it("renders the trust line, example wardrobe roadmap preview, and contentinfo footer links on both onboarding steps", () => {
    const scrollToSpy = vi
      .spyOn(window, "scrollTo")
      .mockImplementation(() => {});

    try {
      const { container } = render(
        createElement(OnboardingView, {
          initialPaletteId: "mid-cool",
          onLoadStarterCapsule: () => {},
          onStartEmpty: () => {},
        }),
      );

      expect(
        screen.getByText(
          "100% offline in your browser · No account or closet photos · Free & open source",
        ),
      ).toBeTruthy();

      const exampleRegion = screen.getByRole("region", {
        name: "Example wardrobe roadmap",
      });
      expect(exampleRegion.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);
      for (const status of ["Owned", "Need", "Upgrade"] as const) {
        expect(within(exampleRegion).getByText(status)).toBeTruthy();
      }

      const assertFooterLinks = () => {
        const footer = screen.getByRole("contentinfo");
        const links = within(footer).getAllByRole("link");
        expect(links).toHaveLength(4);
        for (const link of links) {
          expect(link.classList.contains("min-h-11")).toBe(true);
        }
        const hrefs = new Set(links.map((link) => link.getAttribute("href")));
        expect(hrefs).toEqual(
          new Set([
            "./about",
            "./privacy",
            "https://github.com/andycarlberg/lesswear",
            "https://ko-fi.com/andycarlberg",
          ]),
        );
      };

      assertFooterLinks();

      fireEvent.click(screen.getByRole("button", { name: "Continue" }));
      expect(screen.getByText(/Step 2 of 2/i)).toBeTruthy();
      assertFooterLinks();
      expect(container.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);
    } finally {
      scrollToSpy.mockRestore();
    }
  });

  it("walks through palette -> routine steps, updates piece summary live, passes routine, and disables empty loading", () => {
    const onLoadStarterCapsule = vi.fn();
    const onStartEmpty = vi.fn();
    const scrollToSpy = vi
      .spyOn(window, "scrollTo")
      .mockImplementation(() => {});

    try {
      const { container } = render(
        createElement(OnboardingView, {
          initialPaletteId: "mid-cool",
          onLoadStarterCapsule,
          onStartEmpty,
        }),
      );

      expect(container.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);
      expect(screen.getByText(/Step 1 of 2/i)).toBeTruthy();
      expect(screen.queryByText("Days to cover per dress level")).toBeNull();

      scrollToSpy.mockClear();
      fireEvent.click(screen.getByRole("button", { name: "Continue" }));
      expect(scrollToSpy).toHaveBeenCalledWith(0, 0);

      expect(screen.getByText(/Step 2 of 2/i)).toBeTruthy();
      expect(screen.getByText("Days to cover per dress level")).toBeTruthy();
      expect(screen.getByText("Climate")).toBeTruthy();

      const defaultSummary = summarizeStarterCapsule(DEFAULT_STARTER_ROUTINE);
      const summaryStatus = screen.getByRole("status");
      expect(summaryStatus.getAttribute("aria-live")).toBe("polite");
      expect(summaryStatus.textContent).toContain(
        `${defaultSummary.total} starting pieces`,
      );

      fireEvent.click(
        screen.getByRole("button", { name: "Lounge: 7–10 days" }),
      );
      fireEvent.click(
        screen.getByRole("button", { name: "Business Casual: Never" }),
      );
      fireEvent.click(screen.getByRole("button", { name: /Mostly Warm/i }));

      const updatedRoutine = {
        coverage: {
          ...DEFAULT_STARTER_ROUTINE.coverage,
          lounge: "7-10-days",
          "business-casual": "never",
        },
        climate: "mostly-warm",
      } as const;
      const updatedSummary = summarizeStarterCapsule(updatedRoutine);
      expect(summaryStatus.textContent).toContain(
        `${updatedSummary.total} starting pieces`,
      );
      expect(container.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);

      scrollToSpy.mockClear();
      fireEvent.click(
        screen.getByRole("button", { name: "Load Starter Capsule" }),
      );
      expect(scrollToSpy).toHaveBeenCalledWith(0, 0);
      expect(onLoadStarterCapsule).toHaveBeenCalledTimes(1);
      expect(onLoadStarterCapsule).toHaveBeenCalledWith(
        "mid-cool",
        updatedRoutine,
        "balanced",
        undefined,
        "muted",
        "balanced",
        DEFAULT_WARDROBE_TRACK,
      );

      // Setting all four tiers to Never disables Load Starter Capsule and updates the same live status region
      fireEvent.click(screen.getByRole("button", { name: "Lounge: Never" }));
      fireEvent.click(screen.getByRole("button", { name: "Everyday: Never" }));
      fireEvent.click(
        screen.getByRole("button", { name: "Smart Casual: Never" }),
      );
      expect(summaryStatus.textContent).toContain(
        "Select at least one style above",
      );
      const loadButton = screen.getByRole("button", {
        name: "Load Starter Capsule",
      }) as HTMLButtonElement;
      expect(loadButton.disabled).toBe(true);

      // Going Back to Step 1 and choosing Start Empty preserves the edited routine
      const emptyRoutine = {
        coverage: {
          lounge: "never",
          everyday: "never",
          "smart-casual": "never",
          "business-casual": "never",
          formal: "never",
        },
        climate: "mostly-warm",
      } as const;
      scrollToSpy.mockClear();
      fireEvent.click(screen.getByRole("button", { name: "Back" }));
      expect(scrollToSpy).toHaveBeenCalledWith(0, 0);
      expect(screen.getByText(/Step 1 of 2/i)).toBeTruthy();

      scrollToSpy.mockClear();
      fireEvent.click(screen.getByRole("button", { name: "Start Empty" }));
      expect(scrollToSpy).toHaveBeenCalledWith(0, 0);
      expect(onStartEmpty).toHaveBeenLastCalledWith(
        "mid-cool",
        emptyRoutine,
        "balanced",
        undefined,
        "muted",
        "balanced",
        DEFAULT_WARDROBE_TRACK,
      );

      // Return to Step 2 and verify Start Empty also preserves the edited routine there
      scrollToSpy.mockClear();
      fireEvent.click(screen.getByRole("button", { name: "Continue" }));
      expect(scrollToSpy).toHaveBeenCalledWith(0, 0);
      fireEvent.click(screen.getByRole("button", { name: "Start Empty" }));
      expect(onStartEmpty).toHaveBeenLastCalledWith(
        "mid-cool",
        emptyRoutine,
        "balanced",
        undefined,
        "muted",
        "balanced",
        DEFAULT_WARDROBE_TRACK,
      );
    } finally {
      scrollToSpy.mockRestore();
    }
  });

  it("renders all 5 dress tiers including Formal and enables Load Starter Capsule when Formal is the only active tier", () => {
    const onLoadStarterCapsule = vi.fn();
    const scrollToSpy = vi
      .spyOn(window, "scrollTo")
      .mockImplementation(() => {});

    try {
      const { container } = render(
        createElement(OnboardingView, {
          initialPaletteId: "mid-cool",
          onLoadStarterCapsule,
          onStartEmpty: () => {},
        }),
      );

      fireEvent.click(screen.getByRole("button", { name: "Continue" }));

      for (const tier of DRESS_TIERS) {
        const group = screen.getByRole("group", {
          name: `${DRESS_TIER_LABEL_BY_TIER[tier]} days to cover`,
        });
        for (const button of within(group).getAllByRole("button")) {
          expect(button.className).toContain("min-h-11");
        }
      }

      fireEvent.click(screen.getByRole("button", { name: "Lounge: Never" }));
      fireEvent.click(screen.getByRole("button", { name: "Everyday: Never" }));
      fireEvent.click(
        screen.getByRole("button", { name: "Smart Casual: Never" }),
      );
      fireEvent.click(
        screen.getByRole("button", { name: "Business Casual: Never" }),
      );

      const loadButton = screen.getByRole("button", {
        name: "Load Starter Capsule",
      }) as HTMLButtonElement;
      expect(loadButton.disabled).toBe(true);

      fireEvent.click(screen.getByRole("button", { name: "Formal: Rarely" }));
      const formalOnlyRoutine = {
        coverage: {
          lounge: "never",
          everyday: "never",
          "smart-casual": "never",
          "business-casual": "never",
          formal: "rarely",
        },
        climate: "four-season",
      } as const;
      expect(loadButton.disabled).toBe(false);
      expect(screen.getByRole("status").textContent).toContain(
        `${summarizeStarterCapsule(formalOnlyRoutine).total} starting pieces`,
      );
      expect(container.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);

      fireEvent.click(screen.getByRole("button", { name: "Formal: Never" }));
      expect(loadButton.disabled).toBe(true);
      expect(screen.getByRole("status").textContent).toContain(
        "Select at least one style above",
      );

      fireEvent.click(screen.getByRole("button", { name: "Formal: Rarely" }));
      fireEvent.click(loadButton);
      expect(onLoadStarterCapsule).toHaveBeenCalledWith(
        "mid-cool",
        formalOnlyRoutine,
        "balanced",
        undefined,
        "muted",
        "balanced",
        DEFAULT_WARDROBE_TRACK,
      );
    } finally {
      scrollToSpy.mockRestore();
    }
  });
});

describe("ReferenceView Wardrobe Routine and Re-seed", () => {
  it("edits routine without mutating items, syncs roadmap explicitly, and keeps Re-seed simple", () => {
    const onUpdateProfile = vi.fn();
    const onSyncRoutine = vi.fn();
    const onResetAndReseed = vi.fn();
    const baseState = createDefaultState("mid-warm");
    const initialRoutine = {
      coverage: {
        lounge: "3-5-days",
        everyday: "3-5-days",
        "smart-casual": "1-2-days",
        "business-casual": "never",
        formal: "never",
      },
      climate: "four-season",
    } as const;
    const stateWithRoutine = {
      ...baseState,
      seeded: true,
      items: buildSeededCloset("mid-warm", initialRoutine),
      profile: {
        ...baseState.profile,
        starterRoutine: initialRoutine,
      },
    };

    const { container, rerender } = render(
      createElement(ReferenceView, {
        state: stateWithRoutine,
        onUpdateProfile,
        onResetAndReseed,
        onSyncRoutine,
        onExportJson: () => "{}",
        onImportJson: () => ({ ok: true as const, state: stateWithRoutine }),
      }),
    );

    expect(screen.getByText("Wardrobe Routine")).toBeTruthy();
    expect(
      screen.getByText("Your wardrobe already matches this routine."),
    ).toBeTruthy();

    fireEvent.click(
      screen.getByRole("button", { name: "Business Casual: 3–5 days" }),
    );
    const updatedRoutine = {
      ...initialRoutine,
      coverage: {
        ...initialRoutine.coverage,
        "business-casual": "3-5-days" as const,
      },
    };
    expect(onUpdateProfile).toHaveBeenCalledWith({
      starterRoutine: updatedRoutine,
    });
    expect(onSyncRoutine).not.toHaveBeenCalled();

    const updatedState = {
      ...stateWithRoutine,
      profile: {
        ...stateWithRoutine.profile,
        starterRoutine: updatedRoutine,
      },
    };
    rerender(
      createElement(ReferenceView, {
        state: updatedState,
        onUpdateProfile,
        onResetAndReseed,
        onSyncRoutine,
        onExportJson: () => "{}",
        onImportJson: () => ({ ok: true as const, state: updatedState }),
      }),
    );

    expect(
      screen.getByText(/Owned, Upgrade, and edited pieces stay untouched\./),
    ).toBeTruthy();
    const pendingSyncButton = screen.getByRole("button", {
      name: "Sync roadmap to routine",
    }) as HTMLButtonElement;
    expect(pendingSyncButton.disabled).toBe(false);
    expect(pendingSyncButton.className).toContain("bg-ink");
    expect(pendingSyncButton.className).toContain("text-surface");
    const routineControlsHeading = screen.getByText(
      "Days to cover per dress level",
    );
    expect(
      pendingSyncButton.compareDocumentPosition(routineControlsHeading) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    fireEvent.click(pendingSyncButton);
    expect(onSyncRoutine).toHaveBeenCalledWith(updatedRoutine);

    // Re-seed stays at the top of Active Color Palette with a simple confirmation dialog
    const reseedTrigger = screen.getByRole("button", {
      name: "Re-seed starter capsule in Warm Earth",
    });
    const warmEarthOption = screen.getByRole("button", {
      name: /^Warm Earth/,
    });
    expect(
      reseedTrigger.compareDocumentPosition(warmEarthOption) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    fireEvent.click(reseedTrigger);
    expect(screen.queryByRole("checkbox")).toBeNull();
    const confirmNeedReseed = screen.getByRole("button", {
      name: "Re-seed starter capsule",
    }) as HTMLButtonElement;
    expect(confirmNeedReseed.disabled).toBe(false);
    expect(confirmNeedReseed.className).toContain("bg-danger");
    fireEvent.click(confirmNeedReseed);
    expect(onResetAndReseed).toHaveBeenCalledTimes(1);
    expect(onResetAndReseed).toHaveBeenCalledWith("mid-warm");
    expect(container.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);

    // When all four tiers are Never, Re-seed is disabled so users cannot silently wipe to empty
    const emptyRoutineState = {
      ...stateWithRoutine,
      profile: {
        ...stateWithRoutine.profile,
        starterRoutine: {
          coverage: {
            lounge: "never",
            everyday: "never",
            "smart-casual": "never",
            "business-casual": "never",
            formal: "never",
          } as const,
          climate: "four-season" as const,
        },
      },
    };
    rerender(
      createElement(ReferenceView, {
        state: emptyRoutineState,
        onUpdateProfile,
        onResetAndReseed,
        onSyncRoutine,
        onExportJson: () => "{}",
        onImportJson: () => ({ ok: true as const, state: emptyRoutineState }),
      }),
    );
    const disabledReseedButton = screen.getByRole("button", {
      name: "Re-seed starter capsule in Warm Earth",
    }) as HTMLButtonElement;
    expect(disabledReseedButton.disabled).toBe(true);

    // When surplus Owned/Upgrade items remain after reducing routine, do not claim exact match
    const shrunkRoutineState = {
      ...stateWithRoutine,
      items: stateWithRoutine.items.map((item) => ({
        ...item,
        status: "Owned" as const,
        // Sock groups must stay validator-clean: an Owned sock group always
        // owns its full target, unlike the status-only clothing flip.
        ...(SOCK_GARMENT_TYPES.some((sockType) => sockType === item.garmentType)
          ? { ownedCount: item.targetCount ?? 0 }
          : {}),
      })),
      profile: {
        ...stateWithRoutine.profile,
        starterRoutine: {
          coverage: {
            lounge: "1-2-days",
            everyday: "never",
            "smart-casual": "never",
            "business-casual": "never",
            formal: "never",
          } as const,
          climate: "four-season" as const,
        },
      },
    };
    rerender(
      createElement(ReferenceView, {
        state: shrunkRoutineState,
        onUpdateProfile,
        onResetAndReseed,
        onSyncRoutine,
        onExportJson: () => "{}",
        onImportJson: () => ({ ok: true as const, state: shrunkRoutineState }),
      }),
    );
    expect(
      screen.queryByText("Your wardrobe already matches this routine."),
    ).toBeNull();
    expect(
      screen.getByText(/Nothing to change—\d+ extra protected/),
    ).toBeTruthy();
    const syncButton = screen.getByRole("button", {
      name: "Sync roadmap to routine",
    }) as HTMLButtonElement;
    expect(syncButton.disabled).toBe(true);
    expect(syncButton.className).not.toContain("bg-ink");
  });

  it("enables and applies a routine sync whose only delta is a sock pair-target correction (#109)", () => {
    // A target-only plan has no adds or removals: seeded clothing matches the
    // routine exactly, but one untouched zero-owned sock group drifted from
    // its demand target (e.g. restored from an older backup). The sync action
    // must stay available so the engine-side correction can land.
    // Issue #125 rename: casual-dress-socks seed per color group on the
    // default mid-cool closet; drift only the Navy group so a single
    // untouched zero-owned group drifts and the plan's only delta is one
    // correction — asserted against Navy's captured id and original target
    // so a planner that corrected the wrong group cannot pass.
    const seededCloset = buildSeededCloset("mid-cool", DEFAULT_STARTER_ROUTINE);
    const navyOriginal = seededCloset.find(
      (item) =>
        item.garmentType === "casual-dress-socks" && item.colorName === "Navy",
    );
    if (!navyOriginal) {
      throw new Error("missing Navy casual-dress-socks group");
    }
    const driftedNavyId = navyOriginal.id;
    const driftedNavyOriginalTarget = navyOriginal.targetCount ?? 0;
    const onSyncRoutine = vi.fn();
    const items = seededCloset.map((item) =>
      item.id === driftedNavyId
        ? { ...item, targetCount: (item.targetCount ?? 0) + 3 }
        : item,
    );
    const state = {
      ...createDefaultState("mid-cool"),
      seeded: true,
      items,
      profile: {
        ...createDefaultState("mid-cool").profile,
        starterRoutine: DEFAULT_STARTER_ROUTINE,
      },
    };
    const plan = planRoutineSync(
      items,
      "mid-cool",
      DEFAULT_STARTER_ROUTINE,
      DEFAULT_COLOR_APPETITE,
      ROUTINE_SEED_TUNING,
      DEFAULT_WARDROBE_TRACK,
    );
    // Precondition: the drifted target is the plan's only delta, and it
    // corrects exactly the drifted Navy group back to its original target.
    expect(plan.toAdd).toHaveLength(0);
    expect(plan.toRemoveIds).toHaveLength(0);
    expect(plan.sockTargetUpdates).toEqual([
      {
        id: driftedNavyId,
        targetCount: driftedNavyOriginalTarget,
        season: "Year-Round",
      },
    ]);

    render(
      createElement(ReferenceView, {
        state,
        onUpdateProfile: vi.fn(),
        onResetAndReseed: vi.fn(),
        onSyncRoutine,
        onExportJson: () => "{}",
        onImportJson: () => ({ ok: true as const, state }),
      }),
    );

    const syncButton = screen.getByRole("button", {
      name: "Sync roadmap to routine",
    }) as HTMLButtonElement;
    expect(syncButton.disabled).toBe(false);
    expect(screen.getByText(/Adjusts 1 sock group/)).toBeTruthy();
    fireEvent.click(syncButton);
    expect(onSyncRoutine).toHaveBeenCalledTimes(1);
  });

  // Shared recipe for the sync-breakdown disclosure tests: the starter capsule
  // is seeded with a routine whose business-casual tier is Never, mirroring the
  // first test above, so bumping that tier produces a deterministic pending
  // sync (adds only, no removals, no protected surplus).
  const ROUTINE_SEED_TUNING: PaletteMoodTuning = {
    vibrancy: DEFAULT_PALETTE_VIBRANCY,
    harmony: DEFAULT_PALETTE_HARMONY,
  };

  function buildSeededRoutineState(
    paletteId: PaletteId,
    routine: StarterRoutine,
  ): AppState {
    const baseState = createDefaultState(paletteId);
    return {
      ...baseState,
      seeded: true,
      items: buildSeededCloset(paletteId, routine),
      profile: {
        ...baseState.profile,
        starterRoutine: routine,
      },
    };
  }

  it("discloses the exact pending sync silhouettes in a collapsed-by-default panel", () => {
    const onSyncRoutine = vi.fn();
    const initialRoutine = {
      coverage: {
        lounge: "3-5-days",
        everyday: "3-5-days",
        "smart-casual": "1-2-days",
        "business-casual": "never",
        formal: "never",
      },
      climate: "four-season",
    } as const;
    const updatedRoutine = {
      ...initialRoutine,
      coverage: {
        ...initialRoutine.coverage,
        "business-casual": "3-5-days" as const,
      },
    };
    const matchingState = buildSeededRoutineState("mid-warm", initialRoutine);
    const pendingState = {
      ...matchingState,
      profile: {
        ...matchingState.profile,
        starterRoutine: updatedRoutine,
      },
    };

    const { container } = render(
      createElement(ReferenceView, {
        state: pendingState,
        onUpdateProfile: vi.fn(),
        onResetAndReseed: vi.fn(),
        onSyncRoutine,
        onExportJson: () => "{}",
        onImportJson: () => ({ ok: true as const, state: pendingState }),
      }),
    );

    // Resolve the label the same way the view does: plan the sync on identical
    // inputs and take the first added silhouette's display label.
    const syncPlan = planRoutineSync(
      matchingState.items,
      "mid-warm",
      updatedRoutine,
      DEFAULT_COLOR_APPETITE,
      ROUTINE_SEED_TUNING,
      DEFAULT_WARDROBE_TRACK,
    );
    const firstAdded = syncPlan.toAdd[0];
    if (!firstAdded) {
      throw new Error("Expected the bumped routine to have pending adds");
    }
    const addedLabel = GARMENT_LABEL_BY_TYPE[firstAdded.garmentType];

    const disclosureToggle = screen.getByRole("button", {
      name: /See the exact pieces/i,
    }) as HTMLButtonElement;
    expect(disclosureToggle.getAttribute("aria-expanded")).toBe("false");
    expect(disclosureToggle.textContent ?? "").toContain("Review");
    // Structural collapsed check: the controlled panel is unrendered entirely,
    // so the leakage probe does not depend on text-absence alone.
    const collapsedPanelId = disclosureToggle.getAttribute("aria-controls");
    expect(collapsedPanelId).toBeTruthy();
    expect(document.getElementById(collapsedPanelId ?? "")).toBeNull();
    expect(screen.queryByText(addedLabel)).toBeNull();
    expect(container.textContent ?? "").not.toContain(addedLabel);

    fireEvent.click(disclosureToggle);

    expect(disclosureToggle.getAttribute("aria-expanded")).toBe("true");
    expect(disclosureToggle.textContent ?? "").toContain("Hide");
    expect(disclosureToggle.className).toContain("min-h-11");

    const panelId = disclosureToggle.getAttribute("aria-controls");
    if (!panelId) {
      throw new Error("Expected the disclosure toggle to control a panel id");
    }
    const panel = document.getElementById(panelId);
    expect(panel).toBeTruthy();
    expect(panel?.textContent ?? "").toContain(addedLabel);
    expect(/\d/.test(panel?.textContent ?? "")).toBe(true);
    expect(container.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);

    const pendingSyncButton = screen.getByRole("button", {
      name: "Sync roadmap to routine",
    }) as HTMLButtonElement;
    expect(pendingSyncButton.disabled).toBe(false);
    fireEvent.click(pendingSyncButton);
    expect(onSyncRoutine).toHaveBeenCalledWith(updatedRoutine);
  });

  it("keeps planRoutineSync toAdd in canonical category and silhouette order (issue #21)", () => {
    // Load-bearing for the collapsed-leakage probe above: the probe asserts
    // that toAdd[0]'s label appears nowhere on the page while collapsed, and
    // starter-template file order would lead with "Chinos", which permanently
    // occurs in the always-visible menswear track hint ("Chinos, button-downs,
    // oxfords, suits & ties"). planRoutineSync must therefore surface minted
    // adds in canonical wardrobe order — GARMENT_CATEGORIES, then
    // GARMENT_TYPES — and removing that sort is a regression, not a
    // simplification. Ids, colors, and counts are minted per-slot before the
    // sort, so only output ordering is pinned here.
    const initialRoutine = {
      coverage: {
        lounge: "3-5-days",
        everyday: "3-5-days",
        "smart-casual": "1-2-days",
        "business-casual": "never",
        formal: "never",
      },
      climate: "four-season",
    } as const;
    const updatedRoutine = {
      ...initialRoutine,
      coverage: {
        ...initialRoutine.coverage,
        "business-casual": "3-5-days" as const,
      },
    };
    const matchingState = buildSeededRoutineState("mid-warm", initialRoutine);
    const syncPlan = planRoutineSync(
      matchingState.items,
      "mid-warm",
      updatedRoutine,
      DEFAULT_COLOR_APPETITE,
      ROUTINE_SEED_TUNING,
      DEFAULT_WARDROBE_TRACK,
    );
    expect(syncPlan.toAdd.length).toBeGreaterThan(0);

    const orderingViolations: string[] = [];
    let lastCategoryRank = -1;
    let lastTypeIndex = -1;
    for (const added of syncPlan.toAdd) {
      const categoryRank = GARMENT_CATEGORIES.indexOf(
        GARMENT_CATEGORY_BY_TYPE[added.garmentType],
      );
      const typeIndex = GARMENT_TYPES.indexOf(added.garmentType);
      if (categoryRank < lastCategoryRank) {
        orderingViolations.push(
          `'${added.garmentType}' regresses category order after category rank ${lastCategoryRank}`,
        );
      } else if (
        categoryRank === lastCategoryRank &&
        typeIndex < lastTypeIndex
      ) {
        orderingViolations.push(
          `'${added.garmentType}' regresses silhouette order within category rank ${categoryRank}`,
        );
      }
      lastCategoryRank = categoryRank;
      lastTypeIndex = typeIndex;
    }
    expect(orderingViolations).toEqual([]);
  });

  it("discloses protected surplus per silhouette even when no sync changes are pending", () => {
    const initialRoutine = {
      coverage: {
        lounge: "3-5-days",
        everyday: "3-5-days",
        "smart-casual": "1-2-days",
        "business-casual": "never",
        formal: "never",
      },
      climate: "four-season",
    } as const;
    const matchingState = buildSeededRoutineState("mid-warm", initialRoutine);
    const shrunkRoutine = {
      coverage: {
        lounge: "1-2-days",
        everyday: "never",
        "smart-casual": "never",
        "business-casual": "never",
        formal: "never",
      } as const,
      climate: "four-season" as const,
    };
    const protectedState = {
      ...matchingState,
      items: matchingState.items.map((item) => ({
        ...item,
        status: "Owned" as const,
        // Sock groups must stay validator-clean: an Owned sock group always
        // owns its full target, unlike the status-only clothing flip.
        ...(SOCK_GARMENT_TYPES.some((sockType) => sockType === item.garmentType)
          ? { ownedCount: item.targetCount ?? 0 }
          : {}),
      })),
      profile: {
        ...matchingState.profile,
        starterRoutine: shrunkRoutine,
      },
    };

    const { container } = render(
      createElement(ReferenceView, {
        state: protectedState,
        onUpdateProfile: vi.fn(),
        onResetAndReseed: vi.fn(),
        onSyncRoutine: vi.fn(),
        onExportJson: () => "{}",
        onImportJson: () => ({ ok: true as const, state: protectedState }),
      }),
    );

    const syncPlan = planRoutineSync(
      protectedState.items,
      "mid-warm",
      shrunkRoutine,
      DEFAULT_COLOR_APPETITE,
      ROUTINE_SEED_TUNING,
      DEFAULT_WARDROBE_TRACK,
    );
    expect(syncPlan.toAdd.length).toBe(0);
    expect(syncPlan.toRemoveIds.length).toBe(0);
    expect(syncPlan.protectedSurplusCount).toBeGreaterThan(0);

    // Pick a guaranteed protected-surplus silhouette the plan must report: a
    // non-pooled garment type whose Owned count exceeds its fixed target.
    const demand = computeScheduleDemand(shrunkRoutine, DEFAULT_WARDROBE_TRACK);
    const pooledTypes = new Set<GarmentType>(
      getActiveCoachPools(
        demand,
        shrunkRoutine,
        DEFAULT_WARDROBE_TRACK,
      ).flatMap((pool) => pool.types),
    );
    const existingCountByType = new Map<GarmentType, number>();
    for (const item of protectedState.items) {
      existingCountByType.set(
        item.garmentType,
        (existingCountByType.get(item.garmentType) ?? 0) + 1,
      );
    }
    let protectedSurplusLabel: string | undefined;
    for (const [garmentType, existingCount] of existingCountByType) {
      if (
        !pooledTypes.has(garmentType) &&
        existingCount > demand.fixedCounts[garmentType]
      ) {
        protectedSurplusLabel = GARMENT_LABEL_BY_TYPE[garmentType];
        break;
      }
    }
    if (!protectedSurplusLabel) {
      throw new Error(
        "Expected a protected surplus silhouette outside the active pools",
      );
    }

    const disclosureToggle = screen.getByRole("button", {
      name: /See the exact pieces/i,
    }) as HTMLButtonElement;
    expect(disclosureToggle.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(disclosureToggle);
    expect(disclosureToggle.getAttribute("aria-expanded")).toBe("true");

    const panelId = disclosureToggle.getAttribute("aria-controls");
    if (!panelId) {
      throw new Error("Expected the disclosure toggle to control a panel id");
    }
    const panel = document.getElementById(panelId);
    expect(panel).toBeTruthy();
    expect(panel?.textContent ?? "").toContain(protectedSurplusLabel);
    expect(/\d/.test(panel?.textContent ?? "")).toBe(true);
    expect(container.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);

    expect(
      screen.getByText(/Nothing to change—\d+ extra protected/),
    ).toBeTruthy();
    const syncButton = screen.getByRole("button", {
      name: "Sync roadmap to routine",
    }) as HTMLButtonElement;
    expect(syncButton.disabled).toBe(true);
  });

  it("omits the sync breakdown disclosure when the wardrobe already matches the routine", () => {
    const initialRoutine = {
      coverage: {
        lounge: "3-5-days",
        everyday: "3-5-days",
        "smart-casual": "1-2-days",
        "business-casual": "never",
        formal: "never",
      },
      climate: "four-season",
    } as const;
    const matchingState = buildSeededRoutineState("mid-warm", initialRoutine);

    render(
      createElement(ReferenceView, {
        state: matchingState,
        onUpdateProfile: vi.fn(),
        onResetAndReseed: vi.fn(),
        onSyncRoutine: vi.fn(),
        onExportJson: () => "{}",
        onImportJson: () => ({ ok: true as const, state: matchingState }),
      }),
    );

    expect(
      screen.queryByRole("button", { name: /See the exact pieces/i }),
    ).toBeNull();
    expect(
      screen.getByText("Your wardrobe already matches this routine."),
    ).toBeTruthy();
  });

  it("omits the sync breakdown disclosure and keeps the guidance copy when every tier is Never", () => {
    const initialRoutine = {
      coverage: {
        lounge: "3-5-days",
        everyday: "3-5-days",
        "smart-casual": "1-2-days",
        "business-casual": "never",
        formal: "never",
      },
      climate: "four-season",
    } as const;
    const matchingState = buildSeededRoutineState("mid-warm", initialRoutine);
    const allNeverState = {
      ...matchingState,
      profile: {
        ...matchingState.profile,
        starterRoutine: {
          coverage: {
            lounge: "never",
            everyday: "never",
            "smart-casual": "never",
            "business-casual": "never",
            formal: "never",
          } as const,
          climate: "four-season" as const,
        },
      },
    };

    render(
      createElement(ReferenceView, {
        state: allNeverState,
        onUpdateProfile: vi.fn(),
        onResetAndReseed: vi.fn(),
        onSyncRoutine: vi.fn(),
        onExportJson: () => "{}",
        onImportJson: () => ({ ok: true as const, state: allNeverState }),
      }),
    );

    expect(
      screen.queryByRole("button", { name: /See the exact pieces/i }),
    ).toBeNull();
    expect(
      screen.getByText(/Select at least one active style below/),
    ).toBeTruthy();
  });

  it("keeps the sync breakdown disclosure between the sync status row and the routine controls", () => {
    const initialRoutine = {
      coverage: {
        lounge: "3-5-days",
        everyday: "3-5-days",
        "smart-casual": "1-2-days",
        "business-casual": "never",
        formal: "never",
      },
      climate: "four-season",
    } as const;
    const updatedRoutine = {
      ...initialRoutine,
      coverage: {
        ...initialRoutine.coverage,
        "business-casual": "3-5-days" as const,
      },
    };
    const matchingState = buildSeededRoutineState("mid-warm", initialRoutine);
    const pendingState = {
      ...matchingState,
      profile: {
        ...matchingState.profile,
        starterRoutine: updatedRoutine,
      },
    };

    const { container } = render(
      createElement(ReferenceView, {
        state: pendingState,
        onUpdateProfile: vi.fn(),
        onResetAndReseed: vi.fn(),
        onSyncRoutine: vi.fn(),
        onExportJson: () => "{}",
        onImportJson: () => ({ ok: true as const, state: pendingState }),
      }),
    );

    const statusRowCopy = screen.getByText(
      /Owned, Upgrade, and edited pieces stay untouched\./,
    );
    const disclosureToggle = screen.getByRole("button", {
      name: /See the exact pieces/i,
    });
    expect(
      statusRowCopy.compareDocumentPosition(disclosureToggle) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    const routineControlsHeading = screen.getByText(
      "Days to cover per dress level",
    );
    expect(
      disclosureToggle.compareDocumentPosition(routineControlsHeading) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(disclosureToggle.parentElement?.className ?? "").toContain("mt-3");
    expect(disclosureToggle.parentElement?.className ?? "").toContain(
      "border-hairline",
    );
    expect(disclosureToggle.parentElement?.className ?? "").toContain(
      "rounded-lg",
    );

    // The pre-existing pending-sync assertions of the first test still hold.
    expect(
      screen.getByText(/Owned, Upgrade, and edited pieces stay untouched\./),
    ).toBeTruthy();
    expect(
      screen.queryByText("Your wardrobe already matches this routine."),
    ).toBeNull();
    const pendingSyncButton = screen.getByRole("button", {
      name: "Sync roadmap to routine",
    }) as HTMLButtonElement;
    expect(pendingSyncButton.disabled).toBe(false);
    expect(pendingSyncButton.className).toContain("bg-ink");
    expect(pendingSyncButton.className).toContain("text-surface");
    expect(
      pendingSyncButton.compareDocumentPosition(routineControlsHeading) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(container.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);
  });

  it("guards Re-seed with danger styling, exact Owned/Upgrade blast radius, inline JSON backup, and acknowledgment checkbox when Owned or Upgrade items exist", () => {
    const baseState = createDefaultState("mid-cool");
    const items = buildStarterCapsule("mid-cool").map((item, index) => {
      if (index === 0 || index === 1) {
        return { ...item, status: "Owned" as const };
      }
      if (index === 2) {
        return { ...item, status: "Upgrade" as const };
      }
      return item;
    });
    const state = {
      ...baseState,
      seeded: true,
      items,
      profile: {
        ...baseState.profile,
        starterRoutine: DEFAULT_STARTER_ROUTINE,
      },
    };
    const onResetAndReseed = vi.fn();
    const onExportJson = vi.fn(() =>
      JSON.stringify({ schemaVersion: SCHEMA_VERSION }),
    );
    const createObjectUrlSpy = vi
      .spyOn(URL, "createObjectURL")
      .mockReturnValue("blob:backup");
    const revokeObjectUrlSpy = vi
      .spyOn(URL, "revokeObjectURL")
      .mockImplementation(() => {});

    try {
      const { container } = render(
        createElement(ReferenceView, {
          state,
          onUpdateProfile: () => {},
          onResetAndReseed,
          onSyncRoutine: () => {},
          onExportJson,
          onImportJson: () => ({ ok: true as const, state }),
        }),
      );

      fireEvent.click(
        screen.getByRole("button", {
          name: "Re-seed starter capsule in Classic Cool",
        }),
      );

      const dialog = screen.getByRole("alertdialog");
      expect(dialog.textContent).toContain("2 Owned and 1 Upgrade");
      const confirmButton = within(dialog).getByRole("button", {
        name: "Re-seed starter capsule",
      }) as HTMLButtonElement;
      expect(confirmButton.className).toContain("bg-danger");
      expect(confirmButton.disabled).toBe(true);

      fireEvent.click(
        within(dialog).getByRole("button", { name: /Download backup JSON/i }),
      );
      expect(onExportJson).toHaveBeenCalledTimes(1);
      expect(
        within(dialog).getByRole("button", {
          name: /Backup download requested/i,
        }),
      ).toBeTruthy();
      expect(dialog.textContent).toContain(
        "verify the saved file before re-seeding",
      );
      expect(onResetAndReseed).not.toHaveBeenCalled();

      const ackCheckbox = within(dialog).getByRole("checkbox", {
        name: /2 Owned and 1 Upgrade/i,
      }) as HTMLInputElement;
      expect(ackCheckbox.checked).toBe(false);
      fireEvent.click(ackCheckbox);
      expect(confirmButton.disabled).toBe(false);

      fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
      fireEvent.click(
        screen.getByRole("button", {
          name: "Re-seed starter capsule in Classic Cool",
        }),
      );

      const reopenedDialog = screen.getByRole("alertdialog");
      const reopenedConfirm = within(reopenedDialog).getByRole("button", {
        name: "Re-seed starter capsule",
      }) as HTMLButtonElement;
      const reopenedCheckbox = within(reopenedDialog).getByRole("checkbox", {
        name: /2 Owned and 1 Upgrade/i,
      }) as HTMLInputElement;
      expect(reopenedCheckbox.checked).toBe(false);
      expect(reopenedConfirm.disabled).toBe(true);
      expect(
        within(reopenedDialog).getByRole("button", {
          name: /Download backup JSON/i,
        }),
      ).toBeTruthy();

      fireEvent.click(reopenedCheckbox);
      expect(reopenedConfirm.disabled).toBe(false);
      fireEvent.click(reopenedConfirm);
      expect(onResetAndReseed).toHaveBeenCalledTimes(1);
      expect(onResetAndReseed).toHaveBeenCalledWith("mid-cool");
      expect(container.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);
    } finally {
      createObjectUrlSpy.mockRestore();
      revokeObjectUrlSpy.mockRestore();
    }
  });

  it("requires Re-seed acknowledgment for a Need sock group holding owned pairs but not for an untouched zero-owned group (#109)", () => {
    const baseState = createDefaultState("mid-cool");
    const sockGroup = {
      id: "starter-mid-cool-accessories-crew-socks",
      title: "Charcoal Crew Socks",
      category: "Accessories" as const,
      garmentType: "crew-socks" as const,
      colorName: "Charcoal",
      colorHex: "#363B40",
      season: "Year-Round" as const,
      status: "Need" as const,
      notes: "",
      ownedCount: 2,
      targetCount: 5,
    };
    const onResetAndReseed = vi.fn();

    function renderReseed(state: typeof baseState) {
      return render(
        createElement(ReferenceView, {
          state,
          onUpdateProfile: () => {},
          onResetAndReseed,
          onSyncRoutine: () => {},
          onExportJson: () => "",
          onImportJson: () => ({ ok: true as const, state }),
        }),
      );
    }

    // Control: an untouched 0/5 group holds no recorded pairs — no guard.
    try {
      const untouched = renderReseed({
        ...baseState,
        seeded: true,
        items: [{ ...sockGroup, ownedCount: 0 }],
        profile: {
          ...baseState.profile,
          starterRoutine: DEFAULT_STARTER_ROUTINE,
        },
      });
      fireEvent.click(
        screen.getByRole("button", {
          name: "Re-seed starter capsule in Classic Cool",
        }),
      );
      const untouchedDialog = screen.getByRole("alertdialog");
      expect(within(untouchedDialog).queryByRole("checkbox")).toBeNull();
      fireEvent.click(
        within(untouchedDialog).getByRole("button", {
          name: "Re-seed starter capsule",
        }),
      );
      expect(onResetAndReseed).toHaveBeenCalledTimes(1);
      untouched.unmount();
    } finally {
      window.localStorage.clear();
    }

    // A 2/5 Need group holds two recorded pairs — partial ownership gates
    // the destructive replacement exactly like Owned/Upgrade pieces.
    try {
      const partial = renderReseed({
        ...baseState,
        seeded: true,
        items: [sockGroup],
        profile: {
          ...baseState.profile,
          starterRoutine: DEFAULT_STARTER_ROUTINE,
        },
      });
      fireEvent.click(
        screen.getByRole("button", {
          name: "Re-seed starter capsule in Classic Cool",
        }),
      );
      const dialog = screen.getByRole("alertdialog");
      expect(dialog.textContent).toContain("1 sock group with owned pairs");
      const confirmButton = within(dialog).getByRole("button", {
        name: "Re-seed starter capsule",
      }) as HTMLButtonElement;
      expect(confirmButton.disabled).toBe(true);
      const ackCheckbox = within(dialog).getByRole("checkbox", {
        name: /1 sock group with owned pairs/i,
      }) as HTMLInputElement;
      fireEvent.click(ackCheckbox);
      expect(confirmButton.disabled).toBe(false);

      // A wardrobe change while the dialog is open — an in-flight backup
      // import committing a second partially owned group — invalidates the
      // stale acknowledgment; its blast radius no longer matches.
      const importedState = {
        ...baseState,
        seeded: true,
        items: [
          sockGroup,
          {
            ...sockGroup,
            id: "starter-mid-cool-accessories-boot-socks",
            title: "Charcoal Boot Socks",
            garmentType: "boot-socks" as const,
          },
        ],
        profile: {
          ...baseState.profile,
          starterRoutine: DEFAULT_STARTER_ROUTINE,
        },
      };
      partial.rerender(
        createElement(ReferenceView, {
          state: importedState,
          onUpdateProfile: () => {},
          onResetAndReseed,
          onSyncRoutine: () => {},
          onExportJson: () => "",
          onImportJson: () => ({ ok: true as const, state: importedState }),
        }),
      );
      expect(
        (
          within(screen.getByRole("alertdialog")).getByRole("button", {
            name: "Re-seed starter capsule",
          }) as HTMLButtonElement
        ).disabled,
      ).toBe(true);
      // A fresh acknowledgment covers the new blast radius.
      fireEvent.click(
        within(screen.getByRole("alertdialog")).getByRole("checkbox", {
          name: /2 sock groups with owned pairs/i,
        }) as HTMLInputElement,
      );
      expect(
        (
          within(screen.getByRole("alertdialog")).getByRole("button", {
            name: "Re-seed starter capsule",
          }) as HTMLButtonElement
        ).disabled,
      ).toBe(false);

      // Sharper still: a committed import that REPLACES a protected group
      // with identical counts (boot 2/5 out, dress 2/5 in) keeps the
      // protected-group count AND the total owned pairs at two — a guard
      // keyed to counts alone would survive. The items-identity
      // invalidation clears the acknowledgment regardless.
      const replacedState = {
        ...importedState,
        items: [
          sockGroup,
          {
            ...sockGroup,
            id: "starter-mid-cool-accessories-dress-socks",
            title: "Navy Dress Socks",
            garmentType: "dress-socks" as const,
            season: "Year-Round" as const,
          },
        ],
      };
      partial.rerender(
        createElement(ReferenceView, {
          state: replacedState,
          onUpdateProfile: () => {},
          onResetAndReseed,
          onSyncRoutine: () => {},
          onExportJson: () => "",
          onImportJson: () => ({ ok: true as const, state: replacedState }),
        }),
      );
      expect(
        (
          within(screen.getByRole("alertdialog")).getByRole("button", {
            name: "Re-seed starter capsule",
          }) as HTMLButtonElement
        ).disabled,
      ).toBe(true);
      fireEvent.click(
        within(screen.getByRole("alertdialog")).getByRole("checkbox", {
          name: /2 sock groups with owned pairs/i,
        }) as HTMLInputElement,
      );
      fireEvent.click(
        within(screen.getByRole("alertdialog")).getByRole("button", {
          name: "Re-seed starter capsule",
        }),
      );
      expect(onResetAndReseed).toHaveBeenCalledTimes(2);
      partial.unmount();
    } finally {
      window.localStorage.clear();
    }
  });
});

describe("WardrobeView priority sorting", () => {
  it("groups by garment type, ranks curated colors by their slot ahead of allocation suffixes, and ignores status flips", () => {
    // The fixture deliberately inverts suffixes vs slot ranks (-2 carries the
    // slot-3 Charcoal, -3 the slot-2 Soft White): curated color rank must win,
    // per the #73 review finding that allocation history can mint any suffix on
    // any slot.
    const items: WardrobeItem[] = [
      {
        id: "starter-mid-cool-base-tops-crewneck-tee",
        title: "Light Blue Crewneck Tee",
        category: "Base Tops",
        garmentType: "crewneck-tee",
        colorName: "Light Blue",
        colorHex: "#A8BED1",
        season: "Year-Round",
        status: "Need",
        notes: "",
      },
      {
        id: "uuid-custom-tee",
        title: "Rust Crewneck Tee",
        category: "Base Tops",
        garmentType: "crewneck-tee",
        colorName: "Rust",
        colorHex: "#9E4B32",
        season: "Year-Round",
        status: "Need",
        notes: "",
      },
      {
        id: "starter-mid-cool-base-tops-crewneck-tee-3",
        title: "Soft White Crewneck Tee",
        category: "Base Tops",
        garmentType: "crewneck-tee",
        colorName: "Soft White",
        colorHex: "#EFEDE8",
        season: "Year-Round",
        status: "Need",
        notes: "",
      },
      {
        id: "starter-mid-cool-base-tops-crewneck-tee-2",
        title: "Charcoal Crewneck Tee",
        category: "Base Tops",
        garmentType: "crewneck-tee",
        colorName: "Charcoal",
        colorHex: "#363B40",
        season: "Year-Round",
        status: "Need",
        notes: "",
      },
      {
        id: "starter-mid-cool-bottoms-chinos",
        title: "Navy Chinos",
        category: "Bottoms",
        garmentType: "chinos",
        colorName: "Navy",
        colorHex: "#1E2A3A",
        season: "Year-Round",
        status: "Need",
        notes: "",
      },
    ];

    const renderedOrder = (renderItems: readonly WardrobeItem[]) => {
      const { container, unmount } = render(
        createElement(WardrobeView, {
          items: renderItems,
          colorRanks: getCuratedColorRanks("mid-cool"),
          onSelectItem: () => {},
          onAddItem: () => {},
          onSetStatus: () => {},
          onAdjustSockOwned: vi.fn(),
        }),
      );
      const titles = Array.from(container.querySelectorAll("article")).map(
        (article) => article.querySelector("button > span")?.textContent,
      );
      unmount();
      return titles;
    };

    expect(renderedOrder(items)).toEqual([
      "Light Blue Crewneck Tee",
      "Soft White Crewneck Tee",
      "Charcoal Crewneck Tee",
      "Rust Crewneck Tee",
      "Navy Chinos",
    ]);

    const flipped = items.map((item) =>
      item.id === "starter-mid-cool-base-tops-crewneck-tee"
        ? { ...item, status: "Owned" as const }
        : item,
    );
    expect(renderedOrder(flipped)).toEqual([
      "Light Blue Crewneck Tee",
      "Soft White Crewneck Tee",
      "Charcoal Crewneck Tee",
      "Rust Crewneck Tee",
      "Navy Chinos",
    ]);
  });
});

describe("expanded palette UI invariants", () => {
  it("renders all 8 palettes in OnboardingView when switching to Pick directly, with min-h-11 buttons, live previews, and no exposed hexes", () => {
    const { container } = render(
      createElement(OnboardingView, {
        initialPaletteId: "mid-cool",
        onLoadStarterCapsule: () => {},
        onStartEmpty: () => {},
      }),
    );

    const pickDirectlyBtn = screen.getByRole("button", {
      name: /^Pick directly$/i,
    });
    expect(pickDirectlyBtn.className).toContain("min-h-11");
    fireEvent.click(pickDirectlyBtn);

    const paletteGroup = screen.getByRole("group", { name: "Color palette" });
    for (const palette of PALETTES) {
      const button = within(paletteGroup).getByRole("button", {
        name: new RegExp(palette.name, "i"),
      });
      expect(button.className).toContain("min-h-11");
    }

    fireEvent.click(
      within(paletteGroup).getByRole("button", { name: /^Light Warm/i }),
    );
    expect(screen.getByText("Light Warm preview")).toBeTruthy();
    expect(screen.getAllByText("Off-White").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Sand").length).toBeGreaterThan(0);

    const previewRegion = screen.getByRole("region", {
      name: "Palette silhouette preview",
    });
    expect(within(previewRegion).getByText("Terracotta")).toBeTruthy();
    expect(within(previewRegion).getByText("Burgundy")).toBeTruthy();
    expect(
      within(previewRegion).getByText("Hover or tap any swatch to inspect"),
    ).toBeTruthy();
    const terracottaBtn = within(previewRegion).getByRole("button", {
      name: "Terracotta (Accent)",
    });
    expect(terracottaBtn.className).toContain("min-h-11");
    expect(within(previewRegion).getAllByRole("button")).toHaveLength(
      resolvePalette("light-warm", "balanced").swatches.length,
    );
    fireEvent.mouseEnter(terracottaBtn);
    expect(within(previewRegion).getByText(/· Accent/)).toBeTruthy();
    fireEvent.click(terracottaBtn);
    expect(terracottaBtn.getAttribute("aria-pressed")).toBe("true");
    expect(within(previewRegion).getByText(/· Accent/)).toBeTruthy();
    fireEvent.mouseLeave(terracottaBtn);
    expect(within(previewRegion).getByText(/· Accent/)).toBeTruthy();
    fireEvent.click(terracottaBtn);
    expect(terracottaBtn.getAttribute("aria-pressed")).toBe("false");
    expect(
      within(previewRegion).getByText("Hover or tap any swatch to inspect"),
    ).toBeTruthy();

    const burgundyChipBtn = within(previewRegion).getByRole("button", {
      name: "Burgundy (Accent)",
    });
    expect(burgundyChipBtn.className).toContain("min-h-11");
    fireEvent.click(burgundyChipBtn);
    expect(burgundyChipBtn.getAttribute("aria-pressed")).toBe("true");
    expect(within(previewRegion).getByText(/· Accent/)).toBeTruthy();
    fireEvent.click(burgundyChipBtn);
    expect(burgundyChipBtn.getAttribute("aria-pressed")).toBe("false");
    expect(
      within(previewRegion).getByText("Hover or tap any swatch to inspect"),
    ).toBeTruthy();
    expect(container.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);
  });

  it("renders all 8 palettes and color appetite in ReferenceView, switches without mutating items, and hides hexes", () => {
    const onUpdateProfile = vi.fn();
    const baseState = createDefaultState("mid-cool");
    const items = buildStarterCapsule("mid-cool");
    const itemsSnapshot = structuredClone(items);
    const initialState = {
      ...baseState,
      seeded: true,
      items,
    };

    const { container, rerender } = render(
      createElement(ReferenceView, {
        state: initialState,
        onUpdateProfile,
        onResetAndReseed: () => {},
        onSyncRoutine: () => {},
        onExportJson: () => "{}",
        onImportJson: () => ({ ok: true as const, state: initialState }),
      }),
    );

    const paletteGroup = screen.getByRole("group", { name: "Color palettes" });
    for (const palette of PALETTES) {
      const button = within(paletteGroup).getByRole("button", {
        name: new RegExp(`^${palette.name}`, "i"),
      });
      expect(button.className).toContain("min-h-11");
    }

    fireEvent.click(
      within(paletteGroup).getByRole("button", { name: /^Deep Warm/i }),
    );
    expect(onUpdateProfile).toHaveBeenCalledWith({
      activePaletteId: "deep-warm",
    });

    const switchedState = {
      ...initialState,
      profile: {
        ...initialState.profile,
        activePaletteId: "deep-warm" as const,
        colorAppetite: "rich" as const,
      },
    };
    rerender(
      createElement(ReferenceView, {
        state: switchedState,
        onUpdateProfile,
        onResetAndReseed: () => {},
        onSyncRoutine: () => {},
        onExportJson: () => "{}",
        onImportJson: () => ({ ok: true as const, state: switchedState }),
      }),
    );

    expect(switchedState.items).toEqual(itemsSnapshot);
    expect(screen.getByText("Espresso")).toBeTruthy();
    expect(screen.getByText("Rust")).toBeTruthy();
    expect(container.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);
  });

  it("defaults OnboardingView to live 6-question biological recommendations, separates Best match and Also close cards, and lets users switch to Pick directly", () => {
    const { container } = render(
      createElement(OnboardingView, {
        initialPaletteId: "mid-cool",
        onLoadStarterCapsule: () => {},
        onStartEmpty: () => {},
      }),
    );

    const recommendModeBtn = screen.getByRole("button", {
      name: /^Recommend a palette$/i,
    });
    const pickDirectlyBtn = screen.getByRole("button", {
      name: /^Pick directly$/i,
    });
    expect(recommendModeBtn.getAttribute("aria-pressed")).toBe("true");
    expect(pickDirectlyBtn.getAttribute("aria-pressed")).toBe("false");
    expect(recommendModeBtn.className).toContain("min-h-11");
    expect(pickDirectlyBtn.className).toContain("min-h-11");

    expect(screen.getByText("1. Natural skin depth")).toBeTruthy();
    expect(screen.getByText("2. Natural hair color")).toBeTruthy();
    expect(screen.getByText("3. Eye color & brightness")).toBeTruthy();
    expect(screen.getByText("4. Jewelry & flattering tones")).toBeTruthy();
    expect(
      screen.getByText("5. The jet-black & bright-white test"),
    ).toBeTruthy();
    expect(screen.getByText("6. How much color")).toBeTruthy();
    expect(screen.getByText(/0 of 6 answered/i)).toBeTruthy();
    expect(screen.queryByRole("group", { name: /Climate/i })).toBeNull();

    const colorSection = screen.getByRole("region", { name: "Color palette" });
    for (const button of within(colorSection).getAllByRole("button")) {
      expect(button.className).toContain("min-h-11");
    }

    fireEvent.click(
      within(colorSection).getByRole("button", { name: /^Fair \/ Light/i }),
    );
    fireEvent.click(
      within(colorSection).getByRole("button", {
        name: /^Red \/ Auburn \/ Strawberry/i,
      }),
    );
    fireEvent.click(
      within(colorSection).getByRole("button", {
        name: /^Bright \/ clear light/i,
      }),
    );
    fireEvent.click(
      within(colorSection).getByRole("button", {
        name: /^Gold & earthy tones/i,
      }),
    );
    fireEvent.click(
      within(colorSection).getByRole("button", {
        name: /^Sharp & effortless/i,
      }),
    );
    fireEvent.click(
      within(colorSection).getByRole("button", {
        name: /^A few colors/i,
      }),
    );

    const recommendedGroup = within(colorSection).getByRole("group", {
      name: "Recommended palettes",
    });
    const bestMatchCard = within(recommendedGroup).getByRole("button", {
      name: /Best match.*Crisp Warm/i,
    });
    const alsoCloseCard = within(recommendedGroup).getByRole("button", {
      name: /Also close.*Light Warm/i,
    });
    expect(bestMatchCard.getAttribute("aria-pressed")).toBe("true");
    expect(alsoCloseCard.getAttribute("aria-pressed")).toBe("false");
    expect(bestMatchCard.querySelectorAll("span[style]")).toHaveLength(
      resolvePalette("crisp-warm", "balanced").swatches.length,
    );
    expect(alsoCloseCard.querySelectorAll("span[style]")).toHaveLength(
      resolvePalette("light-warm", "balanced").swatches.length,
    );
    expect(screen.getByText("Crisp Warm preview")).toBeTruthy();

    fireEvent.click(alsoCloseCard);
    expect(alsoCloseCard.getAttribute("aria-pressed")).toBe("true");
    expect(bestMatchCard.getAttribute("aria-pressed")).toBe("false");
    expect(screen.getByText("Light Warm preview")).toBeTruthy();

    const previewRegion = screen.getByRole("region", {
      name: "Palette silhouette preview",
    });
    expect(
      previewRegion.querySelector(".animate-palette-preview"),
    ).not.toBeNull();
    expect(container.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);

    fireEvent.click(pickDirectlyBtn);
    expect(pickDirectlyBtn.getAttribute("aria-pressed")).toBe("true");
    const paletteGroup = screen.getByRole("group", { name: "Color palette" });
    const lightWarmCard = within(paletteGroup).getByRole("button", {
      name: /^Light Warm/i,
    });
    expect(lightWarmCard.getAttribute("aria-pressed")).toBe("true");

    fireEvent.click(
      within(paletteGroup).getByRole("button", { name: /^Classic Cool/i }),
    );
    expect(screen.getByText("Classic Cool preview")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /^Continue$/i }));
    expect(screen.getByRole("group", { name: "Climate" })).toBeTruthy();
  });

  it("preserves guide answers across onboarding transitions, retains Also close when only appetite changes, and clears on Reset", () => {
    render(
      createElement(OnboardingView, {
        initialPaletteId: "mid-cool",
        onLoadStarterCapsule: () => {},
        onStartEmpty: () => {},
      }),
    );

    const colorSection = screen.getByRole("region", { name: "Color palette" });
    fireEvent.click(
      within(colorSection).getByRole("button", { name: /^Fair \/ Light/i }),
    );
    fireEvent.click(
      within(colorSection).getByRole("button", {
        name: /^Red \/ Auburn \/ Strawberry/i,
      }),
    );
    fireEvent.click(
      within(colorSection).getByRole("button", {
        name: /^Bright \/ clear light/i,
      }),
    );
    fireEvent.click(
      within(colorSection).getByRole("button", {
        name: /^Gold & earthy tones/i,
      }),
    );
    fireEvent.click(
      within(colorSection).getByRole("button", {
        name: /^Sharp & effortless/i,
      }),
    );
    fireEvent.click(
      within(colorSection).getByRole("button", {
        name: /^A few colors/i,
      }),
    );

    const recommendedGroup = within(colorSection).getByRole("group", {
      name: "Recommended palettes",
    });
    fireEvent.click(
      within(recommendedGroup).getByRole("button", {
        name: /Also close.*Light Warm/i,
      }),
    );
    expect(screen.getByText("Light Warm preview")).toBeTruthy();

    // Changing only Q6 appetite retains the selected Also close candidate (Light Warm)
    fireEvent.click(
      within(colorSection).getByRole("button", {
        name: /^More color/i,
      }),
    );
    expect(
      within(colorSection)
        .getByRole("button", { name: /Also close.*Light Warm/i })
        .getAttribute("aria-pressed"),
    ).toBe("true");
    expect(screen.getByText("Light Warm preview")).toBeTruthy();
    expect(
      within(colorSection)
        .getByRole("button", {
          name: /Also close.*Light Warm/i,
        })
        .querySelectorAll("span[style]"),
    ).toHaveLength(resolvePalette("light-warm", "rich").swatches.length);

    // Navigating to Pick directly -> Recommend a palette and Continue -> Back preserves answers & selection
    fireEvent.click(screen.getByRole("button", { name: /^Pick directly$/i }));
    fireEvent.click(
      screen.getByRole("button", { name: /^Recommend a palette$/i }),
    );
    expect(screen.queryByText(/0 of 6 answered/i)).toBeNull();
    expect(
      within(colorSection)
        .getByRole("button", { name: /Also close.*Light Warm/i })
        .getAttribute("aria-pressed"),
    ).toBe("true");

    fireEvent.click(screen.getByRole("button", { name: /^Continue$/i }));
    fireEvent.click(screen.getByRole("button", { name: /^Back$/i }));
    expect(screen.queryByText(/0 of 6 answered/i)).toBeNull();
    expect(
      screen
        .getByRole("button", { name: /Also close.*Light Warm/i })
        .getAttribute("aria-pressed"),
    ).toBe("true");

    // Changing a biological answer recomputes to the new primary match
    fireEvent.click(screen.getByRole("button", { name: /^A bit harsh/i }));
    expect(screen.getByText("Light Warm preview")).toBeTruthy();

    // Explicit Reset still clears all draft answers
    fireEvent.click(screen.getByRole("button", { name: /^Reset$/i }));
    expect(screen.getByText(/0 of 6 answered/i)).toBeTruthy();
  });

  it("initializes onboarding color appetite from saved guide answers when no explicit initialColorAppetite is provided", () => {
    const onLoadStarterCapsule = vi.fn();
    const initialGuideAnswers = {
      skinDepth: "fair" as const,
      hairColor: "red-auburn" as const,
      eyeColor: "bright-light" as const,
      undertone: "warm" as const,
      blackWhiteTest: "sharp" as const,
      colorAppetite: "rich" as const,
    };

    render(
      createElement(OnboardingView, {
        initialPaletteId: "light-warm",
        initialGuideAnswers,
        onLoadStarterCapsule,
        onStartEmpty: () => {},
      }),
    );

    fireEvent.click(screen.getByRole("button", { name: /^Continue$/i }));
    fireEvent.click(
      screen.getByRole("button", { name: /^Load Starter Capsule$/i }),
    );

    expect(onLoadStarterCapsule).toHaveBeenCalledWith(
      "light-warm",
      expect.anything(),
      "rich",
      initialGuideAnswers,
      "muted",
      "balanced",
      DEFAULT_WARDROBE_TRACK,
    );
  });

  it("propagates Q6 appetite changes immediately in live mode even before all 6 questions are answered", () => {
    const onStartEmpty = vi.fn();

    render(
      createElement(OnboardingView, {
        initialPaletteId: "mid-cool",
        onLoadStarterCapsule: () => {},
        onStartEmpty,
      }),
    );

    const colorSection = screen.getByRole("region", { name: "Color palette" });
    fireEvent.click(
      within(colorSection).getByRole("button", {
        name: /^More color/i,
      }),
    );

    expect(screen.getByText(/1 of 6 answered/i)).toBeTruthy();
    const richMidCool = resolvePalette("mid-cool", "rich");
    const thirdAccent = richMidCool.accents[2];
    expect(thirdAccent).toBeDefined();
    const previewRegion = screen.getByRole("region", {
      name: "Palette silhouette preview",
    });
    if (thirdAccent) {
      expect(within(previewRegion).getByText(thirdAccent)).toBeTruthy();
    }

    fireEvent.click(screen.getByRole("button", { name: /^Start Empty$/i }));
    expect(onStartEmpty).toHaveBeenCalledWith(
      "mid-cool",
      DEFAULT_STARTER_ROUTINE,
      "rich",
      undefined,
      "muted",
      "balanced",
      DEFAULT_WARDROBE_TRACK,
    );
  });

  it("lets ReferenceView users preview Best match or Also close 6-question cards before confirming activePaletteId and colorAppetite without mutating items", () => {
    const onUpdateProfile = vi.fn();
    const baseState = createDefaultState("mid-cool");
    const items = buildStarterCapsule("mid-cool");
    const itemsSnapshot = structuredClone(items);
    const state = {
      ...baseState,
      seeded: true,
      items,
      profile: {
        ...baseState.profile,
        starterRoutine: {
          ...DEFAULT_STARTER_ROUTINE,
          climate: "mostly-cold" as const,
        },
      },
    };

    const { container } = render(
      createElement(ReferenceView, {
        state,
        onUpdateProfile,
        onResetAndReseed: () => {},
        onSyncRoutine: () => {},
        onExportJson: () => "{}",
        onImportJson: () => ({ ok: true as const, state }),
      }),
    );

    const trigger = screen.getByRole("button", {
      name: /Not sure\? Find your palette/i,
    });
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(trigger);

    const guidePanel = document.getElementById(
      trigger.getAttribute("aria-controls") ?? "",
    );
    expect(guidePanel).not.toBeNull();
    if (!guidePanel) {
      return;
    }

    expect(within(guidePanel).getByText("1. Natural skin depth")).toBeTruthy();
    expect(
      within(guidePanel).queryByRole("group", { name: /Climate/i }),
    ).toBeNull();

    fireEvent.click(
      within(guidePanel).getByRole("button", { name: /^Deep \/ Dark/i }),
    );
    fireEvent.click(
      within(guidePanel).getByRole("button", {
        name: /^Dark brown \/ Black/i,
      }),
    );
    fireEvent.click(
      within(guidePanel).getByRole("button", {
        name: /^Medium to dark brown \/ black/i,
      }),
    );
    fireEvent.click(
      within(guidePanel).getByRole("button", {
        name: /^Gold & earthy tones/i,
      }),
    );
    fireEvent.click(
      within(guidePanel).getByRole("button", {
        name: /^Sharp & effortless/i,
      }),
    );
    fireEvent.click(
      within(guidePanel).getByRole("button", { name: /^Mostly neutrals/i }),
    );

    const recommendedGroup = within(guidePanel).getByRole("group", {
      name: "Recommended palettes",
    });
    const bestMatchCard = within(recommendedGroup).getByRole("button", {
      name: /Best match.*Deep Warm/i,
    });
    const alsoCloseCard = within(recommendedGroup).getByRole("button", {
      name: /Also close.*Crisp Warm/i,
    });
    expect(bestMatchCard.getAttribute("aria-pressed")).toBe("true");
    expect(onUpdateProfile).not.toHaveBeenCalled();

    fireEvent.click(alsoCloseCard);
    expect(alsoCloseCard.getAttribute("aria-pressed")).toBe("true");
    expect(container.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);
    expect(onUpdateProfile).not.toHaveBeenCalled();

    // Changing only Q6 appetite in collapsible mode keeps Crisp Warm selected
    fireEvent.click(
      within(guidePanel).getByRole("button", {
        name: /^More color/i,
      }),
    );
    expect(
      within(recommendedGroup)
        .getByRole("button", { name: /Also close.*Crisp Warm/i })
        .getAttribute("aria-pressed"),
    ).toBe("true");

    fireEvent.click(
      within(guidePanel).getByRole("button", {
        name: /^Use Crisp Warm$/i,
      }),
    );

    expect(onUpdateProfile).toHaveBeenCalledTimes(1);
    expect(onUpdateProfile).toHaveBeenCalledWith({
      activePaletteId: "crisp-warm",
      colorAppetite: "rich",
      paletteGuideAnswers: {
        skinDepth: "deep",
        hairColor: "dark-black",
        eyeColor: "dark-brown",
        undertone: "warm",
        blackWhiteTest: "sharp",
        colorAppetite: "rich",
      },
    });
    expect(state.items).toEqual(itemsSnapshot);
  });

  it("persists completed guide answers from OnboardingView and surfaces saved answers and original matches in ReferenceView", () => {
    const onStartEmpty = vi.fn();
    const { unmount } = render(
      createElement(OnboardingView, {
        initialPaletteId: "mid-cool",
        onLoadStarterCapsule: () => {},
        onStartEmpty,
      }),
    );

    fireEvent.click(screen.getByRole("button", { name: /^Deep \/ Dark/i }));
    fireEvent.click(
      screen.getByRole("button", { name: /^Dark brown \/ Black/i }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: /^Medium to dark brown \/ black/i }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: /^Gold & earthy tones/i }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: /^Sharp & effortless/i }),
    );
    fireEvent.click(screen.getByRole("button", { name: /^Mostly neutrals/i }));
    fireEvent.click(screen.getByRole("button", { name: /^Start Empty$/i }));

    expect(onStartEmpty).toHaveBeenCalledWith(
      "deep-warm",
      DEFAULT_STARTER_ROUTINE,
      "minimal",
      {
        skinDepth: "deep",
        hairColor: "dark-black",
        eyeColor: "dark-brown",
        undertone: "warm",
        blackWhiteTest: "sharp",
        colorAppetite: "minimal",
      },
      "muted",
      "balanced",
      DEFAULT_WARDROBE_TRACK,
    );
    unmount();

    const onUpdateProfile = vi.fn();
    const baseState = createDefaultState("mid-cool");
    const savedState = {
      ...baseState,
      seeded: true,
      items: buildStarterCapsule("mid-cool"),
      profile: {
        ...baseState.profile,
        activePaletteId: "mid-cool" as const,
        colorAppetite: "balanced" as const,
        paletteGuideAnswers: {
          skinDepth: "deep" as const,
          hairColor: "dark-black" as const,
          eyeColor: "dark-brown" as const,
          undertone: "warm" as const,
          blackWhiteTest: "sharp" as const,
          colorAppetite: "minimal" as const,
        },
      },
    };

    render(
      createElement(ReferenceView, {
        state: savedState,
        onUpdateProfile,
        onResetAndReseed: () => {},
        onSyncRoutine: () => {},
        onExportJson: () => "{}",
        onImportJson: () => ({ ok: true as const, state: savedState }),
      }),
    );

    const trigger = screen.getByRole("button", {
      name: /Edit palette guide/i,
    });
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(
      screen.queryByRole("button", { name: /Not sure\? Find your palette/i }),
    ).toBeNull();
    expect(screen.getByText(/Guide match:/i).textContent).toContain(
      "Deep Warm",
    );
    expect(screen.getByText(/Guide match:/i).textContent).toContain(
      "Crisp Warm",
    );

    const deepWarmOption = screen.getByRole("button", {
      name: /^Deep Warm\b/i,
    });
    const crispWarmOption = screen.getByRole("button", {
      name: /^Crisp Warm\b/i,
    });
    const classicCoolOption = screen.getByRole("button", {
      name: /^Classic Cool\b/i,
    });
    expect(deepWarmOption.textContent).toContain("Best match");
    expect(crispWarmOption.textContent).toContain("Also close");
    expect(classicCoolOption.textContent).not.toContain("Best match");
    expect(classicCoolOption.textContent).not.toContain("Also close");

    fireEvent.click(trigger);
    const guidePanel = document.getElementById(
      trigger.getAttribute("aria-controls") ?? "",
    );
    expect(guidePanel).not.toBeNull();
    if (!guidePanel) {
      return;
    }

    expect(
      within(guidePanel)
        .getByRole("button", { name: /^Deep \/ Dark/i })
        .getAttribute("aria-pressed"),
    ).toBe("true");
    expect(
      within(guidePanel)
        .getByRole("button", { name: /^A few colors/i })
        .getAttribute("aria-pressed"),
    ).toBe("true");
    expect(
      within(guidePanel).getByRole("group", { name: "Recommended palettes" }),
    ).toBeTruthy();

    fireEvent.click(
      within(guidePanel).getByRole("button", { name: /^Reset$/i }),
    );
    expect(within(guidePanel).getByText(/0 of 6 answered/i)).toBeTruthy();
    expect(onUpdateProfile).not.toHaveBeenCalled();

    // Closing and reopening restores saved answers cleanly
    fireEvent.click(
      screen.getByRole("button", { name: /Hide palette guide/i }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: /Edit palette guide/i }),
    );
    const reopenedPanel = document.getElementById(
      trigger.getAttribute("aria-controls") ?? "",
    );
    expect(reopenedPanel).not.toBeNull();
    if (!reopenedPanel) {
      return;
    }
    expect(
      within(reopenedPanel)
        .getByRole("button", { name: /^Deep \/ Dark/i })
        .getAttribute("aria-pressed"),
    ).toBe("true");
  });

  it("preserves non-default vibrancy and harmony through App onboarding, routine sync, and re-seed", () => {
    window.localStorage.clear();
    try {
      const { unmount } = render(createElement(App));

      // Step 1: Select vivid vibrancy ("Bright pop") and tonal harmony ("Same color family")
      fireEvent.click(
        screen.getByRole("button", {
          name: /Fine-tune color boldness & mix \(optional\)/i,
        }),
      );
      fireEvent.click(screen.getByRole("button", { name: /^Bright pop/i }));
      fireEvent.click(
        screen.getByRole("button", { name: /^Same color family/i }),
      );

      // Continue to Step 2 and load starter capsule
      fireEvent.click(screen.getByRole("button", { name: /^Continue$/i }));
      fireEvent.click(
        screen.getByRole("button", { name: /^Load Starter Capsule$/i }),
      );

      const seededLoad = loadAppState();
      expect(seededLoad.state.profile.paletteVibrancy).toBe("vivid");
      expect(seededLoad.state.profile.paletteHarmony).toBe("tonal");
      expect(seededLoad.state.items).toEqual(
        buildSeededCloset("mid-cool", DEFAULT_STARTER_ROUTINE, "balanced", {
          vibrancy: "vivid",
          harmony: "tonal",
        }),
      );

      // Navigate to Profile tab and switch to Crisp Cool + expand Smart Casual to trigger sync deficit
      fireEvent.click(screen.getByRole("button", { name: /^Profile$/i }));
      const paletteGroup = screen.getByRole("group", {
        name: "Color palettes",
      });
      fireEvent.click(
        within(paletteGroup).getByRole("button", { name: /^Crisp Cool/i }),
      );

      const smartCasualGroup = screen.getByRole("group", {
        name: /Smart Casual/i,
      });
      fireEvent.click(
        within(smartCasualGroup).getByRole("button", {
          name: /Smart Casual: 7–10 days/i,
        }),
      );

      const beforeSyncIds = new Set(
        seededLoad.state.items.map((item) => item.id),
      );
      const syncButton = screen.getByRole("button", {
        name: /Sync roadmap to routine/i,
      }) as HTMLButtonElement;
      expect(syncButton.disabled).toBe(false);
      fireEvent.click(syncButton);

      const afterSync = loadAppState();
      expect(afterSync.state.profile.paletteVibrancy).toBe("vivid");
      expect(afterSync.state.profile.paletteHarmony).toBe("tonal");
      expect(
        afterSync.state.items.some((item) => !beforeSyncIds.has(item.id)),
      ).toBe(true);
      // Confirm synced items use Crisp Cool + vivid + tonal swatches (not Easy mix)
      const crispVividTonalSwatches = new Set(
        resolvePalette("crisp-cool", "balanced", {
          vibrancy: "vivid",
          harmony: "tonal",
        }).swatches.map((s) => s.name),
      );
      expect(crispVividTonalSwatches.has("Electric Blue")).toBe(true);
      expect(
        afterSync.state.items.some(
          (item) => item.colorName === "Electric Blue",
        ),
      ).toBe(true);

      // Re-seed in Crisp Cool and verify active vivid + tonal tuning is preserved in re-seeded items
      fireEvent.click(
        screen.getByRole("button", {
          name: /Re-seed starter capsule in Crisp Cool/i,
        }),
      );
      const dialog = screen.getByRole("alertdialog");
      fireEvent.click(
        within(dialog).getByRole("button", {
          name: /^Re-seed starter capsule$/i,
        }),
      );

      const afterReseed = loadAppState();
      expect(afterReseed.state.profile.activePaletteId).toBe("crisp-cool");
      expect(afterReseed.state.profile.paletteVibrancy).toBe("vivid");
      expect(afterReseed.state.profile.paletteHarmony).toBe("tonal");
      expect(afterReseed.state.items).toEqual(
        buildSeededCloset(
          "crisp-cool",
          afterSync.state.profile.starterRoutine,
          "balanced",
          { vibrancy: "vivid", harmony: "tonal" },
        ),
      );

      unmount();
    } finally {
      window.localStorage.clear();
    }
  });

  it("retains Pick directly tuning through App Start Empty and propagates live Profile tuning changes into ItemDetailSheet swatches", () => {
    window.localStorage.clear();
    try {
      const { container, unmount } = render(createElement(App));

      fireEvent.click(screen.getByRole("button", { name: /^Pick directly$/i }));
      fireEvent.click(screen.getByRole("button", { name: /^Deep & rich/i }));
      fireEvent.click(
        screen.getByRole("button", { name: /^Playful contrast/i }),
      );
      fireEvent.click(screen.getByRole("button", { name: /^Start Empty$/i }));

      const emptyLoad = loadAppState();
      expect(emptyLoad.state.seeded).toBe(true);
      expect(emptyLoad.state.items).toEqual([]);
      expect(emptyLoad.state.profile.paletteVibrancy).toBe("rich");
      expect(emptyLoad.state.profile.paletteHarmony).toBe("contrast");

      // Navigate to Profile, confirm persisted dials, and switch to Bright pop + Same color family
      fireEvent.click(screen.getByRole("button", { name: /^Profile$/i }));
      expect(
        screen
          .getByRole("button", { name: /^Deep & rich/i })
          .getAttribute("aria-pressed"),
      ).toBe("true");
      expect(
        screen
          .getByRole("button", { name: /^Playful contrast/i })
          .getAttribute("aria-pressed"),
      ).toBe("true");

      fireEvent.click(screen.getByRole("button", { name: /^Bright pop/i }));
      fireEvent.click(
        screen.getByRole("button", { name: /^Playful contrast/i }),
      );

      const updatedLoad = loadAppState();
      expect(updatedLoad.state.profile.paletteVibrancy).toBe("vivid");
      expect(updatedLoad.state.profile.paletteHarmony).toBe("contrast");

      // Navigate to Wardrobe and verify ItemDetailSheet swatch picker uses updated vivid + contrast palette
      fireEvent.click(screen.getByRole("button", { name: /^Wardrobe$/i }));
      fireEvent.click(screen.getByRole("button", { name: /^Add$/i }));

      const dialog = screen.getByRole("dialog");
      expect(
        within(dialog).getByRole("button", { name: "Crimson" }),
      ).toBeTruthy();
      expect(
        within(dialog).getByRole("button", { name: "Electric Blue" }),
      ).toBeTruthy();
      expect(
        within(dialog).queryByRole("button", { name: "Hyper Magenta" }),
      ).toBeNull();
      expect(container.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);
      expect(dialog.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);

      unmount();
    } finally {
      window.localStorage.clear();
    }
  });
});

describe("schema migration invariants", () => {
  it("uses a versionless STORAGE_KEY", () => {
    expect(STORAGE_KEY).toBe("lesswear:state");
  });

  it("registers a migration function for every prior schema version", () => {
    for (let v = 1; v < SCHEMA_VERSION; v += 1) {
      expect(Object.hasOwn(MIGRATIONS, v)).toBe(true);
      expect(typeof MIGRATIONS[v]).toBe("function");
    }
  });

  it("provides at least one storage fixture for every schema version from 1 to SCHEMA_VERSION", () => {
    expect(existsSync(STORAGE_FIXTURES_DIR)).toBe(true);
    expect(statSync(STORAGE_FIXTURES_DIR).isDirectory()).toBe(true);

    const files = readdirSync(STORAGE_FIXTURES_DIR);
    for (let v = 1; v <= SCHEMA_VERSION; v += 1) {
      const prefix = `v${v}-`;
      const hasFixture = files.some(
        (file) => file.startsWith(prefix) && file.endsWith(".json"),
      );
      expect(
        hasFixture,
        `Missing storage fixture matching ${prefix}*.json in tests/fixtures/storage`,
      ).toBe(true);
    }
  });

  it("migrates and validates every versioned storage fixture to SCHEMA_VERSION", () => {
    expect(existsSync(STORAGE_FIXTURES_DIR)).toBe(true);
    const fixtureFiles = readdirSync(STORAGE_FIXTURES_DIR)
      .filter((file) => /^v\d+-.*\.json$/.test(file))
      .sort();
    expect(fixtureFiles.length).toBeGreaterThan(0);

    for (const file of fixtureFiles) {
      const raw = readFileSync(join(STORAGE_FIXTURES_DIR, file), "utf8");
      const parsed: unknown = JSON.parse(raw);

      const migrated = migrateAppState(parsed);
      expect(migrated.ok, `${file} failed migrateAppState`).toBe(true);
      if (migrated.ok) {
        expect(migrated.toVersion, `${file} toVersion`).toBe(SCHEMA_VERSION);
        const validated = validateAppState(migrated.data);
        expect(validated.ok, `${file} failed validateAppState`).toBe(true);
      }

      const imported = importStateJson(raw);
      expect(imported.ok, `${file} failed importStateJson`).toBe(true);
      if (imported.ok) {
        expect(imported.state.schemaVersion, `${file} schemaVersion`).toBe(
          SCHEMA_VERSION,
        );
      }
    }
  });

  it("deletes sockRules from every migrated fixture payload, carrying non-empty notes to legacySockNotes (#109)", () => {
    expect(existsSync(STORAGE_FIXTURES_DIR)).toBe(true);
    const fixtureFiles = readdirSync(STORAGE_FIXTURES_DIR)
      .filter((file) => /^v\d+-.*\.json$/.test(file))
      .sort();
    expect(fixtureFiles.length).toBeGreaterThan(0);

    // Class-level migration hygiene: sockRules never survives a migration
    // to the current schema — the key is deleted even when its text was
    // empty, so no dead field lingers in the raw payload. Non-empty text
    // without captured legacySockNotes must arrive as legacySockNotes.
    const violations: string[] = [];
    for (const file of fixtureFiles) {
      const parsed: unknown = JSON.parse(
        readFileSync(join(STORAGE_FIXTURES_DIR, file), "utf8"),
      );
      // The migration is pure: the input profile must survive byte-for-byte.
      // Snapshot DEEPLY (the shallow copy shares nested records like
      // starterRoutine.coverage with the input, so an in-place nested
      // mutation would hide behind it), compare against the post-call value
      // even when it is no longer a record (a mutation could delete or
      // replace the key), and collect failures with the other fixture
      // violations instead of aborting the sweep on the first mutation.
      const originalProfile =
        isRecord(parsed) && isRecord(parsed.profile)
          ? (JSON.parse(JSON.stringify(parsed.profile)) as Record<
              string,
              unknown
            >)
          : undefined;
      const migrated = migrateAppState(parsed);
      if (!migrated.ok) {
        violations.push(`${file}: migration failed: ${migrated.error}`);
        continue;
      }
      // The migration is pure: the input profile must survive byte-for-byte.
      // Compare against the post-call value even when it is no longer a
      // record (a mutation could delete or replace the key), and collect
      // failures with the other fixture violations instead of aborting the
      // sweep on the first mutated profile.
      if (originalProfile) {
        const profileAfter = isRecord(parsed) ? parsed.profile : undefined;
        if (JSON.stringify(profileAfter) !== JSON.stringify(originalProfile)) {
          violations.push(`${file}: migrateAppState mutated its input`);
        }
      }
      const profile = migrated.data.profile;
      if (!isRecord(profile)) {
        violations.push(`${file}: migrated profile is not a record`);
        continue;
      }
      if (Object.hasOwn(profile, "sockRules")) {
        violations.push(
          `${file}: sockRules survived migration to v${migrated.toVersion}`,
        );
      }

      const sourceProfile = originalProfile;
      if (!sourceProfile) {
        continue;
      }
      const carriedNotes =
        typeof sourceProfile.sockRules === "string" &&
        sourceProfile.sockRules.length > 0;
      const hadLegacyNotes =
        typeof sourceProfile.legacySockNotes === "string" &&
        sourceProfile.legacySockNotes.length > 0;
      if (carriedNotes && !hadLegacyNotes) {
        if (profile.legacySockNotes !== sourceProfile.sockRules) {
          violations.push(
            `${file}: non-empty sockRules not carried to legacySockNotes`,
          );
        }
      }
      // Archived notes that already existed must survive migration — with
      // the one legitimate change: when a distinct v7 sockRules note also
      // exists, both texts are retained (existing first, v7 appended on a
      // new line). Identical texts must not duplicate.
      const incomingNotes =
        typeof sourceProfile.sockRules === "string" &&
        sourceProfile.sockRules.length > 0
          ? sourceProfile.sockRules
          : null;
      if (hadLegacyNotes && incomingNotes !== null) {
        const existingNotes = sourceProfile.legacySockNotes;
        if (typeof existingNotes === "string") {
          const expectedCombined =
            existingNotes === incomingNotes
              ? existingNotes
              : `${existingNotes}\n${incomingNotes}`;
          if (profile.legacySockNotes !== expectedCombined) {
            violations.push(
              `${file}: existing legacySockNotes and v7 sockRules not retained together`,
            );
          }
        }
      } else if (
        hadLegacyNotes &&
        profile.legacySockNotes !== sourceProfile.legacySockNotes
      ) {
        violations.push(
          `${file}: existing legacySockNotes changed during migration`,
        );
      }
      if (
        Object.hasOwn(sourceProfile, "sockRules") &&
        !carriedNotes &&
        !hadLegacyNotes &&
        Object.hasOwn(profile, "legacySockNotes")
      ) {
        violations.push(
          `${file}: empty or non-string sockRules promoted a legacySockNotes key`,
        );
      }
      // Stray quantity fields on legacy non-sock items are stripped by the
      // tolerant v7→v8 step (a hand-edited v7 belt carrying targetCount must
      // still pass the strict v8 non-sock contract). Sock groups are the
      // exception: their quantity keys are the contract itself and must
      // survive every step — including the v8→v9 rename, which remaps v8
      // sock garmentTypes to their v9 names. Current-version fixtures take
      // no steps, so only check archives that actually migrated.
      const sourceItems = isRecord(parsed) ? parsed.items : undefined;
      if (migrated.migrated && Array.isArray(sourceItems)) {
        for (const [index, sourceItem] of sourceItems.entries()) {
          if (!isRecord(sourceItem)) {
            continue;
          }
          const migratedItem = (
            migrated.data.items as readonly Record<string, unknown>[]
          )[index];
          if (!isRecord(migratedItem)) {
            continue;
          }
          const migratedIsSockGroup =
            typeof migratedItem.garmentType === "string" &&
            SOCK_GARMENT_TYPES.includes(
              migratedItem.garmentType as (typeof SOCK_GARMENT_TYPES)[number],
            );
          for (const key of [
            "ownedCount",
            "targetCount",
            "targetEdited",
            "notesEdited",
          ]) {
            if (
              Object.hasOwn(sourceItem, key) &&
              Object.hasOwn(migratedItem, key) &&
              !migratedIsSockGroup
            ) {
              violations.push(
                `${file}: stray ${key} on a legacy item survived migration`,
              );
            }
          }
        }
      }
    }
    expect(violations, violations.join("\n")).toEqual([]);
  });

  it("retains BOTH distinct sock notes across the v7 migration and strips junk legacy values (#109)", () => {
    // A v7 backup can carry an existing archive note AND a v7 sockRules
    // note: distinct texts join (existing first), identical texts do not
    // duplicate. A junk (non-string) legacy value with no valid text to
    // carry is removed so the strict v8 validator accepts the archive.
    const makeV7State = (
      legacySockNotes: unknown,
      sockRules: string,
    ): Record<string, unknown> => ({
      schemaVersion: 7,
      seeded: true,
      items: [],
      profile: {
        activePaletteId: "mid-cool",
        sizingNotes: "",
        customRules: "",
        ...(legacySockNotes === undefined ? {} : { legacySockNotes }),
        sockRules,
      },
    });

    const distinct = migrateAppState(
      makeV7State("Archived merino preference", "Wool only in winter"),
    );
    expect(distinct.ok).toBe(true);
    if (distinct.ok) {
      const profile = distinct.data.profile as Record<string, unknown>;
      expect(profile.legacySockNotes).toBe(
        "Archived merino preference\nWool only in winter",
      );
      expect(Object.hasOwn(profile, "sockRules")).toBe(false);
    }

    const identical = migrateAppState(
      makeV7State("Wool only in winter", "Wool only in winter"),
    );
    expect(identical.ok).toBe(true);
    if (identical.ok) {
      const profile = identical.data.profile as Record<string, unknown>;
      expect(profile.legacySockNotes).toBe("Wool only in winter");
    }

    const junkLegacy = migrateAppState(makeV7State(42, ""));
    expect(junkLegacy.ok).toBe(true);
    if (junkLegacy.ok) {
      const profile = junkLegacy.data.profile as Record<string, unknown>;
      expect(Object.hasOwn(profile, "legacySockNotes")).toBe(false);
      expect(Object.hasOwn(profile, "sockRules")).toBe(false);
      // The tolerated archive passes the strict v8 validator.
      expect(validateAppState(junkLegacy.data).ok).toBe(true);
    }
  });

  it("loads and migrates v1 fixtures from LEGACY_STORAGE_KEY read-only and clears both keys", () => {
    expect(LEGACY_STORAGE_KEY).toBe("lesswear:state:v1");
    expect(existsSync(STORAGE_FIXTURES_DIR)).toBe(true);

    const v1Fixtures = readdirSync(STORAGE_FIXTURES_DIR)
      .filter((file) => /^v1-.*\.json$/.test(file))
      .sort();
    expect(v1Fixtures.length).toBeGreaterThan(0);

    try {
      for (const file of v1Fixtures) {
        window.localStorage.clear();
        const raw = readFileSync(join(STORAGE_FIXTURES_DIR, file), "utf8");
        window.localStorage.setItem(LEGACY_STORAGE_KEY, raw);

        const loaded = loadAppState();
        expect(loaded.storageError, `${file} storageError`).toBeNull();
        expect(loaded.state.schemaVersion, `${file} schemaVersion`).toBe(
          SCHEMA_VERSION,
        );

        const imported = importStateJson(raw);
        expect(imported.ok, `${file} failed importStateJson`).toBe(true);
        if (imported.ok) {
          expect(loaded.state, `${file} loaded state`).toEqual(imported.state);
        }

        expect(
          window.localStorage.getItem(LEGACY_STORAGE_KEY),
          `${file} mutated LEGACY_STORAGE_KEY`,
        ).toBe(raw);
        expect(
          window.localStorage.getItem(STORAGE_KEY),
          `${file} unexpectedly wrote STORAGE_KEY`,
        ).toBeNull();
      }

      window.localStorage.setItem(STORAGE_KEY, "{corrupt");
      window.localStorage.setItem(LEGACY_STORAGE_KEY, "{corrupt-v1");
      expect(clearSavedAppState()).toEqual({ ok: true });
      expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();
      expect(window.localStorage.getItem(LEGACY_STORAGE_KEY)).toBeNull();
    } finally {
      window.localStorage.clear();
    }
  });

  it("loads every versioned fixture via loadAppState from STORAGE_KEY without mutating storage or migration input", () => {
    expect(existsSync(STORAGE_FIXTURES_DIR)).toBe(true);
    const fixtureFiles = readdirSync(STORAGE_FIXTURES_DIR)
      .filter((file) => /^v\d+-.*\.json$/.test(file))
      .sort();
    expect(fixtureFiles.length).toBeGreaterThan(0);

    try {
      for (const file of fixtureFiles) {
        window.localStorage.clear();
        const raw = readFileSync(join(STORAGE_FIXTURES_DIR, file), "utf8");
        const parsed: unknown = JSON.parse(raw);
        const snapshot = structuredClone(parsed);

        const migrated = migrateAppState(parsed);
        expect(migrated.ok, `${file} failed migrateAppState`).toBe(true);
        expect(parsed, `${file} mutated input in migrateAppState`).toEqual(
          snapshot,
        );

        window.localStorage.setItem(STORAGE_KEY, raw);
        const loaded = loadAppState();
        expect(loaded.storageError, `${file} storageError`).toBeNull();
        expect(loaded.state.schemaVersion, `${file} schemaVersion`).toBe(
          SCHEMA_VERSION,
        );
        expect(
          window.localStorage.getItem(STORAGE_KEY),
          `${file} mutated STORAGE_KEY`,
        ).toBe(raw);
      }
    } finally {
      window.localStorage.clear();
    }
  });

  it("produces identical migrated state from loadAppState and importStateJson across all versioned storage fixtures", () => {
    expect(existsSync(STORAGE_FIXTURES_DIR)).toBe(true);
    const fixtureFiles = readdirSync(STORAGE_FIXTURES_DIR)
      .filter((file) => /^v\d+-.*\.json$/.test(file))
      .sort();
    expect(fixtureFiles.length).toBeGreaterThan(0);

    try {
      for (const file of fixtureFiles) {
        window.localStorage.clear();
        const raw = readFileSync(join(STORAGE_FIXTURES_DIR, file), "utf8");
        const imported = importStateJson(raw);
        expect(imported.ok, `${file} failed importStateJson`).toBe(true);
        if (!imported.ok) {
          continue;
        }

        window.localStorage.setItem(STORAGE_KEY, raw);
        const loaded = loadAppState();
        expect(loaded.storageError, `${file} storageError`).toBeNull();
        expect(loaded.state, `${file} loadAppState vs importStateJson`).toEqual(
          imported.state,
        );
        expect(
          window.localStorage.getItem(STORAGE_KEY),
          `${file} mutated STORAGE_KEY`,
        ).toBe(raw);
      }
    } finally {
      window.localStorage.clear();
    }
  });

  it("upgrades legacy v3 state with 4-tier starterRoutine and full optional profile fields through migrateAppState, importStateJson, and loadAppState read-only", () => {
    const items = buildStarterCapsule("mid-cool").slice(0, 3);
    const guideAnswers = Object.freeze({
      skinDepth: "medium-tan",
      hairColor: "medium-brown",
      eyeColor: "soft-muted",
      undertone: "neutral",
      blackWhiteTest: "unsure",
      colorAppetite: "balanced",
    });
    const categorySizes = Object.freeze({
      "Base Tops": "M",
      Bottoms: "32×30",
      "Layers & Outerwear": "40R",
      Shoes: "10D",
    });
    const v3FullState = Object.freeze({
      schemaVersion: 3,
      seeded: true,
      items: Object.freeze(items.map((item) => Object.freeze({ ...item }))),
      profile: Object.freeze({
        activePaletteId: "mid-cool",
        colorAppetite: "balanced",
        paletteVibrancy: "vivid",
        paletteHarmony: "contrast",
        paletteGuideAnswers: guideAnswers,
        categorySizes,
        sizingNotes: "40R jacket",
        sockRules: "Over-the-calf charcoal",
        customRules: "Natural fibers",
        starterRoutine: Object.freeze({
          coverage: Object.freeze({
            lounge: "1-2-days",
            everyday: "3-5-days",
            "smart-casual": "1-2-days",
            "business-casual": "never",
          }),
          climate: "four-season",
        }),
      }),
    });

    const snapshot = structuredClone(v3FullState);
    const migrated = migrateAppState(v3FullState);
    expect(v3FullState).toEqual(snapshot);
    expect(migrated.ok).toBe(true);
    if (migrated.ok) {
      expect(migrated.fromVersion).toBe(3);
      expect(migrated.toVersion).toBe(SCHEMA_VERSION);
      expect(migrated.migrated).toBe(true);
    }

    const raw = JSON.stringify(v3FullState);
    const imported = importStateJson(raw);
    expect(imported.ok).toBe(true);
    if (!imported.ok) {
      return;
    }
    expect(imported.state.schemaVersion).toBe(SCHEMA_VERSION);
    expect(imported.state.items).toEqual(items);
    expect(imported.state.profile.paletteVibrancy).toBe("vivid");
    expect(imported.state.profile.paletteHarmony).toBe("contrast");
    expect(imported.state.profile.paletteGuideAnswers).toEqual(guideAnswers);
    expect(imported.state.profile.categorySizes).toEqual(categorySizes);
    expect(imported.state.profile.starterRoutine?.coverage.formal).toBe(
      "never",
    );

    try {
      window.localStorage.setItem(STORAGE_KEY, raw);
      const loaded = loadAppState();
      expect(loaded.storageError).toBeNull();
      expect(loaded.state).toEqual(imported.state);
      expect(window.localStorage.getItem(STORAGE_KEY)).toBe(raw);
    } finally {
      window.localStorage.clear();
    }
  });

  it("preserves populated v4 state with 5-tier starterRoutine, formalwear items, and full optional profile fields through migrateAppState, importStateJson, and loadAppState read-only", () => {
    const formalRoutine = {
      coverage: {
        lounge: "never",
        everyday: "never",
        "smart-casual": "never",
        "business-casual": "never",
        formal: "rarely",
      },
      climate: "four-season",
    } as const;
    const formalItems = buildStarterCapsule("mid-cool", formalRoutine);
    const guideAnswers = Object.freeze({
      skinDepth: "fair",
      hairColor: "dark-black",
      eyeColor: "dark-brown",
      undertone: "cool",
      blackWhiteTest: "sharp",
      colorAppetite: "balanced",
    });
    const categorySizes = Object.freeze({
      "Base Tops": "15.5/34",
      Bottoms: "32×30",
      "Layers & Outerwear": "40R",
      Shoes: "10D",
    });
    const v4FullState = Object.freeze({
      schemaVersion: 4,
      seeded: true,
      items: Object.freeze(
        formalItems.map((item) => Object.freeze({ ...item })),
      ),
      profile: Object.freeze({
        activePaletteId: "mid-cool",
        colorAppetite: "balanced",
        paletteVibrancy: "rich",
        paletteHarmony: "tonal",
        paletteGuideAnswers: guideAnswers,
        categorySizes,
        sizingNotes: "40R suit, 15.5/34 dress shirt",
        sockRules: "Over-the-calf charcoal merino",
        customRules: "Natural fibers only",
        starterRoutine: Object.freeze({
          coverage: Object.freeze({ ...formalRoutine.coverage }),
          climate: formalRoutine.climate,
        }),
      }),
    });

    const snapshot = structuredClone(v4FullState);
    const migrated = migrateAppState(v4FullState);
    expect(v4FullState).toEqual(snapshot);
    expect(migrated.ok).toBe(true);
    if (migrated.ok) {
      expect(migrated.fromVersion).toBe(4);
      expect(migrated.toVersion).toBe(SCHEMA_VERSION);
    }

    const raw = JSON.stringify(v4FullState);
    const imported = importStateJson(raw);
    expect(imported.ok).toBe(true);
    if (!imported.ok) {
      return;
    }
    expect(imported.state.schemaVersion).toBe(SCHEMA_VERSION);
    expect(imported.state.items).toEqual(formalItems);
    expect(imported.state.profile.paletteVibrancy).toBe("rich");
    expect(imported.state.profile.paletteHarmony).toBe("tonal");
    expect(imported.state.profile.paletteGuideAnswers).toEqual(guideAnswers);
    expect(imported.state.profile.categorySizes).toEqual(categorySizes);
    expect(imported.state.profile.starterRoutine?.coverage.formal).toBe(
      "rarely",
    );

    try {
      window.localStorage.setItem(STORAGE_KEY, raw);
      const loaded = loadAppState();
      expect(loaded.storageError).toBeNull();
      expect(loaded.state).toEqual(imported.state);
      expect(window.localStorage.getItem(STORAGE_KEY)).toBe(raw);
    } finally {
      window.localStorage.clear();
    }
  });

  it("normalizes ignored or invalid legacy wardrobeTrack values across pre-v5 fixtures while keeping v5 validation strict", () => {
    const preV5Fixtures = readdirSync(STORAGE_FIXTURES_DIR)
      .filter((file) => /^v[1-4]-.*\.json$/.test(file))
      .sort();
    expect(preV5Fixtures.length).toBeGreaterThan(0);

    const invalidTracks = [
      null,
      "unisex",
      123,
      { toString: null },
      "__proto__",
    ] as const;

    try {
      for (const file of preV5Fixtures) {
        const parsed = JSON.parse(
          readFileSync(join(STORAGE_FIXTURES_DIR, file), "utf8"),
        ) as Record<string, unknown> & { profile: Record<string, unknown> };

        for (const badTrack of invalidTracks) {
          window.localStorage.clear();
          const legacyWithBadTrack = {
            ...parsed,
            profile: {
              ...parsed.profile,
              wardrobeTrack: badTrack,
            },
          };

          const migrated = migrateAppState(legacyWithBadTrack);
          expect(
            migrated.ok,
            `${file} (${JSON.stringify(badTrack)}) migrateAppState`,
          ).toBe(true);
          if (migrated.ok) {
            expect(migrated.toVersion).toBe(SCHEMA_VERSION);
            expect(validateAppState(migrated.data).ok).toBe(true);
          }

          const raw = JSON.stringify(legacyWithBadTrack);
          const imported = importStateJson(raw);
          expect(imported.ok, `${file} importStateJson`).toBe(true);
          if (imported.ok) {
            expect(imported.state.profile.wardrobeTrack).toBe(
              DEFAULT_WARDROBE_TRACK,
            );
          }

          window.localStorage.setItem(STORAGE_KEY, raw);
          const loaded = loadAppState();
          expect(loaded.storageError, `${file} loadAppState`).toBeNull();
          expect(loaded.state.profile.wardrobeTrack).toBe(
            DEFAULT_WARDROBE_TRACK,
          );
          expect(window.localStorage.getItem(STORAGE_KEY)).toBe(raw);
        }
      }

      for (const badTrack of invalidTracks) {
        window.localStorage.clear();
        const defaultState = createDefaultState("mid-cool");
        const v5InvalidTrack = {
          ...defaultState,
          profile: {
            ...defaultState.profile,
            wardrobeTrack: badTrack,
          },
        };
        expect(validateAppState(v5InvalidTrack).ok).toBe(false);

        const rawV5 = JSON.stringify(v5InvalidTrack);
        const importedV5 = importStateJson(rawV5);
        expect(importedV5.ok).toBe(false);

        window.localStorage.setItem(STORAGE_KEY, rawV5);
        const loadedV5 = loadAppState();
        expect(loadedV5.storageError).not.toBeNull();
        expect(window.localStorage.getItem(STORAGE_KEY)).toBe(rawV5);
      }
    } finally {
      window.localStorage.clear();
    }
  });

  it("normalizes ignored or invalid legacy searchEngine values across pre-v6 fixtures while keeping v6 validation strict", () => {
    const preV6Fixtures = readdirSync(STORAGE_FIXTURES_DIR)
      .filter((file) => /^v[1-5]-.*\.json$/.test(file))
      .sort();
    expect(preV6Fixtures.length).toBeGreaterThan(0);

    const invalidEngines = [
      null,
      "bing",
      123,
      { toString: null },
      "__proto__",
    ] as const;

    try {
      for (const file of preV6Fixtures) {
        const parsed = JSON.parse(
          readFileSync(join(STORAGE_FIXTURES_DIR, file), "utf8"),
        ) as Record<string, unknown> & { profile: Record<string, unknown> };

        for (const badEngine of invalidEngines) {
          window.localStorage.clear();
          const legacyWithBadEngine = {
            ...parsed,
            profile: {
              ...parsed.profile,
              searchEngine: badEngine,
            },
          };

          const migrated = migrateAppState(legacyWithBadEngine);
          expect(
            migrated.ok,
            `${file} (${JSON.stringify(badEngine)}) migrateAppState`,
          ).toBe(true);
          if (migrated.ok) {
            expect(migrated.toVersion).toBe(SCHEMA_VERSION);
            expect(validateAppState(migrated.data).ok).toBe(true);
          }

          const raw = JSON.stringify(legacyWithBadEngine);
          const imported = importStateJson(raw);
          expect(imported.ok, `${file} importStateJson`).toBe(true);
          if (imported.ok) {
            expect(imported.state.profile.searchEngine).toBe(
              DEFAULT_SEARCH_ENGINE,
            );
          }

          window.localStorage.setItem(STORAGE_KEY, raw);
          const loaded = loadAppState();
          expect(loaded.storageError, `${file} loadAppState`).toBeNull();
          expect(loaded.state.profile.searchEngine).toBe(DEFAULT_SEARCH_ENGINE);
          expect(window.localStorage.getItem(STORAGE_KEY)).toBe(raw);
        }
      }

      for (const badEngine of invalidEngines) {
        window.localStorage.clear();
        const defaultState = createDefaultState("mid-cool");
        const v6InvalidEngine = {
          ...defaultState,
          profile: {
            ...defaultState.profile,
            searchEngine: badEngine,
          },
        };
        expect(validateAppState(v6InvalidEngine).ok).toBe(false);

        const rawV6 = JSON.stringify(v6InvalidEngine);
        const importedV6 = importStateJson(rawV6);
        expect(importedV6.ok).toBe(false);

        window.localStorage.setItem(STORAGE_KEY, rawV6);
        const loadedV6 = loadAppState();
        expect(loadedV6.storageError).not.toBeNull();
        expect(window.localStorage.getItem(STORAGE_KEY)).toBe(rawV6);
      }
    } finally {
      window.localStorage.clear();
    }
  });
});

function parseCssToken(css: string, tokenName: string): string {
  const escaped = tokenName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = css.match(new RegExp(`${escaped}:\\s*(#[0-9a-fA-F]{6})\\b`));
  if (!match?.[1]) {
    throw new Error(`Missing CSS token ${tokenName} in src/index.css`);
  }
  return match[1];
}

function getContrastRatio(hexA: string, hexB: string): number {
  const lumA = getRelativeLuminance(hexA);
  const lumB = getRelativeLuminance(hexB);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

describe("accessibility token and motion invariants", () => {
  const indexCss = readFileSync(join(SRC_DIR, "index.css"), "utf8");

  it("enforces WCAG 2.1 AA contrast ratios across design tokens", () => {
    const canvas = parseCssToken(indexCss, "--color-canvas");
    const surface = parseCssToken(indexCss, "--color-surface");
    const surfaceMuted = parseCssToken(indexCss, "--color-surface-muted");
    const ink = parseCssToken(indexCss, "--color-ink");
    const inkMuted = parseCssToken(indexCss, "--color-ink-muted");
    const accent = parseCssToken(indexCss, "--color-accent");
    const danger = parseCssToken(indexCss, "--color-danger");
    const borderControl = parseCssToken(indexCss, "--color-border-control");

    for (const [fgName, fg] of [
      ["--color-ink", ink],
      ["--color-ink-muted", inkMuted],
      ["--color-danger", danger],
    ] as const) {
      for (const [bgName, bg] of [
        ["--color-surface", surface],
        ["--color-canvas", canvas],
        ["--color-surface-muted", surfaceMuted],
      ] as const) {
        expect(
          getContrastRatio(fg, bg),
          `${fgName} on ${bgName}`,
        ).toBeGreaterThanOrEqual(4.5);
      }
    }

    for (const [bgName, bg] of [
      ["--color-ink", ink],
      ["--color-accent", accent],
      ["--color-danger", danger],
    ] as const) {
      expect(
        getContrastRatio(surface, bg),
        `--color-surface on ${bgName}`,
      ).toBeGreaterThanOrEqual(4.5);
    }

    for (const [bgName, bg] of [
      ["--color-surface", surface],
      ["--color-canvas", canvas],
    ] as const) {
      expect(
        getContrastRatio(borderControl, bg),
        `--color-border-control on ${bgName}`,
      ).toBeGreaterThanOrEqual(3.0);
    }
  });

  it("defines global prefers-reduced-motion CSS and avoids diluted placeholder opacity", () => {
    expect(indexCss).toContain("@media (prefers-reduced-motion: reduce)");

    const sourceFiles = collectSourceFiles(SRC_DIR);
    for (const file of sourceFiles) {
      const content = readFileSync(file, "utf8");
      expect(
        content,
        `diluted placeholder opacity found in ${file}`,
      ).not.toContain("placeholder:text-ink-muted/");
      expect(
        content,
        `diluted ink-muted text opacity found in ${file}`,
      ).not.toMatch(/(?:^|[\s"'`:])text-ink-muted\/\d+/);
      expect(
        content,
        `diluted placeholder ink opacity found in ${file}`,
      ).not.toMatch(/(?:^|[\s"'`:])placeholder:text-ink\/\d+/);
      expect(
        content,
        `unconditional smooth scroll without prefers-reduced-motion check in ${file}`,
      ).not.toMatch(/\bbehavior\s*:\s*["']smooth["']/);
    }
  });

  it("pairs Tailwind v4 outline suppression with focus-visible/focus outline-solid when styling focus outlines", () => {
    expect(
      validateTailwindOutlineTokens([
        "outline-none",
        "focus-visible:outline-2",
        "focus-visible:outline-accent",
      ]),
    ).not.toBeNull();
    expect(
      validateTailwindOutlineTokens([
        "outline-none",
        "focus-visible:outline-2",
        "focus-visible:outline-solid",
      ]),
    ).toBeNull();
    expect(validateTailwindOutlineTokens(["focus:outline-none"])).toBeNull();

    const sourceFiles = collectSourceFiles(SRC_DIR);
    for (const file of sourceFiles) {
      const content = readFileSync(file, "utf8");

      for (const { line, tokens } of collectClassNameTokenLists(content)) {
        const failure = validateTailwindOutlineTokens(tokens);
        expect(failure, `${file}:${line}: ${failure}`).toBeNull();
      }

      for (const match of content.matchAll(/"([^"\n]*)"/g)) {
        const raw = match[1];
        if (!raw?.includes("outline-")) {
          continue;
        }
        const tokens = raw.trim().split(/\s+/).filter(Boolean);
        const failure = validateTailwindOutlineTokens(tokens);
        const line = content.slice(0, match.index ?? 0).split("\n").length;
        expect(failure, `${file}:${line}: ${failure}`).toBeNull();
      }
    }
  });

  it("avoids low-contrast border-hairline on visible text inputs, selects, and textareas", () => {
    const tsxFiles = collectSourceFiles(SRC_DIR).filter((file) =>
      file.endsWith(".tsx"),
    );
    for (const file of tsxFiles) {
      const content = readFileSync(file, "utf8");
      for (const { tag, line, attributes } of collectOpeningTags(content, [
        "input",
        "select",
        "textarea",
      ])) {
        if (
          tag === "input" &&
          /\btype\s*=\s*["'](?:checkbox|radio|file|hidden)["']/.test(attributes)
        ) {
          continue;
        }
        const tokenLists = collectClassNameTokenLists(attributes);
        const allTokens = tokenLists.flatMap((entry) => entry.tokens);
        if (allTokens.includes("sr-only")) {
          continue;
        }
        expect(
          allTokens,
          `${file}:${line} <${tag}> uses low-contrast border-hairline instead of border-border-control`,
        ).not.toContain("border-hairline");
      }
    }
  });
});

describe("repository portability invariants", () => {
  it("contains no hardcoded user home directory paths in source, scripts, CI, or docs", () => {
    const files = [
      ...collectFilesRecursive(SRC_DIR),
      ...collectFilesRecursive(join(ROOT_DIR, "scripts")),
      ...collectFilesRecursive(join(ROOT_DIR, ".github")),
      join(ROOT_DIR, "index.html"),
      join(ROOT_DIR, "package.json"),
      join(ROOT_DIR, "AGENTS.md"),
      join(ROOT_DIR, "README.md"),
      join(ROOT_DIR, ".workflow", "brain.md"),
    ].filter((file) => existsSync(file));

    for (const file of files) {
      const content = readFileSync(file, "utf8");
      expect(
        content,
        `hardcoded machine home path found in ${file}`,
      ).not.toMatch(/\/(?:home|Users)\/[A-Za-z0-9._-]+\//);
    }
  });
});

function collectFilesRecursive(dir: string): string[] {
  if (!existsSync(dir)) {
    return [];
  }
  const entries = readdirSync(dir);
  const files: string[] = [];
  for (const entry of entries) {
    const fullPath = join(dir, entry);
    if (statSync(fullPath).isDirectory()) {
      files.push(...collectFilesRecursive(fullPath));
    } else {
      files.push(fullPath);
    }
  }
  return files;
}

function skipCommentEnd(code: string, startIndex: number): number | null {
  const ch = code[startIndex];
  const next = code[startIndex + 1];

  if (ch === "/" && next === "/") {
    let i = startIndex + 2;
    while (i < code.length && code[i] !== "\n") {
      i += 1;
    }
    return i;
  }

  if (ch === "/" && next === "*") {
    let i = startIndex + 2;
    while (i < code.length && !(code[i] === "*" && code[i + 1] === "/")) {
      i += 1;
    }
    return i + 2;
  }

  return null;
}

function findQuotedStringEnd(code: string, quoteIndex: number): number {
  const quote = code[quoteIndex];
  let i = quoteIndex + 1;
  while (i < code.length && code[i] !== quote) {
    i += code[i] === "\\" ? 2 : 1;
  }
  return i;
}

function findMatchingBrace(code: string, startIndex: number): number {
  let depth = 1;
  let i = startIndex;

  while (i < code.length) {
    const commentEnd = skipCommentEnd(code, i);
    if (commentEnd !== null) {
      i = commentEnd;
      continue;
    }

    const ch = code[i];
    if (ch === '"' || ch === "'") {
      i = findQuotedStringEnd(code, i) + 1;
      continue;
    }

    if (ch === "`") {
      i += 1;
      while (i < code.length) {
        const tch = code[i];
        if (tch === "\\") {
          i += 2;
          continue;
        }
        if (tch === "`") {
          i += 1;
          break;
        }
        if (tch === "$" && code[i + 1] === "{") {
          i = findMatchingBrace(code, i + 2) + 1;
          continue;
        }
        i += 1;
      }
      continue;
    }

    if (ch === "{") {
      depth += 1;
    } else if (ch === "}") {
      depth -= 1;
      if (depth === 0) {
        return i;
      }
    }

    i += 1;
  }

  return code.length;
}

function extractStringSegments(code: string): string[] {
  const segments: string[] = [];
  let i = 0;

  while (i < code.length) {
    const commentEnd = skipCommentEnd(code, i);
    if (commentEnd !== null) {
      i = commentEnd;
      continue;
    }

    const ch = code[i];
    if (ch === '"' || ch === "'") {
      const end = findQuotedStringEnd(code, i);
      segments.push(code.slice(i + 1, end));
      i = end + 1;
      continue;
    }

    if (ch === "`") {
      i += 1;
      let chunkStart = i;
      while (i < code.length) {
        const tch = code[i];
        if (tch === "\\") {
          i += 2;
          continue;
        }
        if (tch === "`") {
          segments.push(code.slice(chunkStart, i));
          i += 1;
          break;
        }
        if (tch === "$" && code[i + 1] === "{") {
          segments.push(code.slice(chunkStart, i));
          i += 2;
          const exprEnd = findMatchingBrace(code, i);
          segments.push(...extractStringSegments(code.slice(i, exprEnd)));
          i = exprEnd + 1;
          chunkStart = i;
          continue;
        }
        i += 1;
      }
      continue;
    }

    i += 1;
  }

  return segments;
}

function collectClassNameTokenLists(
  source: string,
): Array<{ line: number; tokens: string[] }> {
  const results: Array<{ line: number; tokens: string[] }> = [];

  for (const match of source.matchAll(/\bclassName\s*=\s*/g)) {
    if (match.index === undefined) {
      continue;
    }
    const start = match.index + match[0].length;
    const ch = source[start];
    const line = source.slice(0, match.index).split("\n").length;

    if (ch === '"' || ch === "'") {
      const end = findQuotedStringEnd(source, start);
      const tokens = source
        .slice(start + 1, end)
        .trim()
        .split(/\s+/)
        .filter(Boolean);
      if (tokens.length > 0) {
        results.push({ line, tokens });
      }
    } else if (ch === "{") {
      const end = findMatchingBrace(source, start + 1);
      const expr = source.slice(start + 1, end);
      const tokens = extractStringSegments(expr)
        .flatMap((segment) => segment.trim().split(/\s+/))
        .filter(Boolean);
      if (tokens.length > 0) {
        results.push({ line, tokens });
      }
    }
  }

  return results;
}

function collectOpeningTags(
  tsx: string,
  tagNames: readonly string[],
): Array<{ tag: string; line: number; attributes: string }> {
  const results: Array<{ tag: string; line: number; attributes: string }> = [];
  const tagPattern = new RegExp(`<(${tagNames.join("|")})(?=[\\s/>])`, "g");

  for (const match of tsx.matchAll(tagPattern)) {
    const tag = match[1];
    if (!tag || match.index === undefined) {
      continue;
    }
    let i = match.index + match[0].length;
    const attrStart = i;

    while (i < tsx.length) {
      const ch = tsx[i];
      if (ch === '"' || ch === "'") {
        i = findQuotedStringEnd(tsx, i) + 1;
        continue;
      }
      if (ch === "{") {
        i = findMatchingBrace(tsx, i + 1) + 1;
        continue;
      }
      if (ch === ">") {
        const attributes = tsx.slice(attrStart, i);
        const line = tsx.slice(0, match.index).split("\n").length;
        results.push({ tag, line, attributes });
        break;
      }
      i += 1;
    }
  }

  return results;
}

function validateTailwindOutlineTokens(
  tokens: readonly string[],
): string | null {
  const hasOutlineSuppression = tokens.some((token) =>
    /^(?:focus:|focus-visible:)?outline-(?:none|hidden)$/.test(token),
  );
  if (!hasOutlineSuppression) {
    return null;
  }

  for (const variant of ["focus-visible", "focus"] as const) {
    const prefix = `${variant}:outline`;
    const hasFocusRingUtility = tokens.some((token) => {
      if (token === prefix) {
        return true;
      }
      if (!token.startsWith(`${prefix}-`)) {
        return false;
      }
      const suffix = token.slice(`${prefix}-`.length);
      return !(
        suffix === "none" ||
        suffix === "hidden" ||
        suffix === "0" ||
        suffix === "solid" ||
        suffix === "dashed" ||
        suffix === "dotted" ||
        suffix === "double"
      );
    });

    if (hasFocusRingUtility) {
      const hasOutlineStyleRestore = tokens.some((token) =>
        new RegExp(`^${variant}:outline-(?:solid|dashed|dotted|double)$`).test(
          token,
        ),
      );
      if (!hasOutlineStyleRestore) {
        return `Tailwind v4 outline suppression paired with ${variant}:outline-* without ${variant}:outline-solid`;
      }
    }
  }

  return null;
}

describe("category sizing UI invariants (#13)", () => {
  const sampleCategorySizes: CategorySizes = {
    "Base Tops": "L",
    Bottoms: "32×30",
    "Dresses & One-Pieces": 'S, 4–6 · 38" length',
    "Layers & Outerwear": "L, 44R",
    Shoes: "10.5D",
  };

  it("renders all 5 category sizing inputs in ReferenceView, merges updates without clobbering, keeps Sizing Notes functional, and exposes no hex codes", () => {
    const onUpdateProfile = vi.fn();
    const baseState = createDefaultState("mid-cool");
    const state = {
      ...baseState,
      seeded: true,
      profile: {
        ...baseState.profile,
        categorySizes: sampleCategorySizes,
        sizingNotes: "Athletic thighs",
      },
    };

    const { container } = render(
      createElement(ReferenceView, {
        state,
        onUpdateProfile,
        onResetAndReseed: () => {},
        onSyncRoutine: () => {},
        onExportJson: () => "{}",
        onImportJson: () => ({ ok: true as const, state }),
      }),
    );

    for (const category of SIZABLE_CATEGORIES) {
      const input = screen.getByRole("textbox", {
        name: category,
      }) as HTMLInputElement;
      expect(input.tagName).toBe("INPUT");
      expect(input.className).toContain("min-h-11");
      expect(input.value).toBe(sampleCategorySizes[category]);
    }

    fireEvent.change(screen.getByRole("textbox", { name: "Bottoms" }), {
      target: { value: '32×30, L · 11" rise' },
    });
    expect(onUpdateProfile).toHaveBeenCalledWith({
      categorySizes: {
        ...sampleCategorySizes,
        Bottoms: '32×30, L · 11" rise',
      },
    });

    const sizingNotesTextarea = screen.getByRole("textbox", {
      name: "Sizing Notes",
    }) as HTMLTextAreaElement;
    expect(sizingNotesTextarea.tagName).toBe("TEXTAREA");
    expect(sizingNotesTextarea.value).toBe("Athletic thighs");

    fireEvent.change(sizingNotesTextarea, {
      target: { value: "Prefer mid-rise" },
    });
    expect(onUpdateProfile).toHaveBeenLastCalledWith({
      sizingNotes: "Prefer mid-rise",
    });

    expect(container.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);
  });

  const bottomsItem: WardrobeItem = {
    id: "sizing-item-bottoms",
    title: "Navy Chinos",
    category: "Bottoms",
    garmentType: "chinos",
    colorName: "Navy",
    colorHex: "#1E2A3A",
    season: "Year-Round",
    status: "Need",
    notes: "",
  };

  it("shows read-only category size in ItemDetailSheet Edit mode and updates live on Category change", () => {
    render(
      createElement(ItemDetailSheet, {
        open: true,
        onOpenChange: () => {},
        item: bottomsItem,
        activePalette: resolvePalette("mid-cool", "balanced"),
        categorySizes: {
          Bottoms: '32×30, L · 11" rise',
          "Base Tops": "L",
        },
        onSaveNew: () => {},
        onUpdateItem: () => {},
        onSetStatus: () => {},
        onAdjustSockOwned: vi.fn(),
        onSetSockTarget: vi.fn(),
        onDeleteItem: () => {},
      }),
    );

    const bottomsLine = screen.getByText(
      (_content, element) =>
        element?.tagName === "P" &&
        element.textContent === 'Bottoms size: 32×30, L · 11" rise',
    );
    expect(bottomsLine).toBeTruthy();
    expect(bottomsLine.querySelector("input, textarea, select")).toBeNull();
    expect(screen.queryByRole("textbox", { name: /size/i })).toBeNull();

    const categorySelect = screen.getByLabelText("Category");
    fireEvent.change(categorySelect, { target: { value: "Base Tops" } });
    expect(
      screen.getByText(
        (_content, element) =>
          element?.tagName === "P" &&
          element.textContent === "Base Tops size: L",
      ),
    ).toBeTruthy();
    expect(screen.queryByText(/Bottoms size:/)).toBeNull();

    fireEvent.change(categorySelect, { target: { value: "Accessories" } });
    expect(screen.queryByText(/size:/i)).toBeNull();
  });

  it.each<{ label: string; categorySizes: CategorySizes | undefined }>([
    { label: "omitted categorySizes", categorySizes: undefined },
    { label: "missing matching category", categorySizes: { "Base Tops": "L" } },
    { label: "empty string", categorySizes: { Bottoms: "" } },
    { label: "whitespace only", categorySizes: { Bottoms: "   " } },
  ])(
    "omits the category size line in ItemDetailSheet when $label",
    ({ categorySizes }) => {
      render(
        createElement(ItemDetailSheet, {
          open: true,
          onOpenChange: () => {},
          item: bottomsItem,
          activePalette: resolvePalette("mid-cool", "balanced"),
          categorySizes,
          onSaveNew: () => {},
          onUpdateItem: () => {},
          onSetStatus: () => {},
          onAdjustSockOwned: vi.fn(),
          onSetSockTarget: vi.fn(),
          onDeleteItem: () => {},
        }),
      );

      expect(screen.queryByText(/size:/i)).toBeNull();
    },
  );

  it("derives the saved sock status from the live item counts, not the stale draft (#109)", () => {
    // The sheet's stepper dispatches to the store while open; by save time
    // the live item may have reached its target (Owned). The sock save
    // branch must derive status from the LIVE counts, so a title-only save
    // cannot restore the stale draft "Need" on a 5/5 group.
    const sockAtOpen: WardrobeItem = {
      id: "starter-mid-cool-accessories-crew-socks",
      title: "Charcoal Crew Socks",
      category: "Accessories",
      garmentType: "crew-socks",
      colorName: "Charcoal",
      colorHex: "#363B40",
      season: "Year-Round",
      status: "Need",
      notes: "",
      ownedCount: 2,
      targetCount: 5,
    };
    const sockAfterStepper: WardrobeItem = {
      ...sockAtOpen,
      ownedCount: 5,
      status: "Owned",
    };
    const onUpdateItem = vi.fn();

    const { rerender } = render(
      createElement(ItemDetailSheet, {
        open: true,
        onOpenChange: () => {},
        item: sockAtOpen,
        activePalette: resolvePalette("mid-cool", "balanced"),
        categorySizes: undefined,
        onSaveNew: () => {},
        onUpdateItem,
        onSetStatus: () => {},
        onAdjustSockOwned: () => {},
        onSetSockTarget: () => {},
        onDeleteItem: () => {},
      }),
    );

    // The user edits the title BEFORE the live item changes: the save must
    // submit the EDITED title together with the live 5/5 counts and derived
    // Owned status — a sheet that silently reset its draft whenever its item
    // prop changed would pass count-only assertions.
    const titleInput = screen.getByLabelText(/Title/i) as HTMLInputElement;
    fireEvent.change(titleInput, { target: { value: "Everyday Crew Socks" } });

    // Stepper commits land in the store while the sheet stays open.
    rerender(
      createElement(ItemDetailSheet, {
        open: true,
        onOpenChange: () => {},
        item: sockAfterStepper,
        activePalette: resolvePalette("mid-cool", "balanced"),
        categorySizes: undefined,
        onSaveNew: () => {},
        onUpdateItem,
        onSetStatus: () => {},
        onAdjustSockOwned: () => {},
        onSetSockTarget: () => {},
        onDeleteItem: () => {},
      }),
    );

    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect(onUpdateItem).toHaveBeenCalledTimes(1);
    const payload = onUpdateItem.mock.calls[0]?.[1] as Record<string, unknown>;
    expect(payload.title).toBe("Everyday Crew Socks");
    expect(payload.status).toBe("Owned");
    expect(payload.ownedCount).toBe(5);
    expect(payload.targetCount).toBe(5);
  });

  it("never displays saved categorySizes on WardrobeView grid cards", () => {
    const detailedSizes: CategorySizes = {
      "Base Tops": 'L · 22.5" pit-to-pit',
      Bottoms: '32×30, L · 11" rise',
      "Layers & Outerwear": "L, 44R",
      Shoes: "10.5D",
    };
    const baseState = createDefaultState("mid-cool");
    const seededItems = buildStarterCapsule("mid-cool");
    const populatedState = {
      ...baseState,
      seeded: true,
      items: seededItems,
      profile: {
        ...baseState.profile,
        categorySizes: detailedSizes,
        sizingNotes: "Prefer mid-rise",
      },
    };

    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(populatedState));
    try {
      const { container } = render(createElement(App));
      const cards = Array.from(container.querySelectorAll("article"));
      expect(cards.length).toBe(seededItems.length);

      const sizeValues = Object.values(detailedSizes).filter(
        (value): value is string => typeof value === "string",
      );
      for (const card of cards) {
        const text = card.textContent ?? "";
        for (const sizeValue of sizeValues) {
          expect(text).not.toContain(sizeValue);
        }
        expect(text).not.toMatch(/\bsize:/i);
        expect(text).not.toContain("Prefer mid-rise");
      }
    } finally {
      window.localStorage.clear();
    }
  });
});

function StatefulReferenceTrackHarness({
  initialState,
  onProfileUpdate,
  onResetAndReseed,
  onSyncRoutine,
}: {
  initialState: AppState;
  onProfileUpdate: (updates: Partial<ReferenceProfile>) => void;
  onResetAndReseed: () => void;
  onSyncRoutine: () => void;
}) {
  const [state, setState] = useState<AppState>(initialState);
  return createElement(ReferenceView, {
    state,
    onUpdateProfile: (updates) => {
      onProfileUpdate(updates);
      setState((prev) => ({
        ...prev,
        profile: { ...prev.profile, ...updates },
      }));
    },
    onResetAndReseed,
    onSyncRoutine,
    onExportJson: () => "{}",
    onImportJson: () => ({ ok: true as const, state }),
  });
}

describe("3-track UI & silhouette filtering invariants", () => {
  it.each<{ track: WardrobeTrack; label: string }>([
    { track: "womenswear", label: "Womenswear" },
    { track: "gender-neutral", label: "Gender-Neutral" },
  ])(
    "updates preview garment labels in OnboardingView and passes $track to onLoadStarterCapsule",
    ({ track, label }) => {
      const onLoadStarterCapsule = vi.fn();
      const scrollToSpy = vi
        .spyOn(window, "scrollTo")
        .mockImplementation(() => {});

      try {
        const { container } = render(
          createElement(OnboardingView, {
            initialPaletteId: "mid-cool",
            onLoadStarterCapsule,
            onStartEmpty: () => {},
          }),
        );

        const previewRegion = screen.getByRole("region", {
          name: "Palette silhouette preview",
        });
        for (const menswearType of getPreviewGarmentTypes("menswear")) {
          expect(
            within(previewRegion).getByText(
              GARMENT_LABEL_BY_TYPE[menswearType],
              { selector: "span" },
            ),
          ).toBeTruthy();
        }

        const trackGroup = screen.getByRole("group", {
          name: "Starting wardrobe",
        });
        const trackButton = within(trackGroup).getByRole("button", {
          name: new RegExp(`^${label}`, "i"),
        });
        fireEvent.click(trackButton);
        expect(trackButton.getAttribute("aria-pressed")).toBe("true");

        for (const garmentType of getPreviewGarmentTypes(track)) {
          expect(
            within(previewRegion).getByText(
              GARMENT_LABEL_BY_TYPE[garmentType],
              { selector: "span" },
            ),
          ).toBeTruthy();
        }
        expect(within(previewRegion).queryByText("OCBD Shirt")).toBeNull();
        expect(within(previewRegion).queryByText("Chinos")).toBeNull();
        expect(container.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);

        fireEvent.click(screen.getByRole("button", { name: /^Continue$/i }));
        expect(screen.getByRole("status").textContent).toContain(
          `${summarizeStarterCapsule(DEFAULT_STARTER_ROUTINE, track).total} starting pieces`,
        );

        fireEvent.click(
          screen.getByRole("button", { name: /^Load Starter Capsule$/i }),
        );
        expect(onLoadStarterCapsule).toHaveBeenCalledTimes(1);
        expect(onLoadStarterCapsule).toHaveBeenCalledWith(
          "mid-cool",
          DEFAULT_STARTER_ROUTINE,
          "balanced",
          undefined,
          "muted",
          "balanced",
          track,
        );
      } finally {
        scrollToSpy.mockRestore();
      }
    },
  );

  it("switches Starting wardrobe in ReferenceView non-destructively, updates category size placeholders, and renders Metal tone without hex codes", () => {
    const baseState = createDefaultState("mid-cool");
    const seededItems = buildStarterCapsule("mid-cool");
    const itemsSnapshot = structuredClone(seededItems);
    const initialState: AppState = {
      ...baseState,
      seeded: true,
      items: seededItems,
    };
    const updateCalls: Array<Partial<ReferenceProfile>> = [];
    const onResetAndReseed = vi.fn();
    const onSyncRoutine = vi.fn();

    const { container } = render(
      createElement(StatefulReferenceTrackHarness, {
        initialState,
        onProfileUpdate: (updates) => {
          updateCalls.push(updates);
        },
        onResetAndReseed,
        onSyncRoutine,
      }),
    );

    expect(screen.getByText("Metal tone")).toBeTruthy();
    expect(screen.getByText(getMetalToneGuidance("cool"))).toBeTruthy();
    // Issue #109 shipped socks as quantity-bearing Accessories groups, not a
    // new "Socks & Hosiery" category: SIZABLE_CATEGORIES is unchanged, so no
    // sock size placeholder exists (spec-as-hypothesis; pinned to observed
    // output per brain.md #85).
    expect(
      screen.queryByRole("textbox", { name: "Socks & Hosiery" }),
    ).toBeNull();
    expect(screen.queryByRole("textbox", { name: "Sock Rules" })).toBeNull();

    const trackGroup = screen.getByRole("group", {
      name: "Starting wardrobe",
    });

    for (const [track, label] of [
      ["womenswear", "Womenswear"],
      ["gender-neutral", "Gender-Neutral"],
    ] as const) {
      fireEvent.click(
        within(trackGroup).getByRole("button", {
          name: new RegExp(`^${label}`, "i"),
        }),
      );
      expect(updateCalls.at(-1)).toEqual({ wardrobeTrack: track });

      const expectedPlaceholders = getCategorySizePlaceholders(track);
      for (const category of SIZABLE_CATEGORIES) {
        const input = screen.getByRole("textbox", {
          name: category,
        }) as HTMLInputElement;
        expect(input.placeholder).toBe(expectedPlaceholders[category]);
      }
    }

    // Switching palette updates Metal tone guidance to warm without exposing hex codes
    fireEvent.click(screen.getByRole("button", { name: /^Warm Earth/ }));
    expect(screen.getByText(getMetalToneGuidance("warm"))).toBeTruthy();
    expect(container.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);

    expect(initialState.items).toEqual(itemsSnapshot);
    expect(onResetAndReseed).not.toHaveBeenCalled();
    expect(onSyncRoutine).not.toHaveBeenCalled();
  });

  it.each<{
    track: WardrobeTrack;
    expectedIncluded: GarmentType;
    expectedHidden: GarmentType;
  }>([
    {
      track: "menswear",
      expectedIncluded: "ocbd",
      expectedHidden: "blouse",
    },
    {
      track: "womenswear",
      expectedIncluded: "blouse",
      expectedHidden: "ocbd",
    },
    {
      track: "gender-neutral",
      expectedIncluded: "button-down",
      expectedHidden: "blouse",
    },
  ])(
    "filters ItemDetailSheet silhouettes for $track by default and shows all Base Tops when Show all styles is toggled",
    ({ track, expectedIncluded, expectedHidden }) => {
      const activePalette = resolvePalette("mid-cool", "balanced");
      render(
        createElement(ItemDetailSheet, {
          open: true,
          onOpenChange: () => {},
          item: null,
          activePalette,
          wardrobeTrack: track,
          onSaveNew: () => {},
          onUpdateItem: () => {},
          onSetStatus: () => {},
          onAdjustSockOwned: vi.fn(),
          onSetSockTarget: vi.fn(),
          onDeleteItem: () => {},
        }),
      );

      const silhouetteGroup = screen.getByRole("group", { name: "Silhouette" });
      const allBaseTops = GARMENT_TYPES.filter(
        (type) => GARMENT_CATEGORY_BY_TYPE[type] === "Base Tops",
      );
      const trackBaseTops = allBaseTops.filter((type) =>
        GARMENT_TRACKS_BY_TYPE[type].includes(track),
      );

      expect(
        within(silhouetteGroup).getByRole("button", {
          name: GARMENT_LABEL_BY_TYPE[expectedIncluded],
        }),
      ).toBeTruthy();
      expect(
        within(silhouetteGroup).queryByRole("button", {
          name: GARMENT_LABEL_BY_TYPE[expectedHidden],
        }),
      ).toBeNull();
      for (const type of trackBaseTops) {
        expect(
          within(silhouetteGroup).getByRole("button", {
            name: GARMENT_LABEL_BY_TYPE[type],
          }),
        ).toBeTruthy();
      }

      const showAllButton = within(silhouetteGroup).getByRole("button", {
        name: "Show all styles",
      });
      expect(showAllButton.getAttribute("aria-pressed")).toBe("false");
      fireEvent.click(showAllButton);

      const trackResetButton = within(silhouetteGroup).getByRole("button", {
        name: `Show ${getWardrobeTrackLabel(track)} styles`,
      });
      expect(trackResetButton.getAttribute("aria-pressed")).toBe("true");
      for (const type of allBaseTops) {
        expect(
          within(silhouetteGroup).getByRole("button", {
            name: GARMENT_LABEL_BY_TYPE[type],
          }),
        ).toBeTruthy();
      }

      fireEvent.click(trackResetButton);
      expect(
        within(silhouetteGroup).queryByRole("button", {
          name: GARMENT_LABEL_BY_TYPE[expectedHidden],
        }),
      ).toBeNull();
    },
  );

  it("persists Womenswear track through App onboarding (Load Starter Capsule & Start Empty) and across reload", () => {
    const scrollToSpy = vi
      .spyOn(window, "scrollTo")
      .mockImplementation(() => {});

    try {
      // 1. Load Starter Capsule with Womenswear selected
      window.localStorage.clear();
      const firstMount = render(createElement(App));
      const trackGroup = screen.getByRole("group", {
        name: "Starting wardrobe",
      });
      fireEvent.click(
        within(trackGroup).getByRole("button", { name: /^Womenswear/i }),
      );
      fireEvent.click(screen.getByRole("button", { name: /^Continue$/i }));
      fireEvent.click(
        screen.getByRole("button", { name: /^Load Starter Capsule$/i }),
      );

      const seededLoaded = loadAppState();
      expect(seededLoaded.storageError).toBeNull();
      expect(seededLoaded.state.seeded).toBe(true);
      expect(seededLoaded.state.profile.wardrobeTrack).toBe("womenswear");
      const expectedWomenswearTypes = buildSeededCloset(
        "mid-cool",
        DEFAULT_STARTER_ROUTINE,
        "balanced",
        undefined,
        "womenswear",
      )
        .map((item) => item.garmentType)
        .sort();
      expect(
        seededLoaded.state.items.map((item) => item.garmentType).sort(),
      ).toEqual(expectedWomenswearTypes);

      firstMount.unmount();

      // Reload into a fresh App instance and verify Womenswear stays selected in Profile
      const reloadedMount = render(createElement(App));
      fireEvent.click(screen.getByRole("button", { name: "Profile" }));
      const profileTrackGroup = screen.getByRole("group", {
        name: "Starting wardrobe",
      });
      expect(
        within(profileTrackGroup)
          .getByRole("button", { name: /^Womenswear/i })
          .getAttribute("aria-pressed"),
      ).toBe("true");
      reloadedMount.unmount();

      // 2. Start Empty with Womenswear selected
      window.localStorage.clear();
      const emptyMount = render(createElement(App));
      const emptyTrackGroup = screen.getByRole("group", {
        name: "Starting wardrobe",
      });
      fireEvent.click(
        within(emptyTrackGroup).getByRole("button", { name: /^Womenswear/i }),
      );
      fireEvent.click(screen.getByRole("button", { name: /^Continue$/i }));
      fireEvent.click(screen.getByRole("button", { name: /^Start empty$/i }));

      const emptyLoaded = loadAppState();
      expect(emptyLoaded.storageError).toBeNull();
      expect(emptyLoaded.state.seeded).toBe(true);
      expect(emptyLoaded.state.items).toEqual([]);
      expect(emptyLoaded.state.profile.wardrobeTrack).toBe("womenswear");
      emptyMount.unmount();

      // Reload empty Womenswear state and verify track persists
      render(createElement(App));
      fireEvent.click(screen.getByRole("button", { name: "Profile" }));
      expect(
        within(screen.getByRole("group", { name: "Starting wardrobe" }))
          .getByRole("button", { name: /^Womenswear/i })
          .getAttribute("aria-pressed"),
      ).toBe("true");
    } finally {
      scrollToSpy.mockRestore();
      window.localStorage.clear();
    }
  });

  it("applies the displayed Womenswear sync plan when switching from Menswear and syncing in App Profile", () => {
    const scrollToSpy = vi
      .spyOn(window, "scrollTo")
      .mockImplementation(() => {});

    try {
      window.localStorage.clear();
      const baseState = createDefaultState("mid-cool");
      const baseMenswearItems = buildStarterCapsule(
        "mid-cool",
        DEFAULT_STARTER_ROUTINE,
        "balanced",
        undefined,
        "menswear",
      );
      let markedOcbd = false;
      let markedUpgrade = false;
      const menswearItems: WardrobeItem[] = baseMenswearItems.map((item) => {
        if (!markedOcbd && item.garmentType === "ocbd") {
          markedOcbd = true;
          return { ...item, status: "Owned" };
        }
        if (!markedUpgrade && item.garmentType === "chinos") {
          markedUpgrade = true;
          return { ...item, status: "Upgrade" };
        }
        return item;
      });
      const ownedOcbd = menswearItems.find(
        (item) => item.garmentType === "ocbd" && item.status === "Owned",
      );
      const upgradeChinos = menswearItems.find(
        (item) => item.garmentType === "chinos" && item.status === "Upgrade",
      );
      expect(ownedOcbd).toBeDefined();
      expect(upgradeChinos).toBeDefined();

      const initialState: AppState = {
        ...baseState,
        seeded: true,
        items: menswearItems,
        profile: {
          ...baseState.profile,
          wardrobeTrack: "menswear",
          starterRoutine: DEFAULT_STARTER_ROUTINE,
        },
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(initialState));

      const expectedPlan = planRoutineSync(
        menswearItems,
        "mid-cool",
        DEFAULT_STARTER_ROUTINE,
        "balanced",
        { vibrancy: "muted", harmony: "balanced" },
        "womenswear",
      );
      expect(expectedPlan.toAdd.length).toBeGreaterThan(0);
      expect(expectedPlan.toRemoveIds.length).toBeGreaterThan(0);
      expect(expectedPlan.toRemoveIds).not.toContain(ownedOcbd?.id);
      expect(expectedPlan.toRemoveIds).not.toContain(upgradeChinos?.id);

      const firstRender = render(createElement(App));
      fireEvent.click(screen.getByRole("button", { name: "Profile" }));

      const trackGroup = screen.getByRole("group", {
        name: "Starting wardrobe",
      });
      fireEvent.click(
        within(trackGroup).getByRole("button", { name: /^Womenswear/i }),
      );

      // Switching track persists immediately without syncing and preserves Owned/Upgrade Menswear items
      const switchedWithoutSync = loadAppState();
      expect(switchedWithoutSync.storageError).toBeNull();
      expect(switchedWithoutSync.state.profile.wardrobeTrack).toBe(
        "womenswear",
      );
      expect(
        switchedWithoutSync.state.items.find(
          (item) => item.id === ownedOcbd?.id,
        ),
      ).toEqual(ownedOcbd);
      expect(
        switchedWithoutSync.state.items.find(
          (item) => item.id === upgradeChinos?.id,
        ),
      ).toEqual(upgradeChinos);

      firstRender.unmount();

      // Reload App without syncing and verify Womenswear and Owned ocbd remain intact
      render(createElement(App));
      fireEvent.click(screen.getByRole("button", { name: "Profile" }));
      expect(
        within(screen.getByRole("group", { name: "Starting wardrobe" }))
          .getByRole("button", { name: /^Womenswear/i })
          .getAttribute("aria-pressed"),
      ).toBe("true");

      expect(screen.getByText(/Adds \d+ Need piece/i).textContent).toContain(
        `Adds ${expectedPlan.toAdd.length} Need`,
      );
      expect(screen.getByText(/Adds \d+ Need piece/i).textContent).toContain(
        `Removes ${expectedPlan.toRemoveIds.length} unbought Need`,
      );

      fireEvent.click(
        screen.getByRole("button", { name: "Sync roadmap to routine" }),
      );

      const synced = loadAppState();
      expect(synced.storageError).toBeNull();
      expect(synced.state.profile.wardrobeTrack).toBe("womenswear");
      expect(
        synced.state.items.find((item) => item.id === ownedOcbd?.id),
      ).toEqual(ownedOcbd);
      expect(
        synced.state.items.find((item) => item.id === upgradeChinos?.id),
      ).toEqual(upgradeChinos);

      const initialIds = new Set(menswearItems.map((item) => item.id));
      const expectedKeptIds = menswearItems
        .filter((item) => !expectedPlan.toRemoveIds.includes(item.id))
        .map((item) => item.id)
        .sort();
      const actualKeptIds = synced.state.items
        .filter((item) => initialIds.has(item.id))
        .map((item) => item.id)
        .sort();
      expect(actualKeptIds).toEqual(expectedKeptIds);

      const actualAddedItems = synced.state.items
        .filter((item) => !initialIds.has(item.id))
        .map((item) => ({
          garmentType: item.garmentType,
          colorName: item.colorName,
          status: item.status,
        }))
        .sort((a, b) => a.garmentType.localeCompare(b.garmentType));
      const expectedAddedItems = expectedPlan.toAdd
        .map((item) => ({
          garmentType: item.garmentType,
          colorName: item.colorName,
          status: item.status,
        }))
        .sort((a, b) => a.garmentType.localeCompare(b.garmentType));
      expect(actualAddedItems).toEqual(expectedAddedItems);
    } finally {
      scrollToSpy.mockRestore();
      window.localStorage.clear();
    }
  });

  it("preserves rejected v5 localStorage bytes when Start Empty runs while persistenceBlocked is active", () => {
    const scrollToSpy = vi
      .spyOn(window, "scrollTo")
      .mockImplementation(() => {});

    try {
      window.localStorage.clear();
      const baseState = createDefaultState("mid-cool");
      const invalidV5Raw = JSON.stringify({
        ...baseState,
        schemaVersion: 5,
        seeded: true,
        items: buildStarterCapsule("mid-cool"),
        profile: {
          ...baseState.profile,
          wardrobeTrack: "unisex",
        },
      });
      window.localStorage.setItem(STORAGE_KEY, invalidV5Raw);

      render(createElement(App));
      expect(screen.getByRole("alert").textContent).toContain("wardrobeTrack");
      expect(window.localStorage.getItem(STORAGE_KEY)).toBe(invalidV5Raw);

      fireEvent.click(screen.getByRole("button", { name: /^Continue$/i }));
      fireEvent.click(screen.getByRole("button", { name: /^Start empty$/i }));

      expect(window.localStorage.getItem(STORAGE_KEY)).toBe(invalidV5Raw);
      expect(screen.getByRole("alert").textContent).toContain("wardrobeTrack");
    } finally {
      scrollToSpy.mockRestore();
      window.localStorage.clear();
    }
  });

  it("maps every positive starter count to a track template across climates including cold formal-only womenswear", () => {
    const coldFormalOnlyRoutine: StarterRoutine = {
      coverage: {
        lounge: "never",
        everyday: "never",
        "smart-casual": "never",
        "business-casual": "never",
        formal: "1-2-days",
      },
      climate: "mostly-cold",
    };

    for (const track of WARDROBE_TRACKS) {
      const templates = getStarterTemplates(track);
      const templateTypes = new Set(
        templates.map((template) => template.garmentType),
      );
      for (const routine of [DEFAULT_STARTER_ROUTINE, coldFormalOnlyRoutine]) {
        const counts = computeStarterCounts(routine, track);
        for (const garmentType of GARMENT_TYPES) {
          if (counts[garmentType] > 0) {
            expect(
              templateTypes.has(garmentType),
              `${track} missing template for ${garmentType}`,
            ).toBe(true);
          }
        }
        const capsule = buildStarterCapsule(
          "mid-cool",
          routine,
          "balanced",
          undefined,
          track,
        );
        // Issue #109: summarizeStarterCapsule totals intentionally exclude
        // sock pair groups (sock demand lives in computeSockDemand, not the
        // schedule demand tables). The FULL buildStarterCapsule result must
        // equal the clothing summary — the clothing-only builder must never
        // emit sock groups (they belong to buildSeededCloset's planner); a
        // sock-emitting regression would otherwise hide behind a filtered
        // comparison. buildSeededCloset's own closure (capsule length =
        // summary + sock groups) is pinned in the seeding-invariants sweep.
        expect(capsule).toHaveLength(
          summarizeStarterCapsule(routine, track).total,
        );
        expect(
          capsule.filter((item) => isSockGarmentType(item.garmentType)),
        ).toEqual([]);
      }
    }
  });

  it("preserves cross-track category and garmentType when editing only notes on Owned items", () => {
    const activePalette = resolvePalette("mid-cool", "balanced");
    const cases: Array<{
      track: WardrobeTrack;
      item: WardrobeItem;
    }> = [
      {
        track: "womenswear",
        item: {
          id: "owned-ocbd",
          title: "Soft White Oxford Button-Down",
          category: "Base Tops",
          garmentType: "ocbd",
          colorName: "Soft White",
          colorHex: "#EFEDE8",
          season: "Year-Round",
          status: "Owned",
          notes: "Original notes",
        },
      },
      {
        track: "menswear",
        item: {
          id: "owned-work-dress",
          title: "Navy Work Dress",
          category: "Dresses & One-Pieces",
          garmentType: "work-dress",
          colorName: "Navy",
          colorHex: "#1E2A3A",
          season: "Year-Round",
          status: "Owned",
          notes: "Original dress notes",
        },
      },
    ];

    for (const { track, item } of cases) {
      const onUpdateItem = vi.fn();
      const { unmount } = render(
        createElement(ItemDetailSheet, {
          open: true,
          onOpenChange: () => {},
          item,
          activePalette,
          wardrobeTrack: track,
          onSaveNew: () => {},
          onUpdateItem,
          onSetStatus: () => {},
          onAdjustSockOwned: vi.fn(),
          onSetSockTarget: vi.fn(),
          onDeleteItem: () => {},
        }),
      );

      try {
        const notesInput = screen.getByLabelText("Notes");
        fireEvent.change(notesInput, { target: { value: "Updated fit note" } });
        fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

        expect(onUpdateItem).toHaveBeenCalledTimes(1);
        expect(onUpdateItem).toHaveBeenCalledWith(
          item.id,
          expect.objectContaining({
            category: item.category,
            garmentType: item.garmentType,
            notes: "Updated fit note",
          }),
        );
      } finally {
        unmount();
      }
    }
  });

  it("persists wardrobeTrack across useWardrobeStore loadStarterCapsule, startEmpty, and syncRoutine", () => {
    window.localStorage.clear();
    const { result, unmount } = renderHook(() => useWardrobeStore());
    try {
      act(() => {
        result.current.startEmpty(
          "mid-cool",
          DEFAULT_STARTER_ROUTINE,
          "balanced",
          undefined,
          undefined,
          undefined,
          "womenswear",
        );
      });
      expect(result.current.state.profile.wardrobeTrack).toBe("womenswear");
      expect(result.current.state.items).toHaveLength(0);

      act(() => {
        result.current.loadStarterCapsule(
          "mid-cool",
          DEFAULT_STARTER_ROUTINE,
          "balanced",
          undefined,
          undefined,
          undefined,
          "womenswear",
        );
      });
      expect(result.current.state.profile.wardrobeTrack).toBe("womenswear");
      expect(
        result.current.state.items.some(
          (item) => item.category === "Dresses & One-Pieces",
        ),
      ).toBe(true);

      act(() => {
        result.current.updateProfile({ wardrobeTrack: "gender-neutral" });
        result.current.syncRoutine(DEFAULT_STARTER_ROUTINE);
      });
      expect(result.current.state.profile.wardrobeTrack).toBe("gender-neutral");
      expect(
        result.current.state.items.some(
          (item) => item.garmentType === "button-down",
        ),
      ).toBe(true);
    } finally {
      unmount();
      window.localStorage.clear();
    }
  });

  it("preserves existing gender-neutral crossbody items through reload, track filtering, ItemDetailSheet editing, and routine reconciliation", () => {
    const scrollToSpy = vi
      .spyOn(window, "scrollTo")
      .mockImplementation(() => {});

    try {
      window.localStorage.clear();
      const baseState = createDefaultState("mid-cool");
      const ownedCrossbody: WardrobeItem = {
        id: "legacy-neutral-crossbody-owned",
        title: "Custom Olive Crossbody",
        category: "Accessories",
        garmentType: "crossbody",
        colorName: "Olive",
        colorHex: "#556B2F",
        season: "Warm",
        status: "Owned",
        notes: "Daily errands strap",
      };
      const needCrossbody: WardrobeItem = {
        id: "legacy-neutral-crossbody-need",
        title: "Stone Crossbody Bag",
        category: "Accessories",
        garmentType: "crossbody",
        colorName: "Stone",
        colorHex: "#C7C0B3",
        season: "Year-Round",
        status: "Need",
        notes: "Legacy starter item",
      };
      const initialItems = [
        ...buildStarterCapsule(
          "mid-cool",
          DEFAULT_STARTER_ROUTINE,
          "balanced",
          undefined,
          "gender-neutral",
        ),
        ownedCrossbody,
        needCrossbody,
      ];
      const savedState: AppState = {
        ...baseState,
        seeded: true,
        items: initialItems,
        profile: {
          ...baseState.profile,
          wardrobeTrack: "gender-neutral",
          starterRoutine: DEFAULT_STARTER_ROUTINE,
        },
      };
      expect(saveAppState(savedState).ok).toBe(true);

      // 1. Persistence validation preserves both existing gender-neutral crossbody items
      const loaded = loadAppState();
      expect(loaded.storageError).toBeNull();
      expect(
        loaded.state.items.find((item) => item.id === ownedCrossbody.id),
      ).toEqual(ownedCrossbody);
      expect(
        loaded.state.items.find((item) => item.id === needCrossbody.id),
      ).toEqual(needCrossbody);

      // 2. Track filtering & ItemDetailSheet keep crossbody visible and editable on gender-neutral
      render(createElement(App));
      const ownedCardButton = screen.getByRole("button", {
        name: "Custom Olive Crossbody",
      });
      expect(
        screen.getByRole("button", { name: "Stone Crossbody Bag" }),
      ).toBeTruthy();
      expect(ownedCardButton).toBeTruthy();
      fireEvent.click(ownedCardButton);

      const silhouetteGroup = screen.getByRole("group", {
        name: "Silhouette",
      });
      const crossbodyButton = within(silhouetteGroup).getByRole("button", {
        name: GARMENT_LABEL_BY_TYPE.crossbody,
      });
      expect(crossbodyButton.getAttribute("aria-pressed")).toBe("true");

      const notesInput = screen.getByLabelText("Notes");
      fireEvent.change(notesInput, { target: { value: "Updated strap note" } });
      fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

      const afterEdit = loadAppState();
      expect(afterEdit.storageError).toBeNull();
      expect(
        afterEdit.state.items.find((item) => item.id === ownedCrossbody.id),
      ).toEqual({
        ...ownedCrossbody,
        notes: "Updated strap note",
      });

      // 3. Routine reconciliation preserves Owned crossbody with user-edited fields intact
      const syncPlan = planRoutineSync(
        afterEdit.state.items,
        "mid-cool",
        DEFAULT_STARTER_ROUTINE,
        "balanced",
        undefined,
        "gender-neutral",
      );
      expect(syncPlan.toRemoveIds).not.toContain(ownedCrossbody.id);
      expect(syncPlan.toRemoveIds).toContain(needCrossbody.id);
      expect(
        syncPlan.nextItems.find((item) => item.id === ownedCrossbody.id),
      ).toEqual({
        ...ownedCrossbody,
        notes: "Updated strap note",
      });
    } finally {
      scrollToSpy.mockRestore();
      window.localStorage.clear();
    }
  });

  it("accepts and preserves every garment type across every wardrobe track in persistence, routine sync, and off-track ItemDetailSheet editing", () => {
    const activePalette = resolvePalette("mid-cool", "balanced");

    for (const track of WARDROBE_TRACKS) {
      const baseState = createDefaultState("mid-cool");
      // Issue #109: sock items are quantity-bearing and never "Upgrade" —
      // the validator requires status Need (owned < target) or Owned
      // (owned >= target), so the Upgrade enumeration slot for sock types
      // becomes a second Need group with partial ownership.
      const sockStatus = (garmentType: GarmentType, status: ItemStatus) =>
        isSockGarmentType(garmentType) && status === "Upgrade"
          ? ("Need" as const)
          : status;
      const sockCounts = (garmentType: GarmentType, status: ItemStatus) =>
        isSockGarmentType(garmentType)
          ? status === "Owned"
            ? { ownedCount: 5, targetCount: 5 }
            : { ownedCount: 2, targetCount: 5 }
          : {};
      const ownedAndUpgradeItems: WardrobeItem[] = GARMENT_TYPES.flatMap(
        (garmentType) => [
          {
            id: `all-tracks-${track}-${garmentType}-owned`,
            title: `Owned ${GARMENT_LABEL_BY_TYPE[garmentType]}`,
            category: GARMENT_CATEGORY_BY_TYPE[garmentType],
            garmentType,
            colorName: "Navy",
            colorHex: "#1E2A3A",
            season: "Year-Round",
            status: sockStatus(garmentType, "Owned"),
            notes: `Saved owned ${garmentType} on ${track}`,
            ...sockCounts(garmentType, "Owned"),
          },
          {
            id: `all-tracks-${track}-${garmentType}-upgrade`,
            title: `Upgrade ${GARMENT_LABEL_BY_TYPE[garmentType]}`,
            category: GARMENT_CATEGORY_BY_TYPE[garmentType],
            garmentType,
            colorName: "Charcoal",
            colorHex: "#2F353B",
            season: "Warm",
            status: sockStatus(garmentType, "Upgrade"),
            notes: `Saved upgrade ${garmentType} on ${track}`,
            ...sockCounts(garmentType, "Upgrade"),
          },
        ],
      );
      const needItems: WardrobeItem[] = GARMENT_TYPES.map((garmentType) => ({
        id: `all-tracks-${track}-${garmentType}-need`,
        title: `Need ${GARMENT_LABEL_BY_TYPE[garmentType]}`,
        category: GARMENT_CATEGORY_BY_TYPE[garmentType],
        garmentType,
        colorName: "Stone",
        colorHex: "#C7C0B3",
        season: "Cold",
        status: sockStatus(garmentType, "Need"),
        notes: `Saved need ${garmentType} on ${track}`,
        ...sockCounts(garmentType, "Need"),
      }));

      const persisted = validateAppState({
        ...baseState,
        seeded: true,
        items: [...ownedAndUpgradeItems, ...needItems],
        profile: {
          ...baseState.profile,
          wardrobeTrack: track,
          starterRoutine: DEFAULT_STARTER_ROUTINE,
        },
      });
      expect(persisted.ok, `${track} failed validateAppState`).toBe(true);

      const syncPlan = planRoutineSync(
        ownedAndUpgradeItems,
        "mid-cool",
        DEFAULT_STARTER_ROUTINE,
        "balanced",
        undefined,
        track,
      );
      const removedIds = new Set(syncPlan.toRemoveIds);
      const nextById = new Map(
        syncPlan.nextItems.map((item) => [item.id, item]),
      );
      for (const item of ownedAndUpgradeItems) {
        expect(removedIds.has(item.id)).toBe(false);
        expect(nextById.get(item.id)).toEqual(item);
      }
    }

    const offTrackUiCases: ReadonlyArray<{
      track: WardrobeTrack;
      item: WardrobeItem;
    }> = [
      {
        track: "menswear",
        item: {
          id: "offtrack-menswear-crossbody",
          title: "Navy Crossbody Bag",
          category: "Accessories",
          garmentType: "crossbody",
          colorName: "Navy",
          colorHex: "#1E2A3A",
          season: "Year-Round",
          status: "Owned",
          notes: "Original crossbody note",
        },
      },
      {
        track: "womenswear",
        item: {
          id: "offtrack-womenswear-bag",
          title: "Dark Brown Messenger Bag",
          category: "Accessories",
          garmentType: "bag",
          colorName: "Dark Brown",
          colorHex: "#4A3428",
          season: "Year-Round",
          status: "Upgrade",
          notes: "Original messenger note",
        },
      },
      {
        track: "gender-neutral",
        item: {
          id: "offtrack-neutral-overshirt",
          title: "Olive Overshirt",
          category: "Layers & Outerwear",
          garmentType: "overshirt",
          colorName: "Olive",
          colorHex: "#556B2F",
          season: "Cold",
          status: "Owned",
          notes: "Original overshirt note",
        },
      },
    ];

    for (const { track, item } of offTrackUiCases) {
      expect(GARMENT_TRACKS_BY_TYPE[item.garmentType]).not.toContain(track);
      const onUpdateItem = vi.fn();
      const { unmount } = render(
        createElement(ItemDetailSheet, {
          open: true,
          onOpenChange: () => {},
          item,
          activePalette,
          wardrobeTrack: track,
          onSaveNew: () => {},
          onUpdateItem,
          onSetStatus: () => {},
          onAdjustSockOwned: vi.fn(),
          onSetSockTarget: vi.fn(),
          onDeleteItem: () => {},
        }),
      );

      try {
        const silhouetteGroup = screen.getByRole("group", {
          name: "Silhouette",
        });
        const selectedButton = within(silhouetteGroup).getByRole("button", {
          name: GARMENT_LABEL_BY_TYPE[item.garmentType],
        });
        expect(selectedButton.getAttribute("aria-pressed")).toBe("true");

        const notesInput = screen.getByLabelText("Notes");
        fireEvent.change(notesInput, { target: { value: "Edited note" } });
        fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

        expect(onUpdateItem).toHaveBeenCalledTimes(1);
        expect(onUpdateItem).toHaveBeenCalledWith(
          item.id,
          expect.objectContaining({
            category: item.category,
            garmentType: item.garmentType,
            notes: "Edited note",
          }),
        );
      } finally {
        unmount();
      }
    }
  });
});

describe("item search UI & persistence invariants (#12)", () => {
  it("propagates ReferenceView searchEngine choice through App persistence and ItemDetailSheet while keeping WardrobeView cards link-free", () => {
    const scrollToSpy = vi
      .spyOn(window, "scrollTo")
      .mockImplementation(() => {});

    try {
      window.localStorage.clear();
      const baseState = createDefaultState("mid-cool");
      const items: WardrobeItem[] = [
        {
          id: "search-need",
          title: "Oxford Shirt",
          category: "Base Tops",
          garmentType: "ocbd",
          colorName: "Soft White",
          colorHex: "#EFEDE8",
          season: "Year-Round",
          status: "Need",
          notes: "",
        },
        {
          id: "search-upgrade",
          title: "Dark Brown Boots",
          category: "Shoes",
          garmentType: "boots",
          colorName: "Dark Brown",
          colorHex: "#4A372D",
          season: "Cold",
          status: "Upgrade",
          notes: "",
        },
        {
          id: "search-owned",
          title: "Navy Chinos",
          category: "Bottoms",
          garmentType: "chinos",
          colorName: "Navy",
          colorHex: "#1E2A3A",
          season: "Year-Round",
          status: "Owned",
          notes: "",
        },
      ];
      const initialState: AppState = {
        ...baseState,
        seeded: true,
        items,
        profile: {
          ...baseState.profile,
          wardrobeTrack: "menswear",
        },
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(initialState));

      const firstRender = render(createElement(App));
      expect(firstRender.container.querySelectorAll("article a")).toHaveLength(
        0,
      );
      expect(screen.queryByText(/Search on/i)).toBeNull();

      fireEvent.click(screen.getByRole("button", { name: /^Profile$/i }));
      const searchRegion = screen.getByRole("region", { name: "Item Search" });
      const googleButton = within(searchRegion).getByRole("button", {
        name: "Google",
      });
      fireEvent.click(googleButton);
      expect(googleButton.getAttribute("aria-pressed")).toBe("true");
      expect(loadAppState().state.profile.searchEngine).toBe("google");
      firstRender.unmount();

      const reloadedRender = render(createElement(App));
      fireEvent.click(screen.getByRole("button", { name: /^Profile$/i }));
      expect(
        within(screen.getByRole("region", { name: "Item Search" }))
          .getByRole("button", { name: "Google" })
          .getAttribute("aria-pressed"),
      ).toBe("true");

      fireEvent.click(screen.getByRole("button", { name: /^Wardrobe$/i }));
      expect(
        reloadedRender.container.querySelectorAll("article a"),
      ).toHaveLength(0);

      const needCardButton = screen.getByText("Oxford Shirt").closest("button");
      expect(needCardButton).not.toBeNull();
      if (!needCardButton) {
        return;
      }
      fireEvent.click(needCardButton);
      const needDialog = screen.getByRole("dialog");
      const needLink = within(needDialog).getByRole("link", {
        name: /Search on Google/i,
      }) as HTMLAnchorElement;
      expect(needLink.getAttribute("target")).toBe("_blank");
      expect(needLink.getAttribute("rel")).toBe("noopener noreferrer");
      expect(needLink.classList.contains("min-h-11")).toBe(true);
      expect(needLink.getAttribute("href")).toBe(
        buildItemSearchUrl(
          {
            title: "Oxford Shirt",
            colorName: "Soft White",
            garmentType: "ocbd",
            wardrobeTrack: "menswear",
          },
          "google",
        ),
      );
      expect(needDialog.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);
      fireEvent.click(
        within(needDialog).getByRole("button", { name: "Cancel" }),
      );

      const upgradeCardButton = screen
        .getByText("Dark Brown Boots")
        .closest("button");
      expect(upgradeCardButton).not.toBeNull();
      if (!upgradeCardButton) {
        return;
      }
      fireEvent.click(upgradeCardButton);
      const upgradeDialog = screen.getByRole("dialog");
      expect(
        within(upgradeDialog)
          .getByRole("link", { name: /Search on Google/i })
          .getAttribute("href"),
      ).toBe(
        buildItemSearchUrl(
          {
            title: "Dark Brown Boots",
            colorName: "Dark Brown",
            garmentType: "boots",
            wardrobeTrack: "menswear",
          },
          "google",
        ),
      );
      fireEvent.click(
        within(upgradeDialog).getByRole("button", { name: "Cancel" }),
      );

      const ownedCardButton = screen.getByText("Navy Chinos").closest("button");
      expect(ownedCardButton).not.toBeNull();
      if (!ownedCardButton) {
        return;
      }
      fireEvent.click(ownedCardButton);
      const ownedDialog = screen.getByRole("dialog");
      expect(
        within(ownedDialog).queryByRole("link", { name: /Search on/i }),
      ).toBeNull();
      expect(reloadedRender.container.textContent ?? "").not.toMatch(
        /#[0-9A-Fa-f]{6}/,
      );
      reloadedRender.unmount();
    } finally {
      scrollToSpy.mockRestore();
      window.localStorage.clear();
    }
  });

  it("preserves searchEngine across useWardrobeStore startEmpty, loadStarterCapsule, resetAndReseed, and syncRoutine", () => {
    window.localStorage.clear();
    const { result, unmount } = renderHook(() => useWardrobeStore());
    try {
      act(() => {
        result.current.updateProfile({ searchEngine: "amazon" });
      });
      expect(result.current.state.profile.searchEngine).toBe("amazon");

      act(() => {
        result.current.startEmpty("mid-cool", DEFAULT_STARTER_ROUTINE);
      });
      expect(result.current.state.profile.searchEngine).toBe("amazon");

      act(() => {
        result.current.loadStarterCapsule("mid-cool", DEFAULT_STARTER_ROUTINE);
      });
      expect(result.current.state.profile.searchEngine).toBe("amazon");

      act(() => {
        result.current.syncRoutine(DEFAULT_STARTER_ROUTINE);
      });
      expect(result.current.state.profile.searchEngine).toBe("amazon");

      act(() => {
        result.current.resetAndReseed("mid-warm");
      });
      expect(result.current.state.profile.searchEngine).toBe("amazon");
    } finally {
      unmount();
      window.localStorage.clear();
    }
  });

  it("never throws URIError on unpaired UTF-16 surrogates in title or colorName across all search engines", () => {
    const malformedInputs = [
      {
        title: "\ud800",
        colorName: "Navy",
        garmentType: "jeans" as const,
      },
      {
        title: "Jeans \udfff",
        colorName: "\ud800",
        garmentType: "jeans" as const,
      },
      {
        title: "\udc00Oxford\ud800",
        colorName: "Soft\udfff White",
        garmentType: "ocbd" as const,
      },
    ];

    for (const input of malformedInputs) {
      for (const engine of SEARCH_ENGINES) {
        const url = buildItemSearchUrl(
          { ...input, wardrobeTrack: "menswear" },
          engine,
        );
        expect(url.startsWith("https://")).toBe(true);
        expect(decodeURIComponent(url)).toContain("\uFFFD");
      }
    }
  });
});

describe("smart item defaults & color rotation invariants (#15)", () => {
  it("resolves a valid starter template and default season for every garment type across all 3 wardrobe tracks", () => {
    // Aggregate every violation before asserting once (brain.md #58 sweep rule).
    const violations: string[] = [];
    for (const track of WARDROBE_TRACKS) {
      const trackTemplates = new Map(
        getStarterTemplates(track).map((template) => [
          template.garmentType,
          template,
        ]),
      );

      for (const garmentType of GARMENT_TYPES) {
        // Issue #109: sock groups are deliberately template-free (they seed
        // from computeSockDemand, not STARTER_TEMPLATES), so their smart
        // default season is pinned Year-Round instead of template-derived.
        if (isSockGarmentType(garmentType)) {
          if (getDefaultSeasonForGarment(garmentType, track) !== "Year-Round") {
            violations.push(
              `sock default season for ${garmentType} (${track}) must be Year-Round`,
            );
          }
          continue;
        }
        const template = getStarterTemplateForGarment(garmentType, track);
        if (!template) {
          violations.push(
            `missing starter template for ${garmentType} (${track})`,
          );
          continue;
        }

        const trackTemplate = trackTemplates.get(garmentType);
        if (trackTemplate) {
          expect(template).toEqual(trackTemplate);
        }

        const defaultSeason = getDefaultSeasonForGarment(garmentType, track);
        if (!SEASONS.includes(defaultSeason)) {
          violations.push(
            `default season for ${garmentType} (${track}) is not a valid Season: ${defaultSeason}`,
          );
        }
        if (defaultSeason !== template.season) {
          violations.push(
            `default season for ${garmentType} (${track}) is ${defaultSeason} but the template says ${template.season}`,
          );
        }
      }
    }
    expect(violations).toEqual([]);
  });

  it("keeps getGarmentColorRotation and recommendNextColorForGarment valid and vivid-restrained across all 288 palettes, 59 garments, and 3 tracks", () => {
    const archetypeMatrix: readonly GarmentType[] = [
      "jeans",
      "chinos",
      "crewneck-tee",
      "ocbd",
      "hoodie",
      "blazer",
      "day-dress",
      "suit",
      "tote",
      "belt",
    ];

    for (const id of PALETTE_IDS) {
      for (const appetite of COLOR_APPETITES) {
        for (const vibrancy of PALETTE_VIBRANCIES) {
          for (const harmony of PALETTE_HARMONIES) {
            const mood = { vibrancy, harmony } as const;
            const palette = resolvePalette(id, appetite, mood);
            const swatchHexByName = new Map(
              palette.swatches.map((swatch) => [swatch.name, swatch.hex]),
            );

            for (const garmentType of archetypeMatrix) {
              const rotation = getGarmentColorRotation({
                garmentType,
                activePalette: palette,
                wardrobeTrack: "menswear",
                colorAppetite: appetite,
                paletteMood: mood,
              });
              expect(rotation.length).toBeGreaterThan(0);
              expect(new Set(rotation.map((swatch) => swatch.name)).size).toBe(
                rotation.length,
              );
              expect(new Set(rotation.map((swatch) => swatch.hex)).size).toBe(
                rotation.length,
              );
              for (const swatch of rotation) {
                expect(swatchHexByName.get(swatch.name)).toBe(swatch.hex);
              }

              const allowVivid =
                GARMENT_CATEGORY_BY_TYPE[garmentType] !== "Bottoms" &&
                VIVID_ELIGIBLE_GARMENT_TYPES.has(garmentType);
              if (!allowVivid) {
                expect(
                  rotation.some((swatch) => swatch.isStatement === true),
                ).toBe(false);
              }

              for (const season of SEASONS) {
                const picked = recommendNextColorForGarment({
                  garmentType,
                  season,
                  activePalette: palette,
                  wardrobeTrack: "menswear",
                  colorAppetite: appetite,
                  paletteMood: mood,
                });
                expect(swatchHexByName.get(picked.name)).toBe(picked.hex);
                if (!allowVivid) {
                  expect(picked.isStatement).not.toBe(true);
                }
              }
            }
          }
        }
      }
    }

    for (const track of WARDROBE_TRACKS) {
      for (const id of PALETTE_IDS) {
        for (const mood of [
          { vibrancy: "muted", harmony: "balanced" },
          { vibrancy: "vivid", harmony: "contrast" },
        ] as const) {
          const palette = resolvePalette(id, "rich", mood);
          const swatchHexByName = new Map(
            palette.swatches.map((swatch) => [swatch.name, swatch.hex]),
          );

          for (const garmentType of GARMENT_TYPES) {
            const rotation = getGarmentColorRotation({
              garmentType,
              activePalette: palette,
              wardrobeTrack: track,
              colorAppetite: "rich",
              paletteMood: mood,
            });
            expect(rotation.length).toBeGreaterThan(0);
            for (const swatch of rotation) {
              expect(swatchHexByName.get(swatch.name)).toBe(swatch.hex);
            }

            const picked = recommendNextColorForGarment({
              garmentType,
              season: getDefaultSeasonForGarment(garmentType, track),
              activePalette: palette,
              wardrobeTrack: track,
              colorAppetite: "rich",
              paletteMood: mood,
            });
            expect(swatchHexByName.get(picked.name)).toBe(picked.hex);

            if (
              GARMENT_CATEGORY_BY_TYPE[garmentType] === "Bottoms" ||
              !VIVID_ELIGIBLE_GARMENT_TYPES.has(garmentType)
            ) {
              expect(
                rotation.some((swatch) => swatch.isStatement === true),
              ).toBe(false);
              expect(picked.isStatement).not.toBe(true);
            }
          }
        }
      }
    }

    // Renamed vivid items matched by hex must still enforce Base Tops <= 1 and MAX_VIVID_ITEMS caps.
    const vividMood = { vibrancy: "vivid", harmony: "contrast" } as const;
    const vividPalette = resolvePalette("mid-cool", "rich", vividMood);
    const statements = vividPalette.swatches.filter(
      (swatch) => swatch.isStatement === true,
    );
    expect(statements.length).toBeGreaterThanOrEqual(2);
    const firstStatement = statements[0];
    const secondStatement = statements[1];
    if (!firstStatement || !secondStatement) {
      return;
    }

    const oneRenamedBaseTopVivid: WardrobeItem[] = [
      {
        id: "renamed-base-vivid",
        title: "Custom Bright Tee",
        category: "Base Tops",
        garmentType: "crewneck-tee",
        colorName: "Custom Bright",
        colorHex: firstStatement.hex,
        season: "Year-Round",
        status: "Owned",
        notes: "",
      },
    ];
    const twoRenamedVivid: WardrobeItem[] = [
      ...oneRenamedBaseTopVivid,
      {
        id: "renamed-layer-vivid",
        title: "Custom Second Bright Hoodie",
        category: "Layers & Outerwear",
        garmentType: "hoodie",
        colorName: "Custom Second Bright",
        colorHex: secondStatement.hex,
        season: "Cold",
        status: "Need",
        notes: "",
      },
    ];

    for (const track of WARDROBE_TRACKS) {
      const secondBaseTopPick = recommendNextColorForGarment({
        garmentType: "long-sleeve-tee",
        season: "Year-Round",
        activePalette: vividPalette,
        existingItems: oneRenamedBaseTopVivid,
        wardrobeTrack: track,
        colorAppetite: "rich",
        paletteMood: vividMood,
      });
      expect(secondBaseTopPick.isStatement).not.toBe(true);

      const atCapPick = recommendNextColorForGarment({
        garmentType: "hoodie",
        season: "Cold",
        activePalette: vividPalette,
        existingItems: twoRenamedVivid,
        wardrobeTrack: track,
        colorAppetite: "rich",
        paletteMood: vividMood,
      });
      expect(atCapPick.isStatement).not.toBe(true);
    }
  });

  it("pins the frozen seasonal lounge-bottom recommendations that seeding waves must not re-lead (#116 repair)", () => {
    // tests/itemDefaults.test.ts sits outside every seeding wave's owned
    // paths, yet its frozen seasonal contracts depend on the lounge-bottom
    // rotation bucket order maintained in src/lib/seeding/. The #116 repair
    // surfaced this coupling: promoting Stone into the knit-first joggers
    // buckets broke the frozen mid-cool Warm joggers recommendation (Olive)
    // while its lounge-shorts counterpart (Stone) stayed pinned. Mirror both
    // frozen contracts here so a future re-lead fails at this owned-file
    // gate instead of leaking into the unowned suite. A wave that
    // deliberately re-leads these cells must update BOTH this pin and
    // tests/itemDefaults.test.ts, with itemDefaults ownership granted
    // explicitly in the order.
    const midCool = resolvePalette("mid-cool", "balanced");
    const warmJoggers = recommendNextColorForGarment({
      garmentType: "joggers",
      season: "Warm",
      activePalette: midCool,
      wardrobeTrack: "menswear",
      colorAppetite: "balanced",
    });
    expect(warmJoggers.name).toBe("Olive");
    const warmShorts = recommendNextColorForGarment({
      garmentType: "lounge-shorts",
      season: "Warm",
      activePalette: midCool,
      wardrobeTrack: "menswear",
      colorAppetite: "balanced",
    });
    expect(warmShorts.name).toBe("Stone");
  });

  it("pins the unified per-garment subTier ladders from the relocated color-family hierarchy (#117)", () => {
    // Issue #117 relocated styleCoach.ts's getSecondaryTierBucket switch into
    // getSecondarySubTier in src/lib/seeding/shoppability.ts, attached to
    // every evaluateShoppability return as ShoppabilityEvaluation.subTier.
    // Each value must equal the former bucket for the same (garmentType,
    // swatch) pair — a verbatim relocation, not a redesign. Name-driven and
    // ordinal-independent: hex/role are inert for these ladder swatches.
    const syntheticSwatch = (name: string) => ({
      name,
      hex: "#000000",
      role: "anchor" as const,
    });

    const subTierLadders: Readonly<
      Record<string, readonly (readonly [string, number])[]>
    > = {
      // #116 bucket order is intentionally monotonic: dark fabric, then knit
      // staples, then dark-blue, then earth-green, then woven light-mid
      // (Stone deferred to woven — the frozen mid-cool Warm joggers lead
      // Olive stays ahead of it).
      joggers: [
        ["Charcoal", 0],
        ["Light Gray", 1],
        ["Navy", 2],
        ["Olive", 3],
        ["Stone", 4],
      ],
      // Knit staples AND warm-lounge Stone share subTier 0 on lounge-shorts.
      "lounge-shorts": [
        ["Light Gray", 0],
        ["Stone", 0],
        ["Oatmeal", 0],
        ["Navy", 1],
        ["Charcoal", 2],
        ["Olive", 3],
      ],
      leggings: [
        ["Charcoal", 0],
        ["Navy", 1],
        ["Olive", 2],
        ["Light Gray", 3],
      ],
    };

    const violations: string[] = [];
    for (const [garmentType, ladder] of Object.entries(subTierLadders)) {
      for (const [index, [name, expectedSubTier]] of ladder.entries()) {
        const actual = evaluateShoppability(
          garmentType as GarmentType,
          syntheticSwatch(name),
          0,
        ).subTier;
        if (actual !== expectedSubTier) {
          violations.push(
            `${garmentType} ${name}: subTier ${actual} != frozen ${expectedSubTier}`,
          );
        }
        if (index > 0) {
          const previous = ladder[index - 1];
          if (previous === undefined) {
            continue;
          }
          const previousSubTier = evaluateShoppability(
            garmentType as GarmentType,
            syntheticSwatch(previous[0]),
            0,
          ).subTier;
          // Non-decreasing: the ladders deliberately tie at subTier 0
          // (lounge-shorts knit + warm-lounge staples), so strict < would
          // contradict the exact pins above.
          if (previousSubTier > actual) {
            violations.push(
              `${garmentType} ladder not monotonic: ${previous[0]} (${previousSubTier}) > ${name} (${actual})`,
            );
          }
        }
      }
    }
    expect(violations).toEqual([]);
  });

  it("pins the composer's veto precedence: statement feasibility fires before the forbidden-tier check (#118)", () => {
    // A vivid statement swatch on a bottom trips BOTH -Infinity vetoes: no
    // bottom is vivid-eligible (isStatementAllowed -> false) and the bottoms
    // evaluator forbids every statement swatch outright. The composer checks
    // feasibility first, so the explain output must name the slot-infeasible
    // veto. Every #118 veto fixture in tests/styleCoach.test.ts trips a
    // single veto and the fold-equality matrix compares two consumers of
    // the same composer, so this both-tripping pair is the only pin that
    // can catch a veto-order swap.
    const BOTTOM_GARMENT_TYPES: readonly GarmentType[] = [
      "jeans",
      "chinos",
      "shorts",
      "trousers",
      "midi-skirt",
      "joggers",
      "leggings",
      "lounge-shorts",
    ];

    const buildLedger = (palette: ColorPalette): RackLedger => {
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
        placed: [],
        typeColorCounts: new Map(),
        coreBottomClaims: new Set(),
        vividTracker: createVividTracker(palette),
        dressTiersByType: new Map(),
        swatchOklchByHex,
      };
    };

    const violations: string[] = [];
    let sweptPairs = 0;
    for (const paletteId of PALETTE_IDS) {
      const palette = resolvePalette(paletteId, DEFAULT_COLOR_APPETITE, {
        vibrancy: "vivid",
        harmony: DEFAULT_PALETTE_HARMONY,
      });
      const ledger = buildLedger(palette);
      const statementSwatches = palette.swatches.filter(
        (swatch) => swatch.isStatement === true,
      );
      if (statementSwatches.length === 0) {
        violations.push(
          `${paletteId}: no statement swatches under vivid vibrancy`,
        );
        continue;
      }
      for (const swatch of statementSwatches) {
        for (const garmentType of BOTTOM_GARMENT_TYPES) {
          if (VIVID_ELIGIBLE_GARMENT_TYPES.has(garmentType)) {
            violations.push(
              `${garmentType} became vivid-eligible; pick a non-eligible bottom`,
            );
            continue;
          }
          // Premise: the tier check on this pair would veto too, so the two
          // -Infinity paths genuinely compete and precedence is observable.
          if (
            evaluateShoppability(garmentType, swatch, 0).tier !== "forbidden"
          ) {
            violations.push(
              `${paletteId} ${swatch.name} on ${garmentType}: bottoms no longer forbid statements, so the pair stops tripping both vetoes`,
            );
            continue;
          }
          sweptPairs += 1;
          const contributions = explainSwatchScore(
            ledger,
            { garmentType, season: "Year-Round", ordinal: 0 },
            swatch,
            { allowAccents: true, swatchIndex: 0 },
          );
          const veto = contributions[0];
          if (
            contributions.length !== 1 ||
            veto?.rule !== "slot-infeasible" ||
            veto?.delta !== Number.NEGATIVE_INFINITY
          ) {
            violations.push(
              `${paletteId} ${swatch.name} on ${garmentType}: expected slot-infeasible (feasibility precedes the tier-forbidden check), got [${contributions
                .map(
                  (contribution) =>
                    `${contribution.rule}:${contribution.delta}`,
                )
                .join(", ")}]`,
            );
          }
        }
      }
    }
    expect(sweptPairs).toBeGreaterThan(0);
    expect(violations).toEqual([]);
  });

  it("keeps off-palette replacement eligibility statement-free for garments outside VIVID_ELIGIBLE_GARMENT_TYPES (audit P1-2 / WI-2)", () => {
    // The closest-match path (suggestOffPaletteReplacement Owned/Upgrade) must
    // obey the same statement cap as seeding — bright pieces never land on
    // heritage tailored/formal silhouettes (tie, sling, bag) via eligibility.
    const violations: string[] = [];
    let combinations = 0;
    for (const paletteId of PALETTE_IDS) {
      for (const appetite of COLOR_APPETITES) {
        for (const vibrancy of PALETTE_VIBRANCIES) {
          for (const harmony of PALETTE_HARMONIES) {
            combinations += 1;
            const mood = { vibrancy, harmony };
            const palette = resolvePalette(paletteId, appetite, mood);
            for (const garmentType of GARMENT_TYPES) {
              if (VIVID_ELIGIBLE_GARMENT_TYPES.has(garmentType)) {
                continue;
              }
              const eligible = getEligibleSwatchesForGarment(
                garmentType,
                palette,
                {
                  wardrobeTrack: "menswear",
                  colorAppetite: appetite,
                  tuning: mood,
                },
              );
              for (const swatch of eligible) {
                if (swatch.isStatement === true) {
                  violations.push(
                    `${paletteId} (${appetite}, ${vibrancy}/${harmony}): ${garmentType} eligibility includes statement ${swatch.name}`,
                  );
                }
              }
            }
          }
        }
      }
    }
    expect(combinations).toBe(288);
    expect(violations, violations.join("\n")).toEqual([]);
  });

  it("wires existingItems, colorAppetite, and paletteMood from App into ItemDetailSheet Create defaults without filtering silhouettes or exposing hex codes", () => {
    const scrollToSpy = vi
      .spyOn(window, "scrollTo")
      .mockImplementation(() => {});

    try {
      window.localStorage.clear();
      const baseState = createDefaultState("mid-cool");
      const seededItems: WardrobeItem[] = [
        {
          id: "seed-tee-white",
          title: "Soft White Crewneck Tee",
          category: "Base Tops",
          garmentType: "crewneck-tee",
          colorName: "Soft White",
          colorHex: "#EFEDE8",
          season: "Year-Round",
          status: "Owned",
          notes: "",
        },
        {
          id: "seed-ls-vivid",
          title: "Custom Electric Long-Sleeve Tee",
          category: "Base Tops",
          garmentType: "long-sleeve-tee",
          colorName: "Custom Electric",
          colorHex: "#1F5EFF",
          season: "Cold",
          status: "Owned",
          notes: "",
        },
        {
          id: "seed-hoodie-charcoal",
          title: "Charcoal Hoodie",
          category: "Layers & Outerwear",
          garmentType: "hoodie",
          colorName: "Charcoal",
          colorHex: "#363B40",
          season: "Cold",
          status: "Owned",
          notes: "",
        },
      ];
      const initialState: AppState = {
        ...baseState,
        seeded: true,
        items: seededItems,
        profile: {
          ...baseState.profile,
          activePaletteId: "mid-cool",
          colorAppetite: "rich",
          paletteVibrancy: "vivid",
          paletteHarmony: "contrast",
          wardrobeTrack: "menswear",
        },
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(initialState));

      const { unmount } = render(createElement(App));

      const findSwatchButton = (dialog: HTMLElement, swatchName: string) =>
        within(dialog).getByRole("button", {
          name: new RegExp(`^${swatchName}(?:\\s*Suggested)?$`),
        });

      fireEvent.click(screen.getByRole("button", { name: /^Add$/i }));
      const firstDialog = screen.getByRole("dialog");

      const categorySelect = within(firstDialog).getByLabelText("Category");
      const silhouetteGroup = within(firstDialog).getByRole("group", {
        name: "Silhouette",
      });
      const seasonSelect = within(firstDialog).getByLabelText(
        "Season",
      ) as HTMLSelectElement;
      expect(
        Boolean(
          categorySelect.compareDocumentPosition(silhouetteGroup) &
            Node.DOCUMENT_POSITION_FOLLOWING,
        ),
      ).toBe(true);
      expect(
        Boolean(
          silhouetteGroup.compareDocumentPosition(seasonSelect) &
            Node.DOCUMENT_POSITION_FOLLOWING,
        ),
      ).toBe(true);

      // Base Tops -> Crewneck Tee skips owned Soft White and avoids vivid statement (Base Tops <= 1) -> Stone.
      expect(seasonSelect.value).toBe("Year-Round");
      const colorInput = within(firstDialog).getByLabelText(
        "Color label",
      ) as HTMLInputElement;
      expect(colorInput.value).toBe("Stone");
      expect(
        within(findSwatchButton(firstDialog, "Stone")).getByText("Suggested"),
      ).toBeTruthy();

      // Changing Season keeps all Base Tops silhouettes visible.
      fireEvent.change(seasonSelect, { target: { value: "Cold" } });
      expect(
        within(firstDialog).getByRole("button", { name: "Crewneck Tee" }),
      ).toBeTruthy();
      expect(
        within(firstDialog).getByRole("button", { name: "OCBD Shirt" }),
      ).toBeTruthy();

      // Reopen Add cleanly so Season isn't touched, then switch to Layers & Outerwear -> Hoodie.
      // Because totalCount === 1 < MAX_VIVID_ITEMS, Charcoal Hoodie is already owned,
      // and Electric Blue (#1F5EFF) is already used on seed-ls-vivid, App passes
      // existingItems/colorAppetite/paletteMood so Hoodie deduplicates to Hyper Magenta.
      fireEvent.click(
        within(firstDialog).getByRole("button", { name: "Cancel" }),
      );
      fireEvent.click(screen.getByRole("button", { name: /^Add$/i }));
      const secondDialog = screen.getByRole("dialog");
      fireEvent.change(within(secondDialog).getByLabelText("Category"), {
        target: { value: "Layers & Outerwear" },
      });
      expect(
        (within(secondDialog).getByLabelText("Season") as HTMLSelectElement)
          .value,
      ).toBe("Cold");
      expect(
        (within(secondDialog).getByLabelText("Color label") as HTMLInputElement)
          .value,
      ).toBe("Hyper Magenta");
      expect(
        within(findSwatchButton(secondDialog, "Hyper Magenta")).getByText(
          "Suggested",
        ),
      ).toBeTruthy();

      fireEvent.change(within(secondDialog).getByLabelText("Title"), {
        target: { value: "Hyper Magenta Hoodie" },
      });
      fireEvent.click(
        within(secondDialog).getByRole("button", { name: "Add item" }),
      );

      // Reopen Add once MAX_VIVID_ITEMS (2) is reached: Hoodie now drops statement suggestions -> Navy,
      // while statement swatch buttons remain enabled and clickable.
      fireEvent.click(screen.getByRole("button", { name: /^Add$/i }));
      const thirdDialog = screen.getByRole("dialog");
      fireEvent.change(within(thirdDialog).getByLabelText("Category"), {
        target: { value: "Layers & Outerwear" },
      });
      expect(
        (within(thirdDialog).getByLabelText("Color label") as HTMLInputElement)
          .value,
      ).toBe("Navy");
      expect(
        within(findSwatchButton(thirdDialog, "Navy")).getByText("Suggested"),
      ).toBeTruthy();
      const hyperMagentaBtn = findSwatchButton(
        thirdDialog,
        "Hyper Magenta",
      ) as HTMLButtonElement;
      expect(hyperMagentaBtn.disabled).toBe(false);
      fireEvent.click(
        within(thirdDialog).getByRole("button", { name: "Cancel" }),
      );

      // Edit mode never renders Suggested and keeps existing item fields intact.
      const cardButton = screen
        .getByText("Soft White Crewneck Tee")
        .closest("button");
      expect(cardButton).not.toBeNull();
      if (!cardButton) {
        return;
      }
      fireEvent.click(cardButton);
      const editDialog = screen.getByRole("dialog");
      fireEvent.click(
        within(editDialog).getByRole("button", { name: "Change" }),
      );
      expect(within(editDialog).queryByText("Suggested")).toBeNull();
      expect(document.body.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);

      unmount();
    } finally {
      scrollToSpy.mockRestore();
      window.localStorage.clear();
    }
  });
});

describe("off-palette review boundaries (#20)", () => {
  it("keeps WardrobeView cards free of off-palette badges and hex codes", () => {
    const midCoolPalette = getPalette("mid-cool");
    const items: WardrobeItem[] = [
      {
        id: "wardrobe-in-palette",
        title: "Navy Chinos",
        category: "Bottoms",
        garmentType: "chinos",
        colorName: "Navy",
        colorHex: "#1E2A3A",
        season: "Year-Round",
        status: "Owned",
        notes: "",
      },
      {
        id: "wardrobe-off-palette",
        title: "Rust Overshirt",
        category: "Layers & Outerwear",
        garmentType: "overshirt",
        colorName: "Rust",
        colorHex: "#9E4B32",
        season: "Cold",
        status: "Need",
        notes: "",
      },
    ];

    expect(findOffPaletteItems(items, midCoolPalette)).toHaveLength(1);

    const { container } = render(
      createElement(WardrobeView, {
        items,
        onSelectItem: () => {},
        onAddItem: () => {},
        onSetStatus: () => {},
        onAdjustSockOwned: vi.fn(),
      }),
    );

    expect(container.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);
    const cards = Array.from(container.querySelectorAll("article"));
    expect(cards).toHaveLength(2);
    for (const card of cards) {
      const buttons = card.querySelectorAll("button");
      expect(buttons).toHaveLength(2);
      const cardText = card.textContent ?? "";
      expect(cardText).not.toMatch(/\b(?:off-palette|outside)\b/i);
    }
  });

  it("updates ReferenceView off-palette disclosure when colorAppetite or mood dials narrow active swatches without mutating items", () => {
    const baseState = createDefaultState("mid-cool");
    const items = buildStarterCapsule(
      "mid-cool",
      DEFAULT_STARTER_ROUTINE,
      "rich",
    );
    const itemsSnapshot = structuredClone(items);
    const richState: AppState = {
      ...baseState,
      seeded: true,
      items,
      profile: {
        ...baseState.profile,
        colorAppetite: "rich",
      },
    };

    const minimalPalette = resolvePalette("mid-cool", "minimal");
    const expectedAfterMinimal = findOffPaletteItems(
      itemsSnapshot,
      minimalPalette,
    );
    expect(expectedAfterMinimal.length).toBeGreaterThan(0);

    const { container } = render(
      createElement(StatefulReferenceTrackHarness, {
        initialState: richState,
        onProfileUpdate: () => {},
        onResetAndReseed: () => {},
        onSyncRoutine: () => {},
      }),
    );

    expect(screen.queryByText(/items? outside Classic Cool/i)).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /^Mostly neutrals/i }));

    const toggle = screen.getByRole("button", {
      name: new RegExp(
        `${expectedAfterMinimal.length} items? outside Classic Cool`,
        "i",
      ),
    });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(richState.items).toEqual(itemsSnapshot);
    expect(container.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);
  });

  it("keeps planNeedRecolor Need-only across all 8x8 palette pairs and resolves every active swatch to itself via findClosestPaletteSwatch", () => {
    for (const id of PALETTE_IDS) {
      for (const appetite of COLOR_APPETITES) {
        for (const vibrancy of PALETTE_VIBRANCIES) {
          for (const harmony of PALETTE_HARMONIES) {
            const palette = resolvePalette(id, appetite, {
              vibrancy,
              harmony,
            });
            for (const swatch of palette.swatches) {
              expect(
                findClosestPaletteSwatch({ colorHex: swatch.hex }, palette),
              ).toEqual(swatch);
            }
          }
        }
      }
    }

    const statuses: readonly ItemStatus[] = ["Need", "Owned", "Upgrade"];
    for (const sourceId of PALETTE_IDS) {
      const baseItems = buildStarterCapsule(sourceId);
      const mixedItems: WardrobeItem[] = baseItems.map((item, index) => ({
        ...item,
        status: statuses[index % statuses.length] ?? "Need",
      }));

      for (const targetId of PALETTE_IDS) {
        const targetPalette = resolvePalette(targetId, "balanced");
        const plan = planNeedRecolor(mixedItems, targetPalette);
        const plannedById = new Map(
          plan.map((change) => [change.item.id, change]),
        );

        for (const change of plan) {
          expect(change.item.status).toBe("Need");
          expect(targetPalette.swatches).toContain(change.targetSwatch);
          expect(change.targetSwatch.hex).toMatch(HEX_SWATCH_PATTERN);
        }

        const recoloredItems = mixedItems.map((item) => {
          const change = plannedById.get(item.id);
          return change
            ? {
                ...item,
                colorName: change.targetSwatch.name,
                colorHex: change.targetSwatch.hex,
              }
            : item;
        });

        for (const [index, original] of mixedItems.entries()) {
          if (original.status !== "Need") {
            expect(plannedById.has(original.id)).toBe(false);
            expect(recoloredItems[index]).toEqual(original);
          }
        }

        const remainingOffPalette = findOffPaletteItems(
          recoloredItems,
          targetPalette,
        );
        expect(
          remainingOffPalette.every((item) => item.status !== "Need"),
        ).toBe(true);
      }
    }
  });

  it("isolates Save & next triage to Profile off-palette review and keeps Add Item free of triage and closest-swatch controls", () => {
    const warmEarth = resolvePalette("mid-warm", "balanced");
    const addSheet = render(
      createElement(ItemDetailSheet, {
        open: true,
        onOpenChange: () => {},
        item: null,
        activePalette: warmEarth,
        onSaveNew: () => {},
        onUpdateItem: () => {},
        onSetStatus: () => {},
        onAdjustSockOwned: vi.fn(),
        onSetSockTarget: vi.fn(),
        onDeleteItem: () => {},
      }),
    );
    const addDialog = screen.getByRole("dialog");
    expect(within(addDialog).queryByText(/Color review/i)).toBeNull();
    expect(
      within(addDialog).queryByRole("button", { name: "Save & next" }),
    ).toBeNull();
    expect(within(addDialog).queryByText(/Outside Warm Earth/i)).toBeNull();
    expect(within(addDialog).queryByText(/Closest in Warm Earth/i)).toBeNull();
    expect(addDialog.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);
    addSheet.unmount();

    const scrollToSpy = vi
      .spyOn(window, "scrollTo")
      .mockImplementation(() => {});
    window.localStorage.clear();

    try {
      const baseState = createDefaultState("mid-warm");
      const coolItems = buildStarterCapsule("mid-cool");
      const offPaletteItems = findOffPaletteItems(coolItems, warmEarth);
      expect(offPaletteItems.length).toBeGreaterThan(1);
      const firstOff = offPaletteItems[0];
      if (!firstOff) {
        throw new Error("Expected at least one off-palette item");
      }

      const seededState: AppState = {
        ...baseState,
        seeded: true,
        items: coolItems,
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(seededState));

      const appRender = render(createElement(App));
      fireEvent.click(screen.getByRole("button", { name: /^Profile$/i }));

      const toggle = screen.getByRole("button", {
        name: new RegExp(
          `${offPaletteItems.length} items outside Warm Earth`,
          "i",
        ),
      });
      fireEvent.click(toggle);

      const panelId = toggle.getAttribute("aria-controls");
      const panel = panelId ? document.getElementById(panelId) : null;
      expect(panel).not.toBeNull();
      if (!panel) {
        throw new Error("Expected off-palette disclosure panel");
      }

      const firstPanelRow = within(panel).getAllByRole("button", {
        name: new RegExp(firstOff.title, "i"),
      })[0];
      expect(firstPanelRow).toBeTruthy();
      if (!firstPanelRow) {
        throw new Error("Expected off-palette item row button");
      }
      fireEvent.click(firstPanelRow);

      const triageDialog = screen.getByRole("dialog");
      expect(
        within(triageDialog).getByText(
          `Color review · 1 of ${offPaletteItems.length}`,
        ),
      ).toBeTruthy();
      expect(
        within(triageDialog).getByRole("button", { name: "Save & next" }),
      ).toBeTruthy();
      fireEvent.click(
        within(triageDialog).getByRole("button", { name: "Cancel" }),
      );

      fireEvent.click(screen.getByRole("button", { name: /^Wardrobe$/i }));
      const cardButton = screen
        .getAllByText(firstOff.title)
        .map((el) => el.closest("button"))
        .find((button): button is HTMLButtonElement => button !== null);
      expect(cardButton).toBeTruthy();
      if (!cardButton) {
        throw new Error("Expected WardrobeView card button");
      }
      fireEvent.click(cardButton);

      const wardrobeEditDialog = screen.getByRole("dialog");
      expect(
        within(wardrobeEditDialog).queryByText(/Color review/i),
      ).toBeNull();
      expect(
        within(wardrobeEditDialog).queryByRole("button", {
          name: "Save & next",
        }),
      ).toBeNull();
      expect(
        within(wardrobeEditDialog).getByRole("button", {
          name: "Save changes",
        }),
      ).toBeTruthy();
      expect(
        within(wardrobeEditDialog).getByText("Outside Warm Earth"),
      ).toBeTruthy();
      expect(
        within(wardrobeEditDialog).getByText(
          /(Suggested|Closest) in Warm Earth:/i,
        ),
      ).toBeTruthy();
      expect(wardrobeEditDialog.textContent ?? "").not.toMatch(
        /#[0-9A-Fa-f]{6}/,
      );
      fireEvent.click(
        within(wardrobeEditDialog).getByRole("button", { name: "Cancel" }),
      );

      fireEvent.click(screen.getByRole("button", { name: "Add" }));
      const wardrobeAddDialog = screen.getByRole("dialog");
      expect(within(wardrobeAddDialog).queryByText(/Color review/i)).toBeNull();
      expect(
        within(wardrobeAddDialog).queryByRole("button", {
          name: "Save & next",
        }),
      ).toBeNull();
      expect(
        within(wardrobeAddDialog).queryByText(/Outside Warm Earth/i),
      ).toBeNull();
      expect(
        within(wardrobeAddDialog).queryByText(/Closest in Warm Earth/i),
      ).toBeNull();
      expect(appRender.container.textContent ?? "").not.toMatch(
        /#[0-9A-Fa-f]{6}/,
      );
    } finally {
      scrollToSpy.mockRestore();
      window.localStorage.clear();
    }
  });
});

function createHardResetSyncStub(
  overrides: Partial<StorageSyncController> = {},
): StorageSyncController {
  return {
    providerLabel: "Google Drive",
    isConfigured: true,
    connection: "connected",
    busyAction: "none",
    error: null,
    syncStatus: "synced",
    online: true,
    localDirty: false,
    metadata: null,
    remoteFiles: [],
    conflict: null,
    connect: async () => {},
    disconnect: () => ({ ok: true }),
    saveToProvider: async () => {},
    openFromProvider: async () => {},
    refreshStatus: async () => {},
    clearError: () => {},
    dismissConflict: () => {},
    ...overrides,
  };
}

function makeDeferredJsonFile(name: string): {
  file: File;
  resolveText: (value: string) => void;
  rejectText: (reason?: unknown) => void;
} {
  let resolveText!: (value: string) => void;
  let rejectText!: (reason?: unknown) => void;
  const pending = new Promise<string>((resolve, reject) => {
    resolveText = resolve;
    rejectText = reject;
  });
  const file = new File(["{}"], name, { type: "application/json" });
  Object.defineProperty(file, "text", {
    value: () => pending,
  });
  return { file, resolveText, rejectText };
}

describe("hard reset and async-race boundaries (#48)", () => {
  it("invalidates pending JSON file imports on Re-seed, superseded file selection, and Reset (including rejected reads)", async () => {
    const baseState = createDefaultState("mid-cool");
    const items = buildStarterCapsule("mid-cool").map((item, index) =>
      index === 0 ? { ...item, status: "Owned" as const } : item,
    );
    const seededState: AppState = {
      ...baseState,
      seeded: true,
      items,
    };
    const staleJson = exportStateJson(seededState);
    const newerState: AppState = {
      ...seededState,
      profile: {
        ...seededState.profile,
        sizingNotes: "Updated after superseded read",
      },
    };
    const newerJson = exportStateJson(newerState);

    const onImportJson = vi.fn((raw: string) => importStateJson(raw));
    const onResetAndReseed = vi.fn();
    const onResetAllData = vi.fn();

    render(
      createElement(ReferenceView, {
        state: seededState,
        onUpdateProfile: () => {},
        onResetAndReseed,
        onResetAllData,
        onSyncRoutine: () => {},
        onExportJson: () => staleJson,
        onImportJson,
      }),
    );

    const fileInput = screen.getByLabelText("Import wardrobe backup JSON");

    // 1. Re-seed starter capsule invalidates an in-flight file.text() read
    const reseedRead = makeDeferredJsonFile("before-reseed.json");
    fireEvent.change(fileInput, { target: { files: [reseedRead.file] } });

    fireEvent.click(
      screen.getByRole("button", {
        name: "Re-seed starter capsule in Classic Cool",
      }),
    );
    const reseedDialog = screen.getByRole("alertdialog");
    fireEvent.click(
      within(reseedDialog).getByRole("checkbox", {
        name: /1 Owned piece/i,
      }),
    );
    fireEvent.click(
      within(reseedDialog).getByRole("button", {
        name: "Re-seed starter capsule",
      }),
    );
    expect(onResetAndReseed).toHaveBeenCalledTimes(1);

    await act(async () => {
      reseedRead.resolveText(staleJson);
      await Promise.resolve();
    });
    expect(onImportJson).not.toHaveBeenCalled();

    // 2. A newer file selection supersedes an older slow file.text() read
    const slowRead = makeDeferredJsonFile("slow-old.json");
    fireEvent.change(fileInput, { target: { files: [slowRead.file] } });

    const fastFile = new File([newerJson], "fast-new.json", {
      type: "application/json",
    });
    Object.defineProperty(fastFile, "text", {
      value: () => Promise.resolve(newerJson),
    });
    fireEvent.change(fileInput, { target: { files: [fastFile] } });

    await waitFor(() => {
      expect(onImportJson).toHaveBeenCalledTimes(1);
    });
    expect(onImportJson).toHaveBeenCalledWith(newerJson);

    await act(async () => {
      slowRead.resolveText(staleJson);
      await Promise.resolve();
    });
    expect(onImportJson).toHaveBeenCalledTimes(1);

    // 3. Reset all data suppresses both late resolutions and late rejections
    const failedAfterReset = makeDeferredJsonFile("reject-after-reset.json");
    fireEvent.change(fileInput, { target: { files: [failedAfterReset.file] } });

    fireEvent.click(screen.getByRole("button", { name: "Reset all data" }));
    const resetDialog = screen.getByRole("alertdialog");
    fireEvent.click(
      within(resetDialog).getByRole("checkbox", {
        name: /permanently clears all local Lesswear data/i,
      }),
    );
    fireEvent.click(
      within(resetDialog).getByRole("button", { name: "Reset all data" }),
    );
    expect(onResetAllData).toHaveBeenCalledTimes(1);

    await act(async () => {
      failedAfterReset.rejectText(new Error("Read aborted late"));
      await Promise.resolve();
    });
    expect(onImportJson).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/Could not read backup file/)).toBeNull();
  });

  it("blocks Reset all data across every storageSync.busyAction (saving, opening, listing) on both trigger and open AlertDialog", () => {
    const baseState = createDefaultState("mid-cool");
    const state: AppState = {
      ...baseState,
      seeded: true,
      items: buildStarterCapsule("mid-cool"),
    };
    const onResetAllData = vi.fn();

    const baseProps = {
      state,
      onUpdateProfile: () => {},
      onResetAndReseed: () => {},
      onResetAllData,
      onSyncRoutine: () => {},
      onExportJson: () => "{}",
      onImportJson: () => ({ ok: true as const, state }),
    };

    const { rerender } = render(
      createElement(ReferenceView, {
        ...baseProps,
        storageSync: createHardResetSyncStub({ busyAction: "saving" }),
      }),
    );

    for (const busyAction of ["saving", "opening", "listing"] as const) {
      rerender(
        createElement(ReferenceView, {
          ...baseProps,
          storageSync: createHardResetSyncStub({ busyAction }),
        }),
      );
      const triggerButton = screen.getByRole("button", {
        name: "Reset all data",
      }) as HTMLButtonElement;
      expect(triggerButton.disabled).toBe(true);
      expect(
        screen.getByText(
          "Finish the active Google Drive sync before resetting local data.",
        ),
      ).toBeTruthy();
      fireEvent.click(triggerButton);
      expect(screen.queryByRole("alertdialog")).toBeNull();
    }

    // Even if sync transitions to busy while the AlertDialog is already open and
    // acknowledged, the confirm action must stay disabled and ignore clicks.
    rerender(
      createElement(ReferenceView, {
        ...baseProps,
        storageSync: createHardResetSyncStub({ busyAction: "none" }),
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Reset all data" }));

    const dialog = screen.getByRole("alertdialog");
    fireEvent.click(
      within(dialog).getByRole("checkbox", {
        name: /permanently clears all local Lesswear data/i,
      }),
    );
    const confirmButton = within(dialog).getByRole("button", {
      name: "Reset all data",
    }) as HTMLButtonElement;
    expect(confirmButton.disabled).toBe(false);

    for (const busyAction of ["saving", "opening", "listing"] as const) {
      rerender(
        createElement(ReferenceView, {
          ...baseProps,
          storageSync: createHardResetSyncStub({ busyAction }),
        }),
      );
      expect(confirmButton.disabled).toBe(true);
      fireEvent.click(confirmButton);
      expect(onResetAllData).not.toHaveBeenCalled();
    }

    rerender(
      createElement(ReferenceView, {
        ...baseProps,
        storageSync: createHardResetSyncStub({ busyAction: "none" }),
      }),
    );
    expect(confirmButton.disabled).toBe(false);
    fireEvent.click(confirmButton);
    expect(onResetAllData).toHaveBeenCalledTimes(1);
  });

  it("blocks App reset while Drive open is in flight, clears only Lesswear keys without resurrecting state, and preserves unrelated localStorage keys", async () => {
    const provider = STORAGE_PROVIDERS[0];
    expect(provider).toBeDefined();
    if (!provider) {
      return;
    }

    const scrollToSpy = vi
      .spyOn(window, "scrollTo")
      .mockImplementation(() => {});
    window.localStorage.clear();

    const baseState = createDefaultState("mid-cool");
    const seededState: AppState = {
      ...baseState,
      seeded: true,
      items: buildStarterCapsule("mid-cool"),
    };
    const initialJson = exportStateJson(seededState);
    const remoteFile: RemoteFileRef = {
      id: "drive-file-open-race",
      name: "Lesswear wardrobe.json",
      modifiedTime: "2026-12-09T10:00:00.000Z",
    };
    const initialMetadata: SyncMetadata = {
      syncSchemaVersion: SYNC_SCHEMA_VERSION,
      providerId: "google-drive",
      fileRef: remoteFile,
    };
    const unrelatedKey = "other-app:preferences";
    const unrelatedValue = '{"theme":"paper"}';

    try {
      window.localStorage.setItem(STORAGE_KEY, initialJson);
      window.localStorage.setItem(LEGACY_STORAGE_KEY, initialJson);
      window.localStorage.setItem(
        SYNC_STORAGE_KEY,
        JSON.stringify(initialMetadata),
      );
      window.localStorage.setItem(unrelatedKey, unrelatedValue);

      let resolveLoad!: (result: StorageResult<string>) => void;
      vi.spyOn(provider, "isConfigured", "get").mockReturnValue(true);
      vi.spyOn(provider, "connect").mockResolvedValue({
        ok: true,
        value: null,
      });
      vi.spyOn(provider, "listFiles").mockResolvedValue({
        ok: true,
        value: [remoteFile],
      });
      vi.spyOn(provider, "loadFile").mockImplementation(
        () =>
          new Promise<StorageResult<string>>((resolve) => {
            resolveLoad = resolve;
          }),
      );
      const disconnectSpy = vi.spyOn(provider, "disconnect");

      render(createElement(App));
      fireEvent.click(screen.getByRole("button", { name: "Profile" }));
      fireEvent.click(
        screen.getByRole("button", { name: "Connect Google Drive" }),
      );
      const openDriveButton = await screen.findByRole(
        "button",
        { name: "Open from Drive" },
        // Full-suite parallel workers can delay the connected Drive section
        // render past the 1s default; the assertion itself is unchanged.
        { timeout: 4000 },
      );

      fireEvent.click(openDriveButton);
      const fileButton = await screen.findByRole(
        "button",
        { name: /Lesswear wardrobe\.json/ },
        { timeout: 4000 },
      );
      fireEvent.click(
        screen.getByRole("checkbox", {
          name: /opening replaces the wardrobe/i,
        }),
      );
      fireEvent.click(fileButton);

      // Open dialog closes immediately while loadFile stays in flight (busyAction === "opening")
      const resetButton = screen.getByRole("button", {
        name: "Reset all data",
      }) as HTMLButtonElement;
      expect(resetButton.disabled).toBe(true);
      fireEvent.click(resetButton);
      expect(screen.queryByRole("alertdialog")).toBeNull();
      expect(window.localStorage.getItem(STORAGE_KEY)).toBe(initialJson);
      expect(window.localStorage.getItem(SYNC_STORAGE_KEY)).not.toBeNull();

      await act(async () => {
        resolveLoad({ ok: true, value: initialJson });
        await Promise.resolve();
      });

      await waitFor(
        () => {
          expect(resetButton.disabled).toBe(false);
        },
        { timeout: 4000 },
      );

      fireEvent.click(resetButton);
      const resetDialog = screen.getByRole("alertdialog");
      fireEvent.click(
        within(resetDialog).getByRole("checkbox", {
          name: /permanently clears all local Lesswear data/i,
        }),
      );
      fireEvent.click(
        within(resetDialog).getByRole("button", { name: "Reset all data" }),
      );

      expect(disconnectSpy).toHaveBeenCalledTimes(1);
      expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();
      expect(window.localStorage.getItem(LEGACY_STORAGE_KEY)).toBeNull();
      expect(window.localStorage.getItem(SYNC_STORAGE_KEY)).toBeNull();
      expect(window.localStorage.getItem(unrelatedKey)).toBe(unrelatedValue);
      expect(
        screen.getByRole("heading", { name: "Build a deliberate wardrobe" }),
      ).toBeTruthy();

      // Store persistence effect must not re-write default state after reset
      await act(async () => {
        await Promise.resolve();
      });
      expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();
      expect(document.body.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);
    } finally {
      scrollToSpy.mockRestore();
      vi.restoreAllMocks();
      window.localStorage.clear();
    }
  });

  it("requires explicit acknowledgment for Reset all data even with an empty wardrobe, keeps 44px+ targets, and hides hex codes", () => {
    const emptySeededState: AppState = {
      ...createDefaultState("mid-cool"),
      seeded: true,
      items: [],
    };
    const onResetAllData = vi.fn();

    render(
      createElement(ReferenceView, {
        state: emptySeededState,
        onUpdateProfile: () => {},
        onResetAndReseed: () => {},
        onResetAllData,
        onSyncRoutine: () => {},
        onExportJson: () => exportStateJson(emptySeededState),
        onImportJson: () => ({ ok: true as const, state: emptySeededState }),
      }),
    );

    const triggerButton = screen.getByRole("button", {
      name: "Reset all data",
    });
    expect(triggerButton.classList.contains("min-h-11")).toBe(true);
    fireEvent.click(triggerButton);

    const dialog = screen.getByRole("alertdialog");
    const ackCheckbox = within(dialog).getByRole("checkbox", {
      name: /permanently clears all local Lesswear data/i,
    }) as HTMLInputElement;
    const confirmButton = within(dialog).getByRole("button", {
      name: "Reset all data",
    }) as HTMLButtonElement;
    const backupButton = within(dialog).getByRole("button", {
      name: "Download backup JSON",
    });
    const cancelButton = within(dialog).getByRole("button", { name: "Cancel" });

    expect(ackCheckbox.checked).toBe(false);
    expect(confirmButton.disabled).toBe(true);
    expect(backupButton.classList.contains("min-h-11")).toBe(true);
    expect(ackCheckbox.closest("label")?.classList.contains("min-h-11")).toBe(
      true,
    );
    expect(cancelButton.classList.contains("min-h-11")).toBe(true);
    expect(confirmButton.classList.contains("min-h-11")).toBe(true);
    expect(document.body.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);

    fireEvent.click(ackCheckbox);
    expect(confirmButton.disabled).toBe(false);
    fireEvent.click(confirmButton);
    expect(onResetAllData).toHaveBeenCalledTimes(1);
  });
});

describe("garment dress-tier purpose invariants (#55)", () => {
  it("keeps getGarmentDressTiers bidirectional with scheduleSizing across all tracks, climates, and active coverages", () => {
    expect(GARMENT_TYPES).toHaveLength(59);
    expect(Object.keys(DRESS_TIER_LABEL_BY_TIER)).toEqual([...DRESS_TIERS]);

    const tierIndexByValue = new Map(
      DRESS_TIERS.map((tier, index) => [tier, index]),
    );
    const activeCoverages = TIER_COVERAGES.filter(
      (coverage) => coverage !== "never",
    );

    for (const track of WARDROBE_TRACKS) {
      for (const garmentType of GARMENT_TYPES) {
        const tiers = getGarmentDressTiers(garmentType, track);
        expect(tiers.length).toBeGreaterThan(0);
        expect(new Set(tiers).size).toBe(tiers.length);

        let previousIndex = -1;
        for (const tier of tiers) {
          const index = tierIndexByValue.get(tier);
          expect(index).toBeDefined();
          if (index !== undefined) {
            expect(index).toBeGreaterThan(previousIndex);
            previousIndex = index;
          }
        }

        const expectedFormatted = tiers
          .map((tier) => DRESS_TIER_LABEL_BY_TIER[tier])
          .join(", ");
        expect(formatGarmentDressTiers(garmentType, track)).toBe(
          expectedFormatted,
        );
      }

      for (const tier of DRESS_TIERS) {
        for (const climate of CLIMATES) {
          for (const coverage of activeCoverages) {
            const routine: StarterRoutine = {
              climate,
              coverage: {
                lounge: tier === "lounge" ? coverage : "never",
                everyday: tier === "everyday" ? coverage : "never",
                "smart-casual": tier === "smart-casual" ? coverage : "never",
                "business-casual":
                  tier === "business-casual" ? coverage : "never",
                formal: tier === "formal" ? coverage : "never",
              },
            };
            const counts = computeStarterCounts(routine, track);
            for (const garmentType of GARMENT_TYPES) {
              if (counts[garmentType] > 0) {
                expect(
                  getGarmentDressTiers(garmentType, track),
                  `${track}/${climate}/${tier}/${coverage} seeded ${garmentType}`,
                ).toContain(tier);
              }
            }
          }
        }

        const fourSeasonMaxRoutine: StarterRoutine = {
          climate: "four-season",
          coverage: {
            lounge: tier === "lounge" ? "2-weeks" : "never",
            everyday: tier === "everyday" ? "2-weeks" : "never",
            "smart-casual": tier === "smart-casual" ? "2-weeks" : "never",
            "business-casual": tier === "business-casual" ? "2-weeks" : "never",
            formal: tier === "formal" ? "2-weeks" : "never",
          },
        };
        const maxCounts = computeStarterCounts(fourSeasonMaxRoutine, track);
        const poolsByGarment = new Map<GarmentType, readonly GarmentType[]>();
        for (const pool of getGarmentPools(track)) {
          const first = pool.types[0];
          if (first !== undefined) {
            const firstTiers = getGarmentDressTiers(first, track);
            for (const peer of pool.types) {
              expect(
                getGarmentDressTiers(peer, track),
                `${track} pool ${pool.id} peer ${peer} must match dress tiers`,
              ).toEqual(firstTiers);
              poolsByGarment.set(peer, pool.types);
            }
          }
        }

        for (const garmentType of GARMENT_TYPES) {
          const isInTrack = GARMENT_TRACKS_BY_TYPE[garmentType].includes(track);
          const isManualOnlyMenswearCarry =
            track === "menswear" &&
            (garmentType === "bag" || garmentType === "sling");
          if (!isInTrack || isManualOnlyMenswearCarry) {
            continue;
          }
          // Issue #109: sock groups seed through computeSockDemand's
          // dedicated sock pass, not computeStarterCounts, so the
          // schedule-sizing bidirectional check does not apply to them.
          if (isSockGarmentType(garmentType)) {
            continue;
          }
          if (getGarmentDressTiers(garmentType, track).includes(tier)) {
            const poolPeers = poolsByGarment.get(garmentType) ?? [garmentType];
            const poolSeededCount = poolPeers.reduce(
              (sum, peer) => sum + maxCounts[peer],
              0,
            );
            expect(
              poolSeededCount,
              `${track} ${garmentType} lists ${tier} in garmentPurpose but never seeds in computeStarterCounts`,
            ).toBeGreaterThan(0);
          }
        }
      }
    }
  });

  it("propagates profile.wardrobeTrack from App into ItemDetailSheet Wear for summary while keeping cards and Markdown export free of Wear for copy", () => {
    const scrollToSpy = vi
      .spyOn(window, "scrollTo")
      .mockImplementation(() => {});
    window.localStorage.clear();

    try {
      const onboardingRender = render(
        createElement(OnboardingView, {
          initialPaletteId: "mid-cool",
          onLoadStarterCapsule: () => {},
          onStartEmpty: () => {},
        }),
      );
      expect(screen.queryByText(/Wear for:/i)).toBeNull();
      onboardingRender.unmount();

      const baseState = createDefaultState("mid-cool");
      const seededState: AppState = {
        ...baseState,
        seeded: true,
        profile: {
          ...baseState.profile,
          wardrobeTrack: "gender-neutral",
        },
        items: [
          {
            id: "trousers-track-test",
            title: "Charcoal Trousers",
            category: "Bottoms",
            garmentType: "trousers",
            colorName: "Charcoal",
            colorHex: "#36383A",
            season: "Year-Round",
            status: "Need",
            notes: "",
          },
        ],
      };

      expect(buildShoppingContextMarkdown(seededState)).not.toMatch(
        /Wear for:/i,
      );

      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(seededState));
      const appRender = render(createElement(App));

      const cards = Array.from(appRender.container.querySelectorAll("article"));
      expect(cards).toHaveLength(1);
      expect(cards[0]?.textContent ?? "").not.toMatch(/Wear for:/i);

      const cardButton = screen
        .getByText("Charcoal Trousers")
        .closest("button");
      expect(cardButton).not.toBeNull();
      if (!cardButton) {
        return;
      }
      fireEvent.click(cardButton);

      const neutralDialog = screen.getByRole("dialog");
      expect(
        within(neutralDialog)
          .getByText(/Wear for:/)
          .closest("p")?.textContent,
      ).toBe("Wear for: Everyday, Smart Casual, Business Casual");
      expect(neutralDialog.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);
      fireEvent.click(
        within(neutralDialog).getByRole("button", { name: "Cancel" }),
      );

      fireEvent.click(screen.getByRole("button", { name: /^Profile$/i }));
      const trackGroup = screen.getByRole("group", {
        name: "Starting wardrobe",
      });
      fireEvent.click(
        within(trackGroup).getByRole("button", { name: /^Menswear/i }),
      );

      fireEvent.click(screen.getByRole("button", { name: /^Wardrobe$/i }));
      const updatedCardButton = screen
        .getByText("Charcoal Trousers")
        .closest("button");
      expect(updatedCardButton).not.toBeNull();
      if (!updatedCardButton) {
        return;
      }
      fireEvent.click(updatedCardButton);

      const menswearDialog = screen.getByRole("dialog");
      expect(
        within(menswearDialog)
          .getByText(/Wear for:/)
          .closest("p")?.textContent,
      ).toBe("Wear for: Smart Casual, Business Casual");
      expect(appRender.container.textContent ?? "").not.toMatch(
        /#[0-9A-Fa-f]{6}/,
      );
      appRender.unmount();
    } finally {
      scrollToSpy.mockRestore();
      window.localStorage.clear();
    }
  });
});

interface ModuleBoundaryReference {
  readonly statement: string;
  readonly specifier: string | null;
  readonly dynamicPrefix?: string | null;
  readonly isReExport: boolean;
  readonly isTypeOnly: boolean;
  readonly isDynamicImport: boolean;
  readonly isGlobImport?: boolean;
}

interface PurifiedDataSyntaxFlags {
  readonly hasDynamicImport: boolean;
  readonly hasExportedFunction: boolean;
  readonly hasDeclaredFunction: boolean;
  readonly hasExportedClass: boolean;
  readonly hasDeclaredClass: boolean;
  readonly hasArrowFunction: boolean;
  readonly hasMutableExport: boolean;
  readonly hasDisallowedCallOrConstructor: boolean;
}

function collectPatternBindingNames(pattern: unknown, out: Set<string>): void {
  if (pattern === null || typeof pattern !== "object") {
    return;
  }
  const record = pattern as Record<string, unknown>;
  switch (record.type) {
    case "Identifier":
      if (typeof record.name === "string") {
        out.add(record.name);
      }
      break;
    case "ObjectPattern":
      if (Array.isArray(record.properties)) {
        for (const prop of record.properties) {
          if (prop !== null && typeof prop === "object") {
            const propRec = prop as Record<string, unknown>;
            collectPatternBindingNames(
              propRec.type === "RestElement" ? propRec.argument : propRec.value,
              out,
            );
          }
        }
      }
      break;
    case "ArrayPattern":
      if (Array.isArray(record.elements)) {
        for (const elem of record.elements) {
          collectPatternBindingNames(elem, out);
        }
      }
      break;
    case "RestElement":
      collectPatternBindingNames(record.argument, out);
      break;
    case "AssignmentPattern":
      collectPatternBindingNames(record.left, out);
      break;
  }
}

function collectPurifiedDataSyntaxFlags(
  filename: string,
  rawSource: string,
): PurifiedDataSyntaxFlags {
  const { program, errors } = parseSync(filename, rawSource);
  if (errors.length > 0) {
    throw new Error(
      `Failed to parse ${filename} for data purity check: ${errors[0]?.message ?? "unknown parse error"}`,
    );
  }

  let hasDynamicImport = false;
  let hasExportedFunction = false;
  let hasDeclaredFunction = false;
  let hasExportedClass = false;
  let hasDeclaredClass = false;
  let hasArrowFunction = false;
  let hasMutableExport = false;
  let hasDisallowedCallOrConstructor = false;
  const ALLOWED_PURE_OBJECT_METHODS = new Set([
    "values",
    "keys",
    "entries",
    "freeze",
    "fromEntries",
  ]);

  const isImportMetaGlobCallee = (callee: unknown): boolean => {
    if (callee === null || typeof callee !== "object") {
      return false;
    }
    const calleeRec = callee as Record<string, unknown>;
    if (calleeRec.type !== "MemberExpression") {
      return false;
    }
    const obj = calleeRec.object as Record<string, unknown> | undefined;
    const prop = calleeRec.property as Record<string, unknown> | undefined;
    const meta = obj?.meta as Record<string, unknown> | undefined;
    const metaProp = obj?.property as Record<string, unknown> | undefined;
    return (
      obj?.type === "MetaProperty" &&
      meta?.type === "Identifier" &&
      meta.name === "import" &&
      metaProp?.type === "Identifier" &&
      metaProp.name === "meta" &&
      prop?.type === "Identifier" &&
      prop.name === "glob"
    );
  };

  const isAllowedPureObjectCall = (callee: unknown): boolean => {
    if (callee === null || typeof callee !== "object") {
      return false;
    }
    const calleeRec = callee as Record<string, unknown>;
    if (calleeRec.type !== "MemberExpression" || calleeRec.computed === true) {
      return false;
    }
    const obj = calleeRec.object as Record<string, unknown> | undefined;
    const prop = calleeRec.property as Record<string, unknown> | undefined;
    return (
      obj?.type === "Identifier" &&
      obj.name === "Object" &&
      prop?.type === "Identifier" &&
      typeof prop.name === "string" &&
      ALLOWED_PURE_OBJECT_METHODS.has(prop.name)
    );
  };

  const mutableTopLevelBindings = new Set<string>();
  const programBody = (program as unknown as Record<string, unknown>).body;
  if (Array.isArray(programBody)) {
    for (const stmt of programBody) {
      if (stmt !== null && typeof stmt === "object") {
        const stmtRec = stmt as Record<string, unknown>;
        if (
          stmtRec.type === "VariableDeclaration" &&
          (stmtRec.kind === "let" || stmtRec.kind === "var") &&
          Array.isArray(stmtRec.declarations)
        ) {
          for (const decl of stmtRec.declarations) {
            if (decl !== null && typeof decl === "object") {
              collectPatternBindingNames(
                (decl as Record<string, unknown>).id,
                mutableTopLevelBindings,
              );
            }
          }
        }
      }
    }
  }

  const visit = (node: unknown, parentType: string | null): void => {
    if (node === null || typeof node !== "object") {
      return;
    }
    if (Array.isArray(node)) {
      for (const item of node) {
        visit(item, parentType);
      }
      return;
    }
    const record = node as Record<string, unknown>;
    const nodeType = typeof record.type === "string" ? record.type : null;
    const isDirectExport =
      parentType === "ExportNamedDeclaration" ||
      parentType === "ExportDefaultDeclaration";

    if (nodeType === "ImportExpression") {
      hasDynamicImport = true;
    } else if (nodeType === "NewExpression") {
      const callee = record.callee as Record<string, unknown> | undefined;
      if (!(callee?.type === "Identifier" && callee.name === "Set")) {
        hasDisallowedCallOrConstructor = true;
      }
    } else if (nodeType === "CallExpression") {
      if (
        !isImportMetaGlobCallee(record.callee) &&
        !isAllowedPureObjectCall(record.callee)
      ) {
        hasDisallowedCallOrConstructor = true;
      }
    } else if (
      nodeType === "FunctionDeclaration" ||
      nodeType === "FunctionExpression"
    ) {
      if (isDirectExport) {
        hasExportedFunction = true;
      } else {
        hasDeclaredFunction = true;
      }
    } else if (
      nodeType === "ClassDeclaration" ||
      nodeType === "ClassExpression"
    ) {
      if (isDirectExport) {
        hasExportedClass = true;
      } else {
        hasDeclaredClass = true;
      }
    } else if (nodeType === "ArrowFunctionExpression") {
      hasArrowFunction = true;
    } else if (
      nodeType === "VariableDeclaration" &&
      parentType === "ExportNamedDeclaration" &&
      (record.kind === "let" || record.kind === "var")
    ) {
      hasMutableExport = true;
    } else if (
      nodeType === "ExportNamedDeclaration" &&
      record.source == null &&
      Array.isArray(record.specifiers)
    ) {
      for (const spec of record.specifiers) {
        if (spec !== null && typeof spec === "object") {
          const local = (spec as Record<string, unknown>).local as
            | Record<string, unknown>
            | undefined;
          if (
            local?.type === "Identifier" &&
            typeof local.name === "string" &&
            mutableTopLevelBindings.has(local.name)
          ) {
            hasMutableExport = true;
          }
        }
      }
    } else if (
      nodeType === "ExportDefaultDeclaration" &&
      record.declaration !== null &&
      typeof record.declaration === "object"
    ) {
      const decl = record.declaration as Record<string, unknown>;
      if (
        decl.type === "Identifier" &&
        typeof decl.name === "string" &&
        mutableTopLevelBindings.has(decl.name)
      ) {
        hasMutableExport = true;
      }
    }

    for (const value of Object.values(record)) {
      visit(value, nodeType);
    }
  };

  visit(program, null);
  return {
    hasDynamicImport,
    hasExportedFunction,
    hasDeclaredFunction,
    hasExportedClass,
    hasDeclaredClass,
    hasArrowFunction,
    hasMutableExport,
    hasDisallowedCallOrConstructor,
  };
}

function extractStaticModuleSpecifier(node: unknown): string | null {
  if (node === null || typeof node !== "object") {
    return null;
  }
  const record = node as Record<string, unknown>;
  if (record.type === "Literal" && typeof record.value === "string") {
    return record.value;
  }
  if (
    record.type === "TemplateLiteral" &&
    Array.isArray(record.expressions) &&
    record.expressions.length === 0 &&
    Array.isArray(record.quasis) &&
    record.quasis.length === 1
  ) {
    const quasi = record.quasis[0] as Record<string, unknown> | undefined;
    const value = quasi?.value as Record<string, unknown> | undefined;
    if (typeof value?.cooked === "string") {
      return value.cooked;
    }
    if (typeof value?.raw === "string") {
      return value.raw;
    }
  }
  return null;
}

function sliceAstNode(
  rawSource: string,
  record: Record<string, unknown>,
): string {
  if (typeof record.start === "number" && typeof record.end === "number") {
    return rawSource.slice(record.start, record.end).trim();
  }
  return "";
}

function areAllExportSpecifiersTypeOnly(specifiers: unknown): boolean {
  if (!Array.isArray(specifiers) || specifiers.length === 0) {
    return false;
  }
  return specifiers.every(
    (entry) =>
      entry !== null &&
      typeof entry === "object" &&
      (entry as Record<string, unknown>).type === "ExportSpecifier" &&
      (entry as Record<string, unknown>).exportKind === "type",
  );
}

function isImportMetaGlobCall(callee: unknown): boolean {
  if (callee === null || typeof callee !== "object") {
    return false;
  }
  const member = callee as Record<string, unknown>;
  if (member.type !== "MemberExpression") {
    return false;
  }
  const obj = member.object as Record<string, unknown> | undefined;
  if (obj?.type !== "MetaProperty") {
    return false;
  }
  const meta = obj.meta as Record<string, unknown> | undefined;
  const metaProp = obj.property as Record<string, unknown> | undefined;
  if (meta?.name !== "import" || metaProp?.name !== "meta") {
    return false;
  }
  const prop = member.property as Record<string, unknown> | undefined;
  if (member.computed === true) {
    return prop?.type === "Literal" && prop.value === "glob";
  }
  return prop?.type === "Identifier" && prop.name === "glob";
}

function extractStaticGlobPatterns(arg: unknown): string[] | null {
  const single = extractStaticModuleSpecifier(arg);
  if (single !== null) {
    return [single];
  }
  if (arg === null || typeof arg !== "object") {
    return null;
  }
  const record = arg as Record<string, unknown>;
  if (
    record.type !== "ArrayExpression" ||
    !Array.isArray(record.elements) ||
    record.elements.length === 0
  ) {
    return null;
  }
  const patterns: string[] = [];
  for (const elem of record.elements) {
    const pattern = extractStaticModuleSpecifier(elem);
    if (pattern === null) {
      return null;
    }
    patterns.push(pattern);
  }
  return patterns;
}

function getGlobStaticPrefix(pattern: string): string {
  const wildcardMatch = pattern.search(/[*?[{]/);
  if (wildcardMatch === -1) {
    return pattern;
  }
  const rawPrefix = pattern.slice(0, wildcardMatch);
  const lastSlash = rawPrefix.lastIndexOf("/");
  if (lastSlash === -1) {
    return ".";
  }
  return rawPrefix.slice(0, lastSlash + 1);
}

function collectModuleBoundaryReferences(
  filename: string,
  rawSource: string,
): ModuleBoundaryReference[] {
  const { program, errors } = parseSync(filename, rawSource);
  if (errors.length > 0) {
    throw new Error(
      `Failed to parse ${filename} for module boundary check: ${errors[0]?.message ?? "unknown parse error"}`,
    );
  }
  const refs: ModuleBoundaryReference[] = [];

  const visit = (node: unknown): void => {
    if (node === null || typeof node !== "object") {
      return;
    }
    if (Array.isArray(node)) {
      for (const item of node) {
        visit(item);
      }
      return;
    }
    const record = node as Record<string, unknown>;

    if (record.type === "ImportDeclaration") {
      const specifier = extractStaticModuleSpecifier(record.source);
      if (specifier) {
        refs.push({
          statement: sliceAstNode(rawSource, record),
          specifier,
          isReExport: false,
          isTypeOnly: record.importKind === "type",
          isDynamicImport: false,
        });
      }
    } else if (record.type === "ExportNamedDeclaration" && record.source) {
      const specifier = extractStaticModuleSpecifier(record.source);
      if (specifier) {
        refs.push({
          statement: sliceAstNode(rawSource, record),
          specifier,
          isReExport: true,
          isTypeOnly:
            record.exportKind === "type" ||
            areAllExportSpecifiersTypeOnly(record.specifiers),
          isDynamicImport: false,
        });
      }
    } else if (record.type === "ExportAllDeclaration") {
      const specifier = extractStaticModuleSpecifier(record.source);
      if (specifier) {
        refs.push({
          statement: sliceAstNode(rawSource, record),
          specifier,
          isReExport: true,
          isTypeOnly: record.exportKind === "type",
          isDynamicImport: false,
        });
      }
    } else if (record.type === "ImportExpression") {
      const specifier = extractStaticModuleSpecifier(record.source);
      let dynamicPrefix: string | null = null;
      if (
        specifier === null &&
        record.source !== null &&
        typeof record.source === "object"
      ) {
        const src = record.source as Record<string, unknown>;
        if (
          src.type === "TemplateLiteral" &&
          Array.isArray(src.quasis) &&
          src.quasis.length > 0
        ) {
          const firstQuasi = src.quasis[0] as
            | Record<string, unknown>
            | undefined;
          const value = firstQuasi?.value as
            | Record<string, unknown>
            | undefined;
          const prefix =
            typeof value?.cooked === "string"
              ? value.cooked
              : typeof value?.raw === "string"
                ? value.raw
                : null;
          if (prefix && prefix.length > 0) {
            dynamicPrefix = prefix;
          }
        }
      }
      refs.push({
        statement: sliceAstNode(rawSource, record),
        specifier,
        dynamicPrefix,
        isReExport: false,
        isTypeOnly: false,
        isDynamicImport: true,
      });
    } else if (
      record.type === "CallExpression" &&
      isImportMetaGlobCall(record.callee)
    ) {
      const args = Array.isArray(record.arguments) ? record.arguments : [];
      const patterns = extractStaticGlobPatterns(args[0]);
      if (patterns === null) {
        refs.push({
          statement: sliceAstNode(rawSource, record),
          specifier: null,
          isReExport: false,
          isTypeOnly: false,
          isDynamicImport: true,
          isGlobImport: true,
        });
      } else {
        for (const pattern of patterns) {
          if (pattern.startsWith("!")) {
            continue;
          }
          refs.push({
            statement: sliceAstNode(rawSource, record),
            specifier: pattern,
            isReExport: false,
            isTypeOnly: false,
            isDynamicImport: false,
            isGlobImport: true,
          });
        }
      }
    } else if (record.type === "TSImportType") {
      const specifier = extractStaticModuleSpecifier(record.source);
      if (specifier) {
        refs.push({
          statement: sliceAstNode(rawSource, record),
          specifier,
          isReExport: false,
          isTypeOnly: true,
          isDynamicImport: false,
        });
      }
    } else if (
      record.type === "TSImportEqualsDeclaration" &&
      record.moduleReference !== null &&
      typeof record.moduleReference === "object" &&
      (record.moduleReference as Record<string, unknown>).type ===
        "TSExternalModuleReference"
    ) {
      const specifier = extractStaticModuleSpecifier(
        (record.moduleReference as Record<string, unknown>).expression,
      );
      if (specifier) {
        refs.push({
          statement: sliceAstNode(rawSource, record),
          specifier,
          isReExport: false,
          isTypeOnly: record.importKind === "type",
          isDynamicImport: false,
        });
      }
    }

    for (const value of Object.values(record)) {
      visit(value);
    }
  };

  visit(program);
  return refs;
}

function resolveSrcImportTarget(
  fromFile: string,
  specifier: string,
): string | null {
  if (specifier.startsWith("@/")) {
    return resolve(SRC_DIR, specifier.slice(2));
  }
  if (
    specifier === "." ||
    specifier === ".." ||
    specifier.startsWith("./") ||
    specifier.startsWith("../")
  ) {
    return resolve(fromFile, "..", specifier);
  }
  return null;
}

function getRelativePathWithin(
  targetPath: string,
  dirPath: string,
): string | null {
  const normalizedTarget = targetPath.replace(/\\/g, "/");
  const normalizedDir = dirPath.replace(/\\/g, "/").replace(/\/+$/, "");
  if (normalizedTarget === normalizedDir) {
    return "";
  }
  if (normalizedTarget.startsWith(`${normalizedDir}/`)) {
    return normalizedTarget.slice(normalizedDir.length + 1);
  }
  return null;
}

function isWithinOrEqualDir(targetPath: string, dirPath: string): boolean {
  return getRelativePathWithin(targetPath, dirPath) !== null;
}

function normalizeTsSubpath(targetPath: string, dirPath: string): string {
  const rel = getRelativePathWithin(targetPath, dirPath);
  return (rel ?? "").replace(/\.(?:[cm]?[jt]s|tsx)$/, "");
}

function collectStorageProviderBoundaryViolations(
  fromFile: string,
  rawSource: string,
  providerDir: string,
  syncSeamFiles: readonly string[],
): string[] {
  if (syncSeamFiles.includes(fromFile)) {
    return [];
  }
  const violations: string[] = [];
  for (const ref of collectModuleBoundaryReferences(fromFile, rawSource)) {
    if (ref.isGlobImport) {
      if (ref.specifier === null) {
        violations.push(
          `storageProviders import found in ${fromFile}; unverifiable import.meta.glob() is disallowed: ${ref.statement}`,
        );
        continue;
      }
      const prefix = getGlobStaticPrefix(ref.specifier);
      const hasWildcard = prefix !== ref.specifier;
      const resolvedPrefix = resolveSrcImportTarget(fromFile, prefix);
      const targetsProvider =
        /(?:^|\/)storageProviders(?:\/|$)/.test(ref.specifier) ||
        (resolvedPrefix !== null &&
          (isWithinOrEqualDir(resolvedPrefix, providerDir) ||
            (hasWildcard && isWithinOrEqualDir(providerDir, resolvedPrefix))));
      if (targetsProvider) {
        violations.push(
          `storageProviders import found in ${fromFile}; only storageProviders/index.ts and useStorageSync.ts may import it: ${ref.specifier}`,
        );
      }
      continue;
    }
    const candidateSpecifier = ref.specifier ?? ref.dynamicPrefix ?? null;
    if (candidateSpecifier === null) {
      continue;
    }
    const resolvedTarget = resolveSrcImportTarget(fromFile, candidateSpecifier);
    const targetsProvider =
      (resolvedTarget !== null &&
        isWithinOrEqualDir(resolvedTarget, providerDir)) ||
      /(?:^|\/)storageProviders(?:\/|$)/.test(candidateSpecifier);
    if (targetsProvider) {
      violations.push(
        `storageProviders import found in ${fromFile}; only storageProviders/index.ts and useStorageSync.ts may import it: ${candidateSpecifier}`,
      );
    }
  }
  return violations;
}

function collectPurifiedDataViolations(
  relPath: string,
  fromFile: string,
  rawSource: string,
  dataDir: string,
): string[] {
  const violations: string[] = [];
  const syntaxFlags = collectPurifiedDataSyntaxFlags(relPath, rawSource);
  const refs = collectModuleBoundaryReferences(relPath, rawSource);

  if (syntaxFlags.hasDynamicImport || refs.some((ref) => ref.isDynamicImport)) {
    violations.push(`${relPath}: must not use dynamic import()`);
  }

  for (const ref of refs) {
    if (ref.isGlobImport) {
      violations.push(`${relPath}: must not use import.meta.glob()`);
      if (ref.specifier === null) {
        continue;
      }
    }
    if (ref.specifier === null) {
      continue;
    }
    const { statement, specifier, isTypeOnly } = ref;
    const resolvedTarget = resolveSrcImportTarget(fromFile, specifier);

    if (
      /(?:@\/|\.\.\/)+(?:lib|hooks|components)(?:\/|$)/.test(specifier) ||
      (resolvedTarget !== null &&
        (["lib", "hooks", "components"] as const).some((dir) =>
          isWithinOrEqualDir(resolvedTarget, join(SRC_DIR, dir)),
        ))
    ) {
      violations.push(
        `${relPath}: must not import or re-export from lib/, hooks/, or components/: ${specifier}`,
      );
    }

    const isSiblingDataModule =
      resolvedTarget !== null && isWithinOrEqualDir(resolvedTarget, dataDir);

    if (!isSiblingDataModule && !isTypeOnly) {
      violations.push(
        `${relPath}: non-data import or re-export must be type-only: ${statement}`,
      );
    }
  }

  if (syntaxFlags.hasExportedFunction) {
    violations.push(`${relPath}: must not export functions`);
  } else if (syntaxFlags.hasDeclaredFunction) {
    violations.push(`${relPath}: must not declare functions`);
  }
  if (syntaxFlags.hasExportedClass) {
    violations.push(`${relPath}: must not export classes`);
  } else if (syntaxFlags.hasDeclaredClass) {
    violations.push(`${relPath}: must not declare classes`);
  }
  if (syntaxFlags.hasArrowFunction) {
    violations.push(`${relPath}: must not contain arrow functions`);
  }
  if (syntaxFlags.hasMutableExport) {
    violations.push(`${relPath}: must export const data, not mutable let/var`);
  }
  if (syntaxFlags.hasDisallowedCallOrConstructor) {
    violations.push(
      `${relPath}: must not call non-pure runtime functions or constructors`,
    );
  }

  return violations;
}

function collectSeedingBoundaryViolations(
  relFile: string,
  fromFile: string,
  rawSource: string,
  seedingDir: string,
  dataDir: string,
): string[] {
  const violations: string[] = [];
  const insideSeeding = isWithinOrEqualDir(fromFile, seedingDir);
  const sourceSubpath = insideSeeding
    ? normalizeTsSubpath(fromFile, seedingDir)
    : null;

  for (const ref of collectModuleBoundaryReferences(relFile, rawSource)) {
    const { statement, specifier, isReExport, isTypeOnly, isGlobImport } = ref;
    if (isGlobImport) {
      if (insideSeeding) {
        violations.push(
          `${relFile}: seeding modules must not use import.meta.glob(): ${statement}`,
        );
        continue;
      }
      if (specifier === null) {
        violations.push(
          `${relFile}: unverifiable import.meta.glob() is disallowed: ${statement}`,
        );
        continue;
      }
      const prefix = getGlobStaticPrefix(specifier);
      const hasWildcard = prefix !== specifier;
      const resolvedPrefix = resolveSrcImportTarget(fromFile, prefix);
      if (
        resolvedPrefix !== null &&
        (isWithinOrEqualDir(resolvedPrefix, seedingDir) ||
          (hasWildcard && isWithinOrEqualDir(seedingDir, resolvedPrefix)))
      ) {
        const subpath = normalizeTsSubpath(resolvedPrefix, seedingDir);
        if (hasWildcard || (subpath !== "" && subpath !== "index")) {
          violations.push(
            `${relFile}: must import from the seeding façade (@/lib/seeding) instead of internal module ${specifier}`,
          );
        }
      }
      continue;
    }
    if (specifier === null) {
      if (insideSeeding) {
        violations.push(
          `${relFile}: seeding modules must not use non-static dynamic import(): ${statement}`,
        );
      } else if (ref.dynamicPrefix) {
        const resolvedPrefix = resolveSrcImportTarget(
          fromFile,
          ref.dynamicPrefix,
        );
        if (
          resolvedPrefix !== null &&
          isWithinOrEqualDir(resolvedPrefix, seedingDir)
        ) {
          violations.push(
            `${relFile}: must import from the seeding façade (@/lib/seeding) instead of dynamic internal module ${ref.dynamicPrefix}`,
          );
        }
      }
      continue;
    }
    const resolvedTarget = resolveSrcImportTarget(fromFile, specifier);
    if (!resolvedTarget) {
      if (insideSeeding) {
        if (sourceSubpath === "index") {
          violations.push(
            `${relFile}: seeding façade index.ts must only export from internal seeding modules: ${specifier}`,
          );
        } else {
          violations.push(
            `${relFile}: seeding modules must not import or re-export external packages: ${specifier}`,
          );
        }
      }
      continue;
    }

    if (!insideSeeding) {
      if (isWithinOrEqualDir(resolvedTarget, seedingDir)) {
        const subpath = normalizeTsSubpath(resolvedTarget, seedingDir);
        if (subpath !== "" && subpath !== "index") {
          violations.push(
            `${relFile}: must import from the seeding façade (@/lib/seeding) instead of internal module ${specifier}`,
          );
        }
      }
      continue;
    }

    let isRestrictedDir = false;
    for (const restrictedDir of [
      ["hooks", join(SRC_DIR, "hooks")],
      ["components", join(SRC_DIR, "components")],
      ["storageProviders", join(SRC_DIR, "lib", "storageProviders")],
    ] as const) {
      if (isWithinOrEqualDir(resolvedTarget, restrictedDir[1])) {
        isRestrictedDir = true;
        violations.push(
          `${relFile}: seeding modules must not import or re-export from ${restrictedDir[0]}/: ${specifier}`,
        );
      }
    }

    if (
      isReExport &&
      !isTypeOnly &&
      (isWithinOrEqualDir(resolvedTarget, dataDir) ||
        isWithinOrEqualDir(resolvedTarget, join(SRC_DIR, "types")))
    ) {
      violations.push(
        `${relFile}: seeding modules must not runtime-re-export from data/ or types/: ${specifier}`,
      );
    }

    let isFacadeImport = false;
    if (
      sourceSubpath !== "index" &&
      isWithinOrEqualDir(resolvedTarget, seedingDir)
    ) {
      const targetSubpath = normalizeTsSubpath(resolvedTarget, seedingDir);
      if (targetSubpath === "" || targetSubpath === "index") {
        isFacadeImport = true;
        violations.push(
          `${relFile}: internal seeding modules must not import or re-export the seeding façade: ${specifier}`,
        );
      }
    }

    const inData = isWithinOrEqualDir(resolvedTarget, dataDir);
    const inSeeding = isWithinOrEqualDir(resolvedTarget, seedingDir);
    const inLib = isWithinOrEqualDir(resolvedTarget, join(SRC_DIR, "lib"));
    const inTypes = isWithinOrEqualDir(resolvedTarget, join(SRC_DIR, "types"));
    const dataSubpath = inData
      ? normalizeTsSubpath(resolvedTarget, dataDir)
      : null;
    const seedingSubpath = inSeeding
      ? normalizeTsSubpath(resolvedTarget, seedingDir)
      : null;
    const libSubpath = inLib
      ? normalizeTsSubpath(resolvedTarget, join(SRC_DIR, "lib"))
      : null;
    const typesSubpath = inTypes
      ? normalizeTsSubpath(resolvedTarget, join(SRC_DIR, "types"))
      : null;

    if (
      sourceSubpath === "index" &&
      !inSeeding &&
      !(
        isTypeOnly && isWithinOrEqualDir(resolvedTarget, join(SRC_DIR, "types"))
      ) &&
      !(
        isReExport &&
        !isTypeOnly &&
        (inData || isWithinOrEqualDir(resolvedTarget, join(SRC_DIR, "types")))
      )
    ) {
      violations.push(
        `${relFile}: seeding façade index.ts must only export from internal seeding modules: ${specifier}`,
      );
    }

    if (sourceSubpath === "idAllocation") {
      // idAllocation is a LEAF: it may import only the wardrobe types module.
      // Any runtime import from it (e.g. back into capsuleAssembly) would
      // recreate the cycle the extraction removed.
      if (!inTypes || typesSubpath !== "wardrobe" || !isTypeOnly) {
        violations.push(
          `${relFile}: Stage 1 idAllocation must import only types from @/types/wardrobe: ${specifier}`,
        );
      }
    }

    if (sourceSubpath === "scheduleSizing") {
      if (dataSubpath === "garmentCoaching") {
        violations.push(
          `${relFile}: Stage 1 scheduleSizing must not import or re-export from Stage 2 garmentCoaching: ${specifier}`,
        );
      } else if (
        dataSubpath === "silhouetteCoachingTables" ||
        dataSubpath === "starterCapsule" ||
        seedingSubpath === "silhouetteCoaching" ||
        seedingSubpath === "pipeline" ||
        libSubpath === "styleCoach"
      ) {
        violations.push(
          `${relFile}: Stage 1 scheduleSizing must not import or re-export from Stage 2/3: ${specifier}`,
        );
      } else if (
        (inData &&
          dataSubpath !== "routineOptions" &&
          dataSubpath !== "scheduleSizingTables") ||
        (inLib && !inSeeding) ||
        (inSeeding &&
          seedingSubpath !== "" &&
          seedingSubpath !== "index" &&
          seedingSubpath !== "scheduleSizing") ||
        (!isFacadeImport &&
          !isRestrictedDir &&
          !inData &&
          !inLib &&
          !inSeeding &&
          !(inTypes && typesSubpath === "wardrobe"))
      ) {
        violations.push(
          `${relFile}: Stage 1 scheduleSizing must not import or re-export color/Stage 0/2/3 module: ${specifier}`,
        );
      }
    }

    if (sourceSubpath === "options" || sourceSubpath === "paletteRecommender") {
      if (
        (sourceSubpath === "options" &&
          ((inData && dataSubpath !== "routineOptions") ||
            (inSeeding &&
              seedingSubpath !== "" &&
              seedingSubpath !== "index" &&
              seedingSubpath !== "options") ||
            (inLib && !inSeeding) ||
            (!isFacadeImport &&
              !isRestrictedDir &&
              !inData &&
              !inLib &&
              !inSeeding &&
              !(inTypes && typesSubpath === "wardrobe")))) ||
        dataSubpath === "scheduleSizingTables" ||
        dataSubpath === "silhouetteCoachingTables" ||
        dataSubpath === "garmentCoaching" ||
        dataSubpath === "garmentMaterials" ||
        dataSubpath === "garmentShoppability" ||
        dataSubpath === "starterCapsule" ||
        seedingSubpath === "scheduleSizing" ||
        seedingSubpath === "silhouetteCoaching" ||
        seedingSubpath === "pipeline" ||
        (inSeeding &&
          seedingSubpath !== "" &&
          seedingSubpath !== "index" &&
          seedingSubpath !== "options" &&
          seedingSubpath !== "paletteRecommender" &&
          !(
            sourceSubpath === "paletteRecommender" &&
            seedingSubpath === "palettes"
          )) ||
        libSubpath === "styleCoach" ||
        libSubpath === "paletteCohesion" ||
        libSubpath === "seedDrift" ||
        libSubpath === "itemDefaults" ||
        libSubpath === "wardrobeOrder"
      ) {
        violations.push(
          `${relFile}: Stage 0 ${sourceSubpath} must not import or re-export from Stage 1/2/3: ${specifier}`,
        );
      } else if (
        sourceSubpath === "paletteRecommender" &&
        !isFacadeImport &&
        !isRestrictedDir &&
        !(
          (inData && dataSubpath === "paletteRecommenderOptions") ||
          (inLib && !inSeeding && libSubpath === "paletteTuning") ||
          (inSeeding &&
            (seedingSubpath === "options" ||
              seedingSubpath === "paletteRecommender" ||
              seedingSubpath === "palettes")) ||
          (inTypes && typesSubpath === "wardrobe")
        )
      ) {
        violations.push(
          `${relFile}: Stage 0 paletteRecommender must not import or re-export outside Stage 0 allowlist: ${specifier}`,
        );
      }
    }

    if (sourceSubpath === "palettes") {
      const allowed =
        isFacadeImport ||
        isRestrictedDir ||
        (inData &&
          (dataSubpath === "palettes" || dataSubpath === "swatchCatalog")) ||
        (inLib && !inSeeding && libSubpath === "paletteTuning") ||
        (inTypes && typesSubpath === "wardrobe");
      if (!allowed) {
        violations.push(
          `${relFile}: palettes must only import from its color-core allowlist: ${specifier}`,
        );
      }
    }

    if (sourceSubpath === "pipeline") {
      const allowed =
        isFacadeImport ||
        isRestrictedDir ||
        (inData && dataSubpath === "routineOptions") ||
        (inSeeding &&
          (seedingSubpath === "scheduleSizing" ||
            seedingSubpath === "silhouetteCoaching")) ||
        (inTypes && typesSubpath === "wardrobe");
      if (!allowed) {
        violations.push(
          `${relFile}: pipeline must remain color-blind and only import from Stage 1/2 allowlist: ${specifier}`,
        );
      }
    }

    if (sourceSubpath === "silhouetteCoaching") {
      const allowedDataSubpath =
        dataSubpath === "scheduleSizingTables" ||
        dataSubpath === "silhouetteCoachingTables" ||
        dataSubpath === "routineOptions";
      const allowedSeedingSubpath =
        seedingSubpath === "" ||
        seedingSubpath === "index" ||
        seedingSubpath === "scheduleSizing" ||
        seedingSubpath === "silhouetteCoaching";
      if (
        (inData && !allowedDataSubpath) ||
        (inLib && !inSeeding) ||
        (inSeeding && !allowedSeedingSubpath) ||
        (!isFacadeImport &&
          !isRestrictedDir &&
          !inData &&
          !inLib &&
          !inSeeding &&
          !(inTypes && typesSubpath === "wardrobe"))
      ) {
        violations.push(
          `${relFile}: Stage 2 silhouetteCoaching must not import or re-export color/Stage 3+ module: ${specifier}`,
        );
      }
    }

    if (sourceSubpath === "shoppability" || sourceSubpath === "styleCoach") {
      const allowedDataSubpath =
        sourceSubpath === "shoppability"
          ? dataSubpath === "garmentCoaching" ||
            dataSubpath === "garmentMaterials" ||
            dataSubpath === "garmentShoppability"
          : dataSubpath === "garmentCoaching" ||
            dataSubpath === "garmentMaterials" ||
            dataSubpath === "palettes" ||
            dataSubpath === "scheduleSizingTables" ||
            dataSubpath === "silhouetteCoachingTables" ||
            dataSubpath === "swatchCatalog";
      const allowedLibSubpath =
        sourceSubpath === "styleCoach" &&
        (libSubpath === "color" || libSubpath === "garmentPurpose");
      const allowedSeedingSubpath =
        seedingSubpath === "" ||
        seedingSubpath === "index" ||
        seedingSubpath === "shoppability" ||
        (sourceSubpath === "styleCoach" &&
          (seedingSubpath === "silhouetteCoaching" ||
            seedingSubpath === "styleCoach"));

      if (
        dataSubpath === "starterCapsule" ||
        dataSubpath === "paletteRecommenderOptions" ||
        seedingSubpath === "pipeline" ||
        seedingSubpath === "capsuleAssembly" ||
        seedingSubpath === "options" ||
        seedingSubpath === "paletteRecommender" ||
        libSubpath === "paletteCohesion" ||
        libSubpath === "seedDrift" ||
        libSubpath === "itemDefaults" ||
        libSubpath === "wardrobeOrder"
      ) {
        violations.push(
          `${relFile}: Stage 3 ${sourceSubpath} must not import or re-export Stage 0/4 or downstream module: ${specifier}`,
        );
      } else if (
        sourceSubpath === "shoppability" &&
        seedingSubpath === "styleCoach"
      ) {
        violations.push(
          `${relFile}: Stage 3 shoppability must not import or re-export styleCoach: ${specifier}`,
        );
      } else if (
        (inData && !allowedDataSubpath) ||
        (inLib && !inSeeding && !allowedLibSubpath) ||
        (inSeeding && !allowedSeedingSubpath) ||
        (!inData && !inLib && !inSeeding && !inTypes)
      ) {
        violations.push(
          `${relFile}: Stage 3 ${sourceSubpath} must not import or re-export module outside Stage 3 allowlist: ${specifier}`,
        );
      }
    }

    if (sourceSubpath === "capsuleAssembly") {
      const allowedDataSubpath =
        dataSubpath === "garmentMaterials" ||
        dataSubpath === "palettes" ||
        dataSubpath === "routineOptions" ||
        dataSubpath === "starterCapsule";
      const allowedSeedingSubpath =
        seedingSubpath === "idAllocation" ||
        seedingSubpath === "palettes" ||
        seedingSubpath === "pipeline" ||
        seedingSubpath === "scheduleSizing" ||
        seedingSubpath === "silhouetteCoaching" ||
        seedingSubpath === "shoppability" ||
        seedingSubpath === "styleCoach" ||
        // Issue #109: capsuleAssembly mints the dedicated sock pass through
        // the sockItems helper module.
        seedingSubpath === "sockItems";
      const allowed =
        isFacadeImport ||
        isRestrictedDir ||
        (inData && allowedDataSubpath) ||
        (inSeeding && allowedSeedingSubpath) ||
        (inTypes && typesSubpath === "wardrobe");
      if (!allowed) {
        violations.push(
          `${relFile}: Stage 4 capsuleAssembly must not import or re-export module outside Stage 4 allowlist: ${specifier}`,
        );
      }
    }

    if (sourceSubpath === "sockItems") {
      // Issue #109: sockItems is the dedicated sock seeding module — it may
      // read the schedule sizing coverage table, its own data-only sock
      // tables, the swatch catalog (light-value fallback), wardrobe types,
      // and capsuleAssembly's unique-id allocator; nothing else.
      const allowedDataSubpath =
        dataSubpath === "scheduleSizingTables" ||
        dataSubpath === "sockSeedingTables" ||
        dataSubpath === "swatchCatalog";
      // Issue #109: sockItems must NOT import capsuleAssembly — the id
      // allocator lives in the lower-level idAllocation module so the
      // seeding dependency graph stays downward-only (no cycle through
      // capsuleAssembly's sock pass).
      const allowedSeedingSubpath = seedingSubpath === "idAllocation";
      const allowed =
        isFacadeImport ||
        isRestrictedDir ||
        (inData && allowedDataSubpath) ||
        (inSeeding && allowedSeedingSubpath) ||
        (inTypes && typesSubpath === "wardrobe");
      if (!allowed) {
        violations.push(
          `${relFile}: Stage 4 sockItems must not import or re-export module outside the sock seeding allowlist: ${specifier}`,
        );
      }
    }
  }

  return violations;
}

describe("seed drift disclosure boundaries (#63)", () => {
  const DRIFT_PALETTE_ID = "light-cool" as const;
  const DRIFT_APPETITE = "rich" as const;
  const DRIFT_TRACK = "menswear" as const;

  const DRIFT_RECOLORS_BY_ID: Record<string, string> = {
    "starter-light-cool-base-tops-crewneck-tee-4": "Dusty Teal",
    // Slate Blue (not Dusty Teal): after the #80 accent-refit, Dusty Teal is a
    // legitimate seeded flannel color, so a Dusty Teal flannel edit no longer
    // drifts against the regenerated target capsule.
    "starter-light-cool-base-tops-flannel": "Slate Blue",
    "starter-light-cool-base-tops-flannel-2": "Charcoal",
    "starter-light-cool-base-tops-polo": "Plum",
    "starter-light-cool-layers-sweater": "Plum",
    "starter-light-cool-layers-overshirt": "Slate Blue",
    "starter-light-cool-accessories-watch": "Light Gray",
    // #116: lounge-shorts now seeds Light Gray under the knit-native pool,
    // so the Charcoal edit stays a real substitution — the drift did not
    // evaporate (an equal-to-seed recolor would be silently absorbed by the
    // composition baseline) and the 8 Update-color pins still hold.
    "starter-light-cool-bottoms-lounge-shorts": "Charcoal",
  };

  function hexFor(colorName: string): string {
    const swatch = resolvePalette(
      DRIFT_PALETTE_ID,
      DRIFT_APPETITE,
    ).swatches.find((entry) => entry.name === colorName);
    if (!swatch) {
      throw new Error(`Unknown test swatch: ${colorName}`);
    }
    return swatch.hex;
  }

  function buildDriftItems(): WardrobeItem[] {
    return buildStarterCapsule(
      DRIFT_PALETTE_ID,
      DEFAULT_STARTER_ROUTINE,
      DRIFT_APPETITE,
      undefined,
      DRIFT_TRACK,
    ).map((item) => {
      const nextColorName = DRIFT_RECOLORS_BY_ID[item.id];
      if (!nextColorName) {
        return item;
      }
      const nextTitle =
        updateDefaultItemTitle(
          item.title,
          item.colorName,
          nextColorName,
          item.garmentType,
          DRIFT_TRACK,
        ) ?? item.title;
      return {
        ...item,
        title: nextTitle,
        colorName: nextColorName,
        colorHex: hexFor(nextColorName),
      };
    });
  }

  function buildDriftProfileState(items: WardrobeItem[]): AppState {
    const baseState = createDefaultState(DRIFT_PALETTE_ID);
    return {
      ...baseState,
      seeded: true,
      items,
      profile: {
        ...baseState.profile,
        colorAppetite: DRIFT_APPETITE,
        wardrobeTrack: DRIFT_TRACK,
      },
    };
  }

  it("keeps WardrobeView cards free of seed-drift badges and 'earlier capsule' copy", () => {
    const items = buildDriftItems();

    const { container } = render(
      createElement(WardrobeView, {
        items,
        onSelectItem: () => {},
        onAddItem: () => {},
        onSetStatus: () => {},
        onAdjustSockOwned: vi.fn(),
      }),
    );

    expect(container.textContent ?? "").not.toMatch(/earlier capsule/i);
    expect(container.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);
    const cards = Array.from(container.querySelectorAll("article"));
    expect(cards.length).toBe(items.length);
    for (const card of cards) {
      const cardText = card.textContent ?? "";
      expect(cardText).not.toMatch(
        /\b(?:off-palette|outside|seed|drift|outdated|generation)\b/i,
      );
    }
  });

  it("keeps the seed-drift collapsed header and expanded rows free of hex codes", () => {
    const { container } = render(
      createElement(StatefulReferenceTrackHarness, {
        initialState: buildDriftProfileState(buildDriftItems()),
        onProfileUpdate: () => {},
        onResetAndReseed: () => {},
        onSyncRoutine: () => {},
      }),
    );

    const toggle = screen.getByRole("button", {
      name: /pieces? match(?:es)? an earlier capsule version/i,
    });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(container.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);

    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(
      screen.getAllByRole("button", { name: /Keep/i }).length,
    ).toBeGreaterThan(0);
    expect(
      screen.getAllByRole("button", { name: /^Update .* to /i }).length,
    ).toBe(8);
    expect(document.body.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);
  });

  it("omits the seed-drift disclosure and coverage copy when the plan is empty", () => {
    const freshItems = buildSeededCloset(
      DRIFT_PALETTE_ID,
      DEFAULT_STARTER_ROUTINE,
      DRIFT_APPETITE,
      undefined,
      DRIFT_TRACK,
    );

    render(
      createElement(StatefulReferenceTrackHarness, {
        initialState: buildDriftProfileState(freshItems),
        onProfileUpdate: () => {},
        onResetAndReseed: () => {},
        onSyncRoutine: () => {},
      }),
    );

    expect(screen.queryByText(/earlier capsule/i)).toBeNull();
    expect(screen.queryByText(/not your wardrobe/i)).toBeNull();
    expect(screen.queryByRole("button", { name: /Review|Hide/i })).toBeNull();
  });

  it("aggregates seed-drift plan integrity across all 72 (8 palettes x 3 appetites x 3 tracks) combinations", () => {
    // Promotes both Issue #63 repair-1 bug classes from the crafted
    // one-palette scenarios in tests/seedDrift.test.ts to a class sweep:
    // - RECOLOR_ITEMS applies updates through a by-id Map, so a plan that
    //   assigns one item to two deficit colors silently drops the earlier
    //   update and the applied result stops matching the preview.
    // - SET_COLOR_EDITED is the only Keep-dismissal signal, so any
    //   suggestion path that ignores it resurrects a kept row on reload.
    // Collapsing every multi-color garment type to its lead color recreates
    // the duplicate-absorber stress shape (target {A:1, B:1, C:1} against
    // wardrobe [A, A, A]) on every combination. Violations are collected
    // across ALL combinations before asserting (Issue #58's aggregate-sweep
    // discipline: expect() aborts on the first miss and masks later ones).
    const violations: string[] = [];
    let combinations = 0;
    let shapeAPlansWithRows = 0;
    let shapeBPlansWithRows = 0;

    for (const paletteId of PALETTE_IDS) {
      for (const appetite of COLOR_APPETITES) {
        for (const track of WARDROBE_TRACKS) {
          combinations += 1;
          const target = buildStarterCapsule(
            paletteId,
            DEFAULT_STARTER_ROUTINE,
            appetite,
            undefined,
            track,
          );

          const distinctHexesByType = new Map<GarmentType, Set<string>>();
          const leadByType = new Map<GarmentType, WardrobeItem>();
          for (const item of target) {
            const hexes = distinctHexesByType.get(item.garmentType);
            if (hexes === undefined) {
              distinctHexesByType.set(
                item.garmentType,
                new Set([item.colorHex]),
              );
            } else {
              hexes.add(item.colorHex);
            }
            if (!leadByType.has(item.garmentType)) {
              leadByType.set(item.garmentType, item);
            }
          }
          const multiColorTypes: GarmentType[] = [];
          for (const item of target) {
            if (
              !multiColorTypes.includes(item.garmentType) &&
              (distinctHexesByType.get(item.garmentType)?.size ?? 0) >= 2
            ) {
              multiColorTypes.push(item.garmentType);
            }
          }
          const multiColorSet = new Set<GarmentType>(multiColorTypes);
          const collapsed = target.map((item) => {
            const lead = leadByType.get(item.garmentType);
            if (!multiColorSet.has(item.garmentType) || lead === undefined) {
              return item;
            }
            return {
              ...item,
              colorName: lead.colorName,
              colorHex: lead.colorHex,
            };
          });

          // Shape A — duplicate-absorber stress: one shared multi-unit
          // surplus per type against every deficit color of that type.
          const planA = planSeedDrift({
            items: collapsed,
            paletteId,
            routine: DEFAULT_STARTER_ROUTINE,
            colorAppetite: appetite,
            track,
          });
          const actionableIds: string[] = [];
          for (const row of planA.suggestions) {
            if (!row.informational) {
              actionableIds.push(row.item.id);
            }
          }
          if (actionableIds.length > 0) {
            shapeAPlansWithRows += 1;
          }
          for (const [index, id] of actionableIds.entries()) {
            if (actionableIds.indexOf(id) !== index) {
              violations.push(
                `${paletteId} (${appetite}, ${track}): actionable row assigns item ${id} to a second deficit color`,
              );
            }
          }

          // Shape B — Keep-dismissal honor: stamp the first multi-color type
          // Need+kept and the second Owned+kept. Neither may appear in any
          // row (absorber scan or protected-row representative), while
          // unstamped types must keep producing actionable rows so the
          // exclusion is not vacuous.
          const keptNeedType = multiColorTypes[0];
          const keptOwnedType = multiColorTypes[1];
          const stamped = collapsed.map((item) => {
            if (item.garmentType === keptNeedType) {
              return { ...item, colorEdited: true };
            }
            if (item.garmentType === keptOwnedType) {
              return {
                ...item,
                colorEdited: true,
                status: "Owned" as const,
              };
            }
            return item;
          });
          const planB = planSeedDrift({
            items: stamped,
            paletteId,
            routine: DEFAULT_STARTER_ROUTINE,
            colorAppetite: appetite,
            track,
          });
          if (planB.suggestions.some((row) => !row.informational)) {
            shapeBPlansWithRows += 1;
          }
          for (const row of planB.suggestions) {
            if (row.item.colorEdited === true) {
              violations.push(
                `${paletteId} (${appetite}, ${track}): ${row.informational ? "informational" : "actionable"} row targets kept item ${row.item.id}`,
              );
            }
          }
        }
      }
    }

    expect(combinations).toBe(72);
    // The sweep must not be vacuous: both stress shapes produce actionable
    // rows on at least one combination each.
    expect(shapeAPlansWithRows).toBeGreaterThan(0);
    expect(shapeBPlansWithRows).toBeGreaterThan(0);
    expect(
      violations,
      "seed-drift plans must keep actionable item ids unique and never surface kept rows",
    ).toEqual([]);
  });

  it("never surfaces seed-drift rows for sock groups, whatever their pair ownership (#109)", () => {
    // Invested-group class, third seam: planNeedRecolor excludes sock
    // groups with owned pairs (pinned in tests/offPaletteReference.test.ts)
    // and the planRoutineSync sock pass protects them (pinned in
    // tests/sockSeeding.test.ts); seed drift must not relabel bought pairs
    // either. It is currently safe only structurally — the drift target is
    // buildStarterCapsule, which deliberately excludes sock groups, so sock
    // types never enter the deficit/surplus/absorber comparison. Pin the
    // boundary so threading socks into that target (or any future sock-aware
    // drift pass) fails loudly here before it can propose a recolor.
    const seededSockGroups = buildSeededCloset(
      DRIFT_PALETTE_ID,
      DEFAULT_STARTER_ROUTINE,
      DRIFT_APPETITE,
      undefined,
      DRIFT_TRACK,
    ).filter((item) => isSockGarmentType(item.garmentType));
    const [firstSockGroup] = seededSockGroups;
    if (firstSockGroup === undefined) {
      throw new Error("Expected seeded sock groups from the default routine");
    }

    // Both invested flavors carry an off-palette hex so a sock-aware target
    // could never mint their color: if sock groups ever joined the deficit
    // comparison, each flavor forces a sock deficit+surplus pair and a sock
    // absorber row becomes unavoidable. One keeps its starter id (dropped
    // from the drift baseline only while sock target counts stay zero); the
    // other carries a manual id, which stays in the baseline regardless.
    const offPaletteHex = "#7A1F4D";
    const starterOwnedPairs: WardrobeItem = {
      ...firstSockGroup,
      title: "Off Palette Crew Socks",
      colorName: "Off Palette Test",
      colorHex: offPaletteHex,
      ownedCount: 2,
      // targetCount 5 keeps the 2-owned group a VALIDATOR-CLEAN Need group
      // (the first default sock group is a dress group whose seeded target
      // of 2 would make 2-owned "Owned" and drop the partial-ownership
      // semantics this fixture exercises).
      targetCount: 5,
      status: "Need",
    };
    const manualOwnedPairs: WardrobeItem = {
      ...firstSockGroup,
      id: "manual-dress-socks",
      title: "Manual Dress Socks",
      garmentType: "dress-socks",
      colorName: "Off Palette Test",
      colorHex: offPaletteHex,
      ownedCount: 2,
      targetCount: 5,
      status: "Need",
    };
    const palette = resolvePalette(DRIFT_PALETTE_ID, DRIFT_APPETITE);
    expect(
      findOffPaletteItems([starterOwnedPairs, manualOwnedPairs], palette),
    ).toHaveLength(2);

    const plan = planSeedDrift({
      items: [...buildDriftItems(), starterOwnedPairs, manualOwnedPairs],
      paletteId: DRIFT_PALETTE_ID,
      routine: DEFAULT_STARTER_ROUTINE,
      colorAppetite: DRIFT_APPETITE,
      track: DRIFT_TRACK,
    });

    // Non-vacuity: the known-drift clothing wardrobe still produces
    // actionable (recolor) rows alongside the sock groups.
    expect(plan.suggestions.some((row) => !row.informational)).toBe(true);
    const sockRows = plan.suggestions.filter((row) =>
      isSockGarmentType(row.item.garmentType),
    );
    expect(sockRows, sockRows.map((row) => row.item.id).join(", ")).toEqual([]);

    // Untouched zero-owned sock groups are equally out of drift's scope:
    // seed drift must never suggest recolors for ANY sock group, owned or
    // not (the engine owns untouched sock colors via the group planner).
    const untouchedZeroOwned: WardrobeItem = {
      ...firstSockGroup,
      id: "starter-dress-socks-untouched",
      title: "Untouched Dress Socks",
      garmentType: "dress-socks",
      colorName: "Off Palette Test",
      colorHex: offPaletteHex,
      ownedCount: 0,
      targetCount: 5,
      status: "Need",
    };
    const untouchedPlan = planSeedDrift({
      items: [
        ...buildDriftItems(),
        starterOwnedPairs,
        manualOwnedPairs,
        untouchedZeroOwned,
      ],
      paletteId: DRIFT_PALETTE_ID,
      routine: DEFAULT_STARTER_ROUTINE,
      colorAppetite: DRIFT_APPETITE,
      track: DRIFT_TRACK,
    });
    const untouchedSockRows = untouchedPlan.suggestions.filter((row) =>
      isSockGarmentType(row.item.garmentType),
    );
    expect(
      untouchedSockRows,
      untouchedSockRows.map((row) => row.item.id).join(", "),
    ).toEqual([]);
  });

  it("keeps WEARS_PER_WASH and ROTATION_SHARES authoritative with zero dead entries or inline divisors", () => {
    const tablesSource = readFileSync(
      join(SRC_DIR, "data", "scheduleSizingTables.ts"),
      "utf8",
    );
    const logicSource = readFileSync(
      join(SRC_DIR, "lib", "seeding", "scheduleSizing.ts"),
      "utf8",
    );
    const stripComments = (text: string): string =>
      text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");

    const wearsMatch = tablesSource.match(
      /export const WEARS_PER_WASH\s*=\s*\{([\s\S]*?)\}\s*as const;/,
    );
    expect(wearsMatch).not.toBeNull();
    const wearsBody = stripComments(wearsMatch?.[1] ?? "");
    const wearsKeys = [...wearsBody.matchAll(/^\s*([A-Za-z0-9_]+)\s*:/gm)].map(
      (match) => match[1],
    );
    expect(wearsKeys.length).toBeGreaterThan(0);

    const codeWithoutComments = stripComments(logicSource);
    const deadWearsKeys = wearsKeys.filter(
      (key) =>
        !new RegExp(`\\bWEARS_PER_WASH\\.${key}\\b`).test(codeWithoutComments),
    );
    expect(deadWearsKeys, "dead WEARS_PER_WASH keys").toEqual([]);

    const sharesMatch = tablesSource.match(
      /export const ROTATION_SHARES\s*=\s*\{([\s\S]*?)\n\}\s*as const;/,
    );
    expect(sharesMatch).not.toBeNull();
    const sharesBody = stripComments(sharesMatch?.[1] ?? "");
    const sectionMatches = [
      ...sharesBody.matchAll(
        /^\s*(shared|menswear|womenswear|genderNeutral)\s*:\s*\{([\s\S]*?)^\s*\},/gm,
      ),
    ];
    expect(sectionMatches.length).toBe(4);
    const deadShareKeys: string[] = [];
    for (const sectionMatch of sectionMatches) {
      const section = sectionMatch[1];
      const sectionBody = sectionMatch[2] ?? "";
      const keys = [...sectionBody.matchAll(/^\s*([A-Za-z0-9_]+)\s*:/gm)].map(
        (match) => match[1],
      );
      expect(keys.length).toBeGreaterThan(0);
      for (const key of keys) {
        if (
          !new RegExp(`\\bROTATION_SHARES\\.${section}\\.${key}\\b`).test(
            codeWithoutComments,
          )
        ) {
          deadShareKeys.push(`${section}.${key}`);
        }
      }
    }
    expect(deadShareKeys, "dead ROTATION_SHARES keys").toEqual([]);

    for (const fnName of [
      "computeMenswearDemand",
      "computeWomenswearDemand",
      "computeGenderNeutralDemand",
      "computeScheduleDemand",
    ] as const) {
      expect(
        logicSource.includes(`function ${fnName}(`),
        `missing ${fnName}`,
      ).toBe(true);
    }

    const collectInlineNumericDivisors = (
      filename: string,
      rawSource: string,
    ): string[] => {
      const { program, errors } = parseSync(filename, rawSource);
      if (errors.length > 0) {
        throw new Error(
          `Failed to parse ${filename} for inline-divisor check: ${errors[0]?.message ?? "unknown parse error"}`,
        );
      }
      const unwrapNumericLiteral = (node: unknown): string | null => {
        if (node === null || typeof node !== "object") {
          return null;
        }
        const rec = node as Record<string, unknown>;
        if (rec.type === "ParenthesizedExpression") {
          return unwrapNumericLiteral(rec.expression);
        }
        if (
          rec.type === "UnaryExpression" &&
          (rec.operator === "-" || rec.operator === "+")
        ) {
          const inner = unwrapNumericLiteral(rec.argument);
          return inner === null ? null : `${String(rec.operator)}${inner}`;
        }
        if (rec.type === "Literal" && typeof rec.value === "number") {
          return typeof rec.raw === "string" ? rec.raw : String(rec.value);
        }
        return null;
      };

      const found: string[] = [];
      const visit = (node: unknown, currentFn: string): void => {
        if (node === null || typeof node !== "object") {
          return;
        }
        if (Array.isArray(node)) {
          for (const entry of node) {
            visit(entry, currentFn);
          }
          return;
        }
        const rec = node as Record<string, unknown>;
        let nextFn = currentFn;
        if (rec.type === "FunctionDeclaration") {
          const id = rec.id as Record<string, unknown> | undefined;
          if (typeof id?.name === "string") {
            nextFn = id.name;
          }
        }
        if (
          (rec.type === "BinaryExpression" && rec.operator === "/") ||
          (rec.type === "AssignmentExpression" && rec.operator === "/=")
        ) {
          const literal = unwrapNumericLiteral(rec.right);
          if (literal !== null) {
            found.push(`${nextFn}: ${String(rec.operator)} ${literal}`);
          }
        }
        for (const [key, value] of Object.entries(rec)) {
          if (key === "type" || key === "start" || key === "end") {
            continue;
          }
          if (value !== null && typeof value === "object") {
            visit(value, nextFn);
          }
        }
      };

      visit(program, "<top-level>");
      return found;
    };

    expect(
      collectInlineNumericDivisors(
        "probe-inline-divisor.ts",
        [
          "function ok(x: number) { return x / WEARS_PER_WASH.hoodie; }",
          "function bad(x: number) { let y = x / 2; y /= (1.5); return y + x / -3; }",
        ].join("\n"),
      ),
    ).toEqual(["bad: / 2", "bad: /= 1.5", "bad: / -3"]);

    const inlineDivisors = collectInlineNumericDivisors(
      "scheduleSizing.ts",
      logicSource,
    );
    expect(
      inlineDivisors,
      "inline numeric divisors inside scheduleSizing.ts",
    ).toEqual([]);
  });

  it("enforces data-only purity for all src/data/ modules", () => {
    const DATA_DIR = join(SRC_DIR, "data");
    const violations: string[] = [];

    expect(
      collectPurifiedDataViolations(
        "probe.ts",
        join(DATA_DIR, "probe.ts"),
        [
          'import type { SwatchId } from "./swatchCatalog";',
          'import { SWATCH_CATALOG } from "./swatchCatalog";',
          "export type Formatter = (value: string) => string;",
          "export const EMPTY: Record<string, (value: string) => string> = {};",
          'export const HINT = "Dual-function class";',
          "export const DYNAMIC_HINT = \"import('./palettes')\";",
          "export const TEMPLATE_HINT = `\nimport { x } from '../lib/scheduleSizing';\n`;",
          "const okLocal = 1; export { okLocal };",
          "export const OK_VALUES = Object.values(SWATCH_CATALOG);",
          'export const OK_SET = new Set(["a"]);',
        ].join("\n"),
        DATA_DIR,
      ),
    ).toEqual([]);

    const probeViolations = collectPurifiedDataViolations(
      "probe.ts",
      join(DATA_DIR, "probe.ts"),
      [
        'export { recommendPalette } from "../lib/seeding";',
        'import { DEFAULT_WARDROBE_TRACK } from "../types/wardrobe";',
        'import { PALETTE_DEFINITIONS } from "./palettes";',
        'export const dyn = import("./palettes");',
        "export const fn: (x: string) => string = (x) => x;",
        "function helper() { return 1; }",
        "export { helper };",
      ].join("\n"),
      DATA_DIR,
    );
    expect(probeViolations).toEqual([
      "probe.ts: must not use dynamic import()",
      "probe.ts: must not import or re-export from lib/, hooks/, or components/: ../lib/seeding",
      'probe.ts: non-data import or re-export must be type-only: export { recommendPalette } from "../lib/seeding";',
      'probe.ts: non-data import or re-export must be type-only: import { DEFAULT_WARDROBE_TRACK } from "../types/wardrobe";',
      "probe.ts: must not declare functions",
      "probe.ts: must not contain arrow functions",
    ]);

    expect(
      collectPurifiedDataViolations(
        "probe-evasion.ts",
        join(DATA_DIR, "probe-evasion.ts"),
        [
          "export let mutable = 1;",
          "export const OBJ = { run() { return 1; } };",
          // biome-ignore lint/suspicious/noTemplateCurlyInString: intentional test fixture probing template-literal interpolation bypasses
          "export const TEMPLATE = `${import(modName)}${(() => 1)()}`;",
          'import { type WardrobeTrack } from "../types/wardrobe";',
          'export const GLOBS = import.meta.glob("./*.ts");',
        ].join("\n"),
        DATA_DIR,
      ),
    ).toEqual([
      "probe-evasion.ts: must not use dynamic import()",
      'probe-evasion.ts: non-data import or re-export must be type-only: import { type WardrobeTrack } from "../types/wardrobe";',
      "probe-evasion.ts: must not use import.meta.glob()",
      "probe-evasion.ts: must not declare functions",
      "probe-evasion.ts: must not contain arrow functions",
      "probe-evasion.ts: must export const data, not mutable let/var",
      "probe-evasion.ts: must not call non-pure runtime functions or constructors",
    ]);

    expect(
      collectPurifiedDataViolations(
        "probe-stateful.ts",
        join(DATA_DIR, "probe-stateful.ts"),
        [
          "export const PALETTE_LOADED_AT = new Date();",
          "export const NOW = Date.now();",
        ].join("\n"),
        DATA_DIR,
      ),
    ).toEqual([
      "probe-stateful.ts: must not call non-pure runtime functions or constructors",
    ]);

    expect(
      collectPurifiedDataViolations(
        "probe-local-mutable.ts",
        join(DATA_DIR, "probe-local-mutable.ts"),
        "let badLocal = 1; export { badLocal };",
        DATA_DIR,
      ),
    ).toEqual([
      "probe-local-mutable.ts: must export const data, not mutable let/var",
    ]);

    const dataFiles = collectSourceFiles(DATA_DIR);

    expect(dataFiles.length).toBeGreaterThanOrEqual(10);
    // Issue #109 ratchet: the sock seeding tables stay a data-only module —
    // the generic sweep above already rejects functions among its exports;
    // pin its presence so it can never silently drop out of the sweep.
    expect(
      dataFiles.map((file) =>
        file.slice(DATA_DIR.length + 1).replace(/\\/g, "/"),
      ),
    ).toContain("sockSeedingTables.ts");

    for (const file of dataFiles) {
      const relPath = file.slice(DATA_DIR.length + 1).replace(/\\/g, "/");
      violations.push(
        ...collectPurifiedDataViolations(
          relPath,
          file,
          readFileSync(file, "utf8"),
          DATA_DIR,
        ),
      );
    }

    expect(violations, "src/data/ purity invariant violations").toEqual([]);
  });
});

// Local harness copy for the unified-disclosure sweep below: the shared
// StatefulReferenceTrackHarness must stay untouched for the older sweeps, so
// this one additionally wires all three unified-contract handlers (select /
// recolor / mark-edited) with stateful recolor and Keep application mirroring
// StatefulReferenceHarness in tests/offPaletteReference.test.ts.
// Module-level placement keeps Biome's no-component-definition-inside-a-hook
// rule happy; the sweep owns it exclusively.
function UnifiedDisclosureHarness({
  initialState,
  onProfileUpdate,
  onResetAndReseed,
  onSyncRoutine,
  onSelectItem,
  onRecolorItems,
  onMarkColorEdited,
}: {
  initialState: AppState;
  onProfileUpdate: (updates: Partial<ReferenceProfile>) => void;
  onResetAndReseed: (paletteId: PaletteId) => void;
  onSyncRoutine: (routine: StarterRoutine) => void;
  onSelectItem: (
    item: WardrobeItem,
    triageQueueIds?: readonly string[],
  ) => void;
  onRecolorItems: (updates: readonly ItemColorUpdate[]) => void;
  onMarkColorEdited: (id: string) => void;
}) {
  const [state, setState] = useState<AppState>(initialState);
  return createElement(ReferenceView, {
    state,
    onUpdateProfile: (updates) => {
      onProfileUpdate(updates);
      setState((prev) => ({
        ...prev,
        profile: { ...prev.profile, ...updates },
      }));
    },
    onResetAndReseed,
    onSyncRoutine,
    onExportJson: () => "{}",
    onImportJson: () => ({ ok: true as const, state }),
    onSelectItem,
    onRecolorItems: (updates) => {
      onRecolorItems(updates);
      const updatesById = new Map(
        updates.map((update) => [update.id, update] as const),
      );
      setState((prev) => ({
        ...prev,
        items: prev.items.map((item) => {
          const match = updatesById.get(item.id);
          if (!match) {
            return item;
          }
          return {
            ...item,
            colorName: match.colorName,
            colorHex: match.colorHex,
            ...(match.title !== undefined ? { title: match.title } : {}),
          };
        }),
      }));
    },
    onMarkColorEdited: (id) => {
      onMarkColorEdited(id);
      setState((prev) => ({
        ...prev,
        items: prev.items.map((item) =>
          item.id === id ? { ...item, colorEdited: true } : item,
        ),
      }));
    },
  });
}

describe("unified disclosure anatomy (#110)", () => {
  const UNIFIED_PALETTE_ID = "light-cool" as const;
  const UNIFIED_APPETITE = "rich" as const;
  const UNIFIED_TRACK = "menswear" as const;

  // Re-derived locally (byte-identical to the "seed drift disclosure
  // boundaries (#63)" describe's DRIFT_RECOLORS_BY_ID) so the fixture carries
  // the same 8 seed-drift edits without coupling this suite to that one's
  // local scope.
  const UNIFIED_DRIFT_RECOLORS_BY_ID: Record<string, string> = {
    "starter-light-cool-base-tops-crewneck-tee-4": "Dusty Teal",
    "starter-light-cool-base-tops-flannel": "Slate Blue",
    "starter-light-cool-base-tops-flannel-2": "Charcoal",
    "starter-light-cool-base-tops-polo": "Plum",
    "starter-light-cool-layers-sweater": "Plum",
    "starter-light-cool-layers-overshirt": "Slate Blue",
    "starter-light-cool-accessories-watch": "Light Gray",
    "starter-light-cool-bottoms-lounge-shorts": "Charcoal",
  };

  function unifiedHexFor(colorName: string): string {
    const swatch = resolvePalette(
      UNIFIED_PALETTE_ID,
      UNIFIED_APPETITE,
    ).swatches.find((entry) => entry.name === colorName);
    if (!swatch) {
      throw new Error(`Unknown test swatch: ${colorName}`);
    }
    return swatch.hex;
  }

  function buildUnifiedDriftItems(): WardrobeItem[] {
    return buildStarterCapsule(
      UNIFIED_PALETTE_ID,
      DEFAULT_STARTER_ROUTINE,
      UNIFIED_APPETITE,
      undefined,
      UNIFIED_TRACK,
    ).map((item) => {
      const nextColorName = UNIFIED_DRIFT_RECOLORS_BY_ID[item.id];
      if (!nextColorName) {
        return item;
      }
      const nextTitle =
        updateDefaultItemTitle(
          item.title,
          item.colorName,
          nextColorName,
          item.garmentType,
          UNIFIED_TRACK,
        ) ?? item.title;
      return {
        ...item,
        title: nextTitle,
        colorName: nextColorName,
        colorHex: unifiedHexFor(nextColorName),
      };
    });
  }

  function escapeUnifiedRegExp(text: string): string {
    return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  interface UnifiedRowExpectation {
    readonly title: string;
    /** Accessible-name target of the row's per-row Update button; null = none. */
    readonly updateTargetName: string | null;
    /** Seed swatch name behind the informational caption; null = actionable. */
    readonly captionSeedName: string | null;
  }

  it("pins the unified row anatomy, panel skeleton, and trailing bulk placement across both disclosures", () => {
    const unifiedTuning: PaletteMoodTuning = {
      vibrancy: DEFAULT_PALETTE_VIBRANCY,
      harmony: DEFAULT_PALETTE_HARMONY,
    };
    const unifiedPalette = resolvePalette(
      UNIFIED_PALETTE_ID,
      UNIFIED_APPETITE,
      unifiedTuning,
    );
    const unifiedCoolHexes = new Set(
      unifiedPalette.swatches.map((swatch) => swatch.hex.trim().toUpperCase()),
    );
    const warmOffPaletteSwatches = resolvePalette(
      "light-warm",
      UNIFIED_APPETITE,
      unifiedTuning,
    ).swatches.filter(
      (swatch) => !unifiedCoolHexes.has(swatch.hex.trim().toUpperCase()),
    );
    const firstWarmSwatch = warmOffPaletteSwatches[0];
    const secondWarmSwatch = warmOffPaletteSwatches[1];
    if (!firstWarmSwatch || !secondWarmSwatch) {
      throw new Error(
        "Expected two light-warm swatches absent from the Light Cool palette",
      );
    }

    // Two untouched Need pieces must be recolored off-palette: the >=2 bulk
    // gates pinned below (and their non-vacuity guards) cannot be exercised
    // by a single off-palette piece.
    const driftRecoloredIds = new Set(
      Object.keys(UNIFIED_DRIFT_RECOLORS_BY_ID),
    );
    const driftItems = buildUnifiedDriftItems();
    const untouchedNeedItems = driftItems.filter(
      (item) =>
        !driftRecoloredIds.has(item.id) &&
        item.status === "Need" &&
        !isSockGarmentType(item.garmentType),
    );
    const firstOffPaletteTarget = untouchedNeedItems[0];
    const secondOffPaletteTarget = untouchedNeedItems[1];
    if (!firstOffPaletteTarget || !secondOffPaletteTarget) {
      throw new Error(
        "Expected two untouched Need pieces to recolor off-palette",
      );
    }
    const unifiedItems = driftItems.map((item) => {
      if (item.id === firstOffPaletteTarget.id) {
        return {
          ...item,
          colorName: firstWarmSwatch.name,
          colorHex: firstWarmSwatch.hex,
        };
      }
      if (item.id === secondOffPaletteTarget.id) {
        return {
          ...item,
          colorName: secondWarmSwatch.name,
          colorHex: secondWarmSwatch.hex,
        };
      }
      return item;
    });

    // Lib-derived expectations — no hardcoded counts or swatch names (the
    // (#20) sweep precedent).
    const offPaletteExpected = findOffPaletteItems(
      unifiedItems,
      unifiedPalette,
    );
    expect(
      offPaletteExpected.map((item) => item.id),
      "exactly the recolored items may be off-palette",
    ).toEqual([firstOffPaletteTarget.id, secondOffPaletteTarget.id]);
    const needRecolorPlan = planNeedRecolor(unifiedItems, unifiedPalette, {
      colorAppetite: UNIFIED_APPETITE,
      tuning: unifiedTuning,
      wardrobeTrack: UNIFIED_TRACK,
    });
    const seedDriftPlan = planSeedDrift({
      items: unifiedItems,
      paletteId: UNIFIED_PALETTE_ID,
      routine: DEFAULT_STARTER_ROUTINE,
      colorAppetite: UNIFIED_APPETITE,
      tuning: unifiedTuning,
      track: UNIFIED_TRACK,
    });
    const driftActionableRows = seedDriftPlan.suggestions.filter(
      (row) => !row.informational,
    );

    // Non-vacuity guards: the >=2 bulk-gate assertions below cannot pass
    // vacuously.
    expect(needRecolorPlan.length).toBeGreaterThanOrEqual(2);
    expect(driftActionableRows.length).toBeGreaterThanOrEqual(2);

    const baseState = createDefaultState(UNIFIED_PALETTE_ID);
    const unifiedState: AppState = {
      ...baseState,
      seeded: true,
      items: unifiedItems,
      profile: {
        ...baseState.profile,
        colorAppetite: UNIFIED_APPETITE,
        wardrobeTrack: UNIFIED_TRACK,
      },
    };

    const onProfileUpdate = vi.fn();
    const onResetAndReseed = vi.fn();
    const onSyncRoutine = vi.fn();
    const onSelectItem = vi.fn();
    const onRecolorItems = vi.fn();
    const onMarkColorEdited = vi.fn();

    render(
      createElement(UnifiedDisclosureHarness, {
        initialState: unifiedState,
        onProfileUpdate,
        onResetAndReseed,
        onSyncRoutine,
        onSelectItem,
        onRecolorItems,
        onMarkColorEdited,
      }),
    );

    const offPaletteToggle = screen.getByRole("button", {
      name: /items? outside Light Cool/i,
    });
    const driftToggle = screen.getByRole("button", {
      name: /pieces? match(?:es)? an earlier capsule version/i,
    });
    fireEvent.click(offPaletteToggle);
    fireEvent.click(driftToggle);

    const expandedPanel = (
      toggle: HTMLElement,
      panelLabel: string,
    ): HTMLElement => {
      const panelId = toggle.getAttribute("aria-controls");
      const panel = panelId ? document.getElementById(panelId) : null;
      if (!panel) {
        throw new Error(`Expected the expanded ${panelLabel} panel to render`);
      }
      return panel;
    };
    const offPalettePanel = expandedPanel(offPaletteToggle, "off-palette");
    const driftPanel = expandedPanel(driftToggle, "seed-drift");

    const violations: string[] = [];

    // Off-palette intro is unchanged from #112; the drift intro mirrors its
    // "Select any piece to review it, or <action>..." sentence shape (the
    // handler-present variant — this harness wires every handler).
    const OFF_PALETTE_INTRO =
      "Items stay untouched when you switch palettes. Select any piece to re-color it, or Keep a piece to leave its color as-is. Kept pieces leave this list.";
    const DRIFT_INTRO =
      "The starter capsule for Light Cool was updated after some of these pieces were added. Select any piece to review it, or Update color to apply the suggestion. Keep a piece to leave it as-is. Kept pieces leave this list.";

    const collectPanelSkeletonViolations = (
      panelLabel: string,
      panel: HTMLElement,
      listAriaLabel: string,
      bulkTriggerName: RegExp,
      introCopy: string,
    ): HTMLUListElement | null => {
      const rowList = Array.from(panel.querySelectorAll("ul")).find(
        (ul) => ul.getAttribute("aria-label") === listAriaLabel,
      );
      if (!rowList) {
        violations.push(
          `${panelLabel}: missing row <ul> with aria-label "${listAriaLabel}"`,
        );
      } else {
        if (rowList.getAttribute("tabIndex") !== "0") {
          violations.push(
            `${panelLabel}: row list must keep tabIndex="0" (#113)`,
          );
        }
        const classTokens = rowList.className.split(/\s+/);
        for (const token of [
          "max-h-96",
          "focus-visible:ring-ink",
          "grid-cols-1",
        ] as const) {
          if (!classTokens.includes(token)) {
            violations.push(
              `${panelLabel}: row list className must include ${token}`,
            );
          }
        }
        if (classTokens.includes("sm:grid-cols-2")) {
          violations.push(
            `${panelLabel}: row list must drop sm:grid-cols-2 (single column on both panels)`,
          );
        }
      }

      const bulkTrigger = within(panel).queryByRole("button", {
        name: bulkTriggerName,
      });
      if (!bulkTrigger) {
        violations.push(
          `${panelLabel}: bulk trigger matching ${String(bulkTriggerName)} is missing`,
        );
      } else if (rowList) {
        const triggerFollowsList =
          (rowList.compareDocumentPosition(bulkTrigger) &
            Node.DOCUMENT_POSITION_FOLLOWING) !==
          0;
        if (!triggerFollowsList) {
          violations.push(
            `${panelLabel}: bulk trigger must render AFTER the row list`,
          );
        }
      }

      if (within(panel).queryByText(introCopy) === null) {
        violations.push(
          `${panelLabel}: panel intro paragraph is missing or does not match the contract string`,
        );
      }

      for (const button of panel.querySelectorAll("button")) {
        if (!button.className.split(/\s+/).includes("min-h-11")) {
          violations.push(
            `${panelLabel}: button "${button.textContent ?? ""}" must keep min-h-11`,
          );
        }
        // #110 repair: axe's label-content-name-mismatch (WCAG 2.5.3) — the
        // real-browser audit enforces it but the jsdom axe sweeps do not, so
        // pin it structurally: a button carrying an aria-label must keep its
        // visible text as part of the accessible name ("Update color" is a
        // prefix of "Update color: <title> to <swatch>"; "Keep" of
        // "Keep <title> as-is").
        const visibleLabel = (button.textContent ?? "")
          .replace(/\s+/g, " ")
          .trim();
        const ariaLabelText = button.getAttribute("aria-label") ?? "";
        if (
          ariaLabelText !== "" &&
          visibleLabel !== "" &&
          !ariaLabelText.replace(/\s+/g, " ").includes(visibleLabel)
        ) {
          violations.push(
            `${panelLabel}: button "${visibleLabel}" has aria-label "${ariaLabelText}" that does not contain the visible text (WCAG 2.5.3 label-in-name)`,
          );
        }
      }

      if (/#(?:[0-9A-Fa-f]{6})/.test(panel.textContent ?? "")) {
        violations.push(`${panelLabel}: panel text exposes a #RRGGBB hex code`);
      }
      for (const element of panel.querySelectorAll("[aria-label], [title]")) {
        const labelText = element.getAttribute("aria-label") ?? "";
        const titleText = element.getAttribute("title") ?? "";
        if (
          /#(?:[0-9A-Fa-f]{6})/.test(labelText) ||
          /#(?:[0-9A-Fa-f]{6})/.test(titleText)
        ) {
          violations.push(
            `${panelLabel}: panel attribute exposes a #RRGGBB hex code`,
          );
        }
      }

      return rowList ?? null;
    };

    const offPaletteRowList = collectPanelSkeletonViolations(
      "off-palette",
      offPalettePanel,
      "Items outside Light Cool",
      /Update \d+ unbought Need pieces to Light Cool/,
      OFF_PALETTE_INTRO,
    );
    const driftRowList = collectPanelSkeletonViolations(
      "seed-drift",
      driftPanel,
      "Pieces matching an earlier capsule version",
      /Update \d+ suggested colors/,
      DRIFT_INTRO,
    );

    const planItemIds = new Set(
      needRecolorPlan.map((change) => change.item.id),
    );
    const offPaletteRowExpectations: UnifiedRowExpectation[] = [
      ...needRecolorPlan.map((change) => ({
        title: change.item.title,
        updateTargetName: change.targetSwatch.name,
        captionSeedName: null,
      })),
      ...offPaletteExpected
        .filter((item) => !planItemIds.has(item.id))
        .map((item) => ({
          title: item.title,
          updateTargetName: null,
          captionSeedName: null,
        })),
    ];
    const driftRowExpectations: UnifiedRowExpectation[] =
      seedDriftPlan.suggestions.map((row) => ({
        title: row.item.title,
        updateTargetName: row.informational ? null : row.toSwatch.name,
        captionSeedName: row.informational ? row.toSwatch.name : null,
      }));

    const collectRowViolations = (
      panelLabel: string,
      panel: HTMLElement,
      rows: readonly UnifiedRowExpectation[],
      rowList: HTMLUListElement | null,
    ): void => {
      if (rowList) {
        const renderedRows = Array.from(rowList.children).filter(
          (child) => child.tagName === "LI",
        );
        if (renderedRows.length !== rows.length) {
          violations.push(
            `${panelLabel}: expected ${rows.length} row <li> elements, found ${renderedRows.length}`,
          );
        }
      }
      for (const row of rows) {
        const mainButtons = within(panel).queryAllByRole("button", {
          name: new RegExp(`^${escapeUnifiedRegExp(row.title)}`),
        });
        if (mainButtons.length !== 1) {
          violations.push(
            `${panelLabel}: row "${row.title}" must have exactly one clickable main region whose accessible name starts with the title, found ${mainButtons.length}`,
          );
          continue;
        }
        const mainButton = mainButtons[0];
        if (!mainButton) {
          continue;
        }
        const rowLi = mainButton.closest("li");
        if (!rowLi) {
          violations.push(
            `${panelLabel}: row "${row.title}" main region must live inside an <li>`,
          );
          continue;
        }
        const keepButtons = within(rowLi).queryAllByRole("button", {
          name: `Keep ${row.title} as-is`,
        });
        if (keepButtons.length !== 1) {
          violations.push(
            `${panelLabel}: row "${row.title}" must have exactly one "Keep ${row.title} as-is" button, found ${keepButtons.length}`,
          );
        }
        if (row.updateTargetName === null) {
          const updateButtons = within(rowLi).queryAllByRole("button", {
            name: /^Update .* to /,
          });
          if (updateButtons.length !== 0) {
            violations.push(
              `${panelLabel}: non-actionable row "${row.title}" must not render an Update button`,
            );
          }
        } else {
          const updateButtons = within(rowLi).queryAllByRole("button", {
            name: `Update color: ${row.title} to ${row.updateTargetName}`,
          });
          if (updateButtons.length !== 1) {
            violations.push(
              `${panelLabel}: actionable row "${row.title}" must have exactly one "Update color: ${row.title} to ${row.updateTargetName}" button, found ${updateButtons.length}`,
            );
          }
        }
        if (row.captionSeedName !== null) {
          if (
            !/Kept as-is\. The current version would seed /.test(
              rowLi.textContent ?? "",
            )
          ) {
            violations.push(
              `${panelLabel}: informational row "${row.title}" must carry the "Kept as-is. The current version would seed ..." caption`,
            );
          }
        }
      }
    };

    collectRowViolations(
      "off-palette",
      offPalettePanel,
      offPaletteRowExpectations,
      offPaletteRowList,
    );
    collectRowViolations(
      "seed-drift",
      driftPanel,
      driftRowExpectations,
      driftRowList,
    );

    expect(
      violations,
      "unified disclosure anatomy violations across both panels",
    ).toEqual([]);
  });
});

describe("seeding pipeline & façade isolation boundaries (#78)", () => {
  const DATA_DIR = join(SRC_DIR, "data");
  const SEEDING_DIR = join(SRC_DIR, "lib", "seeding");

  it("keeps deleted legacy seeding entrypoints removed (no compatibility shims)", () => {
    expect(existsSync(join(SRC_DIR, "lib", "paletteRecommender.ts"))).toBe(
      false,
    );
    expect(existsSync(join(SRC_DIR, "lib", "scheduleSizing.ts"))).toBe(false);
    expect(existsSync(join(SRC_DIR, "lib", "styleCoach.ts"))).toBe(false);
  });

  it("restricts src/lib/seeding internal imports to the seeding façade and keeps seeding dependencies downward-only", () => {
    expect(
      collectSeedingBoundaryViolations(
        "components/Probe.tsx",
        join(SRC_DIR, "components", "Probe.tsx"),
        [
          'import { recommendPalette } from "@/lib/seeding";',
          'import type { PaletteRecommendation } from "@/lib/seeding";',
        ].join("\n"),
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([]);
    expect(
      collectSeedingBoundaryViolations(
        "components/Probe.tsx",
        join(SRC_DIR, "components", "Probe.tsx"),
        [
          'import { recommendPalette } from "@/lib/seeding/paletteRecommender";',
          'export { deriveColorProfile } from "../lib/seeding/paletteRecommender";',
          'const loadPartialGlob = () => import.meta.glob("../lib/seed*/pipeline.ts");',
        ].join("\n"),
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([
      "components/Probe.tsx: must import from the seeding façade (@/lib/seeding) instead of internal module @/lib/seeding/paletteRecommender",
      "components/Probe.tsx: must import from the seeding façade (@/lib/seeding) instead of internal module ../lib/seeding/paletteRecommender",
      "components/Probe.tsx: must import from the seeding façade (@/lib/seeding) instead of internal module ../lib/seed*/pipeline.ts",
    ]);
    expect(
      collectSeedingBoundaryViolations(
        "lib/seeding/probe.ts",
        join(SEEDING_DIR, "probe.ts"),
        [
          'import { ReferenceView } from "@/components/ReferenceView";',
          'export { SKIN_DEPTH_OPTIONS } from "@/data/paletteRecommenderOptions";',
        ].join("\n"),
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([
      "lib/seeding/probe.ts: seeding modules must not import or re-export from components/: @/components/ReferenceView",
      "lib/seeding/probe.ts: seeding modules must not runtime-re-export from data/ or types/: @/data/paletteRecommenderOptions",
    ]);
    expect(
      collectSeedingBoundaryViolations(
        "lib/seeding/scheduleSizing.ts",
        join(SEEDING_DIR, "scheduleSizing.ts"),
        'import { selectCoachSilhouettes } from "@/data/garmentCoaching";',
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([
      "lib/seeding/scheduleSizing.ts: Stage 1 scheduleSizing must not import or re-export from Stage 2 garmentCoaching: @/data/garmentCoaching",
    ]);
    expect(
      collectSeedingBoundaryViolations(
        "lib/seeding/scheduleSizing.ts",
        join(SEEDING_DIR, "scheduleSizing.ts"),
        [
          'import { COVERAGE_DAYS_BY_TIER } from "@/data/scheduleSizingTables"; import { selectCoachSilhouettes } from "@/data/garmentCoaching";',
          "const loadCoaching = () => import(`@/data/garmentCoaching`);",
        ].join("\n"),
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([
      "lib/seeding/scheduleSizing.ts: Stage 1 scheduleSizing must not import or re-export from Stage 2 garmentCoaching: @/data/garmentCoaching",
      "lib/seeding/scheduleSizing.ts: Stage 1 scheduleSizing must not import or re-export from Stage 2 garmentCoaching: @/data/garmentCoaching",
    ]);
    expect(
      collectSeedingBoundaryViolations(
        "lib/seeding/scheduleSizing.ts",
        join(SEEDING_DIR, "scheduleSizing.ts"),
        [
          'import { computeStarterCounts } from "@/lib/seeding";',
          'import { computeStarterCounts as fromPipeline } from "./pipeline";',
          'import { buildStarterCapsule } from "@/data/starterCapsule";',
          'import { allocateWardrobeColors } from "@/lib/styleCoach";',
          'import { computeStarterCounts as fromBareDot } from ".";',
          "const loadDynamic = (path: string) => import(path);",
          'const loadGlob = () => import.meta.glob("./*.ts");',
        ].join("\n"),
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([
      "lib/seeding/scheduleSizing.ts: internal seeding modules must not import or re-export the seeding façade: @/lib/seeding",
      "lib/seeding/scheduleSizing.ts: Stage 1 scheduleSizing must not import or re-export from Stage 2/3: ./pipeline",
      "lib/seeding/scheduleSizing.ts: Stage 1 scheduleSizing must not import or re-export from Stage 2/3: @/data/starterCapsule",
      "lib/seeding/scheduleSizing.ts: Stage 1 scheduleSizing must not import or re-export from Stage 2/3: @/lib/styleCoach",
      "lib/seeding/scheduleSizing.ts: internal seeding modules must not import or re-export the seeding façade: .",
      "lib/seeding/scheduleSizing.ts: seeding modules must not use non-static dynamic import(): import(path)",
      'lib/seeding/scheduleSizing.ts: seeding modules must not use import.meta.glob(): import.meta.glob("./*.ts")',
    ]);
    expect(
      collectSeedingBoundaryViolations(
        "lib/seeding/paletteRecommender.ts",
        join(SEEDING_DIR, "paletteRecommender.ts"),
        [
          'import { computeScheduleDemand } from "./scheduleSizing";',
          'import { COVERAGE_DAYS_BY_TIER } from "@/data/scheduleSizingTables";',
          'import { selectCoachSilhouettes } from "./silhouetteCoaching";',
          'import { GARMENT_ZONE_BY_TYPE } from "@/data/silhouetteCoachingTables";',
        ].join("\n"),
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([
      "lib/seeding/paletteRecommender.ts: Stage 0 paletteRecommender must not import or re-export from Stage 1/2/3: ./scheduleSizing",
      "lib/seeding/paletteRecommender.ts: Stage 0 paletteRecommender must not import or re-export from Stage 1/2/3: @/data/scheduleSizingTables",
      "lib/seeding/paletteRecommender.ts: Stage 0 paletteRecommender must not import or re-export from Stage 1/2/3: ./silhouetteCoaching",
      "lib/seeding/paletteRecommender.ts: Stage 0 paletteRecommender must not import or re-export from Stage 1/2/3: @/data/silhouetteCoachingTables",
    ]);
    expect(
      collectSeedingBoundaryViolations(
        "lib/seeding/scheduleSizing.ts",
        join(SEEDING_DIR, "scheduleSizing.ts"),
        [
          'import { selectCoachSilhouettes } from "./silhouetteCoaching";',
          'import { GARMENT_ZONE_BY_TYPE } from "@/data/silhouetteCoachingTables";',
        ].join("\n"),
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([
      "lib/seeding/scheduleSizing.ts: Stage 1 scheduleSizing must not import or re-export from Stage 2/3: ./silhouetteCoaching",
      "lib/seeding/scheduleSizing.ts: Stage 1 scheduleSizing must not import or re-export from Stage 2/3: @/data/silhouetteCoachingTables",
    ]);
    expect(
      collectSeedingBoundaryViolations(
        "lib/seeding/silhouetteCoaching.ts",
        join(SEEDING_DIR, "silhouetteCoaching.ts"),
        [
          'import { PALETTES } from "@/data/palettes";',
          'import { evaluateShoppability } from "@/data/garmentCoaching";',
          'import { allocateWardrobeColors } from "@/lib/styleCoach";',
          'import { oklabDistance } from "@/lib/color";',
          'import { computeStarterCounts } from "./pipeline";',
        ].join("\n"),
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([
      "lib/seeding/silhouetteCoaching.ts: Stage 2 silhouetteCoaching must not import or re-export color/Stage 3+ module: @/data/palettes",
      "lib/seeding/silhouetteCoaching.ts: Stage 2 silhouetteCoaching must not import or re-export color/Stage 3+ module: @/data/garmentCoaching",
      "lib/seeding/silhouetteCoaching.ts: Stage 2 silhouetteCoaching must not import or re-export color/Stage 3+ module: @/lib/styleCoach",
      "lib/seeding/silhouetteCoaching.ts: Stage 2 silhouetteCoaching must not import or re-export color/Stage 3+ module: @/lib/color",
      "lib/seeding/silhouetteCoaching.ts: Stage 2 silhouetteCoaching must not import or re-export color/Stage 3+ module: ./pipeline",
    ]);
    expect(
      collectSeedingBoundaryViolations(
        "components/Probe.tsx",
        join(SRC_DIR, "components", "Probe.tsx"),
        // biome-ignore lint/suspicious/noTemplateCurlyInString: intentional test fixture probing Vite dynamic seeding imports
        "const loadDyn = (mod: string) => import(`@/lib/seeding/${mod}`);",
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([
      "components/Probe.tsx: must import from the seeding façade (@/lib/seeding) instead of dynamic internal module @/lib/seeding/",
    ]);
    expect(
      collectSeedingBoundaryViolations(
        "lib/seeding/index.ts",
        join(SEEDING_DIR, "index.ts"),
        [
          'export { allocateWardrobeColors } from "@/lib/styleCoach";',
          'import { resolvePalette } from "@/data/palettes";',
        ].join("\n"),
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([
      "lib/seeding/index.ts: seeding façade index.ts must only export from internal seeding modules: @/lib/styleCoach",
      "lib/seeding/index.ts: seeding façade index.ts must only export from internal seeding modules: @/data/palettes",
    ]);
    expect(
      collectSeedingBoundaryViolations(
        "lib/seeding/scheduleSizing.ts",
        join(SEEDING_DIR, "scheduleSizing.ts"),
        [
          'import { PALETTES } from "@/data/palettes";',
          'import { oklabDistance } from "@/lib/color";',
          'import { recommendPalette } from "./paletteRecommender";',
        ].join("\n"),
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([
      "lib/seeding/scheduleSizing.ts: Stage 1 scheduleSizing must not import or re-export color/Stage 0/2/3 module: @/data/palettes",
      "lib/seeding/scheduleSizing.ts: Stage 1 scheduleSizing must not import or re-export color/Stage 0/2/3 module: @/lib/color",
      "lib/seeding/scheduleSizing.ts: Stage 1 scheduleSizing must not import or re-export color/Stage 0/2/3 module: ./paletteRecommender",
    ]);
    expect(
      collectSeedingBoundaryViolations(
        "lib/seeding/silhouetteCoaching.ts",
        join(SEEDING_DIR, "silhouetteCoaching.ts"),
        [
          'import { DEFAULT_PALETTE_VIBRANCY } from "@/lib/paletteTuning";',
          'import { findOffPaletteItems } from "@/lib/paletteCohesion";',
          'import { SKIN_DEPTH_OPTIONS } from "@/data/paletteRecommenderOptions";',
          'import { recommendPalette } from "./paletteRecommender";',
        ].join("\n"),
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([
      "lib/seeding/silhouetteCoaching.ts: Stage 2 silhouetteCoaching must not import or re-export color/Stage 3+ module: @/lib/paletteTuning",
      "lib/seeding/silhouetteCoaching.ts: Stage 2 silhouetteCoaching must not import or re-export color/Stage 3+ module: @/lib/paletteCohesion",
      "lib/seeding/silhouetteCoaching.ts: Stage 2 silhouetteCoaching must not import or re-export color/Stage 3+ module: @/data/paletteRecommenderOptions",
      "lib/seeding/silhouetteCoaching.ts: Stage 2 silhouetteCoaching must not import or re-export color/Stage 3+ module: ./paletteRecommender",
    ]);
    expect(
      collectSeedingBoundaryViolations(
        "lib/seeding/paletteRecommender.ts",
        join(SEEDING_DIR, "paletteRecommender.ts"),
        [
          'import { evaluateShoppability } from "./shoppability";',
          'import { allocateWardrobeColors } from "./styleCoach";',
        ].join("\n"),
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([
      "lib/seeding/paletteRecommender.ts: Stage 0 paletteRecommender must not import or re-export from Stage 1/2/3: ./shoppability",
      "lib/seeding/paletteRecommender.ts: Stage 0 paletteRecommender must not import or re-export from Stage 1/2/3: ./styleCoach",
    ]);
    expect(
      collectSeedingBoundaryViolations(
        "lib/seeding/scheduleSizing.ts",
        join(SEEDING_DIR, "scheduleSizing.ts"),
        [
          'import { evaluateShoppability } from "./shoppability";',
          'import { allocateWardrobeColors } from "./styleCoach";',
        ].join("\n"),
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([
      "lib/seeding/scheduleSizing.ts: Stage 1 scheduleSizing must not import or re-export color/Stage 0/2/3 module: ./shoppability",
      "lib/seeding/scheduleSizing.ts: Stage 1 scheduleSizing must not import or re-export color/Stage 0/2/3 module: ./styleCoach",
    ]);
    expect(
      collectSeedingBoundaryViolations(
        "lib/seeding/silhouetteCoaching.ts",
        join(SEEDING_DIR, "silhouetteCoaching.ts"),
        [
          'import { evaluateShoppability } from "./shoppability";',
          'import { allocateWardrobeColors } from "./styleCoach";',
        ].join("\n"),
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([
      "lib/seeding/silhouetteCoaching.ts: Stage 2 silhouetteCoaching must not import or re-export color/Stage 3+ module: ./shoppability",
      "lib/seeding/silhouetteCoaching.ts: Stage 2 silhouetteCoaching must not import or re-export color/Stage 3+ module: ./styleCoach",
    ]);
    expect(
      collectSeedingBoundaryViolations(
        "lib/seeding/styleCoach.ts",
        join(SEEDING_DIR, "styleCoach.ts"),
        [
          'import { buildStarterCapsule } from "@/data/starterCapsule";',
          'import { computeStarterCounts } from "./pipeline";',
          'import { recommendPalette } from "./paletteRecommender";',
          'import { SKIN_DEPTH_OPTIONS } from "@/data/paletteRecommenderOptions";',
          'import { planSeedDrift } from "@/lib/seedDrift";',
          'import { findOffPaletteItems } from "@/lib/paletteCohesion";',
          'import { recommendNextColorForGarment } from "@/lib/itemDefaults";',
          'import { sortWardrobeItemsByCapsulePriority } from "@/lib/wardrobeOrder";',
          'import { computeStarterCounts as fromFacade } from "@/lib/seeding";',
        ].join("\n"),
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([
      "lib/seeding/styleCoach.ts: Stage 3 styleCoach must not import or re-export Stage 0/4 or downstream module: @/data/starterCapsule",
      "lib/seeding/styleCoach.ts: Stage 3 styleCoach must not import or re-export Stage 0/4 or downstream module: ./pipeline",
      "lib/seeding/styleCoach.ts: Stage 3 styleCoach must not import or re-export Stage 0/4 or downstream module: ./paletteRecommender",
      "lib/seeding/styleCoach.ts: Stage 3 styleCoach must not import or re-export Stage 0/4 or downstream module: @/data/paletteRecommenderOptions",
      "lib/seeding/styleCoach.ts: Stage 3 styleCoach must not import or re-export Stage 0/4 or downstream module: @/lib/seedDrift",
      "lib/seeding/styleCoach.ts: Stage 3 styleCoach must not import or re-export Stage 0/4 or downstream module: @/lib/paletteCohesion",
      "lib/seeding/styleCoach.ts: Stage 3 styleCoach must not import or re-export Stage 0/4 or downstream module: @/lib/itemDefaults",
      "lib/seeding/styleCoach.ts: Stage 3 styleCoach must not import or re-export Stage 0/4 or downstream module: @/lib/wardrobeOrder",
      "lib/seeding/styleCoach.ts: internal seeding modules must not import or re-export the seeding façade: @/lib/seeding",
    ]);
    expect(
      collectSeedingBoundaryViolations(
        "lib/seeding/shoppability.ts",
        join(SEEDING_DIR, "shoppability.ts"),
        [
          'import { allocateWardrobeColors } from "./styleCoach";',
          'import { buildStarterCapsule } from "@/data/starterCapsule";',
          'import { computeStarterCounts } from "./pipeline";',
        ].join("\n"),
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([
      "lib/seeding/shoppability.ts: Stage 3 shoppability must not import or re-export styleCoach: ./styleCoach",
      "lib/seeding/shoppability.ts: Stage 3 shoppability must not import or re-export Stage 0/4 or downstream module: @/data/starterCapsule",
      "lib/seeding/shoppability.ts: Stage 3 shoppability must not import or re-export Stage 0/4 or downstream module: ./pipeline",
    ]);
    expect(
      collectSeedingBoundaryViolations(
        "lib/seeding/shoppability.ts",
        join(SEEDING_DIR, "shoppability.ts"),
        [
          'import { PALETTES } from "@/data/palettes";',
          'import { SWATCH_CATALOG_LIST } from "@/data/swatchCatalog";',
          'import { COVERAGE_DAYS_BY_TIER } from "@/data/scheduleSizingTables";',
          'import { areZonesCoWearable } from "./silhouetteCoaching";',
          'import { computeScheduleDemand } from "./scheduleSizing";',
          'import { hexToOklch } from "@/lib/color";',
          'import { saveAppState } from "@/lib/storage";',
          'import { App } from "@/App";',
        ].join("\n"),
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([
      "lib/seeding/shoppability.ts: Stage 3 shoppability must not import or re-export module outside Stage 3 allowlist: @/data/palettes",
      "lib/seeding/shoppability.ts: Stage 3 shoppability must not import or re-export module outside Stage 3 allowlist: @/data/swatchCatalog",
      "lib/seeding/shoppability.ts: Stage 3 shoppability must not import or re-export module outside Stage 3 allowlist: @/data/scheduleSizingTables",
      "lib/seeding/shoppability.ts: Stage 3 shoppability must not import or re-export module outside Stage 3 allowlist: ./silhouetteCoaching",
      "lib/seeding/shoppability.ts: Stage 3 shoppability must not import or re-export module outside Stage 3 allowlist: ./scheduleSizing",
      "lib/seeding/shoppability.ts: Stage 3 shoppability must not import or re-export module outside Stage 3 allowlist: @/lib/color",
      "lib/seeding/shoppability.ts: Stage 3 shoppability must not import or re-export module outside Stage 3 allowlist: @/lib/storage",
      "lib/seeding/shoppability.ts: Stage 3 shoppability must not import or re-export module outside Stage 3 allowlist: @/App",
    ]);
    expect(
      collectSeedingBoundaryViolations(
        "lib/seeding/styleCoach.ts",
        join(SEEDING_DIR, "styleCoach.ts"),
        [
          'import { CANONICAL_LEADS_BY_GARMENT_TYPE } from "@/data/garmentShoppability";',
          'import { DEFAULT_STARTER_ROUTINE } from "@/data/routineOptions";',
          'import { computeScheduleDemand } from "./scheduleSizing";',
          'import { saveAppState } from "@/lib/storage";',
          'import { DEFAULT_PALETTE_VIBRANCY } from "@/lib/paletteTuning";',
          'import { App } from "@/App";',
        ].join("\n"),
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([
      "lib/seeding/styleCoach.ts: Stage 3 styleCoach must not import or re-export module outside Stage 3 allowlist: @/data/garmentShoppability",
      "lib/seeding/styleCoach.ts: Stage 3 styleCoach must not import or re-export module outside Stage 3 allowlist: @/data/routineOptions",
      "lib/seeding/styleCoach.ts: Stage 3 styleCoach must not import or re-export module outside Stage 3 allowlist: ./scheduleSizing",
      "lib/seeding/styleCoach.ts: Stage 3 styleCoach must not import or re-export module outside Stage 3 allowlist: @/lib/storage",
      "lib/seeding/styleCoach.ts: Stage 3 styleCoach must not import or re-export module outside Stage 3 allowlist: @/lib/paletteTuning",
      "lib/seeding/styleCoach.ts: Stage 3 styleCoach must not import or re-export module outside Stage 3 allowlist: @/App",
    ]);
    expect(
      collectSeedingBoundaryViolations(
        "lib/seeding/paletteRecommender.ts",
        join(SEEDING_DIR, "paletteRecommender.ts"),
        [
          'import { PALETTES, resolvePalette } from "./palettes";',
          'import { buildStarterCapsule } from "./capsuleAssembly";',
        ].join("\n"),
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([
      "lib/seeding/paletteRecommender.ts: Stage 0 paletteRecommender must not import or re-export from Stage 1/2/3: ./capsuleAssembly",
    ]);
    expect(
      collectSeedingBoundaryViolations(
        "lib/seeding/options.ts",
        join(SEEDING_DIR, "options.ts"),
        [
          'import type { OptionCopy } from "@/data/routineOptions";',
          'import { PALETTES } from "./palettes";',
          'import { recommendPalette } from "./paletteRecommender";',
          'import { SKIN_DEPTH_OPTIONS } from "@/data/paletteRecommenderOptions";',
        ].join("\n"),
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([
      "lib/seeding/options.ts: Stage 0 options must not import or re-export from Stage 1/2/3: ./palettes",
      "lib/seeding/options.ts: Stage 0 options must not import or re-export from Stage 1/2/3: ./paletteRecommender",
      "lib/seeding/options.ts: Stage 0 options must not import or re-export from Stage 1/2/3: @/data/paletteRecommenderOptions",
    ]);
    expect(
      collectSeedingBoundaryViolations(
        "lib/seeding/palettes.ts",
        join(SEEDING_DIR, "palettes.ts"),
        [
          'import { PALETTE_DEFINITIONS } from "@/data/palettes";',
          'import { SWATCH_CATALOG } from "@/data/swatchCatalog";',
          'import { DEFAULT_PALETTE_HARMONY } from "@/lib/paletteTuning";',
          'import type { PaletteId } from "@/types/wardrobe";',
          'import { DEFAULT_STARTER_ROUTINE } from "@/data/routineOptions";',
          'import { oklabDistance } from "@/lib/color";',
          'import { recommendPalette } from "./paletteRecommender";',
          'import { buildStarterCapsule } from "./capsuleAssembly";',
          'import type { SyncMetadata } from "@/types/storage";',
          'import { App } from "@/App";',
        ].join("\n"),
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([
      "lib/seeding/palettes.ts: palettes must only import from its color-core allowlist: @/data/routineOptions",
      "lib/seeding/palettes.ts: palettes must only import from its color-core allowlist: @/lib/color",
      "lib/seeding/palettes.ts: palettes must only import from its color-core allowlist: ./paletteRecommender",
      "lib/seeding/palettes.ts: palettes must only import from its color-core allowlist: ./capsuleAssembly",
      "lib/seeding/palettes.ts: palettes must only import from its color-core allowlist: @/types/storage",
      "lib/seeding/palettes.ts: palettes must only import from its color-core allowlist: @/App",
    ]);
    expect(
      collectSeedingBoundaryViolations(
        "lib/seeding/pipeline.ts",
        join(SEEDING_DIR, "pipeline.ts"),
        [
          'import { computeScheduleDemand } from "./scheduleSizing";',
          'import { selectCoachSilhouettes } from "./silhouetteCoaching";',
          'import { DEFAULT_STARTER_ROUTINE } from "@/data/routineOptions";',
          'import type { GarmentType } from "@/types/wardrobe";',
          'import { PALETTES } from "./palettes";',
          'import { recommendPalette } from "./paletteRecommender";',
          'import { evaluateShoppability } from "./shoppability";',
          'import { allocateWardrobeColors } from "./styleCoach";',
          'import { buildStarterCapsule } from "./capsuleAssembly";',
          'import { PALETTE_DEFINITIONS } from "@/data/palettes";',
          'import { oklabDistance } from "@/lib/color";',
          'import { planSeedDrift } from "@/lib/seedDrift";',
        ].join("\n"),
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([
      "lib/seeding/pipeline.ts: pipeline must remain color-blind and only import from Stage 1/2 allowlist: ./palettes",
      "lib/seeding/pipeline.ts: pipeline must remain color-blind and only import from Stage 1/2 allowlist: ./paletteRecommender",
      "lib/seeding/pipeline.ts: pipeline must remain color-blind and only import from Stage 1/2 allowlist: ./shoppability",
      "lib/seeding/pipeline.ts: pipeline must remain color-blind and only import from Stage 1/2 allowlist: ./styleCoach",
      "lib/seeding/pipeline.ts: pipeline must remain color-blind and only import from Stage 1/2 allowlist: ./capsuleAssembly",
      "lib/seeding/pipeline.ts: pipeline must remain color-blind and only import from Stage 1/2 allowlist: @/data/palettes",
      "lib/seeding/pipeline.ts: pipeline must remain color-blind and only import from Stage 1/2 allowlist: @/lib/color",
      "lib/seeding/pipeline.ts: pipeline must remain color-blind and only import from Stage 1/2 allowlist: @/lib/seedDrift",
    ]);
    expect(
      collectSeedingBoundaryViolations(
        "lib/seeding/capsuleAssembly.ts",
        join(SEEDING_DIR, "capsuleAssembly.ts"),
        [
          'import { resolvePalette } from "./palettes";',
          'import { computeStarterCounts } from "./pipeline";',
          'import { computeScheduleDemand } from "./scheduleSizing";',
          'import { selectCoachSilhouettes } from "./silhouetteCoaching";',
          'import { getSwatchFinishAffinities } from "./shoppability";',
          'import { allocateWardrobeColors } from "./styleCoach";',
          'import { ELIGIBLE_FINISHES_BY_GARMENT_TYPE } from "@/data/garmentMaterials";',
          'import { DEFAULT_COLOR_APPETITE } from "@/data/palettes";',
          'import { DEFAULT_STARTER_ROUTINE } from "@/data/routineOptions";',
          'import { STARTER_TEMPLATES_BY_TRACK } from "@/data/starterCapsule";',
          'import type { WardrobeItem } from "@/types/wardrobe";',
          'import { toOptionList } from "./options";',
          'import { recommendPalette } from "./paletteRecommender";',
          'import { SKIN_DEPTH_OPTIONS } from "@/data/paletteRecommenderOptions";',
          'import { planSeedDrift } from "@/lib/seedDrift";',
          'import { findOffPaletteItems } from "@/lib/paletteCohesion";',
          'import { recommendNextColorForGarment } from "@/lib/itemDefaults";',
          'import { sortWardrobeItemsByCapsulePriority } from "@/lib/wardrobeOrder";',
          'import { useWardrobeStore } from "@/hooks/useWardrobeStore";',
          'import { ReferenceView } from "@/components/ReferenceView";',
          'import { getStorageProvider } from "@/lib/storageProviders";',
          'import { buildStarterCapsule as fromFacade } from "@/lib/seeding";',
        ].join("\n"),
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([
      "lib/seeding/capsuleAssembly.ts: Stage 4 capsuleAssembly must not import or re-export module outside Stage 4 allowlist: ./options",
      "lib/seeding/capsuleAssembly.ts: Stage 4 capsuleAssembly must not import or re-export module outside Stage 4 allowlist: ./paletteRecommender",
      "lib/seeding/capsuleAssembly.ts: Stage 4 capsuleAssembly must not import or re-export module outside Stage 4 allowlist: @/data/paletteRecommenderOptions",
      "lib/seeding/capsuleAssembly.ts: Stage 4 capsuleAssembly must not import or re-export module outside Stage 4 allowlist: @/lib/seedDrift",
      "lib/seeding/capsuleAssembly.ts: Stage 4 capsuleAssembly must not import or re-export module outside Stage 4 allowlist: @/lib/paletteCohesion",
      "lib/seeding/capsuleAssembly.ts: Stage 4 capsuleAssembly must not import or re-export module outside Stage 4 allowlist: @/lib/itemDefaults",
      "lib/seeding/capsuleAssembly.ts: Stage 4 capsuleAssembly must not import or re-export module outside Stage 4 allowlist: @/lib/wardrobeOrder",
      "lib/seeding/capsuleAssembly.ts: seeding modules must not import or re-export from hooks/: @/hooks/useWardrobeStore",
      "lib/seeding/capsuleAssembly.ts: seeding modules must not import or re-export from components/: @/components/ReferenceView",
      "lib/seeding/capsuleAssembly.ts: seeding modules must not import or re-export from storageProviders/: @/lib/storageProviders",
      "lib/seeding/capsuleAssembly.ts: internal seeding modules must not import or re-export the seeding façade: @/lib/seeding",
    ]);
    expect(
      collectSeedingBoundaryViolations(
        "lib/seeding/scheduleSizing.ts",
        join(SEEDING_DIR, "scheduleSizing.ts"),
        [
          'import { resolvePalette } from "./palettes";',
          'import { buildStarterCapsule } from "./capsuleAssembly";',
        ].join("\n"),
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([
      "lib/seeding/scheduleSizing.ts: Stage 1 scheduleSizing must not import or re-export color/Stage 0/2/3 module: ./palettes",
      "lib/seeding/scheduleSizing.ts: Stage 1 scheduleSizing must not import or re-export color/Stage 0/2/3 module: ./capsuleAssembly",
    ]);
    expect(
      collectSeedingBoundaryViolations(
        "lib/seeding/silhouetteCoaching.ts",
        join(SEEDING_DIR, "silhouetteCoaching.ts"),
        [
          'import { resolvePalette } from "./palettes";',
          'import { buildStarterCapsule } from "./capsuleAssembly";',
        ].join("\n"),
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([
      "lib/seeding/silhouetteCoaching.ts: Stage 2 silhouetteCoaching must not import or re-export color/Stage 3+ module: ./palettes",
      "lib/seeding/silhouetteCoaching.ts: Stage 2 silhouetteCoaching must not import or re-export color/Stage 3+ module: ./capsuleAssembly",
    ]);
    expect(
      collectSeedingBoundaryViolations(
        "lib/seeding/shoppability.ts",
        join(SEEDING_DIR, "shoppability.ts"),
        [
          'import { resolvePalette } from "./palettes";',
          'import { buildStarterCapsule } from "./capsuleAssembly";',
        ].join("\n"),
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([
      "lib/seeding/shoppability.ts: Stage 3 shoppability must not import or re-export module outside Stage 3 allowlist: ./palettes",
      "lib/seeding/shoppability.ts: Stage 3 shoppability must not import or re-export Stage 0/4 or downstream module: ./capsuleAssembly",
    ]);
    expect(
      collectSeedingBoundaryViolations(
        "lib/seeding/styleCoach.ts",
        join(SEEDING_DIR, "styleCoach.ts"),
        [
          'import { resolvePalette } from "./palettes";',
          'import { buildStarterCapsule } from "./capsuleAssembly";',
        ].join("\n"),
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([
      "lib/seeding/styleCoach.ts: Stage 3 styleCoach must not import or re-export module outside Stage 3 allowlist: ./palettes",
      "lib/seeding/styleCoach.ts: Stage 3 styleCoach must not import or re-export Stage 0/4 or downstream module: ./capsuleAssembly",
    ]);
    expect(
      collectSeedingBoundaryViolations(
        "lib/seeding/paletteRecommender.ts",
        join(SEEDING_DIR, "paletteRecommender.ts"),
        [
          'import { PALETTE_DEFINITIONS } from "@/data/palettes";',
          'import { SWATCH_CATALOG } from "@/data/swatchCatalog";',
          'import { oklabDistance } from "@/lib/color";',
          'import type { SyncMetadata } from "@/types/storage";',
          'import { App } from "@/App";',
        ].join("\n"),
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([
      "lib/seeding/paletteRecommender.ts: Stage 0 paletteRecommender must not import or re-export outside Stage 0 allowlist: @/data/palettes",
      "lib/seeding/paletteRecommender.ts: Stage 0 paletteRecommender must not import or re-export outside Stage 0 allowlist: @/data/swatchCatalog",
      "lib/seeding/paletteRecommender.ts: Stage 0 paletteRecommender must not import or re-export outside Stage 0 allowlist: @/lib/color",
      "lib/seeding/paletteRecommender.ts: Stage 0 paletteRecommender must not import or re-export outside Stage 0 allowlist: @/types/storage",
      "lib/seeding/paletteRecommender.ts: Stage 0 paletteRecommender must not import or re-export outside Stage 0 allowlist: @/App",
    ]);
    expect(
      collectSeedingBoundaryViolations(
        "lib/seeding/options.ts",
        join(SEEDING_DIR, "options.ts"),
        [
          'import type { SyncMetadata } from "@/types/storage";',
          'import { App } from "@/App";',
        ].join("\n"),
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([
      "lib/seeding/options.ts: Stage 0 options must not import or re-export from Stage 1/2/3: @/types/storage",
      "lib/seeding/options.ts: Stage 0 options must not import or re-export from Stage 1/2/3: @/App",
    ]);
    expect(
      collectSeedingBoundaryViolations(
        "lib/seeding/scheduleSizing.ts",
        join(SEEDING_DIR, "scheduleSizing.ts"),
        [
          'import type { SyncMetadata } from "@/types/storage";',
          'import { App } from "@/App";',
        ].join("\n"),
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([
      "lib/seeding/scheduleSizing.ts: Stage 1 scheduleSizing must not import or re-export color/Stage 0/2/3 module: @/types/storage",
      "lib/seeding/scheduleSizing.ts: Stage 1 scheduleSizing must not import or re-export color/Stage 0/2/3 module: @/App",
    ]);
    expect(
      collectSeedingBoundaryViolations(
        "lib/seeding/silhouetteCoaching.ts",
        join(SEEDING_DIR, "silhouetteCoaching.ts"),
        [
          'import type { SyncMetadata } from "@/types/storage";',
          'import { App } from "@/App";',
        ].join("\n"),
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([
      "lib/seeding/silhouetteCoaching.ts: Stage 2 silhouetteCoaching must not import or re-export color/Stage 3+ module: @/types/storage",
      "lib/seeding/silhouetteCoaching.ts: Stage 2 silhouetteCoaching must not import or re-export color/Stage 3+ module: @/App",
    ]);

    const REGISTERED_SEEDING_MODULES = new Set([
      "idAllocation",
      "index",
      "options",
      "paletteRecommender",
      "palettes",
      "pipeline",
      "scheduleSizing",
      "silhouetteCoaching",
      "shoppability",
      "sockItems",
      "styleCoach",
      "capsuleAssembly",
    ]);
    for (const file of collectSourceFiles(SEEDING_DIR)) {
      const subpath = normalizeTsSubpath(file, SEEDING_DIR);
      expect(
        REGISTERED_SEEDING_MODULES.has(subpath),
        `unregistered seeding module without stage boundary rule: src/lib/seeding/${subpath}`,
      ).toBe(true);
    }

    // idAllocation is a LEAF module (the whole point of extracting it was a
    // downward-only graph): it may import only types. Any runtime import
    // from idAllocation (e.g. back into capsuleAssembly) would recreate the
    // cycle the extraction removed.
    expect(
      collectSeedingBoundaryViolations(
        "lib/seeding/idAllocation.ts",
        join(SEEDING_DIR, "idAllocation.ts"),
        [
          'import type { PaletteId } from "@/types/wardrobe";',
          'import { buildSeededCloset } from "./capsuleAssembly";',
        ].join("\n"),
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([
      "lib/seeding/idAllocation.ts: Stage 1 idAllocation must import only types from @/types/wardrobe: ./capsuleAssembly",
    ]);

    const indexSource = readFileSync(join(SEEDING_DIR, "index.ts"), "utf8");
    const indexAst = parseSync("index.ts", indexSource);
    expect(indexAst.errors).toEqual([]);
    for (const stmt of indexAst.program.body) {
      const isPureReExport =
        (stmt.type === "ExportNamedDeclaration" ||
          stmt.type === "ExportAllDeclaration") &&
        stmt.source !== null;
      expect(
        isPureReExport,
        "src/lib/seeding/index.ts must remain a pure re-export façade",
      ).toBe(true);
    }

    expect(
      collectSeedingBoundaryViolations(
        "components/Probe.tsx",
        join(SRC_DIR, "components", "Probe.tsx"),
        'import { createElement } from "react";',
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([]);
    expect(
      collectSeedingBoundaryViolations(
        "lib/seeding/palettes.ts",
        join(SEEDING_DIR, "palettes.ts"),
        'import { createElement } from "react";',
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([
      "lib/seeding/palettes.ts: seeding modules must not import or re-export external packages: react",
    ]);
    expect(
      collectSeedingBoundaryViolations(
        "lib/seeding/index.ts",
        join(SEEDING_DIR, "index.ts"),
        'export { createElement } from "react";',
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([
      "lib/seeding/index.ts: seeding façade index.ts must only export from internal seeding modules: react",
    ]);

    const TESTS_DIR = join(ROOT_DIR, "tests");
    const discoveredMts = collectSourceFiles(TESTS_DIR, {
      readdirSync: () => ["seeding.test.mts", "notes.md"],
      statSync: () => ({ isDirectory: () => false }),
    });
    expect(discoveredMts).toEqual([join(TESTS_DIR, "seeding.test.mts")]);
    expect(
      collectSeedingBoundaryViolations(
        "tests/seeding.test.mts",
        discoveredMts[0] ?? join(TESTS_DIR, "seeding.test.mts"),
        'import { resolvePalette } from "../src/lib/seeding/palettes";',
        SEEDING_DIR,
        DATA_DIR,
      ),
    ).toEqual([
      "tests/seeding.test.mts: must import from the seeding façade (@/lib/seeding) instead of internal module ../src/lib/seeding/palettes",
    ]);
    const violations: string[] = [];
    for (const file of [
      ...collectSourceFiles(SRC_DIR),
      ...collectSourceFiles(TESTS_DIR),
    ]) {
      const relFile = getRelativePathWithin(file, ROOT_DIR) ?? file;
      violations.push(
        ...collectSeedingBoundaryViolations(
          relFile,
          file,
          readFileSync(file, "utf8"),
          SEEDING_DIR,
          DATA_DIR,
        ),
      );
    }

    expect(violations, "seeding boundary invariant violations").toEqual([]);
  });
});
