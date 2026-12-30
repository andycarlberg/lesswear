import { describe, expect, it } from "vitest";
import { SWATCH_CATALOG, SWATCH_CATALOG_LIST } from "@/data/swatchCatalog";
import {
  getSmokedLensHex,
  hexToOklab,
  hexToOklch,
  normalizeHex,
  oklabDistance,
  oklabToHex,
  oklchToHex,
  squaredOklabDistance,
} from "@/lib/color";

describe("getSmokedLensHex", () => {
  it("keeps seed frame swatches in their own hue family while reading as smoked glass", () => {
    // Sunglass lenses are tinted toward the frame (tortoise brown-on-brown is
    // canonical; Goodr-style matching tints), never neutral-smoked or frame-colored.
    expect(getSmokedLensHex("#4A372D")).toBe("#302C2A"); // Dark Brown → brown-tinted smoke
    expect(getSmokedLensHex("#946D46")).toBe("#4E4134"); // Tan → warm smoke, clearly darker
    expect(getSmokedLensHex("#1C1E21")).toBe("#1E2225"); // Black → stays smoke-dark
  });

  it("always lands visibly below the frame color so the lens reads as glass", () => {
    for (const frameHex of [
      "#CFC0A6",
      "#946D46",
      "#5E738B",
      "#363B40",
      "#1C1E21",
    ]) {
      expect(getSmokedLensHex(frameHex)).not.toBe(frameHex);
    }
  });

  it("throws on invalid hex like the other color helpers", () => {
    expect(() => getSmokedLensHex("#12345")).toThrow(RangeError);
    expect(() => getSmokedLensHex("not-a-color")).toThrow(RangeError);
  });
});

describe("hexToOklab", () => {
  it("converts black and white and trims surrounding whitespace case-insensitively", () => {
    const black = hexToOklab("#000000");
    const white = hexToOklab("  #ffffff\t");

    expect(black).not.toBeNull();
    expect(black?.L).toBeCloseTo(0, 6);
    expect(black?.a).toBeCloseTo(0, 6);
    expect(black?.b).toBeCloseTo(0, 6);

    expect(white).not.toBeNull();
    expect(white?.L).toBeCloseTo(1, 5);
    expect(white?.a).toBeCloseTo(0, 5);
    expect(white?.b).toBeCloseTo(0, 5);

    expect(hexToOklab(" #1e2a3a ")).toEqual(hexToOklab("#1E2A3A"));
  });

  it("returns null for invalid hex strings", () => {
    for (const invalid of ["", "navy", "#12345", "#1234567", "#GGGGGG"]) {
      expect(hexToOklab(invalid)).toBeNull();
    }
  });
});

describe("hexToOklch", () => {
  it("keeps neutral grays near-zero chroma (C < 0.02)", () => {
    for (const neutralHex of [
      "#000000",
      "#1C1E21", // Black
      "#363B40", // Charcoal
      "#808080",
      "#EFEDE8", // Soft White
      "#FFFFFF",
    ]) {
      const lch = hexToOklch(neutralHex);
      expect(lch).not.toBeNull();
      expect(lch?.C).toBeLessThan(0.02);
      expect(lch?.h).toBeGreaterThanOrEqual(0);
      expect(lch?.h).toBeLessThan(360);
    }
  });

  it("orders lightness monotonically: Soft White > Taupe > Charcoal > Black", () => {
    const softWhite = hexToOklch("#EFEDE8");
    const taupe = hexToOklch("#83766B");
    const charcoal = hexToOklch("#363B40");
    const black = hexToOklch("#1C1E21");

    expect(softWhite).not.toBeNull();
    expect(taupe).not.toBeNull();
    expect(charcoal).not.toBeNull();
    expect(black).not.toBeNull();

    if (
      softWhite === null ||
      taupe === null ||
      charcoal === null ||
      black === null
    ) {
      throw new Error("Expected valid OKLCH colors for neutral swatches.");
    }

    expect(softWhite.L).toBeGreaterThan(taupe.L);
    expect(taupe.L).toBeGreaterThan(charcoal.L);
    expect(charcoal.L).toBeGreaterThan(black.L);
  });

  it("computes higher chroma and valid hue angles for chromatic swatches", () => {
    const burgundy = hexToOklch("#6B3442");
    const emerald = hexToOklch("#1D7A54");

    expect(burgundy).not.toBeNull();
    expect(emerald).not.toBeNull();
    expect(burgundy?.C).toBeGreaterThan(0.05);
    expect(emerald?.C).toBeGreaterThan(0.05);
    expect(burgundy?.h).toBeGreaterThanOrEqual(0);
    expect(burgundy?.h).toBeLessThan(360);
    expect(emerald?.h).toBeGreaterThanOrEqual(0);
    expect(emerald?.h).toBeLessThan(360);
  });

  it("returns null for invalid hex strings", () => {
    expect(hexToOklch("")).toBeNull();
    expect(hexToOklch("not-a-hex")).toBeNull();
    expect(hexToOklch("#12345")).toBeNull();
  });
});

describe("oklabDistance and squaredOklabDistance", () => {
  it("computes zero for identical colors, symmetry, and sqrt relationship", () => {
    const espresso = hexToOklab("#3B261D");
    const darkBrown = hexToOklab("#4A372D");
    const navy = hexToOklab("#1E2A3A");

    if (espresso === null || darkBrown === null || navy === null) {
      throw new Error("Expected valid OKLab colors for distance checks.");
    }

    expect(squaredOklabDistance(espresso, espresso)).toBe(0);
    expect(oklabDistance(espresso, espresso)).toBe(0);

    const sq = squaredOklabDistance(espresso, darkBrown);
    const dist = oklabDistance(espresso, darkBrown);
    expect(sq).toBeGreaterThan(0);
    expect(dist).toBeCloseTo(Math.sqrt(sq), 12);
    expect(squaredOklabDistance(darkBrown, espresso)).toBeCloseTo(sq, 12);
    expect(oklabDistance(darkBrown, espresso)).toBeCloseTo(dist, 12);

    expect(oklabDistance(espresso, darkBrown)).toBeLessThan(
      oklabDistance(espresso, navy),
    );
  });
});

describe("normalizeHex", () => {
  it("trims surrounding whitespace and uppercases — the exact contract the five former local copies shared", () => {
    expect(normalizeHex("  #a1b2c3\t")).toBe("#A1B2C3");
    expect(normalizeHex("#1F2428")).toBe("#1F2428");
  });

  it("performs no validation — malformed strings pass through uppercased, unlike isValidHex", () => {
    // Validity is the caller's concern (isValidHex); a future guard/throw here
    // would break every consumer's tolerance of passthrough normalization.
    expect(normalizeHex("not-a-color")).toBe("NOT-A-COLOR");
  });
});

function shortestHueDeltaDegrees(first: number, second: number): number {
  const raw = Math.abs(first - second) % 360;
  return raw > 180 ? 360 - raw : raw;
}

describe("oklabToHex and oklchToHex", () => {
  it("round-trips sRGB corners, neutrals, and every catalog swatch exactly as uppercase #RRGGBB", () => {
    const samples = [
      "#000000",
      "#FFFFFF",
      "#FF0000",
      "#00FF00",
      "#0000FF",
      "#FFFF00",
      "#00FFFF",
      "#FF00FF",
      "#808080",
      "#123456",
      ...SWATCH_CATALOG_LIST.map((entry) => entry.hex),
    ];

    for (const hex of samples) {
      const normalized = normalizeHex(hex);
      const lab = hexToOklab(normalized);
      const lch = hexToOklch(normalized);
      if (lab === null || lch === null) {
        throw new Error(`Expected valid OKLab/OKLCH for ${normalized}`);
      }
      expect(oklabToHex(lab), `oklabToHex round-trip for ${normalized}`).toBe(
        normalized,
      );
      expect(oklchToHex(lch), `oklchToHex round-trip for ${normalized}`).toBe(
        normalized,
      );
    }
  });

  it("clamps L outside [0, 1] and treats negative C as neutral", () => {
    expect(oklabToHex({ L: -0.2, a: 0.05, b: -0.04 })).toBe("#000000");
    expect(oklabToHex({ L: 1.2, a: 0.05, b: -0.04 })).toBe("#FFFFFF");
    expect(oklchToHex({ L: 0.5, C: -0.1, h: 120 })).toBe(
      oklchToHex({ L: 0.5, C: 0, h: 120 }),
    );
  });

  it("clamps out-of-gamut chroma via binary search while preserving L and hue direction", () => {
    for (const hue of [20, 85, 150, 245, 320]) {
      const targetL = 0.65;
      const targetC = 0.45;
      const clampedHex = oklchToHex({ L: targetL, C: targetC, h: hue });
      expect(clampedHex).toMatch(/^#[0-9A-F]{6}$/);

      const roundTripped = hexToOklch(clampedHex);
      expect(roundTripped).not.toBeNull();
      if (roundTripped === null) {
        continue;
      }
      expect(Math.abs(roundTripped.L - targetL)).toBeLessThan(0.015);
      expect(roundTripped.C).toBeGreaterThan(0.05);
      expect(roundTripped.C).toBeLessThan(targetC);
      expect(shortestHueDeltaDegrees(roundTripped.h, hue)).toBeLessThan(3);
    }
  });

  it("derives a/b from updated C and h rather than stale OklchColor spread fields", () => {
    const dustyBlueHex = SWATCH_CATALOG["dusty-blue"].hex;
    const dustyBlue = hexToOklch(dustyBlueHex);
    if (dustyBlue === null) {
      throw new Error("Expected valid OKLCH for dusty blue");
    }
    const boostedC = Math.max(dustyBlue.C * 2, dustyBlue.C + 0.075);
    const fromSpread = oklchToHex({ ...dustyBlue, C: boostedC });
    const fromSubset = oklchToHex({
      L: dustyBlue.L,
      C: boostedC,
      h: dustyBlue.h,
    });
    expect(fromSpread).toBe(fromSubset);
    expect(fromSpread).not.toBe(dustyBlueHex);
  });
});
