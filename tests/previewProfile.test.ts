import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ReferenceView } from "../src/components/ReferenceView";
import { DEFAULT_COLOR_APPETITE } from "../src/data/palettes";
import { findOffPaletteItems } from "../src/lib/paletteCohesion";
import {
  DEFAULT_PALETTE_HARMONY,
  DEFAULT_PALETTE_VIBRANCY,
} from "../src/lib/paletteTuning";
import { buildSeededCloset, resolvePalette } from "../src/lib/seeding";
import { createDefaultState } from "../src/lib/storage";
import type {
  AppState,
  ReferenceProfile,
  StarterRoutine,
  WardrobeItem,
} from "../src/types/wardrobe";

const FIXTURE_ROUTINE: StarterRoutine = {
  coverage: {
    lounge: "3-5-days",
    everyday: "3-5-days",
    "smart-casual": "1-2-days",
    "business-casual": "never",
    formal: "never",
  },
  climate: "four-season",
};

// Off mid-cool's cool swatch set by hex (cohesion matches normalized hex, not
// name), so the fixture item is genuinely flagged for the menswear track.
const OFF_PALETTE_HEX = "#B8654A";

function makeOffPaletteItem(
  overrides: Partial<WardrobeItem> & { id: string; title: string },
): WardrobeItem {
  return {
    category: "Base Tops",
    garmentType: "crewneck-tee",
    colorName: "Terracotta",
    colorHex: OFF_PALETTE_HEX,
    season: "Year-Round",
    status: "Owned",
    notes: "",
    ...overrides,
  };
}

function buildFixtureItems(): WardrobeItem[] {
  return [
    ...buildSeededCloset(
      "mid-cool",
      FIXTURE_ROUTINE,
      DEFAULT_COLOR_APPETITE,
      undefined,
      "menswear",
    ),
  ];
}

function buildProfileState(items: WardrobeItem[]): AppState {
  const baseState = createDefaultState("mid-cool");
  return {
    ...baseState,
    seeded: true,
    items,
    profile: {
      ...baseState.profile,
      colorAppetite: DEFAULT_COLOR_APPETITE,
      paletteVibrancy: DEFAULT_PALETTE_VIBRANCY,
      paletteHarmony: DEFAULT_PALETTE_HARMONY,
      wardrobeTrack: "menswear",
      starterRoutine: FIXTURE_ROUTINE,
    },
  };
}

function renderProfileReference(state: AppState) {
  const onUpdateProfile = vi.fn();
  const onResetAndReseed = vi.fn();
  const onSyncRoutine = vi.fn();
  const onSelectItem = vi.fn();
  const onRecolorItems = vi.fn();
  const onMarkColorEdited = vi.fn();
  const renderResult = render(
    createElement(ReferenceView, {
      state,
      onUpdateProfile,
      onResetAndReseed,
      onSyncRoutine,
      onExportJson: () => "{}",
      onImportJson: () => ({ ok: true as const, state }),
      onSelectItem,
      onRecolorItems,
      onMarkColorEdited,
    }),
  );
  return {
    ...renderResult,
    onUpdateProfile,
    onResetAndReseed,
    onSyncRoutine,
    onSelectItem,
    onRecolorItems,
    onMarkColorEdited,
  };
}

type ProfileHarness = ReturnType<typeof renderProfileReference>;

function openPreview() {
  fireEvent.click(screen.getByRole("button", { name: "Preview changes" }));
  return within(screen.getByRole("dialog"));
}

/**
 * Real mobile flow (PLP pattern): the settings filter panel is collapsed on
 * open, so draft interactions go through the expander first.
 */
function adjustSettings(view: ReturnType<typeof within>): void {
  const toggle = view.getByRole("button", { name: "Adjust settings" });
  expect(toggle.getAttribute("aria-expanded")).toBe("false");
  fireEvent.click(toggle);
  expect(toggle.getAttribute("aria-expanded")).toBe("true");
}

function assertZeroMutations(harness: ProfileHarness): void {
  expect(harness.onUpdateProfile).not.toHaveBeenCalled();
  expect(harness.onSyncRoutine).not.toHaveBeenCalled();
  expect(harness.onRecolorItems).not.toHaveBeenCalled();
  expect(harness.onResetAndReseed).not.toHaveBeenCalled();
  expect(harness.onMarkColorEdited).not.toHaveBeenCalled();
}

function interactWithPreviewDraft(view: ReturnType<typeof within>): void {
  adjustSettings(view);
  fireEvent.click(view.getByRole("button", { name: /Light Warm/ }));
  fireEvent.click(view.getByRole("button", { name: /More color/ }));
}

afterEach(() => {
  cleanup();
});

describe("ReferenceView Preview changes entry point (#220)", () => {
  it("opens the ephemeral two-tab preview from the quiet entry without mutating anything", () => {
    const harness = renderProfileReference(
      buildProfileState(buildFixtureItems()),
    );

    const trigger = screen.getByRole("button", { name: "Preview changes" });
    expect(trigger.classList.contains("min-h-11")).toBe(true);

    const view = openPreview();
    expect(
      view.getByText("Previewing — your saved wardrobe hasn't changed"),
    ).toBeTruthy();
    const tablist = view.getByRole("tablist");
    expect(within(tablist).getAllByRole("tab")).toHaveLength(2);
    expect(
      within(tablist).getByRole("tab", { name: "Generated Capsule" }),
    ).toBeTruthy();
    expect(
      within(tablist).getByRole("tab", { name: "Impact on My Closet" }),
    ).toBeTruthy();

    // PLP pattern: the settings filter panel is collapsed by default and the
    // wardrobe pane (tablist) lives outside it — main content first.
    const settingsToggle = view.getByRole("button", {
      name: "Adjust settings",
    });
    expect(settingsToggle.getAttribute("aria-expanded")).toBe("false");
    const settingsPanelId = settingsToggle.getAttribute("aria-controls");
    if (!settingsPanelId) {
      throw new Error("the expander must name its panel via aria-controls");
    }
    const settingsPanel = document.getElementById(settingsPanelId);
    if (!settingsPanel) {
      throw new Error("the settings panel must stay mounted");
    }
    expect(settingsPanel.contains(tablist)).toBe(false);
    adjustSettings(view);
    fireEvent.click(view.getByRole("button", { name: "Done" }));
    expect(settingsToggle.getAttribute("aria-expanded")).toBe("false");

    assertZeroMutations(harness);
  });

  it("keeps every preview interaction local — zero profile, sync, or item calls", () => {
    const harness = renderProfileReference(
      buildProfileState(buildFixtureItems()),
    );

    const view = openPreview();
    interactWithPreviewDraft(view);
    fireEvent.click(view.getByRole("button", { name: "Everyday: 7–10 days" }));
    fireEvent.click(view.getByRole("button", { name: /Mostly Cold/i }));

    assertZeroMutations(harness);
  });

  it("closes from Discard with zero mutations", async () => {
    const harness = renderProfileReference(
      buildProfileState(buildFixtureItems()),
    );

    const view = openPreview();
    interactWithPreviewDraft(view);

    fireEvent.click(view.getByRole("button", { name: "Discard" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    assertZeroMutations(harness);

    // Focus returns to the trigger that opened the preview. Radix dispatches
    // close-auto-focus on a deferred macrotask after the unmount flush (the
    // #114 lesson), so the restore needs one tick to land.
    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });
    expect(document.activeElement).toBe(
      screen.getByRole("button", { name: "Preview changes" }),
    );
  });

  it("commits exactly once with only the changed subset and stays disabled while clean", () => {
    const harness = renderProfileReference(
      buildProfileState(buildFixtureItems()),
    );

    const view = openPreview();
    const applyButton = view.getByRole("button", {
      name: "Apply changes",
    }) as HTMLButtonElement;
    expect(applyButton.disabled).toBe(true);

    interactWithPreviewDraft(view);
    expect(applyButton.disabled).toBe(false);
    fireEvent.click(applyButton);

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(harness.onUpdateProfile).toHaveBeenCalledTimes(1);
    const commitCall = harness.onUpdateProfile.mock.calls[0];
    if (!commitCall) {
      throw new Error("onUpdateProfile must be called exactly once");
    }
    const payload = commitCall[0] as Partial<ReferenceProfile>;
    expect(Object.keys(payload).sort()).toEqual([
      "activePaletteId",
      "colorAppetite",
    ]);
    expect(payload).toEqual({
      activePaletteId: "light-warm",
      colorAppetite: "rich",
    });
    expect(payload).not.toHaveProperty("starterRoutine");
    expect(payload).not.toHaveProperty("wardrobeTrack");
    expect(harness.onSyncRoutine).not.toHaveBeenCalled();
    expect(harness.onRecolorItems).not.toHaveBeenCalled();
    expect(harness.onResetAndReseed).not.toHaveBeenCalled();
    expect(harness.onMarkColorEdited).not.toHaveBeenCalled();
  });

  it("commits draft edits against the opening snapshot, never re-committing unchanged fields over a concurrent profile update", () => {
    const baseState = buildProfileState(buildFixtureItems());
    // The concurrent import: the profile's routine changes under the open
    // preview while its items stay the same.
    const importedRoutine: StarterRoutine = {
      coverage: { ...FIXTURE_ROUTINE.coverage, everyday: "7-10-days" },
      climate: "mostly-cold",
    };
    const importedState: AppState = {
      ...baseState,
      profile: { ...baseState.profile, starterRoutine: importedRoutine },
    };
    const harness = renderProfileReference(baseState);

    const view = openPreview();
    interactWithPreviewDraft(view);

    // The import lands while the dialog stays open. The untouched draft
    // routine must NOT be treated as a user edit and re-committed over the
    // imported one.
    harness.rerender(
      createElement(ReferenceView, {
        state: importedState,
        onUpdateProfile: harness.onUpdateProfile,
        onResetAndReseed: harness.onResetAndReseed,
        onSyncRoutine: harness.onSyncRoutine,
        onExportJson: () => "{}",
        onImportJson: () => ({ ok: true as const, state: importedState }),
        onSelectItem: harness.onSelectItem,
        onRecolorItems: harness.onRecolorItems,
        onMarkColorEdited: harness.onMarkColorEdited,
      }),
    );

    fireEvent.click(view.getByRole("button", { name: "Apply changes" }));

    expect(screen.queryByRole("dialog")).toBeNull();
    const commitCall = harness.onUpdateProfile.mock.calls[0];
    if (!commitCall) {
      throw new Error("onUpdateProfile must be called exactly once");
    }
    const payload = commitCall[0] as Partial<ReferenceProfile>;
    // Only the fields the user actually edited relative to the OPENING
    // snapshot; the imported routine survives untouched.
    expect(Object.keys(payload).sort()).toEqual([
      "activePaletteId",
      "colorAppetite",
    ]);
    expect(payload).toEqual({
      activePaletteId: "light-warm",
      colorAppetite: "rich",
    });
    expect(payload).not.toHaveProperty("starterRoutine");
  });

  it("never writes window.localStorage from render through preview interactions and Discard", () => {
    const setItemSpy = vi.spyOn(Storage.prototype, "setItem");
    try {
      const harness = renderProfileReference(
        buildProfileState(buildFixtureItems()),
      );

      const view = openPreview();
      interactWithPreviewDraft(view);
      fireEvent.click(view.getByRole("button", { name: "Discard" }));
      expect(screen.queryByRole("dialog")).toBeNull();

      expect(setItemSpy).not.toHaveBeenCalled();
      assertZeroMutations(harness);
    } finally {
      setItemSpy.mockRestore();
    }
  });

  it("impact tab: a kept colorEdited Owned piece stays under preserved only, while a non-kept off-palette Owned piece is flagged", () => {
    const keptItem = makeOffPaletteItem({
      id: "custom-kept",
      title: "Custom Kept Terracotta Tee",
      colorEdited: true,
    });
    const flaggedItem = makeOffPaletteItem({
      id: "custom-flagged",
      title: "Custom Flagged Terracotta Tee",
    });
    const items = [...buildFixtureItems(), keptItem, flaggedItem];

    // Premise pin: the cohesion planner flags exactly the non-kept item, so
    // the panel assertions below distinguish kept-exclusion from a plan that
    // is simply empty.
    const palette = resolvePalette(
      "mid-cool",
      DEFAULT_COLOR_APPETITE,
      { vibrancy: DEFAULT_PALETTE_VIBRANCY, harmony: DEFAULT_PALETTE_HARMONY },
      "menswear",
    );
    expect(
      findOffPaletteItems(items, palette, "menswear").map((item) => item.id),
    ).toEqual(["custom-flagged"]);

    const harness = renderProfileReference(buildProfileState(items));
    const view = openPreview();
    fireEvent.click(view.getByRole("tab", { name: "Impact on My Closet" }));

    const panel = view.getByRole("tabpanel");
    expect(within(panel).getByText(/1 kept by you/)).toBeTruthy();

    const flaggedHeading = within(panel).getByText(
      "Pieces outside the palette",
    );
    const flaggedSection = flaggedHeading.closest("section");
    if (!flaggedSection) {
      throw new Error("Expected a flagged section to wrap off-palette rows");
    }
    expect(
      within(flaggedSection).getByText("Custom Flagged Terracotta Tee"),
    ).toBeTruthy();

    // Kept pieces render nowhere in the impact panel (the preserved line is
    // count-only) and never enter the Need-only recolor rows.
    expect(within(panel).queryByText("Custom Kept Terracotta Tee")).toBeNull();
    expect(
      within(panel).queryByText("Suggested colors for unbought pieces"),
    ).toBeNull();

    assertZeroMutations(harness);
  });
});
