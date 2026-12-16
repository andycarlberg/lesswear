import { selectCoachSilhouettes } from "@/data/garmentCoaching";
import { DEFAULT_STARTER_ROUTINE } from "@/data/routineOptions";
import {
  DEFAULT_WARDROBE_TRACK,
  type GarmentType,
  type StarterRoutine,
  type WardrobeTrack,
} from "@/types/wardrobe";
import { computeScheduleDemand } from "./scheduleSizing";

/**
 * Computes deterministic starting garment counts from 5-tier coverage
 * ("days to cover") and climate using internal wear rates, crossover pooling,
 * and coach silhouette allocation.
 */
export function computeStarterCounts(
  routine: StarterRoutine = DEFAULT_STARTER_ROUTINE,
  track: WardrobeTrack = DEFAULT_WARDROBE_TRACK,
): Record<GarmentType, number> {
  return selectCoachSilhouettes(
    computeScheduleDemand(routine, track),
    routine,
    track,
  );
}
