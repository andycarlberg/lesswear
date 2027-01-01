import { describe, expect, it, vi } from "vitest";
import { SOCK_NOTE_BY_TYPE } from "@/data/sockSeedingTables";
import { SWATCH_CATALOG } from "@/data/swatchCatalog";
import { getCategorySize, isSizableCategory } from "@/lib/categorySizing";
import { buildSeededCloset, resolvePalette } from "@/lib/seeding";
import {
  buildItemShoppingContextMarkdown,
  buildShoppingContextMarkdown,
} from "@/lib/shoppingContext";
import * as shoppingGuide from "@/lib/shoppingGuide";
import { exportStateJson } from "@/lib/storage";
import {
  type AppState,
  GARMENT_LABEL_BY_TYPE,
  type ReferenceProfile,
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
      customRules: "Natural fibers only",
    },
    ...overrides,
  };
}

describe("buildShoppingContextMarkdown", () => {
  it("includes active palette guidance, sizing/rules, and Need/Upgrade items while excluding Owned", () => {
    const state = makeState({
      profile: {
        ...makeState().profile,
        // Migrated v7 sock notes must stay out of the shopping copy too.
        legacySockNotes: "Archived charcoal wool crew preference",
      },
      items: [
        makeItem({
          id: "need-1",
          title: "Soft White Button-Down Shirt",
          category: "Base Tops",
          garmentType: "button-down",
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
    expect(md).not.toContain("**Socks:**");
    expect(md).not.toContain("Archived charcoal wool crew preference");
    expect(md).toContain("Natural fibers only");

    expect(md).toContain("### Need (1)");
    expect(md).toContain(
      "**Soft White Button-Down Shirt** (Base Tops) — Soft White · Year-Round — Classic basketweave Oxford cloth (OCBD) or crisp cotton poplin button-down with a soft collar roll; works tucked or untucked. · Notes: Heavyweight oxford cloth",
    );

    expect(md).toContain("### Upgrade (1)");
    expect(md).toContain(
      "**Charcoal Sweater** (Layers & Outerwear) — Charcoal · Cold — Fine 12-gauge extra-fine merino wool; warm without bulk over tees or collared shirts. Crewneck is the most versatile default, or choose a V-neck or quarter-zip by preference.",
    );
    expect(md).not.toContain(
      "**Charcoal Sweater** (Layers & Outerwear) — Charcoal · Cold — Fine 12-gauge extra-fine merino wool; warm without bulk over tees or collared shirts. Crewneck is the most versatile default, or choose a V-neck or quarter-zip by preference. · Notes:",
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
          customRules: "",
        },
      }),
    );

    expect(partialRulesMd).toContain("Warm Earth");
    expect(partialRulesMd).toContain("## Sizing & Rules");
    expect(partialRulesMd).toContain("**Sizing:** Shoes: 10.5 D");
    expect(partialRulesMd).not.toContain("**Socks:**");
    expect(partialRulesMd).not.toContain("**Personal Style Rules:**");

    const noRulesMd = buildShoppingContextMarkdown(
      makeState({
        profile: {
          activePaletteId: "deep-cool",
          sizingNotes: "",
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

  it("surfaces wardrobe track, climate, and active wear mix in a Wardrobe Profile section", () => {
    const md = buildShoppingContextMarkdown(
      makeState({
        profile: {
          activePaletteId: "mid-cool",
          wardrobeTrack: "womenswear",
          starterRoutine: {
            coverage: {
              lounge: "1-2-days",
              everyday: "3-5-days",
              "smart-casual": "1-2-days",
              "business-casual": "rarely",
              formal: "never",
            },
            climate: "mostly-cold",
          },
          sizingNotes: "",
          customRules: "",
        },
      }),
    );

    // The profile block opens the export so a human or AI agent reads the
    // department/sizing frame before any palette or item copy.
    const profileIdx = md.indexOf("## Wardrobe Profile");
    const paletteIdx = md.indexOf("## Active Palette:");
    expect(profileIdx).toBeGreaterThan(-1);
    expect(paletteIdx).toBeGreaterThan(profileIdx);
    expect(md).toContain("- **Wardrobe Track:** Womenswear");
    expect(md).toContain("- **Climate:** Mostly Cold");
    expect(md).toContain(
      "- **Wear Mix:** Lounge 1–2 days · Everyday 3–5 days · Smart Casual 1–2 days · Business Casual Rarely",
    );
    expect(md).not.toContain("Formal");

    // No starterRoutine: only the track line renders (with the default
    // track, matching the guide copy resolution).
    const defaultMd = buildShoppingContextMarkdown(makeState());
    expect(defaultMd).toContain("- **Wardrobe Track:** Menswear");
    expect(defaultMd).not.toContain("- **Climate:**");
    expect(defaultMd).not.toContain("- **Wear Mix:**");

    // All-never routine: Climate stays, Wear Mix omits cleanly.
    const allNeverMd = buildShoppingContextMarkdown(
      makeState({
        profile: {
          activePaletteId: "mid-cool",
          starterRoutine: {
            coverage: {
              lounge: "never",
              everyday: "never",
              "smart-casual": "never",
              "business-casual": "never",
              formal: "never",
            },
            climate: "four-season",
          },
          sizingNotes: "",
          customRules: "",
        },
      }),
    );
    expect(allNeverMd).toContain("- **Climate:** Four-Season");
    expect(allNeverMd).not.toContain("- **Wear Mix:**");
  });

  it("respects colorAppetite when exporting active palette accents and hides hex codes", () => {
    const deepWarmMinimalMd = buildShoppingContextMarkdown(
      makeState({
        profile: {
          activePaletteId: "deep-warm",
          colorAppetite: "minimal",
          sizingNotes: "",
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
    expect(deepWarmMinimalMd).toContain("- **Avoid:** Icy Pastels, Neons");
    expect(deepWarmMinimalMd).toContain(
      "- **Use with Care:** Stark Optic White (prefer ivory/matte Oxford)",
    );
    expect(deepWarmMinimalMd).not.toMatch(/#[0-9A-Fa-f]{6}/);

    const deepWarmRichMd = buildShoppingContextMarkdown(
      makeState({
        profile: {
          activePaletteId: "deep-warm",
          colorAppetite: "rich",
          sizingNotes: "",
          customRules: "",
        },
      }),
    );
    expect(deepWarmRichMd).toContain("- **Accents:** Burgundy, Rust, Amber\n");

    const deepWarmRichWomenswearMd = buildShoppingContextMarkdown(
      makeState({
        profile: {
          activePaletteId: "deep-warm",
          wardrobeTrack: "womenswear",
          colorAppetite: "rich",
          sizingNotes: "",
          customRules: "",
        },
      }),
    );
    expect(deepWarmRichWomenswearMd).toContain(
      "- **Accents:** Burgundy, Deep Teal, Rust\n",
    );
  });

  it("surfaces metal tone and leather tone under Active Palette and keeps hex codes out", () => {
    const md = buildShoppingContextMarkdown(
      makeState({
        profile: {
          activePaletteId: "mid-cool",
          sizingNotes: "",
          customRules: "",
        },
      }),
    );
    const avoidIdx = md.indexOf("- **Avoid:**");
    const useWithCareIdx = md.indexOf("- **Use with Care:**");
    const metalIdx = md.indexOf("- **Metal Tone:** Silver & White Gold");
    const leatherIdx = md.indexOf("- **Leather Tone:** Dark Brown");
    const rackIdx = md.indexOf("### Rack-Match Guide");
    // Strict Markdown parsers want a blank line before an ATX heading.
    expect(md).toContain(
      "- **Leather Tone:** Dark Brown\n\n### Rack-Match Guide",
    );
    expect(avoidIdx).toBeGreaterThan(-1);
    expect(useWithCareIdx).toBeGreaterThan(avoidIdx);
    expect(metalIdx).toBeGreaterThan(useWithCareIdx);
    expect(leatherIdx).toBeGreaterThan(metalIdx);
    expect(rackIdx).toBeGreaterThan(leatherIdx);

    // Temperature drives metal guidance; mid-warm leatherTone is dark-brown.
    const warmMd = buildShoppingContextMarkdown(
      makeState({
        profile: {
          activePaletteId: "mid-warm",
          sizingNotes: "",
          customRules: "",
        },
      }),
    );
    expect(warmMd).toContain("- **Metal Tone:** Gold & Brass");
    expect(warmMd).toContain("- **Leather Tone:** Dark Brown");

    expect(md).not.toMatch(/#[0-9A-Fa-f]{6}/);
    expect(warmMd).not.toMatch(/#[0-9A-Fa-f]{6}/);
  });

  it("omits Use with Care for crisp-cool in the full export while preserving Avoid and zero hex codes", () => {
    const crispCoolMd = buildShoppingContextMarkdown(
      makeState({
        profile: {
          activePaletteId: "crisp-cool",
          sizingNotes: "",
          customRules: "",
        },
      }),
    );

    expect(crispCoolMd).toContain("Crisp Cool");
    expect(crispCoolMd).toContain(
      "- **Avoid:** Muddy Browns, Washed-Out Pastels",
    );
    expect(crispCoolMd).not.toContain("- **Use with Care:**");
    expect(crispCoolMd).not.toContain("Use with Care");
    expect(crispCoolMd).not.toMatch(/#[0-9A-Fa-f]{6}/);
  });

  it("emits populated categorySizes in SIZABLE_CATEGORIES order alongside rules and hides hex codes", () => {
    const md = buildShoppingContextMarkdown(
      makeState({
        profile: {
          activePaletteId: "mid-cool",
          categorySizes: {
            Shoes: "  10.5D · EU 43.5  ",
            Bottoms: '32×30, L · 11" rise',
            "Layers & Outerwear": "   ",
            "Base Tops": 'L · 22.5" pit-to-pit',
          },
          sizingNotes: "Athletic thighs, mid-rise",
          customRules: "Natural fibers only",
          // Migrated v7 sock notes must stay out of the shopping copy too.
          legacySockNotes: "Archived sheer hosiery rotation",
        },
        items: [
          makeItem({
            id: "need-size-1",
            title: "Navy Trousers",
            colorHex: "#1E2A38",
            status: "Need",
          }),
        ],
      }),
    );

    expect(md).toContain("## Sizing & Rules");
    expect(md).toContain('- **Base Tops Size:** L · 22.5" pit-to-pit');
    expect(md).toContain('- **Bottoms Size:** 32×30, L · 11" rise');
    expect(md).not.toContain("**Layers & Outerwear Size:**");
    expect(md).toContain("- **Shoes Size:** 10.5D · EU 43.5");
    expect(md).toContain("- **Sizing:** Athletic thighs, mid-rise");
    expect(md).not.toContain("**Socks:**");
    expect(md).not.toContain("Archived sheer hosiery rotation");
    expect(md).toContain("- **Personal Style Rules:** Natural fibers only");

    const baseTopsIdx = md.indexOf("- **Base Tops Size:**");
    const bottomsIdx = md.indexOf("- **Bottoms Size:**");
    const shoesIdx = md.indexOf("- **Shoes Size:**");
    expect(baseTopsIdx).toBeGreaterThan(-1);
    expect(bottomsIdx).toBeGreaterThan(baseTopsIdx);
    expect(shoesIdx).toBeGreaterThan(bottomsIdx);

    const fullMd = buildShoppingContextMarkdown(
      makeState({
        profile: {
          activePaletteId: "mid-cool",
          categorySizes: {
            "Base Tops": "L",
            Bottoms: "32x30",
            "Layers & Outerwear": "42R",
            Shoes: "10.5D",
          },
          sizingNotes: "Standard fit",
          customRules: "No logos",
        },
      }),
    );
    const fullBaseIdx = fullMd.indexOf("- **Base Tops Size:** L");
    const fullBottomsIdx = fullMd.indexOf("- **Bottoms Size:** 32x30");
    const fullLayersIdx = fullMd.indexOf("- **Layers & Outerwear Size:** 42R");
    const fullShoesIdx = fullMd.indexOf("- **Shoes Size:** 10.5D");
    expect(fullBaseIdx).toBeGreaterThan(-1);
    expect(fullBottomsIdx).toBeGreaterThan(fullBaseIdx);
    expect(fullLayersIdx).toBeGreaterThan(fullBottomsIdx);
    expect(fullShoesIdx).toBeGreaterThan(fullLayersIdx);
    expect(md).not.toMatch(/#[0-9A-Fa-f]{6}/);
    expect(fullMd).not.toMatch(/#[0-9A-Fa-f]{6}/);
  });

  it("includes Sizing & Rules when only categorySizes has populated entries and omits it when all are blank", () => {
    const onlyCategorySizesMd = buildShoppingContextMarkdown(
      makeState({
        profile: {
          activePaletteId: "mid-cool",
          categorySizes: {
            "Base Tops": "L",
            Bottoms: "   ",
          },
          sizingNotes: "  ",
          customRules: "\n",
        },
      }),
    );

    expect(onlyCategorySizesMd).toContain("## Sizing & Rules");
    expect(onlyCategorySizesMd).toContain("- **Base Tops Size:** L");
    expect(onlyCategorySizesMd).not.toContain("**Bottoms Size:**");
    expect(onlyCategorySizesMd).not.toContain("**Sizing:**");
    expect(onlyCategorySizesMd).not.toContain("**Socks:**");
    expect(onlyCategorySizesMd).not.toContain("**Personal Style Rules:**");

    const allBlankMd = buildShoppingContextMarkdown(
      makeState({
        profile: {
          activePaletteId: "mid-cool",
          categorySizes: {
            "Base Tops": "",
            Bottoms: "   ",
            "Layers & Outerwear": "\t",
            Shoes: " \n ",
          },
          sizingNotes: "",
          customRules: "",
        },
      }),
    );

    expect(allBlankMd).not.toContain("## Sizing & Rules");
  });

  it("passes paletteVibrancy and paletteHarmony to resolvePalette and renders non-default mood labels without hex codes", () => {
    const defaultExplicitMd = buildShoppingContextMarkdown(
      makeState({
        profile: {
          activePaletteId: "mid-cool",
          colorAppetite: "balanced",
          paletteVibrancy: "muted",
          paletteHarmony: "balanced",
          sizingNotes: "",
          customRules: "",
        },
      }),
    );
    expect(defaultExplicitMd).not.toContain("Color Feel");
    expect(defaultExplicitMd).toContain(
      "- **Accents:** Burgundy, Slate Blue\n",
    );

    const vividContrastMd = buildShoppingContextMarkdown(
      makeState({
        profile: {
          activePaletteId: "mid-cool",
          colorAppetite: "balanced",
          paletteVibrancy: "vivid",
          paletteHarmony: "contrast",
          sizingNotes: "",
          customRules: "",
        },
      }),
    );
    expect(vividContrastMd).toContain(
      "- **Color Feel:** Bright pop · Playful contrast",
    );
    expect(vividContrastMd).toContain(
      "- **Accents:** Electric Blue, Crimson\n",
    );
    expect(vividContrastMd).toContain("Multiple brights at once");
    expect(vividContrastMd).not.toMatch(/#[0-9A-Fa-f]{6}/);

    const tonalOnlyMd = buildShoppingContextMarkdown(
      makeState({
        profile: {
          activePaletteId: "light-warm",
          colorAppetite: "rich",
          paletteVibrancy: "muted",
          paletteHarmony: "tonal",
          sizingNotes: "",
          customRules: "",
        },
      }),
    );
    expect(tonalOnlyMd).toContain("- **Color Feel:** Same color family\n");
    expect(tonalOnlyMd).not.toContain("Soft & muted");
    expect(tonalOnlyMd).toContain("- **Accents:** Camel, Rust, Ochre\n");
    expect(tonalOnlyMd).not.toMatch(/#[0-9A-Fa-f]{6}/);
  });

  it("merges identical duplicate-title bullets with a ×N count while keeping raw header counts and unmerged distinct items", () => {
    // Re-audit §5 #7: within the Need (and Upgrade) list separately, items
    // sharing a title AND an identical rendered bullet collapse into one
    // `- **<title> ×N**` bullet; items that differ in season or notes stay
    // unmerged, and `### Need (N)` counts stay raw.
    const dressShirt = (id: string, overrides: Partial<WardrobeItem> = {}) =>
      makeItem({
        id,
        title: "Soft White Dress Shirt",
        category: "Base Tops",
        garmentType: "dress-shirt",
        colorName: "Soft White",
        colorHex: "#EFEDE8",
        season: "Year-Round",
        status: "Need",
        notes: "Spread collar poplin",
        ...overrides,
      });
    const blackWatch = (id: string) =>
      makeItem({
        id,
        title: "Black Watch",
        category: "Accessories",
        garmentType: "watch",
        colorName: "Black",
        colorHex: "#1C2026",
        season: "Year-Round",
        status: "Need",
        notes: "38mm steel case",
      });

    const dressShirtGuide =
      "Crisp two-ply cotton poplin or fine twill with a spread collar, clean pocketless front, and tailored cuffs.";
    const watchGuide =
      "38mm brushed steel case with a clean dial and interchangeable leather or nylon strap.";

    const mergedMd = buildShoppingContextMarkdown(
      makeState({
        items: [
          dressShirt("need-1"),
          blackWatch("need-2"),
          dressShirt("need-3"),
          blackWatch("need-4"),
          dressShirt("need-5"),
        ],
      }),
    );
    expect(mergedMd).toContain("### Need (5)");
    expect(mergedMd).toContain(
      `- **Soft White Dress Shirt ×3** (Base Tops) — Soft White · Year-Round — ${dressShirtGuide} · Notes: Spread collar poplin`,
    );
    expect(mergedMd).toContain(
      `- **Black Watch ×2** (Accessories) — Black · Year-Round — ${watchGuide} · Notes: 38mm steel case`,
    );
    expect(
      mergedMd
        .split("\n")
        .filter((line) => line.startsWith("- **Soft White Dress Shirt")),
    ).toHaveLength(1);
    expect(
      mergedMd.split("\n").filter((line) => line.startsWith("- **Black Watch")),
    ).toHaveLength(1);
    // Merged bullets keep first-appearance order.
    expect(mergedMd.indexOf("**Soft White Dress Shirt ×3**")).toBeLessThan(
      mergedMd.indexOf("**Black Watch ×2**"),
    );

    const differingSeasonMd = buildShoppingContextMarkdown(
      makeState({
        items: [dressShirt("need-a"), dressShirt("need-b", { season: "Cold" })],
      }),
    );
    expect(differingSeasonMd).toContain("### Need (2)");
    expect(
      differingSeasonMd
        .split("\n")
        .filter((line) => line.startsWith("- **Soft White Dress Shirt")),
    ).toHaveLength(2);
    expect(differingSeasonMd).not.toContain("×2");
    expect(differingSeasonMd).toContain(
      `- **Soft White Dress Shirt** (Base Tops) — Soft White · Year-Round — ${dressShirtGuide} · Notes: Spread collar poplin`,
    );
    expect(differingSeasonMd).toContain(
      `- **Soft White Dress Shirt** (Base Tops) — Soft White · Cold — ${dressShirtGuide} · Notes: Spread collar poplin`,
    );

    const differingNotesMd = buildShoppingContextMarkdown(
      makeState({
        items: [
          dressShirt("need-c"),
          dressShirt("need-d", { notes: "Non-iron twill" }),
        ],
      }),
    );
    expect(differingNotesMd).toContain("### Need (2)");
    expect(
      differingNotesMd
        .split("\n")
        .filter((line) => line.startsWith("- **Soft White Dress Shirt")),
    ).toHaveLength(2);
    expect(differingNotesMd).not.toContain("×2");
    expect(differingNotesMd).toContain(
      `- **Soft White Dress Shirt** (Base Tops) — Soft White · Year-Round — ${dressShirtGuide} · Notes: Spread collar poplin`,
    );
    expect(differingNotesMd).toContain(
      `- **Soft White Dress Shirt** (Base Tops) — Soft White · Year-Round — ${dressShirtGuide} · Notes: Non-iron twill`,
    );
  });

  it("collapses repeated canonical tees into ×2 bullets while keeping distinct tee colors separate (#173)", () => {
    const repeatedTee = (id: string, overrides: Partial<WardrobeItem> = {}) =>
      makeItem({
        id,
        title: "Slate Blue Crewneck Tee",
        category: "Base Tops",
        garmentType: "crewneck-tee",
        colorName: "Slate Blue",
        colorHex: "#43607B",
        season: "Year-Round",
        status: "Need",
        notes: "Heavyweight combed cotton",
        ...overrides,
      });

    const md = buildShoppingContextMarkdown(
      makeState({
        items: [
          repeatedTee("tee-1"),
          repeatedTee("tee-2", {
            title: "Soft White Crewneck Tee",
            colorName: "Soft White",
            colorHex: "#EFEDE8",
          }),
          repeatedTee("tee-3"),
        ],
      }),
    );

    expect(md).toContain("### Need (3)");
    expect(md).toContain(
      "- **Slate Blue Crewneck Tee ×2** (Base Tops) — Slate Blue · Year-Round — ",
    );
    expect(md).toContain("· Notes: Heavyweight combed cotton");
    expect(md).toContain(
      "- **Soft White Crewneck Tee** (Base Tops) — Soft White · Year-Round — ",
    );
    expect(md).not.toMatch(/#[0-9A-Fa-f]{6}/);
  });

  it("renders formalwear items cleanly under Need and Upgrade with zero #RRGGBB hex codes", () => {
    const md = buildShoppingContextMarkdown(
      makeState({
        profile: {
          activePaletteId: "mid-cool",
          colorAppetite: "balanced",
          starterRoutine: {
            coverage: {
              lounge: "1-2-days",
              everyday: "3-5-days",
              "smart-casual": "1-2-days",
              "business-casual": "rarely",
              formal: "rarely",
            },
            climate: "four-season",
          },
          sizingNotes: "40R suit, 15.5/34 dress shirt",
          customRules: "Natural fibers only",
        },
        items: [
          makeItem({
            id: "formal-suit",
            title: "Charcoal Suit",
            category: "Layers & Outerwear",
            garmentType: "suit",
            colorName: "Charcoal",
            colorHex: "#363B40",
            season: "Year-Round",
            status: "Need",
            notes: "Two-piece worsted wool",
          }),
          makeItem({
            id: "formal-oxfords",
            title: "Dark Brown Oxfords",
            category: "Shoes",
            garmentType: "oxfords",
            colorName: "Dark Brown",
            colorHex: "#4A372D",
            season: "Year-Round",
            status: "Need",
            notes: "Cap-toe calfskin",
          }),
          makeItem({
            id: "formal-pocket-square",
            title: "Soft White Pocket Square",
            category: "Accessories",
            garmentType: "pocket-square",
            colorName: "Soft White",
            colorHex: "#EFEDE8",
            season: "Year-Round",
            status: "Need",
            notes: "",
          }),
          makeItem({
            id: "formal-dress-shirt",
            title: "Soft White Dress Shirt",
            category: "Base Tops",
            garmentType: "dress-shirt",
            colorName: "Soft White",
            colorHex: "#EFEDE8",
            season: "Year-Round",
            status: "Upgrade",
            notes: "Spread collar poplin",
          }),
          makeItem({
            id: "formal-tie",
            title: "Burgundy Tie",
            category: "Accessories",
            garmentType: "tie",
            colorName: "Burgundy",
            colorHex: "#6B3442",
            season: "Year-Round",
            status: "Upgrade",
            notes: "3-inch silk grenadine",
          }),
        ],
      }),
    );

    expect(md).toContain("### Need (3)");
    expect(md).toContain(
      "- **Charcoal Suit** (Layers & Outerwear) — Charcoal · Year-Round — Two-piece worsted wool suit with structured shoulders, notch lapels, and matching tailored trousers. · Notes: Two-piece worsted wool",
    );
    expect(md).toContain(
      "- **Dark Brown Oxfords** (Shoes) — Dark Brown · Year-Round — Closed-lacing cap-toe calfskin oxfords with a sleek leather sole for suits and formal events. · Notes: Cap-toe calfskin",
    );
    expect(md).toContain(
      "- **Soft White Pocket Square** (Accessories) — Soft White · Year-Round — Hand-rolled linen or silk pocket square folded cleanly for suit breast pockets.",
    );
    expect(md).not.toContain(
      "**Soft White Pocket Square** (Accessories) — Soft White · Year-Round — Hand-rolled linen or silk pocket square folded cleanly for suit breast pockets. · Notes:",
    );

    expect(md).toContain("### Upgrade (2)");
    expect(md).toContain(
      "- **Soft White Dress Shirt** (Base Tops) — Soft White · Year-Round — Crisp two-ply cotton poplin or fine twill with a spread collar, clean pocketless front, and tailored cuffs. · Notes: Spread collar poplin",
    );
    expect(md).toContain(
      "- **Burgundy Tie** (Accessories) — Burgundy · Year-Round — Classic 3-inch silk grenadine or woven twill necktie in a versatile solid tone. · Notes: 3-inch silk grenadine",
    );

    expect(md).not.toMatch(/#[0-9A-Fa-f]{6}/);
  });

  it("renders Need sock items as pair-gap lines with shopping guidance, user notes, and zero hex codes", () => {
    const md = buildShoppingContextMarkdown(
      makeState({
        items: [
          makeItem({
            id: "sock-crew",
            title: "Charcoal Crew Socks",
            category: "Accessories",
            garmentType: "crew-socks",
            colorName: "Charcoal",
            colorHex: "#363B40",
            season: "Year-Round",
            status: "Need",
            notes: "Seeded sock guidance",
            ownedCount: 2,
            targetCount: 5,
          }),
          makeItem({
            id: "sock-no-show",
            title: "Black No-Show Socks",
            category: "Accessories",
            garmentType: "no-show-socks",
            colorName: "Black",
            colorHex: "#1C2026",
            season: "Year-Round",
            status: "Need",
            notes: "",
            ownedCount: 3,
            targetCount: 4,
          }),
        ],
      }),
    );

    // Multi-pair gap: plural "pairs" with the owned/target breakdown, the
    // color and season segments keeping same-title groups distinct, plus the
    // seeded sock guidance (height/weave/cushion/grip specs are directly
    // actionable when shopping). Non-template notes stay as user content.
    expect(md).toContain(
      `- **Charcoal Crew Socks** (Charcoal · Year-Round) — buy 3 more pairs (2 owned / 5 target) · ${SOCK_NOTE_BY_TYPE["crew-socks"]} · Notes: Seeded sock guidance`,
    );
    // Gap-1 sock: singular "pair"; the no-show placeholder shade is not a
    // shopping requirement, so its bullet carries the season only.
    expect(md).toContain(
      `- **Black No-Show Socks** (Year-Round) — buy 1 more pair (3 owned / 4 target) · ${SOCK_NOTE_BY_TYPE["no-show-socks"]}`,
    );
    expect(md).not.toMatch(/#[0-9A-Fa-f]{6}/);
  });

  it("filters unedited seeded sock notes while keeping notesEdited template text as user content", () => {
    const seededNote = SOCK_NOTE_BY_TYPE["dress-socks"].replaceAll(
      "{color}",
      "Charcoal",
    );
    const md = buildShoppingContextMarkdown(
      makeState({
        items: [
          makeItem({
            id: "sock-seeded",
            title: "Charcoal Dress Socks",
            category: "Accessories",
            garmentType: "dress-socks",
            colorName: "Charcoal",
            colorHex: "#363B40",
            season: "Year-Round",
            status: "Need",
            notes: seededNote,
            ownedCount: 1,
            targetCount: 3,
          }),
          makeItem({
            id: "sock-edited",
            title: "Navy Dress Socks",
            category: "Accessories",
            garmentType: "dress-socks",
            colorName: "Navy",
            colorHex: "#1E2A3A",
            season: "Year-Round",
            status: "Need",
            notes: seededNote,
            notesEdited: true,
            ownedCount: 0,
            targetCount: 2,
          }),
        ],
      }),
    );

    // The unedited seeded note is legacy template text: guidance rides on
    // the bullet via resolveGarmentGuide, and no "Notes:" segment follows.
    expect(md).toContain(
      `- **Charcoal Dress Socks** (Charcoal · Year-Round) — buy 2 more pairs (1 owned / 3 target) · ${seededNote}\n- **Navy Dress Socks**`,
    );
    // A notesEdited flag keeps template-shaped text as the user's content,
    // even though the fresh guidance already carries the (renamed) color.
    expect(md).toContain(
      `- **Navy Dress Socks** (Navy · Year-Round) — buy 2 more pairs (0 owned / 2 target) · ${SOCK_NOTE_BY_TYPE["dress-socks"].replaceAll("{color}", "Navy")} · Notes: ${seededNote}`,
    );
    expect(md).not.toMatch(/#[0-9A-Fa-f]{6}/);
  });

  it("keeps same-title sock groups with different colors as distinct bullets (#109)", () => {
    // A user-renamed title drops the color prefix, so color and season must
    // ride in the bullet itself — otherwise two colorways of the same group
    // collapse into one ×2 line and the shopping list loses a real purchase.
    const md = buildShoppingContextMarkdown(
      makeState({
        items: [
          makeItem({
            id: "sock-work-navy",
            title: "Work Socks",
            category: "Accessories",
            garmentType: "crew-socks",
            colorName: "Navy",
            colorHex: "#1E2A3A",
            season: "Year-Round",
            status: "Need",
            notes: "",
            ownedCount: 1,
            targetCount: 3,
          }),
          makeItem({
            id: "sock-work-charcoal",
            title: "Work Socks",
            category: "Accessories",
            garmentType: "crew-socks",
            colorName: "Charcoal",
            colorHex: "#363B40",
            season: "Year-Round",
            status: "Need",
            notes: "",
            ownedCount: 1,
            targetCount: 3,
          }),
        ],
      }),
    );

    expect(md).toContain(
      "- **Work Socks** (Navy · Year-Round) — buy 2 more pairs (1 owned / 3 target)",
    );
    expect(md).toContain(
      "- **Work Socks** (Charcoal · Year-Round) — buy 2 more pairs (1 owned / 3 target)",
    );
    expect(md).not.toContain("**Work Socks ×2**");
    expect(md).not.toMatch(/#[0-9A-Fa-f]{6}/);
  });

  it("keeps two identical-looking sock bullets as separate lines without exposing hexes (#109)", () => {
    // Two groups can share title, color label, season, and counts while
    // differing only in shade hex and id (same-name swatches across
    // palette switches): the bullets render IDENTICALLY — the reader buys
    // the shade twice, which is honest — but they must appear as two
    // separate lines, never a ×2 collapse, and neither hex may leak.
    const bullet =
      "- **Work Socks** (Charcoal · Year-Round) — buy 2 more pairs (1 owned / 3 target)";
    const md = buildShoppingContextMarkdown(
      makeState({
        items: [
          makeItem({
            id: "sock-work-charcoal-a",
            title: "Work Socks",
            category: "Accessories",
            garmentType: "crew-socks",
            colorName: "Charcoal",
            colorHex: "#363B40",
            season: "Year-Round",
            status: "Need",
            notes: "",
            ownedCount: 1,
            targetCount: 3,
          }),
          makeItem({
            id: "sock-work-charcoal-b",
            title: "Work Socks",
            category: "Accessories",
            garmentType: "crew-socks",
            colorName: "Charcoal",
            colorHex: "#41474D",
            season: "Year-Round",
            status: "Need",
            notes: "",
            ownedCount: 1,
            targetCount: 3,
          }),
        ],
      }),
    );
    const occurrences = md.split(bullet).length - 1;
    expect(occurrences).toBe(2);
    expect(md).not.toContain("**Work Socks ×2**");
    expect(md).not.toMatch(/#[0-9A-Fa-f]{6}/);
  });

  it("includes ### Rack-Match Guide under ## Active Palette with undertone-accurate cues and zero hex codes", () => {
    const coolMd = buildShoppingContextMarkdown(
      makeState({
        profile: {
          activePaletteId: "mid-cool",
          sizingNotes: "",
          customRules: "",
        },
      }),
    );

    const activePaletteIdx = coolMd.indexOf("## Active Palette:");
    const rackMatchIdx = coolMd.indexOf("### Rack-Match Guide");
    const shoppingListIdx = coolMd.indexOf("## Shopping List");
    expect(activePaletteIdx).toBeGreaterThan(-1);
    expect(rackMatchIdx).toBeGreaterThan(activePaletteIdx);
    expect(shoppingListIdx).toBeGreaterThan(rackMatchIdx);

    const coolPalette = resolvePalette("mid-cool");
    for (const swatch of coolPalette.swatches) {
      expect(coolMd).toContain(`- **${swatch.name}:** `);
    }
    expect(coolMd).toContain(`- **Navy:** ${SWATCH_CATALOG.navy.rackCue}`);
    expect(coolMd).toContain(
      `- **Olive:** ${SWATCH_CATALOG["cool-olive"].rackCue}`,
    );
    expect(coolMd).not.toContain(SWATCH_CATALOG["warm-olive"].rackCue);
    expect(coolMd).not.toMatch(/#[0-9A-Fa-f]{6}/);

    const warmMd = buildShoppingContextMarkdown(
      makeState({
        profile: {
          activePaletteId: "mid-warm",
          sizingNotes: "",
          customRules: "",
        },
      }),
    );
    expect(warmMd).toContain(
      `- **Olive:** ${SWATCH_CATALOG["warm-olive"].rackCue}`,
    );
    expect(warmMd).not.toContain(SWATCH_CATALOG["cool-olive"].rackCue);
    expect(warmMd).not.toMatch(/#[0-9A-Fa-f]{6}/);
  });

  it("quote-pins the softened lightness-floor rack cues in the Rack-Match Guide (#229)", () => {
    const lightCoolMd = buildShoppingContextMarkdown(
      makeState({
        profile: {
          activePaletteId: "light-cool",
          sizingNotes: "",
          customRules: "",
        },
      }),
    );
    expect(lightCoolMd).toContain(
      "- **Taupe:** Mushroom or muted gray-brown — mid-tone like pewter, lighter than dark brown (skip orange-tan).",
    );
    expect(lightCoolMd).toContain(
      "- **Light Gray:** Silver-gray or pale heather, cool-toned (skip warm beige-gray or near-white).",
    );
    expect(lightCoolMd).toContain(
      "- **Sage:** Eucalyptus or dusty gray-green — deeper than pastel mint (skip bright kelly or yellow-green).",
    );
    expect(lightCoolMd).not.toMatch(/#[0-9A-Fa-f]{6}/);

    const deepCoolMd = buildShoppingContextMarkdown(
      makeState({
        profile: {
          activePaletteId: "deep-cool",
          sizingNotes: "",
          customRules: "",
        },
      }),
    );
    expect(deepCoolMd).toContain(
      "- **Olive:** Gray-green or loden with a cool gray cast (skip warm yellow-olive or khaki).",
    );
    expect(deepCoolMd).not.toMatch(/#[0-9A-Fa-f]{6}/);

    const midWarmMd = buildShoppingContextMarkdown(
      makeState({
        profile: {
          activePaletteId: "mid-warm",
          sizingNotes: "",
          customRules: "",
        },
      }),
    );
    expect(midWarmMd).toContain(
      "- **Olive:** Army, fatigue, or moss green with a warm golden cast (skip cool gray-green or kelly).",
    );
    expect(midWarmMd).not.toMatch(/#[0-9A-Fa-f]{6}/);

    const lightWarmMd = buildShoppingContextMarkdown(
      makeState({
        profile: {
          activePaletteId: "light-warm",
          sizingNotes: "",
          customRules: "",
        },
      }),
    );
    expect(lightWarmMd).toContain(
      "- **Sand:** Light chino beige or dune (skip cool gray or stark white).",
    );
    expect(lightWarmMd).not.toMatch(/#[0-9A-Fa-f]{6}/);
  });

  it("appends off-palette shopping-list color cues to the Rack-Match Guide without leaking hexes", () => {
    const md = buildShoppingContextMarkdown(
      makeState({
        profile: {
          activePaletteId: "mid-cool",
          sizingNotes: "",
          customRules: "",
        },
        items: [
          makeItem({
            id: "tan-belt",
            title: "Tan Leather Belt",
            category: "Accessories",
            garmentType: "belt",
            colorName: "Tan",
            colorHex: "#946D46",
            season: "Year-Round",
            status: "Need",
            notes: "",
          }),
          makeItem({
            id: "navy-trousers",
            title: "Navy Trousers",
            category: "Bottoms",
            garmentType: "trousers",
            colorName: "Navy",
            colorHex: "#1E2A38",
            season: "Year-Round",
            status: "Upgrade",
            notes: "",
          }),
          makeItem({
            id: "owned-pewter",
            title: "Owned Pewter Sweater",
            category: "Layers & Outerwear",
            garmentType: "sweater",
            colorName: "Pewter",
            colorHex: "#6E747A",
            season: "Year-Round",
            status: "Owned",
            notes: "",
          }),
          makeItem({
            id: "no-show-black",
            title: "Black No-Show Socks",
            category: "Accessories",
            garmentType: "no-show-socks",
            colorName: "Black",
            colorHex: "#1C1E21",
            season: "Year-Round",
            status: "Need",
            notes: "",
            ownedCount: 0,
            targetCount: 1,
          }),
        ],
      }),
    );

    // An off-palette Need color gets its material-domain cue line (Tan belt -> strict-leather).
    const tanCueLine = "- **Tan:** Cognac or walnut smooth calfskin.";
    expect(md).toContain(tanCueLine);
    expect(md.split(tanCueLine)).toHaveLength(2);
    // Palette-swatch colors never duplicate: the Navy cue stays the
    // palette's own single line even though a Navy item is on the list.
    const navyCueLine =
      "- **Navy:** Midnight blue, dark ink, or marine blue (skip royal blue).";
    expect(md.split(navyCueLine)).toHaveLength(2);
    // Owned-only colors and suppressed no-show placeholder shades stay out.
    expect(md).not.toContain(`- **Pewter:** ${SWATCH_CATALOG.pewter.rackCue}`);
    expect(md).not.toContain(
      "- **Black:** True jet black (skip washed or faded charcoal).",
    );
    expect(md).not.toMatch(/#[0-9A-Fa-f]{6}/);

    // An explicitly picked no-show shade is a real requirement and cues.
    const editedMd = buildShoppingContextMarkdown(
      makeState({
        profile: {
          activePaletteId: "mid-cool",
          sizingNotes: "",
          customRules: "",
        },
        items: [
          makeItem({
            id: "no-show-black-edited",
            title: "Black No-Show Socks",
            category: "Accessories",
            garmentType: "no-show-socks",
            colorName: "Black",
            colorHex: "#1C1E21",
            season: "Year-Round",
            status: "Need",
            notes: "",
            colorEdited: true,
            ownedCount: 0,
            targetCount: 1,
          }),
        ],
      }),
    );
    expect(editedMd).toContain(
      "- **Black:** True jet black (skip washed or faded charcoal).",
    );
  });

  it("filters legacy seeded notes, preserves user notes, threads wardrobeTrack, and handles null garmentGuide fallback", () => {
    const menswearSweaterGuide = shoppingGuide.resolveGarmentGuide(
      "sweater",
      "Charcoal",
      "menswear",
    );
    const womenswearSweaterGuide = shoppingGuide.resolveGarmentGuide(
      "sweater",
      "Charcoal",
      "womenswear",
    );
    const blouseGuide = shoppingGuide.resolveGarmentGuide(
      "blouse",
      "Soft White",
      "menswear",
    );
    const midiSkirtGuide = shoppingGuide.resolveGarmentGuide(
      "midi-skirt",
      "Navy",
      "menswear",
    );
    expect(menswearSweaterGuide).not.toBeNull();
    expect(womenswearSweaterGuide).not.toBeNull();
    expect(menswearSweaterGuide).not.toBe(womenswearSweaterGuide);
    expect(blouseGuide).not.toBeNull();
    expect(midiSkirtGuide).not.toBeNull();

    const legacySweaterNote = menswearSweaterGuide ?? "";
    const editedSweaterNote = `${legacySweaterNote} Look for ribbed collar.`;

    const menswearMd = buildShoppingContextMarkdown(
      makeState({
        profile: {
          activePaletteId: "mid-cool",
          wardrobeTrack: "menswear",
          sizingNotes: "",
          customRules: "",
        },
        items: [
          makeItem({
            id: "legacy-note-sweater",
            title: "Legacy Charcoal Sweater",
            category: "Layers & Outerwear",
            garmentType: "sweater",
            colorName: "Charcoal",
            colorHex: "#363B40",
            season: "Cold",
            status: "Need",
            notes: legacySweaterNote,
          }),
          makeItem({
            id: "user-note-sweater",
            title: "Custom Charcoal Sweater",
            category: "Layers & Outerwear",
            garmentType: "sweater",
            colorName: "Charcoal",
            colorHex: "#363B40",
            season: "Cold",
            status: "Upgrade",
            notes: editedSweaterNote,
          }),
          makeItem({
            id: "off-track-with-notes",
            title: "Soft White Blouse",
            category: "Base Tops",
            garmentType: "blouse",
            colorName: "Soft White",
            colorHex: "#F4F3EE",
            season: "Year-Round",
            status: "Need",
            notes: "Relaxed silk drape",
          }),
          makeItem({
            id: "off-track-no-notes",
            title: "Navy Midi Skirt",
            category: "Bottoms",
            garmentType: "midi-skirt",
            colorName: "Navy",
            colorHex: "#1E2A3A",
            season: "Warm",
            status: "Need",
            notes: "",
          }),
        ],
      }),
    );

    expect(menswearMd).toContain(
      `- **Legacy Charcoal Sweater** (Layers & Outerwear) — Charcoal · Cold — ${menswearSweaterGuide}\n`,
    );
    expect(menswearMd).not.toContain(
      `**Legacy Charcoal Sweater** (Layers & Outerwear) — Charcoal · Cold — ${menswearSweaterGuide} · Notes:`,
    );
    expect(menswearMd).toContain(
      `- **Custom Charcoal Sweater** (Layers & Outerwear) — Charcoal · Cold — ${menswearSweaterGuide} · Notes: ${editedSweaterNote}`,
    );
    expect(menswearMd).toContain(
      `- **Soft White Blouse** (Base Tops) — Soft White · Year-Round — ${blouseGuide} · Notes: Relaxed silk drape`,
    );
    expect(menswearMd).toContain(
      `- **Navy Midi Skirt** (Bottoms) — Navy · Warm — ${midiSkirtGuide}\n`,
    );

    // Track switch recognizes old menswear seeded note as legacy while
    // rendering the active womenswear guide.
    const womenswearMd = buildShoppingContextMarkdown(
      makeState({
        profile: {
          activePaletteId: "mid-cool",
          wardrobeTrack: "womenswear",
          sizingNotes: "",
          customRules: "",
        },
        items: [
          makeItem({
            id: "migrated-track-sweater",
            title: "Charcoal Sweater",
            category: "Layers & Outerwear",
            garmentType: "sweater",
            colorName: "Charcoal",
            colorHex: "#363B40",
            season: "Cold",
            status: "Need",
            notes: legacySweaterNote,
          }),
        ],
      }),
    );
    expect(womenswearMd).toContain(
      `- **Charcoal Sweater** (Layers & Outerwear) — Charcoal · Cold — ${womenswearSweaterGuide}`,
    );
    expect(womenswearMd).not.toContain("· Notes:");

    // When resolveGarmentGuide returns null, user notes render without `Notes:`
    // and blank/legacy notes omit the trailing em-dash.
    const guideSpy = vi
      .spyOn(shoppingGuide, "resolveGarmentGuide")
      .mockReturnValue(null);
    try {
      const noGuideMd = buildShoppingContextMarkdown(
        makeState({
          items: [
            makeItem({
              id: "no-guide-user-notes",
              title: "Soft White Blouse",
              category: "Base Tops",
              garmentType: "blouse",
              colorName: "Soft White",
              colorHex: "#F4F3EE",
              season: "Year-Round",
              status: "Need",
              notes: "Relaxed silk drape",
            }),
            makeItem({
              id: "no-guide-no-notes",
              title: "Navy Midi Skirt",
              category: "Bottoms",
              garmentType: "midi-skirt",
              colorName: "Navy",
              colorHex: "#1E2A3A",
              season: "Warm",
              status: "Need",
              notes: "",
            }),
          ],
        }),
      );
      expect(noGuideMd).toContain(
        "- **Soft White Blouse** (Base Tops) — Soft White · Year-Round — Relaxed silk drape\n",
      );
      expect(noGuideMd).not.toContain("· Notes:");
      expect(noGuideMd.split("\n")).toContain(
        "- **Navy Midi Skirt** (Bottoms) — Navy · Warm",
      );
      expect(noGuideMd).not.toContain(
        "**Navy Midi Skirt** (Bottoms) — Navy · Warm —",
      );
    } finally {
      guideSpy.mockRestore();
    }
  });

  it("merges duplicates when guide + user notes match (including legacy vs blank) and keeps differing user notes unmerged", () => {
    const sneakerGuide = shoppingGuide.resolveGarmentGuide(
      "sneakers",
      "Soft White",
      "menswear",
    );
    expect(sneakerGuide).not.toBeNull();

    const mergedLegacyAndBlankMd = buildShoppingContextMarkdown(
      makeState({
        items: [
          makeItem({
            id: "sneaker-blank",
            title: "Soft White Sneakers",
            category: "Shoes",
            garmentType: "sneakers",
            colorName: "Soft White",
            colorHex: "#F4F3EE",
            season: "Year-Round",
            status: "Need",
            notes: "",
          }),
          makeItem({
            id: "sneaker-legacy",
            title: "Soft White Sneakers",
            category: "Shoes",
            garmentType: "sneakers",
            colorName: "Soft White",
            colorHex: "#F4F3EE",
            season: "Year-Round",
            status: "Need",
            notes: sneakerGuide ?? "",
          }),
        ],
      }),
    );

    expect(mergedLegacyAndBlankMd).toContain("### Need (2)");
    expect(mergedLegacyAndBlankMd).toContain(
      `- **Soft White Sneakers ×2** (Shoes) — Soft White · Year-Round — ${sneakerGuide}`,
    );
    expect(mergedLegacyAndBlankMd).not.toContain("· Notes:");

    const unmergedDiffUserNotesMd = buildShoppingContextMarkdown(
      makeState({
        items: [
          makeItem({
            id: "sneaker-plain",
            title: "Soft White Sneakers",
            category: "Shoes",
            garmentType: "sneakers",
            colorName: "Soft White",
            colorHex: "#F4F3EE",
            season: "Year-Round",
            status: "Need",
            notes: "",
          }),
          makeItem({
            id: "sneaker-wide",
            title: "Soft White Sneakers",
            category: "Shoes",
            garmentType: "sneakers",
            colorName: "Soft White",
            colorHex: "#F4F3EE",
            season: "Year-Round",
            status: "Need",
            notes: "Wide-width sole",
          }),
        ],
      }),
    );

    expect(unmergedDiffUserNotesMd).toContain("### Need (2)");
    expect(unmergedDiffUserNotesMd).not.toContain("×2");
    expect(unmergedDiffUserNotesMd).toContain(
      `- **Soft White Sneakers** (Shoes) — Soft White · Year-Round — ${sneakerGuide}\n`,
    );
    expect(unmergedDiffUserNotesMd).toContain(
      `- **Soft White Sneakers** (Shoes) — Soft White · Year-Round — ${sneakerGuide} · Notes: Wide-width sole`,
    );
  });

  it("appends a silhouette label only when the title drops every recognizable garment word", () => {
    const md = buildShoppingContextMarkdown(
      makeState({
        items: [
          makeItem({
            id: "renamed-sweater",
            title: "Cabin Cozy Knit",
            category: "Layers & Outerwear",
            garmentType: "sweater",
            colorName: "Charcoal",
            colorHex: "#363B40",
            season: "Cold",
            status: "Need",
            notes: "",
          }),
          makeItem({
            id: "seeded-button-down",
            title: "Soft White Oxford Button-Down",
            category: "Base Tops",
            garmentType: "button-down",
            colorName: "Soft White",
            colorHex: "#F4F3EE",
            season: "Year-Round",
            status: "Need",
            notes: "",
          }),
          makeItem({
            id: "renamed-liners",
            title: "Liners for loafers",
            category: "Accessories",
            garmentType: "no-show-socks",
            colorName: "Black",
            colorHex: "#1C1E21",
            season: "Year-Round",
            status: "Need",
            notes: "",
            ownedCount: 0,
            targetCount: 1,
          }),
        ],
      }),
    );

    // Renamed title lost every garment word → silhouette token added so an
    // AI agent knows what to shop for.
    expect(md).toContain(
      "- **Cabin Cozy Knit** (Layers & Outerwear · Sweater) — Charcoal · Cold — Fine 12-gauge extra-fine merino wool; warm without bulk over tees or collared shirts. Crewneck is the most versatile default, or choose a V-neck or quarter-zip by preference.",
    );
    // Seeded titles carry the starter suffix's words → no redundant token.
    expect(md).not.toContain("· Button-Down Shirt");
    expect(md).toContain(
      "- **Soft White Oxford Button-Down** (Base Tops) — Soft White · Year-Round — Classic basketweave Oxford cloth (OCBD) or crisp cotton poplin button-down with a soft collar roll; works tucked or untucked.",
    );
    // Renamed sock group: silhouette replaces the suppressed placeholder
    // shade in the segment so the garment type still reads.
    expect(md).toContain(
      `- **Liners for loafers** (No-Show Socks · Year-Round) — buy 1 more pair (0 owned / 1 target) · ${SOCK_NOTE_BY_TYPE["no-show-socks"]}`,
    );
  });

  it("renders multiline item notes as nested sub-bullets and keeps duplicate merging deterministic", () => {
    const trousersGuide =
      "Four-season worsted wool or wool-blend drape; tailored waist with a gentle taper.";
    const multilineNotes = "Try Uniqlo first\r\n\nthen check J.Crew sales";
    const makeTrousers = (id: string, notes: string) =>
      makeItem({
        id,
        title: "Navy Trousers",
        category: "Bottoms",
        garmentType: "trousers",
        colorName: "Navy",
        colorHex: "#1E2A38",
        season: "Year-Round",
        status: "Need",
        notes,
      });

    const md = buildShoppingContextMarkdown(
      makeState({
        items: [
          makeTrousers("notes-multi-a", multilineNotes),
          makeTrousers("notes-multi-b", multilineNotes),
        ],
      }),
    );

    // Identical multiline notes merge ×N deterministically; CRLF folds and
    // the blank interior line drops so the sub-bullets keep list structure.
    expect(md).toContain("### Need (2)");
    expect(md).toContain(
      `- **Navy Trousers ×2** (Bottoms) — Navy · Year-Round — ${trousersGuide} · Notes:\n  - Try Uniqlo first\n  - then check J.Crew sales`,
    );

    const differingMd = buildShoppingContextMarkdown(
      makeState({
        items: [
          makeTrousers("notes-multi-a", multilineNotes),
          makeTrousers("notes-multi-b", "Different note"),
        ],
      }),
    );
    expect(differingMd).toContain("### Need (2)");
    expect(differingMd).not.toContain("×2");
    expect(differingMd).toContain(
      "· Notes:\n  - Try Uniqlo first\n  - then check J.Crew sales",
    );
    expect(differingMd).toContain("· Notes: Different note");

    // Without a garment guide the multiline notes take the guide slot.
    const guideSpy = vi
      .spyOn(shoppingGuide, "resolveGarmentGuide")
      .mockReturnValue(null);
    try {
      const noGuideMd = buildShoppingContextMarkdown(
        makeState({
          items: [makeTrousers("notes-no-guide", multilineNotes)],
        }),
      );
      expect(noGuideMd).toContain(
        "- **Navy Trousers** (Bottoms) — Navy · Year-Round —\n  - Try Uniqlo first\n  - then check J.Crew sales",
      );
    } finally {
      guideSpy.mockRestore();
    }
  });

  it("exports clean JSON backups with empty notes on a newly seeded closet and no rackCue field", () => {
    const seededItems = buildSeededCloset("mid-cool");
    const state = makeState({
      items: seededItems,
      profile: {
        activePaletteId: "mid-cool",
        wardrobeTrack: "menswear",
        sizingNotes: "",
        customRules: "",
      },
    });

    const exportedJson = exportStateJson(state);
    const parsed = JSON.parse(exportedJson) as AppState;

    expect(parsed.items.length).toBeGreaterThan(0);
    for (const item of parsed.items) {
      expect(item.notes).toBe("");
      expect("rackCue" in item).toBe(false);
    }
    expect(exportedJson).not.toContain("rackCue");
  });

  it("renders finish-qualified Black watch on crisp-cool with material metadata, textile guide, qualified rack cue, and zero hex or Wear for leakage", () => {
    const textileWatchGuide = shoppingGuide.resolveGarmentGuide(
      "watch",
      "Black",
      "menswear",
      "textile",
    );
    expect(textileWatchGuide).not.toBeNull();

    const md = buildShoppingContextMarkdown(
      makeState({
        profile: {
          activePaletteId: "crisp-cool",
          wardrobeTrack: "menswear",
          sizingNotes: "",
          customRules: "",
        },
        items: [
          makeItem({
            id: "black-textile-watch",
            title: "Black Watch",
            category: "Accessories",
            garmentType: "watch",
            colorName: "Black",
            colorHex: SWATCH_CATALOG.black.hex,
            season: "Year-Round",
            status: "Need",
            finish: "textile",
            notes: "",
          }),
        ],
      }),
    );

    expect(md).toContain(
      `- **Black Watch** (Accessories) — Black · Nylon & Sport · Year-Round — ${textileWatchGuide}`,
    );
    expect(md).toContain(`- **Black:** ${SWATCH_CATALOG.black.rackCue}`);
    expect(md).toContain(
      "- **Black (Watch · Nylon & Sport):** Matte black nylon, NATO, perlon, or fluoroelastomer watch strap.",
    );
    expect(md).not.toMatch(/#[0-9A-Fa-f]{6}/);
    expect(md).not.toMatch(/Wear for:/i);
  });

  it("keeps same-title belts with different finishes unmerged and emits distinct qualified Rack-Match Guide lines both in-palette and off-palette, while merging matching finish ×2", () => {
    const suedeBeltGuide = shoppingGuide.resolveGarmentGuide(
      "belt",
      "Black",
      "menswear",
      "suede",
    );
    const textileBeltGuide = shoppingGuide.resolveGarmentGuide(
      "belt",
      "Black",
      "menswear",
      "textile",
    );
    expect(suedeBeltGuide).not.toBeNull();
    expect(textileBeltGuide).not.toBeNull();

    const suedeBelt = makeItem({
      id: "belt-suede",
      title: "Black Belt",
      category: "Accessories",
      garmentType: "belt",
      colorName: "Black",
      colorHex: SWATCH_CATALOG.black.hex,
      season: "Year-Round",
      status: "Need",
      finish: "suede",
      notes: "",
    });
    const textileBelt = makeItem({
      id: "belt-textile",
      title: "Black Belt",
      category: "Accessories",
      garmentType: "belt",
      colorName: "Black",
      colorHex: SWATCH_CATALOG.black.hex,
      season: "Year-Round",
      status: "Need",
      finish: "textile",
      notes: "",
    });

    // In-palette (crisp-cool): keeps generic Black line AND emits both qualified lines.
    const inPaletteMd = buildShoppingContextMarkdown(
      makeState({
        profile: {
          activePaletteId: "crisp-cool",
          wardrobeTrack: "menswear",
          sizingNotes: "",
          customRules: "",
        },
        items: [suedeBelt, textileBelt],
      }),
    );

    expect(inPaletteMd).toContain("### Need (2)");
    expect(inPaletteMd).not.toContain("×2");
    expect(inPaletteMd).toContain(
      `- **Black Belt** (Accessories) — Black · Suede · Year-Round — ${suedeBeltGuide}`,
    );
    expect(inPaletteMd).toContain(
      `- **Black Belt** (Accessories) — Black · Woven & Web · Year-Round — ${textileBeltGuide}`,
    );
    expect(inPaletteMd).toContain(
      `- **Black:** ${SWATCH_CATALOG.black.rackCue}`,
    );
    expect(inPaletteMd).toContain(
      "- **Black (Belt · Suede):** Brushed black suede belt strap matched to suede footwear.",
    );
    expect(inPaletteMd).toContain(
      "- **Black (Belt · Woven & Web):** Woven, braided, or heavyweight cotton-web black belt.",
    );
    expect(inPaletteMd).not.toMatch(/#[0-9A-Fa-f]{6}/);
    expect(inPaletteMd).not.toMatch(/Wear for:/i);

    // Off-palette (light-warm): no generic Black line, still keeps both bullets unmerged and emits both qualified lines.
    const offPaletteMd = buildShoppingContextMarkdown(
      makeState({
        profile: {
          activePaletteId: "light-warm",
          wardrobeTrack: "menswear",
          sizingNotes: "",
          customRules: "",
        },
        items: [suedeBelt, textileBelt],
      }),
    );

    expect(offPaletteMd).toContain("### Need (2)");
    expect(offPaletteMd).not.toContain("×2");
    expect(offPaletteMd).toContain(
      `- **Black Belt** (Accessories) — Black · Suede · Year-Round — ${suedeBeltGuide}`,
    );
    expect(offPaletteMd).toContain(
      `- **Black Belt** (Accessories) — Black · Woven & Web · Year-Round — ${textileBeltGuide}`,
    );
    expect(offPaletteMd).not.toContain("- **Black:** ");
    expect(offPaletteMd).toContain(
      "- **Black (Belt · Suede):** Brushed black suede belt strap matched to suede footwear.",
    );
    expect(offPaletteMd).toContain(
      "- **Black (Belt · Woven & Web):** Woven, braided, or heavyweight cotton-web black belt.",
    );
    expect(offPaletteMd).not.toMatch(/#[0-9A-Fa-f]{6}/);
    expect(offPaletteMd).not.toMatch(/Wear for:/i);

    // Two identical Need items with the SAME title AND SAME finish: "textile" still merge into ×2.
    const mergedSameFinishMd = buildShoppingContextMarkdown(
      makeState({
        profile: {
          activePaletteId: "crisp-cool",
          wardrobeTrack: "menswear",
          sizingNotes: "",
          customRules: "",
        },
        items: [textileBelt, { ...textileBelt, id: "belt-textile-2" }],
      }),
    );

    expect(mergedSameFinishMd).toContain("### Need (2)");
    expect(mergedSameFinishMd).toContain(
      `- **Black Belt ×2** (Accessories) — Black · Woven & Web · Year-Round — ${textileBeltGuide}`,
    );
    expect(mergedSameFinishMd).not.toMatch(/#[0-9A-Fa-f]{6}/);
    expect(mergedSameFinishMd).not.toMatch(/Wear for:/i);
  });
});

describe("buildItemShoppingContextMarkdown", () => {
  function makeBriefItem(overrides: Partial<WardrobeItem>): WardrobeItem {
    return {
      id: "brief-button-down",
      title: "Soft White Button-Down Shirt",
      category: "Base Tops",
      garmentType: "button-down",
      colorName: "Soft White",
      colorHex: "#EFEDE8",
      season: "Year-Round",
      status: "Need",
      notes: "",
      ...overrides,
    };
  }

  function makeBriefProfile(
    overrides: Partial<ReferenceProfile> = {},
  ): ReferenceProfile {
    return {
      activePaletteId: "mid-cool",
      wardrobeTrack: "menswear",
      sizingNotes: "",
      customRules: "",
      ...overrides,
    };
  }

  const briefCoverage = {
    lounge: "1-2-days",
    everyday: "3-5-days",
    "smart-casual": "1-2-days",
    "business-casual": "rarely",
    formal: "never",
  } as const;

  it("renders the full single-item brief for a clothing item with zero hex leakage", () => {
    const md = buildItemShoppingContextMarkdown(
      makeBriefItem({
        notes: "Try Uniqlo first\r\n\nthen check J.Crew sales",
      }),
      makeBriefProfile({
        starterRoutine: { coverage: briefCoverage, climate: "four-season" },
        categorySizes: {
          "Base Tops": '  L · 22.5" pit-to-pit  ',
          Bottoms: "32×30",
        },
        sizingNotes:
          "Athletic thighs, prefer mid-rise; size up in Italian knitwear",
        customRules: "Natural fibers only; skip dry-clean-only casual shirts",
      }),
    );

    // Leading/trailing whitespace on the saved size proves getCategorySize
    // trimming flows through; only the item's own category size renders.
    expect(md).toBe(
      `# Lesswear Shopping Brief: Soft White Button-Down Shirt

## Item
- **Status:** Need
- **Type:** Base Tops · Button-Down Shirt
- **Color:** Soft White — Chalk or matte washed white — just off stark white with cool/gray undertone (skip glossy optic white, warm ecru/bone, or tan-flecked oatmeal).
- **Retail Names:** Chalk, Chalk White, Washed White
- **Match Note:** Undertone and mutedness matter most — a shade lighter or darker still works on everyday basics. White-background photos often read lighter than the real garment; check the color label and fabric close-up.
- **Store Tip:** Hard to find off the rack; White is the closest staple — Matte Oxford basketweave, naturally softer than poplin.
- **Season:** Year-Round
- **Fabric & Fit:** Classic basketweave Oxford cloth (OCBD) or crisp cotton poplin button-down with a soft collar roll; works tucked or untucked.
- **Notes:**
  - Try Uniqlo first
  - then check J.Crew sales

## Sizing & Rules
- **Wardrobe Track:** Menswear
- **Climate:** Four-Season
- **Wear Mix:** Lounge 1–2 days · Everyday 3–5 days · Smart Casual 1–2 days · Business Casual Rarely
- **Base Tops Size:** L · 22.5" pit-to-pit
- **Sizing:** Athletic thighs, prefer mid-rise; size up in Italian knitwear
- **Personal Style Rules:** Natural fibers only; skip dry-clean-only casual shirts

## Palette Guardrails: Classic Cool (Cool · Mid · Muted)
- **Pairs With:** Navy, Charcoal, Olive, Dark Brown (anchors) · Soft White, Stone, Light Blue, Pine Green (tops & layers)
- **Avoid:** Warm Rust / Mustard / Camel, Neons
- **Use with Care:** Stark Optic White (matte weaves/layering), Jet Black (formalwear only)
- **Metal Tone:** Silver & White Gold
- **Leather Tone:** Dark Brown`,
    );
    expect(md).toContain(
      "- **Notes:**\n  - Try Uniqlo first\n  - then check J.Crew sales",
    );
    expect(md).not.toMatch(/#[0-9A-Fa-f]{6}/);
    expect(md).not.toMatch(/Wear for:/i);
  });

  it("omits Use with Care for crisp-cool in single-item briefs with zero hex leakage", () => {
    const crispCoolBriefMd = buildItemShoppingContextMarkdown(
      makeBriefItem({
        colorName: "Crisp White",
        colorHex: "#F5F7FA",
        title: "Crisp White Dress Shirt",
        garmentType: "dress-shirt",
      }),
      makeBriefProfile({
        activePaletteId: "crisp-cool",
      }),
    );

    expect(crispCoolBriefMd).toContain(
      "## Palette Guardrails: Crisp Cool (Cool · High Contrast · Clear)",
    );
    expect(crispCoolBriefMd).toContain(
      "- **Avoid:** Muddy Browns, Washed-Out Pastels",
    );
    expect(crispCoolBriefMd).not.toContain("- **Use with Care:**");
    expect(crispCoolBriefMd).not.toContain("Use with Care");
    expect(crispCoolBriefMd).not.toMatch(/#[0-9A-Fa-f]{6}/);
    expect(crispCoolBriefMd).not.toMatch(/Wear for:/i);
  });

  it("renders an unedited no-show sock brief with pair-gap status, suppressed color, and sock guidance", () => {
    const md = buildItemShoppingContextMarkdown(
      makeBriefItem({
        id: "brief-noshow",
        title: "Black No-Show Socks",
        category: "Accessories",
        garmentType: "no-show-socks",
        colorName: "Black",
        colorHex: "#1C1E21",
        season: "Year-Round",
        status: "Need",
        notes: "",
        ownedCount: 3,
        targetCount: 4,
      }),
      makeBriefProfile({
        starterRoutine: { coverage: briefCoverage, climate: "four-season" },
      }),
    );

    expect(md).toContain("# Lesswear Shopping Brief: Black No-Show Socks");
    expect(md).toContain(
      "- **Status:** Need — buy 1 more pair (3 owned / 4 target)",
    );
    expect(md).toContain("- **Type:** Accessories · No-Show Socks");
    // The unedited no-show placeholder shade is not a shopping requirement.
    expect(md).not.toContain("- **Color:**");
    expect(md).not.toContain("- **Retail Names:**");
    expect(md).not.toContain("- **Match Note:**");
    expect(md).not.toContain("**Accessories Size:**");
    expect(md).toContain(
      `- **Fabric & Fit:** ${SOCK_NOTE_BY_TYPE["no-show-socks"]}`,
    );
    expect(md).not.toContain("**Notes:**");
    expect(md).not.toMatch(/#[0-9A-Fa-f]{6}/);
    expect(md).not.toMatch(/Wear for:/i);
  });

  it("renders the color requirement for a user-picked (colorEdited) no-show shade", () => {
    const md = buildItemShoppingContextMarkdown(
      makeBriefItem({
        id: "brief-noshow-edited",
        title: "Black No-Show Socks",
        category: "Accessories",
        garmentType: "no-show-socks",
        colorName: "Black",
        colorHex: "#1C1E21",
        season: "Year-Round",
        status: "Need",
        notes: "",
        colorEdited: true,
        ownedCount: 0,
        targetCount: 2,
      }),
      makeBriefProfile(),
    );

    expect(md).toContain(
      `- **Color:** Black — ${SWATCH_CATALOG.black.rackCue}`,
    );
    expect(md).not.toMatch(/#[0-9A-Fa-f]{6}/);
    expect(md).not.toMatch(/Wear for:/i);
  });

  it("keeps the plain status for Upgrade items", () => {
    const md = buildItemShoppingContextMarkdown(
      makeBriefItem({ status: "Upgrade" }),
      makeBriefProfile(),
    );
    expect(md).toContain("- **Status:** Upgrade");
    expect(md).not.toContain("buy ");
    expect(md).not.toMatch(/#[0-9A-Fa-f]{6}/);
    expect(md).not.toMatch(/Wear for:/i);
  });

  it("falls back to the garment label for a blank title", () => {
    const md = buildItemShoppingContextMarkdown(
      makeBriefItem({ title: "   " }),
      makeBriefProfile(),
    );
    expect(md).toContain(
      `# Lesswear Shopping Brief: ${GARMENT_LABEL_BY_TYPE["button-down"]}`,
    );
    expect(md).not.toMatch(/#[0-9A-Fa-f]{6}/);
    expect(md).not.toMatch(/Wear for:/i);
  });

  it("filters unedited legacy seeded notes and keeps notesEdited text as user content", () => {
    const legacyNote = shoppingGuide.resolveGarmentGuide(
      "sweater",
      "Charcoal",
      "menswear",
    );
    expect(legacyNote).not.toBeNull();
    const legacySweater = (overrides: Partial<WardrobeItem> = {}) =>
      makeBriefItem({
        id: "brief-legacy-sweater",
        title: "Legacy Charcoal Sweater",
        category: "Layers & Outerwear",
        garmentType: "sweater",
        colorName: "Charcoal",
        colorHex: "#363B40",
        season: "Cold",
        status: "Need",
        notes: legacyNote ?? "",
        ...overrides,
      });

    const uneditedMd = buildItemShoppingContextMarkdown(
      legacySweater(),
      makeBriefProfile(),
    );
    expect(uneditedMd).not.toContain("**Notes:**");

    const editedMd = buildItemShoppingContextMarkdown(
      legacySweater({ notesEdited: true }),
      makeBriefProfile(),
    );
    expect(editedMd).toContain(`- **Notes:** ${legacyNote}`);
    expect(uneditedMd).not.toMatch(/#[0-9A-Fa-f]{6}/);
    expect(uneditedMd).not.toMatch(/Wear for:/i);
    expect(editedMd).not.toMatch(/#[0-9A-Fa-f]{6}/);
    expect(editedMd).not.toMatch(/Wear for:/i);
  });

  it("omits profile-driven bullets per the omission matrix while Sizing & Rules always renders", () => {
    const noRoutineMd = buildItemShoppingContextMarkdown(
      makeBriefItem({}),
      makeBriefProfile(),
    );
    expect(noRoutineMd).toContain("- **Wardrobe Track:** Menswear");
    expect(noRoutineMd).not.toContain("**Climate:**");
    expect(noRoutineMd).not.toContain("**Wear Mix:**");

    const allNeverMd = buildItemShoppingContextMarkdown(
      makeBriefItem({}),
      makeBriefProfile({
        starterRoutine: {
          coverage: {
            lounge: "never",
            everyday: "never",
            "smart-casual": "never",
            "business-casual": "never",
            formal: "never",
          },
          climate: "four-season",
        },
      }),
    );
    expect(allNeverMd).toContain("**Climate:** Four-Season");
    expect(allNeverMd).not.toContain("**Wear Mix:**");

    const blankRulesMd = buildItemShoppingContextMarkdown(
      makeBriefItem({}),
      makeBriefProfile({ sizingNotes: "  ", customRules: "" }),
    );
    expect(blankRulesMd).toContain("- **Wardrobe Track:** Menswear");
    expect(blankRulesMd).not.toContain("**Sizing:**");
    expect(blankRulesMd).not.toContain("**Personal Style Rules:**");

    const defaultTuningMd = buildItemShoppingContextMarkdown(
      makeBriefItem({}),
      makeBriefProfile(),
    );
    expect(defaultTuningMd).not.toContain("**Color Feel:**");

    const vividMd = buildItemShoppingContextMarkdown(
      makeBriefItem({}),
      makeBriefProfile({
        paletteVibrancy: "vivid",
        paletteHarmony: "contrast",
      }),
    );
    expect(vividMd).toContain(
      "- **Color Feel:** Bright pop · Playful contrast",
    );

    for (const matrixMd of [
      noRoutineMd,
      allNeverMd,
      blankRulesMd,
      defaultTuningMd,
      vividMd,
    ]) {
      expect(matrixMd).not.toMatch(/#[0-9A-Fa-f]{6}/);
      expect(matrixMd).not.toMatch(/Wear for:/i);
    }
  });

  it("renders off-palette colors with catalog cues and uncataloged custom colors without a trailing dash", () => {
    // Issue #187: the spec named Tan/#946D46 as cue-less, but
    // SWATCH_CATALOG.tan.hex is exactly #946D46 — the live table wins, so
    // Tan renders with its catalog cue (same as the parent list).
    const tanMd = buildItemShoppingContextMarkdown(
      makeBriefItem({ colorName: "Tan", colorHex: "#946D46" }),
      makeBriefProfile(),
    );
    expect(tanMd).toContain(
      "- **Color:** Tan — Cognac, saddle leather, or warm medium brown.",
    );

    // The approved null-cue branch: an uncataloged custom color renders the
    // bare label with no trailing " — " and no invented cue copy.
    const customMd = buildItemShoppingContextMarkdown(
      makeBriefItem({ colorName: "Sea Glass", colorHex: "#7FB3A8" }),
      makeBriefProfile(),
    );
    expect(customMd).toContain("- **Color:** Sea Glass\n");
    expect(customMd).not.toMatch(/#[0-9A-Fa-f]{6}/);
    expect(customMd).not.toMatch(/Wear for:/i);
    expect(tanMd).not.toMatch(/#[0-9A-Fa-f]{6}/);
    expect(tanMd).not.toMatch(/Wear for:/i);
  });

  it("renders retail stand-in cues and material-domain rack cues in both single-item and full exports with zero hex leakage (#191)", () => {
    const whiteDressShirt = makeBriefItem({
      id: "reduced-dress-shirt",
      title: "White Dress Shirt",
      category: "Base Tops",
      garmentType: "dress-shirt",
      colorName: "White",
      colorHex: SWATCH_CATALOG.white.hex,
      season: "Year-Round",
      status: "Need",
      notes: "",
    });
    const navyJoggers = makeItem({
      id: "reduced-joggers",
      title: "Navy Joggers",
      category: "Bottoms",
      garmentType: "joggers",
      colorName: "Navy",
      colorHex: SWATCH_CATALOG.navy.hex,
      season: "Cold",
      status: "Need",
      notes: "",
    });

    const singleMd = buildItemShoppingContextMarkdown(
      whiteDressShirt,
      makeBriefProfile({ activePaletteId: "light-cool" }),
    );
    expect(singleMd).toContain(
      "- **Color:** White (retail stand-in for Soft White) — Matte pinpoint Oxford, fine twill, or herringbone over glossy poplin.",
    );
    expect(singleMd).not.toMatch(/#[0-9A-Fa-f]{6}/);

    const listMd = buildShoppingContextMarkdown(
      makeState({
        profile: {
          activePaletteId: "light-cool",
          wardrobeTrack: "menswear",
          sizingNotes: "",
          customRules: "",
        },
        items: [whiteDressShirt, navyJoggers],
      }),
    );
    expect(listMd).toContain("White (retail stand-in for Soft White)");
    expect(listMd).toContain("Navy (retail stand-in for Slate Blue)");
    expect(listMd).toContain(
      "- **White:** Matte pinpoint Oxford, fine twill, or herringbone over glossy poplin.",
    );
    expect(listMd).toContain(
      "- **Navy:** Heathered or marled navy fleece or French terry.",
    );
    expect(listMd).not.toMatch(/#[0-9A-Fa-f]{6}/);

    const whiteCrewneckTee = makeBriefItem({
      id: "reduced-crewneck-tee",
      title: "White Crewneck Tee",
      category: "Base Tops",
      garmentType: "crewneck-tee",
      colorName: "White",
      colorHex: SWATCH_CATALOG.white.hex,
      season: "Year-Round",
      status: "Need",
      notes: "",
    });
    const teeBrief = buildItemShoppingContextMarkdown(
      whiteCrewneckTee,
      makeBriefProfile({ activePaletteId: "light-cool" }),
    );
    const teeCue =
      "Heavyweight, slub, garment-dyed, or ribbed matte cotton white; lean on layering instead of stark dark contrast.";
    expect(teeBrief).toContain(
      `- **Color:** White (retail stand-in for Soft White) — ${teeCue}`,
    );
    expect(teeBrief.split(teeCue).length - 1).toBe(1);
    expect(teeBrief).not.toContain("- **Store Tip:**");
    expect(teeBrief).not.toContain("- **Workable Fallback:**");
    expect(teeBrief).not.toMatch(/#[0-9A-Fa-f]{6}/);
  });

  it("renders a recorded-fallback stand-in in the single-item Brief with zero hex leakage (#228)", () => {
    const briefMd = buildItemShoppingContextMarkdown(
      makeBriefItem({
        id: "brief-standin-chinos",
        title: "Stone Chinos",
        category: "Bottoms",
        garmentType: "chinos",
        colorName: "Stone",
        colorHex: SWATCH_CATALOG.stone.hex,
        colorEdited: true,
        colorFallbackFrom: "Taupe",
      }),
      makeBriefProfile({ activePaletteId: "light-cool" }),
    );
    expect(briefMd).toContain("- **Color:** Stone (retail stand-in for Taupe)");
    expect(briefMd).not.toMatch(/#[0-9A-Fa-f]{6}/);

    const plainMd = buildItemShoppingContextMarkdown(
      makeBriefItem({
        id: "brief-plain-chinos",
        title: "Stone Chinos",
        category: "Bottoms",
        garmentType: "chinos",
        colorName: "Stone",
        colorHex: SWATCH_CATALOG.stone.hex,
        colorEdited: true,
      }),
      makeBriefProfile({ activePaletteId: "light-cool" }),
    );
    expect(plainMd).not.toContain("retail stand-in");
  });

  it("renders recorded-fallback stand-ins in both exports and keeps unprovenanced hexes plain (#228)", () => {
    const standInChinos = makeItem({
      id: "standin-stone-chinos",
      title: "Stone Chinos",
      category: "Bottoms",
      garmentType: "chinos",
      colorName: "Stone",
      colorHex: SWATCH_CATALOG.stone.hex,
      season: "Year-Round",
      status: "Need",
      notes: "",
      colorEdited: true,
      colorFallbackFrom: "Taupe",
    });
    const plainChinos = makeItem({
      id: "plain-stone-chinos",
      title: "Stone Chinos",
      category: "Bottoms",
      garmentType: "chinos",
      colorName: "Stone",
      colorHex: SWATCH_CATALOG.stone.hex,
      season: "Year-Round",
      status: "Need",
      notes: "",
      colorEdited: true,
    });

    const listMd = buildShoppingContextMarkdown(
      makeState({
        profile: {
          activePaletteId: "light-cool",
          wardrobeTrack: "menswear",
          sizingNotes: "",
          customRules: "",
        },
        items: [standInChinos],
      }),
    );
    expect(listMd).toContain("Stone (retail stand-in for Taupe)");
    expect(listMd).not.toMatch(/#[0-9A-Fa-f]{6}/);

    // The same hex without the field keeps plain off-palette copy.
    const plainListMd = buildShoppingContextMarkdown(
      makeState({
        profile: {
          activePaletteId: "light-cool",
          wardrobeTrack: "menswear",
          sizingNotes: "",
          customRules: "",
        },
        items: [plainChinos],
      }),
    );
    expect(plainListMd).not.toContain("retail stand-in");
    expect(plainListMd).toContain("(Bottoms");

    // Stale provenance on a disabled-reduction garment degrades too.
    const staleOxfords = makeItem({
      id: "stale-stone-oxfords",
      title: "Stone Oxfords",
      category: "Shoes",
      garmentType: "oxfords",
      colorName: "Stone",
      colorHex: SWATCH_CATALOG.stone.hex,
      season: "Year-Round",
      status: "Need",
      notes: "",
      colorFallbackFrom: "Taupe",
    });
    const staleListMd = buildShoppingContextMarkdown(
      makeState({
        profile: {
          activePaletteId: "light-cool",
          wardrobeTrack: "menswear",
          sizingNotes: "",
          customRules: "",
        },
        items: [staleOxfords],
      }),
    );
    expect(staleListMd).not.toContain("retail stand-in");
  });

  it("keeps distinct material-domain cues separate for matching non-palette colors regardless of item order", () => {
    const whiteDressShirt = makeItem({
      id: "white-dress-shirt",
      title: "White Dress Shirt",
      category: "Base Tops",
      garmentType: "dress-shirt",
      colorName: "White",
      colorHex: SWATCH_CATALOG.white.hex,
      season: "Year-Round",
      status: "Need",
      notes: "",
    });
    const whiteSneakers = makeItem({
      id: "white-sneakers",
      title: "White Sneakers",
      category: "Shoes",
      garmentType: "sneakers",
      colorName: "White",
      colorHex: SWATCH_CATALOG.white.hex,
      season: "Year-Round",
      status: "Need",
      notes: "",
    });

    const extractRackGuide = (items: WardrobeItem[]) => {
      const md = buildShoppingContextMarkdown(
        makeState({
          profile: {
            activePaletteId: "light-cool",
            wardrobeTrack: "menswear",
            sizingNotes: "",
            customRules: "",
          },
          items,
        }),
      );
      expect(md).not.toMatch(/#[0-9A-Fa-f]{6}/);
      const start = md.indexOf("### Rack-Match Guide");
      const end = md.indexOf("## Shopping List");
      return md.slice(start, end);
    };

    const shirtFirst = extractRackGuide([whiteDressShirt, whiteSneakers]);
    const sneakersFirst = extractRackGuide([whiteSneakers, whiteDressShirt]);

    expect(shirtFirst).toBe(sneakersFirst);
    expect(shirtFirst).toContain(
      "- **White (Dress Shirt):** Matte pinpoint Oxford, fine twill, or herringbone over glossy poplin.",
    );
    expect(shirtFirst).toContain(
      "- **White (Sneakers):** Matte leather or canvas white.",
    );
  });

  it("renders Brushed Steel watch, suede Taupe belt, and woven Navy belt with finish guides, material cues, and zero hex tokens (#192)", () => {
    const brushedSteelWatch = makeBriefItem({
      id: "brief-brushed-steel-watch",
      title: "Brushed Steel Watch",
      category: "Accessories",
      garmentType: "watch",
      colorName: "Brushed Steel",
      colorHex: SWATCH_CATALOG["brushed-steel"].hex,
      season: "Year-Round",
      status: "Need",
      notes: "",
    });
    const taupeBelt = makeBriefItem({
      id: "brief-taupe-belt",
      title: "Taupe Belt",
      category: "Accessories",
      garmentType: "belt",
      colorName: "Taupe",
      colorHex: SWATCH_CATALOG.taupe.hex,
      season: "Year-Round",
      status: "Need",
      notes: "",
    });
    const navyBelt = makeBriefItem({
      id: "brief-navy-belt",
      title: "Navy Belt",
      category: "Accessories",
      garmentType: "belt",
      colorName: "Navy",
      colorHex: SWATCH_CATALOG.navy.hex,
      season: "Year-Round",
      status: "Need",
      notes: "",
    });

    const metalWatchGuide = shoppingGuide.resolveGarmentGuide(
      "watch",
      "Brushed Steel",
      "menswear",
    );
    const suedeBeltGuide = shoppingGuide.resolveGarmentGuide(
      "belt",
      "Taupe",
      "menswear",
    );
    const wovenBeltGuide = shoppingGuide.resolveGarmentGuide(
      "belt",
      "Navy",
      "menswear",
    );
    expect(metalWatchGuide).toContain("Milanese mesh bracelet");
    expect(suedeBeltGuide).toContain("brushed suede belt");
    expect(wovenBeltGuide).toContain(
      "woven, braided, or heavyweight cotton-web",
    );

    const watchBrief = buildItemShoppingContextMarkdown(
      brushedSteelWatch,
      makeBriefProfile({ activePaletteId: "mid-cool" }),
    );
    expect(watchBrief).toContain(
      `- **Color:** Brushed Steel — ${SWATCH_CATALOG["brushed-steel"].rackCue}`,
    );
    expect(watchBrief).toContain(`- **Fabric & Fit:** ${metalWatchGuide}`);
    expect(watchBrief).not.toMatch(/#[0-9A-Fa-f]{6}/);

    const taupeBeltBrief = buildItemShoppingContextMarkdown(
      taupeBelt,
      makeBriefProfile({ activePaletteId: "mid-cool" }),
    );
    expect(taupeBeltBrief).toContain(
      "- **Color:** Taupe — Brushed taupe suede strap matched to suede footwear.",
    );
    expect(taupeBeltBrief).toContain(`- **Fabric & Fit:** ${suedeBeltGuide}`);
    expect(taupeBeltBrief).not.toMatch(/#[0-9A-Fa-f]{6}/);

    const navyBeltBrief = buildItemShoppingContextMarkdown(
      navyBelt,
      makeBriefProfile({ activePaletteId: "mid-cool" }),
    );
    expect(navyBeltBrief).toContain(
      "- **Color:** Navy — Woven, braided, or cotton-web navy belt.",
    );
    expect(navyBeltBrief).toContain(`- **Fabric & Fit:** ${wovenBeltGuide}`);
    expect(navyBeltBrief).not.toMatch(/#[0-9A-Fa-f]{6}/);

    const listMd = buildShoppingContextMarkdown(
      makeState({
        profile: {
          activePaletteId: "mid-cool",
          wardrobeTrack: "menswear",
          sizingNotes: "",
          customRules: "",
        },
        items: [brushedSteelWatch, taupeBelt, navyBelt],
      }),
    );
    expect(listMd).toContain(
      `- **Brushed Steel:** ${SWATCH_CATALOG["brushed-steel"].rackCue}`,
    );
    expect(listMd).toContain(
      "- **Taupe:** Brushed taupe suede strap matched to suede footwear.",
    );
    expect(listMd).toContain(
      `- **Brushed Steel Watch** (Accessories) — Brushed Steel · Year-Round — ${metalWatchGuide}`,
    );
    expect(listMd).toContain(
      `- **Taupe Belt** (Accessories) — Taupe · Year-Round — ${suedeBeltGuide}`,
    );
    expect(listMd).toContain(
      `- **Navy Belt** (Accessories) — Navy · Year-Round — ${wovenBeltGuide}`,
    );
    expect(listMd).not.toMatch(/#[0-9A-Fa-f]{6}/);

    // On a palette without Navy (mid-warm), the Shopping List Rack-Match Guide
    // surfaces the belt material-domain cue directly for Navy.
    const warmListMd = buildShoppingContextMarkdown(
      makeState({
        profile: {
          activePaletteId: "mid-warm",
          wardrobeTrack: "menswear",
          sizingNotes: "",
          customRules: "",
        },
        items: [navyBelt],
      }),
    );
    expect(warmListMd).toContain(
      "- **Navy:** Woven, braided, or cotton-web navy belt.",
    );
    expect(warmListMd).not.toMatch(/#[0-9A-Fa-f]{6}/);
  });

  it("suppresses the historical gender-neutral watch note unless notesEdited is true (#192)", () => {
    const legacyWatchNote =
      "36mm brushed steel case with a clean legible dial and quick-release strap for everyday and formal wear.";
    const uneditedWatch = makeBriefItem({
      id: "legacy-watch",
      title: "Brushed Steel Watch",
      category: "Accessories",
      garmentType: "watch",
      colorName: "Brushed Steel",
      colorHex: SWATCH_CATALOG["brushed-steel"].hex,
      notes: legacyWatchNote,
    });
    const editedWatch = { ...uneditedWatch, notesEdited: true as const };

    const uneditedMd = buildShoppingContextMarkdown(
      makeState({
        profile: {
          activePaletteId: "mid-cool",
          wardrobeTrack: "gender-neutral",
          sizingNotes: "",
          customRules: "",
        },
        items: [uneditedWatch],
      }),
    );
    expect(uneditedMd).not.toContain(`Notes: ${legacyWatchNote}`);

    const editedMd = buildShoppingContextMarkdown(
      makeState({
        profile: {
          activePaletteId: "mid-cool",
          wardrobeTrack: "gender-neutral",
          sizingNotes: "",
          customRules: "",
        },
        items: [editedWatch],
      }),
    );
    expect(editedMd).toContain(`Notes: ${legacyWatchNote}`);
  });

  it("throws on a Need sock item missing owned/target counts", () => {
    expect(() =>
      buildItemShoppingContextMarkdown(
        makeBriefItem({
          id: "brief-crew",
          category: "Accessories",
          garmentType: "crew-socks",
          colorName: "Charcoal",
          colorHex: "#363B40",
          ownedCount: undefined,
          targetCount: undefined,
        }),
        makeBriefProfile(),
      ),
    ).toThrow(/missing owned\/target counts/);
  });

  it("renders Material bullet, finish-aware cue, and textile Fabric & Fit copy for explicit finish on a Black watch while omitting Material when finish is undefined", () => {
    const textileWatchGuide = shoppingGuide.resolveGarmentGuide(
      "watch",
      "Black",
      "menswear",
      "textile",
    );
    expect(textileWatchGuide).not.toBeNull();

    const baseBlackWatch = makeBriefItem({
      id: "brief-black-watch",
      title: "Black Watch",
      category: "Accessories",
      garmentType: "watch",
      colorName: "Black",
      colorHex: SWATCH_CATALOG.black.hex,
      season: "Year-Round",
      status: "Need",
      notes: "",
    });

    const textileBrief = buildItemShoppingContextMarkdown(
      { ...baseBlackWatch, finish: "textile" },
      makeBriefProfile({ activePaletteId: "crisp-cool" }),
    );
    expect(textileBrief).toContain("- **Material:** Nylon & Sport");
    expect(textileBrief).toContain(
      "- **Color:** Black — Matte black nylon, NATO, perlon, or fluoroelastomer watch strap.",
    );
    expect(textileBrief).toContain(`- **Fabric & Fit:** ${textileWatchGuide}`);
    expect(textileBrief).not.toMatch(/#[0-9A-Fa-f]{6}/);
    expect(textileBrief).not.toMatch(/Wear for:/i);

    const omittedFinishBrief = buildItemShoppingContextMarkdown(
      baseBlackWatch,
      makeBriefProfile({ activePaletteId: "crisp-cool" }),
    );
    expect(omittedFinishBrief).not.toContain("- **Material:**");
    expect(omittedFinishBrief).not.toMatch(/#[0-9A-Fa-f]{6}/);
    expect(omittedFinishBrief).not.toMatch(/Wear for:/i);
  });

  it("applies explicit finish before reduction cue overrides in both full export Rack-Match Guide and single-item Store Tip", () => {
    const whiteSuedeSneakers = makeBriefItem({
      id: "white-suede-sneakers",
      title: "White Suede Sneakers",
      category: "Shoes",
      garmentType: "sneakers",
      colorName: "White",
      colorHex: SWATCH_CATALOG.white.hex,
      season: "Year-Round",
      status: "Need",
      notes: "",
      finish: "suede",
    });

    const fullMd = buildShoppingContextMarkdown(
      makeState({
        profile: {
          ...makeState().profile,
          activePaletteId: "light-warm",
        },
        items: [whiteSuedeSneakers],
      }),
    );
    expect(fullMd).toContain("- **White:** Brushed white suede trainer upper.");
    expect(fullMd).not.toContain("Matte leather or canvas white.");
    expect(fullMd).not.toMatch(/#[0-9A-Fa-f]{6}/);

    const skyBlueSuedeSneakers = makeBriefItem({
      id: "sky-blue-suede-sneakers",
      title: "Sky Blue Sneakers",
      category: "Shoes",
      garmentType: "sneakers",
      colorName: "Sky Blue",
      colorHex: SWATCH_CATALOG["sky-blue"].hex,
      season: "Warm",
      status: "Need",
      notes: "",
      finish: "suede",
    });

    const briefMd = buildItemShoppingContextMarkdown(
      skyBlueSuedeSneakers,
      makeBriefProfile({ activePaletteId: "light-warm" }),
    );
    expect(briefMd).toContain("- **Material:** Suede");
    expect(briefMd).toContain(
      "- **Store Tip:** Hard to find off the rack; White is the closest staple — Brushed white suede trainer upper.",
    );
    expect(briefMd).not.toContain("Matte leather or canvas white.");
    expect(briefMd).not.toMatch(/#[0-9A-Fa-f]{6}/);
    expect(briefMd).not.toMatch(/Wear for:/i);
  });

  it("renders Match Note and Retail Names for populated swatches and omits Retail Names cleanly without blank lines when absent", () => {
    const matchNoteLine =
      "- **Match Note:** Undertone and mutedness matter most — a shade lighter or darker still works on everyday basics. White-background photos often read lighter than the real garment; check the color label and fabric close-up.";

    const lightGrayTeeMd = buildItemShoppingContextMarkdown(
      makeBriefItem({
        id: "brief-light-gray-tee",
        title: "Light Gray Crewneck Tee",
        category: "Base Tops",
        garmentType: "crewneck-tee",
        colorName: "Light Gray",
        colorHex: SWATCH_CATALOG["light-gray"].hex,
      }),
      makeBriefProfile({ activePaletteId: "light-cool" }),
    );
    expect(lightGrayTeeMd).toContain(
      `- **Color:** Light Gray — ${SWATCH_CATALOG["light-gray"].rackCue}\n- **Retail Names:** Heather Gray, Heathered Gray, Athletic Heather, Silver Gray\n${matchNoteLine}`,
    );
    expect(lightGrayTeeMd).not.toMatch(/#[0-9A-Fa-f]{6}/);
    expect(lightGrayTeeMd).not.toMatch(/\boklch\b|\boklab\b|\bAI\b|\bagent\b/i);

    const charcoalMd = buildItemShoppingContextMarkdown(
      makeBriefItem({
        id: "brief-charcoal-tee",
        title: "Charcoal Crewneck Tee",
        garmentType: "crewneck-tee",
        colorName: "Charcoal",
        colorHex: SWATCH_CATALOG.charcoal.hex,
      }),
      makeBriefProfile({ activePaletteId: "light-cool" }),
    );
    expect(charcoalMd).toContain(
      `- **Retail Names:** Dark Heather Gray, Graphite, Carbon\n${matchNoteLine}`,
    );

    const dustyBlueMd = buildItemShoppingContextMarkdown(
      makeBriefItem({
        id: "brief-dusty-blue-shirt",
        title: "Dusty Blue Button-Down Shirt",
        colorName: "Dusty Blue",
        colorHex: SWATCH_CATALOG["dusty-blue"].hex,
      }),
      makeBriefProfile({ activePaletteId: "light-cool" }),
    );
    expect(dustyBlueMd).toContain(
      `- **Retail Names:** Cadet Blue, Denim Blue, Washed Blue, Faded Blue\n${matchNoteLine}`,
    );

    const coolOliveMd = buildItemShoppingContextMarkdown(
      makeBriefItem({
        id: "brief-cool-olive",
        title: "Olive Chinos",
        category: "Bottoms",
        garmentType: "chinos",
        colorName: "Olive",
        colorHex: SWATCH_CATALOG["cool-olive"].hex,
      }),
      makeBriefProfile({ activePaletteId: "mid-cool" }),
    );
    const warmOliveMd = buildItemShoppingContextMarkdown(
      makeBriefItem({
        id: "brief-warm-olive",
        title: "Olive Chinos",
        category: "Bottoms",
        garmentType: "chinos",
        colorName: "Olive",
        colorHex: SWATCH_CATALOG["warm-olive"].hex,
      }),
      makeBriefProfile({ activePaletteId: "mid-warm" }),
    );
    expect(coolOliveMd).toContain(
      "- **Retail Names:** Olive Gray, Loden Green, Cypress",
    );
    expect(warmOliveMd).toContain(
      "- **Retail Names:** Army Green, Olive Drab, Moss Green, Fatigue Green",
    );

    for (const omittedItem of [
      makeBriefItem({
        id: "brief-steel-watch",
        title: "Brushed Steel Watch",
        category: "Accessories",
        garmentType: "watch",
        colorName: "Brushed Steel",
        colorHex: SWATCH_CATALOG["brushed-steel"].hex,
      }),
      makeBriefItem({
        id: "brief-dusty-teal-sweater",
        title: "Dusty Teal Sweater",
        category: "Layers & Outerwear",
        garmentType: "sweater",
        colorName: "Dusty Teal",
        colorHex: SWATCH_CATALOG["dusty-teal"].hex,
      }),
      makeBriefItem({
        id: "brief-custom-sea-glass",
        title: "Sea Glass Sweater",
        category: "Layers & Outerwear",
        garmentType: "sweater",
        colorName: "Sea Glass",
        colorHex: "#7FB3A8",
      }),
    ]) {
      const md = buildItemShoppingContextMarkdown(
        omittedItem,
        makeBriefProfile({ activePaletteId: "light-cool" }),
      );
      expect(md, omittedItem.id).not.toContain("- **Retail Names:**");
      expect(md, omittedItem.id).toContain(`\n${matchNoteLine}\n`);
      const colorLineIdx = md.indexOf("- **Color:**");
      const matchNoteIdx = md.indexOf(matchNoteLine);
      expect(matchNoteIdx, omittedItem.id).toBeGreaterThan(colorLineIdx);
      expect(
        md.slice(colorLineIdx, matchNoteIdx),
        omittedItem.id,
      ).not.toContain("\n\n");
    }
  });

  it("renders the revised Taupe chinos cue and Match Note for a Need item with zero hex leakage (#229)", () => {
    const md = buildItemShoppingContextMarkdown(
      makeBriefItem({
        id: "brief-taupe-chinos",
        title: "Taupe Chinos",
        category: "Bottoms",
        garmentType: "chinos",
        colorName: "Taupe",
        colorHex: SWATCH_CATALOG.taupe.hex,
      }),
      makeBriefProfile({ activePaletteId: "mid-cool" }),
    );

    expect(md).toContain(
      "- **Color:** Taupe — Mushroom or muted gray-brown — mid-tone like pewter, lighter than dark brown (skip orange-tan).",
    );
    expect(md).toContain(
      "- **Match Note:** Undertone and mutedness matter most — a shade lighter or darker still works on everyday basics. White-background photos often read lighter than the real garment; check the color label and fabric close-up.",
    );
    expect(md).not.toMatch(/#[0-9A-Fa-f]{6}/);
  });

  it("emits Workable Fallback directly after Match Note for finish-mitigated stark-white cautions without duplicating Store Tip", () => {
    const matchNoteLine =
      "- **Match Note:** Undertone and mutedness matter most — a shade lighter or darker still works on everyday basics. White-background photos often read lighter than the real garment; check the color label and fabric close-up.";
    const jargonPattern = /\boklch\b|\boklab\b|\bAI\b|\bagent\b/i;

    const emittedCases: readonly {
      readonly label: string;
      readonly item: WardrobeItem;
      readonly profile: ReferenceProfile;
      readonly expectedFallback: string;
    }[] = [
      {
        label: "light-cool Soft White short-sleeve-shirt",
        item: makeBriefItem({
          id: "wf-lc-ss",
          title: "Soft White Short-Sleeve Button-Up",
          garmentType: "short-sleeve-shirt",
          season: "Warm",
        }),
        profile: makeBriefProfile({ activePaletteId: "light-cool" }),
        expectedFallback:
          "- **Workable Fallback:** White works in matte or textured weaves (slub linen, Oxford cloth) rather than glossy poplin.",
      },
      {
        label: "light-cool womenswear Soft White button-down",
        item: makeBriefItem({
          id: "wf-lc-w-bd",
          title: "Soft White Button-Down Shirt",
          garmentType: "button-down",
        }),
        profile: makeBriefProfile({
          activePaletteId: "light-cool",
          wardrobeTrack: "womenswear",
        }),
        expectedFallback:
          "- **Workable Fallback:** White works in matte or textured weaves (slub linen, Oxford cloth) rather than glossy poplin.",
      },
      {
        label: "light-cool Soft White long-sleeve-tee",
        item: makeBriefItem({
          id: "wf-lc-ls",
          title: "Soft White Long-Sleeve Tee",
          garmentType: "long-sleeve-tee",
        }),
        profile: makeBriefProfile({ activePaletteId: "light-cool" }),
        expectedFallback:
          "- **Workable Fallback:** White works in heavyweight, slub, garment-dyed, or ribbed matte cotton; layer to soften contrast.",
      },
      {
        label: "light-cool Soft White sneakers (default)",
        item: makeBriefItem({
          id: "wf-lc-snk",
          title: "Soft White Sneakers",
          category: "Shoes",
          garmentType: "sneakers",
        }),
        profile: makeBriefProfile({ activePaletteId: "light-cool" }),
        expectedFallback:
          "- **Workable Fallback:** White works in matte leather, suede, or canvas.",
      },
      {
        label: "light-cool Soft White sneakers (explicit suede)",
        item: makeBriefItem({
          id: "wf-lc-snk-suede",
          title: "Soft White Sneakers",
          category: "Shoes",
          garmentType: "sneakers",
          finish: "suede",
        }),
        profile: makeBriefProfile({ activePaletteId: "light-cool" }),
        expectedFallback:
          "- **Workable Fallback:** White works in matte or brushed finishes — Brushed white suede trainer upper.",
      },
      {
        label: "mid-warm Cream short-sleeve-shirt",
        item: makeBriefItem({
          id: "wf-mw-ss",
          title: "Cream Short-Sleeve Button-Up",
          garmentType: "short-sleeve-shirt",
          colorName: "Cream",
          colorHex: SWATCH_CATALOG.cream.hex,
          season: "Warm",
        }),
        profile: makeBriefProfile({ activePaletteId: "mid-warm" }),
        expectedFallback:
          "- **Workable Fallback:** White works in matte or textured weaves (slub linen, Oxford cloth) rather than glossy poplin.",
      },
      {
        label: "deep-warm Ivory short-sleeve-shirt",
        item: makeBriefItem({
          id: "wf-dw-ss",
          title: "Ivory Short-Sleeve Button-Up",
          garmentType: "short-sleeve-shirt",
          colorName: "Ivory",
          colorHex: SWATCH_CATALOG.ivory.hex,
          season: "Warm",
        }),
        profile: makeBriefProfile({ activePaletteId: "deep-warm" }),
        expectedFallback:
          "- **Workable Fallback:** White works in matte or textured weaves (slub linen, Oxford cloth) rather than glossy poplin.",
      },
      {
        label: "mid-warm Cream crewneck-tee",
        item: makeBriefItem({
          id: "wf-mw-tee",
          title: "Cream Crewneck Tee",
          garmentType: "crewneck-tee",
          colorName: "Cream",
          colorHex: SWATCH_CATALOG.cream.hex,
        }),
        profile: makeBriefProfile({ activePaletteId: "mid-warm" }),
        expectedFallback:
          "- **Workable Fallback:** White works in heavyweight, slub, garment-dyed, or ribbed matte cotton; layer to soften contrast.",
      },
    ];

    for (const entry of emittedCases) {
      const md = buildItemShoppingContextMarkdown(entry.item, entry.profile);
      expect(md, entry.label).toContain(
        `${matchNoteLine}\n${entry.expectedFallback}\n- **Season:**`,
      );
      expect(md, entry.label).not.toMatch(/#[0-9A-Fa-f]{6}/);
      expect(md, entry.label).not.toMatch(jargonPattern);
      expect(md, entry.label).not.toMatch(/Wear for:/i);
    }

    const omittedCases: readonly {
      readonly label: string;
      readonly item: WardrobeItem;
      readonly profile: ReferenceProfile;
    }[] = [
      {
        label: "menswear Soft White button-down (already has Store Tip)",
        item: makeBriefItem({ id: "omit-bd", garmentType: "button-down" }),
        profile: makeBriefProfile({ activePaletteId: "light-cool" }),
      },
      {
        label: "menswear Soft White dress-shirt (already has Store Tip)",
        item: makeBriefItem({ id: "omit-ds", garmentType: "dress-shirt" }),
        profile: makeBriefProfile({ activePaletteId: "light-cool" }),
      },
      {
        label: "menswear Soft White polo (already has Store Tip)",
        item: makeBriefItem({ id: "omit-polo", garmentType: "polo" }),
        profile: makeBriefProfile({ activePaletteId: "light-cool" }),
      },
      {
        label: "menswear Soft White pocket-square (already has Store Tip)",
        item: makeBriefItem({
          id: "omit-ps",
          category: "Accessories",
          garmentType: "pocket-square",
        }),
        profile: makeBriefProfile({ activePaletteId: "light-cool" }),
      },
      {
        label: "light-cool Soft White sweater (non-mitigated)",
        item: makeBriefItem({
          id: "omit-sw",
          category: "Layers & Outerwear",
          garmentType: "sweater",
          season: "Cold",
        }),
        profile: makeBriefProfile({ activePaletteId: "light-cool" }),
      },
      {
        label: "crisp-cool Crisp White short-sleeve-shirt (no stark caution)",
        item: makeBriefItem({
          id: "omit-cc",
          garmentType: "short-sleeve-shirt",
          colorName: "Crisp White",
          colorHex: SWATCH_CATALOG["crisp-white"].hex,
        }),
        profile: makeBriefProfile({ activePaletteId: "crisp-cool" }),
      },
      {
        label: "light-warm Off-White short-sleeve-shirt (no stark caution)",
        item: makeBriefItem({
          id: "omit-lw",
          garmentType: "short-sleeve-shirt",
          colorName: "Off-White",
          colorHex: SWATCH_CATALOG["off-white"].hex,
        }),
        profile: makeBriefProfile({ activePaletteId: "light-warm" }),
      },
      {
        label: "crisp-warm Ivory short-sleeve-shirt (no stark caution)",
        item: makeBriefItem({
          id: "omit-cw",
          garmentType: "short-sleeve-shirt",
          colorName: "Ivory",
          colorHex: SWATCH_CATALOG.ivory.hex,
        }),
        profile: makeBriefProfile({ activePaletteId: "crisp-warm" }),
      },
      {
        label: "light-cool Dusty Blue button-down",
        item: makeBriefItem({
          id: "omit-db",
          colorName: "Dusty Blue",
          colorHex: SWATCH_CATALOG["dusty-blue"].hex,
        }),
        profile: makeBriefProfile({ activePaletteId: "light-cool" }),
      },
      {
        label: "light-cool Charcoal sweater",
        item: makeBriefItem({
          id: "omit-ch",
          category: "Layers & Outerwear",
          garmentType: "sweater",
          colorName: "Charcoal",
          colorHex: SWATCH_CATALOG.charcoal.hex,
        }),
        profile: makeBriefProfile({ activePaletteId: "light-cool" }),
      },
      {
        label: "light-cool Dark Brown boots",
        item: makeBriefItem({
          id: "omit-dbr",
          category: "Shoes",
          garmentType: "boots",
          colorName: "Dark Brown",
          colorHex: SWATCH_CATALOG["dark-brown"].hex,
        }),
        profile: makeBriefProfile({ activePaletteId: "light-cool" }),
      },
      {
        label: "unedited no-show socks",
        item: makeBriefItem({
          id: "omit-ns",
          category: "Accessories",
          garmentType: "no-show-socks",
          ownedCount: 1,
          targetCount: 3,
        }),
        profile: makeBriefProfile({ activePaletteId: "light-cool" }),
      },
    ];

    for (const entry of omittedCases) {
      const md = buildItemShoppingContextMarkdown(entry.item, entry.profile);
      expect(md, entry.label).not.toContain("- **Workable Fallback:**");
      expect(md, entry.label).not.toMatch(/#[0-9A-Fa-f]{6}/);
      expect(md, entry.label).not.toMatch(jargonPattern);
    }
  });
});

describe("categorySizing", () => {
  it("isSizableCategory returns true for sizable categories and false for Accessories", () => {
    expect(isSizableCategory("Base Tops")).toBe(true);
    expect(isSizableCategory("Bottoms")).toBe(true);
    expect(isSizableCategory("Layers & Outerwear")).toBe(true);
    expect(isSizableCategory("Shoes")).toBe(true);
    expect(isSizableCategory("Accessories")).toBe(false);
  });

  it("getCategorySize returns trimmed string when populated and null when missing, blank, undefined, or Accessories", () => {
    const sizes = {
      "Base Tops": '  L · 22.5" pit-to-pit  ',
      Bottoms: "   \t\n ",
      "Layers & Outerwear": "",
    };

    expect(getCategorySize(sizes, "Base Tops")).toBe('L · 22.5" pit-to-pit');
    expect(getCategorySize(sizes, "Bottoms")).toBeNull();
    expect(getCategorySize(sizes, "Layers & Outerwear")).toBeNull();
    expect(getCategorySize(sizes, "Shoes")).toBeNull();
    expect(getCategorySize(sizes, "Accessories")).toBeNull();
    expect(getCategorySize(undefined, "Base Tops")).toBeNull();
    expect(getCategorySize(undefined, "Accessories")).toBeNull();
  });
});
