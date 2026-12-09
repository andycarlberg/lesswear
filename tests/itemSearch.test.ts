import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { createElement, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ItemDetailSheet } from "@/components/ItemDetailSheet";
import { ReferenceView } from "@/components/ReferenceView";
import { WardrobeView } from "@/components/WardrobeView";
import { resolvePalette } from "@/data/palettes";
import {
  buildItemSearchQuery,
  buildItemSearchUrl,
  getSearchEngineLabel,
  SEARCH_ENGINE_OPTIONS,
  shouldShowItemSearch,
} from "@/lib/itemSearch";
import { createDefaultState } from "@/lib/storage";
import {
  type AppState,
  GARMENT_LABEL_BY_TYPE,
  type ReferenceProfile,
  type SearchEngine,
  type WardrobeItem,
} from "@/types/wardrobe";

afterEach(cleanup);

function makeItem(overrides: Partial<WardrobeItem> = {}): WardrobeItem {
  return {
    id: "item-1",
    title: "Oxford Shirt",
    category: "Base Tops",
    garmentType: "ocbd",
    colorName: "Soft White",
    colorHex: "#EFEDE8",
    season: "Year-Round",
    status: "Need",
    notes: "",
    ...overrides,
  };
}

function StatefulReferenceSearchHarness({
  initialSearchEngine,
  onUpdateProfileSpy,
}: {
  initialSearchEngine?: SearchEngine;
  onUpdateProfileSpy: (updates: Partial<ReferenceProfile>) => void;
}) {
  const baseState = createDefaultState("mid-cool");
  const [state, setState] = useState<AppState>(() => ({
    ...baseState,
    seeded: true,
    profile: {
      ...baseState.profile,
      ...(initialSearchEngine !== undefined
        ? { searchEngine: initialSearchEngine }
        : {}),
    },
  }));

  function handleUpdateProfile(updates: Partial<ReferenceProfile>) {
    onUpdateProfileSpy(updates);
    setState((prev) => ({
      ...prev,
      profile: {
        ...prev.profile,
        ...updates,
      },
    }));
  }

  return createElement(ReferenceView, {
    state,
    onUpdateProfile: handleUpdateProfile,
    onResetAndReseed: vi.fn(),
    onSyncRoutine: vi.fn(),
    onExportJson: () => "{}",
    onImportJson: () => ({ ok: true as const, state }),
  });
}

describe("buildItemSearchQuery", () => {
  it("dedupes colorName case-insensitively for single-word and multi-word colors already in title", () => {
    expect(
      buildItemSearchQuery({
        title: "Navy Chinos",
        colorName: "navy",
        garmentType: "chinos",
        wardrobeTrack: "gender-neutral",
      }),
    ).toBe("Navy Chinos");

    expect(
      buildItemSearchQuery({
        title: "dark brown Boots",
        colorName: "Dark Brown",
        garmentType: "boots",
        wardrobeTrack: "gender-neutral",
      }),
    ).toBe("dark brown Boots");

    expect(
      buildItemSearchQuery({
        title: "Dark Brown Boots",
        colorName: "Dark Brown",
        garmentType: "boots",
        wardrobeTrack: "menswear",
      }),
    ).toBe("men's Dark Brown Boots");
  });

  it("deduplicates overlapping color tokens while preserving word boundaries", () => {
    expect(
      buildItemSearchQuery({
        title: "White Oxford Shirt",
        colorName: "Soft White",
        garmentType: "ocbd",
        wardrobeTrack: "gender-neutral",
      }),
    ).toBe("Soft White Oxford Shirt");

    expect(
      buildItemSearchQuery({
        title: "White Oxford Shirt",
        colorName: "Soft White",
        garmentType: "ocbd",
        wardrobeTrack: "menswear",
      }),
    ).toBe("men's Soft White Oxford Shirt");
  });

  it("prepends colorName when absent from title", () => {
    expect(
      buildItemSearchQuery({
        title: "Crewneck Tee",
        colorName: "Soft White",
        garmentType: "crewneck-tee",
        wardrobeTrack: "gender-neutral",
      }),
    ).toBe("Soft White Crewneck Tee");
  });

  it("respects word boundaries so substring matches do not suppress colorName", () => {
    expect(
      buildItemSearchQuery({
        title: "Oliver Coat",
        colorName: "Olive",
        garmentType: "coat",
        wardrobeTrack: "gender-neutral",
      }),
    ).toBe("Olive Oliver Coat");

    expect(
      buildItemSearchQuery({
        title: "Oliver Coat",
        colorName: "Olive",
        garmentType: "coat",
        wardrobeTrack: "menswear",
      }),
    ).toBe("men's Olive Oliver Coat");
  });

  it("handles wardrobeTrack qualifiers without duplicating existing qualifiers", () => {
    expect(
      buildItemSearchQuery({
        title: "Chinos",
        colorName: "Navy",
        garmentType: "chinos",
        wardrobeTrack: "menswear",
      }),
    ).toBe("men's Navy Chinos");

    expect(
      buildItemSearchQuery({
        title: "Blouse",
        colorName: "Soft White",
        garmentType: "blouse",
        wardrobeTrack: "womenswear",
      }),
    ).toBe("women's Soft White Blouse");

    expect(
      buildItemSearchQuery({
        title: "Crewneck Tee",
        colorName: "Charcoal",
        garmentType: "crewneck-tee",
        wardrobeTrack: "gender-neutral",
      }),
    ).toBe("Charcoal Crewneck Tee");

    expect(
      buildItemSearchQuery({
        title: "Crewneck Tee",
        colorName: "Charcoal",
        garmentType: "crewneck-tee",
      }),
    ).toBe("Charcoal Crewneck Tee");

    expect(
      buildItemSearchQuery({
        title: "Men's Oxford Shirt",
        colorName: "Soft White",
        garmentType: "ocbd",
        wardrobeTrack: "menswear",
      }),
    ).toBe("Soft White Men's Oxford Shirt");

    expect(
      buildItemSearchQuery({
        title: "Women's Trench Coat",
        colorName: "Stone",
        garmentType: "trench-coat",
        wardrobeTrack: "womenswear",
      }),
    ).toBe("Stone Women's Trench Coat");
  });

  it("defensively strips #RRGGBB and #RGB hex codes from title and colorName", () => {
    expect(
      buildItemSearchQuery({
        title: "Crewneck #1E2A3A Tee #abc",
        colorName: "Soft #F7F6F3 White #fff",
        garmentType: "crewneck-tee",
        wardrobeTrack: "gender-neutral",
      }),
    ).toBe("Soft White Crewneck Tee");
  });

  it("falls back to GARMENT_LABEL_BY_TYPE when title is empty or whitespace", () => {
    expect(
      buildItemSearchQuery({
        title: "",
        colorName: "Navy",
        garmentType: "trench-coat",
        wardrobeTrack: "womenswear",
      }),
    ).toBe(`women's Navy ${GARMENT_LABEL_BY_TYPE["trench-coat"]}`);

    expect(
      buildItemSearchQuery({
        title: "   ",
        colorName: "Charcoal",
        garmentType: "crewneck-tee",
        wardrobeTrack: "gender-neutral",
      }),
    ).toBe(`Charcoal ${GARMENT_LABEL_BY_TYPE["crewneck-tee"]}`);

    expect(
      buildItemSearchQuery({
        title: "#1E2A3A #fff",
        colorName: "Olive",
        garmentType: "jacket",
        wardrobeTrack: "gender-neutral",
      }),
    ).toBe(`Olive ${GARMENT_LABEL_BY_TYPE.jacket}`);
  });
});

describe("buildItemSearchUrl", () => {
  it("builds exact encoded URLs across duckduckgo (and default), google, and amazon with no hex codes", () => {
    const input = {
      title: "Crewneck Tee #1E2A3A",
      colorName: "Soft White #fff",
      garmentType: "crewneck-tee" as const,
      wardrobeTrack: "menswear" as const,
    };
    const expectedQuery = encodeURIComponent("men's Soft White Crewneck Tee");

    const defaultUrl = buildItemSearchUrl(input);
    const ddgUrl = buildItemSearchUrl(input, "duckduckgo");
    const googleUrl = buildItemSearchUrl(input, "google");
    const amazonUrl = buildItemSearchUrl(input, "amazon");

    expect(defaultUrl).toBe(`https://duckduckgo.com/?q=${expectedQuery}`);
    expect(ddgUrl).toBe(`https://duckduckgo.com/?q=${expectedQuery}`);
    expect(googleUrl).toBe(`https://www.google.com/search?q=${expectedQuery}`);
    expect(amazonUrl).toBe(`https://www.amazon.com/s?k=${expectedQuery}`);

    for (const url of [defaultUrl, ddgUrl, googleUrl, amazonUrl]) {
      expect(url).not.toMatch(/#[0-9a-fA-F]{3,6}/);
      expect(decodeURIComponent(url)).not.toMatch(/#[0-9a-fA-F]{3,6}/);
    }
  });

  it("exposes search helpers consistent with engine options", () => {
    expect(shouldShowItemSearch(true, "Need")).toBe(true);
    expect(shouldShowItemSearch(true, "Upgrade")).toBe(true);
    expect(shouldShowItemSearch(true, "Owned")).toBe(false);
    expect(shouldShowItemSearch(false, "Need")).toBe(false);
    expect(getSearchEngineLabel("duckduckgo")).toBe("DuckDuckGo");
    expect(getSearchEngineLabel("google")).toBe("Google");
    expect(getSearchEngineLabel("amazon")).toBe("Amazon");
    expect(SEARCH_ENGINE_OPTIONS).toHaveLength(3);
  });

  it("replaces unpaired surrogates in title and colorName before URI encoding while preserving valid pairs", () => {
    const titleWithLoneHigh = buildItemSearchUrl({
      title: "\ud800",
      colorName: "Navy",
      garmentType: "jeans",
      wardrobeTrack: "gender-neutral",
    });
    expect(titleWithLoneHigh).toBe(
      `https://duckduckgo.com/?q=${encodeURIComponent("Navy \uFFFD")}`,
    );

    const colorWithLoneLow = buildItemSearchUrl({
      title: "Oxford Shirt",
      colorName: "Navy \udc00",
      garmentType: "ocbd",
      wardrobeTrack: "gender-neutral",
    });
    expect(colorWithLoneLow).toBe(
      `https://duckduckgo.com/?q=${encodeURIComponent("Navy \uFFFD Oxford Shirt")}`,
    );

    const validPairUrl = buildItemSearchUrl({
      title: "Tee \ud83d\udc55",
      colorName: "Soft White",
      garmentType: "crewneck-tee",
      wardrobeTrack: "gender-neutral",
    });
    expect(validPairUrl).toBe(
      `https://duckduckgo.com/?q=${encodeURIComponent("Soft White Tee \ud83d\udc55")}`,
    );
  });
});

describe("ItemDetailSheet item search link", () => {
  const activePalette = resolvePalette("mid-cool", "balanced");

  it("renders DuckDuckGo search link with safe target/rel/min-h-11 in edit mode for Need and Upgrade items", () => {
    for (const status of ["Need", "Upgrade"] as const) {
      const { unmount } = render(
        createElement(ItemDetailSheet, {
          open: true,
          onOpenChange: vi.fn(),
          item: makeItem({
            id: `item-${status}`,
            title: "Oxford Shirt",
            colorName: "Soft White",
            garmentType: "ocbd",
            status,
          }),
          activePalette,
          wardrobeTrack: "menswear",
          onSaveNew: vi.fn(),
          onUpdateItem: vi.fn(),
          onSetStatus: vi.fn(),
          onDeleteItem: vi.fn(),
        }),
      );

      const link = screen.getByRole("link", {
        name: /Search on DuckDuckGo/i,
      }) as HTMLAnchorElement;
      expect(link.getAttribute("target")).toBe("_blank");
      expect(link.getAttribute("rel")).toBe("noopener noreferrer");
      expect(link.classList.contains("min-h-11")).toBe(true);
      expect(link.getAttribute("href")).toBe(
        `https://duckduckgo.com/?q=${encodeURIComponent("men's Soft White Oxford Shirt")}`,
      );

      unmount();
    }
  });

  it("omits search link for Owned items and in add mode (item={null})", () => {
    const ownedRender = render(
      createElement(ItemDetailSheet, {
        open: true,
        onOpenChange: vi.fn(),
        item: makeItem({ status: "Owned" }),
        activePalette,
        onSaveNew: vi.fn(),
        onUpdateItem: vi.fn(),
        onSetStatus: vi.fn(),
        onDeleteItem: vi.fn(),
      }),
    );
    expect(screen.queryByRole("link", { name: /Search on/i })).toBeNull();
    ownedRender.unmount();

    render(
      createElement(ItemDetailSheet, {
        open: true,
        onOpenChange: vi.fn(),
        item: null,
        activePalette,
        onSaveNew: vi.fn(),
        onUpdateItem: vi.fn(),
        onSetStatus: vi.fn(),
        onDeleteItem: vi.fn(),
      }),
    );
    expect(screen.queryByRole("link", { name: /Search on/i })).toBeNull();
  });

  it("updates link visibility and href live when toggling status, changing title, or picking another swatch", () => {
    const alternateSwatch = activePalette.swatches.find(
      (swatch) => swatch.name !== "Soft White",
    );
    if (!alternateSwatch) {
      throw new Error("Expected alternate swatch in mid-cool palette");
    }

    render(
      createElement(ItemDetailSheet, {
        open: true,
        onOpenChange: vi.fn(),
        item: makeItem({
          title: "Oxford Shirt",
          colorName: "Soft White",
          garmentType: "ocbd",
          status: "Owned",
        }),
        activePalette,
        wardrobeTrack: "menswear",
        onSaveNew: vi.fn(),
        onUpdateItem: vi.fn(),
        onSetStatus: vi.fn(),
        onDeleteItem: vi.fn(),
      }),
    );

    expect(screen.queryByRole("link", { name: /Search on/i })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Need" }));
    let link = screen.getByRole("link", {
      name: /Search on DuckDuckGo/i,
    }) as HTMLAnchorElement;
    expect(link.getAttribute("href")).toBe(
      `https://duckduckgo.com/?q=${encodeURIComponent("men's Soft White Oxford Shirt")}`,
    );

    fireEvent.click(screen.getByRole("button", { name: "Owned" }));
    expect(screen.queryByRole("link", { name: /Search on/i })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Upgrade" }));
    link = screen.getByRole("link", {
      name: /Search on DuckDuckGo/i,
    }) as HTMLAnchorElement;

    const titleInput = screen.getByLabelText("Title");
    fireEvent.change(titleInput, { target: { value: "Linen Shirt" } });
    expect(link.getAttribute("href")).toBe(
      `https://duckduckgo.com/?q=${encodeURIComponent("men's Soft White Linen Shirt")}`,
    );

    fireEvent.click(screen.getByRole("button", { name: "Change" }));
    fireEvent.click(screen.getByRole("button", { name: alternateSwatch.name }));
    expect(link.getAttribute("href")).toBe(
      `https://duckduckgo.com/?q=${encodeURIComponent(`men's ${alternateSwatch.name} Linen Shirt`)}`,
    );
  });

  it("respects searchEngine='google' and searchEngine='amazon'", () => {
    const item = makeItem({
      title: "Crewneck Tee",
      colorName: "Navy",
      garmentType: "crewneck-tee",
      status: "Need",
    });
    const encodedQuery = encodeURIComponent("women's Navy Crewneck Tee");

    const googleRender = render(
      createElement(ItemDetailSheet, {
        open: true,
        onOpenChange: vi.fn(),
        item,
        activePalette,
        wardrobeTrack: "womenswear",
        searchEngine: "google",
        onSaveNew: vi.fn(),
        onUpdateItem: vi.fn(),
        onSetStatus: vi.fn(),
        onDeleteItem: vi.fn(),
      }),
    );

    const googleLink = screen.getByRole("link", {
      name: /Search on Google/i,
    }) as HTMLAnchorElement;
    expect(googleLink.getAttribute("href")).toBe(
      `https://www.google.com/search?q=${encodedQuery}`,
    );
    googleRender.unmount();

    render(
      createElement(ItemDetailSheet, {
        open: true,
        onOpenChange: vi.fn(),
        item,
        activePalette,
        wardrobeTrack: "womenswear",
        searchEngine: "amazon",
        onSaveNew: vi.fn(),
        onUpdateItem: vi.fn(),
        onSetStatus: vi.fn(),
        onDeleteItem: vi.fn(),
      }),
    );

    const amazonLink = screen.getByRole("link", {
      name: /Search on Amazon/i,
    }) as HTMLAnchorElement;
    expect(amazonLink.getAttribute("href")).toBe(
      `https://www.amazon.com/s?k=${encodedQuery}`,
    );
  });
});

describe("WardrobeView grid cards", () => {
  it("never renders search links or target='_blank' links on Need, Upgrade, or Owned cards", () => {
    const items: WardrobeItem[] = [
      makeItem({ id: "need-1", title: "Need Chinos", status: "Need" }),
      makeItem({ id: "upgrade-1", title: "Upgrade Coat", status: "Upgrade" }),
      makeItem({ id: "owned-1", title: "Owned Tee", status: "Owned" }),
    ];

    const { container } = render(
      createElement(WardrobeView, {
        items,
        activePalette: resolvePalette("mid-cool", "balanced"),
        onSelectItem: vi.fn(),
        onAddItem: vi.fn(),
        onSetStatus: vi.fn(),
      }),
    );

    expect(screen.queryAllByRole("link")).toHaveLength(0);
    expect(screen.queryByText(/Search on/i)).toBeNull();
    expect(container.querySelectorAll('a[target="_blank"]')).toHaveLength(0);
    expect(container.querySelectorAll("article a")).toHaveLength(0);
  });
});

describe("ReferenceView Item Search selector", () => {
  it("calls onUpdateProfile({ searchEngine }) and updates aria-pressed when selecting engines", () => {
    const onUpdateProfileSpy = vi.fn();

    render(
      createElement(StatefulReferenceSearchHarness, {
        onUpdateProfileSpy,
      }),
    );

    const searchRegion = screen.getByRole("region", { name: "Item Search" });
    const duckduckgoButton = within(searchRegion).getByRole("button", {
      name: "DuckDuckGo",
    });
    const googleButton = within(searchRegion).getByRole("button", {
      name: "Google",
    });
    const amazonButton = within(searchRegion).getByRole("button", {
      name: "Amazon",
    });

    expect(duckduckgoButton.getAttribute("aria-pressed")).toBe("true");
    expect(googleButton.getAttribute("aria-pressed")).toBe("false");
    expect(amazonButton.getAttribute("aria-pressed")).toBe("false");

    fireEvent.click(googleButton);
    expect(onUpdateProfileSpy).toHaveBeenCalledWith({ searchEngine: "google" });
    expect(googleButton.getAttribute("aria-pressed")).toBe("true");
    expect(duckduckgoButton.getAttribute("aria-pressed")).toBe("false");

    fireEvent.click(amazonButton);
    expect(onUpdateProfileSpy).toHaveBeenCalledWith({ searchEngine: "amazon" });
    expect(amazonButton.getAttribute("aria-pressed")).toBe("true");
    expect(googleButton.getAttribute("aria-pressed")).toBe("false");

    fireEvent.click(duckduckgoButton);
    expect(onUpdateProfileSpy).toHaveBeenCalledWith({
      searchEngine: "duckduckgo",
    });
    expect(duckduckgoButton.getAttribute("aria-pressed")).toBe("true");
    expect(amazonButton.getAttribute("aria-pressed")).toBe("false");
  });
});
