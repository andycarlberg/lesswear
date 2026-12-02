import {
  computeStarterCounts,
  DEFAULT_STARTER_ROUTINE,
  GARMENT_POOLS,
} from "../lib/scheduleSizing";
import {
  type ColorPalette,
  type ColorSwatch,
  GARMENT_CATEGORY_BY_TYPE,
  type GarmentType,
  type PaletteId,
  type Season,
  type StarterRoutine,
  type WardrobeItem,
} from "../types/wardrobe";
import { getPalette } from "./palettes";

interface StarterTemplate {
  readonly slotKey: string;
  readonly garmentType: GarmentType;
  readonly season: Season;
  readonly titleSuffix: string;
  readonly notes: string;
  readonly colorSequence: Readonly<
    Record<PaletteId, readonly [string, ...string[]]>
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
    colorSequence: {
      "cool-neutral": ["Navy", "Charcoal", "Stone"],
      "warm-earth": ["Dark Indigo", "Chocolate Brown", "Khaki"],
      "high-contrast": ["Navy", "Black", "Charcoal"],
      monochrome: ["Navy", "Charcoal", "Black"],
    },
  },
  {
    slotKey: "bottoms-chinos",
    garmentType: "chinos",
    season: "Year-Round",
    titleSuffix: "Chinos",
    notes:
      "Brushed cotton twill with light stretch; hemmed with minimal break for casual or smart wear.",
    colorSequence: {
      "cool-neutral": ["Stone", "Navy", "Olive", "Charcoal"],
      "warm-earth": ["Khaki", "Olive", "Dark Indigo", "Chocolate Brown"],
      "high-contrast": ["Charcoal", "Navy", "Light Gray", "Black"],
      monochrome: ["Stone", "Charcoal", "Navy", "Black"],
    },
  },
  {
    slotKey: "bottoms-trousers",
    garmentType: "trousers",
    season: "Year-Round",
    titleSuffix: "Trousers",
    notes:
      "Four-season worsted wool or wool-blend drape; tailored waist with a gentle taper.",
    colorSequence: {
      "cool-neutral": ["Charcoal", "Navy", "Dark Brown", "Stone"],
      "warm-earth": ["Chocolate Brown", "Khaki", "Olive", "Dark Indigo"],
      "high-contrast": ["Black", "Charcoal", "Navy", "Light Gray"],
      monochrome: ["Charcoal", "Black", "Navy", "Stone"],
    },
  },
  {
    slotKey: "bottoms-shorts",
    garmentType: "shorts",
    season: "Warm",
    titleSuffix: "Chino Shorts",
    notes:
      "7-inch or 8-inch inseam in breathable organic cotton twill sitting cleanly above the knee.",
    colorSequence: {
      "cool-neutral": ["Olive", "Stone", "Navy", "Charcoal"],
      "warm-earth": ["Khaki", "Olive", "Dark Indigo", "Chocolate Brown"],
      "high-contrast": ["Navy", "Charcoal", "Light Gray", "Black"],
      monochrome: ["Stone", "Navy", "Charcoal", "Olive"],
    },
  },
  {
    slotKey: "bottoms-lounge-shorts",
    garmentType: "lounge-shorts",
    season: "Warm",
    titleSuffix: "Lounge Shorts",
    notes:
      "Soft French terry or lightweight cotton-blend drawstring shorts with a relaxed 6-to-7-inch inseam.",
    colorSequence: {
      "cool-neutral": [
        "Charcoal",
        "Navy",
        "Stone",
        "Olive",
        "Charcoal",
        "Pine Green",
        "Navy",
      ],
      "warm-earth": [
        "Olive",
        "Khaki",
        "Chocolate Brown",
        "Dark Indigo",
        "Olive",
        "Forest Green",
        "Khaki",
      ],
      "high-contrast": [
        "Charcoal",
        "Black",
        "Light Gray",
        "Navy",
        "Charcoal",
        "Black",
        "Light Gray",
      ],
      monochrome: [
        "Charcoal",
        "Light Gray",
        "Black",
        "Olive",
        "Charcoal",
        "Stone",
        "Navy",
      ],
    },
  },
  {
    slotKey: "bottoms-joggers",
    garmentType: "joggers",
    season: "Cold",
    titleSuffix: "Joggers",
    notes:
      "Structured heavyweight French terry with a tailored ankle cuff for travel and off-duty days.",
    colorSequence: {
      "cool-neutral": ["Charcoal", "Navy", "Olive", "Charcoal"],
      "warm-earth": ["Olive", "Chocolate Brown", "Dark Indigo", "Khaki"],
      "high-contrast": ["Charcoal", "Black", "Navy", "Light Gray"],
      monochrome: ["Charcoal", "Black", "Light Gray", "Navy"],
    },
  },
  {
    slotKey: "shoes-sneakers",
    garmentType: "sneakers",
    season: "Year-Round",
    titleSuffix: "Sneakers",
    notes:
      "Low-profile full-grain leather court sneakers with tonal stitching and minimal branding.",
    colorSequence: {
      "cool-neutral": ["Soft White", "Stone"],
      "warm-earth": ["Cream", "Chocolate Brown"],
      "high-contrast": ["Crisp White", "Black"],
      monochrome: ["White", "Black"],
    },
  },
  {
    slotKey: "shoes-boots",
    garmentType: "boots",
    season: "Cold",
    titleSuffix: "Boots",
    notes:
      "Goodyear-welted calfskin or suede with a slim rubber lug sole for wet weather.",
    colorSequence: {
      "cool-neutral": ["Dark Brown", "Charcoal"],
      "warm-earth": ["Chocolate Brown", "Khaki"],
      "high-contrast": ["Black", "Charcoal"],
      monochrome: ["Black", "Charcoal"],
    },
  },
  {
    slotKey: "shoes-loafers",
    garmentType: "loafers",
    season: "Warm",
    titleSuffix: "Loafers",
    notes:
      "Unlined leather or suede loafers suited for sockless summer wear and smart-casual trousers.",
    colorSequence: {
      "cool-neutral": ["Dark Brown", "Burgundy"],
      "warm-earth": ["Chocolate Brown", "Khaki"],
      "high-contrast": ["Black", "Burgundy"],
      monochrome: ["Black", "Charcoal"],
    },
  },
  {
    slotKey: "shoes-dress-shoes",
    garmentType: "dress-shoes",
    season: "Year-Round",
    titleSuffix: "Dress Shoes",
    notes:
      "Plain-toe full-grain leather derbies that bridge tailored trousers and dark denim.",
    colorSequence: {
      "cool-neutral": ["Dark Brown", "Charcoal"],
      "warm-earth": ["Chocolate Brown", "Khaki"],
      "high-contrast": ["Black", "Burgundy"],
      monochrome: ["Black", "Charcoal"],
    },
  },
  {
    slotKey: "base-tops-crewneck-tee",
    garmentType: "crewneck-tee",
    season: "Year-Round",
    titleSuffix: "Crewneck Tee",
    notes:
      "180-210gsm combed cotton jersey with a ribbed collar that holds its shape alone or under layers.",
    colorSequence: {
      "cool-neutral": [
        "Soft White",
        "Stone",
        "Navy",
        "Olive",
        "Soft White",
        "Light Blue",
        "Charcoal",
        "Pine Green",
      ],
      "warm-earth": [
        "Cream",
        "Khaki",
        "Olive",
        "Chambray Blue",
        "Cream",
        "Dark Indigo",
        "Forest Green",
        "Terracotta",
      ],
      "high-contrast": [
        "Crisp White",
        "Light Gray",
        "Black",
        "Light Blue",
        "Crisp White",
        "Navy",
        "Cobalt",
        "Emerald",
      ],
      monochrome: [
        "White",
        "Light Gray",
        "Charcoal",
        "Olive",
        "White",
        "Black",
        "Stone",
        "Navy",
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
    colorSequence: {
      "cool-neutral": ["Soft White", "Stone", "Light Blue", "Navy"],
      "warm-earth": ["Cream", "Khaki", "Forest Green", "Chambray Blue"],
      "high-contrast": ["Light Gray", "Crisp White", "Navy", "Black"],
      monochrome: ["Light Gray", "White", "Charcoal", "Stone"],
    },
  },
  {
    slotKey: "base-tops-henley",
    garmentType: "henley",
    season: "Cold",
    titleSuffix: "Henley",
    notes:
      "Textured cotton-blend thermal knit with a three-button placket for solo or layered wear.",
    colorSequence: {
      "cool-neutral": ["Stone", "Navy"],
      "warm-earth": ["Cream", "Forest Green"],
      "high-contrast": ["Light Gray", "Charcoal"],
      monochrome: ["Light Gray", "Charcoal"],
    },
  },
  {
    slotKey: "base-tops-ocbd",
    garmentType: "ocbd",
    season: "Year-Round",
    titleSuffix: "Oxford Button-Down",
    notes:
      "Classic basketweave cotton Oxford cloth with a soft collar roll; works tucked or untucked.",
    colorSequence: {
      "cool-neutral": [
        "Soft White",
        "Light Blue",
        "Stone",
        "Pine Green",
        "Soft White",
        "Dusty Teal",
        "Light Blue",
      ],
      "warm-earth": [
        "Cream",
        "Chambray Blue",
        "Khaki",
        "Forest Green",
        "Cream",
        "Olive",
        "Chambray Blue",
      ],
      "high-contrast": [
        "Crisp White",
        "Light Blue",
        "Light Gray",
        "Cobalt",
        "Crisp White",
        "Navy",
        "Light Blue",
      ],
      monochrome: [
        "White",
        "Light Gray",
        "Stone",
        "Navy",
        "White",
        "Charcoal",
        "Light Gray",
      ],
    },
  },
  {
    slotKey: "base-tops-flannel",
    garmentType: "flannel",
    season: "Cold",
    titleSuffix: "Flannel Shirt",
    notes:
      "Double-brushed cotton flannel with subtle depth; worn buttoned or open over a tee.",
    colorSequence: {
      "cool-neutral": ["Burgundy", "Pine Green", "Navy"],
      "warm-earth": ["Rust", "Forest Green", "Olive"],
      "high-contrast": ["Burgundy", "Navy", "Charcoal"],
      monochrome: ["Olive", "Charcoal", "Navy"],
    },
  },
  {
    slotKey: "base-tops-short-sleeve-shirt",
    garmentType: "short-sleeve-shirt",
    season: "Warm",
    titleSuffix: "Short-Sleeve Shirt",
    notes:
      "Breathable linen-cotton slub weave with a relaxed drape and straight hem.",
    colorSequence: {
      "cool-neutral": ["Soft White", "Pine Green", "Light Blue", "Dusty Teal"],
      "warm-earth": ["Cream", "Terracotta", "Chambray Blue", "Olive"],
      "high-contrast": ["Crisp White", "Light Blue", "Cobalt", "Emerald"],
      monochrome: ["White", "Stone", "Light Gray", "Olive"],
    },
  },
  {
    slotKey: "base-tops-polo",
    garmentType: "polo",
    season: "Warm",
    titleSuffix: "Polo",
    notes:
      "Open-weave cotton piqué or fine-gauge knit with a structured collar that stays crisp.",
    colorSequence: {
      "cool-neutral": ["Dusty Teal", "Navy", "Soft White", "Stone"],
      "warm-earth": ["Forest Green", "Cream", "Chambray Blue", "Khaki"],
      "high-contrast": ["Cobalt", "Navy", "Crisp White", "Emerald"],
      monochrome: ["Navy", "White", "Charcoal", "Stone"],
    },
  },
  {
    slotKey: "layers-hoodie",
    garmentType: "hoodie",
    season: "Cold",
    titleSuffix: "Hoodie",
    notes:
      "Mid-to-heavyweight loopback French terry or fleece hoodie (pullover or full-zip) with a clean structured hood.",
    colorSequence: {
      "cool-neutral": ["Charcoal", "Navy", "Olive"],
      "warm-earth": ["Olive", "Chocolate Brown", "Khaki"],
      "high-contrast": ["Charcoal", "Black", "Light Gray"],
      monochrome: ["Charcoal", "Light Gray", "Black"],
    },
  },
  {
    slotKey: "layers-sweater",
    garmentType: "sweater",
    season: "Cold",
    titleSuffix: "Sweater",
    notes:
      "Fine 12-gauge extra-fine merino wool; warm without bulk over tees or collared shirts.",
    colorSequence: {
      "cool-neutral": ["Pine Green", "Navy", "Charcoal"],
      "warm-earth": ["Mustard", "Forest Green", "Chocolate Brown"],
      "high-contrast": ["Emerald", "Charcoal", "Navy"],
      monochrome: ["Charcoal", "Navy", "Black"],
    },
  },
  {
    slotKey: "layers-quarter-zip",
    garmentType: "quarter-zip",
    season: "Cold",
    titleSuffix: "Quarter-Zip",
    notes:
      "Mid-weight merino or cotton-cashmere knit with a tonal zipper for smart cold-weather layering.",
    colorSequence: {
      "cool-neutral": ["Burgundy", "Navy"],
      "warm-earth": ["Terracotta", "Dark Indigo"],
      "high-contrast": ["Navy", "Charcoal"],
      monochrome: ["Navy", "Charcoal"],
    },
  },
  {
    slotKey: "layers-cardigan",
    garmentType: "cardigan",
    season: "Cold",
    titleSuffix: "Cardigan",
    notes:
      "Substantial lambswool or cotton-merino knit that doubles as indoor outerwear.",
    colorSequence: {
      "cool-neutral": ["Charcoal", "Navy"],
      "warm-earth": ["Chocolate Brown", "Olive"],
      "high-contrast": ["Charcoal", "Black"],
      monochrome: ["Charcoal", "Black"],
    },
  },
  {
    slotKey: "layers-overshirt",
    garmentType: "overshirt",
    season: "Cold",
    titleSuffix: "Overshirt",
    notes:
      "Heavy 9-11oz brushed cotton twill cut slightly boxy to layer cleanly over knitwear.",
    colorSequence: {
      "cool-neutral": ["Olive", "Navy"],
      "warm-earth": ["Olive", "Chocolate Brown"],
      "high-contrast": ["Navy", "Charcoal"],
      monochrome: ["Olive", "Charcoal"],
    },
  },
  {
    slotKey: "layers-blazer",
    garmentType: "blazer",
    season: "Year-Round",
    titleSuffix: "Blazer",
    notes:
      "Soft-shouldered hopsack wool or cotton-linen blend that dresses up denim or trousers.",
    colorSequence: {
      "cool-neutral": ["Navy", "Charcoal"],
      "warm-earth": ["Dark Indigo", "Chocolate Brown"],
      "high-contrast": ["Navy", "Charcoal"],
      monochrome: ["Navy", "Charcoal"],
    },
  },
  {
    slotKey: "layers-jacket",
    garmentType: "jacket",
    season: "Year-Round",
    titleSuffix: "Jacket",
    notes:
      "Water-resistant waxed or dry-finish cotton canvas with clean utility pockets.",
    colorSequence: {
      "cool-neutral": ["Olive", "Navy"],
      "warm-earth": ["Olive", "Chocolate Brown"],
      "high-contrast": ["Black", "Navy"],
      monochrome: ["Charcoal", "Black"],
    },
  },
  {
    slotKey: "layers-coat",
    garmentType: "coat",
    season: "Cold",
    titleSuffix: "Coat",
    notes:
      "Mid-thigh tailored melton wool coat sized to skim comfortably over a blazer or knit.",
    colorSequence: {
      "cool-neutral": ["Charcoal", "Navy"],
      "warm-earth": ["Chocolate Brown", "Dark Indigo"],
      "high-contrast": ["Navy", "Black"],
      monochrome: ["Black", "Charcoal"],
    },
  },
  {
    slotKey: "accessories-belt",
    garmentType: "belt",
    season: "Year-Round",
    titleSuffix: "Belt",
    notes:
      "1.25-inch full-grain vegetable-tanned leather strap with a matte brushed buckle.",
    colorSequence: {
      "cool-neutral": ["Dark Brown"],
      "warm-earth": ["Chocolate Brown"],
      "high-contrast": ["Black"],
      monochrome: ["Black"],
    },
  },
  {
    slotKey: "accessories-watch",
    garmentType: "watch",
    season: "Year-Round",
    titleSuffix: "Watch",
    notes:
      "38mm brushed steel case with a clean dial and interchangeable leather or nylon strap.",
    colorSequence: {
      "cool-neutral": ["Stone"],
      "warm-earth": ["Khaki"],
      "high-contrast": ["Light Gray"],
      monochrome: ["Light Gray"],
    },
  },
  {
    slotKey: "accessories-sunglasses",
    garmentType: "sunglasses",
    season: "Warm",
    titleSuffix: "Sunglasses",
    notes:
      "Medium-scale keyhole bridge frame in cured cellulose acetate with polarized lenses.",
    colorSequence: {
      "cool-neutral": ["Charcoal"],
      "warm-earth": ["Chocolate Brown"],
      "high-contrast": ["Black"],
      monochrome: ["Black"],
    },
  },
  {
    slotKey: "accessories-bag",
    garmentType: "bag",
    season: "Year-Round",
    titleSuffix: "Bag",
    notes:
      "Heavy 18oz waxed canvas with reinforced leather handles for daily carry or overnight trips.",
    colorSequence: {
      "cool-neutral": ["Navy"],
      "warm-earth": ["Olive"],
      "high-contrast": ["Navy"],
      monochrome: ["Charcoal"],
    },
  },
];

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
  existingItems: readonly WardrobeItem[],
  targetCount: number,
): string[] {
  const neededCount = targetCount - existingItems.length;
  if (neededCount <= 0) {
    return [];
  }

  const colorList = template.colorSequence[paletteId];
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
): WardrobeItem[] {
  const palette = getPalette(paletteId);
  const counts = computeStarterCounts(routine);
  const items: WardrobeItem[] = [];
  const usedIds = new Set<string>();

  for (const template of STARTER_TEMPLATES) {
    const count = counts[template.garmentType];
    if (count <= 0) {
      continue;
    }

    const colorList = template.colorSequence[paletteId];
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
): RoutineSyncPlan {
  const palette = getPalette(paletteId);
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
          existingOfType,
          existingOfType.length + 1,
        );
        const colorName =
          missingColors[0] ?? template.colorSequence[paletteId][0];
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
