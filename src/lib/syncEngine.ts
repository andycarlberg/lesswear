export type SyncStatus =
  | "not-configured"
  | "offline"
  | "disconnected"
  | "remote-ahead"
  | "local-ahead"
  | "synced";

export interface SyncStatusInput {
  configured: boolean;
  online: boolean;
  connected: boolean;
  hasRemoteFile: boolean;
  localDirty: boolean;
  remoteAhead: boolean;
}

export function evaluateSyncStatus(input: SyncStatusInput): SyncStatus {
  if (!input.configured) return "not-configured";
  if (!input.online) return "offline";
  if (!input.connected) return "disconnected";
  if (input.remoteAhead) return "remote-ahead";
  if (input.localDirty) return "local-ahead";
  // A connected client with no remote copy is not backed up yet: saving is
  // still pending even though nothing is locally dirty.
  if (!input.hasRemoteFile) return "local-ahead";
  return "synced";
}

export function detectRemoteConflict(
  lastSyncedModifiedTime: string | null,
  currentModifiedTime: string,
): boolean {
  if (lastSyncedModifiedTime === null) return false;
  return lastSyncedModifiedTime !== currentModifiedTime;
}

export const AUTO_SYNC_DEBOUNCE_MS = 2_000;
export const AUTO_PULL_MIN_INTERVAL_MS = 15_000;
export const AUTO_SYNC_OPERATION_TIMEOUT_MS = 20_000;

export type AutoPullTrigger = "connect" | "visibility" | "online";

export interface AutoPullPolicyInput {
  configured: boolean;
  online: boolean;
  connected: boolean;
  hasRemoteFile: boolean;
  persistenceBlocked: boolean;
  busy: boolean;
  trigger: AutoPullTrigger;
  nowMs: number;
  lastSyncCompletedAtMs: number | null;
}

export function shouldRunAutoPull(input: AutoPullPolicyInput): boolean {
  if (
    !input.configured ||
    !input.online ||
    !input.connected ||
    !input.hasRemoteFile ||
    input.persistenceBlocked ||
    input.busy
  ) {
    return false;
  }

  if (
    input.trigger === "visibility" &&
    input.lastSyncCompletedAtMs !== null &&
    input.nowMs - input.lastSyncCompletedAtMs < AUTO_PULL_MIN_INTERVAL_MS
  ) {
    return false;
  }

  return true;
}

export interface AutoPushPolicyInput {
  configured: boolean;
  online: boolean;
  connected: boolean;
  hasRemoteFile: boolean;
  persistenceBlocked: boolean;
  busy: boolean;
  localDirty: boolean;
  initialSyncSettled: boolean;
  failedForCurrentPayload: boolean;
}

export function shouldScheduleAutoPush(input: AutoPushPolicyInput): boolean {
  return (
    input.configured &&
    input.online &&
    input.connected &&
    input.hasRemoteFile &&
    !input.persistenceBlocked &&
    !input.busy &&
    input.localDirty &&
    input.initialSyncSettled &&
    !input.failedForCurrentPayload
  );
}
