import {
  AlertTriangle,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronRight,
  Coffee,
  Copy,
  Download,
  RefreshCw,
  RotateCcw,
  Trash2,
  Upload,
} from "lucide-react";
import {
  type ChangeEvent,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { GarmentIllustration } from "@/components/GarmentIllustration";
import { PaletteRecommender } from "@/components/PaletteRecommender";
import { PaletteTuningControls } from "@/components/PaletteTuningControls";
import { PwaInstallSection } from "@/components/PwaInstallSection";
import { RoutineSelector } from "@/components/RoutineSelector";
import { SUPPORT_URL } from "@/components/SiteFooter";
import { StorageSyncSection } from "@/components/StorageSyncSection";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { DEFAULT_STARTER_ROUTINE } from "@/data/routineOptions";
import type { StorageSyncController } from "@/hooks/useStorageSync";
import type { ItemColorUpdate } from "@/hooks/useWardrobeStore";
import { SWATCH_ROLE_LABEL } from "@/lib/color";
import { SEARCH_ENGINE_OPTIONS } from "@/lib/itemSearch";
import { findOffPaletteItems, planNeedRecolor } from "@/lib/paletteCohesion";
import { resolvePaletteTuning } from "@/lib/paletteTuning";
import { planSeedDrift } from "@/lib/seedDrift";
import {
  hasActiveRoutineTier,
  PALETTES,
  planRoutineSync,
  type RoutineSyncPoolBreakdown,
  type RoutineSyncSilhouetteBreakdown,
  recommendPalette,
  resolvePalette,
} from "@/lib/seeding";
import { buildShoppingContextMarkdown } from "@/lib/shoppingContext";
import type { ValidationResult } from "@/lib/storage";
import { cn } from "@/lib/utils";
import {
  getCategorySizePlaceholders,
  getMetalToneGuidance,
  WARDROBE_TRACK_OPTIONS,
} from "@/lib/wardrobeTracks";
import {
  type AppState,
  type ColorSwatch,
  DEFAULT_SEARCH_ENGINE,
  DEFAULT_WARDROBE_TRACK,
  type GarmentType,
  type ItemStatus,
  type PaletteId,
  type PaletteMoodTuning,
  type ReferenceProfile,
  SIZABLE_CATEGORIES,
  type SizableCategory,
  SOCK_GARMENT_TYPES,
  type StarterRoutine,
  type SwatchRole,
  type WardrobeItem,
  type WardrobeTrack,
} from "@/types/wardrobe";

export interface ReferenceViewProps {
  state: AppState;
  onUpdateProfile: (updates: Partial<ReferenceProfile>) => void;
  onResetAndReseed: (paletteId: PaletteId) => void;
  onResetAllData?: (() => boolean) | (() => void) | undefined;
  onSyncRoutine: (routine: StarterRoutine) => void;
  onExportJson: () => string;
  onImportJson: (raw: string) => ValidationResult;
  onSelectItem?:
    | ((item: WardrobeItem, triageQueueIds?: readonly string[]) => void)
    | undefined;
  onRecolorItems?: ((updates: readonly ItemColorUpdate[]) => void) | undefined;
  /** Present in the app shell; optional so isolated renders (tests) omit it. */
  onMarkColorEdited?: ((id: string) => void) | undefined;
  /** Present in the app shell; optional so isolated renders (tests) omit it. */
  storageSync?: StorageSyncController;
}

interface FeedbackMessage {
  kind: "success" | "error";
  text: string;
}

type RuleField = "customRules";

interface RuleSectionConfig {
  field: RuleField;
  label: string;
  description: string;
  placeholders: Record<WardrobeTrack, string>;
}

const SIZING_NOTES_PLACEHOLDERS_BY_TRACK: Record<WardrobeTrack, string> = {
  menswear:
    "e.g., Athletic thighs, prefer mid-rise; size up in Italian knitwear...",
  womenswear:
    'e.g., High-rise trousers, 27" ankle hem; petite sleeve length; size up in structured blazers...',
  "gender-neutral":
    'e.g., Relaxed boxy tops, mid-rise straight trousers, 29" inseam; size up for layering...',
};

const OFF_PALETTE_STATUS_ORDER: readonly ItemStatus[] = [
  "Owned",
  "Upgrade",
  "Need",
];
const MAX_OFF_PALETTE_SWATCH_DOTS = 6;
const MAX_SEED_DRIFT_SWATCH_DOTS = 6;

const SWATCH_GROUPS: ReadonlyArray<{ role: SwatchRole; label: string }> = [
  { role: "anchor", label: "Anchors" },
  { role: "top", label: "Tops & Layers" },
  { role: "accent", label: "Accents" },
];

const RULE_SECTIONS: readonly RuleSectionConfig[] = [
  {
    field: "customRules",
    label: "Personal Style Rules",
    description:
      "Capture fit preferences, fabric limits, or buying guardrails for shopping.",
    placeholders: {
      menswear:
        "e.g., Natural fibers only; skip dry-clean-only casual shirts...",
      womenswear:
        "e.g., Breathable natural fibers; midi hemlines; skip dry-clean-only everyday blouses...",
      "gender-neutral":
        "e.g., Natural fibers only; relaxed tailoring; skip overly tapered cuts or stiff collars...",
    },
  },
];

function formatBackupDate(date: Date): string {
  const year = String(date.getFullYear());
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function groupSwatchesByRole(
  swatches: readonly ColorSwatch[],
  role: SwatchRole,
): readonly ColorSwatch[] {
  return swatches.filter((swatch) => swatch.role === role);
}

function formatCoverageGapCopy(
  gaps: readonly ColorSwatch[],
): string | undefined {
  if (gaps.length === 0) {
    return undefined;
  }
  const names = gaps.map((swatch) => swatch.name);
  const last = names[names.length - 1];
  if (last === undefined) {
    return undefined;
  }
  if (names.length === 1) {
    return `${last} is in your palette but not your wardrobe.`;
  }
  return `${names.slice(0, -1).join(", ")} and ${last} are in your palette but not your wardrobe.`;
}

/**
 * Neutral count-only delta parts for a sync-breakdown row (issue #21).
 * `surplusSuffix` distinguishes silhouette copy from the pool-scoped variant.
 */
function formatSyncDeltaParts(
  toAddCount: number,
  toRemoveCount: number,
  protectedSurplusCount: number,
  surplusSuffix: string,
): readonly string[] {
  const parts: string[] = [];
  if (toAddCount > 0) {
    parts.push(`adds ${toAddCount}`);
  }
  if (toRemoveCount > 0) {
    parts.push(`removes ${toRemoveCount} unbought`);
  }
  if (protectedSurplusCount > 0) {
    const noun = protectedSurplusCount === 1 ? "piece" : "pieces";
    const verb = protectedSurplusCount === 1 ? "stays" : "stay";
    // "protected", not "Owned or Upgrade": a protected group can be an
    // unmatched Need sock group holding owned pairs or user-edited
    // targets/colors — no Owned status and no owned pairs at all.
    parts.push(
      `${protectedSurplusCount} extra protected ${noun} ${verb}${surplusSuffix}`,
    );
  }
  return parts;
}

function formatSilhouetteDeltaCopy(
  entry: RoutineSyncSilhouetteBreakdown,
): string {
  return formatSyncDeltaParts(
    entry.toAddCount,
    entry.toRemoveCount,
    entry.protectedSurplusCount,
    "",
  ).join(" · ");
}

function formatPoolDeltaCopy(pool: RoutineSyncPoolBreakdown): string {
  return [
    "interchangeable pool",
    `target ${pool.targetCount}`,
    ...formatSyncDeltaParts(
      pool.toAddCount,
      pool.toRemoveCount,
      pool.protectedSurplusCount,
      " in this pool",
    ),
  ].join(" · ");
}

/**
 * Unified disclosure row anatomy (issue #110): one row contract shared by the
 * off-palette and seed-drift panels. A card with a main region (button when
 * triage is available, static div otherwise) plus trailing split affordances
 * — `Update color` only where a plan target exists, `Keep` where a Keep
 * handler is wired. Accessible names are title-anchored so screen readers can
 * distinguish sibling row controls.
 */
interface DisclosureRowItem {
  readonly id: string;
  readonly title: string;
  readonly garmentType: GarmentType;
  readonly colorName: string;
  readonly colorHex: string;
  readonly status: ItemStatus;
}

interface DisclosureRowTarget {
  readonly fromName: string;
  readonly fromHex: string;
  readonly toSwatch: ColorSwatch;
}

interface DisclosureRowAffordance {
  readonly ariaLabel: string;
  readonly onTrigger: () => void;
}

interface DisclosureRowProps {
  readonly item: DisclosureRowItem;
  /**
   * Main region renders as a button when a select handler is wired or the
   * row carries an Update affordance (actionable); a static div otherwise
   * (informational rows without triage stay quiet).
   */
  readonly selectable: boolean;
  readonly onSelect?: (() => void) | undefined;
  /** From-to target line; absent rows show the current color only. */
  readonly target?: DisclosureRowTarget | undefined;
  /** Informational caption (drift surplus rows): Keep-only context copy. */
  readonly caption?: string | undefined;
  readonly update?: DisclosureRowAffordance | undefined;
  readonly keep?: DisclosureRowAffordance | undefined;
}

const DISCLOSURE_ROW_MAIN_CLASSES =
  "flex min-h-11 min-w-0 flex-1 items-center justify-between gap-2.5 px-2.5 py-2 text-left transition-colors";
const DISCLOSURE_ROW_TRAILING_CLASSES =
  "inline-flex min-h-11 shrink-0 items-center justify-center rounded-lg border border-hairline bg-surface px-3.5 py-2 text-xs font-medium text-ink transition-colors hover:bg-surface-muted";

function DisclosureRow({
  item,
  selectable,
  onSelect,
  target,
  caption,
  update,
  keep,
}: DisclosureRowProps) {
  const statusBadge =
    item.status === "Owned" ? (
      <span className="inline-flex items-center gap-1 rounded-full border border-hairline bg-surface-muted px-2 py-0.5 text-2xs font-medium text-ink">
        <Check className="h-3 w-3 shrink-0" aria-hidden="true" />
        <span>Owned</span>
      </span>
    ) : item.status === "Upgrade" ? (
      <span className="rounded-full border border-ink/25 bg-surface px-2 py-0.5 text-2xs font-medium text-ink">
        Upgrade
      </span>
    ) : (
      <span className="rounded-full border border-dashed border-hairline bg-canvas px-2 py-0.5 text-2xs font-medium text-ink-muted">
        Need
      </span>
    );

  const rowContent = (
    <>
      <div className="flex min-w-0 flex-col gap-1">
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            aria-hidden="true"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md border border-hairline bg-canvas p-1"
          >
            <GarmentIllustration
              garmentType={item.garmentType}
              fillHex={item.colorHex}
            />
          </span>
          <span className="min-w-0">
            <span className="block truncate text-sm font-medium text-ink">
              {item.title}
            </span>
            {target ? (
              <span className="mt-0.5 flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="h-3 w-3 shrink-0 rounded-full border border-ink/15"
                  style={{ backgroundColor: target.fromHex }}
                />
                <span className="truncate text-xs text-ink-muted">
                  {target.fromName}
                </span>
                <ArrowRight
                  className="h-3.5 w-3.5 shrink-0 text-ink-muted"
                  aria-hidden="true"
                />
                <span className="sr-only">to</span>
                <span
                  aria-hidden="true"
                  className="h-3 w-3 shrink-0 rounded-full border border-ink/15"
                  style={{ backgroundColor: target.toSwatch.hex }}
                />
                <span className="truncate text-xs font-medium text-ink">
                  {target.toSwatch.name}
                </span>
              </span>
            ) : (
              <span className="mt-0.5 flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="h-3 w-3 shrink-0 rounded-full border border-ink/15"
                  style={{ backgroundColor: item.colorHex }}
                />
                <span className="truncate text-xs text-ink-muted">
                  {item.colorName}
                </span>
              </span>
            )}
          </span>
        </div>
        {caption ? (
          <p className="text-xs leading-relaxed text-ink-muted">{caption}</p>
        ) : null}
      </div>
      <span className="flex shrink-0 items-center gap-1.5">
        {statusBadge}
        {selectable ? (
          <ChevronRight
            className="h-4 w-4 shrink-0 text-ink-muted"
            aria-hidden="true"
          />
        ) : null}
      </span>
    </>
  );

  return (
    <li className="flex items-stretch justify-between gap-1.5 rounded-lg border border-hairline bg-surface pr-1.5">
      {selectable || update ? (
        <button
          type="button"
          onClick={onSelect}
          className={cn(
            DISCLOSURE_ROW_MAIN_CLASSES,
            "hover:border-ink/35 hover:bg-surface-muted/60",
          )}
        >
          {rowContent}
        </button>
      ) : (
        <div className={DISCLOSURE_ROW_MAIN_CLASSES}>{rowContent}</div>
      )}
      {update ? (
        <button
          type="button"
          onClick={update.onTrigger}
          aria-label={update.ariaLabel}
          className={DISCLOSURE_ROW_TRAILING_CLASSES}
        >
          Update color
        </button>
      ) : null}
      {keep ? (
        <button
          type="button"
          onClick={keep.onTrigger}
          aria-label={keep.ariaLabel}
          className={DISCLOSURE_ROW_TRAILING_CLASSES}
        >
          Keep
        </button>
      ) : null}
    </li>
  );
}

export function ReferenceView({
  state,
  onUpdateProfile,
  onResetAndReseed,
  onResetAllData,
  onSyncRoutine,
  onExportJson,
  onImportJson,
  onSelectItem,
  onRecolorItems,
  onMarkColorEdited,
  storageSync,
}: ReferenceViewProps) {
  const fieldIdPrefix = useId();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const paletteHeadingRef = useRef<HTMLHeadingElement>(null);
  const offPaletteToggleRef = useRef<HTMLButtonElement>(null);
  // Off-palette focus restoration: per-row Keep handlers set this signal, and
  // only the row-signature effect below consumes it (#112, mirroring #114).
  const offPaletteRowResolvedRef = useRef(false);
  const seedDriftToggleRef = useRef<HTMLButtonElement>(null);
  const recolorConfirmedRef = useRef(false);
  // Seed-drift focus restoration: the per-row handlers and the bulk-confirm
  // dialog each carry their own signal ref, and each is consumed only by its
  // own mechanism (the row-signature effect vs. the dialog's
  // onCloseAutoFocus) — they must never consume each other's signal (#114).
  const seedDriftRowResolvedRef = useRef(false);
  const seedDriftBulkConfirmedRef = useRef(false);
  const isMountedRef = useRef(true);
  const importEpochRef = useRef(0);
  const [copyFeedback, setCopyFeedback] = useState<FeedbackMessage | null>(
    null,
  );
  const [importFeedback, setImportFeedback] = useState<FeedbackMessage | null>(
    null,
  );
  const [reseedDialogOpen, setReseedDialogOpen] = useState(false);
  const [reseedConfirmed, setReseedConfirmed] = useState(false);
  const [reseedBackupRequested, setReseedBackupRequested] = useState(false);
  // Issue #109: an acknowledgment describes the blast radius the user saw.
  // If the wardrobe changes while the dialog is open — e.g. an in-flight
  // backup import committing — the stale acknowledgment must not stay valid
  // for a closet it never described, and a backup downloaded before the
  // change no longer reflects what a re-seed would destroy, so its
  // "requested" feedback resets too.
  const lastSeenReseedItemsRef = useRef(state.items);
  useEffect(() => {
    if (lastSeenReseedItemsRef.current !== state.items) {
      lastSeenReseedItemsRef.current = state.items;
      setReseedConfirmed(false);
      setReseedBackupRequested(false);
    }
  }, [state.items]);
  const [resetDialogOpen, setResetDialogOpen] = useState(false);
  const [resetConfirmed, setResetConfirmed] = useState(false);
  const [resetBackupRequested, setResetBackupRequested] = useState(false);
  const resetDialogStateRef = useRef<AppState | null>(null);
  useEffect(() => {
    if (!resetDialogOpen) {
      resetDialogStateRef.current = null;
      return;
    }
    if (
      resetDialogStateRef.current !== null &&
      resetDialogStateRef.current !== state
    ) {
      setResetConfirmed(false);
      setResetBackupRequested(false);
    }
    resetDialogStateRef.current = state;
  }, [resetDialogOpen, state]);
  const [offPaletteOpen, setOffPaletteOpen] = useState(false);
  const [recolorDialogOpen, setRecolorDialogOpen] = useState(false);
  const [seedDriftOpen, setSeedDriftOpen] = useState(false);
  const [seedDriftDialogOpen, setSeedDriftDialogOpen] = useState(false);
  const [syncBreakdownOpen, setSyncBreakdownOpen] = useState(false);
  const [offPaletteStatusFilter, setOffPaletteStatusFilter] = useState<
    "All" | ItemStatus
  >("All");
  const [seedDriftStatusFilter, setSeedDriftStatusFilter] = useState<
    "All" | ItemStatus
  >("All");

  const totalItemCount = state.items.length;
  const ownedItemCount = state.items.filter(
    (item) => item.status === "Owned",
  ).length;
  const upgradeItemCount = state.items.filter(
    (item) => item.status === "Upgrade",
  ).length;
  // Issue #109: a Need sock group can hold recorded pairs (ownedCount > 0
  // while the target is unmet), so partial ownership must also gate the
  // destructive re-seed acknowledgment — replacing the capsule would
  // otherwise silently discard those pairs.
  const investedSockGroupCount = state.items.filter(
    (item) =>
      SOCK_GARMENT_TYPES.some((sockType) => sockType === item.garmentType) &&
      item.status === "Need" &&
      (item.ownedCount ?? 0) > 0,
  ).length;
  const investedItemCount =
    ownedItemCount + upgradeItemCount + investedSockGroupCount;
  const requiresReseedAck = investedItemCount > 0;
  const canConfirmReseed = !requiresReseedAck || reseedConfirmed;
  const investedBreakdown = [
    ...(ownedItemCount > 0 ? [`${ownedItemCount} Owned`] : []),
    ...(upgradeItemCount > 0 ? [`${upgradeItemCount} Upgrade`] : []),
    ...(investedSockGroupCount > 0
      ? [
          `${investedSockGroupCount} sock group${
            investedSockGroupCount === 1 ? "" : "s"
          } with owned pairs`,
        ]
      : []),
  ].join(" and ");

  const {
    colorAppetite: activeColorAppetite,
    vibrancy: activeVibrancy,
    harmony: activeHarmony,
  } = resolvePaletteTuning(state.profile);
  const activeTuning: PaletteMoodTuning = {
    vibrancy: activeVibrancy,
    harmony: activeHarmony,
  };
  const activePalette = resolvePalette(
    state.profile.activePaletteId,
    activeColorAppetite,
    activeTuning,
  );
  const activeTrack = state.profile.wardrobeTrack ?? DEFAULT_WARDROBE_TRACK;
  const offPaletteItems = findOffPaletteItems(state.items, activePalette);
  const needRecolorPlan = planNeedRecolor(state.items, activePalette, {
    colorAppetite: activeColorAppetite,
    tuning: activeTuning,
    wardrobeTrack: activeTrack,
  });
  if (needRecolorPlan.length < 2 && recolorDialogOpen) {
    setRecolorDialogOpen(false);
  }
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      importEpochRef.current += 1;
    };
  }, []);

  useEffect(() => {
    if (needRecolorPlan.length < 2 && recolorConfirmedRef.current) {
      recolorConfirmedRef.current = false;
      const target = offPaletteToggleRef.current ?? paletteHeadingRef.current;
      target?.focus();
    }
  }, [needRecolorPlan.length]);
  const offPalettePanelId = `${fieldIdPrefix}-off-palette-panel`;
  const offPaletteSwatches: string[] = [];
  const seenOffPaletteHexes = new Set<string>();
  const offPaletteStatusCounts: Record<ItemStatus, number> = {
    Need: 0,
    Owned: 0,
    Upgrade: 0,
  };
  for (const item of offPaletteItems) {
    offPaletteStatusCounts[item.status] += 1;
    const normalizedHex = item.colorHex.trim().toUpperCase();
    if (!seenOffPaletteHexes.has(normalizedHex)) {
      seenOffPaletteHexes.add(normalizedHex);
      offPaletteSwatches.push(item.colorHex);
    }
  }
  const presentOffPaletteStatuses = OFF_PALETTE_STATUS_ORDER.filter(
    (status) => offPaletteStatusCounts[status] > 0,
  );
  const offPaletteBreakdown = presentOffPaletteStatuses
    .map((status) => `${offPaletteStatusCounts[status]} ${status}`)
    .join(" · ");
  const effectiveOffPaletteStatusFilter =
    offPaletteStatusFilter !== "All" &&
    offPaletteStatusCounts[offPaletteStatusFilter] > 0
      ? offPaletteStatusFilter
      : "All";
  const filteredOffPaletteItems =
    effectiveOffPaletteStatusFilter === "All"
      ? offPaletteItems
      : offPaletteItems.filter(
          (item) => item.status === effectiveOffPaletteStatusFilter,
        );
  const visibleOffPaletteSwatches = offPaletteSwatches.slice(
    0,
    MAX_OFF_PALETTE_SWATCH_DOTS,
  );
  const overflowOffPaletteSwatchCount = Math.max(
    0,
    offPaletteSwatches.length - MAX_OFF_PALETTE_SWATCH_DOTS,
  );
  // Per-row plan targets (#110): a row is actionable only when the recolor
  // planner carries an entry for it (Owned/Upgrade pieces and sock groups are
  // never planned), matched by item id.
  const needRecolorPlanById = new Map(
    needRecolorPlan.map((change) => [change.item.id, change] as const),
  );
  const filteredOffPaletteTriageIds = [
    ...new Set(filteredOffPaletteItems.map((entry) => entry.id)),
  ];
  // Seed-drift rows carry a reduced item shape (SeedDriftItem); the triage
  // call resolves the full wardrobe item by id so onSelectItem keeps its
  // WardrobeItem contract.
  const wardrobeItemById = new Map(
    state.items.map((item) => [item.id, item] as const),
  );
  // Three-variant intro copy (#112): the Keep sentence only appears when the
  // Keep affordance actually renders.
  const offPaletteIntroCopy = onSelectItem
    ? onMarkColorEdited
      ? "Items stay untouched when you switch palettes. Select any piece to re-color it, or Keep a piece to leave its color as-is. Kept pieces leave this list."
      : "Items stay untouched when you switch palettes. Select any piece to re-color it."
    : "Items stay untouched when you switch palettes.";
  const savedGuideAnswers = state.profile.paletteGuideAnswers;
  const savedRecommendation = savedGuideAnswers
    ? recommendPalette(
        {
          ...savedGuideAnswers,
          colorAppetite: activeColorAppetite,
        },
        activeTuning,
      )
    : null;
  const activeSearchEngine =
    state.profile.searchEngine ?? DEFAULT_SEARCH_ENGINE;
  const sizePlaceholders = getCategorySizePlaceholders(activeTrack);
  const currentRoutine =
    state.profile.starterRoutine ?? DEFAULT_STARTER_ROUTINE;
  const syncPlan = planRoutineSync(
    state.items,
    activePalette.id,
    currentRoutine,
    activeColorAppetite,
    activeTuning,
    activeTrack,
  );
  const hasSyncChanges =
    syncPlan.toAdd.length > 0 ||
    syncPlan.toRemoveIds.length > 0 ||
    syncPlan.sockTargetUpdates.length > 0;
  const canSyncRoutine = hasActiveRoutineTier(currentRoutine);
  const isSyncReady = hasSyncChanges && canSyncRoutine;
  // The disclosure renders silhouette/pool rows only — a target-only plan
  // keeps Sync enabled but shows no empty breakdown.
  const hasSyncBreakdown =
    canSyncRoutine &&
    (syncPlan.silhouetteBreakdown.length > 0 ||
      syncPlan.poolBreakdown.length > 0 ||
      (!hasSyncChanges && syncPlan.protectedSurplusCount > 0));
  const syncBreakdownPanelId = `${fieldIdPrefix}-sync-breakdown-panel`;

  const seedDriftPlan = useMemo(
    () =>
      planSeedDrift({
        items: state.items,
        paletteId: activePalette.id,
        routine: currentRoutine,
        colorAppetite: activeColorAppetite,
        tuning: { vibrancy: activeVibrancy, harmony: activeHarmony },
        track: activeTrack,
      }),
    [
      state.items,
      activePalette.id,
      currentRoutine,
      activeColorAppetite,
      activeVibrancy,
      activeHarmony,
      activeTrack,
    ],
  );
  const seedDriftSuggestions = [...seedDriftPlan.suggestions].sort(
    (first, second) =>
      OFF_PALETTE_STATUS_ORDER.indexOf(first.item.status) -
      OFF_PALETTE_STATUS_ORDER.indexOf(second.item.status),
  );
  const seedDriftActionableRows = seedDriftSuggestions.filter(
    (row) => !row.informational,
  );
  const seedDriftActionableCount = seedDriftActionableRows.length;
  const seedDriftGapCopy = formatCoverageGapCopy(seedDriftPlan.coverageGaps);
  const seedDriftPanelId = `${fieldIdPrefix}-seed-drift-panel`;
  const seedDriftSwatches: string[] = [];
  const seenSeedDriftHexes = new Set<string>();
  // One protected piece can legitimately represent several deficit colors
  // informationally; the header and status breakdown count physical pieces,
  // not rows.
  const seedDriftStatusById = new Map<string, ItemStatus>();
  for (const row of seedDriftSuggestions) {
    seedDriftStatusById.set(row.item.id, row.item.status);
    const normalizedHex = row.toSwatch.hex.trim().toUpperCase();
    if (!seenSeedDriftHexes.has(normalizedHex)) {
      seenSeedDriftHexes.add(normalizedHex);
      seedDriftSwatches.push(row.toSwatch.hex);
    }
  }
  const seedDriftStatusCounts: Record<ItemStatus, number> = {
    Need: 0,
    Owned: 0,
    Upgrade: 0,
  };
  for (const status of seedDriftStatusById.values()) {
    seedDriftStatusCounts[status] += 1;
  }
  const presentSeedDriftStatuses = OFF_PALETTE_STATUS_ORDER.filter(
    (status) => seedDriftStatusCounts[status] > 0,
  );
  const seedDriftBreakdown = presentSeedDriftStatuses
    .map((status) => `${seedDriftStatusCounts[status]} ${status}`)
    .join(" · ");
  const visibleSeedDriftSwatches = seedDriftSwatches.slice(
    0,
    MAX_SEED_DRIFT_SWATCH_DOTS,
  );
  const overflowSeedDriftSwatchCount = Math.max(
    0,
    seedDriftSwatches.length - MAX_SEED_DRIFT_SWATCH_DOTS,
  );
  const seedDriftCount = seedDriftStatusById.size;
  const hasSeedDriftDisclosure = seedDriftCount > 0;
  const hasSeedDriftGapsOnly =
    seedDriftCount === 0 && seedDriftPlan.coverageGaps.length > 0;
  // Status pills (#110): the same filter contract as the off-palette panel.
  // Filtering drives the rendered rows and the triage queue only — header
  // counts and swatch dots always reflect the unfiltered plan.
  const effectiveSeedDriftStatusFilter =
    seedDriftStatusFilter !== "All" &&
    seedDriftStatusCounts[seedDriftStatusFilter] > 0
      ? seedDriftStatusFilter
      : "All";
  const filteredSeedDriftRows =
    effectiveSeedDriftStatusFilter === "All"
      ? seedDriftSuggestions
      : seedDriftSuggestions.filter(
          (row) => row.item.status === effectiveSeedDriftStatusFilter,
        );
  // A representative piece can serve several deficit colors, so the visible
  // triage queue is deduped while keeping display order.
  const filteredDriftRowIds = [
    ...new Set(filteredSeedDriftRows.map((row) => row.item.id)),
  ];
  // Three-variant intro copy (#110). The drift rows always carry Update/Keep
  // affordances (optional-invoked), so the full variant keys on the recolor
  // and Keep handlers being wired, the Select-only variant on a triage
  // handler without them.
  const seedDriftIntroCopy =
    onRecolorItems && onMarkColorEdited
      ? `The starter capsule for ${activePalette.name} was updated after some of these pieces were added. Select any piece to review it, or Update color to apply the suggestion. Keep a piece to leave it as-is. Kept pieces leave this list.`
      : onSelectItem
        ? `The starter capsule for ${activePalette.name} was updated after some of these pieces were added. Select any piece to review it.`
        : `The starter capsule for ${activePalette.name} was updated after some of these pieces were added.`;

  if (seedDriftDialogOpen && seedDriftActionableCount < 2) {
    setSeedDriftDialogOpen(false);
  }
  // Key focus restoration on the full row signature, not the row count: a
  // resolution can replace the representative piece without changing how many
  // rows render (Keep dismisses the first informational row and another
  // protected piece takes over). An empty signature means the plan emptied,
  // which also means the disclosure unmounted and its toggle ref is null, so
  // a single toggle-??-heading expression covers both branches. Per-row only:
  // bulk-confirm restores are handled by the dialog's own onCloseAutoFocus
  // with its dedicated ref, so this effect never fires while the dialog
  // remains open (#114).
  const seedDriftRowSignature = seedDriftSuggestions
    .map((row) => `${row.item.id}:${row.toSwatch.hex}`)
    .join("|");
  // biome-ignore lint/correctness/useExhaustiveDependencies: seedDriftRowSignature keys the effect to re-run on row changes; it is intentionally a signal, not a value read in the body (#114)
  useEffect(() => {
    if (!seedDriftRowResolvedRef.current) {
      return;
    }
    seedDriftRowResolvedRef.current = false;
    const target = seedDriftToggleRef.current ?? paletteHeadingRef.current;
    target?.focus();
  }, [seedDriftRowSignature]);

  // Off-palette row focus restoration (#112), mirroring the seed-drift
  // pattern above: keyed on the unfiltered row signature so it fires
  // regardless of the active status pill. Covers "row dismissed, panel
  // stays" (toggle ref) and "last piece kept, disclosure unmounts" (toggle
  // ref is null -> heading).
  const offPaletteRowSignature = offPaletteItems
    .map((item) => item.id)
    .join("|");
  // biome-ignore lint/correctness/useExhaustiveDependencies: offPaletteRowSignature keys the effect to re-run on row changes; it is intentionally a signal, not a value read in the body (#112)
  useEffect(() => {
    if (!offPaletteRowResolvedRef.current) {
      return;
    }
    offPaletteRowResolvedRef.current = false;
    const target = offPaletteToggleRef.current ?? paletteHeadingRef.current;
    target?.focus();
  }, [offPaletteRowSignature]);

  function formatSyncSummary(): string {
    const parts: string[] = [];
    if (syncPlan.toAdd.length > 0) {
      const noun = syncPlan.toAdd.length === 1 ? "piece" : "pieces";
      parts.push(`Adds ${syncPlan.toAdd.length} Need ${noun}`);
    }
    if (syncPlan.toRemoveIds.length > 0) {
      const noun = syncPlan.toRemoveIds.length === 1 ? "piece" : "pieces";
      parts.push(
        `Removes ${syncPlan.toRemoveIds.length} unbought Need ${noun}`,
      );
    }
    if (syncPlan.sockTargetUpdates.length > 0) {
      // "groups", not "target groups": a correction may be season-only
      // (climate change re-weights crew seasons without moving the pair
      // target), so the wording covers both.
      const noun = syncPlan.sockTargetUpdates.length === 1 ? "group" : "groups";
      parts.push(`Adjusts ${syncPlan.sockTargetUpdates.length} sock ${noun}`);
    }
    return `${parts.join(" · ")}. Owned, Upgrade, and edited pieces stay untouched.`;
  }

  function formatSyncStatus(): string {
    if (!canSyncRoutine) {
      return "Select at least one active style below before syncing your roadmap.";
    }
    if (hasSyncChanges) {
      return formatSyncSummary();
    }
    if (syncPlan.protectedSurplusCount > 0) {
      const noun = syncPlan.protectedSurplusCount === 1 ? "piece" : "pieces";
      const verb = syncPlan.protectedSurplusCount === 1 ? "stays" : "stay";
      return `Nothing to change—${syncPlan.protectedSurplusCount} extra protected ${noun} above this routine ${verb} untouched.`;
    }
    return "Your wardrobe already matches this routine.";
  }

  async function handleCopyShoppingContext() {
    const markdown = buildShoppingContextMarkdown(state);

    if (
      typeof navigator === "undefined" ||
      !navigator.clipboard ||
      typeof navigator.clipboard.writeText !== "function"
    ) {
      setCopyFeedback({
        kind: "error",
        text: "Clipboard access is unavailable in this browser.",
      });
      return;
    }

    try {
      await navigator.clipboard.writeText(markdown);
      setCopyFeedback({
        kind: "success",
        text: "Copied shopping list to clipboard.",
      });
    } catch (error) {
      const detail = error instanceof Error ? error.message : "Unknown error";
      setCopyFeedback({
        kind: "error",
        text: `Could not copy shopping list: ${detail}`,
      });
    }
  }

  function handleExportJson() {
    const rawJson = onExportJson();
    const blob = new Blob([rawJson], { type: "application/json" });
    const url = URL.createObjectURL(blob);

    try {
      const link = document.createElement("a");
      link.href = url;
      link.download = `lesswear-backup-${formatBackupDate(new Date())}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  const searchHeadingId = `${fieldIdPrefix}-search-heading`;
  const sizingHeadingId = `${fieldIdPrefix}-sizing-heading`;
  const sizingNotesId = `${fieldIdPrefix}-sizingNotes`;
  const sizingNotesDescId = `${fieldIdPrefix}-sizingNotes-desc`;

  function handleCategorySizeChange(category: SizableCategory, value: string) {
    onUpdateProfile({
      categorySizes: {
        ...state.profile.categorySizes,
        [category]: value,
      },
    });
  }

  function handleReseedOpenChange(open: boolean) {
    setReseedDialogOpen(open);
    setReseedConfirmed(false);
    setReseedBackupRequested(false);
  }

  function handleReseedBackup() {
    handleExportJson();
    setReseedBackupRequested(true);
  }

  function handleResetOpenChange(open: boolean) {
    setResetDialogOpen(open);
    setResetConfirmed(false);
    setResetBackupRequested(false);
  }

  function handleResetBackup() {
    handleExportJson();
    setResetBackupRequested(true);
  }

  function handleImportClick() {
    fileInputRef.current?.click();
  }

  const isSyncBusy =
    storageSync !== undefined && storageSync.busyAction !== "none";

  function handleResetConfirm() {
    if (isSyncBusy) {
      return;
    }
    const didReset = onResetAllData?.();
    if (didReset !== false) {
      importEpochRef.current += 1;
    }
  }

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) {
      return;
    }

    const importEpoch = ++importEpochRef.current;
    const isImportStillValid = () =>
      isMountedRef.current && importEpochRef.current === importEpoch;

    try {
      const raw = await file.text();
      if (!isImportStillValid()) {
        return;
      }
      const result = onImportJson(raw);
      if (!isImportStillValid()) {
        return;
      }
      if (result.ok) {
        const count = result.state.items.length;
        const noun = count === 1 ? "item" : "items";
        setImportFeedback({
          kind: "success",
          text: `Imported ${count} ${noun} from backup.`,
        });
      } else {
        setImportFeedback({
          kind: "error",
          text: result.error,
        });
      }
    } catch (error) {
      if (!isImportStillValid()) {
        return;
      }
      const detail = error instanceof Error ? error.message : "Unknown error";
      setImportFeedback({
        kind: "error",
        text: `Could not read backup file: ${detail}`,
      });
    }
  }

  return (
    <div className="space-y-6">
      <h1 className="sr-only">Profile</h1>
      <section
        aria-labelledby={`${fieldIdPrefix}-palette-heading`}
        className="rounded-xl border border-hairline bg-surface p-5 sm:p-6"
      >
        <div className="flex flex-col gap-1 border-b border-hairline pb-4">
          <h2
            ref={paletteHeadingRef}
            tabIndex={-1}
            id={`${fieldIdPrefix}-palette-heading`}
            className="text-base font-semibold tracking-tight text-ink focus:outline-none"
          >
            Active Color Palette
          </h2>
          <p className="text-sm text-ink-muted">
            Switching palettes updates your color guardrails and swatch picker
            without altering existing wardrobe items.
          </p>
        </div>

        <div className="mt-4 flex flex-col gap-3 rounded-lg border border-hairline bg-canvas/60 px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:px-4">
          <p className="text-xs leading-relaxed text-ink-muted">
            {canSyncRoutine
              ? `Want a fresh starter wardrobe tuned to ${activePalette.name}?`
              : "Select at least one active style in Wardrobe Routine below before re-seeding."}
          </p>

          <AlertDialog
            open={reseedDialogOpen}
            onOpenChange={handleReseedOpenChange}
          >
            <AlertDialogTrigger asChild>
              <button
                type="button"
                disabled={!canSyncRoutine}
                className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-md border border-hairline bg-canvas px-4 py-2 text-sm font-medium text-ink transition-colors enabled:hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-45"
              >
                <RotateCcw className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Re-seed starter capsule in {activePalette.name}</span>
              </button>
            </AlertDialogTrigger>

            <AlertDialogContent className="sm:max-w-lg">
              <AlertDialogHeader>
                <AlertDialogTitle className="flex items-center gap-2">
                  <AlertTriangle
                    className="h-5 w-5 shrink-0 text-danger"
                    aria-hidden="true"
                  />
                  <span>Re-seed starter capsule in {activePalette.name}?</span>
                </AlertDialogTitle>
                <AlertDialogDescription>
                  Replaces all {totalItemCount}{" "}
                  {totalItemCount === 1 ? "item" : "items"} with a fresh starter
                  capsule in {activePalette.name}, starting every piece at Need.
                  Your saved sizes, sizing notes, socks &amp; hosiery rules,
                  personal style rules, and Palette Guide answers stay intact.
                </AlertDialogDescription>
              </AlertDialogHeader>

              <div className="mt-4 rounded-lg border border-danger/30 bg-danger/5 px-3.5 py-3 text-xs leading-relaxed text-ink">
                {requiresReseedAck ? (
                  <p>
                    <strong className="font-semibold text-danger">
                      This cannot be undone.
                    </strong>{" "}
                    Your {investedBreakdown}{" "}
                    {investedItemCount === 1 ? "piece" : "pieces"} (along with
                    any custom colors or per-item notes) will be permanently
                    removed.
                  </p>
                ) : (
                  <p>
                    <strong className="font-semibold text-danger">
                      This replaces your current list.
                    </strong>{" "}
                    All {totalItemCount} unbought Need{" "}
                    {totalItemCount === 1 ? "item" : "items"} (including any
                    custom edits) will be replaced.
                  </p>
                )}
              </div>

              {totalItemCount > 0 ? (
                <div className="mt-3 flex flex-col gap-2 rounded-lg border border-hairline bg-canvas/60 px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between">
                  <p aria-live="polite" className="text-xs text-ink-muted">
                    {reseedBackupRequested
                      ? "Backup download requested—verify the saved file before re-seeding."
                      : "Save a copy before replacing your wardrobe?"}
                  </p>
                  <button
                    type="button"
                    onClick={handleReseedBackup}
                    className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-md border border-hairline bg-surface px-3.5 py-2 text-xs font-medium text-ink transition-colors hover:bg-surface-muted"
                  >
                    {reseedBackupRequested ? (
                      <Check
                        className="h-3.5 w-3.5 shrink-0"
                        aria-hidden="true"
                      />
                    ) : (
                      <Download
                        className="h-3.5 w-3.5 shrink-0"
                        aria-hidden="true"
                      />
                    )}
                    <span>
                      {reseedBackupRequested
                        ? "Backup download requested"
                        : "Download backup JSON"}
                    </span>
                  </button>
                </div>
              ) : null}

              {requiresReseedAck ? (
                <label
                  htmlFor={`${fieldIdPrefix}-reseed-ack`}
                  className="mt-3 flex min-h-11 cursor-pointer items-start gap-2.5 rounded-lg border border-hairline bg-canvas px-3.5 py-2.5 text-xs leading-relaxed text-ink"
                >
                  <input
                    id={`${fieldIdPrefix}-reseed-ack`}
                    type="checkbox"
                    checked={reseedConfirmed}
                    onChange={(event) =>
                      setReseedConfirmed(event.target.checked)
                    }
                    className="mt-0.5 h-4 w-4 shrink-0 accent-danger"
                  />
                  <span>
                    I understand this permanently replaces my{" "}
                    {investedBreakdown}{" "}
                    {investedItemCount === 1 ? "piece" : "pieces"}.
                  </span>
                </label>
              ) : null}

              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction
                  disabled={!canConfirmReseed}
                  onClick={() => {
                    importEpochRef.current += 1;
                    onResetAndReseed(activePalette.id);
                  }}
                  className="bg-danger text-surface disabled:cursor-not-allowed disabled:opacity-45"
                >
                  Re-seed starter capsule
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>

        {offPaletteItems.length > 0 ? (
          <div className="mt-3 rounded-lg border border-hairline bg-canvas/60">
            <button
              ref={offPaletteToggleRef}
              type="button"
              aria-expanded={offPaletteOpen}
              aria-controls={offPalettePanelId}
              onClick={() => setOffPaletteOpen((prev) => !prev)}
              className="flex min-h-11 w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-surface-muted/50 sm:px-4"
            >
              <span className="min-w-0 space-y-1">
                <span className="block text-xs font-medium text-ink">
                  {offPaletteItems.length}{" "}
                  {offPaletteItems.length === 1 ? "item" : "items"} outside{" "}
                  {activePalette.name}
                </span>
                <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                  <span
                    aria-hidden="true"
                    className="inline-flex items-center gap-1"
                  >
                    {visibleOffPaletteSwatches.map((hex) => (
                      <span
                        key={hex}
                        className="h-3.5 w-3.5 rounded-full border border-ink/15"
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                    {overflowOffPaletteSwatchCount > 0 ? (
                      <span className="text-2xs font-medium text-ink-muted">
                        +{overflowOffPaletteSwatchCount}
                      </span>
                    ) : null}
                  </span>
                  <span className="text-xs text-ink-muted">
                    {offPaletteBreakdown}
                  </span>
                </span>
              </span>
              <span className="inline-flex shrink-0 items-center gap-1.5 text-xs font-medium text-ink-muted">
                <span>{offPaletteOpen ? "Hide" : "Review"}</span>
                <ChevronDown
                  className={cn(
                    "h-4 w-4 transition-transform",
                    offPaletteOpen && "rotate-180",
                  )}
                  aria-hidden="true"
                />
              </span>
            </button>

            {offPaletteOpen ? (
              <div
                id={offPalettePanelId}
                className="border-t border-hairline px-3.5 py-3 sm:px-4"
              >
                <p className="text-xs leading-relaxed text-ink-muted">
                  {offPaletteIntroCopy}
                </p>

                {presentOffPaletteStatuses.length > 1 ? (
                  <fieldset className="mt-3 flex flex-wrap gap-1.5 border-0 p-0">
                    <legend className="sr-only">
                      Filter off-palette items by status
                    </legend>
                    <button
                      type="button"
                      aria-pressed={effectiveOffPaletteStatusFilter === "All"}
                      onClick={() => setOffPaletteStatusFilter("All")}
                      className={cn(
                        "inline-flex min-h-11 items-center rounded-lg border px-3 text-xs font-medium transition-colors",
                        effectiveOffPaletteStatusFilter === "All"
                          ? "border-ink bg-surface-muted text-ink"
                          : "border-hairline bg-surface text-ink-muted hover:text-ink",
                      )}
                    >
                      All ({offPaletteItems.length})
                    </button>
                    {presentOffPaletteStatuses.map((status) => {
                      const isActive =
                        effectiveOffPaletteStatusFilter === status;
                      return (
                        <button
                          key={status}
                          type="button"
                          aria-pressed={isActive}
                          onClick={() => setOffPaletteStatusFilter(status)}
                          className={cn(
                            "inline-flex min-h-11 items-center rounded-lg border px-3 text-xs font-medium transition-colors",
                            isActive
                              ? "border-ink bg-surface-muted text-ink"
                              : "border-hairline bg-surface text-ink-muted hover:text-ink",
                          )}
                        >
                          {status} ({offPaletteStatusCounts[status]})
                        </button>
                      );
                    })}
                  </fieldset>
                ) : null}

                <ul
                  // biome-ignore lint/a11y/noNoninteractiveTabindex: Scrollable region needs keyboard access per axe-core scrollable-region-focusable
                  tabIndex={0}
                  aria-label={`Items outside ${activePalette.name}`}
                  className="mt-3 grid max-h-96 grid-cols-1 gap-2 overflow-y-auto pr-0.5 rounded-lg focus:outline-none focus-visible:ring-1 focus-visible:ring-ink"
                >
                  {filteredOffPaletteItems.map((item) => {
                    const change = needRecolorPlanById.get(item.id);
                    return (
                      <DisclosureRow
                        key={item.id}
                        item={item}
                        selectable={onSelectItem !== undefined}
                        onSelect={
                          onSelectItem
                            ? () =>
                                onSelectItem(item, filteredOffPaletteTriageIds)
                            : undefined
                        }
                        target={
                          change
                            ? {
                                fromName: item.colorName,
                                fromHex: item.colorHex,
                                toSwatch: change.targetSwatch,
                              }
                            : undefined
                        }
                        update={
                          change && onRecolorItems
                            ? {
                                ariaLabel: `Update color: ${item.title} to ${change.targetSwatch.name}`,
                                onTrigger: () => {
                                  offPaletteRowResolvedRef.current = true;
                                  onRecolorItems([
                                    {
                                      id: change.item.id,
                                      colorName: change.targetSwatch.name,
                                      colorHex: change.targetSwatch.hex,
                                      ...(change.nextTitle !== undefined
                                        ? { title: change.nextTitle }
                                        : {}),
                                    },
                                  ]);
                                },
                              }
                            : undefined
                        }
                        keep={
                          onMarkColorEdited
                            ? {
                                ariaLabel: `Keep ${item.title} as-is`,
                                onTrigger: () => {
                                  offPaletteRowResolvedRef.current = true;
                                  onMarkColorEdited(item.id);
                                },
                              }
                            : undefined
                        }
                      />
                    );
                  })}
                </ul>

                {needRecolorPlan.length > 1 && onRecolorItems ? (
                  <div className="mt-3">
                    <AlertDialog
                      open={recolorDialogOpen && needRecolorPlan.length > 1}
                      onOpenChange={setRecolorDialogOpen}
                    >
                      <AlertDialogTrigger asChild>
                        <button
                          type="button"
                          className="inline-flex min-h-11 items-center justify-center rounded-lg border border-hairline bg-surface px-3.5 py-2 text-xs font-medium text-ink transition-colors hover:bg-surface-muted"
                        >
                          Update {needRecolorPlan.length} unbought Need pieces
                          to {activePalette.name}
                        </button>
                      </AlertDialogTrigger>

                      <AlertDialogContent
                        className="sm:max-w-lg"
                        onCloseAutoFocus={(event) => {
                          if (!recolorConfirmedRef.current) {
                            return;
                          }
                          recolorConfirmedRef.current = false;
                          event.preventDefault();
                          const target =
                            offPaletteToggleRef.current ??
                            paletteHeadingRef.current;
                          target?.focus();
                        }}
                      >
                        <AlertDialogHeader>
                          <AlertDialogTitle>
                            Update {needRecolorPlan.length} unbought Need pieces
                            to {activePalette.name}?
                          </AlertDialogTitle>
                          <AlertDialogDescription>
                            Assigns each unbought Need piece the
                            highest-priority missing color for its style in{" "}
                            {activePalette.name}. Default color-prefixed titles
                            update to match, while custom titles, Owned and
                            Upgrade pieces, and notes stay untouched.
                          </AlertDialogDescription>
                        </AlertDialogHeader>

                        <ul
                          // biome-ignore lint/a11y/noNoninteractiveTabindex: Scrollable region needs keyboard access per axe-core scrollable-region-focusable
                          tabIndex={0}
                          aria-label="Planned Need color updates"
                          className="mt-3 max-h-64 space-y-2 overflow-y-auto rounded-lg border border-hairline bg-canvas/60 p-2.5 focus:outline-none focus-visible:ring-1 focus-visible:ring-ink"
                        >
                          {needRecolorPlan.map((change) => (
                            <li
                              key={change.item.id}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-hairline bg-surface px-3 py-2 text-xs"
                            >
                              <span className="min-w-0 truncate font-medium text-ink">
                                {change.item.title}
                              </span>
                              <span className="flex shrink-0 items-center gap-1.5 text-ink-muted">
                                <span className="inline-flex items-center gap-1.5">
                                  <span
                                    aria-hidden="true"
                                    className="h-3.5 w-3.5 shrink-0 rounded-full border border-ink/15"
                                    style={{
                                      backgroundColor: change.item.colorHex,
                                    }}
                                  />
                                  <span>{change.item.colorName}</span>
                                </span>
                                <ArrowRight
                                  className="h-3.5 w-3.5 shrink-0 text-ink-muted"
                                  aria-hidden="true"
                                />
                                <span className="sr-only">to</span>
                                <span className="inline-flex items-center gap-1.5 font-medium text-ink">
                                  <span
                                    aria-hidden="true"
                                    className="h-3.5 w-3.5 shrink-0 rounded-full border border-ink/15"
                                    style={{
                                      backgroundColor: change.targetSwatch.hex,
                                    }}
                                  />
                                  <span>{change.targetSwatch.name}</span>
                                </span>
                              </span>
                            </li>
                          ))}
                        </ul>

                        <AlertDialogFooter>
                          <AlertDialogCancel>Cancel</AlertDialogCancel>
                          <AlertDialogAction
                            onClick={() => {
                              recolorConfirmedRef.current = true;
                              onRecolorItems(
                                needRecolorPlan.map(
                                  ({ item, targetSwatch, nextTitle }) => ({
                                    id: item.id,
                                    colorName: targetSwatch.name,
                                    colorHex: targetSwatch.hex,
                                    ...(nextTitle !== undefined
                                      ? { title: nextTitle }
                                      : {}),
                                  }),
                                ),
                              );
                            }}
                          >
                            Update Need items
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}

        {hasSeedDriftGapsOnly && seedDriftGapCopy !== undefined ? (
          <div className="mt-3 rounded-lg border border-hairline bg-canvas/60 px-3.5 py-3 sm:px-4">
            <p className="text-xs leading-relaxed text-ink-muted">
              {seedDriftGapCopy}
            </p>
          </div>
        ) : null}

        {hasSeedDriftDisclosure ? (
          <div className="mt-3 rounded-lg border border-hairline bg-canvas/60">
            <button
              ref={seedDriftToggleRef}
              type="button"
              aria-expanded={seedDriftOpen}
              aria-controls={seedDriftPanelId}
              onClick={() => setSeedDriftOpen((prev) => !prev)}
              className="flex min-h-11 w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-surface-muted/50 sm:px-4"
            >
              <span className="min-w-0 space-y-1">
                <span className="block text-xs font-medium text-ink">
                  {seedDriftCount}{" "}
                  {seedDriftCount === 1
                    ? "piece matches an earlier capsule version"
                    : "pieces match an earlier capsule version"}
                </span>
                <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                  <span
                    aria-hidden="true"
                    className="inline-flex items-center gap-1"
                  >
                    {visibleSeedDriftSwatches.map((hex) => (
                      <span
                        key={hex}
                        className="h-3.5 w-3.5 rounded-full border border-ink/15"
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                    {overflowSeedDriftSwatchCount > 0 ? (
                      <span className="text-2xs font-medium text-ink-muted">
                        +{overflowSeedDriftSwatchCount}
                      </span>
                    ) : null}
                  </span>
                  <span className="text-xs text-ink-muted">
                    {seedDriftBreakdown}
                  </span>
                </span>
              </span>
              <span className="inline-flex shrink-0 items-center gap-1.5 text-xs font-medium text-ink-muted">
                <span>{seedDriftOpen ? "Hide" : "Review"}</span>
                <ChevronDown
                  className={cn(
                    "h-4 w-4 transition-transform",
                    seedDriftOpen && "rotate-180",
                  )}
                  aria-hidden="true"
                />
              </span>
            </button>

            {seedDriftOpen ? (
              <div
                id={seedDriftPanelId}
                className="border-t border-hairline px-3.5 py-3 sm:px-4"
              >
                <p className="text-xs leading-relaxed text-ink-muted">
                  {seedDriftIntroCopy}
                </p>

                {presentSeedDriftStatuses.length > 1 ? (
                  <fieldset className="mt-3 flex flex-wrap gap-1.5 border-0 p-0">
                    <legend className="sr-only">
                      Filter seed-drift pieces by status
                    </legend>
                    <button
                      type="button"
                      aria-pressed={effectiveSeedDriftStatusFilter === "All"}
                      onClick={() => setSeedDriftStatusFilter("All")}
                      className={cn(
                        "inline-flex min-h-11 items-center rounded-lg border px-3 text-xs font-medium transition-colors",
                        effectiveSeedDriftStatusFilter === "All"
                          ? "border-ink bg-surface-muted text-ink"
                          : "border-hairline bg-surface text-ink-muted hover:text-ink",
                      )}
                    >
                      All ({seedDriftCount})
                    </button>
                    {presentSeedDriftStatuses.map((status) => {
                      const isActive =
                        effectiveSeedDriftStatusFilter === status;
                      return (
                        <button
                          key={status}
                          type="button"
                          aria-pressed={isActive}
                          onClick={() => setSeedDriftStatusFilter(status)}
                          className={cn(
                            "inline-flex min-h-11 items-center rounded-lg border px-3 text-xs font-medium transition-colors",
                            isActive
                              ? "border-ink bg-surface-muted text-ink"
                              : "border-hairline bg-surface text-ink-muted hover:text-ink",
                          )}
                        >
                          {status} ({seedDriftStatusCounts[status]})
                        </button>
                      );
                    })}
                  </fieldset>
                ) : null}

                <ul
                  // biome-ignore lint/a11y/noNoninteractiveTabindex: Scrollable region needs keyboard access per axe-core scrollable-region-focusable
                  tabIndex={0}
                  aria-label="Pieces matching an earlier capsule version"
                  className="mt-3 grid max-h-96 grid-cols-1 gap-2 overflow-y-auto pr-0.5 rounded-lg focus:outline-none focus-visible:ring-1 focus-visible:ring-ink"
                >
                  {filteredSeedDriftRows.map((row) => {
                    const colorUpdate = {
                      id: row.item.id,
                      colorName: row.toSwatch.name,
                      colorHex: row.toSwatch.hex,
                      ...(row.nextTitle !== undefined
                        ? { title: row.nextTitle }
                        : {}),
                    };
                    return (
                      <DisclosureRow
                        key={`${row.item.id}:${row.toSwatch.hex}`}
                        item={row.item}
                        selectable={onSelectItem !== undefined}
                        onSelect={
                          onSelectItem
                            ? () => {
                                const currentItem = wardrobeItemById.get(
                                  row.item.id,
                                );
                                if (!currentItem) {
                                  return;
                                }
                                onSelectItem(currentItem, filteredDriftRowIds);
                              }
                            : undefined
                        }
                        target={{
                          fromName: row.fromName,
                          fromHex: row.item.colorHex,
                          toSwatch: row.toSwatch,
                        }}
                        caption={
                          row.informational
                            ? `Kept as-is. The current version would seed ${row.toSwatch.name}.`
                            : undefined
                        }
                        update={
                          row.informational
                            ? undefined
                            : {
                                ariaLabel: `Update color: ${row.item.title} to ${row.toSwatch.name}`,
                                onTrigger: () => {
                                  seedDriftRowResolvedRef.current = true;
                                  onRecolorItems?.([colorUpdate]);
                                },
                              }
                        }
                        keep={{
                          ariaLabel: `Keep ${row.item.title} as-is`,
                          onTrigger: () => {
                            seedDriftRowResolvedRef.current = true;
                            onMarkColorEdited?.(row.item.id);
                          },
                        }}
                      />
                    );
                  })}
                </ul>

                {seedDriftActionableCount > 1 ? (
                  <div className="mt-3">
                    <AlertDialog
                      open={seedDriftDialogOpen && seedDriftActionableCount > 1}
                      onOpenChange={setSeedDriftDialogOpen}
                    >
                      <AlertDialogTrigger asChild>
                        <button
                          type="button"
                          className="inline-flex min-h-11 items-center justify-center rounded-lg border border-hairline bg-surface px-3.5 py-2 text-xs font-medium text-ink transition-colors hover:bg-surface-muted"
                        >
                          Update {seedDriftActionableCount} suggested colors
                        </button>
                      </AlertDialogTrigger>

                      <AlertDialogContent
                        className="sm:max-w-lg"
                        onCloseAutoFocus={(event) => {
                          if (!seedDriftBulkConfirmedRef.current) {
                            return;
                          }
                          seedDriftBulkConfirmedRef.current = false;
                          event.preventDefault();
                          // Issue #114 — same contract as the off-palette
                          // dialog; heading only when the disclosure
                          // unmounted with the plan.
                          const target =
                            seedDriftToggleRef.current ??
                            paletteHeadingRef.current;
                          target?.focus();
                        }}
                      >
                        <AlertDialogHeader>
                          <AlertDialogTitle>
                            Update {seedDriftActionableCount} suggested colors?
                          </AlertDialogTitle>
                          <AlertDialogDescription>
                            Assigns each unbought piece its suggested palette
                            color. Default color-prefixed titles update to
                            match, while custom titles, Owned and Upgrade
                            pieces, and notes stay untouched.
                          </AlertDialogDescription>
                        </AlertDialogHeader>

                        <ul
                          // biome-ignore lint/a11y/noNoninteractiveTabindex: Scrollable region needs keyboard access per axe-core scrollable-region-focusable
                          tabIndex={0}
                          aria-label="Planned color updates"
                          className="mt-3 max-h-64 space-y-2 overflow-y-auto rounded-lg border border-hairline bg-canvas/60 p-2.5 focus:outline-none focus-visible:ring-1 focus-visible:ring-ink"
                        >
                          {seedDriftActionableRows.map((row) => (
                            <li
                              key={row.item.id}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-hairline bg-surface px-3 py-2 text-xs"
                            >
                              <span className="min-w-0 truncate font-medium text-ink">
                                {row.item.title}
                              </span>
                              <span className="flex shrink-0 items-center gap-1.5 text-ink-muted">
                                <span className="inline-flex items-center gap-1.5">
                                  <span
                                    aria-hidden="true"
                                    className="h-3.5 w-3.5 shrink-0 rounded-full border border-ink/15"
                                    style={{
                                      backgroundColor: row.item.colorHex,
                                    }}
                                  />
                                  <span>{row.fromName}</span>
                                </span>
                                <ArrowRight
                                  className="h-3.5 w-3.5 shrink-0 text-ink-muted"
                                  aria-hidden="true"
                                />
                                <span className="sr-only">to</span>
                                <span className="inline-flex items-center gap-1.5 font-medium text-ink">
                                  <span
                                    aria-hidden="true"
                                    className="h-3.5 w-3.5 shrink-0 rounded-full border border-ink/15"
                                    style={{
                                      backgroundColor: row.toSwatch.hex,
                                    }}
                                  />
                                  <span>{row.toSwatch.name}</span>
                                </span>
                              </span>
                            </li>
                          ))}
                        </ul>

                        <AlertDialogFooter>
                          <AlertDialogCancel>Cancel</AlertDialogCancel>
                          <AlertDialogAction
                            onClick={() => {
                              seedDriftBulkConfirmedRef.current = true;
                              onRecolorItems?.(
                                seedDriftActionableRows.map(
                                  ({ item, toSwatch, nextTitle }) => ({
                                    id: item.id,
                                    colorName: toSwatch.name,
                                    colorHex: toSwatch.hex,
                                    ...(nextTitle !== undefined
                                      ? { title: nextTitle }
                                      : {}),
                                  }),
                                ),
                              );
                            }}
                          >
                            Update suggested colors
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  </div>
                ) : null}

                {seedDriftGapCopy !== undefined ? (
                  <p className="mt-3 text-xs leading-relaxed text-ink-muted">
                    {seedDriftGapCopy}
                  </p>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}

        <div className="mt-5">
          <PaletteRecommender
            mode="collapsible"
            activePaletteId={activePalette.id}
            activeColorAppetite={activeColorAppetite}
            tuning={activeTuning}
            savedAnswers={savedGuideAnswers}
            onSelectPalette={(paletteId, colorAppetite, answers) =>
              onUpdateProfile({
                activePaletteId: paletteId,
                colorAppetite,
                ...(answers ? { paletteGuideAnswers: answers } : {}),
              })
            }
          />
        </div>

        <fieldset className="mt-4 grid gap-2.5 border-0 p-0 sm:grid-cols-2">
          <legend className="sr-only">Color palettes</legend>
          {PALETTES.map((basePalette) => {
            const palette = resolvePalette(
              basePalette.id,
              activeColorAppetite,
              activeTuning,
            );
            const isSelected = palette.id === activePalette.id;
            const guideMatchLabel =
              savedRecommendation?.primary.palette.id === palette.id
                ? "Best match"
                : savedRecommendation?.isRunnerUpClose &&
                    savedRecommendation.runnerUp.palette.id === palette.id
                  ? "Also close"
                  : null;
            return (
              <button
                key={palette.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => onUpdateProfile({ activePaletteId: palette.id })}
                className={
                  isSelected
                    ? "flex min-h-11 flex-col items-start justify-center gap-2.5 rounded-lg border border-ink bg-surface-muted px-4 py-3 text-left transition-colors"
                    : "flex min-h-11 flex-col items-start justify-center gap-2.5 rounded-lg border border-hairline bg-canvas px-4 py-3 text-left transition-colors hover:bg-surface-muted/60"
                }
              >
                <div className="flex w-full items-baseline justify-between gap-2">
                  <span className="inline-flex flex-wrap items-center gap-1.5">
                    <span className="text-sm font-medium text-ink">
                      {palette.name}
                    </span>{" "}
                    {guideMatchLabel ? (
                      <span className="rounded-full border border-hairline bg-surface px-2 py-0.5 text-2xs font-medium tracking-wider text-ink-muted uppercase">
                        {guideMatchLabel}
                      </span>
                    ) : null}
                  </span>{" "}
                  <span className="text-xs text-ink-muted">
                    {palette.subtitle}
                  </span>
                </div>
                <div
                  aria-hidden="true"
                  className="flex h-3 w-full overflow-hidden rounded-sm border border-ink/10"
                >
                  {palette.swatches.map((swatch) => (
                    <span
                      key={`${palette.id}-${swatch.name}`}
                      title={`${swatch.name} · ${SWATCH_ROLE_LABEL[swatch.role]}`}
                      className="h-full flex-1"
                      style={{ backgroundColor: swatch.hex }}
                    />
                  ))}
                </div>
              </button>
            );
          })}
        </fieldset>

        <PaletteTuningControls
          className="mt-5 border-t border-hairline pt-4"
          colorAppetite={activeColorAppetite}
          vibrancy={activeVibrancy}
          harmony={activeHarmony}
          onColorAppetiteChange={(colorAppetite) =>
            onUpdateProfile({ colorAppetite })
          }
          onVibrancyChange={(paletteVibrancy) =>
            onUpdateProfile({ paletteVibrancy })
          }
          onHarmonyChange={(paletteHarmony) =>
            onUpdateProfile({ paletteHarmony })
          }
          surface="canvas"
        />

        <div className="mt-5 space-y-4">
          {SWATCH_GROUPS.map((group) => {
            const swatches = groupSwatchesByRole(
              activePalette.swatches,
              group.role,
            );
            return (
              <div key={group.role} className="space-y-2.5">
                <h3 className="text-xs font-medium tracking-label text-ink-muted uppercase">
                  {group.label}
                </h3>
                <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4">
                  {swatches.map((swatch) => (
                    <li
                      key={`${swatch.role}-${swatch.name}`}
                      className="flex flex-col gap-1.5 rounded-lg border border-hairline bg-canvas p-2"
                    >
                      <span
                        aria-hidden="true"
                        className="block h-12 w-full rounded-md border border-ink/15"
                        style={{ backgroundColor: swatch.hex }}
                      />
                      <span className="text-xs font-medium text-ink">
                        {swatch.name}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}

          <div className="space-y-2 border-t border-hairline pt-4">
            <h3 className="text-xs font-medium tracking-label text-ink-muted uppercase">
              Avoid
            </h3>
            <ul className="flex flex-wrap gap-2">
              {activePalette.avoid.map((entry) => (
                <li
                  key={entry.label}
                  className="inline-flex items-center gap-2 rounded-full border border-hairline bg-surface-muted/60 px-3 py-1.5 text-xs text-ink-muted"
                >
                  <span
                    aria-hidden="true"
                    className={`relative flex h-5 shrink-0 overflow-hidden rounded-sm border border-ink/20 ${
                      entry.sampleHexes.length > 1 ? "w-8" : "w-5"
                    }`}
                  >
                    {entry.sampleHexes.map((hex) => (
                      <span
                        key={`${entry.label}-${hex}`}
                        className="h-full flex-1"
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                    <span className="pointer-events-none absolute top-1/2 left-1/2 h-0.5 w-[150%] -translate-x-1/2 -translate-y-1/2 -rotate-45 bg-ink ring-1 ring-surface" />
                  </span>
                  <span>{entry.label}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="space-y-1.5 border-t border-hairline pt-4">
            <h3 className="text-xs font-medium tracking-label text-ink-muted uppercase">
              Metal tone
            </h3>
            <p className="text-sm text-ink">
              {getMetalToneGuidance(activePalette.characteristics.temperature)}
            </p>
          </div>
        </div>
      </section>

      <section
        aria-labelledby={`${fieldIdPrefix}-routine-heading`}
        className="rounded-xl border border-hairline bg-surface p-5 sm:p-6"
      >
        <div className="flex flex-col gap-1 border-b border-hairline pb-4">
          <h2
            id={`${fieldIdPrefix}-routine-heading`}
            className="text-base font-semibold tracking-tight text-ink"
          >
            Wardrobe Routine
          </h2>
          <p className="text-sm text-ink-muted">
            Adjust how many days you need to cover between washes—editing your
            routine saves automatically without altering existing items.
          </p>
        </div>

        <fieldset className="mt-4 space-y-2.5 border-0 p-0">
          <legend className="text-xs font-medium tracking-label text-ink-muted uppercase">
            Starting wardrobe
          </legend>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {WARDROBE_TRACK_OPTIONS.map((option) => {
              const isSelected = activeTrack === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() =>
                    onUpdateProfile({ wardrobeTrack: option.value })
                  }
                  className={cn(
                    "flex min-h-11 flex-col items-start justify-center gap-1 rounded-lg border px-3.5 py-2.5 text-left transition-colors",
                    isSelected
                      ? "border-ink bg-surface-muted shadow-xs"
                      : "border-hairline bg-canvas hover:border-ink/35 hover:bg-surface-muted/60",
                  )}
                >
                  <span className="text-sm font-medium text-ink">
                    {option.label}
                  </span>{" "}
                  <span className="text-xs leading-snug text-ink-muted">
                    {option.hint}
                  </span>
                </button>
              );
            })}
          </div>
        </fieldset>

        <div
          className={cn(
            "mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between",
            isSyncReady
              ? "rounded-lg border border-ink/25 bg-surface-muted p-3.5 sm:px-4"
              : "rounded-lg border border-hairline bg-canvas/60 px-3.5 py-2.5 sm:px-4",
          )}
        >
          <p
            aria-live="polite"
            aria-atomic="true"
            className={cn(
              "leading-relaxed",
              isSyncReady
                ? "text-sm font-medium text-ink"
                : "text-xs text-ink-muted",
            )}
          >
            {formatSyncStatus()}
          </p>

          <button
            type="button"
            disabled={!isSyncReady}
            onClick={() => onSyncRoutine(currentRoutine)}
            className={cn(
              "inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-md px-4 py-2 text-sm font-medium",
              isSyncReady
                ? "bg-ink text-surface transition-opacity hover:opacity-90"
                : "border border-hairline bg-canvas text-ink transition-colors disabled:cursor-not-allowed disabled:opacity-45",
            )}
          >
            <RefreshCw className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Sync roadmap to routine</span>
          </button>
        </div>

        {hasSyncBreakdown ? (
          <div className="mt-3 rounded-lg border border-hairline bg-canvas/60">
            <button
              type="button"
              aria-expanded={syncBreakdownOpen}
              aria-controls={syncBreakdownPanelId}
              onClick={() => setSyncBreakdownOpen((prev) => !prev)}
              className="flex min-h-11 w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-surface-muted/50 sm:px-4"
            >
              <span className="min-w-0 text-xs font-medium text-ink">
                See the exact pieces
              </span>
              <span className="inline-flex shrink-0 items-center gap-1.5 text-xs font-medium text-ink-muted">
                <span>{syncBreakdownOpen ? "Hide" : "Review"}</span>
                <ChevronDown
                  className={cn(
                    "h-4 w-4 transition-transform",
                    syncBreakdownOpen && "rotate-180",
                  )}
                  aria-hidden="true"
                />
              </span>
            </button>

            {syncBreakdownOpen ? (
              <div
                id={syncBreakdownPanelId}
                className="border-t border-hairline px-3.5 py-3 sm:px-4"
              >
                <ul className="space-y-2">
                  {syncPlan.silhouetteBreakdown.map((entry) => (
                    <li
                      key={entry.garmentType}
                      className="rounded-lg border border-hairline bg-surface px-3 py-2.5"
                    >
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                        <span className="text-sm font-medium text-ink">
                          {entry.label}
                        </span>
                        <span className="text-xs text-ink-muted">
                          {formatSilhouetteDeltaCopy(entry)}
                        </span>
                      </div>
                    </li>
                  ))}
                  {syncPlan.poolBreakdown.map((pool) => (
                    <li
                      key={pool.poolId}
                      className="rounded-lg border border-hairline bg-surface px-3 py-2.5"
                    >
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                        <span className="text-sm font-medium text-ink">
                          {pool.memberLabels.join(" · ")}
                        </span>
                        <span className="text-xs text-ink-muted">
                          {formatPoolDeltaCopy(pool)}
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        ) : null}

        <div className="mt-5">
          <RoutineSelector
            value={currentRoutine}
            wardrobeTrack={activeTrack}
            onChange={(nextRoutine) =>
              onUpdateProfile({ starterRoutine: nextRoutine })
            }
          />
        </div>
      </section>

      <div className="grid gap-6">
        <section
          aria-labelledby={sizingHeadingId}
          className="rounded-xl border border-hairline bg-surface p-5 sm:p-6"
        >
          <div className="border-b border-hairline pb-4">
            <h2
              id={sizingHeadingId}
              className="text-base font-semibold tracking-tight text-ink"
            >
              Sizing
            </h2>
            <p className="mt-1 text-sm text-ink-muted">
              Save your usual sizes by category so they appear when inspecting
              items, plus general body or brand fit notes.
            </p>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            {SIZABLE_CATEGORIES.map((category) => {
              const catInputId = `${fieldIdPrefix}-size-${category.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
              return (
                <div key={category} className="space-y-1.5">
                  <label
                    htmlFor={catInputId}
                    className="block text-xs font-medium tracking-label text-ink-muted uppercase"
                  >
                    {category}
                  </label>
                  <input
                    id={catInputId}
                    type="text"
                    value={state.profile.categorySizes?.[category] ?? ""}
                    onChange={(event) =>
                      handleCategorySizeChange(category, event.target.value)
                    }
                    placeholder={sizePlaceholders[category]}
                    className="min-h-11 w-full rounded-lg border border-border-control bg-canvas px-3.5 py-2 text-sm text-ink placeholder:text-ink-muted"
                  />
                </div>
              );
            })}
          </div>

          <div className="mt-5 border-t border-hairline pt-4">
            <label
              htmlFor={sizingNotesId}
              className="block text-xs font-medium tracking-label text-ink-muted uppercase"
            >
              Sizing Notes
            </label>
            <p id={sizingNotesDescId} className="mt-1 text-sm text-ink-muted">
              Record body measurements, brand quirks, and general fit notes.
            </p>
            <textarea
              id={sizingNotesId}
              rows={3}
              aria-describedby={sizingNotesDescId}
              value={state.profile.sizingNotes}
              onChange={(event) =>
                onUpdateProfile({ sizingNotes: event.target.value })
              }
              placeholder={SIZING_NOTES_PLACEHOLDERS_BY_TRACK[activeTrack]}
              className="mt-2.5 w-full rounded-lg border border-border-control bg-canvas px-3.5 py-2.5 text-sm leading-relaxed text-ink placeholder:text-ink-muted"
            />
          </div>
        </section>

        {RULE_SECTIONS.map((section) => {
          const inputId = `${fieldIdPrefix}-${section.field}`;
          const headingId = `${fieldIdPrefix}-${section.field}-heading`;
          const descId = `${fieldIdPrefix}-${section.field}-desc`;
          return (
            <section
              key={section.field}
              aria-labelledby={headingId}
              className="rounded-xl border border-hairline bg-surface p-5 sm:p-6"
            >
              <h2
                id={headingId}
                className="text-base font-semibold tracking-tight text-ink"
              >
                <label htmlFor={inputId}>{section.label}</label>
              </h2>
              <p id={descId} className="mt-1 text-sm text-ink-muted">
                {section.description}
              </p>
              <textarea
                id={inputId}
                rows={3}
                aria-describedby={descId}
                value={state.profile[section.field]}
                onChange={(event) =>
                  onUpdateProfile({ [section.field]: event.target.value })
                }
                placeholder={section.placeholders[activeTrack]}
                className="mt-3 w-full rounded-lg border border-border-control bg-canvas px-3.5 py-2.5 text-sm leading-relaxed text-ink placeholder:text-ink-muted"
              />
            </section>
          );
        })}
      </div>

      <section
        aria-labelledby={searchHeadingId}
        className="rounded-xl border border-hairline bg-surface p-5 sm:p-6"
      >
        <h2
          id={searchHeadingId}
          className="text-base font-semibold tracking-tight text-ink"
        >
          Item Search
        </h2>
        <p className="mt-1 text-sm text-ink-muted">
          Choose where online examples open for Need and Upgrade items. Defaults
          to DuckDuckGo.
        </p>

        <fieldset className="mt-4">
          <legend className="sr-only">Search engine</legend>
          <div className="grid grid-cols-3 gap-1 rounded-lg border border-hairline bg-canvas p-1">
            {SEARCH_ENGINE_OPTIONS.map((option) => {
              const isSelected = activeSearchEngine === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => onUpdateProfile({ searchEngine: option.id })}
                  className={cn(
                    "min-h-11 rounded-md px-3 text-sm font-medium transition-colors",
                    isSelected
                      ? "bg-ink text-surface"
                      : "text-ink-muted hover:text-ink",
                  )}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </fieldset>
      </section>

      <section
        aria-labelledby={`${fieldIdPrefix}-portability-heading`}
        className="rounded-xl border border-hairline bg-surface p-5 sm:p-6"
      >
        <div className="border-b border-hairline pb-4">
          <h2
            id={`${fieldIdPrefix}-portability-heading`}
            className="text-base font-semibold tracking-tight text-ink"
          >
            Export &amp; Portability
          </h2>
          <p className="mt-1 text-sm text-ink-muted">
            Copy a structured markdown summary of your palette, rules, and
            shopping list, or back up and restore your wardrobe JSON locally.
          </p>
        </div>

        <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
          <button
            type="button"
            onClick={() => {
              void handleCopyShoppingContext();
            }}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-md bg-ink px-4 py-2 text-sm font-medium text-surface transition-opacity hover:opacity-90"
          >
            {copyFeedback?.kind === "success" ? (
              <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <Copy className="h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            <span>
              {copyFeedback?.kind === "success"
                ? "Copied"
                : "Copy Shopping List"}
            </span>
          </button>

          <button
            type="button"
            onClick={handleExportJson}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-md border border-hairline bg-canvas px-4 py-2 text-sm font-medium text-ink transition-colors hover:bg-surface-muted"
          >
            <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Export JSON</span>
          </button>

          <button
            type="button"
            onClick={handleImportClick}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-md border border-hairline bg-canvas px-4 py-2 text-sm font-medium text-ink transition-colors hover:bg-surface-muted"
          >
            <Upload className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Import JSON</span>
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            aria-label="Import wardrobe backup JSON"
            tabIndex={-1}
            onChange={(event) => {
              void handleFileChange(event);
            }}
            className="sr-only"
          />
        </div>

        <div aria-live="polite" aria-atomic="true">
          {copyFeedback ? (
            <p
              role={copyFeedback.kind === "error" ? "alert" : "status"}
              className={
                copyFeedback.kind === "error"
                  ? "mt-3 text-sm text-danger"
                  : "mt-3 text-sm text-ink-muted"
              }
            >
              {copyFeedback.text}
            </p>
          ) : null}
        </div>

        <div aria-live="polite" aria-atomic="true">
          {importFeedback ? (
            <p
              role={importFeedback.kind === "error" ? "alert" : "status"}
              className={
                importFeedback.kind === "error"
                  ? "mt-3 text-sm text-danger"
                  : "mt-3 text-sm text-ink-muted"
              }
            >
              {importFeedback.text}
            </p>
          ) : null}
        </div>
      </section>

      <PwaInstallSection />

      {storageSync ? (
        <StorageSyncSection sync={storageSync} onExportJson={onExportJson} />
      ) : null}

      {onResetAllData ? (
        <section
          aria-labelledby={`${fieldIdPrefix}-reset-heading`}
          className="rounded-xl border border-hairline bg-surface p-5 sm:p-6"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2
                id={`${fieldIdPrefix}-reset-heading`}
                className="text-base font-semibold tracking-tight text-ink"
              >
                Start over
              </h2>
              <p className="mt-1 text-sm text-ink-muted">
                Clear all local wardrobe data and sync links on this device and
                return to onboarding. Remote files in Google Drive stay
                untouched.
              </p>
              {isSyncBusy ? (
                <p className="mt-1 text-xs text-ink-muted">
                  Finish the active Google Drive sync before resetting local
                  data.
                </p>
              ) : null}
            </div>

            <AlertDialog
              open={resetDialogOpen}
              onOpenChange={handleResetOpenChange}
            >
              <AlertDialogTrigger asChild>
                <button
                  type="button"
                  disabled={isSyncBusy}
                  className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-md border border-hairline bg-canvas px-4 py-2 text-sm font-medium text-ink-muted transition-colors enabled:hover:border-danger/40 enabled:hover:text-danger disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <Trash2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Reset all data</span>
                </button>
              </AlertDialogTrigger>

              <AlertDialogContent className="sm:max-w-lg">
                <AlertDialogHeader>
                  <AlertDialogTitle className="flex items-center gap-2">
                    <AlertTriangle
                      className="h-5 w-5 shrink-0 text-danger"
                      aria-hidden="true"
                    />
                    <span>Reset all local data and start over?</span>
                  </AlertDialogTitle>
                  <AlertDialogDescription>
                    Clears only your local Lesswear data in this browser and
                    returns you to the initial onboarding flow. Remote backups
                    in Google Drive, downloaded JSON files, and unrelated
                    browser data are not affected.
                  </AlertDialogDescription>
                </AlertDialogHeader>

                <div className="mt-4 rounded-lg border border-danger/30 bg-danger/5 px-3.5 py-3 text-xs leading-relaxed text-ink">
                  <p>
                    <strong className="font-semibold text-danger">
                      This cannot be undone.
                    </strong>{" "}
                    Everything Lesswear saved locally on this device will be
                    permanently removed:
                  </p>
                  <ul className="mt-2 list-disc space-y-1 pl-4">
                    <li>
                      {totalItemCount > 0
                        ? investedItemCount > 0
                          ? `All ${totalItemCount} wardrobe ${totalItemCount === 1 ? "item" : "items"} (including ${investedBreakdown} and any item notes)`
                          : `All ${totalItemCount} wardrobe ${totalItemCount === 1 ? "item" : "items"} (and any item notes)`
                        : "Any wardrobe items and per-item notes"}
                    </li>
                    <li>
                      Active color palette, palette tuning, and Palette Guide
                      answers
                    </li>
                    <li>
                      Starting wardrobe track, routine, saved sizes, sizing
                      notes, socks &amp; hosiery, and personal style rules
                    </li>
                    <li>
                      Local sync link on this device (remote files in Google
                      Drive stay intact)
                    </li>
                  </ul>
                </div>

                <div className="mt-3 flex flex-col gap-2 rounded-lg border border-hairline bg-canvas/60 px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between">
                  <p aria-live="polite" className="text-xs text-ink-muted">
                    {resetBackupRequested
                      ? "Backup download requested—verify the saved file before resetting."
                      : "Save a copy before clearing this device?"}
                  </p>
                  <button
                    type="button"
                    onClick={handleResetBackup}
                    className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-md border border-hairline bg-surface px-3.5 py-2 text-xs font-medium text-ink transition-colors hover:bg-surface-muted"
                  >
                    {resetBackupRequested ? (
                      <Check
                        className="h-3.5 w-3.5 shrink-0"
                        aria-hidden="true"
                      />
                    ) : (
                      <Download
                        className="h-3.5 w-3.5 shrink-0"
                        aria-hidden="true"
                      />
                    )}
                    <span>
                      {resetBackupRequested
                        ? "Backup download requested"
                        : "Download backup JSON"}
                    </span>
                  </button>
                </div>

                <label
                  htmlFor={`${fieldIdPrefix}-reset-ack`}
                  className="mt-3 flex min-h-11 cursor-pointer items-start gap-2.5 rounded-lg border border-hairline bg-canvas px-3.5 py-2.5 text-xs leading-relaxed text-ink"
                >
                  <input
                    id={`${fieldIdPrefix}-reset-ack`}
                    type="checkbox"
                    checked={resetConfirmed}
                    onChange={(event) =>
                      setResetConfirmed(event.target.checked)
                    }
                    className="mt-0.5 h-4 w-4 shrink-0 accent-danger"
                  />
                  <span>
                    I understand this permanently clears all local Lesswear data
                    on this device.
                  </span>
                </label>

                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction
                    disabled={!resetConfirmed || isSyncBusy}
                    onClick={handleResetConfirm}
                    className="bg-danger text-surface disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    Reset all data
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
        </section>
      ) : null}

      <section
        aria-labelledby={`${fieldIdPrefix}-support-heading`}
        className="rounded-xl border border-hairline bg-surface p-5 sm:p-6"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2
              id={`${fieldIdPrefix}-support-heading`}
              className="text-base font-semibold tracking-tight text-ink"
            >
              Support Lesswear
            </h2>
            <p className="mt-1 text-sm text-ink-muted">
              Lesswear is free and open source, with no accounts or tracking. If
              it has been useful, you can chip in toward domain and hosting
              costs.
            </p>
          </div>

          <a
            href={SUPPORT_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-md border border-hairline bg-canvas px-4 py-2 text-sm font-medium text-ink transition-colors hover:bg-surface-muted"
          >
            <Coffee className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Buy me a coffee</span>
          </a>
        </div>
      </section>
    </div>
  );
}
