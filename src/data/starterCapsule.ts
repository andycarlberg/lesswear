import {
  computeScheduleDemand,
  computeStarterCounts,
} from "../lib/scheduleSizing";
import {
  allocateWardrobeColors,
  type CoachSlotRequest,
  getCoachGarmentRotation,
  planCoachNeedColors,
} from "../lib/styleCoach";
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
} from "../types/wardrobe";
import {
  type CoachPoolSpec,
  getActiveCoachPools,
  getGarmentPoolId,
  MAX_VIVID_ITEMS,
  selectCoachSilhouettes,
  VIVID_ELIGIBLE_GARMENT_TYPES,
} from "./garmentCoaching";
import {
  FINISH_ORDER_BY_GARMENT_TYPE,
  getSwatchFinishAffinities,
  type MaterialFinish,
} from "./garmentMaterials";
import { DEFAULT_COLOR_APPETITE, resolvePalette } from "./palettes";
import { DEFAULT_STARTER_ROUTINE } from "./routineOptions";

export { MAX_VIVID_ITEMS, VIVID_ELIGIBLE_GARMENT_TYPES };

export interface StarterTemplate {
  readonly slotKey: string;
  readonly garmentType: GarmentType;
  readonly season: Season;
  readonly titleSuffix: string;
  readonly notes: string;
  /**
   * Issue #66: finish-specific note copy for footwear templates. The seeded
   * note resolves from the (garmentType, material/finish) pair — the chosen
   * color's dominant finish that also appears in the type's finish order
   * picks the variant, and `notes` stays the fallback for smooth-leather
   * ordinals and all non-footwear templates.
   */
  readonly notesByFinish?: Partial<Record<MaterialFinish, string>>;
}

const MENSWEAR_TEMPLATES: readonly StarterTemplate[] = [
  {
    slotKey: "bottoms-jeans",
    garmentType: "jeans",
    season: "Year-Round",
    titleSuffix: "Jeans",
    notes:
      "Mid-weight 12-13oz cotton denim with a clean straight leg and no distressing.",
  },
  {
    slotKey: "bottoms-chinos",
    garmentType: "chinos",
    season: "Year-Round",
    titleSuffix: "Chinos",
    notes:
      "Brushed cotton twill with light stretch; hemmed with minimal break for casual or smart wear.",
  },
  {
    slotKey: "bottoms-trousers",
    garmentType: "trousers",
    season: "Year-Round",
    titleSuffix: "Trousers",
    notes:
      "Four-season worsted wool or wool-blend drape; tailored waist with a gentle taper.",
  },
  {
    slotKey: "bottoms-shorts",
    garmentType: "shorts",
    season: "Warm",
    titleSuffix: "Chino Shorts",
    notes:
      "7-inch or 8-inch inseam in breathable organic cotton twill sitting cleanly above the knee.",
  },
  {
    slotKey: "bottoms-lounge-shorts",
    garmentType: "lounge-shorts",
    season: "Warm",
    titleSuffix: "Lounge Shorts",
    notes:
      "Soft French terry or lightweight cotton-blend drawstring shorts with a relaxed 6-to-7-inch inseam.",
  },
  {
    slotKey: "bottoms-joggers",
    garmentType: "joggers",
    season: "Cold",
    titleSuffix: "Joggers",
    notes:
      "Structured heavyweight French terry with a tailored ankle cuff for travel and off-duty days.",
  },
  {
    slotKey: "shoes-sneakers",
    garmentType: "sneakers",
    season: "Year-Round",
    titleSuffix: "Sneakers",
    notes:
      "Low-profile full-grain leather court sneakers with tonal stitching and minimal branding.",
    notesByFinish: {
      textile:
        "Breathable recycled-mesh low-profile trainers with a cushioned footbed and minimal branding.",
      suede:
        "Unlined suede low-profile trainers with tonal stitching and a cushioned footbed for everyday wear.",
    },
  },
  {
    slotKey: "shoes-boots",
    garmentType: "boots",
    season: "Cold",
    titleSuffix: "Boots",
    notes:
      "Goodyear-welted calfskin or suede with a slim rubber lug sole for wet weather.",
  },
  {
    slotKey: "shoes-loafers",
    garmentType: "loafers",
    season: "Warm",
    titleSuffix: "Loafers",
    notes:
      "Unlined leather or suede loafers suited for sockless summer wear and smart-casual trousers.",
    notesByFinish: {
      suede:
        "Unlined suede penny loafers suited for sockless summer wear and smart-casual trousers.",
    },
  },
  {
    slotKey: "shoes-dress-shoes",
    garmentType: "dress-shoes",
    season: "Year-Round",
    titleSuffix: "Dress Shoes",
    notes:
      "Plain-toe full-grain leather derbies that bridge tailored trousers and dark denim.",
  },
  {
    slotKey: "shoes-oxfords",
    garmentType: "oxfords",
    season: "Year-Round",
    titleSuffix: "Oxfords",
    notes:
      "Closed-lacing cap-toe calfskin oxfords with a sleek leather sole for suits and formal events.",
  },
  {
    slotKey: "base-tops-crewneck-tee",
    garmentType: "crewneck-tee",
    season: "Year-Round",
    titleSuffix: "Crewneck Tee",
    notes:
      "180-210gsm combed cotton jersey with a ribbed collar that holds its shape alone or under layers.",
  },
  {
    slotKey: "base-tops-long-sleeve-tee",
    garmentType: "long-sleeve-tee",
    season: "Cold",
    titleSuffix: "Long-Sleeve Tee",
    notes:
      "Mid-weight interlock cotton with snug ribbed cuffs for easy layering under overshirts or hoodies.",
  },
  {
    slotKey: "base-tops-henley",
    garmentType: "henley",
    season: "Cold",
    titleSuffix: "Henley",
    notes:
      "Textured cotton-blend thermal knit with a three-button placket for solo or layered wear.",
  },
  {
    slotKey: "base-tops-ocbd",
    garmentType: "ocbd",
    season: "Year-Round",
    titleSuffix: "Oxford Button-Down",
    notes:
      "Classic basketweave cotton Oxford cloth with a soft collar roll; works tucked or untucked.",
  },
  {
    slotKey: "base-tops-flannel",
    garmentType: "flannel",
    season: "Cold",
    titleSuffix: "Flannel Shirt",
    notes:
      "Double-brushed cotton flannel with subtle depth; worn buttoned or open over a tee.",
  },
  {
    slotKey: "base-tops-short-sleeve-shirt",
    garmentType: "short-sleeve-shirt",
    season: "Warm",
    titleSuffix: "Short-Sleeve Shirt",
    notes:
      "Breathable linen-cotton slub weave with a relaxed drape and straight hem.",
  },
  {
    slotKey: "base-tops-polo",
    garmentType: "polo",
    season: "Warm",
    titleSuffix: "Polo",
    notes:
      "Open-weave cotton piqué or fine-gauge knit with a structured collar that stays crisp.",
  },
  {
    slotKey: "base-tops-dress-shirt",
    garmentType: "dress-shirt",
    season: "Year-Round",
    titleSuffix: "Dress Shirt",
    notes:
      "Crisp two-ply cotton poplin or fine twill with a spread collar, clean pocketless front, and tailored cuffs.",
  },
  {
    slotKey: "layers-hoodie",
    garmentType: "hoodie",
    season: "Cold",
    titleSuffix: "Hoodie",
    notes:
      "Mid-to-heavyweight loopback French terry or fleece hoodie (pullover or full-zip) with a clean structured hood.",
  },
  {
    slotKey: "layers-sweater",
    garmentType: "sweater",
    season: "Cold",
    titleSuffix: "Sweater",
    notes:
      "Fine 12-gauge extra-fine merino wool; warm without bulk over tees or collared shirts.",
  },
  {
    slotKey: "layers-quarter-zip",
    garmentType: "quarter-zip",
    season: "Cold",
    titleSuffix: "Quarter-Zip",
    notes:
      "Mid-weight merino or cotton-cashmere knit with a tonal zipper for smart cold-weather layering.",
  },
  {
    slotKey: "layers-cardigan",
    garmentType: "cardigan",
    season: "Cold",
    titleSuffix: "Cardigan",
    notes:
      "Substantial lambswool or cotton-merino knit that doubles as indoor outerwear.",
  },
  {
    slotKey: "layers-overshirt",
    garmentType: "overshirt",
    season: "Cold",
    titleSuffix: "Overshirt",
    notes:
      "Heavy 9-11oz brushed cotton twill cut slightly boxy to layer cleanly over knitwear.",
  },
  {
    slotKey: "layers-blazer",
    garmentType: "blazer",
    season: "Year-Round",
    titleSuffix: "Blazer",
    notes:
      "Soft-shouldered hopsack wool or cotton-linen blend that dresses up denim or trousers.",
  },
  {
    slotKey: "layers-suit",
    garmentType: "suit",
    season: "Year-Round",
    titleSuffix: "Suit",
    notes:
      "Two-piece worsted wool suit with structured shoulders, notch lapels, and matching tailored trousers.",
  },
  {
    slotKey: "layers-jacket",
    garmentType: "jacket",
    season: "Year-Round",
    titleSuffix: "Jacket",
    notes:
      "Weather-resistant outer layer—cotton canvas, nylon, or technical shell with clean utility pockets.",
  },
  {
    slotKey: "layers-coat",
    garmentType: "coat",
    season: "Cold",
    titleSuffix: "Coat",
    notes:
      "Mid-thigh tailored melton wool coat sized to skim comfortably over a blazer or knit.",
  },
  {
    slotKey: "accessories-belt",
    garmentType: "belt",
    season: "Year-Round",
    titleSuffix: "Belt",
    notes:
      "1.25-inch full-grain vegetable-tanned leather strap with a matte brushed buckle.",
  },
  {
    slotKey: "accessories-watch",
    garmentType: "watch",
    season: "Year-Round",
    titleSuffix: "Watch",
    notes:
      "38mm brushed steel case with a clean dial and interchangeable leather or nylon strap.",
  },
  {
    slotKey: "accessories-sunglasses",
    garmentType: "sunglasses",
    season: "Warm",
    titleSuffix: "Sunglasses",
    notes:
      "Medium-scale keyhole bridge frame in cured cellulose acetate with polarized lenses.",
  },
  {
    slotKey: "accessories-bag",
    garmentType: "bag",
    season: "Year-Round",
    titleSuffix: "Messenger Bag",
    notes:
      "Structured leather or heavyweight waxed-canvas messenger or laptop bag sized for daily commute essentials.",
  },
  {
    slotKey: "accessories-sling",
    garmentType: "sling",
    season: "Year-Round",
    titleSuffix: "Sling Bag",
    notes:
      "Compact water-resistant nylon or waxed-canvas sling with matte hardware for everyday errands and transit.",
  },
  {
    slotKey: "accessories-tie",
    garmentType: "tie",
    season: "Year-Round",
    titleSuffix: "Tie",
    notes:
      "Classic 3-inch silk grenadine or woven twill necktie in a versatile solid tone.",
  },
  {
    slotKey: "accessories-pocket-square",
    garmentType: "pocket-square",
    season: "Year-Round",
    titleSuffix: "Pocket Square",
    notes:
      "Hand-rolled linen or silk pocket square folded cleanly for suit breast pockets.",
  },
];

const WOMENSWEAR_TEMPLATES: readonly StarterTemplate[] = [
  {
    slotKey: "bottoms-jeans",
    garmentType: "jeans",
    season: "Year-Round",
    titleSuffix: "Jeans",
    notes:
      "Mid-to-high-rise straight or relaxed denim with zero distressing so it pairs with flats, sneakers, or blazers.",
  },
  {
    slotKey: "bottoms-trousers",
    garmentType: "trousers",
    season: "Year-Round",
    titleSuffix: "Trousers",
    notes:
      "High-waisted tailored wide or straight leg with clean drape that balances fitted knits and tucked blouses.",
  },
  {
    slotKey: "bottoms-shorts",
    garmentType: "shorts",
    season: "Warm",
    titleSuffix: "Tailored Shorts",
    notes:
      "Mid-thigh breathable cotton-linen blend with a clean waist tab for easy proportion play with tanks and button-downs.",
  },
  {
    slotKey: "bottoms-lounge-shorts",
    garmentType: "lounge-shorts",
    season: "Warm",
    titleSuffix: "Lounge Shorts",
    notes:
      "Soft organic cotton jersey or French terry pull-on shorts with a relaxed rise for warm at-home days.",
  },
  {
    slotKey: "bottoms-joggers",
    garmentType: "joggers",
    season: "Cold",
    titleSuffix: "Joggers",
    notes:
      "Midweight tapered French terry with a neat ankle cuff for travel, errands, and off-duty layering.",
  },
  {
    slotKey: "bottoms-leggings",
    garmentType: "leggings",
    season: "Year-Round",
    titleSuffix: "Leggings",
    notes:
      "Opaque matte compression-knit ankle leggings sized to pair effortlessly under longer tunics, tees, and cardigans.",
  },
  {
    slotKey: "bottoms-midi-skirt",
    garmentType: "midi-skirt",
    season: "Year-Round",
    titleSuffix: "Midi Skirt",
    notes:
      "Bias-cut satin or fluid A-line midi length that moves cleanly with tucked tees in summer or boots and knits in winter.",
  },
  {
    slotKey: "dresses-day-dress",
    garmentType: "day-dress",
    season: "Warm",
    titleSuffix: "Day Dress",
    notes:
      "Breathable cotton poplin or linen-blend midi silhouette that works solo with sandals or layered under a cardigan.",
  },
  {
    slotKey: "dresses-work-dress",
    garmentType: "work-dress",
    season: "Year-Round",
    titleSuffix: "Work Dress",
    notes:
      "Structured knee-to-midi sheath or wrap dress in seasonless crepe that layers cleanly beneath a tailored blazer.",
  },
  {
    slotKey: "dresses-formal-dress",
    garmentType: "formal-dress",
    season: "Year-Round",
    titleSuffix: "Formal Dress",
    notes:
      "Fluid evening midi or floor-skimming silhouette in matte silk or crepe tailored for weddings and formal occasions.",
  },
  {
    slotKey: "shoes-sneakers",
    garmentType: "sneakers",
    season: "Year-Round",
    titleSuffix: "Sneakers",
    notes:
      "Low-profile full-grain leather court sneakers with slim proportions that balance denim, trousers, and day dresses.",
    notesByFinish: {
      textile:
        "Breathable recycled-mesh low-profile trainers with slim proportions that balance denim, trousers, and day dresses.",
      suede:
        "Unlined suede low-profile trainers with slim proportions for denim, trousers, and day dresses.",
    },
  },
  {
    slotKey: "shoes-flats",
    garmentType: "flats",
    season: "Year-Round",
    titleSuffix: "Flats",
    notes:
      "Supple almond-toe leather ballet flats or slingbacks that anchor work dresses, trousers, and cropped jeans.",
    notesByFinish: {
      suede:
        "Unlined suede ballet flats or slingbacks with a soft almond toe for dresses, trousers, and cropped denim.",
    },
  },
  {
    slotKey: "shoes-sandals",
    garmentType: "sandals",
    season: "Warm",
    titleSuffix: "Sandals",
    notes:
      "Minimal flat leather slide or ankle-strap sandals with cushioned footbeds for warm-weather dresses and linen.",
    notesByFinish: {
      suede:
        "Suede footbed slides or ankle-strap sandals with a cushioned base for warm-weather dresses and linen.",
    },
  },
  {
    slotKey: "shoes-loafers",
    garmentType: "loafers",
    season: "Year-Round",
    titleSuffix: "Loafers",
    notes:
      "Structured leather penny or horsebit loafers that bring polished structure to trousers, midi skirts, and denim.",
    notesByFinish: {
      suede:
        "Unlined suede penny or horsebit loafers that bring soft structure to trousers, midi skirts, and denim.",
    },
  },
  {
    slotKey: "shoes-boots",
    garmentType: "boots",
    season: "Cold",
    titleSuffix: "Boots",
    notes:
      "Sleek ankle chelsea or block-heel leather boots with a weather-ready sole sized to tuck under trousers and skirts.",
  },
  {
    slotKey: "shoes-heels",
    garmentType: "heels",
    season: "Year-Round",
    titleSuffix: "Heels",
    notes:
      "Walkable 2-inch block-heel pumps or strappy sandals in smooth leather to elevate tailored dresses and eveningwear.",
  },
  {
    slotKey: "base-tops-crewneck-tee",
    garmentType: "crewneck-tee",
    season: "Year-Round",
    titleSuffix: "Crewneck Tee",
    notes:
      "Smooth midweight organic cotton jersey cut to skim cleanly tucked into high-rise bottoms or layered under blazers.",
  },
  {
    slotKey: "base-tops-long-sleeve-tee",
    garmentType: "long-sleeve-tee",
    season: "Cold",
    titleSuffix: "Long-Sleeve Tee",
    notes:
      "Soft fine-ribbed or interlock cotton base layer with slim sleeves that glide effortlessly under cardigans and jackets.",
  },
  {
    slotKey: "base-tops-tank-top",
    garmentType: "tank-top",
    season: "Warm",
    titleSuffix: "Tank Top",
    notes:
      "High-neck ribbed cotton-modal tank with bra-friendly straps that acts as a sleek warm-weather base under blazers or solo.",
  },
  {
    slotKey: "base-tops-knit-top",
    garmentType: "knit-top",
    season: "Year-Round",
    titleSuffix: "Knit Top",
    notes:
      "Fine-gauge short-sleeve or elbow-sleeve sweater knit that bridges tee comfort with polished office-ready texture.",
  },
  {
    slotKey: "base-tops-button-down",
    garmentType: "button-down",
    season: "Year-Round",
    titleSuffix: "Button-Down Shirt",
    notes:
      "Crisp cotton poplin or relaxed linen-cotton shirt sized to French-tuck into jeans, knot over dresses, or button under blazers.",
  },
  {
    slotKey: "base-tops-blouse",
    garmentType: "blouse",
    season: "Year-Round",
    titleSuffix: "Blouse",
    notes:
      "Fluid matte silk or Tencel drape with clean neckline lines that softens tailored trousers and midi skirts.",
  },
  {
    slotKey: "base-tops-turtleneck",
    garmentType: "turtleneck",
    season: "Cold",
    titleSuffix: "Turtleneck",
    notes:
      "Slim merino-blend ribbed turtleneck that frames tailored blazers, slip dresses, and high-waisted trousers in cold weather.",
  },
  {
    slotKey: "layers-hoodie",
    garmentType: "hoodie",
    season: "Cold",
    titleSuffix: "Hoodie",
    notes:
      "Relaxed midweight loopback French terry pullover or zip hoodie sized for easy layering over tees and leggings.",
  },
  {
    slotKey: "layers-sweater",
    garmentType: "sweater",
    season: "Cold",
    titleSuffix: "Sweater",
    notes:
      "Fine-gauge merino or cashmere crewneck with balanced hip length to wear over shirts, slip dresses, or trousers.",
  },
  {
    slotKey: "layers-cardigan",
    garmentType: "cardigan",
    season: "Year-Round",
    titleSuffix: "Cardigan",
    notes:
      "Soft fine-knit button cardigan for effortless temperature control over tanks, blouses, and dresses year-round.",
  },
  {
    slotKey: "layers-blazer",
    garmentType: "blazer",
    season: "Year-Round",
    titleSuffix: "Blazer",
    notes:
      "Single-breasted relaxed-tailored blazer in seasonless wool or crepe that pulls together denim, trousers, and dresses.",
  },
  {
    slotKey: "layers-suit",
    garmentType: "suit",
    season: "Year-Round",
    titleSuffix: "Suit",
    notes:
      "Matched tailored blazer and high-rise trousers in fluid four-season suiting for formal meetings and events.",
  },
  {
    slotKey: "layers-jacket",
    garmentType: "jacket",
    season: "Year-Round",
    titleSuffix: "Jacket",
    notes:
      "Cropped utility or denim-style everyday outer layer proportioned to hit cleanly at the high hip over dresses and jeans.",
  },
  {
    slotKey: "layers-coat",
    garmentType: "coat",
    season: "Cold",
    titleSuffix: "Coat",
    notes:
      "Tailored below-the-knee wool wrap or double-breasted coat sized to skim smoothly over blazers and chunky knits.",
  },
  {
    slotKey: "layers-trench-coat",
    garmentType: "trench-coat",
    season: "Year-Round",
    titleSuffix: "Trench Coat",
    notes:
      "Water-repellent belted cotton gabardine trench that elevates workwear, trousers, and midi silhouettes in transitional weather.",
  },
  {
    slotKey: "accessories-tote",
    garmentType: "tote",
    season: "Year-Round",
    titleSuffix: "Tote",
    notes:
      "Structured leather or heavyweight canvas work tote sized for a laptop, daily essentials, and clean shoulder drape.",
  },
  {
    slotKey: "accessories-crossbody",
    garmentType: "crossbody",
    season: "Year-Round",
    titleSuffix: "Crossbody Bag",
    notes:
      "Compact hands-free leather crossbody with minimal hardware for weekend errands and smart-casual dinners.",
  },
  {
    slotKey: "accessories-clutch",
    garmentType: "clutch",
    season: "Year-Round",
    titleSuffix: "Clutch",
    notes:
      "Slim envelope or frame evening bag sized for essentials when dressing for weddings and formal occasions.",
  },
  {
    slotKey: "accessories-belt",
    garmentType: "belt",
    season: "Year-Round",
    titleSuffix: "Belt",
    notes:
      "1-inch full-grain leather belt with subtle hardware to define trouser waists, jeans, and belted layers.",
  },
  {
    slotKey: "accessories-scarf",
    garmentType: "scarf",
    season: "Cold",
    titleSuffix: "Scarf",
    notes:
      "Soft woven wool-cashmere or modal wrap that adds warmth and a refined tonal accent over coats and blazers.",
  },
  {
    slotKey: "accessories-sunglasses",
    garmentType: "sunglasses",
    season: "Warm",
    titleSuffix: "Sunglasses",
    notes:
      "Balanced medium-scale acetate frames with polarized lenses suited to year-round daylight.",
  },
  {
    slotKey: "accessories-watch",
    garmentType: "watch",
    season: "Year-Round",
    titleSuffix: "Watch",
    notes:
      "Clean low-profile 34mm watch case on a leather or mesh strap that blends with everyday and tailored pieces.",
  },
];

const GENDER_NEUTRAL_TEMPLATES: readonly StarterTemplate[] = [
  {
    slotKey: "bottoms-jeans",
    garmentType: "jeans",
    season: "Year-Round",
    titleSuffix: "Jeans",
    notes:
      "Midweight 12-13oz non-distressed denim with a clean straight or relaxed cut that pairs across tees and blazers.",
  },
  {
    slotKey: "bottoms-trousers",
    garmentType: "trousers",
    season: "Year-Round",
    titleSuffix: "Trousers",
    notes:
      "Four-season tailored pleated or straight-leg drape built to bridge casual knits, button-downs, and formal suits.",
  },
  {
    slotKey: "bottoms-shorts",
    garmentType: "shorts",
    season: "Warm",
    titleSuffix: "Shorts",
    notes:
      "Breathable cotton twill or linen-blend shorts with a clean 7-inch inseam for warm-weather versatility.",
  },
  {
    slotKey: "bottoms-lounge-shorts",
    garmentType: "lounge-shorts",
    season: "Warm",
    titleSuffix: "Lounge Shorts",
    notes:
      "Soft French terry drawstring shorts with an easy relaxed cut for home and warm off-duty days.",
  },
  {
    slotKey: "bottoms-joggers",
    garmentType: "joggers",
    season: "Cold",
    titleSuffix: "Joggers",
    notes:
      "Structured heavyweight French terry joggers with a neat tapered ankle for travel and relaxed days.",
  },
  {
    slotKey: "bottoms-leggings",
    garmentType: "leggings",
    season: "Year-Round",
    titleSuffix: "Leggings",
    notes:
      "Opaque matte knit leggings designed as a comfortable lounge base or under oversized tees, hoodies, and long coats.",
  },
  {
    slotKey: "shoes-sneakers",
    garmentType: "sneakers",
    season: "Year-Round",
    titleSuffix: "Sneakers",
    notes:
      "Low-profile full-grain leather court sneakers with tonal stitching that ground jeans, shorts, and relaxed suiting.",
    notesByFinish: {
      textile:
        "Breathable recycled-mesh low-profile trainers with a cushioned footbed that ground jeans, shorts, and relaxed suiting.",
      suede:
        "Unlined suede low-profile trainers with tonal stitching for jeans, shorts, and relaxed suiting.",
    },
  },
  {
    slotKey: "shoes-boots",
    garmentType: "boots",
    season: "Cold",
    titleSuffix: "Boots",
    notes:
      "Weather-resistant leather chelsea or lace-up boots with a slim lug sole for wet and cold seasons.",
  },
  {
    slotKey: "shoes-loafers",
    garmentType: "loafers",
    season: "Year-Round",
    titleSuffix: "Loafers",
    notes:
      "Polished full-grain leather penny loafers structured enough for tailored trousers and formal suiting yet easy with denim.",
    notesByFinish: {
      suede:
        "Unlined suede penny loafers that stay easy with denim while holding structure for tailored trousers.",
    },
  },
  {
    slotKey: "shoes-sandals",
    garmentType: "sandals",
    season: "Warm",
    titleSuffix: "Sandals",
    notes:
      "Minimalist two-strap leather sandals with a contoured footbed for hot days and relaxed summer trousers.",
    notesByFinish: {
      suede:
        "Suede two-strap sandals with a contoured footbed for hot days and relaxed summer trousers.",
    },
  },
  {
    slotKey: "base-tops-crewneck-tee",
    garmentType: "crewneck-tee",
    season: "Year-Round",
    titleSuffix: "Crewneck Tee",
    notes:
      "190-210gsm combed cotton jersey with a clean boxy-classic fit that layers smoothly under button-downs and blazers.",
  },
  {
    slotKey: "base-tops-long-sleeve-tee",
    garmentType: "long-sleeve-tee",
    season: "Cold",
    titleSuffix: "Long-Sleeve Tee",
    notes:
      "Midweight interlock cotton with structured cuffs for standalone wear or clean layering under knits and coats.",
  },
  {
    slotKey: "base-tops-tank-top",
    garmentType: "tank-top",
    season: "Warm",
    titleSuffix: "Tank Top",
    notes:
      "Substantial ribbed cotton tank with clean armholes for warm days solo or layered open under a button-down.",
  },
  {
    slotKey: "base-tops-knit-top",
    garmentType: "knit-top",
    season: "Year-Round",
    titleSuffix: "Knit Top",
    notes:
      "Fine-gauge breathable short-sleeve knit that elevates casual trousers without needing a collar.",
  },
  {
    slotKey: "base-tops-button-down",
    garmentType: "button-down",
    season: "Year-Round",
    titleSuffix: "Button-Down Shirt",
    notes:
      "Crisp cotton poplin or Oxford-weave button-down tailored to wear open over a tee, tucked into trousers, or paired with a suit.",
  },
  {
    slotKey: "base-tops-turtleneck",
    garmentType: "turtleneck",
    season: "Cold",
    titleSuffix: "Turtleneck",
    notes:
      "Fine merino-blend mock or fold-over turtleneck that replaces a shirt-and-tie under blazers and tailored suits in cold weather.",
  },
  {
    slotKey: "layers-hoodie",
    garmentType: "hoodie",
    season: "Cold",
    titleSuffix: "Hoodie",
    notes:
      "Mid-to-heavyweight French terry hoodie with a clean drape that layers easily under trench coats and wool overcoats.",
  },
  {
    slotKey: "layers-sweater",
    garmentType: "sweater",
    season: "Cold",
    titleSuffix: "Sweater",
    notes:
      "Extra-fine 12-gauge merino crewneck cut cleanly to skim over tees and collared shirts without bunching.",
  },
  {
    slotKey: "layers-cardigan",
    garmentType: "cardigan",
    season: "Cold",
    titleSuffix: "Cardigan",
    notes:
      "Substantial merino or cotton-knit V-neck cardigan with relaxed proportion over tees, tanks, or button-downs.",
  },
  {
    slotKey: "layers-blazer",
    garmentType: "blazer",
    season: "Year-Round",
    titleSuffix: "Blazer",
    notes:
      "Soft-shouldered relaxed-cut blazer in breathable wool or hopsack that sharpens jeans, trousers, and turtlenecks.",
  },
  {
    slotKey: "layers-suit",
    garmentType: "suit",
    season: "Year-Round",
    titleSuffix: "Suit",
    notes:
      "Unrestricted two-piece worsted wool suit with clean drape, structured lapels, and matching straight-leg trousers.",
  },
  {
    slotKey: "layers-jacket",
    garmentType: "jacket",
    season: "Year-Round",
    titleSuffix: "Jacket",
    notes:
      "Weather-resistant chore or technical shell jacket with clean utility pockets and room for midweight knits underneath.",
  },
  {
    slotKey: "layers-coat",
    garmentType: "coat",
    season: "Cold",
    titleSuffix: "Coat",
    notes:
      "Straight-cut mid-thigh wool overcoat tailored with generous sleeve room to glide over blazers and hoodies.",
  },
  {
    slotKey: "layers-trench-coat",
    garmentType: "trench-coat",
    season: "Year-Round",
    titleSuffix: "Trench Coat",
    notes:
      "Long-line water-repellent cotton gabardine trench coat with clean raglans for transitional rain and smart layering.",
  },
  {
    slotKey: "accessories-belt",
    garmentType: "belt",
    season: "Year-Round",
    titleSuffix: "Belt",
    notes:
      "1.25-inch full-grain vegetable-tanned leather belt with a clean brushed buckle that anchors denim and trousers.",
  },
  {
    slotKey: "accessories-watch",
    garmentType: "watch",
    season: "Year-Round",
    titleSuffix: "Watch",
    notes:
      "36mm brushed steel case with a clean legible dial and quick-release strap for everyday and formal wear.",
  },
  {
    slotKey: "accessories-sunglasses",
    garmentType: "sunglasses",
    season: "Warm",
    titleSuffix: "Sunglasses",
    notes:
      "Balanced keyhole-bridge acetate frames with polarized lenses suited to year-round glare.",
  },
  {
    slotKey: "accessories-tote",
    garmentType: "tote",
    season: "Year-Round",
    titleSuffix: "Tote",
    notes:
      "Structured heavyweight waxed canvas or leather work tote sized for a laptop and commute essentials.",
  },
  {
    slotKey: "accessories-sling",
    garmentType: "sling",
    season: "Year-Round",
    titleSuffix: "Sling Bag",
    notes:
      "Compact water-resistant nylon or waxed-canvas sling with matte hardware for everyday errands and transit.",
  },
  {
    slotKey: "accessories-scarf",
    garmentType: "scarf",
    season: "Year-Round",
    titleSuffix: "Scarf",
    notes:
      "Lightweight wool-silk or fine cashmere scarf that finishes tailored suits and winter overcoats with tonal depth.",
  },
];

/** Returns starter garment templates for the selected wardrobe track. */
export function getStarterTemplates(
  track: WardrobeTrack = DEFAULT_WARDROBE_TRACK,
): readonly StarterTemplate[] {
  switch (track) {
    case "womenswear":
      return WOMENSWEAR_TEMPLATES;
    case "gender-neutral":
      return GENDER_NEUTRAL_TEMPLATES;
    case "menswear":
      return MENSWEAR_TEMPLATES;
  }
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
 * and the FIRST entry that also appears in the garment type's finish order
 * wins (load-bearing direction: Soft White Sneakers keep the white
 * court-leather copy while Light Gray Sneakers resolve suede); the template
 * note stays the fallback for smooth-leather ordinals and non-footwear.
 */
function resolveTemplateNotes(
  template: StarterTemplate,
  colorName: string,
): string {
  const finishOrder = FINISH_ORDER_BY_GARMENT_TYPE[template.garmentType];
  if (template.notesByFinish === undefined || finishOrder === undefined) {
    return template.notes;
  }
  const dominantFinish = getSwatchFinishAffinities(colorName).find((finish) =>
    finishOrder.includes(finish),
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
  const template = findTemplateForGarmentType(garmentType, track);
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
  pool: CoachPoolSpec,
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

function findTemplateForGarmentType(
  garmentType: GarmentType,
  preferredTrack: WardrobeTrack,
): StarterTemplate | undefined {
  const trackCollections: readonly (readonly StarterTemplate[])[] = [
    getStarterTemplates(preferredTrack),
    MENSWEAR_TEMPLATES,
    WOMENSWEAR_TEMPLATES,
    GENDER_NEUTRAL_TEMPLATES,
  ];
  for (const templates of trackCollections) {
    const match = templates.find(
      (template) => template.garmentType === garmentType,
    );
    if (match !== undefined) {
      return match;
    }
  }
  return undefined;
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
