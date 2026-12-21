import { createElement, useState } from "react";
import { ReferenceView } from "../../src/components/ReferenceView";
import type { AppState, ReferenceProfile } from "../../src/types/wardrobe";

export function StatefulReferenceTrackHarness({
  initialState,
  onProfileUpdate,
  onResetAndReseed,
  onSyncRoutine,
}: {
  initialState: AppState;
  onProfileUpdate: (updates: Partial<ReferenceProfile>) => void;
  onResetAndReseed: () => void;
  onSyncRoutine: () => void;
}) {
  const [state, setState] = useState<AppState>(initialState);
  return createElement(ReferenceView, {
    state,
    onUpdateProfile: (updates) => {
      onProfileUpdate(updates);
      setState((prev) => ({
        ...prev,
        profile: { ...prev.profile, ...updates },
      }));
    },
    onResetAndReseed,
    onSyncRoutine,
    onExportJson: () => "{}",
    onImportJson: () => ({ ok: true as const, state }),
  });
}
