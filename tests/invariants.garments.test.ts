import { cleanup, render } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { GarmentIllustration } from "../src/components/GarmentIllustration";
import { HARDWARE_METAL_HEX } from "../src/components/garments/accessories";
import { getSmokedLensHex, isDarkHex } from "../src/lib/color";
import {
  clearOnboardingDraft,
  ONBOARDING_DRAFT_RESET_KEY,
} from "../src/lib/onboardingDraft";
import { GARMENT_TYPES } from "../src/types/wardrobe";

afterEach(() => {
  cleanup();
  clearOnboardingDraft();
  window.localStorage.removeItem(ONBOARDING_DRAFT_RESET_KEY);
});

describe("garment 59 SVG contract", () => {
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

  it("renders watch and belt hardware as fixed metal, never the assigned color", () => {
    for (const garmentType of ["watch", "belt"] as const) {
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

        const metalElements = svg.querySelectorAll(
          `[fill="${HARDWARE_METAL_HEX}"]`,
        );
        expect(metalElements.length, garmentType).toBeGreaterThan(0);
        // Hardware fills opt out of the user-color fill-opacity channel.
        for (const el of metalElements) {
          expect(el.getAttribute("fill-opacity")).toBeNull();
        }
      } finally {
        unmount();
      }
    }
  });

  it("renders sunglasses lenses as a smoked tint derived from the frame color", () => {
    const { container, unmount } = render(
      createElement(GarmentIllustration, {
        garmentType: "sunglasses",
        fillHex: "#5E738B",
      }),
    );

    try {
      const svg = container.querySelector("svg");
      expect(svg).not.toBeNull();
      if (!svg) {
        return;
      }

      const lensTint = getSmokedLensHex("#5E738B");
      expect(lensTint).not.toBe("#5E738B");
      expect(
        svg.querySelectorAll(`[fill="${lensTint}"]`).length,
      ).toBeGreaterThan(0);
      // The frame keeps the assigned color; lenses are derived, not fixed smoke.
      expect(svg.querySelectorAll(`[fill="#5E738B"]`).length).toBeGreaterThan(
        0,
      );
    } finally {
      unmount();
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
