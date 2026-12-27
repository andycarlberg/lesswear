import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { createElement, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../src/App";
import { ItemDetailSheet } from "../src/components/ItemDetailSheet";
import { ReferenceView } from "../src/components/ReferenceView";
import { SWATCH_CATALOG } from "../src/data/swatchCatalog";
import type { ItemColorUpdate } from "../src/hooks/useWardrobeStore";
import type { NeedRecolorChange } from "../src/lib/paletteCohesion";
import {
  findOffPaletteItems,
  planNeedRecolor,
  suggestOffPaletteReplacement,
} from "../src/lib/paletteCohesion";
import {
  buildStarterCapsule,
  isSockGarmentType,
  resolvePalette,
} from "../src/lib/seeding";
import {
  clearSavedAppState,
  createDefaultState,
  loadAppState,
  STORAGE_KEY,
} from "../src/lib/storage";
import type {
  AppState,
  ReferenceProfile,
  WardrobeItem,
} from "../src/types/wardrobe";

afterEach(() => {
  cleanup();
  clearSavedAppState();
});

function makeItem(overrides: Partial<WardrobeItem> = {}): WardrobeItem {
  const navy = SWATCH_CATALOG.navy;
  return {
    id: "item-1",
    title: "Navy Trousers",
    category: "Bottoms",
    garmentType: "chinos",
    colorName: navy.name,
    colorHex: navy.hex,
    season: "Year-Round",
    status: "Need",
    notes: "",
    ...overrides,
  };
}

function hexToRgbString(hex: string): string {
  const clean = hex.trim().replace("#", "");
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  return `rgb(${r}, ${g}, ${b})`;
}

function assertNoHexCodesInSubtree(root: Element): void {
  expect(root.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);
  for (const el of root.querySelectorAll("[aria-label], [title]")) {
    expect(el.getAttribute("aria-label") ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);
    expect(el.getAttribute("title") ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);
  }
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Off-palette row selector anchored at the start of the title (#112): once
 * per-row Keep buttons exist, `Keep ${title} as-is` shares words with the
 * title, so unanchored title regexes match two buttons.
 */
function rowTitlePattern(title: string): RegExp {
  return new RegExp(`^${escapeRegExp(title)}`, "i");
}

/** Options ReferenceView passes to planNeedRecolor for a default mid-cool profile. */
const DEFAULT_PLAN_OPTIONS = {
  colorAppetite: "balanced",
  tuning: { vibrancy: "muted", harmony: "balanced" },
  wardrobeTrack: "menswear",
} as const;

/** Mirrors the payload the row/bulk affordances send to onRecolorItems. */
function planEntryToUpdate(change: NeedRecolorChange): ItemColorUpdate {
  return {
    id: change.item.id,
    colorName: change.targetSwatch.name,
    colorHex: change.targetSwatch.hex,
    ...(change.nextTitle !== undefined ? { title: change.nextTitle } : {}),
  };
}

/**
 * Off-palette row lookup anchored on the row title (#110): the shared-row
 * contract gives every row a main button plus trailing Keep/Update
 * affordances, so unanchored role queries cannot isolate a single row.
 */
function getOffPaletteRow(panel: HTMLElement, itemTitle: string): HTMLElement {
  const rowTitles = Array.from(panel.querySelectorAll("ul > li span.text-sm"));
  const row = rowTitles
    .find((title) => title.textContent === itemTitle)
    ?.closest("li");
  if (!row) {
    throw new Error(`Expected off-palette row for ${itemTitle}`);
  }
  return row;
}

function expandOffPaletteDisclosure(countPattern: RegExp): {
  toggle: HTMLElement;
  panel: HTMLElement;
} {
  const toggle = screen.getByRole("button", { name: countPattern });
  fireEvent.click(toggle);
  const panelId = toggle.getAttribute("aria-controls");
  const panel = panelId ? document.getElementById(panelId) : null;
  if (!panel) {
    throw new Error("Expected off-palette panel to render");
  }
  return { toggle, panel };
}

/**
 * #110: the bulk trigger sits BELOW the row list (trailing wrapper), so the
 * list must precede the trigger's wrapper in DOM order.
 */
function expectRowListBeforeBulkTrigger(
  panel: HTMLElement,
  triggerName: string,
): void {
  const rowList = panel.querySelector("ul");
  if (!rowList) {
    throw new Error("Expected off-palette row list in panel");
  }
  const trigger = within(panel).getByRole("button", { name: triggerName });
  const triggerWrapper = trigger.closest("div");
  if (!triggerWrapper) {
    throw new Error("Expected bulk trigger to sit inside a wrapper");
  }
  expect(
    rowList.compareDocumentPosition(triggerWrapper) &
      Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
}

function StatefulReferenceHarness({
  initialState,
  onSelectItem,
  onRecolorItemsSpy,
  onMarkColorEditedSpy,
}: {
  initialState: AppState;
  onSelectItem?:
    | ((item: WardrobeItem, triageQueueIds?: readonly string[]) => void)
    | undefined;
  onRecolorItemsSpy?:
    | ((updates: readonly ItemColorUpdate[]) => void)
    | undefined;
  onMarkColorEditedSpy?: ((id: string) => void) | undefined;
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
  const handleRecolorItems = (updates: readonly ItemColorUpdate[]) => {
    onRecolorItemsSpy?.(updates);
    const byId = new Map(updates.map((update) => [update.id, update]));
    setState((prev) => ({
      ...prev,
      items: prev.items.map((item) => {
        const match = byId.get(item.id);
        return match
          ? {
              ...item,
              colorName: match.colorName,
              colorHex: match.colorHex,
              ...(match.title !== undefined ? { title: match.title } : {}),
            }
          : item;
      }),
    }));
  };
  const handleMarkColorEdited = (id: string) => {
    onMarkColorEditedSpy?.(id);
    setState((prev) => ({
      ...prev,
      items: prev.items.map((item) =>
        item.id === id ? { ...item, colorEdited: true } : item,
      ),
    }));
  };

  return createElement(ReferenceView, {
    state,
    onUpdateProfile: handleUpdateProfile,
    onResetAndReseed: vi.fn(),
    onSyncRoutine: vi.fn(),
    onExportJson: () => "{}",
    onImportJson: () => ({ ok: true as const, state }),
    onSelectItem,
    onRecolorItems: onRecolorItemsSpy ? handleRecolorItems : undefined,
    onMarkColorEdited: onMarkColorEditedSpy ? handleMarkColorEdited : undefined,
  });
}

describe("ReferenceView off-palette disclosure", () => {
  it("omits the off-palette disclosure when items are empty or all match activePalette", () => {
    const emptyState = createDefaultState("mid-cool");
    const { rerender } = render(
      createElement(ReferenceView, {
        state: emptyState,
        onUpdateProfile: vi.fn(),
        onResetAndReseed: vi.fn(),
        onSyncRoutine: vi.fn(),
        onExportJson: () => "{}",
        onImportJson: () => ({ ok: true as const, state: emptyState }),
      }),
    );

    expect(screen.queryByText(/outside Classic Cool/i)).toBeNull();

    const matchingState: AppState = {
      ...emptyState,
      seeded: true,
      items: buildStarterCapsule("mid-cool"),
    };
    rerender(
      createElement(ReferenceView, {
        state: matchingState,
        onUpdateProfile: vi.fn(),
        onResetAndReseed: vi.fn(),
        onSyncRoutine: vi.fn(),
        onExportJson: () => "{}",
        onImportJson: () => ({ ok: true as const, state: matchingState }),
      }),
    );

    expect(screen.queryByText(/outside Classic Cool/i)).toBeNull();
  });

  it("renders singular and plural readouts collapsed by default and reveals items on expand", () => {
    const baseState = createDefaultState("mid-cool");
    const rust = SWATCH_CATALOG.rust;
    const camel = SWATCH_CATALOG.camel;
    const navy = SWATCH_CATALOG.navy;

    const singleOffItem = makeItem({
      id: "off-1",
      title: "Rust Overshirt",
      colorName: rust.name,
      colorHex: rust.hex,
      status: "Owned",
    });
    const inPaletteItem = makeItem({
      id: "in-1",
      title: "Navy Chinos",
      colorName: navy.name,
      colorHex: navy.hex,
      status: "Need",
    });

    const singleState: AppState = {
      ...baseState,
      seeded: true,
      items: [inPaletteItem, singleOffItem],
    };

    const { container, rerender } = render(
      createElement(ReferenceView, {
        state: singleState,
        onUpdateProfile: vi.fn(),
        onResetAndReseed: vi.fn(),
        onSyncRoutine: vi.fn(),
        onExportJson: () => "{}",
        onImportJson: () => ({ ok: true as const, state: singleState }),
      }),
    );

    const toggle = screen.getByRole("button", {
      name: /1 item outside Classic Cool/i,
    });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(toggle.classList.contains("min-h-11")).toBe(true);
    const panelId = toggle.getAttribute("aria-controls");
    expect(panelId).toBeTruthy();
    expect(panelId ? document.getElementById(panelId) : null).toBeNull();

    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    const panel = panelId ? document.getElementById(panelId) : null;
    expect(panel).not.toBeNull();
    if (!panel) {
      throw new Error("Expected off-palette panel to render");
    }

    expect(
      within(panel).getByText("Items stay untouched when you switch palettes."),
    ).toBeTruthy();
    expect(within(panel).getByText("Rust Overshirt")).toBeTruthy();
    expect(within(panel).getByText("Rust")).toBeTruthy();
    expect(within(panel).getByText("Owned")).toBeTruthy();
    expect(within(panel).queryByRole("button")).toBeNull();
    expect(panel.querySelector("svg")).not.toBeNull();

    const chip = panel.querySelector(
      'span[aria-hidden="true"][style]',
    ) as HTMLElement | null;
    expect(chip).not.toBeNull();
    expect(chip?.style.backgroundColor).toBe(hexToRgbString(rust.hex));
    assertNoHexCodesInSubtree(container);

    const secondOffItem = makeItem({
      id: "off-2",
      title: "Camel Coat",
      colorName: camel.name,
      colorHex: camel.hex,
      status: "Upgrade",
    });
    const thirdOffItem = makeItem({
      id: "off-3",
      title: "Mustard Scarf",
      colorName: "Mustard",
      colorHex: "#C4912C",
      status: "Need",
    });
    const pluralState: AppState = {
      ...baseState,
      seeded: true,
      items: [inPaletteItem, singleOffItem, secondOffItem, thirdOffItem],
    };

    const onSelectItem = vi.fn();
    rerender(
      createElement(ReferenceView, {
        state: pluralState,
        onUpdateProfile: vi.fn(),
        onResetAndReseed: vi.fn(),
        onSyncRoutine: vi.fn(),
        onExportJson: () => "{}",
        onImportJson: () => ({ ok: true as const, state: pluralState }),
        onSelectItem,
      }),
    );

    const pluralToggle = screen.getByRole("button", {
      name: /3 items outside Classic Cool/i,
    });
    expect(pluralToggle.getAttribute("aria-expanded")).toBe("true");
    const updatedPanel = panelId ? document.getElementById(panelId) : null;
    expect(updatedPanel).not.toBeNull();
    if (!updatedPanel) {
      throw new Error("Expected updated off-palette panel");
    }

    expect(
      within(updatedPanel).getByText(
        "Items stay untouched when you switch palettes. Select any piece to re-color it.",
      ),
    ).toBeTruthy();

    const filterGroup = within(updatedPanel).getByRole("group", {
      name: "Filter off-palette items by status",
    });
    expect(
      within(filterGroup).getByRole("button", { name: "All (3)" }),
    ).toBeTruthy();
    expect(
      within(filterGroup).getByRole("button", { name: "Owned (1)" }),
    ).toBeTruthy();
    expect(
      within(filterGroup).getByRole("button", { name: "Upgrade (1)" }),
    ).toBeTruthy();
    expect(
      within(filterGroup).getByRole("button", { name: "Need (1)" }),
    ).toBeTruthy();

    const itemList = within(updatedPanel).getByRole("list");
    expect(within(itemList).getByText("Need")).toBeTruthy();
    expect(within(itemList).getByText("Owned")).toBeTruthy();
    expect(within(itemList).getByText("Upgrade")).toBeTruthy();

    const rowButtons = within(itemList).getAllByRole("button");
    expect(rowButtons).toHaveLength(3);
    for (const rowButton of rowButtons) {
      expect(rowButton.classList.contains("min-h-11")).toBe(true);
    }

    fireEvent.click(
      within(filterGroup).getByRole("button", { name: "Owned (1)" }),
    );
    expect(within(itemList).getAllByRole("button")).toHaveLength(1);
    expect(within(itemList).getByText("Rust Overshirt")).toBeTruthy();
    expect(within(itemList).queryByText("Camel Coat")).toBeNull();

    fireEvent.click(
      within(filterGroup).getByRole("button", { name: "All (3)" }),
    );
    expect(within(itemList).getAllByRole("button")).toHaveLength(3);

    fireEvent.click(
      within(itemList).getByRole("button", {
        name: rowTitlePattern("Camel Coat"),
      }),
    );
    expect(onSelectItem).toHaveBeenCalledTimes(1);
    expect(onSelectItem).toHaveBeenCalledWith(secondOffItem, [
      "off-1",
      "off-2",
      "off-3",
    ]);
    assertNoHexCodesInSubtree(container);
  });

  it("updates the off-palette readout without mutating items when switching palettes", () => {
    const baseState = createDefaultState("mid-cool");
    const items = buildStarterCapsule("mid-cool");
    const itemsSnapshot = structuredClone(items);
    const initialState: AppState = {
      ...baseState,
      seeded: true,
      items,
    };

    const { container } = render(
      createElement(StatefulReferenceHarness, { initialState }),
    );

    expect(screen.queryByText(/outside Classic Cool/i)).toBeNull();

    const paletteGroup = screen.getByRole("group", { name: "Color palettes" });
    fireEvent.click(
      within(paletteGroup).getByRole("button", { name: /^Warm Earth/i }),
    );

    const expectedOffPalette = findOffPaletteItems(
      itemsSnapshot,
      resolvePalette("mid-warm", "balanced"),
    );
    expect(expectedOffPalette.length).toBeGreaterThan(0);

    const toggle = screen.getByRole("button", {
      name: new RegExp(
        `${expectedOffPalette.length} items? outside Warm Earth`,
        "i",
      ),
    });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(initialState.items).toEqual(itemsSnapshot);
    assertNoHexCodesInSubtree(container);
  });

  it("opens ItemDetailSheet from Profile off-palette disclosure in App and updates count/status live", () => {
    const scrollToSpy = vi
      .spyOn(window, "scrollTo")
      .mockImplementation(() => {});

    try {
      const baseState = createDefaultState("mid-cool");
      const starterItems = buildStarterCapsule("mid-cool");
      const seededState: AppState = {
        ...baseState,
        seeded: true,
        items: starterItems,
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(seededState));

      render(createElement(App));

      fireEvent.click(screen.getByRole("button", { name: /^Profile$/i }));

      const paletteGroup = screen.getByRole("group", {
        name: "Color palettes",
      });
      fireEvent.click(
        within(paletteGroup).getByRole("button", { name: /^Warm Earth/i }),
      );

      const warmEarthPalette = resolvePalette("mid-warm", "balanced");
      const initialOffPalette = findOffPaletteItems(
        starterItems,
        warmEarthPalette,
      );
      expect(initialOffPalette.length).toBeGreaterThan(1);
      const targetItem = initialOffPalette[0];
      const secondItem = initialOffPalette[1];
      if (!targetItem || !secondItem) {
        throw new Error("Expected at least two off-palette items");
      }

      const toggle = screen.getByRole("button", {
        name: new RegExp(
          `${initialOffPalette.length} items outside Warm Earth`,
          "i",
        ),
      });
      fireEvent.click(toggle);

      const panelId = toggle.getAttribute("aria-controls");
      const panel = panelId ? document.getElementById(panelId) : null;
      expect(panel).not.toBeNull();
      if (!panel) {
        throw new Error("Expected off-palette panel in DOM");
      }

      fireEvent.click(
        within(panel).getByRole("button", {
          name: rowTitlePattern(targetItem.title),
        }),
      );

      const dialog = screen.getByRole("dialog");
      expect(within(dialog).getByLabelText("Title")).toHaveProperty(
        "value",
        targetItem.title,
      );

      fireEvent.click(within(dialog).getByRole("button", { name: "Change" }));
      const replacementSwatch = warmEarthPalette.swatches[0];
      if (!replacementSwatch) {
        throw new Error("Expected Warm Earth swatch");
      }
      fireEvent.click(
        within(dialog).getByRole("button", { name: replacementSwatch.name }),
      );
      fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));

      const updatedCount = initialOffPalette.length - 1;
      expect(
        screen.getByRole("button", {
          name: new RegExp(
            `${updatedCount} ${updatedCount === 1 ? "item" : "items"} outside Warm Earth`,
            "i",
          ),
        }),
      ).toBeTruthy();

      fireEvent.click(
        within(panel).getByRole("button", {
          name: rowTitlePattern(secondItem.title),
        }),
      );
      const secondDialog = screen.getByRole("dialog");
      fireEvent.click(
        within(secondDialog).getByRole("button", { name: "Upgrade" }),
      );
      fireEvent.click(
        within(secondDialog).getByRole("button", { name: "Save" }),
      );

      const secondRow = within(panel).getByRole("button", {
        name: rowTitlePattern(secondItem.title),
      });
      expect(within(secondRow).getByText("Upgrade")).toBeTruthy();

      const persisted = loadAppState().state.items;
      const untouchedItems = starterItems.filter(
        (item) => item.id !== targetItem.id && item.id !== secondItem.id,
      );
      for (const untouched of untouchedItems) {
        expect(persisted.find((item) => item.id === untouched.id)).toEqual(
          untouched,
        );
      }
    } finally {
      scrollToSpy.mockRestore();
    }
  });

  it("previews and applies bulk Need re-color to activePalette without touching Owned or Upgrade items", () => {
    const baseState = createDefaultState("mid-cool");
    const classicCool = resolvePalette("mid-cool", "balanced");
    const rust = SWATCH_CATALOG.rust;
    const camel = SWATCH_CATALOG.camel;
    const navy = SWATCH_CATALOG.navy;

    const needRust = makeItem({
      id: "need-rust",
      title: "Rust Chinos",
      colorName: rust.name,
      colorHex: rust.hex,
      status: "Need",
      notes: "Tailored fit",
    });
    const needCamel = makeItem({
      id: "need-camel",
      title: "Camel Sweater",
      colorName: camel.name,
      colorHex: camel.hex,
      status: "Need",
      notes: "Merino",
    });
    const ownedRust = makeItem({
      id: "owned-rust",
      title: "Rust Overshirt",
      colorName: rust.name,
      colorHex: rust.hex,
      status: "Owned",
      notes: "Keep as-is",
    });
    const upgradeCamel = makeItem({
      id: "upgrade-camel",
      title: "Camel Coat",
      colorName: camel.name,
      colorHex: camel.hex,
      status: "Upgrade",
      notes: "Replace later",
    });
    const inPaletteNeed = makeItem({
      id: "in-navy",
      title: "Navy Tee",
      colorName: navy.name,
      colorHex: navy.hex,
      status: "Need",
    });

    const initialState: AppState = {
      ...baseState,
      seeded: true,
      items: [needRust, ownedRust, needCamel, upgradeCamel, inPaletteNeed],
    };
    const expectedPlan = planNeedRecolor(initialState.items, classicCool, {
      colorAppetite: "balanced",
      tuning: { vibrancy: "muted", harmony: "balanced" },
      wardrobeTrack: "menswear",
    });
    expect(expectedPlan).toHaveLength(2);

    const onRecolorItemsSpy = vi.fn();
    render(
      createElement(StatefulReferenceHarness, {
        initialState,
        onRecolorItemsSpy,
      }),
    );

    const bulkToggle = screen.getByRole("button", {
      name: /4 items outside Classic Cool/i,
    });
    fireEvent.click(bulkToggle);
    const bulkPanelId = bulkToggle.getAttribute("aria-controls");
    const bulkPanel = bulkPanelId ? document.getElementById(bulkPanelId) : null;
    if (!bulkPanel) {
      throw new Error("Expected off-palette panel to render");
    }

    // #110: the bulk trigger trails the row list in DOM order.
    expectRowListBeforeBulkTrigger(
      bulkPanel,
      "Update 2 unbought Need pieces to Classic Cool",
    );

    const triggerButton = screen.getByRole("button", {
      name: "Update 2 unbought Need pieces to Classic Cool",
    });
    expect(triggerButton.classList.contains("min-h-11")).toBe(true);
    fireEvent.click(triggerButton);

    const dialog = screen.getByRole("alertdialog");
    expect(
      within(dialog).getByRole("heading", {
        name: "Update 2 unbought Need pieces to Classic Cool?",
      }),
    ).toBeTruthy();
    expect(
      within(dialog).getByText(
        /Assigns each unbought Need piece the highest-priority missing color for its style in Classic Cool\. Default color-prefixed titles update to match, while custom titles, Owned and Upgrade pieces, and notes stay untouched\./i,
      ),
    ).toBeTruthy();

    for (const change of expectedPlan) {
      expect(within(dialog).getByText(change.item.title)).toBeTruthy();
      expect(within(dialog).getByText(change.item.colorName)).toBeTruthy();
      expect(within(dialog).getByText(change.targetSwatch.name)).toBeTruthy();
    }
    expect(within(dialog).queryByText("Rust Overshirt")).toBeNull();
    expect(within(dialog).queryByText("Camel Coat")).toBeNull();
    expect(within(dialog).queryByText("Navy Tee")).toBeNull();
    assertNoHexCodesInSubtree(document.body);

    fireEvent.click(
      within(dialog).getByRole("button", { name: "Update Need items" }),
    );

    expect(onRecolorItemsSpy).toHaveBeenCalledTimes(1);
    expect(onRecolorItemsSpy).toHaveBeenCalledWith(
      expectedPlan.map(({ item, targetSwatch, nextTitle }) => ({
        id: item.id,
        colorName: targetSwatch.name,
        colorHex: targetSwatch.hex,
        ...(nextTitle !== undefined ? { title: nextTitle } : {}),
      })),
    );

    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(
      screen.getByRole("button", { name: /2 items outside Classic Cool/i }),
    ).toBeTruthy();
    expect(
      screen.queryByRole("button", {
        name: /Update \d+ unbought Need/i,
      }),
    ).toBeNull();
    expect(screen.getByText("Rust Overshirt")).toBeTruthy();
    expect(screen.getByText("Camel Coat")).toBeTruthy();
    assertNoHexCodesInSubtree(document.body);
    // The two Owned/Upgrade off-palette items keep the disclosure mounted,
    // so the toggle is the correct contract target for focus restoration
    // (#114).
    expect(document.activeElement).toBe(
      screen.getByRole("button", { name: /2 items outside Classic Cool/i }),
    );
  });

  it("excludes every sock group from the bulk unbought recolor plan (#109)", () => {
    // Sock colors are planned from the wardrobe's bottoms, not curated
    // slots — a bulk relabel to a rotation lead would override pants
    // matching. Both the partially owned 2/5 crew group (recorded pairs
    // credited to a color never bought) and the untouched 0/4 no-show
    // group (same type/eligibility, zero owned) stay out; a non-sock
    // off-palette Need item remains eligible as the control.
    const classicCool = resolvePalette("mid-cool", "balanced");
    const rust = SWATCH_CATALOG.rust;
    const camel = SWATCH_CATALOG.camel;
    const partialGroup = makeItem({
      id: "sock-partial",
      title: "Rust Crew Socks",
      category: "Accessories",
      garmentType: "crew-socks",
      colorName: rust.name,
      colorHex: rust.hex,
      season: "Year-Round",
      status: "Need",
      notes: "",
      ownedCount: 2,
      targetCount: 5,
    });
    const untouchedGroup = makeItem({
      id: "sock-untouched",
      title: "Camel No-Show Socks",
      category: "Accessories",
      garmentType: "no-show-socks",
      colorName: camel.name,
      colorHex: camel.hex,
      season: "Warm",
      status: "Need",
      notes: "",
      ownedCount: 0,
      targetCount: 4,
    });
    const offPaletteTee = makeItem({
      id: "need-rust-tee",
      title: "Rust Tee",
      category: "Base Tops",
      garmentType: "crewneck-tee",
      colorName: rust.name,
      colorHex: rust.hex,
      season: "Year-Round",
      status: "Need",
      notes: "",
    });

    const plan = planNeedRecolor(
      [partialGroup, untouchedGroup, offPaletteTee],
      classicCool,
    );
    expect(plan.map((change) => change.item.id)).toEqual(["need-rust-tee"]);

    // #110: the same exclusion holds in the rendered disclosure. Sock rows
    // are non-plan rows (current color only, Keep only), the tee row is a
    // plan row (from-to + per-row Update color), and with the plan gated at
    // >=2 entries no bulk trigger renders at all.
    const onRecolorItemsSpy = vi.fn();
    render(
      createElement(StatefulReferenceHarness, {
        initialState: {
          ...createDefaultState("mid-cool"),
          seeded: true,
          items: [partialGroup, untouchedGroup, offPaletteTee],
        },
        onSelectItem: vi.fn(),
        onRecolorItemsSpy,
        onMarkColorEditedSpy: vi.fn(),
      }),
    );

    const { panel } = expandOffPaletteDisclosure(
      /3 items outside Classic Cool/i,
    );

    expect(
      within(panel).queryByRole("button", {
        name: /Update \d+ unbought Need pieces?/i,
      }),
    ).toBeNull();

    const renderedPlan = planNeedRecolor(
      [partialGroup, untouchedGroup, offPaletteTee],
      classicCool,
      DEFAULT_PLAN_OPTIONS,
    );
    const teeChange = renderedPlan.find(
      (change) => change.item.id === offPaletteTee.id,
    );
    if (!teeChange) {
      throw new Error("Expected a plan entry for the off-palette tee");
    }
    const teeRow = getOffPaletteRow(panel, offPaletteTee.title);
    expect(
      within(teeRow).getByRole("button", {
        name: `Update color: ${offPaletteTee.title} to ${teeChange.targetSwatch.name}`,
      }),
    ).toBeTruthy();
    expect(within(teeRow).getByText("to")).toBeTruthy();
    expect(within(teeRow).getByText(teeChange.targetSwatch.name)).toBeTruthy();

    for (const sock of [partialGroup, untouchedGroup]) {
      const sockRow = getOffPaletteRow(panel, sock.title);
      expect(
        within(sockRow).getByRole("button", {
          name: `Keep ${sock.title} as-is`,
        }),
      ).toBeTruthy();
      expect(
        within(sockRow).queryByRole("button", { name: /^Update / }),
      ).toBeNull();
      expect(within(sockRow).queryByText("to")).toBeNull();
    }
  });

  it("shows closest-swatch suggestion for off-palette items in ItemDetailSheet edit mode", () => {
    const classicCool = resolvePalette("mid-cool", "balanced");
    const rust = SWATCH_CATALOG.rust;
    const offItem = makeItem({
      id: "off-sheet-1",
      title: "Rust Overshirt",
      colorName: rust.name,
      colorHex: rust.hex,
      status: "Owned",
    });
    const expectedSuggestion = suggestOffPaletteReplacement(
      offItem,
      classicCool,
      [offItem],
      { wardrobeTrack: "menswear" },
    );
    if (!expectedSuggestion) {
      throw new Error("Expected closest swatch in Classic Cool");
    }
    const expectedClosest = expectedSuggestion.swatch;

    const onUpdateItem = vi.fn();
    render(
      createElement(ItemDetailSheet, {
        open: true,
        onOpenChange: vi.fn(),
        item: offItem,
        activePalette: classicCool,
        onSaveNew: vi.fn(),
        onUpdateItem,
        onSetStatus: vi.fn(),
        onDeleteItem: vi.fn(),
      }),
    );

    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("Outside Classic Cool")).toBeTruthy();
    expect(
      within(dialog).getByText(
        (_content, element) =>
          element?.tagName === "SPAN" &&
          element.textContent ===
            `Closest in Classic Cool: ${expectedClosest.name}`,
      ),
    ).toBeTruthy();

    const useButton = within(dialog).getByRole("button", {
      name: `Use ${expectedClosest.name}`,
    });
    expect(useButton.classList.contains("min-h-11")).toBe(true);
    assertNoHexCodesInSubtree(document.body);

    fireEvent.click(useButton);

    expect(within(dialog).queryByText("Outside Classic Cool")).toBeNull();
    expect(within(dialog).getByText("Classic Cool")).toBeTruthy();
    expect(
      within(dialog).queryByRole("button", {
        name: `Use ${expectedClosest.name}`,
      }),
    ).toBeNull();

    fireEvent.click(
      within(dialog).getByRole("button", { name: "Save changes" }),
    );
    expect(onUpdateItem).toHaveBeenCalledTimes(1);
    expect(onUpdateItem).toHaveBeenCalledWith(
      offItem.id,
      expect.objectContaining({
        colorName: expectedClosest.name,
        colorHex: expectedClosest.hex.toUpperCase(),
      }),
    );
  });

  it("suggests by live pair-count status for off-palette sock groups, not the stale draft status (#109)", () => {
    // The off-palette chip must read the count-derived status: a 4/5 Need
    // group gets the curated-need slot suggestion, while the same group
    // stepped up to 5/5 (Owned) gets the closest OKLab swatch — draft.status
    // alone would keep recommending the Need path.
    const classicCool = resolvePalette("mid-cool", "balanced");
    const rust = SWATCH_CATALOG.rust;
    const makeOffPaletteSock = (
      ownedCount: number,
      status: "Need" | "Owned",
    ): WardrobeItem => ({
      id: "off-sock-1",
      title: "Rust Crew Socks",
      category: "Accessories",
      garmentType: "crew-socks",
      colorName: rust.name,
      colorHex: rust.hex,
      season: "Year-Round",
      status,
      notes: "",
      ownedCount,
      targetCount: 5,
    });

    const needSock = makeOffPaletteSock(4, "Need");
    const ownedSock = makeOffPaletteSock(5, "Owned");
    const options = { wardrobeTrack: "menswear" } as const;
    const needSuggestion = suggestOffPaletteReplacement(
      needSock,
      classicCool,
      [needSock],
      options,
    );
    const ownedSuggestion = suggestOffPaletteReplacement(
      ownedSock,
      classicCool,
      [ownedSock],
      options,
    );
    if (!needSuggestion || !ownedSuggestion) {
      throw new Error("Expected suggestions for both sock statuses");
    }
    // The two statuses must actually resolve differently for this pin to
    // mean anything.
    expect(needSuggestion.swatch.name).not.toBe(ownedSuggestion.swatch.name);

    for (const [sock, suggestion] of [
      [needSock, needSuggestion],
      [ownedSock, ownedSuggestion],
    ] as const) {
      const { unmount } = render(
        createElement(ItemDetailSheet, {
          open: true,
          onOpenChange: vi.fn(),
          item: sock,
          activePalette: classicCool,
          onSaveNew: vi.fn(),
          onUpdateItem: vi.fn(),
          onSetStatus: vi.fn(),
          onAdjustSockOwned: vi.fn(),
          onSetSockTarget: vi.fn(),
          onDeleteItem: vi.fn(),
        }),
      );
      const dialog = screen.getByRole("dialog");
      expect(
        within(dialog).getByRole("button", {
          name: `Use ${suggestion.swatch.name}`,
        }),
      ).toBeTruthy();
      assertNoHexCodesInSubtree(document.body);
      unmount();
    }
  });

  it("suggests curated slot and updates untouched default title for Need jeans without suggesting Pine Green", () => {
    const classicCool = resolvePalette("mid-cool", "balanced");
    const forestGreen = SWATCH_CATALOG["forest-green"];
    const needJeans = makeItem({
      id: "need-jeans-1",
      title: "Forest Green Jeans",
      garmentType: "jeans",
      colorName: forestGreen.name,
      colorHex: forestGreen.hex,
      status: "Need",
    });

    const onUpdateItem = vi.fn();
    render(
      createElement(ItemDetailSheet, {
        open: true,
        onOpenChange: vi.fn(),
        item: needJeans,
        activePalette: classicCool,
        existingItems: [needJeans],
        wardrobeTrack: "menswear",
        onSaveNew: vi.fn(),
        onUpdateItem,
        onSetStatus: vi.fn(),
        onDeleteItem: vi.fn(),
      }),
    );

    const dialog = screen.getByRole("dialog");
    expect(
      within(dialog).queryByRole("button", { name: "Use Pine Green" }),
    ).toBeNull();
    const useButton = within(dialog).getByRole("button", { name: "Use Navy" });
    fireEvent.click(useButton);
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Save changes" }),
    );

    expect(onUpdateItem).toHaveBeenCalledWith(
      needJeans.id,
      expect.objectContaining({
        title: "Navy Jeans",
        colorName: "Navy",
      }),
    );
  });

  it("supports Save & next triage flow from Profile off-palette disclosure through App", () => {
    const scrollToSpy = vi
      .spyOn(window, "scrollTo")
      .mockImplementation(() => {});

    try {
      const warmEarth = resolvePalette("mid-warm", "balanced");
      const navy = SWATCH_CATALOG.navy;
      const charcoal = SWATCH_CATALOG.charcoal;
      const slate = SWATCH_CATALOG["slate-blue"];
      const olive = SWATCH_CATALOG["warm-olive"];

      const firstOff = makeItem({
        id: "triage-1",
        title: "Navy Blazer",
        colorName: navy.name,
        colorHex: navy.hex,
        status: "Owned",
      });
      const secondOff = makeItem({
        id: "triage-2",
        title: "Charcoal Trousers",
        colorName: charcoal.name,
        colorHex: charcoal.hex,
        status: "Owned",
      });
      const thirdOff = makeItem({
        id: "triage-3",
        title: "Slate Shirt",
        colorName: slate.name,
        colorHex: slate.hex,
        status: "Need",
      });
      const inPaletteItem = makeItem({
        id: "in-warm",
        title: "Olive Chinos",
        colorName: olive.name,
        colorHex: olive.hex,
        status: "Owned",
      });

      const baseState = createDefaultState("mid-warm");
      const seededState: AppState = {
        ...baseState,
        seeded: true,
        items: [firstOff, secondOff, thirdOff, inPaletteItem],
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(seededState));

      render(createElement(App));

      fireEvent.click(screen.getByRole("button", { name: /^Profile$/i }));
      const toggle = screen.getByRole("button", {
        name: /3 items outside Warm Earth/i,
      });
      fireEvent.click(toggle);

      const panelId = toggle.getAttribute("aria-controls");
      const panel = panelId ? document.getElementById(panelId) : null;
      if (!panel) {
        throw new Error("Expected off-palette panel");
      }

      fireEvent.click(
        within(panel).getByRole("button", {
          name: rowTitlePattern(firstOff.title),
        }),
      );

      const closestFirst = suggestOffPaletteReplacement(
        firstOff,
        warmEarth,
        seededState.items,
        {
          colorAppetite: "balanced",
          tuning: { vibrancy: "muted", harmony: "balanced" },
          wardrobeTrack: "menswear",
        },
      )?.swatch;
      if (!closestFirst) {
        throw new Error("Expected closest swatch for Navy Blazer");
      }

      const dialog1 = screen.getByRole("dialog");
      expect(within(dialog1).getByText("Color review · 1 of 3")).toBeTruthy();
      expect(within(dialog1).getByLabelText("Title")).toHaveProperty(
        "value",
        "Navy Blazer",
      );
      const saveButton1 = within(dialog1).getByRole("button", { name: "Save" });
      const saveAndNextButton1 = within(dialog1).getByRole("button", {
        name: "Save & next",
      });
      expect(saveButton1.classList.contains("min-h-11")).toBe(true);
      expect(saveAndNextButton1.classList.contains("min-h-11")).toBe(true);

      fireEvent.click(
        within(dialog1).getByRole("button", {
          name: `Use ${closestFirst.name}`,
        }),
      );
      fireEvent.click(saveAndNextButton1);

      const dialog2 = screen.getByRole("dialog");
      expect(document.activeElement).toBe(
        within(dialog2).getByLabelText("Title"),
      );
      expect(within(dialog2).getByText("Color review · 2 of 3")).toBeTruthy();
      expect(within(dialog2).getByLabelText("Title")).toHaveProperty(
        "value",
        "Charcoal Trousers",
      );
      fireEvent.click(within(dialog2).getByRole("button", { name: "Upgrade" }));
      fireEvent.click(
        within(dialog2).getByRole("button", { name: "Save & next" }),
      );

      const dialog3 = screen.getByRole("dialog");
      expect(within(dialog3).getByText("Color review · 3 of 3")).toBeTruthy();
      expect(within(dialog3).getByLabelText("Title")).toHaveProperty(
        "value",
        "Slate Shirt",
      );
      expect(
        within(dialog3).queryByRole("button", { name: "Save & next" }),
      ).toBeNull();

      const closestThird = suggestOffPaletteReplacement(
        thirdOff,
        warmEarth,
        seededState.items,
        {
          colorAppetite: "balanced",
          tuning: { vibrancy: "muted", harmony: "balanced" },
          wardrobeTrack: "menswear",
        },
      )?.swatch;
      if (!closestThird) {
        throw new Error("Expected closest swatch for Slate Shirt");
      }
      fireEvent.click(
        within(dialog3).getByRole("button", {
          name: `Use ${closestThird.name}`,
        }),
      );
      fireEvent.click(
        within(dialog3).getByRole("button", { name: "Save changes" }),
      );

      expect(screen.queryByRole("dialog")).toBeNull();
      expect(
        screen.getByRole("button", { name: /1 item outside Warm Earth/i }),
      ).toBeTruthy();

      const persisted = loadAppState().state.items;
      expect(persisted.find((item) => item.id === "triage-1")?.colorHex).toBe(
        closestFirst.hex.toUpperCase(),
      );
      expect(persisted.find((item) => item.id === "triage-2")?.status).toBe(
        "Upgrade",
      );
      expect(persisted.find((item) => item.id === "triage-3")?.colorHex).toBe(
        closestThird.hex.toUpperCase(),
      );
    } finally {
      scrollToSpy.mockRestore();
    }
  });

  it("clears stale recolorDialogOpen when plan empties and keeps focus inside Profile after last confirm", () => {
    const baseState = createDefaultState("mid-cool");
    const rust = SWATCH_CATALOG.rust;
    const camel = SWATCH_CATALOG.camel;
    const navy = SWATCH_CATALOG.navy;

    const needRust = makeItem({
      id: "need-rust-only",
      title: "Rust Chinos",
      colorName: rust.name,
      colorHex: rust.hex,
      status: "Need",
    });
    const needCamel = makeItem({
      id: "need-camel-only",
      title: "Camel Sweater",
      garmentType: "sweater",
      colorName: camel.name,
      colorHex: camel.hex,
      status: "Need",
    });
    const inPalette = makeItem({
      id: "in-navy",
      title: "Navy Chinos",
      colorName: navy.name,
      colorHex: navy.hex,
      status: "Need",
    });

    const initialState: AppState = {
      ...baseState,
      seeded: true,
      items: [needRust, needCamel, inPalette],
    };

    const { rerender } = render(
      createElement(ReferenceView, {
        state: initialState,
        onUpdateProfile: vi.fn(),
        onResetAndReseed: vi.fn(),
        onSyncRoutine: vi.fn(),
        onExportJson: () => "{}",
        onImportJson: () => ({ ok: true as const, state: initialState }),
        onRecolorItems: vi.fn(),
      }),
    );

    fireEvent.click(
      screen.getByRole("button", { name: /2 items outside Classic Cool/i }),
    );
    fireEvent.click(
      screen.getByRole("button", {
        name: "Update 2 unbought Need pieces to Classic Cool",
      }),
    );
    expect(screen.getByRole("alertdialog")).toBeTruthy();

    // External state restore clears all off-palette items while dialog was open
    const restoredMatching: AppState = {
      ...baseState,
      seeded: true,
      items: [inPalette],
    };
    rerender(
      createElement(ReferenceView, {
        state: restoredMatching,
        onUpdateProfile: vi.fn(),
        onResetAndReseed: vi.fn(),
        onSyncRoutine: vi.fn(),
        onExportJson: () => "{}",
        onImportJson: () => ({ ok: true as const, state: restoredMatching }),
        onRecolorItems: vi.fn(),
      }),
    );
    expect(screen.queryByRole("alertdialog")).toBeNull();

    // Later state with off-palette Need items must NOT auto-open the stale dialog
    rerender(
      createElement(ReferenceView, {
        state: initialState,
        onUpdateProfile: vi.fn(),
        onResetAndReseed: vi.fn(),
        onSyncRoutine: vi.fn(),
        onExportJson: () => "{}",
        onImportJson: () => ({ ok: true as const, state: initialState }),
        onRecolorItems: vi.fn(),
      }),
    );
    expect(screen.queryByRole("alertdialog")).toBeNull();

    // Confirming the last Need recolor moves focus to Active Color Palette heading (not document.body)
    fireEvent.click(
      screen.getByRole("button", {
        name: "Update 2 unbought Need pieces to Classic Cool",
      }),
    );
    const confirmDialog = screen.getByRole("alertdialog");
    fireEvent.click(
      within(confirmDialog).getByRole("button", { name: "Update Need items" }),
    );
    rerender(
      createElement(ReferenceView, {
        state: restoredMatching,
        onUpdateProfile: vi.fn(),
        onResetAndReseed: vi.fn(),
        onSyncRoutine: vi.fn(),
        onExportJson: () => "{}",
        onImportJson: () => ({ ok: true as const, state: restoredMatching }),
        onRecolorItems: vi.fn(),
      }),
    );
    expect(document.activeElement).not.toBe(document.body);
    expect(document.activeElement).toBe(
      screen.getByRole("heading", { name: "Active Color Palette" }),
    );
  });

  it("dismisses an off-palette row when its Keep control is clicked (#112)", () => {
    const baseState = createDefaultState("mid-cool");
    const rust = SWATCH_CATALOG.rust;
    const ownedRust = makeItem({
      id: "off-owned-1",
      title: "Rust Overshirt",
      colorName: rust.name,
      colorHex: rust.hex,
      status: "Owned",
    });
    const needRust = makeItem({
      id: "off-need-1",
      title: "Rust Chinos",
      category: "Bottoms",
      garmentType: "chinos",
      colorName: rust.name,
      colorHex: rust.hex,
      status: "Need",
    });
    const initialState: AppState = {
      ...baseState,
      seeded: true,
      items: [ownedRust, needRust],
    };
    const onMarkColorEditedSpy = vi.fn();

    render(
      createElement(StatefulReferenceHarness, {
        initialState,
        onSelectItem: vi.fn(),
        onRecolorItemsSpy: vi.fn(),
        onMarkColorEditedSpy,
      }),
    );

    const toggle = screen.getByRole("button", {
      name: /2 items outside Classic Cool/i,
    });
    fireEvent.click(toggle);
    const panelId = toggle.getAttribute("aria-controls");
    const panel = panelId ? document.getElementById(panelId) : null;
    if (!panel) {
      throw new Error("Expected off-palette panel to render");
    }

    fireEvent.click(
      within(panel).getByRole("button", { name: "Keep Rust Overshirt as-is" }),
    );

    expect(onMarkColorEditedSpy).toHaveBeenCalledTimes(1);
    expect(onMarkColorEditedSpy).toHaveBeenCalledWith("off-owned-1");
    expect(within(panel).queryByText("Rust Overshirt")).toBeNull();
    expect(
      screen.getByRole("button", { name: /1 item outside Classic Cool/i }),
    ).toBeTruthy();
    expect(within(panel).getByText("Rust Chinos")).toBeTruthy();
  });

  it("persists Keep via colorEdited and omits the kept row after reload (#112)", () => {
    const scrollToSpy = vi
      .spyOn(window, "scrollTo")
      .mockImplementation(() => {});

    try {
      const baseState = createDefaultState("mid-cool");
      const starterItems = buildStarterCapsule("mid-cool");
      const seededState: AppState = {
        ...baseState,
        seeded: true,
        items: starterItems,
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(seededState));

      render(createElement(App));

      fireEvent.click(screen.getByRole("button", { name: /^Profile$/i }));

      const paletteGroup = screen.getByRole("group", {
        name: "Color palettes",
      });
      fireEvent.click(
        within(paletteGroup).getByRole("button", { name: /^Warm Earth/i }),
      );

      const warmEarthPalette = resolvePalette("mid-warm", "balanced");
      const initialOffPalette = findOffPaletteItems(
        starterItems,
        warmEarthPalette,
      );
      expect(initialOffPalette.length).toBeGreaterThan(1);
      // Sock groups are quantity-bearing items outside this flow's contract;
      // Keep the target on a regular piece.
      const targetItem = initialOffPalette.find(
        (item) => !isSockGarmentType(item.garmentType),
      );
      if (!targetItem) {
        throw new Error("Expected a non-sock off-palette item");
      }

      const toggle = screen.getByRole("button", {
        name: new RegExp(
          `^${initialOffPalette.length} items outside Warm Earth`,
          "i",
        ),
      });
      fireEvent.click(toggle);

      const panelId = toggle.getAttribute("aria-controls");
      const panel = panelId ? document.getElementById(panelId) : null;
      expect(panel).not.toBeNull();
      if (!panel) {
        throw new Error("Expected off-palette panel in DOM");
      }

      fireEvent.click(
        within(panel).getByRole("button", {
          name: `Keep ${targetItem.title} as-is`,
        }),
      );

      const persisted = loadAppState().state.items;
      expect(
        persisted.find((item) => item.id === targetItem.id)?.colorEdited,
      ).toBe(true);

      cleanup();
      render(createElement(App));

      fireEvent.click(screen.getByRole("button", { name: /^Profile$/i }));
      const reloadedCount = initialOffPalette.length - 1;
      const reloadedToggle = screen.getByRole("button", {
        name: new RegExp(
          `^${reloadedCount} ${reloadedCount === 1 ? "item" : "items"} outside Warm Earth`,
          "i",
        ),
      });
      fireEvent.click(reloadedToggle);
      const reloadedPanelId = reloadedToggle.getAttribute("aria-controls");
      const reloadedPanel = reloadedPanelId
        ? document.getElementById(reloadedPanelId)
        : null;
      if (!reloadedPanel) {
        throw new Error("Expected reloaded off-palette panel");
      }
      expect(within(reloadedPanel).queryByText(targetItem.title)).toBeNull();
    } finally {
      scrollToSpy.mockRestore();
    }
  });

  it("excludes kept Need pieces from the bulk recolor trigger and preview (#112)", () => {
    const baseState = createDefaultState("mid-cool");
    const classicCool = resolvePalette("mid-cool", "balanced");
    const rust = SWATCH_CATALOG.rust;
    const camel = SWATCH_CATALOG.camel;
    const keptNeed = makeItem({
      id: "kept-need",
      title: "Rust Chinos",
      category: "Bottoms",
      garmentType: "chinos",
      colorName: rust.name,
      colorHex: rust.hex,
      status: "Need",
      colorEdited: true,
    });
    const unkeptNeed = makeItem({
      id: "unkept-need",
      title: "Rust Crewneck Tee",
      colorName: rust.name,
      colorHex: rust.hex,
      status: "Need",
    });
    const unkeptNeedTwo = makeItem({
      id: "unkept-need-2",
      title: "Camel Sweater",
      garmentType: "sweater",
      colorName: camel.name,
      colorHex: camel.hex,
      status: "Need",
    });

    const initialState: AppState = {
      ...baseState,
      seeded: true,
      items: [keptNeed, unkeptNeed, unkeptNeedTwo],
    };
    const expectedPlan = planNeedRecolor(
      initialState.items,
      classicCool,
      DEFAULT_PLAN_OPTIONS,
    );
    expect(expectedPlan.map((change) => change.item.id)).toEqual([
      "unkept-need",
      "unkept-need-2",
    ]);

    const onRecolorItemsSpy = vi.fn();
    render(
      createElement(StatefulReferenceHarness, {
        initialState,
        onRecolorItemsSpy,
        onMarkColorEditedSpy: vi.fn(),
      }),
    );

    // The kept piece leaves the disclosure entirely, so the header reads 2.
    fireEvent.click(
      screen.getByRole("button", { name: /2 items outside Classic Cool/i }),
    );

    fireEvent.click(
      screen.getByRole("button", {
        name: "Update 2 unbought Need pieces to Classic Cool",
      }),
    );

    const dialog = screen.getByRole("alertdialog");
    expect(
      within(dialog).getByRole("heading", {
        name: "Update 2 unbought Need pieces to Classic Cool?",
      }),
    ).toBeTruthy();
    expect(within(dialog).getByText("Rust Crewneck Tee")).toBeTruthy();
    expect(within(dialog).getByText("Camel Sweater")).toBeTruthy();
    expect(within(dialog).queryByText("Rust Chinos")).toBeNull();

    fireEvent.click(
      within(dialog).getByRole("button", { name: "Update Need items" }),
    );
    expect(onRecolorItemsSpy).toHaveBeenCalledTimes(1);
    expect(onRecolorItemsSpy).toHaveBeenCalledWith(
      expectedPlan.map(planEntryToUpdate),
    );
  });

  it("keeps the off-palette intro copy honest about the Keep flow (#112)", () => {
    const baseState = createDefaultState("mid-cool");
    const rust = SWATCH_CATALOG.rust;
    const offItem = makeItem({
      id: "off-intro-1",
      title: "Rust Overshirt",
      colorName: rust.name,
      colorHex: rust.hex,
      status: "Owned",
    });
    const initialState: AppState = {
      ...baseState,
      seeded: true,
      items: [offItem],
    };

    const withKeep = render(
      createElement(StatefulReferenceHarness, {
        initialState,
        onSelectItem: vi.fn(),
        onMarkColorEditedSpy: vi.fn(),
      }),
    );
    const keepToggle = screen.getByRole("button", {
      name: /1 item outside Classic Cool/i,
    });
    fireEvent.click(keepToggle);
    const keepPanelId = keepToggle.getAttribute("aria-controls");
    const keepPanel = keepPanelId ? document.getElementById(keepPanelId) : null;
    if (!keepPanel) {
      throw new Error("Expected off-palette panel to render");
    }
    expect(
      within(keepPanel).getByText(
        "Items stay untouched when you switch palettes. Select any piece to re-color it, or Keep a piece to leave its color as-is. Kept pieces leave this list.",
      ),
    ).toBeTruthy();
    expect(within(keepPanel).queryByText(/or mark it Upgrade/)).toBeNull();
    withKeep.unmount();

    render(
      createElement(StatefulReferenceHarness, {
        initialState,
        onSelectItem: vi.fn(),
      }),
    );
    const plainToggle = screen.getByRole("button", {
      name: /1 item outside Classic Cool/i,
    });
    fireEvent.click(plainToggle);
    const plainPanelId = plainToggle.getAttribute("aria-controls");
    const plainPanel = plainPanelId
      ? document.getElementById(plainPanelId)
      : null;
    if (!plainPanel) {
      throw new Error("Expected off-palette panel to render");
    }
    expect(
      within(plainPanel).getByText(
        "Items stay untouched when you switch palettes. Select any piece to re-color it.",
      ),
    ).toBeTruthy();
    expect(within(plainPanel).queryByText(/or mark it Upgrade/)).toBeNull();
  });

  it("unmounts the disclosure and restores focus to the palette heading after keeping the last piece (#112)", () => {
    const baseState = createDefaultState("mid-cool");
    const rust = SWATCH_CATALOG.rust;
    const offItem = makeItem({
      id: "off-last-1",
      title: "Rust Overshirt",
      colorName: rust.name,
      colorHex: rust.hex,
      status: "Owned",
    });
    const initialState: AppState = {
      ...baseState,
      seeded: true,
      items: [offItem],
    };

    render(
      createElement(StatefulReferenceHarness, {
        initialState,
        onMarkColorEditedSpy: vi.fn(),
      }),
    );

    const toggle = screen.getByRole("button", {
      name: /1 item outside Classic Cool/i,
    });
    fireEvent.click(toggle);

    fireEvent.click(
      screen.getByRole("button", { name: "Keep Rust Overshirt as-is" }),
    );

    expect(
      screen.queryByRole("button", { name: /outside Classic Cool/i }),
    ).toBeNull();
    expect(document.activeElement).toBe(
      screen.getByRole("heading", { name: "Active Color Palette" }),
    );
  });

  it("keeps triage click-through working on the row's main button (#112)", () => {
    const baseState = createDefaultState("mid-cool");
    const rust = SWATCH_CATALOG.rust;
    const offItem = makeItem({
      id: "off-triage-1",
      title: "Rust Overshirt",
      colorName: rust.name,
      colorHex: rust.hex,
      status: "Owned",
    });
    const initialState: AppState = {
      ...baseState,
      seeded: true,
      items: [offItem],
    };
    const onSelectItem = vi.fn();
    const onMarkColorEditedSpy = vi.fn();

    render(
      createElement(StatefulReferenceHarness, {
        initialState,
        onSelectItem,
        onMarkColorEditedSpy,
      }),
    );

    const toggle = screen.getByRole("button", {
      name: /1 item outside Classic Cool/i,
    });
    fireEvent.click(toggle);
    const panelId = toggle.getAttribute("aria-controls");
    const panel = panelId ? document.getElementById(panelId) : null;
    if (!panel) {
      throw new Error("Expected off-palette panel to render");
    }
    // The Keep affordance must be present so the main-button click below is
    // a genuine disambiguation, not an accidental single-button pass.
    expect(
      within(panel).getByRole("button", {
        name: `Keep ${offItem.title} as-is`,
      }),
    ).toBeTruthy();

    fireEvent.click(
      within(panel).getByRole("button", {
        name: rowTitlePattern(offItem.title),
      }),
    );

    expect(onSelectItem).toHaveBeenCalledTimes(1);
    expect(onSelectItem).toHaveBeenCalledWith(offItem, ["off-triage-1"]);
    expect(onMarkColorEditedSpy).not.toHaveBeenCalled();
  });

  it("applies per-row Update color with the exact plan payload and clears the row (#110)", () => {
    const baseState = createDefaultState("mid-cool");
    const classicCool = resolvePalette("mid-cool", "balanced");
    const rust = SWATCH_CATALOG.rust;
    const planChinos = makeItem({
      id: "row-plan-1",
      title: "Rust Chinos",
      colorName: rust.name,
      colorHex: rust.hex,
      status: "Need",
      notes: "Tailored fit",
    });
    const planTee = makeItem({
      id: "row-plan-2",
      title: "Rust Crewneck Tee",
      colorName: rust.name,
      colorHex: rust.hex,
      status: "Need",
    });
    const initialState: AppState = {
      ...baseState,
      seeded: true,
      items: [planChinos, planTee],
    };
    const expectedPlan = planNeedRecolor(
      initialState.items,
      classicCool,
      DEFAULT_PLAN_OPTIONS,
    );
    expect(expectedPlan).toHaveLength(2);
    const chinosChange = expectedPlan[0];
    const teeChange = expectedPlan[1];
    if (!chinosChange || !teeChange) {
      throw new Error("Expected plan entries for both rows");
    }

    const onRecolorItemsSpy = vi.fn();
    render(
      createElement(StatefulReferenceHarness, {
        initialState,
        onSelectItem: vi.fn(),
        onRecolorItemsSpy,
        onMarkColorEditedSpy: vi.fn(),
      }),
    );

    const { panel } = expandOffPaletteDisclosure(
      /2 items outside Classic Cool/i,
    );

    for (const change of expectedPlan) {
      const row = getOffPaletteRow(panel, change.item.title);
      const updateButton = within(row).getByRole("button", {
        name: `Update color: ${change.item.title} to ${change.targetSwatch.name}`,
      });
      expect(updateButton.classList.contains("min-h-11")).toBe(true);
    }

    fireEvent.click(
      within(getOffPaletteRow(panel, chinosChange.item.title)).getByRole(
        "button",
        {
          name: `Update color: ${chinosChange.item.title} to ${chinosChange.targetSwatch.name}`,
        },
      ),
    );

    expect(onRecolorItemsSpy).toHaveBeenCalledTimes(1);
    expect(onRecolorItemsSpy).toHaveBeenCalledWith([
      planEntryToUpdate(chinosChange),
    ]);

    // The recolored piece leaves the disclosure and the header count drops.
    expect(
      screen.getByRole("button", { name: /1 item outside Classic Cool/i }),
    ).toBeTruthy();

    // The remaining row's target replans against the post-update wardrobe.
    const afterFirstUpdate = initialState.items.map((item) =>
      item.id === chinosChange.item.id
        ? {
            ...item,
            colorName: chinosChange.targetSwatch.name,
            colorHex: chinosChange.targetSwatch.hex,
            ...(chinosChange.nextTitle !== undefined
              ? { title: chinosChange.nextTitle }
              : {}),
          }
        : item,
    );
    const replannedTee = planNeedRecolor(
      afterFirstUpdate,
      classicCool,
      DEFAULT_PLAN_OPTIONS,
    ).find((change) => change.item.id === teeChange.item.id);
    if (!replannedTee) {
      throw new Error("Expected a replanned entry for the tee row");
    }

    fireEvent.click(
      within(getOffPaletteRow(panel, teeChange.item.title)).getByRole(
        "button",
        {
          name: `Update color: ${teeChange.item.title} to ${replannedTee.targetSwatch.name}`,
        },
      ),
    );

    expect(onRecolorItemsSpy).toHaveBeenCalledTimes(2);
    expect(onRecolorItemsSpy).toHaveBeenNthCalledWith(2, [
      planEntryToUpdate(replannedTee),
    ]);

    // Both off-palette pieces are gone: the disclosure unmounts entirely.
    expect(
      screen.queryByRole("button", { name: /outside Classic Cool/i }),
    ).toBeNull();
  });

  it("keeps a single off-palette Need piece dialog-free with a direct Update color row (#110)", () => {
    const baseState = createDefaultState("mid-cool");
    const classicCool = resolvePalette("mid-cool", "balanced");
    const rust = SWATCH_CATALOG.rust;
    const singleNeed = makeItem({
      id: "single-need-1",
      title: "Rust Crewneck Tee",
      colorName: rust.name,
      colorHex: rust.hex,
      status: "Need",
    });
    const ownedOff = makeItem({
      id: "single-owned-1",
      title: "Rust Overshirt",
      colorName: rust.name,
      colorHex: rust.hex,
      status: "Owned",
    });
    const initialState: AppState = {
      ...baseState,
      seeded: true,
      items: [singleNeed, ownedOff],
    };
    const expectedPlan = planNeedRecolor(
      initialState.items,
      classicCool,
      DEFAULT_PLAN_OPTIONS,
    );
    expect(expectedPlan).toHaveLength(1);
    const singleChange = expectedPlan[0];
    if (!singleChange) {
      throw new Error("Expected a plan entry for the single Need piece");
    }

    const onRecolorItemsSpy = vi.fn();
    render(
      createElement(StatefulReferenceHarness, {
        initialState,
        onSelectItem: vi.fn(),
        onRecolorItemsSpy,
        onMarkColorEditedSpy: vi.fn(),
      }),
    );

    const { panel } = expandOffPaletteDisclosure(
      /2 items outside Classic Cool/i,
    );

    // One plan entry is below the >=2 bulk gate: no trigger, the row's own
    // Update color applies directly. The regex matches both the deleted
    // singular "piece" spelling and the plural-only contract spelling.
    expect(
      within(panel).queryByRole("button", {
        name: /Update \d+ unbought Need pieces?/i,
      }),
    ).toBeNull();

    const row = getOffPaletteRow(panel, singleNeed.title);
    const updateButton = within(row).getByRole("button", {
      name: `Update color: ${singleNeed.title} to ${singleChange.targetSwatch.name}`,
    });
    expect(updateButton.classList.contains("min-h-11")).toBe(true);
    fireEvent.click(updateButton);

    expect(onRecolorItemsSpy).toHaveBeenCalledTimes(1);
    expect(onRecolorItemsSpy).toHaveBeenCalledWith([
      planEntryToUpdate(singleChange),
    ]);

    // The Owned piece keeps the disclosure mounted with the row cleared.
    expect(
      screen.getByRole("button", { name: /1 item outside Classic Cool/i }),
    ).toBeTruthy();
    expect(within(panel).queryByText(singleNeed.title)).toBeNull();
    expect(
      within(panel).queryByRole("button", {
        name: /Update \d+ unbought Need pieces?/i,
      }),
    ).toBeNull();
  });

  it("renders the bulk trigger below the row list, gated at two or more plan entries (#110)", () => {
    const baseState = createDefaultState("mid-cool");
    const rust = SWATCH_CATALOG.rust;
    const camel = SWATCH_CATALOG.camel;
    const navy = SWATCH_CATALOG.navy;
    const needRust = makeItem({
      id: "bulk-gate-rust",
      title: "Rust Chinos",
      colorName: rust.name,
      colorHex: rust.hex,
      status: "Need",
    });
    const needCamel = makeItem({
      id: "bulk-gate-camel",
      title: "Camel Sweater",
      garmentType: "sweater",
      colorName: camel.name,
      colorHex: camel.hex,
      status: "Need",
    });
    const inPalette = makeItem({
      id: "bulk-gate-navy",
      title: "Navy Chinos",
      colorName: navy.name,
      colorHex: navy.hex,
      status: "Need",
    });
    const initialState: AppState = {
      ...baseState,
      seeded: true,
      items: [needRust, needCamel, inPalette],
    };

    render(
      createElement(StatefulReferenceHarness, {
        initialState,
        onRecolorItemsSpy: vi.fn(),
      }),
    );

    const { panel } = expandOffPaletteDisclosure(
      /2 items outside Classic Cool/i,
    );

    expectRowListBeforeBulkTrigger(
      panel,
      "Update 2 unbought Need pieces to Classic Cool",
    );
  });

  it("shows from-to color lines on plan rows and current color only on non-plan rows (#110)", () => {
    const baseState = createDefaultState("mid-cool");
    const classicCool = resolvePalette("mid-cool", "balanced");
    const rust = SWATCH_CATALOG.rust;
    const planItem = makeItem({
      id: "anatomy-plan-1",
      title: "Rust Chinos",
      colorName: rust.name,
      colorHex: rust.hex,
      status: "Need",
    });
    const ownedItem = makeItem({
      id: "anatomy-owned-1",
      title: "Rust Overshirt",
      colorName: rust.name,
      colorHex: rust.hex,
      status: "Owned",
    });
    const initialState: AppState = {
      ...baseState,
      seeded: true,
      items: [planItem, ownedItem],
    };
    const expectedPlan = planNeedRecolor(
      initialState.items,
      classicCool,
      DEFAULT_PLAN_OPTIONS,
    );
    const planChange = expectedPlan.find(
      (change) => change.item.id === planItem.id,
    );
    if (!planChange) {
      throw new Error("Expected a plan entry for the Need row");
    }

    render(
      createElement(StatefulReferenceHarness, {
        initialState,
        onSelectItem: vi.fn(),
        onRecolorItemsSpy: vi.fn(),
        onMarkColorEditedSpy: vi.fn(),
      }),
    );

    const { panel } = expandOffPaletteDisclosure(
      /2 items outside Classic Cool/i,
    );

    const planRow = getOffPaletteRow(panel, planItem.title);
    expect(within(planRow).getByText(planItem.colorName)).toBeTruthy();
    expect(
      within(planRow).getByText(planChange.targetSwatch.name),
    ).toBeTruthy();
    expect(within(planRow).getByText("to")).toBeTruthy();
    expect(
      within(planRow).getByRole("button", {
        name: `Update color: ${planItem.title} to ${planChange.targetSwatch.name}`,
      }),
    ).toBeTruthy();

    const ownedRow = getOffPaletteRow(panel, ownedItem.title);
    expect(within(ownedRow).getByText(ownedItem.colorName)).toBeTruthy();
    expect(within(ownedRow).queryByText("to")).toBeNull();
    expect(
      within(ownedRow).queryByRole("button", { name: /^Update / }),
    ).toBeNull();
    expect(
      within(ownedRow).getByRole("button", {
        name: `Keep ${ownedItem.title} as-is`,
      }),
    ).toBeTruthy();
  });

  it("renders the off-palette row list single-column with the carried-over scroll contract (#110)", () => {
    const baseState = createDefaultState("mid-cool");
    const rust = SWATCH_CATALOG.rust;
    const offItem = makeItem({
      id: "single-col-1",
      title: "Rust Overshirt",
      colorName: rust.name,
      colorHex: rust.hex,
      status: "Owned",
    });
    const initialState: AppState = {
      ...baseState,
      seeded: true,
      items: [offItem],
    };

    render(createElement(StatefulReferenceHarness, { initialState }));

    const { panel } = expandOffPaletteDisclosure(
      /1 item outside Classic Cool/i,
    );

    const rowList = panel.querySelector("ul");
    if (!rowList) {
      throw new Error("Expected off-palette row list in panel");
    }
    const listClass = rowList.getAttribute("class") ?? "";
    expect(listClass).toContain("grid-cols-1");
    expect(listClass).not.toContain("sm:grid-cols-2");
    expect(listClass).toContain("max-h-96");
    expect(listClass).toContain("focus-visible:ring-1");
    expect(rowList.getAttribute("tabindex")).toBe("0");
    expect(rowList.getAttribute("aria-label")).toBe(
      "Items outside Classic Cool",
    );
  });

  it("excludes valid gamut-reduced staples from OffPaletteDisclosure while flagging truly off-palette items (#191)", () => {
    const baseState = createDefaultState("light-cool");
    const white = SWATCH_CATALOG.white;
    const reducedDressShirt = makeItem({
      id: "reduced-dress-shirt",
      title: "White Dress Shirt",
      category: "Base Tops",
      garmentType: "dress-shirt",
      colorName: white.name,
      colorHex: white.hex,
      status: "Need",
    });
    const offTrousers = makeItem({
      id: "off-white-trousers",
      title: "White Trousers",
      category: "Bottoms",
      garmentType: "trousers",
      colorName: white.name,
      colorHex: white.hex,
      status: "Need",
    });

    const initialState: AppState = {
      ...baseState,
      seeded: true,
      items: [reducedDressShirt, offTrousers],
    };

    render(createElement(StatefulReferenceHarness, { initialState }));

    const { panel } = expandOffPaletteDisclosure(/1 item outside Light Cool/i);
    expect(within(panel).getByText("White Trousers")).toBeTruthy();
    expect(within(panel).queryByText("White Dress Shirt")).toBeNull();
  });
});
