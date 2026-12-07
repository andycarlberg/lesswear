import { formatInvalidValue, isRecord } from "@/lib/migrations";
import {
  type RemoteFileRef,
  STORAGE_PROVIDER_IDS,
  type StorageProviderId,
  SYNC_SCHEMA_VERSION,
  type SyncMetadata,
} from "@/types/storage";

// Versioning lives inside payload `syncSchemaVersion`, not the storage key.
export const SYNC_STORAGE_KEY = "lesswear:sync";

export type SyncValidationResult =
  | { ok: true; metadata: SyncMetadata }
  | { ok: false; error: string };

export type SyncSaveResult = { ok: true } | { ok: false; error: string };

const SYNC_METADATA_KEYS = new Set<string>([
  "syncSchemaVersion",
  "providerId",
  "fileRef",
]);

const VALID_PROVIDER_IDS = new Set<string>(STORAGE_PROVIDER_IDS);

const FILE_REF_KEYS = new Set<string>(["id", "name", "modifiedTime"]);

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function validateFileRef(
  input: unknown,
): { ok: true; fileRef: RemoteFileRef } | { ok: false; error: string } {
  if (!isRecord(input)) {
    return { ok: false, error: "fileRef must be an object" };
  }

  for (const key of Object.keys(input)) {
    if (!FILE_REF_KEYS.has(key)) {
      return { ok: false, error: `Unknown fileRef key: ${key}` };
    }
  }

  if (!isNonEmptyString(input.id)) {
    return { ok: false, error: "fileRef.id must be a non-empty string" };
  }

  if (!isNonEmptyString(input.name)) {
    return { ok: false, error: "fileRef.name must be a non-empty string" };
  }

  if (typeof input.modifiedTime !== "string") {
    return { ok: false, error: "fileRef.modifiedTime must be a string" };
  }

  return {
    ok: true,
    fileRef: {
      id: input.id,
      name: input.name,
      modifiedTime: input.modifiedTime,
    },
  };
}

export function validateSyncMetadata(input: unknown): SyncValidationResult {
  if (!isRecord(input)) {
    return { ok: false, error: "Sync metadata must be a JSON object" };
  }

  for (const key of Object.keys(input)) {
    if (!SYNC_METADATA_KEYS.has(key)) {
      return { ok: false, error: `Unknown sync metadata key: ${key}` };
    }
  }

  if (input.syncSchemaVersion !== SYNC_SCHEMA_VERSION) {
    return {
      ok: false,
      error: `Unsupported syncSchemaVersion: ${formatInvalidValue(input.syncSchemaVersion)} (expected ${SYNC_SCHEMA_VERSION})`,
    };
  }

  const metadata: SyncMetadata = {
    syncSchemaVersion: SYNC_SCHEMA_VERSION,
  };

  if (input.providerId !== undefined) {
    if (
      typeof input.providerId !== "string" ||
      !VALID_PROVIDER_IDS.has(input.providerId)
    ) {
      return {
        ok: false,
        error: `Invalid providerId: ${formatInvalidValue(input.providerId)}`,
      };
    }
    metadata.providerId = input.providerId as StorageProviderId;
  }

  if (input.fileRef !== undefined) {
    const fileRefResult = validateFileRef(input.fileRef);
    if (!fileRefResult.ok) {
      return fileRefResult;
    }
    metadata.fileRef = fileRefResult.fileRef;
  }

  return { ok: true, metadata };
}

function getStorage(): Storage | null {
  try {
    if (typeof window === "undefined") {
      return null;
    }
    return window.localStorage;
  } catch {
    return null;
  }
}

export function loadSyncMetadata(): {
  metadata: SyncMetadata | null;
  error: string | null;
} {
  const storage = getStorage();
  if (!storage) {
    return {
      metadata: null,
      error: "Browser localStorage is unavailable.",
    };
  }

  let raw: string | null;
  try {
    raw = storage.getItem(SYNC_STORAGE_KEY);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      metadata: null,
      error: `Failed to read saved sync metadata: ${message}`,
    };
  }

  if (raw === null) {
    return { metadata: null, error: null };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      metadata: null,
      error: `Saved sync metadata is corrupted (invalid JSON: ${message}). Existing stored data was preserved.`,
    };
  }

  const validated = validateSyncMetadata(parsed);
  if (!validated.ok) {
    return {
      metadata: null,
      error: `Saved sync metadata failed validation (${validated.error}). Existing stored data was preserved.`,
    };
  }

  return { metadata: validated.metadata, error: null };
}

export function saveSyncMetadata(metadata: SyncMetadata): SyncSaveResult {
  const validated = validateSyncMetadata(metadata);
  if (!validated.ok) {
    return { ok: false, error: validated.error };
  }

  const storage = getStorage();
  if (!storage) {
    return { ok: false, error: "Browser localStorage is unavailable." };
  }

  try {
    storage.setItem(SYNC_STORAGE_KEY, JSON.stringify(validated.metadata));
    return { ok: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      ok: false,
      error: `Failed to save sync metadata: ${message}`,
    };
  }
}

export function clearSyncMetadata(): SyncSaveResult {
  const storage = getStorage();
  if (!storage) {
    return { ok: false, error: "Browser localStorage is unavailable." };
  }

  try {
    storage.removeItem(SYNC_STORAGE_KEY);
    return { ok: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      ok: false,
      error: `Failed to clear sync metadata: ${message}`,
    };
  }
}
