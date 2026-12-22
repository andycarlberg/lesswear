export const STORAGE_PROVIDER_IDS = ["google-drive"] as const;

export type StorageProviderId = (typeof STORAGE_PROVIDER_IDS)[number];

/**
 * A reference to a file as it exists on the remote provider. All fields are
 * provider truth — `modifiedTime` is the RFC 3339 timestamp reported by the
 * provider, not a locally derived value.
 */
export interface RemoteFileRef {
  readonly id: string;
  readonly name: string;
  readonly modifiedTime: string;
}

/**
 * Expected provider failures. Providers return these via `StorageResult`
 * instead of throwing for anticipated errors (unconfigured, auth rejected,
 * offline, provider-side HTTP status, corrupt remote file). Every variant
 * carries a `message` suitable for surfacing directly in the UI.
 */
export type StorageProviderError =
  | { readonly kind: "not-configured"; readonly message: string }
  | { readonly kind: "auth"; readonly message: string }
  | { readonly kind: "network"; readonly message: string }
  | { readonly kind: "http"; readonly status: number; readonly message: string }
  | { readonly kind: "invalid-file"; readonly message: string }
  | { readonly kind: "provider"; readonly message: string };

/**
 * Ok-union result matching the `ValidationResult` style of
 * `src/lib/storage.ts`: expected failures are returned as values, never
 * thrown.
 */
export type StorageResult<T> =
  { ok: true; value: T } | { ok: false; error: StorageProviderError };

export const SYNC_SCHEMA_VERSION = 1 as const;

/**
 * Persisted bookkeeping for the last sync. `fileRef` holds the remote ref —
 * including the `modifiedTime` observed at sync time — that identifies the
 * remote copy this state was last saved to or loaded from.
 */
export interface SyncMetadata {
  syncSchemaVersion: typeof SYNC_SCHEMA_VERSION;
  providerId?: StorageProviderId | undefined;
  fileRef?: RemoteFileRef | undefined;
}

/**
 * Contract for a remote storage provider.
 *
 * `connect()` MUST be invoked from a user gesture (it opens an OAuth popup);
 * tokens stay in memory only and are never persisted.
 */
export interface StorageProvider {
  readonly id: StorageProviderId;
  readonly label: string;
  readonly isConfigured: boolean;
  connect(): Promise<StorageResult<null>>;
  restoreSession?(): Promise<StorageResult<null>>;
  disconnect(): void;
  listFiles(): Promise<StorageResult<readonly RemoteFileRef[]>>;
  createFile(name: string, json: string): Promise<StorageResult<RemoteFileRef>>;
  saveFile(
    ref: RemoteFileRef,
    json: string,
  ): Promise<StorageResult<RemoteFileRef>>;
  loadFile(ref: RemoteFileRef): Promise<StorageResult<string>>;
}

declare global {
  interface ImportMetaEnv {
    readonly VITE_GOOGLE_DRIVE_CLIENT_ID?: string;
    readonly VITE_GOOGLE_DRIVE_AUTH_BROKER_PATH?: string;
  }
}
