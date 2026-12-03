import {
  computeStarterCounts,
  DEFAULT_STARTER_ROUTINE,
  GARMENT_POOLS,
} from "../lib/scheduleSizing";
import {
  type ColorAppetite,
  type ColorPalette,
  type ColorSwatch,
  GARMENT_CATEGORY_BY_TYPE,
  type GarmentType,
  type PaletteId,
  type Season,
  type StarterRoutine,
  type WardrobeItem,
} from "../types/wardrobe";
import { DEFAULT_COLOR_APPETITE, resolvePalette } from "./palettes";

export type SemanticColorSlot =
  | "denimAnchor"
  | "darkNeutralAnchor"
  | "chinoAnchor"
  | "earthAnchor"
  | "leatherPrimary"
  | "leatherSecondary"
  | "lightBaseTop"
  | "midNeutralTop"
  | "coolShirtTop"
  | "layerMid"
  | "accentPrimary"
  | "accentSecondary"
  | "accentTertiary";

type SlotMap = Readonly<Record<SemanticColorSlot, string>>;

export const PALETTE_SEEDING_SLOTS: Readonly<Record<PaletteId, SlotMap>> = {
  "mid-cool": {
    denimAnchor: "Navy",
    darkNeutralAnchor: "Charcoal",
    chinoAnchor: "Stone",
    earthAnchor: "Olive",
    leatherPrimary: "Dark Brown",
    leatherSecondary: "Charcoal",
    lightBaseTop: "Soft White",
    midNeutralTop: "Stone",
    coolShirtTop: "Light Blue",
    layerMid: "Pine Green",
    accentPrimary: "Dusty Teal",
    accentSecondary: "Burgundy",
    accentTertiary: "Slate Blue",
  },
  "light-cool": {
    denimAnchor: "Slate Blue",
    darkNeutralAnchor: "Charcoal",
    chinoAnchor: "Taupe",
    earthAnchor: "Sage",
    leatherPrimary: "Dark Brown",
    leatherSecondary: "Taupe",
    lightBaseTop: "Soft White",
    midNeutralTop: "Light Gray",
    coolShirtTop: "Dusty Blue",
    layerMid: "Dusty Blue",
    accentPrimary: "Dusty Teal",
    accentSecondary: "Plum",
    accentTertiary: "Pine Green",
  },
  "deep-cool": {
    denimAnchor: "Navy",
    darkNeutralAnchor: "Charcoal",
    chinoAnchor: "Slate Blue",
    earthAnchor: "Olive",
    leatherPrimary: "Dark Brown",
    leatherSecondary: "Charcoal",
    lightBaseTop: "Soft White",
    midNeutralTop: "Light Gray",
    coolShirtTop: "Slate Blue",
    layerMid: "Olive",
    accentPrimary: "Deep Teal",
    accentSecondary: "Burgundy",
    accentTertiary: "Plum",
  },
  "crisp-cool": {
    denimAnchor: "Navy",
    darkNeutralAnchor: "Black",
    chinoAnchor: "Charcoal",
    earthAnchor: "Charcoal",
    leatherPrimary: "Black",
    leatherSecondary: "Charcoal",
    lightBaseTop: "Crisp White",
    midNeutralTop: "Light Gray",
    coolShirtTop: "Light Blue",
    layerMid: "Charcoal",
    accentPrimary: "Burgundy",
    accentSecondary: "Emerald",
    accentTertiary: "Royal Blue",
  },
  "light-warm": {
    denimAnchor: "Navy",
    darkNeutralAnchor: "Navy",
    chinoAnchor: "Sand",
    earthAnchor: "Tan",
    leatherPrimary: "Tan",
    leatherSecondary: "Sand",
    lightBaseTop: "Off-White",
    midNeutralTop: "Sage",
    coolShirtTop: "Sky Blue",
    layerMid: "Sage",
    accentPrimary: "Terracotta",
    accentSecondary: "Teal",
    accentTertiary: "Amber",
  },
  "mid-warm": {
    denimAnchor: "Dark Indigo",
    darkNeutralAnchor: "Chocolate Brown",
    chinoAnchor: "Khaki",
    earthAnchor: "Olive",
    leatherPrimary: "Chocolate Brown",
    leatherSecondary: "Khaki",
    lightBaseTop: "Cream",
    midNeutralTop: "Taupe",
    coolShirtTop: "Chambray Blue",
    layerMid: "Forest Green",
    accentPrimary: "Rust",
    accentSecondary: "Mustard",
    accentTertiary: "Deep Teal",
  },
  "deep-warm": {
    denimAnchor: "Navy",
    darkNeutralAnchor: "Espresso",
    chinoAnchor: "Camel",
    earthAnchor: "Forest Green",
    leatherPrimary: "Espresso",
    leatherSecondary: "Camel",
    lightBaseTop: "Ivory",
    midNeutralTop: "Warm Gray",
    coolShirtTop: "Chambray Blue",
    layerMid: "Forest Green",
    accentPrimary: "Burgundy",
    accentSecondary: "Deep Teal",
    accentTertiary: "Amber",
  },
  "crisp-warm": {
    denimAnchor: "Navy",
    darkNeutralAnchor: "Chocolate Brown",
    chinoAnchor: "Camel",
    earthAnchor: "Olive",
    leatherPrimary: "Camel",
    leatherSecondary: "Chocolate Brown",
    lightBaseTop: "Ivory",
    midNeutralTop: "Camel",
    coolShirtTop: "Sky Blue",
    layerMid: "Olive",
    accentPrimary: "Terracotta",
    accentSecondary: "Emerald",
    accentTertiary: "Amber",
  },
};

type SlotSequence = readonly [SemanticColorSlot, ...SemanticColorSlot[]];

interface StarterTemplate {
  readonly slotKey: string;
  readonly garmentType: GarmentType;
  readonly season: Season;
  readonly titleSuffix: string;
  readonly notes: string;
  readonly slotSequence: SlotSequence;
  readonly slotSequenceByAppetite?: Partial<
    Record<ColorAppetite, SlotSequence>
  >;
}

const STARTER_TEMPLATES: readonly StarterTemplate[] = [
  {
    slotKey: "bottoms-jeans",
    garmentType: "jeans",
    season: "Year-Round",
    titleSuffix: "Jeans",
    notes:
      "Mid-weight 12-13oz cotton denim with a clean straight leg and no distressing.",
    slotSequence: ["denimAnchor", "darkNeutralAnchor", "chinoAnchor"],
  },
  {
    slotKey: "bottoms-chinos",
    garmentType: "chinos",
    season: "Year-Round",
    titleSuffix: "Chinos",
    notes:
      "Brushed cotton twill with light stretch; hemmed with minimal break for casual or smart wear.",
    slotSequence: [
      "chinoAnchor",
      "denimAnchor",
      "earthAnchor",
      "darkNeutralAnchor",
    ],
  },
  {
    slotKey: "bottoms-trousers",
    garmentType: "trousers",
    season: "Year-Round",
    titleSuffix: "Trousers",
    notes:
      "Four-season worsted wool or wool-blend drape; tailored waist with a gentle taper.",
    slotSequence: [
      "darkNeutralAnchor",
      "denimAnchor",
      "leatherPrimary",
      "chinoAnchor",
      "earthAnchor",
    ],
  },
  {
    slotKey: "bottoms-shorts",
    garmentType: "shorts",
    season: "Warm",
    titleSuffix: "Chino Shorts",
    notes:
      "7-inch or 8-inch inseam in breathable organic cotton twill sitting cleanly above the knee.",
    slotSequence: [
      "earthAnchor",
      "chinoAnchor",
      "denimAnchor",
      "darkNeutralAnchor",
    ],
  },
  {
    slotKey: "bottoms-lounge-shorts",
    garmentType: "lounge-shorts",
    season: "Warm",
    titleSuffix: "Lounge Shorts",
    notes:
      "Soft French terry or lightweight cotton-blend drawstring shorts with a relaxed 6-to-7-inch inseam.",
    slotSequence: [
      "darkNeutralAnchor",
      "denimAnchor",
      "chinoAnchor",
      "earthAnchor",
      "midNeutralTop",
      "darkNeutralAnchor",
      "denimAnchor",
    ],
  },
  {
    slotKey: "bottoms-joggers",
    garmentType: "joggers",
    season: "Cold",
    titleSuffix: "Joggers",
    notes:
      "Structured heavyweight French terry with a tailored ankle cuff for travel and off-duty days.",
    slotSequence: [
      "darkNeutralAnchor",
      "denimAnchor",
      "earthAnchor",
      "chinoAnchor",
      "midNeutralTop",
    ],
  },
  {
    slotKey: "shoes-sneakers",
    garmentType: "sneakers",
    season: "Year-Round",
    titleSuffix: "Sneakers",
    notes:
      "Low-profile full-grain leather court sneakers with tonal stitching and minimal branding.",
    slotSequence: ["lightBaseTop", "chinoAnchor"],
  },
  {
    slotKey: "shoes-boots",
    garmentType: "boots",
    season: "Cold",
    titleSuffix: "Boots",
    notes:
      "Goodyear-welted calfskin or suede with a slim rubber lug sole for wet weather.",
    slotSequence: ["leatherPrimary", "leatherSecondary"],
  },
  {
    slotKey: "shoes-loafers",
    garmentType: "loafers",
    season: "Warm",
    titleSuffix: "Loafers",
    notes:
      "Unlined leather or suede loafers suited for sockless summer wear and smart-casual trousers.",
    slotSequence: ["leatherPrimary", "leatherSecondary"],
  },
  {
    slotKey: "shoes-dress-shoes",
    garmentType: "dress-shoes",
    season: "Year-Round",
    titleSuffix: "Dress Shoes",
    notes:
      "Plain-toe full-grain leather derbies that bridge tailored trousers and dark denim.",
    slotSequence: ["leatherPrimary", "leatherSecondary"],
  },
  {
    slotKey: "base-tops-crewneck-tee",
    garmentType: "crewneck-tee",
    season: "Year-Round",
    titleSuffix: "Crewneck Tee",
    notes:
      "180-210gsm combed cotton jersey with a ribbed collar that holds its shape alone or under layers.",
    slotSequence: [
      "lightBaseTop",
      "midNeutralTop",
      "denimAnchor",
      "earthAnchor",
      "coolShirtTop",
      "accentPrimary",
      "layerMid",
      "darkNeutralAnchor",
      "accentSecondary",
    ],
    slotSequenceByAppetite: {
      minimal: [
        "lightBaseTop",
        "midNeutralTop",
        "denimAnchor",
        "earthAnchor",
        "coolShirtTop",
        "darkNeutralAnchor",
        "layerMid",
        "accentPrimary",
      ],
      rich: [
        "lightBaseTop",
        "midNeutralTop",
        "denimAnchor",
        "accentPrimary",
        "layerMid",
        "earthAnchor",
        "coolShirtTop",
        "accentSecondary",
        "darkNeutralAnchor",
        "accentTertiary",
      ],
    },
  },
  {
    slotKey: "base-tops-long-sleeve-tee",
    garmentType: "long-sleeve-tee",
    season: "Cold",
    titleSuffix: "Long-Sleeve Tee",
    notes:
      "Mid-weight interlock cotton with snug ribbed cuffs for easy layering under overshirts or hoodies.",
    slotSequence: [
      "lightBaseTop",
      "midNeutralTop",
      "accentPrimary",
      "coolShirtTop",
      "denimAnchor",
    ],
    slotSequenceByAppetite: {
      minimal: [
        "lightBaseTop",
        "midNeutralTop",
        "coolShirtTop",
        "denimAnchor",
        "earthAnchor",
      ],
      rich: [
        "lightBaseTop",
        "midNeutralTop",
        "accentTertiary",
        "coolShirtTop",
        "accentPrimary",
      ],
    },
  },
  {
    slotKey: "base-tops-henley",
    garmentType: "henley",
    season: "Cold",
    titleSuffix: "Henley",
    notes:
      "Textured cotton-blend thermal knit with a three-button placket for solo or layered wear.",
    slotSequence: ["midNeutralTop", "accentSecondary"],
    slotSequenceByAppetite: {
      minimal: ["midNeutralTop", "denimAnchor"],
      rich: ["accentTertiary", "midNeutralTop"],
    },
  },
  {
    slotKey: "base-tops-ocbd",
    garmentType: "ocbd",
    season: "Year-Round",
    titleSuffix: "Oxford Button-Down",
    notes:
      "Classic basketweave cotton Oxford cloth with a soft collar roll; works tucked or untucked.",
    slotSequence: [
      "lightBaseTop",
      "coolShirtTop",
      "midNeutralTop",
      "layerMid",
      "lightBaseTop",
      "accentSecondary",
      "coolShirtTop",
    ],
  },
  {
    slotKey: "base-tops-flannel",
    garmentType: "flannel",
    season: "Cold",
    titleSuffix: "Flannel Shirt",
    notes:
      "Double-brushed cotton flannel with subtle depth; worn buttoned or open over a tee.",
    slotSequence: ["accentPrimary", "accentSecondary", "layerMid"],
    slotSequenceByAppetite: {
      minimal: ["accentPrimary", "layerMid", "denimAnchor"],
      rich: ["accentPrimary", "accentTertiary", "accentSecondary"],
    },
  },
  {
    slotKey: "base-tops-short-sleeve-shirt",
    garmentType: "short-sleeve-shirt",
    season: "Warm",
    titleSuffix: "Short-Sleeve Shirt",
    notes:
      "Breathable linen-cotton slub weave with a relaxed drape and straight hem.",
    slotSequence: [
      "lightBaseTop",
      "coolShirtTop",
      "accentPrimary",
      "accentSecondary",
    ],
    slotSequenceByAppetite: {
      minimal: ["lightBaseTop", "coolShirtTop", "layerMid"],
      rich: ["coolShirtTop", "accentPrimary", "lightBaseTop", "accentTertiary"],
    },
  },
  {
    slotKey: "base-tops-polo",
    garmentType: "polo",
    season: "Warm",
    titleSuffix: "Polo",
    notes:
      "Open-weave cotton piqué or fine-gauge knit with a structured collar that stays crisp.",
    slotSequence: [
      "accentSecondary",
      "denimAnchor",
      "lightBaseTop",
      "midNeutralTop",
    ],
    slotSequenceByAppetite: {
      minimal: [
        "denimAnchor",
        "lightBaseTop",
        "midNeutralTop",
        "accentPrimary",
      ],
      rich: [
        "accentSecondary",
        "accentTertiary",
        "denimAnchor",
        "lightBaseTop",
      ],
    },
  },
  {
    slotKey: "layers-hoodie",
    garmentType: "hoodie",
    season: "Cold",
    titleSuffix: "Hoodie",
    notes:
      "Mid-to-heavyweight loopback French terry or fleece hoodie (pullover or full-zip) with a clean structured hood.",
    slotSequence: [
      "darkNeutralAnchor",
      "accentPrimary",
      "denimAnchor",
      "earthAnchor",
    ],
    slotSequenceByAppetite: {
      minimal: [
        "darkNeutralAnchor",
        "denimAnchor",
        "earthAnchor",
        "midNeutralTop",
      ],
      rich: [
        "darkNeutralAnchor",
        "accentPrimary",
        "denimAnchor",
        "accentTertiary",
      ],
    },
  },
  {
    slotKey: "layers-sweater",
    garmentType: "sweater",
    season: "Cold",
    titleSuffix: "Sweater",
    notes:
      "Fine 12-gauge extra-fine merino wool; warm without bulk over tees or collared shirts.",
    slotSequence: [
      "accentPrimary",
      "denimAnchor",
      "darkNeutralAnchor",
      "layerMid",
    ],
    slotSequenceByAppetite: {
      minimal: ["layerMid", "denimAnchor", "darkNeutralAnchor", "chinoAnchor"],
      rich: [
        "accentSecondary",
        "accentTertiary",
        "denimAnchor",
        "darkNeutralAnchor",
      ],
    },
  },
  {
    slotKey: "layers-quarter-zip",
    garmentType: "quarter-zip",
    season: "Cold",
    titleSuffix: "Quarter-Zip",
    notes:
      "Mid-weight merino or cotton-cashmere knit with a tonal zipper for smart cold-weather layering.",
    slotSequence: ["accentSecondary", "denimAnchor"],
    slotSequenceByAppetite: {
      minimal: ["darkNeutralAnchor", "denimAnchor"],
      rich: ["accentPrimary", "accentTertiary"],
    },
  },
  {
    slotKey: "layers-cardigan",
    garmentType: "cardigan",
    season: "Cold",
    titleSuffix: "Cardigan",
    notes:
      "Substantial lambswool or cotton-merino knit that doubles as indoor outerwear.",
    slotSequence: ["darkNeutralAnchor", "accentPrimary", "chinoAnchor"],
    slotSequenceByAppetite: {
      minimal: ["darkNeutralAnchor", "denimAnchor", "chinoAnchor"],
      rich: ["accentTertiary", "darkNeutralAnchor", "chinoAnchor"],
    },
  },
  {
    slotKey: "layers-overshirt",
    garmentType: "overshirt",
    season: "Cold",
    titleSuffix: "Overshirt",
    notes:
      "Heavy 9-11oz brushed cotton twill cut slightly boxy to layer cleanly over knitwear.",
    slotSequence: ["denimAnchor", "layerMid", "accentPrimary"],
    slotSequenceByAppetite: {
      minimal: ["denimAnchor", "earthAnchor", "chinoAnchor"],
      rich: ["denimAnchor", "accentTertiary", "earthAnchor"],
    },
  },
  {
    slotKey: "layers-blazer",
    garmentType: "blazer",
    season: "Year-Round",
    titleSuffix: "Blazer",
    notes:
      "Soft-shouldered hopsack wool or cotton-linen blend that dresses up denim or trousers.",
    slotSequence: ["denimAnchor", "darkNeutralAnchor", "chinoAnchor"],
  },
  {
    slotKey: "layers-jacket",
    garmentType: "jacket",
    season: "Year-Round",
    titleSuffix: "Jacket",
    notes:
      "Water-resistant waxed or dry-finish cotton canvas with clean utility pockets.",
    slotSequence: ["earthAnchor", "denimAnchor"],
  },
  {
    slotKey: "layers-coat",
    garmentType: "coat",
    season: "Cold",
    titleSuffix: "Coat",
    notes:
      "Mid-thigh tailored melton wool coat sized to skim comfortably over a blazer or knit.",
    slotSequence: ["darkNeutralAnchor", "denimAnchor", "chinoAnchor"],
  },
  {
    slotKey: "accessories-belt",
    garmentType: "belt",
    season: "Year-Round",
    titleSuffix: "Belt",
    notes:
      "1.25-inch full-grain vegetable-tanned leather strap with a matte brushed buckle.",
    slotSequence: ["leatherPrimary"],
  },
  {
    slotKey: "accessories-watch",
    garmentType: "watch",
    season: "Year-Round",
    titleSuffix: "Watch",
    notes:
      "38mm brushed steel case with a clean dial and interchangeable leather or nylon strap.",
    slotSequence: ["midNeutralTop"],
  },
  {
    slotKey: "accessories-sunglasses",
    garmentType: "sunglasses",
    season: "Warm",
    titleSuffix: "Sunglasses",
    notes:
      "Medium-scale keyhole bridge frame in cured cellulose acetate with polarized lenses.",
    slotSequence: ["darkNeutralAnchor"],
  },
  {
    slotKey: "accessories-bag",
    garmentType: "bag",
    season: "Year-Round",
    titleSuffix: "Bag",
    notes:
      "Heavy 18oz waxed canvas with reinforced leather handles for daily carry or overnight trips.",
    slotSequence: ["denimAnchor"],
  },
];

function getColorSequence(
  template: StarterTemplate,
  paletteId: PaletteId,
  palette: ColorPalette,
  colorAppetite: ColorAppetite,
): readonly [string, ...string[]] {
  const slotMap = PALETTE_SEEDING_SLOTS[paletteId];
  const activeNames = new Set(palette.swatches.map((swatch) => swatch.name));
  const fallbackColor = activeNames.has(slotMap.layerMid)
    ? slotMap.layerMid
    : slotMap.denimAnchor;
  const sequence =
    template.slotSequenceByAppetite?.[colorAppetite] ?? template.slotSequence;
  const deduped: string[] = [];
  const seenSlots = new Set<SemanticColorSlot>();
  const seenColors = new Set<string>();

  for (const slot of sequence) {
    const candidate = slotMap[slot];
    const colorName = activeNames.has(candidate) ? candidate : fallbackColor;
    const isIntentionalSlotRepeat = seenSlots.has(slot);
    seenSlots.add(slot);

    if (deduped[deduped.length - 1] === colorName) {
      continue;
    }
    if (!isIntentionalSlotRepeat && seenColors.has(colorName)) {
      continue;
    }

    deduped.push(colorName);
    seenColors.add(colorName);
  }

  const first = deduped[0];
  if (!first) {
    return [fallbackColor];
  }
  return [first, ...deduped.slice(1)];
}

function resolveSwatch(palette: ColorPalette, colorName: string): ColorSwatch {
  const swatch = palette.swatches.find((entry) => entry.name === colorName);
  if (!swatch) {
    throw new Error(
      `Swatch "${colorName}" is missing from palette "${palette.id}".`,
    );
  }
  return swatch;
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

function pickMissingColors(
  template: StarterTemplate,
  paletteId: PaletteId,
  palette: ColorPalette,
  colorAppetite: ColorAppetite,
  existingItems: readonly WardrobeItem[],
  targetCount: number,
): string[] {
  const neededCount = targetCount - existingItems.length;
  if (neededCount <= 0) {
    return [];
  }

  const colorList = getColorSequence(
    template,
    paletteId,
    palette,
    colorAppetite,
  );
  const remainingByColor = new Map<string, number>();
  for (const item of existingItems) {
    remainingByColor.set(
      item.colorName,
      (remainingByColor.get(item.colorName) ?? 0) + 1,
    );
  }

  const missingColors: string[] = [];
  for (let index = 0; index < targetCount; index += 1) {
    const plannedColor = colorList[index % colorList.length] ?? colorList[0];
    const availableCount = remainingByColor.get(plannedColor) ?? 0;
    if (availableCount > 0) {
      remainingByColor.set(plannedColor, availableCount - 1);
    } else {
      missingColors.push(plannedColor);
    }
  }

  return missingColors.slice(0, neededCount);
}

function buildTemplateItem(
  template: StarterTemplate,
  palette: ColorPalette,
  colorName: string,
  usedIds: Set<string>,
): WardrobeItem {
  const swatch = resolveSwatch(palette, colorName);

  return {
    id: allocateUniqueId(palette.id, template.slotKey, usedIds),
    title: `${swatch.name} ${template.titleSuffix}`,
    category: GARMENT_CATEGORY_BY_TYPE[template.garmentType],
    garmentType: template.garmentType,
    colorName: swatch.name,
    colorHex: swatch.hex,
    season: template.season,
    status: "Need",
    notes: template.notes,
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
): WardrobeItem[] {
  const palette = resolvePalette(paletteId, colorAppetite);
  const counts = computeStarterCounts(routine);
  const items: WardrobeItem[] = [];
  const usedIds = new Set<string>();

  for (const template of STARTER_TEMPLATES) {
    const count = counts[template.garmentType];
    if (count <= 0) {
      continue;
    }

    const colorList = getColorSequence(
      template,
      paletteId,
      palette,
      colorAppetite,
    );
    for (let index = 0; index < count; index += 1) {
      const colorName = colorList[index % colorList.length] ?? colorList[0];
      items.push(buildTemplateItem(template, palette, colorName, usedIds));
    }
  }

  return items;
}

export interface RoutineSyncPlan {
  readonly toAdd: readonly WardrobeItem[];
  readonly toRemoveIds: readonly string[];
  readonly protectedSurplusCount: number;
  readonly nextItems: WardrobeItem[];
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
): RoutineSyncPlan {
  const palette = resolvePalette(paletteId, colorAppetite);
  const targetCounts = computeStarterCounts(routine);
  const usedIds = new Set(currentItems.map((item) => item.id));
  const templateByType = new Map(
    STARTER_TEMPLATES.map((template) => [template.garmentType, template]),
  );
  const pooledTypes = new Set<GarmentType>(
    GARMENT_POOLS.flatMap((pool) => pool.types),
  );
  const toAdd: WardrobeItem[] = [];
  const toRemoveIds: string[] = [];
  let protectedSurplusCount = 0;

  for (const template of STARTER_TEMPLATES) {
    if (pooledTypes.has(template.garmentType)) {
      continue;
    }

    const target = targetCounts[template.garmentType];
    const existing = currentItems.filter(
      (item) => item.garmentType === template.garmentType,
    );

    if (existing.length < target) {
      const missingColors = pickMissingColors(
        template,
        paletteId,
        palette,
        colorAppetite,
        existing,
        target,
      );
      for (const colorName of missingColors) {
        toAdd.push(buildTemplateItem(template, palette, colorName, usedIds));
      }
    } else if (existing.length > target) {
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

  for (const pool of GARMENT_POOLS) {
    const poolTypeSet = new Set<GarmentType>(pool.types);
    let poolTarget = 0;
    for (const type of pool.types) {
      poolTarget += targetCounts[type];
    }

    const poolExisting = currentItems.filter((item) =>
      poolTypeSet.has(item.garmentType),
    );

    if (poolExisting.length < poolTarget) {
      const existingByType = new Map<GarmentType, WardrobeItem[]>();
      for (const type of pool.types) {
        existingByType.set(type, []);
      }
      for (const item of poolExisting) {
        existingByType.get(item.garmentType)?.push(item);
      }

      const missingCount = poolTarget - poolExisting.length;
      for (let step = 0; step < missingCount; step += 1) {
        let chosenType = pool.types[0];
        let minCount = Number.MAX_SAFE_INTEGER;
        for (const type of pool.types) {
          const count = existingByType.get(type)?.length ?? 0;
          if (count < minCount) {
            minCount = count;
            chosenType = type;
          }
        }
        if (!chosenType) continue;
        const template = templateByType.get(chosenType);
        if (!template) continue;

        const existingOfType = existingByType.get(chosenType) ?? [];
        const missingColors = pickMissingColors(
          template,
          paletteId,
          palette,
          colorAppetite,
          existingOfType,
          existingOfType.length + 1,
        );
        const colorName =
          missingColors[0] ??
          getColorSequence(template, paletteId, palette, colorAppetite)[0];
        const newItem = buildTemplateItem(
          template,
          palette,
          colorName,
          usedIds,
        );
        toAdd.push(newItem);
        existingOfType.push(newItem);
        existingByType.set(chosenType, existingOfType);
      }
    } else if (poolExisting.length > poolTarget) {
      let remainingToRemove = poolExisting.length - poolTarget;
      for (
        let typeIdx = pool.types.length - 1;
        typeIdx >= 0 && remainingToRemove > 0;
        typeIdx -= 1
      ) {
        const type = pool.types[typeIdx];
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
  const nextItems = [
    ...currentItems.filter((item) => !removeSet.has(item.id)),
    ...toAdd,
  ];

  return { toAdd, toRemoveIds, protectedSurplusCount, nextItems };
}
