import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  within,
} from "@testing-library/react";
import { createElement, useState } from "react";
import { afterEach, describe, expect, it, type Mock, vi } from "vitest";
import { App } from "../src/App";
import { ItemDetailSheet } from "../src/components/ItemDetailSheet";
import { OnboardingView } from "../src/components/OnboardingView";
import { ReferenceView } from "../src/components/ReferenceView";
import { WardrobeView } from "../src/components/WardrobeView";
import { VIVID_ELIGIBLE_GARMENT_TYPES } from "../src/data/garmentCoaching";
import {
  ELIGIBLE_FINISHES_BY_GARMENT_TYPE,
  FINISH_LABEL_BY_GARMENT_TYPE,
  MULTI_FINISH_OPTIONS_BY_GARMENT_TYPE,
} from "../src/data/garmentMaterials";
import { DEFAULT_COLOR_APPETITE } from "../src/data/palettes";
import {
  DEFAULT_STARTER_ROUTINE,
  DRESS_TIER_LABEL_BY_TIER,
} from "../src/data/routineOptions";
import { SOCK_NOTE_BY_TYPE } from "../src/data/sockSeedingTables";
import { SWATCH_CATALOG } from "../src/data/swatchCatalog";
import type { WardrobeItemPatch } from "../src/hooks/useWardrobeStore";
import { useWardrobeStore } from "../src/hooks/useWardrobeStore";
import { hexToOklch, normalizeHex, type OklchColor } from "../src/lib/color";
import * as colorBoundaries from "../src/lib/colorBoundaries";
import {
  formatGarmentDressTiers,
  getGarmentDressTiers,
} from "../src/lib/garmentPurpose";
import {
  getDefaultSeasonForGarment,
  recommendNextColorForGarment,
} from "../src/lib/itemDefaults";
import { buildItemSearchUrl } from "../src/lib/itemSearch";
import {
  clearOnboardingDraft,
  ONBOARDING_DRAFT_RESET_KEY,
} from "../src/lib/onboardingDraft";
import { isInPaletteOrReduced } from "../src/lib/paletteCohesion";
import { DEFAULT_PALETTE_HARMONY } from "../src/lib/paletteTuning";
import {
  buildSeededCloset,
  buildStarterCapsule,
  computeStarterCounts,
  createVividTracker,
  evaluateGarmentColorFit,
  explainSwatchScore,
  findGarmentMaterialSwatch,
  findReductionLineage,
  getEligibleSwatchesForGarment,
  getGarmentColorRotation,
  getGarmentFinishLabel,
  getGarmentPools,
  getStarterTemplateForGarment,
  getStarterTemplates,
  isSockGarmentType,
  PALETTES,
  type RackLedger,
  resolvePalette,
  resolvePickerColorTiers,
  summarizeStarterCapsule,
} from "../src/lib/seeding";
import {
  buildItemShoppingContextMarkdown,
  buildShoppingContextMarkdown,
} from "../src/lib/shoppingContext";
import {
  COLOR_BOUNDARY_TOLERANCE_NOTE,
  resolveColorRackCue,
  resolveGarmentGuide,
} from "../src/lib/shoppingGuide";
import {
  createDefaultState,
  loadAppState,
  STORAGE_KEY,
} from "../src/lib/storage";
import {
  type AppState,
  type CategorySizes,
  CLIMATES,
  COLOR_APPETITES,
  type ColorPalette,
  DEFAULT_WARDROBE_TRACK,
  DRESS_TIERS,
  GARMENT_CATEGORY_BY_TYPE,
  GARMENT_LABEL_BY_TYPE,
  GARMENT_TRACKS_BY_TYPE,
  GARMENT_TYPES,
  type GarmentType,
  type MaterialFinish,
  PALETTE_HARMONIES,
  PALETTE_IDS,
  PALETTE_VIBRANCIES,
  SCHEMA_VERSION,
  SEARCH_ENGINES,
  SEASONS,
  SIZABLE_CATEGORIES,
  type StarterRoutine,
  TIER_COVERAGES,
  WARDROBE_TRACKS,
  type WardrobeItem,
} from "../src/types/wardrobe";

afterEach(() => {
  cleanup();
  clearOnboardingDraft();
  window.localStorage.removeItem(ONBOARDING_DRAFT_RESET_KEY);
});

describe("OnboardingView two-step schedule-driven sizing", () => {
  it("renders the trust line, example wardrobe roadmap preview, and contentinfo footer links on both onboarding steps", () => {
    const scrollToSpy = vi
      .spyOn(window, "scrollTo")
      .mockImplementation(() => {});

    try {
      const { container } = render(
        createElement(OnboardingView, {
          initialPaletteId: "mid-cool",
          onLoadStarterCapsule: () => {},
          onStartEmpty: () => {},
        }),
      );

      expect(
        screen.getByText(
          "100% offline in your browser · No account or closet photos · Free & open source",
        ),
      ).toBeTruthy();

      const exampleRegion = screen.getByRole("region", {
        name: "Example wardrobe roadmap",
      });
      expect(exampleRegion.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);
      for (const status of ["Owned", "Need", "Upgrade"] as const) {
        expect(within(exampleRegion).getByText(status)).toBeTruthy();
      }

      const assertFooterLinks = () => {
        const footer = screen.getByRole("contentinfo");
        const links = within(footer).getAllByRole("link");
        expect(links).toHaveLength(4);
        for (const link of links) {
          expect(link.classList.contains("min-h-11")).toBe(true);
        }
        const hrefs = new Set(links.map((link) => link.getAttribute("href")));
        expect(hrefs).toEqual(
          new Set([
            "./about",
            "./privacy",
            "https://github.com/andycarlberg/lesswear",
            "https://ko-fi.com/andycarlberg",
          ]),
        );
      };

      assertFooterLinks();

      fireEvent.click(screen.getByRole("button", { name: "Continue" }));
      expect(screen.getByText(/Step 2 of 2/i)).toBeTruthy();
      assertFooterLinks();
      expect(container.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);
    } finally {
      scrollToSpy.mockRestore();
    }
  });

  it("walks through palette -> routine steps, updates piece summary live, passes routine, and disables empty loading", () => {
    const onLoadStarterCapsule = vi.fn();
    const onStartEmpty = vi.fn();
    const scrollToSpy = vi
      .spyOn(window, "scrollTo")
      .mockImplementation(() => {});

    try {
      const { container } = render(
        createElement(OnboardingView, {
          initialPaletteId: "mid-cool",
          onLoadStarterCapsule,
          onStartEmpty,
        }),
      );

      expect(container.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);
      expect(screen.getByText(/Step 1 of 2/i)).toBeTruthy();
      expect(screen.queryByText("Days to cover per dress level")).toBeNull();

      scrollToSpy.mockClear();
      fireEvent.click(screen.getByRole("button", { name: "Continue" }));
      expect(scrollToSpy).toHaveBeenCalledWith(0, 0);

      expect(screen.getByText(/Step 2 of 2/i)).toBeTruthy();
      expect(screen.getByText("Days to cover per dress level")).toBeTruthy();
      expect(screen.getByText("Climate")).toBeTruthy();

      const defaultSummary = summarizeStarterCapsule(DEFAULT_STARTER_ROUTINE);
      const summaryStatus = screen.getByRole("status");
      expect(summaryStatus.getAttribute("aria-live")).toBe("polite");
      expect(summaryStatus.textContent).toContain(
        `${defaultSummary.total} starting pieces`,
      );

      fireEvent.click(
        screen.getByRole("button", { name: "Lounge: 7–10 days" }),
      );
      fireEvent.click(
        screen.getByRole("button", { name: "Business Casual: Never" }),
      );
      fireEvent.click(screen.getByRole("button", { name: /Mostly Warm/i }));

      const updatedRoutine = {
        coverage: {
          ...DEFAULT_STARTER_ROUTINE.coverage,
          lounge: "7-10-days",
          "business-casual": "never",
        },
        climate: "mostly-warm",
      } as const;
      const updatedSummary = summarizeStarterCapsule(updatedRoutine);
      expect(summaryStatus.textContent).toContain(
        `${updatedSummary.total} starting pieces`,
      );
      expect(container.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);

      scrollToSpy.mockClear();
      fireEvent.click(
        screen.getByRole("button", { name: "Load Starter Capsule" }),
      );
      expect(scrollToSpy).toHaveBeenCalledWith(0, 0);
      expect(onLoadStarterCapsule).toHaveBeenCalledTimes(1);
      expect(onLoadStarterCapsule).toHaveBeenCalledWith(
        "mid-cool",
        updatedRoutine,
        "balanced",
        undefined,
        "muted",
        "balanced",
        DEFAULT_WARDROBE_TRACK,
      );

      // Setting all four tiers to Never disables Load Starter Capsule and updates the same live status region
      fireEvent.click(screen.getByRole("button", { name: "Lounge: Never" }));
      fireEvent.click(screen.getByRole("button", { name: "Everyday: Never" }));
      fireEvent.click(
        screen.getByRole("button", { name: "Smart Casual: Never" }),
      );
      expect(summaryStatus.textContent).toContain(
        "Select at least one style above",
      );
      const loadButton = screen.getByRole("button", {
        name: "Load Starter Capsule",
      }) as HTMLButtonElement;
      expect(loadButton.disabled).toBe(true);

      // Going Back to Step 1 and choosing Start Empty preserves the edited routine
      const emptyRoutine = {
        coverage: {
          lounge: "never",
          everyday: "never",
          "smart-casual": "never",
          "business-casual": "never",
          formal: "never",
        },
        climate: "mostly-warm",
      } as const;
      scrollToSpy.mockClear();
      fireEvent.click(screen.getByRole("button", { name: "Back" }));
      expect(scrollToSpy).toHaveBeenCalledWith(0, 0);
      expect(screen.getByText(/Step 1 of 2/i)).toBeTruthy();

      scrollToSpy.mockClear();
      fireEvent.click(screen.getByRole("button", { name: "Start Empty" }));
      expect(scrollToSpy).toHaveBeenCalledWith(0, 0);
      expect(onStartEmpty).toHaveBeenLastCalledWith(
        "mid-cool",
        emptyRoutine,
        "balanced",
        undefined,
        "muted",
        "balanced",
        DEFAULT_WARDROBE_TRACK,
      );

      // Return to Step 2 and verify Start Empty also preserves the edited routine there
      scrollToSpy.mockClear();
      fireEvent.click(screen.getByRole("button", { name: "Continue" }));
      expect(scrollToSpy).toHaveBeenCalledWith(0, 0);
      fireEvent.click(screen.getByRole("button", { name: "Start Empty" }));
      expect(onStartEmpty).toHaveBeenLastCalledWith(
        "mid-cool",
        emptyRoutine,
        "balanced",
        undefined,
        "muted",
        "balanced",
        DEFAULT_WARDROBE_TRACK,
      );
    } finally {
      scrollToSpy.mockRestore();
    }
  });

  it("renders all 5 dress tiers including Formal and enables Load Starter Capsule when Formal is the only active tier", () => {
    const onLoadStarterCapsule = vi.fn();
    const scrollToSpy = vi
      .spyOn(window, "scrollTo")
      .mockImplementation(() => {});

    try {
      const { container } = render(
        createElement(OnboardingView, {
          initialPaletteId: "mid-cool",
          onLoadStarterCapsule,
          onStartEmpty: () => {},
        }),
      );

      fireEvent.click(screen.getByRole("button", { name: "Continue" }));

      for (const tier of DRESS_TIERS) {
        const group = screen.getByRole("group", {
          name: `${DRESS_TIER_LABEL_BY_TIER[tier]} days to cover`,
        });
        for (const button of within(group).getAllByRole("button")) {
          expect(button.className).toContain("min-h-11");
        }
      }

      fireEvent.click(screen.getByRole("button", { name: "Lounge: Never" }));
      fireEvent.click(screen.getByRole("button", { name: "Everyday: Never" }));
      fireEvent.click(
        screen.getByRole("button", { name: "Smart Casual: Never" }),
      );
      fireEvent.click(
        screen.getByRole("button", { name: "Business Casual: Never" }),
      );

      const loadButton = screen.getByRole("button", {
        name: "Load Starter Capsule",
      }) as HTMLButtonElement;
      expect(loadButton.disabled).toBe(true);

      fireEvent.click(screen.getByRole("button", { name: "Formal: Rarely" }));
      const formalOnlyRoutine = {
        coverage: {
          lounge: "never",
          everyday: "never",
          "smart-casual": "never",
          "business-casual": "never",
          formal: "rarely",
        },
        climate: "four-season",
      } as const;
      expect(loadButton.disabled).toBe(false);
      expect(screen.getByRole("status").textContent).toContain(
        `${summarizeStarterCapsule(formalOnlyRoutine).total} starting pieces`,
      );
      expect(container.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);

      fireEvent.click(screen.getByRole("button", { name: "Formal: Never" }));
      expect(loadButton.disabled).toBe(true);
      expect(screen.getByRole("status").textContent).toContain(
        "Select at least one style above",
      );

      fireEvent.click(screen.getByRole("button", { name: "Formal: Rarely" }));
      fireEvent.click(loadButton);
      expect(onLoadStarterCapsule).toHaveBeenCalledWith(
        "mid-cool",
        formalOnlyRoutine,
        "balanced",
        undefined,
        "muted",
        "balanced",
        DEFAULT_WARDROBE_TRACK,
      );
    } finally {
      scrollToSpy.mockRestore();
    }
  });
});

describe("expanded palette UI invariants", () => {
  it("renders all 8 palettes in OnboardingView when switching to Pick directly, with min-h-11 buttons, live previews, and no exposed hexes", () => {
    const { container } = render(
      createElement(OnboardingView, {
        initialPaletteId: "mid-cool",
        onLoadStarterCapsule: () => {},
        onStartEmpty: () => {},
      }),
    );

    const pickDirectlyBtn = screen.getByRole("button", {
      name: /^Pick directly$/i,
    });
    expect(pickDirectlyBtn.className).toContain("min-h-11");
    fireEvent.click(pickDirectlyBtn);

    const paletteGroup = screen.getByRole("group", { name: "Color palette" });
    for (const palette of PALETTES) {
      const button = within(paletteGroup).getByRole("button", {
        name: new RegExp(palette.name, "i"),
      });
      expect(button.className).toContain("min-h-11");
    }

    fireEvent.click(
      within(paletteGroup).getByRole("button", { name: /^Light Warm/i }),
    );
    expect(screen.getByText("Light Warm preview")).toBeTruthy();
    expect(screen.getAllByText("Off-White").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Sand").length).toBeGreaterThan(0);

    const previewRegion = screen.getByRole("region", {
      name: "Palette silhouette preview",
    });
    expect(within(previewRegion).getByText("Terracotta")).toBeTruthy();
    expect(within(previewRegion).getByText("Burgundy")).toBeTruthy();
    expect(
      within(previewRegion).getByText("Hover or tap any swatch to inspect"),
    ).toBeTruthy();
    const terracottaBtn = within(previewRegion).getByRole("button", {
      name: "Terracotta (Accent)",
    });
    expect(terracottaBtn.className).toContain("min-h-11");
    expect(within(previewRegion).getAllByRole("button")).toHaveLength(
      resolvePalette("light-warm", "balanced").swatches.length,
    );
    fireEvent.mouseEnter(terracottaBtn);
    expect(within(previewRegion).getByText(/· Accent/)).toBeTruthy();
    fireEvent.click(terracottaBtn);
    expect(terracottaBtn.getAttribute("aria-pressed")).toBe("true");
    expect(within(previewRegion).getByText(/· Accent/)).toBeTruthy();
    fireEvent.mouseLeave(terracottaBtn);
    expect(within(previewRegion).getByText(/· Accent/)).toBeTruthy();
    fireEvent.click(terracottaBtn);
    expect(terracottaBtn.getAttribute("aria-pressed")).toBe("false");
    expect(
      within(previewRegion).getByText("Hover or tap any swatch to inspect"),
    ).toBeTruthy();

    const burgundyChipBtn = within(previewRegion).getByRole("button", {
      name: "Burgundy (Accent)",
    });
    expect(burgundyChipBtn.className).toContain("min-h-11");
    fireEvent.click(burgundyChipBtn);
    expect(burgundyChipBtn.getAttribute("aria-pressed")).toBe("true");
    expect(within(previewRegion).getByText(/· Accent/)).toBeTruthy();
    fireEvent.click(burgundyChipBtn);
    expect(burgundyChipBtn.getAttribute("aria-pressed")).toBe("false");
    expect(
      within(previewRegion).getByText("Hover or tap any swatch to inspect"),
    ).toBeTruthy();
    expect(container.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);
  });

  it("renders all 8 palettes and color appetite in ReferenceView, switches without mutating items, and hides hexes", () => {
    const onUpdateProfile = vi.fn();
    const baseState = createDefaultState("mid-cool");
    const items = buildStarterCapsule("mid-cool");
    const itemsSnapshot = structuredClone(items);
    const initialState = {
      ...baseState,
      seeded: true,
      items,
    };

    const { container, rerender } = render(
      createElement(ReferenceView, {
        state: initialState,
        onUpdateProfile,
        onResetAndReseed: () => {},
        onSyncRoutine: () => {},
        onExportJson: () => "{}",
        onImportJson: () => ({ ok: true as const, state: initialState }),
      }),
    );

    const paletteGroup = screen.getByRole("group", { name: "Color palettes" });
    for (const palette of PALETTES) {
      const button = within(paletteGroup).getByRole("button", {
        name: new RegExp(`^${palette.name}`, "i"),
      });
      expect(button.className).toContain("min-h-11");
    }

    fireEvent.click(
      within(paletteGroup).getByRole("button", { name: /^Deep Warm/i }),
    );
    expect(onUpdateProfile).toHaveBeenCalledWith({
      activePaletteId: "deep-warm",
    });

    const switchedState = {
      ...initialState,
      profile: {
        ...initialState.profile,
        activePaletteId: "deep-warm" as const,
        colorAppetite: "rich" as const,
      },
    };
    rerender(
      createElement(ReferenceView, {
        state: switchedState,
        onUpdateProfile,
        onResetAndReseed: () => {},
        onSyncRoutine: () => {},
        onExportJson: () => "{}",
        onImportJson: () => ({ ok: true as const, state: switchedState }),
      }),
    );

    expect(switchedState.items).toEqual(itemsSnapshot);
    expect(screen.getByText("Espresso")).toBeTruthy();
    expect(screen.getByText("Rust")).toBeTruthy();
    expect(container.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);
  });

  it("defaults OnboardingView to live 6-question biological recommendations, separates Best match and Also close cards, and lets users switch to Pick directly", () => {
    const { container } = render(
      createElement(OnboardingView, {
        initialPaletteId: "mid-cool",
        onLoadStarterCapsule: () => {},
        onStartEmpty: () => {},
      }),
    );

    const recommendModeBtn = screen.getByRole("button", {
      name: /^Recommend a palette$/i,
    });
    const pickDirectlyBtn = screen.getByRole("button", {
      name: /^Pick directly$/i,
    });
    expect(recommendModeBtn.getAttribute("aria-pressed")).toBe("true");
    expect(pickDirectlyBtn.getAttribute("aria-pressed")).toBe("false");
    expect(recommendModeBtn.className).toContain("min-h-11");
    expect(pickDirectlyBtn.className).toContain("min-h-11");

    expect(screen.getByText("1. Natural skin depth")).toBeTruthy();
    expect(screen.getByText("2. Natural hair color")).toBeTruthy();
    expect(screen.getByText("3. Eye color & brightness")).toBeTruthy();
    expect(screen.getByText("4. Jewelry & flattering tones")).toBeTruthy();
    expect(
      screen.getByText("5. The jet-black & bright-white test"),
    ).toBeTruthy();
    expect(screen.getByText("6. How much color")).toBeTruthy();
    expect(screen.getByText(/0 of 6 answered/i)).toBeTruthy();
    expect(screen.queryByRole("group", { name: /Climate/i })).toBeNull();

    const colorSection = screen.getByRole("region", { name: "Color palette" });
    for (const button of within(colorSection).getAllByRole("button")) {
      expect(button.className).toContain("min-h-11");
    }

    fireEvent.click(
      within(colorSection).getByRole("button", { name: /^Fair \/ Light/i }),
    );
    fireEvent.click(
      within(colorSection).getByRole("button", {
        name: /^Red \/ Auburn \/ Strawberry/i,
      }),
    );
    fireEvent.click(
      within(colorSection).getByRole("button", {
        name: /^Bright \/ clear light/i,
      }),
    );
    fireEvent.click(
      within(colorSection).getByRole("button", {
        name: /^Gold & earthy tones/i,
      }),
    );
    fireEvent.click(
      within(colorSection).getByRole("button", {
        name: /^Sharp & effortless/i,
      }),
    );
    fireEvent.click(
      within(colorSection).getByRole("button", {
        name: /^A few colors/i,
      }),
    );

    const recommendedGroup = within(colorSection).getByRole("group", {
      name: "Recommended palettes",
    });
    const bestMatchCard = within(recommendedGroup).getByRole("button", {
      name: /Best match.*Crisp Warm/i,
    });
    const alsoCloseCard = within(recommendedGroup).getByRole("button", {
      name: /Also close.*Light Warm/i,
    });
    expect(bestMatchCard.getAttribute("aria-pressed")).toBe("true");
    expect(alsoCloseCard.getAttribute("aria-pressed")).toBe("false");
    expect(bestMatchCard.querySelectorAll("span[style]")).toHaveLength(
      resolvePalette("crisp-warm", "balanced").swatches.length,
    );
    expect(alsoCloseCard.querySelectorAll("span[style]")).toHaveLength(
      resolvePalette("light-warm", "balanced").swatches.length,
    );
    expect(screen.getByText("Crisp Warm preview")).toBeTruthy();

    fireEvent.click(alsoCloseCard);
    expect(alsoCloseCard.getAttribute("aria-pressed")).toBe("true");
    expect(bestMatchCard.getAttribute("aria-pressed")).toBe("false");
    expect(screen.getByText("Light Warm preview")).toBeTruthy();

    const previewRegion = screen.getByRole("region", {
      name: "Palette silhouette preview",
    });
    expect(
      previewRegion.querySelector(".animate-palette-preview"),
    ).not.toBeNull();
    expect(container.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);

    fireEvent.click(pickDirectlyBtn);
    expect(pickDirectlyBtn.getAttribute("aria-pressed")).toBe("true");
    const paletteGroup = screen.getByRole("group", { name: "Color palette" });
    const lightWarmCard = within(paletteGroup).getByRole("button", {
      name: /^Light Warm/i,
    });
    expect(lightWarmCard.getAttribute("aria-pressed")).toBe("true");

    fireEvent.click(
      within(paletteGroup).getByRole("button", { name: /^Classic Cool/i }),
    );
    expect(screen.getByText("Classic Cool preview")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /^Continue$/i }));
    expect(screen.getByRole("group", { name: "Climate" })).toBeTruthy();
  });

  it("preserves guide answers across onboarding transitions, retains Also close when only appetite changes, and clears on Reset", () => {
    render(
      createElement(OnboardingView, {
        initialPaletteId: "mid-cool",
        onLoadStarterCapsule: () => {},
        onStartEmpty: () => {},
      }),
    );

    const colorSection = screen.getByRole("region", { name: "Color palette" });
    fireEvent.click(
      within(colorSection).getByRole("button", { name: /^Fair \/ Light/i }),
    );
    fireEvent.click(
      within(colorSection).getByRole("button", {
        name: /^Red \/ Auburn \/ Strawberry/i,
      }),
    );
    fireEvent.click(
      within(colorSection).getByRole("button", {
        name: /^Bright \/ clear light/i,
      }),
    );
    fireEvent.click(
      within(colorSection).getByRole("button", {
        name: /^Gold & earthy tones/i,
      }),
    );
    fireEvent.click(
      within(colorSection).getByRole("button", {
        name: /^Sharp & effortless/i,
      }),
    );
    fireEvent.click(
      within(colorSection).getByRole("button", {
        name: /^A few colors/i,
      }),
    );

    const recommendedGroup = within(colorSection).getByRole("group", {
      name: "Recommended palettes",
    });
    fireEvent.click(
      within(recommendedGroup).getByRole("button", {
        name: /Also close.*Light Warm/i,
      }),
    );
    expect(screen.getByText("Light Warm preview")).toBeTruthy();

    // Changing only Q6 appetite retains the selected Also close candidate (Light Warm)
    fireEvent.click(
      within(colorSection).getByRole("button", {
        name: /^More color/i,
      }),
    );
    expect(
      within(colorSection)
        .getByRole("button", { name: /Also close.*Light Warm/i })
        .getAttribute("aria-pressed"),
    ).toBe("true");
    expect(screen.getByText("Light Warm preview")).toBeTruthy();
    expect(
      within(colorSection)
        .getByRole("button", {
          name: /Also close.*Light Warm/i,
        })
        .querySelectorAll("span[style]"),
    ).toHaveLength(resolvePalette("light-warm", "rich").swatches.length);

    // Navigating to Pick directly -> Recommend a palette and Continue -> Back preserves answers & selection
    fireEvent.click(screen.getByRole("button", { name: /^Pick directly$/i }));
    fireEvent.click(
      screen.getByRole("button", { name: /^Recommend a palette$/i }),
    );
    expect(screen.queryByText(/0 of 6 answered/i)).toBeNull();
    expect(
      within(colorSection)
        .getByRole("button", { name: /Also close.*Light Warm/i })
        .getAttribute("aria-pressed"),
    ).toBe("true");

    fireEvent.click(screen.getByRole("button", { name: /^Continue$/i }));
    fireEvent.click(screen.getByRole("button", { name: /^Back$/i }));
    expect(screen.queryByText(/0 of 6 answered/i)).toBeNull();
    expect(
      screen
        .getByRole("button", { name: /Also close.*Light Warm/i })
        .getAttribute("aria-pressed"),
    ).toBe("true");

    // Changing a biological answer recomputes to the new primary match
    fireEvent.click(screen.getByRole("button", { name: /^A bit harsh/i }));
    expect(screen.getByText("Light Warm preview")).toBeTruthy();

    // Explicit Reset still clears all draft answers
    fireEvent.click(screen.getByRole("button", { name: /^Reset$/i }));
    expect(screen.getByText(/0 of 6 answered/i)).toBeTruthy();
  });

  it("initializes onboarding color appetite from saved guide answers when no explicit initialColorAppetite is provided", () => {
    const onLoadStarterCapsule = vi.fn();
    const initialGuideAnswers = {
      skinDepth: "fair" as const,
      hairColor: "red-auburn" as const,
      eyeColor: "bright-light" as const,
      undertone: "warm" as const,
      blackWhiteTest: "sharp" as const,
      colorAppetite: "rich" as const,
    };

    render(
      createElement(OnboardingView, {
        initialPaletteId: "light-warm",
        initialGuideAnswers,
        onLoadStarterCapsule,
        onStartEmpty: () => {},
      }),
    );

    fireEvent.click(screen.getByRole("button", { name: /^Continue$/i }));
    fireEvent.click(
      screen.getByRole("button", { name: /^Load Starter Capsule$/i }),
    );

    expect(onLoadStarterCapsule).toHaveBeenCalledWith(
      "light-warm",
      expect.anything(),
      "rich",
      initialGuideAnswers,
      "muted",
      "balanced",
      DEFAULT_WARDROBE_TRACK,
    );
  });

  it("propagates Q6 appetite changes immediately in live mode even before all 6 questions are answered", () => {
    const onStartEmpty = vi.fn();

    render(
      createElement(OnboardingView, {
        initialPaletteId: "mid-cool",
        onLoadStarterCapsule: () => {},
        onStartEmpty,
      }),
    );

    const colorSection = screen.getByRole("region", { name: "Color palette" });
    fireEvent.click(
      within(colorSection).getByRole("button", {
        name: /^More color/i,
      }),
    );

    expect(screen.getByText(/1 of 6 answered/i)).toBeTruthy();
    const richMidCool = resolvePalette("mid-cool", "rich");
    const thirdAccent = richMidCool.accents[2];
    expect(thirdAccent).toBeDefined();
    const previewRegion = screen.getByRole("region", {
      name: "Palette silhouette preview",
    });
    if (thirdAccent) {
      expect(within(previewRegion).getByText(thirdAccent)).toBeTruthy();
    }

    fireEvent.click(screen.getByRole("button", { name: /^Start Empty$/i }));
    expect(onStartEmpty).toHaveBeenCalledWith(
      "mid-cool",
      DEFAULT_STARTER_ROUTINE,
      "rich",
      undefined,
      "muted",
      "balanced",
      DEFAULT_WARDROBE_TRACK,
    );
  });

  it("lets ReferenceView users preview Best match or Also close 6-question cards before confirming activePaletteId and colorAppetite without mutating items", () => {
    const onUpdateProfile = vi.fn();
    const baseState = createDefaultState("mid-cool");
    const items = buildStarterCapsule("mid-cool");
    const itemsSnapshot = structuredClone(items);
    const state = {
      ...baseState,
      seeded: true,
      items,
      profile: {
        ...baseState.profile,
        starterRoutine: {
          ...DEFAULT_STARTER_ROUTINE,
          climate: "mostly-cold" as const,
        },
      },
    };

    const { container } = render(
      createElement(ReferenceView, {
        state,
        onUpdateProfile,
        onResetAndReseed: () => {},
        onSyncRoutine: () => {},
        onExportJson: () => "{}",
        onImportJson: () => ({ ok: true as const, state }),
      }),
    );

    const trigger = screen.getByRole("button", {
      name: /Not sure\? Find your palette/i,
    });
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(trigger);

    const guidePanel = document.getElementById(
      trigger.getAttribute("aria-controls") ?? "",
    );
    expect(guidePanel).not.toBeNull();
    if (!guidePanel) {
      return;
    }

    expect(within(guidePanel).getByText("1. Natural skin depth")).toBeTruthy();
    expect(
      within(guidePanel).queryByRole("group", { name: /Climate/i }),
    ).toBeNull();

    fireEvent.click(
      within(guidePanel).getByRole("button", { name: /^Deep \/ Dark/i }),
    );
    fireEvent.click(
      within(guidePanel).getByRole("button", {
        name: /^Dark brown \/ Black/i,
      }),
    );
    fireEvent.click(
      within(guidePanel).getByRole("button", {
        name: /^Medium to dark brown \/ black/i,
      }),
    );
    fireEvent.click(
      within(guidePanel).getByRole("button", {
        name: /^Gold & earthy tones/i,
      }),
    );
    fireEvent.click(
      within(guidePanel).getByRole("button", {
        name: /^Sharp & effortless/i,
      }),
    );
    fireEvent.click(
      within(guidePanel).getByRole("button", { name: /^Mostly neutrals/i }),
    );

    const recommendedGroup = within(guidePanel).getByRole("group", {
      name: "Recommended palettes",
    });
    const bestMatchCard = within(recommendedGroup).getByRole("button", {
      name: /Best match.*Deep Warm/i,
    });
    const alsoCloseCard = within(recommendedGroup).getByRole("button", {
      name: /Also close.*Crisp Warm/i,
    });
    expect(bestMatchCard.getAttribute("aria-pressed")).toBe("true");
    expect(onUpdateProfile).not.toHaveBeenCalled();

    fireEvent.click(alsoCloseCard);
    expect(alsoCloseCard.getAttribute("aria-pressed")).toBe("true");
    expect(container.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);
    expect(onUpdateProfile).not.toHaveBeenCalled();

    // Changing only Q6 appetite in collapsible mode keeps Crisp Warm selected
    fireEvent.click(
      within(guidePanel).getByRole("button", {
        name: /^More color/i,
      }),
    );
    expect(
      within(recommendedGroup)
        .getByRole("button", { name: /Also close.*Crisp Warm/i })
        .getAttribute("aria-pressed"),
    ).toBe("true");

    fireEvent.click(
      within(guidePanel).getByRole("button", {
        name: /^Use Crisp Warm$/i,
      }),
    );

    expect(onUpdateProfile).toHaveBeenCalledTimes(1);
    expect(onUpdateProfile).toHaveBeenCalledWith({
      activePaletteId: "crisp-warm",
      colorAppetite: "rich",
      paletteGuideAnswers: {
        skinDepth: "deep",
        hairColor: "dark-black",
        eyeColor: "dark-brown",
        undertone: "warm",
        blackWhiteTest: "sharp",
        colorAppetite: "rich",
      },
    });
    expect(state.items).toEqual(itemsSnapshot);
  });

  it("persists completed guide answers from OnboardingView and surfaces saved answers and original matches in ReferenceView", () => {
    const onStartEmpty = vi.fn();
    const { unmount } = render(
      createElement(OnboardingView, {
        initialPaletteId: "mid-cool",
        onLoadStarterCapsule: () => {},
        onStartEmpty,
      }),
    );

    fireEvent.click(screen.getByRole("button", { name: /^Deep \/ Dark/i }));
    fireEvent.click(
      screen.getByRole("button", { name: /^Dark brown \/ Black/i }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: /^Medium to dark brown \/ black/i }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: /^Gold & earthy tones/i }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: /^Sharp & effortless/i }),
    );
    fireEvent.click(screen.getByRole("button", { name: /^Mostly neutrals/i }));
    fireEvent.click(screen.getByRole("button", { name: /^Start Empty$/i }));

    expect(onStartEmpty).toHaveBeenCalledWith(
      "deep-warm",
      DEFAULT_STARTER_ROUTINE,
      "minimal",
      {
        skinDepth: "deep",
        hairColor: "dark-black",
        eyeColor: "dark-brown",
        undertone: "warm",
        blackWhiteTest: "sharp",
        colorAppetite: "minimal",
      },
      "muted",
      "balanced",
      DEFAULT_WARDROBE_TRACK,
    );
    unmount();

    const onUpdateProfile = vi.fn();
    const baseState = createDefaultState("mid-cool");
    const savedState = {
      ...baseState,
      seeded: true,
      items: buildStarterCapsule("mid-cool"),
      profile: {
        ...baseState.profile,
        activePaletteId: "mid-cool" as const,
        colorAppetite: "balanced" as const,
        paletteGuideAnswers: {
          skinDepth: "deep" as const,
          hairColor: "dark-black" as const,
          eyeColor: "dark-brown" as const,
          undertone: "warm" as const,
          blackWhiteTest: "sharp" as const,
          colorAppetite: "minimal" as const,
        },
      },
    };

    render(
      createElement(ReferenceView, {
        state: savedState,
        onUpdateProfile,
        onResetAndReseed: () => {},
        onSyncRoutine: () => {},
        onExportJson: () => "{}",
        onImportJson: () => ({ ok: true as const, state: savedState }),
      }),
    );

    const trigger = screen.getByRole("button", {
      name: /Edit palette guide/i,
    });
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(
      screen.queryByRole("button", { name: /Not sure\? Find your palette/i }),
    ).toBeNull();
    expect(screen.getByText(/Guide match:/i).textContent).toContain(
      "Deep Warm",
    );
    expect(screen.getByText(/Guide match:/i).textContent).toContain(
      "Crisp Warm",
    );

    const deepWarmOption = screen.getByRole("button", {
      name: /^Deep Warm\b/i,
    });
    const crispWarmOption = screen.getByRole("button", {
      name: /^Crisp Warm\b/i,
    });
    const classicCoolOption = screen.getByRole("button", {
      name: /^Classic Cool\b/i,
    });
    expect(deepWarmOption.textContent).toContain("Best match");
    expect(crispWarmOption.textContent).toContain("Also close");
    expect(classicCoolOption.textContent).not.toContain("Best match");
    expect(classicCoolOption.textContent).not.toContain("Also close");

    fireEvent.click(trigger);
    const guidePanel = document.getElementById(
      trigger.getAttribute("aria-controls") ?? "",
    );
    expect(guidePanel).not.toBeNull();
    if (!guidePanel) {
      return;
    }

    expect(
      within(guidePanel)
        .getByRole("button", { name: /^Deep \/ Dark/i })
        .getAttribute("aria-pressed"),
    ).toBe("true");
    expect(
      within(guidePanel)
        .getByRole("button", { name: /^A few colors/i })
        .getAttribute("aria-pressed"),
    ).toBe("true");
    expect(
      within(guidePanel).getByRole("group", { name: "Recommended palettes" }),
    ).toBeTruthy();

    fireEvent.click(
      within(guidePanel).getByRole("button", { name: /^Reset$/i }),
    );
    expect(within(guidePanel).getByText(/0 of 6 answered/i)).toBeTruthy();
    expect(onUpdateProfile).not.toHaveBeenCalled();

    // Closing and reopening restores saved answers cleanly
    fireEvent.click(
      screen.getByRole("button", { name: /Hide palette guide/i }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: /Edit palette guide/i }),
    );
    const reopenedPanel = document.getElementById(
      trigger.getAttribute("aria-controls") ?? "",
    );
    expect(reopenedPanel).not.toBeNull();
    if (!reopenedPanel) {
      return;
    }
    expect(
      within(reopenedPanel)
        .getByRole("button", { name: /^Deep \/ Dark/i })
        .getAttribute("aria-pressed"),
    ).toBe("true");
  });

  it("keeps the load-bearing whitespace joins in Profile palette card names for all 8 palettes (#158 reflect)", () => {
    const onUpdateProfile = vi.fn();
    const baseState = createDefaultState("mid-cool");
    const savedState = {
      ...baseState,
      seeded: true,
      items: buildStarterCapsule("mid-cool"),
      profile: {
        ...baseState.profile,
        activePaletteId: "mid-cool" as const,
        colorAppetite: "balanced" as const,
        paletteGuideAnswers: {
          skinDepth: "deep" as const,
          hairColor: "dark-black" as const,
          eyeColor: "dark-brown" as const,
          undertone: "warm" as const,
          blackWhiteTest: "sharp" as const,
          colorAppetite: "minimal" as const,
        },
      },
    };

    render(
      createElement(ReferenceView, {
        state: savedState,
        onUpdateProfile,
        onResetAndReseed: () => {},
        onSyncRoutine: () => {},
        onExportJson: () => "{}",
        onImportJson: () => ({ ok: true as const, state: savedState }),
      }),
    );

    // #158 reflect: the PaletteCard extraction dropped the {" "} joins that
    // keep the name/badge cluster and the subtitle as separate words in the
    // accessible name ("Classic CoolCool · Mid · Muted"), and only the
    // /^Classic Cool\b/i pin caught it — boundary prefixes stay blind
    // wherever adjacent characters are not both word characters. Pin the
    // normalized join form for every card, badge-bearing (Deep Warm / Crisp
    // Warm) and plain alike; raw textContent legitimately double-spaces on
    // badge-less cards, so collapse runs before asserting.
    const paletteGroup = screen.getByRole("group", { name: "Color palettes" });
    for (const palette of PALETTES) {
      const button = within(paletteGroup).getByRole("button", {
        name: new RegExp(`^${palette.name}`, "i"),
      });
      const text = (button.textContent ?? "").replace(/\s+/g, " ").trim();
      expect(text.startsWith(`${palette.name} `)).toBe(true);
      expect(text.endsWith(` ${palette.subtitle}`)).toBe(true);
    }
  });

  it("preserves non-default vibrancy and harmony through App onboarding, routine sync, and re-seed", () => {
    window.localStorage.clear();
    try {
      const { unmount } = render(createElement(App));

      // Step 1: Select vivid vibrancy ("Bright pop") and tonal harmony ("Same color family")
      fireEvent.click(
        screen.getByRole("button", {
          name: /Fine-tune color boldness & mix \(optional\)/i,
        }),
      );
      fireEvent.click(screen.getByRole("button", { name: /^Bright pop/i }));
      fireEvent.click(
        screen.getByRole("button", { name: /^Same color family/i }),
      );

      // Continue to Step 2 and load starter capsule
      fireEvent.click(screen.getByRole("button", { name: /^Continue$/i }));
      fireEvent.click(
        screen.getByRole("button", { name: /^Load Starter Capsule$/i }),
      );

      const seededLoad = loadAppState();
      expect(seededLoad.state.profile.paletteVibrancy).toBe("vivid");
      expect(seededLoad.state.profile.paletteHarmony).toBe("tonal");
      expect(seededLoad.state.items).toEqual(
        buildSeededCloset("mid-cool", DEFAULT_STARTER_ROUTINE, "balanced", {
          vibrancy: "vivid",
          harmony: "tonal",
        }).map((item) => ({ ...item, updatedAt: expect.any(Number) })),
      );

      // Navigate to Profile tab and switch to Crisp Cool + expand Smart Casual to trigger sync deficit
      fireEvent.click(screen.getByRole("button", { name: /^Profile$/i }));
      const paletteGroup = screen.getByRole("group", {
        name: "Color palettes",
      });
      fireEvent.click(
        within(paletteGroup).getByRole("button", { name: /^Crisp Cool/i }),
      );

      const smartCasualGroup = screen.getByRole("group", {
        name: /Smart Casual/i,
      });
      fireEvent.click(
        within(smartCasualGroup).getByRole("button", {
          name: /Smart Casual: 7–10 days/i,
        }),
      );

      const beforeSyncIds = new Set(
        seededLoad.state.items.map((item) => item.id),
      );
      const syncButton = screen.getByRole("button", {
        name: /Sync roadmap to routine/i,
      }) as HTMLButtonElement;
      expect(syncButton.disabled).toBe(false);
      fireEvent.click(syncButton);

      const afterSync = loadAppState();
      expect(afterSync.state.profile.paletteVibrancy).toBe("vivid");
      expect(afterSync.state.profile.paletteHarmony).toBe("tonal");
      expect(
        afterSync.state.items.some((item) => !beforeSyncIds.has(item.id)),
      ).toBe(true);
      // Confirm synced items use Crisp Cool + vivid + tonal swatches (not Easy mix)
      const crispVividTonalSwatches = new Set(
        resolvePalette("crisp-cool", "balanced", {
          vibrancy: "vivid",
          harmony: "tonal",
        }).swatches.map((s) => s.name),
      );
      expect(crispVividTonalSwatches.has("Electric Blue")).toBe(true);
      expect(
        afterSync.state.items.some(
          (item) => item.colorName === "Electric Blue",
        ),
      ).toBe(true);

      // Re-seed in Crisp Cool and verify active vivid + tonal tuning is preserved in re-seeded items
      fireEvent.click(
        screen.getByRole("button", {
          name: /Re-seed starter capsule in Crisp Cool/i,
        }),
      );
      const dialog = screen.getByRole("alertdialog");
      fireEvent.click(
        within(dialog).getByRole("button", {
          name: /^Re-seed starter capsule$/i,
        }),
      );

      const afterReseed = loadAppState();
      expect(afterReseed.state.profile.activePaletteId).toBe("crisp-cool");
      expect(afterReseed.state.profile.paletteVibrancy).toBe("vivid");
      expect(afterReseed.state.profile.paletteHarmony).toBe("tonal");
      expect(afterReseed.state.items).toEqual(
        buildSeededCloset(
          "crisp-cool",
          afterSync.state.profile.starterRoutine,
          "balanced",
          { vibrancy: "vivid", harmony: "tonal" },
        ).map((item) => ({ ...item, updatedAt: expect.any(Number) })),
      );

      unmount();
    } finally {
      window.localStorage.clear();
    }
  });

  it("retains Pick directly tuning through App Start Empty and propagates live Profile tuning changes into ItemDetailSheet swatches", () => {
    window.localStorage.clear();
    try {
      const { container, unmount } = render(createElement(App));

      fireEvent.click(screen.getByRole("button", { name: /^Pick directly$/i }));
      fireEvent.click(screen.getByRole("button", { name: /^Deep & rich/i }));
      fireEvent.click(
        screen.getByRole("button", { name: /^Playful contrast/i }),
      );
      fireEvent.click(screen.getByRole("button", { name: /^Start Empty$/i }));

      const emptyLoad = loadAppState();
      expect(emptyLoad.state.seeded).toBe(true);
      expect(emptyLoad.state.items).toEqual([]);
      expect(emptyLoad.state.profile.paletteVibrancy).toBe("rich");
      expect(emptyLoad.state.profile.paletteHarmony).toBe("contrast");

      // Navigate to Profile, confirm persisted dials, and switch to Bright pop + Same color family
      fireEvent.click(screen.getByRole("button", { name: /^Profile$/i }));
      expect(
        screen
          .getByRole("button", { name: /^Deep & rich/i })
          .getAttribute("aria-pressed"),
      ).toBe("true");
      expect(
        screen
          .getByRole("button", { name: /^Playful contrast/i })
          .getAttribute("aria-pressed"),
      ).toBe("true");

      fireEvent.click(screen.getByRole("button", { name: /^Bright pop/i }));
      fireEvent.click(
        screen.getByRole("button", { name: /^Playful contrast/i }),
      );

      const updatedLoad = loadAppState();
      expect(updatedLoad.state.profile.paletteVibrancy).toBe("vivid");
      expect(updatedLoad.state.profile.paletteHarmony).toBe("contrast");

      // Navigate to Wardrobe and verify ItemDetailSheet swatch picker uses updated vivid + contrast palette
      fireEvent.click(screen.getByRole("button", { name: /^Wardrobe$/i }));
      fireEvent.click(screen.getByRole("button", { name: /^Add$/i }));

      const dialog = screen.getByRole("dialog");
      expect(
        within(dialog).getByRole("button", { name: "Crimson" }),
      ).toBeTruthy();
      expect(
        within(dialog).getByRole("button", { name: "Electric Blue" }),
      ).toBeTruthy();
      expect(
        within(dialog).queryByRole("button", { name: "Hyper Magenta" }),
      ).toBeNull();
      expect(container.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);
      expect(dialog.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);

      unmount();
    } finally {
      window.localStorage.clear();
    }
  });
});

describe("category sizing UI invariants (#13)", () => {
  const sampleCategorySizes: CategorySizes = {
    "Base Tops": "L",
    Bottoms: "32×30",
    "Dresses & One-Pieces": 'S, 4–6 · 38" length',
    "Layers & Outerwear": "L, 44R",
    Shoes: "10.5D",
  };

  it("renders all 5 category sizing inputs in ReferenceView, merges updates without clobbering, keeps Sizing Notes functional, and exposes no hex codes", () => {
    const onUpdateProfile = vi.fn();
    const baseState = createDefaultState("mid-cool");
    const state = {
      ...baseState,
      seeded: true,
      profile: {
        ...baseState.profile,
        categorySizes: sampleCategorySizes,
        sizingNotes: "Athletic thighs",
      },
    };

    const { container } = render(
      createElement(ReferenceView, {
        state,
        onUpdateProfile,
        onResetAndReseed: () => {},
        onSyncRoutine: () => {},
        onExportJson: () => "{}",
        onImportJson: () => ({ ok: true as const, state }),
      }),
    );

    for (const category of SIZABLE_CATEGORIES) {
      const input = screen.getByRole("textbox", {
        name: category,
      }) as HTMLInputElement;
      expect(input.tagName).toBe("INPUT");
      expect(input.className).toContain("min-h-11");
      expect(input.value).toBe(sampleCategorySizes[category]);
    }

    fireEvent.change(screen.getByRole("textbox", { name: "Bottoms" }), {
      target: { value: '32×30, L · 11" rise' },
    });
    expect(onUpdateProfile).toHaveBeenCalledWith({
      categorySizes: {
        ...sampleCategorySizes,
        Bottoms: '32×30, L · 11" rise',
      },
    });

    const sizingNotesTextarea = screen.getByRole("textbox", {
      name: "Sizing Notes",
    }) as HTMLTextAreaElement;
    expect(sizingNotesTextarea.tagName).toBe("TEXTAREA");
    expect(sizingNotesTextarea.value).toBe("Athletic thighs");

    fireEvent.change(sizingNotesTextarea, {
      target: { value: "Prefer mid-rise" },
    });
    expect(onUpdateProfile).toHaveBeenLastCalledWith({
      sizingNotes: "Prefer mid-rise",
    });

    expect(container.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);
  });

  const bottomsItem: WardrobeItem = {
    id: "sizing-item-bottoms",
    title: "Navy Chinos",
    category: "Bottoms",
    garmentType: "chinos",
    colorName: "Navy",
    colorHex: "#1E2A3A",
    season: "Year-Round",
    status: "Need",
    notes: "",
  };

  it("shows read-only category size in ItemDetailSheet Edit mode and updates live on Category change", () => {
    render(
      createElement(ItemDetailSheet, {
        open: true,
        onOpenChange: () => {},
        item: bottomsItem,
        activePalette: resolvePalette("mid-cool", "balanced"),
        categorySizes: {
          Bottoms: '32×30, L · 11" rise',
          "Base Tops": "L",
        },
        onSaveNew: () => {},
        onUpdateItem: () => {},
        onSetStatus: () => {},
        onAdjustSockOwned: vi.fn(),
        onSetSockTarget: vi.fn(),
        onDeleteItem: () => {},
      }),
    );

    const bottomsLine = screen.getByText(
      (_content, element) =>
        element?.tagName === "P" &&
        element.textContent === 'Bottoms size: 32×30, L · 11" rise',
    );
    expect(bottomsLine).toBeTruthy();
    expect(bottomsLine.querySelector("input, textarea, select")).toBeNull();
    expect(screen.queryByRole("textbox", { name: /size/i })).toBeNull();

    const categorySelect = screen.getByLabelText("Category");
    fireEvent.change(categorySelect, { target: { value: "Base Tops" } });
    expect(
      screen.getByText(
        (_content, element) =>
          element?.tagName === "P" &&
          element.textContent === "Base Tops size: L",
      ),
    ).toBeTruthy();
    expect(screen.queryByText(/Bottoms size:/)).toBeNull();

    fireEvent.change(categorySelect, { target: { value: "Accessories" } });
    expect(screen.queryByText(/size:/i)).toBeNull();
  });

  it.each<{ label: string; categorySizes: CategorySizes | undefined }>([
    { label: "omitted categorySizes", categorySizes: undefined },
    { label: "missing matching category", categorySizes: { "Base Tops": "L" } },
    { label: "empty string", categorySizes: { Bottoms: "" } },
    { label: "whitespace only", categorySizes: { Bottoms: "   " } },
  ])(
    "omits the category size line in ItemDetailSheet when $label",
    ({ categorySizes }) => {
      render(
        createElement(ItemDetailSheet, {
          open: true,
          onOpenChange: () => {},
          item: bottomsItem,
          activePalette: resolvePalette("mid-cool", "balanced"),
          categorySizes,
          onSaveNew: () => {},
          onUpdateItem: () => {},
          onSetStatus: () => {},
          onAdjustSockOwned: vi.fn(),
          onSetSockTarget: vi.fn(),
          onDeleteItem: () => {},
        }),
      );

      expect(screen.queryByText(/size:/i)).toBeNull();
    },
  );

  it("derives the saved sock status from the live item counts, not the stale draft (#109)", () => {
    // The sheet's stepper dispatches to the store while open; by save time
    // the live item may have reached its target (Owned). The sock save
    // branch must derive status from the LIVE counts, so a title-only save
    // cannot restore the stale draft "Need" on a 5/5 group.
    const sockAtOpen: WardrobeItem = {
      id: "starter-mid-cool-accessories-crew-socks",
      title: "Charcoal Crew Socks",
      category: "Accessories",
      garmentType: "crew-socks",
      colorName: "Charcoal",
      colorHex: "#363B40",
      season: "Year-Round",
      status: "Need",
      notes: "",
      ownedCount: 2,
      targetCount: 5,
    };
    const sockAfterStepper: WardrobeItem = {
      ...sockAtOpen,
      ownedCount: 5,
      status: "Owned",
    };
    const onUpdateItem = vi.fn();

    const { rerender } = render(
      createElement(ItemDetailSheet, {
        open: true,
        onOpenChange: () => {},
        item: sockAtOpen,
        activePalette: resolvePalette("mid-cool", "balanced"),
        categorySizes: undefined,
        onSaveNew: () => {},
        onUpdateItem,
        onSetStatus: () => {},
        onAdjustSockOwned: () => {},
        onSetSockTarget: () => {},
        onDeleteItem: () => {},
      }),
    );

    // The user edits the title BEFORE the live item changes: the save must
    // submit the EDITED title together with the live 5/5 counts and derived
    // Owned status — a sheet that silently reset its draft whenever its item
    // prop changed would pass count-only assertions.
    const titleInput = screen.getByLabelText(/Title/i) as HTMLInputElement;
    fireEvent.change(titleInput, { target: { value: "Everyday Crew Socks" } });

    // Stepper commits land in the store while the sheet stays open.
    rerender(
      createElement(ItemDetailSheet, {
        open: true,
        onOpenChange: () => {},
        item: sockAfterStepper,
        activePalette: resolvePalette("mid-cool", "balanced"),
        categorySizes: undefined,
        onSaveNew: () => {},
        onUpdateItem,
        onSetStatus: () => {},
        onAdjustSockOwned: () => {},
        onSetSockTarget: () => {},
        onDeleteItem: () => {},
      }),
    );

    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect(onUpdateItem).toHaveBeenCalledTimes(1);
    const payload = onUpdateItem.mock.calls[0]?.[1] as Record<string, unknown>;
    expect(payload.title).toBe("Everyday Crew Socks");
    expect(payload.status).toBe("Owned");
    expect(payload.ownedCount).toBe(5);
    expect(payload.targetCount).toBe(5);
  });

  it("never displays saved categorySizes on WardrobeView grid cards", () => {
    const detailedSizes: CategorySizes = {
      "Base Tops": 'L · 22.5" pit-to-pit',
      Bottoms: '32×30, L · 11" rise',
      "Layers & Outerwear": "L, 44R",
      Shoes: "10.5D",
    };
    const baseState = createDefaultState("mid-cool");
    const seededItems = buildStarterCapsule("mid-cool");
    const populatedState = {
      ...baseState,
      seeded: true,
      items: seededItems,
      profile: {
        ...baseState.profile,
        categorySizes: detailedSizes,
        sizingNotes: "Prefer mid-rise",
      },
    };

    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(populatedState));
    try {
      const { container } = render(createElement(App));
      const cards = Array.from(container.querySelectorAll("article"));
      expect(cards.length).toBe(seededItems.length);

      const sizeValues = Object.values(detailedSizes).filter(
        (value): value is string => typeof value === "string",
      );
      for (const card of cards) {
        const text = card.textContent ?? "";
        for (const sizeValue of sizeValues) {
          expect(text).not.toContain(sizeValue);
        }
        expect(text).not.toMatch(/\bsize:/i);
        expect(text).not.toContain("Prefer mid-rise");
      }
    } finally {
      window.localStorage.clear();
    }
  });
});

describe("item search UI & persistence invariants (#12)", () => {
  it("propagates ReferenceView searchEngine choice through App persistence and ItemDetailSheet while keeping WardrobeView cards link-free", () => {
    const scrollToSpy = vi
      .spyOn(window, "scrollTo")
      .mockImplementation(() => {});

    try {
      window.localStorage.clear();
      const baseState = createDefaultState("mid-cool");
      const items: WardrobeItem[] = [
        {
          id: "search-need",
          title: "Oxford Shirt",
          category: "Base Tops",
          garmentType: "button-down",
          colorName: "Soft White",
          colorHex: "#EFEDE8",
          season: "Year-Round",
          status: "Need",
          notes: "",
        },
        {
          id: "search-upgrade",
          title: "Dark Brown Boots",
          category: "Shoes",
          garmentType: "boots",
          colorName: "Dark Brown",
          colorHex: "#4A372D",
          season: "Cold",
          status: "Upgrade",
          notes: "",
        },
        {
          id: "search-owned",
          title: "Navy Chinos",
          category: "Bottoms",
          garmentType: "chinos",
          colorName: "Navy",
          colorHex: "#1E2A3A",
          season: "Year-Round",
          status: "Owned",
          notes: "",
        },
      ];
      const initialState: AppState = {
        ...baseState,
        seeded: true,
        items,
        profile: {
          ...baseState.profile,
          wardrobeTrack: "menswear",
        },
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(initialState));

      const firstRender = render(createElement(App));
      expect(firstRender.container.querySelectorAll("article a")).toHaveLength(
        0,
      );
      expect(screen.queryByText(/Search on/i)).toBeNull();

      fireEvent.click(screen.getByRole("button", { name: /^Profile$/i }));
      const searchRegion = screen.getByRole("region", { name: "Item Search" });
      const googleButton = within(searchRegion).getByRole("button", {
        name: "Google",
      });
      fireEvent.click(googleButton);
      expect(googleButton.getAttribute("aria-pressed")).toBe("true");
      expect(loadAppState().state.profile.searchEngine).toBe("google");
      firstRender.unmount();

      const reloadedRender = render(createElement(App));
      fireEvent.click(screen.getByRole("button", { name: /^Profile$/i }));
      expect(
        within(screen.getByRole("region", { name: "Item Search" }))
          .getByRole("button", { name: "Google" })
          .getAttribute("aria-pressed"),
      ).toBe("true");

      fireEvent.click(screen.getByRole("button", { name: /^Wardrobe$/i }));
      expect(
        reloadedRender.container.querySelectorAll("article a"),
      ).toHaveLength(0);

      const needCardButton = screen.getByText("Oxford Shirt").closest("button");
      expect(needCardButton).not.toBeNull();
      if (!needCardButton) {
        return;
      }
      fireEvent.click(needCardButton);
      const needDialog = screen.getByRole("dialog");
      const needLink = within(needDialog).getByRole("link", {
        name: /Search on Google/i,
      }) as HTMLAnchorElement;
      expect(needLink.getAttribute("target")).toBe("_blank");
      expect(needLink.getAttribute("rel")).toBe("noopener noreferrer");
      expect(needLink.classList.contains("min-h-11")).toBe(true);
      expect(needLink.getAttribute("href")).toBe(
        buildItemSearchUrl(
          {
            title: "Oxford Shirt",
            colorName: "Soft White",
            garmentType: "button-down",
            wardrobeTrack: "menswear",
          },
          "google",
        ),
      );
      expect(needDialog.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);
      fireEvent.click(
        within(needDialog).getByRole("button", { name: "Cancel" }),
      );

      const upgradeCardButton = screen
        .getByText("Dark Brown Boots")
        .closest("button");
      expect(upgradeCardButton).not.toBeNull();
      if (!upgradeCardButton) {
        return;
      }
      fireEvent.click(upgradeCardButton);
      const upgradeDialog = screen.getByRole("dialog");
      expect(
        within(upgradeDialog)
          .getByRole("link", { name: /Search on Google/i })
          .getAttribute("href"),
      ).toBe(
        buildItemSearchUrl(
          {
            title: "Dark Brown Boots",
            colorName: "Dark Brown",
            garmentType: "boots",
            wardrobeTrack: "menswear",
          },
          "google",
        ),
      );
      fireEvent.click(
        within(upgradeDialog).getByRole("button", { name: "Cancel" }),
      );

      const ownedCardButton = screen.getByText("Navy Chinos").closest("button");
      expect(ownedCardButton).not.toBeNull();
      if (!ownedCardButton) {
        return;
      }
      fireEvent.click(ownedCardButton);
      const ownedDialog = screen.getByRole("dialog");
      expect(
        within(ownedDialog).queryByRole("link", { name: /Search on/i }),
      ).toBeNull();
      expect(reloadedRender.container.textContent ?? "").not.toMatch(
        /#[0-9A-Fa-f]{6}/,
      );
      reloadedRender.unmount();
    } finally {
      scrollToSpy.mockRestore();
      window.localStorage.clear();
    }
  });

  it("preserves searchEngine across useWardrobeStore startEmpty, loadStarterCapsule, resetAndReseed, and syncRoutine", () => {
    window.localStorage.clear();
    const { result, unmount } = renderHook(() => useWardrobeStore());
    try {
      act(() => {
        result.current.updateProfile({ searchEngine: "amazon" });
      });
      expect(result.current.state.profile.searchEngine).toBe("amazon");

      act(() => {
        result.current.startEmpty("mid-cool", DEFAULT_STARTER_ROUTINE);
      });
      expect(result.current.state.profile.searchEngine).toBe("amazon");

      act(() => {
        result.current.loadStarterCapsule("mid-cool", DEFAULT_STARTER_ROUTINE);
      });
      expect(result.current.state.profile.searchEngine).toBe("amazon");

      act(() => {
        result.current.syncRoutine(DEFAULT_STARTER_ROUTINE);
      });
      expect(result.current.state.profile.searchEngine).toBe("amazon");

      act(() => {
        result.current.resetAndReseed("mid-warm");
      });
      expect(result.current.state.profile.searchEngine).toBe("amazon");
    } finally {
      unmount();
      window.localStorage.clear();
    }
  });

  it("never throws URIError on unpaired UTF-16 surrogates in title or colorName across all search engines", () => {
    const malformedInputs = [
      {
        title: "\ud800",
        colorName: "Navy",
        garmentType: "jeans" as const,
      },
      {
        title: "Jeans \udfff",
        colorName: "\ud800",
        garmentType: "jeans" as const,
      },
      {
        title: "\udc00Oxford\ud800",
        colorName: "Soft\udfff White",
        garmentType: "button-down" as const,
      },
    ];

    for (const input of malformedInputs) {
      for (const engine of SEARCH_ENGINES) {
        const url = buildItemSearchUrl(
          { ...input, wardrobeTrack: "menswear" },
          engine,
        );
        expect(url.startsWith("https://")).toBe(true);
        expect(decodeURIComponent(url)).toContain("\uFFFD");
      }
    }
  });
});

describe("smart item defaults & color rotation invariants (#15)", () => {
  it("resolves a valid starter template and default season for every garment type across all 3 wardrobe tracks", () => {
    // Aggregate every violation before asserting once (brain.md #58 sweep rule).
    const violations: string[] = [];
    for (const track of WARDROBE_TRACKS) {
      const trackTemplates = new Map(
        getStarterTemplates(track).map((template) => [
          template.garmentType,
          template,
        ]),
      );

      for (const garmentType of GARMENT_TYPES) {
        // Issue #109: sock groups are deliberately template-free (they seed
        // from computeSockDemand, not STARTER_TEMPLATES), so their smart
        // default season is pinned Year-Round instead of template-derived.
        if (isSockGarmentType(garmentType)) {
          if (getDefaultSeasonForGarment(garmentType, track) !== "Year-Round") {
            violations.push(
              `sock default season for ${garmentType} (${track}) must be Year-Round`,
            );
          }
          continue;
        }
        const template = getStarterTemplateForGarment(garmentType, track);
        if (!template) {
          violations.push(
            `missing starter template for ${garmentType} (${track})`,
          );
          continue;
        }

        const trackTemplate = trackTemplates.get(garmentType);
        if (trackTemplate) {
          expect(template).toEqual(trackTemplate);
        }

        const defaultSeason = getDefaultSeasonForGarment(garmentType, track);
        if (!SEASONS.includes(defaultSeason)) {
          violations.push(
            `default season for ${garmentType} (${track}) is not a valid Season: ${defaultSeason}`,
          );
        }
        if (defaultSeason !== template.season) {
          violations.push(
            `default season for ${garmentType} (${track}) is ${defaultSeason} but the template says ${template.season}`,
          );
        }
      }
    }
    expect(violations).toEqual([]);
  });

  it("keeps getGarmentColorRotation and recommendNextColorForGarment valid and vivid-restrained across all 288 palettes, 56 garments, and 3 tracks", () => {
    const archetypeMatrix: readonly GarmentType[] = [
      "jeans",
      "chinos",
      "crewneck-tee",
      "button-down",
      "hoodie",
      "blazer",
      "day-dress",
      "suit",
      "tote",
      "belt",
    ];

    for (const id of PALETTE_IDS) {
      for (const appetite of COLOR_APPETITES) {
        for (const vibrancy of PALETTE_VIBRANCIES) {
          for (const harmony of PALETTE_HARMONIES) {
            const mood = { vibrancy, harmony } as const;
            const palette = resolvePalette(id, appetite, mood);

            for (const garmentType of archetypeMatrix) {
              const rotation = getGarmentColorRotation({
                garmentType,
                activePalette: palette,
                wardrobeTrack: "menswear",
                colorAppetite: appetite,
                paletteMood: mood,
              });
              expect(rotation.length).toBeGreaterThan(0);
              expect(new Set(rotation.map((swatch) => swatch.name)).size).toBe(
                rotation.length,
              );
              expect(new Set(rotation.map((swatch) => swatch.hex)).size).toBe(
                rotation.length,
              );
              const assertValidSwatch = (swatch: {
                readonly name: string;
                readonly hex: string;
              }) => {
                expect(
                  isInPaletteOrReduced(
                    { colorHex: swatch.hex, garmentType },
                    palette,
                    "menswear",
                  ),
                ).toBe(true);
                const normalizedHex = normalizeHex(swatch.hex);
                const nativeSwatch = palette.swatches.find(
                  (entry) => normalizeHex(entry.hex) === normalizedHex,
                );
                if (nativeSwatch !== undefined) {
                  expect(swatch.name).toBe(nativeSwatch.name);
                  return;
                }
                const materialSwatch = findGarmentMaterialSwatch(
                  swatch.hex,
                  garmentType,
                  palette,
                );
                if (materialSwatch !== undefined) {
                  expect(swatch.name).toBe(materialSwatch.name);
                  return;
                }
                const lineage = findReductionLineage(
                  swatch.hex,
                  garmentType,
                  "menswear",
                  palette,
                );
                expect(lineage).not.toBeNull();
                expect(swatch.name).toBe(lineage?.targetSwatch.name);
              };
              for (const swatch of rotation) {
                assertValidSwatch(swatch);
              }

              const allowVivid =
                GARMENT_CATEGORY_BY_TYPE[garmentType] !== "Bottoms" &&
                VIVID_ELIGIBLE_GARMENT_TYPES.has(garmentType);
              if (!allowVivid) {
                expect(
                  rotation.some((swatch) => swatch.isStatement === true),
                ).toBe(false);
              }

              for (const season of SEASONS) {
                const picked = recommendNextColorForGarment({
                  garmentType,
                  season,
                  activePalette: palette,
                  wardrobeTrack: "menswear",
                  colorAppetite: appetite,
                  paletteMood: mood,
                });
                assertValidSwatch(picked);
                if (!allowVivid) {
                  expect(picked.isStatement).not.toBe(true);
                }
              }
            }
          }
        }
      }
    }

    for (const track of WARDROBE_TRACKS) {
      for (const id of PALETTE_IDS) {
        for (const mood of [
          { vibrancy: "muted", harmony: "balanced" },
          { vibrancy: "vivid", harmony: "contrast" },
        ] as const) {
          const palette = resolvePalette(id, "rich", mood);

          for (const garmentType of GARMENT_TYPES) {
            const rotation = getGarmentColorRotation({
              garmentType,
              activePalette: palette,
              wardrobeTrack: track,
              colorAppetite: "rich",
              paletteMood: mood,
            });
            expect(rotation.length).toBeGreaterThan(0);
            const assertValidTrackSwatch = (swatch: {
              readonly name: string;
              readonly hex: string;
            }) => {
              expect(
                isInPaletteOrReduced(
                  { colorHex: swatch.hex, garmentType },
                  palette,
                  track,
                ),
              ).toBe(true);
              const normalizedHex = normalizeHex(swatch.hex);
              const nativeSwatch = palette.swatches.find(
                (entry) => normalizeHex(entry.hex) === normalizedHex,
              );
              if (nativeSwatch !== undefined) {
                expect(swatch.name).toBe(nativeSwatch.name);
                return;
              }
              const materialSwatch = findGarmentMaterialSwatch(
                swatch.hex,
                garmentType,
                palette,
              );
              if (materialSwatch !== undefined) {
                expect(swatch.name).toBe(materialSwatch.name);
                return;
              }
              const lineage = findReductionLineage(
                swatch.hex,
                garmentType,
                track,
                palette,
              );
              expect(lineage).not.toBeNull();
              expect(swatch.name).toBe(lineage?.targetSwatch.name);
            };
            for (const swatch of rotation) {
              assertValidTrackSwatch(swatch);
            }

            const picked = recommendNextColorForGarment({
              garmentType,
              season: getDefaultSeasonForGarment(garmentType, track),
              activePalette: palette,
              wardrobeTrack: track,
              colorAppetite: "rich",
              paletteMood: mood,
            });
            assertValidTrackSwatch(picked);

            if (
              GARMENT_CATEGORY_BY_TYPE[garmentType] === "Bottoms" ||
              !VIVID_ELIGIBLE_GARMENT_TYPES.has(garmentType)
            ) {
              expect(
                rotation.some((swatch) => swatch.isStatement === true),
              ).toBe(false);
              expect(picked.isStatement).not.toBe(true);
            }
          }
        }
      }
    }

    // Renamed vivid items matched by hex must still enforce Base Tops <= 1 and MAX_VIVID_ITEMS caps.
    const vividMood = { vibrancy: "vivid", harmony: "contrast" } as const;
    const vividPalette = resolvePalette("mid-cool", "rich", vividMood);
    const statements = vividPalette.swatches.filter(
      (swatch) => swatch.isStatement === true,
    );
    expect(statements.length).toBeGreaterThanOrEqual(2);
    const firstStatement = statements[0];
    const secondStatement = statements[1];
    if (!firstStatement || !secondStatement) {
      return;
    }

    const oneRenamedBaseTopVivid: WardrobeItem[] = [
      {
        id: "renamed-base-vivid",
        title: "Custom Bright Tee",
        category: "Base Tops",
        garmentType: "crewneck-tee",
        colorName: "Custom Bright",
        colorHex: firstStatement.hex,
        season: "Year-Round",
        status: "Owned",
        notes: "",
      },
    ];
    const twoRenamedVivid: WardrobeItem[] = [
      ...oneRenamedBaseTopVivid,
      {
        id: "renamed-layer-vivid",
        title: "Custom Second Bright Hoodie",
        category: "Layers & Outerwear",
        garmentType: "hoodie",
        colorName: "Custom Second Bright",
        colorHex: secondStatement.hex,
        season: "Cold",
        status: "Need",
        notes: "",
      },
    ];

    for (const track of WARDROBE_TRACKS) {
      const secondBaseTopPick = recommendNextColorForGarment({
        garmentType: "long-sleeve-tee",
        season: "Year-Round",
        activePalette: vividPalette,
        existingItems: oneRenamedBaseTopVivid,
        wardrobeTrack: track,
        colorAppetite: "rich",
        paletteMood: vividMood,
      });
      expect(secondBaseTopPick.isStatement).not.toBe(true);

      const atCapPick = recommendNextColorForGarment({
        garmentType: "hoodie",
        season: "Cold",
        activePalette: vividPalette,
        existingItems: twoRenamedVivid,
        wardrobeTrack: track,
        colorAppetite: "rich",
        paletteMood: vividMood,
      });
      expect(atCapPick.isStatement).not.toBe(true);
    }
  }, 15_000);

  it("pins the frozen seasonal lounge-bottom recommendations that seeding waves must not re-lead (#116 repair)", () => {
    // tests/itemDefaults.test.ts sits outside every seeding wave's owned
    // paths, yet its frozen seasonal contracts depend on the lounge-bottom
    // rotation bucket order maintained in src/lib/seeding/. The #116 repair
    // surfaced this coupling: promoting Stone into the knit-first joggers
    // buckets broke the frozen mid-cool Warm joggers recommendation (Olive)
    // while its lounge-shorts counterpart (Stone) stayed pinned. Mirror both
    // frozen contracts here so a future re-lead fails at this owned-file
    // gate instead of leaking into the unowned suite. A wave that
    // deliberately re-leads these cells must update BOTH this pin and
    // tests/itemDefaults.test.ts, with itemDefaults ownership granted
    // explicitly in the order.
    const midCool = resolvePalette("mid-cool", "balanced");
    const warmJoggers = recommendNextColorForGarment({
      garmentType: "joggers",
      season: "Warm",
      activePalette: midCool,
      wardrobeTrack: "menswear",
      colorAppetite: "balanced",
    });
    expect(warmJoggers.name).toBe("Olive");
    const warmShorts = recommendNextColorForGarment({
      garmentType: "lounge-shorts",
      season: "Warm",
      activePalette: midCool,
      wardrobeTrack: "menswear",
      colorAppetite: "balanced",
    });
    expect(warmShorts.name).toBe("Stone");
  });

  it("pins the unified per-garment subTier ladders from the relocated color-family hierarchy (#117)", () => {
    // Issue #117 / #188 relocated styleCoach.ts's getSecondaryTierBucket
    // switch into evaluateSubTier in src/lib/seeding/stylingRules.ts, attached
    // to every evaluateGarmentColorFit return as GarmentColorFitEvaluation.subTier.
    // Each value must equal the former bucket for the same (garmentType,
    // swatch) pair — a verbatim relocation, not a redesign. Name-driven and
    // ordinal-independent: hex/role are inert for these ladder swatches.
    const syntheticSwatch = (name: string) => ({
      name,
      hex: "#000000",
      role: "anchor" as const,
    });

    const subTierLadders: Readonly<
      Record<string, readonly (readonly [string, number])[]>
    > = {
      // #116 bucket order is intentionally monotonic: dark fabric, then knit
      // staples, then dark-blue, then earth-green, then woven light-mid
      // (Stone deferred to woven — the frozen mid-cool Warm joggers lead
      // Olive stays ahead of it).
      joggers: [
        ["Charcoal", 0],
        ["Light Gray", 1],
        ["Navy", 2],
        ["Olive", 3],
        ["Stone", 4],
      ],
      // Knit staples AND warm-lounge Stone share subTier 0 on lounge-shorts.
      "lounge-shorts": [
        ["Light Gray", 0],
        ["Stone", 0],
        ["Oatmeal", 0],
        ["Navy", 1],
        ["Charcoal", 2],
        ["Olive", 3],
      ],
      leggings: [
        ["Charcoal", 0],
        ["Navy", 1],
        ["Olive", 2],
        ["Light Gray", 3],
      ],
    };

    const violations: string[] = [];
    for (const [garmentType, ladder] of Object.entries(subTierLadders)) {
      for (const [index, [name, expectedSubTier]] of ladder.entries()) {
        const actual = evaluateGarmentColorFit(
          garmentType as GarmentType,
          syntheticSwatch(name),
          0,
          undefined,
          DEFAULT_WARDROBE_TRACK,
        ).subTier;
        if (actual !== expectedSubTier) {
          violations.push(
            `${garmentType} ${name}: subTier ${actual} != frozen ${expectedSubTier}`,
          );
        }
        if (index > 0) {
          const previous = ladder[index - 1];
          if (previous === undefined) {
            continue;
          }
          const previousSubTier = evaluateGarmentColorFit(
            garmentType as GarmentType,
            syntheticSwatch(previous[0]),
            0,
            undefined,
            DEFAULT_WARDROBE_TRACK,
          ).subTier;
          // Non-decreasing: the ladders deliberately tie at subTier 0
          // (lounge-shorts knit + warm-lounge staples), so strict < would
          // contradict the exact pins above.
          if (previousSubTier > actual) {
            violations.push(
              `${garmentType} ladder not monotonic: ${previous[0]} (${previousSubTier}) > ${name} (${actual})`,
            );
          }
        }
      }
    }
    expect(violations).toEqual([]);
  });

  it("pins the composer's veto precedence: statement feasibility fires before the forbidden-tier check (#118)", () => {
    // A vivid statement swatch on a bottom trips BOTH -Infinity vetoes: no
    // bottom is vivid-eligible (isStatementAllowed -> false) and the bottoms
    // evaluator forbids every statement swatch outright. The composer checks
    // feasibility first, so the explain output must name the slot-infeasible
    // veto. Every #118 veto fixture in tests/styleCoach.test.ts trips a
    // single veto and the fold-equality matrix compares two consumers of
    // the same composer, so this both-tripping pair is the only pin that
    // can catch a veto-order swap.
    const BOTTOM_GARMENT_TYPES: readonly GarmentType[] = [
      "jeans",
      "chinos",
      "shorts",
      "trousers",
      "midi-skirt",
      "joggers",
      "leggings",
      "lounge-shorts",
    ];

    const buildLedger = (palette: ColorPalette): RackLedger => {
      const swatchOklchByHex = new Map<string, OklchColor | null>();
      for (const swatch of palette.swatches) {
        swatchOklchByHex.set(
          swatch.hex.trim().toUpperCase(),
          hexToOklch(swatch.hex),
        );
      }
      return {
        palette,
        routine: DEFAULT_STARTER_ROUTINE,
        track: "menswear",
        totalClothingCount: 12,
        hasOvershirtInScope: false,
        hasNonDeepAccent: true,
        hasNonPastelAccent: true,
        placed: [],
        typeColorCounts: new Map(),
        coreBottomClaims: new Set(),
        vividTracker: createVividTracker(palette),
        dressTiersByType: new Map(),
        swatchOklchByHex,
      };
    };

    const violations: string[] = [];
    let sweptPairs = 0;
    for (const paletteId of PALETTE_IDS) {
      const palette = resolvePalette(paletteId, DEFAULT_COLOR_APPETITE, {
        vibrancy: "vivid",
        harmony: DEFAULT_PALETTE_HARMONY,
      });
      const ledger = buildLedger(palette);
      const statementSwatches = palette.swatches.filter(
        (swatch) => swatch.isStatement === true,
      );
      if (statementSwatches.length === 0) {
        violations.push(
          `${paletteId}: no statement swatches under vivid vibrancy`,
        );
        continue;
      }
      for (const swatch of statementSwatches) {
        for (const garmentType of BOTTOM_GARMENT_TYPES) {
          if (VIVID_ELIGIBLE_GARMENT_TYPES.has(garmentType)) {
            violations.push(
              `${garmentType} became vivid-eligible; pick a non-eligible bottom`,
            );
            continue;
          }
          // Premise: the tier check on this pair would veto too, so the two
          // -Infinity paths genuinely compete and precedence is observable.
          if (
            evaluateGarmentColorFit(
              garmentType,
              swatch,
              0,
              undefined,
              ledger.track,
            ).tier !== "forbidden"
          ) {
            violations.push(
              `${paletteId} ${swatch.name} on ${garmentType}: bottoms no longer forbid statements, so the pair stops tripping both vetoes`,
            );
            continue;
          }
          sweptPairs += 1;
          const contributions = explainSwatchScore(
            ledger,
            { garmentType, season: "Year-Round", ordinal: 0 },
            swatch,
            { allowAccents: true, swatchIndex: 0 },
          );
          const veto = contributions[0];
          if (
            contributions.length !== 1 ||
            veto?.rule !== "slot-infeasible" ||
            veto?.delta !== Number.NEGATIVE_INFINITY
          ) {
            violations.push(
              `${paletteId} ${swatch.name} on ${garmentType}: expected slot-infeasible (feasibility precedes the tier-forbidden check), got [${contributions
                .map(
                  (contribution) =>
                    `${contribution.rule}:${contribution.delta}`,
                )
                .join(", ")}]`,
            );
          }
        }
      }
    }
    expect(sweptPairs).toBeGreaterThan(0);
    expect(violations).toEqual([]);
  });

  it("keeps off-palette replacement eligibility statement-free for garments outside VIVID_ELIGIBLE_GARMENT_TYPES (audit P1-2 / WI-2)", () => {
    // The closest-match path (suggestOffPaletteReplacement Owned/Upgrade) must
    // obey the same statement cap as seeding — bright pieces never land on
    // heritage tailored/formal silhouettes (tie, sling, bag) via eligibility.
    const violations: string[] = [];
    let combinations = 0;
    for (const paletteId of PALETTE_IDS) {
      for (const appetite of COLOR_APPETITES) {
        for (const vibrancy of PALETTE_VIBRANCIES) {
          for (const harmony of PALETTE_HARMONIES) {
            combinations += 1;
            const mood = { vibrancy, harmony };
            const palette = resolvePalette(paletteId, appetite, mood);
            for (const garmentType of GARMENT_TYPES) {
              if (VIVID_ELIGIBLE_GARMENT_TYPES.has(garmentType)) {
                continue;
              }
              const eligible = getEligibleSwatchesForGarment(
                garmentType,
                palette,
                {
                  wardrobeTrack: "menswear",
                  colorAppetite: appetite,
                  tuning: mood,
                },
              );
              for (const swatch of eligible) {
                if (swatch.isStatement === true) {
                  violations.push(
                    `${paletteId} (${appetite}, ${vibrancy}/${harmony}): ${garmentType} eligibility includes statement ${swatch.name}`,
                  );
                }
              }
            }
          }
        }
      }
    }
    expect(combinations).toBe(288);
    expect(violations, violations.join("\n")).toEqual([]);
  });

  it("wires existingItems, colorAppetite, and paletteMood from App into ItemDetailSheet Create defaults without filtering silhouettes or exposing hex codes", () => {
    const scrollToSpy = vi
      .spyOn(window, "scrollTo")
      .mockImplementation(() => {});

    try {
      window.localStorage.clear();
      const baseState = createDefaultState("mid-cool");
      const seededItems: WardrobeItem[] = [
        {
          id: "seed-tee-white",
          title: "Soft White T-Shirt",
          category: "Base Tops",
          garmentType: "crewneck-tee",
          colorName: "Soft White",
          colorHex: "#EFEDE8",
          season: "Year-Round",
          status: "Owned",
          notes: "",
        },
        {
          id: "seed-ls-vivid",
          title: "Custom Electric Long-Sleeve Tee",
          category: "Base Tops",
          garmentType: "long-sleeve-tee",
          colorName: "Custom Electric",
          colorHex: "#1F5EFF",
          season: "Cold",
          status: "Owned",
          notes: "",
        },
        {
          id: "seed-hoodie-charcoal",
          title: "Charcoal Hoodie",
          category: "Layers & Outerwear",
          garmentType: "hoodie",
          colorName: "Charcoal",
          colorHex: "#363B40",
          season: "Cold",
          status: "Owned",
          notes: "",
        },
      ];
      const initialState: AppState = {
        ...baseState,
        seeded: true,
        items: seededItems,
        profile: {
          ...baseState.profile,
          activePaletteId: "mid-cool",
          colorAppetite: "rich",
          paletteVibrancy: "vivid",
          paletteHarmony: "contrast",
          wardrobeTrack: "menswear",
        },
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(initialState));

      const { unmount } = render(createElement(App));

      const findSwatchButton = (dialog: HTMLElement, swatchName: string) =>
        within(dialog).getByRole("button", {
          name: new RegExp(`^${swatchName}(?:\\s*Suggested)?$`),
        });

      fireEvent.click(screen.getByRole("button", { name: /^Add$/i }));
      const firstDialog = screen.getByRole("dialog");

      const categorySelect = within(firstDialog).getByLabelText("Category");
      const silhouetteGroup = within(firstDialog).getByRole("group", {
        name: "Silhouette",
      });
      const seasonSelect = within(firstDialog).getByLabelText(
        "Season",
      ) as HTMLSelectElement;
      expect(
        Boolean(
          categorySelect.compareDocumentPosition(silhouetteGroup) &
            Node.DOCUMENT_POSITION_FOLLOWING,
        ),
      ).toBe(true);
      expect(
        Boolean(
          silhouetteGroup.compareDocumentPosition(seasonSelect) &
            Node.DOCUMENT_POSITION_FOLLOWING,
        ),
      ).toBe(true);

      // Base Tops -> Crewneck Tee skips owned Soft White and avoids vivid statement (Base Tops <= 1) -> Pewter (#173 canonical knit-light-gray ahead of common Stone).
      expect(seasonSelect.value).toBe("Year-Round");
      const colorInput = within(firstDialog).getByLabelText(
        "Color label",
      ) as HTMLInputElement;
      expect(colorInput.value).toBe("Pewter");
      expect(
        within(findSwatchButton(firstDialog, "Pewter")).getByText("Suggested"),
      ).toBeTruthy();

      // Changing Season keeps all Base Tops silhouettes visible.
      fireEvent.change(seasonSelect, { target: { value: "Cold" } });
      expect(
        within(firstDialog).getByRole("button", { name: "T-Shirt" }),
      ).toBeTruthy();
      expect(
        within(firstDialog).getByRole("button", { name: "Button-Down Shirt" }),
      ).toBeTruthy();

      // Reopen Add cleanly so Season isn't touched, then switch to Layers & Outerwear -> Hoodie.
      // Because totalCount === 1 < MAX_VIVID_ITEMS, Charcoal Hoodie is already owned,
      // and Electric Blue (#1F5EFF) is already used on seed-ls-vivid, App passes
      // existingItems/colorAppetite/paletteMood so Hoodie deduplicates to Hyper Magenta.
      fireEvent.click(
        within(firstDialog).getByRole("button", { name: "Cancel" }),
      );
      fireEvent.click(screen.getByRole("button", { name: /^Add$/i }));
      const secondDialog = screen.getByRole("dialog");
      fireEvent.change(within(secondDialog).getByLabelText("Category"), {
        target: { value: "Layers & Outerwear" },
      });
      expect(
        (within(secondDialog).getByLabelText("Season") as HTMLSelectElement)
          .value,
      ).toBe("Cold");
      expect(
        (within(secondDialog).getByLabelText("Color label") as HTMLInputElement)
          .value,
      ).toBe("Hyper Magenta");
      expect(
        within(findSwatchButton(secondDialog, "Hyper Magenta")).getByText(
          "Suggested",
        ),
      ).toBeTruthy();

      fireEvent.change(within(secondDialog).getByLabelText("Title"), {
        target: { value: "Hyper Magenta Hoodie" },
      });
      fireEvent.click(
        within(secondDialog).getByRole("button", { name: "Add item" }),
      );

      // Reopen Add once MAX_VIVID_ITEMS (2) is reached: Hoodie now drops statement suggestions -> Navy,
      // while statement swatch buttons remain enabled and clickable.
      fireEvent.click(screen.getByRole("button", { name: /^Add$/i }));
      const thirdDialog = screen.getByRole("dialog");
      fireEvent.change(within(thirdDialog).getByLabelText("Category"), {
        target: { value: "Layers & Outerwear" },
      });
      expect(
        (within(thirdDialog).getByLabelText("Color label") as HTMLInputElement)
          .value,
      ).toBe("Navy");
      expect(
        within(findSwatchButton(thirdDialog, "Navy")).getByText("Suggested"),
      ).toBeTruthy();
      const hyperMagentaBtn = findSwatchButton(
        thirdDialog,
        "Hyper Magenta",
      ) as HTMLButtonElement;
      expect(hyperMagentaBtn.disabled).toBe(false);
      fireEvent.click(
        within(thirdDialog).getByRole("button", { name: "Cancel" }),
      );

      // Edit mode never renders Suggested and keeps existing item fields intact.
      const cardButton = screen
        .getByText("Soft White T-Shirt")
        .closest("button");
      expect(cardButton).not.toBeNull();
      if (!cardButton) {
        return;
      }
      fireEvent.click(cardButton);
      const editDialog = screen.getByRole("dialog");
      fireEvent.click(
        within(editDialog).getByRole("button", { name: "Change" }),
      );
      expect(within(editDialog).queryByText("Suggested")).toBeNull();
      expect(document.body.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);

      unmount();
    } finally {
      scrollToSpy.mockRestore();
      window.localStorage.clear();
    }
  });
});

describe("garment dress-tier purpose invariants (#55)", () => {
  it("keeps getGarmentDressTiers bidirectional with scheduleSizing across all tracks, climates, and active coverages", () => {
    expect(GARMENT_TYPES).toHaveLength(56);
    expect(Object.keys(DRESS_TIER_LABEL_BY_TIER)).toEqual([...DRESS_TIERS]);

    const tierIndexByValue = new Map(
      DRESS_TIERS.map((tier, index) => [tier, index]),
    );
    const activeCoverages = TIER_COVERAGES.filter(
      (coverage) => coverage !== "never",
    );

    for (const track of WARDROBE_TRACKS) {
      for (const garmentType of GARMENT_TYPES) {
        const tiers = getGarmentDressTiers(garmentType, track);
        expect(tiers.length).toBeGreaterThan(0);
        expect(new Set(tiers).size).toBe(tiers.length);

        let previousIndex = -1;
        for (const tier of tiers) {
          const index = tierIndexByValue.get(tier);
          expect(index).toBeDefined();
          if (index !== undefined) {
            expect(index).toBeGreaterThan(previousIndex);
            previousIndex = index;
          }
        }

        const expectedFormatted = tiers
          .map((tier) => DRESS_TIER_LABEL_BY_TIER[tier])
          .join(", ");
        expect(formatGarmentDressTiers(garmentType, track)).toBe(
          expectedFormatted,
        );
      }

      for (const tier of DRESS_TIERS) {
        for (const climate of CLIMATES) {
          for (const coverage of activeCoverages) {
            const routine: StarterRoutine = {
              climate,
              coverage: {
                lounge: tier === "lounge" ? coverage : "never",
                everyday: tier === "everyday" ? coverage : "never",
                "smart-casual": tier === "smart-casual" ? coverage : "never",
                "business-casual":
                  tier === "business-casual" ? coverage : "never",
                formal: tier === "formal" ? coverage : "never",
              },
            };
            const counts = computeStarterCounts(routine, track);
            for (const garmentType of GARMENT_TYPES) {
              if (counts[garmentType] > 0) {
                expect(
                  getGarmentDressTiers(garmentType, track),
                  `${track}/${climate}/${tier}/${coverage} seeded ${garmentType}`,
                ).toContain(tier);
              }
            }
          }
        }

        const fourSeasonMaxRoutine: StarterRoutine = {
          climate: "four-season",
          coverage: {
            lounge: tier === "lounge" ? "2-weeks" : "never",
            everyday: tier === "everyday" ? "2-weeks" : "never",
            "smart-casual": tier === "smart-casual" ? "2-weeks" : "never",
            "business-casual": tier === "business-casual" ? "2-weeks" : "never",
            formal: tier === "formal" ? "2-weeks" : "never",
          },
        };
        const maxCounts = computeStarterCounts(fourSeasonMaxRoutine, track);
        const poolsByGarment = new Map<GarmentType, readonly GarmentType[]>();
        for (const pool of getGarmentPools(track)) {
          const first = pool.types[0];
          if (first !== undefined) {
            const firstTiers = getGarmentDressTiers(first, track);
            for (const peer of pool.types) {
              expect(
                getGarmentDressTiers(peer, track),
                `${track} pool ${pool.id} peer ${peer} must match dress tiers`,
              ).toEqual(firstTiers);
              poolsByGarment.set(peer, pool.types);
            }
          }
        }

        for (const garmentType of GARMENT_TYPES) {
          const isInTrack = GARMENT_TRACKS_BY_TYPE[garmentType].includes(track);
          const isManualOnlyMenswearCarry =
            track === "menswear" &&
            (garmentType === "bag" || garmentType === "sling");
          if (!isInTrack || isManualOnlyMenswearCarry) {
            continue;
          }
          // Issue #109: sock groups seed through computeSockDemand's
          // dedicated sock pass, not computeStarterCounts, so the
          // schedule-sizing bidirectional check does not apply to them.
          if (isSockGarmentType(garmentType)) {
            continue;
          }
          if (getGarmentDressTiers(garmentType, track).includes(tier)) {
            const poolPeers = poolsByGarment.get(garmentType) ?? [garmentType];
            const poolSeededCount = poolPeers.reduce(
              (sum, peer) => sum + maxCounts[peer],
              0,
            );
            expect(
              poolSeededCount,
              `${track} ${garmentType} lists ${tier} in garmentPurpose but never seeds in computeStarterCounts`,
            ).toBeGreaterThan(0);
          }
        }
      }
    }
  });

  it("propagates profile.wardrobeTrack from App into ItemDetailSheet Wear for summary while keeping cards and Markdown export free of Wear for copy", () => {
    const scrollToSpy = vi
      .spyOn(window, "scrollTo")
      .mockImplementation(() => {});
    window.localStorage.clear();

    try {
      const onboardingRender = render(
        createElement(OnboardingView, {
          initialPaletteId: "mid-cool",
          onLoadStarterCapsule: () => {},
          onStartEmpty: () => {},
        }),
      );
      expect(screen.queryByText(/Wear for:/i)).toBeNull();
      onboardingRender.unmount();

      const baseState = createDefaultState("mid-cool");
      const seededState: AppState = {
        ...baseState,
        seeded: true,
        profile: {
          ...baseState.profile,
          wardrobeTrack: "gender-neutral",
        },
        items: [
          {
            id: "trousers-track-test",
            title: "Charcoal Trousers",
            category: "Bottoms",
            garmentType: "trousers",
            colorName: "Charcoal",
            colorHex: "#36383A",
            season: "Year-Round",
            status: "Need",
            notes: "",
          },
        ],
      };

      expect(buildShoppingContextMarkdown(seededState)).not.toMatch(
        /Wear for:/i,
      );
      expect(
        buildItemShoppingContextMarkdown(
          seededState.items[0] as WardrobeItem,
          seededState.profile,
        ),
      ).not.toMatch(/Wear for:/i);

      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(seededState));
      const appRender = render(createElement(App));

      const cards = Array.from(appRender.container.querySelectorAll("article"));
      expect(cards).toHaveLength(1);
      expect(cards[0]?.textContent ?? "").not.toMatch(/Wear for:/i);

      const cardButton = screen
        .getByText("Charcoal Trousers")
        .closest("button");
      expect(cardButton).not.toBeNull();
      if (!cardButton) {
        return;
      }
      fireEvent.click(cardButton);

      const neutralDialog = screen.getByRole("dialog");
      expect(
        within(neutralDialog)
          .getByText(/Wear for:/)
          .closest("p")?.textContent,
      ).toBe("Wear for: Everyday, Smart Casual, Business Casual");
      expect(neutralDialog.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);
      fireEvent.click(
        within(neutralDialog).getByRole("button", { name: "Cancel" }),
      );

      fireEvent.click(screen.getByRole("button", { name: /^Profile$/i }));
      const trackGroup = screen.getByRole("group", {
        name: "Starting wardrobe",
      });
      fireEvent.click(
        within(trackGroup).getByRole("button", { name: /^Menswear/i }),
      );

      fireEvent.click(screen.getByRole("button", { name: /^Wardrobe$/i }));
      const updatedCardButton = screen
        .getByText("Charcoal Trousers")
        .closest("button");
      expect(updatedCardButton).not.toBeNull();
      if (!updatedCardButton) {
        return;
      }
      fireEvent.click(updatedCardButton);

      const menswearDialog = screen.getByRole("dialog");
      expect(
        within(menswearDialog)
          .getByText(/Wear for:/)
          .closest("p")?.textContent,
      ).toBe("Wear for: Smart Casual, Business Casual");
      expect(appRender.container.textContent ?? "").not.toMatch(
        /#[0-9A-Fa-f]{6}/,
      );
      appRender.unmount();
    } finally {
      scrollToSpy.mockRestore();
      window.localStorage.clear();
    }
  });
});

describe("ItemDetailSheet live Shopping Guide & legacy note deduplication (#168)", () => {
  it("shows live Shopping Guide in Add mode, updates on silhouette and swatch changes, and uses the updated Notes placeholder", () => {
    const activePalette = resolvePalette("light-cool", "balanced");

    render(
      createElement(ItemDetailSheet, {
        open: true,
        onOpenChange: () => {},
        item: null,
        activePalette,
        wardrobeTrack: "menswear",
        onSaveNew: () => {},
        onUpdateItem: () => {},
        onSetStatus: () => {},
        onDeleteItem: () => {},
      }),
    );

    const dialog = screen.getByRole("dialog");
    const guideHeading = within(dialog).getByText("Shopping guide");
    const notesTextarea = within(dialog).getByLabelText(
      "Notes",
    ) as HTMLTextAreaElement;
    expect(notesTextarea.getAttribute("placeholder")).toBe(
      "Brand, size, fit notes, or where you bought it…",
    );
    expect(
      Boolean(
        guideHeading.compareDocumentPosition(notesTextarea) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ),
    ).toBe(true);

    // Initial Add draft starts on Base Tops -> Crewneck Tee with the reduced
    // Soft White stand-in (canonical White).
    const initialColorName = (
      within(dialog).getByLabelText("Color label") as HTMLInputElement
    ).value;
    expect(initialColorName).toBe("White");
    const initialSwatch = activePalette.swatches.find(
      (swatch) => swatch.name === initialColorName,
    );
    if (initialSwatch === undefined) {
      // Reduced stand-ins resolve through the catalog, not palette swatches.
      const catalogEntry = Object.values(SWATCH_CATALOG).find(
        (entry) => entry.name === initialColorName,
      );
      expect(catalogEntry).toBeDefined();
    }
    const initialCue = resolveColorRackCue(
      initialSwatch?.hex ?? SWATCH_CATALOG.white.hex,
      initialColorName,
      "crewneck-tee",
      "menswear",
    );
    const initialGuide = resolveGarmentGuide(
      "crewneck-tee",
      initialColorName,
      "menswear",
    );
    expect(initialCue).not.toBeNull();
    expect(initialGuide).not.toBeNull();
    if (initialCue !== null) {
      expect(within(dialog).getByText(initialCue)).toBeTruthy();
    }
    if (initialGuide !== null) {
      expect(within(dialog).getByText(initialGuide)).toBeTruthy();
    }

    // Changing silhouette updates Fabric & fit live.
    fireEvent.change(within(dialog).getByLabelText("Category"), {
      target: { value: "Shoes" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Sneakers" }));
    const sneakerColorName = (
      within(dialog).getByLabelText("Color label") as HTMLInputElement
    ).value;
    const leatherSneakersGuide = resolveGarmentGuide(
      "sneakers",
      sneakerColorName,
      "menswear",
      "smooth-leather",
    );
    expect(leatherSneakersGuide).not.toBeNull();
    if (leatherSneakersGuide !== null) {
      expect(within(dialog).getByText(leatherSneakersGuide)).toBeTruthy();
    }

    // Picking a different swatch updates Color rack cue live (with the
    // recommended smooth-leather finish), and selecting Suede updates both
    // Color rack cue and finish-specific Fabric & fit live.
    fireEvent.click(
      within(dialog).getByRole("button", { name: /^Light Gray(?:\s|$)/ }),
    );
    const lightGrayLeatherCue = resolveColorRackCue(
      SWATCH_CATALOG["light-gray"].hex,
      "Light Gray",
      "sneakers",
      "menswear",
      undefined,
      "smooth-leather",
    );
    expect(lightGrayLeatherCue).not.toBeNull();
    if (lightGrayLeatherCue !== null) {
      expect(within(dialog).getByText(lightGrayLeatherCue)).toBeTruthy();
    }

    fireEvent.click(within(dialog).getByRole("button", { name: "Suede" }));
    const lightGrayCue = resolveColorRackCue(
      SWATCH_CATALOG["light-gray"].hex,
      "Light Gray",
      "sneakers",
      "menswear",
      undefined,
      "suede",
    );
    const suedeSneakersGuide = resolveGarmentGuide(
      "sneakers",
      "Light Gray",
      "menswear",
      "suede",
    );
    expect(lightGrayCue).not.toBeNull();
    expect(suedeSneakersGuide).not.toBeNull();
    expect(suedeSneakersGuide).not.toBe(leatherSneakersGuide);
    if (lightGrayCue !== null) {
      expect(within(dialog).getByText(lightGrayCue)).toBeTruthy();
    }
    if (suedeSneakersGuide !== null) {
      expect(within(dialog).getByText(suedeSneakersGuide)).toBeTruthy();
    }
    expect(dialog.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);
  });

  it("omits the Color line in Shopping Guide when an item has a custom off-catalog color", () => {
    const activePalette = resolvePalette("mid-cool", "balanced");
    const offCatalogItem: WardrobeItem = {
      id: "custom-color-item",
      title: "Custom Jacket",
      category: "Layers & Outerwear",
      garmentType: "jacket",
      colorName: "Navy",
      colorHex: "#123456",
      season: "Cold",
      status: "Need",
      notes: "",
    };

    render(
      createElement(ItemDetailSheet, {
        open: true,
        onOpenChange: () => {},
        item: offCatalogItem,
        activePalette,
        wardrobeTrack: "menswear",
        onSaveNew: () => {},
        onUpdateItem: () => {},
        onSetStatus: () => {},
        onDeleteItem: () => {},
      }),
    );

    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("Shopping guide")).toBeTruthy();
    expect(within(dialog).getByText("Color:")).toBeTruthy();

    fireEvent.click(within(dialog).getByRole("button", { name: "Change" }));
    fireEvent.change(within(dialog).getByLabelText("Color label"), {
      target: { value: "Neon Plaid" },
    });

    expect(within(dialog).getByText("Shopping guide")).toBeTruthy();
    expect(within(dialog).queryByText("Color:")).toBeNull();
    const jacketGuide = resolveGarmentGuide("jacket", "Neon Plaid", "menswear");
    expect(jacketGuide).not.toBeNull();
    if (jacketGuide !== null) {
      expect(within(dialog).getByText(jacketGuide)).toBeTruthy();
    }
    expect(dialog.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);
  });

  it("deduplicates legacy seeded notes in Edit mode while preserving user-edited notes alongside Shopping Guide", () => {
    const activePalette = resolvePalette("mid-cool", "balanced");
    const seededJeansNote = getStarterTemplateForGarment(
      "jeans",
      "menswear",
    )?.notes;
    expect(seededJeansNote).toBeDefined();
    if (seededJeansNote === undefined) {
      return;
    }

    const legacyItem: WardrobeItem = {
      id: "legacy-jeans",
      title: "Dark Indigo Jeans",
      category: "Bottoms",
      garmentType: "jeans",
      colorName: "Dark Indigo",
      colorHex: SWATCH_CATALOG["dark-indigo"].hex,
      season: "Year-Round",
      status: "Need",
      notes: seededJeansNote,
    };

    const { rerender } = render(
      createElement(ItemDetailSheet, {
        open: true,
        onOpenChange: () => {},
        item: legacyItem,
        activePalette,
        wardrobeTrack: "menswear",
        onSaveNew: () => {},
        onUpdateItem: () => {},
        onSetStatus: () => {},
        onDeleteItem: () => {},
      }),
    );

    const dialog = screen.getByRole("dialog");
    const editGuideHeading = within(dialog).getByText("Shopping guide");
    const editNotesTextarea = within(dialog).getByLabelText(
      "Notes",
    ) as HTMLTextAreaElement;
    const editTitleInput = within(dialog).getByLabelText("Title");
    expect(
      Boolean(
        editGuideHeading.compareDocumentPosition(editNotesTextarea) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ),
    ).toBe(true);
    expect(
      Boolean(
        editNotesTextarea.compareDocumentPosition(editTitleInput) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ),
    ).toBe(true);
    expect(editNotesTextarea.value).toBe("");
    expect(within(dialog).getByText("Shopping guide")).toBeTruthy();
    expect(
      within(dialog).getByText(
        resolveColorRackCue(
          SWATCH_CATALOG["dark-indigo"].hex,
          "Dark Indigo",
          "jeans",
          "menswear",
        ) ?? "",
      ),
    ).toBeTruthy();
    expect(within(dialog).getByText(seededJeansNote)).toBeTruthy();
    expect(dialog.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);

    const userEditedSockItem: WardrobeItem = {
      id: "user-edited-socks",
      title: "Charcoal Dress Socks",
      category: "Accessories",
      garmentType: "dress-socks",
      colorName: "Charcoal",
      colorHex: SWATCH_CATALOG.charcoal.hex,
      season: "Year-Round",
      status: "Need",
      notes: `${SOCK_NOTE_BY_TYPE["dress-socks"].replaceAll("{color}", "Charcoal")}!`,
      ownedCount: 1,
      targetCount: 4,
    };

    rerender(
      createElement(ItemDetailSheet, {
        open: true,
        onOpenChange: () => {},
        item: userEditedSockItem,
        activePalette,
        wardrobeTrack: "menswear",
        onSaveNew: () => {},
        onUpdateItem: () => {},
        onSetStatus: () => {},
        onAdjustSockOwned: () => {},
        onSetSockTarget: () => {},
        onDeleteItem: () => {},
      }),
    );

    const sockDialog = screen.getByRole("dialog");
    expect(
      (within(sockDialog).getByLabelText("Notes") as HTMLTextAreaElement).value,
    ).toBe(userEditedSockItem.notes);
    expect(within(sockDialog).getByText("Shopping guide")).toBeTruthy();
    expect(
      within(sockDialog).getByText(SWATCH_CATALOG.charcoal.rackCue),
    ).toBeTruthy();
    expect(
      within(sockDialog).getByText(
        SOCK_NOTE_BY_TYPE["dress-socks"].replaceAll("{color}", "Charcoal"),
      ),
    ).toBeTruthy();
    expect(sockDialog.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);
  });

  it("stamps notesEdited: true in Edit mode when the user explicitly types text matching legacy sock guidance", () => {
    const activePalette = resolvePalette("mid-cool", "balanced");
    const legacySockNote = SOCK_NOTE_BY_TYPE["dress-socks"].replaceAll(
      "{color}",
      "Charcoal",
    );
    const legacySockItem: WardrobeItem = {
      id: "legacy-sock-edit",
      title: "Charcoal Dress Socks",
      category: "Accessories",
      garmentType: "dress-socks",
      colorName: "Charcoal",
      colorHex: SWATCH_CATALOG.charcoal.hex,
      season: "Year-Round",
      status: "Need",
      notes: legacySockNote,
      ownedCount: 1,
      targetCount: 4,
    };

    const onUpdateItem = vi.fn();
    render(
      createElement(ItemDetailSheet, {
        open: true,
        onOpenChange: () => {},
        item: legacySockItem,
        activePalette,
        wardrobeTrack: "menswear",
        onSaveNew: () => {},
        onUpdateItem,
        onSetStatus: () => {},
        onAdjustSockOwned: () => {},
        onSetSockTarget: () => {},
        onDeleteItem: () => {},
      }),
    );

    const dialog = screen.getByRole("dialog");
    const notesTextarea = within(dialog).getByLabelText(
      "Notes",
    ) as HTMLTextAreaElement;
    expect(notesTextarea.value).toBe("");

    fireEvent.change(notesTextarea, { target: { value: legacySockNote } });
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Save changes" }),
    );

    expect(onUpdateItem).toHaveBeenCalledTimes(1);
    const [, payload] = onUpdateItem.mock.calls[0] as [
      string,
      Record<string, unknown>,
    ];
    expect(payload.notes).toBe(legacySockNote);
    expect(payload.notesEdited).toBe(true);
  });
});

const BRIEF_PALETTE = resolvePalette("mid-cool", "balanced");

function makeBriefItem(overrides: Partial<WardrobeItem> = {}): WardrobeItem {
  return {
    id: "brief-item-1",
    title: "Oxford Shirt",
    category: "Base Tops",
    garmentType: "button-down",
    colorName: "Soft White",
    colorHex: SWATCH_CATALOG["soft-white"].hex,
    season: "Year-Round",
    status: "Need",
    notes: "",
    ...overrides,
  };
}

/** Stateful harness: holds the sock item in useState so a target change
 * lands on the store-item path the sheet reads live counts from. */
function SockTargetHarness() {
  const [item, setItem] = useState<WardrobeItem>(
    makeBriefItem({
      id: "sock-target-live",
      title: "Navy Crew Socks",
      category: "Accessories",
      garmentType: "crew-socks",
      colorName: "Navy",
      colorHex: SWATCH_CATALOG.navy.hex,
      status: "Need",
      ownedCount: 0,
      targetCount: 3,
    }),
  );
  return createElement(ItemDetailSheet, {
    open: true,
    onOpenChange: () => {},
    item,
    activePalette: BRIEF_PALETTE,
    wardrobeTrack: "menswear",
    onSaveNew: () => {},
    onUpdateItem: () => {},
    onSetStatus: () => {},
    onAdjustSockOwned: () => {},
    onSetSockTarget: (_id: string, targetCount: number) => {
      setItem((prev) => ({ ...prev, targetCount }));
    },
    onDeleteItem: () => {},
  });
}

describe("ItemDetailSheet Copy Shopping Brief (#187)", () => {
  const activePalette = BRIEF_PALETTE;

  afterEach(() => {
    vi.useRealTimers();
    Reflect.deleteProperty(window.navigator, "clipboard");
  });

  function stubClipboardWrite(writeText: (text: string) => Promise<void>) {
    Object.defineProperty(window.navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
  }

  async function flushMicrotasks() {
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
  }

  function briefSheetElement(item: WardrobeItem | null, open = true) {
    return createElement(ItemDetailSheet, {
      open,
      onOpenChange: () => {},
      item,
      activePalette,
      wardrobeTrack: "menswear",
      onSaveNew: () => {},
      onUpdateItem: () => {},
      onSetStatus: () => {},
      onAdjustSockOwned: () => {},
      onSetSockTarget: () => {},
      onDeleteItem: () => {},
    });
  }

  function renderBriefSheet(item: WardrobeItem | null) {
    return render(briefSheetElement(item));
  }

  it("shows the Copy Shopping Brief button next to the Search link for edit-mode Need and Upgrade clothing, and hides both for Owned items and add mode", () => {
    for (const status of ["Need", "Upgrade"] as const) {
      const { unmount } = renderBriefSheet(makeBriefItem({ status }));
      const copyButton = screen.getByRole("button", {
        name: "Copy Shopping Brief",
      });
      expect(copyButton.classList.contains("min-h-11")).toBe(true);
      expect(screen.getByRole("link", { name: /Search on/i })).toBeTruthy();
      unmount();
    }

    const ownedRender = renderBriefSheet(makeBriefItem({ status: "Owned" }));
    expect(
      screen.queryByRole("button", { name: "Copy Shopping Brief" }),
    ).toBeNull();
    expect(screen.queryByRole("link", { name: /Search on/i })).toBeNull();
    ownedRender.unmount();

    renderBriefSheet(null);
    expect(
      screen.queryByRole("button", { name: "Copy Shopping Brief" }),
    ).toBeNull();
    expect(screen.queryByRole("link", { name: /Search on/i })).toBeNull();
  });

  it("shows the Copy Shopping Brief button for a Need sock group and hides it once the group is stepped to Owned", () => {
    const needSockRender = renderBriefSheet(
      makeBriefItem({
        id: "sock-group-need",
        title: "Charcoal Dress Socks",
        category: "Accessories",
        garmentType: "dress-socks",
        colorName: "Charcoal",
        colorHex: SWATCH_CATALOG.charcoal.hex,
        status: "Need",
        ownedCount: 0,
        targetCount: 4,
      }),
    );
    expect(
      screen.getByRole("button", { name: "Copy Shopping Brief" }),
    ).toBeTruthy();
    needSockRender.unmount();

    renderBriefSheet(
      makeBriefItem({
        id: "sock-group-owned",
        title: "Charcoal Dress Socks",
        category: "Accessories",
        garmentType: "dress-socks",
        colorName: "Charcoal",
        colorHex: SWATCH_CATALOG.charcoal.hex,
        status: "Need",
        ownedCount: 4,
        targetCount: 4,
      }),
    );
    expect(
      screen.queryByRole("button", { name: "Copy Shopping Brief" }),
    ).toBeNull();
  });

  it("copies the LIVE draft (title + picked swatch color) with the rack cue and no hex codes", async () => {
    let copiedText = "";
    stubClipboardWrite(
      vi.fn(async (text: string) => {
        copiedText = text;
      }),
    );
    renderBriefSheet(makeBriefItem());

    fireEvent.change(screen.getByLabelText("Title"), {
      target: { value: "Linen Shirt" },
    });
    const pickedSwatch = activePalette.swatches.find(
      (swatch) => swatch.name !== "Soft White",
    );
    if (!pickedSwatch) {
      throw new Error("Expected a non-Soft-White swatch in mid-cool palette");
    }
    fireEvent.click(screen.getByRole("button", { name: "Change" }));
    fireEvent.click(screen.getByRole("button", { name: pickedSwatch.name }));
    fireEvent.click(
      screen.getByRole("button", { name: "Copy Shopping Brief" }),
    );
    await flushMicrotasks();

    expect(copiedText).toContain("# Lesswear Shopping Brief: Linen Shirt");
    expect(copiedText).toContain("- **Status:** Need");
    expect(copiedText).toContain(pickedSwatch.name);
    const pickedCue = resolveColorRackCue(pickedSwatch.hex, pickedSwatch.name);
    expect(pickedCue).not.toBeNull();
    if (pickedCue !== null) {
      expect(copiedText).toContain(pickedCue);
    }
    expect(copiedText).not.toMatch(/#[0-9A-Fa-f]{6}/);
  });

  it("copies stand-in wording for a just-tapped Easier-to-find swap (#228 review)", async () => {
    let copiedText = "";
    stubClipboardWrite(
      vi.fn(async (text: string) => {
        copiedText = text;
      }),
    );
    const lightCool = resolvePalette(
      "light-cool",
      "balanced",
      undefined,
      "menswear",
    );
    const { unmount } = render(
      createElement(ItemDetailSheet, {
        open: true,
        onOpenChange: () => {},
        item: {
          id: "standin-chinos",
          title: "Taupe Chinos",
          category: "Bottoms",
          garmentType: "chinos",
          colorName: "Taupe",
          colorHex: SWATCH_CATALOG.taupe.hex,
          season: "Year-Round",
          status: "Need",
          notes: "",
        },
        activePalette: lightCool,
        wardrobeTrack: "menswear",
        onSaveNew: () => {},
        onUpdateItem: () => {},
        onSetStatus: () => {},
        onAdjustSockOwned: () => {},
        onSetSockTarget: () => {},
        onDeleteItem: () => {},
      }),
    );

    // Draft-level stand-in: the swap is tapped but NOT saved, so the brief
    // must still carry the recorded provenance (#187: unsaved draft edits
    // are reflected at click time).
    fireEvent.click(screen.getByRole("button", { name: "Use Stone" }));
    fireEvent.click(
      screen.getByRole("button", { name: "Copy Shopping Brief" }),
    );
    await flushMicrotasks();

    expect(copiedText).toContain("Stone (retail stand-in for Taupe)");
    expect(copiedText).not.toMatch(/#[0-9A-Fa-f]{6}/);
    unmount();
  });

  it("omits the Color line for an unedited no-show group and stamps colorEdited live once a swatch is picked", async () => {
    let copiedText = "";
    stubClipboardWrite(
      vi.fn(async (text: string) => {
        copiedText = text;
      }),
    );
    renderBriefSheet(
      makeBriefItem({
        id: "no-show-unedited",
        title: "No-Show Socks",
        category: "Accessories",
        garmentType: "no-show-socks",
        colorName: "Soft White",
        colorHex: SWATCH_CATALOG["soft-white"].hex,
        status: "Need",
        ownedCount: 0,
        targetCount: 4,
      }),
    );

    fireEvent.click(
      screen.getByRole("button", { name: "Copy Shopping Brief" }),
    );
    await flushMicrotasks();
    expect(copiedText).not.toContain("- **Color:**");

    const pickedSwatch = activePalette.swatches.find(
      (swatch) =>
        swatch.name !== "Soft White" &&
        resolveColorRackCue(swatch.hex, swatch.name) !== null,
    );
    if (!pickedSwatch) {
      throw new Error("Expected a cue-bearing non-Soft-White swatch");
    }
    fireEvent.click(screen.getByRole("button", { name: "Change" }));
    fireEvent.click(screen.getByRole("button", { name: pickedSwatch.name }));
    // The first copy's success feedback may still be showing; the copy
    // control answers to either label.
    fireEvent.click(
      screen.getByRole("button", { name: /^(Copy Shopping Brief|Copied)$/ }),
    );
    await flushMicrotasks();
    expect(copiedText).toContain(`- **Color:** ${pickedSwatch.name} — `);
  });

  it("reflects the live sock target count in the copied pair-gap phrase", async () => {
    let copiedText = "";
    stubClipboardWrite(
      vi.fn(async (text: string) => {
        copiedText = text;
      }),
    );

    render(createElement(SockTargetHarness));

    fireEvent.change(screen.getByLabelText("Target pairs"), {
      target: { value: "5" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Copy Shopping Brief" }),
    );
    await flushMicrotasks();

    expect(copiedText).toContain(
      "- **Status:** Need — buy 5 more pairs (0 owned / 5 target)",
    );
  });

  it("reverts the copy button two seconds after a successful copy and restarts the window on re-click", async () => {
    vi.useFakeTimers();
    stubClipboardWrite(
      vi.fn<(text: string) => Promise<void>>().mockResolvedValue(undefined),
    );
    renderBriefSheet(makeBriefItem());

    fireEvent.click(
      screen.getByRole("button", { name: "Copy Shopping Brief" }),
    );
    await flushMicrotasks();

    expect(screen.getByRole("button", { name: "Copied" })).toBeTruthy();
    expect(
      screen.getByText("Copied shopping brief to clipboard."),
    ).toBeTruthy();

    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(screen.queryByRole("button", { name: "Copied" })).toBeNull();
    expect(
      screen.queryByText("Copied shopping brief to clipboard."),
    ).toBeNull();
    expect(
      screen.getByRole("button", { name: "Copy Shopping Brief" }),
    ).toBeTruthy();

    // Restart window while "Copied" shows (mirrors the ReferenceView test).
    fireEvent.click(
      screen.getByRole("button", { name: "Copy Shopping Brief" }),
    );
    await flushMicrotasks();
    act(() => {
      vi.advanceTimersByTime(1200);
    });
    fireEvent.click(screen.getByRole("button", { name: "Copied" }));
    await flushMicrotasks();
    act(() => {
      vi.advanceTimersByTime(1200);
    });
    expect(screen.getByRole("button", { name: "Copied" })).toBeTruthy();
    act(() => {
      vi.advanceTimersByTime(800);
    });
    expect(
      screen.getByRole("button", { name: "Copy Shopping Brief" }),
    ).toBeTruthy();
  });

  it("keeps copy errors on screen past the success revert window", async () => {
    vi.useFakeTimers();
    stubClipboardWrite(
      vi
        .fn<(text: string) => Promise<void>>()
        .mockRejectedValue(new Error("denied")),
    );
    renderBriefSheet(makeBriefItem());

    fireEvent.click(
      screen.getByRole("button", { name: "Copy Shopping Brief" }),
    );
    await flushMicrotasks();

    expect(
      screen.getByText("Could not copy shopping brief: denied"),
    ).toBeTruthy();

    act(() => {
      vi.advanceTimersByTime(5000);
    });

    expect(
      screen.getByText("Could not copy shopping brief: denied"),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Copy Shopping Brief" }),
    ).toBeTruthy();
  });

  it("reports unavailable clipboard access when the Clipboard API is absent", async () => {
    stubClipboardWrite(
      vi.fn(async () => {
        throw new Error("stub should not be reached");
      }),
    );
    Reflect.deleteProperty(window.navigator, "clipboard");
    renderBriefSheet(makeBriefItem());

    fireEvent.click(
      screen.getByRole("button", { name: "Copy Shopping Brief" }),
    );
    await flushMicrotasks();

    expect(
      screen.getByText("Clipboard access is unavailable in this browser."),
    ).toBeTruthy();
  });

  it("discards the pending revert timer on unmount without throwing", async () => {
    vi.useFakeTimers();
    stubClipboardWrite(
      vi.fn<(text: string) => Promise<void>>().mockResolvedValue(undefined),
    );
    const { unmount } = renderBriefSheet(makeBriefItem());

    fireEvent.click(
      screen.getByRole("button", { name: "Copy Shopping Brief" }),
    );
    await flushMicrotasks();
    expect(screen.getByRole("button", { name: "Copied" })).toBeTruthy();

    const timersBeforeUnmount = vi.getTimerCount();
    unmount();
    // React 18 swallows post-unmount state updates silently, so assert the
    // revert timer itself was cancelled: the only timer this test arms is
    // the 2s revert, so the pending count must strictly decrease.
    expect(vi.getTimerCount()).toBeLessThan(timersBeforeUnmount);
    expect(() => {
      act(() => {
        vi.advanceTimersByTime(5000);
      });
    }).not.toThrow();
  });

  it("clears the Copied feedback immediately when the sheet closes before the timer fires", async () => {
    vi.useFakeTimers();
    stubClipboardWrite(
      vi.fn<(text: string) => Promise<void>>().mockResolvedValue(undefined),
    );
    const { rerender } = render(
      createElement(ItemDetailSheet, {
        open: true,
        onOpenChange: () => {},
        item: makeBriefItem(),
        activePalette,
        wardrobeTrack: "menswear",
        onSaveNew: () => {},
        onUpdateItem: () => {},
        onSetStatus: () => {},
        onAdjustSockOwned: () => {},
        onSetSockTarget: () => {},
        onDeleteItem: () => {},
      }),
    );

    fireEvent.click(
      screen.getByRole("button", { name: "Copy Shopping Brief" }),
    );
    await flushMicrotasks();
    expect(screen.getByRole("button", { name: "Copied" })).toBeTruthy();

    rerender(
      createElement(ItemDetailSheet, {
        open: false,
        onOpenChange: () => {},
        item: makeBriefItem(),
        activePalette,
        wardrobeTrack: "menswear",
        onSaveNew: () => {},
        onUpdateItem: () => {},
        onSetStatus: () => {},
        onAdjustSockOwned: () => {},
        onSetSockTarget: () => {},
        onDeleteItem: () => {},
      }),
    );

    expect(screen.queryByRole("button", { name: "Copied" })).toBeNull();
    expect(
      screen.queryByText("Copied shopping brief to clipboard."),
    ).toBeNull();
  });

  it("clears Copied and error feedback when triage swaps the edited item without closing the sheet", async () => {
    stubClipboardWrite(vi.fn(async () => {}));
    const itemA = makeBriefItem({ id: "brief-session-a" });
    const itemB = makeBriefItem({ id: "brief-session-b" });
    const itemC = makeBriefItem({ id: "brief-session-c" });
    const { rerender } = render(briefSheetElement(itemA));

    fireEvent.click(
      screen.getByRole("button", { name: "Copy Shopping Brief" }),
    );
    await flushMicrotasks();
    expect(screen.getByRole("button", { name: "Copied" })).toBeTruthy();

    // "Save & next" swaps the item while the sheet stays open; neither the
    // success confirmation nor a persistent copy error may describe item B.
    rerender(briefSheetElement(itemB));
    expect(screen.queryByRole("button", { name: "Copied" })).toBeNull();
    expect(
      screen.queryByText("Copied shopping brief to clipboard."),
    ).toBeNull();

    stubClipboardWrite(
      vi.fn(async () => {
        throw new Error("denied");
      }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Copy Shopping Brief" }),
    );
    await flushMicrotasks();
    expect(
      screen.getByText("Could not copy shopping brief: denied"),
    ).toBeTruthy();

    rerender(briefSheetElement(itemC));
    expect(
      screen.queryByText("Could not copy shopping brief: denied"),
    ).toBeNull();
  });

  it("does not report an in-flight clipboard write into a reopened sheet session", async () => {
    let resolveWrite: (() => void) | undefined;
    stubClipboardWrite(
      vi.fn(
        () =>
          new Promise<void>((resolve) => {
            resolveWrite = resolve;
          }),
      ),
    );
    const { rerender } = render(briefSheetElement(makeBriefItem()));

    fireEvent.click(
      screen.getByRole("button", { name: "Copy Shopping Brief" }),
    );
    // The handler is parked on the unresolved write; close and reopen
    // before it settles — its completion belongs to no live session.
    rerender(briefSheetElement(makeBriefItem(), false));
    rerender(briefSheetElement(makeBriefItem(), true));

    await act(async () => {
      resolveWrite?.();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(screen.queryByRole("button", { name: "Copied" })).toBeNull();
    expect(
      screen.queryByText("Copied shopping brief to clipboard."),
    ).toBeNull();
  });

  it("does not report an in-flight clipboard rejection into the next item's session", async () => {
    let rejectWrite: ((reason: Error) => void) | undefined;
    stubClipboardWrite(
      vi.fn(
        () =>
          new Promise<void>((_resolve, reject) => {
            rejectWrite = reject;
          }),
      ),
    );
    const { rerender } = render(briefSheetElement(makeBriefItem()));

    fireEvent.click(
      screen.getByRole("button", { name: "Copy Shopping Brief" }),
    );
    rerender(briefSheetElement(makeBriefItem({ id: "brief-next-item" })));

    await act(async () => {
      rejectWrite?.(new Error("denied"));
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(
      screen.queryByText("Could not copy shopping brief: denied"),
    ).toBeNull();
  });

  it("threads App profile sizingNotes and customRules into the copied brief and gates Climate on the stored routine", async () => {
    const scrollToSpy = vi
      .spyOn(window, "scrollTo")
      .mockImplementation(() => {});
    window.localStorage.clear();

    try {
      const baseState = createDefaultState("mid-cool");
      const threadedState = {
        schemaVersion: SCHEMA_VERSION,
        seeded: true,
        profile: {
          ...baseState.profile,
          sizingNotes: "Brief-threading sizing note",
          customRules: "Brief-threading style rule",
        },
        items: [makeBriefItem({ id: "brief-thread-item" })],
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(threadedState));

      const appRender = render(createElement(App));
      const cardButton = screen.getByText("Oxford Shirt").closest("button");
      expect(cardButton).not.toBeNull();
      if (!cardButton) {
        return;
      }
      fireEvent.click(cardButton);

      let copiedText = "";
      stubClipboardWrite(
        vi.fn(async (text: string) => {
          copiedText = text;
        }),
      );
      fireEvent.click(
        screen.getByRole("button", { name: "Copy Shopping Brief" }),
      );
      await flushMicrotasks();

      expect(copiedText).toContain("Brief-threading sizing note");
      expect(copiedText).toContain("Brief-threading style rule");
      // createDefaultState carries no stored starterRoutine, so the brief
      // must omit Climate/Wear Mix exactly like the list export — App's
      // chip-side DEFAULT_STARTER_ROUTINE fallback must not leak in.
      expect(copiedText).toContain("- **Wardrobe Track:** Menswear");
      expect(copiedText).not.toContain("**Climate:**");
      expect(copiedText).not.toContain("**Wear Mix:**");
      appRender.unmount();
    } finally {
      scrollToSpy.mockRestore();
      window.localStorage.clear();
    }
  });

  it("renders Retail stand-in subtitle, Shopping guide mitigation cue, unlocked Option A+ picker, min-h-11 targets, and zero hex leakage for a reduced staple (#191)", () => {
    const lightCool = resolvePalette("light-cool", "balanced");
    const reducedDressShirt: WardrobeItem = {
      id: "reduced-dress-shirt",
      title: "White Dress Shirt",
      category: "Base Tops",
      garmentType: "dress-shirt",
      colorName: SWATCH_CATALOG.white.name,
      colorHex: SWATCH_CATALOG.white.hex,
      season: "Year-Round",
      status: "Need",
      notes: "",
    };

    const { rerender } = render(
      createElement(ItemDetailSheet, {
        open: true,
        onOpenChange: () => {},
        item: reducedDressShirt,
        activePalette: lightCool,
        wardrobeTrack: "menswear",
        onSaveNew: () => {},
        onUpdateItem: () => {},
        onSetStatus: () => {},
        onDeleteItem: () => {},
      }),
    );

    const dialog = screen.getByRole("dialog");
    expect(
      within(dialog).getByText("Light Cool · Retail stand-in for Soft White"),
    ).toBeTruthy();
    expect(within(dialog).queryByText(/Outside Light Cool/i)).toBeNull();
    expect(within(dialog).getByText("Shopping guide")).toBeTruthy();
    expect(within(dialog).getByText(/Retail stand-in:/)).toBeTruthy();
    const dressShirtCue =
      "Matte pinpoint Oxford, fine twill, or herringbone over glossy poplin.";
    expect((dialog.textContent ?? "").split(dressShirtCue).length - 1).toBe(1);
    expect(
      within(dialog).getByText(
        /For Soft White — closest off-the-rack staple\./,
      ),
    ).toBeTruthy();
    expect(dialog.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);

    // Option A+ swatch picker stays completely unlocked.
    const changeButton = within(dialog).getByRole("button", { name: "Change" });
    expect(changeButton.classList.contains("min-h-11")).toBe(true);
    fireEvent.click(changeButton);
    for (const swatch of lightCool.swatches) {
      const swatchBtn = within(dialog).getByRole("button", {
        name: new RegExp(`^${swatch.name}(?:\\s|$)`),
      });
      expect((swatchBtn as HTMLButtonElement).disabled).toBe(false);
    }

    // Same deduplication holds for a reduced White crewneck-tee standing in for Soft White.
    const reducedCrewneckTee: WardrobeItem = {
      id: "reduced-crewneck-tee",
      title: "White Crewneck Tee",
      category: "Base Tops",
      garmentType: "crewneck-tee",
      colorName: SWATCH_CATALOG.white.name,
      colorHex: SWATCH_CATALOG.white.hex,
      season: "Year-Round",
      status: "Need",
      notes: "",
    };

    rerender(
      createElement(ItemDetailSheet, {
        open: true,
        onOpenChange: () => {},
        item: reducedCrewneckTee,
        activePalette: lightCool,
        wardrobeTrack: "menswear",
        onSaveNew: () => {},
        onUpdateItem: () => {},
        onSetStatus: () => {},
        onDeleteItem: () => {},
      }),
    );

    const teeCue =
      "Heavyweight, slub, garment-dyed, or ribbed matte cotton white; lean on layering instead of stark dark contrast.";
    expect((dialog.textContent ?? "").split(teeCue).length - 1).toBe(1);
    expect(
      within(dialog).getByText(
        /For Soft White — closest off-the-rack staple\./,
      ),
    ).toBeTruthy();
    expect(dialog.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);
  });
});

describe("per-item material finish UI invariants (#199)", () => {
  const MULTI_FINISH_TYPES = new Set<GarmentType>([
    "belt",
    "flats",
    "loafers",
    "sandals",
    "sneakers",
    "watch",
  ]);
  const SINGLE_FINISH_TYPES: readonly GarmentType[] = [
    "boots",
    "oxfords",
    "dress-shoes",
    "heels",
  ];

  it("renders Material / Finish strictly for the 6 multi-finish silhouettes and omits it for single-finish and non-finish silhouettes", () => {
    const activePalette = resolvePalette("mid-cool", "balanced");

    for (const garmentType of GARMENT_TYPES) {
      const isSock = isSockGarmentType(garmentType);
      const item: WardrobeItem = {
        id: `finish-visibility-${garmentType}`,
        title: `Navy ${GARMENT_LABEL_BY_TYPE[garmentType]}`,
        category: GARMENT_CATEGORY_BY_TYPE[garmentType],
        garmentType,
        colorName: "Navy",
        colorHex: SWATCH_CATALOG.navy.hex,
        season: "Year-Round",
        status: "Need",
        notes: "",
        ...(isSock ? { ownedCount: 1, targetCount: 4 } : {}),
      };

      const { unmount } = render(
        createElement(ItemDetailSheet, {
          open: true,
          onOpenChange: () => {},
          item,
          activePalette,
          wardrobeTrack: "menswear",
          onSaveNew: () => {},
          onUpdateItem: () => {},
          onSetStatus: () => {},
          onAdjustSockOwned: () => {},
          onSetSockTarget: () => {},
          onDeleteItem: () => {},
        }),
      );

      const dialog = screen.getByRole("dialog");
      const finishGroup = within(dialog).queryByRole("group", {
        name: "Material / Finish",
      });

      if (MULTI_FINISH_TYPES.has(garmentType)) {
        expect(
          finishGroup,
          `Expected Material / Finish group for ${garmentType}`,
        ).not.toBeNull();
        if (finishGroup !== null) {
          const expectedLabels = (
            MULTI_FINISH_OPTIONS_BY_GARMENT_TYPE[garmentType] ?? []
          ).map((finish) => getGarmentFinishLabel(garmentType, finish));
          const buttons = within(finishGroup).getAllByRole("button");
          expect(buttons.map((button) => button.textContent)).toEqual(
            expectedLabels,
          );
        }
      } else {
        expect(
          finishGroup,
          `Expected Material / Finish to be omitted for ${garmentType}`,
        ).toBeNull();
        expect(within(dialog).queryByText("Material / Finish")).toBeNull();
      }

      unmount();
    }

    for (const singleFinishType of SINGLE_FINISH_TYPES) {
      expect(ELIGIBLE_FINISHES_BY_GARMENT_TYPE[singleFinishType]?.size).toBe(1);
      expect(MULTI_FINISH_TYPES.has(singleFinishType)).toBe(false);
    }
  });

  it("updates Wear for live when clicking Material / Finish buttons in Edit mode and exposes zero hex codes", () => {
    const activePalette = resolvePalette("mid-cool", "balanced");
    const getWearForText = (dialog: HTMLElement): string => {
      const wearParagraph = Array.from(dialog.querySelectorAll("p")).find(
        (paragraph) => (paragraph.textContent ?? "").startsWith("Wear for:"),
      );
      if (!wearParagraph) {
        throw new Error("Expected Wear for: paragraph in ItemDetailSheet");
      }
      return wearParagraph.textContent ?? "";
    };

    const watchItem = makeBriefItem({
      id: "edit-watch-finish-live",
      title: "Brushed Steel Watch",
      category: "Accessories",
      garmentType: "watch",
      colorName: "Brushed Steel",
      colorHex: SWATCH_CATALOG["brushed-steel"].hex,
    });

    const watchRender = render(
      createElement(ItemDetailSheet, {
        open: true,
        onOpenChange: () => {},
        item: watchItem,
        activePalette,
        wardrobeTrack: "menswear",
        onSaveNew: () => {},
        onUpdateItem: () => {},
        onSetStatus: () => {},
        onDeleteItem: () => {},
      }),
    );

    const watchDialog = screen.getByRole("dialog");
    const watchGroup = within(watchDialog).getByRole("group", {
      name: "Material / Finish",
    });
    const watchCases: readonly (readonly [MaterialFinish, string, string])[] = [
      [
        "metal",
        "Metal Bracelet",
        "Wear for: Everyday, Smart Casual, Business Casual",
      ],
      [
        "smooth-leather",
        "Smooth Leather",
        "Wear for: Everyday, Smart Casual, Business Casual, Formal",
      ],
      ["suede", "Suede", "Wear for: Everyday, Smart Casual"],
      ["textile", "Nylon & Sport", "Wear for: Lounge, Everyday"],
    ];

    for (const [finish, label, expectedWearFor] of watchCases) {
      const button = within(watchGroup).getByRole("button", { name: label });
      fireEvent.click(button);
      expect(button.getAttribute("aria-pressed")).toBe("true");
      expect(getWearForText(watchDialog)).toBe(expectedWearFor);
      expect(getWearForText(watchDialog)).toBe(
        `Wear for: ${formatGarmentDressTiers("watch", "menswear", finish)}`,
      );
      expect(document.body.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);
    }
    watchRender.unmount();

    for (const [garmentType, track] of [
      ["belt", "menswear"],
      ["sneakers", "menswear"],
      ["loafers", "gender-neutral"],
      ["flats", "womenswear"],
      ["sandals", "womenswear"],
    ] as const) {
      const item = makeBriefItem({
        id: `edit-${garmentType}-finish-live`,
        title: `Navy ${GARMENT_LABEL_BY_TYPE[garmentType]}`,
        category: GARMENT_CATEGORY_BY_TYPE[garmentType],
        garmentType,
        colorName: "Navy",
        colorHex: SWATCH_CATALOG.navy.hex,
      });

      const { unmount } = render(
        createElement(ItemDetailSheet, {
          open: true,
          onOpenChange: () => {},
          item,
          activePalette,
          wardrobeTrack: track,
          onSaveNew: () => {},
          onUpdateItem: () => {},
          onSetStatus: () => {},
          onDeleteItem: () => {},
        }),
      );

      const dialog = screen.getByRole("dialog");
      const finishGroup = within(dialog).getByRole("group", {
        name: "Material / Finish",
      });
      for (const finish of MULTI_FINISH_OPTIONS_BY_GARMENT_TYPE[garmentType] ??
        []) {
        const label = getGarmentFinishLabel(garmentType, finish);
        fireEvent.click(
          within(finishGroup).getByRole("button", { name: label }),
        );
        expect(getWearForText(dialog)).toBe(
          `Wear for: ${formatGarmentDressTiers(garmentType, track, finish)}`,
        );
        expect(document.body.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);
      }

      unmount();
    }
  });

  it("never renders finish labels or badges on WardrobeView grid cards even when items carry explicit item.finish", () => {
    const items: WardrobeItem[] = [
      makeBriefItem({
        id: "card-watch-textile",
        title: "Navy Field Watch",
        category: "Accessories",
        garmentType: "watch",
        colorName: "Navy",
        colorHex: SWATCH_CATALOG.navy.hex,
        status: "Need",
        finish: "textile",
      }),
      makeBriefItem({
        id: "card-watch-metal",
        title: "Brushed Steel Watch",
        category: "Accessories",
        garmentType: "watch",
        colorName: "Brushed Steel",
        colorHex: SWATCH_CATALOG["brushed-steel"].hex,
        status: "Owned",
        finish: "metal",
      }),
      makeBriefItem({
        id: "card-belt-textile",
        title: "Khaki Casual Belt",
        category: "Accessories",
        garmentType: "belt",
        colorName: "Khaki",
        colorHex: SWATCH_CATALOG.khaki.hex,
        status: "Upgrade",
        finish: "textile",
      }),
      makeBriefItem({
        id: "card-sneakers-textile",
        title: "Soft White Trainer",
        category: "Shoes",
        garmentType: "sneakers",
        colorName: "Soft White",
        colorHex: SWATCH_CATALOG["soft-white"].hex,
        status: "Need",
        finish: "textile",
      }),
      makeBriefItem({
        id: "card-loafers-suede",
        title: "Taupe Loafers",
        category: "Shoes",
        garmentType: "loafers",
        colorName: "Taupe",
        colorHex: SWATCH_CATALOG.taupe.hex,
        status: "Owned",
        finish: "suede",
      }),
      makeBriefItem({
        id: "card-flats-leather",
        title: "Black Flats",
        category: "Shoes",
        garmentType: "flats",
        colorName: "Black",
        colorHex: SWATCH_CATALOG.black.hex,
        status: "Need",
        finish: "smooth-leather",
      }),
      makeBriefItem({
        id: "card-sandals-suede",
        title: "Tan Sandals",
        category: "Shoes",
        garmentType: "sandals",
        colorName: "Tan",
        colorHex: SWATCH_CATALOG.tan.hex,
        status: "Upgrade",
        finish: "suede",
      }),
    ];

    const forbiddenFinishLabels = new Set<string>([
      "Nylon & Sport",
      "Metal Bracelet",
      "Woven & Web",
      "Mesh & Canvas",
      "Smooth Leather",
      "Suede",
      "Textile",
    ]);
    for (const byFinish of Object.values(FINISH_LABEL_BY_GARMENT_TYPE)) {
      if (byFinish === undefined) {
        continue;
      }
      for (const label of Object.values(byFinish)) {
        if (label !== undefined) {
          forbiddenFinishLabels.add(label);
        }
      }
    }

    const { container } = render(
      createElement(WardrobeView, {
        items,
        onSelectItem: () => {},
        onAddItem: () => {},
        onSetStatus: () => {},
        onAdjustSockOwned: () => {},
      }),
    );

    const cards = Array.from(container.querySelectorAll("article"));
    expect(cards).toHaveLength(items.length);

    for (const label of forbiddenFinishLabels) {
      expect(screen.queryByText(label)).toBeNull();
    }

    for (const card of cards) {
      const text = card.textContent ?? "";
      for (const label of forbiddenFinishLabels) {
        expect(text).not.toContain(label);
      }
      expect(text).not.toMatch(/Wear for:/i);
      expect(text).not.toMatch(/#[0-9A-Fa-f]{6}/);
    }
  });
});

describe("ItemDetailSheet Color match boundaries strip (#214)", () => {
  it("renders In-zone range, monochrome pips (no SVG icons), and Skip counter-swatches directly below Color: and before Retail stand-in / Fabric & fit with zero hex leakage", () => {
    const lightCool = resolvePalette("light-cool", "balanced");
    const dustyBlueItem: WardrobeItem = {
      id: "boundary-dusty-blue",
      title: "Dusty Blue Button-Down",
      category: "Base Tops",
      garmentType: "button-down",
      colorName: "Dusty Blue",
      colorHex: SWATCH_CATALOG["dusty-blue"].hex,
      season: "Year-Round",
      status: "Need",
      notes: "",
    };

    const { rerender } = render(
      createElement(ItemDetailSheet, {
        open: true,
        onOpenChange: () => {},
        item: dustyBlueItem,
        activePalette: lightCool,
        wardrobeTrack: "menswear",
        onSaveNew: () => {},
        onUpdateItem: () => {},
        onSetStatus: () => {},
        onDeleteItem: () => {},
      }),
    );

    const dialog = screen.getByRole("dialog");
    const group = within(dialog).getByRole("group", {
      name: "Color match boundaries",
    });
    const colorLine = within(dialog).getByText("Color:");
    const fabricLine = within(dialog).getByText("Fabric & fit:");
    expect(
      Boolean(
        colorLine.compareDocumentPosition(group) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ),
    ).toBe(true);
    expect(
      Boolean(
        group.compareDocumentPosition(fabricLine) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ),
    ).toBe(true);

    expect(group.querySelectorAll("svg")).toHaveLength(0);
    expect(within(group).getByText("In-zone range")).toBeTruthy();
    expect(within(group).getByText("Lighter OK")).toBeTruthy();
    expect(within(group).getByText("Target")).toBeTruthy();
    expect(within(group).getByText("Darker OK")).toBeTruthy();
    expect(
      group.querySelector(".grid")?.classList.contains("grid-cols-2"),
    ).toBe(true);
    expect(within(group).queryByText("Caution")).toBeNull();
    expect(within(group).getByText("Skip")).toBeTruthy();
    expect(within(group).getByText("Too light")).toBeTruthy();
    expect(within(group).getByText("Too bright")).toBeTruthy();
    const toleranceNote = within(dialog).getByText(
      COLOR_BOUNDARY_TOLERANCE_NOTE,
    );
    expect(
      Boolean(
        group.compareDocumentPosition(toleranceNote) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ),
    ).toBe(true);
    expect(
      Boolean(
        toleranceNote.compareDocumentPosition(fabricLine) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ),
    ).toBe(true);
    expect(dialog.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);

    // Mixed Caution + Skip on a finish-mitigated garment (Soft White Short-Sleeve Button-Up).
    const softWhiteShortSleeve: WardrobeItem = {
      id: "boundary-soft-white-ss",
      title: "Soft White Short-Sleeve Button-Up",
      category: "Base Tops",
      garmentType: "short-sleeve-shirt",
      colorName: "Soft White",
      colorHex: SWATCH_CATALOG["soft-white"].hex,
      season: "Warm",
      status: "Need",
      notes: "",
    };

    rerender(
      createElement(ItemDetailSheet, {
        open: true,
        onOpenChange: () => {},
        item: softWhiteShortSleeve,
        activePalette: lightCool,
        wardrobeTrack: "menswear",
        onSaveNew: () => {},
        onUpdateItem: () => {},
        onSetStatus: () => {},
        onDeleteItem: () => {},
      }),
    );

    const mixedGroup = within(dialog).getByRole("group", {
      name: "Color match boundaries",
    });
    expect(mixedGroup.querySelectorAll("svg")).toHaveLength(0);
    expect(within(mixedGroup).getByText("In-zone range")).toBeTruthy();
    expect(within(mixedGroup).getByText("Lighter OK")).toBeTruthy();
    expect(within(mixedGroup).getByText("Target")).toBeTruthy();
    expect(within(mixedGroup).getByText("Darker OK")).toBeTruthy();
    expect(within(mixedGroup).getByText("Caution")).toBeTruthy();
    expect(within(mixedGroup).getByText("Stark · matte OK")).toBeTruthy();
    expect(within(mixedGroup).getByText("Skip")).toBeTruthy();
    expect(within(mixedGroup).getByText("Too warm")).toBeTruthy();
    expect(within(mixedGroup).queryByText("Too stark")).toBeNull();
    expect(dialog.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);

    // Verify ordering relative to Retail stand-in: on a reduced staple.
    const reducedDressShirt: WardrobeItem = {
      id: "boundary-reduced-shirt",
      title: "White Dress Shirt",
      category: "Base Tops",
      garmentType: "dress-shirt",
      colorName: "White",
      colorHex: SWATCH_CATALOG.white.hex,
      season: "Year-Round",
      status: "Need",
      notes: "",
    };

    rerender(
      createElement(ItemDetailSheet, {
        open: true,
        onOpenChange: () => {},
        item: reducedDressShirt,
        activePalette: lightCool,
        wardrobeTrack: "menswear",
        onSaveNew: () => {},
        onUpdateItem: () => {},
        onSetStatus: () => {},
        onDeleteItem: () => {},
      }),
    );

    const reducedGroup = within(dialog).getByRole("group", {
      name: "Color match boundaries",
    });
    const reducedToleranceNote = within(dialog).getByText(
      COLOR_BOUNDARY_TOLERANCE_NOTE,
    );
    const standInLine = within(dialog).getByText("Retail stand-in:");
    expect(
      Boolean(
        reducedGroup.compareDocumentPosition(reducedToleranceNote) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ),
    ).toBe(true);
    expect(
      Boolean(
        reducedToleranceNote.compareDocumentPosition(standInLine) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ),
    ).toBe(true);
    expect(reducedGroup.querySelectorAll("svg")).toHaveLength(0);
    expect(
      reducedGroup.querySelector(".grid")?.classList.contains("grid-cols-1"),
    ).toBe(true);
    // White (#F2F1ED) sits 0.0425 OKLab from #FFFFFF (< 0.05 floor), so too-stark is omitted.
    expect(within(reducedGroup).queryByText("Too stark")).toBeNull();
    expect(within(reducedGroup).queryByText("Caution")).toBeNull();
    expect(within(reducedGroup).getByText("Too warm")).toBeTruthy();
    expect(dialog.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);
  });

  it("updates live when switching swatches in both Add and Edit modes and omits cleanly when no boundary chips resolve", () => {
    const lightCool = resolvePalette("light-cool", "balanced");

    const { rerender } = render(
      createElement(ItemDetailSheet, {
        open: true,
        onOpenChange: () => {},
        item: null,
        activePalette: lightCool,
        wardrobeTrack: "menswear",
        onSaveNew: () => {},
        onUpdateItem: () => {},
        onSetStatus: () => {},
        onDeleteItem: () => {},
      }),
    );

    const dialog = screen.getByRole("dialog");
    // Add mode opens on reduced White stand-in (#F2F1ED) for light-cool crewneck-tee.
    let group = within(dialog).getByRole("group", {
      name: "Color match boundaries",
    });
    expect(group.querySelectorAll("svg")).toHaveLength(0);
    expect(
      group.querySelector(".grid")?.classList.contains("grid-cols-1"),
    ).toBe(true);
    expect(within(group).queryByText("Too stark")).toBeNull();
    expect(within(group).getByText("Too warm")).toBeTruthy();
    expect(
      within(dialog).getByText(COLOR_BOUNDARY_TOLERANCE_NOTE),
    ).toBeTruthy();

    fireEvent.click(
      within(dialog).getByRole("button", { name: /^Dusty Blue(?:\s|$)/ }),
    );
    group = within(dialog).getByRole("group", {
      name: "Color match boundaries",
    });
    expect(
      group.querySelector(".grid")?.classList.contains("grid-cols-2"),
    ).toBe(true);
    expect(within(group).getByText("Too light")).toBeTruthy();
    expect(within(group).getByText("Too bright")).toBeTruthy();
    expect(within(group).queryByText("Too stark")).toBeNull();
    expect(dialog.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);

    // Edit mode non-mitigated garment: Soft White Sweater stays hard-avoid Skip (no Caution).
    const softWhiteItem: WardrobeItem = {
      id: "boundary-edit-soft-white",
      title: "Soft White Sweater",
      category: "Layers & Outerwear",
      garmentType: "sweater",
      colorName: "Soft White",
      colorHex: SWATCH_CATALOG["soft-white"].hex,
      season: "Cold",
      status: "Need",
      notes: "",
    };

    rerender(
      createElement(ItemDetailSheet, {
        open: true,
        onOpenChange: () => {},
        item: softWhiteItem,
        activePalette: lightCool,
        wardrobeTrack: "menswear",
        onSaveNew: () => {},
        onUpdateItem: () => {},
        onSetStatus: () => {},
        onDeleteItem: () => {},
      }),
    );

    group = within(dialog).getByRole("group", {
      name: "Color match boundaries",
    });
    expect(group.querySelectorAll("svg")).toHaveLength(0);
    expect(
      group.querySelector(".grid")?.classList.contains("grid-cols-2"),
    ).toBe(true);
    expect(within(group).queryByText("Caution")).toBeNull();
    expect(within(group).getByText("Too stark")).toBeTruthy();
    expect(within(group).getByText("Too warm")).toBeTruthy();

    fireEvent.click(within(dialog).getByRole("button", { name: "Change" }));
    fireEvent.click(
      within(dialog).getByRole("button", { name: /^Dusty Blue(?:\s|$)/ }),
    );
    group = within(dialog).getByRole("group", {
      name: "Color match boundaries",
    });
    expect(
      group.querySelector(".grid")?.classList.contains("grid-cols-2"),
    ).toBe(true);
    expect(within(group).getByText("Too light")).toBeTruthy();
    expect(within(group).getByText("Too bright")).toBeTruthy();
    expect(dialog.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);

    // Empty boundary resolution omits the group cleanly while keeping Shopping guide.
    const spy = vi
      .spyOn(colorBoundaries, "resolveColorBoundarySwatches")
      .mockReturnValue([]);
    try {
      rerender(
        createElement(ItemDetailSheet, {
          open: true,
          onOpenChange: () => {},
          item: {
            ...softWhiteItem,
            id: "boundary-empty-resolution",
          },
          activePalette: lightCool,
          wardrobeTrack: "menswear",
          onSaveNew: () => {},
          onUpdateItem: () => {},
          onSetStatus: () => {},
          onDeleteItem: () => {},
        }),
      );

      expect(within(dialog).getByText("Shopping guide")).toBeTruthy();
      expect(
        within(dialog).queryByRole("group", { name: "Color match boundaries" }),
      ).toBeNull();
      expect(
        within(dialog).queryByText(COLOR_BOUNDARY_TOLERANCE_NOTE),
      ).toBeNull();
    } finally {
      spy.mockRestore();
    }
  });
});

describe("ItemDetailSheet away-from-face boundary reservations (#229)", () => {
  const boundaryPalette = (
    paletteId: (typeof PALETTE_IDS)[number],
    track: (typeof WARDROBE_TRACKS)[number],
  ): ColorPalette =>
    resolvePalette(paletteId, DEFAULT_COLOR_APPETITE, undefined, track);

  it("renders a single Too warm Skip for light-cool menswear Taupe chinos with the widened In-zone range and revised base cue", () => {
    const lightCool = boundaryPalette("light-cool", "menswear");
    const taupeChinos: WardrobeItem = {
      id: "boundary-taupe-chinos",
      title: "Taupe Chinos",
      category: GARMENT_CATEGORY_BY_TYPE.chinos,
      garmentType: "chinos",
      colorName: "Taupe",
      colorHex: SWATCH_CATALOG.taupe.hex,
      season: "Year-Round",
      status: "Need",
      notes: "",
    };

    const { unmount } = render(
      createElement(ItemDetailSheet, {
        open: true,
        onOpenChange: () => {},
        item: taupeChinos,
        activePalette: lightCool,
        wardrobeTrack: "menswear",
        onSaveNew: () => {},
        onUpdateItem: () => {},
        onSetStatus: () => {},
        onDeleteItem: () => {},
      }),
    );

    const dialog = screen.getByRole("dialog");
    const group = within(dialog).getByRole("group", {
      name: "Color match boundaries",
    });
    expect(within(group).getByText("Skip")).toBeTruthy();
    expect(within(group).getByText("Too warm")).toBeTruthy();
    expect(within(group).queryByText("Too light")).toBeNull();
    expect(within(group).queryByText("Too dark")).toBeNull();
    expect(within(group).queryByText("Caution")).toBeNull();

    // Widened away-from-face In-zone range renders both side swatches.
    expect(within(group).getByText("In-zone range")).toBeTruthy();
    expect(within(group).getByText("Lighter OK")).toBeTruthy();
    expect(within(group).getByText("Target")).toBeTruthy();
    expect(within(group).getByText("Darker OK")).toBeTruthy();
    const swatchSpans = Array.from(
      group.querySelectorAll<HTMLElement>('span[aria-hidden="true"]'),
    ).filter((span) => span.style.backgroundColor !== "");
    expect(swatchSpans.length).toBeGreaterThanOrEqual(3);
    // jsdom serializes inline hex colors to rgb(): #AEA094 lighter, #5B4E44 darker.
    const renderedColors = swatchSpans.map(
      (span) => span.style.backgroundColor,
    );
    expect(renderedColors).toContain("rgb(174, 160, 148)");
    expect(renderedColors).toContain("rgb(91, 78, 68)");

    // Color: line carries the revised taupe base cue (resolved, not literal).
    const taupeCue = resolveColorRackCue(
      SWATCH_CATALOG.taupe.hex,
      "Taupe",
      "chinos",
      "menswear",
      undefined,
      undefined,
    );
    expect(taupeCue).not.toBeNull();
    const colorLine = within(dialog).getByText("Color:");
    const colorParagraph = colorLine.closest("p");
    expect(colorParagraph?.textContent ?? "").toContain(taupeCue ?? "");

    expect(dialog.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);
    unmount();
  });

  it("retains Too light + Too warm chips for mid-cool Stone chinos in the stark clash zone with grid-cols-2", () => {
    const midCool = boundaryPalette("mid-cool", "menswear");
    const stoneChinos: WardrobeItem = {
      id: "boundary-stone-chinos",
      title: "Stone Chinos",
      category: GARMENT_CATEGORY_BY_TYPE.chinos,
      garmentType: "chinos",
      colorName: "Stone",
      colorHex: SWATCH_CATALOG.stone.hex,
      season: "Year-Round",
      status: "Need",
      notes: "",
    };

    const { unmount } = render(
      createElement(ItemDetailSheet, {
        open: true,
        onOpenChange: () => {},
        item: stoneChinos,
        activePalette: midCool,
        wardrobeTrack: "menswear",
        onSaveNew: () => {},
        onUpdateItem: () => {},
        onSetStatus: () => {},
        onDeleteItem: () => {},
      }),
    );

    const dialog = screen.getByRole("dialog");
    const group = within(dialog).getByRole("group", {
      name: "Color match boundaries",
    });
    expect(within(group).getByText("Skip")).toBeTruthy();
    expect(within(group).getByText("Too light")).toBeTruthy();
    expect(within(group).getByText("Too warm")).toBeTruthy();
    expect(
      group.querySelector(".grid")?.classList.contains("grid-cols-2"),
    ).toBe(true);
    expect(within(group).getByText("Lighter OK")).toBeTruthy();
    expect(within(group).getByText("Darker OK")).toBeTruthy();
    expect(dialog.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);
    unmount();
  });
});

describe("ItemDetailSheet three-tier color picker & stand-in provenance (#228)", () => {
  const activePalette = resolvePalette("light-cool", "balanced");

  function makeSheetItem(overrides: Partial<WardrobeItem> = {}): WardrobeItem {
    return {
      id: "sheet-item-1",
      title: "Navy Blazer",
      category: "Layers & Outerwear",
      garmentType: "blazer",
      colorName: "Navy",
      colorHex: SWATCH_CATALOG.navy.hex,
      season: "Year-Round",
      status: "Need",
      notes: "",
      ...overrides,
    };
  }

  function renderSheet(
    item: WardrobeItem | null,
    options: {
      existingItems?: readonly WardrobeItem[];
      onUpdateItem?: (id: string, updates: WardrobeItemPatch) => void;
    } = {},
  ) {
    return render(
      createElement(ItemDetailSheet, {
        open: true,
        onOpenChange: () => {},
        item,
        activePalette,
        wardrobeTrack: "menswear",
        existingItems: options.existingItems ?? [],
        onSaveNew: () => {},
        onUpdateItem: options.onUpdateItem ?? (() => {}),
        onSetStatus: () => {},
        onDeleteItem: () => {},
      }),
    );
  }

  /** The tier sections carry no roles; scope through their label <p>s. */
  function tierSection(dialog: HTMLElement, labelText: string): HTMLElement {
    const label = within(dialog).getByText(labelText);
    const section = label.closest("div");
    if (!section) {
      throw new Error(`Missing section container for ${labelText}`);
    }
    return section;
  }

  function tierTiles(section: HTMLElement): HTMLElement[] {
    return within(section).getAllByRole("button");
  }

  function tileByName(section: HTMLElement, swatchName: string): HTMLElement {
    return within(section).getByRole("button", {
      name: new RegExp(`^${swatchName}(?:\\s*Suggested)?$`),
    });
  }

  function firstUpdatePatch(mock: Mock): WardrobeItemPatch {
    const call = mock.mock.calls[0];
    if (!call || typeof call[1] !== "object" || call[1] === null) {
      throw new Error("onUpdateItem was not called with a patch");
    }
    return call[1] as WardrobeItemPatch;
  }

  it("orders tier 1 canonically per garment and pins tier 2 stand-in annotations on a light-cool blazer", () => {
    const { unmount } = renderSheet(
      makeSheetItem({
        colorHex: SWATCH_CATALOG["slate-blue"].hex,
        colorName: "Slate Blue",
        title: "Slate Blue Blazer",
      }),
    );
    fireEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "Change",
      }),
    );
    const dialog = screen.getByRole("dialog");

    const tier1 = tierSection(dialog, "In Light Cool");
    const tier1Order = [
      "Charcoal",
      "Light Gray",
      "Taupe",
      "Dark Brown",
      "Burgundy",
      "Slate Blue",
      "Soft White",
      "Dusty Blue",
      "Sage",
      "Pine Green",
    ];
    const tiles = tierTiles(tier1);
    expect(tiles).toHaveLength(tier1Order.length);
    tiles.forEach((tile, index) => {
      const expected = tier1Order[index] ?? "";
      expect(tile.textContent?.startsWith(expected) ?? false).toBe(true);
    });

    const tier2 = tierSection(dialog, "Retail stand-ins");
    const navyTile = tileByName(tier2, "Navy");
    expect(within(navyTile).getByText("For Slate Blue")).toBeTruthy();
    // Draft color is niche (Slate Blue), so no canonical tile advertises
    // 'Easier to find' yet.
    expect(within(tier1).queryByText("Easier to find")).toBeNull();
    unmount();
  });

  it("omits the Retail stand-ins section entirely when the garment resolves no tier-2 entries", () => {
    const emptyType = GARMENT_TYPES.find(
      (type) =>
        resolvePickerColorTiers(type, "menswear", activePalette).retailStandIns
          .length === 0,
    );
    expect(emptyType).toBeTruthy();
    if (!emptyType) {
      return;
    }
    const { unmount } = renderSheet(
      makeSheetItem({ garmentType: emptyType, title: "Navy Piece" }),
    );
    fireEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "Change",
      }),
    );
    expect(
      within(screen.getByRole("dialog")).queryByText("Retail stand-ins"),
    ).toBeNull();
    unmount();
  });

  it("annotates canonical tier-1 tiles with Easier to find only while the current color is common-tier", () => {
    const { unmount } = renderSheet(
      makeSheetItem({
        colorHex: SWATCH_CATALOG.taupe.hex,
        colorName: "Taupe",
        title: "Taupe Blazer",
      }),
    );
    const dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Change" }));

    const tier1 = tierSection(dialog, "In Light Cool");
    expect(
      within(tileByName(tier1, "Charcoal")).getByText("Easier to find"),
    ).toBeTruthy();
    expect(
      within(tileByName(tier1, "Light Gray")).getByText("Easier to find"),
    ).toBeTruthy();
    // The common current itself is not the easier-to-find option.
    expect(
      within(tileByName(tier1, "Taupe")).queryByText("Easier to find"),
    ).toBeNull();
    unmount();
  });

  it("renders the suggested tee tile inside tier 2 with Suggested taking precedence over the stand-in annotation", () => {
    const { unmount } = render(
      createElement(ItemDetailSheet, {
        open: true,
        onOpenChange: () => {},
        item: null,
        activePalette: resolvePalette("mid-cool", "balanced"),
        wardrobeTrack: "menswear",
        onSaveNew: () => {},
        onUpdateItem: () => {},
        onSetStatus: () => {},
        onDeleteItem: () => {},
      }),
    );
    const dialog = screen.getByRole("dialog");
    const tier2 = tierSection(dialog, "Retail stand-ins");
    const whiteTile = tileByName(tier2, "White");
    expect(within(whiteTile).getByText("Suggested")).toBeTruthy();
    expect(within(whiteTile).queryByText("For Soft White")).toBeNull();
    unmount();
  });

  it("keeps every garment stand-in selectable in add-mode tier 2 once the suggestion drifts to a palette swatch (#228 review)", () => {
    const softWhiteTee: WardrobeItem = {
      id: "imported-tee-1",
      title: "Soft White Tee",
      category: "Base Tops",
      garmentType: "crewneck-tee",
      colorName: "Soft White",
      colorHex: SWATCH_CATALOG["soft-white"].hex,
      season: "Year-Round",
      status: "Need",
      notes: "",
    };
    const buildSheet = (existingItems: readonly WardrobeItem[]) =>
      createElement(ItemDetailSheet, {
        open: true,
        onOpenChange: () => {},
        item: null,
        activePalette: resolvePalette("mid-cool", "balanced"),
        wardrobeTrack: "menswear",
        existingItems,
        onSaveNew: () => {},
        onUpdateItem: () => {},
        onSetStatus: () => {},
        onDeleteItem: () => {},
      });
    const { rerender, unmount } = render(buildSheet([]));

    // Empty rack: the reduced Soft White → White stand-in IS the suggestion,
    // so its tier-2 tile renders with the Suggested annotation.
    expect(
      within(
        tileByName(
          tierSection(screen.getByRole("dialog"), "Retail stand-ins"),
          "White",
        ),
      ).getByText("Suggested"),
    ).toBeTruthy();

    // A Soft White tee lands while the sheet stays open: the suggestion
    // moves to a tier-1 swatch, and the previously suggested stand-in STAYS
    // listed (re-annotated For Soft White) — filtering it out would orphan
    // it, since stand-in names are reserved from the tier-3 disclosure
    // (untouched drafts keep their creation-time color per #133).
    rerender(buildSheet([softWhiteTee]));
    const tier2 = tierSection(screen.getByRole("dialog"), "Retail stand-ins");
    const whiteTile = tileByName(tier2, "White");
    expect(within(whiteTile).queryByText("Suggested")).toBeNull();
    expect(within(whiteTile).getByText("For Soft White")).toBeTruthy();
    unmount();
  });

  it("keeps every garment material selectable in add-mode tier 2, not only the recommendation (#228 review)", () => {
    // Watch materials live in tier 2 alongside reduced stand-ins; a warm
    // palette carries two valid metals and only one can be the
    // recommendation — the recommendation filter must not hide the other.
    const { unmount } = render(
      createElement(ItemDetailSheet, {
        open: true,
        onOpenChange: () => {},
        item: null,
        activePalette: resolvePalette("mid-warm", "balanced"),
        wardrobeTrack: "womenswear",
        onSaveNew: () => {},
        onUpdateItem: () => {},
        onSetStatus: () => {},
        onDeleteItem: () => {},
      }),
    );
    const dialog = screen.getByRole("dialog");
    fireEvent.change(screen.getByLabelText("Category"), {
      target: { value: "Accessories" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Watch" }));

    const standIns = tierSection(dialog, "Retail stand-ins");
    expect(tileByName(standIns, "Brushed Steel")).toBeTruthy();
    expect(tileByName(standIns, "Soft Gold")).toBeTruthy();
    unmount();
  });

  it("records no provenance when the fallback tap targets a palette member — the tap is a direct pick (#228 review)", () => {
    // Classic Cool: Slate Blue is a member accent and common-tier on
    // short-sleeve shirts, and the tap resolves Navy (also a member anchor).
    // Recorded provenance there is rejected by lineage validation on every
    // later read, so the sheet must treat the tap as a direct pick.
    const onUpdateItem = vi.fn();
    const { unmount } = render(
      createElement(ItemDetailSheet, {
        open: true,
        onOpenChange: () => {},
        item: makeSheetItem({
          id: "slate-shirt-1",
          title: "Slate Blue Shirt",
          category: "Base Tops",
          garmentType: "short-sleeve-shirt",
          colorName: "Slate Blue",
          colorHex: SWATCH_CATALOG["slate-blue"].hex,
        }),
        activePalette: resolvePalette("mid-cool", "balanced"),
        wardrobeTrack: "menswear",
        existingItems: [],
        onSaveNew: () => {},
        onUpdateItem,
        onSetStatus: () => {},
        onDeleteItem: () => {},
      }),
    );
    const dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: /^Use / }));
    expect(within(dialog).queryByText(/Retail stand-in/)).toBeNull();
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Save changes" }),
    );
    const patch = firstUpdatePatch(onUpdateItem);
    expect(patch.colorName).toBe("Navy");
    expect(Object.hasOwn(patch, "colorFallbackFrom")).toBe(true);
    expect(patch.colorFallbackFrom).toBeUndefined();
    unmount();
  });

  it("keeps the Navy blazer stand-in re-selectable across a switch away and back, with the guide note reappearing", () => {
    const { unmount } = renderSheet(makeSheetItem());
    const dialog = screen.getByRole("dialog");

    expect(
      within(dialog).getByText("Light Cool · Retail stand-in for Slate Blue"),
    ).toBeTruthy();
    expect(within(dialog).getByText(/Retail stand-in:/)).toBeTruthy();

    // Switch away to a tier-1 color: the stand-in note drops.
    fireEvent.click(within(dialog).getByRole("button", { name: "Change" }));
    fireEvent.click(
      tileByName(tierSection(dialog, "In Light Cool"), "Charcoal"),
    );
    expect(
      within(dialog).queryByText(/Retail stand-in for Slate Blue/),
    ).toBeNull();
    expect(within(dialog).queryByText(/Retail stand-in:/)).toBeNull();

    // The tier-2 Navy tile is still there: re-selecting it restores the note.
    fireEvent.click(within(dialog).getByRole("button", { name: "Change" }));
    fireEvent.click(
      tileByName(tierSection(dialog, "Retail stand-ins"), "Navy"),
    );
    expect(
      within(dialog).getByText("Light Cool · Retail stand-in for Slate Blue"),
    ).toBeTruthy();
    expect(within(dialog).getByText(/Retail stand-in:/)).toBeTruthy();
    unmount();
  });

  it("shows custom-id items the identical tier-2 stand-ins", () => {
    for (const id of ["seeded-blazer-1", "custom-1"]) {
      const { unmount } = renderSheet(makeSheetItem({ id }));
      fireEvent.click(
        within(screen.getByRole("dialog")).getByRole("button", {
          name: "Change",
        }),
      );
      const tier2 = tierSection(screen.getByRole("dialog"), "Retail stand-ins");
      expect(
        within(tileByName(tier2, "Navy")).getByText("For Slate Blue"),
      ).toBeTruthy();
      unmount();
    }
  });

  it("offers the Easier to find chip for Taupe chinos, one tap converting hex, default title, and provenance, with the advisory chip suppressed", () => {
    const onUpdateItem = vi.fn();
    const item = makeSheetItem({
      id: "chinos-1",
      title: "Taupe Chinos",
      category: "Bottoms",
      garmentType: "chinos",
      colorName: "Taupe",
      colorHex: SWATCH_CATALOG.taupe.hex,
    });
    const { unmount } = renderSheet(item, { onUpdateItem });
    const dialog = screen.getByRole("dialog");

    expect(within(dialog).getByText(/Easier to find in stores:/)).toBeTruthy();
    const useButton = within(dialog).getByRole("button", { name: "Use Stone" });
    expect(within(dialog).queryByText(/Suggested in Light Cool/)).toBeNull();
    expect(within(dialog).queryByText(/Closest in Light Cool/)).toBeNull();
    fireEvent.click(useButton);

    expect(
      (within(dialog).getByLabelText("Title") as HTMLInputElement).value,
    ).toBe("Stone Chinos");
    expect(
      within(dialog).getByText("Light Cool · Retail stand-in for Taupe"),
    ).toBeTruthy();
    expect(within(dialog).queryByText(/Outside Light Cool/)).toBeNull();
    expect(within(dialog).queryByText(/Easier to find in stores:/)).toBeNull();

    fireEvent.click(
      within(dialog).getByRole("button", { name: "Save changes" }),
    );
    expect(onUpdateItem).toHaveBeenCalledWith(
      "chinos-1",
      expect.objectContaining({
        colorName: "Stone",
        colorHex: SWATCH_CATALOG.stone.hex.toUpperCase(),
        title: "Stone Chinos",
        colorFallbackFrom: "Taupe",
      }),
    );
    unmount();
  });

  it("keeps offering Stone when a sibling chinos already wears Stone, since sibling usage is a soft preference", () => {
    const sibling = makeSheetItem({
      id: "chinos-sibling",
      title: "Stone Chinos",
      category: "Bottoms",
      garmentType: "chinos",
      colorName: "Stone",
      colorHex: SWATCH_CATALOG.stone.hex,
    });
    const item = makeSheetItem({
      id: "chinos-1",
      title: "Taupe Chinos",
      category: "Bottoms",
      garmentType: "chinos",
      colorName: "Taupe",
      colorHex: SWATCH_CATALOG.taupe.hex,
    });
    const { unmount } = renderSheet(item, { existingItems: [sibling, item] });
    expect(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "Use Stone",
      }),
    ).toBeTruthy();
    unmount();
  });

  it("persists the recorded provenance on a saved accepted stand-in, reading Retail stand-in for Taupe without the Outside palette copy or advisory chip", () => {
    const item = makeSheetItem({
      id: "chinos-1",
      title: "Stone Chinos",
      category: "Bottoms",
      garmentType: "chinos",
      colorName: "Stone",
      colorHex: SWATCH_CATALOG.stone.hex,
      colorFallbackFrom: "Taupe",
    });
    const { unmount } = renderSheet(item);
    const dialog = screen.getByRole("dialog");

    expect(
      within(dialog).getByText("Light Cool · Retail stand-in for Taupe"),
    ).toBeTruthy();
    expect(within(dialog).queryByText(/Outside Light Cool/)).toBeNull();
    expect(within(dialog).queryByText(/Suggested in Light Cool/)).toBeNull();
    expect(within(dialog).queryByText(/Closest in Light Cool/)).toBeNull();
    expect(within(dialog).queryByText(/Easier to find in stores:/)).toBeNull();
    unmount();
  });

  it("clears recorded provenance on direct tier-1, tier-2, and tier-3 picks", () => {
    const buildProvenancedItem = () =>
      makeSheetItem({
        id: "chinos-1",
        title: "Stone Chinos",
        category: "Bottoms",
        garmentType: "chinos",
        colorName: "Stone",
        colorHex: SWATCH_CATALOG.stone.hex,
        colorFallbackFrom: "Taupe",
      });

    // Tier 1: Charcoal.
    let onUpdateItem = vi.fn();
    let mounted = renderSheet(buildProvenancedItem(), { onUpdateItem });
    let dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Change" }));
    fireEvent.click(
      tileByName(tierSection(dialog, "In Light Cool"), "Charcoal"),
    );
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Save changes" }),
    );
    const charcoalPatch = firstUpdatePatch(onUpdateItem);
    expect(charcoalPatch).toEqual(
      expect.objectContaining({ colorName: "Charcoal" }),
    );
    // Explicit undefined must be PRESENT — an absent key would silently
    // preserve the stored provenance through the reducer merge.
    expect(Object.hasOwn(charcoalPatch, "colorFallbackFrom")).toBe(true);
    expect(charcoalPatch.colorFallbackFrom).toBeUndefined();
    mounted.unmount();

    // Tier 2: Olive (off-palette for chinos).
    onUpdateItem = vi.fn();
    mounted = renderSheet(buildProvenancedItem(), { onUpdateItem });
    dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Change" }));
    fireEvent.click(
      tileByName(tierSection(dialog, "Retail stand-ins"), "Olive"),
    );
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Save changes" }),
    );
    const olivePatch = firstUpdatePatch(onUpdateItem);
    expect(olivePatch).toEqual(expect.objectContaining({ colorName: "Olive" }));
    expect(Object.hasOwn(olivePatch, "colorFallbackFrom")).toBe(true);
    expect(olivePatch.colorFallbackFrom).toBeUndefined();
    mounted.unmount();

    // Tier 3: Coral behind the More colors disclosure.
    onUpdateItem = vi.fn();
    mounted = renderSheet(buildProvenancedItem(), { onUpdateItem });
    dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Change" }));
    const moreColorsButton = within(dialog).getByRole("button", {
      name: "More colors",
    });
    fireEvent.click(moreColorsButton);
    const tier3Section = moreColorsButton.closest("div");
    if (!tier3Section) {
      throw new Error("Missing tier-3 section container");
    }
    fireEvent.click(
      within(tier3Section).getByRole("button", { name: "Coral" }),
    );
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Save changes" }),
    );
    const coralPatch = firstUpdatePatch(onUpdateItem);
    expect(coralPatch).toEqual(expect.objectContaining({ colorName: "Coral" }));
    expect(Object.hasOwn(coralPatch, "colorFallbackFrom")).toBe(true);
    expect(coralPatch.colorFallbackFrom).toBeUndefined();
    mounted.unmount();
  });

  it("clears recorded provenance when the silhouette switches", () => {
    const onUpdateItem = vi.fn();
    const item = makeSheetItem({
      id: "chinos-1",
      title: "Stone Chinos",
      category: "Bottoms",
      garmentType: "chinos",
      colorName: "Stone",
      colorHex: SWATCH_CATALOG.stone.hex,
      colorFallbackFrom: "Taupe",
    });
    const { unmount } = renderSheet(item, { onUpdateItem });
    const dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Jeans" }));
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Save changes" }),
    );
    expect(onUpdateItem).toHaveBeenCalledWith(
      "chinos-1",
      expect.objectContaining({ garmentType: "jeans" }),
    );
    const jeansPatch = firstUpdatePatch(onUpdateItem);
    expect(jeansPatch.garmentType).toBe("jeans");
    expect(Object.hasOwn(jeansPatch, "colorFallbackFrom")).toBe(true);
    expect(jeansPatch.colorFallbackFrom).toBeUndefined();
    unmount();
  });

  it("keeps tier 3 collapsed by default even when the current color is off-palette, opens on demand, and pins the single Olive tile", () => {
    const item = makeSheetItem({
      id: "chinos-coral",
      title: "Coral Chinos",
      category: "Bottoms",
      garmentType: "chinos",
      colorName: "Coral",
      colorHex: SWATCH_CATALOG.coral.hex,
    });
    const { unmount } = renderSheet(item);
    const dialog = screen.getByRole("dialog");

    // Collapsed by default: open the picker panel first, then read the toggle.
    fireEvent.click(within(dialog).getByRole("button", { name: "Change" }));
    const moreColorsButton = within(dialog).getByRole("button", {
      name: "More colors",
    });
    expect(moreColorsButton.getAttribute("aria-expanded")).toBe("false");
    expect(within(dialog).queryByRole("button", { name: "Coral" })).toBeNull();

    fireEvent.click(moreColorsButton);
    expect(moreColorsButton.getAttribute("aria-expanded")).toBe("true");
    expect(moreColorsButton.textContent).toBe("Fewer colors");
    expect(
      within(dialog).getAllByRole("button", { name: "Olive" }),
    ).toHaveLength(1);

    fireEvent.click(within(dialog).getByRole("button", { name: "Coral" }));
    expect(within(dialog).getByText("Outside Light Cool")).toBeTruthy();
    expect(
      within(dialog).getByText("Outside Light Cool — intentional exception."),
    ).toBeTruthy();
    unmount();
  });

  it("leaks zero hex text with every tier rendered", () => {
    const item = makeSheetItem({
      id: "chinos-1",
      title: "Taupe Chinos",
      category: "Bottoms",
      garmentType: "chinos",
      colorName: "Taupe",
      colorHex: SWATCH_CATALOG.taupe.hex,
    });
    const { unmount } = renderSheet(item);
    const dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Change" }));
    fireEvent.click(
      within(dialog).getByRole("button", { name: "More colors" }),
    );
    expect(document.body.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);
    unmount();
  });
});

describe("ItemDetailSheet #228 follow-up pins", () => {
  const activePalette = resolvePalette("light-cool", "balanced");

  function makeSheetItem(overrides: Partial<WardrobeItem> = {}): WardrobeItem {
    return {
      id: "sheet-item-1",
      title: "Stone Chinos",
      category: "Bottoms",
      garmentType: "chinos",
      colorName: "Stone",
      colorHex: SWATCH_CATALOG.stone.hex,
      season: "Year-Round",
      status: "Need",
      notes: "",
      ...overrides,
    };
  }

  function renderSheet(
    item: WardrobeItem | null,
    options: {
      existingItems?: readonly WardrobeItem[];
      onUpdateItem?: (id: string, updates: WardrobeItemPatch) => void;
    } = {},
  ) {
    return render(
      createElement(ItemDetailSheet, {
        open: true,
        onOpenChange: () => {},
        item,
        activePalette,
        wardrobeTrack: "menswear",
        existingItems: options.existingItems ?? [],
        onSaveNew: () => {},
        onUpdateItem: options.onUpdateItem ?? (() => {}),
        onSetStatus: () => {},
        onDeleteItem: () => {},
      }),
    );
  }

  function firstUpdatePatch(mock: Mock): WardrobeItemPatch {
    const call = mock.mock.calls[0];
    if (!call || typeof call[1] !== "object" || call[1] === null) {
      throw new Error("onUpdateItem was not called with a patch");
    }
    return call[1] as WardrobeItemPatch;
  }

  it("keeps recorded provenance when the user retypes the color label (recognition is hex-based)", () => {
    const onUpdateItem = vi.fn();
    const { unmount } = renderSheet(
      makeSheetItem({ colorFallbackFrom: "Taupe" }),
      { onUpdateItem },
    );
    const dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Change" }));
    fireEvent.change(within(dialog).getByLabelText("Color label"), {
      target: { value: "Stone Wash" },
    });
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Save changes" }),
    );
    const patch = firstUpdatePatch(onUpdateItem);
    expect(patch.colorName).toBe("Stone Wash");
    expect(patch.colorFallbackFrom).toBe("Taupe");
    unmount();
  });

  it("reads the add-mode manual subtitle Outside the palette for an off-palette pick", () => {
    const { unmount } = render(
      createElement(ItemDetailSheet, {
        open: true,
        onOpenChange: () => {},
        item: null,
        activePalette,
        wardrobeTrack: "menswear",
        onSaveNew: () => {},
        onUpdateItem: () => {},
        onSetStatus: () => {},
        onDeleteItem: () => {},
      }),
    );
    const dialog = screen.getByRole("dialog");
    // Add mode opens the picker panel expanded already (no Change toggle).
    fireEvent.click(
      within(dialog).getByRole("button", { name: "More colors" }),
    );
    fireEvent.click(
      within(
        within(dialog)
          .getByRole("button", { name: "Fewer colors" })
          .closest("div") ?? dialog,
      ).getByRole("button", { name: "Coral" }),
    );
    expect(
      within(dialog).getByText("Outside Light Cool · Manual"),
    ).toBeTruthy();
    expect(within(dialog).queryByText("Light Cool · Manual")).toBeNull();
    unmount();
  });
});
