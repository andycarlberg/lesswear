import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../src/App";
import { clearOnboardingDraft } from "../src/lib/onboardingDraft";
import { buildSeededCloset } from "../src/lib/seeding";
import {
  clearSavedAppState,
  createDefaultState,
  exportStateJson,
  STORAGE_KEY,
} from "../src/lib/storage";
import type { AppState } from "../src/types/wardrobe";

/**
 * App-level zero-write gates for the ephemeral Profile preview (issue #220,
 * ADR 0009): the preview dialog must be IO-pure at the mounted-App boundary —
 * drafting and Discarding never touch persistence, and Apply is the sole
 * commit path, writing exactly the UPDATE_PROFILE change.
 */
function buildSeededState(): AppState {
  const base = createDefaultState("mid-cool");
  const items = buildSeededCloset("mid-cool").map((item, index) => {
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
    seeded: true,
    items,
  };
}

function writesForStorageKey(
  calls: readonly [string, string][],
): readonly [string, string][] {
  return calls.filter(([key]) => key === STORAGE_KEY);
}

describe("Profile preview zero-write gates (#220)", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.scrollTo = vi.fn();
  });

  afterEach(() => {
    cleanup();
    clearSavedAppState();
    clearOnboardingDraft();
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  it("opening, drafting, and Discarding the Profile preview never persists: zero STORAGE_KEY writes and state untouched", () => {
    const seededState = buildSeededState();
    const beforeRaw = exportStateJson(seededState);
    window.localStorage.setItem(STORAGE_KEY, beforeRaw);

    render(createElement(App));

    fireEvent.click(screen.getByRole("button", { name: "Profile" }));
    expect(
      screen.getByRole("heading", { name: "Profile", level: 1 }),
    ).toBeTruthy();

    const setItemSpy = vi.spyOn(Storage.prototype, "setItem");
    try {
      fireEvent.click(screen.getByRole("button", { name: "Preview changes" }));
      const dialog = screen.getByRole("dialog", { name: "Wardrobe preview" });

      // Exercise palette, tuning, and routine draft controls through the
      // PLP expander (the settings panel is collapsed on open): every tweak
      // is dialog-local, so none may reach persistence.
      fireEvent.click(
        within(dialog).getByRole("button", { name: "Adjust settings" }),
      );
      fireEvent.click(
        within(dialog).getByRole("button", { name: /Light Warm/ }),
      );
      fireEvent.click(
        within(dialog).getByRole("button", { name: /Deep & rich/ }),
      );
      fireEvent.click(
        within(dialog).getByRole("button", { name: "Everyday: 7–10 days" }),
      );
      expect(
        within(dialog)
          .getByRole("button", { name: /Light Warm/ })
          .getAttribute("aria-pressed"),
      ).toBe("true");

      fireEvent.click(within(dialog).getByRole("button", { name: "Discard" }));

      expect(
        screen.queryByRole("dialog", { name: "Wardrobe preview" }),
      ).toBeNull();
      expect(
        screen.getByRole("heading", { name: "Profile", level: 1 }),
      ).toBeTruthy();

      expect(
        writesForStorageKey(setItemSpy.mock.calls),
        "Discard must never write the wardrobe storage key",
      ).toHaveLength(0);
      const afterRaw = window.localStorage.getItem(STORAGE_KEY);
      expect(afterRaw).not.toBeNull();
      expect(JSON.parse(afterRaw ?? "null")).toEqual(JSON.parse(beforeRaw));
    } finally {
      setItemSpy.mockRestore();
    }
  });

  it("Apply is the sole commit path: exactly one persistence write carrying only the changed profile field", () => {
    const seededState = buildSeededState();
    window.localStorage.setItem(STORAGE_KEY, exportStateJson(seededState));

    render(createElement(App));

    fireEvent.click(screen.getByRole("button", { name: "Profile" }));
    expect(
      screen.getByRole("heading", { name: "Profile", level: 1 }),
    ).toBeTruthy();

    const setItemSpy = vi.spyOn(Storage.prototype, "setItem");
    try {
      fireEvent.click(screen.getByRole("button", { name: "Preview changes" }));
      const dialog = screen.getByRole("dialog", { name: "Wardrobe preview" });
      fireEvent.click(
        within(dialog).getByRole("button", { name: "Adjust settings" }),
      );
      fireEvent.click(
        within(dialog).getByRole("button", { name: /Crisp Warm/ }),
      );
      fireEvent.click(
        within(dialog).getByRole("button", { name: "Apply changes" }),
      );

      expect(
        screen.queryByRole("dialog", { name: "Wardrobe preview" }),
      ).toBeNull();

      const writes = writesForStorageKey(setItemSpy.mock.calls);
      expect(
        writes,
        "Apply must persist through exactly one UPDATE_PROFILE write",
      ).toHaveLength(1);

      const persistedRaw = window.localStorage.getItem(STORAGE_KEY);
      expect(persistedRaw).not.toBeNull();
      const persisted = JSON.parse(persistedRaw ?? "null") as AppState;
      // The commit is profile-only: the wardrobe and top-level state are
      // byte-for-byte the pre-preview state.
      expect(persisted.items).toEqual(seededState.items);
      expect(persisted.seeded).toBe(true);
      expect(persisted.schemaVersion).toBe(seededState.schemaVersion);
      expect(persisted.profile).toEqual({
        ...seededState.profile,
        activePaletteId: "crisp-warm",
        fieldUpdatedAt: { activePaletteId: expect.any(Number) },
      });
    } finally {
      setItemSpy.mockRestore();
    }
  });

  it("fresh no-storage onboarding: Explore & preview first then Back to guided setup writes nothing", () => {
    const setItemSpy = vi.spyOn(Storage.prototype, "setItem");
    try {
      render(createElement(App));
      expect(
        screen.getByRole("heading", { name: "Build a deliberate wardrobe" }),
      ).toBeTruthy();

      fireEvent.click(
        screen.getByRole("button", { name: /Explore & preview first/i }),
      );
      const dialog = screen.getByRole("dialog", { name: "Wardrobe preview" });

      // Draft inside the preview (via the PLP expander): still nothing to
      // save, nothing written.
      fireEvent.click(
        within(dialog).getByRole("button", { name: "Adjust settings" }),
      );
      fireEvent.click(
        within(dialog).getByRole("button", { name: /Light Warm/ }),
      );
      fireEvent.click(
        within(dialog).getByRole("button", { name: "Back to guided setup" }),
      );

      expect(
        screen.queryByRole("dialog", { name: "Wardrobe preview" }),
      ).toBeNull();
      expect(
        screen.getByRole("heading", { name: "Build a deliberate wardrobe" }),
      ).toBeTruthy();

      expect(
        writesForStorageKey(setItemSpy.mock.calls),
        "the onboarding preview path must never write the wardrobe storage key",
      ).toHaveLength(0);
      expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();
    } finally {
      setItemSpy.mockRestore();
    }
  });
});
