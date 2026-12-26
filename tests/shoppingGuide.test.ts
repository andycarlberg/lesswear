import { describe, expect, it } from "vitest";
import { SOCK_NOTE_BY_TYPE } from "@/data/sockSeedingTables";
import { SWATCH_CATALOG } from "@/data/swatchCatalog";
import { getStarterTemplateForGarment, resolvePalette } from "@/lib/seeding";
import {
  isLegacySeededNote,
  resolveColorRackCue,
  resolveGarmentGuide,
  resolveRetailReductionNote,
} from "@/lib/shoppingGuide";

describe("resolveColorRackCue", () => {
  it("resolves distinct cues by hex for swatches that share a name (cool vs. warm Olive)", () => {
    const coolCue = resolveColorRackCue(
      SWATCH_CATALOG["cool-olive"].hex,
      "Olive",
    );
    const warmCue = resolveColorRackCue(
      SWATCH_CATALOG["warm-olive"].hex,
      "Olive",
    );

    expect(coolCue).toBe(SWATCH_CATALOG["cool-olive"].rackCue);
    expect(warmCue).toBe(SWATCH_CATALOG["warm-olive"].rackCue);
    expect(coolCue).not.toBe(warmCue);
  });

  it("normalizes hex whitespace and casing when matching", () => {
    expect(resolveColorRackCue("  #5d6142\t", "Custom Label")).toBe(
      SWATCH_CATALOG["warm-olive"].rackCue,
    );
    expect(resolveColorRackCue(" #1e2a3a ", "")).toBe(
      SWATCH_CATALOG.navy.rackCue,
    );
  });

  it("falls back to case-insensitive, trimmed swatch name when hex is unrecognized", () => {
    expect(resolveColorRackCue("#999999", "  NAVY  ")).toBe(
      SWATCH_CATALOG.navy.rackCue,
    );
    expect(resolveColorRackCue("", "soft white")).toBe(
      SWATCH_CATALOG["soft-white"].rackCue,
    );
    // Duplicate name fallback keeps the first catalog entry (cool Olive).
    expect(resolveColorRackCue("#123456", "olive")).toBe(
      SWATCH_CATALOG["cool-olive"].rackCue,
    );
  });

  it("returns material-domain SWATCH_RACK_CUE_OVERRIDES when garmentType/track is supplied and falls back to base catalog", () => {
    expect(
      resolveColorRackCue(
        SWATCH_CATALOG.navy.hex,
        "Navy",
        "joggers",
        "menswear",
      ),
    ).toBe("Heathered or marled navy fleece or French terry.");
    expect(
      resolveColorRackCue(
        SWATCH_CATALOG.navy.hex,
        "Navy",
        "trousers",
        "menswear",
      ),
    ).toBe("Worsted wool, flannel, or hopsack navy with micro-weave finish.");
    expect(
      resolveColorRackCue(
        SWATCH_CATALOG.white.hex,
        "White",
        "dress-shirt",
        "menswear",
      ),
    ).toBe(
      "Matte pinpoint Oxford, fine twill, or herringbone over glossy poplin.",
    );
    expect(
      resolveColorRackCue(SWATCH_CATALOG.tan.hex, "Tan", "belt", "menswear"),
    ).toBe("Cognac or walnut smooth calfskin.");

    // Unoverridden domain falls back to base CatalogSwatch.rackCue.
    expect(
      resolveColorRackCue(SWATCH_CATALOG.navy.hex, "Navy", "jeans", "menswear"),
    ).toBe(SWATCH_CATALOG.navy.rackCue);
    expect(resolveColorRackCue(SWATCH_CATALOG.navy.hex, "Navy")).toBe(
      SWATCH_CATALOG.navy.rackCue,
    );
  });

  it("returns null for custom or unknown colors and prototype-property names", () => {
    expect(resolveColorRackCue("#123456", "Neon Plaid")).toBeNull();
    expect(resolveColorRackCue("", "")).toBeNull();
    expect(resolveColorRackCue("", "constructor")).toBeNull();
    expect(resolveColorRackCue("", "toString")).toBeNull();
  });
});

describe("resolveRetailReductionNote (#191)", () => {
  it("returns reduced-stand-in, niche-alternative, and null cleanly", () => {
    const lightCool = resolvePalette("light-cool", "balanced");

    const standIn = resolveRetailReductionNote(
      SWATCH_CATALOG.white.hex,
      "White",
      "dress-shirt",
      "menswear",
      lightCool,
    );
    expect(standIn).toEqual({
      kind: "reduced-stand-in",
      sourceColorName: "Soft White",
      cue: "Matte pinpoint Oxford, fine twill, or herringbone over glossy poplin.",
    });

    const nicheAlt = resolveRetailReductionNote(
      SWATCH_CATALOG["soft-white"].hex,
      "Soft White",
      "dress-shirt",
      "menswear",
      lightCool,
    );
    expect(nicheAlt).toEqual({
      kind: "niche-alternative",
      targetColorName: "White",
      cue: "Matte pinpoint Oxford, fine twill, or herringbone over glossy poplin.",
    });

    expect(
      resolveRetailReductionNote(
        SWATCH_CATALOG.charcoal.hex,
        "Charcoal",
        "trousers",
        "menswear",
        lightCool,
      ),
    ).toBeNull();
    expect(
      resolveRetailReductionNote(
        SWATCH_CATALOG["soft-white"].hex,
        "Soft White",
        "shorts",
        "womenswear",
        lightCool,
      ),
    ).toBeNull();
  });
});

describe("resolveGarmentGuide", () => {
  it("resolves standard garment notes using the requested or default track", () => {
    const menswearJeans = getStarterTemplateForGarment("jeans", "menswear");
    const womenswearJeans = getStarterTemplateForGarment("jeans", "womenswear");
    const neutralJeans = getStarterTemplateForGarment(
      "jeans",
      "gender-neutral",
    );

    expect(resolveGarmentGuide("jeans", "Dark Indigo")).toBe(
      menswearJeans?.notes,
    );
    expect(resolveGarmentGuide("jeans", "Dark Indigo", "womenswear")).toBe(
      womenswearJeans?.notes,
    );
    expect(resolveGarmentGuide("jeans", "Dark Indigo", "gender-neutral")).toBe(
      neutralJeans?.notes,
    );
  });

  it("resolves finish-specific footwear notes (Soft White vs. Light Gray vs. Sage sneakers)", () => {
    const sneakerTemplate = getStarterTemplateForGarment(
      "sneakers",
      "menswear",
    );
    expect(sneakerTemplate).toBeDefined();

    // Soft White has dominant smooth-leather affinity -> full-grain leather template note.
    expect(resolveGarmentGuide("sneakers", "Soft White", "menswear")).toBe(
      sneakerTemplate?.notes,
    );
    expect(resolveGarmentGuide("sneakers", "Soft White", "menswear")).toContain(
      "full-grain leather",
    );

    // Light Gray has dominant suede affinity -> suede notesByFinish variant.
    expect(resolveGarmentGuide("sneakers", "Light Gray", "menswear")).toBe(
      sneakerTemplate?.notesByFinish?.suede,
    );
    expect(resolveGarmentGuide("sneakers", "Light Gray", "menswear")).toContain(
      "suede",
    );

    // Sage has textile affinity -> textile notesByFinish variant.
    expect(resolveGarmentGuide("sneakers", "Sage", "menswear")).toBe(
      sneakerTemplate?.notesByFinish?.textile,
    );

    // Unmapped swatch falls back to template.notes.
    expect(resolveGarmentGuide("sneakers", "Navy", "menswear")).toBe(
      sneakerTemplate?.notes,
    );
  });

  it("resolves finish variants on loafers and track-specific footwear", () => {
    const mensLoafers = getStarterTemplateForGarment("loafers", "menswear");
    const womensFlats = getStarterTemplateForGarment("flats", "womenswear");

    expect(resolveGarmentGuide("loafers", "Taupe", "menswear")).toBe(
      mensLoafers?.notesByFinish?.suede,
    );
    expect(resolveGarmentGuide("loafers", "Espresso", "menswear")).toBe(
      mensLoafers?.notes,
    );
    expect(resolveGarmentGuide("flats", "Taupe", "womenswear")).toBe(
      womensFlats?.notesByFinish?.suede,
    );
    expect(resolveGarmentGuide("flats", "Black", "womenswear")).toBe(
      womensFlats?.notes,
    );
  });

  it("interpolates {color} for dress-socks and casual-dress-socks with blank fallback", () => {
    expect(resolveGarmentGuide("dress-socks", "Charcoal")).toBe(
      SOCK_NOTE_BY_TYPE["dress-socks"].replaceAll("{color}", "Charcoal"),
    );
    expect(resolveGarmentGuide("casual-dress-socks", "  Navy  ")).toBe(
      SOCK_NOTE_BY_TYPE["casual-dress-socks"].replaceAll("{color}", "Navy"),
    );
    expect(resolveGarmentGuide("dress-socks", "")).toBe(
      SOCK_NOTE_BY_TYPE["dress-socks"].replaceAll("{color}", "matching"),
    );
    expect(resolveGarmentGuide("casual-dress-socks", "   ")).toBe(
      SOCK_NOTE_BY_TYPE["casual-dress-socks"].replaceAll("{color}", "matching"),
    );
  });

  it("returns static templates for no-show-socks, crew-socks, and boot-socks", () => {
    expect(resolveGarmentGuide("no-show-socks", "Soft White")).toBe(
      SOCK_NOTE_BY_TYPE["no-show-socks"],
    );
    expect(resolveGarmentGuide("crew-socks", "Light Gray")).toBe(
      SOCK_NOTE_BY_TYPE["crew-socks"],
    );
    expect(resolveGarmentGuide("boot-socks", "Charcoal")).toBe(
      SOCK_NOTE_BY_TYPE["boot-socks"],
    );
  });
});

describe("isLegacySeededNote", () => {
  it("returns true for verbatim template notes across tracks regardless of _track argument", () => {
    const menswearJeans = getStarterTemplateForGarment("jeans", "menswear");
    const womenswearJeans = getStarterTemplateForGarment("jeans", "womenswear");
    const neutralJeans = getStarterTemplateForGarment(
      "jeans",
      "gender-neutral",
    );

    expect(
      isLegacySeededNote("jeans", menswearJeans?.notes ?? "", "womenswear"),
    ).toBe(true);
    expect(
      isLegacySeededNote("jeans", womenswearJeans?.notes ?? "", "menswear"),
    ).toBe(true);
    expect(isLegacySeededNote("jeans", neutralJeans?.notes ?? "")).toBe(true);
  });

  it("returns true for finish-specific notesByFinish variants across all tracks", () => {
    const mensSneakers = getStarterTemplateForGarment("sneakers", "menswear");
    const womensSneakers = getStarterTemplateForGarment(
      "sneakers",
      "womenswear",
    );
    const womensFlats = getStarterTemplateForGarment("flats", "womenswear");

    expect(
      isLegacySeededNote(
        "sneakers",
        mensSneakers?.notesByFinish?.suede ?? "",
        "womenswear",
      ),
    ).toBe(true);
    expect(
      isLegacySeededNote(
        "sneakers",
        womensSneakers?.notesByFinish?.textile ?? "",
        "menswear",
      ),
    ).toBe(true);
    expect(
      isLegacySeededNote("flats", womensFlats?.notesByFinish?.suede ?? ""),
    ).toBe(true);
  });

  it("returns true for sock notes matching static templates or catalog-color interpolations", () => {
    expect(
      isLegacySeededNote("no-show-socks", SOCK_NOTE_BY_TYPE["no-show-socks"]),
    ).toBe(true);
    expect(
      isLegacySeededNote("crew-socks", SOCK_NOTE_BY_TYPE["crew-socks"]),
    ).toBe(true);
    expect(
      isLegacySeededNote("boot-socks", SOCK_NOTE_BY_TYPE["boot-socks"]),
    ).toBe(true);

    expect(
      isLegacySeededNote(
        "dress-socks",
        SOCK_NOTE_BY_TYPE["dress-socks"].replaceAll("{color}", "Charcoal"),
      ),
    ).toBe(true);
    expect(
      isLegacySeededNote(
        "casual-dress-socks",
        SOCK_NOTE_BY_TYPE["casual-dress-socks"].replaceAll("{color}", "Olive"),
      ),
    ).toBe(true);
  });

  it("returns false for empty, whitespace-only, cross-garment, or 1-character-edited notes", () => {
    expect(isLegacySeededNote("jeans", "")).toBe(false);
    expect(isLegacySeededNote("jeans", "   \t\n  ")).toBe(false);
    expect(isLegacySeededNote("dress-socks", "")).toBe(false);

    const jeansNote = getStarterTemplateForGarment("jeans", "menswear")?.notes;
    expect(jeansNote).toBeDefined();
    if (jeansNote !== undefined) {
      expect(isLegacySeededNote("jeans", `${jeansNote} `)).toBe(false);
      expect(isLegacySeededNote("jeans", ` ${jeansNote}`)).toBe(false);
      expect(isLegacySeededNote("jeans", `${jeansNote}!`)).toBe(false);
      expect(isLegacySeededNote("jeans", jeansNote.slice(0, -1))).toBe(false);
      expect(isLegacySeededNote("chinos", jeansNote)).toBe(false);
    }

    const suedeSneakersNote = getStarterTemplateForGarment(
      "sneakers",
      "menswear",
    )?.notesByFinish?.suede;
    expect(suedeSneakersNote).toBeDefined();
    if (suedeSneakersNote !== undefined) {
      expect(isLegacySeededNote("sneakers", `${suedeSneakersNote} `)).toBe(
        false,
      );
      expect(isLegacySeededNote("sneakers", suedeSneakersNote.slice(1))).toBe(
        false,
      );
    }

    const dressSockNote = SOCK_NOTE_BY_TYPE["dress-socks"].replaceAll(
      "{color}",
      "Charcoal",
    );
    expect(isLegacySeededNote("dress-socks", `${dressSockNote} `)).toBe(false);
    expect(isLegacySeededNote("dress-socks", dressSockNote.slice(0, -1))).toBe(
      false,
    );
    expect(
      isLegacySeededNote(
        "dress-socks",
        SOCK_NOTE_BY_TYPE["dress-socks"].replaceAll("{color}", "Neon Plaid"),
      ),
    ).toBe(false);
    expect(
      isLegacySeededNote(
        "no-show-socks",
        `${SOCK_NOTE_BY_TYPE["no-show-socks"]}.`,
      ),
    ).toBe(false);
  });

  it("recognizes legacy sock notes interpolated with an item's custom colorName when provided", () => {
    const customSockNote = SOCK_NOTE_BY_TYPE["casual-dress-socks"].replaceAll(
      "{color}",
      "Washed Indigo",
    );
    // Exact match with the item's saved custom colorName is recognized as legacy.
    expect(
      isLegacySeededNote(
        "casual-dress-socks",
        customSockNote,
        undefined,
        "Washed Indigo",
      ),
    ).toBe(true);
    // Unrelated colorName or 1-character edit stays false (no wildcard).
    expect(
      isLegacySeededNote(
        "casual-dress-socks",
        customSockNote,
        undefined,
        "Steel Blue",
      ),
    ).toBe(false);
    expect(
      isLegacySeededNote(
        "casual-dress-socks",
        `${customSockNote}!`,
        undefined,
        "Washed Indigo",
      ),
    ).toBe(false);
  });

  it("includes crewneck layering default and V-neck/scoop-neck allowance in crewneck-tee Shopping Guide copy across tracks", () => {
    for (const track of ["menswear", "womenswear", "gender-neutral"] as const) {
      const guide = resolveGarmentGuide("crewneck-tee", "Soft White", track);
      expect(guide, track).toContain("Crewneck is the most versatile default");
      expect(guide, track).toContain("V-neck or scoop-neck");
    }
  });
});
