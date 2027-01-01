import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { createElement, useState } from "react";
import { parseSync } from "vite";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../src/App";
import { ItemDetailSheet } from "../src/components/ItemDetailSheet";
import { ReferenceView } from "../src/components/ReferenceView";
import { WardrobeView } from "../src/components/WardrobeView";
import { DEFAULT_COLOR_APPETITE } from "../src/data/palettes";
import { DEFAULT_STARTER_ROUTINE } from "../src/data/routineOptions";
import type { StorageSyncController } from "../src/hooks/useStorageSync";
import type { ItemColorUpdate } from "../src/hooks/useWardrobeStore";
import {
  clearOnboardingDraft,
  ONBOARDING_DRAFT_RESET_KEY,
} from "../src/lib/onboardingDraft";
import {
  findClosestPaletteSwatch,
  findOffPaletteItems,
  isInPaletteOrReduced,
  planNeedRecolor,
} from "../src/lib/paletteCohesion";
import {
  DEFAULT_PALETTE_HARMONY,
  DEFAULT_PALETTE_VIBRANCY,
} from "../src/lib/paletteTuning";
import { planSeedDrift } from "../src/lib/seedDrift";
import {
  buildSeededCloset,
  buildStarterCapsule,
  computeScheduleDemand,
  getActiveCoachPools,
  getPalette,
  isSockGarmentType,
  planRoutineSync,
  resolvePalette,
  updateDefaultItemTitle,
} from "../src/lib/seeding";
import {
  createDefaultState,
  exportStateJson,
  importStateJson,
  LEGACY_STORAGE_KEY,
  STORAGE_KEY,
  type ValidationResult,
} from "../src/lib/storage";
import { STORAGE_PROVIDERS } from "../src/lib/storageProviders";
import { SYNC_STORAGE_KEY } from "../src/lib/syncSettings";
import {
  type RemoteFileRef,
  type StorageResult,
  SYNC_SCHEMA_VERSION,
  type SyncMetadata,
} from "../src/types/storage";
import {
  type AppState,
  COLOR_APPETITES,
  DEFAULT_WARDROBE_TRACK,
  GARMENT_CATEGORIES,
  GARMENT_CATEGORY_BY_TYPE,
  GARMENT_LABEL_BY_TYPE,
  GARMENT_TYPES,
  type GarmentType,
  type ItemStatus,
  PALETTE_HARMONIES,
  PALETTE_IDS,
  PALETTE_VIBRANCIES,
  type PaletteId,
  type PaletteMoodTuning,
  type ReferenceProfile,
  SCHEMA_VERSION,
  SOCK_GARMENT_TYPES,
  type StarterRoutine,
  WARDROBE_TRACKS,
  type WardrobeItem,
} from "../src/types/wardrobe";
import { collectPurifiedDataViolations } from "./helpers/boundaryAst";
import { HEX_SWATCH_PATTERN } from "./helpers/colorMath";
import { StatefulReferenceTrackHarness } from "./helpers/referenceTrackHarness";
import { collectSourceFiles } from "./helpers/sourceScan";

afterEach(() => {
  cleanup();
  clearOnboardingDraft();
  window.localStorage.removeItem(ONBOARDING_DRAFT_RESET_KEY);
});

const ROOT_DIR = resolve(".");
const SRC_DIR = join(ROOT_DIR, "src");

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
        formal: "never",
      },
      climate: "four-season",
    } as const;
    const stateWithRoutine = {
      ...baseState,
      seeded: true,
      items: buildSeededCloset("mid-warm", initialRoutine),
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
      screen.getByText(
        /Owned, Upgrade, edited, and manually added pieces stay untouched\./,
      ),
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
            formal: "never",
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
        // Sock groups must stay validator-clean: an Owned sock group always
        // owns its full target, unlike the status-only clothing flip.
        ...(SOCK_GARMENT_TYPES.some((sockType) => sockType === item.garmentType)
          ? { ownedCount: item.targetCount ?? 0 }
          : {}),
      })),
      profile: {
        ...stateWithRoutine.profile,
        starterRoutine: {
          coverage: {
            lounge: "1-2-days",
            everyday: "never",
            "smart-casual": "never",
            "business-casual": "never",
            formal: "never",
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
      screen.getByText(/Nothing to change—\d+ extra protected/),
    ).toBeTruthy();
    const syncButton = screen.getByRole("button", {
      name: "Sync roadmap to routine",
    }) as HTMLButtonElement;
    expect(syncButton.disabled).toBe(true);
    expect(syncButton.className).not.toContain("bg-ink");
  });

  it("enables and applies a routine sync whose only delta is a sock pair-target correction (#109)", () => {
    // A target-only plan has no adds or removals: seeded clothing matches the
    // routine exactly, but one untouched zero-owned sock group drifted from
    // its demand target (e.g. restored from an older backup). The sync action
    // must stay available so the engine-side correction can land.
    // Issue #125 rename: casual-dress-socks seed per color group on the
    // default mid-cool closet; drift only the Navy group so a single
    // untouched zero-owned group drifts and the plan's only delta is one
    // correction — asserted against Navy's captured id and original target
    // so a planner that corrected the wrong group cannot pass.
    const seededCloset = buildSeededCloset("mid-cool", DEFAULT_STARTER_ROUTINE);
    const navyOriginal = seededCloset.find(
      (item) =>
        item.garmentType === "casual-dress-socks" && item.colorName === "Navy",
    );
    if (!navyOriginal) {
      throw new Error("missing Navy casual-dress-socks group");
    }
    const driftedNavyId = navyOriginal.id;
    const driftedNavyOriginalTarget = navyOriginal.targetCount ?? 0;
    const onSyncRoutine = vi.fn();
    const items = seededCloset.map((item) =>
      item.id === driftedNavyId
        ? { ...item, targetCount: (item.targetCount ?? 0) + 3 }
        : item,
    );
    const state = {
      ...createDefaultState("mid-cool"),
      seeded: true,
      items,
      profile: {
        ...createDefaultState("mid-cool").profile,
        starterRoutine: DEFAULT_STARTER_ROUTINE,
      },
    };
    const plan = planRoutineSync(
      items,
      "mid-cool",
      DEFAULT_STARTER_ROUTINE,
      DEFAULT_COLOR_APPETITE,
      ROUTINE_SEED_TUNING,
      DEFAULT_WARDROBE_TRACK,
    );
    // Precondition: the drifted target is the plan's only delta, and it
    // corrects exactly the drifted Navy group back to its original target.
    expect(plan.toAdd).toHaveLength(0);
    expect(plan.toRemoveIds).toHaveLength(0);
    expect(plan.sockTargetUpdates).toEqual([
      {
        id: driftedNavyId,
        targetCount: driftedNavyOriginalTarget,
        season: "Year-Round",
      },
    ]);

    render(
      createElement(ReferenceView, {
        state,
        onUpdateProfile: vi.fn(),
        onResetAndReseed: vi.fn(),
        onSyncRoutine,
        onExportJson: () => "{}",
        onImportJson: () => ({ ok: true as const, state }),
      }),
    );

    const syncButton = screen.getByRole("button", {
      name: "Sync roadmap to routine",
    }) as HTMLButtonElement;
    expect(syncButton.disabled).toBe(false);
    expect(screen.getByText(/Adjusts 1 sock group/)).toBeTruthy();
    fireEvent.click(syncButton);
    expect(onSyncRoutine).toHaveBeenCalledTimes(1);
  });

  // Shared recipe for the sync-breakdown disclosure tests: the starter capsule
  // is seeded with a routine whose business-casual tier is Never, mirroring the
  // first test above, so bumping that tier produces a deterministic pending
  // sync (adds only, no removals, no protected surplus).
  const ROUTINE_SEED_TUNING: PaletteMoodTuning = {
    vibrancy: DEFAULT_PALETTE_VIBRANCY,
    harmony: DEFAULT_PALETTE_HARMONY,
  };

  function buildSeededRoutineState(
    paletteId: PaletteId,
    routine: StarterRoutine,
  ): AppState {
    const baseState = createDefaultState(paletteId);
    return {
      ...baseState,
      seeded: true,
      items: buildSeededCloset(paletteId, routine),
      profile: {
        ...baseState.profile,
        starterRoutine: routine,
      },
    };
  }

  it("discloses the exact pending sync silhouettes in a collapsed-by-default panel", () => {
    const onSyncRoutine = vi.fn();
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
    const updatedRoutine = {
      ...initialRoutine,
      coverage: {
        ...initialRoutine.coverage,
        "business-casual": "3-5-days" as const,
      },
    };
    const matchingState = buildSeededRoutineState("mid-warm", initialRoutine);
    const pendingState = {
      ...matchingState,
      profile: {
        ...matchingState.profile,
        starterRoutine: updatedRoutine,
      },
    };

    const { container } = render(
      createElement(ReferenceView, {
        state: pendingState,
        onUpdateProfile: vi.fn(),
        onResetAndReseed: vi.fn(),
        onSyncRoutine,
        onExportJson: () => "{}",
        onImportJson: () => ({ ok: true as const, state: pendingState }),
      }),
    );

    // Resolve the label the same way the view does: plan the sync on identical
    // inputs and take the first added silhouette's display label.
    const syncPlan = planRoutineSync(
      matchingState.items,
      "mid-warm",
      updatedRoutine,
      DEFAULT_COLOR_APPETITE,
      ROUTINE_SEED_TUNING,
      DEFAULT_WARDROBE_TRACK,
    );
    const firstAdded = syncPlan.toAdd[0];
    if (!firstAdded) {
      throw new Error("Expected the bumped routine to have pending adds");
    }
    const addedLabel = GARMENT_LABEL_BY_TYPE[firstAdded.garmentType];

    const disclosureToggle = screen.getByRole("button", {
      name: /See the exact pieces/i,
    }) as HTMLButtonElement;
    expect(disclosureToggle.getAttribute("aria-expanded")).toBe("false");
    expect(disclosureToggle.textContent ?? "").toContain("Review");
    // Structural collapsed check: the controlled panel is unrendered entirely,
    // so the leakage probe does not depend on text-absence alone.
    const collapsedPanelId = disclosureToggle.getAttribute("aria-controls");
    expect(collapsedPanelId).toBeTruthy();
    expect(document.getElementById(collapsedPanelId ?? "")).toBeNull();
    expect(screen.queryByText(addedLabel)).toBeNull();
    expect(container.textContent ?? "").not.toContain(addedLabel);

    fireEvent.click(disclosureToggle);

    expect(disclosureToggle.getAttribute("aria-expanded")).toBe("true");
    expect(disclosureToggle.textContent ?? "").toContain("Hide");
    expect(disclosureToggle.className).toContain("min-h-11");

    const panelId = disclosureToggle.getAttribute("aria-controls");
    if (!panelId) {
      throw new Error("Expected the disclosure toggle to control a panel id");
    }
    const panel = document.getElementById(panelId);
    expect(panel).toBeTruthy();
    expect(panel?.textContent ?? "").toContain(addedLabel);
    expect(/\d/.test(panel?.textContent ?? "")).toBe(true);
    expect(container.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);

    const pendingSyncButton = screen.getByRole("button", {
      name: "Sync roadmap to routine",
    }) as HTMLButtonElement;
    expect(pendingSyncButton.disabled).toBe(false);
    fireEvent.click(pendingSyncButton);
    expect(onSyncRoutine).toHaveBeenCalledWith(updatedRoutine);
  });

  it("keeps planRoutineSync toAdd in canonical category and silhouette order (issue #21)", () => {
    // Load-bearing for the collapsed-leakage probe above: the probe asserts
    // that toAdd[0]'s label appears nowhere on the page while collapsed, and
    // starter-template file order would lead with "Chinos", which permanently
    // occurs in the always-visible menswear track hint ("Chinos, button-downs,
    // oxfords, suits & ties"). planRoutineSync must therefore surface minted
    // adds in canonical wardrobe order — GARMENT_CATEGORIES, then
    // GARMENT_TYPES — and removing that sort is a regression, not a
    // simplification. Ids, colors, and counts are minted per-slot before the
    // sort, so only output ordering is pinned here.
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
    const updatedRoutine = {
      ...initialRoutine,
      coverage: {
        ...initialRoutine.coverage,
        "business-casual": "3-5-days" as const,
      },
    };
    const matchingState = buildSeededRoutineState("mid-warm", initialRoutine);
    const syncPlan = planRoutineSync(
      matchingState.items,
      "mid-warm",
      updatedRoutine,
      DEFAULT_COLOR_APPETITE,
      ROUTINE_SEED_TUNING,
      DEFAULT_WARDROBE_TRACK,
    );
    expect(syncPlan.toAdd.length).toBeGreaterThan(0);

    const orderingViolations: string[] = [];
    let lastCategoryRank = -1;
    let lastTypeIndex = -1;
    for (const added of syncPlan.toAdd) {
      const categoryRank = GARMENT_CATEGORIES.indexOf(
        GARMENT_CATEGORY_BY_TYPE[added.garmentType],
      );
      const typeIndex = GARMENT_TYPES.indexOf(added.garmentType);
      if (categoryRank < lastCategoryRank) {
        orderingViolations.push(
          `'${added.garmentType}' regresses category order after category rank ${lastCategoryRank}`,
        );
      } else if (
        categoryRank === lastCategoryRank &&
        typeIndex < lastTypeIndex
      ) {
        orderingViolations.push(
          `'${added.garmentType}' regresses silhouette order within category rank ${categoryRank}`,
        );
      }
      lastCategoryRank = categoryRank;
      lastTypeIndex = typeIndex;
    }
    expect(orderingViolations).toEqual([]);
  });

  it("discloses protected surplus per silhouette even when no sync changes are pending", () => {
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
    const matchingState = buildSeededRoutineState("mid-warm", initialRoutine);
    const shrunkRoutine = {
      coverage: {
        lounge: "1-2-days",
        everyday: "never",
        "smart-casual": "never",
        "business-casual": "never",
        formal: "never",
      } as const,
      climate: "four-season" as const,
    };
    const protectedState = {
      ...matchingState,
      items: matchingState.items.map((item) => ({
        ...item,
        status: "Owned" as const,
        // Sock groups must stay validator-clean: an Owned sock group always
        // owns its full target, unlike the status-only clothing flip.
        ...(SOCK_GARMENT_TYPES.some((sockType) => sockType === item.garmentType)
          ? { ownedCount: item.targetCount ?? 0 }
          : {}),
      })),
      profile: {
        ...matchingState.profile,
        starterRoutine: shrunkRoutine,
      },
    };

    const { container } = render(
      createElement(ReferenceView, {
        state: protectedState,
        onUpdateProfile: vi.fn(),
        onResetAndReseed: vi.fn(),
        onSyncRoutine: vi.fn(),
        onExportJson: () => "{}",
        onImportJson: () => ({ ok: true as const, state: protectedState }),
      }),
    );

    const syncPlan = planRoutineSync(
      protectedState.items,
      "mid-warm",
      shrunkRoutine,
      DEFAULT_COLOR_APPETITE,
      ROUTINE_SEED_TUNING,
      DEFAULT_WARDROBE_TRACK,
    );
    expect(syncPlan.toAdd.length).toBe(0);
    expect(syncPlan.toRemoveIds.length).toBe(0);
    expect(syncPlan.protectedSurplusCount).toBeGreaterThan(0);

    // Pick a guaranteed protected-surplus silhouette the plan must report: a
    // non-pooled garment type whose Owned count exceeds its fixed target.
    const demand = computeScheduleDemand(shrunkRoutine, DEFAULT_WARDROBE_TRACK);
    const pooledTypes = new Set<GarmentType>(
      getActiveCoachPools(shrunkRoutine, DEFAULT_WARDROBE_TRACK).flatMap(
        (pool) => pool.types,
      ),
    );
    const existingCountByType = new Map<GarmentType, number>();
    for (const item of protectedState.items) {
      existingCountByType.set(
        item.garmentType,
        (existingCountByType.get(item.garmentType) ?? 0) + 1,
      );
    }
    let protectedSurplusLabel: string | undefined;
    for (const [garmentType, existingCount] of existingCountByType) {
      if (
        !pooledTypes.has(garmentType) &&
        existingCount > demand.fixedCounts[garmentType]
      ) {
        protectedSurplusLabel = GARMENT_LABEL_BY_TYPE[garmentType];
        break;
      }
    }
    if (!protectedSurplusLabel) {
      throw new Error(
        "Expected a protected surplus silhouette outside the active pools",
      );
    }

    const disclosureToggle = screen.getByRole("button", {
      name: /See the exact pieces/i,
    }) as HTMLButtonElement;
    expect(disclosureToggle.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(disclosureToggle);
    expect(disclosureToggle.getAttribute("aria-expanded")).toBe("true");

    const panelId = disclosureToggle.getAttribute("aria-controls");
    if (!panelId) {
      throw new Error("Expected the disclosure toggle to control a panel id");
    }
    const panel = document.getElementById(panelId);
    expect(panel).toBeTruthy();
    expect(panel?.textContent ?? "").toContain(protectedSurplusLabel);
    expect(/\d/.test(panel?.textContent ?? "")).toBe(true);
    expect(container.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);

    expect(
      screen.getByText(/Nothing to change—\d+ extra protected/),
    ).toBeTruthy();
    const syncButton = screen.getByRole("button", {
      name: "Sync roadmap to routine",
    }) as HTMLButtonElement;
    expect(syncButton.disabled).toBe(true);
  });

  it("omits the sync breakdown disclosure when the wardrobe already matches the routine", () => {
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
    const matchingState = buildSeededRoutineState("mid-warm", initialRoutine);

    render(
      createElement(ReferenceView, {
        state: matchingState,
        onUpdateProfile: vi.fn(),
        onResetAndReseed: vi.fn(),
        onSyncRoutine: vi.fn(),
        onExportJson: () => "{}",
        onImportJson: () => ({ ok: true as const, state: matchingState }),
      }),
    );

    expect(
      screen.queryByRole("button", { name: /See the exact pieces/i }),
    ).toBeNull();
    expect(
      screen.getByText("Your wardrobe already matches this routine."),
    ).toBeTruthy();
  });

  it("omits the sync breakdown disclosure and keeps the guidance copy when every tier is Never", () => {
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
    const matchingState = buildSeededRoutineState("mid-warm", initialRoutine);
    const allNeverState = {
      ...matchingState,
      profile: {
        ...matchingState.profile,
        starterRoutine: {
          coverage: {
            lounge: "never",
            everyday: "never",
            "smart-casual": "never",
            "business-casual": "never",
            formal: "never",
          } as const,
          climate: "four-season" as const,
        },
      },
    };

    render(
      createElement(ReferenceView, {
        state: allNeverState,
        onUpdateProfile: vi.fn(),
        onResetAndReseed: vi.fn(),
        onSyncRoutine: vi.fn(),
        onExportJson: () => "{}",
        onImportJson: () => ({ ok: true as const, state: allNeverState }),
      }),
    );

    expect(
      screen.queryByRole("button", { name: /See the exact pieces/i }),
    ).toBeNull();
    expect(
      screen.getByText(/Select at least one active style below/),
    ).toBeTruthy();
  });

  it("keeps the sync breakdown disclosure between the sync status row and the routine controls", () => {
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
    const updatedRoutine = {
      ...initialRoutine,
      coverage: {
        ...initialRoutine.coverage,
        "business-casual": "3-5-days" as const,
      },
    };
    const matchingState = buildSeededRoutineState("mid-warm", initialRoutine);
    const pendingState = {
      ...matchingState,
      profile: {
        ...matchingState.profile,
        starterRoutine: updatedRoutine,
      },
    };

    const { container } = render(
      createElement(ReferenceView, {
        state: pendingState,
        onUpdateProfile: vi.fn(),
        onResetAndReseed: vi.fn(),
        onSyncRoutine: vi.fn(),
        onExportJson: () => "{}",
        onImportJson: () => ({ ok: true as const, state: pendingState }),
      }),
    );

    const statusRowCopy = screen.getByText(
      /Owned, Upgrade, edited, and manually added pieces stay untouched\./,
    );
    const disclosureToggle = screen.getByRole("button", {
      name: /See the exact pieces/i,
    });
    expect(
      statusRowCopy.compareDocumentPosition(disclosureToggle) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    const routineControlsHeading = screen.getByText(
      "Days to cover per dress level",
    );
    expect(
      disclosureToggle.compareDocumentPosition(routineControlsHeading) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(disclosureToggle.parentElement?.className ?? "").toContain("mt-3");
    expect(disclosureToggle.parentElement?.className ?? "").toContain(
      "border-hairline",
    );
    expect(disclosureToggle.parentElement?.className ?? "").toContain(
      "rounded-lg",
    );

    // The pre-existing pending-sync assertions of the first test still hold.
    expect(
      screen.getByText(
        /Owned, Upgrade, edited, and manually added pieces stay untouched\./,
      ),
    ).toBeTruthy();
    expect(
      screen.queryByText("Your wardrobe already matches this routine."),
    ).toBeNull();
    const pendingSyncButton = screen.getByRole("button", {
      name: "Sync roadmap to routine",
    }) as HTMLButtonElement;
    expect(pendingSyncButton.disabled).toBe(false);
    expect(pendingSyncButton.className).toContain("bg-ink");
    expect(pendingSyncButton.className).toContain("text-surface");
    expect(
      pendingSyncButton.compareDocumentPosition(routineControlsHeading) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(container.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);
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

  it("requires Re-seed acknowledgment for a Need sock group holding owned pairs but not for an untouched zero-owned group (#109)", () => {
    const baseState = createDefaultState("mid-cool");
    const sockGroup = {
      id: "starter-mid-cool-accessories-crew-socks",
      title: "Charcoal Crew Socks",
      category: "Accessories" as const,
      garmentType: "crew-socks" as const,
      colorName: "Charcoal",
      colorHex: "#363B40",
      season: "Year-Round" as const,
      status: "Need" as const,
      notes: "",
      ownedCount: 2,
      targetCount: 5,
    };
    const onResetAndReseed = vi.fn();

    function renderReseed(state: typeof baseState) {
      return render(
        createElement(ReferenceView, {
          state,
          onUpdateProfile: () => {},
          onResetAndReseed,
          onSyncRoutine: () => {},
          onExportJson: () => "",
          onImportJson: () => ({ ok: true as const, state }),
        }),
      );
    }

    // Control: an untouched 0/5 group holds no recorded pairs — no guard.
    try {
      const untouched = renderReseed({
        ...baseState,
        seeded: true,
        items: [{ ...sockGroup, ownedCount: 0 }],
        profile: {
          ...baseState.profile,
          starterRoutine: DEFAULT_STARTER_ROUTINE,
        },
      });
      fireEvent.click(
        screen.getByRole("button", {
          name: "Re-seed starter capsule in Classic Cool",
        }),
      );
      const untouchedDialog = screen.getByRole("alertdialog");
      expect(within(untouchedDialog).queryByRole("checkbox")).toBeNull();
      fireEvent.click(
        within(untouchedDialog).getByRole("button", {
          name: "Re-seed starter capsule",
        }),
      );
      expect(onResetAndReseed).toHaveBeenCalledTimes(1);
      untouched.unmount();
    } finally {
      window.localStorage.clear();
    }

    // A 2/5 Need group holds two recorded pairs — partial ownership gates
    // the destructive replacement exactly like Owned/Upgrade pieces.
    try {
      const partial = renderReseed({
        ...baseState,
        seeded: true,
        items: [sockGroup],
        profile: {
          ...baseState.profile,
          starterRoutine: DEFAULT_STARTER_ROUTINE,
        },
      });
      fireEvent.click(
        screen.getByRole("button", {
          name: "Re-seed starter capsule in Classic Cool",
        }),
      );
      const dialog = screen.getByRole("alertdialog");
      expect(dialog.textContent).toContain("1 sock group with owned pairs");
      const confirmButton = within(dialog).getByRole("button", {
        name: "Re-seed starter capsule",
      }) as HTMLButtonElement;
      expect(confirmButton.disabled).toBe(true);
      const ackCheckbox = within(dialog).getByRole("checkbox", {
        name: /1 sock group with owned pairs/i,
      }) as HTMLInputElement;
      fireEvent.click(ackCheckbox);
      expect(confirmButton.disabled).toBe(false);

      // A wardrobe change while the dialog is open — an in-flight backup
      // import committing a second partially owned group — invalidates the
      // stale acknowledgment; its blast radius no longer matches.
      const importedState = {
        ...baseState,
        seeded: true,
        items: [
          sockGroup,
          {
            ...sockGroup,
            id: "starter-mid-cool-accessories-boot-socks",
            title: "Charcoal Boot Socks",
            garmentType: "boot-socks" as const,
          },
        ],
        profile: {
          ...baseState.profile,
          starterRoutine: DEFAULT_STARTER_ROUTINE,
        },
      };
      partial.rerender(
        createElement(ReferenceView, {
          state: importedState,
          onUpdateProfile: () => {},
          onResetAndReseed,
          onSyncRoutine: () => {},
          onExportJson: () => "",
          onImportJson: () => ({ ok: true as const, state: importedState }),
        }),
      );
      expect(
        (
          within(screen.getByRole("alertdialog")).getByRole("button", {
            name: "Re-seed starter capsule",
          }) as HTMLButtonElement
        ).disabled,
      ).toBe(true);
      // A fresh acknowledgment covers the new blast radius.
      fireEvent.click(
        within(screen.getByRole("alertdialog")).getByRole("checkbox", {
          name: /2 sock groups with owned pairs/i,
        }) as HTMLInputElement,
      );
      expect(
        (
          within(screen.getByRole("alertdialog")).getByRole("button", {
            name: "Re-seed starter capsule",
          }) as HTMLButtonElement
        ).disabled,
      ).toBe(false);

      // Sharper still: a committed import that REPLACES a protected group
      // with identical counts (boot 2/5 out, dress 2/5 in) keeps the
      // protected-group count AND the total owned pairs at two — a guard
      // keyed to counts alone would survive. The items-identity
      // invalidation clears the acknowledgment regardless.
      const replacedState = {
        ...importedState,
        items: [
          sockGroup,
          {
            ...sockGroup,
            id: "starter-mid-cool-accessories-dress-socks",
            title: "Navy Dress Socks",
            garmentType: "dress-socks" as const,
            season: "Year-Round" as const,
          },
        ],
      };
      partial.rerender(
        createElement(ReferenceView, {
          state: replacedState,
          onUpdateProfile: () => {},
          onResetAndReseed,
          onSyncRoutine: () => {},
          onExportJson: () => "",
          onImportJson: () => ({ ok: true as const, state: replacedState }),
        }),
      );
      expect(
        (
          within(screen.getByRole("alertdialog")).getByRole("button", {
            name: "Re-seed starter capsule",
          }) as HTMLButtonElement
        ).disabled,
      ).toBe(true);
      fireEvent.click(
        within(screen.getByRole("alertdialog")).getByRole("checkbox", {
          name: /2 sock groups with owned pairs/i,
        }) as HTMLInputElement,
      );
      fireEvent.click(
        within(screen.getByRole("alertdialog")).getByRole("button", {
          name: "Re-seed starter capsule",
        }),
      );
      expect(onResetAndReseed).toHaveBeenCalledTimes(2);
      partial.unmount();
    } finally {
      window.localStorage.clear();
    }
  });
});

describe("off-palette review boundaries (#20)", () => {
  it("keeps WardrobeView cards free of off-palette badges and hex codes", () => {
    const midCoolPalette = getPalette("mid-cool");
    const items: WardrobeItem[] = [
      {
        id: "wardrobe-in-palette",
        title: "Navy Chinos",
        category: "Bottoms",
        garmentType: "chinos",
        colorName: "Navy",
        colorHex: "#1E2A3A",
        season: "Year-Round",
        status: "Owned",
        notes: "",
      },
      {
        id: "wardrobe-off-palette",
        title: "Rust Overshirt",
        category: "Layers & Outerwear",
        garmentType: "overshirt",
        colorName: "Rust",
        colorHex: "#9E4B32",
        season: "Cold",
        status: "Need",
        notes: "",
      },
    ];

    expect(findOffPaletteItems(items, midCoolPalette)).toHaveLength(1);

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
    const cards = Array.from(container.querySelectorAll("article"));
    expect(cards).toHaveLength(2);
    for (const card of cards) {
      const buttons = card.querySelectorAll("button");
      expect(buttons).toHaveLength(2);
      const cardText = card.textContent ?? "";
      expect(cardText).not.toMatch(/\b(?:off-palette|outside)\b/i);
    }
  });

  it("updates ReferenceView off-palette disclosure when colorAppetite or mood dials narrow active swatches without mutating items", () => {
    const baseState = createDefaultState("mid-cool");
    const items = buildStarterCapsule(
      "mid-cool",
      DEFAULT_STARTER_ROUTINE,
      "rich",
    );
    const itemsSnapshot = structuredClone(items);
    const richState: AppState = {
      ...baseState,
      seeded: true,
      items,
      profile: {
        ...baseState.profile,
        colorAppetite: "rich",
      },
    };

    const minimalPalette = resolvePalette("mid-cool", "minimal");
    const expectedAfterMinimal = findOffPaletteItems(
      itemsSnapshot,
      minimalPalette,
    );
    expect(expectedAfterMinimal.length).toBeGreaterThan(0);

    const { container } = render(
      createElement(StatefulReferenceTrackHarness, {
        initialState: richState,
        onProfileUpdate: () => {},
        onResetAndReseed: () => {},
        onSyncRoutine: () => {},
      }),
    );

    expect(screen.queryByText(/items? outside Classic Cool/i)).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /^Mostly neutrals/i }));

    const toggle = screen.getByRole("button", {
      name: new RegExp(
        `${expectedAfterMinimal.length} items? outside Classic Cool`,
        "i",
      ),
    });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(richState.items).toEqual(itemsSnapshot);
    expect(container.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);
  });

  it("keeps planNeedRecolor Need-only across all 8x8 palette pairs and resolves every active swatch to itself via findClosestPaletteSwatch", () => {
    for (const id of PALETTE_IDS) {
      for (const appetite of COLOR_APPETITES) {
        for (const vibrancy of PALETTE_VIBRANCIES) {
          for (const harmony of PALETTE_HARMONIES) {
            const palette = resolvePalette(id, appetite, {
              vibrancy,
              harmony,
            });
            for (const swatch of palette.swatches) {
              expect(
                findClosestPaletteSwatch({ colorHex: swatch.hex }, palette),
              ).toEqual(swatch);
            }
          }
        }
      }
    }

    const statuses: readonly ItemStatus[] = ["Need", "Owned", "Upgrade"];
    for (const sourceId of PALETTE_IDS) {
      const baseItems = buildStarterCapsule(sourceId);
      const mixedItems: WardrobeItem[] = baseItems.map((item, index) => ({
        ...item,
        status: statuses[index % statuses.length] ?? "Need",
      }));

      for (const targetId of PALETTE_IDS) {
        const targetPalette = resolvePalette(targetId, "balanced");
        const plan = planNeedRecolor(mixedItems, targetPalette);
        const plannedById = new Map(
          plan.map((change) => [change.item.id, change]),
        );

        for (const change of plan) {
          expect(change.item.status).toBe("Need");
          expect(
            isInPaletteOrReduced(
              {
                colorHex: change.targetSwatch.hex,
                garmentType: change.item.garmentType,
              },
              targetPalette,
            ),
          ).toBe(true);
          expect(change.targetSwatch.hex).toMatch(HEX_SWATCH_PATTERN);
        }

        const recoloredItems = mixedItems.map((item) => {
          const change = plannedById.get(item.id);
          return change
            ? {
                ...item,
                colorName: change.targetSwatch.name,
                colorHex: change.targetSwatch.hex,
              }
            : item;
        });

        for (const [index, original] of mixedItems.entries()) {
          if (original.status !== "Need") {
            expect(plannedById.has(original.id)).toBe(false);
            expect(recoloredItems[index]).toEqual(original);
          }
        }

        const remainingOffPalette = findOffPaletteItems(
          recoloredItems,
          targetPalette,
        );
        expect(
          remainingOffPalette.every((item) => item.status !== "Need"),
        ).toBe(true);
      }
    }
  });

  it("isolates Save & next triage to Profile off-palette review and keeps Add Item free of triage and closest-swatch controls", () => {
    const warmEarth = resolvePalette("mid-warm", "balanced");
    const addSheet = render(
      createElement(ItemDetailSheet, {
        open: true,
        onOpenChange: () => {},
        item: null,
        activePalette: warmEarth,
        onSaveNew: () => {},
        onUpdateItem: () => {},
        onSetStatus: () => {},
        onAdjustSockOwned: vi.fn(),
        onSetSockTarget: vi.fn(),
        onDeleteItem: () => {},
      }),
    );
    const addDialog = screen.getByRole("dialog");
    expect(within(addDialog).queryByText(/Color review/i)).toBeNull();
    expect(
      within(addDialog).queryByRole("button", { name: "Save & next" }),
    ).toBeNull();
    expect(within(addDialog).queryByText(/Outside Warm Earth/i)).toBeNull();
    expect(within(addDialog).queryByText(/Closest in Warm Earth/i)).toBeNull();
    expect(addDialog.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);
    addSheet.unmount();

    const scrollToSpy = vi
      .spyOn(window, "scrollTo")
      .mockImplementation(() => {});
    window.localStorage.clear();

    try {
      const baseState = createDefaultState("mid-warm");
      const coolItems = buildStarterCapsule("mid-cool");
      const offPaletteItems = findOffPaletteItems(coolItems, warmEarth);
      expect(offPaletteItems.length).toBeGreaterThan(1);
      const firstOff = offPaletteItems[0];
      if (!firstOff) {
        throw new Error("Expected at least one off-palette item");
      }

      const seededState: AppState = {
        ...baseState,
        seeded: true,
        items: coolItems,
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(seededState));

      const appRender = render(createElement(App));
      fireEvent.click(screen.getByRole("button", { name: /^Profile$/i }));

      const toggle = screen.getByRole("button", {
        name: new RegExp(
          `${offPaletteItems.length} items outside Warm Earth`,
          "i",
        ),
      });
      fireEvent.click(toggle);

      const panelId = toggle.getAttribute("aria-controls");
      const panel = panelId ? document.getElementById(panelId) : null;
      expect(panel).not.toBeNull();
      if (!panel) {
        throw new Error("Expected off-palette disclosure panel");
      }

      const firstPanelRow = within(panel).getAllByRole("button", {
        name: new RegExp(firstOff.title, "i"),
      })[0];
      expect(firstPanelRow).toBeTruthy();
      if (!firstPanelRow) {
        throw new Error("Expected off-palette item row button");
      }
      fireEvent.click(firstPanelRow);

      const triageDialog = screen.getByRole("dialog");
      expect(
        within(triageDialog).getByText(
          `Color review · 1 of ${offPaletteItems.length}`,
        ),
      ).toBeTruthy();
      expect(
        within(triageDialog).getByRole("button", { name: "Save & next" }),
      ).toBeTruthy();
      fireEvent.click(
        within(triageDialog).getByRole("button", { name: "Cancel" }),
      );

      fireEvent.click(screen.getByRole("button", { name: /^Wardrobe$/i }));
      const cardButton = screen
        .getAllByText(firstOff.title)
        .map((el) => el.closest("button"))
        .find((button): button is HTMLButtonElement => button !== null);
      expect(cardButton).toBeTruthy();
      if (!cardButton) {
        throw new Error("Expected WardrobeView card button");
      }
      fireEvent.click(cardButton);

      const wardrobeEditDialog = screen.getByRole("dialog");
      expect(
        within(wardrobeEditDialog).queryByText(/Color review/i),
      ).toBeNull();
      expect(
        within(wardrobeEditDialog).queryByRole("button", {
          name: "Save & next",
        }),
      ).toBeNull();
      expect(
        within(wardrobeEditDialog).getByRole("button", {
          name: "Save changes",
        }),
      ).toBeTruthy();
      expect(
        within(wardrobeEditDialog).getByText("Outside Warm Earth"),
      ).toBeTruthy();
      expect(
        within(wardrobeEditDialog).getByText(
          /(Suggested|Closest) in Warm Earth:/i,
        ),
      ).toBeTruthy();
      expect(wardrobeEditDialog.textContent ?? "").not.toMatch(
        /#[0-9A-Fa-f]{6}/,
      );
      fireEvent.click(
        within(wardrobeEditDialog).getByRole("button", { name: "Cancel" }),
      );

      fireEvent.click(screen.getByRole("button", { name: "Add" }));
      const wardrobeAddDialog = screen.getByRole("dialog");
      expect(within(wardrobeAddDialog).queryByText(/Color review/i)).toBeNull();
      expect(
        within(wardrobeAddDialog).queryByRole("button", {
          name: "Save & next",
        }),
      ).toBeNull();
      expect(
        within(wardrobeAddDialog).queryByText(/Outside Warm Earth/i),
      ).toBeNull();
      expect(
        within(wardrobeAddDialog).queryByText(/Closest in Warm Earth/i),
      ).toBeNull();
      expect(appRender.container.textContent ?? "").not.toMatch(
        /#[0-9A-Fa-f]{6}/,
      );
    } finally {
      scrollToSpy.mockRestore();
      window.localStorage.clear();
    }
  });
});

function createHardResetSyncStub(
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
    metadata: null,
    remoteFiles: [],
    connect: async () => {},
    disconnect: () => ({ ok: true }),
    saveToProvider: async () => {},
    openFromProvider: async () => {},
    refreshStatus: async () => {},
    clearError: () => {},
    ...overrides,
  };
}

function makeDeferredJsonFile(name: string): {
  file: File;
  resolveText: (value: string) => void;
  rejectText: (reason?: unknown) => void;
} {
  let resolveText!: (value: string) => void;
  let rejectText!: (reason?: unknown) => void;
  const pending = new Promise<string>((resolve, reject) => {
    resolveText = resolve;
    rejectText = reject;
  });
  const file = new File(["{}"], name, { type: "application/json" });
  Object.defineProperty(file, "text", {
    value: () => pending,
  });
  return { file, resolveText, rejectText };
}

describe("hard reset and async-race boundaries (#48)", () => {
  it("invalidates pending JSON file imports on Re-seed, superseded file selection, and Reset (including rejected reads)", async () => {
    const baseState = createDefaultState("mid-cool");
    const items = buildStarterCapsule("mid-cool").map((item, index) =>
      index === 0 ? { ...item, status: "Owned" as const } : item,
    );
    const seededState: AppState = {
      ...baseState,
      seeded: true,
      items,
    };
    const staleJson = exportStateJson(seededState);
    const newerState: AppState = {
      ...seededState,
      profile: {
        ...seededState.profile,
        sizingNotes: "Updated after superseded read",
      },
    };
    const newerJson = exportStateJson(newerState);

    const onImportJson = vi.fn((raw: string) => importStateJson(raw));
    const onResetAndReseed = vi.fn();
    const onResetAllData = vi.fn();

    render(
      createElement(ReferenceView, {
        state: seededState,
        onUpdateProfile: () => {},
        onResetAndReseed,
        onResetAllData,
        onSyncRoutine: () => {},
        onExportJson: () => staleJson,
        onImportJson,
      }),
    );

    const fileInput = screen.getByLabelText("Import wardrobe backup JSON");

    // 1. Re-seed starter capsule invalidates an in-flight file.text() read
    const reseedRead = makeDeferredJsonFile("before-reseed.json");
    fireEvent.change(fileInput, { target: { files: [reseedRead.file] } });

    fireEvent.click(
      screen.getByRole("button", {
        name: "Re-seed starter capsule in Classic Cool",
      }),
    );
    const reseedDialog = screen.getByRole("alertdialog");
    fireEvent.click(
      within(reseedDialog).getByRole("checkbox", {
        name: /1 Owned piece/i,
      }),
    );
    fireEvent.click(
      within(reseedDialog).getByRole("button", {
        name: "Re-seed starter capsule",
      }),
    );
    expect(onResetAndReseed).toHaveBeenCalledTimes(1);

    await act(async () => {
      reseedRead.resolveText(staleJson);
      await Promise.resolve();
    });
    expect(onImportJson).not.toHaveBeenCalled();

    // 2. A newer file selection supersedes an older slow file.text() read
    const slowRead = makeDeferredJsonFile("slow-old.json");
    fireEvent.change(fileInput, { target: { files: [slowRead.file] } });

    const fastFile = new File([newerJson], "fast-new.json", {
      type: "application/json",
    });
    Object.defineProperty(fastFile, "text", {
      value: () => Promise.resolve(newerJson),
    });
    fireEvent.change(fileInput, { target: { files: [fastFile] } });

    await waitFor(() => {
      expect(onImportJson).toHaveBeenCalledTimes(1);
    });
    expect(onImportJson).toHaveBeenCalledWith(newerJson);

    await act(async () => {
      slowRead.resolveText(staleJson);
      await Promise.resolve();
    });
    expect(onImportJson).toHaveBeenCalledTimes(1);

    // 3. Reset all data suppresses both late resolutions and late rejections
    const failedAfterReset = makeDeferredJsonFile("reject-after-reset.json");
    fireEvent.change(fileInput, { target: { files: [failedAfterReset.file] } });

    fireEvent.click(screen.getByRole("button", { name: "Reset all data" }));
    const resetDialog = screen.getByRole("alertdialog");
    fireEvent.click(
      within(resetDialog).getByRole("checkbox", {
        name: /permanently clears all local Lesswear data/i,
      }),
    );
    fireEvent.click(
      within(resetDialog).getByRole("button", { name: "Reset all data" }),
    );
    expect(onResetAllData).toHaveBeenCalledTimes(1);

    await act(async () => {
      failedAfterReset.rejectText(new Error("Read aborted late"));
      await Promise.resolve();
    });
    expect(onImportJson).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/Could not read backup file/)).toBeNull();
  });

  it("blocks Reset all data across every storageSync.busyAction (saving, opening, listing, syncing) on both trigger and open AlertDialog", () => {
    const baseState = createDefaultState("mid-cool");
    const state: AppState = {
      ...baseState,
      seeded: true,
      items: buildStarterCapsule("mid-cool"),
    };
    const onResetAllData = vi.fn();

    const baseProps = {
      state,
      onUpdateProfile: () => {},
      onResetAndReseed: () => {},
      onResetAllData,
      onSyncRoutine: () => {},
      onExportJson: () => "{}",
      onImportJson: () => ({ ok: true as const, state }),
    };

    const { rerender } = render(
      createElement(ReferenceView, {
        ...baseProps,
        storageSync: createHardResetSyncStub({ busyAction: "saving" }),
      }),
    );

    for (const busyAction of [
      "saving",
      "opening",
      "listing",
      "syncing",
    ] as const) {
      rerender(
        createElement(ReferenceView, {
          ...baseProps,
          storageSync: createHardResetSyncStub({ busyAction }),
        }),
      );
      const triggerButton = screen.getByRole("button", {
        name: "Reset all data",
      }) as HTMLButtonElement;
      expect(triggerButton.disabled).toBe(true);
      expect(
        screen.getByText(
          "Finish the active Google Drive sync before resetting local data.",
        ),
      ).toBeTruthy();
      fireEvent.click(triggerButton);
      expect(screen.queryByRole("alertdialog")).toBeNull();
    }

    // Even if sync transitions to busy while the AlertDialog is already open and
    // acknowledged, the confirm action must stay disabled and ignore clicks.
    rerender(
      createElement(ReferenceView, {
        ...baseProps,
        storageSync: createHardResetSyncStub({ busyAction: "none" }),
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Reset all data" }));

    const dialog = screen.getByRole("alertdialog");
    fireEvent.click(
      within(dialog).getByRole("checkbox", {
        name: /permanently clears all local Lesswear data/i,
      }),
    );
    const confirmButton = within(dialog).getByRole("button", {
      name: "Reset all data",
    }) as HTMLButtonElement;
    expect(confirmButton.disabled).toBe(false);

    for (const busyAction of [
      "saving",
      "opening",
      "listing",
      "syncing",
    ] as const) {
      rerender(
        createElement(ReferenceView, {
          ...baseProps,
          storageSync: createHardResetSyncStub({ busyAction }),
        }),
      );
      expect(confirmButton.disabled).toBe(true);
      fireEvent.click(confirmButton);
      expect(onResetAllData).not.toHaveBeenCalled();
    }

    rerender(
      createElement(ReferenceView, {
        ...baseProps,
        storageSync: createHardResetSyncStub({ busyAction: "none" }),
      }),
    );
    expect(confirmButton.disabled).toBe(false);
    fireEvent.click(confirmButton);
    expect(onResetAllData).toHaveBeenCalledTimes(1);
  });

  it("blocks App reset while Drive open is in flight, clears only Lesswear keys without resurrecting state, and preserves unrelated localStorage keys", async () => {
    const provider = STORAGE_PROVIDERS[0];
    expect(provider).toBeDefined();
    if (!provider) {
      return;
    }

    const scrollToSpy = vi
      .spyOn(window, "scrollTo")
      .mockImplementation(() => {});
    window.localStorage.clear();

    const baseState = createDefaultState("mid-cool");
    const seededState: AppState = {
      ...baseState,
      seeded: true,
      items: buildStarterCapsule("mid-cool"),
    };
    const initialJson = exportStateJson(seededState);
    const remoteFile: RemoteFileRef = {
      id: "drive-file-open-race",
      name: "Lesswear wardrobe.json",
      modifiedTime: "2026-12-09T10:00:00.000Z",
    };
    const initialMetadata: SyncMetadata = {
      syncSchemaVersion: SYNC_SCHEMA_VERSION,
      providerId: "google-drive",
      fileRef: remoteFile,
    };
    const unrelatedKey = "other-app:preferences";
    const unrelatedValue = '{"theme":"paper"}';

    try {
      window.localStorage.setItem(STORAGE_KEY, initialJson);
      window.localStorage.setItem(LEGACY_STORAGE_KEY, initialJson);
      window.localStorage.setItem(
        SYNC_STORAGE_KEY,
        JSON.stringify(initialMetadata),
      );
      window.localStorage.setItem(unrelatedKey, unrelatedValue);

      let resolveLoad!: (result: StorageResult<string>) => void;
      vi.spyOn(provider, "isConfigured", "get").mockReturnValue(true);
      vi.spyOn(provider, "connect").mockResolvedValue({
        ok: true,
        value: null,
      });
      vi.spyOn(provider, "listFiles").mockResolvedValue({
        ok: true,
        value: [remoteFile],
      });
      vi.spyOn(provider, "loadFile")
        .mockResolvedValueOnce({ ok: true, value: initialJson })
        .mockImplementationOnce(
          () =>
            new Promise<StorageResult<string>>((resolve) => {
              resolveLoad = resolve;
            }),
        );
      const disconnectSpy = vi.spyOn(provider, "disconnect");

      render(createElement(App));
      fireEvent.click(screen.getByRole("button", { name: "Profile" }));
      fireEvent.click(
        screen.getByRole("button", { name: "Connect Google Drive" }),
      );
      const openDriveButton = await screen.findByRole(
        "button",
        { name: "Open from Drive" },
        // Full-suite parallel workers can delay the connected Drive section
        // render past the 1s default; the assertion itself is unchanged.
        { timeout: 4000 },
      );

      fireEvent.click(openDriveButton);
      const fileButton = await screen.findByRole(
        "button",
        { name: /Lesswear wardrobe\.json/ },
        { timeout: 4000 },
      );
      fireEvent.click(
        screen.getByRole("checkbox", {
          name: /opening replaces the wardrobe/i,
        }),
      );
      fireEvent.click(fileButton);

      // Open dialog closes immediately while loadFile stays in flight (busyAction === "opening")
      const resetButton = screen.getByRole("button", {
        name: "Reset all data",
      }) as HTMLButtonElement;
      expect(resetButton.disabled).toBe(true);
      fireEvent.click(resetButton);
      expect(screen.queryByRole("alertdialog")).toBeNull();
      expect(window.localStorage.getItem(STORAGE_KEY)).toBe(initialJson);
      expect(window.localStorage.getItem(SYNC_STORAGE_KEY)).not.toBeNull();

      await act(async () => {
        resolveLoad({ ok: true, value: initialJson });
        await Promise.resolve();
      });

      await waitFor(
        () => {
          expect(resetButton.disabled).toBe(false);
        },
        { timeout: 4000 },
      );

      fireEvent.click(resetButton);
      const resetDialog = screen.getByRole("alertdialog");
      fireEvent.click(
        within(resetDialog).getByRole("checkbox", {
          name: /permanently clears all local Lesswear data/i,
        }),
      );
      fireEvent.click(
        within(resetDialog).getByRole("button", { name: "Reset all data" }),
      );

      expect(disconnectSpy).toHaveBeenCalledTimes(1);
      expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();
      expect(window.localStorage.getItem(LEGACY_STORAGE_KEY)).toBeNull();
      expect(window.localStorage.getItem(SYNC_STORAGE_KEY)).toBeNull();
      expect(window.localStorage.getItem(unrelatedKey)).toBe(unrelatedValue);
      expect(
        screen.getByRole("heading", { name: "Build a deliberate wardrobe" }),
      ).toBeTruthy();

      // Store persistence effect must not re-write default state after reset
      await act(async () => {
        await Promise.resolve();
      });
      expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();
      expect(document.body.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);
    } finally {
      scrollToSpy.mockRestore();
      vi.restoreAllMocks();
      window.localStorage.clear();
    }
  });

  it("requires explicit acknowledgment for Reset all data even with an empty wardrobe, keeps 44px+ targets, and hides hex codes", () => {
    const emptySeededState: AppState = {
      ...createDefaultState("mid-cool"),
      seeded: true,
      items: [],
    };
    const onResetAllData = vi.fn();

    render(
      createElement(ReferenceView, {
        state: emptySeededState,
        onUpdateProfile: () => {},
        onResetAndReseed: () => {},
        onResetAllData,
        onSyncRoutine: () => {},
        onExportJson: () => exportStateJson(emptySeededState),
        onImportJson: () => ({ ok: true as const, state: emptySeededState }),
      }),
    );

    const triggerButton = screen.getByRole("button", {
      name: "Reset all data",
    });
    expect(triggerButton.classList.contains("min-h-11")).toBe(true);
    fireEvent.click(triggerButton);

    const dialog = screen.getByRole("alertdialog");
    const ackCheckbox = within(dialog).getByRole("checkbox", {
      name: /permanently clears all local Lesswear data/i,
    }) as HTMLInputElement;
    const confirmButton = within(dialog).getByRole("button", {
      name: "Reset all data",
    }) as HTMLButtonElement;
    const backupButton = within(dialog).getByRole("button", {
      name: "Download backup JSON",
    });
    const cancelButton = within(dialog).getByRole("button", { name: "Cancel" });

    expect(ackCheckbox.checked).toBe(false);
    expect(confirmButton.disabled).toBe(true);
    expect(backupButton.classList.contains("min-h-11")).toBe(true);
    expect(ackCheckbox.closest("label")?.classList.contains("min-h-11")).toBe(
      true,
    );
    expect(cancelButton.classList.contains("min-h-11")).toBe(true);
    expect(confirmButton.classList.contains("min-h-11")).toBe(true);
    expect(document.body.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);

    fireEvent.click(ackCheckbox);
    expect(confirmButton.disabled).toBe(false);
    fireEvent.click(confirmButton);
    expect(onResetAllData).toHaveBeenCalledTimes(1);
  });
});

describe("portability feedback is ephemeral (copy button + JSON import)", () => {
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

  function makeInstantJsonFile(name: string, json: string): File {
    const file = new File([json], name, { type: "application/json" });
    Object.defineProperty(file, "text", {
      value: () => Promise.resolve(json),
    });
    return file;
  }

  function renderPortabilityHarness(
    overrides: {
      onImportJson?: (raw: string) => ValidationResult;
      onResetAllData?: () => boolean;
    } = {},
  ) {
    const baseState = createDefaultState("mid-cool");
    return render(
      createElement(ReferenceView, {
        state: baseState,
        onUpdateProfile: () => {},
        onResetAndReseed: () => {},
        onSyncRoutine: () => {},
        onExportJson: () => "{}",
        onImportJson:
          overrides.onImportJson ??
          (() => ({ ok: true as const, state: baseState })),
        onResetAllData: overrides.onResetAllData,
      }),
    );
  }

  it("reverts the copy button to Copy Shopping List two seconds after a successful copy", async () => {
    vi.useFakeTimers();
    stubClipboardWrite(
      vi.fn<(text: string) => Promise<void>>().mockResolvedValue(undefined),
    );
    renderPortabilityHarness();

    fireEvent.click(screen.getByRole("button", { name: "Copy Shopping List" }));
    await flushMicrotasks();

    expect(screen.getByRole("button", { name: "Copied" })).toBeTruthy();
    expect(screen.getByText("Copied shopping list to clipboard.")).toBeTruthy();

    act(() => {
      vi.advanceTimersByTime(2000);
    });

    expect(screen.queryByRole("button", { name: "Copied" })).toBeNull();
    expect(screen.queryByText("Copied shopping list to clipboard.")).toBeNull();
    expect(
      screen.getByRole("button", { name: "Copy Shopping List" }),
    ).toBeTruthy();
  });

  it("restarts the copy revert window on every click while Copied is showing", async () => {
    vi.useFakeTimers();
    stubClipboardWrite(
      vi.fn<(text: string) => Promise<void>>().mockResolvedValue(undefined),
    );
    renderPortabilityHarness();

    fireEvent.click(screen.getByRole("button", { name: "Copy Shopping List" }));
    await flushMicrotasks();

    act(() => {
      vi.advanceTimersByTime(1200);
    });
    // Re-click during the confirmation window restarts the 2s revert timer.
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
      screen.getByRole("button", { name: "Copy Shopping List" }),
    ).toBeTruthy();
  });

  it("keeps copy errors on screen past the success revert window", async () => {
    vi.useFakeTimers();
    stubClipboardWrite(
      vi
        .fn<(text: string) => Promise<void>>()
        .mockRejectedValue(new Error("denied")),
    );
    renderPortabilityHarness();

    fireEvent.click(screen.getByRole("button", { name: "Copy Shopping List" }));
    await flushMicrotasks();

    expect(
      screen.getByText("Could not copy shopping list: denied"),
    ).toBeTruthy();

    act(() => {
      vi.advanceTimersByTime(5000);
    });

    expect(
      screen.getByText("Could not copy shopping list: denied"),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Copy Shopping List" }),
    ).toBeTruthy();
  });

  it("clears the JSON import success message two seconds after a successful import", async () => {
    vi.useFakeTimers();
    const baseState = createDefaultState("mid-cool");
    const importedState: AppState = {
      ...baseState,
      items: buildStarterCapsule("mid-cool").slice(0, 2),
    };
    renderPortabilityHarness({
      onImportJson: () => ({ ok: true as const, state: importedState }),
    });
    const fileInput = screen.getByLabelText("Import wardrobe backup JSON");

    fireEvent.change(fileInput, {
      target: {
        files: [
          makeInstantJsonFile("backup.json", exportStateJson(importedState)),
        ],
      },
    });
    await flushMicrotasks();

    expect(screen.getByText("Imported 2 items from backup.")).toBeTruthy();

    act(() => {
      vi.advanceTimersByTime(2000);
    });

    expect(screen.queryByText(/Imported \d+ items? from backup\./)).toBeNull();
  });

  it("keeps JSON import errors on screen past the success revert window", async () => {
    vi.useFakeTimers();
    renderPortabilityHarness({
      onImportJson: () => ({
        ok: false as const,
        error: "Backup schema unsupported",
      }),
    });
    const fileInput = screen.getByLabelText("Import wardrobe backup JSON");

    fireEvent.change(fileInput, {
      target: {
        files: [makeInstantJsonFile("backup.json", '{"schemaVersion":1}')],
      },
    });
    await flushMicrotasks();

    expect(screen.getByText("Backup schema unsupported")).toBeTruthy();

    act(() => {
      vi.advanceTimersByTime(5000);
    });

    expect(screen.getByText("Backup schema unsupported")).toBeTruthy();
  });

  it("clears a stale import success message immediately when Reset all data commits", async () => {
    vi.useFakeTimers();
    const baseState = createDefaultState("mid-cool");
    const importedState: AppState = {
      ...baseState,
      items: buildStarterCapsule("mid-cool").slice(0, 2),
    };
    const onResetAllData = vi.fn(() => true);
    renderPortabilityHarness({
      onImportJson: () => ({ ok: true as const, state: importedState }),
      onResetAllData,
    });
    const fileInput = screen.getByLabelText("Import wardrobe backup JSON");

    fireEvent.change(fileInput, {
      target: {
        files: [
          makeInstantJsonFile("backup.json", exportStateJson(importedState)),
        ],
      },
    });
    await flushMicrotasks();
    expect(screen.getByText("Imported 2 items from backup.")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Reset all data" }));
    const resetDialog = screen.getByRole("alertdialog");
    fireEvent.click(
      within(resetDialog).getByRole("checkbox", {
        name: /permanently clears all local Lesswear data/i,
      }),
    );
    fireEvent.click(
      within(resetDialog).getByRole("button", { name: "Reset all data" }),
    );
    expect(onResetAllData).toHaveBeenCalledTimes(1);

    expect(screen.queryByText(/Imported \d+ items? from backup\./)).toBeNull();
  });

  it("discards the pending copy revert timer on unmount", async () => {
    vi.useFakeTimers();
    stubClipboardWrite(
      vi.fn<(text: string) => Promise<void>>().mockResolvedValue(undefined),
    );
    const { unmount } = renderPortabilityHarness();

    fireEvent.click(screen.getByRole("button", { name: "Copy Shopping List" }));
    await flushMicrotasks();
    expect(screen.getByRole("button", { name: "Copied" })).toBeTruthy();

    unmount();
    expect(() => {
      act(() => {
        vi.advanceTimersByTime(5000);
      });
    }).not.toThrow();
  });
});

describe("seed drift disclosure boundaries (#63)", () => {
  const DRIFT_PALETTE_ID = "light-cool" as const;
  const DRIFT_APPETITE = "rich" as const;
  const DRIFT_TRACK = "menswear" as const;

  const DRIFT_RECOLORS_BY_ID: Record<string, string> = {
    "starter-light-cool-base-tops-crewneck-tee-4": "Pine Green",
    "starter-light-cool-base-tops-flannel": "Slate Blue",
    "starter-light-cool-base-tops-flannel-2": "Charcoal",
    "starter-light-cool-base-tops-polo": "Powder Pink",
    "starter-light-cool-layers-sweater": "Powder Pink",
    "starter-light-cool-layers-overshirt": "Slate Blue",
    "starter-light-cool-accessories-watch": "Light Gray",
    // #116: lounge-shorts now seeds Light Gray under the knit-native pool,
    // so the Charcoal edit stays a real substitution — the drift did not
    // evaporate (an equal-to-seed recolor would be silently absorbed by the
    // composition baseline) and the 8 Update-color pins still hold.
    "starter-light-cool-bottoms-lounge-shorts": "Charcoal",
  };

  function hexFor(colorName: string): string {
    const swatch = resolvePalette(
      DRIFT_PALETTE_ID,
      DRIFT_APPETITE,
    ).swatches.find((entry) => entry.name === colorName);
    if (!swatch) {
      throw new Error(`Unknown test swatch: ${colorName}`);
    }
    return swatch.hex;
  }

  function buildDriftItems(): WardrobeItem[] {
    return buildStarterCapsule(
      DRIFT_PALETTE_ID,
      DEFAULT_STARTER_ROUTINE,
      DRIFT_APPETITE,
      undefined,
      DRIFT_TRACK,
    ).map((item) => {
      const nextColorName = DRIFT_RECOLORS_BY_ID[item.id];
      if (!nextColorName) {
        return item;
      }
      const nextTitle =
        updateDefaultItemTitle(
          item.title,
          item.colorName,
          nextColorName,
          item.garmentType,
          DRIFT_TRACK,
        ) ?? item.title;
      return {
        ...item,
        title: nextTitle,
        colorName: nextColorName,
        colorHex: hexFor(nextColorName),
      };
    });
  }

  function buildDriftProfileState(items: WardrobeItem[]): AppState {
    const baseState = createDefaultState(DRIFT_PALETTE_ID);
    return {
      ...baseState,
      seeded: true,
      items,
      profile: {
        ...baseState.profile,
        colorAppetite: DRIFT_APPETITE,
        wardrobeTrack: DRIFT_TRACK,
      },
    };
  }

  it("keeps WardrobeView cards free of seed-drift badges and 'earlier capsule' copy", () => {
    const items = buildDriftItems();

    const { container } = render(
      createElement(WardrobeView, {
        items,
        onSelectItem: () => {},
        onAddItem: () => {},
        onSetStatus: () => {},
        onAdjustSockOwned: vi.fn(),
      }),
    );

    expect(container.textContent ?? "").not.toMatch(/earlier capsule/i);
    expect(container.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);
    const cards = Array.from(container.querySelectorAll("article"));
    expect(cards.length).toBe(items.length);
    for (const card of cards) {
      const cardText = card.textContent ?? "";
      expect(cardText).not.toMatch(
        /\b(?:off-palette|outside|seed|drift|outdated|generation)\b/i,
      );
    }
  });

  it("keeps the seed-drift collapsed header and expanded rows free of hex codes", () => {
    const { container } = render(
      createElement(StatefulReferenceTrackHarness, {
        initialState: buildDriftProfileState(buildDriftItems()),
        onProfileUpdate: () => {},
        onResetAndReseed: () => {},
        onSyncRoutine: () => {},
      }),
    );

    const toggle = screen.getByRole("button", {
      name: /pieces? match(?:es)? an earlier capsule version/i,
    });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(container.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);

    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(
      screen.getAllByRole("button", { name: /Keep/i }).length,
    ).toBeGreaterThan(0);
    expect(
      screen.getAllByRole("button", { name: /^Update .* to /i }).length,
    ).toBe(8);
    expect(document.body.textContent ?? "").not.toMatch(/#[0-9A-Fa-f]{6}/);
  });

  it("omits the seed-drift disclosure and coverage copy when the plan is empty", () => {
    const freshItems = buildSeededCloset(
      DRIFT_PALETTE_ID,
      DEFAULT_STARTER_ROUTINE,
      DRIFT_APPETITE,
      undefined,
      DRIFT_TRACK,
    );

    render(
      createElement(StatefulReferenceTrackHarness, {
        initialState: buildDriftProfileState(freshItems),
        onProfileUpdate: () => {},
        onResetAndReseed: () => {},
        onSyncRoutine: () => {},
      }),
    );

    expect(screen.queryByText(/earlier capsule/i)).toBeNull();
    expect(screen.queryByText(/not your wardrobe/i)).toBeNull();
    // Issue #220: anchored to the toggle's trailing Review/Hide label — the
    // profile preview CTA ("Preview changes") collides with an unanchored
    // /Review/i probe (the exact #21 token-collision class).
    expect(
      screen.queryByRole("button", { name: /(?:^|\s)(?:Review|Hide)$/i }),
    ).toBeNull();
  });

  it("discloses a user-added watch as protected surplus and never as drift (#207)", () => {
    // The #207 repro inside Profile: a seeded light-cool menswear capsule for
    // a watch-target-1 routine plus the custom Charcoal textile watch. Roadmap
    // sync reports the custom piece as protected surplus (the seeded core
    // still matches the routine), and seed drift stays silent — the custom
    // item's title may not render anywhere in the disclosure.
    const watchTargetOneRoutine: StarterRoutine = {
      coverage: {
        lounge: "7-10-days",
        everyday: "3-5-days",
        "smart-casual": "1-2-days",
        "business-casual": "rarely",
        formal: "rarely",
      },
      climate: "four-season",
    };
    const customWatch: WardrobeItem = {
      id: "2fb0c36c-58a9-4885-b41d-59136fabfb6d",
      title: "Charcoal Sport Watch Band for Pixel Watch 4",
      category: GARMENT_CATEGORY_BY_TYPE.watch,
      garmentType: "watch",
      colorName: "Charcoal",
      colorHex: "#363B40",
      season: "Year-Round",
      status: "Need",
      notes: "",
      finish: "textile",
    };
    const baseState = createDefaultState(DRIFT_PALETTE_ID);
    const reproState: AppState = {
      ...baseState,
      seeded: true,
      items: [
        ...buildSeededCloset(
          DRIFT_PALETTE_ID,
          watchTargetOneRoutine,
          DRIFT_APPETITE,
          undefined,
          DRIFT_TRACK,
        ),
        customWatch,
      ],
      profile: {
        ...baseState.profile,
        starterRoutine: watchTargetOneRoutine,
        colorAppetite: DRIFT_APPETITE,
        wardrobeTrack: DRIFT_TRACK,
      },
    };

    render(
      createElement(StatefulReferenceTrackHarness, {
        initialState: reproState,
        onProfileUpdate: () => {},
        onResetAndReseed: () => {},
        onSyncRoutine: () => {},
      }),
    );

    expect(
      screen.getByText(
        "Nothing to change—1 extra protected piece above this routine stays untouched.",
      ),
    ).toBeTruthy();
    expect(screen.queryByText(/earlier capsule/i)).toBeNull();
    expect(screen.queryByText(/Charcoal Sport Watch Band/i)).toBeNull();
  });

  it("aggregates seed-drift plan integrity across all 72 (8 palettes x 3 appetites x 3 tracks) combinations", () => {
    // Promotes both Issue #63 repair-1 bug classes from the crafted
    // one-palette scenarios in tests/seedDrift.test.ts to a class sweep:
    // - RECOLOR_ITEMS applies updates through a by-id Map, so a plan that
    //   assigns one item to two deficit colors silently drops the earlier
    //   update and the applied result stops matching the preview.
    // - SET_COLOR_EDITED is the only Keep-dismissal signal, so any
    //   suggestion path that ignores it resurrects a kept row on reload.
    // Collapsing every multi-color garment type to its lead color recreates
    // the duplicate-absorber stress shape (target {A:1, B:1, C:1} against
    // wardrobe [A, A, A]) on every combination. Violations are collected
    // across ALL combinations before asserting (Issue #58's aggregate-sweep
    // discipline: expect() aborts on the first miss and masks later ones).
    const violations: string[] = [];
    let combinations = 0;
    let shapeAPlansWithRows = 0;
    let shapeBPlansWithRows = 0;

    for (const paletteId of PALETTE_IDS) {
      for (const appetite of COLOR_APPETITES) {
        for (const track of WARDROBE_TRACKS) {
          combinations += 1;
          const target = buildStarterCapsule(
            paletteId,
            DEFAULT_STARTER_ROUTINE,
            appetite,
            undefined,
            track,
          );

          const distinctHexesByType = new Map<GarmentType, Set<string>>();
          const leadByType = new Map<GarmentType, WardrobeItem>();
          for (const item of target) {
            const hexes = distinctHexesByType.get(item.garmentType);
            if (hexes === undefined) {
              distinctHexesByType.set(
                item.garmentType,
                new Set([item.colorHex]),
              );
            } else {
              hexes.add(item.colorHex);
            }
            if (!leadByType.has(item.garmentType)) {
              leadByType.set(item.garmentType, item);
            }
          }
          const multiColorTypes: GarmentType[] = [];
          for (const item of target) {
            if (
              !multiColorTypes.includes(item.garmentType) &&
              (distinctHexesByType.get(item.garmentType)?.size ?? 0) >= 2
            ) {
              multiColorTypes.push(item.garmentType);
            }
          }
          const multiColorSet = new Set<GarmentType>(multiColorTypes);
          const collapsed = target.map((item) => {
            const lead = leadByType.get(item.garmentType);
            if (!multiColorSet.has(item.garmentType) || lead === undefined) {
              return item;
            }
            return {
              ...item,
              colorName: lead.colorName,
              colorHex: lead.colorHex,
            };
          });

          // Shape A — duplicate-absorber stress: one shared multi-unit
          // surplus per type against every deficit color of that type.
          const planA = planSeedDrift({
            items: collapsed,
            paletteId,
            routine: DEFAULT_STARTER_ROUTINE,
            colorAppetite: appetite,
            track,
          });
          const actionableIds: string[] = [];
          for (const row of planA.suggestions) {
            if (!row.informational) {
              actionableIds.push(row.item.id);
            }
          }
          if (actionableIds.length > 0) {
            shapeAPlansWithRows += 1;
          }
          for (const [index, id] of actionableIds.entries()) {
            if (actionableIds.indexOf(id) !== index) {
              violations.push(
                `${paletteId} (${appetite}, ${track}): actionable row assigns item ${id} to a second deficit color`,
              );
            }
          }

          // Shape B — Keep-dismissal honor: stamp the first multi-color type
          // Need+kept and the second Owned+kept. Neither may appear in any
          // row (absorber scan or protected-row representative), while
          // unstamped types must keep producing actionable rows so the
          // exclusion is not vacuous.
          const keptNeedType = multiColorTypes[0];
          const keptOwnedType = multiColorTypes[1];
          const stamped = collapsed.map((item) => {
            if (item.garmentType === keptNeedType) {
              return { ...item, colorEdited: true };
            }
            if (item.garmentType === keptOwnedType) {
              return {
                ...item,
                colorEdited: true,
                status: "Owned" as const,
              };
            }
            return item;
          });
          const planB = planSeedDrift({
            items: stamped,
            paletteId,
            routine: DEFAULT_STARTER_ROUTINE,
            colorAppetite: appetite,
            track,
          });
          if (planB.suggestions.some((row) => !row.informational)) {
            shapeBPlansWithRows += 1;
          }
          for (const row of planB.suggestions) {
            if (row.item.colorEdited === true) {
              violations.push(
                `${paletteId} (${appetite}, ${track}): ${row.informational ? "informational" : "actionable"} row targets kept item ${row.item.id}`,
              );
            }
          }
        }
      }
    }

    expect(combinations).toBe(72);
    // The sweep must not be vacuous: both stress shapes produce actionable
    // rows on at least one combination each.
    expect(shapeAPlansWithRows).toBeGreaterThan(0);
    expect(shapeBPlansWithRows).toBeGreaterThan(0);
    expect(
      violations,
      "seed-drift plans must keep actionable item ids unique and never surface kept rows",
    ).toEqual([]);
  });

  it("never surfaces seed-drift rows for sock groups, whatever their pair ownership (#109)", () => {
    // Invested-group class, third seam: planNeedRecolor excludes sock
    // groups with owned pairs (pinned in tests/offPaletteReference.test.ts)
    // and the planRoutineSync sock pass protects them (pinned in
    // tests/sockSeeding.test.ts); seed drift must not relabel bought pairs
    // either. It is currently safe only structurally — the drift target is
    // buildStarterCapsule, which deliberately excludes sock groups, so sock
    // types never enter the deficit/surplus/absorber comparison. Pin the
    // boundary so threading socks into that target (or any future sock-aware
    // drift pass) fails loudly here before it can propose a recolor.
    const seededSockGroups = buildSeededCloset(
      DRIFT_PALETTE_ID,
      DEFAULT_STARTER_ROUTINE,
      DRIFT_APPETITE,
      undefined,
      DRIFT_TRACK,
    ).filter((item) => isSockGarmentType(item.garmentType));
    const [firstSockGroup] = seededSockGroups;
    if (firstSockGroup === undefined) {
      throw new Error("Expected seeded sock groups from the default routine");
    }

    // Both invested flavors carry an off-palette hex so a sock-aware target
    // could never mint their color: if sock groups ever joined the deficit
    // comparison, each flavor forces a sock deficit+surplus pair and a sock
    // absorber row becomes unavoidable. One keeps its starter id (dropped
    // from the drift baseline only while sock target counts stay zero); the
    // other carries a manual id, which stays in the baseline regardless.
    const offPaletteHex = "#7A1F4D";
    const starterOwnedPairs: WardrobeItem = {
      ...firstSockGroup,
      title: "Off Palette Crew Socks",
      colorName: "Off Palette Test",
      colorHex: offPaletteHex,
      ownedCount: 2,
      // targetCount 5 keeps the 2-owned group a VALIDATOR-CLEAN Need group
      // (the first default sock group is a dress group whose seeded target
      // of 2 would make 2-owned "Owned" and drop the partial-ownership
      // semantics this fixture exercises).
      targetCount: 5,
      status: "Need",
    };
    const manualOwnedPairs: WardrobeItem = {
      ...firstSockGroup,
      id: "manual-dress-socks",
      title: "Manual Dress Socks",
      garmentType: "dress-socks",
      colorName: "Off Palette Test",
      colorHex: offPaletteHex,
      ownedCount: 2,
      targetCount: 5,
      status: "Need",
    };
    const palette = resolvePalette(DRIFT_PALETTE_ID, DRIFT_APPETITE);
    expect(
      findOffPaletteItems([starterOwnedPairs, manualOwnedPairs], palette),
    ).toHaveLength(2);

    const plan = planSeedDrift({
      items: [...buildDriftItems(), starterOwnedPairs, manualOwnedPairs],
      paletteId: DRIFT_PALETTE_ID,
      routine: DEFAULT_STARTER_ROUTINE,
      colorAppetite: DRIFT_APPETITE,
      track: DRIFT_TRACK,
    });

    // Non-vacuity: the known-drift clothing wardrobe still produces
    // actionable (recolor) rows alongside the sock groups.
    expect(plan.suggestions.some((row) => !row.informational)).toBe(true);
    const sockRows = plan.suggestions.filter((row) =>
      isSockGarmentType(row.item.garmentType),
    );
    expect(sockRows, sockRows.map((row) => row.item.id).join(", ")).toEqual([]);

    // Untouched zero-owned sock groups are equally out of drift's scope:
    // seed drift must never suggest recolors for ANY sock group, owned or
    // not (the engine owns untouched sock colors via the group planner).
    const untouchedZeroOwned: WardrobeItem = {
      ...firstSockGroup,
      id: "starter-dress-socks-untouched",
      title: "Untouched Dress Socks",
      garmentType: "dress-socks",
      colorName: "Off Palette Test",
      colorHex: offPaletteHex,
      ownedCount: 0,
      targetCount: 5,
      status: "Need",
    };
    const untouchedPlan = planSeedDrift({
      items: [
        ...buildDriftItems(),
        starterOwnedPairs,
        manualOwnedPairs,
        untouchedZeroOwned,
      ],
      paletteId: DRIFT_PALETTE_ID,
      routine: DEFAULT_STARTER_ROUTINE,
      colorAppetite: DRIFT_APPETITE,
      track: DRIFT_TRACK,
    });
    const untouchedSockRows = untouchedPlan.suggestions.filter((row) =>
      isSockGarmentType(row.item.garmentType),
    );
    expect(
      untouchedSockRows,
      untouchedSockRows.map((row) => row.item.id).join(", "),
    ).toEqual([]);
  });

  it("keeps WEARS_PER_WASH and ROTATION_SHARES authoritative with zero dead entries or inline divisors", () => {
    const tablesSource = readFileSync(
      join(SRC_DIR, "data", "scheduleSizingTables.ts"),
      "utf8",
    );
    const logicSource = readFileSync(
      join(SRC_DIR, "lib", "seeding", "scheduleSizing.ts"),
      "utf8",
    );
    const stripComments = (text: string): string =>
      text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");

    const wearsMatch = tablesSource.match(
      /export const WEARS_PER_WASH\s*=\s*\{([\s\S]*?)\}\s*as const;/,
    );
    expect(wearsMatch).not.toBeNull();
    const wearsBody = stripComments(wearsMatch?.[1] ?? "");
    const wearsKeys = [...wearsBody.matchAll(/^\s*([A-Za-z0-9_]+)\s*:/gm)].map(
      (match) => match[1],
    );
    expect(wearsKeys.length).toBeGreaterThan(0);

    const codeWithoutComments = stripComments(logicSource);
    const deadWearsKeys = wearsKeys.filter(
      (key) =>
        !new RegExp(`\\bWEARS_PER_WASH\\.${key}\\b`).test(codeWithoutComments),
    );
    expect(deadWearsKeys, "dead WEARS_PER_WASH keys").toEqual([]);

    const sharesMatch = tablesSource.match(
      /export const ROTATION_SHARES\s*=\s*\{([\s\S]*?)\n\}\s*as const;/,
    );
    expect(sharesMatch).not.toBeNull();
    const sharesBody = stripComments(sharesMatch?.[1] ?? "");
    const sectionMatches = [
      ...sharesBody.matchAll(
        /^\s*(shared|menswear|womenswear|genderNeutral)\s*:\s*\{([\s\S]*?)^\s*\},/gm,
      ),
    ];
    expect(sectionMatches.length).toBe(4);
    const deadShareKeys: string[] = [];
    for (const sectionMatch of sectionMatches) {
      const section = sectionMatch[1];
      const sectionBody = sectionMatch[2] ?? "";
      const keys = [...sectionBody.matchAll(/^\s*([A-Za-z0-9_]+)\s*:/gm)].map(
        (match) => match[1],
      );
      expect(keys.length).toBeGreaterThan(0);
      for (const key of keys) {
        if (
          !new RegExp(`\\bROTATION_SHARES\\.${section}\\.${key}\\b`).test(
            codeWithoutComments,
          )
        ) {
          deadShareKeys.push(`${section}.${key}`);
        }
      }
    }
    expect(deadShareKeys, "dead ROTATION_SHARES keys").toEqual([]);

    for (const fnName of [
      "computeMenswearDemand",
      "computeWomenswearDemand",
      "computeGenderNeutralDemand",
      "computeScheduleDemand",
    ] as const) {
      expect(
        logicSource.includes(`function ${fnName}(`),
        `missing ${fnName}`,
      ).toBe(true);
    }

    const collectInlineNumericDivisors = (
      filename: string,
      rawSource: string,
    ): string[] => {
      const { program, errors } = parseSync(filename, rawSource);
      if (errors.length > 0) {
        throw new Error(
          `Failed to parse ${filename} for inline-divisor check: ${errors[0]?.message ?? "unknown parse error"}`,
        );
      }
      const unwrapNumericLiteral = (node: unknown): string | null => {
        if (node === null || typeof node !== "object") {
          return null;
        }
        const rec = node as Record<string, unknown>;
        if (rec.type === "ParenthesizedExpression") {
          return unwrapNumericLiteral(rec.expression);
        }
        if (
          rec.type === "UnaryExpression" &&
          (rec.operator === "-" || rec.operator === "+")
        ) {
          const inner = unwrapNumericLiteral(rec.argument);
          return inner === null ? null : `${String(rec.operator)}${inner}`;
        }
        if (rec.type === "Literal" && typeof rec.value === "number") {
          return typeof rec.raw === "string" ? rec.raw : String(rec.value);
        }
        return null;
      };

      const found: string[] = [];
      const visit = (node: unknown, currentFn: string): void => {
        if (node === null || typeof node !== "object") {
          return;
        }
        if (Array.isArray(node)) {
          for (const entry of node) {
            visit(entry, currentFn);
          }
          return;
        }
        const rec = node as Record<string, unknown>;
        let nextFn = currentFn;
        if (rec.type === "FunctionDeclaration") {
          const id = rec.id as Record<string, unknown> | undefined;
          if (typeof id?.name === "string") {
            nextFn = id.name;
          }
        }
        if (
          (rec.type === "BinaryExpression" && rec.operator === "/") ||
          (rec.type === "AssignmentExpression" && rec.operator === "/=")
        ) {
          const literal = unwrapNumericLiteral(rec.right);
          if (literal !== null) {
            found.push(`${nextFn}: ${String(rec.operator)} ${literal}`);
          }
        }
        for (const [key, value] of Object.entries(rec)) {
          if (key === "type" || key === "start" || key === "end") {
            continue;
          }
          if (value !== null && typeof value === "object") {
            visit(value, nextFn);
          }
        }
      };

      visit(program, "<top-level>");
      return found;
    };

    expect(
      collectInlineNumericDivisors(
        "probe-inline-divisor.ts",
        [
          "function ok(x: number) { return x / WEARS_PER_WASH.hoodie; }",
          "function bad(x: number) { let y = x / 2; y /= (1.5); return y + x / -3; }",
        ].join("\n"),
      ),
    ).toEqual(["bad: / 2", "bad: /= 1.5", "bad: / -3"]);

    const inlineDivisors = collectInlineNumericDivisors(
      "scheduleSizing.ts",
      logicSource,
    );
    expect(
      inlineDivisors,
      "inline numeric divisors inside scheduleSizing.ts",
    ).toEqual([]);
  });

  it("enforces data-only purity for all src/data/ modules", () => {
    const DATA_DIR = join(SRC_DIR, "data");
    const violations: string[] = [];

    expect(
      collectPurifiedDataViolations(
        "probe.ts",
        join(DATA_DIR, "probe.ts"),
        [
          'import type { SwatchId } from "./swatchCatalog";',
          'import { SWATCH_CATALOG } from "./swatchCatalog";',
          "export type Formatter = (value: string) => string;",
          "export const EMPTY: Record<string, (value: string) => string> = {};",
          'export const HINT = "Dual-function class";',
          "export const DYNAMIC_HINT = \"import('./palettes')\";",
          "export const TEMPLATE_HINT = `\nimport { x } from '../lib/scheduleSizing';\n`;",
          "const okLocal = 1; export { okLocal };",
          "export const OK_VALUES = Object.values(SWATCH_CATALOG);",
          'export const OK_SET = new Set(["a"]);',
        ].join("\n"),
        DATA_DIR,
      ),
    ).toEqual([]);

    const probeViolations = collectPurifiedDataViolations(
      "probe.ts",
      join(DATA_DIR, "probe.ts"),
      [
        'export { recommendPalette } from "../lib/seeding";',
        'import { DEFAULT_WARDROBE_TRACK } from "../types/wardrobe";',
        'import { PALETTE_DEFINITIONS } from "./palettes";',
        'export const dyn = import("./palettes");',
        "export const fn: (x: string) => string = (x) => x;",
        "function helper() { return 1; }",
        "export { helper };",
      ].join("\n"),
      DATA_DIR,
    );
    expect(probeViolations).toEqual([
      "probe.ts: must not use dynamic import()",
      "probe.ts: must not import or re-export from lib/, hooks/, or components/: ../lib/seeding",
      'probe.ts: non-data import or re-export must be type-only: export { recommendPalette } from "../lib/seeding";',
      'probe.ts: non-data import or re-export must be type-only: import { DEFAULT_WARDROBE_TRACK } from "../types/wardrobe";',
      "probe.ts: must not declare functions",
      "probe.ts: must not contain arrow functions",
    ]);

    expect(
      collectPurifiedDataViolations(
        "probe-evasion.ts",
        join(DATA_DIR, "probe-evasion.ts"),
        [
          "export let mutable = 1;",
          "export const OBJ = { run() { return 1; } };",
          // biome-ignore lint/suspicious/noTemplateCurlyInString: intentional test fixture probing template-literal interpolation bypasses
          "export const TEMPLATE = `${import(modName)}${(() => 1)()}`;",
          'import { type WardrobeTrack } from "../types/wardrobe";',
          'export const GLOBS = import.meta.glob("./*.ts");',
        ].join("\n"),
        DATA_DIR,
      ),
    ).toEqual([
      "probe-evasion.ts: must not use dynamic import()",
      'probe-evasion.ts: non-data import or re-export must be type-only: import { type WardrobeTrack } from "../types/wardrobe";',
      "probe-evasion.ts: must not use import.meta.glob()",
      "probe-evasion.ts: must not declare functions",
      "probe-evasion.ts: must not contain arrow functions",
      "probe-evasion.ts: must export const data, not mutable let/var",
      "probe-evasion.ts: must not call non-pure runtime functions or constructors",
    ]);

    expect(
      collectPurifiedDataViolations(
        "probe-stateful.ts",
        join(DATA_DIR, "probe-stateful.ts"),
        [
          "export const PALETTE_LOADED_AT = new Date();",
          "export const NOW = Date.now();",
        ].join("\n"),
        DATA_DIR,
      ),
    ).toEqual([
      "probe-stateful.ts: must not call non-pure runtime functions or constructors",
    ]);

    expect(
      collectPurifiedDataViolations(
        "probe-local-mutable.ts",
        join(DATA_DIR, "probe-local-mutable.ts"),
        "let badLocal = 1; export { badLocal };",
        DATA_DIR,
      ),
    ).toEqual([
      "probe-local-mutable.ts: must export const data, not mutable let/var",
    ]);

    const dataFiles = collectSourceFiles(DATA_DIR);

    expect(dataFiles.length).toBeGreaterThanOrEqual(10);
    // Issue #109 / #188 ratchets: sockSeedingTables.ts and garmentStyling.ts
    // stay data-only modules — the generic sweep above already rejects
    // functions among their exports; pin their presence so neither can
    // silently drop out of the sweep.
    const dataFileNames = dataFiles.map((file) =>
      file.slice(DATA_DIR.length + 1).replace(/\\/g, "/"),
    );
    expect(dataFileNames).toContain("sockSeedingTables.ts");
    expect(dataFileNames).toContain("garmentStyling.ts");

    for (const file of dataFiles) {
      const relPath = file.slice(DATA_DIR.length + 1).replace(/\\/g, "/");
      violations.push(
        ...collectPurifiedDataViolations(
          relPath,
          file,
          readFileSync(file, "utf8"),
          DATA_DIR,
        ),
      );
    }

    expect(violations, "src/data/ purity invariant violations").toEqual([]);
  });
});

// Local harness copy for the unified-disclosure sweep below: the shared
// StatefulReferenceTrackHarness must stay untouched for the older sweeps, so
// this one additionally wires all three unified-contract handlers (select /
// recolor / mark-edited) with stateful recolor and Keep application mirroring
// StatefulReferenceHarness in tests/offPaletteReference.test.ts.
// Module-level placement keeps Biome's no-component-definition-inside-a-hook
// rule happy; the sweep owns it exclusively.
function UnifiedDisclosureHarness({
  initialState,
  onProfileUpdate,
  onResetAndReseed,
  onSyncRoutine,
  onSelectItem,
  onRecolorItems,
  onMarkColorEdited,
}: {
  initialState: AppState;
  onProfileUpdate: (updates: Partial<ReferenceProfile>) => void;
  onResetAndReseed: (paletteId: PaletteId) => void;
  onSyncRoutine: (routine: StarterRoutine) => void;
  onSelectItem: (
    item: WardrobeItem,
    triageQueueIds?: readonly string[],
  ) => void;
  onRecolorItems: (updates: readonly ItemColorUpdate[]) => void;
  onMarkColorEdited: (id: string) => void;
}) {
  const [state, setState] = useState<AppState>(initialState);
  return createElement(ReferenceView, {
    state,
    onUpdateProfile: (updates) => {
      onProfileUpdate(updates);
      setState((prev) => ({
        ...prev,
        profile: { ...prev.profile, ...updates },
      }));
    },
    onResetAndReseed,
    onSyncRoutine,
    onExportJson: () => "{}",
    onImportJson: () => ({ ok: true as const, state }),
    onSelectItem,
    onRecolorItems: (updates) => {
      onRecolorItems(updates);
      const updatesById = new Map(
        updates.map((update) => [update.id, update] as const),
      );
      setState((prev) => ({
        ...prev,
        items: prev.items.map((item) => {
          const match = updatesById.get(item.id);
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
    },
    onMarkColorEdited: (id) => {
      onMarkColorEdited(id);
      setState((prev) => ({
        ...prev,
        items: prev.items.map((item) =>
          item.id === id ? { ...item, colorEdited: true } : item,
        ),
      }));
    },
  });
}

describe("unified disclosure anatomy (#110)", () => {
  const UNIFIED_PALETTE_ID = "light-cool" as const;
  const UNIFIED_APPETITE = "rich" as const;
  const UNIFIED_TRACK = "menswear" as const;

  // Re-derived locally (byte-identical to the "seed drift disclosure
  // boundaries (#63)" describe's DRIFT_RECOLORS_BY_ID) so the fixture carries
  // the same 8 seed-drift edits without coupling this suite to that one's
  // local scope.
  const UNIFIED_DRIFT_RECOLORS_BY_ID: Record<string, string> = {
    "starter-light-cool-base-tops-crewneck-tee-4": "Pine Green",
    "starter-light-cool-base-tops-flannel": "Slate Blue",
    "starter-light-cool-base-tops-flannel-2": "Charcoal",
    "starter-light-cool-base-tops-polo": "Powder Pink",
    "starter-light-cool-layers-sweater": "Powder Pink",
    "starter-light-cool-layers-overshirt": "Slate Blue",
    "starter-light-cool-accessories-watch": "Light Gray",
    "starter-light-cool-bottoms-lounge-shorts": "Charcoal",
  };

  function unifiedHexFor(colorName: string): string {
    const swatch = resolvePalette(
      UNIFIED_PALETTE_ID,
      UNIFIED_APPETITE,
    ).swatches.find((entry) => entry.name === colorName);
    if (!swatch) {
      throw new Error(`Unknown test swatch: ${colorName}`);
    }
    return swatch.hex;
  }

  function buildUnifiedDriftItems(): WardrobeItem[] {
    return buildStarterCapsule(
      UNIFIED_PALETTE_ID,
      DEFAULT_STARTER_ROUTINE,
      UNIFIED_APPETITE,
      undefined,
      UNIFIED_TRACK,
    ).map((item) => {
      const nextColorName = UNIFIED_DRIFT_RECOLORS_BY_ID[item.id];
      if (!nextColorName) {
        return item;
      }
      const nextTitle =
        updateDefaultItemTitle(
          item.title,
          item.colorName,
          nextColorName,
          item.garmentType,
          UNIFIED_TRACK,
        ) ?? item.title;
      return {
        ...item,
        title: nextTitle,
        colorName: nextColorName,
        colorHex: unifiedHexFor(nextColorName),
      };
    });
  }

  function escapeUnifiedRegExp(text: string): string {
    return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  interface UnifiedRowExpectation {
    readonly title: string;
    /** Accessible-name target of the row's per-row Update button; null = none. */
    readonly updateTargetName: string | null;
    /** Seed swatch name behind the informational caption; null = actionable. */
    readonly captionSeedName: string | null;
  }

  it("pins the unified row anatomy, panel skeleton, and trailing bulk placement across both disclosures", () => {
    const unifiedTuning: PaletteMoodTuning = {
      vibrancy: DEFAULT_PALETTE_VIBRANCY,
      harmony: DEFAULT_PALETTE_HARMONY,
    };
    const unifiedPalette = resolvePalette(
      UNIFIED_PALETTE_ID,
      UNIFIED_APPETITE,
      unifiedTuning,
    );
    const unifiedCoolHexes = new Set(
      unifiedPalette.swatches.map((swatch) => swatch.hex.trim().toUpperCase()),
    );
    const warmOffPaletteSwatches = resolvePalette(
      "light-warm",
      UNIFIED_APPETITE,
      unifiedTuning,
    ).swatches.filter(
      (swatch) => !unifiedCoolHexes.has(swatch.hex.trim().toUpperCase()),
    );
    const firstWarmSwatch = warmOffPaletteSwatches[0];
    const secondWarmSwatch = warmOffPaletteSwatches[1];
    if (!firstWarmSwatch || !secondWarmSwatch) {
      throw new Error(
        "Expected two light-warm swatches absent from the Light Cool palette",
      );
    }

    // Two untouched Need pieces must be recolored off-palette: the >=2 bulk
    // gates pinned below (and their non-vacuity guards) cannot be exercised
    // by a single off-palette piece.
    const driftRecoloredIds = new Set(
      Object.keys(UNIFIED_DRIFT_RECOLORS_BY_ID),
    );
    const driftItems = buildUnifiedDriftItems();
    const untouchedNeedItems = driftItems.filter(
      (item) =>
        !driftRecoloredIds.has(item.id) &&
        item.status === "Need" &&
        !isSockGarmentType(item.garmentType),
    );
    const firstOffPaletteTarget = untouchedNeedItems[0];
    const secondOffPaletteTarget = untouchedNeedItems[1];
    if (!firstOffPaletteTarget || !secondOffPaletteTarget) {
      throw new Error(
        "Expected two untouched Need pieces to recolor off-palette",
      );
    }
    const unifiedItems = driftItems.map((item) => {
      if (item.id === firstOffPaletteTarget.id) {
        return {
          ...item,
          colorName: firstWarmSwatch.name,
          colorHex: firstWarmSwatch.hex,
        };
      }
      if (item.id === secondOffPaletteTarget.id) {
        return {
          ...item,
          colorName: secondWarmSwatch.name,
          colorHex: secondWarmSwatch.hex,
        };
      }
      return item;
    });

    // Lib-derived expectations — no hardcoded counts or swatch names (the
    // (#20) sweep precedent).
    const offPaletteExpected = findOffPaletteItems(
      unifiedItems,
      unifiedPalette,
    );
    expect(
      offPaletteExpected.map((item) => item.id),
      "exactly the recolored items may be off-palette",
    ).toEqual([firstOffPaletteTarget.id, secondOffPaletteTarget.id]);
    const needRecolorPlan = planNeedRecolor(unifiedItems, unifiedPalette, {
      colorAppetite: UNIFIED_APPETITE,
      tuning: unifiedTuning,
      wardrobeTrack: UNIFIED_TRACK,
    });
    const seedDriftPlan = planSeedDrift({
      items: unifiedItems,
      paletteId: UNIFIED_PALETTE_ID,
      routine: DEFAULT_STARTER_ROUTINE,
      colorAppetite: UNIFIED_APPETITE,
      tuning: unifiedTuning,
      track: UNIFIED_TRACK,
    });
    const driftActionableRows = seedDriftPlan.suggestions.filter(
      (row) => !row.informational,
    );

    // Non-vacuity guards: the >=2 bulk-gate assertions below cannot pass
    // vacuously.
    expect(needRecolorPlan.length).toBeGreaterThanOrEqual(2);
    expect(driftActionableRows.length).toBeGreaterThanOrEqual(2);

    const baseState = createDefaultState(UNIFIED_PALETTE_ID);
    const unifiedState: AppState = {
      ...baseState,
      seeded: true,
      items: unifiedItems,
      profile: {
        ...baseState.profile,
        colorAppetite: UNIFIED_APPETITE,
        wardrobeTrack: UNIFIED_TRACK,
      },
    };

    const onProfileUpdate = vi.fn();
    const onResetAndReseed = vi.fn();
    const onSyncRoutine = vi.fn();
    const onSelectItem = vi.fn();
    const onRecolorItems = vi.fn();
    const onMarkColorEdited = vi.fn();

    render(
      createElement(UnifiedDisclosureHarness, {
        initialState: unifiedState,
        onProfileUpdate,
        onResetAndReseed,
        onSyncRoutine,
        onSelectItem,
        onRecolorItems,
        onMarkColorEdited,
      }),
    );

    const offPaletteToggle = screen.getByRole("button", {
      name: /items? outside Light Cool/i,
    });
    const driftToggle = screen.getByRole("button", {
      name: /pieces? match(?:es)? an earlier capsule version/i,
    });
    fireEvent.click(offPaletteToggle);
    fireEvent.click(driftToggle);

    const expandedPanel = (
      toggle: HTMLElement,
      panelLabel: string,
    ): HTMLElement => {
      const panelId = toggle.getAttribute("aria-controls");
      const panel = panelId ? document.getElementById(panelId) : null;
      if (!panel) {
        throw new Error(`Expected the expanded ${panelLabel} panel to render`);
      }
      return panel;
    };
    const offPalettePanel = expandedPanel(offPaletteToggle, "off-palette");
    const driftPanel = expandedPanel(driftToggle, "seed-drift");

    const violations: string[] = [];

    // Off-palette intro is unchanged from #112; the drift intro mirrors its
    // "Select any piece to review it, or <action>..." sentence shape (the
    // handler-present variant — this harness wires every handler).
    const OFF_PALETTE_INTRO =
      "Items stay untouched when you switch palettes. Select any piece to re-color it, or Keep a piece to leave its color as-is. Kept pieces leave this list.";
    const DRIFT_INTRO =
      "The starter capsule for Light Cool was updated after some of these pieces were added. Select any piece to review it, or Update color to apply the suggestion. Keep a piece to leave it as-is. Kept pieces leave this list.";

    const collectPanelSkeletonViolations = (
      panelLabel: string,
      panel: HTMLElement,
      listAriaLabel: string,
      bulkTriggerName: RegExp,
      introCopy: string,
    ): HTMLUListElement | null => {
      const rowList = Array.from(panel.querySelectorAll("ul")).find(
        (ul) => ul.getAttribute("aria-label") === listAriaLabel,
      );
      if (!rowList) {
        violations.push(
          `${panelLabel}: missing row <ul> with aria-label "${listAriaLabel}"`,
        );
      } else {
        if (rowList.getAttribute("tabIndex") !== "0") {
          violations.push(
            `${panelLabel}: row list must keep tabIndex="0" (#113)`,
          );
        }
        const classTokens = rowList.className.split(/\s+/);
        for (const token of [
          "max-h-96",
          "focus-visible:ring-ink",
          "grid-cols-1",
        ] as const) {
          if (!classTokens.includes(token)) {
            violations.push(
              `${panelLabel}: row list className must include ${token}`,
            );
          }
        }
        if (classTokens.includes("sm:grid-cols-2")) {
          violations.push(
            `${panelLabel}: row list must drop sm:grid-cols-2 (single column on both panels)`,
          );
        }
      }

      const bulkTrigger = within(panel).queryByRole("button", {
        name: bulkTriggerName,
      });
      if (!bulkTrigger) {
        violations.push(
          `${panelLabel}: bulk trigger matching ${String(bulkTriggerName)} is missing`,
        );
      } else if (rowList) {
        const triggerFollowsList =
          (rowList.compareDocumentPosition(bulkTrigger) &
            Node.DOCUMENT_POSITION_FOLLOWING) !==
          0;
        if (!triggerFollowsList) {
          violations.push(
            `${panelLabel}: bulk trigger must render AFTER the row list`,
          );
        }
      }

      if (within(panel).queryByText(introCopy) === null) {
        violations.push(
          `${panelLabel}: panel intro paragraph is missing or does not match the contract string`,
        );
      }

      for (const button of panel.querySelectorAll("button")) {
        if (!button.className.split(/\s+/).includes("min-h-11")) {
          violations.push(
            `${panelLabel}: button "${button.textContent ?? ""}" must keep min-h-11`,
          );
        }
        // #110 repair: axe's label-content-name-mismatch (WCAG 2.5.3) — the
        // real-browser audit enforces it but the jsdom axe sweeps do not, so
        // pin it structurally: a button carrying an aria-label must keep its
        // visible text as part of the accessible name ("Update color" is a
        // prefix of "Update color: <title> to <swatch>"; "Keep" of
        // "Keep <title> as-is").
        const visibleLabel = (button.textContent ?? "")
          .replace(/\s+/g, " ")
          .trim();
        const ariaLabelText = button.getAttribute("aria-label") ?? "";
        if (
          ariaLabelText !== "" &&
          visibleLabel !== "" &&
          !ariaLabelText.replace(/\s+/g, " ").includes(visibleLabel)
        ) {
          violations.push(
            `${panelLabel}: button "${visibleLabel}" has aria-label "${ariaLabelText}" that does not contain the visible text (WCAG 2.5.3 label-in-name)`,
          );
        }
      }

      if (/#(?:[0-9A-Fa-f]{6})/.test(panel.textContent ?? "")) {
        violations.push(`${panelLabel}: panel text exposes a #RRGGBB hex code`);
      }
      for (const element of panel.querySelectorAll("[aria-label], [title]")) {
        const labelText = element.getAttribute("aria-label") ?? "";
        const titleText = element.getAttribute("title") ?? "";
        if (
          /#(?:[0-9A-Fa-f]{6})/.test(labelText) ||
          /#(?:[0-9A-Fa-f]{6})/.test(titleText)
        ) {
          violations.push(
            `${panelLabel}: panel attribute exposes a #RRGGBB hex code`,
          );
        }
      }

      return rowList ?? null;
    };

    const offPaletteRowList = collectPanelSkeletonViolations(
      "off-palette",
      offPalettePanel,
      "Items outside Light Cool",
      /Update \d+ unbought Need pieces to Light Cool/,
      OFF_PALETTE_INTRO,
    );
    const driftRowList = collectPanelSkeletonViolations(
      "seed-drift",
      driftPanel,
      "Pieces matching an earlier capsule version",
      /Update \d+ suggested colors/,
      DRIFT_INTRO,
    );

    const planItemIds = new Set(
      needRecolorPlan.map((change) => change.item.id),
    );
    const offPaletteRowExpectations: UnifiedRowExpectation[] = [
      ...needRecolorPlan.map((change) => ({
        title: change.item.title,
        updateTargetName: change.targetSwatch.name,
        captionSeedName: null,
      })),
      ...offPaletteExpected
        .filter((item) => !planItemIds.has(item.id))
        .map((item) => ({
          title: item.title,
          updateTargetName: null,
          captionSeedName: null,
        })),
    ];
    const driftRowExpectations: UnifiedRowExpectation[] =
      seedDriftPlan.suggestions.map((row) => ({
        title: row.item.title,
        updateTargetName: row.informational ? null : row.toSwatch.name,
        captionSeedName: row.informational ? row.toSwatch.name : null,
      }));

    const collectRowViolations = (
      panelLabel: string,
      panel: HTMLElement,
      rows: readonly UnifiedRowExpectation[],
      rowList: HTMLUListElement | null,
    ): void => {
      if (rowList) {
        const renderedRows = Array.from(rowList.children).filter(
          (child) => child.tagName === "LI",
        );
        if (renderedRows.length !== rows.length) {
          violations.push(
            `${panelLabel}: expected ${rows.length} row <li> elements, found ${renderedRows.length}`,
          );
        }
      }
      for (const row of rows) {
        const mainButtons = within(panel).queryAllByRole("button", {
          name: new RegExp(`^${escapeUnifiedRegExp(row.title)}`),
        });
        if (mainButtons.length !== 1) {
          violations.push(
            `${panelLabel}: row "${row.title}" must have exactly one clickable main region whose accessible name starts with the title, found ${mainButtons.length}`,
          );
          continue;
        }
        const mainButton = mainButtons[0];
        if (!mainButton) {
          continue;
        }
        const rowLi = mainButton.closest("li");
        if (!rowLi) {
          violations.push(
            `${panelLabel}: row "${row.title}" main region must live inside an <li>`,
          );
          continue;
        }
        const keepButtons = within(rowLi).queryAllByRole("button", {
          name: `Keep ${row.title} as-is`,
        });
        if (keepButtons.length !== 1) {
          violations.push(
            `${panelLabel}: row "${row.title}" must have exactly one "Keep ${row.title} as-is" button, found ${keepButtons.length}`,
          );
        }
        if (row.updateTargetName === null) {
          const updateButtons = within(rowLi).queryAllByRole("button", {
            name: /^Update .* to /,
          });
          if (updateButtons.length !== 0) {
            violations.push(
              `${panelLabel}: non-actionable row "${row.title}" must not render an Update button`,
            );
          }
        } else {
          const updateButtons = within(rowLi).queryAllByRole("button", {
            name: `Update color: ${row.title} to ${row.updateTargetName}`,
          });
          if (updateButtons.length !== 1) {
            violations.push(
              `${panelLabel}: actionable row "${row.title}" must have exactly one "Update color: ${row.title} to ${row.updateTargetName}" button, found ${updateButtons.length}`,
            );
          }
        }
        if (row.captionSeedName !== null) {
          if (
            !/Kept as-is\. The current version would seed /.test(
              rowLi.textContent ?? "",
            )
          ) {
            violations.push(
              `${panelLabel}: informational row "${row.title}" must carry the "Kept as-is. The current version would seed ..." caption`,
            );
          }
        }
      }
    };

    collectRowViolations(
      "off-palette",
      offPalettePanel,
      offPaletteRowExpectations,
      offPaletteRowList,
    );
    collectRowViolations(
      "seed-drift",
      driftPanel,
      driftRowExpectations,
      driftRowList,
    );

    expect(
      violations,
      "unified disclosure anatomy violations across both panels",
    ).toEqual([]);
  });
});
