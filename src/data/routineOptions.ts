import type {
  Climate,
  DressTier,
  StarterRoutine,
  TierCoverage,
  WardrobeTrack,
} from "../types/wardrobe";

export interface RoutineOption<T extends string> {
  readonly value: T;
  readonly label: string;
  readonly hint: string;
}

export interface DressTierOption {
  readonly value: DressTier;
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

export const DRESS_TIER_OPTIONS_BY_TRACK = {
  menswear: [
    {
      value: "lounge",
      label: "Lounge",
      hint: "WFH & relaxing — lounge shorts, joggers, tees, hoodies",
    },
    {
      value: "everyday",
      label: "Everyday",
      hint: "Errands & casual outings — jeans, chinos, fitted tees, sneakers",
    },
    {
      value: "smart-casual",
      label: "Smart Casual",
      hint: "Date nights & dinners — button-downs, knitwear, blazer; jeans OK",
    },
    {
      value: "business-casual",
      label: "Business Casual",
      hint: "Office & meetings — collared shirts, chinos, trousers, dress shoes",
    },
    {
      value: "formal",
      label: "Formal",
      hint: "Weddings, interviews & events — suit, dress shirt, oxfords, tie",
    },
  ],
  womenswear: [
    {
      value: "lounge",
      label: "Lounge",
      hint: "WFH & relaxing — leggings, joggers, lounge shorts, tees, hoodies",
    },
    {
      value: "everyday",
      label: "Everyday",
      hint: "Errands & casual outings — jeans, tees, knit tops, day dresses, sneakers",
    },
    {
      value: "smart-casual",
      label: "Smart Casual",
      hint: "Date nights & dinners — blouses, midi skirts, knitwear, loafers, trench",
    },
    {
      value: "business-casual",
      label: "Business Casual",
      hint: "Office & meetings — trousers, blouses, work dresses, blazers, flats",
    },
    {
      value: "formal",
      label: "Formal",
      hint: "Weddings, galas & events — formal dresses, heels, clutch; suit for 5d+",
    },
  ],
  "gender-neutral": [
    {
      value: "lounge",
      label: "Lounge",
      hint: "WFH & relaxing — joggers, leggings, lounge shorts, tees, hoodies",
    },
    {
      value: "everyday",
      label: "Everyday",
      hint: "Errands & casual outings — jeans, tees, tank tops, knit tops, sneakers",
    },
    {
      value: "smart-casual",
      label: "Smart Casual",
      hint: "Date nights & dinners — button-downs, knitwear, trousers, loafers, trench",
    },
    {
      value: "business-casual",
      label: "Business Casual",
      hint: "Office & meetings — button-downs, trousers, blazers, loafers",
    },
    {
      value: "formal",
      label: "Formal",
      hint: "Weddings, interviews & events — suit, button-down, loafers, scarf",
    },
  ],
} as const satisfies Readonly<
  Record<WardrobeTrack, readonly DressTierOption[]>
>;

export const DRESS_TIER_OPTIONS: readonly DressTierOption[] =
  DRESS_TIER_OPTIONS_BY_TRACK.menswear;

export const TIER_COVERAGE_OPTIONS = [
  { value: "never", label: "Never", hint: "0 days" },
  { value: "rarely", label: "Rarely", hint: "Occasional" },
  { value: "1-2-days", label: "1–2 days", hint: "1–2 days" },
  { value: "3-5-days", label: "3–5 days", hint: "3–5 days" },
  { value: "7-10-days", label: "7–10 days", hint: "7–10 days" },
  { value: "2-weeks", label: "2 weeks", hint: "Up to 14 days" },
] as const satisfies readonly RoutineOption<TierCoverage>[];

export const CLIMATE_OPTIONS = [
  {
    value: "four-season",
    label: "Four-Season",
    hint: "Warm summers, cool transitions, cold winters",
  },
  {
    value: "mostly-warm",
    label: "Mostly Warm",
    hint: "Breathable layers, skips heavy winter gear",
  },
  {
    value: "mostly-cold",
    label: "Mostly Cold",
    hint: "More long sleeves, skips shorts and summer gear",
  },
] as const satisfies readonly RoutineOption<Climate>[];
