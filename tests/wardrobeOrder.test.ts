import { describe, expect, it } from "vitest";
import { buildStarterCapsule } from "@/data/starterCapsule";
import { DEFAULT_STARTER_ROUTINE } from "@/lib/scheduleSizing";
import {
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

describe("sortWardrobeItemsByCapsulePriority", () => {
  it("sorts starter ordinals numerically: -10 after -2, not lexicographically", () => {
    const sorted = sortWardrobeItemsByCapsulePriority([
      makeCustomItem({ id: "starter-mid-cool-shoes-sneakers-10" }),
      makeCustomItem({ id: "starter-mid-cool-shoes-sneakers-2" }),
      makeCustomItem({ id: "starter-mid-cool-shoes-sneakers" }),
    ]);

    expect(sorted.map((item) => item.id)).toEqual([
      "starter-mid-cool-shoes-sneakers",
      "starter-mid-cool-shoes-sneakers-2",
      "starter-mid-cool-shoes-sneakers-10",
    ]);
  });

  it("sorts custom (non-starter) items after starters preserving input order", () => {
    const sorted = sortWardrobeItemsByCapsulePriority([
      makeCustomItem({ id: "starter-mid-cool-base-tops-crewneck-tee" }),
      makeCustomItem({ id: "uuid-custom-a", title: "Custom A" }),
      makeCustomItem({ id: "starter-mid-cool-base-tops-crewneck-tee-2" }),
      makeCustomItem({ id: "uuid-custom-b", title: "Custom B" }),
    ]);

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
      sortWardrobeItemsByCapsulePriority(items).map((item) => item.id),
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

  it("sorts light-cool sneakers #1 ahead of sneakers #2 by id", () => {
    const sneakers = sortWardrobeItemsByCapsulePriority(
      capsule.filter((item) => item.garmentType === "sneakers"),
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

  it("keeps crewneck-tee slots in generation order (base id, -2, -3)", () => {
    const generationIds = capsule
      .filter((item) => item.garmentType === "crewneck-tee")
      .map((item) => item.id);
    const sortedIds = sortWardrobeItemsByCapsulePriority(
      capsule.filter((item) => item.garmentType === "crewneck-tee"),
    ).map((item) => item.id);

    expect(sortedIds).toEqual(generationIds);
    expect(sortedIds[0]).toBe("starter-light-cool-base-tops-crewneck-tee");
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
  const baselineIds = sortWardrobeItemsByCapsulePriority(capsule).map(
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
        sortWardrobeItemsByCapsulePriority(reseeded).map((item) => item.id),
      ).toEqual(baselineIds);
    }
  });

  it("keeps every status/season-filter subset in the same relative sorted order", () => {
    const reseeded = withCycledStatuses(capsule, 2);
    const sorted = sortWardrobeItemsByCapsulePriority(reseeded);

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

          const byType = new Map<string, WardrobeItem[]>();
          for (const item of capsule) {
            const bucket = byType.get(item.garmentType) ?? [];
            bucket.push(item);
            byType.set(item.garmentType, bucket);
          }

          for (const [garmentType, generation] of byType) {
            const sortedIds = sortWardrobeItemsByCapsulePriority(
              generation,
            ).map((item) => item.id);
            const generationIds = generation.map((item) => item.id);
            if (sortedIds.join("\n") !== generationIds.join("\n")) {
              violations.push(
                `${paletteId}/${track}/${appetite}/${garmentType}: sorted [${sortedIds.join(", ")}] != generation [${generationIds.join(", ")}]`,
              );
            }
          }
        }
      }
    }

    expect(violations).toEqual([]);
  });
});
