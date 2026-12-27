import type {
  DressTier,
  GarmentType,
  MaterialFinish,
  WardrobeTrack,
} from "../types/wardrobe";

export const BASE_GARMENT_DRESS_TIERS: Readonly<
  Record<GarmentType, readonly DressTier[]>
> = {
  // Bottoms
  jeans: ["everyday", "smart-casual"],
  chinos: ["everyday", "smart-casual", "business-casual"],
  trousers: ["smart-casual", "business-casual"],
  shorts: ["everyday", "smart-casual"],
  "lounge-shorts": ["lounge"],
  joggers: ["lounge"],
  leggings: ["lounge"],
  "midi-skirt": ["smart-casual", "business-casual"],

  // Dresses & One-Pieces
  "day-dress": ["everyday"],
  "work-dress": ["smart-casual", "business-casual"],
  "formal-dress": ["formal"],

  // Shoes
  sneakers: ["lounge", "everyday", "smart-casual"],
  boots: ["everyday", "smart-casual", "business-casual"],
  loafers: ["smart-casual", "business-casual"],
  "dress-shoes": ["smart-casual", "business-casual"],
  oxfords: ["formal"],
  flats: ["everyday", "smart-casual", "business-casual"],
  sandals: ["everyday", "smart-casual"],
  heels: ["business-casual", "formal"],

  // Base Tops
  "crewneck-tee": ["lounge", "everyday"],
  "long-sleeve-tee": ["lounge", "everyday"],
  "tank-top": ["lounge", "everyday"],
  "knit-top": ["everyday", "smart-casual", "business-casual"],
  henley: ["lounge", "everyday"],
  ocbd: ["smart-casual", "business-casual"],
  "button-down": ["smart-casual", "business-casual", "formal"],
  blouse: ["smart-casual", "business-casual"],
  flannel: ["everyday", "smart-casual"],
  "short-sleeve-shirt": ["everyday", "smart-casual"],
  polo: ["smart-casual", "business-casual"],
  "dress-shirt": ["formal"],
  turtleneck: ["everyday", "smart-casual", "business-casual"],

  // Layers & Outerwear
  hoodie: ["lounge", "everyday"],
  sweatshirt: ["lounge", "everyday"],
  sweater: ["everyday", "smart-casual", "business-casual"],
  "quarter-zip": ["everyday", "smart-casual", "business-casual"],
  cardigan: ["everyday", "smart-casual", "business-casual"],
  overshirt: ["everyday", "smart-casual"],
  blazer: ["smart-casual", "business-casual"],
  suit: ["formal"],
  jacket: ["lounge", "everyday", "smart-casual", "business-casual"],
  coat: ["lounge", "everyday", "smart-casual", "business-casual", "formal"],
  "trench-coat": ["smart-casual", "business-casual"],

  // Accessories
  belt: ["everyday", "smart-casual", "business-casual", "formal"],
  watch: ["lounge", "everyday", "smart-casual", "business-casual", "formal"],
  sunglasses: [
    "lounge",
    "everyday",
    "smart-casual",
    "business-casual",
    "formal",
  ],
  bag: ["everyday", "smart-casual", "business-casual"],
  tote: ["smart-casual", "business-casual"],
  crossbody: ["everyday", "smart-casual"],
  sling: ["everyday"],
  clutch: ["formal"],
  scarf: ["everyday", "smart-casual", "business-casual", "formal"],
  tie: ["formal"],
  "pocket-square": ["formal"],
  "dress-socks": ["business-casual", "formal"],
  // Issue #125 taxonomy: casual-dress-socks are the thin-weave,
  // bottom-matched stack serving everyday + smart-casual wear, while
  // crew-socks are the cushioned, color-flexible housewear stack.
  "casual-dress-socks": ["everyday", "smart-casual"],
  "crew-socks": ["lounge", "everyday"],
  "no-show-socks": ["lounge", "everyday", "smart-casual"],
  "boot-socks": ["everyday", "smart-casual", "business-casual"],
};

export const TRACK_GARMENT_DRESS_TIERS: Readonly<
  Partial<
    Record<
      WardrobeTrack,
      Readonly<Partial<Record<GarmentType, readonly DressTier[]>>>
    >
  >
> = {
  womenswear: {
    jacket: ["lounge", "everyday"],
  },
  "gender-neutral": {
    trousers: ["everyday", "smart-casual", "business-casual"],
    loafers: ["smart-casual", "business-casual", "formal"],
    jacket: ["lounge", "everyday"],
    tote: ["business-casual"],
  },
};

export const FINISH_GARMENT_DRESS_TIERS: Readonly<
  Partial<
    Record<
      GarmentType,
      Readonly<Partial<Record<MaterialFinish, readonly DressTier[]>>>
    >
  >
> = {
  watch: {
    metal: ["everyday", "smart-casual", "business-casual"],
    "smooth-leather": ["everyday", "smart-casual", "business-casual", "formal"],
    suede: ["everyday", "smart-casual"],
    textile: ["lounge", "everyday"],
  },
  belt: {
    "smooth-leather": ["everyday", "smart-casual", "business-casual", "formal"],
    suede: ["everyday", "smart-casual"],
    textile: ["everyday"],
  },
  sneakers: {
    "smooth-leather": ["everyday", "smart-casual"],
    suede: ["everyday", "smart-casual"],
    textile: ["lounge", "everyday"],
  },
  loafers: {
    "smooth-leather": ["smart-casual", "business-casual", "formal"],
    suede: ["smart-casual"],
  },
  flats: {
    "smooth-leather": ["everyday", "smart-casual", "business-casual"],
    suede: ["everyday", "smart-casual"],
  },
  sandals: {
    "smooth-leather": ["everyday", "smart-casual"],
    suede: ["everyday"],
  },
};
