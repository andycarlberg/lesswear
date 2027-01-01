import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useWardrobeStore } from "@/hooks/useWardrobeStore";
import {
  migrateAppState,
  migrateV3ToV4,
  migrateV4ToV5,
  migrateV5ToV6,
  migrateV6ToV7,
  migrateV7ToV8,
  migrateV8ToV9,
  migrateV9ToV10,
  migrateV10ToV11,
  migrateV11ToV12,
  migrateV12ToV13,
  runMigrationPipeline,
} from "@/lib/migrations";
import {
  ONBOARDING_DRAFT_KEY,
  ONBOARDING_DRAFT_RESET_KEY,
} from "@/lib/onboardingDraft";
import { buildSeededCloset, planRoutineSync } from "@/lib/seeding";
import {
  clearSavedAppState,
  createDefaultState,
  exportStateJson,
  importStateJson,
  LEGACY_STORAGE_KEY,
  loadAppState,
  RESET_GENERATION_KEY,
  STORAGE_KEY,
  saveAppState,
  validateAppState,
} from "@/lib/storage";
import {
  type AppState,
  DEFAULT_SEARCH_ENGINE,
  PROFILE_SYNC_FIELDS,
  SCHEMA_VERSION,
  SEARCH_ENGINES,
  type WardrobeItem,
} from "@/types/wardrobe";

const STORAGE_FIXTURES_DIR = resolve("tests", "fixtures", "storage");

function readStorageFixture(filename: string): string {
  return readFileSync(join(STORAGE_FIXTURES_DIR, filename), "utf8");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Expected v8 profile shape after the v7 -> v8 migration: a non-empty
 * sockRules becomes legacySockNotes (sockRules never survives), while an
 * empty/absent sockRules simply drops away as an unknown key.
 */
function expectedV8Profile(
  profile: Record<string, unknown>,
): Record<string, unknown> {
  const { sockRules, ...rest } = profile;
  return typeof sockRules === "string" && sockRules.length > 0
    ? { ...rest, legacySockNotes: sockRules }
    : rest;
}

function expectedV12Items(items: unknown): unknown {
  if (!Array.isArray(items)) return items;
  return items.map((item) => {
    if (!isRecord(item)) return item;
    if (item.garmentType === "ocbd") {
      return { ...item, garmentType: "button-down" };
    }
    if (item.garmentType === "henley") {
      return { ...item, garmentType: "long-sleeve-tee" };
    }
    if (item.garmentType === "quarter-zip") {
      return { ...item, garmentType: "sweater" };
    }
    return item;
  });
}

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
    schemaVersion: SCHEMA_VERSION,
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

  it("uses versionless STORAGE_KEY, keeps LEGACY_STORAGE_KEY for v1 fallback, and SCHEMA_VERSION === 13", () => {
    expect(STORAGE_KEY).toBe("lesswear:state");
    expect(LEGACY_STORAGE_KEY).toBe("lesswear:state:v1");
    expect(SCHEMA_VERSION).toBe(13);
  });

  it("createDefaultState builds an unseeded v13 state with expected defaults", () => {
    const defaultState = createDefaultState();
    expect(defaultState).toEqual({
      schemaVersion: SCHEMA_VERSION,
      seeded: false,
      items: [],
      profile: {
        activePaletteId: "mid-cool",
        sizingNotes: "",
        customRules: "",
      },
    });
    expect(defaultState.schemaVersion).toBe(13);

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
    const { schemaVersion: _omitted, ...withoutSchemaVersion } = base;

    expect(validateAppState(withoutSchemaVersion).ok).toBe(false);
    expect(validateAppState({ ...base, schemaVersion: 1 }).ok).toBe(false);
    expect(
      validateAppState({ ...base, schemaVersion: SCHEMA_VERSION + 1 }).ok,
    ).toBe(false);
    expect(validateAppState({ ...base, schemaVersion: 0 }).ok).toBe(false);
    expect(validateAppState({ ...base, schemaVersion: "2" }).ok).toBe(false);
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
      { ...makeSampleItem(), colorEdited: "yes" },
      { ...makeSampleItem(), colorEdited: null },
      { ...makeSampleItem(), colorEdited: 0 },
      { ...makeSampleItem(), colorEdited: {} },
      { ...makeSampleItem(), colorFallbackFrom: null },
      { ...makeSampleItem(), colorFallbackFrom: 0 },
      { ...makeSampleItem(), colorFallbackFrom: {} },
      { ...makeSampleItem(), colorFallbackFrom: "   " },
      { ...makeSampleItem(), colorFallbackFrom: "" },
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

  it("validateAppState enforces the sock quantity and status contract on grouped sock items", () => {
    const makeSockState = (overrides: Partial<WardrobeItem> = {}) => ({
      ...makeSampleState(),
      items: [
        makeSampleItem({
          id: "sock-item-1",
          title: "Charcoal Merino Crew Socks",
          category: "Accessories",
          garmentType: "crew-socks",
          colorName: "Charcoal",
          colorHex: "#363B40",
          season: "Year-Round",
          status: "Need",
          notes: "",
          ownedCount: 2,
          targetCount: 5,
          ...overrides,
        }),
      ],
    });

    // Baseline: a consistent Need sock item and a satisfied Owned one —
    // plus a group holding MORE pairs than its target (surplus kept after a
    // lowered target): the Owned contract is ownedCount >= targetCount, so
    // 6/5 validates and round-trips unclipped.
    expect(validateAppState(makeSockState()).ok).toBe(true);
    expect(
      validateAppState(makeSockState({ ownedCount: 5, status: "Owned" })).ok,
    ).toBe(true);
    const surplus = validateAppState(
      makeSockState({ ownedCount: 6, targetCount: 5, status: "Owned" }),
    );
    expect(surplus.ok).toBe(true);
    if (surplus.ok) {
      const surplusItem = surplus.state.items.find(
        (item) => item.garmentType === "crew-socks",
      );
      expect(surplusItem).toMatchObject({
        ownedCount: 6,
        targetCount: 5,
        status: "Owned",
      });
    }

    // Required counts: a sock item without them is rejected. The key is
    // OMITTED (not set to undefined) so the fixture mirrors a real backup
    // where the field is simply absent from the JSON.
    const { ownedCount: _owned, ...withoutOwned } = makeSampleItem({
      id: "sock-item-1",
      title: "Charcoal Merino Crew Socks",
      category: "Accessories",
      garmentType: "crew-socks",
      colorName: "Charcoal",
      colorHex: "#363B40",
      season: "Year-Round",
      status: "Need",
      notes: "",
      targetCount: 5,
    });
    expect(
      validateAppState({ ...makeSampleState(), items: [withoutOwned] }).ok,
    ).toBe(false);
    const { targetCount: _target, ...withoutTarget } = makeSampleItem({
      id: "sock-item-2",
      title: "Charcoal Merino Crew Socks",
      category: "Accessories",
      garmentType: "crew-socks",
      colorName: "Charcoal",
      colorHex: "#363B40",
      season: "Year-Round",
      status: "Need",
      notes: "",
      ownedCount: 2,
    });
    expect(
      validateAppState({ ...makeSampleState(), items: [withoutTarget] }).ok,
    ).toBe(false);

    // status "Upgrade" is never valid for sock items.
    const upgrade = validateAppState(makeSockState({ status: "Upgrade" }));
    expect(upgrade.ok).toBe(false);
    if (!upgrade.ok) {
      expect(upgrade.error).toContain("status");
    }

    // status must derive from the counts in both directions.
    const needDespiteMet = validateAppState(
      makeSockState({ ownedCount: 5, status: "Need" }),
    );
    expect(needDespiteMet.ok).toBe(false);
    if (!needDespiteMet.ok) {
      expect(needDespiteMet.error).toBe(
        'items[0].status must be "Owned" when ownedCount >= targetCount',
      );
    }
    const ownedDespiteShort = validateAppState(
      makeSockState({ status: "Owned" }),
    );
    expect(ownedDespiteShort.ok).toBe(false);
    if (!ownedDespiteShort.ok) {
      expect(ownedDespiteShort.error).toBe(
        'items[0].status must be "Need" when ownedCount < targetCount',
      );
    }

    // Non-sock items must never carry quantity fields.
    for (const badExtra of [
      { ownedCount: 2 },
      { targetCount: 5 },
      { targetEdited: true },
    ] as const) {
      const nonSock = validateAppState({
        ...makeSampleState(),
        items: [makeSampleItem(badExtra)],
      });
      expect(nonSock.ok).toBe(false);
      if (!nonSock.ok) {
        expect(nonSock.error).toContain("only valid for sock items");
      }
    }

    // Counts must be integers inside their ranges; targetCount 0 is invalid
    // (deleting the item expresses "none wanted").
    for (const badCounts of [
      { ownedCount: 2.5 },
      { targetCount: 3.5 },
      { ownedCount: 100 },
      { targetCount: 100 },
      { ownedCount: -1 },
      { targetCount: 0 },
      { ownedCount: Number.NaN },
    ] as const) {
      const badCountsResult = validateAppState(makeSockState(badCounts));
      expect(badCountsResult.ok).toBe(false);
      if (!badCountsResult.ok) {
        expect(badCountsResult.error).toMatch(
          /items\[0\]\.(ownedCount|targetCount) must be an integer between/,
        );
      }
    }

    // targetEdited, when present, must be a boolean.
    const badTargetEdited = validateAppState(
      makeSockState({ targetEdited: "yes" as unknown as boolean }),
    );
    expect(badTargetEdited.ok).toBe(false);
    if (!badTargetEdited.ok) {
      expect(badTargetEdited.error).toContain("targetEdited");
    }

    // legacySockNotes is optional but must be a string when present.
    const badLegacyNotes = validateAppState({
      ...makeSampleState(),
      profile: { ...makeSampleState().profile, legacySockNotes: 42 },
    });
    expect(badLegacyNotes.ok).toBe(false);
    if (!badLegacyNotes.ok) {
      expect(badLegacyNotes.error).toBe(
        "profile.legacySockNotes must be a string",
      );
    }
  });

  it("validateAppState enforces the colorFallbackFrom contract: non-empty string, non-sock only, round-trip preserved (#228)", () => {
    // Free-text by design (colorName mold): any non-empty string after trim
    // validates, because the tolerant v12→v13 migration keeps exactly that
    // set — a stricter validator would reject what the migration preserves.
    const legit = makeSampleState({
      items: [
        makeSampleItem({
          id: "standin-1",
          category: "Base Tops",
          garmentType: "dress-shirt",
          colorName: "White",
          colorHex: "#F2F1ED",
          colorEdited: true,
          colorFallbackFrom: "Cream",
        }),
      ],
    });
    const validatedLegit = validateAppState(legit);
    expect(validatedLegit.ok).toBe(true);
    if (validatedLegit.ok) {
      expect(validatedLegit.state.items[0]?.colorFallbackFrom).toBe("Cream");
      // Round-trips through export/import and save/load without losing the
      // provenance.
      expect(importStateJson(exportStateJson(validatedLegit.state))).toEqual({
        ok: true,
        state: validatedLegit.state,
      });
      expect(saveAppState(validatedLegit.state)).toEqual({ ok: true });
      expect(loadAppState()).toEqual({
        state: validatedLegit.state,
        storageError: null,
      });
    }

    // A key present with an explicit undefined behaves as absent (the
    // reducer's RECOLOR_ITEMS clear path).
    const undefinedKey = makeSampleState({
      items: [{ ...makeSampleItem(), colorFallbackFrom: undefined }],
    });
    expect(validateAppState(undefinedKey).ok).toBe(true);

    // Only valid on non-sock items (quantity contract cross-type mold).
    const sockStray = makeSampleState({
      items: [
        makeSampleItem({
          id: "sock-1",
          title: "Charcoal Dress Socks",
          category: "Accessories",
          garmentType: "dress-socks",
          colorName: "Charcoal",
          colorHex: "#363B40",
          season: "Year-Round",
          status: "Need",
          notes: "",
          ownedCount: 1,
          targetCount: 4,
          colorFallbackFrom: "Navy",
        }),
      ],
    });
    const sockStrayResult = validateAppState(sockStray);
    expect(sockStrayResult.ok).toBe(false);
    if (!sockStrayResult.ok) {
      expect(sockStrayResult.error).toBe(
        "items[0].colorFallbackFrom is only valid for non-sock items",
      );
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
        profile: { ...base.profile, activePaletteId: "cool-neutral" },
      }).ok,
    ).toBe(false);
    expect(
      validateAppState({
        ...base,
        profile: { ...base.profile, activePaletteId: "monochrome" },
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
        profile: { ...base.profile, legacySockNotes: null },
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

    for (const badVibrancy of [
      "neon",
      "clear",
      123,
      null,
      { toString: null },
      "toString",
      "__proto__",
    ]) {
      const result = validateAppState({
        ...base,
        profile: { ...base.profile, paletteVibrancy: badVibrancy },
      });
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error).toContain("paletteVibrancy");
      }
    }

    for (const badHarmony of [
      "monochrome",
      "high-contrast",
      42,
      null,
      { toString: null },
      "constructor",
      "__proto__",
    ]) {
      const result = validateAppState({
        ...base,
        profile: { ...base.profile, paletteHarmony: badHarmony },
      });
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error).toContain("paletteHarmony");
      }
    }

    for (const badTrack of [
      "unisex",
      "neutral",
      123,
      null,
      { toString: null },
      "constructor",
      "__proto__",
    ]) {
      const result = validateAppState({
        ...base,
        profile: { ...base.profile, wardrobeTrack: badTrack },
      });
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error).toContain("wardrobeTrack");
      }
    }

    for (const badEngine of [
      "bing",
      "ecosia",
      123,
      null,
      {},
      { toString: null },
      "constructor",
      "__proto__",
    ]) {
      const result = validateAppState({
        ...base,
        profile: { ...base.profile, searchEngine: badEngine },
      });
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error).toContain("searchEngine");
      }
    }
  });

  it("round-trips optional profile.searchEngine values cleanly", () => {
    const base = makeSampleState();
    for (const engine of SEARCH_ENGINES) {
      const withEngine = makeSampleState({
        profile: {
          ...base.profile,
          searchEngine: engine,
        },
      });
      expect(importStateJson(exportStateJson(withEngine))).toEqual({
        ok: true,
        state: withEngine,
      });
      expect(saveAppState(withEngine)).toEqual({ ok: true });
      expect(loadAppState()).toEqual({ state: withEngine, storageError: null });
    }
  });

  it("round-trips optional profile.wardrobeTrack values cleanly", () => {
    const base = makeSampleState();
    for (const track of ["menswear", "womenswear", "gender-neutral"] as const) {
      const withTrack = makeSampleState({
        profile: {
          ...base.profile,
          wardrobeTrack: track,
        },
      });
      expect(importStateJson(exportStateJson(withTrack))).toEqual({
        ok: true,
        state: withTrack,
      });
      expect(saveAppState(withTrack)).toEqual({ ok: true });
      expect(loadAppState()).toEqual({ state: withTrack, storageError: null });
    }
  });

  it("round-trips optional profile.paletteVibrancy and profile.paletteHarmony values cleanly", () => {
    const base = makeSampleState();
    const withTuning = makeSampleState({
      profile: {
        ...base.profile,
        paletteVibrancy: "vivid",
        paletteHarmony: "contrast",
      },
    });
    const imported = importStateJson(exportStateJson(withTuning));
    expect(imported).toEqual({ ok: true, state: withTuning });

    expect(saveAppState(withTuning)).toEqual({ ok: true });
    expect(loadAppState()).toEqual({ state: withTuning, storageError: null });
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
            formal: "rarely",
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
      formal: "never",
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
        coverage: { ...validCoverage, formal: "weekly" },
        climate: "four-season",
      },
      {
        coverage: { ...validCoverage, formal: { toString: null } },
        climate: "four-season",
      },
      {
        coverage: {
          lounge: "1-2-days",
          everyday: "3-5-days",
          "smart-casual": "1-2-days",
          "business-casual": "rarely",
        },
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

  it("preserves backwards compatibility without categorySizes and omits categorySizes on createDefaultState", () => {
    const defaultState = createDefaultState();
    expect("categorySizes" in defaultState.profile).toBe(false);

    const withoutCategorySizes = makeSampleState();
    expect(validateAppState(withoutCategorySizes)).toEqual({
      ok: true,
      state: withoutCategorySizes,
    });

    const exported = exportStateJson(withoutCategorySizes);
    const imported = importStateJson(exported);
    expect(imported).toEqual({ ok: true, state: withoutCategorySizes });
    if (imported.ok) {
      expect("categorySizes" in imported.state.profile).toBe(false);
    }

    expect(saveAppState(withoutCategorySizes)).toEqual({ ok: true });
    const loaded = loadAppState();
    expect(loaded).toEqual({ state: withoutCategorySizes, storageError: null });
    expect("categorySizes" in loaded.state.profile).toBe(false);
  });

  it("round-trips valid full and partial profile.categorySizes including empty strings and dimension cues", () => {
    const base = makeSampleState();

    const fullSizes = makeSampleState({
      profile: {
        ...base.profile,
        categorySizes: {
          "Base Tops": 'L · 22.5" pit-to-pit',
          Bottoms: '32×30, L · 11" rise',
          "Layers & Outerwear": 'L, 44R · 23" chest',
          Shoes: "10.5D · EU 43.5",
        },
      },
    });
    expect(validateAppState(fullSizes)).toEqual({ ok: true, state: fullSizes });
    expect(importStateJson(exportStateJson(fullSizes))).toEqual({
      ok: true,
      state: fullSizes,
    });
    expect(saveAppState(fullSizes)).toEqual({ ok: true });
    expect(loadAppState()).toEqual({ state: fullSizes, storageError: null });

    const partialSizes = makeSampleState({
      profile: {
        ...base.profile,
        categorySizes: {
          "Base Tops": "M",
          Bottoms: "",
        },
      },
    });
    expect(validateAppState(partialSizes)).toEqual({
      ok: true,
      state: partialSizes,
    });
    expect(importStateJson(exportStateJson(partialSizes))).toEqual({
      ok: true,
      state: partialSizes,
    });
    expect(saveAppState(partialSizes)).toEqual({ ok: true });
    expect(loadAppState()).toEqual({ state: partialSizes, storageError: null });
  });

  it("rejects invalid profile.categorySizes values and prototype keys without throwing", () => {
    const base = makeSampleState();

    for (const badSizes of [
      null,
      "L",
      [],
      { Accessories: "One size" },
      { Unknown: "M" },
      { Bottoms: 32 },
      { Shoes: null },
      { "Base Tops": { toString: null } },
    ]) {
      const result = validateAppState({
        ...base,
        profile: {
          ...base.profile,
          categorySizes: badSizes,
        },
      });
      expect(result.ok).toBe(false);
    }

    const baseJsonWithEmptySizes = JSON.stringify({
      ...base,
      profile: {
        ...base.profile,
        categorySizes: {},
      },
    });
    const protoPayload: unknown = JSON.parse(
      baseJsonWithEmptySizes.replace(
        '"categorySizes":{}',
        '"categorySizes":{"__proto__":"M"}',
      ),
    );
    expect(validateAppState(protoPayload).ok).toBe(false);

    const constructorPayload: unknown = JSON.parse(
      JSON.stringify({
        ...base,
        profile: {
          ...base.profile,
          categorySizes: { constructor: "M" },
        },
      }),
    );
    expect(validateAppState(constructorPayload).ok).toBe(false);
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
      schemaVersion: SCHEMA_VERSION + 1,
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
        formal: "never",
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
        formal: "never",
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

  it("retains non-default paletteVibrancy and paletteHarmony across loadStarterCapsule, startEmpty, syncRoutine, and resetAndReseed", () => {
    const baseRoutine = {
      coverage: {
        lounge: "1-2-days",
        everyday: "3-5-days",
        "smart-casual": "rarely",
        "business-casual": "never",
        formal: "never",
      },
      climate: "four-season",
    } as const;
    const expandedRoutine = {
      ...baseRoutine,
      coverage: {
        ...baseRoutine.coverage,
        "smart-casual": "3-5-days",
        "business-casual": "3-5-days",
      },
    } as const;
    const vividTonal = {
      vibrancy: "vivid" as const,
      harmony: "tonal" as const,
    };

    const { result } = renderHook(() => useWardrobeStore());
    act(() => {
      result.current.loadStarterCapsule(
        "mid-cool",
        baseRoutine,
        "rich",
        undefined,
        vividTonal.vibrancy,
        vividTonal.harmony,
      );
    });

    const expectedSeeded = buildSeededCloset(
      "mid-cool",
      baseRoutine,
      "rich",
      vividTonal,
    );
    const defaultSeeded = buildSeededCloset("mid-cool", baseRoutine, "rich");
    expect(result.current.state.profile.paletteVibrancy).toBe("vivid");
    expect(result.current.state.profile.paletteHarmony).toBe("tonal");
    expect(result.current.state.items).toEqual(
      expectedSeeded.map((item) => ({
        ...item,
        updatedAt: expect.any(Number),
      })),
    );
    expect(result.current.state.items).not.toEqual(defaultSeeded);
    expect(loadAppState().state.profile.paletteVibrancy).toBe("vivid");
    expect(loadAppState().state.profile.paletteHarmony).toBe("tonal");

    // Mark seeded items Owned so syncRoutine adds only missing items for expanded tiers
    for (const item of result.current.state.items) {
      act(() => {
        result.current.setItemStatus(item.id, "Owned");
      });
    }
    const itemsBeforeSync = structuredClone(result.current.state.items);
    const expectedSyncPlan = planRoutineSync(
      itemsBeforeSync,
      "mid-cool",
      expandedRoutine,
      "rich",
      vividTonal,
    );
    const defaultSyncPlan = planRoutineSync(
      itemsBeforeSync,
      "mid-cool",
      expandedRoutine,
      "rich",
    );
    expect(expectedSyncPlan.toAdd.length).toBeGreaterThan(0);
    expect(expectedSyncPlan.nextItems).not.toEqual(defaultSyncPlan.nextItems);

    act(() => {
      result.current.syncRoutine(expandedRoutine);
    });
    expect(result.current.state.items).toEqual(
      expectedSyncPlan.nextItems.map((item) => ({
        ...item,
        updatedAt: expect.any(Number),
      })),
    );
    expect(result.current.state.profile.paletteVibrancy).toBe("vivid");
    expect(result.current.state.profile.paletteHarmony).toBe("tonal");

    // ReferenceView calls onResetAndReseed(activePalette.id) with only the palette ID
    act(() => {
      result.current.resetAndReseed("crisp-cool");
    });
    const expectedReseeded = buildSeededCloset(
      "crisp-cool",
      expandedRoutine,
      "rich",
      vividTonal,
    );
    const defaultReseeded = buildSeededCloset(
      "crisp-cool",
      expandedRoutine,
      "rich",
    );
    expect(result.current.state.profile.activePaletteId).toBe("crisp-cool");
    expect(result.current.state.profile.paletteVibrancy).toBe("vivid");
    expect(result.current.state.profile.paletteHarmony).toBe("tonal");
    expect(result.current.state.items).toEqual(
      expectedReseeded.map((item) => ({
        ...item,
        updatedAt: expect.any(Number),
      })),
    );
    expect(result.current.state.items).not.toEqual(defaultReseeded);

    // startEmpty also retains arguments 5 and 6 in state and localStorage
    const secondHook = renderHook(() => useWardrobeStore());
    act(() => {
      secondHook.result.current.startEmpty(
        "deep-warm",
        baseRoutine,
        "minimal",
        undefined,
        "rich",
        "contrast",
      );
    });
    expect(secondHook.result.current.state.seeded).toBe(true);
    expect(secondHook.result.current.state.items).toEqual([]);
    expect(secondHook.result.current.state.profile.paletteVibrancy).toBe(
      "rich",
    );
    expect(secondHook.result.current.state.profile.paletteHarmony).toBe(
      "contrast",
    );
    expect(loadAppState().state.profile.paletteVibrancy).toBe("rich");
    expect(loadAppState().state.profile.paletteHarmony).toBe("contrast");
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
        schemaVersion: 1,
        profile: {
          ...makeSampleState().profile,
          activePaletteId: legacyId,
        },
      });

      window.localStorage.setItem(STORAGE_KEY, legacyPayload);
      const loaded = loadAppState();
      expect(loaded.storageError).toBeNull();
      expect(loaded.state.schemaVersion).toBe(SCHEMA_VERSION);
      expect(loaded.state.items).toHaveLength(2);
      expect(loaded.state.profile.activePaletteId).toBe(expectedPaletteId);
      expect(loaded.state.profile.colorAppetite).toBe(expectedAppetite);
      expect(window.localStorage.getItem(STORAGE_KEY)).toBe(legacyPayload);

      const imported = importStateJson(legacyPayload);
      expect(imported.ok).toBe(true);
      if (imported.ok) {
        expect(imported.state.schemaVersion).toBe(SCHEMA_VERSION);
        expect(imported.state.profile.activePaletteId).toBe(expectedPaletteId);
        expect(imported.state.profile.colorAppetite).toBe(expectedAppetite);
      }
    }

    // Explicit colorAppetite is preserved over legacy minimal default
    const monochromeRich = importStateJson(
      JSON.stringify({
        ...makeSampleState(),
        schemaVersion: 1,
        profile: {
          ...makeSampleState().profile,
          activePaletteId: "monochrome",
          colorAppetite: "rich",
        },
      }),
    );
    expect(monochromeRich.ok).toBe(true);
    if (monochromeRich.ok) {
      expect(monochromeRich.state.schemaVersion).toBe(SCHEMA_VERSION);
      expect(monochromeRich.state.profile.activePaletteId).toBe("crisp-cool");
      expect(monochromeRich.state.profile.colorAppetite).toBe("rich");
    }

    // Prototype keys still fail validation (both direct v2 and migrated v1)
    for (const badKey of ["toString", "constructor", "__proto__"]) {
      const invalidV2 = importStateJson(
        JSON.stringify({
          ...makeSampleState(),
          profile: {
            ...makeSampleState().profile,
            activePaletteId: badKey,
          },
        }),
      );
      expect(invalidV2.ok).toBe(false);

      const invalidV1 = importStateJson(
        JSON.stringify({
          ...makeSampleState(),
          schemaVersion: 1,
          profile: {
            ...makeSampleState().profile,
            activePaletteId: badKey,
          },
        }),
      );
      expect(invalidV1.ok).toBe(false);
    }
  });

  it("blocks mutations from overwriting preserved localStorage after a failed load until resolved by importJson or discardPreservedStorage", () => {
    const schemaInvalidPayload = JSON.stringify({
      ...makeSampleState(),
      schemaVersion: SCHEMA_VERSION + 1,
    });
    window.localStorage.setItem(STORAGE_KEY, schemaInvalidPayload);

    const { result } = renderHook(() => useWardrobeStore());
    expect(result.current.persistenceBlocked).toBe(true);
    expect(result.current.storageError).not.toBeNull();
    expect(result.current.storageError).toContain("schemaVersion");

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

  it("preserves unknown schemaVersion in localStorage and blocks mutations in useWardrobeStore", () => {
    const unknownVersionPayload = JSON.stringify({
      ...makeSampleState(),
      schemaVersion: 0,
    });
    window.localStorage.setItem(STORAGE_KEY, unknownVersionPayload);

    const { result } = renderHook(() => useWardrobeStore());
    expect(result.current.persistenceBlocked).toBe(true);
    expect(result.current.storageError).not.toBeNull();
    expect(result.current.storageError).toContain("schemaVersion");

    act(() => {
      result.current.updateProfile({ customRules: "Should not overwrite" });
    });
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(
      unknownVersionPayload,
    );
    expect(result.current.persistenceBlocked).toBe(true);
  });

  it("resetAllData removes primary and legacy storage keys, resets to clean default state without re-persisting, and returns ok", () => {
    const populatedState = makeSampleState({
      profile: {
        activePaletteId: "deep-warm",
        sizingNotes: "Tops: L",
        legacySockNotes: "Navy wool",
        customRules: "Natural fibers only",
        wardrobeTrack: "womenswear",
        searchEngine: "google",
        colorAppetite: "rich",
        paletteVibrancy: "vivid",
        paletteHarmony: "contrast",
        starterRoutine: {
          coverage: {
            lounge: "3-5-days",
            everyday: "3-5-days",
            "smart-casual": "1-2-days",
            "business-casual": "rarely",
            formal: "never",
          },
          climate: "mostly-warm",
        },
        paletteGuideAnswers: {
          skinDepth: "deep",
          hairColor: "dark-black",
          eyeColor: "dark-brown",
          undertone: "warm",
          blackWhiteTest: "sharp",
          colorAppetite: "rich",
        },
        categorySizes: {
          "Base Tops": "M",
        },
      },
    });
    window.localStorage.setItem(STORAGE_KEY, exportStateJson(populatedState));
    window.localStorage.setItem(
      LEGACY_STORAGE_KEY,
      exportStateJson(makeSampleState()),
    );
    window.sessionStorage.setItem(
      ONBOARDING_DRAFT_KEY,
      JSON.stringify({ step: "routine" }),
    );
    const draftEpochBefore = window.localStorage.getItem(
      ONBOARDING_DRAFT_RESET_KEY,
    );

    const { result } = renderHook(() => useWardrobeStore());
    expect(result.current.state.seeded).toBe(true);
    expect(result.current.state.items.length).toBeGreaterThan(0);

    let resetResult: ReturnType<typeof result.current.resetAllData> | undefined;
    act(() => {
      resetResult = result.current.resetAllData();
    });

    expect(resetResult).toEqual({ ok: true });
    expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();
    expect(window.localStorage.getItem(LEGACY_STORAGE_KEY)).toBeNull();
    expect(window.localStorage.getItem(RESET_GENERATION_KEY)).not.toBeNull();
    expect(window.sessionStorage.getItem(ONBOARDING_DRAFT_KEY)).toBeNull();
    expect(window.localStorage.getItem(ONBOARDING_DRAFT_RESET_KEY)).not.toBe(
      draftEpochBefore,
    );

    const expectedDefault = createDefaultState();
    expect(result.current.state).toEqual(expectedDefault);
    expect(result.current.state.seeded).toBe(false);
    expect(result.current.state.items).toEqual([]);
    for (const optionalKey of [
      "wardrobeTrack",
      "starterRoutine",
      "paletteGuideAnswers",
      "categorySizes",
      "searchEngine",
      "colorAppetite",
      "paletteVibrancy",
      "paletteHarmony",
    ] as const) {
      expect(optionalKey in result.current.state.profile).toBe(false);
    }
    expect(result.current.storageError).toBeNull();
    expect(result.current.persistenceBlocked).toBe(false);
  });

  it("resetAllData clears persistenceBlocked and storageError after a failed load so subsequent mutations persist", () => {
    window.localStorage.setItem(STORAGE_KEY, "{corrupt-json");
    window.localStorage.setItem(LEGACY_STORAGE_KEY, "{legacy-corrupt");

    const { result } = renderHook(() => useWardrobeStore());
    expect(result.current.persistenceBlocked).toBe(true);
    expect(result.current.storageError).not.toBeNull();

    let resetResult: ReturnType<typeof result.current.resetAllData> | undefined;
    act(() => {
      resetResult = result.current.resetAllData();
    });

    expect(resetResult).toEqual({ ok: true });
    expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();
    expect(window.localStorage.getItem(LEGACY_STORAGE_KEY)).toBeNull();
    expect(result.current.persistenceBlocked).toBe(false);
    expect(result.current.storageError).toBeNull();
    expect(result.current.state).toEqual(createDefaultState());

    act(() => {
      result.current.loadStarterCapsule("mid-cool");
    });

    expect(result.current.state.seeded).toBe(true);
    expect(result.current.persistenceBlocked).toBe(false);
    expect(result.current.storageError).toBeNull();
    const saved = window.localStorage.getItem(STORAGE_KEY);
    expect(saved).not.toBeNull();
    expect(loadAppState()).toEqual({
      state: result.current.state,
      storageError: null,
    });
  });

  it("resetAllData fails fast with storageError and preserves state and persistenceBlocked when localStorage.removeItem throws", () => {
    const initialState = makeSampleState();
    window.localStorage.setItem(STORAGE_KEY, exportStateJson(initialState));
    window.sessionStorage.setItem(
      ONBOARDING_DRAFT_KEY,
      JSON.stringify({ step: "routine" }),
    );
    const draftEpochBefore = window.localStorage.getItem(
      ONBOARDING_DRAFT_RESET_KEY,
    );

    const cleanHook = renderHook(() => useWardrobeStore());
    const removeSpy = vi
      .spyOn(Storage.prototype, "removeItem")
      .mockImplementation(() => {
        throw new Error("SecurityError");
      });

    let cleanResetResult:
      | ReturnType<typeof cleanHook.result.current.resetAllData>
      | undefined;
    act(() => {
      cleanResetResult = cleanHook.result.current.resetAllData();
    });

    expect(cleanResetResult?.ok).toBe(false);
    if (cleanResetResult && !cleanResetResult.ok) {
      expect(cleanResetResult.error).toContain("SecurityError");
    }
    expect(cleanHook.result.current.storageError).toContain("SecurityError");
    expect(cleanHook.result.current.state).toEqual(initialState);
    expect(cleanHook.result.current.persistenceBlocked).toBe(false);
    // A failed reset must leave the pre-reset draft exactly as it was.
    expect(window.sessionStorage.getItem(ONBOARDING_DRAFT_KEY)).not.toBeNull();
    expect(window.localStorage.getItem(ONBOARDING_DRAFT_RESET_KEY)).toBe(
      draftEpochBefore,
    );

    removeSpy.mockRestore();

    // Also verify persistenceBlocked: true is preserved on removeItem failure
    window.localStorage.setItem(STORAGE_KEY, "{corrupt-json");
    const blockedHook = renderHook(() => useWardrobeStore());
    expect(blockedHook.result.current.persistenceBlocked).toBe(true);
    const stateBeforeBlockedReset = structuredClone(
      blockedHook.result.current.state,
    );

    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => {
      throw new Error("PermissionDenied");
    });

    let blockedResetResult:
      | ReturnType<typeof blockedHook.result.current.resetAllData>
      | undefined;
    act(() => {
      blockedResetResult = blockedHook.result.current.resetAllData();
    });

    expect(blockedResetResult?.ok).toBe(false);
    if (blockedResetResult && !blockedResetResult.ok) {
      expect(blockedResetResult.error).toContain("PermissionDenied");
    }
    expect(blockedHook.result.current.storageError).toContain(
      "PermissionDenied",
    );
    expect(blockedHook.result.current.persistenceBlocked).toBe(true);
    expect(blockedHook.result.current.state).toEqual(stateBeforeBlockedReset);
  });

  it("preserves the current saved wardrobe if removing LEGACY_STORAGE_KEY fails", () => {
    const currentState = makeSampleState();
    const legacyState: AppState = {
      ...createDefaultState("mid-warm"),
      seeded: true,
      items: [],
    };
    const currentJson = exportStateJson(currentState);
    const legacyJson = exportStateJson(legacyState);
    window.localStorage.setItem(STORAGE_KEY, currentJson);
    window.localStorage.setItem(LEGACY_STORAGE_KEY, legacyJson);

    const { result } = renderHook(() => useWardrobeStore());
    const originalRemoveItem = Storage.prototype.removeItem;
    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(function (
      this: Storage,
      key: string,
    ) {
      if (key === LEGACY_STORAGE_KEY) {
        throw new Error("LegacyRemoveFailed");
      }
      originalRemoveItem.call(this, key);
    });

    let resetResult: ReturnType<typeof result.current.resetAllData> | undefined;
    act(() => {
      resetResult = result.current.resetAllData();
    });

    expect(resetResult?.ok).toBe(false);
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(currentJson);
    expect(window.localStorage.getItem(LEGACY_STORAGE_KEY)).toBe(legacyJson);
    expect(loadAppState()).toEqual({
      state: currentState,
      storageError: null,
    });
  });

  it("prevents a stale tab or hook from restoring the cleared wardrobe after reset, while allowing fresh onboarding afterward", () => {
    const initialState = makeSampleState();
    window.localStorage.setItem(STORAGE_KEY, exportStateJson(initialState));

    const tabA = renderHook(() => useWardrobeStore());
    const tabB = renderHook(() => useWardrobeStore());

    expect(tabA.result.current.state.items).toHaveLength(
      initialState.items.length,
    );
    expect(tabB.result.current.state.items).toHaveLength(
      initialState.items.length,
    );

    act(() => {
      tabA.result.current.resetAllData();
    });
    expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();

    // Stale tabB mutates before observing a storage event; must not restore old data.
    const firstItemId = initialState.items[0]?.id;
    expect(firstItemId).toBeDefined();
    if (firstItemId) {
      act(() => {
        tabB.result.current.setItemStatus(firstItemId, "Owned");
      });
    }
    expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();
    expect(tabB.result.current.state).toEqual(createDefaultState());

    // Once tabB has observed the reset, it can persist a fresh wardrobe.
    act(() => {
      tabB.result.current.loadStarterCapsule("mid-cool");
    });
    expect(tabB.result.current.state.seeded).toBe(true);
    expect(window.localStorage.getItem(STORAGE_KEY)).not.toBeNull();

    // Cross-tab storage event on an idle tab also resets it.
    act(() => {
      window.localStorage.removeItem(STORAGE_KEY);
      window.dispatchEvent(
        new StorageEvent("storage", {
          key: STORAGE_KEY,
          newValue: null,
        }),
      );
    });
    expect(tabB.result.current.state).toEqual(createDefaultState());
  });

  it("prevents separate JS realms (tabs) from restoring cleared legacy-only or re-seeded wardrobes", async () => {
    // Case A: Both realms load only LEGACY_STORAGE_KEY; realm A resets; realm B mutates.
    const v1Raw = readStorageFixture("v1-legacy-palette.json");
    window.localStorage.setItem(LEGACY_STORAGE_KEY, v1Raw);

    vi.resetModules();
    const realmAModule = await import("@/hooks/useWardrobeStore");
    vi.resetModules();
    const realmBModule = await import("@/hooks/useWardrobeStore");

    const realmA = renderHook(() => realmAModule.useWardrobeStore());
    const realmB = renderHook(() => realmBModule.useWardrobeStore());
    expect(realmB.result.current.state.items.length).toBeGreaterThan(0);

    act(() => {
      realmA.result.current.resetAllData();
    });
    expect(window.localStorage.getItem(LEGACY_STORAGE_KEY)).toBeNull();

    const legacyItemId = realmB.result.current.state.items[0]?.id;
    expect(legacyItemId).toBeDefined();
    if (legacyItemId) {
      act(() => {
        realmB.result.current.setItemStatus(legacyItemId, "Owned");
      });
    }
    expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();
    expect(realmB.result.current.state).toEqual(createDefaultState());

    // Case B: Realm A resets AND immediately saves a fresh wardrobe before Realm B observes any storage event.
    window.localStorage.clear();
    const initialState = makeSampleState();
    window.localStorage.setItem(STORAGE_KEY, exportStateJson(initialState));

    vi.resetModules();
    const realmA2Module = await import("@/hooks/useWardrobeStore");
    vi.resetModules();
    const realmB2Module = await import("@/hooks/useWardrobeStore");

    const realmA2 = renderHook(() => realmA2Module.useWardrobeStore());
    const realmB2 = renderHook(() => realmB2Module.useWardrobeStore());

    act(() => {
      realmA2.result.current.resetAllData();
    });
    act(() => {
      realmA2.result.current.loadStarterCapsule("mid-warm");
    });
    const freshPersisted = window.localStorage.getItem(STORAGE_KEY);
    expect(freshPersisted).toContain("mid-warm");

    const oldItemId = initialState.items[0]?.id;
    expect(oldItemId).toBeDefined();
    if (oldItemId) {
      act(() => {
        realmB2.result.current.setItemStatus(oldItemId, "Owned");
      });
    }
    // Realm B2 must not overwrite Realm A2's fresh wardrobe
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(freshPersisted);
    expect(realmB2.result.current.state).toEqual(createDefaultState());

    // Case C: Interleaved reset between Realm B3's pre-check and its setItem write.
    window.localStorage.clear();
    window.localStorage.setItem(STORAGE_KEY, exportStateJson(initialState));

    vi.resetModules();
    const realmA3Module = await import("@/hooks/useWardrobeStore");
    vi.resetModules();
    const realmB3Module = await import("@/hooks/useWardrobeStore");

    const realmA3 = renderHook(() => realmA3Module.useWardrobeStore());
    const realmB3 = renderHook(() => realmB3Module.useWardrobeStore());

    const originalSetItem = Storage.prototype.setItem;
    let interleavedReset = false;
    const setItemSpy = vi
      .spyOn(Storage.prototype, "setItem")
      .mockImplementation(function (this: Storage, key: string, value: string) {
        if (key === STORAGE_KEY && !interleavedReset) {
          interleavedReset = true;
          // Simulate Realm A3 completing a reset after Realm B3 passed its pre-check
          // and right before Realm B3's setItem executes.
          setItemSpy.mockRestore();
          realmA3.result.current.resetAllData();
        }
        originalSetItem.call(this, key, value);
      });

    if (oldItemId) {
      act(() => {
        realmB3.result.current.setItemStatus(oldItemId, "Owned");
      });
    }
    expect(interleavedReset).toBe(true);
    expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();
    expect(realmB3.result.current.state).toEqual(createDefaultState());

    // Case D: Pause between Realm A4's generation bump and key removal; Realm B4 mutates during that pause.
    window.localStorage.clear();
    window.localStorage.setItem(STORAGE_KEY, exportStateJson(initialState));

    vi.resetModules();
    const realmA4Module = await import("@/hooks/useWardrobeStore");
    vi.resetModules();
    const realmB4Module = await import("@/hooks/useWardrobeStore");

    const realmA4 = renderHook(() => realmA4Module.useWardrobeStore());
    const realmB4 = renderHook(() => realmB4Module.useWardrobeStore());

    const origRemoveItem = Storage.prototype.removeItem;
    let pausedBeforeKeyRemoval = false;
    const removeSpy = vi
      .spyOn(Storage.prototype, "removeItem")
      .mockImplementation(function (this: Storage, key: string) {
        if (key === STORAGE_KEY && !pausedBeforeKeyRemoval) {
          pausedBeforeKeyRemoval = true;
          removeSpy.mockRestore();
          if (oldItemId) {
            realmB4.result.current.setItemStatus(oldItemId, "Owned");
          }
        }
        origRemoveItem.call(this, key);
      });

    act(() => {
      realmA4.result.current.resetAllData();
    });
    expect(pausedBeforeKeyRemoval).toBe(true);
    expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();
    expect(realmB4.result.current.state).toEqual(createDefaultState());

    // Also verify RESET_GENERATION_KEY is restored if clearSavedAppState fails.
    window.localStorage.clear();
    window.localStorage.setItem(STORAGE_KEY, exportStateJson(initialState));
    window.localStorage.setItem(RESET_GENERATION_KEY, "gen-before-fail");
    vi.resetModules();
    const failRealmModule = await import("@/hooks/useWardrobeStore");
    const failRealm = renderHook(() => failRealmModule.useWardrobeStore());
    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => {
      throw new Error("RemoveFailedAfterBump");
    });
    act(() => {
      const failRes = failRealm.result.current.resetAllData();
      expect(failRes.ok).toBe(false);
    });
    expect(window.localStorage.getItem(RESET_GENERATION_KEY)).toBe(
      "gen-before-fail",
    );
    vi.restoreAllMocks();

    // Case E: Fresh wardrobe written by Realm A5 between Realm B5's stale write and its post-write cleanup.
    window.localStorage.clear();
    window.localStorage.setItem(STORAGE_KEY, exportStateJson(initialState));

    vi.resetModules();
    const realmA5Module = await import("@/hooks/useWardrobeStore");
    vi.resetModules();
    const realmB5Module = await import("@/hooks/useWardrobeStore");

    const realmA5 = renderHook(() => realmA5Module.useWardrobeStore());
    const realmB5 = renderHook(() => realmB5Module.useWardrobeStore());

    const origSetItem5 = Storage.prototype.setItem;
    let wroteFreshAfterStaleSet = false;
    const setItemSpy5 = vi
      .spyOn(Storage.prototype, "setItem")
      .mockImplementation(function (this: Storage, key: string, value: string) {
        origSetItem5.call(this, key, value);
        if (key === STORAGE_KEY && !wroteFreshAfterStaleSet) {
          wroteFreshAfterStaleSet = true;
          setItemSpy5.mockRestore();
          realmA5.result.current.resetAllData();
          // Persist fresh wardrobe synchronously via saveAppState or loadStarterCapsule
          realmA5.result.current.loadStarterCapsule("mid-warm");
        }
      });

    if (oldItemId) {
      act(() => {
        realmB5.result.current.setItemStatus(oldItemId, "Owned");
      });
    }
    expect(wroteFreshAfterStaleSet).toBe(true);
    expect(window.localStorage.getItem(STORAGE_KEY)).toContain("mid-warm");
    expect(realmB5.result.current.state).toEqual(createDefaultState());
  });
});

describe("storage fixtures", () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  it("migrates and loads v1-legacy-palette.json without overwriting localStorage", () => {
    const raw = readStorageFixture("v1-legacy-palette.json");
    const parsed: unknown = JSON.parse(raw);

    const migrated = migrateAppState(parsed);
    expect(migrated.ok).toBe(true);
    if (migrated.ok) {
      expect(migrated.fromVersion).toBe(1);
      expect(migrated.toVersion).toBe(SCHEMA_VERSION);
      expect(migrated.migrated).toBe(true);
      const validated = validateAppState(migrated.data);
      expect(validated.ok).toBe(true);
      if (validated.ok) {
        expect(validated.state.schemaVersion).toBe(13);
        expect(validated.state.profile.activePaletteId).toBe("mid-cool");
        expect(validated.state.profile.wardrobeTrack).toBe("menswear");
        expect(validated.state.profile.searchEngine).toBe(
          DEFAULT_SEARCH_ENGINE,
        );
        expect("colorAppetite" in validated.state.profile).toBe(false);
        expect(validated.state.profile.sizingNotes).toBe(
          "Tops: M, Bottoms: 32x30",
        );
        expect(validated.state.profile.legacySockNotes).toBe(
          "Charcoal wool crew socks",
        );
        expect("sockRules" in validated.state.profile).toBe(false);
        expect(validated.state.profile.customRules).toBe("No logos");
      }
    }

    const imported = importStateJson(raw);
    expect(imported.ok).toBe(true);
    if (imported.ok) {
      expect(imported.state.schemaVersion).toBe(SCHEMA_VERSION);
      expect(imported.state.items).toHaveLength(2);
      expect(imported.state.profile.activePaletteId).toBe("mid-cool");
      expect("colorAppetite" in imported.state.profile).toBe(false);
    }

    window.localStorage.setItem(STORAGE_KEY, raw);
    const loaded = loadAppState();
    expect(loaded.storageError).toBeNull();
    expect(loaded.state.schemaVersion).toBe(SCHEMA_VERSION);
    expect(loaded.state.profile.activePaletteId).toBe("mid-cool");
    if (imported.ok) {
      expect(loaded.state).toEqual(imported.state);
    }
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(raw);
  });

  it("loads and migrates a v1 wardrobe stored only under LEGACY_STORAGE_KEY without overwriting it, and prefers STORAGE_KEY when both exist", () => {
    const raw = readStorageFixture("v1-legacy-palette.json");
    window.localStorage.setItem(LEGACY_STORAGE_KEY, raw);

    const loadedFromLegacy = loadAppState();
    expect(loadedFromLegacy.storageError).toBeNull();
    expect(loadedFromLegacy.state.schemaVersion).toBe(SCHEMA_VERSION);
    expect(loadedFromLegacy.state.items).toHaveLength(2);
    expect(loadedFromLegacy.state.profile.activePaletteId).toBe("mid-cool");
    expect(window.localStorage.getItem(LEGACY_STORAGE_KEY)).toBe(raw);
    expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();

    // Once saved to STORAGE_KEY, STORAGE_KEY takes precedence over LEGACY_STORAGE_KEY
    const newerState = makeSampleState({
      profile: {
        ...makeSampleState().profile,
        activePaletteId: "deep-warm",
      },
    });
    expect(saveAppState(newerState)).toEqual({ ok: true });
    const loadedFromPrimary = loadAppState();
    expect(loadedFromPrimary.storageError).toBeNull();
    expect(loadedFromPrimary.state).toEqual(newerState);

    // Corrupt primary STORAGE_KEY is preserved and never silently falls back to LEGACY_STORAGE_KEY
    window.localStorage.setItem(STORAGE_KEY, "{corrupt-primary");
    const loadedCorruptPrimary = loadAppState();
    expect(loadedCorruptPrimary.storageError).not.toBeNull();
    expect(loadedCorruptPrimary.storageError).toContain("corrupted");
    expect(loadedCorruptPrimary.state).toEqual(createDefaultState());
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe("{corrupt-primary");
    expect(window.localStorage.getItem(LEGACY_STORAGE_KEY)).toBe(raw);

    // clearSavedAppState clears both STORAGE_KEY and LEGACY_STORAGE_KEY
    expect(clearSavedAppState()).toEqual({ ok: true });
    expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();
    expect(window.localStorage.getItem(LEGACY_STORAGE_KEY)).toBeNull();
  });

  it("preserves corrupt LEGACY_STORAGE_KEY on load and clears it when discardPreservedStorage runs", () => {
    const corruptLegacy = "{corrupt-v1";
    window.localStorage.setItem(LEGACY_STORAGE_KEY, corruptLegacy);

    const { result } = renderHook(() => useWardrobeStore());
    expect(result.current.persistenceBlocked).toBe(true);
    expect(result.current.storageError).toContain("corrupted");
    expect(window.localStorage.getItem(LEGACY_STORAGE_KEY)).toBe(corruptLegacy);
    window.sessionStorage.setItem(
      ONBOARDING_DRAFT_KEY,
      JSON.stringify({ step: "routine" }),
    );
    const draftEpochBefore = window.localStorage.getItem(
      ONBOARDING_DRAFT_RESET_KEY,
    );

    act(() => {
      result.current.discardPreservedStorage();
    });
    expect(result.current.persistenceBlocked).toBe(false);
    expect(result.current.storageError).toBeNull();
    expect(window.localStorage.getItem(LEGACY_STORAGE_KEY)).toBeNull();
    expect(window.sessionStorage.getItem(ONBOARDING_DRAFT_KEY)).toBeNull();
    expect(window.localStorage.getItem(ONBOARDING_DRAFT_RESET_KEY)).not.toBe(
      draftEpochBefore,
    );
  });

  it("migrates and loads v1-legacy-monochrome.json to crisp-cool with minimal colorAppetite", () => {
    const raw = readStorageFixture("v1-legacy-monochrome.json");
    const parsed: unknown = JSON.parse(raw);

    const migrated = migrateAppState(parsed);
    expect(migrated.ok).toBe(true);
    if (migrated.ok) {
      expect(migrated.fromVersion).toBe(1);
      expect(migrated.toVersion).toBe(SCHEMA_VERSION);
      expect(migrated.migrated).toBe(true);
      const validated = validateAppState(migrated.data);
      expect(validated.ok).toBe(true);
      if (validated.ok) {
        expect(validated.state.profile.activePaletteId).toBe("crisp-cool");
        expect(validated.state.profile.colorAppetite).toBe("minimal");
      }
    }

    const imported = importStateJson(raw);
    expect(imported.ok).toBe(true);
    if (imported.ok) {
      expect(imported.state.schemaVersion).toBe(SCHEMA_VERSION);
      expect(imported.state.items).toHaveLength(1);
      expect(imported.state.profile.activePaletteId).toBe("crisp-cool");
      expect(imported.state.profile.colorAppetite).toBe("minimal");
    }

    window.localStorage.setItem(STORAGE_KEY, raw);
    const loaded = loadAppState();
    expect(loaded.storageError).toBeNull();
    if (imported.ok) {
      expect(loaded.state).toEqual(imported.state);
    }
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(raw);
  });

  it("migrates and loads v1-modern-full.json preserving paletteGuideAnswers and starterRoutine", () => {
    const raw = readStorageFixture("v1-modern-full.json");
    const parsed: unknown = JSON.parse(raw);

    const migrated = migrateAppState(parsed);
    expect(migrated.ok).toBe(true);
    if (migrated.ok) {
      expect(migrated.fromVersion).toBe(1);
      expect(migrated.toVersion).toBe(SCHEMA_VERSION);
      expect(migrated.migrated).toBe(true);
      const validated = validateAppState(migrated.data);
      expect(validated.ok).toBe(true);
    }

    const imported = importStateJson(raw);
    expect(imported.ok).toBe(true);
    if (imported.ok) {
      expect(imported.state.schemaVersion).toBe(SCHEMA_VERSION);
      expect(imported.state.items).toHaveLength(2);
      expect(imported.state.profile.activePaletteId).toBe("deep-warm");
      expect(imported.state.profile.colorAppetite).toBe("rich");
      expect(imported.state.profile.paletteGuideAnswers).toEqual({
        skinDepth: "deep",
        hairColor: "dark-black",
        eyeColor: "dark-brown",
        undertone: "warm",
        blackWhiteTest: "sharp",
        colorAppetite: "rich",
      });
      expect(imported.state.profile.starterRoutine).toEqual({
        coverage: {
          lounge: "1-2-days",
          everyday: "3-5-days",
          "smart-casual": "1-2-days",
          "business-casual": "never",
          formal: "never",
        },
        climate: "four-season",
      });
      expect(imported.state.profile.sizingNotes).toBe("42R");
      expect(imported.state.profile.legacySockNotes).toBe("Dark brown");
      expect(imported.state.profile.customRules).toBe("Natural fibers");
    }

    window.localStorage.setItem(STORAGE_KEY, raw);
    const loaded = loadAppState();
    expect(loaded.storageError).toBeNull();
    if (imported.ok) {
      expect(loaded.state).toEqual(imported.state);
    }
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(raw);
  });

  it("migrates and loads v2-current.json to v13 without overwriting localStorage", () => {
    const raw = readStorageFixture("v2-current.json");
    const parsed: unknown = JSON.parse(raw);

    const migrated = migrateAppState(parsed);
    expect(migrated.ok).toBe(true);
    if (migrated.ok) {
      expect(migrated.fromVersion).toBe(2);
      expect(migrated.toVersion).toBe(SCHEMA_VERSION);
      expect(migrated.migrated).toBe(true);
      const validated = validateAppState(migrated.data);
      expect(validated.ok).toBe(true);
      if (validated.ok) {
        expect(validated.state.schemaVersion).toBe(13);
        expect(validated.state.profile.activePaletteId).toBe("mid-cool");
        expect(validated.state.profile.wardrobeTrack).toBe("menswear");
        expect(validated.state.profile.searchEngine).toBe(
          DEFAULT_SEARCH_ENGINE,
        );
        expect(validated.state.profile.colorAppetite).toBe("balanced");
        expect("paletteVibrancy" in validated.state.profile).toBe(false);
        expect("paletteHarmony" in validated.state.profile).toBe(false);
        expect("sockRules" in validated.state.profile).toBe(false);
        expect("legacySockNotes" in validated.state.profile).toBe(false);
      }
    }

    const expectedV13 =
      isRecord(parsed) && isRecord(parsed.profile)
        ? {
            ...parsed,
            schemaVersion: 13,
            items: expectedV12Items(parsed.items),
            profile: {
              ...expectedV8Profile(parsed.profile),
              wardrobeTrack: "menswear",
              searchEngine: DEFAULT_SEARCH_ENGINE,
            },
          }
        : parsed;

    const imported = importStateJson(raw);
    expect(imported.ok).toBe(true);
    if (imported.ok) {
      expect(imported.state).toEqual(expectedV13);
    }

    window.localStorage.setItem(STORAGE_KEY, raw);
    const loaded = loadAppState();
    expect(loaded.storageError).toBeNull();
    expect(loaded.state).toEqual(expectedV13);
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(raw);
  });

  it("migrates and loads v3-palette-tuning.json to v13 with migrated: true and no localStorage rewrite", () => {
    const raw = readStorageFixture("v3-palette-tuning.json");
    const parsed: unknown = JSON.parse(raw);
    const expectedV13 =
      isRecord(parsed) && isRecord(parsed.profile)
        ? {
            ...parsed,
            schemaVersion: 13,
            items: expectedV12Items(parsed.items),
            profile: {
              ...expectedV8Profile(parsed.profile),
              wardrobeTrack: "menswear",
              searchEngine: DEFAULT_SEARCH_ENGINE,
            },
          }
        : parsed;
    // Issue #109 hygiene: sockRules never survives v8 — the migration deletes
    // the key even when the v7 text was empty, so the raw migrated payload
    // matches the validated shape above.
    const expectedMigratedV13 = expectedV13;

    const migrated = migrateAppState(parsed);
    expect(migrated).toEqual({
      ok: true,
      fromVersion: 3,
      toVersion: 13,
      migrated: true,
      data: expectedMigratedV13,
    });

    const imported = importStateJson(raw);
    expect(imported.ok).toBe(true);
    if (imported.ok) {
      expect(imported.state).toEqual(expectedV13);
      expect(imported.state.schemaVersion).toBe(13);
      expect(imported.state.profile.paletteVibrancy).toBe("vivid");
      expect(imported.state.profile.paletteHarmony).toBe("contrast");
      expect(imported.state.profile.wardrobeTrack).toBe("menswear");
      expect(imported.state.profile.searchEngine).toBe(DEFAULT_SEARCH_ENGINE);

      const reImported = importStateJson(exportStateJson(imported.state));
      expect(reImported).toEqual({ ok: true, state: imported.state });

      expect(saveAppState(imported.state)).toEqual({ ok: true });
      expect(loadAppState()).toEqual({
        state: imported.state,
        storageError: null,
      });
    }

    window.localStorage.setItem(STORAGE_KEY, raw);
    const loaded = loadAppState();
    expect(loaded.storageError).toBeNull();
    expect(loaded.state).toEqual(expectedV13);
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(raw);
  });

  it("migrates and loads v4-formalwear.json to v13 with migrated: true, wardrobeTrack: menswear, and no localStorage rewrite", () => {
    const raw = readStorageFixture("v4-formalwear.json");
    const parsed: unknown = JSON.parse(raw);
    const expectedV13 =
      isRecord(parsed) && isRecord(parsed.profile)
        ? {
            ...parsed,
            schemaVersion: 13,
            items: expectedV12Items(parsed.items),
            profile: {
              ...expectedV8Profile(parsed.profile),
              wardrobeTrack: "menswear",
              searchEngine: DEFAULT_SEARCH_ENGINE,
            },
          }
        : parsed;

    const migrated = migrateAppState(parsed);
    expect(migrated).toEqual({
      ok: true,
      fromVersion: 4,
      toVersion: 13,
      migrated: true,
      data: expectedV13,
    });

    const imported = importStateJson(raw);
    expect(imported.ok).toBe(true);
    if (imported.ok) {
      expect(imported.state).toEqual(expectedV13);
      expect(imported.state.schemaVersion).toBe(13);
      expect(imported.state.profile.wardrobeTrack).toBe("menswear");
      expect(imported.state.profile.searchEngine).toBe(DEFAULT_SEARCH_ENGINE);
      expect(imported.state.profile.legacySockNotes).toBe(
        "Over-the-calf charcoal merino dress socks",
      );
      expect("sockRules" in imported.state.profile).toBe(false);
      expect(imported.state.items.map((item) => item.garmentType)).toEqual([
        "suit",
        "dress-shirt",
        "oxfords",
        "tie",
        "pocket-square",
      ]);
      expect(imported.state.profile.starterRoutine?.coverage.formal).toBe(
        "rarely",
      );

      const reImported = importStateJson(exportStateJson(imported.state));
      expect(reImported).toEqual({ ok: true, state: imported.state });

      expect(saveAppState(imported.state)).toEqual({ ok: true });
      expect(loadAppState()).toEqual({
        state: imported.state,
        storageError: null,
      });
    }

    window.localStorage.setItem(STORAGE_KEY, raw);
    const loaded = loadAppState();
    expect(loaded.storageError).toBeNull();
    expect(loaded.state).toEqual(expectedV13);
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(raw);
  });

  it("migrates and loads v5-wardrobe-tracks.json to v13 with migrated: true, searchEngine: duckduckgo, and no localStorage rewrite", () => {
    const raw = readStorageFixture("v5-wardrobe-tracks.json");
    const parsed: unknown = JSON.parse(raw);
    const expectedV13 =
      isRecord(parsed) && isRecord(parsed.profile)
        ? {
            ...parsed,
            schemaVersion: 13,
            items: expectedV12Items(parsed.items),
            profile: {
              ...expectedV8Profile(parsed.profile),
              searchEngine: DEFAULT_SEARCH_ENGINE,
            },
          }
        : parsed;

    const migrated = migrateAppState(parsed);
    expect(migrated).toEqual({
      ok: true,
      fromVersion: 5,
      toVersion: 13,
      migrated: true,
      data: expectedV13,
    });

    const imported = importStateJson(raw);
    expect(imported.ok).toBe(true);
    if (imported.ok) {
      expect(imported.state).toEqual(expectedV13);
      expect(imported.state.schemaVersion).toBe(13);
      expect(imported.state.profile.wardrobeTrack).toBe("womenswear");
      expect(imported.state.profile.searchEngine).toBe(DEFAULT_SEARCH_ENGINE);
      expect(imported.state.profile.legacySockNotes).toBe(
        "No-show liners for flats, sheer black tights in winter",
      );
      expect("sockRules" in imported.state.profile).toBe(false);
      expect(imported.state.items.map((item) => item.garmentType)).toEqual([
        "work-dress",
        "blouse",
        "midi-skirt",
        "flats",
        "tote",
      ]);
      expect(
        imported.state.profile.categorySizes?.["Dresses & One-Pieces"],
      ).toBe("S / 4-6");

      const reImported = importStateJson(exportStateJson(imported.state));
      expect(reImported).toEqual({ ok: true, state: imported.state });

      expect(saveAppState(imported.state)).toEqual({ ok: true });
      expect(loadAppState()).toEqual({
        state: imported.state,
        storageError: null,
      });
    }

    window.localStorage.setItem(STORAGE_KEY, raw);
    const loaded = loadAppState();
    expect(loaded.storageError).toBeNull();
    expect(loaded.state).toEqual(expectedV13);
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(raw);
  });

  it("migrates v6-search-engine.json to v13 with migrated: true, remaps ocbd to button-down, preserves item fields, adds no colorEdited key, and no localStorage rewrite", () => {
    const raw = readStorageFixture("v6-search-engine.json");
    const parsed: unknown = JSON.parse(raw);
    const expectedV13 = isRecord(parsed)
      ? {
          ...parsed,
          schemaVersion: 13,
          items: expectedV12Items(parsed.items),
          profile: isRecord(parsed.profile)
            ? expectedV8Profile(parsed.profile)
            : parsed.profile,
        }
      : parsed;

    const migrated = migrateAppState(parsed);
    expect(migrated).toEqual({
      ok: true,
      fromVersion: 6,
      toVersion: 13,
      migrated: true,
      data: expectedV13,
    });

    const imported = importStateJson(raw);
    expect(imported.ok).toBe(true);
    if (imported.ok) {
      expect(imported.state).toEqual(expectedV13);
      expect(imported.state.schemaVersion).toBe(13);
      expect(imported.state.profile.wardrobeTrack).toBe("menswear");
      expect(imported.state.profile.searchEngine).toBe("google");
      expect(imported.state.profile.legacySockNotes).toBe(
        "Charcoal merino crew socks",
      );
      expect("sockRules" in imported.state.profile).toBe(false);
      expect(imported.state.items.map((item) => item.garmentType)).toEqual([
        "jeans",
        "button-down",
        "boots",
        "sweater",
      ]);
      // Tolerant v6 -> v7 migration never adds color provenance.
      for (const item of imported.state.items) {
        expect("colorEdited" in item).toBe(false);
      }

      const reImported = importStateJson(exportStateJson(imported.state));
      expect(reImported).toEqual({ ok: true, state: imported.state });

      expect(saveAppState(imported.state)).toEqual({ ok: true });
      expect(loadAppState()).toEqual({
        state: imported.state,
        storageError: null,
      });
    }

    // loadAppState stays read-only on migration: the stored v6 payload is
    // preserved verbatim even though the migrated in-memory state is v12.
    window.localStorage.setItem(STORAGE_KEY, raw);
    const loaded = loadAppState();
    expect(loaded.storageError).toBeNull();
    expect(loaded.state).toEqual(expectedV13);
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(raw);
  });

  it("migrates v7-color-provenance.json to v13 with migrated: true, remaps ocbd to button-down, moves sockRules to legacySockNotes, and preserves colorEdited provenance", () => {
    const raw = readStorageFixture("v7-color-provenance.json");
    const parsed: unknown = JSON.parse(raw);
    const expectedV13 =
      isRecord(parsed) && isRecord(parsed.profile)
        ? {
            ...parsed,
            schemaVersion: 13,
            items: expectedV12Items(parsed.items),
            profile: expectedV8Profile(parsed.profile),
          }
        : parsed;

    const migrated = migrateAppState(parsed);
    expect(migrated).toEqual({
      ok: true,
      fromVersion: 7,
      toVersion: 13,
      migrated: true,
      data: expectedV13,
    });

    const imported = importStateJson(raw);
    expect(imported.ok).toBe(true);
    if (imported.ok) {
      expect(imported.state).toEqual(expectedV13);
      expect(imported.state.schemaVersion).toBe(13);
      expect(imported.state.profile.legacySockNotes).toBe(
        "Charcoal merino crew socks",
      );
      expect("sockRules" in imported.state.profile).toBe(false);
      expect(imported.state.items.map((item) => item.id)).toEqual([
        "v7-provenance-jeans",
        "v7-provenance-ocbd",
        "v7-provenance-boots",
        "v7-provenance-sweater",
      ]);
      expect(imported.state.items[0]?.colorEdited).toBe(true);
      for (const item of imported.state.items.slice(1)) {
        expect("colorEdited" in item).toBe(false);
      }

      // Round-trips through export/import without losing or inventing provenance.
      const reImported = importStateJson(exportStateJson(imported.state));
      expect(reImported).toEqual({ ok: true, state: imported.state });

      expect(saveAppState(imported.state)).toEqual({ ok: true });
      expect(loadAppState()).toEqual({
        state: imported.state,
        storageError: null,
      });
    }

    window.localStorage.setItem(STORAGE_KEY, raw);
    const loaded = loadAppState();
    expect(loaded.storageError).toBeNull();
    expect(loaded.state).toEqual(expectedV13);
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(raw);
  });

  it("migrates v7-sock-groups.json to v13 carrying sockRules into legacySockNotes without overwriting localStorage", () => {
    const raw = readStorageFixture("v7-sock-groups.json");
    const parsed: unknown = JSON.parse(raw);

    const migrated = migrateAppState(parsed);
    expect(migrated.ok).toBe(true);
    if (migrated.ok) {
      expect(migrated.fromVersion).toBe(7);
      expect(migrated.toVersion).toBe(13);
      expect(migrated.migrated).toBe(true);
      const validated = validateAppState(migrated.data);
      expect(validated.ok).toBe(true);
      if (validated.ok) {
        expect(validated.state.schemaVersion).toBe(13);
        expect("sockRules" in validated.state.profile).toBe(false);
        expect(validated.state.profile.legacySockNotes).toBe(
          "Charcoal/navy merino crew; no-show for sneakers",
        );
        // The belt fixture carries stray targetCount: 5 and notesEdited:
        // true (hand-edited legacy quirks the tolerant step strips), so
        // items compare equal to the source EXCEPT for those keys —
        // validated items are clean.
        const STRAY_BELT_KEYS = ["targetCount", "notesEdited"] as const;
        expect(validated.state.items).toEqual(
          (isRecord(parsed) && Array.isArray(parsed.items)
            ? parsed.items.map((item) =>
                isRecord(item)
                  ? Object.fromEntries(
                      Object.entries(item).filter(
                        ([key]) =>
                          !(
                            STRAY_BELT_KEYS.includes(
                              key as (typeof STRAY_BELT_KEYS)[number],
                            ) && item.garmentType === "belt"
                          ),
                      ),
                    )
                  : item,
              )
            : []) as typeof validated.state.items,
        );
        // And both stray keys are gone on the validated belt.
        const validatedBelt = validated.state.items.find(
          (item) => item.id === "v7-sock-belt",
        );
        expect("targetCount" in (validatedBelt ?? {})).toBe(false);
        expect("notesEdited" in (validatedBelt ?? {})).toBe(false);
        expect(validated.state.items.map((item) => item.id)).toEqual([
          "v7-sock-belt",
          "v7-sock-tee",
        ]);
      }
    }

    const imported = importStateJson(raw);
    expect(imported.ok).toBe(true);
    if (imported.ok) {
      expect(imported.state.schemaVersion).toBe(13);
      expect("sockRules" in imported.state.profile).toBe(false);
      expect(imported.state.profile.legacySockNotes).toBe(
        "Charcoal/navy merino crew; no-show for sneakers",
      );
    }

    window.localStorage.setItem(STORAGE_KEY, raw);
    const loaded = loadAppState();
    expect(loaded.storageError).toBeNull();
    expect(loaded.state.schemaVersion).toBe(13);
    expect("sockRules" in loaded.state.profile).toBe(false);
    expect(loaded.state.profile.legacySockNotes).toBe(
      "Charcoal/navy merino crew; no-show for sneakers",
    );
    if (imported.ok) {
      expect(loaded.state).toEqual(imported.state);
    }
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(raw);
  });

  it("migrates v8-sock-groups.json to v13 (migrated: true), remapping crew-socks to casual-dress-socks while preserving sock quantities", () => {
    const raw = readStorageFixture("v8-sock-groups.json");
    const parsed: unknown = JSON.parse(raw);
    const snapshot = structuredClone(parsed);

    // The v8→v9 step renames the sock taxonomy: the fixture's crew-socks
    // group (the thin, trouser-matched stack in v8 terms) becomes
    // casual-dress-socks. Everything else — counts, status, notes, title,
    // season — rides through untouched (stale-title precedent #103).
    const migrated = migrateAppState(parsed);
    expect(migrated.ok).toBe(true);
    if (migrated.ok) {
      expect(migrated.fromVersion).toBe(8);
      expect(migrated.toVersion).toBe(13);
      expect(migrated.migrated).toBe(true);
      expect(parsed).toEqual(snapshot);
      const validated = validateAppState(migrated.data);
      expect(validated.ok).toBe(true);
    }

    const imported = importStateJson(raw);
    expect(imported.ok).toBe(true);
    if (imported.ok) {
      expect(imported.state.schemaVersion).toBe(13);
      expect(imported.state).not.toEqual(parsed);

      const crewSock = imported.state.items.find(
        (item) => item.id === "v8-sock-crew",
      );
      expect(crewSock).toBeDefined();
      if (crewSock) {
        expect(crewSock.garmentType).toBe("casual-dress-socks");
        expect(crewSock.status).toBe("Need");
        expect(crewSock.ownedCount).toBe(2);
        expect(crewSock.targetCount).toBe(5);
        expect("targetEdited" in crewSock).toBe(false);
        expect(crewSock.title).toBe("Charcoal Merino Crew Socks");
        expect(crewSock.notes).toBe(
          "Merino blend crew socks for everyday rotation",
        );
        expect(crewSock.season).toBe("Year-Round");
      }

      const noShowSock = imported.state.items.find(
        (item) => item.id === "v8-sock-no-show",
      );
      expect(noShowSock).toBeDefined();
      if (noShowSock) {
        expect(noShowSock.garmentType).toBe("no-show-socks");
        expect(noShowSock.status).toBe("Owned");
        expect(noShowSock.ownedCount).toBe(1);
        expect(noShowSock.targetCount).toBe(1);
        expect(noShowSock.targetEdited).toBe(true);
      }

      const belt = imported.state.items.find(
        (item) => item.id === "v8-sock-belt",
      );
      expect(belt).toBeDefined();
      if (belt) {
        expect(belt.garmentType).toBe("belt");
        expect("ownedCount" in belt).toBe(false);
        expect("targetCount" in belt).toBe(false);
        expect("targetEdited" in belt).toBe(false);
      }

      expect("sockRules" in imported.state.profile).toBe(false);
      expect(imported.state.profile.legacySockNotes).toBe(
        "Charcoal/navy merino crew",
      );

      // Round-trips through export/import without losing quantities or the
      // remapped type.
      const reImported = importStateJson(exportStateJson(imported.state));
      expect(reImported).toEqual({ ok: true, state: imported.state });

      expect(saveAppState(imported.state)).toEqual({ ok: true });
      expect(loadAppState()).toEqual({
        state: imported.state,
        storageError: null,
      });
    }

    // loadAppState stays read-only on migration: the stored v8 payload is
    // preserved verbatim even though the migrated in-memory state is v13.
    window.localStorage.setItem(STORAGE_KEY, raw);
    const loaded = loadAppState();
    expect(loaded.storageError).toBeNull();
    if (imported.ok) {
      expect(loaded.state).toEqual(imported.state);
    }
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(raw);
  });

  it("migrates v9-sock-taxonomy.json (a frozen v8 input) to v13 with a single-pass sock rename", () => {
    const raw = readStorageFixture("v9-sock-taxonomy.json");
    const parsed: unknown = JSON.parse(raw);
    const snapshot = structuredClone(parsed);

    const migrated = migrateAppState(parsed);
    expect(migrated.ok).toBe(true);
    if (migrated.ok) {
      expect(migrated.fromVersion).toBe(8);
      expect(migrated.toVersion).toBe(13);
      expect(migrated.migrated).toBe(true);
      // The migration is pure: the frozen v8 input survives byte-for-byte.
      expect(parsed).toEqual(snapshot);

      const data = migrated.data;
      expect(isRecord(data)).toBe(true);
      if (isRecord(data)) {
        expect(data.schemaVersion).toBe(13);
        expect(Array.isArray(data.items)).toBe(true);
      }

      const items =
        isRecord(data) && Array.isArray(data.items) ? data.items : [];
      const byId = new Map(
        (items as readonly Record<string, unknown>[]).map((item) => [
          (item as Record<string, unknown>).id,
          item,
        ]),
      );

      // (a) v8 crew-socks -> casual-dress-socks, full quantity contract
      // preserved (Need, owned 0, target 5, targetEdited false).
      const crew = byId.get("v9-sock-crew");
      expect(crew).toMatchObject({
        garmentType: "casual-dress-socks",
        status: "Need",
        ownedCount: 0,
        targetCount: 5,
        targetEdited: false,
      });

      // (b) v8 lounge-socks -> crew-socks in the SAME pass — never
      // double-remapped to casual-dress-socks — with ownership flags
      // (ownedCount > 0, Owned status) surviving the rename.
      const lounge = byId.get("v9-sock-lounge");
      expect(lounge).toMatchObject({
        garmentType: "crew-socks",
        status: "Owned",
        ownedCount: 4,
        targetCount: 4,
      });
      expect(
        lounge && (lounge as Record<string, unknown>).garmentType,
      ).not.toBe("casual-dress-socks");

      // (c) The no-show control keeps its type untouched.
      const noShow = byId.get("v9-sock-no-show");
      expect(noShow).toMatchObject({
        garmentType: "no-show-socks",
        status: "Need",
        ownedCount: 1,
        targetCount: 3,
      });

      // (d) The non-sock item passes through without quantity keys.
      const belt = byId.get("v9-sock-belt");
      expect(belt).toMatchObject({ garmentType: "belt", status: "Owned" });
      expect(
        belt &&
          ["ownedCount", "targetCount", "targetEdited", "notesEdited"].every(
            (key) => !Object.hasOwn(belt as Record<string, unknown>, key),
          ),
      ).toBe(true);

      // Titles, notes, and seasons are never rewritten by the rename
      // (stale-title precedent #103; sync re-seasons untouched groups).
      expect(crew).toMatchObject({
        title: "Charcoal Crew Socks",
        notes: "Thin merino crew socks matched to trousers",
        season: "Year-Round",
      });
      expect(lounge).toMatchObject({
        title: "Light Gray Lounge Socks",
        notes: "Cozy cushioned house socks",
        season: "Cold",
      });

      // The migrated state is validator-clean under the v13 contract.
      const validated = validateAppState(migrated.data);
      expect(validated.ok).toBe(true);
    }

    const imported = importStateJson(raw);
    expect(imported.ok).toBe(true);
    if (imported.ok) {
      expect(imported.state.schemaVersion).toBe(13);
      expect(
        imported.state.items.find((item) => item.id === "v9-sock-crew")
          ?.garmentType,
      ).toBe("casual-dress-socks");
      expect(
        imported.state.items.find((item) => item.id === "v9-sock-lounge")
          ?.garmentType,
      ).toBe("crew-socks");
    }

    // loadAppState stays read-only: the raw v8 payload is preserved.
    window.localStorage.setItem(STORAGE_KEY, raw);
    const loaded = loadAppState();
    expect(loaded.storageError).toBeNull();
    if (imported.ok) {
      expect(loaded.state).toEqual(imported.state);
    }
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(raw);
  });
});

describe("migrations", () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  it("migrateAppState upgrades v1 to v13 without mutating caller input or nested profile", () => {
    const sample = makeSampleState();
    const v1Input = {
      schemaVersion: 1,
      seeded: sample.seeded,
      items: sample.items.map((item) => Object.freeze({ ...item })),
      profile: Object.freeze({
        ...sample.profile,
        activePaletteId: "monochrome",
      }),
    };
    Object.freeze(v1Input.items);
    Object.freeze(v1Input);

    const snapshot = structuredClone(v1Input);
    const result = migrateAppState(v1Input);

    expect(v1Input).toEqual(snapshot);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.fromVersion).toBe(1);
      expect(result.toVersion).toBe(13);
      expect(result.migrated).toBe(true);
      expect(result.data).not.toBe(v1Input);
      expect(isRecord(result.data)).toBe(true);
      if (isRecord(result.data)) {
        expect(result.data.schemaVersion).toBe(13);
        expect(result.data.profile).not.toBe(v1Input.profile);
        expect(isRecord(result.data.profile)).toBe(true);
        if (isRecord(result.data.profile)) {
          expect(result.data.profile.activePaletteId).toBe("crisp-cool");
          expect(result.data.profile.colorAppetite).toBe("minimal");
          expect(result.data.profile.wardrobeTrack).toBe("menswear");
          expect(result.data.profile.searchEngine).toBe(DEFAULT_SEARCH_ENGINE);
        }
      }
    }
  });

  it("migrateAppState upgrades v2 to v13 without mutating caller input and preserves existing fields", () => {
    const sample = makeSampleState();
    const v2Input = Object.freeze({
      schemaVersion: 2,
      seeded: sample.seeded,
      items: Object.freeze(
        sample.items.map((item) => Object.freeze({ ...item })),
      ),
      profile: Object.freeze({
        ...sample.profile,
        colorAppetite: "rich",
      }),
    });

    const snapshot = structuredClone(v2Input);
    const result = migrateAppState(v2Input);

    expect(v2Input).toEqual(snapshot);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.fromVersion).toBe(2);
      expect(result.toVersion).toBe(13);
      expect(result.migrated).toBe(true);
      expect(result.data).not.toBe(v2Input);
      expect(result.data).toEqual({
        ...snapshot,
        schemaVersion: 13,
        profile: {
          ...snapshot.profile,
          wardrobeTrack: "menswear",
          searchEngine: DEFAULT_SEARCH_ENGINE,
        },
      });
    }
  });

  it("migrateV3ToV4 backfills formal: never when missing, preserves explicit formal, does not invent starterRoutine, and leaves invalid formal for validation rejection", () => {
    const sample = makeSampleState();

    // 1. Backfills formal: "never" when missing from starterRoutine.coverage without mutating input
    const v3MissingFormal = Object.freeze({
      schemaVersion: 3,
      seeded: sample.seeded,
      items: Object.freeze(
        sample.items.map((item) => Object.freeze({ ...item })),
      ),
      profile: Object.freeze({
        ...sample.profile,
        starterRoutine: Object.freeze({
          coverage: Object.freeze({
            lounge: "1-2-days",
            everyday: "3-5-days",
            "smart-casual": "1-2-days",
            "business-casual": "never",
          }),
          climate: "four-season",
        }),
      }),
    });
    const missingSnapshot = structuredClone(v3MissingFormal);
    const expectedV4FromMissingFormal = {
      ...missingSnapshot,
      schemaVersion: 4,
      profile: {
        ...missingSnapshot.profile,
        starterRoutine: {
          ...missingSnapshot.profile.starterRoutine,
          coverage: {
            ...missingSnapshot.profile.starterRoutine.coverage,
            formal: "never",
          },
        },
      },
    };
    const expectedV13FromMissingFormal = {
      ...expectedV4FromMissingFormal,
      schemaVersion: 13,
      profile: {
        ...expectedV4FromMissingFormal.profile,
        wardrobeTrack: "menswear",
        searchEngine: DEFAULT_SEARCH_ENGINE,
      },
    };
    const backfilled = migrateV3ToV4(v3MissingFormal);
    expect(v3MissingFormal).toEqual(missingSnapshot);
    expect(backfilled).toEqual({
      ok: true,
      state: expectedV4FromMissingFormal,
    });

    const pipelined = migrateAppState(v3MissingFormal);
    expect(pipelined).toEqual({
      ok: true,
      fromVersion: 3,
      toVersion: 13,
      migrated: true,
      data: expectedV13FromMissingFormal,
    });
    if (pipelined.ok) {
      expect(validateAppState(pipelined.data).ok).toBe(true);
    }

    const rawMissingFormal = JSON.stringify(v3MissingFormal);
    const importedMissingFormal = importStateJson(rawMissingFormal);
    expect(importedMissingFormal).toEqual({
      ok: true,
      state: expectedV13FromMissingFormal,
    });

    window.localStorage.setItem(STORAGE_KEY, rawMissingFormal);
    const loadedMissingFormal = loadAppState();
    expect(loadedMissingFormal).toEqual({
      state: expectedV13FromMissingFormal,
      storageError: null,
    });
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(rawMissingFormal);

    // 2. Preserves explicit formal value
    const v3ExplicitFormal = {
      schemaVersion: 3,
      seeded: sample.seeded,
      items: sample.items,
      profile: {
        ...sample.profile,
        starterRoutine: {
          coverage: {
            lounge: "1-2-days",
            everyday: "3-5-days",
            "smart-casual": "1-2-days",
            "business-casual": "rarely",
            formal: "rarely",
          },
          climate: "mostly-cold",
        },
      },
    };
    const preserved = migrateV3ToV4(v3ExplicitFormal);
    expect(preserved).toEqual({
      ok: true,
      state: {
        ...v3ExplicitFormal,
        schemaVersion: 4,
      },
    });
    const preservedPipeline = migrateAppState(v3ExplicitFormal);
    expect(preservedPipeline.ok).toBe(true);
    if (preservedPipeline.ok) {
      expect(validateAppState(preservedPipeline.data).ok).toBe(true);
    }

    // 3. Does not invent starterRoutine when absent
    const v3NoRoutine = {
      schemaVersion: 3,
      seeded: sample.seeded,
      items: sample.items,
      profile: sample.profile,
    };
    const withoutRoutine = migrateV3ToV4(v3NoRoutine);
    expect(withoutRoutine).toEqual({
      ok: true,
      state: {
        ...v3NoRoutine,
        schemaVersion: 4,
      },
    });
    if (withoutRoutine.ok) {
      expect(
        isRecord(withoutRoutine.state.profile) &&
          "starterRoutine" in withoutRoutine.state.profile,
      ).toBe(false);
    }
    const noRoutinePipeline = migrateAppState(v3NoRoutine);
    expect(noRoutinePipeline.ok).toBe(true);
    if (noRoutinePipeline.ok) {
      expect(validateAppState(noRoutinePipeline.data).ok).toBe(true);
    }

    // 4. Rejects invalid formal value (not overwritten by migrateV3ToV4 and fails validation/import/load)
    for (const badFormal of ["weekly", null, { toString: null }, "__proto__"]) {
      const v3InvalidFormal = {
        schemaVersion: 3,
        seeded: sample.seeded,
        items: sample.items,
        profile: {
          ...sample.profile,
          starterRoutine: {
            coverage: {
              lounge: "1-2-days",
              everyday: "3-5-days",
              "smart-casual": "1-2-days",
              "business-casual": "never",
              formal: badFormal,
            },
            climate: "four-season",
          },
        },
      };

      const stepResult = migrateV3ToV4(v3InvalidFormal);
      expect(stepResult.ok).toBe(true);
      if (stepResult.ok) {
        const v5Result = migrateV4ToV5(stepResult.state);
        expect(v5Result.ok).toBe(true);
        if (v5Result.ok) {
          const v6Result = migrateV5ToV6(v5Result.state);
          expect(v6Result.ok).toBe(true);
          if (v6Result.ok) {
            const v7Result = migrateV6ToV7(v6Result.state);
            expect(v7Result.ok).toBe(true);
            if (v7Result.ok) {
              const v8Result = migrateV7ToV8(v7Result.state);
              expect(v8Result.ok).toBe(true);
              if (v8Result.ok) {
                // Issue #125: the invalid formal value survives into v9 —
                // only the sock taxonomy is remapped — and the FULLY
                // migrated state is what validation must reject on "formal".
                const v9Result = migrateV8ToV9(v8Result.state);
                expect(v9Result.ok).toBe(true);
                if (v9Result.ok) {
                  const v10Result = migrateV9ToV10(v9Result.state);
                  expect(v10Result.ok).toBe(true);
                  if (v10Result.ok) {
                    const v11Result = migrateV10ToV11(v10Result.state);
                    expect(v11Result.ok).toBe(true);
                    if (v11Result.ok) {
                      const v12Result = migrateV11ToV12(v11Result.state);
                      expect(v12Result.ok).toBe(true);
                      if (v12Result.ok) {
                        const v13Result = migrateV12ToV13(v12Result.state);
                        expect(v13Result.ok).toBe(true);
                        if (v13Result.ok) {
                          const validated = validateAppState(v13Result.state);
                          expect(validated.ok).toBe(false);
                          if (!validated.ok) {
                            expect(validated.error).toContain("formal");
                          }
                        }
                      }
                    }
                  }
                }
              }
            }
          }
        }
      }

      const raw = JSON.stringify(v3InvalidFormal);
      const imported = importStateJson(raw);
      expect(imported.ok).toBe(false);
      if (!imported.ok) {
        expect(imported.error).toContain("formal");
      }

      window.localStorage.setItem(STORAGE_KEY, raw);
      const loaded = loadAppState();
      expect(loaded.storageError).not.toBeNull();
      expect(loaded.storageError).toContain("formal");
      expect(window.localStorage.getItem(STORAGE_KEY)).toBe(raw);
    }
  });

  it("migrateV4ToV5 backfills wardrobeTrack: menswear when missing or invalid in legacy v4 data, preserves explicit tracks, does not invent profile, and leaves v5 validation strict", () => {
    const sample = makeSampleState();

    // 1. Backfills wardrobeTrack: "menswear" when missing without mutating frozen input
    const v4MissingTrack = Object.freeze({
      schemaVersion: 4,
      seeded: sample.seeded,
      items: Object.freeze(
        sample.items.map((item) => Object.freeze({ ...item })),
      ),
      profile: Object.freeze({ ...sample.profile }),
    });
    const missingSnapshot = structuredClone(v4MissingTrack);
    const expectedV5 = {
      ...missingSnapshot,
      schemaVersion: 5,
      profile: {
        ...missingSnapshot.profile,
        wardrobeTrack: "menswear",
      },
    };
    const expectedV6 = {
      ...expectedV5,
      schemaVersion: 6,
      profile: {
        ...expectedV5.profile,
        searchEngine: DEFAULT_SEARCH_ENGINE,
      },
    };
    const expectedV7 = {
      ...expectedV6,
      schemaVersion: 7,
    };
    const expectedV8 = {
      ...expectedV7,
      schemaVersion: 8,
    };
    const expectedV9 = {
      ...expectedV8,
      schemaVersion: 9,
    };
    const expectedV10 = {
      ...expectedV9,
      schemaVersion: 10,
    };
    const expectedV11 = {
      ...expectedV10,
      schemaVersion: 11,
    };
    const expectedV12 = {
      ...expectedV11,
      schemaVersion: 12,
    };
    const expectedV13 = {
      ...expectedV12,
      schemaVersion: 13,
    };
    const backfilled = migrateV4ToV5(v4MissingTrack);
    expect(v4MissingTrack).toEqual(missingSnapshot);
    expect(backfilled).toEqual({ ok: true, state: expectedV5 });
    if (backfilled.ok) {
      const v6Result = migrateV5ToV6(backfilled.state);
      expect(v6Result).toEqual({ ok: true, state: expectedV6 });
      if (v6Result.ok) {
        const v7Result = migrateV6ToV7(v6Result.state);
        expect(v7Result).toEqual({ ok: true, state: expectedV7 });
        if (v7Result.ok) {
          const v8Result = migrateV7ToV8(v7Result.state);
          expect(v8Result).toEqual({ ok: true, state: expectedV8 });
          if (v8Result.ok) {
            const v9Result = migrateV8ToV9(v8Result.state);
            expect(v9Result).toEqual({ ok: true, state: expectedV9 });
            if (v9Result.ok) {
              const v10Result = migrateV9ToV10(v9Result.state);
              expect(v10Result).toEqual({ ok: true, state: expectedV10 });
              if (v10Result.ok) {
                const v11Result = migrateV10ToV11(v10Result.state);
                expect(v11Result).toEqual({ ok: true, state: expectedV11 });
                if (v11Result.ok) {
                  const v12Result = migrateV11ToV12(v11Result.state);
                  expect(v12Result).toEqual({ ok: true, state: expectedV12 });
                  if (v12Result.ok) {
                    const v13Result = migrateV12ToV13(v12Result.state);
                    expect(v13Result).toEqual({
                      ok: true,
                      state: expectedV13,
                    });
                    if (v13Result.ok) {
                      expect(validateAppState(v13Result.state).ok).toBe(true);
                    }
                  }
                }
              }
            }
          }
        }
      }
    }

    expect(migrateAppState(v4MissingTrack)).toEqual({
      ok: true,
      fromVersion: 4,
      toVersion: 13,
      migrated: true,
      data: expectedV13,
    });

    const rawMissingTrack = JSON.stringify(v4MissingTrack);
    expect(importStateJson(rawMissingTrack)).toEqual({
      ok: true,
      state: expectedV13,
    });

    window.localStorage.setItem(STORAGE_KEY, rawMissingTrack);
    expect(loadAppState()).toEqual({ state: expectedV13, storageError: null });
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(rawMissingTrack);

    // 2. Preserves explicit womenswear and gender-neutral tracks
    for (const track of ["womenswear", "gender-neutral"] as const) {
      const v4ExplicitTrack = {
        schemaVersion: 4,
        seeded: sample.seeded,
        items: sample.items,
        profile: {
          ...sample.profile,
          wardrobeTrack: track,
        },
      };
      const preserved = migrateV4ToV5(v4ExplicitTrack);
      expect(preserved).toEqual({
        ok: true,
        state: {
          ...v4ExplicitTrack,
          schemaVersion: 5,
        },
      });
      if (preserved.ok) {
        const v6Result = migrateV5ToV6(preserved.state);
        expect(v6Result.ok).toBe(true);
        if (v6Result.ok) {
          const v7Result = migrateV6ToV7(v6Result.state);
          expect(v7Result.ok).toBe(true);
          if (v7Result.ok) {
            const v8Result = migrateV7ToV8(v7Result.state);
            expect(v8Result.ok).toBe(true);
            if (v8Result.ok) {
              const v9Result = migrateV8ToV9(v8Result.state);
              expect(v9Result.ok).toBe(true);
              if (v9Result.ok) {
                const v10Result = migrateV9ToV10(v9Result.state);
                expect(v10Result.ok).toBe(true);
                if (v10Result.ok) {
                  const v11Result = migrateV10ToV11(v10Result.state);
                  expect(v11Result.ok).toBe(true);
                  if (v11Result.ok) {
                    const v12Result = migrateV11ToV12(v11Result.state);
                    expect(v12Result.ok).toBe(true);
                    if (v12Result.ok) {
                      const v13Result = migrateV12ToV13(v12Result.state);
                      expect(v13Result.ok).toBe(true);
                      if (v13Result.ok) {
                        expect(validateAppState(v13Result.state).ok).toBe(true);
                      }
                    }
                  }
                }
              }
            }
          }
        }
      }
    }

    // 3. Does not invent profile when absent
    const v4NoProfile = Object.freeze({
      schemaVersion: 4,
      seeded: sample.seeded,
      items: Object.freeze([]),
    });
    const withoutProfile = migrateV4ToV5(v4NoProfile);
    expect(withoutProfile).toEqual({
      ok: true,
      state: {
        schemaVersion: 5,
        seeded: sample.seeded,
        items: [],
      },
    });
    if (withoutProfile.ok) {
      expect("profile" in withoutProfile.state).toBe(false);
      expect(validateAppState(withoutProfile.state).ok).toBe(false);
    }

    // 4. Defaults invalid legacy v4 wardrobeTrack values to "menswear" so v4 backups remain loadable,
    // while keeping v5 validation strict for payloads that already declare schemaVersion: 5
    for (const badTrack of [
      "unisex",
      null,
      123,
      { toString: null },
      "__proto__",
    ]) {
      const v4InvalidTrack = {
        schemaVersion: 4,
        seeded: sample.seeded,
        items: sample.items,
        profile: {
          ...sample.profile,
          wardrobeTrack: badTrack,
        },
      };
      const expectedMigratedV5 = {
        schemaVersion: 5,
        seeded: sample.seeded,
        items: sample.items,
        profile: {
          ...sample.profile,
          wardrobeTrack: "menswear",
        },
      };
      const expectedMigratedV6 = {
        ...expectedMigratedV5,
        schemaVersion: 6,
        profile: {
          ...expectedMigratedV5.profile,
          searchEngine: DEFAULT_SEARCH_ENGINE,
        },
      };
      const expectedMigratedV7 = {
        ...expectedMigratedV6,
        schemaVersion: 7,
      };
      const expectedMigratedV8 = {
        ...expectedMigratedV7,
        schemaVersion: 8,
      };
      const expectedMigratedV9 = {
        ...expectedMigratedV8,
        schemaVersion: 9,
      };
      const expectedMigratedV10 = {
        ...expectedMigratedV9,
        schemaVersion: 10,
      };
      const expectedMigratedV11 = {
        ...expectedMigratedV10,
        schemaVersion: 11,
      };
      const expectedMigratedV12 = {
        ...expectedMigratedV11,
        schemaVersion: 12,
      };
      const expectedMigratedV13 = {
        ...expectedMigratedV12,
        schemaVersion: 13,
      };

      const stepResult = migrateV4ToV5(v4InvalidTrack);
      expect(stepResult).toEqual({
        ok: true,
        state: expectedMigratedV5,
      });
      if (stepResult.ok) {
        const v6Result = migrateV5ToV6(stepResult.state);
        expect(v6Result).toEqual({ ok: true, state: expectedMigratedV6 });
        if (v6Result.ok) {
          const v7Result = migrateV6ToV7(v6Result.state);
          expect(v7Result).toEqual({ ok: true, state: expectedMigratedV7 });
          if (v7Result.ok) {
            const v8Result = migrateV7ToV8(v7Result.state);
            expect(v8Result).toEqual({
              ok: true,
              state: expectedMigratedV8,
            });
            if (v8Result.ok) {
              const v9Result = migrateV8ToV9(v8Result.state);
              expect(v9Result).toEqual({
                ok: true,
                state: expectedMigratedV9,
              });
              if (v9Result.ok) {
                const v10Result = migrateV9ToV10(v9Result.state);
                expect(v10Result).toEqual({
                  ok: true,
                  state: expectedMigratedV10,
                });
                if (v10Result.ok) {
                  const v11Result = migrateV10ToV11(v10Result.state);
                  expect(v11Result).toEqual({
                    ok: true,
                    state: expectedMigratedV11,
                  });
                  if (v11Result.ok) {
                    const v12Result = migrateV11ToV12(v11Result.state);
                    expect(v12Result).toEqual({
                      ok: true,
                      state: expectedMigratedV12,
                    });
                    if (v12Result.ok) {
                      const v13Result = migrateV12ToV13(v12Result.state);
                      expect(v13Result).toEqual({
                        ok: true,
                        state: expectedMigratedV13,
                      });
                      if (v13Result.ok) {
                        const validated = validateAppState(v13Result.state);
                        expect(validated).toEqual({
                          ok: true,
                          state: expectedMigratedV13,
                        });
                      }
                    }
                  }
                }
              }
            }
          }
        }
      }

      const rawV4 = JSON.stringify(v4InvalidTrack);
      const importedV4 = importStateJson(rawV4);
      expect(importedV4).toEqual({ ok: true, state: expectedMigratedV13 });

      window.localStorage.setItem(STORAGE_KEY, rawV4);
      const loadedV4 = loadAppState();
      expect(loadedV4).toEqual({
        state: expectedMigratedV13,
        storageError: null,
      });
      expect(window.localStorage.getItem(STORAGE_KEY)).toBe(rawV4);

      const v5InvalidTrack = {
        ...v4InvalidTrack,
        schemaVersion: 5,
      };
      const rawV5 = JSON.stringify(v5InvalidTrack);
      const importedV5 = importStateJson(rawV5);
      expect(importedV5.ok).toBe(false);
      if (!importedV5.ok) {
        expect(importedV5.error).toContain("wardrobeTrack");
      }

      window.localStorage.setItem(STORAGE_KEY, rawV5);
      const loadedV5 = loadAppState();
      expect(loadedV5.storageError).not.toBeNull();
      expect(loadedV5.storageError).toContain("wardrobeTrack");
      expect(window.localStorage.getItem(STORAGE_KEY)).toBe(rawV5);
    }
  });

  it("migrateV5ToV6 backfills searchEngine: duckduckgo when missing or invalid in legacy v5 data, preserves explicit engines, does not invent profile, and leaves v6 validation strict", () => {
    const sample = makeSampleState();

    // 1. Backfills searchEngine: "duckduckgo" when missing without mutating frozen input
    const v5MissingEngine = Object.freeze({
      schemaVersion: 5,
      seeded: sample.seeded,
      items: Object.freeze(
        sample.items.map((item) => Object.freeze({ ...item })),
      ),
      profile: Object.freeze({ ...sample.profile }),
    });
    const missingSnapshot = structuredClone(v5MissingEngine);
    const expectedV6 = {
      ...missingSnapshot,
      schemaVersion: 6,
      profile: {
        ...missingSnapshot.profile,
        searchEngine: "duckduckgo",
      },
    };
    const expectedV7 = {
      ...expectedV6,
      schemaVersion: 7,
    };
    const expectedV8 = {
      ...expectedV7,
      schemaVersion: 8,
    };
    const expectedV9 = {
      ...expectedV8,
      schemaVersion: 9,
    };
    const expectedV10 = {
      ...expectedV9,
      schemaVersion: 10,
    };
    const expectedV11 = {
      ...expectedV10,
      schemaVersion: 11,
    };
    const expectedV12 = {
      ...expectedV11,
      schemaVersion: 12,
    };
    const expectedV13 = {
      ...expectedV12,
      schemaVersion: 13,
    };
    const backfilled = migrateV5ToV6(v5MissingEngine);
    expect(v5MissingEngine).toEqual(missingSnapshot);
    expect(backfilled).toEqual({ ok: true, state: expectedV6 });
    if (backfilled.ok) {
      const v7Result = migrateV6ToV7(backfilled.state);
      expect(v7Result).toEqual({ ok: true, state: expectedV7 });
      if (v7Result.ok) {
        const v8Result = migrateV7ToV8(v7Result.state);
        expect(v8Result).toEqual({ ok: true, state: expectedV8 });
        if (v8Result.ok) {
          const v9Result = migrateV8ToV9(v8Result.state);
          expect(v9Result).toEqual({ ok: true, state: expectedV9 });
          if (v9Result.ok) {
            const v10Result = migrateV9ToV10(v9Result.state);
            expect(v10Result).toEqual({ ok: true, state: expectedV10 });
            if (v10Result.ok) {
              const v11Result = migrateV10ToV11(v10Result.state);
              expect(v11Result).toEqual({ ok: true, state: expectedV11 });
              if (v11Result.ok) {
                const v12Result = migrateV11ToV12(v11Result.state);
                expect(v12Result).toEqual({ ok: true, state: expectedV12 });
                if (v12Result.ok) {
                  const v13Result = migrateV12ToV13(v12Result.state);
                  expect(v13Result).toEqual({ ok: true, state: expectedV13 });
                  if (v13Result.ok) {
                    expect(validateAppState(v13Result.state).ok).toBe(true);
                  }
                }
              }
            }
          }
        }
      }
    }

    expect(migrateAppState(v5MissingEngine)).toEqual({
      ok: true,
      fromVersion: 5,
      toVersion: 13,
      migrated: true,
      data: expectedV13,
    });

    const rawMissingEngine = JSON.stringify(v5MissingEngine);
    expect(importStateJson(rawMissingEngine)).toEqual({
      ok: true,
      state: expectedV13,
    });

    window.localStorage.setItem(STORAGE_KEY, rawMissingEngine);
    expect(loadAppState()).toEqual({ state: expectedV13, storageError: null });
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(rawMissingEngine);

    // 2. Preserves explicit valid search engines ("duckduckgo", "google", "amazon")
    for (const engine of SEARCH_ENGINES) {
      const v5ExplicitEngine = {
        schemaVersion: 5,
        seeded: sample.seeded,
        items: sample.items,
        profile: {
          ...sample.profile,
          searchEngine: engine,
        },
      };
      const preserved = migrateV5ToV6(v5ExplicitEngine);
      expect(preserved).toEqual({
        ok: true,
        state: {
          ...v5ExplicitEngine,
          schemaVersion: 6,
        },
      });
      if (preserved.ok) {
        const v7Result = migrateV6ToV7(preserved.state);
        expect(v7Result.ok).toBe(true);
        if (v7Result.ok) {
          const v8Result = migrateV7ToV8(v7Result.state);
          expect(v8Result.ok).toBe(true);
          if (v8Result.ok) {
            const v9Result = migrateV8ToV9(v8Result.state);
            expect(v9Result.ok).toBe(true);
            if (v9Result.ok) {
              const v10Result = migrateV9ToV10(v9Result.state);
              expect(v10Result.ok).toBe(true);
              if (v10Result.ok) {
                const v11Result = migrateV10ToV11(v10Result.state);
                expect(v11Result.ok).toBe(true);
                if (v11Result.ok) {
                  const v12Result = migrateV11ToV12(v11Result.state);
                  expect(v12Result.ok).toBe(true);
                  if (v12Result.ok) {
                    const v13Result = migrateV12ToV13(v12Result.state);
                    expect(v13Result.ok).toBe(true);
                    if (v13Result.ok) {
                      expect(validateAppState(v13Result.state).ok).toBe(true);
                    }
                  }
                }
              }
            }
          }
        }
      }
    }

    // 3. Does not invent profile when absent
    const v5NoProfile = Object.freeze({
      schemaVersion: 5,
      seeded: sample.seeded,
      items: Object.freeze([]),
    });
    const withoutProfile = migrateV5ToV6(v5NoProfile);
    expect(withoutProfile).toEqual({
      ok: true,
      state: {
        schemaVersion: 6,
        seeded: sample.seeded,
        items: [],
      },
    });
    if (withoutProfile.ok) {
      expect("profile" in withoutProfile.state).toBe(false);
      expect(validateAppState(withoutProfile.state).ok).toBe(false);
    }

    // 4. Defaults missing/null/unrecognized legacy v5 searchEngine values to "duckduckgo" so v5 backups remain loadable,
    // while keeping v6 validation strict for payloads that already declare schemaVersion: 6
    for (const badEngine of [
      "bing",
      null,
      123,
      {},
      { toString: null },
      "__proto__",
    ]) {
      const v5InvalidEngine = {
        schemaVersion: 5,
        seeded: sample.seeded,
        items: sample.items,
        profile: {
          ...sample.profile,
          searchEngine: badEngine,
        },
      };
      const expectedMigratedV6 = {
        schemaVersion: 6,
        seeded: sample.seeded,
        items: sample.items,
        profile: {
          ...sample.profile,
          searchEngine: DEFAULT_SEARCH_ENGINE,
        },
      };
      const expectedMigratedV7 = {
        ...expectedMigratedV6,
        schemaVersion: 7,
      };
      const expectedMigratedV8 = {
        ...expectedMigratedV7,
        schemaVersion: 8,
      };
      const expectedMigratedV9 = {
        ...expectedMigratedV8,
        schemaVersion: 9,
      };
      const expectedMigratedV10 = {
        ...expectedMigratedV9,
        schemaVersion: 10,
      };
      const expectedMigratedV11 = {
        ...expectedMigratedV10,
        schemaVersion: 11,
      };
      const expectedMigratedV12 = {
        ...expectedMigratedV11,
        schemaVersion: 12,
      };
      const expectedMigratedV13 = {
        ...expectedMigratedV12,
        schemaVersion: 13,
      };

      const stepResult = migrateV5ToV6(v5InvalidEngine);
      expect(stepResult).toEqual({
        ok: true,
        state: expectedMigratedV6,
      });
      if (stepResult.ok) {
        const v7Result = migrateV6ToV7(stepResult.state);
        expect(v7Result).toEqual({ ok: true, state: expectedMigratedV7 });
        if (v7Result.ok) {
          const v8Result = migrateV7ToV8(v7Result.state);
          expect(v8Result).toEqual({
            ok: true,
            state: expectedMigratedV8,
          });
          if (v8Result.ok) {
            const v9Result = migrateV8ToV9(v8Result.state);
            expect(v9Result).toEqual({
              ok: true,
              state: expectedMigratedV9,
            });
            if (v9Result.ok) {
              const v10Result = migrateV9ToV10(v9Result.state);
              expect(v10Result).toEqual({
                ok: true,
                state: expectedMigratedV10,
              });
              if (v10Result.ok) {
                const v11Result = migrateV10ToV11(v10Result.state);
                expect(v11Result).toEqual({
                  ok: true,
                  state: expectedMigratedV11,
                });
                if (v11Result.ok) {
                  const v12Result = migrateV11ToV12(v11Result.state);
                  expect(v12Result).toEqual({
                    ok: true,
                    state: expectedMigratedV12,
                  });
                  if (v12Result.ok) {
                    const v13Result = migrateV12ToV13(v12Result.state);
                    expect(v13Result).toEqual({
                      ok: true,
                      state: expectedMigratedV13,
                    });
                    if (v13Result.ok) {
                      const validated = validateAppState(v13Result.state);
                      expect(validated).toEqual({
                        ok: true,
                        state: expectedMigratedV13,
                      });
                    }
                  }
                }
              }
            }
          }
        }
      }

      const rawV5 = JSON.stringify(v5InvalidEngine);
      const importedV5 = importStateJson(rawV5);
      expect(importedV5).toEqual({ ok: true, state: expectedMigratedV13 });

      window.localStorage.setItem(STORAGE_KEY, rawV5);
      const loadedV5 = loadAppState();
      expect(loadedV5).toEqual({
        state: expectedMigratedV13,
        storageError: null,
      });
      expect(window.localStorage.getItem(STORAGE_KEY)).toBe(rawV5);

      // A payload already declaring the current schema version gets strict
      // searchEngine validation (no tolerant backfill).
      const currentInvalidEngine = {
        ...v5InvalidEngine,
        schemaVersion: SCHEMA_VERSION,
      };
      const validatedCurrent = validateAppState(currentInvalidEngine);
      expect(validatedCurrent.ok).toBe(false);
      if (!validatedCurrent.ok) {
        expect(validatedCurrent.error).toContain("searchEngine");
      }

      const rawCurrent = JSON.stringify(currentInvalidEngine);
      const importedCurrent = importStateJson(rawCurrent);
      expect(importedCurrent.ok).toBe(false);
      if (!importedCurrent.ok) {
        expect(importedCurrent.error).toContain("searchEngine");
      }

      window.localStorage.setItem(STORAGE_KEY, rawCurrent);
      const loadedCurrent = loadAppState();
      expect(loadedCurrent.storageError).not.toBeNull();
      expect(loadedCurrent.storageError).toContain("searchEngine");
      expect(window.localStorage.getItem(STORAGE_KEY)).toBe(rawCurrent);
    }
  });

  it("migrateV6ToV7 is a tolerant no-write normalization of junk colorEdited values and never adds the key", () => {
    const sample = makeSampleState();

    // 1. Absent stays absent; true is preserved; false/null/"yes"/0 normalize to absent;
    // item order and other fields are untouched.
    const v6Item = (id: string, colorEdited?: unknown) => {
      const base = sample.items[0];
      if (!base) throw new Error("missing sample item");
      const item: Record<string, unknown> = {
        ...base,
        id,
        title: `Item ${id}`,
      };
      if (colorEdited !== undefined) {
        item.colorEdited = colorEdited;
      }
      return item;
    };
    const junkValues = [false, null, 0, "yes", "", {}] as const;

    const v6State = {
      schemaVersion: 6,
      seeded: true,
      items: [
        v6Item("absent-1"),
        v6Item("true-1", true),
        ...junkValues.map((junk, index) => v6Item(`junk-${index}`, junk)),
        v6Item("absent-2"),
      ],
      profile: { ...sample.profile },
    };
    const snapshot = structuredClone(v6State);

    const stepResult = migrateV6ToV7(v6State);
    expect(stepResult.ok).toBe(true);
    if (stepResult.ok) {
      const items = stepResult.state.items;
      expect(Array.isArray(items)).toBe(true);
      if (Array.isArray(items)) {
        expect(
          items.map((item) => (isRecord(item) ? item.id : undefined)),
        ).toEqual([
          "absent-1",
          "true-1",
          "junk-0",
          "junk-1",
          "junk-2",
          "junk-3",
          "junk-4",
          "junk-5",
          "absent-2",
        ]);
        for (const item of items) {
          expect(isRecord(item)).toBe(true);
          if (isRecord(item)) {
            const id = item.id;
            if (id === "true-1") {
              expect(item.colorEdited).toBe(true);
            } else {
              expect(Object.hasOwn(item, "colorEdited")).toBe(false);
            }
            if (id === "absent-1") {
              expect(item.title).toBe("Item absent-1");
              expect(item.colorHex).toBe(sample.items[0]?.colorHex);
            }
          }
        }
      }
      expect(stepResult.state.schemaVersion).toBe(7);
    }
    expect(v6State).toEqual(snapshot);

    // 2. Pipelines v6 -> v13 with migrated: true, validates cleanly, and keeps
    // provenance only on colorEdited: true items.
    const pipelined = migrateAppState(v6State);
    expect(pipelined.ok).toBe(true);
    if (pipelined.ok) {
      expect(pipelined.fromVersion).toBe(6);
      expect(pipelined.toVersion).toBe(13);
      expect(pipelined.migrated).toBe(true);
      const validated = validateAppState(pipelined.data);
      expect(validated.ok).toBe(true);
      if (validated.ok) {
        for (const item of validated.state.items) {
          if (item.id === "true-1") {
            expect(item.colorEdited).toBe(true);
          } else {
            expect("colorEdited" in item).toBe(false);
          }
        }
      }
    }

    // 3. Non-array or missing items arrays still bump schemaVersion (validation rejects them later).
    const noItems = { schemaVersion: 6, seeded: false };
    const noItemsResult = migrateV6ToV7(noItems);
    expect(noItemsResult).toEqual({
      ok: true,
      state: { schemaVersion: 7, seeded: false },
    });
    const badItems = { schemaVersion: 6, seeded: false, items: "nope" };
    expect(migrateV6ToV7(badItems)).toEqual({
      ok: true,
      state: { schemaVersion: 7, seeded: false, items: "nope" },
    });
  });

  it("migrateAppState returns migrated: false for v13 inputs", () => {
    const v13Input = makeSampleState();
    const result = migrateAppState(v13Input);
    expect(result).toEqual({
      ok: true,
      fromVersion: 13,
      toVersion: 13,
      migrated: false,
      data: v13Input,
    });
  });

  it("runMigrationPipeline chains multi-hop migrations sequentially (v1 -> v2 -> v3)", () => {
    const v1Input = {
      ...makeSampleState(),
      schemaVersion: 1,
    };

    const v1ToV2 = (input: unknown) => {
      if (!isRecord(input)) {
        return { ok: false as const, error: "Expected object" };
      }
      return {
        ok: true as const,
        state: { ...input, schemaVersion: 2, stepOneApplied: true },
      };
    };

    const v2ToV3 = (input: unknown) => {
      if (!isRecord(input)) {
        return { ok: false as const, error: "Expected object" };
      }
      return {
        ok: true as const,
        state: { ...input, schemaVersion: 3, stepTwoApplied: true },
      };
    };

    const result = runMigrationPipeline(v1Input, 3, {
      1: v1ToV2,
      2: v2ToV3,
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.fromVersion).toBe(1);
      expect(result.toVersion).toBe(3);
      expect(result.migrated).toBe(true);
      expect(isRecord(result.data)).toBe(true);
      if (isRecord(result.data)) {
        expect(result.data.schemaVersion).toBe(3);
        expect(result.data.stepOneApplied).toBe(true);
        expect(result.data.stepTwoApplied).toBe(true);
      }
    }
  });

  it("runMigrationPipeline fails loudly when an intermediate step is missing", () => {
    const v1Input = { ...makeSampleState(), schemaVersion: 1 };
    const v1ToV2 = (input: unknown) => {
      if (!isRecord(input)) {
        return { ok: false as const, error: "Expected object" };
      }
      return {
        ok: true as const,
        state: { ...input, schemaVersion: 2 },
      };
    };

    const result = runMigrationPipeline(v1Input, 3, { 1: v1ToV2 });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain("schemaVersion");
    }
  });

  it("runMigrationPipeline propagates step errors", () => {
    const v1Input = { ...makeSampleState(), schemaVersion: 1 };
    const v1ToV2 = (input: unknown) => {
      if (!isRecord(input)) {
        return { ok: false as const, error: "Expected object" };
      }
      return {
        ok: true as const,
        state: { ...input, schemaVersion: 2 },
      };
    };
    const failingStep = () => ({
      ok: false as const,
      error: "Corrupt v2 payload during upgrade",
    });

    const result = runMigrationPipeline(v1Input, 3, {
      1: v1ToV2,
      2: failingStep,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain("Corrupt v2 payload during upgrade");
    }
  });

  it("runMigrationPipeline fails loudly when a step fails to bump schemaVersion to currentVersion + 1", () => {
    const v1Input = { ...makeSampleState(), schemaVersion: 1 };

    const unbumpedStep = (input: unknown) => {
      if (!isRecord(input)) {
        return { ok: false as const, error: "Expected object" };
      }
      return {
        ok: true as const,
        state: { ...input, schemaVersion: 1 },
      };
    };
    const unbumpedResult = runMigrationPipeline(v1Input, 2, {
      1: unbumpedStep,
    });
    expect(unbumpedResult.ok).toBe(false);
    if (!unbumpedResult.ok) {
      expect(unbumpedResult.error).toContain("schemaVersion");
    }

    const skippedBumpStep = (input: unknown) => {
      if (!isRecord(input)) {
        return { ok: false as const, error: "Expected object" };
      }
      return {
        ok: true as const,
        state: { ...input, schemaVersion: 3 },
      };
    };
    const skippedResult = runMigrationPipeline(v1Input, 3, {
      1: skippedBumpStep,
      2: unbumpedStep,
    });
    expect(skippedResult.ok).toBe(false);
    if (!skippedResult.ok) {
      expect(skippedResult.error).toContain("schemaVersion");
    }
  });

  it("rejects non-objects and invalid schemaVersion values mentioning schemaVersion without throwing", () => {
    for (const badContainer of [null, undefined, "hello", 42, [], true]) {
      const migrated = migrateAppState(badContainer);
      expect(migrated.ok).toBe(false);
    }

    const base = makeSampleState();
    const { schemaVersion: _missing, ...missingVersion } = base;
    const missingResult = migrateAppState(missingVersion);
    expect(missingResult.ok).toBe(false);
    if (!missingResult.ok) {
      expect(missingResult.error).toContain("schemaVersion");
    }

    const badVersions: unknown[] = [
      undefined,
      null,
      0,
      -1,
      1.5,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      "1",
      { toString: null },
    ];
    for (const badVersion of badVersions) {
      const payload = { ...base, schemaVersion: badVersion };
      const migrated = migrateAppState(payload);
      expect(migrated.ok).toBe(false);
      if (!migrated.ok) {
        expect(migrated.error).toContain("schemaVersion");
      }

      const pipelined = runMigrationPipeline(payload, 2, {});
      expect(pipelined.ok).toBe(false);
      if (!pipelined.ok) {
        expect(pipelined.error).toContain("schemaVersion");
      }
    }
  });

  it("rejects newer schemaVersion values (14, 99) mentioning schemaVersion and preserves localStorage", () => {
    for (const newerVersion of [14, 99]) {
      const payload = { ...makeSampleState(), schemaVersion: newerVersion };
      const raw = JSON.stringify(payload);

      const migrated = migrateAppState(payload);
      expect(migrated.ok).toBe(false);
      if (!migrated.ok) {
        expect(migrated.error).toContain("schemaVersion");
      }

      const imported = importStateJson(raw);
      expect(imported.ok).toBe(false);
      if (!imported.ok) {
        expect(imported.error).toContain("schemaVersion");
      }

      window.localStorage.setItem(STORAGE_KEY, raw);
      const loaded = loadAppState();
      expect(loaded.storageError).not.toBeNull();
      expect(loaded.storageError).toContain("schemaVersion");
      expect(loaded.state).toEqual(createDefaultState());
      expect(window.localStorage.getItem(STORAGE_KEY)).toBe(raw);
    }
  });

  it("rejects prototype keys as activePaletteId even after v1 -> v2 migration", () => {
    for (const badKey of ["toString", "constructor", "__proto__"]) {
      const v1Payload = {
        ...makeSampleState(),
        schemaVersion: 1,
        profile: {
          ...makeSampleState().profile,
          activePaletteId: badKey,
        },
      };

      const migrated = migrateAppState(v1Payload);
      if (migrated.ok) {
        expect(validateAppState(migrated.data).ok).toBe(false);
      } else {
        expect(migrated.ok).toBe(false);
      }

      const raw = JSON.stringify(v1Payload);
      expect(importStateJson(raw).ok).toBe(false);

      window.localStorage.setItem(STORAGE_KEY, raw);
      const loaded = loadAppState();
      expect(loaded.storageError).not.toBeNull();
      expect(window.localStorage.getItem(STORAGE_KEY)).toBe(raw);
    }
  });

  it("loads and migrates v10-merge-metadata.json to v13 with migrated: true and read-only localStorage", () => {
    const raw = readStorageFixture("v10-merge-metadata.json");
    const parsed: unknown = JSON.parse(raw);
    const expectedV13 = isRecord(parsed)
      ? { ...parsed, schemaVersion: 13, items: expectedV12Items(parsed.items) }
      : parsed;

    const migrated = migrateAppState(parsed);
    expect(migrated).toEqual({
      ok: true,
      fromVersion: 10,
      toVersion: 13,
      migrated: true,
      data: expectedV13,
    });

    const validated = validateAppState(expectedV13);
    expect(validated.ok).toBe(true);
    if (validated.ok) {
      expect(validated.state.schemaVersion).toBe(13);
      expect(validated.state.items[0]?.updatedAt).toBe(1735000000000);
      expect("updatedAt" in (validated.state.items[1] ?? {})).toBe(false);
      expect(validated.state.deletedItems).toEqual({
        "v10-removed-jacket": 1734990000000,
        "v10-removed-boots": 1734995000000,
      });
      expect(validated.state.profile.fieldUpdatedAt).toEqual({
        activePaletteId: 1735000000000,
        sizingNotes: 1735000050000,
      });
    }

    const imported = importStateJson(raw);
    expect(imported.ok).toBe(true);
    if (imported.ok && validated.ok) {
      expect(imported.state).toEqual(validated.state);
    }

    window.localStorage.setItem(STORAGE_KEY, raw);
    const loaded = loadAppState();
    expect(loaded.storageError).toBeNull();
    if (validated.ok) {
      expect(loaded.state).toEqual(validated.state);
    }
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(raw);
  });

  it("loads and migrates v11-item-finish.json to v13 with migrated: true and read-only localStorage", () => {
    const raw = readStorageFixture("v11-item-finish.json");
    const parsed: unknown = JSON.parse(raw);
    const expectedV13 = isRecord(parsed)
      ? { ...parsed, schemaVersion: 13 }
      : parsed;

    const migrated = migrateAppState(parsed);
    expect(migrated).toEqual({
      ok: true,
      fromVersion: 11,
      toVersion: 13,
      migrated: true,
      data: expectedV13,
    });

    const validated = validateAppState(expectedV13);
    expect(validated.ok).toBe(true);
    if (validated.ok) {
      expect(validated.state.schemaVersion).toBe(13);
      const watch = validated.state.items.find(
        (item) => item.id === "v11-watch-1",
      );
      const belt = validated.state.items.find(
        (item) => item.id === "v11-belt-1",
      );
      const sneakers = validated.state.items.find(
        (item) => item.id === "v11-sneakers-1",
      );
      const jeans = validated.state.items.find(
        (item) => item.id === "v11-jeans-1",
      );
      expect(watch?.finish).toBe("textile");
      expect(belt?.finish).toBe("suede");
      expect(sneakers && Object.hasOwn(sneakers, "finish")).toBe(false);
      expect(jeans && Object.hasOwn(jeans, "finish")).toBe(false);
      expect(validated.state.deletedItems).toEqual({
        "v11-removed-loafers": 1735090000000,
      });
      expect(validated.state.profile.fieldUpdatedAt).toEqual({
        activePaletteId: 1735100000000,
        sizingNotes: 1735100050000,
      });
    }

    const imported = importStateJson(raw);
    expect(imported.ok).toBe(true);
    if (imported.ok && validated.ok) {
      expect(imported.state).toEqual(validated.state);
    }

    window.localStorage.setItem(STORAGE_KEY, raw);
    const loaded = loadAppState();
    expect(loaded.storageError).toBeNull();
    if (validated.ok) {
      expect(loaded.state).toEqual(validated.state);
    }
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(raw);
  });

  it("validateAppState enforces strict v10 updatedAt, fieldUpdatedAt, and deletedItems contracts", () => {
    const validWithMetadata = makeSampleState({
      items: [
        makeSampleItem({ updatedAt: 0 }),
        makeSampleItem({ id: "item-2", updatedAt: 1735000000000 }),
      ],
      deletedItems: {
        "deleted-item-1": 0,
        "deleted-item-2": 1735000000123,
      },
      profile: {
        ...makeSampleState().profile,
        fieldUpdatedAt: {
          activePaletteId: 0,
          sizingNotes: 1735000000456,
        },
      },
    });
    expect(validateAppState(validWithMetadata)).toEqual({
      ok: true,
      state: validWithMetadata,
    });
    expect(importStateJson(exportStateJson(validWithMetadata))).toEqual({
      ok: true,
      state: validWithMetadata,
    });
    expect(saveAppState(validWithMetadata)).toEqual({ ok: true });
    expect(loadAppState()).toEqual({
      state: validWithMetadata,
      storageError: null,
    });

    // Empty objects for fieldUpdatedAt and deletedItems are valid and preserved when explicitly present.
    const withEmptyMetadata = makeSampleState({
      deletedItems: {},
      profile: {
        ...makeSampleState().profile,
        fieldUpdatedAt: {},
      },
    });
    expect(validateAppState(withEmptyMetadata)).toEqual({
      ok: true,
      state: withEmptyMetadata,
    });

    // All PROFILE_SYNC_FIELDS keys are accepted.
    const allFieldsTimestamped = Object.fromEntries(
      PROFILE_SYNC_FIELDS.map((field, index) => [field, index]),
    );
    expect(
      validateAppState({
        ...makeSampleState(),
        profile: {
          ...makeSampleState().profile,
          fieldUpdatedAt: allFieldsTimestamped,
        },
      }).ok,
    ).toBe(true);

    // Invalid item.updatedAt values are rejected (including non-safe integers like 2^53).
    for (const badUpdatedAt of [
      -1,
      1.5,
      Number.MAX_SAFE_INTEGER + 1,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      "1735000000000",
      null,
      {},
      true,
    ]) {
      const res = validateAppState({
        ...makeSampleState(),
        items: [{ ...makeSampleItem(), updatedAt: badUpdatedAt }],
      });
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error).toContain("updatedAt");
      }
    }

    // Invalid profile.fieldUpdatedAt containers, keys, and values are rejected.
    for (const badFieldUpdatedAt of [
      null,
      [],
      "now",
      123,
      { unknownField: 100 },
      { sockRules: 100 },
      { fieldUpdatedAt: 100 },
      { constructor: 100 },
      { activePaletteId: -1 },
      { activePaletteId: 1.5 },
      { activePaletteId: Number.MAX_SAFE_INTEGER + 1 },
      { activePaletteId: Number.NaN },
      { activePaletteId: Number.POSITIVE_INFINITY },
      { activePaletteId: "100" },
      { activePaletteId: null },
    ]) {
      const res = validateAppState({
        ...makeSampleState(),
        profile: {
          ...makeSampleState().profile,
          fieldUpdatedAt: badFieldUpdatedAt,
        },
      });
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error).toContain("fieldUpdatedAt");
      }
    }

    const protoFieldPayload: unknown = JSON.parse(
      JSON.stringify({
        ...makeSampleState(),
        profile: { ...makeSampleState().profile, fieldUpdatedAt: {} },
      }).replace('"fieldUpdatedAt":{}', '"fieldUpdatedAt":{"__proto__":100}'),
    );
    expect(validateAppState(protoFieldPayload).ok).toBe(false);

    // Invalid state.deletedItems containers, keys, collisions, and values are rejected.
    for (const badDeletedItems of [
      null,
      [],
      "item-1",
      123,
      { "": 100 },
      { "   ": 100 },
      { "item-1": 100 }, // collides with live item-1
      { "item-2": 100 }, // collides with live item-2
      { "deleted-1": -1 },
      { "deleted-1": 1.25 },
      { "deleted-1": Number.MAX_SAFE_INTEGER + 1 },
      { "deleted-1": Number.NaN },
      { "deleted-1": Number.POSITIVE_INFINITY },
      { "deleted-1": "100" },
      { "deleted-1": null },
      { "deleted-1": undefined },
    ]) {
      const res = validateAppState({
        ...makeSampleState(),
        deletedItems: badDeletedItems,
      });
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error).toContain("deletedItems");
      }
    }
  });

  it("migrateV9ToV10 is pure, never calls Date.now, keeps legacy entities unstamped, and strips invalid pre-v10 merge metadata", () => {
    const dateNowSpy = vi.spyOn(Date, "now");
    const sample = makeSampleState();
    const v9Plain = Object.freeze({
      schemaVersion: 9,
      seeded: sample.seeded,
      items: Object.freeze(
        sample.items.map((item) => Object.freeze({ ...item })),
      ),
      profile: Object.freeze({ ...sample.profile }),
    });
    const snapshot = structuredClone(v9Plain);

    const plainResult = migrateV9ToV10(v9Plain);
    expect(v9Plain).toEqual(snapshot);
    expect(dateNowSpy).not.toHaveBeenCalled();
    expect(plainResult).toEqual({
      ok: true,
      state: {
        ...snapshot,
        schemaVersion: 10,
      },
    });
    if (plainResult.ok) {
      const v11Plain = migrateV10ToV11(plainResult.state);
      expect(v11Plain.ok).toBe(true);
      if (v11Plain.ok) {
        const v12Plain = migrateV11ToV12(v11Plain.state);
        expect(v12Plain.ok).toBe(true);
        if (v12Plain.ok) {
          const v13Plain = migrateV12ToV13(v12Plain.state);
          expect(v13Plain.ok).toBe(true);
          if (v13Plain.ok) {
            const validated = validateAppState(v13Plain.state);
            expect(validated.ok).toBe(true);
            if (validated.ok) {
              expect("deletedItems" in validated.state).toBe(false);
              expect("fieldUpdatedAt" in validated.state.profile).toBe(false);
              for (const item of validated.state.items) {
                expect("updatedAt" in item).toBe(false);
              }
            }
          }
        }
      }
    }

    // Preserves valid pre-v10 merge metadata while stripping invalid entries and omitting empty maps.
    const dirtyPreV10 = Object.freeze({
      schemaVersion: 9,
      seeded: true,
      items: Object.freeze([
        Object.freeze({ ...makeSampleItem({ id: "live-1" }), updatedAt: 500 }),
        Object.freeze({
          ...makeSampleItem({ id: "live-2" }),
          updatedAt: -10,
        }),
        Object.freeze({
          ...makeSampleItem({ id: "live-3" }),
          updatedAt: 12.34,
        }),
        Object.freeze({
          ...makeSampleItem({ id: "live-4" }),
          updatedAt: "500",
        }),
      ]),
      deletedItems: Object.freeze({
        "live-1": 900,
        "": 900,
        "   ": 900,
        "bad-neg": -1,
        "bad-float": 1.5,
        "bad-str": "900",
        "valid-tombstone": 800,
      }),
      profile: Object.freeze({
        ...sample.profile,
        fieldUpdatedAt: Object.freeze({
          activePaletteId: 700,
          sizingNotes: -5,
          customRules: 1.5,
          unknownKey: 700,
          sockRules: 700,
        }),
      }),
    });
    const dirtySnapshot = structuredClone(dirtyPreV10);

    const cleanedResult = migrateV9ToV10(dirtyPreV10);
    expect(dirtyPreV10).toEqual(dirtySnapshot);
    expect(dateNowSpy).not.toHaveBeenCalled();
    expect(cleanedResult.ok).toBe(true);
    if (cleanedResult.ok) {
      expect(cleanedResult.state.schemaVersion).toBe(10);
      expect(cleanedResult.state.deletedItems).toEqual({
        "valid-tombstone": 800,
      });
      expect(
        isRecord(cleanedResult.state.profile) &&
          cleanedResult.state.profile.fieldUpdatedAt,
      ).toEqual({ activePaletteId: 700 });
      const items = cleanedResult.state.items as Array<Record<string, unknown>>;
      expect(items[0]?.updatedAt).toBe(500);
      expect(Object.hasOwn(items[1] ?? {}, "updatedAt")).toBe(false);
      expect(Object.hasOwn(items[2] ?? {}, "updatedAt")).toBe(false);
      expect(Object.hasOwn(items[3] ?? {}, "updatedAt")).toBe(false);
      const v11Cleaned = migrateV10ToV11(cleanedResult.state);
      expect(v11Cleaned.ok).toBe(true);
      if (v11Cleaned.ok) {
        const v12Cleaned = migrateV11ToV12(v11Cleaned.state);
        expect(v12Cleaned.ok).toBe(true);
        if (v12Cleaned.ok) {
          const v13Cleaned = migrateV12ToV13(v12Cleaned.state);
          expect(v13Cleaned.ok).toBe(true);
          if (v13Cleaned.ok) {
            expect(validateAppState(v13Cleaned.state).ok).toBe(true);
          }
        }
      }
    }

    // Non-record or all-invalid deletedItems / fieldUpdatedAt are omitted completely.
    const allInvalidMaps = {
      schemaVersion: 9,
      seeded: false,
      items: [makeSampleItem({ id: "only-live" })],
      deletedItems: { "only-live": 100, "  ": 200 },
      profile: {
        ...sample.profile,
        fieldUpdatedAt: { unknownKey: 100, sizingNotes: -1 },
      },
    };
    const emptiedResult = migrateV9ToV10(allInvalidMaps);
    expect(emptiedResult.ok).toBe(true);
    if (emptiedResult.ok) {
      expect(Object.hasOwn(emptiedResult.state, "deletedItems")).toBe(false);
      expect(
        isRecord(emptiedResult.state.profile) &&
          Object.hasOwn(emptiedResult.state.profile, "fieldUpdatedAt"),
      ).toBe(false);
      const v11Emptied = migrateV10ToV11(emptiedResult.state);
      expect(v11Emptied.ok).toBe(true);
      if (v11Emptied.ok) {
        const v12Emptied = migrateV11ToV12(v11Emptied.state);
        expect(v12Emptied.ok).toBe(true);
        if (v12Emptied.ok) {
          const v13Emptied = migrateV12ToV13(v12Emptied.state);
          expect(v13Emptied.ok).toBe(true);
          if (v13Emptied.ok) {
            expect(validateAppState(v13Emptied.state).ok).toBe(true);
          }
        }
      }
    }

    const nonRecordMaps = {
      schemaVersion: 9,
      seeded: false,
      items: [],
      deletedItems: ["bad"],
      profile: {
        ...sample.profile,
        fieldUpdatedAt: "bad",
      },
    };
    const strippedNonRecordResult = migrateV9ToV10(nonRecordMaps);
    expect(strippedNonRecordResult.ok).toBe(true);
    if (strippedNonRecordResult.ok) {
      expect(Object.hasOwn(strippedNonRecordResult.state, "deletedItems")).toBe(
        false,
      );
      expect(
        isRecord(strippedNonRecordResult.state.profile) &&
          Object.hasOwn(
            strippedNonRecordResult.state.profile,
            "fieldUpdatedAt",
          ),
      ).toBe(false);
      const v11Stripped = migrateV10ToV11(strippedNonRecordResult.state);
      expect(v11Stripped.ok).toBe(true);
      if (v11Stripped.ok) {
        const v12Stripped = migrateV11ToV12(v11Stripped.state);
        expect(v12Stripped.ok).toBe(true);
        if (v12Stripped.ok) {
          const v13Stripped = migrateV12ToV13(v12Stripped.state);
          expect(v13Stripped.ok).toBe(true);
          if (v13Stripped.ok) {
            expect(validateAppState(v13Stripped.state).ok).toBe(true);
          }
        }
      }
    }
    expect(dateNowSpy).not.toHaveBeenCalled();
  });

  it("migrateV10ToV11 is pure, preserves valid multi-finish values, leaves absent keys absent, and strips invalid or ineligible finish values", () => {
    const sample = makeSampleState();
    const v10State = Object.freeze({
      schemaVersion: 10,
      seeded: true,
      items: Object.freeze([
        Object.freeze({
          ...makeSampleItem({
            id: "watch-valid",
            category: "Accessories",
            garmentType: "watch",
            colorName: "Black",
            colorHex: "#1C1E21",
          }),
          finish: "textile",
        }),
        Object.freeze({
          ...makeSampleItem({
            id: "sneakers-absent",
            category: "Shoes",
            garmentType: "sneakers",
            colorName: "Soft White",
            colorHex: "#F4F3EE",
          }),
        }),
        Object.freeze({
          ...makeSampleItem({
            id: "belt-invalid-metal",
            category: "Accessories",
            garmentType: "belt",
          }),
          finish: "metal",
        }),
        Object.freeze({
          ...makeSampleItem({
            id: "boots-single-finish",
            category: "Shoes",
            garmentType: "boots",
          }),
          finish: "smooth-leather",
        }),
        Object.freeze({
          ...makeSampleItem({
            id: "jeans-non-finish",
            category: "Bottoms",
            garmentType: "jeans",
          }),
          finish: "textile",
        }),
        Object.freeze({
          ...makeSampleItem({
            id: "watch-junk-null",
            category: "Accessories",
            garmentType: "watch",
          }),
          finish: null,
        }),
        Object.freeze({
          ...makeSampleItem({
            id: "watch-junk-proto",
            category: "Accessories",
            garmentType: "watch",
          }),
          finish: "__proto__",
        }),
        Object.freeze({
          ...makeSampleItem({
            id: "watch-junk-undefined",
            category: "Accessories",
            garmentType: "watch",
          }),
          finish: undefined,
        }),
      ]),
      profile: Object.freeze({ ...sample.profile }),
    });
    const snapshot = structuredClone(v10State);

    const stepResult = migrateV10ToV11(v10State);
    expect(v10State).toEqual(snapshot);
    expect(stepResult.ok).toBe(true);
    if (!stepResult.ok) return;

    expect(stepResult.state.schemaVersion).toBe(11);
    const items = stepResult.state.items as Array<Record<string, unknown>>;
    const byId = new Map(items.map((item) => [item.id, item]));
    expect(byId.get("watch-valid")?.finish).toBe("textile");
    for (const strippedId of [
      "sneakers-absent",
      "belt-invalid-metal",
      "boots-single-finish",
      "jeans-non-finish",
      "watch-junk-null",
      "watch-junk-proto",
      "watch-junk-undefined",
    ]) {
      expect(
        Object.hasOwn(byId.get(strippedId) ?? {}, "finish"),
        strippedId,
      ).toBe(false);
    }

    const v12StepResult = migrateV11ToV12(stepResult.state);
    expect(v12StepResult.ok).toBe(true);
    if (!v12StepResult.ok) return;
    const v13StepResult = migrateV12ToV13(v12StepResult.state);
    expect(v13StepResult.ok).toBe(true);
    if (!v13StepResult.ok) return;
    const validated = validateAppState(v13StepResult.state);
    expect(validated.ok).toBe(true);
  });

  it("loads and migrates v11-silhouette-consolidation.json to v13 and migrates v12-consolidated-silhouettes.json forward read-only", () => {
    const v11Raw = readStorageFixture("v11-silhouette-consolidation.json");
    const v11Parsed: unknown = JSON.parse(v11Raw);
    const v11Snapshot = structuredClone(v11Parsed);

    const migrated = migrateAppState(v11Parsed);
    expect(v11Parsed).toEqual(v11Snapshot);
    expect(migrated.ok).toBe(true);
    if (migrated.ok) {
      expect(migrated.fromVersion).toBe(11);
      expect(migrated.toVersion).toBe(13);
      expect(migrated.migrated).toBe(true);

      const validated = validateAppState(migrated.data);
      expect(validated.ok).toBe(true);
      if (validated.ok) {
        expect(validated.state.schemaVersion).toBe(13);
        const byId = new Map(
          validated.state.items.map((item) => [item.id, item]),
        );
        expect(byId.get("v11-henley-1")).toMatchObject({
          id: "v11-henley-1",
          title: "Olive Thermal Henley",
          garmentType: "long-sleeve-tee",
          notes: "Waffle knit, three-button placket",
          colorName: "Olive",
          colorHex: "#5B6148",
          season: "Cold",
          status: "Owned",
          updatedAt: 1735200000000,
        });
        expect(byId.get("v11-quarter-zip-1")).toMatchObject({
          id: "v11-quarter-zip-1",
          title: "Charcoal Merino Quarter-Zip",
          garmentType: "sweater",
          notes: "Replace pilled collar zipper",
          colorName: "Charcoal",
          colorHex: "#3B4046",
          season: "Cold",
          status: "Upgrade",
          updatedAt: 1735200050000,
        });
        expect(byId.get("v11-ocbd-1")).toMatchObject({
          id: "v11-ocbd-1",
          title: "Light Blue OCBD",
          garmentType: "button-down",
          notes: "Heavy Oxford cloth, locker loop",
          colorName: "Light Blue",
          colorHex: "#A6C2D9",
          season: "Year-Round",
          status: "Need",
          updatedAt: 1735200100000,
        });
        expect(byId.get("v11-watch-1")).toMatchObject({
          id: "v11-watch-1",
          garmentType: "watch",
          finish: "textile",
          updatedAt: 1735200150000,
        });
      }
    }

    const importedV11 = importStateJson(v11Raw);
    expect(importedV11.ok).toBe(true);
    window.localStorage.setItem(STORAGE_KEY, v11Raw);
    const loadedV11 = loadAppState();
    expect(loadedV11.storageError).toBeNull();
    if (importedV11.ok) {
      expect(loadedV11.state).toEqual(importedV11.state);
    }
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(v11Raw);

    const v12Raw = readStorageFixture("v12-consolidated-silhouettes.json");
    const v12Parsed: unknown = JSON.parse(v12Raw);
    // The v12 fixture is one step behind current: it migrates forward (no
    // colorFallbackFrom keys anywhere, so the v12→v13 step only stamps the
    // version) instead of being the terminal version it was pre-v13.
    const migratedV12 = migrateAppState(v12Parsed);
    expect(migratedV12).toEqual({
      ok: true,
      fromVersion: 12,
      toVersion: 13,
      migrated: true,
      data: isRecord(v12Parsed)
        ? { ...v12Parsed, schemaVersion: 13 }
        : v12Parsed,
    });
    if (migratedV12.ok) {
      const validatedV12 = validateAppState(migratedV12.data);
      expect(validatedV12.ok).toBe(true);
    }
    const importedV12 = importStateJson(v12Raw);
    expect(importedV12.ok).toBe(true);
    window.localStorage.setItem(STORAGE_KEY, v12Raw);
    const loadedV12 = loadAppState();
    expect(loadedV12.storageError).toBeNull();
    if (importedV12.ok) {
      expect(loadedV12.state).toEqual(importedV12.state);
    }
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(v12Raw);
  });

  it("migrateV11ToV12 is pure, remaps henley/quarter-zip/ocbd preserving all metadata and sibling finish, ignores prototype keys, and enforces strict v12 rejection (#201)", () => {
    const sample = makeSampleState();
    const v11State = Object.freeze({
      schemaVersion: 11,
      seeded: true,
      items: Object.freeze([
        Object.freeze({
          id: "mig-henley",
          title: "Olive Thermal Henley",
          category: "Base Tops",
          garmentType: "henley",
          colorName: "Olive",
          colorHex: "#5B6148",
          season: "Cold",
          status: "Owned",
          notes: "Waffle knit, three-button placket",
          updatedAt: 1735200000000,
        }),
        Object.freeze({
          id: "mig-qzip",
          title: "Charcoal Merino Quarter-Zip",
          category: "Layers & Outerwear",
          garmentType: "quarter-zip",
          colorName: "Charcoal",
          colorHex: "#3B4046",
          season: "Cold",
          status: "Upgrade",
          notes: "Replace pilled collar zipper",
          updatedAt: 1735200050000,
        }),
        Object.freeze({
          id: "mig-ocbd",
          title: "Light Blue OCBD",
          category: "Base Tops",
          garmentType: "ocbd",
          colorName: "Light Blue",
          colorHex: "#A6C2D9",
          season: "Year-Round",
          status: "Need",
          notes: "Heavy Oxford cloth, locker loop",
          updatedAt: 1735200100000,
        }),
        Object.freeze({
          id: "mig-watch",
          title: "Black Field Watch",
          category: "Accessories",
          garmentType: "watch",
          colorName: "Black",
          colorHex: "#1C1E21",
          season: "Year-Round",
          status: "Owned",
          notes: "NATO strap",
          finish: "textile",
          updatedAt: 1735200150000,
        }),
      ]),
      profile: Object.freeze({ ...sample.profile }),
    });
    const snapshot = structuredClone(v11State);

    const stepResult = migrateV11ToV12(v11State);
    expect(v11State).toEqual(snapshot);
    expect(stepResult.ok).toBe(true);
    if (!stepResult.ok) return;

    expect(stepResult.state.schemaVersion).toBe(12);
    // The v12 step output is one version behind current — take the v12→v13
    // step before validating against the live contract.
    const v13Step = migrateV12ToV13(stepResult.state);
    expect(v13Step.ok).toBe(true);
    if (!v13Step.ok) return;
    const validated = validateAppState(v13Step.state);
    expect(validated.ok).toBe(true);
    if (!validated.ok) return;

    const byId = new Map(validated.state.items.map((item) => [item.id, item]));
    expect(byId.get("mig-henley")).toEqual({
      id: "mig-henley",
      title: "Olive Thermal Henley",
      category: "Base Tops",
      garmentType: "long-sleeve-tee",
      colorName: "Olive",
      colorHex: "#5B6148",
      season: "Cold",
      status: "Owned",
      notes: "Waffle knit, three-button placket",
      updatedAt: 1735200000000,
    });
    expect(byId.get("mig-qzip")).toEqual({
      id: "mig-qzip",
      title: "Charcoal Merino Quarter-Zip",
      category: "Layers & Outerwear",
      garmentType: "sweater",
      colorName: "Charcoal",
      colorHex: "#3B4046",
      season: "Cold",
      status: "Upgrade",
      notes: "Replace pilled collar zipper",
      updatedAt: 1735200050000,
    });
    expect(byId.get("mig-ocbd")).toEqual({
      id: "mig-ocbd",
      title: "Light Blue OCBD",
      category: "Base Tops",
      garmentType: "button-down",
      colorName: "Light Blue",
      colorHex: "#A6C2D9",
      season: "Year-Round",
      status: "Need",
      notes: "Heavy Oxford cloth, locker loop",
      updatedAt: 1735200100000,
    });
    expect(byId.get("mig-watch")).toEqual({
      id: "mig-watch",
      title: "Black Field Watch",
      category: "Accessories",
      garmentType: "watch",
      colorName: "Black",
      colorHex: "#1C1E21",
      season: "Year-Round",
      status: "Owned",
      notes: "NATO strap",
      finish: "textile",
      updatedAt: 1735200150000,
    });

    // Read-only loadAppState behavior on localStorage
    const rawV11 = JSON.stringify(v11State);
    window.localStorage.setItem(STORAGE_KEY, rawV11);
    const loadedV11 = loadAppState();
    expect(loadedV11.storageError).toBeNull();
    expect(loadedV11.state).toEqual(validated.state);
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(rawV11);

    // Hostile prototype keys passed as garmentType are never remapped
    for (const protoKey of ["toString", "__proto__"] as const) {
      const hostileState = {
        schemaVersion: 11,
        seeded: false,
        items: [
          {
            ...makeSampleItem({ id: `hostile-${protoKey}` }),
            garmentType: protoKey,
          },
        ],
        profile: { ...sample.profile },
      };
      const hostileStep = migrateV11ToV12(hostileState);
      expect(hostileStep.ok).toBe(true);
      if (hostileStep.ok) {
        const hostileV13 = migrateV12ToV13(hostileStep.state);
        expect(hostileV13.ok).toBe(true);
        if (hostileV13.ok) {
          const items = hostileV13.state.items as Array<
            Record<string, unknown>
          >;
          expect(items[0]?.garmentType).toBe(protoKey);
          // Rejection comes from the garmentType contract, not a stale
          // schemaVersion: the payload is fully migrated first.
          expect(validateAppState(hostileV13.state).ok).toBe(false);
        }
      }
    }

    // Strict current-version rejection: payloads declaring the current
    // schemaVersion with legacy silhouettes fail validateAppState,
    // importStateJson, and loadAppState without mutating localStorage.
    for (const legacyType of ["henley", "quarter-zip", "ocbd"] as const) {
      const currentLegacy = {
        schemaVersion: SCHEMA_VERSION,
        seeded: true,
        items: [
          {
            ...makeSampleItem({ id: `v12-${legacyType}` }),
            category:
              legacyType === "quarter-zip" ? "Layers & Outerwear" : "Base Tops",
            garmentType: legacyType,
          },
        ],
        profile: { ...sample.profile },
      };
      const validatedLegacy = validateAppState(currentLegacy);
      expect(validatedLegacy.ok, legacyType).toBe(false);
      if (!validatedLegacy.ok) {
        expect(validatedLegacy.error).toContain("garmentType");
      }

      const rawLegacy = JSON.stringify(currentLegacy);
      const importedLegacy = importStateJson(rawLegacy);
      expect(importedLegacy.ok, legacyType).toBe(false);
      if (!importedLegacy.ok) {
        expect(importedLegacy.error).toContain("garmentType");
      }

      window.localStorage.setItem(STORAGE_KEY, rawLegacy);
      const loadedLegacy = loadAppState();
      expect(loadedLegacy.storageError, legacyType).not.toBeNull();
      expect(loadedLegacy.storageError).toContain("garmentType");
      expect(window.localStorage.getItem(STORAGE_KEY)).toBe(rawLegacy);
    }
  });

  it("validateAppState enforces strict v11 item.finish contracts", () => {
    const validCases: WardrobeItem[] = [
      makeSampleItem({
        id: "watch-metal",
        category: "Accessories",
        garmentType: "watch",
        finish: "metal",
      }),
      makeSampleItem({
        id: "belt-suede",
        category: "Accessories",
        garmentType: "belt",
        finish: "suede",
      }),
      makeSampleItem({
        id: "sneakers-textile",
        category: "Shoes",
        garmentType: "sneakers",
        finish: "textile",
      }),
      makeSampleItem({
        id: "loafers-leather",
        category: "Shoes",
        garmentType: "loafers",
        finish: "smooth-leather",
      }),
      makeSampleItem({
        id: "flats-suede",
        category: "Shoes",
        garmentType: "flats",
        finish: "suede",
      }),
      makeSampleItem({
        id: "sandals-leather",
        category: "Shoes",
        garmentType: "sandals",
        finish: "smooth-leather",
      }),
    ];
    const validState = makeSampleState({ items: validCases });
    expect(validateAppState(validState)).toEqual({
      ok: true,
      state: validState,
    });
    expect(importStateJson(exportStateJson(validState))).toEqual({
      ok: true,
      state: validState,
    });

    const invalidCases: Array<{
      label: string;
      item: Record<string, unknown>;
      errorIncludes: string;
    }> = [
      {
        label: "unknown enum",
        item: {
          ...makeSampleItem({ category: "Accessories", garmentType: "watch" }),
          finish: "canvas",
        },
        errorIncludes: "items[0].finish",
      },
      {
        label: "null",
        item: {
          ...makeSampleItem({ category: "Accessories", garmentType: "watch" }),
          finish: null,
        },
        errorIncludes: "items[0].finish",
      },
      {
        label: "__proto__",
        item: {
          ...makeSampleItem({ category: "Accessories", garmentType: "watch" }),
          finish: "__proto__",
        },
        errorIncludes: "items[0].finish",
      },
      {
        label: "non-string object",
        item: {
          ...makeSampleItem({ category: "Accessories", garmentType: "watch" }),
          finish: { toString: null },
        },
        errorIncludes: "items[0].finish",
      },
      {
        label: "single-finish boots + smooth-leather",
        item: {
          ...makeSampleItem({ category: "Shoes", garmentType: "boots" }),
          finish: "smooth-leather",
        },
        errorIncludes: "only valid for multi-finish items",
      },
      {
        label: "non-finish jeans + textile",
        item: {
          ...makeSampleItem({ category: "Bottoms", garmentType: "jeans" }),
          finish: "textile",
        },
        errorIncludes: "only valid for multi-finish items",
      },
      {
        label: "ineligible belt + metal",
        item: {
          ...makeSampleItem({ category: "Accessories", garmentType: "belt" }),
          finish: "metal",
        },
        errorIncludes: 'not valid for garmentType "belt"',
      },
    ];

    for (const testCase of invalidCases) {
      const result = validateAppState({
        ...makeSampleState(),
        items: [testCase.item],
      });
      expect(result.ok, testCase.label).toBe(false);
      if (!result.ok) {
        expect(result.error, testCase.label).toContain(testCase.errorIncludes);
      }
    }
  });
});
