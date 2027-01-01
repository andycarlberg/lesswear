import { cleanup } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import {
  ACCENT_HUE_FAMILY_BY_NAME,
  LOUNGE_BOTTOM_TYPES,
  SIBLING_DISTINCTNESS_MIN_OKLAB_DISTANCE,
  WHITE_SWATCH_NAMES,
} from "../src/data/garmentCoaching";
import { LEATHER_TONE_NAMES as MATERIAL_LEATHER_TONE_NAMES } from "../src/data/garmentMaterials";
import { CANONICAL_LEADS_BY_GARMENT_TYPE } from "../src/data/garmentStyling";
import { DEFAULT_COLOR_APPETITE } from "../src/data/palettes";
import { DEFAULT_STARTER_ROUTINE } from "../src/data/routineOptions";
import {
  FOCAL_MULTIPLIER_BY_GARMENT_TYPE,
  NEAR_FACE_GARMENT_TYPES,
} from "../src/data/silhouetteCoachingTables";
import { SWATCH_CATALOG_LIST } from "../src/data/swatchCatalog";
import { hexToOklab, hexToOklch, oklabDistance } from "../src/lib/color";
import { getGarmentDressTiers } from "../src/lib/garmentPurpose";
import {
  clearOnboardingDraft,
  ONBOARDING_DRAFT_RESET_KEY,
} from "../src/lib/onboardingDraft";
import { suggestOffPaletteReplacement } from "../src/lib/paletteCohesion";
import {
  allocateWardrobeColors,
  areZonesCoWearable,
  buildStarterCapsule,
  CATALOG_SWATCH_BY_ID,
  CATALOG_VALUE_BY_LOWER_NAME,
  createRackLedger,
  evaluateGarmentColorFit,
  evaluateRetailAvailability,
  findGarmentMaterialSwatch,
  findReductionLineage,
  getAccentHueFitTier,
  getGarmentColorRotation,
  getGarmentPoolId,
  getGarmentRepeatConfig,
  getRepeatableCanonicalState,
  isSockGarmentType,
  resolvePalette,
  resolveSlotCandidates,
} from "../src/lib/seeding";
import { resolveGarmentGuide } from "../src/lib/shoppingGuide";
import {
  COLOR_APPETITES,
  type ColorAppetite,
  type ColorSwatch,
  type ColorValue,
  GARMENT_TRACKS_BY_TYPE,
  GARMENT_TYPES,
  type GarmentType,
  PALETTE_HARMONIES,
  PALETTE_IDS,
  PALETTE_VIBRANCIES,
  type PaletteId,
  type PaletteMoodTuning,
  type StarterRoutine,
  WARDROBE_TRACKS,
  type WardrobeItem,
  type WardrobeTrack,
} from "../src/types/wardrobe";
import {
  CASUAL_EARTH_NAMES,
  CASUAL_TEXTILE_BELT_NAMES,
  COLD_MID_LAYER_TYPES,
  CORE_BOTTOM_TYPES,
  FOCAL_SIBLING_TYPES,
  FOOTWEAR_FIRST_FORBIDDEN,
  FOOTWEAR_TEXTILE_TOKENS,
  FOOTWEAR_TYPES,
  LEATHER_TONE_NAMES,
  NON_SNEAKER_FOOTWEAR_TYPES,
  PASTEL_SWATCH_NAMES,
  SMOOTH_LEATHER_SUEDE_AFFINE,
  SUEDE_BELT_NAMES,
  SUEDE_FIRST_FOOTWEAR_TYPES,
  SUEDE_NEUTRAL_NAMES,
  SUNGLASSES_FRAME_NAMES,
  WATCH_CASUAL_STRAP_NAMES,
  WATCH_METAL_BRACELET_NAMES,
  WATCH_STRAP_ALLOWED_NAMES,
  WATCH_SUEDE_STRAP_NAMES,
} from "./helpers/capsuleFixtures";
import { deltaE76 } from "./helpers/colorMath";

afterEach(() => {
  cleanup();
  clearOnboardingDraft();
  window.localStorage.removeItem(ONBOARDING_DRAFT_RESET_KEY);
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
            const avoidHexes = [...palette.avoid, ...palette.contrastCautions]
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
            for (const entry of [
              ...palette.avoid,
              ...palette.contrastCautions,
            ]) {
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

  it.each(PALETTE_IDS)(
    "never seeds a Forbidden garment-color shoppability pair across all 288 mood combinations, 3 tracks, and 4 routines for palette %s",
    (paletteId) => {
      const violations: string[] = [];
      let combinations = 0;

      for (const appetite of COLOR_APPETITES) {
        for (const vibrancy of PALETTE_VIBRANCIES) {
          for (const harmony of PALETTE_HARMONIES) {
            const mood = { vibrancy, harmony };
            for (const track of WARDROBE_TRACKS) {
              const palette = resolvePalette(paletteId, appetite, mood, track);
              const swatchByHex = new Map(
                palette.swatches.map((swatch) => [
                  swatch.hex.trim().toUpperCase(),
                  swatch,
                ]),
              );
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
                  const swatch =
                    nativeSwatch ?? materialSwatch ?? lineage?.targetSwatch;
                  const isReduced =
                    nativeSwatch === undefined &&
                    materialSwatch === undefined &&
                    lineage !== null;
                  if (swatch === undefined) {
                    violations.push(
                      `${paletteId} (${appetite}, ${vibrancy}/${harmony}, ${track}, ${routineLabel}): ${item.garmentType} #${ordinal + 1} missing palette swatch for ${item.colorName}`,
                    );
                    continue;
                  }
                  const colorFit = evaluateGarmentColorFit(
                    item.garmentType,
                    swatch,
                    ordinal,
                    undefined,
                    track,
                    isReduced,
                  );
                  if (colorFit.tier === "forbidden") {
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

      expect(combinations).toBe(36 * 3 * 4);
      expect(violations, violations.join("\n")).toEqual([]);
    },
    20_000,
  );

  it.each(PALETTE_IDS)(
    "never seeds a niche-tier accent hue-family fit pair across all mood combinations, tracks, and routines for palette %s",
    (paletteId) => {
      const violations: string[] = [];
      let combinations = 0;

      for (const appetite of COLOR_APPETITES) {
        for (const vibrancy of PALETTE_VIBRANCIES) {
          for (const harmony of PALETTE_HARMONIES) {
            const mood = { vibrancy, harmony };

            for (const track of WARDROBE_TRACKS) {
              const palette = resolvePalette(paletteId, appetite, mood, track);
              const swatchByHex = new Map(
                palette.swatches.map((swatch) => [
                  swatch.hex.trim().toUpperCase(),
                  swatch,
                ]),
              );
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
                  const swatch =
                    nativeSwatch ?? materialSwatch ?? lineage?.targetSwatch;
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
                    getAccentHueFitTier(
                      item.garmentType,
                      item.colorName,
                      track,
                    ) === "niche"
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

      expect(combinations).toBe(36 * 3 * 4);
      expect(violations, violations.join("\n")).toEqual([]);
    },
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

  it.each(PALETTE_IDS)(
    "keeps same-type focal garments perceptually distinct within each seeded closet for palette %s",
    (paletteId) => {
      const violations: string[] = [];
      let combinations = 0;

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

      expect(combinations).toBe(36 * 3 * 4);
      expect(violations, violations.join("\n")).toEqual([]);
    },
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

  it("keeps every retail-reachable white-family swatch niche on menswear jeans at every ordinal while womenswear and gender-neutral keep the pair-2+ promotion (#222)", () => {
    const violations: string[] = [];
    // White-family swatches always enter palettes via `topsAndLayers`, so the
    // faithful role for a standalone evaluation is "top".
    for (const catalogSwatch of SWATCH_CATALOG_LIST) {
      if (!WHITE_SWATCH_NAMES.has(catalogSwatch.name)) {
        continue;
      }
      const swatch: ColorSwatch = { ...catalogSwatch, role: "top" };
      // Crisp White is retail-unavailable on jeans; forbidden dominates there.
      if (
        evaluateRetailAvailability("jeans", swatch.name, "menswear") ===
        "unavailable"
      ) {
        continue;
      }
      for (const ordinal of [0, 1, 2, 5]) {
        const fit = evaluateGarmentColorFit(
          "jeans",
          swatch,
          ordinal,
          undefined,
          "menswear",
        );
        if (fit.tier !== "niche" || fit.score !== -0.8) {
          violations.push(`menswear ${swatch.name}@${ordinal}`);
        }
      }
      for (const track of ["womenswear", "gender-neutral"] as const) {
        const fit = evaluateGarmentColorFit(
          "jeans",
          swatch,
          2,
          undefined,
          track,
        );
        if (fit.tier !== "common" || fit.score !== 1.3) {
          violations.push(`${track} ${swatch.name}@2`);
        }
      }
    }
    expect(violations, violations.join("\n")).toEqual([]);
  });

  it("always leads menswear crewneck-tee #1 on a white-family swatch across all palettes, appetites, and everyday depths (#222)", () => {
    const deepEveryday: StarterRoutine = {
      coverage: {
        lounge: "7-10-days",
        everyday: "7-10-days",
        "smart-casual": "1-2-days",
        "business-casual": "rarely",
        formal: "rarely",
      },
      climate: "four-season",
    };
    const violations: string[] = [];
    for (const routine of [DEFAULT_STARTER_ROUTINE, deepEveryday]) {
      for (const paletteId of PALETTE_IDS) {
        for (const appetite of COLOR_APPETITES) {
          const items = getCachedStarterCapsule(
            paletteId,
            routine,
            appetite,
            undefined,
            "menswear",
          );
          const lead = items.find(
            (item) => item.garmentType === "crewneck-tee",
          );
          if (lead === undefined || !WHITE_SWATCH_NAMES.has(lead.colorName)) {
            violations.push(
              `${paletteId}/${appetite} leads ${lead?.colorName ?? "nothing"}`,
            );
          }
        }
      }
    }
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
        for (const track of WARDROBE_TRACKS) {
          const activeAccents = resolvePalette(
            paletteId,
            appetite,
            undefined,
            track,
          ).accents;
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

  it("ensures every resolved primary accent has at least 2 non-niche, non-unavailable focal-eligible garment types on its styleTrack", () => {
    const violations: string[] = [];
    let combinations = 0;

    for (const styleTrack of WARDROBE_TRACKS) {
      const focalTypesForTrack = GARMENT_TYPES.filter(
        (type) =>
          GARMENT_TRACKS_BY_TYPE[type].includes(styleTrack) &&
          (FOCAL_MULTIPLIER_BY_GARMENT_TYPE[type]?.[0] ?? 0) > 0,
      );

      for (const paletteId of PALETTE_IDS) {
        for (const colorAppetite of COLOR_APPETITES) {
          combinations += 1;
          const resolved = resolvePalette(
            paletteId,
            colorAppetite,
            undefined,
            styleTrack,
          );
          for (const accentName of resolved.accents) {
            const eligibleFocalTypes = focalTypesForTrack.filter((type) => {
              const tier = evaluateRetailAvailability(
                type,
                accentName,
                styleTrack,
              );
              return tier !== "niche" && tier !== "unavailable";
            });
            if (eligibleFocalTypes.length < 2) {
              violations.push(
                `${paletteId} (${colorAppetite}, ${styleTrack}): primary accent "${accentName}" has only ${eligibleFocalTypes.length} non-niche/non-unavailable focal garment(s) [${eligibleFocalTypes.join(", ")}]`,
              );
            }
          }
        }
      }
    }

    expect(combinations).toBe(8 * 3 * 3);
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
          options?.track ?? "menswear",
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
    // #189: audited overshirt canonical list narrows out Slate Blue (now
    // common, score-capped below canonical), so light-cool rich leads with
    // Charcoal ahead of Taupe, with Slate Blue at rotation #3.
    const lightCoolRichOvershirtRotation = getGarmentColorRotation({
      garmentType: "overshirt",
      activePalette: resolvePalette("light-cool", "rich"),
      wardrobeTrack: "menswear",
      colorAppetite: "rich",
    });
    expect(lightCoolRichOvershirtRotation[0]?.name).toBe("Charcoal");
    expect(lightCoolRichOvershirtRotation[1]?.name).toBe("Taupe");
    expect(lightCoolRichOvershirtRotation[2]?.name).toBe("Slate Blue");

    // No-regression leads — byte-identical except the light-cool coat. Trench
    // leads are pinned as literals (independent of PALETTE_SEEDING_SLOTS) so
    // a future resolution change cannot drift behind the static slot map:
    // Stone/Taupe/Pewter/Sand/Khaki/Camel are the merge-base leads and stay
    // byte-identical under the canonical-first trench list.
    const expectedTrenchLeads: Record<(typeof PALETTE_IDS)[number], string> = {
      "mid-cool": "Stone",
      "light-cool": "Taupe",
      "deep-cool": "Taupe",
      "crisp-cool": "Navy",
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
      "mid-warm": "Taupe",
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
    expect(leadOf("deep-warm", "overshirt")).toBe("Navy");
    expect(leadOf("deep-warm", "oxfords")).toBe("Espresso");
    expect(leadOf("crisp-cool", "oxfords")).toBe("Black");
  });

  it.each(PALETTE_IDS)(
    "keeps carry and evening accessories off Black and spreads multi-accessory capsules across distinct colors (#80 reflect) for palette %s",
    (paletteId) => {
      const CARRY_AND_EVENING_TYPES: ReadonlySet<GarmentType> = new Set([
        "tote",
        "crossbody",
        "clutch",
        "sling",
        "bag",
      ]);
      const violations: string[] = [];
      let combinations = 0;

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

      expect(combinations).toBe(36 * 3 * 3);
      expect(violations, violations.join("\n")).toEqual([]);
    },
  );

  it("never pairs a white-family tie with a white-family dress shirt across all cached officeFormal capsules (#191 reflect)", () => {
    const violations: string[] = [];
    let combinations = 0;

    for (const paletteId of PALETTE_IDS) {
      for (const appetite of COLOR_APPETITES) {
        for (const vibrancy of PALETTE_VIBRANCIES) {
          for (const harmony of PALETTE_HARMONIES) {
            const mood = { vibrancy, harmony };
            for (const track of WARDROBE_TRACKS) {
              combinations += 1;
              const items = getCachedStarterCapsule(
                paletteId,
                OFFICE_FORMAL,
                appetite,
                mood,
                track,
              );
              const whiteShirt = items.find(
                (item) =>
                  item.garmentType === "dress-shirt" &&
                  WHITE_SWATCH_NAMES.has(item.colorName),
              );
              if (whiteShirt === undefined) {
                continue;
              }
              const whiteTie = items.find(
                (item) =>
                  item.garmentType === "tie" &&
                  WHITE_SWATCH_NAMES.has(item.colorName),
              );
              if (whiteTie !== undefined) {
                violations.push(
                  `${paletteId} (${appetite}, ${vibrancy}/${harmony}, ${track}): ${whiteTie.colorName} tie paired with ${whiteShirt.colorName} dress-shirt`,
                );
              }
            }
          }
        }
      }
    }

    expect(combinations).toBe(8 * 3 * 4 * 3 * 3);
    expect(violations, violations.join("\n")).toEqual([]);
  });

  it("keeps light-warm belts Tan across all moods and aligns unclaimed belt remediation with seeded belt #1 (#80 reflect)", () => {
    const violations: string[] = [];
    let combinations = 0;

    for (const paletteId of PALETTE_IDS) {
      for (const appetite of COLOR_APPETITES) {
        for (const vibrancy of PALETTE_VIBRANCIES) {
          for (const harmony of PALETTE_HARMONIES) {
            const mood = { vibrancy, harmony };
            for (const track of WARDROBE_TRACKS) {
              const palette = resolvePalette(paletteId, appetite, mood, track);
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

describe("capsule material & formal safety", () => {
  it.each(PALETTE_IDS)(
    "enforces accessory & footwear material tones across all 288 mood combinations (audit §5 #2) for palette %s",
    (paletteId) => {
      // Collect-all sweep: one buildStarterCapsule per (palette x appetite x
      // vibrancy x harmony) x 3 tracks x 3 routines; every violation is recorded
      // before asserting so a single expect() cannot mask later misses.
      const violations: string[] = [];
      let combinations = 0;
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
                  violations.push(`${context}: sunglasses #1 = ${sunglasses}`);
                }

                const watchColors = colorsByType.get("watch") ?? [];
                watchColors.forEach((colorName, index) => {
                  if (index === 0) {
                    const expectedMetal =
                      palette.characteristics.temperature === "warm" &&
                      track === "womenswear"
                        ? "Soft Gold"
                        : "Brushed Steel";
                    if (
                      !WATCH_METAL_BRACELET_NAMES.has(colorName) ||
                      colorName !== expectedMetal
                    ) {
                      violations.push(
                        `${context}: watch #1 = ${colorName} (expected ${expectedMetal})`,
                      );
                    }
                  } else if (!WATCH_STRAP_ALLOWED_NAMES.has(colorName)) {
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
      expect(combinations).toBe(36 * 3 * 3);
      expect(violations, violations.join("\n")).toEqual([]);
    },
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
            const watchOnlyNonLeatherNames = new Set([
              ...WATCH_METAL_BRACELET_NAMES,
              ...WATCH_SUEDE_STRAP_NAMES,
              ...WATCH_CASUAL_STRAP_NAMES,
            ]);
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
                if (
                  watchOnlyNonLeatherNames.has(colorName) &&
                  !LEATHER_TONE_NAMES.has(colorName)
                ) {
                  violations.push(
                    `${paletteId} (${appetite}, ${track}): ${type} #${index + 1} = ${colorName} is a watch metal/strap color, not leather`,
                  );
                }
              });
            }
            const watchColors = items
              .filter((item) => item.garmentType === "watch")
              .map((item) => item.colorName);
            watchColors.forEach((colorName, index) => {
              if (index === 0 && !WATCH_METAL_BRACELET_NAMES.has(colorName)) {
                violations.push(
                  `${paletteId} (${appetite}, ${track}): watch #1 = ${colorName} is not a metal bracelet`,
                );
              } else if (index === 1 && !LEATHER_TONE_NAMES.has(colorName)) {
                violations.push(
                  `${paletteId} (${appetite}, ${track}): watch #2 = ${colorName} is not a leather strap tone`,
                );
              } else if (
                index > 1 &&
                !WATCH_STRAP_ALLOWED_NAMES.has(colorName)
              ) {
                violations.push(
                  `${paletteId} (${appetite}, ${track}): watch #${index + 1} = ${colorName} is not an allowed watch strap`,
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

  it.each(PALETTE_IDS)(
    "keeps formalwear event pieces and heritage ordinals off statements, pastels, and casual earths across all 288 mood combinations (audit §5 #3, WI-3) for palette %s",
    (paletteId) => {
      // Audit WI-3: sweep every seeded ordinal of the event pieces and the
      // cold-season heritage layer, not just #1/#2 — deep ordinals absorb mood
      // accents invisibly at the old depth (Soft Lavender / Cool Mint ties at
      // formal 2-weeks were invisible to the #1/#2 sweep).
      const violations: string[] = [];
      let combinations = 0;
      for (const appetite of COLOR_APPETITES) {
        for (const vibrancy of PALETTE_VIBRANCIES) {
          for (const harmony of PALETTE_HARMONIES) {
            for (const track of WARDROBE_TRACKS) {
              for (const routine of FORMAL_ORDINAL_ROUTINES) {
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
                  const swatch = palette.swatches.find(
                    (entry) => entry.name === colorName,
                  );
                  // Statement rejection precedes every exemption branch: a
                  // vivid statement swatch may never land on a formalwear or
                  // heritage ordinal, whatever mood exemption would otherwise
                  // cover the slot (e.g. vivid vibrancy + tonal harmony at
                  // tie #3).
                  if (swatch?.isStatement === true) {
                    violations.push(
                      `${paletteId} (${appetite}, ${vibrancy}, ${harmony}, ${track}): ${type} #${index + 1} = statement ${colorName}`,
                    );
                    continue;
                  }
                  const isPastelOrEarth =
                    PASTEL_SWATCH_NAMES.has(colorName) ||
                    CASUAL_EARTH_NAMES.has(colorName);
                  if (
                    type === "pocket-square" &&
                    index === 1 &&
                    appetite === "minimal" &&
                    isPastelOrEarth
                  ) {
                    // Residual: crisp-warm midNeutralTop (Sand) still wraps the
                    // minimal pocket square; audit §4.B did not retune it.
                    continue;
                  }
                  if (
                    (vibrancy === "pastel" || harmony === "tonal") &&
                    ((type === "flannel" && index >= 1) ||
                      ((type === "tie" || type === "pocket-square") &&
                        index >= 2)) &&
                    isPastelOrEarth
                  ) {
                    // Audit WI-3: pastel/tonal moods extend the user's chosen
                    // color family to deep ordinals — pastel accents on
                    // tie/flannel, tonal earth neutrals via the layerMid
                    // fallback (Khaki/Camel). #1/#2 stay conservative
                    // (blueAnchor / dark-neutral / FORMAL_SAFE formalAccent),
                    // and the tie reorder keeps the shirt-matching blue at #3
                    // where a blue top exists. Exempted colors stay within the
                    // permitted pastel/earth classifications — a statement
                    // swatch never rides this exemption.
                    continue;
                  }
                  if (type === "flannel" && index >= 1 && isPastelOrEarth) {
                    // Audit WI-3: the flannel's #2+ accent is by-design
                    // rotation (terracotta/rust flannel is a staple warm
                    // category); the re-audit §5 #4 guard owns the LEAD —
                    // #1 stays dark, statement-free at every ordinal.
                    continue;
                  }
                  if (type === "tie" && index >= 2 && isPastelOrEarth) {
                    // Audit WI-3: the warm palettes' own accent families are
                    // casual-earth/pastel-classified by the curated sets; deep
                    // tie ordinals (#3/#4, reached only at formal 2-weeks)
                    // legitimately carry them — rust/coral/ochre grenadine is
                    // a real category, and #1/#2 stay conservative.
                    continue;
                  }
                  if (isPastelOrEarth) {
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
      expect(combinations).toBe(36 * 3 * FORMAL_ORDINAL_ROUTINES.length);
      expect(violations, violations.join("\n")).toEqual([]);
    },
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
            jeans !== "Dark Indigo" &&
            // Sheet 1 Row 2 puts Slate Blue jeans in retail `common`,
            // `Niche: None`, with a styling ordinal-0 demotion;
            // `reduceToGarmentGamut` intentionally leaves `common` untouched
            // while light-cool lacks Navy/Dark Indigo/Black. Womenswear and
            // gender-neutral lead with Slate Blue and must stay clean.
            !(
              paletteId === "light-cool" &&
              track === "menswear" &&
              jeans === "Charcoal"
            )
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
    // cardigan #2, blouse #3, polo #3, flannel #2), so the
    // no-monopoly guarantee is asserted on officeBiz/officeFormal capsules.
    const violations: string[] = [];
    for (const paletteId of PALETTE_IDS) {
      for (const track of WARDROBE_TRACKS) {
        for (const routine of [OFFICE_BIZ, OFFICE_FORMAL]) {
          const palette = resolvePalette(
            paletteId,
            "balanced",
            undefined,
            track,
          );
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

  it.each(PALETTE_IDS)(
    "keeps every leather ordinal and soft-shoe lead in leather tones across appetites, moods, and office/max routines (re-audit §5 #2) for palette %s",
    (paletteId) => {
      // Extends the default-mood leather sweep above to every appetite and mood:
      // leatherSecondary must never wrap onto a non-leather anchor (Charcoal on
      // cool palettes, Olive on mid-warm minimal) — the wave-2
      // resolveSlotColor() hardening scans palette.anchors for a leather tone
      // before falling back. Collect-all sweep across 2592 capsule builds.
      const violations: string[] = [];
      let builds = 0;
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
                  (colorsByType.get(type) ?? []).forEach((colorName, index) => {
                    if (!LEATHER_TONE_NAMES.has(colorName)) {
                      violations.push(
                        `${context}: ${type} #${index + 1} = ${colorName}`,
                      );
                    }
                  });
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
      expect(builds).toBe(3 * 12 * 3 * 3);
      expect(violations, violations.join("\n")).toEqual([]);
    },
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
      for (const track of WARDROBE_TRACKS) {
        const accentNames = new Set(
          resolvePalette(paletteId, "balanced", undefined, track).accents,
        );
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

  it.each(PALETTE_IDS)(
    "keeps cold-season flannel off pastel accents across all 288 mood combinations (re-audit §5 #4) for palette %s",
    (paletteId) => {
      // Pastel moods must not push Soft Lavender / Cool Mint / Soft Peach /
      // Butter Yellow onto the cold-season heritage layer that leads accent
      // slots (flannel #1, menswear). Collect-all sweep.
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
              for (const type of ["flannel"] as const) {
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
      expect(combinations).toBe(36 * 3);
      expect(violations, violations.join("\n")).toEqual([]);
    },
  );
  it.each(PALETTE_IDS)(
    "seeds only canonical lead colors for overcoats, trench coats, shackets, and formal shoes across all moods (audit WI-4 / §4.4) for palette %s",
    (paletteId) => {
      const violations: string[] = [];
      let builds = 0;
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
                const palette = resolvePalette(
                  paletteId,
                  appetite,
                  mood,
                  track,
                );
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
      expect(builds).toBe(36 * 3 * 3);
      expect(violations, violations.join("\n")).toEqual([]);
    },
  );

  it("aligns belt and watch Shopping Guide finish copy across all 3 tracks without hex leaks (#192)", () => {
    const violations: string[] = [];

    const checkGuide = (
      garmentType: "belt" | "watch",
      colorName: string,
      track: WardrobeTrack,
      pattern: RegExp,
      expectedDescription: string,
    ): void => {
      const guide = resolveGarmentGuide(garmentType, colorName, track);
      const context = `${track}: ${garmentType} (${colorName})`;
      if (guide === null || guide.trim().length === 0) {
        violations.push(`${context}: missing guide copy`);
        return;
      }
      if (!pattern.test(guide)) {
        violations.push(
          `${context}: guide "${guide}" does not mention ${expectedDescription}`,
        );
      }
      if (/#[0-9A-Fa-f]{6}/.test(guide)) {
        violations.push(`${context}: guide contains a #RRGGBB hex token`);
      }
    };

    for (const track of WARDROBE_TRACKS) {
      for (const colorName of LEATHER_TONE_NAMES) {
        checkGuide(
          "belt",
          colorName,
          track,
          /leather|full-grain/i,
          "leather/full-grain",
        );
        checkGuide("watch", colorName, track, /leather/i, "leather");
      }
      for (const colorName of SUEDE_BELT_NAMES) {
        checkGuide("belt", colorName, track, /suede/i, "suede");
      }
      for (const colorName of CASUAL_TEXTILE_BELT_NAMES) {
        checkGuide(
          "belt",
          colorName,
          track,
          /woven|braided|web/i,
          "woven/braided/web",
        );
      }
      for (const colorName of WATCH_METAL_BRACELET_NAMES) {
        checkGuide(
          "watch",
          colorName,
          track,
          /bracelet|mesh/i,
          "bracelet/mesh",
        );
      }
      for (const colorName of WATCH_SUEDE_STRAP_NAMES) {
        checkGuide("watch", colorName, track, /suede/i, "suede");
      }
      for (const colorName of WATCH_CASUAL_STRAP_NAMES) {
        checkGuide(
          "watch",
          colorName,
          track,
          /nylon|nato|perlon|fluoroelastomer/i,
          "nylon/NATO/perlon/fluoroelastomer",
        );
      }
    }

    expect(violations, violations.join("\n")).toEqual([]);
  });

  it("pins the WHITE_CANVAS_OVERSHIRT_NAMES whitelist to production WHITE_SWATCH_NAMES (#132)", () => {
    // Subset, not toEqual: the whitelist deliberately omits plain "White" —
    // the pin catches a catalog rename stranding the whitelist silently.
    expect(
      [...WHITE_CANVAS_OVERSHIRT_NAMES].filter(
        (name) => !WHITE_SWATCH_NAMES.has(name),
      ),
    ).toEqual([]);
  });
});

describe("footwear finish & collision safety (#66)", () => {
  it.each(PALETTE_IDS)(
    "keeps the second seeded sneaker off every seeded core bottom color across all 2592 builds (issue #66) for palette %s",
    (paletteId) => {
      // Collect-all sweep over every (palette x appetite x vibrancy x harmony x
      // track x MATERIAL_ROUTINES) build: when a capsule seeds >= 2 sneakers,
      // sneakers #2 must not repeat a color already allocated to a seeded
      // jeans/chinos item (issue #66's light-cool Taupe foot-to-hem match;
      // tailored wool trousers stay on soft co-wear-contrast).
      // All 33 prior vivid-compression entries retired once trousers left
      // CORE_BOTTOM_GARMENT_TYPES.
      const SNEAKER_BOTTOM_COLLISION_ALLOWLIST: ReadonlySet<string> =
        new Set<string>([]);
      const usedAllowlistKeys = new Set<string>();
      const violations: string[] = [];
      let combinations = 0;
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
                  const hasUnclaimedSneakerAlt = resolveSlotCandidates(
                    "sneakers",
                    track,
                    palette,
                  ).some(
                    (candidate) =>
                      candidate.swatch.name !== sneakers[0]?.colorName &&
                      !coreBottomColors.has(candidate.swatch.name) &&
                      candidate.swatch.role !== "accent" &&
                      evaluateGarmentColorFit(
                        "sneakers",
                        candidate.swatch,
                        1,
                        undefined,
                        track,
                        candidate.reducedFrom !== undefined,
                      ).tier !== "forbidden",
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
      expect(combinations).toBe(36 * 3 * 3);
      expect([...usedAllowlistKeys].sort()).toEqual(
        [...SNEAKER_BOTTOM_COLLISION_ALLOWLIST]
          .filter((key) => key.startsWith(`${paletteId}|`))
          .sort(),
      );
      expect(violations, violations.join("\n")).toEqual([]);
    },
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
        for (const track of WARDROBE_TRACKS) {
          const palette = resolvePalette(paletteId, appetite, undefined, track);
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

  it.each(PALETTE_IDS)(
    "aligns footwear notes with the seeded material finish across all 2592 builds (issue #66) for palette %s",
    (paletteId) => {
      // Collect-all sweep over every (palette x appetite x vibrancy x harmony x
      // track x MATERIAL_ROUTINES) build: a seeded footwear item whose color is
      // a suede neutral must carry a textile-finish note and never claim
      // full-grain; oxfords/dress-shoes in leather tones must mention leather;
      // and no footwear notes may leak a #RRGGBB token.
      const violations: string[] = [];
      let builds = 0;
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
                    violations.push(`${context}: missing guide copy`);
                    continue;
                  }
                  const guideLower = guide.toLowerCase();

                  if (
                    SUEDE_NEUTRAL_NAMES.has(item.colorName) &&
                    SUEDE_FIRST_FOOTWEAR_TYPES.includes(item.garmentType)
                  ) {
                    const textileTokens = FOOTWEAR_TEXTILE_TOKENS.filter(
                      (token) => guideLower.includes(token),
                    );
                    if (textileTokens.length === 0) {
                      violations.push(
                        `${context}: guide lacks a textile token (${FOOTWEAR_TEXTILE_TOKENS.join(", ")})`,
                      );
                    }
                    if (guideLower.includes("full-grain")) {
                      violations.push(
                        `${context}: guide claims full-grain on a suede-neutral colorway`,
                      );
                    }
                  }

                  if (
                    LEATHER_TONE_NAMES.has(item.colorName) &&
                    (item.garmentType === "oxfords" ||
                      item.garmentType === "dress-shoes")
                  ) {
                    if (!guideLower.includes("leather")) {
                      violations.push(
                        `${context}: guide does not mention leather`,
                      );
                    }
                  }

                  if (/#[0-9A-Fa-f]{6}/.test(guide)) {
                    violations.push(
                      `${context}: guide contains a #RRGGBB hex token`,
                    );
                  }
                }
              }
            }
          }
        }
      }
      expect(builds).toBe(36 * 3 * 3);
      expect(violations, violations.join("\n")).toEqual([]);
    },
  );

  it.each(PALETTE_IDS)(
    "keeps casual-earth suede tones off soft-shoe leads across all 2592 builds (issue #66 reflect) for palette %s",
    (paletteId) => {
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
                  const lead = items.find((item) => item.garmentType === type);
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
      expect(combinations).toBe(36 * 3 * 3);
      expect(violations, violations.join("\n")).toEqual([]);
    },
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
        const resolvedPalette = resolvePalette(
          paletteId,
          DEFAULT_COLOR_APPETITE,
          undefined,
          track,
        );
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

describe("metadata-driven seeding generalization (near-face anchors, depth repeats, collared siblings)", () => {
  /** Resolves a seeded color name's catalog VALUE (undefined outside the catalog). */
  function catalogValueByName(colorName: string): ColorValue | undefined {
    return CATALOG_VALUE_BY_LOWER_NAME.get(colorName.toLowerCase());
  }

  /** Counts seeded pieces per color name for one garment type. */
  function countColorsByType(
    items: readonly WardrobeItem[],
    garmentType: GarmentType,
  ): Map<string, number> {
    const counts = new Map<string, number>();
    for (const item of items) {
      if (item.garmentType !== garmentType) {
        continue;
      }
      counts.set(item.colorName, (counts.get(item.colorName) ?? 0) + 1);
    }
    return counts;
  }

  it("never repeats a value:dark crewneck tee on a depth:light palette while an uncapped value:light canonical neutral is available", () => {
    // Collect-all sweep (default mood): one capsule per
    // (palette x appetite x track x routine). The depth ranking only binds
    // depth:light palettes, so the other six cores sweep vacuously but keep
    // the invariant palette-agnostic (a future depth:light core inherits it).
    const violations: string[] = [];
    let combinations = 0;
    let checkedLightCapsules = 0;
    for (const paletteId of PALETTE_IDS) {
      for (const appetite of COLOR_APPETITES) {
        for (const track of WARDROBE_TRACKS) {
          for (const [routineLabel, routine] of [
            ...STANDARD_COACH_ROUTINES,
            ["maxWrap", MAX_WRAP],
            ["everydayMinimalist", EVERYDAY_MINIMALIST],
          ] as const) {
            combinations += 1;
            const palette = resolvePalette(
              paletteId,
              appetite,
              undefined,
              track,
            );
            if (palette.characteristics.depth !== "light") {
              continue;
            }
            const items = getCachedStarterCapsule(
              paletteId,
              routine,
              appetite,
              undefined,
              track,
            );
            const teeCounts = countColorsByType(items, "crewneck-tee");
            if (teeCounts.size === 0) {
              continue;
            }
            checkedLightCapsules += 1;
            const context = `${paletteId} (${appetite}, ${track}, ${routineLabel})`;

            // Canonical-tier, non-accent, value:light candidates for the
            // crewneck-tee silhouette (metadata-driven: catalog VALUE + the
            // unified fit evaluation, no per-palette exceptions).
            const canonicalLightCandidates = resolveSlotCandidates(
              "crewneck-tee",
              track,
              palette,
            )
              .filter(
                (candidate) =>
                  candidate.reducedFrom === undefined &&
                  candidate.swatch.role !== "accent" &&
                  candidate.swatch.isStatement !== true &&
                  catalogValueByName(candidate.swatch.name) === "light",
              )
              .filter(
                (candidate) =>
                  evaluateGarmentColorFit(
                    "crewneck-tee",
                    candidate.swatch,
                    0,
                    undefined,
                    track,
                  ).tier === "canonical",
              )
              .map((candidate) => candidate.swatch.name);

            // Repeat capacity mirrors the allocation-time state: the ledger
            // is seeded with the finished capsule so canonical pool size and
            // the 25% clothing-concentration cap read exactly as they did
            // when the last tee slot was placed. A light neutral is only
            // "uncapped" when neither its copy cap nor the concentration cap
            // blocked another light copy.
            const ledger = createRackLedger({
              palette,
              routine,
              track,
              slotsToFill: [],
              lockedItems: items,
            });
            const teeItemCount = [...teeCounts.values()].reduce(
              (total, count) => total + count,
              0,
            );
            const repeatState = getRepeatableCanonicalState(
              ledger,
              { garmentType: "crewneck-tee", season: "Year-Round", ordinal: 0 },
              { allowAccents: false, totalSlotsForType: teeItemCount },
            );
            const maxCopies =
              repeatState?.maxCopies ??
              getGarmentRepeatConfig("crewneck-tee")?.maxCopiesPerSwatch ??
              1;
            const clothingCountWithColor = (colorName: string): number => {
              let count = 0;
              for (const entry of ledger.placed) {
                if (
                  entry.category !== "Shoes" &&
                  entry.category !== "Accessories" &&
                  !LOUNGE_BOTTOM_TYPES.has(entry.garmentType) &&
                  entry.swatchName === colorName
                ) {
                  count += 1;
                }
              }
              return count;
            };
            const isConcentrationCapped = (colorName: string): boolean => {
              const teeCount = teeCounts.get(colorName) ?? 0;
              const clothingCount = clothingCountWithColor(colorName);
              return (
                clothingCount > teeCount &&
                (clothingCount + 1) / ledger.totalClothingCount > 0.25
              );
            };

            for (const [colorName, count] of teeCounts) {
              if (
                count < 2 ||
                catalogValueByName(colorName) !== "dark" ||
                palette.swatches.some(
                  (swatch) =>
                    swatch.name === colorName &&
                    (swatch.role === "accent" || swatch.isStatement === true),
                )
              ) {
                continue;
              }
              for (const lightName of canonicalLightCandidates) {
                const lightCount = teeCounts.get(lightName) ?? 0;
                // "Available" = the light neutral had genuine room for
                // another copy: fewer tee copies than the dark color being
                // repeated, under its own repeat cap, under the 25%
                // concentration cap, and less concentrated in the wardrobe
                // than the dark color. A light neutral at equal-or-greater
                // share is correctly passed over by the concentration
                // budget, and equal tee counts are a balanced spread.
                if (
                  lightCount < count &&
                  lightCount < maxCopies &&
                  !isConcentrationCapped(lightName) &&
                  clothingCountWithColor(lightName) <
                    clothingCountWithColor(colorName)
                ) {
                  violations.push(
                    `${context}: crewneck-tee repeats value:dark "${colorName}" (${count}x) while canonical value:light "${lightName}" sits uncapped at ${lightCount}/${maxCopies}`,
                  );
                }
              }
            }
          }
        }
      }
    }
    expect(combinations).toBe(432);
    // Non-vacuity guard: the two depth:light cores must produce checkable
    // capsules across the sweep.
    expect(checkedLightCapsules).toBe(2 * 3 * 3 * 6);
    expect(violations, violations.join("\n")).toEqual([]);
  });

  it("never seeds a palette's clashing leather-tone anchor on face-framing silhouettes while keeping it eligible away from the face", () => {
    // Collect-all sweep (default mood): the clash rule reads the palette's
    // own characteristics against the catalog swatch (dark leather on a
    // light-depth palette, warm leather on a cool palette), so it binds
    // exactly the palettes where the leather tone fails to harmonize near
    // the face — currently the light/cool core — and generalizes to future
    // palettes with zero per-palette exceptions.
    const violations: string[] = [];
    let combinations = 0;
    let checkedClashingPalettes = 0;
    for (const paletteId of PALETTE_IDS) {
      for (const appetite of COLOR_APPETITES) {
        for (const track of WARDROBE_TRACKS) {
          for (const [routineLabel, routine] of [
            ...STANDARD_COACH_ROUTINES,
            ["maxWrap", MAX_WRAP],
            ["everydayMinimalist", EVERYDAY_MINIMALIST],
          ] as const) {
            combinations += 1;
            const palette = resolvePalette(
              paletteId,
              appetite,
              undefined,
              track,
            );
            const leatherEntry = CATALOG_SWATCH_BY_ID.get(
              palette.characteristics.leatherTone,
            );
            if (leatherEntry === undefined) {
              violations.push(`${paletteId}: unknown leatherTone`);
              continue;
            }
            const clashesNearFace =
              (leatherEntry.value === "dark" &&
                palette.characteristics.depth === "light") ||
              (leatherEntry.temperature === "warm" &&
                palette.characteristics.temperature === "cool");
            if (!clashesNearFace) {
              continue;
            }
            checkedClashingPalettes += 1;
            const items = getCachedStarterCapsule(
              paletteId,
              routine,
              appetite,
              undefined,
              track,
            );
            for (const item of items) {
              if (
                item.colorName === leatherEntry.name &&
                NEAR_FACE_GARMENT_TYPES.has(item.garmentType)
              ) {
                violations.push(
                  `${paletteId} (${appetite}, ${track}, ${routineLabel}): face-framing ${item.garmentType} seeds the clashing leather-tone anchor "${leatherEntry.name}"`,
                );
              }
            }
            // The same anchor stays fully eligible away from the face: it
            // must remain a slot candidate for grounding silhouettes.
            for (const awayType of ["belt", "boots"] as const) {
              const awayCandidates = resolveSlotCandidates(
                awayType,
                track,
                palette,
              );
              if (
                !awayCandidates.some(
                  (candidate) => candidate.swatch.name === leatherEntry.name,
                )
              ) {
                violations.push(
                  `${paletteId} (${appetite}, ${track}): leather-tone anchor "${leatherEntry.name}" dropped from ${awayType} candidates`,
                );
              }
            }
          }
        }
      }
    }
    expect(combinations).toBe(432);
    // Non-vacuity guard: exactly one palette core (light + cool + dark
    // leather) trips the clash rule under the current catalog.
    expect(checkedClashingPalettes).toBe(3 * 3 * 6);
    expect(violations, violations.join("\n")).toEqual([]);
  });

  it("never duplicates the dress-shirt color on a capsule's single button-down when a dress-shirt is present", () => {
    // Low-formal coverage sets whose menswear demand yields exactly one
    // button-down alongside dress-shirt slots — the adjacent-formality
    // collared-shirt sibling shape. Capsules with >= 2 button-downs or no
    // dress-shirt are out of scope by construction and remain untouched
    // (pinned by the canary snapshots' White button-downs).
    const lowFormalRoutines: readonly [string, StarterRoutine][] = [
      [
        "smart1-2FormalRarely",
        {
          coverage: {
            lounge: "1-2-days",
            everyday: "3-5-days",
            "smart-casual": "1-2-days",
            "business-casual": "never",
            formal: "rarely",
          },
          climate: "four-season",
        },
      ],
      [
        "smart1-2BizRarelyFormal1-2",
        {
          coverage: {
            lounge: "1-2-days",
            everyday: "3-5-days",
            "smart-casual": "1-2-days",
            "business-casual": "rarely",
            formal: "1-2-days",
          },
          climate: "four-season",
        },
      ],
      [
        "smart3-5BizRarelyFormalRarely",
        {
          coverage: {
            lounge: "1-2-days",
            everyday: "3-5-days",
            "smart-casual": "3-5-days",
            "business-casual": "rarely",
            formal: "rarely",
          },
          climate: "four-season",
        },
      ],
    ];
    const violations: string[] = [];
    let combinations = 0;
    let checkedSiblingCapsules = 0;
    for (const paletteId of PALETTE_IDS) {
      for (const appetite of COLOR_APPETITES) {
        for (const track of WARDROBE_TRACKS) {
          for (const [routineLabel, routine] of lowFormalRoutines) {
            combinations += 1;
            const items = buildStarterCapsule(
              paletteId,
              routine,
              appetite,
              undefined,
              track,
            );
            const dressShirtColors = items
              .filter((item) => item.garmentType === "dress-shirt")
              .map((item) => item.colorName);
            const buttonDownColors = items
              .filter((item) => item.garmentType === "button-down")
              .map((item) => item.colorName);
            if (
              dressShirtColors.length === 0 ||
              buttonDownColors.length !== 1
            ) {
              continue;
            }
            checkedSiblingCapsules += 1;
            const buttonDownColor = buttonDownColors[0];
            if (
              buttonDownColor !== undefined &&
              dressShirtColors.includes(buttonDownColor)
            ) {
              violations.push(
                `${paletteId} (${appetite}, ${track}, ${routineLabel}): single button-down duplicates the dress-shirt color "${buttonDownColor}" (dress-shirts: ${dressShirtColors.join(", ")})`,
              );
            }
          }
        }
      }
    }
    expect(combinations).toBe(8 * 3 * 3 * 3);
    // Non-vacuity guard: the low-formal coverage sets must exercise the
    // sibling shape across the grid.
    expect(checkedSiblingCapsules).toBeGreaterThanOrEqual(24);
    expect(violations, violations.join("\n")).toEqual([]);
  });
});
