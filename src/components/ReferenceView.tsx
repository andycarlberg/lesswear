import {
  Check,
  Coffee,
  Copy,
  Download,
  RefreshCw,
  RotateCcw,
  Trash2,
  Upload,
} from "lucide-react";
import { type ChangeEvent, useEffect, useId, useRef, useState } from "react";
import { PaletteRecommender } from "@/components/PaletteRecommender";
import { PaletteTuningControls } from "@/components/PaletteTuningControls";
import { PwaInstallSection } from "@/components/PwaInstallSection";
import { ProfilePreviewDialog } from "@/components/preview/ProfilePreviewDialog";
import { OffPaletteDisclosure } from "@/components/profile/off-palette-disclosure";
import { SeedDriftDisclosure } from "@/components/profile/seed-drift-disclosure";
import { SyncBreakdownDisclosure } from "@/components/profile/sync-breakdown-disclosure";
import { RoutineSelector } from "@/components/RoutineSelector";
import { SUPPORT_URL } from "@/components/SiteFooter";
import { StorageSyncSection } from "@/components/StorageSyncSection";
import { DestructiveConfirmDialog } from "@/components/ui/destructive-confirm-dialog";
import { PaletteCard } from "@/components/ui/palette-card";
import { DEFAULT_STARTER_ROUTINE } from "@/data/routineOptions";
import { useActivePaletteContext } from "@/hooks/useActivePaletteContext";
import { useEphemeralFeedback } from "@/hooks/useEphemeralFeedback";
import type { StorageSyncController } from "@/hooks/useStorageSync";
import type { ItemColorUpdate } from "@/hooks/useWardrobeStore";
import { investedSockGroupCount } from "@/lib/investedGroups";
import { SEARCH_ENGINE_OPTIONS } from "@/lib/itemSearch";
import type { PreviewSettings } from "@/lib/profilePreview";
import { formatSyncStatus } from "@/lib/routineSyncCopy";
import type { SeedDriftPlan } from "@/lib/seedDrift";
import {
  hasActiveRoutineTier,
  PALETTES,
  planRoutineSync,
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
  type AvoidColorGuidance,
  type ColorSwatch,
  DEFAULT_SEARCH_ENGINE,
  type PaletteId,
  type ReferenceProfile,
  SIZABLE_CATEGORIES,
  type SizableCategory,
  type StarterRoutine,
  type SwatchRole,
  type WardrobeItem,
  type WardrobeTrack,
} from "@/types/wardrobe";

function PaletteGuidanceChipList({
  entries,
  pillBgClass,
  slashed,
}: {
  entries: readonly AvoidColorGuidance[];
  pillBgClass: string;
  slashed: boolean;
}) {
  return (
    <ul className="flex flex-wrap gap-2">
      {entries.map((entry) => (
        <li
          key={entry.label}
          className={`inline-flex items-center gap-2 rounded-full border border-hairline ${pillBgClass} px-3 py-1.5 text-xs text-ink-muted`}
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
            {slashed && (
              <span className="pointer-events-none absolute top-1/2 left-1/2 h-0.5 w-[150%] -translate-x-1/2 -translate-y-1/2 -rotate-45 bg-ink ring-1 ring-surface" />
            )}
          </span>
          <span>{entry.label}</span>
        </li>
      ))}
    </ul>
  );
}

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
  /**
   * App-computed drift plan (issue #160), present in the app shell; isolated
   * renders omit it and the seed-drift disclosure falls back to its own memo.
   */
  seedDriftPlan?: SeedDriftPlan | undefined;
  /** Present in the app shell; optional so isolated renders (tests) omit it. */
  storageSync?: StorageSyncController;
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

/**
 * Issue #220: scalar field-wise routine comparison for the preview commit
 * diff — JSON.stringify is forbidden in this seam (see `isDraftDirty` in
 * ProfilePreviewDialog for the same convention).
 */
function isRoutineSettingsChanged(
  a: StarterRoutine,
  b: StarterRoutine,
): boolean {
  return (
    a.climate !== b.climate ||
    a.coverage.lounge !== b.coverage.lounge ||
    a.coverage.everyday !== b.coverage.everyday ||
    a.coverage["smart-casual"] !== b.coverage["smart-casual"] ||
    a.coverage["business-casual"] !== b.coverage["business-casual"] ||
    a.coverage.formal !== b.coverage.formal
  );
}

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
  seedDriftPlan,
  storageSync,
}: ReferenceViewProps) {
  const fieldIdPrefix = useId();
  const fileInputRef = useRef<HTMLInputElement>(null);
  // Issue #220: the ephemeral preview is dialog-local only; opening it never
  // mutates the profile — Apply is the sole commit path.
  const [previewOpen, setPreviewOpen] = useState(false);
  // Closing the preview must return keyboard focus to the "Preview changes"
  // trigger: this dialog has no Radix Trigger, so Radix's built-in restore
  // target is absent (parent-owned ref, #112/#114 pattern).
  const previewTriggerRef = useRef<HTMLButtonElement | null>(null);
  // Issue #220: snapshot of the resolved settings taken when the dialog
  // opened. An import or background Drive pull can change the profile while
  // the dialog stays open, so Apply diffs the draft against this opening
  // snapshot — committing only fields the user actually edited — instead of
  // against the live profile, which would persist stale fields over the
  // concurrent update.
  const [previewOpening, setPreviewOpening] = useState<PreviewSettings | null>(
    null,
  );
  // The palette heading and the two disclosure toggles stay parent-owned
  // (#112/#114 composition contract): each disclosure attaches its toggle ref
  // from here, and focus restoration falls back to the heading when a plan
  // unmounts the disclosure (toggle ref is null).
  const paletteHeadingRef = useRef<HTMLHeadingElement>(null);
  const offPaletteToggleRef = useRef<HTMLButtonElement>(null);
  const seedDriftToggleRef = useRef<HTMLButtonElement>(null);
  const isMountedRef = useRef(true);
  const importEpochRef = useRef(0);
  const {
    feedback: copyFeedback,
    reportSuccess: reportCopySuccess,
    reportError: reportCopyError,
  } = useEphemeralFeedback();
  const {
    feedback: importFeedback,
    reportSuccess: reportImportSuccess,
    reportError: reportImportError,
    clear: clearImportFeedback,
  } = useEphemeralFeedback();

  const totalItemCount = state.items.length;
  const ownedItemCount = state.items.filter(
    (item) => item.status === "Owned",
  ).length;
  const upgradeItemCount = state.items.filter(
    (item) => item.status === "Upgrade",
  ).length;
  const investedSockGroupTotal = investedSockGroupCount(state.items);
  const investedItemCount =
    ownedItemCount + upgradeItemCount + investedSockGroupTotal;
  const requiresReseedAck = investedItemCount > 0;
  const investedBreakdown = [
    ...(ownedItemCount > 0 ? [`${ownedItemCount} Owned`] : []),
    ...(upgradeItemCount > 0 ? [`${upgradeItemCount} Upgrade`] : []),
    ...(investedSockGroupTotal > 0
      ? [
          `${investedSockGroupTotal} sock group${
            investedSockGroupTotal === 1 ? "" : "s"
          } with owned pairs`,
        ]
      : []),
  ].join(" and ");

  const { activePalette, activeTuning, activeColorAppetite, activeTrack } =
    useActivePaletteContext({
      paletteId: state.profile.activePaletteId,
      colorAppetite: state.profile.colorAppetite,
      vibrancy: state.profile.paletteVibrancy,
      harmony: state.profile.paletteHarmony,
      track: state.profile.wardrobeTrack,
    });
  const activeVibrancy = activeTuning.vibrancy;
  const activeHarmony = activeTuning.harmony;
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      importEpochRef.current += 1;
    };
  }, []);

  const savedGuideAnswers = state.profile.paletteGuideAnswers;
  const savedRecommendation = savedGuideAnswers
    ? recommendPalette(
        {
          ...savedGuideAnswers,
          colorAppetite: activeColorAppetite,
        },
        activeTuning,
        activeTrack,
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

  // Issue #220: the resolved settings the dialog's draft initializes from.
  // Every field is concrete (defaults resolved where the profile leaves them
  // unset), so the preview always previews the exact bundle a commit uses.
  function resolvePreviewSettings(): PreviewSettings {
    return {
      paletteId: state.profile.activePaletteId,
      colorAppetite: activeColorAppetite,
      vibrancy: activeVibrancy,
      harmony: activeHarmony,
      track: activeTrack,
      routine: currentRoutine,
    };
  }

  function openPreview() {
    setPreviewOpening(resolvePreviewSettings());
    setPreviewOpen(true);
  }

  /** Closes the preview; focus restoration rides Radix's close-auto-focus. */
  function closePreview(): void {
    setPreviewOpen(false);
  }

  // Issue #220: field-wise diff of the draft against the OPENING snapshot
  // (never the live profile), so Apply commits only the keys the user
  // actually changed — never an empty payload, and never a stale field
  // re-committed over a concurrent import or Drive pull.
  function handlePreviewCommit(settings: PreviewSettings) {
    const opening = previewOpening ?? resolvePreviewSettings();
    const changed: Partial<ReferenceProfile> = {};
    if (settings.paletteId !== opening.paletteId) {
      changed.activePaletteId = settings.paletteId;
    }
    if (settings.colorAppetite !== opening.colorAppetite) {
      changed.colorAppetite = settings.colorAppetite;
    }
    if (settings.vibrancy !== opening.vibrancy) {
      changed.paletteVibrancy = settings.vibrancy;
    }
    if (settings.harmony !== opening.harmony) {
      changed.paletteHarmony = settings.harmony;
    }
    if (settings.track !== opening.track) {
      changed.wardrobeTrack = settings.track;
    }
    if (isRoutineSettingsChanged(settings.routine, opening.routine)) {
      changed.starterRoutine = settings.routine;
    }
    if (Object.keys(changed).length > 0) {
      onUpdateProfile(changed);
    }
    closePreview();
  }

  async function handleCopyShoppingContext() {
    const markdown = buildShoppingContextMarkdown(state);

    if (
      typeof navigator === "undefined" ||
      !navigator.clipboard ||
      typeof navigator.clipboard.writeText !== "function"
    ) {
      reportCopyError("Clipboard access is unavailable in this browser.");
      return;
    }

    try {
      await navigator.clipboard.writeText(markdown);
      reportCopySuccess("Copied shopping list to clipboard.");
    } catch (error) {
      const detail = error instanceof Error ? error.message : "Unknown error";
      reportCopyError(`Could not copy shopping list: ${detail}`);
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
      // The reset destroys the imported wardrobe this message describes;
      // clear it now instead of waiting out its revert timer.
      clearImportFeedback();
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
        reportImportSuccess(`Imported ${count} ${noun} from backup.`);
      } else {
        reportImportError(result.error);
      }
    } catch (error) {
      if (!isImportStillValid()) {
        return;
      }
      const detail = error instanceof Error ? error.message : "Unknown error";
      reportImportError(`Could not read backup file: ${detail}`);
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
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-ink-muted">
              Switching palettes updates your color guardrails and swatch picker
              without altering existing wardrobe items.
            </p>
            <button
              type="button"
              ref={previewTriggerRef}
              onClick={() => openPreview()}
              className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-md border border-hairline bg-canvas px-4 py-2 text-sm font-medium text-ink transition-colors hover:bg-surface-muted"
            >
              <span>Preview changes</span>
            </button>
          </div>
        </div>

        <div className="mt-4 flex flex-col gap-3 rounded-lg border border-hairline bg-canvas/60 px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:px-4">
          <p className="text-xs leading-relaxed text-ink-muted">
            {canSyncRoutine
              ? `Want a fresh starter wardrobe tuned to ${activePalette.name}?`
              : "Select at least one active style in Wardrobe Routine below before re-seeding."}
          </p>

          <DestructiveConfirmDialog
            trigger={
              <button
                type="button"
                disabled={!canSyncRoutine}
                className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-md border border-hairline bg-canvas px-4 py-2 text-sm font-medium text-ink transition-colors enabled:hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-45"
              >
                <RotateCcw className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Re-seed starter capsule in {activePalette.name}</span>
              </button>
            }
            title={`Re-seed starter capsule in ${activePalette.name}?`}
            description={
              <>
                Replaces all {totalItemCount}{" "}
                {totalItemCount === 1 ? "item" : "items"} with a fresh starter
                capsule in {activePalette.name}, starting every piece at Need.
                Your saved sizes, sizing notes, socks &amp; hosiery rules,
                personal style rules, and Palette Guide answers stay intact.
              </>
            }
            dangerNotice={
              requiresReseedAck ? (
                <p>
                  <strong className="font-semibold text-danger">
                    This cannot be undone.
                  </strong>{" "}
                  Your {investedBreakdown}{" "}
                  {investedItemCount === 1 ? "piece" : "pieces"} (along with any
                  custom colors or per-item notes) will be permanently removed.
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
              )
            }
            showBackupRow={totalItemCount > 0}
            backupPromptLabel="Save a copy before replacing your wardrobe?"
            backupRequestedLabel="Backup download requested—verify the saved file before re-seeding."
            onBackupRequested={handleExportJson}
            requiresAck={requiresReseedAck}
            ackLabel={
              <>
                I understand this permanently replaces my {investedBreakdown}{" "}
                {investedItemCount === 1 ? "piece" : "pieces"}.
              </>
            }
            actionLabel="Re-seed starter capsule"
            onConfirm={() => {
              importEpochRef.current += 1;
              // Same invalidation as Reset: the re-seed destroys the imported
              // wardrobe a lingering import message would still describe.
              clearImportFeedback();
              onResetAndReseed(activePalette.id);
            }}
            isSyncBusy={false}
            watchKey={state.items}
          />
        </div>

        <OffPaletteDisclosure
          items={state.items}
          palette={activePalette}
          colorAppetite={activeColorAppetite}
          tuning={activeTuning}
          wardrobeTrack={activeTrack}
          fieldIdPrefix={fieldIdPrefix}
          toggleRef={offPaletteToggleRef}
          headingRef={paletteHeadingRef}
          onSelectItem={onSelectItem}
          onRecolorItems={onRecolorItems}
          onMarkColorEdited={onMarkColorEdited}
        />

        <SeedDriftDisclosure
          items={state.items}
          paletteId={activePalette.id}
          paletteName={activePalette.name}
          routine={currentRoutine}
          colorAppetite={activeColorAppetite}
          vibrancy={activeVibrancy}
          harmony={activeHarmony}
          track={activeTrack}
          seedDriftPlan={seedDriftPlan}
          fieldIdPrefix={fieldIdPrefix}
          toggleRef={seedDriftToggleRef}
          headingRef={paletteHeadingRef}
          onSelectItem={onSelectItem}
          onRecolorItems={onRecolorItems}
          onMarkColorEdited={onMarkColorEdited}
        />

        <div className="mt-5">
          <PaletteRecommender
            mode="collapsible"
            activePaletteId={activePalette.id}
            activeColorAppetite={activeColorAppetite}
            tuning={activeTuning}
            wardrobeTrack={activeTrack}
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
              activeTrack,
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
              <PaletteCard
                key={palette.id}
                palette={palette}
                isSelected={isSelected}
                onSelect={(paletteId) =>
                  onUpdateProfile({ activePaletteId: paletteId })
                }
                selectedClassName="flex min-h-11 flex-col items-start justify-center gap-2.5 rounded-lg border border-ink bg-surface-muted px-4 py-3 text-left transition-colors"
                unselectedClassName="flex min-h-11 flex-col items-start justify-center gap-2.5 rounded-lg border border-hairline bg-canvas px-4 py-3 text-left transition-colors hover:bg-surface-muted/60"
                swatchBarClassName="flex h-3 w-full overflow-hidden rounded-sm border border-ink/10"
                leading={
                  <>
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
                  </>
                }
              />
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
            <PaletteGuidanceChipList
              entries={activePalette.avoid}
              pillBgClass="bg-surface-muted/60"
              slashed
            />
          </div>

          {activePalette.contrastCautions.length > 0 && (
            <div className="space-y-2 border-t border-hairline pt-4">
              <h3 className="text-xs font-medium tracking-label text-ink-muted uppercase">
                Use with care
              </h3>
              <PaletteGuidanceChipList
                entries={activePalette.contrastCautions}
                pillBgClass="bg-canvas"
                slashed={false}
              />
            </div>
          )}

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

      <ProfilePreviewDialog
        mode="profile"
        open={previewOpen}
        onOpenChange={(open) => {
          if (!open) {
            closePreview();
            return;
          }
          setPreviewOpen(true);
        }}
        // The opening snapshot (not the live profile) anchors the dialog's
        // draft and dirty check, so a concurrent import cannot re-anchor an
        // open preview mid-edit (issue #220).
        initialSettings={previewOpening ?? resolvePreviewSettings()}
        existingItems={state.items}
        onCommit={handlePreviewCommit}
        onDiscard={closePreview}
        focusTargetRef={previewTriggerRef}
      />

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
            {formatSyncStatus(syncPlan, canSyncRoutine, hasSyncChanges)}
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

        <SyncBreakdownDisclosure
          plan={syncPlan}
          canSyncRoutine={canSyncRoutine}
          hasSyncChanges={hasSyncChanges}
          fieldIdPrefix={fieldIdPrefix}
        />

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

            <DestructiveConfirmDialog
              trigger={
                <button
                  type="button"
                  disabled={isSyncBusy}
                  className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-md border border-hairline bg-canvas px-4 py-2 text-sm font-medium text-ink-muted transition-colors enabled:hover:border-danger/40 enabled:hover:text-danger disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <Trash2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Reset all data</span>
                </button>
              }
              title="Reset all local data and start over?"
              description={
                <>
                  Clears only your local Lesswear data in this browser and
                  returns you to the initial onboarding flow. Remote backups in
                  Google Drive, downloaded JSON files, and unrelated browser
                  data are not affected.
                </>
              }
              dangerNotice={
                <>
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
                </>
              }
              showBackupRow={true}
              backupPromptLabel="Save a copy before clearing this device?"
              backupRequestedLabel="Backup download requested—verify the saved file before resetting."
              onBackupRequested={handleExportJson}
              requiresAck={true}
              ackLabel="I understand this permanently clears all local Lesswear data on this device."
              actionLabel="Reset all data"
              onConfirm={handleResetConfirm}
              isSyncBusy={isSyncBusy}
              watchKey={state}
            />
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
