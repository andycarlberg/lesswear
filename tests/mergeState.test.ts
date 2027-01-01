import { describe, expect, it } from "vitest";
import { mergeAppState, replayLocalChanges } from "@/lib/mergeState";
import {
  createDefaultState,
  importStateJson,
  validateAppState,
} from "@/lib/storage";
import {
  type AppState,
  BLACK_WHITE_RESULTS,
  CLIMATES,
  COLOR_APPETITES,
  type DeletedItemTombstones,
  EYE_COLORS,
  GARMENT_CATEGORY_BY_TYPE,
  HAIR_COLORS,
  ITEM_STATUSES,
  PALETTE_HARMONIES,
  PALETTE_IDS,
  PALETTE_VIBRANCIES,
  PROFILE_SYNC_FIELDS,
  type ProfileFieldTimestamps,
  type RecommenderAnswers,
  type ReferenceProfile,
  SCHEMA_VERSION,
  SEARCH_ENGINES,
  SEASONS,
  SIZABLE_CATEGORIES,
  SKIN_DEPTHS,
  type SockGarmentType,
  type StarterRoutine,
  TIER_COVERAGES,
  UNDERTONES,
  WARDROBE_TRACKS,
  type WardrobeItem,
} from "@/types/wardrobe";

function makeItem(overrides: Partial<WardrobeItem> = {}): WardrobeItem {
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

function makeSockItem(overrides: Partial<WardrobeItem> = {}): WardrobeItem {
  const ownedCount = overrides.ownedCount ?? 1;
  const targetCount = overrides.targetCount ?? 3;
  return {
    id: "sock-1",
    title: "Light Gray Crew Socks",
    category: "Accessories",
    garmentType: "crew-socks",
    colorName: "Light Gray",
    colorHex: "#9FA6AD",
    season: "Cold",
    status: ownedCount >= targetCount ? "Owned" : "Need",
    notes: "",
    ownedCount,
    targetCount,
    ...overrides,
  };
}

function makeState(overrides: Partial<AppState> = {}): AppState {
  const base = createDefaultState("mid-cool");
  return {
    ...base,
    ...overrides,
    profile: overrides.profile ?? base.profile,
  };
}

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === "object") {
    Object.freeze(value);
    for (const key of Object.keys(value as Record<string, unknown>)) {
      deepFreeze((value as Record<string, unknown>)[key]);
    }
  }
  return value;
}

function compareCodeUnits(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

function canonicalizeState(state: AppState): AppState {
  const items = [...state.items]
    .sort((a, b) => compareCodeUnits(a.id, b.id))
    .map((item) => {
      const cloned: WardrobeItem = {
        id: item.id,
        title: item.title,
        category: item.category,
        garmentType: item.garmentType,
        colorName: item.colorName,
        colorHex: item.colorHex,
        season: item.season,
        status: item.status,
        notes: item.notes,
      };
      if (item.finish !== undefined) cloned.finish = item.finish;
      if (item.colorEdited !== undefined) cloned.colorEdited = item.colorEdited;
      if (item.colorFallbackFrom !== undefined) {
        cloned.colorFallbackFrom = item.colorFallbackFrom;
      }
      if (item.ownedCount !== undefined) cloned.ownedCount = item.ownedCount;
      if (item.targetCount !== undefined) cloned.targetCount = item.targetCount;
      if (item.targetEdited !== undefined) {
        cloned.targetEdited = item.targetEdited;
      }
      if (item.notesEdited !== undefined) cloned.notesEdited = item.notesEdited;
      if (item.updatedAt !== undefined) cloned.updatedAt = item.updatedAt;
      return cloned;
    });

  const profile: ReferenceProfile = {
    activePaletteId: state.profile.activePaletteId,
    sizingNotes: state.profile.sizingNotes,
    customRules: state.profile.customRules,
  };
  if (state.profile.wardrobeTrack !== undefined) {
    profile.wardrobeTrack = state.profile.wardrobeTrack;
  }
  if (state.profile.searchEngine !== undefined) {
    profile.searchEngine = state.profile.searchEngine;
  }
  if (state.profile.colorAppetite !== undefined) {
    profile.colorAppetite = state.profile.colorAppetite;
  }
  if (state.profile.paletteVibrancy !== undefined) {
    profile.paletteVibrancy = state.profile.paletteVibrancy;
  }
  if (state.profile.paletteHarmony !== undefined) {
    profile.paletteHarmony = state.profile.paletteHarmony;
  }
  if (state.profile.paletteGuideAnswers !== undefined) {
    profile.paletteGuideAnswers = { ...state.profile.paletteGuideAnswers };
  }
  if (state.profile.categorySizes !== undefined) {
    const sizes: Partial<Record<(typeof SIZABLE_CATEGORIES)[number], string>> =
      {};
    for (const cat of SIZABLE_CATEGORIES) {
      const val = state.profile.categorySizes[cat];
      if (val !== undefined) sizes[cat] = val;
    }
    profile.categorySizes = sizes;
  }
  if (state.profile.legacySockNotes !== undefined) {
    profile.legacySockNotes = state.profile.legacySockNotes;
  }
  if (state.profile.starterRoutine !== undefined) {
    profile.starterRoutine = {
      coverage: { ...state.profile.starterRoutine.coverage },
      climate: state.profile.starterRoutine.climate,
    };
  }
  if (state.profile.fieldUpdatedAt !== undefined) {
    const timestamps: ProfileFieldTimestamps = {};
    for (const field of PROFILE_SYNC_FIELDS) {
      const ts = state.profile.fieldUpdatedAt[field];
      if (ts !== undefined && ts > 0) {
        timestamps[field] = ts;
      }
    }
    if (Object.keys(timestamps).length > 0) {
      profile.fieldUpdatedAt = timestamps;
    }
  }

  const canonical: AppState = {
    schemaVersion: SCHEMA_VERSION,
    seeded: state.seeded,
    items,
    profile,
  };

  if (state.deletedItems !== undefined) {
    const sortedKeys = Object.keys(state.deletedItems).sort(compareCodeUnits);
    if (sortedKeys.length > 0) {
      const deletedItems: DeletedItemTombstones = {};
      for (const key of sortedKeys) {
        const ts = state.deletedItems[key];
        if (ts !== undefined) {
          Object.defineProperty(deletedItems, key, {
            value: ts,
            enumerable: true,
            writable: true,
            configurable: true,
          });
        }
      }
      canonical.deletedItems = deletedItems;
    }
  }

  return canonical;
}

describe("mergeAppState unit tests", () => {
  it("sets schemaVersion to SCHEMA_VERSION and computes seeded as logical OR", () => {
    const unseeded = makeState({ seeded: false });
    const seeded = makeState({ seeded: true });

    expect(mergeAppState(unseeded, unseeded).schemaVersion).toBe(
      SCHEMA_VERSION,
    );
    expect(mergeAppState(unseeded, unseeded).seeded).toBe(false);
    expect(mergeAppState(unseeded, seeded).seeded).toBe(true);
    expect(mergeAppState(seeded, unseeded).seeded).toBe(true);
    expect(mergeAppState(seeded, seeded).seeded).toBe(true);
  });

  it("merges multi-device non-conflicting item adds and sorts by code-unit id", () => {
    const local = makeState({
      seeded: true,
      items: [
        makeItem({ id: "item-2", title: "White Tee", updatedAt: 1000 }),
        makeItem({ id: "a-item", title: "Lowercase a", updatedAt: 1000 }),
      ],
    });
    const remote = makeState({
      seeded: true,
      items: [
        makeItem({ id: "item-10", title: "Chinos", updatedAt: 1200 }),
        makeItem({ id: "Z-item", title: "Uppercase Z", updatedAt: 1200 }),
      ],
    });

    const merged = mergeAppState(local, remote);
    expect(merged.items.map((item) => item.id)).toEqual([
      "Z-item",
      "a-item",
      "item-10",
      "item-2",
    ]);
    expect(validateAppState(merged).ok).toBe(true);
  });

  it("resolves live item edits and status changes by higher updatedAt and deterministic tie-break", () => {
    const olderLocal = makeState({
      items: [
        makeItem({
          id: "item-1",
          status: "Need",
          notes: "Old note",
          updatedAt: 1000,
        }),
      ],
    });
    const newerRemote = makeState({
      items: [
        makeItem({
          id: "item-1",
          status: "Owned",
          notes: "Bought in store",
          updatedAt: 2000,
        }),
      ],
    });

    expect(mergeAppState(olderLocal, newerRemote).items[0]).toEqual(
      newerRemote.items[0],
    );
    expect(mergeAppState(newerRemote, olderLocal).items[0]).toEqual(
      newerRemote.items[0],
    );

    // Exact timestamp tie with differing content must be order-independent (never "local wins").
    const tieA = makeState({
      items: [
        makeItem({
          id: "item-1",
          status: "Need",
          notes: "Alpha",
          updatedAt: 1500,
        }),
      ],
    });
    const tieB = makeState({
      items: [
        makeItem({
          id: "item-1",
          status: "Upgrade",
          notes: "Zulu",
          updatedAt: 1500,
        }),
      ],
    });

    const ab = mergeAppState(tieA, tieB);
    const ba = mergeAppState(tieB, tieA);
    expect(ab).toStrictEqual(ba);
    expect(
      ab.items[0]?.notes === "Alpha" || ab.items[0]?.notes === "Zulu",
    ).toBe(true);
  });

  it("merges sock quantity edits atomically by item timestamp and preserves sock contract", () => {
    const olderSock = makeSockItem({
      id: "sock-1",
      ownedCount: 1,
      targetCount: 3,
      status: "Need",
      updatedAt: 1000,
    });
    const newerSock = makeSockItem({
      id: "sock-1",
      ownedCount: 3,
      targetCount: 3,
      targetEdited: true,
      notesEdited: true,
      notes: "Merino wool",
      status: "Owned",
      updatedAt: 2500,
    });

    const localOlder = makeState({ items: [olderSock] });
    const remoteNewer = makeState({ items: [newerSock] });

    const merged = mergeAppState(localOlder, remoteNewer);
    expect(merged.items[0]).toEqual(newerSock);
    expect(validateAppState(merged).ok).toBe(true);

    // Equal-timestamp tie on sock items never mixes ownedCount/targetCount across versions.
    const tieSockA = makeSockItem({
      id: "sock-1",
      ownedCount: 0,
      targetCount: 2,
      status: "Need",
      updatedAt: 3000,
    });
    const tieSockB = makeSockItem({
      id: "sock-1",
      ownedCount: 4,
      targetCount: 4,
      status: "Owned",
      updatedAt: 3000,
    });
    const tieMerged = mergeAppState(
      makeState({ items: [tieSockA] }),
      makeState({ items: [tieSockB] }),
    );
    expect(tieMerged.items).toHaveLength(1);
    expect([tieSockA, tieSockB]).toContainEqual(tieMerged.items[0]);
    expect(tieMerged).toStrictEqual(
      mergeAppState(
        makeState({ items: [tieSockB] }),
        makeState({ items: [tieSockA] }),
      ),
    );
    expect(validateAppState(tieMerged).ok).toBe(true);
  });

  it("handles deletes and tombstones: newer tombstone wins, newer live edit resurrects, equal-ms tie delete wins", () => {
    // 1. Tombstone beats older live edit
    const liveOld = makeState({
      items: [makeItem({ id: "item-1", updatedAt: 1000 })],
    });
    const deletedNew = makeState({
      deletedItems: { "item-1": 2000 },
    });
    const tombstoneWins = mergeAppState(liveOld, deletedNew);
    expect(tombstoneWins.items).toEqual([]);
    expect(tombstoneWins.deletedItems).toEqual({ "item-1": 2000 });
    expect(mergeAppState(deletedNew, liveOld)).toStrictEqual(tombstoneWins);

    // 2. Newer live edit beats older tombstone
    const liveNew = makeState({
      items: [makeItem({ id: "item-1", updatedAt: 3000 })],
    });
    const liveWins = mergeAppState(liveNew, deletedNew);
    expect(liveWins.items).toEqual(liveNew.items);
    expect(Object.hasOwn(liveWins, "deletedItems")).toBe(false);
    expect(mergeAppState(deletedNew, liveNew)).toStrictEqual(liveWins);

    // 3. Equal-ms tie between live and deleted -> delete wins (including 0 === 0)
    const liveTie = makeState({
      items: [makeItem({ id: "item-1", updatedAt: 2000 })],
    });
    const tieDeleteWins = mergeAppState(liveTie, deletedNew);
    expect(tieDeleteWins.items).toEqual([]);
    expect(tieDeleteWins.deletedItems).toEqual({ "item-1": 2000 });

    const unstampedLive = makeState({
      items: [makeItem({ id: "item-legacy" })],
    });
    const epochZeroDelete = makeState({
      deletedItems: { "item-legacy": 0 },
    });
    const zeroTieDeleteWins = mergeAppState(unstampedLive, epochZeroDelete);
    expect(zeroTieDeleteWins.items).toEqual([]);
    expect(zeroTieDeleteWins.deletedItems).toEqual({ "item-legacy": 0 });

    // 4. Both deleted -> max tombstone timestamp, keys sorted, empty deletedItems omitted
    const delA = makeState({
      deletedItems: { "z-id": 100, "a-id": 500 },
    });
    const delB = makeState({
      deletedItems: { "z-id": 300, "M-id": 200 },
    });
    const bothDeleted = mergeAppState(delA, delB);
    expect(Object.keys(bothDeleted.deletedItems ?? {})).toEqual([
      "M-id",
      "a-id",
      "z-id",
    ]);
    expect(bothDeleted.deletedItems).toEqual({
      "M-id": 200,
      "a-id": 500,
      "z-id": 300,
    });

    const emptyDeleted = mergeAppState(
      makeState({ deletedItems: {} }),
      makeState({ deletedItems: {} }),
    );
    expect(Object.hasOwn(emptyDeleted, "deletedItems")).toBe(false);
  });

  it("merges profile fields per field with timestamps, defined-over-undefined tie-break, and canonical JSON tie-break", () => {
    const routineA: StarterRoutine = {
      coverage: {
        lounge: "3-5-days",
        everyday: "7-10-days",
        "smart-casual": "1-2-days",
        "business-casual": "never",
        formal: "never",
      },
      climate: "four-season",
    };
    const routineB: StarterRoutine = {
      climate: "mostly-warm",
      coverage: {
        formal: "rarely",
        "business-casual": "1-2-days",
        "smart-casual": "3-5-days",
        everyday: "3-5-days",
        lounge: "1-2-days",
      },
    };
    const answersA: RecommenderAnswers = {
      skinDepth: "fair",
      hairColor: "blonde-light",
      eyeColor: "bright-light",
      undertone: "cool",
      blackWhiteTest: "sharp",
      colorAppetite: "minimal",
    };

    const local = makeState({
      profile: {
        activePaletteId: "deep-cool",
        wardrobeTrack: "womenswear",
        searchEngine: "google",
        colorAppetite: "rich",
        sizingNotes: "Tops: S",
        customRules: "Wool only",
        categorySizes: { "Base Tops": "S", Bottoms: "28" },
        starterRoutine: routineA,
        fieldUpdatedAt: {
          activePaletteId: 500,
          wardrobeTrack: 100,
          searchEngine: 400,
          colorAppetite: 200,
          sizingNotes: 300,
          customRules: 100,
          categorySizes: 250,
          starterRoutine: 150,
        },
      },
    });

    const remote = makeState({
      profile: {
        activePaletteId: "light-warm",
        wardrobeTrack: "menswear",
        searchEngine: "duckduckgo",
        paletteVibrancy: "muted",
        paletteHarmony: "tonal",
        paletteGuideAnswers: answersA,
        sizingNotes: "Tops: M",
        legacySockNotes: "No-show only",
        customRules: "Cotton & linen",
        categorySizes: { Bottoms: "32x30", Shoes: "10" },
        starterRoutine: routineB,
        fieldUpdatedAt: {
          activePaletteId: 100,
          wardrobeTrack: 600,
          searchEngine: 200,
          paletteVibrancy: 350,
          paletteHarmony: 350,
          paletteGuideAnswers: 350,
          sizingNotes: 100,
          legacySockNotes: 350,
          customRules: 450,
          categorySizes: 250,
          starterRoutine: 400,
        },
      },
    });

    const mergedLR = mergeAppState(local, remote);
    const mergedRL = mergeAppState(remote, local);
    expect(mergedLR).toStrictEqual(mergedRL);
    expect(validateAppState(mergedLR).ok).toBe(true);

    expect(mergedLR.profile.activePaletteId).toBe("deep-cool");
    expect(mergedLR.profile.wardrobeTrack).toBe("menswear");
    expect(mergedLR.profile.searchEngine).toBe("google");
    expect(mergedLR.profile.colorAppetite).toBe("rich");
    expect(mergedLR.profile.paletteVibrancy).toBe("muted");
    expect(mergedLR.profile.paletteHarmony).toBe("tonal");
    expect(mergedLR.profile.paletteGuideAnswers).toEqual(answersA);
    expect(mergedLR.profile.sizingNotes).toBe("Tops: S");
    expect(mergedLR.profile.legacySockNotes).toBe("No-show only");
    expect(mergedLR.profile.customRules).toBe("Cotton & linen");
    expect(mergedLR.profile.starterRoutine).toEqual(routineB);
    expect(mergedLR.profile.fieldUpdatedAt).toEqual({
      activePaletteId: 500,
      wardrobeTrack: 600,
      searchEngine: 400,
      colorAppetite: 200,
      paletteVibrancy: 350,
      paletteHarmony: 350,
      paletteGuideAnswers: 350,
      categorySizes: 250,
      sizingNotes: 300,
      legacySockNotes: 350,
      customRules: 450,
      starterRoutine: 400,
    });

    // Equal timestamp: defined beats undefined regardless of argument order.
    const withOptional = makeState({
      profile: {
        activePaletteId: "mid-cool",
        wardrobeTrack: "gender-neutral",
        sizingNotes: "",
        customRules: "",
        fieldUpdatedAt: { wardrobeTrack: 50 },
      },
    });
    const withoutOptional = makeState({
      profile: {
        activePaletteId: "mid-cool",
        sizingNotes: "",
        customRules: "",
        fieldUpdatedAt: { wardrobeTrack: 50 },
      },
    });
    expect(
      mergeAppState(withOptional, withoutOptional).profile.wardrobeTrack,
    ).toBe("gender-neutral");
    expect(
      mergeAppState(withoutOptional, withOptional).profile.wardrobeTrack,
    ).toBe("gender-neutral");

    // Key insertion order independence on equal canonical JSON.
    const sizesKeyOrderA = makeState({
      profile: {
        activePaletteId: "mid-cool",
        sizingNotes: "",
        customRules: "",
        categorySizes: { "Base Tops": "M", Bottoms: "32" },
        fieldUpdatedAt: { categorySizes: 100 },
      },
    });
    const sizesKeyOrderB = makeState({
      profile: {
        activePaletteId: "mid-cool",
        sizingNotes: "",
        customRules: "",
        categorySizes: { Bottoms: "32", "Base Tops": "M" },
        fieldUpdatedAt: { categorySizes: 100 },
      },
    });
    expect(mergeAppState(sizesKeyOrderA, sizesKeyOrderB)).toStrictEqual(
      mergeAppState(sizesKeyOrderB, sizesKeyOrderA),
    );

    // Higher timestamp wins even when clearing an optional field to undefined.
    const clearedNewer = makeState({
      profile: {
        activePaletteId: "mid-cool",
        sizingNotes: "",
        customRules: "",
        fieldUpdatedAt: { wardrobeTrack: 200 },
      },
    });
    const setOlder = makeState({
      profile: {
        activePaletteId: "mid-cool",
        wardrobeTrack: "womenswear",
        sizingNotes: "",
        customRules: "",
        fieldUpdatedAt: { wardrobeTrack: 100 },
      },
    });
    const clearedMerged = mergeAppState(clearedNewer, setOlder);
    expect(Object.hasOwn(clearedMerged.profile, "wardrobeTrack")).toBe(false);
    expect(clearedMerged.profile.fieldUpdatedAt).toEqual({
      wardrobeTrack: 200,
    });
    expect(mergeAppState(setOlder, clearedNewer)).toStrictEqual(clearedMerged);
  });

  it("treats legacy epoch 0 as older than stamped > 0 and omits empty/zero fieldUpdatedAt", () => {
    const legacy = makeState({
      items: [makeItem({ id: "item-1", status: "Need", notes: "Legacy" })],
      profile: {
        activePaletteId: "mid-cool",
        sizingNotes: "Legacy sizing",
        customRules: "Legacy rule",
        fieldUpdatedAt: { sizingNotes: 0 },
      },
    });
    const stamped = makeState({
      items: [
        makeItem({
          id: "item-1",
          status: "Owned",
          notes: "Stamped",
          updatedAt: 1,
        }),
      ],
      profile: {
        activePaletteId: "crisp-warm",
        sizingNotes: "Stamped sizing",
        customRules: "Legacy rule",
        fieldUpdatedAt: { activePaletteId: 1, sizingNotes: 1 },
      },
    });

    const merged = mergeAppState(legacy, stamped);
    expect(merged.items[0]?.status).toBe("Owned");
    expect(merged.profile.activePaletteId).toBe("crisp-warm");
    expect(merged.profile.sizingNotes).toBe("Stamped sizing");
    expect(merged.profile.fieldUpdatedAt).toEqual({
      activePaletteId: 1,
      sizingNotes: 1,
    });

    // All-zero / empty fieldUpdatedAt is omitted from merged profile.
    const mergedLegacyOnly = mergeAppState(legacy, legacy);
    expect(Object.hasOwn(mergedLegacyOnly.profile, "fieldUpdatedAt")).toBe(
      false,
    );
    expect(validateAppState(mergedLegacyOnly).ok).toBe(true);
  });

  it("does not mutate frozen inputs and isolates returned references from inputs", () => {
    const local = deepFreeze(
      makeState({
        seeded: true,
        items: [makeItem({ id: "item-1", updatedAt: 100 })],
        deletedItems: { "item-2": 50 },
        profile: {
          activePaletteId: "mid-cool",
          sizingNotes: "M",
          customRules: "None",
          categorySizes: { "Base Tops": "M" },
          paletteGuideAnswers: {
            skinDepth: "fair",
            hairColor: "medium-brown",
            eyeColor: "soft-muted",
            undertone: "neutral",
            blackWhiteTest: "unsure",
            colorAppetite: "balanced",
          },
          starterRoutine: {
            coverage: {
              lounge: "1-2-days",
              everyday: "3-5-days",
              "smart-casual": "1-2-days",
              "business-casual": "never",
              formal: "never",
            },
            climate: "four-season",
          },
          fieldUpdatedAt: { activePaletteId: 100, starterRoutine: 100 },
        },
      }),
    );
    const remote = deepFreeze(
      makeState({
        seeded: false,
        items: [makeSockItem({ id: "sock-1", updatedAt: 200 })],
        profile: {
          activePaletteId: "mid-cool",
          sizingNotes: "M",
          customRules: "None",
        },
      }),
    );

    const localSnapshot = structuredClone(local);
    const remoteSnapshot = structuredClone(remote);

    const merged = mergeAppState(local, remote);
    expect(local).toEqual(localSnapshot);
    expect(remote).toEqual(remoteSnapshot);

    // Mutating merged output does not affect frozen or non-frozen inputs.
    if (merged.items[0]) {
      merged.items[0].notes = "Mutated";
    }
    merged.items.push(makeItem({ id: "item-999" }));
    if (merged.profile.categorySizes) {
      merged.profile.categorySizes["Base Tops"] = "XL";
    }
    if (merged.profile.starterRoutine) {
      merged.profile.starterRoutine.coverage.everyday = "2-weeks";
    }
    if (merged.profile.paletteGuideAnswers) {
      // Cast copy not needed on plain mutable output object.
      merged.profile.paletteGuideAnswers = {
        ...merged.profile.paletteGuideAnswers,
        skinDepth: "deep",
      };
    }
    if (merged.deletedItems) {
      merged.deletedItems["item-2"] = 9999;
    }

    expect(local).toEqual(localSnapshot);
    expect(remote).toEqual(remoteSnapshot);
  });
});

// Deterministic PRNG (Mulberry32) for algebraic property tests.
function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(rng: () => number, options: readonly T[]): T {
  const index = Math.floor(rng() * options.length);
  const picked = options[index];
  if (picked === undefined) {
    throw new Error("Unexpected empty options array");
  }
  return picked;
}

const NON_SOCK_TYPES = ["jeans", "crewneck-tee", "blazer", "boots"] as const;
const SOCK_TYPES: readonly SockGarmentType[] = [
  "crew-socks",
  "dress-socks",
  "no-show-socks",
];
const ITEM_IDS = [
  "item-1",
  "item-2",
  "item-10",
  "Item-A",
  "sock-1",
  "sock-2",
] as const;
const NON_ZERO_OR_ZERO_TIMESTAMPS = [0, 1, 2, 3] as const;
const TOMBSTONE_TIMESTAMPS = [0, 1, 2, 3] as const;
const COLORS = [
  { name: "Dark Indigo", hex: "#243447" },
  { name: "Soft White", hex: "#F4F3EE" },
  { name: "Charcoal", hex: "#36393D" },
  { name: "Olive", hex: "#5A6552" },
] as const;

function generateRandomState(rng: () => number): AppState {
  const items: WardrobeItem[] = [];
  const deletedItems: DeletedItemTombstones = {};
  let hasDeleted = false;

  for (const id of ITEM_IDS) {
    const mode = rng();
    if (mode < 0.25) {
      // Absent
      continue;
    }
    if (mode < 0.5) {
      // Tombstone
      hasDeleted = true;
      deletedItems[id] = pick(rng, TOMBSTONE_TIMESTAMPS);
      continue;
    }

    const isSock = id.startsWith("sock-");
    const color = pick(rng, COLORS);
    const updatedAt =
      rng() < 0.25 ? undefined : pick(rng, NON_ZERO_OR_ZERO_TIMESTAMPS);
    if (isSock) {
      const garmentType = pick(rng, SOCK_TYPES);
      const targetCount = 1 + Math.floor(rng() * 5);
      const ownedCount = Math.floor(rng() * 6);
      const item: WardrobeItem = {
        id,
        title: `${color.name} ${garmentType}`,
        category: GARMENT_CATEGORY_BY_TYPE[garmentType],
        garmentType,
        colorName: color.name,
        colorHex: color.hex,
        season: pick(rng, SEASONS),
        status: ownedCount >= targetCount ? "Owned" : "Need",
        notes: rng() < 0.5 ? "" : `Sock note ${Math.floor(rng() * 3)}`,
        ownedCount,
        targetCount,
      };
      if (rng() < 0.4) item.colorEdited = rng() < 0.5;
      if (rng() < 0.4) item.targetEdited = rng() < 0.5;
      if (rng() < 0.4) item.notesEdited = rng() < 0.5;
      if (updatedAt !== undefined) item.updatedAt = updatedAt;
      items.push(item);
    } else {
      const garmentType = pick(rng, NON_SOCK_TYPES);
      const item: WardrobeItem = {
        id,
        title: `${color.name} ${garmentType}`,
        category: GARMENT_CATEGORY_BY_TYPE[garmentType],
        garmentType,
        colorName: color.name,
        colorHex: color.hex,
        season: pick(rng, SEASONS),
        status: pick(rng, ITEM_STATUSES),
        notes: rng() < 0.5 ? "" : `Note ${Math.floor(rng() * 4)}`,
      };
      if (rng() < 0.4) item.colorEdited = rng() < 0.5;
      if (updatedAt !== undefined) item.updatedAt = updatedAt;
      items.push(item);
    }
  }

  // Shuffle items order to test sort canonicalization.
  for (let i = items.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const current = items[i];
    const target = items[j];
    if (current !== undefined && target !== undefined) {
      items[i] = target;
      items[j] = current;
    }
  }

  const profile: ReferenceProfile = {
    activePaletteId: pick(rng, PALETTE_IDS),
    sizingNotes: pick(rng, ["", "M / 32", "L / 34"]),
    customRules: pick(rng, ["", "Natural fibers", "No dry clean"]),
  };

  if (rng() < 0.6) profile.wardrobeTrack = pick(rng, WARDROBE_TRACKS);
  if (rng() < 0.6) profile.searchEngine = pick(rng, SEARCH_ENGINES);
  if (rng() < 0.6) profile.colorAppetite = pick(rng, COLOR_APPETITES);
  if (rng() < 0.5) profile.paletteVibrancy = pick(rng, PALETTE_VIBRANCIES);
  if (rng() < 0.5) profile.paletteHarmony = pick(rng, PALETTE_HARMONIES);
  if (rng() < 0.5) {
    profile.legacySockNotes = pick(rng, ["", "Cotton crew", "Wool boot"]);
  }
  if (rng() < 0.5) {
    profile.paletteGuideAnswers = {
      skinDepth: pick(rng, SKIN_DEPTHS),
      hairColor: pick(rng, HAIR_COLORS),
      eyeColor: pick(rng, EYE_COLORS),
      undertone: pick(rng, UNDERTONES),
      blackWhiteTest: pick(rng, BLACK_WHITE_RESULTS),
      colorAppetite: pick(rng, COLOR_APPETITES),
    };
  }
  if (rng() < 0.6) {
    const sizes: Partial<Record<(typeof SIZABLE_CATEGORIES)[number], string>> =
      {};
    for (const cat of SIZABLE_CATEGORIES) {
      if (rng() < 0.5) {
        sizes[cat] = pick(rng, ["S", "M", "L", "32"]);
      }
    }
    profile.categorySizes = sizes;
  }
  if (rng() < 0.6) {
    profile.starterRoutine = {
      coverage: {
        lounge: pick(rng, TIER_COVERAGES),
        everyday: pick(rng, TIER_COVERAGES),
        "smart-casual": pick(rng, TIER_COVERAGES),
        "business-casual": pick(rng, TIER_COVERAGES),
        formal: pick(rng, TIER_COVERAGES),
      },
      climate: pick(rng, CLIMATES),
    };
  }

  const fieldUpdatedAt: ProfileFieldTimestamps = {};
  let hasFieldTimestamps = false;
  for (const field of PROFILE_SYNC_FIELDS) {
    const ts =
      rng() < 0.25 ? undefined : pick(rng, NON_ZERO_OR_ZERO_TIMESTAMPS);
    if (ts !== undefined) {
      fieldUpdatedAt[field] = ts;
      hasFieldTimestamps = true;
    }
  }
  if (hasFieldTimestamps) {
    profile.fieldUpdatedAt = fieldUpdatedAt;
  }

  const state: AppState = {
    schemaVersion: SCHEMA_VERSION,
    seeded: rng() < 0.5,
    items,
    profile,
  };
  if (hasDeleted || rng() < 0.2) {
    state.deletedItems = deletedItems;
  }

  return state;
}

describe("mergeAppState algebraic property tests", () => {
  it("satisfies commutativity, associativity, idempotency, and v12 validity across 120 generated triples", () => {
    const rng = createRng(20251222);

    for (let trial = 0; trial < 120; trial += 1) {
      const a = generateRandomState(rng);
      const b = generateRandomState(rng);
      const c = generateRandomState(rng);

      expect(validateAppState(a).ok, `trial ${trial} A invalid`).toBe(true);
      expect(validateAppState(b).ok, `trial ${trial} B invalid`).toBe(true);
      expect(validateAppState(c).ok, `trial ${trial} C invalid`).toBe(true);

      const ab = mergeAppState(a, b);
      const ba = mergeAppState(b, a);
      expect(
        validateAppState(ab).ok,
        `trial ${trial} merge(A, B) invalid`,
      ).toBe(true);

      // Commutativity
      expect(ab, `trial ${trial} commutativity`).toStrictEqual(ba);

      // Associativity
      const ab_c = mergeAppState(ab, c);
      const a_bc = mergeAppState(a, mergeAppState(b, c));
      expect(ab_c, `trial ${trial} associativity`).toStrictEqual(a_bc);
      expect(
        validateAppState(ab_c).ok,
        `trial ${trial} merge(merge(A, B), C) invalid`,
      ).toBe(true);

      // Idempotency
      expect(mergeAppState(a, a), `trial ${trial} idempotency A`).toStrictEqual(
        canonicalizeState(a),
      );
      expect(
        mergeAppState(ab, ab),
        `trial ${trial} idempotency AB`,
      ).toStrictEqual(ab);
    }
  });

  it("satisfies algebraic properties on adversarial tie and prototype-key triples", () => {
    const makeProtoDeleted = (ts: number): DeletedItemTombstones => {
      const map: DeletedItemTombstones = {};
      Object.defineProperty(map, "__proto__", {
        value: ts,
        enumerable: true,
        writable: true,
        configurable: true,
      });
      return map;
    };

    const stateA = makeState({
      seeded: false,
      items: [makeItem({ id: "tie-1", notes: "A", updatedAt: 0 })],
      deletedItems: makeProtoDeleted(10),
      profile: {
        activePaletteId: "mid-cool",
        sizingNotes: "",
        customRules: "",
        wardrobeTrack: "menswear",
        fieldUpdatedAt: { wardrobeTrack: 0, sizingNotes: 0 },
      },
    });
    const stateB = makeState({
      seeded: true,
      items: [makeItem({ id: "tie-1", notes: "B" })],
      deletedItems: makeProtoDeleted(20),
      profile: {
        activePaletteId: "deep-warm",
        sizingNotes: "L",
        customRules: "",
        fieldUpdatedAt: { activePaletteId: 0, wardrobeTrack: 0 },
      },
    });
    const stateC = makeState({
      seeded: false,
      deletedItems: { "tie-1": 0, ...makeProtoDeleted(15) },
      profile: {
        activePaletteId: "light-cool",
        sizingNotes: "",
        customRules: "Cotton",
        wardrobeTrack: "womenswear",
        fieldUpdatedAt: { wardrobeTrack: 0, customRules: 5 },
      },
    });

    const ab = mergeAppState(stateA, stateB);
    const ba = mergeAppState(stateB, stateA);
    expect(ab).toStrictEqual(ba);
    expect(Object.hasOwn(ab.deletedItems ?? {}, "__proto__")).toBe(true);
    expect(
      Object.getOwnPropertyDescriptor(ab.deletedItems, "__proto__")?.value,
    ).toBe(20);
    expect(validateAppState(ab).ok).toBe(true);

    const ab_c = mergeAppState(ab, stateC);
    const a_bc = mergeAppState(stateA, mergeAppState(stateB, stateC));
    expect(ab_c).toStrictEqual(a_bc);
    expect(validateAppState(ab_c).ok).toBe(true);

    expect(mergeAppState(stateA, stateA)).toStrictEqual(
      canonicalizeState(stateA),
    );
    expect(mergeAppState(ab, ab)).toStrictEqual(ab);
  });

  it("replayLocalChanges preserves in-flight edits, deletions, and profile changes over higher remote timestamps", () => {
    const baseline = makeState({
      items: [
        makeItem({ id: "item-edited", title: "Local V1", updatedAt: 100 }),
        makeItem({ id: "item-deleted", title: "To Delete", updatedAt: 100 }),
        makeItem({ id: "item-untouched", title: "Untouched", updatedAt: 100 }),
      ],
      profile: {
        activePaletteId: "mid-cool",
        sizingNotes: "M",
        customRules: "old",
        fieldUpdatedAt: { sizingNotes: 100, customRules: 100 },
      },
    });
    const remote = makeState({
      items: [
        makeItem({ id: "item-edited", title: "Remote V1", updatedAt: 1000 }),
        makeItem({ id: "item-deleted", title: "Remote Kept", updatedAt: 1000 }),
        makeItem({
          id: "item-untouched",
          title: "Remote Untouched",
          updatedAt: 1000,
        }),
        makeItem({
          id: "item-remote-new",
          title: "Remote New",
          updatedAt: 1000,
        }),
      ],
      profile: {
        activePaletteId: "mid-cool",
        sizingNotes: "L",
        customRules: "remote rule",
        fieldUpdatedAt: { sizingNotes: 1000, customRules: 1000 },
      },
    });
    const merged = mergeAppState(baseline, remote);

    const currentLocal = makeState({
      items: [
        makeItem({
          id: "item-edited",
          title: "Pending Local Edit",
          updatedAt: 200,
        }),
        makeItem({ id: "item-untouched", title: "Untouched", updatedAt: 100 }),
        makeItem({ id: "item-added", title: "Added Local", updatedAt: 200 }),
      ],
      deletedItems: { "item-deleted": 200 },
      profile: {
        activePaletteId: "mid-cool",
        sizingNotes: "XL",
        customRules: "old",
        fieldUpdatedAt: { sizingNotes: 200, customRules: 100 },
      },
    });

    const replayed = replayLocalChanges(baseline, currentLocal, merged);
    expect(replayed.ok).toBe(true);
    if (!replayed.ok) return;

    expect(replayed.state.items.map((item) => item.id)).toEqual([
      "item-added",
      "item-edited",
      "item-remote-new",
      "item-untouched",
    ]);
    expect(
      replayed.state.items.find((item) => item.id === "item-edited"),
    ).toMatchObject({ title: "Pending Local Edit", updatedAt: 1001 });
    expect(
      replayed.state.items.find((item) => item.id === "item-added"),
    ).toMatchObject({ title: "Added Local", updatedAt: 1001 });
    expect(
      replayed.state.items.find((item) => item.id === "item-untouched"),
    ).toMatchObject({ title: "Remote Untouched", updatedAt: 1000 });
    expect(replayed.state.deletedItems).toEqual({ "item-deleted": 1001 });
    expect(replayed.state.profile.sizingNotes).toBe("XL");
    expect(replayed.state.profile.customRules).toBe("remote rule");
    expect(replayed.state.profile.fieldUpdatedAt).toEqual({
      sizingNotes: 1001,
      customRules: 1000,
    });
    expect(validateAppState(replayed.state).ok).toBe(true);

    // Exhausted clock on merged state returns an error rather than an unchanged timestamp.
    const exhaustedMerged = makeState({
      items: [
        makeItem({
          id: "item-edited",
          title: "Remote Max",
          updatedAt: Number.MAX_SAFE_INTEGER,
        }),
      ],
    });
    const exhausted = replayLocalChanges(
      baseline,
      currentLocal,
      exhaustedMerged,
    );
    expect(exhausted.ok).toBe(false);
  });

  it("replayLocalChanges detects timestamp-only profile field edits returned to the original value", () => {
    const baseline = makeState({
      profile: {
        activePaletteId: "mid-cool",
        sizingNotes: "M",
        customRules: "",
        fieldUpdatedAt: { sizingNotes: 100 },
      },
    });
    const remote = makeState({
      profile: {
        activePaletteId: "mid-cool",
        sizingNotes: "L",
        customRules: "",
        fieldUpdatedAt: { sizingNotes: 1000 },
      },
    });
    const merged = mergeAppState(baseline, remote);
    expect(merged.profile.sizingNotes).toBe("L");

    // User edited sizingNotes from M -> XL -> M during upload, advancing fieldUpdatedAt to 200.
    const currentLocal = makeState({
      profile: {
        activePaletteId: "mid-cool",
        sizingNotes: "M",
        customRules: "",
        fieldUpdatedAt: { sizingNotes: 200 },
      },
    });

    const replayed = replayLocalChanges(baseline, currentLocal, merged);
    expect(replayed.ok).toBe(true);
    if (!replayed.ok) return;

    expect(replayed.state.profile.sizingNotes).toBe("M");
    expect(replayed.state.profile.fieldUpdatedAt?.sizingNotes).toBe(1001);
  });

  it("preserves item.finish through LWW finish-only edits, finish clears, same-timestamp tie-breaks, and replayLocalChanges (#199)", () => {
    const watchBase = makeItem({
      id: "watch-1",
      title: "Black Field Watch",
      category: "Accessories",
      garmentType: "watch",
      colorName: "Black",
      colorHex: "#1C1E21",
      status: "Owned",
      notes: "",
    });

    // 1. LWW finish-only edit (newer timestamp adds/changes finish)
    const olderNoFinish = makeState({
      items: [{ ...watchBase, updatedAt: 100 }],
    });
    const newerTextiled = makeState({
      items: [{ ...watchBase, finish: "textile", updatedAt: 200 }],
    });
    const addedMerged = mergeAppState(olderNoFinish, newerTextiled);
    expect(addedMerged.items[0]?.finish).toBe("textile");
    expect(mergeAppState(newerTextiled, olderNoFinish)).toStrictEqual(
      addedMerged,
    );

    const newerSuede = makeState({
      items: [{ ...watchBase, finish: "suede", updatedAt: 300 }],
    });
    const changedMerged = mergeAppState(newerTextiled, newerSuede);
    expect(changedMerged.items[0]?.finish).toBe("suede");
    expect(mergeAppState(newerSuede, newerTextiled)).toStrictEqual(
      changedMerged,
    );

    // 2. LWW finish-clearing edit (newer timestamp clears finish -> key absent)
    const newerCleared = makeState({
      items: [{ ...watchBase, updatedAt: 400 }],
    });
    const clearedMerged = mergeAppState(newerSuede, newerCleared);
    expect(clearedMerged.items[0]).toBeDefined();
    expect(Object.hasOwn(clearedMerged.items[0] ?? {}, "finish")).toBe(false);
    expect(mergeAppState(newerCleared, newerSuede)).toStrictEqual(
      clearedMerged,
    );

    // 3. Same-timestamp tie-break differing only in finish (commutativity, associativity, idempotency)
    const tieMetal = makeState({
      items: [{ ...watchBase, finish: "metal", updatedAt: 500 }],
    });
    const tieSuede = makeState({
      items: [{ ...watchBase, finish: "suede", updatedAt: 500 }],
    });
    const tieTextile = makeState({
      items: [{ ...watchBase, finish: "textile", updatedAt: 500 }],
    });
    const ab = mergeAppState(tieMetal, tieSuede);
    const ba = mergeAppState(tieSuede, tieMetal);
    expect(ab).toStrictEqual(ba);
    expect(mergeAppState(ab, tieTextile)).toStrictEqual(
      mergeAppState(tieMetal, mergeAppState(tieSuede, tieTextile)),
    );
    expect(mergeAppState(ab, tieTextile)).toStrictEqual(
      mergeAppState(tieTextile, ab),
    );
    expect(mergeAppState(ab, ab)).toStrictEqual(ab);
    expect(validateAppState(ab).ok).toBe(true);

    // 4. replayLocalChanges preserves both a local finish-only edit and a local finish-clearing edit over newer remote items
    const beltBase = makeItem({
      id: "belt-1",
      title: "Taupe Belt",
      category: "Accessories",
      garmentType: "belt",
      colorName: "Taupe",
      colorHex: "#8A7E72",
      status: "Owned",
      notes: "",
    });
    const baseline = makeState({
      items: [
        { ...watchBase, finish: "smooth-leather", updatedAt: 100 },
        { ...beltBase, finish: "suede", updatedAt: 100 },
      ],
    });
    const remote = makeState({
      items: [
        { ...watchBase, finish: "metal", updatedAt: 1000 },
        { ...beltBase, finish: "textile", updatedAt: 1000 },
      ],
    });
    const merged = mergeAppState(baseline, remote);
    const currentLocal = makeState({
      items: [
        { ...watchBase, finish: "textile", updatedAt: 200 },
        { ...beltBase, updatedAt: 200 },
      ],
    });

    const replayed = replayLocalChanges(baseline, currentLocal, merged);
    expect(replayed.ok).toBe(true);
    if (!replayed.ok) return;

    const replayedWatch = replayed.state.items.find(
      (item) => item.id === "watch-1",
    );
    const replayedBelt = replayed.state.items.find(
      (item) => item.id === "belt-1",
    );
    expect(replayedWatch?.finish).toBe("textile");
    expect(replayedWatch?.updatedAt).toBe(1001);
    expect(replayedBelt).toBeDefined();
    expect(Object.hasOwn(replayedBelt ?? {}, "finish")).toBe(false);
    expect(replayedBelt?.updatedAt).toBe(1001);
    expect(validateAppState(replayed.state).ok).toBe(true);
  });

  it("preserves colorFallbackFrom provenance through LWW merges and local-change replay (#228)", () => {
    const standInItem = makeItem({
      id: "standin-shirt",
      title: "White Dress Shirt",
      category: "Base Tops",
      garmentType: "dress-shirt",
      colorName: "White",
      colorHex: "#F2F1ED",
      colorEdited: true,
      colorFallbackFrom: "Cream",
      updatedAt: 900,
    });

    // LWW merge: the newer remote copy carrying the provenance wins and the
    // merged item keeps the field (cloneItem must not strip it).
    const localOlder = makeState({
      items: [
        makeItem({
          id: "standin-shirt",
          title: "White Dress Shirt",
          category: "Base Tops",
          garmentType: "dress-shirt",
          colorName: "White",
          colorHex: "#F2F1ED",
          colorEdited: true,
          updatedAt: 100,
        }),
      ],
    });
    const remoteNewer = makeState({
      items: [standInItem],
    });
    const merged = mergeAppState(localOlder, remoteNewer);
    expect(merged.items[0]?.colorFallbackFrom).toBe("Cream");
    expect(validateAppState(merged).ok).toBe(true);

    // Replay: the merged state carries a NEWER remote winner WITHOUT the
    // field, so the in-flight local stand-in recolor must be replayed on
    // top through cloneItem — omitting colorFallbackFrom there would strip
    // the provenance on every pull.
    const baseline = makeState({
      items: [
        makeItem({
          id: "standin-shirt",
          title: "White Dress Shirt",
          category: "Base Tops",
          garmentType: "dress-shirt",
          colorName: "White",
          colorHex: "#F2F1ED",
          colorEdited: true,
          updatedAt: 100,
        }),
      ],
    });
    const currentLocal = makeState({ items: [standInItem] });
    const mergedWithRemoteWinner = makeState({
      items: [
        makeItem({
          id: "standin-shirt",
          title: "White Dress Shirt",
          category: "Base Tops",
          garmentType: "dress-shirt",
          colorName: "White",
          colorHex: "#F2F1ED",
          colorEdited: true,
          notes: "Remote reshaped the item",
          updatedAt: 1000,
        }),
      ],
    });
    const replayed = replayLocalChanges(
      baseline,
      currentLocal,
      mergedWithRemoteWinner,
    );
    expect(replayed.ok).toBe(true);
    if (!replayed.ok) return;
    const replayedItem = replayed.state.items.find(
      (item) => item.id === "standin-shirt",
    );
    expect(replayedItem?.colorFallbackFrom).toBe("Cream");
    expect(replayedItem?.updatedAt).toBe(1001);
    expect(validateAppState(replayed.state).ok).toBe(true);
  });

  it("merges and replays a migrated v11 remote backup (henley, quarter-zip, ocbd, textile watch) with v12 local state (#201)", () => {
    const remoteV11Json = JSON.stringify({
      schemaVersion: 11,
      seeded: true,
      items: [
        {
          id: "shared-henley",
          title: "Olive Thermal Henley",
          category: "Base Tops",
          garmentType: "henley",
          colorName: "Olive",
          colorHex: "#5B6148",
          season: "Cold",
          status: "Owned",
          notes: "Waffle knit, three-button placket",
          updatedAt: 500,
        },
        {
          id: "remote-qzip",
          title: "Charcoal Merino Quarter-Zip",
          category: "Layers & Outerwear",
          garmentType: "quarter-zip",
          colorName: "Charcoal",
          colorHex: "#3B4046",
          season: "Cold",
          status: "Upgrade",
          notes: "Replace pilled collar zipper",
          updatedAt: 800,
        },
        {
          id: "remote-ocbd",
          title: "Light Blue OCBD",
          category: "Base Tops",
          garmentType: "ocbd",
          colorName: "Light Blue",
          colorHex: "#A6C2D9",
          season: "Year-Round",
          status: "Need",
          notes: "Heavy Oxford cloth, locker loop",
          updatedAt: 800,
        },
        {
          id: "shared-watch",
          title: "Black Field Watch",
          category: "Accessories",
          garmentType: "watch",
          colorName: "Black",
          colorHex: "#1C1E21",
          season: "Year-Round",
          status: "Owned",
          notes: "NATO strap",
          finish: "textile",
          updatedAt: 900,
        },
      ],
      profile: {
        activePaletteId: "mid-cool",
        wardrobeTrack: "menswear",
        searchEngine: "duckduckgo",
        sizingNotes: "M tops",
        customRules: "",
      },
    });

    const importedRemote = importStateJson(remoteV11Json);
    expect(importedRemote.ok).toBe(true);
    if (!importedRemote.ok) return;
    expect(importedRemote.state.schemaVersion).toBe(SCHEMA_VERSION);

    const localV12 = makeState({
      seeded: true,
      items: [
        makeItem({
          id: "shared-henley",
          title: "Olive Thermal Henley",
          category: "Base Tops",
          garmentType: "long-sleeve-tee",
          colorName: "Olive",
          colorHex: "#5B6148",
          season: "Cold",
          status: "Upgrade",
          notes: "Local updated note",
          updatedAt: 700,
        }),
        makeItem({
          id: "shared-watch",
          title: "Black Field Watch",
          category: "Accessories",
          garmentType: "watch",
          colorName: "Black",
          colorHex: "#1C1E21",
          season: "Year-Round",
          status: "Owned",
          notes: "Old watch note",
          finish: "smooth-leather",
          updatedAt: 400,
        }),
      ],
    });

    const merged = mergeAppState(localV12, importedRemote.state);
    expect(merged).toStrictEqual(mergeAppState(importedRemote.state, localV12));
    expect(validateAppState(merged).ok).toBe(true);

    const byId = new Map(merged.items.map((item) => [item.id, item]));
    expect(byId.get("shared-henley")).toMatchObject({
      garmentType: "long-sleeve-tee",
      title: "Olive Thermal Henley",
      notes: "Local updated note",
      colorHex: "#5B6148",
      status: "Upgrade",
      updatedAt: 700,
    });
    expect(byId.get("remote-qzip")).toMatchObject({
      garmentType: "sweater",
      title: "Charcoal Merino Quarter-Zip",
      notes: "Replace pilled collar zipper",
      colorHex: "#3B4046",
      status: "Upgrade",
    });
    expect(byId.get("remote-ocbd")).toMatchObject({
      garmentType: "button-down",
      title: "Light Blue OCBD",
      notes: "Heavy Oxford cloth, locker loop",
      colorHex: "#A6C2D9",
      status: "Need",
    });
    expect(byId.get("shared-watch")).toMatchObject({
      garmentType: "watch",
      title: "Black Field Watch",
      notes: "NATO strap",
      colorHex: "#1C1E21",
      finish: "textile",
      updatedAt: 900,
    });

    // replayLocalChanges keeps in-flight local edits over migrated v11 remote items
    // while preserving non-conflicting migrated items and watch finish.
    const baseline = makeState({
      seeded: true,
      items: [
        makeItem({
          id: "remote-ocbd",
          title: "Light Blue OCBD",
          category: "Base Tops",
          garmentType: "button-down",
          colorName: "Light Blue",
          colorHex: "#A6C2D9",
          season: "Year-Round",
          status: "Need",
          notes: "Heavy Oxford cloth, locker loop",
          updatedAt: 100,
        }),
      ],
    });
    const currentLocal = makeState({
      seeded: true,
      items: [
        makeItem({
          id: "remote-ocbd",
          title: "Light Blue OCBD",
          category: "Base Tops",
          garmentType: "button-down",
          colorName: "Light Blue",
          colorHex: "#A6C2D9",
          season: "Year-Round",
          status: "Owned",
          notes: "Bought heavy Oxford cloth",
          updatedAt: 200,
        }),
      ],
    });

    const mergedWithBaseline = mergeAppState(baseline, importedRemote.state);
    const replayed = replayLocalChanges(
      baseline,
      currentLocal,
      mergedWithBaseline,
    );
    expect(replayed.ok).toBe(true);
    if (!replayed.ok) return;

    expect(validateAppState(replayed.state).ok).toBe(true);
    const replayedById = new Map(
      replayed.state.items.map((item) => [item.id, item]),
    );
    expect(replayedById.get("remote-ocbd")).toMatchObject({
      garmentType: "button-down",
      title: "Light Blue OCBD",
      notes: "Bought heavy Oxford cloth",
      colorHex: "#A6C2D9",
      status: "Owned",
      updatedAt: 901,
    });
    expect(replayedById.get("shared-henley")).toMatchObject({
      garmentType: "long-sleeve-tee",
      title: "Olive Thermal Henley",
      notes: "Waffle knit, three-button placket",
      colorHex: "#5B6148",
    });
    expect(replayedById.get("remote-qzip")).toMatchObject({
      garmentType: "sweater",
      title: "Charcoal Merino Quarter-Zip",
      notes: "Replace pilled collar zipper",
      colorHex: "#3B4046",
    });
    expect(replayedById.get("shared-watch")).toMatchObject({
      garmentType: "watch",
      title: "Black Field Watch",
      notes: "NATO strap",
      colorHex: "#1C1E21",
      finish: "textile",
    });
  });
});
