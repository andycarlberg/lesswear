import {
  BASE_GARMENT_DRESS_TIERS,
  TRACK_GARMENT_DRESS_TIERS,
} from "@/data/garmentPurpose";
import { DRESS_TIER_LABEL_BY_TIER } from "@/data/routineOptions";
import {
  DEFAULT_WARDROBE_TRACK,
  DRESS_TIERS,
  type DressTier,
  type GarmentType,
  type WardrobeTrack,
} from "@/types/wardrobe";

export { DRESS_TIER_LABEL_BY_TIER };

/** Returns the dress tiers a garment supports for the given track in canonical order. */
export function getGarmentDressTiers(
  garmentType: GarmentType,
  track: WardrobeTrack = DEFAULT_WARDROBE_TRACK,
): readonly DressTier[] {
  const tiers =
    TRACK_GARMENT_DRESS_TIERS[track]?.[garmentType] ??
    BASE_GARMENT_DRESS_TIERS[garmentType];
  return DRESS_TIERS.filter((tier) => tiers.includes(tier));
}

/** Formats a garment's supported dress tiers as a comma-separated label. */
export function formatGarmentDressTiers(
  garmentType: GarmentType,
  track: WardrobeTrack = DEFAULT_WARDROBE_TRACK,
): string {
  return getGarmentDressTiers(garmentType, track)
    .map((tier) => DRESS_TIER_LABEL_BY_TIER[tier])
    .join(", ");
}
