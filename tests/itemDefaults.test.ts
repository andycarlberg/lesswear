import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ItemDetailSheet } from "@/components/ItemDetailSheet";
import { MAX_VIVID_ITEMS } from "@/data/garmentCoaching";
import { SWATCH_CATALOG_LIST } from "@/data/swatchCatalog";
import * as itemDefaultsModule from "@/lib/itemDefaults";
import {
  getDefaultSeasonForGarment,
  recommendDefaultFinishForGarment,
  recommendNextColorForGarment,
} from "@/lib/itemDefaults";
import {
  getGarmentColorRotation,
  getGarmentFinishLabel,
  getMultiFinishOptionsForGarment,
  getSwatchFinishAffinitiesForGarment,
  resolvePalette,
} from "@/lib/seeding";
import { resolveColorRackCue, resolveGarmentGuide } from "@/lib/shoppingGuide";
import {
  type ColorPalette,
  type ColorValue,
  GARMENT_CATEGORY_BY_TYPE,
  GARMENT_LABEL_BY_TYPE,
  GARMENT_TYPES,
  type GarmentType,
  SEASONS,
  type StarterRoutine,
  WARDROBE_TRACKS,
  type WardrobeItem,
} from "@/types/wardrobe";

afterEach(cleanup);

const VALUE_BY_NAME: ReadonlyMap<string, ColorValue> = new Map(
  SWATCH_CATALOG_LIST.map((entry) => [entry.name.toLowerCase(), entry.value]),
);

function makeItem(overrides: Partial<WardrobeItem> = {}): WardrobeItem {
  return {
    id: "item-1",
    title: "Test Item",
    category: "Bottoms",
    garmentType: "jeans",
    colorName: "Navy",
    colorHex: "#1E2A3A",
    season: "Year-Round",
    status: "Need",
    notes: "",
    ...overrides,
  };
}

function getSwatchButton(swatchName: string): HTMLElement {
  const escaped = swatchName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return screen.getByRole("button", {
    name: new RegExp(`^${escaped}(?:\\s*Suggested)?$`),
  });
}

function assertPrecedes(earlier: Node, later: Node): void {
  expect(
    Boolean(
      earlier.compareDocumentPosition(later) & Node.DOCUMENT_POSITION_FOLLOWING,
    ),
  ).toBe(true);
}

describe("getDefaultSeasonForGarment", () => {
  it("returns natural seasons across tracks and falls back for off-track silhouettes", () => {
    for (const track of WARDROBE_TRACKS) {
      expect(getDefaultSeasonForGarment("lounge-shorts", track)).toBe("Warm");
      expect(getDefaultSeasonForGarment("joggers", track)).toBe("Cold");
      expect(getDefaultSeasonForGarment("hoodie", track)).toBe("Cold");
      expect(getDefaultSeasonForGarment("sweatshirt", track)).toBe("Cold");
      expect(getDefaultSeasonForGarment("jeans", track)).toBe("Year-Round");
    }

    expect(getDefaultSeasonForGarment("day-dress", "menswear")).toBe("Warm");
    expect(getDefaultSeasonForGarment("day-dress", "gender-neutral")).toBe(
      "Warm",
    );
    expect(getDefaultSeasonForGarment("chinos", "womenswear")).toBe(
      "Year-Round",
    );
    expect(getDefaultSeasonForGarment("turtleneck", "menswear")).toBe("Cold");
  });

  it("pins Year-Round as the smart default season for the five sock groups on every track (#109/#125)", () => {
    // Sock groups are deliberately template-free: their default season is
    // Year-Round regardless of track (boot/no-show/crew seasonality is
    // decided by the seeding routines, not the item-defaults fallback).
    for (const sockType of [
      "dress-socks",
      "casual-dress-socks",
      "crew-socks",
      "no-show-socks",
      "boot-socks",
    ] as const) {
      for (const track of WARDROBE_TRACKS) {
        expect(getDefaultSeasonForGarment(sockType, track)).toBe("Year-Round");
      }
    }
  });

  it("returns a valid Season for every GarmentType in GARMENT_TYPES", () => {
    for (const garmentType of GARMENT_TYPES) {
      const defaultSeason = getDefaultSeasonForGarment(garmentType);
      expect(SEASONS).toContain(defaultSeason);

      for (const track of WARDROBE_TRACKS) {
        expect(SEASONS).toContain(
          getDefaultSeasonForGarment(garmentType, track),
        );
      }
    }
  });
});

describe("recommendNextColorForGarment", () => {
  const activePalette = resolvePalette("mid-cool", "balanced");

  it("rotates through unused eligible colors by colorName or colorHex, ignores other garments, and wraps to least-used", () => {
    const rotation = getGarmentColorRotation({
      garmentType: "jeans",
      activePalette,
      wardrobeTrack: "menswear",
      colorAppetite: "balanced",
    });
    expect(rotation.length).toBeGreaterThanOrEqual(3);
    const first = rotation[0];
    const second = rotation[1];
    const third = rotation[2];
    if (!first || !second || !third) {
      throw new Error("Expected at least 3 rotation colors for jeans");
    }

    expect(
      recommendNextColorForGarment({
        garmentType: "jeans",
        season: "Year-Round",
        activePalette,
        existingItems: [],
        wardrobeTrack: "menswear",
        colorAppetite: "balanced",
      }).name,
    ).toBe(first.name);

    // Other garmentTypes do not affect jeans rotation.
    const unrelatedItems = [
      makeItem({
        id: "chinos-1",
        category: "Bottoms",
        garmentType: "chinos",
        colorName: first.name,
        colorHex: first.hex,
      }),
      makeItem({
        id: "tee-1",
        category: "Base Tops",
        garmentType: "crewneck-tee",
        colorName: second.name,
        colorHex: second.hex,
      }),
    ];
    expect(
      recommendNextColorForGarment({
        garmentType: "jeans",
        season: "Year-Round",
        activePalette,
        existingItems: unrelatedItems,
        wardrobeTrack: "menswear",
        colorAppetite: "balanced",
      }).name,
    ).toBe(first.name);

    // Match by colorName (even with custom hex).
    const withFirstByName = [
      makeItem({
        id: "jeans-1",
        garmentType: "jeans",
        colorName: first.name.toLowerCase(),
        colorHex: "#000000",
      }),
    ];
    expect(
      recommendNextColorForGarment({
        garmentType: "jeans",
        season: "Year-Round",
        activePalette,
        existingItems: withFirstByName,
        wardrobeTrack: "menswear",
        colorAppetite: "balanced",
      }).name,
    ).toBe(second.name);

    // Match second by colorHex (even with custom colorName).
    const withTwo = [
      ...withFirstByName,
      makeItem({
        id: "jeans-2",
        garmentType: "jeans",
        colorName: "Custom Slate Shade",
        colorHex: second.hex.toLowerCase(),
      }),
    ];
    expect(
      recommendNextColorForGarment({
        garmentType: "jeans",
        season: "Year-Round",
        activePalette,
        existingItems: withTwo,
        wardrobeTrack: "menswear",
        colorAppetite: "balanced",
      }).name,
    ).toBe(third.name);

    // Once all rotation colors are owned once, wraps to first; when first is owned twice, picks least-used.
    const allOwnedOnce = rotation.map((swatch, index) =>
      makeItem({
        id: `jeans-all-${index}`,
        garmentType: "jeans",
        colorName: swatch.name,
        colorHex: swatch.hex,
      }),
    );
    expect(
      recommendNextColorForGarment({
        garmentType: "jeans",
        season: "Year-Round",
        activePalette,
        existingItems: allOwnedOnce,
        wardrobeTrack: "menswear",
        colorAppetite: "balanced",
      }).name,
    ).toBe(first.name);

    const firstOwnedTwice = [
      ...allOwnedOnce,
      makeItem({
        id: "jeans-first-extra",
        garmentType: "jeans",
        colorName: first.name,
        colorHex: first.hex,
      }),
    ];
    expect(
      recommendNextColorForGarment({
        garmentType: "jeans",
        season: "Year-Round",
        activePalette,
        existingItems: firstOwnedTwice,
        wardrobeTrack: "menswear",
        colorAppetite: "balanced",
      }).name,
    ).toBe(second.name);
  });

  it("applies seasonal Munsell value weighting for Warm, Cold, and Year-Round", () => {
    // Lounge shorts in mid-cool rotate: Stone (light), Navy (dark), Charcoal (dark), Olive (mid).
    const warmShorts = recommendNextColorForGarment({
      garmentType: "lounge-shorts",
      season: "Warm",
      activePalette,
      wardrobeTrack: "menswear",
      colorAppetite: "balanced",
    });
    expect(warmShorts.name).toBe("Stone");
    expect(VALUE_BY_NAME.get(warmShorts.name.toLowerCase())).toBe("light");

    // Joggers in mid-cool rotate: Charcoal (dark), Navy (dark), Olive (mid).
    const warmJoggers = recommendNextColorForGarment({
      garmentType: "joggers",
      season: "Warm",
      activePalette,
      wardrobeTrack: "menswear",
      colorAppetite: "balanced",
    });
    expect(warmJoggers.name).toBe("Olive");
    expect(VALUE_BY_NAME.get(warmJoggers.name.toLowerCase())).toBe("mid");

    // #189: Navy is canonical on lounge-shorts while Stone is common, so
    // Year-Round leads with canonical Navy while Warm selects light-valued Stone.
    const yearRoundShorts = recommendNextColorForGarment({
      garmentType: "lounge-shorts",
      season: "Year-Round",
      activePalette,
      wardrobeTrack: "menswear",
      colorAppetite: "balanced",
    });
    expect(yearRoundShorts.name).toBe("Navy");

    // Menswear reduces the Soft White tee lead to the canonical White
    // stand-in (contrast-caution), which keeps its ordinal-0 lead ahead of
    // dark/mid Cold weighting checks.
    const yearRoundTee = recommendNextColorForGarment({
      garmentType: "crewneck-tee",
      season: "Year-Round",
      activePalette,
      wardrobeTrack: "menswear",
      colorAppetite: "balanced",
    });
    expect(yearRoundTee.name).toBe("White");

    const coldTee = recommendNextColorForGarment({
      garmentType: "crewneck-tee",
      season: "Cold",
      activePalette,
      wardrobeTrack: "menswear",
      colorAppetite: "balanced",
    });
    expect(coldTee.name).toBe("Navy");
    expect(VALUE_BY_NAME.get(coldTee.name.toLowerCase())).toBe("dark");

    const coldTeeAfterNavy = recommendNextColorForGarment({
      garmentType: "crewneck-tee",
      season: "Cold",
      activePalette,
      existingItems: [
        makeItem({
          id: "tee-navy",
          category: "Base Tops",
          garmentType: "crewneck-tee",
          colorName: "Navy",
          colorHex: "#1E2A3A",
        }),
      ],
      wardrobeTrack: "menswear",
      colorAppetite: "balanced",
    });
    expect(coldTeeAfterNavy.name).toBe("Slate Blue");
    expect(VALUE_BY_NAME.get(coldTeeAfterNavy.name.toLowerCase())).toBe("mid");
  });

  it("enforces vivid statement caps (MAX_VIVID_ITEMS, Bottoms exclusion, Base Tops <= 1) under vivid/contrast mood", () => {
    const paletteMood = { vibrancy: "vivid", harmony: "contrast" } as const;
    const vividPalette = resolvePalette("mid-cool", "rich", paletteMood);
    const statementSwatch = vividPalette.swatches.find(
      (swatch) => swatch.isStatement === true,
    );
    const secondStatementSwatch = vividPalette.swatches.find(
      (swatch) =>
        swatch.isStatement === true && swatch.name !== statementSwatch?.name,
    );
    if (!statementSwatch || !secondStatementSwatch) {
      throw new Error("Expected two statement swatches in rich vivid palette");
    }

    // Bottoms never receive statement swatches.
    for (const garmentType of GARMENT_TYPES) {
      if (GARMENT_CATEGORY_BY_TYPE[garmentType] !== "Bottoms") {
        continue;
      }
      const rotation = getGarmentColorRotation({
        garmentType,
        activePalette: vividPalette,
        wardrobeTrack: "menswear",
        colorAppetite: "rich",
        paletteMood,
      });
      expect(rotation.some((swatch) => swatch.isStatement === true)).toBe(
        false,
      );
      const picked = recommendNextColorForGarment({
        garmentType,
        season: "Year-Round",
        activePalette: vividPalette,
        wardrobeTrack: "menswear",
        colorAppetite: "rich",
        paletteMood,
      });
      expect(picked.isStatement).not.toBe(true);
    }

    // Eligible Base Top receives a vivid swatch once canonical/light non-vivid
    // leads (Pewter, Soft White) ahead of statement swatches are already held.
    const existingNonVividTees = [
      makeItem({
        id: "ls-1",
        category: "Base Tops",
        garmentType: "long-sleeve-tee",
        colorName: "Pewter",
        colorHex: "#6E747A",
      }),
      makeItem({
        id: "ls-2",
        category: "Base Tops",
        garmentType: "long-sleeve-tee",
        colorName: "Soft White",
        colorHex: "#EFEDE8",
      }),
    ];
    const firstVividBaseTop = recommendNextColorForGarment({
      garmentType: "long-sleeve-tee",
      season: "Year-Round",
      activePalette: vividPalette,
      existingItems: existingNonVividTees,
      wardrobeTrack: "menswear",
      colorAppetite: "rich",
      paletteMood,
    });
    expect(firstVividBaseTop.isStatement).toBe(true);

    // Base Tops <= 1 cap: once 1 Base Top has a vivid color, another Base Top will not receive a statement color.
    const withOneVividBaseTop = [
      ...existingNonVividTees,
      makeItem({
        id: "tee-vivid",
        category: "Base Tops",
        garmentType: "crewneck-tee",
        colorName: statementSwatch.name,
        colorHex: statementSwatch.hex,
      }),
    ];
    const blockedSecondBaseTop = recommendNextColorForGarment({
      garmentType: "long-sleeve-tee",
      season: "Year-Round",
      activePalette: vividPalette,
      existingItems: withOneVividBaseTop,
      wardrobeTrack: "menswear",
      colorAppetite: "rich",
      paletteMood,
    });
    expect(blockedSecondBaseTop.isStatement).not.toBe(true);

    // Non-Base-Top eligible item (hoodie) still receives a vivid color while total vivid count < MAX_VIVID_ITEMS.
    const existingHoodie = makeItem({
      id: "hoodie-base",
      category: "Layers & Outerwear",
      garmentType: "hoodie",
      colorName: "Charcoal",
      colorHex: "#363B40",
    });
    const allowedHoodieVivid = recommendNextColorForGarment({
      garmentType: "hoodie",
      season: "Year-Round",
      activePalette: vividPalette,
      existingItems: [
        existingHoodie,
        makeItem({
          id: "tee-vivid-1",
          category: "Base Tops",
          garmentType: "crewneck-tee",
          colorName: statementSwatch.name,
          colorHex: statementSwatch.hex,
        }),
      ],
      wardrobeTrack: "menswear",
      colorAppetite: "rich",
      paletteMood,
    });
    expect(allowedHoodieVivid.isStatement).toBe(true);

    // MAX_VIVID_ITEMS cap (2): once 2 vivid items exist, another eligible garment stops recommending vivid colors.
    expect(MAX_VIVID_ITEMS).toBe(2);
    const atVividCap = [
      existingHoodie,
      makeItem({
        id: "tee-vivid-1",
        category: "Base Tops",
        garmentType: "crewneck-tee",
        colorName: statementSwatch.name,
        colorHex: statementSwatch.hex,
      }),
      makeItem({
        id: "day-dress-vivid-2",
        category: "Dresses & One-Pieces",
        garmentType: "day-dress",
        colorName: secondStatementSwatch.name,
        colorHex: secondStatementSwatch.hex,
      }),
    ];
    const blockedAtCap = recommendNextColorForGarment({
      garmentType: "hoodie",
      season: "Year-Round",
      activePalette: vividPalette,
      existingItems: atVividCap,
      wardrobeTrack: "menswear",
      colorAppetite: "rich",
      paletteMood,
    });
    expect(blockedAtCap.isStatement).not.toBe(true);
  });

  it("grounds sling bag recommendations in dark/leather anchors before accent colors even under rich appetite", () => {
    const richMidCool = resolvePalette("mid-cool", "rich");
    const firstSling = recommendNextColorForGarment({
      garmentType: "sling",
      season: "Year-Round",
      activePalette: richMidCool,
      wardrobeTrack: "menswear",
      colorAppetite: "rich",
    });
    expect(firstSling.name).toBe("Charcoal");

    const secondSling = recommendNextColorForGarment({
      garmentType: "sling",
      season: "Year-Round",
      activePalette: richMidCool,
      existingItems: [
        makeItem({
          id: "sling-1",
          category: "Accessories",
          garmentType: "sling",
          colorName: firstSling.name,
          colorHex: firstSling.hex,
        }),
      ],
      wardrobeTrack: "menswear",
      colorAppetite: "rich",
    });
    expect(secondSling.name).toBe("Dark Brown");
  });

  it("respects wardrobeTrack across track-split garments (#189)", () => {
    const midWarm = resolvePalette("mid-warm", "balanced");
    const crispWarm = resolvePalette("crisp-warm", "balanced");

    // tank-top: Cream is niche on menswear (gamut-reduced to White) vs
    // common on womenswear & union.
    expect(
      recommendNextColorForGarment({
        garmentType: "tank-top",
        season: "Year-Round",
        activePalette: midWarm,
        wardrobeTrack: "menswear",
        colorAppetite: "balanced",
      }).name,
    ).toBe("White");
    expect(
      recommendNextColorForGarment({
        garmentType: "tank-top",
        season: "Year-Round",
        activePalette: midWarm,
        wardrobeTrack: "womenswear",
        colorAppetite: "balanced",
      }).name,
    ).toBe("Cream");
    expect(
      recommendNextColorForGarment({
        garmentType: "tank-top",
        season: "Year-Round",
        activePalette: midWarm,
        wardrobeTrack: "gender-neutral",
        colorAppetite: "balanced",
      }).name,
    ).toBe("Cream");

    // turtleneck: Burgundy is common on menswear vs canonical on womenswear & union.
    expect(
      recommendNextColorForGarment({
        garmentType: "turtleneck",
        season: "Year-Round",
        activePalette: midWarm,
        wardrobeTrack: "menswear",
        colorAppetite: "balanced",
      }).name,
    ).toBe("Taupe");
    expect(
      recommendNextColorForGarment({
        garmentType: "turtleneck",
        season: "Year-Round",
        activePalette: midWarm,
        wardrobeTrack: "womenswear",
        colorAppetite: "balanced",
      }).name,
    ).toBe("Burgundy");
    expect(
      recommendNextColorForGarment({
        garmentType: "turtleneck",
        season: "Year-Round",
        activePalette: midWarm,
        wardrobeTrack: "gender-neutral",
        colorAppetite: "balanced",
      }).name,
    ).toBe("Burgundy");

    // trench-coat: Camel is common on menswear vs canonical on womenswear & union.
    expect(
      recommendNextColorForGarment({
        garmentType: "trench-coat",
        season: "Year-Round",
        activePalette: crispWarm,
        wardrobeTrack: "menswear",
        colorAppetite: "balanced",
      }).name,
    ).toBe("Sand");
    expect(
      recommendNextColorForGarment({
        garmentType: "trench-coat",
        season: "Year-Round",
        activePalette: crispWarm,
        wardrobeTrack: "womenswear",
        colorAppetite: "balanced",
      }).name,
    ).toBe("Camel");
    expect(
      recommendNextColorForGarment({
        garmentType: "trench-coat",
        season: "Year-Round",
        activePalette: crispWarm,
        wardrobeTrack: "gender-neutral",
        colorAppetite: "balanced",
      }).name,
    ).toBe("Camel");
  });
});

describe("ItemDetailSheet smart defaults and controls", () => {
  const activePalette = resolvePalette("mid-cool", "balanced");

  function renderSheet(
    overrides: Partial<Parameters<typeof ItemDetailSheet>[0]> = {},
  ) {
    return render(
      createElement(ItemDetailSheet, {
        open: true,
        onOpenChange: vi.fn(),
        item: null,
        activePalette,
        wardrobeTrack: "menswear",
        colorAppetite: "balanced",
        onSaveNew: vi.fn(),
        onUpdateItem: vi.fn(),
        onSetStatus: vi.fn(),
        onAdjustSockOwned: vi.fn(),
        onSetSockTarget: vi.fn(),
        onDeleteItem: vi.fn(),
        ...overrides,
      }),
    );
  }

  it("places Category and Silhouette before Season in DOM order in both Create and Edit modes", () => {
    const createRender = renderSheet({ item: null });
    const createCategory = screen.getByLabelText("Category");
    const createSilhouette = screen.getByRole("group", { name: "Silhouette" });
    const createSeason = screen.getByLabelText("Season");

    assertPrecedes(createCategory, createSilhouette);
    assertPrecedes(createSilhouette, createSeason);
    assertPrecedes(createCategory, createSeason);
    createRender.unmount();

    renderSheet({
      item: makeItem({
        id: "edit-1",
        title: "Everyday Jeans",
        category: "Bottoms",
        garmentType: "jeans",
      }),
    });
    const editCategory = screen.getByLabelText("Category");
    const editSilhouette = screen.getByRole("group", { name: "Silhouette" });
    const editSeason = screen.getByLabelText("Season");

    assertPrecedes(editCategory, editSilhouette);
    assertPrecedes(editSilhouette, editSeason);
    assertPrecedes(editCategory, editSeason);
  });

  it("never hides or filters silhouettes when changing Season", () => {
    renderSheet();

    fireEvent.change(screen.getByLabelText("Category"), {
      target: { value: "Bottoms" },
    });
    const seasonSelect = screen.getByLabelText("Season");

    for (const season of ["Warm", "Cold", "Year-Round"] as const) {
      fireEvent.change(seasonSelect, { target: { value: season } });
      expect(screen.getByRole("button", { name: "Joggers" })).toBeTruthy();
      expect(
        screen.getByRole("button", { name: "Lounge Shorts" }),
      ).toBeTruthy();
      expect(screen.getByRole("button", { name: "Jeans" })).toBeTruthy();
    }
  });

  it("auto-defaults Season on silhouette selection in Create mode until manually overridden", () => {
    renderSheet();

    fireEvent.change(screen.getByLabelText("Category"), {
      target: { value: "Bottoms" },
    });
    const seasonSelect = screen.getByLabelText("Season") as HTMLSelectElement;

    fireEvent.click(screen.getByRole("button", { name: "Lounge Shorts" }));
    expect(seasonSelect.value).toBe("Warm");

    fireEvent.click(screen.getByRole("button", { name: "Joggers" }));
    expect(seasonSelect.value).toBe("Cold");

    fireEvent.click(screen.getByRole("button", { name: "Jeans" }));
    expect(seasonSelect.value).toBe("Year-Round");

    // Manual Season selection must stick across subsequent silhouette switches.
    fireEvent.change(seasonSelect, { target: { value: "Cold" } });
    expect(seasonSelect.value).toBe("Cold");

    fireEvent.click(screen.getByRole("button", { name: "Lounge Shorts" }));
    expect(seasonSelect.value).toBe("Cold");

    fireEvent.click(screen.getByRole("button", { name: "Jeans" }));
    expect(seasonSelect.value).toBe("Cold");
  });

  it("auto-selects recommended color from existingItems, shows Suggested cue, updates until touched, keeps all swatches selectable, preserves min-h-11, and exposes no hex codes", () => {
    const existingItems = [
      makeItem({
        id: "existing-tee-1",
        category: "Base Tops",
        garmentType: "crewneck-tee",
        colorName: "Soft White",
        colorHex: "#EFEDE8",
      }),
      makeItem({
        id: "existing-jeans-1",
        category: "Bottoms",
        garmentType: "jeans",
        colorName: "Navy",
        colorHex: "#1E2A3A",
      }),
    ];

    renderSheet({ existingItems });

    // Initial Base Tops -> Crewneck Tee skips Soft White (already owned) and selects Navy (#173/#189 canonical dark-blue ahead of common Stone).
    const colorLabelInput = screen.getByLabelText(
      "Color label",
    ) as HTMLInputElement;
    expect(colorLabelInput.value).toBe("Navy");
    const navyButton = getSwatchButton("Navy");
    expect(navyButton.getAttribute("aria-pressed")).toBe("true");
    expect(within(navyButton).getByText("Suggested")).toBeTruthy();
    expect(screen.getAllByText("Suggested")).toHaveLength(1);

    // Changing Season updates color & Suggested cue (Crewneck Tee + Warm -> Slate Blue, mid value).
    const seasonSelect = screen.getByLabelText("Season") as HTMLSelectElement;
    fireEvent.change(seasonSelect, { target: { value: "Warm" } });
    expect(colorLabelInput.value).toBe("Slate Blue");
    const slateBlueButton = getSwatchButton("Slate Blue");
    expect(slateBlueButton.getAttribute("aria-pressed")).toBe("true");
    expect(within(slateBlueButton).getByText("Suggested")).toBeTruthy();

    // Switching Category/Silhouette updates color based on existingItems (Bottoms -> Jeans + Cold skips Navy -> Charcoal).
    fireEvent.change(seasonSelect, { target: { value: "Cold" } });
    fireEvent.change(screen.getByLabelText("Category"), {
      target: { value: "Bottoms" },
    });
    expect(colorLabelInput.value).toBe("Charcoal");
    expect(
      within(getSwatchButton("Charcoal")).getByText("Suggested"),
    ).toBeTruthy();

    // Clicking a swatch marks color touched so silhouette changes preserve the user's choice.
    fireEvent.click(getSwatchButton("Olive"));
    expect(colorLabelInput.value).toBe("Olive");
    expect(getSwatchButton("Olive").getAttribute("aria-pressed")).toBe("true");

    fireEvent.click(screen.getByRole("button", { name: "Lounge Shorts" }));
    expect(colorLabelInput.value).toBe("Olive");
    expect(getSwatchButton("Olive").getAttribute("aria-pressed")).toBe("true");

    // Verify min-h-11 across interactive controls in the form and zero #RRGGBB hex exposure.
    const dialog = screen.getByRole("dialog");
    expect(screen.getByLabelText("Title").classList.contains("min-h-11")).toBe(
      true,
    );
    expect(
      screen.getByLabelText("Category").classList.contains("min-h-11"),
    ).toBe(true);
    expect(screen.getByLabelText("Season").classList.contains("min-h-11")).toBe(
      true,
    );
    expect(colorLabelInput.classList.contains("min-h-11")).toBe(true);

    const interactiveButtons = within(dialog)
      .getAllByRole("button")
      .filter((button) => button.getAttribute("aria-label") !== "Close");
    expect(interactiveButtons.length).toBeGreaterThan(0);
    for (const button of interactiveButtons) {
      expect(button.classList.contains("min-h-11")).toBe(true);
    }

    expect(document.body.textContent ?? "").not.toMatch(/#[0-9a-fA-F]{6}/);
  });

  it("locks auto-color updates after editing Color label and keeps all swatches freely selectable even at vivid cap", () => {
    const paletteMood = { vibrancy: "vivid", harmony: "contrast" } as const;
    const vividPalette = resolvePalette("mid-cool", "rich", paletteMood);
    const statementSwatch = vividPalette.swatches.find(
      (swatch) => swatch.isStatement === true,
    );
    if (!statementSwatch) {
      throw new Error("Expected statement swatch in rich vivid palette");
    }

    renderSheet({
      activePalette: vividPalette,
      colorAppetite: "rich",
      paletteMood,
    });

    fireEvent.change(screen.getByLabelText("Category"), {
      target: { value: "Bottoms" },
    });

    // Even though Bottoms never gets a vivid auto-recommendation, all swatches remain freely clickable.
    const statementButton = getSwatchButton(statementSwatch.name);
    expect((statementButton as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(statementButton);
    expect(statementButton.getAttribute("aria-pressed")).toBe("true");

    // Editing Color label manually also prevents silhouette/season changes from overwriting color.
    const colorLabelInput = screen.getByLabelText(
      "Color label",
    ) as HTMLInputElement;
    fireEvent.change(colorLabelInput, { target: { value: "Custom Cobalt" } });
    fireEvent.click(screen.getByRole("button", { name: "Joggers" }));
    fireEvent.change(screen.getByLabelText("Season"), {
      target: { value: "Warm" },
    });
    expect(colorLabelInput.value).toBe("Custom Cobalt");
    expect(document.body.textContent ?? "").not.toMatch(/#[0-9a-fA-F]{6}/);
  });

  it("preserves existing Season and Color in Edit mode when switching silhouette and never renders Suggested", () => {
    renderSheet({
      item: makeItem({
        id: "edit-item-1",
        title: "Favorite Jeans",
        category: "Bottoms",
        garmentType: "jeans",
        colorName: "Olive",
        colorHex: "#555D4D",
        season: "Year-Round",
        status: "Owned",
      }),
    });

    fireEvent.click(screen.getByRole("button", { name: "Change" }));
    expect(screen.queryByText("Suggested")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Lounge Shorts" }));
    fireEvent.click(screen.getByRole("button", { name: "Joggers" }));

    const seasonSelect = screen.getByLabelText("Season") as HTMLSelectElement;
    const colorLabelInput = screen.getByLabelText(
      "Color label",
    ) as HTMLInputElement;

    expect(seasonSelect.value).toBe("Year-Round");
    expect(colorLabelInput.value).toBe("Olive");
    expect(getSwatchButton("Olive").getAttribute("aria-pressed")).toBe("true");
    expect(screen.queryByText("Suggested")).toBeNull();
    expect(screen.queryByText("Manual")).toBeNull();
    expect(screen.queryByText(/^Suggested for /)).toBeNull();
    expect(screen.queryByRole("option", { name: /\(Suggested\)$/ })).toBeNull();
    expect(document.body.textContent ?? "").not.toMatch(/#[0-9a-fA-F]{6}/);
  });

  it("shows Suggested for <Silhouette> and Manual cues consistently on Season and Color", () => {
    renderSheet();

    expect(screen.getAllByText("Suggested for T-Shirt")).toHaveLength(2);
    expect(
      screen.getByRole("option", { name: "Year-Round (Suggested)" }),
    ).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Category"), {
      target: { value: "Bottoms" },
    });
    expect(screen.getAllByText("Suggested for Jeans")).toHaveLength(2);

    fireEvent.click(screen.getByRole("button", { name: "Joggers" }));
    expect(screen.getAllByText("Suggested for Joggers")).toHaveLength(2);
    expect(
      screen.getByRole("option", { name: "Cold (Suggested)" }),
    ).toBeTruthy();

    // Manually changing Season switches the Season cue to Manual while keeping (Suggested) on the natural season option.
    fireEvent.change(screen.getByLabelText("Season"), {
      target: { value: "Warm" },
    });
    expect(screen.getByText("Manual")).toBeTruthy();
    expect(
      screen.getByRole("option", { name: "Cold (Suggested)" }),
    ).toBeTruthy();
    expect(screen.getAllByText("Suggested for Joggers")).toHaveLength(1);

    // Clicking a swatch switches Color subtitle to "<Palette> · Manual" while keeping Suggested on the recommended tile.
    fireEvent.click(getSwatchButton("Navy"));
    expect(screen.queryByText(/^Suggested for /)).toBeNull();
    expect(screen.getByText(`${activePalette.name} · Manual`)).toBeTruthy();
    expect(
      within(getSwatchButton("Olive")).getByText("Suggested"),
    ).toBeTruthy();
  });

  it("keeps untouched draft defaults frozen during prop drift while the live Suggested cue recomputes (#133)", () => {
    const { rerender } = renderSheet();

    const titleInput = screen.getByLabelText("Title") as HTMLInputElement;
    fireEvent.change(titleInput, { target: { value: "My Daily Tee" } });

    const colorLabelInput = screen.getByLabelText(
      "Color label",
    ) as HTMLInputElement;
    // The reduced Soft White stand-in (canonical White) keeps its ordinal-0
    // crewneck-tee lead on an empty rack.
    expect(colorLabelInput.value).toBe("White");
    expect(
      within(getSwatchButton("White")).getByText("Suggested"),
    ).toBeTruthy();

    // Simulate async wardrobe load adding a Soft White Crewneck Tee while the
    // sheet remains open so the live recommendation shifts from Soft White to Navy.
    const nextExistingItems = [
      makeItem({
        id: "imported-tee-1",
        category: "Base Tops",
        garmentType: "crewneck-tee",
        colorName: "Soft White",
        colorHex: "#EFEDE8",
      }),
    ];
    rerender(
      createElement(ItemDetailSheet, {
        open: true,
        onOpenChange: vi.fn(),
        item: null,
        activePalette,
        existingItems: nextExistingItems,
        wardrobeTrack: "menswear",
        colorAppetite: "balanced",
        onSaveNew: vi.fn(),
        onUpdateItem: vi.fn(),
        onSetStatus: vi.fn(),
        onAdjustSockOwned: vi.fn(),
        onSetSockTarget: vi.fn(),
        onDeleteItem: vi.fn(),
      }),
    );

    // Issue #133: smart defaults are applied exactly once at draft creation,
    // so an untouched draft keeps its creation-time defaults across prop
    // drift; only the display-only Suggested cue recomputes against the new
    // recommendation inputs.
    expect(titleInput.value).toBe("My Daily Tee");
    expect(colorLabelInput.value).toBe("White");
    // Issue #228: the White stand-in is a permanent tier-2 "Retail stand-ins"
    // entry (its "For Soft White" annotation is aria-hidden), not an appended
    // suggested tile — it stays listed and selected post-drift (the draft is
    // frozen) while the Suggested cue moves to Navy.
    expect(getSwatchButton("White").getAttribute("aria-pressed")).toBe("true");
    expect(within(getSwatchButton("Navy")).getByText("Suggested")).toBeTruthy();

    // Manually pick a color and verify a subsequent existingItems change preserves it.
    fireEvent.click(getSwatchButton("Charcoal"));
    rerender(
      createElement(ItemDetailSheet, {
        open: true,
        onOpenChange: vi.fn(),
        item: null,
        activePalette,
        existingItems: [
          ...nextExistingItems,
          makeItem({
            id: "imported-tee-2",
            category: "Base Tops",
            garmentType: "crewneck-tee",
            colorName: "Stone",
            colorHex: "#B9B8B2",
          }),
        ],
        wardrobeTrack: "menswear",
        colorAppetite: "balanced",
        onSaveNew: vi.fn(),
        onUpdateItem: vi.fn(),
        onSetStatus: vi.fn(),
        onAdjustSockOwned: vi.fn(),
        onSetSockTarget: vi.fn(),
        onDeleteItem: vi.fn(),
      }),
    );

    expect(colorLabelInput.value).toBe("Charcoal");
  });

  it("keeps surplus drafted pairs when the target drops, so each decrement removes exactly one pair (#109)", () => {
    const onSaveNew = vi.fn();
    renderSheet({ onSaveNew });

    fireEvent.change(screen.getByLabelText("Category"), {
      target: { value: "Accessories" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Crew Socks" }));

    const targetField = screen.getByRole("textbox", {
      name: "Target pairs",
    }) as HTMLInputElement;
    fireEvent.change(targetField, { target: { value: "5" } });

    const addButton = screen.getByRole("button", {
      name: "Add a pair of Crew Socks",
    });
    for (let pair = 0; pair < 5; pair += 1) {
      fireEvent.click(addButton);
    }
    expect(screen.getByText("5 of 5 pairs")).toBeTruthy();

    // Lower the target below the drafted owned count; the surplus stays.
    fireEvent.change(targetField, { target: { value: "2" } });
    fireEvent.click(
      screen.getByRole("button", { name: "Remove a pair of Crew Socks" }),
    );
    expect(screen.getByText("4 of 2 pairs")).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Title"), {
      target: { value: "Charcoal Crew Socks" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add item" }));

    expect(onSaveNew).toHaveBeenCalledTimes(1);
    const payload = onSaveNew.mock.calls[0]?.[0] as WardrobeItem | undefined;
    expect(payload).toMatchObject({
      garmentType: "crew-socks",
      ownedCount: 4,
      targetCount: 2,
      status: "Owned",
    });
  });

  it("pre-fills the seeded default title and live-updates it across selection changes (#208)", () => {
    renderSheet();

    const titleInput = () => screen.getByLabelText("Title") as HTMLInputElement;
    const colorLabelInput = () =>
      screen.getByLabelText("Color label") as HTMLInputElement;

    expect(titleInput().value).toBe("White T-Shirt");

    // A season change recomputes the swatch; the untouched title follows it.
    fireEvent.change(screen.getByLabelText("Season"), {
      target: { value: "Warm" },
    });
    expect(colorLabelInput().value).not.toBe("");
    expect(titleInput().value).toBe(`${colorLabelInput().value} T-Shirt`);

    // A category/silhouette change re-derives from the new suffix.
    fireEvent.change(screen.getByLabelText("Category"), {
      target: { value: "Bottoms" },
    });
    expect(titleInput().value).toBe(`${colorLabelInput().value} Jeans`);

    // A manual swatch pick updates the title with the picked color.
    fireEvent.click(getSwatchButton("Olive"));
    expect(colorLabelInput().value).toBe("Olive");
    fireEvent.click(screen.getByRole("button", { name: "Lounge Shorts" }));
    expect(titleInput().value).toBe("Olive Lounge Shorts");

    // The issue's example: watch + Charcoal -> "Charcoal Watch".
    fireEvent.change(screen.getByLabelText("Category"), {
      target: { value: "Accessories" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Watch" }));
    expect(titleInput().value).toBe("Olive Watch");
    fireEvent.click(getSwatchButton("Charcoal"));
    expect(titleInput().value).toBe("Charcoal Watch");
  });

  it("never overwrites a manually typed title across selection changes or on save (#208)", () => {
    const onSaveNew = vi.fn();
    renderSheet({ onSaveNew });

    fireEvent.change(screen.getByLabelText("Category"), {
      target: { value: "Accessories" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Watch" }));
    fireEvent.click(getSwatchButton("Charcoal"));
    const customTitle = "Charcoal Sport Watch Band for Pixel Watch 4";
    fireEvent.change(screen.getByLabelText("Title"), {
      target: { value: customTitle },
    });

    // Season, swatch, finish, and silhouette changes all keep the custom title.
    fireEvent.change(screen.getByLabelText("Season"), {
      target: { value: "Cold" },
    });
    fireEvent.click(getSwatchButton("Navy"));
    const finishGroup = screen.getByRole("group", {
      name: "Material / Finish",
    });
    const finishButtons = within(finishGroup).getAllByRole("button");
    fireEvent.click(finishButtons[1] as HTMLElement);
    fireEvent.click(screen.getByRole("button", { name: "Belt" }));
    expect((screen.getByLabelText("Title") as HTMLInputElement).value).toBe(
      customTitle,
    );

    fireEvent.click(screen.getByRole("button", { name: "Add item" }));
    expect(onSaveNew).toHaveBeenCalledTimes(1);
    const payload = onSaveNew.mock.calls[0]?.[0] as WardrobeItem | undefined;
    expect(payload?.title).toBe(customTitle);
  });

  it("re-adopts live prefill after the title is cleared back to empty, but keeps a re-typed default form manual (#208)", () => {
    renderSheet();

    const titleInput = () => screen.getByLabelText("Title") as HTMLInputElement;

    // Typed custom text locks the title...
    fireEvent.change(titleInput(), { target: { value: "Custom Tee" } });
    expect(titleInput().value).toBe("Custom Tee");
    // ...and clearing back to empty hands it back to the engine: the clear
    // itself leaves the field empty, while the next color change re-prefills.
    fireEvent.change(titleInput(), { target: { value: "" } });
    expect(titleInput().value).toBe("");
    fireEvent.click(getSwatchButton("Olive"));
    expect(titleInput().value).toBe("Olive T-Shirt");

    // Re-typing the exact default form is a deliberate custom title: a
    // subsequent color change never overwrites it. (The retype lands in two
    // steps so each fireEvent.change produces a distinct DOM value — an
    // identical-value change event is deduped by React's input value
    // tracker, unlike a real user's keystrokes.)
    fireEvent.change(titleInput(), { target: { value: "Olive T-Shirt " } });
    fireEvent.change(titleInput(), { target: { value: "Olive T-Shirt" } });
    fireEvent.click(getSwatchButton("Navy"));
    expect(titleInput().value).toBe("Olive T-Shirt");
  });

  it("leaves stored edit-mode titles untouched across recolor and silhouette changes (#208)", () => {
    const onUpdateItem = vi.fn();
    renderSheet({
      item: makeItem({
        id: "edit-title-1",
        title: "Olive Watch",
        category: "Accessories",
        garmentType: "watch",
        colorName: "Olive",
        colorHex: "#555D4D",
        season: "Year-Round",
      }),
      onUpdateItem,
    });

    const titleInput = () => screen.getByLabelText("Title") as HTMLInputElement;
    expect(titleInput().value).toBe("Olive Watch");

    // Recolor via the picker (collapsed by default in edit mode).
    fireEvent.click(screen.getByRole("button", { name: "Change" }));
    fireEvent.click(getSwatchButton("Navy"));
    // Silhouette switch within the same category.
    fireEvent.click(screen.getByRole("button", { name: "Belt" }));

    expect(titleInput().value).toBe("Olive Watch");
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect(onUpdateItem).toHaveBeenCalledTimes(1);
    const updates = onUpdateItem.mock.calls[0]?.[1] as
      | { title?: string }
      | undefined;
    expect(updates?.title).toBe("Olive Watch");
  });

  it("applies the silhouette season/swatch default exactly once per handler with no render-phase update (#133)", () => {
    const seasonSpy = vi.spyOn(
      itemDefaultsModule,
      "getDefaultSeasonForGarment",
    );
    const colorSpy = vi.spyOn(
      itemDefaultsModule,
      "recommendNextColorForGarment",
    );

    try {
      const clickPath = renderSheet();

      // Baseline: the suite and the component share the "@/lib/itemDefaults"
      // alias, so the spies must intercept the component's own calls. Fail
      // loudly on a silent non-intercept rather than vacuously passing.
      expect(seasonSpy.mock.calls.length).toBeGreaterThan(0);
      expect(colorSpy.mock.calls.length).toBeGreaterThan(0);

      // (a) Click-path contract: one handler call + one Suggested-cue render.
      fireEvent.change(screen.getByLabelText("Category"), {
        target: { value: "Bottoms" },
      });
      seasonSpy.mockClear();
      colorSpy.mockClear();

      fireEvent.click(screen.getByRole("button", { name: "Joggers" }));
      expect(colorSpy).toHaveBeenCalledTimes(2);
      expect(seasonSpy).toHaveBeenCalledTimes(2);
      clickPath.unmount();

      // (b) Reset-boundary regression: reopening the sheet through the
      // resetKey lifecycle (Edit on an off-suggestion item -> closed -> Add)
      // must apply the add-mode defaults exactly once. Pre-#133 the
      // render-phase block fired off suggestions computed for the stale edit
      // draft and forced extra convergence render passes.
      const editItem = makeItem({
        id: "edit-jeans-1",
        title: "Olive Jeans",
        category: "Bottoms",
        garmentType: "jeans",
        colorName: "Olive",
        colorHex: "#555D4D",
        season: "Year-Round",
        status: "Owned",
      });
      const { rerender } = renderSheet({ item: editItem, existingItems: [] });
      rerender(
        createElement(ItemDetailSheet, {
          open: false,
          onOpenChange: vi.fn(),
          item: editItem,
          activePalette,
          existingItems: [],
          wardrobeTrack: "menswear",
          colorAppetite: "balanced",
          onSaveNew: vi.fn(),
          onUpdateItem: vi.fn(),
          onSetStatus: vi.fn(),
          onAdjustSockOwned: vi.fn(),
          onSetSockTarget: vi.fn(),
          onDeleteItem: vi.fn(),
        }),
      );
      seasonSpy.mockClear();
      colorSpy.mockClear();

      rerender(
        createElement(ItemDetailSheet, {
          open: true,
          onOpenChange: vi.fn(),
          item: null,
          activePalette,
          existingItems: [],
          wardrobeTrack: "menswear",
          colorAppetite: "balanced",
          onSaveNew: vi.fn(),
          onUpdateItem: vi.fn(),
          onSetStatus: vi.fn(),
          onAdjustSockOwned: vi.fn(),
          onSetSockTarget: vi.fn(),
          onDeleteItem: vi.fn(),
        }),
      );

      // The reopened Add draft carries the fresh add-mode default (Base Tops
      // silhouette with an empty rack leads the reduced White stand-in on
      // mid-cool menswear), not the jeans suggestion the stale block would
      // have forced through convergence.
      const colorLabelInput = screen.getByLabelText(
        "Color label",
      ) as HTMLInputElement;
      expect(colorLabelInput.value).toBe("White");
      // Issue #133: the sanctioned resetKey reset block is itself a
      // render-phase update, so React re-runs the body once with the stale
      // edit draft (cue computed) and once with the fresh add draft (cue
      // again): createDraft + 2 cue passes = 3 observed calls (was 4
      // pre-fix, when the deleted render-phase block added a third
      // convergence pass). Measured, not the spec-predicted 2.
      expect(colorSpy).toHaveBeenCalledTimes(3);
      expect(seasonSpy).toHaveBeenCalledTimes(3);
    } finally {
      // afterEach(cleanup) does not restore spies.
      seasonSpy.mockRestore();
      colorSpy.mockRestore();
    }
  });
});

const CASUAL_ONLY_ROUTINE: StarterRoutine = {
  climate: "four-season",
  coverage: {
    lounge: "1-2-days",
    everyday: "3-5-days",
    "smart-casual": "never",
    "business-casual": "never",
    formal: "never",
  },
};

const MIXED_ROUTINE: StarterRoutine = {
  climate: "four-season",
  coverage: {
    lounge: "1-2-days",
    everyday: "3-5-days",
    "smart-casual": "1-2-days",
    "business-casual": "rarely",
    formal: "never",
  },
};

const MIXED_NO_LOUNGE_ROUTINE: StarterRoutine = {
  climate: "four-season",
  coverage: {
    lounge: "never",
    everyday: "3-5-days",
    "smart-casual": "1-2-days",
    "business-casual": "1-2-days",
    formal: "never",
  },
};

const DRESS_ONLY_ROUTINE: StarterRoutine = {
  climate: "four-season",
  coverage: {
    lounge: "never",
    everyday: "never",
    "smart-casual": "1-2-days",
    "business-casual": "3-5-days",
    formal: "rarely",
  },
};

describe("recommendDefaultFinishForGarment", () => {
  it("returns undefined for non-multi-finish silhouettes (single-finish, clothing, accessories, socks)", () => {
    const nonMulti: readonly GarmentType[] = [
      "boots",
      "oxfords",
      "dress-shoes",
      "heels",
      "jeans",
      "crewneck-tee",
      "sunglasses",
      "crew-socks",
    ];
    for (const garmentType of nonMulti) {
      expect(
        getMultiFinishOptionsForGarment(garmentType).length,
      ).toBeLessThanOrEqual(1);
      expect(
        recommendDefaultFinishForGarment({
          garmentType,
          starterRoutine: MIXED_ROUTINE,
        }),
      ).toBeUndefined();
    }
  });

  it("follows routine-aware priority ladders and counts existing same-silhouette effective finishes", () => {
    // 0 existing items -> starter #1 finish for every multi-finish silhouette
    expect(
      recommendDefaultFinishForGarment({
        garmentType: "watch",
        starterRoutine: CASUAL_ONLY_ROUTINE,
      }),
    ).toBe("metal");
    for (const garmentType of [
      "belt",
      "sneakers",
      "loafers",
      "flats",
      "sandals",
    ] as const) {
      expect(
        recommendDefaultFinishForGarment({
          garmentType,
          starterRoutine: MIXED_ROUTINE,
        }),
      ).toBe("smooth-leather");
    }

    const metalWatch = makeItem({
      id: "watch-1",
      category: "Accessories",
      garmentType: "watch",
      colorName: "Brushed Steel",
      colorHex: "#8C9196",
    });
    const leatherWatch = makeItem({
      id: "watch-2",
      category: "Accessories",
      garmentType: "watch",
      colorName: "Black",
      colorHex: "#1E2022",
    });
    // Unrelated belt should not affect watch counts
    const unrelatedLeatherBelt = makeItem({
      id: "belt-0",
      category: "Accessories",
      garmentType: "belt",
      colorName: "Dark Brown",
      colorHex: "#4B3621",
    });

    // 1 metal watch: casual-only -> textile; mixed/dress -> smooth-leather
    expect(
      recommendDefaultFinishForGarment({
        garmentType: "watch",
        existingItems: [metalWatch, unrelatedLeatherBelt],
        starterRoutine: CASUAL_ONLY_ROUTINE,
      }),
    ).toBe("textile");
    expect(
      recommendDefaultFinishForGarment({
        garmentType: "watch",
        existingItems: [metalWatch],
        starterRoutine: MIXED_ROUTINE,
      }),
    ).toBe("smooth-leather");
    expect(
      recommendDefaultFinishForGarment({
        garmentType: "watch",
        existingItems: [metalWatch],
        starterRoutine: DRESS_ONLY_ROUTINE,
      }),
    ).toBe("smooth-leather");
    // Omitted starterRoutine defaults hasSmartOrHigher & hasCasual to true
    expect(
      recommendDefaultFinishForGarment({
        garmentType: "watch",
        existingItems: [metalWatch],
      }),
    ).toBe("smooth-leather");

    // 1 metal + 1 smooth-leather watch: mixed -> textile; dress-only -> suede
    expect(
      recommendDefaultFinishForGarment({
        garmentType: "watch",
        existingItems: [metalWatch, leatherWatch],
        starterRoutine: MIXED_ROUTINE,
      }),
    ).toBe("textile");
    expect(
      recommendDefaultFinishForGarment({
        garmentType: "watch",
        existingItems: [metalWatch, leatherWatch],
        starterRoutine: DRESS_ONLY_ROUTINE,
      }),
    ).toBe("suede");

    // Explicit finish override counts toward the explicit finish
    const explicitTextileWatch = makeItem({
      id: "watch-black-nylon",
      category: "Accessories",
      garmentType: "watch",
      colorName: "Black",
      colorHex: "#1E2022",
      finish: "textile",
    });
    expect(
      recommendDefaultFinishForGarment({
        garmentType: "watch",
        existingItems: [metalWatch, explicitTextileWatch],
        starterRoutine: CASUAL_ONLY_ROUTINE,
      }),
    ).toBe("smooth-leather");

    // Belt: 1 smooth-leather -> casual-only picks textile; mixed/dress picks suede
    const leatherBelt = makeItem({
      id: "belt-1",
      category: "Accessories",
      garmentType: "belt",
      colorName: "Dark Brown",
      colorHex: "#4B3621",
    });
    expect(
      recommendDefaultFinishForGarment({
        garmentType: "belt",
        existingItems: [leatherBelt],
        starterRoutine: CASUAL_ONLY_ROUTINE,
      }),
    ).toBe("textile");
    expect(
      recommendDefaultFinishForGarment({
        garmentType: "belt",
        existingItems: [leatherBelt],
        starterRoutine: MIXED_ROUTINE,
      }),
    ).toBe("suede");
    expect(
      recommendDefaultFinishForGarment({
        garmentType: "belt",
        existingItems: [leatherBelt],
        starterRoutine: DRESS_ONLY_ROUTINE,
      }),
    ).toBe("suede");

    // Sneakers: 1 smooth-leather -> lounge/casual picks textile; smart-without-lounge picks suede
    const leatherSneakers = makeItem({
      id: "sneakers-1",
      category: "Shoes",
      garmentType: "sneakers",
      colorName: "Soft White",
      colorHex: "#EFEDE8",
    });
    expect(
      recommendDefaultFinishForGarment({
        garmentType: "sneakers",
        existingItems: [leatherSneakers],
        starterRoutine: CASUAL_ONLY_ROUTINE,
      }),
    ).toBe("textile");
    expect(
      recommendDefaultFinishForGarment({
        garmentType: "sneakers",
        existingItems: [leatherSneakers],
        starterRoutine: MIXED_ROUTINE,
      }),
    ).toBe("textile");
    expect(
      recommendDefaultFinishForGarment({
        garmentType: "sneakers",
        existingItems: [leatherSneakers],
        starterRoutine: MIXED_NO_LOUNGE_ROUTINE,
      }),
    ).toBe("suede");
    expect(
      recommendDefaultFinishForGarment({
        garmentType: "sneakers",
        existingItems: [leatherSneakers],
        starterRoutine: DRESS_ONLY_ROUTINE,
      }),
    ).toBe("suede");

    // Loafers / flats / sandals: 1 smooth-leather -> suede across routines
    for (const garmentType of ["loafers", "flats", "sandals"] as const) {
      const leatherPair = makeItem({
        id: `${garmentType}-1`,
        category: "Shoes",
        garmentType,
        colorName: "Dark Brown",
        colorHex: "#4B3621",
      });
      expect(
        recommendDefaultFinishForGarment({
          garmentType,
          existingItems: [leatherPair],
          starterRoutine: MIXED_ROUTINE,
        }),
      ).toBe("suede");
    }
  });
});

describe("recommendNextColorForGarment finish awareness", () => {
  const midCool = resolvePalette("mid-cool", "balanced");
  const crispCool = resolvePalette("crisp-cool", "balanced");
  const lightWarm = resolvePalette("light-warm", "balanced");

  it("filters rotation by swatch finish affinity for watch and belt", () => {
    const watchMetal = recommendNextColorForGarment({
      garmentType: "watch",
      season: "Year-Round",
      activePalette: midCool,
      wardrobeTrack: "menswear",
      finish: "metal",
    });
    expect(
      getSwatchFinishAffinitiesForGarment("watch", watchMetal.name),
    ).toContain("metal");
    expect(watchMetal.name).toBe("Brushed Steel");

    const warmWatchMetal = recommendNextColorForGarment({
      garmentType: "watch",
      season: "Year-Round",
      activePalette: lightWarm,
      wardrobeTrack: "womenswear",
      finish: "metal",
    });
    expect(
      getSwatchFinishAffinitiesForGarment("watch", warmWatchMetal.name),
    ).toContain("metal");

    const watchLeather = recommendNextColorForGarment({
      garmentType: "watch",
      season: "Year-Round",
      activePalette: midCool,
      wardrobeTrack: "menswear",
      finish: "smooth-leather",
    });
    expect(
      getSwatchFinishAffinitiesForGarment("watch", watchLeather.name),
    ).toContain("smooth-leather");

    const watchTextile = recommendNextColorForGarment({
      garmentType: "watch",
      season: "Year-Round",
      activePalette: midCool,
      wardrobeTrack: "menswear",
      finish: "textile",
    });
    expect(
      getSwatchFinishAffinitiesForGarment("watch", watchTextile.name),
    ).toContain("textile");

    const beltSuede = recommendNextColorForGarment({
      garmentType: "belt",
      season: "Year-Round",
      activePalette: midCool,
      wardrobeTrack: "menswear",
      finish: "suede",
    });
    expect(
      getSwatchFinishAffinitiesForGarment("belt", beltSuede.name),
    ).toContain("suede");
    expect(beltSuede.name).toBe("Stone");
  });

  it("falls back to activePalette matches before falling back to unfiltered rotation when zero swatches match", () => {
    // crisp-cool has zero suede-eligible belt swatches across rotation & activePalette
    const rotation = getGarmentColorRotation({
      garmentType: "belt",
      activePalette: crispCool,
      wardrobeTrack: "menswear",
    });
    const hasAnySuede = crispCool.swatches.some((swatch) =>
      getSwatchFinishAffinitiesForGarment("belt", swatch.name).includes(
        "suede",
      ),
    );
    expect(hasAnySuede).toBe(false);

    const zeroMatchBelt = recommendNextColorForGarment({
      garmentType: "belt",
      season: "Year-Round",
      activePalette: crispCool,
      wardrobeTrack: "menswear",
      finish: "suede",
    });
    expect(zeroMatchBelt).toEqual(rotation[0]);

    // Synthetic palette with only a suede swatch in activePalette (excluded by rotation or fallback step 2)
    const suedeFallbackPalette: ColorPalette = {
      ...crispCool,
      swatches: [
        ...crispCool.swatches.filter(
          (swatch) =>
            !getSwatchFinishAffinitiesForGarment("belt", swatch.name).includes(
              "suede",
            ),
        ),
        { name: "Taupe", hex: "#9E9285", role: "top" },
      ],
    };
    const picked = recommendNextColorForGarment({
      garmentType: "belt",
      season: "Year-Round",
      activePalette: suedeFallbackPalette,
      wardrobeTrack: "menswear",
      finish: "suede",
    });
    expect(picked.name).toBe("Taupe");
  });
});

describe("ItemDetailSheet Material / Finish selector", () => {
  const midCool = resolvePalette("mid-cool", "balanced");
  const crispCool = resolvePalette("crisp-cool", "balanced");

  function renderFinishSheet(
    overrides: Partial<Parameters<typeof ItemDetailSheet>[0]> = {},
  ) {
    return render(
      createElement(ItemDetailSheet, {
        open: true,
        onOpenChange: vi.fn(),
        item: null,
        activePalette: midCool,
        wardrobeTrack: "menswear",
        colorAppetite: "balanced",
        onSaveNew: vi.fn(),
        onUpdateItem: vi.fn(),
        onSetStatus: vi.fn(),
        onAdjustSockOwned: vi.fn(),
        onSetSockTarget: vi.fn(),
        onDeleteItem: vi.fn(),
        ...overrides,
      }),
    );
  }

  it("renders Material / Finish strictly for the 6 multi-finish silhouettes with min-h-11 buttons in Silhouette -> Finish -> Season order", () => {
    const multiCases: readonly {
      category: string;
      garmentType: GarmentType;
      track: "menswear" | "womenswear";
    }[] = [
      { category: "Accessories", garmentType: "watch", track: "menswear" },
      { category: "Accessories", garmentType: "belt", track: "menswear" },
      { category: "Shoes", garmentType: "sneakers", track: "menswear" },
      { category: "Shoes", garmentType: "loafers", track: "menswear" },
      { category: "Shoes", garmentType: "flats", track: "womenswear" },
      { category: "Shoes", garmentType: "sandals", track: "womenswear" },
    ];

    for (const testCase of multiCases) {
      const rendered = renderFinishSheet({ wardrobeTrack: testCase.track });
      fireEvent.change(screen.getByLabelText("Category"), {
        target: { value: testCase.category },
      });
      fireEvent.click(
        screen.getByRole("button", {
          name: GARMENT_LABEL_BY_TYPE[testCase.garmentType],
        }),
      );

      const silhouetteGroup = screen.getByRole("group", { name: "Silhouette" });
      const finishGroup = screen.getByRole("group", {
        name: "Material / Finish",
      });
      const seasonSelect = screen.getByLabelText("Season");

      assertPrecedes(silhouetteGroup, finishGroup);
      assertPrecedes(finishGroup, seasonSelect);

      const expectedOptions = getMultiFinishOptionsForGarment(
        testCase.garmentType,
      );
      const finishButtons = within(finishGroup).getAllByRole("button");
      expect(finishButtons).toHaveLength(expectedOptions.length);
      for (const button of finishButtons) {
        expect(button.classList.contains("min-h-11")).toBe(true);
      }
      for (const option of expectedOptions) {
        expect(
          within(finishGroup).getByRole("button", {
            name: getGarmentFinishLabel(testCase.garmentType, option),
          }),
        ).toBeTruthy();
      }
      rendered.unmount();
    }

    const nonMultiCases: readonly {
      category: string;
      garmentType: GarmentType;
      track: "menswear" | "womenswear";
    }[] = [
      { category: "Shoes", garmentType: "boots", track: "menswear" },
      { category: "Shoes", garmentType: "oxfords", track: "menswear" },
      { category: "Shoes", garmentType: "dress-shoes", track: "menswear" },
      { category: "Shoes", garmentType: "heels", track: "womenswear" },
      { category: "Bottoms", garmentType: "jeans", track: "menswear" },
      { category: "Base Tops", garmentType: "crewneck-tee", track: "menswear" },
      { category: "Accessories", garmentType: "sunglasses", track: "menswear" },
      { category: "Accessories", garmentType: "crew-socks", track: "menswear" },
    ];

    for (const testCase of nonMultiCases) {
      const rendered = renderFinishSheet({ wardrobeTrack: testCase.track });
      fireEvent.change(screen.getByLabelText("Category"), {
        target: { value: testCase.category },
      });
      fireEvent.click(
        screen.getByRole("button", {
          name: GARMENT_LABEL_BY_TYPE[testCase.garmentType],
        }),
      );
      expect(
        screen.queryByRole("group", { name: "Material / Finish" }),
      ).toBeNull();
      rendered.unmount();
    }
  });

  it("defaults a 2nd watch on a casual-only routine to Nylon & Sport with textile swatch, Wear for, and guide", () => {
    const existingSteelWatch = makeItem({
      id: "watch-steel",
      category: "Accessories",
      garmentType: "watch",
      colorName: "Brushed Steel",
      colorHex: "#8C9196",
    });
    const expectedTextileSwatch = recommendNextColorForGarment({
      garmentType: "watch",
      season: "Year-Round",
      activePalette: midCool,
      existingItems: [existingSteelWatch],
      wardrobeTrack: "menswear",
      colorAppetite: "balanced",
      finish: "textile",
    });

    renderFinishSheet({
      existingItems: [existingSteelWatch],
      starterRoutine: CASUAL_ONLY_ROUTINE,
    });

    fireEvent.change(screen.getByLabelText("Category"), {
      target: { value: "Accessories" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Watch" }));

    const finishGroup = screen.getByRole("group", {
      name: "Material / Finish",
    });
    expect(
      within(finishGroup).getByText("Suggested: Nylon & Sport"),
    ).toBeTruthy();
    expect(
      within(finishGroup)
        .getByRole("button", { name: "Nylon & Sport" })
        .getAttribute("aria-pressed"),
    ).toBe("true");

    const colorLabelInput = screen.getByLabelText(
      "Color label",
    ) as HTMLInputElement;
    expect(colorLabelInput.value).toBe(expectedTextileSwatch.name);
    expect(
      within(getSwatchButton(expectedTextileSwatch.name)).getByText(
        "Suggested",
      ),
    ).toBeTruthy();

    expect(screen.getByText("Lounge, Everyday")).toBeTruthy();
    const expectedGuide = resolveGarmentGuide(
      "watch",
      expectedTextileSwatch.name,
      "menswear",
      "textile",
    );
    expect(expectedGuide).toBeTruthy();
    if (expectedGuide) {
      expect(screen.getByText(expectedGuide)).toBeTruthy();
    }
  });

  it("updates swatch, guide, rack cue, and Wear for on finish switch, keeps all swatches unlocked, and preserves explicit finish when picking Black", () => {
    renderFinishSheet({
      activePalette: crispCool,
      starterRoutine: MIXED_ROUTINE,
    });

    fireEvent.change(screen.getByLabelText("Category"), {
      target: { value: "Accessories" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Watch" }));

    const finishGroup = screen.getByRole("group", {
      name: "Material / Finish",
    });
    expect(
      within(finishGroup).getByText("Suggested: Metal Bracelet"),
    ).toBeTruthy();

    // Switch to Nylon & Sport (textile)
    fireEvent.click(
      within(finishGroup).getByRole("button", { name: "Nylon & Sport" }),
    );
    expect(within(finishGroup).getByText("Manual")).toBeTruthy();
    expect(screen.getByText("Lounge, Everyday")).toBeTruthy();

    // Re-clicking active silhouette must not clobber selected finish
    fireEvent.click(screen.getByRole("button", { name: "Watch" }));
    expect(
      within(finishGroup)
        .getByRole("button", { name: "Nylon & Sport" })
        .getAttribute("aria-pressed"),
    ).toBe("true");

    const expectedTextileSwatch = recommendNextColorForGarment({
      garmentType: "watch",
      season: "Year-Round",
      activePalette: crispCool,
      wardrobeTrack: "menswear",
      colorAppetite: "balanced",
      finish: "textile",
    });
    const colorLabelInput = screen.getByLabelText(
      "Color label",
    ) as HTMLInputElement;
    expect(colorLabelInput.value).toBe(expectedTextileSwatch.name);
    expect(
      within(getSwatchButton(expectedTextileSwatch.name)).getByText(
        "Suggested",
      ),
    ).toBeTruthy();

    // Pick Black under Nylon & Sport: Black remains unlocked and keeps textile guide/cue/Wear for
    const blackButton = getSwatchButton("Black") as HTMLButtonElement;
    expect(blackButton.disabled).toBe(false);
    fireEvent.click(blackButton);
    expect(colorLabelInput.value).toBe("Black");
    expect(screen.getByText("Lounge, Everyday")).toBeTruthy();

    const blackTextileCue = resolveColorRackCue(
      "#1F2428",
      "Black",
      "watch",
      "menswear",
      undefined,
      "textile",
    );
    const blackTextileGuide = resolveGarmentGuide(
      "watch",
      "Black",
      "menswear",
      "textile",
    );
    expect(blackTextileCue).toBeTruthy();
    expect(blackTextileGuide).toBeTruthy();
    if (blackTextileCue) {
      expect(screen.getByText(blackTextileCue)).toBeTruthy();
    }
    if (blackTextileGuide) {
      expect(screen.getByText(blackTextileGuide)).toBeTruthy();
    }

    // Switching to another silhouette resets finishTouched back to Suggested
    fireEvent.click(screen.getByRole("button", { name: "Belt" }));
    const beltFinishGroup = screen.getByRole("group", {
      name: "Material / Finish",
    });
    expect(
      within(beltFinishGroup).getByText("Suggested: Smooth Leather"),
    ).toBeTruthy();

    // Re-clicking the already-selected suggested finish stays a no-op (keeps Suggested:)
    fireEvent.click(
      within(beltFinishGroup).getByRole("button", { name: "Smooth Leather" }),
    );
    expect(
      within(beltFinishGroup).getByText("Suggested: Smooth Leather"),
    ).toBeTruthy();
    expect(within(beltFinishGroup).queryByText("Manual")).toBeNull();
  });

  it("maintains Suggested badge parity with draft swatch on zero-match finish fallback", () => {
    renderFinishSheet({
      activePalette: crispCool,
      starterRoutine: MIXED_ROUTINE,
    });

    fireEvent.change(screen.getByLabelText("Category"), {
      target: { value: "Accessories" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Belt" }));
    fireEvent.click(
      within(
        screen.getByRole("group", { name: "Material / Finish" }),
      ).getByRole("button", { name: "Suede" }),
    );

    const fallbackSwatch = recommendNextColorForGarment({
      garmentType: "belt",
      season: "Year-Round",
      activePalette: crispCool,
      wardrobeTrack: "menswear",
      colorAppetite: "balanced",
      finish: "suede",
    });
    const colorLabelInput = screen.getByLabelText(
      "Color label",
    ) as HTMLInputElement;
    expect(colorLabelInput.value).toBe(fallbackSwatch.name);
    expect(
      within(getSwatchButton(fallbackSwatch.name)).getByText("Suggested"),
    ).toBeTruthy();
  });

  it("in Edit mode updates Wear for, Shopping Guide, rack cue, and Copy Shopping Brief without overwriting saved color, preserves omitted finish on untouched legacy items, and clears finish across silhouette switches", () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });

    const onUpdateItem = vi.fn();
    const legacyWatch = makeItem({
      id: "legacy-watch",
      title: "Everyday Watch",
      category: "Accessories",
      garmentType: "watch",
      colorName: "Black",
      colorHex: "#1E2022",
      season: "Year-Round",
      status: "Need",
      notes: "",
    });

    const legacyRender = renderFinishSheet({
      item: legacyWatch,
      activePalette: crispCool,
      onUpdateItem,
    });

    // Switching finish updates Wear for, Shopping Guide, rack cue, and Copy Shopping Brief without overwriting color
    const finishGroup = screen.getByRole("group", {
      name: "Material / Finish",
    });
    fireEvent.click(
      within(finishGroup).getByRole("button", { name: "Nylon & Sport" }),
    );

    fireEvent.click(screen.getByRole("button", { name: "Change" }));
    const colorLabelInput = screen.getByLabelText(
      "Color label",
    ) as HTMLInputElement;
    expect(colorLabelInput.value).toBe("Black");
    expect(screen.getByText("Lounge, Everyday")).toBeTruthy();

    const textileCue = resolveColorRackCue(
      "#1E2022",
      "Black",
      "watch",
      "menswear",
      undefined,
      "textile",
    );
    const textileGuide = resolveGarmentGuide(
      "watch",
      "Black",
      "menswear",
      "textile",
    );
    if (textileCue) {
      expect(screen.getByText(textileCue)).toBeTruthy();
    }
    if (textileGuide) {
      expect(screen.getByText(textileGuide)).toBeTruthy();
    }

    fireEvent.click(
      screen.getByRole("button", { name: "Copy Shopping Brief" }),
    );
    expect(writeText).toHaveBeenCalledTimes(1);
    const briefMarkdown = writeText.mock.calls[0]?.[0] as string;
    expect(briefMarkdown).toContain("- **Material:** Nylon & Sport");
    if (textileGuide) {
      expect(briefMarkdown).toContain(textileGuide);
    }
    legacyRender.unmount();

    // Untouched legacy item keeps finish omitted on save
    const untouchedRender = renderFinishSheet({
      item: legacyWatch,
      activePalette: crispCool,
      onUpdateItem,
    });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect(onUpdateItem).toHaveBeenCalledTimes(1);
    const untouchedPayload = onUpdateItem.mock.calls[0]?.[1] as Record<
      string,
      unknown
    >;
    expect("finish" in untouchedPayload).toBe(false);
    untouchedRender.unmount();

    // Multi -> multi (watch suede -> belt) clears finish to undefined on save
    onUpdateItem.mockClear();
    const suedeWatch = makeItem({
      id: "suede-watch",
      title: "Suede Watch",
      category: "Accessories",
      garmentType: "watch",
      colorName: "Stone",
      colorHex: "#B9B8B2",
      season: "Year-Round",
      status: "Owned",
      finish: "suede",
    });
    const multiToMultiRender = renderFinishSheet({
      item: suedeWatch,
      onUpdateItem,
    });
    fireEvent.click(screen.getByRole("button", { name: "Belt" }));
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect(onUpdateItem).toHaveBeenCalledTimes(1);
    const multiToMultiPayload = onUpdateItem.mock.calls[0]?.[1] as Record<
      string,
      unknown
    >;
    expect("finish" in multiToMultiPayload).toBe(true);
    expect(multiToMultiPayload.finish).toBeUndefined();
    multiToMultiRender.unmount();

    // Multi -> non-finish (watch suede -> jeans) clears finish to undefined on save
    onUpdateItem.mockClear();
    renderFinishSheet({
      item: suedeWatch,
      onUpdateItem,
    });
    fireEvent.change(screen.getByLabelText("Category"), {
      target: { value: "Bottoms" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect(onUpdateItem).toHaveBeenCalledTimes(1);
    const multiToNonFinishPayload = onUpdateItem.mock.calls[0]?.[1] as Record<
      string,
      unknown
    >;
    expect("finish" in multiToNonFinishPayload).toBe(true);
    expect(multiToNonFinishPayload.finish).toBeUndefined();
  });
});
