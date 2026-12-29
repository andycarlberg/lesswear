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
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../src/App";
import { ItemDetailSheet } from "../src/components/ItemDetailSheet";
import { OnboardingView } from "../src/components/OnboardingView";
import { WardrobeView } from "../src/components/WardrobeView";
import { DEFAULT_STARTER_ROUTINE } from "../src/data/routineOptions";
import { useWardrobeStore } from "../src/hooks/useWardrobeStore";
import {
  clearOnboardingDraft,
  ONBOARDING_DRAFT_RESET_KEY,
} from "../src/lib/onboardingDraft";
import {
  buildSeededCloset,
  buildStarterCapsule,
  computeStarterCounts,
  getStarterTemplates,
  isSockGarmentType,
  planRoutineSync,
  resolvePalette,
  summarizeStarterCapsule,
} from "../src/lib/seeding";
import {
  createDefaultState,
  loadAppState,
  STORAGE_KEY,
  saveAppState,
  validateAppState,
} from "../src/lib/storage";
import { getCuratedColorRanks } from "../src/lib/wardrobeOrder";
import {
  getCategorySizePlaceholders,
  getMetalToneGuidance,
  getPreviewGarmentTypes,
  getWardrobeTrackLabel,
} from "../src/lib/wardrobeTracks";
import {
  type AppState,
  GARMENT_CATEGORY_BY_TYPE,
  GARMENT_LABEL_BY_TYPE,
  GARMENT_TRACKS_BY_TYPE,
  GARMENT_TYPES,
  type GarmentType,
  type ItemStatus,
  type ReferenceProfile,
  SIZABLE_CATEGORIES,
  type StarterRoutine,
  WARDROBE_TRACKS,
  type WardrobeItem,
  type WardrobeTrack,
} from "../src/types/wardrobe";
import { StatefulReferenceTrackHarness } from "./helpers/referenceTrackHarness";

afterEach(() => {
  cleanup();
  clearOnboardingDraft();
  window.localStorage.removeItem(ONBOARDING_DRAFT_RESET_KEY);
});

describe("WardrobeView status distinction", () => {
  it("renders distinct Need, Upgrade, and Owned cards with no exposed hex codes", () => {
    const items: WardrobeItem[] = [
      {
        id: "item-need",
        title: "Navy Chinos",
        category: "Bottoms",
        garmentType: "chinos",
        colorName: "Navy",
        colorHex: "#1E2A3A",
        season: "Year-Round",
        status: "Need",
        notes: "",
      },
      {
        id: "item-upgrade",
        title: "Soft White Tee",
        category: "Base Tops",
        garmentType: "crewneck-tee",
        colorName: "Soft White",
        colorHex: "#EFEDE8",
        season: "Warm",
        status: "Upgrade",
        notes: "",
      },
      {
        id: "item-owned",
        title: "Olive Overshirt",
        category: "Layers & Outerwear",
        garmentType: "overshirt",
        colorName: "Olive",
        colorHex: "#555D4D",
        season: "Cold",
        status: "Owned",
        notes: "",
      },
    ];

    const { container } = render(
      createElement(WardrobeView, {
        items,
        onSelectItem: () => {},
        onAddItem: () => {},
        onSetStatus: () => {},
        onAdjustSockOwned: vi.fn(),
      }),
    );

    expect(container.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);
    expect(container.querySelectorAll("button button")).toHaveLength(0);

    const needCard = screen.getByText("Navy Chinos").closest("article");
    const upgradeCard = screen.getByText("Soft White Tee").closest("article");
    const ownedCard = screen.getByText("Olive Overshirt").closest("article");

    expect(needCard).not.toBeNull();
    expect(upgradeCard).not.toBeNull();
    expect(ownedCard).not.toBeNull();
    if (!needCard || !upgradeCard || !ownedCard) {
      return;
    }

    expect(needCard.className).toContain("border-dashed");
    expect(upgradeCard.className).not.toContain("border-dashed");
    expect(ownedCard.className).not.toContain("border-dashed");

    const needToggle = screen.getByRole("button", {
      name: "Change Navy Chinos status from Need to Owned",
    });
    const upgradeToggle = screen.getByRole("button", {
      name: "Change Soft White Tee status from Upgrade to Need",
    });
    const ownedToggle = screen.getByRole("button", {
      name: "Change Olive Overshirt status from Owned to Upgrade",
    });

    for (const toggle of [needToggle, upgradeToggle, ownedToggle]) {
      expect(toggle.className).toContain("min-h-11");
      expect(toggle.className).toContain("w-full");
    }
    expect(ownedToggle.textContent).toContain("Owned");

    const needBadges = Array.from(needCard.querySelectorAll("span")).filter(
      (el) => el.textContent === "Need",
    );
    expect(needBadges).toHaveLength(1);
    expect(needCard.querySelectorAll("svg text")).toHaveLength(0);
    expect(needCard.querySelectorAll("svg [stroke-dasharray]")).toHaveLength(0);

    const needFillElements = Array.from(
      needCard.querySelectorAll("svg [fill-opacity]"),
    );
    expect(needFillElements.length).toBeGreaterThan(0);
    for (const el of needFillElements) {
      expect(el.getAttribute("fill-opacity")).toBe("1");
      expect(el.getAttribute("fill")).toBe("#1E2A3A");
    }

    const upgradeBadges = Array.from(
      upgradeCard.querySelectorAll("span"),
    ).filter((el) => el.textContent === "Upgrade");
    expect(upgradeBadges).toHaveLength(1);

    const ownedStatusBadges = Array.from(
      ownedCard.querySelectorAll("span"),
    ).filter((el) => el.textContent === "Need" || el.textContent === "Upgrade");
    expect(ownedStatusBadges).toHaveLength(0);
  });
});

function StatefulWardrobeHarness({
  initialItems,
  onSetStatusSpy,
}: {
  initialItems: readonly WardrobeItem[];
  onSetStatusSpy: (id: string, nextStatus: ItemStatus) => void;
}) {
  const [items, setItems] = useState<readonly WardrobeItem[]>(initialItems);

  return createElement(WardrobeView, {
    items,
    onSelectItem: () => {},
    onAddItem: () => {},
    onSetStatus: (id, nextStatus) => {
      onSetStatusSpy(id, nextStatus);
      setItems((prev) =>
        prev.map((item) =>
          item.id === id ? { ...item, status: nextStatus } : item,
        ),
      );
    },
    onAdjustSockOwned: () => {},
  });
}

describe("WardrobeView grid status cycling", () => {
  const sampleItems: WardrobeItem[] = [
    {
      id: "item-need",
      title: "Navy Chinos",
      category: "Bottoms",
      garmentType: "chinos",
      colorName: "Navy",
      colorHex: "#1E2A3A",
      season: "Year-Round",
      status: "Need",
      notes: "",
    },
    {
      id: "item-owned",
      title: "Olive Overshirt",
      category: "Layers & Outerwear",
      garmentType: "overshirt",
      colorName: "Olive",
      colorHex: "#555D4D",
      season: "Cold",
      status: "Owned",
      notes: "",
    },
    {
      id: "item-upgrade",
      title: "Soft White Tee",
      category: "Base Tops",
      garmentType: "crewneck-tee",
      colorName: "Soft White",
      colorHex: "#EFEDE8",
      season: "Warm",
      status: "Upgrade",
      notes: "",
    },
  ];

  it("cycles Need -> Owned -> Upgrade -> Need without opening details, and opens details on card click", () => {
    const onSelectItem = vi.fn();
    const onSetStatus = vi.fn();

    render(
      createElement(WardrobeView, {
        items: sampleItems,
        onSelectItem,
        onAddItem: () => {},
        onSetStatus,
        onAdjustSockOwned: vi.fn(),
      }),
    );

    fireEvent.click(
      screen.getByRole("button", {
        name: "Change Navy Chinos status from Need to Owned",
      }),
    );
    expect(onSetStatus).toHaveBeenNthCalledWith(1, "item-need", "Owned");
    expect(onSelectItem).not.toHaveBeenCalled();

    const liveRegion = screen.getByRole("status");
    expect(liveRegion.textContent).toBe("Navy Chinos marked as Owned.");

    fireEvent.click(
      screen.getByRole("button", {
        name: "Change Olive Overshirt status from Owned to Upgrade",
      }),
    );
    expect(onSetStatus).toHaveBeenNthCalledWith(2, "item-owned", "Upgrade");
    expect(liveRegion.textContent).toBe("Olive Overshirt marked as Upgrade.");

    fireEvent.click(
      screen.getByRole("button", {
        name: "Change Soft White Tee status from Upgrade to Need",
      }),
    );
    expect(onSetStatus).toHaveBeenNthCalledWith(3, "item-upgrade", "Need");
    expect(liveRegion.textContent).toBe("Soft White Tee marked as Need.");
    expect(onSelectItem).not.toHaveBeenCalled();

    // When statusFilter is "All", no Undo banner is shown
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();

    // Clicking the main card button opens details without changing status
    const detailButton = screen.getByText("Navy Chinos").closest("button");
    expect(detailButton).not.toBeNull();
    if (!detailButton) {
      return;
    }
    fireEvent.click(detailButton);
    expect(onSelectItem).toHaveBeenCalledTimes(1);
    expect(onSelectItem).toHaveBeenCalledWith(sampleItems[0]);
    expect(onSetStatus).toHaveBeenCalledTimes(3);
  });

  it("shows an accessible Undo notice and manages focus when toggling hides an item under an active status filter", () => {
    const onSetStatusSpy = vi.fn();

    render(
      createElement(StatefulWardrobeHarness, {
        initialItems: sampleItems,
        onSetStatusSpy,
      }),
    );

    fireEvent.click(screen.getByRole("button", { name: "Need" }));
    expect(screen.getByText("Navy Chinos")).toBeTruthy();

    const needToggle = screen.getByRole("button", {
      name: "Change Navy Chinos status from Need to Owned",
    });
    needToggle.focus();
    expect(document.activeElement).toBe(needToggle);

    fireEvent.click(needToggle);

    expect(onSetStatusSpy).toHaveBeenCalledWith("item-need", "Owned");
    expect(screen.queryByText("Navy Chinos")).toBeNull();
    expect(screen.getByText("Marked Navy Chinos as Owned")).toBeTruthy();

    const undoButton = screen.getByRole("button", { name: "Undo" });
    expect(undoButton.className).toContain("min-h-11");
    expect(document.activeElement).toBe(undoButton);

    fireEvent.click(undoButton);
    expect(onSetStatusSpy).toHaveBeenLastCalledWith("item-need", "Need");
    expect(screen.getByText("Navy Chinos")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
    expect(document.activeElement).toBe(
      screen.getByRole("button", {
        name: "Change Navy Chinos status from Need to Owned",
      }),
    );
  });

  it("keeps focus on visible card status button and falls back cleanly if Undo target is hidden by season filter", () => {
    const onSetStatusSpy = vi.fn();

    render(
      createElement(StatefulWardrobeHarness, {
        initialItems: sampleItems,
        onSetStatusSpy,
      }),
    );

    const statusButton = screen.getByRole("button", {
      name: "Change Navy Chinos status from Need to Owned",
    });
    statusButton.focus();
    fireEvent.click(statusButton);

    const updatedStatusButton = screen.getByRole("button", {
      name: "Change Navy Chinos status from Owned to Upgrade",
    });
    expect(document.activeElement).toBe(updatedStatusButton);

    // Cycle Navy Chinos back to Need while still on All (Owned -> Upgrade -> Need)
    fireEvent.click(updatedStatusButton);
    fireEvent.click(
      screen.getByRole("button", {
        name: "Change Navy Chinos status from Upgrade to Need",
      }),
    );

    // Filter to Need, cycle Navy Chinos out, switch season filter so restored item stays hidden, then click Undo
    const needFilterButton = screen.getByRole("button", { name: "Need" });
    fireEvent.click(needFilterButton);

    const needToggle = screen.getByRole("button", {
      name: "Change Navy Chinos status from Need to Owned",
    });
    needToggle.focus();
    fireEvent.click(needToggle);

    // Switch season filter to Warm so Navy Chinos (Year-Round) remains hidden after Undo
    fireEvent.click(screen.getByRole("button", { name: "Warm" }));

    const undoButton = screen.getByRole("button", { name: "Undo" });
    undoButton.focus();
    fireEvent.click(undoButton);

    expect(screen.queryByText("Navy Chinos")).toBeNull();
    expect(document.activeElement).toBe(needFilterButton);
  });
});

// Issue #109: a stateful harness so the adjustment really moves the item —
// the optimistic announcement/focus path in handleAdjustSockCount must not
// be what the assertions observe; the card must genuinely leave the filter.
function SockAdjustmentHarness({
  initialItems,
}: {
  initialItems: WardrobeItem[];
}) {
  const [items, setItems] = useState(initialItems);
  return createElement(WardrobeView, {
    items,
    onSelectItem: () => {},
    onAddItem: () => {},
    onSetStatus: () => {},
    onAdjustSockOwned: (id: string, delta: number) =>
      setItems((previous) =>
        previous.map((item) => {
          if (item.id !== id) return item;
          const ownedPairs = Math.min(
            Math.max((item.ownedCount ?? 0) + delta, 0),
            Math.max(item.targetCount ?? 0, item.ownedCount ?? 0),
          );
          return {
            ...item,
            ownedCount: ownedPairs,
            status: ownedPairs >= (item.targetCount ?? 0) ? "Owned" : "Need",
          } satisfies WardrobeItem;
        }),
      ),
  });
}

describe("WardrobeView sock pair stepper contract (#109)", () => {
  function sockItem(overrides: Partial<WardrobeItem>): WardrobeItem {
    return {
      id: "sock-crew",
      title: "Charcoal Crew Socks",
      category: "Accessories",
      garmentType: "crew-socks",
      colorName: "Charcoal",
      colorHex: "#363B40",
      season: "Year-Round",
      status: "Need",
      notes: "",
      ownedCount: 0,
      targetCount: 5,
      ...overrides,
    };
  }

  const sockCards: WardrobeItem[] = [
    // Partially-owned Need group: both steppers enabled.
    sockItem({ id: "sock-partial", ownedCount: 2, targetCount: 5 }),
    // Zero-owned Need group: the minus stepper is disabled at owned 0.
    sockItem({
      id: "sock-zero",
      title: "Navy No-Show Socks",
      garmentType: "no-show-socks",
      colorName: "Navy",
      colorHex: "#1E2A3A",
      ownedCount: 0,
      targetCount: 4,
    }),
    // Completed group: owned reached the target, so the plus stepper disables.
    sockItem({
      id: "sock-complete",
      title: "Navy Dress Socks",
      garmentType: "dress-socks",
      colorName: "Navy",
      colorHex: "#1E2A3A",
      season: "Year-Round",
      status: "Owned",
      ownedCount: 5,
      targetCount: 5,
    }),
    // A regular non-sock item keeps the status-cycle footer, never a stepper.
    {
      id: "item-need",
      title: "Navy Chinos",
      category: "Bottoms",
      garmentType: "chinos",
      colorName: "Navy",
      colorHex: "#1E2A3A",
      season: "Year-Round",
      status: "Need",
      notes: "",
    },
  ];

  function sockCardByTitle(title: string): HTMLElement {
    const card = screen.getByText(title).closest("article");
    expect(card).not.toBeNull();
    if (!card) {
      throw new Error(`Expected a sock card for ${title}`);
    }
    return card;
  }

  it("renders owned/target pair counts with +/− steppers, aria-disabled edges that stay focusable, and never an Upgrade footer", () => {
    const onAdjustSockOwned = vi.fn();

    render(
      createElement(WardrobeView, {
        items: sockCards,
        onSelectItem: () => {},
        onAddItem: () => {},
        onSetStatus: () => {},
        onAdjustSockOwned,
      }),
    );

    const partialCard = sockCardByTitle("Charcoal Crew Socks");
    expect(within(partialCard).getByText(/2 \/ 5/)).toBeTruthy();
    const addButton = within(partialCard).getByRole("button", {
      name: "Add a pair of Charcoal Crew Socks",
    });
    const removeButton = within(partialCard).getByRole("button", {
      name: "Remove a pair of Charcoal Crew Socks",
    });
    expect(addButton.classList.contains("min-h-11")).toBe(true);
    expect(removeButton.classList.contains("min-h-11")).toBe(true);
    // Steppers use aria-disabled (not disabled) so the focused button stays
    // focusable at its limit; the handler guards the bound instead.
    expect((addButton as HTMLButtonElement).disabled).toBe(false);
    expect((removeButton as HTMLButtonElement).disabled).toBe(false);
    expect(addButton.getAttribute("aria-disabled")).toBe("false");
    expect(removeButton.getAttribute("aria-disabled")).toBe("false");

    fireEvent.click(addButton);
    expect(onAdjustSockOwned).toHaveBeenCalledTimes(1);
    expect(onAdjustSockOwned).toHaveBeenCalledWith("sock-partial", 1);

    // Zero-owned Need group: minus aria-disabled at owned 0 (still
    // focusable, clicks guarded), plus enabled.
    const zeroCard = sockCardByTitle("Navy No-Show Socks");
    expect(within(zeroCard).getByText(/0 \/ 4/)).toBeTruthy();
    const zeroRemove = within(zeroCard).getByRole("button", {
      name: "Remove a pair of Navy No-Show Socks",
    }) as HTMLButtonElement;
    expect(zeroRemove.disabled).toBe(false);
    expect(zeroRemove.getAttribute("aria-disabled")).toBe("true");
    // The OPPOSITE stepper stays enabled at the limit: both buttons must
    // never read aria-disabled simultaneously, or the available action
    // would be reported disabled to assistive technology.
    expect(
      (
        within(zeroCard).getByRole("button", {
          name: "Add a pair of Navy No-Show Socks",
        }) as HTMLButtonElement
      ).getAttribute("aria-disabled"),
    ).toBe("false");

    // Completed group: plus aria-disabled once owned >= target.
    const completeCard = sockCardByTitle("Navy Dress Socks");
    expect(within(completeCard).getByText(/5 \/ 5/)).toBeTruthy();
    const completeAdd = within(completeCard).getByRole("button", {
      name: "Add a pair of Navy Dress Socks",
    }) as HTMLButtonElement;
    expect(completeAdd.disabled).toBe(false);
    expect(completeAdd.getAttribute("aria-disabled")).toBe("true");
    const completeRemove = within(completeCard).getByRole("button", {
      name: "Remove a pair of Navy Dress Socks",
    }) as HTMLButtonElement;
    expect(completeRemove.disabled).toBe(false);
    expect(completeRemove.getAttribute("aria-disabled")).toBe("false");

    // Sock cards carry no status-cycle footer and never render an Upgrade
    // label; the regular card keeps the cycle footer.
    for (const title of [
      "Charcoal Crew Socks",
      "Navy No-Show Socks",
      "Navy Dress Socks",
    ]) {
      const card = sockCardByTitle(title);
      expect(within(card).queryByText("Upgrade")).toBeNull();
      expect(
        within(card).queryByRole("button", { name: /Change .* status/ }),
      ).toBeNull();
    }
    expect(
      within(sockCardByTitle("Navy Chinos")).getByRole("button", {
        name: "Change Navy Chinos status from Need to Owned",
      }),
    ).toBeTruthy();
  });

  it("restores focus to the active status filter and announces the pair count when an adjustment moves the card out of the Need filter", () => {
    render(
      createElement(SockAdjustmentHarness, {
        initialItems: [sockItem({ ownedCount: 4, targetCount: 5 })],
      }),
    );

    const needFilter = screen.getByRole("button", { name: "Need" });
    fireEvent.click(needFilter);

    const addButton = within(sockCardByTitle("Charcoal Crew Socks")).getByRole(
      "button",
      { name: "Add a pair of Charcoal Crew Socks" },
    );
    addButton.focus();
    fireEvent.click(addButton);

    // The completed group left the Need filter for real: the card unmounts,
    // focus falls back to the active filter control (never the status-only
    // Undo action), and the live region announces the new count.
    expect(screen.queryByText("Charcoal Crew Socks")).toBeNull();
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
    expect(screen.getByRole("status").textContent).toBe(
      "Charcoal Crew Socks: 5 of 5 pairs owned.",
    );
    expect(document.activeElement).toBe(needFilter);
  });

  it("restores focus to the active status filter when a removal drops the card out of the Owned filter", () => {
    render(
      createElement(SockAdjustmentHarness, {
        initialItems: [
          sockItem({ status: "Owned", ownedCount: 5, targetCount: 5 }),
        ],
      }),
    );

    const ownedFilter = screen.getByRole("button", { name: "Owned" });
    fireEvent.click(ownedFilter);

    const removeButton = within(
      sockCardByTitle("Charcoal Crew Socks"),
    ).getByRole("button", { name: "Remove a pair of Charcoal Crew Socks" });
    removeButton.focus();
    fireEvent.click(removeButton);

    // The group is Need again and genuinely left the Owned filter.
    expect(screen.queryByText("Charcoal Crew Socks")).toBeNull();
    expect(screen.getByRole("status").textContent).toBe(
      "Charcoal Crew Socks: 4 of 5 pairs owned.",
    );
    expect(document.activeElement).toBe(ownedFilter);
  });
});

describe("WardrobeView priority sorting", () => {
  it("groups by garment type, ranks curated colors by their slot ahead of allocation suffixes, and ignores status flips", () => {
    // The fixture deliberately inverts suffixes vs slot ranks (-2 carries the
    // slot-3 Charcoal, -3 the slot-2 Soft White): curated color rank must win,
    // per the #73 review finding that allocation history can mint any suffix on
    // any slot.
    const items: WardrobeItem[] = [
      {
        id: "starter-mid-cool-base-tops-crewneck-tee",
        title: "Light Blue Crewneck Tee",
        category: "Base Tops",
        garmentType: "crewneck-tee",
        colorName: "Light Blue",
        colorHex: "#A8BED1",
        season: "Year-Round",
        status: "Need",
        notes: "",
      },
      {
        id: "uuid-custom-tee",
        title: "Rust Crewneck Tee",
        category: "Base Tops",
        garmentType: "crewneck-tee",
        colorName: "Rust",
        colorHex: "#9E4B32",
        season: "Year-Round",
        status: "Need",
        notes: "",
      },
      {
        id: "starter-mid-cool-base-tops-crewneck-tee-3",
        title: "Soft White Crewneck Tee",
        category: "Base Tops",
        garmentType: "crewneck-tee",
        colorName: "Soft White",
        colorHex: "#EFEDE8",
        season: "Year-Round",
        status: "Need",
        notes: "",
      },
      {
        id: "starter-mid-cool-base-tops-crewneck-tee-2",
        title: "Charcoal Crewneck Tee",
        category: "Base Tops",
        garmentType: "crewneck-tee",
        colorName: "Charcoal",
        colorHex: "#363B40",
        season: "Year-Round",
        status: "Need",
        notes: "",
      },
      {
        id: "starter-mid-cool-bottoms-chinos",
        title: "Navy Chinos",
        category: "Bottoms",
        garmentType: "chinos",
        colorName: "Navy",
        colorHex: "#1E2A3A",
        season: "Year-Round",
        status: "Need",
        notes: "",
      },
    ];

    const renderedOrder = (renderItems: readonly WardrobeItem[]) => {
      const { container, unmount } = render(
        createElement(WardrobeView, {
          items: renderItems,
          colorRanks: getCuratedColorRanks("mid-cool"),
          onSelectItem: () => {},
          onAddItem: () => {},
          onSetStatus: () => {},
          onAdjustSockOwned: vi.fn(),
        }),
      );
      const titles = Array.from(container.querySelectorAll("article")).map(
        (article) => article.querySelector("button > span")?.textContent,
      );
      unmount();
      return titles;
    };

    // The fixture deliberately inverts suffixes vs slot ranks (-2 carries the
    // slot-3 Charcoal, -3 the slot-2 Soft White): curated color rank must win,
    // per the #73 review finding that allocation history can mint any suffix on
    // any slot. (Curated mid-cool tee order now leads Light Blue, since
    // menswear tees rate soft-whites niche.)
    expect(renderedOrder(items)).toEqual([
      "Light Blue Crewneck Tee",
      "Charcoal Crewneck Tee",
      "Soft White Crewneck Tee",
      "Rust Crewneck Tee",
      "Navy Chinos",
    ]);

    const flipped = items.map((item) =>
      item.id === "starter-mid-cool-base-tops-crewneck-tee"
        ? { ...item, status: "Owned" as const }
        : item,
    );
    expect(renderedOrder(flipped)).toEqual([
      "Light Blue Crewneck Tee",
      "Charcoal Crewneck Tee",
      "Soft White Crewneck Tee",
      "Rust Crewneck Tee",
      "Navy Chinos",
    ]);
  });
});

describe("3-track UI & silhouette filtering invariants", () => {
  it.each<{ track: WardrobeTrack; label: string }>([
    { track: "womenswear", label: "Womenswear" },
    { track: "gender-neutral", label: "Gender-Neutral" },
  ])(
    "updates preview garment labels in OnboardingView and passes $track to onLoadStarterCapsule",
    ({ track, label }) => {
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

        const previewRegion = screen.getByRole("region", {
          name: "Palette silhouette preview",
        });
        for (const menswearType of getPreviewGarmentTypes("menswear")) {
          expect(
            within(previewRegion).getByText(
              GARMENT_LABEL_BY_TYPE[menswearType],
              { selector: "span" },
            ),
          ).toBeTruthy();
        }

        const trackGroup = screen.getByRole("group", {
          name: "Starting wardrobe",
        });
        const trackButton = within(trackGroup).getByRole("button", {
          name: new RegExp(`^${label}`, "i"),
        });
        fireEvent.click(trackButton);
        expect(trackButton.getAttribute("aria-pressed")).toBe("true");

        for (const garmentType of getPreviewGarmentTypes(track)) {
          expect(
            within(previewRegion).getByText(
              GARMENT_LABEL_BY_TYPE[garmentType],
              { selector: "span" },
            ),
          ).toBeTruthy();
        }
        if (track === "womenswear") {
          expect(
            within(previewRegion).queryByText("Button-Down Shirt"),
          ).toBeNull();
        }
        expect(within(previewRegion).queryByText("Chinos")).toBeNull();
        expect(within(previewRegion).queryByText("Jacket")).toBeNull();
        expect(within(previewRegion).queryByText("Sneakers")).toBeNull();
        expect(container.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);

        fireEvent.click(screen.getByRole("button", { name: /^Continue$/i }));
        expect(screen.getByRole("status").textContent).toContain(
          `${summarizeStarterCapsule(DEFAULT_STARTER_ROUTINE, track).total} starting pieces`,
        );

        fireEvent.click(
          screen.getByRole("button", { name: /^Load Starter Capsule$/i }),
        );
        expect(onLoadStarterCapsule).toHaveBeenCalledTimes(1);
        expect(onLoadStarterCapsule).toHaveBeenCalledWith(
          "mid-cool",
          DEFAULT_STARTER_ROUTINE,
          "balanced",
          undefined,
          "muted",
          "balanced",
          track,
        );
      } finally {
        scrollToSpy.mockRestore();
      }
    },
  );

  it("switches Starting wardrobe in ReferenceView non-destructively, updates category size placeholders, and renders Metal tone without hex codes", () => {
    const baseState = createDefaultState("mid-cool");
    const seededItems = buildStarterCapsule("mid-cool");
    const itemsSnapshot = structuredClone(seededItems);
    const initialState: AppState = {
      ...baseState,
      seeded: true,
      items: seededItems,
    };
    const updateCalls: Array<Partial<ReferenceProfile>> = [];
    const onResetAndReseed = vi.fn();
    const onSyncRoutine = vi.fn();

    const { container } = render(
      createElement(StatefulReferenceTrackHarness, {
        initialState,
        onProfileUpdate: (updates) => {
          updateCalls.push(updates);
        },
        onResetAndReseed,
        onSyncRoutine,
      }),
    );

    expect(screen.getByText("Metal tone")).toBeTruthy();
    expect(screen.getByText(getMetalToneGuidance("cool"))).toBeTruthy();
    // Issue #109 shipped socks as quantity-bearing Accessories groups, not a
    // new "Socks & Hosiery" category: SIZABLE_CATEGORIES is unchanged, so no
    // sock size placeholder exists (spec-as-hypothesis; pinned to observed
    // output per brain.md #85).
    expect(
      screen.queryByRole("textbox", { name: "Socks & Hosiery" }),
    ).toBeNull();
    expect(screen.queryByRole("textbox", { name: "Sock Rules" })).toBeNull();

    const trackGroup = screen.getByRole("group", {
      name: "Starting wardrobe",
    });

    for (const [track, label] of [
      ["womenswear", "Womenswear"],
      ["gender-neutral", "Gender-Neutral"],
    ] as const) {
      fireEvent.click(
        within(trackGroup).getByRole("button", {
          name: new RegExp(`^${label}`, "i"),
        }),
      );
      expect(updateCalls.at(-1)).toEqual({ wardrobeTrack: track });

      const expectedPlaceholders = getCategorySizePlaceholders(track);
      for (const category of SIZABLE_CATEGORIES) {
        const input = screen.getByRole("textbox", {
          name: category,
        }) as HTMLInputElement;
        expect(input.placeholder).toBe(expectedPlaceholders[category]);
      }
    }

    // Switching palette updates Metal tone guidance to warm without exposing hex codes
    fireEvent.click(screen.getByRole("button", { name: /^Warm Earth/ }));
    expect(screen.getByText(getMetalToneGuidance("warm"))).toBeTruthy();
    expect(container.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);

    expect(initialState.items).toEqual(itemsSnapshot);
    expect(onResetAndReseed).not.toHaveBeenCalled();
    expect(onSyncRoutine).not.toHaveBeenCalled();
  });

  it.each<{
    track: WardrobeTrack;
    expectedIncluded: GarmentType;
    expectedHidden: GarmentType;
  }>([
    {
      track: "menswear",
      expectedIncluded: "button-down",
      expectedHidden: "blouse",
    },
    {
      track: "womenswear",
      expectedIncluded: "blouse",
      expectedHidden: "flannel",
    },
    {
      track: "gender-neutral",
      expectedIncluded: "button-down",
      expectedHidden: "blouse",
    },
  ])(
    "filters ItemDetailSheet silhouettes for $track by default and shows all Base Tops when Show all styles is toggled",
    ({ track, expectedIncluded, expectedHidden }) => {
      const activePalette = resolvePalette("mid-cool", "balanced");
      render(
        createElement(ItemDetailSheet, {
          open: true,
          onOpenChange: () => {},
          item: null,
          activePalette,
          wardrobeTrack: track,
          onSaveNew: () => {},
          onUpdateItem: () => {},
          onSetStatus: () => {},
          onAdjustSockOwned: vi.fn(),
          onSetSockTarget: vi.fn(),
          onDeleteItem: () => {},
        }),
      );

      const silhouetteGroup = screen.getByRole("group", { name: "Silhouette" });
      const allBaseTops = GARMENT_TYPES.filter(
        (type) => GARMENT_CATEGORY_BY_TYPE[type] === "Base Tops",
      );
      const trackBaseTops = allBaseTops.filter((type) =>
        GARMENT_TRACKS_BY_TYPE[type].includes(track),
      );

      expect(
        within(silhouetteGroup).getByRole("button", {
          name: GARMENT_LABEL_BY_TYPE[expectedIncluded],
        }),
      ).toBeTruthy();
      expect(
        within(silhouetteGroup).queryByRole("button", {
          name: GARMENT_LABEL_BY_TYPE[expectedHidden],
        }),
      ).toBeNull();
      for (const type of trackBaseTops) {
        expect(
          within(silhouetteGroup).getByRole("button", {
            name: GARMENT_LABEL_BY_TYPE[type],
          }),
        ).toBeTruthy();
      }

      const showAllButton = within(silhouetteGroup).getByRole("button", {
        name: "Show all styles",
      });
      expect(showAllButton.getAttribute("aria-pressed")).toBe("false");
      fireEvent.click(showAllButton);

      const trackResetButton = within(silhouetteGroup).getByRole("button", {
        name: `Show ${getWardrobeTrackLabel(track)} styles`,
      });
      expect(trackResetButton.getAttribute("aria-pressed")).toBe("true");
      for (const type of allBaseTops) {
        expect(
          within(silhouetteGroup).getByRole("button", {
            name: GARMENT_LABEL_BY_TYPE[type],
          }),
        ).toBeTruthy();
      }

      fireEvent.click(trackResetButton);
      expect(
        within(silhouetteGroup).queryByRole("button", {
          name: GARMENT_LABEL_BY_TYPE[expectedHidden],
        }),
      ).toBeNull();
    },
  );

  it("persists Womenswear track through App onboarding (Load Starter Capsule & Start Empty) and across reload", () => {
    const scrollToSpy = vi
      .spyOn(window, "scrollTo")
      .mockImplementation(() => {});

    try {
      // 1. Load Starter Capsule with Womenswear selected
      window.localStorage.clear();
      const firstMount = render(createElement(App));
      const trackGroup = screen.getByRole("group", {
        name: "Starting wardrobe",
      });
      fireEvent.click(
        within(trackGroup).getByRole("button", { name: /^Womenswear/i }),
      );
      fireEvent.click(screen.getByRole("button", { name: /^Continue$/i }));
      fireEvent.click(
        screen.getByRole("button", { name: /^Load Starter Capsule$/i }),
      );

      const seededLoaded = loadAppState();
      expect(seededLoaded.storageError).toBeNull();
      expect(seededLoaded.state.seeded).toBe(true);
      expect(seededLoaded.state.profile.wardrobeTrack).toBe("womenswear");
      const expectedWomenswearTypes = buildSeededCloset(
        "mid-cool",
        DEFAULT_STARTER_ROUTINE,
        "balanced",
        undefined,
        "womenswear",
      )
        .map((item) => item.garmentType)
        .sort();
      expect(
        seededLoaded.state.items.map((item) => item.garmentType).sort(),
      ).toEqual(expectedWomenswearTypes);

      firstMount.unmount();

      // Reload into a fresh App instance and verify Womenswear stays selected in Profile
      const reloadedMount = render(createElement(App));
      fireEvent.click(screen.getByRole("button", { name: "Profile" }));
      const profileTrackGroup = screen.getByRole("group", {
        name: "Starting wardrobe",
      });
      expect(
        within(profileTrackGroup)
          .getByRole("button", { name: /^Womenswear/i })
          .getAttribute("aria-pressed"),
      ).toBe("true");
      reloadedMount.unmount();

      // 2. Start Empty with Womenswear selected
      window.localStorage.clear();
      const emptyMount = render(createElement(App));
      const emptyTrackGroup = screen.getByRole("group", {
        name: "Starting wardrobe",
      });
      fireEvent.click(
        within(emptyTrackGroup).getByRole("button", { name: /^Womenswear/i }),
      );
      fireEvent.click(screen.getByRole("button", { name: /^Continue$/i }));
      fireEvent.click(screen.getByRole("button", { name: /^Start empty$/i }));

      const emptyLoaded = loadAppState();
      expect(emptyLoaded.storageError).toBeNull();
      expect(emptyLoaded.state.seeded).toBe(true);
      expect(emptyLoaded.state.items).toEqual([]);
      expect(emptyLoaded.state.profile.wardrobeTrack).toBe("womenswear");
      emptyMount.unmount();

      // Reload empty Womenswear state and verify track persists
      render(createElement(App));
      fireEvent.click(screen.getByRole("button", { name: "Profile" }));
      expect(
        within(screen.getByRole("group", { name: "Starting wardrobe" }))
          .getByRole("button", { name: /^Womenswear/i })
          .getAttribute("aria-pressed"),
      ).toBe("true");
    } finally {
      scrollToSpy.mockRestore();
      window.localStorage.clear();
    }
  });

  it("applies the displayed Womenswear sync plan when switching from Menswear and syncing in App Profile", () => {
    const scrollToSpy = vi
      .spyOn(window, "scrollTo")
      .mockImplementation(() => {});

    try {
      window.localStorage.clear();
      const baseState = createDefaultState("mid-cool");
      const baseMenswearItems = buildStarterCapsule(
        "mid-cool",
        DEFAULT_STARTER_ROUTINE,
        "balanced",
        undefined,
        "menswear",
      );
      let markedButtonDown = false;
      let markedUpgrade = false;
      const menswearItems: WardrobeItem[] = baseMenswearItems.map((item) => {
        if (!markedButtonDown && item.garmentType === "button-down") {
          markedButtonDown = true;
          return { ...item, status: "Owned" };
        }
        if (!markedUpgrade && item.garmentType === "chinos") {
          markedUpgrade = true;
          return { ...item, status: "Upgrade" };
        }
        return item;
      });
      const ownedButtonDown = menswearItems.find(
        (item) => item.garmentType === "button-down" && item.status === "Owned",
      );
      const upgradeChinos = menswearItems.find(
        (item) => item.garmentType === "chinos" && item.status === "Upgrade",
      );
      expect(ownedButtonDown).toBeDefined();
      expect(upgradeChinos).toBeDefined();

      const initialState: AppState = {
        ...baseState,
        seeded: true,
        items: menswearItems,
        profile: {
          ...baseState.profile,
          wardrobeTrack: "menswear",
          starterRoutine: DEFAULT_STARTER_ROUTINE,
        },
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(initialState));

      const expectedPlan = planRoutineSync(
        menswearItems,
        "mid-cool",
        DEFAULT_STARTER_ROUTINE,
        "balanced",
        { vibrancy: "muted", harmony: "balanced" },
        "womenswear",
      );
      expect(expectedPlan.toAdd.length).toBeGreaterThan(0);
      expect(expectedPlan.toRemoveIds.length).toBeGreaterThan(0);
      expect(expectedPlan.toRemoveIds).not.toContain(ownedButtonDown?.id);
      expect(expectedPlan.toRemoveIds).not.toContain(upgradeChinos?.id);

      const firstRender = render(createElement(App));
      fireEvent.click(screen.getByRole("button", { name: "Profile" }));

      const trackGroup = screen.getByRole("group", {
        name: "Starting wardrobe",
      });
      fireEvent.click(
        within(trackGroup).getByRole("button", { name: /^Womenswear/i }),
      );

      // Switching track persists immediately without syncing and preserves Owned/Upgrade Menswear items
      const switchedWithoutSync = loadAppState();
      expect(switchedWithoutSync.storageError).toBeNull();
      expect(switchedWithoutSync.state.profile.wardrobeTrack).toBe(
        "womenswear",
      );
      expect(
        switchedWithoutSync.state.items.find(
          (item) => item.id === ownedButtonDown?.id,
        ),
      ).toEqual(ownedButtonDown);
      expect(
        switchedWithoutSync.state.items.find(
          (item) => item.id === upgradeChinos?.id,
        ),
      ).toEqual(upgradeChinos);

      firstRender.unmount();

      // Reload App without syncing and verify Womenswear and Owned button-down remain intact
      render(createElement(App));
      fireEvent.click(screen.getByRole("button", { name: "Profile" }));
      expect(
        within(screen.getByRole("group", { name: "Starting wardrobe" }))
          .getByRole("button", { name: /^Womenswear/i })
          .getAttribute("aria-pressed"),
      ).toBe("true");

      expect(screen.getByText(/Adds \d+ Need piece/i).textContent).toContain(
        `Adds ${expectedPlan.toAdd.length} Need`,
      );
      expect(screen.getByText(/Adds \d+ Need piece/i).textContent).toContain(
        `Removes ${expectedPlan.toRemoveIds.length} unbought Need`,
      );

      fireEvent.click(
        screen.getByRole("button", { name: "Sync roadmap to routine" }),
      );

      const synced = loadAppState();
      expect(synced.storageError).toBeNull();
      expect(synced.state.profile.wardrobeTrack).toBe("womenswear");
      expect(
        synced.state.items.find((item) => item.id === ownedButtonDown?.id),
      ).toEqual(ownedButtonDown);
      expect(
        synced.state.items.find((item) => item.id === upgradeChinos?.id),
      ).toEqual(upgradeChinos);

      const initialIds = new Set(menswearItems.map((item) => item.id));
      const expectedKeptIds = menswearItems
        .filter((item) => !expectedPlan.toRemoveIds.includes(item.id))
        .map((item) => item.id)
        .sort();
      const actualKeptIds = synced.state.items
        .filter((item) => initialIds.has(item.id))
        .map((item) => item.id)
        .sort();
      expect(actualKeptIds).toEqual(expectedKeptIds);

      const actualAddedItems = synced.state.items
        .filter((item) => !initialIds.has(item.id))
        .map((item) => ({
          garmentType: item.garmentType,
          colorName: item.colorName,
          status: item.status,
        }))
        .sort((a, b) => a.garmentType.localeCompare(b.garmentType));
      const expectedAddedItems = expectedPlan.toAdd
        .map((item) => ({
          garmentType: item.garmentType,
          colorName: item.colorName,
          status: item.status,
        }))
        .sort((a, b) => a.garmentType.localeCompare(b.garmentType));
      expect(actualAddedItems).toEqual(expectedAddedItems);
    } finally {
      scrollToSpy.mockRestore();
      window.localStorage.clear();
    }
  });

  it("preserves rejected v5 localStorage bytes when Start Empty runs while persistenceBlocked is active", () => {
    const scrollToSpy = vi
      .spyOn(window, "scrollTo")
      .mockImplementation(() => {});

    try {
      window.localStorage.clear();
      const baseState = createDefaultState("mid-cool");
      const invalidV5Raw = JSON.stringify({
        ...baseState,
        schemaVersion: 5,
        seeded: true,
        items: buildStarterCapsule("mid-cool"),
        profile: {
          ...baseState.profile,
          wardrobeTrack: "unisex",
        },
      });
      window.localStorage.setItem(STORAGE_KEY, invalidV5Raw);

      render(createElement(App));
      expect(screen.getByRole("alert").textContent).toContain("wardrobeTrack");
      expect(window.localStorage.getItem(STORAGE_KEY)).toBe(invalidV5Raw);

      fireEvent.click(screen.getByRole("button", { name: /^Continue$/i }));
      fireEvent.click(screen.getByRole("button", { name: /^Start empty$/i }));

      expect(window.localStorage.getItem(STORAGE_KEY)).toBe(invalidV5Raw);
      expect(screen.getByRole("alert").textContent).toContain("wardrobeTrack");
    } finally {
      scrollToSpy.mockRestore();
      window.localStorage.clear();
    }
  });

  it("maps every positive starter count to a track template across climates including cold formal-only womenswear", () => {
    const coldFormalOnlyRoutine: StarterRoutine = {
      coverage: {
        lounge: "never",
        everyday: "never",
        "smart-casual": "never",
        "business-casual": "never",
        formal: "1-2-days",
      },
      climate: "mostly-cold",
    };

    for (const track of WARDROBE_TRACKS) {
      const templates = getStarterTemplates(track);
      const templateTypes = new Set(
        templates.map((template) => template.garmentType),
      );
      for (const routine of [DEFAULT_STARTER_ROUTINE, coldFormalOnlyRoutine]) {
        const counts = computeStarterCounts(routine, track);
        for (const garmentType of GARMENT_TYPES) {
          if (counts[garmentType] > 0) {
            expect(
              templateTypes.has(garmentType),
              `${track} missing template for ${garmentType}`,
            ).toBe(true);
          }
        }
        const capsule = buildStarterCapsule(
          "mid-cool",
          routine,
          "balanced",
          undefined,
          track,
        );
        // Issue #109: summarizeStarterCapsule totals intentionally exclude
        // sock pair groups (sock demand lives in computeSockDemand, not the
        // schedule demand tables). The FULL buildStarterCapsule result must
        // equal the clothing summary — the clothing-only builder must never
        // emit sock groups (they belong to buildSeededCloset's planner); a
        // sock-emitting regression would otherwise hide behind a filtered
        // comparison. buildSeededCloset's own closure (capsule length =
        // summary + sock groups) is pinned in the seeding-invariants sweep.
        expect(capsule).toHaveLength(
          summarizeStarterCapsule(routine, track).total,
        );
        expect(
          capsule.filter((item) => isSockGarmentType(item.garmentType)),
        ).toEqual([]);
      }
    }
  });

  it("preserves cross-track category and garmentType when editing only notes on Owned items", () => {
    const activePalette = resolvePalette("mid-cool", "balanced");
    const cases: Array<{
      track: WardrobeTrack;
      item: WardrobeItem;
    }> = [
      {
        track: "womenswear",
        item: {
          id: "owned-flannel",
          title: "Navy Flannel Shirt",
          category: "Base Tops",
          garmentType: "flannel",
          colorName: "Navy",
          colorHex: "#1E2A3A",
          season: "Cold",
          status: "Owned",
          notes: "Original notes",
        },
      },
      {
        track: "menswear",
        item: {
          id: "owned-work-dress",
          title: "Navy Work Dress",
          category: "Dresses & One-Pieces",
          garmentType: "work-dress",
          colorName: "Navy",
          colorHex: "#1E2A3A",
          season: "Year-Round",
          status: "Owned",
          notes: "Original dress notes",
        },
      },
    ];

    for (const { track, item } of cases) {
      const onUpdateItem = vi.fn();
      const { unmount } = render(
        createElement(ItemDetailSheet, {
          open: true,
          onOpenChange: () => {},
          item,
          activePalette,
          wardrobeTrack: track,
          onSaveNew: () => {},
          onUpdateItem,
          onSetStatus: () => {},
          onAdjustSockOwned: vi.fn(),
          onSetSockTarget: vi.fn(),
          onDeleteItem: () => {},
        }),
      );

      try {
        const notesInput = screen.getByLabelText("Notes");
        fireEvent.change(notesInput, { target: { value: "Updated fit note" } });
        fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

        expect(onUpdateItem).toHaveBeenCalledTimes(1);
        expect(onUpdateItem).toHaveBeenCalledWith(
          item.id,
          expect.objectContaining({
            category: item.category,
            garmentType: item.garmentType,
            notes: "Updated fit note",
          }),
        );
      } finally {
        unmount();
      }
    }
  });

  it("persists wardrobeTrack across useWardrobeStore loadStarterCapsule, startEmpty, and syncRoutine", () => {
    window.localStorage.clear();
    const { result, unmount } = renderHook(() => useWardrobeStore());
    try {
      act(() => {
        result.current.startEmpty({
          paletteId: "mid-cool",
          routine: DEFAULT_STARTER_ROUTINE,
          colorAppetite: "balanced",
          track: "womenswear",
        });
      });
      expect(result.current.state.profile.wardrobeTrack).toBe("womenswear");
      expect(result.current.state.items).toHaveLength(0);

      act(() => {
        result.current.loadStarterCapsule({
          paletteId: "mid-cool",
          routine: DEFAULT_STARTER_ROUTINE,
          colorAppetite: "balanced",
          track: "womenswear",
        });
      });
      expect(result.current.state.profile.wardrobeTrack).toBe("womenswear");
      expect(
        result.current.state.items.some(
          (item) => item.category === "Dresses & One-Pieces",
        ),
      ).toBe(true);

      act(() => {
        result.current.updateProfile({ wardrobeTrack: "gender-neutral" });
        result.current.syncRoutine(DEFAULT_STARTER_ROUTINE);
      });
      expect(result.current.state.profile.wardrobeTrack).toBe("gender-neutral");
      expect(
        result.current.state.items.some(
          (item) => item.garmentType === "button-down",
        ),
      ).toBe(true);
    } finally {
      unmount();
      window.localStorage.clear();
    }
  });

  // resolveSeedOptions regression: a legacy positional caller may pass
  // undefined for paletteId while still supplying later args — the positionals
  // must survive (Issue #152).
  it("preserves legacy positional seed args when paletteId is undefined", () => {
    window.localStorage.clear();
    const { result, unmount } = renderHook(() => useWardrobeStore());
    try {
      act(() => {
        result.current.startEmpty(
          undefined,
          DEFAULT_STARTER_ROUTINE,
          "balanced",
          undefined,
          undefined,
          undefined,
          "womenswear",
        );
      });
      expect(result.current.state.profile.starterRoutine).toBe(
        DEFAULT_STARTER_ROUTINE,
      );
      expect(result.current.state.profile.colorAppetite).toBe("balanced");
      expect(result.current.state.profile.wardrobeTrack).toBe("womenswear");
      expect(result.current.state.items).toHaveLength(0);
    } finally {
      unmount();
      window.localStorage.clear();
    }
  });

  it("preserves existing gender-neutral crossbody items through reload, track filtering, ItemDetailSheet editing, and routine reconciliation", () => {
    const scrollToSpy = vi
      .spyOn(window, "scrollTo")
      .mockImplementation(() => {});

    try {
      window.localStorage.clear();
      const baseState = createDefaultState("mid-cool");
      const ownedCrossbody: WardrobeItem = {
        id: "legacy-neutral-crossbody-owned",
        title: "Custom Olive Crossbody",
        category: "Accessories",
        garmentType: "crossbody",
        colorName: "Olive",
        colorHex: "#556B2F",
        season: "Warm",
        status: "Owned",
        notes: "Daily errands strap",
      };
      const needCrossbody: WardrobeItem = {
        id: "legacy-neutral-crossbody-need",
        title: "Stone Crossbody Bag",
        category: "Accessories",
        garmentType: "crossbody",
        colorName: "Stone",
        colorHex: "#C7C0B3",
        season: "Year-Round",
        status: "Need",
        notes: "Legacy starter item",
      };
      const initialItems = [
        ...buildStarterCapsule(
          "mid-cool",
          DEFAULT_STARTER_ROUTINE,
          "balanced",
          undefined,
          "gender-neutral",
        ),
        ownedCrossbody,
        needCrossbody,
      ];
      const savedState: AppState = {
        ...baseState,
        seeded: true,
        items: initialItems,
        profile: {
          ...baseState.profile,
          wardrobeTrack: "gender-neutral",
          starterRoutine: DEFAULT_STARTER_ROUTINE,
        },
      };
      expect(saveAppState(savedState).ok).toBe(true);

      // 1. Persistence validation preserves both existing gender-neutral crossbody items
      const loaded = loadAppState();
      expect(loaded.storageError).toBeNull();
      expect(
        loaded.state.items.find((item) => item.id === ownedCrossbody.id),
      ).toEqual(ownedCrossbody);
      expect(
        loaded.state.items.find((item) => item.id === needCrossbody.id),
      ).toEqual(needCrossbody);

      // 2. Track filtering & ItemDetailSheet keep crossbody visible and editable on gender-neutral
      render(createElement(App));
      const ownedCardButton = screen.getByRole("button", {
        name: "Custom Olive Crossbody",
      });
      expect(
        screen.getByRole("button", { name: "Stone Crossbody Bag" }),
      ).toBeTruthy();
      expect(ownedCardButton).toBeTruthy();
      fireEvent.click(ownedCardButton);

      const silhouetteGroup = screen.getByRole("group", {
        name: "Silhouette",
      });
      const crossbodyButton = within(silhouetteGroup).getByRole("button", {
        name: GARMENT_LABEL_BY_TYPE.crossbody,
      });
      expect(crossbodyButton.getAttribute("aria-pressed")).toBe("true");

      const notesInput = screen.getByLabelText("Notes");
      fireEvent.change(notesInput, { target: { value: "Updated strap note" } });
      fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

      const afterEdit = loadAppState();
      expect(afterEdit.storageError).toBeNull();
      expect(
        afterEdit.state.items.find((item) => item.id === ownedCrossbody.id),
      ).toEqual({
        ...ownedCrossbody,
        notes: "Updated strap note",
        updatedAt: expect.any(Number),
      });

      // 3. Routine reconciliation preserves Owned crossbody with user-edited fields intact
      const syncPlan = planRoutineSync(
        afterEdit.state.items,
        "mid-cool",
        DEFAULT_STARTER_ROUTINE,
        "balanced",
        undefined,
        "gender-neutral",
      );
      // Issue #207 (ADR 0007): both crossbody pieces are user-added
      // (non-starter ids) — never trimmed, even the unbought Need one that
      // gender-neutral never seeds. They surface as protected surplus.
      expect(syncPlan.toRemoveIds).not.toContain(ownedCrossbody.id);
      expect(syncPlan.toRemoveIds).not.toContain(needCrossbody.id);
      expect(
        syncPlan.nextItems.find((item) => item.id === ownedCrossbody.id),
      ).toEqual({
        ...ownedCrossbody,
        notes: "Updated strap note",
        updatedAt: expect.any(Number),
      });
      expect(
        syncPlan.nextItems.find((item) => item.id === needCrossbody.id),
      ).toEqual(needCrossbody);
      expect(syncPlan.protectedSurplusCount).toBeGreaterThanOrEqual(2);
    } finally {
      scrollToSpy.mockRestore();
      window.localStorage.clear();
    }
  });

  it("accepts and preserves every garment type across every wardrobe track in persistence, routine sync, and off-track ItemDetailSheet editing", () => {
    const activePalette = resolvePalette("mid-cool", "balanced");

    for (const track of WARDROBE_TRACKS) {
      const baseState = createDefaultState("mid-cool");
      // Issue #109: sock items are quantity-bearing and never "Upgrade" —
      // the validator requires status Need (owned < target) or Owned
      // (owned >= target), so the Upgrade enumeration slot for sock types
      // becomes a second Need group with partial ownership.
      const sockStatus = (garmentType: GarmentType, status: ItemStatus) =>
        isSockGarmentType(garmentType) && status === "Upgrade"
          ? ("Need" as const)
          : status;
      const sockCounts = (garmentType: GarmentType, status: ItemStatus) =>
        isSockGarmentType(garmentType)
          ? status === "Owned"
            ? { ownedCount: 5, targetCount: 5 }
            : { ownedCount: 2, targetCount: 5 }
          : {};
      const ownedAndUpgradeItems: WardrobeItem[] = GARMENT_TYPES.flatMap(
        (garmentType) => [
          {
            id: `all-tracks-${track}-${garmentType}-owned`,
            title: `Owned ${GARMENT_LABEL_BY_TYPE[garmentType]}`,
            category: GARMENT_CATEGORY_BY_TYPE[garmentType],
            garmentType,
            colorName: "Navy",
            colorHex: "#1E2A3A",
            season: "Year-Round",
            status: sockStatus(garmentType, "Owned"),
            notes: `Saved owned ${garmentType} on ${track}`,
            ...sockCounts(garmentType, "Owned"),
          },
          {
            id: `all-tracks-${track}-${garmentType}-upgrade`,
            title: `Upgrade ${GARMENT_LABEL_BY_TYPE[garmentType]}`,
            category: GARMENT_CATEGORY_BY_TYPE[garmentType],
            garmentType,
            colorName: "Charcoal",
            colorHex: "#2F353B",
            season: "Warm",
            status: sockStatus(garmentType, "Upgrade"),
            notes: `Saved upgrade ${garmentType} on ${track}`,
            ...sockCounts(garmentType, "Upgrade"),
          },
        ],
      );
      const needItems: WardrobeItem[] = GARMENT_TYPES.map((garmentType) => ({
        id: `all-tracks-${track}-${garmentType}-need`,
        title: `Need ${GARMENT_LABEL_BY_TYPE[garmentType]}`,
        category: GARMENT_CATEGORY_BY_TYPE[garmentType],
        garmentType,
        colorName: "Stone",
        colorHex: "#C7C0B3",
        season: "Cold",
        status: sockStatus(garmentType, "Need"),
        notes: `Saved need ${garmentType} on ${track}`,
        ...sockCounts(garmentType, "Need"),
      }));

      const persisted = validateAppState({
        ...baseState,
        seeded: true,
        items: [...ownedAndUpgradeItems, ...needItems],
        profile: {
          ...baseState.profile,
          wardrobeTrack: track,
          starterRoutine: DEFAULT_STARTER_ROUTINE,
        },
      });
      expect(persisted.ok, `${track} failed validateAppState`).toBe(true);

      const syncPlan = planRoutineSync(
        ownedAndUpgradeItems,
        "mid-cool",
        DEFAULT_STARTER_ROUTINE,
        "balanced",
        undefined,
        track,
      );
      const removedIds = new Set(syncPlan.toRemoveIds);
      const nextById = new Map(
        syncPlan.nextItems.map((item) => [item.id, item]),
      );
      for (const item of ownedAndUpgradeItems) {
        expect(removedIds.has(item.id)).toBe(false);
        expect(nextById.get(item.id)).toEqual(item);
      }
    }

    const offTrackUiCases: ReadonlyArray<{
      track: WardrobeTrack;
      item: WardrobeItem;
    }> = [
      {
        track: "menswear",
        item: {
          id: "offtrack-menswear-crossbody",
          title: "Navy Crossbody Bag",
          category: "Accessories",
          garmentType: "crossbody",
          colorName: "Navy",
          colorHex: "#1E2A3A",
          season: "Year-Round",
          status: "Owned",
          notes: "Original crossbody note",
        },
      },
      {
        track: "womenswear",
        item: {
          id: "offtrack-womenswear-bag",
          title: "Dark Brown Messenger Bag",
          category: "Accessories",
          garmentType: "bag",
          colorName: "Dark Brown",
          colorHex: "#4A3428",
          season: "Year-Round",
          status: "Upgrade",
          notes: "Original messenger note",
        },
      },
      {
        track: "gender-neutral",
        item: {
          id: "offtrack-neutral-overshirt",
          title: "Olive Overshirt",
          category: "Layers & Outerwear",
          garmentType: "overshirt",
          colorName: "Olive",
          colorHex: "#556B2F",
          season: "Cold",
          status: "Owned",
          notes: "Original overshirt note",
        },
      },
    ];

    for (const { track, item } of offTrackUiCases) {
      expect(GARMENT_TRACKS_BY_TYPE[item.garmentType]).not.toContain(track);
      const onUpdateItem = vi.fn();
      const { unmount } = render(
        createElement(ItemDetailSheet, {
          open: true,
          onOpenChange: () => {},
          item,
          activePalette,
          wardrobeTrack: track,
          onSaveNew: () => {},
          onUpdateItem,
          onSetStatus: () => {},
          onAdjustSockOwned: vi.fn(),
          onSetSockTarget: vi.fn(),
          onDeleteItem: () => {},
        }),
      );

      try {
        const silhouetteGroup = screen.getByRole("group", {
          name: "Silhouette",
        });
        const selectedButton = within(silhouetteGroup).getByRole("button", {
          name: GARMENT_LABEL_BY_TYPE[item.garmentType],
        });
        expect(selectedButton.getAttribute("aria-pressed")).toBe("true");

        const notesInput = screen.getByLabelText("Notes");
        fireEvent.change(notesInput, { target: { value: "Edited note" } });
        fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

        expect(onUpdateItem).toHaveBeenCalledTimes(1);
        expect(onUpdateItem).toHaveBeenCalledWith(
          item.id,
          expect.objectContaining({
            category: item.category,
            garmentType: item.garmentType,
            notes: "Edited note",
          }),
        );
      } finally {
        unmount();
      }
    }
  });
});
