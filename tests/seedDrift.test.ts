import { describe, expect, it } from "vitest";
import { resolvePalette } from "../src/data/palettes";
import {
  buildStarterCapsule,
  updateDefaultItemTitle,
} from "../src/data/starterCapsule";
import { planSeedDrift, type SeedDriftItem } from "../src/lib/seedDrift";
import type { StarterRoutine } from "../src/types/wardrobe";

const PALETTE_ID = "light-cool" as const;
const APPETITE = "rich" as const;
const TRACK = "menswear" as const;

const TEST_ROUTINE: StarterRoutine = {
  coverage: {
    lounge: "7-10-days",
    everyday: "3-5-days",
    "smart-casual": "1-2-days",
    "business-casual": "rarely",
    formal: "rarely",
  },
  climate: "four-season",
};

const palette = resolvePalette(PALETTE_ID, APPETITE);
const swatchByName = new Map(
  palette.swatches.map((swatch) => [swatch.name, swatch] as const),
);

function hexFor(colorName: string): string {
  const swatch = swatchByName.get(colorName);
  if (swatch === undefined) {
    throw new Error(`Unknown test swatch: ${colorName}`);
  }
  return swatch.hex;
}

/** Canonical pre/post-audit drift case: real substitutions + two rotations. */
const RECOLORS_BY_ID: Record<string, string> = {
  "starter-light-cool-base-tops-crewneck-tee-4": "Dusty Teal",
  "starter-light-cool-base-tops-crewneck-tee-7": "Plum",
  "starter-light-cool-base-tops-short-sleeve-shirt-2": "Dusty Teal",
  "starter-light-cool-base-tops-flannel": "Dusty Teal",
  "starter-light-cool-base-tops-polo": "Plum",
  "starter-light-cool-layers-hoodie-2": "Dusty Teal",
  "starter-light-cool-layers-sweater": "Plum",
  "starter-light-cool-layers-overshirt": "Slate Blue",
  "starter-light-cool-layers-overshirt-2": "Sage",
  "starter-light-cool-layers-jacket": "Sage",
  "starter-light-cool-accessories-watch": "Light Gray",
  "starter-light-cool-bottoms-lounge-shorts": "Charcoal",
  "starter-light-cool-bottoms-lounge-shorts-3": "Taupe",
  "starter-light-cool-bottoms-lounge-shorts-4": "Sage",
  "starter-light-cool-bottoms-lounge-shorts-5": "Light Gray",
};

const ROTATION_ONLY_RECOLORS_BY_ID: Record<string, string> = {
  "starter-light-cool-bottoms-lounge-shorts": "Charcoal",
  "starter-light-cool-bottoms-lounge-shorts-3": "Taupe",
  "starter-light-cool-bottoms-lounge-shorts-4": "Sage",
  "starter-light-cool-bottoms-lounge-shorts-5": "Light Gray",
  "starter-light-cool-layers-overshirt": "Slate Blue",
  "starter-light-cool-layers-overshirt-2": "Sage",
};

function buildTarget(): SeedDriftItem[] {
  return buildStarterCapsule(
    PALETTE_ID,
    TEST_ROUTINE,
    APPETITE,
    undefined,
    TRACK,
  );
}

function recolor(
  items: readonly SeedDriftItem[],
  recolorsById: Record<string, string>,
): SeedDriftItem[] {
  return items.map((item) => {
    const nextColorName = recolorsById[item.id];
    if (nextColorName === undefined) {
      return { ...item };
    }
    const nextTitle =
      updateDefaultItemTitle(
        item.title,
        item.colorName,
        nextColorName,
        item.garmentType,
        TRACK,
      ) ?? item.title;
    return {
      ...item,
      title: nextTitle,
      colorName: nextColorName,
      colorHex: hexFor(nextColorName),
    };
  });
}

function buildCanonicalWardrobe(): SeedDriftItem[] {
  return recolor(buildTarget(), RECOLORS_BY_ID);
}

function withOverrides(
  items: readonly SeedDriftItem[],
  overridesById: Record<string, Partial<SeedDriftItem>>,
): SeedDriftItem[] {
  return items.map((item) =>
    overridesById[item.id] === undefined
      ? { ...item }
      : { ...item, ...overridesById[item.id] },
  );
}

function suggestionTuples(plan: {
  suggestions: readonly {
    item: SeedDriftItem;
    fromName: string;
    toSwatch: { name: string };
  }[];
}): [string, string, string][] {
  return plan.suggestions.map(
    (suggestion) =>
      [suggestion.item.id, suggestion.fromName, suggestion.toSwatch.name] as [
        string,
        string,
        string,
      ],
  );
}

const CANONICAL_EXPECTED: [string, string, string][] = [
  ["starter-light-cool-base-tops-crewneck-tee-7", "Plum", "Burgundy"],
  [
    "starter-light-cool-base-tops-short-sleeve-shirt-2",
    "Dusty Teal",
    "Burgundy",
  ],
  ["starter-light-cool-layers-hoodie-2", "Dusty Teal", "Burgundy"],
  ["starter-light-cool-layers-sweater", "Plum", "Dusty Teal"],
  ["starter-light-cool-base-tops-flannel", "Dusty Teal", "Charcoal"],
  ["starter-light-cool-base-tops-polo", "Plum", "Slate Blue"],
  ["starter-light-cool-layers-jacket", "Sage", "Charcoal"],
  ["starter-light-cool-accessories-watch", "Light Gray", "Dark Brown"],
];

describe("planSeedDrift", () => {
  it("surfaces the canonical pre/post-audit drift as exactly 8 actionable suggestions", () => {
    const wardrobe = buildCanonicalWardrobe();
    const plan = planSeedDrift({
      items: wardrobe,
      paletteId: PALETTE_ID,
      routine: TEST_ROUTINE,
      colorAppetite: APPETITE,
      track: TRACK,
    });

    expect(suggestionTuples(plan)).toEqual(CANONICAL_EXPECTED);
    expect(plan.suggestions).toHaveLength(8);
    expect(plan.suggestions.every((row) => row.informational === false)).toBe(
      true,
    );

    // Absorber titles are default "{color} {silhouette}" titles, so every
    // row carries the retitled target.
    for (const row of plan.suggestions) {
      expect(row.nextTitle).toBe(
        `${row.toSwatch.name} ${row.item.title.slice(row.fromName.length + 1)}`,
      );
    }
    expect(plan.suggestions[0]?.nextTitle).toBe("Burgundy Crewneck Tee");

    // Pure rotations are silent: no lounge-shorts or overshirt ids.
    const rotatedPrefixes = [
      "starter-light-cool-bottoms-lounge-shorts",
      "starter-light-cool-layers-overshirt",
    ];
    for (const row of plan.suggestions) {
      for (const prefix of rotatedPrefixes) {
        expect(row.item.id.startsWith(prefix)).toBe(false);
      }
    }

    // Coverage gaps: every recolor stripped Burgundy from the wardrobe, so
    // it is the only resolved swatch no item represents.
    expect(plan.coverageGaps.map((swatch) => swatch.name)).toEqual([
      "Burgundy",
    ]);

    // Deterministic output.
    const second = planSeedDrift({
      items: wardrobe,
      paletteId: PALETTE_ID,
      routine: TEST_ROUTINE,
      colorAppetite: APPETITE,
      track: TRACK,
    });
    expect(second).toEqual(plan);
  });

  it("produces zero output for pure rotations (same colors, different slots)", () => {
    const wardrobe = recolor(buildTarget(), ROTATION_ONLY_RECOLORS_BY_ID);
    const plan = planSeedDrift({
      items: wardrobe,
      paletteId: PALETTE_ID,
      routine: TEST_ROUTINE,
      colorAppetite: APPETITE,
      track: TRACK,
    });

    expect(plan.suggestions).toEqual([]);
    expect(plan.coverageGaps).toEqual([]);
  });

  it("keeps Owned status on non-drift rows from creating new suggestions", () => {
    const wardrobe = withOverrides(buildCanonicalWardrobe(), {
      "starter-light-cool-bottoms-lounge-shorts-5": { status: "Owned" },
      "starter-light-cool-base-tops-crewneck-tee-5": { status: "Owned" },
    });
    const plan = planSeedDrift({
      items: wardrobe,
      paletteId: PALETTE_ID,
      routine: TEST_ROUTINE,
      colorAppetite: APPETITE,
      track: TRACK,
    });

    expect(
      plan.suggestions.filter((row) =>
        row.item.id.startsWith("starter-light-cool-bottoms-lounge-shorts"),
      ),
    ).toEqual([]);
    expect(suggestionTuples(plan)).toEqual(CANONICAL_EXPECTED);
  });

  it("emits one informational row when the only surplus holder is Owned/Upgrade", () => {
    const wardrobe = withOverrides(buildCanonicalWardrobe(), {
      "starter-light-cool-layers-hoodie-2": { status: "Owned" },
    });
    const plan = planSeedDrift({
      items: wardrobe,
      paletteId: PALETTE_ID,
      routine: TEST_ROUTINE,
      colorAppetite: APPETITE,
      track: TRACK,
    });

    expect(plan.suggestions).toHaveLength(8);
    const hoodieRows = plan.suggestions.filter(
      (row) => row.item.garmentType === "hoodie",
    );
    expect(hoodieRows).toHaveLength(1);
    expect(hoodieRows[0]?.informational).toBe(true);
    expect(hoodieRows[0]?.item.id).toBe("starter-light-cool-layers-hoodie-2");
    expect(hoodieRows[0]?.fromName).toBe("Dusty Teal");
    expect(hoodieRows[0]?.toSwatch.name).toBe("Burgundy");
    expect(hoodieRows[0]?.nextTitle).toBeUndefined();
    const [nonInformationalCount] = [
      plan.suggestions.filter((row) => row.informational === false).length,
    ];
    expect(nonInformationalCount).toBe(7);
  });

  it("never suggests or shows colorEdited Need surplus holders", () => {
    const wardrobe = withOverrides(buildCanonicalWardrobe(), {
      "starter-light-cool-layers-hoodie-2": { colorEdited: true },
    });
    const plan = planSeedDrift({
      items: wardrobe,
      paletteId: PALETTE_ID,
      routine: TEST_ROUTINE,
      colorAppetite: APPETITE,
      track: TRACK,
    });

    expect(
      plan.suggestions.filter((row) => row.item.garmentType === "hoodie"),
    ).toEqual([]);
    expect(plan.suggestions).toHaveLength(7);
    // The deficit color is globally absent, so it still surfaces as a gap.
    expect(plan.coverageGaps.map((swatch) => swatch.name)).toContain(
      "Burgundy",
    );
  });

  it("never assigns the same absorber to two deficit colors", () => {
    // Target: {Dusty Blue: 1, Burgundy: 1}; wardrobe: both shirts Dusty Teal.
    // Two deficits, one surplus color with two units — each unit must pair
    // with a distinct absorber so RECOLOR_ITEMS' by-id map stays consistent
    // with the preview.
    const wardrobe = withOverrides(buildCanonicalWardrobe(), {
      "starter-light-cool-base-tops-short-sleeve-shirt": {
        colorName: "Dusty Teal",
        colorHex: hexFor("Dusty Teal"),
      },
    });
    const plan = planSeedDrift({
      items: wardrobe,
      paletteId: PALETTE_ID,
      routine: TEST_ROUTINE,
      colorAppetite: APPETITE,
      track: TRACK,
    });

    const shirtRows = plan.suggestions.filter(
      (row) => row.item.garmentType === "short-sleeve-shirt",
    );
    expect(shirtRows).toHaveLength(2);
    const shirtIds = shirtRows.map((row) => row.item.id);
    expect(new Set(shirtIds).size).toBe(shirtIds.length);
    expect(new Set(shirtRows.map((row) => row.toSwatch.name))).toEqual(
      new Set(["Dusty Blue", "Burgundy"]),
    );
  });

  it("excludes kept protected rows from informational suggestions", () => {
    const wardrobe = withOverrides(buildCanonicalWardrobe(), {
      "starter-light-cool-layers-hoodie-2": {
        status: "Owned",
        colorEdited: true,
      },
    });
    const plan = planSeedDrift({
      items: wardrobe,
      paletteId: PALETTE_ID,
      routine: TEST_ROUTINE,
      colorAppetite: APPETITE,
      track: TRACK,
    });

    expect(
      plan.suggestions.filter((row) => row.item.garmentType === "hoodie"),
    ).toEqual([]);
    expect(plan.suggestions).toHaveLength(7);
    // The kept color still contributes to composition, so the deficit color
    // remains covered by the wardrobe and only surfaces as a coverage gap.
    expect(plan.coverageGaps.map((swatch) => swatch.name)).toContain(
      "Burgundy",
    );
  });

  it("lets a manual add satisfy a deficit so no suggestion is emitted", () => {
    const manualHoodie: SeedDriftItem = {
      id: "item-manual-1",
      title: "Burgundy Hoodie",
      garmentType: "hoodie",
      colorName: "Burgundy",
      colorHex: hexFor("Burgundy"),
      status: "Need",
    };
    const wardrobe = [...buildCanonicalWardrobe(), manualHoodie];
    const plan = planSeedDrift({
      items: wardrobe,
      paletteId: PALETTE_ID,
      routine: TEST_ROUTINE,
      colorAppetite: APPETITE,
      track: TRACK,
    });

    expect(
      plan.suggestions.filter((row) => row.item.garmentType === "hoodie"),
    ).toEqual([]);
    expect(plan.suggestions).toHaveLength(7);
  });

  it("excludes trailing surplus Need items from the baseline", () => {
    const target = buildTarget();
    const targetFlannelCount = target.filter(
      (item) => item.garmentType === "flannel",
    ).length;
    expect(targetFlannelCount).toBe(1);
    const extraFlannels: SeedDriftItem[] = [
      {
        id: "starter-light-cool-base-tops-flannel-extra-1",
        title: "Dusty Teal Flannel Shirt",
        garmentType: "flannel",
        colorName: "Dusty Teal",
        colorHex: hexFor("Dusty Teal"),
        status: "Need",
      },
      {
        id: "starter-light-cool-base-tops-flannel-extra-2",
        title: "Dusty Teal Flannel Shirt",
        garmentType: "flannel",
        colorName: "Dusty Teal",
        colorHex: hexFor("Dusty Teal"),
        status: "Need",
      },
    ];
    const wardrobe = [...buildCanonicalWardrobe(), ...extraFlannels];
    const plan = planSeedDrift({
      items: wardrobe,
      paletteId: PALETTE_ID,
      routine: TEST_ROUTINE,
      colorAppetite: APPETITE,
      track: TRACK,
    });

    const flannelRows = plan.suggestions.filter(
      (row) => row.item.garmentType === "flannel",
    );
    expect(suggestionTuples({ suggestions: flannelRows })).toEqual([
      ["starter-light-cool-base-tops-flannel", "Dusty Teal", "Charcoal"],
    ]);
    expect(plan.suggestions).toHaveLength(8);
  });

  it("returns empty coverageGaps when the wardrobe represents every resolved swatch", () => {
    const manualBag: SeedDriftItem = {
      id: "item-manual-1",
      title: "Burgundy Messenger Bag",
      garmentType: "bag",
      colorName: "Burgundy",
      colorHex: hexFor("Burgundy"),
      status: "Need",
    };
    const wardrobe = [...buildCanonicalWardrobe(), manualBag];
    const plan = planSeedDrift({
      items: wardrobe,
      paletteId: PALETTE_ID,
      routine: TEST_ROUTINE,
      colorAppetite: APPETITE,
      track: TRACK,
    });

    expect(plan.coverageGaps).toEqual([]);
    // The off-routine manual piece satisfies coverage without creating rows.
    expect(plan.suggestions).toHaveLength(8);
  });

  it("returns an empty plan with full coverage gaps for an empty wardrobe", () => {
    const plan = planSeedDrift({
      items: [],
      paletteId: PALETTE_ID,
      routine: TEST_ROUTINE,
      colorAppetite: APPETITE,
      track: TRACK,
    });

    expect(plan.suggestions).toEqual([]);
    expect(plan.coverageGaps.map((swatch) => swatch.name)).toEqual(
      palette.swatches.map((swatch) => swatch.name),
    );
  });

  it("never mutates frozen inputs", () => {
    const wardrobe = Object.freeze(
      buildCanonicalWardrobe().map((item) => Object.freeze({ ...item })),
    ) as readonly SeedDriftItem[];
    const routine = Object.freeze({
      coverage: Object.freeze({ ...TEST_ROUTINE.coverage }),
      climate: TEST_ROUTINE.climate,
    }) as StarterRoutine;
    const snapshot = JSON.parse(JSON.stringify(wardrobe)) as SeedDriftItem[];

    planSeedDrift({
      items: wardrobe,
      paletteId: PALETTE_ID,
      routine,
      colorAppetite: APPETITE,
      track: TRACK,
    });

    expect(JSON.parse(JSON.stringify(wardrobe))).toEqual(snapshot);
  });
});
