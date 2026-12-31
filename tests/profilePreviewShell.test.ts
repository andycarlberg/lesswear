import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ProfilePreviewDialogProps } from "@/components/preview/ProfilePreviewDialog";
import { ProfilePreviewDialog } from "@/components/preview/ProfilePreviewDialog";
import {
  buildCapsulePreview,
  buildClosetImpact,
  type PreviewSettings,
} from "@/lib/profilePreview";
import {
  buildSeededCloset,
  hasActiveRoutineTier,
  isSockGarmentType,
} from "@/lib/seeding";
import type {
  ItemStatus,
  StarterRoutine,
  WardrobeItem,
} from "@/types/wardrobe";

const FOUR_SEASON_EVERYDAY: StarterRoutine = {
  coverage: {
    lounge: "7-10-days",
    everyday: "3-5-days",
    "smart-casual": "1-2-days",
    "business-casual": "rarely",
    formal: "never",
  },
  climate: "four-season",
};

const OFFICE_HEAVY: StarterRoutine = {
  coverage: {
    lounge: "rarely",
    everyday: "1-2-days",
    "smart-casual": "3-5-days",
    "business-casual": "3-5-days",
    formal: "1-2-days",
  },
  climate: "mostly-cold",
};

const ALL_NEVER_ROUTINE: StarterRoutine = {
  coverage: {
    lounge: "never",
    everyday: "never",
    "smart-casual": "never",
    "business-casual": "never",
    formal: "never",
  },
  climate: "four-season",
};

const MID_COOL_SETTINGS: PreviewSettings = {
  paletteId: "mid-cool",
  colorAppetite: "balanced",
  vibrancy: "muted",
  harmony: "balanced",
  track: "menswear",
  routine: FOUR_SEASON_EVERYDAY,
};

afterEach(() => {
  cleanup();
});

function renderPreviewDialog(
  overrides: Partial<ProfilePreviewDialogProps> = {},
) {
  const props: ProfilePreviewDialogProps = {
    open: true,
    onOpenChange: vi.fn(),
    mode: "profile",
    initialSettings: MID_COOL_SETTINGS,
    onCommit: vi.fn(),
    onDiscard: vi.fn(),
    ...overrides,
  };
  return render(createElement(ProfilePreviewDialog, props));
}

describe("ProfilePreviewDialog shell", () => {
  it("renders both modes with the mode-specific banner and capsule cards", () => {
    renderPreviewDialog({ mode: "profile" });
    expect(
      screen.getByText("Previewing — your saved wardrobe hasn't changed"),
    ).toBeTruthy();
    expect(
      screen.getByRole("heading", { name: "Wardrobe preview" }),
    ).toBeTruthy();
    const capsuleTitle =
      buildCapsulePreview(MID_COOL_SETTINGS).closet[0]?.title;
    if (capsuleTitle === undefined) {
      throw new Error("seeded capsule must contain at least one item");
    }
    expect(screen.getAllByText(capsuleTitle).length).toBeGreaterThan(0);

    cleanup();
    renderPreviewDialog({ mode: "onboarding" });
    expect(
      screen.getByText("Previewing — nothing has been saved yet"),
    ).toBeTruthy();
    expect(screen.getAllByText(capsuleTitle).length).toBeGreaterThan(0);
  });

  it("shows the two-tab tablist only in profile mode", () => {
    renderPreviewDialog({ mode: "profile" });
    const tablist = screen.getByRole("tablist");
    expect(within(tablist).getAllByRole("tab")).toHaveLength(2);
    expect(
      screen
        .getByRole("tab", { name: "Generated Capsule" })
        .getAttribute("aria-selected"),
    ).toBe("true");
    expect(
      screen
        .getByRole("tab", { name: "Impact on My Closet" })
        .getAttribute("aria-selected"),
    ).toBe("false");

    cleanup();
    renderPreviewDialog({ mode: "onboarding" });
    expect(screen.queryByRole("tablist")).toBeNull();
    expect(screen.queryByRole("tab")).toBeNull();
  });

  it("moves tab selection and focus with ArrowLeft/ArrowRight/Home/End", () => {
    renderPreviewDialog({ mode: "profile" });
    const capsuleTab = screen.getByRole("tab", {
      name: "Generated Capsule",
    });
    const impactTab = screen.getByRole("tab", {
      name: "Impact on My Closet",
    });

    capsuleTab.focus();
    fireEvent.keyDown(capsuleTab, { key: "ArrowRight" });
    expect(impactTab.getAttribute("aria-selected")).toBe("true");
    expect(document.activeElement).toBe(impactTab);
    let panel = screen.getByRole("tabpanel");
    expect(panel.getAttribute("aria-labelledby")).toBe(
      impactTab.getAttribute("id"),
    );

    fireEvent.keyDown(impactTab, { key: "ArrowLeft" });
    expect(capsuleTab.getAttribute("aria-selected")).toBe("true");
    expect(document.activeElement).toBe(capsuleTab);
    panel = screen.getByRole("tabpanel");
    expect(panel.getAttribute("aria-labelledby")).toBe(
      capsuleTab.getAttribute("id"),
    );

    // Wrap-around from the first tab lands on the last.
    fireEvent.keyDown(capsuleTab, { key: "ArrowLeft" });
    expect(impactTab.getAttribute("aria-selected")).toBe("true");
    expect(document.activeElement).toBe(impactTab);

    // Home from the last tab returns to the first.
    fireEvent.keyDown(impactTab, { key: "Home" });
    expect(capsuleTab.getAttribute("aria-selected")).toBe("true");
    expect(document.activeElement).toBe(capsuleTab);

    // End from the FIRST tab must move selection and focus to the last —
    // asserted from the capsule tab itself, so an implementation that
    // ignores End fails here instead of riding the earlier ArrowLeft wrap.
    fireEvent.keyDown(capsuleTab, { key: "End" });
    expect(impactTab.getAttribute("aria-selected")).toBe("true");
    expect(document.activeElement).toBe(impactTab);
  });

  it("makes the active tab panel focusable so Tab from the active tab reaches the preview content", () => {
    renderPreviewDialog({ mode: "profile" });
    // Only the active tab's panel mounts (#220), so both panels are audited
    // by activating each tab in turn.
    const expectActivePanelFocusable = (tab: HTMLElement): void => {
      const panelId = tab.getAttribute("aria-controls");
      if (!panelId) {
        throw new Error("every tab names its panel via aria-controls");
      }
      const panel = document.getElementById(panelId);
      if (!panel) {
        throw new Error(`expected the active panel "${panelId}" to be mounted`);
      }
      // W3C tabs pattern: a panel without focusable content is itself
      // focusable (tabIndex={0}), so Tab from the active tab lands in the
      // preview content rather than skipping to the footer.
      expect(panel.getAttribute("tabindex")).toBe("0");
      panel.focus();
      expect(document.activeElement).toBe(panel);
    };

    expectActivePanelFocusable(
      screen.getByRole("tab", { name: "Generated Capsule" }),
    );

    fireEvent.click(screen.getByRole("tab", { name: "Impact on My Closet" }));
    expectActivePanelFocusable(
      screen.getByRole("tab", { name: "Impact on My Closet" }),
    );
  });

  it("updates the capsule grid live when the palette is switched inside the preview", () => {
    renderPreviewDialog({ mode: "profile" });
    const beforePlan = buildCapsulePreview(MID_COOL_SETTINGS);
    const afterSettings: PreviewSettings = {
      ...MID_COOL_SETTINGS,
      paletteId: "light-warm",
    };
    const afterPlan = buildCapsulePreview(afterSettings);
    const beforeTitles = new Set(beforePlan.closet.map((item) => item.title));
    const afterTitles = new Set(afterPlan.closet.map((item) => item.title));
    const arrivedTitle = afterPlan.closet.find(
      (item) => !beforeTitles.has(item.title),
    )?.title;
    const departedTitle = beforePlan.closet.find(
      (item) => !afterTitles.has(item.title),
    )?.title;
    // Positive controls: the pin is only meaningful when the two capsules
    // actually differ by title.
    expect(arrivedTitle).toBeDefined();
    expect(departedTitle).toBeDefined();
    if (arrivedTitle === undefined || departedTitle === undefined) {
      throw new Error("palette switch must visibly change the capsule");
    }

    fireEvent.click(screen.getByRole("button", { name: /Light Warm/ }));
    expect(screen.getAllByText(arrivedTitle).length).toBeGreaterThan(0);
    expect(screen.queryByText(departedTitle)).toBeNull();
  });

  it("never commits or discards from control interactions", () => {
    const onCommit = vi.fn();
    const onDiscard = vi.fn();
    renderPreviewDialog({ mode: "profile", onCommit, onDiscard });

    fireEvent.click(screen.getByRole("button", { name: /Womenswear/ }));
    fireEvent.click(screen.getByRole("button", { name: /Deep Warm/ }));
    fireEvent.click(screen.getByRole("button", { name: /Deep & rich/ }));
    fireEvent.click(
      screen.getByRole("button", { name: "Everyday: 7–10 days" }),
    );
    fireEvent.click(screen.getByRole("button", { name: /Mostly Warm/ }));

    expect(onCommit).not.toHaveBeenCalled();
    expect(onDiscard).not.toHaveBeenCalled();
  });

  it("keeps Apply changes disabled while clean and commits the exact draft once when dirty", () => {
    const onCommit = vi.fn();
    renderPreviewDialog({ mode: "profile", onCommit });
    const applyButton = screen.getByRole("button", {
      name: "Apply changes",
    }) as HTMLButtonElement;
    expect(applyButton.disabled).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: /Crisp Warm/ }));
    expect(applyButton.disabled).toBe(false);

    fireEvent.click(applyButton);
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit).toHaveBeenCalledWith({
      ...MID_COOL_SETTINGS,
      paletteId: "crisp-warm",
    });
  });

  it("calls onDiscard exactly once from Discard and leaves closing to the entry", () => {
    const onCommit = vi.fn();
    const onDiscard = vi.fn();
    renderPreviewDialog({ mode: "profile", onCommit, onDiscard });

    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(onDiscard).toHaveBeenCalledTimes(1);
    expect(onCommit).not.toHaveBeenCalled();
    // The shell never closes itself — the entry owns closing, so the
    // takeover (banner included) is still mounted after the callback.
    expect(
      screen.getByText("Previewing — your saved wardrobe hasn't changed"),
    ).toBeTruthy();
  });

  it("gates the onboarding commit on hasActiveRoutineTier and commits the exact draft", () => {
    const onCommit = vi.fn();
    const onboardingSettings: PreviewSettings = {
      ...MID_COOL_SETTINGS,
      routine: ALL_NEVER_ROUTINE,
    };
    renderPreviewDialog({
      mode: "onboarding",
      initialSettings: onboardingSettings,
      onCommit,
    });
    const startButton = screen.getByRole("button", {
      name: "Start with this wardrobe",
    }) as HTMLButtonElement;

    expect(hasActiveRoutineTier(ALL_NEVER_ROUTINE)).toBe(false);
    expect(startButton.disabled).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "Everyday: 3–5 days" }));
    const activeRoutine: StarterRoutine = {
      ...ALL_NEVER_ROUTINE,
      coverage: { ...ALL_NEVER_ROUTINE.coverage, everyday: "3-5-days" },
    };
    expect(hasActiveRoutineTier(activeRoutine)).toBe(true);
    expect(startButton.disabled).toBe(false);

    fireEvent.click(startButton);
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit).toHaveBeenCalledWith({
      ...onboardingSettings,
      routine: activeRoutine,
    });
  });

  it("renders the impact tab as informational-only lists over the plan", () => {
    const items = buildImpactItems();
    const plan = buildClosetImpact(MID_COOL_SETTINGS, items);
    renderPreviewDialog({ mode: "profile", existingItems: items });

    fireEvent.click(screen.getByRole("tab", { name: "Impact on My Closet" }));

    expect(plan.offPaletteItems.length).toBeGreaterThan(0);
    const preservedLine = screen.getByText(/Staying as-is:/);
    expect(preservedLine.textContent ?? "").toContain(
      `${plan.preserved.ownedCount} owned`,
    );
    expect(preservedLine.textContent ?? "").toContain(
      `${plan.preserved.keptCount} kept by you`,
    );
    // The preservation tally never promises protection from routine
    // syncing: unbought seeded pieces can still be trimmed (review #220).
    expect(preservedLine.textContent ?? "").toContain(
      "trimmed by the routine slot updates",
    );

    const flagged = plan.offPaletteItems[0];
    if (flagged === undefined) {
      throw new Error("impact oracle promised an off-palette row");
    }
    expect(screen.getAllByText(flagged.title).length).toBeGreaterThan(0);

    // No parallel editable state: the impact panel offers no actions.
    const panel = screen.getByRole("tabpanel");
    expect(within(panel).queryByRole("button")).toBeNull();
  });

  it("does not advertise routine syncing when the previewed routine has no active tier", () => {
    const items = buildImpactItems();
    const inactiveSettings: PreviewSettings = {
      ...MID_COOL_SETTINGS,
      routine: ALL_NEVER_ROUTINE,
    };
    // Positive control: the inactive routine still produces sync updates, so
    // the copy pin below distinguishes gated copy from an empty plan.
    const plan = buildClosetImpact(inactiveSettings, items);
    expect(
      plan.routineSyncPlan.toAdd.length +
        plan.routineSyncPlan.toRemoveIds.length +
        plan.routineSyncPlan.sockTargetUpdates.length,
    ).toBeGreaterThan(0);

    renderPreviewDialog({
      mode: "profile",
      initialSettings: inactiveSettings,
      existingItems: items,
    });
    fireEvent.click(screen.getByRole("tab", { name: "Impact on My Closet" }));

    // Profile disables routine sync for all-Never routines, so the panel
    // must not present the removal count as an available next step.
    expect(screen.queryByText(/Syncing this routine afterward/)).toBeNull();
    expect(screen.getByText(/Routine syncing is unavailable/)).toBeTruthy();
  });

  it("keeps the preview shell sources free of browser IO references", () => {
    const projectRoot = resolve(".");
    for (const fileName of [
      "ProfilePreviewDialog.tsx",
      "PreviewCapsuleGrid.tsx",
      "PreviewImpactPanel.tsx",
    ] as const) {
      const source = readFileSync(
        join(projectRoot, "src", "components", "preview", fileName),
        "utf8",
      );
      expect(source, `${fileName} references browser IO`).not.toMatch(
        /\b(localStorage|sessionStorage)\b|\bwindow\.|\bdocument\.|\bnavigator\b/,
      );
    }
  });
});

/**
 * Mixed-status, partly kept, off-palette wardrobe seeded from a different
 * palette and routine than the draft, so every impact list has real rows.
 */
function buildImpactItems(): WardrobeItem[] {
  const closet = buildSeededCloset(
    "light-warm",
    OFFICE_HEAVY,
    "balanced",
    { vibrancy: "muted", harmony: "balanced" },
    "menswear",
  );
  const statuses: readonly ItemStatus[] = ["Owned", "Upgrade"];
  return closet.map((item, index) => {
    if (isSockGarmentType(item.garmentType)) {
      return { ...item };
    }
    if (index % 4 === 0) {
      return { ...item, colorEdited: true };
    }
    const status = statuses[index % statuses.length] ?? "Need";
    return { ...item, status };
  });
}
