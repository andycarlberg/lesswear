import { RESET_GENERATION_KEY } from "@/lib/storage";

// Issue #146: cross-tab reset generation. Every destructive reset bumps the
// generation token before removing wardrobe keys so stale tabs/realms fail
// their pre/post-write generation checks and never resurrect cleared data.

export function readResetGeneration(): string | null {
  try {
    if (typeof window === "undefined") {
      return null;
    }
    return window.localStorage.getItem(RESET_GENERATION_KEY);
  } catch {
    return null;
  }
}

export function writeNextResetGeneration(): string | null {
  const next = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  try {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(RESET_GENERATION_KEY, next);
      return next;
    }
  } catch {
    // Best-effort: wardrobe keys are already cleared; fall back to null.
  }
  return null;
}

export function restoreResetGeneration(previous: string | null): void {
  try {
    if (typeof window === "undefined") {
      return;
    }
    if (previous === null) {
      window.localStorage.removeItem(RESET_GENERATION_KEY);
    } else {
      window.localStorage.setItem(RESET_GENERATION_KEY, previous);
    }
  } catch {
    // Best-effort rollback on failed clearSavedAppState.
  }
}
