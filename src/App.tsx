import {
  AlertTriangle,
  type LucideIcon,
  Shirt,
  UserRound,
  X,
} from "lucide-react";
import { useState } from "react";
import { GarmentContactSheet } from "@/components/GarmentContactSheet";
import { ItemDetailSheet } from "@/components/ItemDetailSheet";
import { OnboardingView } from "@/components/OnboardingView";
import { ReferenceView } from "@/components/ReferenceView";
import { WardrobeView } from "@/components/WardrobeView";
import { resolvePalette } from "@/data/palettes";
import { useWardrobeStore } from "@/hooks/useWardrobeStore";
import { cn } from "@/lib/utils";
import type { WardrobeItem } from "@/types/wardrobe";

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
}

function StorageErrorBanner({
  message,
  onDismiss,
  onDiscardSavedData,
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
              {onDiscardSavedData
                ? "Storage warning · Saving paused"
                : "Storage warning"}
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
              Clear saved data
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
    deleteItem,
    setItemStatus,
    updateProfile,
    importJson,
    exportJson,
    resetAndReseed,
    syncRoutine,
  } = useWardrobeStore();

  const [activeTab, setActiveTab] = useState<AppTab>("wardrobe");
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [sheetMode, setSheetMode] = useState<SheetMode>("closed");

  const activePalette = resolvePalette(
    state.profile.activePaletteId,
    state.profile.colorAppetite,
  );
  const showOnboarding = !state.seeded && state.items.length === 0;

  const selectedItem =
    sheetMode === "edit" && selectedItemId !== null
      ? (state.items.find((item) => item.id === selectedItemId) ?? null)
      : null;

  const isSheetOpen =
    sheetMode === "create" || (sheetMode === "edit" && selectedItem !== null);

  function handleSelectItem(item: WardrobeItem) {
    setSelectedItemId(item.id);
    setSheetMode("edit");
  }

  function handleAddItem() {
    setSelectedItemId(null);
    setSheetMode("create");
  }

  function handleSheetOpenChange(open: boolean) {
    if (!open) {
      setSheetMode("closed");
      setSelectedItemId(null);
    }
  }

  function handleBrandClick() {
    if (activeTab === "wardrobe") {
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    setActiveTab("wardrobe");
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
        <OnboardingView
          initialPaletteId={state.profile.activePaletteId}
          initialColorAppetite={state.profile.colorAppetite}
          initialGuideAnswers={state.profile.paletteGuideAnswers}
          initialRoutine={state.profile.starterRoutine}
          onLoadStarterCapsule={loadStarterCapsule}
          onStartEmpty={startEmpty}
        />
      </div>
    );
  }

  return (
    <div className="flex min-h-dvh flex-col bg-canvas">
      {storageError !== null ? (
        <StorageErrorBanner
          message={storageError}
          onDismiss={clearStorageError}
          onDiscardSavedData={
            persistenceBlocked ? discardPreservedStorage : undefined
          }
        />
      ) : null}

      <header className="sticky top-0 z-30 hidden border-b border-hairline bg-surface/95 backdrop-blur-xs md:flex">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between px-6 py-2.5">
          <button
            type="button"
            onClick={handleBrandClick}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg px-1.5 text-xs font-medium tracking-[0.16em] text-ink-muted uppercase transition-colors hover:text-ink"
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
                  onClick={() => setActiveTab(tab.id)}
                  className={cn(
                    "inline-flex min-h-11 items-center gap-2 rounded-lg px-4 text-sm font-medium transition-colors",
                    isActive
                      ? "bg-surface-muted text-ink"
                      : "text-ink-muted hover:bg-canvas hover:text-ink",
                  )}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      <main className="flex-1 pb-[calc(4.75rem+env(safe-area-inset-bottom))] md:pb-10">
        {activeTab === "wardrobe" ? (
          <WardrobeView
            items={state.items}
            activePalette={activePalette}
            onSelectItem={handleSelectItem}
            onAddItem={handleAddItem}
            onSetStatus={setItemStatus}
          />
        ) : (
          <div className="mx-auto max-w-4xl px-4 py-6 sm:px-6 sm:py-8">
            <ReferenceView
              state={state}
              onUpdateProfile={updateProfile}
              onResetAndReseed={resetAndReseed}
              onSyncRoutine={syncRoutine}
              onExportJson={exportJson}
              onImportJson={importJson}
            />
          </div>
        )}
      </main>

      <nav
        aria-label="Primary navigation"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-hairline bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xs md:hidden"
      >
        <div className="grid grid-cols-2">
          {NAV_TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                aria-current={isActive ? "page" : undefined}
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  "flex min-h-12 flex-col items-center justify-center gap-0.5 px-3 py-2 text-xs font-medium transition-colors",
                  isActive ? "text-ink" : "text-ink-muted hover:text-ink",
                )}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <ItemDetailSheet
        open={isSheetOpen}
        onOpenChange={handleSheetOpenChange}
        item={selectedItem}
        activePalette={activePalette}
        onSaveNew={addItem}
        onUpdateItem={updateItem}
        onSetStatus={setItemStatus}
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
