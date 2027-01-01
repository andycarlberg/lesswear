import * as DialogPrimitive from "@radix-ui/react-dialog";
import { ChevronDown, SlidersHorizontal } from "lucide-react";
import type { RefObject } from "react";
import { type KeyboardEvent, useId, useMemo, useRef, useState } from "react";
import { PaletteTuningControls } from "@/components/PaletteTuningControls";
import { RoutineSelector } from "@/components/RoutineSelector";
import { PaletteCard } from "@/components/ui/palette-card";
import { COLOR_APPETITE_OPTION_BY_VALUE } from "@/data/paletteRecommenderOptions";
import { useActivePaletteContext } from "@/hooks/useActivePaletteContext";
import {
  buildCapsulePreview,
  buildClosetImpact,
  type PreviewSettings,
} from "@/lib/profilePreview";
import { hasActiveRoutineTier, PALETTES, resolvePalette } from "@/lib/seeding";
import { cn } from "@/lib/utils";
import { WARDROBE_TRACK_OPTIONS } from "@/lib/wardrobeTracks";
import type { WardrobeItem } from "@/types/wardrobe";
import { PreviewCapsuleGrid } from "./PreviewCapsuleGrid";
import { PreviewImpactPanel } from "./PreviewImpactPanel";

export interface ProfilePreviewDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly mode: "onboarding" | "profile";
  /** Concrete settings the draft re-initializes from on every open. */
  readonly initialSettings: PreviewSettings;
  /**
   * Current closet for the impact tab (profile mode). Absent in onboarding —
   * there is nothing saved to compare against yet.
   */
  readonly existingItems?: readonly WardrobeItem[] | undefined;
  /** Fires with the exact draft; the ENTRY owns closing and any dispatch. */
  readonly onCommit: (settings: PreviewSettings) => void;
  readonly onDiscard: () => void;
  /**
   * Entry-owned ref to the control that opened the preview. This dialog has
   * no Radix Trigger, so closing (Escape, Discard/Back, Apply) must restore
   * focus explicitly through `onCloseAutoFocus` — the entry stays the focus
   * owner (#112/#114 parent-owned pattern); the shell only redirects the
   * restore event.
   */
  readonly focusTargetRef?: RefObject<HTMLButtonElement | null> | undefined;
}

const PROFILE_TABS = [
  { id: "capsule", label: "Generated Capsule" },
  { id: "impact", label: "Impact on My Closet" },
] as const;

type ProfileTabId = (typeof PROFILE_TABS)[number]["id"];

/**
 * Field-wise dirty check — JSON.stringify is forbidden here (issue #220):
 * every scalar of PreviewSettings is compared directly, with the routine
 * broken down to climate plus each coverage tier.
 */
function isDraftDirty(
  draft: PreviewSettings,
  initial: PreviewSettings,
): boolean {
  return (
    draft.paletteId !== initial.paletteId ||
    draft.colorAppetite !== initial.colorAppetite ||
    draft.vibrancy !== initial.vibrancy ||
    draft.harmony !== initial.harmony ||
    draft.track !== initial.track ||
    draft.routine.climate !== initial.routine.climate ||
    draft.routine.coverage.lounge !== initial.routine.coverage.lounge ||
    draft.routine.coverage.everyday !== initial.routine.coverage.everyday ||
    draft.routine.coverage["smart-casual"] !==
      initial.routine.coverage["smart-casual"] ||
    draft.routine.coverage["business-casual"] !==
      initial.routine.coverage["business-casual"] ||
    draft.routine.coverage.formal !== initial.routine.coverage.formal
  );
}

type PreviewDialogBodyProps = Omit<
  ProfilePreviewDialogProps,
  "open" | "onOpenChange"
>;

/**
 * The preview body lives in its own component so the draft state
 * re-initializes from `initialSettings` on every open: Radix unmounts closed
 * dialog content, so each open is a fresh mount with the caller's current
 * settings (ADR 0009's no-persistence contract — no reset effects needed).
 */
function PreviewDialogBody({
  mode,
  initialSettings,
  existingItems,
  onCommit,
  onDiscard,
}: PreviewDialogBodyProps) {
  const [draft, setDraft] = useState<PreviewSettings>(initialSettings);
  const [activeTab, setActiveTab] = useState<ProfileTabId>("capsule");
  // PLP filter-panel pattern: the wardrobe pane is the main content; the
  // profile controls collapse behind an "Adjust settings" bar below `lg:`
  // and render as an always-visible left sidebar at `lg:`+ (pure CSS — no
  // matchMedia, keeping the shell IO-pure). The draft itself is untouched by
  // the toggle, so collapsing never loses edits.
  const [filtersOpen, setFiltersOpen] = useState(false);
  const fieldIdPrefix = useId();
  const settingsPanelId = `${fieldIdPrefix}-preview-settings-panel`;
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  // Focus restoration for the mobile expander: Done unmounts the panel the
  // user focused from, so it hands focus back to the visible toggle.
  const settingsToggleRef = useRef<HTMLButtonElement | null>(null);

  // Heavy memos key on the exhaustive draft scalar set (the
  // useActivePaletteContext contract: key on the primitives, never on the
  // hook's memoized output objects), so control tweaks recompute the plans
  // exactly once and unrelated re-renders never do.
  const { paletteId, colorAppetite, vibrancy, harmony, track, routine } = draft;
  const { climate, coverage } = routine;
  const {
    lounge,
    everyday,
    "smart-casual": smartCasual,
    "business-casual": businessCasual,
    formal,
  } = coverage;

  const paletteContext = useActivePaletteContext({
    paletteId,
    colorAppetite,
    vibrancy,
    harmony,
    track,
  });

  const capsulePlan = useMemo(
    () =>
      buildCapsulePreview({
        paletteId,
        colorAppetite,
        vibrancy,
        harmony,
        track,
        routine: {
          climate,
          coverage: {
            lounge,
            everyday,
            "smart-casual": smartCasual,
            "business-casual": businessCasual,
            formal,
          },
        },
      }),
    [
      paletteId,
      colorAppetite,
      vibrancy,
      harmony,
      track,
      climate,
      lounge,
      everyday,
      smartCasual,
      businessCasual,
      formal,
    ],
  );

  const impactPlan = useMemo(() => {
    if (existingItems === undefined) {
      return null;
    }
    return buildClosetImpact(
      {
        paletteId,
        colorAppetite,
        vibrancy,
        harmony,
        track,
        routine: {
          climate,
          coverage: {
            lounge,
            everyday,
            "smart-casual": smartCasual,
            "business-casual": businessCasual,
            formal,
          },
        },
      },
      existingItems,
    );
  }, [
    paletteId,
    colorAppetite,
    vibrancy,
    harmony,
    track,
    climate,
    lounge,
    everyday,
    smartCasual,
    businessCasual,
    formal,
    existingItems,
  ]);

  // Hand-rolled two-tab roving focus (ADR 0009: no @radix-ui/react-tabs).
  // The manager keeps tab refs in a useRef array and focuses them directly —
  // the shell never touches browser globals.
  function handleTabKeyDown(
    event: KeyboardEvent<HTMLButtonElement>,
    index: number,
  ): void {
    const tabCount = PROFILE_TABS.length;
    let nextIndex: number;
    switch (event.key) {
      case "ArrowRight":
        nextIndex = (index + 1) % tabCount;
        break;
      case "ArrowLeft":
        nextIndex = (index - 1 + tabCount) % tabCount;
        break;
      case "Home":
        nextIndex = 0;
        break;
      case "End":
        nextIndex = tabCount - 1;
        break;
      default:
        return;
    }
    event.preventDefault();
    const nextTab = PROFILE_TABS[nextIndex];
    if (nextTab === undefined) {
      return;
    }
    setActiveTab(nextTab.id);
    const nextNode = tabRefs.current[nextIndex];
    nextNode?.focus();
  }

  const isProfile = mode === "profile";
  const bannerCopy = isProfile
    ? "Previewing — your saved wardrobe hasn't changed"
    : "Previewing — nothing has been saved yet";

  // Compact settings summary for the collapsed filter bar (track · palette ·
  // appetite), resolved from the same sources the controls render.
  const settingsSummary = [
    WARDROBE_TRACK_OPTIONS.find((option) => option.value === track)?.label,
    PALETTES.find((basePalette) => basePalette.id === paletteId)?.name,
    COLOR_APPETITE_OPTION_BY_VALUE[colorAppetite]?.label,
  ]
    .filter((part) => typeof part === "string")
    .join(" · ");

  return (
    <>
      <header className="shrink-0 border-b border-hairline bg-surface px-4 pt-5 pb-4 sm:px-6">
        <div className="mx-auto max-w-6xl space-y-2">
          <DialogPrimitive.Title className="text-base font-semibold tracking-tight text-ink">
            Wardrobe preview
          </DialogPrimitive.Title>
          <DialogPrimitive.Description className="rounded-lg border border-hairline bg-canvas/70 px-3.5 py-2.5 text-xs leading-relaxed text-ink-muted">
            {bannerCopy}
          </DialogPrimitive.Description>
        </div>
      </header>

      {/* Collapsed-by-default settings bar below `lg:` (PLP filter pattern):
          compact draft summary plus the expander. Pure React state — the
          panel's mobile visibility is driven by `filtersOpen`, its desktop
          sidebar visibility by `lg:block`, never by browser globals. */}
      <div className="flex shrink-0 items-center justify-between gap-3 border-b border-hairline bg-surface px-4 py-2.5 sm:px-6 lg:hidden">
        <p className="flex min-w-0 items-center gap-2 text-xs text-ink-muted">
          <span className="sr-only">Preview settings:</span>
          <span className="min-w-0 truncate">{settingsSummary}</span>
        </p>
        <button
          type="button"
          ref={settingsToggleRef}
          aria-expanded={filtersOpen}
          aria-controls={settingsPanelId}
          onClick={() => setFiltersOpen((prev) => !prev)}
          className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg border border-hairline bg-canvas px-3.5 text-xs font-medium text-ink transition-colors hover:bg-surface-muted"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Adjust settings</span>
          <ChevronDown
            className={cn(
              "h-3.5 w-3.5 transition-transform",
              filtersOpen && "rotate-180",
            )}
            aria-hidden="true"
          />
        </button>
      </div>

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* Settings filter panel: replaces the wardrobe pane while expanded
            on mobile; an always-visible left sidebar at `lg:`+ so desktop
            users watch the wardrobe update live without toggling. */}
        <div
          id={settingsPanelId}
          className={cn(
            "min-h-0 flex-1 overflow-y-auto lg:w-72 lg:flex-none lg:border-r lg:border-hairline",
            filtersOpen ? "block" : "hidden",
            "lg:block",
          )}
        >
          <div className="space-y-4 p-4 sm:p-5">
            {/* Wizard-grade elevated cards (OnboardingView surface tokens):
                bg-surface panels on the canvas dialog so every control pops
                instead of blending into the warm background. */}
            <section className="rounded-xl border border-hairline bg-surface p-4">
              <fieldset className="border-0 p-0">
                <legend className="text-xs font-medium tracking-label text-ink-muted uppercase">
                  Starting wardrobe
                </legend>
                <div className="mt-3 grid grid-cols-1 gap-2">
                  {WARDROBE_TRACK_OPTIONS.map((option) => {
                    const isSelected = track === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() =>
                          setDraft((prev) => ({ ...prev, track: option.value }))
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
            </section>

            <section className="rounded-xl border border-hairline bg-surface p-4">
              <h3 className="text-xs font-medium tracking-label text-ink-muted uppercase">
                Color palette
              </h3>
              <fieldset className="mt-3 grid grid-cols-1 gap-2.5 border-0 p-0">
                <legend className="sr-only">Color palettes</legend>
                {PALETTES.map((basePalette) => {
                  const palette = resolvePalette(
                    basePalette.id,
                    colorAppetite,
                    { vibrancy, harmony },
                    track,
                  );
                  const isSelected = palette.id === paletteId;
                  return (
                    <PaletteCard
                      key={palette.id}
                      palette={palette}
                      isSelected={isSelected}
                      onSelect={(nextPaletteId) =>
                        setDraft((prev) => ({
                          ...prev,
                          paletteId: nextPaletteId,
                        }))
                      }
                      selectedClassName="flex min-h-11 flex-col items-start justify-center gap-2.5 rounded-lg border border-ink bg-surface-muted px-4 py-3 text-left transition-colors"
                      unselectedClassName="flex min-h-11 flex-col items-start justify-center gap-2.5 rounded-lg border border-hairline bg-canvas px-4 py-3 text-left transition-colors hover:bg-surface-muted/60"
                      swatchBarClassName="flex h-3 w-full overflow-hidden rounded-sm border border-ink/10"
                    />
                  );
                })}
              </fieldset>
              <PaletteTuningControls
                className="mt-4 border-t border-hairline pt-4"
                colorAppetite={colorAppetite}
                vibrancy={vibrancy}
                harmony={harmony}
                onColorAppetiteChange={(nextAppetite) =>
                  setDraft((prev) => ({
                    ...prev,
                    colorAppetite: nextAppetite,
                  }))
                }
                onVibrancyChange={(nextVibrancy) =>
                  setDraft((prev) => ({ ...prev, vibrancy: nextVibrancy }))
                }
                onHarmonyChange={(nextHarmony) =>
                  setDraft((prev) => ({ ...prev, harmony: nextHarmony }))
                }
                surface="canvas"
              />
            </section>

            <section
              aria-label="Routine and climate"
              className="rounded-xl border border-hairline bg-surface p-4"
            >
              <RoutineSelector
                value={routine}
                onChange={(nextRoutine) =>
                  setDraft((prev) => ({ ...prev, routine: nextRoutine }))
                }
                wardrobeTrack={track}
              />
            </section>
          </div>

          {/* Mobile-only collapse control: returns from the settings panel to
              the wardrobe pane without touching the draft. */}
          <div className="sticky bottom-0 mt-4 border-t border-hairline bg-surface px-4 py-3 lg:hidden">
            <button
              type="button"
              onClick={() => {
                setFiltersOpen(false);
                settingsToggleRef.current?.focus();
              }}
              className="min-h-11 w-full rounded-lg bg-ink px-4 py-2.5 text-sm font-medium text-surface transition-opacity hover:opacity-90"
            >
              Done
            </button>
          </div>
        </div>

        {/* Main content pane: the wardrobe preview (and, in profile mode, the
            tablist + active tabpanel) is immediately visible on open. */}
        <div
          className={cn(
            "min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-6",
            filtersOpen ? "hidden lg:block" : "block",
          )}
        >
          <div className="mx-auto max-w-5xl">
            {isProfile ? (
              <section className="space-y-4">
                <div
                  role="tablist"
                  aria-label="Preview views"
                  className="flex flex-wrap gap-2"
                >
                  {PROFILE_TABS.map((tab, index) => {
                    const isActive = activeTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        ref={(node) => {
                          tabRefs.current[index] = node;
                        }}
                        type="button"
                        role="tab"
                        id={`${fieldIdPrefix}-preview-tab-${tab.id}`}
                        aria-selected={isActive}
                        aria-controls={`${fieldIdPrefix}-preview-panel-${tab.id}`}
                        tabIndex={isActive ? 0 : -1}
                        onClick={() => setActiveTab(tab.id)}
                        onKeyDown={(event) => handleTabKeyDown(event, index)}
                        className={cn(
                          "inline-flex min-h-11 items-center justify-center rounded-lg border px-3.5 py-2 text-xs font-medium transition-colors",
                          isActive
                            ? "border-ink bg-surface-muted text-ink"
                            : "border-hairline bg-surface text-ink-muted hover:border-ink/35 hover:text-ink",
                        )}
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </div>
                {activeTab === "capsule" ? (
                  <div
                    role="tabpanel"
                    id={`${fieldIdPrefix}-preview-panel-capsule`}
                    aria-labelledby={`${fieldIdPrefix}-preview-tab-capsule`}
                    // biome-ignore lint/a11y/noNoninteractiveTabindex: W3C tabs pattern — a panel without focusable content is itself focusable so Tab from the active tab reaches the preview content
                    tabIndex={0}
                  >
                    <PreviewCapsuleGrid
                      closet={capsulePlan.closet}
                      colorRanks={capsulePlan.colorRanks}
                      palette={paletteContext.activePalette}
                    />
                  </div>
                ) : (
                  <div
                    role="tabpanel"
                    id={`${fieldIdPrefix}-preview-panel-impact`}
                    aria-labelledby={`${fieldIdPrefix}-preview-tab-impact`}
                    // biome-ignore lint/a11y/noNoninteractiveTabindex: W3C tabs pattern — a panel without focusable content is itself focusable so Tab from the active tab reaches the preview content
                    tabIndex={0}
                  >
                    {impactPlan !== null ? (
                      <PreviewImpactPanel
                        plan={impactPlan}
                        routineSyncAvailable={hasActiveRoutineTier(routine)}
                      />
                    ) : (
                      <p className="rounded-lg border border-hairline bg-surface px-3.5 py-3 text-xs leading-relaxed text-ink-muted">
                        Nothing to compare against yet — pieces you save will
                        show up here.
                      </p>
                    )}
                  </div>
                )}
              </section>
            ) : (
              <PreviewCapsuleGrid
                closet={capsulePlan.closet}
                colorRanks={capsulePlan.colorRanks}
                palette={paletteContext.activePalette}
              />
            )}
          </div>
        </div>
      </div>

      <footer className="shrink-0 border-t border-hairline bg-surface px-4 py-4 sm:px-6">
        <div className="mx-auto flex max-w-6xl flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          {isProfile ? (
            <>
              <button
                type="button"
                disabled={!isDraftDirty(draft, initialSettings)}
                onClick={() => onCommit(draft)}
                className="inline-flex min-h-11 items-center justify-center rounded-md bg-ink px-4 py-2 text-sm font-medium text-surface transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
              >
                Apply changes
              </button>
              <button
                type="button"
                onClick={() => onDiscard()}
                className="inline-flex min-h-11 items-center justify-center rounded-md border border-hairline bg-surface px-4 py-2 text-sm font-medium text-ink transition-colors hover:bg-surface-muted"
              >
                Discard
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                disabled={!hasActiveRoutineTier(routine)}
                onClick={() => onCommit(draft)}
                className="inline-flex min-h-11 items-center justify-center rounded-md bg-ink px-4 py-2 text-sm font-medium text-surface transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
              >
                Start with this wardrobe
              </button>
              <button
                type="button"
                onClick={() => onDiscard()}
                className="inline-flex min-h-11 items-center justify-center rounded-md border border-hairline bg-surface px-4 py-2 text-sm font-medium text-ink transition-colors hover:bg-surface-muted"
              >
                Back to guided setup
              </button>
            </>
          )}
        </div>
      </footer>
    </>
  );
}

/**
 * Shared ephemeral preview shell (issue #220, ADR 0009): a full-viewport
 * Radix dialog in a PLP layout — wardrobe pane as the main content,
 * collapsible profile-settings filter panel (sidebar at `lg:`+), and — in
 * profile mode — a hand-rolled two-tab layout with a closet-impact panel.
 * Every control binds to an unpersisted draft; Apply/Discard hand the draft
 * to the entry callbacks and this shell never dispatches or closes itself.
 */
export function ProfilePreviewDialog({
  open,
  onOpenChange,
  mode,
  initialSettings,
  existingItems,
  onCommit,
  onDiscard,
  focusTargetRef,
}: ProfilePreviewDialogProps) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-ink/30 backdrop-blur-[1px]" />
        <DialogPrimitive.Content
          className="fixed inset-0 z-50 flex flex-col bg-canvas text-ink"
          onCloseAutoFocus={(event) => {
            const target = focusTargetRef?.current;
            if (target) {
              event.preventDefault();
              target.focus();
            }
          }}
        >
          <PreviewDialogBody
            mode={mode}
            initialSettings={initialSettings}
            existingItems={existingItems}
            onCommit={onCommit}
            onDiscard={onDiscard}
          />
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
