import { describe, expect, it } from "vitest";
import { SWATCH_CATALOG } from "@/data/swatchCatalog";
import {
  buildStarterCapsule,
  evaluateGarmentColorFit,
  getCoachGarmentRotation,
  PALETTES_BY_ID,
  planCoachNeedColors,
  planCuratedNeedColors,
  resolvePalette,
} from "@/lib/seeding";
import {
  type ColorPalette,
  type ColorSwatch,
  GARMENT_CATEGORY_BY_TYPE,
  type GarmentType,
  type PaletteId,
  type WardrobeItem,
} from "@/types/wardrobe";
import { DEFAULT_STARTER_ROUTINE } from "../src/data/routineOptions";

// Issue #155: behavior-freezing suite for the need-color planning + rotation /
// lead-ranking kernel. Every expected value below was captured by RUNNING the
// current exports through the facade (brain.md #78 literal-oracle rule) — the
// suite must keep passing unchanged when the kernel moves to needColors.ts.

function getSwatch(paletteId: PaletteId, name: string): ColorSwatch {
  const palette = PALETTES_BY_ID[paletteId];
  const found = palette.swatches.find((swatch) => swatch.name === name);
  if (found !== undefined) {
    return found;
  }
  // Reduced stand-ins (e.g. the menswear crewneck-tee White lead) resolve
  // through the catalog rather than the palette's own swatches.
  const catalogEntry = Object.values(SWATCH_CATALOG).find(
    (entry) => entry.name === name,
  );
  if (catalogEntry !== undefined) {
    return { name: catalogEntry.name, hex: catalogEntry.hex, role: "top" };
  }
  throw new Error(`Swatch "${name}" not found in palette "${paletteId}".`);
}

function makeInPaletteItem(
  paletteId: PaletteId,
  garmentType: GarmentType,
  colorName: string,
  season: WardrobeItem["season"] = "Year-Round",
  status: WardrobeItem["status"] = "Owned",
): WardrobeItem {
  const swatch = getSwatch(paletteId, colorName);
  return {
    id: `needcolors-${garmentType}-${colorName.toLowerCase().replaceAll(" ", "-")}`,
    title: `${swatch.name} ${garmentType}`,
    category: GARMENT_CATEGORY_BY_TYPE[garmentType],
    garmentType,
    colorName: swatch.name,
    colorHex: swatch.hex,
    season,
    status,
    notes: "",
  };
}

function makeOffPaletteItem(
  id: string,
  garmentType: GarmentType,
  title: string,
): WardrobeItem {
  return {
    id,
    title,
    category: GARMENT_CATEGORY_BY_TYPE[garmentType],
    garmentType,
    colorName: "Hot Magenta",
    colorHex: "#FF00AA",
    season: "Year-Round",
    status: "Need",
    notes: "",
  };
}

function rotationLead(
  palette: ColorPalette,
  garmentType: GarmentType,
): string | undefined {
  return getCoachGarmentRotation({
    garmentType,
    activePalette: palette,
    wardrobeTrack: "menswear",
  })[0]?.name;
}

function rotationLeads(
  palette: ColorPalette,
  garmentType: GarmentType,
  count: number,
): readonly string[] {
  return getCoachGarmentRotation({
    garmentType,
    activePalette: palette,
    wardrobeTrack: "menswear",
  })
    .slice(0, count)
    .map((swatch) => swatch.name);
}

const FOOTWEAR_TYPES: ReadonlySet<GarmentType> = new Set([
  "sneakers",
  "boots",
  "loafers",
  "dress-shoes",
  "oxfords",
]);

describe("need-color planning + rotation kernel (issue #155)", () => {
  const lightCool = resolvePalette("light-cool");
  const lightWarm = resolvePalette("light-warm");

  describe("getCoachGarmentRotation lead ranking", () => {
    // Literal lead table (light-cool / balanced / menswear, empty ledger) —
    // each lead is the top getLeadShoppabilityRank swatch, observed through
    // the rotation sort.
    const LEAD_TABLE: readonly (readonly [GarmentType, readonly string[]])[] = [
      ["coat", ["Charcoal", "Taupe", "Light Gray"]],
      // Pine Green (light-cool menswear accent) is niche on fleece and reduces
      // to canonical Navy (#189), so Navy leads common Burgundy at #4.
      ["hoodie", ["Charcoal", "Slate Blue", "Navy", "Burgundy"]],
      // #189: Charcoal is canonical on chinos while Taupe/Dark Brown/Light Gray
      // are common and Sage/Slate Blue are niche.
      ["chinos", ["Charcoal", "Taupe", "Dark Brown", "Light Gray"]],
      // #189: menswear jeans styling demotes Slate Blue ord 0 to niche, so
      // canonical Charcoal leads #1.
      ["jeans", ["Charcoal", "Slate Blue", "Taupe", "Light Gray"]],
      ["loafers", ["Dark Brown", "Taupe", "Light Gray"]],
      // Menswear crewneck-tee reduces Soft White -> White (contrast-caution).
      ["crewneck-tee", ["White", "Light Gray", "Slate Blue", "Charcoal"]],
      ["trench-coat", ["Taupe", "Charcoal", "Light Gray"]],
      ["sneakers", ["Soft White", "Charcoal", "Taupe", "Light Gray"]],
    ];

    it("pins the per-garment-type rotation leads on light-cool balanced", () => {
      for (const [garmentType, leads] of LEAD_TABLE) {
        expect(rotationLeads(lightCool, garmentType, leads.length)).toEqual(
          leads,
        );
      }
    });

    it("never leads a garment on an ord-0-forbidden swatch", () => {
      for (const [garmentType] of LEAD_TABLE) {
        const lead = rotationLead(lightCool, garmentType);
        expect(lead).toBeDefined();
        expect(
          evaluateGarmentColorFit(
            garmentType,
            getSwatch("light-cool", lead as string),
            0,
          ).tier,
        ).not.toBe("forbidden");
      }
    });

    it("pins the anchor-boost trench lead ahead of the coat lead on light-cool", () => {
      // Trench-coat earns the +0.5 anchor-role lead boost (getLeadShoppabilityRank),
      // so it leads Taupe where the plain coat leads Charcoal.
      expect(rotationLead(lightCool, "trench-coat")).toBe("Taupe");
      expect(rotationLead(lightCool, "coat")).toBe("Charcoal");
    });

    it("resolves the #86 light-warm calfskin tie by palette swatch order", () => {
      const chocolate = evaluateGarmentColorFit(
        "loafers",
        getSwatch("light-warm", "Chocolate Brown"),
        0,
      );
      const tan = evaluateGarmentColorFit(
        "loafers",
        getSwatch("light-warm", "Tan"),
        0,
      );
      const sand = evaluateGarmentColorFit(
        "loafers",
        getSwatch("light-warm", "Sand"),
        0,
      );
      // Two calfskin tones tie at the canonical 4.2 lead score.
      expect(chocolate).toMatchObject({ tier: "canonical", score: 4.2 });
      expect(tan).toMatchObject({ tier: "canonical", score: 4.2 });
      expect(sand.tier).toBe("forbidden");

      // The tie breaks to the earlier palette swatch (Chocolate Brown at
      // index 1 vs Tan at index 2); the forbidden casual earth trails last.
      const chocolateIndex = lightWarm.swatches.findIndex(
        (swatch) => swatch.name === "Chocolate Brown",
      );
      const tanIndex = lightWarm.swatches.findIndex(
        (swatch) => swatch.name === "Tan",
      );
      expect(chocolateIndex).toBeGreaterThanOrEqual(0);
      expect(tanIndex).toBeGreaterThan(chocolateIndex);
      expect(rotationLeads(lightWarm, "loafers", 3)).toEqual([
        "Chocolate Brown",
        "Tan",
        "Oatmeal",
      ]);
    });

    it("breaks the light-warm belt tie in Tan's favor via the shared tan-belt boost (#80)", () => {
      // Belt scores tie identically (canonical 3.5) with Chocolate Brown
      // ahead of Tan in palette order — yet the belt rotation leads Tan,
      // because getLeadShoppabilityRank adds getTanBeltBoost. Sharing that
      // boost between the slot scorer and the lead rank is the #80 contract
      // that keeps single-slot remediation aligned with seeded belt #1.
      expect(
        evaluateGarmentColorFit("belt", getSwatch("light-warm", "Tan"), 0),
      ).toMatchObject({ tier: "canonical", score: 3.5 });
      expect(
        evaluateGarmentColorFit(
          "belt",
          getSwatch("light-warm", "Chocolate Brown"),
          0,
        ),
      ).toMatchObject({ tier: "canonical", score: 3.5 });
      expect(rotationLeads(lightWarm, "belt", 3)).toEqual([
        "Tan",
        "Chocolate Brown",
        "Burgundy",
      ]);
    });
  });

  describe("#86 split: single-slot retail lead vs whole-closet diversification", () => {
    it("resolves single-slot remediation (empty ledger) to the rotation lead", () => {
      // existingItems undefined and [] both mean "no closet context": the
      // calfskin tie resolves to the top rotation lead, Chocolate Brown.
      expect(rotationLead(lightWarm, "loafers")).toBe("Chocolate Brown");
      expect(
        getCoachGarmentRotation({
          garmentType: "loafers",
          activePalette: lightWarm,
          wardrobeTrack: "menswear",
          existingItems: [],
        })[0]?.name,
      ).toBe("Chocolate Brown");
    });

    it("diversifies the seeded soft-shoe lead when a sibling already wears Chocolate Brown", () => {
      const seeded = buildStarterCapsule(
        "light-warm",
        DEFAULT_STARTER_ROUTINE,
        "balanced",
        undefined,
        "menswear",
      );
      const seededShoes = seeded
        .filter((item) => FOOTWEAR_TYPES.has(item.garmentType))
        .map(
          (item) => `${item.garmentType}(${item.season[0]}):${item.colorName}`,
        );
      // #189 + #191: light-warm jeans #2 claims Chocolate Brown while
      // sneakers #2 reduces Sky Blue -> White (unclaimed), leaving boots and
      // loafers diversified at Tan.
      expect(seededShoes).toEqual([
        "sneakers(Y):Off-White",
        "sneakers(Y):White",
        "boots(C):Tan",
        "loafers(W):Tan",
        "dress-shoes(Y):Chocolate Brown",
      ]);

      // Whole-closet RackLedger seeding diversifies loafers to the next
      // calfskin tone (Tan, shared with boots) while single-slot remediation
      // resolves the same tie to Chocolate Brown — the documented split is
      // the design, never a drive-by "fix".
      const seededLoafers = seeded.find(
        (item) => item.garmentType === "loafers",
      );
      expect(seededLoafers?.colorName).toBe("Tan");
      expect(rotationLead(lightWarm, "loafers")).toBe("Chocolate Brown");
      expect(seededLoafers?.colorName).not.toBe(
        rotationLead(lightWarm, "loafers"),
      );
    });
  });

  describe("planCoachNeedColors", () => {
    const noTitleUpdate = (): undefined => undefined;

    it("returns a no-op plan when no colors are missing", () => {
      const keptChinos = makeInPaletteItem("light-cool", "chinos", "Taupe");
      expect(
        planCoachNeedColors([keptChinos], [], lightCool, noTitleUpdate),
      ).toEqual([]);
    });

    it("returns a no-op plan when the palette carries no swatches", () => {
      const emptyPalette: ColorPalette = {
        ...lightCool,
        swatches: [],
      };
      const chinos = makeOffPaletteItem(
        "off-chinos",
        "chinos",
        "Hot Magenta Chinos",
      );
      expect(
        planCoachNeedColors([chinos], [chinos], emptyPalette, noTitleUpdate),
      ).toEqual([]);
    });

    it("assigns the curated lead to a single missing bottom", () => {
      const chinos = makeOffPaletteItem(
        "off-chinos",
        "chinos",
        "Hot Magenta Chinos",
      );
      const plan = planCoachNeedColors(
        [chinos],
        [chinos],
        lightCool,
        noTitleUpdate,
      );
      expect(plan).toHaveLength(1);
      expect(plan[0]?.item).toBe(chinos);
      expect(plan[0]?.targetSwatch.name).toBe("Charcoal");
      expect(plan[0]?.targetSwatch.hex).toBe("#363B40");
    });

    it("dedupes per type across one plan and diversifies against a kept same-type lead", () => {
      const chinos1 = makeOffPaletteItem(
        "off-chinos-1",
        "chinos",
        "Hot Magenta Chinos",
      );
      const chinos2 = makeOffPaletteItem(
        "off-chinos-2",
        "chinos",
        "Hot Magenta Chinos",
      );
      const twoPlan = planCoachNeedColors(
        [chinos1, chinos2],
        [chinos1, chinos2],
        lightCool,
        noTitleUpdate,
      );
      // Second chinos takes rotation #2 — per-type repetition is avoided
      // inside a single plan, and assignments preserve the input order.
      expect(twoPlan.map((assignment) => assignment.targetSwatch.name)).toEqual(
        ["Charcoal", "Taupe"],
      );
      expect(twoPlan.map((assignment) => assignment.item.id)).toEqual([
        "off-chinos-1",
        "off-chinos-2",
      ]);

      // A kept Owned chinos already wearing the lead also pushes the plan to
      // rotation #2 (typeColorCounts is per-type).
      const keptLeadChinos = makeInPaletteItem(
        "light-cool",
        "chinos",
        "Charcoal",
      );
      const chinos3 = makeOffPaletteItem(
        "off-chinos-3",
        "chinos",
        "Hot Magenta Chinos",
      );
      const keptLeadPlan = planCoachNeedColors(
        [keptLeadChinos, chinos3],
        [chinos3],
        lightCool,
        noTitleUpdate,
      );
      expect(
        keptLeadPlan.map((assignment) => assignment.targetSwatch.name),
      ).toEqual(["Taupe"]);
    });

    it("plans the canonical accent-family swatch first and then the anchor-slot fallback (sweater case)", () => {
      const sweater1 = makeOffPaletteItem(
        "off-sweater-1",
        "sweater",
        "Hot Magenta Sweater",
      );
      const sweater2 = makeOffPaletteItem(
        "off-sweater-2",
        "sweater",
        "Hot Magenta Sweater",
      );
      const plan = planCoachNeedColors(
        [sweater1, sweater2],
        [sweater1, sweater2],
        lightCool,
        noTitleUpdate,
      );
      // #189: Burgundy is canonical on sweater while Slate Blue is common.
      expect(plan.map((assignment) => assignment.targetSwatch.name)).toEqual([
        "Burgundy",
        "Slate Blue",
      ]);
      expect(plan[0]?.targetSwatch.role).toBe("accent");
      expect(plan[0]?.targetSwatch.isStatement).toBeUndefined();
      expect(plan[1]?.targetSwatch.role).toBe("anchor");
    });

    it("keeps the rotation lead despite a kept sibling-type claim (ledger context deliberately not threaded)", () => {
      // A kept dress-shoes already wears Chocolate Brown, but the loafers
      // remediation still resolves to Chocolate Brown: the ledger read in
      // planCoachNeedColors is per-type, and threading whole-closet context
      // into remediation is a known upgrade path, deliberately not taken.
      const keptDressShoes = makeInPaletteItem(
        "light-warm",
        "dress-shoes",
        "Chocolate Brown",
      );
      const loafers = makeOffPaletteItem(
        "off-loafers",
        "loafers",
        "Hot Magenta Loafers",
      );
      const plan = planCoachNeedColors(
        [keptDressShoes, loafers],
        [loafers],
        lightWarm,
        noTitleUpdate,
      );
      expect(plan.map((assignment) => assignment.targetSwatch.name)).toEqual([
        "Chocolate Brown",
      ]);
    });
  });

  describe("planCuratedNeedColors cross-seam (issue #66)", () => {
    it("resolves an unclaimed off-palette Need loafer to the pinned rotation lead in a full seeded closet", () => {
      // planCuratedNeedColors flows through the same seam as the seeded
      // capsule, so the downstream remediation pin is derived from the
      // pinned rotation lead — never a second invented resolution.
      const seeded = buildStarterCapsule(
        "light-warm",
        DEFAULT_STARTER_ROUTINE,
        "balanced",
        undefined,
        "menswear",
      );
      const loafers = makeOffPaletteItem(
        "off-loafers",
        "loafers",
        "Hot Magenta Loafers",
      );
      const plan = planCuratedNeedColors(
        [...seeded, loafers],
        [loafers],
        lightWarm,
      );
      expect(plan).toHaveLength(1);
      expect(plan[0]?.targetSwatch.name).toBe("Chocolate Brown");

      // The full-ledger plan resolves exactly like the empty-ledger
      // single-slot pin, and both equal the rotation lead.
      const emptyLedgerPlan = planCuratedNeedColors(
        [loafers],
        [loafers],
        lightWarm,
      );
      expect(emptyLedgerPlan).toHaveLength(1);
      expect(emptyLedgerPlan[0]?.targetSwatch.name).toBe(
        plan[0]?.targetSwatch.name,
      );
      expect(rotationLead(lightWarm, "loafers")).toBe(
        plan[0]?.targetSwatch.name,
      );
    });

    it("rewrites default titles and leaves non-default titles untouched", () => {
      const jeans = makeOffPaletteItem(
        "off-jeans",
        "jeans",
        "Hot Magenta Jeans",
      );
      const plan = planCuratedNeedColors([jeans], [jeans], lightCool);
      expect(plan).toHaveLength(1);
      expect(plan[0]?.targetSwatch.name).toBe("Charcoal");
      expect(plan[0]?.nextTitle).toBe("Charcoal Jeans");

      const renamed = makeOffPaletteItem(
        "off-jeans-renamed",
        "jeans",
        "Lucky charm jeans",
      );
      const renamedPlan = planCuratedNeedColors(
        [renamed],
        [renamed],
        lightCool,
      );
      expect(renamedPlan).toHaveLength(1);
      expect(renamedPlan[0]?.targetSwatch.name).toBe("Charcoal");
      expect(renamedPlan[0]?.nextTitle).toBeUndefined();
    });

    it("returns a no-op plan when no colors are missing", () => {
      const keptChinos = makeInPaletteItem("light-cool", "chinos", "Taupe");
      expect(planCuratedNeedColors([keptChinos], [], lightCool)).toEqual([]);
    });

    it("respects wardrobeTrack in getCoachGarmentRotation and planCuratedNeedColors (#189)", () => {
      const midWarm = resolvePalette("mid-warm");
      const crispWarm = resolvePalette("crisp-warm");

      // tank-top: Cream is niche on menswear (gamut-reduced to White) vs
      // common (ord-0 lead) on womenswear & union.
      expect(
        getCoachGarmentRotation({
          garmentType: "tank-top",
          activePalette: midWarm,
          wardrobeTrack: "menswear",
        })[0]?.name,
      ).toBe("White");
      expect(
        getCoachGarmentRotation({
          garmentType: "tank-top",
          activePalette: midWarm,
          wardrobeTrack: "womenswear",
        })[0]?.name,
      ).toBe("Cream");
      expect(
        getCoachGarmentRotation({
          garmentType: "tank-top",
          activePalette: midWarm,
          wardrobeTrack: "gender-neutral",
        })[0]?.name,
      ).toBe("Cream");

      // turtleneck: Burgundy is common on menswear vs canonical on womenswear & union.
      const offTurtleneck = makeOffPaletteItem(
        "off-turtleneck",
        "turtleneck",
        "Hot Magenta Turtleneck",
      );
      expect(
        planCuratedNeedColors([offTurtleneck], [offTurtleneck], midWarm, {
          wardrobeTrack: "menswear",
        })[0]?.targetSwatch.name,
      ).toBe("Taupe");
      expect(
        planCuratedNeedColors([offTurtleneck], [offTurtleneck], midWarm, {
          wardrobeTrack: "womenswear",
        })[0]?.targetSwatch.name,
      ).toBe("Burgundy");
      expect(
        planCuratedNeedColors([offTurtleneck], [offTurtleneck], midWarm, {
          wardrobeTrack: "gender-neutral",
        })[0]?.targetSwatch.name,
      ).toBe("Burgundy");

      // trench-coat: Camel is common on menswear vs canonical on womenswear & union.
      expect(
        getCoachGarmentRotation({
          garmentType: "trench-coat",
          activePalette: crispWarm,
          wardrobeTrack: "menswear",
        })[0]?.name,
      ).toBe("Sand");
      expect(
        getCoachGarmentRotation({
          garmentType: "trench-coat",
          activePalette: crispWarm,
          wardrobeTrack: "womenswear",
        })[0]?.name,
      ).toBe("Camel");
      expect(
        getCoachGarmentRotation({
          garmentType: "trench-coat",
          activePalette: crispWarm,
          wardrobeTrack: "gender-neutral",
        })[0]?.name,
      ).toBe("Camel");
    });
  });
});
