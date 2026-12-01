import {
  type ColorPalette,
  type ColorSwatch,
  GARMENT_CATEGORY_BY_TYPE,
  type GarmentType,
  type PaletteId,
  type Season,
  type WardrobeItem,
} from "../types/wardrobe";
import { getPalette } from "./palettes";

interface StarterSlot {
  readonly slotId: string;
  readonly garmentType: GarmentType;
  readonly season: Season;
  readonly titleSuffix: string;
  readonly notes: string;
  readonly colors: Readonly<Record<PaletteId, string>>;
}

const STARTER_SLOTS: readonly StarterSlot[] = [
  {
    slotId: "bottoms-jeans",
    garmentType: "jeans",
    season: "Year-Round",
    titleSuffix: "Straight-Fit Jeans",
    notes:
      "Mid-weight 12-13oz cotton denim with a clean straight leg and no distressing.",
    colors: {
      "cool-neutral": "Dark Indigo",
      "warm-earth": "Dark Indigo",
      "high-contrast": "Raw Indigo",
      monochrome: "Navy",
    },
  },
  {
    slotId: "bottoms-chinos",
    garmentType: "chinos",
    season: "Year-Round",
    titleSuffix: "Slim Chinos",
    notes:
      "Brushed cotton twill with light stretch; hemmed with minimal break for casual or smart wear.",
    colors: {
      "cool-neutral": "Cool Stone",
      "warm-earth": "Warm Khaki",
      "high-contrast": "Charcoal",
      monochrome: "Mid-Gray",
    },
  },
  {
    slotId: "bottoms-trousers",
    garmentType: "trousers",
    season: "Year-Round",
    titleSuffix: "Tailored Wool Trousers",
    notes:
      "Four-season worsted wool or wool-blend drape; tailored waist with a gentle taper.",
    colors: {
      "cool-neutral": "Charcoal",
      "warm-earth": "Warm Charcoal",
      "high-contrast": "Black",
      monochrome: "Charcoal",
    },
  },
  {
    slotId: "bottoms-shorts",
    garmentType: "shorts",
    season: "Warm",
    titleSuffix: "Chino Shorts",
    notes:
      "7-inch or 8-inch inseam in breathable organic cotton twill sitting cleanly above the knee.",
    colors: {
      "cool-neutral": "Cool Olive",
      "warm-earth": "Olive",
      "high-contrast": "Dark Navy",
      monochrome: "Stone",
    },
  },
  {
    slotId: "bottoms-joggers",
    garmentType: "joggers",
    season: "Cold",
    titleSuffix: "Knit Joggers",
    notes:
      "Structured heavyweight French terry with a tailored ankle cuff for travel and off-duty days.",
    colors: {
      "cool-neutral": "Midnight Navy",
      "warm-earth": "Warm Charcoal",
      "high-contrast": "Charcoal",
      monochrome: "Charcoal",
    },
  },
  {
    slotId: "shoes-sneakers",
    garmentType: "sneakers",
    season: "Year-Round",
    titleSuffix: "Leather Sneakers",
    notes:
      "Low-profile full-grain leather court sneakers with tonal stitching and minimal branding.",
    colors: {
      "cool-neutral": "Soft White",
      "warm-earth": "Cream/Ecru",
      "high-contrast": "Crisp White",
      monochrome: "White",
    },
  },
  {
    slotId: "shoes-boots",
    garmentType: "boots",
    season: "Cold",
    titleSuffix: "Chelsea Boots",
    notes:
      "Goodyear-welted calfskin or suede with a slim rubber lug sole for wet weather.",
    colors: {
      "cool-neutral": "Dark Brown Leather",
      "warm-earth": "Chocolate Brown",
      "high-contrast": "Black",
      monochrome: "Black",
    },
  },
  {
    slotId: "shoes-loafers",
    garmentType: "loafers",
    season: "Warm",
    titleSuffix: "Penny Loafers",
    notes:
      "Unlined leather or suede loafers suited for sockless summer wear and smart-casual trousers.",
    colors: {
      "cool-neutral": "Dark Brown Leather",
      "warm-earth": "Chocolate Brown",
      "high-contrast": "Black",
      monochrome: "Black",
    },
  },
  {
    slotId: "shoes-dress-shoes",
    garmentType: "dress-shoes",
    season: "Year-Round",
    titleSuffix: "Derby Dress Shoes",
    notes:
      "Plain-toe full-grain leather derbies that bridge tailored trousers and dark denim.",
    colors: {
      "cool-neutral": "Dark Brown Leather",
      "warm-earth": "Chocolate Brown",
      "high-contrast": "Black",
      monochrome: "Black",
    },
  },
  {
    slotId: "base-tops-crewneck-tee-light",
    garmentType: "crewneck-tee",
    season: "Year-Round",
    titleSuffix: "Crewneck Tee",
    notes:
      "180-210gsm combed cotton jersey with a ribbed collar that holds its shape under layers.",
    colors: {
      "cool-neutral": "Soft White",
      "warm-earth": "Cream/Ecru",
      "high-contrast": "Crisp White",
      monochrome: "White",
    },
  },
  {
    slotId: "base-tops-crewneck-tee-mid",
    garmentType: "crewneck-tee",
    season: "Year-Round",
    titleSuffix: "Crewneck Tee",
    notes:
      "Relaxed everyday cotton jersey; hits mid-fly without clinging or boxy excess.",
    colors: {
      "cool-neutral": "Dove Gray",
      "warm-earth": "Oatmeal",
      "high-contrast": "Mid-Gray",
      monochrome: "Heather Gray",
    },
  },
  {
    slotId: "base-tops-long-sleeve-tee",
    garmentType: "long-sleeve-tee",
    season: "Cold",
    titleSuffix: "Long-Sleeve Tee",
    notes:
      "Mid-weight interlock cotton with snug ribbed cuffs for easy layering under overshirts.",
    colors: {
      "cool-neutral": "Slate Blue",
      "warm-earth": "Oatmeal",
      "high-contrast": "Slate",
      monochrome: "Slate",
    },
  },
  {
    slotId: "base-tops-henley",
    garmentType: "henley",
    season: "Cold",
    titleSuffix: "Waffle Henley",
    notes:
      "Textured cotton-blend thermal knit with a three-button placket for solo or layered wear.",
    colors: {
      "cool-neutral": "Dove Gray",
      "warm-earth": "Forest Green",
      "high-contrast": "Mid-Gray",
      monochrome: "Heather Gray",
    },
  },
  {
    slotId: "base-tops-ocbd",
    garmentType: "ocbd",
    season: "Year-Round",
    titleSuffix: "Oxford Button-Down",
    notes:
      "Classic basketweave cotton Oxford cloth with a soft collar roll; works tucked or untucked.",
    colors: {
      "cool-neutral": "Light Blue",
      "warm-earth": "Chambray",
      "high-contrast": "Light Blue",
      monochrome: "White",
    },
  },
  {
    slotId: "base-tops-flannel",
    garmentType: "flannel",
    season: "Cold",
    titleSuffix: "Brushed Flannel Shirt",
    notes:
      "Double-brushed cotton flannel with subtle depth; worn buttoned or open over a tee.",
    colors: {
      "cool-neutral": "Cool Burgundy",
      "warm-earth": "Rust",
      "high-contrast": "Burgundy",
      monochrome: "Muted Olive",
    },
  },
  {
    slotId: "base-tops-short-sleeve-shirt",
    garmentType: "short-sleeve-shirt",
    season: "Warm",
    titleSuffix: "Camp-Collar Shirt",
    notes:
      "Breathable linen-cotton slub weave with a relaxed drape and straight hem.",
    colors: {
      "cool-neutral": "Sage",
      "warm-earth": "Terracotta",
      "high-contrast": "Light Blue",
      monochrome: "Stone",
    },
  },
  {
    slotId: "base-tops-polo",
    garmentType: "polo",
    season: "Warm",
    titleSuffix: "Knit Polo",
    notes:
      "Open-weave cotton piqué or fine-gauge knit with a structured collar that stays crisp.",
    colors: {
      "cool-neutral": "Dusty Teal",
      "warm-earth": "Forest Green",
      "high-contrast": "Cobalt",
      monochrome: "Deep Navy",
    },
  },
  {
    slotId: "layers-sweater",
    garmentType: "sweater",
    season: "Cold",
    titleSuffix: "Merino Crewneck Sweater",
    notes:
      "Fine 12-gauge extra-fine merino wool; warm without bulk over tees or collared shirts.",
    colors: {
      "cool-neutral": "Pine Green",
      "warm-earth": "Mustard",
      "high-contrast": "Emerald",
      monochrome: "Slate",
    },
  },
  {
    slotId: "layers-quarter-zip",
    garmentType: "quarter-zip",
    season: "Cold",
    titleSuffix: "Knit Quarter-Zip",
    notes:
      "Mid-weight merino or cotton-cashmere knit with a tonal zipper for smart cold-weather layering.",
    colors: {
      "cool-neutral": "Muted Plum",
      "warm-earth": "Warm Burgundy",
      "high-contrast": "Slate",
      monochrome: "Deep Navy",
    },
  },
  {
    slotId: "layers-cardigan",
    garmentType: "cardigan",
    season: "Cold",
    titleSuffix: "Shawl Cardigan",
    notes:
      "Substantial lambswool or cotton-merino knit that doubles as indoor outerwear.",
    colors: {
      "cool-neutral": "Charcoal",
      "warm-earth": "Warm Charcoal",
      "high-contrast": "Charcoal",
      monochrome: "Charcoal",
    },
  },
  {
    slotId: "layers-overshirt",
    garmentType: "overshirt",
    season: "Cold",
    titleSuffix: "Twill Overshirt",
    notes:
      "Heavy 9-11oz brushed cotton twill cut slightly boxy to layer cleanly over knitwear.",
    colors: {
      "cool-neutral": "Cool Olive",
      "warm-earth": "Olive",
      "high-contrast": "Dark Navy",
      monochrome: "Muted Olive",
    },
  },
  {
    slotId: "layers-blazer",
    garmentType: "blazer",
    season: "Year-Round",
    titleSuffix: "Unstructured Blazer",
    notes:
      "Soft-shouldered hopsack wool or cotton-linen blend that dresses up denim or trousers.",
    colors: {
      "cool-neutral": "Midnight Navy",
      "warm-earth": "Dark Indigo",
      "high-contrast": "Dark Navy",
      monochrome: "Navy",
    },
  },
  {
    slotId: "layers-jacket",
    garmentType: "jacket",
    season: "Year-Round",
    titleSuffix: "Field Jacket",
    notes:
      "Water-resistant waxed or dry-finish cotton canvas with clean utility pockets.",
    colors: {
      "cool-neutral": "Cool Olive",
      "warm-earth": "Olive",
      "high-contrast": "Black",
      monochrome: "Charcoal",
    },
  },
  {
    slotId: "layers-coat",
    garmentType: "coat",
    season: "Cold",
    titleSuffix: "Wool Overcoat",
    notes:
      "Mid-thigh tailored melton wool coat sized to skim comfortably over a blazer or knit.",
    colors: {
      "cool-neutral": "Charcoal",
      "warm-earth": "Chocolate Brown",
      "high-contrast": "Dark Navy",
      monochrome: "Black",
    },
  },
  {
    slotId: "accessories-belt",
    garmentType: "belt",
    season: "Year-Round",
    titleSuffix: "Dress Belt",
    notes:
      "1.25-inch full-grain vegetable-tanned leather strap with a matte brushed buckle.",
    colors: {
      "cool-neutral": "Dark Brown Leather",
      "warm-earth": "Chocolate Brown",
      "high-contrast": "Black",
      monochrome: "Black",
    },
  },
  {
    slotId: "accessories-watch",
    garmentType: "watch",
    season: "Year-Round",
    titleSuffix: "Minimalist Watch",
    notes:
      "38mm brushed steel case with a clean dial and interchangeable leather or nylon strap.",
    colors: {
      "cool-neutral": "Cool Stone",
      "warm-earth": "Warm Charcoal",
      "high-contrast": "Mid-Gray",
      monochrome: "Mid-Gray",
    },
  },
  {
    slotId: "accessories-sunglasses",
    garmentType: "sunglasses",
    season: "Warm",
    titleSuffix: "Acetate Sunglasses",
    notes:
      "Medium-scale keyhole bridge frame in cured cellulose acetate with polarized lenses.",
    colors: {
      "cool-neutral": "Charcoal",
      "warm-earth": "Chocolate Brown",
      "high-contrast": "Black",
      monochrome: "Black",
    },
  },
  {
    slotId: "accessories-bag",
    garmentType: "bag",
    season: "Year-Round",
    titleSuffix: "Weekender Tote",
    notes:
      "Heavy 18oz waxed canvas with reinforced leather handles for daily carry or overnight trips.",
    colors: {
      "cool-neutral": "Midnight Navy",
      "warm-earth": "Olive",
      "high-contrast": "Dark Navy",
      monochrome: "Charcoal",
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

export function buildStarterCapsule(paletteId: PaletteId): WardrobeItem[] {
  const palette = getPalette(paletteId);

  return STARTER_SLOTS.map((slot) => {
    const targetColorName = slot.colors[paletteId];
    const swatch = resolveSwatch(palette, targetColorName);

    return {
      id: `starter-${palette.id}-${slot.slotId}`,
      title: `${swatch.name} ${slot.titleSuffix}`,
      category: GARMENT_CATEGORY_BY_TYPE[slot.garmentType],
      garmentType: slot.garmentType,
      colorName: swatch.name,
      colorHex: swatch.hex,
      season: slot.season,
      status: "Need",
      notes: slot.notes,
    };
  });
}
