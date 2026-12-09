import {
  type CuratedNeedColorOptions,
  getEligibleSwatchesForGarment,
  planCuratedNeedColors,
  updateDefaultItemTitle,
} from "@/data/starterCapsule";
import { isValidHex } from "@/lib/color";
import {
  type ColorPalette,
  type ColorSwatch,
  DEFAULT_WARDROBE_TRACK,
  type WardrobeItem,
} from "@/types/wardrobe";

interface OklabColor {
  readonly L: number;
  readonly a: number;
  readonly b: number;
}

function normalizeHex(hex: string): string {
  return hex.trim().toUpperCase();
}

function srgbChannelToLinear(channel255: number): number {
  const normalized = channel255 / 255;
  return normalized <= 0.04045
    ? normalized / 12.92
    : ((normalized + 0.055) / 1.055) ** 2.4;
}

function hexToOklab(hex: string): OklabColor | null {
  const trimmed = hex.trim();
  if (!isValidHex(trimmed)) {
    return null;
  }

  const r = srgbChannelToLinear(Number.parseInt(trimmed.slice(1, 3), 16));
  const g = srgbChannelToLinear(Number.parseInt(trimmed.slice(3, 5), 16));
  const b = srgbChannelToLinear(Number.parseInt(trimmed.slice(5, 7), 16));

  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);

  return {
    L: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    a: 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    b: 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  };
}

function squaredOklabDistance(first: OklabColor, second: OklabColor): number {
  const dL = first.L - second.L;
  const da = first.a - second.a;
  const db = first.b - second.b;
  return dL * dL + da * da + db * db;
}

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

/** Return items whose hex color is absent from `palette.swatches`, preserving input order. */
export function findOffPaletteItems(
  items: readonly WardrobeItem[],
  palette: Pick<ColorPalette, "swatches">,
): WardrobeItem[] {
  // Match by normalized hex rather than display name because distinct catalog swatches
  // can share a label (e.g. cool vs. warm Olive) and users may customize swatch labels.
  const allowedHexes = new Set(
    palette.swatches.map((swatch) => normalizeHex(swatch.hex)),
  );
  return items.filter((item) => !allowedHexes.has(normalizeHex(item.colorHex)));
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
  const offPaletteNeedItems = items.filter(
    (item) => item.status === "Need" && !isItemInPalette(item, palette),
  );
  if (offPaletteNeedItems.length === 0 || palette.swatches.length === 0) {
    return [];
  }

  if (isFullColorPalette(palette)) {
    return planCuratedNeedColors(items, offPaletteNeedItems, palette, options);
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
    "id" | "title" | "garmentType" | "colorName" | "colorHex" | "status"
  >,
  palette: ColorPalette,
  existingItems: readonly WardrobeItem[] = [],
  options?: NeedRecolorOptions,
): OffPaletteReplacementSuggestion | null {
  if (isItemInPalette(item, palette) || palette.swatches.length === 0) {
    return null;
  }

  const track = options?.wardrobeTrack ?? DEFAULT_WARDROBE_TRACK;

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
