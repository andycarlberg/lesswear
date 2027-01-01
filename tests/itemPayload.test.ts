/**
 * Issue #137: unit tests for the pure payload helpers extracted verbatim from
 * ItemDetailSheet (lines :119-270 and :696-784). Authored before
 * src/lib/itemPayload.ts exists — the suite is RED at collection until the
 * wave-2 extraction lands; every expectation traces to the oracle lines.
 */
import { describe, expect, it } from "vitest";
import { SOCK_NOTE_BY_TYPE } from "../src/data/sockSeedingTables";
import {
  getDefaultSeasonForGarment,
  recommendNextColorForGarment,
} from "../src/lib/itemDefaults";
import {
  buildItemPayload,
  createDraft,
  GARMENT_TYPES_BY_CATEGORY,
  getFirstGarmentType,
  getSockDraftCounts,
  getVisibleSilhouettes,
  type ItemDraft,
} from "../src/lib/itemPayload";
import {
  getStarterTemplateForGarment,
  resolvePalette,
} from "../src/lib/seeding";
import { isLegacySeededNote } from "../src/lib/shoppingGuide";
import {
  type Category,
  GARMENT_CATEGORIES,
  GARMENT_CATEGORY_BY_TYPE,
  GARMENT_TRACKS_BY_TYPE,
  GARMENT_TYPES,
  type GarmentType,
  SOCK_GARMENT_TYPES,
  type SockGarmentType,
  WARDROBE_TRACKS,
  type WardrobeItem,
  type WardrobeTrack,
} from "../src/types/wardrobe";

const activePalette = resolvePalette("mid-cool", "balanced");
const sockType = firstSockType();
const nonSockType = "crewneck-tee";

const NO_TOUCHES = {
  targetTouched: false,
  colorTouched: false,
  notesTouched: false,
} as const;

function firstSockType(): SockGarmentType {
  const type = SOCK_GARMENT_TYPES[0];
  if (type === undefined) {
    throw new Error("SOCK_GARMENT_TYPES must not be empty");
  }
  return type;
}

function makeDraft(overrides: Partial<ItemDraft> = {}): ItemDraft {
  return {
    title: "Charcoal Tee",
    category: "Base Tops",
    garmentType: "crewneck-tee",
    colorName: "Charcoal",
    colorHex: "#363b40",
    season: "Year-Round",
    status: "Need",
    notes: "",
    ...overrides,
  };
}

function makeItem(overrides: Partial<WardrobeItem> = {}): WardrobeItem {
  return {
    id: "item-1",
    title: "Charcoal Tee",
    category: "Base Tops",
    garmentType: "crewneck-tee",
    colorName: "Charcoal",
    colorHex: "#363b40",
    season: "Year-Round",
    status: "Need",
    notes: "",
    ...overrides,
  };
}

function storedTee(): WardrobeItem {
  return makeItem({
    title: "Charcoal Tee",
    category: "Base Tops",
    garmentType: "crewneck-tee",
    notes: "  warm wool ",
  });
}

function runBuild(
  draft: ItemDraft,
  item: WardrobeItem | null,
  touches: {
    targetTouched: boolean;
    colorTouched: boolean;
    notesTouched: boolean;
  },
  counts: { sockOwnedCount: number; sockTargetCount: number } = {
    sockOwnedCount: 0,
    sockTargetCount: 1,
  },
): ReturnType<typeof buildItemPayload> {
  return buildItemPayload({ draft, item, ...counts, ...touches });
}

function payloadOf(
  result: ReturnType<typeof buildItemPayload>,
): Omit<WardrobeItem, "id"> {
  if (!result.ok) {
    throw new Error(
      `expected a valid payload, got ${result.error.field}: ${result.error.message}`,
    );
  }
  return result.payload;
}

function errorOf(result: ReturnType<typeof buildItemPayload>) {
  if (result.ok) {
    throw new Error("expected a validation error");
  }
  return result.error;
}

interface CategoryTrackPair {
  category: Category;
  track: WardrobeTrack;
}

function collectPairs(
  predicate: (category: Category, track: WardrobeTrack) => boolean,
): CategoryTrackPair[] {
  const pairs: CategoryTrackPair[] = [];
  for (const category of GARMENT_CATEGORIES) {
    for (const track of WARDROBE_TRACKS) {
      if (predicate(category, track)) {
        pairs.push({ category, track });
      }
    }
  }
  return pairs;
}

function trackMatches(
  category: Category,
  track: WardrobeTrack,
): readonly GarmentType[] {
  return GARMENT_TYPES_BY_CATEGORY[category].filter((type: GarmentType) =>
    GARMENT_TRACKS_BY_TYPE[type].includes(track),
  );
}

const FULL_TRACK_PAIRS = collectPairs(
  (category, track) =>
    trackMatches(category, track).length ===
    GARMENT_TYPES_BY_CATEGORY[category].length,
);

const PARTIAL_TRACK_PAIRS = collectPairs((category, track) => {
  const all = GARMENT_TYPES_BY_CATEGORY[category];
  const matches = trackMatches(category, track);
  return matches.length > 0 && matches.length < all.length;
});

describe("GARMENT_TYPES_BY_CATEGORY", () => {
  it("has exactly the GARMENT_CATEGORIES as keys", () => {
    expect([...Object.keys(GARMENT_TYPES_BY_CATEGORY)].sort()).toEqual(
      [...GARMENT_CATEGORIES].sort(),
    );
  });

  it("partitions GARMENT_TYPES with each list in GARMENT_TYPES order", () => {
    const assigned: GarmentType[] = [];
    for (const category of GARMENT_CATEGORIES) {
      const list = GARMENT_TYPES_BY_CATEGORY[category];
      expect(list).toEqual(
        GARMENT_TYPES.filter(
          (type) => GARMENT_CATEGORY_BY_TYPE[type] === category,
        ),
      );
      assigned.push(...list);
    }
    // Oracle correction (issue #137): the original pin asserted that the
    // lists concatenated in GARMENT_CATEGORIES order equal GARMENT_TYPES,
    // but GARMENT_TYPES (wardrobe.ts) groups Bottoms/Dresses/Shoes first
    // while GARMENT_CATEGORIES leads with Base Tops — the verbatim
    // pre-move ItemDetailSheet table (keyed by Category, built by filtering
    // GARMENT_TYPES) never had that property. What holds is the partition:
    // every type assigned exactly once, so the multiset must match.
    expect([...assigned].sort()).toEqual([...GARMENT_TYPES].sort());
  });

  it("includes button-down and excludes consolidated legacy silhouettes from Base Tops and Layers & Outerwear (#201)", () => {
    const baseTops = GARMENT_TYPES_BY_CATEGORY[
      "Base Tops"
    ] as readonly string[];
    const layers = GARMENT_TYPES_BY_CATEGORY[
      "Layers & Outerwear"
    ] as readonly string[];

    expect(baseTops).toContain("button-down");
    expect(baseTops).not.toContain("henley");
    expect(baseTops).not.toContain("ocbd");
    expect(baseTops).not.toContain("quarter-zip");
    expect(layers).not.toContain("quarter-zip");
  });
});

describe("getVisibleSilhouettes", () => {
  it("returns all category silhouettes when every type matches the track", () => {
    expect(FULL_TRACK_PAIRS.length).toBeGreaterThan(0);
    for (const { category, track } of FULL_TRACK_PAIRS) {
      const result = getVisibleSilhouettes(category, track, false);
      expect(result.silhouettes).toEqual(GARMENT_TYPES_BY_CATEGORY[category]);
      expect(result.hasHiddenStyles).toBe(false);
    }
  });

  it("falls back to all silhouettes when the track has zero matches", () => {
    expect(trackMatches("Dresses & One-Pieces", "menswear")).toEqual([]);
    const result = getVisibleSilhouettes(
      "Dresses & One-Pieces",
      "menswear",
      false,
    );
    expect(result.silhouettes).toEqual(
      GARMENT_TYPES_BY_CATEGORY["Dresses & One-Pieces"],
    );
    expect(result.hasHiddenStyles).toBe(false);
  });

  it("returns only track matches with hasHiddenStyles on partial matches", () => {
    expect(PARTIAL_TRACK_PAIRS.length).toBeGreaterThan(0);
    for (const { category, track } of PARTIAL_TRACK_PAIRS) {
      const result = getVisibleSilhouettes(category, track, false);
      expect(result.silhouettes).toEqual(trackMatches(category, track));
      expect(result.hasHiddenStyles).toBe(true);
    }
  });

  it("showAllStyles returns all category silhouettes regardless of track", () => {
    for (const { category, track } of PARTIAL_TRACK_PAIRS) {
      const result = getVisibleSilhouettes(category, track, true);
      expect(result.silhouettes).toEqual(GARMENT_TYPES_BY_CATEGORY[category]);
    }
  });

  it("includes an off-track selectedGarmentType even with showAllStyles false", () => {
    for (const { category, track } of PARTIAL_TRACK_PAIRS) {
      const all = GARMENT_TYPES_BY_CATEGORY[category];
      const matches = trackMatches(category, track);
      const offTrack = all.find(
        (type: GarmentType) => !GARMENT_TRACKS_BY_TYPE[type].includes(track),
      );
      expect(offTrack).toBeDefined();
      if (offTrack === undefined) continue;
      const result = getVisibleSilhouettes(category, track, false, offTrack);
      const expected = all.filter(
        (type: GarmentType) =>
          GARMENT_TRACKS_BY_TYPE[type].includes(track) || type === offTrack,
      );
      expect(result.silhouettes).toEqual(expected);
      expect(result.hasHiddenStyles).toBe(matches.length + 1 < all.length);
    }
  });

  it("exposes button-down and hides consolidated legacy silhouettes in menswear Base Tops and Layers & Outerwear (#201)", () => {
    const baseTopsVisible = getVisibleSilhouettes(
      "Base Tops",
      "menswear",
      false,
    ).silhouettes as readonly string[];
    const layersVisible = getVisibleSilhouettes(
      "Layers & Outerwear",
      "menswear",
      false,
    ).silhouettes as readonly string[];

    expect(baseTopsVisible).toContain("button-down");
    expect(baseTopsVisible).not.toContain("henley");
    expect(baseTopsVisible).not.toContain("ocbd");
    expect(baseTopsVisible).not.toContain("quarter-zip");
    expect(layersVisible).not.toContain("quarter-zip");
  });
});

describe("getFirstGarmentType", () => {
  it("returns the first visible silhouette for every category x track x showAllStyles", () => {
    const violations: string[] = [];
    for (const category of GARMENT_CATEGORIES) {
      for (const track of WARDROBE_TRACKS) {
        for (const showAllStyles of [false, true]) {
          const { silhouettes } = getVisibleSilhouettes(
            category,
            track,
            showAllStyles,
          );
          if (
            getFirstGarmentType(category, track, showAllStyles) !==
            silhouettes[0]
          ) {
            violations.push(
              `${category} x ${track} x showAllStyles=${showAllStyles}`,
            );
          }
        }
      }
    }
    expect(violations).toEqual([]);
  });
});

describe("getSockDraftCounts", () => {
  it("starts a sock draft at 0 owned of a 1-pair target", () => {
    expect(SOCK_GARMENT_TYPES.length).toBeGreaterThan(0);
    expect(getSockDraftCounts(sockType)).toEqual({
      ownedCount: 0,
      targetCount: 1,
    });
  });

  it("omits both count keys for non-sock garment types", () => {
    expect(SOCK_GARMENT_TYPES).not.toContain(nonSockType);
    const counts = getSockDraftCounts(nonSockType);
    expect("ownedCount" in counts).toBe(false);
    expect("targetCount" in counts).toBe(false);
  });
});

describe("createDraft", () => {
  it("edit mode returns the stored fields and never carries sock count keys", () => {
    const item = makeItem({
      title: "Merino Dress Socks",
      category: "Accessories",
      garmentType: sockType,
      colorName: "Charcoal",
      colorHex: "#363b40",
      season: "Cold",
      status: "Owned",
      notes: "  warm wool  ",
      ownedCount: 3,
      targetCount: 5,
      targetEdited: true,
      notesEdited: true,
      colorEdited: true,
    });
    const draft = createDraft(
      item,
      activePalette,
      "menswear",
      [],
      undefined,
      undefined,
    );
    expect(draft).toEqual({
      title: "Merino Dress Socks",
      category: "Accessories",
      garmentType: sockType,
      colorName: "Charcoal",
      colorHex: "#363b40",
      season: "Cold",
      status: "Owned",
      notes: "  warm wool  ",
    });
    expect("ownedCount" in draft).toBe(false);
    expect("targetCount" in draft).toBe(false);
  });

  it("add mode seeds the first silhouette with the smart season/color defaults", () => {
    const track: WardrobeTrack = "menswear";
    const draft = createDraft(
      null,
      activePalette,
      track,
      [],
      undefined,
      undefined,
    );
    expect(draft.notes).toBe("");
    expect(draft.status).toBe("Need");
    expect(draft.category).toBe(GARMENT_CATEGORIES[0]);
    const initialGarmentType = getFirstGarmentType(
      GARMENT_CATEGORIES[0],
      track,
      false,
    );
    expect(draft.garmentType).toBe(initialGarmentType);
    const season = getDefaultSeasonForGarment(initialGarmentType, track);
    expect(draft.season).toBe(season);
    const expectedSwatch = recommendNextColorForGarment({
      garmentType: initialGarmentType,
      season,
      activePalette,
      existingItems: [],
      wardrobeTrack: track,
      colorAppetite: undefined,
      paletteMood: undefined,
    });
    expect(draft.colorName).toBe(expectedSwatch.name);
    expect(draft.colorHex).toBe(expectedSwatch.hex);
    // Issue #208: the add draft opens pre-filled with the seeder's
    // `<Color> <Suffix>` convention (mid-cool balanced empty rack leads
    // crewneck-tee with Soft White, per the #15/#189 pins).
    expect(draft.title).toBe(
      `${expectedSwatch.name} ${getStarterTemplateForGarment(initialGarmentType, track)?.titleSuffix}`,
    );
    expect(draft.title).toBe("White T-Shirt");
    expect(SOCK_GARMENT_TYPES).not.toContain(initialGarmentType);
    expect("ownedCount" in draft).toBe(false);
    expect("targetCount" in draft).toBe(false);
  });

  // Sock-count seeding on the initial draft is unreachable: createDraft
  // hardcodes GARMENT_CATEGORIES[0] ("Base Tops"), whose first silhouette per
  // track is never a sock type (socks live in Accessories). Skipped rather
  // than faking data; getSockDraftCounts pins the count contract directly.

  it("clears legacy seeded clothing notes (template and finish variants) to empty string", () => {
    const jeansTemplate = getStarterTemplateForGarment("jeans", "menswear");
    const womensJeansTemplate = getStarterTemplateForGarment(
      "jeans",
      "womenswear",
    );
    const sneakersTemplate = getStarterTemplateForGarment(
      "sneakers",
      "menswear",
    );
    expect(jeansTemplate?.notes).toBeTruthy();
    expect(womensJeansTemplate?.notes).toBeTruthy();
    expect(sneakersTemplate?.notesByFinish?.suede).toBeTruthy();

    const jeansDraft = createDraft(
      makeItem({
        category: "Bottoms",
        garmentType: "jeans",
        notes: jeansTemplate?.notes ?? "",
      }),
      activePalette,
      "menswear",
      [],
      undefined,
      undefined,
      isLegacySeededNote,
    );
    expect(jeansDraft.notes).toBe("");

    // Without an isLegacyNote predicate, createDraft keeps item.notes verbatim
    // so itemPayload stays decoupled from shoppingGuide (#137 / #168).
    const uninjectedDraft = createDraft(
      makeItem({
        category: "Bottoms",
        garmentType: "jeans",
        notes: jeansTemplate?.notes ?? "",
      }),
      activePalette,
      "menswear",
      [],
      undefined,
      undefined,
    );
    expect(uninjectedDraft.notes).toBe(jeansTemplate?.notes ?? "");

    const crossTrackJeansDraft = createDraft(
      makeItem({
        category: "Bottoms",
        garmentType: "jeans",
        notes: womensJeansTemplate?.notes ?? "",
      }),
      activePalette,
      "menswear",
      [],
      undefined,
      undefined,
      isLegacySeededNote,
    );
    expect(crossTrackJeansDraft.notes).toBe("");

    const suedeSneakersDraft = createDraft(
      makeItem({
        category: "Shoes",
        garmentType: "sneakers",
        notes: sneakersTemplate?.notesByFinish?.suede ?? "",
      }),
      activePalette,
      "menswear",
      [],
      undefined,
      undefined,
      isLegacySeededNote,
    );
    expect(suedeSneakersDraft.notes).toBe("");
  });

  it("clears legacy seeded sock notes (static and catalog-color templates) to empty string", () => {
    const dressSockSeededNote = SOCK_NOTE_BY_TYPE["dress-socks"].replaceAll(
      "{color}",
      "Charcoal",
    );
    const dressSockDraft = createDraft(
      makeItem({
        category: "Accessories",
        garmentType: "dress-socks",
        notes: dressSockSeededNote,
        ownedCount: 1,
        targetCount: 4,
      }),
      activePalette,
      "menswear",
      [],
      undefined,
      undefined,
      isLegacySeededNote,
    );
    expect(dressSockDraft.notes).toBe("");

    const noShowDraft = createDraft(
      makeItem({
        category: "Accessories",
        garmentType: "no-show-socks",
        notes: SOCK_NOTE_BY_TYPE["no-show-socks"],
        ownedCount: 0,
        targetCount: 3,
      }),
      activePalette,
      "menswear",
      [],
      undefined,
      undefined,
      isLegacySeededNote,
    );
    expect(noShowDraft.notes).toBe("");

    const customColorSockDraft = createDraft(
      makeItem({
        category: "Accessories",
        garmentType: "casual-dress-socks",
        colorName: "Washed Indigo",
        colorHex: "#2B3648",
        notes: SOCK_NOTE_BY_TYPE["casual-dress-socks"].replaceAll(
          "{color}",
          "Washed Indigo",
        ),
        ownedCount: 0,
        targetCount: 3,
      }),
      activePalette,
      "menswear",
      [],
      undefined,
      undefined,
      isLegacySeededNote,
    );
    expect(customColorSockDraft.notes).toBe("");
  });

  it("preserves user-edited notes untouched, including 1-character edits on clothing and socks", () => {
    const jeansNote = getStarterTemplateForGarment("jeans", "menswear")?.notes;
    expect(jeansNote).toBeDefined();
    if (jeansNote !== undefined) {
      for (const editedNote of [
        `${jeansNote} `,
        `${jeansNote}!`,
        jeansNote.slice(0, -1),
      ]) {
        const draft = createDraft(
          makeItem({
            category: "Bottoms",
            garmentType: "jeans",
            notes: editedNote,
          }),
          activePalette,
          "menswear",
          [],
          undefined,
          undefined,
          isLegacySeededNote,
        );
        expect(draft.notes).toBe(editedNote);
      }
    }

    const dressSockNote = SOCK_NOTE_BY_TYPE["dress-socks"].replaceAll(
      "{color}",
      "Charcoal",
    );
    for (const editedSockNote of [
      `${dressSockNote}!`,
      dressSockNote.slice(0, -1),
      "  warm wool  ",
    ]) {
      const draft = createDraft(
        makeItem({
          category: "Accessories",
          garmentType: "dress-socks",
          notes: editedSockNote,
          ownedCount: 2,
          targetCount: 5,
        }),
        activePalette,
        "menswear",
        [],
        undefined,
        undefined,
        isLegacySeededNote,
      );
      expect(draft.notes).toBe(editedSockNote);
    }

    // Even if a sock's user-owned note happens to match legacy seeded text
    // verbatim, notesEdited: true provenance must keep it intact.
    const provenanceSockDraft = createDraft(
      makeItem({
        category: "Accessories",
        garmentType: "dress-socks",
        notes: dressSockNote,
        notesEdited: true,
        ownedCount: 2,
        targetCount: 5,
      }),
      activePalette,
      "menswear",
      [],
      undefined,
      undefined,
      isLegacySeededNote,
    );
    expect(provenanceSockDraft.notes).toBe(dressSockNote);
  });

  it("preserves migrated henley/quarter-zip/ocbd notes visibly while clearing historical pre-#201 long-sleeve-tee and sweater seeded notes (#201)", () => {
    const migratedNotesCases: Array<{
      title: string;
      category: Category;
      garmentType: GarmentType;
      notes: string;
    }> = [
      {
        title: "Olive Thermal Henley",
        category: "Base Tops",
        garmentType: "long-sleeve-tee",
        notes:
          "Textured cotton-blend thermal knit with a three-button placket for solo or layered wear.",
      },
      {
        title: "Charcoal Merino Quarter-Zip",
        category: "Layers & Outerwear",
        garmentType: "sweater",
        notes:
          "Mid-weight merino or cotton-cashmere knit with a tonal zipper for smart cold-weather layering.",
      },
      {
        title: "Light Blue OCBD",
        category: "Base Tops",
        garmentType: "button-down",
        notes:
          "Classic basketweave cotton Oxford cloth with a soft collar roll; works tucked or untucked.",
      },
    ];

    for (const testCase of migratedNotesCases) {
      const draft = createDraft(
        makeItem({
          title: testCase.title,
          category: testCase.category,
          garmentType: testCase.garmentType,
          notes: testCase.notes,
        }),
        activePalette,
        "menswear",
        [],
        undefined,
        undefined,
        isLegacySeededNote,
      );
      expect(draft.notes, testCase.title).toBe(testCase.notes);
    }

    const historicalSeededCases: Array<{
      category: Category;
      garmentType: GarmentType;
      track: WardrobeTrack;
      notes: string;
    }> = [
      {
        category: "Base Tops",
        garmentType: "long-sleeve-tee",
        track: "menswear",
        notes:
          "Mid-weight interlock cotton with snug ribbed cuffs for easy layering under overshirts or hoodies.",
      },
      {
        category: "Base Tops",
        garmentType: "long-sleeve-tee",
        track: "womenswear",
        notes:
          "Soft fine-ribbed or interlock cotton base layer with slim sleeves that glide effortlessly under cardigans and jackets.",
      },
      {
        category: "Layers & Outerwear",
        garmentType: "sweater",
        track: "menswear",
        notes:
          "Fine 12-gauge extra-fine merino wool; warm without bulk over tees or collared shirts.",
      },
      {
        category: "Layers & Outerwear",
        garmentType: "sweater",
        track: "gender-neutral",
        notes:
          "Extra-fine 12-gauge merino crewneck cut cleanly to skim over tees and collared shirts without bunching.",
      },
    ];

    for (const historical of historicalSeededCases) {
      const draft = createDraft(
        makeItem({
          category: historical.category,
          garmentType: historical.garmentType,
          notes: historical.notes,
        }),
        activePalette,
        historical.track,
        [],
        undefined,
        undefined,
        isLegacySeededNote,
      );
      expect(draft.notes, `${historical.track}:${historical.garmentType}`).toBe(
        "",
      );
    }
  });
});

describe("buildItemPayload validation", () => {
  it("rejects an empty title before checking the color label", () => {
    const result = runBuild(
      makeDraft({ title: "", colorName: "" }),
      null,
      NO_TOUCHES,
    );
    expect(errorOf(result)).toEqual({
      field: "title",
      message: "Enter a title for this item.",
    });
  });

  it("rejects a whitespace-only title", () => {
    const result = runBuild(makeDraft({ title: "   " }), null, NO_TOUCHES);
    expect(errorOf(result)).toEqual({
      field: "title",
      message: "Enter a title for this item.",
    });
  });

  it("rejects a whitespace-only color label after a valid title", () => {
    const result = runBuild(makeDraft({ colorName: "   " }), null, NO_TOUCHES);
    expect(errorOf(result)).toEqual({
      field: "colorName",
      message: "Enter a color label.",
    });
  });
});

describe("buildItemPayload base payload", () => {
  it("trims title/color, uppercases the hex, and carries notes verbatim", () => {
    const draft = makeDraft({
      title: "  Charcoal Tee  ",
      colorName: "  Charcoal  ",
      colorHex: "#363b40",
      notes: "  padded  ",
    });
    const payload = payloadOf(runBuild(draft, null, NO_TOUCHES));
    expect(payload).toEqual({
      title: "Charcoal Tee",
      category: "Base Tops",
      garmentType: "crewneck-tee",
      colorName: "Charcoal",
      colorHex: "#363B40",
      season: "Year-Round",
      status: "Need",
      notes: "  padded  ",
    });
    for (const key of [
      "ownedCount",
      "targetCount",
      "targetEdited",
      "colorEdited",
      "notesEdited",
    ] as const) {
      expect(key in payload).toBe(false);
    }
  });
});

describe("buildItemPayload non-sock add provenance (Issue #207)", () => {
  it("stamps colorEdited in add mode when the color was touched", () => {
    const payload = payloadOf(
      runBuild(makeDraft(), null, { ...NO_TOUCHES, colorTouched: true }),
    );
    expect("colorEdited" in payload).toBe(true);
    expect(payload.colorEdited).toBe(true);
  });

  it("stamps no provenance keys on a non-sock add when nothing was touched", () => {
    const payload = payloadOf(runBuild(makeDraft(), null, NO_TOUCHES));
    for (const key of ["colorEdited", "notesEdited", "targetEdited"] as const) {
      expect(key in payload).toBe(false);
    }
  });

  it("does not stamp colorEdited on an edit-mode non-sock save (UPDATE_ITEM owns edit-mode stamping)", () => {
    const payload = payloadOf(
      runBuild(makeDraft(), storedTee(), { ...NO_TOUCHES, colorTouched: true }),
    );
    expect("colorEdited" in payload).toBe(false);
  });
});

describe("buildItemPayload sock add provenance", () => {
  const sockAddDraft = () =>
    makeDraft({
      title: "Dress Socks",
      category: "Accessories",
      garmentType: sockType,
      ownedCount: 0,
      targetCount: 2,
    });

  it("derives status from counts and adds no stamps when nothing was touched", () => {
    const payload = payloadOf(
      runBuild(sockAddDraft(), null, NO_TOUCHES, {
        sockOwnedCount: 0,
        sockTargetCount: 2,
      }),
    );
    expect(payload.status).toBe("Need");
    expect(payload.ownedCount).toBe(0);
    expect(payload.targetCount).toBe(2);
    for (const key of ["targetEdited", "colorEdited", "notesEdited"] as const) {
      expect(key in payload).toBe(false);
    }
  });

  it("marks the group Owned once owned pairs reach the target", () => {
    const payload = payloadOf(
      runBuild(sockAddDraft(), null, NO_TOUCHES, {
        sockOwnedCount: 2,
        sockTargetCount: 2,
      }),
    );
    expect(payload.status).toBe("Owned");
    expect(payload.ownedCount).toBe(2);
    expect(payload.targetCount).toBe(2);
  });

  it("targetTouched stamps only targetEdited", () => {
    const payload = payloadOf(
      runBuild(
        sockAddDraft(),
        null,
        { ...NO_TOUCHES, targetTouched: true },
        { sockOwnedCount: 0, sockTargetCount: 2 },
      ),
    );
    expect("targetEdited" in payload).toBe(true);
    expect(payload.targetEdited).toBe(true);
    expect("colorEdited" in payload).toBe(false);
    expect("notesEdited" in payload).toBe(false);
  });

  it("colorTouched stamps only colorEdited in add mode", () => {
    const payload = payloadOf(
      runBuild(
        sockAddDraft(),
        null,
        { ...NO_TOUCHES, colorTouched: true },
        { sockOwnedCount: 0, sockTargetCount: 2 },
      ),
    );
    expect("colorEdited" in payload).toBe(true);
    expect(payload.colorEdited).toBe(true);
    expect("targetEdited" in payload).toBe(false);
    expect("notesEdited" in payload).toBe(false);
  });

  it("notesTouched stamps only notesEdited", () => {
    const payload = payloadOf(
      runBuild(
        sockAddDraft(),
        null,
        { ...NO_TOUCHES, notesTouched: true },
        { sockOwnedCount: 0, sockTargetCount: 2 },
      ),
    );
    expect("notesEdited" in payload).toBe(true);
    expect(payload.notesEdited).toBe(true);
    expect("targetEdited" in payload).toBe(false);
    expect("colorEdited" in payload).toBe(false);
  });

  it("all three touched stamps all three provenance keys", () => {
    const payload = payloadOf(
      runBuild(
        sockAddDraft(),
        null,
        { targetTouched: true, colorTouched: true, notesTouched: true },
        { sockOwnedCount: 0, sockTargetCount: 2 },
      ),
    );
    expect(payload.status).toBe("Need");
    expect(payload.targetEdited).toBe(true);
    expect(payload.colorEdited).toBe(true);
    expect(payload.notesEdited).toBe(true);
  });
});

describe("buildItemPayload sock edit provenance", () => {
  const editItem = () =>
    makeItem({
      title: "Dress Socks",
      category: "Accessories",
      garmentType: sockType,
      ownedCount: 1,
      targetCount: 3,
      status: "Need",
    });
  const editDraft = () =>
    makeDraft({
      title: "Dress Socks",
      category: "Accessories",
      garmentType: sockType,
    });

  it("does not stamp colorEdited in edit mode", () => {
    const payload = payloadOf(
      runBuild(
        editDraft(),
        editItem(),
        { ...NO_TOUCHES, colorTouched: true },
        { sockOwnedCount: 1, sockTargetCount: 3 },
      ),
    );
    expect(payload.status).toBe("Need");
    expect("colorEdited" in payload).toBe(false);
  });

  it("still stamps notesEdited when notes were touched in edit mode", () => {
    const payload = payloadOf(
      runBuild(
        editDraft(),
        editItem(),
        { ...NO_TOUCHES, notesTouched: true },
        { sockOwnedCount: 1, sockTargetCount: 3 },
      ),
    );
    expect("notesEdited" in payload).toBe(true);
    expect("colorEdited" in payload).toBe(false);
  });
});

describe("buildItemPayload non-sock to sock conversion", () => {
  const convertedDraft = (notes: string) =>
    makeDraft({
      title: "Dress Socks",
      category: "Accessories",
      garmentType: sockType,
      notes,
    });

  it("stamps notesEdited when stored non-sock notes carry over untouched", () => {
    const payload = payloadOf(
      runBuild(convertedDraft("  warm wool "), storedTee(), NO_TOUCHES, {
        sockOwnedCount: 0,
        sockTargetCount: 2,
      }),
    );
    expect(payload.status).toBe("Need");
    expect("notesEdited" in payload).toBe(true);
  });

  it("does not stamp notesEdited when the carried notes are blank", () => {
    for (const notes of ["", "   "]) {
      const payload = payloadOf(
        runBuild(convertedDraft(notes), storedTee(), NO_TOUCHES, {
          sockOwnedCount: 0,
          sockTargetCount: 2,
        }),
      );
      expect("notesEdited" in payload).toBe(false);
    }
  });

  it("stamps notesEdited for a touched-notes conversion too", () => {
    const payload = payloadOf(
      runBuild(
        convertedDraft("  warm wool "),
        storedTee(),
        { ...NO_TOUCHES, notesTouched: true },
        { sockOwnedCount: 0, sockTargetCount: 2 },
      ),
    );
    expect("notesEdited" in payload).toBe(true);
  });
});

describe("buildItemPayload sock to non-sock conversion", () => {
  it("keeps quantity keys present as explicit undefined and uses the draft status", () => {
    // Key presence (not absence) is the contract the store's
    // normalizeSockContract relies on to clear the quantity fields.
    const item = makeItem({
      title: "Dress Socks",
      category: "Accessories",
      garmentType: sockType,
      ownedCount: 3,
      targetCount: 5,
      targetEdited: true,
      status: "Need",
    });
    const draft = makeDraft({ garmentType: "crewneck-tee", status: "Upgrade" });
    const payload = payloadOf(
      runBuild(draft, item, NO_TOUCHES, {
        sockOwnedCount: 3,
        sockTargetCount: 5,
      }),
    );
    expect("ownedCount" in payload).toBe(true);
    expect(payload.ownedCount).toBeUndefined();
    expect("targetCount" in payload).toBe(true);
    expect(payload.targetCount).toBeUndefined();
    expect("targetEdited" in payload).toBe(true);
    expect(payload.targetEdited).toBeUndefined();
    expect(payload.status).toBe("Upgrade");
  });

  it("keeps provenance recorded after the conversion (fallback chip tapped post-switch)", () => {
    // The garment-switch handler clears stale provenance; a NEW fallback tap
    // after the switch records fresh provenance that the conversion payload
    // must not discard. Stored sock groups never carry provenance, so the
    // value here is always the post-switch recording.
    const item = makeItem({
      title: "Dress Socks",
      category: "Accessories",
      garmentType: sockType,
      ownedCount: 3,
      targetCount: 5,
      status: "Need",
    });
    const draft = makeDraft({
      garmentType: "crewneck-tee",
      colorName: "Taupe",
      colorHex: "#8A7968",
      colorFallbackFrom: "Stone",
    });
    const payload = payloadOf(
      runBuild(draft, item, NO_TOUCHES, {
        sockOwnedCount: 3,
        sockTargetCount: 5,
      }),
    );
    expect(payload.colorFallbackFrom).toBe("Stone");
  });
});

describe("buildItemPayload input purity", () => {
  it("does not mutate the draft or the stored item", () => {
    const sockDraft = makeDraft({
      title: "Dress Socks",
      category: "Accessories",
      garmentType: sockType,
      notes: "  warm wool ",
      ownedCount: 0,
      targetCount: 2,
    });
    const convertedTee = storedTee();
    const plainDraft = makeDraft({
      title: "  Padded Title  ",
      colorName: "  Charcoal  ",
    });
    const storedSocks = makeItem({
      title: "Dress Socks",
      category: "Accessories",
      garmentType: sockType,
      ownedCount: 3,
      targetCount: 5,
    });
    const snapshots = {
      sockDraft: structuredClone(sockDraft),
      convertedTee: structuredClone(convertedTee),
      plainDraft: structuredClone(plainDraft),
      storedSocks: structuredClone(storedSocks),
    };
    payloadOf(
      runBuild(
        sockDraft,
        convertedTee,
        { targetTouched: true, colorTouched: true, notesTouched: true },
        { sockOwnedCount: 2, sockTargetCount: 2 },
      ),
    );
    payloadOf(
      runBuild(plainDraft, storedSocks, NO_TOUCHES, {
        sockOwnedCount: 3,
        sockTargetCount: 5,
      }),
    );
    expect(sockDraft).toEqual(snapshots.sockDraft);
    expect(convertedTee).toEqual(snapshots.convertedTee);
    expect(plainDraft).toEqual(snapshots.plainDraft);
    expect(storedSocks).toEqual(snapshots.storedSocks);
  });
});

describe("createDraft colorFallbackFrom provenance (#228)", () => {
  it("copies recorded stand-in provenance into the edit-mode draft", () => {
    const draft = createDraft(
      makeItem({ colorFallbackFrom: "Taupe" }),
      activePalette,
      "menswear",
      [],
      undefined,
      undefined,
    );
    expect(draft.colorFallbackFrom).toBe("Taupe");
  });

  it("omits the key when the stored item records no provenance", () => {
    const draft = createDraft(
      makeItem(),
      activePalette,
      "menswear",
      [],
      undefined,
      undefined,
    );
    expect("colorFallbackFrom" in draft).toBe(false);
  });

  it("never seeds provenance in add mode", () => {
    const draft = createDraft(
      null,
      activePalette,
      "menswear",
      [],
      undefined,
      undefined,
    );
    expect("colorFallbackFrom" in draft).toBe(false);
  });
});

describe("buildItemPayload colorFallbackFrom emission (#228)", () => {
  it("emits the key unconditionally, persisting a recorded value", () => {
    const payload = payloadOf(
      runBuild(
        makeDraft({ colorFallbackFrom: "Taupe" }),
        storedTee(),
        NO_TOUCHES,
      ),
    );
    expect("colorFallbackFrom" in payload).toBe(true);
    expect(payload.colorFallbackFrom).toBe("Taupe");
  });

  it("emits explicit undefined when the draft records none, clearing through the UPDATE_ITEM merge", () => {
    const payload = payloadOf(runBuild(makeDraft(), storedTee(), NO_TOUCHES));
    expect("colorFallbackFrom" in payload).toBe(true);
    expect(payload.colorFallbackFrom).toBeUndefined();
  });

  it("strips provenance from a sock payload on a non-sock to sock conversion", () => {
    // The validator rejects colorFallbackFrom on sock items; the strip keeps
    // a hostile draft from persisting validator-invalid state.
    const payload = payloadOf(
      runBuild(
        makeDraft({
          title: "Dress Socks",
          category: "Accessories",
          garmentType: sockType,
          colorFallbackFrom: "Taupe",
        }),
        storedTee(),
        NO_TOUCHES,
        { sockOwnedCount: 0, sockTargetCount: 2 },
      ),
    );
    expect("colorFallbackFrom" in payload).toBe(true);
    expect(payload.colorFallbackFrom).toBeUndefined();
  });

  it("clears provenance alongside the quantity keys on a sock to non-sock conversion", () => {
    const item = makeItem({
      title: "Dress Socks",
      category: "Accessories",
      garmentType: sockType,
      ownedCount: 3,
      targetCount: 5,
      status: "Need",
    });
    const draft = makeDraft({ garmentType: "crewneck-tee" });
    const payload = payloadOf(
      runBuild(draft, item, NO_TOUCHES, {
        sockOwnedCount: 3,
        sockTargetCount: 5,
      }),
    );
    expect("ownedCount" in payload).toBe(true);
    expect(payload.ownedCount).toBeUndefined();
    expect("colorFallbackFrom" in payload).toBe(true);
    expect(payload.colorFallbackFrom).toBeUndefined();
  });
});
