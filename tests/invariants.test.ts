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
import { getPalette, PALETTES, resolvePalette } from "../src/data/palettes";
import { buildStarterCapsule } from "../src/data/starterCapsule";
import { isDarkHex } from "../src/lib/color";
import { MIGRATIONS, migrateAppState } from "../src/lib/migrations";
import {
  DEFAULT_STARTER_ROUTINE,
  summarizeStarterCapsule,
} from "../src/lib/scheduleSizing";
import {
  clearSavedAppState,
  createDefaultState,
  importStateJson,
  LEGACY_STORAGE_KEY,
  loadAppState,
  STORAGE_KEY,
  validateAppState,
} from "../src/lib/storage";
import {
  GARMENT_CATEGORIES,
  GARMENT_CATEGORY_BY_TYPE,
  GARMENT_LABEL_BY_TYPE,
  GARMENT_TYPES,
  type ItemStatus,
  PALETTE_IDS,
  SCHEMA_VERSION,
  type WardrobeItem,
} from "../src/types/wardrobe";

afterEach(cleanup);

const ROOT_DIR = resolve(".");
const SRC_DIR = join(ROOT_DIR, "src");
const DIST_DIR = join(ROOT_DIR, "dist");
const STORAGE_FIXTURES_DIR = join(ROOT_DIR, "tests", "fixtures", "storage");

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
      );
    } finally {
      scrollToSpy.mockRestore();
    }
  });
});

describe("ReferenceView Wardrobe Routine and Re-seed", () => {
  it("edits routine without mutating items, syncs roadmap explicitly, and keeps Re-seed simple", () => {
    const onUpdateProfile = vi.fn();
    const onSyncRoutine = vi.fn();
    const onResetAndReseed = vi.fn();
    const baseState = createDefaultState("mid-warm");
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
      items: buildStarterCapsule("mid-warm", initialRoutine),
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
    const pendingSyncButton = screen.getByRole("button", {
      name: "Sync roadmap to routine",
    }) as HTMLButtonElement;
    expect(pendingSyncButton.disabled).toBe(false);
    expect(pendingSyncButton.className).toContain("bg-ink");
    expect(pendingSyncButton.className).toContain("text-surface");
    const routineControlsHeading = screen.getByText(
      "Days to cover per dress level",
    );
    expect(
      pendingSyncButton.compareDocumentPosition(routineControlsHeading) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    fireEvent.click(pendingSyncButton);
    expect(onSyncRoutine).toHaveBeenCalledWith(updatedRoutine);

    // Re-seed stays at the top of Active Color Palette with a simple confirmation dialog
    const reseedTrigger = screen.getByRole("button", {
      name: "Re-seed starter capsule in Warm Earth",
    });
    const warmEarthOption = screen.getByRole("button", {
      name: /^Warm Earth/,
    });
    expect(
      reseedTrigger.compareDocumentPosition(warmEarthOption) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    fireEvent.click(reseedTrigger);
    expect(screen.queryByRole("checkbox")).toBeNull();
    const confirmNeedReseed = screen.getByRole("button", {
      name: "Re-seed starter capsule",
    }) as HTMLButtonElement;
    expect(confirmNeedReseed.disabled).toBe(false);
    expect(confirmNeedReseed.className).toContain("bg-danger");
    fireEvent.click(confirmNeedReseed);
    expect(onResetAndReseed).toHaveBeenCalledTimes(1);
    expect(onResetAndReseed).toHaveBeenCalledWith("mid-warm");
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
      name: "Re-seed starter capsule in Warm Earth",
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
    expect(syncButton.className).not.toContain("bg-ink");
  });

  it("guards Re-seed with danger styling, exact Owned/Upgrade blast radius, inline JSON backup, and acknowledgment checkbox when Owned or Upgrade items exist", () => {
    const baseState = createDefaultState("mid-cool");
    const items = buildStarterCapsule("mid-cool").map((item, index) => {
      if (index === 0 || index === 1) {
        return { ...item, status: "Owned" as const };
      }
      if (index === 2) {
        return { ...item, status: "Upgrade" as const };
      }
      return item;
    });
    const state = {
      ...baseState,
      seeded: true,
      items,
      profile: {
        ...baseState.profile,
        starterRoutine: DEFAULT_STARTER_ROUTINE,
      },
    };
    const onResetAndReseed = vi.fn();
    const onExportJson = vi.fn(() =>
      JSON.stringify({ schemaVersion: SCHEMA_VERSION }),
    );
    const createObjectUrlSpy = vi
      .spyOn(URL, "createObjectURL")
      .mockReturnValue("blob:backup");
    const revokeObjectUrlSpy = vi
      .spyOn(URL, "revokeObjectURL")
      .mockImplementation(() => {});

    try {
      const { container } = render(
        createElement(ReferenceView, {
          state,
          onUpdateProfile: () => {},
          onResetAndReseed,
          onSyncRoutine: () => {},
          onExportJson,
          onImportJson: () => ({ ok: true as const, state }),
        }),
      );

      fireEvent.click(
        screen.getByRole("button", {
          name: "Re-seed starter capsule in Classic Cool",
        }),
      );

      const dialog = screen.getByRole("alertdialog");
      expect(dialog.textContent).toContain("2 Owned and 1 Upgrade");
      const confirmButton = within(dialog).getByRole("button", {
        name: "Re-seed starter capsule",
      }) as HTMLButtonElement;
      expect(confirmButton.className).toContain("bg-danger");
      expect(confirmButton.disabled).toBe(true);

      fireEvent.click(
        within(dialog).getByRole("button", { name: /Download backup JSON/i }),
      );
      expect(onExportJson).toHaveBeenCalledTimes(1);
      expect(
        within(dialog).getByRole("button", {
          name: /Backup download requested/i,
        }),
      ).toBeTruthy();
      expect(dialog.textContent).toContain(
        "verify the saved file before re-seeding",
      );
      expect(onResetAndReseed).not.toHaveBeenCalled();

      const ackCheckbox = within(dialog).getByRole("checkbox", {
        name: /2 Owned and 1 Upgrade/i,
      }) as HTMLInputElement;
      expect(ackCheckbox.checked).toBe(false);
      fireEvent.click(ackCheckbox);
      expect(confirmButton.disabled).toBe(false);

      fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
      fireEvent.click(
        screen.getByRole("button", {
          name: "Re-seed starter capsule in Classic Cool",
        }),
      );

      const reopenedDialog = screen.getByRole("alertdialog");
      const reopenedConfirm = within(reopenedDialog).getByRole("button", {
        name: "Re-seed starter capsule",
      }) as HTMLButtonElement;
      const reopenedCheckbox = within(reopenedDialog).getByRole("checkbox", {
        name: /2 Owned and 1 Upgrade/i,
      }) as HTMLInputElement;
      expect(reopenedCheckbox.checked).toBe(false);
      expect(reopenedConfirm.disabled).toBe(true);
      expect(
        within(reopenedDialog).getByRole("button", {
          name: /Download backup JSON/i,
        }),
      ).toBeTruthy();

      fireEvent.click(reopenedCheckbox);
      expect(reopenedConfirm.disabled).toBe(false);
      fireEvent.click(reopenedConfirm);
      expect(onResetAndReseed).toHaveBeenCalledTimes(1);
      expect(onResetAndReseed).toHaveBeenCalledWith("mid-cool");
      expect(container.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);
    } finally {
      createObjectUrlSpy.mockRestore();
      revokeObjectUrlSpy.mockRestore();
    }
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
        activePalette: getPalette("mid-cool"),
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
    expect(within(previewRegion).getByText("Teal")).toBeTruthy();
    expect(
      within(previewRegion).getByText("Hover or tap any swatch to inspect"),
    ).toBeTruthy();
    const terracottaBtn = within(previewRegion).getByRole("button", {
      name: "Terracotta (Accent)",
    });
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

    const tealChipBtn = within(previewRegion).getByRole("button", {
      name: "Teal",
    });
    fireEvent.click(tealChipBtn);
    expect(tealChipBtn.getAttribute("aria-pressed")).toBe("true");
    expect(within(previewRegion).getByText(/· Accent/)).toBeTruthy();
    fireEvent.click(tealChipBtn);
    expect(tealChipBtn.getAttribute("aria-pressed")).toBe("false");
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
    expect(screen.getByText("Amber")).toBeTruthy();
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
    expect(screen.getByText("6. Color appetite")).toBeTruthy();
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
        name: /^Subtle, muted accents/i,
      }),
    );

    const recommendedGroup = within(colorSection).getByRole("group", {
      name: "Recommended palettes",
    });
    const bestMatchCard = within(recommendedGroup).getByRole("button", {
      name: /Best match.*Light Warm/i,
    });
    const alsoCloseCard = within(recommendedGroup).getByRole("button", {
      name: /Also close.*Crisp Warm/i,
    });
    expect(bestMatchCard.getAttribute("aria-pressed")).toBe("true");
    expect(alsoCloseCard.getAttribute("aria-pressed")).toBe("false");
    expect(bestMatchCard.querySelectorAll("span[style]")).toHaveLength(
      resolvePalette("light-warm", "balanced").swatches.length,
    );
    expect(alsoCloseCard.querySelectorAll("span[style]")).toHaveLength(
      resolvePalette("crisp-warm", "balanced").swatches.length,
    );
    expect(screen.getByText("Light Warm preview")).toBeTruthy();

    fireEvent.click(alsoCloseCard);
    expect(alsoCloseCard.getAttribute("aria-pressed")).toBe("true");
    expect(bestMatchCard.getAttribute("aria-pressed")).toBe("false");
    expect(screen.getByText("Crisp Warm preview")).toBeTruthy();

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
    const crispWarmCard = within(paletteGroup).getByRole("button", {
      name: /^Crisp Warm/i,
    });
    expect(crispWarmCard.getAttribute("aria-pressed")).toBe("true");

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
        name: /^Subtle, muted accents/i,
      }),
    );

    const recommendedGroup = within(colorSection).getByRole("group", {
      name: "Recommended palettes",
    });
    fireEvent.click(
      within(recommendedGroup).getByRole("button", {
        name: /Also close.*Crisp Warm/i,
      }),
    );
    expect(screen.getByText("Crisp Warm preview")).toBeTruthy();

    // Changing only Q6 appetite retains the selected Also close candidate (Crisp Warm)
    fireEvent.click(
      within(colorSection).getByRole("button", {
        name: /^Clear, confident accents/i,
      }),
    );
    expect(
      within(colorSection)
        .getByRole("button", { name: /Also close.*Crisp Warm/i })
        .getAttribute("aria-pressed"),
    ).toBe("true");
    expect(screen.getByText("Crisp Warm preview")).toBeTruthy();
    expect(
      within(colorSection)
        .getByRole("button", {
          name: /Also close.*Crisp Warm/i,
        })
        .querySelectorAll("span[style]"),
    ).toHaveLength(resolvePalette("crisp-warm", "rich").swatches.length);

    // Navigating to Pick directly -> Recommend a palette and Continue -> Back preserves answers & selection
    fireEvent.click(screen.getByRole("button", { name: /^Pick directly$/i }));
    fireEvent.click(
      screen.getByRole("button", { name: /^Recommend a palette$/i }),
    );
    expect(screen.queryByText(/0 of 6 answered/i)).toBeNull();
    expect(
      within(colorSection)
        .getByRole("button", { name: /Also close.*Crisp Warm/i })
        .getAttribute("aria-pressed"),
    ).toBe("true");

    fireEvent.click(screen.getByRole("button", { name: /^Continue$/i }));
    fireEvent.click(screen.getByRole("button", { name: /^Back$/i }));
    expect(screen.queryByText(/0 of 6 answered/i)).toBeNull();
    expect(
      screen
        .getByRole("button", { name: /Also close.*Crisp Warm/i })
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
        name: /^Clear, confident accents/i,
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
        name: /^Clear, confident accents/i,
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
        .getByRole("button", { name: /^Subtle, muted accents/i })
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
});

describe("schema migration invariants", () => {
  it("uses a versionless STORAGE_KEY", () => {
    expect(STORAGE_KEY).toBe("lesswear:state");
  });

  it("registers a migration function for every prior schema version", () => {
    for (let v = 1; v < SCHEMA_VERSION; v += 1) {
      expect(Object.hasOwn(MIGRATIONS, v)).toBe(true);
      expect(typeof MIGRATIONS[v]).toBe("function");
    }
  });

  it("provides at least one storage fixture for every schema version from 1 to SCHEMA_VERSION", () => {
    expect(existsSync(STORAGE_FIXTURES_DIR)).toBe(true);
    expect(statSync(STORAGE_FIXTURES_DIR).isDirectory()).toBe(true);

    const files = readdirSync(STORAGE_FIXTURES_DIR);
    for (let v = 1; v <= SCHEMA_VERSION; v += 1) {
      const prefix = `v${v}-`;
      const hasFixture = files.some(
        (file) => file.startsWith(prefix) && file.endsWith(".json"),
      );
      expect(
        hasFixture,
        `Missing storage fixture matching ${prefix}*.json in tests/fixtures/storage`,
      ).toBe(true);
    }
  });

  it("migrates and validates every versioned storage fixture to SCHEMA_VERSION", () => {
    expect(existsSync(STORAGE_FIXTURES_DIR)).toBe(true);
    const fixtureFiles = readdirSync(STORAGE_FIXTURES_DIR)
      .filter((file) => /^v\d+-.*\.json$/.test(file))
      .sort();
    expect(fixtureFiles.length).toBeGreaterThan(0);

    for (const file of fixtureFiles) {
      const raw = readFileSync(join(STORAGE_FIXTURES_DIR, file), "utf8");
      const parsed: unknown = JSON.parse(raw);

      const migrated = migrateAppState(parsed);
      expect(migrated.ok, `${file} failed migrateAppState`).toBe(true);
      if (migrated.ok) {
        expect(migrated.toVersion, `${file} toVersion`).toBe(SCHEMA_VERSION);
        const validated = validateAppState(migrated.data);
        expect(validated.ok, `${file} failed validateAppState`).toBe(true);
      }

      const imported = importStateJson(raw);
      expect(imported.ok, `${file} failed importStateJson`).toBe(true);
      if (imported.ok) {
        expect(imported.state.schemaVersion, `${file} schemaVersion`).toBe(
          SCHEMA_VERSION,
        );
      }
    }
  });

  it("loads and migrates v1 fixtures from LEGACY_STORAGE_KEY read-only and clears both keys", () => {
    expect(LEGACY_STORAGE_KEY).toBe("lesswear:state:v1");
    expect(existsSync(STORAGE_FIXTURES_DIR)).toBe(true);

    const v1Fixtures = readdirSync(STORAGE_FIXTURES_DIR)
      .filter((file) => /^v1-.*\.json$/.test(file))
      .sort();
    expect(v1Fixtures.length).toBeGreaterThan(0);

    try {
      for (const file of v1Fixtures) {
        window.localStorage.clear();
        const raw = readFileSync(join(STORAGE_FIXTURES_DIR, file), "utf8");
        window.localStorage.setItem(LEGACY_STORAGE_KEY, raw);

        const loaded = loadAppState();
        expect(loaded.storageError, `${file} storageError`).toBeNull();
        expect(loaded.state.schemaVersion, `${file} schemaVersion`).toBe(
          SCHEMA_VERSION,
        );

        const imported = importStateJson(raw);
        expect(imported.ok, `${file} failed importStateJson`).toBe(true);
        if (imported.ok) {
          expect(loaded.state, `${file} loaded state`).toEqual(imported.state);
        }

        expect(
          window.localStorage.getItem(LEGACY_STORAGE_KEY),
          `${file} mutated LEGACY_STORAGE_KEY`,
        ).toBe(raw);
        expect(
          window.localStorage.getItem(STORAGE_KEY),
          `${file} unexpectedly wrote STORAGE_KEY`,
        ).toBeNull();
      }

      window.localStorage.setItem(STORAGE_KEY, "{corrupt");
      window.localStorage.setItem(LEGACY_STORAGE_KEY, "{corrupt-v1");
      expect(clearSavedAppState()).toEqual({ ok: true });
      expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();
      expect(window.localStorage.getItem(LEGACY_STORAGE_KEY)).toBeNull();
    } finally {
      window.localStorage.clear();
    }
  });

  it("loads every versioned fixture via loadAppState from STORAGE_KEY without mutating storage or migration input", () => {
    expect(existsSync(STORAGE_FIXTURES_DIR)).toBe(true);
    const fixtureFiles = readdirSync(STORAGE_FIXTURES_DIR)
      .filter((file) => /^v\d+-.*\.json$/.test(file))
      .sort();
    expect(fixtureFiles.length).toBeGreaterThan(0);

    try {
      for (const file of fixtureFiles) {
        window.localStorage.clear();
        const raw = readFileSync(join(STORAGE_FIXTURES_DIR, file), "utf8");
        const parsed: unknown = JSON.parse(raw);
        const snapshot = structuredClone(parsed);

        const migrated = migrateAppState(parsed);
        expect(migrated.ok, `${file} failed migrateAppState`).toBe(true);
        expect(parsed, `${file} mutated input in migrateAppState`).toEqual(
          snapshot,
        );

        window.localStorage.setItem(STORAGE_KEY, raw);
        const loaded = loadAppState();
        expect(loaded.storageError, `${file} storageError`).toBeNull();
        expect(loaded.state.schemaVersion, `${file} schemaVersion`).toBe(
          SCHEMA_VERSION,
        );
        expect(
          window.localStorage.getItem(STORAGE_KEY),
          `${file} mutated STORAGE_KEY`,
        ).toBe(raw);
      }
    } finally {
      window.localStorage.clear();
    }
  });
});
