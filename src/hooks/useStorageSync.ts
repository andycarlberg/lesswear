import { useCallback, useEffect, useRef, useState } from "react";
import type { SaveResult, ValidationResult } from "@/lib/storage";
import { DEFAULT_FILE_NAME, STORAGE_PROVIDERS } from "@/lib/storageProviders";
import {
  detectRemoteConflict,
  evaluateSyncStatus,
  type SyncStatus,
} from "@/lib/syncEngine";
import {
  clearSyncMetadata,
  loadSyncMetadata,
  saveSyncMetadata,
} from "@/lib/syncSettings";
import {
  type RemoteFileRef,
  type StorageProvider,
  type StorageProviderError,
  type StorageResult,
  SYNC_SCHEMA_VERSION,
  type SyncMetadata,
} from "@/types/storage";

export type StorageSyncConnection = "idle" | "connecting" | "connected";

export type StorageSyncBusyAction = "none" | "saving" | "opening" | "listing";

export type SaveToProviderOptions = {
  /** Skip the remote-conflict check when re-saving after an explicit confirm. */
  overwriteConflict?: boolean;
};

export interface StorageSyncConflict {
  readonly remoteModifiedTime: string;
}

export interface UseStorageSyncInput {
  exportJson: () => string;
  importJson: (raw: string) => ValidationResult;
  /** Defaults to the first registered provider; injectable for tests. */
  provider?: StorageProvider;
}

/**
 * Everything a view needs to drive remote storage. Views must not import
 * `src/lib/storageProviders/` directly (enforced in tests/invariants.repo.test.ts) —
 * all provider data flows through this controller's return values.
 */
export interface StorageSyncController {
  readonly providerLabel: string;
  readonly isConfigured: boolean;
  readonly connection: StorageSyncConnection;
  readonly busyAction: StorageSyncBusyAction;
  readonly error: StorageProviderError | null;
  readonly syncStatus: SyncStatus;
  readonly online: boolean;
  readonly localDirty: boolean;
  readonly metadata: SyncMetadata | null;
  readonly remoteFiles: readonly RemoteFileRef[] | null;
  readonly conflict: StorageSyncConflict | null;
  connect(): Promise<void>;
  disconnect(): SaveResult;
  saveToProvider(options?: SaveToProviderOptions): Promise<void>;
  openFromProvider(ref: RemoteFileRef): Promise<void>;
  refreshStatus(): Promise<void>;
  clearError(): void;
  dismissConflict(): void;
}

const OFFLINE_ERROR: StorageProviderError = {
  kind: "network",
  message: "You're offline. Saves and opens resume when you're back online.",
};

/**
 * Opt-in remote storage seam. Provider tokens stay in provider-owned memory;
 * only lightweight SyncMetadata bookkeeping persists under `lesswear:sync`.
 * Local-dirty tracking is in-memory: a snapshot of the exported wardrobe JSON
 * captured on every successful save/open, compared against the current export.
 */
export function useStorageSync(
  input: UseStorageSyncInput,
): StorageSyncController {
  const provider = input.provider ?? STORAGE_PROVIDERS[0];

  const [connection, setConnection] = useState<StorageSyncConnection>("idle");
  const [busyAction, setBusyAction] = useState<StorageSyncBusyAction>("none");
  const [error, setError] = useState<StorageProviderError | null>(null);
  const [metadata, setMetadata] = useState<SyncMetadata | null>(null);
  const [remoteFiles, setRemoteFiles] = useState<
    readonly RemoteFileRef[] | null
  >(null);
  const [conflict, setConflict] = useState<StorageSyncConflict | null>(null);
  const [online, setOnline] = useState<boolean>(() =>
    typeof navigator === "undefined" ? true : navigator.onLine,
  );

  // Latest-callback refs so async flows read the current store accessors.
  const exportJsonRef = useRef(input.exportJson);
  const importJsonRef = useRef(input.importJson);
  exportJsonRef.current = input.exportJson;
  importJsonRef.current = input.importJson;

  const snapshotRef = useRef<string | null>(null);
  const snapshotPendingRef = useRef(false);
  const metadataRef = useRef<SyncMetadata | null>(null);
  metadataRef.current = metadata;
  const sessionEpochRef = useRef(0);
  const restoreAttemptedOnlineRef = useRef(false);

  useEffect(() => {
    const loaded = loadSyncMetadata();
    setMetadata(loaded.metadata);
    if (loaded.error !== null) {
      setError({ kind: "provider", message: loaded.error });
    }
    return () => {
      sessionEpochRef.current += 1;
    };
  }, []);

  useEffect(() => {
    if (!online) {
      restoreAttemptedOnlineRef.current = false;
      return;
    }
    if (
      metadata?.fileRef === undefined ||
      connection !== "idle" ||
      provider?.restoreSession === undefined ||
      restoreAttemptedOnlineRef.current
    ) {
      return;
    }
    restoreAttemptedOnlineRef.current = true;
    const epoch = sessionEpochRef.current;
    void provider
      .restoreSession()
      .then((result) => {
        if (result.ok && sessionEpochRef.current === epoch) {
          setConnection("connected");
          setError((previous) => (previous?.kind === "auth" ? null : previous));
        }
      })
      .catch(() => {
        // Silent restore: stay idle without surfacing an error banner.
      });
  }, [connection, metadata?.fileRef, online, provider]);

  useEffect(() => {
    const syncOnline = () => setOnline(navigator.onLine);
    syncOnline();
    window.addEventListener("online", syncOnline);
    window.addEventListener("offline", syncOnline);
    return () => {
      window.removeEventListener("online", syncOnline);
      window.removeEventListener("offline", syncOnline);
    };
  }, []);

  // Capture the post-import snapshot on the render that follows a successful
  // open — the IMPORT_STATE dispatch has landed by then.
  useEffect(() => {
    if (snapshotPendingRef.current) {
      snapshotPendingRef.current = false;
      snapshotRef.current = exportJsonRef.current();
    }
  });

  const fileRef = metadata?.fileRef ?? null;
  const currentJson = exportJsonRef.current();
  // Dirty tracking is in-memory: a snapshot is captured on every successful
  // save/open. An unknown baseline — no snapshot yet — is treated
  // conservatively as dirty so Open always offers the backup acknowledgment,
  // even when no remote file is linked yet (a never-backed-up wardrobe would
  // otherwise be replaceable without any warning). A linked remote file with
  // no snapshot (e.g. right after a page reload) reports local-ahead rather
  // than falsely "synced".
  const localDirty = snapshotPendingRef.current
    ? false
    : snapshotRef.current === null
      ? true
      : snapshotRef.current !== currentJson;

  // Auth failures (expired/rejected token) must surface the Connect control
  // again WITHOUT clearing sync metadata — the next save after reconnect
  // updates the same linked Drive file instead of creating a second one.
  const reportError = useCallback((next: StorageProviderError): void => {
    setError(next);
    if (next.kind === "auth") {
      setConnection("idle");
    }
  }, []);

  const connect = useCallback(async (): Promise<void> => {
    if (provider === undefined) {
      setError({
        kind: "not-configured",
        message: "No storage provider is available on this install.",
      });
      return;
    }
    if (!online) {
      setError(OFFLINE_ERROR);
      return;
    }
    setError(null);
    setConnection("connecting");
    const result = await provider.connect();
    if (result.ok) {
      setConnection("connected");
    } else {
      setConnection("idle");
      setError(result.error);
    }
  }, [online, provider]);

  const saveToProvider = useCallback(
    async (options: SaveToProviderOptions = {}): Promise<void> => {
      if (provider === undefined) {
        setError({
          kind: "not-configured",
          message: "No storage provider is available on this install.",
        });
        return;
      }
      if (!online) {
        setError(OFFLINE_ERROR);
        return;
      }
      if (busyAction !== "none") {
        return;
      }
      setError(null);
      setBusyAction("saving");
      const json = exportJsonRef.current();
      try {
        const existingRef = metadataRef.current?.fileRef ?? null;
        let saved: StorageResult<RemoteFileRef>;
        if (existingRef !== null) {
          // Refresh remote truth before overwriting a known file.
          const list = await provider.listFiles();
          if (!list.ok) {
            reportError(list.error);
            return;
          }
          setRemoteFiles(list.value);
          const remoteEntry =
            list.value.find((file) => file.id === existingRef.id) ?? null;
          if (remoteEntry === null) {
            // The linked file is gone from Drive (deleted, in the trash, or
            // outside the list window). Never PATCH a file the list didn't
            // return — create a fresh copy so local data is preserved.
            saved = await provider.createFile(DEFAULT_FILE_NAME, json);
          } else if (
            detectRemoteConflict(
              existingRef.modifiedTime,
              remoteEntry.modifiedTime,
            ) &&
            options.overwriteConflict !== true
          ) {
            setConflict({ remoteModifiedTime: remoteEntry.modifiedTime });
            return;
          } else {
            saved = await provider.saveFile(existingRef, json);
          }
        } else {
          saved = await provider.createFile(DEFAULT_FILE_NAME, json);
        }
        if (!saved.ok) {
          reportError(saved.error);
          return;
        }
        const savedRef: RemoteFileRef = saved.value;
        const nextMetadata: SyncMetadata = {
          syncSchemaVersion: SYNC_SCHEMA_VERSION,
          providerId: provider.id,
          fileRef: savedRef,
        };
        // Update the in-memory link and snapshot BEFORE persisting: the
        // remote operation already succeeded, so the controller must track
        // the new file identity even when the metadata write fails —
        // otherwise a retry would create a second Drive file.
        setMetadata(nextMetadata);
        snapshotRef.current = json;
        setConflict(null);
        setRemoteFiles((previous) => {
          if (previous === null) {
            return [savedRef];
          }
          // Upsert: a freshly created file has a new id (or the list may be
          // empty), so replace the matching entry when present, append when not.
          return previous.some((file) => file.id === savedRef.id)
            ? previous.map((file) =>
                file.id === savedRef.id ? savedRef : file,
              )
            : [...previous, savedRef];
        });
        const persisted = saveSyncMetadata(nextMetadata);
        if (!persisted.ok) {
          setError({ kind: "provider", message: persisted.error });
          return;
        }
      } finally {
        setBusyAction("none");
      }
    },
    [busyAction, online, provider, reportError],
  );

  const openFromProvider = useCallback(
    async (ref: RemoteFileRef): Promise<void> => {
      if (provider === undefined) {
        setError({
          kind: "not-configured",
          message: "No storage provider is available on this install.",
        });
        return;
      }
      if (!online) {
        setError(OFFLINE_ERROR);
        return;
      }
      if (busyAction !== "none") {
        return;
      }
      setError(null);
      setBusyAction("opening");
      try {
        // The state the user acknowledged when choosing this file. Edits made
        // while the remote read is in flight must never be silently replaced.
        const acknowledgedJson = exportJsonRef.current();
        const loaded = await provider.loadFile(ref);
        if (!loaded.ok) {
          reportError(loaded.error);
          return;
        }
        if (exportJsonRef.current() !== acknowledgedJson) {
          setError({
            kind: "provider",
            message:
              "The wardrobe on this device changed while the file was loading. Review your changes, then open the file again.",
          });
          return;
        }
        const result = importJsonRef.current(loaded.value);
        if (!result.ok) {
          // Surface the validation failure; never clobber local state.
          setError({
            kind: "invalid-file",
            message: `That file isn't a valid Lesswear wardrobe backup: ${result.error}`,
          });
          return;
        }
        // Mark the snapshot as pending before persisting metadata so the
        // imported state is captured even when the metadata write fails.
        snapshotPendingRef.current = true;
        const nextMetadata: SyncMetadata = {
          syncSchemaVersion: SYNC_SCHEMA_VERSION,
          providerId: provider.id,
          fileRef: ref,
        };
        // Same ordering as save: the import already replaced local state, so
        // the controller must track the opened file identity even when the
        // metadata write fails — otherwise the next save would overwrite the
        // previously linked file without a conflict check.
        setMetadata(nextMetadata);
        setConflict(null);
        const persisted = saveSyncMetadata(nextMetadata);
        if (!persisted.ok) {
          setError({ kind: "provider", message: persisted.error });
          return;
        }
      } finally {
        setBusyAction("none");
      }
    },
    [busyAction, online, provider, reportError],
  );

  const disconnect = useCallback((): SaveResult => {
    sessionEpochRef.current += 1;
    provider?.disconnect();
    const cleared = clearSyncMetadata();
    if (!cleared.ok) {
      setError({ kind: "provider", message: cleared.error });
    } else {
      setError(null);
    }
    setConnection("idle");
    setMetadata(null);
    setRemoteFiles(null);
    setConflict(null);
    snapshotRef.current = null;
    snapshotPendingRef.current = false;
    return cleared;
  }, [provider]);

  const refreshStatus = useCallback(async (): Promise<void> => {
    if (provider === undefined || !online || busyAction !== "none") {
      return;
    }
    setError(null);
    setBusyAction("listing");
    try {
      const list = await provider.listFiles();
      if (!list.ok) {
        reportError(list.error);
        return;
      }
      setRemoteFiles(list.value);
    } finally {
      setBusyAction("none");
    }
  }, [busyAction, online, provider, reportError]);

  const clearError = useCallback((): void => {
    setError(null);
  }, []);

  const dismissConflict = useCallback((): void => {
    setConflict(null);
  }, []);

  const configured = provider?.isConfigured ?? false;
  let remoteAhead = false;
  if (fileRef !== null && remoteFiles !== null) {
    const remoteEntry = remoteFiles.find((file) => file.id === fileRef.id);
    if (
      remoteEntry !== undefined &&
      detectRemoteConflict(fileRef.modifiedTime, remoteEntry.modifiedTime)
    ) {
      remoteAhead = true;
    }
  }

  const syncStatus = evaluateSyncStatus({
    configured,
    online,
    connected: connection === "connected",
    hasRemoteFile: fileRef !== null,
    localDirty,
    remoteAhead,
  });

  return {
    providerLabel: provider?.label ?? "Remote storage",
    isConfigured: configured,
    connection,
    busyAction,
    error,
    syncStatus,
    online,
    localDirty,
    metadata,
    remoteFiles,
    conflict,
    connect,
    disconnect,
    saveToProvider,
    openFromProvider,
    refreshStatus,
    clearError,
    dismissConflict,
  };
}
