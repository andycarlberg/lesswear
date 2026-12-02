import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { createElement, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GarmentIllustration } from "../src/components/GarmentIllustration";
import { OnboardingView } from "../src/components/OnboardingView";
import { ReferenceView } from "../src/components/ReferenceView";
import { WardrobeView } from "../src/components/WardrobeView";
import { getPalette, PALETTES } from "../src/data/palettes";
import { buildStarterCapsule } from "../src/data/starterCapsule";
import { isDarkHex } from "../src/lib/color";
import {
  DEFAULT_STARTER_ROUTINE,
  summarizeStarterCapsule,
} from "../src/lib/scheduleSizing";
import { createDefaultState } from "../src/lib/storage";
import {
  GARMENT_CATEGORIES,
  GARMENT_CATEGORY_BY_TYPE,
  GARMENT_LABEL_BY_TYPE,
  GARMENT_TYPES,
  type ItemStatus,
  PALETTE_IDS,
  type WardrobeItem,
} from "../src/types/wardrobe";

afterEach(cleanup);

const ROOT_DIR = resolve(".");
const SRC_DIR = join(ROOT_DIR, "src");
const DIST_DIR = join(ROOT_DIR, "dist");

function collectSourceFiles(dir: string): string[] {
  const entries = readdirSync(dir);
  const files: string[] = [];
  for (const entry of entries) {
    const fullPath = join(dir, entry);
    if (statSync(fullPath).isDirectory()) {
      files.push(...collectSourceFiles(fullPath));
    } else if (/\.(ts|tsx)$/.test(entry)) {
      files.push(fullPath);
    }
  }
  return files;
}

describe("domain invariants", () => {
  it("defines 29 unique garment types mapped to valid categories and labels", () => {
    expect(GARMENT_TYPES).toHaveLength(29);
    expect(new Set(GARMENT_TYPES).size).toBe(29);

    const validCategories = new Set<string>(GARMENT_CATEGORIES);
    for (const type of GARMENT_TYPES) {
      expect(validCategories.has(GARMENT_CATEGORY_BY_TYPE[type])).toBe(true);
      expect(GARMENT_LABEL_BY_TYPE[type].trim().length).toBeGreaterThan(0);
    }
  });
});

describe("anti-goal static guards", () => {
  const sourceFiles = collectSourceFiles(SRC_DIR);

  it("never uses IndexedDB, image capture/upload, or external network fetch", () => {
    for (const file of sourceFiles) {
      const content = readFileSync(file, "utf8");
      expect(content, `indexedDB found in ${file}`).not.toMatch(
        /\b(indexedDB|IDBDatabase)\b/,
      );
      expect(content, `image input found in ${file}`).not.toMatch(
        /accept\s*=\s*["']image/i,
      );
      expect(content, `camera capture found in ${file}`).not.toMatch(
        /\bgetUserMedia\b/,
      );
      expect(content, `external fetch found in ${file}`).not.toMatch(
        /\bfetch\s*\(/,
      );
    }
  });
});

describe("static build portability", () => {
  it("uses relative paths in dist/index.html and manifest when built", () => {
    const distIndex = join(DIST_DIR, "index.html");
    if (!existsSync(distIndex)) {
      return;
    }

    const html = readFileSync(distIndex, "utf8");
    expect(html).not.toMatch(/\b(?:src|href)=["']\/(?!\/)/);

    const manifestPath = join(DIST_DIR, "manifest.webmanifest");
    if (existsSync(manifestPath)) {
      const manifestRaw = readFileSync(manifestPath, "utf8");
      const manifest = JSON.parse(manifestRaw) as {
        start_url?: string;
        scope?: string;
        icons?: Array<{ src?: string }>;
      };
      if (manifest.start_url) {
        expect(manifest.start_url.startsWith("/")).toBe(false);
      }
      if (manifest.scope) {
        expect(manifest.scope.startsWith("/")).toBe(false);
      }
      for (const icon of manifest.icons ?? []) {
        if (icon.src) {
          expect(icon.src.startsWith("/")).toBe(false);
        }
      }
    }
  });

  it("precaches index.html, manifest, and built asset bundles in dist/sw.js when built", () => {
    const distIndex = join(DIST_DIR, "index.html");
    if (!existsSync(distIndex)) {
      return;
    }

    const swPath = join(DIST_DIR, "sw.js");
    expect(existsSync(swPath)).toBe(true);

    const swContent = readFileSync(swPath, "utf8");
    const precachedUrls = new Set(
      Array.from(
        swContent.matchAll(/url:["']([^"']+)["']/g),
        (match) => match[1],
      ),
    );
    expect(precachedUrls.has("index.html")).toBe(true);
    expect(precachedUrls.has("manifest.webmanifest")).toBe(true);

    const assetsDir = join(DIST_DIR, "assets");
    expect(existsSync(assetsDir)).toBe(true);
    const assetFiles = readdirSync(assetsDir).filter((file) =>
      /\.(?:js|css)$/.test(file),
    );
    expect(assetFiles.some((file) => file.endsWith(".js"))).toBe(true);
    expect(assetFiles.some((file) => file.endsWith(".css"))).toBe(true);

    for (const file of assetFiles) {
      expect(precachedUrls.has(`assets/${file}`)).toBe(true);
    }
  });
});

const HEX_SWATCH_PATTERN = /^#[0-9A-Fa-f]{6}$/;

describe("garment 29 SVG contract", () => {
  it.each(GARMENT_TYPES)(
    "renders %s with valid 120x120 SVG, title, no text, uniform solid outline, and full fillOpacity=1",
    (garmentType) => {
      const { container, unmount } = render(
        createElement(GarmentIllustration, {
          garmentType,
          fillHex: "#5E738B",
        }),
      );

      try {
        const svg = container.querySelector("svg");
        expect(svg).not.toBeNull();
        if (!svg) {
          return;
        }

        expect(svg.getAttribute("viewBox")).toBe("0 0 120 120");

        const title = svg.querySelector("title");
        expect(title).not.toBeNull();
        expect(title?.textContent?.trim().length ?? 0).toBeGreaterThan(0);

        expect(svg.querySelectorAll("text")).toHaveLength(0);

        const fillElements = Array.from(svg.querySelectorAll("[fill-opacity]"));
        expect(fillElements.length).toBeGreaterThan(0);
        for (const el of fillElements) {
          expect(el.getAttribute("fill-opacity")).toBe("1");
          expect(el.getAttribute("fill")).toBe("#5E738B");
        }

        const strokedElements = Array.from(
          svg.querySelectorAll("[stroke-width]"),
        );
        expect(strokedElements.length).toBeGreaterThan(0);

        for (const el of strokedElements) {
          const width = Number(el.getAttribute("stroke-width"));
          expect(Number.isFinite(width)).toBe(true);
          expect(width).toBeGreaterThanOrEqual(1.2);
          expect(width).toBeLessThanOrEqual(2);

          if (el.getAttribute("stroke") === "#1F2428") {
            expect(width).toBe(1.85);
          } else {
            expect(width).toBe(1.35);
          }
        }

        const outlineElements = Array.from(
          svg.querySelectorAll('[stroke="#1F2428"]'),
        );
        expect(outlineElements.length).toBeGreaterThan(0);

        expect(svg.querySelectorAll("[stroke-dasharray]")).toHaveLength(0);
      } finally {
        unmount();
      }
    },
  );
});

describe("palette & starter-capsule integrity", () => {
  it("validates all 8 palettes have #RRGGBB swatches and starter capsules start at Need", () => {
    expect(PALETTES).toHaveLength(8);
    expect(PALETTES).toHaveLength(PALETTE_IDS.length);

    const validGarmentTypes = new Set<string>(GARMENT_TYPES);

    for (const palette of PALETTES) {
      expect(palette.swatches.length).toBeGreaterThan(0);
      for (const swatch of palette.swatches) {
        expect(swatch.hex).toMatch(HEX_SWATCH_PATTERN);
      }

      const items = buildStarterCapsule(palette.id);
      expect(items.length).toBeGreaterThan(0);

      const ids = new Set<string>();
      for (const item of items) {
        expect(item.id.trim().length).toBeGreaterThan(0);
        expect(ids.has(item.id)).toBe(false);
        ids.add(item.id);

        expect(item.title.trim().length).toBeGreaterThan(0);
        expect(validGarmentTypes.has(item.garmentType)).toBe(true);
        expect(item.category).toBe(GARMENT_CATEGORY_BY_TYPE[item.garmentType]);
        expect(item.colorHex).toMatch(HEX_SWATCH_PATTERN);
        expect(item.status).toBe("Need");
      }
    }
  });
});

const SWATCH_READABILITY_CASES = [
  { label: "Light ivory", hex: "#F4F3EE", expectDarkDetail: false },
  { label: "Soft white", hex: "#EFEDE8", expectDarkDetail: false },
  { label: "Stone mid", hex: "#B9B8B2", expectDarkDetail: false },
  { label: "Slate mid-dark", hex: "#5E738B", expectDarkDetail: true },
  { label: "Charcoal black", hex: "#1C2026", expectDarkDetail: true },
  { label: "Navy", hex: "#1E2A3A", expectDarkDetail: true },
  { label: "Charcoal", hex: "#363B40", expectDarkDetail: true },
  { label: "Olive", hex: "#555D4D", expectDarkDetail: true },
] as const;

describe("garment luminance and swatch readability", () => {
  it.each(SWATCH_READABILITY_CASES)(
    "renders full fillOpacity=1, luminance-aware detail stroke, and solid outline for $label ($hex)",
    ({ hex, expectDarkDetail }) => {
      expect(isDarkHex(hex)).toBe(expectDarkDetail);
      const expectedDetailStroke = expectDarkDetail
        ? "rgba(255,255,255,0.45)"
        : "rgba(31,36,40,0.42)";

      const rendered = render(
        createElement(GarmentIllustration, {
          garmentType: "jacket",
          fillHex: hex,
        }),
      );

      try {
        const svg = rendered.container.querySelector("svg");
        expect(svg).not.toBeNull();
        if (!svg) {
          return;
        }

        const fillElements = Array.from(svg.querySelectorAll("[fill-opacity]"));
        expect(fillElements.length).toBeGreaterThan(0);
        for (const el of fillElements) {
          expect(el.getAttribute("fill")).toBe(hex);
          expect(el.getAttribute("fill-opacity")).toBe("1");
        }

        const detailElements = Array.from(
          svg.querySelectorAll('[stroke-width="1.35"]'),
        );
        expect(detailElements.length).toBeGreaterThan(0);
        for (const el of detailElements) {
          expect(el.getAttribute("stroke")).toBe(expectedDetailStroke);
        }

        const outlineElements = Array.from(
          svg.querySelectorAll('[stroke="#1F2428"]'),
        );
        expect(outlineElements.length).toBeGreaterThan(0);
        for (const el of outlineElements) {
          expect(el.getAttribute("stroke-width")).toBe("1.85");
        }

        expect(svg.querySelectorAll("[stroke-dasharray]")).toHaveLength(0);
      } finally {
        rendered.unmount();
      }
    },
  );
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

describe("OnboardingView two-step schedule-driven sizing", () => {
  it("walks through palette -> routine steps, updates piece summary live, passes routine, and disables empty loading", () => {
    const onLoadStarterCapsule = vi.fn();
    const onStartEmpty = vi.fn();

    const { container } = render(
      createElement(OnboardingView, {
        initialPaletteId: "cool-neutral",
        onLoadStarterCapsule,
        onStartEmpty,
      }),
    );

    expect(container.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);
    expect(screen.getByText(/Step 1 of 2/i)).toBeTruthy();
    expect(screen.queryByText("Days to cover per dress level")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    expect(screen.getByText(/Step 2 of 2/i)).toBeTruthy();
    expect(screen.getByText("Days to cover per dress level")).toBeTruthy();
    expect(screen.getByText("Climate")).toBeTruthy();

    const defaultSummary = summarizeStarterCapsule(DEFAULT_STARTER_ROUTINE);
    const summaryStatus = screen.getByRole("status");
    expect(summaryStatus.getAttribute("aria-live")).toBe("polite");
    expect(summaryStatus.textContent).toContain(
      `${defaultSummary.total} starting pieces`,
    );

    fireEvent.click(screen.getByRole("button", { name: "Lounge: 7–10 days" }));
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

    fireEvent.click(
      screen.getByRole("button", { name: "Load Starter Capsule" }),
    );
    expect(onLoadStarterCapsule).toHaveBeenCalledTimes(1);
    expect(onLoadStarterCapsule).toHaveBeenCalledWith(
      "cool-neutral",
      updatedRoutine,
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
      },
      climate: "mostly-warm",
    } as const;
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByText(/Step 1 of 2/i)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Start Empty" }));
    expect(onStartEmpty).toHaveBeenLastCalledWith("cool-neutral", emptyRoutine);

    // Return to Step 2 and verify Start Empty also preserves the edited routine there
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.click(screen.getByRole("button", { name: "Start Empty" }));
    expect(onStartEmpty).toHaveBeenLastCalledWith("cool-neutral", emptyRoutine);
  });
});

describe("ReferenceView Wardrobe Routine and Re-seed", () => {
  it("edits routine without mutating items, syncs roadmap explicitly, and keeps Re-seed simple", () => {
    const onUpdateProfile = vi.fn();
    const onSyncRoutine = vi.fn();
    const onResetAndReseed = vi.fn();
    const baseState = createDefaultState("warm-earth");
    const initialRoutine = {
      coverage: {
        lounge: "3-5-days",
        everyday: "3-5-days",
        "smart-casual": "1-2-days",
        "business-casual": "never",
      },
      climate: "four-season",
    } as const;
    const stateWithRoutine = {
      ...baseState,
      seeded: true,
      items: buildStarterCapsule("warm-earth", initialRoutine),
      profile: {
        ...baseState.profile,
        starterRoutine: initialRoutine,
      },
    };

    const { container, rerender } = render(
      createElement(ReferenceView, {
        state: stateWithRoutine,
        onUpdateProfile,
        onResetAndReseed,
        onSyncRoutine,
        onExportJson: () => "{}",
        onImportJson: () => ({ ok: true as const, state: stateWithRoutine }),
      }),
    );

    expect(screen.getByText("Wardrobe Routine")).toBeTruthy();
    expect(
      screen.getByText("Your wardrobe already matches this routine."),
    ).toBeTruthy();

    fireEvent.click(
      screen.getByRole("button", { name: "Business Casual: 3–5 days" }),
    );
    const updatedRoutine = {
      ...initialRoutine,
      coverage: {
        ...initialRoutine.coverage,
        "business-casual": "3-5-days" as const,
      },
    };
    expect(onUpdateProfile).toHaveBeenCalledWith({
      starterRoutine: updatedRoutine,
    });
    expect(onSyncRoutine).not.toHaveBeenCalled();

    const updatedState = {
      ...stateWithRoutine,
      profile: {
        ...stateWithRoutine.profile,
        starterRoutine: updatedRoutine,
      },
    };
    rerender(
      createElement(ReferenceView, {
        state: updatedState,
        onUpdateProfile,
        onResetAndReseed,
        onSyncRoutine,
        onExportJson: () => "{}",
        onImportJson: () => ({ ok: true as const, state: updatedState }),
      }),
    );

    expect(
      screen.getByText(/Owned and Upgrade items stay untouched\./),
    ).toBeTruthy();
    fireEvent.click(
      screen.getByRole("button", { name: "Sync roadmap to routine" }),
    );
    expect(onSyncRoutine).toHaveBeenCalledWith(updatedRoutine);

    // Re-seed stays a simple confirmation dialog without routine controls inside
    fireEvent.click(
      screen.getByRole("button", {
        name: "Re-seed starter capsule in Warm-Earth",
      }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Re-seed starter capsule" }),
    );
    expect(onResetAndReseed).toHaveBeenCalledTimes(1);
    expect(onResetAndReseed).toHaveBeenCalledWith("warm-earth");
    expect(container.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);

    // When all four tiers are Never, Re-seed is disabled so users cannot silently wipe to empty
    const emptyRoutineState = {
      ...stateWithRoutine,
      profile: {
        ...stateWithRoutine.profile,
        starterRoutine: {
          coverage: {
            lounge: "never",
            everyday: "never",
            "smart-casual": "never",
            "business-casual": "never",
          } as const,
          climate: "four-season" as const,
        },
      },
    };
    rerender(
      createElement(ReferenceView, {
        state: emptyRoutineState,
        onUpdateProfile,
        onResetAndReseed,
        onSyncRoutine,
        onExportJson: () => "{}",
        onImportJson: () => ({ ok: true as const, state: emptyRoutineState }),
      }),
    );
    const disabledReseedButton = screen.getByRole("button", {
      name: "Re-seed starter capsule in Warm-Earth",
    }) as HTMLButtonElement;
    expect(disabledReseedButton.disabled).toBe(true);

    // When surplus Owned/Upgrade items remain after reducing routine, do not claim exact match
    const shrunkRoutineState = {
      ...stateWithRoutine,
      items: stateWithRoutine.items.map((item) => ({
        ...item,
        status: "Owned" as const,
      })),
      profile: {
        ...stateWithRoutine.profile,
        starterRoutine: {
          coverage: {
            lounge: "1-2-days",
            everyday: "never",
            "smart-casual": "never",
            "business-casual": "never",
          } as const,
          climate: "four-season" as const,
        },
      },
    };
    rerender(
      createElement(ReferenceView, {
        state: shrunkRoutineState,
        onUpdateProfile,
        onResetAndReseed,
        onSyncRoutine,
        onExportJson: () => "{}",
        onImportJson: () => ({ ok: true as const, state: shrunkRoutineState }),
      }),
    );
    expect(
      screen.queryByText("Your wardrobe already matches this routine."),
    ).toBeNull();
    expect(
      screen.getByText(/Nothing to change—\d+ extra Owned or Upgrade/),
    ).toBeTruthy();
    const syncButton = screen.getByRole("button", {
      name: "Sync roadmap to routine",
    }) as HTMLButtonElement;
    expect(syncButton.disabled).toBe(true);
  });
});

describe("WardrobeView priority sorting", () => {
  it("groups by garmentType, leads with duplicate colors, then follows Anchors -> Tops & Layers -> Accents -> off-palette", () => {
    const items: WardrobeItem[] = [
      {
        id: "ocbd-1",
        title: "Light Blue Oxford Button-Down",
        category: "Base Tops",
        garmentType: "ocbd",
        colorName: "Light Blue",
        colorHex: "#A8BED1",
        season: "Year-Round",
        status: "Need",
        notes: "",
      },
      {
        id: "tee-custom",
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
        id: "tee-accent",
        title: "Burgundy Crewneck Tee",
        category: "Base Tops",
        garmentType: "crewneck-tee",
        colorName: "Burgundy",
        colorHex: "#6B3442",
        season: "Year-Round",
        status: "Need",
        notes: "",
      },
      {
        id: "tee-white-1",
        title: "Soft White Crewneck Tee",
        category: "Base Tops",
        garmentType: "crewneck-tee",
        colorName: "Soft White",
        colorHex: "#EFEDE8",
        season: "Year-Round",
        status: "Owned",
        notes: "",
      },
      {
        id: "tee-top",
        title: "Stone Crewneck Tee",
        category: "Base Tops",
        garmentType: "crewneck-tee",
        colorName: "Stone",
        colorHex: "#B9B8B2",
        season: "Year-Round",
        status: "Need",
        notes: "",
      },
      {
        id: "tee-anchor",
        title: "Navy Crewneck Tee",
        category: "Base Tops",
        garmentType: "crewneck-tee",
        colorName: "Navy",
        colorHex: "#1E2A3A",
        season: "Year-Round",
        status: "Need",
        notes: "",
      },
      {
        id: "tee-white-2",
        title: "Soft White Crewneck Tee",
        category: "Base Tops",
        garmentType: "crewneck-tee",
        colorName: "Soft White",
        colorHex: "#EFEDE8",
        season: "Year-Round",
        status: "Need",
        notes: "",
      },
    ];

    const { container } = render(
      createElement(WardrobeView, {
        items,
        activePalette: getPalette("cool-neutral"),
        onSelectItem: () => {},
        onAddItem: () => {},
        onSetStatus: () => {},
      }),
    );

    const renderedTitles = Array.from(
      container.querySelectorAll("article"),
    ).map((article) => article.querySelector("button > span")?.textContent);

    expect(renderedTitles).toEqual([
      "Soft White Crewneck Tee",
      "Soft White Crewneck Tee",
      "Navy Crewneck Tee",
      "Stone Crewneck Tee",
      "Burgundy Crewneck Tee",
      "Rust Crewneck Tee",
      "Light Blue Oxford Button-Down",
    ]);
  });
});

describe("expanded palette UI invariants", () => {
  it("renders all 8 palettes in OnboardingView with min-h-11 buttons, live previews, and no exposed hexes", () => {
    const { container } = render(
      createElement(OnboardingView, {
        initialPaletteId: "cool-neutral",
        onLoadStarterCapsule: () => {},
        onStartEmpty: () => {},
      }),
    );

    for (const palette of PALETTES) {
      const button = screen.getByRole("button", {
        name: new RegExp(palette.name, "i"),
      });
      expect(button.className).toContain("min-h-11");
    }

    fireEvent.click(screen.getByRole("button", { name: /Coastal Light/i }));
    expect(screen.getByText("Coastal Light preview")).toBeTruthy();
    expect(screen.getByText("Off-White")).toBeTruthy();
    expect(screen.getByText("Sand")).toBeTruthy();
    expect(container.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);
  });

  it("renders all 8 palettes in ReferenceView, switches activePaletteId without mutating items, and hides hexes", () => {
    const onUpdateProfile = vi.fn();
    const baseState = createDefaultState("cool-neutral");
    const items = buildStarterCapsule("cool-neutral");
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
      within(paletteGroup).getByRole("button", { name: /^Warm Classic/i }),
    );
    expect(onUpdateProfile).toHaveBeenCalledWith({
      activePaletteId: "warm-classic",
    });

    const switchedState = {
      ...initialState,
      profile: {
        ...initialState.profile,
        activePaletteId: "warm-classic" as const,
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
    expect(screen.getByText("Amber")).toBeTruthy();
    expect(container.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);
  });
});
