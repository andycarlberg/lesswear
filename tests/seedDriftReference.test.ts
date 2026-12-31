import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { act, createElement, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../src/App";
import { ReferenceView } from "../src/components/ReferenceView";
import { DEFAULT_STARTER_ROUTINE } from "../src/data/routineOptions";
import { SWATCH_CATALOG } from "../src/data/swatchCatalog";
import type { ItemColorUpdate } from "../src/hooks/useWardrobeStore";
import { findOffPaletteItems } from "../src/lib/paletteCohesion";
import {
  buildStarterCapsule,
  findGarmentMaterialSwatch,
  resolvePalette,
  updateDefaultItemTitle,
} from "../src/lib/seeding";
import {
  clearSavedAppState,
  createDefaultState,
  STORAGE_KEY,
} from "../src/lib/storage";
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
  if (swatch !== undefined) {
    return swatch.hex;
  }
  for (const entry of Object.values(SWATCH_CATALOG)) {
    if (
      entry.name === colorName &&
      findGarmentMaterialSwatch(entry.hex, "watch", palette) !== undefined
    ) {
      return entry.hex;
    }
  }
  throw new Error(`Unknown test swatch: ${colorName}`);
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Row selector anchored at the start of the title (#110 mirrors #112): once
 * per-row Keep buttons carry titles, `Keep ${title} as-is` shares words with
 * the title, so unanchored title regexes match two buttons.
 */
function rowTitlePattern(title: string): RegExp {
  return new RegExp(`^${escapeRegExp(title)}`, "i");
}

/**
 * Canonical pre/post-audit drift case (same recolor pattern as
 * tests/seedDrift.test.ts), built on the default starter routine. Every
 * entry mutates its item away from the Style Coach baseline and strips
 * Burgundy across flannel, sweater, and the fourth tee. Regenerated for the
 * #80 accent refit: the former henley (consolidated in #201) and flannel-2
 * entries no longer drift (the refit made those colors the new baseline), so
 * the Burgundy-stripping edit moved onto flannel #1.
 */
const RECOLORS_BY_ID: Record<string, string> = {
  "starter-light-cool-base-tops-crewneck-tee-4": "Pine Green",
  "starter-light-cool-base-tops-short-sleeve-shirt-2": "Dusty Blue",
  "starter-light-cool-base-tops-flannel-2": "Powder Pink",
  "starter-light-cool-base-tops-polo": "Powder Pink",
  "starter-light-cool-layers-sweater": "Powder Pink",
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

/**
 * The full-fixture drift rows in display order (one actionable row per
 * drifted piece; all `Need`, so the stable status sort is the plan order).
 * Drives the triage-queue and exact-button-name expectations (#110).
 */
const DRIFT_ROWS: readonly {
  id: string;
  title: string;
  from: string;
  to: string;
}[] = [
  {
    id: "starter-light-cool-base-tops-flannel-2",
    title: "Powder Pink Flannel Shirt",
    from: "Powder Pink",
    to: "Burgundy",
  },
  {
    id: "starter-light-cool-base-tops-short-sleeve-shirt-2",
    title: "Dusty Blue Short-Sleeve Button-Up",
    from: "Dusty Blue",
    to: "Powder Pink",
  },
  {
    id: "starter-light-cool-layers-sweater",
    title: "Powder Pink Sweater",
    from: "Powder Pink",
    to: "Burgundy",
  },
  {
    id: "starter-light-cool-bottoms-lounge-shorts",
    title: "Charcoal Lounge Shorts",
    from: "Charcoal",
    to: "Light Gray",
  },
  {
    id: "starter-light-cool-base-tops-crewneck-tee-4",
    title: "Pine Green T-Shirt",
    from: "Pine Green",
    to: "Sage",
  },
  {
    id: "starter-light-cool-base-tops-polo",
    title: "Powder Pink Polo",
    from: "Powder Pink",
    to: "Dusty Blue",
  },
  {
    id: "starter-light-cool-accessories-watch",
    title: "Light Gray Watch",
    from: "Light Gray",
    to: "Brushed Steel",
  },
];

const FULL_TRIAGE_QUEUE: readonly string[] = DRIFT_ROWS.map((row) => row.id);

function SeedDriftHarness({
  initialState,
  onSelectItemSpy,
  onRecolorItemsSpy,
  onMarkColorEditedSpy,
  deferRecolorApplication,
}: {
  initialState: AppState;
  onSelectItemSpy?:
    | ((item: WardrobeItem, triageQueueIds?: readonly string[]) => void)
    | undefined;
  onRecolorItemsSpy?:
    | ((updates: readonly ItemColorUpdate[]) => void)
    | undefined;
  onMarkColorEditedSpy?: ((id: string) => void) | undefined;
  deferRecolorApplication?: boolean | undefined;
}) {
  const [state, setState] = useState<AppState>(initialState);
  const handleSelectItem = (
    item: WardrobeItem,
    triageQueueIds?: readonly string[],
  ) => {
    onSelectItemSpy?.(item, triageQueueIds);
  };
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
    onSelectItem: onSelectItemSpy ? handleSelectItem : undefined,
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
    ).filter((item) => item.colorName !== "Pine Green");
    render(
      createElement(SeedDriftHarness, {
        initialState: buildState(balancedItems, { colorAppetite: "balanced" }),
      }),
    );

    expect(screen.queryByText(/earlier capsule/i)).toBeNull();
    expect(
      screen.getByText("Pine Green is in your palette but not your wardrobe."),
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
        node.textContent?.includes("Kept as-is"),
    );
    expect(seededCopies.length).toBeGreaterThanOrEqual(2);

    // Keep dismisses the representative; another Owned piece takes over and
    // the row count stays at four — focus must still return to the toggle.
    const keepButtons = within(panel).getAllByRole("button", {
      name: /^Keep .+ as-is$/,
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
    // Six unique target swatches (Burgundy, Powder Pink, Light Gray, Sage,
    // Dusty Blue, Brushed Steel), all within the dot cap.
    expect(
      toggle.querySelectorAll('span[aria-hidden="true"] span'),
    ).toHaveLength(6);
    unmount();
  });

  it("renders the unified split-affordance row anatomy with exact Update and Keep names (#110)", () => {
    render(
      createElement(SeedDriftHarness, {
        initialState: buildState(recolorStarter()),
      }),
    );

    const { panel } = expandSeedDriftDisclosure();

    for (const row of DRIFT_ROWS) {
      const rowElement = getSeedDriftRow(panel, row.title);
      // Shared row shell: split affordances stretch across the row.
      expect(rowElement.className).toContain("items-stretch");
      expect(rowElement.className).toContain("pr-1.5");

      // Main region: an accessible name anchored at the title (rowTitlePattern
      // excludes Update/Keep, whose names start with "Update"/"Keep").
      const mainButton = within(rowElement).getByRole("button", {
        name: rowTitlePattern(row.title),
      });
      expect(mainButton.classList.contains("min-h-11")).toBe(true);
      expect(mainButton.tagName).toBe("BUTTON");

      // Main content: illustration tile, status badge, and from-to line.
      expect(rowElement.querySelector("svg")).not.toBeNull();
      expect(rowElement.textContent ?? "").toContain("Need");
      expect(rowElement.textContent ?? "").toContain(row.from);
      expect(rowElement.textContent ?? "").toContain(row.to);

      // Trailing split affordances carry exact, title-anchored names.
      const updateButton = within(rowElement).getByRole("button", {
        name: `Update color: ${row.title} to ${row.to}`,
      });
      expect(updateButton.classList.contains("min-h-11")).toBe(true);
      const keepButton = within(rowElement).getByRole("button", {
        name: `Keep ${row.title} as-is`,
      });
      expect(keepButton.classList.contains("min-h-11")).toBe(true);
    }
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
                  title: "Pine Green T-Shirt",
                  colorName: "Pine Green",
                  colorHex: hexFor("Pine Green"),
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
    // K === 1: no bulk trigger, the row's own Update affordance applies
    // directly under its title-anchored accessible name (#110).
    expect(
      within(singlePanel).queryByRole("button", {
        name: /Update \d+ suggested colors/i,
      }),
    ).toBeNull();
    expect(
      within(singlePanel).getByRole("button", {
        name: "Update color: Pine Green T-Shirt to Sage",
      }),
    ).toBeTruthy();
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
    const row = getSeedDriftRow(panel, "Pine Green T-Shirt");
    const updateButton = within(row).getByRole("button", {
      name: "Update color: Pine Green T-Shirt to Sage",
    });
    expect(updateButton.classList.contains("min-h-11")).toBe(true);

    fireEvent.click(updateButton);

    expect(recolorSpy).toHaveBeenCalledTimes(1);
    expect(recolorSpy).toHaveBeenCalledWith([
      {
        id: "starter-light-cool-base-tops-crewneck-tee-4",
        colorName: "Sage",
        colorHex: hexFor("Sage"),
        title: "Sage T-Shirt",
      },
    ]);
    expect(within(panel).queryByText("Pine Green T-Shirt")).toBeNull();
    // The old per-row provenance prose is replaced by the panel intro (#110).
    expect(
      within(panel).queryByText(
        /Capsule colors were updated after this piece was added/,
      ),
    ).toBeNull();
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
    const row = getSeedDriftRow(panel, "Pine Green T-Shirt");
    fireEvent.click(
      within(row).getByRole("button", {
        name: "Keep Pine Green T-Shirt as-is",
      }),
    );

    expect(markColorEditedSpy).toHaveBeenCalledTimes(1);
    expect(markColorEditedSpy).toHaveBeenCalledWith(
      "starter-light-cool-base-tops-crewneck-tee-4",
    );
    expect(recolorSpy).not.toHaveBeenCalled();
    expect(within(panel).queryByText("Pine Green T-Shirt")).toBeNull();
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
    const ownedRow = getSeedDriftRow(panel, "Powder Pink Sweater");
    // Informational rows keep the from-to line and gain the muted Keep
    // caption; the status lives in the badge, not the prose (#110).
    expect(ownedRow.textContent ?? "").toContain("Powder Pink");
    expect(ownedRow.textContent ?? "").toContain("Burgundy");
    expect(
      within(ownedRow).getByText(
        "Kept as-is. The current version would seed Burgundy.",
      ),
    ).toBeTruthy();
    expect(within(ownedRow).getByText("Owned")).toBeTruthy();
    // The ONLY trailing affordance is Keep — no Update on informational rows.
    const ownedRowButtons = within(ownedRow).getAllByRole("button");
    expect(ownedRowButtons).toHaveLength(1);
    expect(
      within(ownedRow).queryByRole("button", {
        name: "Update color: Powder Pink Sweater to Burgundy",
      }),
    ).toBeNull();

    fireEvent.click(
      within(ownedRow).getByRole("button", {
        name: "Keep Powder Pink Sweater as-is",
      }),
    );

    expect(recolorSpy).not.toHaveBeenCalled();
    expect(container.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);
  });

  it("calls the triage spy from a row's main button with the deduped visible queue (#110)", () => {
    const selectSpy =
      vi.fn<(item: WardrobeItem, triageQueueIds?: readonly string[]) => void>();
    const recolorSpy = vi.fn();
    const markColorEditedSpy = vi.fn();
    render(
      createElement(SeedDriftHarness, {
        initialState: buildState(recolorStarter()),
        onSelectItemSpy: selectSpy,
        onRecolorItemsSpy: recolorSpy,
        onMarkColorEditedSpy: markColorEditedSpy,
      }),
    );

    const { panel } = expandSeedDriftDisclosure();
    const row = getSeedDriftRow(panel, "Pine Green T-Shirt");
    // The Update and Keep affordances exist, so the main-button query below
    // is a genuine disambiguation: rowTitlePattern anchors at the title and
    // matches neither "Update ..." nor "Keep ... as-is".
    expect(
      within(row).getByRole("button", {
        name: "Update color: Pine Green T-Shirt to Sage",
      }),
    ).toBeTruthy();
    expect(
      within(row).getByRole("button", {
        name: "Keep Pine Green T-Shirt as-is",
      }),
    ).toBeTruthy();

    fireEvent.click(
      within(row).getByRole("button", {
        name: rowTitlePattern("Pine Green T-Shirt"),
      }),
    );

    expect(selectSpy).toHaveBeenCalledTimes(1);
    const firstCall = selectSpy.mock.calls[0];
    if (!firstCall) {
      throw new Error("Expected triage spy call");
    }
    const [selectedItem, queueIds] = firstCall;
    expect(selectedItem.id).toBe("starter-light-cool-base-tops-crewneck-tee-4");
    // The full fixture renders one row per item, so the deduped visible
    // queue equals the row ids in display order.
    expect(queueIds).toEqual(FULL_TRIAGE_QUEUE);
    expect(recolorSpy).not.toHaveBeenCalled();
    expect(markColorEditedSpy).not.toHaveBeenCalled();
  });

  it("filters drift rows by status pills and falls back to All when a filtered status empties (#110)", () => {
    const selectSpy =
      vi.fn<(item: WardrobeItem, triageQueueIds?: readonly string[]) => void>();
    render(
      createElement(SeedDriftHarness, {
        initialState: buildState(
          recolorStarter({ "starter-light-cool-layers-sweater": "Owned" }),
        ),
        onSelectItemSpy: selectSpy,
      }),
    );

    const toggle = screen.getByRole("button", {
      name: /7 pieces match an earlier capsule version/i,
    });
    const { panel } = expandSeedDriftDisclosure();

    // Two statuses present: All plus one pill per present status.
    expect(within(panel).getByRole("button", { name: "All (7)" })).toBeTruthy();
    expect(
      within(panel).getByRole("button", { name: "Owned (1)" }),
    ).toBeTruthy();
    expect(
      within(panel).getByRole("button", { name: "Need (6)" }),
    ).toBeTruthy();

    fireEvent.click(within(panel).getByRole("button", { name: "Owned (1)" }));
    expect(
      within(panel)
        .getByRole("button", { name: "Owned (1)" })
        .getAttribute("aria-pressed"),
    ).toBe("true");
    // Filtering affects rows and the triage queue — never header counts or
    // swatch dots.
    expect((toggle.textContent ?? "").includes("1 Owned · 6 Need")).toBe(true);
    expect(
      toggle.querySelectorAll('span[aria-hidden="true"] span'),
    ).toHaveLength(6);
    expect(within(panel).getAllByRole("listitem")).toHaveLength(1);
    expect(within(panel).queryByText("Pine Green T-Shirt")).toBeNull();

    // The visible-only queue: the Owned informational row's main button.
    fireEvent.click(
      within(panel).getByRole("button", {
        name: rowTitlePattern("Powder Pink Sweater"),
      }),
    );
    expect(selectSpy).toHaveBeenCalledTimes(1);
    const firstCall = selectSpy.mock.calls[0];
    if (!firstCall) {
      throw new Error("Expected triage spy call");
    }
    expect(firstCall[1]).toEqual(["starter-light-cool-layers-sweater"]);

    // Stale-filter fallback: keeping the only Owned row empties that status,
    // so the filter falls back to All and every remaining row renders.
    fireEvent.click(
      within(panel).getByRole("button", {
        name: "Keep Powder Pink Sweater as-is",
      }),
    );
    expect(within(panel).getAllByRole("listitem")).toHaveLength(6);
    expect(
      within(panel).queryByRole("button", { name: "Owned (0)" }),
    ).toBeNull();
    for (const row of DRIFT_ROWS) {
      if (row.id === "starter-light-cool-layers-sweater") {
        continue;
      }
      expect(within(panel).queryByText(row.title)).not.toBeNull();
    }
  });

  it("renders the three drift intro variants and never leaks the off-palette intro (#110)", () => {
    const DRIFT_INTRO_BASE =
      "The starter capsule for Light Cool was updated after some of these pieces were added.";
    const bothHandlersIntro = `${DRIFT_INTRO_BASE} Select any piece to review it, or Update color to apply the suggestion. Keep a piece to leave it as-is. Kept pieces leave this list.`;
    const selectOnlyIntro = `${DRIFT_INTRO_BASE} Select any piece to review it.`;
    const neitherIntro = DRIFT_INTRO_BASE;
    const items = recolorStarter();
    const state = buildState(items);

    // Both handlers present (harness): full guided intro.
    const withBoth = render(
      createElement(SeedDriftHarness, { initialState: state }),
    );
    const bothPanel = expandSeedDriftDisclosure().panel;
    expect(within(bothPanel).getByText(bothHandlersIntro)).toBeTruthy();
    expect(
      within(bothPanel).queryByText(
        /Items stay untouched when you switch palettes/,
      ),
    ).toBeNull();
    withBoth.unmount();

    // Neither handler: quiet disclosure intro.
    const { unmount: unmountNeither } = render(
      createElement(ReferenceView, {
        state,
        onUpdateProfile: vi.fn(),
        onResetAndReseed: vi.fn(),
        onSyncRoutine: vi.fn(),
        onExportJson: () => "{}",
        onImportJson: () => ({ ok: true as const, state }),
      }),
    );
    const neitherPanel = expandSeedDriftDisclosure().panel;
    expect(within(neitherPanel).getByText(neitherIntro)).toBeTruthy();
    expect(
      within(neitherPanel).queryByText(
        /Items stay untouched when you switch palettes/,
      ),
    ).toBeNull();
    unmountNeither();

    // Select-only: review guidance without the recolor/Keep clauses.
    render(
      createElement(ReferenceView, {
        state,
        onUpdateProfile: vi.fn(),
        onResetAndReseed: vi.fn(),
        onSyncRoutine: vi.fn(),
        onExportJson: () => "{}",
        onImportJson: () => ({ ok: true as const, state }),
        onSelectItem: vi.fn(),
      }),
    );
    const selectOnlyPanel = expandSeedDriftDisclosure().panel;
    expect(within(selectOnlyPanel).getByText(selectOnlyIntro)).toBeTruthy();
    expect(
      within(selectOnlyPanel).queryByText(
        /Items stay untouched when you switch palettes/,
      ),
    ).toBeNull();
  });

  it("caps the drift row list with the shared scrollable list anatomy (#110)", () => {
    render(
      createElement(SeedDriftHarness, {
        initialState: buildState(recolorStarter()),
      }),
    );

    const { panel } = expandSeedDriftDisclosure();
    const list = within(panel).getByRole("list", {
      name: "Pieces matching an earlier capsule version",
    });
    expect(list.getAttribute("tabindex")).toBe("0");
    expect(list.className).toContain("max-h-96");
    expect(list.className).toContain("focus-visible:ring-ink");
    // Single column on BOTH disclosures — no sm:grid-cols-2 split here.
    expect(list.className).toContain("grid-cols-1");
    expect(list.className).not.toContain("sm:grid-cols-2");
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
    const rowList = within(panel).getByRole("list", {
      name: "Pieces matching an earlier capsule version",
    });
    const bulkTrigger = within(panel).getByRole("button", {
      name: "Update 7 suggested colors",
    });
    // The bulk trigger trails the row list in DOM order (#110).
    expect(
      rowList.compareDocumentPosition(bulkTrigger) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    fireEvent.click(bulkTrigger);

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
      ["Pine Green T-Shirt", "Pine Green", "Sage"],
      ["Powder Pink Flannel Shirt", "Powder Pink", "Burgundy"],
      ["Dusty Blue Short-Sleeve Button-Up", "Dusty Blue", "Powder Pink"],
      ["Powder Pink Sweater", "Powder Pink", "Burgundy"],
      // #116: with the knit-native lounge pool, the Charcoal edit on
      // lounge-shorts (seeded Light Gray) leaves Light Gray as the type's
      // deficit — the observed suggested swatch, not Slate Blue.
      ["Charcoal Lounge Shorts", "Charcoal", "Light Gray"],
      ["Powder Pink Polo", "Powder Pink", "Dusty Blue"],
      ["Light Gray Watch", "Light Gray", "Brushed Steel"],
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
        "starter-light-cool-base-tops-flannel-2",
        "Burgundy",
        "Burgundy Flannel Shirt",
      ],
      [
        "starter-light-cool-base-tops-short-sleeve-shirt-2",
        "Powder Pink",
        "Powder Pink Short-Sleeve Button-Up",
      ],
      ["starter-light-cool-layers-sweater", "Burgundy", "Burgundy Sweater"],
      // #116: observed suggested swatch for the recolored lounge shorts is
      // the Light Gray deficit (knit-native pool), not Slate Blue.
      [
        "starter-light-cool-bottoms-lounge-shorts",
        "Light Gray",
        "Light Gray Lounge Shorts",
      ],
      ["starter-light-cool-base-tops-crewneck-tee-4", "Sage", "Sage T-Shirt"],
      ["starter-light-cool-base-tops-polo", "Dusty Blue", "Dusty Blue Polo"],
      [
        "starter-light-cool-accessories-watch",
        "Brushed Steel",
        "Brushed Steel Watch",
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
    const rowList = within(panel).getByRole("list", {
      name: "Pieces matching an earlier capsule version",
    });
    const bulkTrigger = within(panel).getByRole("button", {
      name: "Update 7 suggested colors",
    });
    // The bulk trigger trails the row list in DOM order (#110).
    expect(
      rowList.compareDocumentPosition(bulkTrigger) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    fireEvent.click(bulkTrigger);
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
    // The gap renders as prose, never as an interactive control. (#110's
    // title-anchored row anatomy legitimately puts the suggested swatch name
    // inside row main/Update button names, so a `/Burgundy/i` button-name
    // regex can no longer stand in for this contract.)
    const gapLine = within(panel).getByText(
      "Burgundy is in your palette but not your wardrobe.",
    );
    expect(gapLine.tagName).toBe("P");
    unmount();

    const representedItems: WardrobeItem[] = [
      ...recolorStarter().filter(
        (item) => item.id !== "starter-light-cool-base-tops-crewneck-tee-4",
      ),
      {
        id: "manual-burgundy-1",
        title: "Burgundy T-Shirt",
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

  it("offers the current-capsule drift chip on a drifted in-palette piece in ItemDetailSheet (#110)", () => {
    const scrollToSpy = vi
      .spyOn(window, "scrollTo")
      .mockImplementation(() => {});

    try {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify(buildState(recolorStarter())),
      );

      render(createElement(App));

      // Default tab is Wardrobe; open the drifted starter card.
      fireEvent.click(
        screen.getByRole("button", {
          name: rowTitlePattern("Pine Green T-Shirt"),
        }),
      );

      const dialog = screen.getByRole("dialog");
      // The piece is in-palette, so the DRIFT chip (not the off-palette chip)
      // carries the current-capsule suggestion.
      expect(within(dialog).getByText(/Current capsule suggests/)).toBeTruthy();
      const useButton = within(dialog).getByRole("button", {
        name: "Use Sage",
      });
      expect(useButton.classList.contains("min-h-11")).toBe(true);

      fireEvent.click(useButton);

      // The suggestion applies to the draft: the color label reads Sage.
      // (Save is intentionally not asserted here.)
      expect(
        within(dialog).getByText(
          (_content, element) =>
            element?.tagName === "P" && element.textContent === "Sage",
        ),
      ).toBeTruthy();
    } finally {
      scrollToSpy.mockRestore();
    }
  });

  it("offers no chip at all for an undrifted in-palette starter piece (#110)", () => {
    const scrollToSpy = vi
      .spyOn(window, "scrollTo")
      .mockImplementation(() => {});

    try {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify(buildState(recolorStarter())),
      );

      const undrifted = buildStarterCapsule(
        PALETTE_ID,
        DEFAULT_STARTER_ROUTINE,
        APPETITE,
        undefined,
        TRACK,
      ).find((item) => item.id === "starter-light-cool-base-tops-crewneck-tee");
      if (!undrifted) {
        throw new Error("Expected an undrifted starter tee");
      }

      render(createElement(App));

      fireEvent.click(
        screen.getByRole("button", { name: rowTitlePattern(undrifted.title) }),
      );

      const dialog = screen.getByRole("dialog");
      expect(within(dialog).queryByText(/Current capsule suggests/)).toBeNull();
      expect(within(dialog).queryByText(/Suggested in|Closest in/)).toBeNull();
    } finally {
      scrollToSpy.mockRestore();
    }
  });

  it("keeps the drift and off-palette chips mutually exclusive in ItemDetailSheet (#110)", () => {
    const scrollToSpy = vi
      .spyOn(window, "scrollTo")
      .mockImplementation(() => {});

    try {
      const rust = SWATCH_CATALOG.rust;
      const items = recolorStarter().map((item) =>
        item.id === "starter-light-cool-base-tops-crewneck-tee"
          ? {
              ...item,
              title: "Rust T-Shirt",
              colorName: "Rust",
              colorHex: rust.hex,
            }
          : item,
      );
      // The recolored tee genuinely sits outside the active palette.
      expect(
        findOffPaletteItems(items, palette).some(
          (item) => item.id === "starter-light-cool-base-tops-crewneck-tee",
        ),
      ).toBe(true);
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify(buildState(items)),
      );

      render(createElement(App));

      fireEvent.click(
        screen.getByRole("button", {
          name: rowTitlePattern("Rust T-Shirt"),
        }),
      );

      const dialog = screen.getByRole("dialog");
      // Off-palette piece: the off-palette chip renders and the drift chip
      // never does — at most one chip can ever be visible.
      expect(within(dialog).getByText(/Suggested in|Closest in/)).toBeTruthy();
      expect(within(dialog).queryByText(/Current capsule suggests/)).toBeNull();
    } finally {
      scrollToSpy.mockRestore();
    }
  });

  it("withdraws the drift chip when the draft silhouette changes (#110 review)", () => {
    const scrollToSpy = vi
      .spyOn(window, "scrollTo")
      .mockImplementation(() => {});

    try {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify(buildState(recolorStarter())),
      );

      render(createElement(App));

      fireEvent.click(
        screen.getByRole("button", {
          name: rowTitlePattern("Pine Green T-Shirt"),
        }),
      );

      const dialog = screen.getByRole("dialog");
      expect(within(dialog).getByText(/Current capsule suggests/)).toBeTruthy();

      // The plan's rows describe the SAVED garment; changing the draft's
      // silhouette (which touches only the draft) must invalidate the chip.
      const silhouetteGroup = within(dialog).getByRole("group", {
        name: "Silhouette",
      });
      const otherSilhouette = Array.from(
        within(silhouetteGroup).getAllByRole("button"),
      ).find((button) => button.getAttribute("aria-pressed") !== "true");
      if (!otherSilhouette) {
        throw new Error("Expected another selectable silhouette in the group");
      }
      fireEvent.click(otherSilhouette);

      expect(within(dialog).queryByText(/Current capsule suggests/)).toBeNull();
    } finally {
      scrollToSpy.mockRestore();
    }
  });

  it("keeps a title the user edited before applying the drift suggestion (#110 review)", () => {
    const scrollToSpy = vi
      .spyOn(window, "scrollTo")
      .mockImplementation(() => {});

    try {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify(buildState(recolorStarter())),
      );

      render(createElement(App));

      fireEvent.click(
        screen.getByRole("button", {
          name: rowTitlePattern("Pine Green T-Shirt"),
        }),
      );

      const dialog = screen.getByRole("dialog");
      const titleInput = within(dialog).getByLabelText(
        /Title/i,
      ) as HTMLInputElement;
      fireEvent.change(titleInput, { target: { value: "Weekend tee" } });

      fireEvent.click(within(dialog).getByRole("button", { name: "Use Sage" }));

      // Custom titles are never overwritten by the suggestion's default
      // title conversion; the color still applies.
      expect(titleInput.value).toBe("Weekend tee");
      expect(
        within(dialog).getByText(
          (_content, element) =>
            element?.tagName === "P" && element.textContent === "Sage",
        ),
      ).toBeTruthy();
    } finally {
      scrollToSpy.mockRestore();
    }
  });
});
