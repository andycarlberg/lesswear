import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { useWardrobeStore } from "@/hooks/useWardrobeStore";
import { SCHEMA_VERSION, type WardrobeItem } from "@/types/wardrobe";

function makeItem(
  id: string,
  overrides: Partial<WardrobeItem> = {},
): WardrobeItem {
  return {
    id,
    title: `Item ${id}`,
    category: "Base Tops",
    garmentType: "crewneck-tee",
    colorName: "Charcoal",
    colorHex: "#363B40",
    season: "Year-Round",
    status: "Need",
    notes: "",
    ...overrides,
  };
}

function makeMinimalV7State(items: WardrobeItem[]): string {
  return JSON.stringify({
    schemaVersion: SCHEMA_VERSION,
    seeded: true,
    items,
    profile: {
      activePaletteId: "mid-cool",
      sizingNotes: "",
      sockRules: "",
      customRules: "",
    },
  });
}

type Store = ReturnType<typeof useWardrobeStore>;
type StoreResult = { readonly current: Store };

function seedStore(items: WardrobeItem[]): StoreResult {
  const { result } = renderHook(() => useWardrobeStore());
  let imported: ReturnType<typeof result.current.importJson> | undefined;
  act(() => {
    imported = result.current.importJson(makeMinimalV7State(items));
  });
  expect(imported?.ok).toBe(true);
  return result;
}

function findItem(result: StoreResult, id: string): WardrobeItem {
  const item = result.current.state.items.find(
    (candidate) => candidate.id === id,
  );
  expect(item).toBeDefined();
  if (!item) throw new Error(`item ${id} not found`);
  return item;
}

describe("color provenance (Option C tri-state)", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("UPDATE_ITEM stamps colorEdited: true when the patch changes colorHex or colorName", () => {
    const result = seedStore([makeItem("a"), makeItem("b")]);

    act(() => {
      result.current.updateItem("a", { colorHex: "#243447" });
    });
    expect(findItem(result, "a").colorEdited).toBe(true);

    act(() => {
      result.current.updateItem("b", { colorName: "Navy" });
    });
    expect(findItem(result, "b").colorEdited).toBe(true);
  });

  it("UPDATE_ITEM ignores case-only colorHex differences (sheet normalizes to uppercase)", () => {
    const result = seedStore([makeItem("a", { colorHex: "#363b40" })]);

    act(() => {
      result.current.updateItem("a", { colorHex: "#363B40", notes: "Slim" });
    });
    let item = findItem(result, "a");
    expect(item.colorHex).toBe("#363B40");
    expect(item.notes).toBe("Slim");
    expect("colorEdited" in item).toBe(false);

    act(() => {
      result.current.updateItem("a", { colorHex: "#243447" });
    });
    item = findItem(result, "a");
    expect(item.colorHex).toBe("#243447");
    expect(item.colorEdited).toBe(true);
  });

  it("UPDATE_ITEM with only title or notes leaves colorEdited absent", () => {
    const result = seedStore([makeItem("a")]);

    act(() => {
      result.current.updateItem("a", { title: "Renamed tee" });
    });
    let item = findItem(result, "a");
    expect(item.title).toBe("Renamed tee");
    expect("colorEdited" in item).toBe(false);

    act(() => {
      result.current.updateItem("a", { notes: "Slim fit" });
    });
    item = findItem(result, "a");
    expect(item.notes).toBe("Slim fit");
    expect("colorEdited" in item).toBe(false);
  });

  it("UPDATE_ITEM with unchanged colorHex and colorName does not stamp a color edit", () => {
    const result = seedStore([makeItem("a")]);
    const before = findItem(result, "a");

    // ItemDetailSheet saves always include the full color payload, even when
    // the user only edited notes — unchanged values must not count as edits.
    act(() => {
      result.current.updateItem("a", {
        title: before.title,
        colorName: before.colorName,
        colorHex: before.colorHex,
        notes: "Notes only",
      });
    });
    const item = findItem(result, "a");
    expect(item.notes).toBe("Notes only");
    expect("colorEdited" in item).toBe(false);
  });

  it("UPDATE_ITEM patches with colorEdited: false are ignored — absence stays absent and true stays true", () => {
    const result = seedStore([
      makeItem("fresh"),
      makeItem("edited", { colorEdited: true }),
    ]);

    act(() => {
      result.current.updateItem("fresh", { colorEdited: false });
    });
    const fresh = findItem(result, "fresh");
    expect("colorEdited" in fresh).toBe(false);

    act(() => {
      result.current.updateItem("edited", { colorEdited: false });
    });
    const edited = findItem(result, "edited");
    expect(edited.colorEdited).toBe(true);

    // An explicit colorEdited: true patch still stamps a fresh item.
    act(() => {
      result.current.updateItem("fresh", { colorEdited: true });
    });
    expect(findItem(result, "fresh").colorEdited).toBe(true);
  });

  it("RECOLOR_ITEMS never changes colorEdited either way", () => {
    const result = seedStore([
      makeItem("fresh"),
      makeItem("edited", { colorEdited: true }),
    ]);

    act(() => {
      result.current.recolorItems([
        { id: "fresh", colorName: "Navy", colorHex: "#1E2A3A" },
        {
          id: "edited",
          colorName: "Rust",
          colorHex: "#A24E2C",
          title: "Rust Tee",
        },
      ]);
    });
    const fresh = findItem(result, "fresh");
    expect(fresh.colorHex).toBe("#1E2A3A");
    expect("colorEdited" in fresh).toBe(false);

    const edited = findItem(result, "edited");
    expect(edited.colorHex).toBe("#A24E2C");
    expect(edited.title).toBe("Rust Tee");
    expect(edited.colorEdited).toBe(true);
  });

  it("markColorEdited stamps colorEdited: true and SET_COLOR_EDITED for an unknown id is a no-op", () => {
    const result = seedStore([makeItem("a"), makeItem("b")]);
    const before = structuredClone(result.current.state.items);

    act(() => {
      result.current.markColorEdited("a");
    });
    expect(findItem(result, "a").colorEdited).toBe(true);
    expect(findItem(result, "b")).toEqual(
      before.find((item) => item.id === "b"),
    );

    act(() => {
      result.current.markColorEdited("unknown-id");
    });
    expect(result.current.state.items).toEqual(
      before.map((item) =>
        item.id === "a"
          ? { ...item, colorEdited: true, updatedAt: expect.any(Number) }
          : item,
      ),
    );
  });

  it("never downgrades colorEdited: true through any action", () => {
    const result = seedStore([
      makeItem("kept", { colorEdited: true }),
      makeItem("other"),
    ]);

    act(() => {
      result.current.updateItem("kept", { title: "Still kept", notes: "note" });
    });
    act(() => {
      result.current.setItemStatus("kept", "Owned");
    });
    act(() => {
      result.current.updateItem("kept", { colorEdited: false });
    });
    act(() => {
      result.current.recolorItems([
        { id: "kept", colorName: "Forest", colorHex: "#2F4A3A" },
      ]);
    });
    act(() => {
      result.current.deleteItem("other");
    });
    act(() => {
      result.current.markColorEdited("kept");
    });

    const kept = findItem(result, "kept");
    expect(kept.status).toBe("Owned");
    expect(kept.title).toBe("Still kept");
    expect(kept.colorHex).toBe("#2F4A3A");
    expect(kept.colorEdited).toBe(true);
  });
});
