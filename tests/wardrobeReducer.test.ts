import { describe, expect, it } from "vitest";
import { DEFAULT_STARTER_ROUTINE } from "../src/data/routineOptions";
import { buildSeededCloset } from "../src/lib/seeding";
import { resolveGarmentGuide } from "../src/lib/shoppingGuide";
import { createDefaultState, validateAppState } from "../src/lib/storage";
import {
  type ItemColorUpdate,
  type StoreAction,
  type StoreInternalState,
  storeReducer,
  type WardrobeItemPatch,
} from "../src/lib/wardrobeReducer";
import {
  type AppState,
  DEFAULT_WARDROBE_TRACK,
  type RecommenderAnswers,
  SCHEMA_VERSION,
  type WardrobeItem,
} from "../src/types/wardrobe";

function makeState(
  overrides?: Partial<StoreInternalState>,
): StoreInternalState {
  return {
    state: createDefaultState(),
    storageError: null,
    preservedLoadError: null,
    persistenceBlocked: false,
    shouldPersist: false,
    knownResetGeneration: null,
    hasPersistedOrLoaded: false,
    ...overrides,
  };
}

function makeStateWithItems(
  items: WardrobeItem[],
  overrides: Partial<StoreInternalState> = {},
): StoreInternalState {
  return makeState({
    state: { ...createDefaultState(), seeded: true, items },
    ...overrides,
  });
}

function makeItem(overrides: Partial<WardrobeItem> = {}): WardrobeItem {
  return {
    id: "item-1",
    title: "Dark Indigo Jeans",
    category: "Bottoms",
    garmentType: "jeans",
    colorName: "Dark Indigo",
    colorHex: "#A1B2C3",
    season: "Year-Round",
    status: "Owned",
    notes: "Slim-straight 32x30",
    ...overrides,
  };
}

function makeSockItem(overrides: Partial<WardrobeItem> = {}): WardrobeItem {
  return {
    id: "sock-1",
    title: "Navy Trouser Socks",
    category: "Accessories",
    garmentType: "casual-dress-socks",
    colorName: "Navy",
    colorHex: "#1F3A5F",
    season: "Year-Round",
    status: "Need",
    notes: "Ribbed mid-calf",
    ownedCount: 0,
    targetCount: 3,
    ...overrides,
  };
}

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === "object" && !Object.isFrozen(value)) {
    for (const key of Object.keys(value as Record<string, unknown>)) {
      deepFreeze((value as Record<string, unknown>)[key]);
    }
    Object.freeze(value);
  }
  return value;
}

describe("wardrobeReducer — applyMutation flag matrix (UPDATE_PROFILE)", () => {
  it("unblocked: stamps shouldPersist, replaces state, preserves other flags", () => {
    const current = makeState({
      knownResetGeneration: "gen-1",
      hasPersistedOrLoaded: true,
    });
    const next = storeReducer(current, {
      type: "UPDATE_PROFILE",
      updates: { sizingNotes: "32x30" },
    });
    expect(next.shouldPersist).toBe(true);
    expect(next.state).not.toBe(current.state);
    expect(next.state.profile.sizingNotes).toBe("32x30");
    expect(next.storageError).toBeNull();
    expect(next.preservedLoadError).toBeNull();
    expect(next.persistenceBlocked).toBe(false);
    expect(next.knownResetGeneration).toBe("gen-1");
    expect(next.hasPersistedOrLoaded).toBe(true);
  });

  it("persistenceBlocked: shouldPersist stays false and the preserved load error surfaces", () => {
    const current = makeState({
      persistenceBlocked: true,
      preservedLoadError: "corrupt",
      storageError: null,
    });
    const next = storeReducer(current, {
      type: "UPDATE_PROFILE",
      updates: { sizingNotes: "32x30" },
    });
    expect(next.shouldPersist).toBe(false);
    expect(next.storageError).toBe("corrupt");
    expect(next.state.profile.sizingNotes).toBe("32x30");
  });

  it("persistenceBlocked with an existing storageError keeps that error", () => {
    const current = makeState({
      persistenceBlocked: true,
      preservedLoadError: "corrupt",
      storageError: "disk-full",
    });
    const next = storeReducer(current, {
      type: "UPDATE_PROFILE",
      updates: { sizingNotes: "32x30" },
    });
    expect(next.storageError).toBe("disk-full");
    expect(next.shouldPersist).toBe(false);
  });
});

describe("wardrobeReducer — no-op actions return the same reference", () => {
  it("SET_COLOR_EDITED with an unknown id returns current", () => {
    const current = makeStateWithItems([makeItem()]);
    expect(
      storeReducer(current, { type: "SET_COLOR_EDITED", id: "missing" }),
    ).toBe(current);
  });

  it("RECOLOR_ITEMS with an empty updates list returns current", () => {
    const current = makeStateWithItems([makeItem()]);
    expect(storeReducer(current, { type: "RECOLOR_ITEMS", updates: [] })).toBe(
      current,
    );
  });

  it("RECOLOR_ITEMS with only unknown ids returns current", () => {
    const current = makeStateWithItems([makeItem()]);
    expect(
      storeReducer(current, {
        type: "RECOLOR_ITEMS",
        updates: [{ id: "missing", colorName: "Navy", colorHex: "#1F3A5F" }],
      }),
    ).toBe(current);
  });

  it("ADJUST_SOCK_OWNED with an unknown id returns current", () => {
    const current = makeStateWithItems([makeSockItem()]);
    expect(
      storeReducer(current, {
        type: "ADJUST_SOCK_OWNED",
        id: "missing",
        delta: 1,
      }),
    ).toBe(current);
  });

  it("ADJUST_SOCK_OWNED on a non-sock id returns current", () => {
    const current = makeStateWithItems([makeItem()]);
    expect(
      storeReducer(current, {
        type: "ADJUST_SOCK_OWNED",
        id: "item-1",
        delta: 1,
      }),
    ).toBe(current);
  });

  it("ADJUST_SOCK_OWNED with a non-finite delta on a real sock returns current", () => {
    const current = makeStateWithItems([makeSockItem()]);
    for (const delta of [
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
    ]) {
      expect(
        storeReducer(current, {
          type: "ADJUST_SOCK_OWNED",
          id: "sock-1",
          delta,
        }),
      ).toBe(current);
    }
  });

  it("SET_SOCK_TARGET with an unknown id returns current", () => {
    const current = makeStateWithItems([makeSockItem()]);
    expect(
      storeReducer(current, {
        type: "SET_SOCK_TARGET",
        id: "missing",
        targetCount: 5,
      }),
    ).toBe(current);
  });

  it("SET_SOCK_TARGET on a non-sock id returns current", () => {
    const current = makeStateWithItems([makeItem()]);
    expect(
      storeReducer(current, {
        type: "SET_SOCK_TARGET",
        id: "item-1",
        targetCount: 5,
      }),
    ).toBe(current);
  });

  it("SET_SOCK_TARGET with a non-finite target on a real sock returns current", () => {
    const current = makeStateWithItems([makeSockItem()]);
    for (const targetCount of [
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
    ]) {
      expect(
        storeReducer(current, {
          type: "SET_SOCK_TARGET",
          id: "sock-1",
          targetCount,
        }),
      ).toBe(current);
    }
  });
});

describe("wardrobeReducer — SEED_CAPSULE", () => {
  it("without args seeds the default palette, routine, and track from a fresh state", () => {
    const current = makeState();
    const next = storeReducer(current, { type: "SEED_CAPSULE" });
    expect(next.state.seeded).toBe(true);
    expect(next.state.items.length).toBeGreaterThan(0);
    expect(next.state.profile.activePaletteId).toBe("mid-cool");
    expect(next.state.profile.starterRoutine).toEqual(DEFAULT_STARTER_ROUTINE);
    expect(next.state.profile.wardrobeTrack).toBeUndefined();
    expect("wardrobeTrack" in next.state.profile).toBe(false);
    expect(next.state.items).toEqual(
      buildSeededCloset(
        "mid-cool",
        DEFAULT_STARTER_ROUTINE,
        undefined,
        { vibrancy: undefined, harmony: undefined },
        DEFAULT_WARDROBE_TRACK,
      ),
    );
    expect(validateAppState(next.state).ok).toBe(true);
    expect(next.shouldPersist).toBe(true);
  });

  it("with explicit args stamps each field into the profile", () => {
    const guideAnswers: RecommenderAnswers = {
      skinDepth: "fair",
      hairColor: "blonde-light",
      eyeColor: "bright-light",
      undertone: "cool",
      blackWhiteTest: "sharp",
      colorAppetite: "rich",
    };
    const current = makeState();
    const next = storeReducer(current, {
      type: "SEED_CAPSULE",
      paletteId: "mid-warm",
      colorAppetite: "rich",
      paletteGuideAnswers: guideAnswers,
      paletteVibrancy: "vivid",
      paletteHarmony: "contrast",
      wardrobeTrack: "womenswear",
    });
    expect(next.state.profile.activePaletteId).toBe("mid-warm");
    expect(next.state.profile.colorAppetite).toBe("rich");
    expect(next.state.profile.paletteGuideAnswers).toEqual(guideAnswers);
    expect(next.state.profile.paletteVibrancy).toBe("vivid");
    expect(next.state.profile.paletteHarmony).toBe("contrast");
    expect(next.state.profile.wardrobeTrack).toBe("womenswear");
    expect(validateAppState(next.state).ok).toBe(true);
  });

  it("omitted fields are preserved from the existing profile", () => {
    const base = createDefaultState("mid-cool");
    base.profile = {
      ...base.profile,
      sizingNotes: "32x30",
      starterRoutine: {
        coverage: { ...DEFAULT_STARTER_ROUTINE.coverage, formal: "1-2-days" },
        climate: "mostly-warm",
      },
      wardrobeTrack: "menswear",
      paletteVibrancy: "muted",
    };
    const current = makeState({ state: base });
    const next = storeReducer(current, {
      type: "SEED_CAPSULE",
      paletteId: "mid-warm",
    });
    expect(next.state.profile.activePaletteId).toBe("mid-warm");
    expect(next.state.profile.sizingNotes).toBe("32x30");
    expect(next.state.profile.starterRoutine).toEqual({
      coverage: { ...DEFAULT_STARTER_ROUTINE.coverage, formal: "1-2-days" },
      climate: "mostly-warm",
    });
    expect(next.state.profile.wardrobeTrack).toBe("menswear");
    expect(next.state.profile.paletteVibrancy).toBe("muted");
    expect(next.state.profile.colorAppetite).toBeUndefined();
    expect(next.state.profile.paletteGuideAnswers).toBeUndefined();
  });
});

describe("wardrobeReducer — START_EMPTY", () => {
  it("empties items, seeds, and stamps provided fields", () => {
    const current = makeState();
    const next = storeReducer(current, {
      type: "START_EMPTY",
      paletteId: "deep-cool",
      routine: {
        coverage: { ...DEFAULT_STARTER_ROUTINE.coverage, formal: "rarely" },
        climate: "mostly-cold",
      },
      wardrobeTrack: "womenswear",
    });
    expect(next.state.items).toEqual([]);
    expect(next.state.seeded).toBe(true);
    expect(next.state.profile.activePaletteId).toBe("deep-cool");
    expect(next.state.profile.starterRoutine).toEqual({
      coverage: { ...DEFAULT_STARTER_ROUTINE.coverage, formal: "rarely" },
      climate: "mostly-cold",
    });
    expect(next.state.profile.wardrobeTrack).toBe("womenswear");
    expect(next.shouldPersist).toBe(true);
  });

  it("omitted fields are preserved and starterRoutine is untouched when not provided", () => {
    const base = createDefaultState("mid-cool");
    base.profile = {
      ...base.profile,
      sizingNotes: "32x30",
      starterRoutine: DEFAULT_STARTER_ROUTINE,
      paletteVibrancy: "rich",
    };
    const current = makeState({ state: base });
    const next = storeReducer(current, { type: "START_EMPTY" });
    expect(next.state.items).toEqual([]);
    expect(next.state.seeded).toBe(true);
    expect(next.state.profile.activePaletteId).toBe("mid-cool");
    expect(next.state.profile.starterRoutine).toEqual(DEFAULT_STARTER_ROUTINE);
    expect(next.state.profile.paletteVibrancy).toBe("rich");
    expect(next.state.profile.wardrobeTrack).toBeUndefined();
    expect(next.state.profile.colorAppetite).toBeUndefined();
  });

  it("starterRoutine stays absent on a fresh state started empty without one", () => {
    const current = makeState();
    const next = storeReducer(current, { type: "START_EMPTY" });
    expect(next.state.profile.starterRoutine).toBeUndefined();
  });
});

describe("wardrobeReducer — SYNC_ROUTINE", () => {
  it("stamps the routine, re-seeds, replaces items, and persists", () => {
    const current = makeStateWithItems([makeItem()]);
    const routine = {
      coverage: { ...DEFAULT_STARTER_ROUTINE.coverage, formal: "rarely" },
      climate: "mostly-warm",
    } as const;
    const next = storeReducer(current, { type: "SYNC_ROUTINE", routine });
    expect(next.state.profile.starterRoutine).toEqual(routine);
    expect(next.state.seeded).toBe(true);
    expect(next.state.items).not.toBe(current.state.items);
    expect(next.shouldPersist).toBe(true);
  });
});

describe("wardrobeReducer — ADD_ITEM", () => {
  it("appends the item preserving its id and persists", () => {
    const current = makeStateWithItems([makeItem()]);
    const added = makeItem({ id: "new-1" });
    const next = storeReducer(current, { type: "ADD_ITEM", item: added });
    expect(next.state.items).toHaveLength(2);
    expect(next.state.items[1]?.id).toBe("new-1");
    expect(next.state.items[1]).toEqual(added);
    expect(next.state.seeded).toBe(true);
    expect(next.shouldPersist).toBe(true);
  });

  it("normalizes a sock item with hostile counts to bounded integers", () => {
    const hostile = makeSockItem({
      id: "sock-hostile",
      ownedCount: -5,
      targetCount: 999.7,
      status: "Upgrade",
    });
    const next = storeReducer(makeState(), { type: "ADD_ITEM", item: hostile });
    const stored = next.state.items[0];
    expect(stored?.ownedCount).toBe(0);
    expect(stored?.targetCount).toBe(99);
    expect(stored?.status).toBe("Need");
  });

  it("strips quantity keys from a non-sock item by key absence", () => {
    const polluted: WardrobeItem = {
      ...makeItem({ id: "polluted-1" }),
      ownedCount: 2,
      targetCount: 5,
      targetEdited: true,
      notesEdited: true,
    };
    const next = storeReducer(makeState(), {
      type: "ADD_ITEM",
      item: polluted,
    });
    const stored = next.state.items[0];
    expect(stored).toBeDefined();
    if (stored === undefined) {
      return;
    }
    expect("ownedCount" in stored).toBe(false);
    expect("targetCount" in stored).toBe(false);
    expect("targetEdited" in stored).toBe(false);
    expect("notesEdited" in stored).toBe(false);
  });
});

describe("wardrobeReducer — UPDATE_ITEM provenance", () => {
  it("a case-only colorHex diff does not stamp colorEdited", () => {
    const current = makeStateWithItems([
      makeItem({ colorName: "Sky Blue", colorHex: "#A1B2C3" }),
    ]);
    const next = storeReducer(current, {
      type: "UPDATE_ITEM",
      id: "item-1",
      updates: { colorHex: "#a1b2c3" },
    });
    expect(next.state.items[0]?.colorEdited).toBeUndefined();
    expect("colorEdited" in (next.state.items[0] ?? {})).toBe(false);
  });

  it("a genuine colorHex change stamps colorEdited", () => {
    const current = makeStateWithItems([makeItem()]);
    const next = storeReducer(current, {
      type: "UPDATE_ITEM",
      id: "item-1",
      updates: { colorHex: "#1F3A5F" },
    });
    expect(next.state.items[0]?.colorHex).toBe("#1F3A5F");
    expect(next.state.items[0]?.colorEdited).toBe(true);
  });

  it("a colorName change stamps colorEdited even with an unchanged hex", () => {
    const current = makeStateWithItems([makeItem()]);
    const next = storeReducer(current, {
      type: "UPDATE_ITEM",
      id: "item-1",
      updates: { colorName: "Powder Blue" },
    });
    expect(next.state.items[0]?.colorName).toBe("Powder Blue");
    expect(next.state.items[0]?.colorHex).toBe("#A1B2C3");
    expect(next.state.items[0]?.colorEdited).toBe(true);
  });

  it("an explicit colorEdited: true stamps even without a color change", () => {
    const current = makeStateWithItems([makeItem()]);
    const patch: WardrobeItemPatch = { colorEdited: true };
    const next = storeReducer(current, {
      type: "UPDATE_ITEM",
      id: "item-1",
      updates: patch,
    });
    expect(next.state.items[0]?.colorEdited).toBe(true);
  });

  it("an explicit colorEdited: false does not suppress a genuine hex change", () => {
    const current = makeStateWithItems([makeItem()]);
    const next = storeReducer(current, {
      type: "UPDATE_ITEM",
      id: "item-1",
      updates: { colorHex: "#1F3A5F", colorEdited: false },
    });
    expect(next.state.items[0]?.colorEdited).toBe(true);
  });

  it("an explicit colorEdited: false with no color change does not stamp", () => {
    const current = makeStateWithItems([makeItem()]);
    const next = storeReducer(current, {
      type: "UPDATE_ITEM",
      id: "item-1",
      updates: { colorEdited: false },
    });
    expect("colorEdited" in (next.state.items[0] ?? {})).toBe(false);
  });

  it("a notes change with notesEdited undefined stamps notesEdited: true", () => {
    // notesEdited is a sock-only quantity key (SOCK_QUANTITY_KEYS): the
    // normalizer strips it from non-sock items after the stamp, so the
    // stamp is observable only on a sock group.
    const current = makeStateWithItems([makeSockItem()]);
    const next = storeReducer(current, {
      type: "UPDATE_ITEM",
      id: "sock-1",
      updates: { notes: "Cuffed, hemmed for 30in" },
    });
    expect(next.state.items[0]?.notes).toBe("Cuffed, hemmed for 30in");
    expect(next.state.items[0]?.notesEdited).toBe(true);
  });

  it("identical notes never stamp notesEdited", () => {
    const current = makeStateWithItems([makeItem()]);
    const next = storeReducer(current, {
      type: "UPDATE_ITEM",
      id: "item-1",
      updates: { notes: "Slim-straight 32x30" },
    });
    expect("notesEdited" in (next.state.items[0] ?? {})).toBe(false);
  });

  it("an explicit notesEdited: true stamps even with identical notes", () => {
    const current = makeStateWithItems([makeSockItem()]);
    const next = storeReducer(current, {
      type: "UPDATE_ITEM",
      id: "sock-1",
      updates: { notes: "Ribbed mid-calf", notesEdited: true },
    });
    expect(next.state.items[0]?.notesEdited).toBe(true);
  });

  it("clearing a legacy seeded sock note to empty string does not stamp notesEdited, whereas typing a real user note does", () => {
    const legacyNote = resolveGarmentGuide("casual-dress-socks", "Navy");
    if (legacyNote === null) {
      throw new Error("Expected legacy sock note");
    }
    const current = makeStateWithItems([makeSockItem({ notes: legacyNote })]);

    const cleared = storeReducer(current, {
      type: "UPDATE_ITEM",
      id: "sock-1",
      updates: { notes: "" },
    });
    expect(cleared.state.items[0]?.notes).toBe("");
    expect("notesEdited" in (cleared.state.items[0] ?? {})).toBe(false);

    const typed = storeReducer(current, {
      type: "UPDATE_ITEM",
      id: "sock-1",
      updates: { notes: "Prefer Darn Tough" },
    });
    expect(typed.state.items[0]?.notes).toBe("Prefer Darn Tough");
    expect(typed.state.items[0]?.notesEdited).toBe(true);
  });

  it("an unknown id yields content-equal items in a new array and persists", () => {
    const current = makeStateWithItems([makeItem()]);
    const next = storeReducer(current, {
      type: "UPDATE_ITEM",
      id: "missing",
      updates: { notes: "unreachable" },
    });
    expect(next).not.toBe(current);
    expect(next.shouldPersist).toBe(true);
    expect(next.state.items).not.toBe(current.state.items);
    expect(next.state.items).toEqual(current.state.items);
  });

  it("re-normalizes hostile sock counts through the update path", () => {
    const current = makeStateWithItems([makeSockItem()]);
    const next = storeReducer(current, {
      type: "UPDATE_ITEM",
      id: "sock-1",
      updates: { ownedCount: -4, targetCount: 2.5 },
    });
    expect(next.state.items[0]?.ownedCount).toBe(0);
    expect(next.state.items[0]?.targetCount).toBe(2);
    expect(next.state.items[0]?.status).toBe("Need");
  });

  it("a sock item never persists Upgrade through the update path", () => {
    const current = makeStateWithItems([makeSockItem()]);
    const next = storeReducer(current, {
      type: "UPDATE_ITEM",
      id: "sock-1",
      updates: { status: "Upgrade" },
    });
    expect(next.state.items[0]?.status).toBe("Need");
  });
});

describe("wardrobeReducer — SET_ITEM_STATUS", () => {
  it("sets a non-sock status verbatim", () => {
    const current = makeStateWithItems([makeItem({ status: "Owned" })]);
    const next = storeReducer(current, {
      type: "SET_ITEM_STATUS",
      id: "item-1",
      status: "Upgrade",
    });
    expect(next.state.items[0]?.status).toBe("Upgrade");
    expect(next.shouldPersist).toBe(true);
  });

  it("derives a sock status from counts, never Upgrade", () => {
    const current = makeStateWithItems([
      makeSockItem({ ownedCount: 1, targetCount: 3 }),
    ]);
    const next = storeReducer(current, {
      type: "SET_ITEM_STATUS",
      id: "sock-1",
      status: "Upgrade",
    });
    expect(next.state.items[0]?.status).toBe("Need");
  });
});

describe("wardrobeReducer — sock quantity happy paths", () => {
  it("ADJUST_SOCK_OWNED +1 over a target of 3 reaches Owned", () => {
    const current = makeStateWithItems([
      makeSockItem({ ownedCount: 2, targetCount: 3 }),
    ]);
    const next = storeReducer(current, {
      type: "ADJUST_SOCK_OWNED",
      id: "sock-1",
      delta: 1,
    });
    expect(next.state.items[0]?.ownedCount).toBe(3);
    expect(next.state.items[0]?.status).toBe("Owned");
    expect(next.shouldPersist).toBe(true);
  });

  it("ADJUST_SOCK_OWNED -1 below a target of 3 drops back to Need", () => {
    const current = makeStateWithItems([
      makeSockItem({ ownedCount: 3, targetCount: 3 }),
    ]);
    const next = storeReducer(current, {
      type: "ADJUST_SOCK_OWNED",
      id: "sock-1",
      delta: -1,
    });
    expect(next.state.items[0]?.ownedCount).toBe(2);
    expect(next.state.items[0]?.status).toBe("Need");
  });

  it("SET_SOCK_TARGET stamps targetEdited and re-derives status", () => {
    const current = makeStateWithItems([
      makeSockItem({ ownedCount: 2, targetCount: 3 }),
    ]);
    const next = storeReducer(current, {
      type: "SET_SOCK_TARGET",
      id: "sock-1",
      targetCount: 5,
    });
    expect(next.state.items[0]?.targetCount).toBe(5);
    expect(next.state.items[0]?.targetEdited).toBe(true);
    expect(next.state.items[0]?.status).toBe("Need");
    expect(next.shouldPersist).toBe(true);
  });

  it("lowering the target preserves surplus owned pairs", () => {
    const current = makeStateWithItems([
      makeSockItem({ ownedCount: 4, targetCount: 4 }),
    ]);
    const lowered = storeReducer(current, {
      type: "SET_SOCK_TARGET",
      id: "sock-1",
      targetCount: 2,
    });
    expect(lowered.state.items[0]?.targetCount).toBe(2);
    expect(lowered.state.items[0]?.ownedCount).toBe(4);
    expect(lowered.state.items[0]?.status).toBe("Owned");
  });

  it("the adjustment ceiling keeps surplus pairs when owned is above the target", () => {
    const current = makeStateWithItems([
      makeSockItem({ ownedCount: 4, targetCount: 2 }),
    ]);
    const next = storeReducer(current, {
      type: "ADJUST_SOCK_OWNED",
      id: "sock-1",
      delta: 1,
    });
    expect(next.state.items[0]?.ownedCount).toBe(4);
    expect(next.state.items[0]?.status).toBe("Owned");
  });
});

describe("wardrobeReducer — RECOLOR_ITEMS", () => {
  it("applies colorName/colorHex to matching items, title only when provided", () => {
    const current = makeStateWithItems([
      makeItem({ id: "a", notes: "Custom user notes" }),
      makeItem({ id: "b" }),
    ]);
    const update: ItemColorUpdate = {
      id: "a",
      colorName: "Navy",
      colorHex: "#1F3A5F",
      title: "Navy Jeans",
    };
    const next = storeReducer(current, {
      type: "RECOLOR_ITEMS",
      updates: [update],
    });
    expect(next.state.items[0]?.colorName).toBe("Navy");
    expect(next.state.items[0]?.colorHex).toBe("#1F3A5F");
    expect(next.state.items[0]?.title).toBe("Navy Jeans");
    expect(next.shouldPersist).toBe(true);
  });

  it("leaves title untouched when the update omits it", () => {
    const current = makeStateWithItems([makeItem({ id: "a" })]);
    const next = storeReducer(current, {
      type: "RECOLOR_ITEMS",
      updates: [{ id: "a", colorName: "Navy", colorHex: "#1F3A5F" }],
    });
    expect(next.state.items[0]?.title).toBe("Dark Indigo Jeans");
  });

  it("leaves non-matching items unchanged and preserves user-authored notes", () => {
    const current = makeStateWithItems([
      makeItem({ id: "a", notes: "Custom user notes" }),
      makeItem({ id: "b", notes: "Other user notes" }),
    ]);
    const next = storeReducer(current, {
      type: "RECOLOR_ITEMS",
      updates: [{ id: "a", colorName: "Navy", colorHex: "#1F3A5F" }],
    });
    expect(next.state.items[0]?.notes).toBe("Custom user notes");
    expect(next.state.items[1]).toEqual(
      makeItem({ id: "b", notes: "Other user notes" }),
    );
    expect(validateAppState(next.state).ok).toBe(true);
  });

  it("preserves a sock item's notes on RECOLOR_ITEMS when notesEdited is true even if the text matches legacy guidance", () => {
    const legacySockText =
      "Fine-gauge over-the-calf or mid-calf; stick to solid Charcoal (or tonal micro-texture) matching trousers or shoes.";
    const current = makeStateWithItems([
      makeItem({
        id: "sock-1",
        title: "Charcoal Dress Socks",
        category: "Accessories",
        garmentType: "dress-socks",
        colorName: "Charcoal",
        colorHex: "#363B40",
        notes: legacySockText,
        notesEdited: true,
        ownedCount: 1,
        targetCount: 4,
      }),
    ]);
    const next = storeReducer(current, {
      type: "RECOLOR_ITEMS",
      updates: [{ id: "sock-1", colorName: "Navy", colorHex: "#1E2A3A" }],
    });
    expect(next.state.items[0]?.notes).toBe(legacySockText);
  });
});

describe("wardrobeReducer — UPDATE_PROFILE", () => {
  it("shallow-merges updates into profile and leaves items untouched", () => {
    const current = makeStateWithItems([makeItem()]);
    const next = storeReducer(current, {
      type: "UPDATE_PROFILE",
      updates: { activePaletteId: "deep-warm", customRules: "no pleats" },
    });
    expect(next.state.profile.activePaletteId).toBe("deep-warm");
    expect(next.state.profile.customRules).toBe("no pleats");
    expect(next.state.profile.sizingNotes).toBe("");
    expect(next.state.items).toBe(current.state.items);
    expect(next.shouldPersist).toBe(true);
  });
});

describe("wardrobeReducer — storage and error flag transitions", () => {
  it("IMPORT_STATE clears all error flags and adopts the generation", () => {
    const imported: AppState = {
      ...createDefaultState("crisp-warm"),
      seeded: true,
    };
    const current = makeState({
      persistenceBlocked: true,
      storageError: "bad",
      preservedLoadError: "bad",
      knownResetGeneration: "old",
      hasPersistedOrLoaded: true,
    });
    const next = storeReducer(current, {
      type: "IMPORT_STATE",
      state: imported,
      generation: "gen-9",
    });
    expect(next.state).toBe(imported);
    expect(next.storageError).toBeNull();
    expect(next.preservedLoadError).toBeNull();
    expect(next.persistenceBlocked).toBe(false);
    expect(next.shouldPersist).toBe(true);
    expect(next.knownResetGeneration).toBe("gen-9");
    expect(next.hasPersistedOrLoaded).toBe(false);
  });

  it("IMPORT_STATE passes a null generation through", () => {
    const current = makeState({ knownResetGeneration: "old" });
    const next = storeReducer(current, {
      type: "IMPORT_STATE",
      state: createDefaultState(),
      generation: null,
    });
    expect(next.knownResetGeneration).toBeNull();
  });

  it("RESET_ALL_DATA returns a fresh default-state shape and clears flags", () => {
    const current = makeStateWithItems([makeItem()], {
      persistenceBlocked: true,
      storageError: "x",
      preservedLoadError: "x",
      shouldPersist: true,
      knownResetGeneration: "old",
      hasPersistedOrLoaded: true,
    });
    const next = storeReducer(current, {
      type: "RESET_ALL_DATA",
      generation: "gen-3",
    });
    expect(next.state).toEqual(createDefaultState());
    expect(next.state.seeded).toBe(false);
    expect(next.state.items).toEqual([]);
    expect(next.state.schemaVersion).toBe(SCHEMA_VERSION);
    expect(next.storageError).toBeNull();
    expect(next.preservedLoadError).toBeNull();
    expect(next.persistenceBlocked).toBe(false);
    expect(next.shouldPersist).toBe(false);
    expect(next.knownResetGeneration).toBe("gen-3");
    expect(next.hasPersistedOrLoaded).toBe(false);
  });

  it("MARK_PERSISTED clears the error, drops the persist flag, and marks hasPersistedOrLoaded", () => {
    const current = makeState({
      storageError: "x",
      shouldPersist: true,
      knownResetGeneration: "gen-1",
    });
    const next = storeReducer(current, { type: "MARK_PERSISTED" });
    expect(next.storageError).toBeNull();
    expect(next.shouldPersist).toBe(false);
    expect(next.hasPersistedOrLoaded).toBe(true);
    expect(next.knownResetGeneration).toBe("gen-1");
  });

  it("SET_STORAGE_ERROR records the error and suppresses persistence", () => {
    const current = makeState({ shouldPersist: true });
    const next = storeReducer(current, {
      type: "SET_STORAGE_ERROR",
      error: "quota exceeded",
    });
    expect(next.storageError).toBe("quota exceeded");
    expect(next.shouldPersist).toBe(false);
    expect(next.state).toBe(current.state);
    expect(next.persistenceBlocked).toBe(current.persistenceBlocked);
  });

  it("CLEAR_STORAGE_ERROR clears only the storage error", () => {
    const current = makeState({ storageError: "x", shouldPersist: true });
    const next = storeReducer(current, { type: "CLEAR_STORAGE_ERROR" });
    expect(next.storageError).toBeNull();
    expect(next.shouldPersist).toBe(true);
    expect(next.preservedLoadError).toBe(current.preservedLoadError);
    expect(next.persistenceBlocked).toBe(current.persistenceBlocked);
  });

  it("RESOLVE_LOAD_ERROR persists when the state is seeded", () => {
    const current = makeState({
      state: { ...createDefaultState(), seeded: true },
      storageError: "x",
      preservedLoadError: "x",
      persistenceBlocked: true,
    });
    const next = storeReducer(current, { type: "RESOLVE_LOAD_ERROR" });
    expect(next.storageError).toBeNull();
    expect(next.preservedLoadError).toBeNull();
    expect(next.persistenceBlocked).toBe(false);
    expect(next.shouldPersist).toBe(true);
  });

  it("RESOLVE_LOAD_ERROR persists when items exist even unseeded", () => {
    const current = makeState({
      state: { ...createDefaultState(), items: [makeItem()] },
      storageError: "x",
    });
    const next = storeReducer(current, { type: "RESOLVE_LOAD_ERROR" });
    expect(next.shouldPersist).toBe(true);
  });

  it("RESOLVE_LOAD_ERROR does not persist an unseeded empty state", () => {
    const current = makeState({ storageError: "x" });
    const next = storeReducer(current, { type: "RESOLVE_LOAD_ERROR" });
    expect(next.shouldPersist).toBe(false);
  });
});

describe("wardrobeReducer — frozen-input immutability sweep", () => {
  it("dispatching one action per family neither throws nor mutates the frozen input", () => {
    const frozen = deepFreeze(
      makeStateWithItems([makeItem({ id: "a" }), makeSockItem({ id: "s" })]),
    );
    const actions: StoreAction[] = [
      { type: "SEED_CAPSULE" },
      { type: "START_EMPTY" },
      { type: "SYNC_ROUTINE", routine: DEFAULT_STARTER_ROUTINE },
      { type: "ADD_ITEM", item: makeItem({ id: "added" }) },
      { type: "UPDATE_ITEM", id: "a", updates: { notes: "changed" } },
      { type: "SET_COLOR_EDITED", id: "a" },
      {
        type: "RECOLOR_ITEMS",
        updates: [{ id: "a", colorName: "Navy", colorHex: "#1F3A5F" }],
      },
      { type: "DELETE_ITEM", id: "a" },
      { type: "SET_ITEM_STATUS", id: "a", status: "Upgrade" },
      { type: "ADJUST_SOCK_OWNED", id: "s", delta: 1 },
      { type: "SET_SOCK_TARGET", id: "s", targetCount: 5 },
      { type: "UPDATE_PROFILE", updates: { sizingNotes: "n" } },
      { type: "IMPORT_STATE", state: createDefaultState(), generation: null },
      { type: "CLEAR_STORAGE_ERROR" },
      { type: "RESOLVE_LOAD_ERROR" },
      { type: "RESET_ALL_DATA", generation: null },
      { type: "SET_STORAGE_ERROR", error: "x" },
      { type: "MARK_PERSISTED" },
    ];
    const snapshot = structuredClone(frozen);
    for (const action of actions) {
      expect(() => storeReducer(frozen, action)).not.toThrow();
    }
    expect(frozen).toEqual(snapshot);
  });
});
