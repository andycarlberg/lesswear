import { describe, expect, it } from "vitest";
import { DEFAULT_STARTER_ROUTINE } from "../src/data/routineOptions";
import { buildItemPayload } from "../src/lib/itemPayload";
import { mergeAppState } from "../src/lib/mergeState";
import { buildSeededCloset, planRoutineSync } from "../src/lib/seeding";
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
  type MaterialFinish,
  PROFILE_SYNC_FIELDS,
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
    expect(
      next.state.items.map(({ updatedAt: _updatedAt, ...rest }) => rest),
    ).toEqual(
      buildSeededCloset(
        "mid-cool",
        DEFAULT_STARTER_ROUTINE,
        undefined,
        { vibrancy: undefined, harmony: undefined },
        DEFAULT_WARDROBE_TRACK,
      ),
    );
    for (const item of next.state.items) {
      expect(Number.isInteger(item.updatedAt)).toBe(true);
    }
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
    expect(next.state.items[1]).toEqual({
      ...added,
      updatedAt: expect.any(Number),
    });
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

  it("a non-sock→sock conversion through UPDATE_ITEM clears recorded colorFallbackFrom and the state stays valid (#228 repair-2 refutation)", () => {
    // Reviewer question: a Stone chinos item carrying recorded "Taupe"
    // stand-in provenance, converted to a sock item — does the edit payload
    // explicitly clear provenance before the merge? The sheet clears it at
    // switch time and buildItemPayload's sock branch emits explicit
    // undefined regardless of the draft; this pins the full UPDATE_ITEM
    // seam (payload → merge → validator) end to end.
    const chinos = makeItem({
      title: "Stone Chinos",
      category: "Bottoms",
      garmentType: "chinos",
      colorName: "Stone",
      colorHex: "#8A8177",
      colorFallbackFrom: "Taupe",
    });
    const conversion = buildItemPayload({
      draft: {
        title: "Stone Chinos",
        category: "Accessories",
        garmentType: "casual-dress-socks",
        colorName: "Stone",
        colorHex: "#8A8177",
        season: "Year-Round",
        status: "Need",
        notes: "",
      },
      item: chinos,
      sockOwnedCount: 0,
      sockTargetCount: 2,
      targetTouched: false,
      colorTouched: false,
      notesTouched: false,
    });
    if (!conversion.ok) {
      throw new Error(
        `expected a valid conversion payload: ${conversion.error.message}`,
      );
    }
    const current = makeStateWithItems([chinos]);
    const next = storeReducer(current, {
      type: "UPDATE_ITEM",
      id: "item-1",
      updates: conversion.payload,
      now: 200,
    });
    const saved = next.state.items[0];
    expect(saved?.garmentType).toBe("casual-dress-socks");
    expect(saved?.colorFallbackFrom).toBeUndefined();
    expect(validateAppState(next.state).ok).toBe(true);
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

  it("clears a stale colorFallbackFrom on RECOLOR_ITEMS (bulk recolor replaces the color) (#228)", () => {
    const current = makeStateWithItems([
      makeItem({
        id: "a",
        colorEdited: true,
        colorFallbackFrom: "Cream",
      }),
      makeItem({ id: "b" }),
    ]);
    const next = storeReducer(current, {
      type: "RECOLOR_ITEMS",
      updates: [
        { id: "a", colorName: "Navy", colorHex: "#1E2A3A" },
        { id: "b", colorName: "Navy", colorHex: "#1E2A3A" },
      ],
    });
    // The recolored item drops its stand-in provenance; an item that never
    // carried the field reads as absent (the clear is unconditional, so the
    // key may sit present-with-undefined — JSON and the validator both
    // treat that as absent).
    expect(next.state.items[0]?.colorFallbackFrom).toBeUndefined();
    expect(next.state.items[0]?.colorEdited).toBe(true);
    expect(next.state.items[1]?.colorFallbackFrom).toBeUndefined();
    expect(validateAppState(next.state).ok).toBe(true);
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
    const baseState = makeStateWithItems([
      makeItem({ id: "a", updatedAt: 100 }),
      makeSockItem({ id: "s", updatedAt: 100 }),
    ]);
    baseState.state.deletedItems = { "old-deleted": 50 };
    baseState.state.profile.fieldUpdatedAt = { activePaletteId: 50 };
    const frozen = deepFreeze(baseState);
    const actions: StoreAction[] = [
      { type: "SEED_CAPSULE", now: 200 },
      { type: "START_EMPTY", now: 200 },
      { type: "SYNC_ROUTINE", routine: DEFAULT_STARTER_ROUTINE, now: 200 },
      { type: "ADD_ITEM", item: makeItem({ id: "added" }), now: 200 },
      { type: "UPDATE_ITEM", id: "a", updates: { notes: "changed" }, now: 200 },
      { type: "SET_COLOR_EDITED", id: "a", now: 200 },
      {
        type: "RECOLOR_ITEMS",
        updates: [{ id: "a", colorName: "Navy", colorHex: "#1F3A5F" }],
        now: 200,
      },
      { type: "DELETE_ITEM", id: "a", now: 200 },
      { type: "SET_ITEM_STATUS", id: "a", status: "Upgrade", now: 200 },
      { type: "ADJUST_SOCK_OWNED", id: "s", delta: 1, now: 200 },
      { type: "SET_SOCK_TARGET", id: "s", targetCount: 5, now: 200 },
      { type: "UPDATE_PROFILE", updates: { sizingNotes: "n" }, now: 200 },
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

describe("wardrobeReducer — timestamps, tombstones, and fieldUpdatedAt", () => {
  it("defaults action.now to 0 when omitted across mutating actions", () => {
    const added = storeReducer(makeState(), {
      type: "ADD_ITEM",
      item: makeItem({ id: "i-1" }),
    });
    expect(added.state.items[0]?.updatedAt).toBe(0);

    const updated = storeReducer(added, {
      type: "UPDATE_ITEM",
      id: "i-1",
      updates: { notes: "updated" },
    });
    expect(updated.state.items[0]?.updatedAt).toBe(0);

    const deleted = storeReducer(updated, {
      type: "DELETE_ITEM",
      id: "i-1",
    });
    expect(deleted.state.deletedItems).toEqual({
      "i-1": 0,
    });

    const profiled = storeReducer(deleted, {
      type: "UPDATE_PROFILE",
      updates: { sizingNotes: "M" },
    });
    expect(profiled.state.profile.fieldUpdatedAt).toEqual({
      sizingNotes: 0,
    });
  });

  it("ADD_ITEM stamps updatedAt from action.item.updatedAt ?? now and clears revived id from deletedItems", () => {
    const initial = makeStateWithItems([], {});
    initial.state.deletedItems = { "revived-1": 100, "other-deleted": 200 };

    const withNow = storeReducer(initial, {
      type: "ADD_ITEM",
      item: makeItem({ id: "revived-1" }),
      now: 500,
    });
    expect(withNow.state.items[0]?.updatedAt).toBe(500);
    expect(withNow.state.deletedItems).toEqual({ "other-deleted": 200 });
    expect(validateAppState(withNow.state).ok).toBe(true);

    const withExplicitItemTimestamp = storeReducer(withNow, {
      type: "ADD_ITEM",
      item: makeItem({ id: "other-deleted", updatedAt: 350 }),
      now: 900,
    });
    expect(withExplicitItemTimestamp.state.items[1]?.updatedAt).toBe(350);
    expect(withExplicitItemTimestamp.state.deletedItems).toBeUndefined();
    expect("deletedItems" in withExplicitItemTimestamp.state).toBe(false);
    expect(validateAppState(withExplicitItemTimestamp.state).ok).toBe(true);
  });

  it("UPDATE_ITEM stamps now only on the matched item and ignores caller-supplied updatedAt", () => {
    const current = makeStateWithItems([
      makeItem({ id: "a", updatedAt: 100 }),
      makeItem({ id: "b", updatedAt: 150 }),
      makeItem({ id: "c" }),
    ]);
    const next = storeReducer(current, {
      type: "UPDATE_ITEM",
      id: "a",
      updates: { notes: "hemmed", updatedAt: 999_999 },
      now: 500,
    });
    expect(next.state.items[0]?.updatedAt).toBe(500);
    expect(next.state.items[0]?.notes).toBe("hemmed");
    expect(next.state.items[1]?.updatedAt).toBe(150);
    expect("updatedAt" in (next.state.items[2] ?? {})).toBe(false);
    expect(validateAppState(next.state).ok).toBe(true);
  });

  it("SET_COLOR_EDITED, SET_ITEM_STATUS, ADJUST_SOCK_OWNED, and SET_SOCK_TARGET stamp now only on the modified item", () => {
    const current = makeStateWithItems([
      makeItem({ id: "a", updatedAt: 100, status: "Need" }),
      makeSockItem({
        id: "s",
        updatedAt: 120,
        ownedCount: 1,
        targetCount: 3,
      }),
      makeItem({ id: "untouched", updatedAt: 130 }),
    ]);

    const colorKept = storeReducer(current, {
      type: "SET_COLOR_EDITED",
      id: "a",
      now: 200,
    });
    expect(colorKept.state.items[0]?.updatedAt).toBe(200);
    expect(colorKept.state.items[1]?.updatedAt).toBe(120);
    expect(colorKept.state.items[2]?.updatedAt).toBe(130);

    const statusChanged = storeReducer(colorKept, {
      type: "SET_ITEM_STATUS",
      id: "a",
      status: "Owned",
      now: 300,
    });
    expect(statusChanged.state.items[0]?.updatedAt).toBe(300);
    expect(statusChanged.state.items[1]?.updatedAt).toBe(120);
    expect(statusChanged.state.items[2]?.updatedAt).toBe(130);

    const sockOwnedAdjusted = storeReducer(statusChanged, {
      type: "ADJUST_SOCK_OWNED",
      id: "s",
      delta: 1,
      now: 400,
    });
    expect(sockOwnedAdjusted.state.items[0]?.updatedAt).toBe(300);
    expect(sockOwnedAdjusted.state.items[1]?.updatedAt).toBe(400);
    expect(sockOwnedAdjusted.state.items[2]?.updatedAt).toBe(130);

    const sockTargetSet = storeReducer(sockOwnedAdjusted, {
      type: "SET_SOCK_TARGET",
      id: "s",
      targetCount: 5,
      now: 500,
    });
    expect(sockTargetSet.state.items[0]?.updatedAt).toBe(300);
    expect(sockTargetSet.state.items[1]?.updatedAt).toBe(500);
    expect(sockTargetSet.state.items[2]?.updatedAt).toBe(130);
    expect(validateAppState(sockTargetSet.state).ok).toBe(true);
  });

  it("RECOLOR_ITEMS stamps now only on matched items", () => {
    const current = makeStateWithItems([
      makeItem({ id: "a", updatedAt: 100 }),
      makeItem({ id: "b", updatedAt: 150 }),
    ]);
    const next = storeReducer(current, {
      type: "RECOLOR_ITEMS",
      updates: [{ id: "a", colorName: "Navy", colorHex: "#1E2A3A" }],
      now: 600,
    });
    expect(next.state.items[0]?.updatedAt).toBe(600);
    expect(next.state.items[1]?.updatedAt).toBe(150);
    expect(validateAppState(next.state).ok).toBe(true);
  });

  it("DELETE_ITEM tombstones existing ids and is a no-op for unknown ids", () => {
    const current = makeStateWithItems([
      makeItem({ id: "a" }),
      makeItem({ id: "b" }),
    ]);
    expect(
      storeReducer(current, { type: "DELETE_ITEM", id: "missing", now: 500 }),
    ).toBe(current);

    const firstDelete = storeReducer(current, {
      type: "DELETE_ITEM",
      id: "a",
      now: 500,
    });
    expect(firstDelete.state.items.map((item) => item.id)).toEqual(["b"]);
    expect(firstDelete.state.deletedItems).toEqual({ a: 500 });
    expect(firstDelete.shouldPersist).toBe(true);

    const secondDelete = storeReducer(firstDelete, {
      type: "DELETE_ITEM",
      id: "b",
      now: 750,
    });
    expect(secondDelete.state.items).toEqual([]);
    expect(secondDelete.state.deletedItems).toEqual({ a: 500, b: 750 });
    expect(validateAppState(secondDelete.state).ok).toBe(true);
  });

  it("SEED_CAPSULE stamps items, tombstones removed ids, clears revived ids, and stamps changed profile fields", () => {
    const seededOnce = storeReducer(makeState(), {
      type: "SEED_CAPSULE",
      paletteId: "mid-cool",
      routine: DEFAULT_STARTER_ROUTINE,
      now: 1000,
    });
    const firstJeansId = seededOnce.state.items.find(
      (item) => item.garmentType === "jeans",
    )?.id;
    expect(firstJeansId).toBeDefined();
    if (firstJeansId === undefined) {
      return;
    }

    const withCustomAndDeleted = storeReducer(
      storeReducer(seededOnce, {
        type: "ADD_ITEM",
        item: makeItem({ id: "custom-keep-removed" }),
        now: 1100,
      }),
      {
        type: "DELETE_ITEM",
        id: firstJeansId,
        now: 1200,
      },
    );
    expect(withCustomAndDeleted.state.deletedItems).toEqual({
      [firstJeansId]: 1200,
    });

    // Re-seeding the same palette & routine revives firstJeansId, removes
    // custom-keep-removed, and changes neither activePaletteId nor starterRoutine.
    const reseededSameProfile = storeReducer(withCustomAndDeleted, {
      type: "SEED_CAPSULE",
      paletteId: "mid-cool",
      routine: {
        ...DEFAULT_STARTER_ROUTINE,
        coverage: { ...DEFAULT_STARTER_ROUTINE.coverage },
      },
      now: 2000,
    });
    for (const item of reseededSameProfile.state.items) {
      expect(item.updatedAt).toBe(2000);
    }
    expect(reseededSameProfile.state.deletedItems).toEqual({
      "custom-keep-removed": 2000,
    });
    expect(reseededSameProfile.state.profile.fieldUpdatedAt).toEqual({
      starterRoutine: 1000,
    });
    expect(validateAppState(reseededSameProfile.state).ok).toBe(true);

    // Re-seeding a different palette tombstones all mid-cool items and stamps activePaletteId.
    const reseededNewPalette = storeReducer(reseededSameProfile, {
      type: "SEED_CAPSULE",
      paletteId: "mid-warm",
      now: 3000,
    });
    expect(reseededNewPalette.state.deletedItems?.["custom-keep-removed"]).toBe(
      2000,
    );
    for (const prevItem of reseededSameProfile.state.items) {
      expect(reseededNewPalette.state.deletedItems?.[prevItem.id]).toBe(3000);
    }
    expect(reseededNewPalette.state.profile.fieldUpdatedAt).toEqual({
      activePaletteId: 3000,
      starterRoutine: 1000,
    });
    expect(validateAppState(reseededNewPalette.state).ok).toBe(true);
  });

  it("START_EMPTY tombstones existing items, stamps changed profile fields, and omits empty metadata", () => {
    const emptyNoChange = storeReducer(makeState(), {
      type: "START_EMPTY",
      now: 1000,
    });
    expect("deletedItems" in emptyNoChange.state).toBe(false);
    expect("fieldUpdatedAt" in emptyNoChange.state.profile).toBe(false);

    const populated = storeReducer(
      makeStateWithItems([
        makeItem({ id: "old-1" }),
        makeItem({ id: "old-2" }),
      ]),
      {
        type: "START_EMPTY",
        paletteId: "deep-cool",
        wardrobeTrack: "womenswear",
        now: 2500,
      },
    );
    expect(populated.state.items).toEqual([]);
    expect(populated.state.deletedItems).toEqual({
      "old-1": 2500,
      "old-2": 2500,
    });
    expect(populated.state.profile.fieldUpdatedAt).toEqual({
      activePaletteId: 2500,
      wardrobeTrack: 2500,
    });
    expect(validateAppState(populated.state).ok).toBe(true);
  });

  it("SYNC_ROUTINE tombstones removed items, clears revived ids, stamps only added/modified items, and stamps starterRoutine only when changed", () => {
    const initialRoutine = {
      ...DEFAULT_STARTER_ROUTINE,
      coverage: { ...DEFAULT_STARTER_ROUTINE.coverage, formal: "1-2-days" },
    } as const;
    const expandedRoutine = {
      ...DEFAULT_STARTER_ROUTINE,
      coverage: {
        ...DEFAULT_STARTER_ROUTINE.coverage,
        formal: "1-2-days",
        "business-casual": "3-5-days",
      },
    } as const;
    const contractedRoutine = {
      ...DEFAULT_STARTER_ROUTINE,
      coverage: {
        ...DEFAULT_STARTER_ROUTINE.coverage,
        formal: "never",
        "business-casual": "never",
        lounge: "never",
      },
    } as const;

    // Seed initial state at t=1000
    const seeded = storeReducer(makeState(), {
      type: "SEED_CAPSULE",
      paletteId: "mid-cool",
      routine: initialRoutine,
      now: 1000,
    });

    // Sync with deep-equal routine: no profile timestamp update, no item updates
    const sameSync = storeReducer(seeded, {
      type: "SYNC_ROUTINE",
      routine: {
        coverage: { ...initialRoutine.coverage },
        climate: initialRoutine.climate,
      },
      now: 1500,
    });
    expect(sameSync.state.profile.fieldUpdatedAt).toEqual({
      starterRoutine: 1000,
    });
    for (const item of sameSync.state.items) {
      expect(item.updatedAt).toBe(1000);
    }

    // Contract routine at t=2000 so items are removed and sock targets updated
    const contractPlan = planRoutineSync(
      sameSync.state.items,
      "mid-cool",
      contractedRoutine,
      undefined,
      undefined,
      DEFAULT_WARDROBE_TRACK,
    );
    expect(contractPlan.toRemoveIds.length).toBeGreaterThan(0);

    const contracted = storeReducer(sameSync, {
      type: "SYNC_ROUTINE",
      routine: contractedRoutine,
      now: 2000,
    });
    expect(contracted.state.profile.fieldUpdatedAt).toEqual({
      starterRoutine: 2000,
    });
    for (const removedId of contractPlan.toRemoveIds) {
      expect(contracted.state.deletedItems?.[removedId]).toBe(2000);
    }
    const modifiedSockIds = new Set(
      contractPlan.sockTargetUpdates.map((update) => update.id),
    );
    const addedAfterContractIds = new Set(
      contractPlan.toAdd.map((item) => item.id),
    );
    for (const item of contracted.state.items) {
      if (modifiedSockIds.has(item.id) || addedAfterContractIds.has(item.id)) {
        expect(item.updatedAt).toBe(2000);
      } else {
        expect(item.updatedAt).toBe(1000);
      }
    }
    expect(validateAppState(contracted.state).ok).toBe(true);

    // Expand routine at t=3000 so removed ids are revived/added and cleared from deletedItems
    const expandPlan = planRoutineSync(
      contracted.state.items,
      "mid-cool",
      expandedRoutine,
      undefined,
      undefined,
      DEFAULT_WARDROBE_TRACK,
    );
    expect(expandPlan.toAdd.length).toBeGreaterThan(0);

    const expanded = storeReducer(contracted, {
      type: "SYNC_ROUTINE",
      routine: expandedRoutine,
      now: 3000,
    });
    expect(expanded.state.profile.fieldUpdatedAt).toEqual({
      starterRoutine: 3000,
    });
    const expandedAddedIds = new Set(expandPlan.toAdd.map((item) => item.id));
    const expandedModifiedIds = new Set(
      expandPlan.sockTargetUpdates.map((update) => update.id),
    );
    for (const item of expanded.state.items) {
      if (expandedAddedIds.has(item.id) || expandedModifiedIds.has(item.id)) {
        expect(item.updatedAt).toBe(3000);
      }
      expect(expanded.state.deletedItems?.[item.id]).toBeUndefined();
    }
    expect(validateAppState(expanded.state).ok).toBe(true);
  });

  it("UPDATE_PROFILE ignores caller fieldUpdatedAt, deep-compares objects, and omits empty fieldUpdatedAt", () => {
    const base = makeState();
    const unchangedWithSpoofedTimestamps = storeReducer(base, {
      type: "UPDATE_PROFILE",
      updates: {
        activePaletteId: "mid-cool",
        sizingNotes: "",
        fieldUpdatedAt: { sizingNotes: 999_999 },
        sockRules: "ignored non-sync field",
      },
      now: 1000,
    });
    expect(
      "fieldUpdatedAt" in unchangedWithSpoofedTimestamps.state.profile,
    ).toBe(false);

    const guideAnswers: RecommenderAnswers = {
      skinDepth: "light-medium",
      hairColor: "medium-brown",
      eyeColor: "soft-muted",
      undertone: "neutral",
      blackWhiteTest: "unsure",
      colorAppetite: "balanced",
    };

    const updated = storeReducer(unchangedWithSpoofedTimestamps, {
      type: "UPDATE_PROFILE",
      updates: {
        sizingNotes: "32x30",
        categorySizes: { "Base Tops": "M", Bottoms: "32" },
        starterRoutine: {
          coverage: { ...DEFAULT_STARTER_ROUTINE.coverage },
          climate: "four-season",
        },
        paletteGuideAnswers: guideAnswers,
        fieldUpdatedAt: { activePaletteId: 999_999 },
      },
      now: 2000,
    });
    expect(updated.state.profile.fieldUpdatedAt).toEqual({
      sizingNotes: 2000,
      categorySizes: 2000,
      starterRoutine: 2000,
      paletteGuideAnswers: 2000,
    });
    expect(validateAppState(updated.state).ok).toBe(true);

    // Re-sending structurally equal objects must not advance their timestamps.
    const sameObjectsDiffRef = storeReducer(updated, {
      type: "UPDATE_PROFILE",
      updates: {
        categorySizes: { Bottoms: "32", "Base Tops": "M" },
        starterRoutine: {
          coverage: { ...DEFAULT_STARTER_ROUTINE.coverage },
          climate: "four-season",
        },
        paletteGuideAnswers: { ...guideAnswers },
        customRules: "No logos",
      },
      now: 3000,
    });
    expect(sameObjectsDiffRef.state.profile.fieldUpdatedAt).toEqual({
      sizingNotes: 2000,
      categorySizes: 2000,
      starterRoutine: 2000,
      paletteGuideAnswers: 2000,
      customRules: 3000,
    });
    expect(validateAppState(sameObjectsDiffRef.state).ok).toBe(true);

    // Updating every PROFILE_SYNC_FIELDS key stamps every one cleanly.
    const allChanged = storeReducer(makeState(), {
      type: "UPDATE_PROFILE",
      updates: {
        activePaletteId: "crisp-warm",
        wardrobeTrack: "gender-neutral",
        searchEngine: "google",
        colorAppetite: "minimal",
        paletteVibrancy: "muted",
        paletteHarmony: "tonal",
        paletteGuideAnswers: guideAnswers,
        categorySizes: { Shoes: "10" },
        sizingNotes: "10D",
        legacySockNotes: "wool",
        customRules: "earth tones",
        starterRoutine: DEFAULT_STARTER_ROUTINE,
      },
      now: 4000,
    });
    for (const field of PROFILE_SYNC_FIELDS) {
      expect(allChanged.state.profile.fieldUpdatedAt?.[field]).toBe(4000);
    }
    expect(validateAppState(allChanged.state).ok).toBe(true);
  });

  it("IMPORT_STATE preserves incoming timestamps and tombstones verbatim; RESET_ALL_DATA clears them", () => {
    const incoming: AppState = {
      schemaVersion: SCHEMA_VERSION,
      seeded: true,
      items: [makeItem({ id: "live-1", updatedAt: 1234 })],
      deletedItems: { "gone-1": 5678 },
      profile: {
        activePaletteId: "deep-warm",
        sizingNotes: "L",
        customRules: "",
        fieldUpdatedAt: {
          activePaletteId: 1111,
          sizingNotes: 2222,
        },
      },
    };
    const imported = storeReducer(makeState(), {
      type: "IMPORT_STATE",
      state: incoming,
      generation: "gen-1",
    });
    expect(imported.state).toBe(incoming);
    expect(imported.state.items[0]?.updatedAt).toBe(1234);
    expect(imported.state.deletedItems).toEqual({ "gone-1": 5678 });
    expect(imported.state.profile.fieldUpdatedAt).toEqual({
      activePaletteId: 1111,
      sizingNotes: 2222,
    });

    const reset = storeReducer(imported, {
      type: "RESET_ALL_DATA",
      generation: "gen-2",
    });
    expect(reset.state).toEqual(createDefaultState());
    expect("deletedItems" in reset.state).toBe(false);
    expect("fieldUpdatedAt" in reset.state.profile).toBe(false);
  });

  it("advances mutation timestamps past future-dated imported item, tombstone, and profile metadata", () => {
    const futureTs = 9_000_000_000_000;
    const localClockNow = 1_700_000_000_000;
    const importedFutureState: AppState = {
      schemaVersion: SCHEMA_VERSION,
      seeded: true,
      items: [
        makeItem({
          id: "future-item",
          notes: "Remote original",
          updatedAt: futureTs,
        }),
        makeSockItem({
          id: "future-sock",
          ownedCount: 0,
          targetCount: 3,
          updatedAt: futureTs - 10,
        }),
      ],
      deletedItems: { "future-deleted": futureTs + 50 },
      profile: {
        activePaletteId: "mid-cool",
        sizingNotes: "Remote size",
        customRules: "",
        fieldUpdatedAt: {
          sizingNotes: futureTs + 100,
        },
      },
    };
    const maxObserved = futureTs + 100;

    const imported = storeReducer(makeState(), {
      type: "IMPORT_STATE",
      state: importedFutureState,
      generation: null,
    });

    // UPDATE_ITEM with an earlier local clock must advance past maxObserved
    // so merging with the unchanged remote state retains the local edit.
    const editedItem = storeReducer(imported, {
      type: "UPDATE_ITEM",
      id: "future-item",
      updates: { notes: "Local edit after import" },
      now: localClockNow,
    });
    expect(editedItem.state.items[0]?.updatedAt).toBe(maxObserved + 1);
    const mergedAfterItemEdit = mergeAppState(
      editedItem.state,
      importedFutureState,
    );
    expect(
      mergedAfterItemEdit.items.find((item) => item.id === "future-item")
        ?.notes,
    ).toBe("Local edit after import");

    // UPDATE_PROFILE with an earlier local clock must advance past maxObserved.
    const editedProfile = storeReducer(editedItem, {
      type: "UPDATE_PROFILE",
      updates: { sizingNotes: "Local size" },
      now: localClockNow,
    });
    expect(editedProfile.state.profile.fieldUpdatedAt?.sizingNotes).toBe(
      maxObserved + 2,
    );
    const mergedAfterProfileEdit = mergeAppState(
      editedProfile.state,
      importedFutureState,
    );
    expect(mergedAfterProfileEdit.profile.sizingNotes).toBe("Local size");

    // DELETE_ITEM tombstone must advance past maxObserved so deletion beats the future remote item.
    const deletedItem = storeReducer(editedProfile, {
      type: "DELETE_ITEM",
      id: "future-item",
      now: localClockNow,
    });
    expect(deletedItem.state.deletedItems?.["future-item"]).toBe(
      maxObserved + 3,
    );
    const mergedAfterDelete = mergeAppState(
      deletedItem.state,
      importedFutureState,
    );
    expect(
      mergedAfterDelete.items.some((item) => item.id === "future-item"),
    ).toBe(false);

    // Remaining item, sock, reseed, empty, and sync actions also share the monotonic floor.
    const withAdded = storeReducer(deletedItem, {
      type: "ADD_ITEM",
      item: makeItem({ id: "added-local" }),
      now: localClockNow,
    });
    expect(withAdded.state.items[1]?.updatedAt).toBe(maxObserved + 4);

    const withKeep = storeReducer(withAdded, {
      type: "SET_COLOR_EDITED",
      id: "added-local",
      now: localClockNow,
    });
    expect(withKeep.state.items[1]?.updatedAt).toBe(maxObserved + 5);

    const withRecolor = storeReducer(withKeep, {
      type: "RECOLOR_ITEMS",
      updates: [{ id: "added-local", colorName: "Navy", colorHex: "#1E2A3A" }],
      now: localClockNow,
    });
    expect(withRecolor.state.items[1]?.updatedAt).toBe(maxObserved + 6);

    const withStatus = storeReducer(withRecolor, {
      type: "SET_ITEM_STATUS",
      id: "added-local",
      status: "Need",
      now: localClockNow,
    });
    expect(withStatus.state.items[1]?.updatedAt).toBe(maxObserved + 7);

    const withSockOwned = storeReducer(withStatus, {
      type: "ADJUST_SOCK_OWNED",
      id: "future-sock",
      delta: 1,
      now: localClockNow,
    });
    expect(withSockOwned.state.items[0]?.updatedAt).toBe(maxObserved + 8);

    const withSockTarget = storeReducer(withSockOwned, {
      type: "SET_SOCK_TARGET",
      id: "future-sock",
      targetCount: 4,
      now: localClockNow,
    });
    expect(withSockTarget.state.items[0]?.updatedAt).toBe(maxObserved + 9);

    const withSync = storeReducer(withSockTarget, {
      type: "SYNC_ROUTINE",
      routine: {
        ...DEFAULT_STARTER_ROUTINE,
        coverage: { ...DEFAULT_STARTER_ROUTINE.coverage, formal: "rarely" },
      },
      now: localClockNow,
    });
    expect(withSync.state.profile.fieldUpdatedAt?.starterRoutine).toBe(
      maxObserved + 10,
    );

    const withReseed = storeReducer(withSync, {
      type: "SEED_CAPSULE",
      paletteId: "mid-warm",
      now: localClockNow,
    });
    expect(withReseed.state.profile.fieldUpdatedAt?.activePaletteId).toBe(
      maxObserved + 11,
    );
    expect(
      withReseed.state.items.every(
        (item) => item.updatedAt === maxObserved + 11,
      ),
    ).toBe(true);

    const withEmpty = storeReducer(withReseed, {
      type: "START_EMPTY",
      paletteId: "deep-cool",
      now: localClockNow,
    });
    expect(withEmpty.state.profile.fieldUpdatedAt?.activePaletteId).toBe(
      maxObserved + 12,
    );
    for (const prevItem of withReseed.state.items) {
      expect(withEmpty.state.deletedItems?.[prevItem.id]).toBe(
        maxObserved + 12,
      );
    }
    expect(validateAppState(withEmpty.state).ok).toBe(true);
  });

  it("handles timestamp exhaustion explicitly without returning an unchanged maximum", () => {
    const maxedState = makeStateWithItems(
      [
        makeItem({
          id: "max-item",
          notes: "Original",
          updatedAt: Number.MAX_SAFE_INTEGER,
        }),
      ],
      {},
    );

    const edited = storeReducer(maxedState, {
      type: "UPDATE_ITEM",
      id: "max-item",
      updates: { notes: "Should fail" },
      now: 100,
    });
    expect(edited.state).toEqual(maxedState.state);
    expect(edited.shouldPersist).toBe(false);
    expect(edited.storageError).not.toBeNull();

    const deleted = storeReducer(maxedState, {
      type: "DELETE_ITEM",
      id: "max-item",
      now: 100,
    });
    expect(deleted.state).toEqual(maxedState.state);
    expect(deleted.shouldPersist).toBe(false);
    expect(deleted.storageError).not.toBeNull();

    const profiled = storeReducer(maxedState, {
      type: "UPDATE_PROFILE",
      updates: { sizingNotes: "L" },
      now: 100,
    });
    expect(profiled.state).toEqual(maxedState.state);
    expect(profiled.shouldPersist).toBe(false);
    expect(profiled.storageError).not.toBeNull();
  });

  it("preserves persistenceBlocked on IMPORT_STATE when preservePersistenceBlock is true", () => {
    const blocked: StoreInternalState = {
      ...makeState(),
      storageError: null,
      preservedLoadError: "Corrupt localStorage",
      persistenceBlocked: true,
      shouldPersist: false,
    };
    const nextAppState: AppState = {
      ...createDefaultState("mid-cool"),
      seeded: true,
      items: [makeItem({ id: "merged-1", updatedAt: 500 })],
    };

    const preserved = storeReducer(blocked, {
      type: "IMPORT_STATE",
      state: nextAppState,
      generation: "gen-1",
      preservePersistenceBlock: true,
    });
    expect(preserved.state).toEqual(nextAppState);
    expect(preserved.persistenceBlocked).toBe(true);
    expect(preserved.preservedLoadError).toBe("Corrupt localStorage");
    expect(preserved.storageError).toBe("Corrupt localStorage");
    expect(preserved.shouldPersist).toBe(false);
    expect(preserved.knownResetGeneration).toBe("gen-1");

    const cleared = storeReducer(preserved, {
      type: "IMPORT_STATE",
      state: nextAppState,
      generation: "gen-2",
    });
    expect(cleared.persistenceBlocked).toBe(false);
    expect(cleared.preservedLoadError).toBeNull();
    expect(cleared.storageError).toBeNull();
    expect(cleared.shouldPersist).toBe(true);
    expect(cleared.knownResetGeneration).toBe("gen-2");
  });

  it("preserves pending shouldPersist and keeps TIMESTAMP_EXHAUSTED_ERROR visible across MARK_PERSISTED", () => {
    const imported = storeReducer(makeState(), {
      type: "IMPORT_STATE",
      state: {
        ...createDefaultState("mid-cool"),
        seeded: true,
        items: [
          makeItem({ id: "i-1", updatedAt: Number.MAX_SAFE_INTEGER - 1 }),
        ],
      },
      generation: null,
    });

    const accepted = storeReducer(imported, {
      type: "UPDATE_ITEM",
      id: "i-1",
      updates: { notes: "Accepted before exhaustion" },
      now: 100,
    });
    expect(accepted.shouldPersist).toBe(true);
    expect(accepted.state.items[0]?.updatedAt).toBe(Number.MAX_SAFE_INTEGER);

    const rejected = storeReducer(accepted, {
      type: "UPDATE_ITEM",
      id: "i-1",
      updates: { notes: "Exhausted" },
      now: 101,
    });
    expect(rejected.shouldPersist).toBe(true);
    expect(rejected.storageError).toContain("Timestamp limit reached");
    expect(rejected.state.items[0]?.notes).toBe("Accepted before exhaustion");

    const persisted = storeReducer(rejected, { type: "MARK_PERSISTED" });
    expect(persisted.shouldPersist).toBe(false);
    expect(persisted.storageError).toContain("Timestamp limit reached");
  });
});

describe("wardrobeReducer — item.finish contract (#199)", () => {
  it("ADD_ITEM preserves valid multi-finish values and strips invalid, single-finish, and non-finish keys", () => {
    const validWatch = makeItem({
      id: "watch-ok",
      category: "Accessories",
      garmentType: "watch",
      finish: "textile",
    });
    const invalidFinishWatch = makeItem({
      id: "watch-bad",
      category: "Accessories",
      garmentType: "watch",
      finish: "velvet" as MaterialFinish,
    });
    const beltMetal = makeItem({
      id: "belt-metal",
      category: "Accessories",
      garmentType: "belt",
      finish: "metal",
    });
    const bootsSingleFinish = makeItem({
      id: "boots-single",
      category: "Shoes",
      garmentType: "boots",
      finish: "smooth-leather",
    });
    const jeansNonFinish = makeItem({
      id: "jeans-bad",
      category: "Bottoms",
      garmentType: "jeans",
      finish: "textile",
    });

    let current = makeState();
    for (const item of [
      validWatch,
      invalidFinishWatch,
      beltMetal,
      bootsSingleFinish,
      jeansNonFinish,
    ]) {
      current = storeReducer(current, { type: "ADD_ITEM", item, now: 100 });
    }

    const byId = new Map(current.state.items.map((item) => [item.id, item]));
    expect(byId.get("watch-ok")?.finish).toBe("textile");
    for (const strippedId of [
      "watch-bad",
      "belt-metal",
      "boots-single",
      "jeans-bad",
    ]) {
      expect(
        Object.hasOwn(byId.get(strippedId) ?? {}, "finish"),
        strippedId,
      ).toBe(false);
    }
    expect(validateAppState(current.state).ok).toBe(true);
  });

  it("UPDATE_ITEM updates/clears finish by key absence, strips finish across silhouette switches, and does not stamp colorEdited", () => {
    const initial = makeStateWithItems([
      makeItem({
        id: "watch-1",
        title: "Black Watch",
        category: "Accessories",
        garmentType: "watch",
        colorName: "Black",
        colorHex: "#1C1E21",
      }),
    ]);

    const setFinish = storeReducer(initial, {
      type: "UPDATE_ITEM",
      id: "watch-1",
      updates: { finish: "suede" },
      now: 100,
    });
    expect(setFinish.state.items[0]?.finish).toBe("suede");
    expect(Object.hasOwn(setFinish.state.items[0] ?? {}, "colorEdited")).toBe(
      false,
    );

    const clearedSameType = storeReducer(setFinish, {
      type: "UPDATE_ITEM",
      id: "watch-1",
      updates: { finish: undefined },
      now: 200,
    });
    expect(Object.hasOwn(clearedSameType.state.items[0] ?? {}, "finish")).toBe(
      false,
    );
    expect(
      Object.hasOwn(clearedSameType.state.items[0] ?? {}, "colorEdited"),
    ).toBe(false);

    // Multi-finish -> different multi-finish with cleared finish
    const switchedToBeltCleared = storeReducer(setFinish, {
      type: "UPDATE_ITEM",
      id: "watch-1",
      updates: { garmentType: "belt", finish: undefined },
      now: 300,
    });
    expect(switchedToBeltCleared.state.items[0]?.garmentType).toBe("belt");
    expect(
      Object.hasOwn(switchedToBeltCleared.state.items[0] ?? {}, "finish"),
    ).toBe(false);

    // Multi-finish -> non-finish strips finish even when omitted from patch
    const switchedToJeans = storeReducer(setFinish, {
      type: "UPDATE_ITEM",
      id: "watch-1",
      updates: { category: "Bottoms", garmentType: "jeans" },
      now: 400,
    });
    expect(switchedToJeans.state.items[0]?.garmentType).toBe("jeans");
    expect(Object.hasOwn(switchedToJeans.state.items[0] ?? {}, "finish")).toBe(
      false,
    );
    expect(validateAppState(switchedToJeans.state).ok).toBe(true);
  });
});
