import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearSyncMetadata,
  loadSyncMetadata,
  SYNC_STORAGE_KEY,
  saveSyncMetadata,
  validateSyncMetadata,
} from "@/lib/syncSettings";
import {
  type RemoteFileRef,
  SYNC_SCHEMA_VERSION,
  type SyncMetadata,
} from "@/types/storage";

function makeSampleFileRef(
  overrides: Partial<RemoteFileRef> = {},
): RemoteFileRef {
  return {
    id: "file-abc123",
    name: "lesswear-state.json",
    modifiedTime: "2026-12-07T10:00:00.000Z",
    ...overrides,
  };
}

function makeSampleMetadata(
  overrides: Partial<SyncMetadata> = {},
): SyncMetadata {
  return {
    syncSchemaVersion: SYNC_SCHEMA_VERSION,
    ...overrides,
  };
}

describe("syncSettings", () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  it("uses the versionless SYNC_STORAGE_KEY", () => {
    expect(SYNC_STORAGE_KEY).toBe("lesswear:sync");
  });

  it("loadSyncMetadata returns null metadata with null error when the key is missing", () => {
    const result = loadSyncMetadata();
    expect(result).toEqual({ metadata: null, error: null });
    expect(window.localStorage.getItem(SYNC_STORAGE_KEY)).toBeNull();
  });

  it("saveSyncMetadata and loadSyncMetadata round-trip valid metadata", () => {
    const metadata = makeSampleMetadata({
      providerId: "google-drive",
      fileRef: makeSampleFileRef(),
    });

    expect(saveSyncMetadata(metadata)).toEqual({ ok: true });

    const loaded = loadSyncMetadata();
    expect(loaded).toEqual({ metadata, error: null });
    expect(window.localStorage.getItem(SYNC_STORAGE_KEY)).toBe(
      JSON.stringify(metadata),
    );
  });

  it("round-trips metadata without optional providerId and fileRef", () => {
    const metadata = makeSampleMetadata();
    expect(saveSyncMetadata(metadata)).toEqual({ ok: true });
    expect(loadSyncMetadata()).toEqual({ metadata, error: null });
  });

  it("loadSyncMetadata preserves corrupt JSON in localStorage without wiping or overwriting it", () => {
    const corruptPayload = "{sync: corrupt, missing_quote";
    window.localStorage.setItem(SYNC_STORAGE_KEY, corruptPayload);

    const result = loadSyncMetadata();
    expect(result.metadata).toBeNull();
    expect(result.error).not.toBeNull();
    expect(result.error).toContain("corrupted");
    expect(result.error).toContain("preserved");
    expect(window.localStorage.getItem(SYNC_STORAGE_KEY)).toBe(corruptPayload);
  });

  it("loadSyncMetadata preserves schema-invalid payloads without writing", () => {
    const invalidPayload = JSON.stringify({
      syncSchemaVersion: SYNC_SCHEMA_VERSION + 1,
    });
    window.localStorage.setItem(SYNC_STORAGE_KEY, invalidPayload);

    const result = loadSyncMetadata();
    expect(result.metadata).toBeNull();
    expect(result.error).not.toBeNull();
    expect(result.error).toContain("syncSchemaVersion");
    expect(result.error).toContain("preserved");
    expect(window.localStorage.getItem(SYNC_STORAGE_KEY)).toBe(invalidPayload);
  });

  it("loadSyncMetadata surfaces localStorage read failures", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("read denied");
    });

    const result = loadSyncMetadata();
    expect(result.metadata).toBeNull();
    expect(result.error).not.toBeNull();
    expect(result.error).toContain("read denied");
  });

  it("validateSyncMetadata rejects non-objects and wrong syncSchemaVersion without throwing", () => {
    for (const bad of [null, undefined, "hello", 42, [], true]) {
      expect(validateSyncMetadata(bad).ok).toBe(false);
    }

    expect(validateSyncMetadata({ syncSchemaVersion: 0 }).ok).toBe(false);
    expect(validateSyncMetadata({ syncSchemaVersion: 2 }).ok).toBe(false);
    expect(validateSyncMetadata({ syncSchemaVersion: "1" }).ok).toBe(false);
    expect(
      validateSyncMetadata({ syncSchemaVersion: { toString: null } }).ok,
    ).toBe(false);
    expect(validateSyncMetadata({ providerId: "google-drive" }).ok).toBe(false);
  });

  it("validateSyncMetadata rejects unknown providerId values", () => {
    const result = validateSyncMetadata({
      syncSchemaVersion: SYNC_SCHEMA_VERSION,
      providerId: "dropbox",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain("providerId");
    }
  });

  it("validateSyncMetadata rejects unknown top-level keys", () => {
    const result = validateSyncMetadata({
      syncSchemaVersion: SYNC_SCHEMA_VERSION,
      lastSyncedAt: "2026-12-07T10:00:00.000Z",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain("lastSyncedAt");
    }
  });

  it("validateSyncMetadata rejects invalid fileRef shapes", () => {
    const badFileRefs: unknown[] = [
      null,
      "file-abc123",
      [],
      {
        id: "",
        name: "lesswear-state.json",
        modifiedTime: "2026-12-07T10:00:00.000Z",
      },
      {
        id: "   ",
        name: "lesswear-state.json",
        modifiedTime: "2026-12-07T10:00:00.000Z",
      },
      { id: "file-abc123", name: "", modifiedTime: "2026-12-07T10:00:00.000Z" },
      { id: "file-abc123", name: "lesswear-state.json" },
      { id: "file-abc123", name: "lesswear-state.json", modifiedTime: 42 },
      {
        id: "file-abc123",
        name: "lesswear-state.json",
        modifiedTime: { toString: null },
      },
      {
        id: "file-abc123",
        name: "lesswear-state.json",
        modifiedTime: "2026-12-07T10:00:00.000Z",
        extra: true,
      },
    ];

    for (const badFileRef of badFileRefs) {
      const result = validateSyncMetadata({
        syncSchemaVersion: SYNC_SCHEMA_VERSION,
        fileRef: badFileRef,
      });
      expect(result.ok).toBe(false);
    }
  });

  it("saveSyncMetadata validates first and never writes invalid metadata", () => {
    const invalidPayloads: unknown[] = [
      { syncSchemaVersion: 2 },
      { syncSchemaVersion: SYNC_SCHEMA_VERSION, providerId: "dropbox" },
      { ...makeSampleMetadata(), unexpected: true },
      { ...makeSampleMetadata(), fileRef: makeSampleFileRef({ id: "" }) },
      { ...makeSampleMetadata(), fileRef: makeSampleFileRef({ name: "" }) },
      {
        ...makeSampleMetadata(),
        fileRef: makeSampleFileRef({
          modifiedTime: undefined as unknown as string,
        }),
      },
    ];

    for (const badPayload of invalidPayloads) {
      const result = saveSyncMetadata(badPayload as SyncMetadata);
      expect(result.ok).toBe(false);
      expect(window.localStorage.getItem(SYNC_STORAGE_KEY)).toBeNull();
    }
  });

  it("saveSyncMetadata surfaces localStorage write failures", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("QuotaExceededError");
    });

    const result = saveSyncMetadata(makeSampleMetadata());
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain("QuotaExceededError");
    }
  });

  it("clearSyncMetadata removes the key and returns ok", () => {
    expect(saveSyncMetadata(makeSampleMetadata())).toEqual({ ok: true });
    expect(window.localStorage.getItem(SYNC_STORAGE_KEY)).not.toBeNull();

    expect(clearSyncMetadata()).toEqual({ ok: true });
    expect(window.localStorage.getItem(SYNC_STORAGE_KEY)).toBeNull();
    expect(loadSyncMetadata()).toEqual({ metadata: null, error: null });
  });

  it("clearSyncMetadata succeeds even when the key is already missing", () => {
    expect(clearSyncMetadata()).toEqual({ ok: true });
    expect(window.localStorage.getItem(SYNC_STORAGE_KEY)).toBeNull();
  });

  it("clearSyncMetadata surfaces localStorage write failures", () => {
    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => {
      throw new Error("remove denied");
    });

    const result = clearSyncMetadata();
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain("remove denied");
    }
  });
});
