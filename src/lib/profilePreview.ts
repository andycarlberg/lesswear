import {
  findOffPaletteItems,
  type NeedRecolorChange,
  planNeedRecolor,
} from "@/lib/paletteCohesion";
import { planSeedDrift, type SeedDriftPlan } from "@/lib/seedDrift";
import {
  buildSeededCloset,
  isSockGarmentType,
  planRoutineSync,
  type RoutineSyncPlan,
  resolvePalette,
  type StarterCapsuleSummary,
  summarizeSockPairs,
  summarizeStarterCapsule,
} from "@/lib/seeding";
import {
  type CuratedColorRanks,
  getCuratedColorRanks,
} from "@/lib/wardrobeOrder";
import type {
  ColorAppetite,
  ColorPalette,
  PaletteHarmony,
  PaletteId,
  PaletteMoodTuning,
  PaletteVibrancy,
  StarterRoutine,
  WardrobeItem,
  WardrobeTrack,
} from "@/types/wardrobe";

/**
 * Issue #220: normalized inputs for the ephemeral Profile preview. Every field
 * is concrete — callers resolve their own defaults before constructing, so
 * this seam never re-derives fallbacks and the preview always previews the
 * exact argument bundle the commit path would use.
 */
export interface PreviewSettings {
  readonly paletteId: PaletteId;
  readonly colorAppetite: ColorAppetite;
  readonly vibrancy: PaletteVibrancy;
  readonly harmony: PaletteHarmony;
  readonly track: WardrobeTrack;
  readonly routine: StarterRoutine;
}

/**
 * Issue #220: what a fresh seed would produce under the preview settings —
 * computed on demand, never persisted. See
 * [ADR 0009](../../docs/decisions/0009-ephemeral-profile-preview.md).
 */
export interface CapsulePreviewPlan {
  readonly palette: ColorPalette;
  readonly closet: readonly WardrobeItem[];
  /**
   * Curated per-type color ranks for the preview's generation context, so the
   * read-only grid sorts exactly like the main wardrobe (App computes the
   * same ranks for the saved state).
   */
  readonly colorRanks: CuratedColorRanks;
  /** Clothing piece counts; sock pairs never inflate piece totals (#109). */
  readonly summary: StarterCapsuleSummary;
  readonly sockSummary: {
    readonly pairCount: number;
    readonly groupCount: number;
  };
}

/**
 * Issue #220: what switching to the preview settings would do to the CURRENT
 * closet, expressed through the same plans the explicit Profile actions run.
 * `preserved` tallies the INPUT items (status `Owned` / status `Upgrade` /
 * `colorEdited === true`); kept pieces are excluded from the color-review
 * lists (off-palette, Need recolor, drift — the #112 exclusions live in the
 * planners themselves) but are NOT protected from `routineSyncPlan`, which
 * may still trim a seeded `Need` item regardless of `colorEdited` (e.g. a
 * climate change retiring its slot). This seam counts the plans; it never
 * re-filters them.
 */
export interface ClosetImpactPlan {
  readonly palette: ColorPalette;
  readonly offPaletteItems: readonly WardrobeItem[];
  readonly needRecolorPlan: readonly NeedRecolorChange[];
  readonly seedDriftPlan: SeedDriftPlan;
  readonly routineSyncPlan: RoutineSyncPlan;
  readonly preserved: {
    readonly ownedCount: number;
    readonly upgradeCount: number;
    readonly keptCount: number;
  };
}

function tuningOf(settings: PreviewSettings): PaletteMoodTuning {
  return { vibrancy: settings.vibrancy, harmony: settings.harmony };
}

/**
 * Issue #220: the ephemeral capsule preview — exactly what a commit would
 * seed. Parity is deliberately with `buildSeededCloset`, not raw
 * `buildStarterCapsule`: the wardrobeReducer `SEED_CAPSULE` case seeds via
 * `buildSeededCloset`, whose appended sock groups must appear in the preview
 * the user is about to accept. Pure and deterministic.
 */
export function buildCapsulePreview(
  settings: PreviewSettings,
): CapsulePreviewPlan {
  const tuning = tuningOf(settings);
  const palette = resolvePalette(
    settings.paletteId,
    settings.colorAppetite,
    tuning,
    settings.track,
  );
  const closet = buildSeededCloset(
    settings.paletteId,
    settings.routine,
    settings.colorAppetite,
    tuning,
    settings.track,
  );
  const seededSocks = closet.filter((item) =>
    isSockGarmentType(item.garmentType),
  );
  const sockPairs = summarizeSockPairs(seededSocks);
  return {
    palette,
    closet,
    colorRanks: getCuratedColorRanks(
      settings.paletteId,
      settings.routine,
      settings.colorAppetite,
      tuning,
      settings.track,
    ),
    summary: summarizeStarterCapsule(settings.routine, settings.track),
    sockSummary: {
      // Freshly minted groups own zero pairs, so the preview pair count is
      // the seeded target budget (issue #109).
      pairCount: sockPairs.targetPairs,
      groupCount: sockPairs.groupCount,
    },
  };
}

function countPreserved(
  items: readonly WardrobeItem[],
): ClosetImpactPlan["preserved"] {
  let ownedCount = 0;
  let upgradeCount = 0;
  let keptCount = 0;
  for (const item of items) {
    if (item.status === "Owned") {
      ownedCount += 1;
    } else if (item.status === "Upgrade") {
      upgradeCount += 1;
    }
    // Kept is independent of status: an Owned piece can also carry a user
    // Keep (issue #112), and both tallies reflect it.
    if (item.colorEdited === true) {
      keptCount += 1;
    }
  }
  return { ownedCount, upgradeCount, keptCount };
}

/**
 * Issue #220: the ephemeral closet-impact preview — the off-palette list, the
 * Need-only recolor plan, the seed-drift plan, and the routine-sync plan for
 * the preview settings, computed from the current items without touching
 * them. Item-level remediation stays behind the explicit Profile actions and
 * their acknowledgment gates; this plan only describes what they would do.
 * Pure and deterministic: inputs are never mutated.
 */
export function buildClosetImpact(
  settings: PreviewSettings,
  items: readonly WardrobeItem[],
): ClosetImpactPlan {
  const tuning = tuningOf(settings);
  // One resolution shared by the plan's palette field and both cohesion
  // planners; the drift and sync planners re-resolve from paletteId by their
  // own signatures, deterministically.
  const palette = resolvePalette(
    settings.paletteId,
    settings.colorAppetite,
    tuning,
    settings.track,
  );
  const needRecolorPlan = planNeedRecolor(items, palette, {
    colorAppetite: settings.colorAppetite,
    tuning,
    wardrobeTrack: settings.track,
  });
  return {
    palette,
    offPaletteItems: findOffPaletteItems(items, palette, settings.track),
    needRecolorPlan,
    seedDriftPlan: planSeedDrift({
      items,
      paletteId: settings.paletteId,
      routine: settings.routine,
      colorAppetite: settings.colorAppetite,
      tuning,
      track: settings.track,
    }),
    routineSyncPlan: planRoutineSync(
      items,
      settings.paletteId,
      settings.routine,
      settings.colorAppetite,
      tuning,
      settings.track,
    ),
    preserved: countPreserved(items),
  };
}
