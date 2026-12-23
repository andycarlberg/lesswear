import { useCallback, useEffect, useRef, useState } from "react";

export interface FeedbackMessage {
  kind: "success" | "error";
  text: string;
}

// Success feedback (copy confirmation, import confirmation) is transient —
// long enough to register, short enough not to read as a persistent state
// change. Errors persist until the next report or a destructive invalidation.
export const FEEDBACK_AUTO_CLEAR_MS = 2000;

function cancelFeedbackResetTimer(resetTimerRef: {
  current: ReturnType<typeof setTimeout> | null;
}) {
  if (resetTimerRef.current !== null) {
    clearTimeout(resetTimerRef.current);
    resetTimerRef.current = null;
  }
}

/**
 * Ephemeral feedback for a portability action: success messages auto-clear
 * after FEEDBACK_AUTO_CLEAR_MS, error messages persist. Every write cancels
 * any pending reset, so an armed timer can only ever clear the message it was
 * armed for — a later error or explicit clear can never be wiped early.
 */
export function useEphemeralFeedback() {
  const [feedback, setFeedback] = useState<FeedbackMessage | null>(null);
  const resetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  function reportSuccess(text: string) {
    cancelFeedbackResetTimer(resetTimerRef);
    setFeedback({ kind: "success", text });
    resetTimerRef.current = setTimeout(() => {
      resetTimerRef.current = null;
      setFeedback(null);
    }, FEEDBACK_AUTO_CLEAR_MS);
  }

  function reportError(text: string) {
    cancelFeedbackResetTimer(resetTimerRef);
    setFeedback({ kind: "error", text });
  }

  useEffect(() => () => cancelFeedbackResetTimer(resetTimerRef), []);

  // Stable identity so sheet-level effects (session reset on close/item
  // change) can list `clear` in their dependency arrays without re-running
  // every render.
  const clear = useCallback(() => {
    cancelFeedbackResetTimer(resetTimerRef);
    setFeedback(null);
  }, []);

  return {
    feedback,
    reportSuccess,
    reportError,
    clear,
  } as const;
}
