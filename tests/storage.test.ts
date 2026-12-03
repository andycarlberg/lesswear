import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useWardrobeStore } from "@/hooks/useWardrobeStore";
import {
  createDefaultState,
  exportStateJson,
  importStateJson,
  loadAppState,
  STORAGE_KEY,
  saveAppState,
  validateAppState,
} from "@/lib/storage";
import type { AppState, WardrobeItem } from "@/types/wardrobe";

function makeSampleItem(overrides: Partial<WardrobeItem> = {}): WardrobeItem {
  return {
    id: "item-1",
    title: "Dark Indigo Jeans",
    category: "Bottoms",
    garmentType: "jeans",
    colorName: "Dark Indigo",
    colorHex: "#243447",
    season: "Year-Round",
    status: "Owned",
    notes: "Slim-straight 32x30",
    ...overrides,
  };
}

function makeSampleState(overrides: Partial<AppState> = {}): AppState {
  return {
    schemaVersion: 1,
    seeded: true,
    items: [
      makeSampleItem(),
      makeSampleItem({
        id: "item-2",
        title: "Soft White Crewneck Tee",
        category: "Base Tops",
        garmentType: "crewneck-tee",
        colorName: "Soft White",
        colorHex: "#F4F3EE",
        season: "Warm",
        status: "Need",
        notes: "",
      }),
    ],
    profile: {
      activePaletteId: "mid-cool",
      sizingNotes: "Tops: M, Bottoms: 32x30",
      sockRules: "Charcoal merino crew socks",
      customRules: "No loud logos",
    },
    ...overrides,
  };
}

describe("storage", () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  it("createDefaultState builds an unseeded v1 state with expected defaults", () => {
    const defaultState = createDefaultState();
    expect(defaultState).toEqual({
      schemaVersion: 1,
      seeded: false,
      items: [],
      profile: {
        activePaletteId: "mid-cool",
        sizingNotes: "",
        sockRules: "",
        customRules: "",
      },
    });

    const warmState = createDefaultState("mid-warm");
    expect(warmState.profile.activePaletteId).toBe("mid-warm");
  });

  it("validateAppState accepts valid states and rejects invalid primitives or containers", () => {
    const valid = makeSampleState();
    expect(validateAppState(valid)).toEqual({ ok: true, state: valid });

    for (const bad of [null, undefined, "hello", 42, [], true]) {
      const res = validateAppState(bad);
      expect(res.ok).toBe(false);
    }
  });

  it("validateAppState rejects wrong or missing schemaVersion, seeded, or items array", () => {
    const base = makeSampleState();

    expect(validateAppState({ ...base, schemaVersion: 2 }).ok).toBe(false);
    expect(validateAppState({ ...base, schemaVersion: 0 }).ok).toBe(false);
    expect(validateAppState({ ...base, schemaVersion: "1" }).ok).toBe(false);
    expect(validateAppState({ ...base, seeded: "true" }).ok).toBe(false);
    expect(validateAppState({ ...base, items: "not-an-array" }).ok).toBe(false);
  });

  it("validateAppState rejects invalid WardrobeItem fields, enums, and hex colors", () => {
    const invalidItems: unknown[] = [
      null,
      makeSampleItem({ id: "   " }),
      makeSampleItem({ title: "" }),
      makeSampleItem({ colorName: "" }),
      makeSampleItem({ category: "Tops" as WardrobeItem["category"] }),
      makeSampleItem({ garmentType: "tuxedo" as WardrobeItem["garmentType"] }),
      makeSampleItem({ season: "Winter" as WardrobeItem["season"] }),
      makeSampleItem({ status: "Wanted" as WardrobeItem["status"] }),
      makeSampleItem({ colorHex: "1F2428" }),
      makeSampleItem({ colorHex: "#FFF" }),
      makeSampleItem({ colorHex: "#12345G" }),
      makeSampleItem({ colorHex: "#12345678" }),
      { ...makeSampleItem(), notes: 123 },
    ];

    for (const badItem of invalidItems) {
      const state = {
        ...makeSampleState(),
        items: [badItem],
      };
      const result = validateAppState(state);
      expect(result.ok).toBe(false);
    }
  });

  it("validateAppState rejects invalid ReferenceProfile fields", () => {
    const base = makeSampleState();

    expect(validateAppState({ ...base, profile: null }).ok).toBe(false);
    expect(
      validateAppState({
        ...base,
        profile: { ...base.profile, activePaletteId: "neon-pop" },
      }).ok,
    ).toBe(false);
    expect(
      validateAppState({
        ...base,
        profile: { ...base.profile, sizingNotes: 123 },
      }).ok,
    ).toBe(false);
    expect(
      validateAppState({
        ...base,
        profile: { ...base.profile, sockRules: null },
      }).ok,
    ).toBe(false);
    expect(
      validateAppState({
        ...base,
        profile: { ...base.profile, customRules: [] },
      }).ok,
    ).toBe(false);
    expect(
      validateAppState({
        ...base,
        profile: { ...base.profile, colorAppetite: "maximal" },
      }).ok,
    ).toBe(false);
  });

  it("round-trips optional profile.colorAppetite values cleanly", () => {
    const base = makeSampleState();
    const withMinimal = makeSampleState({
      profile: {
        ...base.profile,
        colorAppetite: "minimal",
      },
    });
    const importedMinimal = importStateJson(exportStateJson(withMinimal));
    expect(importedMinimal).toEqual({ ok: true, state: withMinimal });

    const withRich = makeSampleState({
      profile: {
        ...base.profile,
        colorAppetite: "rich",
      },
    });
    expect(saveAppState(withRich)).toEqual({ ok: true });
    expect(loadAppState()).toEqual({ state: withRich, storageError: null });
  });

  it("preserves backwards compatibility without starterRoutine and round-trips valid starterRoutine", () => {
    const withoutRoutine = makeSampleState();
    const jsonWithoutRoutine = exportStateJson(withoutRoutine);
    const parsedWithoutRoutine = importStateJson(jsonWithoutRoutine);
    expect(parsedWithoutRoutine).toEqual({ ok: true, state: withoutRoutine });
    if (parsedWithoutRoutine.ok) {
      expect("starterRoutine" in parsedWithoutRoutine.state.profile).toBe(
        false,
      );
    }

    const withRoutine = makeSampleState({
      profile: {
        ...withoutRoutine.profile,
        starterRoutine: {
          coverage: {
            lounge: "7-10-days",
            everyday: "3-5-days",
            "smart-casual": "1-2-days",
            "business-casual": "never",
          },
          climate: "mostly-cold",
        },
      },
    });
    const jsonWithRoutine = exportStateJson(withRoutine);
    expect(importStateJson(jsonWithRoutine)).toEqual({
      ok: true,
      state: withRoutine,
    });
    expect(saveAppState(withRoutine)).toEqual({ ok: true });
    expect(loadAppState()).toEqual({ state: withRoutine, storageError: null });
  });

  it("rejects invalid profile.starterRoutine values without throwing", () => {
    const base = makeSampleState();
    const validCoverage = {
      lounge: "1-2-days",
      everyday: "3-5-days",
      "smart-casual": "1-2-days",
      "business-casual": "rarely",
    };

    for (const badRoutine of [
      null,
      "weekly",
      [],
      {
        coverage: null,
        climate: "four-season",
      },
      {
        coverage: { ...validCoverage, lounge: "daily" },
        climate: "four-season",
      },
      {
        coverage: { ...validCoverage, "business-casual": { toString: null } },
        climate: "four-season",
      },
      {
        coverage: validCoverage,
        climate: "tropical",
      },
    ]) {
      const result = validateAppState({
        ...base,
        profile: {
          ...base.profile,
          starterRoutine: badRoutine,
        },
      });
      expect(result.ok).toBe(false);
    }
  });

  it("validateAppState rejects duplicate item IDs while accepting distinct IDs with the same garmentType", () => {
    const base = makeSampleState();

    const duplicateIds = validateAppState({
      ...base,
      items: [
        makeSampleItem({ id: "dup-1", garmentType: "jeans" }),
        makeSampleItem({
          id: "dup-1",
          title: "Second Pair",
          garmentType: "chinos",
        }),
      ],
    });
    expect(duplicateIds.ok).toBe(false);
    if (!duplicateIds.ok) {
      expect(duplicateIds.error).toContain("Duplicate item id");
    }

    const sameGarmentType = validateAppState({
      ...base,
      items: [
        makeSampleItem({ id: "jeans-1", garmentType: "jeans" }),
        makeSampleItem({
          id: "jeans-2",
          title: "Light Wash Jeans",
          garmentType: "jeans",
        }),
      ],
    });
    expect(sameGarmentType.ok).toBe(true);
  });

  it("importStateJson and loadAppState handle non-primitive invalid values with null toString without throwing", () => {
    const badVersionPayload = JSON.stringify({
      ...makeSampleState(),
      schemaVersion: { toString: null },
    });
    const importedBadVersion = importStateJson(badVersionPayload);
    expect(importedBadVersion.ok).toBe(false);
    if (!importedBadVersion.ok) {
      expect(importedBadVersion.error).toContain("schemaVersion");
    }

    window.localStorage.setItem(STORAGE_KEY, badVersionPayload);
    const loadedBadVersion = loadAppState();
    expect(loadedBadVersion.storageError).not.toBeNull();
    expect(loadedBadVersion.storageError).toContain("schemaVersion");

    const base = makeSampleState();
    const badEnumPayload = JSON.stringify({
      ...base,
      profile: {
        ...base.profile,
        activePaletteId: { toString: null },
      },
    });
    const importedBadEnum = importStateJson(badEnumPayload);
    expect(importedBadEnum.ok).toBe(false);
    if (!importedBadEnum.ok) {
      expect(importedBadEnum.error).toContain("activePaletteId");
    }
  });

  it("round-trips exportStateJson and importStateJson cleanly", () => {
    const original = makeSampleState();
    const json = exportStateJson(original);
    const imported = importStateJson(json);

    expect(imported).toEqual({ ok: true, state: original });
  });

  it("importStateJson rejects corrupt JSON and schema-invalid JSON", () => {
    const corrupt = importStateJson("{not valid json");
    expect(corrupt.ok).toBe(false);

    const wrongVersion = importStateJson(
      JSON.stringify({ ...makeSampleState(), schemaVersion: 99 }),
    );
    expect(wrongVersion.ok).toBe(false);
    if (!wrongVersion.ok) {
      expect(wrongVersion.error).toContain("schemaVersion");
    }
  });

  it("loadAppState returns default state with null error when storage is empty", () => {
    const result = loadAppState();
    expect(result.storageError).toBeNull();
    expect(result.state).toEqual(createDefaultState());
    expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it("saveAppState and loadAppState round-trip valid state", () => {
    const state = makeSampleState();
    const saveResult = saveAppState(state);
    expect(saveResult).toEqual({ ok: true });

    const loaded = loadAppState();
    expect(loaded.storageError).toBeNull();
    expect(loaded.state).toEqual(state);
  });

  it("loadAppState preserves corrupt JSON in localStorage without wiping or overwriting it", () => {
    const corruptPayload = "{corrupt: true, missing_quote";
    window.localStorage.setItem(STORAGE_KEY, corruptPayload);

    const loaded = loadAppState();
    expect(loaded.storageError).not.toBeNull();
    expect(loaded.storageError).toContain("corrupted");
    expect(loaded.state).toEqual(createDefaultState());
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(corruptPayload);
  });

  it("loadAppState preserves schema-invalid JSON in localStorage without wiping or overwriting it", () => {
    const invalidPayload = JSON.stringify({
      ...makeSampleState(),
      schemaVersion: 2,
    });
    window.localStorage.setItem(STORAGE_KEY, invalidPayload);

    const loaded = loadAppState();
    expect(loaded.storageError).not.toBeNull();
    expect(loaded.storageError).toContain("schemaVersion");
    expect(loaded.state).toEqual(createDefaultState());
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(invalidPayload);
  });

  it("saveAppState surfaces localStorage write failures", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("QuotaExceededError");
    });

    const result = saveAppState(makeSampleState());
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain("QuotaExceededError");
    }
  });
});

describe("useWardrobeStore", () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  it("preserves corrupt storage on mount and surfaces storageError until cleared", () => {
    const corrupt = "{bad-json";
    window.localStorage.setItem(STORAGE_KEY, corrupt);

    const { result } = renderHook(() => useWardrobeStore());
    expect(result.current.storageError).not.toBeNull();
    expect(result.current.state).toEqual(createDefaultState());
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(corrupt);

    act(() => {
      result.current.clearStorageError();
    });
    expect(result.current.storageError).toBeNull();
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(corrupt);
  });

  it("loads starter capsule, manages items, updates profile without mutating items, and reseeds", () => {
    const { result } = renderHook(() => useWardrobeStore());

    act(() => {
      result.current.loadStarterCapsule("mid-cool");
    });
    expect(result.current.state.seeded).toBe(true);
    expect(result.current.state.items.length).toBeGreaterThan(20);
    expect(result.current.state.items.every((i) => i.status === "Need")).toBe(
      true,
    );

    const firstItem = result.current.state.items[0];
    expect(firstItem).toBeDefined();
    if (!firstItem) return;

    act(() => {
      result.current.setItemStatus(firstItem.id, "Owned");
    });
    expect(
      result.current.state.items.find((i) => i.id === firstItem.id)?.status,
    ).toBe("Owned");

    act(() => {
      result.current.updateItem(firstItem.id, { notes: "Hemmed to 30 inseam" });
    });
    expect(
      result.current.state.items.find((i) => i.id === firstItem.id)?.notes,
    ).toBe("Hemmed to 30 inseam");

    let addedId = "";
    act(() => {
      const created = result.current.addItem({
        title: "Custom Watch",
        category: "Accessories",
        garmentType: "watch",
        colorName: "Charcoal",
        colorHex: "#363B40",
        season: "Year-Round",
        status: "Owned",
        notes: "38mm steel field watch",
      });
      addedId = created.id;
    });
    expect(result.current.state.items.some((i) => i.id === addedId)).toBe(true);

    const itemsBeforeProfileChange = structuredClone(
      result.current.state.items,
    );
    act(() => {
      result.current.updateProfile({
        activePaletteId: "mid-warm",
        sizingNotes: "32x30",
      });
    });
    expect(result.current.state.profile.activePaletteId).toBe("mid-warm");
    expect(result.current.state.items).toEqual(itemsBeforeProfileChange);

    act(() => {
      result.current.deleteItem(addedId);
    });
    expect(result.current.state.items.some((i) => i.id === addedId)).toBe(
      false,
    );

    act(() => {
      result.current.resetAndReseed("deep-cool");
    });
    expect(result.current.state.profile.activePaletteId).toBe("deep-cool");
    expect(result.current.state.items.every((i) => i.status === "Need")).toBe(
      true,
    );
  });

  it("supports startEmpty, exportJson, importJson, and surfaces write errors", () => {
    const { result } = renderHook(() => useWardrobeStore());

    act(() => {
      result.current.startEmpty("crisp-cool");
    });
    expect(result.current.state.seeded).toBe(true);
    expect(result.current.state.items).toEqual([]);
    expect(result.current.state.profile.activePaletteId).toBe("crisp-cool");

    const invalidImport = result.current.importJson("{nope");
    expect(invalidImport.ok).toBe(false);

    const exported = result.current.exportJson();
    const validImport = result.current.importJson(exported);
    expect(validImport.ok).toBe(true);

    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("Storage full");
    });

    act(() => {
      result.current.updateProfile({ customRules: "100% cotton" });
    });
    expect(result.current.storageError).toContain("Storage full");
  });

  it("seeds, syncs non-destructively, and reseeds with starterRoutine", () => {
    const { result } = renderHook(() => useWardrobeStore());
    const warmLoungeRoutine = {
      coverage: {
        lounge: "7-10-days",
        everyday: "1-2-days",
        "smart-casual": "never",
        "business-casual": "never",
      },
      climate: "mostly-warm",
    } as const;

    act(() => {
      result.current.loadStarterCapsule(
        "mid-warm",
        warmLoungeRoutine,
        "minimal",
      );
    });
    expect(result.current.state.profile.activePaletteId).toBe("mid-warm");
    expect(result.current.state.profile.colorAppetite).toBe("minimal");
    expect(result.current.state.profile.starterRoutine).toEqual(
      warmLoungeRoutine,
    );
    expect(
      result.current.state.items.some((item) => item.garmentType === "coat"),
    ).toBe(false);
    expect(
      result.current.state.items.some(
        (item) => item.garmentType === "lounge-shorts",
      ),
    ).toBe(true);
    expect(
      result.current.state.items.every((item) => item.status === "Need"),
    ).toBe(true);

    const firstSneaker = result.current.state.items.find(
      (item) => item.garmentType === "sneakers",
    );
    expect(firstSneaker).toBeDefined();
    if (firstSneaker) {
      act(() => {
        result.current.setItemStatus(firstSneaker.id, "Owned");
      });
    }

    const coldOfficeRoutine = {
      coverage: {
        lounge: "rarely",
        everyday: "1-2-days",
        "smart-casual": "3-5-days",
        "business-casual": "7-10-days",
      },
      climate: "mostly-cold",
    } as const;

    act(() => {
      result.current.syncRoutine(coldOfficeRoutine);
    });
    expect(result.current.state.profile.starterRoutine).toEqual(
      coldOfficeRoutine,
    );
    if (firstSneaker) {
      expect(
        result.current.state.items.find((item) => item.id === firstSneaker.id)
          ?.status,
      ).toBe("Owned");
    }
    expect(
      result.current.state.items.some(
        (item) => item.garmentType === "trousers",
      ),
    ).toBe(true);

    act(() => {
      result.current.resetAndReseed("mid-cool", coldOfficeRoutine, "rich");
    });
    expect(result.current.state.profile.activePaletteId).toBe("mid-cool");
    expect(result.current.state.profile.colorAppetite).toBe("rich");
    expect(result.current.state.profile.starterRoutine).toEqual(
      coldOfficeRoutine,
    );
    expect(
      result.current.state.items.some((item) => item.garmentType === "shorts"),
    ).toBe(false);
    expect(
      result.current.state.items.some((item) => item.garmentType === "coat"),
    ).toBe(true);
    expect(
      result.current.state.items.every((item) => item.status === "Need"),
    ).toBe(true);
  });

  it("round-trips all Option A palette IDs and preserves Option A+ non-mutation on switch", () => {
    const optionAPaletteIds = [
      "mid-cool",
      "light-cool",
      "deep-cool",
      "crisp-cool",
      "light-warm",
      "mid-warm",
      "deep-warm",
      "crisp-warm",
    ] as const;

    for (const paletteId of optionAPaletteIds) {
      const candidate = createDefaultState(paletteId);
      const exported = exportStateJson(candidate);
      const imported = importStateJson(exported);
      expect(imported.ok).toBe(true);
      if (imported.ok) {
        expect(imported.state.profile.activePaletteId).toBe(paletteId);
      }
    }

    const { result } = renderHook(() => useWardrobeStore());
    act(() => {
      result.current.loadStarterCapsule("mid-cool");
    });
    const originalItems = structuredClone(result.current.state.items);

    act(() => {
      result.current.updateProfile({
        activePaletteId: "light-warm",
        colorAppetite: "minimal",
      });
    });
    expect(result.current.state.profile.activePaletteId).toBe("light-warm");
    expect(result.current.state.profile.colorAppetite).toBe("minimal");
    expect(result.current.state.items).toEqual(originalItems);
  });

  it("migrates all 8 legacy palette IDs cleanly through loadAppState and importStateJson without rejecting existing wardrobes", () => {
    const legacyMappings = [
      ["cool-neutral", "mid-cool", undefined],
      ["warm-earth", "mid-warm", undefined],
      ["high-contrast", "crisp-cool", undefined],
      ["monochrome", "crisp-cool", "minimal"],
      ["warm-classic", "deep-warm", undefined],
      ["coastal-light", "light-warm", undefined],
      ["soft-cool", "light-cool", undefined],
      ["warm-minimal", "mid-warm", "minimal"],
    ] as const;

    for (const [
      legacyId,
      expectedPaletteId,
      expectedAppetite,
    ] of legacyMappings) {
      const legacyPayload = JSON.stringify({
        ...makeSampleState(),
        profile: {
          ...makeSampleState().profile,
          activePaletteId: legacyId,
        },
      });

      window.localStorage.setItem(STORAGE_KEY, legacyPayload);
      const loaded = loadAppState();
      expect(loaded.storageError).toBeNull();
      expect(loaded.state.items).toHaveLength(2);
      expect(loaded.state.profile.activePaletteId).toBe(expectedPaletteId);
      expect(loaded.state.profile.colorAppetite).toBe(expectedAppetite);

      const imported = importStateJson(legacyPayload);
      expect(imported.ok).toBe(true);
      if (imported.ok) {
        expect(imported.state.profile.activePaletteId).toBe(expectedPaletteId);
        expect(imported.state.profile.colorAppetite).toBe(expectedAppetite);
      }
    }

    // Explicit colorAppetite is preserved over legacy minimal default
    const monochromeRich = importStateJson(
      JSON.stringify({
        ...makeSampleState(),
        profile: {
          ...makeSampleState().profile,
          activePaletteId: "monochrome",
          colorAppetite: "rich",
        },
      }),
    );
    expect(monochromeRich.ok).toBe(true);
    if (monochromeRich.ok) {
      expect(monochromeRich.state.profile.activePaletteId).toBe("crisp-cool");
      expect(monochromeRich.state.profile.colorAppetite).toBe("rich");
    }

    // Prototype keys still fail validation
    for (const badKey of ["toString", "constructor", "__proto__"]) {
      const invalid = importStateJson(
        JSON.stringify({
          ...makeSampleState(),
          profile: {
            ...makeSampleState().profile,
            activePaletteId: badKey,
          },
        }),
      );
      expect(invalid.ok).toBe(false);
    }
  });

  it("blocks mutations from overwriting preserved localStorage after a failed load until resolved by importJson or discardPreservedStorage", () => {
    const schemaInvalidPayload = JSON.stringify({
      ...makeSampleState(),
      schemaVersion: 2,
    });
    window.localStorage.setItem(STORAGE_KEY, schemaInvalidPayload);

    const { result } = renderHook(() => useWardrobeStore());
    expect(result.current.persistenceBlocked).toBe(true);
    expect(result.current.storageError).not.toBeNull();

    // Dismissing the banner does not allow subsequent mutations to overwrite preserved storage
    act(() => {
      result.current.clearStorageError();
    });
    expect(result.current.storageError).toBeNull();

    act(() => {
      result.current.addItem({
        title: "Navy Tee",
        category: "Base Tops",
        garmentType: "crewneck-tee",
        colorName: "Navy",
        colorHex: "#1E2A3A",
        season: "Year-Round",
        status: "Owned",
        notes: "",
      });
    });
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(schemaInvalidPayload);
    expect(result.current.persistenceBlocked).toBe(true);
    expect(result.current.storageError).not.toBeNull();

    act(() => {
      result.current.updateProfile({ customRules: "No logos" });
    });
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(schemaInvalidPayload);

    // Explicit discard resolves the block and persists current in-memory work
    act(() => {
      result.current.discardPreservedStorage();
    });
    expect(result.current.persistenceBlocked).toBe(false);
    expect(result.current.storageError).toBeNull();
    const persistedAfterDiscard = window.localStorage.getItem(STORAGE_KEY);
    expect(persistedAfterDiscard).not.toBeNull();
    expect(persistedAfterDiscard).not.toBe(schemaInvalidPayload);
    expect(persistedAfterDiscard).toContain("Navy Tee");

    // Re-test resolution via importJson
    window.localStorage.setItem(STORAGE_KEY, "{corrupt-json");
    const secondHook = renderHook(() => useWardrobeStore());
    expect(secondHook.result.current.persistenceBlocked).toBe(true);
    const validExport = exportStateJson(makeSampleState());
    act(() => {
      const imported = secondHook.result.current.importJson(validExport);
      expect(imported.ok).toBe(true);
    });
    expect(secondHook.result.current.persistenceBlocked).toBe(false);
    expect(secondHook.result.current.storageError).toBeNull();
    expect(loadAppState()).toEqual({
      state: makeSampleState(),
      storageError: null,
    });
  });

  it("round-trips and validates profile.paletteGuideAnswers and persists across loadStarterCapsule and startEmpty", () => {
    const sampleAnswers = {
      skinDepth: "deep",
      hairColor: "dark-black",
      eyeColor: "dark-brown",
      undertone: "warm",
      blackWhiteTest: "sharp",
      colorAppetite: "rich",
    } as const;

    const withAnswers: AppState = {
      ...makeSampleState(),
      profile: {
        ...makeSampleState().profile,
        paletteGuideAnswers: sampleAnswers,
      },
    };
    const exported = exportStateJson(withAnswers);
    const imported = importStateJson(exported);
    expect(imported.ok).toBe(true);
    if (imported.ok) {
      expect(imported.state.profile.paletteGuideAnswers).toEqual(sampleAnswers);
    }

    // Backwards-compatible: omitting paletteGuideAnswers remains valid
    const withoutAnswers = validateAppState(makeSampleState());
    expect(withoutAnswers.ok).toBe(true);
    if (withoutAnswers.ok) {
      expect(withoutAnswers.state.profile.paletteGuideAnswers).toBeUndefined();
    }

    // Invalid shapes or enum values fail loudly
    expect(
      validateAppState({
        ...makeSampleState(),
        profile: {
          ...makeSampleState().profile,
          paletteGuideAnswers: "bad",
        },
      }).ok,
    ).toBe(false);

    expect(
      validateAppState({
        ...makeSampleState(),
        profile: {
          ...makeSampleState().profile,
          paletteGuideAnswers: {
            ...sampleAnswers,
            undertone: "bad",
          },
        },
      }).ok,
    ).toBe(false);

    window.localStorage.clear();
    const { result } = renderHook(() => useWardrobeStore());
    act(() => {
      result.current.loadStarterCapsule(
        "deep-warm",
        undefined,
        "rich",
        sampleAnswers,
      );
    });
    expect(result.current.state.profile.paletteGuideAnswers).toEqual(
      sampleAnswers,
    );
    expect(loadAppState().state.profile.paletteGuideAnswers).toEqual(
      sampleAnswers,
    );

    const emptyAnswers = {
      ...sampleAnswers,
      undertone: "cool",
      colorAppetite: "minimal",
    } as const;
    act(() => {
      result.current.startEmpty(
        "crisp-cool",
        undefined,
        "minimal",
        emptyAnswers,
      );
    });
    expect(result.current.state.profile.paletteGuideAnswers).toEqual(
      emptyAnswers,
    );
    expect(loadAppState().state.profile.paletteGuideAnswers).toEqual(
      emptyAnswers,
    );
  });
});
