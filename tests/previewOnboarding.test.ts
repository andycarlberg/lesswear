import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OnboardingView } from "@/components/OnboardingView";
import { DEFAULT_STARTER_ROUTINE } from "@/data/routineOptions";
import {
  clearOnboardingDraft,
  ONBOARDING_DRAFT_KEY,
} from "@/lib/onboardingDraft";
import { hasActiveRoutineTier } from "@/lib/seeding";
import type { StarterRoutine } from "@/types/wardrobe";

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

const TIER_LABELS = [
  "Lounge",
  "Everyday",
  "Smart Casual",
  "Business Casual",
  "Formal",
] as const;

function renderOnboarding() {
  const onLoadStarterCapsule = vi.fn();
  const onStartEmpty = vi.fn();
  const renderResult = render(
    createElement(OnboardingView, {
      initialPaletteId: "mid-cool",
      onLoadStarterCapsule,
      onStartEmpty,
    }),
  );
  return { ...renderResult, onLoadStarterCapsule, onStartEmpty };
}

function openPreview() {
  fireEvent.click(
    screen.getByRole("button", { name: /Explore & preview first/i }),
  );
  return within(screen.getByRole("dialog"));
}

/**
 * Real mobile flow (PLP pattern): the settings filter panel is collapsed on
 * open, so every control interaction goes through the expander first.
 */
function adjustSettings(view: ReturnType<typeof within>): void {
  const toggle = view.getByRole("button", { name: "Adjust settings" });
  expect(toggle.getAttribute("aria-expanded")).toBe("false");
  fireEvent.click(toggle);
  expect(toggle.getAttribute("aria-expanded")).toBe("true");
}

function assertZeroSeedCalls(
  onLoadStarterCapsule: ReturnType<typeof vi.fn>,
  onStartEmpty: ReturnType<typeof vi.fn>,
): void {
  expect(onLoadStarterCapsule).not.toHaveBeenCalled();
  expect(onStartEmpty).not.toHaveBeenCalled();
}

describe("OnboardingView Explore & preview first entry point", () => {
  beforeEach(() => {
    window.scrollTo = vi.fn();
  });

  afterEach(() => {
    cleanup();
    clearOnboardingDraft();
  });

  it("offers the quiet preview CTA on both steps and opens the ephemeral preview", () => {
    const { onLoadStarterCapsule, onStartEmpty } = renderOnboarding();

    const stepOneCta = screen.getByRole("button", {
      name: /Explore & preview first/i,
    });
    expect(stepOneCta.classList.contains("min-h-11")).toBe(true);

    let view = openPreview();
    expect(
      view.getByText("Previewing — nothing has been saved yet"),
    ).toBeTruthy();
    expect(view.queryByRole("tablist")).toBeNull();
    // PLP pattern: collapsed settings bar with the draft summary and a
    // working Done collapse.
    adjustSettings(view);
    fireEvent.click(view.getByRole("button", { name: "Done" }));
    expect(
      view
        .getByRole("button", { name: "Adjust settings" })
        .getAttribute("aria-expanded"),
    ).toBe("false");

    fireEvent.click(view.getByRole("button", { name: "Back to guided setup" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    assertZeroSeedCalls(onLoadStarterCapsule, onStartEmpty);

    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(screen.getByText(/Step 2 of 2/i)).toBeTruthy();

    const stepTwoCta = screen.getByRole("button", {
      name: /Explore & preview first/i,
    });
    expect(stepTwoCta.classList.contains("min-h-11")).toBe(true);

    view = openPreview();
    expect(
      view.getByText("Previewing — nothing has been saved yet"),
    ).toBeTruthy();
    expect(view.queryByRole("tablist")).toBeNull();
    assertZeroSeedCalls(onLoadStarterCapsule, onStartEmpty);
  });

  it("makes zero seed calls from preview interactions and commits once positionally with the edited settings", () => {
    const { onLoadStarterCapsule, onStartEmpty } = renderOnboarding();

    const view = openPreview();

    // Palette card, tuning dials, routine tiers, and climate — every control
    // tweaks the dialog's local draft only.
    adjustSettings(view);
    fireEvent.click(view.getByRole("button", { name: /Light Warm/ }));
    fireEvent.click(view.getByRole("button", { name: /Deep & rich/i }));
    fireEvent.click(view.getByRole("button", { name: /Playful contrast/i }));
    fireEvent.click(view.getByRole("button", { name: "Everyday: 7–10 days" }));
    fireEvent.click(view.getByRole("button", { name: /Mostly Cold/i }));

    assertZeroSeedCalls(onLoadStarterCapsule, onStartEmpty);

    const startButton = view.getByRole("button", {
      name: "Start with this wardrobe",
    }) as HTMLButtonElement;
    expect(startButton.disabled).toBe(false);
    fireEvent.click(startButton);

    expect(onLoadStarterCapsule).toHaveBeenCalledTimes(1);
    // Positional contract (issue #152 pins): palette, routine, appetite,
    // guide answers, vibrancy, harmony, track — the preview's EDITED
    // settings ride the same 7-positional shape as the wizard's commit.
    expect(onLoadStarterCapsule.mock.calls[0]?.[0]).toBe("light-warm");
    expect(onLoadStarterCapsule.mock.calls[0]?.[6]).toBe("menswear");
    expect(onLoadStarterCapsule).toHaveBeenCalledWith(
      "light-warm",
      {
        coverage: {
          ...DEFAULT_STARTER_ROUTINE.coverage,
          everyday: "7-10-days",
        },
        climate: "mostly-cold",
      },
      "balanced",
      undefined,
      "rich",
      "contrast",
      "menswear",
    );
    expect(onStartEmpty).not.toHaveBeenCalled();
  });

  it("mirrors hasActiveRoutineTier on the preview commit button", () => {
    renderOnboarding();

    const view = openPreview();
    const startButton = view.getByRole("button", {
      name: "Start with this wardrobe",
    }) as HTMLButtonElement;
    expect(startButton.disabled).toBe(false);

    adjustSettings(view);
    for (const tierLabel of TIER_LABELS) {
      fireEvent.click(
        view.getByRole("button", { name: `${tierLabel}: Never` }),
      );
    }
    expect(hasActiveRoutineTier(ALL_NEVER_ROUTINE)).toBe(false);
    expect(startButton.disabled).toBe(true);

    fireEvent.click(view.getByRole("button", { name: "Everyday: 3–5 days" }));
    expect(startButton.disabled).toBe(false);
  });

  it("closes from Back to guided setup with zero mutations and leaves wizard selections untouched", async () => {
    const { onLoadStarterCapsule, onStartEmpty } = renderOnboarding();

    const trackGroup = screen.getByRole("group", {
      name: "Starting wardrobe",
    });
    fireEvent.click(
      within(trackGroup).getByRole("button", { name: /^Womenswear/i }),
    );

    const view = openPreview();
    adjustSettings(view);
    fireEvent.click(view.getByRole("button", { name: /Light Warm/ }));
    fireEvent.click(view.getByRole("button", { name: "Everyday: 7–10 days" }));

    fireEvent.click(view.getByRole("button", { name: "Back to guided setup" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    assertZeroSeedCalls(onLoadStarterCapsule, onStartEmpty);

    // Focus returns to the CTA that opened the preview. Radix dispatches
    // close-auto-focus on a deferred macrotask after the unmount flush (the
    // #114 lesson), so the restore needs one tick to land.
    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });
    expect(document.activeElement).toBe(
      screen.getByRole("button", { name: /Explore & preview first/i }),
    );

    // The wizard's own selections survive the preview round-trip untouched.
    expect(
      within(trackGroup)
        .getByRole("button", { name: /^Womenswear/i })
        .getAttribute("aria-pressed"),
    ).toBe("true");
    expect(screen.getByText(/Step 1 of 2/i)).toBeTruthy();
  });

  it("leaves the sessionStorage onboarding draft untouched while previewing", () => {
    const setItemSpy = vi.spyOn(Storage.prototype, "setItem");
    try {
      renderOnboarding();
      // The wizard's draft-save effect runs once on mount; interactions
      // inside the preview must not add to this baseline.
      const baseline = setItemSpy.mock.calls.length;
      expect(baseline).toBeGreaterThan(0);

      const view = openPreview();
      adjustSettings(view);
      fireEvent.click(view.getByRole("button", { name: /Light Warm/ }));
      fireEvent.click(view.getByRole("button", { name: /Deep & rich/i }));
      fireEvent.click(
        view.getByRole("button", { name: "Everyday: 7–10 days" }),
      );
      fireEvent.click(view.getByRole("button", { name: /Mostly Warm/i }));

      expect(setItemSpy.mock.calls.length).toBe(baseline);
      expect(
        JSON.parse(window.sessionStorage.getItem(ONBOARDING_DRAFT_KEY) ?? "{}"),
      ).toMatchObject({
        step: "palette",
        selectedPaletteId: "mid-cool",
      });
    } finally {
      setItemSpy.mockRestore();
    }
  });
});
