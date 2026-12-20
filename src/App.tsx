import {
  AlertTriangle,
  type LucideIcon,
  Shirt,
  UserRound,
  X,
} from "lucide-react";
import { useMemo, useState } from "react";
import { GarmentContactSheet } from "@/components/GarmentContactSheet";
import { ItemDetailSheet } from "@/components/ItemDetailSheet";
import { OnboardingView } from "@/components/OnboardingView";
import { ReferenceView } from "@/components/ReferenceView";
import { SiteFooter } from "@/components/SiteFooter";
import { WardrobeView } from "@/components/WardrobeView";
import { DEFAULT_COLOR_APPETITE } from "@/data/palettes";
import { DEFAULT_STARTER_ROUTINE } from "@/data/routineOptions";
import { useStorageSync } from "@/hooks/useStorageSync";
import {
  useWardrobeStore,
  type WardrobeItemPatch,
} from "@/hooks/useWardrobeStore";
import { resolvePalette } from "@/lib/seeding";
import { cn } from "@/lib/utils";
import { getCuratedColorRanks } from "@/lib/wardrobeOrder";
import {
  DEFAULT_SEARCH_ENGINE,
  DEFAULT_WARDROBE_TRACK,
  type WardrobeItem,
} from "@/types/wardrobe";

type AppTab = "wardrobe" | "profile";
type SheetMode = "closed" | "create" | "edit";

interface NavTabConfig {
  readonly id: AppTab;
  readonly label: string;
  readonly icon: LucideIcon;
}

const NAV_TABS: readonly NavTabConfig[] = [
  { id: "wardrobe", label: "Wardrobe", icon: Shirt },
  { id: "profile", label: "Profile", icon: UserRound },
];

interface StorageErrorBannerProps {
  message: string;
  onDismiss: () => void;
  onDiscardSavedData?: (() => void) | undefined;
  title?: string | undefined;
  actionLabel?: string | undefined;
}

function StorageErrorBanner({
  message,
  onDismiss,
  onDiscardSavedData,
  title,
  actionLabel = "Clear saved data",
}: StorageErrorBannerProps) {
  return (
    <div
      role="alert"
      className="border-b border-danger/30 bg-surface px-4 py-3 text-ink sm:px-6"
    >
      <div className="mx-auto flex max-w-6xl items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-2.5 pt-1">
          <AlertTriangle
            className="mt-0.5 h-4 w-4 shrink-0 text-danger"
            aria-hidden="true"
          />
          <div className="min-w-0 text-sm leading-snug">
            <p className="font-medium text-ink">
              {title ??
                (onDiscardSavedData
                  ? "Storage warning · Saving paused"
                  : "Storage warning")}
            </p>
            <p className="mt-0.5 text-xs text-ink-muted">{message}</p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {onDiscardSavedData ? (
            <button
              type="button"
              onClick={onDiscardSavedData}
              className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-md border border-hairline bg-canvas px-3 text-xs font-medium text-ink transition-colors hover:bg-surface-muted"
            >
              {actionLabel}
            </button>
          ) : null}
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss storage warning"
            className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-md text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}

function WardrobeApp() {
  const {
    state,
    storageError,
    persistenceBlocked,
    clearStorageError,
    discardPreservedStorage,
    loadStarterCapsule,
    startEmpty,
    addItem,
    updateItem,
    recolorItems,
    deleteItem,
    setItemStatus,
    adjustSockOwned,
    setSockTarget,
    updateProfile,
    importJson,
    exportJson,
    resetAndReseed,
    resetAllData,
    syncRoutine,
    markColorEdited,
  } = useWardrobeStore();

  const storageSync = useStorageSync({ exportJson, importJson });

  const [activeTab, setActiveTab] = useState<AppTab>("wardrobe");
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [sheetMode, setSheetMode] = useState<SheetMode>("closed");
  const [triageQueueIds, setTriageQueueIds] = useState<string[]>([]);
  const [syncResetError, setSyncResetError] = useState<string | null>(null);

  const activePalette = resolvePalette(
    state.profile.activePaletteId,
    state.profile.colorAppetite,
    {
      vibrancy: state.profile.paletteVibrancy,
      harmony: state.profile.paletteHarmony,
    },
  );

  // Curated color ranks for the wardrobe grid sort (issue #67/#73): derived
  // once per generation context, never per item.
  const capsuleColorRanks = useMemo(
    () =>
      getCuratedColorRanks(
        state.profile.activePaletteId,
        state.profile.starterRoutine ?? DEFAULT_STARTER_ROUTINE,
        state.profile.colorAppetite ?? DEFAULT_COLOR_APPETITE,
        {
          vibrancy: state.profile.paletteVibrancy,
          harmony: state.profile.paletteHarmony,
        },
        state.profile.wardrobeTrack ?? DEFAULT_WARDROBE_TRACK,
      ),
    [
      state.profile.activePaletteId,
      state.profile.starterRoutine,
      state.profile.colorAppetite,
      state.profile.paletteVibrancy,
      state.profile.paletteHarmony,
      state.profile.wardrobeTrack,
    ],
  );
  const showOnboarding = !state.seeded && state.items.length === 0;

  const selectedItem =
    sheetMode === "edit" && selectedItemId !== null
      ? (state.items.find((item) => item.id === selectedItemId) ?? null)
      : null;

  const isSheetOpen =
    sheetMode === "create" || (sheetMode === "edit" && selectedItem !== null);

  const activeTriageQueue = triageQueueIds.filter((id) =>
    state.items.some((entry) => entry.id === id),
  );
  const currentTriageIndex =
    selectedItemId !== null ? activeTriageQueue.indexOf(selectedItemId) : -1;
  const nextTriageItemId =
    currentTriageIndex >= 0
      ? (activeTriageQueue[currentTriageIndex + 1] ?? null)
      : null;
  const triagePosition =
    currentTriageIndex >= 0
      ? {
          current: currentTriageIndex + 1,
          total: activeTriageQueue.length,
          hasNext: nextTriageItemId !== null,
        }
      : undefined;

  function handleSelectItem(item: WardrobeItem) {
    setSelectedItemId(item.id);
    setSheetMode("edit");
    setTriageQueueIds([]);
  }

  function handleSelectOffPaletteItem(
    item: WardrobeItem,
    queueIds?: readonly string[],
  ) {
    setSelectedItemId(item.id);
    setSheetMode("edit");
    setTriageQueueIds(queueIds ? [...queueIds] : []);
  }

  function handleAddItem() {
    setSelectedItemId(null);
    setSheetMode("create");
    setTriageQueueIds([]);
  }

  function handleSheetOpenChange(open: boolean) {
    if (!open) {
      setSheetMode("closed");
      setSelectedItemId(null);
      setTriageQueueIds([]);
    }
  }

  function handleSaveAndNext(id: string, updates: WardrobeItemPatch) {
    updateItem(id, updates);
    if (nextTriageItemId !== null) {
      setSelectedItemId(nextTriageItemId);
    } else {
      setSheetMode("closed");
      setSelectedItemId(null);
      setTriageQueueIds([]);
    }
  }

  function handleSelectTab(nextTab: AppTab) {
    if (nextTab === activeTab) {
      const prefersReducedMotion =
        typeof window !== "undefined" &&
        typeof window.matchMedia === "function" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      window.scrollTo({
        top: 0,
        behavior: prefersReducedMotion ? "auto" : "smooth",
      });
      return;
    }
    setActiveTab(nextTab);
    window.scrollTo(0, 0);
  }

  function handleBrandClick() {
    handleSelectTab("wardrobe");
  }

  function handleResetAllData(): boolean {
    // Prevent resetting while a remote sync (save/open/list) is in flight so
    // an async completion cannot re-persist cleared sync link metadata.
    if (storageSync.busyAction !== "none") {
      return false;
    }
    const result = resetAllData();
    if (!result.ok) {
      return false;
    }
    const disconnectResult = storageSync.disconnect();
    setSyncResetError(disconnectResult.ok ? null : disconnectResult.error);
    setActiveTab("wardrobe");
    setSheetMode("closed");
    setSelectedItemId(null);
    setTriageQueueIds([]);
    window.scrollTo(0, 0);
    return true;
  }

  function handleRetrySyncCleanup() {
    const result = storageSync.disconnect();
    setSyncResetError(result.ok ? null : result.error);
  }

  if (showOnboarding) {
    return (
      <div className="min-h-dvh bg-canvas">
        {storageError !== null ? (
          <StorageErrorBanner
            message={storageError}
            onDismiss={clearStorageError}
            onDiscardSavedData={
              persistenceBlocked ? discardPreservedStorage : undefined
            }
          />
        ) : null}
        {syncResetError !== null ? (
          <StorageErrorBanner
            title="Local wardrobe cleared · Sync link still saved"
            message={`${syncResetError} Your remote Google Drive files were not deleted.`}
            actionLabel="Retry sync cleanup"
            onDismiss={() => setSyncResetError(null)}
            onDiscardSavedData={handleRetrySyncCleanup}
          />
        ) : null}
        <OnboardingView
          initialPaletteId={state.profile.activePaletteId}
          initialWardrobeTrack={state.profile.wardrobeTrack}
          initialColorAppetite={state.profile.colorAppetite}
          initialVibrancy={state.profile.paletteVibrancy}
          initialHarmony={state.profile.paletteHarmony}
          initialGuideAnswers={state.profile.paletteGuideAnswers}
          initialRoutine={state.profile.starterRoutine}
          onLoadStarterCapsule={loadStarterCapsule}
          onStartEmpty={startEmpty}
        />
      </div>
    );
  }

  return (
    <div className="flex min-h-svh flex-col bg-canvas">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:inline-flex focus:min-h-11 focus:items-center focus:rounded-lg focus:bg-ink focus:px-4 focus:text-sm focus:font-medium focus:text-surface"
      >
        Skip to main content
      </a>
      {storageError !== null ? (
        <StorageErrorBanner
          message={storageError}
          onDismiss={clearStorageError}
          onDiscardSavedData={
            persistenceBlocked ? discardPreservedStorage : undefined
          }
        />
      ) : null}

      <header className="sticky top-0 z-30 border-b border-hairline bg-surface">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-2 px-4 py-2 sm:px-6 sm:py-2.5">
          <button
            type="button"
            onClick={handleBrandClick}
            className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-lg px-1.5 text-xs font-medium tracking-eyebrow text-ink-muted uppercase transition-colors hover:text-ink"
          >
            <img
              src="./favicon.svg"
              alt=""
              aria-hidden="true"
              className="h-6 w-6 shrink-0 rounded-sm"
            />
            <span>Lesswear</span>
          </button>

          <nav
            aria-label="Primary navigation"
            className="flex items-center gap-1"
          >
            {NAV_TABS.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  aria-current={isActive ? "page" : undefined}
                  onClick={() => handleSelectTab(tab.id)}
                  className={cn(
                    "inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-colors sm:gap-2 sm:px-4 sm:text-sm",
                    isActive
                      ? "bg-surface-muted text-ink"
                      : "text-ink-muted hover:bg-canvas hover:text-ink",
                  )}
                >
                  {/* Issue #123: the 16px decorative icons are hidden below
                      384px so the tab labels alone carry navigation and the
                      header row's min-content fits a 320px viewport. Icons are
                      aria-hidden; labels stay visible and min-h-11 is
                      untouched. */}
                  <Icon
                    className="hidden h-4 w-4 shrink-0 xs:inline"
                    aria-hidden="true"
                  />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      <main
        id="main-content"
        tabIndex={-1}
        className="flex-1 pb-safe-10 focus:outline-none md:pb-10"
      >
        {activeTab === "wardrobe" ? (
          <WardrobeView
            items={state.items}
            colorRanks={capsuleColorRanks}
            onSelectItem={handleSelectItem}
            onAddItem={handleAddItem}
            onSetStatus={setItemStatus}
            onAdjustSockOwned={adjustSockOwned}
          />
        ) : (
          <div className="mx-auto max-w-4xl px-4 py-6 sm:px-6 sm:py-8">
            <ReferenceView
              state={state}
              onUpdateProfile={updateProfile}
              onResetAndReseed={resetAndReseed}
              onResetAllData={handleResetAllData}
              onSyncRoutine={syncRoutine}
              onExportJson={exportJson}
              onImportJson={importJson}
              onSelectItem={handleSelectOffPaletteItem}
              onRecolorItems={recolorItems}
              onMarkColorEdited={markColorEdited}
              storageSync={storageSync}
            />
          </div>
        )}
      </main>

      <SiteFooter className="mx-auto w-full max-w-6xl px-4 pb-safe-6 sm:px-6" />

      <ItemDetailSheet
        open={isSheetOpen}
        onOpenChange={handleSheetOpenChange}
        item={selectedItem}
        activePalette={activePalette}
        existingItems={state.items}
        colorAppetite={state.profile.colorAppetite}
        paletteMood={{
          vibrancy: state.profile.paletteVibrancy,
          harmony: state.profile.paletteHarmony,
        }}
        wardrobeTrack={state.profile.wardrobeTrack ?? DEFAULT_WARDROBE_TRACK}
        searchEngine={state.profile.searchEngine ?? DEFAULT_SEARCH_ENGINE}
        starterRoutine={state.profile.starterRoutine ?? DEFAULT_STARTER_ROUTINE}
        categorySizes={state.profile.categorySizes}
        triagePosition={triagePosition}
        onSaveNew={addItem}
        onUpdateItem={updateItem}
        onSaveAndNext={triagePosition?.hasNext ? handleSaveAndNext : undefined}
        onSetStatus={setItemStatus}
        onAdjustSockOwned={adjustSockOwned}
        onSetSockTarget={setSockTarget}
        onDeleteItem={deleteItem}
      />
    </div>
  );
}

/** Root application shell routing between garment preview, onboarding, and main views. */
export function App() {
  const isGarmentPreview =
    typeof window !== "undefined" &&
    new URLSearchParams(window.location.search).get("preview") === "garments";

  if (isGarmentPreview) {
    return <GarmentContactSheet />;
  }

  return <WardrobeApp />;
}
