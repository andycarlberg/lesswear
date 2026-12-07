import { AlertTriangle, Check, Download, Upload } from "lucide-react";
import { useId, useRef, useState } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { StorageSyncController } from "@/hooks/useStorageSync";
import { cn } from "@/lib/utils";
import type { RemoteFileRef } from "@/types/storage";

export interface StorageSyncSectionProps {
  sync: StorageSyncController;
  onExportJson: () => string;
}

function formatBackupDate(date: Date): string {
  const year = String(date.getFullYear());
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function downloadBackupJson(exportJson: () => string): void {
  const blob = new Blob([exportJson()], { type: "application/json" });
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

function formatRelativeModifiedTime(modifiedTime: string): string {
  const modifiedAt = new Date(modifiedTime);
  if (Number.isNaN(modifiedAt.getTime())) {
    return "unknown time";
  }
  const minuteMs = 60_000;
  const hourMs = 60 * minuteMs;
  const dayMs = 24 * hourMs;
  const diffMs = modifiedAt.getTime() - Date.now();
  const magnitude = Math.abs(diffMs);
  if (magnitude < hourMs) {
    const minutes = Math.max(1, Math.round(magnitude / minuteMs));
    return diffMs < 0 ? `${minutes} min ago` : `in ${minutes} min`;
  }
  if (magnitude < dayMs) {
    const hours = Math.round(magnitude / hourMs);
    return diffMs < 0 ? `${hours} hr ago` : `in ${hours} hr`;
  }
  const days = Math.round(magnitude / dayMs);
  if (days < 30) {
    return diffMs < 0
      ? `${days} day${days === 1 ? "" : "s"} ago`
      : `in ${days} day${days === 1 ? "" : "s"}`;
  }
  return modifiedAt.toLocaleDateString();
}

export function StorageSyncSection({
  sync,
  onExportJson,
}: StorageSyncSectionProps) {
  const fieldIdPrefix = useId();
  const [openDialogOpen, setOpenDialogOpen] = useState(false);
  const [openAcknowledged, setOpenAcknowledged] = useState(false);
  const [backupRequested, setBackupRequested] = useState(false);
  const openButtonRef = useRef<HTMLButtonElement | null>(null);

  const {
    connection,
    busyAction,
    error,
    metadata,
    remoteFiles,
    conflict,
    online,
    isConfigured,
    syncStatus,
  } = sync;

  const isBusy = busyAction !== "none";
  const showRemoteWarning = syncStatus === "remote-ahead";
  // Opening replaces the entire local wardrobe, saved or not — the
  // acknowledgment is required on every remote-over-local open.
  const fileButtonsDisabled = isBusy || !openAcknowledged;

  let statusMessage: string;
  if (!isConfigured) {
    statusMessage =
      "Google Drive isn't configured for this install. Add a Google OAuth client ID to enable it.";
  } else if (!online) {
    statusMessage =
      "You're offline. Saves and opens from Drive resume when you're back online.";
  } else if (connection === "connecting") {
    statusMessage = "Connecting to Google Drive…";
  } else if (connection !== "connected") {
    statusMessage =
      "Connect to keep a copy of your wardrobe in your own Google Drive. Everything still works offline—Drive is only touched when you choose Save or Open.";
  } else {
    const fileName = metadata?.fileRef?.name ?? null;
    switch (syncStatus) {
      case "remote-ahead":
        statusMessage = `The copy in Drive changed after your last save${
          fileName ? ` ("${fileName}")` : ""
        }. Open it to keep those changes, or save to replace them.`;
        break;
      case "local-ahead":
        statusMessage = fileName
          ? `Changes on this device aren't saved to "${fileName}" yet.`
          : "No wardrobe copy in Drive yet. Save a copy to get started.";
        break;
      case "synced":
        statusMessage = fileName
          ? `Saved to Drive as "${fileName}".`
          : "Connected to Google Drive. Save a copy to get started.";
        break;
      default:
        statusMessage = "Connected to Google Drive.";
    }
  }

  function handleOpenDialogChange(open: boolean) {
    setOpenDialogOpen(open);
    setOpenAcknowledged(false);
    setBackupRequested(false);
    if (open) {
      void sync.refreshStatus();
    }
  }

  function handleOpenFile(ref: RemoteFileRef) {
    setOpenDialogOpen(false);
    void sync.openFromProvider(ref);
  }

  function handleBackupDownload() {
    downloadBackupJson(onExportJson);
    setBackupRequested(true);
  }

  return (
    <section
      aria-labelledby={`${fieldIdPrefix}-drive-heading`}
      className="rounded-xl border border-hairline bg-surface p-5 sm:p-6"
    >
      <div className="border-b border-hairline pb-4">
        <h2
          id={`${fieldIdPrefix}-drive-heading`}
          className="text-base font-semibold tracking-tight text-ink"
        >
          Google Drive
        </h2>
        <p className="mt-1 text-sm text-ink-muted">
          Save a copy to your Google Drive or open a wardrobe from Drive. Your
          wardrobe still lives on this device—Drive is only touched when you
          choose Save or Open.
        </p>
      </div>

      <div className="mt-4 flex flex-col gap-3">
        <div
          className={cn(
            "rounded-lg border px-3.5 py-2.5",
            showRemoteWarning
              ? "border-danger/30 bg-danger/5"
              : "border-hairline bg-canvas/60",
          )}
        >
          {showRemoteWarning ? (
            <span className="flex items-center gap-1.5 text-xs font-semibold text-danger">
              <AlertTriangle
                className="h-3.5 w-3.5 shrink-0"
                aria-hidden="true"
              />
              <span>Drive copy changed</span>
            </span>
          ) : null}
          <p
            aria-live="polite"
            className={cn(
              "text-xs leading-relaxed",
              showRemoteWarning ? "text-ink" : "text-ink-muted",
            )}
          >
            {statusMessage}
          </p>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
          {connection === "connected" ? (
            <>
              <button
                type="button"
                disabled={isBusy || !online}
                onClick={() => {
                  void sync.saveToProvider();
                }}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-md bg-ink px-4 py-2 text-sm font-medium text-surface transition-opacity enabled:hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Upload className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  {busyAction === "saving" ? "Saving…" : "Save to Drive"}
                </span>
              </button>
              <button
                ref={openButtonRef}
                type="button"
                disabled={isBusy || !online}
                onClick={() => handleOpenDialogChange(true)}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-md border border-hairline bg-canvas px-4 py-2 text-sm font-medium text-ink transition-colors enabled:hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  {busyAction === "listing"
                    ? "Checking Drive…"
                    : "Open from Drive"}
                </span>
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => sync.disconnect()}
                className="inline-flex min-h-11 items-center justify-center rounded-md border border-hairline bg-canvas px-4 py-2 text-sm font-medium text-ink transition-colors enabled:hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-45"
              >
                Disconnect
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled={!isConfigured || !online || connection === "connecting"}
              onClick={() => {
                void sync.connect();
              }}
              className="inline-flex min-h-11 items-center justify-center rounded-md bg-ink px-4 py-2 text-sm font-medium text-surface transition-opacity enabled:hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
            >
              {connection === "connecting"
                ? "Connecting…"
                : "Connect Google Drive"}
            </button>
          )}
        </div>

        {error ? (
          <p role="alert" className="text-sm text-danger">
            {error.message}
          </p>
        ) : null}
      </div>

      <Dialog open={openDialogOpen} onOpenChange={handleOpenDialogChange}>
        <DialogContent
          onCloseAutoFocus={(event) => {
            // The dialog has no DialogTrigger (Open is a plain onClick
            // button), so Radix would drop focus to the document body on
            // close — return it to the button that opened the dialog.
            event.preventDefault();
            openButtonRef.current?.focus();
          }}
        >
          <DialogHeader>
            <DialogTitle>Open a wardrobe from Drive</DialogTitle>
            <DialogDescription>
              Choose a wardrobe file to open. Opening replaces the wardrobe
              currently saved on this device.
            </DialogDescription>
          </DialogHeader>

          <div className="mt-4 rounded-lg border border-danger/30 bg-danger/5 px-3.5 py-3 text-xs leading-relaxed text-ink">
            <p>
              <strong className="font-semibold text-danger">
                This replaces your current wardrobe.
              </strong>{" "}
              Download a backup copy first if you want to keep what's on this
              device.
            </p>
          </div>
          <div className="mt-3 flex flex-col gap-2 rounded-lg border border-hairline bg-canvas/60 px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between">
            <p aria-live="polite" className="text-xs text-ink-muted">
              {backupRequested
                ? "Backup download requested—verify the saved file before opening."
                : "Save a copy before opening?"}
            </p>
            <button
              type="button"
              onClick={handleBackupDownload}
              className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-md border border-hairline bg-surface px-3.5 py-2 text-xs font-medium text-ink transition-colors hover:bg-surface-muted"
            >
              {backupRequested ? (
                <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              )}
              <span>
                {backupRequested
                  ? "Backup download requested"
                  : "Download backup JSON"}
              </span>
            </button>
          </div>
          <label
            htmlFor={`${fieldIdPrefix}-open-ack`}
            className="mt-3 flex min-h-11 cursor-pointer items-start gap-2.5 rounded-lg border border-hairline bg-canvas px-3.5 py-2.5 text-xs leading-relaxed text-ink"
          >
            <input
              id={`${fieldIdPrefix}-open-ack`}
              type="checkbox"
              checked={openAcknowledged}
              onChange={(event) => setOpenAcknowledged(event.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-danger"
            />
            <span>
              I understand opening replaces the wardrobe on this device.
            </span>
          </label>

          <div className="mt-4 flex flex-col gap-2">
            {busyAction === "listing" ? (
              <p className="text-sm text-ink-muted">Checking Drive…</p>
            ) : remoteFiles === null ? (
              <p className="text-sm text-ink-muted">
                Couldn't load the file list from Drive. Try again.
              </p>
            ) : remoteFiles.length === 0 ? (
              <p className="text-sm text-ink-muted">
                No wardrobe files in Drive yet. Save a copy first.
              </p>
            ) : (
              remoteFiles.map((ref) => (
                <button
                  key={ref.id}
                  type="button"
                  disabled={fileButtonsDisabled}
                  onClick={() => handleOpenFile(ref)}
                  className="flex min-h-11 w-full flex-col items-start justify-center gap-0.5 rounded-lg border border-hairline bg-canvas px-4 py-2.5 text-left transition-colors enabled:hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <span className="text-sm font-medium text-ink">
                    {ref.name}
                  </span>
                  <span className="text-xs text-ink-muted">
                    Modified {formatRelativeModifiedTime(ref.modifiedTime)}
                  </span>
                </button>
              ))
            )}
          </div>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={conflict !== null}
        onOpenChange={(open) => {
          if (!open) {
            sync.dismissConflict();
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <AlertTriangle
                className="h-5 w-5 shrink-0 text-danger"
                aria-hidden="true"
              />
              <span>Replace the copy in Drive?</span>
            </AlertDialogTitle>
            <AlertDialogDescription>
              The copy in Drive was modified{" "}
              {conflict
                ? formatRelativeModifiedTime(conflict.remoteModifiedTime)
                : "recently"}
              —after your last save. Saving replaces those changes with the
              wardrobe on this device.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-danger text-surface"
              onClick={() => {
                void sync.saveToProvider({ overwriteConflict: true });
              }}
            >
              Save anyway
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
