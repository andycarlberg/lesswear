import { SOCK_NOTE_BY_TYPE } from "@/data/sockSeedingTables";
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
  getStarterTemplateForGarment,
  getSwatchRackCueOverride,
  isSockGarmentType,
  type ReductionLineage,
  reduceToGarmentGamut,
  resolveEffectiveGarmentFinish,
  resolveRecordedFallbackLineage,
} from "@/lib/seeding";
import {
  type ColorPalette,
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
 * Calm, palette-agnostic reminder paired with the color match boundary strip:
 * undertone and mutedness are the hard skips, while modest lightness drift
 * stays workable on everyday basics.
 */
export const COLOR_BOUNDARY_TOLERANCE_NOTE =
  "Prioritize undertone and mutedness — weave texture and lighting shift lightness; anywhere in this band works.";

/**
 * Resolves a store-rack color cue for an item. When `garmentType` is provided,
 * checks material-domain `SWATCH_RACK_CUE_OVERRIDES` first before falling back
 * to normalized hex and case-insensitive swatch name in the base catalog.
 * Cool-vs-warm soft-white guidance is static per swatch: `soft-white` carries
 * cool chalky cues while `off-white`/`ivory`/`cream` keep their warm ones
 * (no palette definition mixes the two groups).
 */
export function resolveColorRackCue(
  colorHex: string,
  colorName: string,
  garmentType?: GarmentType,
  track: WardrobeTrack = DEFAULT_WARDROBE_TRACK,
  _reducedFrom?: string,
  explicitFinish?: MaterialFinish,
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
    const override = getSwatchRackCueOverride(swatchId, domain);
    if (override !== undefined) {
      return override;
    }
  }
  const hexCue = CATALOG_RACK_CUE_BY_HEX.get(normalizedHex);
  if (hexCue !== undefined) {
    return hexCue;
  }
  const nameCue = CATALOG_RACK_CUE_BY_LOWER_NAME.get(lowerName);
  return nameCue ?? null;
}

/**
 * Resolves curated US retail color aliases (`retailNames`) for a catalog
 * swatch by normalized hex first, falling back to case-insensitive swatch name.
 * Returns `null` when uncataloged or when the swatch omits `retailNames`.
 */
export function resolveColorRetailNames(
  colorHex: string,
  colorName: string,
): readonly string[] | null {
  const normalizedHex = normalizeHex(colorHex);
  const lowerName = colorName.trim().toLowerCase();
  const swatchId =
    CATALOG_SWATCH_ID_BY_HEX.get(normalizedHex) ??
    CATALOG_SWATCH_ID_BY_LOWER_NAME.get(lowerName);
  if (swatchId === undefined) {
    return null;
  }
  const retailNames = CATALOG_SWATCH_BY_ID.get(swatchId)?.retailNames;
  return retailNames !== undefined && retailNames.length > 0
    ? retailNames
    : null;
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
 * Shared reduced-stand-in note shape for both projection lineages and
 * validated recorded fallback provenance (#228).
 */
function buildReducedStandInNote(
  lineage: ReductionLineage,
  colorHex: string,
  colorName: string,
  garmentType: GarmentType,
  track: WardrobeTrack,
  explicitFinish?: MaterialFinish,
): RetailReductionNote {
  const cue =
    explicitFinish !== undefined
      ? (resolveColorRackCue(
          colorHex,
          colorName,
          garmentType,
          track,
          lineage.reducedFrom,
          explicitFinish,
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
        ));
  return {
    kind: "reduced-stand-in",
    sourceColorName: lineage.sourceSwatch.name,
    cue,
  };
}

/**
 * Derives display-time gamut-reduction guidance for an item: either a
 * `reduced-stand-in` note explaining which palette swatch a retail staple
 * stands in for, or a non-blocking `niche-alternative` tip when the item uses
 * a niche ideal swatch on a gamut-reduced garment. Item #228: explicit
 * recorded fallback provenance (`options.colorFallbackFrom`) is validated on
 * read and maps to the same reduced-stand-in note — consulted only after the
 * projection lineage misses, so unprovenanced items behave unchanged.
 */
export function resolveRetailReductionNote(
  colorHex: string,
  colorName: string,
  garmentType: GarmentType,
  track: WardrobeTrack,
  palette: ColorPalette,
  explicitFinish?: MaterialFinish,
  options?: { colorFallbackFrom?: string | undefined },
): RetailReductionNote | null {
  const lineage = findReductionLineage(colorHex, garmentType, track, palette);
  if (lineage !== null) {
    return buildReducedStandInNote(
      lineage,
      colorHex,
      colorName,
      garmentType,
      track,
      explicitFinish,
    );
  }

  if (options?.colorFallbackFrom !== undefined) {
    const recorded = resolveRecordedFallbackLineage(
      options.colorFallbackFrom,
      colorHex,
      garmentType,
      track,
      palette,
    );
    if (recorded !== null) {
      return buildReducedStandInNote(
        recorded,
        colorHex,
        colorName,
        garmentType,
        track,
        explicitFinish,
      );
    }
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
      const cue =
        explicitFinish !== undefined
          ? (resolveColorRackCue(
              reduced.swatch.hex,
              reduced.swatch.name,
              garmentType,
              track,
              reduced.reducedFrom,
              explicitFinish,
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
