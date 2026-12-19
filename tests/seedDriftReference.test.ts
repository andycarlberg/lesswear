import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { act, createElement, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ReferenceView } from "../src/components/ReferenceView";
import { DEFAULT_STARTER_ROUTINE } from "../src/data/routineOptions";
import type { ItemColorUpdate } from "../src/hooks/useWardrobeStore";
import {
  buildStarterCapsule,
  resolvePalette,
  updateDefaultItemTitle,
} from "../src/lib/seeding";
import { clearSavedAppState, createDefaultState } from "../src/lib/storage";
import type {
  AppState,
  ItemStatus,
  ReferenceProfile,
  WardrobeItem,
} from "../src/types/wardrobe";

afterEach(() => {
  cleanup();
  clearSavedAppState();
});

const PALETTE_ID = "light-cool" as const;
const APPETITE = "rich" as const;
const TRACK = "menswear" as const;

const palette = resolvePalette(PALETTE_ID, APPETITE);
const swatchByName = new Map(
  palette.swatches.map((swatch) => [swatch.name, swatch] as const),
);

function hexFor(colorName: string): string {
  const swatch = swatchByName.get(colorName);
  if (swatch === undefined) {
    throw new Error(`Unknown test swatch: ${colorName}`);
  }
  return swatch.hex;
}

/**
 * Canonical pre/post-audit drift case (same recolor pattern as
 * tests/seedDrift.test.ts), built on the default starter routine. Every
 * entry mutates its item away from the Style Coach baseline and strips
 * Burgundy across flannel, sweater, and the fourth tee. Regenerated for the
 * #80 accent refit: the old henley/flannel-2 entries no longer drift (the
 * refit made those colors the new baseline), so the Burgundy-stripping edit
 * moved onto flannel #1.
 */
const RECOLORS_BY_ID: Record<string, string> = {
  "starter-light-cool-base-tops-crewneck-tee-4": "Dusty Teal",
  "starter-light-cool-base-tops-short-sleeve-shirt-2": "Dusty Blue",
  "starter-light-cool-base-tops-flannel": "Dusty Teal",
  "starter-light-cool-base-tops-polo": "Plum",
  "starter-light-cool-layers-sweater": "Plum",
  "starter-light-cool-accessories-watch": "Light Gray",
  "starter-light-cool-bottoms-lounge-shorts": "Charcoal",
};

function recolorStarter(
  statusOverridesById: Record<string, ItemStatus> = {},
): WardrobeItem[] {
  const target = buildStarterCapsule(
    PALETTE_ID,
    DEFAULT_STARTER_ROUTINE,
    APPETITE,
    undefined,
    TRACK,
  );
  return target.map((item) => {
    const nextColorName = RECOLORS_BY_ID[item.id];
    const status = statusOverridesById[item.id] ?? item.status;
    if (nextColorName === undefined) {
      return { ...item, status };
    }
    const nextTitle =
      updateDefaultItemTitle(
        item.title,
        item.colorName,
        nextColorName,
        item.garmentType,
        TRACK,
      ) ?? item.title;
    return {
      ...item,
      title: nextTitle,
      colorName: nextColorName,
      colorHex: hexFor(nextColorName),
      status,
    };
  });
}

function buildState(
  items: WardrobeItem[],
  profileUpdates: Partial<ReferenceProfile> = {},
): AppState {
  const baseState = createDefaultState(PALETTE_ID);
  return {
    ...baseState,
    seeded: true,
    items,
    profile: {
      ...baseState.profile,
      colorAppetite: APPETITE,
      wardrobeTrack: TRACK,
      ...profileUpdates,
    },
  };
}

function SeedDriftHarness({
  initialState,
  onRecolorItemsSpy,
  onMarkColorEditedSpy,
  deferRecolorApplication,
}: {
  initialState: AppState;
  onRecolorItemsSpy?:
    | ((updates: readonly ItemColorUpdate[]) => void)
    | undefined;
  onMarkColorEditedSpy?: ((id: string) => void) | undefined;
  deferRecolorApplication?: boolean | undefined;
}) {
  const [state, setState] = useState<AppState>(initialState);
  const handleRecolorItems = (updates: readonly ItemColorUpdate[]) => {
    onRecolorItemsSpy?.(updates);
    const applyRecolor = () => {
      const byId = new Map(updates.map((update) => [update.id, update]));
      setState((prev) => ({
        ...prev,
        items: prev.items.map((item) => {
          const match = byId.get(item.id);
          if (!match) {
            return item;
          }
          return {
            ...item,
            colorName: match.colorName,
            colorHex: match.colorHex,
            ...(match.title !== undefined ? { title: match.title } : {}),
          };
        }),
      }));
    };
    if (deferRecolorApplication) {
      // Radix restores dialog-close focus from a deferred macrotask, so a
      // single-hop timer would be scheduled before (and fire before) the
      // dialog's own close restore. Two macrotasks guarantee the recolor
      // commit lands AFTER that restore, exercising the ordering where the
      // dialog's close handler must be the mechanism restoring focus.
      setTimeout(() => {
        setTimeout(applyRecolor, 0);
      }, 0);
      return;
    }
    applyRecolor();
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
    onUpdateProfile: vi.fn(),
    onResetAndReseed: vi.fn(),
    onSyncRoutine: vi.fn(),
    onExportJson: () => "{}",
    onImportJson: () => ({ ok: true as const, state }),
    onRecolorItems: handleRecolorItems,
    onMarkColorEdited: handleMarkColorEdited,
  });
}

function expandSeedDriftDisclosure() {
  const toggle = screen.getByRole("button", {
    name: /pieces? match(?:es)? an earlier capsule version/i,
  });
  fireEvent.click(toggle);
  const panelId = toggle.getAttribute("aria-controls");
  const panel = panelId ? document.getElementById(panelId) : null;
  if (!panel) {
    throw new Error("Expected seed-drift panel to render");
  }
  return { toggle, panel };
}

function getSeedDriftRow(panel: HTMLElement, itemTitle: string): HTMLElement {
  const rowTitles = Array.from(panel.querySelectorAll("ul > li span.text-sm"));
  const row = rowTitles
    .find((title) => title.textContent === itemTitle)
    ?.closest("li");
  if (!row) {
    throw new Error(`Expected seed-drift row for ${itemTitle}`);
  }
  return row;
}

describe("ReferenceView seed-drift disclosure", () => {
  it("omits the disclosure entirely when the plan is empty", () => {
    const freshItems = buildStarterCapsule(
      PALETTE_ID,
      DEFAULT_STARTER_ROUTINE,
      APPETITE,
      undefined,
      TRACK,
    );
    const { unmount } = render(
      createElement(SeedDriftHarness, {
        initialState: buildState(freshItems),
      }),
    );

    expect(screen.queryByText(/earlier capsule/i)).toBeNull();
    expect(screen.queryByText(/not your wardrobe/i)).toBeNull();
    unmount();

    // A wardrobe missing one resolved swatch without surplus absorbers
    // surfaces as a quiet coverage paragraph, never as an "earlier capsule"
    // disclosure.
    const balancedItems = buildStarterCapsule(
      PALETTE_ID,
      DEFAULT_STARTER_ROUTINE,
      "balanced",
      undefined,
      TRACK,
    ).filter((item) => item.colorName !== "Dusty Teal");
    render(
      createElement(SeedDriftHarness, {
        initialState: buildState(balancedItems, { colorAppetite: "balanced" }),
      }),
    );

    expect(screen.queryByText(/earlier capsule/i)).toBeNull();
    expect(
      screen.getByText("Dusty Teal is in your palette but not your wardrobe."),
    ).toBeTruthy();
  });

  it("counts distinct pieces and restores focus when one Owned piece represents several informational rows", () => {
    const teeIds = [
      "starter-light-cool-base-tops-crewneck-tee",
      "starter-light-cool-base-tops-crewneck-tee-2",
      "starter-light-cool-base-tops-crewneck-tee-3",
      "starter-light-cool-base-tops-crewneck-tee-4",
    ];
    const target = buildStarterCapsule(
      PALETTE_ID,
      DEFAULT_STARTER_ROUTINE,
      APPETITE,
      undefined,
      TRACK,
    );
    const items = target.map((item) =>
      teeIds.includes(item.id)
        ? {
            ...item,
            status: "Owned" as const,
            colorName: "Soft White",
            colorHex: hexFor("Soft White"),
          }
        : item,
    );
    render(
      createElement(SeedDriftHarness, { initialState: buildState(items) }),
    );

    // Three informational rows, all anchored on the first Owned crewneck tee:
    // the header and breakdown count physical pieces, not rows.
    expect(
      screen.getByText(/1 piece matches an earlier capsule version/),
    ).toBeTruthy();
    expect(screen.getByText("1 Owned")).toBeTruthy();

    const { toggle, panel } = expandSeedDriftDisclosure();
    // Deficit colors are still disclosed, one row each, all anchored on the
    // same first Owned crewneck tee.
    const seededCopies = Array.from(panel.querySelectorAll("p")).filter(
      (node) =>
        /The current version would seed/.test(node.textContent ?? "") &&
        node.textContent?.includes("kept as-is"),
    );
    expect(seededCopies.length).toBeGreaterThanOrEqual(2);

    // Keep dismisses the representative; another Owned piece takes over and
    // the row count stays at four — focus must still return to the toggle.
    const keepButtons = within(panel).getAllByRole("button", {
      name: "Keep",
    });
    const firstKeep = keepButtons[0];
    if (!firstKeep) {
      throw new Error("Expected a Keep button");
    }
    fireEvent.click(firstKeep);
    expect(document.activeElement).toBe(toggle);
  });

  it("renders plural header copy with swatch dots and a status breakdown", () => {
    const items = recolorStarter({
      "starter-light-cool-layers-sweater": "Owned",
    });
    const { unmount } = render(
      createElement(SeedDriftHarness, { initialState: buildState(items) }),
    );

    const toggle = screen.getByRole("button", {
      name: /7 pieces match an earlier capsule version/i,
    });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(toggle.classList.contains("min-h-11")).toBe(true);
    const panelId = toggle.getAttribute("aria-controls");
    expect(panelId).toBeTruthy();
    expect(panelId ? document.getElementById(panelId) : null).toBeNull();
    expect(toggle.textContent ?? "").toContain("1 Owned · 6 Need");
    // Five unique target swatches, all within the dot cap.
    expect(
      toggle.querySelectorAll('span[aria-hidden="true"] span'),
    ).toHaveLength(6);
    unmount();
  });

  it("keeps K === 1 plans dialog-free with a single direct Update color row", () => {
    const freshTarget = buildStarterCapsule(
      PALETTE_ID,
      DEFAULT_STARTER_ROUTINE,
      APPETITE,
      undefined,
      TRACK,
    );
    const tee4 = freshTarget.find(
      (item) => item.id === "starter-light-cool-base-tops-crewneck-tee-4",
    );
    if (!tee4) {
      throw new Error("Expected tee-4 in starter");
    }
    render(
      createElement(SeedDriftHarness, {
        initialState: buildState(
          freshTarget.map((item) =>
            item.id === tee4.id
              ? {
                  ...item,
                  title: "Dusty Teal Crewneck Tee",
                  colorName: "Dusty Teal",
                  colorHex: hexFor("Dusty Teal"),
                }
              : { ...item },
          ),
        ),
      }),
    );

    const singleToggle = screen.getByRole("button", {
      name: /1 piece matches an earlier capsule version/i,
    });
    fireEvent.click(singleToggle);
    const singlePanelId = singleToggle.getAttribute("aria-controls");
    const singlePanel = singlePanelId
      ? document.getElementById(singlePanelId)
      : null;
    if (!singlePanel) {
      throw new Error("Expected seed-drift panel");
    }
    // K === 1: no bulk trigger, the row's own button applies directly.
    expect(
      within(singlePanel).queryByRole("button", {
        name: /Update \d+ suggested colors/i,
      }),
    ).toBeNull();
    expect(
      within(singlePanel).getAllByRole("button", { name: "Update color" }),
    ).toHaveLength(1);
    expect(within(singlePanel).queryByText(/not your wardrobe/i)).toBeNull();
  });

  it("applies a Need row update with the exact recolor payload and clears the row", () => {
    const items = recolorStarter();
    const recolorSpy = vi.fn();
    render(
      createElement(SeedDriftHarness, {
        initialState: buildState(items),
        onRecolorItemsSpy: recolorSpy,
      }),
    );

    const { panel } = expandSeedDriftDisclosure();
    const row = getSeedDriftRow(panel, "Dusty Teal Crewneck Tee");
    const updateButton = within(row).getByRole("button", {
      name: "Update color",
    });
    expect(updateButton.classList.contains("min-h-11")).toBe(true);

    fireEvent.click(updateButton);

    expect(recolorSpy).toHaveBeenCalledTimes(1);
    expect(recolorSpy).toHaveBeenCalledWith([
      {
        id: "starter-light-cool-base-tops-crewneck-tee-4",
        colorName: "Plum",
        colorHex: hexFor("Plum"),
        title: "Plum Crewneck Tee",
      },
    ]);
    expect(within(panel).queryByText("Dusty Teal Crewneck Tee")).toBeNull();
    expect(
      within(panel).getAllByText(
        /Capsule colors were updated after this piece was added/,
      ).length,
    ).toBeGreaterThan(0);
  });

  it("applies Keep on a Need row via markColorEdited and clears the row", () => {
    const items = recolorStarter();
    const recolorSpy = vi.fn();
    const markColorEditedSpy = vi.fn();
    render(
      createElement(SeedDriftHarness, {
        initialState: buildState(items),
        onRecolorItemsSpy: recolorSpy,
        onMarkColorEditedSpy: markColorEditedSpy,
      }),
    );

    const { panel } = expandSeedDriftDisclosure();
    const row = getSeedDriftRow(panel, "Dusty Teal Crewneck Tee");
    fireEvent.click(within(row).getByRole("button", { name: "Keep" }));

    expect(markColorEditedSpy).toHaveBeenCalledTimes(1);
    expect(markColorEditedSpy).toHaveBeenCalledWith(
      "starter-light-cool-base-tops-crewneck-tee-4",
    );
    expect(recolorSpy).not.toHaveBeenCalled();
    expect(within(panel).queryByText("Dusty Teal Crewneck Tee")).toBeNull();
  });

  it("renders Owned rows as informational with Keep only and never recolors them", () => {
    const items = recolorStarter({
      "starter-light-cool-layers-sweater": "Owned",
    });
    const recolorSpy = vi.fn();
    const { container } = render(
      createElement(SeedDriftHarness, {
        initialState: buildState(items),
        onRecolorItemsSpy: recolorSpy,
      }),
    );

    const { panel } = expandSeedDriftDisclosure();
    const ownedRow = getSeedDriftRow(panel, "Plum Sweater");
    expect(
      within(ownedRow).getByText(
        "Owned — kept as-is. The current version would seed Burgundy.",
      ),
    ).toBeTruthy();
    expect(
      within(ownedRow).queryByRole("button", { name: "Update color" }),
    ).toBeNull();
    expect(
      within(ownedRow).getAllByRole("button", { name: "Keep" }),
    ).toHaveLength(1);

    fireEvent.click(within(ownedRow).getByRole("button", { name: "Keep" }));

    expect(recolorSpy).not.toHaveBeenCalled();
    expect(container.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);
  });

  it("restores focus to the seed-drift toggle after a bulk confirm that leaves informational rows (#114)", async () => {
    // The Owned watch holds surplus but is protected, so exactly one deficit
    // becomes informational while the remaining drifted pieces stay
    // actionable. Confirming the bulk dialog resolves the actionable rows,
    // the disclosure stays open for the informational row, and focus must
    // return to the owning disclosure's toggle — not the section heading.
    //
    // Radix restores dialog-close focus from a deferred macrotask
    // (FocusScope's setTimeout(0)), so the outcome depends on whether the
    // recolor commit lands before or after that restore. The contract must
    // hold in BOTH orderings; this harness defers applying the bulk recolor
    // past the dialog's own deferred close restore to pin the ordering where
    // the dialog's close handler is the mechanism that must restore focus.
    const items = recolorStarter({
      "starter-light-cool-accessories-watch": "Owned",
    });
    render(
      createElement(SeedDriftHarness, {
        initialState: buildState(items),
        deferRecolorApplication: true,
      }),
    );

    const { panel } = expandSeedDriftDisclosure();
    expect(
      screen.getByRole("button", {
        name: /7 pieces match an earlier capsule version/i,
      }),
    ).toBeTruthy();
    expect(within(panel).getAllByText(/kept as-is/i).length).toBeGreaterThan(0);

    fireEvent.click(
      within(panel).getByRole("button", {
        name: "Update 6 suggested colors",
      }),
    );
    fireEvent.click(
      within(screen.getByRole("alertdialog")).getByRole("button", {
        name: "Update suggested colors",
      }),
    );

    // Let the dialog's deferred close restore and the deferred recolor
    // commit both land before asserting.
    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 0);
      });
    });

    expect(screen.queryByRole("alertdialog")).toBeNull();
    // The informational row persists, so the disclosure stays open.
    expect(screen.queryByText(/earlier capsule/i)).not.toBeNull();
    // The toggle's label may have changed count, so re-query it by role/name.
    expect(document.activeElement).toBe(
      screen.getByRole("button", {
        name: /pieces? match(?:es)? an earlier capsule version/i,
      }),
    );
  });

  it("previews all mappings and applies one bulk recolorItems call on confirm", async () => {
    const items = recolorStarter();
    const recolorSpy = vi.fn();
    render(
      createElement(SeedDriftHarness, {
        initialState: buildState(items),
        onRecolorItemsSpy: recolorSpy,
      }),
    );

    const { panel } = expandSeedDriftDisclosure();
    fireEvent.click(
      within(panel).getByRole("button", {
        name: "Update 7 suggested colors",
      }),
    );

    const dialog = screen.getByRole("alertdialog");
    expect(
      within(dialog).getByRole("heading", {
        name: "Update 7 suggested colors?",
      }),
    ).toBeTruthy();
    const mappingList = within(dialog).getByRole("list", {
      name: "Planned color updates",
    });
    expect(within(mappingList).getAllByRole("listitem")).toHaveLength(7);
    for (const mapping of [
      ["Dusty Teal Crewneck Tee", "Dusty Teal", "Plum"],
      ["Dusty Teal Flannel Shirt", "Dusty Teal", "Burgundy"],
      ["Dusty Blue Short-Sleeve Shirt", "Dusty Blue", "Dusty Teal"],
      ["Plum Sweater", "Plum", "Burgundy"],
      // #116: with the knit-native lounge pool, the Charcoal edit on
      // lounge-shorts (seeded Light Gray) leaves Light Gray as the type's
      // deficit — the observed suggested swatch, not Slate Blue.
      ["Charcoal Lounge Shorts", "Charcoal", "Light Gray"],
      ["Plum Polo", "Plum", "Sage"],
      ["Light Gray Watch", "Light Gray", "Dark Brown"],
    ]) {
      const [title, from, to] = mapping;
      if (!title || !from || !to) {
        throw new Error("Expected complete mapping fixture");
      }
      const mappingRow = Array.from(mappingList.querySelectorAll("li")).find(
        (entry) => entry.textContent?.includes(title),
      );
      expect(mappingRow).toBeTruthy();
      expect(mappingRow?.textContent ?? "").toContain(`${from}`);
      expect(mappingRow?.textContent ?? "").toContain(to);
    }

    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(recolorSpy).not.toHaveBeenCalled();

    fireEvent.click(
      within(panel).getByRole("button", {
        name: "Update 7 suggested colors",
      }),
    );
    fireEvent.click(
      within(screen.getByRole("alertdialog")).getByRole("button", {
        name: "Update suggested colors",
      }),
    );

    expect(recolorSpy).toHaveBeenCalledTimes(1);
    const expectedRows: readonly [
      id: string,
      colorName: string,
      title: string,
    ][] = [
      [
        "starter-light-cool-base-tops-crewneck-tee-4",
        "Plum",
        "Plum Crewneck Tee",
      ],
      [
        "starter-light-cool-base-tops-flannel",
        "Burgundy",
        "Burgundy Flannel Shirt",
      ],
      [
        "starter-light-cool-base-tops-short-sleeve-shirt",
        "Dusty Teal",
        "Dusty Teal Short-Sleeve Shirt",
      ],
      ["starter-light-cool-layers-sweater", "Burgundy", "Burgundy Sweater"],
      // #116: observed suggested swatch for the recolored lounge shorts is
      // the Light Gray deficit (knit-native pool), not Slate Blue.
      [
        "starter-light-cool-bottoms-lounge-shorts",
        "Light Gray",
        "Light Gray Lounge Shorts",
      ],
      ["starter-light-cool-base-tops-polo", "Sage", "Sage Polo"],
      [
        "starter-light-cool-accessories-watch",
        "Dark Brown",
        "Dark Brown Watch",
      ],
    ];
    expect(recolorSpy).toHaveBeenCalledWith(
      expectedRows.map(([id, colorName, title]) => ({
        id,
        colorName,
        colorHex: hexFor(colorName),
        title,
      })),
    );
    expect(screen.queryByRole("alertdialog")).toBeNull();
    // The whole plan is resolved: the disclosure disappears entirely.
    expect(screen.queryByText(/earlier capsule/i)).toBeNull();
    expect(screen.queryByText(/not your wardrobe/i)).toBeNull();
    // Radix restores dialog-close focus from a deferred macrotask, so let it
    // land before asserting. All-actionable plan resolves entirely: the
    // disclosure unmounts, so the section heading is the contract target for
    // focus restoration (#114).
    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 0);
      });
    });
    expect(document.activeElement).toBe(
      screen.getByRole("heading", { name: "Active Color Palette" }),
    );
  });

  it("cancelling the bulk dialog leaves the plan untouched", () => {
    const items = recolorStarter();
    const recolorSpy = vi.fn();
    render(
      createElement(SeedDriftHarness, {
        initialState: buildState(items),
        onRecolorItemsSpy: recolorSpy,
      }),
    );

    const { panel } = expandSeedDriftDisclosure();
    fireEvent.click(
      within(panel).getByRole("button", {
        name: "Update 7 suggested colors",
      }),
    );
    fireEvent.click(
      within(screen.getByRole("alertdialog")).getByRole("button", {
        name: "Cancel",
      }),
    );

    expect(recolorSpy).not.toHaveBeenCalled();
    expect(
      screen.getByRole("button", {
        name: /7 pieces match an earlier capsule version/i,
      }),
    ).toBeTruthy();
    expect(within(panel).getAllByRole("listitem")).toHaveLength(7);
  });

  it("renders the coverage-gap line when a palette swatch is absent and omits it once represented", () => {
    const items = recolorStarter();
    const { unmount } = render(
      createElement(SeedDriftHarness, { initialState: buildState(items) }),
    );

    const { panel } = expandSeedDriftDisclosure();
    expect(
      within(panel).getByText(
        "Burgundy is in your palette but not your wardrobe.",
      ),
    ).toBeTruthy();
    expect(
      within(panel).queryByRole("button", { name: /Burgundy/i }),
    ).toBeNull();
    unmount();

    const representedItems: WardrobeItem[] = [
      ...recolorStarter().filter(
        (item) => item.id !== "starter-light-cool-base-tops-crewneck-tee-4",
      ),
      {
        id: "manual-burgundy-1",
        title: "Burgundy Crewneck Tee",
        category: "Base Tops",
        garmentType: "crewneck-tee",
        colorName: "Burgundy",
        colorHex: hexFor("Burgundy"),
        season: "Year-Round",
        status: "Need",
        notes: "",
      },
    ];
    render(
      createElement(SeedDriftHarness, {
        initialState: buildState(representedItems),
      }),
    );

    expect(screen.queryByText(/not your wardrobe/i)).toBeNull();
  });

  it("keeps the collapsed header and expanded rows free of hex codes", () => {
    const items = recolorStarter();
    const { container } = render(
      createElement(SeedDriftHarness, { initialState: buildState(items) }),
    );

    expect(container.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);

    const { panel } = expandSeedDriftDisclosure();
    expect(panel.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);
    expect(document.body.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);
  });
});
