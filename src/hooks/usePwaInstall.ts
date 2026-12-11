import { useCallback, useEffect, useRef, useState } from "react";

export type PwaInstallPlatform = "prompt" | "ios";

export interface PwaInstall {
  /** "prompt": beforeinstallprompt captured. "ios": non-standalone iOS/iPadOS Safari. null: hide the section. */
  readonly platform: PwaInstallPlatform | null;
  /** Chromium only: invoke the captured native install prompt. No-op otherwise. */
  readonly promptInstall: () => void;
}

/**
 * Subset of the Chromium-only BeforeInstallPromptEvent we rely on. Declared
 * locally (not via lib.dom) so the guard below can type-narrow safely.
 */
interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<{ outcome: "accepted" | "dismissed" }>;
}

function isBeforeInstallPromptEvent(
  event: Event,
): event is BeforeInstallPromptEvent {
  return (
    typeof (event as Partial<BeforeInstallPromptEvent>).prompt === "function"
  );
}

interface NavigatorStandalone {
  standalone?: boolean;
}

// ---------------------------------------------------------------------------
// Application-lifetime store (module scope).
//
// The browser fires `beforeinstallprompt` at most once per page load and can
// do so before Profile — the only consumer of this hook — ever mounts, and App
// unmounts ReferenceView whenever the user switches back to Wardrobe. Capturing
// the event at module scope (which lives for the whole app session) keeps it
// available across Profile mount/unmount cycles; the hook below merely
// subscribes to this store.
// ---------------------------------------------------------------------------

let promptEvent: BeforeInstallPromptEvent | null = null;
const subscribers = new Set<() => void>();
let storeInitialized = false;

function notifySubscribers(): void {
  for (const subscriber of subscribers) {
    subscriber();
  }
}

function isStandalone(): boolean {
  if (typeof window === "undefined") {
    return false;
  }
  const navigatorRef: Navigator | null =
    typeof navigator === "undefined" ? null : navigator;
  if (
    typeof window.matchMedia === "function" &&
    window.matchMedia("(display-mode: standalone)").matches === true
  ) {
    return true;
  }
  return (navigatorRef as NavigatorStandalone | null)?.standalone === true;
}

const IOS_DEVICE_UA = /iphone|ipad|ipod/i;
const SAFARI_UA_TOKEN = /Safari\//;
// Third-party iOS browsers (Chrome/Firefox/Edge/Opera on WebKit) and desktop-
// mode Chromium UAs carry their own tokens; desktop-class Chromium always
// appends a bare "Chrome/" token next to the compat "Safari/" token.
const NON_SAFARI_IOS_BROWSER_UA = /CriOS|FxiOS|EdgiOS|OPiOS|Chrome\//;

/**
 * Manual Add to Home Screen is a Safari browser feature (Apple gates it on
 * browser entitlement). Ordinary embedded WKWebViews and third-party iOS
 * browsers pass an iPhone/iPad UA but cannot offer that flow, so keep the
 * manual instructions Safari-only.
 */
function isIosSafariContext(navigatorRef: Navigator | null): boolean {
  const userAgent = navigatorRef?.userAgent ?? "";
  const isIosUa = IOS_DEVICE_UA.test(userAgent);
  const isIpadOsDesktopMode =
    navigatorRef?.platform === "MacIntel" &&
    (navigatorRef?.maxTouchPoints ?? 0) > 1;
  if (!isIosUa && !isIpadOsDesktopMode) {
    return false;
  }
  return (
    SAFARI_UA_TOKEN.test(userAgent) &&
    !NON_SAFARI_IOS_BROWSER_UA.test(userAgent)
  );
}

function evaluatePlatform(): PwaInstallPlatform | null {
  if (isStandalone()) {
    return null;
  }
  if (promptEvent !== null) {
    return "prompt";
  }
  const navigatorRef: Navigator | null =
    typeof navigator === "undefined" ? null : navigator;
  return isIosSafariContext(navigatorRef) ? "ios" : null;
}

function ensureStoreInitialized(): void {
  if (storeInitialized || typeof window === "undefined") {
    return;
  }
  storeInitialized = true;

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    if (!isBeforeInstallPromptEvent(event)) {
      return;
    }
    promptEvent = event;
    notifySubscribers();
  });

  window.addEventListener("appinstalled", () => {
    promptEvent = null;
    notifySubscribers();
  });

  const standaloneMql: MediaQueryList | null =
    typeof window.matchMedia === "function"
      ? window.matchMedia("(display-mode: standalone)")
      : null;
  if (standaloneMql !== null) {
    const handleStandaloneChange = (): void => {
      notifySubscribers();
    };
    if (typeof standaloneMql.addEventListener === "function") {
      standaloneMql.addEventListener("change", handleStandaloneChange);
    } else if (typeof standaloneMql.addListener === "function") {
      standaloneMql.addListener(handleStandaloneChange);
    }
  }
}

/**
 * Quiet install-affordance source of truth for the Profile section. Standalone
 * (installed) always wins: the section never renders once the app runs as an
 * installed app or after the appinstalled event. A dismissed native prompt
 * also clears to null — one dismissal hides the section until the browser
 * re-fires beforeinstallprompt (deliberate no-nag rule).
 */
export function usePwaInstall(): PwaInstall {
  const [platform, setPlatform] = useState<PwaInstallPlatform | null>(
    evaluatePlatform,
  );
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    ensureStoreInitialized();
    const sync = (): void => {
      if (isMountedRef.current) {
        setPlatform(evaluatePlatform());
      }
    };
    subscribers.add(sync);
    sync();
    return () => {
      isMountedRef.current = false;
      subscribers.delete(sync);
    };
  }, []);

  const promptInstall = useCallback((): void => {
    const event = promptEvent;
    if (event === null) {
      return;
    }
    event
      .prompt()
      .then(() => {
        // Accepted AND dismissed both clear: one dismissal hides the section
        // (no-nag) and also makes calling prompt() twice on the consumed
        // event impossible.
        promptEvent = null;
        notifySubscribers();
      })
      .catch(() => {
        // Fail quiet: a rejected prompt() behaves like a dismissal.
        promptEvent = null;
        notifySubscribers();
      });
  }, []);

  return { platform, promptInstall };
}

// Capture at module load (≈ app start, since this module is imported by App's
// view tree): the browser may fire beforeinstallprompt before Profile ever
// mounts, and a mount-time capture would miss it.
ensureStoreInitialized();
