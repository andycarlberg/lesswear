export {
  buildDefaultItemTitle,
  buildSeededCloset,
  buildStarterCapsule,
  type CuratedNeedColorAssignment,
  type CuratedNeedColorOptions,
  getEligibleSwatchesForGarment,
  getGarmentColorRotation,
  getStarterTemplateForGarment,
  getStarterTemplates,
  planCuratedNeedColors,
  planRoutineSync,
  type RoutineSyncPlan,
  type RoutineSyncPoolBreakdown,
  type RoutineSyncSilhouetteBreakdown,
  updateDefaultItemTitle,
} from "./capsuleAssembly";
export {
  type CommonToCanonicalFallback,
  type CommonToCanonicalFallbackOptions,
  type EffectiveSlotCandidate,
  findGarmentMaterialSwatch,
  findReductionLineage,
  type GamutReductionResult,
  getGarmentMaterialSwatches,
  type PickerColorTiers,
  type PickerSwatchTierEntry,
  type ReductionLineage,
  reduceToGarmentGamut,
  resolveCommonToCanonicalFallback,
  resolvePickerColorTiers,
  resolveRecordedFallbackLineage,
  resolveSlotCandidates,
} from "./gamutReduction";
export { isSeededItemId, STARTER_ID_PREFIX } from "./idAllocation";
export {
  type GetCoachGarmentRotationParams,
  getCoachGarmentRotation,
  type PlanCoachNeedColorAssignment,
  type PlanCoachNeedColorsOptions,
  planCoachNeedColors,
} from "./needColors";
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
export {
  getPalette,
  PALETTES,
  PALETTES_BY_ID,
  resolvePalette,
} from "./palettes";
export { computeStarterCounts } from "./pipeline";
export {
  type CoachSlotRequest,
  createRackLedger,
  createVividTracker,
  isNearFaceGarment,
  isStatementAllowed,
  type PlacedRackEntry,
  type RackLedger,
  resolveStatementCanonicalName,
  type VividTracker,
} from "./rackLedger";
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
  evaluateRetailAvailability,
  getAccentHueFitTier,
  getGarmentFinishLabel,
  getGarmentGamutReductionConfig,
  getGarmentMaterialDomain,
  getMultiFinishOptionsForGarment,
  getSwatchFinishAffinities,
  getSwatchFinishAffinitiesForGarment,
  isValidExplicitFinish,
  type ResolvedShoppabilityProfile,
  resolveEffectiveGarmentFinish,
  resolveShoppabilityProfile,
} from "./shoppability";
export {
  areZonesCoWearable,
  getActiveCoachPools,
  getFocalMultiplier,
  getGarmentPoolId,
  selectCoachSilhouettes,
} from "./silhouetteCoaching";
export {
  explainSwatchScore,
  getRepeatableCanonicalState,
  isSwatchFeasibleForSlot,
  type ScoreSlotOptions,
  type SwatchScoreContribution,
  scoreSwatchForSlot,
} from "./slotScoring";
export {
  computeSockDemand,
  isSockGarmentType,
  mintSockItem,
  type PlannedSockGroup,
  planSockGroups,
  resolveSockColor,
  sockSeasonFor,
  summarizeSockPairs,
} from "./sockItems";
export {
  type AllocateWardrobeColorsParams,
  allocateWardrobeColors,
} from "./styleCoach";
export {
  evaluateGarmentColorFit,
  evaluateGarmentStyling,
  getGarmentRepeatConfig,
  isFootwearLeadAllowed,
} from "./stylingRules";
export {
  CATALOG_RACK_CUE_BY_HEX,
  CATALOG_RACK_CUE_BY_LOWER_NAME,
  CATALOG_SWATCH_BY_ID,
  CATALOG_SWATCH_ID_BY_HEX,
  CATALOG_SWATCH_ID_BY_LOWER_NAME,
  CATALOG_SWATCH_IDS_BY_LANE,
  CATALOG_SWATCH_NAMES,
  CATALOG_VALUE_BY_HEX,
  CATALOG_VALUE_BY_LOWER_NAME,
  getFinishRackCueTemplate,
  getSwatchRackCueOverride,
  getWhiteMatteFallbackCue,
  VIVID_CATALOG_HEX_TO_NAME,
  VIVID_CATALOG_NAMES,
} from "./swatchIndex";
