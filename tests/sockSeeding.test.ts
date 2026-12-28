import { describe, expect, it } from "vitest";
import { DEFAULT_STARTER_ROUTINE } from "../src/data/routineOptions";
import { COVERAGE_DAYS_BY_TIER } from "../src/data/scheduleSizingTables";
import {
  SOCK_MAX_GROUPS_BY_TYPE,
  SOCK_MIN_PAIRS_PER_GROUP,
} from "../src/data/sockSeedingTables";
import { SWATCH_CATALOG_LIST } from "../src/data/swatchCatalog";
import {
  buildSeededCloset,
  computeScheduleDemand,
  computeSockDemand,
  isSockGarmentType,
  mintSockItem,
  PALETTES,
  planRoutineSync,
  planSockGroups,
  resolvePalette,
  resolveSockColor,
  sockSeasonFor,
  summarizeSockPairs,
  summarizeStarterCapsule,
} from "../src/lib/seeding";
import { resolveGarmentGuide } from "../src/lib/shoppingGuide";
import {
  CLIMATES,
  type Climate,
  GARMENT_CATEGORY_BY_TYPE,
  GARMENT_LABEL_BY_TYPE,
  GARMENT_TYPES,
  type GarmentType,
  type RoutineCoverage,
  SOCK_GARMENT_TYPES,
  type StarterRoutine,
  TIER_COVERAGES,
  type WardrobeItem,
} from "../src/types/wardrobe";

function routineWith(
  coverage: Partial<RoutineCoverage>,
  climate: Climate,
): StarterRoutine {
  return {
    coverage: {
      lounge: "never",
      everyday: "never",
      "smart-casual": "never",
      "business-casual": "never",
      formal: "never",
      ...coverage,
    },
    climate,
  };
}

function sockItemByType(
  items: readonly WardrobeItem[],
  garmentType: (typeof SOCK_GARMENT_TYPES)[number],
): WardrobeItem | undefined {
  return items.find((item) => item.garmentType === garmentType);
}

function sockItemsByType(
  items: readonly WardrobeItem[],
  garmentType: (typeof SOCK_GARMENT_TYPES)[number],
): WardrobeItem[] {
  return items.filter((item) => item.garmentType === garmentType);
}

/** Minimal bottom item for planSockGroups unit scenarios. */
function bottomItem(
  garmentType: Extract<GarmentType, "trousers" | "chinos" | "jeans">,
  colorName: string,
  idSuffix = "",
): WardrobeItem {
  // Real swatch hexes: sync matches trouser-driven sock groups by normalized
  // hex, so synthetic bottoms must carry the same shades a seeded wardrobe
  // would (a uniform placeholder hex would mint duplicates instead of
  // re-attaching).
  const midCool = resolvePalette("mid-cool");
  const swatchHex = midCool.swatches.find(
    (swatch) => swatch.name === colorName,
  )?.hex;
  return {
    id: `test-${garmentType}-${colorName}${idSuffix}`,
    title: `${colorName} ${GARMENT_LABEL_BY_TYPE[garmentType]}`,
    category: GARMENT_CATEGORY_BY_TYPE[garmentType],
    garmentType,
    colorName,
    colorHex: swatchHex ?? "#111111",
    season: "Year-Round",
    status: "Owned",
    notes: "",
  };
}

describe("computeSockDemand", () => {
  it("returns zero demand for an all-never routine", () => {
    expect(computeSockDemand(routineWith({}, "four-season"))).toEqual({
      "dress-socks": 0,
      "casual-dress-socks": 0,
      "crew-socks": 0,
      "no-show-socks": 0,
      "boot-socks": 0,
    });
  });

  it("pins the casual-heavy mostly-warm persona", () => {
    const routine = routineWith(
      {
        lounge: "rarely",
        everyday: "7-10-days",
        "smart-casual": "1-2-days",
      },
      "mostly-warm",
    );
    expect(computeSockDemand(routine)).toEqual({
      "dress-socks": 0,
      // ceil(9 * 0.5 + 2 * 0.75) + 1 buffer = 7 — the thin stack splits the
      // everyday demand with crew (issue #125 rebalance).
      "casual-dress-socks": 7,
      // Warm climate drops the lounge term: ceil(9 * 0.5) + 1 = 6.
      "crew-socks": 6,
      // Warm lounge joins the no-show days: (9 + 2 + 1) * 0.5 = 6 -> +1 = 7.
      "no-show-socks": 7,
      "boot-socks": 0,
    });
    expect(COVERAGE_DAYS_BY_TIER["7-10-days"]).toBe(9);
  });

  it("pins the casual-heavy mostly-cold persona (cold lounge seeds the cushioned crew stack)", () => {
    const routine = routineWith(
      {
        lounge: "rarely",
        everyday: "7-10-days",
        "smart-casual": "1-2-days",
      },
      "mostly-cold",
    );
    expect(computeSockDemand(routine)).toEqual({
      "dress-socks": 0,
      "casual-dress-socks": 7,
      // Cold lounge days join everyday at their own shares:
      // ceil(9 * 0.5 + 1 * 1) + 1 = 7.
      "crew-socks": 7,
      "no-show-socks": 0,
      "boot-socks": 4,
    });
  });

  it("pins the four-season everyday-only persona", () => {
    const routine = routineWith({ everyday: "3-5-days" }, "four-season");
    expect(computeSockDemand(routine)).toEqual({
      "dress-socks": 0,
      "casual-dress-socks": 4,
      "crew-socks": 4,
      "no-show-socks": 4,
      "boot-socks": 3,
    });
  });

  it("pins the formal-heavy persona", () => {
    const routine = routineWith(
      {
        "business-casual": "2-weeks",
        formal: "2-weeks",
      },
      "four-season",
    );
    expect(computeSockDemand(routine)).toEqual({
      "dress-socks": 10,
      "casual-dress-socks": 0,
      "crew-socks": 0,
      "no-show-socks": 0,
      "boot-socks": 3,
    });
  });

  it("never seeds boot socks on mostly-warm regardless of tier load", () => {
    const routine = routineWith(
      {
        everyday: "2-weeks",
        "smart-casual": "2-weeks",
        "business-casual": "2-weeks",
      },
      "mostly-warm",
    );
    expect(computeSockDemand(routine)["boot-socks"]).toBe(0);
  });

  it("seeds no boot socks on cold climates without everyday/smart/business tiers", () => {
    const routine = routineWith({ lounge: "2-weeks" }, "mostly-cold");
    expect(computeSockDemand(routine)["boot-socks"]).toBe(0);
  });

  // Structural sandal rule (issue #109): computeSockDemand accepts ONLY a
  // StarterRoutine — no footwear or item inputs exist at this layer, so
  // no-show counts can never be reduced for sandals/sockless shoes.
  it("never reduces no-show counts for sandals", () => {
    const routine = routineWith(
      {
        everyday: "7-10-days",
        "smart-casual": "1-2-days",
      },
      "mostly-warm",
    );
    expect(computeSockDemand(routine)["no-show-socks"]).toBe(7);

    // Structural rule exercised at the planner boundary: the same warm
    // routine plans IDENTICAL no-show groups with and without sandals in
    // the wardrobe — footwear never enters the sock plan.
    const planPalette = resolvePalette("mid-cool");
    const noShowGroups = (items: readonly WardrobeItem[]) =>
      planSockGroups({ routine, items, palette: planPalette }).filter(
        (group) => group.garmentType === "no-show-socks",
      );
    const bottom: WardrobeItem = bottomItem("chinos", "Charcoal");
    const sandal: WardrobeItem = {
      id: "test-sandals",
      title: "Sandals",
      category: "Shoes",
      garmentType: "sandals",
      colorName: "Tan",
      colorHex: "#A98467",
      season: "Warm",
      status: "Need",
      notes: "",
    };
    const withoutSandals = noShowGroups([bottom]);
    const withSandals = noShowGroups([bottom, sandal]);
    expect(withSandals).toEqual(withoutSandals);
    for (const group of withSandals) {
      expect(group.targetCount).toBe(7);
    }
  });

  it("never decreases tier-driven targets as coverage steps up", () => {
    const violations: string[] = [];
    const tierSweeps = [
      { tier: "everyday", sockType: "crew-socks" },
      { tier: "everyday", sockType: "casual-dress-socks" },
      { tier: "smart-casual", sockType: "casual-dress-socks" },
      { tier: "formal", sockType: "dress-socks" },
    ] as const;
    for (const climate of CLIMATES) {
      for (const { tier, sockType } of tierSweeps) {
        let previous = -1;
        for (const step of TIER_COVERAGES) {
          const coverage: Partial<RoutineCoverage> = { [tier]: step };
          if (tier === "everyday") {
            // Scoped to the everyday rows: the active lounge tier keeps
            // crew's cold-lounge term in the sweep (at everyday "never" the
            // cold climates still seed 2 pairs via lounge alone), and it
            // never enters the casual-dress formula at all.
            coverage.lounge = "rarely";
          }
          const target = computeSockDemand(routineWith(coverage, climate))[
            sockType
          ];
          if (target < previous) {
            violations.push(
              `${climate} ${tier} ${sockType}: ${previous} -> ${target} at "${step}"`,
            );
          }
          previous = target;
        }
      }
    }
    expect(violations).toEqual([]);
  });
});

describe("resolveSockColor", () => {
  const palette = resolvePalette("mid-cool");

  it("resolves the preferred lead in preference order", () => {
    expect(resolveSockColor("dress-socks", palette).name).toBe("Charcoal");
    expect(resolveSockColor("casual-dress-socks", palette).name).toBe(
      "Charcoal",
    );
    expect(resolveSockColor("boot-socks", palette).name).toBe("Charcoal");
  });

  it("resolves a light neutral for no-show socks on mid-cool", () => {
    const swatch = resolveSockColor("no-show-socks", palette);
    const catalogEntry = SWATCH_CATALOG_LIST.find(
      (entry) => entry.name === swatch.name,
    );
    expect(catalogEntry?.value).toBe("light");
  });

  it("falls back to the palette's lightest-value swatch off-preference", () => {
    const stripped = {
      ...palette,
      swatches: palette.swatches.filter(
        (swatch) =>
          !["Charcoal", "Navy", "Light Gray", "Soft White"].includes(
            swatch.name,
          ),
      ),
    };
    const fallback = resolveSockColor("crew-socks", stripped);
    // The fallback must be one of the stripped palette's own swatches — a
    // global-catalog check alone would pass even if an excluded swatch
    // (e.g. Soft White) leaked back into the result.
    expect(
      stripped.swatches.some((swatch) => swatch.name === fallback.name),
    ).toBe(true);
    const catalogEntry = SWATCH_CATALOG_LIST.find(
      (entry) => entry.name === fallback.name,
    );
    expect(catalogEntry?.value).toBe("light");
  });
});

describe("planSockGroups", () => {
  const palette = resolvePalette("mid-cool");

  it("mirrors dress-socks colors to the built capsule's trousers (largest-remainder rounding included)", () => {
    // mid-cool 2-weeks biz+formal capsule weights formal (suit Navy) evenly
    // against biz (trousers Charcoal/Navy/Olive), so the 10-pair demand
    // splits Charcoal 5 / Navy 5.
    const routine = routineWith(
      { "business-casual": "2-weeks", formal: "2-weeks" },
      "four-season",
    );
    const capsule = buildSeededCloset("mid-cool", routine);
    const dressGroups = planSockGroups({
      routine,
      items: capsule,
      palette: resolvePalette("mid-cool"),
    }).filter((group) => group.garmentType === "dress-socks");
    expect(dressGroups).toEqual([
      {
        garmentType: "dress-socks",
        colorName: "Charcoal",
        colorHex: expect.any(String),
        targetCount: 5,
      },
      {
        garmentType: "dress-socks",
        colorName: "Navy",
        colorHex: expect.any(String),
        targetCount: 5,
      },
    ]);
    // The planned colors resolve to the palette's own swatches.
    for (const group of dressGroups) {
      const swatch = resolvePalette("mid-cool").swatches.find(
        (entry) => entry.name === group.colorName,
      );
      expect(swatch?.hex).toBe(group.colorHex);
    }
  });

  it("splits 1+1 qualifying bottoms 50/50 (ordered weight-desc then name-asc on ties)", () => {
    const routine = routineWith(
      { "business-casual": "1-2-days", formal: "rarely" },
      "four-season",
    );
    expect(computeSockDemand(routine)["dress-socks"]).toBe(4);
    const groups = planSockGroups({
      routine,
      items: [
        bottomItem("trousers", "Navy"),
        bottomItem("trousers", "Charcoal"),
      ],
      palette,
    }).filter((group) => group.garmentType === "dress-socks");
    // Equal weights split evenly; the 2/2 tie orders Charcoal before Navy.
    expect(groups.map((group) => [group.colorName, group.targetCount])).toEqual(
      [
        ["Charcoal", 2],
        ["Navy", 2],
      ],
    );
  });

  it("splits 2+1 qualifying bottoms 2/3-1/3", () => {
    const routine = routineWith(
      { "business-casual": "2-weeks" },
      "four-season",
    );
    const groups = planSockGroups({
      routine,
      items: [
        bottomItem("trousers", "Charcoal"),
        bottomItem("trousers", "Charcoal", "-2"),
        bottomItem("trousers", "Navy"),
      ],
      palette,
    }).filter((group) => group.garmentType === "dress-socks");
    expect(groups.map((group) => [group.colorName, group.targetCount])).toEqual(
      [
        ["Charcoal", 7],
        ["Navy", 3],
      ],
    );
  });

  it("keeps two groups below 6 total pairs via the even split (rarely formal demand 2 -> 1/1)", () => {
    const routine = routineWith({ formal: "rarely" }, "four-season");
    expect(computeSockDemand(routine)["dress-socks"]).toBe(2);
    const groups = planSockGroups({
      routine,
      items: [
        bottomItem("trousers", "Charcoal"),
        bottomItem("trousers", "Navy"),
      ],
      palette,
    }).filter((group) => group.garmentType === "dress-socks");
    expect(groups.map((group) => [group.colorName, group.targetCount])).toEqual(
      [
        ["Charcoal", 1],
        ["Navy", 1],
      ],
    );
  });

  it("never plans a zero-target group at minimum demand across three qualifying colors", () => {
    // Standing refutation pin (issue #109 reviewer question, asked twice):
    // selection is capped at the PAIR TOTAL as well as the per-type cap, so
    // a thin pair total can never split into a 0-pair group. Dress (cap 2)
    // splits its minimum demand 1/1; casual-dress (cap 3, three qualifying
    // bottoms) drops its third color at a 2-pair total instead of minting
    // 1/1/0.
    const routine = routineWith({ formal: "rarely" }, "four-season");
    expect(computeSockDemand(routine)["dress-socks"]).toBe(2);
    const groups = planSockGroups({
      routine,
      items: [
        bottomItem("trousers", "Charcoal"),
        bottomItem("trousers", "Navy"),
        bottomItem("trousers", "Pewter"),
      ],
      palette,
    }).filter((group) => group.garmentType === "dress-socks");
    expect(groups.length).toBeLessThanOrEqual(
      SOCK_MAX_GROUPS_BY_TYPE["dress-socks"],
    );
    expect(groups.map((group) => group.targetCount)).toEqual([1, 1]);

    const thinCasualRoutine = routineWith(
      { everyday: "rarely" },
      "four-season",
    );
    expect(computeSockDemand(thinCasualRoutine)["casual-dress-socks"]).toBe(2);
    const casualGroups = planSockGroups({
      routine: thinCasualRoutine,
      items: [
        bottomItem("jeans", "Slate Blue"),
        bottomItem("jeans", "Charcoal"),
        bottomItem("chinos", "Taupe"),
      ],
      palette,
    }).filter((group) => group.garmentType === "casual-dress-socks");
    expect(casualGroups.map((group) => group.colorName)).toEqual([
      "Charcoal",
      "Navy",
    ]);
    expect(casualGroups.map((group) => group.targetCount)).toEqual([1, 1]);
  });

  it("carries the full total on a single color at 10 pairs", () => {
    const routine = routineWith(
      { "business-casual": "2-weeks", formal: "2-weeks" },
      "four-season",
    );
    const groups = planSockGroups({
      routine,
      items: [bottomItem("trousers", "Charcoal")],
      palette,
    }).filter((group) => group.garmentType === "dress-socks");
    expect(groups).toEqual([
      {
        garmentType: "dress-socks",
        colorName: "Charcoal",
        colorHex: expect.any(String),
        targetCount: 10,
      },
    ]);
  });

  it("absorbs a non-neutral bottom into the qualifying neutral's weight (no Burgundy group, no leatherTone conversion)", () => {
    const routine = routineWith(
      { "business-casual": "1-2-days" },
      "four-season",
    );
    const groups = planSockGroups({
      routine,
      items: [
        bottomItem("trousers", "Charcoal"),
        bottomItem("trousers", "Burgundy"),
      ],
      palette,
    }).filter((group) => group.garmentType === "dress-socks");
    // One Charcoal group carrying the FULL demand (absorbed weight 2), never
    // a Burgundy group and never the Dark Brown leatherTone fallback.
    expect(groups).toEqual([
      {
        garmentType: "dress-socks",
        colorName: "Charcoal",
        colorHex: expect.any(String),
        targetCount: 3,
      },
    ]);
    expect(groups.some((group) => group.colorName === "Burgundy")).toBe(false);
    expect(groups.some((group) => group.colorName === "Dark Brown")).toBe(
      false,
    );
  });

  it("falls back to the palette's leatherTone when no dress-band bottom qualifies", () => {
    // mid-cool is dark-brown leather and Dark Brown is resident: the
    // Burgundy-only dress band mints a single Dark Brown group.
    const routine = routineWith(
      { "business-casual": "1-2-days" },
      "four-season",
    );
    const groups = planSockGroups({
      routine,
      items: [bottomItem("trousers", "Burgundy")],
      palette,
    }).filter((group) => group.garmentType === "dress-socks");
    expect(groups).toEqual([
      {
        garmentType: "dress-socks",
        colorName: "Dark Brown",
        colorHex: expect.any(String),
        targetCount: 3,
      },
    ]);
  });

  it("falls through to the static preference when the leatherTone swatch is not resident", () => {
    // light-warm is tan leather -> Charcoal fallback, but light-warm has no
    // Charcoal swatch, so resolution continues down the static dress
    // preference list to Navy.
    const routine = routineWith(
      { "business-casual": "1-2-days" },
      "four-season",
    );
    const groups = planSockGroups({
      routine,
      items: [bottomItem("trousers", "Olive")],
      palette: resolvePalette("light-warm"),
    }).filter((group) => group.garmentType === "dress-socks");
    expect(groups.map((group) => group.colorName)).toEqual(["Navy"]);
  });

  it("maps every jeans bottom to Navy before the neutral-name check", () => {
    const routine = routineWith({ everyday: "3-5-days" }, "four-season");
    const groups = planSockGroups({
      routine,
      items: [bottomItem("jeans", "Indigo")],
      palette,
    }).filter((group) => group.garmentType === "casual-dress-socks");
    expect(groups).toEqual([
      {
        garmentType: "casual-dress-socks",
        colorName: "Navy",
        colorHex: expect.any(String),
        targetCount: 4,
      },
    ]);
  });

  it("mints two casual-dress groups directly for two distinct qualifying casual neutrals even below 6 total", () => {
    const routine = routineWith({ everyday: "3-5-days" }, "four-season");
    expect(computeSockDemand(routine)["casual-dress-socks"]).toBe(4);
    const groups = planSockGroups({
      routine,
      items: [bottomItem("jeans", "Navy"), bottomItem("trousers", "Charcoal")],
      palette,
    }).filter((group) => group.garmentType === "casual-dress-socks");
    expect(groups.map((group) => [group.colorName, group.targetCount])).toEqual(
      [
        ["Charcoal", 2],
        ["Navy", 2],
      ],
    );
  });

  it("absorbs non-neutral casual bottoms into the qualifying neutral's weight", () => {
    const routine = routineWith({ everyday: "3-5-days" }, "four-season");
    const groups = planSockGroups({
      routine,
      items: [
        bottomItem("chinos", "Burgundy"),
        bottomItem("trousers", "Charcoal"),
      ],
      palette,
    }).filter((group) => group.garmentType === "casual-dress-socks");
    expect(groups).toEqual([
      {
        garmentType: "casual-dress-socks",
        colorName: "Charcoal",
        colorHex: expect.any(String),
        targetCount: 4,
      },
    ]);
  });

  it("falls back to the static casual-dress preference at zero qualifying casual bottoms (single below 6)", () => {
    const routine = routineWith({ everyday: "3-5-days" }, "four-season");
    const groups = planSockGroups({
      routine,
      items: [bottomItem("chinos", "Burgundy")],
      palette,
    }).filter((group) => group.garmentType === "casual-dress-socks");
    expect(groups).toEqual([
      {
        garmentType: "casual-dress-socks",
        colorName: "Charcoal",
        colorHex: expect.any(String),
        targetCount: 4,
      },
    ]);
  });

  it("doubles the static casual-dress fallback at >= 6 total with the next distinct resident preference", () => {
    const routine = routineWith({ everyday: "7-10-days" }, "four-season");
    expect(computeSockDemand(routine)["casual-dress-socks"]).toBe(6);
    const groups = planSockGroups({
      routine,
      items: [bottomItem("chinos", "Burgundy")],
      palette,
    }).filter((group) => group.garmentType === "casual-dress-socks");
    expect(groups.map((group) => [group.colorName, group.targetCount])).toEqual(
      [
        ["Charcoal", 3],
        ["Navy", 3],
      ],
    );
  });

  it("keeps no-show and boot socks on their existing single-group static colors", () => {
    const routine = routineWith({ everyday: "3-5-days" }, "mostly-cold");
    const groups = planSockGroups({
      routine,
      // The boots-presence gate reads the wardrobe: without a boots item
      // the wool stack stays at zero even on a cold, tier-active routine.
      items: [bottomItem("jeans", "Indigo")],
      palette,
    });
    expect(
      groups.filter((group) => group.garmentType === "no-show-socks"),
    ).toEqual([]);
    expect(
      groups.filter((group) => group.garmentType === "boot-socks"),
    ).toEqual([]);
    expect(
      groups
        .filter((group) => group.garmentType === "casual-dress-socks")
        .map((group) => [
          group.garmentType,
          group.colorName,
          group.targetCount,
        ]),
    ).toEqual([["casual-dress-socks", "Navy", 4]]);
    // The cushioned crew stack keeps its single-group static color
    // (mid-cool resolves Charcoal) at its everyday-driven demand.
    expect(
      groups
        .filter((group) => group.garmentType === "crew-socks")
        .map((group) => [group.colorName, group.targetCount]),
    ).toEqual([["Charcoal", 4]]);

    // With boots in the wardrobe, the single wool group mints at the
    // mostly-cold cadence — the gate fires on presence, not tiers.
    const withBoots = planSockGroups({
      routine,
      items: [
        bottomItem("jeans", "Indigo"),
        {
          id: "test-boots",
          title: "Boots",
          category: "Shoes",
          garmentType: "boots",
          colorName: "Espresso",
          colorHex: "#2B2118",
          season: "Cold",
          status: "Need",
          notes: "",
        },
      ],
      palette,
    });
    expect(
      withBoots
        .filter((group) => group.garmentType === "boot-socks")
        .map((group) => [group.colorName, group.targetCount]),
    ).toEqual([["Charcoal", 4]]);
  });

  it("never mints a group for a non-neutral bottom color name", () => {
    // Sweep a chromatic-bottom mix across palettes: every planned color name
    // must be a sock neutral (or a fallback/static color, exercised by the
    // dedicated fallback pins above) — collected, asserted once (brain #58).
    const violations: string[] = [];
    const routine = routineWith(
      { "business-casual": "2-weeks", everyday: "7-10-days" },
      "four-season",
    );
    const chromaticBottoms = [
      bottomItem("trousers", "Burgundy"),
      bottomItem("trousers", "Olive"),
      bottomItem("chinos", "Sage"),
      bottomItem("jeans", "Indigo"),
      // One qualifying neutral keeps both bands bottom-derived (so the
      // assertion below exercises absorption, not the fallback paths — the
      // fallback/static colors have their dedicated pins above).
      bottomItem("trousers", "Charcoal"),
    ];
    for (const { id } of PALETTES) {
      const groups = planSockGroups({
        routine,
        items: chromaticBottoms,
        palette: resolvePalette(id),
      });
      for (const group of groups) {
        // no-show/boot keep their static colors (pinned separately); the
        // bottom-derived bands must only ever mint neutral-named groups —
        // Independent literal oracle (brain.md #78 posture): the family set
        // here must NOT be the production SOCK_NEUTRAL_FAMILY_NAMES import —
        // a production set drift (e.g. accepting Sage) would otherwise let
        // the planner and this check agree on the drift. The denim exception
        // stays separate: an Indigo wash is accepted only on palettes with
        // no resident Navy.
        const LITERAL_SOCK_NEUTRAL_FAMILY = new Set([
          "Charcoal",
          "Navy",
          "Black",
          "Light Gray",
          "Pewter",
          "Warm Gray",
          "Taupe",
          "Khaki",
          "Stone",
          "Sand",
          "Dark Brown",
          "Chocolate Brown",
          "Espresso",
          "Tan",
          "Camel",
        ]);
        const isDenimFallback =
          group.garmentType === "casual-dress-socks" &&
          group.colorName === "Indigo" &&
          !resolvePalette(id).swatches.some((swatch) => swatch.name === "Navy");
        if (
          (group.garmentType === "dress-socks" ||
            group.garmentType === "casual-dress-socks") &&
          !LITERAL_SOCK_NEUTRAL_FAMILY.has(group.colorName) &&
          !isDenimFallback
        ) {
          violations.push(
            `${id} ${group.garmentType}: non-neutral group color "${group.colorName}"`,
          );
        }
      }
    }
    expect(violations).toEqual([]);
  });

  it("holds structural invariants across every palette and routine (aggregate sweep)", () => {
    const violations: string[] = [];
    const routines = [
      DEFAULT_STARTER_ROUTINE,
      routineWith(
        { "business-casual": "2-weeks", formal: "2-weeks" },
        "four-season",
      ),
      routineWith(
        { everyday: "7-10-days", "smart-casual": "1-2-days" },
        "mostly-warm",
      ),
      routineWith({ everyday: "7-10-days" }, "mostly-cold"),
      routineWith({ formal: "rarely" }, "four-season"),
      routineWith({ lounge: "rarely" }, "mostly-cold"),
    ];
    for (const { id } of PALETTES) {
      for (const routine of routines) {
        const palette = resolvePalette(id);
        const capsule = buildSeededCloset(id, routine);
        const groups = planSockGroups({ routine, items: capsule, palette });
        const demand = computeSockDemand(routine);
        for (const sockType of SOCK_GARMENT_TYPES) {
          const typeGroups = groups.filter(
            (group) => group.garmentType === sockType,
          );
          const label = `${id} ${sockType}`;
          if (demand[sockType] === 0) {
            if (typeGroups.length > 0) {
              violations.push(`${label}: groups planned for zero demand`);
            }
            continue;
          }
          if (typeGroups.length === 0) {
            violations.push(
              `${label}: no groups for demand ${demand[sockType]}`,
            );
            continue;
          }
          if (typeGroups.length > SOCK_MAX_GROUPS_BY_TYPE[sockType]) {
            violations.push(`${label}: ${typeGroups.length} groups`);
          }
          const totalPairs = typeGroups.reduce(
            (sum, group) => sum + group.targetCount,
            0,
          );
          if (totalPairs !== demand[sockType]) {
            violations.push(
              `${label}: pair split ${totalPairs} != demand ${demand[sockType]}`,
            );
          }
          for (const group of typeGroups) {
            if (group.targetCount < 1) {
              violations.push(`${label}: ${group.colorName} holds 0 pairs`);
            }
            if (!/^#[0-9A-Fa-f]{6}$/.test(group.colorHex)) {
              violations.push(`${label}: bad hex for ${group.colorName}`);
            }
          }
          if (
            typeGroups.length > 1 &&
            demand[sockType] >= SOCK_MIN_PAIRS_PER_GROUP * typeGroups.length
          ) {
            for (const group of typeGroups) {
              if (group.targetCount < SOCK_MIN_PAIRS_PER_GROUP) {
                violations.push(
                  `${label}: ${group.colorName} below the 2-pair floor at ${group.targetCount}`,
                );
              }
            }
          }
          for (let index = 1; index < typeGroups.length; index += 1) {
            const previous = typeGroups[index - 1];
            const current = typeGroups[index];
            if (previous === undefined || current === undefined) {
              continue;
            }
            const nameOrder = previous.colorName.localeCompare(
              current.colorName,
            );
            if (
              previous.targetCount < current.targetCount ||
              (previous.targetCount === current.targetCount && nameOrder > 0)
            ) {
              violations.push(
                `${label}: groups out of order (${previous.colorName} ${previous.targetCount} before ${current.colorName} ${current.targetCount})`,
              );
            }
          }
        }
      }
    }
    expect(violations).toEqual([]);
  });
});

describe("buildSeededCloset sock groups", () => {
  const capsule = buildSeededCloset("mid-cool", DEFAULT_STARTER_ROUTINE);
  const sockDemand = computeSockDemand(DEFAULT_STARTER_ROUTINE);
  const sockItems = capsule.filter((item) =>
    isSockGarmentType(item.garmentType),
  );

  it("appends only zero-owned Need groups whose pair targets sum to the demand", () => {
    const groupCountByType = new Map<string, number>();
    const targetSumByType = new Map<string, number>();
    for (const item of sockItems) {
      expect(item.status).toBe("Need");
      expect(item.ownedCount).toBe(0);
      expect(item.category).toBe("Accessories");
      groupCountByType.set(
        item.garmentType,
        (groupCountByType.get(item.garmentType) ?? 0) + 1,
      );
      targetSumByType.set(
        item.garmentType,
        (targetSumByType.get(item.garmentType) ?? 0) + (item.targetCount ?? 0),
      );
    }
    for (const sockType of SOCK_GARMENT_TYPES) {
      const demand = sockDemand[sockType];
      const count = groupCountByType.get(sockType) ?? 0;
      if (demand === 0) {
        expect(count).toBe(0);
        continue;
      }
      expect(count).toBeGreaterThanOrEqual(1);
      expect(count).toBeLessThanOrEqual(SOCK_MAX_GROUPS_BY_TYPE[sockType]);
      expect(targetSumByType.get(sockType)).toBe(demand);
    }
  });

  it("never mints a zero-demand sock group (all-never routine and mostly-cold no-show)", () => {
    // The mint sites guard on target > 0, so a zero-demand sock type (all
    // tiers never; no-show on mostly-cold) produces no item at all — a seeded
    // closet can never contain a validator-invalid targetCount 0 group.
    const allNever: StarterRoutine = {
      coverage: {
        lounge: "never",
        everyday: "never",
        "smart-casual": "never",
        "business-casual": "never",
        formal: "never",
      },
      climate: "four-season",
    };
    const allNeverCloset = buildSeededCloset("mid-cool", allNever);
    expect(
      allNeverCloset.filter((item) => isSockGarmentType(item.garmentType)),
    ).toEqual([]);

    const everydayOnlyCold: StarterRoutine = {
      coverage: {
        ...allNever.coverage,
        everyday: "3-5-days",
      },
      climate: "mostly-cold",
    };
    expect(computeSockDemand(everydayOnlyCold)["no-show-socks"]).toBe(0);
    expect(
      buildSeededCloset("mid-cool", everydayOnlyCold).some(
        (item) => item.garmentType === "no-show-socks",
      ),
    ).toBe(false);
  });

  it("leaves quantity fields undefined on non-sock items", () => {
    for (const item of capsule.filter(
      (candidate) => !isSockGarmentType(candidate.garmentType),
    )) {
      expect(item.ownedCount).toBeUndefined();
      expect(item.targetCount).toBeUndefined();
      expect(item.targetEdited).toBeUndefined();
    }
  });

  it("mints unique starter accessory ids with the primary group on the bare id", () => {
    const ids = capsule.map((item) => item.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const item of sockItems) {
      expect(item.id.startsWith("starter-mid-cool-accessories-")).toBe(true);
    }
    // Default mid-cool plans one dress group (Charcoal, trousers-only band
    // at the 2-pair demand), three casual-dress color groups (Charcoal 2,
    // Navy 2, Stone 1 — an even split of the 5-pair everyday + smart demand
    // since 5 < 2 x 3, weighted Charcoal 2 / Navy 1 / Stone 1 by bottoms),
    // one crew group (everyday share plus the 2 cold lounge days -> 6
    // pairs), one no-show, and one boot group — minted in plan order so
    // primaries keep bare slot ids and later groups take -2/-3 suffixes.
    const dress = sockItemByType(capsule, "dress-socks");
    expect(dress?.id).toBe("starter-mid-cool-accessories-dress-socks");
    const casualDressGroups = sockItemsByType(capsule, "casual-dress-socks");
    expect(casualDressGroups.map((item) => item.id)).toEqual([
      "starter-mid-cool-accessories-casual-dress-socks",
      "starter-mid-cool-accessories-casual-dress-socks-2",
      "starter-mid-cool-accessories-casual-dress-socks-3",
    ]);
    expect(casualDressGroups.map((item) => item.colorName)).toEqual([
      "Charcoal",
      "Navy",
      "Stone",
    ]);
    expect(casualDressGroups.map((item) => item.targetCount)).toEqual([
      2, 2, 1,
    ]);
    const crewGroup = sockItemByType(capsule, "crew-socks");
    expect(crewGroup?.id).toBe("starter-mid-cool-accessories-crew-socks");
    expect(crewGroup?.title).toBe("Crew Socks");
    expect(crewGroup?.targetCount).toBe(6);
  });

  it("seeds titles from the resolved swatch name with blank notes and derives guide copy without hexes", () => {
    for (const item of sockItems) {
      // No-show and crew colors are flexible, so their titles stay bare
      // while the color fields stay populated for swatch rendering
      // (issue #109; crew joined the bare-title list in issue #125).
      const expectedTitle =
        item.garmentType === "no-show-socks" ||
        item.garmentType === "crew-socks"
          ? GARMENT_LABEL_BY_TYPE[item.garmentType]
          : `${item.colorName} ${GARMENT_LABEL_BY_TYPE[item.garmentType]}`;
      expect(item.title).toBe(expectedTitle);
      expect(item.notes).toBe("");
      expect(item.colorHex).toMatch(/^#[0-9A-Fa-f]{6}$/);
      const guide = resolveGarmentGuide(item.garmentType, item.colorName);
      expect(guide).not.toBeNull();
      expect(guide).not.toContain("#");
      expect(guide).not.toContain("{color}");
      // The no-show and crew notes intentionally omit the color placeholder
      // (both colors are flexible — issue #109/#125; boot copy is
      // material-only).
      if (
        item.garmentType === "casual-dress-socks" ||
        item.garmentType === "dress-socks"
      ) {
        expect(guide).toContain(item.colorName);
      }
    }
    const noShow = sockItemByType(sockItems, "no-show-socks");
    expect(noShow?.title).toBe("No-Show Socks");
    expect(noShow?.colorName).toBeTruthy();
    expect(noShow?.notes).toBe("");
    expect(
      resolveGarmentGuide("no-show-socks", noShow?.colorName ?? ""),
    ).toContain("Color is flexible");
    const crew = sockItemByType(sockItems, "crew-socks");
    expect(crew?.title).toBe("Crew Socks");
    expect(crew?.notes).toBe("");
    expect(resolveGarmentGuide("crew-socks", crew?.colorName ?? "")).toContain(
      "color is flexible",
    );
  });

  it("resolves mid-cool colors and seasons per planned group", () => {
    // Default mid-cool bottoms: jeans Navy + Charcoal (the Charcoal wash
    // keeps Charcoal; only non-neutral washes map to Navy), chinos Stone
    // (casual band only — the narrowed dress band is trousers-only), and
    // trousers Charcoal. Dress = one Charcoal group carrying the full
    // 2-pair demand; casual band weighs Charcoal 2 / Navy 1 / Stone 1
    // -> even split 2/2/1 of the 5-pair demand.
    const dressGroups = sockItemsByType(capsule, "dress-socks");
    expect(dressGroups.map((item) => item.colorName)).toEqual(["Charcoal"]);
    expect(dressGroups.map((item) => item.targetCount)).toEqual([2]);
    const casualDressGroups = sockItemsByType(capsule, "casual-dress-socks");
    expect(casualDressGroups.map((item) => item.season)).toEqual([
      "Year-Round",
      "Year-Round",
      "Year-Round",
    ]);
    expect(sockItemByType(capsule, "crew-socks")?.season).toBe("Year-Round");
    expect(sockItemByType(capsule, "boot-socks")?.season).toBe("Cold");
    expect(sockItemByType(capsule, "no-show-socks")?.season).toBe("Warm");
  });

  it("seeds the light-cool heuristic capsule with a Basics drawer of 7 groups and a chinos-free dress band", () => {
    // The first heuristic export (light-cool, lounge 7-10 / everyday 3-5 /
    // smart 1-2 / business-casual rarely / formal rarely, four-season): the
    // narrowed trousers-only dress band keeps Taupe chinos out of the dress
    // stack — Taupe chinos mint Taupe CASUAL DRESS socks — and the charcoal
    // jeans wash keeps Charcoal under the name-first denim rule. The
    // casual-dress stack sizes from everyday + smart (5 pairs, even split
    // 2/2/1 across three shades since 5 < 2 x 3), while the 9 cold lounge
    // days join everyday in the cushioned Crew stack (10 pairs, the
    // formula's 13 clamped by MAX_SOCK_GROUP_TARGET). Accessories holds 5
    // single-unit garments; the seeded Basics drawer is exactly these
    // 7 groups.
    const heuristicRoutine = routineWith(
      {
        lounge: "7-10-days",
        everyday: "3-5-days",
        "smart-casual": "1-2-days",
        "business-casual": "rarely",
        formal: "rarely",
      },
      "four-season",
    );
    const capsule = buildSeededCloset("light-cool", heuristicRoutine);
    const accessories = capsule.filter(
      (item) =>
        item.category === "Accessories" && !isSockGarmentType(item.garmentType),
    );
    expect(accessories.map((item) => item.garmentType).sort()).toEqual([
      "belt",
      "pocket-square",
      "sunglasses",
      "tie",
      "watch",
    ]);
    const sockGroups = capsule
      .filter((item) => isSockGarmentType(item.garmentType))
      .map(
        (item) => `${item.garmentType}:${item.colorName}:${item.targetCount}`,
      );
    expect(sockGroups).toEqual([
      "dress-socks:Light Gray:2",
      "dress-socks:Charcoal:1",
      "casual-dress-socks:Charcoal:2",
      "casual-dress-socks:Light Gray:2",
      "casual-dress-socks:Slate Blue:1",
      "crew-socks:Light Gray:10",
      "no-show-socks:Soft White:9",
      "boot-socks:Charcoal:3",
    ]);
    const summary = summarizeSockPairs(
      capsule.filter((item) => isSockGarmentType(item.garmentType)),
    );
    expect(summary).toEqual({
      groupCount: 8,
      ownedPairs: 0,
      targetPairs: 30,
    });
  });

  it("guarantees the suit color in the dress band while weighting pair splits by routine demand", () => {
    const lightCoolPalette = resolvePalette("light-cool");
    const suitAndTrousers = [
      { ...bottomItem("trousers", "Light Gray"), colorHex: "#9FA6AD" },
      {
        ...bottomItem("trousers", "Charcoal", "-suit"),
        id: "starter-light-cool-layers-suit",
        category: "Layers & Outerwear" as const,
        garmentType: "suit" as const,
        title: "Charcoal Suit",
        colorHex: "#363B40",
      },
    ];
    const dressSplit = (
      routine: StarterRoutine,
      items: readonly WardrobeItem[],
    ) =>
      planSockGroups({ routine, items, palette: lightCoolPalette })
        .filter((group) => group.garmentType === "dress-socks")
        .map((g) => [g.colorName, g.targetCount]);

    // 1. formal only -> suit gets the majority.
    expect(
      dressSplit(
        routineWith(
          {
            formal: "1-2-days",
            "business-casual": "never",
            "smart-casual": "never",
          },
          "four-season",
        ),
        suitAndTrousers,
      ),
    ).toEqual([
      ["Charcoal", 2],
      ["Light Gray", 1],
    ]);

    // 2. rarely formal/biz + 1-2-days smart-casual -> trousers gets the extra pair.
    expect(
      dressSplit(
        routineWith(
          {
            formal: "rarely",
            "business-casual": "rarely",
            "smart-casual": "1-2-days",
          },
          "four-season",
        ),
        suitAndTrousers,
      ),
    ).toEqual([
      ["Light Gray", 2],
      ["Charcoal", 1],
    ]);

    // 3. formal-heavy -> suit gets the majority.
    expect(
      dressSplit(
        routineWith(
          {
            formal: "3-5-days",
            "business-casual": "rarely",
            "smart-casual": "1-2-days",
          },
          "four-season",
        ),
        suitAndTrousers,
      ),
    ).toEqual([
      ["Charcoal", 4],
      ["Light Gray", 2],
    ]);

    // 4. Suit-inclusion guarantee across 3 distinct dress-band colors.
    const suitAndTwoTrousers = [
      ...suitAndTrousers,
      { ...bottomItem("trousers", "Taupe", "-2"), colorHex: "#9F9389" },
    ];
    expect(
      dressSplit(
        routineWith(
          {
            formal: "rarely",
            "business-casual": "3-5-days",
            "smart-casual": "1-2-days",
          },
          "four-season",
        ),
        suitAndTwoTrousers,
      ),
    ).toEqual([
      ["Light Gray", 4],
      ["Charcoal", 2],
    ]);
  });

  it("seeds casual dress socks Warm-season on mostly-warm while crew stays Year-Round", () => {
    const warmRoutine: StarterRoutine = {
      ...DEFAULT_STARTER_ROUTINE,
      climate: "mostly-warm",
    };
    const warmCapsule = buildSeededCloset("mid-cool", warmRoutine);
    const casualDressGroups = sockItemsByType(
      warmCapsule,
      "casual-dress-socks",
    );
    expect(casualDressGroups.length).toBeGreaterThanOrEqual(1);
    for (const item of casualDressGroups) {
      expect(item.season).toBe("Warm");
    }
    // Issue #125: the cushioned crew stack is Year-Round unconditionally.
    const crewGroups = sockItemsByType(warmCapsule, "crew-socks");
    expect(crewGroups.length).toBeGreaterThanOrEqual(1);
    for (const item of crewGroups) {
      expect(item.season).toBe("Year-Round");
    }
  });
});

describe("mintSockItem", () => {
  it("initializes blank notes while resolveGarmentGuide supplies the color-interpolated sock copy", () => {
    const item = mintSockItem({
      garmentType: "casual-dress-socks",
      targetCount: 4,
      colorName: "Charcoal",
      colorHex: "#363B40",
      paletteId: "mid-cool",
      routine: DEFAULT_STARTER_ROUTINE,
      usedIds: new Set<string>(),
    });
    expect(item.notes).toBe("");
    const guide = resolveGarmentGuide(item.garmentType, item.colorName);
    expect(guide).toContain("anchored in Charcoal");
    expect(guide).not.toContain("{color}");
    expect(guide).not.toContain("#");
    expect(item.id).toBe("starter-mid-cool-accessories-casual-dress-socks");
    expect(item.colorName).toBe("Charcoal");
    expect(item.colorHex).toBe("#363B40");
  });
});

describe("planRoutineSync sock rules", () => {
  const neverRoutine = routineWith({}, "four-season");
  const formalRoutine = routineWith({ formal: "1-2-days" }, "four-season");

  it("mints a dress-socks group when formal activates", () => {
    const seed = buildSeededCloset("mid-cool", neverRoutine);
    expect(seed.some((item) => isSockGarmentType(item.garmentType))).toBe(
      false,
    );

    const plan = planRoutineSync(seed, "mid-cool", formalRoutine);
    const added = sockItemByType(plan.toAdd, "dress-socks");
    expect(added).toBeDefined();
    expect(added?.status).toBe("Need");
    expect(added?.ownedCount).toBe(0);
    expect(added?.targetCount).toBe(
      computeSockDemand(formalRoutine)["dress-socks"],
    );
    // Formal-only routines seed a Charcoal suit (no trousers), so dress-socks
    // match the suit directly instead of falling back to leatherTone.
    expect(added?.colorName).toBe("Charcoal");
    expect(added?.id).toBe("starter-mid-cool-accessories-dress-socks");
  });

  it("removes stale untouched zero-owned groups when tiers deactivate", () => {
    const seeded = buildSeededCloset("mid-cool", formalRoutine);
    const plan = planRoutineSync(seeded, "mid-cool", neverRoutine);
    const dressItem = sockItemByType(seeded, "dress-socks");
    expect(plan.toRemoveIds).toContain(dressItem?.id);
    expect(
      plan.nextItems.some((item) => isSockGarmentType(item.garmentType)),
    ).toBe(false);
  });

  it("never removes or retargets groups with ownedCount > 0", () => {
    const seeded = buildSeededCloset("mid-cool", formalRoutine);
    const dressItem = sockItemByType(seeded, "dress-socks");
    if (dressItem === undefined) throw new Error("missing dress-socks seed");
    const ownedItem: WardrobeItem = {
      ...dressItem,
      ownedCount: 3,
      targetCount: 3,
      status: "Owned",
    };
    const items = seeded.map((item) =>
      item.id === dressItem?.id ? ownedItem : item,
    );

    const plan = planRoutineSync(items, "mid-cool", neverRoutine);
    expect(plan.toRemoveIds).not.toContain(ownedItem.id);
    const kept = plan.nextItems.find((item) => item.id === ownedItem.id);
    expect(kept?.ownedCount).toBe(3);
    expect(kept?.targetCount).toBe(3);
    expect(kept?.status).toBe("Owned");
    expect(plan.protectedSurplusCount).toBeGreaterThan(0);
  });

  it("protects a partially owned Need group even without targetEdited", () => {
    // The 3/3 Owned case above would also pass if sync protected by status;
    // a 2/5 Need group pins that protection keys off ownedCount itself.
    const seeded = buildSeededCloset("mid-cool", formalRoutine);
    const dressItem = sockItemByType(seeded, "dress-socks");
    if (dressItem === undefined) throw new Error("missing dress-socks seed");
    const partialItem: WardrobeItem = {
      ...dressItem,
      ownedCount: 2,
      targetCount: 5,
      status: "Need",
    };
    const items = seeded.map((item) =>
      item.id === dressItem?.id ? partialItem : item,
    );

    const dropPlan = planRoutineSync(items, "mid-cool", neverRoutine);
    expect(dropPlan.toRemoveIds).not.toContain(partialItem.id);
    const keptAfterDrop = dropPlan.nextItems.find(
      (item) => item.id === partialItem.id,
    );
    expect(keptAfterDrop?.ownedCount).toBe(2);
    expect(keptAfterDrop?.targetCount).toBe(5);
    expect(keptAfterDrop?.status).toBe("Need");

    const shiftPlan = planRoutineSync(
      items,
      "mid-cool",
      routineWith({ formal: "2-weeks" }, "four-season"),
    );
    expect(shiftPlan.toRemoveIds).not.toContain(partialItem.id);
    const keptAfterShift = shiftPlan.nextItems.find(
      (item) => item.id === partialItem.id,
    );
    expect(keptAfterShift?.ownedCount).toBe(2);
    expect(keptAfterShift?.targetCount).toBe(5);
    expect(keptAfterShift?.status).toBe("Need");
    // The heavier routine adds a Navy trouser alongside the Charcoal suit,
    // so the protected Charcoal group stays untouched while a Navy group mints.
    expect(
      shiftPlan.toAdd
        .filter((item) => item.garmentType === "dress-socks")
        .map((item) => item.colorName),
    ).toEqual(["Navy"]);
  });

  it("keeps targetEdited targets even when demand differs and never removes them at owned 0", () => {
    const seeded = buildSeededCloset("mid-cool", formalRoutine);
    const dressItem = sockItemByType(seeded, "dress-socks");
    if (dressItem === undefined) throw new Error("missing dress-socks seed");
    const editedItem: WardrobeItem = {
      ...dressItem,
      ownedCount: 0,
      targetCount: 7,
      targetEdited: true,
    };
    const items = seeded.map((item) =>
      item.id === dressItem?.id ? editedItem : item,
    );

    const planNever = planRoutineSync(items, "mid-cool", neverRoutine);
    expect(planNever.toRemoveIds).not.toContain(editedItem.id);
    expect(
      planNever.nextItems.find((item) => item.id === editedItem.id)
        ?.targetCount,
    ).toBe(7);

    const planFormal = planRoutineSync(items, "mid-cool", formalRoutine);
    expect(
      planFormal.nextItems.find((item) => item.id === editedItem.id)
        ?.targetCount,
    ).toBe(7);

    // Notes-only edits DO protect a zero-owned group from trimming
    // (issue #109 review ruling): user-authored notes are user content,
    // exactly like target/color provenance — the reducer stamps
    // notesEdited on any notes change, and the trim guard honors it. A
    // genuinely untouched zero-owned group stays the removal control.
    const notesEditedItem: WardrobeItem = {
      ...dressItem,
      ownedCount: 0,
      targetCount: 5,
      notes: "My custom brand preference",
      notesEdited: true,
    };
    const notesItems = seeded.map((item) =>
      item.id === dressItem?.id ? notesEditedItem : item,
    );
    const notesPlan = planRoutineSync(notesItems, "mid-cool", neverRoutine);
    expect(notesPlan.toRemoveIds).not.toContain(notesEditedItem.id);
    expect(
      notesPlan.nextItems.find((item) => item.id === notesEditedItem.id)?.notes,
    ).toBe("My custom brand preference");

    // The untouched control still trims when its demand disappears.
    const untouched: WardrobeItem = {
      ...dressItem,
      ownedCount: 0,
      targetCount: 5,
    };
    const untouchedItems = seeded.map((item) =>
      item.id === dressItem?.id ? untouched : item,
    );
    const untouchedPlan = planRoutineSync(
      untouchedItems,
      "mid-cool",
      neverRoutine,
    );
    expect(untouchedPlan.toRemoveIds).toContain(untouched.id);
    expect(sockItemByType(planFormal.toAdd, "dress-socks")).toBeUndefined();
  });

  it("keeps a colorEdited unmatched group and mints the planned replacement", () => {
    const seeded = buildSeededCloset("mid-cool", formalRoutine);
    const dressItem = sockItemByType(seeded, "dress-socks");
    if (dressItem === undefined) throw new Error("missing dress-socks seed");
    const recoloredItem: WardrobeItem = {
      ...dressItem,
      colorName: "Burgundy",
      colorHex: "#5C2230",
      colorEdited: true,
      ownedCount: 0,
      targetCount: 3,
    };
    const items = seeded.map((item) =>
      item.id === dressItem?.id ? recoloredItem : item,
    );

    const plan = planRoutineSync(items, "mid-cool", formalRoutine);
    // The Burgundy group matches no planned (dress-socks, Charcoal) group,
    // but colorEdited means the user picked the color: never auto-trimmed.
    expect(plan.toRemoveIds).not.toContain(recoloredItem.id);
    expect(plan.nextItems.find((item) => item.id === recoloredItem.id)).toEqual(
      recoloredItem,
    );
    // The planned Charcoal group (matching the suit) still mints alongside it.
    const minted = sockItemByType(plan.toAdd, "dress-socks");
    expect(minted?.colorName).toBe("Charcoal");
    expect(plan.protectedSurplusCount).toBeGreaterThan(0);
  });

  it("trims an unmatched untouched zero-owned group while retargeting the matched one", () => {
    const seeded = buildSeededCloset("mid-cool", formalRoutine);
    const dressItem = sockItemByType(seeded, "dress-socks");
    if (dressItem === undefined) throw new Error("missing dress-socks seed");
    // A second, never-planned Navy dress group (as if the static seeding of
    // an older schema had doubled the group), plus a STALE target on the
    // matched group — one sync must both trim the unmatched group and
    // retarget the matched one, proving the two actions coexist.
    const staleNavy: WardrobeItem = {
      ...dressItem,
      id: "starter-mid-cool-accessories-dress-socks-2",
      colorName: "Navy",
      colorHex: "#1E2A3A",
    };
    const plannedTarget = computeSockDemand(formalRoutine)["dress-socks"];
    const driftedCharcoal: WardrobeItem = {
      ...dressItem,
      targetCount: plannedTarget + 2,
    };
    const items = [
      ...seeded.map((item) =>
        item.id === dressItem.id ? driftedCharcoal : item,
      ),
      staleNavy,
    ];

    const plan = planRoutineSync(items, "mid-cool", formalRoutine);
    expect(plan.toRemoveIds).toContain(staleNavy.id);
    expect(plan.toRemoveIds).not.toContain(dressItem.id);
    expect(plan.sockTargetUpdates).toEqual([
      {
        id: dressItem.id,
        targetCount: plannedTarget,
        season: sockSeasonFor("dress-socks", formalRoutine),
      },
    ]);
    const nextById = new Map(plan.nextItems.map((item) => [item.id, item]));
    expect(nextById.get(dressItem.id)?.targetCount).toBe(plannedTarget);
  });

  it("corrects untouched zero-owned targets to the newly planned split per color", () => {
    // Synthetic wardrobe: one Navy chinos + one Charcoal trousers (both
    // neutral, 1+1 weights) with casual-dress groups seeded from a heavier
    // routine.
    const bottoms: WardrobeItem[] = [
      bottomItem("chinos", "Navy"),
      bottomItem("trousers", "Charcoal"),
    ];
    const casualSeed = sockItemByType(
      buildSeededCloset(
        "mid-cool",
        routineWith({ everyday: "7-10-days" }, "four-season"),
      ),
      "casual-dress-socks",
    );
    if (casualSeed === undefined) {
      throw new Error("missing casual-dress-socks seed");
    }
    const currentItems: WardrobeItem[] = [
      ...bottoms,
      {
        ...casualSeed,
        id: "starter-mid-cool-accessories-casual-dress-socks",
        colorName: "Navy",
        colorHex: "#1E2A3A",
        targetCount: 4,
      },
      {
        ...casualSeed,
        id: "starter-mid-cool-accessories-casual-dress-socks-2",
        colorName: "Charcoal",
        colorHex: "#363B40",
        targetCount: 4,
      },
    ];

    const lighterRoutine = routineWith({ everyday: "3-5-days" }, "four-season");
    const plan = planRoutineSync(currentItems, "mid-cool", lighterRoutine);
    // The 4-pair lighter demand splits Charcoal 2 / Navy 2 across the
    // matched (type, color) groups; each correction also reconciles the
    // routine-derived season.
    expect(plan.sockTargetUpdates).toEqual([
      {
        id: "starter-mid-cool-accessories-casual-dress-socks-2",
        targetCount: 2,
        season: "Year-Round",
      },
      {
        id: "starter-mid-cool-accessories-casual-dress-socks",
        targetCount: 2,
        season: "Year-Round",
      },
    ]);
    const nextById = new Map(plan.nextItems.map((item) => [item.id, item]));
    expect(
      nextById.get("starter-mid-cool-accessories-casual-dress-socks")
        ?.targetCount,
    ).toBe(2);
    expect(
      nextById.get("starter-mid-cool-accessories-casual-dress-socks-2")
        ?.targetCount,
    ).toBe(2);
    // Both planned casual-dress groups matched existing items; no
    // casual-dress/dress group mints (the crew and no-show groups may still
    // mint — this routine activates them).
    expect(
      plan.toAdd.filter(
        (item) =>
          item.garmentType === "casual-dress-socks" ||
          item.garmentType === "dress-socks",
      ),
    ).toEqual([]);
  });

  it("reports sock silhouette deltas with pair targets summed from the planned groups", () => {
    const seeded = buildSeededCloset("mid-cool", DEFAULT_STARTER_ROUTINE);
    // everyday rarely drives casual-dress demand to 2 pairs: the
    // total-capped selection keeps two color groups (Charcoal 1 / Navy 1)
    // and the Stone group — untouched and zero-owned — trims. The breakdown
    // row's targetCount is the planned PAIR total (2), not the group count.
    const thinRoutine = routineWith({ everyday: "rarely" }, "four-season");
    const plan = planRoutineSync(seeded, "mid-cool", thinRoutine);
    const casualDemand = computeSockDemand(thinRoutine)["casual-dress-socks"];
    expect(casualDemand).toBe(2);
    const casualEntry = plan.silhouetteBreakdown.find(
      (entry) => entry.garmentType === "casual-dress-socks",
    );
    expect(casualEntry).toBeDefined();
    expect(casualEntry?.targetCount).toBe(casualDemand);
    expect(casualEntry?.toRemoveCount).toBeGreaterThan(0);
  });

  it("never trims or retargets a user-added untouched zero-owned group (#207)", () => {
    // Mirror of the colorEdited-group pins, but for provenance: a custom-id
    // group is user content even with zero edits, so the sock pass never
    // treats it as an untouched seed — no trim when its demand disappears,
    // and no retarget when a planned group matches its color.
    const seeded = buildSeededCloset("mid-cool", formalRoutine);
    const dressItem = sockItemByType(seeded, "dress-socks");
    if (dressItem === undefined) throw new Error("missing dress-socks seed");
    const customGroup: WardrobeItem = {
      ...dressItem,
      id: "custom-dress-socks-charcoal",
      title: "Charcoal Dress Socks",
    };
    const items = seeded.map((item) =>
      item.id === dressItem?.id ? customGroup : item,
    );

    // Demand gone: the seeded untouched twin would trim; the custom stands.
    const planNever = planRoutineSync(items, "mid-cool", neverRoutine);
    expect(planNever.toRemoveIds).not.toContain(customGroup.id);
    const kept = planNever.nextItems.find((item) => item.id === customGroup.id);
    expect(kept?.targetCount).toBe(customGroup.targetCount);
    expect(kept?.season).toBe(customGroup.season);
    expect(planNever.protectedSurplusCount).toBeGreaterThan(0);

    // Demand present: matching the planned (dress-socks, Charcoal) group
    // must not retarget or re-season it either — the user's numbers stand.
    const driftedGroup: WardrobeItem = {
      ...customGroup,
      targetCount: (customGroup.targetCount ?? 0) + 2,
    };
    const driftedItems = seeded.map((item) =>
      item.id === dressItem?.id ? driftedGroup : item,
    );
    const planFormal = planRoutineSync(driftedItems, "mid-cool", formalRoutine);
    expect(planFormal.toRemoveIds).not.toContain(driftedGroup.id);
    expect(
      planFormal.sockTargetUpdates.some(
        (update) => update.id === driftedGroup.id,
      ),
    ).toBe(false);
    const keptDrifted = planFormal.nextItems.find(
      (item) => item.id === driftedGroup.id,
    );
    expect(keptDrifted?.targetCount).toBe(driftedGroup.targetCount);
    expect(keptDrifted?.season).toBe(driftedGroup.season);
  });

  it("prefers a user-added group as the match over an untouched seeded duplicate and trims the duplicate (#207)", () => {
    const seeded = buildSeededCloset("mid-cool", formalRoutine);
    const dressItem = sockItemByType(seeded, "dress-socks");
    if (dressItem === undefined) throw new Error("missing dress-socks seed");
    const plannedTarget = computeSockDemand(formalRoutine)["dress-socks"];
    const customGroup: WardrobeItem = {
      ...dressItem,
      id: "custom-dress-socks-charcoal",
      title: "Charcoal Dress Socks",
      targetCount: plannedTarget + 2,
    };
    const items = [...seeded, customGroup];

    const plan = planRoutineSync(items, "mid-cool", formalRoutine);
    // The custom group's identical color matches the planned group, and
    // provenance prefers it over the untouched seeded duplicate — so the
    // user target stands un-retargeted while the duplicate trims.
    expect(plan.toRemoveIds).toContain(dressItem.id);
    expect(plan.toRemoveIds).not.toContain(customGroup.id);
    expect(
      plan.sockTargetUpdates.some((update) => update.id === customGroup.id),
    ).toBe(false);
    const kept = plan.nextItems.find((item) => item.id === customGroup.id);
    expect(kept?.targetCount).toBe(plannedTarget + 2);
  });

  it("keeps a surviving custom sock group out of clothing color allocation", () => {
    // A protected (owned) vivid sock group rides outside the allocation
    // ledger: the clothing plan synced with the group present must equal
    // the plan synced without it — its color must not consume the ledger's
    // vivid capacity, co-wear tiers, or per-type color counts. Pinned on
    // the deep-cool lounge/everyday/biz routine where a Plum casual-dress
    // group verifiably shifted clothing picks while it was still
    // ledger-visible (pre-#125 taxonomy: the "crew" stack).
    const from = buildSeededCloset("deep-cool", DEFAULT_STARTER_ROUTINE);
    const to = routineWith(
      {
        lounge: "3-5-days",
        everyday: "3-5-days",
        "business-casual": "3-5-days",
      },
      "four-season",
    );
    const casualSeed = sockItemByType(
      buildSeededCloset("deep-cool", to),
      "casual-dress-socks",
    );
    if (casualSeed === undefined) {
      throw new Error("missing casual-dress-socks seed");
    }
    const vividSockGroup: WardrobeItem = {
      ...casualSeed,
      id: "custom-vivid-casual-dress-socks",
      title: "Plum Casual Dress Socks",
      colorName: "Plum",
      colorHex: "#6D4960",
      notes: "Custom vivid casual dress socks",
      status: "Owned",
      ownedCount: 1,
      targetCount: 1,
    };
    const planWith = planRoutineSync(
      [...from, vividSockGroup],
      "deep-cool",
      to,
    );
    const planWithout = planRoutineSync(from, "deep-cool", to);
    const clothingAdds = (plan: ReturnType<typeof planRoutineSync>) =>
      plan.toAdd.filter((item) => !isSockGarmentType(item.garmentType));
    expect(clothingAdds(planWith)).toEqual(clothingAdds(planWithout));
    expect(planWith.toRemoveIds).toEqual(planWithout.toRemoveIds);
  });
});

describe("summarizeSockPairs", () => {
  it("sums group and pair counts across seeded sock items", () => {
    const capsule = buildSeededCloset("mid-cool", DEFAULT_STARTER_ROUTINE);
    const demand = computeSockDemand(DEFAULT_STARTER_ROUTINE);
    const targetPairs = SOCK_GARMENT_TYPES.reduce(
      (sum, sockType) => sum + demand[sockType],
      0,
    );
    expect(summarizeSockPairs(capsule)).toEqual({
      groupCount:
        sockItemsByType(capsule, "dress-socks").length +
        sockItemsByType(capsule, "casual-dress-socks").length +
        sockItemsByType(capsule, "crew-socks").length +
        sockItemsByType(capsule, "no-show-socks").length +
        sockItemsByType(capsule, "boot-socks").length,
      ownedPairs: 0,
      targetPairs,
    });
  });

  it("sums owned/target pairs and ignores non-sock items", () => {
    const belt = buildSeededCloset("mid-cool", DEFAULT_STARTER_ROUTINE).find(
      (item) => item.garmentType === "belt",
    );
    if (belt === undefined) throw new Error("missing belt seed");
    const crew = sockItemByType(
      buildSeededCloset("mid-cool", DEFAULT_STARTER_ROUTINE),
      "crew-socks",
    );
    if (crew === undefined) throw new Error("missing crew-socks seed");
    const noShow = sockItemByType(
      buildSeededCloset("mid-cool", DEFAULT_STARTER_ROUTINE),
      "no-show-socks",
    );
    if (noShow === undefined) throw new Error("missing no-show-socks seed");
    expect(
      summarizeSockPairs([
        { ...crew, ownedCount: 2, targetCount: 5, status: "Need" },
        { ...noShow, ownedCount: 3, targetCount: 4, status: "Need" },
        belt,
      ]),
    ).toEqual({ groupCount: 2, ownedPairs: 5, targetPairs: 9 });
  });
});

describe("summarizeStarterCapsule ignores sock pair demand", () => {
  it("excludes sock pair counts from Accessories and the total", () => {
    const demand = computeScheduleDemand(DEFAULT_STARTER_ROUTINE, "menswear");
    const accessoriesExcludingSocks = GARMENT_TYPES.reduce(
      (sum, garmentType) =>
        isSockGarmentType(garmentType) ||
        GARMENT_CATEGORY_BY_TYPE[garmentType] !== "Accessories"
          ? sum
          : sum + demand.fixedCounts[garmentType],
      0,
    );
    expect(
      computeSockDemand(DEFAULT_STARTER_ROUTINE)["crew-socks"],
    ).toBeGreaterThan(0);
    expect(
      SOCK_GARMENT_TYPES.every(
        (sockType) => demand.fixedCounts[sockType] === 0,
      ),
    ).toBe(true);
    const summary = summarizeStarterCapsule(
      DEFAULT_STARTER_ROUTINE,
      "menswear",
    );
    expect(summary.byCategory.Accessories).toBe(accessoriesExcludingSocks);
  });
});
