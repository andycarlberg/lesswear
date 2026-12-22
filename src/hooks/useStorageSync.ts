import { useCallback, useEffect, useRef, useState } from "react";
import type { ImportJsonResult } from "@/hooks/useWardrobeStore";
import { mergeAppState, replayLocalChanges } from "@/lib/mergeState";
import { readResetGeneration } from "@/lib/resetGeneration";
import {
  exportStateJson,
  importStateJson,
  LEGACY_STORAGE_KEY,
  RESET_GENERATION_KEY,
  type SaveResult,
  STORAGE_KEY,
} from "@/lib/storage";
import { DEFAULT_FILE_NAME, STORAGE_PROVIDERS } from "@/lib/storageProviders";
import {
  AUTO_SYNC_DEBOUNCE_MS,
  AUTO_SYNC_OPERATION_TIMEOUT_MS,
  type AutoPullTrigger,
  detectRemoteConflict,
  evaluateSyncStatus,
  type SyncStatus,
  shouldRunAutoPull,
  shouldScheduleAutoPush,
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
import type { AppState } from "@/types/wardrobe";

export type StorageSyncConnection = "idle" | "connecting" | "connected";

export type StorageSyncBusyAction =
  "none" | "saving" | "opening" | "listing" | "syncing";

export interface UseStorageSyncInput {
  exportJson: () => string;
  importJson: (
    raw: string,
    options?: { readonly preservePersistenceBlock?: boolean | undefined },
  ) => ImportJsonResult;
  readonly persistenceBlocked?: boolean | undefined;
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
  readonly autoPushPaused?: boolean | undefined;
  readonly metadata: SyncMetadata | null;
  readonly remoteFiles: readonly RemoteFileRef[] | null;
  connect(): Promise<void>;
  disconnect(): SaveResult;
  saveToProvider(): Promise<void>;
  openFromProvider(ref: RemoteFileRef): Promise<void>;
  refreshStatus(): Promise<void>;
  clearError(): void;
}

interface ReconcileLocalMergeParams {
  readonly baselineLocalJson: string;
  readonly baselineLocalState: AppState;
  readonly mergedState: AppState;
  readonly mergedJson: string;
  readonly onError?: ((err: StorageProviderError) => void) | undefined;
}

interface ReconcileLocalMergeResult {
  readonly ok: boolean;
  readonly persisted: boolean;
  readonly finalJson: string;
}

interface RunSaveOptions {
  readonly isAutoPush?: boolean | undefined;
  readonly expectedJson?: string | undefined;
}

const OFFLINE_ERROR: StorageProviderError = {
  kind: "network",
  message: "You're offline. Saves and opens resume when you're back online.",
};

const AUTO_SYNC_TIMEOUT_ERROR: StorageProviderError = {
  kind: "network",
  message:
    "Google Drive sync timed out. Try again when your connection is steady.",
};

const SYNC_TIMEOUT_SENTINEL = Symbol("sync-timeout");

/**
 * Opt-in remote storage seam. Provider tokens stay in provider-owned memory;
 * only lightweight SyncMetadata bookkeeping persists under `lesswear:sync`.
 * Local-dirty tracking is in-memory: a snapshot of the exported wardrobe JSON
 * captured on every successful save/open/pull, compared against the current export.
 */
export function useStorageSync(
  input: UseStorageSyncInput,
): StorageSyncController {
  const provider = input.provider ?? STORAGE_PROVIDERS[0];
  const persistenceBlocked = input.persistenceBlocked ?? false;

  const [connection, setConnection] = useState<StorageSyncConnection>("idle");
  const [busyAction, setBusyAction] = useState<StorageSyncBusyAction>("none");
  const [error, setError] = useState<StorageProviderError | null>(null);
  const [metadata, setMetadata] = useState<SyncMetadata | null>(null);
  const [remoteFiles, setRemoteFiles] = useState<
    readonly RemoteFileRef[] | null
  >(null);
  const [online, setOnline] = useState<boolean>(() =>
    typeof navigator === "undefined" ? true : navigator.onLine,
  );
  const [initialSyncSettled, setInitialSyncSettled] = useState<boolean>(false);

  // Latest-callback and synchronous-state refs so async flows and same-tick
  // triggers cannot race before React state flushes.
  const exportJsonRef = useRef(input.exportJson);
  const importJsonRef = useRef(input.importJson);
  exportJsonRef.current = input.exportJson;
  importJsonRef.current = input.importJson;

  const busyActionRef = useRef<StorageSyncBusyAction>("none");
  const onlineRef = useRef(online);
  onlineRef.current = online;
  const connectionRef = useRef(connection);
  connectionRef.current = connection;
  const persistenceBlockedRef = useRef(persistenceBlocked);
  persistenceBlockedRef.current = persistenceBlocked;

  const snapshotRef = useRef<string | null>(null);
  const metadataRef = useRef<SyncMetadata | null>(null);
  metadataRef.current = metadata;
  const sessionEpochRef = useRef(0);
  const sessionResetGenerationRef = useRef<string | null>(
    readResetGeneration(),
  );
  const restoreAttemptedOnlineRef = useRef(false);
  const lastSyncCompletedAtRef = useRef<number | null>(null);
  const failedAutoPushJsonRef = useRef<string | null>(null);
  const autoPushTimerRef = useRef<number | null>(null);
  const prevOnlineRef = useRef<boolean>(online);
  const onlineGenerationRef = useRef(0);
  const pendingOnlinePullRef = useRef(false);
  const lastAttemptedInitialPullJsonRef = useRef<string | null>(null);

  const setBusy = useCallback((next: StorageSyncBusyAction): void => {
    busyActionRef.current = next;
    setBusyAction(next);
  }, []);

  const clearAutoPushTimer = useCallback((): void => {
    if (autoPushTimerRef.current !== null) {
      window.clearTimeout(autoPushTimerRef.current);
      autoPushTimerRef.current = null;
    }
  }, []);

  const invalidateSessionForReset = useCallback((): void => {
    sessionResetGenerationRef.current = readResetGeneration();
    sessionEpochRef.current += 1;
    clearAutoPushTimer();
    pendingOnlinePullRef.current = false;
    failedAutoPushJsonRef.current = null;
    lastSyncCompletedAtRef.current = null;
    lastAttemptedInitialPullJsonRef.current = null;
    restoreAttemptedOnlineRef.current = false;
    snapshotRef.current = null;
    connectionRef.current = "idle";
    metadataRef.current = null;
    setInitialSyncSettled(false);
    setConnection("idle");
    setMetadata(null);
    setRemoteFiles(null);
    setError(null);
  }, [clearAutoPushTimer]);

  useEffect(() => {
    const loaded = loadSyncMetadata();
    setMetadata(loaded.metadata);
    if (loaded.error !== null) {
      setError({ kind: "provider", message: loaded.error });
    }
    return () => {
      sessionEpochRef.current += 1;
      pendingOnlinePullRef.current = false;
      clearAutoPushTimer();
    };
  }, [clearAutoPushTimer]);

  // Invalidate this tab's sync session immediately when another tab resets
  // local data (via StorageEvent or a detected reset-generation advance) so an
  // empty post-reset wardrobe can never auto-push over the remote backup or
  // resume pulling into the reset session.
  useEffect(() => {
    if (readResetGeneration() !== sessionResetGenerationRef.current) {
      invalidateSessionForReset();
    }
  });

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }
    const handleStorageChange = (event: StorageEvent) => {
      const resetKeyChanged =
        event.key === RESET_GENERATION_KEY && event.newValue !== null;
      const wardrobeKeyCleared =
        (event.key === STORAGE_KEY ||
          event.key === LEGACY_STORAGE_KEY ||
          event.key === null) &&
        event.newValue === null;
      if (
        resetKeyChanged ||
        wardrobeKeyCleared ||
        readResetGeneration() !== sessionResetGenerationRef.current
      ) {
        invalidateSessionForReset();
      }
    };
    window.addEventListener("storage", handleStorageChange);
    return () => {
      window.removeEventListener("storage", handleStorageChange);
    };
  }, [invalidateSessionForReset]);

  useEffect(() => {
    if (!online) {
      restoreAttemptedOnlineRef.current = false;
      return;
    }
    if (
      readResetGeneration() !== sessionResetGenerationRef.current ||
      metadataRef.current?.fileRef === undefined ||
      connectionRef.current !== "idle" ||
      metadata?.fileRef === undefined ||
      connection !== "idle" ||
      provider?.restoreSession === undefined ||
      restoreAttemptedOnlineRef.current
    ) {
      return;
    }
    restoreAttemptedOnlineRef.current = true;
    const epoch = sessionEpochRef.current;
    const startResetGen = readResetGeneration();
    void provider
      .restoreSession()
      .then((result) => {
        if (
          result.ok &&
          sessionEpochRef.current === epoch &&
          readResetGeneration() === startResetGen
        ) {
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

  const fileRef = metadata?.fileRef ?? null;
  const currentJson = exportJsonRef.current();
  // Dirty tracking is in-memory: a snapshot is captured on every successful
  // save/open/pull. An unknown baseline — no snapshot yet — is treated
  // conservatively as dirty so Open always offers the backup acknowledgment,
  // even when no remote file is linked yet (a never-backed-up wardrobe would
  // otherwise be replaceable without any warning). A linked remote file with
  // no snapshot (e.g. right after a page reload) reports local-ahead rather
  // than falsely "synced".
  const localDirty =
    snapshotRef.current === null ? true : snapshotRef.current !== currentJson;

  // Auth failures (expired/rejected token) must surface the Connect control
  // again WITHOUT clearing sync metadata — the next save after reconnect
  // updates the same linked Drive file instead of creating a second one.
  const reportError = useCallback((next: StorageProviderError): void => {
    setError(next);
    if (next.kind === "auth") {
      setConnection("idle");
    }
  }, []);

  const reconcileLocalMerge = useCallback(
    (params: ReconcileLocalMergeParams): ReconcileLocalMergeResult => {
      const fail = (err: StorageProviderError): ReconcileLocalMergeResult => {
        setError(err);
        params.onError?.(err);
        return { ok: false, persisted: false, finalJson: "" };
      };

      const currentLocalJson = exportJsonRef.current();
      if (currentLocalJson === params.baselineLocalJson) {
        const applied = importJsonRef.current(params.mergedJson, {
          preservePersistenceBlock: true,
        });
        if (!applied.ok) {
          return fail({
            kind: "invalid-file",
            message: `That file isn't a valid Lesswear wardrobe backup: ${applied.error}`,
          });
        }
        return {
          ok: true,
          persisted: applied.persisted !== false,
          finalJson: params.mergedJson,
        };
      }

      const currentParsed = importStateJson(currentLocalJson);
      if (!currentParsed.ok) {
        return fail({
          kind: "provider",
          message: `Failed to read local wardrobe for merge: ${currentParsed.error}`,
        });
      }
      const replayed = replayLocalChanges(
        params.baselineLocalState,
        currentParsed.state,
        params.mergedState,
      );
      if (!replayed.ok) {
        return fail({
          kind: "provider",
          message: replayed.error,
        });
      }
      const replayedJson = exportStateJson(replayed.state);
      const applied = importJsonRef.current(replayedJson, {
        preservePersistenceBlock: true,
      });
      if (!applied.ok) {
        return fail({
          kind: "invalid-file",
          message: `That file isn't a valid Lesswear wardrobe backup: ${applied.error}`,
        });
      }
      return {
        ok: true,
        persisted: applied.persisted !== false,
        finalJson: replayedJson,
      };
    },
    [],
  );

  const connect = useCallback(async (): Promise<void> => {
    if (readResetGeneration() !== sessionResetGenerationRef.current) {
      invalidateSessionForReset();
    }
    if (provider === undefined) {
      setError({
        kind: "not-configured",
        message: "No storage provider is available on this install.",
      });
      return;
    }
    if (!onlineRef.current) {
      setError(OFFLINE_ERROR);
      return;
    }
    setError(null);
    setConnection("connecting");
    const startSessionEpoch = sessionEpochRef.current;
    const startResetGen = readResetGeneration();
    const result = await provider.connect();
    if (
      sessionEpochRef.current !== startSessionEpoch ||
      readResetGeneration() !== startResetGen
    ) {
      if (readResetGeneration() !== sessionResetGenerationRef.current) {
        invalidateSessionForReset();
      }
      return;
    }
    if (result.ok) {
      setConnection("connected");
    } else {
      setConnection("idle");
      setError(result.error);
    }
  }, [invalidateSessionForReset, provider]);

  const pullFromProvider = useCallback(
    async (trigger: AutoPullTrigger): Promise<void> => {
      if (readResetGeneration() !== sessionResetGenerationRef.current) {
        invalidateSessionForReset();
        return;
      }
      const existingRef = metadataRef.current?.fileRef ?? null;
      if (
        !shouldRunAutoPull({
          configured: provider?.isConfigured ?? false,
          online: onlineRef.current,
          connected: connectionRef.current === "connected",
          hasRemoteFile: existingRef !== null,
          persistenceBlocked: persistenceBlockedRef.current,
          busy: busyActionRef.current !== "none",
          trigger,
          nowMs: Date.now(),
          lastSyncCompletedAtMs: lastSyncCompletedAtRef.current,
        }) ||
        provider === undefined ||
        existingRef === null
      ) {
        return;
      }

      setBusy("syncing");
      setError(null);
      const startResetGeneration = readResetGeneration();
      const startSessionEpoch = sessionEpochRef.current;
      const baselineLocalJson = exportJsonRef.current();
      let timedOut = false;
      let deadlineTimerId: ReturnType<typeof setTimeout> | undefined;
      const deadlinePromise = new Promise<typeof SYNC_TIMEOUT_SENTINEL>(
        (resolve) => {
          deadlineTimerId = window.setTimeout(() => {
            if (readResetGeneration() !== sessionResetGenerationRef.current) {
              invalidateSessionForReset();
            }
            timedOut = true;
            resolve(SYNC_TIMEOUT_SENTINEL);
          }, AUTO_SYNC_OPERATION_TIMEOUT_MS);
        },
      );
      const awaitBounded = <T>(
        promise: Promise<T>,
      ): Promise<T | typeof SYNC_TIMEOUT_SENTINEL> =>
        Promise.race([promise, deadlinePromise]);
      const isStale = (): boolean =>
        timedOut ||
        readResetGeneration() !== startResetGeneration ||
        sessionEpochRef.current !== startSessionEpoch;

      try {
        const list = await awaitBounded(provider.listFiles());
        if (list === SYNC_TIMEOUT_SENTINEL) {
          if (
            readResetGeneration() === startResetGeneration &&
            sessionEpochRef.current === startSessionEpoch
          ) {
            reportError(AUTO_SYNC_TIMEOUT_ERROR);
          }
          return;
        }
        if (isStale()) {
          if (readResetGeneration() !== sessionResetGenerationRef.current) {
            invalidateSessionForReset();
          } else {
            snapshotRef.current = null;
          }
          return;
        }
        if (!list.ok) {
          reportError(list.error);
          return;
        }
        setRemoteFiles(list.value);

        const remoteEntry =
          list.value.find((file) => file.id === existingRef.id) ?? null;
        if (remoteEntry === null) {
          lastSyncCompletedAtRef.current = Date.now();
          setInitialSyncSettled(true);
          return;
        }

        const hasConflict = detectRemoteConflict(
          existingRef.modifiedTime,
          remoteEntry.modifiedTime,
        );

        if (!hasConflict && snapshotRef.current !== null) {
          lastSyncCompletedAtRef.current = Date.now();
          setInitialSyncSettled(true);
          return;
        }

        const loaded = await awaitBounded(provider.loadFile(remoteEntry));
        if (loaded === SYNC_TIMEOUT_SENTINEL) {
          if (
            readResetGeneration() === startResetGeneration &&
            sessionEpochRef.current === startSessionEpoch
          ) {
            reportError(AUTO_SYNC_TIMEOUT_ERROR);
          }
          return;
        }
        if (isStale()) {
          if (readResetGeneration() !== sessionResetGenerationRef.current) {
            invalidateSessionForReset();
          } else {
            snapshotRef.current = null;
          }
          return;
        }
        if (!loaded.ok) {
          reportError(loaded.error);
          return;
        }

        const remoteParsed = importStateJson(loaded.value);
        if (!remoteParsed.ok) {
          setError({
            kind: "invalid-file",
            message: `That file isn't a valid Lesswear wardrobe backup: ${remoteParsed.error}`,
          });
          return;
        }
        const remoteCanonicalJson = exportStateJson(remoteParsed.state);

        const baselineParsed = importStateJson(baselineLocalJson);
        if (!baselineParsed.ok) {
          setError({
            kind: "provider",
            message: `Failed to read local wardrobe for merge: ${baselineParsed.error}`,
          });
          return;
        }
        const latestLocalParsed = importStateJson(exportJsonRef.current());
        if (!latestLocalParsed.ok) {
          setError({
            kind: "provider",
            message: `Failed to read local wardrobe for merge: ${latestLocalParsed.error}`,
          });
          return;
        }

        const mergedState = mergeAppState(
          latestLocalParsed.state,
          remoteParsed.state,
        );
        const mergedJson = exportStateJson(mergedState);

        if (
          !hasConflict &&
          baselineLocalJson === remoteCanonicalJson &&
          exportJsonRef.current() === baselineLocalJson
        ) {
          snapshotRef.current = remoteCanonicalJson;
          lastSyncCompletedAtRef.current = Date.now();
          setInitialSyncSettled(true);
          return;
        }

        const remoteMergedCanonicalJson = exportStateJson(
          mergeAppState(remoteParsed.state, remoteParsed.state),
        );

        const reconciled = reconcileLocalMerge({
          baselineLocalJson,
          baselineLocalState: baselineParsed.state,
          mergedState,
          mergedJson,
        });
        if (!reconciled.ok || !reconciled.persisted) {
          return;
        }

        const matchesRemote =
          reconciled.finalJson === remoteCanonicalJson ||
          reconciled.finalJson === remoteMergedCanonicalJson;
        // Record the exact imported remote snapshot rather than reading back
        // exportJson() after commit, so local edits batched after IMPORT_STATE
        // remain dirty and still trigger debounced auto-push.
        const importedSnapshotJson = matchesRemote
          ? reconciled.finalJson
          : remoteMergedCanonicalJson;

        if (hasConflict) {
          const nextMetadata: SyncMetadata = {
            syncSchemaVersion: SYNC_SCHEMA_VERSION,
            providerId: provider.id,
            fileRef: remoteEntry,
          };
          setMetadata(nextMetadata);
          snapshotRef.current = importedSnapshotJson;
          lastSyncCompletedAtRef.current = Date.now();
          setInitialSyncSettled(true);
          const persisted = saveSyncMetadata(nextMetadata);
          if (!persisted.ok) {
            setError({ kind: "provider", message: persisted.error });
          }
          return;
        }

        snapshotRef.current = importedSnapshotJson;
        lastSyncCompletedAtRef.current = Date.now();
        setInitialSyncSettled(true);
      } finally {
        if (deadlineTimerId !== undefined) {
          clearTimeout(deadlineTimerId);
        }
        setBusy("none");
      }
    },
    [
      invalidateSessionForReset,
      provider,
      reconcileLocalMerge,
      reportError,
      setBusy,
    ],
  );

  const runSaveToProvider = useCallback(
    async (options?: RunSaveOptions): Promise<void> => {
      if (readResetGeneration() !== sessionResetGenerationRef.current) {
        invalidateSessionForReset();
        return;
      }
      const isAutoPush = options?.isAutoPush === true;
      if (provider === undefined) {
        if (!isAutoPush) {
          setError({
            kind: "not-configured",
            message: "No storage provider is available on this install.",
          });
        }
        return;
      }
      if (!onlineRef.current) {
        if (!isAutoPush) {
          setError(OFFLINE_ERROR);
        }
        return;
      }
      if (busyActionRef.current !== "none") {
        return;
      }
      if (
        isAutoPush &&
        (persistenceBlockedRef.current ||
          connectionRef.current !== "connected" ||
          metadataRef.current?.fileRef === undefined)
      ) {
        return;
      }
      if (!isAutoPush) {
        failedAutoPushJsonRef.current = null;
      }

      setError(null);
      setBusy("saving");
      const startResetGeneration = readResetGeneration();
      const startSessionEpoch = sessionEpochRef.current;
      const startOnlineGeneration = onlineGenerationRef.current;
      let timedOut = false;
      let deadlineTimerId: ReturnType<typeof setTimeout> | undefined;
      const deadlinePromise = isAutoPush
        ? new Promise<typeof SYNC_TIMEOUT_SENTINEL>((resolve) => {
            deadlineTimerId = window.setTimeout(() => {
              if (readResetGeneration() !== sessionResetGenerationRef.current) {
                invalidateSessionForReset();
              }
              timedOut = true;
              resolve(SYNC_TIMEOUT_SENTINEL);
            }, AUTO_SYNC_OPERATION_TIMEOUT_MS);
          })
        : null;
      const awaitBounded = <T>(
        promise: Promise<T>,
      ): Promise<T | typeof SYNC_TIMEOUT_SENTINEL> =>
        deadlinePromise === null
          ? promise
          : Promise.race([promise, deadlinePromise]);
      const isStale = (): boolean =>
        timedOut ||
        readResetGeneration() !== startResetGeneration ||
        sessionEpochRef.current !== startSessionEpoch;

      const json = exportJsonRef.current();
      const baselineLocalJson = json;
      const failedPayloadKey = options?.expectedJson ?? baselineLocalJson;
      let nextSnapshotJson = json;
      let localReconciled = true;
      let recordedErrorKind: StorageProviderError["kind"] | null = null;

      const recordError = (err: StorageProviderError): void => {
        recordedErrorKind = err.kind;
        reportError(err);
      };
      const recordLocalError = (err: StorageProviderError): void => {
        recordedErrorKind = err.kind;
        setError(err);
      };

      try {
        const existingRef = metadataRef.current?.fileRef ?? null;
        let saved: StorageResult<RemoteFileRef>;
        if (existingRef !== null) {
          // Refresh remote truth before overwriting a known file.
          const list = await awaitBounded(provider.listFiles());
          if (list === SYNC_TIMEOUT_SENTINEL) {
            if (
              readResetGeneration() === startResetGeneration &&
              sessionEpochRef.current === startSessionEpoch
            ) {
              recordError(AUTO_SYNC_TIMEOUT_ERROR);
            }
            return;
          }
          if (isStale()) {
            snapshotRef.current = null;
            return;
          }
          if (!list.ok) {
            recordError(list.error);
            return;
          }
          setRemoteFiles(list.value);
          const remoteEntry =
            list.value.find((file) => file.id === existingRef.id) ?? null;
          if (remoteEntry === null) {
            // The linked file is gone from Drive (deleted, in the trash, or
            // outside the list window). Never PATCH a file the list didn't
            // return — create a fresh copy so local data is preserved.
            const created = await awaitBounded(
              provider.createFile(DEFAULT_FILE_NAME, json),
            );
            if (created === SYNC_TIMEOUT_SENTINEL) {
              if (
                readResetGeneration() === startResetGeneration &&
                sessionEpochRef.current === startSessionEpoch
              ) {
                recordError(AUTO_SYNC_TIMEOUT_ERROR);
              }
              return;
            }
            saved = created;
          } else if (
            detectRemoteConflict(
              existingRef.modifiedTime,
              remoteEntry.modifiedTime,
            )
          ) {
            const baselineParsed = importStateJson(baselineLocalJson);
            if (!baselineParsed.ok) {
              recordLocalError({
                kind: "provider",
                message: `Failed to read local wardrobe for merge: ${baselineParsed.error}`,
              });
              return;
            }
            const baselineLocalState = baselineParsed.state;
            const maxMergeAttempts = 2;
            let targetEntry = remoteEntry;
            let mergedState: ReturnType<typeof mergeAppState> | null = null;
            let mergedJson = "";
            let mergeSaved: StorageResult<RemoteFileRef> | null = null;

            for (let attempt = 0; attempt < maxMergeAttempts; attempt += 1) {
              const loaded = await awaitBounded(provider.loadFile(targetEntry));
              if (loaded === SYNC_TIMEOUT_SENTINEL) {
                if (
                  readResetGeneration() === startResetGeneration &&
                  sessionEpochRef.current === startSessionEpoch
                ) {
                  recordError(AUTO_SYNC_TIMEOUT_ERROR);
                }
                return;
              }
              if (isStale()) {
                snapshotRef.current = null;
                return;
              }
              if (!loaded.ok) {
                recordError(loaded.error);
                return;
              }
              const remoteParsed = importStateJson(loaded.value);
              if (!remoteParsed.ok) {
                recordLocalError({
                  kind: "invalid-file",
                  message: `That file isn't a valid Lesswear wardrobe backup: ${remoteParsed.error}`,
                });
                return;
              }
              const latestLocalJson = exportJsonRef.current();
              const localParsed = importStateJson(latestLocalJson);
              if (!localParsed.ok) {
                recordLocalError({
                  kind: "provider",
                  message: `Failed to read local wardrobe for merge: ${localParsed.error}`,
                });
                return;
              }
              mergedState = mergeAppState(
                localParsed.state,
                remoteParsed.state,
              );
              mergedJson = exportStateJson(mergedState);

              // Re-verify the remote revision after loadFile so a concurrent
              // write during download/merge is merged rather than overwritten.
              const recheckList = await awaitBounded(provider.listFiles());
              if (recheckList === SYNC_TIMEOUT_SENTINEL) {
                if (
                  readResetGeneration() === startResetGeneration &&
                  sessionEpochRef.current === startSessionEpoch
                ) {
                  recordError(AUTO_SYNC_TIMEOUT_ERROR);
                }
                return;
              }
              if (isStale()) {
                snapshotRef.current = null;
                return;
              }
              if (!recheckList.ok) {
                recordError(recheckList.error);
                return;
              }
              setRemoteFiles(recheckList.value);
              const recheckedEntry =
                recheckList.value.find((file) => file.id === existingRef.id) ??
                null;
              if (recheckedEntry === null) {
                const created = await awaitBounded(
                  provider.createFile(DEFAULT_FILE_NAME, mergedJson),
                );
                if (created === SYNC_TIMEOUT_SENTINEL) {
                  if (
                    readResetGeneration() === startResetGeneration &&
                    sessionEpochRef.current === startSessionEpoch
                  ) {
                    recordError(AUTO_SYNC_TIMEOUT_ERROR);
                  }
                  return;
                }
                mergeSaved = created;
                break;
              }
              if (recheckedEntry.modifiedTime !== targetEntry.modifiedTime) {
                if (attempt < maxMergeAttempts - 1) {
                  targetEntry = recheckedEntry;
                  continue;
                }
                recordLocalError({
                  kind: "provider",
                  message:
                    "The copy in Drive changed while merging. Save to Drive again to merge the latest changes.",
                });
                return;
              }
              const savedMerge = await awaitBounded(
                provider.saveFile(targetEntry, mergedJson),
              );
              if (savedMerge === SYNC_TIMEOUT_SENTINEL) {
                if (
                  readResetGeneration() === startResetGeneration &&
                  sessionEpochRef.current === startSessionEpoch
                ) {
                  recordError(AUTO_SYNC_TIMEOUT_ERROR);
                }
                return;
              }
              mergeSaved = savedMerge;
              break;
            }

            if (mergeSaved === null || mergedState === null) {
              return;
            }
            saved = mergeSaved;
            if (isStale()) {
              snapshotRef.current = null;
              return;
            }
            if (!saved.ok) {
              recordError(saved.error);
              return;
            }
            nextSnapshotJson = mergedJson;
            const reconciled = reconcileLocalMerge({
              baselineLocalJson,
              baselineLocalState,
              mergedState,
              mergedJson,
              onError: (err) => {
                recordedErrorKind = err.kind;
              },
            });
            if (!reconciled.ok || !reconciled.persisted) {
              localReconciled = false;
            }
          } else {
            const savedDirect = await awaitBounded(
              provider.saveFile(existingRef, json),
            );
            if (savedDirect === SYNC_TIMEOUT_SENTINEL) {
              if (
                readResetGeneration() === startResetGeneration &&
                sessionEpochRef.current === startSessionEpoch
              ) {
                recordError(AUTO_SYNC_TIMEOUT_ERROR);
              }
              return;
            }
            saved = savedDirect;
          }
        } else {
          const created = await awaitBounded(
            provider.createFile(DEFAULT_FILE_NAME, json),
          );
          if (created === SYNC_TIMEOUT_SENTINEL) {
            if (
              readResetGeneration() === startResetGeneration &&
              sessionEpochRef.current === startSessionEpoch
            ) {
              recordError(AUTO_SYNC_TIMEOUT_ERROR);
            }
            return;
          }
          saved = created;
        }
        if (isStale()) {
          if (readResetGeneration() !== sessionResetGenerationRef.current) {
            invalidateSessionForReset();
          } else {
            snapshotRef.current = null;
          }
          return;
        }
        if (!saved.ok) {
          recordError(saved.error);
          return;
        }
        const savedRef: RemoteFileRef = saved.value;
        // If local reconciliation failed after a successful remote save, retain
        // the file identity without advancing modifiedTime so the next Save
        // still detects remoteAhead and merges instead of overwriting.
        const trackedRef: RemoteFileRef = localReconciled
          ? savedRef
          : {
              id: savedRef.id,
              name: savedRef.name,
              modifiedTime:
                existingRef !== null &&
                existingRef.modifiedTime !== savedRef.modifiedTime
                  ? existingRef.modifiedTime
                  : "",
            };
        const nextMetadata: SyncMetadata = {
          syncSchemaVersion: SYNC_SCHEMA_VERSION,
          providerId: provider.id,
          fileRef: trackedRef,
        };
        // Update the in-memory link and snapshot BEFORE persisting: the
        // remote operation already succeeded, so the controller must track
        // the new file identity even when the metadata write fails —
        // otherwise a retry would create a second Drive file.
        setMetadata(nextMetadata);
        if (localReconciled) {
          snapshotRef.current = nextSnapshotJson;
        }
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
        lastSyncCompletedAtRef.current = Date.now();
        setInitialSyncSettled(true);
        const persisted = saveSyncMetadata(nextMetadata);
        if (!persisted.ok) {
          recordLocalError({ kind: "provider", message: persisted.error });
          return;
        }
      } finally {
        if (deadlineTimerId !== undefined) {
          clearTimeout(deadlineTimerId);
        }
        if (
          isAutoPush &&
          recordedErrorKind !== null &&
          recordedErrorKind !== "auth" &&
          onlineGenerationRef.current === startOnlineGeneration
        ) {
          failedAutoPushJsonRef.current = failedPayloadKey;
        }
        setBusy("none");
      }
    },
    [
      invalidateSessionForReset,
      provider,
      reconcileLocalMerge,
      reportError,
      setBusy,
    ],
  );

  const saveToProvider = useCallback(
    (): Promise<void> => runSaveToProvider(),
    [runSaveToProvider],
  );

  const openFromProvider = useCallback(
    async (ref: RemoteFileRef): Promise<void> => {
      if (readResetGeneration() !== sessionResetGenerationRef.current) {
        invalidateSessionForReset();
        return;
      }
      if (provider === undefined) {
        setError({
          kind: "not-configured",
          message: "No storage provider is available on this install.",
        });
        return;
      }
      if (!onlineRef.current) {
        setError(OFFLINE_ERROR);
        return;
      }
      if (busyActionRef.current !== "none") {
        return;
      }
      setError(null);
      setBusy("opening");
      const startResetGeneration = readResetGeneration();
      const startSessionEpoch = sessionEpochRef.current;
      const isStale = (): boolean =>
        readResetGeneration() !== startResetGeneration ||
        sessionEpochRef.current !== startSessionEpoch;
      try {
        // The state the user acknowledged when choosing this file. Edits made
        // while the remote read is in flight must never be silently replaced.
        const acknowledgedJson = exportJsonRef.current();
        const loaded = await provider.loadFile(ref);
        if (isStale()) {
          if (readResetGeneration() !== sessionResetGenerationRef.current) {
            invalidateSessionForReset();
          } else {
            snapshotRef.current = null;
          }
          return;
        }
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
        snapshotRef.current =
          typeof result.state.schemaVersion === "number" &&
          Array.isArray(result.state.items)
            ? exportStateJson(result.state)
            : loaded.value;
        failedAutoPushJsonRef.current = null;
        lastSyncCompletedAtRef.current = Date.now();
        setInitialSyncSettled(true);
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
        const persisted = saveSyncMetadata(nextMetadata);
        if (!persisted.ok) {
          setError({ kind: "provider", message: persisted.error });
          return;
        }
      } finally {
        setBusy("none");
      }
    },
    [invalidateSessionForReset, provider, reportError, setBusy],
  );

  const disconnect = useCallback((): SaveResult => {
    sessionResetGenerationRef.current = readResetGeneration();
    sessionEpochRef.current += 1;
    clearAutoPushTimer();
    pendingOnlinePullRef.current = false;
    failedAutoPushJsonRef.current = null;
    lastSyncCompletedAtRef.current = null;
    lastAttemptedInitialPullJsonRef.current = null;
    setInitialSyncSettled(false);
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
    snapshotRef.current = null;
    return cleared;
  }, [clearAutoPushTimer, provider]);

  const refreshStatus = useCallback(async (): Promise<void> => {
    if (readResetGeneration() !== sessionResetGenerationRef.current) {
      invalidateSessionForReset();
      return;
    }
    if (
      provider === undefined ||
      !onlineRef.current ||
      busyActionRef.current !== "none"
    ) {
      return;
    }
    setError(null);
    setBusy("listing");
    const startResetGeneration = readResetGeneration();
    const startSessionEpoch = sessionEpochRef.current;
    try {
      const list = await provider.listFiles();
      if (
        readResetGeneration() !== startResetGeneration ||
        sessionEpochRef.current !== startSessionEpoch
      ) {
        if (readResetGeneration() !== sessionResetGenerationRef.current) {
          invalidateSessionForReset();
        }
        return;
      }
      if (!list.ok) {
        reportError(list.error);
        return;
      }
      setRemoteFiles(list.value);
    } finally {
      setBusy("none");
    }
  }, [invalidateSessionForReset, provider, reportError, setBusy]);

  const clearError = useCallback((): void => {
    setError(null);
  }, []);

  // Reset initialSyncSettled and initial-pull attempt key when disconnected or unlinked.
  useEffect(() => {
    if (connection !== "connected" || fileRef === null) {
      setInitialSyncSettled(false);
      lastAttemptedInitialPullJsonRef.current = null;
      pendingOnlinePullRef.current = false;
    }
  }, [connection, fileRef]);

  // Auto-pull Effect 1: initial pull on mount/connect when linked & online,
  // and retry initial reconciliation on subsequent local edits if an earlier
  // attempt failed before settling.
  useEffect(() => {
    if (
      readResetGeneration() !== sessionResetGenerationRef.current ||
      connectionRef.current !== "connected" ||
      metadataRef.current?.fileRef === undefined
    ) {
      return;
    }
    if (
      connection !== "connected" ||
      fileRef === null ||
      !online ||
      persistenceBlocked
    ) {
      lastAttemptedInitialPullJsonRef.current = null;
      return;
    }
    if (initialSyncSettled) {
      return;
    }
    if (
      pendingOnlinePullRef.current ||
      busyAction !== "none" ||
      busyActionRef.current !== "none"
    ) {
      return;
    }
    if (lastAttemptedInitialPullJsonRef.current === currentJson) {
      return;
    }
    lastAttemptedInitialPullJsonRef.current = currentJson;
    void pullFromProvider("connect");
  }, [
    busyAction,
    connection,
    currentJson,
    fileRef,
    initialSyncSettled,
    online,
    persistenceBlocked,
    pullFromProvider,
  ]);

  // Auto-pull Effect 2: throttled pull on tab visibility return.
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void pullFromProvider("visibility");
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [pullFromProvider]);

  // Auto-pull Effect 3: clear failed auto-push marker and pull on online reconnect,
  // retaining recovery if another operation is still in flight.
  useEffect(() => {
    const wasOnline = prevOnlineRef.current;
    prevOnlineRef.current = online;
    if (!online) {
      pendingOnlinePullRef.current = false;
      return;
    }
    if (!wasOnline && online) {
      onlineGenerationRef.current += 1;
      failedAutoPushJsonRef.current = null;
      if (readResetGeneration() !== sessionResetGenerationRef.current) {
        invalidateSessionForReset();
        return;
      }
      if (
        connectionRef.current === "connected" &&
        metadataRef.current?.fileRef !== undefined &&
        !persistenceBlockedRef.current
      ) {
        if (busyActionRef.current !== "none") {
          pendingOnlinePullRef.current = true;
        } else {
          pendingOnlinePullRef.current = false;
          void pullFromProvider("online");
        }
      }
    }
  }, [invalidateSessionForReset, online, pullFromProvider]);

  // Drain a queued online-reconnect pull as soon as the active operation finishes.
  useEffect(() => {
    if (
      readResetGeneration() !== sessionResetGenerationRef.current ||
      connectionRef.current !== "connected" ||
      metadataRef.current?.fileRef === undefined
    ) {
      return;
    }
    if (
      pendingOnlinePullRef.current &&
      online &&
      connection === "connected" &&
      fileRef !== null &&
      !persistenceBlocked &&
      busyAction === "none" &&
      busyActionRef.current === "none"
    ) {
      pendingOnlinePullRef.current = false;
      void pullFromProvider("online");
    }
  }, [
    busyAction,
    connection,
    fileRef,
    online,
    persistenceBlocked,
    pullFromProvider,
  ]);

  const configured = provider?.isConfigured ?? false;

  // Debounced auto-push effect on local mutations.
  useEffect(() => {
    if (
      readResetGeneration() !== sessionResetGenerationRef.current ||
      connectionRef.current !== "connected" ||
      metadataRef.current?.fileRef === undefined
    ) {
      clearAutoPushTimer();
      return;
    }
    if (
      failedAutoPushJsonRef.current !== null &&
      currentJson !== failedAutoPushJsonRef.current
    ) {
      failedAutoPushJsonRef.current = null;
    }

    const canSchedule = shouldScheduleAutoPush({
      configured,
      online,
      connected: connection === "connected",
      hasRemoteFile: fileRef !== null,
      persistenceBlocked,
      busy: busyAction !== "none" || busyActionRef.current !== "none",
      localDirty,
      initialSyncSettled,
      failedForCurrentPayload: failedAutoPushJsonRef.current === currentJson,
    });

    if (!canSchedule) {
      clearAutoPushTimer();
      return;
    }

    clearAutoPushTimer();
    const scheduledEpoch = sessionEpochRef.current;
    const scheduledResetGen = readResetGeneration();
    const scheduledJson = currentJson;

    autoPushTimerRef.current = window.setTimeout(() => {
      autoPushTimerRef.current = null;
      if (readResetGeneration() !== sessionResetGenerationRef.current) {
        invalidateSessionForReset();
        return;
      }
      if (
        sessionEpochRef.current !== scheduledEpoch ||
        readResetGeneration() !== scheduledResetGen ||
        persistenceBlockedRef.current ||
        !onlineRef.current ||
        connectionRef.current !== "connected" ||
        busyActionRef.current !== "none" ||
        metadataRef.current?.fileRef === undefined
      ) {
        return;
      }
      void runSaveToProvider({
        isAutoPush: true,
        expectedJson: scheduledJson,
      });
    }, AUTO_SYNC_DEBOUNCE_MS);

    return () => {
      clearAutoPushTimer();
    };
  }, [
    busyAction,
    clearAutoPushTimer,
    configured,
    connection,
    currentJson,
    fileRef,
    initialSyncSettled,
    invalidateSessionForReset,
    localDirty,
    online,
    persistenceBlocked,
    runSaveToProvider,
  ]);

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

  const autoPushPaused =
    persistenceBlocked ||
    failedAutoPushJsonRef.current === currentJson ||
    (connection === "connected" && fileRef !== null && !initialSyncSettled);

  return {
    providerLabel: provider?.label ?? "Remote storage",
    isConfigured: configured,
    connection,
    busyAction,
    error,
    syncStatus,
    online,
    localDirty,
    autoPushPaused,
    metadata,
    remoteFiles,
    connect,
    disconnect,
    saveToProvider,
    openFromProvider,
    refreshStatus,
    clearError,
  };
}
