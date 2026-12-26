import { describe, expect, it } from "vitest";
import { DEFAULT_STARTER_ROUTINE } from "@/data/routineOptions";
import { buildStarterCapsule, planRoutineSync } from "@/lib/seeding";
import {
  type CuratedColorRanks,
  getCuratedColorRanks,
  getStarterSlotOrdinal,
  sortWardrobeItemsByCapsulePriority,
} from "@/lib/wardrobeOrder";
import {
  COLOR_APPETITES,
  type ItemStatus,
  PALETTE_IDS,
  SEASONS,
  WARDROBE_TRACKS,
  type WardrobeItem,
} from "@/types/wardrobe";

const STATUSES: readonly ItemStatus[] = ["Need", "Owned", "Upgrade"];

const STATUS_FILTERS: readonly (ItemStatus | "All")[] = ["All", ...STATUSES];

const SEASON_FILTERS: readonly (WardrobeItem["season"] | "All")[] = [
  "All",
  ...SEASONS,
];

/** Ranks for a context with no mood tuning, matching the bare builds below. */
function ranksFor(
  paletteId: Parameters<typeof getCuratedColorRanks>[0],
  track: Parameters<typeof getCuratedColorRanks>[4],
  appetite?: Parameters<typeof getCuratedColorRanks>[2],
): CuratedColorRanks {
  return getCuratedColorRanks(
    paletteId,
    DEFAULT_STARTER_ROUTINE,
    appetite,
    undefined,
    track,
  );
}

function makeCustomItem(overrides: Partial<WardrobeItem> = {}): WardrobeItem {
  return {
    id: "item-1",
    title: "Custom Piece",
    category: "Base Tops",
    garmentType: "crewneck-tee",
    colorName: "Rust",
    colorHex: "#9E4B32",
    season: "Year-Round",
    status: "Need",
    notes: "",
    ...overrides,
  };
}

/** Deterministically cycles every item's status, producing mixed-status sets. */
function withCycledStatuses(
  items: readonly WardrobeItem[],
  shift: number,
): WardrobeItem[] {
  return items.map((item, index) => ({
    ...item,
    status: STATUSES[(index + shift) % STATUSES.length] ?? "Need",
  }));
}

describe("getStarterSlotOrdinal", () => {
  it("parses starter ids numerically with absent suffix = slot 1", () => {
    expect(getStarterSlotOrdinal("starter-mid-cool-shoes-sneakers")).toBe(1);
    expect(getStarterSlotOrdinal("starter-mid-cool-shoes-sneakers-2")).toBe(2);
    expect(getStarterSlotOrdinal("starter-mid-cool-shoes-sneakers-10")).toBe(
      10,
    );
  });

  it("returns null for non-starter ids", () => {
    expect(getStarterSlotOrdinal("550e8400-e29b-41d4-a716-446655440000")).toBe(
      null,
    );
    expect(getStarterSlotOrdinal("item-42")).toBe(null);
  });
});

describe("sortWardrobeItemsByCapsulePriority (no ranks: ordinal fallback)", () => {
  const noRanks: CuratedColorRanks = new Map();

  it("sorts starter ordinals numerically: -10 after -2, not lexicographically", () => {
    const sorted = sortWardrobeItemsByCapsulePriority(
      [
        makeCustomItem({ id: "starter-mid-cool-shoes-sneakers-10" }),
        makeCustomItem({ id: "starter-mid-cool-shoes-sneakers-2" }),
        makeCustomItem({ id: "starter-mid-cool-shoes-sneakers" }),
      ],
      noRanks,
    );

    expect(sorted.map((item) => item.id)).toEqual([
      "starter-mid-cool-shoes-sneakers",
      "starter-mid-cool-shoes-sneakers-2",
      "starter-mid-cool-shoes-sneakers-10",
    ]);
  });

  it("sorts custom (non-starter) items after starters preserving input order", () => {
    const sorted = sortWardrobeItemsByCapsulePriority(
      [
        makeCustomItem({ id: "starter-mid-cool-base-tops-crewneck-tee" }),
        makeCustomItem({ id: "uuid-custom-a", title: "Custom A" }),
        makeCustomItem({ id: "starter-mid-cool-base-tops-crewneck-tee-2" }),
        makeCustomItem({ id: "uuid-custom-b", title: "Custom B" }),
      ],
      noRanks,
    );

    expect(sorted.map((item) => item.id)).toEqual([
      "starter-mid-cool-base-tops-crewneck-tee",
      "starter-mid-cool-base-tops-crewneck-tee-2",
      "uuid-custom-a",
      "uuid-custom-b",
    ]);
  });

  it("keeps a custom-only wardrobe stable regardless of input order", () => {
    const items = [
      makeCustomItem({ id: "uuid-b" }),
      makeCustomItem({ id: "uuid-a" }),
      makeCustomItem({ id: "item-3" }),
    ];

    expect(
      sortWardrobeItemsByCapsulePriority(items, noRanks).map((item) => item.id),
    ).toEqual(["uuid-b", "uuid-a", "item-3"]);
  });
});

describe("capsule priority sort (flagship, light-cool menswear)", () => {
  const capsule = buildStarterCapsule(
    "light-cool",
    DEFAULT_STARTER_ROUTINE,
    undefined,
    undefined,
    "menswear",
  );
  const ranks = ranksFor("light-cool", "menswear");

  it("sorts light-cool sneakers #1 ahead of sneakers #2 by id", () => {
    const sneakers = sortWardrobeItemsByCapsulePriority(
      capsule.filter((item) => item.garmentType === "sneakers"),
      ranks,
    );

    expect(sneakers.map((item) => item.id)).toContain(
      "starter-light-cool-shoes-sneakers",
    );
    expect(sneakers.map((item) => item.id)).toContain(
      "starter-light-cool-shoes-sneakers-2",
    );
    expect(
      sneakers.findIndex(
        (item) => item.id === "starter-light-cool-shoes-sneakers",
      ),
    ).toBeLessThan(
      sneakers.findIndex(
        (item) => item.id === "starter-light-cool-shoes-sneakers-2",
      ),
    );
  });

  it("keeps crewneck-tee slots grouped by curated color rank with ascending ordinals", () => {
    const tees = capsule.filter((item) => item.garmentType === "crewneck-tee");
    const sorted = sortWardrobeItemsByCapsulePriority(tees, ranks);
    const teeRanks = ranks.get("crewneck-tee");
    for (let i = 1; i < sorted.length; i += 1) {
      const prev = sorted[i - 1];
      const curr = sorted[i];
      if (!prev || !curr) continue;
      const prevRank = teeRanks?.get(prev.colorName) ?? Number.MAX_SAFE_INTEGER;
      const currRank = teeRanks?.get(curr.colorName) ?? Number.MAX_SAFE_INTEGER;
      expect(currRank).toBeGreaterThanOrEqual(prevRank);
      if (currRank === prevRank) {
        expect(curr.id > prev.id).toBe(true);
      }
    }
    expect(sorted[0]?.id).toBe("starter-light-cool-base-tops-crewneck-tee");
  });
});

describe("curated color ranks beat allocation suffixes (#73 review finding)", () => {
  it("places the curated anchor color first even when allocation history inverted the suffixes", () => {
    // Sync-history state: the secondary color holds the bare id (allocated
    // first while a custom item consumed slot 1), the foundational color
    // holds -2 (re-minted after the custom was deleted).
    const lightGray = makeCustomItem({
      id: "starter-light-cool-shoes-sneakers",
      category: "Shoes",
      garmentType: "sneakers",
      colorName: "Light Gray",
      colorHex: "#B9BEC4",
      title: "Light Gray Sneakers",
    });
    const softWhite = makeCustomItem({
      id: "starter-light-cool-shoes-sneakers-2",
      category: "Shoes",
      garmentType: "sneakers",
      colorName: "Soft White",
      colorHex: "#EFEDE8",
      title: "Soft White Sneakers",
    });

    const sorted = sortWardrobeItemsByCapsulePriority(
      [lightGray, softWhite],
      ranksFor("light-cool", "menswear"),
    );

    expect(sorted.map((item) => item.colorName)).toEqual([
      "Soft White",
      "Light Gray",
    ]);
  });

  it("reproduces the inverted suffixes through the real routine-sync allocator, then sorts correctly", () => {
    const customSneaker = makeCustomItem({
      id: "uuid-user-sneaker",
      category: "Shoes",
      garmentType: "sneakers",
      colorName: "Soft White",
      colorHex: "#EFEDE8",
      title: "Soft White Sneakers",
    });

    // 1. A manually added Soft White sneaker consumes slot 1's color; sync
    //    mints only the secondary color — with the bare id.
    const firstSync = planRoutineSync(
      [customSneaker],
      "light-cool",
      DEFAULT_STARTER_ROUTINE,
      undefined,
      undefined,
      "menswear",
    );
    const secondary = firstSync.nextItems.find(
      (item) => item.garmentType === "sneakers" && item.id !== customSneaker.id,
    );
    expect(secondary?.colorName).toBe("Dusty Blue");
    expect(secondary?.id).toBe("starter-light-cool-shoes-sneakers");
    if (!secondary) {
      return;
    }

    // 2. The user deletes their custom sneaker and syncs again: the
    //    foundational color is re-minted — with the -2 suffix.
    const secondSync = planRoutineSync(
      [secondary],
      "light-cool",
      DEFAULT_STARTER_ROUTINE,
      undefined,
      undefined,
      "menswear",
    );
    const remintedAnchor = secondSync.nextItems.find(
      (item) => item.garmentType === "sneakers" && item.id !== secondary.id,
    );
    expect(remintedAnchor?.colorName).toBe("Soft White");
    expect(remintedAnchor?.id).toBe("starter-light-cool-shoes-sneakers-2");
    if (!remintedAnchor) {
      return;
    }

    const sortedSneakers = sortWardrobeItemsByCapsulePriority(
      secondSync.nextItems.filter((item) => item.garmentType === "sneakers"),
      ranksFor("light-cool", "menswear"),
    );
    expect(sortedSneakers.map((item) => item.colorName)).toEqual([
      "Soft White",
      "Dusty Blue",
    ]);
  });

  it("ranks a custom item matching a curated color by that color's slot", () => {
    const customAnchor = makeCustomItem({
      id: "uuid-user-sneaker",
      category: "Shoes",
      garmentType: "sneakers",
      colorName: "Soft White",
      colorHex: "#EFEDE8",
      title: "Soft White Sneakers",
    });
    const seededSecondary = makeCustomItem({
      id: "starter-light-cool-shoes-sneakers",
      category: "Shoes",
      garmentType: "sneakers",
      colorName: "Light Gray",
      colorHex: "#B9BEC4",
      title: "Light Gray Sneakers",
    });

    const sorted = sortWardrobeItemsByCapsulePriority(
      [seededSecondary, customAnchor],
      ranksFor("light-cool", "menswear"),
    );

    expect(sorted.map((item) => item.id)).toEqual([
      "uuid-user-sneaker",
      "starter-light-cool-shoes-sneakers",
    ]);
  });

  it("trails unranked (recolored) starter colors behind ranked colors, still ahead of customs", () => {
    const recoloredAnchor = makeCustomItem({
      id: "starter-light-cool-shoes-sneakers",
      category: "Shoes",
      garmentType: "sneakers",
      colorName: "Olive",
      colorHex: "#555D4D",
      title: "Olive Sneakers",
    });
    const seededSecondary = makeCustomItem({
      id: "starter-light-cool-shoes-sneakers-2",
      category: "Shoes",
      garmentType: "sneakers",
      colorName: "Dusty Blue",
      colorHex: "#7B9DBB",
      title: "Dusty Blue Sneakers",
    });
    const custom = makeCustomItem({
      id: "uuid-user-sneaker",
      category: "Shoes",
      garmentType: "sneakers",
      colorName: "Rust",
      colorHex: "#9E4B32",
      title: "Rust Sneakers",
    });

    const sorted = sortWardrobeItemsByCapsulePriority(
      [custom, recoloredAnchor, seededSecondary],
      ranksFor("light-cool", "menswear"),
    );

    expect(sorted.map((item) => item.id)).toEqual([
      "starter-light-cool-shoes-sneakers-2",
      "starter-light-cool-shoes-sneakers",
      "uuid-user-sneaker",
    ]);
  });
});

describe("status invariance of capsule priority sort", () => {
  const capsule = buildStarterCapsule(
    "light-cool",
    DEFAULT_STARTER_ROUTINE,
    undefined,
    undefined,
    "menswear",
  );
  const ranks = ranksFor("light-cool", "menswear");
  const baselineIds = sortWardrobeItemsByCapsulePriority(capsule, ranks).map(
    (item) => item.id,
  );

  it("never reorders sorted ids when every item's status cycles", () => {
    for (const shift of [0, 1, 2, 3]) {
      const reseeded = withCycledStatuses(capsule, shift);
      // Guarantee an Accessories item visits every status across the shifts.
      const accessory = reseeded.find(
        (item) => item.category === "Accessories",
      );
      expect(accessory).toBeDefined();
      const accessoryStatus = accessory?.status;
      expect(STATUSES).toContain(accessoryStatus);

      expect(
        sortWardrobeItemsByCapsulePriority(reseeded, ranks).map(
          (item) => item.id,
        ),
      ).toEqual(baselineIds);
    }
  });

  it("keeps every status/season-filter subset in the same relative sorted order", () => {
    const reseeded = withCycledStatuses(capsule, 2);
    const sorted = sortWardrobeItemsByCapsulePriority(reseeded, ranks);

    for (const statusFilter of STATUS_FILTERS) {
      for (const seasonFilter of SEASON_FILTERS) {
        const filteredIds = sorted
          .filter(
            (item) =>
              (statusFilter === "All" || item.status === statusFilter) &&
              (seasonFilter === "All" || item.season === seasonFilter),
          )
          .map((item) => item.id);
        const baselineSubset = baselineIds.filter((id) =>
          filteredIds.includes(id),
        );

        expect(filteredIds).toEqual(baselineSubset);
      }
    }
  });
});

describe("capsule priority sort sweep (8 palettes x 3 tracks x 3 appetites)", () => {
  it("sorts each garment type's id sequence back to generation order", () => {
    const violations: string[] = [];

    for (const paletteId of PALETTE_IDS) {
      for (const track of WARDROBE_TRACKS) {
        for (const appetite of COLOR_APPETITES) {
          const capsule = buildStarterCapsule(
            paletteId,
            DEFAULT_STARTER_ROUTINE,
            appetite,
            undefined,
            track,
          );
          const ranks = ranksFor(paletteId, track, appetite);

          const byType = new Map<string, WardrobeItem[]>();
          for (const item of capsule) {
            const bucket = byType.get(item.garmentType) ?? [];
            bucket.push(item);
            byType.set(item.garmentType, bucket);
          }

          for (const [garmentType, generation] of byType) {
            const sorted = sortWardrobeItemsByCapsulePriority(
              generation,
              ranks,
            );
            const hasRepeats =
              new Set(generation.map((item) => item.colorName)).size <
              generation.length;
            if (!hasRepeats) {
              const sortedIds = sorted.map((item) => item.id);
              const generationIds = generation.map((item) => item.id);
              if (sortedIds.join("\n") !== generationIds.join("\n")) {
                violations.push(
                  `${paletteId}/${track}/${appetite}/${garmentType}: sorted [${sortedIds.join(", ")}] != generation [${generationIds.join(", ")}]`,
                );
              }
            } else {
              // When repeatable staples cycle back to an earlier color,
              // brain.md #67 groups by first-appearance color rank with
              // ascending starter ordinals inside each color group.
              const typeRanks = ranks.get(
                generation[0]?.garmentType ?? "jeans",
              );
              for (let i = 1; i < sorted.length; i += 1) {
                const prev = sorted[i - 1];
                const curr = sorted[i];
                if (!prev || !curr) continue;
                const prevRank =
                  typeRanks?.get(prev.colorName) ?? Number.MAX_SAFE_INTEGER;
                const currRank =
                  typeRanks?.get(curr.colorName) ?? Number.MAX_SAFE_INTEGER;
                if (currRank < prevRank) {
                  violations.push(
                    `${paletteId}/${track}/${appetite}/${garmentType}: color rank decreased at ${curr.id}`,
                  );
                }
              }
            }
          }
        }
      }
    }

    expect(violations).toEqual([]);
  });
});
