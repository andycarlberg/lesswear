import { Plus, Share, Smartphone } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { usePwaInstall } from "@/hooks/usePwaInstall";

const INSTALL_BUTTON_CLASS =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-md border border-hairline bg-canvas px-4 py-2 text-sm font-medium text-ink transition-colors hover:bg-surface-muted";

/**
 * Quiet install section for Profile. Renders nothing unless the browser can
 * install the PWA (Chromium beforeinstallprompt captured) or is iOS/iPadOS
 * Safari (manual Add to Home Screen instructions). No banners, no toasts.
 */
export function PwaInstallSection() {
  const { platform, promptInstall } = usePwaInstall();
  const fieldIdPrefix = useId();
  const openerButtonRef = useRef<HTMLButtonElement | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);

  const headingId = `${fieldIdPrefix}-install-heading`;

  useEffect(() => {
    if (platform !== "ios") {
      setDialogOpen(false);
    }
  }, [platform]);

  if (platform === null) {
    return null;
  }

  return (
    <section
      aria-labelledby={headingId}
      className="rounded-xl border border-hairline bg-surface p-5 sm:p-6"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2
            id={headingId}
            className="text-base font-semibold tracking-tight text-ink"
          >
            Install on this device
          </h2>
          <p className="mt-1 text-sm text-ink-muted">
            Add Lesswear to your home screen for a focused, offline-ready app.
          </p>
        </div>

        {platform === "prompt" ? (
          <button
            type="button"
            onClick={promptInstall}
            className={INSTALL_BUTTON_CLASS}
          >
            <Smartphone className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Install app</span>
          </button>
        ) : (
          <button
            type="button"
            ref={openerButtonRef}
            onClick={() => {
              setDialogOpen(true);
            }}
            className={INSTALL_BUTTON_CLASS}
          >
            <Smartphone className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Add to Home Screen</span>
          </button>
        )}
      </div>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent
          onCloseAutoFocus={(event) => {
            // The dialog has no DialogTrigger (open is a plain onClick
            // button), so Radix would drop focus to the document body on
            // close — return it to the button that opened the dialog.
            // (Explicit, because iOS Safari never focuses buttons on tap,
            // so Radix's previouslyFocusedElement fallback lands on body.)
            event.preventDefault();
            openerButtonRef.current?.focus();
          }}
        >
          <DialogHeader>
            <DialogTitle>Add Lesswear to your Home Screen</DialogTitle>
            <DialogDescription>Two quick steps in Safari:</DialogDescription>
          </DialogHeader>
          <ol className="mt-4 space-y-3">
            <li className="flex items-start gap-2.5 text-sm text-ink">
              <span aria-hidden="true" className="mt-0.5 inline-flex shrink-0">
                <Share className="h-4 w-4" />
              </span>
              <span>
                Tap the <strong>Share</strong> button in the toolbar.
              </span>
            </li>
            <li className="flex items-start gap-2.5 text-sm text-ink">
              <span aria-hidden="true" className="mt-0.5 inline-flex shrink-0">
                <Plus className="h-4 w-4" />
              </span>
              <span>
                Scroll down, then tap <strong>Add to Home Screen</strong>.
              </span>
            </li>
          </ol>
        </DialogContent>
      </Dialog>
    </section>
  );
}
