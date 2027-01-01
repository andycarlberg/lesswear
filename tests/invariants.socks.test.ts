import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
} from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ItemDetailSheet } from "../src/components/ItemDetailSheet";
import { DEFAULT_STARTER_ROUTINE } from "../src/data/routineOptions";
import {
  SOCK_BOTTOM_TYPES_BY_BAND,
  SOCK_COLOR_PREFERENCE_BY_TYPE,
  SOCK_DENIM_SOCK_COLOR,
  SOCK_FALLBACK_COLOR_BY_LEATHER_TONE,
  SOCK_MAX_GROUPS_BY_TYPE,
  SOCK_NEUTRAL_FAMILY_NAMES,
} from "../src/data/sockSeedingTables";
import { SWATCH_CATALOG_LIST } from "../src/data/swatchCatalog";
import { useWardrobeStore } from "../src/hooks/useWardrobeStore";
import { getGarmentDressTiers } from "../src/lib/garmentPurpose";
import {
  clearOnboardingDraft,
  ONBOARDING_DRAFT_RESET_KEY,
} from "../src/lib/onboardingDraft";
import {
  buildSeededCloset,
  computeSockDemand,
  isSockGarmentType,
  PALETTES,
  planRoutineSync,
  planSockGroups,
  resolvePalette,
  summarizeStarterCapsule,
} from "../src/lib/seeding";
import { buildShoppingContextMarkdown } from "../src/lib/shoppingContext";
import {
  isUntouchedSockGroup,
  SOCK_QUANTITY_KEYS,
} from "../src/lib/sockContract";
import {
  createDefaultState,
  loadAppState,
  saveAppState,
  validateAppState,
} from "../src/lib/storage";
import {
  CLIMATES,
  type Climate,
  DRESS_TIERS,
  type DressTier,
  type ItemStatus,
  PALETTE_IDS,
  type RoutineCoverage,
  SOCK_GARMENT_TYPES,
  type StarterRoutine,
  type WardrobeItem,
} from "../src/types/wardrobe";

afterEach(() => {
  cleanup();
  clearOnboardingDraft();
  window.localStorage.removeItem(ONBOARDING_DRAFT_RESET_KEY);
});

describe("sock quantity validator contract (#109)", () => {
  const sockBase: WardrobeItem = {
    id: "sock-contract",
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
  };

  function stateWith(item: Record<string, unknown>): Record<string, unknown> {
    const baseState = createDefaultState("mid-cool");
    return {
      ...baseState,
      seeded: true,
      items: [{ ...sockBase, ...item }],
    };
  }

  it("rejects every sock contract violation with the literal validator fragment", () => {
    const cases: readonly {
      name: string;
      item: Record<string, unknown>;
      errorFragment: string;
    }[] = [
      {
        // Sock items derive Need/Owned from the pair counts — "Upgrade" is
        // not a state a homogeneous group can hold.
        name: "Upgrade on a sock item",
        item: { status: "Upgrade" },
        errorFragment: 'status must be "Need" or "Owned" for sock items',
      },
      {
        name: "Need with ownedCount >= targetCount",
        item: { status: "Need", ownedCount: 5, targetCount: 5 },
        errorFragment: 'status must be "Owned" when ownedCount >= targetCount',
      },
      {
        name: "Owned with ownedCount < targetCount",
        item: { status: "Owned", ownedCount: 2, targetCount: 5 },
        errorFragment: 'status must be "Need" when ownedCount < targetCount',
      },
      {
        name: "missing ownedCount on a sock item",
        item: { ownedCount: undefined },
        errorFragment: "ownedCount must be an integer between 0 and 99",
      },
      {
        name: "float ownedCount",
        item: { ownedCount: 2.5 },
        errorFragment: "ownedCount must be an integer between 0 and 99",
      },
      {
        // targetCount 0 is invalid: deleting the item is how the user
        // expresses "none wanted".
        name: "targetCount 0",
        item: { targetCount: 0 },
        errorFragment: "targetCount must be an integer between 1 and 99",
      },
      {
        name: "float targetCount",
        item: { targetCount: 4.5 },
        errorFragment: "targetCount must be an integer between 1 and 99",
      },
    ];

    const violations: string[] = [];
    for (const { name, item, errorFragment } of cases) {
      const result = validateAppState(stateWith(item));
      if (result.ok) {
        violations.push(`${name}: expected rejection, got ok`);
        continue;
      }
      if (!result.error.includes(errorFragment)) {
        violations.push(
          `${name}: error "${result.error}" misses "${errorFragment}"`,
        );
      }
    }
    expect(violations, violations.join("\n")).toEqual([]);
  });

  it("freezes SOCK_QUANTITY_KEYS membership so new sock-scoped keys must be triaged into the matrices below (#136)", () => {
    // Issue #136: notesEdited joined as the fourth sock-scoped key without
    // the frozen matrices following, so a wave-1 spec pinned its stamp on a
    // non-sock fixture. Changing the set means extending every sweep here
    // that enumerates the keys.
    expect(SOCK_QUANTITY_KEYS).toEqual([
      "ownedCount",
      "targetCount",
      "targetEdited",
      "notesEdited",
    ]);
  });

  it("rejects quantity fields on non-sock items", () => {
    const regular: WardrobeItem = {
      id: "chinos-contract",
      title: "Navy Chinos",
      category: "Bottoms",
      garmentType: "chinos",
      colorName: "Navy",
      colorHex: "#1E2A3A",
      season: "Year-Round",
      status: "Need",
      notes: "",
    };
    const violations: string[] = [];
    for (const quantity of [
      { ownedCount: 2 },
      { targetCount: 5 },
      { targetEdited: true },
      { notesEdited: true },
    ] as const) {
      const baseState = createDefaultState("mid-cool");
      const result = validateAppState({
        ...baseState,
        seeded: true,
        items: [{ ...regular, ...quantity }],
      });
      if (result.ok) {
        violations.push(
          `${Object.keys(quantity).join(",")} on a non-sock item: expected rejection, got ok`,
        );
        continue;
      }
      const [field] = Object.keys(quantity);
      if (!result.error.includes(`${field} is only valid for sock items`)) {
        violations.push(
          `${field} on a non-sock item: error "${result.error}" misses the fragment`,
        );
      }
    }
    expect(violations, violations.join("\n")).toEqual([]);
  });

  it("preserves the quantity contract through store create, type changes, save, reload, and shopping export", () => {
    window.localStorage.clear();
    const { result, unmount } = renderHook(() => useWardrobeStore());
    try {
      act(() => {
        result.current.startEmpty(
          "mid-cool",
          DEFAULT_STARTER_ROUTINE,
          "balanced",
        );
      });
      expect(result.current.state.items).toHaveLength(0);

      // 1. Creating a crew-socks item initializes both counts and derives
      // Need/Owned from them (never "Upgrade"). The store normalizes even
      // when the caller omits the fields.
      act(() => {
        result.current.addItem({
          title: "Charcoal Crew Socks",
          category: "Accessories",
          garmentType: "crew-socks",
          colorName: "Charcoal",
          colorHex: "#363B40",
          season: "Year-Round",
          status: "Need",
          notes: "",
          ownedCount: 0,
          targetCount: 3,
        });
      });
      const created = result.current.state.items[0];
      expect(created).toMatchObject({
        garmentType: "crew-socks",
        ownedCount: 0,
        targetCount: 3,
        status: "Need",
      });
      const sockId = created?.id ?? "";

      // A count-less create still persists a validator-clean sock item —
      // and the store persisted it IMMEDIATELY (a later mutation must not
      // be able to rescue a missing save here).
      act(() => {
        result.current.addItem({
          title: "Navy Dress Socks",
          category: "Accessories",
          garmentType: "dress-socks",
          colorName: "Navy",
          colorHex: "#1E2A3A",
          season: "Year-Round",
          status: "Need",
          notes: "",
        });
      });
      const storedAfterCreate = loadAppState();
      expect(storedAfterCreate.storageError).toBeNull();
      expect(
        (storedAfterCreate.state?.items ?? []).find(
          (item) => item.garmentType === "dress-socks",
        ),
      ).toMatchObject({
        ownedCount: 0,
        targetCount: 1,
        status: "Need",
      });
      const omittedCreate = result.current.state.items[1];
      expect(omittedCreate).toMatchObject({
        garmentType: "dress-socks",
        ownedCount: 0,
        targetCount: 1,
        status: "Need",
      });

      // A Need sock exports through the shopping context without throwing.
      expect(() =>
        buildShoppingContextMarkdown(result.current.state),
      ).not.toThrow();

      // 2. Changing a non-sock into a sock initializes both counts too —
      // even when the patch omits them and the store owns the defaults.
      act(() => {
        result.current.addItem({
          title: "Navy Chinos",
          category: "Bottoms",
          garmentType: "chinos",
          colorName: "Navy",
          colorHex: "#1E2A3A",
          season: "Year-Round",
          status: "Need",
          notes: "",
        });
      });
      const chinosId = result.current.state.items[2]?.id ?? "";
      act(() => {
        result.current.updateItem(chinosId, {
          garmentType: "dress-socks",
          category: "Accessories",
          title: "Navy Dress Socks",
          // The patch omits every quantity field: the store owns the
          // count-less conversion defaults (0 owned / 1 target, Need).
        });
      });
      // The conversion itself persisted: read storage BEFORE any later
      // edit can rescue a missing save.
      const storedAfterConversion = loadAppState();
      expect(storedAfterConversion.storageError).toBeNull();
      expect(
        (storedAfterConversion.state?.items ?? []).find(
          (item) => item.id === chinosId,
        ),
      ).toMatchObject({
        garmentType: "dress-socks",
        ownedCount: 0,
        targetCount: 1,
        status: "Need",
      });
      expect(
        result.current.state.items.find((item) => item.id === chinosId),
      ).toMatchObject({
        garmentType: "dress-socks",
        ownedCount: 0,
        targetCount: 1,
        status: "Need",
      });

      // 3. Changing a sock into a non-sock removes every quantity key —
      // even when the patch omits the fields entirely, AND when the patch
      // carries explicit `undefined` values (the sheet's conversion
      // payload shape), which leave keys present-but-undefined. The crew
      // fixture first carries a user-edited target (targetEdited) so the
      // strip is proven for all three keys. Assert key absence on the
      // in-memory item (not just after serialization, which drops undefined
      // values and can mask a shallow-merge remnant).
      act(() => {
        result.current.setSockTarget(sockId, 4);
      });
      expect(
        result.current.state.items.find((item) => item.id === sockId),
      ).toMatchObject({ targetEdited: true });
      act(() => {
        result.current.updateItem(sockId, {
          garmentType: "jeans",
          category: "Bottoms",
          title: "Navy Jeans",
          status: "Need",
        });
      });
      const converted = result.current.state.items.find(
        (item) => item.id === sockId,
      );
      expect(converted).toMatchObject({ garmentType: "jeans" });
      expect("ownedCount" in (converted ?? {})).toBe(false);
      expect("targetCount" in (converted ?? {})).toBe(false);
      expect("targetEdited" in (converted ?? {})).toBe(false);

      // 3b. The sheet's conversion payload shape — explicit `undefined`
      // values — must strip the keys too: presence, not value, is what the
      // cleanup guard checks. Convert the second sock back into clothing
      // with explicit undefined fields.
      act(() => {
        result.current.updateItem(chinosId, {
          garmentType: "chinos",
          category: "Bottoms",
          title: "Navy Chinos",
          ownedCount: undefined,
          targetCount: undefined,
          targetEdited: undefined,
          status: "Need",
        });
      });
      const reverted = result.current.state.items.find(
        (item) => item.id === chinosId,
      );
      expect(reverted).toMatchObject({ garmentType: "chinos" });
      expect("ownedCount" in (reverted ?? {})).toBe(false);
      expect("targetCount" in (reverted ?? {})).toBe(false);
      expect("targetEdited" in (reverted ?? {})).toBe(false);

      // All mutation results persist, validate, and reload cleanly. The
      // stored value is read BEFORE the explicit save: the store itself
      // must have persisted each mutation (ADD_ITEM / UPDATE_ITEM request
      // saves via applyMutation), or the direct save would repair a missing
      // write and mask it.
      const storedBeforeDirectSave = loadAppState();
      expect(storedBeforeDirectSave.storageError).toBeNull();
      const storedItems = storedBeforeDirectSave.state?.items ?? [];
      expect(storedItems).toHaveLength(3);
      expect(storedItems[0]).toMatchObject({ garmentType: "jeans" });
      expect("ownedCount" in (storedItems[0] ?? {})).toBe(false);
      expect("targetCount" in (storedItems[0] ?? {})).toBe(false);
      // Item 2 is the twice-converted chinos: back to clothing with every
      // quantity key absent (the explicit-undefined strip persisted too).
      expect(storedItems[2]).toMatchObject({ garmentType: "chinos" });
      expect("ownedCount" in (storedItems[2] ?? {})).toBe(false);
      expect("targetCount" in (storedItems[2] ?? {})).toBe(false);
      expect("targetEdited" in (storedItems[2] ?? {})).toBe(false);

      const saveResult = saveAppState(result.current.state);
      expect(saveResult.ok).toBe(true);
      const reloaded = loadAppState();
      expect(reloaded.storageError).toBeNull();
      const reloadedItems = reloaded.state?.items ?? [];
      expect(reloadedItems).toHaveLength(3);
      expect(reloadedItems[0]).toMatchObject({ garmentType: "jeans" });
      expect("ownedCount" in (reloadedItems[0] ?? {})).toBe(false);
      expect("targetCount" in (reloadedItems[0] ?? {})).toBe(false);
      expect(reloadedItems[2]).toMatchObject({ garmentType: "chinos" });
      expect("ownedCount" in (reloadedItems[2] ?? {})).toBe(false);
      expect("targetCount" in (reloadedItems[2] ?? {})).toBe(false);
      expect("targetEdited" in (reloadedItems[2] ?? {})).toBe(false);
    } finally {
      unmount();
      window.localStorage.clear();
    }
  });

  it("stamps notes-edit provenance and honors it in sync trims (#109)", () => {
    window.localStorage.clear();
    const { result, unmount } = renderHook(() => useWardrobeStore());
    try {
      act(() => {
        result.current.startEmpty(
          "mid-cool",
          DEFAULT_STARTER_ROUTINE,
          "balanced",
        );
      });
      act(() => {
        result.current.addItem({
          title: "Charcoal Dress Socks",
          category: "Accessories",
          garmentType: "dress-socks",
          colorName: "Charcoal",
          colorHex: "#363B40",
          season: "Year-Round",
          status: "Need",
          notes: "",
          ownedCount: 0,
          targetCount: 5,
        });
      });
      const sockId = result.current.state.items[0]?.id ?? "";

      // A notes-only UPDATE_ITEM stamps notesEdited: true (mirroring the
      // colorEdited stamping), leaving counts and derived status intact.
      act(() => {
        result.current.updateItem(sockId, {
          notes: "Merino only, size L",
        });
      });
      const stamped = result.current.state.items.find(
        (item) => item.id === sockId,
      );
      expect(stamped).toMatchObject({
        notes: "Merino only, size L",
        notesEdited: true,
        ownedCount: 0,
        targetCount: 5,
        status: "Need",
      });
      expect(validateAppState(result.current.state).ok).toBe(true);

      // The stamped group survives a sync whose demand drops to zero —
      // user notes are user content, never trimmed.
      const neverRoutine: StarterRoutine = {
        coverage: {
          lounge: "never",
          everyday: "never",
          "smart-casual": "never",
          "business-casual": "never",
          formal: "never",
        },
        climate: "four-season",
      };
      act(() => {
        result.current.syncRoutine(neverRoutine);
      });
      const afterSync = result.current.state.items.find(
        (item) => item.id === sockId,
      );
      expect(afterSync?.notes).toBe("Merino only, size L");
      expect(afterSync?.ownedCount).toBe(0);

      // An identical notes value does not restamp (full-sheet saves of
      // unchanged notes stay provenance-free), and non-sock items never
      // carry the flag.
      act(() => {
        result.current.updateItem(sockId, { notes: "Merino only, size L" });
      });
      // Unchanged notes: no new stamp needed — the existing one persists
      // (flags are write-once), so re-assert rather than expect absence.
      expect(
        result.current.state.items.find((item) => item.id === sockId)
          ?.notesEdited,
      ).toBe(true);
    } finally {
      unmount();
      window.localStorage.clear();
    }
  });

  it("a genuine notes change on a non-sock item persists the notes but never a sock-scoped key (#136)", () => {
    // Issue #136: notesEdited stamps on every genuine notes change but is
    // sock-scoped — the normalizer strips it from non-sock items, so a
    // wave-1 pin on a clothing fixture was unsatisfiable.
    window.localStorage.clear();
    const { result, unmount } = renderHook(() => useWardrobeStore());
    try {
      act(() => {
        result.current.startEmpty(
          "mid-cool",
          DEFAULT_STARTER_ROUTINE,
          "balanced",
        );
      });
      act(() => {
        result.current.addItem({
          title: "Navy Chinos",
          category: "Bottoms",
          garmentType: "chinos",
          colorName: "Navy",
          colorHex: "#1E2A3A",
          season: "Year-Round",
          status: "Need",
          notes: "",
        });
      });
      const chinosId = result.current.state.items[0]?.id ?? "";
      act(() => {
        result.current.updateItem(chinosId, { notes: "Hemmed for 30in" });
      });
      const updated = result.current.state.items.find(
        (item) => item.id === chinosId,
      );
      expect(updated).toMatchObject({
        garmentType: "chinos",
        notes: "Hemmed for 30in",
      });
      const leakedKeys: string[] = [];
      for (const key of SOCK_QUANTITY_KEYS) {
        if (Object.hasOwn(updated ?? {}, key)) {
          leakedKeys.push(key);
        }
      }
      expect(
        leakedKeys,
        `sock keys persisted on a non-sock item: ${leakedKeys.join(", ")}`,
      ).toEqual([]);
      expect(validateAppState(result.current.state).ok).toBe(true);
    } finally {
      unmount();
      window.localStorage.clear();
    }
  });

  it("converting a sock that carries notesEdited strips the provenance key with the counts (#136)", () => {
    // Issue #136: notesEdited is the fourth SOCK_QUANTITY_KEYS member the
    // conversion strip above never swept — user notes survive a sock to
    // non-sock conversion, the provenance key does not.
    window.localStorage.clear();
    const { result, unmount } = renderHook(() => useWardrobeStore());
    try {
      act(() => {
        result.current.startEmpty(
          "mid-cool",
          DEFAULT_STARTER_ROUTINE,
          "balanced",
        );
      });
      act(() => {
        result.current.addItem({
          title: "Charcoal Crew Socks",
          category: "Accessories",
          garmentType: "crew-socks",
          colorName: "Charcoal",
          colorHex: "#363B40",
          season: "Year-Round",
          status: "Need",
          notes: "",
          ownedCount: 0,
          targetCount: 3,
        });
      });
      const sockId = result.current.state.items[0]?.id ?? "";
      act(() => {
        result.current.updateItem(sockId, { notes: "Merino only, size L" });
      });
      // Premise pin: the stamp must exist before the strip proves anything.
      expect(
        result.current.state.items.find((item) => item.id === sockId)
          ?.notesEdited,
      ).toBe(true);
      act(() => {
        result.current.updateItem(sockId, {
          garmentType: "jeans",
          category: "Bottoms",
          title: "Charcoal Jeans",
          status: "Need",
        });
      });
      const converted = result.current.state.items.find(
        (item) => item.id === sockId,
      );
      expect(converted).toMatchObject({
        garmentType: "jeans",
        notes: "Merino only, size L",
      });
      const leakedKeys: string[] = [];
      for (const key of SOCK_QUANTITY_KEYS) {
        if (Object.hasOwn(converted ?? {}, key)) {
          leakedKeys.push(key);
        }
      }
      expect(
        leakedKeys,
        `sock keys survived a sock to non-sock conversion: ${leakedKeys.join(", ")}`,
      ).toEqual([]);
      expect(validateAppState(result.current.state).ok).toBe(true);
    } finally {
      unmount();
      window.localStorage.clear();
    }
  });

  it("carries draft target/color/notes provenance in add-mode sock saves (#109)", () => {
    // The sheet's add-mode (and drafted-conversion) sock payload must mark
    // user-touched fields: a custom no-show target of 9 survives a
    // mostly-cold sync (zero no-show demand) instead of being retargeted
    // or trimmed as an untouched seed.
    const onSaveNew = vi.fn();
    render(
      createElement(ItemDetailSheet, {
        open: true,
        onOpenChange: () => {},
        item: null,
        activePalette: resolvePalette("mid-cool", "balanced"),
        onSaveNew,
        onUpdateItem: vi.fn(),
        onSetStatus: () => {},
        onAdjustSockOwned: () => {},
        onSetSockTarget: () => {},
        onDeleteItem: () => {},
      }),
    );

    // Select a sock silhouette in Create mode.
    fireEvent.change(screen.getByLabelText("Category"), {
      target: { value: "Accessories" },
    });
    fireEvent.click(screen.getByRole("button", { name: "No-Show Socks" }));
    fireEvent.change(screen.getByLabelText("Title"), {
      target: { value: "No-Show Socks" },
    });
    // User-touched target (draft path) and user-typed notes.
    fireEvent.change(screen.getByRole("textbox", { name: "Target pairs" }), {
      target: { value: "9" },
    });
    fireEvent.change(screen.getByLabelText("Notes"), {
      target: { value: "Silicone grip liners only" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add item" }));

    expect(onSaveNew).toHaveBeenCalledTimes(1);
    const payload = onSaveNew.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(payload.targetCount).toBe(9);
    expect(payload.targetEdited).toBe(true);
    expect(payload.notesEdited).toBe(true);
    // Untouched color stays provenance-free.
    expect("colorEdited" in payload).toBe(false);
    // Untouched defaults (no target/notes edits) stay unmarked — covered by
    // every other add-mode test that saves without touching these fields.
  });

  it("notes typed before a silhouette switch and conversion-carried notes keep notesEdited provenance (#109)", () => {
    const sheetProps = {
      onOpenChange: () => {},
      activePalette: resolvePalette("mid-cool", "balanced"),
      onSaveNew: vi.fn(),
      onUpdateItem: vi.fn(),
      onSetStatus: () => {},
      onAdjustSockOwned: () => {},
      onSetSockTarget: () => {},
      onDeleteItem: () => {},
    };

    // Add mode: the sheet opens on a NON-sock silhouette (Base Tops) — the
    // user types notes there, THEN switches to a sock. The typing is user
    // content regardless of the silhouette at typing time.
    const addRender = render(
      createElement(ItemDetailSheet, {
        open: true,
        item: null,
        ...sheetProps,
      }),
    );
    fireEvent.change(screen.getByLabelText("Title"), {
      target: { value: "Warm merino ankle socks" },
    });
    // Notes typed on the default (non-sock) silhouette.
    fireEvent.change(screen.getByLabelText("Notes"), {
      target: { value: "Typed before the switch" },
    });
    // NOW switch to a sock silhouette.
    fireEvent.change(screen.getByLabelText("Category"), {
      target: { value: "Accessories" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Crew Socks" }));
    fireEvent.click(screen.getByRole("button", { name: "Add item" }));
    expect(sheetProps.onSaveNew).toHaveBeenCalledTimes(1);
    const payload = sheetProps.onSaveNew.mock.calls[0]?.[0] as Record<
      string,
      unknown
    >;
    expect(payload.garmentType).toBe("crew-socks");
    expect(payload.notesEdited).toBe(true);
    expect(payload.notes).toBe("Typed before the switch");
    addRender.unmount();

    // Edit-mode conversion: a non-sock item that ALREADY carries notes
    // switches its silhouette to a sock without touching the notes text —
    // the carried notes stamp notesEdited (the reducer's change-comparison
    // alone would miss them).
    sheetProps.onUpdateItem.mockClear();
    const chinosWithNotes: WardrobeItem = {
      id: "conv-chinos-notes",
      title: "Navy Chinos",
      category: "Bottoms",
      garmentType: "chinos",
      colorName: "Navy",
      colorHex: "#1E2A3A",
      season: "Year-Round",
      status: "Need",
      notes: "Existing chinos note worth keeping",
    };
    const editRender = render(
      createElement(ItemDetailSheet, {
        open: true,
        item: chinosWithNotes,
        ...sheetProps,
      }),
    );
    fireEvent.change(screen.getByLabelText("Category"), {
      target: { value: "Accessories" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Crew Socks" }));
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect(sheetProps.onUpdateItem).toHaveBeenCalledTimes(1);
    const [, conversionPayload] = sheetProps.onUpdateItem.mock.calls[0] as [
      string,
      Record<string, unknown>,
    ];
    expect(conversionPayload.garmentType).toBe("crew-socks");
    expect(conversionPayload.notes).toBe("Existing chinos note worth keeping");
    expect(conversionPayload.notesEdited).toBe(true);
    editRender.unmount();

    // An edit-mode sock save WITHOUT any notes change or conversion carries
    // no fresh notesEdited from the sheet (the reducer stamps on actual
    // changes only).
    sheetProps.onUpdateItem.mockClear();
    const plainSock: WardrobeItem = {
      id: "plain-sock-edit",
      title: "Charcoal Crew Socks",
      category: "Accessories",
      garmentType: "crew-socks",
      colorName: "Charcoal",
      colorHex: "#363B40",
      season: "Year-Round",
      status: "Need",
      notes: "Seeded guidance note",
      ownedCount: 0,
      targetCount: 5,
    };
    const sockEditRender = render(
      createElement(ItemDetailSheet, {
        open: true,
        item: plainSock,
        ...sheetProps,
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect(sheetProps.onUpdateItem).toHaveBeenCalledTimes(1);
    const [, sockPayload] = sheetProps.onUpdateItem.mock.calls[0] as [
      string,
      Record<string, unknown>,
    ];
    expect("notesEdited" in sockPayload).toBe(false);
    sockEditRender.unmount();
  });

  it("save-and-sync keeps zero-owned draft provenance: edited target, edited color, and a drafted conversion (#109)", () => {
    // End-to-end: sheet payloads flow into the real store and survive a
    // zero-demand routine sync — the edited-target/color no-show group and
    // the drafted non-sock→sock conversion both stay, while an untouched
    // zero-owned control trims.
    const neverCold: StarterRoutine = {
      coverage: {
        lounge: "never",
        everyday: "never",
        "smart-casual": "never",
        "business-casual": "never",
        formal: "never",
      },
      climate: "four-season",
    };
    const { result, unmount } = renderHook(() => useWardrobeStore());
    const sheetBase = {
      onOpenChange: () => {},
      activePalette: resolvePalette("mid-cool", "balanced"),
      onSaveNew: vi.fn(),
      onUpdateItem: vi.fn(),
      onSetStatus: () => {},
      onAdjustSockOwned: () => {},
      onSetSockTarget: () => {},
      onDeleteItem: () => {},
    };
    try {
      act(() => {
        result.current.startEmpty(
          "mid-cool",
          DEFAULT_STARTER_ROUTINE,
          "balanced",
        );
      });

      // --- Add mode: edited target + picked swatch color + typed notes ---
      const addRender = render(
        createElement(ItemDetailSheet, {
          open: true,
          item: null,
          ...sheetBase,
        }),
      );
      fireEvent.change(screen.getByLabelText("Category"), {
        target: { value: "Accessories" },
      });
      fireEvent.click(screen.getByRole("button", { name: "No-Show Socks" }));
      fireEvent.change(screen.getByLabelText("Title"), {
        target: { value: "No-Show Socks" },
      });
      // Picking a swatch marks colorEdited (add-mode draft path). The
      // accessible name concatenates without a space ("NavySuggested" on
      // the lead swatch), so match by prefix.
      fireEvent.click(screen.getByRole("button", { name: /^Navy/ }));
      fireEvent.change(screen.getByRole("textbox", { name: "Target pairs" }), {
        target: { value: "9" },
      });
      fireEvent.change(screen.getByLabelText("Notes"), {
        target: { value: "Silicone grip liners only" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Add item" }));
      expect(sheetBase.onSaveNew).toHaveBeenCalledTimes(1);
      const addPayload = sheetBase.onSaveNew.mock.calls[0]?.[0] as Record<
        string,
        unknown
      >;
      expect(addPayload.targetEdited).toBe(true);
      expect(addPayload.colorEdited).toBe(true);
      expect(addPayload.notesEdited).toBe(true);
      addRender.unmount();

      // --- Untouched control: plain zero-owned no-show, no flags ---
      act(() => {
        result.current.addItem({
          title: "Plain No-Show Socks",
          category: "Accessories",
          garmentType: "no-show-socks",
          colorName: "Soft White",
          colorHex: "#F4F3EE",
          season: "Warm",
          status: "Need",
          notes: "",
          ownedCount: 0,
          targetCount: 4,
        });
      });
      const controlBefore = result.current.state.items.find(
        (item) => item.title === "Plain No-Show Socks",
      );
      expect(controlBefore).toBeDefined();

      // Apply the drafted save through the real store.
      act(() => {
        result.current.addItem(
          addPayload as Parameters<typeof result.current.addItem>[0],
        );
      });

      // --- Edit mode: drafted non-sock -> sock conversion with target 6 ---
      // addItem assigns the store's own id, so the sheet must edit the
      // STORE's item object, not a parallel fixture.
      const chinosInput: Omit<WardrobeItem, "id"> = {
        title: "Navy Chinos",
        category: "Bottoms",
        garmentType: "chinos",
        colorName: "Navy",
        colorHex: "#1E2A3A",
        season: "Year-Round",
        status: "Need",
        notes: "",
      };
      let chinosInStore: WardrobeItem | undefined;
      act(() => {
        chinosInStore = result.current.addItem(chinosInput);
      });
      if (chinosInStore === undefined) {
        throw new Error("missing chinos after add");
      }
      const editRender = render(
        createElement(ItemDetailSheet, {
          open: true,
          item: chinosInStore,
          ...sheetBase,
        }),
      );
      fireEvent.change(screen.getByLabelText("Category"), {
        target: { value: "Accessories" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Crew Socks" }));
      fireEvent.change(screen.getByRole("textbox", { name: "Target pairs" }), {
        target: { value: "6" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
      expect(sheetBase.onUpdateItem).toHaveBeenCalledTimes(1);
      const [updateId, updatePayload] = sheetBase.onUpdateItem.mock
        .calls[0] as [string, Record<string, unknown>];
      expect(updateId).toBe(chinosInStore.id);
      expect(updatePayload.garmentType).toBe("crew-socks");
      expect(updatePayload.targetCount).toBe(6);
      expect(updatePayload.targetEdited).toBe(true);
      editRender.unmount();

      act(() => {
        result.current.updateItem(
          updateId,
          updatePayload as Parameters<typeof result.current.updateItem>[1],
        );
      });

      // --- Sync: zero sock demand everywhere ---
      act(() => {
        result.current.syncRoutine(neverCold);
      });

      // The drafted no-show group survives with its user-owned numbers.
      const savedNoShow = result.current.state.items.find(
        (item) => item.title === "No-Show Socks",
      );
      expect(savedNoShow).toMatchObject({
        garmentType: "no-show-socks",
        colorName: "Navy",
        targetCount: 9,
        ownedCount: 0,
        notes: "Silicone grip liners only",
      });
      // The drafted conversion survives as a sock group with target 6.
      const converted = result.current.state.items.find(
        (item) => item.id === chinosInStore?.id,
      );
      expect(converted).toMatchObject({
        garmentType: "crew-socks",
        targetCount: 6,
        ownedCount: 0,
        targetEdited: true,
      });
      // Issue #207 (ADR 0007): every store-added group is user content by
      // id convention — the "untouched" control survives sync too. The
      // engine-seeded untouched-control trim stays pinned in
      // tests/sockSeeding.test.ts ("keeps targetEdited targets...").
      const controlAfter = result.current.state.items.find(
        (item) => item.title === "Plain No-Show Socks",
      );
      expect(controlAfter).toMatchObject({
        garmentType: "no-show-socks",
        ownedCount: 0,
        targetCount: 4,
      });
      expect(validateAppState(result.current.state).ok).toBe(true);
    } finally {
      unmount();
      window.localStorage.clear();
    }
  });

  it("decrements surplus owned pairs one at a time after a lowered target (#109)", () => {
    window.localStorage.clear();
    const { result, unmount } = renderHook(() => useWardrobeStore());
    try {
      act(() => {
        result.current.startEmpty(
          "mid-cool",
          DEFAULT_STARTER_ROUTINE,
          "balanced",
        );
      });
      act(() => {
        result.current.addItem({
          title: "Charcoal Crew Socks",
          category: "Accessories",
          garmentType: "crew-socks",
          colorName: "Charcoal",
          colorHex: "#363B40",
          season: "Year-Round",
          status: "Need",
          notes: "",
          ownedCount: 0,
          targetCount: 8,
        });
      });
      const sockId = result.current.state.items[0]?.id ?? "";
      for (let pair = 0; pair < 8; pair += 1) {
        act(() => {
          result.current.adjustSockOwned(sockId, 1);
        });
      }
      expect(result.current.state.items[0]).toMatchObject({
        ownedCount: 8,
        status: "Owned",
      });
      // The store persisted the increments themselves: closing the app
      // right after adding the final pair must not lose the adjustment, so
      // the stored value is read BEFORE the later target edit can rescue a
      // missing write.
      const storedAfterIncrements = loadAppState();
      expect(storedAfterIncrements.storageError).toBeNull();
      expect(
        (storedAfterIncrements.state?.items ?? []).find(
          (item) => item.id === sockId,
        ),
      ).toMatchObject({ ownedCount: 8, status: "Owned" });

      // Lowering the target keeps the surplus pairs; the next decrement
      // removes exactly one pair, not the whole surplus.
      act(() => {
        result.current.setSockTarget(sockId, 3);
      });
      expect(result.current.state.items[0]).toMatchObject({
        targetCount: 3,
        ownedCount: 8,
        status: "Owned",
      });
      act(() => {
        result.current.adjustSockOwned(sockId, -1);
      });
      expect(result.current.state.items[0]).toMatchObject({
        ownedCount: 7,
        status: "Owned",
      });
      act(() => {
        result.current.adjustSockOwned(sockId, 1);
      });
      // Incrementing above the retained surplus is capped at the surplus.
      expect(result.current.state.items[0]).toMatchObject({
        ownedCount: 7,
      });
    } finally {
      unmount();
      window.localStorage.clear();
    }
  });

  it("applies a target-only sock sync through the real store and persists the correction (#109)", () => {
    window.localStorage.clear();
    const { result, unmount } = renderHook(() => useWardrobeStore());
    try {
      act(() => {
        result.current.loadStarterCapsule(
          "mid-cool",
          DEFAULT_STARTER_ROUTINE,
          "balanced",
        );
      });
      // Issue #125 rename: casual-dress-socks seed per COLOR GROUP from
      // the wardrobe's bottoms — the default mid-cool closet plans
      // Charcoal(2) + Navy(2) + Stone(1), an even split of
      // computeSockDemand's 5-pair total (5 < 2 x 3 drops to the even path;
      // casual-dress sizes from everyday + smart) by bottom weights (earth
      // neutrals qualified the Stone chinos; the Charcoal jeans keeps
      // Charcoal under the name-first denim rule). The group pair total
      // still closes to the demand total; the correction seam below pins
      // the observed Charcoal primary group.
      const casualDemandTarget = computeSockDemand(DEFAULT_STARTER_ROUTINE)[
        "casual-dress-socks"
      ];
      const casualGroups = result.current.state.items.filter(
        (item) => item.garmentType === "casual-dress-socks",
      );
      expect(
        casualGroups.reduce((sum, item) => sum + (item.targetCount ?? 0), 0),
      ).toBe(casualDemandTarget);
      const casualItem = casualGroups.find(
        (item) => item.colorName === "Charcoal",
      );
      if (!casualItem) {
        throw new Error("missing seeded Charcoal casual-dress-socks group");
      }
      const casualPrimaryTarget = 2;
      expect(casualItem.targetCount).toBe(casualPrimaryTarget);

      // Simulate drifted targets (e.g. restored from an older backup): a
      // bare target patch carries no targetEdited stamp, so the engine still
      // owns the correction.
      act(() => {
        result.current.updateItem(casualItem.id, {
          targetCount: casualPrimaryTarget + 3,
        });
      });
      // Precondition: the drift actually landed and the resulting plan is
      // target-only — otherwise a no-op syncRoutine would pass vacuously.
      expect(
        result.current.state.items.find((item) => item.id === casualItem.id)
          ?.targetCount,
      ).toBe(casualPrimaryTarget + 3);
      const driftedPlan = planRoutineSync(
        result.current.state.items,
        "mid-cool",
        DEFAULT_STARTER_ROUTINE,
      );
      expect(driftedPlan.toAdd).toHaveLength(0);
      expect(driftedPlan.toRemoveIds).toHaveLength(0);
      expect(driftedPlan.sockTargetUpdates).toEqual([
        {
          id: casualItem.id,
          targetCount: casualPrimaryTarget,
          season: "Year-Round",
        },
      ]);

      act(() => {
        result.current.syncRoutine(DEFAULT_STARTER_ROUTINE);
      });
      const corrected = result.current.state.items.find(
        (item) => item.id === casualItem.id,
      );
      expect(corrected?.targetCount).toBe(casualPrimaryTarget);
      expect(corrected?.ownedCount).toBe(0);
      expect(corrected?.status).toBe("Need");

      // The store must have PERSISTED the correction itself: a sync that
      // updates in-memory state without requesting a save would be repaired
      // here by an explicit saveAppState, masking the missing write. Read
      // the stored value before any direct save.
      const storedAfterSync = loadAppState();
      expect(storedAfterSync.storageError).toBeNull();
      expect(
        storedAfterSync.state?.items.find((item) => item.id === casualItem.id)
          ?.targetCount,
      ).toBe(casualPrimaryTarget);

      // The correction survives a full save/reload round-trip.
      expect(saveAppState(result.current.state).ok).toBe(true);
      const reloaded = loadAppState();
      expect(reloaded.storageError).toBeNull();
      expect(
        reloaded.state?.items.find((item) => item.id === casualItem.id)
          ?.targetCount,
      ).toBe(casualPrimaryTarget);
    } finally {
      unmount();
      window.localStorage.clear();
    }
  });

  it("normalizes hostile quantity inputs at the mutation boundary and keeps reducer output validator-clean (#109)", () => {
    window.localStorage.clear();
    const { result, unmount } = renderHook(() => useWardrobeStore());
    const violations: string[] = [];

    function expectValidatorClean(label: string): void {
      const check = validateAppState(result.current.state);
      if (!check.ok) {
        violations.push(`${label}: ${check.error}`);
      }
    }

    try {
      act(() => {
        result.current.startEmpty(
          "mid-cool",
          DEFAULT_STARTER_ROUTINE,
          "balanced",
        );
      });

      // Hostile creates: non-finite counts fall back to the store defaults,
      // fractions truncate, bounds clamp to 0..99 owned / 1..99 target, and
      // status always derives from the counts — never the caller's
      // "Upgrade".
      const hostileCreates: readonly {
        readonly label: string;
        readonly ownedCount: number;
        readonly targetCount: number;
        readonly status: ItemStatus;
        readonly expected: Readonly<{
          ownedCount: number;
          targetCount: number;
          status: ItemStatus;
        }>;
      }[] = [
        {
          label: "non-finite counts",
          ownedCount: Number.NaN,
          targetCount: Number.NaN,
          status: "Upgrade",
          expected: { ownedCount: 0, targetCount: 1, status: "Need" },
        },
        {
          label: "fractional counts",
          ownedCount: 2.7,
          targetCount: 4.9,
          status: "Need",
          expected: { ownedCount: 2, targetCount: 4, status: "Need" },
        },
        {
          label: "out-of-bounds counts",
          ownedCount: 250,
          targetCount: 0,
          status: "Need",
          expected: { ownedCount: 99, targetCount: 1, status: "Owned" },
        },
        {
          label: "negative owned",
          ownedCount: -8,
          targetCount: 3,
          status: "Need",
          expected: { ownedCount: 0, targetCount: 3, status: "Need" },
        },
        {
          label: "Upgrade forced on create",
          ownedCount: 3,
          targetCount: 2,
          status: "Upgrade",
          expected: { ownedCount: 3, targetCount: 2, status: "Owned" },
        },
      ];

      const createdIds: string[] = [];
      for (const {
        label,
        ownedCount,
        targetCount,
        status,
        expected,
      } of hostileCreates) {
        act(() => {
          result.current.addItem({
            title: `Hostile Crew Socks ${label}`,
            category: "Accessories",
            garmentType: "crew-socks",
            colorName: "Charcoal",
            colorHex: "#363B40",
            season: "Year-Round",
            status,
            notes: "",
            ownedCount,
            targetCount,
          });
        });
        expectValidatorClean(`create: ${label}`);
        const created = result.current.state.items.find(
          (item) => item.title === `Hostile Crew Socks ${label}`,
        );
        if (created === undefined) {
          violations.push(`create: ${label} item missing after add`);
          continue;
        }
        createdIds.push(created.id);
        if (
          created.ownedCount !== expected.ownedCount ||
          created.targetCount !== expected.targetCount ||
          created.status !== expected.status
        ) {
          violations.push(
            `create: ${label} expected ${JSON.stringify(expected)}, got ${JSON.stringify(
              {
                ownedCount: created.ownedCount,
                targetCount: created.targetCount,
                status: created.status,
              },
            )}`,
          );
        }
        if ("targetEdited" in created) {
          violations.push(`create: ${label} stamped targetEdited`);
        }
      }

      // A non-sock create carrying quantity keys strips all four at the
      // mutation boundary (key absence, not undefined).
      act(() => {
        result.current.addItem({
          title: "Navy Chinos",
          category: "Bottoms",
          garmentType: "chinos",
          colorName: "Navy",
          colorHex: "#1E2A3A",
          season: "Year-Round",
          status: "Need",
          notes: "",
          ownedCount: 2,
          targetCount: 9,
          targetEdited: true,
          notesEdited: true,
        });
      });
      expectValidatorClean("create: non-sock with quantity keys");
      const chinos = result.current.state.items.find(
        (item) => item.title === "Navy Chinos",
      );
      if (chinos === undefined) {
        throw new Error("missing chinos after add");
      }
      for (const key of [
        "ownedCount",
        "targetCount",
        "targetEdited",
        "notesEdited",
      ]) {
        if (key in chinos) {
          violations.push(`create: non-sock kept the ${key} key`);
        }
      }

      // Hostile update patches on the 0/1 sock: a forced "Upgrade" status
      // never sticks (status re-derives from the counts) and a non-finite
      // owned patch falls back to 0.
      const nonFiniteId = createdIds[0] ?? "";
      act(() => {
        result.current.updateItem(nonFiniteId, { status: "Upgrade" });
      });
      expectValidatorClean("patch: forced Upgrade status");
      act(() => {
        result.current.updateItem(nonFiniteId, {
          ownedCount: Number.POSITIVE_INFINITY,
        });
      });
      expectValidatorClean("patch: infinite ownedCount");
      const patched = result.current.state.items.find(
        (item) => item.id === nonFiniteId,
      );
      if (
        patched?.ownedCount !== 0 ||
        patched?.targetCount !== 1 ||
        patched?.status !== "Need"
      ) {
        violations.push(
          `patch: expected 0/1 Need after hostile patches, got ${JSON.stringify(
            {
              ownedCount: patched?.ownedCount,
              targetCount: patched?.targetCount,
              status: patched?.status,
            },
          )}`,
        );
      }

      // SET_ITEM_STATUS routes through the normalizer too: a forced Upgrade
      // on a sock group re-derives Need from the counts instead of sticking.
      act(() => {
        result.current.setItemStatus(nonFiniteId, "Upgrade");
      });
      expectValidatorClean("status dispatch: forced Upgrade on sock group");
      const statusDispatched = result.current.state.items.find(
        (item) => item.id === nonFiniteId,
      );
      if (statusDispatched?.status !== "Need") {
        violations.push(
          `status dispatch: expected count-derived Need, got ${String(statusDispatched?.status)}`,
        );
      }

      // Hostile pair adjustments on the 2/4 sock: non-finite and
      // sub-integer deltas are no-ops; fractional deltas truncate the
      // resulting sum (2 + 1.8 -> 3, then 3 - 0.5 -> 2).
      const fractionalId = createdIds[1] ?? "";
      const adjustCases: readonly {
        readonly label: string;
        readonly delta: number;
        readonly expectedOwned: number;
      }[] = [
        { label: "NaN delta", delta: Number.NaN, expectedOwned: 2 },
        { label: "sub-integer delta", delta: 0.9, expectedOwned: 2 },
        {
          label: "infinite delta",
          delta: Number.POSITIVE_INFINITY,
          expectedOwned: 2,
        },
        { label: "fractional increment", delta: 1.8, expectedOwned: 3 },
        // The delta truncates BEFORE applying (trunc(-0.5) = 0), so a
        // fractional decrement that truncates to zero is a no-op rather
        // than removing an extra pair.
        { label: "fractional decrement", delta: -0.5, expectedOwned: 3 },
      ];
      for (const { label, delta, expectedOwned } of adjustCases) {
        act(() => {
          result.current.adjustSockOwned(fractionalId, delta);
        });
        expectValidatorClean(`adjust: ${label}`);
        const adjusted = result.current.state.items.find(
          (item) => item.id === fractionalId,
        );
        if (adjusted?.ownedCount !== expectedOwned) {
          violations.push(
            `adjust: ${label} expected owned ${expectedOwned}, got ${adjusted?.ownedCount}`,
          );
        }
      }

      // Wrong-id dispatches must not touch anything: a non-sock id never
      // gains quantity keys and an unknown id is a full no-op. The wardrobe
      // is SERIALIZED before the dispatches — holding the state object
      // reference would compare a hypothetical in-place mutation against
      // itself and pass vacuously.
      const stateBeforeWrongIds = JSON.stringify(result.current.state);
      act(() => {
        result.current.adjustSockOwned(chinos.id, 3);
        result.current.setSockTarget(chinos.id, 5);
        result.current.adjustSockOwned("missing-item-id", 1);
        result.current.setSockTarget("missing-item-id", 5);
      });
      expectValidatorClean("adjust/target: wrong ids");
      if (JSON.stringify(result.current.state) !== stateBeforeWrongIds) {
        violations.push("wrong-id dispatch mutated the wardrobe state");
      }
      const chinosAfter = result.current.state.items.find(
        (item) => item.id === chinos.id,
      );
      if (chinosAfter !== undefined) {
        for (const key of ["ownedCount", "targetCount", "targetEdited"]) {
          if (key in chinosAfter) {
            violations.push(
              `wrong-id dispatch injected ${key} onto a non-sock item`,
            );
          }
        }
      }
      const sockAfterWrongIds = result.current.state.items.find(
        (item) => item.id === fractionalId,
      );
      if (
        sockAfterWrongIds?.ownedCount !== 3 ||
        sockAfterWrongIds?.targetCount !== 4
      ) {
        violations.push("wrong-id dispatches mutated the sock group counts");
      }

      // Hostile targets on the 2/4 sock: NaN is a no-op (targetEdited stays
      // unstamped), 0.9 truncates then clamps up to 1, 120 clamps to 99 —
      // with the status re-deriving from the counts each time.
      act(() => {
        result.current.setSockTarget(fractionalId, Number.NaN);
      });
      expectValidatorClean("target: NaN");
      let subject = result.current.state.items.find(
        (item) => item.id === fractionalId,
      );
      if (subject === undefined) {
        throw new Error("missing fractional sock group");
      }
      if (subject.targetCount !== 4 || "targetEdited" in subject) {
        violations.push(
          "target: NaN mutated the target or stamped targetEdited",
        );
      }
      act(() => {
        result.current.setSockTarget(fractionalId, 0.9);
      });
      expectValidatorClean("target: 0.9");
      subject = result.current.state.items.find(
        (item) => item.id === fractionalId,
      );
      if (
        subject?.targetCount !== 1 ||
        subject?.targetEdited !== true ||
        subject?.status !== "Owned"
      ) {
        violations.push(
          "target: 0.9 expected target 1 with targetEdited and Owned status",
        );
      }
      act(() => {
        result.current.setSockTarget(fractionalId, 120);
      });
      expectValidatorClean("target: 120");
      subject = result.current.state.items.find(
        (item) => item.id === fractionalId,
      );
      if (subject?.targetCount !== 99 || subject?.status !== "Need") {
        violations.push("target: 120 expected target 99 with Need status");
      }

      expect(violations, violations.join("\n")).toEqual([]);

      // The store must have persisted each mutation itself: read the stored
      // value BEFORE the explicit save — a reducer that updates memory but
      // skips the persistence request would be repaired by the direct save
      // and pass vacuously.
      const storedBeforeDirectSave = loadAppState();
      expect(storedBeforeDirectSave.storageError).toBeNull();
      expect(
        (storedBeforeDirectSave.state?.items ?? []).find(
          (item) => item.id === fractionalId,
        ),
      ).toMatchObject({
        ownedCount: 3,
        targetCount: 99,
        status: "Need",
        targetEdited: true,
      });

      // The fully normalized state persists and reloads validator-clean.
      expect(saveAppState(result.current.state).ok).toBe(true);
      const reloaded = loadAppState();
      expect(reloaded.storageError).toBeNull();
      expect(
        (reloaded.state?.items ?? []).find((item) => item.id === fractionalId),
      ).toMatchObject({
        // ownedCount 3: the fractional-decrement no-op left the surplus pair
        // untouched (delta truncation happens before the sum).
        ownedCount: 3,
        targetCount: 99,
        status: "Need",
        targetEdited: true,
      });
      const reloadedChinos = (reloaded.state?.items ?? []).find(
        (item) => item.id === chinos.id,
      );
      // The chinos must survive the wrong-id dispatches (the pre/post
      // full-state compare above already pins it; this re-asserts it across
      // the persistence boundary instead of masking a deletion with `{}`).
      expect(reloadedChinos).toBeDefined();
      expect("ownedCount" in (reloadedChinos ?? {})).toBe(false);
      expect("targetCount" in (reloadedChinos ?? {})).toBe(false);
      expect("targetEdited" in (reloadedChinos ?? {})).toBe(false);
    } finally {
      unmount();
      window.localStorage.clear();
    }
  });

  it("strips recorded stand-in provenance when a provenanced non-sock converts to a sock at the mutation boundary (#228)", () => {
    window.localStorage.clear();
    const { result, unmount } = renderHook(() => useWardrobeStore());

    try {
      act(() => {
        result.current.startEmpty(
          "light-cool",
          DEFAULT_STARTER_ROUTINE,
          "balanced",
        );
      });

      // An accepted stand-in (the sheet's Easier-to-find tap) records
      // colorFallbackFrom alongside colorEdited.
      let chinosId = "";
      act(() => {
        chinosId = result.current.addItem({
          title: "Stone Chinos",
          category: "Bottoms",
          garmentType: "chinos",
          colorName: "Stone",
          colorHex: "#B9B8B2",
          season: "Year-Round",
          status: "Need",
          notes: "",
          colorEdited: true,
          colorFallbackFrom: "Taupe",
        }).id;
      });

      // Hostile direct patch: flip garmentType to a sock without touching
      // colorFallbackFrom. UPDATE_ITEM spreads the stored item before
      // normalizeSockContract, so the normalizer must strip the field
      // (key absence, quantity-contract mold) or the persisted state fails
      // the v13 validator on the next load.
      act(() => {
        result.current.updateItem(chinosId, {
          garmentType: "dress-socks",
          category: "Accessories",
          ownedCount: 0,
          targetCount: 1,
        });
      });

      const subject = result.current.state.items.find(
        (item) => item.id === chinosId,
      );
      expect(subject?.garmentType).toBe("dress-socks");
      expect("colorFallbackFrom" in (subject ?? {})).toBe(false);
      expect(validateAppState(result.current.state).ok).toBe(true);

      // Direct sock creates carrying the field hit the same boundary.
      let sockId = "";
      act(() => {
        sockId = result.current.addItem({
          title: "Taupe Dress Socks",
          category: "Accessories",
          garmentType: "dress-socks",
          colorName: "Taupe",
          colorHex: "#83766B",
          season: "Year-Round",
          status: "Need",
          notes: "",
          ownedCount: 0,
          targetCount: 2,
          colorFallbackFrom: "Taupe",
        }).id;
      });
      const directSock = result.current.state.items.find(
        (item) => item.id === sockId,
      );
      expect(directSock).toBeDefined();
      expect("colorFallbackFrom" in (directSock ?? {})).toBe(false);

      // End-to-end: the saved sock reloads without the field and the
      // wardrobe loads successfully.
      expect(saveAppState(result.current.state).ok).toBe(true);
      const reloaded = loadAppState();
      expect(reloaded.storageError).toBeNull();
      const reloadedSock = (reloaded.state?.items ?? []).find(
        (item) => item.id === chinosId,
      );
      expect(reloadedSock).toBeDefined();
      expect("colorFallbackFrom" in (reloadedSock ?? {})).toBe(false);
    } finally {
      unmount();
      window.localStorage.clear();
    }
  });
});

describe("sock seeding data invariants (#109)", () => {
  it("keeps isUntouchedSockGroup seeded-id-gated: user-added groups are never untouched (#207)", () => {
    // ADR 0007: creating a group is user input, so untouched now ALSO
    // requires a seeded id — a custom-id group with zero edits must never
    // qualify, no matter how pristine it looks.
    const seeded = buildSeededCloset("mid-cool");
    const dressGroup = seeded.find(
      (item) => item.garmentType === "dress-socks",
    );
    expect(dressGroup).toBeDefined();
    if (!dressGroup) return;
    expect(isUntouchedSockGroup(dressGroup)).toBe(true);

    const customTwin: WardrobeItem = {
      ...dressGroup,
      id: "custom-dress-socks-charcoal",
    };
    expect(isUntouchedSockGroup(customTwin)).toBe(false);

    // The other untouched gates stay intact: each edit flag independently
    // disqualifies a seeded zero-owned group.
    for (const override of [
      { status: "Owned" as const, ownedCount: 2, targetCount: 2 },
      { targetEdited: true },
      { colorEdited: true },
      { notesEdited: true },
    ]) {
      expect(isUntouchedSockGroup({ ...dressGroup, ...override })).toBe(false);
    }
  });

  it("seeds per-type-contiguous sock color groups from the default routine, in SOCK_GARMENT_TYPES order", () => {
    const capsule = buildSeededCloset("mid-cool");
    const socks = capsule
      .filter((item) => isSockGarmentType(item.garmentType))
      .map((item) => item);

    // Issue #125 rename: sock groups are planned per COLOR GROUP from the
    // wardrobe's actual bottoms (planSockGroups), so the seeded count is
    // bottom-color-dependent — dress-socks seeds up to 2 trouser-derived
    // groups (the narrowed trousers-only band), casual-dress-socks up to 3,
    // while no-show/boot/crew stay singletons. The default mid-cool closet
    // observes 7 groups: casual-dress sizes from everyday + smart (5 pairs,
    // an even split Charcoal 2 / Navy 2 / Stone 1 since 5 < 2 x 3), while
    // the 2 cold lounge days join everyday in the cushioned Crew Socks
    // group (6 pairs). Pinned as observed.
    expect(
      socks.map(
        (item) => `${item.garmentType}:${item.colorName}:${item.targetCount}`,
      ),
    ).toEqual([
      "dress-socks:Charcoal:2",
      "casual-dress-socks:Charcoal:2",
      "casual-dress-socks:Navy:2",
      "casual-dress-socks:Stone:1",
      "crew-socks:Charcoal:6",
      "no-show-socks:Soft White:6",
      "boot-socks:Charcoal:3",
    ]);

    // Per-type contiguity in SOCK_GARMENT_TYPES order.
    const typeSequence: string[] = [];
    for (const item of socks) {
      if (typeSequence[typeSequence.length - 1] !== item.garmentType) {
        typeSequence.push(item.garmentType);
      }
    }
    expect(typeSequence).toEqual([...SOCK_GARMENT_TYPES]);

    // Primary-before-secondary ordering within a type: pair target desc,
    // then color name ascending (orderedGroups).
    const byType = new Map<string, WardrobeItem[]>();
    for (const item of socks) {
      const bucket = byType.get(item.garmentType) ?? [];
      bucket.push(item);
      byType.set(item.garmentType, bucket);
    }
    const orderViolations: string[] = [];
    for (const [garmentType, groups] of byType) {
      for (let index = 1; index < groups.length; index += 1) {
        const previous = groups[index - 1];
        const current = groups[index];
        if (!previous || !current) {
          continue;
        }
        const previousTarget = previous.targetCount ?? 0;
        const currentTarget = current.targetCount ?? 0;
        if (
          currentTarget > previousTarget ||
          (currentTarget === previousTarget &&
            current.colorName.localeCompare(previous.colorName) < 0)
        ) {
          orderViolations.push(
            `${garmentType}: ${previous.colorName}(${previous.targetCount}) before ${current.colorName}(${current.targetCount})`,
          );
        }
      }
    }
    expect(orderViolations, orderViolations.join("\n")).toEqual([]);
  });

  it("keeps every sock type's demand gate consistent with its published dress tiers (#125)", () => {
    // Gate<->tier consistency sweep: BASE_GARMENT_DRESS_TIERS is the
    // published contract for which routine tiers each sock stack serves —
    // a routine activating ONLY out-of-tier tiers must seed zero pairs,
    // while activating a single in-tier tier must seed pairs whenever the
    // climate permits that tier's term (crew's lounge term is cold-only;
    // no-show liners are warm-only; boot wool is cold-only).
    const violations: string[] = [];
    const isCold = (climate: Climate) => climate !== "mostly-warm";
    const isWarm = (climate: Climate) => climate !== "mostly-cold";
    const climatePermitsTier = (
      sockType: (typeof SOCK_GARMENT_TYPES)[number],
      tier: DressTier,
      climate: Climate,
    ): boolean => {
      if (sockType === "crew-socks" && tier === "lounge") {
        return isCold(climate);
      }
      if (sockType === "no-show-socks") {
        return isWarm(climate);
      }
      if (sockType === "boot-socks") {
        return isCold(climate);
      }
      return true;
    };
    const neverCoverage = (): RoutineCoverage => ({
      lounge: "never",
      everyday: "never",
      "smart-casual": "never",
      "business-casual": "never",
      formal: "never",
    });

    for (const climate of CLIMATES) {
      for (const sockType of SOCK_GARMENT_TYPES) {
        const gateTiers = new Set<DressTier>(
          getGarmentDressTiers(sockType, "menswear"),
        );

        // Out-of-tier-only load (every non-gate tier at maximum coverage)
        // must yield zero demand in every climate.
        const outOfTierCoverage = neverCoverage();
        for (const tier of DRESS_TIERS) {
          if (!gateTiers.has(tier)) {
            outOfTierCoverage[tier] = "2-weeks";
          }
        }
        const outOfTierDemand = computeSockDemand({
          coverage: outOfTierCoverage,
          climate,
        })[sockType];
        if (outOfTierDemand !== 0) {
          violations.push(
            `${sockType} on ${climate}: demand ${outOfTierDemand} under an out-of-tier-only routine`,
          );
        }

        // Each in-tier tier alone must yield demand when the climate
        // permits its term, and zero when the climate blocks it.
        for (const tier of gateTiers) {
          const inTierCoverage = neverCoverage();
          inTierCoverage[tier] = "1-2-days";
          const inTierDemand = computeSockDemand({
            coverage: inTierCoverage,
            climate,
          })[sockType];
          if (climatePermitsTier(sockType, tier, climate)) {
            if (inTierDemand <= 0) {
              violations.push(
                `${sockType} on ${climate}: in-tier "${tier}" yields demand ${inTierDemand}`,
              );
            }
          } else if (inTierDemand !== 0) {
            violations.push(
              `${sockType} on ${climate}: climate-blocked "${tier}" yields demand ${inTierDemand}`,
            );
          }
        }
      }
    }
    expect(violations, violations.join("\n")).toEqual([]);
  });

  it("keeps every seeded sock item's title and notes free of hex tokens across all palettes", () => {
    const violations: string[] = [];
    for (const paletteId of PALETTE_IDS) {
      const capsule = buildSeededCloset(paletteId);
      for (const item of capsule) {
        if (!isSockGarmentType(item.garmentType)) {
          continue;
        }
        const hexPattern = /#[0-9A-Fa-f]{6}/;
        if (hexPattern.test(item.title)) {
          violations.push(
            `${paletteId} ${item.garmentType} title: ${item.title}`,
          );
        }
        if (hexPattern.test(item.notes)) {
          violations.push(
            `${paletteId} ${item.garmentType} notes: ${item.notes}`,
          );
        }
        if (item.colorName && hexPattern.test(item.colorName)) {
          violations.push(
            `${paletteId} ${item.garmentType} colorName: ${item.colorName}`,
          );
        }
      }
    }
    expect(violations, violations.join("\n")).toEqual([]);
  });

  it("derives every seeded sock group color from the wardrobe's bottoms across palettes and representative routines (#109 follow-up)", () => {
    const representativeRoutines: readonly {
      label: string;
      routine: StarterRoutine;
    }[] = [
      { label: "default", routine: DEFAULT_STARTER_ROUTINE },
      {
        label: "casual WFH (no dress band)",
        routine: {
          coverage: {
            lounge: "1-2-days",
            everyday: "3-5-days",
            "smart-casual": "1-2-days",
            "business-casual": "never",
            formal: "never",
          },
          climate: "four-season",
        },
      },
      {
        label: "office (both bands)",
        routine: {
          coverage: {
            lounge: "1-2-days",
            everyday: "3-5-days",
            "smart-casual": "1-2-days",
            "business-casual": "3-5-days",
            formal: "never",
          },
          climate: "four-season",
        },
      },
      {
        label: "formal-only dress (zero bottoms fallback)",
        routine: {
          coverage: {
            lounge: "1-2-days",
            everyday: "never",
            "smart-casual": "never",
            "business-casual": "never",
            formal: "1-2-days",
          },
          climate: "four-season",
        },
      },
    ];

    const violations: string[] = [];
    // Independent literal pin (issue #78 posture): the per-type cap map below
    // assumes casual-dress legitimately reaches three color groups while
    // dress stays at two and crew/no-show/boot remain singletons — a drift
    // would let extra groups through while this sweep's demand-sum check
    // still passes.
    const EXPECTED_MAX_GROUPS_BY_TYPE: Record<string, number> = {
      "dress-socks": 2,
      "casual-dress-socks": 3,
      "crew-socks": 1,
      "no-show-socks": 1,
      "boot-socks": 1,
    };
    for (const sockType of SOCK_GARMENT_TYPES) {
      if (
        SOCK_MAX_GROUPS_BY_TYPE[sockType] !==
        EXPECTED_MAX_GROUPS_BY_TYPE[sockType]
      ) {
        violations.push(
          `SOCK_MAX_GROUPS_BY_TYPE[${sockType}] drifted to ${SOCK_MAX_GROUPS_BY_TYPE[sockType]}; the cap pin assumes the literal ${EXPECTED_MAX_GROUPS_BY_TYPE[sockType]}`,
        );
      }
    }
    // Mirrors resolveSockColor's final fallback: the first "light"-value
    // catalog swatch in palette order (used when no preferred name is
    // resident — e.g. Cream on mid-warm).
    const catalogValueByLowerName = new Map(
      SWATCH_CATALOG_LIST.map((entry) => [
        entry.name.toLowerCase(),
        entry.value,
      ]),
    );
    const lightestSwatchName = (palette: (typeof PALETTES)[number]): string => {
      const lightSwatch = palette.swatches.find(
        (swatch) =>
          catalogValueByLowerName.get(swatch.name.toLowerCase()) === "light",
      );
      return lightSwatch?.name ?? "";
    };

    for (const palette of PALETTES) {
      const residentNames = new Set(
        palette.swatches.map((swatch) => swatch.name),
      );
      const navyResident = residentNames.has("Navy");
      const leatherFallbackName =
        SOCK_FALLBACK_COLOR_BY_LEATHER_TONE[
          palette.characteristics.leatherTone
        ];
      const lightestName = lightestSwatchName(palette);

      for (const { label, routine } of representativeRoutines) {
        const context = `${palette.id} ${label}`;
        const capsule = buildSeededCloset(palette.id, routine);
        const sockGroups = capsule.filter((item) =>
          isSockGarmentType(item.garmentType),
        );
        const demand = computeSockDemand(routine);

        // Structure: demand-bearing types seed groups; dress/crew cap at two
        // color groups; no-show/boot stay singletons; per-type pair totals
        // close to computeSockDemand; per-type order is target desc then
        // name asc.
        const groupsByType = new Map<string, WardrobeItem[]>();
        for (const group of sockGroups) {
          const bucket = groupsByType.get(group.garmentType) ?? [];
          bucket.push(group);
          groupsByType.set(group.garmentType, bucket);
        }
        for (const sockType of SOCK_GARMENT_TYPES) {
          const groups = groupsByType.get(sockType) ?? [];
          if (demand[sockType] === 0) {
            if (groups.length > 0) {
              violations.push(
                `${context}: ${sockType} seeded ${groups.length} groups at zero demand`,
              );
            }
            continue;
          }
          if (groups.length === 0) {
            violations.push(
              `${context}: ${sockType} demand ${demand[sockType]} seeded no groups`,
            );
            continue;
          }
          const expectedGroupCount =
            sockType === "no-show-socks" ||
            sockType === "boot-socks" ||
            sockType === "crew-socks"
              ? 1
              : undefined;
          if (
            expectedGroupCount !== undefined &&
            groups.length !== expectedGroupCount
          ) {
            violations.push(
              `${context}: ${sockType} seeded ${groups.length} groups, expected ${expectedGroupCount}`,
            );
          }
          if (
            expectedGroupCount === undefined &&
            groups.length > SOCK_MAX_GROUPS_BY_TYPE[sockType]
          ) {
            violations.push(
              `${context}: ${sockType} seeded ${groups.length} groups, max ${SOCK_MAX_GROUPS_BY_TYPE[sockType]}`,
            );
          }
          const pairTotal = groups.reduce(
            (sum, group) => sum + (group.targetCount ?? 0),
            0,
          );
          if (pairTotal !== demand[sockType]) {
            violations.push(
              `${context}: ${sockType} pair total ${pairTotal} !== demand ${demand[sockType]}`,
            );
          }
          for (let index = 1; index < groups.length; index += 1) {
            const previous = groups[index - 1];
            const current = groups[index];
            if (!previous || !current) {
              continue;
            }
            const previousTarget = previous.targetCount ?? 0;
            const currentTarget = current.targetCount ?? 0;
            if (
              currentTarget > previousTarget ||
              (currentTarget === previousTarget &&
                current.colorName.localeCompare(previous.colorName) < 0)
            ) {
              violations.push(
                `${context}: ${sockType} out of order — ${previous.colorName}(${previous.targetCount}) before ${current.colorName}(${current.targetCount})`,
              );
            }
          }
        }

        // Dress closure: with qualifying trousers present, group colors MUST
        // be bottom-derived (the leatherTone/static/lightest fallbacks are
        // accepted ONLY at zero qualifying bottoms — a regression swapping a
        // bottom-derived color for a resident fallback otherwise passes).
        const dressBottomColors = new Set(
          capsule
            .filter(
              (item) =>
                (SOCK_BOTTOM_TYPES_BY_BAND.dress as readonly string[]).includes(
                  item.garmentType,
                ) && SOCK_NEUTRAL_FAMILY_NAMES.has(item.colorName),
            )
            .map((item) => item.colorName),
        );
        const dressPrefs = SOCK_COLOR_PREFERENCE_BY_TYPE["dress-socks"];
        for (const group of groupsByType.get("dress-socks") ?? []) {
          const colorName = group.colorName;
          if (dressBottomColors.has(colorName)) {
            continue;
          }
          if (dressBottomColors.size > 0) {
            violations.push(
              `${context}: dress-socks group color "${colorName}" is not bottom-derived despite ${dressBottomColors.size} qualifying trouser colors`,
            );
            continue;
          }
          // Zero qualifying trousers: the fallback chain is PRECEDENCE-
          // checked, not just membership — when the palette's leather-tone
          // color is resident, the group MUST use it; otherwise the first
          // resident static preference leads and the lightest swatch only
          // applies when no earlier fallback exists (a planner skipping the
          // preference list to the lightest swatch is drift).
          const firstResidentDressPref = (dressPrefs as readonly string[]).find(
            (name) => residentNames.has(name),
          );
          if (dressBottomColors.size === 0) {
            if (
              residentNames.has(leatherFallbackName) &&
              colorName !== leatherFallbackName
            ) {
              violations.push(
                `${context}: dress-socks fallback color "${colorName}" skips the resident leather-tone lead "${leatherFallbackName}"`,
              );
              continue;
            }
            if (
              colorName === leatherFallbackName &&
              residentNames.has(colorName)
            ) {
              continue;
            }
            if (
              firstResidentDressPref !== undefined &&
              colorName !== firstResidentDressPref
            ) {
              violations.push(
                `${context}: dress-socks fallback color "${colorName}" skips the resident static preference lead "${firstResidentDressPref}"`,
              );
              continue;
            }
          }
          if (
            (dressPrefs as readonly string[]).includes(colorName) &&
            residentNames.has(colorName)
          ) {
            continue;
          }
          if (colorName === lightestName) {
            continue;
          }
          violations.push(
            `${context}: dress-socks group color "${colorName}" derives from no trouser neutral, leatherTone fallback, static preference, or lightest fallback`,
          );
        }

        // Casual-dress closure: group colors equal qualifying casual-band
        // bottom colors — any casual-band bottom whose wash is a sock-neutral
        // family name, including Charcoal/Chocolate Brown/Espresso jeans
        // washes, which keep their own color under the name-first denim
        // rule — the denim mapping ("Navy" for non-family washes), a
        // resident static preference, or the lightest fallback. A
        // NON-family jeans wash color with a resident Navy swatch is the
        // drift the denim mapping exists to prevent.
        const jeansColors = new Set(
          capsule
            .filter((item) => item.garmentType === "jeans")
            .map((item) => item.colorName),
        );
        // The casual-dress qualifying set is derived BOTTOM BY BOTTOM with
        // the full denim rule — qualifying washes keep their own color; a
        // non-family jeans wash maps to Navy only when Navy is resident,
        // otherwise it keeps the wash; a non-family NON-jeans bottom
        // (Burgundy chinos) never qualifies at all (its weight is
        // absorbed). A blanket "any casual bottom ⇒ its own name" oracle
        // would accept a Burgundy group displacing real neutrals.
        const casualQualifyingColors = new Set(
          capsule.flatMap((item) => {
            if (
              !(SOCK_BOTTOM_TYPES_BY_BAND.casual as readonly string[]).includes(
                item.garmentType,
              )
            ) {
              return [];
            }
            if (SOCK_NEUTRAL_FAMILY_NAMES.has(item.colorName)) {
              return [item.colorName];
            }
            // Denim rule: a non-family jeans wash maps to Navy when Navy is
            // resident; WITHOUT Navy the planner retains the wash as the
            // group's representative color — still bottom-derived, so it
            // counts as qualifying (a static fallback must not displace it).
            return item.garmentType === "jeans"
              ? [navyResident ? SOCK_DENIM_SOCK_COLOR : item.colorName]
              : [];
          }),
        );
        const casualDressPrefs =
          SOCK_COLOR_PREFERENCE_BY_TYPE["casual-dress-socks"];
        // Casual-dress fallback order at zero qualifying bottoms: the first
        // resident static preference leads, and the lightest swatch only
        // applies when NO static preference is resident — membership alone
        // would accept a planner that skips the preference list.
        const firstResidentCasualPref = (
          casualDressPrefs as readonly string[]
        ).find((name) => residentNames.has(name));
        for (const group of groupsByType.get("casual-dress-socks") ?? []) {
          const colorName = group.colorName;
          // Bottom-derived first: qualifying colors (including denim-mapped
          // Navy when jeans exist and Navy is resident), and a non-family
          // jeans wash kept as representative when Navy is ABSENT (the
          // mapped group keeps the wash — still bottom-derived through the
          // mapping).
          if (casualQualifyingColors.has(colorName)) {
            continue;
          }
          if (jeansColors.has(colorName) && !navyResident) {
            continue;
          }
          // Static-preference and lightest fallbacks are accepted ONLY at
          // zero qualifying bottoms — a resident fallback must not displace
          // bottom-derived colors. With Navy resident, a non-family jeans
          // wash keeping its own color is exactly the drift the denim
          // mapping exists to prevent.
          if (casualQualifyingColors.size > 0) {
            violations.push(
              `${context}: casual-dress-socks group color "${colorName}" is not bottom-derived despite ${casualQualifyingColors.size} qualifying casual colors`,
            );
            continue;
          }
          if (jeansColors.has(colorName) && !navyResident) {
            continue;
          }
          if (
            firstResidentCasualPref !== undefined &&
            colorName !== firstResidentCasualPref
          ) {
            violations.push(
              `${context}: casual-dress-socks fallback color "${colorName}" skips the resident static preference lead "${firstResidentCasualPref}"`,
            );
            continue;
          }
          if (
            (casualDressPrefs as readonly string[]).includes(colorName) &&
            residentNames.has(colorName)
          ) {
            continue;
          }
          if (colorName === lightestName) {
            continue;
          }
          if (
            jeansColors.has(colorName) &&
            navyResident &&
            !SOCK_NEUTRAL_FAMILY_NAMES.has(colorName) &&
            colorName !== SOCK_DENIM_SOCK_COLOR
          ) {
            violations.push(
              `${context}: casual-dress-socks group color "${colorName}" is a jeans wash despite a resident Navy swatch (denim mapping violated)`,
            );
            continue;
          }
          violations.push(
            `${context}: casual-dress-socks group color "${colorName}" derives from no casual-band neutral, denim mapping, static preference, or lightest fallback`,
          );
        }
      }
    }
    expect(violations, violations.join("\n")).toEqual([]);
  });

  it("keeps summarizeStarterCapsule totals and byCategory free of sock pair demand (literal pre-#109 pins)", () => {
    const personas: readonly {
      label: string;
      routine: StarterRoutine;
      total: number;
      accessories: number;
    }[] = [
      {
        label: "DEFAULT_STARTER_ROUTINE menswear",
        routine: DEFAULT_STARTER_ROUTINE,
        total: 35,
        accessories: 3,
      },
      {
        label: "warm WFH-heavy menswear",
        routine: {
          coverage: {
            lounge: "1-2-days",
            everyday: "3-5-days",
            "smart-casual": "1-2-days",
            "business-casual": "never",
            formal: "never",
          },
          climate: "mostly-warm",
        },
        total: 24,
        accessories: 3,
      },
    ];

    const violations: string[] = [];
    for (const { label, routine, total, accessories } of personas) {
      // The summary is computed from the schedule demand tables only; sock
      // demand lives in computeSockDemand, so totals are unchanged from the
      // pre-#109 literals even though buildSeededCloset appends the sock
      // pair groups on top of the clothing capsule.
      const summary = summarizeStarterCapsule(routine, "menswear");
      if (summary.total !== total) {
        violations.push(
          `${label} total: expected ${total}, got ${summary.total}`,
        );
      }
      if (summary.byCategory.Accessories !== accessories) {
        violations.push(
          `${label} Accessories: expected ${accessories}, got ${summary.byCategory.Accessories}`,
        );
      }

      // The seeded closet adds the sock groups on top of the summary total.
      const capsule = buildSeededCloset("mid-cool", routine);
      const sockGroups = capsule.filter((item) =>
        isSockGarmentType(item.garmentType),
      );
      if (sockGroups.length === 0) {
        violations.push(`${label}: expected at least one seeded sock group`);
      }
      if (capsule.length !== summary.total + sockGroups.length) {
        violations.push(
          `${label} capsule length: expected ${summary.total} + ${sockGroups.length} sock groups, got ${capsule.length}`,
        );
      }
    }
    expect(violations, violations.join("\n")).toEqual([]);
  });

  it("requires bottom-derived sock colors while qualifying bottoms exist; accepts the static fallback only without them (#109 follow-up)", () => {
    const palette = resolvePalette("mid-cool");
    // Minimal seeded-bottom builder: category/track fields are irrelevant to
    // the band filter, which keys off garmentType only. Hexes come from the
    // CATALOG (not the active palette — mid-cool has no Taupe swatch, and a
    // shared placeholder hex would merge two shades into one bucket).
    const bottomSeedItem = (
      garmentType: WardrobeItem["garmentType"],
      colorName: string,
    ): WardrobeItem => ({
      id: `bottom-${garmentType}-${colorName}`,
      title: `${colorName} item`,
      category: "Bottoms",
      garmentType,
      colorName,
      colorHex:
        SWATCH_CATALOG_LIST.find((swatch) => swatch.name === colorName)?.hex ??
        "#1E2A3A",
      season: "Year-Round",
      status: "Need",
      notes: "",
    });
    const routineWith = (
      coverage: Partial<StarterRoutine["coverage"]>,
      climate: StarterRoutine["climate"],
    ): StarterRoutine => ({
      coverage: {
        lounge: "never",
        everyday: "never",
        "smart-casual": "never",
        "business-casual": "never",
        formal: "never",
        ...coverage,
      },
      climate,
    });
    // Qualifying bottoms whose colors are NOT the static preference lead
    // (Charcoal): a planner that ignores bottoms and picks a resident static
    // preference would pass the sweep above — this literal case pins that
    // bottom-derived colors win while bottoms qualify.
    const routine = routineWith({ everyday: "3-5-days" }, "four-season");
    const casualDressGroups = planSockGroups({
      routine,
      items: [
        bottomSeedItem("chinos", "Taupe"),
        bottomSeedItem("jeans", "Navy"),
      ],
      palette,
    }).filter((group) => group.garmentType === "casual-dress-socks");
    // Bottom-derived colors (Taupe chinos + Navy jeans) win over the
    // resident static preference lead (Charcoal); ordering is targetCount
    // desc (even 2/2 split of the 4-pair demand, name tie-break).
    expect(casualDressGroups.map((group) => group.colorName)).toEqual([
      "Navy",
      "Taupe",
    ]);
    expect(casualDressGroups.map((group) => group.targetCount)).toEqual([2, 2]);

    // Zero qualifying bottoms: the static preference lead (Charcoal, resident
    // on mid-cool) is the accepted fallback.
    const fallbackGroups = planSockGroups({
      routine,
      items: [bottomSeedItem("chinos", "Burgundy")],
      palette,
    }).filter((group) => group.garmentType === "casual-dress-socks");
    expect(fallbackGroups.map((group) => group.colorName)).toEqual([
      "Charcoal",
    ]);
    expect(fallbackGroups.map((group) => group.targetCount)).toEqual([4]);

    // Dress band mirrors the same precedence and is TROUSERS-ONLY (narrowed
    // band): qualifying trousers (Taupe + Navy, no Charcoal) yield
    // bottom-derived groups, not the resident Charcoal preference or the
    // Dark Brown leather fallback; Taupe CHINOS never mint a dress group —
    // they belong to the casual band's casual-dress groups. Zero qualifying
    // dress bottoms fall back to the leather tone.
    const dressRoutine = routineWith(
      { "business-casual": "1-2-days" },
      "four-season",
    );
    const dressGroups = planSockGroups({
      routine: dressRoutine,
      items: [
        bottomSeedItem("chinos", "Taupe"),
        bottomSeedItem("trousers", "Navy"),
      ],
      palette,
    }).filter((group) => group.garmentType === "dress-socks");
    expect(dressGroups.map((group) => group.colorName)).toEqual(["Navy"]);
    expect(dressGroups.map((group) => group.targetCount)).toEqual([3]);

    const dressFallbackGroups = planSockGroups({
      routine: dressRoutine,
      items: [bottomSeedItem("trousers", "Burgundy")],
      palette,
    }).filter((group) => group.garmentType === "dress-socks");
    expect(dressFallbackGroups.map((group) => group.colorName)).toEqual([
      "Dark Brown",
    ]);
    expect(dressFallbackGroups.map((group) => group.targetCount)).toEqual([3]);
  });
});
