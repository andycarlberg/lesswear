import { describe, expect, it } from "vitest";
import { SWATCH_CATALOG } from "@/data/swatchCatalog";
import { normalizeHex } from "@/lib/color";
import {
  resolveCommonToCanonicalFallback,
  resolvePalette,
  resolvePickerColorTiers,
  resolveRecordedFallbackLineage,
} from "@/lib/seeding";
import {
  COLOR_APPETITES,
  GARMENT_TYPES,
  PALETTE_IDS,
  SOCK_GARMENT_TYPES,
  type SockGarmentType,
} from "@/types/wardrobe";

const TRACKS = ["menswear", "womenswear", "gender-neutral"] as const;

const TIER_RANK: Readonly<Record<string, number>> = {
  canonical: 0,
  common: 1,
  niche: 2,
  unavailable: 3,
};

describe("resolvePickerColorTiers (#228)", () => {
  it("pins light-cool menswear blazer tiers: tier1 retail ordering and tier2 Navy for Slate Blue", () => {
    const tiers = resolvePickerColorTiers(
      "blazer",
      "menswear",
      resolvePalette("light-cool", "balanced"),
    );
    expect(
      tiers.palette.map((entry) => `${entry.swatch.name}:${entry.retailTier}`),
    ).toEqual([
      "Charcoal:canonical",
      "Light Gray:canonical",
      "Taupe:common",
      "Dark Brown:common",
      "Burgundy:common",
      "Slate Blue:niche",
      "Soft White:niche",
      "Dusty Blue:niche",
      "Sage:niche",
      "Pine Green:niche",
    ]);
    expect(tiers.retailStandIns).toHaveLength(1);
    expect(tiers.retailStandIns[0]?.swatch.name).toBe("Navy");
    expect(tiers.retailStandIns[0]?.standInForName).toBe("Slate Blue");
    expect(tiers.retailStandIns[0]?.retailTier).toBe("canonical");
    expect(tiers.retailStandIns[0]?.isMaterial).toBeUndefined();
  });

  it("pins light-cool menswear crewneck-tee tier2 as White standing in for Soft White", () => {
    const tiers = resolvePickerColorTiers(
      "crewneck-tee",
      "menswear",
      resolvePalette("light-cool", "balanced"),
    );
    expect(tiers.retailStandIns).toHaveLength(1);
    expect(tiers.retailStandIns[0]?.swatch.name).toBe("White");
    expect(tiers.retailStandIns[0]?.standInForName).toBe("Soft White");
  });

  it("pins watch tier2 material metals per palette temperature", () => {
    const coolWatch = resolvePickerColorTiers(
      "watch",
      "menswear",
      resolvePalette("light-cool", "balanced"),
    );
    expect(coolWatch.retailStandIns.map((entry) => entry.swatch.name)).toEqual([
      "Brushed Steel",
    ]);
    expect(coolWatch.retailStandIns[0]?.isMaterial).toBe(true);
    expect(coolWatch.retailStandIns[0]?.standInForName).toBeUndefined();

    const warmWatch = resolvePickerColorTiers(
      "watch",
      "menswear",
      resolvePalette("light-warm", "balanced"),
    );
    expect(warmWatch.retailStandIns.map((entry) => entry.swatch.name)).toEqual([
      "Brushed Steel",
      "Soft Gold",
    ]);
    expect(
      warmWatch.retailStandIns.every((entry) => entry.isMaterial === true),
    ).toBe(true);
  });

  it("pins light-warm menswear tank-top tier2 stand-ins with their palette sources", () => {
    const tiers = resolvePickerColorTiers(
      "tank-top",
      "menswear",
      resolvePalette("light-warm", "balanced"),
    );
    expect(
      tiers.retailStandIns.map((entry) => [
        entry.swatch.name,
        entry.standInForName,
      ]),
    ).toEqual([
      ["Charcoal", "Chocolate Brown"],
      ["Light Gray", "Tan"],
      ["White", "Off-White"],
    ]);
  });

  it("pins light-cool menswear chinos tier2 as Navy+Olive and keeps Stone in tier3", () => {
    const tiers = resolvePickerColorTiers(
      "chinos",
      "menswear",
      resolvePalette("light-cool", "balanced"),
    );
    expect(
      tiers.palette.map((entry) => `${entry.swatch.name}:${entry.retailTier}`),
    ).toEqual([
      "Charcoal:canonical",
      "Taupe:common",
      "Dark Brown:common",
      "Light Gray:common",
      "Slate Blue:niche",
      "Sage:niche",
      "Pine Green:niche",
      "Soft White:unavailable",
      "Dusty Blue:unavailable",
      "Burgundy:unavailable",
    ]);
    expect(
      tiers.retailStandIns.map((entry) => [
        entry.swatch.name,
        entry.standInForName,
      ]),
    ).toEqual([
      ["Navy", "Slate Blue"],
      ["Olive", "Sage"],
    ]);
    const tier3Names = tiers.outsidePalette.map((entry) => entry.swatch.name);
    expect(tier3Names).toContain("Stone");
    const stone = tiers.outsidePalette.find(
      (entry) => entry.swatch.name === "Stone",
    );
    expect(stone?.retailTier).toBe("canonical");
  });

  it("keeps the palette-temperature Olive variant when duplicate display names reach tier3", () => {
    const coolOlive = resolvePickerColorTiers(
      "jeans",
      "menswear",
      resolvePalette("light-cool", "balanced"),
    ).outsidePalette.find((entry) => entry.swatch.name === "Olive");
    expect(coolOlive?.swatch.hex).toBe("#555D4D");

    const warmOlive = resolvePickerColorTiers(
      "tank-top",
      "menswear",
      resolvePalette("light-warm", "balanced"),
    ).outsidePalette.find((entry) => entry.swatch.name === "Olive");
    expect(warmOlive?.swatch.hex).toBe("#5D6142");
  });

  it("sweeps 8 palettes × 3 tracks × 56 garments × 3 appetites for tier invariants", () => {
    const violations: string[] = [];
    for (const paletteId of PALETTE_IDS) {
      for (const appetite of COLOR_APPETITES) {
        for (const track of TRACKS) {
          const palette = resolvePalette(paletteId, appetite, undefined, track);
          const tier1Hexes = new Set(
            palette.swatches.map((swatch) => normalizeHex(swatch.hex)),
          );
          for (const garmentType of GARMENT_TYPES) {
            const label = `${paletteId}/${appetite}/${track}/${garmentType}`;
            const tiers = resolvePickerColorTiers(garmentType, track, palette);

            if (tiers.palette.length !== palette.swatches.length) {
              violations.push(
                `${label}: tier1 dropped a palette swatch (${tiers.palette.length} of ${palette.swatches.length})`,
              );
            }
            let lastRank = -1;
            for (const entry of tiers.palette) {
              const rank = TIER_RANK[entry.retailTier];
              if (rank === undefined || rank < lastRank) {
                violations.push(
                  `${label}: tier1 ordering regression at ${entry.swatch.name} (${entry.retailTier})`,
                );
              }
              lastRank = rank ?? -1;
            }

            for (const entry of tiers.retailStandIns) {
              if (entry.retailTier !== "canonical") {
                violations.push(
                  `${label}: tier2 ${entry.swatch.name} is ${entry.retailTier}, not canonical`,
                );
              }
              if (tier1Hexes.has(normalizeHex(entry.swatch.hex))) {
                violations.push(
                  `${label}: tier2 ${entry.swatch.name} duplicates a tier1 hex`,
                );
              }
            }

            const seenHexes = new Map<string, string>();
            for (const entry of [
              ...tiers.palette,
              ...tiers.retailStandIns,
              ...tiers.outsidePalette,
            ]) {
              const hex = normalizeHex(entry.swatch.hex);
              const prior = seenHexes.get(hex);
              if (prior !== undefined) {
                violations.push(
                  `${label}: duplicate hex ${hex} across tiers (${prior} and ${entry.swatch.name})`,
                );
              }
              seenHexes.set(hex, entry.swatch.name);
            }

            const tier3Names = new Set<string>();
            for (const entry of tiers.outsidePalette) {
              if (tier3Names.has(entry.swatch.name)) {
                violations.push(
                  `${label}: duplicate tier3 display name ${entry.swatch.name}`,
                );
              }
              tier3Names.add(entry.swatch.name);
            }
          }
        }
      }
    }
    expect(violations, violations.slice(0, 10).join("\n")).toEqual([]);
  });

  it("every resolvable common→canonical tap is sheet-recordable: non-member targets validate as lineage, member targets are direct picks (#228 review)", () => {
    // Write/read consistency: the sheet records colorFallbackFrom only when
    // the read-side lineage validation accepts it. A tap target that is
    // itself a palette member is treated as a direct pick (in-palette by
    // hex, no provenance needed), so the contract is: for every tap
    // resolution, the target is EITHER a palette member OR its recorded
    // lineage validates.
    const violations: string[] = [];
    for (const paletteId of PALETTE_IDS) {
      const palette = resolvePalette(paletteId, "balanced");
      const memberHexes = new Set(
        palette.swatches.map((swatch) => normalizeHex(swatch.hex)),
      );
      for (const track of TRACKS) {
        for (const garmentType of GARMENT_TYPES) {
          const label = `${paletteId}/${track}/${garmentType}`;
          const tiers = resolvePickerColorTiers(garmentType, track, palette);
          for (const entry of [...tiers.palette, ...tiers.outsidePalette]) {
            // The sheet's fallback chip renders only for in-palette non-sock
            // drafts (isDraftSock and isDraftInPalette gate the advisory
            // slot), so only member non-sock currents can ever reach the tap.
            if (SOCK_GARMENT_TYPES.includes(garmentType as SockGarmentType)) {
              continue;
            }
            if (!memberHexes.has(normalizeHex(entry.swatch.hex))) {
              continue;
            }
            if (entry.retailTier !== "common") {
              continue;
            }
            const tap = resolveCommonToCanonicalFallback({
              garmentType,
              track,
              palette,
              colorHex: entry.swatch.hex,
              colorName: entry.swatch.name,
            });
            if (tap === null) {
              continue;
            }
            if (memberHexes.has(normalizeHex(tap.swatch.hex))) {
              continue;
            }
            const lineage = resolveRecordedFallbackLineage(
              tap.fromName,
              tap.swatch.hex,
              garmentType,
              track,
              palette,
            );
            if (lineage === null) {
              violations.push(
                `${label}: tap target ${tap.swatch.name} (from ${tap.fromName}) is non-member but lineage validation rejects the record`,
              );
            }
          }
        }
      }
    }
    expect(violations, violations.slice(0, 10).join("\n")).toEqual([]);
  });
});

describe("resolveCommonToCanonicalFallback (#228)", () => {
  const lightCool = resolvePalette("light-cool", "balanced");

  it("records Taupe chinos on light-cool as the Stone stand-in with fromName Taupe", () => {
    const fallback = resolveCommonToCanonicalFallback({
      garmentType: "chinos",
      track: "menswear",
      palette: lightCool,
      colorHex: SWATCH_CATALOG.taupe.hex,
      colorName: "Taupe",
    });
    expect(fallback?.swatch.name).toBe("Stone");
    expect(fallback?.swatch.hex).toBe("#B9B8B2");
    expect(fallback?.swatch.role).toBe("anchor");
    expect(fallback?.swatchId).toBe("stone");
    expect(fallback?.fromName).toBe("Taupe");
  });

  it("records a custom-labeled Taupe hex as fromName Taupe, never the user label", () => {
    const fallback = resolveCommonToCanonicalFallback({
      garmentType: "chinos",
      track: "menswear",
      palette: lightCool,
      colorHex: "#83766B",
      colorName: "Mushroom",
    });
    expect(fallback?.fromName).toBe("Taupe");
    expect(fallback?.swatchId).toBe("stone");
  });

  it("soft-prefers sibling-unused candidates: jeans Dark Indigo yields to Navy on sibling use, and Taupe chinos soft-prefer back to Stone", () => {
    // Slate Blue jeans on mid-cool carries TWO temp0 canonical candidates
    // (Dark Indigo and Navy), so the sibling preference picks the nearest
    // unused one rather than only soft-prefering back to a lone candidate.
    const midCool = resolvePalette(
      "mid-cool",
      "balanced",
      undefined,
      "menswear",
    );
    expect(
      resolveCommonToCanonicalFallback({
        garmentType: "jeans",
        track: "menswear",
        palette: midCool,
        colorHex: SWATCH_CATALOG["slate-blue"].hex,
        colorName: "Slate Blue",
      })?.swatchId,
    ).toBe("dark-indigo");
    expect(
      resolveCommonToCanonicalFallback({
        garmentType: "jeans",
        track: "menswear",
        palette: midCool,
        colorHex: SWATCH_CATALOG["slate-blue"].hex,
        colorName: "Slate Blue",
        siblingHexes: [normalizeHex(SWATCH_CATALOG["dark-indigo"].hex)],
      })?.swatchId,
    ).toBe("navy");

    // Taupe chinos on light-cool has Stone as its ONLY temp0 candidate: with
    // every candidate sibling-used, the fallback soft-prefers back to the
    // nearest temp0 candidate instead of dropping to a temp1 (warm) swatch.
    for (const siblingHexes of [
      [SWATCH_CATALOG.stone.hex],
      [SWATCH_CATALOG.stone.hex, SWATCH_CATALOG.khaki.hex],
    ]) {
      const fallback = resolveCommonToCanonicalFallback({
        garmentType: "chinos",
        track: "menswear",
        palette: lightCool,
        colorHex: SWATCH_CATALOG.taupe.hex,
        colorName: "Taupe",
        siblingHexes,
      });
      expect(fallback?.swatchId).toBe("stone");
      expect(fallback?.fromName).toBe("Taupe");
    }
  });

  it("returns null for uncataloged hexes and non-common currents", () => {
    for (const options of [
      {
        garmentType: "chinos",
        track: "menswear",
        palette: lightCool,
        colorHex: "#123456",
        colorName: "Custom Mix",
      },
      {
        garmentType: "crewneck-tee",
        track: "menswear",
        palette: lightCool,
        colorHex: SWATCH_CATALOG["soft-white"].hex,
        colorName: "Soft White",
      },
      {
        garmentType: "blazer",
        track: "menswear",
        palette: lightCool,
        colorHex: SWATCH_CATALOG["slate-blue"].hex,
        colorName: "Slate Blue",
      },
      {
        garmentType: "chinos",
        track: "menswear",
        palette: lightCool,
        colorHex: SWATCH_CATALOG.navy.hex,
        colorName: "Navy",
      },
      {
        garmentType: "jeans",
        track: "menswear",
        palette: lightCool,
        colorHex: SWATCH_CATALOG["cool-olive"].hex,
        colorName: "Olive",
      },
    ] as const) {
      expect(
        resolveCommonToCanonicalFallback(options),
        `colorHex ${options.colorHex} on ${options.garmentType}`,
      ).toBeNull();
    }
  });

  it("returns null on long-sleeve-tee menswear, where gamut reduction is disabled", () => {
    const lightCoolPalette = lightCool;
    // Navy is canonical there, so the common-tier gate alone already blocks it.
    expect(
      resolveCommonToCanonicalFallback({
        garmentType: "long-sleeve-tee",
        track: "menswear",
        palette: lightCoolPalette,
        colorHex: SWATCH_CATALOG.navy.hex,
        colorName: "Navy",
      }),
    ).toBeNull();
    // Taupe is common on long-sleeve-tee menswear — only the enabled gate
    // blocks this from walking to a canonical stand-in.
    expect(
      resolveCommonToCanonicalFallback({
        garmentType: "long-sleeve-tee",
        track: "menswear",
        palette: lightCoolPalette,
        colorHex: SWATCH_CATALOG.taupe.hex,
        colorName: "Taupe",
      }),
    ).toBeNull();
  });

  it("returns null when the common color's lane offers no canonical temp0 candidates (Sand jeans, mid-cool)", () => {
    expect(
      resolveCommonToCanonicalFallback({
        garmentType: "jeans",
        track: "menswear",
        palette: resolvePalette("mid-cool", "balanced"),
        colorHex: SWATCH_CATALOG.sand.hex,
        colorName: "Sand",
      }),
    ).toBeNull();
  });
});

describe("resolveRecordedFallbackLineage (#228)", () => {
  const lightCool = resolvePalette("light-cool", "balanced");

  it("validates recorded Taupe→Stone chinos provenance on light-cool", () => {
    const lineage = resolveRecordedFallbackLineage(
      "Taupe",
      SWATCH_CATALOG.stone.hex,
      "chinos",
      "menswear",
      lightCool,
    );
    expect(lineage).not.toBeNull();
    expect(lineage?.sourceSwatch.name).toBe("Taupe");
    expect(lineage?.sourceSwatch.role).toBe("anchor");
    expect(lineage?.reducedFrom).toBe("taupe");
    expect(lineage?.targetSwatch.name).toBe("Stone");
    expect(lineage?.targetSwatch.hex).toBe("#B9B8B2");
    expect(lineage?.cueOverride).toBeUndefined();
  });

  it("returns null when the recorded name is stale after a palette switch", () => {
    expect(
      resolveRecordedFallbackLineage(
        "Sand",
        SWATCH_CATALOG.stone.hex,
        "chinos",
        "menswear",
        lightCool,
      ),
    ).toBeNull();
  });

  it("returns null when the source swatch's retail tier is not common on that garment", () => {
    // Charcoal is canonical on chinos menswear, Slate Blue is niche on blazers.
    expect(
      resolveRecordedFallbackLineage(
        "Charcoal",
        SWATCH_CATALOG.stone.hex,
        "chinos",
        "menswear",
        lightCool,
      ),
    ).toBeNull();
    expect(
      resolveRecordedFallbackLineage(
        "Slate Blue",
        SWATCH_CATALOG.navy.hex,
        "blazer",
        "menswear",
        lightCool,
      ),
    ).toBeNull();
  });

  it("returns null for sock garments", () => {
    expect(
      resolveRecordedFallbackLineage(
        "Taupe",
        SWATCH_CATALOG.stone.hex,
        "dress-socks",
        "menswear",
        lightCool,
      ),
    ).toBeNull();
  });

  it("returns null on disabled-reduction garments even when the pair would otherwise match", () => {
    // Slate Blue is common on long-sleeve-tee menswear and the Slate Blue→Navy
    // walk is real, so only the enabled gate keeps this lineage invalid.
    expect(
      resolveRecordedFallbackLineage(
        "Slate Blue",
        SWATCH_CATALOG.navy.hex,
        "long-sleeve-tee",
        "menswear",
        lightCool,
      ),
    ).toBeNull();
  });

  it("returns null on direct-pick drift when the hex is outside the source's temp0 candidate set", () => {
    // Khaki is warm (temp1 on a cool palette) and Charcoal is a palette member.
    expect(
      resolveRecordedFallbackLineage(
        "Taupe",
        SWATCH_CATALOG.khaki.hex,
        "chinos",
        "menswear",
        lightCool,
      ),
    ).toBeNull();
    expect(
      resolveRecordedFallbackLineage(
        "Taupe",
        SWATCH_CATALOG.charcoal.hex,
        "chinos",
        "menswear",
        lightCool,
      ),
    ).toBeNull();
  });
});
