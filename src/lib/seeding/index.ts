export { type SelectionOption, toOptionList } from "./options";
export {
  CLOSE_RUNNER_UP_DELTA,
  type DerivedColorProfile,
  deriveColorProfile,
  MAX_RECOMMENDER_SCORE,
  type PaletteRecommendation,
  recommendPalette,
  type ScoredPalette,
} from "./paletteRecommender";
export { computeStarterCounts } from "./pipeline";
export {
  computeScheduleDemand,
  type FunctionalPoolId,
  type FunctionalScheduleDemand,
  type GarmentPool,
  getGarmentPools,
  hasActiveRoutineTier,
  type StarterCapsuleSummary,
  summarizeStarterCapsule,
} from "./scheduleSizing";
export {
  evaluateShoppability,
  getAccentHueFitTier,
  getSwatchFinishAffinities,
  isFootwearLeadAllowed,
} from "./shoppability";
export {
  areZonesCoWearable,
  getActiveCoachPools,
  getFocalMultiplier,
  getGarmentPoolId,
  selectCoachSilhouettes,
} from "./silhouetteCoaching";
export {
  type AllocateWardrobeColorsParams,
  allocateWardrobeColors,
  type CoachSlotRequest,
  createVividTracker,
  type GetCoachGarmentRotationParams,
  getCoachGarmentRotation,
  isStatementAllowed,
  type PlacedRackEntry,
  type PlanCoachNeedColorAssignment,
  type PlanCoachNeedColorsOptions,
  planCoachNeedColors,
  type RackLedger,
  resolveStatementCanonicalName,
  type VividTracker,
} from "./styleCoach";
