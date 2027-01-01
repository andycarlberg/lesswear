import { PALETTE_DEFINITIONS_BY_ID } from "@/data/palettes";
import { SWATCH_CATALOG, type SwatchId } from "@/data/swatchCatalog";
import { hexToOklab, normalizeHex, squaredOklabDistance } from "@/lib/color";
import {
  type CuratedNeedColorOptions,
  findGarmentMaterialSwatch,
  findReductionLineage,
  getEligibleSwatchesForGarment,
  planCuratedNeedColors,
  resolveRecordedFallbackLineage,
  updateDefaultItemTitle,
} from "@/lib/seeding";
import {
  type ColorPalette,
  type ColorSwatch,
  DEFAULT_WARDROBE_TRACK,
  SOCK_GARMENT_TYPES,
  type WardrobeItem,
  type WardrobeTrack,
} from "@/types/wardrobe";

/** Return whether an item's hex color matches any swatch in `palette`. */
export function isItemInPalette(
  item: Pick<WardrobeItem, "colorHex">,
  palette: Pick<ColorPalette, "swatches">,
): boolean {
  const itemHex = normalizeHex(item.colorHex);
  return palette.swatches.some(
    (swatch) => normalizeHex(swatch.hex) === itemHex,
  );
}

/**
 * ADR 0008: base accents demoted by a track's `accentOverridesByTrack`
 * (e.g. Plum and Dusty Teal once the menswear override replaces them on
 * light-cool) stay in `compatibleAccents` so owned pieces keep reading as
 * on-palette. The exemption is limited to exactly those demoted hues, at
 * the resolved appetite, on default-tuning palettes — appetite- or
 * mood-tuning-dropped accents stay excluded (the cohesion suite pins that
 * contract), and `palette.swatches` is never widened.
 */
function isTrackDemotedBaseAccentItem(
  item: Pick<WardrobeItem, "colorHex">,
  palette: ColorPalette,
  track: WardrobeTrack,
): boolean {
  const activeCount = palette.accents.length;
  if (activeCount === 0) {
    return false;
  }
  // Optional chain guards hand-rolled palette-shaped inputs whose id is not
  // a catalog PaletteId: they simply skip the demoted-accent exemption.
  const definition = PALETTE_DEFINITIONS_BY_ID[palette.id];
  const trackAccents = definition?.accentOverridesByTrack?.[track];
  if (definition === undefined || trackAccents === undefined) {
    return false;
  }
  // Default-tuning gate: the muted/balanced fast path activates exactly the
  // override's leading accents, so a resolved accent plan that differs in
  // length or order (pastel, vivid, rich, tonal, or contrast tuning) skips
  // the exemption entirely.
  const activeTrackAccentNames = trackAccents
    .slice(0, activeCount)
    .map((id) => SWATCH_CATALOG[id].name);
  if (
    activeTrackAccentNames.length !== activeCount ||
    activeTrackAccentNames.some(
      (name, index) => name !== palette.accents[index],
    )
  ) {
    return false;
  }
  // Scope demotion to the resolved appetite: only a base accent the
  // appetite kept live (index < activeCount) that the track override
  // displaced is exempt — an accent minimal or balanced would have
  // dropped anyway stays flagged.
  const activeTrackAccentIds = new Set<SwatchId>(
    trackAccents.slice(0, activeCount),
  );
  const compatibleNames = new Set(palette.compatibleAccents);
  const itemHex = normalizeHex(item.colorHex);
  for (const baseAccentId of definition.accents.slice(0, activeCount)) {
    if (activeTrackAccentIds.has(baseAccentId)) {
      continue;
    }
    const entry = SWATCH_CATALOG[baseAccentId];
    if (
      compatibleNames.has(entry.name) &&
      normalizeHex(entry.hex) === itemHex
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Return whether an item's hex matches a swatch in `palette` directly,
 * represents a valid gamut-reduced retail stand-in, or is a track-demoted
 * base accent for a full `ColorPalette`.
 */
export function isInPaletteOrReduced(
  item: Pick<WardrobeItem, "colorHex" | "garmentType" | "colorFallbackFrom">,
  palette: ColorPalette | Pick<ColorPalette, "swatches">,
  track: WardrobeTrack = DEFAULT_WARDROBE_TRACK,
): boolean {
  if (isItemInPalette(item, palette)) {
    return true;
  }
  if (isFullColorPalette(palette)) {
    if (isTrackDemotedBaseAccentItem(item, palette, track)) {
      return true;
    }
    if (
      findGarmentMaterialSwatch(item.colorHex, item.garmentType, palette) !==
        undefined ||
      findReductionLineage(item.colorHex, item.garmentType, track, palette) !==
        null
    ) {
      return true;
    }
    // Issue #228: explicitly recorded fallback provenance validates on read,
    // so stale provenance (post palette/track switch, direct picks, drift)
    // fails loudly as null and degrades to plain off-palette.
    return (
      item.colorFallbackFrom !== undefined &&
      resolveRecordedFallbackLineage(
        item.colorFallbackFrom,
        item.colorHex,
        item.garmentType,
        track,
        palette,
      ) !== null
    );
  }
  return false;
}

/**
 * Return items whose hex color is absent from `palette.swatches` (and
 * neither a valid retail stand-in nor a track-demoted base accent for
 * full `ColorPalette` inputs), preserving input order.
 * Kept pieces (explicit `colorEdited` provenance) are excluded — the user's
 * explicit choice wins, mirroring planSeedDrift's absorber/representative
 * exclusions in `src/lib/seedDrift.ts`.
 */
export function findOffPaletteItems(
  items: readonly WardrobeItem[],
  palette: ColorPalette | Pick<ColorPalette, "swatches">,
  track: WardrobeTrack = DEFAULT_WARDROBE_TRACK,
): WardrobeItem[] {
  // Match by normalized hex rather than display name because distinct catalog swatches
  // can share a label (e.g. cool vs. warm Olive) and users may customize swatch labels.
  return items.filter(
    (item) =>
      item.colorEdited !== true && !isInPaletteOrReduced(item, palette, track),
  );
}

/** Find the perceptually closest swatch in `palette` using squared OKLab distance. */
export function findClosestPaletteSwatch(
  item: Pick<WardrobeItem, "colorHex">,
  palette: Pick<ColorPalette, "swatches">,
): ColorSwatch | null {
  if (palette.swatches.length === 0) {
    return null;
  }

  const itemLab = hexToOklab(item.colorHex);
  if (itemLab === null) {
    return null;
  }

  let closestSwatch: ColorSwatch | null = null;
  let closestDistance = Number.POSITIVE_INFINITY;

  for (const swatch of palette.swatches) {
    const swatchLab = hexToOklab(swatch.hex);
    if (swatchLab === null) {
      continue;
    }
    const distance = squaredOklabDistance(itemLab, swatchLab);
    // Strictly less-than ensures the earlier swatch in `palette.swatches` wins exact ties.
    if (distance < closestDistance) {
      closestDistance = distance;
      closestSwatch = swatch;
    }
  }

  return closestSwatch;
}

export interface NeedRecolorChange {
  readonly item: WardrobeItem;
  readonly targetSwatch: ColorSwatch;
  readonly nextTitle?: string | undefined;
}

export type NeedRecolorOptions = CuratedNeedColorOptions;

function isFullColorPalette(
  palette: ColorPalette | Pick<ColorPalette, "swatches">,
): palette is ColorPalette {
  const candidate = palette as Partial<ColorPalette>;
  return (
    typeof candidate.id === "string" &&
    Array.isArray(candidate.anchors) &&
    Array.isArray(candidate.topsAndLayers) &&
    Array.isArray(candidate.accents)
  );
}

/**
 * Plan recolor updates for off-palette `Need` items, preserving input order.
 * Uses highest-priority missing curated slot per silhouette for full `ColorPalette`
 * inputs, falling back to closest OKLab swatch for minimal swatch-only inputs.
 */
export function planNeedRecolor(
  items: readonly WardrobeItem[],
  palette: ColorPalette | Pick<ColorPalette, "swatches">,
  options?: NeedRecolorOptions,
): NeedRecolorChange[] {
  // Issue #109: sock groups stay out of the bulk unbought recolor plan
  // entirely. Their colors are planned from the wardrobe's bottoms (the
  // trouser-driven group planner), not curated slots — relabeling a group to
  // a static rotation lead would override pants matching, and a group with
  // recorded pairs (ownedCount > 0, status still Need) would additionally
  // credit owned pairs to a color the user never bought. Off-palette sock
  // groups are remediated by the engine (sync re-plans groups) or by manual
  // edits in the item sheet, never by this bulk action.
  // Issue #112: a kept (colorEdited) Need piece must not appear in — or be
  // recolored by — the bulk "Update N unbought Need pieces" action; Keep must
  // not be silently overridden. This single predicate excludes kept pieces
  // from the bulk trigger count, the dialog preview list, and the curated
  // planner targets (the closest-OKLab fallback path filters the same list).
  // planCuratedNeedColors' ledger input intentionally keeps kept pieces: a
  // kept piece's off-palette hex cannot collide with palette-swatch
  // suggestions.
  const track = options?.wardrobeTrack ?? DEFAULT_WARDROBE_TRACK;
  const offPaletteNeedItems = items.filter(
    (item) =>
      item.status === "Need" &&
      item.colorEdited !== true &&
      !SOCK_GARMENT_TYPES.some((sockType) => sockType === item.garmentType) &&
      !isInPaletteOrReduced(item, palette, track),
  );
  if (offPaletteNeedItems.length === 0 || palette.swatches.length === 0) {
    return [];
  }

  if (isFullColorPalette(palette)) {
    // Sock groups stay out of the curated planner's LEDGER INPUT too: the
    // coach reads usedVividColors from the surviving items, and a sock
    // group in a statement shade would otherwise block an eligible
    // clothing item from that shade. Socks are recolor-invisible to the
    // clothing ledger in both directions.
    return planCuratedNeedColors(
      items.filter(
        (item) =>
          !SOCK_GARMENT_TYPES.some((sockType) => sockType === item.garmentType),
      ),
      offPaletteNeedItems,
      palette,
      options,
    );
  }

  const changes: NeedRecolorChange[] = [];
  for (const item of offPaletteNeedItems) {
    const targetSwatch = findClosestPaletteSwatch(item, palette);
    if (targetSwatch !== null) {
      changes.push({ item, targetSwatch });
    }
  }
  return changes;
}

/** Issue #109: a sock group holding any recorded owned pairs is invested. */
export interface OffPaletteReplacementSuggestion {
  readonly swatch: ColorSwatch;
  readonly reason: "curated-need" | "closest-match";
  readonly nextTitle?: string | undefined;
}

/**
 * Suggests a replacement swatch for an off-palette item:
 * - `Need` items get the highest-priority missing curated slot for their silhouette.
 * - `Owned` / `Upgrade` items get the closest OKLab swatch within silhouette-eligible swatches.
 */
export function suggestOffPaletteReplacement(
  item: Pick<
    WardrobeItem,
    | "id"
    | "title"
    | "garmentType"
    | "colorName"
    | "colorHex"
    | "colorFallbackFrom"
    | "status"
  >,
  palette: ColorPalette,
  existingItems: readonly WardrobeItem[] = [],
  options?: NeedRecolorOptions,
): OffPaletteReplacementSuggestion | null {
  const track = options?.wardrobeTrack ?? DEFAULT_WARDROBE_TRACK;

  if (
    isInPaletteOrReduced(item, palette, track) ||
    palette.swatches.length === 0
  ) {
    return null;
  }

  if (item.status === "Need") {
    const syntheticItem: WardrobeItem = {
      id: item.id,
      title: item.title,
      category: "Bottoms",
      garmentType: item.garmentType,
      colorName: item.colorName,
      colorHex: item.colorHex,
      season: "Year-Round",
      status: "Need",
      notes: "",
    };
    const hasExisting = existingItems.some((entry) => entry.id === item.id);
    const combinedItems = hasExisting
      ? existingItems.map((entry) =>
          entry.id === item.id ? syntheticItem : entry,
        )
      : [...existingItems, syntheticItem];
    const [assignment] = planCuratedNeedColors(
      combinedItems,
      [syntheticItem],
      palette,
      options,
    );
    if (assignment === undefined) {
      return null;
    }
    return {
      swatch: assignment.targetSwatch,
      reason: "curated-need",
      ...(assignment.nextTitle !== undefined
        ? { nextTitle: assignment.nextTitle }
        : {}),
    };
  }

  const eligibleSwatches = getEligibleSwatchesForGarment(
    item.garmentType,
    palette,
    options,
  );
  const swatch =
    findClosestPaletteSwatch(item, { swatches: eligibleSwatches }) ??
    findClosestPaletteSwatch(item, palette);
  if (swatch === null) {
    return null;
  }
  const nextTitle = updateDefaultItemTitle(
    item.title,
    item.colorName,
    swatch.name,
    item.garmentType,
    track,
  );
  return {
    swatch,
    reason: "closest-match",
    ...(nextTitle !== undefined ? { nextTitle } : {}),
  };
}
