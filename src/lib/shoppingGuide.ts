import { ELIGIBLE_FINISHES_BY_GARMENT_TYPE } from "@/data/garmentMaterials";
import { SOCK_NOTE_BY_TYPE } from "@/data/sockSeedingTables";
import { SWATCH_CATALOG_LIST } from "@/data/swatchCatalog";
import { normalizeHex } from "@/lib/color";
import {
  getStarterTemplateForGarment,
  getSwatchFinishAffinities,
  isSockGarmentType,
} from "@/lib/seeding";
import {
  DEFAULT_WARDROBE_TRACK,
  GARMENT_TYPES,
  type GarmentType,
  type SockGarmentType,
  WARDROBE_TRACKS,
  type WardrobeTrack,
} from "@/types/wardrobe";

type ResolvedTemplate = NonNullable<
  ReturnType<typeof getStarterTemplateForGarment>
>;

const RACK_CUE_BY_HEX = new Map<string, string>();
const RACK_CUE_BY_LOWER_NAME = new Map<string, string>();

for (const entry of SWATCH_CATALOG_LIST) {
  const hexKey = normalizeHex(entry.hex);
  if (!RACK_CUE_BY_HEX.has(hexKey)) {
    RACK_CUE_BY_HEX.set(hexKey, entry.rackCue);
  }
  const nameKey = entry.name.trim().toLowerCase();
  if (!RACK_CUE_BY_LOWER_NAME.has(nameKey)) {
    RACK_CUE_BY_LOWER_NAME.set(nameKey, entry.rackCue);
  }
}

const SOCK_SEEDED_NOTES_BY_TYPE = new Map<
  SockGarmentType,
  ReadonlySet<string>
>();

for (const sockType of Object.keys(SOCK_NOTE_BY_TYPE) as SockGarmentType[]) {
  const template = SOCK_NOTE_BY_TYPE[sockType];
  if (template.includes("{color}")) {
    SOCK_SEEDED_NOTES_BY_TYPE.set(
      sockType,
      new Set(
        SWATCH_CATALOG_LIST.map((swatch) =>
          template.replaceAll("{color}", swatch.name),
        ),
      ),
    );
  }
}

const TEMPLATE_BY_TRACK_AND_TYPE = new Map<
  WardrobeTrack,
  Map<GarmentType, ResolvedTemplate>
>();
const CLOTHING_LEGACY_NOTES_BY_TYPE = new Map<GarmentType, Set<string>>();

for (const track of WARDROBE_TRACKS) {
  const byType = new Map<GarmentType, ResolvedTemplate>();
  TEMPLATE_BY_TRACK_AND_TYPE.set(track, byType);
  for (const garmentType of GARMENT_TYPES) {
    if (isSockGarmentType(garmentType)) {
      continue;
    }
    const template = getStarterTemplateForGarment(garmentType, track);
    if (template === undefined) {
      continue;
    }
    byType.set(garmentType, template);
    let legacySet = CLOTHING_LEGACY_NOTES_BY_TYPE.get(garmentType);
    if (legacySet === undefined) {
      legacySet = new Set<string>();
      CLOTHING_LEGACY_NOTES_BY_TYPE.set(garmentType, legacySet);
    }
    legacySet.add(template.notes);
    if (template.notesByFinish !== undefined) {
      for (const finishNote of Object.values(template.notesByFinish)) {
        if (finishNote !== undefined) {
          legacySet.add(finishNote);
        }
      }
    }
  }
}

/**
 * Resolves a store-rack color cue for an item, checking normalized hex first
 * so temperature variants with shared names (e.g. cool vs. warm Olive)
 * stay distinct before falling back to case-insensitive swatch name.
 */
export function resolveColorRackCue(
  colorHex: string,
  colorName: string,
): string | null {
  const hexCue = RACK_CUE_BY_HEX.get(normalizeHex(colorHex));
  if (hexCue !== undefined) {
    return hexCue;
  }
  const nameCue = RACK_CUE_BY_LOWER_NAME.get(colorName.trim().toLowerCase());
  return nameCue ?? null;
}

/**
 * Derives shopping guidance copy from `(garmentType, colorName, track)` using
 * the sock note tables or starter-template finish-specific copy.
 */
export function resolveGarmentGuide(
  garmentType: GarmentType,
  colorName: string,
  track: WardrobeTrack = DEFAULT_WARDROBE_TRACK,
): string | null {
  if (isSockGarmentType(garmentType)) {
    const resolvedColor = colorName.trim() || "matching";
    return SOCK_NOTE_BY_TYPE[garmentType].replaceAll("{color}", resolvedColor);
  }

  const template = TEMPLATE_BY_TRACK_AND_TYPE.get(track)?.get(garmentType);
  if (template === undefined) {
    return null;
  }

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
 * Returns true when `note` matches any unmodified seeded template note (or
 * finish/catalog-color/custom-color variant across all tracks) for `garmentType`.
 */
export function isLegacySeededNote(
  garmentType: GarmentType,
  note: string,
  _track?: WardrobeTrack,
  colorName?: string,
): boolean {
  if (note.trim().length === 0) {
    return false;
  }

  if (isSockGarmentType(garmentType)) {
    const template = SOCK_NOTE_BY_TYPE[garmentType];
    if (!template.includes("{color}")) {
      return note === template;
    }
    if (SOCK_SEEDED_NOTES_BY_TYPE.get(garmentType)?.has(note) ?? false) {
      return true;
    }
    const trimmedColor = colorName?.trim();
    if (trimmedColor && note === template.replaceAll("{color}", trimmedColor)) {
      return true;
    }
    return false;
  }

  return CLOTHING_LEGACY_NOTES_BY_TYPE.get(garmentType)?.has(note) ?? false;
}
