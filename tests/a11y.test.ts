import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import axe from "axe-core";
import {
  createElement,
  type KeyboardEvent as ReactKeyboardEvent,
  useState,
} from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../src/App";
import { GarmentContactSheet } from "../src/components/GarmentContactSheet";
import { ItemDetailSheet } from "../src/components/ItemDetailSheet";
import { OnboardingView } from "../src/components/OnboardingView";
import { ReferenceView } from "../src/components/ReferenceView";
import { DEFAULT_STARTER_ROUTINE } from "../src/data/routineOptions";
import { SWATCH_CATALOG } from "../src/data/swatchCatalog";
import type { StorageSyncController } from "../src/hooks/useStorageSync";
import { clearOnboardingDraft } from "../src/lib/onboardingDraft";
import {
  findOffPaletteItems,
  planNeedRecolor,
} from "../src/lib/paletteCohesion";
import { resolvePaletteTuning } from "../src/lib/paletteTuning";
import { planSeedDrift } from "../src/lib/seedDrift";
import {
  buildSeededCloset,
  getGarmentFinishLabel,
  getMultiFinishOptionsForGarment,
  isSockGarmentType,
  resolvePalette,
  resolvePickerColorTiers,
} from "../src/lib/seeding";
import { COLOR_BOUNDARY_TOLERANCE_NOTE } from "../src/lib/shoppingGuide";
import {
  clearSavedAppState,
  createDefaultState,
  STORAGE_KEY,
} from "../src/lib/storage";
import {
  type AppState,
  type CategorySizes,
  DEFAULT_WARDROBE_TRACK,
  GARMENT_CATEGORIES,
  type ReferenceProfile,
  SIZABLE_CATEGORIES,
  SOCK_GARMENT_TYPES,
  type WardrobeItem,
} from "../src/types/wardrobe";

async function expectNoA11yViolations(root: Element): Promise<void> {
  const results = await axe.run(root, {
    runOnly: {
      type: "tag",
      values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"],
    },
    rules: {
      "color-contrast": { enabled: false },
    },
  });

  const message = results.violations
    .map(
      (violation) =>
        `${violation.id}: ${violation.help} [${violation.nodes
          .map((node) => node.target.join(" "))
          .join(", ")}]`,
    )
    .join("\n");

  expect(results.violations, message).toEqual([]);
}

function seedWardrobeItems(): WardrobeItem[] {
  const items = buildSeededCloset("mid-cool");
  return items.map((item, index) => {
    if (index === 0) {
      return { ...item, status: "Owned" };
    }
    if (index === 1) {
      return { ...item, status: "Upgrade" };
    }
    // Issue #109: the first sock group carries recorded pairs (2/5 Need) so
    // the Profile audit renders the sock-aware Re-seed acknowledgment
    // ("N sock groups with owned pairs") before axe-core runs.
    if (isSockGarmentType(item.garmentType)) {
      return {
        ...item,
        ownedCount: 2,
        targetCount: Math.max(item.targetCount ?? 5, 5),
        status: "Need",
      };
    }
    return item;
  });
}

const DRIVE_FILE: {
  id: string;
  name: string;
  modifiedTime: string;
} = {
  id: "drive-file-1",
  name: "Lesswear wardrobe.json",
  modifiedTime: "2026-12-01T10:00:00.000Z",
};

function createStorageSyncController(
  overrides: Partial<StorageSyncController> = {},
): StorageSyncController {
  return {
    providerLabel: "Google Drive",
    isConfigured: true,
    connection: "connected",
    busyAction: "none",
    error: null,
    syncStatus: "synced",
    online: true,
    localDirty: false,
    metadata: {
      syncSchemaVersion: 1,
      providerId: "google-drive",
      fileRef: DRIVE_FILE,
    },
    remoteFiles: [DRIVE_FILE],
    connect: async () => {},
    disconnect: () => ({ ok: true }),
    saveToProvider: async () => {},
    openFromProvider: async () => {},
    refreshStatus: async () => {},
    clearError: () => {},
    ...overrides,
  };
}

function StatefulReferenceHarness({
  initialState,
}: {
  initialState: AppState;
}) {
  const [state, setState] = useState<AppState>(initialState);
  const handleUpdateProfile = (updates: Partial<ReferenceProfile>) => {
    setState((prev) => ({
      ...prev,
      profile: {
        ...prev.profile,
        ...updates,
      },
    }));
  };

  return createElement(
    "main",
    null,
    createElement(ReferenceView, {
      state,
      onUpdateProfile: handleUpdateProfile,
      onResetAndReseed: vi.fn(),
      onSyncRoutine: vi.fn(),
      onExportJson: () => "{}",
      onImportJson: () => ({ ok: true as const, state }),
    }),
  );
}

describe("DOM accessibility audit (axe-core WCAG 2.1 AA)", () => {
  beforeEach(() => {
    document.documentElement.lang = "en";
    window.scrollTo = vi.fn();
  });

  afterEach(() => {
    cleanup();
    clearSavedAppState();
    clearOnboardingDraft();
  });

  it("passes axe-core and single-control swatch invariants in OnboardingView Step 1 (Recommend and Browse)", async () => {
    const { container } = render(
      createElement(OnboardingView, {
        initialPaletteId: "mid-cool",
        onLoadStarterCapsule: vi.fn(),
        onStartEmpty: vi.fn(),
      }),
    );

    const midCoolCaution = screen.getByText(/Use with care:/i);
    expect(midCoolCaution.textContent).toContain(
      "Stark Optic White (matte weaves/layering)",
    );
    expect(midCoolCaution.textContent).toContain("Jet Black (formalwear only)");
    expect(container.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);

    const trackGroup = screen.getByRole("group", { name: "Starting wardrobe" });
    const trackButtons = within(trackGroup).getAllByRole("button");
    expect(trackButtons).toHaveLength(3);
    for (const trackLabel of ["Menswear", "Womenswear", "Gender-Neutral"]) {
      const button = within(trackGroup).getByRole("button", {
        name: new RegExp(`^${trackLabel}`, "i"),
      });
      expect(button.classList.contains("min-h-11")).toBe(true);
    }

    const womenswearButton = within(trackGroup).getByRole("button", {
      name: /^Womenswear/i,
    });
    fireEvent.click(womenswearButton);
    expect(womenswearButton.getAttribute("aria-pressed")).toBe("true");
    expect(container.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);
    await expectNoA11yViolations(container);

    const genderNeutralButton = within(trackGroup).getByRole("button", {
      name: /^Gender-Neutral/i,
    });
    fireEvent.click(genderNeutralButton);
    expect(genderNeutralButton.getAttribute("aria-pressed")).toBe("true");
    expect(container.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);
    await expectNoA11yViolations(container);

    const feelButton = screen.getByRole("button", {
      name: /Fine-tune color boldness & mix \(optional\)/i,
    });
    expect(feelButton.className).toContain("min-h-11");
    expect(feelButton.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(feelButton);
    expect(feelButton.getAttribute("aria-expanded")).toBe("true");

    const feelPanelId = feelButton.getAttribute("aria-controls");
    expect(feelPanelId).toBeTruthy();
    const feelPanel = feelPanelId ? document.getElementById(feelPanelId) : null;
    expect(feelPanel).not.toBeNull();
    if (!feelPanel) {
      throw new Error("Expected palette feel panel to render when expanded");
    }

    const feelButtons = within(feelPanel).getAllByRole("button");
    expect(feelButtons.length).toBeGreaterThan(0);
    for (const button of feelButtons) {
      expect(button.classList.contains("min-h-11")).toBe(true);
    }

    const feelStatementPop = within(feelPanel).getByRole("button", {
      name: /Bright pop/i,
    });
    const feelTonal = within(feelPanel).getByRole("button", {
      name: /^Same color family\b/i,
    });
    fireEvent.click(feelStatementPop);
    fireEvent.click(feelTonal);
    expect(feelStatementPop.getAttribute("aria-pressed")).toBe("true");
    expect(feelTonal.getAttribute("aria-pressed")).toBe("true");
    expect(container.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);

    await expectNoA11yViolations(container);

    const expectedSwatches = resolvePalette("mid-cool", "balanced", {
      vibrancy: "vivid",
      harmony: "tonal",
    }).swatches;
    const recommendPreview = screen.getByRole("region", {
      name: "Palette silhouette preview",
    });
    const recommendButtons = within(recommendPreview).getAllByRole("button");
    expect(recommendButtons).toHaveLength(expectedSwatches.length);
    for (const button of recommendButtons) {
      expect(button.classList.contains("min-h-11")).toBe(true);
    }
    const recommendColorBar = recommendPreview.querySelector("div.flex.h-7");
    expect(recommendColorBar?.getAttribute("aria-hidden")).toBe("true");

    fireEvent.click(screen.getByRole("button", { name: /^Pick directly$/i }));
    for (const groupName of [
      "How much color",
      "Color boldness",
      "How colors mix",
    ]) {
      const dialGroup = screen.getByRole("group", { name: groupName });
      for (const button of within(dialGroup).getAllByRole("button")) {
        expect(button.classList.contains("min-h-11")).toBe(true);
      }
    }
    expect(container.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);
    await expectNoA11yViolations(container);

    const browsePreview = screen.getByRole("region", {
      name: "Palette silhouette preview",
    });
    const browseButtons = within(browsePreview).getAllByRole("button");
    expect(browseButtons).toHaveLength(expectedSwatches.length);
    for (const button of browseButtons) {
      expect(button.classList.contains("min-h-11")).toBe(true);
    }
    const browseColorBar = browsePreview.querySelector("div.flex.h-7");
    expect(browseColorBar?.getAttribute("aria-hidden")).toBe("true");

    // Issue #190 / brain.md #27: audit conditional "Use with care:" omission
    // when switching to crisp-cool (empty contrastCautions).
    fireEvent.click(screen.getByRole("button", { name: /^Crisp Cool/i }));
    expect(screen.queryByText(/Use with care:/i)).toBeNull();
    expect(screen.queryByText(/Use with care/i)).toBeNull();
    expect(container.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);
    await expectNoA11yViolations(container);

    const footer = screen.getByRole("contentinfo");
    const footerLinks = within(footer).getAllByRole("link");
    expect(footerLinks).toHaveLength(4);
    for (const link of footerLinks) {
      expect(link.classList.contains("min-h-11")).toBe(true);
    }
  });

  it("passes axe-core and heading hierarchy checks in OnboardingView Step 2 (Routine)", async () => {
    const { container } = render(
      createElement(OnboardingView, {
        initialPaletteId: "mid-cool",
        onLoadStarterCapsule: vi.fn(),
        onStartEmpty: vi.fn(),
      }),
    );

    fireEvent.click(screen.getByRole("button", { name: /^Continue$/i }));
    await expectNoA11yViolations(container);

    const footer = screen.getByRole("contentinfo");
    const footerLinks = within(footer).getAllByRole("link");
    expect(footerLinks).toHaveLength(4);
    for (const link of footerLinks) {
      expect(link.classList.contains("min-h-11")).toBe(true);
    }

    const headings = Array.from(container.querySelectorAll("h1, h2, h3"));
    expect(headings.length).toBeGreaterThanOrEqual(2);
    expect(headings[0]?.tagName).toBe("H1");
    expect(headings[1]?.tagName).toBe("H2");
    for (let i = 1; i < headings.length; i += 1) {
      const prevLevel = Number(headings[i - 1]?.tagName.slice(1));
      const currLevel = Number(headings[i]?.tagName.slice(1));
      expect(currLevel - prevLevel).toBeLessThanOrEqual(1);
    }
  });

  it("passes axe-core on App shell Wardrobe tab with skip link and h1", async () => {
    const defaultState = createDefaultState("mid-cool");
    const seededState = {
      ...defaultState,
      seeded: true,
      items: seedWardrobeItems(),
    };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(seededState));

    const { container } = render(createElement(App));
    await expectNoA11yViolations(container);

    const skipLink = screen.getByRole("link", { name: "Skip to main content" });
    expect(skipLink.getAttribute("href")).toBe("#main-content");
    expect(container.querySelector("#main-content")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1 })).toBeTruthy();
  });

  it("passes axe-core on App shell with StorageErrorBanner", async () => {
    window.localStorage.setItem(STORAGE_KEY, "{corrupt-json");

    const { container } = render(createElement(App));
    expect(screen.getByRole("alert")).toBeTruthy();
    await expectNoA11yViolations(container);
  });

  it("passes axe-core and focus/aria validation in ItemDetailSheet Create mode", async () => {
    const activePalette = resolvePalette("mid-cool", "balanced");
    render(
      createElement(ItemDetailSheet, {
        open: true,
        onOpenChange: vi.fn(),
        item: null,
        activePalette,
        onSaveNew: vi.fn(),
        onUpdateItem: vi.fn(),
        onSetStatus: vi.fn(),
        onAdjustSockOwned: vi.fn(),
        onSetSockTarget: vi.fn(),
        onDeleteItem: vi.fn(),
      }),
    );

    // Issue #208: add drafts open with the seeder's pre-filled default
    // title, so the empty-submit contract is exercised by clearing it.
    const createTitleInput = screen.getByLabelText("Title") as HTMLInputElement;
    fireEvent.change(createTitleInput, { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Add item" }));
    await expectNoA11yViolations(document.body);

    const titleInput = screen.getByLabelText("Title");
    const titleError = screen.getByRole("alert");
    expect(titleInput.getAttribute("aria-invalid")).toBe("true");
    expect(titleInput.getAttribute("aria-describedby")).toBe(titleError.id);
    expect(document.activeElement).toBe(titleInput);

    const doneButton = screen.getByRole("button", { name: "Done" });
    expect(doneButton.getAttribute("aria-controls")).toBeTruthy();
    fireEvent.click(doneButton);
    const changeButton = screen.getByRole("button", { name: "Change" });
    expect(changeButton.getAttribute("aria-controls")).toBeTruthy();
    fireEvent.click(changeButton);

    fireEvent.change(titleInput, { target: { value: "Navy Chinos" } });
    const colorInput = screen.getByLabelText("Color label");
    fireEvent.change(colorInput, { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Add item" }));

    const colorError = screen.getByRole("alert");
    expect(colorInput.getAttribute("aria-invalid")).toBe("true");
    expect(colorInput.getAttribute("aria-describedby")).toBe(colorError.id);
    expect(document.activeElement).toBe(colorInput);

    const showAllButton = screen.getByRole("button", {
      name: "Show all styles",
    });
    expect(showAllButton.classList.contains("min-h-11")).toBe(true);
    expect(showAllButton.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(showAllButton);
    expect(showAllButton.getAttribute("aria-pressed")).toBe("true");
    await expectNoA11yViolations(document.body);

    // Issue #109: selecting a sock silhouette in Create mode reveals the
    // pair stepper and the Target pairs field — audit them here too (the
    // edit-mode audit covers an existing sock group; a missing accessible
    // name on the create-mode target field would otherwise never reach
    // axe). Switch the category to Accessories first so Crew Socks renders.
    fireEvent.change(screen.getByLabelText("Category"), {
      target: { value: "Accessories" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Crew Socks" }));
    const createTargetField = screen.getByRole("textbox", {
      name: "Target pairs",
    });
    expect(createTargetField.classList.contains("min-h-11")).toBe(true);
    const createAddButton = screen.getByRole("button", {
      name: /Add a pair of/,
    });
    expect(createAddButton.classList.contains("min-h-11")).toBe(true);
    const createRemoveButton = screen.getByRole("button", {
      name: /Remove a pair of/,
    });
    expect(createRemoveButton.classList.contains("min-h-11")).toBe(true);
    await expectNoA11yViolations(document.body);
  });

  it("passes axe-core in ItemDetailSheet Edit mode with color picker and Delete AlertDialog", async () => {
    const activePalette = resolvePalette("mid-cool", "balanced");
    const sampleItem = seedWardrobeItems()[0];
    if (!sampleItem) {
      throw new Error("Expected starter capsule item");
    }
    const categorySizes: CategorySizes = {
      "Base Tops": 'L · 22.5" pit-to-pit',
      Bottoms: '32×30, L · 11" rise',
      "Dresses & One-Pieces": "S / 4–6",
      "Layers & Outerwear": "L, 44R",
      Shoes: "10.5D",
    };

    render(
      createElement(ItemDetailSheet, {
        open: true,
        onOpenChange: vi.fn(),
        item: sampleItem,
        activePalette,
        categorySizes,
        onSaveNew: vi.fn(),
        onUpdateItem: vi.fn(),
        onSetStatus: vi.fn(),
        onAdjustSockOwned: vi.fn(),
        onSetSockTarget: vi.fn(),
        onDeleteItem: vi.fn(),
      }),
    );

    expect(sampleItem.category).not.toBe("Accessories");
    if (sampleItem.category !== "Accessories") {
      const expectedSize = categorySizes[sampleItem.category];
      expect(
        screen.getByText(
          (_content, element) =>
            element?.tagName === "P" &&
            element.textContent ===
              `${sampleItem.category} size: ${expectedSize}`,
        ),
      ).toBeTruthy();
    }

    fireEvent.click(screen.getByRole("button", { name: "Change" }));

    // Issue #228/#27: pin the tier-3 disclosure wiring from its collapsed
    // neutral state, then expand it BEFORE the axe sweep so the conditional
    // tier-3 tiles render in the audited state.
    const moreColorsToggle = screen.getByRole("button", {
      name: "More colors",
    });
    expect(moreColorsToggle.classList.contains("min-h-11")).toBe(true);
    expect(moreColorsToggle.getAttribute("aria-expanded")).toBe("false");
    const moreColorsId = moreColorsToggle.getAttribute("aria-controls");
    expect(moreColorsId).toBeTruthy();
    // Collapsed tier-3 tiles are conditionally rendered: absent from the DOM
    // entirely, so no hidden control can take focus.
    const collapsedTiers = resolvePickerColorTiers(
      sampleItem.garmentType,
      "menswear",
      activePalette,
    );
    const firstOutsideName = collapsedTiers.outsidePalette[0]?.swatch.name;
    expect(firstOutsideName).toBeTruthy();
    if (!firstOutsideName) {
      throw new Error("Expected a tier-3 outside-palette swatch");
    }
    expect(screen.queryByRole("button", { name: firstOutsideName })).toBeNull();
    expect(document.getElementById(moreColorsId ?? "")).toBeNull();

    fireEvent.click(moreColorsToggle);
    expect(moreColorsToggle.getAttribute("aria-expanded")).toBe("true");
    expect(moreColorsToggle.textContent).toContain("Fewer colors");
    const tier3Panel = document.getElementById(moreColorsId ?? "");
    expect(tier3Panel).not.toBeNull();
    expect(
      tier3Panel
        ? within(tier3Panel).getByRole("button", { name: firstOutsideName })
        : null,
    ).not.toBeNull();

    await expectNoA11yViolations(document.body);

    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    await expectNoA11yViolations(document.body);
  });

  it("passes axe-core in ItemDetailSheet Edit mode with a Need item and rendered search link", async () => {
    const activePalette = resolvePalette("mid-cool", "balanced");
    const needItem = seedWardrobeItems().find((item) => item.status === "Need");
    if (!needItem) {
      throw new Error("Expected Need starter capsule item");
    }

    render(
      createElement(ItemDetailSheet, {
        open: true,
        onOpenChange: vi.fn(),
        item: needItem,
        activePalette,
        onSaveNew: vi.fn(),
        onUpdateItem: vi.fn(),
        onSetStatus: vi.fn(),
        onAdjustSockOwned: vi.fn(),
        onSetSockTarget: vi.fn(),
        onDeleteItem: vi.fn(),
      }),
    );

    const searchLink = screen.getByRole("link", {
      name: /Search on DuckDuckGo/i,
    });
    expect(searchLink.classList.contains("min-h-11")).toBe(true);
    expect(searchLink.getAttribute("target")).toBe("_blank");
    expect(searchLink.getAttribute("rel")).toBe("noopener noreferrer");

    await expectNoA11yViolations(document.body);
  });

  it("passes axe-core in ItemDetailSheet Edit mode with a sock item, auditing the pair stepper and labeled target field", async () => {
    // brain.md #27: conditional UI must render in the audited state — set up
    // a sock item (issue #109) before the axe pass so the pair stepper
    // buttons and the Target pairs text field are audited.
    const activePalette = resolvePalette("mid-cool", "balanced");
    const sockItem = seedWardrobeItems().find((item) =>
      item.garmentType.endsWith("socks"),
    );
    if (!sockItem) {
      throw new Error("Expected a seeded sock group item");
    }
    const seededSock = {
      ...sockItem,
      status: "Need" as const,
      ownedCount: 2,
      targetCount: 5,
    };
    const onAdjustSockOwned = vi.fn();

    render(
      createElement(ItemDetailSheet, {
        open: true,
        onOpenChange: vi.fn(),
        item: seededSock,
        activePalette,
        onSaveNew: vi.fn(),
        onUpdateItem: vi.fn(),
        onSetStatus: vi.fn(),
        onAdjustSockOwned,
        onSetSockTarget: vi.fn(),
        onDeleteItem: vi.fn(),
      }),
    );

    // The sock stepper replaces the ENTIRE status cycle: no Upgrade, Need,
    // or Owned status buttons exist beside the pair controls — axe can pass
    // with them present, so their absence is asserted explicitly.
    expect(screen.queryByRole("button", { name: "Upgrade" })).toBeNull();
    expect(
      screen.queryByRole("radio", { name: /Need|Owned|Upgrade/ }),
    ).toBeNull();
    expect(screen.queryByRole("button", { name: /^Need$/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Owned$/i })).toBeNull();

    const addButton = screen.getByRole("button", {
      name: `Add a pair of ${seededSock.title}`,
    });
    const removeButton = screen.getByRole("button", {
      name: `Remove a pair of ${seededSock.title}`,
    });
    expect(addButton.classList.contains("min-h-11")).toBe(true);
    expect(removeButton.classList.contains("min-h-11")).toBe(true);
    expect((addButton as HTMLButtonElement).disabled).toBe(false);
    expect((removeButton as HTMLButtonElement).disabled).toBe(false);

    fireEvent.click(addButton);
    expect(onAdjustSockOwned).toHaveBeenCalledWith(seededSock.id, 1);

    const targetField = screen.getByRole("textbox", {
      name: "Target pairs",
    }) as HTMLInputElement;
    expect(targetField.classList.contains("min-h-11")).toBe(true);
    expect(targetField.value).toBe("5");

    await expectNoA11yViolations(document.body);
  });

  const LIGHT_COOL_PALETTE = resolvePalette("light-cool", "balanced");

  function makeChinosItem(
    overrides: Partial<WardrobeItem> &
      Pick<WardrobeItem, "colorName" | "colorHex">,
  ): WardrobeItem {
    return {
      id: "a11y-tiered-picker-chinos",
      title: "Chinos",
      category: "Bottoms",
      garmentType: "chinos",
      season: "Year-Round",
      status: "Need",
      notes: "",
      ...overrides,
    };
  }

  /** Issue #228: canonical chinos draft — no chip, no guide exception. */
  const CANONICAL_CHINOS = makeChinosItem({
    title: "Charcoal Chinos",
    colorName: "Charcoal",
    colorHex: SWATCH_CATALOG.charcoal.hex,
  });

  /** Issue #228/#220: jsdom doesn't synthesize native button activation, so
   * the pins dispatch the click the browser would — cancelled events never
   * dispatch theirs (Enter activates on keydown, Space on keyup). */
  function activateWithKeyboard(
    element: HTMLElement,
    key: "Enter" | " ",
  ): void {
    element.focus();
    if (key === "Enter") {
      if (fireEvent.keyDown(element, { key })) {
        fireEvent.click(element);
      }
      fireEvent.keyUp(element, { key });
      return;
    }
    const keyDownUncancelled = fireEvent.keyDown(element, { key });
    const keyUpUncancelled = fireEvent.keyUp(element, { key });
    if (keyDownUncancelled && keyUpUncancelled) {
      fireEvent.click(element);
    }
  }

  function getFocusableOrder(root: HTMLElement): HTMLElement[] {
    // Sequential-navigation order: positive tabIndex values lead tabIndex=0
    // controls (DOM order ties), and negative-tabindex controls never enter
    // traversal at all.
    return Array.from(
      root.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ),
    )
      .filter((element) => element.tabIndex >= 0)
      .sort((a, b) => {
        const aPositive = a.tabIndex > 0 ? 0 : 1;
        const bPositive = b.tabIndex > 0 ? 0 : 1;
        if (aPositive !== bPositive) {
          return aPositive - bPositive;
        }
        if (a.tabIndex !== b.tabIndex) {
          return a.tabIndex - b.tabIndex;
        }
        return 0;
      });
  }

  /** Renders the edit-mode chinos sheet with the picker flow helpers. */
  function renderEditChinosSheet(item: WardrobeItem) {
    render(
      createElement(
        "main",
        null,
        createElement(ItemDetailSheet, {
          open: true,
          onOpenChange: vi.fn(),
          item,
          activePalette: LIGHT_COOL_PALETTE,
          wardrobeTrack: "menswear",
          onSaveNew: vi.fn(),
          onUpdateItem: vi.fn(),
          onSetStatus: vi.fn(),
          onDeleteItem: vi.fn(),
        }),
      ),
    );
    const dialog = screen.getByRole("dialog");
    const colorTiers = resolvePickerColorTiers(
      item.garmentType,
      "menswear",
      LIGHT_COOL_PALETTE,
    );
    return { dialog, colorTiers };
  }

  /** Issue #228/#27: open the picker AND expand the tier-3 disclosure so
   * every conditional picker control renders before the audit. */
  async function openPickerWithMoreColors(
    colorTiers: ReturnType<typeof resolvePickerColorTiers>,
  ) {
    const changeButton = screen.getByRole("button", { name: "Change" });
    fireEvent.click(changeButton);

    const tier2Names = colorTiers.retailStandIns.map(
      (entry) => entry.swatch.name,
    );
    if (tier2Names.length > 0) {
      // The tier-2 "Retail stand-ins" section renders with the picker.
      for (const name of tier2Names) {
        expect(
          screen.getByRole("button", { name }).getAttribute("aria-pressed"),
        ).not.toBeNull();
      }
    } else {
      expect(screen.queryByText("Retail stand-ins")).toBeNull();
    }

    const moreColorsToggle = screen.getByRole("button", {
      name: "More colors",
    });
    expect(moreColorsToggle.getAttribute("aria-expanded")).toBe("false");
    const moreColorsId = moreColorsToggle.getAttribute("aria-controls");
    expect(moreColorsId).toBeTruthy();
    // Collapsed tier-3 tiles are conditionally rendered — absent from the
    // DOM entirely, so no hidden control is focusable.
    const firstOutsideName = colorTiers.outsidePalette[0]?.swatch.name;
    if (!firstOutsideName) {
      throw new Error("Expected a tier-3 outside-palette swatch");
    }
    expect(screen.queryByRole("button", { name: firstOutsideName })).toBeNull();
    expect(document.getElementById(moreColorsId ?? "")).toBeNull();

    fireEvent.click(moreColorsToggle);
    expect(moreColorsToggle.getAttribute("aria-expanded")).toBe("true");
    const tier3Panel = document.getElementById(moreColorsId ?? "");
    expect(tier3Panel).not.toBeNull();
    expect(
      tier3Panel
        ? within(tier3Panel).getByRole("button", { name: firstOutsideName })
        : null,
    ).not.toBeNull();

    return { moreColorsToggle, tier3Panel };
  }

  it("passes axe-core and touch targets with the tier-2 stand-in section and expanded tier-3 disclosure rendered (#228)", async () => {
    renderEditChinosSheet(CANONICAL_CHINOS);
    const dialog = screen.getByRole("dialog");

    // Neutral state: the picker is closed, so no tier tile exists yet —
    // the only Color-fieldset control is the Change toggle.
    expect(screen.queryByRole("button", { name: "More colors" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Taupe" })).toBeNull();

    await openPickerWithMoreColors(
      resolvePickerColorTiers(
        CANONICAL_CHINOS.garmentType,
        "menswear",
        LIGHT_COOL_PALETTE,
      ),
    );

    // Every Color-fieldset control keeps the 44px touch target in the fully
    // expanded picker state (tier1 + tier2 + tier3 + disclosure + chips).
    const colorFieldset = within(dialog).getByRole("group", { name: "Color" });
    const pickerButtons = within(colorFieldset).getAllByRole("button");
    expect(pickerButtons.length).toBeGreaterThan(0);
    for (const button of pickerButtons) {
      expect(button.classList.contains("min-h-11")).toBe(true);
    }

    expect(dialog.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);
    await expectNoA11yViolations(document.body);
  });

  it("passes axe-core with the Outside-palette guide line and suggestion chip rendered for an off-palette current color (#228/#20)", async () => {
    const offPaletteItem = makeChinosItem({
      title: "Terracotta Chinos",
      colorName: "Terracotta",
      colorHex: "#B8654A",
    });
    const palette = resolvePalette("mid-cool", "balanced");
    render(
      createElement(
        "main",
        null,
        createElement(ItemDetailSheet, {
          open: true,
          onOpenChange: vi.fn(),
          item: offPaletteItem,
          activePalette: palette,
          wardrobeTrack: "menswear",
          onSaveNew: vi.fn(),
          onUpdateItem: vi.fn(),
          onSetStatus: vi.fn(),
          onDeleteItem: vi.fn(),
        }),
      ),
    );
    const dialog = screen.getByRole("dialog");

    // The #20 guide disclosure renders before the audit: a quiet
    // intentional-exception line, never a warning nag.
    expect(
      within(dialog).getByText(
        (_content, element) =>
          element?.tagName === "P" &&
          (element.textContent ?? "").startsWith(
            "Palette: Outside Classic Cool — intentional exception.",
          ),
      ),
    ).toBeTruthy();
    // The advisory chip slot renders the single closest-swatch suggestion.
    const useSuggestionButton = within(dialog).getByRole("button", {
      name: /^Use /,
    });
    expect(useSuggestionButton.classList.contains("min-h-11")).toBe(true);
    expect(
      within(dialog).getByText(
        /Suggested in Classic Cool:|Closest in Classic Cool:/,
      ),
    ).toBeTruthy();

    const colorTiers = resolvePickerColorTiers(
      offPaletteItem.garmentType,
      "menswear",
      palette,
    );
    await openPickerWithMoreColors(colorTiers);

    expect(dialog.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);
    await expectNoA11yViolations(document.body);
  });

  it("passes axe-core with the common→canonical fallback chip rendered for a common-tier current color (#228)", async () => {
    // Taupe chinos on Light Cool resolve retailTier "common", so the
    // Easier-to-find chip renders before the audit (#27 setup-state rule).
    const commonTierItem = makeChinosItem({
      title: "Taupe Chinos",
      colorName: "Taupe",
      colorHex: SWATCH_CATALOG.taupe.hex,
    });
    const { dialog, colorTiers } = renderEditChinosSheet(commonTierItem);

    expect(within(dialog).getByText(/Easier to find in stores:/)).toBeTruthy();
    const useFallbackButton = within(dialog).getByRole("button", {
      name: /^Use /,
    });
    expect(useFallbackButton.classList.contains("min-h-11")).toBe(true);
    // The common-tier draft is in-palette: no Outside line competes.
    expect(within(dialog).queryByText(/— intentional exception\./)).toBeNull();

    await openPickerWithMoreColors(colorTiers);

    expect(dialog.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);
    await expectNoA11yViolations(document.body);
  });

  it("passes axe-core with the accepted-stand-in provenance copy rendered for an item with colorFallbackFrom (#228)", async () => {
    // A validated recorded fallback (Taupe → Stone chinos on Light Cool):
    // the item reads in-palette with the Retail stand-in guide copy, and no
    // remediation chip competes.
    const standInItem = makeChinosItem({
      title: "Stone Chinos",
      colorName: "Stone",
      colorHex: SWATCH_CATALOG.stone.hex,
      colorFallbackFrom: "Taupe",
    });
    const { dialog, colorTiers } = renderEditChinosSheet(standInItem);

    expect(
      within(dialog).getByText(/Light Cool · Retail stand-in for Taupe/),
    ).toBeTruthy();
    expect(
      within(dialog).getByText(
        (_content, element) =>
          element?.tagName === "P" &&
          (element.textContent ?? "").startsWith("Retail stand-in: For Taupe"),
      ),
    ).toBeTruthy();
    expect(within(dialog).queryByText(/— intentional exception\./)).toBeNull();
    expect(within(dialog).queryByRole("button", { name: /^Use / })).toBeNull();

    await openPickerWithMoreColors(colorTiers);

    expect(dialog.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);
    await expectNoA11yViolations(document.body);
  });

  it("traverses the tiered picker by keyboard focus order: Change → tier1 tiles → tier2 tiles → disclosure toggle (#220)", () => {
    const { dialog, colorTiers } = renderEditChinosSheet(CANONICAL_CHINOS);

    // Neutral state: the picker is closed, so the first Tab past the form
    // controls reaches Change — no tile or disclosure control precedes it.
    expect(screen.queryByRole("button", { name: "More colors" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Charcoal" })).toBeNull();
    const changeButton = screen.getByRole("button", { name: "Change" });
    expect(changeButton.classList.contains("min-h-11")).toBe(true);

    // Opens: activation reveals the tier sections in traversal order.
    fireEvent.click(changeButton);

    // Traversal order (jsdom can't move focus on Tab): the walk follows the
    // tabbable order a real browser traverses — getFocusableOrder drops
    // tabIndex={-1} tiles, unlike getAllByRole DOM order.
    const expectedSequence = [
      ...colorTiers.palette.map((entry) => entry.swatch.name),
      ...colorTiers.retailStandIns.map((entry) => entry.swatch.name),
      "More colors",
    ];
    const tabbable = getFocusableOrder(dialog);
    let cursor = tabbable.indexOf(changeButton);
    expect(cursor).toBeGreaterThan(-1);
    for (const expectedName of expectedSequence) {
      cursor += 1;
      const focused = tabbable[cursor];
      if (!focused) {
        throw new Error(`Expected a tabbable element for "${expectedName}"`);
      }
      focused.focus();
      expect(document.activeElement).toBe(focused);
      // textContent carries visually-hidden in-tile copy; the accessible
      // name is the traversal contract.
      expect(within(dialog).getByRole("button", { name: expectedName })).toBe(
        focused,
      );
      if (expectedName === "More colors") {
        expect(focused.getAttribute("aria-expanded")).toBe("false");
      } else {
        expect(focused.getAttribute("aria-pressed")).not.toBeNull();
      }
    }
    // Collapsed tier-3 tiles stay out of the traversal.
    const firstOutsideName = colorTiers.outsidePalette[0]?.swatch.name;
    if (!firstOutsideName) {
      throw new Error("Expected a tier-3 outside-palette swatch");
    }
    expect(screen.queryByRole("button", { name: firstOutsideName })).toBeNull();
    const focusableNames = getFocusableOrder(dialog).map(
      (element) => element.textContent?.trim() ?? "",
    );
    expect(focusableNames).not.toContain(firstOutsideName);
  });

  it("expands the tier-3 disclosure with Enter on the toggle from a neutral state (#220)", () => {
    renderEditChinosSheet(CANONICAL_CHINOS);
    fireEvent.click(screen.getByRole("button", { name: "Change" }));

    const moreColorsToggle = screen.getByRole("button", {
      name: "More colors",
    });
    expect(moreColorsToggle.getAttribute("aria-expanded")).toBe("false");
    // Native button: Enter/Space activation is the browser's own behavior.
    expect(moreColorsToggle.tagName).toBe("BUTTON");
    expect(moreColorsToggle.getAttribute("type")).toBe("button");

    activateWithKeyboard(moreColorsToggle, "Enter");
    expect(moreColorsToggle.getAttribute("aria-expanded")).toBe("true");
    const panelId = moreColorsToggle.getAttribute("aria-controls");
    const panel = panelId ? document.getElementById(panelId) : null;
    expect(panel).not.toBeNull();
    expect(
      panel ? within(panel).queryAllByRole("button").length : 0,
    ).toBeGreaterThan(0);
  });

  it("expands the tier-3 disclosure with Space on the toggle from a neutral state (#220)", () => {
    renderEditChinosSheet(CANONICAL_CHINOS);
    fireEvent.click(screen.getByRole("button", { name: "Change" }));

    const moreColorsToggle = screen.getByRole("button", {
      name: "More colors",
    });
    expect(moreColorsToggle.getAttribute("aria-expanded")).toBe("false");

    activateWithKeyboard(moreColorsToggle, " ");
    expect(moreColorsToggle.getAttribute("aria-expanded")).toBe("true");
    const panelId = moreColorsToggle.getAttribute("aria-controls");
    expect(panelId ? document.getElementById(panelId) : null).not.toBeNull();
  });

  it("activateWithKeyboard never dispatches the default click for a cancelled event, and tabIndex={-1} stays out of traversal (#220 review)", () => {
    // A blocked keyboard activation must not pass these pins through the
    // helper's synthesized click.
    function renderButton(handlers: {
      onKeyDown?: (event: ReactKeyboardEvent) => void;
      onKeyUp?: (event: ReactKeyboardEvent) => void;
      tabIndex?: number;
    }): { button: HTMLButtonElement; getClicks: () => number } {
      let clicks = 0;
      cleanup();
      const { getByRole } = render(
        createElement("button", {
          type: "button",
          ...handlers,
          onClick: () => {
            clicks += 1;
          },
        }),
      );
      return {
        button: getByRole("button") as HTMLButtonElement,
        getClicks: () => clicks,
      };
    }

    const preventDefault = (event: ReactKeyboardEvent) =>
      event.preventDefault();

    const enterDefault = renderButton({});
    activateWithKeyboard(enterDefault.button, "Enter");
    expect(enterDefault.getClicks()).toBe(1);

    const enterCancelled = renderButton({ onKeyDown: preventDefault });
    activateWithKeyboard(enterCancelled.button, "Enter");
    expect(enterCancelled.getClicks()).toBe(0);

    const spaceDefault = renderButton({});
    activateWithKeyboard(spaceDefault.button, " ");
    expect(spaceDefault.getClicks()).toBe(1);

    const spaceKeydownCancelled = renderButton({ onKeyDown: preventDefault });
    activateWithKeyboard(spaceKeydownCancelled.button, " ");
    expect(spaceKeydownCancelled.getClicks()).toBe(0);

    const spaceKeyupCancelled = renderButton({ onKeyUp: preventDefault });
    activateWithKeyboard(spaceKeyupCancelled.button, " ");
    expect(spaceKeyupCancelled.getClicks()).toBe(0);

    // Negative-tabindex controls remain programmatically focusable but are
    // excluded from sequential navigation — traversal must not select them.
    const skippedButton = renderButton({ tabIndex: -1 });
    expect(getFocusableOrder(document.body)).not.toContain(
      skippedButton.button,
    );
  });

  it("picks a tier-3 tile with Enter from the expanded disclosure state (#220)", () => {
    // Add mode keeps the picker open after a pick, so the aria-pressed
    // update is observable on the tile itself.
    render(
      createElement(
        "main",
        null,
        createElement(ItemDetailSheet, {
          open: true,
          onOpenChange: vi.fn(),
          item: null,
          activePalette: LIGHT_COOL_PALETTE,
          wardrobeTrack: "menswear",
          onSaveNew: vi.fn(),
          onUpdateItem: vi.fn(),
          onSetStatus: vi.fn(),
          onDeleteItem: vi.fn(),
        }),
      ),
    );

    // Add-mode neutral state: the picker renders open with the disclosure
    // collapsed — expand it with Enter so the tier-3 tiles exist.
    const moreColorsToggle = screen.getByRole("button", {
      name: "More colors",
    });
    expect(moreColorsToggle.getAttribute("aria-expanded")).toBe("false");
    activateWithKeyboard(moreColorsToggle, "Enter");
    expect(moreColorsToggle.getAttribute("aria-expanded")).toBe("true");

    const panelId = moreColorsToggle.getAttribute("aria-controls");
    const panel = panelId ? document.getElementById(panelId) : null;
    if (!panel) {
      throw new Error("Expected the expanded tier-3 region in DOM");
    }
    const tier3Tiles = within(panel).getAllByRole("button");
    expect(tier3Tiles.length).toBeGreaterThan(1);
    const targetTile = tier3Tiles.find(
      (tile) => tile.getAttribute("aria-pressed") === "false",
    );
    if (!targetTile) {
      throw new Error("Expected an unpressed tier-3 tile");
    }
    expect(targetTile.tagName).toBe("BUTTON");

    activateWithKeyboard(targetTile, "Enter");
    expect(targetTile.getAttribute("aria-pressed")).toBe("true");
    const untouchedTile = tier3Tiles.find(
      (tile) =>
        tile !== targetTile && tile.getAttribute("aria-pressed") === "false",
    );
    expect(untouchedTile?.getAttribute("aria-pressed")).toBe("false");
  });

  it("passes axe-core in ReferenceView with Palette Guide expanded, tuning dials exercised, and Re-seed AlertDialog open", async () => {
    const defaultState = createDefaultState("mid-cool");
    const categorySizes: CategorySizes = {
      "Base Tops": 'L · 22.5" pit-to-pit',
      Bottoms: '32×30, L · 11" rise',
      "Dresses & One-Pieces": "S / 4–6",
      "Layers & Outerwear": "L, 44R",
      Shoes: "10.5D",
    };
    const initialState: AppState = {
      ...defaultState,
      seeded: true,
      items: seedWardrobeItems(),
      profile: {
        ...defaultState.profile,
        categorySizes,
      },
    };

    const { container } = render(
      createElement(StatefulReferenceHarness, { initialState }),
    );

    expect(
      screen.getByRole("heading", { name: "Use with care", level: 3 }),
    ).toBeTruthy();
    expect(
      screen.getByText("Stark Optic White (matte weaves/layering)"),
    ).toBeTruthy();
    expect(screen.getByText("Jet Black (formalwear only)")).toBeTruthy();
    expect(container.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);
    await expectNoA11yViolations(container);

    fireEvent.click(
      screen.getByRole("button", { name: /Not sure\? Find your palette/i }),
    );

    for (const [groupName, expectedCount] of [
      ["How much color", 3],
      ["Color boldness", 4],
      ["How colors mix", 3],
    ] as const) {
      const dialGroup = screen.getByRole("group", { name: groupName });
      const dialButtons = within(dialGroup).getAllByRole("button");
      expect(dialButtons).toHaveLength(expectedCount);
      for (const button of dialButtons) {
        expect(button.classList.contains("min-h-11")).toBe(true);
      }
    }

    const boldnessGroup = screen.getByRole("group", {
      name: "Color boldness",
    });
    const styleGroup = screen.getByRole("group", { name: "How colors mix" });
    const statementPopBtn = within(boldnessGroup).getByRole("button", {
      name: /Bright pop/i,
    });
    const tonalBtn = within(styleGroup).getByRole("button", {
      name: /^Same color family\b/i,
    });
    fireEvent.click(statementPopBtn);
    fireEvent.click(tonalBtn);
    expect(statementPopBtn.getAttribute("aria-pressed")).toBe("true");
    expect(tonalBtn.getAttribute("aria-pressed")).toBe("true");
    expect(container.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);

    const trackGroup = screen.getByRole("group", { name: "Starting wardrobe" });
    expect(within(trackGroup).getAllByRole("button")).toHaveLength(3);
    for (const trackLabel of ["Menswear", "Womenswear", "Gender-Neutral"]) {
      const button = within(trackGroup).getByRole("button", {
        name: new RegExp(`^${trackLabel}`, "i"),
      });
      expect(button.classList.contains("min-h-11")).toBe(true);
    }
    const womenswearTrackButton = within(trackGroup).getByRole("button", {
      name: /^Womenswear/i,
    });
    fireEvent.click(womenswearTrackButton);
    expect(womenswearTrackButton.getAttribute("aria-pressed")).toBe("true");
    expect(container.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);

    for (const category of SIZABLE_CATEGORIES) {
      const input = screen.getByRole("textbox", {
        name: category,
      }) as HTMLInputElement;
      expect(input.tagName).toBe("INPUT");
      expect(input.className).toContain("min-h-11");
      expect(input.value).toBe(categorySizes[category]);
    }

    for (const label of ["Sizing Notes", "Personal Style Rules"]) {
      const textarea = screen.getByRole("textbox", { name: label });
      const describedBy = textarea.getAttribute("aria-describedby");
      expect(describedBy).toBeTruthy();
      expect(
        describedBy ? document.getElementById(describedBy) : null,
      ).toBeTruthy();
    }

    // Issue #109 shipped socks as quantity-bearing Accessories groups, not a
    // "Socks & Hosiery" sizing textarea (spec-as-hypothesis; pinned to
    // observed output per brain.md #85). Sock quantities live on the
    // WardrobeView sock cards' pair steppers, audited in the App shell test.
    expect(
      screen.queryByRole("textbox", { name: "Socks & Hosiery" }),
    ).toBeNull();

    const searchRegion = screen.getByRole("region", { name: "Item Search" });
    const searchButtons = within(searchRegion).getAllByRole("button");
    expect(searchButtons).toHaveLength(3);
    for (const engineLabel of ["DuckDuckGo", "Google", "Amazon"]) {
      const button = within(searchRegion).getByRole("button", {
        name: engineLabel,
      });
      expect(button.classList.contains("min-h-11")).toBe(true);
    }
    const googleSearchButton = within(searchRegion).getByRole("button", {
      name: "Google",
    });
    fireEvent.click(googleSearchButton);
    expect(googleSearchButton.getAttribute("aria-pressed")).toBe("true");
    expect(container.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);

    await expectNoA11yViolations(document.body);

    fireEvent.click(
      screen.getByRole("button", { name: /Re-seed starter capsule/i }),
    );
    // Issue #109: the seeded sock groups carry owned pairs, so the
    // acknowledgment names them — assert the checkbox renders (the
    // protected/conditional control) before the axe run.
    const reseedAck = screen.getByRole("checkbox", {
      name: /sock group/i,
    }) as HTMLInputElement;
    expect(reseedAck.checked).toBe(false);
    await expectNoA11yViolations(document.body);
  });

  it("audits conditional Use with care guidance in ReferenceView across mid-cool and crisp-cool", async () => {
    const defaultState = createDefaultState("mid-cool");
    const initialState: AppState = {
      ...defaultState,
      seeded: true,
      items: seedWardrobeItems(),
    };

    const { container } = render(
      createElement(StatefulReferenceHarness, { initialState }),
    );

    expect(
      screen.getByRole("heading", { name: "Use with care", level: 3 }),
    ).toBeTruthy();
    expect(
      screen.getByText("Stark Optic White (matte weaves/layering)"),
    ).toBeTruthy();
    expect(screen.getByText("Jet Black (formalwear only)")).toBeTruthy();
    expect(container.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);
    await expectNoA11yViolations(container);

    fireEvent.click(screen.getByRole("button", { name: /^Crisp Cool\b/i }));
    expect(screen.queryByText(/Use with care/i)).toBeNull();
    expect(container.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);
    await expectNoA11yViolations(container);
  });

  it("passes axe-core on the Profile Drive storage section across connected, open-dialog, and remote-ahead states", async () => {
    const defaultState = createDefaultState("mid-cool");
    const state = {
      ...defaultState,
      seeded: true,
      items: seedWardrobeItems(),
    };
    const baseProps = {
      state,
      onUpdateProfile: vi.fn(),
      onResetAndReseed: vi.fn(),
      onSyncRoutine: vi.fn(),
      onExportJson: () => "{}",
      onImportJson: () => ({ ok: true as const, state }),
    };

    const { rerender } = render(
      createElement(
        "main",
        null,
        createElement(ReferenceView, {
          ...baseProps,
          storageSync: createStorageSyncController({
            syncStatus: "local-ahead",
            localDirty: true,
          }),
        }),
      ),
    );

    await expectNoA11yViolations(document.body);

    fireEvent.click(screen.getByRole("button", { name: "Open from Drive" }));
    await expectNoA11yViolations(document.body);

    const ackCheckbox = screen.getByRole("checkbox", {
      name: /opening replaces the wardrobe/i,
    }) as HTMLInputElement;
    expect(ackCheckbox.checked).toBe(false);

    const fileButton = screen.getByRole("button", {
      name: /Lesswear wardrobe\.json/,
    }) as HTMLButtonElement;
    expect(fileButton.className).toContain("min-h-11");
    expect(fileButton.disabled).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "Close" }));

    rerender(
      createElement(
        "main",
        null,
        createElement(ReferenceView, {
          ...baseProps,
          storageSync: createStorageSyncController({
            syncStatus: "remote-ahead",
          }),
        }),
      ),
    );

    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(screen.getByText(/merge both copies/i)).toBeTruthy();
    await expectNoA11yViolations(document.body);
  });

  it("passes axe-core in ReferenceView with expanded off-palette disclosure, interactive item rows, and bulk Need re-color AlertDialog", async () => {
    const defaultState = createDefaultState("mid-warm");
    const state: AppState = {
      ...defaultState,
      seeded: true,
      items: seedWardrobeItems(),
    };

    const { container } = render(
      createElement(
        "main",
        null,
        createElement(ReferenceView, {
          state,
          onUpdateProfile: vi.fn(),
          onResetAndReseed: vi.fn(),
          onSyncRoutine: vi.fn(),
          onExportJson: () => "{}",
          onImportJson: () => ({ ok: true as const, state }),
          onSelectItem: vi.fn(),
          onRecolorItems: vi.fn(),
          onMarkColorEdited: vi.fn(),
        }),
      ),
    );

    const disclosureToggle = screen.getByRole("button", {
      name: /items? outside Warm Earth/i,
    });
    expect(disclosureToggle.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(disclosureToggle);
    expect(disclosureToggle.getAttribute("aria-expanded")).toBe("true");
    expect(container.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);

    // axe-core's scrollable-region-focusable rule needs layout (scrollHeight >
    // clientHeight), which jsdom lacks, so the contract is pinned structurally
    // (#113): every scroll region in the expanded disclosure must be
    // keyboard-focusable.
    const panelId = disclosureToggle.getAttribute("aria-controls");
    const panel = panelId ? document.getElementById(panelId) : null;
    expect(panel).not.toBeNull();
    if (!panel) {
      throw new Error("Expected off-palette panel in DOM");
    }
    const scrollRegions = panel.querySelectorAll('[class*="overflow-y-auto"]');
    expect(scrollRegions.length).toBeGreaterThan(0);
    for (const region of scrollRegions) {
      expect(region.getAttribute("tabindex")).toBe("0");
    }
    const itemList = within(panel).getByRole("list");
    expect(itemList.getAttribute("aria-label")).toMatch(/outside Warm Earth/i);
    expect(itemList.className).toContain("focus-visible:ring-ink");

    // Keep affordances render alongside the main row buttons (#112): they
    // must be reachable by accessible name and keep the 44px touch target.
    const keepButtons = within(panel).getAllByRole("button", {
      name: /Keep .* as-is/,
    });
    expect(keepButtons.length).toBeGreaterThan(0);
    for (const keepButton of keepButtons) {
      expect(keepButton.className).toContain("min-h-11");
    }

    // Issue #110 unified disclosure anatomy: every row card carries a main
    // region button plus trailing shrink-0 sibling buttons, derived from the
    // same lib seams the component plans with.
    const tuning = resolvePaletteTuning(state.profile);
    const activePalette = resolvePalette(
      state.profile.activePaletteId,
      tuning.colorAppetite,
      { vibrancy: tuning.vibrancy, harmony: tuning.harmony },
    );
    const offPaletteRows = findOffPaletteItems(state.items, activePalette);
    const recolorPlan = planNeedRecolor(state.items, activePalette, {
      colorAppetite: tuning.colorAppetite,
      tuning: { vibrancy: tuning.vibrancy, harmony: tuning.harmony },
      wardrobeTrack: state.profile.wardrobeTrack ?? DEFAULT_WARDROBE_TRACK,
    });
    const planItemIds = new Set(recolorPlan.map((change) => change.item.id));

    const itemRows = within(itemList).getAllByRole("listitem");
    expect(itemRows).toHaveLength(offPaletteRows.length);
    for (const [index, item] of offPaletteRows.entries()) {
      const row = itemRows[index];
      if (!row) {
        throw new Error(`Expected off-palette row for ${item.title}`);
      }
      const [mainButton] = within(row).getAllByRole("button");
      if (!mainButton) {
        throw new Error(`Expected a main row button for ${item.title}`);
      }
      // Accessible name (not textContent): the illustration tile is
      // aria-hidden and its SVG title text must not leak into the name.
      const mainButtonByName = within(row).getByRole("button", {
        name: new RegExp(
          `^${item.title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`,
        ),
      });
      expect(mainButtonByName).toBe(mainButton);
      expect(mainButton.className).toContain("min-h-11");
      const rowKeepButtons = within(row).getAllByRole("button", {
        name: `Keep ${item.title} as-is`,
      });
      expect(rowKeepButtons).toHaveLength(1);
      expect(rowKeepButtons[0]?.className).toContain("min-h-11");
      if (!planItemIds.has(item.id)) {
        // Non-plan rows (the fixture's Owned/Upgrade pieces and its sock
        // groups) never render an Update affordance.
        const updateButtons = within(row).queryAllByRole("button", {
          name: /^Update /,
        });
        expect(updateButtons).toHaveLength(0);
      }
    }
    for (const change of recolorPlan) {
      const updateButton = within(itemList).getByRole("button", {
        name: `Update color: ${change.item.title} to ${change.targetSwatch.name}`,
      });
      expect(updateButton.className).toContain("min-h-11");
    }

    // The off-palette list drops its responsive second column (#110) and
    // stays single-column at every viewport width.
    expect(itemList.className).toContain("grid-cols-1");
    expect(itemList.className).not.toContain("sm:grid-cols-2");

    // The bulk trigger sits below the list in DOM order (#110), gated at plan
    // length >= 2 — this fixture plans 31 unbought Need pieces, so it
    // survives the new gate.
    expect(recolorPlan.length).toBeGreaterThanOrEqual(2);
    const bulkTrigger = screen.getByRole("button", {
      name: /Update \d+ unbought Need/i,
    });
    expect(
      itemList.compareDocumentPosition(bulkTrigger) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).not.toBe(0);

    await expectNoA11yViolations(container);

    const recolorTrigger = screen.getByRole("button", {
      name: /Update \d+ unbought Need/i,
    });
    fireEvent.click(recolorTrigger);
    expect(screen.getByRole("alertdialog")).toBeTruthy();
    expect(document.body.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);
    await expectNoA11yViolations(document.body);
  });

  it("passes axe-core in ReferenceView with the expanded sync-breakdown disclosure for pending routine changes", async () => {
    const defaultState = createDefaultState("mid-warm");
    const initialRoutine = {
      coverage: {
        lounge: "3-5-days",
        everyday: "3-5-days",
        "smart-casual": "1-2-days",
        "business-casual": "never",
        formal: "never",
      },
      climate: "four-season",
    } as const;
    const pendingRoutine = {
      ...initialRoutine,
      coverage: {
        ...initialRoutine.coverage,
        "business-casual": "3-5-days" as const,
      },
    };
    const state: AppState = {
      ...defaultState,
      seeded: true,
      items: buildSeededCloset("mid-warm", initialRoutine),
      profile: {
        ...defaultState.profile,
        starterRoutine: pendingRoutine,
      },
    };

    const { container } = render(
      createElement(
        "main",
        null,
        createElement(ReferenceView, {
          state,
          onUpdateProfile: vi.fn(),
          onResetAndReseed: vi.fn(),
          onSyncRoutine: vi.fn(),
          onExportJson: () => "{}",
          onImportJson: () => ({ ok: true as const, state }),
          onSelectItem: vi.fn(),
          onRecolorItems: vi.fn(),
        }),
      ),
    );

    const disclosureToggle = screen.getByRole("button", {
      name: /See the exact pieces/i,
    });
    expect(disclosureToggle.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(disclosureToggle);
    expect(disclosureToggle.getAttribute("aria-expanded")).toBe("true");
    expect(container.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);

    await expectNoA11yViolations(container);
  });

  it("passes axe-core on the Profile seed-drift disclosure expanded with rows, Keep/Update controls, and bulk AlertDialog", async () => {
    const defaultState = createDefaultState("light-cool");
    const palette = resolvePalette("light-cool", "rich");
    const swatchByName = new Map(
      palette.swatches.map((swatch) => [swatch.name, swatch] as const),
    );
    const hexFor = (colorName: string) => {
      const swatch = swatchByName.get(colorName);
      if (!swatch) {
        throw new Error(`Unknown test swatch: ${colorName}`);
      }
      return swatch.hex;
    };
    const recolorsById: Record<string, string> = {
      "starter-light-cool-base-tops-crewneck-tee-4": "Pine Green",
      "starter-light-cool-base-tops-short-sleeve-shirt-2": "Dusty Blue",
      "starter-light-cool-base-tops-flannel-2": "Powder Pink",
      "starter-light-cool-base-tops-polo": "Powder Pink",
      "starter-light-cool-layers-sweater": "Powder Pink",
      "starter-light-cool-layers-overshirt": "Slate Blue",
      "starter-light-cool-layers-jacket": "Sage",
      "starter-light-cool-accessories-watch": "Light Gray",
      "starter-light-cool-bottoms-lounge-shorts": "Charcoal",
    };
    const state: AppState = {
      ...defaultState,
      seeded: true,
      items: buildSeededCloset(
        "light-cool",
        DEFAULT_STARTER_ROUTINE,
        "rich",
        undefined,
        DEFAULT_WARDROBE_TRACK,
      ).map((item) => {
        const nextColorName = recolorsById[item.id];
        if (!nextColorName) {
          return item;
        }
        return {
          ...item,
          colorName: nextColorName,
          colorHex: hexFor(nextColorName),
        };
      }),
      profile: {
        ...defaultState.profile,
        colorAppetite: "rich",
      },
    };

    const { container } = render(
      createElement(
        "main",
        null,
        createElement(ReferenceView, {
          state,
          onUpdateProfile: vi.fn(),
          onResetAndReseed: vi.fn(),
          onSyncRoutine: vi.fn(),
          onExportJson: () => "{}",
          onImportJson: () => ({ ok: true as const, state }),
          onSelectItem: vi.fn(),
          onRecolorItems: vi.fn(),
          onMarkColorEdited: vi.fn(),
        }),
      ),
    );

    const disclosureToggle = screen.getByRole("button", {
      name: /pieces? match(?:es)? an earlier capsule version/i,
    });
    expect(disclosureToggle.getAttribute("aria-expanded")).toBe("false");
    expect(disclosureToggle.classList.contains("min-h-11")).toBe(true);
    fireEvent.click(disclosureToggle);
    expect(disclosureToggle.getAttribute("aria-expanded")).toBe("true");
    expect(container.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);

    const panelId = disclosureToggle.getAttribute("aria-controls");
    const panel = panelId ? document.getElementById(panelId) : null;
    if (!panel) {
      throw new Error("Expected seed-drift panel in DOM");
    }
    for (const button of within(panel).getAllByRole("button")) {
      expect(button.classList.contains("min-h-11")).toBe(true);
    }

    // Issue #110 unified disclosure anatomy: the drift list gains the capped,
    // labeled, single-column scroll contract shared with the off-palette
    // list.
    const itemList = within(panel).getByRole("list", {
      name: "Pieces matching an earlier capsule version",
    });
    expect(itemList.getAttribute("tabindex")).toBe("0");
    expect(itemList.className).toContain("max-h-96");
    expect(itemList.className).toContain("grid-cols-1");
    expect(itemList.className).not.toContain("sm:grid-cols-2");

    // Panel intro (#110): both Select and Keep handlers are wired, so the
    // full three-sentence variant applies.
    const intro = within(panel).getByText(
      "The starter capsule for Light Cool was updated after some of these pieces were added. Select any piece to review it, or Update color to apply the suggestion. Keep a piece to leave it as-is. Kept pieces leave this list.",
    );
    expect(intro.tagName).toBe("P");

    // Rows derive from the same lib seam the component plans with: 9
    // actionable suggestions in this fixture, all rendered with the unified
    // row anatomy.
    const tuning = resolvePaletteTuning(state.profile);
    const driftPlan = planSeedDrift({
      items: state.items,
      paletteId: "light-cool",
      routine: state.profile.starterRoutine ?? DEFAULT_STARTER_ROUTINE,
      colorAppetite: tuning.colorAppetite,
      tuning: { vibrancy: tuning.vibrancy, harmony: tuning.harmony },
      track: state.profile.wardrobeTrack ?? DEFAULT_WARDROBE_TRACK,
    });
    const driftRows = within(itemList).getAllByRole("listitem");
    expect(driftRows).toHaveLength(driftPlan.suggestions.length);
    const actionableDriftRows = driftPlan.suggestions.filter(
      (suggestion) => !suggestion.informational,
    );
    expect(actionableDriftRows).toHaveLength(9);
    const driftRowFor = (title: string) => {
      const row = driftRows.find((candidate) =>
        (candidate.textContent ?? "").includes(title),
      );
      if (!row) {
        throw new Error(`Expected drift row for ${title}`);
      }
      return row;
    };
    for (const suggestion of driftPlan.suggestions) {
      const row = driftRowFor(suggestion.item.title);
      const [mainButton] = within(row).getAllByRole("button");
      if (!mainButton) {
        throw new Error(
          `Expected a main row button for ${suggestion.item.title}`,
        );
      }
      // Accessible name (not textContent): the illustration tile is
      // aria-hidden and its SVG title text must not leak into the name.
      const mainButtonByName = within(row).getByRole("button", {
        name: new RegExp(
          `^${suggestion.item.title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`,
        ),
      });
      expect(mainButtonByName).toBe(mainButton);
      expect(mainButton.className).toContain("min-h-11");
      const keepButton = within(row).getByRole("button", {
        name: `Keep ${suggestion.item.title} as-is`,
      });
      expect(keepButton.className).toContain("min-h-11");
      if (suggestion.informational) {
        expect(
          within(row).queryByRole("button", { name: /^Update / }),
        ).toBeNull();
        expect(row.textContent ?? "").toContain(
          `Kept as-is. The current version would seed ${suggestion.toSwatch.name}.`,
        );
      } else {
        const updateButton = within(row).getByRole("button", {
          name: `Update color: ${suggestion.item.title} to ${suggestion.toSwatch.name}`,
        });
        expect(updateButton.className).toContain("min-h-11");
      }
    }

    await expectNoA11yViolations(container);

    fireEvent.click(
      within(panel).getByRole("button", {
        name: /Update \d+ suggested colors/i,
      }),
    );
    expect(screen.getByRole("alertdialog")).toBeTruthy();
    expect(document.body.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);
    await expectNoA11yViolations(document.body);
  });

  it("passes axe-core with BOTH disclosures expanded simultaneously (#110)", async () => {
    const defaultState = createDefaultState("light-cool");
    const palette = resolvePalette("light-cool", "rich");
    const swatchByName = new Map(
      palette.swatches.map((swatch) => [swatch.name, swatch] as const),
    );
    const hexFor = (colorName: string) => {
      const swatch = swatchByName.get(colorName);
      if (!swatch) {
        throw new Error(`Unknown test swatch: ${colorName}`);
      }
      return swatch.hex;
    };
    // Same drift-recolor fixture style as the sweep above: the recolors seed
    // the drift plan (with one piece flipped to Owned so the informational
    // caption and Keep-only row variant render too).
    const recolorsById: Record<string, string> = {
      "starter-light-cool-base-tops-crewneck-tee-4": "Pine Green",
      "starter-light-cool-base-tops-short-sleeve-shirt-2": "Dusty Blue",
      "starter-light-cool-base-tops-flannel-2": "Powder Pink",
      "starter-light-cool-base-tops-polo": "Powder Pink",
      "starter-light-cool-layers-sweater": "Powder Pink",
      "starter-light-cool-layers-overshirt": "Slate Blue",
      "starter-light-cool-layers-jacket": "Sage",
      "starter-light-cool-accessories-watch": "Light Gray",
      "starter-light-cool-bottoms-lounge-shorts": "Charcoal",
    };
    // Warm-palette swatches absent from Light Cool's swatch set. Two
    // untouched Need pieces are recolored (not one) because the #110
    // off-palette bulk trigger is gated at plan length >= 2 and this sweep
    // opens that bulk AlertDialog — a single recolor would plan exactly one
    // piece and leave the pinned trigger/dialog assertions unreachable.
    const warmPalette = resolvePalette("light-warm", "rich");
    const lightCoolHexes = new Set(
      palette.swatches.map((swatch) => swatch.hex),
    );
    const warmSwatchOffPalette = (name: string) => {
      const swatch = warmPalette.swatches.find(
        (candidate) => candidate.name === name,
      );
      if (!swatch || lightCoolHexes.has(swatch.hex)) {
        throw new Error(`Expected an off-palette warm swatch: ${name}`);
      }
      return { name: swatch.name, hex: swatch.hex };
    };
    const offPaletteRecolorsById: Record<
      string,
      { name: string; hex: string }
    > = {
      "starter-light-cool-bottoms-jeans": warmSwatchOffPalette("Navy"),
      "starter-light-cool-shoes-boots": warmSwatchOffPalette("Tan"),
    };

    const items: WardrobeItem[] = buildSeededCloset(
      "light-cool",
      DEFAULT_STARTER_ROUTINE,
      "rich",
      undefined,
      DEFAULT_WARDROBE_TRACK,
    )
      .map((item): WardrobeItem => {
        const nextColorName = recolorsById[item.id];
        if (!nextColorName) {
          return item;
        }
        return {
          ...item,
          colorName: nextColorName,
          colorHex: hexFor(nextColorName),
        };
      })
      .map((item): WardrobeItem => {
        // The Owned watch stops being an eligible Need absorber, so the drift
        // plan emits one informational row carrying the Keep-only caption.
        if (item.id === "starter-light-cool-accessories-watch") {
          return { ...item, status: "Owned" };
        }
        const offSwatch = offPaletteRecolorsById[item.id];
        if (!offSwatch) {
          return item;
        }
        return { ...item, colorName: offSwatch.name, colorHex: offSwatch.hex };
      });

    // Both disclosures must render: assert the off-palette membership through
    // the lib seam before anything mounts.
    const offPaletteBeforeRender = findOffPaletteItems(items, palette);
    expect(offPaletteBeforeRender.map((item) => item.id)).toEqual([
      "starter-light-cool-bottoms-jeans",
      "starter-light-cool-shoes-boots",
    ]);

    const state: AppState = {
      ...defaultState,
      seeded: true,
      items,
      profile: {
        ...defaultState.profile,
        colorAppetite: "rich",
      },
    };

    const { container } = render(
      createElement(
        "main",
        null,
        createElement(ReferenceView, {
          state,
          onUpdateProfile: vi.fn(),
          onResetAndReseed: vi.fn(),
          onSyncRoutine: vi.fn(),
          onExportJson: () => "{}",
          onImportJson: () => ({ ok: true as const, state }),
          onSelectItem: vi.fn(),
          onRecolorItems: vi.fn(),
          onMarkColorEdited: vi.fn(),
        }),
      ),
    );

    const offPaletteToggle = screen.getByRole("button", {
      name: /items? outside Light Cool/i,
    });
    const driftToggle = screen.getByRole("button", {
      name: /pieces? match(?:es)? an earlier capsule version/i,
    });
    fireEvent.click(offPaletteToggle);
    fireEvent.click(driftToggle);
    expect(offPaletteToggle.getAttribute("aria-expanded")).toBe("true");
    expect(driftToggle.getAttribute("aria-expanded")).toBe("true");

    const offPanelId = offPaletteToggle.getAttribute("aria-controls");
    const offPanel = offPanelId ? document.getElementById(offPanelId) : null;
    const driftPanelId = driftToggle.getAttribute("aria-controls");
    const driftPanel = driftPanelId
      ? document.getElementById(driftPanelId)
      : null;
    if (!offPanel || !driftPanel) {
      throw new Error("Expected both disclosure panels in DOM");
    }

    // Panel intros (#110): both Select and Keep handlers are wired on each
    // panel, so the full variant of each intro applies.
    expect(
      within(offPanel).getByText(
        "Items stay untouched when you switch palettes. Select any piece to re-color it, or Keep a piece to leave its color as-is. Kept pieces leave this list.",
      ).tagName,
    ).toBe("P");
    expect(
      within(driftPanel).getByText(
        "The starter capsule for Light Cool was updated after some of these pieces were added. Select any piece to review it, or Update color to apply the suggestion. Keep a piece to leave it as-is. Kept pieces leave this list.",
      ).tagName,
    ).toBe("P");

    // Both lists share the capped, labeled, single-column scroll contract.
    const offList = within(offPanel).getByRole("list", {
      name: "Items outside Light Cool",
    });
    const driftList = within(driftPanel).getByRole("list", {
      name: "Pieces matching an earlier capsule version",
    });
    for (const list of [offList, driftList]) {
      expect(list.getAttribute("tabindex")).toBe("0");
      expect(list.className).toContain("max-h-96");
      expect(list.className).toContain("grid-cols-1");
      expect(list.className).not.toContain("sm:grid-cols-2");
    }

    // Both bulk triggers sit below their lists in DOM order.
    const tuning = resolvePaletteTuning(state.profile);
    const activePalette = resolvePalette(
      state.profile.activePaletteId,
      tuning.colorAppetite,
      { vibrancy: tuning.vibrancy, harmony: tuning.harmony },
    );
    const recolorPlan = planNeedRecolor(state.items, activePalette, {
      colorAppetite: tuning.colorAppetite,
      tuning: { vibrancy: tuning.vibrancy, harmony: tuning.harmony },
      wardrobeTrack: state.profile.wardrobeTrack ?? DEFAULT_WARDROBE_TRACK,
    });
    expect(recolorPlan.length).toBeGreaterThanOrEqual(2);
    const driftPlan = planSeedDrift({
      items: state.items,
      paletteId: activePalette.id,
      routine: state.profile.starterRoutine ?? DEFAULT_STARTER_ROUTINE,
      colorAppetite: tuning.colorAppetite,
      tuning: { vibrancy: tuning.vibrancy, harmony: tuning.harmony },
      track: state.profile.wardrobeTrack ?? DEFAULT_WARDROBE_TRACK,
    });
    const offBulkTrigger = screen.getByRole("button", {
      name: /Update \d+ unbought Need/i,
    });
    const driftBulkTrigger = within(driftPanel).getByRole("button", {
      name: /Update \d+ suggested colors/i,
    });
    for (const [list, trigger] of [
      [offList, offBulkTrigger],
      [driftList, driftBulkTrigger],
    ] as const) {
      expect(
        list.compareDocumentPosition(trigger) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).not.toBe(0);
    }

    // Unified row anatomy on BOTH panels: main region button + trailing
    // Keep on every row, Update only on lib-derived actionable rows.
    const expectUnifiedRow = (
      row: HTMLElement,
      title: string,
      updateToName: string | undefined,
    ) => {
      const [mainButton] = within(row).getAllByRole("button");
      if (!mainButton) {
        throw new Error(`Expected a main row button for ${title}`);
      }
      // Accessible name (not textContent): the illustration tile is
      // aria-hidden and its SVG title text must not leak into the name.
      const mainButtonByName = within(row).getByRole("button", {
        name: new RegExp(`^${title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`),
      });
      expect(mainButtonByName).toBe(mainButton);
      expect(mainButton.className).toContain("min-h-11");
      const keepButton = within(row).getByRole("button", {
        name: `Keep ${title} as-is`,
      });
      expect(keepButton.className).toContain("min-h-11");
      if (updateToName === undefined) {
        expect(
          within(row).queryByRole("button", { name: /^Update / }),
        ).toBeNull();
        return;
      }
      const updateButton = within(row).getByRole("button", {
        name: `Update color: ${title} to ${updateToName}`,
      });
      expect(updateButton.className).toContain("min-h-11");
    };

    const offItems = findOffPaletteItems(state.items, activePalette);
    const offRows = within(offList).getAllByRole("listitem");
    expect(offRows).toHaveLength(offItems.length);
    for (const [index, item] of offItems.entries()) {
      const row = offRows[index];
      if (!row) {
        throw new Error(`Expected off-palette row for ${item.title}`);
      }
      const targetName = recolorPlan.find(
        (change) => change.item.id === item.id,
      )?.targetSwatch.name;
      expectUnifiedRow(row, item.title, targetName);
    }

    const driftRows = within(driftList).getAllByRole("listitem");
    expect(driftRows).toHaveLength(driftPlan.suggestions.length);
    const driftRowFor = (title: string) => {
      const row = driftRows.find((candidate) =>
        (candidate.textContent ?? "").includes(title),
      );
      if (!row) {
        throw new Error(`Expected drift row for ${title}`);
      }
      return row;
    };
    for (const suggestion of driftPlan.suggestions) {
      const row = driftRowFor(suggestion.item.title);
      expectUnifiedRow(
        row,
        suggestion.item.title,
        suggestion.informational ? undefined : suggestion.toSwatch.name,
      );
      if (suggestion.informational) {
        expect(row.textContent ?? "").toContain(
          `Kept as-is. The current version would seed ${suggestion.toSwatch.name}.`,
        );
      }
    }

    expect(container.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);
    await expectNoA11yViolations(container);

    fireEvent.click(offBulkTrigger);
    expect(screen.getByRole("alertdialog")).toBeTruthy();
    expect(document.body.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);
    await expectNoA11yViolations(document.body);
  });

  it("passes axe-core and touch-target checks in ReferenceView hard-reset AlertDialog", async () => {
    const defaultState = createDefaultState("mid-cool");
    const state: AppState = {
      ...defaultState,
      seeded: true,
      items: seedWardrobeItems(),
    };

    render(
      createElement(
        "main",
        null,
        createElement(ReferenceView, {
          state,
          onUpdateProfile: vi.fn(),
          onResetAndReseed: vi.fn(),
          onResetAllData: vi.fn(),
          onSyncRoutine: vi.fn(),
          onExportJson: () => "{}",
          onImportJson: () => ({ ok: true as const, state }),
        }),
      ),
    );

    const triggerButton = screen.getByRole("button", {
      name: "Reset all data",
    });
    expect(triggerButton.classList.contains("min-h-11")).toBe(true);
    fireEvent.click(triggerButton);

    const dialog = screen.getByRole("alertdialog");
    const backupButton = within(dialog).getByRole("button", {
      name: "Download backup JSON",
    });
    const ackCheckbox = within(dialog).getByRole("checkbox", {
      name: /permanently clears all local Lesswear data/i,
    });
    const ackLabel = ackCheckbox.closest("label");
    const cancelButton = within(dialog).getByRole("button", { name: "Cancel" });
    const confirmButton = within(dialog).getByRole("button", {
      name: "Reset all data",
    });

    expect(backupButton.classList.contains("min-h-11")).toBe(true);
    expect(ackLabel?.classList.contains("min-h-11")).toBe(true);
    expect(cancelButton.classList.contains("min-h-11")).toBe(true);
    expect(confirmButton.classList.contains("min-h-11")).toBe(true);
    expect(document.body.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);

    await expectNoA11yViolations(document.body);
  });

  it("passes axe-core on GarmentContactSheet and contains <main>", async () => {
    const { container } = render(createElement(GarmentContactSheet));
    expect(container.querySelector("main")).toBeTruthy();
    await expectNoA11yViolations(container);
  });

  it("passes axe-core and touch-target checks in ItemDetailSheet for a reduced staple (#191)", async () => {
    const lightCool = resolvePalette("light-cool", "balanced");
    const reducedDressShirt: WardrobeItem = {
      id: "a11y-reduced-dress-shirt",
      title: "White Dress Shirt",
      category: "Base Tops",
      garmentType: "dress-shirt",
      colorName: "White",
      colorHex: "#F2F1ED",
      season: "Year-Round",
      status: "Need",
      notes: "",
    };

    render(
      createElement(
        "main",
        null,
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
      ),
    );

    const dialog = screen.getByRole("dialog");
    expect(
      within(dialog).getByText("Light Cool · Retail stand-in for Soft White"),
    ).toBeTruthy();
    expect(within(dialog).getByText("Shopping guide")).toBeTruthy();
    expect(
      within(dialog)
        .getByRole("button", { name: "Change" })
        .classList.contains("min-h-11"),
    ).toBe(true);
    expect(document.body.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);

    await expectNoA11yViolations(document.body);
  });

  it("passes axe-core, min-h-11, and aria-pressed semantics in ItemDetailSheet for a multi-finish watch with explicit finish (#199)", async () => {
    const activePalette = resolvePalette("mid-cool", "balanced");
    const multiFinishWatch: WardrobeItem = {
      id: "a11y-multi-finish-watch",
      title: "Navy Field Watch",
      category: "Accessories",
      garmentType: "watch",
      colorName: "Navy",
      colorHex: SWATCH_CATALOG.navy.hex,
      season: "Year-Round",
      status: "Need",
      notes: "",
      finish: "textile",
    };

    render(
      createElement(
        "main",
        null,
        createElement(ItemDetailSheet, {
          open: true,
          onOpenChange: () => {},
          item: multiFinishWatch,
          activePalette,
          wardrobeTrack: "menswear",
          onSaveNew: () => {},
          onUpdateItem: () => {},
          onSetStatus: () => {},
          onDeleteItem: () => {},
        }),
      ),
    );

    const dialog = screen.getByRole("dialog");
    const finishGroup = within(dialog).getByRole("group", {
      name: "Material / Finish",
    });
    const expectedFinishes = getMultiFinishOptionsForGarment("watch");
    const finishButtons = within(finishGroup).getAllByRole("button");
    expect(finishButtons).toHaveLength(expectedFinishes.length);

    for (const finish of expectedFinishes) {
      const label = getGarmentFinishLabel("watch", finish);
      const button = within(finishGroup).getByRole("button", { name: label });
      expect(button.classList.contains("min-h-11")).toBe(true);
      expect(button.getAttribute("aria-pressed")).toBe(
        finish === "textile" ? "true" : "false",
      );
    }

    expect(document.body.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);
    await expectNoA11yViolations(document.body);

    const smoothLeatherBtn = within(finishGroup).getByRole("button", {
      name: "Smooth Leather",
    });
    const nylonSportBtn = within(finishGroup).getByRole("button", {
      name: "Nylon & Sport",
    });
    fireEvent.click(smoothLeatherBtn);
    expect(smoothLeatherBtn.getAttribute("aria-pressed")).toBe("true");
    expect(nylonSportBtn.getAttribute("aria-pressed")).toBe("false");
    expect(
      within(dialog).getByText(
        "Everyday, Smart Casual, Business Casual, Formal",
      ),
    ).toBeTruthy();
    expect(document.body.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);
    await expectNoA11yViolations(document.body);
  });

  it("passes axe-core for the Color match boundaries strip in ItemDetailSheet (#214)", async () => {
    const lightCool = resolvePalette("light-cool", "balanced");
    const dustyBlueItem: WardrobeItem = {
      id: "a11y-boundary-dusty-blue",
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
      createElement(
        "main",
        null,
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
      ),
    );

    const dialog = screen.getByRole("dialog");
    const dustyGroup = within(dialog).getByRole("group", {
      name: "Color match boundaries",
    });
    expect(dustyGroup.querySelectorAll("svg")).toHaveLength(0);
    expect(within(dustyGroup).getByText("In-zone range")).toBeTruthy();
    expect(within(dustyGroup).getByText("Lighter OK")).toBeTruthy();
    expect(within(dustyGroup).getByText("Target")).toBeTruthy();
    expect(within(dustyGroup).getByText("Darker OK")).toBeTruthy();
    expect(within(dustyGroup).getByText("Skip")).toBeTruthy();
    expect(within(dustyGroup).getByText("Too light")).toBeTruthy();
    expect(within(dustyGroup).getByText("Too bright")).toBeTruthy();
    expect(
      within(dialog).getByText(COLOR_BOUNDARY_TOLERANCE_NOTE),
    ).toBeTruthy();
    expect(document.body.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);
    await expectNoA11yViolations(document.body);

    const softWhiteItem: WardrobeItem = {
      ...dustyBlueItem,
      id: "a11y-boundary-soft-white",
      title: "Soft White Sweater",
      category: "Layers & Outerwear",
      garmentType: "sweater",
      colorName: "Soft White",
      colorHex: SWATCH_CATALOG["soft-white"].hex,
      season: "Cold",
    };

    rerender(
      createElement(
        "main",
        null,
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
      ),
    );

    const softWhiteGroup = within(dialog).getByRole("group", {
      name: "Color match boundaries",
    });
    expect(softWhiteGroup.querySelectorAll("svg")).toHaveLength(0);
    expect(within(softWhiteGroup).getByText("In-zone range")).toBeTruthy();
    expect(within(softWhiteGroup).getByText("Too stark")).toBeTruthy();
    expect(within(softWhiteGroup).getByText("Too warm")).toBeTruthy();
    expect(document.body.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);
    await expectNoA11yViolations(document.body);

    const softWhiteShortSleeve: WardrobeItem = {
      ...dustyBlueItem,
      id: "a11y-boundary-soft-white-ss",
      title: "Soft White Short-Sleeve Button-Up",
      garmentType: "short-sleeve-shirt",
      colorName: "Soft White",
      colorHex: SWATCH_CATALOG["soft-white"].hex,
      season: "Warm",
    };

    rerender(
      createElement(
        "main",
        null,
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
      ),
    );

    const cautionGroup = within(dialog).getByRole("group", {
      name: "Color match boundaries",
    });
    expect(cautionGroup.querySelectorAll("svg")).toHaveLength(0);
    expect(within(cautionGroup).getByText("Caution")).toBeTruthy();
    expect(within(cautionGroup).getByText("Stark · matte OK")).toBeTruthy();
    expect(within(cautionGroup).getByText("Skip")).toBeTruthy();
    expect(within(cautionGroup).getByText("Too warm")).toBeTruthy();
    expect(document.body.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);
    await expectNoA11yViolations(document.body);
  });

  it("passes axe-core, min-h-11 targets, and no-tablist checks inside the OnboardingView preview dialog (#220)", async () => {
    render(
      createElement(OnboardingView, {
        initialPaletteId: "mid-cool",
        onLoadStarterCapsule: vi.fn(),
        onStartEmpty: vi.fn(),
      }),
    );

    fireEvent.click(
      screen.getByRole("button", { name: /Explore & preview first/i }),
    );

    const dialog = screen.getByRole("dialog", { name: "Wardrobe preview" });
    expect(
      within(dialog).getByText("Previewing — nothing has been saved yet"),
    ).toBeTruthy();

    // Onboarding mode has nothing saved to compare against: the two-tab
    // tablist is profile-mode-only (#220).
    expect(within(dialog).queryByRole("tablist")).toBeNull();
    expect(within(dialog).queryByRole("tab")).toBeNull();

    // PLP pattern: the settings filter panel is collapsed by default; expand
    // it so the draft-local palette switch below runs in the audited
    // expanded state (brain.md #27).
    const settingsToggle = within(dialog).getByRole("button", {
      name: "Adjust settings",
    });
    expect(settingsToggle.classList.contains("min-h-11")).toBe(true);
    expect(settingsToggle.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(settingsToggle);
    expect(settingsToggle.getAttribute("aria-expanded")).toBe("true");

    // Brain.md #27: exercise a draft control so the re-seeded capsule grid
    // is the audited state — the dialog-local palette switch must not leak
    // into the wizard behind (the draft re-initializes on every open).
    const lightWarmCard = within(dialog).getByRole("button", {
      name: /Light Warm/,
    });
    fireEvent.click(lightWarmCard);
    expect(lightWarmCard.getAttribute("aria-pressed")).toBe("true");
    const crispCoolCard = within(dialog).getByRole("button", {
      name: /Crisp Cool/,
    });
    expect(crispCoolCard.getAttribute("aria-pressed")).toBe("false");

    // Done collapses back to the wardrobe pane without touching the draft.
    fireEvent.click(within(dialog).getByRole("button", { name: "Done" }));
    expect(settingsToggle.getAttribute("aria-expanded")).toBe("false");

    const dialogButtons = within(dialog).getAllByRole("button");
    expect(dialogButtons.length).toBeGreaterThan(0);
    for (const button of dialogButtons) {
      expect(button.classList.contains("min-h-11")).toBe(true);
    }

    // The preview dialog renders through a Radix Portal, so `container` holds
    // the underlying onboarding view — assert hex absence on the portaled
    // dialog itself, where the Generated Capsule actually renders.
    expect(dialog.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);
    await expectNoA11yViolations(document.body);
  });

  it("passes axe-core in the ReferenceView preview dialog with the Impact tab open over a non-kept off-palette Owned item (#220)", async () => {
    const defaultState = createDefaultState("mid-cool");
    const items = seedWardrobeItems().map((item, index) => {
      if (index === 0) {
        // Issue #27 lesson: conditional content must render BEFORE axe runs.
        // Recolor the Owned piece off-palette (no user Keep) so the impact
        // tab's off-palette list renders in the audited state; kept pieces
        // leave the mutating plans, so the fixture stays non-kept.
        return {
          ...item,
          colorName: "Terracotta",
          colorHex: "#B8654A",
        };
      }
      return item;
    });
    const offPaletteOwned = items[0];
    if (!offPaletteOwned) {
      throw new Error("Expected starter capsule item");
    }
    expect(offPaletteOwned.status).toBe("Owned");
    expect(offPaletteOwned.colorEdited).toBeUndefined();

    const state: AppState = {
      ...defaultState,
      seeded: true,
      items,
    };

    // Oracle through the same lib seam the impact panel plans with.
    const palette = resolvePalette("mid-cool", "balanced");
    expect(findOffPaletteItems(state.items, palette)).toEqual([
      offPaletteOwned,
    ]);

    render(
      createElement(
        "main",
        null,
        createElement(ReferenceView, {
          state,
          onUpdateProfile: vi.fn(),
          onResetAndReseed: vi.fn(),
          onSyncRoutine: vi.fn(),
          onExportJson: () => "{}",
          onImportJson: () => ({ ok: true as const, state }),
        }),
      ),
    );

    fireEvent.click(screen.getByRole("button", { name: "Preview changes" }));
    const dialog = screen.getByRole("dialog", { name: "Wardrobe preview" });
    expect(
      within(dialog).getByText(
        "Previewing — your saved wardrobe hasn't changed",
      ),
    ).toBeTruthy();

    const tablist = within(dialog).getByRole("tablist", {
      name: "Preview views",
    });
    const tabs = within(tablist).getAllByRole("tab");
    expect(tabs).toHaveLength(2);
    expect(tabs[0]?.getAttribute("aria-selected")).toBe("true");
    expect(tabs[1]?.getAttribute("aria-selected")).toBe("false");
    for (const tab of tabs) {
      expect(tab.classList.contains("min-h-11")).toBe(true);
      const panelId = tab.getAttribute("aria-controls");
      expect(panelId).toBeTruthy();
      const panel = panelId ? document.getElementById(panelId) : null;
      if (tab.getAttribute("aria-selected") === "true") {
        expect(panel).not.toBeNull();
        expect(panel?.getAttribute("role")).toBe("tabpanel");
        expect(panel?.getAttribute("aria-labelledby")).toBe(
          tab.getAttribute("id"),
        );
      } else {
        // Only the active tab's panel mounts (#220); the inactive tab still
        // names its future panel via aria-controls.
        expect(panel).toBeNull();
      }
    }

    // PLP pattern: the settings filter panel is collapsed by default and the
    // tablist lives OUTSIDE it — the wardrobe pane is the main content and
    // is immediately visible on open.
    const settingsToggle = within(dialog).getByRole("button", {
      name: "Adjust settings",
    });
    expect(settingsToggle.classList.contains("min-h-11")).toBe(true);
    expect(settingsToggle.getAttribute("aria-expanded")).toBe("false");
    const settingsPanelId = settingsToggle.getAttribute("aria-controls");
    const settingsPanel = settingsPanelId
      ? document.getElementById(settingsPanelId)
      : null;
    if (!settingsPanel) {
      throw new Error("Expected the settings panel to stay mounted");
    }
    expect(settingsPanel.contains(tablist)).toBe(false);

    // Canonical category sections render in the active capsule panel, in
    // the main Wardrobe view's order with Basics (sock groups) last.
    const capsulePanelId = tabs[0]?.getAttribute("aria-controls");
    const capsulePanel = capsulePanelId
      ? document.getElementById(capsulePanelId)
      : null;
    if (!capsulePanel) {
      throw new Error("Expected the active capsule tabpanel in DOM");
    }
    const capsuleHeadings = within(capsulePanel)
      .getAllByRole("heading")
      .map((heading) => heading.textContent);
    const expectedCategories = GARMENT_CATEGORIES.filter((category) =>
      state.items.some(
        (item) =>
          item.category === category &&
          !SOCK_GARMENT_TYPES.some((type) => type === item.garmentType),
      ),
    );
    expect(capsuleHeadings).toEqual([...expectedCategories, "Basics"]);

    // Expand and collapse the settings panel: both states keep the dialog
    // audited, and Done returns to the wardrobe pane.
    fireEvent.click(settingsToggle);
    expect(settingsToggle.getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(within(dialog).getByRole("button", { name: "Done" }));
    expect(settingsToggle.getAttribute("aria-expanded")).toBe("false");

    fireEvent.click(
      within(dialog).getByRole("tab", { name: "Impact on My Closet" }),
    );
    const impactTab = within(dialog).getByRole("tab", {
      name: "Impact on My Closet",
    });
    expect(impactTab.getAttribute("aria-selected")).toBe("true");
    const impactPanelId = impactTab.getAttribute("aria-controls");
    const impactPanel = impactPanelId
      ? document.getElementById(impactPanelId)
      : null;
    if (!impactPanel) {
      throw new Error("Expected impact tabpanel in DOM");
    }

    // The non-kept Owned piece renders in the off-palette list before the
    // audit runs, alongside the preserved tally.
    const offPaletteSection = within(impactPanel)
      .getByText("Pieces outside the palette")
      .closest("section");
    if (!offPaletteSection) {
      throw new Error("Expected off-palette section in the impact panel");
    }
    const offRows = within(offPaletteSection).getAllByRole("listitem");
    expect(offRows).toHaveLength(
      findOffPaletteItems(state.items, palette).length,
    );
    expect(offRows[0]?.textContent ?? "").toContain(offPaletteOwned.title);
    expect(offRows[0]?.textContent ?? "").toContain("Owned");
    const preservedLine = within(impactPanel).getByText(/Staying as-is:/);
    expect(preservedLine.textContent ?? "").toContain("1 owned");
    expect(preservedLine.textContent ?? "").toContain("1 to upgrade");
    expect(preservedLine.textContent ?? "").toContain("0 kept by you");

    // Every dialog control keeps the 44px touch target, in both tabs.
    const dialogButtons = within(dialog).getAllByRole("button");
    expect(dialogButtons.length).toBeGreaterThan(0);
    for (const button of dialogButtons) {
      expect(button.classList.contains("min-h-11")).toBe(true);
    }

    expect(document.body.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);
    await expectNoA11yViolations(document.body);
  });
});
