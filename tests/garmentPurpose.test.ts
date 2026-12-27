import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ItemDetailSheet } from "@/components/ItemDetailSheet";
import { WardrobeView } from "@/components/WardrobeView";
import { MULTI_FINISH_OPTIONS_BY_GARMENT_TYPE } from "@/data/garmentMaterials";
import { DRESS_TIER_LABEL_BY_TIER } from "@/data/routineOptions";
import {
  formatGarmentDressTiers,
  getGarmentDressTiers,
} from "@/lib/garmentPurpose";
import { computeStarterCounts, resolvePalette } from "@/lib/seeding";
import {
  DRESS_TIERS,
  type DressTier,
  GARMENT_TYPES,
  type GarmentType,
  type MaterialFinish,
  type StarterRoutine,
  WARDROBE_TRACKS,
  type WardrobeItem,
  type WardrobeTrack,
} from "@/types/wardrobe";

afterEach(cleanup);

function makeItem(overrides: Partial<WardrobeItem> = {}): WardrobeItem {
  return {
    id: "item-1",
    title: "Dark Jeans",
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

function makeSingleTierRoutine(targetTier: DressTier): StarterRoutine {
  return {
    climate: "four-season",
    coverage: {
      lounge: targetTier === "lounge" ? "2-weeks" : "never",
      everyday: targetTier === "everyday" ? "2-weeks" : "never",
      "smart-casual": targetTier === "smart-casual" ? "2-weeks" : "never",
      "business-casual": targetTier === "business-casual" ? "2-weeks" : "never",
      formal: targetTier === "formal" ? "2-weeks" : "never",
    },
  };
}

function getParagraphContaining(labelPattern: RegExp): HTMLElement {
  const match = screen.getByText(labelPattern);
  const paragraph = match.closest("p");
  if (!paragraph) {
    throw new Error(`Expected paragraph ancestor for ${labelPattern}`);
  }
  return paragraph;
}

function assertPrecedes(earlier: Node, later: Node): void {
  expect(
    Boolean(
      earlier.compareDocumentPosition(later) & Node.DOCUMENT_POSITION_FOLLOWING,
    ),
  ).toBe(true);
}

describe("getGarmentDressTiers & formatGarmentDressTiers", () => {
  it("covers all 56 silhouettes across every wardrobe track in strictly increasing DRESS_TIERS order without duplicates", () => {
    expect(GARMENT_TYPES).toHaveLength(56);

    const tierIndexByValue = new Map<DressTier, number>(
      DRESS_TIERS.map((tier, index) => [tier, index]),
    );

    for (const garmentType of GARMENT_TYPES) {
      expect(getGarmentDressTiers(garmentType)).toEqual(
        getGarmentDressTiers(garmentType, "menswear"),
      );

      for (const track of WARDROBE_TRACKS) {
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
      }
    }
  });

  it("covers all DRESS_TIERS in DRESS_TIER_LABEL_BY_TIER and formats canonical labels with ', '", () => {
    expect(Object.keys(DRESS_TIER_LABEL_BY_TIER)).toEqual([...DRESS_TIERS]);

    const validLabels = new Set<string>(
      Object.values(DRESS_TIER_LABEL_BY_TIER),
    );

    for (const garmentType of GARMENT_TYPES) {
      for (const track of WARDROBE_TRACKS) {
        const tiers = getGarmentDressTiers(garmentType, track);
        const formatted = formatGarmentDressTiers(garmentType, track);
        const expected = tiers
          .map((tier) => DRESS_TIER_LABEL_BY_TIER[tier])
          .join(", ");

        expect(formatted).toBe(expected);
        const parts = formatted.split(", ");
        expect(parts).toHaveLength(tiers.length);
        for (const part of parts) {
          expect(validLabels.has(part)).toBe(true);
        }
      }
    }
  });

  it("stays consistent with computeStarterCounts for every single-tier routine across all tracks", () => {
    for (const track of WARDROBE_TRACKS) {
      for (const tier of DRESS_TIERS) {
        const routine = makeSingleTierRoutine(tier);
        const counts = computeStarterCounts(routine, track);

        for (const garmentType of GARMENT_TYPES) {
          if (counts[garmentType] > 0) {
            expect(
              getGarmentDressTiers(garmentType, track),
              `${track} / ${tier} seeded ${garmentType}`,
            ).toContain(tier);
          }
        }
      }
    }
  });

  it("reflects track-specific overrides and manual-add-only or off-track silhouettes", () => {
    // Track-specific overrides: trousers, loafers, jacket, tote
    expect(getGarmentDressTiers("trousers", "menswear")).toEqual([
      "smart-casual",
      "business-casual",
    ]);
    expect(getGarmentDressTiers("trousers", "womenswear")).toEqual([
      "smart-casual",
      "business-casual",
    ]);
    expect(getGarmentDressTiers("trousers", "gender-neutral")).toEqual([
      "everyday",
      "smart-casual",
      "business-casual",
    ]);

    expect(getGarmentDressTiers("loafers", "menswear")).toEqual([
      "smart-casual",
      "business-casual",
    ]);
    expect(getGarmentDressTiers("loafers", "womenswear")).toEqual([
      "smart-casual",
      "business-casual",
    ]);
    expect(getGarmentDressTiers("loafers", "gender-neutral")).toEqual([
      "smart-casual",
      "business-casual",
      "formal",
    ]);

    expect(getGarmentDressTiers("jacket", "menswear")).toEqual([
      "lounge",
      "everyday",
      "smart-casual",
      "business-casual",
    ]);
    expect(getGarmentDressTiers("jacket", "womenswear")).toEqual([
      "lounge",
      "everyday",
    ]);
    expect(getGarmentDressTiers("jacket", "gender-neutral")).toEqual([
      "lounge",
      "everyday",
    ]);

    expect(getGarmentDressTiers("tote", "menswear")).toEqual([
      "smart-casual",
      "business-casual",
    ]);
    expect(getGarmentDressTiers("tote", "womenswear")).toEqual([
      "smart-casual",
      "business-casual",
    ]);
    expect(getGarmentDressTiers("tote", "gender-neutral")).toEqual([
      "business-casual",
    ]);

    expect(getGarmentDressTiers("button-down", "menswear")).toEqual([
      "smart-casual",
      "business-casual",
    ]);
    expect(getGarmentDressTiers("button-down", "womenswear")).toEqual([
      "smart-casual",
      "business-casual",
      "formal",
    ]);
    expect(getGarmentDressTiers("button-down", "gender-neutral")).toEqual([
      "smart-casual",
      "business-casual",
      "formal",
    ]);

    // Manual-add-only and off-track silhouettes
    expect(getGarmentDressTiers("bag", "menswear")).toEqual([
      "everyday",
      "smart-casual",
      "business-casual",
    ]);
    expect(formatGarmentDressTiers("bag", "menswear")).toBe(
      "Everyday, Smart Casual, Business Casual",
    );
    expect(getGarmentDressTiers("day-dress", "menswear")).toEqual(["everyday"]);
    expect(formatGarmentDressTiers("day-dress", "menswear")).toBe("Everyday");
    expect(getGarmentDressTiers("heels", "menswear")).toEqual([
      "business-casual",
      "formal",
    ]);

    for (const track of WARDROBE_TRACKS) {
      expect(getGarmentDressTiers("sweatshirt", track)).toEqual([
        "lounge",
        "everyday",
      ]);
    }
  });

  it("pins the issue #109/#125 sock groups' dress tiers across every track", () => {
    for (const track of WARDROBE_TRACKS) {
      expect(getGarmentDressTiers("dress-socks", track)).toEqual([
        "business-casual",
        "formal",
      ]);
      expect(getGarmentDressTiers("casual-dress-socks", track)).toEqual([
        "everyday",
        "smart-casual",
      ]);
      expect(getGarmentDressTiers("crew-socks", track)).toEqual([
        "lounge",
        "everyday",
      ]);
      expect(getGarmentDressTiers("no-show-socks", track)).toEqual([
        "lounge",
        "everyday",
        "smart-casual",
      ]);
      expect(getGarmentDressTiers("boot-socks", track)).toEqual([
        "everyday",
        "smart-casual",
        "business-casual",
      ]);
    }
  });

  it("narrows dress tiers by finish and intersects with track across all 6 multi-finish silhouettes and 3 tracks", () => {
    const multiFinishSilhouettes = [
      "watch",
      "belt",
      "sneakers",
      "loafers",
      "flats",
      "sandals",
    ] as const satisfies readonly GarmentType[];

    const expectedBySilhouetteAndTrack: Record<
      (typeof multiFinishSilhouettes)[number],
      Record<
        WardrobeTrack,
        Partial<Record<MaterialFinish, readonly DressTier[]>>
      >
    > = {
      watch: {
        menswear: {
          metal: ["everyday", "smart-casual", "business-casual"],
          "smooth-leather": [
            "everyday",
            "smart-casual",
            "business-casual",
            "formal",
          ],
          suede: ["everyday", "smart-casual"],
          textile: ["lounge", "everyday"],
        },
        womenswear: {
          metal: ["everyday", "smart-casual", "business-casual"],
          "smooth-leather": [
            "everyday",
            "smart-casual",
            "business-casual",
            "formal",
          ],
          suede: ["everyday", "smart-casual"],
          textile: ["lounge", "everyday"],
        },
        "gender-neutral": {
          metal: ["everyday", "smart-casual", "business-casual"],
          "smooth-leather": [
            "everyday",
            "smart-casual",
            "business-casual",
            "formal",
          ],
          suede: ["everyday", "smart-casual"],
          textile: ["lounge", "everyday"],
        },
      },
      belt: {
        menswear: {
          "smooth-leather": [
            "everyday",
            "smart-casual",
            "business-casual",
            "formal",
          ],
          suede: ["everyday", "smart-casual"],
          textile: ["everyday"],
        },
        womenswear: {
          "smooth-leather": [
            "everyday",
            "smart-casual",
            "business-casual",
            "formal",
          ],
          suede: ["everyday", "smart-casual"],
          textile: ["everyday"],
        },
        "gender-neutral": {
          "smooth-leather": [
            "everyday",
            "smart-casual",
            "business-casual",
            "formal",
          ],
          suede: ["everyday", "smart-casual"],
          textile: ["everyday"],
        },
      },
      sneakers: {
        menswear: {
          "smooth-leather": ["everyday", "smart-casual"],
          suede: ["everyday", "smart-casual"],
          textile: ["lounge", "everyday"],
        },
        womenswear: {
          "smooth-leather": ["everyday", "smart-casual"],
          suede: ["everyday", "smart-casual"],
          textile: ["lounge", "everyday"],
        },
        "gender-neutral": {
          "smooth-leather": ["everyday", "smart-casual"],
          suede: ["everyday", "smart-casual"],
          textile: ["lounge", "everyday"],
        },
      },
      loafers: {
        menswear: {
          "smooth-leather": ["smart-casual", "business-casual"],
          suede: ["smart-casual"],
        },
        womenswear: {
          "smooth-leather": ["smart-casual", "business-casual"],
          suede: ["smart-casual"],
        },
        "gender-neutral": {
          "smooth-leather": ["smart-casual", "business-casual", "formal"],
          suede: ["smart-casual"],
        },
      },
      flats: {
        menswear: {
          "smooth-leather": ["everyday", "smart-casual", "business-casual"],
          suede: ["everyday", "smart-casual"],
        },
        womenswear: {
          "smooth-leather": ["everyday", "smart-casual", "business-casual"],
          suede: ["everyday", "smart-casual"],
        },
        "gender-neutral": {
          "smooth-leather": ["everyday", "smart-casual", "business-casual"],
          suede: ["everyday", "smart-casual"],
        },
      },
      sandals: {
        menswear: {
          "smooth-leather": ["everyday", "smart-casual"],
          suede: ["everyday"],
        },
        womenswear: {
          "smooth-leather": ["everyday", "smart-casual"],
          suede: ["everyday"],
        },
        "gender-neutral": {
          "smooth-leather": ["everyday", "smart-casual"],
          suede: ["everyday"],
        },
      },
    };

    for (const garmentType of multiFinishSilhouettes) {
      const options = MULTI_FINISH_OPTIONS_BY_GARMENT_TYPE[garmentType] ?? [];
      expect(options.length).toBeGreaterThan(1);

      for (const track of WARDROBE_TRACKS) {
        const baseTiers = getGarmentDressTiers(garmentType, track);
        expect(getGarmentDressTiers(garmentType, track, undefined)).toEqual(
          baseTiers,
        );
        expect(formatGarmentDressTiers(garmentType, track, undefined)).toBe(
          formatGarmentDressTiers(garmentType, track),
        );

        for (const finish of options) {
          const expected =
            expectedBySilhouetteAndTrack[garmentType][track][finish];
          expect(
            expected,
            `${garmentType} / ${track} / ${finish}`,
          ).toBeDefined();
          if (expected === undefined) {
            continue;
          }
          expect(
            getGarmentDressTiers(garmentType, track, finish),
            `${garmentType} / ${track} / ${finish}`,
          ).toEqual(expected);
          expect(
            formatGarmentDressTiers(garmentType, track, finish),
            `${garmentType} / ${track} / ${finish} formatted`,
          ).toBe(
            expected.map((tier) => DRESS_TIER_LABEL_BY_TIER[tier]).join(", "),
          );
        }
      }
    }

    // Pin watch narrowing across all 4 finishes.
    expect(formatGarmentDressTiers("watch", "menswear", "metal")).toBe(
      "Everyday, Smart Casual, Business Casual",
    );
    expect(formatGarmentDressTiers("watch", "menswear", "smooth-leather")).toBe(
      "Everyday, Smart Casual, Business Casual, Formal",
    );
    expect(formatGarmentDressTiers("watch", "menswear", "suede")).toBe(
      "Everyday, Smart Casual",
    );
    expect(formatGarmentDressTiers("watch", "menswear", "textile")).toBe(
      "Lounge, Everyday",
    );

    // Pin track intersection on loafers.
    expect(
      formatGarmentDressTiers("loafers", "gender-neutral", "smooth-leather"),
    ).toBe("Smart Casual, Business Casual, Formal");
    expect(
      formatGarmentDressTiers("loafers", "menswear", "smooth-leather"),
    ).toBe("Smart Casual, Business Casual");
    expect(
      formatGarmentDressTiers("loafers", "womenswear", "smooth-leather"),
    ).toBe("Smart Casual, Business Casual");
    for (const track of WARDROBE_TRACKS) {
      expect(formatGarmentDressTiers("loafers", track, "suede")).toBe(
        "Smart Casual",
      );
    }

    // Omitting finish returns exact existing base/track tiers verbatim for every silhouette.
    for (const garmentType of GARMENT_TYPES) {
      for (const track of WARDROBE_TRACKS) {
        expect(getGarmentDressTiers(garmentType, track, undefined)).toEqual(
          getGarmentDressTiers(garmentType, track),
        );
      }
    }
  });
});

describe("ItemDetailSheet wear purpose display", () => {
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

  it("renders Wear for below silhouette/color and size in Edit mode, updates live, reflects track, and exposes no hex codes", () => {
    renderSheet({
      item: makeItem({
        id: "jeans-1",
        title: "Dark Jeans",
        category: "Bottoms",
        garmentType: "jeans",
        colorName: "Navy",
        colorHex: "#1E2A3A",
      }),
      categorySizes: { Bottoms: "32x30" },
      wardrobeTrack: "menswear",
    });

    const subtitleLine = screen.getByText("Jeans · Navy");
    const sizeLine = getParagraphContaining(/^Bottoms size:/);
    expect(sizeLine.textContent).toBe("Bottoms size: 32x30");
    const wearForLine = getParagraphContaining(/^Wear for:/);
    expect(wearForLine.textContent).toBe("Wear for: Everyday, Smart Casual");

    assertPrecedes(subtitleLine, sizeLine);
    assertPrecedes(sizeLine, wearForLine);

    // Switching silhouette in Edit mode updates Wear for live.
    fireEvent.click(screen.getByRole("button", { name: "Lounge Shorts" }));
    expect(getParagraphContaining(/^Wear for:/).textContent).toBe(
      "Wear for: Lounge",
    );

    // Changing Category updates Wear for to the new category's selected silhouette.
    fireEvent.change(screen.getByLabelText("Category"), {
      target: { value: "Shoes" },
    });
    expect(getParagraphContaining(/^Wear for:/).textContent).toBe(
      "Wear for: Lounge, Everyday, Smart Casual",
    );

    fireEvent.click(screen.getByRole("button", { name: "Oxfords" }));
    expect(getParagraphContaining(/^Wear for:/).textContent).toBe(
      "Wear for: Formal",
    );

    expect(document.body.textContent ?? "").not.toMatch(/#[0-9a-fA-F]{6}/);
  });

  it("reflects wardrobeTrack differences for trousers in Edit mode without exposing hex codes", () => {
    const trousersItem = makeItem({
      id: "trousers-1",
      title: "Wool Trousers",
      category: "Bottoms",
      garmentType: "trousers",
      colorName: "Charcoal",
      colorHex: "#36383A",
    });

    const menswearRender = renderSheet({
      item: trousersItem,
      wardrobeTrack: "menswear",
    });
    expect(getParagraphContaining(/^Wear for:/).textContent).toBe(
      "Wear for: Smart Casual, Business Casual",
    );
    expect(document.body.textContent ?? "").not.toMatch(/#[0-9a-fA-F]{6}/);
    menswearRender.unmount();

    renderSheet({
      item: trousersItem,
      wardrobeTrack: "gender-neutral",
    });
    expect(getParagraphContaining(/^Wear for:/).textContent).toBe(
      "Wear for: Everyday, Smart Casual, Business Casual",
    );
    expect(document.body.textContent ?? "").not.toMatch(/#[0-9a-fA-F]{6}/);
  });

  it("renders Wear for in Add mode for default silhouette and updates live across silhouette and category switches", () => {
    renderSheet({
      item: null,
      wardrobeTrack: "menswear",
    });

    expect(getParagraphContaining(/^Wear for:/).textContent).toBe(
      "Wear for: Lounge, Everyday",
    );

    fireEvent.click(screen.getByRole("button", { name: "Button-Down Shirt" }));
    expect(getParagraphContaining(/^Wear for:/).textContent).toBe(
      "Wear for: Smart Casual, Business Casual",
    );

    fireEvent.change(screen.getByLabelText("Category"), {
      target: { value: "Bottoms" },
    });
    expect(getParagraphContaining(/^Wear for:/).textContent).toBe(
      "Wear for: Everyday, Smart Casual",
    );

    fireEvent.click(screen.getByRole("button", { name: "Joggers" }));
    expect(getParagraphContaining(/^Wear for:/).textContent).toBe(
      "Wear for: Lounge",
    );

    fireEvent.change(screen.getByLabelText("Category"), {
      target: { value: "Accessories" },
    });
    expect(getParagraphContaining(/^Wear for:/).textContent).toBe(
      "Wear for: Everyday, Smart Casual, Business Casual, Formal",
    );

    expect(document.body.textContent ?? "").not.toMatch(/#[0-9a-fA-F]{6}/);
  });
});

describe("WardrobeView restraint", () => {
  it("never renders Wear for wear-purpose text on WardrobeView grid cards", () => {
    const items: WardrobeItem[] = [
      makeItem({
        id: "need-jeans",
        title: "Navy Jeans",
        category: "Bottoms",
        garmentType: "jeans",
        status: "Need",
      }),
      makeItem({
        id: "owned-tee",
        title: "Soft White Tee",
        category: "Base Tops",
        garmentType: "crewneck-tee",
        colorName: "Soft White",
        colorHex: "#EFEDE8",
        status: "Owned",
      }),
      makeItem({
        id: "upgrade-trousers",
        title: "Charcoal Trousers",
        category: "Bottoms",
        garmentType: "trousers",
        colorName: "Charcoal",
        colorHex: "#36383A",
        status: "Upgrade",
      }),
    ];

    render(
      createElement(WardrobeView, {
        items,
        onSelectItem: vi.fn(),
        onAddItem: vi.fn(),
        onSetStatus: vi.fn(),
        onAdjustSockOwned: vi.fn(),
      }),
    );

    expect(screen.queryByText(/Wear for:/i)).toBeNull();
  });
});
