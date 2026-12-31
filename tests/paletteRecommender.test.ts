import { describe, expect, it } from "vitest";
import {
  BLACK_WHITE_OPTION_BY_VALUE,
  COLOR_APPETITE_OPTION_BY_VALUE,
  EYE_COLOR_OPTION_BY_VALUE,
  HAIR_COLOR_OPTION_BY_VALUE,
  SKIN_DEPTH_OPTION_BY_VALUE,
  UNDERTONE_OPTION_BY_VALUE,
} from "@/data/paletteRecommenderOptions";
import {
  CLOSE_RUNNER_UP_DELTA,
  deriveColorProfile,
  MAX_RECOMMENDER_SCORE,
  recommendPalette,
  toOptionList,
} from "@/lib/seeding";
import {
  BLACK_WHITE_RESULTS,
  COLOR_APPETITES,
  EYE_COLORS,
  HAIR_COLORS,
  PALETTE_IDS,
  type PaletteId,
  type RecommenderAnswers,
  SKIN_DEPTHS,
  UNDERTONES,
} from "@/types/wardrobe";

const HEX_PATTERN = /#[0-9A-Fa-f]{6}/;
const RAW_TOKEN_PATTERN =
  /\b(dark-brown|light-medium|medium-tan|blonde-light|red-auburn|medium-brown|dark-black|gray-silver|bright-light|soft-muted)\b/;
const PALETTE_ID_PATTERN = new RegExp(`\\b(${PALETTE_IDS.join("|")})\\b`);

describe("recommendPalette", () => {
  it("exposes all 6 concrete question option groups with accent-focused appetite copy", () => {
    expect(Object.keys(SKIN_DEPTH_OPTION_BY_VALUE)).toHaveLength(4);
    expect(Object.keys(HAIR_COLOR_OPTION_BY_VALUE)).toHaveLength(5);
    expect(Object.keys(EYE_COLOR_OPTION_BY_VALUE)).toHaveLength(3);
    expect(Object.keys(UNDERTONE_OPTION_BY_VALUE)).toHaveLength(4);
    expect(Object.keys(BLACK_WHITE_OPTION_BY_VALUE)).toHaveLength(3);
    expect(
      toOptionList(COLOR_APPETITES, COLOR_APPETITE_OPTION_BY_VALUE),
    ).toEqual([
      {
        value: "minimal",
        label: "Mostly neutrals",
        hint: "Calm, streamlined closet anchored in neutrals",
      },
      {
        value: "balanced",
        label: "A few colors",
        hint: "Easy everyday variety—a neutral base balanced with easygoing color",
      },
      {
        value: "rich",
        label: "More color",
        hint: "A fuller color rotation across tops and layers that still mixes cleanly",
      },
    ]);
  });

  it("is deterministic across repeated calls with identical answers", () => {
    const answers: RecommenderAnswers = {
      skinDepth: "light-medium",
      hairColor: "medium-brown",
      eyeColor: "soft-muted",
      undertone: "cool",
      blackWhiteTest: "harsh",
      colorAppetite: "balanced",
    };

    expect(recommendPalette(answers)).toEqual(recommendPalette(answers));
  });

  it.each<
    readonly [string, Omit<RecommenderAnswers, "colorAppetite">, PaletteId]
  >([
    [
      "Fair blonde cool soft -> Light Cool",
      {
        skinDepth: "fair",
        hairColor: "blonde-light",
        eyeColor: "soft-muted",
        undertone: "cool",
        blackWhiteTest: "harsh",
      },
      "light-cool",
    ],
    [
      "Fair silver cool soft -> Light Cool",
      {
        skinDepth: "fair",
        hairColor: "gray-silver",
        eyeColor: "soft-muted",
        undertone: "cool",
        blackWhiteTest: "harsh",
      },
      "light-cool",
    ],
    [
      "Fair blonde warm -> Light Warm",
      {
        skinDepth: "fair",
        hairColor: "blonde-light",
        eyeColor: "bright-light",
        undertone: "warm",
        blackWhiteTest: "harsh",
      },
      "light-warm",
    ],
    [
      "Fair redhead warm harsh -> Light Warm",
      {
        skinDepth: "fair",
        hairColor: "red-auburn",
        eyeColor: "soft-muted",
        undertone: "warm",
        blackWhiteTest: "harsh",
      },
      "light-warm",
    ],
    [
      "Light-medium medium-brown cool -> Classic Cool",
      {
        skinDepth: "light-medium",
        hairColor: "medium-brown",
        eyeColor: "soft-muted",
        undertone: "cool",
        blackWhiteTest: "harsh",
      },
      "mid-cool",
    ],
    [
      "Light-medium dark-black cool sharp -> Crisp Cool",
      {
        skinDepth: "light-medium",
        hairColor: "dark-black",
        eyeColor: "dark-brown",
        undertone: "cool",
        blackWhiteTest: "sharp",
      },
      "crisp-cool",
    ],
    [
      "Light-medium dark-black warm sharp -> Crisp Warm",
      {
        skinDepth: "light-medium",
        hairColor: "dark-black",
        eyeColor: "bright-light",
        undertone: "warm",
        blackWhiteTest: "sharp",
      },
      "crisp-warm",
    ],
    [
      "Medium-tan olive harsh -> Warm Earth",
      {
        skinDepth: "medium-tan",
        hairColor: "medium-brown",
        eyeColor: "dark-brown",
        undertone: "olive",
        blackWhiteTest: "harsh",
      },
      "mid-warm",
    ],
    [
      "Medium-tan dark warm harsh -> Deep Warm",
      {
        skinDepth: "medium-tan",
        hairColor: "dark-black",
        eyeColor: "dark-brown",
        undertone: "warm",
        blackWhiteTest: "harsh",
      },
      "deep-warm",
    ],
    [
      "Deep dark cool harsh -> Deep Cool",
      {
        skinDepth: "deep",
        hairColor: "dark-black",
        eyeColor: "dark-brown",
        undertone: "cool",
        blackWhiteTest: "harsh",
      },
      "deep-cool",
    ],
    [
      "Deep dark cool sharp -> Crisp Cool",
      {
        skinDepth: "deep",
        hairColor: "dark-black",
        eyeColor: "dark-brown",
        undertone: "cool",
        blackWhiteTest: "sharp",
      },
      "crisp-cool",
    ],
    [
      "Deep dark warm harsh -> Deep Warm",
      {
        skinDepth: "deep",
        hairColor: "dark-black",
        eyeColor: "dark-brown",
        undertone: "warm",
        blackWhiteTest: "harsh",
      },
      "deep-warm",
    ],
    [
      "Deep dark warm sharp -> Deep Warm",
      {
        skinDepth: "deep",
        hairColor: "dark-black",
        eyeColor: "dark-brown",
        undertone: "warm",
        blackWhiteTest: "sharp",
      },
      "deep-warm",
    ],
    [
      "Deep silver cool sharp -> Crisp Cool",
      {
        skinDepth: "deep",
        hairColor: "gray-silver",
        eyeColor: "dark-brown",
        undertone: "cool",
        blackWhiteTest: "sharp",
      },
      "crisp-cool",
    ],
    [
      "Fair dark neutral sharp -> Crisp Cool",
      {
        skinDepth: "fair",
        hairColor: "dark-black",
        eyeColor: "dark-brown",
        undertone: "neutral",
        blackWhiteTest: "sharp",
      },
      "crisp-cool",
    ],
  ])("maps %s", (_label, bioAnswers, expectedPaletteId) => {
    const result = recommendPalette({
      ...bioAnswers,
      colorAppetite: "balanced",
    });
    expect(result.primary.palette.id).toBe(expectedPaletteId);
    expect(result.primary.maxScore).toBe(MAX_RECOMMENDER_SCORE);
  });

  it("derives red-auburn neutral toward warm and gray-silver neutral toward cool", () => {
    const redheadNeutral = deriveColorProfile({
      skinDepth: "fair",
      hairColor: "red-auburn",
      eyeColor: "soft-muted",
      undertone: "neutral",
      blackWhiteTest: "harsh",
    });
    expect(redheadNeutral.temperature).toBe("warm");
    expect(redheadNeutral.isWarmLeaningNeutral).toBe(true);

    const silverNeutral = deriveColorProfile({
      skinDepth: "fair",
      hairColor: "gray-silver",
      eyeColor: "soft-muted",
      undertone: "neutral",
      blackWhiteTest: "harsh",
    });
    expect(silverNeutral.temperature).toBe("cool");
    expect(silverNeutral.isWarmLeaningNeutral).toBe(false);
  });

  it("soft-leans neutral red-auburn warm so a cool palette surfaces as a close runner-up", () => {
    const result = recommendPalette({
      skinDepth: "fair",
      hairColor: "red-auburn",
      eyeColor: "soft-muted",
      undertone: "neutral",
      blackWhiteTest: "harsh",
      colorAppetite: "balanced",
    });

    expect(result.derivedProfile.temperature).toBe("warm");
    expect(result.derivedProfile.isWarmLeaningNeutral).toBe(true);
    expect(result.primary.palette.id).toBe("light-warm");
    expect(result.runnerUp.palette.id).toBe("light-cool");
    expect(result.runnerUp.score).toBeGreaterThan(0);
    expect(result.isRunnerUpClose).toBe(true);
  });

  it("equalizes temperature for high-contrast cool-olive profiles so a cool palette can match", () => {
    const result = recommendPalette({
      skinDepth: "deep",
      hairColor: "dark-black",
      eyeColor: "bright-light",
      undertone: "olive",
      blackWhiteTest: "sharp",
      colorAppetite: "balanced",
    });

    expect(result.derivedProfile.isOlive).toBe(true);
    expect(result.derivedProfile.contrast).toBe("high");
    expect(result.primary.palette.id).toBe("crisp-cool");
    expect(result.runnerUp.score).toBeGreaterThan(0);
  });

  it("gates the bright-light contrast bonus so fair medium-brown unsure stays medium contrast", () => {
    const unsureBrightLight = deriveColorProfile({
      skinDepth: "fair",
      hairColor: "medium-brown",
      eyeColor: "bright-light",
      undertone: "neutral",
      blackWhiteTest: "unsure",
    });
    expect(unsureBrightLight.contrast).toBe("medium");
    expect(unsureBrightLight.depth).toBe("light");

    const darkHairBrightLight = deriveColorProfile({
      skinDepth: "fair",
      hairColor: "dark-black",
      eyeColor: "bright-light",
      undertone: "neutral",
      blackWhiteTest: "unsure",
    });
    expect(darkHairBrightLight.contrast).toBe("high");
  });

  it("slices active accents via Q6 without changing the matched biological core", () => {
    const bio: Omit<RecommenderAnswers, "colorAppetite"> = {
      skinDepth: "light-medium",
      hairColor: "medium-brown",
      eyeColor: "soft-muted",
      undertone: "cool",
      blackWhiteTest: "harsh",
    };

    const minimal = recommendPalette({ ...bio, colorAppetite: "minimal" });
    const balanced = recommendPalette({ ...bio, colorAppetite: "balanced" });
    const rich = recommendPalette({ ...bio, colorAppetite: "rich" });

    expect(minimal.primary.palette.id).toBe("mid-cool");
    expect(balanced.primary.palette.id).toBe("mid-cool");
    expect(rich.primary.palette.id).toBe("mid-cool");

    expect(minimal.primary.palette.accents).toHaveLength(1);
    expect(balanced.primary.palette.accents).toHaveLength(2);
    expect(rich.primary.palette.accents).toHaveLength(3);
  });

  it("forwards optional PaletteMoodTuning to resolvePalette on primary and runner-up", () => {
    const answers: RecommenderAnswers = {
      skinDepth: "light-medium",
      hairColor: "medium-brown",
      eyeColor: "soft-muted",
      undertone: "cool",
      blackWhiteTest: "harsh",
      colorAppetite: "balanced",
    };

    const vividContrast = recommendPalette(answers, {
      vibrancy: "vivid",
      harmony: "contrast",
    });

    expect(vividContrast.primary.palette.id).toBe("mid-cool");
    expect(vividContrast.primary.palette.accents).toEqual([
      "Electric Blue",
      "Crimson",
    ]);
    expect(
      vividContrast.primary.palette.swatches.some((s) => s.isStatement),
    ).toBe(true);
    expect(vividContrast.runnerUp.palette.accents).toEqual([
      "Bright Cyan",
      "Crimson",
    ]);
    expect(vividContrast.explanation).not.toContain("understated");
    expect(vividContrast.explanation).not.toContain(
      "2 bright statement accents",
    );
    expect(vividContrast.explanation).toContain(
      "2 accents including 1 bright statement accent",
    );
    expect(vividContrast.explanation).not.toMatch(HEX_PATTERN);
  });

  it("reaches all 8 biological palettes across all 720 Q1-Q5 combinations, enforces the deep-skin depth floor, and formats clean explanations", () => {
    const reachedIds = new Set<PaletteId>();
    let totalBioCombinations = 0;

    for (const skinDepth of SKIN_DEPTHS) {
      for (const hairColor of HAIR_COLORS) {
        for (const eyeColor of EYE_COLORS) {
          for (const undertone of UNDERTONES) {
            for (const blackWhiteTest of BLACK_WHITE_RESULTS) {
              totalBioCombinations += 1;
              const colorAppetite =
                COLOR_APPETITES[
                  totalBioCombinations % COLOR_APPETITES.length
                ] ?? "balanced";
              const result = recommendPalette({
                skinDepth,
                hairColor,
                eyeColor,
                undertone,
                blackWhiteTest,
                colorAppetite,
              });

              reachedIds.add(result.primary.palette.id);

              if (skinDepth === "deep") {
                expect(result.primary.palette.id).not.toBe("light-cool");
                expect(result.primary.palette.id).not.toBe("light-warm");
              }

              expect(result.runnerUp.palette.id).not.toBe(
                result.primary.palette.id,
              );
              expect(result.primary.score).toBeGreaterThanOrEqual(
                result.runnerUp.score,
              );
              expect(result.isRunnerUpClose).toBe(
                result.primary.score - result.runnerUp.score <=
                  CLOSE_RUNNER_UP_DELTA,
              );

              for (const [text, palette] of [
                [result.explanation, result.primary.palette],
                [result.runnerUpExplanation, result.runnerUp.palette],
              ] as const) {
                expect(text.trim().length).toBeGreaterThan(0);
                expect(text).toContain(palette.name);
                expect(text).toContain(palette.anchors[0]);
                expect(text).not.toMatch(HEX_PATTERN);
                expect(text).not.toMatch(RAW_TOKEN_PATTERN);
                expect(text).not.toMatch(PALETTE_ID_PATTERN);
              }
            }
          }
        }
      }
    }

    expect(totalBioCombinations).toBe(720);
    for (const id of PALETTE_IDS) {
      expect(reachedIds.has(id)).toBe(true);
    }
  });

  it("resolves primary and runner-up palette accents and prose for the requested styleTrack", () => {
    const deepCoolRichAnswers = {
      skinDepth: "deep" as const,
      hairColor: "dark-black" as const,
      eyeColor: "dark-brown" as const,
      undertone: "cool" as const,
      blackWhiteTest: "harsh" as const,
      colorAppetite: "rich" as const,
    };

    const menswearRec = recommendPalette(
      deepCoolRichAnswers,
      undefined,
      "menswear",
    );
    const womenswearRec = recommendPalette(
      deepCoolRichAnswers,
      undefined,
      "womenswear",
    );
    const genderNeutralRec = recommendPalette(
      deepCoolRichAnswers,
      undefined,
      "gender-neutral",
    );

    expect(menswearRec.primary.palette.id).toBe("deep-cool");
    expect(menswearRec.primary.palette.accents).toEqual([
      "Burgundy",
      "Pine Green",
      "Dusty Blue",
    ]);
    expect(menswearRec.explanation).toContain("Pine Green");
    expect(menswearRec.explanation).toContain("Dusty Blue");

    expect(womenswearRec.primary.palette.accents).toEqual([
      "Burgundy",
      "Plum",
      "Deep Teal",
    ]);
    expect(genderNeutralRec.primary.palette.accents).toEqual([
      "Burgundy",
      "Plum",
      "Deep Teal",
    ]);
    expect(womenswearRec.explanation).toContain("Plum");
    expect(womenswearRec.explanation).toContain("Deep Teal");
  });
});
