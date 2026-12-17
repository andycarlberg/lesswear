import type {
  Climate,
  DressTier,
  StarterRoutine,
  TierCoverage,
  WardrobeTrack,
} from "../types/wardrobe";

export interface OptionCopy {
  readonly label: string;
  readonly hint: string;
}

export const DEFAULT_STARTER_ROUTINE: StarterRoutine = {
  coverage: {
    lounge: "1-2-days",
    everyday: "3-5-days",
    "smart-casual": "1-2-days",
    "business-casual": "rarely",
    formal: "never",
  },
  climate: "four-season",
};

export const DRESS_TIER_LABEL_BY_TIER = {
  lounge: "Lounge",
  everyday: "Everyday",
  "smart-casual": "Smart Casual",
  "business-casual": "Business Casual",
  formal: "Formal",
} as const satisfies Readonly<Record<DressTier, string>>;

export const DRESS_TIER_HINTS_BY_TRACK = {
  menswear: {
    lounge:
      "WFH & relaxing — lounge shorts, joggers, tees, hoodies, sweatshirts",
    everyday: "Errands & casual outings — jeans, chinos, fitted tees, sneakers",
    "smart-casual":
      "Date nights & dinners — button-downs, knitwear, blazer; jeans OK",
    "business-casual":
      "Office & meetings — collared shirts, chinos, trousers, dress shoes",
    formal: "Weddings, interviews & events — suit, dress shirt, oxfords, tie",
  },
  womenswear: {
    lounge:
      "WFH & relaxing — leggings, joggers, lounge shorts, tees, hoodies, sweatshirts",
    everyday:
      "Errands & casual outings — jeans, tees, knit tops, day dresses, sneakers",
    "smart-casual":
      "Date nights & dinners — blouses, midi skirts, knitwear, loafers, trench",
    "business-casual":
      "Office & meetings — trousers, blouses, work dresses, blazers, flats",
    formal:
      "Weddings, galas & events — formal dresses, heels, clutch; suit for 5d+",
  },
  "gender-neutral": {
    lounge:
      "WFH & relaxing — joggers, leggings, lounge shorts, tees, hoodies, sweatshirts",
    everyday:
      "Errands & casual outings — jeans, tees, tank tops, knit tops, sneakers",
    "smart-casual":
      "Date nights & dinners — button-downs, knitwear, trousers, loafers, trench",
    "business-casual":
      "Office & meetings — button-downs, trousers, blazers, loafers",
    formal: "Weddings, interviews & events — suit, button-down, loafers, scarf",
  },
} as const satisfies Readonly<
  Record<WardrobeTrack, Readonly<Record<DressTier, string>>>
>;

export const TIER_COVERAGE_OPTION_BY_VALUE = {
  never: { label: "Never", hint: "0 days" },
  rarely: { label: "Rarely", hint: "Occasional" },
  "1-2-days": { label: "1–2 days", hint: "1–2 days" },
  "3-5-days": { label: "3–5 days", hint: "3–5 days" },
  "7-10-days": { label: "7–10 days", hint: "7–10 days" },
  "2-weeks": { label: "2 weeks", hint: "Up to 14 days" },
} as const satisfies Readonly<Record<TierCoverage, OptionCopy>>;

export const CLIMATE_OPTION_BY_VALUE = {
  "four-season": {
    label: "Four-Season",
    hint: "Warm summers, cool transitions, cold winters",
  },
  "mostly-warm": {
    label: "Mostly Warm",
    hint: "Breathable layers, skips heavy winter gear",
  },
  "mostly-cold": {
    label: "Mostly Cold",
    hint: "More long sleeves, skips shorts and summer gear",
  },
} as const satisfies Readonly<Record<Climate, OptionCopy>>;
