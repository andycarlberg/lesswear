import { ELIGIBLE_FINISHES_BY_GARMENT_TYPE } from "@/data/garmentMaterials";
import { DEFAULT_COLOR_APPETITE } from "@/data/palettes";
import { DEFAULT_STARTER_ROUTINE } from "@/data/routineOptions";
import {
  GENDER_NEUTRAL_TEMPLATES,
  MENSWEAR_TEMPLATES,
  STARTER_TEMPLATES_BY_TRACK,
  type StarterTemplate,
  WOMENSWEAR_TEMPLATES,
} from "@/data/starterCapsule";
import {
  type Climate,
  type ColorAppetite,
  type ColorPalette,
  type ColorSwatch,
  DEFAULT_WARDROBE_TRACK,
  GARMENT_CATEGORIES,
  GARMENT_CATEGORY_BY_TYPE,
  GARMENT_LABEL_BY_TYPE,
  GARMENT_TYPES,
  type GarmentType,
  type PaletteId,
  type PaletteMoodTuning,
  type Season,
  type SockGarmentType,
  type StarterRoutine,
  WARDROBE_TRACKS,
  type WardrobeItem,
  type WardrobeTrack,
} from "@/types/wardrobe";
import { allocateUniqueId } from "./idAllocation";
import { resolvePalette } from "./palettes";
import { computeStarterCounts } from "./pipeline";
import {
  computeScheduleDemand,
  type FunctionalPoolId,
  type GarmentPool,
} from "./scheduleSizing";
import { getSwatchFinishAffinities } from "./shoppability";
import {
  getActiveCoachPools,
  getGarmentPoolId,
  selectCoachSilhouettes,
} from "./silhouetteCoaching";
import {
  isSockGarmentType,
  mintSockItem,
  type PlannedSockGroup,
  planSockGroups,
  sockSeasonFor,
} from "./sockItems";
import {
  allocateWardrobeColors,
  type CoachSlotRequest,
  getCoachGarmentRotation,
  planCoachNeedColors,
} from "./styleCoach";

/** Returns starter garment templates for the selected wardrobe track. */
export function getStarterTemplates(
  track: WardrobeTrack = DEFAULT_WARDROBE_TRACK,
): readonly StarterTemplate[] {
  return STARTER_TEMPLATES_BY_TRACK[track];
}

/**
 * Finds the starter template for a garment type, preferring the active track
 * and falling back across remaining tracks so all garment types resolve.
 */
export function getStarterTemplateForGarment(
  garmentType: GarmentType,
  track: WardrobeTrack = DEFAULT_WARDROBE_TRACK,
): StarterTemplate | undefined {
  const primaryMatch = getStarterTemplates(track).find(
    (template) => template.garmentType === garmentType,
  );
  if (primaryMatch !== undefined) {
    return primaryMatch;
  }

  for (const fallbackTrack of WARDROBE_TRACKS) {
    if (fallbackTrack === track) {
      continue;
    }
    const fallbackMatch = getStarterTemplates(fallbackTrack).find(
      (template) => template.garmentType === garmentType,
    );
    if (fallbackMatch !== undefined) {
      return fallbackMatch;
    }
  }

  return undefined;
}

/**
 * Returns the ordered candidate swatches for a garment type, respecting
 * shoppability-first style-coach rotation and vivid statement limits.
 */
export function getGarmentColorRotation(params: {
  garmentType: GarmentType;
  activePalette: ColorPalette;
  existingItems?: readonly WardrobeItem[] | undefined;
  wardrobeTrack?: WardrobeTrack | undefined;
  colorAppetite?: ColorAppetite | undefined;
  paletteMood?: PaletteMoodTuning | undefined;
}): readonly ColorSwatch[] {
  return getCoachGarmentRotation(params);
}

export { allocateUniqueId } from "./idAllocation";

/**
 * Issue #66: resolve the seeded note from the (garmentType, material/finish)
 * pair. The chosen color's affinity list is iterated dominant-finish-first
 * and the FIRST entry that also appears in the garment type's eligible finishes
 * wins (load-bearing direction: Soft White Sneakers keep the white
 * court-leather copy while Light Gray Sneakers resolve suede); the template
 * note stays the fallback for smooth-leather ordinals and non-footwear.
 */
function resolveTemplateNotes(
  template: StarterTemplate,
  colorName: string,
): string {
  const eligibleFinishes =
    ELIGIBLE_FINISHES_BY_GARMENT_TYPE[template.garmentType];
  if (template.notesByFinish === undefined || eligibleFinishes === undefined) {
    return template.notes;
  }
  const dominantFinish = getSwatchFinishAffinities(colorName).find((finish) =>
    eligibleFinishes.has(finish),
  );
  if (dominantFinish === undefined) {
    return template.notes;
  }
  return template.notesByFinish[dominantFinish] ?? template.notes;
}

/**
 * Issue #66: re-resolves generated notes when a color recommendation (seed
 * drift or off-palette recoloring) changes an item's color. Returns the new
 * notes only when the stored notes are still a template-generated note for
 * the garment type — user-authored notes are always preserved — and only
 * when the resolved note actually differs, so reducers rewrite on real
 * drift. Undefined means "leave the notes untouched".
 */
export function resolveGeneratedNotes(
  garmentType: GarmentType,
  track: WardrobeTrack,
  colorName: string,
  currentNotes: string,
): string | undefined {
  const template = getStarterTemplateForGarment(garmentType, track);
  if (template === undefined) {
    return undefined;
  }
  const generatedNotes = new Set<string>([
    template.notes,
    ...Object.values(template.notesByFinish ?? {}),
  ]);
  if (!generatedNotes.has(currentNotes)) {
    return undefined;
  }
  const nextNotes = resolveTemplateNotes(template, colorName);
  return nextNotes === currentNotes ? undefined : nextNotes;
}

function buildTemplateItem(
  template: StarterTemplate,
  paletteId: PaletteId,
  swatch: ColorSwatch,
  usedIds: Set<string>,
): WardrobeItem {
  return {
    id: allocateUniqueId(paletteId, template.slotKey, usedIds),
    title: `${swatch.name} ${template.titleSuffix}`,
    category: GARMENT_CATEGORY_BY_TYPE[template.garmentType],
    garmentType: template.garmentType,
    colorName: swatch.name,
    colorHex: swatch.hex,
    season: template.season,
    status: "Need",
    notes: resolveTemplateNotes(template, swatch.name),
  };
}

/**
 * Generates a schedule- and climate-tailored starter capsule where every item
 * starts at `Need`.
 */
export function buildStarterCapsule(
  paletteId: PaletteId,
  routine: StarterRoutine = DEFAULT_STARTER_ROUTINE,
  colorAppetite: ColorAppetite = DEFAULT_COLOR_APPETITE,
  tuning?: PaletteMoodTuning,
  track: WardrobeTrack = DEFAULT_WARDROBE_TRACK,
): WardrobeItem[] {
  const palette = resolvePalette(paletteId, colorAppetite, tuning);
  const counts = computeStarterCounts(routine, track);
  const templates = getStarterTemplates(track);
  const usedIds = new Set<string>();

  const pendingSlots: {
    readonly slot: CoachSlotRequest;
    readonly template: StarterTemplate;
  }[] = [];

  for (const template of templates) {
    const count = counts[template.garmentType];
    for (let ordinal = 0; ordinal < count; ordinal += 1) {
      pendingSlots.push({
        slot: {
          garmentType: template.garmentType,
          season: template.season,
          ordinal,
          poolId: getGarmentPoolId(template.garmentType, track),
        },
        template,
      });
    }
  }

  const allocatedSwatches = allocateWardrobeColors({
    palette,
    routine,
    colorAppetite,
    track,
    slotsToFill: pendingSlots.map((entry) => entry.slot),
  });

  const items: WardrobeItem[] = [];
  for (let index = 0; index < pendingSlots.length; index += 1) {
    const pending = pendingSlots[index];
    const swatch = allocatedSwatches[index];
    if (pending === undefined || swatch === undefined) {
      continue;
    }
    items.push(
      buildTemplateItem(pending.template, palette.id, swatch, usedIds),
    );
  }

  return items;
}

/**
 * Issue #109: the full seeded closet — the clothing capsule plus the
 * routine-driven sock groups. Sock groups append outside the allocation
 * ledger (colors resolve directly from the palette's sock preferences, one
 * homogeneous WardrobeItem per sock type) so seeded slot colors never
 * drift. Kept out of buildStarterCapsule so clothing-only consumers (whole-
 * closet canary snapshots, seed-drift targets, curated color ranks) see the
 * exact pre-#109 clothing capsule.
 */
export function buildSeededCloset(
  paletteId: PaletteId,
  routine: StarterRoutine = DEFAULT_STARTER_ROUTINE,
  colorAppetite: ColorAppetite = DEFAULT_COLOR_APPETITE,
  tuning?: PaletteMoodTuning,
  track: WardrobeTrack = DEFAULT_WARDROBE_TRACK,
): WardrobeItem[] {
  const items = buildStarterCapsule(
    paletteId,
    routine,
    colorAppetite,
    tuning,
    track,
  );
  const palette = resolvePalette(paletteId, colorAppetite, tuning);
  const usedIds = new Set(items.map((item) => item.id));
  // Issue #109 follow-up: sock groups are planned per COLOR GROUP from the
  // built capsule's own bottoms (trousers/chinos/jeans) — dress socks mirror
  // the trouser neutrals, crew socks mirror the casual neutrals — so the
  // appended groups stay outside the allocation ledger (zero drift).
  const plannedSockGroups = planSockGroups({ routine, items, palette });
  for (const group of plannedSockGroups) {
    items.push(
      mintSockItem({
        garmentType: group.garmentType,
        targetCount: group.targetCount,
        colorName: group.colorName,
        colorHex: group.colorHex,
        paletteId: palette.id,
        routine,
        usedIds,
      }),
    );
  }
  return items;
}

export interface RoutineSyncPlan {
  readonly toAdd: readonly WardrobeItem[];
  readonly toRemoveIds: readonly string[];
  readonly protectedSurplusCount: number;
  readonly nextItems: WardrobeItem[];
  /**
   * Issue #109: in-place pair-target corrections for untouched zero-owned
   * sock groups. Surfaced so a target-only plan can still be applied (the
   * sync action must be enabled when nothing but targets change) and so the
   * sync summary can acknowledge the adjustment.
   */
  readonly sockTargetUpdates: readonly {
    readonly id: string;
    readonly targetCount: number;
    /** Routine-derived season reconciled alongside the pair target. */
    readonly season: WardrobeItem["season"];
  }[];
  /** Per-silhouette delta ledger for the pending sync (issue #21). */
  readonly silhouetteBreakdown: readonly RoutineSyncSilhouetteBreakdown[];
  /** Per-pool delta ledger over each active pool's eligible members. */
  readonly poolBreakdown: readonly RoutineSyncPoolBreakdown[];
}

/** Issue #21: per-silhouette view of the pending routine-sync diff. */
export interface RoutineSyncSilhouetteBreakdown {
  readonly garmentType: GarmentType;
  readonly label: string;
  readonly poolId: FunctionalPoolId | null;
  readonly targetCount: number;
  readonly existingCount: number;
  readonly toAddCount: number;
  readonly toRemoveCount: number;
  readonly protectedSurplusCount: number;
}

/** Issue #21: per-pool view of the pending routine-sync diff. */
export interface RoutineSyncPoolBreakdown {
  readonly poolId: FunctionalPoolId;
  readonly memberLabels: readonly string[];
  readonly targetCount: number;
  readonly existingCount: number;
  readonly toAddCount: number;
  readonly toRemoveCount: number;
  readonly protectedSurplusCount: number;
}

function isSeasonCompatibleWithClimate(
  season: Season,
  climate: Climate,
): boolean {
  if (climate === "mostly-warm") return season !== "Cold";
  if (climate === "mostly-cold") return season !== "Warm";
  return true;
}

interface PoolPartition {
  readonly eligibleTypes: readonly GarmentType[];
  readonly ineligibleTypes: readonly GarmentType[];
  readonly poolTarget: number;
}

function partitionPoolByClimate(
  pool: GarmentPool,
  climate: Climate,
  poolTarget: number,
  targetCounts: Readonly<Record<GarmentType, number>>,
  templateByType: ReadonlyMap<GarmentType, StarterTemplate>,
): PoolPartition {
  let poolHasClimateCompatibleType = false;
  for (const type of pool.types) {
    const template = templateByType.get(type);
    if (template && isSeasonCompatibleWithClimate(template.season, climate)) {
      poolHasClimateCompatibleType = true;
    }
  }

  if (poolTarget === 0) {
    return {
      eligibleTypes: [],
      ineligibleTypes: pool.types,
      poolTarget: 0,
    };
  }

  const eligibleTypes: GarmentType[] = [];
  const ineligibleTypes: GarmentType[] = [];
  for (const type of pool.types) {
    const template = templateByType.get(type);
    const isIneligible =
      targetCounts[type] === 0 &&
      poolHasClimateCompatibleType &&
      (!template || !isSeasonCompatibleWithClimate(template.season, climate));
    if (isIneligible) {
      ineligibleTypes.push(type);
    } else {
      eligibleTypes.push(type);
    }
  }

  return { eligibleTypes, ineligibleTypes, poolTarget };
}

/** Shared hex normalization for color comparisons (see paletteCohesion). */
function normalizeHexToken(hex: string): string {
  return hex.trim().toUpperCase();
}

/** Untouched = a zero-owned Need group the user never edited in any way. */
function isUntouchedSockGroup(item: WardrobeItem): boolean {
  return (
    item.status === "Need" &&
    (item.ownedCount ?? 0) === 0 &&
    !item.targetEdited &&
    !item.colorEdited &&
    // Notes-edit provenance (issue #109 review): user-authored notes are
    // user content — a notes-edited zero-owned group never trims, exactly
    // like a target- or color-edited one.
    !item.notesEdited
  );
}

/**
 * Computes a non-destructive diff to align an existing wardrobe to a target
 * routine: adds missing `Need` items and trims surplus unbought `Need` items,
 * never altering or removing `Owned` or `Upgrade` pieces.
 */
export function planRoutineSync(
  currentItems: readonly WardrobeItem[],
  paletteId: PaletteId,
  routine: StarterRoutine,
  colorAppetite: ColorAppetite = DEFAULT_COLOR_APPETITE,
  tuning?: PaletteMoodTuning,
  track: WardrobeTrack = DEFAULT_WARDROBE_TRACK,
): RoutineSyncPlan {
  const palette = resolvePalette(paletteId, colorAppetite, tuning);
  const demand = computeScheduleDemand(routine, track);
  const targetCounts = selectCoachSilhouettes(demand, routine, track);
  const templates = getStarterTemplates(track);
  const garmentPools = getActiveCoachPools(demand, routine, track);
  const usedIds = new Set(currentItems.map((item) => item.id));
  const templateByType = new Map(
    templates.map((template) => [template.garmentType, template]),
  );
  const pooledTypes = new Set<GarmentType>(
    garmentPools.flatMap((pool) => pool.types),
  );
  const poolPartitions = garmentPools.map((pool) => ({
    pool,
    partition: partitionPoolByClimate(
      pool,
      routine.climate,
      demand.poolTotals[pool.id],
      targetCounts,
      templateByType,
    ),
  }));
  const toRemoveIds: string[] = [];
  let protectedSurplusCount = 0;
  const protectedSurplusByType = new Map<GarmentType, number>();
  const protectedSurplusByPool = new Map<FunctionalPoolId, number>();

  for (const garmentType of GARMENT_TYPES) {
    if (pooledTypes.has(garmentType)) {
      continue;
    }
    // Issue #109: sock fixedCounts are pinned to 0 in scheduleSizing (pair
    // counts never skew piece totals), so the generic trim here would strip
    // every sock Need item — stale sock handling is the dedicated pass below.
    if (isSockGarmentType(garmentType)) {
      continue;
    }

    const target = demand.fixedCounts[garmentType];
    const existing = currentItems.filter(
      (item) => item.garmentType === garmentType,
    );

    if (existing.length > target) {
      let remainingToRemove = existing.length - target;
      for (
        let index = existing.length - 1;
        index >= 0 && remainingToRemove > 0;
        index -= 1
      ) {
        const candidate = existing[index];
        if (candidate && candidate.status === "Need") {
          toRemoveIds.push(candidate.id);
          remainingToRemove -= 1;
        }
      }
      protectedSurplusCount += remainingToRemove;
      if (remainingToRemove > 0) {
        protectedSurplusByType.set(
          garmentType,
          (protectedSurplusByType.get(garmentType) ?? 0) + remainingToRemove,
        );
      }
    }
  }

  for (const { pool, partition } of poolPartitions) {
    // Trim climate-ineligible items outside the interchangeable pool so they cannot mask eligible deficits.
    for (const ineligibleType of partition.ineligibleTypes) {
      const existingIneligible = currentItems.filter(
        (item) => item.garmentType === ineligibleType,
      );
      for (let index = existingIneligible.length - 1; index >= 0; index -= 1) {
        const candidate = existingIneligible[index];
        if (!candidate) continue;
        if (candidate.status === "Need") {
          toRemoveIds.push(candidate.id);
        } else {
          protectedSurplusCount += 1;
          protectedSurplusByType.set(
            candidate.garmentType,
            (protectedSurplusByType.get(candidate.garmentType) ?? 0) + 1,
          );
        }
      }
    }

    if (partition.eligibleTypes.length === 0) {
      continue;
    }

    const eligibleTypeSet = new Set<GarmentType>(partition.eligibleTypes);
    const poolExisting = currentItems.filter((item) =>
      eligibleTypeSet.has(item.garmentType),
    );

    if (poolExisting.length > partition.poolTarget) {
      let remainingToRemove = poolExisting.length - partition.poolTarget;
      for (
        let typeIdx = partition.eligibleTypes.length - 1;
        typeIdx >= 0 && remainingToRemove > 0;
        typeIdx -= 1
      ) {
        const type = partition.eligibleTypes[typeIdx];
        if (!type) continue;
        const itemsOfType = poolExisting.filter(
          (item) => item.garmentType === type,
        );
        for (
          let index = itemsOfType.length - 1;
          index >= 0 && remainingToRemove > 0;
          index -= 1
        ) {
          const candidate = itemsOfType[index];
          if (candidate && candidate.status === "Need") {
            toRemoveIds.push(candidate.id);
            remainingToRemove -= 1;
          }
        }
      }
      // The eligible-pool remainder is pool-level, never attributed to member silhouettes.
      protectedSurplusCount += remainingToRemove;
      if (remainingToRemove > 0) {
        protectedSurplusByPool.set(
          pool.id,
          (protectedSurplusByPool.get(pool.id) ?? 0) + remainingToRemove,
        );
      }
    }
  }

  const removeSet = new Set(toRemoveIds);
  const survivingItems = currentItems.filter((item) => !removeSet.has(item.id));
  const coachCounts = selectCoachSilhouettes(
    demand,
    routine,
    track,
    survivingItems,
  );
  const survivingCountByType = new Map<GarmentType, number>();
  for (const item of survivingItems) {
    survivingCountByType.set(
      item.garmentType,
      (survivingCountByType.get(item.garmentType) ?? 0) + 1,
    );
  }

  const pendingSlots: {
    readonly slot: CoachSlotRequest;
    readonly template: StarterTemplate;
  }[] = [];

  for (const template of templates) {
    const target = pooledTypes.has(template.garmentType)
      ? coachCounts[template.garmentType]
      : demand.fixedCounts[template.garmentType];
    const existingCount = survivingCountByType.get(template.garmentType) ?? 0;
    const deficit = Math.max(0, target - existingCount);

    for (let step = 0; step < deficit; step += 1) {
      pendingSlots.push({
        slot: {
          garmentType: template.garmentType,
          season: template.season,
          ordinal: existingCount + step,
          poolId: getGarmentPoolId(template.garmentType, track),
        },
        template,
      });
    }
  }

  const allocatedSwatches = allocateWardrobeColors({
    palette,
    routine,
    colorAppetite,
    track,
    slotsToFill: pendingSlots.map((entry) => entry.slot),
    // Sock groups ride outside the allocation ledger (issue #109): a
    // surviving custom sock group must never shift a clothing slot's color
    // through the ledger's vivid capacity, co-wear tiers, or per-type color
    // counts. Socks have no pending slots, so excluding them from the ledger
    // input loses nothing — their wardrobe retention is governed by the
    // dedicated sock pass below.
    lockedItems: survivingItems.filter(
      (item) => !isSockGarmentType(item.garmentType),
    ),
  });

  const toAdd: WardrobeItem[] = [];
  for (let index = 0; index < pendingSlots.length; index += 1) {
    const pending = pendingSlots[index];
    const swatch = allocatedSwatches[index];
    if (pending === undefined || swatch === undefined) {
      continue;
    }
    toAdd.push(
      buildTemplateItem(pending.template, palette.id, swatch, usedIds),
    );
  }

  // Issue #109 follow-up: sock sync runs outside the fixed-count/pool engine
  // — pair totals come from computeSockDemand alone, split into per-color
  // groups planned from the bottoms that will exist AFTER this sync
  // (surviving items plus this sync's clothing additions — a sync that adds
  // jeans reconciles the sock groups in the same pass, so one sync lands
  // the wardrobe the routine implies). Existing groups match planned groups
  // by (garmentType, colorName, normalized colorHex) with protected
  // (purchased/edited) groups preferred over untouched duplicates:
  // unmatched planned groups mint; untouched zero-owned matches retarget;
  // unmatched existing groups trim only when fully untouched
  // (colorEdited = user picked the color: never auto-trim).
  // Owned or targetEdited groups are never mutated or removed (the
  // corrections surface via plan.sockTargetUpdates).
  const plannedSockGroups = planSockGroups({
    routine,
    items: [...survivingItems, ...toAdd],
    palette,
  });
  const sockTargetUpdates: {
    readonly id: string;
    readonly targetCount: number;
    readonly season: WardrobeItem["season"];
  }[] = [];
  const plannedTargetByType = new Map<SockGarmentType, number>();
  for (const group of plannedSockGroups) {
    plannedTargetByType.set(
      group.garmentType,
      (plannedTargetByType.get(group.garmentType) ?? 0) + group.targetCount,
    );
  }
  const matchedSockIds = new Set<string>();
  /**
   * Matching per sock family: no-show/boot/crew colors are flexible
   * placeholders (the swatch exists for rendering), so they match by TYPE
   * alone — an Owned no-show group re-attaches even when the palette's
   * liner shade changed. Trouser-driven groups match on the actual SHADE
   * (normalized hex): a renamed group re-attaches through its color, while
   * a different-shade bottom correctly mints its own group instead of
   * silently keeping the old shade.
   */
  const matchesPlannedGroup = (item: WardrobeItem, group: PlannedSockGroup) => {
    if (item.garmentType !== group.garmentType) {
      return false;
    }
    if (
      item.garmentType === "no-show-socks" ||
      item.garmentType === "boot-socks" ||
      item.garmentType === "crew-socks"
    ) {
      return !matchedSockIds.has(item.id);
    }
    return (
      normalizeHexToken(item.colorHex) === normalizeHexToken(group.colorHex) &&
      !matchedSockIds.has(item.id)
    );
  };
  for (const group of plannedSockGroups) {
    // A protected (purchased or user-edited) group wins the match over an
    // untouched duplicate of the same color: matching the untouched one
    // first would retarget it and strand the protected group as surplus,
    // doubling the shopping recommendation for the same planned pairs.
    const match =
      currentItems.find(
        (item) =>
          matchesPlannedGroup(item, group) && !isUntouchedSockGroup(item),
      ) ?? currentItems.find((item) => matchesPlannedGroup(item, group));
    if (match === undefined) {
      toAdd.push(
        mintSockItem({
          garmentType: group.garmentType,
          targetCount: group.targetCount,
          colorName: group.colorName,
          colorHex: group.colorHex,
          paletteId: palette.id,
          routine,
          usedIds,
        }),
      );
      continue;
    }
    matchedSockIds.add(match.id);
    const plannedSeason = sockSeasonFor(group.garmentType, routine);
    if (
      // The retarget guard must match the trim guard exactly: a colorEdited
      // zero-owned group is user-controlled (never trimmed) and must also
      // never be retargeted or re-seasoned behind the user's back.
      isUntouchedSockGroup(match) &&
      (match.targetCount !== group.targetCount ||
        match.season !== plannedSeason)
    ) {
      // Untouched zero-owned groups reconcile to the plan's pair target AND
      // its routine-derived season (a climate change re-weights crew seasons
      // without changing demand), keeping user-controlled or purchased
      // groups untouched.
      sockTargetUpdates.push({
        id: match.id,
        targetCount: group.targetCount,
        season: plannedSeason,
      });
    }
  }
  for (const candidate of currentItems) {
    if (!isSockGarmentType(candidate.garmentType)) {
      continue;
    }
    if (matchedSockIds.has(candidate.id)) {
      continue;
    }
    if (isUntouchedSockGroup(candidate)) {
      toRemoveIds.push(candidate.id);
    } else {
      protectedSurplusCount += 1;
      protectedSurplusByType.set(
        candidate.garmentType,
        (protectedSurplusByType.get(candidate.garmentType) ?? 0) + 1,
      );
    }
  }
  // Surface minted adds in canonical wardrobe order — category
  // (GARMENT_CATEGORIES), then silhouette (GARMENT_TYPES) — instead of
  // starter-template file order, which interleaves categories and differs
  // across tracks. Stable per-type ordering keeps minted id ordinals intact.
  const categoryRankByType = new Map<GarmentType, number>();
  for (const garmentType of GARMENT_TYPES) {
    categoryRankByType.set(
      garmentType,
      GARMENT_CATEGORIES.indexOf(GARMENT_CATEGORY_BY_TYPE[garmentType]),
    );
  }
  toAdd.sort((first, second) => {
    const categoryRank =
      (categoryRankByType.get(first.garmentType) ?? 0) -
      (categoryRankByType.get(second.garmentType) ?? 0);
    if (categoryRank !== 0) {
      return categoryRank;
    }
    return (
      GARMENT_TYPES.indexOf(first.garmentType) -
      GARMENT_TYPES.indexOf(second.garmentType)
    );
  });

  // Sock pair-target and season corrections ride inside nextItems (issue
  // #109): untouched zero-owned groups reconcile in place, leaving ids and
  // ordinals intact. survivingItems upstream predates the sock pass (sock
  // removals never affect template slot math), so filter against the FINAL
  // remove set here.
  const sockUpdateById = new Map(
    sockTargetUpdates.map((update) => [update.id, update]),
  );
  const finalRemoveSet = new Set(toRemoveIds);
  const nextItems: WardrobeItem[] = [
    ...currentItems
      .filter((item) => !finalRemoveSet.has(item.id))
      .map((item) => {
        const sockUpdate = sockUpdateById.get(item.id);
        return sockUpdate === undefined
          ? item
          : {
              ...item,
              targetCount: sockUpdate.targetCount,
              season: sockUpdate.season,
            };
      }),
    ...toAdd,
  ];

  // Issue #21 breakdown: instrument the plan's own data, never recompute it.
  const itemById = new Map(currentItems.map((item) => [item.id, item]));
  const existingCountByType = new Map<GarmentType, number>();
  for (const item of currentItems) {
    existingCountByType.set(
      item.garmentType,
      (existingCountByType.get(item.garmentType) ?? 0) + 1,
    );
  }
  const addCountByType = new Map<GarmentType, number>();
  for (const item of toAdd) {
    addCountByType.set(
      item.garmentType,
      (addCountByType.get(item.garmentType) ?? 0) + 1,
    );
  }
  const removeCountByType = new Map<GarmentType, number>();
  for (const id of toRemoveIds) {
    const removed = itemById.get(id);
    if (removed) {
      removeCountByType.set(
        removed.garmentType,
        (removeCountByType.get(removed.garmentType) ?? 0) + 1,
      );
    }
  }
  const activePoolIdByType = new Map<GarmentType, FunctionalPoolId>();
  for (const pool of garmentPools) {
    for (const poolType of pool.types) {
      if (!activePoolIdByType.has(poolType)) {
        activePoolIdByType.set(poolType, pool.id);
      }
    }
  }

  const silhouetteBreakdown: RoutineSyncSilhouetteBreakdown[] = [];
  for (const garmentType of GARMENT_TYPES) {
    const toAddCount = addCountByType.get(garmentType) ?? 0;
    const toRemoveCount = removeCountByType.get(garmentType) ?? 0;
    const typeProtectedSurplus = protectedSurplusByType.get(garmentType) ?? 0;
    if (toAddCount + toRemoveCount + typeProtectedSurplus <= 0) {
      continue;
    }
    silhouetteBreakdown.push({
      garmentType,
      label: GARMENT_LABEL_BY_TYPE[garmentType],
      poolId: activePoolIdByType.get(garmentType) ?? null,
      targetCount: isSockGarmentType(garmentType)
        ? (plannedTargetByType.get(garmentType) ?? 0)
        : pooledTypes.has(garmentType)
          ? coachCounts[garmentType]
          : demand.fixedCounts[garmentType],
      existingCount: existingCountByType.get(garmentType) ?? 0,
      toAddCount,
      toRemoveCount,
      protectedSurplusCount: typeProtectedSurplus,
    });
  }

  const poolBreakdown: RoutineSyncPoolBreakdown[] = [];
  for (const { pool, partition } of poolPartitions) {
    if (partition.eligibleTypes.length === 0) {
      // Zero-demand pool (partitioned fully ineligible): surface an entry only
      // when the pool trims to empty. Any surviving Owned or Upgrade member
      // keeps its delta at the silhouette level instead (issue #21 scenario E).
      let memberProtectedSurplus = 0;
      let poolToAddCount = 0;
      let poolToRemoveCount = 0;
      let poolExistingCount = 0;
      for (const poolType of pool.types) {
        memberProtectedSurplus += protectedSurplusByType.get(poolType) ?? 0;
        poolToAddCount += addCountByType.get(poolType) ?? 0;
        poolToRemoveCount += removeCountByType.get(poolType) ?? 0;
        poolExistingCount += existingCountByType.get(poolType) ?? 0;
      }
      if (memberProtectedSurplus > 0) {
        continue;
      }
      if (poolToAddCount + poolToRemoveCount <= 0) {
        continue;
      }
      poolBreakdown.push({
        poolId: pool.id,
        memberLabels: pool.types.map(
          (poolType) => GARMENT_LABEL_BY_TYPE[poolType],
        ),
        targetCount: demand.poolTotals[pool.id],
        existingCount: poolExistingCount,
        toAddCount: poolToAddCount,
        toRemoveCount: poolToRemoveCount,
        protectedSurplusCount: 0,
      });
      continue;
    }
    let poolToAddCount = 0;
    let poolToRemoveCount = 0;
    let poolExistingCount = 0;
    for (const eligibleType of partition.eligibleTypes) {
      poolToAddCount += addCountByType.get(eligibleType) ?? 0;
      poolToRemoveCount += removeCountByType.get(eligibleType) ?? 0;
      poolExistingCount += existingCountByType.get(eligibleType) ?? 0;
    }
    const poolProtectedSurplus = protectedSurplusByPool.get(pool.id) ?? 0;
    if (poolToAddCount + poolToRemoveCount + poolProtectedSurplus <= 0) {
      continue;
    }
    poolBreakdown.push({
      poolId: pool.id,
      memberLabels: partition.eligibleTypes.map(
        (eligibleType) => GARMENT_LABEL_BY_TYPE[eligibleType],
      ),
      targetCount: demand.poolTotals[pool.id],
      existingCount: poolExistingCount,
      toAddCount: poolToAddCount,
      toRemoveCount: poolToRemoveCount,
      protectedSurplusCount: poolProtectedSurplus,
    });
  }

  return {
    toAdd,
    toRemoveIds,
    protectedSurplusCount,
    nextItems,
    sockTargetUpdates,
    silhouetteBreakdown,
    poolBreakdown,
  };
}

export interface CuratedNeedColorAssignment {
  readonly item: WardrobeItem;
  readonly targetSwatch: ColorSwatch;
  readonly nextTitle?: string | undefined;
}

export interface CuratedNeedColorOptions {
  readonly colorAppetite?: ColorAppetite | undefined;
  readonly tuning?: PaletteMoodTuning | undefined;
  readonly wardrobeTrack?: WardrobeTrack | undefined;
}

function resolveUpdatedDefaultTitle(
  item: Pick<WardrobeItem, "title" | "colorName" | "garmentType">,
  targetColorName: string,
  preferredTrack: WardrobeTrack = DEFAULT_WARDROBE_TRACK,
): string | undefined {
  const candidateSuffixes = new Set<string>();
  const trackCollections: readonly (readonly StarterTemplate[])[] = [
    getStarterTemplates(preferredTrack),
    MENSWEAR_TEMPLATES,
    WOMENSWEAR_TEMPLATES,
    GENDER_NEUTRAL_TEMPLATES,
  ];
  for (const templates of trackCollections) {
    for (const template of templates) {
      if (template.garmentType === item.garmentType) {
        candidateSuffixes.add(template.titleSuffix);
      }
    }
  }
  candidateSuffixes.add(GARMENT_LABEL_BY_TYPE[item.garmentType]);

  for (const suffix of candidateSuffixes) {
    if (item.title === `${item.colorName} ${suffix}`) {
      return `${targetColorName} ${suffix}`;
    }
  }
  return undefined;
}

export function getEligibleSwatchesForGarment(
  garmentType: GarmentType,
  palette: ColorPalette,
  options?: CuratedNeedColorOptions,
): readonly ColorSwatch[] {
  if (palette.swatches.length === 0) {
    return [];
  }

  const rotation = getCoachGarmentRotation({
    garmentType,
    activePalette: palette,
    wardrobeTrack: options?.wardrobeTrack ?? DEFAULT_WARDROBE_TRACK,
    colorAppetite: options?.colorAppetite ?? DEFAULT_COLOR_APPETITE,
    paletteMood: options?.tuning,
  });

  const eligible: ColorSwatch[] = [];
  const seenHexes = new Set<string>();
  for (const swatch of rotation) {
    const normalizedHex = swatch.hex.trim().toUpperCase();
    if (!seenHexes.has(normalizedHex)) {
      seenHexes.add(normalizedHex);
      eligible.push(swatch);
    }
  }
  return eligible;
}

export function updateDefaultItemTitle(
  title: string,
  oldColorName: string,
  newColorName: string,
  garmentType: GarmentType,
  wardrobeTrack: WardrobeTrack = DEFAULT_WARDROBE_TRACK,
): string | undefined {
  return resolveUpdatedDefaultTitle(
    {
      title,
      colorName: oldColorName,
      garmentType,
    },
    newColorName,
    wardrobeTrack,
  );
}

/**
 * Assigns each off-palette `Need` item the highest-priority missing curated color
 * for its silhouette in `palette`, accounting for `Owned`, `Upgrade`, and in-palette
 * `Need` items already covering slots. Updates `title` only when it matches an
 * untouched default `"{colorName} {silhouette}"` title.
 */
export function planCuratedNeedColors(
  items: readonly WardrobeItem[],
  offPaletteNeedItems: readonly WardrobeItem[],
  palette: ColorPalette,
  options?: CuratedNeedColorOptions,
): CuratedNeedColorAssignment[] {
  return planCoachNeedColors(
    items,
    offPaletteNeedItems,
    palette,
    (item, targetColorName, track) =>
      resolveUpdatedDefaultTitle(item, targetColorName, track),
    options,
  );
}
