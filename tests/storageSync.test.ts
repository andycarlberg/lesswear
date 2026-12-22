import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { createElement, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StorageSyncSection } from "../src/components/StorageSyncSection";
import {
  type StorageSyncController,
  useStorageSync,
} from "../src/hooks/useStorageSync";
import type { ValidationResult } from "../src/lib/storage";
import { DEFAULT_FILE_NAME } from "../src/lib/storageProviders";
import { SYNC_STORAGE_KEY } from "../src/lib/syncSettings";
import type {
  RemoteFileRef,
  StorageProvider,
  StorageResult,
} from "../src/types/storage";
import { SYNC_SCHEMA_VERSION } from "../src/types/storage";
import type { AppState } from "../src/types/wardrobe";

const START_JSON = '{"wardrobe":"v1"}';
const MUTATED_JSON = '{"wardrobe":"v2"}';

const FILE_A: RemoteFileRef = {
  id: "drive-file-a",
  name: "Lesswear wardrobe.json",
  modifiedTime: "2026-12-01T10:00:00.000Z",
};
const FILE_A_SAVED: RemoteFileRef = {
  ...FILE_A,
  modifiedTime: "2026-12-07T09:00:00.000Z",
};
const FILE_A_SECOND: RemoteFileRef = {
  ...FILE_A,
  modifiedTime: "2026-12-07T11:00:00.000Z",
};
const FILE_A_REMOTE_CHANGED: RemoteFileRef = {
  ...FILE_A,
  modifiedTime: "2026-12-06T08:00:00.000Z",
};
const FILE_RECREATED: RemoteFileRef = {
  id: "drive-file-recreated",
  name: "Lesswear wardrobe.json",
  modifiedTime: "2026-12-07T12:00:00.000Z",
};
const FILE_OTHER: RemoteFileRef = {
  id: "drive-file-other",
  name: "Lesswear wardrobe.json",
  modifiedTime: "2026-12-05T08:00:00.000Z",
};

interface FakeProviderOptions {
  connectResult?: StorageResult<null>;
  restoreSession?: () => Promise<StorageResult<null>>;
  listResult?: StorageResult<readonly RemoteFileRef[]>;
  createResult?: StorageResult<RemoteFileRef>;
  saveResult?: StorageResult<RemoteFileRef>;
  loadResult?: StorageResult<string>;
}

function createFakeProvider(
  options: FakeProviderOptions = {},
): StorageProvider {
  return {
    id: "google-drive",
    label: "Google Drive",
    isConfigured: true,
    connect: vi.fn(
      async () => options.connectResult ?? { ok: true as const, value: null },
    ),
    ...(options.restoreSession !== undefined
      ? { restoreSession: vi.fn(options.restoreSession) }
      : {}),
    disconnect: vi.fn(),
    listFiles: vi.fn(
      async () =>
        options.listResult ?? {
          ok: true as const,
          value: [] as RemoteFileRef[],
        },
    ),
    createFile: vi.fn(
      async () =>
        options.createResult ?? { ok: true as const, value: FILE_A_SAVED },
    ),
    saveFile: vi.fn(
      async () =>
        options.saveResult ?? { ok: true as const, value: FILE_A_SECOND },
    ),
    loadFile: vi.fn(
      async () =>
        options.loadResult ?? { ok: true as const, value: START_JSON },
    ),
  };
}

interface HarnessHandles {
  importCalls: string[];
  appliedRaw: () => string | null;
  markMutated: () => Promise<void>;
  getSync: () => StorageSyncController | null;
}

interface HarnessShared {
  importCalls: string[];
  applied: { current: string | null };
  stateJsonRef: { current: string };
  setJsonRef: { current: ((next: string) => void) | null };
  syncRef: { current: StorageSyncController | null };
}

interface StorageSyncHarnessProps {
  provider: StorageProvider;
  importOutcome: "ok" | "invalid";
  handles: HarnessShared;
}

function StorageSyncHarness({
  provider,
  importOutcome,
  handles,
}: StorageSyncHarnessProps) {
  const [json, setJson] = useState(START_JSON);
  handles.stateJsonRef.current = json;
  handles.setJsonRef.current = setJson;
  const sync = useStorageSync({
    exportJson: () => handles.stateJsonRef.current,
    importJson: (raw: string): ValidationResult => {
      handles.importCalls.push(raw);
      if (importOutcome === "ok") {
        setJson(raw);
        handles.applied.current = raw;
        return { ok: true, state: {} as AppState };
      }
      return { ok: false, error: "Unsupported schemaVersion: 999" };
    },
    provider,
  });
  handles.syncRef.current = sync;
  return createElement(StorageSyncSection, {
    sync,
    onExportJson: () => handles.stateJsonRef.current,
  });
}

function renderHarness(options: {
  provider: StorageProvider;
  importOutcome: "ok" | "invalid";
}): HarnessHandles {
  const handles: HarnessShared = {
    importCalls: [],
    applied: { current: null },
    stateJsonRef: { current: START_JSON },
    setJsonRef: { current: null },
    syncRef: { current: null },
  };

  render(
    createElement(StorageSyncHarness, {
      provider: options.provider,
      importOutcome: options.importOutcome,
      handles,
    }),
  );

  return {
    importCalls: handles.importCalls,
    appliedRaw: () => handles.applied.current,
    getSync: () => handles.syncRef.current,
    markMutated: async () => {
      await act(async () => {
        handles.setJsonRef.current?.(MUTATED_JSON);
      });
    },
  };
}

function readSyncMetadata(): Record<string, unknown> | null {
  const raw = window.localStorage.getItem(SYNC_STORAGE_KEY);
  return raw === null ? null : (JSON.parse(raw) as Record<string, unknown>);
}

/** Connects via the section and waits for the connected-state controls. */
async function connectAndWait(): Promise<void> {
  fireEvent.click(screen.getByRole("button", { name: "Connect Google Drive" }));
  await screen.findByRole("button", { name: "Save to Drive" });
}

describe("useStorageSync + StorageSyncSection", () => {
  beforeEach(() => {
    window.localStorage.removeItem(SYNC_STORAGE_KEY);
  });

  afterEach(() => {
    cleanup();
    window.localStorage.removeItem(SYNC_STORAGE_KEY);
    vi.restoreAllMocks();
  });

  it("connects from a user gesture and renders the connected state", async () => {
    const provider = createFakeProvider();
    renderHarness({ provider, importOutcome: "ok" });

    await connectAndWait();

    expect(provider.connect).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Save to Drive" })).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Open from Drive" }),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Disconnect" })).toBeTruthy();
    // Connected with no remote copy yet: a save call-to-action, not "synced".
    expect(screen.getByText(/No wardrobe copy in Drive yet/)).toBeTruthy();
  });

  it("save creates a Drive file, persists fileRef metadata to lesswear:sync, and updates it on a second save", async () => {
    const provider = createFakeProvider({
      listResult: { ok: true, value: [FILE_A_SAVED] },
    });
    renderHarness({ provider, importOutcome: "ok" });

    await connectAndWait();

    fireEvent.click(screen.getByRole("button", { name: "Save to Drive" }));
    await waitFor(() => expect(provider.createFile).toHaveBeenCalledTimes(1));
    expect(provider.createFile).toHaveBeenCalledWith(
      DEFAULT_FILE_NAME,
      START_JSON,
    );

    const firstMetadata = readSyncMetadata();
    expect(firstMetadata).not.toBeNull();
    expect(firstMetadata?.providerId).toBe("google-drive");
    expect(firstMetadata?.syncSchemaVersion).toBe(SYNC_SCHEMA_VERSION);
    expect(firstMetadata?.fileRef).toEqual(FILE_A_SAVED);

    // Second save refreshes the remote list, finds no conflict, and overwrites.
    fireEvent.click(screen.getByRole("button", { name: "Save to Drive" }));
    await waitFor(() => expect(provider.saveFile).toHaveBeenCalledTimes(1));
    expect(provider.listFiles).toHaveBeenCalledTimes(1);
    expect(provider.saveFile).toHaveBeenCalledWith(FILE_A_SAVED, START_JSON);

    await waitFor(() => {
      expect(readSyncMetadata()?.fileRef).toEqual(FILE_A_SECOND);
    });
  });

  it("surfaces a confirm dialog before overwriting a Drive file that changed remotely", async () => {
    const provider = createFakeProvider({
      listResult: { ok: true, value: [FILE_A_REMOTE_CHANGED] },
    });
    renderHarness({ provider, importOutcome: "ok" });

    await connectAndWait();

    fireEvent.click(screen.getByRole("button", { name: "Save to Drive" }));
    await waitFor(() => expect(provider.createFile).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByRole("button", { name: "Save to Drive" }));
    await screen.findByText("Replace the copy in Drive?");
    expect(provider.saveFile).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Save anyway" }));
    await waitFor(() => expect(provider.saveFile).toHaveBeenCalledTimes(1));
    expect(provider.saveFile).toHaveBeenCalledWith(FILE_A_SAVED, START_JSON);
    expect(readSyncMetadata()?.fileRef).toEqual(FILE_A_SECOND);
  });

  it("open validates via importJson and surfaces invalid-file without dispatching", async () => {
    const provider = createFakeProvider({
      listResult: { ok: true, value: [FILE_A] },
      loadResult: { ok: true, value: "{corrupt" },
    });
    const handles = renderHarness({ provider, importOutcome: "invalid" });

    await connectAndWait();

    fireEvent.click(screen.getByRole("button", { name: "Open from Drive" }));
    const fileButton = (await screen.findByRole("button", {
      name: /Lesswear wardrobe\.json/,
    })) as HTMLButtonElement;
    // A never-backed-up wardrobe is an unknown local baseline: the
    // acknowledgment gates every remote-over-local open.
    expect(fileButton.disabled).toBe(true);
    fireEvent.click(
      screen.getByRole("checkbox", { name: /opening replaces the wardrobe/i }),
    );
    expect(fileButton.disabled).toBe(false);
    fireEvent.click(fileButton);

    await screen.findByText(/isn't a valid Lesswear wardrobe backup/);
    expect(provider.loadFile).toHaveBeenCalledWith(FILE_A);
    expect(handles.importCalls).toEqual(["{corrupt"]);
    expect(handles.appliedRaw()).toBeNull();
    expect(readSyncMetadata()?.fileRef).toBeUndefined();
  });

  it("gates remote-over-local opens behind a backup download and acknowledgment", async () => {
    const createObjectUrlSpy = vi
      .spyOn(URL, "createObjectURL")
      .mockReturnValue("blob:backup");
    const revokeObjectUrlSpy = vi
      .spyOn(URL, "revokeObjectURL")
      .mockImplementation(() => {});
    const provider = createFakeProvider({
      listResult: { ok: true, value: [FILE_A] },
      loadResult: { ok: true, value: MUTATED_JSON },
    });
    const handles = renderHarness({ provider, importOutcome: "ok" });

    await connectAndWait();

    fireEvent.click(screen.getByRole("button", { name: "Save to Drive" }));
    await waitFor(() => expect(provider.createFile).toHaveBeenCalledTimes(1));

    await handles.markMutated();
    expect(screen.getByText(/aren't saved to/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Open from Drive" }));
    const fileButton = (await screen.findByRole("button", {
      name: /Lesswear wardrobe\.json/,
    })) as HTMLButtonElement;
    expect(fileButton.className).toContain("min-h-11");
    expect(fileButton.disabled).toBe(true);

    const ackCheckbox = screen.getByRole("checkbox", {
      name: /opening replaces the wardrobe/i,
    }) as HTMLInputElement;
    expect(ackCheckbox.checked).toBe(false);

    fireEvent.click(
      screen.getByRole("button", { name: /Download backup JSON/ }),
    );
    expect(createObjectUrlSpy).toHaveBeenCalledTimes(1);
    expect(
      screen.getByRole("button", { name: /Backup download requested/ }),
    ).toBeTruthy();

    fireEvent.click(ackCheckbox);
    expect(ackCheckbox.checked).toBe(true);
    expect(fileButton.disabled).toBe(false);

    fireEvent.click(fileButton);
    await waitFor(() => {
      expect(handles.importCalls).toEqual([MUTATED_JSON]);
    });
    expect(handles.appliedRaw()).toBe(MUTATED_JSON);
    expect(revokeObjectUrlSpy).toHaveBeenCalled();
  });

  it("blocks provider calls while offline and surfaces the offline status", async () => {
    vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(false);
    const provider = createFakeProvider();
    renderHarness({ provider, importOutcome: "ok" });

    await screen.findByText(/You're offline/);
    expect(provider.connect).not.toHaveBeenCalled();

    const connectButton = screen.getByRole("button", {
      name: "Connect Google Drive",
    }) as HTMLButtonElement;
    expect(connectButton.disabled).toBe(true);

    fireEvent.click(connectButton);
    expect(provider.connect).not.toHaveBeenCalled();
  });

  it("never renders hex codes and keeps every button at least 44px tall", async () => {
    const provider = createFakeProvider({
      listResult: { ok: true, value: [FILE_A] },
    });
    renderHarness({ provider, importOutcome: "ok" });

    await connectAndWait();

    fireEvent.click(screen.getByRole("button", { name: "Open from Drive" }));
    await screen.findByRole("button", { name: /Lesswear wardrobe\.json/ });

    expect(document.body.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);

    const buttons = Array.from(document.body.querySelectorAll("button"));
    expect(buttons.length).toBeGreaterThan(3);
    for (const button of buttons) {
      expect(
        button.className,
        `button "${button.textContent}" is missing min-h-11`,
      ).toContain("min-h-11");
    }
  });

  it("does not import a remote file when the wardrobe changed while it was loading", async () => {
    const provider = createFakeProvider({
      listResult: { ok: true, value: [FILE_A] },
    });
    let resolveLoad: (result: StorageResult<string>) => void = () => {};
    provider.loadFile = vi.fn(
      () =>
        new Promise<StorageResult<string>>((resolve) => {
          resolveLoad = resolve;
        }),
    );
    const handles = renderHarness({ provider, importOutcome: "ok" });

    await connectAndWait();

    fireEvent.click(screen.getByRole("button", { name: "Open from Drive" }));
    const fileButton = (await screen.findByRole("button", {
      name: /Lesswear wardrobe\.json/,
    })) as HTMLButtonElement;
    fireEvent.click(
      screen.getByRole("checkbox", { name: /opening replaces the wardrobe/i }),
    );
    fireEvent.click(fileButton);

    // The wardrobe changes while the remote read is still in flight.
    await handles.markMutated();
    resolveLoad({ ok: true, value: MUTATED_JSON });

    await screen.findByText(/changed while the file was loading/);
    expect(handles.importCalls).toEqual([]);
    expect(handles.appliedRaw()).toBeNull();
  });

  it("offers reconnect after an auth error without clearing sync metadata", async () => {
    const provider = createFakeProvider({
      listResult: { ok: true, value: [FILE_A_SAVED] },
    });
    renderHarness({ provider, importOutcome: "ok" });

    await connectAndWait();

    fireEvent.click(screen.getByRole("button", { name: "Save to Drive" }));
    await waitFor(() => expect(provider.createFile).toHaveBeenCalledTimes(1));
    expect(readSyncMetadata()?.fileRef).toEqual(FILE_A_SAVED);

    // The token expires: the provider starts returning auth errors.
    provider.listFiles = vi.fn(
      async () =>
        ({
          ok: false,
          error: {
            kind: "auth",
            message: "Your Google Drive session has expired.",
          },
        }) as StorageResult<readonly RemoteFileRef[]>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Save to Drive" }));
    await screen.findByText("Your Google Drive session has expired.");

    // Connect is available again and the linked file metadata survives, so
    // reconnecting keeps updating the same Drive file.
    expect(
      screen.getByRole("button", { name: "Connect Google Drive" }),
    ).toBeTruthy();
    expect(readSyncMetadata()?.fileRef).toEqual(FILE_A_SAVED);
  });

  it("creates a fresh Drive file when the linked remote file is missing from the list", async () => {
    const provider = createFakeProvider({
      listResult: { ok: true, value: [FILE_A_SAVED] },
    });
    renderHarness({ provider, importOutcome: "ok" });

    await connectAndWait();
    fireEvent.click(screen.getByRole("button", { name: "Save to Drive" }));
    await waitFor(() => expect(provider.createFile).toHaveBeenCalledTimes(1));

    // The linked file disappears from Drive (deleted or in the trash).
    provider.listFiles = vi.fn(async () => ({
      ok: true as const,
      value: [] as RemoteFileRef[],
    }));

    fireEvent.click(screen.getByRole("button", { name: "Save to Drive" }));
    await waitFor(() => expect(provider.createFile).toHaveBeenCalledTimes(2));

    // Never PATCH a file the list didn't return.
    expect(provider.saveFile).not.toHaveBeenCalled();
    expect(readSyncMetadata()?.fileRef).toEqual(FILE_A_SAVED);
  });

  it("adds a freshly created file to the remote list without an extra refresh", async () => {
    const provider = createFakeProvider({
      listResult: { ok: true, value: [FILE_A_SAVED] },
    });
    const handles = renderHarness({ provider, importOutcome: "ok" });

    await connectAndWait();
    fireEvent.click(screen.getByRole("button", { name: "Save to Drive" }));
    await waitFor(() => expect(provider.createFile).toHaveBeenCalledTimes(1));

    // The linked file disappears from Drive (deleted or in the trash), so
    // the next save takes the recreation branch and creates a new file id.
    provider.listFiles = vi.fn(async () => ({
      ok: true as const,
      value: [FILE_OTHER],
    }));
    provider.createFile = vi.fn(async () => ({
      ok: true as const,
      value: FILE_RECREATED,
    }));

    fireEvent.click(screen.getByRole("button", { name: "Save to Drive" }));
    await waitFor(() => expect(provider.createFile).toHaveBeenCalledTimes(1));

    // The freshly created file is upserted into the list, whose only refresh
    // was the pre-save check — no extra refresh needed to see it.
    expect(handles.getSync()?.remoteFiles).toEqual([
      FILE_OTHER,
      FILE_RECREATED,
    ]);
    expect(provider.listFiles).toHaveBeenCalledTimes(1);
  });

  it("captures the imported snapshot even when the metadata write fails", async () => {
    const provider = createFakeProvider({
      listResult: { ok: true, value: [FILE_A] },
      loadResult: { ok: true, value: MUTATED_JSON },
    });
    const handles = renderHarness({ provider, importOutcome: "ok" });
    const setItemSpy = vi
      .spyOn(Storage.prototype, "setItem")
      .mockImplementation(function failingSetItem(
        this: Storage,
        key: string,
        value: string,
      ) {
        if (key === SYNC_STORAGE_KEY) {
          throw new Error("quota exceeded");
        }
        Storage.prototype.setItem.call(this, key, value);
      });

    await connectAndWait();

    fireEvent.click(screen.getByRole("button", { name: "Open from Drive" }));
    const fileButton = await screen.findByRole("button", {
      name: /Lesswear wardrobe\.json/,
    });
    fireEvent.click(
      screen.getByRole("checkbox", { name: /opening replaces the wardrobe/i }),
    );
    fireEvent.click(fileButton);

    await screen.findByText(/Failed to save sync metadata/);
    expect(handles.appliedRaw()).toBe(MUTATED_JSON);

    // The import already succeeded, so the controller must track the opened
    // file identity even though persistence failed — otherwise the next save
    // would overwrite the previously linked file without a conflict check.
    expect(handles.getSync()?.metadata?.fileRef).toEqual(FILE_A);

    // The imported state is snapshotted too: the controller reports a clean,
    // linked state rather than local-ahead.
    expect(handles.getSync()?.syncStatus).toBe("synced");
    setItemSpy.mockRestore();
  });

  it("keeps the successful save's file identity when the metadata write fails", async () => {
    const provider = createFakeProvider({
      listResult: { ok: true, value: [FILE_A_SAVED] },
    });
    const handles = renderHarness({ provider, importOutcome: "ok" });
    let failMetadataWrites = true;
    const setItemSpy = vi
      .spyOn(Storage.prototype, "setItem")
      .mockImplementation(function flakySetItem(
        this: Storage,
        key: string,
        value: string,
      ) {
        if (key === SYNC_STORAGE_KEY && failMetadataWrites) {
          throw new Error("quota exceeded");
        }
        Storage.prototype.setItem.call(this, key, value);
      });

    await connectAndWait();

    fireEvent.click(screen.getByRole("button", { name: "Save to Drive" }));
    await screen.findByText(/Failed to save sync metadata/);

    // The remote create succeeded, so the controller tracks the new file
    // identity even though persistence failed...
    expect(provider.createFile).toHaveBeenCalledTimes(1);
    expect(handles.getSync()?.metadata?.fileRef).toEqual(FILE_A_SAVED);

    // ...and a retry updates the same file instead of creating a second copy.
    failMetadataWrites = false;
    fireEvent.click(screen.getByRole("button", { name: "Save to Drive" }));
    await waitFor(() => expect(provider.saveFile).toHaveBeenCalledTimes(1));
    expect(provider.createFile).toHaveBeenCalledTimes(1);
    expect(provider.saveFile).toHaveBeenCalledWith(FILE_A_SAVED, START_JSON);
    setItemSpy.mockRestore();
  });

  it("reports local-ahead after a reload when metadata exists but no snapshot has been captured", async () => {
    // Simulate a prior session: metadata persisted, the dirty-tracking
    // snapshot only ever lived in memory.
    window.localStorage.setItem(
      SYNC_STORAGE_KEY,
      JSON.stringify({
        syncSchemaVersion: SYNC_SCHEMA_VERSION,
        providerId: "google-drive",
        fileRef: FILE_A_SAVED,
      }),
    );
    const provider = createFakeProvider({
      listResult: { ok: true, value: [FILE_A_SAVED] },
    });
    renderHarness({ provider, importOutcome: "ok" });

    await connectAndWait();

    expect(screen.getByText(/aren't saved to/)).toBeTruthy();
  });

  it("silently restores a session on mount when a file is linked and online", async () => {
    window.localStorage.setItem(
      SYNC_STORAGE_KEY,
      JSON.stringify({
        syncSchemaVersion: SYNC_SCHEMA_VERSION,
        providerId: "google-drive",
        fileRef: FILE_A_SAVED,
      }),
    );
    const provider = createFakeProvider({
      restoreSession: async () => ({ ok: true, value: null }),
    });
    const handles = renderHarness({ provider, importOutcome: "ok" });

    await screen.findByRole("button", { name: "Save to Drive" });
    expect(provider.restoreSession).toHaveBeenCalledTimes(1);
    expect(handles.getSync()?.connection).toBe("connected");
    expect(handles.getSync()?.error).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("stays idle without an error banner when silent restoreSession fails on mount", async () => {
    window.localStorage.setItem(
      SYNC_STORAGE_KEY,
      JSON.stringify({
        syncSchemaVersion: SYNC_SCHEMA_VERSION,
        providerId: "google-drive",
        fileRef: FILE_A_SAVED,
      }),
    );
    const provider = createFakeProvider({
      restoreSession: async () => ({
        ok: false,
        error: { kind: "auth", message: "Refresh session expired." },
      }),
    });
    const handles = renderHarness({ provider, importOutcome: "ok" });

    await waitFor(() =>
      expect(provider.restoreSession).toHaveBeenCalledTimes(1),
    );
    expect(handles.getSync()?.connection).toBe("idle");
    expect(handles.getSync()?.error).toBeNull();
    expect(
      screen.getByRole("button", { name: "Connect Google Drive" }),
    ).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("does not call restoreSession on mount when no file is linked or while offline", () => {
    const restoreNoFile = vi.fn(async () => ({
      ok: true as const,
      value: null,
    }));
    renderHarness({
      provider: createFakeProvider({ restoreSession: restoreNoFile }),
      importOutcome: "ok",
    });
    expect(restoreNoFile).not.toHaveBeenCalled();

    cleanup();

    window.localStorage.setItem(
      SYNC_STORAGE_KEY,
      JSON.stringify({
        syncSchemaVersion: SYNC_SCHEMA_VERSION,
        providerId: "google-drive",
        fileRef: FILE_A_SAVED,
      }),
    );
    vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(false);
    const restoreOffline = vi.fn(async () => ({
      ok: true as const,
      value: null,
    }));
    renderHarness({
      provider: createFakeProvider({ restoreSession: restoreOffline }),
      importOutcome: "ok",
    });
    expect(restoreOffline).not.toHaveBeenCalled();
  });

  it("ignores a late restoreSession() success if disconnect() ran while restore was in flight", async () => {
    window.localStorage.setItem(
      SYNC_STORAGE_KEY,
      JSON.stringify({
        syncSchemaVersion: SYNC_SCHEMA_VERSION,
        providerId: "google-drive",
        fileRef: FILE_A_SAVED,
      }),
    );
    let resolveRestore: (res: StorageResult<null>) => void = () => {};
    const provider = createFakeProvider({
      restoreSession: () =>
        new Promise<StorageResult<null>>((resolve) => {
          resolveRestore = resolve;
        }),
    });
    const handles = renderHarness({ provider, importOutcome: "ok" });

    await waitFor(() =>
      expect(provider.restoreSession).toHaveBeenCalledTimes(1),
    );

    act(() => {
      handles.getSync()?.disconnect();
    });
    expect(provider.disconnect).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveRestore({ ok: true, value: null });
      await Promise.resolve();
    });

    expect(handles.getSync()?.connection).toBe("idle");
    expect(
      screen.getByRole("button", { name: "Connect Google Drive" }),
    ).toBeTruthy();
  });

  it("retries silent restoreSession when transitioning from offline startup to online", async () => {
    Object.defineProperty(window.navigator, "onLine", {
      configurable: true,
      value: false,
    });
    window.localStorage.setItem(
      SYNC_STORAGE_KEY,
      JSON.stringify({
        syncSchemaVersion: SYNC_SCHEMA_VERSION,
        providerId: "google-drive",
        fileRef: FILE_A_SAVED,
      }),
    );
    const restoreSession = vi.fn(async () => ({
      ok: true as const,
      value: null,
    }));
    const handles = renderHarness({
      provider: createFakeProvider({ restoreSession }),
      importOutcome: "ok",
    });

    expect(restoreSession).not.toHaveBeenCalled();

    Object.defineProperty(window.navigator, "onLine", {
      configurable: true,
      value: true,
    });
    act(() => {
      window.dispatchEvent(new Event("online"));
    });

    await waitFor(() => expect(restoreSession).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(handles.getSync()?.connection).toBe("connected"),
    );
  });

  it("clears obsolete auth errors on successful silent restore while preserving non-auth errors", async () => {
    window.localStorage.setItem(
      SYNC_STORAGE_KEY,
      JSON.stringify({
        syncSchemaVersion: SYNC_SCHEMA_VERSION,
        providerId: "google-drive",
        fileRef: FILE_A_SAVED,
      }),
    );
    Object.defineProperty(window.navigator, "onLine", {
      configurable: true,
      value: true,
    });
    const restoreSession = vi
      .fn<() => Promise<StorageResult<null>>>()
      .mockResolvedValueOnce({
        ok: false,
        error: { kind: "auth", message: "Refresh expired." },
      })
      .mockResolvedValueOnce({ ok: true, value: null });
    const connect = vi.fn(async () => ({
      ok: false as const,
      error: { kind: "auth" as const, message: "Sign-in cancelled." },
    }));
    const provider: StorageProvider = {
      ...createFakeProvider({ restoreSession }),
      connect,
    };
    const handles = renderHarness({ provider, importOutcome: "ok" });

    await waitFor(() => expect(restoreSession).toHaveBeenCalledTimes(1));

    await act(async () => {
      await handles.getSync()?.connect();
    });
    expect(handles.getSync()?.error?.kind).toBe("auth");

    // Transition offline -> online so silent restore retries and succeeds.
    Object.defineProperty(window.navigator, "onLine", {
      configurable: true,
      value: false,
    });
    act(() => {
      window.dispatchEvent(new Event("offline"));
    });
    Object.defineProperty(window.navigator, "onLine", {
      configurable: true,
      value: true,
    });
    act(() => {
      window.dispatchEvent(new Event("online"));
    });

    await waitFor(() =>
      expect(handles.getSync()?.connection).toBe("connected"),
    );
    expect(handles.getSync()?.error).toBeNull();
  });
});
