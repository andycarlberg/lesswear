import { describe, expect, it } from "vitest";
import { SOCK_NOTE_BY_TYPE } from "@/data/sockSeedingTables";
import { SWATCH_CATALOG } from "@/data/swatchCatalog";
import { getStarterTemplateForGarment, resolvePalette } from "@/lib/seeding";
import {
  COLOR_BOUNDARY_TOLERANCE_NOTE,
  isLegacySeededNote,
  resolveColorRackCue,
  resolveColorRetailNames,
  resolveGarmentGuide,
  resolveRetailReductionNote,
} from "@/lib/shoppingGuide";
import {
  type GarmentType,
  WARDROBE_TRACKS,
  type WardrobeTrack,
} from "@/types/wardrobe";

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

  it("splits soft-white (cool) from off-white/ivory/cream (warm) rack cues statically", () => {
    const coolBase =
      "Chalk or matte washed white — just off stark white with cool/gray undertone (skip glossy optic white, warm ecru/bone, or tan-flecked oatmeal).";
    const coolKnitJersey =
      "Chalk or matte washed heavyweight, waffle, or ribbed cotton — cool/gray cast (skip glossy optic white, warm ecru/bone, or tan oatmeal heather).";
    const warmKnitJersey =
      "Natural, ecru, or bone mid-tier heavyweight, waffle, or ribbed cotton.";

    // `soft-white` (used only by cool palette definitions) carries cool
    // chalky cues: the skip clause names the warm terms to avoid, but the cue
    // must never lead with them.
    expect(
      resolveColorRackCue(SWATCH_CATALOG["soft-white"].hex, "Soft White"),
    ).toBe(SWATCH_CATALOG["soft-white"].rackCue);
    expect(SWATCH_CATALOG["soft-white"].rackCue).toBe(coolBase);
    expect(coolBase.startsWith("Chalk")).toBe(true);
    expect(
      resolveColorRackCue(
        SWATCH_CATALOG["soft-white"].hex,
        "Soft White",
        "long-sleeve-tee",
        "menswear",
      ),
    ).toBe(coolKnitJersey);

    // Warm off-whites keep their own warm base cues and warm knit-jersey cue.
    for (const swatchId of ["off-white", "ivory", "cream"] as const) {
      expect(
        resolveColorRackCue(
          SWATCH_CATALOG[swatchId].hex,
          SWATCH_CATALOG[swatchId].name,
        ),
      ).toBe(SWATCH_CATALOG[swatchId].rackCue);
      expect(
        resolveColorRackCue(
          SWATCH_CATALOG[swatchId].hex,
          SWATCH_CATALOG[swatchId].name,
          "long-sleeve-tee",
          "menswear",
        ),
      ).toBe(warmKnitJersey);
    }

    // The whole family preserves the lined-matte dress-woven and tailoring
    // domain overrides.
    for (const swatchId of [
      "soft-white",
      "off-white",
      "ivory",
      "cream",
    ] as const) {
      expect(
        resolveColorRackCue(
          SWATCH_CATALOG[swatchId].hex,
          SWATCH_CATALOG[swatchId].name,
          "blouse",
          "menswear",
        ),
      ).toBe("Lined, opaque matte weave.");
      expect(
        resolveColorRackCue(
          SWATCH_CATALOG[swatchId].hex,
          SWATCH_CATALOG[swatchId].name,
          "trousers",
          "menswear",
        ),
      ).toBe("Lined, opaque matte weave for secondary pieces.");
    }

    // The polished white knit-jersey contrast-caution cue stays intact.
    expect(
      resolveColorRackCue(
        SWATCH_CATALOG.white.hex,
        "White",
        "crewneck-tee",
        "menswear",
      ),
    ).toBe(
      "Heavyweight, slub, garment-dyed, or ribbed matte cotton white; lean on layering instead of stark dark contrast.",
    );
  });

  it("returns null for custom or unknown colors and prototype-property names", () => {
    expect(resolveColorRackCue("#123456", "Neon Plaid")).toBeNull();
    expect(
      resolveColorRackCue(
        "#123456",
        "Neon Plaid",
        "watch",
        "menswear",
        undefined,
        "textile",
      ),
    ).toBeNull();
    expect(resolveColorRackCue("", "")).toBeNull();
    expect(resolveColorRackCue("", "constructor")).toBeNull();
    expect(resolveColorRackCue("", "toString")).toBeNull();
  });

  it("overrides catalog and domain cues when explicitFinish differs from inferred finish, preserves curated cues when matching, and emits zero hexes", () => {
    const hexPattern = /#[0-9A-Fa-f]{6}/;

    for (const track of WARDROBE_TRACKS) {
      const blackTextileWatch = resolveColorRackCue(
        SWATCH_CATALOG.black.hex,
        "Black",
        "watch",
        track,
        undefined,
        "textile",
      );
      expect(blackTextileWatch, `${track} Black watch textile`).toBe(
        "Matte black nylon, NATO, perlon, or fluoroelastomer watch strap.",
      );
      expect(blackTextileWatch).not.toBe(SWATCH_CATALOG.black.rackCue);
      expect(blackTextileWatch ?? "").not.toMatch(hexPattern);

      const blackTextileBelt = resolveColorRackCue(
        SWATCH_CATALOG.black.hex,
        "Black",
        "belt",
        track,
        undefined,
        "textile",
      );
      expect(blackTextileBelt, `${track} Black belt textile`).toBe(
        "Woven, braided, or heavyweight cotton-web black belt.",
      );
      expect(blackTextileBelt ?? "").not.toMatch(hexPattern);

      const blackTextileSneakers = resolveColorRackCue(
        SWATCH_CATALOG.black.hex,
        "Black",
        "sneakers",
        track,
        undefined,
        "textile",
      );
      expect(blackTextileSneakers, `${track} Black sneakers textile`).toBe(
        "Matte black breathable mesh or canvas trainer upper.",
      );
      expect(blackTextileSneakers ?? "").not.toMatch(hexPattern);

      const navyLeatherWatch = resolveColorRackCue(
        SWATCH_CATALOG.navy.hex,
        "Navy",
        "watch",
        track,
        undefined,
        "smooth-leather",
      );
      expect(navyLeatherWatch, `${track} Navy watch smooth-leather`).toBe(
        "Smooth matte navy leather watch strap (skip glossy patent).",
      );
      expect(navyLeatherWatch).not.toContain("NATO");
      expect(navyLeatherWatch).not.toContain("nylon");
      expect(navyLeatherWatch ?? "").not.toMatch(hexPattern);

      const tanSuedeBelt = resolveColorRackCue(
        SWATCH_CATALOG.tan.hex,
        "Tan",
        "belt",
        track,
        undefined,
        "suede",
      );
      expect(tanSuedeBelt, `${track} Tan belt suede`).toBe(
        "Brushed tan suede belt strap matched to suede footwear.",
      );
      expect(tanSuedeBelt).not.toContain("calfskin");
      expect(tanSuedeBelt ?? "").not.toMatch(hexPattern);

      // Matching inferred finish preserves existing curated override / catalog cue.
      const navyTextileWatch = resolveColorRackCue(
        SWATCH_CATALOG.navy.hex,
        "Navy",
        "watch",
        track,
        undefined,
        "textile",
      );
      expect(navyTextileWatch, `${track} Navy watch textile`).toBe(
        "Matte navy nylon, NATO, or fluoroelastomer watch strap.",
      );
      expect(navyTextileWatch ?? "").not.toMatch(hexPattern);

      const steelMetalWatch = resolveColorRackCue(
        SWATCH_CATALOG["brushed-steel"].hex,
        "Brushed Steel",
        "watch",
        track,
        undefined,
        "metal",
      );
      expect(steelMetalWatch, `${track} Brushed Steel watch metal`).toBe(
        SWATCH_CATALOG["brushed-steel"].rackCue,
      );
      expect(steelMetalWatch ?? "").not.toMatch(hexPattern);
    }
  });

  it("keeps hex-resolved lookups with an empty colorName symmetric when explicitFinish matches the catalog swatch finish", () => {
    expect(
      resolveColorRackCue(
        SWATCH_CATALOG.navy.hex,
        "",
        "watch",
        "menswear",
        undefined,
        "textile",
      ),
    ).toBe("Matte navy nylon, NATO, or fluoroelastomer watch strap.");

    expect(
      resolveColorRackCue(
        SWATCH_CATALOG["brushed-steel"].hex,
        "   ",
        "watch",
        "menswear",
        undefined,
        "metal",
      ),
    ).toBe(SWATCH_CATALOG["brushed-steel"].rackCue);

    expect(
      resolveColorRackCue(
        SWATCH_CATALOG.black.hex,
        "",
        "watch",
        "menswear",
        undefined,
        "textile",
      ),
    ).toBe("Matte black nylon, NATO, perlon, or fluoroelastomer watch strap.");
  });

  it("compares explicitFinish against the hex-resolved catalog swatch when colorName is relabeled", () => {
    // Taupe hex relabeled "Khaki" with finish: "textile" must not fall through
    // to Taupe's suede watch override just because "Khaki" infers textile.
    expect(
      resolveColorRackCue(
        SWATCH_CATALOG.taupe.hex,
        "Khaki",
        "watch",
        "menswear",
        undefined,
        "textile",
      ),
    ).toBe("Matte khaki nylon, NATO, perlon, or fluoroelastomer watch strap.");

    // Omitted-finish behavior stays unchanged for the same relabeled input.
    expect(
      resolveColorRackCue(
        SWATCH_CATALOG.taupe.hex,
        "Khaki",
        "watch",
        "menswear",
      ),
    ).toBe("Matte taupe suede watch strap for smart-casual wear.");
  });

  it("keeps domain overrides coherent with base relative-contrast anchors (#213)", () => {
    const slateShirting = resolveColorRackCue(
      SWATCH_CATALOG["slate-blue"].hex,
      "Slate Blue",
      "button-down",
      "menswear",
    );
    expect(slateShirting).not.toBeNull();
    expect(slateShirting).not.toBe(SWATCH_CATALOG["slate-blue"].rackCue);
    expect(slateShirting).toContain("Muted steel-blue Oxford");
    expect(slateShirting?.startsWith("Chambray")).toBe(false);
    expect(slateShirting).toContain("darker and grayer than chambray");

    const slateDenim = resolveColorRackCue(
      SWATCH_CATALOG["slate-blue"].hex,
      "Slate Blue",
      "jeans",
      "menswear",
    );
    expect(slateDenim).not.toBe(SWATCH_CATALOG["slate-blue"].rackCue);
    expect(slateDenim).toContain("faded dark-to-medium indigo");

    const coolOliveTwill = resolveColorRackCue(
      SWATCH_CATALOG["cool-olive"].hex,
      "Olive",
      "chinos",
      "menswear",
    );
    const warmOliveTwill = resolveColorRackCue(
      SWATCH_CATALOG["warm-olive"].hex,
      "Olive",
      "chinos",
      "menswear",
    );
    expect(coolOliveTwill).not.toBe(warmOliveTwill);
    expect(coolOliveTwill).not.toBe(SWATCH_CATALOG["cool-olive"].rackCue);
    expect(warmOliveTwill).not.toBe(SWATCH_CATALOG["warm-olive"].rackCue);
    expect(coolOliveTwill).toContain("Muted gray-green or loden cotton twill");
    expect(warmOliveTwill).toContain("Warm army or moss cotton twill");

    const lightBlueShirting = resolveColorRackCue(
      SWATCH_CATALOG["light-blue"].hex,
      "Light Blue",
      "button-down",
      "menswear",
    );
    const chambrayBlueShirting = resolveColorRackCue(
      SWATCH_CATALOG["chambray-blue"].hex,
      "Chambray Blue",
      "button-down",
      "menswear",
    );
    expect(lightBlueShirting).not.toBe(chambrayBlueShirting);
    expect(lightBlueShirting).not.toBe(SWATCH_CATALOG["light-blue"].rackCue);
    expect(chambrayBlueShirting).not.toBe(
      SWATCH_CATALOG["chambray-blue"].rackCue,
    );
    expect(lightBlueShirting).toContain("Pale Oxford cloth");
    expect(chambrayBlueShirting).toContain("Medium washed chambray");

    const stoneTailoring = resolveColorRackCue(
      SWATCH_CATALOG.stone.hex,
      "Stone",
      "trousers",
      "menswear",
    );
    const taupeTailoring = resolveColorRackCue(
      SWATCH_CATALOG.taupe.hex,
      "Taupe",
      "trousers",
      "menswear",
    );
    expect(stoneTailoring).not.toBe(taupeTailoring);
    expect(stoneTailoring).not.toBe(SWATCH_CATALOG.stone.rackCue);
    expect(taupeTailoring).not.toBe(SWATCH_CATALOG.taupe.rackCue);
    expect(stoneTailoring).toContain("Structured matte pale putty");
    expect(taupeTailoring).toContain("Structured matte mushroom");
  });

  it("softens lightness-floor rack cues to undertone/hue-family language (#229)", () => {
    // #229 widens the In-zone lightness range on away-from-face garments, so
    // cues that hardcoded a lightness floor near the widened band soften to
    // undertone/hue-family language while keeping skip clauses.
    const cueFor = (
      swatchId: keyof typeof SWATCH_CATALOG,
      colorName: string,
      garmentType?: GarmentType,
      track: WardrobeTrack = "menswear",
    ) =>
      resolveColorRackCue(
        SWATCH_CATALOG[swatchId].hex,
        colorName,
        garmentType,
        track,
      );

    // Taupe base: lightness-relative floor ("clearly darker than pale beige")
    // removed; undertone + skip clause retained.
    expect(cueFor("taupe", "Taupe")).toBe(
      "Mushroom or muted gray-brown — mid-tone like pewter, lighter than dark brown (skip orange-tan).",
    );
    expect(cueFor("taupe", "Taupe", "trousers")).toBe(
      "Structured matte mushroom or gray-brown worsted/crepe (skip warm camel).",
    );
    expect(cueFor("taupe", "Taupe", "sneakers")).toBe(
      "Muted mushroom or gray-brown suede or canvas (skip orange-tan).",
    );
    expect(cueFor("taupe", "Taupe", "sneakers")).not.toContain("darker than");
    expect(cueFor("taupe", "Taupe", "sneakers")).not.toContain(
      "mid through dark",
    );

    expect(cueFor("sand", "Sand")).toBe(
      "Light chino beige or dune (skip cool gray or stark white).",
    );
    expect(cueFor("cool-olive", "Olive")).toBe(
      "Gray-green or loden with a cool gray cast (skip warm yellow-olive or khaki).",
    );
    expect(cueFor("warm-olive", "Olive")).toBe(
      "Army, fatigue, or moss green with a warm golden cast (skip cool gray-green or kelly).",
    );
    expect(cueFor("warm-olive", "Olive", "chinos")).toBe(
      "Warm army or moss cotton twill (skip cool gray-green).",
    );
    expect(cueFor("sage", "Sage")).toBe(
      "Eucalyptus or dusty gray-green — deeper than pastel mint (skip bright kelly or yellow-green).",
    );
    expect(cueFor("light-gray", "Light Gray")).toBe(
      "Silver-gray or pale heather, cool-toned (skip warm beige-gray or near-white).",
    );
    expect(cueFor("light-gray", "Light Gray", "joggers")).toBe(
      "Cool athletic heather gray fleece or French terry (skip warm oatmeal).",
    );
    expect(cueFor("light-gray", "Light Gray", "trousers")).toBe(
      "Cool heathered silver-gray worsted or crepe (skip warm beige-gray).",
    );
    expect(cueFor("light-gray", "Light Gray", "coat")).toBe(
      "Cool herringbone or heathered silver-gray (skip warm taupe).",
    );
  });

  it("resolves track-agnostic powder-pink rack cues per material domain", () => {
    const powderPink = SWATCH_CATALOG["powder-pink"];
    // Ballet Pink stays a retail alias; the base cue is neutral and
    // track-agnostic.
    expect(powderPink.retailNames).toContain("Ballet Pink");
    expect(powderPink.rackCue).toBe(
      "Pale cool pink or soft blush — noticeably tinted against white (skip peach or salmon).",
    );

    const cueFor = (garmentType: GarmentType, track: WardrobeTrack) =>
      resolveColorRackCue(powderPink.hex, "Powder Pink", garmentType, track);

    // Every material domain where powder-pink is shoppable across tracks
    // carries matte/texture guidance instead of the base cue, identically on
    // menswear, womenswear, and gender-neutral.
    const domainCases: readonly (readonly [GarmentType, string])[] = [
      [
        "button-down",
        "Matte Oxford, end-on-end, or slub linen in pale cool pink",
      ],
      [
        "dress-shirt",
        "Matte pinpoint Oxford, fine twill, or end-on-end in pale cool pink",
      ],
      ["polo", "Textured pique in pale cool pink or soft blush"],
      ["crewneck-tee", "Matte, heathered, or slub pale cool pink jersey"],
      ["blouse", "Matte, brushed, or textured cool blush or pale pink woven"],
      ["sweater", "Matte, brushed, or textured cool blush or pale pink knit"],
    ];
    for (const [garmentType, expected] of domainCases) {
      for (const track of WARDROBE_TRACKS) {
        const cue = cueFor(garmentType, track);
        expect(cue).toContain(expected);
        expect(cue).not.toBe(powderPink.rackCue);
      }
    }

    // Unoverridden domains fall back to the tightened base cue on every
    // track.
    expect(cueFor("hoodie", "menswear")).toBe(powderPink.rackCue);
    expect(cueFor("jeans", "womenswear")).toBe(powderPink.rackCue);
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

  it("honors explicitFinish before generic reduction cue overrides while keeping omitted-finish cues unchanged", () => {
    const lightWarm = resolvePalette("light-warm", "balanced");

    const suedeStandIn = resolveRetailReductionNote(
      SWATCH_CATALOG.white.hex,
      "White",
      "sneakers",
      "menswear",
      lightWarm,
      "suede",
    );
    expect(suedeStandIn).toEqual({
      kind: "reduced-stand-in",
      sourceColorName: "Sky Blue",
      cue: "Brushed white suede trainer upper.",
    });

    const suedeNicheTip = resolveRetailReductionNote(
      SWATCH_CATALOG["sky-blue"].hex,
      "Sky Blue",
      "sneakers",
      "menswear",
      lightWarm,
      "suede",
    );
    expect(suedeNicheTip).toEqual({
      kind: "niche-alternative",
      targetColorName: "White",
      cue: "Brushed white suede trainer upper.",
    });

    const omittedFinishTip = resolveRetailReductionNote(
      SWATCH_CATALOG["sky-blue"].hex,
      "Sky Blue",
      "sneakers",
      "menswear",
      lightWarm,
    );
    expect(omittedFinishTip).toEqual({
      kind: "niche-alternative",
      targetColorName: "White",
      cue: "Matte leather or canvas white.",
    });
  });
});

describe("resolveRetailReductionNote recorded fallback provenance (#228)", () => {
  it("maps validated recorded provenance to the reduced-stand-in note", () => {
    const lightCool = resolvePalette("light-cool", "balanced");
    const stone = SWATCH_CATALOG.stone;

    const note = resolveRetailReductionNote(
      stone.hex,
      stone.name,
      "chinos",
      "menswear",
      lightCool,
      undefined,
      { colorFallbackFrom: "Taupe" },
    );
    expect(note).toEqual({
      kind: "reduced-stand-in",
      sourceColorName: "Taupe",
      cue: "Pale putty or neutral greige — clearly darker than white, lighter and grayer than khaki chinos (skip warm tan or cream).",
    });
    // Unprovenanced same hex keeps the plain off-palette behavior.
    expect(
      resolveRetailReductionNote(
        stone.hex,
        stone.name,
        "chinos",
        "menswear",
        lightCool,
      ),
    ).toBeNull();
  });

  it("degrades stale provenance (disabled-reduction garment) to plain off-palette copy", () => {
    const lightCool = resolvePalette("light-cool", "balanced");
    const stone = SWATCH_CATALOG.stone;

    // Formal shoes ship GAMUT_REDUCTION_DISABLED, so recorded "Taupe"
    // provenance on oxfords fails validation on read and the hex stays
    // plain off-palette with no stand-in copy.
    expect(
      resolveRetailReductionNote(
        stone.hex,
        stone.name,
        "oxfords",
        "menswear",
        lightCool,
        undefined,
        { colorFallbackFrom: "Taupe" },
      ),
    ).toBeNull();
  });

  it("keeps the unprovenanced hex free of stand-in copy on regression-guard classes", () => {
    const midWarm = resolvePalette("mid-warm", "balanced");

    // Stone shorts on mid-warm: without the field no projection lineage
    // covers the hex, so the note stays null — adding the field is what
    // unlocks the (legitimately valid) Taupe stand-in.
    expect(
      resolveRetailReductionNote(
        SWATCH_CATALOG.stone.hex,
        "Stone",
        "shorts",
        "menswear",
        midWarm,
      ),
    ).toBeNull();
    expect(
      resolveRetailReductionNote(
        SWATCH_CATALOG.stone.hex,
        "Stone",
        "shorts",
        "menswear",
        midWarm,
        undefined,
        { colorFallbackFrom: "Taupe" },
      ),
    ).toEqual({
      kind: "reduced-stand-in",
      sourceColorName: "Taupe",
      cue: "Pale putty or neutral greige — clearly darker than white, lighter and grayer than khaki chinos (skip warm tan or cream).",
    });
  });

  it("never lets recorded provenance alter an already-covered projection class", () => {
    const midWarm = resolvePalette("mid-warm", "balanced");

    // Charcoal trousers on mid-warm project from Forest Green via the
    // NICHE-FIRST lineage; recorded provenance must stay byte-identical.
    const withoutProvenance = resolveRetailReductionNote(
      SWATCH_CATALOG.charcoal.hex,
      "Charcoal",
      "trousers",
      "menswear",
      midWarm,
    );
    expect(
      resolveRetailReductionNote(
        SWATCH_CATALOG.charcoal.hex,
        "Charcoal",
        "trousers",
        "menswear",
        midWarm,
        undefined,
        { colorFallbackFrom: "Taupe" },
      ),
    ).toEqual(withoutProvenance);
    expect(withoutProvenance).toMatchObject({
      kind: "reduced-stand-in",
      sourceColorName: "Forest Green",
    });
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

  it("resolves belt and watch finish-specific notes across all 3 tracks (#192)", () => {
    for (const track of ["menswear", "womenswear", "gender-neutral"] as const) {
      const beltTemplate = getStarterTemplateForGarment("belt", track);
      const watchTemplate = getStarterTemplateForGarment("watch", track);
      expect(beltTemplate, track).toBeDefined();
      expect(watchTemplate, track).toBeDefined();

      expect(resolveGarmentGuide("belt", "Dark Brown", track)).toBe(
        beltTemplate?.notes,
      );
      for (const suedeColor of ["Taupe", "Sand", "Stone", "Camel"] as const) {
        expect(
          resolveGarmentGuide("belt", suedeColor, track),
          `${track} belt ${suedeColor}`,
        ).toBe(beltTemplate?.notesByFinish?.suede);
      }
      for (const textileColor of [
        "Navy",
        "Olive",
        "Khaki",
        "Charcoal",
        "Light Gray",
      ] as const) {
        expect(
          resolveGarmentGuide("belt", textileColor, track),
          `${track} belt ${textileColor}`,
        ).toBe(beltTemplate?.notesByFinish?.textile);
      }

      for (const metalColor of ["Brushed Steel", "Soft Gold"] as const) {
        expect(
          resolveGarmentGuide("watch", metalColor, track),
          `${track} watch ${metalColor}`,
        ).toBe(watchTemplate?.notesByFinish?.metal);
      }
      for (const leatherColor of ["Dark Brown", "Tan"] as const) {
        expect(
          resolveGarmentGuide("watch", leatherColor, track),
          `${track} watch ${leatherColor}`,
        ).toBe(watchTemplate?.notes);
      }
      for (const suedeColor of ["Taupe", "Sand", "Stone"] as const) {
        expect(
          resolveGarmentGuide("watch", suedeColor, track),
          `${track} watch ${suedeColor}`,
        ).toBe(watchTemplate?.notesByFinish?.suede);
      }
      for (const textileColor of [
        "Charcoal",
        "Navy",
        "Olive",
        "Khaki",
      ] as const) {
        expect(
          resolveGarmentGuide("watch", textileColor, track),
          `${track} watch ${textileColor}`,
        ).toBe(watchTemplate?.notesByFinish?.textile);
      }
    }
  });

  it("resolves belt and watch material-domain rack cues with zero hex tokens (#192)", () => {
    const hexPattern = /#[0-9A-Fa-f]{6}/;
    const cases: readonly {
      readonly swatchId: keyof typeof SWATCH_CATALOG;
      readonly colorName: string;
      readonly garmentType: "belt" | "watch";
      readonly expected: string;
    }[] = [
      {
        swatchId: "brushed-steel",
        colorName: "Brushed Steel",
        garmentType: "watch",
        expected: SWATCH_CATALOG["brushed-steel"].rackCue,
      },
      {
        swatchId: "soft-gold",
        colorName: "Soft Gold",
        garmentType: "watch",
        expected: SWATCH_CATALOG["soft-gold"].rackCue,
      },
      {
        swatchId: "taupe",
        colorName: "Taupe",
        garmentType: "belt",
        expected: "Brushed taupe suede strap matched to suede footwear.",
      },
      {
        swatchId: "taupe",
        colorName: "Taupe",
        garmentType: "watch",
        expected: "Matte taupe suede watch strap for smart-casual wear.",
      },
      {
        swatchId: "navy",
        colorName: "Navy",
        garmentType: "belt",
        expected: "Woven, braided, or cotton-web navy belt.",
      },
      {
        swatchId: "navy",
        colorName: "Navy",
        garmentType: "watch",
        expected: "Matte navy nylon, NATO, or fluoroelastomer watch strap.",
      },
      {
        swatchId: "charcoal",
        colorName: "Charcoal",
        garmentType: "belt",
        expected: "Woven or braided dark charcoal cotton/nylon belt.",
      },
      {
        swatchId: "charcoal",
        colorName: "Charcoal",
        garmentType: "watch",
        expected: "Matte charcoal nylon, perlon, or fluoroelastomer strap.",
      },
      {
        swatchId: "tan",
        colorName: "Tan",
        garmentType: "belt",
        expected: "Cognac or walnut smooth calfskin.",
      },
      {
        swatchId: "tan",
        colorName: "Tan",
        garmentType: "watch",
        expected: "Cognac or walnut smooth leather watch strap.",
      },
    ];

    for (const track of ["menswear", "womenswear", "gender-neutral"] as const) {
      for (const entry of cases) {
        const cue = resolveColorRackCue(
          SWATCH_CATALOG[entry.swatchId].hex,
          entry.colorName,
          entry.garmentType,
          track,
        );
        expect(cue, `${track} ${entry.garmentType} ${entry.colorName}`).toBe(
          entry.expected,
        );
        expect(cue ?? "").not.toMatch(hexPattern);
      }
    }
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

  it("honors explicitFinish overrides on Black watch/belt/sneakers and Taupe loafers / Navy watch across all 3 tracks", () => {
    for (const track of WARDROBE_TRACKS) {
      const watchTemplate = getStarterTemplateForGarment("watch", track);
      const beltTemplate = getStarterTemplateForGarment("belt", track);
      const sneakerTemplate = getStarterTemplateForGarment("sneakers", track);
      const loafersTemplate = getStarterTemplateForGarment("loafers", track);

      expect(watchTemplate, track).toBeDefined();
      expect(beltTemplate, track).toBeDefined();
      expect(sneakerTemplate, track).toBeDefined();
      expect(loafersTemplate, track).toBeDefined();

      // Explicit finish: "textile" overrides smooth-leather affinity on Black.
      expect(
        resolveGarmentGuide("watch", "Black", track, "textile"),
        `${track} Black watch textile`,
      ).toBe(watchTemplate?.notesByFinish?.textile);
      expect(
        resolveGarmentGuide("belt", "Black", track, "textile"),
        `${track} Black belt textile`,
      ).toBe(beltTemplate?.notesByFinish?.textile);
      expect(
        resolveGarmentGuide("sneakers", "Black", track, "textile"),
        `${track} Black sneakers textile`,
      ).toBe(sneakerTemplate?.notesByFinish?.textile);

      // Explicit finish: "smooth-leather" returns base template.notes even on suede/textile colors.
      expect(
        resolveGarmentGuide("loafers", "Taupe", track, "smooth-leather"),
        `${track} Taupe loafers smooth-leather`,
      ).toBe(loafersTemplate?.notes);
      expect(
        resolveGarmentGuide("watch", "Navy", track, "smooth-leather"),
        `${track} Navy watch smooth-leather`,
      ).toBe(watchTemplate?.notes);

      // Omitted explicitFinish matches existing color-inferred behavior verbatim.
      expect(resolveGarmentGuide("watch", "Black", track, undefined)).toBe(
        resolveGarmentGuide("watch", "Black", track),
      );
      expect(resolveGarmentGuide("loafers", "Taupe", track, undefined)).toBe(
        resolveGarmentGuide("loafers", "Taupe", track),
      );
      expect(resolveGarmentGuide("watch", "Navy", track, undefined)).toBe(
        resolveGarmentGuide("watch", "Navy", track),
      );
    }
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

  it("recognizes all belt and watch notesByFinish variants as legacy seeded notes across all 3 tracks (#192)", () => {
    for (const templateTrack of [
      "menswear",
      "womenswear",
      "gender-neutral",
    ] as const) {
      const beltTemplate = getStarterTemplateForGarment("belt", templateTrack);
      const watchTemplate = getStarterTemplateForGarment(
        "watch",
        templateTrack,
      );
      expect(beltTemplate).toBeDefined();
      expect(watchTemplate).toBeDefined();

      for (const variant of [
        beltTemplate?.notesByFinish?.suede,
        beltTemplate?.notesByFinish?.textile,
      ]) {
        expect(variant).toBeDefined();
        if (variant !== undefined) {
          expect(isLegacySeededNote("belt", variant, "menswear")).toBe(true);
          expect(isLegacySeededNote("belt", `${variant}!`, "menswear")).toBe(
            false,
          );
        }
      }

      for (const variant of [
        watchTemplate?.notesByFinish?.metal,
        watchTemplate?.notesByFinish?.suede,
        watchTemplate?.notesByFinish?.textile,
      ]) {
        expect(variant).toBeDefined();
        if (variant !== undefined) {
          expect(isLegacySeededNote("watch", variant, "menswear")).toBe(true);
          expect(isLegacySeededNote("watch", `${variant}!`, "menswear")).toBe(
            false,
          );
        }
      }
    }

    expect(
      isLegacySeededNote(
        "watch",
        "36mm brushed steel case with a clean legible dial and quick-release strap for everyday and formal wear.",
        "gender-neutral",
      ),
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

  it("signals valid substitutions in Shopping Guide copy for long-sleeve-tee, sweater, and menswear button-down (#201)", () => {
    for (const track of WARDROBE_TRACKS) {
      const longSleeveGuide = resolveGarmentGuide(
        "long-sleeve-tee",
        "Soft White",
        track,
      );
      expect(longSleeveGuide, `${track} long-sleeve-tee`).toContain("henley");

      const sweaterGuide = resolveGarmentGuide("sweater", "Charcoal", track);
      expect(sweaterGuide, `${track} sweater`).toContain("V-neck");
      expect(sweaterGuide, `${track} sweater`).toContain("quarter-zip");
    }

    const mensButtonDownGuide = resolveGarmentGuide(
      "button-down",
      "Soft White",
      "menswear",
    );
    expect(mensButtonDownGuide).toContain("Oxford cloth");
    expect(mensButtonDownGuide).toContain("OCBD");
  });

  it("recognizes pre-#201 long-sleeve-tee and sweater notes while keeping migrated henley/quarter-zip/ocbd notes recognizable (#201)", () => {
    const historicalLongSleeveNotes = [
      "Mid-weight interlock cotton with snug ribbed cuffs for easy layering under overshirts or hoodies.",
      "Soft fine-ribbed or interlock cotton base layer with slim sleeves that glide effortlessly under cardigans and jackets.",
      "Midweight interlock cotton with structured cuffs for standalone wear or clean layering under knits and coats.",
    ] as const;

    const historicalSweaterNotes = [
      "Fine 12-gauge extra-fine merino wool; warm without bulk over tees or collared shirts.",
      "Fine-gauge merino or cashmere crewneck with balanced hip length to wear over shirts, slip dresses, or trousers.",
      "Extra-fine 12-gauge merino crewneck cut cleanly to skim over tees and collared shirts without bunching.",
    ] as const;

    for (const track of WARDROBE_TRACKS) {
      for (const note of historicalLongSleeveNotes) {
        expect(
          isLegacySeededNote("long-sleeve-tee", note, track),
          `${track} long-sleeve-tee historical`,
        ).toBe(true);
      }
      for (const note of historicalSweaterNotes) {
        expect(
          isLegacySeededNote("sweater", note, track),
          `${track} sweater historical`,
        ).toBe(true);
      }

      // Migrated user items keep old henley/quarter-zip/ocbd notes as user notes.
      expect(
        isLegacySeededNote(
          "long-sleeve-tee",
          "Textured cotton-blend thermal knit with a three-button placket for solo or layered wear.",
          track,
        ),
      ).toBe(false);
      expect(
        isLegacySeededNote(
          "sweater",
          "Mid-weight merino or cotton-cashmere knit with a tonal zipper for smart cold-weather layering.",
          track,
        ),
      ).toBe(false);
      expect(
        isLegacySeededNote(
          "button-down",
          "Classic basketweave cotton Oxford cloth with a soft collar roll; works tucked or untucked.",
          track,
        ),
      ).toBe(false);
    }
  });
});

describe("COLOR_BOUNDARY_TOLERANCE_NOTE", () => {
  it("stays concise, palette-agnostic, exact, and free of hex strings", () => {
    expect(COLOR_BOUNDARY_TOLERANCE_NOTE).toBe(
      "Prioritize undertone and mutedness — weave texture and lighting shift lightness; anywhere in this band works.",
    );
    expect(COLOR_BOUNDARY_TOLERANCE_NOTE.length).toBeLessThanOrEqual(120);
    expect(COLOR_BOUNDARY_TOLERANCE_NOTE).not.toMatch(/#[0-9A-Fa-f]{3,6}/);
    expect(COLOR_BOUNDARY_TOLERANCE_NOTE).not.toContain("#");
  });
});

describe("resolveColorRetailNames", () => {
  it("resolves distinct aliases by hex for cool vs. warm Olive, supports normalization/name fallback, and returns null when omitted or uncataloged", () => {
    expect(
      resolveColorRetailNames(SWATCH_CATALOG["cool-olive"].hex, "Olive"),
    ).toEqual(SWATCH_CATALOG["cool-olive"].retailNames);
    expect(
      resolveColorRetailNames(SWATCH_CATALOG["warm-olive"].hex, "Olive"),
    ).toEqual(SWATCH_CATALOG["warm-olive"].retailNames);
    expect(
      resolveColorRetailNames(SWATCH_CATALOG["cool-olive"].hex, "Olive"),
    ).not.toEqual(
      resolveColorRetailNames(SWATCH_CATALOG["warm-olive"].hex, "Olive"),
    );

    expect(
      resolveColorRetailNames(
        `  ${SWATCH_CATALOG["light-gray"].hex.toLowerCase()}\t`,
        "Custom Label",
      ),
    ).toEqual(SWATCH_CATALOG["light-gray"].retailNames);
    expect(resolveColorRetailNames("#123456", "  dusty blue ")).toEqual(
      SWATCH_CATALOG["dusty-blue"].retailNames,
    );

    expect(
      resolveColorRetailNames(
        SWATCH_CATALOG["brushed-steel"].hex,
        "Brushed Steel",
      ),
    ).toBeNull();
    expect(
      resolveColorRetailNames(SWATCH_CATALOG["soft-gold"].hex, "Soft Gold"),
    ).toBeNull();
    expect(
      resolveColorRetailNames(SWATCH_CATALOG["dusty-teal"].hex, "Dusty Teal"),
    ).toBeNull();
    expect(resolveColorRetailNames("#7FB3A8", "Sea Glass")).toBeNull();
  });
});
