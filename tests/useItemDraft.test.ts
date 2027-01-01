import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useItemDraft } from "../src/hooks/useItemDraft";
import { resolvePalette } from "../src/lib/seeding";
import type { WardrobeItem } from "../src/types/wardrobe";

const activePalette = resolvePalette("mid-cool", "balanced");

function makeStoredItem(overrides: Partial<WardrobeItem> = {}): WardrobeItem {
  return {
    id: "stored-1",
    title: "Olive Watch",
    category: "Accessories",
    garmentType: "watch",
    colorName: "Olive",
    colorHex: "#5A5F3A",
    season: "Year-Round",
    status: "Need",
    notes: "",
    ...overrides,
  };
}

function renderDraft(props: { open: boolean; item: WardrobeItem | null }) {
  return renderHook(
    (nextProps: { open: boolean; item: WardrobeItem | null }) =>
      useItemDraft({
        open: nextProps.open,
        item: nextProps.item,
        activePalette,
        wardrobeTrack: "menswear",
        existingItems: [],
        colorAppetite: undefined,
        paletteMood: undefined,
      }),
    { initialProps: props },
  );
}

describe("useItemDraft titleTouched lifecycle (#208)", () => {
  it("opens an add draft pre-filled with the seeder title and an untouched title flag", () => {
    const { result } = renderDraft({ open: true, item: null });

    expect(result.current.draft.title).toBe("White T-Shirt");
    expect(result.current.titleTouched).toBe(false);
  });

  it("resets titleTouched and re-prefills the title when the add sheet reopens", () => {
    const { result, rerender } = renderDraft({ open: true, item: null });

    act(() => {
      result.current.setTitleTouched(true);
      result.current.setDraft((prev) => ({
        ...prev,
        title: "Charcoal Sport Watch Band for Pixel Watch 4",
      }));
    });
    expect(result.current.titleTouched).toBe(true);
    expect(result.current.draft.title).toBe(
      "Charcoal Sport Watch Band for Pixel Watch 4",
    );

    // Closing returns the key to "closed"; reopening re-runs the reset sweep.
    rerender({ open: false, item: null });
    rerender({ open: true, item: null });
    expect(result.current.titleTouched).toBe(false);
    expect(result.current.draft.title).toBe("White T-Shirt");
  });

  it("starts an edit draft from the stored title without touching the flag", () => {
    const { result } = renderDraft({ open: true, item: makeStoredItem() });

    expect(result.current.draft.title).toBe("Olive Watch");
    expect(result.current.titleTouched).toBe(false);
  });
});

describe("useItemDraft moreColorsOpen lifecycle (#228)", () => {
  it("starts the tier-3 disclosure collapsed on both add and edit opens", () => {
    const addDraft = renderDraft({ open: true, item: null });
    expect(addDraft.result.current.moreColorsOpen).toBe(false);
    addDraft.unmount();

    const editDraft = renderDraft({ open: true, item: makeStoredItem() });
    expect(editDraft.result.current.moreColorsOpen).toBe(false);
  });

  it("resets moreColorsOpen alongside colorPickerOpen when the sheet reopens", () => {
    const { result, rerender } = renderDraft({ open: true, item: null });

    act(() => {
      result.current.setMoreColorsOpen(true);
    });
    expect(result.current.moreColorsOpen).toBe(true);

    rerender({ open: false, item: null });
    rerender({ open: true, item: null });
    expect(result.current.moreColorsOpen).toBe(false);
  });
});
