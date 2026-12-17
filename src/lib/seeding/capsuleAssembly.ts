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
  GARMENT_CATEGORY_BY_TYPE,
  GARMENT_LABEL_BY_TYPE,
  GARMENT_TYPES,
  type GarmentType,
  type PaletteId,
  type PaletteMoodTuning,
  type Season,
  type StarterRoutine,
  WARDROBE_TRACKS,
  type WardrobeItem,
  type WardrobeTrack,
} from "@/types/wardrobe";
import { resolvePalette } from "./palettes";
import { computeStarterCounts } from "./pipeline";
import { computeScheduleDemand, type GarmentPool } from "./scheduleSizing";
import { getSwatchFinishAffinities } from "./shoppability";
import {
  getActiveCoachPools,
  getGarmentPoolId,
  selectCoachSilhouettes,
} from "./silhouetteCoaching";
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

function allocateUniqueId(
  paletteId: PaletteId,
  slotKey: string,
  usedIds: Set<string>,
): string {
  const baseId = `starter-${paletteId}-${slotKey}`;
  if (!usedIds.has(baseId)) {
    usedIds.add(baseId);
    return baseId;
  }

  let suffix = 2;
  let candidate = `${baseId}-${suffix}`;
  while (usedIds.has(candidate)) {
    suffix += 1;
    candidate = `${baseId}-${suffix}`;
  }
  usedIds.add(candidate);
  return candidate;
}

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

export interface RoutineSyncPlan {
  readonly toAdd: readonly WardrobeItem[];
  readonly toRemoveIds: readonly string[];
  readonly protectedSurplusCount: number;
  readonly nextItems: WardrobeItem[];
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
  const poolPartitions = garmentPools.map((pool) =>
    partitionPoolByClimate(
      pool,
      routine.climate,
      demand.poolTotals[pool.id],
      targetCounts,
      templateByType,
    ),
  );
  const toRemoveIds: string[] = [];
  let protectedSurplusCount = 0;

  for (const garmentType of GARMENT_TYPES) {
    if (pooledTypes.has(garmentType)) {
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
    }
  }

  for (const partition of poolPartitions) {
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
      protectedSurplusCount += remainingToRemove;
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
    lockedItems: survivingItems,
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

  const nextItems = [...survivingItems, ...toAdd];

  return { toAdd, toRemoveIds, protectedSurplusCount, nextItems };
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
