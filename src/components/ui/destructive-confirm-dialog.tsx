import { AlertTriangle, Check, Download } from "lucide-react";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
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

export interface DestructiveConfirmDialogProps {
  /** Rendered inside <AlertDialogTrigger asChild>. */
  readonly trigger: ReactNode;
  /** Rendered after the shared AlertTriangle icon. */
  readonly title: string;
  readonly description: ReactNode;
  /** Content of the shared danger-bordered box. */
  readonly dangerNotice: ReactNode;
  readonly showBackupRow: boolean;
  /** Idle aria-live text of the backup row. */
  readonly backupPromptLabel: string;
  /** Requested aria-live text of the backup row. */
  readonly backupRequestedLabel: string;
  /** The export itself stays parent-side. */
  readonly onBackupRequested: () => void;
  readonly requiresAck: boolean;
  /** <span> content of the ack <label>. */
  readonly ackLabel: ReactNode;
  readonly actionLabel: string;
  /** Parent closures keep the epoch bump and the isSyncBusy re-check. */
  readonly onConfirm: () => void;
  readonly isSyncBusy: boolean;
  /** Identity-keyed ack/backup invalidation (see the effect below). */
  readonly watchKey: unknown;
}

// Shared scaffolding for the destructive dialogs: backup row, acknowledgment
// checkbox, and the stale-acknowledge invalidation live here so the callers
// cannot drift. Per-dialog copy and focus restoration stay at the call sites.
export function DestructiveConfirmDialog({
  trigger,
  title,
  description,
  dangerNotice,
  showBackupRow,
  backupPromptLabel,
  backupRequestedLabel,
  onBackupRequested,
  requiresAck,
  ackLabel,
  actionLabel,
  onConfirm,
  isSyncBusy,
  watchKey,
}: DestructiveConfirmDialogProps) {
  const [open, setOpen] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [backupRequested, setBackupRequested] = useState(false);
  const ackInputId = useId();

  // Issue #109: an acknowledgment describes the blast radius the user saw.
  // If the caller's watched state changes while the dialog is open — e.g. an
  // in-flight backup import committing — the stale acknowledgment must not
  // stay valid for a state it never described, and a backup downloaded
  // before the change no longer reflects what a confirm would destroy, so
  // its "requested" feedback resets too. Both callers reset ack state on
  // every open transition, so this ref only tracks while nothing visible
  // depends on it.
  const lastSeenWatchKeyRef = useRef(watchKey);
  useEffect(() => {
    if (lastSeenWatchKeyRef.current !== watchKey) {
      lastSeenWatchKeyRef.current = watchKey;
      setConfirmed(false);
      setBackupRequested(false);
    }
  }, [watchKey]);

  function handleOpenChange(next: boolean) {
    setOpen(next);
    setConfirmed(false);
    setBackupRequested(false);
  }

  const actionDisabled = (requiresAck && !confirmed) || isSyncBusy;

  return (
    <AlertDialog open={open} onOpenChange={handleOpenChange}>
      <AlertDialogTrigger asChild>{trigger}</AlertDialogTrigger>

      <AlertDialogContent className="sm:max-w-lg">
        <AlertDialogHeader>
          <AlertDialogTitle className="flex items-center gap-2">
            <AlertTriangle
              className="h-5 w-5 shrink-0 text-danger"
              aria-hidden="true"
            />
            <span>{title}</span>
          </AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>

        <div className="mt-4 rounded-lg border border-danger/30 bg-danger/5 px-3.5 py-3 text-xs leading-relaxed text-ink">
          {dangerNotice}
        </div>

        {showBackupRow ? (
          <div className="mt-3 flex flex-col gap-2 rounded-lg border border-hairline bg-canvas/60 px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between">
            <p aria-live="polite" className="text-xs text-ink-muted">
              {backupRequested ? backupRequestedLabel : backupPromptLabel}
            </p>
            <button
              type="button"
              onClick={() => {
                onBackupRequested();
                setBackupRequested(true);
              }}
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
        ) : null}

        {requiresAck ? (
          <label
            htmlFor={ackInputId}
            className="mt-3 flex min-h-11 cursor-pointer items-start gap-2.5 rounded-lg border border-hairline bg-canvas px-3.5 py-2.5 text-xs leading-relaxed text-ink"
          >
            <input
              id={ackInputId}
              type="checkbox"
              checked={confirmed}
              onChange={(event) => setConfirmed(event.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-danger"
            />
            <span>{ackLabel}</span>
          </label>
        ) : null}

        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            disabled={actionDisabled}
            onClick={onConfirm}
            className="bg-danger text-surface disabled:cursor-not-allowed disabled:opacity-45"
          >
            {actionLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
