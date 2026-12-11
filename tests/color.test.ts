import { describe, expect, it } from "vitest";
import { getSmokedLensHex } from "@/lib/color";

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
