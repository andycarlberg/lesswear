import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_STARTER_ROUTINE } from "@/data/routineOptions";
import { SWATCH_CATALOG } from "@/data/swatchCatalog";
import { useWardrobeStore } from "@/hooks/useWardrobeStore";
import {
  findClosestPaletteSwatch,
  findOffPaletteItems,
  isInPaletteOrReduced,
  isItemInPalette,
  planNeedRecolor,
  suggestOffPaletteReplacement,
} from "@/lib/paletteCohesion";
import {
  buildStarterCapsule,
  getStarterTemplateForGarment,
  resolvePalette,
} from "@/lib/seeding";
import { STORAGE_KEY } from "@/lib/storage";
import type {
  ColorSwatch,
  GarmentType,
  ItemStatus,
  WardrobeItem,
} from "@/types/wardrobe";
import { PALETTE_IDS, WARDROBE_TRACKS } from "@/types/wardrobe";

function makeItem(overrides: Partial<WardrobeItem> = {}): WardrobeItem {
  const navy = SWATCH_CATALOG.navy;
  return {
    id: "item-1",
    title: "Navy Crewneck Tee",
    category: "Base Tops",
    garmentType: "crewneck-tee",
    colorName: navy.name,
    colorHex: navy.hex,
    season: "Year-Round",
    status: "Need",
    notes: "",
    ...overrides,
  };
}

describe("paletteCohesion", () => {
  it("treats all starter capsule items from mid-cool as in-palette for mid-cool", () => {
    const items = buildStarterCapsule("mid-cool");
    const palette = resolvePalette("mid-cool");

    expect(items.length).toBeGreaterThan(0);
    expect(findOffPaletteItems(items, palette)).toEqual([]);
    for (const item of items) {
      expect(isInPaletteOrReduced(item, palette)).toBe(true);
    }
  });

  it("returns only non-matching mid-cool items in original order across Need, Owned, and Upgrade", () => {
    const starter = buildStarterCapsule("mid-cool");
    const statuses: readonly ItemStatus[] = ["Need", "Owned", "Upgrade"];
    const items = starter.map((item, index) => ({
      ...item,
      status: statuses[index % statuses.length] ?? "Need",
    }));

    const warmPalette = resolvePalette("mid-warm");
    const expectedOffPalette = items.filter(
      (item) => !isInPaletteOrReduced(item, warmPalette),
    );

    const result = findOffPaletteItems(items, warmPalette);

    expect(expectedOffPalette.length).toBeGreaterThan(0);
    expect(result).toEqual(expectedOffPalette);
    expect(result.map((item) => item.id)).toEqual(
      expectedOffPalette.map((item) => item.id),
    );
    expect(new Set(result.map((item) => item.status))).toEqual(
      new Set(["Need", "Owned", "Upgrade"]),
    );
  });

  it("distinguishes same-name swatches with different hexes (cool-olive vs warm-olive)", () => {
    const coolOlive = SWATCH_CATALOG["cool-olive"];
    const warmOlive = SWATCH_CATALOG["warm-olive"];

    expect(coolOlive.name).toBe("Olive");
    expect(warmOlive.name).toBe("Olive");
    expect(coolOlive.hex).toBe("#555D4D");
    expect(warmOlive.hex).toBe("#5D6142");

    const midCoolPalette = resolvePalette("mid-cool");
    const midWarmPalette = resolvePalette("mid-warm");

    const coolOliveItem = makeItem({
      id: "cool-olive-item",
      colorName: coolOlive.name,
      colorHex: coolOlive.hex,
    });
    const warmOliveItem = makeItem({
      id: "warm-olive-item",
      colorName: warmOlive.name,
      colorHex: warmOlive.hex,
    });

    expect(isItemInPalette(coolOliveItem, midCoolPalette)).toBe(true);
    expect(isItemInPalette(warmOliveItem, midCoolPalette)).toBe(false);
    expect(
      findOffPaletteItems([coolOliveItem, warmOliveItem], midCoolPalette),
    ).toEqual([warmOliveItem]);

    expect(isItemInPalette(warmOliveItem, midWarmPalette)).toBe(true);
    expect(isItemInPalette(coolOliveItem, midWarmPalette)).toBe(false);
    expect(
      findOffPaletteItems([coolOliveItem, warmOliveItem], midWarmPalette),
    ).toEqual([coolOliveItem]);
  });

  it("matches hexes case-insensitively and trims surrounding whitespace", () => {
    const midCoolPalette = resolvePalette("mid-cool");
    const item = makeItem({
      colorName: "Navy",
      colorHex: " #1e2a3a ",
    });

    expect(isItemInPalette(item, midCoolPalette)).toBe(true);
    expect(findOffPaletteItems([item], midCoolPalette)).toEqual([]);

    const customSwatchPalette = {
      swatches: [{ name: "Navy", hex: "  #1e2a3a\t", role: "anchor" as const }],
    };
    expect(isItemInPalette({ colorHex: "#1E2A3A" }, customSwatchPalette)).toBe(
      true,
    );
  });

  it("matches strictly by hex regardless of custom or misleading colorName", () => {
    const midCoolPalette = resolvePalette("mid-cool");
    const navy = SWATCH_CATALOG.navy;

    const renamedInPaletteItem = makeItem({
      id: "renamed-in-palette",
      colorName: "Custom Midnight",
      colorHex: navy.hex,
    });
    const offPaletteHexWithPaletteName = makeItem({
      id: "off-palette-hex",
      colorName: navy.name,
      colorHex: "#FF00AA",
    });

    expect(isItemInPalette(renamedInPaletteItem, midCoolPalette)).toBe(true);
    expect(isItemInPalette(offPaletteHexWithPaletteName, midCoolPalette)).toBe(
      false,
    );
    expect(
      findOffPaletteItems(
        [renamedInPaletteItem, offPaletteHexWithPaletteName],
        midCoolPalette,
      ),
    ).toEqual([offPaletteHexWithPaletteName]);
  });

  it("flags items as off-palette when colorAppetite or mood tuning drops their swatches", () => {
    const richPalette = resolvePalette("mid-cool", "rich");
    const minimalPalette = resolvePalette("mid-cool", "minimal");

    const burgundy = SWATCH_CATALOG.burgundy;
    const slateBlue = SWATCH_CATALOG["slate-blue"];
    const sage = SWATCH_CATALOG.sage;
    const plum = SWATCH_CATALOG.plum;

    const firstAccentItem = makeItem({
      id: "accent-1",
      colorName: burgundy.name,
      colorHex: burgundy.hex,
    });
    const secondAccentItem = makeItem({
      id: "accent-2",
      colorName: slateBlue.name,
      colorHex: slateBlue.hex,
    });
    const thirdAccentItem = makeItem({
      id: "accent-3",
      colorName: sage.name,
      colorHex: sage.hex,
    });

    const items = [firstAccentItem, secondAccentItem, thirdAccentItem];

    expect(findOffPaletteItems(items, richPalette)).toEqual([]);
    expect(findOffPaletteItems(items, minimalPalette)).toEqual([
      secondAccentItem,
      thirdAccentItem,
    ]);

    const plumItem = makeItem({
      id: "accent-plum",
      colorName: plum.name,
      colorHex: plum.hex,
    });
    expect(
      findOffPaletteItems(
        [firstAccentItem, secondAccentItem, plumItem],
        resolvePalette("mid-cool", "rich", undefined, "gender-neutral"),
        "gender-neutral",
      ),
    ).toEqual([]);

    const pastelPalette = resolvePalette("mid-cool", "balanced", {
      vibrancy: "pastel",
      harmony: "balanced",
    });
    expect(isItemInPalette(firstAccentItem, pastelPalette)).toBe(false);
    expect(findOffPaletteItems(items, pastelPalette)).toEqual(items);
  });

  it("treats track-demoted base accents as in-palette without loosening appetite or tuning exclusions", () => {
    // ADR 0008: menswear overrides demote light-cool's Plum / Dusty Teal and
    // mid-warm's Deep Teal out of the active accent set, but compatibleAccents
    // keeps them valid for owned pieces on every track.
    const lightCoolMenswear = resolvePalette(
      "light-cool",
      "rich",
      undefined,
      "menswear",
    );
    const plumItem = makeItem({
      id: "owned-plum",
      colorName: SWATCH_CATALOG.plum.name,
      colorHex: SWATCH_CATALOG.plum.hex,
      status: "Owned",
    });
    const dustyTealItem = makeItem({
      id: "owned-dusty-teal",
      colorName: SWATCH_CATALOG["dusty-teal"].name,
      colorHex: SWATCH_CATALOG["dusty-teal"].hex,
      status: "Owned",
    });
    expect(isInPaletteOrReduced(plumItem, lightCoolMenswear, "menswear")).toBe(
      true,
    );
    expect(
      isInPaletteOrReduced(dustyTealItem, lightCoolMenswear, "menswear"),
    ).toBe(true);
    expect(
      findOffPaletteItems(
        [plumItem, dustyTealItem],
        lightCoolMenswear,
        "menswear",
      ),
    ).toEqual([]);

    const midWarmMenswear = resolvePalette(
      "mid-warm",
      "rich",
      undefined,
      "menswear",
    );
    const deepTealItem = makeItem({
      id: "owned-deep-teal",
      colorName: SWATCH_CATALOG["deep-teal"].name,
      colorHex: SWATCH_CATALOG["deep-teal"].hex,
      status: "Owned",
    });
    expect(
      isInPaletteOrReduced(deepTealItem, midWarmMenswear, "menswear"),
    ).toBe(true);

    // The exemption is demoted-hues only: truly off-palette colors still
    // fail, appetite-dropped override accents stay flagged, and tracks
    // without overrides never apply it (gender-neutral keeps the base
    // accents as active swatches anyway).
    const offPaletteItem = makeItem({
      id: "off-palette",
      colorName: "Hot Magenta",
      colorHex: "#FF00AA",
    });
    expect(
      isInPaletteOrReduced(offPaletteItem, lightCoolMenswear, "menswear"),
    ).toBe(false);

    const lightCoolMenswearMinimal = resolvePalette(
      "light-cool",
      "minimal",
      undefined,
      "menswear",
    );
    const powderPinkItem = makeItem({
      id: "appetite-dropped",
      colorName: SWATCH_CATALOG["powder-pink"].name,
      colorHex: SWATCH_CATALOG["powder-pink"].hex,
    });
    expect(
      isInPaletteOrReduced(
        powderPinkItem,
        lightCoolMenswearMinimal,
        "menswear",
      ),
    ).toBe(false);

    const crispCoolMenswear = resolvePalette(
      "crisp-cool",
      "rich",
      undefined,
      "menswear",
    );
    const plumItemOnCrisp = makeItem({
      id: "owned-plum-crisp",
      colorName: SWATCH_CATALOG.plum.name,
      colorHex: SWATCH_CATALOG.plum.hex,
      status: "Owned",
    });
    expect(
      isInPaletteOrReduced(plumItemOnCrisp, crispCoolMenswear, "menswear"),
    ).toBe(false);

    // Appetite scoping: an exemption only applies to a base accent the
    // resolved appetite kept live (index < activeCount). Mid-cool keeps
    // Plum exempt only under rich; minimal and balanced drop it from the
    // base window exactly like they drop override accents.
    const midCoolMenswearMinimal = resolvePalette(
      "mid-cool",
      "minimal",
      undefined,
      "menswear",
    );
    const midCoolMenswearBalanced = resolvePalette(
      "mid-cool",
      "balanced",
      undefined,
      "menswear",
    );
    const midCoolMenswearRich = resolvePalette(
      "mid-cool",
      "rich",
      undefined,
      "menswear",
    );
    expect(
      isInPaletteOrReduced(plumItem, midCoolMenswearMinimal, "menswear"),
    ).toBe(false);
    expect(
      isInPaletteOrReduced(plumItem, midCoolMenswearBalanced, "menswear"),
    ).toBe(false);
    expect(
      isInPaletteOrReduced(plumItem, midCoolMenswearRich, "menswear"),
    ).toBe(true);

    // Light-cool minimal drops both demoted hues; balanced keeps only
    // Dusty Teal (base index 1) exempt while Plum (index 2) stays flagged;
    // rich exempts both (pinned above).
    expect(
      isInPaletteOrReduced(dustyTealItem, lightCoolMenswearMinimal, "menswear"),
    ).toBe(false);
    expect(
      isInPaletteOrReduced(plumItem, lightCoolMenswearMinimal, "menswear"),
    ).toBe(false);
    const lightCoolMenswearBalanced = resolvePalette(
      "light-cool",
      "balanced",
      undefined,
      "menswear",
    );
    expect(
      isInPaletteOrReduced(
        dustyTealItem,
        lightCoolMenswearBalanced,
        "menswear",
      ),
    ).toBe(true);
    expect(
      isInPaletteOrReduced(plumItem, lightCoolMenswearBalanced, "menswear"),
    ).toBe(false);

    // Default-tuning gate: pastel mood tuning replaces the accent plan, so
    // the demotion exemption never applies to a tuned palette.
    const pastelTuning = { vibrancy: "pastel", harmony: "balanced" } as const;
    const midCoolMenswearPastel = resolvePalette(
      "mid-cool",
      "rich",
      pastelTuning,
      "menswear",
    );
    const lightCoolMenswearPastel = resolvePalette(
      "light-cool",
      "rich",
      pastelTuning,
      "menswear",
    );
    expect(
      isInPaletteOrReduced(plumItem, midCoolMenswearPastel, "menswear"),
    ).toBe(false);
    expect(
      isInPaletteOrReduced(dustyTealItem, midCoolMenswearPastel, "menswear"),
    ).toBe(false);
    expect(
      isInPaletteOrReduced(plumItem, lightCoolMenswearPastel, "menswear"),
    ).toBe(false);
    expect(
      isInPaletteOrReduced(dustyTealItem, lightCoolMenswearPastel, "menswear"),
    ).toBe(false);
  });

  it("returns an empty array for empty items and never mutates inputs", () => {
    const midCoolPalette = resolvePalette("mid-cool");
    expect(findOffPaletteItems([], midCoolPalette)).toEqual([]);

    const navy = SWATCH_CATALOG.navy;
    const first = Object.freeze(
      makeItem({
        id: "frozen-1",
        colorName: navy.name,
        colorHex: " #1e2a3a ",
        status: "Owned",
      }),
    );
    const second = Object.freeze(
      makeItem({
        id: "frozen-2",
        colorName: "Rust",
        colorHex: "#A64B2A",
        status: "Upgrade",
      }),
    );
    const inputItems = Object.freeze([first, second]);
    const snapshot = structuredClone([...inputItems]);

    const result = findOffPaletteItems(inputItems, midCoolPalette);

    expect(result).toEqual([second]);
    expect(result).not.toBe(inputItems);
    expect(inputItems).toEqual(snapshot);
  });

  it("excludes colorEdited: true items from the off-palette list (#112)", () => {
    const midCoolPalette = resolvePalette("mid-cool");
    const rust = SWATCH_CATALOG.rust;
    const navy = SWATCH_CATALOG.navy;

    const keptItem = makeItem({
      id: "kept-1",
      title: "Rust Overshirt",
      colorName: rust.name,
      colorHex: rust.hex,
      status: "Owned",
      colorEdited: true,
    });
    const unkeptItem: WardrobeItem = {
      ...keptItem,
      id: "unkept-1",
      colorEdited: undefined,
    };
    const inPaletteItem = makeItem({
      id: "in-1",
      colorName: navy.name,
      colorHex: navy.hex,
      status: "Need",
    });
    const laterOffItem = makeItem({
      id: "off-later-1",
      title: "Hot Magenta Tee",
      colorName: "Hot Magenta",
      colorHex: "#FF00AA",
      status: "Need",
    });

    expect(findOffPaletteItems([keptItem], midCoolPalette)).toEqual([]);
    expect(findOffPaletteItems([unkeptItem], midCoolPalette)).toEqual([
      unkeptItem,
    ]);

    // Exclusion must not disturb the relative order of the survivors.
    const result = findOffPaletteItems(
      [inPaletteItem, keptItem, laterOffItem, unkeptItem],
      midCoolPalette,
    );
    expect(result.map((item) => item.id)).toEqual(["off-later-1", "unkept-1"]);
  });
});

describe("findClosestPaletteSwatch", () => {
  it("matches perceptually closest swatches in OKLab (espresso -> dark brown over navy, cream -> soft white)", () => {
    const midCoolPalette = resolvePalette("mid-cool");
    const espresso = SWATCH_CATALOG.espresso;
    const darkBrown = SWATCH_CATALOG["dark-brown"];
    const cream = SWATCH_CATALOG.cream;
    const softWhite = SWATCH_CATALOG["soft-white"];

    const espressoMatch = findClosestPaletteSwatch(
      { colorHex: espresso.hex },
      midCoolPalette,
    );
    expect(espressoMatch?.hex).toBe(darkBrown.hex);
    expect(espressoMatch?.name).toBe(darkBrown.name);

    const creamMatch = findClosestPaletteSwatch(
      { colorHex: ` ${cream.hex.toLowerCase()} ` },
      midCoolPalette,
    );
    expect(creamMatch?.hex).toBe(softWhite.hex);
    expect(creamMatch?.name).toBe(softWhite.name);
  });

  it("returns null for empty swatches, invalid item hexes, or palettes with no valid swatch hexes", () => {
    const midCoolPalette = resolvePalette("mid-cool");

    expect(
      findClosestPaletteSwatch({ colorHex: "#1E2A3A" }, { swatches: [] }),
    ).toBeNull();
    expect(
      findClosestPaletteSwatch({ colorHex: "navy" }, midCoolPalette),
    ).toBeNull();
    expect(
      findClosestPaletteSwatch({ colorHex: "#12345" }, midCoolPalette),
    ).toBeNull();
    expect(
      findClosestPaletteSwatch({ colorHex: "" }, midCoolPalette),
    ).toBeNull();
    expect(
      findClosestPaletteSwatch(
        { colorHex: "#1E2A3A" },
        { swatches: [{ name: "Broken", hex: "not-a-hex", role: "anchor" }] },
      ),
    ).toBeNull();
  });

  it("breaks exact distance ties deterministically in favor of the earlier swatch", () => {
    const firstBlack: ColorSwatch = {
      name: "First Black",
      hex: "#000000",
      role: "anchor",
    };
    const duplicateBlack: ColorSwatch = {
      name: "Second Black",
      hex: "#000000",
      role: "top",
    };
    const white: ColorSwatch = {
      name: "White",
      hex: "#FFFFFF",
      role: "top",
    };

    expect(
      findClosestPaletteSwatch(
        { colorHex: "#000000" },
        { swatches: [white, firstBlack, duplicateBlack] },
      ),
    ).toBe(firstBlack);

    // Gray equidistant in lightness/chromacity: verify strict `<` keeps first tie winner.
    const lowChannel: ColorSwatch = {
      name: "Low",
      hex: "#7F7F7F",
      role: "anchor",
    };
    const sameChannel: ColorSwatch = {
      name: "Low Duplicate",
      hex: "#7F7F7F",
      role: "top",
    };
    expect(
      findClosestPaletteSwatch(
        { colorHex: "#808080" },
        { swatches: [lowChannel, sameChannel] },
      ),
    ).toBe(lowChannel);
  });
});

describe("planNeedRecolor", () => {
  it("targets only off-palette Need items in input order without mutating inputs", () => {
    const midCoolPalette = resolvePalette("mid-cool");
    const navy = SWATCH_CATALOG.navy;
    const espresso = SWATCH_CATALOG.espresso;
    const cream = SWATCH_CATALOG.cream;

    const inPaletteNeed = Object.freeze(
      makeItem({
        id: "in-palette-need",
        garmentType: "chinos",
        colorName: navy.name,
        colorHex: navy.hex,
        status: "Need",
      }),
    );
    const offPaletteOwned = Object.freeze(
      makeItem({
        id: "off-palette-owned",
        garmentType: "chinos",
        colorName: espresso.name,
        colorHex: espresso.hex,
        status: "Owned",
      }),
    );
    const offPaletteNeedFirst = Object.freeze(
      makeItem({
        id: "off-palette-need-1",
        title: `${espresso.name} Chinos`,
        garmentType: "chinos",
        colorName: espresso.name,
        colorHex: espresso.hex,
        status: "Need",
      }),
    );
    const offPaletteUpgrade = Object.freeze(
      makeItem({
        id: "off-palette-upgrade",
        garmentType: "chinos",
        colorName: cream.name,
        colorHex: cream.hex,
        status: "Upgrade",
      }),
    );
    const offPaletteNeedSecond = Object.freeze(
      makeItem({
        id: "off-palette-need-2",
        title: "Goodfellow & Co Chinos in Cream",
        garmentType: "chinos",
        colorName: cream.name,
        colorHex: cream.hex,
        status: "Need",
      }),
    );

    const inputItems = Object.freeze([
      inPaletteNeed,
      offPaletteOwned,
      offPaletteNeedFirst,
      offPaletteUpgrade,
      offPaletteNeedSecond,
    ]);
    const snapshot = structuredClone([...inputItems]);

    const plan = planNeedRecolor(inputItems, midCoolPalette);

    expect(plan).toHaveLength(2);
    expect(plan.map((change) => change.item.id)).toEqual([
      "off-palette-need-1",
      "off-palette-need-2",
    ]);
    // #189: Charcoal leads canonical chinos in mid-cool (skipping Navy already in-palette).
    expect(plan[0]?.targetSwatch.name).toBe("Charcoal");
    expect(plan[0]?.nextTitle).toBe("Charcoal Chinos");
    expect(plan[1]?.targetSwatch.name).toBe("Stone");
    expect(plan[1]?.nextTitle).toBeUndefined();
    for (const change of plan) {
      expect(midCoolPalette.swatches).toContain(change.targetSwatch);
    }
    expect(inputItems).toEqual(snapshot);
  });

  it("skips off-palette Need items when swatches are empty or minimal swatch-only hex is invalid", () => {
    const midCoolPalette = resolvePalette("mid-cool");
    const invalidHexNeed = makeItem({
      id: "invalid-hex-need",
      colorName: "Mystery",
      colorHex: "invalid",
      status: "Need",
    });

    expect(
      planNeedRecolor([invalidHexNeed], { swatches: midCoolPalette.swatches }),
    ).toEqual([]);
    expect(
      planNeedRecolor(
        [makeItem({ id: "valid-off", colorHex: "#FF00AA", status: "Need" })],
        { swatches: [] },
      ),
    ).toEqual([]);
  });

  it("updates only exact default color-prefixed titles and preserves custom titles", () => {
    const warmEarth = resolvePalette("mid-warm");
    const navy = SWATCH_CATALOG.navy;
    const lightBlue = SWATCH_CATALOG["light-blue"];

    const defaultTitledTee = makeItem({
      id: "default-tee",
      title: "Navy T-Shirt",
      category: "Base Tops",
      garmentType: "crewneck-tee",
      colorName: navy.name,
      colorHex: navy.hex,
      status: "Need",
    });
    const customTitledTee = makeItem({
      id: "custom-tee",
      title: "Goodfellow & Co Crewneck tee in Navy",
      category: "Base Tops",
      garmentType: "crewneck-tee",
      colorName: lightBlue.name,
      colorHex: lightBlue.hex,
      status: "Need",
    });

    const plan = planNeedRecolor(
      [defaultTitledTee, customTitledTee],
      warmEarth,
    );
    expect(plan).toHaveLength(2);
    expect(plan[0]?.nextTitle).toBe(`${plan[0]?.targetSwatch.name} T-Shirt`);
    expect(plan[1]?.nextTitle).toBeUndefined();
  });

  it("excludes kept (colorEdited) Need pieces from the plan on curated and closest-match paths (#112)", () => {
    const midCoolPalette = resolvePalette("mid-cool");
    const navy = SWATCH_CATALOG.navy;
    const rust = SWATCH_CATALOG.rust;

    const inPaletteNeed = makeItem({
      id: "in-palette-need",
      title: "Navy Chinos",
      category: "Bottoms",
      garmentType: "chinos",
      colorName: navy.name,
      colorHex: navy.hex,
      status: "Need",
    });
    const keptNeed = makeItem({
      id: "kept-need",
      title: "Rust Chinos",
      category: "Bottoms",
      garmentType: "chinos",
      colorName: rust.name,
      colorHex: rust.hex,
      status: "Need",
      colorEdited: true,
    });
    const unkeptNeed = makeItem({
      id: "unkept-need",
      title: "Mustard Chinos",
      category: "Bottoms",
      garmentType: "chinos",
      colorName: "Mustard",
      colorHex: "#C4912C",
      status: "Need",
    });

    // Full ColorPalette input: the curated planner path.
    const curatedPlan = planNeedRecolor(
      [keptNeed, unkeptNeed, inPaletteNeed],
      midCoolPalette,
    );
    expect(curatedPlan).toHaveLength(1);
    expect(curatedPlan[0]?.item.id).toBe("unkept-need");

    // Swatch-only input: the closest-OKLab fallback path.
    const closestPlan = planNeedRecolor([keptNeed, unkeptNeed, inPaletteNeed], {
      swatches: midCoolPalette.swatches,
    });
    expect(closestPlan).toHaveLength(1);
    expect(closestPlan[0]?.item.id).toBe("unkept-need");
  });
});

describe("useWardrobeStore recolorItems", () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  it("updates only colorName and colorHex for matching item IDs and preserves all other fields", () => {
    const { result } = renderHook(() => useWardrobeStore());

    let firstId = "";
    let secondId = "";
    act(() => {
      firstId = result.current.addItem({
        title: "Custom Chinos",
        category: "Bottoms",
        garmentType: "chinos",
        colorName: "Espresso",
        colorHex: "#3B261D",
        season: "Cold",
        status: "Need",
        notes: "Slim tapered fit",
      }).id;
      secondId = result.current.addItem({
        title: "Owned Button-Down Shirt",
        category: "Base Tops",
        garmentType: "button-down",
        colorName: "Cream",
        colorHex: "#EAE2D0",
        season: "Warm",
        status: "Owned",
        notes: "Keep as is",
      }).id;
    });

    act(() => {
      result.current.recolorItems([
        {
          id: firstId,
          colorName: "Dark Brown",
          colorHex: "#4A372D",
          title: "Dark Brown Chinos",
        },
        { id: "missing-id", colorName: "Navy", colorHex: "#1E2A3A" },
      ]);
    });

    const updatedFirst = result.current.state.items.find(
      (item) => item.id === firstId,
    );
    const untouchedSecond = result.current.state.items.find(
      (item) => item.id === secondId,
    );

    expect(updatedFirst).toEqual({
      id: firstId,
      title: "Dark Brown Chinos",
      category: "Bottoms",
      garmentType: "chinos",
      colorName: "Dark Brown",
      colorHex: "#4A372D",
      season: "Cold",
      status: "Need",
      notes: "Slim tapered fit",
      updatedAt: expect.any(Number),
    });
    expect(untouchedSecond).toEqual({
      id: secondId,
      title: "Owned Button-Down Shirt",
      category: "Base Tops",
      garmentType: "button-down",
      colorName: "Cream",
      colorHex: "#EAE2D0",
      season: "Warm",
      status: "Owned",
      notes: "Keep as is",
      updatedAt: expect.any(Number),
    });
  });

  it("carries generated finish notes through recolors and preserves user-authored notes", () => {
    const { result } = renderHook(() => useWardrobeStore());
    const sneakerTemplate = getStarterTemplateForGarment("sneakers");
    if (sneakerTemplate === undefined) {
      throw new Error("sneakers starter template must exist");
    }
    const lightGray = SWATCH_CATALOG["light-gray"];

    let generatedId = "";
    let authoredId = "";
    act(() => {
      generatedId = result.current.addItem({
        title: "Soft White Sneakers",
        category: "Shoes",
        garmentType: "sneakers",
        colorName: "Soft White",
        colorHex: "#F4F1EA",
        season: "Year-Round",
        status: "Need",
        notes: sneakerTemplate.notes,
      }).id;
      authoredId = result.current.addItem({
        title: "Taupe Sneakers",
        category: "Shoes",
        garmentType: "sneakers",
        colorName: "Taupe",
        colorHex: "#83766B",
        season: "Year-Round",
        status: "Need",
        notes: "My favorite beat-up trainers",
      }).id;
    });

    act(() => {
      result.current.recolorItems([
        {
          id: generatedId,
          colorName: lightGray.name,
          colorHex: lightGray.hex,
        },
        {
          id: authoredId,
          colorName: lightGray.name,
          colorHex: lightGray.hex,
        },
      ]);
    });

    const recoloredGenerated = result.current.state.items.find(
      (item) => item.id === generatedId,
    );
    const recoloredAuthored = result.current.state.items.find(
      (item) => item.id === authoredId,
    );

    // Legacy seeded notes are cleared to "" on recolor.
    expect(recoloredGenerated?.colorName).toBe(lightGray.name);
    expect(recoloredGenerated?.notes).toBe("");

    // User-authored notes are never rewritten by a recolor.
    expect(recoloredAuthored?.notes).toBe("My favorite beat-up trainers");
  });

  it("no-ops on empty updates or unmatched IDs without rewriting localStorage", () => {
    const { result } = renderHook(() => useWardrobeStore());

    act(() => {
      result.current.loadStarterCapsule("mid-cool");
    });

    const initialItems = result.current.state.items;
    const setItemSpy = vi.spyOn(Storage.prototype, "setItem");

    act(() => {
      result.current.recolorItems([]);
      result.current.recolorItems([
        { id: "non-existent", colorName: "Navy", colorHex: "#1E2A3A" },
      ]);
    });

    expect(result.current.state.items).toBe(initialItems);
    expect(setItemSpy).not.toHaveBeenCalled();
  });

  it("respects persistenceBlocked when storage failed to load", () => {
    const corrupt = "{corrupt-json";
    window.localStorage.setItem(STORAGE_KEY, corrupt);

    const { result } = renderHook(() => useWardrobeStore());
    expect(result.current.persistenceBlocked).toBe(true);

    let addedId = "";
    act(() => {
      addedId = result.current.addItem({
        title: "Need Tee",
        category: "Base Tops",
        garmentType: "crewneck-tee",
        colorName: "Cream",
        colorHex: "#EAE2D0",
        season: "Year-Round",
        status: "Need",
        notes: "",
      }).id;
    });

    act(() => {
      result.current.recolorItems([
        { id: addedId, colorName: "Soft White", colorHex: "#EFEDE8" },
      ]);
    });

    expect(
      result.current.state.items.find((item) => item.id === addedId)?.colorHex,
    ).toBe("#EFEDE8");
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(corrupt);
  });
});

describe("suggestOffPaletteReplacement", () => {
  it("never suggests Pine Green for menswear jeans (Need or Owned) and skips covered slots for Need", () => {
    const classicCool = resolvePalette("mid-cool");
    const forestGreen = SWATCH_CATALOG["forest-green"];
    const navy = SWATCH_CATALOG.navy;

    const needJeans = makeItem({
      id: "need-jeans",
      title: "Forest Green Jeans",
      garmentType: "jeans",
      colorName: forestGreen.name,
      colorHex: forestGreen.hex,
      status: "Need",
    });

    const needSuggestion = suggestOffPaletteReplacement(
      needJeans,
      classicCool,
      [],
      { wardrobeTrack: "menswear" },
    );
    expect(needSuggestion?.reason).toBe("curated-need");
    expect(needSuggestion?.swatch.name).toBe("Navy");
    expect(needSuggestion?.nextTitle).toBe("Navy Jeans");

    const ownedNavyJeans = makeItem({
      id: "owned-navy-jeans",
      title: "Navy Jeans",
      garmentType: "jeans",
      colorName: navy.name,
      colorHex: navy.hex,
      status: "Owned",
    });
    const secondNeedSuggestion = suggestOffPaletteReplacement(
      needJeans,
      classicCool,
      [ownedNavyJeans, needJeans],
      { wardrobeTrack: "menswear" },
    );
    expect(secondNeedSuggestion?.reason).toBe("curated-need");
    expect(secondNeedSuggestion?.swatch.name).toBe("Charcoal");
    expect(secondNeedSuggestion?.nextTitle).toBe("Charcoal Jeans");

    const customOwnedJeans = makeItem({
      id: "owned-forest-jeans",
      title: "Goodfellow & Co Jeans in Forest Green",
      garmentType: "jeans",
      colorName: forestGreen.name,
      colorHex: forestGreen.hex,
      status: "Owned",
    });
    const ownedSuggestion = suggestOffPaletteReplacement(
      customOwnedJeans,
      classicCool,
      [customOwnedJeans],
      { wardrobeTrack: "menswear" },
    );
    expect(ownedSuggestion?.reason).toBe("closest-match");
    expect(ownedSuggestion?.swatch.name).not.toBe("Pine Green");
    expect(["Navy", "Charcoal", "Stone"]).toContain(
      ownedSuggestion?.swatch.name,
    );
    expect(ownedSuggestion?.nextTitle).toBeUndefined();
  });

  it("recognizes cross-track default title suffixes when track changes", () => {
    const warmEarth = resolvePalette("mid-warm");
    const stone = SWATCH_CATALOG.stone;
    const menswearShorts = makeItem({
      id: "mens-shorts",
      title: "Stone Chino Shorts",
      category: "Bottoms",
      garmentType: "shorts",
      colorName: stone.name,
      colorHex: stone.hex,
      status: "Need",
    });

    const plan = planNeedRecolor([menswearShorts], warmEarth, {
      wardrobeTrack: "womenswear",
    });
    expect(plan).toHaveLength(1);
    expect(plan[0]?.nextTitle).toBe(
      `${plan[0]?.targetSwatch.name} Chino Shorts`,
    );
  });

  it("does not count a non-statement hex with a statement colorName as a vivid slot", () => {
    const vividCool = resolvePalette("mid-cool", "balanced", {
      vibrancy: "vivid",
      harmony: "balanced",
    });
    const softWhite = SWATCH_CATALOG["soft-white"];
    const rust = SWATCH_CATALOG.rust;

    const customLabeledOwned = makeItem({
      id: "owned-softwhite-custom-label",
      title: "Custom Tee",
      category: "Base Tops",
      garmentType: "crewneck-tee",
      colorName: "Hyper Magenta",
      colorHex: softWhite.hex,
      status: "Owned",
    });
    const offPaletteNeedPolo = makeItem({
      id: "need-rust-polo",
      title: "Rust Polo",
      category: "Base Tops",
      garmentType: "polo",
      colorName: rust.name,
      colorHex: rust.hex,
      status: "Need",
    });

    const plan = planNeedRecolor(
      [customLabeledOwned, offPaletteNeedPolo],
      vividCool,
      {
        colorAppetite: "balanced",
        tuning: { vibrancy: "vivid", harmony: "balanced" },
      },
    );
    expect(plan).toHaveLength(1);
    // Vivid-mode polo #1 now leads with blueAnchor (Navy); the hex-authoritative
    // vivid-slot accounting itself is unchanged.
    expect(plan[0]?.targetSwatch.name).toBe("Navy");

    // Audit review hardening: the assertion above passed regardless of whether
    // the mislabeled tee was counted as a vivid slot (polo #1 is Navy either
    // way). Cover rotation candidates #1/#2 with in-palette polos so the
    // recolor reaches the statement ordinal, then discriminate: with the
    // mislabeled (non-statement hex) tee the hex-authoritative accounting
    // leaves the vivid caps open and the polo takes Hyper Magenta; with a
    // genuine statement hex tee the caps close and the polo stays
    // non-statement.
    const navy = SWATCH_CATALOG.navy;
    const white = SWATCH_CATALOG.white;
    const hyperMagenta = SWATCH_CATALOG["hyper-magenta"];
    const inPalettePolos = [
      makeItem({
        id: "owned-navy-polo",
        title: "Navy Polo",
        category: "Base Tops",
        garmentType: "polo",
        colorName: navy.name,
        colorHex: navy.hex,
        status: "Owned",
      }),
      makeItem({
        id: "owned-white-polo",
        title: "White Polo",
        category: "Base Tops",
        garmentType: "polo",
        colorName: white.name,
        colorHex: white.hex,
        status: "Owned",
      }),
    ];
    const planWithMislabeledTee = planNeedRecolor(
      [...inPalettePolos, customLabeledOwned, offPaletteNeedPolo],
      vividCool,
      {
        colorAppetite: "balanced",
        tuning: { vibrancy: "vivid", harmony: "balanced" },
      },
    );
    expect(planWithMislabeledTee).toHaveLength(1);
    expect(planWithMislabeledTee[0]?.targetSwatch.name).toBe("Hyper Magenta");
    expect(planWithMislabeledTee[0]?.targetSwatch.isStatement).toBe(true);

    const genuineStatementOwned = makeItem({
      id: "owned-statement-hex",
      title: "Custom Tee",
      category: "Base Tops",
      garmentType: "crewneck-tee",
      colorName: hyperMagenta.name,
      colorHex: hyperMagenta.hex,
      status: "Owned",
    });
    const planWithStatementTee = planNeedRecolor(
      [...inPalettePolos, genuineStatementOwned, offPaletteNeedPolo],
      vividCool,
      {
        colorAppetite: "balanced",
        tuning: { vibrancy: "vivid", harmony: "balanced" },
      },
    );
    expect(planWithStatementTee).toHaveLength(1);
    expect(planWithStatementTee[0]?.targetSwatch.isStatement).not.toBe(true);
  });

  it("falls back to closest-swatch matching for swatch-only objects that include id", () => {
    const classicCool = resolvePalette("mid-cool");
    const espresso = SWATCH_CATALOG.espresso;
    const darkBrown = SWATCH_CATALOG["dark-brown"];
    const offNeed = makeItem({
      id: "off-need-swatch-only",
      colorName: espresso.name,
      colorHex: espresso.hex,
      status: "Need",
    });

    const partialWithId = {
      id: classicCool.id,
      swatches: classicCool.swatches,
    } as unknown as Parameters<typeof planNeedRecolor>[1];

    const plan = planNeedRecolor([offNeed], partialWithId);
    expect(plan).toHaveLength(1);
    expect(plan[0]?.targetSwatch.hex).toBe(darkBrown.hex);
  });
});

describe("off-palette footwear remediation finish rules (#66)", () => {
  // Issue #66: the generalized footwear material/finish layer must also govern
  // the off-palette remediation path, because planCuratedNeedColors flows
  // through the same pickMissingColors seam as capsule seeding.
  const FOOTWEAR_LEATHER_TONE_NAMES: ReadonlySet<string> = new Set([
    "Black",
    "Dark Brown",
    "Chocolate Brown",
    "Espresso",
    "Tan",
    "Burgundy",
  ]);
  const SUEDE_NEUTRAL_NAMES: ReadonlySet<string> = new Set([
    "Taupe",
    "Stone",
    "Sand",
    "Khaki",
    "Camel",
    "Oatmeal",
    "Warm Gray",
    "Pewter",
  ]);
  const LOAFER_FINISH_NAMES: ReadonlySet<string> = new Set([
    ...FOOTWEAR_LEATHER_TONE_NAMES,
    ...SUEDE_NEUTRAL_NAMES,
  ]);
  const LOAFER_FORBIDDEN_TEXTILE_NAMES: ReadonlySet<string> = new Set([
    "Sage",
    "Olive",
    "Light Blue",
    "Light Gray",
  ]);

  // "#FF00AA" appears in no palette or catalog swatch, so this item is
  // reliably off-palette for every resolved palette (mirrors the existing
  // off-palette fixture hex used above).
  function makeOffPaletteNeedShoe(
    id: string,
    garmentType: Extract<GarmentType, "sneakers" | "loafers">,
  ): WardrobeItem {
    return makeItem({
      id,
      title: `Hot Magenta ${garmentType === "sneakers" ? "Sneakers" : "Loafers"}`,
      category: "Shoes",
      garmentType,
      colorName: "Hot Magenta",
      colorHex: "#FF00AA",
      status: "Need",
    });
  }

  it("avoids re-suggesting a neutral already claimed by core bottoms (light-cool sneakers vs Taupe chinos)", () => {
    const lightCool = resolvePalette("light-cool");
    const taupe = SWATCH_CATALOG.taupe;

    const taupeChinos = makeItem({
      id: "in-palette-taupe-chinos",
      title: "Taupe Chinos",
      category: "Bottoms",
      garmentType: "chinos",
      colorName: taupe.name,
      colorHex: taupe.hex,
      status: "Need",
    });
    const offPaletteSneakers = makeOffPaletteNeedShoe(
      "off-palette-sneakers",
      "sneakers",
    );

    expect(isItemInPalette(taupeChinos, lightCool)).toBe(true);
    expect(isItemInPalette(offPaletteSneakers, lightCool)).toBe(false);

    const suggestion = suggestOffPaletteReplacement(
      offPaletteSneakers,
      lightCool,
      [taupeChinos],
      { wardrobeTrack: "menswear" },
    );

    expect(suggestion?.reason).toBe("curated-need");
    // The remediation twin of the issue's flagship sneaker/chinos collision:
    // Taupe is already claimed by the core smart-casual trouser and must not
    // be re-suggested.
    expect(suggestion?.swatch.name).not.toBe(taupe.name);
    // Refined contract (#66): a single remediated sneaker takes the
    // unclaimed retail-canonical #1 (the white court); the claimed-neutral
    // steering lands at ordinal #2, pinned by the seeding flagship and
    // swept across palettes below.
    expect(suggestion?.swatch.name).toBe("Soft White");
  });

  it("never re-suggests a swatch already claimed by an in-palette core bottom across all palettes", () => {
    const violations: string[] = [];

    for (const paletteId of PALETTE_IDS) {
      const palette = resolvePalette(paletteId);
      const offPaletteSneakers = makeOffPaletteNeedShoe(
        `off-palette-sneakers-${paletteId}`,
        "sneakers",
      );

      const baseline = suggestOffPaletteReplacement(
        offPaletteSneakers,
        palette,
        [],
        { wardrobeTrack: "menswear" },
      );
      const baselineSwatch = baseline?.swatch;
      if (baseline === null || baselineSwatch === undefined) {
        violations.push(`${paletteId}: no baseline sneakers suggestion`);
        continue;
      }

      // Only demand a different swatch when the palette offers another active
      // neutral to fall back onto.
      const otherActiveNeutrals = palette.swatches.filter(
        (swatch) =>
          swatch.hex !== baselineSwatch.hex &&
          swatch.role !== "accent" &&
          swatch.isStatement !== true,
      );
      if (otherActiveNeutrals.length === 0) {
        continue;
      }

      const blockingBottom = makeItem({
        id: `in-palette-${paletteId}-bottom`,
        title: `${baselineSwatch.name} Chinos`,
        category: "Bottoms",
        garmentType: "chinos",
        colorName: baselineSwatch.name,
        colorHex: baselineSwatch.hex,
        status: "Need",
      });
      if (!isItemInPalette(blockingBottom, palette)) {
        violations.push(
          `${paletteId}: baseline suggestion "${baselineSwatch.name}" is not an in-palette swatch`,
        );
        continue;
      }

      const blocked = suggestOffPaletteReplacement(
        offPaletteSneakers,
        palette,
        [blockingBottom],
        { wardrobeTrack: "menswear" },
      );
      if (blocked?.swatch.name === baselineSwatch.name) {
        violations.push(
          `${paletteId}: sneakers suggestion "${baselineSwatch.name}" collides with the existing "${baselineSwatch.name}" chinos despite other active neutrals`,
        );
      }
    }

    expect(violations).toEqual([]);
  });

  it("keeps Need loafers suggestions inside the leather-tone and suede-neutral finish pools", () => {
    const violations: string[] = [];

    for (const paletteId of PALETTE_IDS) {
      const palette = resolvePalette(paletteId);
      const offPaletteLoafers = makeOffPaletteNeedShoe(
        `off-palette-loafers-${paletteId}`,
        "loafers",
      );

      const suggestion = suggestOffPaletteReplacement(
        offPaletteLoafers,
        palette,
        [],
        { wardrobeTrack: "menswear" },
      );
      const swatch = suggestion?.swatch;
      if (suggestion === null || swatch === undefined) {
        violations.push(`${paletteId}: no loafers suggestion`);
        continue;
      }

      if (!LOAFER_FINISH_NAMES.has(swatch.name)) {
        violations.push(
          `${paletteId}: loafers suggestion "${swatch.name}" is outside the leather-tone/suede-neutral finish pools`,
        );
      }
      if (LOAFER_FORBIDDEN_TEXTILE_NAMES.has(swatch.name)) {
        violations.push(
          `${paletteId}: loafers suggestion "${swatch.name}" reads as a textile finish, not shoe leather/suede`,
        );
      }
      if (swatch.role === "accent" || swatch.isStatement === true) {
        violations.push(
          `${paletteId}: loafers suggestion "${swatch.name}" is an accent-role swatch`,
        );
      }
    }

    expect(violations).toEqual([]);
  });

  it("keeps every seeded footwear item hex-authoritative in-palette across palettes and tracks", () => {
    const violations: string[] = [];

    for (const paletteId of PALETTE_IDS) {
      const palette = resolvePalette(paletteId);
      for (const track of WARDROBE_TRACKS) {
        const capsule = buildStarterCapsule(
          paletteId,
          DEFAULT_STARTER_ROUTINE,
          "balanced",
          undefined,
          track,
        );
        for (const item of capsule) {
          if (item.category !== "Shoes") {
            continue;
          }
          if (!isInPaletteOrReduced(item, palette, track)) {
            violations.push(
              `${paletteId}/${track}: seeded "${item.title}" (${item.colorName}) is off-palette`,
            );
          }
        }
      }
    }

    expect(violations).toEqual([]);
  });

  it("re-routes the second remediated sneaker off the guard-replaced color (ordinal dedupe)", () => {
    // CodeRabbit finding: with a retained Soft White jeans claim, the first
    // remediated sneaker replaces its claimed planned color with Taupe — and
    // the second must not also land on Taupe just because its planned slot
    // color is Taupe; the guard re-routes it to the next best neutral.
    const lightCool = resolvePalette("light-cool");
    const softWhite = SWATCH_CATALOG["soft-white"];

    const softWhiteJeans = makeItem({
      id: "in-palette-soft-white-jeans",
      title: "Soft White Jeans",
      category: "Bottoms",
      garmentType: "jeans",
      colorName: softWhite.name,
      colorHex: softWhite.hex,
      status: "Need",
    });
    const sneakersA = makeOffPaletteNeedShoe("sneakers-a", "sneakers");
    const sneakersB = makeOffPaletteNeedShoe("sneakers-b", "sneakers");

    const changes = planNeedRecolor(
      [softWhiteJeans, sneakersA, sneakersB],
      lightCool,
      { wardrobeTrack: "menswear", colorAppetite: "balanced" },
    ).filter((change) => change.item.garmentType === "sneakers");

    expect(changes).toHaveLength(2);
    const sneakerColors = changes.map((change) => change.targetSwatch.name);
    expect(new Set(sneakerColors).size).toBe(2);
    expect(new Set(sneakerColors)).toEqual(new Set(["Taupe", "Light Gray"]));
  });

  it("claims renamed in-palette bottoms hex-authoritatively (custom label keeps the claim)", () => {
    // CodeRabbit finding: a user can change a color label without changing
    // its hex. "My beige" chinos on the Taupe hex must still claim Taupe, so
    // the second remediated sneaker does not duplicate it.
    const lightCool = resolvePalette("light-cool");
    const taupe = SWATCH_CATALOG.taupe;

    const renamedChinos = makeItem({
      id: "renamed-taupe-chinos",
      title: "My Beige Chinos",
      category: "Bottoms",
      garmentType: "chinos",
      colorName: "My beige",
      colorHex: taupe.hex,
      status: "Need",
    });
    const sneakersA = makeOffPaletteNeedShoe("sneakers-a", "sneakers");
    const sneakersB = makeOffPaletteNeedShoe("sneakers-b", "sneakers");

    // Hex-authoritative membership: the renamed bottom stays in-palette.
    expect(isItemInPalette(renamedChinos, lightCool)).toBe(true);

    const changes = planNeedRecolor(
      [renamedChinos, sneakersA, sneakersB],
      lightCool,
      { wardrobeTrack: "menswear", colorAppetite: "balanced" },
    ).filter((change) => change.item.garmentType === "sneakers");

    expect(changes).toHaveLength(2);
    const sneakerColors = changes.map((change) => change.targetSwatch.name);
    expect(sneakerColors).not.toContain(taupe.name);
    expect(new Set(sneakerColors)).toEqual(
      new Set(["Soft White", "Light Gray"]),
    );
  });

  it("includes newly recolored bottoms in the shared claims during batch remediation", () => {
    // CodeRabbit finding: recoloring one off-palette chino and one
    // off-palette sneaker together must let the sneaker see the chinos' new
    // color, not just the surviving wardrobe's claims.
    const lightCool = resolvePalette("light-cool");
    const softWhite = SWATCH_CATALOG["soft-white"];
    const charcoal = SWATCH_CATALOG.charcoal;

    const retainedSneaker = makeItem({
      id: "retained-soft-white-sneaker",
      title: "Soft White Sneakers",
      category: "Shoes",
      garmentType: "sneakers",
      colorName: softWhite.name,
      colorHex: softWhite.hex,
      status: "Need",
    });
    // Hold Charcoal on a retained pair of chinos so offPaletteChinos recolors
    // to Taupe — the finish-eligible color that otherwise wins the sneaker slot.
    const retainedCharcoalChinos = makeItem({
      id: "retained-charcoal-chinos",
      title: "Charcoal Chinos",
      category: "Bottoms",
      garmentType: "chinos",
      colorName: charcoal.name,
      colorHex: charcoal.hex,
      status: "Owned",
    });
    const offPaletteChinos = makeItem({
      id: "off-palette-chinos",
      title: "Hot Magenta Chinos",
      category: "Bottoms",
      garmentType: "chinos",
      colorName: "Hot Magenta",
      colorHex: "#FF00AA",
      status: "Need",
    });
    const offPaletteSneaker = makeOffPaletteNeedShoe(
      "off-palette-sneaker",
      "sneakers",
    );

    // Control: without the newly recolored Taupe chinos, the sneaker picks Taupe.
    const controlChanges = planNeedRecolor(
      [retainedSneaker, retainedCharcoalChinos, offPaletteSneaker],
      lightCool,
      { wardrobeTrack: "menswear", colorAppetite: "balanced" },
    );
    expect(controlChanges[0]?.targetSwatch.name).toBe("Taupe");

    const changes = planNeedRecolor(
      [
        retainedSneaker,
        retainedCharcoalChinos,
        offPaletteChinos,
        offPaletteSneaker,
      ],
      lightCool,
      { wardrobeTrack: "menswear", colorAppetite: "balanced" },
    );

    const chinosChange = changes.find(
      (change) => change.item.garmentType === "chinos",
    );
    const sneakerChange = changes.find(
      (change) => change.item.garmentType === "sneakers",
    );

    expect(chinosChange?.targetSwatch.name).toBe("Taupe");
    expect(sneakerChange?.targetSwatch.name).not.toBe(
      chinosChange?.targetSwatch.name,
    );
    expect(sneakerChange?.targetSwatch.name).toBe("Light Gray");
  });
});

describe("gamut-reduced cohesion (#191)", () => {
  it("accepts valid retail reductions in isInPaletteOrReduced and rejects truly off-palette items", () => {
    const lightCool = resolvePalette("light-cool", "balanced");
    const white = SWATCH_CATALOG.white;
    const navy = SWATCH_CATALOG.navy;

    const whiteDressShirt = makeItem({
      id: "reduced-white-dress-shirt",
      title: "White Dress Shirt",
      category: "Base Tops",
      garmentType: "dress-shirt",
      colorName: white.name,
      colorHex: white.hex,
    });
    const navyJoggers = makeItem({
      id: "reduced-navy-joggers",
      title: "Navy Joggers",
      category: "Bottoms",
      garmentType: "joggers",
      colorName: navy.name,
      colorHex: navy.hex,
    });
    const whiteTrousers = makeItem({
      id: "off-white-trousers",
      title: "White Trousers",
      category: "Bottoms",
      garmentType: "trousers",
      colorName: white.name,
      colorHex: white.hex,
    });

    expect(isItemInPalette(whiteDressShirt, lightCool)).toBe(false);
    expect(isInPaletteOrReduced(whiteDressShirt, lightCool, "menswear")).toBe(
      true,
    );
    expect(isInPaletteOrReduced(navyJoggers, lightCool, "menswear")).toBe(true);
    expect(isInPaletteOrReduced(whiteTrousers, lightCool, "menswear")).toBe(
      false,
    );
  });

  it("produces zero false positives in findOffPaletteItems and planNeedRecolor for reduced staples", () => {
    const lightCool = resolvePalette("light-cool", "balanced");
    const white = SWATCH_CATALOG.white;
    const navy = SWATCH_CATALOG.navy;

    const reducedItems = [
      makeItem({
        id: "reduced-shirt",
        title: "White Dress Shirt",
        category: "Base Tops",
        garmentType: "dress-shirt",
        colorName: white.name,
        colorHex: white.hex,
        status: "Need",
      }),
      makeItem({
        id: "reduced-joggers",
        title: "Navy Joggers",
        category: "Bottoms",
        garmentType: "joggers",
        colorName: navy.name,
        colorHex: navy.hex,
        status: "Need",
      }),
    ];

    expect(findOffPaletteItems(reducedItems, lightCool, "menswear")).toEqual(
      [],
    );
    expect(
      planNeedRecolor(reducedItems, lightCool, { wardrobeTrack: "menswear" }),
    ).toEqual([]);
  });

  it("handles watch metal material swatches in isInPaletteOrReduced across cool/warm palettes and non-watch garments (#192)", () => {
    const steel = SWATCH_CATALOG["brushed-steel"];
    const gold = SWATCH_CATALOG["soft-gold"];

    const steelWatch = makeItem({
      id: "steel-watch",
      title: "Brushed Steel Watch",
      category: "Accessories",
      garmentType: "watch",
      colorName: steel.name,
      colorHex: steel.hex,
    });
    const goldWatch = makeItem({
      id: "gold-watch",
      title: "Soft Gold Watch",
      category: "Accessories",
      garmentType: "watch",
      colorName: gold.name,
      colorHex: gold.hex,
    });

    for (const coolId of [
      "light-cool",
      "mid-cool",
      "deep-cool",
      "crisp-cool",
    ] as const) {
      const coolPalette = resolvePalette(coolId, "balanced");
      expect(isInPaletteOrReduced(steelWatch, coolPalette), coolId).toBe(true);
      expect(isInPaletteOrReduced(goldWatch, coolPalette), coolId).toBe(false);
    }

    for (const warmId of [
      "light-warm",
      "mid-warm",
      "deep-warm",
      "crisp-warm",
    ] as const) {
      const warmPalette = resolvePalette(warmId, "balanced");
      expect(isInPaletteOrReduced(steelWatch, warmPalette), warmId).toBe(true);
      expect(isInPaletteOrReduced(goldWatch, warmPalette), warmId).toBe(true);
    }

    const warmPalette = resolvePalette("mid-warm", "balanced");
    for (const [garmentType, category] of [
      ["trousers", "Bottoms"],
      ["button-down", "Base Tops"],
      ["belt", "Accessories"],
    ] as const) {
      const nonWatchSteel = makeItem({
        id: `steel-${garmentType}`,
        title: `Brushed Steel ${garmentType}`,
        category,
        garmentType,
        colorName: steel.name,
        colorHex: steel.hex,
      });
      const nonWatchGold = makeItem({
        id: `gold-${garmentType}`,
        title: `Soft Gold ${garmentType}`,
        category,
        garmentType,
        colorName: gold.name,
        colorHex: gold.hex,
      });
      expect(
        isInPaletteOrReduced(nonWatchSteel, warmPalette),
        garmentType,
      ).toBe(false);
      expect(isInPaletteOrReduced(nonWatchGold, warmPalette), garmentType).toBe(
        false,
      );
    }
  });
});

describe("recorded-fallback stand-ins (#228)", () => {
  const lightCool = resolvePalette("light-cool", "balanced");
  const stone = SWATCH_CATALOG.stone;

  function makeStandInChinos(withProvenance: boolean): WardrobeItem {
    return makeItem({
      id: withProvenance ? "standin-stone-chinos" : "plain-stone-chinos",
      title: "Stone Chinos",
      category: "Bottoms",
      garmentType: "chinos",
      colorName: stone.name,
      colorHex: stone.hex,
      colorEdited: true,
      ...(withProvenance ? { colorFallbackFrom: "Taupe" } : {}),
    });
  }

  it("reads valid recorded provenance as a retail stand-in in isInPaletteOrReduced", () => {
    const standIn = makeStandInChinos(true);
    expect(isItemInPalette(standIn, lightCool)).toBe(false);
    expect(isInPaletteOrReduced(standIn, lightCool, "menswear")).toBe(true);
  });

  it("keeps the same hex off-palette without recorded provenance (byte-identical baseline)", () => {
    const plain = makeStandInChinos(false);
    expect(isInPaletteOrReduced(plain, lightCool, "menswear")).toBe(false);
    // Non-kept variant: the unprovenanced hex still lands in the off-palette
    // disclosure and the bulk recolor plan exactly as before #228.
    const plainUnkept = makeItem({
      id: "plain-unkept-stone-chinos",
      title: "Stone Chinos",
      category: "Bottoms",
      garmentType: "chinos",
      colorName: stone.name,
      colorHex: stone.hex,
    });
    expect(findOffPaletteItems([plainUnkept], lightCool, "menswear")).toEqual([
      plainUnkept,
    ]);
    expect(
      planNeedRecolor([plainUnkept], lightCool, { wardrobeTrack: "menswear" }),
    ).toHaveLength(1);
  });

  it("suppresses the advisory replacement chip for accepted stand-ins only", () => {
    expect(
      suggestOffPaletteReplacement(makeStandInChinos(true), lightCool, [], {
        wardrobeTrack: "menswear",
      }),
    ).toBeNull();
    expect(
      suggestOffPaletteReplacement(makeStandInChinos(false), lightCool, [], {
        wardrobeTrack: "menswear",
      }),
    ).not.toBeNull();
  });

  it("degrades stale provenance on a disabled-reduction garment to plain off-palette", () => {
    const stale = makeItem({
      id: "stale-stone-oxfords",
      title: "Stone Oxfords",
      category: "Shoes",
      garmentType: "oxfords",
      colorName: stone.name,
      colorHex: stone.hex,
      colorFallbackFrom: "Taupe",
    });
    expect(isInPaletteOrReduced(stale, lightCool, "menswear")).toBe(false);
    expect(findOffPaletteItems([stale], lightCool, "menswear")).toEqual([
      stale,
    ]);
    expect(
      planNeedRecolor([stale], lightCool, { wardrobeTrack: "menswear" }),
    ).toHaveLength(1);
  });
});
