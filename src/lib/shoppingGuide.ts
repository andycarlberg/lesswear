import { SOCK_NOTE_BY_TYPE } from "@/data/sockSeedingTables";
import type { SwatchId } from "@/data/swatchCatalog";
import { normalizeHex } from "@/lib/color";
import {
  CATALOG_RACK_CUE_BY_HEX,
  CATALOG_RACK_CUE_BY_LOWER_NAME,
  CATALOG_SWATCH_BY_ID,
  CATALOG_SWATCH_ID_BY_HEX,
  CATALOG_SWATCH_ID_BY_LOWER_NAME,
  CATALOG_SWATCH_NAMES,
  findReductionLineage,
  getFinishRackCueTemplate,
  getGarmentMaterialDomain,
  getSoftWhiteTemperatureRackCue,
  getStarterTemplateForGarment,
  getSwatchRackCueOverride,
  isSockGarmentType,
  reduceToGarmentGamut,
  resolveEffectiveGarmentFinish,
} from "@/lib/seeding";
import {
  type ColorPalette,
  type ColorTemperature,
  DEFAULT_WARDROBE_TRACK,
  GARMENT_TYPES,
  type GarmentType,
  type MaterialFinish,
  type SockGarmentType,
  WARDROBE_TRACKS,
  type WardrobeTrack,
} from "@/types/wardrobe";

type ResolvedTemplate = NonNullable<
  ReturnType<typeof getStarterTemplateForGarment>
>;

/** The whole soft-whites family shares warm-leaning rack cue overrides, so
 * the temperature split applies to every member, not just `soft-white`. */
function isSoftWhitesSwatch(swatchId: SwatchId): boolean {
  return CATALOG_SWATCH_BY_ID.get(swatchId)?.retailFamily === "soft-whites";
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
        CATALOG_SWATCH_NAMES.map((name) =>
          template.replaceAll("{color}", name),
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

const HISTORICAL_SEEDED_NOTES_BY_TYPE: Readonly<
  Partial<Record<GarmentType, readonly string[]>>
> = {
  "long-sleeve-tee": [
    "Mid-weight interlock cotton with snug ribbed cuffs for easy layering under overshirts or hoodies.",
    "Soft fine-ribbed or interlock cotton base layer with slim sleeves that glide effortlessly under cardigans and jackets.",
    "Midweight interlock cotton with structured cuffs for standalone wear or clean layering under knits and coats.",
  ],
  sweater: [
    "Fine 12-gauge extra-fine merino wool; warm without bulk over tees or collared shirts.",
    "Fine-gauge merino or cashmere crewneck with balanced hip length to wear over shirts, slip dresses, or trousers.",
    "Extra-fine 12-gauge merino crewneck cut cleanly to skim over tees and collared shirts without bunching.",
  ],
  watch: [
    "36mm brushed steel case with a clean legible dial and quick-release strap for everyday and formal wear.",
  ],
};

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

for (const [garmentType, historicalNotes] of Object.entries(
  HISTORICAL_SEEDED_NOTES_BY_TYPE,
) as [GarmentType, readonly string[]][]) {
  let legacySet = CLOTHING_LEGACY_NOTES_BY_TYPE.get(garmentType);
  if (legacySet === undefined) {
    legacySet = new Set<string>();
    CLOTHING_LEGACY_NOTES_BY_TYPE.set(garmentType, legacySet);
  }
  for (const historicalNote of historicalNotes) {
    legacySet.add(historicalNote);
  }
}

/**
 * Resolves a store-rack color cue for an item. When `garmentType` is provided,
 * checks material-domain `SWATCH_RACK_CUE_OVERRIDES` first before falling back
 * to normalized hex and case-insensitive swatch name in the base catalog.
 * When `paletteTemperature` is provided, soft-whites-family swatches resolve
 * through the temperature-split cue table before the temperature-agnostic
 * base catalog: a temperature domain cue wins first, then
 * `SWATCH_RACK_CUE_OVERRIDES` (e.g. `dress-woven`/`tailoring`), then the
 * temperature base cue. Warm palettes skip the table entirely, keeping each
 * swatch's own warm catalog cue.
 */
export function resolveColorRackCue(
  colorHex: string,
  colorName: string,
  garmentType?: GarmentType,
  track: WardrobeTrack = DEFAULT_WARDROBE_TRACK,
  _reducedFrom?: string,
  explicitFinish?: MaterialFinish,
  paletteTemperature?: ColorTemperature,
): string | null {
  const normalizedHex = normalizeHex(colorHex);
  const lowerName = colorName.trim().toLowerCase();
  const swatchId =
    CATALOG_SWATCH_ID_BY_HEX.get(normalizedHex) ??
    CATALOG_SWATCH_ID_BY_LOWER_NAME.get(lowerName);
  if (garmentType !== undefined && swatchId !== undefined) {
    const domain = getGarmentMaterialDomain(garmentType, track);
    if (explicitFinish !== undefined) {
      const catalogSwatchName = CATALOG_SWATCH_BY_ID.get(swatchId)?.name ?? "";
      const inferredFinish = resolveEffectiveGarmentFinish(
        garmentType,
        catalogSwatchName,
      );
      if (explicitFinish !== inferredFinish) {
        const finishTemplate = getFinishRackCueTemplate(domain, explicitFinish);
        if (finishTemplate !== undefined) {
          const resolvedColorName = colorName.trim() || catalogSwatchName;
          return finishTemplate.replaceAll(
            "{color}",
            resolvedColorName.toLowerCase(),
          );
        }
      }
    }
    if (paletteTemperature !== undefined && isSoftWhitesSwatch(swatchId)) {
      const temperatureCue = getSoftWhiteTemperatureRackCue(
        paletteTemperature,
        domain,
      );
      if (temperatureCue !== undefined) {
        return temperatureCue;
      }
    }
    const override = getSwatchRackCueOverride(swatchId, domain);
    if (override !== undefined) {
      return override;
    }
  }
  if (
    paletteTemperature !== undefined &&
    swatchId !== undefined &&
    isSoftWhitesSwatch(swatchId)
  ) {
    const temperatureCue = getSoftWhiteTemperatureRackCue(
      paletteTemperature,
      undefined,
    );
    if (temperatureCue !== undefined) {
      return temperatureCue;
    }
  }
  const hexCue = CATALOG_RACK_CUE_BY_HEX.get(normalizedHex);
  if (hexCue !== undefined) {
    return hexCue;
  }
  const nameCue = CATALOG_RACK_CUE_BY_LOWER_NAME.get(lowerName);
  return nameCue ?? null;
}

export type RetailReductionNote =
  | {
      readonly kind: "reduced-stand-in";
      readonly sourceColorName: string;
      readonly cue: string | null;
    }
  | {
      readonly kind: "niche-alternative";
      readonly targetColorName: string;
      readonly cue: string | null;
    };

/**
 * Derives display-time gamut-reduction guidance for an item: either a
 * `reduced-stand-in` note explaining which palette swatch a retail staple
 * stands in for, or a non-blocking `niche-alternative` tip when the item uses
 * a niche ideal swatch on a gamut-reduced garment.
 */
export function resolveRetailReductionNote(
  colorHex: string,
  colorName: string,
  garmentType: GarmentType,
  track: WardrobeTrack,
  palette: ColorPalette,
  explicitFinish?: MaterialFinish,
): RetailReductionNote | null {
  const lineage = findReductionLineage(colorHex, garmentType, track, palette);
  if (lineage !== null) {
    const temperature = palette.characteristics.temperature;
    const cue =
      explicitFinish !== undefined
        ? (resolveColorRackCue(
            colorHex,
            colorName,
            garmentType,
            track,
            lineage.reducedFrom,
            explicitFinish,
            temperature,
          ) ??
          lineage.cueOverride ??
          null)
        : (lineage.cueOverride ??
          resolveColorRackCue(
            colorHex,
            colorName,
            garmentType,
            track,
            lineage.reducedFrom,
            undefined,
            temperature,
          ));
    return {
      kind: "reduced-stand-in",
      sourceColorName: lineage.sourceSwatch.name,
      cue,
    };
  }

  const normalizedItemHex = normalizeHex(colorHex);
  const matchedSwatch = palette.swatches.find(
    (swatch) => normalizeHex(swatch.hex) === normalizedItemHex,
  );
  if (matchedSwatch !== undefined) {
    const reduced = reduceToGarmentGamut(
      matchedSwatch,
      garmentType,
      track,
      palette,
    );
    if (reduced !== null && reduced.reducedFrom !== undefined) {
      const temperature = palette.characteristics.temperature;
      const cue =
        explicitFinish !== undefined
          ? (resolveColorRackCue(
              reduced.swatch.hex,
              reduced.swatch.name,
              garmentType,
              track,
              reduced.reducedFrom,
              explicitFinish,
              temperature,
            ) ??
            reduced.cueOverride ??
            null)
          : (reduced.cueOverride ??
            resolveColorRackCue(
              reduced.swatch.hex,
              reduced.swatch.name,
              garmentType,
              track,
              reduced.reducedFrom,
              undefined,
              temperature,
            ));
      return {
        kind: "niche-alternative",
        targetColorName: reduced.swatch.name,
        cue,
      };
    }
  }

  return null;
}

/**
 * Derives shopping guidance copy from `(garmentType, colorName, track)` using
 * the sock note tables or starter-template finish-specific copy.
 */
export function resolveGarmentGuide(
  garmentType: GarmentType,
  colorName: string,
  track: WardrobeTrack = DEFAULT_WARDROBE_TRACK,
  explicitFinish?: MaterialFinish,
): string | null {
  if (isSockGarmentType(garmentType)) {
    const resolvedColor = colorName.trim() || "matching";
    return SOCK_NOTE_BY_TYPE[garmentType].replaceAll("{color}", resolvedColor);
  }

  const template = TEMPLATE_BY_TRACK_AND_TYPE.get(track)?.get(garmentType);
  if (template === undefined) {
    return null;
  }

  if (template.notesByFinish === undefined) {
    return template.notes;
  }

  const dominantFinish = resolveEffectiveGarmentFinish(
    template.garmentType,
    colorName,
    explicitFinish,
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
