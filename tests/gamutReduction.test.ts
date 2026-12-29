import { describe, expect, it } from "vitest";
import { SHOPPABILITY_PROFILES_BY_GARMENT_TYPE } from "@/data/garmentShoppability";
import {
  COLOR_LANE_BY_RETAIL_FAMILY,
  COLOR_LANES,
  MATERIAL_DOMAINS,
  RETAIL_COLOR_FAMILIES,
  SWATCH_CATALOG,
  SWATCH_RACK_CUE_OVERRIDES,
} from "@/data/swatchCatalog";
import { normalizeHex } from "@/lib/color";
import {
  CATALOG_SWATCH_BY_ID,
  CATALOG_SWATCH_ID_BY_HEX,
  CATALOG_SWATCH_ID_BY_LOWER_NAME,
  CATALOG_SWATCH_IDS_BY_LANE,
  evaluateRetailAvailability,
  findGarmentMaterialSwatch,
  findReductionLineage,
  getGarmentGamutReductionConfig,
  getGarmentMaterialDomain,
  getGarmentMaterialSwatches,
  getPalette,
  getSwatchRackCueOverride,
  reduceToGarmentGamut,
  resolvePalette,
  resolveShoppabilityProfile,
  resolveSlotCandidates,
} from "@/lib/seeding";
import {
  COLOR_APPETITES,
  type ColorPalette,
  type ColorSwatch,
  GARMENT_TYPES,
  PALETTE_HARMONIES,
  PALETTE_IDS,
  PALETTE_VIBRANCIES,
  SCHEMA_VERSION,
  type WardrobeItem,
} from "@/types/wardrobe";

function swatchFromId(
  id: keyof typeof SWATCH_CATALOG,
  role: ColorSwatch["role"] = "top",
): ColorSwatch {
  const entry = SWATCH_CATALOG[id];
  return entry.chroma === "vivid"
    ? { name: entry.name, hex: entry.hex, role, isStatement: true }
    : { name: entry.name, hex: entry.hex, role };
}

describe("layer 1 metadata & data integrity (#191)", () => {
  it("keeps gamut reduction purely derived without persisted gamut fields on WardrobeItem", () => {
    expect(Number.isInteger(SCHEMA_VERSION) && SCHEMA_VERSION >= 10).toBe(true);
    const midCool = getPalette("mid-cool");
    const sampleItem: WardrobeItem = {
      id: "derived-check",
      title: "White Dress Shirt",
      category: "Base Tops",
      garmentType: "dress-shirt",
      colorName: "White",
      colorHex: SWATCH_CATALOG.white.hex,
      season: "Year-Round",
      status: "Need",
      notes: "",
    };
    expect("reducedFrom" in sampleItem).toBe(false);
    expect("sourceRetailTier" in sampleItem).toBe(false);
    expect("cueOverride" in sampleItem).toBe(false);
    expect(
      findReductionLineage(
        sampleItem.colorHex,
        sampleItem.garmentType,
        "menswear",
        midCool,
      )?.reducedFrom,
    ).toBe("soft-white");
    expect(
      reduceToGarmentGamut(
        swatchFromId("soft-white", "top"),
        sampleItem.garmentType,
        "menswear",
        midCool,
      )?.reducedFrom,
    ).toBe("soft-white");
  });

  it("maps every RetailColorFamily to a valid ColorLane and indexes every catalog swatch", () => {
    const validLanes = new Set<string>(COLOR_LANES);
    const validDomains = new Set<string>(MATERIAL_DOMAINS);

    for (const family of RETAIL_COLOR_FAMILIES) {
      expect(validLanes.has(COLOR_LANE_BY_RETAIL_FAMILY[family])).toBe(true);
    }

    expect(CATALOG_SWATCH_BY_ID.size).toBe(Object.keys(SWATCH_CATALOG).length);
    expect(
      CATALOG_SWATCH_ID_BY_HEX.get(
        normalizeHex(SWATCH_CATALOG["cool-olive"].hex),
      ),
    ).toBe("cool-olive");
    expect(
      CATALOG_SWATCH_ID_BY_HEX.get(
        normalizeHex(SWATCH_CATALOG["warm-olive"].hex),
      ),
    ).toBe("warm-olive");
    expect(CATALOG_SWATCH_ID_BY_LOWER_NAME.get("navy")).toBe("navy");

    const indexedLaneIds = new Set<string>();
    for (const ids of CATALOG_SWATCH_IDS_BY_LANE.values()) {
      for (const id of ids) {
        indexedLaneIds.add(id);
      }
    }
    expect(indexedLaneIds.size).toBe(Object.keys(SWATCH_CATALOG).length);

    for (const garmentType of GARMENT_TYPES) {
      const entry = SHOPPABILITY_PROFILES_BY_GARMENT_TYPE[garmentType];
      if (entry.kind === "shared") {
        expect(validDomains.has(entry.profile.materialDomain)).toBe(true);
      } else {
        expect(validDomains.has(entry.menswear.materialDomain)).toBe(true);
        expect(entry.menswear.materialDomain).toBe(
          entry.womenswear.materialDomain,
        );
        if (entry["gender-neutral"] !== undefined) {
          expect(entry["gender-neutral"].materialDomain).toBe(
            entry.menswear.materialDomain,
          );
        }
      }
    }
  });

  it("keeps SWATCH_RACK_CUE_OVERRIDES free of #RRGGBB hex codes and exposes them via getSwatchRackCueOverride", () => {
    const hexPattern = /#[0-9A-Fa-f]{3,6}/;
    for (const [swatchId, byDomain] of Object.entries(
      SWATCH_RACK_CUE_OVERRIDES,
    )) {
      if (byDomain === undefined) {
        continue;
      }
      for (const [domain, cue] of Object.entries(byDomain)) {
        if (cue === undefined) {
          continue;
        }
        expect(cue.trim().length, `${swatchId}.${domain}`).toBeGreaterThan(0);
        expect(cue, `${swatchId}.${domain}`).not.toMatch(hexPattern);
        expect(cue, `${swatchId}.${domain}`).not.toContain("#");
        expect(
          getSwatchRackCueOverride(
            swatchId as keyof typeof SWATCH_CATALOG,
            domain as (typeof MATERIAL_DOMAINS)[number],
          ),
        ).toBe(cue);
      }
    }
  });

  it("keeps every resolved palette's own swatches disjoint from its active Hard Avoid swatchNames", () => {
    const overlaps: string[] = [];
    for (const paletteId of PALETTE_IDS) {
      for (const appetite of COLOR_APPETITES) {
        for (const vibrancy of PALETTE_VIBRANCIES) {
          for (const harmony of PALETTE_HARMONIES) {
            const palette = resolvePalette(paletteId, appetite, {
              vibrancy,
              harmony,
            });
            const hardAvoidNames = new Set(
              palette.avoid.flatMap((entry) => entry.swatchNames ?? []),
            );
            for (const swatch of palette.swatches) {
              if (hardAvoidNames.has(swatch.name)) {
                overlaps.push(
                  `${paletteId}|${appetite}|${vibrancy}|${harmony}: ${swatch.name}`,
                );
              }
            }
          }
        }
      }
    }
    expect(overlaps, overlaps.join("\n")).toEqual([]);
  });

  it("restricts allowContrastCaution: true to the 5 audited rows", () => {
    const enabledPairs: string[] = [];
    for (const garmentType of GARMENT_TYPES) {
      for (const track of ["menswear", "womenswear"] as const) {
        if (
          getGarmentGamutReductionConfig(garmentType, track)
            .allowContrastCaution === true
        ) {
          enabledPairs.push(`${garmentType}:${track}`);
        }
      }
    }
    expect(enabledPairs.sort()).toEqual([
      "button-down:menswear",
      "dress-shirt:menswear",
      "dress-shirt:womenswear",
      "pocket-square:menswear",
      "pocket-square:womenswear",
      "polo:menswear",
      "polo:womenswear",
      "tank-top:menswear",
    ]);
  });

  it("includes belt and watch material domains and resolves their SWATCH_RACK_CUE_OVERRIDES (#192)", () => {
    expect(MATERIAL_DOMAINS).toContain("belt");
    expect(MATERIAL_DOMAINS).toContain("watch");

    for (const track of ["menswear", "womenswear", "gender-neutral"] as const) {
      expect(getGarmentMaterialDomain("belt", track)).toBe("belt");
      expect(getGarmentMaterialDomain("watch", track)).toBe("watch");
    }

    expect(getSwatchRackCueOverride("taupe", "belt")).toBe(
      "Brushed taupe suede strap matched to suede footwear.",
    );
    expect(getSwatchRackCueOverride("navy", "belt")).toBe(
      "Woven, braided, or cotton-web navy belt.",
    );
    expect(getSwatchRackCueOverride("tan", "belt")).toBe(
      "Cognac or walnut smooth calfskin.",
    );
    expect(getSwatchRackCueOverride("taupe", "watch")).toBe(
      "Matte taupe suede watch strap for smart-casual wear.",
    );
    expect(getSwatchRackCueOverride("navy", "watch")).toBe(
      "Matte navy nylon, NATO, or fluoroelastomer watch strap.",
    );
    expect(getSwatchRackCueOverride("tan", "watch")).toBe(
      "Cognac or walnut smooth leather watch strap.",
    );
  });
});

describe("getGarmentMaterialSwatches & findGarmentMaterialSwatch (#192)", () => {
  it("returns [Brushed Steel] for cool/neutral watches, [Brushed Steel, Soft Gold] for warm watches, and [] for non-watch garments", () => {
    for (const coolId of [
      "light-cool",
      "mid-cool",
      "deep-cool",
      "crisp-cool",
    ] as const) {
      const coolSwatches = getGarmentMaterialSwatches(
        "watch",
        getPalette(coolId),
      );
      expect(
        coolSwatches.map((swatch) => swatch.name),
        coolId,
      ).toEqual(["Brushed Steel"]);
      expect(coolSwatches[0]?.role).toBe("anchor");
    }

    const neutralSwatches = getGarmentMaterialSwatches("watch", {
      characteristics: {
        temperature: "neutral",
        depth: "mid",
        contrast: "medium",
        chroma: "muted",
        leatherTone: "dark-brown",
      },
    });
    expect(neutralSwatches.map((swatch) => swatch.name)).toEqual([
      "Brushed Steel",
    ]);

    for (const warmId of [
      "light-warm",
      "mid-warm",
      "deep-warm",
      "crisp-warm",
    ] as const) {
      const warmSwatches = getGarmentMaterialSwatches(
        "watch",
        getPalette(warmId),
      );
      expect(
        warmSwatches.map((swatch) => swatch.name),
        warmId,
      ).toEqual(["Brushed Steel", "Soft Gold"]);
      expect(warmSwatches.every((swatch) => swatch.role === "anchor")).toBe(
        true,
      );
    }

    for (const nonWatch of [
      "belt",
      "trousers",
      "button-down",
      "sunglasses",
    ] as const) {
      expect(
        getGarmentMaterialSwatches(nonWatch, getPalette("light-warm")),
        nonWatch,
      ).toEqual([]);
    }
  });

  it("resolves watch material swatches case-insensitively by hex and respects palette temperature", () => {
    const midCool = getPalette("mid-cool");
    const midWarm = getPalette("mid-warm");
    const steelHex = SWATCH_CATALOG["brushed-steel"].hex;
    const goldHex = SWATCH_CATALOG["soft-gold"].hex;

    expect(
      findGarmentMaterialSwatch(
        `  ${steelHex.toLowerCase()}\t`,
        "watch",
        midCool,
      )?.name,
    ).toBe("Brushed Steel");
    expect(
      findGarmentMaterialSwatch(steelHex.toLowerCase(), "watch", midWarm)?.name,
    ).toBe("Brushed Steel");

    expect(
      findGarmentMaterialSwatch(goldHex, "watch", midCool),
    ).toBeUndefined();
    expect(
      findGarmentMaterialSwatch(` ${goldHex.toLowerCase()} `, "watch", midWarm)
        ?.name,
    ).toBe("Soft Gold");

    expect(
      findGarmentMaterialSwatch(steelHex, "belt", midWarm),
    ).toBeUndefined();
    expect(
      findGarmentMaterialSwatch(goldHex, "trousers", midWarm),
    ).toBeUndefined();
  });
});

describe("reduceToGarmentGamut (#191)", () => {
  it("returns identity for canonical and common swatches without setting reducedFrom", () => {
    const midCool = getPalette("mid-cool");

    const navyChinos = reduceToGarmentGamut(
      swatchFromId("navy", "anchor"),
      "chinos",
      "menswear",
      midCool,
    );
    expect(navyChinos).not.toBeNull();
    expect(navyChinos?.sourceRetailTier).toBe("canonical");
    expect(navyChinos?.reducedFrom).toBeUndefined();
    expect(navyChinos?.swatch).toEqual(swatchFromId("navy", "anchor"));
    expect(navyChinos?.cueOverride).toBe(
      getSwatchRackCueOverride("navy", "twill"),
    );

    const lightGrayChinos = reduceToGarmentGamut(
      swatchFromId("light-gray", "top"),
      "chinos",
      "menswear",
      midCool,
    );
    expect(lightGrayChinos).not.toBeNull();
    expect(lightGrayChinos?.sourceRetailTier).toBe("common");
    expect(lightGrayChinos?.reducedFrom).toBeUndefined();
    expect(lightGrayChinos?.swatch).toEqual(swatchFromId("light-gray", "top"));
  });

  it("returns null for unavailable swatches", () => {
    const midCool = getPalette("mid-cool");
    expect(evaluateRetailAvailability("jeans", "Olive", "menswear")).toBe(
      "unavailable",
    );
    expect(
      reduceToGarmentGamut(
        swatchFromId("cool-olive", "anchor"),
        "jeans",
        "menswear",
        midCool,
      ),
    ).toBeNull();
  });

  it("keeps niche swatches untouched when gamut reduction is disabled for that garment", () => {
    const midCool = getPalette("mid-cool");
    const result = reduceToGarmentGamut(
      swatchFromId("soft-white", "top"),
      "shorts",
      "womenswear",
      midCool,
    );
    expect(result).not.toBeNull();
    expect(result?.reducedFrom).toBeUndefined();
    expect(result?.swatch).toEqual(swatchFromId("soft-white", "top"));
  });

  it("projects audited niche swatches into canonical lane stand-ins with rack-cue overrides", () => {
    const midCool = getPalette("mid-cool");
    const midWarm = getPalette("mid-warm");

    const softWhiteDressShirt = reduceToGarmentGamut(
      swatchFromId("soft-white", "top"),
      "dress-shirt",
      "menswear",
      midCool,
    );
    expect(softWhiteDressShirt?.sourceRetailTier).toBe("niche");
    expect(softWhiteDressShirt?.reducedFrom).toBe("soft-white");
    expect(softWhiteDressShirt?.swatch.name).toBe("White");
    expect(softWhiteDressShirt?.cueOverride).toBe(
      getSwatchRackCueOverride("white", "shirting-formal"),
    );

    const creamWarmDressShirt = reduceToGarmentGamut(
      swatchFromId("cream", "top"),
      "dress-shirt",
      "menswear",
      midWarm,
    );
    expect(creamWarmDressShirt?.reducedFrom).toBe("cream");
    expect(creamWarmDressShirt?.swatch.name).toBe("White");

    const slateJoggers = reduceToGarmentGamut(
      swatchFromId("slate-blue", "accent"),
      "joggers",
      "menswear",
      midCool,
    );
    expect(slateJoggers?.reducedFrom).toBe("slate-blue");
    expect(slateJoggers?.swatch.name).toBe("Navy");
    expect(slateJoggers?.swatch.role).toBe("accent");
    expect(slateJoggers?.cueOverride).toBe(
      getSwatchRackCueOverride("navy", "fleece-lounge"),
    );

    const slateChinos = reduceToGarmentGamut(
      swatchFromId("slate-blue", "accent"),
      "chinos",
      "menswear",
      midCool,
    );
    expect(slateChinos?.reducedFrom).toBe("slate-blue");
    expect(slateChinos?.swatch.name).toBe("Navy");
  });

  it("matches Olive temperature variant on Pine Green -> Olive chinos reduction", () => {
    const coolPalette = getPalette("mid-cool");
    const warmPalette = getPalette("mid-warm");

    const coolResult = reduceToGarmentGamut(
      swatchFromId("pine-green", "top"),
      "chinos",
      "menswear",
      coolPalette,
    );
    expect(coolResult?.reducedFrom).toBe("pine-green");
    expect(coolResult?.swatch.name).toBe("Olive");
    expect(coolResult?.swatch.hex).toBe(SWATCH_CATALOG["cool-olive"].hex);
    expect(coolResult?.cueOverride).toBe(
      getSwatchRackCueOverride("cool-olive", "twill"),
    );

    const warmResult = reduceToGarmentGamut(
      swatchFromId("pine-green", "top"),
      "chinos",
      "menswear",
      warmPalette,
    );
    expect(warmResult?.reducedFrom).toBe("pine-green");
    expect(warmResult?.swatch.name).toBe("Olive");
    expect(warmResult?.swatch.hex).toBe(SWATCH_CATALOG["warm-olive"].hex);
  });

  it("never projects into Hard Avoid swatches", () => {
    const base = getPalette("mid-cool");
    const avoidNavy: ColorPalette = {
      ...base,
      avoid: [
        ...base.avoid,
        { label: "No Navy", sampleHexes: ["#1E2A3A"], swatchNames: ["Navy"] },
      ],
    };

    const result = reduceToGarmentGamut(
      swatchFromId("slate-blue", "accent"),
      "joggers",
      "menswear",
      avoidNavy,
    );
    expect(result?.reducedFrom).toBeUndefined();
    expect(result?.swatch.name).toBe("Slate Blue");

    const avoidTaupe: ColorPalette = {
      ...base,
      avoid: [
        ...base.avoid,
        {
          label: "No Taupe",
          sampleHexes: [SWATCH_CATALOG.taupe.hex],
          swatchNames: ["Taupe"],
        },
      ],
    };
    const sageSuit = reduceToGarmentGamut(
      swatchFromId("sage", "top"),
      "coat",
      "menswear",
      avoidTaupe,
    );
    expect(sageSuit?.reducedFrom).toBe("sage");
    expect(sageSuit?.swatch.name).toBe("Light Gray");
  });

  it("gates contrast-caution targets behind allowContrastCaution", () => {
    const lightCool = getPalette("light-cool");
    const lightWarm = getPalette("light-warm");

    const whiteAllowed = reduceToGarmentGamut(
      swatchFromId("soft-white", "top"),
      "dress-shirt",
      "menswear",
      lightCool,
    );
    expect(whiteAllowed?.reducedFrom).toBe("soft-white");
    expect(whiteAllowed?.swatch.name).toBe("White");

    // On light-cool sneakers (allowContrastCaution omitted), White is canonical
    // but in contrastCautions, so avoiding Light Gray blocks White instead of projecting.
    const sneakersNoLightGray: ColorPalette = {
      ...lightCool,
      avoid: [
        ...lightCool.avoid,
        {
          label: "Block Light Gray",
          sampleHexes: [SWATCH_CATALOG["light-gray"].hex],
          swatchNames: ["Light Gray"],
        },
      ],
    };
    const blockedWhiteSneakers = reduceToGarmentGamut(
      swatchFromId("light-blue", "top"),
      "sneakers",
      "menswear",
      sneakersNoLightGray,
    );
    expect(blockedWhiteSneakers?.swatch.name).toBe("Light Blue");
    expect(blockedWhiteSneakers?.reducedFrom).toBeUndefined();

    // On light-warm joggers and coat (allowContrastCaution omitted), Charcoal is
    // canonical but in contrastCautions, so avoiding Navy leaves Pine Green unreduced.
    const noNavyLightWarm: ColorPalette = {
      ...lightWarm,
      avoid: [
        ...lightWarm.avoid,
        {
          label: "Block Navy",
          sampleHexes: [SWATCH_CATALOG.navy.hex],
          swatchNames: ["Navy"],
        },
      ],
    };
    for (const garmentType of ["joggers", "coat"] as const) {
      const blocked = reduceToGarmentGamut(
        swatchFromId("pine-green", "top"),
        garmentType,
        "menswear",
        noNavyLightWarm,
      );
      expect(blocked?.swatch.name).toBe("Pine Green");
      expect(blocked?.reducedFrom).toBeUndefined();
    }

    // No niche swatch on light-cool joggers/coat ever reduces into Black.
    for (const garmentType of ["joggers", "coat"] as const) {
      for (const swatchId of Object.keys(
        SWATCH_CATALOG,
      ) as (keyof typeof SWATCH_CATALOG)[]) {
        const result = reduceToGarmentGamut(
          swatchFromId(swatchId, "top"),
          garmentType,
          "menswear",
          lightCool,
        );
        if (result?.reducedFrom !== undefined) {
          expect(result.swatch.name).not.toBe("Black");
        }
      }
    }

    expect(
      getGarmentGamutReductionConfig("joggers", "menswear")
        .allowContrastCaution,
    ).toBeUndefined();
    expect(
      getGarmentGamutReductionConfig("coat", "menswear").allowContrastCaution,
    ).toBeUndefined();
    expect(
      getGarmentGamutReductionConfig("dress-shirt", "menswear")
        .allowContrastCaution,
    ).toBe(true);
  });

  it("derives gender-neutral union gamut configs and preserves material domains", () => {
    expect(getGarmentMaterialDomain("shorts", "gender-neutral")).toBe("twill");
    const shortsConfig = getGarmentGamutReductionConfig(
      "shorts",
      "gender-neutral",
    );
    expect(shortsConfig.enabled).toBe(true);
    expect(shortsConfig.allowContrastCaution).toBeUndefined();
    expect(shortsConfig.laneOverrides?.sage).toEqual([
      "cool-olive",
      "warm-olive",
    ]);

    expect(
      getGarmentGamutReductionConfig("button-down", "gender-neutral")
        .allowContrastCaution,
    ).toBeUndefined();

    const tankConfig = getGarmentGamutReductionConfig(
      "tank-top",
      "gender-neutral",
    );
    expect(tankConfig.enabled).toBe(true);
    expect(tankConfig.allowContrastCaution).toBe(true);
    expect(tankConfig.familyOverrides?.["soft-whites"]).toEqual(["white"]);

    // Sage is common on womenswear tank-top, so permissive-union gender-neutral stays common (identity).
    const tankSageUnion = reduceToGarmentGamut(
      swatchFromId("sage", "top"),
      "tank-top",
      "gender-neutral",
      getPalette("light-warm"),
    );
    expect(tankSageUnion?.sourceRetailTier).toBe("common");
    expect(tankSageUnion?.reducedFrom).toBeUndefined();

    const chinosPineUnionWarm = reduceToGarmentGamut(
      swatchFromId("pine-green", "top"),
      "chinos",
      "gender-neutral",
      getPalette("light-warm"),
    );
    expect(chinosPineUnionWarm?.reducedFrom).toBe("pine-green");
    expect(chinosPineUnionWarm?.swatch.name).toBe("Olive");
    expect(chinosPineUnionWarm?.swatch.hex).toBe(
      SWATCH_CATALOG["warm-olive"].hex,
    );

    const dressSocksConfig = getGarmentGamutReductionConfig(
      "dress-socks",
      "gender-neutral",
    );
    expect(dressSocksConfig.laneOverrides?.sage).toEqual([
      "cool-olive",
      "warm-olive",
      "charcoal",
      "light-gray",
    ]);

    const dressSocksSageUnion = reduceToGarmentGamut(
      swatchFromId("sage", "top"),
      "dress-socks",
      "gender-neutral",
      getPalette("mid-cool"),
    );
    expect(dressSocksSageUnion?.sourceRetailTier).toBe("niche");
    expect(dressSocksSageUnion?.reducedFrom).toBe("sage");
    expect(dressSocksSageUnion?.swatch.name).toBe("Charcoal");
  });
});

describe("menswear crewneck-tee soft-white shoppability gap", () => {
  const WARM_OFF_WHITE_SWATCH_IDS = ["cream", "ivory", "off-white"] as const;

  it("rates menswear soft-white niche while warm off-whites stay common", () => {
    expect(
      evaluateRetailAvailability("crewneck-tee", "Soft White", "menswear"),
    ).toBe("niche");
    expect(
      evaluateRetailAvailability("crewneck-tee", "Soft White", "womenswear"),
    ).toBe("common");
    expect(
      evaluateRetailAvailability(
        "crewneck-tee",
        "Soft White",
        "gender-neutral",
      ),
    ).toBe("common");

    // Mid-tier menswear tee racks carry warm off-whites (Uniqlo U 40 Cream,
    // J.Crew Natural), so cream/ivory/off-white stay common with identity.
    for (const swatchId of WARM_OFF_WHITE_SWATCH_IDS) {
      const name = SWATCH_CATALOG[swatchId].name;
      expect(
        evaluateRetailAvailability("crewneck-tee", name, "menswear"),
        `menswear ${name}`,
      ).toBe("common");
    }
  });

  it("keeps long-sleeve-tee soft-whites common on all tracks", () => {
    for (const swatchId of [
      "soft-white",
      ...WARM_OFF_WHITE_SWATCH_IDS,
    ] as const) {
      const name = SWATCH_CATALOG[swatchId].name;
      for (const track of [
        "menswear",
        "womenswear",
        "gender-neutral",
      ] as const) {
        expect(
          evaluateRetailAvailability("long-sleeve-tee", name, track),
          `long-sleeve-tee ${track} ${name}`,
        ).toBe("common");
      }
    }
  });

  it("reduces menswear soft-white into Light Gray on soft-white palettes and never into optic White", () => {
    // The three cool cores carry soft-white; reduction lands on the canonical
    // heather Light Gray on each.
    for (const paletteId of ["light-cool", "mid-cool", "deep-cool"] as const) {
      const softWhite = reduceToGarmentGamut(
        swatchFromId("soft-white", "top"),
        "crewneck-tee",
        "menswear",
        getPalette(paletteId),
      );
      expect(softWhite?.sourceRetailTier).toBe("niche");
      expect(softWhite?.reducedFrom).toBe("soft-white");
      expect(softWhite?.swatch.name).toBe("Light Gray");
      expect(softWhite?.swatch.name).not.toBe("White");
      expect(softWhite?.swatch.name).not.toBe("Crisp White");
    }

    // Warm palettes never carry soft-white (they use cream/ivory/off-white),
    // and crisp-warm hard-avoids Light Gray, so the niche fallback stays
    // unreduced there rather than projecting into an optic white.
    const crispWarm = reduceToGarmentGamut(
      swatchFromId("soft-white", "top"),
      "crewneck-tee",
      "menswear",
      getPalette("crisp-warm"),
    );
    expect(crispWarm?.sourceRetailTier).toBe("niche");
    expect(crispWarm?.swatch.name).toBe("Soft White");
    expect(crispWarm?.reducedFrom).toBeUndefined();

    // Warm off-whites are common, so they pass through with identity (no
    // reduction) on every palette.
    for (const paletteId of PALETTE_IDS) {
      for (const swatchId of WARM_OFF_WHITE_SWATCH_IDS) {
        const warm = reduceToGarmentGamut(
          swatchFromId(swatchId, "top"),
          "crewneck-tee",
          "menswear",
          getPalette(paletteId),
        );
        expect(warm?.sourceRetailTier).toBe("common");
        expect(warm?.reducedFrom).toBeUndefined();
        expect(warm?.swatch.name).toBe(SWATCH_CATALOG[swatchId].name);
        expect(warm?.swatch.name).not.toBe("White");
        expect(warm?.swatch.name).not.toBe("Crisp White");
      }
    }
  });

  it("keeps allowContrastCaution unset and reduces soft-white via a light-gray lane override only", () => {
    const config = getGarmentGamutReductionConfig("crewneck-tee", "menswear");
    expect(config.enabled).toBe(true);
    expect(config.allowContrastCaution).toBeUndefined();
    expect(config.laneOverrides?.["soft-white"]).toEqual(["light-gray"]);
  });
});

describe("findReductionLineage and resolveSlotCandidates (#191)", () => {
  it("returns null for native palette hexes and returns lineage for reduced stand-ins", () => {
    const midCool = getPalette("mid-cool");

    expect(
      findReductionLineage(
        SWATCH_CATALOG.navy.hex,
        "chinos",
        "menswear",
        midCool,
      ),
    ).toBeNull();

    const whiteLineage = findReductionLineage(
      SWATCH_CATALOG.white.hex,
      "dress-shirt",
      "menswear",
      midCool,
    );
    expect(whiteLineage).not.toBeNull();
    expect(whiteLineage?.sourceSwatch.name).toBe("Soft White");
    expect(whiteLineage?.reducedFrom).toBe("soft-white");
    expect(whiteLineage?.targetSwatch.name).toBe("White");
    expect(whiteLineage?.cueOverride).toBe(
      getSwatchRackCueOverride("white", "shirting-formal"),
    );

    expect(
      findReductionLineage(
        SWATCH_CATALOG["bright-cyan"].hex,
        "dress-shirt",
        "menswear",
        midCool,
      ),
    ).toBeNull();
  });

  it("deduplicates slot candidates with Native beating Reduced and role priority tie-breaking", () => {
    const midCool = getPalette("mid-cool");
    const candidates = resolveSlotCandidates("chinos", "menswear", midCool);

    const navyCandidates = candidates.filter(
      (candidate) =>
        normalizeHex(candidate.swatch.hex) ===
        normalizeHex(SWATCH_CATALOG.navy.hex),
    );
    expect(navyCandidates).toHaveLength(1);
    expect(navyCandidates[0]?.sourceSwatch.name).toBe("Navy");
    expect(navyCandidates[0]?.reducedFrom).toBeUndefined();

    // Competing reductions without a native White: anchor Soft White beats accent Cream.
    const syntheticPalette: ColorPalette = {
      ...midCool,
      swatches: [
        swatchFromId("cream", "accent"),
        swatchFromId("soft-white", "anchor"),
      ],
    };
    const whiteCandidates = resolveSlotCandidates(
      "dress-shirt",
      "menswear",
      syntheticPalette,
    );
    expect(whiteCandidates).toHaveLength(1);
    expect(whiteCandidates[0]?.sourceSwatch.name).toBe("Soft White");
    expect(whiteCandidates[0]?.reducedFrom).toBe("soft-white");
    expect(whiteCandidates[0]?.paletteIndex).toBe(1);
  });

  it("enforces empirical leather-brown, menswear blazer, and shirting-blue jacket tiers", () => {
    const lightCool = getPalette("light-cool");

    for (const track of ["menswear", "womenswear", "gender-neutral"] as const) {
      expect(evaluateRetailAvailability("shorts", "Dark Brown", track)).toBe(
        "unavailable",
      );
      expect(evaluateRetailAvailability("blouse", "Dark Brown", track)).toBe(
        "niche",
      );
      expect(evaluateRetailAvailability("sneakers", "Dark Brown", track)).toBe(
        "niche",
      );
      expect(evaluateRetailAvailability("polo", "Dark Brown", track)).toBe(
        "niche",
      );
    }

    expect(evaluateRetailAvailability("blazer", "Taupe", "menswear")).toBe(
      "common",
    );
    expect(evaluateRetailAvailability("blazer", "Slate Blue", "menswear")).toBe(
      "niche",
    );
    const reducedBlazer = reduceToGarmentGamut(
      swatchFromId("slate-blue", "anchor"),
      "blazer",
      "menswear",
      lightCool,
    );
    expect(reducedBlazer?.reducedFrom).toBe("slate-blue");
    expect(reducedBlazer?.swatch.name).toBe("Navy");

    expect(evaluateRetailAvailability("blazer", "Taupe", "womenswear")).toBe(
      "canonical",
    );
    expect(
      evaluateRetailAvailability("blazer", "Slate Blue", "womenswear"),
    ).toBe("common");
    expect(
      evaluateRetailAvailability("blazer", "Taupe", "gender-neutral"),
    ).toBe("canonical");
    expect(
      evaluateRetailAvailability("blazer", "Slate Blue", "gender-neutral"),
    ).toBe("common");

    for (const swatchId of ["dusty-blue", "light-blue"] as const) {
      const entry = SWATCH_CATALOG[swatchId];
      expect(evaluateRetailAvailability("jacket", entry.name, "menswear")).toBe(
        "niche",
      );
      const reducedJacket = reduceToGarmentGamut(
        swatchFromId(swatchId, "top"),
        "jacket",
        "menswear",
        lightCool,
      );
      expect(reducedJacket?.reducedFrom).toBe(swatchId);
      expect(["Navy", "Charcoal"]).toContain(reducedJacket?.swatch.name);
    }
  });
});

describe("menswear knitwear track-split shoppability & gamut reduction", () => {
  const KNITWEAR_TYPES = ["cardigan", "sweater"] as const;
  const SHARED_CANONICAL = [
    "Soft White",
    "Cream",
    "Ivory",
    "Off-White",
    "Charcoal",
    "Black",
    "Navy",
    "Light Gray",
    "Warm Gray",
    "Oatmeal",
    "Olive",
    "Forest Green",
    "Camel",
    "Taupe",
    "Burgundy",
  ] as const;
  const MENSWEAR_SHARED_COMMON = [
    "Dark Brown",
    "Chocolate Brown",
    "Espresso",
    "Stone",
    "Sand",
    "Khaki",
    "Pewter",
    "Tan",
    "Dark Indigo",
    "Slate Blue",
    "Dusty Blue",
    "Rust",
  ] as const;
  const TEAL_NON_PASTELS = ["Dusty Teal", "Deep Teal", "Teal"] as const;
  const MENSWEAR_UNAVAILABLE = [
    "Plum",
    "Violet",
    "Soft Lavender",
    "Coral",
    "Hyper Magenta",
    "Powder Pink",
    "Cool Mint",
    "Butter Yellow",
    "Soft Peach",
    "Pistachio",
    "Warm Aqua",
    "Ice Blue",
    "Electric Blue",
    "Bright Cyan",
    "Vivid Cobalt",
    "Acid Lime",
    "Bright Tangerine",
    "Kelly Green",
    "Sun Yellow",
  ] as const;

  it("splits retail availability cleanly across menswear, womenswear, and gender-neutral union", () => {
    for (const garmentType of KNITWEAR_TYPES) {
      expect(
        resolveShoppabilityProfile(garmentType, "gender-neutral").kind,
      ).toBe("union");

      for (const swatchName of SHARED_CANONICAL) {
        for (const track of [
          "menswear",
          "womenswear",
          "gender-neutral",
        ] as const) {
          expect(
            evaluateRetailAvailability(garmentType, swatchName, track),
            `${garmentType}/${track}/${swatchName}`,
          ).toBe("canonical");
        }
      }

      for (const swatchName of MENSWEAR_SHARED_COMMON) {
        for (const track of [
          "menswear",
          "womenswear",
          "gender-neutral",
        ] as const) {
          expect(
            evaluateRetailAvailability(garmentType, swatchName, track),
            `${garmentType}/${track}/${swatchName}`,
          ).toBe("common");
        }
      }

      for (const swatchName of ["Sage", "Pine Green"] as const) {
        expect(
          evaluateRetailAvailability(garmentType, swatchName, "menswear"),
        ).toBe(garmentType === "sweater" ? "common" : "niche");
        for (const track of ["womenswear", "gender-neutral"] as const) {
          expect(
            evaluateRetailAvailability(garmentType, swatchName, track),
          ).toBe("common");
        }
      }

      for (const swatchName of TEAL_NON_PASTELS) {
        expect(
          evaluateRetailAvailability(garmentType, swatchName, "menswear"),
        ).toBe("niche");
        for (const track of ["womenswear", "gender-neutral"] as const) {
          expect(
            evaluateRetailAvailability(garmentType, swatchName, track),
          ).toBe("common");
        }
      }

      for (const swatchName of MENSWEAR_UNAVAILABLE) {
        expect(
          evaluateRetailAvailability(garmentType, swatchName, "menswear"),
          `${garmentType}/menswear/${swatchName}`,
        ).toBe("unavailable");
        for (const track of ["womenswear", "gender-neutral"] as const) {
          expect(
            evaluateRetailAvailability(garmentType, swatchName, track),
            `${garmentType}/${track}/${swatchName}`,
          ).toBe("common");
        }
      }
    }
  });

  it("reduces menswear niche knitwear swatches into temperature-compatible canonical targets and rejects unavailable swatches", () => {
    const lightCool = getPalette("light-cool");
    const lightWarm = getPalette("light-warm");
    const midWarm = getPalette("mid-warm");
    const avoidNavyLightCool: ColorPalette = {
      ...lightCool,
      avoid: [
        ...lightCool.avoid,
        {
          label: "No Navy",
          sampleHexes: [SWATCH_CATALOG.navy.hex],
          swatchNames: ["Navy"],
        },
      ],
    };
    const avoidOliveLightCool: ColorPalette = {
      ...lightCool,
      avoid: [
        ...lightCool.avoid,
        {
          label: "No Olive",
          sampleHexes: [SWATCH_CATALOG["cool-olive"].hex],
          swatchNames: ["Olive"],
        },
      ],
    };
    const lightCoolHardAvoids = new Set(
      lightCool.avoid.flatMap((entry) => entry.swatchNames ?? []),
    );
    const lightCoolCautions = new Set(
      lightCool.contrastCautions.flatMap((entry) => entry.swatchNames ?? []),
    );

    for (const garmentType of KNITWEAR_TYPES) {
      const coolTeal = reduceToGarmentGamut(
        swatchFromId("dusty-teal", "accent"),
        garmentType,
        "menswear",
        lightCool,
      );
      expect(coolTeal?.sourceRetailTier).toBe("niche");
      expect(coolTeal?.reducedFrom).toBe("dusty-teal");
      expect(coolTeal?.swatch.name).toBe("Navy");
      expect(
        evaluateRetailAvailability(
          garmentType,
          coolTeal?.swatch.name ?? "",
          "menswear",
        ),
      ).toBe("canonical");
      expect(lightCoolHardAvoids.has(coolTeal?.swatch.name ?? "")).toBe(false);
      expect(lightCoolCautions.has(coolTeal?.swatch.name ?? "")).toBe(false);

      const avoidNavyTeal = reduceToGarmentGamut(
        swatchFromId("dusty-teal", "accent"),
        garmentType,
        "menswear",
        avoidNavyLightCool,
      );
      expect(avoidNavyTeal?.reducedFrom).toBe("dusty-teal");
      expect(avoidNavyTeal?.swatch.name).toBe("Forest Green");

      const warmTeal = reduceToGarmentGamut(
        swatchFromId("dusty-teal", "accent"),
        garmentType,
        "menswear",
        midWarm,
      );
      expect(warmTeal?.reducedFrom).toBe("dusty-teal");
      expect(warmTeal?.swatch.name).toBe("Forest Green");

      const lightWarmTeal = reduceToGarmentGamut(
        swatchFromId("teal", "accent"),
        garmentType,
        "menswear",
        lightWarm,
      );
      expect(lightWarmTeal?.reducedFrom).toBe("teal");
      expect(lightWarmTeal?.swatch.name).toBe("Forest Green");

      for (const unavailId of [
        "plum",
        "violet",
        "powder-pink",
        "soft-lavender",
        "cool-mint",
        "warm-aqua",
        "electric-blue",
        "hyper-magenta",
      ] as const) {
        expect(
          reduceToGarmentGamut(
            swatchFromId(unavailId, "accent"),
            garmentType,
            "menswear",
            lightCool,
          ),
        ).toBeNull();
      }

      for (const track of ["womenswear", "gender-neutral"] as const) {
        for (const swatchId of [
          "dusty-teal",
          "plum",
          "powder-pink",
          "cool-mint",
        ] as const) {
          const kept = reduceToGarmentGamut(
            swatchFromId(swatchId, "accent"),
            garmentType,
            track,
            lightCool,
          );
          expect(kept?.sourceRetailTier).toBe("common");
          expect(kept?.reducedFrom).toBeUndefined();
          expect(kept?.swatch.name).toBe(SWATCH_CATALOG[swatchId].name);
        }
      }
    }

    // Cardigan-specific niche laneOverrides: Sage and Pine Green reduce cleanly.
    const coolSageCardigan = reduceToGarmentGamut(
      swatchFromId("sage", "top"),
      "cardigan",
      "menswear",
      lightCool,
    );
    expect(coolSageCardigan?.reducedFrom).toBe("sage");
    expect(coolSageCardigan?.swatch.name).toBe("Olive");
    expect(coolSageCardigan?.swatch.hex).toBe(SWATCH_CATALOG["cool-olive"].hex);

    const warmSageCardigan = reduceToGarmentGamut(
      swatchFromId("sage", "top"),
      "cardigan",
      "menswear",
      lightWarm,
    );
    expect(warmSageCardigan?.reducedFrom).toBe("sage");
    expect(warmSageCardigan?.swatch.name).toBe("Olive");
    expect(warmSageCardigan?.swatch.hex).toBe(SWATCH_CATALOG["warm-olive"].hex);

    const avoidOliveSageCardigan = reduceToGarmentGamut(
      swatchFromId("sage", "top"),
      "cardigan",
      "menswear",
      avoidOliveLightCool,
    );
    expect(avoidOliveSageCardigan?.reducedFrom).toBe("sage");
    expect(avoidOliveSageCardigan?.swatch.name).toBe("Forest Green");

    const coolPineCardigan = reduceToGarmentGamut(
      swatchFromId("pine-green", "top"),
      "cardigan",
      "menswear",
      lightCool,
    );
    expect(coolPineCardigan?.reducedFrom).toBe("pine-green");
    expect(coolPineCardigan?.swatch.name).toBe("Navy");

    const warmPineCardigan = reduceToGarmentGamut(
      swatchFromId("pine-green", "top"),
      "cardigan",
      "menswear",
      midWarm,
    );
    expect(warmPineCardigan?.reducedFrom).toBe("pine-green");
    expect(warmPineCardigan?.swatch.name).toBe("Forest Green");

    // Sweater keeps Sage and Pine Green unreduced as menswear common.
    for (const commonId of ["sage", "pine-green"] as const) {
      const kept = reduceToGarmentGamut(
        swatchFromId(commonId, "top"),
        "sweater",
        "menswear",
        lightCool,
      );
      expect(kept?.sourceRetailTier).toBe("common");
      expect(kept?.reducedFrom).toBeUndefined();
      expect(kept?.swatch.name).toBe(SWATCH_CATALOG[commonId].name);
    }
  });

  it("deduplicates slot candidates cleanly and keeps native Navy ahead of reduced Dusty Teal", () => {
    const lightCool = getPalette("light-cool");
    const lightCoolHardAvoids = new Set(
      lightCool.avoid.flatMap((entry) => entry.swatchNames ?? []),
    );
    const lightCoolCautions = new Set(
      lightCool.contrastCautions.flatMap((entry) => entry.swatchNames ?? []),
    );
    const midCoolWithDustyTeal: ColorPalette = {
      ...getPalette("mid-cool"),
      swatches: [
        ...getPalette("mid-cool").swatches,
        swatchFromId("dusty-teal", "accent"),
      ],
    };

    for (const garmentType of KNITWEAR_TYPES) {
      const lightCoolCandidates = resolveSlotCandidates(
        garmentType,
        "menswear",
        lightCool,
      );
      const hexKeys = lightCoolCandidates.map((c) =>
        normalizeHex(c.swatch.hex),
      );
      expect(new Set(hexKeys).size).toBe(hexKeys.length);
      for (const candidate of lightCoolCandidates) {
        expect(candidate.swatch.name).not.toBe("Dusty Teal");
        expect(lightCoolHardAvoids.has(candidate.swatch.name)).toBe(false);
        expect(lightCoolCautions.has(candidate.swatch.name)).toBe(false);
      }

      const midCoolCandidates = resolveSlotCandidates(
        garmentType,
        "menswear",
        midCoolWithDustyTeal,
      );
      const navyCandidates = midCoolCandidates.filter(
        (candidate) =>
          normalizeHex(candidate.swatch.hex) ===
          normalizeHex(SWATCH_CATALOG.navy.hex),
      );
      expect(navyCandidates).toHaveLength(1);
      expect(navyCandidates[0]?.sourceSwatch.name).toBe("Navy");
      expect(navyCandidates[0]?.reducedFrom).toBeUndefined();
    }
  });
});
