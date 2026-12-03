import { describe, expect, it } from "vitest";
import { buildShoppingContextMarkdown } from "@/lib/shoppingContext";
import {
  type AppState,
  SCHEMA_VERSION,
  type WardrobeItem,
} from "@/types/wardrobe";

function makeItem(overrides: Partial<WardrobeItem> = {}): WardrobeItem {
  return {
    id: "item-1",
    title: "Midnight Navy Chinos",
    category: "Bottoms",
    garmentType: "chinos",
    colorName: "Midnight Navy",
    colorHex: "#1E2A38",
    season: "Year-Round",
    status: "Need",
    notes: "Tapered cotton twill",
    ...overrides,
  };
}

function makeState(overrides: Partial<AppState> = {}): AppState {
  return {
    schemaVersion: SCHEMA_VERSION,
    seeded: true,
    items: [],
    profile: {
      activePaletteId: "mid-cool",
      sizingNotes: "Tops: M, Pants: 32x30",
      sockRules: "Charcoal or navy crew socks",
      customRules: "Natural fibers only",
    },
    ...overrides,
  };
}

describe("buildShoppingContextMarkdown", () => {
  it("includes active palette guidance, sizing/rules, and Need/Upgrade items while excluding Owned", () => {
    const state = makeState({
      items: [
        makeItem({
          id: "need-1",
          title: "Soft White OCBD",
          category: "Base Tops",
          garmentType: "ocbd",
          colorName: "Soft White",
          colorHex: "#F4F3EE",
          season: "Year-Round",
          status: "Need",
          notes: "Heavyweight oxford cloth",
        }),
        makeItem({
          id: "upgrade-1",
          title: "Charcoal Sweater",
          category: "Layers & Outerwear",
          garmentType: "sweater",
          colorName: "Charcoal",
          colorHex: "#363B40",
          season: "Cold",
          status: "Upgrade",
          notes: "",
        }),
        makeItem({
          id: "owned-1",
          title: "Dark Indigo Jeans",
          category: "Bottoms",
          garmentType: "jeans",
          colorName: "Dark Indigo",
          colorHex: "#243447",
          season: "Year-Round",
          status: "Owned",
          notes: "Already have",
        }),
      ],
    });

    const md = buildShoppingContextMarkdown(state);

    expect(md).toContain("Classic Cool");
    expect(md).toContain("Anchors:");
    expect(md).toContain("Tops & Layers:");
    expect(md).toContain("Accents:");
    expect(md).toContain("Avoid:");

    expect(md).toContain("## Sizing & Rules");
    expect(md).toContain("Tops: M, Pants: 32x30");
    expect(md).toContain("Charcoal or navy crew socks");
    expect(md).toContain("Natural fibers only");

    expect(md).toContain("### Need (1)");
    expect(md).toContain(
      "**Soft White OCBD** (Base Tops) — Soft White · Year-Round — Heavyweight oxford cloth",
    );

    expect(md).toContain("### Upgrade (1)");
    expect(md).toContain(
      "**Charcoal Sweater** (Layers & Outerwear) — Charcoal · Cold",
    );
    expect(md).not.toContain(
      "**Charcoal Sweater** (Layers & Outerwear) — Charcoal · Cold —",
    );
    expect(md).not.toMatch(/#[0-9A-Fa-f]{6}/);

    expect(md).not.toContain("Dark Indigo Jeans");
    expect(md).not.toContain("Already have");
  });

  it("omits empty rule fields and omits Sizing & Rules section when all rules are blank", () => {
    const partialRulesMd = buildShoppingContextMarkdown(
      makeState({
        profile: {
          activePaletteId: "mid-warm",
          sizingNotes: "  Shoes: 10.5 D  ",
          sockRules: "   ",
          customRules: "",
        },
      }),
    );

    expect(partialRulesMd).toContain("Warm Earth");
    expect(partialRulesMd).toContain("## Sizing & Rules");
    expect(partialRulesMd).toContain("**Sizing:** Shoes: 10.5 D");
    expect(partialRulesMd).not.toContain("**Socks:**");
    expect(partialRulesMd).not.toContain("**Custom Rules:**");

    const noRulesMd = buildShoppingContextMarkdown(
      makeState({
        profile: {
          activePaletteId: "deep-cool",
          sizingNotes: "",
          sockRules: " \n ",
          customRules: "",
        },
      }),
    );

    expect(noRulesMd).toContain("Deep Cool");
    expect(noRulesMd).not.toContain("## Sizing & Rules");
  });

  it("handles empty Need and Upgrade item lists cleanly", () => {
    const emptyBothMd = buildShoppingContextMarkdown(
      makeState({
        items: [
          makeItem({
            id: "owned-only",
            title: "Owned Sneakers",
            status: "Owned",
          }),
        ],
      }),
    );

    expect(emptyBothMd).toContain("## Shopping List");
    expect(emptyBothMd).toContain("No items currently marked Need or Upgrade.");
    expect(emptyBothMd).not.toContain("### Need");
    expect(emptyBothMd).not.toContain("### Upgrade");

    const needOnlyMd = buildShoppingContextMarkdown(
      makeState({
        items: [makeItem({ id: "need-only", status: "Need" })],
      }),
    );
    expect(needOnlyMd).toContain("### Need (1)");
    expect(needOnlyMd).not.toContain("### Upgrade");

    const upgradeOnlyMd = buildShoppingContextMarkdown(
      makeState({
        items: [makeItem({ id: "upgrade-only", status: "Upgrade" })],
      }),
    );
    expect(upgradeOnlyMd).not.toContain("### Need");
    expect(upgradeOnlyMd).toContain("### Upgrade (1)");
  });

  it("respects colorAppetite when exporting active palette accents and hides hex codes", () => {
    const deepWarmMinimalMd = buildShoppingContextMarkdown(
      makeState({
        profile: {
          activePaletteId: "deep-warm",
          colorAppetite: "minimal",
          sizingNotes: "",
          sockRules: "",
          customRules: "",
        },
        items: [
          makeItem({
            id: "dw-1",
            title: "Espresso Trousers",
            category: "Bottoms",
            garmentType: "trousers",
            colorName: "Espresso",
            colorHex: "#3B261D",
            status: "Need",
            notes: "",
          }),
        ],
      }),
    );

    expect(deepWarmMinimalMd).toContain("Deep Warm");
    expect(deepWarmMinimalMd).toContain("Espresso, Camel");
    expect(deepWarmMinimalMd).toContain("Ivory, Warm Gray");
    expect(deepWarmMinimalMd).toContain("- **Accents:** Burgundy\n");
    expect(deepWarmMinimalMd).toContain("Stark Optic White");
    expect(deepWarmMinimalMd).not.toMatch(/#[0-9A-Fa-f]{6}/);

    const deepWarmRichMd = buildShoppingContextMarkdown(
      makeState({
        profile: {
          activePaletteId: "deep-warm",
          colorAppetite: "rich",
          sizingNotes: "",
          sockRules: "",
          customRules: "",
        },
      }),
    );
    expect(deepWarmRichMd).toContain(
      "- **Accents:** Burgundy, Deep Teal, Amber\n",
    );
  });
});
