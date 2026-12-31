import {
  ACCENT_COUNT_BY_APPETITE,
  type AvoidTuple,
  DEFAULT_COLOR_APPETITE,
  PALETTE_DEFINITIONS_BY_ID,
  type PaletteDefinition,
} from "@/data/palettes";
import { SWATCH_CATALOG, type SwatchId } from "@/data/swatchCatalog";
import {
  DEFAULT_PALETTE_HARMONY,
  DEFAULT_PALETTE_VIBRANCY,
} from "@/lib/paletteTuning";
import {
  type AvoidColorGuidance,
  type ColorAppetite,
  type ColorPalette,
  type ColorSwatch,
  DEFAULT_WARDROBE_TRACK,
  type PaletteHarmony,
  type PaletteId,
  type PaletteMoodTuning,
  type PaletteVibrancy,
  type SwatchChroma,
  type SwatchRole,
  type WardrobeTrack,
} from "@/types/wardrobe";

function toSwatch(id: SwatchId, role: SwatchRole): ColorSwatch {
  const entry = SWATCH_CATALOG[id];
  return entry.chroma === "vivid"
    ? { name: entry.name, hex: entry.hex, role, isStatement: true }
    : { name: entry.name, hex: entry.hex, role };
}

function toSwatches(
  swatchIds: readonly SwatchId[],
  role: SwatchRole,
): readonly ColorSwatch[] {
  return swatchIds.map((id) => toSwatch(id, role));
}

function toAvoidGuidance(
  entries: readonly AvoidTuple[],
): readonly AvoidColorGuidance[] {
  return entries.map(([label, sampleHexes, swatchIds]) =>
    swatchIds === undefined
      ? { label, sampleHexes }
      : {
          label,
          sampleHexes,
          swatchNames: swatchIds.map((id) => SWATCH_CATALOG[id].name),
        },
  );
}

const CHROMA_ORDER_MUTED_FIRST: Readonly<Record<SwatchChroma, number>> = {
  muted: 0,
  balanced: 1,
  clear: 2,
  vivid: 3,
};

const CHROMA_ORDER_RICH_FIRST: Readonly<Record<SwatchChroma, number>> = {
  clear: 0,
  balanced: 1,
  muted: 2,
  vivid: 3,
};

function sortByChroma(
  ids: readonly SwatchId[],
  order: Readonly<Record<SwatchChroma, number>>,
): readonly SwatchId[] {
  return [...ids].sort(
    (a, b) => order[SWATCH_CATALOG[a].chroma] - order[SWATCH_CATALOG[b].chroma],
  );
}

function createPalette(definition: PaletteDefinition): ColorPalette {
  const anchorSwatches = toSwatches(definition.anchors, "anchor");
  const topSwatches = toSwatches(definition.topsAndLayers, "top");
  const accentSwatches = toSwatches(definition.accents, "accent");

  return {
    id: definition.id,
    name: definition.name,
    subtitle: definition.subtitle,
    characteristics: definition.characteristics,
    anchors: anchorSwatches.map((swatch) => swatch.name),
    topsAndLayers: topSwatches.map((swatch) => swatch.name),
    accents: accentSwatches.map((swatch) => swatch.name),
    compatibleAccents: definition.compatibleAccents.map(
      (id) => SWATCH_CATALOG[id].name,
    ),
    avoid: toAvoidGuidance(definition.avoid),
    contrastCautions: toAvoidGuidance(definition.contrastCautions),
    swatches: [...anchorSwatches, ...topSwatches, ...accentSwatches],
  };
}

const MID_COOL = createPalette(PALETTE_DEFINITIONS_BY_ID["mid-cool"]);
const LIGHT_COOL = createPalette(PALETTE_DEFINITIONS_BY_ID["light-cool"]);
const DEEP_COOL = createPalette(PALETTE_DEFINITIONS_BY_ID["deep-cool"]);
const CRISP_COOL = createPalette(PALETTE_DEFINITIONS_BY_ID["crisp-cool"]);
const LIGHT_WARM = createPalette(PALETTE_DEFINITIONS_BY_ID["light-warm"]);
const MID_WARM = createPalette(PALETTE_DEFINITIONS_BY_ID["mid-warm"]);
const DEEP_WARM = createPalette(PALETTE_DEFINITIONS_BY_ID["deep-warm"]);
const CRISP_WARM = createPalette(PALETTE_DEFINITIONS_BY_ID["crisp-warm"]);

export const PALETTES: readonly ColorPalette[] = [
  MID_COOL,
  LIGHT_COOL,
  DEEP_COOL,
  CRISP_COOL,
  LIGHT_WARM,
  MID_WARM,
  DEEP_WARM,
  CRISP_WARM,
];

export const PALETTES_BY_ID: Record<PaletteId, ColorPalette> = {
  "mid-cool": MID_COOL,
  "light-cool": LIGHT_COOL,
  "deep-cool": DEEP_COOL,
  "crisp-cool": CRISP_COOL,
  "light-warm": LIGHT_WARM,
  "mid-warm": MID_WARM,
  "deep-warm": DEEP_WARM,
  "crisp-warm": CRISP_WARM,
};

export function getPalette(id: PaletteId): ColorPalette {
  return PALETTES_BY_ID[id];
}

function collectUniqueSwatches(
  ids: readonly SwatchId[],
  role: SwatchRole,
  seenNames: Set<string>,
  limit?: number,
): ColorSwatch[] {
  const result: ColorSwatch[] = [];
  for (const id of ids) {
    if (limit !== undefined && result.length >= limit) {
      break;
    }
    const swatch = toSwatch(id, role);
    if (!seenNames.has(swatch.name)) {
      seenNames.add(swatch.name);
      result.push(swatch);
    }
  }
  return result;
}

function getAccentCandidateIds(
  definition: PaletteDefinition,
  primaryAccentIds: readonly SwatchId[],
  vibrancy: PaletteVibrancy,
  harmony: PaletteHarmony,
  accentCount: number,
): readonly SwatchId[] {
  if (vibrancy === "vivid") {
    if (harmony === "contrast") {
      if (accentCount === 1) {
        return [
          definition.vividAccents[1],
          definition.contrastAccent,
          definition.vividAccents[0],
          ...definition.richAccents,
          ...primaryAccentIds,
        ];
      }
      return [
        definition.vividAccents[0],
        definition.contrastAccent,
        definition.vividAccents[1],
        ...definition.richAccents,
        ...primaryAccentIds,
      ];
    }
    if (harmony === "tonal") {
      return [
        definition.vividAccents[0],
        ...sortByChroma(definition.tonalAccents, CHROMA_ORDER_RICH_FIRST),
        ...primaryAccentIds,
      ];
    }
    return [
      ...definition.vividAccents,
      ...definition.richAccents,
      ...primaryAccentIds,
    ];
  }

  if (vibrancy === "pastel") {
    if (harmony === "contrast") {
      return [definition.contrastAccent, ...definition.pastelAccents];
    }
    if (harmony === "tonal") {
      return [definition.pastelAccents[1], ...definition.tonalAccents];
    }
    return definition.pastelAccents;
  }

  if (harmony === "tonal") {
    const tonalOrder =
      vibrancy === "rich" ? CHROMA_ORDER_RICH_FIRST : CHROMA_ORDER_MUTED_FIRST;
    return sortByChroma(definition.tonalAccents, tonalOrder);
  }

  const baseAccents =
    vibrancy === "rich" ? definition.richAccents : primaryAccentIds;

  if (harmony === "contrast") {
    return [definition.contrastAccent, ...baseAccents];
  }

  return baseAccents;
}

/** Resolves a biological core palette with its active accents sliced to the chosen color appetite, mood tuning, and wardrobe track. */
export function resolvePalette(
  id: PaletteId,
  colorAppetite: ColorAppetite = DEFAULT_COLOR_APPETITE,
  tuning?: PaletteMoodTuning,
  styleTrack: WardrobeTrack = DEFAULT_WARDROBE_TRACK,
): ColorPalette {
  const base = PALETTES_BY_ID[id];
  const definition = PALETTE_DEFINITIONS_BY_ID[id];
  const primaryAccentIds =
    definition.accentOverridesByTrack?.[styleTrack] ?? definition.accents;
  const vibrancy = tuning?.vibrancy ?? DEFAULT_PALETTE_VIBRANCY;
  const harmony = tuning?.harmony ?? DEFAULT_PALETTE_HARMONY;
  const accentCount = ACCENT_COUNT_BY_APPETITE[colorAppetite];

  if (
    vibrancy === DEFAULT_PALETTE_VIBRANCY &&
    harmony === DEFAULT_PALETTE_HARMONY
  ) {
    const activeAccentSwatches = toSwatches(
      primaryAccentIds.slice(0, accentCount),
      "accent",
    );
    const activeAccents = activeAccentSwatches.map((swatch) => swatch.name);
    const nonAccentSwatches = base.swatches.filter(
      (swatch) => swatch.role !== "accent",
    );
    const compatibleSet = new Set<string>(base.compatibleAccents);
    for (const accentName of activeAccents) {
      compatibleSet.add(accentName);
    }

    return {
      ...base,
      accents: activeAccents,
      compatibleAccents: [...compatibleSet],
      swatches: [...nonAccentSwatches, ...activeAccentSwatches],
    };
  }

  const anchorIds =
    vibrancy === "vivid" ? definition.compressedAnchors : definition.anchors;
  const topIds =
    vibrancy === "vivid"
      ? harmony === "tonal"
        ? definition.tonalTops
        : definition.compressedTops
      : vibrancy === "pastel"
        ? definition.pastelTops
        : harmony === "tonal"
          ? definition.tonalTops
          : definition.topsAndLayers;
  const accentCandidateIds = getAccentCandidateIds(
    definition,
    primaryAccentIds,
    vibrancy,
    harmony,
    accentCount,
  );

  const seenNames = new Set<string>();
  const anchorSwatches = collectUniqueSwatches(anchorIds, "anchor", seenNames);
  const topSwatches = collectUniqueSwatches(topIds, "top", seenNames);
  const anchorAndTopNames = new Set(seenNames);
  const accentSwatches = collectUniqueSwatches(
    accentCandidateIds,
    "accent",
    seenNames,
    accentCount,
  );

  const anchorNames = anchorSwatches.map((swatch) => swatch.name);
  const topNames = topSwatches.map((swatch) => swatch.name);
  const accentNames = accentSwatches.map((swatch) => swatch.name);

  const compatibleSet = new Set<string>(accentNames);
  for (const compatName of base.compatibleAccents) {
    if (!anchorAndTopNames.has(compatName)) {
      compatibleSet.add(compatName);
    }
  }

  const avoid =
    vibrancy === "vivid"
      ? [
          ...base.avoid.filter((entry) => entry.label !== "Neons"),
          {
            label: "Multiple brights at once",
            sampleHexes: ["#1F5EFF", "#F97316"],
          },
        ]
      : vibrancy === "pastel"
        ? base.avoid.filter((entry) => !/pastel/i.test(entry.label))
        : base.avoid;

  return {
    ...base,
    anchors: anchorNames,
    topsAndLayers: topNames,
    accents: accentNames,
    compatibleAccents: [...compatibleSet],
    avoid,
    contrastCautions: base.contrastCautions,
    swatches: [...anchorSwatches, ...topSwatches, ...accentSwatches],
  };
}
