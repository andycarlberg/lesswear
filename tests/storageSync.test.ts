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
import { useWardrobeStore } from "../src/hooks/useWardrobeStore";
import {
  readResetGeneration,
  writeNextResetGeneration,
} from "../src/lib/resetGeneration";
import {
  createDefaultState,
  exportStateJson,
  importStateJson,
  RESET_GENERATION_KEY,
  STORAGE_KEY,
  type ValidationResult,
} from "../src/lib/storage";
import { DEFAULT_FILE_NAME } from "../src/lib/storageProviders";
import {
  AUTO_PULL_MIN_INTERVAL_MS,
  AUTO_SYNC_DEBOUNCE_MS,
  AUTO_SYNC_OPERATION_TIMEOUT_MS,
} from "../src/lib/syncEngine";
import { SYNC_STORAGE_KEY } from "../src/lib/syncSettings";
import type {
  RemoteFileRef,
  StorageProvider,
  StorageResult,
} from "../src/types/storage";
import { SYNC_SCHEMA_VERSION } from "../src/types/storage";
import {
  type AppState,
  SCHEMA_VERSION,
  type WardrobeItem,
} from "../src/types/wardrobe";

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
  markMutated: (nextJson?: string) => Promise<void>;
  getSync: () => StorageSyncController | null;
  unmount: () => void;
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
  initialJson: string;
  persistenceBlocked?: boolean | undefined;
  handles: HarnessShared;
}

function StorageSyncHarness({
  provider,
  importOutcome,
  initialJson,
  persistenceBlocked,
  handles,
}: StorageSyncHarnessProps) {
  const [json, setJson] = useState(initialJson);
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
    ...(persistenceBlocked !== undefined ? { persistenceBlocked } : {}),
    provider,
  });
  handles.syncRef.current = sync;
  return createElement(StorageSyncSection, {
    sync,
    onExportJson: () => handles.stateJsonRef.current,
  });
}

interface BlockedHarnessRefs {
  storeRef: { current: ReturnType<typeof useWardrobeStore> | null };
  syncRef: { current: StorageSyncController | null };
}

function BlockedStoreSyncHarness({
  provider,
  refs,
  onAfterImport,
}: {
  provider: StorageProvider;
  refs: BlockedHarnessRefs;
  onAfterImport?:
    | ((store: ReturnType<typeof useWardrobeStore>) => void)
    | undefined;
}) {
  const store = useWardrobeStore();
  const sync = useStorageSync({
    exportJson: store.exportJson,
    importJson: (raw, options) => {
      const result = store.importJson(raw, options);
      if (result.ok) {
        onAfterImport?.(store);
      }
      return result;
    },
    persistenceBlocked: store.persistenceBlocked,
    provider,
  });
  refs.storeRef.current = store;
  refs.syncRef.current = sync;
  return createElement(StorageSyncSection, {
    sync,
    onExportJson: store.exportJson,
  });
}

function renderHarness(options: {
  provider: StorageProvider;
  importOutcome: "ok" | "invalid";
  initialJson?: string;
  persistenceBlocked?: boolean;
}): HarnessHandles {
  const initialJson = options.initialJson ?? START_JSON;
  const handles: HarnessShared = {
    importCalls: [],
    applied: { current: null },
    stateJsonRef: { current: initialJson },
    setJsonRef: { current: null },
    syncRef: { current: null },
  };

  const rendered = render(
    createElement(StorageSyncHarness, {
      provider: options.provider,
      importOutcome: options.importOutcome,
      initialJson,
      persistenceBlocked: options.persistenceBlocked,
      handles,
    }),
  );

  return {
    importCalls: handles.importCalls,
    appliedRaw: () => handles.applied.current,
    getSync: () => handles.syncRef.current,
    unmount: rendered.unmount,
    markMutated: async (nextJson = MUTATED_JSON) => {
      await act(async () => {
        handles.setJsonRef.current?.(nextJson);
      });
    },
  };
}

function makeTestItem(
  id: string,
  title: string,
  updatedAt: number,
): WardrobeItem {
  return {
    id,
    title,
    category: "Base Tops",
    garmentType: "crewneck-tee",
    colorName: "Navy",
    colorHex: "#1E2F46",
    season: "Year-Round",
    status: "Need",
    notes: "",
    updatedAt,
  };
}

function makeValidStateJson(items: WardrobeItem[]): string {
  const base = createDefaultState("mid-cool");
  return exportStateJson({
    ...base,
    seeded: true,
    items,
  });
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
    window.localStorage.removeItem(RESET_GENERATION_KEY);
  });

  afterEach(() => {
    vi.useRealTimers();
    cleanup();
    window.localStorage.removeItem(SYNC_STORAGE_KEY);
    window.localStorage.removeItem(RESET_GENERATION_KEY);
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

  it("merges local and remote edits deterministically on remote-ahead save without an overwrite dialog", async () => {
    const localJson = makeValidStateJson([
      makeTestItem("local-item", "Local Navy Tee", 100),
    ]);
    const remoteJson = makeValidStateJson([
      makeTestItem("remote-item", "Remote White Tee", 200),
    ]);
    const provider = createFakeProvider({
      listResult: { ok: true, value: [FILE_A_REMOTE_CHANGED] },
      loadResult: { ok: true, value: remoteJson },
    });
    const handles = renderHarness({
      provider,
      importOutcome: "ok",
      initialJson: localJson,
    });

    await connectAndWait();

    fireEvent.click(screen.getByRole("button", { name: "Save to Drive" }));
    await waitFor(() => expect(provider.createFile).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByRole("button", { name: "Save to Drive" }));
    await waitFor(() => expect(provider.saveFile).toHaveBeenCalledTimes(1));

    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(provider.loadFile).toHaveBeenCalledWith(FILE_A_REMOTE_CHANGED);
    const [savedRef, savedJson] = (
      provider.saveFile as ReturnType<typeof vi.fn>
    ).mock.calls[0] as [RemoteFileRef, string];
    expect(savedRef).toEqual(FILE_A_REMOTE_CHANGED);

    const parsedSaved = importStateJson(savedJson);
    expect(parsedSaved.ok).toBe(true);
    if (!parsedSaved.ok) return;
    expect(parsedSaved.state.items.map((item) => item.id)).toEqual([
      "local-item",
      "remote-item",
    ]);

    await waitFor(() => expect(handles.appliedRaw()).toBe(savedJson));
    expect(readSyncMetadata()?.fileRef).toEqual(FILE_A_SECOND);
    expect(handles.getSync()?.localDirty).toBe(false);
    expect(handles.getSync()?.syncStatus).toBe("synced");
  });

  it("aborts remote-ahead save without clobbering local or remote when the remote file has an unsupported schema", async () => {
    const localJson = makeValidStateJson([
      makeTestItem("local-item", "Local Navy Tee", 100),
    ]);
    const futureSchemaJson = JSON.stringify({
      ...JSON.parse(localJson),
      schemaVersion: SCHEMA_VERSION + 1,
    });
    const provider = createFakeProvider({
      listResult: { ok: true, value: [FILE_A_REMOTE_CHANGED] },
      loadResult: { ok: true, value: futureSchemaJson },
    });
    const handles = renderHarness({
      provider,
      importOutcome: "ok",
      initialJson: localJson,
    });

    await connectAndWait();

    fireEvent.click(screen.getByRole("button", { name: "Save to Drive" }));
    await waitFor(() => expect(provider.createFile).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByRole("button", { name: "Save to Drive" }));
    await screen.findByText(/isn't a valid Lesswear wardrobe backup/);

    expect(handles.getSync()?.error?.kind).toBe("invalid-file");
    expect(provider.saveFile).not.toHaveBeenCalled();
    expect(handles.appliedRaw()).toBeNull();
    expect(readSyncMetadata()?.fileRef).toEqual(FILE_A_SAVED);
  });

  it("preserves an in-flight local edit during remote-ahead save and keeps localDirty true", async () => {
    const localJson = makeValidStateJson([
      makeTestItem("local-item", "Local Navy Tee", 100),
    ]);
    const inFlightLocalJson = makeValidStateJson([
      makeTestItem("local-item", "Local Navy Tee", 100),
      makeTestItem("inflight-item", "In-Flight Oxford", 300),
    ]);
    const remoteJson = makeValidStateJson([
      makeTestItem("remote-item", "Remote White Tee", 200),
    ]);
    let resolveSave: (result: StorageResult<RemoteFileRef>) => void = () => {};
    const provider = createFakeProvider({
      listResult: { ok: true, value: [FILE_A_REMOTE_CHANGED] },
      loadResult: { ok: true, value: remoteJson },
    });
    provider.saveFile = vi.fn(
      () =>
        new Promise<StorageResult<RemoteFileRef>>((resolve) => {
          resolveSave = resolve;
        }),
    );
    const handles = renderHarness({
      provider,
      importOutcome: "ok",
      initialJson: localJson,
    });

    await connectAndWait();

    fireEvent.click(screen.getByRole("button", { name: "Save to Drive" }));
    await waitFor(() => expect(provider.createFile).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByRole("button", { name: "Save to Drive" }));
    await waitFor(() => expect(provider.saveFile).toHaveBeenCalledTimes(1));

    // User edits the local wardrobe while saveFile is in flight.
    await handles.markMutated(inFlightLocalJson);
    await act(async () => {
      resolveSave({ ok: true, value: FILE_A_SECOND });
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(readSyncMetadata()?.fileRef).toEqual(FILE_A_SECOND);
    });

    const [, savedJson] = (provider.saveFile as ReturnType<typeof vi.fn>).mock
      .calls[0] as [RemoteFileRef, string];
    const parsedSaved = importStateJson(savedJson);
    expect(parsedSaved.ok).toBe(true);
    if (parsedSaved.ok) {
      expect(parsedSaved.state.items.map((item) => item.id)).toEqual([
        "local-item",
        "remote-item",
      ]);
    }

    const appliedRaw = handles.appliedRaw();
    expect(appliedRaw).not.toBeNull();
    const parsedApplied = importStateJson(appliedRaw ?? "");
    expect(parsedApplied.ok).toBe(true);
    if (parsedApplied.ok) {
      expect(parsedApplied.state.items.map((item) => item.id)).toEqual([
        "inflight-item",
        "local-item",
        "remote-item",
      ]);
    }

    expect(handles.getSync()?.localDirty).toBe(true);
    expect(handles.getSync()?.syncStatus).toBe("local-ahead");
  });

  it("preserves an in-flight local edit with a lagging clock over a future-dated remote item during merge save", async () => {
    const localJson = makeValidStateJson([
      makeTestItem("shared-item", "Local V1", 100),
    ]);
    const inFlightLocalJson = makeValidStateJson([
      makeTestItem("shared-item", "Local In-Flight Edit", 200),
    ]);
    const remoteJson = makeValidStateJson([
      makeTestItem("shared-item", "Remote Future Edit", 1000),
    ]);
    let resolveSave: (result: StorageResult<RemoteFileRef>) => void = () => {};
    const provider = createFakeProvider({
      listResult: { ok: true, value: [FILE_A_REMOTE_CHANGED] },
      loadResult: { ok: true, value: remoteJson },
    });
    const handles = renderHarness({
      provider,
      importOutcome: "ok",
      initialJson: localJson,
    });

    await connectAndWait();

    fireEvent.click(screen.getByRole("button", { name: "Save to Drive" }));
    await waitFor(() => expect(provider.createFile).toHaveBeenCalledTimes(1));

    provider.saveFile = vi.fn(
      () =>
        new Promise<StorageResult<RemoteFileRef>>((resolve) => {
          resolveSave = resolve;
        }),
    );

    fireEvent.click(screen.getByRole("button", { name: "Save to Drive" }));
    await waitFor(() => expect(provider.saveFile).toHaveBeenCalledTimes(1));

    // User edits the same item while saveFile is in flight; local clock is 200 < remote 1000.
    await handles.markMutated(inFlightLocalJson);
    await act(async () => {
      resolveSave({ ok: true, value: FILE_A_SECOND });
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(readSyncMetadata()?.fileRef).toEqual(FILE_A_SECOND);
    });

    const parsedApplied = importStateJson(handles.appliedRaw() ?? "");
    expect(parsedApplied.ok).toBe(true);
    if (parsedApplied.ok) {
      expect(parsedApplied.state.items).toHaveLength(1);
      expect(parsedApplied.state.items[0]?.title).toBe("Local In-Flight Edit");
      expect(parsedApplied.state.items[0]?.updatedAt).toBe(1001);
    }
    expect(handles.getSync()?.localDirty).toBe(true);
    expect(handles.getSync()?.syncStatus).toBe("local-ahead");
  });

  it("keeps persistenceBlocked active and preserves localStorage during automatic merge-imports, while acknowledged Open clears it", async () => {
    const corruptLocal = "{corrupt-wardrobe-json";
    window.localStorage.setItem(STORAGE_KEY, corruptLocal);
    window.localStorage.setItem(
      SYNC_STORAGE_KEY,
      JSON.stringify({
        syncSchemaVersion: SYNC_SCHEMA_VERSION,
        providerId: "google-drive",
        fileRef: FILE_A_SAVED,
      }),
    );

    const remoteJson = makeValidStateJson([
      makeTestItem("remote-item", "Remote White Tee", 500),
    ]);
    const provider = createFakeProvider({
      listResult: { ok: true, value: [FILE_A_REMOTE_CHANGED] },
      loadResult: { ok: true, value: remoteJson },
    });

    const refs: BlockedHarnessRefs = {
      storeRef: { current: null },
      syncRef: { current: null },
    };

    render(createElement(BlockedStoreSyncHarness, { provider, refs }));
    expect(refs.storeRef.current?.persistenceBlocked).toBe(true);

    await connectAndWait();

    // Automatic merge-import during Save to Drive updates in-memory state
    // without clearing persistenceBlocked or overwriting preserved localStorage.
    fireEvent.click(screen.getByRole("button", { name: "Save to Drive" }));
    await waitFor(() => expect(provider.saveFile).toHaveBeenCalledTimes(1));

    expect(refs.storeRef.current?.persistenceBlocked).toBe(true);
    expect(refs.storeRef.current?.storageError).not.toBeNull();
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(corruptLocal);
    expect(
      refs.storeRef.current?.state.items.some(
        (item) => item.id === "remote-item",
      ),
    ).toBe(true);

    // Explicitly acknowledged Open from Drive resolves the block and persists.
    fireEvent.click(screen.getByRole("button", { name: "Open from Drive" }));
    const fileButton = await screen.findByRole("button", {
      name: /Lesswear wardrobe\.json/,
    });
    fireEvent.click(
      screen.getByRole("checkbox", { name: /opening replaces the wardrobe/i }),
    );
    fireEvent.click(fileButton);

    await waitFor(() => {
      expect(refs.storeRef.current?.persistenceBlocked).toBe(false);
    });
    expect(refs.storeRef.current?.storageError).toBeNull();
    expect(refs.syncRef.current?.syncStatus).toBe("synced");
    expect(window.localStorage.getItem(STORAGE_KEY)).not.toBe(corruptLocal);
    window.localStorage.removeItem(STORAGE_KEY);
  });

  it("skips applying a pending conflict-merge save result and leaves localDirty true when resetAllData advances the generation", async () => {
    const localJson = makeValidStateJson([
      makeTestItem("local-item", "Local Navy Tee", 100),
    ]);
    const remoteJson = makeValidStateJson([
      makeTestItem("remote-item", "Remote White Tee", 200),
    ]);
    const emptyResetJson = exportStateJson(createDefaultState("mid-cool"));
    let resolveSave: (result: StorageResult<RemoteFileRef>) => void = () => {};
    const provider = createFakeProvider({
      listResult: { ok: true, value: [FILE_A_REMOTE_CHANGED] },
      loadResult: { ok: true, value: remoteJson },
    });
    const handles = renderHarness({
      provider,
      importOutcome: "ok",
      initialJson: localJson,
    });

    await connectAndWait();

    fireEvent.click(screen.getByRole("button", { name: "Save to Drive" }));
    await waitFor(() => expect(provider.createFile).toHaveBeenCalledTimes(1));

    // Switch saveFile to deferred only for the conflict save.
    provider.saveFile = vi.fn(
      () =>
        new Promise<StorageResult<RemoteFileRef>>((resolve) => {
          resolveSave = resolve;
        }),
    );

    fireEvent.click(screen.getByRole("button", { name: "Save to Drive" }));
    await waitFor(() => expect(provider.saveFile).toHaveBeenCalledTimes(1));

    // Simulate a destructive reset completing while saveFile is in flight:
    // resetAllData advances the reset generation, clears localStorage, and resets state.
    writeNextResetGeneration();
    expect(readResetGeneration()).not.toBeNull();
    window.localStorage.removeItem(SYNC_STORAGE_KEY);
    await handles.markMutated(emptyResetJson);

    await act(async () => {
      resolveSave({ ok: true, value: FILE_A_SECOND });
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(handles.getSync()?.busyAction).toBe("none");
    });

    // Neither local import path may run after reset, metadata stays cleared, and localDirty stays true.
    expect(handles.importCalls).toEqual([]);
    expect(handles.appliedRaw()).toBeNull();
    expect(readSyncMetadata()).toBeNull();
    expect(handles.getSync()?.localDirty).toBe(true);
  });

  it("re-loads and merges when remote changes while loadFile is in flight during conflict merge, and aborts if remote keeps changing", async () => {
    const localJson = makeValidStateJson([
      makeTestItem("local-item", "Local Navy Tee", 100),
    ]);
    const remoteJsonT1 = makeValidStateJson([
      makeTestItem("remote-t1", "Remote T1 Tee", 200),
    ]);
    const remoteJsonT2 = makeValidStateJson([
      makeTestItem("remote-t1", "Remote T1 Tee", 200),
      makeTestItem("remote-t2", "Remote T2 Oxford", 300),
    ]);
    const fileT2: RemoteFileRef = {
      ...FILE_A,
      modifiedTime: "2026-12-06T09:00:00.000Z",
    };

    const provider = createFakeProvider({
      listResult: { ok: true, value: [FILE_A_SAVED] },
    });
    const handles = renderHarness({
      provider,
      importOutcome: "ok",
      initialJson: localJson,
    });

    await connectAndWait();

    fireEvent.click(screen.getByRole("button", { name: "Save to Drive" }));
    await waitFor(() => expect(provider.createFile).toHaveBeenCalledTimes(1));

    // Initial list sees T1; after loadFile(T1) finishes, recheck sees T2; after loadFile(T2), recheck confirms T2.
    provider.listFiles = vi
      .fn<() => Promise<StorageResult<readonly RemoteFileRef[]>>>()
      .mockResolvedValueOnce({ ok: true, value: [FILE_A_REMOTE_CHANGED] })
      .mockResolvedValueOnce({ ok: true, value: [fileT2] })
      .mockResolvedValueOnce({ ok: true, value: [fileT2] });
    provider.loadFile = vi
      .fn<(ref: RemoteFileRef) => Promise<StorageResult<string>>>()
      .mockResolvedValueOnce({ ok: true, value: remoteJsonT1 })
      .mockResolvedValueOnce({ ok: true, value: remoteJsonT2 });

    fireEvent.click(screen.getByRole("button", { name: "Save to Drive" }));
    await waitFor(() => expect(provider.saveFile).toHaveBeenCalledTimes(1));

    const [savedRef, savedJson] = (
      provider.saveFile as ReturnType<typeof vi.fn>
    ).mock.calls[0] as [RemoteFileRef, string];
    expect(savedRef).toEqual(fileT2);
    const parsedSaved = importStateJson(savedJson);
    expect(parsedSaved.ok).toBe(true);
    if (parsedSaved.ok) {
      expect(parsedSaved.state.items.map((item) => item.id)).toEqual([
        "local-item",
        "remote-t1",
        "remote-t2",
      ]);
    }
    expect(handles.appliedRaw()).toBe(savedJson);

    // If the remote file keeps advancing across every merge attempt, abort cleanly without overwriting.
    const fileT3: RemoteFileRef = {
      ...FILE_A,
      modifiedTime: "2026-12-06T10:00:00.000Z",
    };
    const fileT4: RemoteFileRef = {
      ...FILE_A,
      modifiedTime: "2026-12-06T11:00:00.000Z",
    };
    const fileT5: RemoteFileRef = {
      ...FILE_A,
      modifiedTime: "2026-12-06T12:00:00.000Z",
    };
    (provider.saveFile as ReturnType<typeof vi.fn>).mockClear();
    provider.listFiles = vi
      .fn<() => Promise<StorageResult<readonly RemoteFileRef[]>>>()
      .mockResolvedValueOnce({ ok: true, value: [fileT3] })
      .mockResolvedValueOnce({ ok: true, value: [fileT4] })
      .mockResolvedValueOnce({ ok: true, value: [fileT5] });
    provider.loadFile = vi
      .fn<(ref: RemoteFileRef) => Promise<StorageResult<string>>>()
      .mockResolvedValue({ ok: true, value: remoteJsonT2 });

    fireEvent.click(screen.getByRole("button", { name: "Save to Drive" }));
    await screen.findByText(/The copy in Drive changed while merging/);
    expect(provider.saveFile).not.toHaveBeenCalled();
  });

  it("keeps manual Open from Drive gated behind destructive-restore acknowledgment when remote-ahead", async () => {
    const remoteJson = makeValidStateJson([
      makeTestItem("remote-item", "Remote White Tee", 200),
    ]);
    const localJson = makeValidStateJson([
      makeTestItem("local-item", "Local Navy Tee", 100),
    ]);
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
      loadResult: { ok: true, value: localJson },
    });
    const handles = renderHarness({
      provider,
      importOutcome: "ok",
      initialJson: localJson,
    });

    await connectAndWait();
    await waitFor(() => expect(provider.loadFile).toHaveBeenCalledTimes(1));

    vi.mocked(provider.listFiles).mockResolvedValue({
      ok: true,
      value: [FILE_A_REMOTE_CHANGED],
    });
    vi.mocked(provider.loadFile).mockResolvedValue({
      ok: true,
      value: remoteJson,
    });

    await act(async () => {
      await handles.getSync()?.refreshStatus();
    });

    expect(handles.getSync()?.syncStatus).toBe("remote-ahead");
    expect(
      screen.getByText(/Save to Drive to merge both copies/i),
    ).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Open from Drive" }));
    const fileButton = (await screen.findByRole("button", {
      name: /Lesswear wardrobe\.json/,
    })) as HTMLButtonElement;
    expect(fileButton.disabled).toBe(true);
    expect(provider.loadFile).not.toHaveBeenCalledWith(FILE_A_REMOTE_CHANGED);

    fireEvent.click(
      screen.getByRole("checkbox", { name: /opening replaces the wardrobe/i }),
    );
    expect(fileButton.disabled).toBe(false);

    fireEvent.click(fileButton);
    await waitFor(() => expect(handles.appliedRaw()).toBe(remoteJson));
    expect(provider.loadFile).toHaveBeenCalledWith(FILE_A_REMOTE_CHANGED);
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
    expect(screen.getByText(/will sync to/)).toBeTruthy();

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

  it("reports local-ahead after a reload when metadata exists and local has unpushed edits", async () => {
    // Simulate a prior session: metadata persisted, the dirty-tracking
    // snapshot only ever lived in memory, and local has offline edits.
    const localJson = makeValidStateJson([
      makeTestItem("local-only", "Local Navy Tee", 300),
    ]);
    const remoteJson = makeValidStateJson([]);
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
      loadResult: { ok: true, value: remoteJson },
    });
    const handles = renderHarness({
      provider,
      importOutcome: "ok",
      initialJson: localJson,
    });

    await connectAndWait();
    await waitFor(() => expect(provider.loadFile).toHaveBeenCalledTimes(1));

    expect(handles.getSync()?.localDirty).toBe(true);
    expect(screen.getByText(/will sync to/)).toBeTruthy();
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

  it("retains pre-merge modifiedTime when local reconciliation fails after a remote-ahead save", async () => {
    const localJson = exportStateJson(createDefaultState("mid-cool"));
    const remoteJson = exportStateJson(createDefaultState("deep-warm"));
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
      loadResult: { ok: true, value: localJson },
      saveResult: { ok: true, value: FILE_A_SECOND },
    });
    const handles = renderHarness({
      provider,
      importOutcome: "invalid",
      initialJson: localJson,
    });

    await connectAndWait();
    await waitFor(() => expect(provider.loadFile).toHaveBeenCalledTimes(1));

    vi.mocked(provider.listFiles).mockResolvedValue({
      ok: true,
      value: [FILE_A_REMOTE_CHANGED],
    });
    vi.mocked(provider.loadFile).mockResolvedValue({
      ok: true,
      value: remoteJson,
    });
    vi.mocked(provider.loadFile).mockClear();

    await act(async () => {
      await handles.getSync()?.saveToProvider();
    });

    // saveFile succeeded, but importJson failed reconciliation: metadata must
    // keep FILE_A_SAVED.modifiedTime (not FILE_A_SECOND.modifiedTime) so the
    // next save still sees remoteAhead and merges rather than overwriting.
    expect(provider.saveFile).toHaveBeenCalledTimes(1);
    expect(handles.getSync()?.error?.kind).toBe("invalid-file");
    expect(readSyncMetadata()?.fileRef).toEqual({
      id: FILE_A_SECOND.id,
      name: FILE_A_SECOND.name,
      modifiedTime: FILE_A_SAVED.modifiedTime,
    });

    // Subsequent save must still trigger loadFile + merge.
    vi.mocked(provider.listFiles).mockResolvedValue({
      ok: true,
      value: [FILE_A_SECOND],
    });
    await act(async () => {
      await handles.getSync()?.saveToProvider();
    });
    expect(provider.loadFile).toHaveBeenCalledTimes(2);
  });

  it("captures the replay baseline before loadFile so edits made while loadFile is in flight are preserved", async () => {
    const baselineItem: WardrobeItem = {
      id: "shared-item",
      title: "Base Tee",
      category: "Base Tops",
      garmentType: "crewneck-tee",
      colorName: "Charcoal",
      colorHex: "#363B40",
      season: "Year-Round",
      status: "Need",
      notes: "initial",
      updatedAt: 100,
    };
    const remoteItem: WardrobeItem = {
      ...baselineItem,
      notes: "remote edit",
      updatedAt: 500,
    };
    const baselineState: AppState = {
      ...createDefaultState("mid-cool"),
      seeded: true,
      items: [baselineItem],
    };
    const remoteState: AppState = {
      ...createDefaultState("mid-cool"),
      seeded: true,
      items: [remoteItem],
    };
    const inFlightLocalState: AppState = {
      ...createDefaultState("mid-cool"),
      seeded: true,
      items: [
        { ...baselineItem, notes: "local during loadFile", updatedAt: 200 },
      ],
    };

    window.localStorage.setItem(
      SYNC_STORAGE_KEY,
      JSON.stringify({
        syncSchemaVersion: SYNC_SCHEMA_VERSION,
        providerId: "google-drive",
        fileRef: FILE_A_SAVED,
      }),
    );

    let resolveLoad!: (result: StorageResult<string>) => void;
    const loadPromise = new Promise<StorageResult<string>>((resolve) => {
      resolveLoad = resolve;
    });
    const baselineJson = exportStateJson(baselineState);
    const provider = createFakeProvider({
      listResult: { ok: true, value: [FILE_A_SAVED] },
      loadResult: { ok: true, value: baselineJson },
      saveResult: { ok: true, value: FILE_A_SECOND },
    });

    const handles = renderHarness({
      provider,
      importOutcome: "ok",
      initialJson: baselineJson,
    });

    await connectAndWait();
    await waitFor(() => expect(provider.loadFile).toHaveBeenCalledTimes(1));

    vi.mocked(provider.listFiles).mockResolvedValue({
      ok: true,
      value: [FILE_A_REMOTE_CHANGED],
    });
    vi.mocked(provider.loadFile).mockClear();
    vi.mocked(provider.loadFile).mockImplementationOnce(() => loadPromise);

    let savePromise!: Promise<void>;
    act(() => {
      savePromise = handles.getSync()?.saveToProvider() ?? Promise.resolve();
    });

    await waitFor(() => expect(provider.loadFile).toHaveBeenCalledTimes(1));
    await handles.markMutated(exportStateJson(inFlightLocalState));

    await act(async () => {
      resolveLoad({ ok: true, value: exportStateJson(remoteState) });
      await savePromise;
    });

    const finalParsed = importStateJson(handles.appliedRaw() ?? "");
    expect(finalParsed.ok).toBe(true);
    if (!finalParsed.ok) return;
    expect(finalParsed.state.items[0]?.notes).toBe("local during loadFile");
    expect(finalParsed.state.items[0]?.updatedAt).toBe(501);
  });

  it("retains pre-merge modifiedTime when persistenceBlocked prevents persisting the merged state", async () => {
    window.localStorage.setItem(STORAGE_KEY, "{corrupt json");
    window.localStorage.setItem(
      SYNC_STORAGE_KEY,
      JSON.stringify({
        syncSchemaVersion: SYNC_SCHEMA_VERSION,
        providerId: "google-drive",
        fileRef: FILE_A_SAVED,
      }),
    );

    const remoteItem: WardrobeItem = {
      id: "remote-only",
      title: "Navy Trousers",
      category: "Bottoms",
      garmentType: "trousers",
      colorName: "Navy",
      colorHex: "#1E2A3A",
      season: "Year-Round",
      status: "Owned",
      notes: "",
      updatedAt: 500,
    };
    const remoteState: AppState = {
      ...createDefaultState("mid-cool"),
      seeded: true,
      items: [remoteItem],
    };

    const provider = createFakeProvider({
      listResult: { ok: true, value: [FILE_A_REMOTE_CHANGED] },
      loadResult: { ok: true, value: exportStateJson(remoteState) },
      saveResult: { ok: true, value: FILE_A_SECOND },
    });

    const refs: BlockedHarnessRefs = {
      storeRef: { current: null },
      syncRef: { current: null },
    };
    render(createElement(BlockedStoreSyncHarness, { provider, refs }));
    await waitFor(() => expect(refs.syncRef.current?.isConfigured).toBe(true));

    await act(async () => {
      await refs.syncRef.current?.connect();
    });
    await act(async () => {
      await refs.syncRef.current?.saveToProvider();
    });

    expect(provider.saveFile).toHaveBeenCalledTimes(1);
    expect(refs.storeRef.current?.persistenceBlocked).toBe(true);
    expect(readSyncMetadata()?.fileRef).toEqual({
      id: FILE_A_SECOND.id,
      name: FILE_A_SECOND.name,
      modifiedTime: FILE_A_SAVED.modifiedTime,
    });
  });

  describe("Phase 3 automatic background sync", () => {
    it("coalesces rapid local edits into one debounced saveFile call after AUTO_SYNC_DEBOUNCE_MS", async () => {
      vi.useFakeTimers();
      const initialJson = makeValidStateJson([
        makeTestItem("item-1", "Navy Tee", 100),
      ]);
      const edit1 = makeValidStateJson([
        makeTestItem("item-1", "Navy Tee 1", 200),
      ]);
      const edit2 = makeValidStateJson([
        makeTestItem("item-1", "Navy Tee 2", 300),
      ]);
      const edit3 = makeValidStateJson([
        makeTestItem("item-1", "Navy Tee 3", 400),
      ]);

      const provider = createFakeProvider({
        listResult: { ok: true, value: [FILE_A_SAVED] },
        saveResult: { ok: true, value: FILE_A_SECOND },
      });
      const handles = renderHarness({
        provider,
        importOutcome: "ok",
        initialJson,
      });

      await act(async () => {
        await handles.getSync()?.connect();
      });
      await act(async () => {
        await handles.getSync()?.saveToProvider();
      });
      expect(provider.createFile).toHaveBeenCalledTimes(1);
      expect(handles.getSync()?.syncStatus).toBe("synced");

      await handles.markMutated(edit1);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(500);
      });
      await handles.markMutated(edit2);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(500);
      });
      await handles.markMutated(edit3);

      expect(handles.getSync()?.localDirty).toBe(true);
      expect(handles.getSync()?.syncStatus).toBe("local-ahead");
      expect(
        screen.getByText(
          'Changes on this device will sync to "Lesswear wardrobe.json" shortly.',
        ),
      ).toBeTruthy();

      await act(async () => {
        await vi.advanceTimersByTimeAsync(AUTO_SYNC_DEBOUNCE_MS - 1);
      });
      expect(provider.saveFile).not.toHaveBeenCalled();

      await act(async () => {
        await vi.advanceTimersByTimeAsync(1);
      });

      expect(provider.saveFile).toHaveBeenCalledTimes(1);
      expect(provider.saveFile).toHaveBeenCalledWith(FILE_A_SAVED, edit3);
      expect(handles.getSync()?.localDirty).toBe(false);
      expect(handles.getSync()?.syncStatus).toBe("synced");
      expect(
        screen.getByText('Synced with Drive ("Lesswear wardrobe.json").'),
      ).toBeTruthy();
    });

    it("never auto-pushes or makes network calls when unconfigured, offline, disconnected, unlinked, or persistenceBlocked", async () => {
      vi.useFakeTimers();
      const initialJson = makeValidStateJson([
        makeTestItem("item-1", "Navy Tee", 100),
      ]);
      const editedJson = makeValidStateJson([
        makeTestItem("item-1", "Updated Tee", 200),
      ]);

      // 1. Unconfigured
      const unconfiguredProvider = {
        ...createFakeProvider(),
        isConfigured: false,
      };
      const unconfiguredHandles = renderHarness({
        provider: unconfiguredProvider,
        importOutcome: "ok",
        initialJson,
      });
      await unconfiguredHandles.markMutated(editedJson);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(AUTO_SYNC_DEBOUNCE_MS + 100);
      });
      expect(unconfiguredProvider.listFiles).not.toHaveBeenCalled();
      expect(unconfiguredProvider.createFile).not.toHaveBeenCalled();
      expect(unconfiguredProvider.saveFile).not.toHaveBeenCalled();
      cleanup();

      // 2. Offline (with linked file)
      window.localStorage.setItem(
        SYNC_STORAGE_KEY,
        JSON.stringify({
          syncSchemaVersion: SYNC_SCHEMA_VERSION,
          providerId: "google-drive",
          fileRef: FILE_A_SAVED,
        }),
      );
      const onLineSpy = vi
        .spyOn(window.navigator, "onLine", "get")
        .mockReturnValue(false);
      const offlineProvider = createFakeProvider();
      const offlineHandles = renderHarness({
        provider: offlineProvider,
        importOutcome: "ok",
        initialJson,
      });
      await offlineHandles.markMutated(editedJson);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(AUTO_SYNC_DEBOUNCE_MS + 100);
      });
      expect(offlineProvider.listFiles).not.toHaveBeenCalled();
      expect(offlineProvider.saveFile).not.toHaveBeenCalled();
      onLineSpy.mockRestore();
      cleanup();

      // 3. Disconnected (with linked file)
      const disconnectedProvider = createFakeProvider();
      const disconnectedHandles = renderHarness({
        provider: disconnectedProvider,
        importOutcome: "ok",
        initialJson,
      });
      await disconnectedHandles.markMutated(editedJson);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(AUTO_SYNC_DEBOUNCE_MS + 100);
      });
      expect(disconnectedProvider.listFiles).not.toHaveBeenCalled();
      expect(disconnectedProvider.saveFile).not.toHaveBeenCalled();
      cleanup();
      window.localStorage.removeItem(SYNC_STORAGE_KEY);

      // 4. Connected but unlinked (no fileRef)
      const unlinkedProvider = createFakeProvider();
      const unlinkedHandles = renderHarness({
        provider: unlinkedProvider,
        importOutcome: "ok",
        initialJson,
      });
      await act(async () => {
        await unlinkedHandles.getSync()?.connect();
      });
      await unlinkedHandles.markMutated(editedJson);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(AUTO_SYNC_DEBOUNCE_MS + 100);
      });
      expect(unlinkedProvider.createFile).not.toHaveBeenCalled();
      expect(unlinkedProvider.saveFile).not.toHaveBeenCalled();
      cleanup();

      // 5. persistenceBlocked: true (with linked file and connected)
      window.localStorage.setItem(
        SYNC_STORAGE_KEY,
        JSON.stringify({
          syncSchemaVersion: SYNC_SCHEMA_VERSION,
          providerId: "google-drive",
          fileRef: FILE_A_SAVED,
        }),
      );
      const blockedProvider = createFakeProvider({
        listResult: { ok: true, value: [FILE_A_SAVED] },
      });
      const blockedHandles = renderHarness({
        provider: blockedProvider,
        importOutcome: "ok",
        initialJson,
        persistenceBlocked: true,
      });
      await act(async () => {
        await blockedHandles.getSync()?.connect();
      });
      await blockedHandles.markMutated(editedJson);
      vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
      act(() => {
        document.dispatchEvent(new Event("visibilitychange"));
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(AUTO_SYNC_DEBOUNCE_MS + 100);
      });
      expect(blockedProvider.listFiles).not.toHaveBeenCalled();
      expect(blockedProvider.loadFile).not.toHaveBeenCalled();
      expect(blockedProvider.saveFile).not.toHaveBeenCalled();
    });

    it("cancels pending auto-push timer on disconnect(), unmount, going offline, and resetGeneration advance", async () => {
      vi.useFakeTimers();
      const initialJson = makeValidStateJson([
        makeTestItem("item-1", "Navy Tee", 100),
      ]);
      const editedJson = makeValidStateJson([
        makeTestItem("item-1", "Updated Tee", 200),
      ]);

      const setupConnected = async () => {
        window.localStorage.removeItem(SYNC_STORAGE_KEY);
        const provider = createFakeProvider({
          listResult: { ok: true, value: [FILE_A_SAVED] },
        });
        const handles = renderHarness({
          provider,
          importOutcome: "ok",
          initialJson,
        });
        await act(async () => {
          await handles.getSync()?.connect();
        });
        await act(async () => {
          await handles.getSync()?.saveToProvider();
        });
        await handles.markMutated(editedJson);
        return { provider, handles };
      };

      // A. disconnect() cancels pending timer
      const caseA = await setupConnected();
      act(() => {
        caseA.handles.getSync()?.disconnect();
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(AUTO_SYNC_DEBOUNCE_MS + 100);
      });
      expect(caseA.provider.saveFile).not.toHaveBeenCalled();
      cleanup();

      // B. unmount cancels pending timer
      const caseB = await setupConnected();
      caseB.handles.unmount();
      await act(async () => {
        await vi.advanceTimersByTimeAsync(AUTO_SYNC_DEBOUNCE_MS + 100);
      });
      expect(caseB.provider.saveFile).not.toHaveBeenCalled();
      cleanup();

      // C. going offline cancels pending timer
      const onLineSpy = vi
        .spyOn(window.navigator, "onLine", "get")
        .mockReturnValue(true);
      const caseC = await setupConnected();
      onLineSpy.mockReturnValue(false);
      act(() => {
        window.dispatchEvent(new Event("offline"));
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(AUTO_SYNC_DEBOUNCE_MS + 100);
      });
      expect(caseC.provider.saveFile).not.toHaveBeenCalled();
      onLineSpy.mockRestore();
      cleanup();

      // D. resetGeneration advance cancels pending push inside timer callback
      const caseD = await setupConnected();
      writeNextResetGeneration();
      await act(async () => {
        await vi.advanceTimersByTimeAsync(AUTO_SYNC_DEBOUNCE_MS + 100);
      });
      expect(caseD.provider.saveFile).not.toHaveBeenCalled();
    });

    it("stops retrying failed auto-push for the same payload until a new edit, online reconnect, or manual save", async () => {
      vi.useFakeTimers();
      const initialJson = makeValidStateJson([
        makeTestItem("item-1", "Navy Tee", 100),
      ]);
      const edit1 = makeValidStateJson([makeTestItem("item-1", "Edit 1", 200)]);
      const edit2 = makeValidStateJson([makeTestItem("item-1", "Edit 2", 300)]);

      const provider = createFakeProvider({
        listResult: { ok: true, value: [FILE_A_SAVED] },
        loadResult: { ok: true, value: initialJson },
      });
      vi.mocked(provider.saveFile).mockResolvedValue({
        ok: false,
        error: { kind: "network", message: "Transient network error." },
      });

      const handles = renderHarness({
        provider,
        importOutcome: "ok",
        initialJson,
      });

      await act(async () => {
        await handles.getSync()?.connect();
      });
      await act(async () => {
        await handles.getSync()?.saveToProvider();
      });

      // Auto-push fails for edit1 and must not retry-loop for edit1.
      await handles.markMutated(edit1);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(AUTO_SYNC_DEBOUNCE_MS);
      });
      expect(provider.saveFile).toHaveBeenCalledTimes(1);
      expect(handles.getSync()?.error?.message).toBe(
        "Transient network error.",
      );

      await act(async () => {
        await vi.advanceTimersByTimeAsync(AUTO_SYNC_DEBOUNCE_MS * 3);
      });
      expect(provider.saveFile).toHaveBeenCalledTimes(1);

      // Recovery 1: a new edit clears the failed payload marker and auto-pushes.
      vi.mocked(provider.saveFile).mockResolvedValueOnce({
        ok: true,
        value: FILE_A_SECOND,
      });
      await handles.markMutated(edit2);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(AUTO_SYNC_DEBOUNCE_MS);
      });
      expect(provider.saveFile).toHaveBeenCalledTimes(2);
      expect(handles.getSync()?.syncStatus).toBe("synced");

      // Fail again on edit1, then recover via offline -> online reconnect.
      vi.mocked(provider.saveFile).mockResolvedValueOnce({
        ok: false,
        error: { kind: "provider", message: "Drive rate limited." },
      });
      await handles.markMutated(edit1);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(AUTO_SYNC_DEBOUNCE_MS);
      });
      expect(provider.saveFile).toHaveBeenCalledTimes(3);

      vi.mocked(provider.listFiles).mockResolvedValue({
        ok: true,
        value: [FILE_A_SECOND],
      });
      vi.mocked(provider.saveFile).mockResolvedValueOnce({
        ok: true,
        value: FILE_A_SECOND,
      });
      const onLineSpy = vi
        .spyOn(window.navigator, "onLine", "get")
        .mockReturnValue(false);
      act(() => {
        window.dispatchEvent(new Event("offline"));
      });
      onLineSpy.mockReturnValue(true);
      await act(async () => {
        window.dispatchEvent(new Event("online"));
        await Promise.resolve();
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(AUTO_SYNC_DEBOUNCE_MS);
      });
      expect(provider.saveFile).toHaveBeenCalledTimes(4);
      expect(handles.getSync()?.syncStatus).toBe("synced");

      // Fail again on edit2, then recover via manual saveToProvider().
      vi.mocked(provider.saveFile).mockResolvedValueOnce({
        ok: false,
        error: { kind: "provider", message: "Temporary server hiccup." },
      });
      await handles.markMutated(edit2);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(AUTO_SYNC_DEBOUNCE_MS);
      });
      expect(provider.saveFile).toHaveBeenCalledTimes(5);

      vi.mocked(provider.saveFile).mockResolvedValueOnce({
        ok: true,
        value: FILE_A_SECOND,
      });
      await act(async () => {
        await handles.getSync()?.saveToProvider();
      });
      expect(provider.saveFile).toHaveBeenCalledTimes(6);
      expect(handles.getSync()?.error).toBeNull();
      expect(handles.getSync()?.syncStatus).toBe("synced");
    });

    it("auto-pulls and merges remote-ahead changes on connect without writing back to Drive", async () => {
      const localJson = makeValidStateJson([
        makeTestItem("shared-item", "Old Local Title", 100),
      ]);
      const remoteJson = makeValidStateJson([
        makeTestItem("shared-item", "New Remote Title", 200),
        makeTestItem("remote-item", "Remote White Tee", 200),
      ]);
      window.localStorage.setItem(
        SYNC_STORAGE_KEY,
        JSON.stringify({
          syncSchemaVersion: SYNC_SCHEMA_VERSION,
          providerId: "google-drive",
          fileRef: FILE_A_SAVED,
        }),
      );
      const provider = createFakeProvider({
        listResult: { ok: true, value: [FILE_A_REMOTE_CHANGED] },
        loadResult: { ok: true, value: remoteJson },
      });
      const handles = renderHarness({
        provider,
        importOutcome: "ok",
        initialJson: localJson,
      });

      await connectAndWait();
      await waitFor(() => expect(handles.getSync()?.syncStatus).toBe("synced"));

      expect(provider.loadFile).toHaveBeenCalledWith(FILE_A_REMOTE_CHANGED);
      expect(provider.saveFile).not.toHaveBeenCalled();
      expect(provider.createFile).not.toHaveBeenCalled();
      expect(readSyncMetadata()?.fileRef).toEqual(FILE_A_REMOTE_CHANGED);
      expect(handles.getSync()?.localDirty).toBe(false);

      const mergedParsed = importStateJson(handles.appliedRaw() ?? "");
      expect(mergedParsed.ok).toBe(true);
      if (mergedParsed.ok) {
        expect(mergedParsed.state.items.map((item) => item.id)).toEqual([
          "remote-item",
          "shared-item",
        ]);
        expect(mergedParsed.state.items[1]?.title).toBe("New Remote Title");
      }
    });

    it("marks identical reload state as synced with zero Drive writes and handles missing remote file cleanly", async () => {
      const identicalJson = makeValidStateJson([
        makeTestItem("item-1", "Navy Tee", 100),
      ]);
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
        loadResult: { ok: true, value: identicalJson },
      });
      const handles = renderHarness({
        provider,
        importOutcome: "ok",
        initialJson: identicalJson,
      });

      await connectAndWait();
      await waitFor(() => expect(handles.getSync()?.syncStatus).toBe("synced"));

      expect(provider.loadFile).toHaveBeenCalledTimes(1);
      expect(provider.saveFile).not.toHaveBeenCalled();
      expect(provider.createFile).not.toHaveBeenCalled();
      expect(handles.importCalls).toEqual([]);
      expect(handles.getSync()?.localDirty).toBe(false);

      cleanup();

      // Missing/deleted remote file settles without creating a new file or error.
      const missingProvider = createFakeProvider({
        listResult: { ok: true, value: [] },
      });
      const missingHandles = renderHarness({
        provider: missingProvider,
        importOutcome: "ok",
        initialJson: identicalJson,
      });
      await connectAndWait();
      await waitFor(() =>
        expect(missingProvider.listFiles).toHaveBeenCalledTimes(1),
      );
      expect(missingProvider.createFile).not.toHaveBeenCalled();
      expect(missingProvider.loadFile).not.toHaveBeenCalled();
      expect(missingHandles.getSync()?.error).toBeNull();
    });

    it("preserves offline local edits on reload auto-pull and uploads them via debounced auto-push", async () => {
      vi.useFakeTimers();
      const localJson = makeValidStateJson([
        makeTestItem("local-item", "Offline Navy Tee", 300),
      ]);
      const remoteJson = makeValidStateJson([
        makeTestItem("remote-item", "Remote White Tee", 200),
      ]);
      window.localStorage.setItem(
        SYNC_STORAGE_KEY,
        JSON.stringify({
          syncSchemaVersion: SYNC_SCHEMA_VERSION,
          providerId: "google-drive",
          fileRef: FILE_A_SAVED,
        }),
      );
      const provider = createFakeProvider({
        listResult: { ok: true, value: [FILE_A_REMOTE_CHANGED] },
        loadResult: { ok: true, value: remoteJson },
        saveResult: { ok: true, value: FILE_A_SECOND },
      });
      const handles = renderHarness({
        provider,
        importOutcome: "ok",
        initialJson: localJson,
      });

      await act(async () => {
        await handles.getSync()?.connect();
      });

      expect(handles.getSync()?.localDirty).toBe(true);
      expect(handles.getSync()?.syncStatus).toBe("local-ahead");
      expect(provider.saveFile).not.toHaveBeenCalled();

      await act(async () => {
        await vi.advanceTimersByTimeAsync(AUTO_SYNC_DEBOUNCE_MS);
      });

      expect(provider.saveFile).toHaveBeenCalledTimes(1);
      const [, uploadedJson] = vi.mocked(provider.saveFile).mock.calls[0] as [
        RemoteFileRef,
        string,
      ];
      const parsedUpload = importStateJson(uploadedJson);
      expect(parsedUpload.ok).toBe(true);
      if (parsedUpload.ok) {
        expect(parsedUpload.state.items.map((item) => item.id)).toEqual([
          "local-item",
          "remote-item",
        ]);
      }
      expect(handles.getSync()?.localDirty).toBe(false);
      expect(handles.getSync()?.syncStatus).toBe("synced");
    });

    it("throttles visibilitychange auto-pull by AUTO_PULL_MIN_INTERVAL_MS and pulls unthrottled on online reconnect", async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-12-22T12:00:00.000Z"));
      const initialJson = makeValidStateJson([
        makeTestItem("item-1", "Navy Tee", 100),
      ]);
      const remoteJson = makeValidStateJson([
        makeTestItem("item-1", "Navy Tee", 100),
        makeTestItem("item-2", "Remote Oxford", 200),
      ]);
      const remoteThirdJson = makeValidStateJson([
        makeTestItem("item-1", "Navy Tee", 100),
        makeTestItem("item-2", "Remote Oxford", 200),
        makeTestItem("item-3", "Online Reconnect Chino", 300),
      ]);

      const provider = createFakeProvider({
        listResult: { ok: true, value: [FILE_A_SAVED] },
        loadResult: { ok: true, value: remoteJson },
      });
      const handles = renderHarness({
        provider,
        importOutcome: "ok",
        initialJson,
      });

      await act(async () => {
        await handles.getSync()?.connect();
      });
      await act(async () => {
        await handles.getSync()?.saveToProvider();
      });
      vi.mocked(provider.listFiles).mockClear();
      vi.mocked(provider.createFile).mockClear();

      // Within 15s throttle window -> visibilitychange is skipped.
      vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
      await act(async () => {
        await vi.advanceTimersByTimeAsync(AUTO_PULL_MIN_INTERVAL_MS - 1_000);
        document.dispatchEvent(new Event("visibilitychange"));
        await Promise.resolve();
      });
      expect(provider.listFiles).not.toHaveBeenCalled();

      // After >= 15s, visibilitychange checks listFiles; matching modifiedTime skips loadFile.
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1_000);
        document.dispatchEvent(new Event("visibilitychange"));
        await Promise.resolve();
      });
      expect(provider.listFiles).toHaveBeenCalledTimes(1);
      expect(provider.loadFile).not.toHaveBeenCalled();

      // Next visibilitychange after another 15s sees remote-ahead -> loads & merges.
      vi.mocked(provider.listFiles).mockResolvedValue({
        ok: true,
        value: [FILE_A_REMOTE_CHANGED],
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(AUTO_PULL_MIN_INTERVAL_MS);
        document.dispatchEvent(new Event("visibilitychange"));
        await Promise.resolve();
      });
      expect(provider.loadFile).toHaveBeenCalledWith(FILE_A_REMOTE_CHANGED);
      expect(readSyncMetadata()?.fileRef).toEqual(FILE_A_REMOTE_CHANGED);

      // Online reconnect within < 15s is NOT throttled by visibility interval.
      vi.mocked(provider.listFiles).mockResolvedValue({
        ok: true,
        value: [FILE_A_SECOND],
      });
      vi.mocked(provider.loadFile).mockResolvedValue({
        ok: true,
        value: remoteThirdJson,
      });
      const onLineSpy = vi
        .spyOn(window.navigator, "onLine", "get")
        .mockReturnValue(false);
      act(() => {
        window.dispatchEvent(new Event("offline"));
      });
      onLineSpy.mockReturnValue(true);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1_000);
        window.dispatchEvent(new Event("online"));
        await Promise.resolve();
      });
      expect(provider.loadFile).toHaveBeenCalledWith(FILE_A_SECOND);
      expect(readSyncMetadata()?.fileRef).toEqual(FILE_A_SECOND);
      expect(handles.getSync()?.syncStatus).toBe("synced");
    });

    it("preserves in-flight local edits during auto-pull loadFile via replayLocalChanges and shows syncing status", async () => {
      vi.useFakeTimers();
      const baselineItem = makeTestItem("shared-item", "Base Tee", 100);
      const baselineJson = makeValidStateJson([baselineItem]);
      const inFlightLocalJson = makeValidStateJson([
        { ...baselineItem, notes: "local during auto-pull", updatedAt: 200 },
      ]);
      const remoteJson = makeValidStateJson([
        { ...baselineItem, notes: "remote edit", updatedAt: 1000 },
      ]);

      window.localStorage.setItem(
        SYNC_STORAGE_KEY,
        JSON.stringify({
          syncSchemaVersion: SYNC_SCHEMA_VERSION,
          providerId: "google-drive",
          fileRef: FILE_A_SAVED,
        }),
      );

      let resolveLoad!: (result: StorageResult<string>) => void;
      const provider = createFakeProvider({
        listResult: { ok: true, value: [FILE_A_REMOTE_CHANGED] },
        saveResult: { ok: true, value: FILE_A_SECOND },
      });
      vi.mocked(provider.loadFile).mockImplementationOnce(
        () =>
          new Promise<StorageResult<string>>((resolve) => {
            resolveLoad = resolve;
          }),
      );

      const handles = renderHarness({
        provider,
        importOutcome: "ok",
        initialJson: baselineJson,
      });

      await act(async () => {
        await handles.getSync()?.connect();
      });

      expect(handles.getSync()?.busyAction).toBe("syncing");
      expect(screen.getByText("Syncing with Drive…")).toBeTruthy();

      await handles.markMutated(inFlightLocalJson);

      await act(async () => {
        resolveLoad({ ok: true, value: remoteJson });
        await Promise.resolve();
      });

      expect(handles.getSync()?.busyAction).toBe("none");
      expect(handles.getSync()?.localDirty).toBe(true);

      const appliedParsed = importStateJson(handles.appliedRaw() ?? "");
      expect(appliedParsed.ok).toBe(true);
      if (appliedParsed.ok) {
        expect(appliedParsed.state.items[0]?.notes).toBe(
          "local during auto-pull",
        );
        expect(appliedParsed.state.items[0]?.updatedAt).toBe(1001);
      }

      // Debounced auto-push uploads the replayed result after AUTO_SYNC_DEBOUNCE_MS.
      await act(async () => {
        await vi.advanceTimersByTimeAsync(AUTO_SYNC_DEBOUNCE_MS);
      });
      expect(provider.saveFile).toHaveBeenCalledTimes(1);
      expect(handles.getSync()?.syncStatus).toBe("synced");
    });

    it("renders updated auto-sync copy while keeping manual controls and destructive-restore acknowledgment intact", async () => {
      const provider = createFakeProvider({
        listResult: { ok: true, value: [FILE_A_SAVED] },
      });
      const handles = renderHarness({ provider, importOutcome: "ok" });

      expect(
        screen.getByText(/changes sync automatically while connected/i),
      ).toBeTruthy();
      expect(
        screen.getByText(/Drive is only used while connected/i),
      ).toBeTruthy();

      await connectAndWait();
      fireEvent.click(screen.getByRole("button", { name: "Save to Drive" }));
      await waitFor(() => expect(provider.createFile).toHaveBeenCalledTimes(1));

      expect(
        screen.getByText('Synced with Drive ("Lesswear wardrobe.json").'),
      ).toBeTruthy();

      // Open from Drive still requires destructive-restore acknowledgment.
      fireEvent.click(screen.getByRole("button", { name: "Open from Drive" }));
      const fileButton = (await screen.findByRole("button", {
        name: /Lesswear wardrobe\.json/,
      })) as HTMLButtonElement;
      expect(fileButton.disabled).toBe(true);
      expect(handles.getSync()?.busyAction).toBe("none");
    });

    it("retries unsettled initial reconciliation on subsequent local edits while keeping auto-push blocked until reconciled", async () => {
      vi.useFakeTimers();
      const localJson = makeValidStateJson([
        makeTestItem("local-item", "Local Tee", 100),
      ]);
      const edit1 = makeValidStateJson([
        makeTestItem("local-item", "Local Tee", 100),
        makeTestItem("edit-1", "Offline Edit", 200),
      ]);
      const edit2 = makeValidStateJson([
        makeTestItem("local-item", "Local Tee", 100),
        makeTestItem("edit-1", "Offline Edit", 200),
        makeTestItem("edit-2", "Recovery Edit", 300),
      ]);
      const remoteJson = makeValidStateJson([
        makeTestItem("remote-item", "Remote Oxford", 150),
      ]);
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
        saveResult: { ok: true, value: FILE_A_SECOND },
      });
      vi.mocked(provider.loadFile)
        .mockResolvedValueOnce({
          ok: false,
          error: { kind: "network", message: "Initial load timed out." },
        })
        .mockResolvedValueOnce({
          ok: false,
          error: { kind: "network", message: "Still unreachable." },
        })
        .mockResolvedValueOnce({
          ok: true,
          value: remoteJson,
        });

      const handles = renderHarness({
        provider,
        importOutcome: "ok",
        initialJson: localJson,
      });

      await act(async () => {
        await handles.getSync()?.connect();
      });

      // Initial pull failed: error surfaced, no auto-push allowed while unsettled.
      expect(provider.loadFile).toHaveBeenCalledTimes(1);
      expect(handles.getSync()?.error?.message).toBe("Initial load timed out.");
      expect(provider.saveFile).not.toHaveBeenCalled();

      // First local edit while provider is still failing retries initial pull and keeps auto-push blocked.
      await handles.markMutated(edit1);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(AUTO_SYNC_DEBOUNCE_MS + 100);
      });
      expect(provider.loadFile).toHaveBeenCalledTimes(2);
      expect(provider.saveFile).not.toHaveBeenCalled();

      // Second local edit when provider recovers settles initial sync, merges, and auto-pushes.
      await handles.markMutated(edit2);
      await act(async () => {
        await Promise.resolve();
      });
      expect(provider.loadFile).toHaveBeenCalledTimes(3);
      expect(handles.getSync()?.error).toBeNull();
      expect(provider.saveFile).not.toHaveBeenCalled();

      await act(async () => {
        await vi.advanceTimersByTimeAsync(AUTO_SYNC_DEBOUNCE_MS);
      });
      expect(provider.saveFile).toHaveBeenCalledTimes(1);
      const [, uploadedJson] = vi.mocked(provider.saveFile).mock.calls[0] as [
        RemoteFileRef,
        string,
      ];
      const parsedUpload = importStateJson(uploadedJson);
      expect(parsedUpload.ok).toBe(true);
      if (parsedUpload.ok) {
        expect(parsedUpload.state.items.map((item) => item.id)).toEqual([
          "edit-1",
          "edit-2",
          "local-item",
          "remote-item",
        ]);
      }
      expect(handles.getSync()?.syncStatus).toBe("synced");
    });

    it("retries initial reconciliation immediately after an in-flight failing pull if a local edit occurred mid-flight", async () => {
      vi.useFakeTimers();
      const localJson = makeValidStateJson([
        makeTestItem("local-item", "Local Tee", 100),
      ]);
      const inFlightEdit = makeValidStateJson([
        makeTestItem("local-item", "Local Tee", 100),
        makeTestItem("mid-flight", "Mid-Flight Edit", 250),
      ]);
      const remoteJson = makeValidStateJson([
        makeTestItem("remote-item", "Remote Oxford", 150),
      ]);
      window.localStorage.setItem(
        SYNC_STORAGE_KEY,
        JSON.stringify({
          syncSchemaVersion: SYNC_SCHEMA_VERSION,
          providerId: "google-drive",
          fileRef: FILE_A_SAVED,
        }),
      );

      let resolveFirstLoad!: (result: StorageResult<string>) => void;
      const provider = createFakeProvider({
        listResult: { ok: true, value: [FILE_A_SAVED] },
        saveResult: { ok: true, value: FILE_A_SECOND },
      });
      vi.mocked(provider.loadFile)
        .mockImplementationOnce(
          () =>
            new Promise<StorageResult<string>>((resolve) => {
              resolveFirstLoad = resolve;
            }),
        )
        .mockResolvedValueOnce({
          ok: true,
          value: remoteJson,
        });

      const handles = renderHarness({
        provider,
        importOutcome: "ok",
        initialJson: localJson,
      });

      await act(async () => {
        await handles.getSync()?.connect();
      });
      expect(provider.loadFile).toHaveBeenCalledTimes(1);

      // Local edit occurs while the initial pull is still in flight.
      await handles.markMutated(inFlightEdit);
      expect(provider.loadFile).toHaveBeenCalledTimes(1);

      // First pull fails; the mid-flight edit triggers immediate retry once busy clears.
      await act(async () => {
        resolveFirstLoad({
          ok: false,
          error: { kind: "network", message: "Transient glitch." },
        });
        await Promise.resolve();
      });
      expect(provider.loadFile).toHaveBeenCalledTimes(2);

      await act(async () => {
        await vi.advanceTimersByTimeAsync(AUTO_SYNC_DEBOUNCE_MS);
      });
      expect(provider.saveFile).toHaveBeenCalledTimes(1);
      expect(handles.getSync()?.syncStatus).toBe("synced");
    });

    it("retains online recovery when an auto-push fails across an offline-to-online transition while keeping same-payload suppression without reconnect", async () => {
      vi.useFakeTimers();
      const initialJson = makeValidStateJson([
        makeTestItem("item-1", "Navy Tee", 100),
      ]);
      const edit1 = makeValidStateJson([makeTestItem("item-1", "Edit 1", 200)]);
      const edit2 = makeValidStateJson([makeTestItem("item-1", "Edit 2", 300)]);

      const provider = createFakeProvider({
        listResult: { ok: true, value: [FILE_A_SAVED] },
        loadResult: { ok: true, value: initialJson },
      });

      const handles = renderHarness({
        provider,
        importOutcome: "ok",
        initialJson,
      });

      await act(async () => {
        await handles.getSync()?.connect();
      });
      await act(async () => {
        await handles.getSync()?.saveToProvider();
      });

      let resolvePendingSave!: (result: StorageResult<RemoteFileRef>) => void;
      vi.mocked(provider.saveFile).mockImplementationOnce(
        () =>
          new Promise<StorageResult<RemoteFileRef>>((resolve) => {
            resolvePendingSave = resolve;
          }),
      );

      await handles.markMutated(edit1);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(AUTO_SYNC_DEBOUNCE_MS);
      });
      expect(provider.saveFile).toHaveBeenCalledTimes(1);
      expect(handles.getSync()?.busyAction).toBe("saving");
      vi.mocked(provider.listFiles).mockClear();

      // Browser drops offline and comes back online while saveFile is still pending.
      const onLineSpy = vi
        .spyOn(window.navigator, "onLine", "get")
        .mockReturnValue(false);
      act(() => {
        window.dispatchEvent(new Event("offline"));
      });
      onLineSpy.mockReturnValue(true);
      act(() => {
        window.dispatchEvent(new Event("online"));
      });
      // Queued while saving is busy.
      expect(provider.listFiles).not.toHaveBeenCalled();

      // The pre-reconnect save fails with a network error; recovery must still run and retry edit1.
      vi.mocked(provider.saveFile).mockResolvedValueOnce({
        ok: true,
        value: FILE_A_SECOND,
      });
      await act(async () => {
        resolvePendingSave({
          ok: false,
          error: { kind: "network", message: "Connection dropped." },
        });
        await Promise.resolve();
      });

      expect(provider.listFiles).toHaveBeenCalledTimes(1);
      expect(handles.getSync()?.error).toBeNull();

      await act(async () => {
        await vi.advanceTimersByTimeAsync(AUTO_SYNC_DEBOUNCE_MS);
      });
      expect(provider.saveFile).toHaveBeenCalledTimes(2);
      expect(provider.saveFile).toHaveBeenLastCalledWith(FILE_A_SAVED, edit1);
      expect(handles.getSync()?.syncStatus).toBe("synced");

      // Without a reconnect event, a failed auto-push still suppresses same-payload retries.
      vi.mocked(provider.saveFile).mockResolvedValueOnce({
        ok: false,
        error: { kind: "network", message: "Still failing online." },
      });
      await handles.markMutated(edit2);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(AUTO_SYNC_DEBOUNCE_MS);
      });
      expect(provider.saveFile).toHaveBeenCalledTimes(3);

      await act(async () => {
        await vi.advanceTimersByTimeAsync(AUTO_SYNC_DEBOUNCE_MS * 3);
      });
      expect(provider.saveFile).toHaveBeenCalledTimes(3);
      onLineSpy.mockRestore();
    });

    it("invalidates a connected tab's sync session on cross-tab reset so empty reset state never overwrites Drive or pulls back", async () => {
      vi.useFakeTimers();
      const seededState: AppState = {
        ...createDefaultState("mid-cool"),
        seeded: true,
        items: [makeTestItem("item-1", "Navy Tee", 100)],
      };
      const seededJson = exportStateJson(seededState);
      window.localStorage.setItem(STORAGE_KEY, seededJson);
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
        loadResult: { ok: true, value: seededJson },
      });
      const refs: BlockedHarnessRefs = {
        storeRef: { current: null },
        syncRef: { current: null },
      };

      render(createElement(BlockedStoreSyncHarness, { provider, refs }));

      await act(async () => {
        await refs.syncRef.current?.connect();
      });
      expect(refs.syncRef.current?.connection).toBe("connected");
      expect(refs.syncRef.current?.syncStatus).toBe("synced");

      vi.mocked(provider.listFiles).mockClear();
      vi.mocked(provider.loadFile).mockClear();

      // Simulate Tab A resetting all local data and notifying Tab B via StorageEvent.
      const nextGen = writeNextResetGeneration();
      window.localStorage.removeItem(STORAGE_KEY);
      window.localStorage.removeItem(SYNC_STORAGE_KEY);
      act(() => {
        window.dispatchEvent(
          new StorageEvent("storage", {
            key: RESET_GENERATION_KEY,
            newValue: nextGen,
          }),
        );
      });

      // Tab B's store reset to empty AND its sync session invalidated.
      expect(refs.storeRef.current?.state.seeded).toBe(false);
      expect(refs.storeRef.current?.state.items).toEqual([]);
      expect(refs.syncRef.current?.connection).toBe("idle");
      expect(refs.syncRef.current?.metadata).toBeNull();

      // Debounce window elapses without pushing empty JSON over Drive.
      await act(async () => {
        await vi.advanceTimersByTimeAsync(AUTO_SYNC_DEBOUNCE_MS + 1_000);
      });
      expect(provider.saveFile).not.toHaveBeenCalled();
      expect(provider.createFile).not.toHaveBeenCalled();

      // Later visibilitychange and online events do not pull Drive back into the reset tab.
      vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
      await act(async () => {
        document.dispatchEvent(new Event("visibilitychange"));
        await Promise.resolve();
      });
      const onLineSpy = vi
        .spyOn(window.navigator, "onLine", "get")
        .mockReturnValue(false);
      act(() => {
        window.dispatchEvent(new Event("offline"));
      });
      onLineSpy.mockReturnValue(true);
      await act(async () => {
        window.dispatchEvent(new Event("online"));
        await Promise.resolve();
      });
      expect(provider.listFiles).not.toHaveBeenCalled();
      expect(provider.loadFile).not.toHaveBeenCalled();
      onLineSpy.mockRestore();
      window.localStorage.removeItem(STORAGE_KEY);
    });

    it("invalidates a connected session when reset generation and state change together without a StorageEvent", async () => {
      vi.useFakeTimers();
      const initialJson = makeValidStateJson([
        makeTestItem("item-1", "Navy Tee", 100),
      ]);
      const emptyResetJson = exportStateJson(createDefaultState("mid-cool"));
      const provider = createFakeProvider({
        listResult: { ok: true, value: [FILE_A_SAVED] },
        loadResult: { ok: true, value: initialJson },
      });
      const handles = renderHarness({
        provider,
        importOutcome: "ok",
        initialJson,
      });

      await act(async () => {
        await handles.getSync()?.connect();
      });
      await act(async () => {
        await handles.getSync()?.saveToProvider();
      });
      vi.mocked(provider.listFiles).mockClear();
      vi.mocked(provider.createFile).mockClear();

      // Reset generation advances and store state resets to empty without a StorageEvent.
      writeNextResetGeneration();
      await handles.markMutated(emptyResetJson);

      expect(handles.getSync()?.connection).toBe("idle");
      expect(handles.getSync()?.metadata).toBeNull();

      await act(async () => {
        await vi.advanceTimersByTimeAsync(AUTO_SYNC_DEBOUNCE_MS + 1_000);
      });
      expect(provider.saveFile).not.toHaveBeenCalled();
      expect(provider.createFile).not.toHaveBeenCalled();

      vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
      await act(async () => {
        document.dispatchEvent(new Event("visibilitychange"));
        await Promise.resolve();
      });
      expect(provider.listFiles).not.toHaveBeenCalled();
    });

    it("keeps a local edit batched after automatic pull importJson dirty and uploads it after debounce (with no-intervening-edit control)", async () => {
      vi.useFakeTimers();
      const localItem = makeTestItem("shared-item", "Initial Title", 100);
      const remoteItem = makeTestItem("shared-item", "Remote Title", 200);
      const localState: AppState = {
        ...createDefaultState("mid-cool"),
        seeded: true,
        items: [localItem],
      };
      const remoteState: AppState = {
        ...createDefaultState("mid-cool"),
        seeded: true,
        items: [remoteItem],
      };
      const localJson = exportStateJson(localState);
      const remoteJson = exportStateJson(remoteState);

      for (const remoteEntry of [FILE_A_REMOTE_CHANGED, FILE_A_SAVED]) {
        // 1. Intervening edit queued after IMPORT_STATE before next committed render.
        window.localStorage.setItem(STORAGE_KEY, localJson);
        window.localStorage.setItem(
          SYNC_STORAGE_KEY,
          JSON.stringify({
            syncSchemaVersion: SYNC_SCHEMA_VERSION,
            providerId: "google-drive",
            fileRef: FILE_A_SAVED,
          }),
        );
        const provider = createFakeProvider({
          listResult: { ok: true, value: [remoteEntry] },
          loadResult: { ok: true, value: remoteJson },
          saveResult: { ok: true, value: FILE_A_SECOND },
        });
        const refs: BlockedHarnessRefs = {
          storeRef: { current: null },
          syncRef: { current: null },
        };
        let queued = false;
        render(
          createElement(BlockedStoreSyncHarness, {
            provider,
            refs,
            onAfterImport: (store) => {
              if (queued) return;
              queued = true;
              store.addItem({
                title: "Batched Local Chino",
                category: "Bottoms",
                garmentType: "chinos",
                colorName: "Khaki",
                colorHex: "#B59E7B",
                season: "Year-Round",
                status: "Owned",
                notes: "",
              });
            },
          }),
        );

        await act(async () => {
          await refs.syncRef.current?.connect();
        });

        expect(refs.storeRef.current?.state.items).toHaveLength(2);
        expect(
          refs.storeRef.current?.state.items.some(
            (item) => item.title === "Batched Local Chino",
          ),
        ).toBe(true);
        expect(refs.syncRef.current?.localDirty).toBe(true);
        expect(refs.syncRef.current?.syncStatus).toBe("local-ahead");
        expect(provider.saveFile).not.toHaveBeenCalled();

        await act(async () => {
          await vi.advanceTimersByTimeAsync(AUTO_SYNC_DEBOUNCE_MS);
        });
        expect(provider.saveFile).toHaveBeenCalledTimes(1);
        const [, uploadedJson] = vi.mocked(provider.saveFile).mock.calls[0] as [
          RemoteFileRef,
          string,
        ];
        const parsedUpload = importStateJson(uploadedJson);
        expect(parsedUpload.ok).toBe(true);
        if (parsedUpload.ok) {
          expect(parsedUpload.state.items.map((item) => item.title)).toContain(
            "Batched Local Chino",
          );
        }
        expect(refs.syncRef.current?.localDirty).toBe(false);
        expect(refs.syncRef.current?.syncStatus).toBe("synced");
        cleanup();
        window.localStorage.removeItem(STORAGE_KEY);
        window.localStorage.removeItem(SYNC_STORAGE_KEY);
      }

      // 2. No-intervening-edit control: remote-only pull settles clean and never uploads.
      window.localStorage.setItem(STORAGE_KEY, localJson);
      window.localStorage.setItem(
        SYNC_STORAGE_KEY,
        JSON.stringify({
          syncSchemaVersion: SYNC_SCHEMA_VERSION,
          providerId: "google-drive",
          fileRef: FILE_A_SAVED,
        }),
      );
      const controlProvider = createFakeProvider({
        listResult: { ok: true, value: [FILE_A_REMOTE_CHANGED] },
        loadResult: { ok: true, value: remoteJson },
      });
      const controlRefs: BlockedHarnessRefs = {
        storeRef: { current: null },
        syncRef: { current: null },
      };
      render(
        createElement(BlockedStoreSyncHarness, {
          provider: controlProvider,
          refs: controlRefs,
        }),
      );

      await act(async () => {
        await controlRefs.syncRef.current?.connect();
      });

      expect(controlRefs.storeRef.current?.state.items).toHaveLength(1);
      expect(controlRefs.storeRef.current?.state.items[0]?.title).toBe(
        "Remote Title",
      );
      expect(controlRefs.syncRef.current?.localDirty).toBe(false);
      expect(controlRefs.syncRef.current?.syncStatus).toBe("synced");

      await act(async () => {
        await vi.advanceTimersByTimeAsync(AUTO_SYNC_DEBOUNCE_MS + 500);
      });
      expect(controlProvider.saveFile).not.toHaveBeenCalled();
      window.localStorage.removeItem(STORAGE_KEY);
    });

    it("does not promise an automatic sync when persistenceBlocked is true or when auto-push paused after a failed payload", async () => {
      vi.useFakeTimers();
      const initialJson = makeValidStateJson([
        makeTestItem("item-1", "Navy Tee", 100),
      ]);
      const edit1 = makeValidStateJson([makeTestItem("item-1", "Edit 1", 200)]);
      const edit2 = makeValidStateJson([makeTestItem("item-1", "Edit 2", 300)]);

      // 1. persistenceBlocked: true
      window.localStorage.setItem(
        SYNC_STORAGE_KEY,
        JSON.stringify({
          syncSchemaVersion: SYNC_SCHEMA_VERSION,
          providerId: "google-drive",
          fileRef: FILE_A_SAVED,
        }),
      );
      const blockedProvider = createFakeProvider({
        listResult: { ok: true, value: [FILE_A_SAVED] },
      });
      const blockedHandles = renderHarness({
        provider: blockedProvider,
        importOutcome: "ok",
        initialJson,
        persistenceBlocked: true,
      });
      await act(async () => {
        await blockedHandles.getSync()?.connect();
      });
      expect(blockedHandles.getSync()?.syncStatus).toBe("local-ahead");
      expect(screen.queryByText(/will sync to/i)).toBeNull();
      expect(screen.getByText(/Automatic sync is paused/i)).toBeTruthy();
      cleanup();
      window.localStorage.removeItem(SYNC_STORAGE_KEY);

      // 2. Failed auto-push payload remains paused until a new edit clears the pause.
      const provider = createFakeProvider({
        listResult: { ok: true, value: [FILE_A_SAVED] },
        loadResult: { ok: true, value: initialJson },
      });
      vi.mocked(provider.saveFile).mockResolvedValueOnce({
        ok: false,
        error: { kind: "network", message: "Transient network error." },
      });
      const handles = renderHarness({
        provider,
        importOutcome: "ok",
        initialJson,
      });
      await act(async () => {
        await handles.getSync()?.connect();
      });
      await act(async () => {
        await handles.getSync()?.saveToProvider();
      });
      await handles.markMutated(edit1);
      expect(screen.getByText(/will sync to/i)).toBeTruthy();

      await act(async () => {
        await vi.advanceTimersByTimeAsync(AUTO_SYNC_DEBOUNCE_MS);
      });
      expect(handles.getSync()?.syncStatus).toBe("local-ahead");
      expect(screen.queryByText(/will sync to/i)).toBeNull();
      expect(screen.getByText(/Automatic sync is paused/i)).toBeTruthy();

      // New edit resumes automatic sync scheduling and copy.
      await handles.markMutated(edit2);
      expect(screen.getByText(/will sync to/i)).toBeTruthy();
    });

    it("releases syncing busyAction and rejects late completion when auto-pull times out", async () => {
      vi.useFakeTimers();
      const localJson = makeValidStateJson([
        makeTestItem("local-item", "Local Tee", 100),
      ]);
      const remoteJson = makeValidStateJson([
        makeTestItem("remote-item", "Remote Late Tee", 500),
      ]);
      window.localStorage.setItem(
        SYNC_STORAGE_KEY,
        JSON.stringify({
          syncSchemaVersion: SYNC_SCHEMA_VERSION,
          providerId: "google-drive",
          fileRef: FILE_A_SAVED,
        }),
      );

      let resolveLoad!: (res: StorageResult<string>) => void;
      const provider = createFakeProvider({
        listResult: { ok: true, value: [FILE_A_REMOTE_CHANGED] },
      });
      vi.mocked(provider.loadFile).mockImplementationOnce(
        () =>
          new Promise<StorageResult<string>>((resolve) => {
            resolveLoad = resolve;
          }),
      );

      const handles = renderHarness({
        provider,
        importOutcome: "ok",
        initialJson: localJson,
      });

      await act(async () => {
        await handles.getSync()?.connect();
      });
      expect(handles.getSync()?.busyAction).toBe("syncing");

      await act(async () => {
        await vi.advanceTimersByTimeAsync(AUTO_SYNC_OPERATION_TIMEOUT_MS);
      });

      expect(handles.getSync()?.busyAction).toBe("none");
      expect(handles.getSync()?.error?.kind).toBe("network");
      expect(handles.getSync()?.error?.message).toMatch(/timed out/i);

      // Late loadFile completion must not mutate local state or advance fileRef.
      await act(async () => {
        resolveLoad({ ok: true, value: remoteJson });
        await Promise.resolve();
      });
      expect(handles.appliedRaw()).toBeNull();
      expect(readSyncMetadata()?.fileRef).toEqual(FILE_A_SAVED);
    });

    it("releases saving busyAction and rejects late completion when auto-push times out", async () => {
      vi.useFakeTimers();
      const initialJson = makeValidStateJson([
        makeTestItem("local-item", "Local V1", 100),
      ]);
      const editedJson = makeValidStateJson([
        makeTestItem("local-item", "Local V2", 200),
      ]);
      window.localStorage.setItem(
        SYNC_STORAGE_KEY,
        JSON.stringify({
          syncSchemaVersion: SYNC_SCHEMA_VERSION,
          providerId: "google-drive",
          fileRef: FILE_A_SAVED,
        }),
      );

      let resolveSave!: (res: StorageResult<RemoteFileRef>) => void;
      const provider = createFakeProvider({
        listResult: { ok: true, value: [FILE_A_SAVED] },
        loadResult: { ok: true, value: initialJson },
      });
      vi.mocked(provider.saveFile).mockImplementationOnce(
        () =>
          new Promise<StorageResult<RemoteFileRef>>((resolve) => {
            resolveSave = resolve;
          }),
      );

      const handles = renderHarness({
        provider,
        importOutcome: "ok",
        initialJson,
      });

      await act(async () => {
        await handles.getSync()?.connect();
      });

      await handles.markMutated(editedJson);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(AUTO_SYNC_DEBOUNCE_MS);
      });
      expect(handles.getSync()?.busyAction).toBe("saving");

      await act(async () => {
        await vi.advanceTimersByTimeAsync(AUTO_SYNC_OPERATION_TIMEOUT_MS);
      });

      expect(handles.getSync()?.busyAction).toBe("none");
      expect(handles.getSync()?.error?.kind).toBe("network");
      expect(handles.getSync()?.error?.message).toMatch(/timed out/i);
      expect(handles.getSync()?.localDirty).toBe(true);

      // Late saveFile resolution must not advance metadata or mark synced.
      await act(async () => {
        resolveSave({ ok: true, value: FILE_A_SECOND });
        await Promise.resolve();
      });
      expect(readSyncMetadata()?.fileRef).toEqual(FILE_A_SAVED);
      expect(handles.getSync()?.localDirty).toBe(true);
    });
  });
});
