import { cleanup } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import {
  MAX_VIVID_ITEMS,
  VIVID_ELIGIBLE_GARMENT_TYPES,
} from "../src/data/garmentCoaching";
import { DEFAULT_STARTER_ROUTINE } from "../src/data/routineOptions";
import {
  type CatalogSwatch,
  SWATCH_CATALOG,
  SWATCH_CATALOG_LIST,
  SWATCH_RACK_CUE_OVERRIDES,
  type SwatchId,
} from "../src/data/swatchCatalog";
import {
  hexToOklab,
  hexToOklch,
  normalizeHex,
  oklabDistance,
} from "../src/lib/color";
import {
  resolveColorAcceptableRange,
  resolveColorBoundarySwatches,
} from "../src/lib/colorBoundaries";
import {
  clearOnboardingDraft,
  ONBOARDING_DRAFT_RESET_KEY,
} from "../src/lib/onboardingDraft";
import {
  findOffPaletteItems,
  isInPaletteOrReduced,
} from "../src/lib/paletteCohesion";
import {
  buildStarterCapsule,
  CATALOG_SWATCH_BY_ID,
  CATALOG_SWATCH_ID_BY_HEX,
  computeStarterCounts,
  evaluateGarmentColorFit,
  evaluateRetailAvailability,
  findGarmentMaterialSwatch,
  findReductionLineage,
  getGarmentGamutReductionConfig,
  getGarmentMaterialDomain,
  getGarmentPools,
  getPalette,
  getStarterTemplates,
  getSwatchRackCueOverride,
  isSockGarmentType,
  PALETTES,
  planRoutineSync,
  resolvePalette,
  resolveSlotCandidates,
} from "../src/lib/seeding";
import { buildShoppingContextMarkdown } from "../src/lib/shoppingContext";
import {
  CLIMATES,
  type Climate,
  COLOR_APPETITES,
  DRESS_TIERS,
  GARMENT_CATEGORY_BY_TYPE,
  GARMENT_TRACKS_BY_TYPE,
  GARMENT_TYPES,
  type GarmentType,
  PALETTE_HARMONIES,
  PALETTE_IDS,
  PALETTE_VIBRANCIES,
  SCHEMA_VERSION,
  type Season,
  type StarterRoutine,
  TIER_COVERAGES,
  WARDROBE_TRACKS,
} from "../src/types/wardrobe";
import { ciede2000, deltaE76, HEX_SWATCH_PATTERN } from "./helpers/colorMath";

afterEach(() => {
  cleanup();
  clearOnboardingDraft();
  window.localStorage.removeItem(ONBOARDING_DRAFT_RESET_KEY);
});

function expectValidItemSwatch(
  item: {
    readonly colorHex: string;
    readonly colorName: string;
    readonly garmentType: GarmentType;
  },
  palette: ReturnType<typeof resolvePalette>,
  track: (typeof WARDROBE_TRACKS)[number],
): void {
  const normalizedHex = normalizeHex(item.colorHex);
  if (isSockGarmentType(item.garmentType)) {
    const catalogId = CATALOG_SWATCH_ID_BY_HEX.get(normalizedHex);
    expect(catalogId).toBeDefined();
    expect(item.colorName).toBe(
      catalogId === undefined
        ? undefined
        : CATALOG_SWATCH_BY_ID.get(catalogId)?.name,
    );
    return;
  }
  expect(isInPaletteOrReduced(item, palette, track)).toBe(true);
  const nativeSwatch = palette.swatches.find(
    (swatch) => normalizeHex(swatch.hex) === normalizedHex,
  );
  if (nativeSwatch !== undefined) {
    expect(item.colorName).toBe(nativeSwatch.name);
    return;
  }
  const materialSwatch = findGarmentMaterialSwatch(
    item.colorHex,
    item.garmentType,
    palette,
  );
  if (materialSwatch !== undefined) {
    expect(item.colorName).toBe(materialSwatch.name);
    return;
  }
  const lineage = findReductionLineage(
    item.colorHex,
    item.garmentType,
    track,
    palette,
  );
  expect(lineage).not.toBeNull();
  expect(item.colorName).toBe(lineage?.targetSwatch.name);
}

describe("palette & starter-capsule integrity", () => {
  it("enforces non-empty <=160-char plain-English rackCue rules without hex codes on SWATCH_CATALOG and SWATCH_RACK_CUE_OVERRIDES", () => {
    expect(SWATCH_CATALOG_LIST.length).toBeGreaterThan(0);

    const escapeRegExp = (value: string): string =>
      value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

    const assertValidRackCue = (
      cue: string,
      swatchName: string,
      label: string,
    ): void => {
      expect(cue.trim().length, `${label} must be non-empty`).toBeGreaterThan(
        0,
      );
      expect(
        cue.length,
        `${label} must be <= 160 chars (got ${cue.length}): ${cue}`,
      ).toBeLessThanOrEqual(160);
      expect(cue, `${label} must not contain hex codes`).not.toMatch(
        /#[0-9A-Fa-f]{3,6}/,
      );
      expect(cue, `${label} must not contain '#'`).not.toContain("#");
      expect(cue, `${label} must not start with 'Look for'`).not.toMatch(
        /^look for\b/i,
      );
      expect(
        cue.toLowerCase(),
        `${label} must not start with its own swatch name`,
      ).not.toMatch(
        new RegExp(`^${escapeRegExp(swatchName.toLowerCase())}\\b`),
      );
    };

    for (const swatch of SWATCH_CATALOG_LIST) {
      assertValidRackCue(
        swatch.rackCue,
        swatch.name,
        `${swatch.name} (${swatch.temperature}) rackCue`,
      );
    }

    let overrideCount = 0;
    for (const [swatchId, byDomain] of Object.entries(
      SWATCH_RACK_CUE_OVERRIDES,
    )) {
      expect(
        Object.hasOwn(SWATCH_CATALOG, swatchId),
        `SWATCH_RACK_CUE_OVERRIDES has unknown swatch "${swatchId}"`,
      ).toBe(true);
      const swatch = SWATCH_CATALOG[swatchId as SwatchId];
      if (byDomain === undefined) {
        continue;
      }
      for (const [domain, cue] of Object.entries(byDomain)) {
        if (cue === undefined) {
          continue;
        }
        overrideCount += 1;
        assertValidRackCue(
          cue,
          swatch.name,
          `SWATCH_RACK_CUE_OVERRIDES[${swatchId}][${domain}]`,
        );
      }
    }
    expect(overrideCount).toBeGreaterThan(0);
  });

  it("enforces non-empty, deduplicated, non-colliding retailNames on SWATCH_CATALOG (hardware omitted)", () => {
    const canonicalNamesLower = new Set(
      SWATCH_CATALOG_LIST.map((entry) => entry.name.trim().toLowerCase()),
    );
    const seenAliases = new Map<string, string>();
    let populatedCount = 0;

    for (const [swatchId, swatch] of Object.entries(SWATCH_CATALOG) as [
      SwatchId,
      CatalogSwatch,
    ][]) {
      if (swatch.retailFamily === "metals") {
        expect(
          swatch.retailNames,
          `${swatchId} (metals) must omit retailNames`,
        ).toBeUndefined();
        continue;
      }
      if (swatch.retailNames === undefined) {
        continue;
      }
      populatedCount += 1;
      expect(
        swatch.retailNames.length,
        `${swatchId} retailNames count`,
      ).toBeGreaterThanOrEqual(2);
      expect(
        swatch.retailNames.length,
        `${swatchId} retailNames count`,
      ).toBeLessThanOrEqual(5);

      const localSeen = new Set<string>();
      for (const alias of swatch.retailNames) {
        expect(
          alias.trim().length,
          `${swatchId} empty retailName`,
        ).toBeGreaterThan(0);
        expect(alias, `${swatchId} untrimmed retailName "${alias}"`).toBe(
          alias.trim(),
        );
        expect(
          alias,
          `${swatchId} hex/hash in retailName "${alias}"`,
        ).not.toContain("#");
        const key = alias.toLowerCase();
        expect(
          localSeen.has(key),
          `${swatchId} duplicate retailName "${alias}"`,
        ).toBe(false);
        localSeen.add(key);
        expect(
          canonicalNamesLower.has(key),
          `${swatchId} retailName "${alias}" collides with canonical swatch name`,
        ).toBe(false);
        expect(
          seenAliases.get(key),
          `${swatchId} retailName "${alias}" duplicates alias in ${seenAliases.get(key)}`,
        ).toBeUndefined();
        seenAliases.set(key, swatchId);
      }
    }

    expect(populatedCount).toBeGreaterThan(0);
    expect(SWATCH_CATALOG["light-gray"].retailNames).toBeDefined();
    expect(SWATCH_CATALOG.charcoal.retailNames).toBeDefined();
    expect(SWATCH_CATALOG["dusty-blue"].retailNames).toBeDefined();
    expect(SWATCH_CATALOG["dusty-blue"].retailNames).not.toContain("Ice Blue");
    expect(SWATCH_CATALOG["dusty-blue"].retailNames).not.toContain(
      "Slate Blue",
    );
  });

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
            expect(palette.avoid.length).toBeGreaterThan(0);
            expect(palette.contrastCautions).toEqual(
              getPalette(id).contrastCautions,
            );
            if (id === "crisp-cool") {
              expect(palette.contrastCautions).toHaveLength(0);
            } else {
              expect(palette.contrastCautions.length).toBeGreaterThan(0);
            }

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
              expectValidItemSwatch(item, palette, "menswear");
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
  }, 20_000);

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
          const palette = resolvePalette(paletteId, "balanced", tuning, track);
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
              expectValidItemSwatch(item, palette, track);
              expect(item.title).not.toMatch(/#[0-9A-Fa-f]{6}/);
              expect(item.notes).not.toMatch(/#[0-9A-Fa-f]{6}/);
            }
            expect(findOffPaletteItems(items, palette, track)).toEqual([]);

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
      counts.sweater + counts.cardigan;

    // The one-knit floor survives only for all-rarely cold routines; any
    // regular smart-casual (1-2-days+) seeds two knits minimum. Both tracks
    // share the (sweater + cardigan) knitwear pool post-#201 while totals
    // stay deliberately in sync.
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
      genderNeutralOneKnit.cardigan,
    ]).toEqual([1, 0]);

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
      genderNeutralTwoKnit.cardigan,
    ]).toEqual([1, 1]);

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
        for (const track of WARDROBE_TRACKS) {
          const palette = resolvePalette(paletteId, appetite, mood, track);
          const swatchByHex = new Map(
            palette.swatches.map((swatch) => [
              swatch.hex.trim().toUpperCase(),
              swatch,
            ]),
          );
          const firstStatement = palette.swatches.find(
            (swatch) => swatch.isStatement === true,
          );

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
            const nativeSwatch = swatchByHex.get(
              item.colorHex.trim().toUpperCase(),
            );
            const materialSwatch =
              nativeSwatch === undefined
                ? findGarmentMaterialSwatch(
                    item.colorHex,
                    item.garmentType,
                    palette,
                  )
                : undefined;
            const lineage =
              nativeSwatch === undefined && materialSwatch === undefined
                ? findReductionLineage(
                    item.colorHex,
                    item.garmentType,
                    track,
                    palette,
                  )
                : null;
            let resolvedSwatch =
              nativeSwatch ?? materialSwatch ?? lineage?.targetSwatch;
            const isReduced =
              nativeSwatch === undefined &&
              materialSwatch === undefined &&
              lineage !== null;
            if (
              resolvedSwatch === undefined &&
              isSockGarmentType(item.garmentType)
            ) {
              const sockId = CATALOG_SWATCH_ID_BY_HEX.get(
                normalizeHex(item.colorHex),
              );
              const catalogEntry =
                sockId !== undefined
                  ? CATALOG_SWATCH_BY_ID.get(sockId)
                  : undefined;
              if (catalogEntry !== undefined) {
                resolvedSwatch = {
                  name: catalogEntry.name,
                  hex: catalogEntry.hex,
                  role: "anchor",
                };
              }
            }
            if (!resolvedSwatch) {
              violations.push(
                `${paletteId} (${appetite}, ${track}): added ${item.garmentType} missing palette swatch`,
              );
              continue;
            }
            if (
              evaluateGarmentColorFit(
                item.garmentType,
                resolvedSwatch,
                ordinal,
                undefined,
                track,
                isReduced,
              ).tier === "forbidden"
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

  it("never intersects palette.avoid swatchNames with palette.swatches across all 288 mood combinations (#191)", () => {
    const violations: string[] = [];
    let combinations = 0;

    for (const paletteId of PALETTE_IDS) {
      for (const appetite of COLOR_APPETITES) {
        for (const vibrancy of PALETTE_VIBRANCIES) {
          for (const harmony of PALETTE_HARMONIES) {
            for (const track of WARDROBE_TRACKS) {
              combinations += 1;
              const palette = resolvePalette(
                paletteId,
                appetite,
                {
                  vibrancy,
                  harmony,
                },
                track,
              );
              const avoidNames = new Set(
                palette.avoid.flatMap((entry) => entry.swatchNames ?? []),
              );
              for (const swatch of palette.swatches) {
                if (avoidNames.has(swatch.name)) {
                  violations.push(
                    `${paletteId} (${appetite}, ${vibrancy}/${harmony}, ${track}): ${swatch.name} appears in both palette.swatches and palette.avoid.swatchNames`,
                  );
                }
              }
            }
          }
        }
      }
    }

    expect(combinations).toBe(8 * 3 * 4 * 3 * 3);
    expect(violations, violations.join("\n")).toEqual([]);
  });

  it("never emits Hard Avoid swatches or non-canonical reduced targets from resolveSlotCandidates across all 288 mood combinations (#191 reflect)", () => {
    const violations: string[] = [];
    let combinations = 0;

    for (const paletteId of PALETTE_IDS) {
      for (const appetite of COLOR_APPETITES) {
        for (const vibrancy of PALETTE_VIBRANCIES) {
          for (const harmony of PALETTE_HARMONIES) {
            for (const track of WARDROBE_TRACKS) {
              const palette = resolvePalette(
                paletteId,
                appetite,
                {
                  vibrancy,
                  harmony,
                },
                track,
              );
              const avoidNames = new Set(
                palette.avoid.flatMap((entry) => entry.swatchNames ?? []),
              );
              for (const garmentType of GARMENT_TYPES) {
                combinations += 1;
                for (const candidate of resolveSlotCandidates(
                  garmentType,
                  track,
                  palette,
                )) {
                  if (avoidNames.has(candidate.swatch.name)) {
                    violations.push(
                      `${paletteId} (${appetite}, ${vibrancy}/${harmony}, ${track}, ${garmentType}): emitted Hard Avoid swatch ${candidate.swatch.name}`,
                    );
                  }
                  if (candidate.reducedFrom !== undefined) {
                    const retailTier = evaluateRetailAvailability(
                      garmentType,
                      candidate.swatch.name,
                      track,
                    );
                    if (retailTier !== "canonical") {
                      violations.push(
                        `${paletteId} (${appetite}, ${vibrancy}/${harmony}, ${track}, ${garmentType}): reduced ${candidate.reducedFrom} -> ${candidate.swatch.name} has non-canonical retail tier "${retailTier}"`,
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

    expect(combinations).toBe(8 * 3 * 4 * 3 * 3 * GARMENT_TYPES.length);
    expect(violations, violations.join("\n")).toEqual([]);
  });

  it("satisfies parametric boundary counter-swatch invariants across all 8 palettes and all 288 mood combinations (#214)", () => {
    const violations: string[] = [];
    const whiteLab = hexToOklab("#FFFFFF");
    if (whiteLab === null) {
      throw new Error("Expected valid OKLab for #FFFFFF");
    }
    const validatePaletteBoundaries = (
      palette: ReturnType<typeof resolvePalette>,
      labelPrefix: string,
    ): void => {
      for (const swatch of palette.swatches) {
        const targetLab = hexToOklab(swatch.hex);
        if (targetLab === null) {
          violations.push(
            `${labelPrefix} ${swatch.name}: invalid target hex ${swatch.hex}`,
          );
          continue;
        }
        const catalogId = CATALOG_SWATCH_ID_BY_HEX.get(
          normalizeHex(swatch.hex),
        );
        const catalogSwatch =
          catalogId !== undefined
            ? CATALOG_SWATCH_BY_ID.get(catalogId)
            : undefined;
        const chips = resolveColorBoundarySwatches(
          swatch.hex,
          palette,
          catalogSwatch,
        );

        if (chips.length < 1 || chips.length > 2) {
          violations.push(
            `${labelPrefix} ${swatch.name} (${swatch.hex}): expected 1-2 chips, got ${chips.length}`,
          );
          continue;
        }

        const seenKinds = new Set<string>();
        const chipLabs: Array<{
          label: string;
          lab: NonNullable<ReturnType<typeof hexToOklab>>;
        }> = [];

        for (const chip of chips) {
          if (
            !HEX_SWATCH_PATTERN.test(chip.hex) ||
            chip.hex !== chip.hex.toUpperCase()
          ) {
            violations.push(
              `${labelPrefix} ${swatch.name}: chip ${chip.kind} has invalid/non-uppercase hex ${chip.hex}`,
            );
            continue;
          }
          if (
            chip.label.trim().length === 0 ||
            /#[0-9A-Fa-f]{3,6}/.test(chip.label)
          ) {
            violations.push(
              `${labelPrefix} ${swatch.name}: chip ${chip.kind} has invalid label "${chip.label}"`,
            );
          }
          if (seenKinds.has(chip.kind)) {
            violations.push(
              `${labelPrefix} ${swatch.name}: duplicate boundary kind ${chip.kind}`,
            );
          }
          seenKinds.add(chip.kind);

          const chipLab = hexToOklab(chip.hex);
          if (chipLab === null) {
            violations.push(
              `${labelPrefix} ${swatch.name}: chip ${chip.kind} failed OKLab conversion (${chip.hex})`,
            );
            continue;
          }
          const targetDistance = oklabDistance(targetLab, chipLab);
          if (targetDistance < 0.05) {
            violations.push(
              `${labelPrefix} ${swatch.name} -> ${chip.kind} (${chip.hex}): distance ${targetDistance.toFixed(4)} < 0.05`,
            );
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
              `${labelPrefix} ${swatch.name} -> ${chip.kind} (${chip.hex}): reversed/collapsed direction (dL=${dL.toFixed(4)}, db=${db.toFixed(4)}, dC=${(chipC - targetC).toFixed(4)})`,
            );
          }
          for (const other of palette.swatches) {
            if (normalizeHex(other.hex) === normalizeHex(swatch.hex)) {
              continue;
            }
            const otherLab = hexToOklab(other.hex);
            if (otherLab === null) {
              continue;
            }
            const collisionDistance = oklabDistance(chipLab, otherLab);
            if (collisionDistance < 0.035) {
              violations.push(
                `${labelPrefix} ${swatch.name} -> ${chip.kind} (${chip.hex}) collides with ${other.name} (${other.hex}) at ${collisionDistance.toFixed(4)} < 0.035`,
              );
            }
          }
          for (const existing of chipLabs) {
            const pairDistance = oklabDistance(chipLab, existing.lab);
            if (pairDistance < 0.035) {
              violations.push(
                `${labelPrefix} ${swatch.name}: chip ${chip.kind} (${chip.hex}) collides with sibling ${existing.label} at ${pairDistance.toFixed(4)} < 0.035`,
              );
            }
          }
          if (chip.severity !== "avoid" && chip.severity !== "caution") {
            violations.push(
              `${labelPrefix} ${swatch.name}: chip ${chip.kind} has invalid severity ${String(chip.severity)}`,
            );
          }
          if (
            chip.fallbackCue !== undefined &&
            (chip.fallbackCue.trim().length === 0 ||
              /#[0-9A-Fa-f]{3,6}/.test(chip.fallbackCue))
          ) {
            violations.push(
              `${labelPrefix} ${swatch.name}: chip ${chip.kind} has invalid fallbackCue "${chip.fallbackCue}"`,
            );
          }
          chipLabs.push({ label: chip.kind, lab: chipLab });
        }

        const hasStarkCaution = palette.contrastCautions.some(
          (entry) =>
            entry.swatchNames?.some(
              (name) => name === "White" || name === "Crisp White",
            ) === true ||
            entry.sampleHexes.some((hex) => normalizeHex(hex) === "#FFFFFF"),
        );
        const range = resolveColorAcceptableRange(swatch.hex, palette, chips);
        if (range === null) {
          violations.push(
            `${labelPrefix} ${swatch.name} (${swatch.hex}): expected acceptable range, got null`,
          );
          continue;
        }
        if (range.lighterHex === null || range.darkerHex === null) {
          violations.push(
            `${labelPrefix} ${swatch.name} (${swatch.hex}): expected both lighterHex and darkerHex, got ${JSON.stringify(range)}`,
          );
          continue;
        }
        const targetC = Math.hypot(targetLab.a, targetLab.b);
        for (const [sideName, sideHex] of [
          ["lighterHex", range.lighterHex],
          ["darkerHex", range.darkerHex],
        ] as const) {
          if (
            !HEX_SWATCH_PATTERN.test(sideHex) ||
            sideHex !== sideHex.toUpperCase()
          ) {
            violations.push(
              `${labelPrefix} ${swatch.name}: ${sideName} has invalid/non-uppercase hex ${sideHex}`,
            );
            continue;
          }
          if (sideHex === "#FFFFFF" && hasStarkCaution) {
            violations.push(
              `${labelPrefix} ${swatch.name}: ${sideName} hit #FFFFFF in stark-white-caution palette`,
            );
          }
          const sideLab = hexToOklab(sideHex);
          if (sideLab === null) {
            violations.push(
              `${labelPrefix} ${swatch.name}: ${sideName} failed OKLab conversion (${sideHex})`,
            );
            continue;
          }
          const actualDL =
            sideName === "lighterHex"
              ? sideLab.L - targetLab.L
              : targetLab.L - sideLab.L;
          if (actualDL < 0.015) {
            violations.push(
              `${labelPrefix} ${swatch.name}: ${sideName} (${sideHex}) has insufficient |dL|=${actualDL.toFixed(4)} < 0.015`,
            );
          }
          const sideC = Math.hypot(sideLab.a, sideLab.b);
          if (sideC > targetC + 0.005) {
            violations.push(
              `${labelPrefix} ${swatch.name}: ${sideName} (${sideHex}) inflated chroma (${sideC.toFixed(4)} > ${targetC.toFixed(4)} + 0.005)`,
            );
          }
          if (targetC - sideC > 0.015) {
            violations.push(
              `${labelPrefix} ${swatch.name}: ${sideName} (${sideHex}) lost chroma (${targetC.toFixed(4)} -> ${sideC.toFixed(4)}, loss=${(targetC - sideC).toFixed(4)} > 0.015)`,
            );
          }
          if (targetC < 0.03 && Math.abs(sideLab.b - targetLab.b) >= 0.01) {
            violations.push(
              `${labelPrefix} ${swatch.name}: ${sideName} (${sideHex}) drifted undertone b by ${(sideLab.b - targetLab.b).toFixed(4)}`,
            );
          }
          if (hasStarkCaution && normalizeHex(swatch.hex) !== "#FFFFFF") {
            const whiteDist = oklabDistance(sideLab, whiteLab);
            if (whiteDist < 0.025) {
              violations.push(
                `${labelPrefix} ${swatch.name}: ${sideName} (${sideHex}) too close to stark white (${whiteDist.toFixed(4)} < 0.025)`,
              );
            }
          }
          const distTarget = oklabDistance(sideLab, targetLab);
          for (const bound of chipLabs) {
            const distBound = oklabDistance(sideLab, bound.lab);
            if (!(distTarget < distBound) || distBound < 0.025) {
              violations.push(
                `${labelPrefix} ${swatch.name}: ${sideName} (${sideHex}) too close to ${bound.label} (distTarget=${distTarget.toFixed(4)}, distBound=${distBound.toFixed(4)})`,
              );
            }
          }
        }
      }
    };

    for (const palette of PALETTES) {
      validatePaletteBoundaries(palette, `base:${palette.id}`);
    }

    let combinations = 0;
    for (const paletteId of PALETTE_IDS) {
      for (const appetite of COLOR_APPETITES) {
        for (const vibrancy of PALETTE_VIBRANCIES) {
          for (const harmony of PALETTE_HARMONIES) {
            combinations += 1;
            validatePaletteBoundaries(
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

  it("pins issue #214 boundary expectations for dusty-blue, soft-white, and black", () => {
    const lightCool = getPalette("light-cool");
    const crispCool = getPalette("crisp-cool");

    const dustyBlueChips = resolveColorBoundarySwatches(
      SWATCH_CATALOG["dusty-blue"].hex,
      lightCool,
      SWATCH_CATALOG["dusty-blue"],
    );
    expect(dustyBlueChips).toHaveLength(2);
    const tooLightChip = dustyBlueChips.find(
      (chip) => chip.kind === "too-light",
    );
    expect(tooLightChip).toBeDefined();
    if (tooLightChip !== undefined) {
      const tooLightL = hexToOklch(tooLightChip.hex)?.L;
      expect(tooLightL).toBeGreaterThanOrEqual(0.8);
      expect(tooLightL).toBeLessThan(0.86);
    }
    expect(
      dustyBlueChips.some(
        (chip) => chip.kind === "too-bright" || chip.kind === "too-warm",
      ),
    ).toBe(true);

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

    const blackChips = resolveColorBoundarySwatches(
      SWATCH_CATALOG.black.hex,
      crispCool,
      SWATCH_CATALOG.black,
    );
    expect(blackChips.length).toBeGreaterThanOrEqual(1);
    expect(blackChips.some((chip) => chip.kind === "too-dark")).toBe(false);
  });

  it("tiers too-stark as caution only on finish-mitigated garments across all 8 palettes and 3 tracks", () => {
    const mitigatedTypes: readonly GarmentType[] = [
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
    const nonMitigatedTypes: readonly GarmentType[] = [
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

    for (const palette of PALETTES) {
      const hasStarkCaution = palette.contrastCautions.some(
        (entry) =>
          entry.swatchNames?.some(
            (name) => name === "White" || name === "Crisp White",
          ) === true ||
          entry.sampleHexes.some((hex) => normalizeHex(hex) === "#FFFFFF"),
      );
      const nearWhiteSwatch = palette.swatches.find((swatch) => {
        const lch = hexToOklch(swatch.hex);
        return lch !== null && lch.L >= 0.9 && lch.C < 0.03;
      });
      if (nearWhiteSwatch === undefined) {
        violations.push(`${palette.id}: missing near-white swatch`);
        continue;
      }
      const catalogId = CATALOG_SWATCH_ID_BY_HEX.get(
        normalizeHex(nearWhiteSwatch.hex),
      );
      const catalogSwatch =
        catalogId !== undefined
          ? CATALOG_SWATCH_BY_ID.get(catalogId)
          : undefined;
      for (const track of WARDROBE_TRACKS) {
        for (const garmentType of mitigatedTypes) {
          const chips = resolveColorBoundarySwatches(
            nearWhiteSwatch.hex,
            palette,
            catalogSwatch,
            { garmentType, track },
          );
          const stark = chips.find((chip) => chip.kind === "too-stark");
          if (hasStarkCaution) {
            if (
              stark === undefined ||
              stark.severity !== "caution" ||
              stark.fallbackCue === undefined
            ) {
              violations.push(
                `${palette.id}/${track}/${garmentType}: expected too-stark caution chip`,
              );
            }
          } else if (stark !== undefined) {
            violations.push(
              `${palette.id}/${track}/${garmentType}: unexpected too-stark chip without palette caution`,
            );
          }
          if (
            chips.some(
              (chip) => chip.kind !== "too-stark" && chip.severity !== "avoid",
            )
          ) {
            violations.push(
              `${palette.id}/${track}/${garmentType}: non-stark boundary must remain severity avoid`,
            );
          }
        }
        for (const garmentType of nonMitigatedTypes) {
          const chips = resolveColorBoundarySwatches(
            nearWhiteSwatch.hex,
            palette,
            catalogSwatch,
            { garmentType, track },
          );
          const stark = chips.find((chip) => chip.kind === "too-stark");
          if (hasStarkCaution) {
            if (
              stark === undefined ||
              stark.severity !== "avoid" ||
              stark.fallbackCue !== undefined
            ) {
              violations.push(
                `${palette.id}/${track}/${garmentType}: expected too-stark hard avoid chip`,
              );
            }
          } else if (stark !== undefined) {
            violations.push(
              `${palette.id}/${track}/${garmentType}: unexpected too-stark chip without palette caution`,
            );
          }
        }
      }
    }

    expect(violations, violations.join("\n")).toEqual([]);
  });

  it("keeps context-aware boundary invariants for away chinos and near crewneck-tee across 8 palettes and 3 tracks (#229)", () => {
    const violations: string[] = [];
    const STARK_ZONE_MIN_L = 0.9;
    const STARK_ZONE_MAX_C = 0.03;
    const NEAR_BLACK_ZONE_MAX_L = 0.24;
    const BLACK_CAUTION_MAX_L = 0.2;
    let combinations = 0;

    for (const paletteId of PALETTE_IDS) {
      for (const track of WARDROBE_TRACKS) {
        const palette = resolvePalette(paletteId, "balanced", undefined, track);
        const starkCaution = palette.contrastCautions.some(
          (entry) =>
            entry.swatchNames?.some(
              (name) => name === "White" || name === "Crisp White",
            ) === true ||
            entry.sampleHexes.some((hex) => normalizeHex(hex) === "#FFFFFF"),
        );
        const blackCaution = palette.contrastCautions.some((entry) =>
          entry.sampleHexes.some((hex) => {
            const lab = hexToOklab(hex);
            return lab !== null && lab.L <= BLACK_CAUTION_MAX_L;
          }),
        );
        const cautionAvoidLabs: NonNullable<ReturnType<typeof hexToOklab>>[] =
          [];
        for (const entry of [...palette.avoid, ...palette.contrastCautions]) {
          for (const hex of entry.sampleHexes) {
            const lab = hexToOklab(hex);
            if (lab !== null) {
              cautionAvoidLabs.push(lab);
            }
          }
        }
        // Near-face crewneck-tee: recomputed stark mitigation via the public
        // seam so the tier expectation stays independent of colorBoundaries.
        const crewneckMitigated =
          getGarmentGamutReductionConfig("crewneck-tee", track)
            .allowContrastCaution === true ||
          (evaluateRetailAvailability("crewneck-tee", "White", track) ===
            "canonical" &&
            getSwatchRackCueOverride(
              "white",
              getGarmentMaterialDomain("crewneck-tee", track),
            ) !== undefined);

        for (const swatch of palette.swatches) {
          const targetLab = hexToOklab(swatch.hex);
          if (targetLab === null) {
            violations.push(
              `${paletteId}/${track} ${swatch.name}: invalid hex ${swatch.hex}`,
            );
            continue;
          }
          const normalizedTarget = normalizeHex(swatch.hex);
          const catalogId = CATALOG_SWATCH_ID_BY_HEX.get(normalizedTarget);
          const catalogSwatch =
            catalogId !== undefined
              ? CATALOG_SWATCH_BY_ID.get(catalogId)
              : undefined;
          const paletteLabs: NonNullable<ReturnType<typeof hexToOklab>>[] = [];
          for (const other of palette.swatches) {
            if (normalizeHex(other.hex) === normalizedTarget) {
              continue;
            }
            const lab = hexToOklab(other.hex);
            if (lab !== null) {
              paletteLabs.push(lab);
            }
          }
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
          if (contextlessRange === null) {
            violations.push(
              `${paletteId}/${track} ${swatch.name}: contextless range null`,
            );
            continue;
          }

          combinations += 1;
          const awayChips = resolveColorBoundarySwatches(
            swatch.hex,
            palette,
            catalogSwatch,
            { garmentType: "chinos", track },
          );
          if (awayChips.length < 1 || awayChips.length > 2) {
            violations.push(
              `${paletteId}/${track} ${swatch.name}/chinos: expected 1-2 chips, got ${awayChips.length}`,
            );
            continue;
          }
          for (const chip of awayChips) {
            const lab = hexToOklab(chip.hex);
            if (lab === null) {
              violations.push(
                `${paletteId}/${track} ${swatch.name}/chinos: chip ${chip.hex} invalid`,
              );
              continue;
            }
            const chroma = Math.hypot(lab.a, lab.b);
            const fallbackTerritory = Math.abs(lab.L - targetLab.L) >= 0.3;
            if (
              chip.kind === "too-light" &&
              !(
                (lab.L >= STARK_ZONE_MIN_L &&
                  chroma < STARK_ZONE_MAX_C &&
                  starkCaution) ||
                fallbackTerritory
              )
            ) {
              violations.push(
                `${paletteId}/${track} ${swatch.name}/chinos: too-light ${chip.hex} outside stark clash zone`,
              );
            }
            if (
              chip.kind === "too-dark" &&
              !(
                (lab.L <= NEAR_BLACK_ZONE_MAX_L && blackCaution) ||
                fallbackTerritory
              )
            ) {
              violations.push(
                `${paletteId}/${track} ${swatch.name}/chinos: too-dark ${chip.hex} outside near-black clash zone`,
              );
            }
          }
          const awayRange = resolveColorAcceptableRange(
            swatch.hex,
            palette,
            awayChips,
            { garmentType: "chinos", track },
          );
          if (awayRange === null) {
            violations.push(
              `${paletteId}/${track} ${swatch.name}/chinos: range null`,
            );
            continue;
          }
          for (const side of ["lighterHex", "darkerHex"] as const) {
            const awayHex = awayRange[side];
            if (awayHex === null) {
              violations.push(
                `${paletteId}/${track} ${swatch.name}/chinos: ${side} null`,
              );
              continue;
            }
            const awayLab = hexToOklab(awayHex);
            if (awayLab === null) {
              violations.push(
                `${paletteId}/${track} ${swatch.name}/chinos: ${side} invalid`,
              );
              continue;
            }
            const actualDL = Math.abs(awayLab.L - targetLab.L);
            if (actualDL > 0.146) {
              violations.push(
                `${paletteId}/${track} ${swatch.name}/chinos: ${side} |dL| ${actualDL.toFixed(3)} > 0.14`,
              );
            }
            if (
              side === "lighterHex" &&
              actualDL > 0.05 + 1e-6 &&
              awayLab.L > 0.886
            ) {
              violations.push(
                `${paletteId}/${track} ${swatch.name}/chinos: widened lighter L ${awayLab.L.toFixed(3)} above ceiling`,
              );
            }
            if (actualDL > 0.05 + 1e-6) {
              for (const other of paletteLabs) {
                if (oklabDistance(awayLab, other) < 0.035) {
                  violations.push(
                    `${paletteId}/${track} ${swatch.name}/chinos: widened ${side} ${awayHex} collides with a palette swatch`,
                  );
                  break;
                }
              }
              for (const boundLab of cautionAvoidLabs) {
                if (oklabDistance(awayLab, boundLab) < 0.025) {
                  violations.push(
                    `${paletteId}/${track} ${swatch.name}/chinos: widened ${side} ${awayHex} too close to an avoid/caution sample`,
                  );
                  break;
                }
              }
            }
            const ctxHex = contextlessRange[side];
            if (ctxHex === null) {
              violations.push(
                `${paletteId}/${track} ${swatch.name}: contextless ${side} null`,
              );
              continue;
            }
            const ctxLab = hexToOklab(ctxHex);
            if (ctxLab === null) {
              continue;
            }
            if (actualDL < Math.abs(ctxLab.L - targetLab.L) - 1e-6) {
              const clearanceBinding =
                paletteLabs.some(
                  (other) => oklabDistance(ctxLab, other) < 0.035,
                ) ||
                cautionAvoidLabs.some(
                  (boundLab) => oklabDistance(ctxLab, boundLab) < 0.025,
                );
              if (!clearanceBinding) {
                violations.push(
                  `${paletteId}/${track} ${swatch.name}/chinos: ${side} narrowed below contextless without clearance attribution`,
                );
              }
            }
          }

          combinations += 1;
          const nearChips = resolveColorBoundarySwatches(
            swatch.hex,
            palette,
            catalogSwatch,
            { garmentType: "crewneck-tee", track },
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
            const expectedSeverity =
              chip.kind === "too-stark" && crewneckMitigated
                ? "caution"
                : "avoid";
            if (chip.severity !== expectedSeverity) {
              violations.push(
                `${paletteId}/${track} ${swatch.name}/crewneck-tee: ${chip.kind} severity ${chip.severity}, expected ${expectedSeverity}`,
              );
            }
            if (
              chip.severity === "caution" &&
              (chip.label !== "Stark · matte OK" ||
                (chip.fallbackCue !== undefined &&
                  /#[0-9A-Fa-f]{3,6}/.test(chip.fallbackCue)))
            ) {
              violations.push(
                `${paletteId}/${track} ${swatch.name}/crewneck-tee: malformed caution chip`,
              );
            }
          }
          const nearRange = resolveColorAcceptableRange(
            swatch.hex,
            palette,
            nearChips,
            { garmentType: "crewneck-tee", track },
          );
          if (
            JSON.stringify(nearRange) !== JSON.stringify(contextlessRange) ||
            JSON.stringify(nearRange) !==
              JSON.stringify(
                resolveColorAcceptableRange(swatch.hex, palette, nearChips),
              )
          ) {
            violations.push(
              `${paletteId}/${track} ${swatch.name}/crewneck-tee: range drift vs contextless/3-arg`,
            );
          }
        }
      }
    }

    expect(combinations).toBe(
      2 *
        PALETTE_IDS.reduce(
          (sum, paletteId) =>
            sum +
            WARDROBE_TRACKS.reduce(
              (trackSum, track) =>
                trackSum +
                resolvePalette(paletteId, "balanced", undefined, track).swatches
                  .length,
              0,
            ),
          0,
        ),
    );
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
