import { describe, expect, it } from "vitest";
import { planSeedDrift, type SeedDriftItem } from "../src/lib/seedDrift";
import {
  buildStarterCapsule,
  resolvePalette,
  updateDefaultItemTitle,
} from "../src/lib/seeding";
import type { StarterRoutine, WardrobeItem } from "../src/types/wardrobe";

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

/** Canonical pre/post-audit drift case: real substitutions + a rotation. */
const RECOLORS_BY_ID: Record<string, string> = {
  "starter-light-cool-base-tops-crewneck-tee-4": "Pine Green",
  "starter-light-cool-base-tops-short-sleeve-shirt": "Dusty Blue",
  "starter-light-cool-base-tops-flannel": "Powder Pink",
  "starter-light-cool-base-tops-polo": "Powder Pink",
  "starter-light-cool-layers-sweatshirt": "Pine Green",
  "starter-light-cool-layers-sweater": "Powder Pink",
  "starter-light-cool-layers-overshirt": "Slate Blue",
  "starter-light-cool-accessories-watch": "Light Gray",
  // #116: the knit-native lounge pool reseeded lounge-shorts as Light Gray
  // and lounge-shorts-2 as Slate Blue. The old 'Slate Blue' entry for -2
  // became seed-equal (its drift evaporated), so both entries are pinned to
  // still-off-seed swatches: shorts edits Charcoal over its Light Gray seed
  // and -2 edits Light Gray over its Slate Blue seed. Each produces one
  // observed suggestion pair, pinned in CANONICAL_EXPECTED below.
  "starter-light-cool-bottoms-lounge-shorts": "Charcoal",
  "starter-light-cool-bottoms-lounge-shorts-2": "Slate Blue",
};

// #116 + #189: a genuine pure rotation — shorts and -2 exchange their seeded
// colors (Light Gray <-> Charcoal), so the per-type color multiset still
// matches the regenerated target exactly and the plan stays silent.
const ROTATION_ONLY_RECOLORS_BY_ID: Record<string, string> = {
  "starter-light-cool-bottoms-lounge-shorts": "Charcoal",
  "starter-light-cool-bottoms-lounge-shorts-2": "Light Gray",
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
  ["starter-light-cool-base-tops-crewneck-tee-4", "Pine Green", "Burgundy"],
  ["starter-light-cool-base-tops-flannel", "Powder Pink", "Pine Green"],
  ["starter-light-cool-layers-sweater", "Powder Pink", "Burgundy"],
  // #116: with the knit-native pool reseeding these slots, both lounge
  // recolors are real substitutions — the Light Gray edit on -2 leaves
  // Slate Blue as the type's deficit, absorbed by the Charcoal edit on
  // shorts.
  ["starter-light-cool-bottoms-lounge-shorts-2", "Slate Blue", "Light Gray"],
  [
    "starter-light-cool-base-tops-short-sleeve-shirt",
    "Dusty Blue",
    "Soft White",
  ],
  ["starter-light-cool-base-tops-polo", "Powder Pink", "Sage"],
  ["starter-light-cool-layers-sweatshirt", "Pine Green", "Sage"],
  ["starter-light-cool-layers-overshirt", "Slate Blue", "Sage"],
  ["starter-light-cool-accessories-watch", "Light Gray", "Brushed Steel"],
];

describe("planSeedDrift", () => {
  it("surfaces the canonical pre/post-audit drift as exactly 9 actionable suggestions", () => {
    const wardrobe = buildCanonicalWardrobe();
    const plan = planSeedDrift({
      items: wardrobe,
      paletteId: PALETTE_ID,
      routine: TEST_ROUTINE,
      colorAppetite: APPETITE,
      track: TRACK,
    });

    expect(suggestionTuples(plan)).toEqual(CANONICAL_EXPECTED);
    expect(plan.suggestions).toHaveLength(9);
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
    expect(plan.suggestions[0]?.nextTitle).toBe("Burgundy T-Shirt");

    // #116: the lounge recolors are no longer a silent rotation — the
    // knit-native pool reseeded these slots, so the canonical plan carries
    // exactly the one pinned lounge row above. Pure-rotation silence is
    // asserted by the "produces zero output for pure rotations" test below,
    // whose fixture now swaps the seeded colors across the two slots.

    // Coverage gaps: the regenerated target seeds Burgundy on flannel #1
    // (which the canonical recolors leave intact), so every resolved swatch
    // stays represented.
    expect(plan.coverageGaps.map((swatch) => swatch.name)).toEqual([]);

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

    // #116: the canonical plan now carries one pinned lounge row (the
    // shorts substitution); the Owned lounge-shorts-5 override must not add
    // any further lounge suggestions on top of it.
    expect(
      suggestionTuples({
        suggestions: plan.suggestions.filter((row) =>
          row.item.id.startsWith("starter-light-cool-bottoms-lounge-shorts"),
        ),
      }),
    ).toEqual([
      [
        "starter-light-cool-bottoms-lounge-shorts-2",
        "Slate Blue",
        "Light Gray",
      ],
    ]);
    expect(suggestionTuples(plan)).toEqual(CANONICAL_EXPECTED);
  });

  it("emits one informational row when the only surplus holder is Owned/Upgrade", () => {
    const wardrobe = withOverrides(buildCanonicalWardrobe(), {
      "starter-light-cool-layers-sweater": { status: "Owned" },
    });
    const plan = planSeedDrift({
      items: wardrobe,
      paletteId: PALETTE_ID,
      routine: TEST_ROUTINE,
      colorAppetite: APPETITE,
      track: TRACK,
    });

    expect(plan.suggestions).toHaveLength(9);
    const sweaterRows = plan.suggestions.filter(
      (row) => row.item.garmentType === "sweater",
    );
    expect(sweaterRows).toHaveLength(1);
    expect(sweaterRows[0]?.informational).toBe(true);
    expect(sweaterRows[0]?.item.id).toBe("starter-light-cool-layers-sweater");
    expect(sweaterRows[0]?.fromName).toBe("Powder Pink");
    expect(sweaterRows[0]?.toSwatch.name).toBe("Burgundy");
    expect(sweaterRows[0]?.nextTitle).toBeUndefined();
    const [nonInformationalCount] = [
      plan.suggestions.filter((row) => row.informational === false).length,
    ];
    expect(nonInformationalCount).toBe(8);
  });

  it("never suggests or shows colorEdited Need surplus holders", () => {
    const wardrobe = withOverrides(buildCanonicalWardrobe(), {
      "starter-light-cool-layers-sweater": { colorEdited: true },
    });
    const plan = planSeedDrift({
      items: wardrobe,
      paletteId: PALETTE_ID,
      routine: TEST_ROUTINE,
      colorAppetite: APPETITE,
      track: TRACK,
    });

    expect(
      plan.suggestions.filter((row) => row.item.garmentType === "sweater"),
    ).toEqual([]);
    expect(plan.suggestions).toHaveLength(8);
    // The regenerated target also seeds Burgundy on flannel #1 (untouched
    // by the canonical recolors), so the deficit stays represented and never
    // surfaces as a coverage gap here — gap-surfacing for a globally absent
    // color is exercised in tests/seedDriftReference.test.ts.
    expect(plan.coverageGaps.map((swatch) => swatch.name)).not.toContain(
      "Burgundy",
    );
  });

  it("counts recorded stand-in provenance toward coverage without touching suggestion planning (#228)", () => {
    // A Stone chinos with recorded Taupe provenance represents the Taupe
    // slot: validation-on-read (resolveRecordedFallbackLineage) must accept
    // it, and the same hex without the field must NOT cover Taupe — the
    // coverage list stays hex-authoritative otherwise.
    const stoneChinosWithProvenance: WardrobeItem = {
      id: "custom-stone-chinos",
      title: "Stone Chinos",
      category: "Bottoms",
      garmentType: "chinos",
      colorName: "Stone",
      colorHex: "#B9B8B2",
      season: "Year-Round",
      status: "Need",
      notes: "",
      colorEdited: true,
      colorFallbackFrom: "Taupe",
    };
    const withProvenance = planSeedDrift({
      items: [stoneChinosWithProvenance],
      paletteId: PALETTE_ID,
      routine: TEST_ROUTINE,
      colorAppetite: APPETITE,
      track: TRACK,
    });
    expect(
      withProvenance.coverageGaps.map((swatch) => swatch.name),
    ).not.toContain("Taupe");
    // Positive control: an unrelated palette swatch is still a real gap.
    expect(withProvenance.coverageGaps.map((swatch) => swatch.name)).toContain(
      "Slate Blue",
    );

    const stoneChinosWithoutProvenance: WardrobeItem = {
      ...stoneChinosWithProvenance,
      colorFallbackFrom: undefined,
    };
    const withoutProvenance = planSeedDrift({
      items: [stoneChinosWithoutProvenance],
      paletteId: PALETTE_ID,
      routine: TEST_ROUTINE,
      colorAppetite: APPETITE,
      track: TRACK,
    });
    expect(
      withoutProvenance.coverageGaps.map((swatch) => swatch.name),
    ).toContain("Taupe");
  });

  it("never assigns the same absorber to two deficit colors", () => {
    // Target tees hold Burgundy, Slate Blue, and Charcoal alongside the
    // wardrobe's other tee colors; collapsing two tee holders onto Dusty Blue
    // creates additional deficits across three tee absorbers — each deficit
    // must pair with a distinct absorber so RECOLOR_ITEMS' by-id map stays
    // consistent with the preview.
    const wardrobe = withOverrides(buildCanonicalWardrobe(), {
      "starter-light-cool-base-tops-crewneck-tee-3": {
        colorName: "Dusty Blue",
        colorHex: hexFor("Dusty Blue"),
      },
      "starter-light-cool-base-tops-crewneck-tee-5": {
        colorName: "Dusty Blue",
        colorHex: hexFor("Dusty Blue"),
      },
    });
    const plan = planSeedDrift({
      items: wardrobe,
      paletteId: PALETTE_ID,
      routine: TEST_ROUTINE,
      colorAppetite: APPETITE,
      track: TRACK,
    });

    const teeRows = plan.suggestions.filter(
      (row) => row.item.garmentType === "crewneck-tee",
    );
    expect(teeRows).toHaveLength(3);
    const teeIds = teeRows.map((row) => row.item.id);
    expect(new Set(teeIds).size).toBe(teeIds.length);
    expect(new Set(teeRows.map((row) => row.toSwatch.name))).toEqual(
      new Set(["Burgundy", "Slate Blue", "Charcoal"]),
    );
  });

  it("excludes kept protected rows from informational suggestions", () => {
    const wardrobe = withOverrides(buildCanonicalWardrobe(), {
      "starter-light-cool-layers-sweater": {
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
      plan.suggestions.filter((row) => row.item.garmentType === "sweater"),
    ).toEqual([]);
    expect(plan.suggestions).toHaveLength(8);
    // The kept color still contributes to composition; the regenerated
    // target also seeds Burgundy on flannel #1, so the deficit stays covered
    // by the wardrobe and never surfaces as a coverage gap here.
    expect(plan.coverageGaps.map((swatch) => swatch.name)).not.toContain(
      "Burgundy",
    );
  });

  it("lets a manual add satisfy a deficit so no suggestion is emitted", () => {
    const manualSweater: SeedDriftItem = {
      id: "item-manual-1",
      title: "Burgundy Sweater",
      garmentType: "sweater",
      colorName: "Burgundy",
      colorHex: hexFor("Burgundy"),
      status: "Need",
    };
    const wardrobe = [...buildCanonicalWardrobe(), manualSweater];
    const plan = planSeedDrift({
      items: wardrobe,
      paletteId: PALETTE_ID,
      routine: TEST_ROUTINE,
      colorAppetite: APPETITE,
      track: TRACK,
    });

    expect(
      plan.suggestions.filter((row) => row.item.garmentType === "sweater"),
    ).toEqual([]);
    expect(plan.suggestions).toHaveLength(8);
  });

  it("never flags user-added items: a custom watch beside the seeded one rides above the routine target (#207)", () => {
    // The repro: a custom (non-starter) watch beside the seeded watch under a
    // watch-target-1 routine. The two-watch multiset {Brushed Steel, Charcoal}
    // vs the target {Brushed Steel} is pure surplus — no deficit, so the old
    // composition could only have surfaced it as a drift row; under ADR 0007
    // the plan must stay silent and never name either watch. Charcoal IS a
    // light-cool anchor, so the off-palette disclosure also stays empty.
    const customWatch: SeedDriftItem = {
      id: "2fb0c36c-58a9-4885-b41d-59136fabfb6d",
      title: "Charcoal Sport Watch Band for Pixel Watch 4",
      garmentType: "watch",
      colorName: "Charcoal",
      colorHex: hexFor("Charcoal"),
      status: "Need",
    };
    const wardrobe = [
      ...buildTarget().filter((item) => item.garmentType === "watch"),
      customWatch,
    ];
    const plan = planSeedDrift({
      items: wardrobe,
      paletteId: PALETTE_ID,
      routine: TEST_ROUTINE,
      colorAppetite: APPETITE,
      track: TRACK,
    });

    expect(plan.suggestions).toEqual([]);
    expect(plan.suggestions.some((row) => row.item.id === customWatch.id)).toBe(
      false,
    );
    expect(
      plan.suggestions.some(
        (row) =>
          row.item.colorName === "Charcoal" &&
          row.toSwatch.name === "Brushed Steel",
      ),
    ).toBe(false);
    // No watch-driven coverage gap either: Charcoal is a light-cool anchor,
    // so the custom piece represents its color like any manual add.
    expect(plan.coverageGaps.some((swatch) => swatch.name === "Charcoal")).toBe(
      false,
    );
  });

  it("never names a user-added absorber even when it holds surplus (#207)", () => {
    // The canonical seeded sweater (recolored to Plum, NOT colorEdited) would
    // emit a drift row; a custom Need sweater beside it holds surplus of an
    // unrelated color. The custom item comes FIRST so the absorber scan
    // encounters it before the seeded piece — the seeded-only filter, not
    // scan order, is what keeps the row off the custom piece: drift rewrites
    // engine pieces only.
    const customSweater: SeedDriftItem = {
      id: "item-manual-1",
      title: "Charcoal Sweater",
      garmentType: "sweater",
      colorName: "Charcoal",
      colorHex: hexFor("Charcoal"),
      status: "Need",
    };
    const wardrobe = [customSweater, ...buildCanonicalWardrobe()];
    const plan = planSeedDrift({
      items: wardrobe,
      paletteId: PALETTE_ID,
      routine: TEST_ROUTINE,
      colorAppetite: APPETITE,
      track: TRACK,
    });

    const sweaterRows = plan.suggestions.filter(
      (row) => row.item.garmentType === "sweater",
    );
    expect(sweaterRows).toHaveLength(1);
    expect(sweaterRows[0]?.item.id).toBe("starter-light-cool-layers-sweater");
    expect(
      plan.suggestions.some((row) => row.item.id === customSweater.id),
    ).toBe(false);
  });

  it("never emits an informational row naming a user-added surplus holder (#207)", () => {
    // The only surplus holder of a type is a custom Owned piece beside an
    // existing deficit: the old representative scan would disclose the
    // deficit through the custom item. Under ADR 0007 drift discloses
    // through seeded pieces only, so the plan stays silent for the type.
    const customOwnedSweater: SeedDriftItem = {
      id: "item-manual-1",
      title: "Powder Pink Sweater",
      garmentType: "sweater",
      colorName: "Powder Pink",
      colorHex: hexFor("Powder Pink"),
      status: "Owned",
    };
    const wardrobe = [
      ...buildCanonicalWardrobe().filter(
        (item) => item.garmentType !== "sweater",
      ),
      customOwnedSweater,
    ];
    const plan = planSeedDrift({
      items: wardrobe,
      paletteId: PALETTE_ID,
      routine: TEST_ROUTINE,
      colorAppetite: APPETITE,
      track: TRACK,
    });

    expect(
      plan.suggestions.filter((row) => row.item.garmentType === "sweater"),
    ).toEqual([]);
    expect(
      plan.suggestions.some((row) => row.item.id === customOwnedSweater.id),
    ).toBe(false);
  });

  it("excludes trailing surplus Need items from the baseline", () => {
    const target = buildTarget();
    const targetFlannels = target.filter(
      (item) => item.garmentType === "flannel",
    );
    expect(targetFlannels).toHaveLength(2);
    const burgundyFlannel = targetFlannels.find(
      (item) => item.colorName === "Burgundy",
    );
    expect(burgundyFlannel).toBeDefined();
    if (!burgundyFlannel) return;

    const extraFlannels: SeedDriftItem[] = [
      {
        id: "starter-light-cool-base-tops-flannel-extra-1",
        title: "Burgundy Flannel Shirt",
        garmentType: "flannel",
        colorName: "Burgundy",
        colorHex: hexFor("Burgundy"),
        status: "Need",
      },
      {
        id: "starter-light-cool-base-tops-flannel-extra-2",
        title: "Powder Pink Flannel Shirt",
        garmentType: "flannel",
        colorName: "Powder Pink",
        colorHex: hexFor("Powder Pink"),
        status: "Need",
      },
    ];
    const wardrobe = [
      ...recolor(buildCanonicalWardrobe(), {
        [burgundyFlannel.id]: "Powder Pink",
      }),
      ...extraFlannels,
    ];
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
      ["starter-light-cool-base-tops-flannel", "Powder Pink", "Pine Green"],
      [burgundyFlannel.id, "Powder Pink", "Burgundy"],
    ]);
    expect(
      plan.suggestions.some((row) =>
        extraFlannels.some((extra) => extra.id === row.item.id),
      ),
    ).toBe(false);
    expect(plan.suggestions).toHaveLength(10);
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
    expect(plan.suggestions).toHaveLength(9);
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

  it("produces zero spurious suggestions and zero spurious coverageGaps for reduced seeded items (#191)", () => {
    const formalRoutine: StarterRoutine = {
      coverage: {
        lounge: "1-2-days",
        everyday: "3-5-days",
        "smart-casual": "3-5-days",
        "business-casual": "3-5-days",
        formal: "3-5-days",
      },
      climate: "four-season",
    };
    const seeded = buildStarterCapsule(
      "light-cool",
      formalRoutine,
      "rich",
      undefined,
      "menswear",
    );
    expect(
      seeded.some(
        (item) =>
          item.garmentType === "dress-shirt" && item.colorName === "White",
      ),
    ).toBe(true);

    const plan = planSeedDrift({
      items: seeded,
      paletteId: "light-cool",
      routine: formalRoutine,
      colorAppetite: "rich",
      track: "menswear",
    });

    expect(plan.suggestions).toEqual([]);
    expect(plan.coverageGaps).toEqual([]);
  });
});
