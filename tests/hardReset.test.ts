import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../src/App";
import { ReferenceView } from "../src/components/ReferenceView";
import { buildStarterCapsule } from "../src/data/starterCapsule";
import {
  clearSavedAppState,
  createDefaultState,
  exportStateJson,
  LEGACY_STORAGE_KEY,
  loadAppState,
  STORAGE_KEY,
} from "../src/lib/storage";
import { STORAGE_PROVIDERS } from "../src/lib/storageProviders";
import { SYNC_STORAGE_KEY } from "../src/lib/syncSettings";
import {
  type RemoteFileRef,
  type StorageResult,
  SYNC_SCHEMA_VERSION,
  type SyncMetadata,
} from "../src/types/storage";
import { type AppState, SCHEMA_VERSION } from "../src/types/wardrobe";

function buildSeededState(): AppState {
  const base = createDefaultState("deep-warm");
  const starterItems = buildStarterCapsule("deep-warm");
  const items = starterItems.map((item, index) => {
    if (index === 0) {
      return { ...item, status: "Owned" as const, notes: "Favorite piece" };
    }
    if (index === 1) {
      return { ...item, status: "Upgrade" as const };
    }
    return item;
  });

  return {
    ...base,
    schemaVersion: SCHEMA_VERSION,
    seeded: true,
    items,
    profile: {
      activePaletteId: "deep-warm",
      wardrobeTrack: "womenswear",
      colorAppetite: "rich",
      paletteVibrancy: "vivid",
      paletteHarmony: "contrast",
      paletteGuideAnswers: {
        skinDepth: "deep",
        hairColor: "dark-black",
        eyeColor: "dark-brown",
        undertone: "warm",
        blackWhiteTest: "sharp",
        colorAppetite: "rich",
      },
      starterRoutine: {
        coverage: {
          lounge: "3-5-days",
          everyday: "3-5-days",
          "smart-casual": "1-2-days",
          "business-casual": "rarely",
          formal: "never",
        },
        climate: "mostly-warm",
      },
      categorySizes: {
        "Base Tops": "M",
        Bottoms: "29",
      },
      sizingNotes: "Tops: M, Bottoms: 29",
      sockRules: "Merino ankle and crew socks",
      customRules: "Natural fibers first",
      searchEngine: "google",
    },
  };
}

describe("hard reset flow", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.scrollTo = vi.fn();
  });

  afterEach(() => {
    cleanup();
    clearSavedAppState();
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  it("renders the Start over section only when onResetAllData is provided", () => {
    const state = buildSeededState();
    const baseProps = {
      state,
      onUpdateProfile: vi.fn(),
      onResetAndReseed: vi.fn(),
      onSyncRoutine: vi.fn(),
      onExportJson: () => "{}",
      onImportJson: () => ({ ok: true as const, state }),
    };

    const { rerender } = render(createElement(ReferenceView, baseProps));
    expect(screen.queryByRole("heading", { name: "Start over" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Reset all data" })).toBeNull();

    rerender(
      createElement(ReferenceView, {
        ...baseProps,
        onResetAllData: vi.fn(),
      }),
    );
    expect(screen.getByRole("heading", { name: "Start over" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Reset all data" })).toBeTruthy();
  });

  it("lists all cleared categories, enforces ack checkbox, supports backup download, and resets dialog state on close", () => {
    const state = buildSeededState();
    const onResetAllData = vi.fn();
    const onExportJson = vi.fn(() => exportStateJson(state));
    const createObjectUrlSpy = vi
      .spyOn(URL, "createObjectURL")
      .mockReturnValue("blob:hard-reset-backup");
    const revokeObjectUrlSpy = vi
      .spyOn(URL, "revokeObjectURL")
      .mockImplementation(() => {});
    const anchorClickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {});

    render(
      createElement(ReferenceView, {
        state,
        onUpdateProfile: vi.fn(),
        onResetAndReseed: vi.fn(),
        onResetAllData,
        onSyncRoutine: vi.fn(),
        onExportJson,
        onImportJson: () => ({ ok: true as const, state }),
      }),
    );

    const triggerButton = screen.getByRole("button", {
      name: "Reset all data",
    });
    expect(triggerButton.classList.contains("min-h-11")).toBe(true);
    fireEvent.click(triggerButton);

    const dialog = screen.getByRole("alertdialog");
    expect(dialog.textContent).toContain("1 Owned and 1 Upgrade");
    expect(dialog.textContent).toContain(
      "Active color palette, palette tuning, and Palette Guide answers",
    );
    expect(dialog.textContent).toContain(
      "Starting wardrobe track, routine, saved sizes, sizing notes, socks & hosiery, and personal style rules",
    );
    expect(dialog.textContent).toContain(
      "Local sync link on this device (remote files in Google Drive stay intact)",
    );

    const backupButton = within(dialog).getByRole("button", {
      name: "Download backup JSON",
    });
    const ackCheckbox = within(dialog).getByRole("checkbox", {
      name: /permanently clears all local Lesswear data/i,
    }) as HTMLInputElement;
    const ackLabel = ackCheckbox.closest("label");
    const cancelButton = within(dialog).getByRole("button", { name: "Cancel" });
    const confirmButton = within(dialog).getByRole("button", {
      name: "Reset all data",
    }) as HTMLButtonElement;

    expect(backupButton.classList.contains("min-h-11")).toBe(true);
    expect(ackLabel?.classList.contains("min-h-11")).toBe(true);
    expect(cancelButton.classList.contains("min-h-11")).toBe(true);
    expect(confirmButton.classList.contains("min-h-11")).toBe(true);
    expect(document.body.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);

    expect(ackCheckbox.checked).toBe(false);
    expect(confirmButton.disabled).toBe(true);

    const liveStatus = dialog.querySelector('[aria-live="polite"]');
    expect(liveStatus?.textContent).toContain(
      "Save a copy before clearing this device?",
    );

    fireEvent.click(backupButton);
    expect(onExportJson).toHaveBeenCalledTimes(1);
    expect(createObjectUrlSpy).toHaveBeenCalledTimes(1);
    expect(anchorClickSpy).toHaveBeenCalledTimes(1);
    expect(revokeObjectUrlSpy).toHaveBeenCalledWith("blob:hard-reset-backup");
    expect(liveStatus?.textContent).toContain(
      "Backup download requested—verify the saved file before resetting.",
    );
    expect(
      within(dialog).getByRole("button", { name: "Backup download requested" }),
    ).toBeTruthy();

    fireEvent.click(ackCheckbox);
    expect(ackCheckbox.checked).toBe(true);
    expect(confirmButton.disabled).toBe(false);
    expect(onResetAllData).not.toHaveBeenCalled();

    // Cancel and reopen resets checkbox and backup state
    fireEvent.click(cancelButton);
    expect(screen.queryByRole("alertdialog")).toBeNull();
    fireEvent.click(triggerButton);

    const reopenedDialog = screen.getByRole("alertdialog");
    const reopenedCheckbox = within(reopenedDialog).getByRole("checkbox", {
      name: /permanently clears all local Lesswear data/i,
    }) as HTMLInputElement;
    const reopenedConfirm = within(reopenedDialog).getByRole("button", {
      name: "Reset all data",
    }) as HTMLButtonElement;
    const reopenedLiveStatus = reopenedDialog.querySelector(
      '[aria-live="polite"]',
    );

    expect(reopenedCheckbox.checked).toBe(false);
    expect(reopenedConfirm.disabled).toBe(true);
    expect(reopenedLiveStatus?.textContent).toContain(
      "Save a copy before clearing this device?",
    );
    expect(
      within(reopenedDialog).getByRole("button", {
        name: "Download backup JSON",
      }),
    ).toBeTruthy();

    fireEvent.click(reopenedCheckbox);
    expect(reopenedConfirm.disabled).toBe(false);
    fireEvent.click(reopenedConfirm);
    expect(onResetAllData).toHaveBeenCalledTimes(1);
    expect(document.body.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);
  });

  it("resets App state, clears all localStorage keys, returns to onboarding, and persists a fresh capsule", () => {
    const seededState = buildSeededState();
    const syncMetadata: SyncMetadata = {
      syncSchemaVersion: SYNC_SCHEMA_VERSION,
      providerId: "google-drive",
      fileRef: {
        id: "drive-file-1",
        name: "Lesswear wardrobe.json",
        modifiedTime: "2026-12-01T10:00:00.000Z",
      },
    };
    window.localStorage.setItem(STORAGE_KEY, exportStateJson(seededState));
    window.localStorage.setItem(
      LEGACY_STORAGE_KEY,
      exportStateJson(seededState),
    );
    window.localStorage.setItem(SYNC_STORAGE_KEY, JSON.stringify(syncMetadata));

    render(createElement(App));

    fireEvent.click(screen.getByRole("button", { name: "Profile" }));
    expect(
      screen.getByRole("heading", { name: "Profile", level: 1 }),
    ).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Reset all data" }));
    const dialog = screen.getByRole("alertdialog");
    fireEvent.click(
      within(dialog).getByRole("checkbox", {
        name: /permanently clears all local Lesswear data/i,
      }),
    );
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Reset all data" }),
    );

    expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();
    expect(window.localStorage.getItem(LEGACY_STORAGE_KEY)).toBeNull();
    expect(window.localStorage.getItem(SYNC_STORAGE_KEY)).toBeNull();
    expect(
      screen.getByRole("heading", { name: "Build a deliberate wardrobe" }),
    ).toBeTruthy();
    expect(window.scrollTo).toHaveBeenCalledWith(0, 0);

    // Complete onboarding cleanly and verify fresh Wardrobe persistence
    fireEvent.click(screen.getByRole("button", { name: /^Continue$/i }));
    fireEvent.click(
      screen.getByRole("button", { name: "Load Starter Capsule" }),
    );

    expect(
      screen.getByRole("heading", { name: "Wardrobe", level: 1 }),
    ).toBeTruthy();
    const savedRaw = window.localStorage.getItem(STORAGE_KEY);
    expect(savedRaw).not.toBeNull();
    const reloaded = loadAppState();
    expect(reloaded.storageError).toBeNull();
    expect(reloaded.state.seeded).toBe(true);
    expect(reloaded.state.items.length).toBeGreaterThan(0);
  });

  it("shows StorageErrorBanner, keeps user in Profile, and preserves sync metadata when localStorage.removeItem throws", () => {
    const seededState = buildSeededState();
    const syncMetadata: SyncMetadata = {
      syncSchemaVersion: SYNC_SCHEMA_VERSION,
      providerId: "google-drive",
      fileRef: {
        id: "drive-file-1",
        name: "Lesswear wardrobe.json",
        modifiedTime: "2026-12-01T10:00:00.000Z",
      },
    };
    const serializedSync = JSON.stringify(syncMetadata);
    window.localStorage.setItem(STORAGE_KEY, exportStateJson(seededState));
    window.localStorage.setItem(SYNC_STORAGE_KEY, serializedSync);

    render(createElement(App));

    fireEvent.click(screen.getByRole("button", { name: "Profile" }));
    fireEvent.click(screen.getByRole("button", { name: "Reset all data" }));

    const dialog = screen.getByRole("alertdialog");
    fireEvent.click(
      within(dialog).getByRole("checkbox", {
        name: /permanently clears all local Lesswear data/i,
      }),
    );

    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => {
      throw new Error("Removal blocked");
    });

    fireEvent.click(
      within(dialog).getByRole("button", { name: "Reset all data" }),
    );

    const alert = screen.getByRole("alert");
    expect(alert.textContent).toContain("Removal blocked");
    expect(
      screen.queryByRole("heading", { name: "Build a deliberate wardrobe" }),
    ).toBeNull();
    expect(
      screen.getByRole("heading", { name: "Profile", level: 1 }),
    ).toBeTruthy();
    expect(window.localStorage.getItem(SYNC_STORAGE_KEY)).toBe(serializedSync);
  });

  it("invalidates pending JSON imports when reset occurs or ReferenceView unmounts, while preserving normal imports", async () => {
    const state = buildSeededState();
    const backupJson = exportStateJson(state);

    // 1. Normal import completes without an intervening reset
    const onNormalImport = vi.fn(() => ({ ok: true as const, state }));
    const normalView = render(
      createElement(ReferenceView, {
        state,
        onUpdateProfile: vi.fn(),
        onResetAndReseed: vi.fn(),
        onResetAllData: vi.fn(),
        onSyncRoutine: vi.fn(),
        onExportJson: () => backupJson,
        onImportJson: onNormalImport,
      }),
    );

    const normalFile = new File([backupJson], "backup.json", {
      type: "application/json",
    });
    Object.defineProperty(normalFile, "text", {
      value: () => Promise.resolve(backupJson),
    });
    fireEvent.change(screen.getByLabelText("Import wardrobe backup JSON"), {
      target: { files: [normalFile] },
    });

    await waitFor(() => {
      expect(onNormalImport).toHaveBeenCalledWith(backupJson);
    });
    expect(
      screen.getByText(
        `Imported ${state.items.length} ${state.items.length === 1 ? "item" : "items"} from backup.`,
      ),
    ).toBeTruthy();
    normalView.unmount();

    // 2. Pending file.text() interrupted by reset does not call onImportJson
    let resolveAfterReset!: (value: string) => void;
    const deferredResetFile = new File([backupJson], "deferred-reset.json", {
      type: "application/json",
    });
    Object.defineProperty(deferredResetFile, "text", {
      value: () =>
        new Promise<string>((resolve) => {
          resolveAfterReset = resolve;
        }),
    });

    const onImportAfterReset = vi.fn(() => ({ ok: true as const, state }));
    const onResetAllData = vi.fn();
    const resetView = render(
      createElement(ReferenceView, {
        state,
        onUpdateProfile: vi.fn(),
        onResetAndReseed: vi.fn(),
        onResetAllData,
        onSyncRoutine: vi.fn(),
        onExportJson: () => backupJson,
        onImportJson: onImportAfterReset,
      }),
    );

    fireEvent.change(screen.getByLabelText("Import wardrobe backup JSON"), {
      target: { files: [deferredResetFile] },
    });

    fireEvent.click(screen.getByRole("button", { name: "Reset all data" }));
    const dialog = screen.getByRole("alertdialog");
    fireEvent.click(
      within(dialog).getByRole("checkbox", {
        name: /permanently clears all local Lesswear data/i,
      }),
    );
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Reset all data" }),
    );
    expect(onResetAllData).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveAfterReset(backupJson);
      await Promise.resolve();
    });
    expect(onImportAfterReset).not.toHaveBeenCalled();
    resetView.unmount();

    // 3. Pending file.text() interrupted by unmount (e.g., hard reset switching to onboarding) never restores data
    let resolveAfterUnmount!: (value: string) => void;
    const deferredUnmountFile = new File(
      [backupJson],
      "deferred-unmount.json",
      {
        type: "application/json",
      },
    );
    Object.defineProperty(deferredUnmountFile, "text", {
      value: () =>
        new Promise<string>((resolve) => {
          resolveAfterUnmount = resolve;
        }),
    });

    window.localStorage.setItem(STORAGE_KEY, backupJson);
    render(createElement(App));
    fireEvent.click(screen.getByRole("button", { name: "Profile" }));
    fireEvent.change(screen.getByLabelText("Import wardrobe backup JSON"), {
      target: { files: [deferredUnmountFile] },
    });

    fireEvent.click(screen.getByRole("button", { name: "Reset all data" }));
    const appDialog = screen.getByRole("alertdialog");
    fireEvent.click(
      within(appDialog).getByRole("checkbox", {
        name: /permanently clears all local Lesswear data/i,
      }),
    );
    fireEvent.click(
      within(appDialog).getByRole("button", { name: "Reset all data" }),
    );

    expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();
    expect(
      screen.getByRole("heading", { name: "Build a deliberate wardrobe" }),
    ).toBeTruthy();

    await act(async () => {
      resolveAfterUnmount(backupJson);
      await Promise.resolve();
    });
    expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();
    expect(
      screen.getByRole("heading", { name: "Build a deliberate wardrobe" }),
    ).toBeTruthy();
  });

  it("blocks reset while a Drive save is pending so completed saves cannot restore a cleared link", async () => {
    const provider = STORAGE_PROVIDERS[0];
    expect(provider).toBeDefined();
    if (!provider) {
      return;
    }

    const seededState = buildSeededState();
    const initialJson = exportStateJson(seededState);
    window.localStorage.setItem(STORAGE_KEY, initialJson);

    let resolveCreate!: (result: StorageResult<RemoteFileRef>) => void;
    vi.spyOn(provider, "isConfigured", "get").mockReturnValue(true);
    vi.spyOn(provider, "connect").mockResolvedValue({
      ok: true,
      value: null,
    });
    vi.spyOn(provider, "listFiles").mockResolvedValue({
      ok: true,
      value: [],
    });
    vi.spyOn(provider, "createFile").mockImplementation(
      () =>
        new Promise<StorageResult<RemoteFileRef>>((resolve) => {
          resolveCreate = resolve;
        }),
    );

    render(createElement(App));
    fireEvent.click(screen.getByRole("button", { name: "Profile" }));

    fireEvent.click(
      screen.getByRole("button", { name: "Connect Google Drive" }),
    );
    const saveButton = await screen.findByRole("button", {
      name: "Save to Drive",
    });

    fireEvent.click(saveButton);

    const resetButton = screen.getByRole("button", {
      name: "Reset all data",
    }) as HTMLButtonElement;
    expect(resetButton.disabled).toBe(true);
    expect(
      screen.getByText(
        "Finish the active Google Drive sync before resetting local data.",
      ),
    ).toBeTruthy();

    // Clicking disabled Reset does not open the dialog or clear state
    fireEvent.click(resetButton);
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(initialJson);

    // Complete the pending Drive save, then reset cleanly and verify link stays cleared
    await act(async () => {
      resolveCreate({
        ok: true,
        value: {
          id: "drive-file-deferred",
          name: "Lesswear wardrobe.json",
          modifiedTime: "2026-12-09T12:00:00.000Z",
        },
      });
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(resetButton.disabled).toBe(false);
      expect(window.localStorage.getItem(SYNC_STORAGE_KEY)).not.toBeNull();
    });

    fireEvent.click(resetButton);
    const dialog = screen.getByRole("alertdialog");
    fireEvent.click(
      within(dialog).getByRole("checkbox", {
        name: /permanently clears all local Lesswear data/i,
      }),
    );
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Reset all data" }),
    );

    expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();
    expect(window.localStorage.getItem(SYNC_STORAGE_KEY)).toBeNull();
    expect(
      screen.getByRole("heading", { name: "Build a deliberate wardrobe" }),
    ).toBeTruthy();
  });

  it("ignores a pending file import when leaving Profile for Wardrobe without confirming reset", async () => {
    const initialState: AppState = {
      ...createDefaultState("mid-cool"),
      seeded: true,
      items: buildStarterCapsule("mid-cool"),
    };
    const otherState: AppState = {
      ...createDefaultState("mid-warm"),
      seeded: true,
      items: buildStarterCapsule("mid-warm"),
    };
    const initialJson = exportStateJson(initialState);
    const otherJson = exportStateJson(otherState);

    let resolveFileText: (value: string) => void = () => {};
    const pendingFile = new File([otherJson], "other.json", {
      type: "application/json",
    });
    Object.defineProperty(pendingFile, "text", {
      value: () =>
        new Promise<string>((resolve) => {
          resolveFileText = resolve;
        }),
    });

    window.localStorage.setItem(STORAGE_KEY, initialJson);
    render(createElement(App));
    fireEvent.click(screen.getByRole("button", { name: "Profile" }));
    fireEvent.change(screen.getByLabelText("Import wardrobe backup JSON"), {
      target: { files: [pendingFile] },
    });

    // Navigate away to Wardrobe (unmounts ReferenceView) without confirming reset
    fireEvent.click(screen.getByRole("button", { name: "Wardrobe" }));
    expect(screen.getByRole("heading", { name: /Wardrobe/i })).toBeTruthy();

    await act(async () => {
      resolveFileText(otherJson);
      await Promise.resolve();
    });

    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(initialJson);
    expect(loadAppState().state.profile.activePaletteId).toBe("mid-cool");
  });

  it("preserves a pending file import when reset fails so the import can still complete", async () => {
    const initialState: AppState = {
      ...createDefaultState("mid-cool"),
      seeded: true,
      items: buildStarterCapsule("mid-cool"),
    };
    const importedState: AppState = {
      ...createDefaultState("mid-warm"),
      seeded: true,
      items: buildStarterCapsule("mid-warm"),
    };
    const initialJson = exportStateJson(initialState);
    const importedJson = exportStateJson(importedState);

    let resolveFileText: (value: string) => void = () => {};
    const pendingFile = new File([importedJson], "backup.json", {
      type: "application/json",
    });
    Object.defineProperty(pendingFile, "text", {
      value: () =>
        new Promise<string>((resolve) => {
          resolveFileText = resolve;
        }),
    });

    window.localStorage.setItem(STORAGE_KEY, initialJson);
    render(createElement(App));
    fireEvent.click(screen.getByRole("button", { name: "Profile" }));
    fireEvent.change(screen.getByLabelText("Import wardrobe backup JSON"), {
      target: { files: [pendingFile] },
    });

    const removeSpy = vi
      .spyOn(Storage.prototype, "removeItem")
      .mockImplementation(() => {
        throw new Error("ResetBlocked");
      });

    fireEvent.click(screen.getByRole("button", { name: "Reset all data" }));
    const dialog = screen.getByRole("alertdialog");
    fireEvent.click(
      within(dialog).getByRole("checkbox", {
        name: /permanently clears all local Lesswear data/i,
      }),
    );
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Reset all data" }),
    );

    expect(screen.getByRole("alert").textContent).toContain("ResetBlocked");
    removeSpy.mockRestore();

    await act(async () => {
      resolveFileText(importedJson);
      await Promise.resolve();
    });

    expect(loadAppState().state.profile.activePaletteId).toBe("mid-warm");
  });

  it("reports failed sync-link cleanup on onboarding and retries without deleting remote files", () => {
    const initialState: AppState = {
      ...createDefaultState("mid-cool"),
      seeded: true,
      items: buildStarterCapsule("mid-cool"),
    };
    const syncMetadata: SyncMetadata = {
      syncSchemaVersion: SYNC_SCHEMA_VERSION,
      providerId: "google-drive",
      fileRef: {
        id: "drive-file-1",
        name: "Lesswear wardrobe.json",
        modifiedTime: "2026-12-01T10:00:00.000Z",
      },
    };
    window.localStorage.setItem(STORAGE_KEY, exportStateJson(initialState));
    window.localStorage.setItem(SYNC_STORAGE_KEY, JSON.stringify(syncMetadata));

    const originalRemoveItem = Storage.prototype.removeItem;
    const removeSpy = vi
      .spyOn(Storage.prototype, "removeItem")
      .mockImplementation(function (this: Storage, key: string) {
        if (key === SYNC_STORAGE_KEY) {
          throw new Error("SyncRemoveDenied");
        }
        originalRemoveItem.call(this, key);
      });

    render(createElement(App));
    fireEvent.click(screen.getByRole("button", { name: "Profile" }));
    fireEvent.click(screen.getByRole("button", { name: "Reset all data" }));
    const dialog = screen.getByRole("alertdialog");
    fireEvent.click(
      within(dialog).getByRole("checkbox", {
        name: /permanently clears all local Lesswear data/i,
      }),
    );
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Reset all data" }),
    );

    // Wardrobe cleared -> onboarding shown, with partial-cleanup alert and retry
    expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();
    expect(window.localStorage.getItem(SYNC_STORAGE_KEY)).not.toBeNull();
    expect(
      screen.getByRole("heading", { name: "Build a deliberate wardrobe" }),
    ).toBeTruthy();
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toContain("Sync link still saved");
    expect(alert.textContent).toContain("SyncRemoveDenied");

    removeSpy.mockRestore();
    fireEvent.click(
      within(alert).getByRole("button", { name: "Retry sync cleanup" }),
    );
    expect(window.localStorage.getItem(SYNC_STORAGE_KEY)).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("clears backup status and acknowledgment if the wardrobe state changes while the reset dialog is open", () => {
    const createObjectURL = vi.fn(() => "blob:mock");
    const revokeObjectURL = vi.fn();
    vi.stubGlobal("URL", {
      ...URL,
      createObjectURL,
      revokeObjectURL,
    });
    const anchorClickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {});

    const initialState: AppState = {
      ...createDefaultState("mid-cool"),
      seeded: true,
      items: buildStarterCapsule("mid-cool"),
    };
    const updatedState: AppState = {
      ...createDefaultState("mid-warm"),
      seeded: true,
      items: buildStarterCapsule("mid-warm"),
    };

    const props = {
      state: initialState,
      onUpdateProfile: vi.fn(),
      onResetAndReseed: vi.fn(),
      onResetAllData: vi.fn(() => true),
      onSyncRoutine: vi.fn(),
      onExportJson: () => exportStateJson(initialState),
      onImportJson: () => ({ ok: true as const, state: initialState }),
    };

    const { rerender } = render(createElement(ReferenceView, props));
    fireEvent.click(screen.getByRole("button", { name: "Reset all data" }));
    const dialog = screen.getByRole("alertdialog");
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Download backup JSON" }),
    );
    const ackCheckbox = within(dialog).getByRole("checkbox", {
      name: /permanently clears all local Lesswear data/i,
    }) as HTMLInputElement;
    fireEvent.click(ackCheckbox);
    expect(ackCheckbox.checked).toBe(true);
    expect(
      within(dialog).getByRole("button", {
        name: "Backup download requested",
      }),
    ).toBeTruthy();

    rerender(
      createElement(ReferenceView, {
        ...props,
        state: updatedState,
      }),
    );

    expect(
      (
        within(dialog).getByRole("checkbox", {
          name: /permanently clears all local Lesswear data/i,
        }) as HTMLInputElement
      ).checked,
    ).toBe(false);
    expect(
      within(dialog).getByRole("button", { name: "Download backup JSON" }),
    ).toBeTruthy();
    expect(
      (
        within(dialog).getByRole("button", {
          name: "Reset all data",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);

    anchorClickSpy.mockRestore();
  });
});
