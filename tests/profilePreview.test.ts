import { describe, expect, it } from "vitest";
import {
  buildCapsulePreview,
  buildClosetImpact,
  type PreviewSettings,
} from "@/lib/profilePreview";
import {
  buildSeededCloset,
  isSockGarmentType,
  planRoutineSync,
  resolvePalette,
  summarizeSockPairs,
  summarizeStarterCapsule,
} from "@/lib/seeding";
import { getCuratedColorRanks } from "@/lib/wardrobeOrder";
import type {
  ItemStatus,
  PaletteMoodTuning,
  StarterRoutine,
  WardrobeItem,
} from "@/types/wardrobe";

const FOUR_SEASON_WFH: StarterRoutine = {
  coverage: {
    lounge: "7-10-days",
    everyday: "3-5-days",
    "smart-casual": "1-2-days",
    "business-casual": "rarely",
    formal: "rarely",
  },
  climate: "four-season",
};

const OFFICE_HEAVY: StarterRoutine = {
  coverage: {
    lounge: "rarely",
    everyday: "1-2-days",
    "smart-casual": "3-5-days",
    "business-casual": "3-5-days",
    formal: "1-2-days",
  },
  climate: "mostly-cold",
};

// Issue #220 acceptance floor: >= 3 settings over 2 palettes x 2 appetites.
// The four grid entries also spread tracks, mood tuning, and routines so the
// parity sweeps are not all run through one argument bundle.
const MID_COOL_MINIMAL_MENSWEAR: PreviewSettings = {
  paletteId: "mid-cool",
  colorAppetite: "minimal",
  vibrancy: "muted",
  harmony: "balanced",
  track: "menswear",
  routine: FOUR_SEASON_WFH,
};

const MID_COOL_RICH_WOMENSWEAR: PreviewSettings = {
  paletteId: "mid-cool",
  colorAppetite: "rich",
  vibrancy: "vivid",
  harmony: "contrast",
  track: "womenswear",
  routine: OFFICE_HEAVY,
};

const LIGHT_WARM_MINIMAL_NEUTRAL: PreviewSettings = {
  paletteId: "light-warm",
  colorAppetite: "minimal",
  vibrancy: "pastel",
  harmony: "tonal",
  track: "gender-neutral",
  routine: OFFICE_HEAVY,
};

const LIGHT_WARM_RICH_MENSWEAR: PreviewSettings = {
  paletteId: "light-warm",
  colorAppetite: "rich",
  vibrancy: "rich",
  harmony: "balanced",
  track: "menswear",
  routine: FOUR_SEASON_WFH,
};

const SETTINGS_GRID: readonly PreviewSettings[] = [
  MID_COOL_MINIMAL_MENSWEAR,
  MID_COOL_RICH_WOMENSWEAR,
  LIGHT_WARM_MINIMAL_NEUTRAL,
  LIGHT_WARM_RICH_MENSWEAR,
];

const KEPT_OFF_PALETTE = {
  colorName: "Hot Magenta",
  colorHex: "#FF00AA",
} as const;

const UNKEPT_OFF_PALETTE = {
  colorName: "Mustard",
  colorHex: "#C4912C",
} as const;

function settingsLabel(settings: PreviewSettings): string {
  return [
    settings.paletteId,
    settings.colorAppetite,
    settings.vibrancy,
    settings.harmony,
    settings.track,
  ].join("|");
}

function tuningOf(settings: PreviewSettings): PaletteMoodTuning {
  return { vibrancy: settings.vibrancy, harmony: settings.harmony };
}

function seededClosetFor(settings: PreviewSettings): WardrobeItem[] {
  return buildSeededCloset(
    settings.paletteId,
    settings.routine,
    settings.colorAppetite,
    tuningOf(settings),
    settings.track,
  );
}

/**
 * Mixed-status, partly off-palette, partly kept wardrobe seeded against the
 * opposite routine so every impact sub-planner has real work to do.
 */
function buildMixedWardrobe(settings: PreviewSettings): WardrobeItem[] {
  const driftRoutine =
    settings.routine === FOUR_SEASON_WFH ? OFFICE_HEAVY : FOUR_SEASON_WFH;
  const closet = buildSeededCloset(
    settings.paletteId,
    driftRoutine,
    settings.colorAppetite,
    tuningOf(settings),
    settings.track,
  );
  const statuses: readonly ItemStatus[] = ["Need", "Owned", "Upgrade"];
  return closet.map((item, index) => {
    if (isSockGarmentType(item.garmentType)) {
      return { ...item };
    }
    const status = statuses[index % statuses.length] ?? "Need";
    const recolored = index % 5 === 0;
    return {
      ...item,
      status,
      ...(recolored ? KEPT_OFF_PALETTE : {}),
      ...(index % 3 === 1 ? { colorEdited: true } : {}),
    };
  });
}

describe("buildCapsulePreview", () => {
  it("closets deep-equal a direct buildSeededCloset call across the settings grid", () => {
    const violations: string[] = [];
    for (const settings of SETTINGS_GRID) {
      const expected = seededClosetFor(settings);
      const actual = buildCapsulePreview(settings).closet;
      if (JSON.stringify(actual) !== JSON.stringify(expected)) {
        violations.push(
          `${settingsLabel(settings)}: preview closet diverged from buildSeededCloset`,
        );
      }
    }
    expect(violations, violations.join("\n")).toEqual([]);
  });

  it("resolves the same palette, starter summary, and sock totals as direct planner calls", () => {
    const violations: string[] = [];
    let sawSockGroups = false;
    for (const settings of SETTINGS_GRID) {
      const plan = buildCapsulePreview(settings);
      const label = settingsLabel(settings);

      const expectedPalette = resolvePalette(
        settings.paletteId,
        settings.colorAppetite,
        tuningOf(settings),
        settings.track,
      );
      if (JSON.stringify(plan.palette) !== JSON.stringify(expectedPalette)) {
        violations.push(`${label}: palette diverged from resolvePalette`);
      }

      const expectedSummary = summarizeStarterCapsule(
        settings.routine,
        settings.track,
      );
      if (JSON.stringify(plan.summary) !== JSON.stringify(expectedSummary)) {
        violations.push(
          `${label}: summary diverged from summarizeStarterCapsule`,
        );
      }

      const seededSocks = plan.closet.filter((item) =>
        isSockGarmentType(item.garmentType),
      );
      sawSockGroups = sawSockGroups || seededSocks.length > 0;
      const sockPairs = summarizeSockPairs(seededSocks);
      // Independent oracle (#78 mold): the target pair sum read straight off
      // the seeded items, not via the production helper.
      const targetPairSum = seededSocks.reduce(
        (sum, item) => sum + (item.targetCount ?? 0),
        0,
      );
      if (plan.sockSummary.groupCount !== seededSocks.length) {
        violations.push(`${label}: sock groupCount diverged`);
      }
      if (plan.sockSummary.pairCount !== sockPairs.targetPairs) {
        violations.push(
          `${label}: sock pairCount diverged from summarizeSockPairs`,
        );
      }
      if (plan.sockSummary.pairCount !== targetPairSum) {
        violations.push(
          `${label}: sock pairCount diverged from the seeded target sum`,
        );
      }

      // Color-rank parity: the grid ordering oracle the read-only
      // WardrobeView consumes must equal the main app's direct computation.
      const expectedRanks = getCuratedColorRanks(
        settings.paletteId,
        settings.routine,
        settings.colorAppetite,
        tuningOf(settings),
        settings.track,
      );
      if (plan.colorRanks.size !== expectedRanks.size) {
        violations.push(`${label}: colorRanks size diverged`);
      } else {
        for (const [key, value] of expectedRanks) {
          if (plan.colorRanks.get(key) !== value) {
            violations.push(`${label}: colorRanks entry diverged for ${key}`);
          }
        }
      }
    }
    expect(violations, violations.join("\n")).toEqual([]);
    // Positive control: at least one grid capsule seeds sock groups, so the
    // sockSummary pins are not vacuous.
    expect(sawSockGroups).toBe(true);
  });
});

describe("buildClosetImpact", () => {
  it("counts a kept (colorEdited) off-palette piece only under preserved and never flags it (#112 seam)", () => {
    const settings = MID_COOL_MINIMAL_MENSWEAR;
    const closet = seededClosetFor(settings);
    const keptSource = closet.find(
      (item) => !isSockGarmentType(item.garmentType),
    );
    if (keptSource === undefined) {
      throw new Error("seeded closet contained no clothing item to keep");
    }
    const unkeptSource = closet.find(
      (item) =>
        !isSockGarmentType(item.garmentType) && item.id !== keptSource.id,
    );
    if (unkeptSource === undefined) {
      throw new Error("seeded closet contained no second clothing item");
    }

    const items = closet.map((item) => {
      if (item.id === keptSource.id) {
        return { ...item, ...KEPT_OFF_PALETTE, colorEdited: true };
      }
      if (item.id === unkeptSource.id) {
        return { ...item, ...UNKEPT_OFF_PALETTE };
      }
      return { ...item };
    });

    const impact = buildClosetImpact(settings, items);

    expect(impact.preserved.keptCount).toBe(1);
    expect(impact.preserved.ownedCount).toBe(0);
    expect(impact.preserved.upgradeCount).toBe(0);
    expect(
      impact.offPaletteItems.some((item) => item.id === keptSource.id),
    ).toBe(false);
    expect(
      impact.needRecolorPlan.some((change) => change.item.id === keptSource.id),
    ).toBe(false);
    expect(
      impact.seedDriftPlan.suggestions.some(
        (row) => row.item.id === keptSource.id,
      ),
    ).toBe(false);

    // Positive control: the unkept off-palette piece is still listed and
    // still a recolor target, so the exclusions are not vacuous.
    expect(
      impact.offPaletteItems.some((item) => item.id === unkeptSource.id),
    ).toBe(true);
    expect(
      impact.needRecolorPlan.some(
        (change) => change.item.id === unkeptSource.id,
      ),
    ).toBe(true);
  });

  it("never lists Owned or Upgrade pieces as recolor targets and counts preserved from the inputs", () => {
    const settings = MID_COOL_RICH_WOMENSWEAR;
    const closet = seededClosetFor(settings);
    const statuses: readonly ItemStatus[] = ["Need", "Owned", "Upgrade"];
    const items = closet.map((item, index) => {
      if (isSockGarmentType(item.garmentType)) {
        return { ...item };
      }
      const status = statuses[index % statuses.length] ?? "Need";
      return { ...item, ...KEPT_OFF_PALETTE, status };
    });

    const impact = buildClosetImpact(settings, items);
    const recolorTargetIds = new Set(
      impact.needRecolorPlan.map((change) => change.item.id),
    );
    const violations: string[] = [];
    for (const item of items) {
      if (
        (item.status === "Owned" || item.status === "Upgrade") &&
        recolorTargetIds.has(item.id)
      ) {
        violations.push(`${item.id}: ${item.status} piece is a recolor target`);
      }
    }
    expect(violations, violations.join("\n")).toEqual([]);
    expect(impact.needRecolorPlan.length).toBeGreaterThan(0);
    expect(impact.preserved.ownedCount).toBe(
      items.filter((item) => item.status === "Owned").length,
    );
    expect(impact.preserved.upgradeCount).toBe(
      items.filter((item) => item.status === "Upgrade").length,
    );
  });

  it("routineSyncPlan mirrors a direct planRoutineSync call with the same arguments", () => {
    const violations: string[] = [];
    let sawAdds = false;
    let sawRemoves = false;
    for (const settings of SETTINGS_GRID) {
      // Seed against the opposite routine so the sync diff runs both ways:
      // shrunk pools trim unbought Needs, grown pools mint adds.
      const items = buildMixedWardrobe(settings);

      const impact = buildClosetImpact(settings, items);
      const direct = planRoutineSync(
        items,
        settings.paletteId,
        settings.routine,
        settings.colorAppetite,
        tuningOf(settings),
        settings.track,
      );

      if (
        JSON.stringify(impact.routineSyncPlan.toAdd) !==
        JSON.stringify(direct.toAdd)
      ) {
        violations.push(`${settingsLabel(settings)}: toAdd diverged`);
      }
      if (
        JSON.stringify(impact.routineSyncPlan.toRemoveIds) !==
        JSON.stringify(direct.toRemoveIds)
      ) {
        violations.push(`${settingsLabel(settings)}: toRemoveIds diverged`);
      }
      sawAdds = sawAdds || direct.toAdd.length > 0;
      sawRemoves = sawRemoves || direct.toRemoveIds.length > 0;
    }
    expect(violations, violations.join("\n")).toEqual([]);
    // Positive control: the grid exercises both directions of the diff.
    expect(sawAdds).toBe(true);
    expect(sawRemoves).toBe(true);
  });
});

describe("purity and determinism", () => {
  it("never mutates inputs and returns byte-identical output on repeated calls", () => {
    const settings = LIGHT_WARM_RICH_MENSWEAR;
    const items = buildMixedWardrobe(settings);

    const itemsSnapshot = structuredClone(items);
    const settingsSnapshot = structuredClone(settings);

    const firstCapsule = buildCapsulePreview(settings);
    const firstImpact = buildClosetImpact(settings, items);
    const secondCapsule = buildCapsulePreview(settings);
    const secondImpact = buildClosetImpact(settings, items);

    expect(items).toEqual(itemsSnapshot);
    expect(settings).toEqual(settingsSnapshot);
    expect(JSON.stringify(secondCapsule)).toBe(JSON.stringify(firstCapsule));
    expect(JSON.stringify(secondImpact)).toBe(JSON.stringify(firstImpact));
  });
});
