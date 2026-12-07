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
